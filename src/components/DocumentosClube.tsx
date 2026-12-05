import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAviso } from './Toast'
import Icone from './Icone'
import LeitorPdf from './LeitorPdf'
import { abrirPdf, carregarDocumentos, linkDoDocumento, marcaDoDocumento, nomeDoArquivo, type DocumentoClube } from '../lib/institucional'

// Lista dos documentos do clube (Sistema Institucional).
// No Perfil: abre o leitor. No Painel do admin: também envia e troca o PDF.

interface Aberto { titulo: string; subtitulo: string; url: string | (() => Promise<string>); nome: string }

function Numero({ marca }: { marca: string }) {
  return (
    <span className="w-9 h-11 shrink-0 flex items-center justify-center border border-dourado bg-folha dark:bg-noite text-[12px] font-semibold tabular text-dourado-escuro dark:text-dourado">
      {marca}
    </span>
  )
}

export function ListaDocumentos({ docs, onAbrir, extra }: { docs: { id: string; ordem: number; sigla?: string | null; titulo: string; tipo: string; paginas: number | null; disponivel: boolean }[]; onAbrir: (id: string) => void; extra?: (id: string) => React.ReactNode }) {
  return (
    <ul className="divide-y divide-marinho/[0.07] dark:divide-bege/[0.08]">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-3 py-2.5">
          <button onClick={() => d.disponivel && onAbrir(d.id)} disabled={!d.disponivel} className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:cursor-default">
            <Numero marca={marcaDoDocumento(d)} />
            <span className="min-w-0">
              <span className={`block text-[15px] leading-snug ${d.disponivel ? 'text-marinho dark:text-bege' : 'text-texto/50 dark:text-bege/45'}`}>{d.titulo}</span>
              <span className="block text-xs text-texto/65 dark:text-bege/55">{d.tipo}{d.disponivel ? (d.paginas ? ` · ${d.paginas} ${d.paginas === 1 ? 'página' : 'páginas'}` : '') : ' · em breve'}</span>
            </span>
          </button>
          {extra?.(d.id)}
        </li>
      ))}
    </ul>
  )
}

/** Seção do Perfil. */
// começa recolhida: são 10 documentos e a seção é consulta eventual
const CHAVE_ABERTO = 'bereanos-documentos-aberto'

export default function DocumentosClube({ admin }: { admin: boolean }) {
  const [docs, setDocs] = useState<DocumentoClube[] | null>(null)
  const [aberto, setAberto] = useState<Aberto | null>(null)
  const [recolhido, setRecolhido] = useState(() => { try { return localStorage.getItem(CHAVE_ABERTO) !== '1' } catch { return true } })
  function alternar() {
    setRecolhido((r) => { try { localStorage.setItem(CHAVE_ABERTO, r ? '1' : '0') } catch { /* ok */ } return !r })
  }
  useEffect(() => { carregarDocumentos().then(setDocs) }, [])

  if (docs === null) return null // tabela ainda não existe ou sem conexão: a seção não aparece
  const algum = docs.some((d) => d.arquivo)
  if (!algum && !admin) return null

  function abrir(id: string) {
    const d = docs!.find((x) => x.id === id)
    if (!d?.arquivo) return
    setAberto({ titulo: d.grupo === 'leitura' ? d.titulo : `${marcaDoDocumento(d)} · ${d.titulo}`, subtitulo: d.tipo, url: () => linkDoDocumento(d.arquivo!), nome: nomeDoArquivo(d) })
  }
  const leitura = docs.filter((d) => d.grupo === 'leitura' && (d.arquivo || admin))
  const institucional = docs.filter((d) => (d.grupo ?? 'institucional') !== 'leitura')

  return (
    <section className="cartao p-5 mt-4">
      <button onClick={alternar} aria-expanded={!recolhido} className="w-full flex items-center justify-between gap-3 text-left">
        <span>
          <span className="block font-serif text-xl text-marinho dark:text-bege">Documentos do clube</span>
          <span className="block text-xs text-texto/65 dark:text-bege/55 mt-0.5">{docs.filter((d) => d.arquivo).length} documentos para ler ou baixar</span>
        </span>
        <span className="flex items-center gap-1 text-xs font-semibold text-dourado-escuro dark:text-dourado shrink-0">
          {recolhido ? 'Mostrar' : 'Recolher'}
          <Icone nome="seta-direita" className={`w-4 h-4 transition-transform ${recolhido ? 'rotate-90' : '-rotate-90'}`} />
        </span>
      </button>
      {!recolhido && <>
      <p className="legenda mt-2">Os materiais e os documentos oficiais do Bereanos, como foram feitos. Toque para ler ou baixar o PDF.</p>
      {!algum && admin && <p className="text-xs text-dourado-escuro dark:text-dourado mt-2">Os PDFs ainda não foram enviados. Envie em Painel do admin, aba Clube.</p>}
      {leitura.length > 0 && (
        <>
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[.16em] text-dourado-escuro dark:text-dourado">Materiais de leitura</p>
          <ListaDocumentos docs={leitura.map((d) => ({ ...d, disponivel: !!d.arquivo }))} onAbrir={abrir} />
        </>
      )}
      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[.16em] text-dourado-escuro dark:text-dourado">Sistema institucional</p>
      <ListaDocumentos docs={institucional.map((d) => ({ ...d, disponivel: !!d.arquivo }))} onAbrir={abrir} />
      {admin && <p className="text-xs text-texto/60 dark:text-bege/50 mt-3">Para enviar, trocar ou excluir um PDF: Painel do admin, aba Clube.</p>}
      </>}
      {aberto && <LeitorPdf titulo={aberto.titulo} subtitulo={aberto.subtitulo} url={aberto.url} nomeArquivo={aberto.nome} onFechar={() => setAberto(null)} />}
    </section>
  )
}

