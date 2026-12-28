import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Perfil } from '../lib/supabase'
import { contar } from '../lib/estatisticas'
import { entreAspas, juntarNomes } from '../lib/regras'
import { anoDaRetrospectiva, type LivroRetro, type ResumoAno } from '../lib/retrospectiva'
import { buscarExtras, buscarResumoAno, resumoGuardado, type Extras } from '../lib/buscarRetrospectiva'
import { desenharRetrospectiva } from '../lib/cartaoRetrospectiva'
import { canvasParaArquivo } from '../lib/cartoes'
import { useCorDaCapa } from '../lib/corCapa'
import { efeitosAtivos } from '../lib/preferencias'
import { reduzirMovimento, useNumeroAnimado } from '../components/BarraBrilho'
import { useAviso } from '../components/Toast'
import CapaLivro from '../components/CapaLivro'
import Icone from '../components/Icone'
import Logo from '../components/Logo'

// Retrospectiva do ano em telas, como um story: toque à direita avança, à
// esquerda volta, segurar pausa. Telas sem dados não entram.

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const TIPOS: Record<string, [string, string]> = {
  trecho: ['trecho', 'trechos'], reflexao: ['reflexão', 'reflexões'], pergunta: ['pergunta', 'perguntas'], aplicacao: ['aplicação', 'aplicações']
}
const DURACAO = 9000

type Fundo = 'marinho' | 'bege' | 'noite'
interface Tela { id: string; nome: string; fundo: Fundo; corpo: ReactNode }
const FUNDOS: Record<Fundo, string> = { marinho: 'bg-marinho text-bege', bege: 'bg-bege text-texto', noite: 'bg-[#141414] text-bege' }

const nomeDeArquivo = (t: string) => t.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, (x) => (/\s/.test(x) ? '-' : '')).toLowerCase() || 'membro'
const paginas = (n: number) => contar(n, 'página', 'páginas')
const Entra = ({ atraso = 0, className = '', children }: { atraso?: number; className?: string; children: ReactNode }) => (
  <div className={`animate-subir-suave ${className}`} style={{ animationDelay: `${atraso}ms` }}>{children}</div>
)

