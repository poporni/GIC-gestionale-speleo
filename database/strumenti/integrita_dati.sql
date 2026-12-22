-- =====================================================================
-- Gestionale Speleo - VERIFICA DI INTEGRITA' DEI DATI
-- Sola lettura: non modifica nulla. Si puo' lanciare quando si vuole
-- (consigliato: prima e dopo ogni collaudo, dopo ogni modifica al database
-- e prima di ogni backup importante).
--
-- Come si usa: incolla TUTTO nel SQL Editor di Supabase, "Run" (se chiede
-- la modalita' RLS, scegli "Run without RLS"). Il risultato e' una tabella:
--   esito ERRORE        = dati incoerenti da correggere
--   esito AVVISO        = cosa strana, da guardare (non per forza un errore)
--   esito INFO          = informazione utile, nessuna azione obbligatoria
--   esito NON ESEGUITO  = il controllo non e' potuto partire (colonna o tabella
--                         mancante: di solito manca uno script SQL da eseguire)
--   esito OK            = tutto a posto
-- Guarda prima le righe che NON sono OK. La colonna "esempio" mostra i
-- primi casi trovati.
-- =====================================================================

create temp table _chk (gruppo text, controllo text, gravita text, n bigint, esempio text);

create or replace function pg_temp.chk(g text, c text, grav text, q text)
returns void language plpgsql as $f$
declare n bigint; es text;
begin
  execute 'select count(*), left(string_agg(x, ''; ''), 300) from (' || q || ') t(x)' into n, es;
  insert into _chk values (g, c, grav, n, es);
exception when others then
  insert into _chk values (g, c, grav, -1, 'NON ESEGUITO: ' || sqlerrm);
end $f$;

-- vista di appoggio: partecipanti di tutte le tabelle
do $$ begin
  begin
    execute $v$
      create temp view _p as
        select 'attivita' t, id_attivita::text id, id_partecipanti ids, ospiti_partecipanti o, soci_partecipanti c from public.attivita
        union all select 'uscite', id_uscita::text, id_partecipanti, ospiti_partecipanti, soci_partecipanti from public.uscite_di_progetto
        union all select 'progetti', id_progetto::text, id_partecipanti, ospiti_partecipanti, soci_partecipanti from public.progetti
        union all select 'pianificazione', id_pianificazione::text, id_partecipanti, ospiti_partecipanti, soci_partecipanti from public.pianificazione
    $v$;
  exception when others then
    insert into _chk values ('Partecipanti', 'Preparazione controlli', 'ERRORE', -1, 'NON ESEGUITO: ' || sqlerrm);
    create temp view _p as select null::text t, null::text id, null::int[] ids, null::text[] o, null::text[] c where false;
  end;
end $$;

-- ================= SOCI E PERIODI DI ATTIVITA' =================
select pg_temp.chk('Soci','Etichette duplicate (stesso Cognome, Nome)','ERRORE',
  $q$select lower(btrim(label_socio)) from public.soci group by 1 having count(*)>1$q$);
select pg_temp.chk('Soci','Soci senza nome o senza cognome','AVVISO',
  $q$select 'id '||id_socio from public.soci where coalesce(btrim(nome),'')='' or coalesce(btrim(cognome),'')=''$q$);
select pg_temp.chk('Soci','Soci senza anno di associazione','INFO',
  $q$select label_socio from public.soci where anno_di_associazione is null$q$);
select pg_temp.chk('Soci','Socio attivo senza periodo di attivita'' in corso','ERRORE',
  $q$select s.label_socio from public.soci s where s.attivo and not exists (select 1 from public.soci_periodi_attivita p where p.id_socio=s.id_socio and p.anno_fine is null)$q$);
select pg_temp.chk('Soci','Socio non attivo con periodo ancora in corso','ERRORE',
  $q$select s.label_socio from public.soci s where not s.attivo and exists (select 1 from public.soci_periodi_attivita p where p.id_socio=s.id_socio and p.anno_fine is null)$q$);
