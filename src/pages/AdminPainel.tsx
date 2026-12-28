import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase, buscarTodas } from '../lib/supabase'
import { dataLocal } from '../lib/regras'
import { useAviso } from '../components/Toast'
import Icone from '../components/Icone'
import Avatar from '../components/Avatar'
import CadastrarLivro from './CadastrarLivro'
import CriarAcesso from './CriarAcesso'
import { chamarAdmin, mensagemAcesso } from '../lib/adminMembros'
import { buscarPadraoClube } from '../lib/preferencias'
import { baixarCsv } from '../lib/exportar'
import { ROTEIRO_PADRAO } from '../lib/roteiro'
import { GerenciarDocumentos } from '../components/DocumentosClube'
import { contar, formatarData, paginasEquivalentes, tempoRelativo } from '../lib/estatisticas'
import { buscarConclusoes, marcarLeitura } from '../lib/pendentes'
import { resumoDoCiclo, mensagemDaSemana, type ResumoCiclo } from '../lib/painelAdmin'
import { BarraBrilho } from '../components/BarraBrilho'
import RelatorioCiclo from '../components/RelatorioCiclo'
import ComprasLivros from '../components/admin/ComprasLivros'
import Confirmar from '../components/admin/Confirmar'
import CapaLivro from '../components/CapaLivro'
import LeiturasAnteriores from '../components/admin/LeiturasAnteriores'
import type { LivroAtivo } from './Inicio'

interface Props {
  adminId: string
  livro: LivroAtivo | null
  onLivroMudou: () => void
  onVoltar?: () => void
  onAbrirEncontro?: () => void
  onAbrirIndicacoes?: () => void
}

type Aba = 'ciclo' | 'membros' | 'livros' | 'clube'

