// Roteiro padrão do encontro mensal (2h20), definido pelo clube em 28/11/2026.
// Vale para encontros novos; os já criados guardam o próprio roteiro.
// Ajustável no Modo Encontro (dá para mudar tempos, acrescentar e tirar blocos).
export interface Bloco { titulo: string; minutos: number }

export const ROTEIRO_PADRAO: Bloco[] = [
  { titulo: 'Acolhimento e oração', minutos: 10 },
  { titulo: 'Leitura do discurso de abertura', minutos: 5 },
  { titulo: 'Dialogando sobre a leitura', minutos: 80 },
  { titulo: 'Considerações finais', minutos: 20 },
  { titulo: 'Comunhão e encerramento', minutos: 25 }
]
