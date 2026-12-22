-- =====================================================================
-- RIPRISTINO / MIGRAZIONE DEI DATI DA UN FILE DI BACKUP
-- Carica in un progetto Supabase i dati di un file creato da
-- Configurazione -> Backup dei dati (backup_*.json).
--
-- PRIMA: nel progetto di destinazione devono essere gia' stati eseguiti
--        001_installazione.sql e 002_primo_admin.sql.
-- ATTENZIONE: i dati gia' presenti nelle tabelle di destinazione
--        (soci, attivita', magazzino, ecc.) vengono SOSTITUITI.
--
-- COME SI USA
--  1) Apri il file .json con un editor di testo (Blocco note), seleziona
--     tutto e copia.
--  2) Qui sotto, al posto della riga  >>> INCOLLA QUI IL CONTENUTO DEL FILE <<<
--     incolla il contenuto (deve restare tra i due simboli  $json$ ).
--  3) Esegui tutto con Run. Alla fine compare il riepilogo delle righe.
--
-- NON vengono trasferiti: utenti e password (Authentication), profili
-- utente (si ricreano dalla pagina Soci) e i loghi (si ricaricano da
-- Configurazione). Si mantengono il nome del gruppo e i colori.
-- =====================================================================
do $ripristino$
declare
  f jsonb := $json$
>>> INCOLLA QUI IL CONTENUTO DEL FILE <<<
$json$::jsonb;
  t jsonb;
  tab text;
  cols text;
  seq text;
  col text;
  righe int;
  -- tabelle dei dati (l'ordine non conta: i controlli sono sospesi durante il caricamento)
  elenco text[] := array[
    'tipologia_materiale','soci','soci_riservati','soci_periodi_attivita','magazzinieri',
    'materiale','carico_scarico_magazzino','attivita','progetti','uscite_di_progetto',
    'trasferimento_materiale_attivita','dettaglio_trasferimento_attivita',
    'trasferimento_materiale_progetto','dettaglio_trasferimento_progetti',
    'pianificazione','pianificazione_materiale'];
  -- tabelle della 1.4.0: si caricano solo se il file di backup le contiene (un backup piu' vecchio non le ha)
  nuove text[] := array['tipi_attivita','tipi_progetto','persone_esterne','commenti_relazioni','commenti_letti'];
  n text;
begin
  if f->>'formato' is distinct from 'gestionale-speleo-backup' then
    raise exception 'Il testo incollato non e'' un file di backup di Gestionale Speleo';
  end if;
  t := f->'tabelle';
  foreach n in array nuove loop
    if t ? n then elenco := elenco || n; end if;
  end loop;

  -- sospende i controlli automatici (trigger) durante il caricamento: i dati arrivano gia' completi
  foreach tab in array elenco loop
    execute format('alter table public.%I disable trigger user', tab);
  end loop;

  -- i profili utente restano, ma si scollegano dai soci (si ricollegano a fine lavoro)
  update public.profili_utenti set id_socio = null;

  -- svuota in ordine inverso, poi carica
  for i in reverse array_length(elenco,1)..1 loop
    execute format('delete from public.%I', elenco[i]);
  end loop;

  foreach tab in array elenco loop
    select string_agg(format('%I', column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
    where table_schema = 'public' and table_name = tab and is_generated = 'NEVER';
    righe := coalesce(jsonb_array_length(t -> tab), 0);
    if righe > 0 then
      execute format(
        'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, $1)',
        tab, cols) using (t -> tab);
    end if;
    -- riallinea i contatori automatici (soci, magazzinieri, periodi)
    for seq, col in
      select pg_get_serial_sequence(format('public.%I', tab), column_name), column_name
      from information_schema.columns
      where table_schema = 'public' and table_name = tab
        and (is_identity = 'YES' or column_default like 'nextval%')
    loop
      if seq is not null then
        execute format('select setval(%L, coalesce((select max(%I) from public.%I), 0) + 1, false)', seq, col, tab);
      end if;
    end loop;
  end loop;

  -- configurazione: si copiano nome del gruppo, colori e permessi; i loghi si ricaricano a mano
  if t ? 'configurazione_gruppo' and jsonb_array_length(t->'configurazione_gruppo') > 0 then
    update public.configurazione_gruppo c set
      nome_gruppo = coalesce(r.nome_gruppo, c.nome_gruppo),
      colore_giallo_logo = coalesce(r.colore_giallo_logo, c.colore_giallo_logo),
      colore_giallo_sfondo = coalesce(r.colore_giallo_sfondo, c.colore_giallo_sfondo),
      colore_blu_logo = coalesce(r.colore_blu_logo, c.colore_blu_logo),
      colore_blu_sfondo = coalesce(r.colore_blu_sfondo, c.colore_blu_sfondo),
      pagina_soci_utenti = coalesce(r.pagina_soci_utenti, c.pagina_soci_utenti),
      contatti_soci_utenti = coalesce(r.contatti_soci_utenti, c.contatti_soci_utenti),
      modifica_inserimenti = coalesce(r.modifica_inserimenti, c.modifica_inserimenti)
    from jsonb_populate_recordset(null::public.configurazione_gruppo, t->'configurazione_gruppo') r
    where c.id = 1 and r.id = 1;
  end if;
  foreach tab in array elenco loop
    execute format('alter table public.%I enable trigger user', tab);
  end loop;

  if t ? 'configurazione_permessi' then
    update public.configurazione_permessi c set livello = r.livello
    from jsonb_populate_recordset(null::public.configurazione_permessi, t->'configurazione_permessi') r
    where c.chiave = r.chiave;
  end if;
end
$ripristino$;

-- riepilogo (confrontalo con il file di origine)
select 'soci' as tabella, count(*) as righe from public.soci
union all select 'attivita', count(*) from public.attivita
union all select 'progetti', count(*) from public.progetti
union all select 'uscite_di_progetto', count(*) from public.uscite_di_progetto
union all select 'articoli', count(*) from public.materiale
union all select 'carichi/scarichi', count(*) from public.carico_scarico_magazzino
union all select 'pianificazione', count(*) from public.pianificazione
union all select 'commenti', count(*) from public.commenti_relazioni
order by 1;
