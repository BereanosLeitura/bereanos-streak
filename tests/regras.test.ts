// Testes das regras puras do app. Rodar com: npm test
// (Node 22.18+ executa TypeScript direto, sem instalar nada.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { formatarTempo, formatarTempoEstimado, marcoAtravessado, aFrente, dataDoRegistro, juntarNomes, terminouLivro, dataLocal, limitesDoPeriodo, entreAspas, isbnDoLink, isbn10para13, paginaSugerida, equilibrarLinhas, pctLido } from '../src/lib/regras.ts'
import { contar, chaveDia, paginasEquivalentes, paginasPorDia, sequenciaAtual, maiorSequencia, diasAte, diaRelativo, rotulosMeses, gradeSemanas } from '../src/lib/estatisticas.ts'
import { esquecerTelas, guardarTela, lerTela, momentoDaBusca, mudarTelas } from '../src/lib/cacheTela.ts'
import { centavosDe, lembrete, mapaDeCompras, membrosDoLivro, pendenciasAntigas, reais, resumoCompras, type Compra } from '../src/lib/compras.ts'
import { converterLayout } from '../src/lib/layoutInicio.ts'
import { ROTEIRO_PADRAO, duracaoDoRoteiro } from '../src/lib/roteiro.ts'

const dia = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return chaveDia(d) }

test('contar concorda singular e plural', () => {
  assert.equal(contar(1, 'página', 'páginas'), '1 página')
  assert.equal(contar(0, 'página', 'páginas'), '0 páginas')
  assert.equal(contar(2.4, 'dia', 'dias'), '2 dias')
  assert.equal(contar(1.2, 'minuto', 'minutos'), '1 minuto')
  assert.equal(contar(1200, 'página', 'páginas'), '1.200 páginas')
})

test('página sugerida não passa da última do livro', () => {
  assert.equal(paginaSugerida(0, 208), 1)
  assert.equal(paginaSugerida(207, 208), 208)
  assert.equal(paginaSugerida(208, 208), 208)
})

test('duração do encontro acompanha o roteiro', () => {
  assert.equal(duracaoDoRoteiro(), 140)
  assert.equal(duracaoDoRoteiro([]), 140)
  assert.equal(duracaoDoRoteiro([{ titulo: 'A', minutos: 30 }, { titulo: 'B', minutos: 45 }]), 75)
})

test('compra dos livros: valores, resumo, pendências e lembrete', () => {
  assert.equal(reais(4590), 'R$ 45,90')
  assert.equal(reais(123450), 'R$ 1.234,50')
  assert.equal(centavosDe('45'), 4500)
  assert.equal(centavosDe('45,9'), 4590)
  assert.equal(centavosDe('R$ 1.234,50'), 123450)
  assert.equal(centavosDe('45.90'), 4590)
  assert.equal(centavosDe(''), null)
  const livro = { id: 'L', titulo: 'Cartas', status: 'ativo' as const, ciclo_fim: '2026-11-30', preco_centavos: 5000 }
  const antigo = { id: 'A', titulo: 'O Peregrino', status: 'concluido' as const, ciclo_fim: '2026-09-30', preco_centavos: 4000 }
  const semValor = { id: 'S', titulo: 'Antigo', status: 'concluido' as const, ciclo_fim: '2026-08-30', preco_centavos: null }
  const membros = [
    { id: 'ana', nome: 'Ana Souza', created_at: '2026-01-01T10:00:00Z' },
    { id: 'bia', nome: 'Bia', created_at: '2026-01-01T10:00:00Z' },
    { id: 'caio', nome: 'Caio', created_at: '2026-01-01T10:00:00Z' },
    { id: 'novo', nome: 'Novo', created_at: '2026-10-15T10:00:00Z' } // entrou depois do Peregrino
  ]
  const c = (livro_id: string, membro_id: string, x: Partial<Compra>): Compra => ({ livro_id, membro_id, situacao: 'devendo', valor_centavos: null, pago_em: null, forma: null, entregue: false, observacao: null, ...x })
  const mapa = mapaDeCompras([
    c('L', 'ana', { situacao: 'pago', entregue: true }),
    c('L', 'bia', { situacao: 'nao_precisa' }),
    c('L', 'caio', { valor_centavos: 3000 }),
    c('A', 'ana', { situacao: 'pago' })
  ])
  assert.deepEqual(resumoCompras(livro, membros, mapa), { pagaram: 1, faltam: 2, naoPrecisam: 1, entregues: 1, recebido: 5000, aReceber: 8000 })
  // quem entrou depois do ciclo não deve o livro antigo
  assert.deepEqual(membrosDoLivro(antigo, membros, mapa).map((m) => m.id), ['ana', 'bia', 'caio'])
  // livro sem valor não gera pendência; quem pagou ou não precisa também não
  const p = pendenciasAntigas([livro, antigo, semValor], membros, mapa)
  assert.deepEqual(p.map((x) => [x.membro.id, x.total]), [['bia', 4000], ['caio', 4000]])
  const t = lembrete('Ana Souza', [{ titulo: 'Cartas', valor: 5000 }], 'ana@pix')
  assert.match(t, /^Oi, Ana!/)
  assert.match(t, /livro Cartas \(R\$ 50,00\)/)
  assert.match(t, /chave é: ana@pix/)
  assert.match(lembrete('Bia', [{ titulo: 'A', valor: 1000 }, { titulo: 'B', valor: 2000 }]), /livros A \(R\$ 10,00\) e B \(R\$ 20,00\), total de R\$ 30,00/)
})