export default function AdminPainel({ adminId, livro, onLivroMudou, onVoltar, onAbrirEncontro, onAbrirIndicacoes }: Props) {
  const [aba, setAba] = useState<Aba>('ciclo')
  const [resumo, setResumo] = useState<ResumoCiclo | null>(null)

  const livroId = livro?.id ?? null
  const recarregarResumo = useCallback(() => {
    if (!livro) return setResumo(null)
    setResumo(null)
    resumoDoCiclo(livro).then(setResumo).catch(() => setResumo(null))
  }, [livroId, livro?.paginas_totais, livro?.ciclo_inicio, livro?.ciclo_fim])
  useEffect(() => { recarregarResumo() }, [recarregarResumo])

  return (
    <div className="min-h-screen pt-6 pb-28">
      <div className="max-w-md mx-auto px-5">
        {onVoltar && (
          <button onClick={onVoltar} className="flex items-center gap-1.5 text-sm text-texto/70 dark:text-bege/60 -ml-1 p-1">
            <Icone nome="seta-esquerda" className="w-4 h-4" /> Perfil
          </button>
        )}
        <h1 className="font-serif text-[30px] text-marinho dark:text-bege mt-3">Painel do admin</h1>

        <div className="grid grid-cols-4 p-1 rounded-xl bg-marinho/[0.06] dark:bg-bege/[0.06] mt-4" role="tablist">
          {([['ciclo', 'Ciclo'], ['membros', 'Membros'], ['livros', 'Livros'], ['clube', 'Clube']] as [Aba, string][]).map(([a, rotulo]) => (
            <button
              key={a}
              role="tab"
              aria-selected={aba === a}
              onClick={() => setAba(a)}
              className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                aba === a ? 'bg-folha dark:bg-noite-cartao text-marinho dark:text-bege shadow-sm' : 'text-texto/65 dark:text-bege/55'
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {aba === 'ciclo' && (
        <>
          {livro ? <CicloAtual livro={livro} adminId={adminId} resumo={resumo} onMudou={() => { onLivroMudou(); recarregarResumo() }} onAbrirEncontro={onAbrirEncontro} /> : <CadastrarLivro adminId={adminId} onCriado={onLivroMudou} />}
          <GerenciarCiclos ativoId={livro?.id ?? null} onMudou={onLivroMudou} />
        </>
      )}
      {aba === 'membros' && <Membros livroId={livro?.id ?? null} adminId={adminId} resumo={resumo} />}
      {aba === 'livros' && <ComprasLivros adminId={adminId} />}
      {aba === 'clube' && <ConfigClube livro={livro} resumo={resumo} adminId={adminId} onAbrirIndicacoes={onAbrirIndicacoes} />}
    </div>
  )
}

function CicloAtual({ livro, adminId, resumo, onMudou, onAbrirEncontro }: { livro: LivroAtivo; adminId: string; resumo: ResumoCiclo | null; onMudou: () => void; onAbrirEncontro?: () => void }) {
  const [editando, setEditando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [encontro, setEncontro] = useState(paraCampoLocal(livro.encontro_em ?? null))
  const [local, setLocal] = useState(livro.encontro_local ?? '')
  const avisar = useAviso()

  async function salvarEncontro(limpar = false) {
    const dados = limpar
      ? { encontro_em: null, encontro_local: null }
      : { encontro_em: encontro ? new Date(encontro).toISOString() : null, encontro_local: local.trim() || null }
    // busca antes de salvar: se falhar, nada muda e não nasce um encontro repetido
    const { data: atual, error: erroBusca } = await supabase.from('encontros').select('id').eq('livro_id', livro.id).order('data', { ascending: false }).limit(1).maybeSingle()
    if (erroBusca) return avisar('Não foi possível salvar o encontro', 'erro')
    const { error } = await supabase.from('livros').update(dados).eq('id', livro.id)
    if (error) return avisar('Não foi possível salvar o encontro', 'erro')
    if (!limpar && dados.encontro_em) {
      // mantém o Modo Encontro (roteiro e presença) com a mesma data e local
      const { error: erroEnc } = atual
        ? await supabase.from('encontros').update({ data: dados.encontro_em, local: dados.encontro_local, updated_at: new Date().toISOString() }).eq('id', atual.id)
        : await supabase.from('encontros').insert({ livro_id: livro.id, data: dados.encontro_em, local: dados.encontro_local, roteiro: ROTEIRO_PADRAO })
      if (erroEnc) { onMudou(); return avisar('A data foi salva, mas o roteiro do encontro não acompanhou. Salve de novo.', 'erro') }
    }
    if (limpar) {
      // cancela o encontro marcado (o que já aconteceu fica no histórico)
      await supabase.from('encontros').delete().eq('livro_id', livro.id).gt('data', new Date().toISOString())
      setEncontro(''); setLocal('')
    }
    avisar(limpar ? 'Encontro removido do Início' : 'Encontro salvo: aparece no Início de todos')
    onMudou()
  }


  return (
    <div className="max-w-md mx-auto px-5 mt-6 space-y-4">
      {editando ? (
        <EditarLivro livro={livro} onCancelar={() => setEditando(false)} onSalvo={() => { setEditando(false); onMudou() }} />
      ) : (
        <div className="cartao p-5">
          <div className="flex gap-4">
            <CapaLivro titulo={livro.titulo} capa={livro.capa_url} mini className="w-[72px] shrink-0 shadow-md shadow-marinho/20" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-dourado-escuro dark:text-dourado">Leitura do ciclo</p>
              <p className="font-serif text-xl text-marinho dark:text-bege leading-snug">{livro.titulo}</p>
              {livro.autor && <p className="legenda">{livro.autor}</p>}
              <p className="text-xs text-texto/65 dark:text-bege/55 mt-1">
                {livro.paginas_totais} páginas
                {livro.ciclo_inicio || livro.ciclo_fim ? `, ciclo ${livro.ciclo_inicio ? `de ${formatarData(livro.ciclo_inicio)} ` : ''}${livro.ciclo_fim ? `até ${formatarData(livro.ciclo_fim)}` : ''}` : ', sem datas do ciclo'}
              </p>
            </div>
          </div>
          <button onClick={() => setEditando(true)} className="botao-secundario mt-4 flex items-center justify-center gap-2">
            <Icone nome="pena" className="w-4 h-4" /> Editar livro e capa
          </button>
        </div>
      )}

      {resumo === null ? <div className="esqueleto h-32" /> : <ComoEstaOCiclo livro={livro} resumo={resumo} />}

      <div className="cartao p-5">
        <h2 className="titulo-secao">Próximo encontro</h2>
        <p className="legenda mt-1 mb-3">Aparece no Início de todos, com contagem regressiva.</p>
        <label className="rotulo" htmlFor="encontro-em">Data e hora</label>
        <input id="encontro-em" type="datetime-local" value={encontro} onChange={(e) => setEncontro(e.target.value)} className="campo" />
        <label className="rotulo mt-3" htmlFor="encontro-local">Local</label>
        <input id="encontro-local" value={local} maxLength={120} onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: Igreja, Sala dos Jovens" className="campo" />
        <div className="flex gap-2 mt-4">
          <button onClick={() => salvarEncontro()} disabled={!encontro} className="botao-primario">Salvar encontro</button>
          {livro.encontro_em && <button onClick={() => salvarEncontro(true)} className="botao-secundario">Remover</button>}
        </div>
        {onAbrirEncontro && (
          <button onClick={onAbrirEncontro} className="botao-texto mt-4 flex items-center gap-1.5">
            <Icone nome="calendario" className="w-4 h-4" /> Modo Encontro: mediação, roteiro e presença
          </button>
        )}
      </div>

      <div className="cartao p-5">
        <h2 className="titulo-secao">Encerrar este livro</h2>
        <p className="legenda mt-1">
          Você marca quem terminou e o livro vai para a Estante do clube. Quem ainda está lendo continua com ele como leitura pendente, no próprio ritmo. Nada é apagado.
        </p>
        <button onClick={() => setConfirmando(true)} className="botao-secundario mt-4">Concluir ciclo</button>
        {confirmando && (
          <EncerrarCiclo livro={livro} adminId={adminId} onFechar={() => setConfirmando(false)} onConcluido={() => { setConfirmando(false); onMudou() }} />
        )}
      </div>
    </div>
  )
}

// Panorama do ciclo em uma olhada: onde o grupo está, quanto falta e o que
// merece atenção. Sem ranking: números do conjunto, não classificação.
/** Quantos dias tem o ciclo, contando o primeiro e o último. */
function duracaoDoCiclo(l: LivroAtivo): number | null {
  if (!l.ciclo_inicio || !l.ciclo_fim) return null
  return Math.round((new Date(l.ciclo_fim + 'T12:00:00').getTime() - new Date(l.ciclo_inicio + 'T12:00:00').getTime()) / 86_400_000) + 1
}

function ComoEstaOCiclo({ livro, resumo }: { livro: LivroAtivo; resumo: ResumoCiclo }) {
  const [relatorio, setRelatorio] = useState(false)
  const r = resumo
  const avisos: { tom: 'alerta' | 'calmo'; texto: string }[] = []
  if (r.cicloVencido) avisos.push({ tom: 'alerta', texto: 'O ciclo passou da data de fim e o livro ainda está como leitura atual. Quando quiser, use "Concluir ciclo" abaixo.' })
  if (r.semPrimeiroAcesso) avisos.push({ tom: 'calmo', texto: `${contar(r.semPrimeiroAcesso, 'pessoa ainda não fez', 'pessoas ainda não fizeram')} o primeiro acesso. Na aba Membros dá para gerar a senha de novo.` })
  if (r.paradosSeteDias) avisos.push({ tom: 'calmo', texto: `${contar(r.paradosSeteDias, 'pessoa está', 'pessoas estão')} sem registrar há mais de uma semana. Pode ser só a vida corrida; um "como está a leitura?" costuma bastar.` })
  if (!r.jaLeram) avisos.push({ tom: 'calmo', texto: 'Ninguém registrou leitura neste livro ainda.' })

  const numeros: [string, string][] = [
    [String(r.mediaPct) + '%', 'média lida'],
    [`${r.jaLeram} de ${r.comAcesso}`, 'já leram'],
    [String(r.terminaram), r.terminaram === 1 ? 'terminou' : 'terminaram'],
    [r.diasRestantes === null ? '—' : String(r.diasRestantes), r.diasRestantes === 1 ? 'dia restante' : 'dias restantes']
  ]

  return (
    <div className="cartao p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="titulo-secao">Como está o ciclo</h2>
        {r.diasCorridos !== null && <span className="legenda shrink-0">dia {r.diasCorridos}{r.diasRestantes !== null && !r.cicloVencido ? ` de ${duracaoDoCiclo(livro) ?? r.diasCorridos}` : ''}</span>}
      </div>

      <p className="font-serif text-[34px] leading-none text-marinho dark:text-bege mt-3 tabular">
        {r.paginasGrupo.toLocaleString('pt-BR')}
        <span className="text-base font-sans text-texto/65 dark:text-bege/55 ml-2">páginas lidas pelo clube</span>
      </p>
      <BarraBrilho pct={r.mediaPct} faiscas={false} className="mt-3" rotulo={`média de ${r.mediaPct}% do livro`} />

      <dl className="grid grid-cols-4 gap-1.5 mt-4 text-center">
        {numeros.map(([v, rot]) => (
          <div key={rot} className="rounded-xl bg-marinho/[0.04] dark:bg-bege/[0.05] px-1 py-2.5">
            <dt className="sr-only">{rot}</dt>
            <dd className="font-serif text-[19px] text-marinho dark:text-bege tabular leading-none whitespace-nowrap">{v}</dd>
            <p aria-hidden="true" className="text-[11px] text-texto/65 dark:text-bege/55 mt-1 leading-tight">{rot}</p>
          </div>
        ))}
      </dl>

      {avisos.length > 0 && (
        <ul className="mt-4 space-y-2">
          {avisos.map((a, i) => (
            <li key={i} className={`flex gap-2 text-sm leading-relaxed rounded-lg px-3 py-2 ${a.tom === 'alerta' ? 'bg-dourado/[0.12] text-marinho dark:text-bege' : 'bg-marinho/[0.04] dark:bg-bege/[0.05] text-texto/75 dark:text-bege/70'}`}>
              <Icone nome={a.tom === 'alerta' ? 'alvo' : 'lampada'} className="w-4 h-4 shrink-0 mt-0.5 text-dourado" />
              <span>{a.texto}</span>
            </li>
          ))}
        </ul>
      )}

      {r.metaDaSemana !== null && (
        <p className="text-sm text-texto/75 dark:text-bege/70 mt-4 leading-relaxed">
          O plano desta semana sugere chegar à página <strong className="text-marinho dark:text-bege">{r.metaDaSemana}</strong> de {livro.paginas_totais}. É referência, não cobrança.
        </p>
      )}

      <button onClick={() => setRelatorio(true)} className="botao-secundario mt-4 flex items-center justify-center gap-2">
        <Icone nome="baixar" className="w-4 h-4" /> Relatório do ciclo
      </button>
      <p className="legenda mt-1.5">Uma folha A4 com os números, quem participou, o encontro e o mural deste livro, para o arquivo do clube.</p>
      {relatorio && <RelatorioCiclo livro={livro} onFechar={() => setRelatorio(false)} />}
    </div>
  )
}

function EditarLivro({ livro, onCancelar, onSalvo }: { livro: LivroAtivo; onCancelar: () => void; onSalvo: () => void }) {
  const [titulo, setTitulo] = useState(livro.titulo)
  const [autor, setAutor] = useState(livro.autor ?? '')
  const [paginas, setPaginas] = useState(String(livro.paginas_totais))
  const [inicio, setInicio] = useState(livro.ciclo_inicio ?? '')
  const [fim, setFim] = useState(livro.ciclo_fim ?? '')
  const [capaUrl, setCapaUrl] = useState(livro.capa_url ?? '')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [previa, setPrevia] = useState<string | null>(livro.capa_url)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const avisar = useAviso()

  function escolherArquivo(f: File | null) {
    setArquivo(f)
    if (f) setPrevia(URL.createObjectURL(f))
  }

  async function salvar() {
    setErro(null)
    const n = parseInt(paginas, 10)
    if (!titulo.trim()) return setErro('O título não pode ficar vazio.')
    if (!n || n <= 0) return setErro('Informe o número de páginas.')
    if (inicio && fim && fim < inicio) return setErro('O fim do ciclo está antes do início.')
    setSalvando(true)
    try {
      let urlFinal: string | null = capaUrl.trim() || null
      let fonte: 'manual' | 'api' | undefined
      if (arquivo) {
        const { data: { user } } = await supabase.auth.getUser()
        const caminho = `${user?.id ?? 'admin'}/${crypto.randomUUID()}-${arquivo.name.replace(/[^\w.-]/g, '_')}`
        const { error: e1 } = await supabase.storage.from('capas-livros').upload(caminho, arquivo, { upsert: true, contentType: arquivo.type })
        if (e1) throw new Error('Não foi possível enviar a imagem: ' + e1.message)
        urlFinal = supabase.storage.from('capas-livros').getPublicUrl(caminho).data.publicUrl
        fonte = 'manual'
      }
      const { error } = await supabase.from('livros').update({
        titulo: titulo.trim(),
        autor: autor.trim() || null,
        paginas_totais: n,
        ciclo_inicio: inicio || null,
        ciclo_fim: fim || null,
        capa_url: urlFinal,
        ...(fonte ? { fonte_capa: fonte } : {})
      }).eq('id', livro.id)
      if (error) throw new Error(error.message)
      avisar('Livro atualizado para todos')
      onSalvo()
    } catch (e: any) {
      setErro(e.message ?? 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  const mudouPaginas = parseInt(paginas, 10) !== livro.paginas_totais

  return (
    <div className="cartao p-5 space-y-4 animate-subir-suave">
      <div className="flex items-center justify-between">
        <h2 className="titulo-secao">Editar livro</h2>
        <button onClick={onCancelar} aria-label="Fechar" className="p-1 text-texto/65 dark:text-bege/55"><Icone nome="x" /></button>
      </div>

      {/* capa */}
      <div className="flex gap-4 items-start">
        {previa
          ? <img src={previa} alt="Capa" className="w-20 h-[120px] object-cover rounded shadow" onError={() => setPrevia(null)} />
          : <div className="w-20 h-[120px] rounded border border-dashed border-dourado/50 flex items-center justify-center text-center text-xs text-texto/65 dark:text-bege/55 p-2">sem capa</div>}
        <div className="flex-1 space-y-2">
          <label className="botao-secundario flex items-center justify-center gap-2 cursor-pointer py-2.5">
            <Icone nome="imagem" className="w-4 h-4" /> {previa ? 'Trocar imagem' : 'Enviar imagem'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => escolherArquivo(e.target.files?.[0] ?? null)} />
          </label>
          {previa && (
            <button onClick={() => { setArquivo(null); setCapaUrl(''); setPrevia(null) }} className="w-full text-sm text-red-700 dark:text-red-400 py-1">
              Remover capa
            </button>
          )}
          <p className="text-xs text-texto/65 dark:text-bege/55">Foto da capa da edição que o grupo está lendo. Proporção de livro (em pé) fica melhor.</p>
        </div>
      </div>
      {!arquivo && (
        <div>
          <label className="rotulo" htmlFor="ed-capa">Ou link da imagem</label>
          <input id="ed-capa" value={capaUrl} onChange={(e) => { setCapaUrl(e.target.value); setPrevia(e.target.value || null) }} placeholder="https://…" className="campo" />
        </div>
      )}

      <div>
        <label className="rotulo" htmlFor="ed-titulo">Título</label>
        <input id="ed-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="ed-autor">Autor</label>
        <input id="ed-autor" value={autor} onChange={(e) => setAutor(e.target.value)} className="campo" />
      </div>
      <div>
        <label className="rotulo" htmlFor="ed-pag">Total de páginas</label>
        <input id="ed-pag" type="number" inputMode="numeric" min={1} value={paginas} onChange={(e) => setPaginas(e.target.value)} className="campo" />
        {mudouPaginas && (
          <p className="text-xs text-dourado-escuro dark:text-dourado mt-1.5">
            Isso muda o percentual de todos do grupo. Use para corrigir a edição (ex.: 208 para 160 páginas).
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="rotulo" htmlFor="ed-ini">Início do ciclo</label>
          <input id="ed-ini" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="ed-fim">Fim do ciclo</label>
          <input id="ed-fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="campo" />
        </div>
      </div>

      {erro && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{erro}</p>}
      <div className="flex gap-2">
        <button onClick={salvar} disabled={salvando} className="botao-primario">{salvando ? 'Salvando…' : 'Salvar alterações'}</button>
        <button onClick={onCancelar} className="botao-secundario">Cancelar</button>
      </div>
    </div>
  )
}

/** Converte ISO para o formato do campo datetime-local (hora local). */
function paraCampoLocal(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

interface Membro { id: string; nome_exibicao: string; nome_completo: string; role: string; senha_temporaria: boolean }
interface StatusAuth { id: string; email: string; ultimo_acesso: string | null; suspenso: boolean }

function Membros({ livroId, adminId, resumo }: { livroId: string | null; adminId: string; resumo: ResumoCiclo | null }) {
  const [membros, setMembros] = useState<Membro[] | null>(null)
  const [ultima, setUltima] = useState<Map<string, string>>(new Map())
  const [auth, setAuth] = useState<Map<string, StatusAuth>>(new Map())
  const [aberto, setAberto] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<{ id: string; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [criando, setCriando] = useState(false)
  const [confirmar, setConfirmar] = useState<'nova_senha' | 'suspender' | null>(null)
  const avisar = useAviso()

  async function carregar() {
    const { data } = await supabase.from('perfis').select('id, nome_exibicao, nome_completo, role, senha_temporaria').order('nome_exibicao')
    setMembros((data ?? []) as Membro[])
    if (livroId) {
      const { data: regs } = await supabase.from('registros_leitura').select('membro_id, registrado_em').eq('livro_id', livroId)
      const m = new Map<string, string>()
      for (const r of regs ?? []) if (!m.has(r.membro_id) || r.registrado_em > m.get(r.membro_id)!) m.set(r.membro_id, r.registrado_em)
      setUltima(m)
    }
    chamarAdmin<{ membros: StatusAuth[] }>('status')
      .then((r) => setAuth(new Map(r.membros.map((x) => [x.id, x]))))
      .catch(() => setAuth(new Map()))
  }
  useEffect(() => { carregar() }, [livroId])

  const noCiclo = new Map((resumo?.membros ?? []).map((m) => [m.id, m]))

  async function acao(m: Membro, tipo: 'nova_senha' | 'suspender' | 'reativar') {
    setOcupado(true)
    try {
      const r = await chamarAdmin<{ senha?: string }>(tipo, { membro_id: m.id })
      if (tipo === 'nova_senha' && r.senha) {
        setMensagem({ id: m.id, texto: mensagemAcesso(m.nome_exibicao, auth.get(m.id)?.email ?? '(e-mail)', r.senha, true) })
      } else {
        avisar(tipo === 'suspender' ? `Acesso de ${m.nome_exibicao} suspenso` : `Acesso de ${m.nome_exibicao} reativado`)
      }
      carregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível concluir', 'erro')
    } finally {
      setOcupado(false)
      setConfirmar(null)
    }
  }

  return (
    <div className="max-w-md mx-auto mt-6">
      <div className="px-5">
        <button onClick={() => setCriando((v) => !v)} className="botao-primario flex items-center justify-center gap-2">
          <Icone nome="mais" className="w-4 h-4" /> {criando ? 'Fechar' : 'Criar acesso para um membro'}
        </button>
      </div>
      {criando && <CriarAcesso onCriado={carregar} />}

      {resumo && resumo.comAcesso > 0 && (
        <div className="px-5 mt-4">
          <dl className="cartao grid grid-cols-3 divide-x divide-marinho/[0.07] dark:divide-bege/[0.07] py-3 text-center">
            {([
              [`${resumo.jaLeram} de ${resumo.comAcesso}`, 'já leram'],
              [String(resumo.leramNaSemana), 'nos 7 dias'],
              [String(resumo.terminaram), resumo.terminaram === 1 ? 'terminou' : 'terminaram']
            ] as [string, string][]).map(([v, rot]) => (
              <div key={rot} className="px-1">
                <dt className="sr-only">{rot}</dt>
                <dd className="font-serif text-xl text-marinho dark:text-bege tabular leading-none">{v}</dd>
                <p aria-hidden="true" className="text-[11px] text-texto/65 dark:text-bege/55 mt-1">{rot}</p>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="px-5 mt-4">
        {membros === null && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="esqueleto h-14" />)}</div>}
        <ul className="cartao divide-y divide-marinho/[0.07] dark:divide-bege/[0.07]">
          {membros?.map((m) => {
            const a = auth.get(m.id)
            return (
              <li key={m.id} className="px-4 py-3">
                <button onClick={() => { setAberto(aberto === m.id ? null : m.id); setMensagem(null); setConfirmar(null) }} className="w-full flex items-center gap-3 text-left" aria-expanded={aberto === m.id}>
                  <Avatar nome={m.nome_exibicao} tamanho={34} />
                  <div className="flex-1 min-w-0">
                    <p className="flex items-center gap-2 text-[15px] font-medium text-marinho dark:text-bege">
                      <span className="truncate">{m.nome_exibicao}</span>
                      {m.role === 'admin' && <span className="selo shrink-0 !px-2 !py-0 !text-[11px]">admin</span>}
                      {a?.suspenso && <span className="shrink-0 rounded-full border border-red-700/40 px-2 text-[11px] font-medium text-red-700 dark:text-red-400">suspenso</span>}
                    </p>
                    <p className="text-xs text-texto/65 dark:text-bege/55 truncate">
                      {m.senha_temporaria ? 'ainda não fez o primeiro acesso' : ultima.has(m.id) ? `leu ${tempoRelativo(ultima.get(m.id)!)}` : 'sem leitura neste livro'}
                    </p>
                    {(noCiclo.get(m.id)?.paginas ?? 0) > 0 && (
                      <div className="flex items-center gap-2 mt-1.5">
                        <BarraBrilho
                          pct={noCiclo.get(m.id)!.pct} altura="h-1" faiscas={false} className="flex-1"
                          rotulo={`${noCiclo.get(m.id)!.paginas} páginas lidas neste livro`}
                        />
                        <span className="text-[11px] tabular text-texto/65 dark:text-bege/55 shrink-0">
                          {noCiclo.get(m.id)!.terminou ? 'terminou' : `${noCiclo.get(m.id)!.pct}%`}
                        </span>
                      </div>
                    )}
                  </div>
                  <Icone nome="abrir" className={`w-5 h-5 shrink-0 text-texto/60 dark:text-bege/55 transition-transform ${aberto === m.id ? 'rotate-180' : ''}`} />
                </button>
                {aberto === m.id && (
                  <div className="mt-3.5 mb-1 space-y-3 animate-subir-suave">
                    {a?.email && <p className="text-xs text-texto/65 dark:text-bege/55 break-all">{a.email}{a.ultimo_acesso ? `, último login ${tempoRelativo(a.ultimo_acesso)}` : ''}</p>}
                    {confirmar ? (
                      <Confirmar
                        ocupado={ocupado} perigo={confirmar === 'suspender'}
                        acao={confirmar === 'suspender' ? 'Suspender' : 'Gerar senha'}
                        texto={confirmar === 'suspender'
                          ? `${m.nome_exibicao} não vai mais conseguir entrar no app até você reativar. Se já estiver com o app aberto, pode continuar por até 1 hora. Nada é apagado.`
                          : `A senha atual de ${m.nome_exibicao} deixa de valer, e você recebe uma nova para enviar.`}
                        onCancelar={() => setConfirmar(null)} onConfirmar={() => acao(m, confirmar)}
                      />
                    ) : (
                      <div className={`grid gap-2 ${m.id !== adminId ? 'grid-cols-2' : ''}`}>
                        <button disabled={ocupado} onClick={() => setConfirmar('nova_senha')} className="botao-secundario !py-2.5 text-sm">Nova senha</button>
                        {m.id !== adminId && (a?.suspenso
                          ? <button disabled={ocupado} onClick={() => acao(m, 'reativar')} className="botao-secundario !py-2.5 text-sm">Reativar acesso</button>
                          : <button disabled={ocupado} onClick={() => setConfirmar('suspender')} className="rounded-xl border border-red-700/35 py-2.5 text-sm font-semibold text-red-700 dark:text-red-400 disabled:opacity-50">Suspender acesso</button>)}
                      </div>
                    )}
                    {mensagem?.id === m.id && (
                      <div className="rounded-lg bg-marinho/[0.03] dark:bg-bege/[0.04] p-3 space-y-2">
                        <p className="text-sm whitespace-pre-wrap text-texto dark:text-bege select-all">{mensagem.texto}</p>
                        <a href={`https://wa.me/?text=${encodeURIComponent(mensagem.texto)}`} target="_blank" rel="noopener" className="botao-texto">Enviar pelo WhatsApp</a>
                      </div>
                    )}
                    <LeiturasAnteriores membroId={m.id} nome={m.nome_exibicao} />
                    <p className="text-[11px] text-texto/65 dark:text-bege/55">Reavaliar a permanência de alguém é decisão do grupo (metade mais 1).</p>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {membros && <p className="legenda text-center mt-3">{membros.length} {membros.length === 1 ? 'pessoa' : 'pessoas'} com acesso</p>}
      </div>
    </div>
  )
}

// Mensagem pronta para o grupo do WhatsApp, montada com os números do ciclo.
// O admin lê, edita se quiser e manda; nada sai daqui sozinho.
function AvisoDaSemana({ livro, resumo }: { livro: LivroAtivo; resumo: ResumoCiclo }) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState(() => mensagemDaSemana(livro, resumo))
  const avisar = useAviso()

  useEffect(() => { setTexto(mensagemDaSemana(livro, resumo)) }, [livro.id, resumo])

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      avisar('Mensagem copiada')
    } catch {
      avisar('Não foi possível copiar; selecione o texto e copie à mão', 'erro')
    }
  }

  return (
    <div className="cartao p-5">
      <h2 className="titulo-secao">Mensagem da semana</h2>
      <p className="legenda mt-1 mb-3">
        Um aviso pronto para o grupo, com o andamento do ciclo. Sem ranking e sem nomes. Você pode editar antes de enviar.
      </p>
      {!aberto ? (
        <button onClick={() => setAberto(true)} className="botao-secundario flex items-center justify-center gap-2">
          <Icone nome="pena" className="w-4 h-4" /> Montar a mensagem
        </button>
      ) : (
        <div className="space-y-3">
          <label className="sr-only" htmlFor="aviso-semana">Texto da mensagem</label>
          <textarea
            id="aviso-semana" value={texto} onChange={(e) => setTexto(e.target.value)} rows={12}
            className="campo font-sans text-[14px] leading-relaxed resize-y"
          />
          <div className="grid grid-cols-2 gap-2">
            <button onClick={copiar} className="botao-secundario flex items-center justify-center gap-2">
              <Icone nome="copiar" className="w-4 h-4" /> Copiar
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener"
              className="botao-primario flex items-center justify-center gap-2"
            >
              <Icone nome="whatsapp" className="w-4 h-4" /> WhatsApp
            </a>
          </div>
          <button onClick={() => { setTexto(mensagemDaSemana(livro, resumo)); avisar('Texto recomposto') }} className="botao-texto">
            Voltar ao texto sugerido
          </button>
        </div>
      )}
    </div>
  )
}

function ConfigClube({ livro, resumo, adminId, onAbrirIndicacoes }: { livro: LivroAtivo | null; resumo: ResumoCiclo | null; adminId: string; onAbrirIndicacoes?: () => void }) {
  const [padrao, setPadrao] = useState<boolean | null>(null)
  const [baixando, setBaixando] = useState(false)
  const avisar = useAviso()

  useEffect(() => { buscarPadraoClube().then(setPadrao) }, [])

  async function salvarPadrao(v: boolean) {
    const { error } = await supabase.from('config_clube').update({ contagem_padrao: v, atualizado_em: new Date().toISOString() }).eq('id', 1)
    if (error) return avisar('Não foi possível salvar', 'erro')
    setPadrao(v)
    try { localStorage.setItem('bereanos-streak-contagem-padrao', v ? '1' : '0') } catch { /* ok */ }
    avisar(v ? 'Sequência e conquistas aparecem para quem segue o padrão' : 'Sequência e conquistas ficam escondidas para quem segue o padrão')
  }

  async function backup() {
    setBaixando(true)
    try {
      const [regs, notas, pres, compras] = await Promise.all([
        // de 1.000 em 1.000: o backup não pode sair cortado quando o histórico crescer
        buscarTodas(() => supabase.from('registros_leitura').select('id, registrado_em, origem, paginas_lidas, minutos_lidos, tempo_minutos, perfis(nome_exibicao), livros(titulo)').order('registrado_em').order('id')),
        buscarTodas(() => supabase.from('anotacoes').select('id, created_at, tipo, pagina, referencia, texto, compartilhada, perfis!anotacoes_membro_id_fkey(nome_exibicao), livros(titulo)').eq('compartilhada', true).order('created_at').order('id')),
        supabase.from('presencas').select('perfis(nome_exibicao), encontros(data, livros(titulo))'),
        // compras dos livros (0027); antes da migração, fica de fora sem travar o backup
        supabase.from('compras_livro').select('situacao, valor_centavos, pago_em, forma, entregue, observacao, perfis!compras_livro_membro_id_fkey(nome_exibicao), livros(titulo, preco_centavos)')
      ])
      if (regs.error || notas.error || pres.error) throw new Error('falha')
      const hoje = dataLocal(new Date())
      const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR')
      baixarCsv(`bereanos-registros-${hoje}.csv`, ['data', 'membro', 'livro', 'origem', 'páginas', 'minutos (convertidos em páginas)', 'tempo informado (min)'],
        ((regs.data ?? []) as any[]).map((r) => [quando(r.registrado_em), r.perfis?.nome_exibicao, r.livros?.titulo, r.origem, r.paginas_lidas, r.minutos_lidos, r.tempo_minutos]))
      baixarCsv(`bereanos-mural-${hoje}.csv`, ['data', 'membro', 'livro', 'tipo', 'página', 'referência', 'texto'],
        ((notas.data ?? []) as any[]).map((n) => [quando(n.created_at), n.perfis?.nome_exibicao, n.livros?.titulo, n.tipo, n.pagina, n.referencia, n.texto]))
      baixarCsv(`bereanos-presencas-${hoje}.csv`, ['encontro', 'livro', 'membro'],
        ((pres.data ?? []) as any[]).map((p) => [p.encontros?.data ? quando(p.encontros.data) : '', p.encontros?.livros?.titulo, p.perfis?.nome_exibicao]))
      if (!compras.error) {
        const v = (c?: number | null) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','))
        baixarCsv(`bereanos-compras-livros-${hoje}.csv`, ['livro', 'membro', 'situação', 'valor (R$)', 'pago em', 'forma', 'entregue', 'observação'],
          ((compras.data ?? []) as any[]).map((c) => [c.livros?.titulo, c.perfis?.nome_exibicao, c.situacao === 'nao_precisa' ? 'não precisa' : c.situacao, v(c.valor_centavos ?? c.livros?.preco_centavos), c.pago_em, c.forma, c.entregue ? 'sim' : 'não', c.observacao]))
      }
      avisar(compras.error ? 'Três planilhas baixadas' : 'Quatro planilhas baixadas')
    } catch {
      avisar('Não foi possível gerar o backup', 'erro')
    } finally {
      setBaixando(false)
    }
  }

  return (
    <div className="max-w-md mx-auto px-5 mt-6 space-y-4">
      {livro && resumo && <AvisoDaSemana livro={livro} resumo={resumo} />}

      <div className="cartao p-5">
        <h2 className="titulo-secao">Documentos do clube</h2>
        <p className="legenda mt-1 mb-2">Os PDFs oficiais do Sistema Institucional. Entram como são, sem alteração; para corrigir, troque o arquivo.</p>
        <GerenciarDocumentos adminId={adminId} />
      </div>

      <div className="cartao p-5">
        <h2 className="titulo-secao">Sequência e conquistas</h2>
        <p className="legenda mt-1 mb-3">
          Padrão do clube para quem não escolheu no próprio Perfil. A gamificação foi desativada pelo grupo em setembro de 2026; mudar este padrão é decisão do grupo.
        </p>
        {padrao === null ? <div className="esqueleto h-11" /> : (
          <div className="grid grid-cols-2 gap-2">
            {([[false, 'Esconder'], [true, 'Mostrar']] as [boolean, string][]).map(([v, r]) => (
              <button key={r} onClick={() => salvarPadrao(v)} aria-pressed={padrao === v}
                className={`rounded-xl border py-2.5 text-sm font-medium ${padrao === v ? 'border-dourado bg-dourado/10 text-dourado-escuro dark:text-dourado' : 'border-marinho/15 dark:border-bege/15 text-texto/70 dark:text-bege/60'}`}>
                {r}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="cartao p-5">
        <h2 className="titulo-secao">Backup</h2>
        <p className="legenda mt-1 mb-3">Baixa planilhas (CSV, abre no Excel): registros de leitura, anotações do mural, presenças nos encontros e compras dos livros. As anotações privadas de cada membro não entram.</p>
        <button onClick={backup} disabled={baixando} className="botao-secundario flex items-center justify-center gap-2">
          <Icone nome="baixar" className="w-4 h-4" /> {baixando ? 'Gerando…' : 'Baixar backup'}
        </button>
      </div>

      {onAbrirIndicacoes && (
        <div className="cartao p-5">
          <h2 className="titulo-secao">Próximas leituras</h2>
          <p className="legenda mt-1 mb-3">Indicações dos membros e o sorteio do próximo livro, registrado para todos verem.</p>
          <button onClick={onAbrirIndicacoes} className="botao-secundario">Abrir indicações e sorteio</button>
        </div>
      )}
      <p className="legenda text-center">{livro ? 'Destaques do clube: no mural, toque na estrela de uma anotação.' : ''}</p>
    </div>
  )
}

interface LivroCiclo { id: string; titulo: string; autor: string | null; capa_url: string | null; status: 'ativo' | 'concluido'; created_at: string; ciclo_inicio: string | null; ciclo_fim: string | null }

/**
 * Todos os ciclos já cadastrados. Permite reabrir um ciclo concluído por engano
 * (quando não há livro ativo) e excluir de vez um ciclo lançado errado.
 */
type LivroRelatorio = { id: string; titulo: string; autor: string | null; paginas_totais: number; ciclo_inicio: string | null; ciclo_fim: string | null }

function GerenciarCiclos({ ativoId, onMudou }: { ativoId: string | null; onMudou: () => void }) {
  const [livros, setLivros] = useState<LivroCiclo[] | null>(null)
  const [excluindo, setExcluindo] = useState<LivroCiclo | null>(null)
  const [relatorio, setRelatorio] = useState<LivroRelatorio | null>(null)
  const avisar = useAviso()

  async function carregar() {
    const { data } = await supabase.from('livros').select('id, titulo, autor, capa_url, status, created_at, paginas_totais, ciclo_inicio, ciclo_fim').order('created_at', { ascending: false })
    setLivros((data ?? []) as LivroCiclo[])
  }
  useEffect(() => { carregar() }, [ativoId])

  async function reabrir(l: LivroCiclo) {
    const { error } = await supabase.from('livros').update({ status: 'ativo' }).eq('id', l.id)
    if (error) return avisar('Não foi possível reabrir', 'erro')
    avisar(`${l.titulo} voltou a ser a leitura atual`)
    onMudou()
  }

  if (!livros || livros.length === 0) return null

  return (
    <div className="max-w-md mx-auto px-5 mt-4">
      <div className="cartao p-5">
        <h2 className="titulo-secao">Todos os ciclos</h2>
        <p className="legenda mt-1 mb-3">Reabra um ciclo concluído por engano ou exclua um livro cadastrado errado.</p>
        <ul className="divide-y divide-marinho/[0.07] dark:divide-bege/[0.08]">
          {livros.map((l) => (
            <li key={l.id} className="py-3 flex items-center gap-3">
              <CapaLivro titulo={l.titulo} capa={l.capa_url} mini className="w-9 shrink-0 shadow-sm" />
              <div className="flex-1 min-w-0">
                <p className="font-serif text-[17px] leading-snug text-marinho dark:text-bege line-clamp-2">{l.titulo}</p>
                <p className="text-xs text-texto/65 dark:text-bege/55 mt-0.5">
                  {l.status === 'ativo' && <span className="font-semibold text-dourado-escuro dark:text-dourado">Leitura atual · </span>}
                  {l.ciclo_inicio && l.ciclo_fim ? `${formatarData(l.ciclo_inicio)} a ${formatarData(l.ciclo_fim, { day: 'numeric', month: 'short', year: 'numeric' })}` : `cadastrado em ${formatarData(l.created_at)}`}
                </p>
              </div>
              <button onClick={() => setRelatorio(l as unknown as LivroRelatorio)} aria-label={`Relatório do ciclo de ${l.titulo}`}
                className="w-11 h-11 -mr-3 shrink-0 flex items-center justify-center rounded-full text-texto/65 dark:text-bege/60 hover:text-dourado-escuro dark:hover:text-dourado">
                <Icone nome="baixar" className="w-4 h-4" />
              </button>
              {l.status === 'concluido' && !ativoId && (
                <button onClick={() => reabrir(l)} className="text-xs font-semibold text-dourado-escuro dark:text-dourado px-2 py-1">Reabrir</button>
              )}
              <button onClick={() => setExcluindo(l)} aria-label={`Excluir ${l.titulo}`} className="w-11 h-11 -mr-3 shrink-0 flex items-center justify-center rounded-full text-texto/65 dark:text-bege/60 hover:text-red-700 dark:hover:text-red-400">
                <Icone nome="lixeira" className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
      {excluindo && <ExcluirCiclo livro={excluindo} onFechar={() => setExcluindo(null)} onExcluido={() => { setExcluindo(null); carregar(); onMudou() }} />}
      {relatorio && <RelatorioCiclo livro={relatorio} onFechar={() => setRelatorio(null)} />}
    </div>
  )
}

interface MembroCiclo { id: string; nome: string; pct: number; marcado: boolean; noApp: boolean }

/** Encerrar o ciclo: o admin confirma quem terminou; quem não terminou fica com a leitura pendente. */
function EncerrarCiclo({ livro, adminId, onFechar, onConcluido }: { livro: LivroAtivo; adminId: string; onFechar: () => void; onConcluido: () => void }) {
  const [membros, setMembros] = useState<MembroCiclo[] | null>(null)
  const [salvando, setSalvando] = useState(false)
  const avisar = useAviso()

  useEffect(() => {
    ;(async () => {
      const [p, r, conclusoes] = await Promise.all([
        supabase.from('perfis').select('id, nome_exibicao, ritmo_leitura_min_por_pagina').order('nome_exibicao'),
        supabase.from('registros_leitura').select('membro_id, paginas_lidas, minutos_lidos, registrado_em').eq('livro_id', livro.id),
        buscarConclusoes({ livroId: livro.id })
      ])
      const perfis = (p.data ?? []) as { id: string; nome_exibicao: string; ritmo_leitura_min_por_pagina: number | null }[]
      const ritmo = new Map(perfis.map((x) => [x.id, x.ritmo_leitura_min_por_pagina || 2]))
      const soma = new Map<string, number>()
      for (const x of (r.data ?? []) as { membro_id: string; paginas_lidas: number | null; minutos_lidos: number | null; registrado_em: string }[]) {
        soma.set(x.membro_id, (soma.get(x.membro_id) ?? 0) + paginasEquivalentes(x, ritmo.get(x.membro_id) ?? 2))
      }
      setMembros(perfis.map((m) => {
        const pct = Math.min(100, Math.round(((soma.get(m.id) ?? 0) / livro.paginas_totais) * 100))
        return { id: m.id, nome: m.nome_exibicao, pct, noApp: pct >= 100, marcado: pct >= 100 || conclusoes.get(`${livro.id}:${m.id}`) === 'terminou' }
      }).sort((a, b) => Number(b.marcado) - Number(a.marcado) || b.pct - a.pct))
    })()
  }, [livro.id])

  const terminaram = membros?.filter((m) => m.marcado).length ?? 0
  const continuam = membros?.filter((m) => !m.marcado && m.pct > 0).length ?? 0
  const naoComecaram = membros?.filter((m) => !m.marcado && m.pct === 0).length ?? 0

  async function concluir() {
    if (!membros) return
    setSalvando(true)
    // quem foi marcado à mão (terminou fora do app) fica registrado; desmarcados perdem a marca
    for (const m of membros) {
      if (m.noApp) continue
      const { error } = await marcarLeitura(livro.id, m.id, m.marcado ? 'terminou' : null, adminId)
      if (error && m.marcado) {
        setSalvando(false)
        return avisar('Não foi possível marcar quem terminou. Rode a atualização 0015 do banco e tente de novo.', 'erro')
      }
    }
    const { error } = await supabase.from('livros').update({ status: 'concluido' }).eq('id', livro.id)
    setSalvando(false)
    if (error) return avisar('Não foi possível concluir o ciclo', 'erro')
    avisar(continuam ? `Ciclo concluído. ${continuam} ${continuam === 1 ? 'pessoa continua' : 'pessoas continuam'} com a leitura pendente.` : 'Ciclo concluído')
    onConcluido()
  }

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={onFechar}>
      <div className="cartao w-full max-w-md p-5 max-h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="titulo-encerrar">
        <h2 id="titulo-encerrar" className="font-serif text-xl text-marinho dark:text-bege">Concluir {livro.titulo}</h2>
        <p className="text-sm text-texto/70 dark:text-bege/70 mt-1">
          Marque quem terminou o livro, inclusive quem leu fora do app. Quem chegou a 100% no app já vem marcado.
        </p>
        {!membros ? <div className="esqueleto h-40 mt-4" /> : (
          <ul className="mt-4 overflow-y-auto -mx-1 px-1 space-y-1.5">
            {membros.map((m) => (
              <li key={m.id}>
                <label className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${m.noApp ? '' : 'cursor-pointer'} ${m.marcado ? 'bg-dourado/10' : 'bg-marinho/[0.03] dark:bg-bege/[0.04]'}`}>
                  <input type="checkbox" checked={m.marcado} disabled={m.noApp}
                    onChange={() => setMembros((l) => l!.map((x) => (x.id === m.id ? { ...x, marcado: !x.marcado } : x)))}
                    className="w-5 h-5 accent-[#B8912F] shrink-0" />
                  <Avatar nome={m.nome} tamanho={30} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] text-marinho dark:text-bege truncate">{m.nome}</span>
                    <span className="block text-xs text-texto/65 dark:text-bege/55">
                      {m.noApp ? 'terminou no app' : m.marcado ? `terminou (marcado), ${m.pct}% no app` : m.pct > 0 ? `${m.pct}% no app: fica com a leitura pendente` : 'não registrou leitura deste livro'}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {membros && (
          <p className="text-sm text-marinho dark:text-bege mt-4">
            {terminaram} {terminaram === 1 ? 'terminou' : 'terminaram'}
            {continuam ? `, ${continuam} ${continuam === 1 ? 'continua' : 'continuam'} lendo` : ''}
            {naoComecaram ? `, ${naoComecaram} sem registro` : ''}.
          </p>
        )}
        <div className="flex gap-2 mt-4">
          <button onClick={concluir} disabled={!membros || salvando} className="botao-primario">{salvando ? 'Concluindo…' : 'Concluir ciclo'}</button>
          <button onClick={onFechar} className="botao-secundario">Cancelar</button>
        </div>
      </div>
    </div>,
    document.body
  )
}

function ExcluirCiclo({ livro, onFechar, onExcluido }: { livro: LivroCiclo; onFechar: () => void; onExcluido: () => void }) {
  const [contagem, setContagem] = useState<{ registros: number; leitores: number } | null>(null)
  const [texto, setTexto] = useState('')
  const [apagando, setApagando] = useState(false)
  const avisar = useAviso()

  useEffect(() => {
    ;(async () => {
      const r = await supabase.from('registros_leitura').select('membro_id').eq('livro_id', livro.id)
      setContagem({ registros: r.data?.length ?? 0, leitores: new Set((r.data ?? []).map((x) => x.membro_id)).size })
    })()
  }, [livro.id])

  async function excluir() {
    setApagando(true)
    const { error } = await supabase.from('livros').delete().eq('id', livro.id)
    if (error) {
      setApagando(false)
      return avisar('Não foi possível excluir o ciclo', 'erro')
    }
    // capa enviada pelo app: apaga o arquivo também
    const marca = '/capas-livros/'
    if (livro.capa_url?.includes(marca)) {
      const caminho = decodeURIComponent(livro.capa_url.split(marca)[1].split('?')[0])
      await supabase.storage.from('capas-livros').remove([caminho])
    }
    avisar('Ciclo excluído')
    onExcluido()
  }

  const confirmado = texto.trim().toUpperCase() === 'EXCLUIR'
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={onFechar}>
      <div className="cartao w-full max-w-md p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="titulo-excluir">
        <h2 id="titulo-excluir" className="font-serif text-xl text-marinho dark:text-bege">Excluir {livro.titulo}?</h2>
        <p className="text-[15px] text-texto/80 dark:text-bege/80 mt-2">
          Isso apaga o livro e tudo o que foi feito nele, para todos os membros, e não tem volta.
        </p>
        {contagem ? (
          <p className="text-sm text-red-800 dark:text-red-300 mt-3">
            Serão apagados {contagem.registros} {contagem.registros === 1 ? 'registro' : 'registros'} de leitura
            {contagem.leitores ? ` de ${contagem.leitores} ${contagem.leitores === 1 ? 'pessoa' : 'pessoas'}` : ''},
            {' '}todas as anotações (inclusive as privadas de cada membro), as sessões de foco, as metas e as conquistas deste livro.
          </p>
        ) : <div className="esqueleto h-10 mt-3" />}
        <p className="legenda mt-3">Se o livro só terminou, use “Concluir ciclo”: assim nada se perde e ele fica na Estante.</p>
        <label className="rotulo mt-4" htmlFor="confirmar-exclusao">Digite EXCLUIR para confirmar</label>
        <input id="confirmar-exclusao" value={texto} onChange={(e) => setTexto(e.target.value)} className="campo" autoComplete="off" autoCapitalize="characters" />
        <div className="flex gap-2 mt-4">
          <button onClick={excluir} disabled={!confirmado || apagando} className="w-full rounded-xl bg-red-800 text-white py-3 font-semibold disabled:opacity-40">
            {apagando ? 'Excluindo…' : 'Excluir de vez'}
          </button>
          <button onClick={onFechar} className="botao-secundario">Cancelar</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
