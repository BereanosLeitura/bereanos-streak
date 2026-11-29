import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icone from './Icone'
import { useAviso } from './Toast'
import { abrirPdf, baixarPdf } from '../lib/institucional'

// Leitor dos documentos do clube: desenha cada página do PDF original,
// exatamente como foi feita (fontes, margens e cores do arquivo), só quando
// a página chega perto da tela. Nada é convertido nem reescrito.
//
// Zoom: pinça com dois dedos, toque duplo, roda do mouse com Ctrl ou os
// botões − e +. O ponto sob os dedos fica parado enquanto amplia.
// O botão "voltar" do celular fecha o documento (e não o app).

interface Props {
  titulo: string
  subtitulo?: string
  /** link do PDF (temporário) ou função que busca o link na hora */
  url: string | (() => Promise<string>)
  nomeArquivo: string
  onFechar: () => void
}

const ZMIN = 1
const ZMAX = 3
const GAP = 12 // espaço entre páginas (px)
const limitar = (z: number) => Math.max(ZMIN, Math.min(ZMAX, z))

export default function LeitorPdf({ titulo, subtitulo, url, nomeArquivo, onFechar }: Props) {
  const [doc, setDoc] = useState<any>(null)
  const [tamanhos, setTamanhos] = useState<{ w: number; h: number }[]>([])
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [atual, setAtual] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [largura, setLargura] = useState(0)
  const [baixando, setBaixando] = useState(false)
  const [retomar, setRetomar] = useState<number | null>(null)
  const link = useRef<string | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const miolo = useRef<HTMLDivElement>(null)
  const ancora = useRef<{ pagina: number; fx: number; fy: number; px: number; py: number } | null>(null)
  const avisar = useAviso()
  const chaveRetomar = `bereanos-leitor-pagina-${nomeArquivo}`

  // ---------- abrir o documento ----------
  useEffect(() => {
    let vivo = true
    setErro(false); setDoc(null)
    ;(async () => {
      try {
        link.current = typeof url === 'string' ? url : await url()
        const d = await abrirPdf(link.current)
        const t: { w: number; h: number }[] = []
        for (let i = 1; i <= d.numPages; i++) {
          const v = (await d.getPage(i)).getViewport({ scale: 1 })
          t.push({ w: v.width, h: v.height })
        }
        if (!vivo) return
        setTamanhos(t); setDoc(d)
        let salva = 0
        try { salva = Number(localStorage.getItem(chaveRetomar)) || 0 } catch { /* ok */ }
        if (salva > 1 && salva <= d.numPages) setRetomar(salva)
      } catch {
        if (vivo) setErro(true)
      }
    })()
    return () => { vivo = false }
  }, [tentativa])

  // lembra a página para a próxima vez
  useEffect(() => {
    if (!doc) return
    try { atual > 1 ? localStorage.setItem(chaveRetomar, String(atual)) : localStorage.removeItem(chaveRetomar) } catch { /* ok */ }
  }, [atual, doc])

  // ---------- largura disponível (acompanha o giro do celular) ----------
  useEffect(() => {
    const medir = () => setLargura(Math.min(900, (area.current?.clientWidth ?? window.innerWidth) - 24))
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])

  // ---------- fechar: botão, Esc ou "voltar" do celular ----------
  const fechou = useRef(false)
  function fechar() {
    if (fechou.current) return
    if (window.history.state?.leitorPdf) window.history.back()
    else { fechou.current = true; onFechar() }
  }
  useEffect(() => {
    window.history.pushState({ ...(window.history.state ?? {}), leitorPdf: true }, '')
    const aoVoltar = () => { if (!fechou.current) { fechou.current = true; onFechar() } }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar() }
    window.addEventListener('popstate', aoVoltar)
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('popstate', aoVoltar)
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [])

  // ---------- zoom com ponto fixo ----------
  /** muda o zoom mantendo parado o ponto (px, py) da tela visível */
  function zoomEm(novo: number, px?: number, py?: number) {
    const el = area.current
    if (!el) return
    const z = limitar(novo)
    if (Math.abs(z - zoom) < 0.001) return
    const x = px ?? el.clientWidth / 2
    const y = py ?? el.clientHeight / 2
    // guarda a página sob o ponto e a posição dentro dela (em fração),
    // para o mesmo trecho continuar sob o dedo depois do zoom
    const cx = el.scrollLeft + x, cy = el.scrollTop + y
    const paginas = Array.from(miolo.current?.querySelectorAll<HTMLElement>('[data-pagina]') ?? [])
    const alvo = paginas.find((p) => cy < p.offsetTop + p.offsetHeight + GAP) ?? paginas[paginas.length - 1]
    if (alvo) ancora.current = { pagina: Number(alvo.dataset.pagina), fx: (cx - alvo.offsetLeft) / alvo.offsetWidth, fy: (cy - alvo.offsetTop) / alvo.offsetHeight, px: x, py: y }
    setZoom(z)
  }
  useLayoutEffect(() => {
    const el = area.current
    const a = ancora.current
    if (!el || !a) return
    const p = miolo.current?.querySelector<HTMLElement>(`[data-pagina="${a.pagina}"]`)
    if (p) {
      el.scrollLeft = p.offsetLeft + a.fx * p.offsetWidth - a.px
      el.scrollTop = p.offsetTop + a.fy * p.offsetHeight - a.py
    }
    ancora.current = null
  }, [zoom])

  // pinça (dois dedos): amplia na hora com CSS e redesenha nítido ao soltar
  const pinca = useRef<{ d0: number; cx: number; cy: number; ox: number; oy: number } | null>(null)
  const ultimoToque = useRef(0)
  useEffect(() => {
    const el = area.current
    if (!el) return
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const inicio = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const r = el.getBoundingClientRect()
        const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left
        const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top
        pinca.current = { d0: dist(e.touches), cx, cy, ox: el.scrollLeft + cx - (miolo.current?.offsetLeft ?? 0), oy: el.scrollTop + cy - (miolo.current?.offsetTop ?? 0) }
      } else if (e.touches.length === 1) {
        // toque duplo: alterna entre a página inteira e 2x no ponto tocado
        const agora = Date.now()
        if (agora - ultimoToque.current < 300) {
          const r = el.getBoundingClientRect()
          const x = e.touches[0].clientX - r.left, y = e.touches[0].clientY - r.top
          zoomEm(zoom > 1.05 ? 1 : 2, x, y)
          ultimoToque.current = 0
        } else ultimoToque.current = agora
      }
    }
    const mover = (e: TouchEvent) => {
      const p = pinca.current
      if (!p || e.touches.length !== 2 || !miolo.current) return
      e.preventDefault()
      const f = limitar(zoom * (dist(e.touches) / p.d0)) / zoom
      miolo.current.style.transformOrigin = `${p.ox}px ${p.oy}px`
      miolo.current.style.transform = `scale(${f})`
    }
    const fim = (e: TouchEvent) => {
      const p = pinca.current
      if (!p || e.touches.length >= 2) return
      const m = miolo.current
      const f = m ? Number((m.style.transform.match(/scale\(([\d.]+)\)/) ?? [])[1] || 1) : 1
      if (m) { m.style.transform = ''; m.style.transformOrigin = '' }
      pinca.current = null
      zoomEm(zoom * f, p.cx, p.cy)
    }
    el.addEventListener('touchstart', inicio, { passive: true })
    el.addEventListener('touchmove', mover, { passive: false })
    el.addEventListener('touchend', fim)
    el.addEventListener('touchcancel', fim)
    return () => {
      el.removeEventListener('touchstart', inicio)
      el.removeEventListener('touchmove', mover)
      el.removeEventListener('touchend', fim)
      el.removeEventListener('touchcancel', fim)
    }
  }, [zoom, doc])

  // no computador: Ctrl + roda do mouse dá zoom no ponto do cursor
  function aoRolarRoda(e: React.WheelEvent) {
    if (!e.ctrlKey || !area.current) return
    e.preventDefault()
    const r = area.current.getBoundingClientRect()
    zoomEm(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top)
  }

  // ao rolar, o aviso "continuar de onde parou" sai do caminho
  function aoRolar() {
    if (retomar && (area.current?.scrollTop ?? 0) > 200) setRetomar(null)
  }
  function irPara(n: number) {
    const el = area.current
    const alvo = miolo.current?.querySelector<HTMLElement>(`[data-pagina="${n}"]`)
    if (el && alvo) el.scrollTo({ top: alvo.offsetTop - GAP, behavior: 'smooth' })
    setRetomar(null)
  }

  async function baixar() {
    if (!link.current || baixando) return
    setBaixando(true)
    try { await baixarPdf(link.current, nomeArquivo); avisar('PDF baixado') } catch { avisar('Não foi possível baixar o PDF', 'erro') }
    setBaixando(false)
  }

  const total = tamanhos.length
  const larguraPagina = Math.round(largura * zoom)

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-[#2b2b2b]" role="dialog" aria-modal="true" aria-label={titulo}>
      <header className="flex items-center gap-1 px-2 py-2 bg-marinho text-bege shadow-md" style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top))' }}>
        <button onClick={fechar} aria-label="Fechar o documento" className="p-2.5 rounded-full hover:bg-white/10"><Icone nome="seta-esquerda" className="w-5 h-5" /></button>
        <div className="flex-1 min-w-0 px-1">
          <p className="text-[13px] font-semibold leading-tight line-clamp-2">{titulo}</p>
          <p className="text-[11px] text-dourado truncate mt-0.5">{doc ? `${subtitulo ? `${subtitulo} · ` : ''}${total} ${total === 1 ? 'página' : 'páginas'}` : 'abrindo…'}</p>
        </div>
        <button onClick={baixar} disabled={!doc || baixando} aria-label="Baixar o PDF original" className="p-2.5 rounded-full hover:bg-white/10 disabled:opacity-40">
          {baixando ? <span className="block w-5 h-5 rounded-full border-2 border-bege/30 border-t-dourado animate-spin" /> : <Icone nome="baixar" className="w-5 h-5" />}
        </button>
      </header>

      <div ref={area} onScroll={aoRolar} onWheel={aoRolarRoda} className="relative flex-1 overflow-auto overscroll-contain" style={{ touchAction: 'pan-x pan-y' }}>
        {erro ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-8 text-bege">
            <p className="text-[15px]">Não foi possível abrir o documento. Confira a internet e tente de novo.</p>
            <button onClick={() => setTentativa((t) => t + 1)} className="mt-4 rounded-lg bg-dourado text-marinho px-4 py-2 text-sm font-semibold">Tentar de novo</button>
          </div>
        ) : !doc ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-bege/70">
            <span className="w-8 h-8 rounded-full border-2 border-bege/25 border-t-dourado animate-spin" aria-hidden="true" />
            <span className="text-sm">Abrindo o documento…</span>
          </div>
        ) : (
          <div ref={miolo} className="flex flex-col" style={{ width: larguraPagina + 24, padding: `${GAP}px 12px`, gap: GAP, margin: '0 auto' }}>
            {tamanhos.map((t, i) => (
              <Pagina key={i} doc={doc} numero={i + 1} largura={larguraPagina} proporcao={t.h / t.w} onVisivel={setAtual} raiz={area} />
            ))}
            <p className="text-xs text-bege/50 text-center pb-20 pt-2">Fim do documento</p>
          </div>
        )}
      </div>

      {/* barra de baixo: página atual e zoom */}
      {doc && (
        <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ bottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/75 text-bege pl-4 pr-1 py-1 shadow-lg backdrop-blur">
            <span className="text-[13px] tabular pr-2" aria-live="polite" aria-label={`Página ${atual} de ${total}`}>{atual} / {total}</span>
            <span className="w-px h-5 bg-white/15" aria-hidden="true" />
            <button onClick={() => zoomEm(zoom / 1.5)} disabled={zoom <= ZMIN + 0.01} aria-label="Diminuir" className="w-9 h-9 rounded-full text-lg hover:bg-white/10 disabled:opacity-30">−</button>
            <button onClick={() => zoomEm(1)} aria-label="Ajustar à largura" className="min-w-[3.25rem] h-9 rounded-full text-[12px] tabular hover:bg-white/10">{Math.round(zoom * 100)}%</button>
            <button onClick={() => zoomEm(zoom * 1.5)} disabled={zoom >= ZMAX - 0.01} aria-label="Aumentar" className="w-9 h-9 rounded-full text-lg hover:bg-white/10 disabled:opacity-30">+</button>
          </div>
        </div>
      )}

      {/* continuar de onde parou */}
      {retomar && doc && (
        <div className="absolute inset-x-0 flex justify-center px-4" style={{ top: 'calc(76px + env(safe-area-inset-top))' }}>
          <div className="flex items-center gap-3 rounded-2xl bg-folha dark:bg-noite-cartao text-marinho dark:text-bege shadow-lg px-4 py-2.5 animate-subir-suave">
            <span className="text-sm">Você parou na página {retomar}.</span>
            <button onClick={() => irPara(retomar)} className="text-sm font-semibold text-dourado-escuro dark:text-dourado">Continuar</button>
            <button onClick={() => setRetomar(null)} aria-label="Começar do início" className="p-1 text-texto/60 dark:text-bege/60"><Icone nome="x" className="w-4 h-4" /></button>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}

function Pagina({ doc, numero, largura, proporcao, onVisivel, raiz }: { doc: any; numero: number; largura: number; proporcao: number; onVisivel: (n: number) => void; raiz: React.RefObject<HTMLDivElement> }) {
  const caixa = useRef<HTMLDivElement>(null)
  const tela = useRef<HTMLCanvasElement>(null)
  const [perto, setPerto] = useState(numero <= 2)
  const [pronta, setPronta] = useState(false)
  const altura = Math.round(largura * proporcao)

  // desenha quando chega perto; marca a página atual quando ocupa o meio da tela
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const obsPerto = new IntersectionObserver(([e]) => { if (e.isIntersecting) setPerto(true) }, { root: raiz.current, rootMargin: '1000px 600px' })
    const obsMeio = new IntersectionObserver(([e]) => { if (e.isIntersecting) onVisivel(numero) }, { root: raiz.current, rootMargin: '-45% 0px -45% 0px' })
    obsPerto.observe(el); obsMeio.observe(el)
    return () => { obsPerto.disconnect(); obsMeio.disconnect() }
  }, [numero])

  // desenha (e redesenha nítido depois de um zoom), sem piscar: só troca quando terminou
  useEffect(() => {
    if (!perto || !largura || !tela.current) return
    let tarefa: any = null
    let vivo = true
    const espera = setTimeout(async () => {
      const pagina = await doc.getPage(numero)
      if (!vivo || !tela.current) return
      const base = pagina.getViewport({ scale: 1 })
      // nitidez da tela do celular, com teto para não pesar a memória
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      let escala = (largura / base.width) * dpr
      const maxPixels = 16_000_000
      if (base.width * base.height * escala * escala > maxPixels) escala = Math.sqrt(maxPixels / (base.width * base.height))
      const vp = pagina.getViewport({ scale: escala })
      const fora = document.createElement('canvas')
      fora.width = Math.floor(vp.width)
      fora.height = Math.floor(vp.height)
      tarefa = pagina.render({ canvasContext: fora.getContext('2d')!, viewport: vp })
      try { await tarefa.promise } catch { return }
      if (!vivo || !tela.current) return
      const c = tela.current
      c.width = fora.width; c.height = fora.height
      c.getContext('2d')!.drawImage(fora, 0, 0)
      setPronta(true)
    }, pronta ? 120 : 0)
    return () => { vivo = false; clearTimeout(espera); tarefa?.cancel?.() }
  }, [perto, largura])

  return (
    <div ref={caixa} data-pagina={numero} className="relative bg-white shadow-[0_2px_12px_rgba(0,0,0,0.45)] shrink-0" style={{ width: largura, height: altura }} aria-label={`Página ${numero}`}>
      {perto && <canvas ref={tela} style={{ width: largura, height: altura, display: 'block' }} />}
      {!pronta && <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true"><span className="w-6 h-6 rounded-full border-2 border-marinho/15 border-t-dourado animate-spin" /></span>}
    </div>
  )
}
