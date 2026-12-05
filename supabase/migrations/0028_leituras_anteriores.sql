-- 0028: Livros que um membro já leu antes de entrar no app.
--
-- O admin marca, no Painel (aba Membros), os livros de ciclos já encerrados
-- que a pessoa leu. Fica igual ao que o script supabase/scripts/leituras-passadas.sql
-- fez para Felipe e Madson:
--   1. o progresso entra em quatro registros espalhados pelo período do ciclo
--      (o último no fim), somando exatamente as páginas do livro;
--   2. a pessoa fica marcada como quem terminou a leitura.
-- Assim as páginas aparecem no mês certo, no ano, na Memória e nas Métricas.
--
-- Se a pessoa já tem leitura registrada naquele livro (leu pelo app), não
-- entram páginas novas: só a marcação de "terminou", para não contar em dobro.
-- Desmarcar apaga só o que esta função lançou e a marcação.
--
-- Só o admin usa (a regra de cada membro lançar só a própria leitura continua).
-- Rode no SQL Editor ANTES de publicar a versão que usa essa opção.

create or replace function public.marcar_leitura_anterior(p_livro uuid, p_membro uuid, p_leu boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  l record;
  ini date;
  fim date;
  k int;
  dia date;
  pag int;
begin
  if not public.eh_admin(auth.uid()) then
    raise exception 'Somente o admin pode marcar leituras de outros membros';
  end if;

  select id, paginas_totais, ciclo_inicio, ciclo_fim, status, created_at into l from public.livros where id = p_livro;
  if not found then raise exception 'Livro não encontrado'; end if;
  if l.status <> 'concluido' then raise exception 'Só livros de ciclos já encerrados'; end if;
  if not exists (select 1 from public.perfis where id = p_membro) then raise exception 'Membro não encontrado'; end if;

  -- período do ciclo; sem datas cadastradas, as quatro semanas antes do cadastro
  fim := coalesce(l.ciclo_fim, l.created_at::date);
  ini := coalesce(l.ciclo_inicio, fim - 27);

  if not p_leu then
    delete from public.registros_leitura r
      where r.livro_id = p_livro and r.membro_id = p_membro
        and r.id in (
          select md5(p_livro::text || p_membro::text || (ini + (round((fim - ini)::numeric * s / 4))::int)::date::text)::uuid
          from generate_series(1, 4) s
        );
    delete from public.leituras_status where livro_id = p_livro and membro_id = p_membro and status = 'terminou';
    return 'desmarcado';
  end if;

  -- leu pelo app (ou já foi lançado): não lança páginas de novo
  if not exists (select 1 from public.registros_leitura where livro_id = p_livro and membro_id = p_membro) then
    for k in 1..4 loop
      dia := ini + (round((fim - ini)::numeric * k / 4))::int;
      pag := (floor(l.paginas_totais::numeric * k / 4) - floor(l.paginas_totais::numeric * (k - 1) / 4))::int;
      if pag > 0 then
        insert into public.registros_leitura (id, membro_id, livro_id, origem, paginas_lidas, minutos_lidos, registrado_em)
        values (md5(p_livro::text || p_membro::text || dia::text)::uuid, p_membro, p_livro, 'manual', pag, null,
                (dia + time '20:00') at time zone 'America/Fortaleza')
        on conflict (id) do nothing;
      end if;
    end loop;
  end if;

  insert into public.leituras_status (livro_id, membro_id, status, marcado_por)
  values (p_livro, p_membro, 'terminou', auth.uid())
  on conflict (livro_id, membro_id) do update set status = 'terminou', marcado_por = auth.uid(), atualizado_em = now();
  return 'marcado';
end;
$$;

revoke all on function public.marcar_leitura_anterior(uuid, uuid, boolean) from public, anon;
grant execute on function public.marcar_leitura_anterior(uuid, uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