test('porcentagem lida: 100% só com a última página', () => {
  assert.equal(pctLido(207, 208), 99) // 99,5% não vira "concluído"
  assert.equal(pctLido(208, 208), 100)
  assert.equal(pctLido(250, 208), 100)
  assert.equal(pctLido(1, 400), 1) // começou: nunca 0%
  assert.equal(pctLido(0, 208), 0)
  assert.equal(pctLido(104, 208), 50)
  assert.equal(pctLido(10, 0), 0)
})

test('Início: escolha antiga de cartões continua valendo', () => {
  // sem escolha: o padrão
  assert.deepEqual(converterLayout(null).ordem, ['encontro', 'leitura', 'grupo', 'clube', 'atalhos'])
  // ordem antiga: grupo no topo, mural antes de hoje
  const antigo = { ordem: ['grupo', 'mural', 'hoje', 'destaque', 'semana', 'metas', 'encontro', 'atalhos'], ocultos: ['destaque', 'metas'] }
  const c = converterLayout(antigo)
  assert.deepEqual(c.ordem, ['grupo', 'clube', 'leitura', 'encontro', 'atalhos'])
  // só escondeu parte de cada um: os cartões novos continuam à vista
  assert.deepEqual(c.ocultos, [])
  // escondeu hoje e semana: "Sua leitura" fica escondido
  assert.deepEqual(converterLayout({ ordem: antigo.ordem, ocultos: ['hoje', 'semana', 'atalhos'] }).ocultos, ['leitura', 'atalhos'])
  // escolha já no formato novo passa igual
  const novo = { ordem: ['clube', 'encontro', 'leitura', 'grupo', 'atalhos'], ocultos: ['grupo'] }
  assert.deepEqual(converterLayout(novo), novo)
})

test('sem palavra sozinha na última linha', () => {
  const medir = (s: string) => s.length * 10
  assert.deepEqual(equilibrarLinhas(['o caminho mais seguro', 'gradual'], medir, 300), ['o caminho mais', 'seguro gradual'])
  // não cabe: fica como estava
  assert.deepEqual(equilibrarLinhas(['o caminho mais seguro', 'gradual'], medir, 100), ['o caminho mais seguro', 'gradual'])
  // a linha de cima não fica com uma palavra só
  assert.deepEqual(equilibrarLinhas(['muito curto', 'fim'], medir, 300), ['muito curto', 'fim'])
  assert.deepEqual(equilibrarLinhas(['uma linha só'], medir, 300), ['uma linha só'])
})

