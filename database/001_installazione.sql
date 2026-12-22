-- =====================================================================
-- Gestionale Speleo (Gic) - 001 - Installazione del database
--
-- Da eseguire UNA SOLA VOLTA in un progetto Supabase NUOVO e VUOTO:
-- SQL Editor > New query > incolla tutto > Run (se compare l'avviso
-- sulla RLS scegli "Run without RLS").
-- Crea tabelle, funzioni, trigger, viste, regole di sicurezza (RLS),
-- l'area file per il logo e le impostazioni iniziali. Non contiene dati.
-- Licenza: GNU AGPL-3.0 (vedi LICENSE).
-- =====================================================================

--
-- Struttura del database
--

set check_function_bodies = false;

--
-- Name: private; Type: SCHEMA; Schema: -; Owner: -
--

create schema if not exists private;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

--
-- Name: aggiorna_nomi_partecipanti(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.aggiorna_nomi_partecipanti() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  update public.attivita           set id_partecipanti = id_partecipanti where new.id_socio = any(id_partecipanti);
  update public.uscite_di_progetto set id_partecipanti = id_partecipanti where new.id_socio = any(id_partecipanti);
  update public.progetti           set id_partecipanti = id_partecipanti where new.id_socio = any(id_partecipanti);
  update public.pianificazione     set id_partecipanti = id_partecipanti where new.id_socio = any(id_partecipanti);
  return new;
end;
$$;

--
-- Name: articolo_protetto(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.articolo_protetto() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  n integer;
begin
  select (select count(*) from public.carico_scarico_magazzino where codice_articolo = old.codice_articolo)
       + (select count(*) from public.dettaglio_trasferimento_attivita where codice_articolo = old.codice_articolo)
       + (select count(*) from public.dettaglio_trasferimento_progetti where codice_articolo = old.codice_articolo)
    into n;
  if n > 0 then
    raise exception 'Impossibile eliminare l''articolo %: ha % movimenti registrati (carico/scarico, attività o progetti)', old.codice_articolo, n;
  end if;
  return old;
end;
$$;

--
-- Name: associazione_prima_periodi(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.associazione_prima_periodi() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare m int;
begin
  if new.anno_di_associazione is null then return new; end if;
  select min(anno_inizio) into m from public.soci_periodi_attivita where id_socio = new.id_socio;
  if m is not null and m < new.anno_di_associazione then
    raise exception 'L''anno di associazione (%) è posteriore al primo anno di attività (%): correggi prima i periodi di attività', new.anno_di_associazione, m;
  end if;
  return new;
end $$;

--
-- Name: controlla_in_giro_attivita(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.controlla_in_giro_attivita(p_attivita text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare r record;
begin
  if p_attivita is null or not exists (select 1 from public.attivita where id_attivita = p_attivita) then
    return;
  end if;
  select d.codice_articolo, sum(d.numero_per_in_giro) as totale into r
  from public.dettaglio_trasferimento_attivita d
  join public.trasferimento_materiale_attivita t
    on t.id_trasferimento_materiale_attivita = d.id_trasferimento_materiale_attivita
  where t.id_attivita = p_attivita
  group by d.codice_articolo
  having sum(d.numero_per_in_giro) < 0
  limit 1;
  if found then
    raise exception 'Operazione non consentita: in questa attivita'' il materiale riconsegnato supererebbe quello consegnato (articolo %, saldo %)',
      r.codice_articolo, r.totale;
  end if;
end;
$$;

--
-- Name: controlla_in_giro_progetto(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.controlla_in_giro_progetto(p_progetto text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  r record;
begin
  -- se il progetto non esiste (piu'), non c'e' nulla da controllare
  if p_progetto is null
     or not exists (select 1 from public.progetti where id_progetto = p_progetto) then
    return;
  end if;

  select d.codice_articolo, sum(d.numero_per_in_giro) as totale
    into r
  from public.dettaglio_trasferimento_progetti d
  join public.trasferimento_materiale_progetto t
    on t.id_trasferimento_materiale_progetto = d.id_trasferimento_materiale_progetto
  where t.id_progetto = p_progetto
  group by d.codice_articolo
  having sum(d.numero_per_in_giro) < 0
  limit 1;

  if found then
    raise exception
      'Operazione non consentita: in questo progetto il materiale riconsegnato supererebbe quello consegnato (articolo %, saldo %)',
      r.codice_articolo, r.totale;
  end if;
end;
$$;

--
-- Name: disattiva_magazziniere_se_socio_non_attivo(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.disattiva_magazziniere_se_socio_non_attivo() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.attivo = false and old.attivo is distinct from false then
    update public.magazzinieri
    set attivo = false
    where id_socio = new.id_socio and attivo;
  end if;
  return new;
end;
$$;

--
-- Name: forza_compilatore(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.forza_compilatore() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_uid uuid := auth.uid();
  v_socio integer;
begin
  if v_uid is null then
    return new;                       -- SQL Editor / servizio: nessun vincolo
  end if;

  -- eccezione interna (solo dentro la trasformazione di un'attività, valida per la sola transazione)
  if current_setting('gic.consenti_compilatore', true) = 'si' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select id_socio into v_socio from public.profili_utenti where user_id = v_uid;
    new.id_socio := v_socio;
  else
    new.id_socio := old.id_socio;
  end if;
  return new;
end;
$$;

--
-- Name: ha_permesso(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.ha_permesso(p_chiave text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select case
    when (select private.is_admin()) then true
    else coalesce((
      select case c.livello
               when 'tutti' then true
               when 'admin_magazzinieri' then (select private.is_magazziniere())
               else false
             end
      from public.configurazione_permessi c
      where c.chiave = p_chiave
    ), false)
  end;
$$;

--
-- Name: is_admin(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from public.profili_utenti
    where user_id = (select auth.uid()) and ruolo = 'admin'
  );
$$;

--
-- Name: is_magazziniere(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.is_magazziniere() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from public.profili_utenti p
    join public.magazzinieri m on m.id_socio = p.id_socio
    where p.user_id = (select auth.uid()) and m.attivo
  );
$$;

--
-- Name: magazziniere_richiede_socio_attivo(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.magazziniere_richiede_socio_attivo() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.attivo
     and not exists (
       select 1 from public.soci s
       where s.id_socio = new.id_socio and s.attivo
     )
  then
    raise exception 'Il socio non è attivo: riattivalo prima nella pagina Soci';
  end if;
  return new;
end;
$$;

--
-- Name: periodo_dopo_associazione(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.periodo_dopo_associazione() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare a int;
begin
  select anno_di_associazione into a from public.soci where id_socio = new.id_socio;
  if a is not null and new.anno_inizio < a then
    raise exception 'Il primo anno di attività (%) non può precedere l''anno di associazione (%)', new.anno_inizio, a;
  end if;
  return new;
end $$;

--
-- Name: pianificazione_prima_del_salvataggio(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pianificazione_prima_del_salvataggio() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.data_inizio is null and new.stato = 'programmata' then
    new.stato := 'da_pianificare';
  elsif new.data_inizio is not null and new.stato = 'da_pianificare' then
    new.stato := 'programmata';
  end if;
  new.modificata_il := now();
  if tg_op = 'UPDATE' then
    new.creata_il := old.creata_il;
  end if;
  return new;
end;
$$;

--
-- Name: soci_senza_anno_non_attivo(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.soci_senza_anno_non_attivo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.anno_di_associazione is null then
    new.attivo := false;
  end if;
  return new;
end;
$$;

--
-- Name: socio_non_eliminabile_se_partecipante(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.socio_non_eliminabile_se_partecipante() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare dove text;
begin
  select concat_ws(', ',
    case when exists (select 1 from public.attivita where old.id_socio = any(id_partecipanti)) then 'attività' end,
    case when exists (select 1 from public.uscite_di_progetto where old.id_socio = any(id_partecipanti)) then 'uscite di progetto' end,
    case when exists (select 1 from public.progetti where old.id_socio = any(id_partecipanti)) then 'progetti' end,
    case when exists (select 1 from public.pianificazione where old.id_socio = any(id_partecipanti)) then 'pianificazione' end)
  into dove;
  if dove <> '' then
    raise exception 'Il socio % compare come partecipante in: %. Segnalo come non attivo invece di eliminarlo', old.label_socio, dove;
  end if;
  return old;
end;
$$;

--
-- Name: sync_partecipanti(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_partecipanti() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  da_etichette boolean := false;
  mancante text;
begin
  if tg_op = 'INSERT' then
    da_etichette := coalesce(cardinality(new.id_partecipanti), 0) = 0
                    and coalesce(cardinality(new.soci_partecipanti), 0) > 0;
  else
    if new.id_partecipanti is distinct from old.id_partecipanti then
      da_etichette := false;
    elsif new.soci_partecipanti is distinct from old.soci_partecipanti then
      da_etichette := true;
    end if;
  end if;

  if da_etichette then
    -- i nomi che non sono soci diventano ospiti (senza doppioni, ordine mantenuto)
    select coalesce(array_agg(n order by ord), '{}') into new.ospiti_partecipanti
    from (
      select btrim(e) as n, min(o) as ord
      from unnest(new.soci_partecipanti) with ordinality as t(e, o)
      where btrim(e) <> ''
        and not exists (select 1 from public.soci s where lower(btrim(s.label_socio)) = lower(btrim(e)))
      group by btrim(e)
    ) g;

    select coalesce(array_agg(id order by ord), '{}') into new.id_partecipanti
    from (
      select s.id_socio as id, min(t.ord) as ord
      from unnest(new.soci_partecipanti) with ordinality as t(e, ord)
      join public.soci s on lower(btrim(s.label_socio)) = lower(btrim(t.e))
      group by s.id_socio
    ) x;
  else
    select coalesce(array_agg(id order by ord), '{}') into new.id_partecipanti
    from (
      select t.id, min(t.ord) as ord
      from unnest(new.id_partecipanti) with ordinality as t(id, ord)
      group by t.id
    ) d;
    select i::text into mancante
    from unnest(new.id_partecipanti) as i
    where not exists (select 1 from public.soci s where s.id_socio = i) limit 1;
    if mancante is not null then
      raise exception 'Socio con id % inesistente', mancante;
    end if;
    select coalesce(array_agg(n order by ord), '{}') into new.ospiti_partecipanti
    from (
      select btrim(e) as n, min(o) as ord
      from unnest(coalesce(new.ospiti_partecipanti, '{}')) with ordinality as t(e, o)
      where btrim(e) <> '' group by btrim(e)
    ) g;
  end if;

  select coalesce(array_agg(l order by k, ord), '{}') into new.soci_partecipanti
  from (
    select s.label_socio as l, 0 as k, o.ord
    from unnest(new.id_partecipanti) with ordinality as o(id, ord)
    join public.soci s on s.id_socio = o.id
    union all
    select g, 1, o from unnest(new.ospiti_partecipanti) with ordinality as t(g, o)
  ) z;

  return new;
end;
$$;

--
-- Name: sync_periodi_attivita(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_periodi_attivita() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_anno int := extract(year from current_date)::int;
  v_id   bigint;
begin
  if tg_op = 'INSERT' then
    if new.attivo and new.anno_di_associazione is not null then
      insert into public.soci_periodi_attivita (id_socio, anno_inizio)
      values (new.id_socio, greatest(new.anno_di_associazione, 1950));
    end if;
    return new;
  end if;

  if new.attivo is not distinct from old.attivo then
    return new;
  end if;

  if new.attivo then
    select id_periodo into v_id
    from public.soci_periodi_attivita
    where id_socio = new.id_socio and anno_fine = v_anno
    order by anno_inizio desc limit 1;
    if v_id is not null then
      update public.soci_periodi_attivita set anno_fine = null where id_periodo = v_id;
    else
      insert into public.soci_periodi_attivita (id_socio, anno_inizio) values (new.id_socio, v_anno);
    end if;
  else
    update public.soci_periodi_attivita
       set anno_fine = greatest(anno_inizio, v_anno)
     where id_socio = new.id_socio and anno_fine is null;
  end if;
  return new;
end;
$$;

--
-- Name: tipo_articolo_protetto(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.tipo_articolo_protetto() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  n integer;
begin
  select count(*) into n from public.materiale
   where codice_tipologia = old.codice_tipologia;

  if tg_op = 'DELETE' then
    if n > 0 then
      raise exception 'Impossibile eliminare il tipo "%": esistono % articoli di questo tipo', old.tipologia, n;
    end if;
    return old;
  end if;

  -- UPDATE: il codice e' parte dei codici articolo, non si cambia se in uso
  if new.codice_tipologia is distinct from old.codice_tipologia and n > 0 then
    raise exception 'Il codice del tipo "%" non si può cambiare: esistono % articoli di questo tipo (puoi cambiare il nome)', old.tipologia, n;
  end if;
  return new;
end;
$$;

--
-- Name: trg_in_giro_dettaglio_attivita(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_in_giro_dettaglio_attivita() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare a text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select t.id_attivita into a from public.trasferimento_materiale_attivita t
     where t.id_trasferimento_materiale_attivita = old.id_trasferimento_materiale_attivita;
    perform private.controlla_in_giro_attivita(a);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select t.id_attivita into a from public.trasferimento_materiale_attivita t
     where t.id_trasferimento_materiale_attivita = new.id_trasferimento_materiale_attivita;
    perform private.controlla_in_giro_attivita(a);
  end if;
  return null;
end;
$$;

--
-- Name: trg_in_giro_dettaglio_progetti(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_in_giro_dettaglio_progetti() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  p text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select t.id_progetto into p
    from public.trasferimento_materiale_progetto t
    where t.id_trasferimento_materiale_progetto = old.id_trasferimento_materiale_progetto;
    perform private.controlla_in_giro_progetto(p);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    select t.id_progetto into p
    from public.trasferimento_materiale_progetto t
    where t.id_trasferimento_materiale_progetto = new.id_trasferimento_materiale_progetto;
    perform private.controlla_in_giro_progetto(p);
  end if;
  return null;
end;
$$;

--
-- Name: trg_in_giro_trasferimento(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_in_giro_trasferimento() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.controlla_in_giro_progetto(old.id_progetto);
  end if;
  if tg_op = 'UPDATE' then
    perform private.controlla_in_giro_progetto(new.id_progetto);
  end if;
  return null;
end;
$$;

--
-- Name: trg_in_giro_trasferimento_attivita(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.trg_in_giro_trasferimento_attivita() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.controlla_in_giro_attivita(old.id_attivita);
  end if;
  if tg_op = 'UPDATE' then
    perform private.controlla_in_giro_attivita(new.id_attivita);
  end if;
  return null;
end;
$$;

--
-- Name: contatti_socio(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.contatti_socio(p_id_socio integer) RETURNS TABLE(email text, numero_telefono text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select r.email, r.numero_telefono
  from public.soci_riservati r
  where r.id_socio = p_id_socio
    and (
      (select private.is_admin())
      or exists (select 1 from public.profili_utenti p
                 where p.user_id = (select auth.uid()) and p.id_socio = p_id_socio)
      or (select c.contatti_soci_utenti from public.configurazione_gruppo c where c.id = 1)
    );
$$;

--
-- Name: permessi_correnti(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.permessi_correnti() RETURNS TABLE(chiave text, consentito boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select c.chiave, private.ha_permesso(c.chiave)
  from public.configurazione_permessi c;
$$;

--
-- Name: trasforma_attivita(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trasforma_attivita(p_id_attivita text, p_progetto text DEFAULT NULL::text, p_titolo text DEFAULT NULL::text, p_tipo text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  a        public.attivita%rowtype;
  v_prog   text;
  v_part   text[];
  v_p      text;
  v_trasf  text;
  t        record;
begin
  select * into a from public.attivita where id_attivita = p_id_attivita for update;
  if not found then
    raise exception 'Attività non trovata (forse già trasformata o eliminata).';
  end if;

  perform set_config('gic.consenti_compilatore', 'si', true);

  if p_progetto is null then
    if coalesce(btrim(p_titolo), '') = '' then
      raise exception 'Il titolo del nuovo progetto è obbligatorio.';
    end if;
    v_prog := gen_random_uuid()::text;
    insert into public.progetti
      (id_progetto, data_compilazione, tipo_progetto, topos_progetto, descrizione_progetto,
       id_socio, organizzatore, soci_partecipanti, data_inizio_progetto, data_fine_progetto, chiuso, note)
    values
      (v_prog, current_date, nullif(btrim(coalesce(p_tipo, '')), ''), a.topos_attivita, btrim(p_titolo),
       a.id_socio, a.organizzatore, coalesce(a.soci_partecipanti, '{}'), a.data_attivita, null, false, null);
  else
    select pr.id_progetto, pr.soci_partecipanti into v_prog, v_part
      from public.progetti pr where pr.id_progetto = p_progetto for update;
    if not found then
      raise exception 'Progetto non trovato.';
    end if;
    v_part := coalesce(v_part, '{}');
    foreach v_p in array coalesce(a.soci_partecipanti, '{}') loop
      if btrim(v_p) <> '' and not exists (
           select 1 from unnest(v_part) q where lower(btrim(q)) = lower(btrim(v_p))) then
        v_part := v_part || v_p;
      end if;
    end loop;
    update public.progetti set soci_partecipanti = v_part where id_progetto = v_prog;
  end if;

  insert into public.uscite_di_progetto
  select (jsonb_populate_record(null::public.uscite_di_progetto,
           to_jsonb(a) || jsonb_build_object(
             'id_uscita',          gen_random_uuid()::text,
             'progetto_padre',     v_prog,
             'data_uscita',        a.data_attivita,
             'tipo_uscita',        a.tipo_attivita,
             'topos_uscita',       a.topos_attivita,
             'descrizione_uscita', a.descrizione_attivita))).*;

  -- ogni trasferimento dell'attività diventa un trasferimento del progetto (stesso socio e magazziniere)
  for t in select * from public.trasferimento_materiale_attivita where id_attivita = p_id_attivita loop
    v_trasf := gen_random_uuid()::text;
    insert into public.trasferimento_materiale_progetto
      (id_trasferimento_materiale_progetto, id_progetto, id_magazziniere, id_socio)
    values (v_trasf, v_prog, t.id_magazziniere, t.id_socio);

    insert into public.dettaglio_trasferimento_progetti
      (id_trasferimento_materiale_progetto, data_trasferimento_materiale, ingresso_uscita,
       codice_articolo, pezzi_consegnati, pezzi_restituiti)
    select v_trasf, d.data_trasferimento_materiale, d.ingresso_uscita,
           d.codice_articolo, d.pezzi_consegnati, d.pezzi_restituiti
      from public.dettaglio_trasferimento_attivita d
     where d.id_trasferimento_materiale_attivita = t.id_trasferimento_materiale_attivita;
  end loop;

  delete from public.attivita where id_attivita = p_id_attivita;

  return v_prog;
end;
$$;

--
-- Name: attivita; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attivita (
    id_attivita text DEFAULT (gen_random_uuid())::text NOT NULL,
    data_compilazione date DEFAULT CURRENT_DATE,
    data_attivita date DEFAULT CURRENT_DATE,
    tipo_attivita text,
    topos_attivita text,
    descrizione_attivita text,
    id_socio integer,
    organizzatore text,
    soci_partecipanti text[] DEFAULT '{}'::text[],
    note text,
    link_allegati text,
    id_partecipanti integer[] DEFAULT '{}'::integer[] NOT NULL,
    ospiti_partecipanti text[] DEFAULT '{}'::text[] NOT NULL
);

--
-- Name: progetti; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.progetti (
    id_progetto text DEFAULT (gen_random_uuid())::text NOT NULL,
    data_compilazione date DEFAULT CURRENT_DATE,
    tipo_progetto text,
    topos_progetto text,
    descrizione_progetto text,
    id_socio integer,
    organizzatore text,
    soci_partecipanti text[] DEFAULT '{}'::text[],
    data_inizio_progetto date DEFAULT CURRENT_DATE,
    data_fine_progetto date,
    chiuso boolean DEFAULT false NOT NULL,
    note text,
    anno_progetto integer GENERATED ALWAYS AS ((EXTRACT(year FROM data_inizio_progetto))::integer) STORED,
    id_partecipanti integer[] DEFAULT '{}'::integer[] NOT NULL,
    ospiti_partecipanti text[] DEFAULT '{}'::text[] NOT NULL
);

--
-- Name: soci; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.soci (
    id_socio integer GENERATED BY DEFAULT AS IDENTITY NOT NULL,
    nome text,
    cognome text,
    anno_di_associazione integer,
    attivo boolean DEFAULT true NOT NULL,
    label_socio text GENERATED ALWAYS AS (((COALESCE(cognome, ''::text) || ', '::text) || COALESCE(nome, ''::text))) STORED,
    CONSTRAINT soci_anno_di_associazione_check CHECK ((anno_di_associazione >= 1950))
);

--
-- Name: progetti_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.progetti_v WITH (security_invoker='true') AS
 SELECT base.id_progetto,
    base.data_compilazione,
    base.tipo_progetto,
    base.topos_progetto,
    base.descrizione_progetto,
    base.id_socio,
    base.organizzatore,
    base.soci_partecipanti,
    base.data_inizio_progetto,
    base.data_fine_progetto,
    base.chiuso,
    base.note,
    base.anno_progetto,
    base.label_progetto,
    s.label_socio
   FROM (( SELECT p.id_progetto,
            p.data_compilazione,
            p.tipo_progetto,
            p.topos_progetto,
            p.descrizione_progetto,
            p.id_socio,
            p.organizzatore,
            p.soci_partecipanti,
            p.data_inizio_progetto,
            p.data_fine_progetto,
            p.chiuso,
            p.note,
            p.anno_progetto,
            concat_ws(' '::text, to_char((p.data_inizio_progetto)::timestamp with time zone, 'YYYY/MM/DD'::text), p.tipo_progetto, NULLIF(p.topos_progetto, ''::text)) AS label_progetto
           FROM public.progetti p) base
     LEFT JOIN public.soci s ON ((s.id_socio = base.id_socio)));

--
-- Name: uscite_di_progetto; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.uscite_di_progetto (
    id_uscita text DEFAULT (gen_random_uuid())::text NOT NULL,
    data_compilazione date DEFAULT CURRENT_DATE,
    progetto_padre text,
    data_uscita date DEFAULT CURRENT_DATE,
    tipo_uscita text,
    topos_uscita text,
    descrizione_uscita text,
    id_socio integer,
    organizzatore text,
    soci_partecipanti text[] DEFAULT '{}'::text[],
    note text,
    link_allegati text,
    id_partecipanti integer[] DEFAULT '{}'::integer[] NOT NULL,
    ospiti_partecipanti text[] DEFAULT '{}'::text[] NOT NULL
);

--
-- Name: attivita_unificate; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.attivita_unificate WITH (security_invoker='true') AS
 SELECT 'Attività'::text AS origine,
    a.id_attivita AS id,
    a.data_attivita AS data,
    (EXTRACT(year FROM a.data_attivita))::integer AS anno,
    a.tipo_attivita AS tipo,
    a.topos_attivita AS luogo,
    a.descrizione_attivita AS descrizione,
    NULL::text AS id_progetto,
    NULL::text AS progetto,
    a.id_socio,
    a.organizzatore,
    a.soci_partecipanti,
    a.note
   FROM public.attivita a
UNION ALL
 SELECT 'Uscita di progetto'::text AS origine,
    u.id_uscita AS id,
    u.data_uscita AS data,
    (EXTRACT(year FROM u.data_uscita))::integer AS anno,
    u.tipo_uscita AS tipo,
    u.topos_uscita AS luogo,
    u.descrizione_uscita AS descrizione,
    u.progetto_padre AS id_progetto,
    p.label_progetto AS progetto,
    u.id_socio,
    u.organizzatore,
    u.soci_partecipanti,
    u.note
   FROM (public.uscite_di_progetto u
     LEFT JOIN public.progetti_v p ON ((p.id_progetto = u.progetto_padre)));

--
-- Name: attivita_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.attivita_v WITH (security_invoker='true') AS
 SELECT base.id_attivita,
    base.data_compilazione,
    base.data_attivita,
    base.tipo_attivita,
    base.topos_attivita,
    base.descrizione_attivita,
    base.id_socio,
    base.organizzatore,
    base.soci_partecipanti,
    base.note,
    base.label_attivita,
    base.label_socio,
    a.link_allegati
   FROM (( SELECT b.id_attivita,
            b.data_compilazione,
            b.data_attivita,
            b.tipo_attivita,
            b.topos_attivita,
            b.descrizione_attivita,
            b.id_socio,
            b.organizzatore,
            b.soci_partecipanti,
            b.note,
            b.label_attivita,
            s.label_socio
           FROM (( SELECT a_1.id_attivita,
                    a_1.data_compilazione,
                    a_1.data_attivita,
                    a_1.tipo_attivita,
                    a_1.topos_attivita,
                    a_1.descrizione_attivita,
                    a_1.id_socio,
                    a_1.organizzatore,
                    a_1.soci_partecipanti,
                    a_1.note,
                    concat_ws(' '::text, to_char((a_1.data_attivita)::timestamp with time zone, 'YYYY/MM/DD'::text), a_1.tipo_attivita, NULLIF(a_1.topos_attivita, ''::text)) AS label_attivita
                   FROM public.attivita a_1) b
             LEFT JOIN public.soci s ON ((s.id_socio = b.id_socio)))) base
     LEFT JOIN public.attivita a ON ((a.id_attivita = base.id_attivita)));

--
-- Name: carico_scarico_magazzino; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carico_scarico_magazzino (
    id_carico_scarico_materiale text DEFAULT (gen_random_uuid())::text NOT NULL,
    carico_scarico text,
    codice_articolo text,
    pezzi_nuovi integer DEFAULT 0,
    pezzi_rottamati integer DEFAULT 0,
    data_carico date,
    data_scarico date,
    numero_per_giacenza integer GENERATED ALWAYS AS (
CASE
    WHEN (carico_scarico = 'Carico'::text) THEN COALESCE(pezzi_nuovi, 0)
    ELSE (0 - COALESCE(pezzi_rottamati, 0))
END) STORED,
    CONSTRAINT carico_scarico_magazzino_carico_scarico_check CHECK ((carico_scarico = ANY (ARRAY['Carico'::text, 'Scarico'::text])))
);

--
-- Name: configurazione_gruppo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.configurazione_gruppo (
    id integer DEFAULT 1 NOT NULL,
    nome_app text DEFAULT 'Gestionale'::text NOT NULL,
    sottotitolo text DEFAULT 'Gruppo speleologico'::text NOT NULL,
    nome_gruppo text DEFAULT ''::text NOT NULL,
    colore_giallo_logo text DEFAULT '#F5C400'::text NOT NULL,
    colore_giallo_sfondo text DEFAULT '#FFF1A8'::text NOT NULL,
    colore_blu_logo text DEFAULT '#1F3A5F'::text NOT NULL,
    colore_blu_sfondo text DEFAULT '#BBD6F2'::text NOT NULL,
    logo_file text,
    logo_versione integer DEFAULT 0 NOT NULL,
    pagina_soci_utenti boolean DEFAULT true NOT NULL,
    contatti_soci_utenti boolean DEFAULT false NOT NULL,
    logo_stampa_file text,
    logo_stampa_versione integer DEFAULT 0 NOT NULL,
    CONSTRAINT configurazione_gruppo_colore_blu_logo_check CHECK ((colore_blu_logo ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT configurazione_gruppo_colore_blu_sfondo_check CHECK ((colore_blu_sfondo ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT configurazione_gruppo_colore_giallo_logo_check CHECK ((colore_giallo_logo ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT configurazione_gruppo_colore_giallo_sfondo_check CHECK ((colore_giallo_sfondo ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT configurazione_gruppo_id_check CHECK ((id = 1))
);

--
-- Name: configurazione_permessi; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.configurazione_permessi (
    chiave text NOT NULL,
    livello text NOT NULL,
    descrizione text NOT NULL,
    CONSTRAINT configurazione_permessi_chiave_check CHECK ((chiave = ANY (ARRAY['tipi_articolo'::text, 'articoli'::text, 'carico_scarico'::text, 'movimentazione'::text]))),
    CONSTRAINT configurazione_permessi_livello_check CHECK ((livello = ANY (ARRAY['admin'::text, 'admin_magazzinieri'::text, 'tutti'::text])))
);

--
-- Name: dettaglio_trasferimento_attivita; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dettaglio_trasferimento_attivita (
    id_dettaglio_attivita text DEFAULT (gen_random_uuid())::text NOT NULL,
    data_trasferimento_materiale date DEFAULT CURRENT_DATE,
    ingresso_uscita text,
    codice_articolo text,
    pezzi_consegnati integer DEFAULT 0,
    pezzi_restituiti integer DEFAULT 0,
    numero_per_in_giro integer GENERATED ALWAYS AS (
CASE
    WHEN (ingresso_uscita = 'Consegna'::text) THEN COALESCE(pezzi_consegnati, 0)
    ELSE (0 - COALESCE(pezzi_restituiti, 0))
END) STORED,
    id_trasferimento_materiale_attivita text NOT NULL,
    CONSTRAINT dettaglio_trasferimento_attivita_ingresso_uscita_check CHECK ((ingresso_uscita = ANY (ARRAY['Consegna'::text, 'Riconsegna'::text])))
);

--
-- Name: dettaglio_trasferimento_progetti; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dettaglio_trasferimento_progetti (
    id_dettaglio_progetto text DEFAULT (gen_random_uuid())::text NOT NULL,
    id_trasferimento_materiale_progetto text,
    data_trasferimento_materiale date DEFAULT CURRENT_DATE,
    ingresso_uscita text,
    codice_articolo text,
    pezzi_consegnati integer DEFAULT 0,
    pezzi_restituiti integer DEFAULT 0,
    numero_per_in_giro integer GENERATED ALWAYS AS (
CASE
    WHEN (ingresso_uscita = 'Consegna'::text) THEN COALESCE(pezzi_consegnati, 0)
    ELSE (0 - COALESCE(pezzi_restituiti, 0))
END) STORED,
    CONSTRAINT dettaglio_trasferimento_progetti_ingresso_uscita_check CHECK ((ingresso_uscita = ANY (ARRAY['Consegna'::text, 'Riconsegna'::text])))
);

--
-- Name: magazzinieri; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.magazzinieri (
    id_magazziniere integer GENERATED BY DEFAULT AS IDENTITY NOT NULL,
    attivo boolean DEFAULT true NOT NULL,
    id_socio integer NOT NULL
);

--
-- Name: magazzinieri_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.magazzinieri_v WITH (security_invoker='true') AS
 SELECT m.id_magazziniere,
    m.id_socio,
    m.attivo,
    s.nome,
    s.cognome,
    s.label_socio AS label_magazziniere,
    s.attivo AS socio_attivo
   FROM (public.magazzinieri m
     JOIN public.soci s ON ((s.id_socio = m.id_socio)));

--
-- Name: materiale; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.materiale (
    codice_articolo text NOT NULL,
    marca text,
    modello text,
    codice_tipologia text,
    anno_fabbricazione integer,
    lunghezza_corda numeric,
    tipo_ancoraggio text,
    forma_moschettone text,
    sicura_moschettone boolean,
    note text,
    rottamato boolean DEFAULT false NOT NULL,
    CONSTRAINT materiale_anno_fabbricazione_check CHECK ((anno_fabbricazione >= 1950)),
    CONSTRAINT materiale_forma_moschettone_check CHECK ((lower(forma_moschettone) = ANY (ARRAY['asimmetrico (d)'::text, 'falsamaglia'::text, 'simmetrico (ovale)'::text, 'hms (pera)'::text]))),
    CONSTRAINT materiale_lunghezza_corda_check CHECK ((lunghezza_corda >= (0)::numeric)),
    CONSTRAINT materiale_tipo_ancoraggio_check CHECK ((lower(tipo_ancoraggio) = ANY (ARRAY['vrillee'::text, 'coudee'::text, 'anello'::text])))
);

--
-- Name: trasferimento_materiale_progetto; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trasferimento_materiale_progetto (
    id_trasferimento_materiale_progetto text DEFAULT (gen_random_uuid())::text NOT NULL,
    id_progetto text,
    id_magazziniere integer,
    id_socio integer
);

--
-- Name: materiale_in_loco_progetto_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.materiale_in_loco_progetto_v WITH (security_invoker='true') AS
 SELECT t.id_progetto,
    d.codice_articolo,
    (sum(d.numero_per_in_giro))::integer AS in_loco
   FROM (public.dettaglio_trasferimento_progetti d
     JOIN public.trasferimento_materiale_progetto t ON ((t.id_trasferimento_materiale_progetto = d.id_trasferimento_materiale_progetto)))
  GROUP BY t.id_progetto, d.codice_articolo
 HAVING (sum(d.numero_per_in_giro) <> 0);

--
-- Name: tipologia_materiale; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipologia_materiale (
    codice_tipologia text NOT NULL,
    tipologia text NOT NULL,
    CONSTRAINT tipologia_materiale_codice_tipologia_check CHECK (((char_length(codice_tipologia) = 6) AND (codice_tipologia !~ '[0-9]'::text)))
);

--
-- Name: materiale_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.materiale_v WITH (security_invoker='true') AS
 SELECT m.codice_articolo,
    m.marca,
    m.modello,
    m.codice_tipologia,
    m.anno_fabbricazione,
    m.lunghezza_corda,
    m.tipo_ancoraggio,
    m.forma_moschettone,
    m.sicura_moschettone,
    m.note,
    m.rottamato,
    concat(t.tipologia, ' ',
        CASE
            WHEN ("left"(m.codice_tipologia, 3) = ANY (ARRAY['CRD'::text, 'CDN'::text, 'FTT'::text])) THEN (trim_scale(m.lunghezza_corda))::text
            WHEN ("left"(m.codice_tipologia, 3) = 'NCR'::text) THEN m.tipo_ancoraggio
            WHEN ("left"(m.codice_tipologia, 3) = 'MSC'::text) THEN concat(m.forma_moschettone, ' ',
            CASE
                WHEN m.sicura_moschettone THEN 'con ghiera'::text
                ELSE 'senza ghiera'::text
            END)
            ELSE ''::text
        END, ' ', m.anno_fabbricazione) AS label_articolo,
    COALESCE(g.giacenza, (0)::bigint) AS giacenza,
    COALESCE(ig.in_giro, (0)::bigint) AS in_giro,
    (COALESCE(g.giacenza, (0)::bigint) - COALESCE(ig.in_giro, (0)::bigint)) AS disponibilita
   FROM (((public.materiale m
     LEFT JOIN public.tipologia_materiale t ON ((t.codice_tipologia = m.codice_tipologia)))
     LEFT JOIN ( SELECT carico_scarico_magazzino.codice_articolo,
            sum(carico_scarico_magazzino.numero_per_giacenza) AS giacenza
           FROM public.carico_scarico_magazzino
          GROUP BY carico_scarico_magazzino.codice_articolo) g ON ((g.codice_articolo = m.codice_articolo)))
     LEFT JOIN ( SELECT x.codice_articolo,
            sum(x.numero_per_in_giro) AS in_giro
           FROM ( SELECT dettaglio_trasferimento_progetti.codice_articolo,
                    dettaglio_trasferimento_progetti.numero_per_in_giro
                   FROM public.dettaglio_trasferimento_progetti
                UNION ALL
                 SELECT dettaglio_trasferimento_attivita.codice_articolo,
                    dettaglio_trasferimento_attivita.numero_per_in_giro
                   FROM public.dettaglio_trasferimento_attivita) x
          GROUP BY x.codice_articolo) ig ON ((ig.codice_articolo = m.codice_articolo)));

--
-- Name: partecipazioni; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.partecipazioni WITH (security_invoker='true') AS
 SELECT u.origine,
    u.id,
    u.data,
    u.anno,
    u.tipo,
    u.luogo,
    u.progetto,
    p.partecipante
   FROM (public.attivita_unificate u
     CROSS JOIN LATERAL unnest(u.soci_partecipanti) p(partecipante));

--
-- Name: pianificazione; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pianificazione (
    id_pianificazione text DEFAULT (gen_random_uuid())::text NOT NULL,
    data_compilazione date DEFAULT CURRENT_DATE,
    id_socio integer,
    data_inizio date,
    data_fine date,
    tipo text,
    topos text,
    descrizione text,
    organizzatore text,
    soci_partecipanti text[] DEFAULT '{}'::text[] NOT NULL,
    note text,
    stato text DEFAULT 'programmata'::text NOT NULL,
    priorita text,
    numero_catasto text,
    tipo_coordinate text,
    coordinate text,
    perche_interessante text,
    segnalata_da text,
    link_allegati text,
    id_progetto text,
    materiale_extra text,
    registrata_come text,
    id_registrata text,
    creata_il timestamp with time zone DEFAULT now() NOT NULL,
    modificata_il timestamp with time zone DEFAULT now() NOT NULL,
    id_partecipanti integer[] DEFAULT '{}'::integer[] NOT NULL,
    ospiti_partecipanti text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT pianificazione_date_ok CHECK (((data_fine IS NULL) OR (data_inizio IS NULL) OR (data_fine >= data_inizio))),
    CONSTRAINT pianificazione_priorita_check CHECK ((priorita = ANY (ARRAY['alta'::text, 'media'::text, 'bassa'::text]))),
    CONSTRAINT pianificazione_registrata_come_check CHECK ((registrata_come = ANY (ARRAY['attivita'::text, 'uscita'::text]))),
    CONSTRAINT pianificazione_stato_check CHECK ((stato = ANY (ARRAY['da_pianificare'::text, 'programmata'::text, 'annullata'::text])))
);

--
-- Name: pianificazione_materiale; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pianificazione_materiale (
    id_riga text DEFAULT (gen_random_uuid())::text NOT NULL,
    id_pianificazione text NOT NULL,
    codice_articolo text NOT NULL,
    quantita integer NOT NULL,
    CONSTRAINT pianificazione_materiale_quantita_check CHECK ((quantita > 0))
);

--
-- Name: pianificazione_materiale_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.pianificazione_materiale_v WITH (security_invoker='true') AS
 SELECT pm.id_riga,
    pm.id_pianificazione,
    pm.codice_articolo,
    m.label_articolo,
    pm.quantita AS necessario,
    COALESCE(l.in_loco, 0) AS in_loco,
    GREATEST((pm.quantita - COALESCE(l.in_loco, 0)), 0) AS da_portare,
    m.disponibilita
   FROM (((public.pianificazione_materiale pm
     JOIN public.pianificazione p ON ((p.id_pianificazione = pm.id_pianificazione)))
     JOIN public.materiale_v m ON ((m.codice_articolo = pm.codice_articolo)))
     LEFT JOIN public.materiale_in_loco_progetto_v l ON (((l.id_progetto = p.id_progetto) AND (l.codice_articolo = pm.codice_articolo))));

--
-- Name: pianificazione_v; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.pianificazione_v WITH (security_invoker='true') AS
 SELECT p.id_pianificazione,
    p.data_compilazione,
    p.id_socio,
    p.data_inizio,
    p.data_fine,
    p.tipo,
    p.topos,
    p.descrizione,
    p.organizzatore,
    p.soci_partecipanti,
    p.note,
    p.stato,
    p.priorita,
    p.numero_catasto,
    p.tipo_coordinate,
    p.coordinate,
    p.perche_interessante,
    p.segnalata_da,
    p.link_allegati,
    p.id_progetto,
    p.materiale_extra,
    p.registrata_come,
    p.id_registrata,
    p.creata_il,
    p.modificata_il,
    s.label_socio,
    pr.descrizione_progetto AS label_progetto,
    (( SELECT count(*) AS count
           FROM public.pianificazione_materiale pm
          WHERE (pm.id_pianificazione = p.id_pianificazione)))::integer AS n_articoli
   FROM ((public.pianificazione p
     LEFT JOIN public.soci s ON ((s.id_socio = p.id_socio)))
     LEFT JOIN public.progetti pr ON ((pr.id_progetto = p.id_progetto)));

--
-- Name: profili_utenti; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profili_utenti (
    user_id uuid NOT NULL,
    id_socio integer,
    ruolo text DEFAULT 'utente'::text NOT NULL,
    creato_il timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profili_utenti_ruolo_check CHECK ((ruolo = ANY (ARRAY['admin'::text, 'utente'::text])))
);

--
-- Name: soci_periodi_attivita; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.soci_periodi_attivita (
    id_periodo bigint GENERATED BY DEFAULT AS IDENTITY NOT NULL,
    id_socio integer NOT NULL,
    anno_inizio integer NOT NULL,
    anno_fine integer,
    provvisorio boolean DEFAULT false NOT NULL,
    CONSTRAINT soci_periodi_attivita_anno_inizio_check CHECK ((anno_inizio >= 1950)),
    CONSTRAINT soci_periodi_attivita_check CHECK (((anno_fine IS NULL) OR (anno_fine >= anno_inizio)))
);

--
-- Name: soci_riservati; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.soci_riservati (
    id_socio integer NOT NULL,
    email text,
    numero_telefono text,
    data_di_nascita date
);

--
-- Name: trasferimento_materiale_attivita; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trasferimento_materiale_attivita (
    id_trasferimento_materiale_attivita text DEFAULT (gen_random_uuid())::text NOT NULL,
    id_attivita text NOT NULL,
    id_magazziniere integer,
    id_socio integer
);

--
-- Name: trasferimenti_unificati; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.trasferimenti_unificati WITH (security_invoker='true') AS
 SELECT 'Attività'::text AS destinazione_tipo,
    d.id_dettaglio_attivita AS id_riga,
    d.data_trasferimento_materiale AS data,
    d.ingresso_uscita,
    d.codice_articolo,
    d.pezzi_consegnati,
    d.pezzi_restituiti,
    d.numero_per_in_giro,
    t.id_attivita AS id_destinazione,
    a.label_attivita AS destinazione,
    t.id_trasferimento_materiale_attivita AS id_trasferimento,
    t.id_magazziniere,
    t.id_socio
   FROM ((public.dettaglio_trasferimento_attivita d
     LEFT JOIN public.trasferimento_materiale_attivita t ON ((t.id_trasferimento_materiale_attivita = d.id_trasferimento_materiale_attivita)))
     LEFT JOIN public.attivita_v a ON ((a.id_attivita = t.id_attivita)))
UNION ALL
 SELECT 'Progetto'::text AS destinazione_tipo,
    d.id_dettaglio_progetto AS id_riga,
    d.data_trasferimento_materiale AS data,
    d.ingresso_uscita,
    d.codice_articolo,
    d.pezzi_consegnati,
    d.pezzi_restituiti,
    d.numero_per_in_giro,
    t.id_progetto AS id_destinazione,
    p.label_progetto AS destinazione,
    t.id_trasferimento_materiale_progetto AS id_trasferimento,
    t.id_magazziniere,
    t.id_socio
   FROM ((public.dettaglio_trasferimento_progetti d
     LEFT JOIN public.trasferimento_materiale_progetto t ON ((t.id_trasferimento_materiale_progetto = d.id_trasferimento_materiale_progetto)))
     LEFT JOIN public.progetti_v p ON ((p.id_progetto = t.id_progetto)));

--
-- Name: attivita attivita_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attivita
    ADD CONSTRAINT attivita_pkey PRIMARY KEY (id_attivita);

--
-- Name: carico_scarico_magazzino carico_scarico_magazzino_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carico_scarico_magazzino
    ADD CONSTRAINT carico_scarico_magazzino_pkey PRIMARY KEY (id_carico_scarico_materiale);

--
-- Name: configurazione_gruppo configurazione_gruppo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configurazione_gruppo
    ADD CONSTRAINT configurazione_gruppo_pkey PRIMARY KEY (id);

--
-- Name: configurazione_permessi configurazione_permessi_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configurazione_permessi
    ADD CONSTRAINT configurazione_permessi_pkey PRIMARY KEY (chiave);

--
-- Name: dettaglio_trasferimento_attivita dettaglio_trasferimento_attivita_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dettaglio_trasferimento_attivita
    ADD CONSTRAINT dettaglio_trasferimento_attivita_pkey PRIMARY KEY (id_dettaglio_attivita);

--
-- Name: dettaglio_trasferimento_progetti dettaglio_trasferimento_progetti_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dettaglio_trasferimento_progetti
    ADD CONSTRAINT dettaglio_trasferimento_progetti_pkey PRIMARY KEY (id_dettaglio_progetto);

--
-- Name: magazzinieri magazzinieri_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.magazzinieri
    ADD CONSTRAINT magazzinieri_pkey PRIMARY KEY (id_magazziniere);

--
-- Name: materiale materiale_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materiale
    ADD CONSTRAINT materiale_pkey PRIMARY KEY (codice_articolo);

--
-- Name: pianificazione_materiale pianificazione_materiale_id_pianificazione_codice_articolo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione_materiale
    ADD CONSTRAINT pianificazione_materiale_id_pianificazione_codice_articolo_key UNIQUE (id_pianificazione, codice_articolo);

--
-- Name: pianificazione_materiale pianificazione_materiale_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione_materiale
    ADD CONSTRAINT pianificazione_materiale_pkey PRIMARY KEY (id_riga);

--
-- Name: pianificazione pianificazione_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione
    ADD CONSTRAINT pianificazione_pkey PRIMARY KEY (id_pianificazione);

--
-- Name: profili_utenti profili_utenti_id_socio_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profili_utenti
    ADD CONSTRAINT profili_utenti_id_socio_key UNIQUE (id_socio);

--
-- Name: profili_utenti profili_utenti_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profili_utenti
    ADD CONSTRAINT profili_utenti_pkey PRIMARY KEY (user_id);

--
-- Name: progetti progetti_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progetti
    ADD CONSTRAINT progetti_pkey PRIMARY KEY (id_progetto);

--
-- Name: soci_periodi_attivita soci_periodi_attivita_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.soci_periodi_attivita
    ADD CONSTRAINT soci_periodi_attivita_pkey PRIMARY KEY (id_periodo);

--
-- Name: soci soci_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.soci
    ADD CONSTRAINT soci_pkey PRIMARY KEY (id_socio);

--
-- Name: soci_riservati soci_riservati_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.soci_riservati
    ADD CONSTRAINT soci_riservati_pkey PRIMARY KEY (id_socio);

--
-- Name: tipologia_materiale tipologia_materiale_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipologia_materiale
    ADD CONSTRAINT tipologia_materiale_pkey PRIMARY KEY (codice_tipologia);

--
-- Name: trasferimento_materiale_attivita trasferimento_materiale_attivita_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_attivita
    ADD CONSTRAINT trasferimento_materiale_attivita_pkey PRIMARY KEY (id_trasferimento_materiale_attivita);

--
-- Name: trasferimento_materiale_progetto trasferimento_materiale_progetto_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_progetto
    ADD CONSTRAINT trasferimento_materiale_progetto_pkey PRIMARY KEY (id_trasferimento_materiale_progetto);

--
-- Name: uscite_di_progetto uscite_di_progetto_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uscite_di_progetto
    ADD CONSTRAINT uscite_di_progetto_pkey PRIMARY KEY (id_uscita);

--
-- Name: attivita_id_socio_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attivita_id_socio_idx ON public.attivita USING btree (id_socio);

--
-- Name: carico_scarico_magazzino_codice_articolo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX carico_scarico_magazzino_codice_articolo_idx ON public.carico_scarico_magazzino USING btree (codice_articolo);

--
-- Name: dettaglio_trasferimento_attivita_codice_articolo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dettaglio_trasferimento_attivita_codice_articolo_idx ON public.dettaglio_trasferimento_attivita USING btree (codice_articolo);

--
-- Name: dettaglio_trasferimento_attivita_trasf_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dettaglio_trasferimento_attivita_trasf_idx ON public.dettaglio_trasferimento_attivita USING btree (id_trasferimento_materiale_attivita);

--
-- Name: dettaglio_trasferimento_proge_id_trasferimento_materiale_pr_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dettaglio_trasferimento_proge_id_trasferimento_materiale_pr_idx ON public.dettaglio_trasferimento_progetti USING btree (id_trasferimento_materiale_progetto);

--
-- Name: dettaglio_trasferimento_progetti_codice_articolo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX dettaglio_trasferimento_progetti_codice_articolo_idx ON public.dettaglio_trasferimento_progetti USING btree (codice_articolo);

--
-- Name: magazzinieri_id_socio_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX magazzinieri_id_socio_key ON public.magazzinieri USING btree (id_socio);

--
-- Name: materiale_codice_tipologia_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX materiale_codice_tipologia_idx ON public.materiale USING btree (codice_tipologia);

--
-- Name: pianificazione_data_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pianificazione_data_idx ON public.pianificazione USING btree (data_inizio);

--
-- Name: pianificazione_materiale_art_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pianificazione_materiale_art_idx ON public.pianificazione_materiale USING btree (codice_articolo);

--
-- Name: pianificazione_materiale_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pianificazione_materiale_idx ON public.pianificazione_materiale USING btree (id_pianificazione);

--
-- Name: pianificazione_progetto_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pianificazione_progetto_idx ON public.pianificazione USING btree (id_progetto);

--
-- Name: pianificazione_socio_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pianificazione_socio_idx ON public.pianificazione USING btree (id_socio);

--
-- Name: progetti_id_socio_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX progetti_id_socio_idx ON public.progetti USING btree (id_socio);

--
-- Name: soci_label_unica; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX soci_label_unica ON public.soci USING btree (lower(btrim(label_socio)));

--
-- Name: soci_periodi_attivita_aperto_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX soci_periodi_attivita_aperto_uq ON public.soci_periodi_attivita USING btree (id_socio) WHERE (anno_fine IS NULL);

--
-- Name: soci_periodi_attivita_socio_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX soci_periodi_attivita_socio_idx ON public.soci_periodi_attivita USING btree (id_socio);

--
-- Name: trasferimento_materiale_attivita_attivita_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trasferimento_materiale_attivita_attivita_idx ON public.trasferimento_materiale_attivita USING btree (id_attivita);

--
-- Name: trasferimento_materiale_progetto_id_magazziniere_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trasferimento_materiale_progetto_id_magazziniere_idx ON public.trasferimento_materiale_progetto USING btree (id_magazziniere);

--
-- Name: trasferimento_materiale_progetto_id_progetto_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trasferimento_materiale_progetto_id_progetto_idx ON public.trasferimento_materiale_progetto USING btree (id_progetto);

--
-- Name: trasferimento_materiale_progetto_id_socio_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trasferimento_materiale_progetto_id_socio_idx ON public.trasferimento_materiale_progetto USING btree (id_socio);

--
-- Name: uscite_di_progetto_id_socio_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX uscite_di_progetto_id_socio_idx ON public.uscite_di_progetto USING btree (id_socio);

--
-- Name: uscite_di_progetto_progetto_padre_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX uscite_di_progetto_progetto_padre_idx ON public.uscite_di_progetto USING btree (progetto_padre);

--
-- Name: materiale articolo_protetto; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER articolo_protetto BEFORE DELETE ON public.materiale FOR EACH ROW EXECUTE FUNCTION private.articolo_protetto();

--
-- Name: soci associazione_prima_periodi; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER associazione_prima_periodi BEFORE UPDATE OF anno_di_associazione ON public.soci FOR EACH ROW EXECUTE FUNCTION private.associazione_prima_periodi();

--
-- Name: dettaglio_trasferimento_attivita in_giro_dettaglio_attivita; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER in_giro_dettaglio_attivita AFTER INSERT OR DELETE OR UPDATE ON public.dettaglio_trasferimento_attivita DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.trg_in_giro_dettaglio_attivita();

--
-- Name: dettaglio_trasferimento_progetti in_giro_dettaglio_progetti; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER in_giro_dettaglio_progetti AFTER INSERT OR DELETE OR UPDATE ON public.dettaglio_trasferimento_progetti DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.trg_in_giro_dettaglio_progetti();

--
-- Name: trasferimento_materiale_progetto in_giro_trasferimento; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER in_giro_trasferimento AFTER DELETE OR UPDATE OF id_progetto ON public.trasferimento_materiale_progetto DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.trg_in_giro_trasferimento();

--
-- Name: trasferimento_materiale_attivita in_giro_trasferimento_attivita; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER in_giro_trasferimento_attivita AFTER DELETE OR UPDATE OF id_attivita ON public.trasferimento_materiale_attivita DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.trg_in_giro_trasferimento_attivita();

--
-- Name: magazzinieri magazzinieri_socio_attivo; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER magazzinieri_socio_attivo BEFORE INSERT OR UPDATE ON public.magazzinieri FOR EACH ROW EXECUTE FUNCTION private.magazziniere_richiede_socio_attivo();

--
-- Name: soci_periodi_attivita periodo_dopo_associazione; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER periodo_dopo_associazione BEFORE INSERT OR UPDATE OF anno_inizio, id_socio ON public.soci_periodi_attivita FOR EACH ROW EXECUTE FUNCTION private.periodo_dopo_associazione();

--
-- Name: soci soci_disattiva_magazziniere; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER soci_disattiva_magazziniere AFTER UPDATE OF attivo ON public.soci FOR EACH ROW EXECUTE FUNCTION private.disattiva_magazziniere_se_socio_non_attivo();

--
-- Name: soci soci_rinominato; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER soci_rinominato AFTER UPDATE OF nome, cognome ON public.soci FOR EACH ROW EXECUTE FUNCTION private.aggiorna_nomi_partecipanti();

--
-- Name: soci soci_senza_anno_non_attivo; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER soci_senza_anno_non_attivo BEFORE INSERT ON public.soci FOR EACH ROW EXECUTE FUNCTION private.soci_senza_anno_non_attivo();

--
-- Name: soci socio_partecipante_protetto; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER socio_partecipante_protetto BEFORE DELETE ON public.soci FOR EACH ROW EXECUTE FUNCTION private.socio_non_eliminabile_se_partecipante();

--
-- Name: attivita sync_partecipanti; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_partecipanti BEFORE INSERT OR UPDATE ON public.attivita FOR EACH ROW EXECUTE FUNCTION private.sync_partecipanti();

--
-- Name: pianificazione sync_partecipanti; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_partecipanti BEFORE INSERT OR UPDATE ON public.pianificazione FOR EACH ROW EXECUTE FUNCTION private.sync_partecipanti();

--
-- Name: progetti sync_partecipanti; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_partecipanti BEFORE INSERT OR UPDATE ON public.progetti FOR EACH ROW EXECUTE FUNCTION private.sync_partecipanti();

--
-- Name: uscite_di_progetto sync_partecipanti; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_partecipanti BEFORE INSERT OR UPDATE ON public.uscite_di_progetto FOR EACH ROW EXECUTE FUNCTION private.sync_partecipanti();

--
-- Name: tipologia_materiale tipologia_protetta; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tipologia_protetta BEFORE DELETE OR UPDATE ON public.tipologia_materiale FOR EACH ROW EXECUTE FUNCTION private.tipo_articolo_protetto();

--
-- Name: attivita trg_forza_compilatore; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_forza_compilatore BEFORE INSERT OR UPDATE ON public.attivita FOR EACH ROW EXECUTE FUNCTION private.forza_compilatore();

--
-- Name: pianificazione trg_forza_compilatore; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_forza_compilatore BEFORE INSERT OR UPDATE ON public.pianificazione FOR EACH ROW EXECUTE FUNCTION private.forza_compilatore();

--
-- Name: progetti trg_forza_compilatore; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_forza_compilatore BEFORE INSERT OR UPDATE ON public.progetti FOR EACH ROW EXECUTE FUNCTION private.forza_compilatore();

--
-- Name: uscite_di_progetto trg_forza_compilatore; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_forza_compilatore BEFORE INSERT OR UPDATE ON public.uscite_di_progetto FOR EACH ROW EXECUTE FUNCTION private.forza_compilatore();

--
-- Name: pianificazione trg_pianificazione_salvataggio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_pianificazione_salvataggio BEFORE INSERT OR UPDATE ON public.pianificazione FOR EACH ROW EXECUTE FUNCTION private.pianificazione_prima_del_salvataggio();

--
-- Name: soci trg_sync_periodi_attivita; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_periodi_attivita AFTER INSERT OR UPDATE OF attivo ON public.soci FOR EACH ROW EXECUTE FUNCTION private.sync_periodi_attivita();

--
-- Name: attivita attivita_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attivita
    ADD CONSTRAINT attivita_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: carico_scarico_magazzino carico_scarico_magazzino_codice_articolo_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carico_scarico_magazzino
    ADD CONSTRAINT carico_scarico_magazzino_codice_articolo_fkey FOREIGN KEY (codice_articolo) REFERENCES public.materiale(codice_articolo) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: dettaglio_trasferimento_attivita dettaglio_trasferimento_attivita_codice_articolo_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dettaglio_trasferimento_attivita
    ADD CONSTRAINT dettaglio_trasferimento_attivita_codice_articolo_fkey FOREIGN KEY (codice_articolo) REFERENCES public.materiale(codice_articolo) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: dettaglio_trasferimento_attivita dettaglio_trasferimento_attivita_trasf_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dettaglio_trasferimento_attivita
    ADD CONSTRAINT dettaglio_trasferimento_attivita_trasf_fkey FOREIGN KEY (id_trasferimento_materiale_attivita) REFERENCES public.trasferimento_materiale_attivita(id_trasferimento_materiale_attivita) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: dettaglio_trasferimento_progetti dettaglio_trasferimento_proge_id_trasferimento_materiale_p_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dettaglio_trasferimento_progetti
    ADD CONSTRAINT dettaglio_trasferimento_proge_id_trasferimento_materiale_p_fkey FOREIGN KEY (id_trasferimento_materiale_progetto) REFERENCES public.trasferimento_materiale_progetto(id_trasferimento_materiale_progetto) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: dettaglio_trasferimento_progetti dettaglio_trasferimento_progetti_codice_articolo_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dettaglio_trasferimento_progetti
    ADD CONSTRAINT dettaglio_trasferimento_progetti_codice_articolo_fkey FOREIGN KEY (codice_articolo) REFERENCES public.materiale(codice_articolo) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: magazzinieri magazzinieri_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.magazzinieri
    ADD CONSTRAINT magazzinieri_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: materiale materiale_codice_tipologia_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materiale
    ADD CONSTRAINT materiale_codice_tipologia_fkey FOREIGN KEY (codice_tipologia) REFERENCES public.tipologia_materiale(codice_tipologia) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: pianificazione pianificazione_id_progetto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione
    ADD CONSTRAINT pianificazione_id_progetto_fkey FOREIGN KEY (id_progetto) REFERENCES public.progetti(id_progetto) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: pianificazione pianificazione_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione
    ADD CONSTRAINT pianificazione_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: pianificazione_materiale pianificazione_materiale_codice_articolo_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione_materiale
    ADD CONSTRAINT pianificazione_materiale_codice_articolo_fkey FOREIGN KEY (codice_articolo) REFERENCES public.materiale(codice_articolo) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: pianificazione_materiale pianificazione_materiale_id_pianificazione_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pianificazione_materiale
    ADD CONSTRAINT pianificazione_materiale_id_pianificazione_fkey FOREIGN KEY (id_pianificazione) REFERENCES public.pianificazione(id_pianificazione) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: profili_utenti profili_utenti_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profili_utenti
    ADD CONSTRAINT profili_utenti_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: profili_utenti profili_utenti_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profili_utenti
    ADD CONSTRAINT profili_utenti_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

--
-- Name: progetti progetti_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progetti
    ADD CONSTRAINT progetti_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: soci_periodi_attivita soci_periodi_attivita_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.soci_periodi_attivita
    ADD CONSTRAINT soci_periodi_attivita_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: soci_riservati soci_riservati_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.soci_riservati
    ADD CONSTRAINT soci_riservati_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: trasferimento_materiale_attivita trasferimento_materiale_attivita_id_attivita_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_attivita
    ADD CONSTRAINT trasferimento_materiale_attivita_id_attivita_fkey FOREIGN KEY (id_attivita) REFERENCES public.attivita(id_attivita) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: trasferimento_materiale_attivita trasferimento_materiale_attivita_id_magazziniere_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_attivita
    ADD CONSTRAINT trasferimento_materiale_attivita_id_magazziniere_fkey FOREIGN KEY (id_magazziniere) REFERENCES public.magazzinieri(id_magazziniere) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: trasferimento_materiale_attivita trasferimento_materiale_attivita_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_attivita
    ADD CONSTRAINT trasferimento_materiale_attivita_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: trasferimento_materiale_progetto trasferimento_materiale_progetto_id_magazziniere_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_progetto
    ADD CONSTRAINT trasferimento_materiale_progetto_id_magazziniere_fkey FOREIGN KEY (id_magazziniere) REFERENCES public.magazzinieri(id_magazziniere) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: trasferimento_materiale_progetto trasferimento_materiale_progetto_id_progetto_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_progetto
    ADD CONSTRAINT trasferimento_materiale_progetto_id_progetto_fkey FOREIGN KEY (id_progetto) REFERENCES public.progetti(id_progetto) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: trasferimento_materiale_progetto trasferimento_materiale_progetto_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trasferimento_materiale_progetto
    ADD CONSTRAINT trasferimento_materiale_progetto_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: uscite_di_progetto uscite_di_progetto_id_socio_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uscite_di_progetto
    ADD CONSTRAINT uscite_di_progetto_id_socio_fkey FOREIGN KEY (id_socio) REFERENCES public.soci(id_socio) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: uscite_di_progetto uscite_di_progetto_progetto_padre_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uscite_di_progetto
    ADD CONSTRAINT uscite_di_progetto_progetto_padre_fkey FOREIGN KEY (progetto_padre) REFERENCES public.progetti(id_progetto) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: attivita accesso utenti autenticati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "accesso utenti autenticati" ON public.attivita TO authenticated USING (true) WITH CHECK (true);

--
-- Name: pianificazione accesso utenti autenticati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "accesso utenti autenticati" ON public.pianificazione TO authenticated USING (true) WITH CHECK (true);

--
-- Name: pianificazione_materiale accesso utenti autenticati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "accesso utenti autenticati" ON public.pianificazione_materiale TO authenticated USING (true) WITH CHECK (true);

--
-- Name: progetti accesso utenti autenticati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "accesso utenti autenticati" ON public.progetti TO authenticated USING (true) WITH CHECK (true);

--
-- Name: uscite_di_progetto accesso utenti autenticati; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "accesso utenti autenticati" ON public.uscite_di_progetto TO authenticated USING (true) WITH CHECK (true);

--
-- Name: attivita; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attivita ENABLE ROW LEVEL SECURITY;

--
-- Name: carico_scarico_magazzino; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.carico_scarico_magazzino ENABLE ROW LEVEL SECURITY;

--
-- Name: configurazione_gruppo; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.configurazione_gruppo ENABLE ROW LEVEL SECURITY;

--
-- Name: configurazione_permessi; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.configurazione_permessi ENABLE ROW LEVEL SECURITY;

--
-- Name: dettaglio_trasferimento_attivita; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dettaglio_trasferimento_attivita ENABLE ROW LEVEL SECURITY;

--
-- Name: dettaglio_trasferimento_progetti; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dettaglio_trasferimento_progetti ENABLE ROW LEVEL SECURITY;

--
-- Name: carico_scarico_magazzino eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.carico_scarico_magazzino FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('carico_scarico'::text) AS ha_permesso));

--
-- Name: dettaglio_trasferimento_attivita eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.dettaglio_trasferimento_attivita FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: dettaglio_trasferimento_progetti eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.dettaglio_trasferimento_progetti FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: materiale eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.materiale FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('articoli'::text) AS ha_permesso));

--
-- Name: tipologia_materiale eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.tipologia_materiale FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('tipi_articolo'::text) AS ha_permesso));

--
-- Name: trasferimento_materiale_attivita eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.trasferimento_materiale_attivita FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: trasferimento_materiale_progetto eliminazione; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eliminazione ON public.trasferimento_materiale_progetto FOR DELETE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: configurazione_gruppo gruppo: lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gruppo: lettura" ON public.configurazione_gruppo FOR SELECT TO authenticated, anon USING (true);

--
-- Name: configurazione_gruppo gruppo: modifica solo admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gruppo: modifica solo admin" ON public.configurazione_gruppo FOR UPDATE TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

--
-- Name: carico_scarico_magazzino inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.carico_scarico_magazzino FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('carico_scarico'::text) AS ha_permesso));

--
-- Name: dettaglio_trasferimento_attivita inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.dettaglio_trasferimento_attivita FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: dettaglio_trasferimento_progetti inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.dettaglio_trasferimento_progetti FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: materiale inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.materiale FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('articoli'::text) AS ha_permesso));

--
-- Name: tipologia_materiale inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.tipologia_materiale FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('tipi_articolo'::text) AS ha_permesso));

--
-- Name: trasferimento_materiale_attivita inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.trasferimento_materiale_attivita FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: trasferimento_materiale_progetto inserimento; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inserimento ON public.trasferimento_materiale_progetto FOR INSERT TO authenticated WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: carico_scarico_magazzino lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.carico_scarico_magazzino FOR SELECT TO authenticated USING (true);

--
-- Name: dettaglio_trasferimento_attivita lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.dettaglio_trasferimento_attivita FOR SELECT TO authenticated USING (true);

--
-- Name: dettaglio_trasferimento_progetti lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.dettaglio_trasferimento_progetti FOR SELECT TO authenticated USING (true);

--
-- Name: materiale lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.materiale FOR SELECT TO authenticated USING (true);

--
-- Name: tipologia_materiale lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.tipologia_materiale FOR SELECT TO authenticated USING (true);

--
-- Name: trasferimento_materiale_attivita lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.trasferimento_materiale_attivita FOR SELECT TO authenticated USING (true);

--
-- Name: trasferimento_materiale_progetto lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lettura ON public.trasferimento_materiale_progetto FOR SELECT TO authenticated USING (true);

--
-- Name: magazzinieri; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.magazzinieri ENABLE ROW LEVEL SECURITY;

--
-- Name: magazzinieri magazzinieri: lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "magazzinieri: lettura" ON public.magazzinieri FOR SELECT TO authenticated USING (true);

--
-- Name: magazzinieri magazzinieri: scrittura solo admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "magazzinieri: scrittura solo admin" ON public.magazzinieri TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

--
-- Name: materiale; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.materiale ENABLE ROW LEVEL SECURITY;

--
-- Name: carico_scarico_magazzino modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.carico_scarico_magazzino FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('carico_scarico'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('carico_scarico'::text) AS ha_permesso));

--
-- Name: dettaglio_trasferimento_attivita modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.dettaglio_trasferimento_attivita FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: dettaglio_trasferimento_progetti modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.dettaglio_trasferimento_progetti FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: materiale modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.materiale FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('articoli'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('articoli'::text) AS ha_permesso));

--
-- Name: tipologia_materiale modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.tipologia_materiale FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('tipi_articolo'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('tipi_articolo'::text) AS ha_permesso));

--
-- Name: trasferimento_materiale_attivita modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.trasferimento_materiale_attivita FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: trasferimento_materiale_progetto modifica; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY modifica ON public.trasferimento_materiale_progetto FOR UPDATE TO authenticated USING (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso)) WITH CHECK (( SELECT private.ha_permesso('movimentazione'::text) AS ha_permesso));

--
-- Name: soci_periodi_attivita periodi: lettura utenti; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "periodi: lettura utenti" ON public.soci_periodi_attivita FOR SELECT TO authenticated USING (true);

--
-- Name: soci_periodi_attivita periodi: scrittura admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "periodi: scrittura admin" ON public.soci_periodi_attivita TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

--
-- Name: configurazione_permessi permessi: lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "permessi: lettura" ON public.configurazione_permessi FOR SELECT TO authenticated USING (true);

--
-- Name: configurazione_permessi permessi: scrittura solo admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "permessi: scrittura solo admin" ON public.configurazione_permessi FOR UPDATE TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

--
-- Name: pianificazione; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pianificazione ENABLE ROW LEVEL SECURITY;

--
-- Name: pianificazione_materiale; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pianificazione_materiale ENABLE ROW LEVEL SECURITY;

--
-- Name: profili_utenti profili: lettura propria o admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profili: lettura propria o admin" ON public.profili_utenti FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

--
-- Name: profili_utenti; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profili_utenti ENABLE ROW LEVEL SECURITY;

--
-- Name: progetti; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.progetti ENABLE ROW LEVEL SECURITY;

--
-- Name: soci; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.soci ENABLE ROW LEVEL SECURITY;

--
-- Name: soci soci: lettura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "soci: lettura" ON public.soci FOR SELECT TO authenticated USING (true);

--
-- Name: soci soci: scrittura solo admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "soci: scrittura solo admin" ON public.soci TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

--
-- Name: soci_periodi_attivita; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.soci_periodi_attivita ENABLE ROW LEVEL SECURITY;

--
-- Name: soci_riservati; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.soci_riservati ENABLE ROW LEVEL SECURITY;

--
-- Name: soci_riservati soci_riservati: propria riga; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "soci_riservati: propria riga" ON public.soci_riservati TO authenticated USING ((id_socio = ( SELECT p.id_socio
   FROM public.profili_utenti p
  WHERE (p.user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((id_socio = ( SELECT p.id_socio
   FROM public.profili_utenti p
  WHERE (p.user_id = ( SELECT auth.uid() AS uid)))));

--
-- Name: soci_riservati soci_riservati: solo admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "soci_riservati: solo admin" ON public.soci_riservati TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

--
-- Name: tipologia_materiale; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tipologia_materiale ENABLE ROW LEVEL SECURITY;

--
-- Name: trasferimento_materiale_attivita; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.trasferimento_materiale_attivita ENABLE ROW LEVEL SECURITY;

--
-- Name: trasferimento_materiale_progetto; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.trasferimento_materiale_progetto ENABLE ROW LEVEL SECURITY;

--
-- Name: uscite_di_progetto; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.uscite_di_progetto ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- Permessi sulle funzioni: nessuna e' eseguibile senza login
-- =====================================================================
revoke execute on all functions in schema private from public, anon;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

revoke execute on function public.contatti_socio(integer) from public, anon;
revoke execute on function public.permessi_correnti() from public, anon;
revoke execute on function public.trasforma_attivita(text, text, text, text) from public, anon;
grant execute on function public.contatti_socio(integer) to authenticated;
grant execute on function public.permessi_correnti() to authenticated;
grant execute on function public.trasforma_attivita(text, text, text, text) to authenticated;

-- =====================================================================
-- Impostazioni iniziali (nome, colori, permessi del magazzino)
-- Si modificano poi dalla pagina Configurazione dell'app.
-- =====================================================================
insert into public.configurazione_gruppo (id) values (1) on conflict do nothing;

insert into public.configurazione_permessi (chiave, livello, descrizione) values
  ('tipi_articolo',  'admin',              'Gestire i tipi di articolo'),
  ('articoli',       'admin_magazzinieri', 'Creare, modificare ed eliminare articoli'),
  ('carico_scarico', 'admin_magazzinieri', 'Registrare carico e scarico'),
  ('movimentazione', 'admin_magazzinieri', 'Movimentare materiale su attivita'' e progetti')
on conflict (chiave) do nothing;

-- =====================================================================
-- Area file per i loghi (lettura pubblica, scrittura solo admin)
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('logo-gruppo', 'logo-gruppo', true)
on conflict (id) do update set public = true;

drop policy if exists "logo: scrittura solo admin" on storage.objects;
drop policy if exists "logo: modifica solo admin" on storage.objects;
drop policy if exists "logo: eliminazione solo admin" on storage.objects;
create policy "logo: scrittura solo admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'logo-gruppo' and (select private.is_admin()));
create policy "logo: modifica solo admin" on storage.objects
  for update to authenticated
  using (bucket_id = 'logo-gruppo' and (select private.is_admin()))
  with check (bucket_id = 'logo-gruppo' and (select private.is_admin()));
create policy "logo: eliminazione solo admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'logo-gruppo' and (select private.is_admin()));

-- =====================================================================
-- Avvio guidato (versione 1.1.0)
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

-- =====================================================================
-- Backup dei dati (versione 1.2.0)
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

-- =====================================================================
-- Versione 1.4.0 (stesso contenuto di migrazioni/006_versione_1_4_0.sql)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Versione del database
-- ---------------------------------------------------------------------
create table if not exists public.versione_schema (
  id integer primary key default 1 check (id = 1),
  versione text not null,
  aggiornata_il timestamptz not null default now()
);
alter table public.versione_schema enable row level security;
drop policy if exists "versione: lettura utenti autenticati" on public.versione_schema;
create policy "versione: lettura utenti autenticati" on public.versione_schema
  for select to authenticated using (true);

-- ---------------------------------------------------------------------
-- 2. Tipi di attivita' e tipi di progetto (modificabili dagli admin)
-- ---------------------------------------------------------------------
create table if not exists public.tipi_attivita (
  id bigint generated by default as identity primary key,
  nome text not null check (btrim(nome) <> '')
);
create unique index if not exists tipi_attivita_nome_unico on public.tipi_attivita (lower(btrim(nome)));

create table if not exists public.tipi_progetto (
  id bigint generated by default as identity primary key,
  nome text not null check (btrim(nome) <> '')
);
create unique index if not exists tipi_progetto_nome_unico on public.tipi_progetto (lower(btrim(nome)));

alter table public.tipi_attivita enable row level security;
alter table public.tipi_progetto enable row level security;

drop policy if exists "tipi attivita: lettura" on public.tipi_attivita;
drop policy if exists "tipi attivita: solo admin scrive" on public.tipi_attivita;
create policy "tipi attivita: lettura" on public.tipi_attivita for select to authenticated using (true);
create policy "tipi attivita: solo admin scrive" on public.tipi_attivita for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "tipi progetto: lettura" on public.tipi_progetto;
drop policy if exists "tipi progetto: solo admin scrive" on public.tipi_progetto;
create policy "tipi progetto: lettura" on public.tipi_progetto for select to authenticated using (true);
create policy "tipi progetto: solo admin scrive" on public.tipi_progetto for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- tipi gia' proposti dall'app + quelli gia' usati nelle relazioni esistenti (senza doppioni)
insert into public.tipi_attivita (nome)
select distinct on (lower(btrim(n))) btrim(n)
from (
  select unnest(array['Accompagnamento','Battuta di zona','Escursione in grotta','Esplorazione/scavo','Fotografia',
                      'Gita Sezionale','Palestra','Ricerca scientifica','Rilievo','Uscita ricreativa']) as n
  union all select tipo_attivita from public.attivita
  union all select tipo_uscita from public.uscite_di_progetto
) x
where btrim(coalesce(n, '')) <> ''
order by lower(btrim(n)), btrim(n)
on conflict (lower(btrim(nome))) do nothing;

insert into public.tipi_progetto (nome)
select distinct on (lower(btrim(n))) btrim(n)
from (
  select unnest(array['Battuta di zona','Corso','Esplorazione/scavo','Fotografia','Palestra','Ricerca scientifica',
                      'Rilievo','Speleo-gita/postcorso','Stage']) as n
  union all select tipo_progetto from public.progetti
) x
where btrim(coalesce(n, '')) <> ''
order by lower(btrim(n)), btrim(n)
on conflict (lower(btrim(nome))) do nothing;

-- ---------------------------------------------------------------------
-- 3. Persone esterne (organizzatori e ospiti che non sono soci)
-- ---------------------------------------------------------------------
create table if not exists public.persone_esterne (
  id bigint generated by default as identity primary key,
  nome text not null check (btrim(nome) <> ''),
  creata_il timestamptz not null default now()
);
create unique index if not exists persone_esterne_nome_unico on public.persone_esterne (lower(btrim(nome)));

alter table public.persone_esterne enable row level security;
drop policy if exists "persone esterne: lettura" on public.persone_esterne;
drop policy if exists "persone esterne: solo admin scrive" on public.persone_esterne;
create policy "persone esterne: lettura" on public.persone_esterne for select to authenticated using (true);
create policy "persone esterne: solo admin scrive" on public.persone_esterne for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- nomi gia' usati finora come organizzatore od ospite (che non coincidono con un socio)
insert into public.persone_esterne (nome)
select distinct on (lower(btrim(n))) btrim(n)
from (
  select organizzatore as n from public.attivita
  union all select organizzatore from public.progetti
  union all select organizzatore from public.uscite_di_progetto
  union all select organizzatore from public.pianificazione
  union all select unnest(ospiti_partecipanti) from public.attivita
  union all select unnest(ospiti_partecipanti) from public.progetti
  union all select unnest(ospiti_partecipanti) from public.uscite_di_progetto
  union all select unnest(ospiti_partecipanti) from public.pianificazione
) x
where btrim(coalesce(n, '')) <> ''
  and not exists (select 1 from public.soci s where lower(btrim(s.label_socio)) = lower(btrim(x.n)))
order by lower(btrim(n)), btrim(n)
on conflict (lower(btrim(nome))) do nothing;

-- ogni nuovo nome libero (organizzatore o ospite) entra automaticamente nell'elenco
create or replace function private.registra_persone_esterne() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.persone_esterne (nome)
  select distinct on (lower(btrim(n))) btrim(n)
  from (
    select new.organizzatore as n
    union all select unnest(coalesce(new.ospiti_partecipanti, '{}'))
  ) x
  where btrim(coalesce(n, '')) <> ''
    and not exists (select 1 from public.soci s where lower(btrim(s.label_socio)) = lower(btrim(x.n)))
  order by lower(btrim(n)), btrim(n)
  on conflict (lower(btrim(nome))) do nothing;
  return null;
end;
$$;

drop trigger if exists trg_registra_persone on public.attivita;
drop trigger if exists trg_registra_persone on public.progetti;
drop trigger if exists trg_registra_persone on public.uscite_di_progetto;
drop trigger if exists trg_registra_persone on public.pianificazione;
create trigger trg_registra_persone after insert or update of organizzatore, ospiti_partecipanti
  on public.attivita for each row execute function private.registra_persone_esterne();
create trigger trg_registra_persone after insert or update of organizzatore, ospiti_partecipanti
  on public.progetti for each row execute function private.registra_persone_esterne();
create trigger trg_registra_persone after insert or update of organizzatore, ospiti_partecipanti
  on public.uscite_di_progetto for each row execute function private.registra_persone_esterne();
create trigger trg_registra_persone after insert or update of organizzatore, ospiti_partecipanti
  on public.pianificazione for each row execute function private.registra_persone_esterne();

-- rinomina una persona esterna; con p_aggiorna_storico = true cambia il nome anche nelle relazioni passate
create or replace function public.rinomina_persona_esterna(p_id bigint, p_nuovo text, p_aggiorna_storico boolean default false)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_vecchio text;
  v_nuovo text := btrim(coalesce(p_nuovo, ''));
  v_n integer := 0;
  v_r integer;
  t text;
begin
  if not (select private.is_admin()) then
    raise exception 'Operazione riservata agli amministratori';
  end if;
  select nome into v_vecchio from public.persone_esterne where id = p_id;
  if v_vecchio is null then raise exception 'Persona non trovata'; end if;
  if v_nuovo = '' then raise exception 'Il nome non può essere vuoto'; end if;
  if exists (select 1 from public.soci s where lower(btrim(s.label_socio)) = lower(v_nuovo)) then
    raise exception 'Questo nome coincide con quello di un socio';
  end if;
  if exists (select 1 from public.persone_esterne where id <> p_id and lower(btrim(nome)) = lower(v_nuovo)) then
    raise exception 'Nell''elenco esiste già una persona con questo nome';
  end if;

  update public.persone_esterne set nome = v_nuovo where id = p_id;

  if p_aggiorna_storico then
    foreach t in array array['attivita', 'progetti', 'uscite_di_progetto', 'pianificazione'] loop
      execute format(
        'update public.%1$I set organizzatore = $1 where lower(btrim(organizzatore)) = lower(btrim($2))', t)
        using v_nuovo, v_vecchio;
      get diagnostics v_r = row_count;
      v_n := v_n + v_r;
      execute format(
        'update public.%1$I set ospiti_partecipanti = array(
           select case when lower(btrim(e)) = lower(btrim($2)) then $1 else e end
           from unnest(ospiti_partecipanti) with ordinality as u(e, o) order by o)
         where exists (select 1 from unnest(ospiti_partecipanti) q where lower(btrim(q)) = lower(btrim($2)))', t)
        using v_nuovo, v_vecchio;
      get diagnostics v_r = row_count;
      v_n := v_n + v_r;
    end loop;
  end if;
  return v_n;
end;
$$;
revoke all on function public.rinomina_persona_esterna(bigint, text, boolean) from public, anon;
grant execute on function public.rinomina_persona_esterna(bigint, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Chi puo' modificare gli inserimenti
--    'tutti'  = ognuno puo' modificare/eliminare tutto (comportamento di sempre)
--    'propri' = ognuno modifica/elimina solo cio' che ha inserito (gli admin sempre tutto)
-- ---------------------------------------------------------------------
alter table public.configurazione_gruppo
  add column if not exists modifica_inserimenti text not null default 'tutti'
  check (modifica_inserimenti in ('tutti', 'propri'));

create or replace function private.mio_socio() returns integer
language sql stable security definer set search_path = ''
as $$
  select id_socio from public.profili_utenti where user_id = (select auth.uid());
$$;

-- vale per attivita' e progetti
create or replace function private.puo_modificare(p_proprietario integer) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select private.is_admin())
      or coalesce((select modifica_inserimenti from public.configurazione_gruppo where id = 1), 'tutti') = 'tutti'
      or (p_proprietario is not null and p_proprietario = (select private.mio_socio()));
$$;

-- vale per le uscite di progetto: in piu' puo' il referente del progetto
create or replace function private.puo_modificare_uscita(p_proprietario integer, p_progetto text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select private.puo_modificare(p_proprietario))
      or exists (
        select 1
        from public.progetti pr
        join public.soci s on s.id_socio = (select private.mio_socio())
        where pr.id_progetto = p_progetto
          and btrim(coalesce(pr.organizzatore, '')) <> ''
          and lower(btrim(pr.organizzatore)) = lower(btrim(s.label_socio))
      );
$$;

drop policy if exists "accesso utenti autenticati" on public.attivita;
drop policy if exists "attivita: lettura" on public.attivita;
drop policy if exists "attivita: inserimento" on public.attivita;
drop policy if exists "attivita: modifica" on public.attivita;
drop policy if exists "attivita: eliminazione" on public.attivita;
create policy "attivita: lettura" on public.attivita for select to authenticated using (true);
create policy "attivita: inserimento" on public.attivita for insert to authenticated with check (true);
create policy "attivita: modifica" on public.attivita for update to authenticated
  using ((select private.puo_modificare(id_socio))) with check ((select private.puo_modificare(id_socio)));
create policy "attivita: eliminazione" on public.attivita for delete to authenticated
  using ((select private.puo_modificare(id_socio)));

drop policy if exists "accesso utenti autenticati" on public.progetti;
drop policy if exists "progetti: lettura" on public.progetti;
drop policy if exists "progetti: inserimento" on public.progetti;
drop policy if exists "progetti: modifica" on public.progetti;
drop policy if exists "progetti: eliminazione" on public.progetti;
create policy "progetti: lettura" on public.progetti for select to authenticated using (true);
create policy "progetti: inserimento" on public.progetti for insert to authenticated with check (true);
create policy "progetti: modifica" on public.progetti for update to authenticated
  using ((select private.puo_modificare(id_socio))) with check ((select private.puo_modificare(id_socio)));
create policy "progetti: eliminazione" on public.progetti for delete to authenticated
  using ((select private.puo_modificare(id_socio)));

drop policy if exists "accesso utenti autenticati" on public.uscite_di_progetto;
drop policy if exists "uscite: lettura" on public.uscite_di_progetto;
drop policy if exists "uscite: inserimento" on public.uscite_di_progetto;
drop policy if exists "uscite: modifica" on public.uscite_di_progetto;
drop policy if exists "uscite: eliminazione" on public.uscite_di_progetto;
create policy "uscite: lettura" on public.uscite_di_progetto for select to authenticated using (true);
create policy "uscite: inserimento" on public.uscite_di_progetto for insert to authenticated with check (true);
create policy "uscite: modifica" on public.uscite_di_progetto for update to authenticated
  using ((select private.puo_modificare_uscita(id_socio, progetto_padre)))
  with check ((select private.puo_modificare_uscita(id_socio, progetto_padre)));
create policy "uscite: eliminazione" on public.uscite_di_progetto for delete to authenticated
  using ((select private.puo_modificare_uscita(id_socio, progetto_padre)));

-- ---------------------------------------------------------------------
-- 4b. Partecipanti del progetto: chiunque registri un'uscita puo' aggiornarli,
--     anche se il progetto e' di un altro (cambia solo l'elenco dei partecipanti)
-- ---------------------------------------------------------------------
create or replace function public.imposta_partecipanti_progetto(p_progetto text, p_partecipanti text[])
returns void
language plpgsql security definer set search_path = 'public', 'pg_temp'
as $$
begin
  if auth.uid() is null then
    raise exception 'Accesso non autorizzato';
  end if;
  update public.progetti set soci_partecipanti = coalesce(p_partecipanti, '{}') where id_progetto = p_progetto;
end;
$$;
revoke all on function public.imposta_partecipanti_progetto(text, text[]) from public, anon;
grant execute on function public.imposta_partecipanti_progetto(text, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Compilatore obbligatorio per le nuove attivita', progetti e uscite
--    (le righe gia' presenti senza compilatore restano com'e')
-- ---------------------------------------------------------------------
create or replace function private.forza_compilatore() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_socio integer;
begin
  if v_uid is null then
    return new;                       -- SQL Editor / servizio: nessun vincolo
  end if;

  -- eccezione interna (solo dentro la trasformazione di un'attivita', valida per la sola transazione)
  if current_setting('gic.consenti_compilatore', true) = 'si' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select id_socio into v_socio from public.profili_utenti where user_id = v_uid;
    if v_socio is null and tg_table_name in ('attivita', 'progetti', 'uscite_di_progetto') then
      raise exception 'Il tuo utente non è collegato a nessun socio, quindi non puoi registrare relazioni. Chiedi a un amministratore di collegarlo dalla scheda del socio.';
    end if;
    new.id_socio := v_socio;
  else
    new.id_socio := old.id_socio;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Commenti alle relazioni (attivita' e uscite di progetto)
-- ---------------------------------------------------------------------
create table if not exists public.commenti_relazioni (
  id bigint generated by default as identity primary key,
  id_attivita text references public.attivita(id_attivita) on update cascade on delete cascade,
  id_uscita text references public.uscite_di_progetto(id_uscita) on update cascade on delete cascade,
  user_id uuid not null default auth.uid(),
  id_socio integer references public.soci(id_socio) on delete set null,
  testo text not null check (btrim(testo) <> ''),
  creato_il timestamptz not null default now(),
  modificato_il timestamptz,
  constraint commento_una_relazione check (((id_attivita is not null)::int + (id_uscita is not null)::int) = 1)
);
create index if not exists commenti_relazioni_attivita on public.commenti_relazioni (id_attivita);
create index if not exists commenti_relazioni_uscita on public.commenti_relazioni (id_uscita);

alter table public.commenti_relazioni enable row level security;

-- puo' modificare un commento: l'autore, chi ha compilato la relazione, gli admin
create or replace function private.puo_modificare_commento(p_user uuid, p_attivita text, p_uscita text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select private.is_admin())
      or p_user = (select auth.uid())
      or (select private.mio_socio()) is not null and (select private.mio_socio()) = coalesce(
           (select a.id_socio from public.attivita a where a.id_attivita = p_attivita),
           (select u.id_socio from public.uscite_di_progetto u where u.id_uscita = p_uscita));
$$;

create or replace function private.prepara_commento() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if v_uid is not null then
      new.user_id := v_uid;
      new.id_socio := (select id_socio from public.profili_utenti where user_id = v_uid);
      if new.id_socio is null then
        raise exception 'Il tuo utente non è collegato a nessun socio, quindi non puoi scrivere commenti.';
      end if;
    end if;
    new.creato_il := now();
    new.modificato_il := null;
  else
    -- in modifica cambia solo il testo
    new.user_id := old.user_id;
    new.id_socio := old.id_socio;
    -- (unica eccezione: la trasformazione di un'attivita' in uscita sposta i commenti)
    if coalesce(current_setting('gic.consenti_compilatore', true), '') <> 'si' then
      new.id_attivita := old.id_attivita;
      new.id_uscita := old.id_uscita;
    end if;
    new.creato_il := old.creato_il;
    if new.testo is distinct from old.testo then new.modificato_il := now(); end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prepara_commento on public.commenti_relazioni;
create trigger trg_prepara_commento before insert or update on public.commenti_relazioni
  for each row execute function private.prepara_commento();

drop policy if exists "commenti: lettura" on public.commenti_relazioni;
drop policy if exists "commenti: inserimento" on public.commenti_relazioni;
drop policy if exists "commenti: modifica" on public.commenti_relazioni;
drop policy if exists "commenti: eliminazione" on public.commenti_relazioni;
create policy "commenti: lettura" on public.commenti_relazioni for select to authenticated using (true);
create policy "commenti: inserimento" on public.commenti_relazioni for insert to authenticated with check (true);
create policy "commenti: modifica" on public.commenti_relazioni for update to authenticated
  using ((select private.puo_modificare_commento(user_id, id_attivita, id_uscita)))
  with check ((select private.puo_modificare_commento(user_id, id_attivita, id_uscita)));
create policy "commenti: eliminazione" on public.commenti_relazioni for delete to authenticated
  using ((select private.puo_modificare_commento(user_id, id_attivita, id_uscita)));

-- ---------------------------------------------------------------------
-- 6b. Notifiche dei commenti: quali commenti ogni utente ha gia' letto.
--     Notifica = commento di un altro su una relazione che ho compilato io
--     o dove ho commentato anch'io.
-- ---------------------------------------------------------------------
create table if not exists public.commenti_letti (
  user_id uuid not null default auth.uid(),
  id_commento bigint not null references public.commenti_relazioni(id) on delete cascade,
  letto_il timestamptz not null default now(),
  primary key (user_id, id_commento)
);
alter table public.commenti_letti enable row level security;
drop policy if exists "commenti letti: solo i propri" on public.commenti_letti;
create policy "commenti letti: solo i propri" on public.commenti_letti for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.mie_notifiche()
returns table (
  id bigint, id_attivita text, id_uscita text, id_progetto text, autore text, testo text,
  creato_il timestamptz, letto boolean, relazione text, sulla_mia boolean
)
language sql stable security definer set search_path = ''
as $$
  with io as (select (select auth.uid()) as uid, (select private.mio_socio()) as socio)
  select c.id, c.id_attivita, c.id_uscita, u.progetto_padre, s.label_socio, c.testo, c.creato_il,
         exists (select 1 from public.commenti_letti l where l.id_commento = c.id and l.user_id = io.uid),
         case when a.id_attivita is not null
              then to_char(a.data_attivita, 'DD/MM/YYYY') || ' – ' || coalesce(nullif(btrim(a.topos_attivita), ''), nullif(btrim(a.tipo_attivita), ''), 'attività')
              else to_char(u.data_uscita, 'DD/MM/YYYY') || ' – ' || coalesce(nullif(btrim(p.topos_progetto), ''), 'progetto') || ' (uscita)'
         end,
         (io.socio is not null and coalesce(a.id_socio, u.id_socio) = io.socio)
  from public.commenti_relazioni c
  cross join io
  left join public.attivita a on a.id_attivita = c.id_attivita
  left join public.uscite_di_progetto u on u.id_uscita = c.id_uscita
  left join public.progetti p on p.id_progetto = u.progetto_padre
  left join public.soci s on s.id_socio = c.id_socio
  where io.uid is not null
    and c.user_id <> io.uid
    and (
      (io.socio is not null and coalesce(a.id_socio, u.id_socio) = io.socio)
      or exists (
        select 1 from public.commenti_relazioni m
        where m.user_id = io.uid
          and m.id_attivita is not distinct from c.id_attivita
          and m.id_uscita is not distinct from c.id_uscita)
    )
  order by c.creato_il desc
  limit 100;
$$;

-- segna come lette le notifiche indicate (o tutte, se non si indica nulla)
create or replace function public.segna_notifiche_lette(p_ids bigint[] default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.commenti_letti (user_id, id_commento)
  select (select auth.uid()), n.id
  from public.mie_notifiche() n
  where not n.letto and (p_ids is null or n.id = any(p_ids))
  on conflict do nothing;
$$;

revoke all on function public.mie_notifiche() from public, anon;
revoke all on function public.segna_notifiche_lette(bigint[]) from public, anon;
grant execute on function public.mie_notifiche() to authenticated;
grant execute on function public.segna_notifiche_lette(bigint[]) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Trasformazione di un'attivita' in uscita di progetto: ora rispetta
--    "chi puo' modificare" e porta con se' i commenti
-- ---------------------------------------------------------------------
create or replace function public.trasforma_attivita(p_id_attivita text, p_progetto text default null::text, p_titolo text default null::text, p_tipo text default null::text) returns text
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  a        public.attivita%rowtype;
  v_prog   text;
  v_usc    text := gen_random_uuid()::text;
  v_part   text[];
  v_p      text;
  v_trasf  text;
  t        record;
begin
  select * into a from public.attivita where id_attivita = p_id_attivita for update;
  if not found then
    raise exception 'Attività non trovata (forse già trasformata o eliminata).';
  end if;
  if auth.uid() is not null and not (select private.puo_modificare(a.id_socio)) then
    raise exception 'Puoi trasformare solo le attività che hai inserito tu. Rivolgiti a chi l''ha compilata o a un amministratore.';
  end if;

  perform set_config('gic.consenti_compilatore', 'si', true);

  if p_progetto is null then
    if coalesce(btrim(p_titolo), '') = '' then
      raise exception 'Il titolo del nuovo progetto è obbligatorio.';
    end if;
    v_prog := gen_random_uuid()::text;
    insert into public.progetti
      (id_progetto, data_compilazione, tipo_progetto, topos_progetto, descrizione_progetto,
       id_socio, organizzatore, soci_partecipanti, data_inizio_progetto, data_fine_progetto, chiuso, note)
    values
      (v_prog, current_date, nullif(btrim(coalesce(p_tipo, '')), ''), a.topos_attivita, btrim(p_titolo),
       a.id_socio, a.organizzatore, coalesce(a.soci_partecipanti, '{}'), a.data_attivita, null, false, null);
  else
    select pr.id_progetto, pr.soci_partecipanti into v_prog, v_part
      from public.progetti pr where pr.id_progetto = p_progetto for update;
    if not found then
      raise exception 'Progetto non trovato.';
    end if;
    v_part := coalesce(v_part, '{}');
    foreach v_p in array coalesce(a.soci_partecipanti, '{}') loop
      if btrim(v_p) <> '' and not exists (
           select 1 from unnest(v_part) q where lower(btrim(q)) = lower(btrim(v_p))) then
        v_part := v_part || v_p;
      end if;
    end loop;
    update public.progetti set soci_partecipanti = v_part where id_progetto = v_prog;
  end if;

  insert into public.uscite_di_progetto
  select (jsonb_populate_record(null::public.uscite_di_progetto,
           to_jsonb(a) || jsonb_build_object(
             'id_uscita',          v_usc,
             'progetto_padre',     v_prog,
             'data_uscita',        a.data_attivita,
             'tipo_uscita',        a.tipo_attivita,
             'topos_uscita',       a.topos_attivita,
             'descrizione_uscita', a.descrizione_attivita))).*;

  -- i commenti dell'attivita' passano alla nuova uscita
  update public.commenti_relazioni set id_uscita = v_usc, id_attivita = null where id_attivita = p_id_attivita;

  -- ogni trasferimento dell'attivita' diventa un trasferimento del progetto (stesso socio e magazziniere)
  for t in select * from public.trasferimento_materiale_attivita where id_attivita = p_id_attivita loop
    v_trasf := gen_random_uuid()::text;
    insert into public.trasferimento_materiale_progetto
      (id_trasferimento_materiale_progetto, id_progetto, id_magazziniere, id_socio)
    values (v_trasf, v_prog, t.id_magazziniere, t.id_socio);

    insert into public.dettaglio_trasferimento_progetti
      (id_trasferimento_materiale_progetto, data_trasferimento_materiale, ingresso_uscita,
       codice_articolo, pezzi_consegnati, pezzi_restituiti)
    select v_trasf, d.data_trasferimento_materiale, d.ingresso_uscita,
           d.codice_articolo, d.pezzi_consegnati, d.pezzi_restituiti
      from public.dettaglio_trasferimento_attivita d
     where d.id_trasferimento_materiale_attivita = t.id_trasferimento_materiale_attivita;
  end loop;

  delete from public.attivita where id_attivita = p_id_attivita;

  return v_prog;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Permessi di accesso alle nuove tabelle
-- ---------------------------------------------------------------------
grant select on public.versione_schema to authenticated;
grant select, insert, update, delete on public.tipi_attivita, public.tipi_progetto,
  public.persone_esterne, public.commenti_relazioni, public.commenti_letti to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on public.versione_schema, public.tipi_attivita, public.tipi_progetto,
  public.persone_esterne, public.commenti_relazioni, public.commenti_letti to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------
-- 9. Segno della versione del database
-- ---------------------------------------------------------------------
insert into public.versione_schema (id, versione, aggiornata_il) values (1, '1.4.0', now())
on conflict (id) do update set versione = excluded.versione, aggiornata_il = now();


-- =====================================================================
-- Accesso dell'API ai dati (serve anche se in Supabase l'opzione
-- "Grant API access to new tables automatically" e' disattivata).
-- La protezione vera e' data dalle policy RLS tabella per tabella.
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on public.configurazione_gruppo to anon;
revoke insert, update on public.backup_dati from authenticated;
-- la funzione gestione-utenze lavora come service_role: senza questi permessi la creazione delle utenze fallisce con errore 500
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- =====================================================================
-- Tipologie di articoli di uso comune (si possono modificare, aggiungere
-- o eliminare dalla pagina Tipologie articoli)
-- =====================================================================
insert into public.tipologia_materiale(codice_tipologia, tipologia) values ('NCRACC', 'Ancoraggio acciaio'), ('NCRACI', 'Ancoraggio acciaio inox'), ('NCRALL', 'Ancoraggio alluminio'), ('CRRFSS', 'Carrucola flange fisse'), ('DPICSC', 'Casco'), ('CRDDNM', 'Corda dinamica'), ('CRDSTT', 'Corda statica'), ('CDNKVL', 'Cordino in kevlar'), ('DPICRL', 'Croll'), ('DPIDSC', 'Discensore'), ('FTTNYL', 'Fettuccia in nylon'), ('DPIFRN', 'Freno discensore'), ('DPIMBR', 'Imbrago'), ('DPILNG', 'Longe'), ('DPIMNG', 'Maniglia'), ('MSCACC', 'Moschettone acciaio'), ('MSCALL', 'Moschettone alluminio'), ('DPIPDL', 'Pedale'), ('SCCTBL', 'Sacco tubolare')
on conflict (codice_tipologia) do nothing;

-- Verifica finale
select 'OK: installazione completata' as esito,
       (select count(*) from pg_tables where schemaname = 'public') as tabelle;
