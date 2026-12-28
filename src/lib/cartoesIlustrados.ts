import {
  C, PAL, ROTULO_TIPO, SANS, SERIFA, ajustar, aspas, barra, cobrirFonte, desenharCapa, desenharLogo, desenharLogoAltura, escrever,
  FORMATOS, fundoDesfocado, logo, ornamento, palLivro, quebrar, quebrarComRecuo, retArredondado, rotulo, texto1, zonas,
  type DadosLeitura, type DadosTexto, type Formato
} from './cartoes'

// Modelos ilustrados do Compartilhar: cada um é um desenho próprio, feito no
// canvas, sem imagem externa. A logo do clube segue a regra de sempre: entra
// como arquivo oficial, preta ou branca, sem recolorir.

type Ctx = CanvasRenderingContext2D
export type IlustradoTexto = 'iluminura' | 'vitral' | 'ceu' | 'cartaz' | 'carta' | 'azulejo'
export type IlustradoLeitura = 'livro3d' | 'trilha' | 'vela' | 'passaporte' | 'cinema' | 'constelacao'
export const ILUSTRADOS_TEXTO: IlustradoTexto[] = ['iluminura', 'vitral', 'ceu', 'cartaz', 'carta', 'azulejo']
export const ILUSTRADOS_LEITURA: IlustradoLeitura[] = ['livro3d', 'trilha', 'vela', 'passaporte', 'cinema', 'constelacao']

const OURO = '#D9B85C'
const OURO_CLARO = '#E6C873'

// ---------- utilitários ----------
/** Sorteio com semente: o mesmo cartão sai sempre igual. */
function sorteio(semente: number) {
  let s = semente >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

function degrade(ctx: Ctx, W: number, H: number, cores: [number, string][]) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  cores.forEach(([p, c]) => g.addColorStop(p, c))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

function luz(ctx: Ctx, x: number, y: number, raio: number, cor: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, raio)
  g.addColorStop(0, cor)
  g.addColorStop(1, cor.replace(/[\d.]+\)$/, '0)'))
  ctx.fillStyle = g
  ctx.fillRect(x - raio, y - raio, raio * 2, raio * 2)
}

/** Livro e página em até duas linhas, sem cortar a página do fim. */
function linhasDaFonte(ctx: Ctx, fonte: string, largura: number, tam: number): string[] {
  if (!fonte) return []
  ctx.font = `600 ${tam}px ${SANS}`
  const l = quebrar(ctx, fonte, largura)
  if (l.length <= 2) return l
  const pg = fonte.match(/, (p\. \d+)$/)?.[1] ?? ''
  let segunda = l[1]
  const fim = pg ? `…, ${pg}` : '…'
  while (segunda.length > 3 && ctx.measureText(segunda + fim).width > largura) segunda = segunda.slice(0, -1).trimEnd()
  return [l[0], segunda.replace(/[,\s]+$/, '') + fim]
}

interface Caixa {
  x: number; w: number; topo: number; fim: number
  cor: string; corFonte: string; corNome: string
  max: number; min?: number; ornamento?: string | null; alinhar?: 'center' | 'left'; peso?: number
}
/** Texto principal, livro e nome, centrados na caixa. */
function escreverFrase(ctx: Ctx, d: DadosTexto, b: Caixa) {
  const corpo = aspas(d.tipo, d.texto || 'Escreva aqui a frase ou reflexão.')
  const fonteCorpo = (t: number) => `${d.tipo === 'trecho' ? 'italic ' : ''}${b.peso ?? 500} ${t}px ${SERIFA}`
  const cx = b.alinhar === 'left' ? b.x : b.x + b.w / 2
  const al = b.alinhar ?? 'center'
  const fonte = linhasDaFonte(ctx, d.fonte, b.w, 28)
  const nome = d.nome ? (d.tipo === 'trecho' ? `Destacado por ${d.nome}` : d.nome) : ''
  const extra = (b.ornamento ? 64 : 24) + fonte.length * 38 + (nome ? 42 : 0)
  const a = ajustar(ctx, corpo, b.w, b.fim - b.topo - extra, fonteCorpo, b.max, b.min ?? 28, 1.28)
  let y = b.topo + Math.max(0, (b.fim - b.topo - extra - a.alturaTotal) / 2)
  ctx.fillStyle = b.cor
  ctx.font = fonteCorpo(a.tam)
  escrever(ctx, a.linhas, cx, y, a.alturaLinha, a.tam, al)
  y += a.alturaTotal
  if (b.ornamento) { ornamento(ctx, cx, y + 34, 150, b.ornamento); y += 64 } else y += 24
  for (const l of fonte) { y += 30; ctx.font = `600 28px ${SANS}`; ctx.fillStyle = b.corFonte; ctx.textAlign = al; ctx.fillText(l, cx, y); y += 8 }
  if (nome) texto1(ctx, nome, cx, y + 38, `400 26px ${SANS}`, b.corNome, al, b.w)
}

function folha(ctx: Ctx, x: number, y: number, ang: number, tam: number, cor: string) {
  ctx.save()
  ctx.translate(x, y); ctx.rotate(ang)
  ctx.beginPath(); ctx.moveTo(0, 0)
  ctx.bezierCurveTo(tam * 0.25, -tam * 0.42, tam * 0.75, -tam * 0.36, tam, 0)
  ctx.bezierCurveTo(tam * 0.75, tam * 0.36, tam * 0.25, tam * 0.42, 0, 0)
  ctx.fillStyle = cor; ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(tam * 0.12, 0); ctx.lineTo(tam * 0.85, 0); ctx.stroke()
  ctx.restore()
}

/** Ramo ondulado com folhas dos dois lados e frutos dourados. */
function ramo(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, cores: string[], fruto: string) {
  const comp = Math.hypot(x2 - x1, y2 - y1)
  const ang = Math.atan2(y2 - y1, x2 - x1)
  const ondas = Math.max(2, Math.round(comp / 190))
  const y = (t: number) => Math.sin(t * Math.PI * 2 * ondas) * 15
  ctx.save()
  ctx.translate(x1, y1); ctx.rotate(ang)
  ctx.strokeStyle = cores[0]; ctx.lineWidth = 5; ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i <= 120; i++) { const t = i / 120; i ? ctx.lineTo(t * comp, y(t)) : ctx.moveTo(0, 0) }
  ctx.stroke()
  const n = ondas * 4
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    const lado = i % 2 ? 1 : -1
    folha(ctx, t * comp, y(t), lado * 0.85, 34, cores[i % cores.length])
    if (i % 4 === 1) {
      ctx.fillStyle = fruto
      for (const [dx, dy] of [[0, 0], [11, 6], [2, 13]]) { ctx.beginPath(); ctx.arc(t * comp + dx - 4, y(t) - lado * (20 + dy), 6, 0, 7); ctx.fill() }
    }
  }
  ctx.restore()
}

function estrela(ctx: Ctx, x: number, y: number, r: number, cor: string) {
  ctx.fillStyle = cor
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const k = i % 2 ? r * 0.28 : r
    ctx.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k)
  }
  ctx.closePath(); ctx.fill()
}

/** Céu com estrelas pequenas e uma faixa mais densa atravessando. */
function estrelas(ctx: Ctx, W: number, H: number, ate: number, semente = 11) {
  const r = sorteio(semente)
  for (let i = 0; i < 260; i++) {
    ctx.globalAlpha = 0.25 + r() * 0.65
    ctx.fillStyle = r() > 0.8 ? '#FFE9B8' : '#FFFFFF'
    ctx.beginPath(); ctx.arc(r() * W, r() * ate, 0.8 + r() * 1.9, 0, 7); ctx.fill()
  }
  for (let i = 0; i < 420; i++) {
    const t = r()
    const desvio = (r() + r() + r() - 1.5) * 190
    ctx.globalAlpha = 0.12 + r() * 0.4
    ctx.fillStyle = '#DDE6FF'
    ctx.beginPath(); ctx.arc(t * W + desvio * 0.5, ate * (0.75 - t * 0.7) + desvio, 0.6 + r() * 1.2, 0, 7); ctx.fill()
  }
  ctx.globalAlpha = 1
}

/** Contorno de um livro aberto, em pontos de 0 a 1 (usado como constelação). */
const LIVRO_ABERTO: [number, number][] = (() => {
  const curva = (x0: number, x1: number, y0: number, arco: number, n: number) => Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1)
    return [x0 + (x1 - x0) * t, y0 - Math.sin(t * Math.PI) * arco] as [number, number]
  })
  return [
    ...curva(0.5, 0, 0.2, 0.14, 8), [0, 0.42], [0, 0.63], ...curva(0, 0.5, 0.84, 0.13, 8), [0.5, 0.62], [0.5, 0.41], [0.5, 0.2],
    ...curva(0.5, 1, 0.2, 0.14, 8).slice(1), [1, 0.42], [1, 0.63], ...curva(1, 0.5, 0.84, 0.13, 8)
  ]
})()

