import type { LivroPendente } from '../lib/pendentes'
import { BarraBrilho } from './BarraBrilho'
import Icone from './Icone'

/** Livros de ciclos encerrados que a pessoa começou e ainda não terminou. */
export default function LeiturasPendentes({ pendentes, onContinuar }: { pendentes: LivroPendente[]; onContinuar: (livroId: string) => void }) {
  if (!pendentes.length) return null
  return (
    <section className="cartao p-4" aria-label="Leituras pendentes">
      <p className="text-sm font-semibold text-dourado-escuro dark:text-dourado">{pendentes.length === 1 ? 'Leitura pendente' : 'Leituras pendentes'}</p>
      <p className="text-xs text-texto/65 dark:text-bege/55">De ciclos já encerrados. Continue no seu ritmo, sem pressa.</p>
      <ul className="mt-3 space-y-3">
        {pendentes.map((p) => (
          <li key={p.id} className="flex items-center gap-3">
            {p.capa_url
              ? <img src={p.capa_url} alt="" className="w-9 h-[52px] object-cover rounded shadow-sm shrink-0" />
              : <span className="w-9 h-[52px] rounded border border-dourado/40 flex items-center justify-center text-dourado shrink-0"><Icone nome="livro" className="w-4 h-4" /></span>}
            <div className="flex-1 min-w-0">
              <p className="font-serif text-[16px] leading-snug text-marinho dark:text-bege truncate">{p.titulo}</p>
              <div className="flex items-center gap-2 mt-1">
                <BarraBrilho pct={p.pct} altura="h-1.5" className="flex-1" faiscas={false} rotulo={`${p.paginasLidas} de ${p.paginas_totais} páginas`} />
                <span className="text-xs tabular text-texto/65 dark:text-bege/55">{p.pct}%</span>
              </div>
            </div>
            <button onClick={() => onContinuar(p.id)} className="chip shrink-0">Continuar</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
