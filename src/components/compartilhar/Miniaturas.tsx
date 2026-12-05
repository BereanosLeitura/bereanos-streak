import { useEffect, useRef, useState } from 'react'

// Miniaturas dos modelos, desenhadas com o conteúdo de verdade. Uma de cada
// vez e só as que estão à vista, para a tela não travar no celular.

let fila: Promise<unknown> = Promise.resolve()
const respirar = () => new Promise<void>((ok) => setTimeout(ok, 16))

interface Props {
  itens: { id: string; nome: string }[]
  ativo: string
  proporcao: string // largura / altura, ex.: "1080 / 1920"
  fundo?: string // fundo da prévia sem fundo (PNG)
  /** muda quando o conteúdo muda, para redesenhar */
  chave: string
  desenhar: (canvas: HTMLCanvasElement, id: string) => Promise<void>
  onEscolher: (id: string) => void
}

export default function Miniaturas({ itens, ativo, proporcao, fundo, chave, desenhar, onEscolher }: Props) {
  const lista = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const l = lista.current
    const el = l?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (l && el) l.scrollTo({ left: el.offsetLeft - l.clientWidth / 2 + el.clientWidth / 2 })
  }, [ativo, proporcao])
  return (
    <div ref={lista} className="relative flex gap-3 overflow-x-auto py-1.5 -mx-5 px-5 sem-barra">
      {itens.map((m) => (
        <button key={m.id} onClick={() => onEscolher(m.id)} aria-pressed={ativo === m.id}
          className="shrink-0 w-[84px] flex flex-col items-center gap-1.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado">
          <Miniatura id={m.id} chave={chave} proporcao={proporcao} fundo={fundo} ativo={ativo === m.id} desenhar={desenhar} />
          <span className={`text-[11px] leading-tight text-center ${ativo === m.id ? 'font-semibold text-marinho dark:text-bege' : 'text-texto/70 dark:text-bege/60'}`}>{m.nome}</span>
        </button>
      ))}
    </div>
  )
}

function Miniatura({ id, chave, proporcao, fundo, ativo, desenhar }: Pick<Props, 'chave' | 'proporcao' | 'fundo' | 'desenhar'> & { id: string; ativo: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [visivel, setVisivel] = useState(false)
  const [pronta, setPronta] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) { setVisivel(true); return }
    const obs = new IntersectionObserver(([e]) => setVisivel(e.isIntersecting), { rootMargin: '0px 60px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  const desenhada = useRef('')
  useEffect(() => {
    if (!visivel || desenhada.current === chave) return
    let cancelado = false
    fila = fila.then(async () => {
      if (cancelado) return
      await respirar()
      const grande = document.createElement('canvas')
      await desenhar(grande, id)
      const c = ref.current
      if (cancelado || !c) return
      c.width = 252
      c.height = Math.round(252 * (grande.height / grande.width))
      const ctx = c.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(grande, 0, 0, c.width, c.height)
      // devolve a memória já (o iPhone limita o total de canvas abertos)
      grande.width = grande.height = 0
      desenhada.current = chave
      setPronta(true)
    }).catch(() => {})
    return () => { cancelado = true }
  }, [visivel, chave, id])
  return (
    <span className={`block w-full rounded-xl overflow-hidden transition-shadow ${ativo ? 'ring-2 ring-dourado shadow-md' : 'ring-1 ring-marinho/10 dark:ring-bege/15'}`}
      style={{ aspectRatio: proporcao, background: fundo }}>
      <canvas ref={ref} aria-hidden="true" className={`w-full h-full object-contain transition-opacity duration-300 ${pronta ? 'opacity-100' : 'opacity-0'}`} />
    </span>
  )
}
