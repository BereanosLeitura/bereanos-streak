import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { guardarTela, lerTela } from './cacheTela'

/** useState que lembra o último valor ao sair da tela e voltar. */
export function useGuardado<T>(chave: string, inicial: T): [T, Dispatch<SetStateAction<T>>] {
  const [valor, setValor] = useState<T>(() => lerTela<T>(chave) ?? inicial)
  useEffect(() => { guardarTela(chave, valor) }, [valor])
  return [valor, setValor]
}
