# Backup e ripristino dei dati

## Cosa viene salvato
«Crea backup e scarica» (Configurazione → Backup dei dati) salva **tutte le tabelle dell'app**: soci (compresi i dati riservati), attività, progetti, magazzino, pianificazione, configurazione, profili utente, elenchi dei tipi, persone esterne e commenti. Non salva i loghi (si ricaricano da Configurazione) né le password: quelle stanno in Supabase Authentication.

Una copia resta nel database (si conservano le ultime 10) e una si scarica come file `.json` sul tuo computer.

## Quando farlo
- dopo ogni modifica importante (importazioni, cambi di anno, aggiornamenti dell'app);
- a fine anno;
- almeno una volta al mese: l'app avvisa se l'ultima copia è più vecchia di 30 giorni.

## Dove tenere il file
Il file contiene dati personali dei soci: tienilo in una cartella protetta, non su servizi condivisi e non allegarlo a email. Una copia dentro lo stesso progetto protegge dagli errori (cancellazioni o modifiche sbagliate) ma non se il progetto Supabase viene perso: per questo serve anche il file scaricato.

## Ripristino
Il ripristino **non è automatico**: sovrascrivere i dati per sbaglio sarebbe peggio del problema. Si fa dal SQL Editor di Supabase, con calma, e conviene farlo assistiti.

Prima di ripristinare qualunque cosa: crea un nuovo backup dello stato attuale.

**Esempio: ricostruire una sola tabella da una copia presente nel database** (qui `soci_periodi_attivita`, dalla copia numero 5):

```sql
-- 1) guarda cosa contiene la copia (numero di righe per tabella)
select t.key as tabella, jsonb_array_length(t.value) as righe
from public.backup_dati b, jsonb_each(b.contenuto) t
where b.id = 5
order by 1;

-- 2) confronta con lo stato attuale e, solo se serve, ripristina:
--    ATTENZIONE: cancella la tabella e la ricarica dalla copia
begin;
alter table public.soci_periodi_attivita disable trigger user;   -- sospende i controlli dell'app durante il caricamento
delete from public.soci_periodi_attivita;
insert into public.soci_periodi_attivita
select * from jsonb_populate_recordset(
  null::public.soci_periodi_attivita,
  (select contenuto -> 'soci_periodi_attivita' from public.backup_dati where id = 5));
alter table public.soci_periodi_attivita enable trigger user;
commit;
```

Le tabelle sono collegate tra loro (soci, partecipanti, trasferimenti di materiale): ripristinarne una sola può lasciare incoerenze. Dopo ogni ripristino esegui `database/strumenti/integrita_dati.sql` e controlla che non ci siano righe ERRORE.

**Ripristino da un file scaricato** (database perso): si crea un nuovo progetto con `database/001_installazione.sql` e si carica il file con lo script `database/strumenti/ripristino_da_backup.sql`. Istruzioni complete in `docs/MIGRAZIONE.md`.

## Evitare la pausa del progetto
Vedi la guida di avvio, sezione 12: l'automazione `.github/workflows/mantieni-attivo.yml` fa due richieste a settimana al database.