select pg_temp.chk('Soci','Periodi di attivita'' sovrapposti','ERRORE',
  $q$select s.label_socio from public.soci_periodi_attivita a join public.soci_periodi_attivita b on a.id_socio=b.id_socio and a.id_periodo<b.id_periodo and a.anno_inizio<=coalesce(b.anno_fine,9999) and b.anno_inizio<=coalesce(a.anno_fine,9999) join public.soci s on s.id_socio=a.id_socio$q$);
select pg_temp.chk('Soci','Periodo che inizia prima dell''anno di associazione','ERRORE',
  $q$select s.label_socio||' ('||p.anno_inizio||' < '||s.anno_di_associazione||')' from public.soci s join public.soci_periodi_attivita p on p.id_socio=s.id_socio where s.anno_di_associazione is not null and p.anno_inizio<s.anno_di_associazione$q$);
select pg_temp.chk('Soci','Periodo con anno di fine prima dell''inizio','ERRORE',
  $q$select 'periodo '||id_periodo from public.soci_periodi_attivita where anno_fine is not null and anno_fine<anno_inizio$q$);
select pg_temp.chk('Soci','Soci senza alcun periodo di attivita''','AVVISO',
  $q$select s.label_socio from public.soci s where not exists (select 1 from public.soci_periodi_attivita p where p.id_socio=s.id_socio)$q$);
select pg_temp.chk('Soci','Periodi marcati "provvisorio" (anno stimato da verificare)','INFO',
  $q$select s.label_socio||' '||p.anno_inizio from public.soci_periodi_attivita p join public.soci s using (id_socio) where p.provvisorio$q$);

-- ================= PARTECIPANTI =================
select pg_temp.chk('Partecipanti','ID di soci che non esistono','ERRORE',
  $q$select t||' '||id from _p, unnest(ids) i where not exists (select 1 from public.soci s where s.id_socio=i)$q$);
select pg_temp.chk('Partecipanti','Stesso socio ripetuto due volte nella stessa riga','ERRORE',
  $q$select t||' '||id from _p where cardinality(ids) <> (select count(distinct x) from unnest(ids) x)$q$);
select pg_temp.chk('Partecipanti','Elenco nomi non allineato agli ID (soci + ospiti)','ERRORE',
  $q$select t||' '||id from _p where c is distinct from (coalesce((select array_agg(s.label_socio order by o.ord) from unnest(ids) with ordinality o(i,ord) join public.soci s on s.id_socio=o.i),'{}'::text[]) || coalesce(o,'{}'::text[]))$q$);
select pg_temp.chk('Partecipanti','Ospite con lo stesso nome di un socio (da trasformare in socio)','AVVISO',
  $q$select t||' '||id||': '||g from _p, unnest(o) g where exists (select 1 from public.soci s where lower(btrim(s.label_socio))=lower(btrim(g)))$q$);
select pg_temp.chk('Partecipanti','Righe senza alcun partecipante (attivita'' e uscite)','INFO',
  $q$select t||' '||id from _p where t in ('attivita','uscite') and cardinality(c)=0$q$);

-- ================= COMPILATORE E COLLEGAMENTI =================
select pg_temp.chk('Collegamenti','Attivita'' senza socio compilatore','AVVISO',
  $q$select id_attivita from public.attivita where id_socio is null$q$);
select pg_temp.chk('Collegamenti','Uscite di progetto senza socio compilatore','AVVISO',
  $q$select id_uscita from public.uscite_di_progetto where id_socio is null$q$);
select pg_temp.chk('Collegamenti','Uscite senza progetto','ERRORE',
  $q$select id_uscita from public.uscite_di_progetto where progetto_padre is null$q$);
select pg_temp.chk('Collegamenti','Progetti senza socio compilatore','AVVISO',
  $q$select id_progetto from public.progetti where id_socio is null$q$);
