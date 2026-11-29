// Documentos do clube (Sistema Institucional): os PDFs oficiais ficam no
// bucket privado "institucional" e são abertos por link temporário.
// O leitor mostra o PDF original, página a página, sem converter nada.
import { supabase } from './supabase'

export interface DocumentoClube {
  id: string
  ordem: number
  titulo: string
  tipo: string
  para_convidado: boolean
  arquivo: string | null
  paginas: number | null
  atualizado_em: string | null
  /** 'institucional' (Sistema Institucional) ou 'leitura' (Materiais de leitura) */
  grupo?: string
  /** marca curta no lugar do número (ex.: CL, GC) */
  sigla?: string | null
}

export async function carregarDocumentos(): Promise<DocumentoClube[] | null> {
  const { data, error } = await supabase.from('documentos_institucionais')
    .select('*').order('ordem')
  if (error) return null
  return (data ?? []) as DocumentoClube[]
}

/** Link temporário (1 hora) para o arquivo atual do documento. */
export async function linkDoDocumento(arquivo: string): Promise<string> {
  const { data, error } = await supabase.storage.from('institucional').createSignedUrl(arquivo, 3600)
  if (error || !data?.signedUrl) throw new Error('Não foi possível abrir o documento')
  return data.signedUrl
}

export function marcaDoDocumento(d: { ordem: number; sigla?: string | null }) {
  return d.sigla || String(d.ordem).padStart(2, '0')
}

export function nomeDoArquivo(d: { ordem: number; titulo: string; grupo?: string }) {
  if (d.grupo === 'leitura') return `${d.titulo}${/bereanos/i.test(d.titulo) ? '' : ' - Bereanos'}.pdf`
  // "Guia de Encontros do Bereanos" não vira "... Bereanos - Bereanos.pdf"
  return `${String(d.ordem).padStart(2, '0')} - ${d.titulo}${/bereanos/i.test(d.titulo) ? '' : ' - Bereanos'}.pdf`
}

// ---------- pdf.js, carregado só quando um documento é aberto ----------
const VERSAO_PDFJS = '4.10.38'
const BASE_PDFJS = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${VERSAO_PDFJS}`
let pdfjs: Promise<any> | null = null

export function carregarPdfjs(): Promise<any> {
  if (!pdfjs) {
    pdfjs = import(/* @vite-ignore */ `${BASE_PDFJS}/build/pdf.min.mjs`).then((m: any) => {
      m.GlobalWorkerOptions.workerSrc = `${BASE_PDFJS}/build/pdf.worker.min.mjs`
      return m
    }).catch((e) => { pdfjs = null; throw e })
  }
  return pdfjs
}

/** Abre um PDF (link ou bytes) com as fontes e mapas de caracteres do próprio pdf.js. */
export async function abrirPdf(fonte: string | ArrayBuffer) {
  const lib = await carregarPdfjs()
  const opcoes = { cMapUrl: `${BASE_PDFJS}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${BASE_PDFJS}/standard_fonts/` }
  return lib.getDocument(typeof fonte === 'string' ? { url: fonte, ...opcoes } : { data: new Uint8Array(fonte), ...opcoes }).promise
}

/** Baixa o PDF original com um nome legível. */
export async function baixarPdf(url: string, nome: string) {
  const resp = await fetch(url)
  if (!resp.ok) throw new Error('falhou')
  const blob = await resp.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
