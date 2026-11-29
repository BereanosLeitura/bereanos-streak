import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icone from './Icone'
import { useAviso } from './Toast'
import { abrirPdf, baixarPdf } from '../lib/institucional'

// Leitor dos documentos do clube: desenha cada página do PDF original,
// exatamente como foi feita (fontes, margens e cores do arquivo), só quando
// a página chega perto da tela. Nada é convertido nem reescrito.

interface Props {
  titulo: string
  subtitulo?: string
  /** link do PDF (temporário) ou função que busca o link na hora */
  url: string | (() => Promise<string>)
  nomeArquivo: string
  onFechar: () => void
}

const ZOOMS = [1, 1.5, 2, 3]

export default function LeitorPdf({ titulo, subtitulo, url, nomeArquivo, onFechar }: Props) {
  const [doc, setDoc] = useState<any>(null)
  const [tamanhos, setTamanhos] = useState<{ w: number; h: number }[]>([])
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [atual, setAtual] = useState(1)
  const [zoom, setZoom] = useState(0)
  const [largura, setLargura] = useState(0)
  const [baixando, setBaixando] = useState(false)
  const link = useRef<string | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const avisar = useAviso()

  // abre o documento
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
      } catch {
        if (vivo) setErro(true)
      }
    })()
    return () => { vivo = false }
  }, [tentativa])

  // largura disponível (acompanha giro do celular)
  useEffect(() => {
    const medir = () => setLargura(Math.min(900, (area.current?.clientWidth ?? window.innerWidth) - 24))
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])

  // Esc fecha; a tela de trás não rola
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', tecla); document.body.style.overflow = antes }
  }, [onFechar])

  async function baixar() {
    if (!link.current || baixando) return
    setBaixando(true)
    try { await baixarPdf(link.current, nomeArquivo); avisar('PDF baixado') } catch { avisar('Não foi possível baixar o PDF', 'erro') }
    setBaixando(false)
  }

  const escala = ZOOMS[zoom]
  const total = tamanhos.length

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-[#2b2b2b]" role="dialog" aria-modal="true" aria-label={titulo}>
      <header className="flex items-center gap-2 px-3 py-2.5 bg-marinho text-bege shadow" style={{ paddingTop: 'calc(0.625rem + env(safe-area-inset-top))' }}>
        <button onClick={onFechar} aria-label="Fechar o documento" className="p-2 -ml-1 rounded-full hover:bg-white/10"><Icone nome="seta-esquerda" className="w-5 h-5" /></button>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{titulo}</p>
          <p className="text-xs text-dourado truncate">{doc ? `página ${atual} de ${total}` : subtitulo ?? 'abrindo…'}</p>
        </div>
        <button onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Diminuir" className="w-9 h-9 rounded-full hover:bg-white/10 text-lg disabled:opacity-30">−</button>
        <button onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Aumentar" className="w-9 h-9 rounded-full hover:bg-white/10 text-lg disabled:opacity-30">+</button>
        <button onClick={baixar} disabled={!doc || baixando} aria-label="Baixar o PDF original" className="p-2 rounded-full hover:bg-white/10 disabled:opacity-40"><Icone nome="baixar" className="w-5 h-5" /></button>
      </header>

      <div ref={area} className="flex-1 overflow-auto overscroll-contain">
        {erro ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-8 text-bege">
            <p className="text-[15px]">Não foi possível abrir o documento. Confira a internet e tente de novo.</p>
            <button onClick={() => setTentativa((t) => t + 1)} className="mt-4 rounded-lg bg-dourado text-marinho px-4 py-2 text-sm font-semibold">Tentar de novo</button>
          </div>
        ) : !doc ? (
          <div className="h-full flex items-center justify-center">
            <span className="w-8 h-8 rounded-full border-2 border-bege/25 border-t-dourado animate-spin" aria-label="Abrindo o documento" />
          </div>
        ) : (
          <div className="py-3 flex flex-col items-center gap-3" style={{ width: escala > 1 ? largura * escala + 24 : undefined }}>
            {tamanhos.map((t, i) => (
              <Pagina key={i} doc={doc} numero={i + 1} largura={Math.round(largura * escala)} proporcao={t.h / t.w} onVisivel={setAtual} raiz={area} />
            ))}
            <p className="text-xs text-bege/50 pb-6 pt-1">Fim do documento</p>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

function Pagina({ doc, numero, largura, proporcao, onVisivel, raiz }: { doc: any; numero: number; largura: number; proporcao: number; onVisivel: (n: number) => void; raiz: React.RefObject<HTMLDivElement> }) {
  const caixa = useRef<HTMLDivElement>(null)
  const tela = useRef<HTMLCanvasElement>(null)
  const [perto, setPerto] = useState(numero <= 2)
  const altura = Math.round(largura * proporcao)

  // desenha quando chega perto; marca a página atual quando ocupa a tela
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const perto = new IntersectionObserver(([e]) => { if (e.isIntersecting) setPerto(true) }, { root: raiz.current, rootMargin: '800px 0px' })
    const meio = new IntersectionObserver(([e]) => { if (e.isIntersecting) onVisivel(numero) }, { root: raiz.current, rootMargin: '-45% 0px -45% 0px' })
    perto.observe(el); meio.observe(el)
    return () => { perto.disconnect(); meio.disconnect() }
  }, [numero])

  useEffect(() => {
    if (!perto || !largura || !tela.current) return
    let tarefa: any = null
    let vivo = true
    ;(async () => {
      const pagina = await doc.getPage(numero)
      if (!vivo || !tela.current) return
      const base = pagina.getViewport({ scale: 1 })
      // nitidez da tela do celular, com teto para não pesar a memória
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      let escala = (largura / base.width) * dpr
      const maxPixels = 14_000_000
      if (base.width * base.height * escala * escala > maxPixels) escala = Math.sqrt(maxPixels / (base.width * base.height))
      const vp = pagina.getViewport({ scale: escala })
      const c = tela.current
      c.width = Math.floor(vp.width)
      c.height = Math.floor(vp.height)
      tarefa = pagina.render({ canvasContext: c.getContext('2d')!, viewport: vp })
      await tarefa.promise.catch(() => {})
    })()
    return () => { vivo = false; tarefa?.cancel?.() }
  }, [perto, largura])

  return (
    <div ref={caixa} className="bg-white shadow-lg shrink-0" style={{ width: largura, height: altura }} aria-label={`Página ${numero}`}>
      {perto && <canvas ref={tela} style={{ width: largura, height: altura, display: 'block' }} />}
    </div>
  )
}
