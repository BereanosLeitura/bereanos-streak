import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { MarcoLeitura, TelaTerminei } from './components/Celebracao'
import { supabase, buscarPerfilAtual, type Perfil as TPerfil } from './lib/supabase'
import { tokenDaUrl, limparTokenDaUrl } from './lib/adminMembros'
import { sincronizarTudo } from './lib/sync'
import { esquecerTelas } from './lib/cacheTela'
import { aplicarTema, temaSalvoLocal, type TemaPreferido } from './lib/tema'
import { ProvedorAvisos } from './components/Toast'
import { ProvedorFotos } from './lib/fotos'
import Icone, { type NomeIcone } from './components/Icone'
import Login from './pages/Login'
import CompletarPerfil from './pages/CompletarPerfil'
import Inicio, { type LivroAtivo, type Destino } from './pages/Inicio'
import EntreCiclos from './pages/EntreCiclos'
import RegistrarLeitura from './pages/RegistrarLeitura'
import EstadoConexao from './components/EstadoConexao'
import GuiaBoasVindas from './components/GuiaBoasVindas'
import { ContagemContext, buscarPadraoClube, padraoClubeLocal, aplicarTamanhoLetra, tamanhoLetraSalvo, aplicarFonteNotas, fonteNotasSalva, aplicarEfeitos, efeitosAtivos } from './lib/preferencias'
import type { PreCarga } from './pages/Compartilhar'
import type { FiltroInicialNotas } from './pages/Notas'

// Telas carregadas sob demanda: o app abre mais rápido no celular.
// Depois de uma versão nova no ar, o arquivo antigo de uma tela pode não existir
// mais: nesse caso o app recarrega uma vez e já abre a versão nova.
function sobDemanda<T extends ComponentType<any>>(carregar: () => Promise<{ default: T }>) {
  return lazy(() => carregar().then((m) => {
    try { sessionStorage.removeItem('bereanos-streak-recarregou') } catch { /* ok */ }
    return m
  }).catch((erro) => {
    let jaRecarregou = true
    try { jaRecarregou = sessionStorage.getItem('bereanos-streak-recarregou') === '1' } catch { /* ok */ }
    if (!jaRecarregou && navigator.onLine) {
      try { sessionStorage.setItem('bereanos-streak-recarregou', '1') } catch { /* ok */ }
      location.reload()
      return new Promise<{ default: T }>(() => {})
    }
    throw erro
  }))
}
const Pomodoro = sobDemanda(() => import('./pages/Pomodoro'))
const Metas = sobDemanda(() => import('./pages/Metas'))
const Notas = sobDemanda(() => import('./pages/Notas'))
const Perfil = sobDemanda(() => import('./pages/Perfil'))
const AdminPainel = sobDemanda(() => import('./pages/AdminPainel'))
const Compartilhar = sobDemanda(() => import('./pages/Compartilhar'))
const LivroDetalhe = sobDemanda(() => import('./pages/LivroDetalhe'))
const Panorama = sobDemanda(() => import('./pages/Panorama'))
const Encontro = sobDemanda(() => import('./pages/Encontro'))
const Indicacoes = sobDemanda(() => import('./pages/Indicacoes'))
const Ano = sobDemanda(() => import('./pages/Ano'))
const Retrospectiva = sobDemanda(() => import('./pages/Retrospectiva'))
const Metricas = sobDemanda(() => import('./pages/Metricas'))
const Memoria = sobDemanda(() => import('./pages/Memoria'))
const AceitarConvite = sobDemanda(() => import('./pages/AceitarConvite'))

