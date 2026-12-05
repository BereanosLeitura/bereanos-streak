// Compra dos livros físicos: o admin compra para todos e anota quem já pagou.
// Regras puras (sem React e sem Supabase), cobertas pelos testes.

import { juntarNomes } from './regras.ts'

export type Situacao = 'devendo' | 'pago' | 'nao_precisa'
export type Forma = 'pix' | 'dinheiro' | 'cartao' | 'outro'

export const FORMAS: [Forma, string][] = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['outro', 'Outro']]

export interface Compra {
  livro_id: string
  membro_id: string
  situacao: Situacao
  valor_centavos: number | null
  pago_em: string | null
  forma: Forma | null
  entregue: boolean
  observacao: string | null
}

export interface LivroCompra {
  id: string
  titulo: string
  status: 'ativo' | 'concluido'
  ciclo_fim: string | null
  preco_centavos: number | null
}

export interface MembroCompra {
  id: string
  nome: string
  created_at: string
}

/** "R$ 45,00", "R$ 1.234,50". */
export function reais(centavos: number): string {
  const [int, dec] = (Math.abs(centavos) / 100).toFixed(2).split('.')
  return `${centavos < 0 ? '-' : ''}R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`
}

/** Lê o que o admin digitou ("45", "45,90", "R$ 1.234,50") em centavos; vazio ou inválido = null. */
export function centavosDe(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.]/g, '')
  if (!limpo) return null
  // vírgula é o decimal; pontos são milhar ("1.234,50"), a não ser que não haja vírgula e o ponto tenha 1 ou 2 casas ("45.9")
  const normal = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : /\.\d{1,2}$/.test(limpo) ? limpo : limpo.replace(/\./g, '')
  const n = Number(normal)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}

const chave = (livroId: string, membroId: string) => `${livroId}:${membroId}`

export function mapaDeCompras(compras: Compra[]): Map<string, Compra> {
  return new Map(compras.map((c) => [chave(c.livro_id, c.membro_id), c]))
}

export function compraDe(mapa: Map<string, Compra>, livroId: string, membroId: string): Compra {
  return mapa.get(chave(livroId, membroId)) ?? {
    livro_id: livroId, membro_id: membroId, situacao: 'devendo', valor_centavos: null, pago_em: null, forma: null, entregue: false, observacao: null
  }
}

/** Valor que vale para a pessoa: o que foi anotado para ela, ou o do livro. */
export function valorDe(c: Compra, livro: LivroCompra): number | null {
  return c.valor_centavos ?? livro.preco_centavos
}

/**
 * Quem entra na conta de um livro: quem já tinha acesso até o fim do ciclo,
 * ou quem já tem algo anotado nele. Quem entrou depois não deve livro antigo.
 */
export function membrosDoLivro(livro: LivroCompra, membros: MembroCompra[], mapa: Map<string, Compra>): MembroCompra[] {
  const limite = livro.ciclo_fim ? `${livro.ciclo_fim}T23:59:59` : null
  return membros.filter((m) => mapa.has(chave(livro.id, m.id)) || !limite || m.created_at.slice(0, 19) <= limite)
}

export interface ResumoCompras {
  pagaram: number
  faltam: number
  naoPrecisam: number
  entregues: number
  recebido: number
  aReceber: number
}

export function resumoCompras(livro: LivroCompra, membros: MembroCompra[], mapa: Map<string, Compra>): ResumoCompras {
  const r: ResumoCompras = { pagaram: 0, faltam: 0, naoPrecisam: 0, entregues: 0, recebido: 0, aReceber: 0 }
  for (const m of membrosDoLivro(livro, membros, mapa)) {
    const c = compraDe(mapa, livro.id, m.id)
    if (c.entregue) r.entregues++
    const v = valorDe(c, livro) ?? 0
    if (c.situacao === 'pago') { r.pagaram++; r.recebido += v }
    else if (c.situacao === 'nao_precisa') r.naoPrecisam++
    else { r.faltam++; r.aReceber += v }
  }
  return r
}

export interface Pendencia {
  membro: MembroCompra
  livros: { titulo: string; valor: number }[]
  total: number
}

/**
 * Quem ainda deve livros de ciclos já encerrados. Livro sem valor informado
 * não gera pendência (o controle começou depois dele).
 */
export function pendenciasAntigas(livros: LivroCompra[], membros: MembroCompra[], mapa: Map<string, Compra>): Pendencia[] {
  const porMembro = new Map<string, Pendencia>()
  for (const l of livros) {
    if (l.status !== 'concluido' || l.preco_centavos === null) continue
    for (const m of membrosDoLivro(l, membros, mapa)) {
      const c = compraDe(mapa, l.id, m.id)
      if (c.situacao !== 'devendo') continue
      const valor = valorDe(c, l) ?? 0
      const p = porMembro.get(m.id) ?? { membro: m, livros: [], total: 0 }
      p.livros.push({ titulo: l.titulo, valor })
      p.total += valor
      porMembro.set(m.id, p)
    }
  }
  return [...porMembro.values()].sort((a, b) => b.total - a.total || a.membro.nome.localeCompare(b.membro.nome))
}

/** Lembrete gentil para mandar no privado. Nada é enviado pelo app. */
export function lembrete(nome: string, itens: { titulo: string; valor: number | null }[], pix?: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] || nome
  const comValor = itens.filter((i) => i.valor !== null && i.valor > 0)
  const total = comValor.reduce((s, i) => s + (i.valor ?? 0), 0)
  const linhaLivros = itens.length === 1
    ? `do livro ${itens[0].titulo}${itens[0].valor ? ` (${reais(itens[0].valor)})` : ''}`
    : `dos livros ${juntarNomes(itens.map((i) => `${i.titulo}${i.valor ? ` (${reais(i.valor)})` : ''}`))}${comValor.length > 1 ? `, total de ${reais(total)}` : ''}`
  return [
    `Oi, ${primeiro}! Tudo bem?`,
    `Passando para lembrar ${linhaLivros}, do Clube do Livro Bereanos.`,
    pix?.trim() ? `Se for por Pix, a chave é: ${pix.trim()}` : '',
    'Quando puder, sem pressa. Obrigado!'
  ].filter(Boolean).join('\n')
}