/** Painel do admin: enviar e trocar os PDFs. */
export function GerenciarDocumentos({ adminId }: { adminId: string }) {
  const [docs, setDocs] = useState<DocumentoClube[] | null | 'sem-tabela'>(null)
  const [enviando, setEnviando] = useState<string | null>(null)
  const [aberto, setAberto] = useState<Aberto | null>(null)
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const alvo = useRef<string | null>(null)
  const avisar = useAviso()
  const recarregar = () => carregarDocumentos().then((d) => setDocs(d ?? 'sem-tabela'))
  useEffect(() => { recarregar() }, [])

  async function enviar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    const id = alvo.current
    if (!arquivo || !id || docs === null || docs === 'sem-tabela') return
    const d = docs.find((x) => x.id === id)!
    if (arquivo.type !== 'application/pdf' && !arquivo.name.toLowerCase().endsWith('.pdf')) return avisar('Escolha um arquivo PDF', 'erro')
    if (arquivo.size > 15 * 1024 * 1024) return avisar('O PDF passa de 15 MB', 'erro')
    setEnviando(id)
    try {
      // conta as páginas e confirma que o arquivo abre antes de enviar
      const pdf = await abrirPdf(await arquivo.arrayBuffer())
      const paginas = pdf.numPages as number
      const caminho = `${id}/${Date.now()}.pdf`
      const { error: erroEnvio } = await supabase.storage.from('institucional').upload(caminho, arquivo, { contentType: 'application/pdf', upsert: false })
      if (erroEnvio) throw erroEnvio
      const { error } = await supabase.from('documentos_institucionais')
        .update({ arquivo: caminho, paginas, atualizado_em: new Date().toISOString(), atualizado_por: adminId }).eq('id', id)
      if (error) throw error
      if (d.arquivo) await supabase.storage.from('institucional').remove([d.arquivo])
      avisar(d.arquivo ? `${d.titulo}: versão nova no ar` : `${d.titulo}: enviado`)
      recarregar()
    } catch {
      avisar('Não foi possível enviar o PDF', 'erro')
    }
    setEnviando(null)
  }

  // excluir o PDF: o documento continua na lista, como "em breve"
  async function excluir(id: string) {
    if (docs === null || docs === 'sem-tabela') return
    if (confirmando !== id) {
      setConfirmando(id)
      setTimeout(() => setConfirmando((c) => (c === id ? null : c)), 4000)
      return
    }
    setConfirmando(null)
    const d = docs.find((x) => x.id === id)!
    if (!d.arquivo) return
    setEnviando(id)
    const { error } = await supabase.from('documentos_institucionais')
      .update({ arquivo: null, paginas: null, atualizado_em: new Date().toISOString(), atualizado_por: adminId }).eq('id', id)
    if (!error) await supabase.storage.from('institucional').remove([d.arquivo])
    setEnviando(null)
    if (error) return avisar('Não foi possível excluir o PDF', 'erro')
    avisar(`${d.titulo}: PDF excluído`)
    recarregar()
  }

  if (docs === null) return <div className="esqueleto h-40" />
  if (docs === 'sem-tabela') return <p className="legenda">Falta rodar a atualização 0024 no Supabase para guardar os documentos.</p>

  const faltam = docs.filter((d) => !d.arquivo).length
  return (
    <div>
      <p className="legenda">{faltam ? `${faltam} de ${docs.length} ainda sem PDF.` : 'Todos os documentos enviados.'} Os marcados com “convite” aparecem também para quem recebe um convite, antes de criar o acesso.</p>
      <input ref={entrada} type="file" accept="application/pdf,.pdf" className="hidden" onChange={enviar} />
      <div className="mt-2">
        <ListaDocumentos
          docs={docs.map((d) => ({ ...d, disponivel: !!d.arquivo }))}
          onAbrir={(id) => {
            const d = docs.find((x) => x.id === id)!
            setAberto({ titulo: d.grupo === 'leitura' ? d.titulo : `${marcaDoDocumento(d)} · ${d.titulo}`, subtitulo: d.tipo, url: () => linkDoDocumento(d.arquivo!), nome: nomeDoArquivo(d) })
          }}
          extra={(id) => {
            const d = docs.find((x) => x.id === id)!
            return (
              <span className="flex flex-col items-end gap-1 shrink-0">
                {d.para_convidado && <span className="text-[10px] font-semibold uppercase tracking-wide text-dourado-escuro dark:text-dourado">convite</span>}
                <button onClick={() => { alvo.current = id; entrada.current?.click() }} disabled={!!enviando}
                  className="text-xs font-semibold text-dourado-escuro dark:text-dourado disabled:opacity-40">
                  {enviando === id ? 'Aguarde…' : d.arquivo ? 'Trocar PDF' : 'Enviar PDF'}
                </button>
                {d.arquivo && (
                  <button onClick={() => excluir(id)} disabled={!!enviando}
                    className={`text-xs font-semibold disabled:opacity-40 ${confirmando === id ? 'text-red-700 dark:text-red-400' : 'text-texto/60 dark:text-bege/55'}`}>
                    {confirmando === id ? 'Toque de novo para excluir' : 'Excluir PDF'}
                  </button>
                )}
              </span>
            )
          }}
        />
      </div>
      {aberto && <LeitorPdf titulo={aberto.titulo} subtitulo={aberto.subtitulo} url={aberto.url} nomeArquivo={aberto.nome} onFechar={() => setAberto(null)} />}
    </div>
  )
}