export default function Retrospectiva({ perfil, anoEscolhido, onFechar }: { perfil: Perfil; anoEscolhido?: number; onFechar: () => void }) {
  const ano = anoEscolhido ?? anoDaRetrospectiva() ?? new Date().getFullYear()
  const [resumo, setResumo] = useState<ResumoAno | null>(() => resumoGuardado(perfil, ano))
  const [extras, setExtras] = useState<Extras | null>(null)
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [atual, setAtual] = useState('abertura') // pelo nome: telas que chegam depois não mudam a tela aberta
  const [pausado, setPausado] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const apertou = useRef(0)
  const [anda] = useState(() => !reduzirMovimento() && efeitosAtivos())

  useEffect(() => {
    let vivo = true
    setErro(false)
    if (!resumo) buscarResumoAno(perfil, ano).then((r) => { if (vivo) setResumo(r) }).catch(() => { if (vivo) setErro(true) })
    // só completa as telas do meio: se demorar ou falhar, o resto funciona igual
    buscarExtras(perfil, ano).then((e) => { if (vivo) setExtras(e) }).catch(() => { if (vivo) setExtras({ notas: null, leitores: {} }) })
    return () => { vivo = false }
  }, [perfil.id, ano, tentativa])

  const telas = useMemo(() => (resumo?.livros.length ? montarTelas(resumo, extras, perfil.nome_exibicao) : []), [resumo, extras])
  const total = telas.length
  const i = Math.max(0, telas.findIndex((t) => t.id === atual))
  const ir = (passo: number) => { const t = telas[i + passo]; if (t) setAtual(t.id) }

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const rolagem = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    caixa.current?.focus()
    return () => { document.body.style.overflow = rolagem; antes?.focus?.() }
  }, [])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar()
      else if (e.key === 'ArrowRight') ir(1)
      else if (e.key === 'ArrowLeft') ir(-1)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [telas, i, onFechar])

  const tela = telas[i]
  const claro = tela?.fundo === 'bege'
  // a capa espera o "Começar" e o resumo final não sai sozinho da tela
  const corre = anda && i > 0 && i < total - 1
  const zona = (passo: number) => ({
    onPointerDown: () => { apertou.current = Date.now(); setPausado(true) },
    onPointerUp: () => setPausado(false),
    onPointerCancel: () => setPausado(false),
    onPointerLeave: () => setPausado(false),
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: (e: { detail: number }) => { if (e.detail === 0 || Date.now() - apertou.current < 350) ir(passo) }
  })

  return createPortal(
    <div ref={caixa} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Retrospectiva ${ano}`}
      className={`fixed inset-0 z-[75] overflow-hidden outline-none transition-colors duration-500 ${FUNDOS[tela?.fundo ?? 'marinho']}`}>
      {!claro && <div className="absolute inset-0" style={{ background: 'radial-gradient(95% 60% at 100% 0%, rgba(184,145,47,.3) 0%, transparent 100%)' }} aria-hidden="true" />}
      {tela && (
        <>
          <div key={tela.id} className="absolute inset-0">{tela.corpo}</div>
          <button {...zona(-1)} aria-label="Tela anterior" disabled={i === 0} className="absolute inset-y-0 left-0 w-[32%] z-10 select-none touch-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dourado" />
          <button {...zona(1)} aria-label="Próxima tela" disabled={i === total - 1} className="absolute inset-y-0 right-0 w-[68%] z-10 select-none touch-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dourado" />
        </>
      )}

      <div className="absolute inset-x-0 top-0 z-20 max-w-md mx-auto px-4 pt-[max(12px,env(safe-area-inset-top))] pointer-events-none">
        {total > 0 && (
          <div className="flex gap-1.5" role="img" aria-label={`Tela ${i + 1} de ${total}`}>
            {telas.map((t, k) => (
              <span key={t.id} className={`h-[3px] flex-1 rounded-full overflow-hidden ${claro ? 'bg-marinho/20' : 'bg-bege/25'}`}>
                <span onAnimationEnd={() => { if (k === i && corre) ir(1) }}
                  className={`block h-full rounded-full origin-left ${claro ? 'bg-marinho' : 'bg-bege'} ${k > i ? 'scale-x-0' : ''} ${k === i && corre ? 'retro-anda' : ''}`}
                  style={k === i && corre ? { animationDuration: `${DURACAO}ms`, animationPlayState: pausado ? 'paused' : 'running' } : undefined} />
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between h-12 mt-1.5">
          <p className={`text-sm ${claro ? 'text-dourado-escuro' : 'text-[#D9B85C]'}`}>{tela?.nome}</p>
          <button onClick={onFechar} aria-label="Fechar a retrospectiva" className="pointer-events-auto w-11 h-11 -mr-2 flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado">
            <Icone nome="x" />
          </button>
        </div>
      </div>

      {i === 0 && total > 0 && (
        <div className="absolute inset-x-0 bottom-0 z-20 max-w-md mx-auto px-7 pb-[max(28px,env(safe-area-inset-bottom))] pointer-events-none">
          <button onClick={() => ir(1)} className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full bg-dourado text-marinho font-semibold text-lg pl-7 pr-6 py-3.5 active:scale-[0.97] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bege">
            Começar <Icone nome="seta-direita" traco={2} />
          </button>
          <p className="text-sm text-bege/75 mt-3">Toque para avançar, segure para pausar.</p>
        </div>
      )}

      {!total && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center">
          {resumo ? (
            <p className="font-serif text-2xl max-w-xs">Ainda não há leitura sua registrada em {ano}.</p>
          ) : erro ? (
            <>
              <p className="font-serif text-2xl max-w-xs">Não consegui buscar suas leituras</p>
              <p className="text-bege/75 mt-2">Confira a internet e tente de novo.</p>
              <button onClick={() => setTentativa((t) => t + 1)} className="mt-6 rounded-full bg-dourado text-marinho font-semibold px-6 py-3">Tentar de novo</button>
            </>
          ) : <span className="w-10 h-10 rounded-full border-2 border-dourado/25 border-t-dourado animate-spin" role="status" aria-label="Carregando" />}
        </div>
      )}
    </div>,
    document.body
  )
}

function montarTelas(r: ResumoAno, extras: Extras | null, nome: string): Tela[] {
  const telas: Tela[] = [{ id: 'abertura', nome: '', fundo: 'marinho', corpo: <Abertura r={r} nome={nome} /> }]
  if (r.paginas > 0) telas.push({ id: 'paginas', nome: 'Suas páginas', fundo: 'marinho', corpo: <Paginas r={r} /> })
  if (r.porMes.filter((p) => p > 0).length > 1) telas.push({ id: 'meses', nome: 'Mês a mês', fundo: 'bege', corpo: <Meses r={r} /> })
  telas.push({ id: 'estante', nome: 'Sua estante', fundo: 'bege', corpo: <Estante r={r} /> })
  if (r.livroDoAno && r.livros.length > 1) telas.push({ id: 'livro', nome: 'Seu livro do ano', fundo: 'noite', corpo: <LivroDoAno l={r.livroDoAno} leitores={extras?.leitores[r.livroDoAno.id] ?? 0} /> })
  if (r.autores.length > 1) telas.push({ id: 'autores', nome: 'Seus autores', fundo: 'bege', corpo: <Autores r={r} /> })
  if (extras?.notas?.total) telas.push({ id: 'notas', nome: 'Suas anotações', fundo: 'marinho', corpo: <Notas notas={extras.notas} /> })
  telas.push({ id: 'resumo', nome: 'Seu resumo', fundo: 'bege', corpo: <Resumo r={r} nome={nome} /> })
  return telas
}

/** Coluna central das telas; os toques passam para as zonas de avançar e voltar. */
function Quadro({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`relative h-full max-w-md mx-auto px-7 pt-20 pb-8 flex flex-col justify-center ${className}`}>{children}</div>
}

function Abertura({ r, nome }: { r: ResumoAno; nome: string }) {
  const parede = Array.from({ length: 16 }, (_, k) => r.livros[(k + Math.floor(k / 4) * 2) % r.livros.length])
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-[68%] overflow-hidden" aria-hidden="true">
        <div className="absolute left-1/2 -top-10 w-[560px] grid grid-cols-4 gap-3 retro-mural">
          {parede.map((l, k) => (
            <div key={k} className={`relative ${k % 2 ? 'top-8' : ''}`}>
              <Entra atraso={(k % 4) * 90 + Math.floor(k / 4) * 130}><CapaLivro titulo={l.titulo} capa={l.capa} className="block w-full" /></Entra>
            </div>
          ))}
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-marinho/55 via-marinho/60 to-marinho" />
      </div>
      {/* fita marcadora: presa no alto da tela, termina antes do emblema */}
      <div className="absolute inset-x-0 top-0 max-w-md mx-auto px-7 pointer-events-none" aria-hidden="true">
        <div className="retro-fita w-10 -mt-3" style={{ height: 'clamp(84px, calc(100vh - 530px), 340px)' }}>
          <div className="fita h-full w-full" />
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 max-w-md mx-auto px-7 pb-[9.5rem]">
        <Entra><Logo versao="simbolo" sempre="branco" className="h-14" /></Entra>
        <Entra atraso={120}><p className="text-lg text-bege/85 mt-5">{nome}, este foi o seu ano</p></Entra>
        <Entra atraso={220}>
          <h1 className="font-serif text-[52px] leading-none mt-2">Retrospectiva
            <span className="block tabular text-[118px] leading-[0.92] text-[#E6C873]">{r.ano}</span>
          </h1>
        </Entra>
        <Entra atraso={340}><p className="text-bege/80 mt-3 text-balance">As páginas que você leu com o clube, livro a livro.</p></Entra>
      </div>
    </>
  )
}

function Paginas({ r }: { r: ResumoAno }) {
  const n = useNumeroAnimado(r.paginas, 1600)
  const meses = r.porMes.filter((p) => p > 0).length
  return (
    <Quadro>
      <p className="text-xl text-bege/85">Em {r.ano}, você leu</p>
      <p className="font-serif tabular leading-[0.9] mt-3 text-[#E6C873]" style={{ fontSize: r.paginas > 9999 ? 104 : 136 }}>{n.toLocaleString('pt-BR')}</p>
      <p className="font-serif text-[40px] leading-none mt-1">{r.paginas === 1 ? 'página' : 'páginas'}</p>
      <Entra atraso={900} className="mt-9 pt-6 border-t border-dourado/40">
        <p className="text-lg leading-snug text-bege/90">
          {meses > 1
            ? <>Foram {meses} meses com leitura, em média <strong className="font-semibold text-bege">{paginas(r.paginas / meses)}</strong> em cada um.</>
            : 'Uma página de cada vez, no seu ritmo.'}
        </p>
      </Entra>
      <Pilha livros={r.livros.filter((l) => l.paginas > 0)} />
    </Quadro>
  )
}

/** Os livros do ano empilhados: a grossura de cada lombada são as páginas lidas. */
function Pilha({ livros }: { livros: LivroRetro[] }) {
  const mostra = livros.slice(-7)
  const soma = mostra.reduce((a, l) => a + l.paginas, 0)
  return (
    <div className="mt-8" aria-hidden="true">
      <div className="flex flex-col-reverse items-center" style={{ height: `clamp(${mostra.length * 24}px, ${Math.round(soma * 0.32)}px, 30vh)` }}>
        {mostra.map((l, k) => <Lombada key={l.id} l={l} k={k} />)}
      </div>
      <div className="h-[3px] rounded-full bg-dourado/70" />
    </div>
  )
}

function Lombada({ l, k }: { l: LivroRetro; k: number }) {
  const cor = useCorDaCapa(l.capa)?.replace('26%', '35%') ?? '#7A6028'
  return (
    <div className="retro-pousa w-full flex justify-center min-h-[24px]" style={{ flex: `${l.paginas} 1 0`, animationDelay: `${250 + k * 230}ms` }}>
      <div className="h-full flex items-center gap-3 px-3 rounded-[4px] border-b border-black/30 transition-colors duration-500"
        style={{ width: `${[94, 86, 91, 82, 88][k % 5]}%`, marginLeft: [0, 14, -10, 8, -14][k % 5], backgroundColor: cor, backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,.16), transparent 30%, rgba(0,0,0,.22))' }}>
        <span className="self-stretch w-[3px] bg-[#E6C873]/80" />
        <span className="flex-1 min-w-0 truncate font-serif text-[15px] leading-none pb-px text-bege">{l.titulo}</span>
        <span className="self-stretch w-[3px] bg-[#E6C873]/80" />
      </div>
    </div>
  )
}

function Meses({ r }: { r: ResumoAno }) {
  const primeiro = r.porMes.findIndex((p) => p > 0)
  const ultimo = 11 - [...r.porMes].reverse().findIndex((p) => p > 0)
  const maior = Math.max(...r.porMes)
  const m = r.melhorMes ?? 0
  const comCapas = ultimo - primeiro < 7 // o ano inteiro não caberia com as capas
  return (
    <Quadro>
      <h2 className="font-serif text-[40px] leading-[1.05] text-marinho"><span className="first-letter:uppercase inline-block">{MESES[m]}</span> foi o seu mês mais forte</h2>
      <p className="text-lg text-texto/80 mt-3">{paginas(r.porMes[m])} lidas em um só mês.</p>
      <ol className={comCapas ? 'mt-7 space-y-2' : 'mt-7 space-y-1.5'}>
        {r.porMes.slice(primeiro, ultimo + 1).map((p, k) => {
          const mes = primeiro + k
          return (
            <li key={mes} className="grid items-center gap-2.5" style={{ gridTemplateColumns: comCapas ? '82px 28px 1fr 40px' : '82px 1fr 40px' }}>
              <span className={`first-letter:uppercase ${mes === m ? 'font-semibold text-marinho' : 'text-texto/75'}`}>{MESES[mes]}</span>
              {comCapas && (
                <span className="h-[42px]">
                  {r.livros.filter((l) => l.id === r.livrosDoMes[mes][0]).map((l) => <CapaLivro key={l.id} titulo={l.titulo} capa={l.capa} mini className="flex w-7 h-[42px] shadow shadow-marinho/30 animate-subir-suave" />)}
                </span>
              )}
              <span className="h-6">
                {p > 0 && <span className={`block h-full rounded-r-md retro-cresce ${mes === m ? 'bg-dourado' : 'bg-marinho/75'}`} style={{ width: `${Math.max(3, (p / maior) * 100)}%`, animationDelay: `${150 + k * 110}ms` }} />}
              </span>
              <span className="tabular text-right font-semibold text-marinho">{p}</span>
            </li>
          )
        })}
      </ol>
    </Quadro>
  )
}

function Estante({ r }: { r: ResumoAno }) {
  const mostra = r.livros.slice(0, 9)
  const resto = r.livros.length - mostra.length
  const cols = mostra.length <= 2 ? 2 : 3
  const largura = mostra.length <= 2 ? 132 : mostra.length <= 6 ? 92 : 74
  const linhas = Array.from({ length: Math.ceil(mostra.length / cols) }, (_, k) => mostra.slice(k * cols, k * cols + cols))
  return (
    <Quadro>
      <h2 className="font-serif text-[40px] leading-[1.05] text-marinho">Você leu <span className="text-dourado-escuro">{contar(r.livros.length, 'livro', 'livros')}</span></h2>
      <p className="text-lg text-texto/80 mt-2">
        {r.terminados === 0 ? 'A leitura segue, no seu ritmo.' : r.terminados === r.livros.length ? (r.terminados === 1 ? 'E foi até a última página.' : 'E terminou todos eles.') : `E terminou ${r.terminados}. ${r.livros.length - r.terminados === 1 ? 'O outro segue' : 'Os outros seguem'} no seu ritmo.`}
      </p>
      <div className="mt-7 space-y-5">
        {linhas.map((linha, k) => (
          <div key={k}>
            <div className="flex justify-center gap-4">
              {linha.map((l, j) => (
                <div key={l.id} className="retro-pousa" style={{ animationDelay: `${150 + (k * cols + j) * 130}ms` }}>
                  <div className="relative" style={{ width: largura }}>
                    <CapaLivro titulo={l.titulo} capa={l.capa} className="block w-full shadow-lg shadow-marinho/30" />
                    {l.terminou
                      ? <span className="retro-selo absolute -right-1.5 bottom-1.5 w-7 h-7 rounded-full bg-dourado text-marinho flex items-center justify-center ring-2 ring-bege" style={{ animationDelay: `${650 + (k * cols + j) * 130}ms` }} role="img" aria-label="Terminado"><Icone nome="check" className="w-4 h-4" traco={2.4} /></span>
                      : <span className="absolute right-1 bottom-1 rounded-full bg-marinho text-bege text-xs font-semibold tabular px-2 py-0.5">{l.pct}%</span>}
                  </div>
                </div>
              ))}
            </div>
            <div className="h-2.5 rounded-sm bg-gradient-to-b from-[#C9B98F] to-[#A8946A] shadow-md shadow-marinho/15" aria-hidden="true" />
          </div>
        ))}
      </div>
      {resto > 0 && <p className="text-center text-texto/75 mt-3">e mais {contar(resto, 'livro', 'livros')}</p>}
    </Quadro>
  )
}

function LivroDoAno({ l, leitores }: { l: LivroRetro; leitores: number }) {
  const cor = useCorDaCapa(l.capa)
  const outros = leitores - 1
  return (
    <>
      <div className="absolute inset-0 transition-opacity duration-700" style={{ background: `radial-gradient(85% 55% at 50% 36%, ${cor ?? '#1B2A4A'} 0%, transparent 100%)` } as CSSProperties} aria-hidden="true" />
      <Quadro className="items-center text-center">
        <div className="retro-vira relative overflow-hidden rounded shadow-2xl shadow-black/60"><CapaLivro titulo={l.titulo} capa={l.capa} className="block w-[clamp(130px,26vh,210px)]" /></div>
        <Entra atraso={300}>
          <h2 className="font-serif text-[36px] leading-[1.08] mt-7 text-balance">{l.titulo}</h2>
          {l.autor && <p className="text-bege/80 mt-1.5">{l.autor}</p>}
        </Entra>
        <Entra atraso={500} className="mt-6 pt-5 border-t border-dourado/40 w-full">
          <p className="text-lg text-bege/90 leading-snug">
            <strong className="font-semibold text-[#E6C873]">{paginas(l.paginas)}</strong>. Foi o seu livro mais lido do ano{l.terminou ? ', do começo ao fim.' : `, e você está em ${l.pct}%.`}
          </p>
          {outros > 0 && <p className="text-bege/80 mt-2">{outros === 1 ? 'Mais 1 pessoa do clube leu com você.' : `Mais ${outros} pessoas do clube leram com você.`}</p>}
        </Entra>
      </Quadro>
    </>
  )
}

function Autores({ r }: { r: ResumoAno }) {
  const lista = r.autores.slice(0, 6)
  return (
    <Quadro>
      <h2 className="font-serif text-[40px] leading-[1.05] text-marinho">{contar(r.autores.length, 'autor', 'autores')} com você</h2>
      <ul className="mt-8 border-t border-dourado/50">
        {lista.map((a, k) => (
          <li key={a.nome} className="border-b border-dourado/50 py-3 flex items-center gap-4 animate-subir-suave" style={{ animationDelay: `${150 + k * 110}ms` }}>
            {r.livros.filter((l) => l.autor === a.nome).slice(0, 1).map((l) => <CapaLivro key={l.id} titulo={l.titulo} capa={l.capa} mini className={`shrink-0 shadow shadow-marinho/30 ${k === 0 ? 'w-12' : 'w-8'}`} />)}
            <span className={`flex-1 min-w-0 font-serif leading-tight ${k === 0 ? 'text-[28px] text-dourado-escuro' : 'text-[20px] text-marinho'}`}>{a.nome}</span>
            {a.paginas > 0 && <span className="shrink-0 tabular text-texto/75">{paginas(a.paginas)}</span>}
          </li>
        ))}
      </ul>
    </Quadro>
  )
}

function Notas({ notas }: { notas: NonNullable<Extras['notas']> }) {
  const trecho = notas.trecho && (notas.trecho.length > 200 ? notas.trecho.slice(0, 197).replace(/\s+\S*$/, '') + '…' : notas.trecho)
  return (
    <Quadro>
      <h2 className="font-serif text-[40px] leading-[1.05]">Você guardou <span className="text-[#E6C873]">{contar(notas.total, 'anotação', 'anotações')}</span></h2>
      <p className="text-lg text-bege/85 mt-3">{juntarNomes(notas.porTipo.map((t) => contar(t.quantas, ...TIPOS[t.tipo])))}.</p>
      {trecho && (
        <Entra atraso={300} className="mt-9 border-l-2 border-dourado pl-5">
          <p className="text-sm text-[#D9B85C]">Um trecho que ficou</p>
          <blockquote className="font-serif italic text-[23px] leading-snug mt-2 break-words">{entreAspas(trecho)}</blockquote>
        </Entra>
      )}
    </Quadro>
  )
}

function Resumo({ r, nome }: { r: ResumoAno; nome: string }) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [imagem, setImagem] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)
  const avisar = useAviso()

  // prepara a imagem antes do toque: o iPhone só abre o "compartilhar" na hora
  useEffect(() => {
    let vivo = true
    let url: string | null = null
    const c = document.createElement('canvas')
    desenharRetrospectiva(c, r, nome).then(() => canvasParaArquivo(c, `retrospectiva-${r.ano}-${nomeDeArquivo(nome)}.png`)).then((f) => {
      if (!vivo) return
      url = URL.createObjectURL(f)
      setArquivo(f)
      setImagem(url)
    }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [r, nome])

  function baixar() {
    if (!arquivo || !imagem) return
    const a = document.createElement('a')
    a.href = imagem
    a.download = arquivo.name
    a.click()
    avisar('Imagem baixada')
  }
  async function compartilhar() {
    if (!arquivo) return
    if (navigator.canShare?.({ files: [arquivo] })) {
      const text = `Retrospectiva ${r.ano} de ${nome} no Clube do Livro Bereanos: ${r.paginas > 0 ? `${paginas(r.paginas)} em ` : ''}${contar(r.livros.length, 'livro', 'livros')}.${r.lendoAgora ? ` Lendo agora: ${r.lendoAgora.titulo} (${r.lendoAgora.pct}%).` : ''}`
      try { await navigator.share({ files: [arquivo], text }); return } catch (e) { if ((e as Error)?.name === 'AbortError') return }
    }
    baixar()
  }

  return (
    <div className="relative h-full max-w-md mx-auto px-7 pt-[84px] pb-[max(24px,env(safe-area-inset-bottom))] flex flex-col items-center justify-center gap-5">
      <div className="flex-1 min-h-0 max-h-[620px] w-full flex items-center justify-center">
        {imagem
          ? <img src={imagem} alt={`Resumo de ${r.ano} de ${nome}: ${paginas(r.paginas)}, ${contar(r.livros.length, 'livro', 'livros')}, ${contar(r.terminados, 'terminado', 'terminados')}.${r.lendoAgora ? ` Lendo agora: ${r.lendoAgora.titulo}, ${r.lendoAgora.pct}%.` : ''}`} className="max-h-full max-w-full rounded-2xl shadow-2xl shadow-marinho/40 animate-revelar" />
          : falhou
            ? <p className="font-serif text-2xl text-marinho text-center">Não consegui montar a imagem. Volte uma tela e tente de novo.</p>
            : <div className="h-full aspect-[9/16] rounded-2xl bg-marinho/10 animate-pulse" />}
      </div>
      <div className="relative z-20 w-full grid grid-cols-[1fr_auto] gap-2.5">
        <button onClick={compartilhar} disabled={!arquivo} className="rounded-xl bg-marinho text-bege font-semibold py-3.5 flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.985] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado">
          <Icone nome="compartilhar" /> Compartilhar
        </button>
        <button onClick={baixar} disabled={!arquivo} aria-label="Baixar a imagem" className="w-14 rounded-xl border border-marinho/30 text-marinho flex items-center justify-center disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado">
          <Icone nome="baixar" />
        </button>
      </div>
    </div>
  )
}