select pg_temp.chk('Collegamenti','Pianificazione: progetto collegato inesistente','ERRORE',
  $q$select pi.id_pianificazione from public.pianificazione pi where pi.id_progetto is not null and not exists (select 1 from public.progetti p where p.id_progetto=pi.id_progetto)$q$);

-- ================= DATE =================
select pg_temp.chk('Date','Attivita'' senza data','ERRORE',
  $q$select id_attivita from public.attivita where data_attivita is null$q$);
select pg_temp.chk('Date','Uscite senza data','ERRORE',
  $q$select id_uscita from public.uscite_di_progetto where data_uscita is null$q$);
select pg_temp.chk('Date','Attivita'' o uscite con data oltre 1 anno nel futuro','AVVISO',
  $q$select 'attivita '||id_attivita from public.attivita where data_attivita>current_date+365 union all select 'uscita '||id_uscita from public.uscite_di_progetto where data_uscita>current_date+365$q$);
select pg_temp.chk('Date','Attivita'' o uscite prima del 1980 (anno probabilmente sbagliato)','AVVISO',
  $q$select 'attivita '||id_attivita from public.attivita where data_attivita<'1980-01-01' union all select 'uscita '||id_uscita from public.uscite_di_progetto where data_uscita<'1980-01-01'$q$);
select pg_temp.chk('Date','Progetto che finisce prima di iniziare','ERRORE',
  $q$select id_progetto from public.progetti where data_fine_progetto<data_inizio_progetto$q$);
select pg_temp.chk('Date','Uscita con data precedente all''inizio del progetto','AVVISO',
  $q$select u.id_uscita from public.uscite_di_progetto u join public.progetti p on p.id_progetto=u.progetto_padre where u.data_uscita<p.data_inizio_progetto$q$);
select pg_temp.chk('Date','Progetti chiusi senza data di fine','INFO',
  $q$select id_progetto from public.progetti where chiuso and data_fine_progetto is null$q$);
select pg_temp.chk('Date','Pianificazione: fine prima dell''inizio','ERRORE',
  $q$select id_pianificazione from public.pianificazione where data_fine<data_inizio$q$);
select pg_temp.chk('Date','Pianificazione "programmata" con data gia'' passata (da registrare)','INFO',
  $q$select id_pianificazione from public.pianificazione where stato='programmata' and coalesce(data_fine,data_inizio)<current_date$q$);

-- ================= MAGAZZINO =================
select pg_temp.chk('Magazzino','Articoli con giacenza negativa','ERRORE',
  $q$select m.codice_articolo||' ('||(coalesce((select sum(numero_per_giacenza) from public.carico_scarico_magazzino c where c.codice_articolo=m.codice_articolo),0)
       - coalesce((select sum(numero_per_in_giro) from public.dettaglio_trasferimento_progetti d where d.codice_articolo=m.codice_articolo),0)
       - coalesce((select sum(numero_per_in_giro) from public.dettaglio_trasferimento_attivita d where d.codice_articolo=m.codice_articolo),0))||')'
     from public.materiale m
     where (coalesce((select sum(numero_per_giacenza) from public.carico_scarico_magazzino c where c.codice_articolo=m.codice_articolo),0)
       - coalesce((select sum(numero_per_in_giro) from public.dettaglio_trasferimento_progetti d where d.codice_articolo=m.codice_articolo),0)
       - coalesce((select sum(numero_per_in_giro) from public.dettaglio_trasferimento_attivita d where d.codice_articolo=m.codice_articolo),0)) < 0$q$);
select pg_temp.chk('Magazzino','Materiale riconsegnato da un progetto piu'' di quanto consegnato','ERRORE',
  $q$select t.id_progetto||' '||d.codice_articolo from public.dettaglio_trasferimento_progetti d join public.trasferimento_materiale_progetto t on t.id_trasferimento_materiale_progetto=d.id_trasferimento_materiale_progetto group by t.id_progetto, d.codice_articolo having sum(d.numero_per_in_giro)<0$q$);
