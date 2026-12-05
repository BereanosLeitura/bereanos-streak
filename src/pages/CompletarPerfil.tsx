import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import PaginaCentralizada from '../components/PaginaCentralizada'
import Marca from '../components/Marca'

// Tela do primeiro acesso: troca a senha temporária e preenche o perfil.
// Só é mostrada quando perfis.senha_temporaria = true (ver App.tsx).

interface Props {
  userId: string
  onConcluido: () => void
}

export default function CompletarPerfil({ userId, onConcluido }: Props) {
  const [nomeCompleto, setNomeCompleto] = useState('')
  const [nomeExibicao, setNomeExibicao] = useState('')
  const [dataNascimento, setDataNascimento] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [repetir, setRepetir] = useState('')
  const [vendo, setVendo] = useState(false)
  // senha já trocada numa tentativa anterior (o perfil é que falhou): não troca de novo
  const [senhaFeita, setSenhaFeita] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)

  // já preenche com o que existe (nome dado pelo admin, ou dados de antes de uma senha nova)
  useEffect(() => {
    supabase.from('perfis').select('nome_completo, nome_exibicao, data_nascimento').eq('id', userId).maybeSingle()
      .then(({ data }) => {
        if (!data) return
        if (data.nome_completo && data.nome_completo.includes(' ')) setNomeCompleto((v) => v || data.nome_completo)
        if (data.nome_exibicao && !data.nome_exibicao.includes('@')) setNomeExibicao((v) => v || data.nome_exibicao)
        if (data.data_nascimento) setDataNascimento((v) => v || data.data_nascimento)
      })
  }, [userId])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)

    if (nomeCompleto.trim().length < 3 || !nomeExibicao.trim()) {
      setErro('Preencha seu nome completo e o nome que aparece para o grupo.')
      return
    }
    if (novaSenha.length < 8) {
      setErro('A nova senha precisa ter pelo menos 8 caracteres.')
      return
    }
    if (novaSenha !== repetir) {
      setErro('As duas senhas não são iguais. Digite de novo.')
      return
    }

    setCarregando(true)

    if (senhaFeita !== novaSenha) {
      const { error: erroSenha } = await supabase.auth.updateUser({ password: novaSenha })
      if (erroSenha) {
        setCarregando(false)
        setErro(motivoSenha(erroSenha.message))
        return
      }
      setSenhaFeita(novaSenha)
    }

    const { error: erroPerfil } = await supabase
      .from('perfis')
      .update({
        nome_completo: nomeCompleto.trim(),
        nome_exibicao: nomeExibicao.trim(),
        data_nascimento: dataNascimento || null,
        senha_temporaria: false
      })
      .eq('id', userId)

    setCarregando(false)

    if (erroPerfil) {
      setErro(/fetch|network/i.test(erroPerfil.message)
        ? 'Sua senha nova já vale, mas os dados não foram salvos: parece que a internet caiu. Toque de novo em "Concluir e entrar".'
        : 'Sua senha nova já vale, mas os dados não foram salvos. Toque de novo em "Concluir e entrar".')
      return
    }

    onConcluido()
  }

  return (
    <PaginaCentralizada>
      <Marca subtitulo="Primeiro acesso: complete seus dados" />

      <form onSubmit={salvar} className="cartao p-6 space-y-4">
        <div>
          <label className="rotulo">Nome completo</label>
          <input aria-label="Nome completo"
            required
            autoFocus
            value={nomeCompleto}
            onChange={(e) => setNomeCompleto(e.target.value)}
            className="campo"
          />
        </div>

        <div>
          <label className="rotulo">Nome que aparece para o grupo</label>
          <input aria-label="Nome que aparece para o grupo"
            required
            value={nomeExibicao}
            onChange={(e) => setNomeExibicao(e.target.value)}
            placeholder="ex: Felipe M."
            className="campo"
          />
        </div>

        <div>
          <label className="rotulo">Data de nascimento</label>
          <input aria-label="Data de nascimento"
            type="date"
            value={dataNascimento}
            onChange={(e) => setDataNascimento(e.target.value)}
            className="campo"
          />
          <p className="text-xs text-texto/65 dark:text-bege/55 mt-1.5">
            Usada só para um destaque discreto de aniversário dentro do app.
          </p>
        </div>

        <div className="pt-3 border-t border-dourado/15">
          <label className="rotulo">Nova senha (substitui a temporária)</label>
          <div className="relative">
            <input aria-label="Nova senha" autoComplete="new-password"
              type={vendo ? 'text' : 'password'}
              required
              minLength={8}
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              placeholder="pelo menos 8 caracteres"
              className="campo pr-20"
            />
            <button type="button" onClick={() => setVendo((v) => !v)} aria-pressed={vendo}
              className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1.5 text-xs font-semibold text-dourado-escuro dark:text-dourado">
              {vendo ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          <label className="rotulo mt-3" htmlFor="repetir-senha">Repita a nova senha</label>
          <input id="repetir-senha" autoComplete="new-password"
            type={vendo ? 'text' : 'password'}
            required
            value={repetir}
            onChange={(e) => setRepetir(e.target.value)}
            aria-invalid={(repetir.length >= novaSenha.length && repetir !== novaSenha && repetir !== '') || undefined}
            className="campo"
          />
          {repetir.length >= novaSenha.length && repetir !== '' && repetir !== novaSenha && (
            <p className="text-xs text-red-700 dark:text-red-400 mt-1">As duas senhas não são iguais.</p>
          )}
          <p className="text-xs text-texto/65 dark:text-bege/55 mt-1.5">É com ela que você vai entrar daqui para a frente.</p>
        </div>

        {erro && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">
            {erro}
          </p>
        )}

        <button type="submit" disabled={carregando} className="botao-primario">
          {carregando ? 'Salvando…' : 'Concluir e entrar'}
        </button>
      </form>
    </PaginaCentralizada>
  )
}

// mensagens do Supabase vêm em inglês; traduz as que um membro pode ver
function motivoSenha(msg: string): string {
  if (/different/i.test(msg)) return 'A senha nova precisa ser diferente da senha temporária.'
  if (/weak|pwned|leaked|characters/i.test(msg)) return 'Essa senha é fácil demais de adivinhar. Misture letras e números.'
  if (/fetch|network/i.test(msg)) return 'Sem conexão com a internet. Confira e toque de novo.'
  if (/session|jwt|expired/i.test(msg)) return 'Seu acesso expirou. Saia e entre de novo com a senha temporária.'
  return 'Não foi possível trocar a senha. Tente de novo em instantes.'
}
