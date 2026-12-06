import { useEffect, useState } from 'react'
import { contarPendentes, dispensarRecusados, sincronizarTudo } from '../lib/sync'

// Faixa discreta no topo: avisa quando está sem internet, quando há
// registros guardados no aparelho esperando para subir, ou quando o servidor
// recusou algum de vez. Some sozinha.

export default function EstadoConexao() {
  const [online, setOnline] = useState(navigator.onLine)
  const [pendentes, setPendentes] = useState(0)
  const [recusados, setRecusados] = useState(0)

  function contar(vivo: () => boolean = () => true) {
    return contarPendentes().then((n) => {
      if (!vivo()) return
      setPendentes(n.esperando)
      setRecusados(n.recusados)
    }).catch(() => {})
  }

  useEffect(() => {
    let vivo = true
    const estaVivo = () => vivo
    const aoOnline = async () => {
      setOnline(true)
      await sincronizarTudo()
      contar(estaVivo)
    }
    const aoOffline = () => setOnline(false)
    window.addEventListener('online', aoOnline)
    window.addEventListener('offline', aoOffline)
    contar(estaVivo)
    const id = setInterval(() => contar(estaVivo), 15_000)
    return () => {
      vivo = false
      window.removeEventListener('online', aoOnline)
      window.removeEventListener('offline', aoOffline)
      clearInterval(id)
    }
  }, [])

  if (online && pendentes === 0 && recusados === 0) return null

  // Recusados só aparecem quando não há nada mais urgente para dizer.
  const soRecusados = online && pendentes === 0

  return (
    <div role="status" className="sticky top-0 z-40 flex justify-center px-4 pt-2 pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-marinho text-bege dark:bg-bege dark:text-marinho px-4 py-1.5 text-xs font-semibold shadow-md">
        <span className={`w-2 h-2 rounded-full ${soRecusados ? 'bg-red-400' : online ? 'bg-dourado animate-pulse' : 'bg-red-400'}`} />
        {!online
          ? `Sem internet. ${pendentes > 0 ? `${pendentes} ${pendentes === 1 ? 'registro guardado' : 'registros guardados'} no aparelho` : 'O que você registrar fica guardado no aparelho'}`
          : soRecusados
            ? `${recusados} ${recusados === 1 ? 'registro não pôde ser enviado' : 'registros não puderam ser enviados'}`
            : `Enviando ${pendentes} ${pendentes === 1 ? 'registro' : 'registros'}…`}
        {online && pendentes > 0 && (
          <button onClick={() => sincronizarTudo().then(() => contar())} className="underline underline-offset-2 ml-1">
            tentar agora
          </button>
        )}
        {soRecusados && (
          <button onClick={() => dispensarRecusados().then(() => contar())} className="underline underline-offset-2 ml-1">
            dispensar
          </button>
        )}
      </div>
    </div>
  )
}