select pg_temp.chk('Magazzino','Materiale riconsegnato da un''attivita'' piu'' di quanto consegnato','ERRORE',
  $q$select t.id_attivita||' '||d.codice_articolo from public.dettaglio_trasferimento_attivita d join public.trasferimento_materiale_attivita t on t.id_trasferimento_materiale_attivita=d.id_trasferimento_materiale_attivita group by t.id_attivita, d.codice_articolo having sum(d.numero_per_in_giro)<0$q$);
select pg_temp.chk('Magazzino','Movimenti con quantita'' zero o negativa','AVVISO',
  $q$select 'carico/scarico '||id_carico_scarico_materiale from public.carico_scarico_magazzino where (carico_scarico='Carico' and coalesce(pezzi_nuovi,0)<=0) or (carico_scarico='Scarico' and coalesce(pezzi_rottamati,0)<=0)
     union all select 'dettaglio progetto '||id_dettaglio_progetto from public.dettaglio_trasferimento_progetti where (ingresso_uscita='Consegna' and coalesce(pezzi_consegnati,0)<=0) or (ingresso_uscita='Riconsegna' and coalesce(pezzi_restituiti,0)<=0)
     union all select 'dettaglio attivita '||id_dettaglio_attivita from public.dettaglio_trasferimento_attivita where (ingresso_uscita='Consegna' and coalesce(pezzi_consegnati,0)<=0) or (ingresso_uscita='Riconsegna' and coalesce(pezzi_restituiti,0)<=0)$q$);
select pg_temp.chk('Magazzino','Movimenti senza data','AVVISO',
  $q$select id_carico_scarico_materiale from public.carico_scarico_magazzino where (carico_scarico='Carico' and data_carico is null) or (carico_scarico='Scarico' and data_scarico is null)$q$);
select pg_temp.chk('Magazzino','Articoli rottamati ancora presenti (in magazzino o in giro)','AVVISO',
  $q$select m.codice_articolo from public.materiale m where m.rottamato and (coalesce((select sum(numero_per_giacenza) from public.carico_scarico_magazzino c where c.codice_articolo=m.codice_articolo),0) <> 0)$q$);
select pg_temp.chk('Magazzino','Articoli senza tipologia','AVVISO',
  $q$select codice_articolo from public.materiale where codice_tipologia is null$q$);
select pg_temp.chk('Magazzino','Trasferimenti senza nessuna riga di dettaglio','AVVISO',
  $q$select t.id_trasferimento_materiale_progetto from public.trasferimento_materiale_progetto t where not exists (select 1 from public.dettaglio_trasferimento_progetti d where d.id_trasferimento_materiale_progetto=t.id_trasferimento_materiale_progetto)$q$);
select pg_temp.chk('Magazzino','Materiale ancora in giro su progetti chiusi','AVVISO',
  $q$select p.id_progetto||' '||d.codice_articolo from public.dettaglio_trasferimento_progetti d join public.trasferimento_materiale_progetto t using (id_trasferimento_materiale_progetto) join public.progetti p on p.id_progetto=t.id_progetto where p.chiuso group by p.id_progetto, d.codice_articolo having sum(d.numero_per_in_giro)>0$q$);

-- ================= UTENTI E PERMESSI =================
select pg_temp.chk('Utenti','Nessun amministratore presente','ERRORE',
  $q$select 'manca un admin' where not exists (select 1 from public.profili_utenti where ruolo='admin')$q$);
select pg_temp.chk('Utenti','Utenti di accesso senza profilo','AVVISO',
  $q$select u.email from auth.users u where not exists (select 1 from public.profili_utenti p where p.user_id=u.id)$q$);
select pg_temp.chk('Utenti','Profili senza utente di accesso','ERRORE',
  $q$select p.user_id::text from public.profili_utenti p where not exists (select 1 from auth.users u where u.id=p.user_id)$q$);
select pg_temp.chk('Utenti','Utenti non collegati a nessun socio','INFO',
  $q$select u.email from public.profili_utenti p join auth.users u on u.id=p.user_id where p.id_socio is null$q$);
