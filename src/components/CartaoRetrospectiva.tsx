import { useEffect, useState } from 'react'
import type { Perfil } from '../lib/supabase'
import { contar } from '../lib/estatisticas'
import { anoDaRetrospectiva, type ResumoAno } from '../lib/retrospectiva'
import { buscarResumoAno, resumoGuardado } from '../lib/buscarRetrospectiva'
import CapaLivro from './CapaLivro'
import Icone from './Icone'

// Convite no alto do Início, em dezembro e janeiro. Fechar esconde só neste
// aparelho; a retrospectiva continua em Perfil > Seu ano.

export default function CartaoRetrospectiva({ perfil, onAbrir }: { perfil: Perfil; onAbrir: () => void }) {
  const ano = anoDaRetrospectiva()
  const chave = `bereanos-streak-retrospectiva-fechada-${ano}-${perfil.id}`
  const [fechado, setFechado] = useState(() => { try { return localStorage.getItem(chave) === '1' } catch { return false } })
  const [resumo, setResumo] = useState<ResumoAno | null>(() => (ano ? resumoGuardado(perfil, ano) : null))

  useEffect(() => {
    if (!ano || fechado) return
    let vivo = true
    buscarResumoAno(perfil, ano).then((r) => { if (vivo) setResumo(r) }).catch(() => { /* sem internet: o convite fica para depois */ })
    return () => { vivo = false }
  }, [perfil.id, ano, fechado])

  if (!ano || fechado || !resumo?.livros.length) return null
  const capas = resumo.livros.slice(-3)
  const giro = capas.length === 1 ? [4] : capas.length === 2 ? [-7, 6] : [-12, -2, 8]

  return (
    <section aria-label={`Retrospectiva ${ano}`} className="relative overflow-hidden rounded-3xl bg-marinho text-bege ring-1 ring-dourado/30 animate-subir-suave"
      style={{ backgroundImage: 'radial-gradient(90% 120% at 100% 0%, rgba(184,145,47,.38) 0%, transparent 62%), linear-gradient(180deg, transparent 40%, rgba(0,0,0,.28))' }}>
      <button onClick={() => { setFechado(true); try { localStorage.setItem(chave, '1') } catch { /* ok */ } }} aria-label="Fechar o convite da retrospectiva"
        className="absolute top-1 right-1 z-20 w-11 h-11 flex items-center justify-center text-bege/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado rounded-full">
        <Icone nome="x" className="w-4 h-4" />
      </button>
      <div className="flex items-center gap-2 p-5">
        <div className="flex-1 min-w-0">
          <p className="text-sm text-[#D9B85C]">Seu ano no clube</p>
          <h2 className="font-serif text-[25px] min-[375px]:text-[27px] leading-[1.08] mt-1">Sua Retrospectiva <span className="tabular text-[#E6C873]">{ano}</span> chegou</h2>
          <p className="text-sm text-bege/75 mt-2">
            {resumo.paginas > 0 && `${contar(resumo.paginas, 'página', 'páginas')} em `}{contar(resumo.livros.length, 'livro', 'livros')}
          </p>
          {/* a área de toque é o cartão inteiro; sem efeito de escala no toque, que encolheria essa área */}
          <button onClick={onAbrir} className="mt-4 inline-flex items-center gap-2 rounded-full bg-dourado text-marinho font-semibold pl-5 pr-4 py-2.5 after:absolute after:inset-0 after:z-10 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bege">
            Abrir <Icone nome="seta-direita" className="w-4 h-4" traco={2} />
          </button>
        </div>
        <div className="relative w-[106px] h-[140px] shrink-0 mt-5" aria-hidden="true">
          {capas.map((l, i) => (
            <span key={l.id} className="absolute bottom-2 w-[68px] origin-bottom retro-leque" style={{ ['--giro' as string]: `${giro[i]}deg`, animationDelay: `${200 + i * 90}ms`, left: capas.length === 1 ? 19 : i * (36 / (capas.length - 1)) }}>
              <CapaLivro titulo={l.titulo} capa={l.capa} className="w-full shadow-lg shadow-black/50" />
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
