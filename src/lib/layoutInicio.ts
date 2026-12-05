// Ordem e visibilidade dos cartões do Início, escolhidas por cada pessoa e
// guardadas no aparelho. Regras puras, cobertas pelos testes.

export type IdBlocoInicio = 'encontro' | 'leitura' | 'grupo' | 'clube' | 'atalhos'
export interface LayoutInicio { ordem: IdBlocoInicio[]; ocultos: IdBlocoInicio[] }

export const NOMES_BLOCOS: Record<IdBlocoInicio, string> = {
  encontro: 'Próximo encontro',
  leitura: 'Sua leitura (hoje, semana e metas)',
  grupo: 'O grupo neste livro',
  clube: 'Do clube (destaque e mural)',
  atalhos: 'Próximas leituras'
}

export const LAYOUT_PADRAO: LayoutInicio = { ordem: ['encontro', 'leitura', 'grupo', 'clube', 'atalhos'], ocultos: [] }

/** Cartões que existiam antes e viraram um cartão novo (dez/2026). */
const ANTIGOS: Record<string, IdBlocoInicio> = { hoje: 'leitura', semana: 'leitura', metas: 'leitura', destaque: 'clube', mural: 'clube' }

/**
 * Lê uma escolha guardada, inclusive no formato antigo, sem perder a ordem.
 * Um cartão novo só fica escondido se a pessoa tinha escondido as partes
 * principais dele (Hoje e Semana; Destaque e Mural).
 */
export function converterLayout(v: { ordem?: string[]; ocultos?: string[] } | null | undefined): LayoutInicio {
  if (!v || !Array.isArray(v.ordem)) return { ordem: [...LAYOUT_PADRAO.ordem], ocultos: [] }
  const valido = (id: string): id is IdBlocoInicio => id in NOMES_BLOCOS
  const novo = (id: string): IdBlocoInicio | null => (valido(id) ? id : ANTIGOS[id] ?? null)
  const ordem: IdBlocoInicio[] = []
  for (const id of v.ordem) {
    const n = novo(id)
    if (n && !ordem.includes(n)) ordem.push(n)
  }
  // cartões que a escolha guardada não tinha entram no lugar padrão deles
  LAYOUT_PADRAO.ordem.forEach((id, i) => {
    if (ordem.includes(id)) return
    const antes = LAYOUT_PADRAO.ordem.slice(0, i).reverse().find((x) => ordem.includes(x))
    ordem.splice(antes ? ordem.indexOf(antes) + 1 : 0, 0, id)
  })
  const ocultosAntes = new Set(v.ocultos ?? [])
  const escondido = (id: IdBlocoInicio) => {
    if (ocultosAntes.has(id)) return true
    if (id === 'leitura') return ocultosAntes.has('hoje') && ocultosAntes.has('semana')
    if (id === 'clube') return ocultosAntes.has('destaque') && ocultosAntes.has('mural')
    return false
  }
  return { ordem, ocultos: ordem.filter(escondido) }
}
