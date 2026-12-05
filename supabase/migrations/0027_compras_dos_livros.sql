-- 0027: Compra dos livros físicos.
--
-- O admin compra o livro de cada ciclo para todos e a maioria paga depois.
-- Aqui fica quem já pagou, quem ainda não pagou, quem não precisou do livro
-- e quem já recebeu o exemplar. SÓ O ADMIN lê e altera: nenhum membro vê
-- nada desta tabela, nem a própria linha.
--
-- Rode no SQL Editor ANTES de publicar a versão que usa a aba "Livros".

-- 1) valor do livro do ciclo, em centavos (vazio = ainda não informado)
alter table public.livros add column if not exists preco_centavos integer
  check (preco_centavos is null or preco_centavos between 0 and 10000000);

-- 2) uma linha por livro e membro; quem não tem linha conta como "devendo"
create table if not exists public.compras_livro (
  livro_id uuid not null references public.livros(id) on delete cascade,
  membro_id uuid not null references public.perfis(id) on delete cascade,
  situacao text not null default 'devendo' check (situacao in ('devendo', 'pago', 'nao_precisa')),
  valor_centavos integer check (valor_centavos is null or valor_centavos between 0 and 10000000),
  pago_em date,
  forma text check (forma is null or forma in ('pix', 'dinheiro', 'cartao', 'outro')),
  entregue boolean not null default false,
  observacao text check (observacao is null or char_length(observacao) <= 200),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis(id) on delete set null,
  primary key (livro_id, membro_id)
);
create index if not exists compras_membro_idx on public.compras_livro (membro_id);

alter table public.compras_livro enable row level security;

drop policy if exists "compras_admin_le" on public.compras_livro;
create policy "compras_admin_le" on public.compras_livro for select to authenticated
  using (public.eh_admin(auth.uid()));
drop policy if exists "compras_admin_cria" on public.compras_livro;
create policy "compras_admin_cria" on public.compras_livro for insert to authenticated
  with check (public.eh_admin(auth.uid()));
drop policy if exists "compras_admin_altera" on public.compras_livro;
create policy "compras_admin_altera" on public.compras_livro for update to authenticated
  using (public.eh_admin(auth.uid())) with check (public.eh_admin(auth.uid()));
drop policy if exists "compras_admin_apaga" on public.compras_livro;
create policy "compras_admin_apaga" on public.compras_livro for delete to authenticated
  using (public.eh_admin(auth.uid()));

notify pgrst, 'reload schema';
