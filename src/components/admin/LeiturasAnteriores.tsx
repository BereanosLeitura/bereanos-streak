import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { juntarNomes } from '../../lib/regras'
import { useAviso } from '../Toast'
import Icone from '../Icone'
import Confirmar from './Confirmar'

// Livros de ciclos já encerrados que o membro leu antes de entrar no app.
// Marcar lança as páginas no período do ciclo e a marcação de "terminou",
// igual ao que foi feito para Felipe e Madson (migração 0028).

interface LivroAntigo { id: string; titulo: string; autor: string | null; capa_url: string | null }

export default function LeiturasAnteriores({ membroId, nome }: { membroId: string; nome: string }) {
  const [livros, setLivros] = useState<LivroAntigo[] | null>(null)
  const [lidos, setLidos] = useState<Set<string>>(new Set())
  const [peloApp, setPeloApp] = useState<Set<string>>(new Set())
  const [ocupado, setOcupado] = useState<string | null>(null) // id do livro, ou 'todos'
  const [confirmando, setConfirmando] = useState(false)
  const avisar = useAviso()

  async function carregar() {
    const [l, s, r] = await Promise.all([
      supabase.from('livros').select('id, titulo, autor, capa_url').eq('status', 'concluido').order('created_at', { ascending: false }),
      supabase.from('leituras_status').select('livro_id, status').eq('membro_id', membroId),
      supabase.from('registros_leitura').select('livro_id, origem').eq('membro_id', membroId)
    ])
    setLivros((l.data ?? []) as LivroAntigo[])
    setLidos(new Set(((s.data ?? []) as { livro_id: string; status: string }[]).filter((x) => x.status === 'terminou').map((x) => x.livro_id)))
    // leitura feita no próprio app (o lançado por esta tela é sempre "manual" em 4 partes; aqui basta saber que há registro)
    setPeloApp(new Set(((r.data ?? []) as { livro_id: string }[]).map((x) => x.livro_id)))
  }
  useEffect(() => { carregar() }, [membroId])

  async function marcar(livroId: string, leu: boolean): Promise<boolean> {
    const { error } = await supabase.rpc('marcar_leitura_anterior', { p_livro: livroId, p_membro: membroId, p_leu: leu })
    if (error) {
      avisar(/marcar_leitura_anterior|function/i.test(error.message)
        ? 'Rode a migração 0028 no Supabase para usar esta opção'
        : 'Não foi possível salvar. Tente de novo.', 'erro')
      return false
    }
    return true
  }

  async function alternar(l: LivroAntigo) {
    const leu = !lidos.has(l.id)
    setOcupado(l.id)
    const ok = await marcar(l.id, leu)
    setOcupado(null)
    if (!ok) return
    setLidos((s) => { const n = new Set(s); if (leu) n.add(l.id); else n.delete(l.id); return n })
    avisar(leu ? `${nome}: ${l.titulo} marcado como lido` : `${nome}: ${l.titulo} desmarcado`)
    carregar()
  }

  async function marcarTodos() {
    if (!livros) return
    setOcupado('todos')
    let feitos = 0
    for (const l of livros.filter((x) => !lidos.has(x.id))) {
      if (!(await marcar(l.id, true))) break
      feitos++
    }
    setOcupado(null)
    setConfirmando(false)
    if (feitos) avisar(`${nome}: ${feitos === 1 ? '1 livro marcado' : `${feitos} livros marcados`} como lidos`)
    carregar()
  }

  if (livros === null) return <div className="esqueleto h-16" />
  if (livros.length === 0) return null
  const faltam = livros.filter((l) => !lidos.has(l.id)).length

  return (
    <div className="rounded-xl border border-marinho/10 dark:border-bege/10 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-marinho dark:text-bege">Livros que já leu</p>
        <span className="text-xs text-texto/65 dark:text-bege/55 tabular">{livros.length - faltam} de {livros.length}</span>
      </div>
      <p className="text-[11px] text-texto/65 dark:text-bege/55 mt-0.5">De ciclos anteriores. As páginas entram no período de cada ciclo, como foi feito para Felipe e Madson.</p>
      <ul className="mt-2 divide-y divide-marinho/[0.06] dark:divide-bege/[0.07]">
        {livros.map((l) => {
          const marcado = lidos.has(l.id)
          return (
            <li key={l.id}>
              <button onClick={() => alternar(l)} disabled={!!ocupado} role="checkbox" aria-checked={marcado}
                className="w-full flex items-center gap-3 py-2 text-left disabled:opacity-60">
                <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${marcado ? 'bg-dourado border-dourado text-marinho' : 'border-marinho/30 dark:border-bege/30'}`}>
                  {marcado && <Icone nome="check" className="w-3.5 h-3.5" traco={2.4} />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] text-marinho dark:text-bege truncate">{l.titulo}</span>
                  <span className="block text-[11px] text-texto/60 dark:text-bege/50 truncate">
                    {l.autor ?? ''}{peloApp.has(l.id) && !marcado ? `${l.autor ? ' · ' : ''}tem leitura registrada` : ''}
                  </span>
                </span>
                {ocupado === l.id && <span className="w-4 h-4 rounded-full border-2 border-dourado/30 border-t-dourado animate-spin" />}
              </button>
            </li>
          )
        })}
      </ul>
      {faltam > 1 && (confirmando ? (
        <div className="mt-2">
          <Confirmar
            acao={`Marcar ${faltam}`} ocupado={ocupado === 'todos'}
            texto={`${nome} vai aparecer como quem leu: ${juntarNomes(livros.filter((l) => !lidos.has(l.id)).map((l) => l.titulo))}. As páginas entram no histórico.`}
            onCancelar={() => setConfirmando(false)} onConfirmar={marcarTodos}
          />
        </div>
      ) : (
        <button onClick={() => setConfirmando(true)} disabled={!!ocupado} className="botao-texto mt-2 disabled:opacity-50">
          Marcar todos ({faltam})
        </button>
      ))}
    </div>
  )
}
