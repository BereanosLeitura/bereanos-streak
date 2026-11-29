-- 0025: Apresentação da leitura (por livro) e Materiais de leitura
--
-- 1) Cada livro ganha a Apresentação no modelo do clube: Sobre o livro,
--    Sobre o autor (já existia), Sinopse (já existia), Temas abordados,
--    Como vamos ler este livro, um versículo e uma frase de fechamento,
--    e o PDF oficial da Apresentação (opcional).
-- 2) "Documentos do clube" ganha o grupo "Materiais de leitura", para o
--    Caderno de Leitura e o Guia de Campo (gerais, valem para qualquer livro).
-- 3) Cartas de um Diabo a Seu Aprendiz recebe o texto da Apresentação feita
--    pelo clube em outubro de 2026 (no lugar do texto buscado na internet).
--
-- Rode no SQL Editor ANTES de publicar a versão que usa estes campos.

alter table public.livros
  add column if not exists sobre_livro text,
  add column if not exists temas text[],
  add column if not exists como_ler jsonb,
  add column if not exists versiculo text,
  add column if not exists versiculo_ref text,
  add column if not exists fecho text,
  add column if not exists apresentacao_pdf text;

alter table public.documentos_institucionais
  add column if not exists grupo text not null default 'institucional',
  add column if not exists sigla text;

-- o admin também pode acrescentar documentos novos à lista
drop policy if exists "documentos_admin_insere" on public.documentos_institucionais;
create policy "documentos_admin_insere" on public.documentos_institucionais for insert to authenticated
  with check (public.eh_admin(auth.uid()));

insert into public.documentos_institucionais (id, ordem, titulo, tipo, para_convidado, grupo, sigla) values
  ('caderno-leitura', 101, 'Caderno de Leitura',       'Para usar em qualquer livro',  false, 'leitura', 'CL'),
  ('guia-campo',      102, 'Guia de Campo de Leitura', 'Como ler, examinar e anotar',  false, 'leitura', 'GC')
on conflict (id) do nothing;

-- Apresentação de Cartas de um Diabo a Seu Aprendiz (texto do clube, out/2026)
update public.livros set
  sobre_livro = $t$Cartas de um Diabo a Seu Aprendiz (no original, The Screwtape Letters) é uma das obras mais conhecidas de C. S. Lewis. As cartas saíram primeiro em capítulos semanais no The Guardian, um jornal religioso anglicano da época, em 1941, e foram reunidas em livro em 1942, em plena Segunda Guerra Mundial. Lewis dedicou o livro ao amigo J. R. R. Tolkien.

É uma sátira em forma de correspondência: são 31 cartas de um demônio experiente a um sobrinho novato. O leitor só tem acesso a um lado da conversa, o do tentador. Por isso, a leitura pede um trabalho a mais: inverter o ponto de vista. Quando as cartas falam do “Inimigo”, estão falando de Deus. O que o diabo comemora como vitória é, para nós, um alerta.

Na tradução da Thomas Nelson Brasil, os personagens se chamam Maldanado e Vermelindo (Screwtape e Wormwood, no original). Outras traduções usam nomes diferentes, então vale conferir na edição que cada um tiver. Algumas edições trazem ainda “Maldanado propõe um brinde”, texto curto que Lewis escreveu em 1959 retomando o personagem.$t$,
  sobre_autor = $t$Clive Staples Lewis nasceu em Belfast, na Irlanda do Norte, em 1898, e morreu em Oxford, em 1963. Foi professor de literatura inglesa em Oxford e, depois, de literatura medieval e renascentista em Cambridge.

Na juventude, se afastou da fé e se declarou ateu. Voltou ao cristianismo por volta de 1931, depois de anos de leitura e de longas conversas com amigos como Tolkien. Durante a guerra, falou sobre a fé cristã em palestras de rádio na BBC, que deram origem a Cristianismo Puro e Simples. Também escreveu As Crônicas de Nárnia e O Problema do Sofrimento, entre muitas outras obras, e se tornou um dos autores cristãos mais lidos do século XX.$t$,
  sinopse = $t$Maldanado ocupa um posto alto na burocracia do inferno. Seu sobrinho Vermelindo acaba de receber a primeira missão: afastar de Deus um jovem inglês comum, a quem as cartas chamam apenas de “o paciente”. Carta após carta, o tio orienta, corrige e repreende o aprendiz.

Logo no começo, o paciente se converte e passa a frequentar a igreja, o que deixa Maldanado contrariado. A partir daí, os conselhos tratam de coisas muito comuns: a distração na oração, a implicância com as pessoas da congregação, a convivência com a mãe, as novas amizades, o amor e o medo diante da guerra. O desfecho fica para a leitura.

O que torna o livro tão atual é que quase nenhuma das tentações descritas é espetacular. O plano do tentador depende menos de grandes pecados e mais de pequenos desvios, da rotina, da distração e do autoengano.$t$,
  temas = array[
    $t$Oração, distração e a vida devocional real, com seus altos e baixos.$t$,
    $t$Orgulho, inclusive o orgulho espiritual e o de ser “humilde”.$t$,
    $t$A igreja local e as pessoas de verdade que estão nela.$t$,
    $t$Ansiedade com o futuro e a importância do tempo presente.$t$,
    $t$Amizades, amor e as influências que escolhemos.$t$,
    $t$Sofrimento, medo e perseverança em tempo de guerra.$t$
  ],
  como_ler = jsonb_build_array(
    jsonb_build_object('titulo', 'Leia invertendo.', 'texto', $t$Tudo é dito pelo inimigo. Quando Maldanado elogia algo, desconfie; quando ele teme algo, preste atenção.$t$),
    jsonb_build_object('titulo', 'Uma ou duas cartas por vez.', 'texto', $t$As cartas são curtas e densas. Lidas devagar, rendem muito mais.$t$),
    jsonb_build_object('titulo', 'Examine nas Escrituras.', 'texto', $t$Para cada carta, pergunte: o que a Bíblia diz sobre isso? Onde Lewis acerta, e onde vale pensar mais?$t$),
    jsonb_build_object('titulo', 'Olhe para dentro.', 'texto', $t$Anote no Caderno de Leitura as estratégias que você reconheceu na própria vida.$t$),
    jsonb_build_object('titulo', 'Sem curiosidade doentia.', 'texto', $t$No prefácio, Lewis alerta para dois erros opostos sobre os demônios: não acreditar que existem ou dar a eles uma atenção excessiva. O foco do livro é o coração humano.$t$)
  ),
  versiculo = $t$Revesti-vos de toda a armadura de Deus, para poderdes ficar firmes contra as ciladas do diabo.$t$,
  versiculo_ref = 'Efésios 6:11 (ARA)',
  fecho = $t$Que esta leitura nos torne mais atentos e mais humildes.$t$,
  fonte_info = 'Apresentação da leitura, Clube do Livro Bereanos (outubro de 2026)'
where titulo = 'Cartas de um Diabo a Seu Aprendiz';

notify pgrst, 'reload schema';

select titulo, sobre_livro is not null as apresentacao, array_length(temas, 1) as temas, jsonb_array_length(como_ler) as como_ler
from public.livros where titulo = 'Cartas de um Diabo a Seu Aprendiz';
