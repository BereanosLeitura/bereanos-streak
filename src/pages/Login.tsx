import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import PaginaCentralizada from '../components/PaginaCentralizada'
import Marca from '../components/Marca'

function mensagemDeErro(error: { name: string; code?: string; status?: number }): string {
  if (error.name === 'AuthRetryableFetchError') return 'Sem conexão com o servidor. Confira a internet e tente de novo.'
  if (error.code === 'user_banned') return 'Seu acesso está suspenso. Fale com o admin do clube.'
  if (error.code === 'invalid_credentials' || (!error.code && error.status === 400)) return 'E-mail ou senha incorretos. Confira e tente de novo.'
  return 'Não foi possível entrar agora. Espere um pouco e tente de novo.'
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [esqueci, setEsqueci] = useState(false)
  const [vendo, setVendo] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    setCarregando(true)

    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })

    setCarregando(false)
    if (error) {
      setErro(mensagemDeErro(error))
      return
    }
    // App.tsx redireciona sozinho ao detectar sessão ativa (onAuthStateChange)
  }

  return (
    <PaginaCentralizada>
      <Marca subtitulo="Entre com o acesso enviado pelo admin" />

      <form onSubmit={entrar} className="cartao p-6 space-y-4">
        <div>
          <label className="rotulo" htmlFor="email">E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="campo"
          />
        </div>

        <div>
          <label className="rotulo" htmlFor="senha">Senha</label>
          <div className="relative">
            <input
              id="senha"
              type={vendo ? 'text' : 'password'}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="campo pr-20"
            />
            <button type="button" onClick={() => setVendo((v) => !v)} aria-pressed={vendo}
              className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1.5 text-xs font-semibold text-dourado-escuro dark:text-dourado">
              {vendo ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </div>

        {erro && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">
            {erro}
          </p>
        )}

        <button type="submit" disabled={carregando} className="botao-primario">
          {carregando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>

      <p className="text-xs text-center text-texto/65 dark:text-bege/55 mt-5">
        Se você recebeu uma senha temporária, vai trocá-la no próximo passo.
      </p>
      <div className="text-center mt-2">
        <button type="button" onClick={() => setEsqueci((v) => !v)} className="botao-texto text-sm" aria-expanded={esqueci}>Esqueci minha senha</button>
      </div>
      {esqueci && (
        <div className="cartao p-4 mt-3 text-sm text-texto/80 dark:text-bege/80 animate-subir-suave">
          Sem problema. Avise o admin do clube: uma senha temporária nova é gerada pelo próprio app e enviada para você no privado.
          Ao entrar com ela, você cria uma senha sua de novo. Seus registros e anotações continuam todos aqui.
        </div>
      )}

      <figure className="mt-10 text-center">
        <blockquote className="font-serif italic text-[17px] leading-relaxed text-marinho/80 dark:text-bege/75">
          “Examinavam as Escrituras todos os dias, para ver se as coisas eram assim.”
        </blockquote>
        <figcaption className="text-xs text-dourado-escuro dark:text-dourado mt-2">Atos 17:11</figcaption>
      </figure>
    </PaginaCentralizada>
  )
}
