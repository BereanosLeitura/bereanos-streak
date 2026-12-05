// Últimos dados mostrados em cada tela, só na memória do aparelho. Ao voltar
// para uma aba, o app mostra isto na hora e busca a versão nova em segundo
// plano. Some ao fechar o app e ao sair da conta.

const memoria = new Map<string, unknown>()
let mudancas = 0

export function lerTela<T>(chave: string): T | undefined {
  return memoria.get(chave) as T | undefined
}

/** Marca o momento em que uma busca começou (para usar em guardarTela). */
export function momentoDaBusca(): number {
  return mudancas
}

/**
 * Guarda o resultado de uma busca. Se algo mudou no aparelho depois que ela
 * começou (ex.: leitura registrada), o resultado já nasceu velho e é ignorado.
 */
export function guardarTela(chave: string, valor: unknown, desde = mudancas) {
  if (desde === mudancas) memoria.set(chave, valor)
}

/** Aplica uma mudança feita no aparelho aos dados guardados com esse prefixo. */
export function mudarTelas<T>(prefixo: string, mudar: (valor: T) => T) {
  mudancas++
  for (const [chave, valor] of memoria) if (chave.startsWith(prefixo)) memoria.set(chave, mudar(valor as T))
}

export function esquecerTelas() {
  mudancas++
  memoria.clear()
}
