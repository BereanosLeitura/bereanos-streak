import { paginasEquivalentes, type RegistroBasico } from './estatisticas.ts'
import { terminouLivro } from './regras.ts'

// Retrospectiva do ano: as contas, sem tela e sem banco (testadas em tests/).
//
// Um livro só entra se a pessoa tem leitura registrada nele no ano, ou se está
// marcada como quem terminou. Quem não participou de um ciclo não vê o livro
// daquele ciclo. Não é preciso ter terminado para o livro entrar.
//
// Dias, horários e sequência ficam de fora de propósito: as leituras de antes
// do app foram lançadas em quatro partes por ciclo, então só a soma das
// páginas e o mês são verdadeiros.

export interface RegistroAno extends RegistroBasico { livro_id: string }
export interface LivroClube {
  id: string
  titulo: string
  autor: string | null
  capa_url: string | null
  paginas_totais: number
  ciclo_inicio: string | null
  ciclo_fim: string | null
  created_at: string
  status?: string
}
export interface LivroRetro {
  id: string
  titulo: string
  autor: string | null
  capa: string | null
  total: number
  /** páginas lidas no ano, sem passar do total do livro */
  paginas: number
  /** quanto do livro já foi lido (0 a 100) */
  pct: number
  terminou: boolean
}
export interface AutorRetro { nome: string; paginas: number }
export interface ResumoAno {
  ano: number
  paginas: number
  porMes: number[]
  melhorMes: number | null
  /** ids dos livros lidos em cada mês, do mais lido para o menos lido */
  livrosDoMes: string[][]
  /** na ordem dos ciclos */
  livros: LivroRetro[]
  terminados: number
  livroDoAno: LivroRetro | null
  /** livro do ciclo atual, se a pessoa já começou e ainda não terminou */
  lendoAgora: LivroRetro | null
  /** do mais lido para o menos lido */
  autores: AutorRetro[]
}

/** De dezembro a janeiro a retrospectiva fica no Início; fora disso, null. */
export function anoDaRetrospectiva(hoje: Date = new Date()): number | null {
  if (hoje.getMonth() === 11) return hoje.getFullYear()
  if (hoje.getMonth() === 0) return hoje.getFullYear() - 1
  return null
}

const anoDe = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).getFullYear()

export function resumirAno(
  ano: number,
  registros: RegistroAno[], // todos os da pessoa, de qualquer ano
  livrosClube: LivroClube[],
  marcados: Set<string>, // livros marcados como terminados
  ritmo: number,
  hoje: Date = new Date()
): ResumoAno {
  const porMes = Array(12).fill(0) as number[]
  const mesLivro = Array.from({ length: 12 }, () => new Map<string, number>())
  const noAno = new Map<string, number>()
  const tudo = new Map<string, number>()
  for (const r of registros) {
    const p = paginasEquivalentes(r, ritmo)
    if (p <= 0) continue
    const d = new Date(r.registrado_em)
    if (d.getFullYear() <= ano) tudo.set(r.livro_id, (tudo.get(r.livro_id) ?? 0) + p)
    if (d.getFullYear() !== ano) continue
    noAno.set(r.livro_id, (noAno.get(r.livro_id) ?? 0) + p)
    porMes[d.getMonth()] += p
    const doMes = mesLivro[d.getMonth()]
    doMes.set(r.livro_id, (doMes.get(r.livro_id) ?? 0) + p)
  }

  const ordem = (l: LivroClube) => l.ciclo_inicio ?? l.ciclo_fim ?? l.created_at
  const livros = livrosClube
    .filter((l) => noAno.has(l.id) ||
      // marcado como terminado, sem páginas lançadas: vale o ano do ciclo
      (marcados.has(l.id) && !tudo.has(l.id) && anoDe(l.ciclo_fim ?? l.ciclo_inicio ?? l.created_at) === ano))
    .sort((a, b) => ordem(a).localeCompare(ordem(b)))
    .map((l): LivroRetro => {
      const lidas = Math.floor((tudo.get(l.id) ?? 0) + 1e-6)
      const terminou = terminouLivro(lidas, l.paginas_totais, marcados.has(l.id) ? 'terminou' : null)
      const pct = terminou ? 100 : Math.max(1, Math.min(99, Math.round((lidas / l.paginas_totais) * 100)))
      return {
        id: l.id, titulo: l.titulo, autor: l.autor?.trim() || null, capa: l.capa_url, total: l.paginas_totais,
        paginas: Math.min(l.paginas_totais, Math.round(noAno.get(l.id) ?? 0)), pct, terminou
      }
    })

  const autores = new Map<string, number>()
  for (const l of livros) if (l.autor) autores.set(l.autor, (autores.get(l.autor) ?? 0) + l.paginas)

  const maior = Math.max(...porMes)
  const comPaginas = livros.filter((l) => l.paginas > 0)
  return {
    ano,
    paginas: Math.round(porMes.reduce((a, b) => a + b, 0)),
    porMes: porMes.map(Math.round),
    melhorMes: maior > 0 ? porMes.indexOf(maior) : null,
    livrosDoMes: mesLivro.map((m) => [...m].sort((a, b) => b[1] - a[1]).map(([id]) => id)),
    livros,
    terminados: livros.filter((l) => l.terminou).length,
    livroDoAno: comPaginas.length ? comPaginas.reduce((a, b) => (b.paginas > a.paginas ? b : a)) : null,
    // num ano que já passou, o andamento guardado é o de dezembro, não o de agora
    lendoAgora: ano !== hoje.getFullYear() ? null : livros.find((l) => !l.terminou && livrosClube.some((c) => c.id === l.id && c.status === 'ativo')) ?? null,
    autores: [...autores].map(([nome, paginas]) => ({ nome, paginas })).sort((a, b) => b.paginas - a.paginas)
  }
}

/** Quantas pessoas do clube leram cada livro no ano. */
export function leitoresPorLivro(registros: { membro_id: string; livro_id: string }[]): Record<string, number> {
  const porLivro = new Map<string, Set<string>>()
  for (const r of registros) porLivro.set(r.livro_id, (porLivro.get(r.livro_id) ?? new Set()).add(r.membro_id))
  return Object.fromEntries([...porLivro].map(([id, s]) => [id, s.size]))
}

/** Anos com leitura, do mais novo para o mais antigo. O ano atual entra sempre. */
export function anosComLeitura(datas: string[], hoje: Date = new Date()): number[] {
  return [...new Set([hoje.getFullYear(), ...datas.map(anoDe)])].filter((a) => a <= hoje.getFullYear()).sort((a, b) => b - a)
}