/** Capa do livro como imagem; sem capa, uma encadernação simples com o título. */
function capaPronta(d: DadosLeitura): CanvasImageSource & { width: number; height: number } {
  if (d.mostrarCapa !== false && d.capa) return d.capa
  const c = document.createElement('canvas')
  c.width = 600; c.height = 900
  const x = c.getContext('2d')!
  x.fillStyle = '#24365E'; x.fillRect(0, 0, 600, 900)
  const g = x.createLinearGradient(0, 0, 600, 900)
  g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.25)')
  x.fillStyle = g; x.fillRect(0, 0, 600, 900)
  x.strokeStyle = OURO; x.lineWidth = 5; x.strokeRect(38, 38, 524, 824)
  x.lineWidth = 2; x.strokeRect(54, 54, 492, 792)
  if (d.titulo) {
    const a = ajustar(x, d.titulo, 420, 480, (t) => `600 ${t}px ${SERIFA}`, 78, 34, 1.12)
    x.fillStyle = C.bege; x.font = `600 ${a.tam}px ${SERIFA}`
    escrever(x, a.linhas, 300, 380 - a.alturaTotal / 2, a.alturaLinha, a.tam)
  }
  ornamento(x, 300, 690, 180, OURO)
  return c
}

function tituloEAutor(ctx: Ctx, d: DadosLeitura, cx: number, y: number, larg: number, altMax: number, max: number, cor: string, corAutor: string, al: 'center' | 'left' = 'center') {
  if (!d.titulo) return y
  const f = (t: number) => `600 ${t}px ${SERIFA}`
  let a = ajustar(ctx, d.titulo, larg, altMax, f, max, 30, 1.1)
  // título com subtítulo longo que só caberia miúdo: fica a primeira parte, grande
  const curto = d.titulo.split(/\s*:\s+/)[0]
  if (a.tam < max * 0.8 && curto.length >= 3 && curto !== d.titulo) a = ajustar(ctx, curto, larg, altMax, f, max, 30, 1.1)
  ctx.fillStyle = cor; ctx.font = f(a.tam)
  escrever(ctx, a.linhas, cx, y, a.alturaLinha, a.tam, al)
  y += a.alturaTotal
  if (d.autor) { texto1(ctx, d.autor, cx, y + 42, `400 32px ${SANS}`, corAutor, al, larg); y += 52 }
  return y
}

const paginaDe = (d: DadosLeitura) => `página ${Math.round(d.paginas)} de ${d.total}`

