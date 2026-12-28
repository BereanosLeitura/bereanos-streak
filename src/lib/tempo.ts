import { supabase } from './supabase'

// Tempo de leitura informado à mão no registro (quem leu sem usar o Foco).
// Fica separado de minutos_lidos para não virar páginas duas vezes.

/** Soma o tempo informado à mão. Devolve 0 se o banco ainda não tiver a coluna. */
export async function tempoManual(membroId: string, filtro: { livroId?: string; desde?: string; antesDe?: string } = {}): Promise<number> {
  let q = supabase.from('registros_leitura').select('tempo_minutos').eq('membro_id', membroId).not('tempo_minutos', 'is', null)
  if (filtro.livroId) q = q.eq('livro_id', filtro.livroId)
  if (filtro.desde) q = q.gte('registrado_em', filtro.desde)
  if (filtro.antesDe) q = q.lt('registrado_em', filtro.antesDe)
  const { data, error } = await q
  if (error) return 0
  return ((data ?? []) as { tempo_minutos: number | null }[]).reduce((a, x) => a + (x.tempo_minutos ?? 0), 0)
}

/** 45 → "45 min"; 90 → "1h30"; 120 → "2h" */
export { formatarTempo, formatarTempoEstimado } from './regras'
