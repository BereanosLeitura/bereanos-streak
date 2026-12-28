import { carregarImagem, usarFonte } from './cartoes'
import type { ResumoAno } from './retrospectiva'

// Imagem do resumo do ano (1080 x 1920, tamanho de story). Só números e
// livros: nenhuma anotação da pessoa entra aqui.

const SERIFA = '"EB Garamond", Garamond, "Times New Roman", serif'
const SANS = '"Source Sans 3", system-ui, sans-serif'
const W = 1080
const H = 1920
const M = 110

function cortar(ctx: CanvasRenderingContext2D, texto: string, largura: number) {
  if (ctx.measureText(texto).width <= largura) return texto
  let t = texto
  while (t.length > 1 && ctx.measureText(t + '…').width > largura) t = t.slice(0, -1)
  return t.trimEnd() + '…'
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number, max: number) {
  const linhas: string[] = []
  let atual = ''
  for (const p of texto.split(/\s+/)) {
    const nova = atual ? `${atual} ${p}` : p
    if (atual && ctx.measureText(nova).width > largura) { linhas.push(atual); atual = p } else atual = nova
  }
  if (atual) linhas.push(atual)
  if (linhas.length > max) return [...linhas.slice(0, max - 1), cortar(ctx, linhas.slice(max - 1).join(' '), largura)]
  return linhas.map((l) => cortar(ctx, l, largura))
}

/** "Manso e humilde: o coração de…" vira "Manso e humilde": melhor que cortar no meio. */
function tituloQueCabe(ctx: CanvasRenderingContext2D, titulo: string, largura: number) {
  if (ctx.measureText(titulo).width <= largura) return titulo
  const curto = titulo.split(/\s*[:–—]\s+|\s+-\s+/)[0]
  return curto.length >= 3 ? curto : titulo
}

