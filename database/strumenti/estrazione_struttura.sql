-- =====================================================================
-- Gestionale Speleo - ESTRAZIONE DELLA STRUTTURA DEL DATABASE (per verifiche e segnalazioni di problemi)
-- Sola lettura. NON estrae dati personali: solo struttura (tabelle, colonne,
-- regole, funzioni, trigger, viste) e due piccole tabelle di impostazioni
-- (permessi e colori). Nessun nome, email o dato dei soci.
--
-- Come si usa:
--  1. Incolla TUTTO nel SQL Editor di Supabase e premi Run
--     (se chiede la modalita' RLS: "Run without RLS").
--  2. Il risultato e' UNA sola riga con UNA sola cella "struttura".
--     Clicca sulla cella, copia tutto il contenuto (Copy / Ctrl+C) e incollalo
--     in un file di testo "struttura.json", poi allegamelo in chat.
--     (In alternativa: bottone "Download CSV" sopra i risultati e mi mandi il file.)
-- =====================================================================
select jsonb_pretty(jsonb_build_object(
  'versione_postgres', (select version()),
  'tabelle', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabella', c.relname, 'rls', c.relrowsecurity, 'rls_forzata', c.relforcerowsecurity,
      'tipo', c.relkind, 'opzioni', c.reloptions) order by c.relname), '[]')
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','v','m','p')),
  'colonne', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabella', table_name, 'colonna', column_name, 'tipo', data_type, 'udt', udt_name,
      'nullable', is_nullable, 'default', column_default, 'generata', generation_expression,
      'identita', case when is_identity = 'YES' then identity_generation end)
      order by table_name, ordinal_position), '[]')
    from information_schema.columns where table_schema='public'),
  'vincoli', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabella', cl.relname, 'nome', co.conname, 'tipo', co.contype,
      'definizione', pg_get_constraintdef(co.oid)) order by cl.relname, co.conname), '[]')
    from pg_constraint co join pg_class cl on cl.oid=co.conrelid join pg_namespace n on n.oid=cl.relnamespace
    where n.nspname='public'),
  'indici', (
    select coalesce(jsonb_agg(jsonb_build_object('tabella', tablename, 'definizione', indexdef) order by tablename, indexname), '[]')
    from pg_indexes where schemaname='public'),
  'policy_rls', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', schemaname, 'tabella', tablename, 'nome', policyname, 'comando', cmd,
      'ruoli', roles, 'using', qual, 'with_check', with_check) order by schemaname, tablename, policyname), '[]')
    from pg_policies where schemaname in ('public','storage')),
  'trigger', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabella', c.relname, 'nome', t.tgname, 'definizione', pg_get_triggerdef(t.oid)) order by c.relname, t.tgname), '[]')
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and not t.tgisinternal),
  'funzioni', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'nome', p.proname, 'security_definer', p.prosecdef,
      'config', p.proconfig, 'definizione', pg_get_functiondef(p.oid)) order by n.nspname, p.proname), '[]')
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','private') and p.prokind in ('f','p')),
  'viste', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'vista', c.relname, 'opzioni', c.reloptions, 'definizione', pg_get_viewdef(c.oid, true)) order by c.relname), '[]')
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('v','m')),
  'permessi_tabelle', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabella', table_name, 'ruolo', grantee, 'privilegi', privs) order by table_name, grantee), '[]')
    from (select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) privs
          from information_schema.role_table_grants
          where table_schema='public' and grantee in ('anon','authenticated')
          group by table_name, grantee) g),
  'permessi_funzioni', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'funzione', p.proname,
      'anon_esegue', has_function_privilege('anon', p.oid, 'execute'),
      'authenticated_esegue', has_function_privilege('authenticated', p.oid, 'execute')) order by n.nspname, p.proname), '[]')
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private')),
  'storage_bucket', (
    select coalesce(jsonb_agg(to_jsonb(b)), '[]')
    from storage.buckets b),
  'impostazioni_permessi', (
    select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.configurazione_permessi p),
  'impostazioni_gruppo', (
    select coalesce(jsonb_agg(to_jsonb(g)), '[]') from public.configurazione_gruppo g),
  'conteggi', jsonb_build_object(
    'soci', (select count(*) from public.soci),
    'utenti', (select count(*) from public.profili_utenti),
    'admin', (select count(*) from public.profili_utenti where ruolo='admin'),
    'magazzinieri', (select count(*) from public.magazzinieri))
)) as struttura;
