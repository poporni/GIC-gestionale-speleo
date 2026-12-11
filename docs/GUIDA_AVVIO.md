# Guida di avvio per un nuovo gruppo

Tempo: circa un'ora. Non serve saper programmare. Tieni aperte due schede: Supabase e Netlify.

Costo: 0 €. Un dominio proprio è facoltativo (circa 10–15 € l'anno).

## 0. Prima di cominciare
Ti servono tre account gratuiti: **Supabase** (database e utenti), **GitHub** (il codice) e **Netlify** (il sito). Per la tua email di amministratore puoi usare quella che vuoi: va bene anche la stessa usata in un altro progetto, perché ogni progetto Supabase ha i propri utenti.
Il piano gratuito di Supabase consente 2 progetti attivi: se ne hai già due, mettine uno in pausa o eliminalo.
Tieni a portata di mano un blocco note dove incollare: Project URL, chiave pubblica, indirizzo del sito.

---

## 1. Crea il progetto Supabase
1. Vai su [supabase.com](https://supabase.com), crea un account e premi **New project**.
2. Scegli un nome (per esempio il nome del gruppo), una regione europea (es. *Frankfurt*) e una **password del database lunga**: conservala in un posto sicuro (non serve nell'app).
3. Nella sezione **Data access** (o *Security*) della schermata di creazione trovi tre opzioni. Imposta così:
   - **Enable Data API**: **spuntata** (obbligatoria: l'app parla con il database attraverso di essa);
   - **Grant API access to new tables automatically**: lasciala **non spuntata** (lo script del punto 2 concede da solo gli accessi necessari);
   - **Enable RLS on new tables automatically**: **non spuntata** o spuntata, è indifferente (lo script attiva già la protezione RLS su tutte le tabelle). Se la spunti, è solo una sicurezza in più.
   Se hai già creato il progetto con scelte diverse non serve rifarlo: lo script funziona in ogni caso.
4. Attendi un paio di minuti che il progetto sia pronto.

## 2. Crea il database
1. In Supabase apri **SQL Editor** → **New query**.
2. Apri il file `database/001_installazione.sql` di questo repository, copia **tutto** il contenuto e incollalo.
3. Premi **Run**. Se compare un avviso sulla RLS scegli **Run without RLS** (è normale: lo script attiva già la protezione su tutte le tabelle).
4. Alla fine vedi la riga `OK: installazione completata`.

## 3. Blocca le registrazioni libere (importante)
Supabase, di default, lascia registrare chiunque. Nel tuo gestionale gli utenti li crea solo l'admin.
1. **Authentication** → **Sign In / Providers** → **Email**.
2. Disattiva **Allow new users to sign up** (nelle versioni più recenti: «User Signups») e salva.

## 4. Crea il primo amministratore
1. **Authentication** → **Users** → **Add user** → **Create new user**: inserisci email e password, spunta **Auto Confirm User**.
2. Apri `database/002_primo_admin.sql`, sostituisci `LA-TUA-EMAIL@ESEMPIO.IT` con la stessa email, incolla nel SQL Editor e premi **Run**.
3. Il risultato deve mostrare la tua email con ruolo `admin`.

## 5. Pubblica la funzione per gestire le utenze
Serve per creare le utenze degli altri soci dalla pagina Soci.
1. **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nome: `gestione-utenze` (esattamente così).
3. Cancella l'esempio, incolla il contenuto di `supabase/functions/gestione-utenze/index.ts` e premi **Deploy**.
4. Lascia attiva l'opzione di verifica del login (*Verify JWT*).

## 6. Copia indirizzo e chiave pubblica
Nella pagina iniziale (**Home**) del progetto, subito sotto il nome, trovi già **Project URL** e la chiave pubblica: puoi copiarli da lì. In alternativa: **Project Settings** → **API Keys** (o *API*). Copia
- **Project URL** (`https://xxxx.supabase.co`);
- la chiave **anon** oppure **publishable** (inizia con `sb_publishable_`). Attenzione: non copiare il «Project ID/reference», che non è una chiave.

Non copiare mai la chiave **service_role**.

## 7. Pubblica il sito su Netlify
**Metodo consigliato (con GitHub, riceverai gli aggiornamenti):**
1. Su GitHub premi **Fork** su questo repository.
2. Su [netlify.com](https://www.netlify.com) crea un account → **Add new site** → **Import an existing project** → scegli GitHub e il tuo fork.
3. Le impostazioni di build sono già nel file `netlify.toml`: non cambiarle.
4. Prima di pubblicare apri **Environment variables** e aggiungi:
   - `VITE_SUPABASE_URL` = il Project URL del punto 6
   - `VITE_SUPABASE_ANON_KEY` = la chiave anon del punto 6
5. (Facoltativo) Aggiungi anche `VITE_URL_SORGENTE` con l'indirizzo del tuo repository GitHub: in fondo al menu e nella pagina di accesso comparirà il link «Codice sorgente», come chiede la licenza AGPL se hai modificato il programma.
6. Se la costruzione fallisce segnalando «secrets scanning», aggiungi la variabile `SECRETS_SCAN_OMIT_KEYS` = `VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY` (sono valori pubblici per progettazione). Non spuntare «contains secret values».
7. Premi **Deploy**. Dopo qualche minuto hai un indirizzo del tipo `nome-casuale.netlify.app`.

*Senza GitHub:* scarica il progetto, crea un file `.env` (copia di `.env.example`) con i due valori, esegui `npm install` e `npm run build`, poi trascina la cartella `dist` su Netlify (**Add new site** → **Deploy manually**).

Se cambi le variabili dopo la pubblicazione, devi pubblicare di nuovo il sito (**Deploys** → **Trigger deploy**): le variabili entrano nell'app al momento della costruzione.

## 8. Indirizzo per Supabase
In Supabase: **Authentication** → **URL Configuration** → **Site URL**: inserisci l'indirizzo del sito Netlify (o il tuo dominio). Serve per i collegamenti nelle email, come il recupero password.

## 9. Primo accesso e avvio guidato
1. Apri il sito e accedi con l'email e la password del punto 4.
2. Al primo accesso l'amministratore trova l'**Avvio guidato**: una procedura a 10 passi, con le voci già fatte spuntate in automatico:
   1. benvenuto;
   2. **nome del gruppo e quattro colori** (pagina Configurazione, poi «Salva nome e colori»);
   3. **due loghi in PNG** (massimo 2 MB ciascuno): uno per lo schermo, meglio quadrato e trasparente, e uno più largo per PDF e immagini;
   4. **permessi del magazzino** e visibilità della pagina Soci;
   5. **tipologie di articoli** (corde, moschettoni, ancoraggi…);
   6. **soci**, a partire da te, con anno di associazione;
   7. **collega il tuo account al tuo socio**;
   8. **magazzinieri**;
   9. **utenze** per gli altri soci (dalla scheda del socio);
   10. promemoria finali e «Concludi».
3. «Più tardi» (o la X) chiude la procedura e la ripropone al prossimo accesso; «Concludi» la nasconde. Si riapre sempre da **Configurazione → Avvio guidato**.
4. Quando premi «Vai alla pagina», la procedura diventa un pulsante giallo in basso a destra: premilo per tornare al passo in cui eri.

**Cosa devi vedere se è andato tutto bene:** accesso con il tuo admin; nome «Gestionale / Gruppo speleologico» e loghi neutri (è normale: li personalizzi nell'avvio guidato); nessun dato; in fondo al menu la versione (1.2.0 o successiva). Il nome dell'app e il sottotitolo non si modificano dalla pagina: cambia solo il nome del gruppo.

## 10. Dominio personalizzato (facoltativo)
Netlify → **Domain management** → **Add a domain**. La via più semplice è un sottodominio (per esempio `gestionale.tuodominio.it`): aggiungi nel pannello del tuo provider un record **CNAME** verso l'indirizzo Netlify che ti viene indicato. Il certificato HTTPS è automatico e gratuito.

## 11. Controllo finale
In Supabase SQL Editor esegui `database/strumenti/integrita_dati.sql`. Non devono comparire righe **ERRORE**: le righe INFO sono solo promemoria (per esempio i soci ancora senza dati).

In fondo al menu laterale vedi la **versione dell'app** (e, su Netlify, le prime cifre del commit pubblicato): ti serve per sapere quale versione sta girando.

## 12. Dopo l'avvio
- **Backup:** il piano gratuito non fa backup automatici. Da **Configurazione → Backup dei dati** premi «Crea backup e scarica»: salva una copia nel database (le ultime 10) e scarica un file sul tuo computer. Fallo dopo le modifiche importanti e a fine anno, e tieni il file in un posto sicuro (contiene dati personali). Dettagli e ripristino: `docs/BACKUP.md`.
- **Pausa:** su Supabase gratuito un progetto con poca attività per una settimana viene messo in pausa. Se il gruppo non lo usa ogni settimana, attiva l'automazione inclusa nel progetto (`.github/workflows/mantieni-attivo.yml`): su GitHub vai in **Settings → Secrets and variables → Actions** e crea i Secret `SUPABASE_URL` e `SUPABASE_ANON_KEY` (la stessa chiave anon pubblica), poi in **Actions** avvia «Mantieni attivo Supabase» con **Run workflow** (deve finire con il segno verde). Fa due richieste a settimana. Nei repository pubblici GitHub sospende le automazioni dopo 60 giorni senza modifiche: se succede, la scheda Actions mostra il pulsante per riattivarle. Un progetto in pausa si riattiva dal pannello Supabase entro un anno.
- **Limiti del piano gratuito** (verifica i valori aggiornati su supabase.com/pricing): 500 MB di database, 1 GB di file, 50.000 utenti attivi al mese: più che sufficienti per un gruppo.
- **Aggiornamenti:** sul tuo fork usa **Sync fork** su GitHub: Netlify ripubblica da solo. Se la nuova versione cambia il database, trovi i file in `database/migrazioni/` e le istruzioni nel `CHANGELOG.md`: eseguili nel SQL Editor **prima** di pubblicare la nuova versione.

## Problemi comuni
| Sintomo | Causa probabile |
| --- | --- |
| Pagina "Configurazione mancante" | Mancano le due variabili su Netlify (punto 7), oppure non hai ripubblicato dopo averle inserite |
| Schermata di accesso senza nome e logo | Indirizzo o chiave sbagliati, oppure il progetto Supabase è in pausa |
| "Invalid API key" | Chiave copiata male o di un altro progetto |
| «permission denied for table…» dopo il login | Lo script `001_installazione.sql` non è stato eseguito per intero (rilancialo: si può ripetere solo su un database vuoto, altrimenti esegui solo il blocco finale «Accesso dell'API ai dati») |
| Dopo il login non vedi nulla / non sei admin | Lo script `002_primo_admin.sql` non è stato eseguito o l'email non coincide |
| Errore creando un'utenza | La funzione `gestione-utenze` non è pubblicata (punto 5) o non ha questo esatto nome |
| Il sito si aggiorna ma i dati sembrano di un altro gruppo | Stai usando le variabili di un altro progetto: controlla il punto 7 |

## Licenza e sorgente
Il programma è rilasciato con licenza GNU AGPL-3.0. Puoi usarlo e modificarlo liberamente; se pubblichi una versione modificata devi rendere disponibile il codice sorgente agli utenti, con la stessa licenza e citando l'autore originale. Vedi `LICENSE`.
