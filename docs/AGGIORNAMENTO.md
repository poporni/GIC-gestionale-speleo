# Aggiornare l'app

Ogni nuova versione dell'app può richiedere anche un aggiornamento del database. Il `CHANGELOG.md` dice se è necessario. Dalla 1.4.0 l'app controlla da sola: se il database non è aggiornato, l'amministratore vede un avviso con i passi da eseguire.

**La regola da ricordare:** prima si aggiorna il database, poi si pubblica la nuova versione dell'app. Il database aggiornato funziona anche con l'app vecchia; l'app nuova con il database vecchio funziona solo in parte.

## Aggiornare l'app del gruppo (1.3.x → 1.4.0)

**Prima di cominciare** serve un amministratore con accesso a Supabase e a GitHub (o a Netlify).

1. Nell'app, entra come amministratore. Vai su **Configurazione → Backup dei dati** e premi **Crea backup e scarica**. Conserva il file.
2. Apri il tuo progetto su **Supabase** e, nel menu a sinistra, clicca **SQL Editor**, poi **New query**.
3. Su GitHub apri il file `database/migrazioni/006_versione_1_4_0.sql` del repository. Premi il pulsante **Copy raw file** (o seleziona tutto e copia).
4. Incolla il testo nel SQL Editor e premi **Run**.
5. In basso deve comparire **OK: aggiornamento completato**. Se compare un errore, non andare avanti: copia il messaggio e chiedi aiuto (vedi sotto).
6. Solo ora pubblica la nuova versione dell'app:
   - se hai un fork su GitHub, premi **Sync fork → Update branch**; Netlify ripubblica da solo dopo un paio di minuti;
   - se carichi i file a mano, carica i file della nuova versione e attendi che Netlify finisca.
7. Apri l'app, ricarica la pagina (su telefono chiudi e riapri) ed entra. In fondo al menu laterale deve comparire la versione **1.4.0**. Se è visibile un avviso giallo «Database da aggiornare», il passo 4 non è andato a buon fine: ripetilo e premi **Ricontrolla**.
8. Facoltativo: esegui `database/strumenti/integrita_dati.sql` e controlla che non ci siano righe ERRORE.

**Dopo l'aggiornamento**, controlla in **Configurazione** la voce «Chi può modificare gli inserimenti». È impostata su «Tutti modificano tutto», cioè come prima. Ricordati anche di collegare il tuo account al tuo socio (**Avvio guidato**, passo «Collega il tuo account»): senza il collegamento non puoi registrare relazioni.

**Prima dell'aggiornamento**, se vuoi sapere quante relazioni sono senza compilatore, esegui nel SQL Editor:

```sql
select
  (select count(*) from public.attivita where id_socio is null) as attivita_senza_compilatore,
  (select count(*) from public.progetti where id_socio is null) as progetti_senza_compilatore,
  (select count(*) from public.uscite_di_progetto where id_socio is null) as uscite_senza_compilatore;
```

Le righe già presenti restano come sono. Con la regola «ognuno modifica le proprie» possono modificarle solo gli admin.

## Aggiornare la demo

La demo ha un proprio progetto Supabase e un proprio sito su Netlify. Il ripristino notturno cancella e ricrea i dati: va quindi aggiornato **prima** che giri con la nuova versione.

1. **Supabase della demo** → SQL Editor → New query. Incolla il contenuto di `database/migrazioni/006_versione_1_4_0.sql` e premi **Run**. Deve comparire «OK: aggiornamento completato».
2. Nuova query: incolla il contenuto di `database/demo/azzera_demo.sql` e premi **Run**. Aggiorna la funzione che svuota i dati e **la esegue subito**: i dati della demo vengono cancellati. Compare «OK: dati azzerati».
3. Nuova query: incolla il contenuto di `database/demo/dati_demo.sql` e premi **Run**. Aggiorna la funzione che crea i dati (con elenchi, persone esterne e commenti di esempio) e ricrea i dati. Compare «OK: dati di demo caricati».
4. Nuova query: incolla il contenuto di `database/demo/ripristino_automatico_demo.sql` e premi **Run**. Serve a rimettere a posto il collegamento degli account demo con i soci e a ricreare la pianificazione notturna.
   Se compare un errore su `cron`, vai su Supabase → Integrations → Cron → Enable e ripeti.
5. Nuova query: scrivi `select public.demo_ripristina();` e premi **Run**. Collega di nuovo i tre account demo ai soci.
6. Pubblica il codice nuovo su GitHub (come per l'app del gruppo). Il sito della demo si aggiorna da solo.
7. Apri la demo, ricarica la pagina: in fondo al menu laterale deve comparire **1.4.0**. Entra con `demo-admin@example.org` e controlla la voce **Tipi ed elenchi** e un commento in un'attività.
8. Il giorno dopo, in Supabase → SQL Editor, esegui `select status, start_time from cron.job_run_details order by start_time desc limit 3;`: la prima riga deve avere stato `succeeded`.

## Se qualcosa non va
- L'avviso «Database da aggiornare» resta anche dopo l'esecuzione: ricarica la pagina; controlla di aver aggiornato il progetto Supabase giusto (quello collegato al sito).
- Compare un errore durante l'esecuzione del file: copia il messaggio completo e scrivi a **info@speleopop.it** indicando la versione che stai aggiornando.
- Hai pubblicato l'app prima del database: non è un danno. Esegui subito il file `006` e ricarica la pagina.