// Cópia local do perfil e do livro: o app abre mesmo sem internet.
const CACHE_PERFIL = 'bereanos-streak-cache-perfil'
const CACHE_LIVRO = 'bereanos-streak-cache-livro'
// Guardados no aparelho sem o id da pessoa: saem ao trocar de conta.
const CHAVES_DA_PESSOA = ['bereanos-streak-pomodoro-ativo', 'bereanos-streak-intervalo', 'bereanos-streak-rascunho-cartao']
function lerCache<T>(chave: string): T | null {
  try { const v = localStorage.getItem(chave); return v ? JSON.parse(v) as T : null } catch { return null }
}
function gravarCache(chave: string, valor: unknown) {
  try { if (valor == null) localStorage.removeItem(chave); else localStorage.setItem(chave, JSON.stringify(valor)) } catch { /* ok */ }
}

const ABAS_PRINCIPAIS: Aba[] = ['inicio', 'foco', 'registrar', 'notas', 'compartilhar']

type Aba = 'inicio' | 'foco' | 'registrar' | 'notas' | 'compartilhar' | 'metas' | 'perfil' | 'admin' | 'livro' | 'panorama' | 'encontro' | 'indicacoes' | 'ano' | 'retrospectiva' | 'metricas' | 'memoria'

export default function App() {
  return (
    <ProvedorAvisos>
      <ProvedorFotos>
        <Aplicativo />
      </ProvedorFotos>
    </ProvedorAvisos>
  )
}