// ======================================================================
// Frase ou reflexão
// ======================================================================
export async function desenharTextoIlustrado(ctx: Ctx, modelo: IlustradoTexto, formato: Formato, d: DadosTexto) {
  const { w: W, h: H } = FORMATOS[formato]
  const z = zonas(formato, H)
  const v = d.versao ?? 0
  const pf = (s: number, p: number, q: number) => (formato === 'story' ? s : formato === 'post' ? p : q)

  if (modelo === 'iluminura') {
    // Página de manuscrito medieval: ramos na margem e a primeira letra pintada.
    const escuro = v === 1
    const papel = escuro ? '#18243F' : '#F4E9CE'
    ctx.fillStyle = papel; ctx.fillRect(0, 0, W, H)
    luz(ctx, W / 2, H * 0.45, H * 0.7, escuro ? 'rgba(90,120,190,0.28)' : 'rgba(255,252,240,0.85)')
    const r = sorteio(5)
    for (let i = 0; i < 500; i++) { ctx.fillStyle = escuro ? 'rgba(255,255,255,.035)' : 'rgba(120,85,30,.07)'; ctx.beginPath(); ctx.arc(r() * W, r() * H, 1 + r() * 3, 0, 7); ctx.fill() }
    const m = 74
    const verdes = escuro ? ['#C9A243', '#8FA9D6', '#D9B85C'] : ['#3F6B4F', '#2C4F86', '#5B8A5E']
    const fruto = escuro ? '#E2736B' : '#A8322B'
    ramo(ctx, m, m + 50, m, H - m - 50, verdes, fruto)
    ramo(ctx, W - m, H - m - 50, W - m, m + 50, verdes, fruto)
    ramo(ctx, m + 50, m, W - m - 50, m, verdes, fruto)
    ramo(ctx, W - m - 50, H - m, m + 50, H - m, verdes, fruto)
    for (const [x, y] of [[m, m], [W - m, m], [m, H - m], [W - m, H - m]]) {
      for (let k = 0; k < 8; k++) folha(ctx, x, y, (k * Math.PI) / 4, 40, k % 2 ? C.dourado : fruto)
      ctx.fillStyle = OURO_CLARO; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill()
    }
    ctx.strokeStyle = C.dourado; ctx.lineWidth = 4; ctx.strokeRect(128, 128, W - 256, H - 256)
    ctx.lineWidth = 1.5; ctx.strokeRect(138, 138, W - 276, H - 276)

    const M = 186
    const larg = W - 2 * M
    const texto = (d.texto || 'Escreva aqui a frase ou reflexão.').trim().replace(/^["“”'‘’«»]+|["“”'‘’«»]+$/g, '')
    const inicial = texto.charAt(0).toLocaleUpperCase('pt-BR')
    const resto = texto.slice(1).trimStart()
    const fonte = linhasDaFonte(ctx, d.fonte, larg, 28)
    const nome = d.nome ? (d.tipo === 'trecho' ? `Destacado por ${d.nome}` : d.nome) : ''
    const topo = Math.max(196, z.topo)
    const hLogo = pf(100, 84, 70)
    const fim = Math.min(H - 180, z.base) - hLogo - 30
    const extra = 50 + fonte.length * 38 + (nome ? 42 : 0)
    let tam = pf(84, 70, 54), linhas: string[] = [], lado = 0
    for (; tam >= 28; tam -= 2) {
      lado = tam * 1.36 * 3 - tam * 0.2
      ctx.font = `500 ${tam}px ${SERIFA}`
      linhas = quebrarComRecuo(ctx, resto, larg, lado + 26, 3)
      const cabe = linhas.every((l, i) => ctx.measureText(l).width <= (i < 3 ? larg - lado - 26 : larg))
      if (cabe && Math.max(3, linhas.length) * tam * 1.36 <= fim - topo - extra) break
    }
    const alt = tam * 1.36
    const altTexto = Math.max(3, linhas.length) * alt
    let y = topo + Math.max(0, (fim - topo - extra - altTexto) / 2)
    // letra pintada
    ctx.save()
    retArredondado(ctx, M, y + 4, lado, lado, 8); ctx.clip()
    ctx.fillStyle = escuro ? '#7A1F2B' : '#1F3A70'; ctx.fillRect(M, y, lado, lado + 8)
    ctx.strokeStyle = 'rgba(230,200,115,.75)'; ctx.lineWidth = Math.max(2.5, lado / 60)
    for (const [ox, oy, s] of [[0.2, 0.22, 1], [0.8, 0.22, -1], [0.2, 0.8, -1], [0.8, 0.8, 1]]) {
      ctx.beginPath()
      for (let k = 0; k < 46; k++) { const a = k / 5.2; const rr = (lado * 0.2 * k) / 46; ctx.lineTo(M + lado * ox + Math.cos(a * s) * rr, y + 4 + lado * oy + Math.sin(a * s) * rr) }
      ctx.stroke()
    }
    ctx.restore()
    ctx.strokeStyle = C.dourado; ctx.lineWidth = 6; retArredondado(ctx, M, y + 4, lado, lado, 8); ctx.stroke()
    ctx.font = `700 ${Math.round(lado * 0.98)}px ${SERIFA}`
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 10
    ctx.fillStyle = OURO_CLARO; ctx.fillText(inicial, M + lado / 2, y + 4 + lado * 0.82)
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0
    ctx.fillStyle = escuro ? C.bege : '#2A2118'
    ctx.font = `500 ${tam}px ${SERIFA}`; ctx.textAlign = 'left'
    linhas.forEach((l, i) => ctx.fillText(l, M + (i < 3 ? lado + 26 : 0), y + i * alt + tam))
    y += altTexto + 50
    for (const l of fonte) { y += 30; ctx.font = `600 28px ${SANS}`; ctx.fillStyle = escuro ? OURO : C.douradoEscuro; ctx.textAlign = 'center'; ctx.fillText(l, W / 2, y); y += 8 }
    if (nome) texto1(ctx, nome, W / 2, y + 36, `400 26px ${SANS}`, escuro ? 'rgba(246,241,227,.7)' : 'rgba(42,33,24,.65)', 'center', larg)
    desenharLogoAltura(ctx, await logo('simbolo', escuro ? 'branco' : 'preto'), W / 2, fim + 14, hLogo)
    return
  }

  if (modelo === 'vitral') {
    // Janela em arco com vidros coloridos e a frase no vidro claro do meio.
    const JOIAS = [
      ['#1F4B8F', '#2F6FB5', '#8C2331', '#C9972E', '#E3B94F', '#2E7565', '#54357C'],
      ['#7A1F2B', '#A63A3A', '#C9782E', '#E3B94F', '#8A2E55', '#D98A4A', '#5A1E3C'],
      ['#1D5C54', '#2E8577', '#2F6FB5', '#C9A243', '#6FA36B', '#1F4B8F', '#94B86A']
    ][v] ?? []
    degrade(ctx, W, H, [[0, '#1A1C26'], [1, '#0D0E14']])
    const x = 56, w = W - 112
    const y = pf(110, 56, 44), h = H - y - pf(110, 56, 44)
    const om = pf(0.62, 0.5, 0.36) * w
    const arco = (ax: number, ay: number, aw: number, ah: number, o: number) => {
      ctx.beginPath(); ctx.moveTo(ax, ay + ah); ctx.lineTo(ax, ay + o)
      ctx.bezierCurveTo(ax, ay + o * 0.45, ax + aw * 0.28, ay + o * 0.12, ax + aw / 2, ay)
      ctx.bezierCurveTo(ax + aw * 0.72, ay + o * 0.12, ax + aw, ay + o * 0.45, ax + aw, ay + o)
      ctx.lineTo(ax + aw, ay + ah); ctx.closePath()
    }
    ctx.save()
    arco(x, y, w, h, om); ctx.clip()
    const cx = W / 2, cy = y + h * 0.52
    const r = sorteio(21 + v)
    const raios = 20
    const aneis = [0.3, 0.56, 0.74, 0.95, 1.5]
    const pto = (a: number, k: number) => [cx + Math.cos(a) * k * w * 0.72, cy + Math.sin(a) * k * h * 0.62] as const
    for (let n = 0; n < aneis.length - 1; n++) {
      for (let i = 0; i < raios; i++) {
        const giro = n % 2 ? Math.PI / raios : 0
        const a1 = (i / raios) * Math.PI * 2 + giro, a2 = ((i + 1) / raios) * Math.PI * 2 + giro
        const [ax, ay] = pto(a1, aneis[n]), [bx, by] = pto(a2, aneis[n]), [ex, ey] = pto(a2, aneis[n + 1]), [fx, fy] = pto(a1, aneis[n + 1])
        const g = ctx.createLinearGradient(ax, ay, ex, ey)
        const cor = JOIAS[Math.floor(r() * JOIAS.length)]
        g.addColorStop(0, cor); g.addColorStop(1, cor + 'BB')
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(ex, ey); ctx.lineTo(fx, fy); ctx.closePath()
        ctx.fillStyle = '#F6F1E3'; ctx.fill(); ctx.fillStyle = g; ctx.fill()
        ctx.strokeStyle = '#14151C'; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.stroke()
      }
    }
    luz(ctx, cx, y + h * 0.3, h * 0.6, 'rgba(255,246,215,0.42)')
    ctx.restore()
    ctx.strokeStyle = '#14151C'; ctx.lineWidth = 26; arco(x, y, w, h, om); ctx.stroke()
    ctx.strokeStyle = C.dourado; ctx.lineWidth = 5; arco(x - 6, y - 6, w + 12, h + 12, om); ctx.stroke()
    // vidro claro
    const pm = pf(118, 112, 104)
    const px = x + pm, pw = w - 2 * pm, py = y + pf(300, 190, 118), ph = h - (py - y) - pf(180, 110, 80)
    const po = pw * pf(0.5, 0.4, 0.26)
    ctx.save(); ctx.shadowColor = 'rgba(255,240,200,.55)'; ctx.shadowBlur = 60
    arco(px, py, pw, ph, po); ctx.fillStyle = '#F8F3E4'; ctx.fill(); ctx.restore()
    ctx.strokeStyle = '#14151C'; ctx.lineWidth = 14; arco(px, py, pw, ph, po); ctx.stroke()
    ctx.strokeStyle = C.dourado; ctx.lineWidth = 3; arco(px + 18, py + 22, pw - 36, ph - 40, po * 0.95); ctx.stroke()
    const hs = pf(110, 86, 64)
    const ys = py + pf(92, 70, 50)
    desenharLogoAltura(ctx, await logo('simbolo', 'preto'), W / 2, ys, hs)
    escreverFrase(ctx, d, { x: px + 62, w: pw - 124, topo: ys + hs + 34, fim: py + ph - 54, cor: C.marinho, corFonte: C.douradoEscuro, corNome: 'rgba(34,34,34,.65)', max: pf(64, 52, 42), min: 24, ornamento: formato === 'quadrado' ? null : C.dourado })
    return
  }

  if (modelo === 'ceu') {
    // Noite aberta sobre os montes, com uma constelação em forma de livro.
    const cores: [number, string][] = v === 1
      ? [[0, '#16223F'], [0.45, '#5B3F66'], [0.75, '#C46F5B'], [1, '#F0B667']]
      : [[0, '#070B1C'], [0.55, '#16244A'], [1, '#3A4A7C']]
    degrade(ctx, W, H, cores)
    estrelas(ctx, W, H, H * 0.8, 17)
    const lw = pf(330, 270, 200), lh = lw * 0.62
    const lx = W / 2 - lw / 2, ly = z.topo - pf(10, 20, 26)
    const pts = LIVRO_ABERTO.map(([px, py]) => [lx + px * lw, ly + py * lh] as const)
    luz(ctx, W / 2, ly + lh / 2, lw * 0.95, 'rgba(230,200,115,0.2)')
    ctx.strokeStyle = 'rgba(230,200,115,.6)'; ctx.lineWidth = 2
    ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.stroke()
    pts.forEach(([a, b], i) => estrela(ctx, a, b, i % 3 ? 7 : 13, '#FFE9B8'))
    // montes e uma árvore
    const montes = v === 1 ? ['#6B4460', '#472F4E', '#231C36'] : ['#22325C', '#142143', '#0A1128']
    montes.forEach((c, k) => {
      const base = H * (pf(0.845, 0.86, 0.87) + k * 0.045)
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, H)
      for (let px = 0; px <= W; px += 12) ctx.lineTo(px, base - Math.sin(px / (210 - k * 35) + k * 2.1) * (34 - k * 6) - Math.sin(px / 97 + k) * 12)
      ctx.lineTo(W, H); ctx.fill()
    })
    const tx = W * 0.84, ty = H * pf(0.925, 0.94, 0.95)
    ctx.strokeStyle = montes[2]; ctx.fillStyle = montes[2]; ctx.lineWidth = 12; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(tx, ty + 30); ctx.quadraticCurveTo(tx - 6, ty - 50, tx + 4, ty - 100); ctx.stroke()
    for (const [a, b, s] of [[0, -140, 52], [-40, -112, 38], [42, -116, 40], [6, -178, 36], [-26, -160, 34], [34, -156, 32]]) { ctx.beginPath(); ctx.arc(tx + a, ty + b, s, 0, 7); ctx.fill() }
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 16
    escreverFrase(ctx, d, { x: 110, w: W - 220, topo: ly + lh + pf(70, 44, 30), fim: H * pf(0.79, 0.8, 0.8), cor: '#FFFFFF', corFonte: '#FFE1A0', corNome: 'rgba(255,255,255,.8)', max: pf(80, 66, 54), ornamento: OURO_CLARO })
    ctx.restore()
    const hh = pf(76, 66, 58)
    desenharLogoAltura(ctx, await logo('horizontal', 'branco'), 80, Math.min(z.base + 20, H - hh - 34), hh, 'esq')
    return
  }

  if (modelo === 'cartaz') {
    // Cartaz de tipografia: cada linha cresce até ocupar a largura toda.
    const [fundo, forte, outra, fraca, lg] = ([
      ['#F3EAD3', '#1B2A4A', '#A8322B', 'rgba(27,42,74,.7)', 'preto'],
      ['#1B2A4A', '#F6F1E3', '#E6C873', 'rgba(246,241,227,.75)', 'branco'],
      ['#7A1F2B', '#F6E9D0', '#EBC66E', 'rgba(246,233,208,.78)', 'branco']
    ][v] ?? []) as [string, string, string, string, 'preto' | 'branco']
    ctx.fillStyle = fundo; ctx.fillRect(0, 0, W, H)
    const r = sorteio(9)
    for (let i = 0; i < 1400; i++) { ctx.fillStyle = i % 2 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.05)'; ctx.fillRect(r() * W, r() * H, 2 + r() * 4, 2 + r() * 3) }
    const M = 84, larg = W - 2 * M
    const texto = aspas('reflexao', d.texto || 'Escreva aqui a frase ou reflexão.').toLocaleUpperCase('pt-BR')
    const fonte = linhasDaFonte(ctx, d.fonte, larg - 250, 28)
    const topo = z.topo + pf(70, 60, 56), fim = z.base - pf(170, 150, 130)
    const f = (t: number) => `700 ${t}px ${SERIFA}`
    ctx.font = f(100)
    const palavras = texto.split(/\s+/).filter(Boolean)
    let melhor: { linhas: string[]; tams: number[]; alt: number } | null = null
    for (let alvo = 6; alvo <= 34; alvo++) {
      const linhas: string[] = []
      let l = ''
      for (const p of palavras) { const t = l ? `${l} ${p}` : p; if (t.length > alvo && l) { linhas.push(l); l = p } else l = t }
      if (l) linhas.push(l)
      const tams = linhas.map((t) => Math.min(pf(250, 220, 180), (larg / ctx.measureText(t).width) * 100))
      const alt = tams.reduce((a, t) => a + t * 0.9, 0) + (linhas.length - 1) * 8
      if (alt <= fim - topo && (!melhor || alt > melhor.alt)) melhor = { linhas, tams, alt }
    }
    if (!melhor) { const a = ajustar(ctx, texto, larg, fim - topo, f, 60, 26, 1); melhor = { linhas: a.linhas, tams: a.linhas.map(() => a.tam), alt: a.alturaTotal } }
    ctx.fillStyle = forte; 
    const fio = d.parte && d.parte.n > 1 ? larg - 130 : larg // deixa lugar para o selo "1/2"
    ctx.fillRect(M, z.topo, fio, 10); ctx.fillRect(M, z.topo + 18, fio, 3)
    let y = topo + (fim - topo - melhor.alt) / 2
    const maior = melhor.tams.indexOf(Math.max(...melhor.tams))
    melhor.linhas.forEach((l, i) => {
      const t = melhor!.tams[i]
      ctx.font = f(t); ctx.textAlign = 'left'; ctx.fillStyle = i === maior || (i % 3 === 2 && melhor!.linhas.length > 4) ? outra : forte
      ctx.fillText(l, M, y + t * 0.76)
      y += t * 0.9 + 8
    })
    const yb = z.base - pf(110, 96, 84)
    ctx.fillStyle = forte; ctx.fillRect(M, yb, larg, 3); ctx.fillRect(M, yb + 11, larg, 10)
    let yf = yb + 62
    for (const l of fonte) { ctx.font = `600 28px ${SANS}`; ctx.fillStyle = outra; ctx.textAlign = 'left'; ctx.fillText(l, M, yf); yf += 36 }
    if (d.nome) texto1(ctx, d.tipo === 'trecho' ? `Destacado por ${d.nome}` : d.nome, M, yf, `400 26px ${SANS}`, fraca, 'left', larg - 250)
    desenharLogoAltura(ctx, await logo('horizontal', lg), W - M, yb + 40, 66, 'dir')
    return
  }

  if (modelo === 'carta') {
    // Carta sobre a mesa, com carimbo do correio e lacre de cera.
    const madeira = v === 0
    ctx.fillStyle = madeira ? '#4A3222' : v === 1 ? '#1B2A4A' : '#E4D8BD'; ctx.fillRect(0, 0, W, H)
    const r = sorteio(33)
    if (madeira) {
      const n = 6, lt = W / n
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,190,120'},${0.05 + r() * 0.06})`; ctx.fillRect(i * lt, 0, lt, H)
        ctx.strokeStyle = 'rgba(0,0,0,.16)'; ctx.lineWidth = 2
        for (let k = 0; k < 7; k++) { const bx = i * lt + r() * lt; ctx.beginPath(); ctx.moveTo(bx, 0); ctx.bezierCurveTo(bx + 22, H * 0.3, bx - 22, H * 0.6, bx + 8, H); ctx.stroke() }
        ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(i * lt - 2, 0, 4, H)
      }
    }
    luz(ctx, W * 0.3, H * 0.2, H * 0.7, 'rgba(255,225,170,0.22)')
    const cw = W - 170, topo = pf(210, 90, 60), base = H - pf(230, 110, 76)
    // envelope atrás
    ctx.save(); ctx.translate(W / 2, base - 190); ctx.rotate(-0.07)
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18
    ctx.fillStyle = '#D9C49A'; ctx.fillRect(-W * 0.46, -230, W * 0.92, 470); ctx.shadowColor = 'transparent'
    for (let i = 0; i < 24; i++) { ctx.fillStyle = i % 2 ? '#A8322B' : '#1F3A70'; ctx.beginPath(); const ex = -W * 0.46 + i * W * 0.0384; ctx.moveTo(ex, 222); ctx.lineTo(ex + 28, 222); ctx.lineTo(ex + 20, 240); ctx.lineTo(ex - 8, 240); ctx.fill() }
    ctx.restore()
    // folha
    ctx.save(); ctx.translate(W / 2, (topo + base) / 2); ctx.rotate(0.016)
    const ch = base - topo
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20
    ctx.fillStyle = '#FBF5E4'; ctx.fillRect(-cw / 2, -ch / 2, cw, ch); ctx.shadowColor = 'transparent'
    for (const k of [-1 / 6, 1 / 6]) { const g = ctx.createLinearGradient(0, ch * k - 26, 0, ch * k + 26); g.addColorStop(0, 'rgba(120,90,40,0)'); g.addColorStop(0.5, 'rgba(120,90,40,.13)'); g.addColorStop(0.52, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(-cw / 2, ch * k - 26, cw, 52) }
    // carimbo
    const sx = cw / 2 - 170, sy = -ch / 2 + 140
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(-0.2); ctx.globalAlpha = 0.6; ctx.strokeStyle = '#1F3A70'; ctx.fillStyle = '#1F3A70'
    ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 84, 0, 7); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 56, 0, 7); ctx.stroke()
    const volta = 'CLUBE DO LIVRO · BEREANOS · '
    ctx.font = `700 19px ${SANS}`; ctx.textAlign = 'center'
    for (let i = 0; i < volta.length; i++) { ctx.save(); ctx.rotate((i / volta.length) * Math.PI * 2); ctx.fillText(volta[i], 0, -64); ctx.restore() }
    const hoje = new Date()
    ctx.font = `700 25px ${SANS}`; ctx.fillText(hoje.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace(/ de |\./g, ' ').trim().toUpperCase(), 0, 0); ctx.fillText(String(hoje.getFullYear()), 0, 28)
    ctx.lineWidth = 4; for (let k = 0; k < 4; k++) { ctx.beginPath(); for (let q = 0; q <= 20; q++) ctx.lineTo(-96 - q * 9, -36 + k * 22 + Math.sin(q / 2) * 6); ctx.stroke() }
    ctx.restore()
    const saud = d.tipo === 'pergunta' ? 'Uma pergunta,' : d.tipo === 'aplicacao' ? 'Para viver,' : d.tipo === 'trecho' ? 'Para guardar,' : 'Caro leitor,'
    ctx.font = `italic 500 ${pf(50, 44, 38)}px ${SERIFA}`; ctx.fillStyle = '#6B4A22'; ctx.textAlign = 'left'; ctx.fillText(saud, -cw / 2 + 84, -ch / 2 + pf(180, 150, 128))
    escreverFrase(ctx, d, { x: -cw / 2 + 84, w: cw - 168, topo: -ch / 2 + pf(260, 220, 196), fim: ch / 2 - pf(210, 170, 130), cor: '#2B2320', corFonte: C.douradoEscuro, corNome: 'rgba(43,35,32,.65)', max: pf(82, 60, 46), min: 24, alinhar: 'left' })
    // lacre
    const lr = pf(92, 78, 62), lyy = ch / 2 - lr * 0.55
    ctx.save(); ctx.translate(0, lyy); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8
    const gl = ctx.createRadialGradient(-lr * 0.3, -lr * 0.35, lr * 0.1, 0, 0, lr * 1.15); gl.addColorStop(0, '#C94B44'); gl.addColorStop(0.6, '#97262A'); gl.addColorStop(1, '#6E171C')
    ctx.fillStyle = gl; ctx.beginPath()
    for (let k = 0; k <= 60; k++) { const a = (k / 60) * Math.PI * 2; const rr = lr * (1.02 + Math.sin(a * 5 + 1) * 0.055 + Math.sin(a * 9) * 0.03); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) }
    ctx.fill(); ctx.shadowColor = 'transparent'
    ctx.strokeStyle = 'rgba(70,8,12,.55)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, lr * 0.8, 0, 7); ctx.stroke()
    ctx.strokeStyle = 'rgba(255,190,180,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(1, 3, lr * 0.8, 0, 7); ctx.stroke()
    desenharLogoAltura(ctx, await logo('simbolo', 'branco'), 0, -lr * 0.58, lr * 1.16)
    ctx.restore(); ctx.restore()
    return
  }

  // azulejo: parede de azulejos e um painel central com a frase
  const [tinta, media, clara, fundoA] = [['#1D4B9B', '#5C8CCB', '#BBD3EE', '#FBFBF6'], ['#1B2A4A', '#B8912F', '#E9D59C', '#FBF7EA'], ['#1F6152', '#5FA58F', '#C4E0D2', '#FBFBF4']][v] ?? []
  const cols = 9, t = W / cols, lin = Math.round(H / t), th = H / lin
  for (let i = 0; i < cols; i++) for (let j = 0; j < lin; j++) {
    ctx.save(); ctx.translate(i * t + t / 2, j * th + th / 2); ctx.scale(t / 120, th / 120)
    ctx.beginPath(); ctx.rect(-60, -60, 120, 120); ctx.clip()
    ctx.fillStyle = fundoA; ctx.fillRect(-60, -60, 120, 120)
    for (const [a, b] of [[-60, -60], [60, -60], [-60, 60], [60, 60]]) {
      ctx.fillStyle = tinta; ctx.beginPath(); ctx.arc(a, b, 40, 0, 7); ctx.fill()
      ctx.fillStyle = fundoA; ctx.beginPath(); ctx.arc(a, b, 31, 0, 7); ctx.fill()
      ctx.fillStyle = media; ctx.beginPath(); ctx.arc(a, b, 24, 0, 7); ctx.fill()
      ctx.fillStyle = clara; ctx.beginPath(); ctx.arc(a, b, 11, 0, 7); ctx.fill()
    }
    for (let k = 0; k < 8; k++) {
      ctx.save(); ctx.rotate((k * Math.PI) / 4)
      ctx.fillStyle = k % 2 ? media : tinta
      const cp = k % 2 ? 27 : 46
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(13, -cp * 0.45, 9, -cp * 0.8, 0, -cp); ctx.bezierCurveTo(-9, -cp * 0.8, -13, -cp * 0.45, 0, 0); ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = clara; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill()
    ctx.fillStyle = tinta; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill()
    ctx.strokeStyle = 'rgba(60,60,60,.22)'; ctx.lineWidth = 3; ctx.strokeRect(-60, -60, 120, 120)
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-57, 57); ctx.lineTo(-57, -57); ctx.lineTo(57, -57); ctx.stroke()
    ctx.restore()
  }
  const bx = t, bw = W - 2 * t, by = th * pf(2, 1, 1), bh = H - 2 * by
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 34; ctx.fillStyle = fundoA; ctx.fillRect(bx, by, bw, bh); ctx.restore()
  ctx.strokeStyle = tinta; ctx.lineWidth = 12; ctx.strokeRect(bx + 6, by + 6, bw - 12, bh - 12)
  ctx.strokeStyle = media; ctx.lineWidth = 4; ctx.strokeRect(bx + 26, by + 26, bw - 52, bh - 52)
  for (const [a, b, g] of [[bx + 40, by + 40, 0], [bx + bw - 40, by + 40, 1], [bx + bw - 40, by + bh - 40, 2], [bx + 40, by + bh - 40, 3]]) {
    ctx.save(); ctx.translate(a, b); ctx.rotate((g * Math.PI) / 2)
    ctx.strokeStyle = tinta; ctx.lineWidth = 5; ctx.lineCap = 'round'
    for (const s of [1, -1]) { ctx.save(); if (s < 0) { ctx.rotate(Math.PI / 2); ctx.scale(1, -1) } ctx.beginPath(); ctx.moveTo(6, 6); ctx.bezierCurveTo(70, 0, 118, 22, 104, 56); ctx.bezierCurveTo(94, 76, 66, 64, 76, 46); ctx.stroke(); folha(ctx, 40, 6, 0.55, 34, media); ctx.restore() }
    folha(ctx, 8, 8, Math.PI / 4, 52, tinta)
    ctx.restore()
  }
  const hs = pf(130, 100, 76)
  desenharLogoAltura(ctx, await logo('simbolo', 'preto'), W / 2, by + pf(100, 74, 54), hs)
  rotulo(ctx, ROTULO_TIPO[d.tipo], W / 2, by + pf(100, 74, 54) + hs + 56, `600 30px ${SANS}`, tinta)
  escreverFrase(ctx, d, { x: bx + 92, w: bw - 184, topo: by + pf(100, 74, 54) + hs + 90, fim: by + bh - pf(120, 90, 70), cor: tinta, corFonte: tinta, corNome: 'rgba(34,34,34,.65)', max: pf(74, 60, 46), min: 24, ornamento: formato === 'quadrado' ? null : media })
}

