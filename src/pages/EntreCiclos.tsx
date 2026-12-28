import { useEffect } from 'react'
import type { Perfil } from '../lib/supabase'
import { buscarPendentes, type LivroPendente } from '../lib/pendentes'
import { useGuardado } from '../lib/useGuardado'
import Avatar from '../components/Avatar'
import CapaLivro from '../components/CapaLivro'
import CartaoRetrospectiva from '../components/CartaoRetrospectiva'
import Icone, { type NomeIcone } from '../components/Icone'
import LeiturasPendentes from '../components/LeiturasPendentes'
import Logo from '../components/Logo'
import { CartaoEncontro, saudacao, type Destino, type LivroAtivo } from './Inicio'

// Início da pausa entre dois ciclos: o último livro já foi concluído e o
// próximo ainda não foi cadastrado. O resto do app segue aberto (Perfil,
// Anotações, Registrar, Foco), usando o último livro como base.

interface Props {
  perfil: Perfil
  /** o último livro concluído */
  livro: LivroAtivo
  onIr: (destino: Destino | 'memoria' | 'admin') => void
  onAbrirLivro: (id: string) => void
  onContinuarPendente: (livroId: string) => void
  /** confere se o próximo livro já foi cadastrado */
  onConferir: () => void
}

export default function EntreCiclos({ perfil, livro, onIr, onAbrirLivro, onContinuarPendente, onConferir }: Props) {
  const [pendentes, setPendentes] = useGuardado<LivroPendente[]>(`entre-ciclos:${perfil.id}:pendentes`, [])
  useEffect(() => { onConferir() }, [])
  useEffect(() => { buscarPendentes(perfil).then(setPendentes).catch(() => { /* sem internet: fica o que já estava */ }) }, [perfil.id])
  const admin = perfil.role === 'admin'

  return (
    <div className="min-h-screen pb-28">
      <div className="px-5 pt-5 max-w-md mx-auto flex items-center justify-between">
        <Logo versao="horizontal" className="h-9" />
        <button onClick={() => onIr('perfil')} aria-label="Abrir seu perfil" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado">
          <Avatar nome={perfil.nome_exibicao} id={perfil.id} url={perfil.avatar_url} tamanho={40} />
        </button>
      </div>
      <header className="px-5 pt-5 pb-5 max-w-md mx-auto">
        <p className="text-sm text-texto/65 dark:text-bege/55 first-letter:uppercase">
          {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <h1 className="font-serif text-[30px] leading-tight text-marinho dark:text-bege">{saudacao()}, {perfil.nome_exibicao}</h1>
        <p className="text-[15px] text-texto/70 dark:text-bege/65 mt-1.5 leading-snug">
          Estamos entre um livro e outro. {admin ? 'Cadastre o próximo quando quiser.' : 'O próximo aparece aqui assim que for cadastrado.'}
        </p>
      </header>

      <main className="px-5 space-y-5 max-w-md mx-auto">
        <CartaoRetrospectiva perfil={perfil} onAbrir={() => onIr('retrospectiva')} />

        {admin && <button onClick={() => onIr('admin')} className="botao-primario">Cadastrar o próximo livro</button>}

        {livro.encontro_em && (
          <CartaoEncontro em={livro.encontro_em} local={livro.encontro_local ?? null} perguntas={0} onPerguntas={() => onIr('perguntas-encontro')} onAbrir={() => onIr('encontro')} />
        )}

        <LeiturasPendentes pendentes={pendentes} onContinuar={onContinuarPendente} />

        <section className="cartao p-4 flex items-center gap-4">
          <CapaLivro titulo={livro.titulo} capa={livro.capa_url} mini className="w-14 shrink-0 shadow-sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-dourado-escuro dark:text-dourado">Último livro do clube</p>
            <p className="font-serif text-[19px] leading-snug text-marinho dark:text-bege">{livro.titulo}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5">
              <button onClick={() => onAbrirLivro(livro.id)} className="botao-texto">Seu histórico</button>
              <button onClick={() => onIr('mural')} className="botao-texto">Ver o mural</button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3">
          <Atalho icone="estante" titulo="Próximas leituras" texto="Indique um livro para o clube" onClick={() => onIr('indicacoes')} />
          <Atalho icone="livro" titulo="Memória do clube" texto="A caminhada, livro a livro" onClick={() => onIr('memoria')} />
        </section>

        <p className="text-center font-serif italic text-[15px] text-texto/65 dark:text-bege/55 pt-2 pb-2">Ler. Examinar. Dialogar. Aplicar.</p>
      </main>
    </div>
  )
}

function Atalho({ icone, titulo, texto, onClick }: { icone: NomeIcone; titulo: string; texto: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="cartao p-4 text-left flex flex-col items-start justify-start hover:border-dourado/50 transition-colors">
      <Icone nome={icone} className="w-5 h-5 text-dourado" />
      <span className="font-semibold text-marinho dark:text-bege mt-2">{titulo}</span>
      <span className="text-xs text-texto/65 dark:text-bege/55 mt-0.5">{texto}</span>
    </button>
  )
}
