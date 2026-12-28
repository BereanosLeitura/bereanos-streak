// Retrospectiva do ano. Rodar com: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anosComLeitura, anoDaRetrospectiva, leitoresPorLivro, resumirAno, type LivroClube } from '../src/lib/retrospectiva.ts'

const livro = (id: string, titulo: string, autor: string, paginas_totais: number, mes: string): LivroClube =>
  ({ id, titulo, autor, capa_url: null, paginas_totais, ciclo_inicio: `2026-${mes}-01`, ciclo_fim: `2026-${mes}-28`, created_at: '2026-11-01T12:00:00' })
const LIVROS = [
  livro('per', 'O Peregrino', 'John Bunyan', 280, '09'),
  livro('sim', 'Simplesmente Cristão', 'N. T. Wright', 240, '07'),
  livro('rev', 'Revestidos de Poder', 'Gutierres Fernandes Siqueira', 144, '08')
]
const reg = (livro_id: string, paginas_lidas: number, dia: string, minutos_lidos: number | null = null) =>
  ({ livro_id, paginas_lidas, minutos_lidos, registrado_em: `${dia}T20:00:00` })

test('quem não participou do primeiro ciclo não vê Simplesmente Cristão', () => {
  const r = resumirAno(2026, [reg('rev', 144, '2026-08-20'), reg('per', 100, '2026-09-10')], LIVROS, new Set(['rev']), 2)
  assert.deepEqual(r.livros.map((l) => l.titulo), ['Revestidos de Poder', 'O Peregrino'])
  assert.ok(!r.autores.some((a) => a.nome === 'N. T. Wright'))
  assert.equal(r.paginas, 244)
  assert.equal(r.porMes[6], 0)
})

test('livro começado e não terminado entra, com o andamento certo', () => {
  const r = resumirAno(2026, [reg('per', 70, '2026-09-10'), reg('sim', 240, '2026-07-10')], LIVROS, new Set(), 2)
  assert.deepEqual(r.livros.map((l) => [l.id, l.pct, l.terminou]), [['sim', 100, true], ['per', 25, false]])
  assert.equal(r.terminados, 1)
  assert.equal(r.livroDoAno?.id, 'sim')
  assert.equal(r.melhorMes, 6)
  assert.deepEqual([r.livrosDoMes[6], r.livrosDoMes[7], r.livrosDoMes[8]], [['sim'], [], ['per']])
})

test('marcado como terminado sem páginas entra na estante e não inventa páginas', () => {
  const r = resumirAno(2026, [], LIVROS, new Set(['sim']), 2)
  assert.deepEqual(r.livros.map((l) => [l.id, l.paginas, l.terminou]), [['sim', 0, true]])
  assert.equal(r.paginas, 0)
  assert.equal(r.livroDoAno, null)
  assert.equal(r.melhorMes, null)
})

test('leitura de outro ano não soma, mas conta para o andamento do livro', () => {
  const r = resumirAno(2026, [reg('per', 200, '2025-12-10'), reg('per', 80, '2026-01-05')], LIVROS, new Set(), 2)
  assert.equal(r.paginas, 80)
  assert.equal(r.livros[0].paginas, 80)
  assert.equal(r.livros[0].terminou, true)
})

test('minutos viram páginas no ritmo da pessoa', () => {
  assert.equal(resumirAno(2026, [reg('per', 0, '2026-09-10', 60)], LIVROS, new Set(), 3).paginas, 20)
})

test('membro sem leitura fica com a retrospectiva vazia', () => {
  const r = resumirAno(2026, [], LIVROS, new Set(), 2)
  assert.equal(r.livros.length, 0)
  assert.equal(r.autores.length, 0)
})

test('lendo agora: só o livro do ciclo atual, começado e não terminado', () => {
  const comAtual = [...LIVROS, { ...livro('atu', 'Livro Atual', 'Autor', 200, '12'), status: 'ativo' }]
  const lendo = (paginas: number, hoje = new Date(2026, 11, 28)) => resumirAno(2026, [reg('per', 70, '2026-09-10'), ...(paginas ? [reg('atu', paginas, '2026-12-10')] : [])], comAtual, new Set(), 2, hoje).lendoAgora
  assert.equal(lendo(50)?.pct, 25)
  assert.equal(lendo(200), null)
  assert.equal(lendo(0), null)
  assert.equal(lendo(50, new Date(2027, 0, 5)), null) // em janeiro o andamento de dezembro já não vale
})

test('leitores de cada livro contam pessoas, não registros', () => {
  const r = (membro_id: string, livro_id: string) => ({ membro_id, livro_id })
  assert.deepEqual(leitoresPorLivro([r('a', 'per'), r('a', 'per'), r('b', 'per'), r('a', 'sim')]), { per: 2, sim: 1 })
})

test('a retrospectiva aparece em dezembro e janeiro', () => {
  assert.equal(anoDaRetrospectiva(new Date(2026, 11, 28)), 2026)
  assert.equal(anoDaRetrospectiva(new Date(2027, 0, 31)), 2026)
  assert.equal(anoDaRetrospectiva(new Date(2027, 1, 1)), null)
})

test('anos para escolher: o atual entra sempre, do mais novo ao mais antigo', () => {
  assert.deepEqual(anosComLeitura(['2026-07-10T20:00:00', '2026-09-01'], new Date(2027, 0, 2)), [2027, 2026])
  assert.deepEqual(anosComLeitura([], new Date(2026, 11, 28)), [2026])
})
