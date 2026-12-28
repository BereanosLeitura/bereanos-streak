import { useState } from 'react'
import Icone from './Icone'

/** Capa do livro; sem capa (ou se ela não carregar), entra o título no lugar (na miniatura, um ícone). */
export default function CapaLivro({ titulo, capa, mini = false, className = '' }: { titulo: string; capa: string | null; mini?: boolean; className?: string }) {
  const [falhou, setFalhou] = useState(false)
  if (capa && !falhou) {
    return <img src={capa} alt={titulo} onError={() => setFalhou(true)} draggable={false} className={`aspect-[2/3] object-cover rounded ${className}`} />
  }
  return (
    <span role="img" aria-label={titulo} className={`aspect-[2/3] rounded bg-marinho ring-1 ring-inset ring-dourado/40 flex items-center justify-center p-1.5 overflow-hidden ${className}`}>
      {mini ? <Icone nome="livro" className="w-4 h-4 shrink-0 text-dourado" /> : <span aria-hidden="true" className="font-serif text-[11px] leading-tight text-center text-bege line-clamp-5">{titulo}</span>}
    </span>
  )
}