// ======================================================================
// Minha leitura
// ======================================================================
export async function desenharLeituraIlustrada(ctx: Ctx, modelo: IlustradoLeitura, formato: Formato, d: DadosLeitura) {
  const { w: W, h: H } = FORMATOS[formato]
  const z = zonas(formato, H)
  const v = d.versao ?? 0
  const pct = Math.max(0, Math.min(100, Math.round(d.pct)))
  const pf = (s: number, p: number, q: number) => (formato === 'story' ? s : formato === 'post' ? p : q)
  const faltam = Math.max(0, d.total - Math.round(d.paginas))
  const fim = pct >= 100

  if (modelo === 'livro3d') {
    // O livro em pé sob um foco de luz; o dourado no corte são as páginas lidas.
    const P = v === 2 && palLivro ? palLivro : v === 1 ? PAL.bege : PAL.marinho
    ctx.fillStyle = P.fundo; ctx.fillRect(0, 0, W, H)
    const hC = pf(760, 540, 420), wC = hC * 0.6
    const yB = z.topo + pf(120, 84, 60) + hC // base do livro
    const esc = P.escuro
    luz(ctx, W / 2, yB - hC * 0.6, H * 0.6, esc ? 'rgba(255,236,190,0.3)' : 'rgba(255,255,255,0.95)')
    const chao = ctx.createLinearGradient(0, yB - 70, 0, H)
    chao.addColorStop(0, esc ? 'rgba(0,0,0,.36)' : 'rgba(120,95,50,.2)'); chao.addColorStop(1, esc ? 'rgba(0,0,0,.05)' : 'rgba(120,95,50,0)')
    ctx.fillStyle = chao; ctx.fillRect(0, yB - 70, W, H - yB + 70)
    ctx.save(); ctx.translate(W / 2 + 14, yB + 4); ctx.scale(1, 0.13); luz(ctx, 0, 0, wC * 1.05, 'rgba(0,0,0,0.75)'); ctx.restore()
    const img = capaPronta(d)
    const wF = wC * 0.17
    const x0 = W / 2 - (wC + wF) / 2
    // capa em perspectiva: faixas verticais que crescem até a borda da frente
    const plano = document.createElement('canvas'); plano.width = 480; plano.height = 800
    const pc = plano.getContext('2d')!; pc.imageSmoothingQuality = 'high'; cobrirFonte(pc, img, 0, 0, 480, 800)
    const livro = (espelho: boolean) => {
      const faixas = 240
      const alt = (t: number) => hC * (0.9 + 0.1 * t)
      const des = (t: number) => (hC - alt(t)) * 0.38
      for (let i = 0; i < faixas; i++) {
        const t = i / faixas, a = alt(t), yy = yB - des(t) - a
        ctx.drawImage(plano, t * 480, 0, 480 / faixas + 0.5, 800, x0 + t * wC, yy, wC / faixas + 1, a)
      }
      const poli = (t1: number, t2: number, cor: string | CanvasGradient) => { // corte das folhas
        const f = (t: number) => hC * (1 - 0.055 * t), q = (t: number) => (hC - f(t)) * 0.4
        ctx.fillStyle = cor; ctx.beginPath()
        ctx.moveTo(x0 + wC + t1 * wF, yB - q(t1) - 9); ctx.lineTo(x0 + wC + t2 * wF, yB - q(t2) - 9)
        ctx.lineTo(x0 + wC + t2 * wF, yB - q(t2) - f(t2) + 9); ctx.lineTo(x0 + wC + t1 * wF, yB - q(t1) - f(t1) + 9); ctx.fill()
      }
      poli(0, 1, '#F1E8D2')
      if (pct > 0) poli(0, pct / 100, '#D9B85C')
      for (let k = 1; k < 26; k++) poli(k / 26, k / 26 + 0.008, 'rgba(90,70,30,.28)')
      poli(0.965, 1, '#2A2A30')
      if (espelho) return
      const g = ctx.createLinearGradient(x0, 0, x0 + wC, 0)
      g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(0.035, 'rgba(255,255,255,.2)'); g.addColorStop(0.07, 'rgba(0,0,0,.24)'); g.addColorStop(0.13, 'rgba(0,0,0,.02)'); g.addColorStop(0.75, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, yB - des(0)); ctx.lineTo(x0 + wC, yB); ctx.lineTo(x0 + wC, yB - hC); ctx.lineTo(x0, yB - des(0) - alt(0)); ctx.fill()
    }
    ctx.save(); ctx.globalAlpha = 0.17; ctx.translate(0, yB * 2 + 2); ctx.scale(1, -1)
    ctx.beginPath(); ctx.rect(0, yB - hC * 0.2, W, hC * 0.2); ctx.clip(); livro(true); ctx.restore()
    livro(false)
    rotulo(ctx, fim ? 'Livro concluído' : 'Estou lendo', W / 2, z.topo + pf(40, 26, 14), `600 34px ${SANS}`, esc ? OURO : P.rotulo)
    let y = yB + pf(130, 84, 54)
    y = tituloEAutor(ctx, d, W / 2, y, W - 200, pf(170, 116, 62), pf(72, 56, 46), P.titulo, P.suave)
    y += pf(62, 48, 38)
    barra(ctx, 230, y, W - 460, 12, pct, P.trilho, OURO)
    texto1(ctx, `${pct}%  ·  ${paginaDe(d)}`, W / 2, y + 58, `600 32px ${SANS}`, P.titulo)
    if (d.nome && formato !== 'quadrado') texto1(ctx, d.nome, W / 2, y + 102, `400 28px ${SANS}`, P.suave)
    const txt = await logo('texto', P.logo)
    const lt = pf(250, 220, 190)
    desenharLogo(ctx, txt, W / 2, Math.min(z.base + 10, H - 44 - lt * (txt.height / txt.width)), lt)
    return
  }

  if (modelo === 'trilha') {
    // A leitura como subida de um monte: o caminho dourado é o que já foi lido.
    const noite = v === 1
    degrade(ctx, W, H, noite ? [[0, '#0A1128'], [0.5, '#1E3160'], [0.8, '#4A5A92']] : v === 2 ? [[0, '#F6F1E3'], [0.6, '#EBDDBB'], [1, '#D8C190']] : [[0, '#2B4A7E'], [0.35, '#8C7FA6'], [0.6, '#F0A978'], [0.8, '#FBD9A0']])
    const claro = v === 2
    if (noite) estrelas(ctx, W, H, H * 0.55, 4)
    const xc = W * 0.56, yc = H * pf(0.4, 0.42, 0.44), yb = H * pf(0.82, 0.82, 0.83)
    luz(ctx, xc, yc + 10, W * 0.62, noite ? 'rgba(190,210,255,0.4)' : 'rgba(255,240,190,0.9)')
    ctx.fillStyle = noite ? '#E9EEFF' : claro ? '#E6C873' : '#FFF3D0'; ctx.beginPath(); ctx.arc(xc, yc - 6, pf(120, 96, 78), 0, 7); ctx.fill()
    const serra = (base: number, amp: number, cor: string, s: number) => {
      const r = sorteio(s); ctx.fillStyle = cor; ctx.beginPath(); ctx.moveTo(-20, H); let alto = false
      for (let px = -20; px <= W + 90; px += 90) { alto = !alto; ctx.lineTo(px, base - (alto ? amp * (0.6 + r() * 0.6) : amp * r() * 0.3)) }
      ctx.lineTo(W + 90, H); ctx.fill()
    }
    serra(H * pf(0.63, 0.64, 0.66), H * 0.12, noite ? '#33457A' : claro ? '#D9C594' : '#A98AA3', 3)
    serra(H * pf(0.71, 0.72, 0.74), H * 0.1, noite ? '#26376A' : claro ? '#C7AF78' : '#7C6A93', 8)
    // o monte
    ctx.fillStyle = noite ? '#142143' : claro ? '#8F7A4B' : '#2F3F66'
    ctx.beginPath(); ctx.moveTo(-40, H); ctx.lineTo(-40, yb + 30); ctx.lineTo(W * 0.2, H * pf(0.63, 0.64, 0.66)); ctx.lineTo(W * 0.31, H * pf(0.6, 0.61, 0.63)); ctx.lineTo(xc, yc); ctx.lineTo(W * 0.74, H * pf(0.57, 0.58, 0.6)); ctx.lineTo(W * 0.86, H * pf(0.64, 0.65, 0.67)); ctx.lineTo(W + 40, yb); ctx.lineTo(W + 40, H); ctx.fill()
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.moveTo(xc, yc); ctx.lineTo(W * 0.74, H * pf(0.57, 0.58, 0.6)); ctx.lineTo(W + 40, yb); ctx.lineTo(W + 40, H); ctx.lineTo(W * 0.62, H); ctx.lineTo(W * 0.5, H * 0.7); ctx.lineTo(xc + 26, H * 0.56); ctx.fill()
    const alt = yb - yc
    ctx.fillStyle = noite ? '#C9D6F5' : '#FFF9EC'; ctx.beginPath(); ctx.moveTo(xc, yc)
    for (const [a, b] of [[0.075, 0.14], [0.045, 0.12], [0.03, 0.185], [0, 0.13], [-0.035, 0.2], [-0.055, 0.13], [-0.085, 0.16]]) ctx.lineTo(xc + a * W, yc + b * alt)
    ctx.fill()
    // caminho em zigue-zague, mais largo embaixo
    const N = 240
    const cam = (t: number) => {
      const larg = (1 - t) ** 1.15 * W * 0.3 + 6
      return [xc - (1 - t) * W * 0.05 + Math.sin(t * Math.PI * 5.5 + 0.4) * larg, yb + 40 - t * (alt + 40)] as const
    }
    const traco = (ate: number, cor: string, k: number) => { ctx.strokeStyle = cor; ctx.lineCap = 'round'; for (let i = 0; i < N * ate; i++) { const [a, b] = cam(i / N), [e, f] = cam(Math.min(1, (i + 1) / N)); ctx.lineWidth = (24 - 17 * (i / N)) * k; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(e, f); ctx.stroke() } }
    traco(1, 'rgba(0,0,0,.28)', 1.35); traco(1, noite ? '#6F82B5' : claro ? '#D9C594' : '#A9B0C9', 1)
    if (pct > 0) { traco(pct / 100, '#8A6D2B', 1.25); traco(pct / 100, OURO_CLARO, 0.95) }
    for (const m of [25, 50, 75]) { const [a, b] = cam(m / 100); ctx.fillStyle = pct >= m ? OURO_CLARO : '#FFFFFF'; ctx.strokeStyle = C.marinho; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(a, b, 15 - m / 14, 0, 7); ctx.fill(); ctx.stroke() }
    // bandeira
    ctx.strokeStyle = noite ? C.bege : C.marinho; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(xc, yc + 6); ctx.lineTo(xc, yc - 92); ctx.stroke()
    ctx.fillStyle = fim ? OURO_CLARO : '#A8322B'; ctx.beginPath(); ctx.moveTo(xc, yc - 92); ctx.lineTo(xc + 76, yc - 70); ctx.lineTo(xc, yc - 46); ctx.fill()
    // onde a pessoa está
    const [ax, ay] = cam(pct / 100)
    const rp = pf(64, 56, 48), acima = fim ? 20 : 0
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8; ctx.fillStyle = C.bege
    const px = Math.max(rp + 40, Math.min(W - rp - 40, fim ? ax - rp * 2 : ax)), py = ay - rp * 1.75 - acima
    ctx.beginPath(); ctx.moveTo(fim ? ax - 14 : ax, ay - 6); ctx.lineTo(px - rp * 0.55, py + rp * 0.75); ctx.lineTo(px + rp * 0.55, py + rp * 0.75); ctx.fill()
    ctx.beginPath(); ctx.arc(px, py, rp, 0, 7); ctx.fill(); ctx.restore()
    ctx.strokeStyle = C.dourado; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(px, py, rp - 8, 0, 7); ctx.stroke()
    ctx.font = `700 ${Math.round(rp * 0.62)}px ${SANS}`; ctx.fillStyle = C.marinho; ctx.textAlign = 'center'; ctx.fillText(`${pct}%`, px, py + rp * 0.22)
    // textos
    const corT = claro ? C.marinho : '#FFFFFF'
    ctx.save(); if (!claro) { ctx.shadowColor = 'rgba(10,16,40,.55)'; ctx.shadowBlur = 18 }
    rotulo(ctx, fim ? 'Cheguei ao topo' : 'Subindo página a página', W / 2, z.topo + pf(20, 14, 6), `600 32px ${SANS}`, claro ? C.douradoEscuro : '#FFE6AE')
    tituloEAutor(ctx, d, W / 2, z.topo + pf(56, 44, 30), W - 200, pf(180, 120, 74), pf(76, 60, 48), corT, claro ? 'rgba(34,34,34,.7)' : 'rgba(255,255,255,.88)')
    ctx.restore()
    const g = ctx.createLinearGradient(0, H * 0.8, 0, H); g.addColorStop(0, 'rgba(8,13,30,0)'); g.addColorStop(0.5, 'rgba(8,13,30,.72)'); g.addColorStop(1, 'rgba(8,13,30,.92)')
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.8, W, H * 0.2)
    const ybase = Math.min(z.base + 74, H - 56)
    texto1(ctx, fim ? `${d.total} páginas lidas` : `${paginaDe(d).replace('p', 'P')}`, 80, ybase - 36, `600 38px ${SERIFA}`, C.bege, 'left', W - 420)
    texto1(ctx, d.nome ? (fim ? d.nome : `${d.nome} · faltam ${faltam}`) : fim ? 'Leitura concluída' : `Faltam ${faltam} páginas`, 80, ybase + 8, `400 28px ${SANS}`, 'rgba(246,241,227,.82)', 'left', W - 420)
    desenharLogoAltura(ctx, await logo('horizontal', 'branco'), W - 80, ybase - 70, 78, 'dir')
    return
  }

  if (modelo === 'vela') {
    // A vela queima conforme a leitura avança: o que resta dela são as páginas que faltam.
    const P = v === 1 ? PAL.marinho : v === 2 && palLivro ? palLivro : PAL.preto
    ctx.fillStyle = P.fundo; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H)
    const yM = z.topo + pf(1010, 700, 560) // tampo da mesa
    const hCheia = pf(640, 440, 350), hV = Math.max(46, hCheia * (1 - pct / 100)), xv = W * 0.27, wv = pf(118, 98, 82)
    const topoV = yM - 34 - hV, yCh = topoV - pf(74, 62, 54)
    luz(ctx, xv, yCh, H * 0.62, 'rgba(255,178,80,0.5)'); luz(ctx, xv, yCh, H * 0.24, 'rgba(255,225,160,0.55)')
    const mg = ctx.createLinearGradient(0, yM, 0, H); mg.addColorStop(0, '#5A3A22'); mg.addColorStop(0.12, '#3A2415'); mg.addColorStop(1, '#140C07')
    ctx.fillStyle = mg; ctx.fillRect(0, yM, W, H - yM); ctx.fillStyle = 'rgba(255,205,130,.55)'; ctx.fillRect(0, yM, W, 3)
    luz(ctx, xv, yM + 10, W * 0.5, 'rgba(255,190,100,0.2)')
    // livro apoiado
    const hL = pf(590, 420, 330)
    const capaL = capaPronta(d)
    ctx.save(); ctx.translate(W * 0.68, yM + 4); ctx.rotate(0.05)
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.ellipse(16, 4, hL * 0.4, 22, 0, 0, 7); ctx.fill()
    ctx.fillStyle = '#E9DDBF'; ctx.fillRect(-hL * 0.33 + 14, -hL + 8, hL * 0.66 + 8, hL - 10)
    ctx.save(); retArredondado(ctx, -hL * 0.33, -hL, hL * 0.66, hL, 8); ctx.clip(); cobrirFonte(ctx, capaL, -hL * 0.33, -hL, hL * 0.66, hL)
    const lc = ctx.createLinearGradient(-hL * 0.33, 0, hL * 0.33, 0); lc.addColorStop(0, 'rgba(255,190,100,.28)'); lc.addColorStop(0.5, 'rgba(0,0,0,.12)'); lc.addColorStop(1, 'rgba(0,0,0,.55)')
    ctx.fillStyle = lc; ctx.fillRect(-hL * 0.33, -hL, hL * 0.66, hL); ctx.restore(); ctx.restore()
    // castiçal
    ctx.fillStyle = '#8A6D2B'; ctx.beginPath(); ctx.ellipse(xv, yM + 2, wv * 1.25, 24, 0, 0, 7); ctx.fill()
    const cg = ctx.createLinearGradient(xv - wv, 0, xv + wv, 0); cg.addColorStop(0, '#6B5220'); cg.addColorStop(0.45, OURO_CLARO); cg.addColorStop(1, '#6B5220')
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(xv, yM - 8, wv * 1.22, 22, 0, 0, 7); ctx.fill(); ctx.fillRect(xv - wv * 0.66, yM - 48, wv * 1.32, 34)
    ctx.beginPath(); ctx.ellipse(xv, yM - 48, wv * 0.66, 13, 0, 0, 7); ctx.fill()
    // altura original, só de leve
    if (pct > 4) { ctx.save(); ctx.strokeStyle = 'rgba(255,225,170,.32)'; ctx.lineWidth = 3; ctx.setLineDash([10, 12]); retArredondado(ctx, xv - wv / 2, yM - 48 - hCheia, wv, hCheia - 4, 16); ctx.stroke(); ctx.restore() }
    const vg = ctx.createLinearGradient(xv - wv / 2, 0, xv + wv / 2, 0); vg.addColorStop(0, '#D8C49A'); vg.addColorStop(0.4, '#FFF8E6'); vg.addColorStop(1, '#C6AE7E')
    ctx.fillStyle = vg; ctx.fillRect(xv - wv / 2, topoV, wv, yM - 46 - topoV)
    const bg = ctx.createLinearGradient(0, topoV, 0, topoV + 120); bg.addColorStop(0, 'rgba(255,190,90,.75)'); bg.addColorStop(1, 'rgba(255,190,90,0)')
    ctx.fillStyle = bg; ctx.fillRect(xv - wv / 2, topoV, wv, Math.min(120, yM - 46 - topoV))
    ctx.fillStyle = '#FFF3D2'; ctx.beginPath(); ctx.ellipse(xv, topoV, wv / 2, 13, 0, 0, 7); ctx.fill()
    ctx.fillStyle = '#FFF6E0'; for (const [a, c] of [[-0.42, 0.42], [-0.1, 0.24], [0.34, 0.55]]) { const cc = Math.min(hV * 0.8, c * 170); retArredondado(ctx, xv + a * wv - 9, topoV, 18, cc, 9); ctx.fill() }
    ctx.strokeStyle = '#2A1A10'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(xv, topoV); ctx.lineTo(xv + 2, topoV - 28); ctx.stroke()
    const chama = (k: number, cor: string) => { const a = pf(118, 98, 86) * k, b = topoV - 18; ctx.fillStyle = cor; ctx.beginPath(); ctx.moveTo(xv + 4, b - a); ctx.bezierCurveTo(xv + a * 0.36, b - a * 0.5, xv + a * 0.3, b, xv, b); ctx.bezierCurveTo(xv - a * 0.3, b, xv - a * 0.32, b - a * 0.45, xv + 4, b - a); ctx.fill() }
    chama(1, 'rgba(255,150,50,.92)'); chama(0.74, '#FFC65C'); chama(0.44, '#FFF6D8')
    // textos
    rotulo(ctx, fim ? 'Da primeira à última página' : 'Lendo à luz da vela', W / 2, z.topo + pf(30, 20, 8), `600 32px ${SANS}`, OURO_CLARO)
    let y = tituloEAutor(ctx, d, W / 2, yM + pf(66, 50, 34), W - 200, pf(150, 110, 58), pf(66, 54, 44), C.bege, 'rgba(246,241,227,.75)')
    y += pf(66, 54, 44)
    texto1(ctx, fim ? `${d.total} páginas lidas` : `${pct}% lido  ·  faltam ${faltam} páginas`, W / 2, y, `600 34px ${SANS}`, OURO_CLARO, 'center', W - 160)
    if (d.nome && formato !== 'quadrado') texto1(ctx, d.nome, W / 2, y + 46, `400 28px ${SANS}`, 'rgba(246,241,227,.7)')
    const txt = await logo('texto', 'branco'); const lt = pf(240, 210, 180)
    desenharLogo(ctx, txt, W / 2, Math.min(z.base + 20, H - 40 - lt * (txt.height / txt.width)), lt)
    return
  }

  if (modelo === 'passaporte') {
    // Página de passaporte: a capa é a foto e cada quarto do livro ganha um carimbo.
    const capaCor = v === 1 ? '#6E1F2B' : v === 2 ? '#1F4A40' : '#1B2A4A'
    ctx.fillStyle = capaCor; ctx.fillRect(0, 0, W, H); luz(ctx, W * 0.3, H * 0.15, H * 0.8, 'rgba(255,255,255,0.13)')
    const x = 60, w = W - 120, y0 = pf(190, 60, 44), h = H - y0 - pf(200, 60, 44)
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14; retArredondado(ctx, x, y0, w, h, 30); ctx.fillStyle = '#F8F1DD'; ctx.fill(); ctx.restore()
    ctx.save(); retArredondado(ctx, x, y0, w, h, 30); ctx.clip()
    for (let k = 0; k < 46; k++) { ctx.strokeStyle = k % 2 ? 'rgba(184,145,47,.17)' : 'rgba(47,111,181,.13)'; ctx.lineWidth = 1.6; ctx.beginPath(); for (let px = x; px <= x + w; px += 12) ctx.lineTo(px, y0 + (k / 45) * h + Math.sin(px / 62 + k * 0.42) * 26 + Math.sin(px / 23 + k) * 6); ctx.stroke() }
    ctx.fillStyle = capaCor; ctx.fillRect(x, y0, w, pf(130, 108, 88)); ctx.restore()
    const hTopo = pf(130, 108, 88)
    ctx.font = `600 ${pf(44, 38, 33)}px ${SERIFA}`; ctx.fillStyle = OURO_CLARO; ctx.textAlign = 'left'; ctx.fillText('Passaporte de leitura', x + 50, y0 + hTopo * 0.63)
    desenharLogoAltura(ctx, await logo('simbolo', 'branco'), x + w - 46, y0 + hTopo * 0.14, hTopo * 0.72, 'dir')
    // dados
    const yD = y0 + hTopo + pf(56, 40, 28), hF = pf(420, 390, 280), wF = hF * 0.667
    ctx.save(); ctx.fillStyle = '#FFFFFF'; ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 12; ctx.fillRect(x + 44, yD - 8, wF + 16, hF + 16); ctx.restore()
    ctx.save(); ctx.beginPath(); ctx.rect(x + 52, yD, wF, hF); ctx.clip(); cobrirFonte(ctx, capaPronta(d), x + 52, yD, wF, hF); ctx.restore()
    const xc = x + wF + 100, lc = x + w - 44 - xc
    let y = yD + 14
    const campo = (r: string, val: string, linhas = 1) => {
      ctx.font = `600 22px ${SANS}`; ctx.fillStyle = 'rgba(60,50,30,.66)'; ctx.textAlign = 'left'; ctx.fillText(r, xc, y + 8)
      const a = ajustar(ctx, val, lc, linhas * pf(44, 38, 33) * 1.12 + 2, (t) => `600 ${t}px ${SERIFA}`, pf(44, 38, 33), 24, 1.1)
      ctx.font = `600 ${a.tam}px ${SERIFA}`; ctx.fillStyle = C.marinho; escrever(ctx, a.linhas, xc, y + 14, a.alturaLinha, a.tam, 'left')
      y += a.alturaTotal + pf(56, 42, 30)
    }
    campo('Leitor', d.nome ?? 'Clube do Livro Bereanos')
    if (d.titulo) campo('Destino', d.titulo, pf(3, 2, 2))
    if (d.autor && formato !== 'quadrado') campo('Autor', d.autor)
    campo('Página', `${Math.round(d.paginas)} de ${d.total}`)
    // carimbos
    const yR = Math.max(yD + hF, y - pf(56, 42, 30)) + pf(50, 34, 24), hMrz = pf(130, 108, 88), hS = y0 + h - hMrz - yR - 10
    const tintas = ['#1F4B8F', '#A8322B', '#2E7565', '#8A5A1E']
    const nomes = ['Primeiro quarto', 'Metade', 'Reta final', 'Última página']
    const duasLinhas = formato === 'story'
    ;[25, 50, 75, 100].forEach((m, k) => {
      const col = duasLinhas ? k % 2 : k, lin = duasLinhas ? Math.floor(k / 2) : 0
      const cw = w / (duasLinhas ? 2 : 4), chh = hS / (duasLinhas ? 2 : 1)
      const R = Math.min(cw, chh) * 0.43
      ctx.save(); ctx.translate(x + cw * (col + 0.5), yR + chh * (lin + 0.5)); ctx.rotate([-0.2, 0.13, 0.16, -0.12][k])
      const ok = pct >= m
      ctx.globalAlpha = ok ? 0.82 : 0.28; ctx.strokeStyle = ctx.fillStyle = ok ? tintas[k] : '#7A6A48'
      if (!ok) ctx.setLineDash([9, 9])
      ctx.lineWidth = R * 0.055; ctx.beginPath()
      if (k % 2) { ctx.save(); retArredondado(ctx, -R, -R * 0.72, R * 2, R * 1.44, R * 0.16); ctx.stroke(); if (ok) { ctx.lineWidth = R * 0.022; retArredondado(ctx, -R * 0.89, -R * 0.61, R * 1.78, R * 1.22, R * 0.1); ctx.stroke() } ctx.restore() }
      else { ctx.arc(0, 0, R, 0, 7); ctx.stroke(); if (ok) { ctx.lineWidth = R * 0.022; ctx.beginPath(); ctx.arc(0, 0, R * 0.87, 0, 7); ctx.stroke() } }
      ctx.textAlign = 'center'
      ctx.font = `700 ${Math.round(R * 0.5)}px ${SERIFA}`; ctx.fillText(`${m}%`, 0, R * 0.08)
      let tn = R * 0.22; ctx.font = `700 ${tn}px ${SANS}`; while (ctx.measureText(nomes[k]).width > R * 1.5) { tn -= 1; ctx.font = `700 ${tn}px ${SANS}` }
      ctx.fillText(nomes[k], 0, R * 0.38)
      ctx.font = `600 ${Math.round(R * 0.16)}px ${SANS}`; ctx.fillText(`p. ${Math.round((d.total * m) / 100)}`, 0, -R * 0.42)
      ctx.restore()
    })
    // faixa de leitura óptica
    const mrz = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '<')
    const l1 = `P<BEREANOS<<${mrz(d.nome ?? 'LEITOR')}`.padEnd(36, '<').slice(0, 36)
    const l2 = `${mrz(d.titulo || 'LIVRO DO CICLO')}<<P${Math.round(d.paginas)}`.padEnd(36, '<').slice(0, 36)
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(x + 10, y0 + h - hMrz, w - 20, hMrz - 16)
    let tm = 40; ctx.font = `600 ${tm}px "Courier New", monospace`; while (ctx.measureText(l1).width > w - 90) { tm -= 1; ctx.font = `600 ${tm}px "Courier New", monospace` }
    ctx.fillStyle = '#2A2622'; ctx.textAlign = 'center'; ctx.fillText(l1, W / 2, y0 + h - hMrz + hMrz * 0.36); ctx.fillText(l2, W / 2, y0 + h - hMrz + hMrz * 0.7)
    return
  }

  if (modelo === 'cinema') {
    // Cartaz de filme: a capa toma a tela, com título grande e ficha técnica.
    const temCapa = d.mostrarCapa !== false && d.capa
    ctx.fillStyle = '#0B0D14'; ctx.fillRect(0, 0, W, H)
    if (temCapa) fundoDesfocado(ctx, d.capa!, v === 1 ? 'sepia' : 'original', 0, 0, W, H)
    else luz(ctx, W / 2, H * 0.3, H * 0.7, 'rgba(60,90,160,0.75)')
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(8,9,14,.62)'); g.addColorStop(0.35, 'rgba(8,9,14,.3)'); g.addColorStop(0.62, 'rgba(8,9,14,.84)'); g.addColorStop(1, 'rgba(8,9,14,.98)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    if (v === 1) { ctx.fillStyle = 'rgba(184,120,30,.13)'; ctx.fillRect(0, 0, W, H) }
    // feixe do projetor
    ctx.save(); ctx.globalCompositeOperation = 'screen'
    const fx = ctx.createLinearGradient(W, 0, W * 0.2, H * 0.6); fx.addColorStop(0, 'rgba(255,240,205,.17)'); fx.addColorStop(1, 'rgba(255,240,205,0)')
    ctx.fillStyle = fx; ctx.beginPath(); ctx.moveTo(W + 20, -30); ctx.lineTo(W * 0.02, H * 0.5); ctx.lineTo(W * 0.72, H * 0.66); ctx.fill(); ctx.restore()
    rotulo(ctx, fim ? 'Sessão encerrada' : 'Em cartaz', W / 2, z.topo + pf(10, 10, 4), `600 32px ${SANS}`, OURO_CLARO)
    const hC = pf(690, 460, 340), yC = z.topo + pf(54, 46, 32)
    if (temCapa) desenharCapa(ctx, d.capa!, W / 2, yC, hC, true)
    else { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 50; ctx.drawImage(capaPronta(d), W / 2 - hC / 3, yC, hC * 0.667, hC); ctx.restore() }
    let y = yC + hC + pf(64, 46, 30)
    const tit = d.titulo || 'O livro do ciclo'
    // o subtítulo desce de tamanho, como em cartaz
    const [principal, ...resto] = tit.split(/\s*:\s+/)
    const sub = resto.join(': ')
    const f = (t: number) => `700 ${t}px ${SERIFA}`
    const a = ajustar(ctx, principal.toLocaleUpperCase('pt-BR'), W - 130, pf(250, 160, 96), f, pf(132, 104, 76), 36, 0.98)
    ctx.font = f(a.tam); ctx.fillStyle = '#FFFFFF'; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 24
    escrever(ctx, a.linhas, W / 2, y, a.alturaLinha, a.tam); ctx.restore(); y += a.alturaTotal
    if (sub && formato !== 'quadrado') { const s = ajustar(ctx, sub, W - 240, pf(90, 50, 40), (t) => `italic 400 ${t}px ${SERIFA}`, pf(42, 36, 32), 26, 1.15); ctx.font = `italic 400 ${s.tam}px ${SERIFA}`; ctx.fillStyle = OURO_CLARO; escrever(ctx, s.linhas, W / 2, y + 8, s.alturaLinha, s.tam); y += s.alturaTotal + 12 }
    y += pf(40, 30, 22)
    ctx.fillStyle = 'rgba(230,200,115,.7)'; ctx.fillRect(W / 2 - 60, y, 120, 3)
    // ficha técnica
    const ficha = [d.nome ? `uma leitura de ${d.nome}` : '', d.autor ? `escrito por ${d.autor}` : ''].filter(Boolean)
    y += pf(30, 22, 14)
    for (const l of ficha) { y += pf(42, 38, 34); texto1(ctx, l, W / 2, y, `400 ${pf(30, 28, 26)}px ${SANS}`, 'rgba(255,255,255,.84)', 'center', W - 160) }
    const yp = Math.min(z.base + 10, H - 70)
    barra(ctx, 80, yp - 92, W - 160, 8, pct, 'rgba(255,255,255,.22)', OURO_CLARO)
    texto1(ctx, fim ? `${d.total} páginas` : paginaDe(d), 80, yp - 34, `600 32px ${SANS}`, '#FFFFFF', 'left')
    texto1(ctx, `${pct}%`, W - 80, yp - 34, `600 32px ${SANS}`, OURO_CLARO, 'right')
    desenharLogoAltura(ctx, await logo('texto', 'branco'), W / 2, yp - 62, 44)
    return
  }

  // constelacao: um livro aberto feito de estrelas, que acendem com a leitura
  const P = v === 2 && palLivro ? palLivro : null
  if (P) { ctx.fillStyle = P.fundo; ctx.fillRect(0, 0, W, H); degrade(ctx, W, H, [[0, 'rgba(0,0,0,.6)'], [0.6, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,.55)']]) }
  else degrade(ctx, W, H, v === 1 ? [[0, '#08080B'], [0.6, '#15161C'], [1, '#08080B']] : [[0, '#070B1C'], [0.55, '#1A2A56'], [1, '#0B1230']])
  estrelas(ctx, W, H, H, 29)
  const lw = pf(840, 760, 640), lh = lw * pf(0.72, 0.62, 0.56), lx = (W - lw) / 2, ly = z.topo + pf(330, 210, 150)
  luz(ctx, W / 2, ly + lh * 0.45, lw * 0.72, 'rgba(230,200,115,0.17)')
  const pts = LIVRO_ABERTO.map(([a, b]) => [lx + a * lw, ly + b * lh] as const)
  const n = pts.length - 1, aceso = (pct / 100) * n
  ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(200,215,255,.26)'; ctx.setLineDash([5, 9]); ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.stroke(); ctx.setLineDash([])
  if (pct > 0) {
    ctx.save(); ctx.shadowColor = 'rgba(255,210,120,.95)'; ctx.shadowBlur = 18; ctx.strokeStyle = OURO_CLARO; ctx.lineWidth = 5; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(...pts[0])
    for (let i = 1; i <= Math.floor(aceso); i++) ctx.lineTo(...pts[i])
    const k = Math.floor(aceso), s = aceso - k
    if (k < n && s > 0) ctx.lineTo(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * s, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * s)
    ctx.stroke(); ctx.restore()
  }
  pts.forEach(([a, b], i) => {
    const on = pct > 0 && i <= aceso
    if (on) { luz(ctx, a, b, 40, 'rgba(255,215,130,0.55)'); estrela(ctx, a, b, i % 3 ? 17 : 27, '#FFF1CC') } else { ctx.fillStyle = 'rgba(210,222,255,.55)'; ctx.beginPath(); ctx.arc(a, b, 5, 0, 7); ctx.fill() }
  })
  // porcentagem numa página, número da página na outra
  const yT = ly + lh * pf(0.52, 0.52, 0.48)
  ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = `600 ${pf(128, 108, 90)}px ${SERIFA}`; ctx.fillText(`${pct}%`, lx + lw * 0.25, yT)
  texto1(ctx, fim ? 'livro inteiro' : 'já lido', lx + lw * 0.25, yT + 50, `400 30px ${SANS}`, 'rgba(255,255,255,.78)')
  ctx.fillStyle = OURO_CLARO; ctx.font = `600 ${pf(128, 108, 90)}px ${SERIFA}`; ctx.fillText(String(fim ? d.total : Math.round(d.paginas)), lx + lw * 0.75, yT)
  texto1(ctx, fim ? 'páginas' : `de ${d.total} páginas`, lx + lw * 0.75, yT + 50, `400 30px ${SANS}`, 'rgba(255,255,255,.78)')
  rotulo(ctx, fim ? 'Todas as estrelas acesas' : 'Uma estrela a cada página', W / 2, z.topo + pf(40, 24, 10), `600 32px ${SANS}`, OURO_CLARO)
  tituloEAutor(ctx, d, W / 2, z.topo + pf(80, 56, 34), W - 180, pf(170, 104, 62), pf(76, 58, 46), '#FFFFFF', 'rgba(255,255,255,.78)')
  if (d.nome) texto1(ctx, d.nome, W / 2, Math.min(ly + lh + pf(110, 72, 44), z.base - 90), `500 ${pf(38, 34, 30)}px ${SERIFA}`, '#FFFFFF')
  const hh = pf(92, 78, 66)
  desenharLogoAltura(ctx, await logo('horizontal', 'branco'), W / 2, Math.min(z.base - 10, H - hh - 40), hh)
}
