-- =====================================================================
-- Gestionale Speleo - BACKUP DEI DATI dentro il database (copia di tutte le tabelle)
--
-- Crea uno schema nuovo "backup_AAAAMMGG_HHMM" con una copia di ogni
-- tabella dell'app (soci, attivita, progetti, materiale, movimenti,
-- pianificazione, periodi, profili, permessi, impostazioni...).
-- Non tocca e non cancella nulla di quello che c'e' gia'.
-- Si puo' lanciare tutte le volte che si vuole: ogni volta crea uno schema
-- con data e ora diverse.
--
-- Esegui TUTTO nel SQL Editor ("Run without RLS" se lo chiede).
-- Alla fine il risultato mostra il nome dello schema e il numero di righe
-- copiate per tabella: devono coincidere con quelle originali.
--
-- ATTENZIONE: e' una copia nello STESSO progetto Supabase. Protegge da
-- errori di modifica/cancellazione, ma non dalla perdita del progetto.
-- Per una copia fuori dal progetto esporta anche i CSV (vedi test book).
-- =====================================================================
create temp table _bk (tabella text, righe_originali bigint, righe_copiate bigint);

do $$
declare
  sch text := 'backup_' || to_char(now() at time zone 'Europe/Rome', 'YYYYMMDD_HH24MI');
  t record;
  n1 bigint;
  n2 bigint;
begin
  execute format('create schema %I', sch);
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('create table %I.%I as select * from public.%I', sch, t.tablename, t.tablename);
    execute format('select count(*) from public.%I', t.tablename) into n1;
    execute format('select count(*) from %I.%I', sch, t.tablename) into n2;
    insert into _bk values (sch || '.' || t.tablename, n1, n2);
  end loop;
  -- le copie non devono essere raggiungibili dall'app
  execute format('revoke all on schema %I from anon, authenticated', sch);
end $$;

select tabella, righe_originali, righe_copiate,
       case when righe_originali = righe_copiate then 'OK' else 'DIVERSO!' end as esito
from _bk order by tabella;
