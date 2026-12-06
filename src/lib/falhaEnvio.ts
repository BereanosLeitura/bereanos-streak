// Separa as falhas de envio que passam sozinhas (sem internet, servidor fora)
// das que nunca vão passar: o banco recusou o registro (livro apagado, valor
// fora do limite, registro de outra conta). Tentar de novo estas só deixa a
// faixa "Enviando…" no ar para sempre.
//
// Códigos do Postgres: 22xxx = valor inválido, 23xxx = regra da tabela
// (chave, limite, livro que não existe mais), 42501 = sem permissão (RLS).

export function falhaDefinitiva(erro: unknown): boolean {
  const codigo = (erro as { code?: unknown } | null)?.code
  if (typeof codigo !== 'string') return false
  return codigo.startsWith('22') || codigo.startsWith('23') || codigo === '42501'
}