test('dados guardados entre as abas', () => {
  guardarTela('leitura:ana', [1])
  guardarTela('leitura:bia', [1])
  // registro feito no aparelho: só muda os dados daquela pessoa
  const busca = momentoDaBusca()
  mudarTelas<number[]>('leitura:ana', (l) => [2, ...l])
  assert.deepEqual(lerTela('leitura:ana'), [2, 1])
  assert.deepEqual(lerTela('leitura:bia'), [1])
  // uma busca que começou antes do registro não apaga o registro
  guardarTela('leitura:ana', [1], busca)
  assert.deepEqual(lerTela('leitura:ana'), [2, 1])
  // ao sair da conta some tudo, e uma busca antiga não traz de volta
  const antes = momentoDaBusca()
  esquecerTelas()
  guardarTela('leitura:ana', [9], antes)
  assert.equal(lerTela('leitura:ana'), undefined)
})

test('formatarTempo e estimativa', () => {
  assert.equal(formatarTempo(45), '45 min')
  assert.equal(formatarTempo(60), '1h')
  assert.equal(formatarTempo(90), '1h30')
  assert.equal(formatarTempo(65), '1h05')
  assert.equal(formatarTempoEstimado(501), '8h20')
  assert.equal(formatarTempoEstimado(0.4), '1 min')
})

test('marcos de 25, 50 e 75% (100% fica para a tela de terminei)', () => {
  assert.equal(marcoAtravessado(20, 26), 25)
  assert.equal(marcoAtravessado(20, 80), 75)
  assert.equal(marcoAtravessado(50, 60), null) // já estava em 50
  assert.equal(marcoAtravessado(49.9, 50), 50)
  assert.equal(marcoAtravessado(80, 100), null)
  assert.equal(marcoAtravessado(10, 20), null)
})

test('mural sem spoiler', () => {
  assert.equal(aFrente({ pagina: 120, membro_id: 'outro' }, 'eu', 41), true)
  assert.equal(aFrente({ pagina: 41, membro_id: 'outro' }, 'eu', 41), false)
  assert.equal(aFrente({ pagina: 120, membro_id: 'eu' }, 'eu', 41), false) // as minhas nunca escondem
  assert.equal(aFrente({ pagina: null, membro_id: 'outro' }, 'eu', 41), false) // sem página
  assert.equal(aFrente({ pagina: 120, membro_id: 'outro' }, 'eu', null), false) // terminou o livro
})

test('data do registro: hoje, ontem, outro dia, horário e nunca no futuro', () => {
  const agora = new Date(2026, 10, 9, 17, 30) // 9/11/2026 17:30 local
  assert.equal(dataDoRegistro(0, '', '', agora).getTime(), agora.getTime())
  const ontem = dataDoRegistro(1, '', '', agora)
  assert.deepEqual([ontem.getDate(), ontem.getHours(), ontem.getMinutes()], [8, 20, 0])
  const comHora = dataDoRegistro(2, '', '07:15', agora)
  assert.deepEqual([comHora.getDate(), comHora.getHours(), comHora.getMinutes()], [7, 7, 15])
  const outro = dataDoRegistro('outro', '2026-11-03', '22:05', agora)
  assert.deepEqual([outro.getMonth(), outro.getDate(), outro.getHours()], [10, 3, 22])
  // 'outro' com o próprio dia de hoje e hora futura não passa de agora
  assert.ok(dataDoRegistro('outro', '2026-11-09', '23:00', agora).getTime() <= agora.getTime())
})

test('páginas equivalentes: minutos viram páginas pelo ritmo', () => {
  const r = { paginas_lidas: 10, minutos_lidos: 30, registrado_em: new Date().toISOString() }
  assert.equal(paginasEquivalentes(r, 3), 20)
  assert.equal(paginasEquivalentes({ ...r, minutos_lidos: null }, 3), 10)
  assert.equal(paginasEquivalentes({ paginas_lidas: null, minutos_lidos: 10, registrado_em: r.registrado_em }, 0), 5) // ritmo 0 cai para 2
  const mapa = paginasPorDia([r, { ...r, minutos_lidos: null }], 3)
  assert.equal(mapa.get(chaveDia(r.registrado_em)), 30)
})

test('sequência de dias: hoje ainda não lido não quebra a de ontem', () => {
  assert.deepEqual(sequenciaAtual(new Set([dia(0), dia(-1), dia(-2)])), { dias: 3, leuHoje: true })
  assert.deepEqual(sequenciaAtual(new Set([dia(-1), dia(-2)])), { dias: 2, leuHoje: false })
  assert.equal(sequenciaAtual(new Set([dia(-3)])).dias, 0)
  assert.equal(maiorSequencia(new Set([dia(-10), dia(-9), dia(-8), dia(-2)])), 3)
})

