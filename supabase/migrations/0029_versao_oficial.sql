-- 0029: ajustes depois da liberação da versão oficial para todos os membros.
--
-- Rode no SQL Editor ANTES de publicar a versão que acompanha esta migração.
-- Pode rodar de novo sem estragar nada.

-- 1) O admin não apaga mais, de vez, a anotação de outro membro.
-- Para tirar algo do mural, o app usa a função retirar_do_mural (0019): a
-- anotação sai do mural e o texto continua no caderno de quem escreveu.
-- Cada membro continua podendo apagar as próprias anotações.
drop policy if exists "anotacoes_delete_admin_mural" on public.anotacoes;

-- 2) Conquista sem livro (ex.: "compartilhou_jornada") não se repete.
-- A regra única antiga (membro, conquista, livro) não vale quando o livro é
-- nulo: dois toques rápidos criavam duas linhas.
-- Primeiro tira as repetidas, guardando a mais antiga.
delete from public.membro_conquistas mc
using public.membro_conquistas outra
where mc.livro_id is null
  and outra.livro_id is null
  and mc.membro_id = outra.membro_id
  and mc.conquista_id = outra.conquista_id
  and (outra.conquistado_em, outra.id) < (mc.conquistado_em, mc.id);

create unique index if not exists membro_conquistas_sem_livro_unica
  on public.membro_conquistas (membro_id, conquista_id)
  where livro_id is null;

-- A função dos gatilhos passa a ignorar a repetição, em vez de dar erro
-- (o erro desfaria o registro de leitura que disparou o gatilho).
-- Mesma assinatura da 0004; as permissões retiradas na 0014 continuam valendo.
create or replace function public.conceder_conquista(
  p_membro_id uuid,
  p_chave text,
  p_livro_id uuid default null
)
returns void as $$
declare
  v_conquista_id uuid;
begin
  select id into v_conquista_id from public.conquistas where chave = p_chave;
  if v_conquista_id is null then
    return; -- chave desconhecida: não quebra o fluxo, só não concede nada
  end if;

  if exists (
    select 1 from public.membro_conquistas
    where membro_id = p_membro_id
      and conquista_id = v_conquista_id
      and ((p_livro_id is null and livro_id is null) or livro_id = p_livro_id)
  ) then
    return;
  end if;

  -- "on conflict do nothing" sem alvo cobre as duas regras únicas
  -- (com livro e sem livro), mesmo quando dois envios chegam juntos.
  insert into public.membro_conquistas (membro_id, conquista_id, livro_id)
  values (p_membro_id, v_conquista_id, p_livro_id)
  on conflict do nothing;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function public.conceder_conquista(uuid, text, uuid) from public, anon, authenticated;

-- 3) Indicação nova entra sempre como "aberta".
-- Só o admin marca como sorteada ou lida (policy indicacoes_update_admin).
drop policy if exists "indicacoes_insert" on public.indicacoes;
create policy "indicacoes_insert" on public.indicacoes
  for insert to authenticated
  with check (membro_id = auth.uid() and status = 'aberta');
