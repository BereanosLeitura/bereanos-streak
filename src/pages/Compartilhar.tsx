import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as PE, type WheelEvent as WE } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { supabase, type Perfil } from '../lib/supabase'
import { useMinhaLeitura } from '../lib/leitura'
import { useAviso } from '../components/Toast'
import Icone from '../components/Icone'
import Miniaturas from '../components/compartilhar/Miniaturas'
import { Alternar, BotaoAcao, EditorFoto, Girando, Segmentado } from '../components/compartilhar/pecas'
import {
  FORMATOS, MODELOS_LEITURA, MODELOS_TEXTO, arquivoParaImagem, canvasParaArquivo, carregarImagem,
  desenharAdesivo, desenharLeitura, desenharTexto, dividirTexto, limiteDeCaracteres, SO_COM_FUNDO, FONTES_CARTAO, precarregarFontes, type FonteCartao,
  AJUSTE_PADRAO, MODELOS_COM_FOTO, VERSOES, type AjusteFoto,
  type CorAdesivo, type Formato, type ModeloLeitura, type ModeloTexto, type TipoTexto
} from '../lib/cartoes'
import type { LivroAtivo } from './Inicio'
import { calcularPanorama, calcularRetrospectiva, type Panorama, type Retrospectiva } from '../lib/infograficos'
import { chaveDia, contar, formatarData } from '../lib/estatisticas'
import { useCorDaCapa } from '../lib/corCapa'
import { entreAspas } from '../lib/regras'
import { buscarConclusoes } from '../lib/pendentes'
const HASHTAGS = '#ClubeDoLivroBereanos #Leitura #Livros'
import { useContagem } from '../lib/preferencias'

export interface PreCarga {
  modo: 'texto' | 'leitura'
  tipo?: TipoTexto
  texto?: string
  pagina?: number | null
  modeloLeitura?: ModeloLeitura
  autor?: string | null // quem escreveu a anotação (quando não é você)
  referencia?: string | null // referência bíblica da anotação
}

interface Props {
  perfil: Perfil
  livro: LivroAtivo
  preCarga: PreCarga | null
}

interface NotaResumo { id: string; tipo: TipoTexto; texto: string; pagina: number | null; referencia?: string | null }

type Aba = 'texto' | 'modelo' | 'ajustes'

const TIPOS: { id: TipoTexto; rotulo: string }[] = [
  { id: 'trecho', rotulo: 'Trecho' },
  { id: 'reflexao', rotulo: 'Reflexão' },
  { id: 'pergunta', rotulo: 'Pergunta' },
  { id: 'aplicacao', rotulo: 'Aplicação' }
]

const LIMITE_TEXTO = 1500
const CHAVE_VERSOES = 'bereanos-streak-versoes-cartao'
const CHAVE_RASCUNHO = 'bereanos-streak-rascunho-cartao'

interface Rascunho { livroId: string; tipo: TipoTexto; texto: string; pagina: string }
function lerRascunho(livroId: string): Rascunho | null {
  try {
    const r = JSON.parse(localStorage.getItem(CHAVE_RASCUNHO) || 'null') as Rascunho | null
    return r && r.livroId === livroId && r.texto ? r : null
  } catch { return null }
}

