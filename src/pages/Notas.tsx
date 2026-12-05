import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { guardarTela, lerTela } from '../lib/cacheTela'
import { supabase, type Perfil } from '../lib/supabase'
import { apagarComDesfazer, useAviso } from '../components/Toast'
import Icone, { type NomeIcone } from '../components/Icone'
import Avatar from '../components/Avatar'
import { tempoRelativo } from '../lib/estatisticas'
import type { LivroAtivo } from './Inicio'
import RespostasMural from '../components/RespostasMural'
import ProtecaoSpoiler, { aFrente } from '../components/ProtecaoSpoiler'
import CadernoAnotacoes from '../components/CadernoAnotacoes'
import Vazio from '../components/Vazio'
import { entreAspas } from '../lib/regras'
import { useMinhaLeitura } from '../lib/leitura'

// Anotações de leitura: trecho, reflexão, pergunta para o encontro e aplicação
// (o "Aplicar" do lema). Privadas por padrão; o membro decide o que vai ao mural.

type Tipo = 'trecho' | 'reflexao' | 'pergunta' | 'aplicacao'
type Vista = 'minhas' | 'mural'
type Ordem = 'recentes' | 'antigas' | 'pagina'

interface Nota {
  id: string
  membro_id: string
  tipo: Tipo
  texto: string
  pagina: number | null
  compartilhada: boolean
  favorita: boolean
  created_at: string
  nome: string
  referencia: string | null
  comentario?: string | null
  livro_id: string
  livro_titulo?: string
}

const TIPOS: Record<Tipo, { rotulo: string; plural: string; icone: NomeIcone; dica: string }> = {
  trecho: { rotulo: 'Trecho', plural: 'Trechos', icone: 'aspas', dica: 'Copie a frase do livro exatamente como está.' },
  reflexao: { rotulo: 'Reflexão', plural: 'Reflexões', icone: 'lampada', dica: 'O que isso te fez pensar? Onde concorda ou discorda?' },
  pergunta: { rotulo: 'Pergunta', plural: 'Perguntas', icone: 'interrogacao', dica: 'Uma dúvida para examinar nas Escrituras ou levar ao encontro.' },
  aplicacao: { rotulo: 'Aplicação', plural: 'Aplicações', icone: 'alvo', dica: 'O que você quer praticar a partir desta leitura? Seja concreto: o quê, quando, com quem.' }
}

/** Cor de cada tipo no mapa do livro. */
const COR_TIPO: Record<Tipo, string> = {
  trecho: 'bg-dourado',
  reflexao: 'bg-marinho dark:bg-bege',
  pergunta: 'bg-[#4F6A99]',
  aplicacao: 'bg-[#6E8B5A]'
}

/** Ordem do resumo do caderno: o que mais se anota vem antes. */
const ORDEM_RESUMO: Tipo[] = ['trecho', 'reflexao', 'pergunta', 'aplicacao']

/** Ordem em que os tipos aparecem em listas e cópias. */
const ORDEM_TIPOS: Tipo[] = ['pergunta', 'trecho', 'reflexao', 'aplicacao']

export interface FiltroInicialNotas {
  vista: Vista
  filtro: Tipo | 'todas'
  novaTipo?: Tipo
  abrirCaderno?: boolean
  /** termo já digitado na busca global */
  busca?: string
  /** abre procurando em todos os livros, não só no do ciclo */
  todosLivros?: boolean
}

type Filtro = Tipo | 'todas' | 'favoritas' | 'escrituras' | 'destaques' | 'encontro'

interface Props {
  perfil: Perfil
  livro: LivroAtivo
  inicial?: FiltroInicialNotas | null
  onCompartilhar: (n: { tipo: Tipo; texto: string; pagina: number | null; autor: string; referencia?: string | null }) => void
}

