-- =====================================================================
-- ATTENZIONE: CANCELLA TUTTI I DATI (soci, attivita', progetti, magazzino,
-- pianificazione, tipologie, elenchi dei tipi e delle persone esterne, commenti). Usalo SOLO sul progetto Supabase della demo.
-- Restano: configurazione, permessi e utenti (Authentication).
-- =====================================================================
create or replace function public.demo_azzera() returns void
language plpgsql security definer set search_path = public, pg_temp
as $azz$
declare
  t text;
  -- prima le tabelle che dipendono dalle altre
  elenco text[] := array[
    'dettaglio_trasferimento_attivita','dettaglio_trasferimento_progetti',
    'trasferimento_materiale_attivita','trasferimento_materiale_progetto',
    'commenti_letti','commenti_relazioni','pianificazione_materiale','pianificazione','uscite_di_progetto','progetti','attivita',
    'persone_esterne','tipi_attivita','tipi_progetto',
    'carico_scarico_magazzino','materiale','tipologia_materiale','magazzinieri',
    'soci_periodi_attivita','soci_riservati','soci'];
begin
  foreach t in array elenco loop
    execute format('alter table public.%I disable trigger user', t);   -- sospende i controlli di protezione
  end loop;
  update public.profili_utenti set id_socio = null;
  foreach t in array elenco loop
    execute format('delete from public.%I', t);
  end loop;
  delete from public.backup_dati;
  foreach t in array elenco loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
end
$azz$;

revoke execute on function public.demo_azzera() from public, anon, authenticated;

select public.demo_azzera();
select 'OK: dati azzerati' as esito;
