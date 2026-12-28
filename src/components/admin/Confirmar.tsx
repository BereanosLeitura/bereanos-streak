// Pergunta antes de uma ação que mexe com outra pessoa. Abre no próprio lugar do
// botão, com o que vai acontecer escrito, e o "Cancelar" vem primeiro.

interface Props {
  texto: string
  acao: string
  ocupado?: boolean
  perigo?: boolean
  onConfirmar: () => void
  onCancelar: () => void
}

export default function Confirmar({ texto, acao, ocupado = false, perigo = false, onConfirmar, onCancelar }: Props) {
  return (
    <div role="alertdialog" aria-label={acao} className="rounded-xl border border-dourado/50 bg-dourado/[0.08] p-3.5 animate-subir-suave">
      <p className="text-sm leading-relaxed text-marinho dark:text-bege">{texto}</p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <button autoFocus onClick={onCancelar} disabled={ocupado} className="botao-secundario !py-2.5 text-sm">Cancelar</button>
        <button onClick={onConfirmar} disabled={ocupado}
          className={perigo ? 'rounded-xl bg-red-700 text-white py-2.5 text-sm font-semibold active:scale-[0.985] disabled:opacity-50 transition-transform' : 'botao-primario !py-2.5 text-sm'}>
          {ocupado ? 'Aguarde…' : acao}
        </button>
      </div>
    </div>
  )
}