function Aplicativo() {
  const [sessaoChecada, setSessaoChecada] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [perfil, setPerfil] = useState<TPerfil | null>(null)
  const [perfilFalhou, setPerfilFalhou] = useState(false) // não veio nem do servidor nem da cópia
  const [tentativaPerfil, setTentativaPerfil] = useState(0)
  const [livro, setLivro] = useState<LivroAtivo | null | undefined>(undefined) // undefined = ainda não checou
  const [aba, setAba] = useState<Aba>('inicio')
  const [tema, setTema] = useState<TemaPreferido>(() => temaSalvoLocal())
  const [versao, setVersao] = useState(0) // força recarregar o Início depois de um registro
  const [preCarga, setPreCarga] = useState<PreCarga | null>(null)
  const [focoAtivo, setFocoAtivo] = useState(false) // esconde a navegação durante a sessão de foco
  const [notasInicial, setNotasInicial] = useState<FiltroInicialNotas | null>(null)
  const [terminado, setTerminado] = useState<LivroAtivo | null>(null)
  const [marco, setMarco] = useState<{ valor: number; titulo: string } | null>(null)
  const [livroDetalhe, setLivroDetalhe] = useState<string | null>(null)
  // Convite por link: o token vem no endereço e vale antes de existir sessão.
  const [convite, setConvite] = useState<string | null>(() => tokenDaUrl())
  // Quem já está logado não precisa da tela do convite: o link sai do endereço
  // para não ficar guardado no histórico nem ser reaberto por engano.
  useEffect(() => { if (convite && userId) { limparTokenDaUrl(); setConvite(null) } }, [convite, userId])
  const [livroCompartilhar, setLivroCompartilhar] = useState<LivroAtivo | null>(null) // livro da Estante, quando a imagem é de um ciclo passado
  const [verGuia, setVerGuia] = useState(false)
  const [livroEncontro, setLivroEncontro] = useState<LivroAtivo | null>(null) // encontro de um ciclo passado
  const [entreCiclos, setEntreCiclos] = useState<'menu' | 'indicacoes' | 'memoria'>('menu')
  const [versaoNova, setVersaoNova] = useState(false)
  useEffect(() => {
    const aoChegar = () => setVersaoNova(true)
    window.addEventListener('app-versao-nova', aoChegar)
    return () => window.removeEventListener('app-versao-nova', aoChegar)
  }, [])
  // Caminho percorrido até a tela de agora. O botão voltar desempilha, então
  // Perfil > Memória > Livro volta para Memória, e não para a última tela
  // que por acaso tenha sido aberta antes.
  const [pilha, setPilha] = useState<Aba[]>([])
  const [anoRetro, setAnoRetro] = useState<number | undefined>(undefined) // ano escolhido em Seu ano; vazio = o da temporada
  const [metricasInicial, setMetricasInicial] = useState<'voce' | 'grupo'>('voce')
  const [pendenteInicial, setPendenteInicial] = useState<string | null>(null)
  useEffect(() => { if (aba !== 'registrar') setPendenteInicial(null) }, [aba])

  // Ao chegar numa aba da barra de baixo, o caminho guardado deixa de valer:
  // dali ninguém "volta", começa um caminho novo.
  useEffect(() => { if (ABAS_PRINCIPAIS.includes(aba)) setPilha((p) => (p.length ? [] : p)) }, [aba])
  const [contagemPadrao, setContagemPadrao] = useState(() => padraoClubeLocal())
  const ultimaAtualizacao = useRef(Date.now())
  const chaveGuia = perfil ? `bereanos-streak-guia-visto-${perfil.id}` : null

  // primeira vez neste aparelho: abre o guia curto de boas-vindas
  useEffect(() => {
    if (!chaveGuia || !livro || perfil?.senha_temporaria) return
    let visto = true
    try { visto = localStorage.getItem(chaveGuia) === '1' } catch { /* ok */ }
    if (!visto) setVerGuia(true)
  }, [chaveGuia, !!livro])

  function fecharGuia() {
    setVerGuia(false)
    try { if (chaveGuia) localStorage.setItem(chaveGuia, '1') } catch { /* ok */ }
  }

  // Ao voltar para o app (depois de um tempo fora), sincroniza e atualiza o Início.
  useEffect(() => {
    const aoVoltar = async () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - ultimaAtualizacao.current < 60_000) return
      ultimaAtualizacao.current = Date.now()
      await sincronizarTudo()
      setVersao((v) => v + 1)
    }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => document.removeEventListener('visibilitychange', aoVoltar)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user.id ?? null)
      setSessaoChecada(true)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((evento, session) => {
      if (evento === 'SIGNED_OUT') {
        esquecerTelas()
        gravarCache(CACHE_PERFIL, null)
        gravarCache(CACHE_LIVRO, null)
        // O que é de uma pessoa só não fica para quem entrar depois no mesmo
        // celular: o Foco em andamento (seria salvo para a outra conta) e o
        // rascunho do Compartilhar (pode ter texto de anotação privada).
        for (const chave of CHAVES_DA_PESSOA) gravarCache(chave, null)
      }
      setUserId(session?.user.id ?? null)
    })

    sincronizarTudo()
    aplicarTema(temaSalvoLocal())

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const aoMudarSistema = () => {
      if (temaSalvoLocal() === 'sistema') aplicarTema('sistema')
    }
    media.addEventListener('change', aoMudarSistema)

    return () => {
      listener.subscription.unsubscribe()
      media.removeEventListener('change', aoMudarSistema)
    }
  }, [])

  useEffect(() => {
    if (!userId) {
      setPerfil(null)
      setPerfilFalhou(false)
      setLivro(undefined)
      setPilha([])
      setAba('inicio')
      return
    }
    let valendo = true
    setPerfilFalhou(false)
    // Internet muito lenta: depois de um tempo, oferece tentar de novo ou sair,
    // em vez de deixar a pessoa presa no "Carregando seu perfil".
    const demorou = setTimeout(() => { if (valendo) setPerfilFalhou(true) }, 12_000)
    buscarPerfilAtual().then((p) => {
      if (!valendo) return
      clearTimeout(demorou)
      // sem internet, usa a última cópia do perfil desta mesma conta
      const cache = lerCache<TPerfil>(CACHE_PERFIL)
      const final = p ?? (cache?.id === userId ? cache : null)
      setPerfil(final)
      setPerfilFalhou(!final)
      if (p) gravarCache(CACHE_PERFIL, p)
      if (final) {
        aplicarTema(final.tema_preferido)
        setTema(final.tema_preferido)
      }
    }).catch(() => { if (valendo) { clearTimeout(demorou); setPerfilFalhou(true) } })
    return () => { valendo = false; clearTimeout(demorou) }
  }, [userId, tentativaPerfil])

  useEffect(() => {
    if (!perfil || perfil.senha_temporaria) return
    carregarLivroAtivo()
    buscarPadraoClube().then(setContagemPadrao)
  }, [perfil?.id, perfil?.senha_temporaria])

  // Depois que o Início abre, baixa em segundo plano as telas das abas,
  // para a troca de aba ser imediata (e funcionar mesmo se a internet cair).
  useEffect(() => {
    if (!perfil || perfil.senha_temporaria) return
    const t = setTimeout(() => {
      const telas: (() => Promise<unknown>)[] = [() => import('./pages/Pomodoro'), () => import('./pages/Notas'), () => import('./pages/Compartilhar'), () => import('./pages/Metas'), () => import('./pages/Perfil'), () => import('./pages/Encontro')]
      telas.reduce<Promise<unknown>>((p, carregar) => p.then(carregar).catch(() => undefined), Promise.resolve())
    }, 2500)
    return () => clearTimeout(t)
  }, [perfil?.id])

  useEffect(() => { aplicarTamanhoLetra(tamanhoLetraSalvo()); aplicarFonteNotas(fonteNotasSalva()); aplicarEfeitos(efeitosAtivos()) }, [])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [aba])

  async function carregarLivroAtivo() {
    const buscar = (status: 'ativo' | 'concluido') => supabase
      .from('livros')
      .select('id, titulo, autor, capa_url, paginas_totais, ciclo_inicio, ciclo_fim, encontro_em, encontro_local, status')
      .eq('status', status)
    let { data, error } = await buscar('ativo').order('created_at', { ascending: false }).limit(1).maybeSingle()
    // pausa entre dois ciclos: o app segue aberto com o último livro concluído
    if (!data && !error) {
      ({ data, error } = await buscar('concluido').order('ciclo_fim', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false }).limit(1).maybeSingle())
    }
    if (error) {
      // falha de rede: mantém o último livro conhecido
      setLivro(lerCache<LivroAtivo>(CACHE_LIVRO) ?? null)
      return
    }
    gravarCache(CACHE_LIVRO, data ?? null)
    setLivro(data ?? null)
  }

  async function mudarTema(novo: TemaPreferido) {
    aplicarTema(novo)
    setTema(novo)
    if (perfil) {
      await supabase.from('perfis').update({ tema_preferido: novo }).eq('id', perfil.id)
      setPerfil({ ...perfil, tema_preferido: novo })
    }
  }

  // tela de abertura (index.html): sai quando a primeira tela de verdade está pronta
  const pronto = sessaoChecada && (!userId || (!perfil && perfilFalhou) || (!!perfil && (!!perfil.senha_temporaria || livro !== undefined)))
  useEffect(() => { if (pronto) fecharAbertura() }, [pronto])

  if (convite && !userId) {
    return (
      <Suspense fallback={<TelaCarregando />}>
        <AceitarConvite token={convite} onEntrou={() => setConvite(null)} onDesistir={() => setConvite(null)} />
      </Suspense>
    )
  }
  if (!sessaoChecada) return <TelaCarregando />
  if (!userId) return <Login />
  if (!perfil && perfilFalhou) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
        <Icone nome="livro" className="w-10 h-10 text-dourado" />
        <h1 className="font-serif text-2xl text-marinho dark:text-bege mt-4">Não consegui abrir seu perfil</h1>
        <p className="legenda mt-2 max-w-xs">Confira a internet e tente de novo. Se continuar, fale com o admin do clube.</p>
        <div className="mt-8 w-full max-w-xs space-y-2">
          <button onClick={() => { setPerfilFalhou(false); setTentativaPerfil((t) => t + 1) }} className="botao-primario">Tentar de novo</button>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="botao-texto mt-6">Sair da conta</button>
      </div>
    )
  }
  if (!perfil) return <TelaCarregando texto="Carregando seu perfil" />
  if (perfil.senha_temporaria) {
    return <CompletarPerfil userId={userId} onConcluido={() => buscarPerfilAtual().then(setPerfil)} />
  }
  if (livro === undefined) return <TelaCarregando texto="Abrindo o livro do ciclo" />

  if (!livro) {
    if (perfil.role === 'admin') {
      return (
        <div className="min-h-screen pb-6">
          <Suspense fallback={<TelaCarregando />}>
            <AdminPainel adminId={perfil.id} livro={null} onLivroMudou={carregarLivroAtivo} />
          </Suspense>
        </div>
      )
    }
    // Entre um ciclo e outro o app não fica vazio: dá para indicar o próximo
    // livro e rever a memória do clube.
    if (entreCiclos !== 'menu') {
      return (
        <div className="min-h-screen pb-6">
          <Suspense fallback={<TelaCarregando />}>
            {entreCiclos === 'indicacoes'
              ? <Indicacoes perfil={perfil} onVoltar={() => setEntreCiclos('menu')} rotuloVoltar="Voltar" />
              : <Memoria onVoltar={() => setEntreCiclos('menu')} rotuloVoltar="Voltar" />}
          </Suspense>
        </div>
      )
    }
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
        <Icone nome="livro" className="w-10 h-10 text-dourado" />
        <h1 className="font-serif text-2xl text-marinho dark:text-bege mt-4">Entre um livro e outro</h1>
        <p className="legenda mt-2 max-w-xs">O próximo livro do ciclo aparece aqui assim que o admin cadastrar.</p>
        <div className="mt-8 w-full max-w-xs space-y-2">
          <button onClick={() => setEntreCiclos('indicacoes')} className="botao-secundario">Indicar o próximo livro</button>
          <button onClick={() => setEntreCiclos('memoria')} className="botao-secundario">Memória do clube</button>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="botao-texto mt-8">Sair da conta</button>
      </div>
    )
  }

  function ir(destino: Destino | Aba, carga: PreCarga | null = null) {
    if (destino === 'aplicar') {
      setNotasInicial({ vista: 'minhas', filtro: 'todas', novaTipo: 'aplicacao' })
      setAba('notas')
      return
    }
    if (destino === 'mural') {
      setNotasInicial({ vista: 'mural', filtro: 'todas' })
      setAba('notas')
      return
    }
    if (destino === 'perguntas-encontro') {
      setNotasInicial({ vista: 'mural', filtro: 'pergunta' })
      setAba('notas')
      return
    }
    if (destino === 'retrospectiva') setAnoRetro(undefined)
    setNotasInicial(null)
    setLivroCompartilhar(null)
    if (destino === 'encontro' || destino === 'indicacoes' || destino === 'metas') setLivroEncontro(null)
    setPreCarga(carga)
    if (ABAS_PRINCIPAIS.includes(destino as Aba)) setPilha([])
    else abrirSobre(destino as Aba)
    setAba(destino as Aba)
  }

  /** Guarda a tela de agora antes de abrir outra por cima. */
  function abrirSobre(destino: Aba) {
    if (destino === aba) return
    setPilha((p) => (p[p.length - 1] === aba ? p : [...p, aba]))
  }

  /** Volta uma tela no caminho; sem caminho guardado, vai para o Início. */
  function voltar() {
    setPilha((p) => {
      const l = [...p]
      setAba(l.pop() ?? 'inicio')
      return l
    })
  }

  function abrir(destino: Aba) {
    abrirSobre(destino)
    setAba(destino)
  }

  const itens: { aba: Aba; rotulo: string; icone: NomeIcone }[] = [
    { aba: 'inicio', rotulo: 'Início', icone: 'casa' },
    { aba: 'foco', rotulo: 'Foco', icone: 'relogio' },
    { aba: 'registrar', rotulo: 'Registrar', icone: 'mais' },
    { aba: 'notas', rotulo: 'Anotações', icone: 'nota' },
    { aba: 'compartilhar', rotulo: 'Compartilhar', icone: 'compartilhar' }
  ]

  const pausa = livro.status === 'concluido' // entre um ciclo e outro
  const contagem = perfil.mostrar_contagem ?? contagemPadrao
  const ROTULO_ABA: Partial<Record<Aba, string>> = { inicio: 'Início', perfil: 'Perfil', admin: 'Painel do admin', livro: 'Livro', panorama: 'Panorama', notas: 'Anotações', foco: 'Foco', compartilhar: 'Compartilhar', registrar: 'Registrar', memoria: 'Memória do clube' }
  const rotuloVoltar = ROTULO_ABA[pilha[pilha.length - 1] as Aba] ?? 'Voltar'
  const indiceAtivo = itens.findIndex((i) => i.aba === aba && i.aba !== 'registrar')

  return (
    <ContagemContext.Provider value={contagem}>
    <div className="min-h-screen">
      <EstadoConexao />
      {versaoNova && !(focoAtivo && aba === 'foco') && (
        <div className="fixed top-3 inset-x-3 z-50 max-w-md mx-auto rounded-2xl bg-marinho text-bege shadow-lg shadow-black/25 px-4 py-3 flex items-center gap-3 animate-subir-suave" role="status">
          <Icone nome="check" className="w-5 h-5 text-dourado shrink-0" />
          <p className="flex-1 text-sm">Há uma versão nova do app.</p>
          <button onClick={() => location.reload()} className="rounded-lg bg-dourado text-marinho px-3 py-1.5 text-sm font-semibold">Atualizar</button>
          <button onClick={() => setVersaoNova(false)} aria-label="Depois" className="p-1 text-bege/70"><Icone nome="x" className="w-4 h-4" /></button>
        </div>
      )}
      {verGuia && <GuiaBoasVindas nome={perfil.nome_exibicao} onFechar={fecharGuia} />}
      {marco && <MarcoLeitura marco={marco.valor} titulo={marco.titulo} onFechar={() => setMarco(null)} />}
      {terminado && (
        <TelaTerminei
          livro={terminado}
          doCiclo={terminado.id === livro.id}
          onFechar={() => setTerminado(null)}
          onImagem={() => {
            const t = terminado
            setTerminado(null)
            ir('compartilhar', { modo: 'leitura', modeloLeitura: 'terminei' })
            if (t.id !== livro.id) setLivroCompartilhar(t)
          }}
          onAplicacao={() => { setTerminado(null); ir('aplicar') }}
          onCaderno={() => { setTerminado(null); setNotasInicial({ vista: 'minhas', filtro: 'todas', abrirCaderno: true }); setAba('notas') }}
        />
      )}
      <Suspense fallback={<TelaCarregando />}>
      <div key={aba} className="animate-tela">
        {aba === 'inicio' && pausa && (
          <EntreCiclos key={versao} perfil={perfil} livro={livro} onIr={ir} onConferir={carregarLivroAtivo}
            onAbrirLivro={(id) => { setLivroDetalhe(id); abrir('livro') }}
            onContinuarPendente={(id) => { setPendenteInicial(id); setAba('registrar') }} />
        )}
        {aba === 'inicio' && !pausa && <Inicio key={versao} perfil={perfil} livro={livro} onIr={ir} onPerfilAtualizado={setPerfil} onContinuarPendente={(id) => { setPendenteInicial(id); setAba('registrar') }} />}
        {aba === 'foco' && <Pomodoro perfil={perfil} livro={livro} onFocoAtivo={setFocoAtivo} />}
        {aba === 'registrar' && (
          <RegistrarLeitura
            perfil={perfil}
            livro={livro}
            pendenteInicial={pendenteInicial}
            onRegistrado={(terminou, livroUsado, marco) => {
              setVersao((v) => v + 1)
              setPendenteInicial(null)
              setPilha([])
              setAba('inicio')
              if (terminou) setTerminado(livroUsado)
              else if (marco) setMarco({ valor: marco, titulo: livroUsado.titulo })
            }}
            onAnotar={() => setAba('notas')}
          />
        )}
        {aba === 'notas' && (
          <Notas key={JSON.stringify(notasInicial)} perfil={perfil} livro={livro} inicial={notasInicial} onCompartilhar={(n) => ir('compartilhar', { modo: 'texto', tipo: n.tipo, texto: n.texto, pagina: n.pagina, autor: n.autor, referencia: n.referencia ?? null })} />
        )}
        {aba === 'compartilhar' && (
          <Compartilhar key={JSON.stringify(preCarga) + (livroCompartilhar?.id ?? '')} perfil={perfil} livro={livroCompartilhar ?? livro} preCarga={preCarga} />
        )}
        {aba === 'encontro' && (
          <Encontro perfil={perfil} livro={livroEncontro ?? livro} onVoltar={voltar} rotuloVoltar={rotuloVoltar} />
        )}
        {aba === 'ano' && <Ano perfil={perfil} onVoltar={voltar} onRetrospectiva={(a) => { setAnoRetro(a); abrir('retrospectiva') }} />}
        {aba === 'retrospectiva' && <Retrospectiva perfil={perfil} anoEscolhido={anoRetro} onFechar={voltar} />}
        {aba === 'memoria' && (
          <Memoria
            onVoltar={voltar}
            rotuloVoltar={rotuloVoltar}
            onAbrirLivro={(id) => { setLivroDetalhe(id); abrir('livro') }}
          />
        )}
        {aba === 'metricas' && <Metricas perfil={perfil} livro={livro} inicial={metricasInicial} onVoltar={voltar} rotuloVoltar={rotuloVoltar} />}
        {aba === 'indicacoes' && <Indicacoes perfil={perfil} onVoltar={voltar} rotuloVoltar={rotuloVoltar} />}
        {aba === 'panorama' && (
          <Panorama
            livro={livro}
            onVoltar={voltar}
            onCompartilhar={() => ir('compartilhar', { modo: 'leitura', modeloLeitura: 'grupo' })}
            onMural={() => { setNotasInicial({ vista: 'mural', filtro: 'todas' }); setAba('notas') }}
            onMetricas={() => { setMetricasInicial('grupo'); abrir('metricas') }}
          />
        )}
        {aba === 'metas' && <Metas perfil={perfil} livro={livro} onVoltar={voltar} rotuloVoltar={rotuloVoltar} />}
        {aba === 'perfil' && (
          <Perfil
            perfil={perfil}
            livro={livro}
            tema={tema}
            onMudarTema={mudarTema}
            onPerfilAtualizado={setPerfil}
            onVoltar={voltar}
            onAbrirAdmin={() => abrir('admin')}
            onAbrirMetas={() => abrir('metas')}
            onAbrirLivro={(id) => { setLivroDetalhe(id); abrir('livro') }}
            onAbrirGuia={() => setVerGuia(true)}
            onAbrirIndicacoes={() => abrir('indicacoes')}
            onAbrirMemoria={() => abrir('memoria')}
            onAbrirAno={() => abrir('ano')}
            onAbrirMetricas={() => { setMetricasInicial('voce'); abrir('metricas') }}
          />
        )}
        {aba === 'livro' && livroDetalhe && (
          <LivroDetalhe
            perfil={perfil}
            livroId={livroDetalhe}
            onVoltar={voltar}
            rotuloVoltar={rotuloVoltar}
            onCompartilhar={(l, n) => {
              setPreCarga({ modo: 'texto', tipo: n.tipo, texto: n.texto, pagina: n.pagina, autor: n.autor })
              setLivroCompartilhar(l.id === livro.id ? null : l)
              setAba('compartilhar')
            }}
            onAbrirEncontro={(l) => { setLivroEncontro(l.id === livro.id ? null : l); abrir('encontro') }}
            onCompartilharRetrospectiva={(l) => {
              setPreCarga({ modo: 'leitura', modeloLeitura: 'retrospectiva' })
              setLivroCompartilhar(l.id === livro.id ? null : l)
              setAba('compartilhar')
            }}
          />
        )}
        {aba === 'admin' && perfil.role === 'admin' && (
          <AdminPainel
            adminId={perfil.id}
            livro={pausa ? null : livro}
            onVoltar={voltar}
            onLivroMudou={() => { carregarLivroAtivo(); setPilha([]); setAba('inicio') }}
            onAbrirEncontro={() => { setLivroEncontro(null); abrir('encontro') }}
            onAbrirIndicacoes={() => abrir('indicacoes')}
          />
        )}
      </div>
      </Suspense>

      {!(focoAtivo && aba === 'foco') && <nav
        className="fixed bottom-0 inset-x-0 z-30 bg-folha dark:bg-noite border-t border-marinho/10 dark:border-bege/10"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Navegação principal"
      >
        <ul className="relative max-w-md mx-auto grid grid-cols-5 items-end px-2 pt-1.5 pb-2">
          {indiceAtivo >= 0 && (
            <span aria-hidden="true" className="indicador-aba absolute top-0 h-[3px] w-7 rounded-b-full bg-dourado"
              style={{ left: `calc(0.5rem + (100% - 1rem) * ${(indiceAtivo + 0.5) / itens.length} - 14px)` }} />
          )}
          {itens.map((item) => {
            const ativo = aba === item.aba
            if (item.aba === 'registrar') {
              return (
                <li key={item.aba} className="flex justify-center">
                  <button
                    onClick={() => setAba('registrar')}
                    aria-label="Registrar leitura"
                    aria-current={ativo ? 'page' : undefined}
                    className={`-mt-6 w-14 h-14 rounded-full flex items-center justify-center shadow-lg shadow-marinho/20 transition-transform active:scale-95
                                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado focus-visible:ring-offset-2 focus-visible:ring-offset-folha
                                ${ativo ? 'bg-dourado text-marinho' : 'bg-marinho text-bege dark:bg-dourado dark:text-noite'}`}
                  >
                    <Icone nome="mais" className="w-6 h-6" traco={2} />
                  </button>
                </li>
              )
            }
            return (
              <li key={item.aba}>
                <button
                  onClick={() => ir(item.aba)}
                  aria-current={ativo ? 'page' : undefined}
                  className={`w-full flex flex-col items-center gap-1 py-1.5 rounded-lg transition-[color,transform] duration-150 active:scale-95
                              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado
                              ${ativo ? 'text-marinho dark:text-dourado' : 'text-texto/65 dark:text-bege/55 hover:text-texto/70 dark:hover:text-bege/70'}`}
                >
                  <Icone nome={item.icone} className="w-[22px] h-[22px]" traco={ativo ? 2 : 1.6} />
                  <span className={`text-[11px] ${ativo ? 'font-semibold' : ''}`}>{item.rotulo}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>}
    </div>
    </ContagemContext.Provider>
  )
}

function TelaCarregando({ texto }: { texto?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4">
      <span className="w-10 h-10 rounded-full border-2 border-dourado/25 border-t-dourado animate-spin" />
      {texto && <p className="legenda">{texto}…</p>}
    </div>
  )
}

function fecharAbertura() {
  const el = document.getElementById('abertura')
  if (!el || el.dataset.saindo) return
  el.dataset.saindo = '1'
  const desde = Number(el.dataset.inicio || 0)
  const espera = Math.max(0, 700 - (performance.now() - desde))
  setTimeout(() => {
    el.style.opacity = '0'
    setTimeout(() => el.remove(), 450)
  }, espera)
}
