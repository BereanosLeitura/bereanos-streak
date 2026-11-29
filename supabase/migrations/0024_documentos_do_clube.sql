-- 0024: Documentos do clube (Sistema Institucional)
--
-- Os 8 PDFs oficiais ficam num bucket PRIVADO ("institucional"): só quem
-- está logado abre, por link temporário. O admin envia e troca as versões
-- pelo Painel do admin. O convidado (ainda sem login) recebe links
-- temporários dos 4 documentos marcados "para_convidado" pela função
-- admin-membros, só enquanto o convite vale.
--
-- Rode no SQL Editor ANTES de publicar a versão que usa os documentos.

-- 1) bucket privado, só PDF, até 15 MB por arquivo
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('institucional', 'institucional', false, 15728640, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "institucional_leitura" on storage.objects;
create policy "institucional_leitura" on storage.objects for select to authenticated
  using (bucket_id = 'institucional');
drop policy if exists "institucional_envio_admin" on storage.objects;
create policy "institucional_envio_admin" on storage.objects for insert to authenticated
  with check (bucket_id = 'institucional' and public.eh_admin(auth.uid()));
drop policy if exists "institucional_troca_admin" on storage.objects;
create policy "institucional_troca_admin" on storage.objects for update to authenticated
  using (bucket_id = 'institucional' and public.eh_admin(auth.uid()));
drop policy if exists "institucional_apaga_admin" on storage.objects;
create policy "institucional_apaga_admin" on storage.objects for delete to authenticated
  using (bucket_id = 'institucional' and public.eh_admin(auth.uid()));

-- 2) lista dos documentos (título, ordem, arquivo atual)
create table if not exists public.documentos_institucionais (
  id text primary key,
  ordem int not null,
  titulo text not null,
  tipo text not null,
  para_convidado boolean not null default false,
  arquivo text,
  paginas int,
  atualizado_em timestamptz,
  atualizado_por uuid references auth.users(id) on delete set null
);
alter table public.documentos_institucionais enable row level security;

drop policy if exists "documentos_leitura" on public.documentos_institucionais;
create policy "documentos_leitura" on public.documentos_institucionais for select to authenticated using (true);
drop policy if exists "documentos_admin" on public.documentos_institucionais;
create policy "documentos_admin" on public.documentos_institucionais for update to authenticated
  using (public.eh_admin(auth.uid())) with check (public.eh_admin(auth.uid()));

insert into public.documentos_institucionais (id, ordem, titulo, tipo, para_convidado) values
  ('01-estatuto',       1, 'Estatuto de Fundação e Princípios',              'Documento fundamental', true),
  ('02-admissao',       2, 'Regulamento de Admissão de Novos Membros',       'Regulamento',           false),
  ('03-conduta',        3, 'Código de Conduta e Convivência',                'Código de convivência', true),
  ('04-leitura',        4, 'Regulamento de Leitura e Participação',          'Regulamento',           true),
  ('05-encontros',      5, 'Guia de Encontros do Bereanos',                  'Guia prático',          true),
  ('06-sociedade',      6, 'Identidade e Princípios da Sociedade Literária Bereanos', 'Documento de visão', false),
  ('07-adesao',         7, 'Termo de Adesão do Membro',                      'Documento de adesão',   false),
  ('08-declaracao',     8, 'Declaração de Fundação',                         'Documento histórico',   false)
on conflict (id) do nothing;

notify pgrst, 'reload schema';

select id, titulo, para_convidado from public.documentos_institucionais order by ordem;