export default function Notas({ perfil, livro, inicial, onCompartilhar }: Props) {
  const [vista, setVista] = useState<Vista>(inicial?.vista ?? 'minhas')
  const [notas, setNotas] = useState<Nota[] | null>(null)
  const [filtro, setFiltro] = useState<Filtro>(inicial?.filtro ?? 'todas')
  const [todosLivros, setTodosLivros] = useState(inicial?.todosLivros ?? false)
  const [referencia, setReferencia] = useState('')
  const [comentario, setComentario] = useState('')
  // a coluna "comentario" chega com a migração 0020; antes dela o campo fica escondido
  const [temComentario, setTemComentario] = useState(true)
  const [destaques, setDestaques] = useState<Set<string>>(new Set())
  const [busca, setBusca] = useState(inicial?.busca ?? '')
  const [ordem, setOrdem] = useState<Ordem>('recentes')
  const [editor, setEditor] = useState<{ id: string | null } | null>(null) // null = fechado; id null = nova
  const [tipo, setTipo] = useState<Tipo>('trecho')
  const [texto, setTexto] = useState('')
  const [pagina, setPagina] = useState('')
  const [noMural, setNoMural] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erroTabela, setErroTabela] = useState(false)
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [caderno, setCaderno] = useState(!!inicial?.abrirCaderno)
  const [revelarTudo, setRevelarTudo] = useState(false)
  const [revelados, setRevelados] = useState<Set<string>>(new Set())
  const [qtdMural, setQtdMural] = useState<number | null>(null)
  const [verResumo, setVerResumo] = useState(false)
  const [exportar, setExportar] = useState(false)
  // novidades do mural: o que os outros postaram desde a última vez que você abriu
  const chaveVisitaMural = `bereanos-streak-mural-visto-${perfil.id}-${livro.id}`
  const [novasMural, setNovasMural] = useState(0)
  useEffect(() => {
    if (vista === 'mural') {
      setNovasMural(0)
      try { localStorage.setItem(chaveVisitaMural, new Date().toISOString()) } catch { /* ok */ }
      return
    }
    let desde: string | null = null
    try { desde = localStorage.getItem(chaveVisitaMural) } catch { /* ok */ }
    if (!desde) return
    supabase.from('anotacoes').select('id', { count: 'exact', head: true }).eq('livro_id', livro.id).eq('compartilhada', true)
      .neq('membro_id', perfil.id).gt('created_at', desde)
      .then(({ count, error }) => setNovasMural(error ? 0 : count ?? 0))
  }, [vista, livro.id])
  // reações do mural (0021): por anotação, quantas de cada tipo e as minhas
  const [reacoes, setReacoes] = useState<Map<string, { ajudou: number; encontro: number; minhas: Set<TipoReacao> }>>(new Map())
  const [reacoesOk, setReacoesOk] = useState(false)
  useEffect(() => {
    supabase.from('anotacoes').select('id', { count: 'exact', head: true }).eq('livro_id', livro.id).eq('compartilhada', true)
      .then(({ count }) => setQtdMural(count ?? null))
  }, [livro.id, vista])
  const leitura = useMinhaLeitura(perfil, livro)
  const [menu, setMenu] = useState<string | null>(null) // ações extras abertas num cartão
  // respostas do mural contadas de uma vez (antes era uma busca por anotação)
  const [qtdRespostas, setQtdRespostas] = useState<Map<string, number> | null | 'erro'>(null)
  // página em que a pessoa está (null enquanto carrega: protege por garantia)
  const minhaPagina = leitura.carregando ? 0 : leitura.paginasLivro >= livro.paginas_totais ? null : leitura.paginasLivro
  const avisar = useAviso()
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set())
  const [recuperado, setRecuperado] = useState(false)
  // edição de anotação já salva: guarda o original para não perder mudanças sem querer
  const original = useRef<string>('')
  const [confirmarFechar, setConfirmarFechar] = useState(false)
  const estadoEditor = () => JSON.stringify([tipo, texto.trim(), pagina, referencia.trim(), comentario.trim(), noMural])
  function fecharEditor() {
    const mudou = !!editor?.id && estadoEditor() !== original.current
    if (mudou && !confirmarFechar) {
      setConfirmarFechar(true)
      setTimeout(() => setConfirmarFechar(false), 4000)
      return
    }
    // anotação nova: o rascunho já fica guardado e volta no próximo "Nova"
    if (!editor?.id && texto.trim()) avisar('Rascunho guardado. Ele volta quando você tocar em Nova.')
    setConfirmarFechar(false)
    setEditor(null)
  }
  useEffect(() => {
    if (!editor) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fecharEditor() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  // Rascunho da anotação nova: se a pessoa sair da tela ou o app fechar no
  // meio, o texto volta na próxima vez que tocar em "Nova".
  const chaveRascunho = `bereanos-streak-rascunho-${perfil.id}-${livro.id}`
  useEffect(() => {
    if (!editor || editor.id !== null) return
    try {
      if (texto.trim()) localStorage.setItem(chaveRascunho, JSON.stringify({ tipo, texto, pagina, referencia, noMural, comentario }))
      else localStorage.removeItem(chaveRascunho)
    } catch { /* ok */ }
  }, [editor, tipo, texto, pagina, referencia, noMural, comentario])
  function descartarRascunho() {
    try { localStorage.removeItem(chaveRascunho) } catch { /* ok */ }
    setRecuperado(false)
    setTexto(''); setPagina(''); setReferencia(''); setNoMural(false); setComentario('')
  }


  useEffect(() => {
    if (inicial?.novaTipo) { abrirNova(); setTipo(inicial.novaTipo) }
  }, [])

  const buscaGeral = todosLivros && vista === 'minhas'
  // ao voltar para a aba ou trocar Minhas/Mural, a lista de antes aparece na hora e se atualiza por trás
  const chaveNotas = `notas:${perfil.id}:${livro.id}:${vista}:${buscaGeral}`
  useEffect(() => {
    const guardadas = lerTela<Nota[]>(chaveNotas)
    if (guardadas) { setNotas(guardadas); carregar(true) } else carregar()
  }, [chaveNotas])
  useEffect(() => { if (notas) guardarTela(chaveNotas, notas) }, [notas])

  // reações das anotações que estão na tela do mural
  const idsMural = vista === 'mural' ? (notas ?? []).map((n) => n.id).join(',') : ''
  async function carregarReacoes() {
    const ids = idsMural ? idsMural.split(',') : []
    if (!ids.length) { setReacoes(new Map()); return }
    supabase.from('respostas_mural').select('anotacao_id').in('anotacao_id', ids).then(({ data, error }) => {
      if (error) return setQtdRespostas('erro')
      const m = new Map<string, number>()
      for (const r of (data ?? []) as { anotacao_id: string }[]) m.set(r.anotacao_id, (m.get(r.anotacao_id) ?? 0) + 1)
      setQtdRespostas(m)
    })
    const { data, error } = await supabase.from('reacoes_mural').select('anotacao_id, membro_id, tipo').in('anotacao_id', ids)
    if (error) { setReacoesOk(false); return } // banco ainda sem a 0021
    setReacoesOk(true)
    const m = new Map<string, { ajudou: number; encontro: number; minhas: Set<TipoReacao> }>()
    for (const r of (data ?? []) as { anotacao_id: string; membro_id: string; tipo: TipoReacao }[]) {
      const x = m.get(r.anotacao_id) ?? { ajudou: 0, encontro: 0, minhas: new Set<TipoReacao>() }
      x[r.tipo]++
      if (r.membro_id === perfil.id) x.minhas.add(r.tipo)
      m.set(r.anotacao_id, x)
    }
    setReacoes(m)
  }
  useEffect(() => { carregarReacoes() }, [idsMural])

  async function alternarReacao(n: Nota, tipo: TipoReacao) {
    const atual = reacoes.get(n.id) ?? { ajudou: 0, encontro: 0, minhas: new Set<TipoReacao>() }
    const tem = atual.minhas.has(tipo)
    const novo = { ...atual, minhas: new Set(atual.minhas), [tipo]: atual[tipo] + (tem ? -1 : 1) }
    if (tem) novo.minhas.delete(tipo); else novo.minhas.add(tipo)
    setReacoes((m) => new Map(m).set(n.id, novo))
    const { error } = tem
      ? await supabase.from('reacoes_mural').delete().eq('anotacao_id', n.id).eq('membro_id', perfil.id).eq('tipo', tipo)
      : await supabase.from('reacoes_mural').insert({ anotacao_id: n.id, membro_id: perfil.id, tipo })
    if (error) { avisar('Não foi possível marcar agora', 'erro'); carregarReacoes() }
  }

  // mural ao vivo: quando alguém posta, edita ou tira uma anotação deste livro
  useEffect(() => {
    if (vista !== 'mural') return
    let espera: ReturnType<typeof setTimeout> | null = null
    const canal = supabase.channel(`mural-${livro.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'anotacoes', filter: `livro_id=eq.${livro.id}` }, () => {
        if (espera) clearTimeout(espera)
        espera = setTimeout(() => carregar(true), 600)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reacoes_mural' }, () => {
        if (espera) clearTimeout(espera)
        espera = setTimeout(() => carregarReacoes(), 600)
      })
      .subscribe()
    return () => { if (espera) clearTimeout(espera); supabase.removeChannel(canal) }
  }, [livro.id, vista])

  async function carregar(silencioso = false) {
    if (!silencioso) setNotas(null)
    const montar = (campos: string) => {
      let q = supabase
        .from('anotacoes')
        .select(campos)
        .order('created_at', { ascending: false })
      if (!buscaGeral) q = q.eq('livro_id', livro.id)
      return vista === 'minhas' ? q.eq('membro_id', perfil.id) : q.eq('compartilhada', true)
    }
    if (vista === 'mural') {
      supabase.from('destaques').select('anotacao_id').then(({ data }) => setDestaques(new Set((data ?? []).map((d) => d.anotacao_id))))
    }
    const base = 'id, membro_id, livro_id, tipo, texto, pagina, referencia, compartilhada, favorita, created_at, perfis!anotacoes_membro_id_fkey(nome_exibicao), livros(titulo)'
    let { data, error } = await montar(base + ', comentario')
    if (error) {
      // banco ainda sem a 0020: busca sem o comentário
      const r = await montar(base)
      data = r.data as typeof data; error = r.error
      if (!error) setTemComentario(false)
    } else setTemComentario(true)
    if (error) {
      setErroTabela(true)
      setNotas([])
      return
    }
    setErroTabela(false)
    setNotas((data ?? []).map((n: any) => ({ ...n, nome: n.perfis?.nome_exibicao ?? 'Membro', livro_titulo: n.livros?.titulo })))
  }

  function abrirNova() {
    setEditor({ id: null })
    let r: { tipo: Tipo; texto: string; pagina: string; referencia: string; noMural: boolean } | null = null
    try { r = JSON.parse(localStorage.getItem(chaveRascunho) ?? 'null') } catch { r = null }
    setTipo(r?.tipo ?? 'trecho')
    setTexto(r?.texto ?? '')
    // sem rascunho, a página já vem com a página em que a pessoa está
    setPagina(r?.pagina || (!leitura.carregando && leitura.paginasLivro > 0 ? String(Math.min(leitura.paginasLivro, livro.paginas_totais)) : ''))
    setReferencia(r?.referencia ?? '')
    setComentario((r as any)?.comentario ?? '')
    setNoMural(r?.noMural ?? false)
    setRecuperado(!!r?.texto)
  }

  function abrirEdicao(n: Nota) {
    setEditor({ id: n.id })
    setTipo(n.tipo)
    setTexto(n.texto)
    setPagina(n.pagina ? String(n.pagina) : '')
    setReferencia(n.referencia ?? '')
    setComentario(n.comentario ?? '')
    setNoMural(n.compartilhada)
    original.current = JSON.stringify([n.tipo, n.texto.trim(), n.pagina ? String(n.pagina) : '', (n.referencia ?? '').trim(), (n.comentario ?? '').trim(), n.compartilhada])
    setConfirmarFechar(false)
    setMenu(null)
  }

  async function salvar() {
    if (!texto.trim() || !editor) return
    setSalvando(true)
    const pg = pagina ? parseInt(pagina, 10) : NaN
    const campos: Record<string, unknown> = { tipo, texto: texto.trim(), pagina: pg > 0 ? Math.min(pg, livro.paginas_totais) : null, referencia: referencia.trim() || null, compartilhada: noMural }
    // comentário só existe para trecho; em outro tipo, o que foi escrito ali sai
    if (temComentario) campos.comentario = tipo === 'trecho' && comentario.trim() ? comentario.trim() : null
    const { error } = editor.id
      ? await supabase.from('anotacoes').update(campos).eq('id', editor.id)
      : await supabase.from('anotacoes').insert({ ...campos, membro_id: perfil.id, livro_id: livro.id })
    setSalvando(false)
    if (error) return avisar('Não foi possível salvar a anotação', 'erro')
    avisar(editor.id ? 'Anotação atualizada' : noMural ? 'Anotação salva e posta no mural' : 'Anotação salva')
    if (!editor.id) { try { localStorage.removeItem(chaveRascunho) } catch { /* ok */ } }
    setRecuperado(false)
    setEditor(null)
    carregar(true) // atualiza no lugar, sem a lista sumir
  }

  async function alternarDestaque(n: Nota) {
    const tem = destaques.has(n.id)
    const { error } = tem
      ? await supabase.from('destaques').delete().eq('anotacao_id', n.id)
      : await supabase.from('destaques').insert({ anotacao_id: n.id, created_by: perfil.id })
    if (error) return avisar('Não foi possível alterar o destaque', 'erro')
    setDestaques((d) => { const x = new Set(d); if (tem) x.delete(n.id); else x.add(n.id); return x })
    avisar(tem ? 'Saiu dos destaques do clube' : 'Entrou nos destaques do clube')
  }

  async function atualizar(n: Nota, campos: Partial<Nota>, msg: string) {
    setNotas((lista) => lista?.map((x) => (x.id === n.id ? { ...x, ...campos } : x)) ?? null)
    const { error } = await supabase.from('anotacoes').update(campos).eq('id', n.id)
    if (error) {
      avisar('Não foi possível alterar', 'erro')
      carregar()
    } else if (msg) avisar(msg)
  }

  function excluir(n: Nota) {
    setConfirmando(null)
    const antes = notas
    apagarComDesfazer({
      avisar, texto: n.membro_id === perfil.id ? 'Anotação apagada' : 'Anotação retirada do mural',
      esconder: () => setNotas((l) => l?.filter((x) => x.id !== n.id) ?? null),
      restaurar: () => setNotas(antes),
      apagar: async () => {
        if (n.membro_id === perfil.id) return !(await supabase.from('anotacoes').delete().eq('id', n.id)).error
        // Anotação de outro membro: o admin só tira do mural; o texto continua
        // no caderno de quem escreveu (migração 0019).
        const { error } = await supabase.rpc('retirar_do_mural', { anotacao: n.id })
        return !error
      }
    })
  }

  async function copiarUma(n: Nota) {
    const corpo = n.tipo === 'trecho' ? entreAspas(n.texto) : n.texto
    const onde = [n.pagina ? `p. ${n.pagina}` : '', n.referencia ?? ''].filter(Boolean).join(' · ')
    const quem = n.membro_id === perfil.id ? '' : `\n(${n.nome})`
    try {
      await navigator.clipboard.writeText(`${corpo}${n.comentario ? `\n\n${n.comentario}` : ''}${onde ? `\n${onde}` : ''}${quem}`)
      avisar('Anotação copiada')
    } catch {
      avisar('Não foi possível copiar', 'erro')
    }
  }

  async function copiarParaEncontro() {
    // só deste livro, mesmo quando a busca está em todos os livros
    const minhas = (notas ?? []).filter((n) => n.membro_id === perfil.id && n.livro_id === livro.id)
    if (minhas.length === 0) return avisar('Você ainda não tem anotações neste livro', 'erro')
    const porTipo = (t: Tipo) => minhas.filter((n) => n.tipo === t).sort((a, b) => (a.pagina ?? 9999) - (b.pagina ?? 9999))
    const linha = (n: Nota) => `${n.pagina ? `(p. ${n.pagina}) ` : ''}${n.tipo === 'trecho' ? entreAspas(n.texto) : n.texto}${n.comentario ? `\n  Comentário: ${n.comentario}` : ''}${n.referencia ? ` [${n.referencia}]` : ''}`
    const partes = [`${livro.titulo}${livro.autor ? `, ${livro.autor}` : ''}`, `Anotações de ${perfil.nome_exibicao}`]
    ORDEM_TIPOS.forEach((t) => {
      const l = porTipo(t)
      if (l.length) partes.push('', `${TIPOS[t].plural}:`, ...l.map((n) => `- ${linha(n)}`))
    })
    try {
      await navigator.clipboard.writeText(partes.join('\n'))
      avisar('Anotações copiadas. Cole no WhatsApp ou no bloco de notas.')
    } catch {
      avisar('Não foi possível copiar', 'erro')
    }
  }

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    let l = (notas ?? []).filter((n) =>
      (filtro === 'todas' || (filtro === 'favoritas' ? n.favorita : filtro === 'escrituras' ? !!n.referencia : filtro === 'destaques' ? destaques.has(n.id) : filtro === 'encontro' ? (reacoes.get(n.id)?.encontro ?? 0) > 0 : n.tipo === filtro)) &&
      (!termo || n.texto.toLowerCase().includes(termo) || (n.comentario ?? '').toLowerCase().includes(termo) || (n.referencia ?? '').toLowerCase().includes(termo) ||
        (n.livro_titulo ?? '').toLowerCase().includes(termo) || (vista === 'mural' && n.nome.toLowerCase().includes(termo)))
    )
    if (ordem === 'pagina') l = [...l].sort((a, b) => (a.pagina ?? 99999) - (b.pagina ?? 99999))
    else if (ordem === 'antigas') l = [...l].reverse()
    // "Para o encontro": as mais marcadas pelo grupo primeiro
    if (filtro === 'encontro') l = [...l].sort((a, b) => (reacoes.get(b.id)?.encontro ?? 0) - (reacoes.get(a.id)?.encontro ?? 0))
    // procurando em todos os livros: juntas por livro, na ordem em que aparecem
    if (buscaGeral && ordem !== 'pagina') {
      const ordemLivro = new Map<string, number>()
      l.forEach((n) => { if (!ordemLivro.has(n.livro_id)) ordemLivro.set(n.livro_id, ordemLivro.size) })
      l = [...l].sort((a, b) => ordemLivro.get(a.livro_id)! - ordemLivro.get(b.livro_id)!)
    }
    return l
  }, [notas, filtro, busca, ordem, vista, destaques, reacoes, buscaGeral])

  const ocultasAFrente = vista === 'mural' ? visiveis.filter((n) => !revelados.has(n.id) && aFrente(n, perfil.id, minhaPagina)).length : 0

  const contagem = useMemo(() => {
    const c = { trecho: 0, reflexao: 0, pergunta: 0, aplicacao: 0 }
    for (const n of notas ?? []) if (n.livro_id === livro.id) c[n.tipo]++
    return c
  }, [notas])

  const filtros: Filtro[] = vista === 'minhas'
    ? ['todas', 'favoritas', 'trecho', 'reflexao', 'pergunta', 'aplicacao', 'escrituras']
    : ['todas', ...(reacoesOk ? ['encontro' as Filtro] : []), 'destaques', 'trecho', 'reflexao', 'pergunta', 'aplicacao', 'escrituras']
  // mapa do livro: anotações deste livro com página, para ver onde a leitura rendeu mais
  const mapa = useMemo(() => (notas ?? []).filter((n) => n.livro_id === livro.id && n.membro_id === perfil.id && !!n.pagina && n.pagina <= livro.paginas_totais), [notas])
  const trechoMaisAnotado = useMemo(() => {
    if (mapa.length < 3) return null
    const faixas = new Map<string, number>()
    for (const n of mapa) { const f = faixaDePaginas(n.pagina); faixas.set(f, (faixas.get(f) ?? 0) + 1) }
    const [f, q] = [...faixas.entries()].sort((a, b) => b[1] - a[1])[0]
    return q >= 2 ? f.toLowerCase() : null
  }, [mapa])
  const filtroSemResultado = filtro !== 'todas' && (notas?.length ?? 0) > 0
  const ROTULO_FILTRO: Record<string, string> = { todas: 'Todas', favoritas: 'Favoritas', escrituras: 'Com referência bíblica', destaques: 'Destaques do clube', encontro: 'Para o encontro' }

  return (
    <div className="min-h-screen px-5 pt-8 pb-28">
      {caderno && <CadernoAnotacoes perfil={perfil} livro={livro} paginaAtual={leitura.paginasLivro} onFechar={() => setCaderno(false)} />}
      <div className="max-w-md mx-auto">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-[30px] text-marinho dark:text-bege">Anotações</h1>
            <p className="legenda mt-0.5 truncate">{livro.titulo}</p>
          </div>
          {!editor && vista === 'minhas' && notas && notas.some((n) => n.livro_id === livro.id) && (
            <div className="relative">
              <button onClick={() => setExportar((v) => !v)} aria-expanded={exportar} aria-haspopup="menu"
                className="flex items-center gap-1.5 rounded-full border border-marinho/20 dark:border-bege/20 px-3.5 py-2 text-sm font-semibold text-marinho dark:text-bege">
                <Icone nome="baixar" className="w-4 h-4" /> Exportar
              </button>
              {exportar && <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => setExportar(false)} className="fixed inset-0 z-10 cursor-default" />}
              {exportar && (
                <div role="menu" className="absolute right-0 top-full mt-2 z-20 w-56 cartao p-1.5 shadow-lg animate-subir-suave">
                  <button role="menuitem" onClick={() => { setExportar(false); copiarParaEncontro() }} className="w-full flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-marinho/[0.04] dark:hover:bg-bege/[0.05]">
                    <Icone nome="copiar" className="w-4 h-4 mt-0.5 text-dourado-escuro dark:text-dourado shrink-0" />
                    <span><span className="block text-sm font-semibold text-marinho dark:text-bege">Copiar texto</span><span className="block text-xs text-texto/65 dark:text-bege/55">Organizado por tipo e página</span></span>
                  </button>
                  <button role="menuitem" onClick={() => { setExportar(false); setCaderno(true) }} className="w-full flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-marinho/[0.04] dark:hover:bg-bege/[0.05]">
                    <Icone nome="nota" className="w-4 h-4 mt-0.5 text-dourado-escuro dark:text-dourado shrink-0" />
                    <span><span className="block text-sm font-semibold text-marinho dark:text-bege">Baixar em PDF</span><span className="block text-xs text-texto/65 dark:text-bege/55">Caderno para imprimir ou guardar</span></span>
                  </button>
                </div>
              )}
            </div>
          )}
          {!editor && (
            <button onClick={abrirNova}
              className="flex items-center gap-1.5 rounded-full bg-marinho dark:bg-dourado text-bege dark:text-noite px-4 py-2 text-sm font-semibold hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado">
              <Icone nome="mais" className="w-4 h-4" traco={2} /> Nova
            </button>
          )}
        </div>

        {/* editor num painel que sobe de baixo: a lista fica onde estava */}
        {editor && createPortal(
          <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-3" onClick={fecharEditor}>
          <div className="cartao w-full max-w-md max-h-[92vh] overflow-y-auto p-5 rounded-b-none sm:rounded-b-2xl animate-subir-suave" role="dialog" aria-modal="true" aria-label={editor.id ? 'Editar anotação' : 'Nova anotação'} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="titulo-secao">{editor.id ? 'Editar anotação' : 'Nova anotação'}</h2>
              {confirmarFechar
                ? <button onClick={fecharEditor} className="text-xs font-semibold text-red-700 dark:text-red-400">Descartar alterações?</button>
                : <button onClick={fecharEditor} aria-label="Fechar" className="p-1 text-texto/65 dark:text-bege/55"><Icone nome="x" /></button>}
            </div>
            <div className="grid grid-cols-4 gap-1.5 mb-4">
              {(Object.keys(TIPOS) as Tipo[]).map((t) => (
                <button key={t} type="button" onClick={() => setTipo(t)}
                  className={`rounded-xl border py-2.5 flex flex-col items-center gap-1 text-[13px] font-medium transition-colors ${
                    tipo === t ? 'border-dourado bg-dourado/10 text-dourado-escuro dark:text-dourado' : 'border-marinho/15 dark:border-bege/15 text-texto/70 dark:text-bege/60'
                  }`}>
                  <Icone nome={TIPOS[t].icone} />
                  {TIPOS[t].rotulo}
                </button>
              ))}
            </div>
            {recuperado && (
              <p className="text-xs text-dourado-escuro dark:text-dourado mb-2 flex items-center gap-2">
                Rascunho recuperado.
                <button type="button" onClick={descartarRascunho} className="underline underline-offset-2">Descartar</button>
              </p>
            )}
            <textarea aria-label="Texto da anotação" value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} maxLength={2000} autoFocus placeholder={TIPOS[tipo].dica}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salvar() } }}
              className={`campo resize-none ${tipo === 'trecho' ? 'font-serif italic text-[18px]' : ''}`} />
            <div className="flex items-center justify-end mt-1">
              <p className={`text-xs tabular ${texto.length > 1800 ? 'text-dourado-escuro dark:text-dourado font-semibold' : 'text-texto/65 dark:text-bege/55'}`}>{texto.length}/2000</p>
            </div>
            {tipo === 'trecho' && temComentario && (
              <label className="block mt-2">
                <span className="text-sm text-texto/70 dark:text-bege/70">Seu comentário <span className="text-texto/65 dark:text-bege/55">(opcional)</span></span>
                <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={2} maxLength={1000}
                  placeholder="O que esse trecho te fez pensar? Fica separado do texto do livro." className="campo mt-1 py-2 resize-none text-[15px]" />
              </label>
            )}
            <label className="block mt-2">
              <span className="text-sm text-texto/70 dark:text-bege/70">Referência bíblica <span className="text-texto/65 dark:text-bege/55">(opcional)</span></span>
              <input value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={80} placeholder="Ex.: Atos 17:11" className="campo mt-1 py-2" />
            </label>
            <div className="flex items-center gap-3 mt-3">
              <label className="flex items-center gap-2 text-sm text-texto/70 dark:text-bege/70">
                Página
                <input type="number" inputMode="numeric" min={1} max={livro.paginas_totais} value={pagina} onChange={(e) => setPagina(e.target.value)} className="campo w-20 py-1.5 text-center" />
              </label>
              {!leitura.carregando && leitura.paginasLivro > 0 && pagina !== String(Math.min(leitura.paginasLivro, livro.paginas_totais)) && (
                <button type="button" onClick={() => setPagina(String(Math.min(leitura.paginasLivro, livro.paginas_totais)))} className="chip text-[12px]" title="Usar a página em que você está">
                  p. {Math.min(leitura.paginasLivro, livro.paginas_totais)}
                </button>
              )}
              <label className="ml-auto flex items-center gap-2 text-sm text-texto/70 dark:text-bege/70 cursor-pointer select-none">
                <input type="checkbox" checked={noMural} onChange={(e) => setNoMural(e.target.checked)} className="w-4 h-4 accent-[#B8912F]" />
                Pôr no mural
              </label>
            </div>
            {parseInt(pagina, 10) > livro.paginas_totais && (
              <p className="text-xs text-red-700 dark:text-red-400 mt-1.5">O livro tem {livro.paginas_totais} páginas. Confira o número.</p>
            )}
            {noMural && !!pagina && (
              <p className="text-xs text-texto/60 dark:text-bege/55 mt-1.5">No mural, quem ainda não chegou nessa página vê a anotação escondida até escolher revelar.</p>
            )}
            <div className="flex gap-2 mt-4">
              <button onClick={salvar} disabled={salvando || !texto.trim() || parseInt(pagina, 10) > livro.paginas_totais} className="botao-primario">{salvando ? 'Salvando…' : editor.id ? 'Salvar alterações' : 'Salvar anotação'}</button>
              <button onClick={fecharEditor} className="botao-secundario">{confirmarFechar ? 'Descartar alterações' : 'Cancelar'}</button>
            </div>
          </div>
          </div>,
          document.body
        )}

        <div className="grid grid-cols-2 p-1 rounded-xl bg-marinho/[0.06] dark:bg-bege/[0.06] mt-6" role="tablist">
          {([['minhas', 'Minhas'], ['mural', 'Mural do grupo']] as [Vista, string][]).map(([v, rotulo]) => (
            <button key={v} role="tab" aria-selected={vista === v} onClick={() => { setVista(v); if (v === 'mural') { setOrdem('recentes'); if (filtro === 'favoritas') setFiltro('todas') } }}
              className={`rounded-lg py-2 text-sm font-semibold transition-colors ${vista === v ? 'bg-folha dark:bg-noite-cartao text-marinho dark:text-bege shadow-sm' : 'text-texto/65 dark:text-bege/55'}`}>
              {rotulo}
              {v === 'mural' && vista !== 'mural' && novasMural > 0 ? (
                <span className="ml-1.5 inline-flex items-center justify-center h-5 px-1.5 rounded-full text-[11px] tabular align-[1px] bg-dourado text-marinho">{novasMural === 1 ? '1 nova' : `${novasMural} novas`}</span>
              ) : v === 'mural' && !!qtdMural && (
                <span className={`ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] tabular align-[1px] ${vista === 'mural' ? 'bg-dourado text-marinho' : 'bg-marinho/10 dark:bg-bege/10'}`}>{qtdMural}</span>
              )}
            </button>
          ))}
        </div>

        {/* resumo do caderno: uma linha; números e mapa ao tocar */}
        {vista === 'minhas' && notas && notas.length > 0 && (
          <section className="cartao mt-4 px-4 py-3" aria-label="Resumo das suas anotações">
            <button onClick={() => setVerResumo((v) => !v)} aria-expanded={verResumo} className="w-full flex items-center gap-3 text-left">
              <span className="flex-1 min-w-0 text-sm text-texto/75 dark:text-bege/70 truncate">
                {ORDEM_RESUMO.filter((t) => contagem[t] > 0).map((t) => `${contagem[t]} ${(contagem[t] === 1 ? TIPOS[t].rotulo : TIPOS[t].plural).toLowerCase()}`).join(' · ') || 'Nenhuma anotação neste livro ainda'}
              </span>
              <span className="flex items-center gap-1 text-xs font-semibold text-dourado-escuro dark:text-dourado shrink-0">
                {verResumo ? 'Fechar' : mapa.length >= 2 ? 'Ver mapa' : 'Detalhes'}
                <Icone nome="seta-direita" className={`w-3.5 h-3.5 transition-transform ${verResumo ? '-rotate-90' : 'rotate-90'}`} />
              </span>
            </button>
            {verResumo && (
              <div className="mt-4 space-y-4 animate-subir-suave">
                <dl className="flex justify-between gap-3">
                  {(Object.keys(TIPOS) as Tipo[]).map((t) => (
                    <button key={t} type="button" onClick={() => setFiltro(filtro === t ? 'todas' : t)} aria-pressed={filtro === t}
                      title={`Mostrar só ${TIPOS[t].plural.toLowerCase()}`}
                      className={`text-left rounded-lg -m-1 p-1 transition-colors ${filtro === t ? 'bg-dourado/15' : 'hover:bg-marinho/[0.04] dark:hover:bg-bege/[0.05]'}`}>
                      <dd className="font-serif tabular text-xl text-marinho dark:text-bege leading-none">{contagem[t]}</dd>
                      <dt className="text-[10px] text-texto/65 dark:text-bege/55 mt-0.5">{(contagem[t] === 1 ? TIPOS[t].rotulo : TIPOS[t].plural).toLowerCase()}</dt>
                    </button>
                  ))}
                </dl>
                {mapa.length >= 2 && (
                  <div className="pt-4 border-t border-marinho/[0.07] dark:border-bege/[0.08]">
                    <div className="flex items-baseline justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-[.14em] text-dourado-escuro dark:text-dourado">Onde você anotou</h2>
                      {trechoMaisAnotado && <span className="text-[11px] text-texto/65 dark:text-bege/55">mais anotado: {trechoMaisAnotado}</span>}
                    </div>
                    <div className="relative h-7 mt-3">
                      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-marinho/10 dark:bg-bege/10" />
                      {leitura.paginasLivro > 0 && (
                        <>
                          <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-dourado/25" style={{ width: `${Math.min(100, (leitura.paginasLivro / livro.paginas_totais) * 100)}%` }} />
                          {/* onde a pessoa está agora */}
                          <div className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2 rounded-full bg-marinho/60 dark:bg-bege/70" style={{ left: `${Math.min(100, (leitura.paginasLivro / livro.paginas_totais) * 100)}%` }} aria-hidden="true" />
                        </>
                      )}
                      {mapa.map((n) => (
                        <button key={n.id} type="button" onClick={() => { setOrdem('pagina'); setFiltro(n.tipo) }}
                          title={`${TIPOS[n.tipo].rotulo}, p. ${n.pagina}`} aria-label={`${TIPOS[n.tipo].rotulo} na página ${n.pagina}`}
                          className={`absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-folha dark:ring-noite-cartao ${COR_TIPO[n.tipo]}`}
                          style={{ left: `${Math.min(100, ((n.pagina ?? 1) / livro.paginas_totais) * 100)}%` }} />
                      ))}
                    </div>
                    <div className="flex justify-between text-[10px] text-texto/60 dark:text-bege/50 tabular">
                      <span>p. 1</span>
                      {leitura.paginasLivro > 0 && leitura.paginasLivro < livro.paginas_totais && <span>você está na p. {leitura.paginasLivro}</span>}
                      <span>p. {livro.paginas_totais}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
                      {ORDEM_TIPOS.filter((t) => mapa.some((n) => n.tipo === t)).map((t) => (
                        <span key={t} className="flex items-center gap-1.5 text-[11px] text-texto/70 dark:text-bege/60">
                          <span className={`w-2 h-2 rounded-full ${COR_TIPO[t]}`} /> {TIPOS[t].plural}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <div className="relative mt-4">
          <svg viewBox="0 0 24 24" className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-texto/65 dark:text-bege/55" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" />
          </svg>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={vista === 'mural' ? 'Buscar no mural ou por nome' : 'Buscar nas suas anotações'}
            className="campo pl-10" aria-label="Buscar anotações" />
        </div>

        <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1 sem-barra">
          {vista === 'minhas' && (
            <button onClick={() => setTodosLivros((v) => !v)} aria-pressed={todosLivros} title="Procurar nas anotações de todos os livros"
              className={`chip shrink-0 flex items-center gap-1 ${todosLivros ? 'chip-ativo' : ''}`}>
              <Icone nome="estante" className="w-3.5 h-3.5" /> Todos os livros
            </button>
          )}
          {filtros.map((f) => (
            <button key={f} onClick={() => setFiltro(f)} className={`chip shrink-0 ${filtro === f ? 'chip-ativo' : ''}`}>
              {ROTULO_FILTRO[f] ?? TIPOS[f as Tipo].plural}
            </button>
          ))}
          <button onClick={() => setOrdem((o) => (o === 'recentes' ? 'pagina' : o === 'pagina' ? 'antigas' : 'recentes'))} className="chip shrink-0 ml-auto flex items-center gap-1" title="Mudar a ordem: recentes, por página, mais antigas">
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" /></svg>
            {ordem === 'recentes' ? 'Recentes' : ordem === 'pagina' ? 'Por página' : 'Mais antigas'}
          </button>
        </div>

        {erroTabela && <p className="cartao p-4 mt-5 text-sm text-red-700 dark:text-red-400">Não foi possível carregar as anotações. Confira a conexão e tente de novo.</p>}
        {notas === null && <div className="space-y-3 mt-5">{[0, 1].map((i) => <div key={i} className="esqueleto h-24" />)}</div>}

        {notas !== null && visiveis.length === 0 && !erroTabela && (
          <Vazio
            titulo={busca || filtroSemResultado ? undefined : vista === 'minhas' ? 'Seu caderno começa aqui' : 'O mural está esperando'}
            texto={busca ? 'Nada encontrado com essa busca.' : filtroSemResultado ? `Nada em “${ROTULO_FILTRO[filtro] ?? TIPOS[filtro as Tipo].plural}” por enquanto.` : vista === 'minhas' ? 'Marque o que te chamou atenção na leitura. Isso ajuda muito na hora do encontro.' : 'Ninguém pôs anotações deste livro no mural ainda. A primeira pode ser sua.'}
            acao={busca || filtroSemResultado
              ? <button onClick={() => { setBusca(''); setFiltro('todas') }} className="botao-texto">Limpar busca e filtro</button>
              : vista === 'minhas' ? <button onClick={abrirNova} className="botao-texto">Criar a primeira</button> : undefined}
          />
        )}

        {vista === 'mural' && !revelarTudo && ocultasAFrente > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-dourado/10 border border-dourado/30 px-3.5 py-2.5 text-sm text-marinho dark:text-bege">
            <Icone nome="cadeado" className="w-4 h-4 text-dourado shrink-0" />
            <span className="flex-1">{ocultasAFrente === 1 ? '1 anotação é' : `${ocultasAFrente} anotações são`} de páginas que você ainda não leu.</span>
            <button onClick={() => setRevelarTudo(true)} className="botao-texto shrink-0">Revelar todas</button>
          </div>
        )}

        <ul className="space-y-3 mt-5">
          {visiveis.map((n, i) => {
            const minha = n.membro_id === perfil.id
            const protegida = vista === 'mural' && !revelarTudo && !revelados.has(n.id) && aFrente(n, perfil.id, minhaPagina)
            const longa = n.texto.length > 420 && !expandidas.has(n.id)
            // em "Por página", um título a cada 25 páginas ajuda a achar o trecho
            const grupo = ordem === 'pagina' ? faixaDePaginas(n.pagina) : null
            const novoGrupo = grupo !== null && (i === 0 || faixaDePaginas(visiveis[i - 1].pagina) !== grupo)
            const novoLivro = buscaGeral && ordem !== 'pagina' && (i === 0 || visiveis[i - 1].livro_id !== n.livro_id)
            return (
              <Fragment key={n.id}>
              {novoGrupo && <li className="pt-2 text-xs font-semibold uppercase tracking-[.14em] text-dourado-escuro dark:text-dourado" aria-hidden="true">{grupo}</li>}
              {novoLivro && <li className="pt-3 font-serif text-lg text-marinho dark:text-bege border-b border-dourado/30 pb-1">{n.livro_titulo ?? 'Livro'}</li>}
              <li className={`cartao p-4 ${(n.favorita && vista === 'minhas') || (vista === 'mural' && destaques.has(n.id)) ? 'border-dourado/45' : ''}`}>
                {buscaGeral && ordem === 'pagina' && n.livro_titulo && <p className="text-[11px] font-semibold text-texto/65 dark:text-bege/55 mb-1 truncate">{n.livro_titulo}</p>}
                {vista === 'mural' && destaques.has(n.id) && <p className="text-[11px] font-semibold text-dourado-escuro dark:text-dourado mb-1">Destaque do clube</p>}
                <div className="flex items-center gap-2 text-sm text-dourado-escuro dark:text-dourado mb-2">
                  <Icone nome={TIPOS[n.tipo].icone} className="w-4 h-4" />
                  <span className="font-medium">{TIPOS[n.tipo].rotulo}</span>
                  {n.pagina && <span className="text-texto/65 dark:text-bege/55">p. {n.pagina}</span>}
                  {minha && n.compartilhada && vista === 'minhas' && (
                    <span className="text-xs text-texto/65 dark:text-bege/55 flex items-center gap-1"><Icone nome="grupo" className="w-3.5 h-3.5" /> no mural</span>
                  )}
                  {minha && vista === 'minhas' && (
                    <button onClick={() => atualizar(n, { favorita: !n.favorita }, '')} aria-label={n.favorita ? 'Tirar das favoritas' : 'Marcar como favorita'} aria-pressed={n.favorita}
                      className={`ml-auto p-1 ${n.favorita ? 'text-dourado' : 'text-texto/30 dark:text-bege/30 hover:text-dourado'}`}>
                      <Estrela cheia={n.favorita} />
                    </button>
                  )}
                </div>
                <ProtecaoSpoiler ativo={protegida} pagina={n.pagina} minhaPagina={minhaPagina} onRevelar={() => setRevelados((r) => new Set(r).add(n.id))}>
                <p className={`texto-nota text-marinho dark:text-bege whitespace-pre-line ${longa ? 'line-clamp-[8]' : ''} ${n.tipo === 'trecho' ? 'font-serif italic text-[18px] leading-relaxed' : 'text-[15px] leading-relaxed'}`}>
                  <ComDestaque texto={n.tipo === 'trecho' ? entreAspas(n.texto) : n.texto} termo={busca} />
                </p>
                {n.texto.length > 420 && (
                  <button onClick={() => setExpandidas((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x })}
                    className="botao-texto text-sm mt-1">{longa ? 'Ler mais' : 'Mostrar menos'}</button>
                )}
                {n.comentario && (
                  <p className="mt-2 pl-3 border-l-2 border-dourado/50 text-[15px] leading-relaxed text-texto/80 dark:text-bege/75 whitespace-pre-line">
                    <ComDestaque texto={n.comentario} termo={busca} />
                  </p>
                )}
                </ProtecaoSpoiler>
                {n.referencia && (
                  <p className="inline-flex items-center gap-1.5 mt-2 rounded-full bg-marinho/[0.05] dark:bg-bege/[0.07] px-2.5 py-1 text-xs font-semibold text-marinho/80 dark:text-bege/80">
                    <Icone nome="livro" className="w-3.5 h-3.5 text-dourado" /> {n.referencia}
                  </p>
                )}
                <div className="flex items-center gap-2 mt-3">
                  {vista === 'mural' && <Avatar nome={n.nome} id={n.membro_id} tamanho={22} />}
                  <span className="text-xs text-texto/65 dark:text-bege/55">{vista === 'mural' ? `${n.nome}, ` : ''}{tempoRelativo(n.created_at)}</span>
                  <div className="ml-auto flex items-center">
                    {/* anotação protegida contra spoiler não vira imagem antes de ser revelada */}
                    {!protegida && <BotaoIcone icone="copiar" rotulo="Copiar texto" onClick={() => copiarUma(n)} />}
                    {!protegida && <BotaoIcone icone="imagem" rotulo="Criar imagem para compartilhar" onClick={() => onCompartilhar({ ...n, autor: n.membro_id === perfil.id ? perfil.nome_exibicao : n.nome })} />}
                    {minha && <BotaoIcone icone="reticencias" rotulo="Mais ações" ativo={menu === n.id} expandido={menu === n.id} onClick={() => setMenu(menu === n.id ? null : n.id)} />}
                    {vista === 'mural' && perfil.role === 'admin' && (
                      <button onClick={() => alternarDestaque(n)} aria-label={destaques.has(n.id) ? 'Tirar dos destaques' : 'Destacar para o clube'} title={destaques.has(n.id) ? 'Tirar dos destaques' : 'Destacar para o clube'}
                        className={`p-1.5 ${destaques.has(n.id) ? 'text-dourado' : 'text-texto/65 dark:text-bege/55 hover:text-dourado'}`}>
                        <Estrela cheia={destaques.has(n.id)} />
                      </button>
                    )}
                    {!minha && perfil.role === 'admin' && (confirmando === n.id ? (
                      <button onClick={() => excluir(n)} className="text-xs font-semibold text-red-700 dark:text-red-400 px-2 py-1">Retirar do mural</button>
                    ) : (
                      <BotaoIcone icone="lixeira" rotulo="Retirar do mural (admin)" perigo onClick={() => setConfirmando(n.id)} />
                    ))}
                  </div>
                </div>
                {minha && menu === n.id && (
                  <div className="flex flex-wrap gap-2 mt-3 animate-subir-suave">
                    <button onClick={() => abrirEdicao(n)} className="chip !px-3 text-[13px] flex items-center gap-1.5"><Icone nome="pena" className="w-4 h-4" /> Editar</button>
                    <button onClick={() => { setMenu(null); atualizar(n, { compartilhada: !n.compartilhada }, n.compartilhada ? 'Agora só você vê' : 'Posta no mural') }}
                      className="chip !px-3 text-[13px] flex items-center gap-1.5"><Icone nome="grupo" className="w-4 h-4" /> {n.compartilhada ? 'Tirar do mural' : 'Pôr no mural'}</button>
                    <button onClick={() => { setMenu(null); excluir(n) }} className="chip !px-3 text-[13px] flex items-center gap-1.5 hover:!border-red-700/50 hover:!text-red-700 dark:hover:!text-red-400"><Icone nome="lixeira" className="w-4 h-4" /> Apagar</button>
                  </div>
                )}
                {vista === 'mural' && !protegida && reacoesOk && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {(['ajudou', 'encontro'] as TipoReacao[]).map((t) => {
                      const r = reacoes.get(n.id)
                      const marcada = !!r?.minhas.has(t)
                      const qtd = r?.[t] ?? 0
                      return (
                        <button key={t} onClick={() => alternarReacao(n, t)} aria-pressed={marcada}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${marcada ? 'border-dourado bg-dourado/15 text-dourado-escuro dark:text-dourado font-semibold' : 'border-marinho/15 dark:border-bege/15 text-texto/70 dark:text-bege/60 hover:border-dourado/60'}`}>
                          <Icone nome={REACOES[t].icone} className="w-3.5 h-3.5" />
                          {REACOES[t].rotulo}{qtd > 0 && <span className="tabular">· {qtd}</span>}
                        </button>
                      )
                    })}
                  </div>
                )}
                {vista === 'mural' && !protegida && <RespostasMural anotacaoId={n.id} perfil={perfil} autorNota={n.membro_id}
                  qtdInicial={qtdRespostas === 'erro' ? undefined : qtdRespostas === null ? null : (qtdRespostas.get(n.id) ?? 0)} />}
              </li>
              </Fragment>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

