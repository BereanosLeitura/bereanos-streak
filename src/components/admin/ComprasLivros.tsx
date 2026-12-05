import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { dataLocal } from '../../lib/regras'
import { formatarData } from '../../lib/estatisticas'
import { useAviso } from '../Toast'
import Icone from '../Icone'
import Avatar from '../Avatar'
import {
  FORMAS, centavosDe, compraDe, lembrete, mapaDeCompras, membrosDoLivro, pendenciasAntigas, reais, resumoCompras, valorDe,
  type Compra, type LivroCompra, type MembroCompra
} from '../../lib/compras'

// Compra dos livros físicos: o admin compra para todos e anota quem já pagou,
// quem não precisou e a quem já entregou. Só o admin vê (RLS da 0027).

const CHAVE_PIX = 'bereanos-streak-chave-pix'

export default function ComprasLivros({ adminId }: { adminId: string }) {
  const [livros, setLivros] = useState<LivroCompra[] | null>(null)
  const [membros, setMembros] = useState<MembroCompra[]>([])
  const [compras, setCompras] = useState<Compra[]>([])
  const [semTabela, setSemTabela] = useState(false)
  const [livroId, setLivroId] = useState<string | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [lembreteDe, setLembreteDe] = useState<string | null>(null)
  const [pix, setPix] = useState(() => { try { return localStorage.getItem(CHAVE_PIX) ?? '' } catch { return '' } })
  const avisar = useAviso()

  async function carregar() {
    const [l, m, c] = await Promise.all([
      supabase.from('livros').select('id, titulo, status, ciclo_fim, preco_centavos, created_at').order('created_at', { ascending: false }),
      supabase.from('perfis').select('id, nome_exibicao, created_at').order('nome_exibicao'),
      supabase.from('compras_livro').select('livro_id, membro_id, situacao, valor_centavos, pago_em, forma, entregue, observacao')
    ])
    if (l.error || c.error) { setSemTabela(true); setLivros([]); return }
    setSemTabela(false)
    const ls = (l.data ?? []) as LivroCompra[]
    setLivros(ls)
    setMembros(((m.data ?? []) as { id: string; nome_exibicao: string; created_at: string }[]).map((x) => ({ id: x.id, nome: x.nome_exibicao, created_at: x.created_at })))
    setCompras((c.data ?? []) as Compra[])
    setLivroId((atual) => atual ?? ls.find((x) => x.status === 'ativo')?.id ?? ls[0]?.id ?? null)
  }
  useEffect(() => { carregar() }, [])
  useEffect(() => { try { localStorage.setItem(CHAVE_PIX, pix) } catch { /* ok */ } }, [pix])

  const mapa = useMemo(() => mapaDeCompras(compras), [compras])
  const livro = livros?.find((l) => l.id === livroId) ?? null
  const lista = livro ? membrosDoLivro(livro, membros, mapa) : []
  const resumo = livro ? resumoCompras(livro, membros, mapa) : null
  const antigas = useMemo(() => (livros ? pendenciasAntigas(livros, membros, mapa) : []), [livros, membros, mapa])

  /** Salva a linha da pessoa (otimista: a tela muda na hora e volta se der erro). */
  async function salvar(membroId: string, campos: Partial<Compra>, msg?: string) {
    if (!livro) return
    const antes = compras
    const nova = { ...compraDe(mapa, livro.id, membroId), ...campos }
    setCompras((l) => [...l.filter((x) => !(x.livro_id === livro.id && x.membro_id === membroId)), nova])
    const { error } = await supabase.from('compras_livro').upsert(
      { ...nova, atualizado_em: new Date().toISOString(), atualizado_por: adminId },
      { onConflict: 'livro_id,membro_id' }
    )
    if (error) { setCompras(antes); return avisar('Não foi possível salvar', 'erro') }
    if (msg) avisar(msg)
  }

  function alternarPago(m: MembroCompra) {
    const c = compraDe(mapa, livro!.id, m.id)
    if (c.situacao === 'pago') return salvar(m.id, { situacao: 'devendo', pago_em: null, forma: null }, `${m.nome}: voltou para "falta pagar"`)
    // a forma usada por último costuma se repetir
    const ultimaForma = [...compras].reverse().find((x) => x.forma)?.forma ?? 'pix'
    salvar(m.id, { situacao: 'pago', pago_em: dataLocal(new Date()), forma: c.forma ?? ultimaForma }, `${m.nome}: pago`)
  }

  async function salvarPreco(texto: string) {
    if (!livro) return
    const v = centavosDe(texto)
    if (v === livro.preco_centavos) return
    const { error } = await supabase.from('livros').update({ preco_centavos: v }).eq('id', livro.id)
    if (error) return avisar('Não foi possível salvar o valor', 'erro')
    setLivros((ls) => ls?.map((l) => (l.id === livro.id ? { ...l, preco_centavos: v } : l)) ?? null)
    avisar(v === null ? 'Valor do livro apagado' : `Valor do livro: ${reais(v)}`)
  }

  async function copiar(texto: string) {
    try { await navigator.clipboard.writeText(texto); avisar('Lembrete copiado. Cole no privado da pessoa.') } catch { avisar('Não foi possível copiar', 'erro') }
  }

  if (livros === null) return <div className="max-w-md mx-auto px-5 mt-6 space-y-3"><div className="esqueleto h-28" /><div className="esqueleto h-48" /></div>

  if (semTabela) {
    return (
      <div className="max-w-md mx-auto px-5 mt-6">
        <div className="cartao p-5">
          <h2 className="titulo-secao">Compra dos livros</h2>
          <p className="legenda mt-2">Para usar esta parte, rode a migração <span className="font-semibold">0027_compras_dos_livros.sql</span> no SQL Editor do Supabase e abra esta aba de novo.</p>
        </div>
      </div>
    )
  }
  if (!livro) return <div className="max-w-md mx-auto px-5 mt-6"><p className="cartao p-5 legenda">Cadastre um livro do ciclo para controlar as compras.</p></div>

  return (
    <div className="max-w-md mx-auto px-5 mt-6 space-y-4">
      <div className="cartao p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="titulo-secao">Compra dos livros</h2>
          <span className="text-[11px] text-texto/60 dark:text-bege/50 flex items-center gap-1"><Icone nome="cadeado" className="w-3.5 h-3.5" /> só você vê</span>
        </div>
        <label className="block mt-3">
          <span className="rotulo">Livro</span>
          <select value={livro.id} onChange={(e) => { setLivroId(e.target.value); setAberto(null); setLembreteDe(null) }} className="campo">
            {livros.map((l) => <option key={l.id} value={l.id}>{l.titulo}{l.status === 'ativo' ? ' (ciclo atual)' : ''}</option>)}
          </select>
        </label>
        <label className="block mt-3">
          <span className="rotulo">Valor do livro</span>
          <input key={livro.id} defaultValue={livro.preco_centavos === null ? '' : reais(livro.preco_centavos)} inputMode="decimal" placeholder="Ex.: 45,90"
            onBlur={(e) => { salvarPreco(e.target.value); const v = centavosDe(e.target.value); e.target.value = v === null ? '' : reais(v) }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className="campo" />
        </label>

        {resumo && (
          <dl className="grid grid-cols-3 gap-2 mt-4 text-center">
            {([
              [String(resumo.pagaram), resumo.pagaram === 1 ? 'pagou' : 'pagaram'],
              [String(resumo.faltam), resumo.faltam === 1 ? 'falta' : 'faltam'],
              [String(resumo.entregues), resumo.entregues === 1 ? 'entregue' : 'entregues']
            ] as [string, string][]).map(([v, r]) => (
              <div key={r} className="rounded-xl bg-marinho/[0.04] dark:bg-bege/[0.05] py-2.5">
                <dd className="font-serif text-2xl tabular text-marinho dark:text-bege leading-none">{v}</dd>
                <dt className="text-[11px] text-texto/65 dark:text-bege/55 mt-1">{r}</dt>
              </div>
            ))}
          </dl>
        )}
        {resumo && livro.preco_centavos !== null && (
          <p className="text-sm text-center mt-3 text-texto/75 dark:text-bege/70">
            <span className="font-semibold text-marinho dark:text-bege">{reais(resumo.aReceber)}</span> a receber · {reais(resumo.recebido)} recebido
            {resumo.naoPrecisam > 0 && <span className="block text-xs text-texto/60 dark:text-bege/50">{resumo.naoPrecisam === 1 ? '1 pessoa não precisou do livro' : `${resumo.naoPrecisam} pessoas não precisaram do livro`}</span>}
          </p>
        )}
        {livro.preco_centavos === null && <p className="text-xs text-dourado-escuro dark:text-dourado mt-3">Informe o valor para ver o total a receber e montar os lembretes.</p>}
      </div>

      <ul className="cartao divide-y divide-marinho/[0.07] dark:divide-bege/[0.07]">
        {lista.map((m) => {
          const c = compraDe(mapa, livro.id, m.id)
          const pago = c.situacao === 'pago'
          const fora = c.situacao === 'nao_precisa'
          const valor = valorDe(c, livro)
          return (
            <li key={m.id} className="px-4 py-3">
              <div className="flex items-center gap-3">
                <button onClick={() => { setAberto(aberto === m.id ? null : m.id); setLembreteDe(null) }} aria-expanded={aberto === m.id} className="flex-1 min-w-0 flex items-center gap-3 text-left">
                  <Avatar nome={m.nome} id={m.id} tamanho={32} />
                  <span className="min-w-0">
                    <span className={`block text-[15px] truncate ${fora ? 'text-texto/55 dark:text-bege/45 line-through' : 'text-marinho dark:text-bege'}`}>{m.nome}</span>
                    <span className="block text-xs text-texto/65 dark:text-bege/55 truncate">
                      {fora ? 'não precisa do livro' : pago
                        ? `pago${c.pago_em ? ` em ${formatarData(c.pago_em)}` : ''}${c.forma ? `, ${FORMAS.find(([f]) => f === c.forma)?.[1].toLowerCase()}` : ''}`
                        : `falta pagar${valor ? ` ${reais(valor)}` : ''}`}
                    </span>
                  </span>
                </button>
                {!fora && (
                  <>
                    <button onClick={() => alternarPago(m)} aria-pressed={pago}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${pago ? 'border-dourado bg-dourado text-marinho' : 'border-marinho/20 dark:border-bege/20 text-marinho dark:text-bege'}`}>
                      {pago ? '✓ Pago' : 'Pago'}
                    </button>
                    <button onClick={() => salvar(m.id, { entregue: !c.entregue })} aria-pressed={c.entregue} aria-label={c.entregue ? `Livro entregue a ${m.nome}` : `Marcar livro entregue a ${m.nome}`} title="Livro entregue"
                      className={`rounded-full border p-1.5 transition-colors ${c.entregue ? 'border-dourado bg-dourado/15 text-dourado-escuro dark:text-dourado' : 'border-marinho/20 dark:border-bege/20 text-texto/45 dark:text-bege/40'}`}>
                      <Icone nome="livro" className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {aberto === m.id && (
                <div className="mt-3 pl-11 space-y-3 animate-subir-suave">
                  {pago && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-texto/65 dark:text-bege/55">Data
                        <input type="date" value={c.pago_em ?? ''} max={dataLocal(new Date())} onChange={(e) => salvar(m.id, { pago_em: e.target.value || null })} className="campo !py-1.5 mt-1" />
                      </label>
                      <label className="text-xs text-texto/65 dark:text-bege/55">Forma
                        <select value={c.forma ?? ''} onChange={(e) => salvar(m.id, { forma: (e.target.value || null) as Compra['forma'] })} className="campo !py-1.5 mt-1">
                          <option value="">—</option>
                          {FORMAS.map(([f, r]) => <option key={f} value={f}>{r}</option>)}
                        </select>
                      </label>
                    </div>
                  )}
                  {!fora && (
                    <label className="block text-xs text-texto/65 dark:text-bege/55">Valor para esta pessoa
                      <input key={`${m.id}-${c.valor_centavos}`} defaultValue={c.valor_centavos === null ? '' : reais(c.valor_centavos)} inputMode="decimal"
                        placeholder={livro.preco_centavos === null ? 'Ex.: 45,90' : `${reais(livro.preco_centavos)} (o do livro)`}
                        onBlur={(e) => { const v = centavosDe(e.target.value); if (v !== c.valor_centavos) salvar(m.id, { valor_centavos: v }) }}
                        className="campo !py-1.5 mt-1" />
                    </label>
                  )}
                  <label className="block text-xs text-texto/65 dark:text-bege/55">Observação
                    <input key={`${m.id}-obs-${c.observacao}`} defaultValue={c.observacao ?? ''} maxLength={200} placeholder="Ex.: pagou metade, o resto no encontro"
                      onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== c.observacao) salvar(m.id, { observacao: v }) }}
                      className="campo !py-1.5 mt-1" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {!pago && !fora && (
                      <button onClick={() => setLembreteDe(lembreteDe === m.id ? null : m.id)} className="chip text-[13px]">Lembrete</button>
                    )}
                    <button onClick={() => salvar(m.id, fora ? { situacao: 'devendo' } : { situacao: 'nao_precisa', pago_em: null, forma: null }, fora ? `${m.nome} voltou para a conta` : `${m.nome}: não precisa do livro`)}
                      className="chip text-[13px]">{fora ? 'Precisa do livro' : 'Não precisa do livro'}</button>
                  </div>
                  {lembreteDe === m.id && (
                    <Lembrete texto={lembrete(m.nome, [{ titulo: livro.titulo, valor }], pix)} pix={pix} onPix={setPix} onCopiar={copiar} />
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {antigas.length > 0 && (
        <div className="cartao p-5">
          <h2 className="titulo-secao">Pendências de ciclos anteriores</h2>
          <p className="legenda mt-1">Só livros com valor informado entram aqui.</p>
          <ul className="mt-3 divide-y divide-marinho/[0.07] dark:divide-bege/[0.07]">
            {antigas.map((p) => (
              <li key={p.membro.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[15px] text-marinho dark:text-bege">{p.membro.nome}</span>
                  <span className="font-semibold tabular text-marinho dark:text-bege">{reais(p.total)}</span>
                </div>
                <p className="text-xs text-texto/65 dark:text-bege/55">{p.livros.map((l) => `${l.titulo} (${reais(l.valor)})`).join(', ')}</p>
                <button onClick={() => setLembreteDe(lembreteDe === `antigo-${p.membro.id}` ? null : `antigo-${p.membro.id}`)} className="botao-texto mt-1">Lembrete</button>
                {lembreteDe === `antigo-${p.membro.id}` && (
                  <Lembrete texto={lembrete(p.membro.nome, p.livros.map((l) => ({ titulo: l.titulo, valor: l.valor })), pix)} pix={pix} onPix={setPix} onCopiar={copiar} />
                )}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-texto/60 dark:text-bege/50 mt-2">Para marcar como pago, escolha o livro no topo.</p>
        </div>
      )}
    </div>
  )
}

function Lembrete({ texto, pix, onPix, onCopiar }: { texto: string; pix: string; onPix: (v: string) => void; onCopiar: (t: string) => void }) {
  return (
    <div className="rounded-xl bg-marinho/[0.04] dark:bg-bege/[0.05] p-3 space-y-2 animate-subir-suave">
      <p className="text-sm whitespace-pre-wrap text-texto dark:text-bege">{texto}</p>
      <input value={pix} onChange={(e) => onPix(e.target.value)} maxLength={80} placeholder="Sua chave Pix (opcional, fica só neste aparelho)" className="campo !py-1.5 text-sm" />
      <div className="flex gap-3">
        <button onClick={() => onCopiar(texto)} className="botao-texto flex items-center gap-1"><Icone nome="copiar" className="w-4 h-4" /> Copiar</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener" className="botao-texto flex items-center gap-1"><Icone nome="whatsapp" className="w-4 h-4" /> Abrir no WhatsApp</a>
      </div>
    </div>
  )
}