select pg_temp.chk('Utenti','Utenti collegati a un socio non attivo','AVVISO',
  $q$select u.email from public.profili_utenti p join auth.users u on u.id=p.user_id join public.soci s on s.id_socio=p.id_socio where not s.attivo$q$);
select pg_temp.chk('Utenti','Numero di amministratori (informativo)','INFO',
  $q$select count(*)::text from public.profili_utenti where ruolo='admin'$q$);
select pg_temp.chk('Utenti','Impostazioni del gruppo: deve esserci una sola riga','ERRORE',
  $q$select 'righe: '||count(*) from public.configurazione_gruppo having count(*)<>1$q$);
select pg_temp.chk('Utenti','Permessi del magazzino configurati','ERRORE',
  $q$select 'tabella vuota' where not exists (select 1 from public.configurazione_permessi)$q$);

-- ================= STRUTTURA E SICUREZZA =================
select pg_temp.chk('Sicurezza','Tabelle senza protezione RLS','ERRORE',
  $q$select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity$q$);
select pg_temp.chk('Sicurezza','Tabelle con RLS ma senza alcuna regola (nessuno puo'' leggerle)','AVVISO',
  $q$select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity and not exists (select 1 from pg_policy p where p.polrelid=c.oid)$q$);
select pg_temp.chk('Sicurezza','Regole leggibili anche da chi non ha fatto login (escluse le impostazioni del gruppo)','ERRORE',
  $q$select tablename||': '||policyname from pg_policies where schemaname='public' and tablename<>'configurazione_gruppo' and ('anon'=any(roles) or 'public'=any(roles))$q$);
select pg_temp.chk('Sicurezza','Viste senza security_invoker (aggirano la RLS)','ERRORE',
  $q$select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='v' and not coalesce('security_invoker=true' = any(c.reloptions) or 'security_invoker=on' = any(c.reloptions), false)$q$);
select pg_temp.chk('Sicurezza','Funzioni "security definer" senza search_path fissato','AVVISO',
  $q$select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) cfg where cfg like 'search_path=%')$q$);
select pg_temp.chk('Sicurezza','Trigger attesi mancanti','ERRORE',
  $q$select e.trg||' su '||e.tab from (values ('sync_partecipanti','attivita'),('sync_partecipanti','uscite_di_progetto'),('sync_partecipanti','progetti'),('sync_partecipanti','pianificazione'),('soci_rinominato','soci'),('socio_partecipante_protetto','soci'),('periodo_dopo_associazione','soci_periodi_attivita'),('associazione_prima_periodi','soci'),('tipologia_protetta','tipologia_materiale'),('articolo_protetto','materiale'),('in_giro_trasferimento_attivita','trasferimento_materiale_attivita'),('soci_senza_anno_non_attivo','soci')) e(trg,tab)
      where not exists (select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgname=e.trg and c.relname=e.tab and not t.tgisinternal)$q$);
select pg_temp.chk('Sicurezza','Area file "logo-gruppo" mancante','AVVISO',
  $q$select 'manca' where not exists (select 1 from storage.buckets where id='logo-gruppo')$q$);

select pg_temp.chk('Struttura','Versione del database (deve essere 1.4.0 o successiva)','INFO',
  $q$select versione from public.versione_schema$q$);
select pg_temp.chk('Struttura','Commenti senza relazione','ERRORE',
  $q$select id::text from public.commenti_relazioni where id_attivita is null and id_uscita is null$q$);

-- ================= RISULTATO =================
select
  case when n < 0 then 'NON ESEGUITO' when n = 0 then 'OK' else gravita end as esito,
  gruppo, controllo,
  case when n < 0 then null else n end as quanti,
  esempio
from _chk
order by case when n < 0 then 1 when n = 0 then 5 else case gravita when 'ERRORE' then 0 when 'AVVISO' then 2 else 3 end end,
         gruppo, controllo;
