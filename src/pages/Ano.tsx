import { useEffect, useMemo, useRef, useState } from 'react'
import { formatarTempo, tempoManual } from '../lib/tempo'
import { buscarTodas, supabase, type Perfil } from '../lib/supabase'
import { useAviso } from '../components/Toast'
import Icone from '../components/Icone'
import { chaveDia, contar, maiorSequencia, paginasEquivalentes } from '../lib/estatisticas'
import { useContagem } from '../lib/preferencias'
import { anoDaRetrospectiva, anosComLeitura } from '../lib/retrospectiva'
import { buscarConclusoes } from '../lib/pendentes'
import { canvasParaArquivo, carregarImagem, desenharEstante, desenharLeitura, VERSOES_ESTANTE, type Formato, type LivroEstante } from '../lib/cartoes'

// Seu ano de leitura: retrospectiva anual de cada membro, com imagem pronta.

interface Reg { livro_id: string; paginas_lidas: number | null; minutos_lidos: number | null; registrado_em: string; livros: { titulo: string; autor: string | null; capa_url: string | null; paginas_totais: number } | null }
interface Nota { tipo: string; texto: string; favorita: boolean; created_at: string }
interface LivroClube { id: string; titulo: string; autor: string | null; capa_url: string | null; paginas_totais: number; ciclo_inicio: string | null; ciclo_fim: string | null; created_at: string }

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export default function Ano({ perfil, onVoltar, onRetrospectiva }: { perfil: Perfil; onVoltar: () => void; onRetrospectiva: (ano: number) => void }) {
  const anoAtual = new Date().getFullYear()
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const [regs, setRegs] = useState<Reg[] | null>(null)
  const [notas, setNotas] = useState<Nota[]>([])
  const [minutos, setMinutos] = useState(0)
  const [sessoes, setSessoes] = useState(0)
  const [marcados, setMarcados] = useState<Set<string>>(new Set()) // livros que você marcou como terminados
  const [livrosClube, setLivrosClube] = useState<LivroClube[]>([])
  const [formato, setFormato] = useState<Formato>('story')
  const [imagem, setImagem] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // Minha estante: imagem com as capas dos livros
  const canvasEstante = useRef<HTMLCanvasElement>(null)
  const [quais, setQuais] = useState<'terminados' | 'todos' | null>(null)
  const [versaoEstante, setVersaoEstante] = useState(0)
  const [formatoEstante, setFormatoEstante] = useState<Formato>('story')
  const [imagemEstante, setImagemEstante] = useState<string | null>(null)
  const [capas, setCapas] = useState<Map<string, HTMLImageElement | null>>(new Map())
  const contagem = useContagem()
  const avisar = useAviso()
  const ritmo = perfil.ritmo_leitura_min_por_pagina || 2

  // Anos em que a pessoa leu. Em janeiro, antes da primeira leitura do ano,
  // a tela abre no ano anterior em vez de aparecer vazia.
  const anos = useMemo(() => anosComLeitura([
    ...(regs ?? []).map((r) => r.registrado_em),
    ...livrosClube.filter((l) => marcados.has(l.id) && !(regs ?? []).some((r) => r.livro_id === l.id)).map((l) => l.ciclo_fim ?? l.ciclo_inicio ?? l.created_at)
  ]), [regs, livrosClube, marcados])
  const leuNesteAno = (regs ?? []).some((r) => new Date(r.registrado_em).getFullYear() === anoAtual)
  const ano = escolhido ?? (regs && !leuNesteAno && anos.length > 1 ? anos[1] : anoAtual)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [r, lv, conc] = await Promise.all([
        buscarTodas<Reg>(() => supabase.from('registros_leitura').select('livro_id, paginas_lidas, minutos_lidos, registrado_em, livros(titulo, autor, capa_url, paginas_totais)').eq('membro_id', perfil.id).order('registrado_em').order('id')),
        supabase.from('livros').select('id, titulo, autor, capa_url, paginas_totais, ciclo_inicio, ciclo_fim, created_at'),
        buscarConclusoes({ membroId: perfil.id })
      ])
      if (!vivo) return
      setLivrosClube((lv.data ?? []) as LivroClube[])
      setMarcados(new Set([...conc.entries()].filter(([, st]) => st === 'terminou').map(([k]) => k.split(':')[0])))
      setRegs(r.data)
    })()
    return () => { vivo = false }
  }, [perfil.id])

  // o que depende do ano escolhido
  const pronto = regs !== null
  useEffect(() => {
    if (!pronto) return
    let vivo = true
    ;(async () => {
      const de = new Date(ano, 0, 1).toISOString()
      const antesDe = new Date(ano + 1, 0, 1).toISOString()
      const [n, s, manual] = await Promise.all([
        supabase.from('anotacoes').select('tipo, texto, favorita, created_at').eq('membro_id', perfil.id).gte('created_at', de).lt('created_at', antesDe),
        supabase.from('sessoes_pomodoro').select('duracao_minutos').eq('membro_id', perfil.id).eq('status', 'concluida').gte('inicio', de).lt('inicio', antesDe),
        tempoManual(perfil.id, { desde: de, antesDe })
      ])
      if (!vivo) return
      setNotas((n.data ?? []) as Nota[])
      setMinutos((s.data ?? []).reduce((a, x) => a + (x.duracao_minutos ?? 0), 0) + manual)
      setSessoes((s.data ?? []).length)
    })()
    return () => { vivo = false }
  }, [perfil.id, ano, pronto])

  const d = useMemo(() => {
    if (!regs) return null
    const doAno = regs.filter((r) => new Date(r.registrado_em).getFullYear() === ano)
    const porDia = new Map<string, number>()
    const porMes = Array(12).fill(0) as number[]
    for (const r of doAno) {
      const p = paginasEquivalentes(r, ritmo)
      const k = chaveDia(r.registrado_em)
      porDia.set(k, (porDia.get(k) ?? 0) + p)
      porMes[new Date(r.registrado_em).getMonth()] += p
    }
    // livros: lidos no ano e terminados (somando todo o histórico do livro)
    const porLivro = new Map<string, { id: string; titulo: string; autor: string | null; capa: string | null; total: number; noAno: number; tudo: number; soMarcado?: boolean }>()
    for (const r of regs) {
      if (!r.livros || new Date(r.registrado_em).getFullYear() > ano) continue
      const l = porLivro.get(r.livro_id) ?? { id: r.livro_id, titulo: r.livros.titulo, autor: r.livros.autor, capa: r.livros.capa_url, total: r.livros.paginas_totais, noAno: 0, tudo: 0 }
      const p = paginasEquivalentes(r, ritmo)
      l.tudo += p
      if (new Date(r.registrado_em).getFullYear() === ano) l.noAno += p
      porLivro.set(r.livro_id, l)
    }
    // marcado como terminado (pela pessoa ou pelo admin) conta como terminado
    for (const l of porLivro.values()) if (marcados.has(l.id)) l.tudo = Math.max(l.tudo, l.total)
    // Leitura antiga: marcada como terminada e sem registro de páginas (ex.: um
    // ciclo lido antes de o app existir). Entra na estante pelo ano do ciclo e
    // não mexe em nenhum número de páginas acima.
    for (const l of livrosClube) {
      if (!marcados.has(l.id) || porLivro.has(l.id)) continue
      const ref = l.ciclo_fim ?? l.ciclo_inicio ?? l.created_at
      if (new Date(ref).getFullYear() !== ano) continue
      porLivro.set(l.id, { id: l.id, titulo: l.titulo, autor: l.autor, capa: l.capa_url, total: l.paginas_totais, noAno: 0, tudo: l.paginas_totais, soMarcado: true })
    }
    const livros = [...porLivro.values()].filter((l) => l.noAno > 0 || l.soMarcado)
    const terminados = livros.filter((l) => l.tudo >= l.total).length
    const melhorMes = porMes.indexOf(Math.max(...porMes))
    const trechos = notas.filter((n) => n.tipo === 'trecho')
    const fav = trechos.find((n) => n.favorita) ?? trechos[0] ?? null
    const datas = [...porDia.keys()].sort()
    return {
      paginas: Math.round([...porDia.values()].reduce((a, b) => a + b, 0)),
      dias: porDia.size,
      sequencia: maiorSequencia(new Set(porDia.keys())),
      porMes: porMes.map(Math.round),
      melhorMes: porMes[melhorMes] > 0 ? melhorMes : null,
      livros,
      terminados,
      anotacoes: notas.length,
      aplicacoes: notas.filter((n) => n.tipo === 'aplicacao').map((n) => n.texto),
      trecho: fav?.texto ?? null,
      inicio: datas[0] ?? null,
      fim: datas[datas.length - 1] ?? null
    }
  }, [regs, notas, ritmo, marcados, livrosClube, ano])

  // imagem para compartilhar (modelo Retrospectiva com o ano no lugar do livro)
  useEffect(() => {
    if (!d || !canvas.current || d.paginas === 0) return
    desenharLeitura(canvas.current, 'retrospectiva', formato, {
      titulo: String(ano), autor: null, capa: null, pct: 0, paginas: d.paginas, total: d.paginas, sequencia: 0, nome: perfil.nome_exibicao, foto: null,
      retro: {
        paginas: d.paginas, dias: d.dias, maiorSequencia: d.sequencia, minutos, anotacoes: d.anotacoes, sessoes, semContagem: !contagem,
        destaque: d.melhorMes !== null
          ? { valor: String(Math.round(d.porMes[d.melhorMes])), rotulo: 'páginas no mês mais forte' }
          : null,
        periodo: d.livros.length ? `${d.livros.length} ${d.livros.length === 1 ? 'livro' : 'livros'}${d.terminados ? `, ${d.terminados} ${d.terminados === 1 ? 'terminado' : 'terminados'}` : ''}` : null,
        trecho: d.trecho && d.trecho.length > 180 ? d.trecho.slice(0, 177).replace(/\s+\S*$/, '') + '…' : d.trecho
      }
    }).then(() => setImagem(canvas.current!.toDataURL('image/jpeg', 0.85))).catch(() => setImagem(null))
  }, [d, formato, minutos, sessoes, contagem])

  // capas dos livros do ano (uma vez). Sem capa, com erro ou demorando demais,
  // entra o emblema do clube: o limite de tempo evita que uma imagem presa
  // deixe a estante sem aparecer.
  useEffect(() => {
    if (!d) return
    const faltam = d.livros.filter((l) => l.capa && !capas.has(l.capa))
    if (!faltam.length) return
    const comLimite = (src: string) =>
      Promise.race<HTMLImageElement | null>([
        carregarImagem(src).catch(() => null),
        new Promise((r) => setTimeout(() => r(null), 8000))
      ]).then((img) => [src, img] as const)
    Promise.all(faltam.map((l) => comLimite(l.capa!)))
      .then((pares) => setCapas((m) => { const n = new Map(m); pares.forEach(([k, v]) => n.set(k, v)); return n }))
  }, [d])
  const terminadosLista = d ? d.livros.filter((l) => l.tudo >= l.total) : []
  const escolha = quais ?? (terminadosLista.length ? 'terminados' : 'todos')
  const livrosEstante = d ? (escolha === 'terminados' ? terminadosLista : d.livros) : []
  // só desenha quando todas as capas da lista já resolveram, senão a estante
  // apareceria com o emblema no lugar das capas e só se arrumaria depois
  const capasProntas = livrosEstante.every((l) => !l.capa || capas.has(l.capa))
  useEffect(() => {
    if (!d || !canvasEstante.current || (d.paginas === 0 && !d.livros.length)) return
    if (!capasProntas) return
    const lista: LivroEstante[] = livrosEstante.map((l) => ({ titulo: l.titulo, autor: l.autor, capa: l.capa ? capas.get(l.capa) ?? null : null }))
    const n = lista.length
    const sub = escolha === 'terminados'
      ? `${ano} · ${n} ${n === 1 ? 'livro terminado' : 'livros terminados'}`
      : `${ano} · ${n} ${n === 1 ? 'livro lido' : 'livros lidos'}`
    desenharEstante(canvasEstante.current, formatoEstante, { livros: lista, titulo: 'Minha estante', subtitulo: sub, nome: perfil.nome_exibicao, versao: versaoEstante })
      .then(() => setImagemEstante(canvasEstante.current!.toDataURL('image/jpeg', 0.88)))
      .catch(() => setImagemEstante(null))
  }, [d, capas, capasProntas, escolha, versaoEstante, formatoEstante])

  async function compartilharEstante(baixar = false) {
    if (!canvasEstante.current) return
    const arq = await canvasParaArquivo(canvasEstante.current, `minha-estante-${ano}.png`)
    const n = livrosEstante.length
    const legenda = escolha === 'terminados'
      ? `Minha estante de ${ano}: ${n} ${n === 1 ? 'livro terminado' : 'livros terminados'} com o Clube do Livro Bereanos.`
      : `Minha estante de ${ano}: ${n} ${n === 1 ? 'livro lido' : 'livros lidos'} com o Clube do Livro Bereanos.`
    if (!baixar && navigator.canShare?.({ files: [arq] })) {
      try { await navigator.share({ files: [arq], text: legenda }); return } catch { return }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(arq); a.download = arq.name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    avisar('Imagem baixada')
  }

  async function compartilhar(baixar = false) {
    if (!canvas.current) return
    const arq = await canvasParaArquivo(canvas.current, `meu-ano-de-leitura-${ano}.png`)
    const legenda = `Meu ano de leitura em ${ano}: ${contar(d?.paginas ?? 0, 'página', 'páginas')}${d?.livros.length ? ` em ${d.livros.length} ${d.livros.length === 1 ? 'livro' : 'livros'}` : ''}. Ler. Examinar. Dialogar. Aplicar. Clube do Livro Bereanos.`
    if (!baixar && navigator.canShare?.({ files: [arq] })) {
      try { await navigator.share({ files: [arq], text: legenda }); return } catch { return }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(arq); a.download = arq.name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    avisar('Imagem baixada')
  }

  const maxMes = Math.max(1, ...(d?.porMes ?? [0]))
  const mesAtual = ano === anoAtual ? new Date().getMonth() : 11

  return (
    <div className="min-h-screen px-5 pt-6 pb-28">
      <div className="max-w-md mx-auto">
        <button onClick={onVoltar} className="flex items-center gap-1.5 text-sm text-texto/70 dark:text-bege/60 -ml-1 p-1">
          <Icone nome="seta-esquerda" className="w-4 h-4" /> Perfil
        </button>
        <p className="text-sm font-semibold text-dourado-escuro dark:text-dourado mt-4">Retrospectiva</p>
        <h1 className="font-serif text-[34px] leading-tight text-marinho dark:text-bege">Seu ano de leitura, {ano}</h1>
        {anos.length > 1 && (
          <div className="flex flex-wrap gap-2 mt-3" role="group" aria-label="Escolher o ano">
            {anos.map((a) => <button key={a} onClick={() => setEscolhido(a)} aria-pressed={a === ano} className={`chip tabular ${a === ano ? 'chip-ativo' : ''}`}>{a}</button>)}
          </div>
        )}
        {/* ano encerrado: sempre; ano atual: só em dezembro, quando a retrospectiva sai */}
        {d && d.livros.length > 0 && (ano < anoAtual || anoDaRetrospectiva() === ano) && (
          <button onClick={() => onRetrospectiva(ano)} className="botao-secundario mt-4">Ver a Retrospectiva {ano} em telas</button>
        )}

        {!d && <div className="space-y-4 mt-6"><div className="esqueleto h-40" /><div className="esqueleto h-32" /></div>}
        {d && d.paginas === 0 && <p className="cartao p-5 mt-6 legenda">Ainda não há leitura registrada em {ano}. A retrospectiva aparece com os primeiros registros.</p>}

        {d && d.paginas > 0 && (
          <>
            <section className="rounded-3xl bg-marinho text-bege dark:bg-noite-cartao dark:ring-1 dark:ring-dourado/20 p-6 mt-6">
              <p className="font-serif tabular text-[64px] leading-none">{d.paginas}</p>
              <p className="text-bege/75 mt-1">páginas lidas em {ano}</p>
              <dl className="grid grid-cols-3 gap-3 mt-6 pt-5 border-t border-dourado/30 text-center">
                <Num v={d.livros.length} r={d.livros.length === 1 ? 'livro' : 'livros'} />
                <Num v={d.dias} r={d.dias === 1 ? 'dia de leitura' : 'dias de leitura'} />
                <Num v={formatarTempo(minutos)} r="de leitura" />
                <Num v={d.anotacoes} r={d.anotacoes === 1 ? 'anotação' : 'anotações'} />
                <Num v={d.terminados} r={d.terminados === 1 ? 'terminado' : 'terminados'} />
                {contagem ? <Num v={d.sequencia} r="dias seguidos, no máximo" /> : <Num v={sessoes} r={sessoes === 1 ? 'sessão de foco' : 'sessões de foco'} />}
              </dl>
            </section>

            <section className="cartao p-5 mt-4">
              <h2 className="titulo-secao">Mês a mês</h2>
              {d.melhorMes !== null && <p className="legenda mt-1">Seu mês mais forte foi {MESES_LONGOS[d.melhorMes]}, com {contar(d.porMes[d.melhorMes], 'página', 'páginas')}.</p>}
              <div className="flex items-end gap-1.5 h-28 mt-4" role="img" aria-label="Páginas por mês">
                {d.porMes.map((p, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    {p > 0 && <span className="text-[9px] tabular text-texto/65 dark:text-bege/55">{p}</span>}
                    <div className={`w-full rounded-[4px] ${p ? (i === d.melhorMes ? 'bg-dourado' : 'bg-dourado/55') : 'bg-marinho/[0.06] dark:bg-bege/[0.07]'}`}
                      style={{ height: p ? `${Math.max(6, (p / maxMes) * 100)}%` : '4px', opacity: i > mesAtual ? 0.4 : 1 }} />
                    <span className={`text-[10px] ${i === mesAtual && ano === anoAtual ? 'font-bold text-marinho dark:text-bege' : 'text-texto/65 dark:text-bege/55'}`}>{MESES[i]}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="cartao p-5 mt-4">
              <h2 className="titulo-secao mb-3">Livros do ano</h2>
              <ul className="space-y-3">
                {d.livros.map((l) => (
                  <li key={l.titulo} className="flex items-center gap-3">
                    {l.capa ? <img src={l.capa} alt="" className="w-9 h-12 object-cover rounded shadow-sm" /> : <span className="w-9 h-12 rounded border border-dourado/40 flex items-center justify-center text-dourado"><Icone nome="livro" className="w-4 h-4" /></span>}
                    <div className="flex-1 min-w-0">
                      <p className="font-serif text-[16px] leading-snug text-marinho dark:text-bege truncate">{l.titulo}</p>
                      <p className="text-xs text-texto/65 dark:text-bege/55">{l.soMarcado ? 'Leitura anterior ao app, terminada' : `${contar(Math.round(Math.min(l.noAno, l.total)), 'página', 'páginas')} no ano${l.tudo >= l.total ? ', terminado' : ''}`}</p>
                    </div>
                    {l.tudo >= l.total && <Icone nome="check" className="w-5 h-5 text-dourado" />}
                  </li>
                ))}
              </ul>
            </section>

            {(d.trecho || d.aplicacoes.length > 0) && (
              <section className="cartao p-5 mt-4">
                {d.trecho && (
                  <>
                    <h2 className="titulo-secao mb-2">Um trecho que ficou</h2>
                    <blockquote className="texto-nota font-serif italic text-[18px] leading-relaxed text-marinho dark:text-bege">“{d.trecho.replace(/^["“”]+|["“”]+$/g, '')}”</blockquote>
                  </>
                )}
                {d.aplicacoes.length > 0 && (
                  <>
                    <h2 className={`titulo-secao mb-2 ${d.trecho ? 'mt-5' : ''}`}>O que você decidiu aplicar</h2>
                    <ul className="space-y-1.5">{d.aplicacoes.slice(0, 5).map((t, i) => (
                      <li key={i} className="texto-nota text-[15px] text-texto/85 dark:text-bege/85 flex gap-2"><Icone nome="alvo" className="w-4 h-4 text-dourado shrink-0 mt-1" />{t}</li>
                    ))}</ul>
                  </>
                )}
              </section>
            )}

            <section className="cartao p-5 mt-4">
              <h2 className="titulo-secao">Minha estante</h2>
              <p className="legenda mt-0.5">As capas e os nomes dos seus livros, numa imagem para compartilhar.</p>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-marinho/[0.06] dark:bg-bege/[0.06] mt-3" role="tablist">
                {([['terminados', `Terminados (${terminadosLista.length})`], ['todos', `Todos do ano (${d.livros.length})`]] as const).map(([v, rot]) => (
                  <button key={v} role="tab" aria-selected={escolha === v} onClick={() => setQuais(v)}
                    className={`rounded-lg py-2 text-sm font-semibold transition-colors ${escolha === v ? 'bg-folha dark:bg-noite-cartao text-marinho dark:text-bege shadow-sm' : 'text-texto/65 dark:text-bege/55'}`}>{rot}</button>
                ))}
              </div>
              {escolha === 'terminados' && terminadosLista.length === 0 && (
                <p className="text-xs text-texto/65 dark:text-bege/55 mt-2">Quando você terminar um livro no app, ele entra aqui. Por enquanto, veja “Todos do ano”.</p>
              )}
              <div className="flex flex-wrap gap-2 mt-3">
                {(['story', 'post', 'quadrado'] as Formato[]).map((f) => (
                  <button key={f} onClick={() => setFormatoEstante(f)} className={`chip ${formatoEstante === f ? 'chip-ativo' : ''}`}>{f === 'story' ? 'Story' : f === 'post' ? 'Post' : 'Quadrado'}</button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                {VERSOES_ESTANTE.map((nome, i) => (
                  <button key={nome} onClick={() => setVersaoEstante(i)} aria-pressed={versaoEstante === i} className={`chip ${versaoEstante === i ? 'chip-ativo' : ''}`}>{nome}</button>
                ))}
              </div>
              <canvas ref={canvasEstante} className="hidden" />
              {imagemEstante ? <img src={imagemEstante} alt={`Minha estante de ${ano}`} className="w-52 mx-auto mt-4 rounded-xl shadow-lg" /> : <div className="esqueleto w-52 h-80 mx-auto mt-4" />}
              <div className="grid grid-cols-2 gap-2 mt-4">
                <button onClick={() => compartilharEstante()} className="botao-primario">Compartilhar</button>
                <button onClick={() => compartilharEstante(true)} className="botao-secundario">Baixar</button>
              </div>
            </section>

            <section className="cartao p-5 mt-4">
              <h2 className="titulo-secao">Imagem da retrospectiva</h2>
              <div className="flex gap-2 mt-3">
                {(['story', 'post', 'quadrado'] as Formato[]).map((f) => (
                  <button key={f} onClick={() => setFormato(f)} className={`chip ${formato === f ? 'chip-ativo' : ''}`}>{f === 'story' ? 'Story' : f === 'post' ? 'Post' : 'Quadrado'}</button>
                ))}
              </div>
              <canvas ref={canvas} className="hidden" />
              {imagem ? <img src={imagem} alt={`Retrospectiva de ${ano}`} className="w-48 mx-auto mt-4 rounded-xl shadow-lg" /> : <div className="esqueleto w-48 h-80 mx-auto mt-4" />}
              <div className="grid grid-cols-2 gap-2 mt-4">
                <button onClick={() => compartilhar()} className="botao-primario">Compartilhar</button>
                <button onClick={() => compartilhar(true)} className="botao-secundario">Baixar</button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  )
}

function Num({ v, r }: { v: number | string; r: string }) {
  return (
    <div>
      <dd className="font-serif tabular text-2xl text-dourado">{v}</dd>
      <dt className="text-[11px] text-bege/70 leading-tight mt-0.5">{r}</dt>
    </div>
  )
}
