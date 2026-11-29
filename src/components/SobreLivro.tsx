import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { formatarData } from '../lib/estatisticas'
import { isbnDoLink } from '../lib/regras'
import { useAviso } from './Toast'
import Icone from './Icone'
import Logo from './Logo'
import LeitorPdf from './LeitorPdf'
import { abrirPdf, linkDoDocumento } from '../lib/institucional'

// "Apresentação da leitura" (botão (i) do livro), no modelo do clube:
// Sobre o livro, Sobre o autor, Sinopse, Temas abordados e Como vamos ler
// este livro, com versículo e frase de fechamento, mais o PDF oficial da
// Apresentação. O admin escreve (ou busca sinopse e autor na internet,
// sempre com a fonte), revisa e salva.

export interface LivroSobre {
  id: string
  titulo: string
  autor: string | null
  capa_url: string | null
  paginas_totais: number
  ciclo_inicio: string | null
  ciclo_fim: string | null
}

interface ItemComoLer { titulo: string; texto: string }
interface Info {
  sinopse: string | null; sobre_autor: string | null; fonte_info: string | null
  sobre_livro?: string | null; temas?: string[] | null; como_ler?: ItemComoLer[] | null
  versiculo?: string | null; versiculo_ref?: string | null; fecho?: string | null; apresentacao_pdf?: string | null
}
const CAMPOS_NOVOS = 'sinopse, sobre_autor, fonte_info, sobre_livro, temas, como_ler, versiculo, versiculo_ref, fecho, apresentacao_pdf'