type TipoReacao = 'ajudou' | 'encontro'
const REACOES: Record<TipoReacao, { rotulo: string; icone: NomeIcone }> = {
  ajudou: { rotulo: 'Me ajudou', icone: 'lampada' },
  encontro: { rotulo: 'Levar ao encontro', icone: 'calendario' }
}

/** "p. 1–25", "p. 26–50"... ou "Sem página". */
function faixaDePaginas(pagina: number | null): string {
  if (!pagina) return 'Sem página'
  const ini = Math.floor((pagina - 1) / 25) * 25 + 1
  return `p. ${ini}–${ini + 24}`
}

/** Marca o termo buscado dentro do texto (sem diferenciar maiúsculas). */
function ComDestaque({ texto, termo }: { texto: string; termo: string }) {
  const t = termo.trim()
  if (t.length < 2) return <>{texto}</>
  const partes: ReactNode[] = []
  const baixo = texto.toLowerCase()
  const alvo = t.toLowerCase()
  let i = 0
  for (let j = baixo.indexOf(alvo); j !== -1; j = baixo.indexOf(alvo, i)) {
    if (j > i) partes.push(texto.slice(i, j))
    partes.push(<mark key={j} className="bg-dourado/30 text-inherit rounded px-0.5">{texto.slice(j, j + t.length)}</mark>)
    i = j + t.length
  }
  partes.push(texto.slice(i))
  return <>{partes}</>
}

function BotaoIcone({ icone, rotulo, onClick, ativo, perigo, expandido }: { icone: NomeIcone; rotulo: string; onClick: () => void; ativo?: boolean; perigo?: boolean; expandido?: boolean }) {
  return (
    <button onClick={onClick} aria-label={rotulo} title={rotulo} aria-expanded={expandido}
      className={`p-2.5 -m-0.5 rounded-lg transition-colors ${
        ativo ? 'text-dourado-escuro dark:text-dourado' : perigo ? 'text-texto/65 dark:text-bege/55 hover:text-red-700 dark:hover:text-red-400' : 'text-texto/65 dark:text-bege/55 hover:text-dourado-escuro dark:hover:text-dourado'
      }`}>
      <Icone nome={icone} className="w-[18px] h-[18px]" />
    </button>
  )
}

function Estrela({ cheia }: { cheia: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill={cheia ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />
    </svg>
  )
}
