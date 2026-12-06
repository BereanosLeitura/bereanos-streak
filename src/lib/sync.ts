import { supabase } from './supabase'
import { db, type RegistroLeituraLocal, type SessaoPomodoroLocal } from './db-local'
import { mudarTelas } from './cacheTela'
import type { LeituraGuardada } from './leitura'
import { falhaDefinitiva } from './falhaEnvio'

// Sincroniza tudo que está pendente no IndexedDB com o Supabase.
// Chamado: ao abrir o app, ao voltar a ficar online, e logo após criar um registro.
// Nunca lança erro para quem chamou — falha de rede aqui é esperada e silenciosa,
// o item simplesmente continua "pendente" até a próxima tentativa.

// Uma sincronização por vez: chamadas que chegam durante uma em andamento
// esperam a mesma, em vez de enviar os mesmos itens em paralelo.
let emAndamento: Promise<void> | null = null
// Pedido que chegou durante um envio: pode trazer registro novo, que o envio
// em andamento não viu. Ao terminar, roda mais uma vez.
let deNovo = false

/** Quem está logado agora. Só os registros desta pessoa sobem e entram na contagem:
 *  os de outra conta no mesmo celular seriam recusados pelo banco. */
async function membroLogado(): Promise<string | null> {
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  return data.session?.user.id ?? null
}

export async function sincronizarTudo(): Promise<void> {
  if (!navigator.onLine) return
  if (emAndamento) { deNovo = true; return emAndamento }
  emAndamento = (async () => {
    try {
      do {
        deNovo = false
        const membro = await membroLogado()
        if (!membro) return
        await sincronizarRegistros(membro)
        await sincronizarPomodoros(membro)
      } while (deNovo && navigator.onLine)
    } finally {
      emAndamento = null
    }
  })()
  return emAndamento
}

async function sincronizarRegistros(membro: string) {
  const pendentes = await db.registros.where('membro_id').equals(membro)
    .filter((r) => r.sync_status === 'pendente' || r.sync_status === 'erro').toArray()
  for (const r of pendentes) {
    try {
      const { error } = await supabase.from('registros_leitura').upsert({
        id: r.id,
        membro_id: r.membro_id,
        livro_id: r.livro_id,
        origem: r.origem,
        paginas_lidas: r.paginas_lidas,
        minutos_lidos: r.minutos_lidos,
        ...(r.tempo_minutos ? { tempo_minutos: r.tempo_minutos } : {}),
        registrado_em: r.registrado_em
      // se o registro já chegou ao servidor (a conexão caiu antes da resposta),
      // não tenta atualizar: registro não se edita, só se apaga
      }, { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw error
      await db.registros.update(r.id, { sync_status: 'sincronizado' })
    } catch (erro) {
      await db.registros.update(r.id, { sync_status: falhaDefinitiva(erro) ? 'recusado' : 'erro' })
    }
  }
}

async function sincronizarPomodoros(membro: string) {
  const pendentes = await db.sessoesPomodoro.where('membro_id').equals(membro)
    .filter((s) => s.sync_status === 'pendente' || s.sync_status === 'erro').toArray()
  for (const s of pendentes) {
    try {
      const { error } = await supabase.from('sessoes_pomodoro').upsert({
        id: s.id,
        membro_id: s.membro_id,
        livro_id: s.livro_id,
        inicio: s.inicio,
        fim: s.fim,
        duracao_minutos: s.duracao_minutos,
        status: s.status
      })
      if (error) throw error
      await db.sessoesPomodoro.update(s.id, { sync_status: 'sincronizado' })
    } catch (erro) {
      await db.sessoesPomodoro.update(s.id, { sync_status: falhaDefinitiva(erro) ? 'recusado' : 'erro' })
    }
  }
}

/** Registros de quem está logado: os que ainda vão subir e os que o banco recusou. */
export async function contarPendentes(): Promise<{ esperando: number; recusados: number }> {
  const membro = await membroLogado()
  if (!membro) return { esperando: 0, recusados: 0 }
  const contar = async (status: (s: string) => boolean) =>
    (await db.registros.where('membro_id').equals(membro).filter((r) => status(r.sync_status)).count()) +
    (await db.sessoesPomodoro.where('membro_id').equals(membro).filter((s) => status(s.sync_status)).count())
  return {
    esperando: await contar((s) => s === 'pendente' || s === 'erro'),
    recusados: await contar((s) => s === 'recusado')
  }
}

/** "Dispensar": tira do aparelho os registros que o banco recusou de vez. */
export async function dispensarRecusados() {
  const membro = await membroLogado()
  if (!membro) return
  await db.registros.where('membro_id').equals(membro).filter((r) => r.sync_status === 'recusado').delete()
  await db.sessoesPomodoro.where('membro_id').equals(membro).filter((s) => s.sync_status === 'recusado').delete()
}

export async function criarRegistroLeitura(dados: {
  membro_id: string
  livro_id: string
  origem: 'pomodoro' | 'manual'
  paginas_lidas: number | null
  minutos_lidos: number | null
  registrado_em?: string // para lançar uma leitura de outro dia (ex.: ontem)
  tempo_minutos?: number | null
}): Promise<RegistroLeituraLocal> {
  try { navigator.vibrate?.(15) } catch { /* sem vibração */ }
  const registro: RegistroLeituraLocal = {
    id: crypto.randomUUID(),
    ...dados,
    registrado_em: dados.registrado_em ?? new Date().toISOString(),
    sync_status: 'pendente'
  }
  await db.registros.add(registro)
  // a próxima tela já abre com este registro somado
  mudarTelas<LeituraGuardada>(`leitura:${dados.membro_id}`, (l) => ({
    ...l, registros: [registro, ...l.registros].sort((a, b) => b.registrado_em.localeCompare(a.registrado_em))
  }))
  // Aguarda a tentativa de sincronização terminar antes de devolver o controle.
  // Isso evita que a tela seguinte (ex: Início, que busca o progresso coletivo
  // direto do Supabase) carregue ANTES do registro ter chegado ao servidor —
  // um bug real encontrado em teste: offline, isso não bloqueia nada, porque
  // sincronizarTudo() retorna na hora quando não há conexão.
  await sincronizarTudo()
  return registro
}

/** Apaga um registro (no servidor e na cópia local). Usado pelo "desfazer". */
export async function apagarRegistroLeitura(id: string) {
  const local = await db.registros.get(id).catch(() => undefined)
  await db.registros.delete(id).catch(() => {})
  // Lançado sem internet e ainda não enviado: apagar daqui já basta.
  if (local && local.sync_status !== 'sincronizado') {
    await supabase.from('registros_leitura').delete().eq('id', id).then(() => {}, () => {})
    tirarDaMemoria(id)
    return true
  }
  const { error } = await supabase.from('registros_leitura').delete().eq('id', id)
  if (!error) tirarDaMemoria(id)
  return !error
}

function tirarDaMemoria(id: string) {
  mudarTelas<LeituraGuardada>('leitura:', (l) => ({ ...l, registros: l.registros.filter((r) => r.id !== id) }))
}

export async function salvarSessaoPomodoro(sessao: SessaoPomodoroLocal) {
  await db.sessoesPomodoro.put(sessao)
  await sincronizarTudo()
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => sincronizarTudo())
}