function limparHtml(t: string) {
  const d = document.createElement('div')
  d.innerHTML = t.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n')
  return (d.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

// Cada consulta tem limite de 6 s. O Google Books sem chave estoura a cota
// diária com frequência (resposta 429): na primeira recusa, o app para de
// tentar o Google nesta busca e vai direto para as outras fontes.
let googleRecusou = false
async function buscar(url: string): Promise<Response | null> {
  if (googleRecusou && url.includes('googleapis.com')) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (r.status === 429 && url.includes('googleapis.com')) { googleRecusou = true; return null }
    return r
  } catch { return null }
}

async function buscarSinopse(titulo: string, autor: string | null): Promise<{ texto: string; link: string; fonte: string } | null> {
  // 1) Google Books (tem limite diário compartilhado; quando estoura, segue para a Wikipédia)
  const consultas = [`intitle:${titulo}${autor ? `+inauthor:${autor}` : ''}`, `${titulo} ${autor ?? ''}`.trim()]
  for (const q of consultas) {
    for (const idioma of ['&langRestrict=pt', '']) {
      const r = await buscar(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8${idioma}`)
      if (!r || !r.ok) continue
      const j = await r.json()
      const item = (j.items ?? []).find((i: any) => (i.volumeInfo?.description ?? '').length > 120)
      if (item) return { texto: limparHtml(item.volumeInfo.description), link: item.volumeInfo.infoLink ?? 'https://books.google.com', fonte: 'Google Books' }
    }
  }
  // 2) Wikipédia: artigo do próprio livro (às vezes com o título original)
  const busca = await buscar(`https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(titulo + ' livro')}&srlimit=5&format=json&origin=*`)
  if (!busca || !busca.ok) return null
  const titulos: string[] = ((await busca.json())?.query?.search ?? []).map((x: any) => x.title)
  for (const t of titulos) {
    if (autor && t.toLowerCase() === autor.toLowerCase()) continue
    const r = await buscar(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`)
    if (!r || !r.ok) continue
    const j = await r.json()
    if (j.type === 'disambiguation' || !j.extract) continue
    // só aceita se o artigo fala do autor (evita pegar outro livro com nome parecido)
    const sobrenome = (autor ?? '').split(/\s+/).pop()?.toLowerCase() ?? ''
    if (sobrenome && !(j.extract as string).toLowerCase().includes(sobrenome)) continue
    return { texto: j.extract, link: j.content_urls?.desktop?.page ?? `https://pt.wikipedia.org/wiki/${encodeURIComponent(t)}`, fonte: 'Wikipédia' }
  }
  return null
}

/** Sinopse da edição exata, pelo ISBN (Google Books; o Open Library confirma a edição). */
async function buscarPorIsbn(isbn: { isbn13: string; isbn10: string | null }): Promise<{ texto: string; link: string; fonte: string } | null> {
  for (const codigo of [isbn.isbn13, isbn.isbn10].filter(Boolean) as string[]) {
    const r = await buscar(`https://www.googleapis.com/books/v1/volumes?q=isbn:${codigo}`)
    if (!r || !r.ok) continue
    const item = ((await r.json()).items ?? []).find((i: any) => (i.volumeInfo?.description ?? '').length > 80)
    if (item) return { texto: limparHtml(item.volumeInfo.description), link: item.volumeInfo.infoLink ?? 'https://books.google.com', fonte: `Google Books, ISBN ${isbn.isbn13}` }
  }
  const ol = await buscar(`https://openlibrary.org/isbn/${isbn.isbn13}.json`)
  if (ol && ol.ok) {
    const ed = await ol.json()
    let desc = typeof ed.description === 'string' ? ed.description : ed.description?.value
    if (!desc && ed.works?.[0]?.key) {
      const w = await buscar(`https://openlibrary.org${ed.works[0].key}.json`).then((x) => x?.json()).catch(() => null)
      desc = typeof w?.description === 'string' ? w.description : w?.description?.value
    }
    if (desc && desc.length > 80) return { texto: desc, link: `https://openlibrary.org/isbn/${isbn.isbn13}`, fonte: `Open Library, ISBN ${isbn.isbn13}` }
  }
  return null
}

async function buscarAutor(autor: string): Promise<{ texto: string; link: string } | null> {
  const resumo = async (titulo: string) => {
    const r = await buscar(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(titulo.replace(/ /g, '_'))}`)
    if (!r || !r.ok) return null
    const j = await r.json()
    if (j.type === 'disambiguation' || !j.extract) return null
    return { texto: j.extract as string, link: j.content_urls?.desktop?.page ?? `https://pt.wikipedia.org/wiki/${encodeURIComponent(titulo)}` }
  }
  const direto = await resumo(autor)
  if (direto) return direto
  const busca = await buscar(`https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(autor + ' escritor')}&srlimit=1&format=json&origin=*`)
  if (!busca || !busca.ok) return null
  const primeiro = (await busca.json())?.query?.search?.[0]?.title
  return primeiro ? resumo(primeiro) : null
}

export default function SobreLivro({ livro, admin, onFechar }: { livro: LivroSobre; admin: boolean; onFechar: () => void }) {
  const [info, setInfo] = useState<Info | null | 'sem-coluna'>(null)
  const [modeloNovo, setModeloNovo] = useState(true) // a atualização 0025 já rodou?
  const [editando, setEditando] = useState(false)
  const [sobreLivro, setSobreLivro] = useState('')
  const [sinopse, setSinopse] = useState('')
  const [sobreAutor, setSobreAutor] = useState('')
  const [temas, setTemas] = useState('')
  const [comoLer, setComoLer] = useState<ItemComoLer[]>([])
  const [versiculo, setVersiculo] = useState('')
  const [versiculoRef, setVersiculoRef] = useState('')
  const [fecho, setFecho] = useState('')
  const [fonte, setFonte] = useState('')
  const [linkAmazon, setLinkAmazon] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [enviandoPdf, setEnviandoPdf] = useState(false)
  const [vendoPdf, setVendoPdf] = useState(false)
  const rolagem = useRef<HTMLDivElement>(null)
  const entradaPdf = useRef<HTMLInputElement>(null)
  const avisar = useAviso()

  function preencherFormulario(i: Info) {
    setSobreLivro(i.sobre_livro ?? ''); setSinopse(i.sinopse ?? ''); setSobreAutor(i.sobre_autor ?? '')
    setTemas((i.temas ?? []).join('\n')); setComoLer(i.como_ler ?? [])
    setVersiculo(i.versiculo ?? ''); setVersiculoRef(i.versiculo_ref ?? ''); setFecho(i.fecho ?? ''); setFonte(i.fonte_info ?? '')
  }

  useEffect(() => {
    ;(async () => {
      let r = await supabase.from('livros').select(CAMPOS_NOVOS).eq('id', livro.id).single()
      if (r.error) {
        setModeloNovo(false)
        r = await supabase.from('livros').select('sinopse, sobre_autor, fonte_info').eq('id', livro.id).single() as any
      }
      if (r.error) { setInfo('sem-coluna'); return }
      const i = r.data as Info
      setInfo(i); preencherFormulario(i)
    })()
  }, [livro.id])

  // fecha com Esc e trava a rolagem do fundo
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape' && !vendoPdf) onFechar() }
    window.addEventListener('keydown', aoTeclar)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', aoTeclar); document.body.style.overflow = antes }
  }, [vendoPdf])

  async function preencher(link?: string) {
    let isbn: { isbn13: string; isbn10: string | null } | null = null
    if (link) {
      const r = isbnDoLink(link)
      if (r === 'kindle') return avisar('Esse é o link do eBook (Kindle), que não tem ISBN. Use o link do livro físico.', 'erro')
      if (!r) return avisar('Não achei o ISBN nesse link. Cole o link da página do livro físico ou digite o ISBN.', 'erro')
      isbn = r
    }
    setBuscando(true)
    googleRecusou = false
    try {
      const [s, a] = await Promise.all([
        (isbn ? buscarPorIsbn(isbn) : Promise.resolve(null)).then((x) => x ?? buscarSinopse(livro.titulo, livro.autor)).catch(() => null),
        livro.autor ? buscarAutor(livro.autor).catch(() => null) : Promise.resolve(null)
      ])
      const fontes: string[] = []
      if (s) { setSinopse(s.texto); fontes.push(`Sinopse: ${s.fonte} (${s.link})`) }
      if (a) { setSobreAutor(a.texto); fontes.push(`Autor: Wikipédia (${a.link})`) }
      if (fontes.length) setFonte(fontes.join(' | '))
      if (isbn && s && !s.fonte.includes('ISBN')) avisar('A sinopse desta edição não foi encontrada; veio de uma fonte geral. Revise.', 'ok')
      else avisar(s || a ? 'Textos encontrados. Revise antes de salvar.' : 'Não encontrei nada. Escreva à mão.', s || a ? 'ok' : 'erro')
    } finally {
      setBuscando(false)
    }
  }

  async function salvar() {
    setSalvando(true)
    const base = { sinopse: sinopse.trim() || null, sobre_autor: sobreAutor.trim() || null, fonte_info: fonte.trim() || null }
    const listaTemas = temas.split('\n').map((t) => t.trim()).filter(Boolean)
    const listaComoLer = comoLer.map((c) => ({ titulo: c.titulo.trim(), texto: c.texto.trim() })).filter((c) => c.titulo || c.texto)
    const novo: Info = modeloNovo ? {
      ...base, sobre_livro: sobreLivro.trim() || null, temas: listaTemas.length ? listaTemas : null,
      como_ler: listaComoLer.length ? listaComoLer : null, versiculo: versiculo.trim() || null,
      versiculo_ref: versiculoRef.trim() || null, fecho: fecho.trim() || null
    } : base
    const { error } = await supabase.from('livros').update(novo).eq('id', livro.id)
    setSalvando(false)
    if (error) return avisar('Não foi possível salvar', 'erro')
    setInfo((i) => ({ ...(i && i !== 'sem-coluna' ? i : {}), ...novo } as Info))
    setEditando(false)
    avisar('Apresentação atualizada para todos')
  }

  // PDF oficial da Apresentação (Modelo B), guardado na área privada do clube
  async function enviarPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo || !info || info === 'sem-coluna') return
    if (arquivo.type !== 'application/pdf' && !arquivo.name.toLowerCase().endsWith('.pdf')) return avisar('Escolha um arquivo PDF', 'erro')
    if (arquivo.size > 15 * 1024 * 1024) return avisar('O PDF passa de 15 MB', 'erro')
    setEnviandoPdf(true)
    try {
      await abrirPdf(await arquivo.arrayBuffer()) // confirma que o arquivo abre
      const caminho = `apresentacoes/${livro.id}/${Date.now()}.pdf`
      const { error } = await supabase.storage.from('institucional').upload(caminho, arquivo, { contentType: 'application/pdf' })
      if (error) throw error
      const { error: e2 } = await supabase.from('livros').update({ apresentacao_pdf: caminho }).eq('id', livro.id)
      if (e2) throw e2
      if (info.apresentacao_pdf) await supabase.storage.from('institucional').remove([info.apresentacao_pdf])
      setInfo({ ...info, apresentacao_pdf: caminho })
      avisar('PDF da Apresentação enviado')
    } catch {
      avisar('Não foi possível enviar o PDF', 'erro')
    }
    setEnviandoPdf(false)
  }
  async function removerPdf() {
    if (!info || info === 'sem-coluna' || !info.apresentacao_pdf) return
    const { error } = await supabase.from('livros').update({ apresentacao_pdf: null }).eq('id', livro.id)
    if (error) return avisar('Não foi possível remover', 'erro')
    await supabase.storage.from('institucional').remove([info.apresentacao_pdf])
    setInfo({ ...info, apresentacao_pdf: null })
    avisar('PDF removido')
  }

  const i = info && info !== 'sem-coluna' ? info : null
  const secoes = i ? ([
    ['sobre-livro', 'Sobre o livro', !!i.sobre_livro],
    ['sobre-autor', 'Autor', !!i.sobre_autor],
    ['sinopse', 'Sinopse', !!i.sinopse],
    ['temas', 'Temas', !!i.temas?.length],
    ['como-ler', 'Como ler', !!i.como_ler?.length]
  ] as [string, string, boolean][]).filter(([, , tem]) => tem) : []
  const vazio = i && secoes.length === 0
  const fontes = (i?.fonte_info ?? '').split(' | ').filter(Boolean)
    .map((f) => { const m = f.match(/^(.*?)\s*\((https?:\/\/[^)]+)\)$/); return m ? { rotulo: m[1], link: m[2] } : { rotulo: f, link: null } })
  function irPara(id: string) {
    const alvo = rolagem.current?.querySelector<HTMLElement>(`#apr-${id}`)
    if (alvo && rolagem.current) rolagem.current.scrollTo({ top: alvo.offsetTop - 64, behavior: 'smooth' })
  }
  const texto = 'mt-2 text-[15px] leading-relaxed text-texto/85 dark:text-bege/80 whitespace-pre-line'

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center" onClick={onFechar}>
      <div ref={rolagem} role="dialog" aria-modal="true" aria-labelledby="titulo-sobre" onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-folha dark:bg-noite-cartao shadow-2xl animate-subir-suave">
        {/* topo com a capa */}
        <div className="relative bg-marinho text-bege px-5 pt-5 pb-6 rounded-t-3xl">
          <button onClick={onFechar} aria-label="Fechar" className="absolute top-3 right-3 p-2 rounded-full text-bege/80 hover:bg-bege/10"><Icone nome="x" /></button>
          <div className="flex gap-4 pr-8">
            {livro.capa_url
              ? <img src={livro.capa_url} alt="" className="w-[84px] h-[126px] object-cover rounded shadow-lg shadow-black/40 shrink-0" />
              : <div className="w-[84px] h-[126px] rounded border border-dourado/40 flex items-center justify-center shrink-0"><Logo versao="simbolo" sempre="branco" className="h-[80px]" /></div>}
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[.18em] text-dourado">Apresentação da leitura</p>
              <h2 id="titulo-sobre" className="font-serif text-[23px] leading-snug mt-1">{livro.titulo}</h2>
              {livro.autor && <p className="text-sm text-bege/70 mt-0.5">{livro.autor}</p>}
              <p className="text-xs text-bege/55 mt-2">
                {livro.paginas_totais} páginas
                {livro.ciclo_inicio && livro.ciclo_fim ? ` · ciclo de ${formatarData(livro.ciclo_inicio)} a ${formatarData(livro.ciclo_fim)}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* atalhos para as seções */}
        {!editando && secoes.length > 1 && (
          <nav aria-label="Seções da apresentação" className="sticky top-0 z-10 bg-folha/95 dark:bg-noite-cartao/95 backdrop-blur px-5 py-2.5 border-b border-marinho/[0.07] dark:border-bege/[0.08] flex gap-1.5 overflow-x-auto sem-barra">
            {secoes.map(([id, rotulo]) => <button key={id} onClick={() => irPara(id)} className="chip shrink-0 text-[12px]">{rotulo}</button>)}
          </nav>
        )}

        <div className="p-5 space-y-6">
          {info === null && <div className="space-y-3"><div className="esqueleto h-5 w-32" /><div className="esqueleto h-24" /></div>}

          {info === 'sem-coluna' && (
            <p className="legenda">{admin ? 'Falta rodar a atualização 0021 no Supabase para guardar a apresentação.' : 'A apresentação deste livro ainda não foi preenchida.'}</p>
          )}

          {i && !editando && (
            <>
              {vazio && (
                <p className="legenda">{admin ? 'A apresentação deste livro ainda está vazia. Toque em Editar para escrever ou buscar.' : 'O admin ainda não preencheu a apresentação deste livro.'}</p>
              )}
              {i.sobre_livro && (
                <section id="apr-sobre-livro"><h3 className="titulo-secao">Sobre o livro</h3><p className={texto}>{i.sobre_livro}</p></section>
              )}
              {i.sobre_autor && (
                <section id="apr-sobre-autor"><h3 className="titulo-secao">Sobre {livro.autor ? `o autor, ${livro.autor}` : 'o autor'}</h3><p className={texto}>{i.sobre_autor}</p></section>
              )}
              {i.versiculo && (
                <blockquote className="border-l-2 border-dourado pl-4 py-1">
                  <p className="font-serif italic text-[16px] leading-relaxed text-marinho dark:text-bege">“{i.versiculo.replace(/^[“"]|[”"]$/g, '')}”</p>
                  {i.versiculo_ref && <p className="text-xs text-dourado-escuro dark:text-dourado mt-1">{i.versiculo_ref}</p>}
                </blockquote>
              )}
              {i.sinopse && (
                <section id="apr-sinopse"><h3 className="titulo-secao">Sinopse</h3><p className={texto}>{i.sinopse}</p></section>
              )}
              {!!i.temas?.length && (
                <section id="apr-temas">
                  <h3 className="titulo-secao">Temas abordados</h3>
                  <ul className="mt-2 space-y-1.5">
                    {i.temas.map((t, k) => (
                      <li key={k} className="flex gap-2.5 text-[15px] leading-relaxed text-texto/85 dark:text-bege/80">
                        <span className="mt-[9px] w-1.5 h-1.5 rotate-45 bg-dourado shrink-0" aria-hidden="true" />{t}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!!i.como_ler?.length && (
                <section id="apr-como-ler">
                  <h3 className="titulo-secao">Como vamos ler este livro</h3>
                  <ul className="mt-2 space-y-2.5">
                    {i.como_ler.map((c, k) => (
                      <li key={k} className="flex gap-2.5 text-[15px] leading-relaxed text-texto/85 dark:text-bege/80">
                        <span className="mt-[9px] w-1.5 h-1.5 rotate-45 bg-dourado shrink-0" aria-hidden="true" />
                        <span>{c.titulo && <strong className="font-semibold text-marinho dark:text-bege">{c.titulo} </strong>}{c.texto}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {i.fecho && <p className="font-serif italic text-center text-[16px] text-marinho dark:text-bege pt-1">{i.fecho}</p>}

              {i.apresentacao_pdf && (
                <button onClick={() => setVendoPdf(true)} className="w-full flex items-center gap-3 rounded-2xl border border-dourado/40 bg-white/60 dark:bg-white/[0.03] px-4 py-3 text-left hover:border-dourado">
                  <Icone nome="nota" className="w-6 h-6 text-dourado-escuro dark:text-dourado shrink-0" />
                  <span className="flex-1"><span className="block text-[15px] font-semibold text-marinho dark:text-bege">Apresentação em PDF</span><span className="block text-xs text-texto/65 dark:text-bege/55">a folha oficial, para ler ou imprimir</span></span>
                  <Icone nome="seta-direita" className="w-4 h-4 text-dourado-escuro dark:text-dourado" />
                </button>
              )}

              {fontes.length > 0 && (
                <p className="text-xs text-texto/60 dark:text-bege/50 border-t border-marinho/[0.07] dark:border-bege/[0.08] pt-3">
                  Fonte:{' '}
                  {fontes.map((f, k) => (
                    <span key={k}>{k > 0 && ' · '}{f.link ? <a href={f.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{f.rotulo}</a> : f.rotulo}</span>
                  ))}
                </p>
              )}
              {admin && (
                <div className="flex flex-wrap gap-2 items-center">
                  <button onClick={() => setEditando(true)} className="botao-secundario">Editar apresentação</button>
                  {modeloNovo && (
                    <>
                      <input ref={entradaPdf} type="file" accept="application/pdf,.pdf" className="hidden" onChange={enviarPdf} />
                      <button onClick={() => entradaPdf.current?.click()} disabled={enviandoPdf} className="botao-texto text-sm disabled:opacity-50">
                        {enviandoPdf ? 'Enviando…' : i.apresentacao_pdf ? 'Trocar o PDF' : 'Enviar o PDF da Apresentação'}
                      </button>
                      {i.apresentacao_pdf && <button onClick={removerPdf} className="botao-texto text-sm text-red-700 dark:text-red-400">Remover o PDF</button>}
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {i && editando && (
            <div className="space-y-4">
              {!modeloNovo && <p className="text-xs text-dourado-escuro dark:text-dourado">Para Sobre o livro, Temas, Como vamos ler e o PDF, falta rodar a atualização 0025 no Supabase.</p>}
              <div className="rounded-xl border border-marinho/10 dark:border-bege/10 p-3 space-y-2">
                <p className="text-xs text-texto/65 dark:text-bege/55">Busca opcional: preenche só a sinopse e o autor. Revise antes de salvar.</p>
                <label className="block">
                  <span className="rotulo">Link da Amazon ou ISBN do livro</span>
                  <input value={linkAmazon} onChange={(e) => setLinkAmazon(e.target.value)} inputMode="url" placeholder="Cole o link da página do livro físico" className="campo text-sm" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => preencher(linkAmazon)} disabled={buscando || !linkAmazon.trim()} className="botao-secundario !py-2 text-sm">{buscando ? 'Buscando…' : 'Buscar por esta edição'}</button>
                  <button onClick={() => preencher()} disabled={buscando} className="botao-texto text-sm">Buscar pelo título e autor</button>
                </div>
              </div>
              {modeloNovo && (
                <label className="block"><span className="rotulo">Sobre o livro</span>
                  <textarea value={sobreLivro} onChange={(e) => setSobreLivro(e.target.value)} rows={6} maxLength={6000} className="campo text-[15px]" placeholder="Quando e como foi escrito, o formato, a edição que o clube vai ler." /></label>
              )}
              <label className="block"><span className="rotulo">Sobre o autor</span>
                <textarea value={sobreAutor} onChange={(e) => setSobreAutor(e.target.value)} rows={5} maxLength={6000} className="campo text-[15px]" placeholder="Quem é, quando viveu, o que escreveu." /></label>
              {modeloNovo && (
                <div className="grid grid-cols-[1fr_8rem] gap-2">
                  <label className="block"><span className="rotulo">Versículo <span className="font-normal text-texto/60 dark:text-bege/50">(opcional)</span></span>
                    <textarea value={versiculo} onChange={(e) => setVersiculo(e.target.value)} rows={2} maxLength={500} className="campo text-[15px]" placeholder="Texto do versículo" /></label>
                  <label className="block"><span className="rotulo">Referência</span>
                    <input value={versiculoRef} onChange={(e) => setVersiculoRef(e.target.value)} maxLength={60} className="campo text-sm" placeholder="Ef 6:11 (ARA)" /></label>
                </div>
              )}
              <label className="block"><span className="rotulo">Sinopse</span>
                <textarea value={sinopse} onChange={(e) => setSinopse(e.target.value)} rows={6} maxLength={6000} className="campo text-[15px]" placeholder="Do que trata o livro, sem contar o desfecho." /></label>
              {modeloNovo && (
                <>
                  <label className="block"><span className="rotulo">Temas abordados <span className="font-normal text-texto/60 dark:text-bege/50">(um por linha)</span></span>
                    <textarea value={temas} onChange={(e) => setTemas(e.target.value)} rows={5} maxLength={3000} className="campo text-[15px]" placeholder={'Oração e vida devocional.\nOrgulho espiritual.'} /></label>
                  <div>
                    <p className="rotulo">Como vamos ler este livro</p>
                    <div className="space-y-2">
                      {comoLer.map((c, k) => (
                        <div key={k} className="rounded-xl border border-marinho/10 dark:border-bege/10 p-2.5 space-y-1.5">
                          <div className="flex gap-2">
                            <input value={c.titulo} onChange={(e) => setComoLer((l) => l.map((x, j) => (j === k ? { ...x, titulo: e.target.value } : x)))} maxLength={80} className="campo py-1.5 text-sm font-semibold flex-1" placeholder="Leia invertendo." aria-label="Título do item" />
                            <button type="button" onClick={() => setComoLer((l) => l.filter((_, j) => j !== k))} aria-label="Tirar este item" className="p-2 text-texto/60 dark:text-bege/55 hover:text-red-700"><Icone nome="x" className="w-4 h-4" /></button>
                          </div>
                          <textarea value={c.texto} onChange={(e) => setComoLer((l) => l.map((x, j) => (j === k ? { ...x, texto: e.target.value } : x)))} rows={2} maxLength={600} className="campo py-1.5 text-sm" placeholder="Explicação curta." aria-label="Texto do item" />
                        </div>
                      ))}
                      <button type="button" onClick={() => setComoLer((l) => [...l, { titulo: '', texto: '' }])} className="botao-texto text-sm">+ Adicionar orientação</button>
                    </div>
                  </div>
                  <label className="block"><span className="rotulo">Frase de fechamento <span className="font-normal text-texto/60 dark:text-bege/50">(opcional)</span></span>
                    <input value={fecho} onChange={(e) => setFecho(e.target.value)} maxLength={200} className="campo text-[15px]" placeholder="Que esta leitura nos torne mais atentos." /></label>
                </>
              )}
              <label className="block"><span className="rotulo">Fonte <span className="font-normal text-texto/60 dark:text-bege/50">(de onde veio o texto)</span></span>
                <input value={fonte} onChange={(e) => setFonte(e.target.value)} maxLength={500} className="campo text-sm" /></label>
              <div className="flex gap-2">
                <button onClick={salvar} disabled={salvando} className="botao-primario">{salvando ? 'Salvando…' : 'Salvar'}</button>
                <button onClick={() => { setEditando(false); preencherFormulario(i) }} className="botao-secundario">Cancelar</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {vendoPdf && i?.apresentacao_pdf && (
        <div onClick={(e) => e.stopPropagation()}>
          <LeitorPdf titulo={`Apresentação · ${livro.titulo}`} subtitulo="Apresentação da leitura" url={() => linkDoDocumento(i.apresentacao_pdf!)}
            nomeArquivo={`Apresentação - ${livro.titulo} - Bereanos.pdf`} onFechar={() => setVendoPdf(false)} />
        </div>
      )}
    </div>,
    document.body
  )
}
