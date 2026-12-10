-- =====================================================================
-- Gestionale Speleo - migrazione 002 - Avvio guidato (versione 1.1.0)
--
-- Serve a chi ha GIA' un database creato con la versione 1.0.
-- Chi installa da zero con 001_installazione.sql (versione 1.1 o successiva)
-- NON deve eseguirla: e' gia' inclusa.
--
-- Cosa fa:
--  1) aggiunge a configurazione_gruppo il segno "avvio guidato concluso";
--  2) crea la funzione con cui un admin collega il proprio account a un socio.
-- Rieseguirla e' sicuro. Non cancella dati.
-- Esegui nel SQL Editor ("Run without RLS" se lo chiede).
-- =====================================================================

alter table public.configurazione_gruppo
  add column if not exists avvio_completato boolean not null default false;

create or replace function public.collega_mio_account(p_id_socio integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Operazione riservata agli amministratori';
  end if;
  if not exists (select 1 from public.soci where id_socio = p_id_socio) then
    raise exception 'Socio inesistente';
  end if;
  begin
    update public.profili_utenti set id_socio = p_id_socio where user_id = (select auth.uid());
  exception when unique_violation then
    raise exception 'Questo socio e'' gia'' collegato a un altro account';
  end;
end;
$$;

revoke all on function public.collega_mio_account(integer) from public, anon;
grant execute on function public.collega_mio_account(integer) to authenticated;

-- Se il gruppo e' gia' configurato e non vuoi vedere l'avvio guidato, togli i "--" e esegui:
-- update public.configurazione_gruppo set avvio_completato = true where id = 1;

select avvio_completato from public.configurazione_gruppo;