export async function desenharRetrospectiva(canvas: HTMLCanvasElement, r: ResumoAno, nome: string) {
  await usarFonte('garamond')
  await Promise.all(['400', '600'].map((p) => document.fonts.load(`${p} 40px ${SANS}`))).catch(() => {})
  const comLimite = (src: string) => Promise.race<HTMLImageElement | null>([
    carregarImagem(src).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), 8000))
  ])
  // Com 5 ou mais livros além do atual, a capa dele desce para o "Lendo agora"
  const atual = r.lendoAgora
  const atualEmbaixo = !!atual && r.livros.length >= 6
  const livros = r.livros.filter((l) => !atualEmbaixo || l.id !== atual?.id).slice(0, 8)
  const [marca, capaAtual, ...capas] = await Promise.all([comLimite('/logo/horizontal-branco.png'), atualEmbaixo && atual?.capa ? comLimite(atual.capa) : null, ...livros.map((l) => (l.capa ? comLimite(l.capa) : null))])

  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const texto = (t: string, x: number, y: number, fonte: string, cor: string, largura = W - 2 * M) => {
    ctx.font = fonte
    ctx.fillStyle = cor
    ctx.fillText(cortar(ctx, t, largura), x, y)
  }

  // roundRect não existe no iPhone antes do iOS 16: arcTo funciona em todos
  const barra = (x: number, y: number, w: number, h: number, raio: number) => {
    const k = Math.min(raio, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + k, y)
    ctx.arcTo(x + w, y, x + w, y + h, k)
    ctx.arcTo(x + w, y + h, x, y + h, k)
    ctx.arcTo(x, y + h, x, y, k)
    ctx.arcTo(x, y, x + w, y, k)
    ctx.fill()
  }

  ctx.fillStyle = '#1B2A4A'
  ctx.fillRect(0, 0, W, H)
  const luz = ctx.createRadialGradient(W, 0, 0, W, 0, 1100)
  luz.addColorStop(0, 'rgba(184,145,47,.45)')
  luz.addColorStop(1, 'rgba(184,145,47,0)')
  ctx.fillStyle = luz
  ctx.fillRect(0, 0, W, H)

  // fita marcadora, a assinatura do app
  const fita = ctx.createLinearGradient(W - 190, 0, W - 120, 0)
  fita.addColorStop(0, '#8A6D2B'); fita.addColorStop(0.45, '#C9A243'); fita.addColorStop(1, '#8A6D2B')
  ctx.fillStyle = fita
  ctx.beginPath()
  ctx.moveTo(W - 190, 0); ctx.lineTo(W - 120, 0); ctx.lineTo(W - 120, 400); ctx.lineTo(W - 155, 365); ctx.lineTo(W - 190, 400)
  ctx.fill()

  // nome do membro: o maior tamanho que cabe ao lado da fita
  let tamNome = 72
  for (; tamNome > 40; tamNome -= 2) {
    ctx.font = `600 ${tamNome}px ${SERIFA}`
    if (ctx.measureText(nome).width <= 730) break
  }
  texto(nome, M, 215, `600 ${tamNome}px ${SERIFA}`, '#F6F1E3', 730)
  texto('Retrospectiva', M, 325, `500 92px ${SERIFA}`, '#D9B85C', 720)
  texto(String(r.ano), M, 480, `500 170px ${SERIFA}`, '#E6C873')

  // Capas. Com 4 ou 5 livros, o livro do ano fica grande e os outros ao lado,
  // em 2 x 2 (com 4, o emblema do clube ocupa a vaga). Nos demais casos, uma
  // grade de até 4 por linha, no maior tamanho que couber.
  const n = livros.length
  const areaH = atual ? 680 : 800
  const vao = 28
  const yCapas = 550
  type Caixa = { x: number; y: number; w: number; h: number }
  const caixas: Caixa[] = []
  const destaque = (n === 4 || n === 5) ? livros.findIndex((l) => l.id === r.livroDoAno?.id) : -1
  if (destaque >= 0) {
    const h = atual ? 640 : 690
    const w = h / 1.5
    const y = yCapas + (areaH - h) / 2
    const wp = (W - 2 * M - w - 2 * vao) / 2
    const hp = (h - vao) / 2
    const vagas: Caixa[] = [0, 1, 2, 3].map((k) => ({ x: M + w + vao + (k % 2) * (wp + vao), y: y + Math.floor(k / 2) * (hp + vao), w: wp, h: hp }))
    let k = 0
    for (let i = 0; i < n; i++) caixas.push(i === destaque ? { x: M, y, w, h } : vagas[k++])
    if (n === 4) {
      const v = vagas[3]
      ctx.strokeStyle = 'rgba(217,184,92,.55)'
      ctx.lineWidth = 2
      ctx.strokeRect(v.x + 1, v.y + 1, v.w - 2, v.h - 2)
      const simbolo = await comLimite('/logo/simbolo-branco.png')
      if (simbolo) {
        const hs = v.h * 0.5
        const ws = hs * (simbolo.width / simbolo.height)
        ctx.drawImage(simbolo, v.x + (v.w - ws) / 2, v.y + (v.h - hs) / 2, ws, hs)
      }
    }
  } else {
    const cols = n <= 3 ? Math.max(n, 1) : n === 4 ? 4 : Math.ceil(n / 2)
    const linhas = Math.ceil(n / cols)
    const w = Math.min((W - 2 * M - (cols - 1) * vao) / cols, (areaH - 40 - (linhas - 1) * vao) / linhas / 1.5)
    const h = w * 1.5
    const y0 = yCapas + (areaH - linhas * h - (linhas - 1) * vao) / 2
    for (let i = 0; i < n; i++) caixas.push({ x: M + (i % cols) * (w + vao), y: y0 + Math.floor(i / cols) * (h + vao), w, h })
  }
  livros.forEach((l, i) => {
    const { x, y, w: largC, h: altC } = caixas[i]
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12
    ctx.fillStyle = '#25365c'
    ctx.fillRect(x, y, largC, altC)
    ctx.restore()
    const img = capas[i]
    if (img) {
      const k = Math.max(largC / img.width, altC / img.height)
      const sw = largC / k, sh = altC / k
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, largC, altC)
    } else {
      const tam = Math.max(24, Math.round(largC / 8))
      ctx.font = `500 ${tam}px ${SERIFA}`
      quebrar(ctx, l.titulo, largC - 30, 4).forEach((t, j) => texto(t, x + 15, y + 30 + tam * (1 + j * 1.15), `500 ${tam}px ${SERIFA}`, '#F6F1E3', largC - 30))
    }
    // ainda lendo: quanto já andou, no canto da capa
    if (!l.terminou) {
      ctx.font = `600 32px ${SANS}`
      const rot = `${l.pct}%`
      const lw = ctx.measureText(rot).width + 32
      ctx.fillStyle = '#E6C873'
      barra(x + largC - lw - 12, y + altC - 62, lw, 50, 25)
      texto(rot, x + largC - lw + 4, y + altC - 26, `600 32px ${SANS}`, '#1B2A4A')
    }
  })

  // números
  let y = atual ? 1365 : 1495
  const numeros = [
    ...(r.paginas > 0 ? [[r.paginas.toLocaleString('pt-BR'), r.paginas === 1 ? 'página lida' : 'páginas lidas']] : []),
    [String(r.livros.length), r.livros.length === 1 ? 'livro' : 'livros'],
    ...(r.terminados ? [[String(r.terminados), r.terminados === 1 ? 'terminado' : 'terminados']] : [])
  ]
  const colunas = numeros.length === 3 ? [M, M + 400, M + 620] : [M, M + 430]
  numeros.forEach(([v, rot], i) => {
    texto(v, colunas[i], y, `500 130px ${SERIFA}`, '#F6F1E3', 390)
    texto(rot, colunas[i], y + 55, `400 36px ${SANS}`, 'rgba(246,241,227,.78)', 390)
  })
  if (r.livroDoAno) {
    y += atual ? 135 : 145
    texto('Livro do ano', M, y, `400 34px ${SANS}`, '#D9B85C')
    ctx.font = `500 62px ${SERIFA}`
    texto(tituloQueCabe(ctx, r.livroDoAno.titulo, W - 2 * M), M, y + 70, `500 62px ${SERIFA}`, '#F6F1E3')
  }
  if (atual) {
    y += 150
    let x = M
    if (atualEmbaixo && capaAtual) {
      const w = 92
      const h = 138
      const k = Math.max(w / capaAtual.width, h / capaAtual.height)
      ctx.drawImage(capaAtual, (capaAtual.width - w / k) / 2, (capaAtual.height - h / k) / 2, w / k, h / k, M, y - 34, w, h)
      x = M + w + 28
    }
    const fim = W - M
    texto('Lendo agora', x, y, `400 34px ${SANS}`, '#D9B85C')
    ctx.font = `500 56px ${SERIFA}`
    texto(tituloQueCabe(ctx, atual.titulo, fim - x - 130), x, y + 66, `500 56px ${SERIFA}`, '#F6F1E3', fim - x - 130)
    ctx.textAlign = 'right'
    texto(`${atual.pct}%`, W - M, y + 66, `600 44px ${SANS}`, '#E6C873')
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(246,241,227,.2)'
    barra(x, y + 92, fim - x, 12, 6)
    ctx.fillStyle = '#D9B85C'
    barra(x, y + 92, Math.max(12, (fim - x) * atual.pct / 100), 12, 6)
  }
  if (marca) {
    const h = 72
    ctx.drawImage(marca, M, H - 125, h * (marca.width / marca.height), h)
  }
}
