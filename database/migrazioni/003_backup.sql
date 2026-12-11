-- =====================================================================
-- Gestionale Speleo - migrazione 003 - Backup dei dati (versione 1.2.0)
--
-- Serve a chi ha GIA' un database creato con una versione precedente.
-- Chi installa da zero con 001_installazione.sql (1.2 o successiva)
-- NON deve eseguirla: e' gia' inclusa.
--
-- Cosa fa:
--  1) crea la tabella backup_dati (solo gli admin la vedono);
--  2) crea la funzione crea_backup(), che salva una copia di tutte le tabelle
--     e conserva le ultime 10 copie.
-- Rieseguirla e' sicuro. Non cancella dati.
-- Esegui nel SQL Editor ("Run without RLS" se lo chiede).
-- =====================================================================

create table if not exists public.backup_dati (
  id bigint generated always as identity primary key,
  creato_il timestamptz not null default now(),
  versione_app text,
  righe integer not null default 0,
  contenuto jsonb not null
);

alter table public.backup_dati enable row level security;

drop policy if exists "backup: solo admin legge" on public.backup_dati;
drop policy if exists "backup: solo admin elimina" on public.backup_dati;
create policy "backup: solo admin legge" on public.backup_dati
  for select to authenticated using ((select private.is_admin()));
create policy "backup: solo admin elimina" on public.backup_dati
  for delete to authenticated using ((select private.is_admin()));
-- Nessuna policy di inserimento o modifica: le copie nascono solo da crea_backup().

create or replace function public.crea_backup(p_versione text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tab text;
  v_json jsonb;
  v_n integer;
  v_obj jsonb := '{}'::jsonb;
  v_righe integer := 0;
  v_id bigint;
begin
  if not (select private.is_admin()) then
    raise exception 'Operazione riservata agli amministratori';
  end if;

  for v_tab in
    select tablename from pg_tables
    where schemaname = 'public' and tablename <> 'backup_dati'
    order by tablename
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb), count(*)::integer from public.%I t', v_tab)
      into v_json, v_n;
    v_obj := v_obj || jsonb_build_object(v_tab, v_json);
    v_righe := v_righe + v_n;
  end loop;

  insert into public.backup_dati (versione_app, righe, contenuto)
  values (p_versione, v_righe, v_obj)
  returning id into v_id;

  -- conserva solo le ultime 10 copie
  delete from public.backup_dati
  where id not in (select id from public.backup_dati order by id desc limit 10);

  return v_id;
end;
$$;

revoke all on function public.crea_backup(text) from public, anon;
grant execute on function public.crea_backup(text) to authenticated;

select count(*) as copie_presenti from public.backup_dati;

-- Accesso dell'API alla tabella (necessario se l'opzione Supabase "Grant API access to new tables automatically" e' disattivata)
grant select, delete on public.backup_dati to authenticated;