export default function Compartilhar({ perfil, livro, preCarga }: Props) {
  const leitura = useMinhaLeitura(perfil, livro)
  const contagem = useContagem()
  const [modo, setModo] = useState<'texto' | 'leitura'>(preCarga?.modo ?? 'texto')
  // formato e modelos ficam lembrados neste aparelho (a pré-escolha de outra tela vale mais)
  const lembrado = (() => { try { return JSON.parse(localStorage.getItem('bereanos-streak-compartilhar-escolhas') || '{}') as { formato?: Formato; modeloTexto?: ModeloTexto; modeloLeitura?: ModeloLeitura } } catch { return {} } })()
  const [formato, setFormato] = useState<Formato>(lembrado.formato && lembrado.formato in FORMATOS ? lembrado.formato : 'story')
  const [modeloTexto, setModeloTexto] = useState<ModeloTexto>(lembrado.modeloTexto && MODELOS_TEXTO.some((m) => m.id === lembrado.modeloTexto) ? lembrado.modeloTexto : 'pergaminho')
  const [modeloLeitura, setModeloLeitura] = useState<ModeloLeitura>(preCarga?.modeloLeitura ?? (lembrado.modeloLeitura && lembrado.modeloLeitura !== 'terminei' && MODELOS_LEITURA.some((m) => m.id === lembrado.modeloLeitura) ? lembrado.modeloLeitura : 'lendo'))
  useEffect(() => {
    try { localStorage.setItem('bereanos-streak-compartilhar-escolhas', JSON.stringify({ formato, modeloTexto, modeloLeitura })) } catch { /* ok */ }
  }, [formato, modeloTexto, modeloLeitura])
  // "Terminei" também vale para quem marcou o livro como lido (pela pessoa ou pelo admin)
  const [marcadoTerminou, setMarcadoTerminou] = useState(false)
  useEffect(() => {
    buscarConclusoes({ membroId: perfil.id, livroId: livro.id })
      .then((m) => setMarcadoTerminou(m.get(`${livro.id}:${perfil.id}`) === 'terminou')).catch(() => {})
  }, [livro.id])
  // quem já terminou abre em "Terminei", não em "Estou lendo" (a escolha feita na tela vale mais)
  const escolheuModelo = useRef(!!preCarga?.modeloLeitura)
  const jaTerminou = leitura.pct >= 100 || marcadoTerminou
  useEffect(() => {
    if (jaTerminou && !escolheuModelo.current) setModeloLeitura((m) => (m === 'lendo' ? 'terminei' : m))
  }, [jaTerminou])
  // sem texto vindo de uma anotação, volta o rascunho que ficou na tela
  const [rascunhoInicial] = useState(() => (preCarga?.texto ? null : lerRascunho(livro.id)))
  const [tipo, setTipo] = useState<TipoTexto>(preCarga?.tipo ?? rascunhoInicial?.tipo ?? 'trecho')
  const [texto, setTexto] = useState(preCarga?.texto ?? rascunhoInicial?.texto ?? '')
  const [pagina, setPagina] = useState(preCarga?.pagina ? String(preCarga.pagina) : rascunhoInicial?.pagina ?? '')
  const [referencia, setReferencia] = useState(preCarga?.referencia ?? '')
  const corLivro = useCorDaCapa(livro.capa_url)
  const [mostrarNome, setMostrarNome] = useState(true)
  // o nome no cartão de frase é de quem escreveu: você, ou o membro do mural
  const [autorTexto, setAutorTexto] = useState(preCarga?.autor ?? perfil.nome_exibicao)
  const [mostrarLivro, setMostrarLivro] = useState(true)
  const [fundo, setFundo] = useState<'com' | 'transparente'>('com')
  const [corAdesivo, setCorAdesivo] = useState<CorAdesivo>('claro')
  const [fonteCartao, setFonteCartaoEstado] = useState<FonteCartao>(() => {
    try { return (localStorage.getItem('bereanos-streak-fonte-cartao') as FonteCartao) || 'garamond' } catch { return 'garamond' }
  })
  useEffect(() => { precarregarFontes() }, [])
  function setFonteCartao(f: FonteCartao) {
    setFonteCartaoEstado(f)
    try { localStorage.setItem('bereanos-streak-fonte-cartao', f) } catch { /* ok */ }
  }
  const [parte, setParte] = useState(0)
  const [foto, setFoto] = useState<HTMLImageElement | null>(null)
  const [ajuste, setAjuste] = useState<AjusteFoto>(AJUSTE_PADRAO)
  const [mostrarCapa, setMostrarCapa] = useState(() => { try { return localStorage.getItem('bereanos-streak-mostrar-capa') !== '0' } catch { return true } })
  const [capaLado, setCapaLado] = useState(false)
  function mudarMostrarCapa(v: boolean) {
    setMostrarCapa(v)
    try { localStorage.setItem('bereanos-streak-mostrar-capa', v ? '1' : '0') } catch { /* ok */ }
  }
  const [versoes, setVersoes] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(CHAVE_VERSOES) || '{}') } catch { return {} }
  })
  const [capa, setCapa] = useState<HTMLImageElement | null>(null)
  const [notas, setNotas] = useState<NotaResumo[]>([])
  const [legenda, setLegenda] = useState('')
  const [legendaEditada, setLegendaEditada] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [retro, setRetro] = useState<Retrospectiva | null>(null)
  const [panorama, setPanorama] = useState<Panorama | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fotoRef = useRef<HTMLInputElement>(null)
  const avisar = useAviso()
  // um grupo de opções por vez; quem chega com o texto pronto já escolhe o modelo
  const [aba, setAba] = useState<Aba>(preCarga?.texto || preCarga?.modo === 'leitura' ? 'modelo' : 'texto')
  const abas: [Aba, string][] = modo === 'texto' ? [['texto', 'Texto'], ['modelo', 'Modelo'], ['ajustes', 'Ajustes']] : [['modelo', 'Modelo'], ['ajustes', 'Ajustes']]
  const [mais, setMais] = useState(false) // painel da legenda e das outras saídas
  useEffect(() => {
    if (!mais) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setMais(false) }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [mais])
  const textoRef = useRef<HTMLTextAreaElement>(null)
  // no celular, a barra fixa sai da frente enquanto o teclado está aberto
  const [digitando, setDigitando] = useState(false)
  function escrever() {
    // na hora, dentro do toque: senão o iPhone não abre o teclado
    flushSync(() => setAba('texto'))
    textoRef.current?.focus()
  }
  function mudarModo(m: 'texto' | 'leitura') {
    setModo(m)
    setLegendaEditada(false)
    if (m === 'leitura' && aba === 'texto') setAba('modelo')
    if (m === 'texto' && !texto.trim()) setAba('texto')
  }

  useEffect(() => {
    supabase.from('anotacoes').select('id, tipo, texto, pagina, referencia').eq('membro_id', perfil.id).eq('livro_id', livro.id)
      .order('created_at', { ascending: false }).limit(40)
      .then(({ data }) => setNotas((data ?? []) as NotaResumo[]))
    if (livro.capa_url) carregarImagem(livro.capa_url).then(setCapa).catch(() => setCapa(null))
  }, [livro.id])

  // dados extras só quando o modelo pede
  useEffect(() => {
    if (modo !== 'leitura') return
    if (modeloLeitura === 'retrospectiva' && !retro) calcularRetrospectiva(perfil.id, leitura.ritmo, livro).then(setRetro).catch(() => null)
    if (modeloLeitura === 'grupo' && !panorama) calcularPanorama(livro).then(setPanorama).catch(() => null)
  }, [modo, modeloLeitura, livro.id])
  // adesivo sem fundo não existe para os modelos de página inteira
  useEffect(() => { if (SO_COM_FUNDO.includes(modeloLeitura) && fundo === 'transparente') setFundo('com') }, [modeloLeitura])
  useEffect(() => { if (fundo === 'transparente' && SO_COM_FUNDO.includes(modeloLeitura)) setModeloLeitura('lendo') }, [fundo])

  // rascunho do texto: continua lá se a pessoa sair da tela e voltar
  useEffect(() => {
    try {
      if (texto.trim()) localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify({ livroId: livro.id, tipo, texto, pagina } satisfies Rascunho))
      else localStorage.removeItem(CHAVE_RASCUNHO)
    } catch { /* sem armazenamento: segue sem rascunho */ }
  }, [texto, tipo, pagina, livro.id])

  const modeloAtual = modo === 'texto' ? modeloTexto : modeloLeitura
  const listaVersoes = VERSOES[modeloAtual] ?? []
  const versao = Math.min(versoes[modeloAtual] ?? 0, Math.max(0, listaVersoes.length - 1))
  function escolherVersao(v: number) {
    const novo = { ...versoes, [modeloAtual]: v }
    setVersoes(novo)
    try { localStorage.setItem(CHAVE_VERSOES, JSON.stringify(novo)) } catch { /* ok */ }
  }

  const transparente = modo === 'leitura' && fundo === 'transparente'
  const precisaFoto = !transparente && ((modo === 'texto' && MODELOS_COM_FOTO.includes(modeloTexto)) || (modo === 'leitura' && modeloLeitura === 'foto-leitura'))
  const aceitaFoto = precisaFoto || (modo === 'texto' && modeloTexto === 'polaroid')

  const fonte = useMemo(() => {
    const pg = pagina ? `p. ${pagina}` : ''
    if (!mostrarLivro) return ''
    if (tipo === 'trecho') return [livro.autor, livro.titulo, pg].filter(Boolean).join(', ')
    return `Sobre ${livro.titulo}${pg ? `, ${pg}` : ''}`
  }, [tipo, pagina, livro, mostrarLivro])

  // texto longo: divide em partes que cabem com boa leitura em cada cartão
  const partes = useMemo(() => {
    const t = texto.trim()
    if (!t) return ['']
    const ps = dividirTexto(t, limiteDeCaracteres(modeloTexto, formato))
    if (ps.length === 1) return ps
    // reticências só quando a quebra caiu no meio de uma frase
    const fechada = (t: string) => /[.!?…;:]["”]?$/.test(t)
    return ps.map((p, i) => `${i > 0 && !fechada(ps[i - 1]) ? '…' : ''}${p}${i < ps.length - 1 && !fechada(p) ? '…' : ''}`)
  }, [texto, modeloTexto, formato])
  const parteAtual = Math.min(parte, partes.length - 1)
  useEffect(() => { if (parte > partes.length - 1) setParte(0) }, [partes.length])

  const semana = leitura.semana.map((d) => ({ rotulo: d.rotulo, paginas: d.paginas }))
  // tempo lido hoje: sessões de foco e tempo informado à mão
  const hojeChave = chaveDia(new Date())
  const minutosHoje = leitura.sessoes.filter((s) => chaveDia(s.fim) === hojeChave).reduce((a, s) => a + s.duracao_minutos, 0) +
    leitura.registros.filter((r) => r.origem === 'manual' && r.tempo_minutos && chaveDia(r.registrado_em) === hojeChave).reduce((a, r) => a + (r.tempo_minutos ?? 0), 0)
  const encontroValido = !!livro.encontro_em && new Date(livro.encontro_em).getTime() > Date.now() - 6 * 3_600_000
  const capaVisivel = mostrarCapa && mostrarLivro && !!capa
  const capaBaixa = !!capa && Math.min(capa.naturalWidth, capa.naturalHeight * 0.66) < 420
  const dadosLeitura = {
    fonteCartao,
    titulo: mostrarLivro ? livro.titulo : '',
    autor: mostrarLivro ? livro.autor : null,
    capa: mostrarLivro ? capa : null,
    pct: leitura.pct,
    paginas: leitura.paginasLivro,
    total: livro.paginas_totais,
    // quem escondeu a sequência não a vê nos cartões
    sequencia: contagem ? leitura.seq.dias : 0,
    nome: mostrarNome ? perfil.nome_exibicao : null,
    foto,
    ajuste,
    versao,
    mostrarCapa: capaVisivel,
    capaLado,
    semana,
    corLivro,
    encontro: livro.encontro_em ? { em: livro.encontro_em, local: livro.encontro_local ?? null } : null,
    hoje: { paginas: leitura.paginasHoje, minutos: minutosHoje, meta: perfil.meta_diaria_paginas ?? 10 },
    retro: retro ? {
      paginas: retro.paginas,
      dias: retro.dias,
      maiorSequencia: retro.maiorSequencia,
      sessoes: retro.sessoes,
      semContagem: !contagem,
      minutos: retro.minutos,
      anotacoes: retro.anotacoes.trecho + retro.anotacoes.reflexao + retro.anotacoes.pergunta + retro.anotacoes.aplicacao,
      destaque: retro.melhorDia ? { valor: String(retro.melhorDia.paginas), rotulo: 'páginas no melhor dia' } : null,
      periodo: retro.inicio && retro.fim
        ? (formatarData(retro.inicio) === formatarData(retro.fim) ? formatarData(retro.inicio) : `${formatarData(retro.inicio)} a ${formatarData(retro.fim)}`)
        : null,
      trecho: mostrarLivro && retro.trechoFavorito ? encurtar(retro.trechoFavorito.texto, 180) : null
    } : undefined,
    grupo: panorama ? {
      paginas: panorama.paginasGrupo,
      leitores: panorama.leitores,
      terminaram: panorama.terminaram,
      mural: panorama.mural.trecho + panorama.mural.reflexao + panorama.mural.pergunta + panorama.mural.aplicacao,
      mediaPct: panorama.mediaPct,
      dias: panorama.ultimos14.map((x) => ({ rotulo: 'DSTQQSS'[new Date(x.chave + 'T12:00:00').getDay()], paginas: x.paginas }))
    } : undefined
  }

  // hashtags: opcionais, desligadas por padrão, lembradas neste aparelho
  const [comHashtags, setComHashtags] = useState(() => { try { return localStorage.getItem('bereanos-streak-hashtags') === '1' } catch { return false } })
  useEffect(() => { try { localStorage.setItem('bereanos-streak-hashtags', comHashtags ? '1' : '0') } catch { /* ok */ } }, [comHashtags])
  // guia das áreas que o Instagram cobre no Story (foto de perfil em cima, resposta embaixo)
  const [verAreas, setVerAreas] = useState(false)

  // legenda automática (até a pessoa editar à mão)
  useEffect(() => {
    if (!legendaEditada) {
      const base = gerarLegenda()
      setLegenda(base && comHashtags ? `${base}\n\n${HASHTAGS}` : base)
    }
  }, [modo, tipo, texto, fonte, autorTexto, modeloLeitura, leitura.pct, leitura.paginasLivro, leitura.seq.dias, leitura.paginasSemana, mostrarLivro, legendaEditada, retro, panorama, comHashtags])

  function gerarLegenda(): string {
    const nomeLivro = mostrarLivro ? `${livro.titulo}${livro.autor ? `, de ${livro.autor}` : ''}` : ''
    if (modo === 'texto') {
      const t = texto.trim()
      if (!t) return ''
      if (tipo === 'trecho') return `${entreAspas(t)}${fonte ? `\n${fonte}` : ''}\n\nLendo com o Clube do Livro Bereanos.`
      if (tipo === 'reflexao') return `${t}${autorTexto !== perfil.nome_exibicao ? `\n(${autorTexto})` : ''}\n\n${nomeLivro ? `Reflexão da leitura de ${nomeLivro}.\n` : ''}Clube do Livro Bereanos`
      if (tipo === 'aplicacao') return `${t}\n\n${nomeLivro ? `O que levo para a vida da leitura de ${nomeLivro}.\n` : ''}Ler. Examinar. Dialogar. Aplicar.\nClube do Livro Bereanos`
      return `${t}\n\n${nomeLivro ? `Uma pergunta da leitura de ${nomeLivro}. ` : ''}O que você acha?`
    }
    const de = nomeLivro ? ` ${nomeLivro}` : ' o livro do ciclo'
    const s = leitura.seq.dias
    switch (modeloLeitura) {
      case 'progresso':
      case 'anel':
        return `Li ${leitura.pct}% de${de}: estou na página ${leitura.paginasLivro} de ${livro.paginas_totais}. Seguimos com o Clube do Livro Bereanos.`
      case 'semana':
        return `Minha semana de leitura: ${contar(leitura.paginasSemana, 'página', 'páginas')}. Uma página por vez, com o Clube do Livro Bereanos.`
      case 'constancia':
        return s === 1
          ? `Mais um dia de leitura${nomeLivro ? `, com ${nomeLivro}` : ''}. Uma página por vez, no Clube do Livro Bereanos.`
          : `${s} dias seguidos de leitura${nomeLivro ? `, lendo ${nomeLivro}` : ''}. Clube do Livro Bereanos.`
      case 'retrospectiva':
        return retro
          ? `Minha leitura de${de}: ${contar(retro.paginas, 'página', 'páginas')} em ${retro.dias} ${retro.dias === 1 ? 'dia' : 'dias'}${retro.anotacoes.trecho + retro.anotacoes.reflexao + retro.anotacoes.pergunta + retro.anotacoes.aplicacao ? `, com ${contar(retro.anotacoes.trecho + retro.anotacoes.reflexao + retro.anotacoes.pergunta + retro.anotacoes.aplicacao, 'anotação', 'anotações')}` : ''}. Clube do Livro Bereanos.`
          : ''
      case 'grupo':
        return panorama
          ? `${contar(panorama.paginasGrupo, 'página lida', 'páginas lidas')} pelo clube${nomeLivro ? ` em ${nomeLivro}` : ''}, por ${panorama.leitores} ${panorama.leitores === 1 ? 'leitor' : 'leitores'}. Ler. Examinar. Dialogar. Aplicar. Clube do Livro Bereanos.`
          : ''
      case 'jornada':
        return `Minha jornada em${de}: página ${leitura.paginasLivro} de ${livro.paginas_totais}, ${leitura.pct}% do caminho. Uma página por vez, com o Clube do Livro Bereanos.`
      case 'bilhete':
        return `Meu bilhete de leitura de${de}: página ${leitura.paginasLivro} de ${livro.paginas_totais}. Seguimos lendo com o Clube do Livro Bereanos.`
      case 'numeros':
        return `Minha leitura de${de} em números: ${leitura.pct}% lido, página ${leitura.paginasLivro} de ${livro.paginas_totais}${livro.paginas_totais - leitura.paginasLivro > 0 ? `, ${contar(livro.paginas_totais - leitura.paginasLivro, 'página falta', 'páginas faltam')}` : ''}. Clube do Livro Bereanos.`
      case 'marcador':
        return `O marcador está na página ${leitura.paginasLivro} de${de}. Uma página por vez, com o Clube do Livro Bereanos.`
      case 'comecei':
        return `Comecei a ler${nomeLivro ? ` ${nomeLivro}` : ' o livro do ciclo'}, com o Clube do Livro Bereanos. ${livro.paginas_totais} páginas pela frente.`
      case 'convite':
        return livro.encontro_em
          ? `Encontro do Clube do Livro Bereanos${nomeLivro ? ` sobre ${nomeLivro}` : ''}: ${new Date(livro.encontro_em).toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${livro.encontro_local ? `, ${livro.encontro_local}` : ''}.`
          : ''
      case 'hoje':
        return `Hoje li ${contar(leitura.paginasHoje, 'página', 'páginas')}${nomeLivro ? ` de ${nomeLivro}` : ''}. Uma página por vez, com o Clube do Livro Bereanos.`
      case 'trilha':
        return leitura.pct >= 100
          ? `Cheguei ao topo: terminei${de}. ${livro.paginas_totais} páginas com o Clube do Livro Bereanos.`
          : `Subindo página a página: estou na ${leitura.paginasLivro} de ${livro.paginas_totais}${nomeLivro ? `, lendo ${nomeLivro}` : ''}. Clube do Livro Bereanos.`
      case 'vela':
        return leitura.pct >= 100
          ? `Da primeira à última página${nomeLivro ? ` de ${nomeLivro}` : ''}. Clube do Livro Bereanos.`
          : `Lendo à luz da vela${nomeLivro ? `: ${nomeLivro}` : ''}. ${contar(livro.paginas_totais - leitura.paginasLivro, 'página falta', 'páginas faltam')}. Clube do Livro Bereanos.`
      case 'passaporte':
        return `Meu passaporte de leitura${nomeLivro ? `. Destino: ${nomeLivro}` : ''}. Página ${leitura.paginasLivro} de ${livro.paginas_totais}, com o Clube do Livro Bereanos.`
      case 'cinema':
        return `${leitura.pct >= 100 ? 'Sessão encerrada' : 'Em cartaz na minha estante'}${nomeLivro ? `: ${nomeLivro}` : ''}. Clube do Livro Bereanos.`
      case 'constelacao':
        return `Uma estrela a cada página: já li ${leitura.pct}%${nomeLivro ? ` de ${nomeLivro}` : ''}. Clube do Livro Bereanos.`
      case 'terminei':
        return `Terminei de ler${nomeLivro ? ` ${nomeLivro}` : ' mais um livro'}. ${livro.paginas_totais} páginas com o Clube do Livro Bereanos.`
      default:
        return `Estou lendo${de}, com o Clube do Livro Bereanos. Já li ${leitura.pct}%.`
    }
  }

  async function desenharEm(canvas: HTMLCanvasElement, indiceParte = parteAtual, f: Formato = formato, modelo: string = modeloAtual, v = versao) {
    if (modo === 'texto') {
      await desenharTexto(canvas, modelo as ModeloTexto, f, {
        fonteCartao, tipo, texto: partes[indiceParte], fonte, nome: mostrarNome ? autorTexto : null, foto, ajuste, versao: v,
        capa: mostrarLivro ? capa : null,
        referencia: referencia.trim() || null,
        parte: partes.length > 1 ? { i: indiceParte + 1, n: partes.length } : undefined
      })
    } else if (transparente) {
      await desenharAdesivo(canvas, modelo as ModeloLeitura, dadosLeitura, corAdesivo)
    } else {
      await desenharLeitura(canvas, modelo as ModeloLeitura, f, { ...dadosLeitura, versao: v })
    }
  }

  const modelosVisiveis: { id: string; nome: string }[] = (modo === 'texto' ? MODELOS_TEXTO : MODELOS_LEITURA)
    .filter((m) => !(transparente && SO_COM_FUNDO.includes(m.id as ModeloLeitura)) && !(!contagem && m.id === 'constancia'))
  const desenharMiniatura = (c: HTMLCanvasElement, id: string) => {
    const n = VERSOES[id as keyof typeof VERSOES]?.length ?? 1
    return desenharEm(c, parteAtual, formato, id, Math.min(versoes[id] ?? 0, n - 1))
  }
  // o que muda o desenho das miniaturas (o enquadramento da foto fica de fora: mudaria a cada gesto)
  const chaveMiniaturas = JSON.stringify([modo, formato, tipo, partes[parteAtual], fonte, mostrarNome, autorTexto, mostrarLivro, !!capa, capaVisivel, capaLado, foto?.src.length ?? 0,
    fonteCartao, versoes, transparente, corAdesivo, corLivro, referencia, leitura.paginasHoje, leitura.pct, leitura.paginasSemana, leitura.seq.dias, !!retro, !!panorama, leitura.carregando])
  function escolherModelo(id: string) {
    if (modo === 'texto') setModeloTexto(id as ModeloTexto)
    else { escolheuModelo.current = true; setModeloLeitura(id as ModeloLeitura) }
    setLegendaEditada(false)
  }

  // Os três formatos de uma vez (story, post e quadrado), para postar em lugares diferentes.
  const TODOS_FORMATOS: Formato[] = ['story', 'post', 'quadrado']
  const cabeEmTodos = modo === 'leitura'
    ? !transparente
    : !!texto.trim() && TODOS_FORMATOS.every((f) => dividirTexto(texto.trim(), limiteDeCaracteres(modeloTexto, f)).length === 1)
  async function baixarTodosFormatos() {
    if (!liberado || !cabeEmTodos) return
    setEnviando(true)
    try {
      for (const [i, f] of TODOS_FORMATOS.entries()) {
        const c = document.createElement('canvas')
        await desenharEm(c, 0, f)
        const arq = await canvasParaArquivo(c, nomeArquivo(`-${f}`))
        setTimeout(() => baixarArquivo(arq), i * 400)
      }
      avisar('3 imagens baixadas: story, post e quadrado')
      marcarConquista()
    } finally {
      setEnviando(false)
    }
  }

  // Sorteia outro modelo (e uma versão dele) para variar o visual.
  function sortearModelo() {
    const lista = (modo === 'texto' ? MODELOS_TEXTO : MODELOS_LEITURA)
      .filter((m) => !(transparente && SO_COM_FUNDO.includes(m.id as ModeloLeitura)) && !(!contagem && m.id === 'constancia'))
      .filter((m) => m.id !== (modo === 'texto' ? modeloTexto : modeloLeitura))
      .filter((m) => modo === 'texto' ? !MODELOS_COM_FOTO.includes(m.id as ModeloTexto) || !!foto : m.id !== 'foto-leitura' || !!foto)
      // modelos que hoje sairiam bloqueados ficam fora do sorteio
      .filter((m) => modo === 'texto' || !((m.id === 'terminei' && !terminouEste) || (m.id === 'constancia' && leitura.seq.dias === 0) || (m.id === 'semana' && leitura.paginasSemana === 0) ||
        (m.id === 'convite' && !encontroValido) || (m.id === 'hoje' && leitura.paginasHoje === 0)))
    if (!lista.length) return
    const m = lista[Math.floor(Math.random() * lista.length)]
    if (modo === 'texto') setModeloTexto(m.id as ModeloTexto)
    else setModeloLeitura(m.id as ModeloLeitura)
    const nv = VERSOES[m.id as keyof typeof VERSOES]?.length ?? 1
    const novo = { ...versoes, [m.id]: Math.floor(Math.random() * nv) }
    setVersoes(novo)
    try { localStorage.setItem(CHAVE_VERSOES, JSON.stringify(novo)) } catch { /* ok */ }
    setLegendaEditada(false)
  }

  // redesenha a prévia: desenha fora da tela e só mostra o desenho mais recente
  // (espera curta ao digitar; quase nenhuma ao arrastar ou dar zoom na foto)
  const rodada = useRef(0)
  // imagem já pronta para enviar: o toque em Compartilhar abre a lista de apps na hora
  const pronta = useRef<{ rodada: number; arquivos: Promise<File[]> } | null>(null)
  const rapido = useRef(false)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || leitura.carregando) return
    const minha = ++rodada.current
    const espera = rapido.current ? 0 : 160
    rapido.current = false
    if (espera) setGerando(true)
    let cancelado = false
    let preparar: ReturnType<typeof setTimeout> | undefined
    const t = setTimeout(async () => {
      try {
        const fora = document.createElement('canvas')
        await desenharEm(fora)
        if (cancelado || minha !== rodada.current) return
        canvas.width = fora.width
        canvas.height = fora.height
        canvas.getContext('2d')!.drawImage(fora, 0, 0)
        if (liberado) preparar = setTimeout(() => {
          const arquivos = gerarArquivos()
          arquivos.catch(() => { pronta.current = null })
          pronta.current = { rodada: minha, arquivos }
        }, 500)
      } catch (e) {
        console.error('Falha ao desenhar o cartão:', e)
      } finally {
        if (!cancelado && minha === rodada.current) setGerando(false)
      }
    }, espera)
    return () => { cancelado = true; clearTimeout(t); clearTimeout(preparar) }
  }, [modo, formato, modeloTexto, modeloLeitura, tipo, partes, parteAtual, fonte, mostrarNome, autorTexto, mostrarLivro, foto, capa, ajuste, versao, corLivro, referencia, leitura.paginasHoje,
      leitura.carregando, leitura.pct, leitura.seq.dias, leitura.paginasSemana, fundo, corAdesivo, retro, panorama, fonteCartao, capaVisivel, capaLado])

  // ----- gestos na prévia: arrastar move a foto, pinça ou rodinha dão zoom -----
  const editandoFoto = aceitaFoto && !!foto && !transparente
  const ponteiros = useRef(new Map<number, { x: number; y: number }>())
  const pinca = useRef<{ dist: number; zoom: number } | null>(null)
  const mudarAjuste = (f: (a: AjusteFoto) => AjusteFoto, gesto = false) => { if (gesto) rapido.current = true; setAjuste(f) }
  const limitarZoom = (z: number) => Math.max(0.5, Math.min(4, z))
  function aoTocar(e: PE<HTMLDivElement>) {
    if (!editandoFoto) return
    e.currentTarget.setPointerCapture(e.pointerId)
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (ponteiros.current.size === 2) {
      const [a, b] = [...ponteiros.current.values()]
      pinca.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: ajuste.zoom }
    }
  }
  function aoMover(e: PE<HTMLDivElement>) {
    const antes = ponteiros.current.get(e.pointerId)
    if (!editandoFoto || !antes) return
    const agora = { x: e.clientX, y: e.clientY }
    ponteiros.current.set(e.pointerId, agora)
    const caixa = e.currentTarget.getBoundingClientRect()
    if (ponteiros.current.size >= 2 && pinca.current) {
      const [a, b] = [...ponteiros.current.values()]
      const z = limitarZoom(pinca.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinca.current.dist)))
      mudarAjuste((x) => ({ ...x, zoom: z }), true)
    } else if (ponteiros.current.size === 1) {
      const ddx = (agora.x - antes.x) / caixa.width
      const ddy = (agora.y - antes.y) / caixa.height
      mudarAjuste((x) => ({ ...x, dx: Math.max(-1, Math.min(1, x.dx + ddx)), dy: Math.max(-1, Math.min(1, x.dy + ddy)) }), true)
    }
  }
  function aoSoltar(e: PE<HTMLDivElement>) {
    ponteiros.current.delete(e.pointerId)
    if (ponteiros.current.size < 2) pinca.current = null
  }
  function aoRolar(e: WE<HTMLDivElement>) {
    if (!editandoFoto) return
    mudarAjuste((x) => ({ ...x, zoom: limitarZoom(x.zoom * (e.deltaY < 0 ? 1.08 : 0.92)) }), true)
  }

  async function escolherFoto(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0]
    e.target.value = ''
    if (!arq) return
    try {
      setFoto(await arquivoParaImagem(arq))
      setAjuste(AJUSTE_PADRAO)
    } catch {
      avisar('Não foi possível abrir essa foto', 'erro')
    }
  }

  // O texto escrito aqui também pode virar anotação, sem precisar ir ao Anotações.
  const [salvandoNota, setSalvandoNota] = useState(false)
  const jaEhAnotacao = notas.some((n) => n.texto.trim() === texto.trim())
  const podeSalvarNota = !!texto.trim() && !jaEhAnotacao && autorTexto === perfil.nome_exibicao
  async function salvarComoAnotacao() {
    if (!podeSalvarNota || salvandoNota) return
    setSalvandoNota(true)
    const pg = parseInt(pagina, 10)
    const nova = { tipo, texto: texto.trim(), pagina: pg > 0 ? Math.min(pg, livro.paginas_totais) : null }
    const { data, error } = await supabase.from('anotacoes')
      .insert({ ...nova, membro_id: perfil.id, livro_id: livro.id, compartilhada: false })
      .select('id').single()
    setSalvandoNota(false)
    if (error || !data) return avisar('Não foi possível salvar a anotação', 'erro')
    setNotas((l) => [{ id: data.id, ...nova } as NotaResumo, ...l])
    avisar('Salva nas suas anotações. Só você vê, até pôr no mural.')
  }

  function usarNota(id: string) {
    const n = notas.find((x) => x.id === id)
    if (!n) return
    setTipo(n.tipo)
    setTexto(n.texto)
    setAutorTexto(perfil.nome_exibicao)
    setPagina(n.pagina ? String(n.pagina) : '')
    setReferencia(n.referencia ?? '')
    setParte(0)
    setLegendaEditada(false)
  }

  function nomeArquivo(sufixo = '') {
    const base = modo === 'texto' ? tipo : transparente ? `${modeloLeitura}-sem-fundo` : modeloLeitura
    return `bereanos-${base}${sufixo}-${Date.now()}.png`
  }

  /** Gera todos os arquivos: uma imagem, ou uma por parte quando o texto foi dividido. */
  async function gerarArquivos(): Promise<File[]> {
    if (modo === 'texto' && partes.length > 1) {
      const arquivos: File[] = []
      for (let i = 0; i < partes.length; i++) {
        const c = document.createElement('canvas')
        await desenharEm(c, i)
        arquivos.push(await canvasParaArquivo(c, nomeArquivo(`-${i + 1}de${partes.length}`)))
      }
      return arquivos
    }
    const c = document.createElement('canvas')
    await desenharEm(c)
    return [await canvasParaArquivo(c, nomeArquivo())]
  }
  /** A imagem preparada, se ainda for a da tela; senão, gera agora. */
  const arquivosAtuais = () => (pronta.current?.rodada === rodada.current ? pronta.current.arquivos : gerarArquivos())

  async function marcarConquista() {
    try {
      const { data: c } = await supabase.from('conquistas').select('id').eq('chave', 'compartilhou_jornada').single()
      if (!c) return
      // limit(1): se já houver linha repetida, o maybeSingle dava erro e cada
      // compartilhamento criava mais uma (a migração 0029 impede repetir).
      const { data: tem, error } = await supabase.from('membro_conquistas').select('id').eq('membro_id', perfil.id).eq('conquista_id', c.id).is('livro_id', null).limit(1)
      if (!error && !tem?.length) await supabase.from('membro_conquistas').insert({ membro_id: perfil.id, conquista_id: c.id, livro_id: null })
    } catch {
      // não crítico
    }
  }

  async function compartilhar() {
    if (!liberado) return
    setEnviando(true)
    try {
      const arquivos = await arquivosAtuais()
      if (navigator.canShare?.({ files: arquivos })) {
        try {
          await navigator.share({ files: arquivos, text: legenda || undefined })
          marcarConquista()
          return
        } catch (e: any) {
          if (e?.name === 'AbortError') return
        }
      }
      // computador ou navegador sem compartilhamento de arquivo: baixa e copia a legenda
      arquivos.forEach((a, i) => setTimeout(() => baixarArquivo(a), i * 400))
      if (legenda) await copiarTexto(legenda, false)
      avisar(arquivos.length > 1 ? `${arquivos.length} imagens baixadas e legenda copiada` : 'Imagem baixada e legenda copiada')
      marcarConquista()
    } finally {
      setEnviando(false)
    }
  }

  // Computador: copia a imagem pronta para colar no WhatsApp Web, e-mail etc.
  const podeCopiarImagem = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write
  async function copiarImagem() {
    if (!liberado) return
    try {
      // a promessa vai direto: o Safari só aceita copiar dentro do toque
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': arquivosAtuais().then((a) => a[0] as Blob) })])
      avisar('Imagem copiada. É só colar onde quiser.')
      marcarConquista()
    } catch {
      avisar('Este navegador não deixou copiar a imagem. Use Baixar.', 'erro')
    }
  }

  async function baixar() {
    if (!liberado) return
    const arquivos = await arquivosAtuais()
    arquivos.forEach((a, i) => setTimeout(() => baixarArquivo(a), i * 400))
    avisar(arquivos.length > 1 ? `${arquivos.length} imagens baixadas` : transparente ? 'Imagem sem fundo baixada (PNG)' : 'Imagem baixada')
    marcarConquista()
  }

  function baixarArquivo(arquivo: File) {
    const url = URL.createObjectURL(arquivo)
    const a = document.createElement('a')
    a.href = url
    a.download = arquivo.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  }

  async function copiarTexto(t: string, comAviso = true) {
    try {
      await navigator.clipboard.writeText(t)
      if (comAviso) avisar('Legenda copiada')
    } catch {
      if (comAviso) avisar('Não foi possível copiar', 'erro')
    }
  }

  // Modelos que afirmam algo só saem quando é verdade: "Terminei" sem ter
  // terminado, "0 dias seguidos" ou "semana com 0 páginas" não viram imagem.
  const terminouEste = jaTerminou
  const bloqueio = modo !== 'leitura' ? null
    : modeloLeitura === 'terminei' && !terminouEste ? 'Esse modelo é para quando você terminar o livro.'
    : modeloLeitura === 'constancia' && leitura.seq.dias === 0 ? 'Você ainda não tem dias seguidos. Registre uma leitura hoje para começar.'
    : modeloLeitura === 'retrospectiva' && retro && retro.dias === 0 ? 'Você ainda não registrou leitura neste livro.'
    : modeloLeitura === 'semana' && leitura.paginasSemana === 0 ? 'Nenhuma página registrada nesta semana ainda.'
    : modeloLeitura === 'convite' && !encontroValido ? 'O convite aparece quando o admin marcar a data do próximo encontro.'
    : modeloLeitura === 'hoje' && leitura.paginasHoje === 0 ? 'Registre a leitura de hoje para montar esta imagem.'
    : null
  const podeGerar = modo === 'leitura' ? !bloqueio && !leitura.carregando : texto.trim().length > 0
  const liberado = podeGerar && !(precisaFoto && !foto)
  const { w, h } = FORMATOS[formato]
  const fundoPrevia = transparente
    ? corAdesivo === 'claro'
      ? 'linear-gradient(135deg, #3a4a6b, #6b5a3a)'
      : 'repeating-conic-gradient(#e9e4d6 0% 25%, #fbf8f0 0% 50%) 50% / 24px 24px'
    : undefined

  return (
    <div className="min-h-screen px-5 pt-5 pb-48">
      <div className="max-w-md mx-auto">
        <h1 className="sr-only">Compartilhar</h1>
        <Segmentado
          valor={modo}
          opcoes={[['texto', 'Frase ou reflexão'], ['leitura', 'Minha leitura']]}
          onMudar={mudarModo}
        />

        {livro.status === 'concluido' && (
          <p className="mt-3 text-sm text-texto/70 dark:text-bege/70 flex items-center justify-center gap-2">
            <Icone nome="estante" className="w-4 h-4 text-dourado-escuro dark:text-dourado shrink-0" />
            Livro de um ciclo concluído: {livro.titulo}
          </p>
        )}

        {/* Prévia */}
        <div className="relative mt-4 flex justify-center">
          {transparente ? (
            <div className="relative w-full max-w-[300px] rounded-2xl overflow-hidden ring-1 ring-black/5 p-4" style={{ background: fundoPrevia }}>
              <canvas ref={canvasRef} className="w-full h-auto max-h-[40vh] object-contain block" aria-label="Prévia da imagem sem fundo" />
              {gerando && <Girando />}
            </div>
          ) : (
            <div
              className={`relative max-w-full rounded-2xl overflow-hidden shadow-xl shadow-marinho/20 ring-1 ring-black/5 bg-marinho/5 ${editandoFoto ? 'cursor-grab active:cursor-grabbing select-none' : ''}`}
              style={{ aspectRatio: `${w} / ${h}`, height: formato === 'story' ? 'min(41vh, 480px)' : formato === 'post' ? 'min(42vh, 400px)' : 'min(38vh, 340px)', touchAction: editandoFoto ? 'none' : undefined }}
              onPointerDown={aoTocar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoSoltar} onWheel={aoRolar}
            >
              <canvas ref={canvasRef} className="w-full h-full block" aria-label="Prévia da imagem" />
              {gerando && <Girando />}
              {modo === 'texto' && !texto.trim() && !editandoFoto && (
                <button onClick={escrever} aria-label="Escrever a frase" className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dourado" />
              )}
              {verAreas && formato === 'story' && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                  <div className="h-[13%] bg-red-500/25 border-b border-dashed border-red-500/70 flex items-center justify-center text-[10px] font-semibold text-white drop-shadow">foto de perfil e nome</div>
                  <div className="h-[18%] bg-red-500/25 border-t border-dashed border-red-500/70 flex items-center justify-center text-[10px] font-semibold text-white drop-shadow">campo de resposta</div>
                </div>
              )}
            </div>
          )}
        </div>
        {editandoFoto && (
          <p className="text-xs text-center text-texto/65 dark:text-bege/55 mt-2">Arraste a foto na prévia para enquadrar. Dois dedos dão zoom.</p>
        )}
        {bloqueio && <p role="status" className="text-sm text-center text-dourado-escuro dark:text-dourado mt-3">{bloqueio}</p>}

        {/* partes de um texto longo */}
        {modo === 'texto' && partes.length > 1 && (
          <div className="mt-3 flex items-center justify-center gap-2 animate-subir-suave">
            <span className="text-xs text-texto/70 dark:text-bege/60">Texto longo, em {partes.length} imagens:</span>
            {partes.map((_, i) => (
              <button key={i} onClick={() => setParte(i)} aria-label={`Ver imagem ${i + 1}`} aria-pressed={parteAtual === i}
                className={`chip !px-0 w-9 ${parteAtual === i ? 'chip-ativo' : ''}`}>{i + 1}</button>
            ))}
          </div>
        )}

        {/* Um grupo de opções por vez */}
        <div role="tablist" aria-label="Opções da imagem" className="mt-4 flex border-b border-marinho/10 dark:border-bege/10">
          {abas.map(([id, rotulo]) => (
            <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
              className={`flex-1 py-2.5 -mb-px border-b-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dourado ${
                aba === id ? 'border-dourado text-marinho dark:text-bege' : 'border-transparent text-texto/65 dark:text-bege/55'}`}>
              {rotulo}
            </button>
          ))}
        </div>

        {aba === 'texto' && (
          <section className="mt-4 space-y-3" aria-label="Texto">
            <div className="grid grid-cols-4 gap-1.5">
              {TIPOS.map((t) => (
                <button key={t.id} onClick={() => { setTipo(t.id); setLegendaEditada(false) }} aria-pressed={tipo === t.id}
                  className={`chip !px-0 text-[13px] ${tipo === t.id ? 'chip-ativo' : ''}`}>
                  {t.rotulo}
                </button>
              ))}
            </div>
            <div>
              <textarea
                ref={textoRef} id="texto-cartao" onBlur={() => setDigitando(false)}
                onFocus={() => setDigitando(window.matchMedia('(pointer: coarse)').matches)} rows={3} maxLength={LIMITE_TEXTO} value={texto}
                aria-label={tipo === 'trecho' ? 'Trecho do livro' : tipo === 'reflexao' ? 'Sua reflexão' : tipo === 'aplicacao' ? 'O que você vai aplicar' : 'Sua pergunta'}
                onChange={(e) => { setTexto(e.target.value); setLegendaEditada(false) }}
                placeholder={tipo === 'trecho' ? 'Copie a frase exatamente como está no livro.' : tipo === 'reflexao' ? 'O que essa leitura te fez pensar?' : tipo === 'aplicacao' ? 'O que você quer praticar a partir desta leitura?' : 'Uma dúvida para examinar ou levar ao encontro.'}
                className={`campo resize-y ${tipo === 'trecho' ? 'font-serif italic text-[18px]' : ''}`}
              />
              {texto && (
                <div className="flex justify-between text-xs mt-1 text-texto/65 dark:text-bege/55">
                  <span>{partes.length > 1 ? `Vai em ${partes.length} imagens` : 'Cabe em 1 imagem'}</span>
                  <span className="flex items-center gap-3">
                    <button onClick={() => { setTexto(''); setLegendaEditada(false) }} className="underline underline-offset-2">Limpar</button>
                    {texto.length}/{LIMITE_TEXTO}
                  </span>
                </div>
              )}
            </div>

            <input value={referencia} onChange={(e) => { setReferencia(e.target.value); setLegendaEditada(false) }} maxLength={80}
              aria-label="Referência bíblica (opcional)" placeholder="Referência bíblica (opcional), ex.: Atos 17:11" className="campo !py-2 text-[15px]" />
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-texto/70 dark:text-bege/70 shrink-0">
                Página
                <input type="number" inputMode="numeric" min={1} max={livro.paginas_totais} value={pagina} onChange={(e) => setPagina(e.target.value)} className="campo !w-20 !py-2 text-center" />
              </label>
              {texto.trim() && (jaEhAnotacao ? (
                <p className="flex-1 flex items-center gap-1.5 text-xs text-texto/65 dark:text-bege/55">
                  <Icone nome="check" className="w-4 h-4 text-dourado" /> Já está nas suas anotações
                </p>
              ) : podeSalvarNota && (
                <button onClick={salvarComoAnotacao} disabled={salvandoNota} className="botao-texto flex items-center gap-1.5 disabled:opacity-50">
                  <Icone nome="pena" className="w-4 h-4" /> {salvandoNota ? 'Salvando…' : 'Salvar nas anotações'}
                </button>
              ))}
            </div>

            {notas.length > 0 && (
              <div className="pt-1">
                <h2 className="rotulo">Ou use uma anotação sua</h2>
                <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-5 px-5 sem-barra">
                  {notas.map((n) => {
                    const emUso = n.texto.trim() === texto.trim()
                    return (
                      <button key={n.id} onClick={() => usarNota(n.id)} aria-pressed={emUso}
                        className={`shrink-0 w-52 rounded-xl border p-3 flex flex-col items-start text-left transition-colors ${emUso ? 'border-dourado bg-dourado/10' : 'border-marinho/15 dark:border-bege/15'}`}>
                        <span className="text-[11px] font-semibold text-dourado-escuro dark:text-dourado">
                          {TIPOS.find((t) => t.id === n.tipo)?.rotulo}{n.pagina ? `, p. ${n.pagina}` : ''}
                        </span>
                        <span className="mt-1 line-clamp-3 font-serif text-[15px] leading-snug text-marinho dark:text-bege">{n.tipo === 'trecho' ? entreAspas(n.texto) : n.texto}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {aba === 'modelo' && (
          <section className="mt-3" aria-label="Modelo">
            <Miniaturas
              itens={modelosVisiveis} ativo={modeloAtual} fundo={fundoPrevia}
              proporcao={transparente ? '1 / 1' : `${w} / ${h}`}
              chave={chaveMiniaturas} desenhar={desenharMiniatura} onEscolher={escolherModelo}
            />
            <div className="flex flex-wrap items-center gap-2 mt-3">
              {!transparente && listaVersoes.length > 1 && listaVersoes.map((nome, i) => (nome === 'Cor do livro' && !corLivro) ? null : (
                <button key={nome} onClick={() => escolherVersao(i)} aria-pressed={versao === i} className={`chip !px-3 text-[13px] ${versao === i ? 'chip-ativo' : ''}`}>{nome}</button>
              ))}
              <button onClick={sortearModelo} className="botao-texto ml-auto py-1.5" title="Escolhe outro modelo e versão ao acaso">Sortear</button>
            </div>

            {aceitaFoto && (
              <div className="cartao p-4 mt-4 flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-dourado/15 text-dourado-escuro dark:text-dourado flex items-center justify-center shrink-0">
                  <Icone nome="camera" />
                </span>
                <p className="text-sm text-texto/70 dark:text-bege/70 flex-1">
                  {foto ? 'Foto escolhida.' : modo === 'texto' && modeloTexto === 'polaroid'
                    ? 'Opcional: sem foto, a moldura mostra o emblema do clube.'
                    : 'Use uma foto sua: o livro aberto, a mesa de estudo, o encontro.'}
                </p>
                <div className="flex flex-col gap-1">
                  <button onClick={() => fotoRef.current?.click()} className="rounded-lg bg-marinho dark:bg-dourado text-bege dark:text-noite px-3 py-1.5 text-sm font-semibold">
                    {foto ? 'Trocar' : 'Escolher'}
                  </button>
                  {foto && <button onClick={() => setFoto(null)} className="text-xs text-texto/65 dark:text-bege/55">Remover</button>}
                </div>
              </div>
            )}
            {editandoFoto && (
              <EditorFoto ajuste={ajuste} onMudar={(a) => setAjuste(a)} comEscurecer={modo === 'leitura' || ['foto', 'foto-faixa', 'foto-destaque'].includes(modeloTexto)} />
            )}
          </section>
        )}

        {aba === 'ajustes' && (
          <section className="mt-4 space-y-5" aria-label="Ajustes">
            {modo === 'leitura' && (
              <div>
                <h2 className="rotulo">Fundo</h2>
                <Segmentado valor={fundo} opcoes={[['com', 'Com fundo'], ['transparente', 'Sem fundo (PNG)']]} onMudar={setFundo} />
                {transparente && (
                  <div className="mt-3 animate-subir-suave">
                    <p className="text-sm text-texto/65 dark:text-bege/65">Sai só o conteúdo, para colar por cima de uma foto ou story.</p>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <button onClick={() => setCorAdesivo('claro')} aria-pressed={corAdesivo === 'claro'} className={`chip !px-1 text-[13px] ${corAdesivo === 'claro' ? 'chip-ativo' : ''}`}>Para foto escura</button>
                      <button onClick={() => setCorAdesivo('escuro')} aria-pressed={corAdesivo === 'escuro'} className={`chip !px-1 text-[13px] ${corAdesivo === 'escuro' ? 'chip-ativo' : ''}`}>Para foto clara</button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {!transparente && (
              <div>
                <h2 className="rotulo">Formato</h2>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(FORMATOS) as Formato[]).map((f) => (
                    <button key={f} onClick={() => setFormato(f)} aria-pressed={formato === f}
                      className={`rounded-xl border py-2 px-1 text-center transition-colors ${formato === f ? 'border-dourado bg-dourado/10' : 'border-marinho/15 dark:border-bege/15'}`}>
                      <span className="block text-sm font-semibold text-marinho dark:text-bege">{FORMATOS[f].rotulo}</span>
                      <span className="block text-[11px] leading-tight text-texto/65 dark:text-bege/55">{FORMATOS[f].dica}</span>
                    </button>
                  ))}
                </div>
                {formato === 'story' && (
                  <button onClick={() => setVerAreas((v) => !v)} aria-pressed={verAreas} className="botao-texto mt-2">
                    {verAreas ? 'Esconder áreas do Instagram' : 'Ver o que o Instagram cobre'}
                  </button>
                )}
              </div>
            )}

            <div>
              <h2 className="rotulo">Fonte</h2>
              <div className="flex gap-2 overflow-x-auto pb-1 -mx-5 px-5 sem-barra">
                {FONTES_CARTAO.map((f) => (
                  <button key={f.id} onClick={() => setFonteCartao(f.id)} aria-pressed={fonteCartao === f.id}
                    className={`shrink-0 rounded-xl border px-3.5 py-2 text-left transition-colors ${fonteCartao === f.id ? 'border-dourado bg-dourado/10' : 'border-marinho/15 dark:border-bege/15'}`}>
                    <span className="block text-[19px] leading-tight text-marinho dark:text-bege" style={{ fontFamily: f.css }}>Aa</span>
                    <span className={`block text-[11px] ${fonteCartao === f.id ? 'font-semibold text-dourado-escuro dark:text-dourado' : 'text-texto/65 dark:text-bege/55'}`}>{f.nome}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <Alternar ligado={mostrarLivro} onMudar={setMostrarLivro} titulo="Nome do livro e autor"
                detalhe={mostrarLivro ? `${livro.titulo}${livro.autor ? `, ${livro.autor}` : ''}` : 'O cartão sai sem o livro'} />
              {modo === 'texto' && autorTexto !== perfil.nome_exibicao ? (
                <Alternar ligado={mostrarNome} onMudar={setMostrarNome} titulo="Quem escreveu" detalhe={`${autorTexto} (anotação do mural)`} />
              ) : (
                <Alternar ligado={mostrarNome} onMudar={setMostrarNome} titulo="Meu nome" detalhe={perfil.nome_exibicao} />
              )}
              {modo === 'leitura' && (
                <Alternar ligado={capaVisivel} onMudar={(v) => mudarMostrarCapa(v)} titulo="Capa do livro"
                  detalhe={!livro.capa_url ? 'Este livro não tem capa cadastrada' : !mostrarLivro ? 'Ligue “Nome do livro e autor” para a capa aparecer' : capaVisivel ? 'A capa entra no modelo escolhido' : 'O modelo sai com o emblema do clube'} />
              )}
              {modo === 'leitura' && capaVisivel && transparente && modeloLeitura === 'lendo' && (
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setCapaLado(false)} aria-pressed={!capaLado} className={`chip ${!capaLado ? 'chip-ativo' : ''}`}>Capa em cima</button>
                  <button onClick={() => setCapaLado(true)} aria-pressed={capaLado} className={`chip ${capaLado ? 'chip-ativo' : ''}`}>Capa ao lado</button>
                </div>
              )}
              {modo === 'leitura' && capaVisivel && capaBaixa && (
                <p className="text-xs text-dourado-escuro dark:text-dourado">A capa está em baixa resolução e pode sair borrada. O admin pode enviar uma maior em Painel do admin, Editar livro e capa.</p>
              )}
            </div>
          </section>
        )}
        <input ref={fotoRef} type="file" accept="image/*" onChange={escolherFoto} className="hidden" />
      </div>

      {/* Barra fixa: a ação principal está sempre à mão */}
      {!digitando && createPortal(
        <div className="fixed inset-x-0 z-20 px-4" style={{ bottom: 'calc(92px + env(safe-area-inset-bottom))' }}>
          <div className="max-w-md mx-auto flex gap-2 rounded-2xl bg-folha dark:bg-noite-cartao shadow-lg shadow-black/15 ring-1 ring-marinho/10 dark:ring-bege/10 p-2">
            <button onClick={compartilhar} disabled={!liberado || enviando}
              className="flex-1 rounded-xl bg-dourado text-marinho font-semibold py-2.5 text-[15px] flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.985] transition-transform">
              <Icone nome="compartilhar" className="w-4 h-4" />
              {enviando ? 'Preparando…' : precisaFoto && !foto ? 'Escolha uma foto' : modo === 'texto' && partes.length > 1 ? `Compartilhar ${partes.length} imagens` : 'Compartilhar'}
            </button>
            <button onClick={baixar} disabled={!liberado} aria-label="Baixar imagem"
              className="rounded-xl border border-marinho/15 dark:border-bege/15 px-3 text-marinho dark:text-bege disabled:opacity-50">
              <Icone nome="baixar" />
            </button>
            <button onClick={() => setMais(true)} aria-label="Legenda e mais opções" aria-haspopup="dialog"
              className="rounded-xl border border-marinho/15 dark:border-bege/15 px-3 text-marinho dark:text-bege">
              <Icone nome="reticencias" traco={2.6} />
            </button>
          </div>
        </div>,
        document.body
      )}

      {mais && createPortal(
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-3" onClick={() => setMais(false)}>
          <div className="cartao w-full max-w-md max-h-[90vh] overflow-y-auto p-5 animate-subir-suave" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="titulo-mais">
            <div className="flex items-center justify-between mb-3">
              <h2 id="titulo-mais" className="font-serif text-xl text-marinho dark:text-bege">Legenda e mais opções</h2>
              <button autoFocus onClick={() => setMais(false)} aria-label="Fechar" className="p-2 -mr-2 text-texto/65 dark:text-bege/55"><Icone nome="x" /></button>
            </div>
            <div className="flex items-baseline justify-between">
              <label className="rotulo" htmlFor="legenda">Legenda que vai junto com a imagem</label>
              {legendaEditada && <button onClick={() => setLegendaEditada(false)} className="botao-texto text-xs">Refazer</button>}
            </div>
            <textarea id="legenda" rows={5} value={legenda} onChange={(e) => { setLegenda(e.target.value); setLegendaEditada(true) }}
              className="campo resize-y text-[15px]" placeholder="Escreva a frase primeiro, e a legenda aparece aqui." />
            <div className="flex items-start justify-between gap-3 mt-1.5">
              <label className="flex items-center gap-2 text-sm text-texto/70 dark:text-bege/65 cursor-pointer select-none">
                <input type="checkbox" checked={comHashtags} onChange={(e) => { setComHashtags(e.target.checked); setLegendaEditada(false) }} className="w-4 h-4 accent-[#B8912F]" />
                Incluir hashtags
              </label>
              <p className={`text-xs tabular ${legenda.length > 2200 ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-texto/60 dark:text-bege/50'}`}>
                {legenda.length > 2200 ? `${legenda.length}/2200: passa do limite do Instagram` : `${legenda.length}/2200`}
              </p>
            </div>
            <div className={`grid gap-2 mt-4 ${podeCopiarImagem && partes.length <= 1 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {/* com o modelo bloqueado (ex.: "Terminei" sem ter terminado), a legenda também não sai */}
              <BotaoAcao icone="copiar" rotulo="Copiar legenda" onClick={() => copiarTexto(legenda)} desativado={!legenda || !!bloqueio} />
              {podeCopiarImagem && partes.length <= 1 && <BotaoAcao icone="imagem" rotulo="Copiar imagem" onClick={copiarImagem} desativado={!liberado} />}
              <BotaoAcao icone="whatsapp" rotulo="Só o texto" desativado={!legenda || !!bloqueio}
                onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(legenda)}`, '_blank', 'noopener')} />
            </div>
            {cabeEmTodos && (
              <button onClick={baixarTodosFormatos} disabled={!liberado || enviando} className="botao-secundario mt-2 !py-2.5 text-sm">
                Baixar em story, post e quadrado
              </button>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

function encurtar(t: string, max: number) {
  const limpo = t.trim()
  if (limpo.length <= max) return limpo
  const corte = limpo.slice(0, max)
  return corte.slice(0, Math.max(corte.lastIndexOf(' '), max - 20)).replace(/[,;:.\s]+$/, '') + '…'
}
