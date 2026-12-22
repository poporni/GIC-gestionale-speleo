# Ambiente di dimostrazione

Un sito dove chiunque può provare il gestionale con dati inventati, senza toccare quelli di un gruppo reale.

## Come è fatto
- Esempio di demo pubblica: <https://demogic.speleopop.it> (l'indirizzo è solo un esempio: la tua avrà il suo).
- Un **progetto Supabase dedicato** alla demo (mai quello del gruppo).
- Un **sito Netlify dedicato**, collegato allo stesso repository ma con le variabili del progetto demo.
- Dati casuali creati da `database/demo/dati_demo.sql`: 24 soci con nomi e contatti fittizi, attività degli ultimi 14 mesi, 4 progetti con uscite, magazzino con circa 40 articoli, materiale in giro e qualche voce di pianificazione.
- Tre utenti: un **utente** e un **magazziniere** (le cui credenziali compaiono nella pagina di accesso della demo) e un **admin** (da dare solo a chi vuole provare anche Configurazione e Soci).

Il piano gratuito di Supabase ammette 2 progetti attivi: se ne hai già due, usa per la demo il progetto della prova da zero, oppure metti in pausa quello che non ti serve.

## Passi
1. **Nuovo progetto Supabase** e database: punti 1–5 di `docs/GUIDA_AVVIO.md` (progetto, `001_installazione.sql`, registrazioni bloccate, funzione `gestione-utenze`).
2. **Utenti:** Authentication → Users → Add user (spunta «Auto Confirm User»): `demo-admin@example.org`, `demo-utente@example.org` e `demo-magazziniere@example.org`, con le password che vuoi. Password diverse per l'admin e per gli altri due.
3. **Dati:** SQL Editor → esegui `database/demo/dati_demo.sql`, poi `database/demo/utenti_demo.sql` (assegna i ruoli e collega i tre account a tre soci; quello del magazziniere è un socio inserito tra i magazzinieri).
4. **Sito:** Netlify → nuovo sito dallo stesso repository → variabili `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` del progetto demo. Per mostrare gli accessi di prova nella pagina di accesso aggiungi anche:
   - `VITE_MODALITA_DEMO` = `1`
   - `VITE_DEMO_PASSWORD_UTENTE` = la password di `demo-utente@example.org`
   - `VITE_DEMO_PASSWORD_MAGAZZINIERE` = la password di `demo-magazziniere@example.org`

   Poi **Deploy**. Facoltativo: `VITE_URL_SORGENTE`. L'account admin non compare mai nella pagina. Senza `VITE_MODALITA_DEMO` il riquadro non esiste: sui siti veri non appare.
5. **Supabase → Authentication → URL Configuration → Site URL:** indirizzo del sito demo.
6. Controlla l'accesso con i tre utenti dal riquadro della pagina di accesso (pulsante «Compila»).

## Se riusi un progetto che conteneva dati veri
Succede, per esempio, dopo una migrazione: il vecchio progetto diventa la demo. Fai in quest'ordine e non saltare i controlli.
1. **Verifica che i dati reali siano nel nuovo progetto:** esegui `database/strumenti/confronto_dati.sql` in entrambi (devono coincidere) e fai accedere un paio di soci al nuovo sito.
2. **Ultima copia di sicurezza** del vecchio progetto: Configurazione → Backup dei dati → «Crea backup e scarica», e conservala fuori dal computer di uso quotidiano.
3. **Sposta il sito reale sul progetto nuovo:** Netlify → il sito del gruppo → variabili col nuovo progetto → *Deploy project without cache*. Aggiorna anche Site URL su Supabase e, se li usi, i Secret dell'anti-pausa su GitHub.
4. **Crea un sito Netlify nuovo per la demo** (stesso repository) con le variabili del vecchio progetto.
5. **Togli gli utenti veri dal vecchio progetto:** Authentication → Users → elimina tutti (le loro password restano valide nel progetto nuovo solo se li hai ricreati lì).
6. **Elimina i loghi del gruppo dal vecchio progetto:** Storage → bucket `logo-gruppo` → cancella i file.
7. **Neutralizza la configurazione** (SQL Editor):
```sql
update public.configurazione_gruppo set
  nome_gruppo = 'Gruppo Demo', logo_file = null, logo_stampa_file = null,
  colore_giallo_logo = '#F5C400', colore_giallo_sfondo = '#FFF1A8',
  colore_blu_logo = '#1F3A5F', colore_blu_sfondo = '#BBD6F2'
where id = 1;
```
8. Solo ora esegui `azzera_demo.sql` (cancella i dati reali di quel progetto), poi `dati_demo.sql`, crea i due utenti demo e `utenti_demo.sql`, quindi `ripristino_automatico_demo.sql`.

## Riportare la demo allo stato iniziale
Chi prova può modificare i dati. Il ripristino **non è automatico**, a meno che attivi quello notturno.

**A mano:** SQL Editor → `database/demo/azzera_demo.sql`, poi `dati_demo.sql` e `utenti_demo.sql`. Le date sono relative a oggi, quindi i dati risultano sempre recenti.

**Ogni notte (consigliato):** dopo aver eseguito una volta i tre script sopra, esegui `database/demo/ripristino_automatico_demo.sql`. Programma con `pg_cron`, già incluso in Supabase, un ripristino ogni giorno alle 03:00 UTC (04:00 in inverno, 05:00 in estate in Italia): cancella i dati, li ricrea e ricollega i tre account demo. Non servono password o chiavi esterne perché il lavoro gira dentro il database. La funzione si rifiuta di partire se il nome del gruppo non è «Gruppo Demo». Per fermarla: `select cron.unschedule('ripristino-demo');`.

`azzera_demo.sql` **cancella tutto**: usalo solo sul progetto demo. `dati_demo.sql` rifiuta di partire se trova già dei soci.

## Aggiornare la demo a una nuova versione
Vedi `docs/AGGIORNAMENTO.md`, sezione «Aggiornare la demo»: l'ordine dei passi è importante.

## Avvertenze
- Non usare il progetto demo per dati veri e non pubblicare le credenziali dell'admin se non vuoi che chiunque cambi nome del gruppo, colori e permessi.
- Con pochi accessi il progetto va in pausa dopo una settimana: la demo si riattiva dal pannello Supabase, oppure si può usare l'automazione anti-pausa (punto 12 della guida) anche per questo progetto.
- Nessuna foto o file personale: la demo non ne contiene.
