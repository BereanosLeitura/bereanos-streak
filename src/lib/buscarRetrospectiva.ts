import { buscarTodas, supabase, type Perfil } from './supabase'
import { buscarConclusoes } from './pendentes'
import { guardarTela, lerTela } from './cacheTela'
import { leitoresPorLivro, resumirAno, type LivroClube, type RegistroAno, type ResumoAno } from './retrospectiva'

// Busca o que a retrospectiva precisa. O resumo da pessoa vem primeiro (é o que
// o cartão do Início mostra); anotações e leitores de cada livro só quando a retrospectiva abre.

export interface NotasAno { total: number; porTipo: { tipo: string; quantas: number }[]; trecho: string | null }
export interface Extras { notas: NotasAno | null; leitores: Record<string, number> }

const chaveResumo = (id: string, ano: number) => `retrospectiva:${id}:${ano}`
export const resumoGuardado = (perfil: Perfil, ano: number) => lerTela<ResumoAno>(chaveResumo(perfil.id, ano)) ?? null

/** Lança erro se a internet falhar: "sem conexão" não pode virar "não leu nada". */
export async function buscarResumoAno(perfil: Perfil, ano: number): Promise<ResumoAno> {
  const [regs, livros, conclusoes] = await Promise.all([
    buscarTodas<RegistroAno>(() => supabase.from('registros_leitura')
      .select('livro_id, paginas_lidas, minutos_lidos, registrado_em').eq('membro_id', perfil.id).order('registrado_em').order('id')),
    supabase.from('livros').select('id, titulo, autor, capa_url, paginas_totais, ciclo_inicio, ciclo_fim, created_at, status'),
    buscarConclusoes({ membroId: perfil.id })
  ])
  if (regs.error || livros.error) throw new Error('sem conexão')
  const marcados = new Set([...conclusoes].filter(([, s]) => s === 'terminou').map(([k]) => k.split(':')[0]))
  const resumo = resumirAno(ano, regs.data, (livros.data ?? []) as LivroClube[], marcados, perfil.ritmo_leitura_min_por_pagina || 2)
  guardarTela(chaveResumo(perfil.id, ano), resumo)
  return resumo
}

/** Anotações da pessoa e quantos leram cada livro. O que falhar fica de fora. */
export async function buscarExtras(perfil: Perfil, ano: number): Promise<Extras> {
  const de = new Date(ano, 0, 1).toISOString()
  const ate = new Date(ano + 1, 0, 1).toISOString()
  const [n, r] = await Promise.all([
    supabase.from('anotacoes').select('tipo, texto, favorita').eq('membro_id', perfil.id).gte('created_at', de).lt('created_at', ate).order('created_at'),
    buscarTodas<{ membro_id: string; livro_id: string }>(() => supabase.from('registros_leitura')
      .select('membro_id, livro_id').gte('registrado_em', de).lt('registrado_em', ate).order('registrado_em').order('id'))
  ])
  const notas = (n.data ?? []) as { tipo: string; texto: string; favorita: boolean }[]
  const trechos = notas.filter((x) => x.tipo === 'trecho')
  return {
    notas: n.error ? null : {
      total: notas.length,
      porTipo: ['trecho', 'reflexao', 'pergunta', 'aplicacao'].map((tipo) => ({ tipo, quantas: notas.filter((x) => x.tipo === tipo).length })).filter((x) => x.quantas > 0),
      trecho: (trechos.find((x) => x.favorita) ?? trechos[0])?.texto ?? null
    },
    leitores: r.error ? {} : leitoresPorLivro(r.data)
  }
}