test('dias restantes contam o dia de hoje', () => {
  const d = new Date(); d.setDate(d.getDate() + 5)
  assert.equal(diasAte(chaveDia(d)), 6) // hoje + 5 dias
  assert.equal(diasAte(chaveDia(new Date())), 1) // termina hoje: ainda há hoje
  const ontem = new Date(); ontem.setDate(ontem.getDate() - 1)
  assert.equal(diasAte(chaveDia(ontem)), 0) // ciclo já acabou
  assert.equal(diasAte(null), null)
})

test('roteiro do encontro soma 2h20', () => {
  assert.equal(ROTEIRO_PADRAO.reduce((a, b) => a + b.minutos, 0), 140)
})

test('rede de segurança das animações existe (número e barra não ficam em 0)', () => {
  const src = readFileSync(new URL('../src/components/BarraBrilho.tsx', import.meta.url), 'utf8')
  // sem isso, se requestAnimationFrame não rodar (aba de fundo, economia de
  // energia), o número grande e a barra ficam presos em 0 mostrando valor errado
  const redes = src.match(/setTimeout/g) ?? []
  assert.ok(redes.length >= 2, 'useNumeroAnimado e BarraBrilho precisam cada um de uma rede de segurança por tempo')
  assert.match(src, /clearTimeout/, 'a rede de segurança precisa ser cancelada na limpeza do efeito')
})

// ---------- aviso semanal do admin ----------
import { mensagemDaSemana } from '../src/lib/avisoSemana.ts'

const LIVRO = { titulo: 'Cartas de um Diabo a Seu Aprendiz', autor: 'C. S. Lewis', paginas_totais: 208 }
const NUMEROS = {
  paginasGrupo: 142, mediaPct: 34, jaLeram: 2, comAcesso: 2,
  leramNaSemana: 2, metaDaSemana: 104, anotacoesMural: 7, diasRestantes: 17
}

test('mensagem da semana traz os números e nunca cobra', () => {
  const t = mensagemDaSemana(LIVRO, NUMEROS)
  assert.match(t, /Cartas de um Diabo a Seu Aprendiz, de C\. S\. Lewis/)
  assert.match(t, /142 páginas/)
  assert.match(t, /34% da leitura/)
  assert.match(t, /página 104/)
  assert.match(t, /não uma cobrança/)
  assert.match(t, /7 anotações/)
  assert.match(t, /aproveitar bem a leitura/)
  // nada de ranking ou nome de membro
  assert.doesNotMatch(t, /1º|ranking|primeiro lugar|ganhou/i)
})

test('mensagem da semana aguenta ciclo sem plano e grupo sem leitura', () => {
  const t = mensagemDaSemana(
    { titulo: 'O Peregrino', autor: null, paginas_totais: 280 },
    { paginasGrupo: 0, mediaPct: 0, jaLeram: 0, comAcesso: 5, leramNaSemana: 0, metaDaSemana: null, anotacoesMural: 0, diasRestantes: 3 }
  )
  assert.match(t, /Estamos em O Peregrino\./)
  assert.match(t, /0 páginas deste livro\./)
  assert.match(t, /Faltam 3 dias de ciclo\./)
  assert.doesNotMatch(t, /média/)
  assert.doesNotMatch(t, /mural/)
})

test('mensagem da semana inclui o encontro quando há data', () => {
  const t = mensagemDaSemana(
    { ...LIVRO, encontro_em: '2026-11-28T17:00:00.000Z', encontro_local: 'Igreja, Sala dos Jovens' },
    NUMEROS
  )
  assert.match(t, /Próximo encontro: .*28 de novembro, às \d{2}:\d{2}, Igreja, Sala dos Jovens\./)
})

test('juntarNomes usa vírgula e "e" no último', () => {
  assert.equal(juntarNomes([]), '')
  assert.equal(juntarNomes(['Ana']), 'Ana')
  assert.equal(juntarNomes(['Ana', 'Bia']), 'Ana e Bia')
  assert.equal(juntarNomes(['Ana', 'Bia', 'Caio']), 'Ana, Bia e Caio')
})

