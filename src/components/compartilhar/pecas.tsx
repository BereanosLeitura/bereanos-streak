import Icone, { type NomeIcone } from '../Icone'
import { AJUSTE_PADRAO, type AjusteFoto, type FiltroFoto, type FundoCaber } from '../../lib/cartoes'

// Peças da tela Compartilhar: controles pequenos e o editor da foto.

const FILTROS: [FiltroFoto, string][] = [['original', 'Original'], ['pb', 'Preto e branco'], ['sepia', 'Sépia'], ['quente', 'Quente']]
const FUNDOS_CABER: [FundoCaber, string][] = [['desfocado', 'Desfocado'], ['marinho', 'Marinho'], ['bege', 'Bege'], ['preto', 'Preto']]

export function EditorFoto({ ajuste, onMudar, comEscurecer }: { ajuste: AjusteFoto; onMudar: (a: AjusteFoto) => void; comEscurecer: boolean }) {
  const mudar = (parcial: Partial<AjusteFoto>) => onMudar({ ...ajuste, ...parcial })
  const zoomPct = Math.round(ajuste.zoom * 100)
  return (
    <section className="cartao p-4 mt-3 space-y-4 animate-subir-suave" aria-label="Ajustar a foto">
      <div className="flex items-baseline justify-between">
        <h2 className="titulo-secao text-[17px]">Ajustar a foto</h2>
        <button onClick={() => onMudar({ ...AJUSTE_PADRAO })} className="botao-texto text-xs">Recomeçar</button>
      </div>

      <div>
        <div className="flex items-center justify-between text-sm text-texto/70 dark:text-bege/70 mb-1">
          <label htmlFor="zoom-foto">Zoom</label>
          <span className="tabular text-xs">{zoomPct}%</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => mudar({ zoom: Math.max(0.5, +(ajuste.zoom - 0.1).toFixed(2)) })} className="chip w-10" aria-label="Diminuir zoom">−</button>
          <input id="zoom-foto" type="range" min={0.5} max={4} step={0.05} value={ajuste.zoom}
            onChange={(e) => mudar({ zoom: Number(e.target.value) })} className="flex-1 accent-[#B8912F]" />
          <button onClick={() => mudar({ zoom: Math.min(4, +(ajuste.zoom + 0.1).toFixed(2)) })} className="chip w-10" aria-label="Aumentar zoom">+</button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => mudar({ rot: (((ajuste.rot + 90) % 360) as AjusteFoto['rot']) })} className="chip">Girar 90°</button>
        <button onClick={() => mudar({ espelhar: !ajuste.espelhar })} aria-pressed={ajuste.espelhar} className={`chip ${ajuste.espelhar ? 'chip-ativo' : ''}`}>Espelhar</button>
        <button onClick={() => mudar({ dx: 0, dy: 0 })} className="chip">Centralizar</button>
      </div>

      <div>
        <p className="text-sm text-texto/70 dark:text-bege/70 mb-1.5">Enquadramento</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => mudar({ modo: 'preencher', zoom: 1, dx: 0, dy: 0 })} aria-pressed={ajuste.modo === 'preencher'} className={`chip ${ajuste.modo === 'preencher' ? 'chip-ativo' : ''}`}>Preencher</button>
          <button onClick={() => mudar({ modo: 'caber', zoom: 1, dx: 0, dy: 0 })} aria-pressed={ajuste.modo === 'caber'} className={`chip ${ajuste.modo === 'caber' ? 'chip-ativo' : ''}`}>Caber inteira</button>
        </div>
        {ajuste.modo === 'caber' && (
          <div className="flex flex-wrap gap-2 mt-2">
            <span className="text-xs text-texto/65 dark:text-bege/55 self-center mr-1">Fundo:</span>
            {FUNDOS_CABER.map(([id, nome]) => (
              <button key={id} onClick={() => mudar({ fundo: id })} aria-pressed={ajuste.fundo === id} className={`chip ${ajuste.fundo === id ? 'chip-ativo' : ''}`}>{nome}</button>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="text-sm text-texto/70 dark:text-bege/70 mb-1.5">Filtro</p>
        <div className="flex flex-wrap gap-2">
          {FILTROS.map(([id, nome]) => (
            <button key={id} onClick={() => mudar({ filtro: id })} aria-pressed={ajuste.filtro === id} className={`chip ${ajuste.filtro === id ? 'chip-ativo' : ''}`}>{nome}</button>
          ))}
        </div>
      </div>

      {comEscurecer && (
        <div>
          <div className="flex items-center justify-between text-sm text-texto/70 dark:text-bege/70 mb-1">
            <label htmlFor="escurecer-foto">Escurecimento</label>
            <span className="tabular text-xs">{ajuste.escurecer}%</span>
          </div>
          <input id="escurecer-foto" type="range" min={0} max={100} step={5} value={ajuste.escurecer}
            onChange={(e) => mudar({ escurecer: Number(e.target.value) })} className="w-full accent-[#B8912F]" />
          <p className="text-xs text-texto/65 dark:text-bege/55 mt-1">Mais escuro deixa o texto mais fácil de ler sobre a foto.</p>
        </div>
      )}
    </section>
  )
}

export function Segmentado<T extends string>({ valor, opcoes, onMudar, className = '' }: { valor: T; opcoes: [T, string][]; onMudar: (v: T) => void; className?: string }) {
  return (
    <div className={`grid p-1 rounded-xl bg-marinho/[0.06] dark:bg-bege/[0.06] ${className}`} style={{ gridTemplateColumns: `repeat(${opcoes.length}, 1fr)` }} role="tablist">
      {opcoes.map(([v, rotulo]) => (
        <button key={v} role="tab" aria-selected={valor === v} onClick={() => onMudar(v)}
          className={`rounded-lg py-2 text-sm font-semibold transition-colors ${valor === v ? 'bg-folha dark:bg-noite-cartao text-marinho dark:text-bege shadow-sm' : 'text-texto/65 dark:text-bege/55'}`}>
          {rotulo}
        </button>
      ))}
    </div>
  )
}

export function Alternar({ ligado, onMudar, titulo, detalhe }: { ligado: boolean; onMudar: (v: boolean) => void; titulo: string; detalhe: string }) {
  return (
    <button onClick={() => onMudar(!ligado)} role="switch" aria-checked={ligado} className="w-full flex items-center gap-3 text-left">
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium text-marinho dark:text-bege">{titulo}</span>
        <span className="block text-xs text-texto/65 dark:text-bege/55 truncate">{detalhe}</span>
      </span>
      <span className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${ligado ? 'bg-dourado' : 'bg-marinho/20 dark:bg-bege/20'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${ligado ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

export function Girando() {
  return <span className="absolute top-3 right-3 w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
}

export function BotaoAcao({ icone, rotulo, onClick, desativado }: { icone: NomeIcone; rotulo: string; onClick: () => void; desativado?: boolean }) {
  return (
    <button onClick={onClick} disabled={desativado}
      className="rounded-xl border border-marinho/15 dark:border-bege/15 py-2.5 flex flex-col items-center gap-1 text-xs font-semibold text-marinho dark:text-bege hover:border-dourado disabled:opacity-40 transition-colors">
      <Icone nome={icone} className="w-5 h-5" />
      {rotulo}
    </button>
  )
}
