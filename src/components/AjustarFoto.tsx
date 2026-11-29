import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Ajuste da foto de perfil antes de enviar: arrastar para enquadrar,
// zoom (botões, controle deslizante, dois dedos ou roda do mouse) e girar.
// A foto sai quadrada, 320 px, no círculo que aparece na tela.

const S = 280 // lado da prévia, em px
const SAIDA = 320
const ZMIN = 1
const ZMAX = 4

interface Props { arquivo: File; onCancelar: () => void; onPronto: (foto: Blob) => void }

export default function AjustarFoto({ arquivo, onCancelar, onPronto }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [erro, setErro] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [rot, setRot] = useState(0) // 0, 90, 180, 270
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [salvando, setSalvando] = useState(false)
  const tela = useRef<HTMLCanvasElement>(null)
  const toques = useRef(new Map<number, { x: number; y: number }>())
  const pinca = useRef<{ dist: number; zoom: number } | null>(null)

  useEffect(() => {
    const url = URL.createObjectURL(arquivo)
    const i = new Image()
    i.onload = () => setImg(i)
    i.onerror = () => setErro(true)
    i.src = url
    return () => URL.revokeObjectURL(url)
  }, [arquivo])

  // tamanho da foto já girada e escala para cobrir o quadrado
  const girada = rot % 180 !== 0
  const largura = img ? (girada ? img.naturalHeight : img.naturalWidth) : 1
  const altura = img ? (girada ? img.naturalWidth : img.naturalHeight) : 1
  const escala = (S / Math.min(largura, altura)) * zoom
  const limite = (p: { x: number; y: number }, z = zoom) => {
    const sc = (S / Math.min(largura, altura)) * z
    const mx = Math.max(0, (largura * sc - S) / 2)
    const my = Math.max(0, (altura * sc - S) / 2)
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) }
  }

  function desenhar(ctx: CanvasRenderingContext2D, lado: number) {
    if (!img) return
    const f = lado / S
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, lado, lado)
    ctx.translate(lado / 2 + pos.x * f, lado / 2 + pos.y * f)
    ctx.rotate((rot * Math.PI) / 180)
    const w = img.naturalWidth * escala * f
    const h = img.naturalHeight * escala * f
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    ctx.restore()
  }

  useEffect(() => {
    const c = tela.current
    if (!c || !img) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = S * dpr; c.height = S * dpr
    desenhar(c.getContext('2d')!, S * dpr)
  }, [img, zoom, rot, pos])

  function mudarZoom(z: number) {
    const nz = Math.max(ZMIN, Math.min(ZMAX, z))
    setZoom(nz)
    setPos((p) => limite(p, nz))
  }
  // botões − e +: parte do zoom mais recente (cliques rápidos somam certo)
  function passoZoom(delta: number) {
    setZoom((z) => {
      const nz = Math.max(ZMIN, Math.min(ZMAX, z + delta))
      setPos((p) => limite(p, nz))
      return nz
    })
  }
  function girar(delta: number) {
    setRot((r) => (r + delta + 360) % 360)
    setPos({ x: 0, y: 0 })
  }

  function aoTocar(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture(e.pointerId)
    toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (toques.current.size === 2) {
      const [a, b] = [...toques.current.values()]
      pinca.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom }
    }
  }
  function aoMover(e: React.PointerEvent) {
    const antes = toques.current.get(e.pointerId)
    if (!antes) return
    const agora = { x: e.clientX, y: e.clientY }
    toques.current.set(e.pointerId, agora)
    if (toques.current.size >= 2 && pinca.current) {
      const [a, b] = [...toques.current.values()]
      mudarZoom(pinca.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinca.current.dist)))
    } else {
      setPos((p) => limite({ x: p.x + agora.x - antes.x, y: p.y + agora.y - antes.y }))
    }
  }
  function aoSoltar(e: React.PointerEvent) {
    toques.current.delete(e.pointerId)
    if (toques.current.size < 2) pinca.current = null
  }

  async function salvar() {
    if (!img) return
    setSalvando(true)
    const c = document.createElement('canvas')
    c.width = c.height = SAIDA
    desenhar(c.getContext('2d')!, SAIDA)
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88))
    setSalvando(false)
    if (blob) onPronto(blob)
  }

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Ajustar a foto de perfil">
      <div className="w-full sm:max-w-sm bg-folha dark:bg-noite-cartao rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] animate-subir-suave">
        <h2 className="font-serif text-xl text-marinho dark:text-bege text-center">Ajustar a foto</h2>
        <p className="legenda text-center mt-0.5">Arraste para enquadrar. Use dois dedos ou os botões para o zoom.</p>

        <div className="relative mx-auto mt-4 rounded-2xl overflow-hidden bg-marinho/10 select-none" style={{ width: S, height: S, touchAction: 'none' }}
          onPointerDown={aoTocar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoSoltar}
          onWheel={(e) => mudarZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}>
          {erro ? (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-center px-6 text-texto/70 dark:text-bege/70">Não deu para abrir essa imagem. Tente outra.</p>
          ) : (
            <>
              <canvas ref={tela} style={{ width: S, height: S, display: 'block', cursor: 'grab' }} />
              {/* o que fica fora do círculo não aparece no app */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at center, transparent 0, transparent 139px, rgba(10,14,26,0.55) 140px)' }} />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto rounded-full border-2 border-white/80" style={{ width: S, height: S }} />
            </>
          )}
        </div>

        <div className="flex items-center gap-3 mt-4">
          <button type="button" onClick={() => passoZoom(-0.25)} disabled={zoom <= ZMIN} aria-label="Diminuir o zoom"
            className="w-10 h-10 rounded-full border border-marinho/15 dark:border-bege/20 text-xl text-marinho dark:text-bege disabled:opacity-30">−</button>
          <input type="range" min={ZMIN} max={ZMAX} step={0.01} value={zoom} onChange={(e) => mudarZoom(Number(e.target.value))}
            aria-label="Zoom" className="flex-1 accent-[#B8912F]" />
          <button type="button" onClick={() => passoZoom(0.25)} disabled={zoom >= ZMAX} aria-label="Aumentar o zoom"
            className="w-10 h-10 rounded-full border border-marinho/15 dark:border-bege/20 text-xl text-marinho dark:text-bege disabled:opacity-30">+</button>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <button type="button" onClick={() => girar(-90)} className="chip justify-center">Girar ↺</button>
          <button type="button" onClick={() => girar(90)} className="chip justify-center">Girar ↻</button>
          <button type="button" onClick={() => { setZoom(1); setRot(0); setPos({ x: 0, y: 0 }) }} className="chip justify-center">Recomeçar</button>
        </div>

        <div className="flex gap-2 mt-5">
          <button onClick={salvar} disabled={!img || salvando} className="botao-primario">{salvando ? 'Preparando…' : 'Usar esta foto'}</button>
          <button onClick={onCancelar} className="botao-secundario">Cancelar</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