test('terminouLivro aceita a última página ou a marcação "Terminei"', () => {
  assert.equal(terminouLivro(208, 208), true)
  assert.equal(terminouLivro(150, 208), false)
  assert.equal(terminouLivro(150, 208, 'terminou'), true)
  assert.equal(terminouLivro(150, 208, 'deixou'), false)
})

test('dataLocal não vira o dia às 22h (fuso de Fortaleza)', () => {
  const d = new Date(2026, 10, 21, 22, 30) // 21/11, 22h30 no horário local
  assert.equal(dataLocal(d), '2026-11-21')
})

test('limitesDoPeriodo cobre o dia local inteiro', () => {
  const { de, ate } = limitesDoPeriodo('2026-11-15', '2026-11-21')
  assert.equal(new Date(de).getDate(), 15)
  assert.equal(new Date(de).getHours(), 0)
  assert.equal(new Date(ate).getDate(), 21)
  assert.equal(new Date(ate).getHours(), 23)
})

test('diaRelativo diz hoje, ontem ou o dia da semana', () => {
  const agora = new Date(2026, 10, 21, 18, 0) // sábado
  assert.equal(diaRelativo(new Date(2026, 10, 21, 9).toISOString(), agora), 'hoje')
  assert.equal(diaRelativo(new Date(2026, 10, 20, 23, 40).toISOString(), agora), 'ontem')
  assert.match(diaRelativo(new Date(2026, 10, 15, 15).toISOString(), agora), /^domingo, 15 de nov/)
})

test('rotulosMeses marca só a semana em que o mês muda', () => {
  const r = rotulosMeses(gradeSemanas(15))
  assert.equal(r.length, 15)
  assert.ok(r[0] !== '')
  assert.ok(r.filter(Boolean).length >= 3 && r.filter(Boolean).length <= 5)
})

test('entreAspas não dobra as aspas que a pessoa já digitou', () => {
  assert.equal(entreAspas('Texto simples'), '“Texto simples”')
  assert.equal(entreAspas('“contra o Inimigo (Deus)".'), '“contra o Inimigo (Deus).”')
  assert.equal(entreAspas('"O traço mais repugnante "'), '“O traço mais repugnante”')
  assert.equal(entreAspas('“Já curvas”'), '“Já curvas”')
  assert.equal(entreAspas('  «Francesas»  '), '“Francesas”')
})


test('isbnDoLink lê o ISBN do link da Amazon e recusa o Kindle', () => {
  assert.equal(isbn10para13('857860184X'), '9788578601843')
  assert.deepEqual(isbnDoLink('https://www.amazon.com.br/Cartas-diabo-aprendiz-C-Lewis/dp/857860184X/ref=sr_1_1?crid=ABC'), { isbn13: '9788578601843', isbn10: '857860184X' })
  assert.deepEqual(isbnDoLink('https://www.amazon.com.br/gp/product/857860184X'), { isbn13: '9788578601843', isbn10: '857860184X' })
  assert.deepEqual(isbnDoLink('978-85-7860-184-3'), { isbn13: '9788578601843', isbn10: null })
  assert.equal(isbnDoLink('https://www.amazon.com.br/Cartas-ebook/dp/B07ABCDEFG'), 'kindle')
  assert.equal(isbnDoLink('https://www.amazon.com.br/s?k=lewis'), null)
})

import { falhaDefinitiva } from '../src/lib/falhaEnvio.ts'

test('falhaDefinitiva: recusa do banco não volta a tentar; falha de rede sim', () => {
  assert.equal(falhaDefinitiva({ code: '23503' }), true) // livro apagado
  assert.equal(falhaDefinitiva({ code: '23514' }), true) // valor fora do limite
  assert.equal(falhaDefinitiva({ code: '22P02' }), true) // valor inválido
  assert.equal(falhaDefinitiva({ code: '42501' }), true) // sem permissão (RLS)
  assert.equal(falhaDefinitiva({ code: '' }), false) // sem internet
  assert.equal(falhaDefinitiva({ code: 'PGRST301' }), false) // sessão vencida
  assert.equal(falhaDefinitiva(new TypeError('Failed to fetch')), false)
  assert.equal(falhaDefinitiva(null), false)
})
