# Migrazioni del database

`001_installazione.sql` crea il database completo della versione 1.0.

Quando una nuova versione dell'app cambia il database, trovi qui un file
numerato (`002_...sql`, `003_...sql`, ...) e la sua descrizione nel `CHANGELOG.md`.
Per aggiornare un database esistente:

1. fai un backup (`database/strumenti/backup_dati.sql`);
2. esegui nel SQL Editor, **in ordine**, solo i file che non hai ancora eseguito;
3. esegui `database/strumenti/integrita_dati.sql` e controlla che non ci siano ERRORE.

Chi propone una modifica al database aggiunge un nuovo file numerato qui,
scritto in modo da poter essere rieseguito senza danni (`if not exists`,
`create or replace`, `drop ... if exists`) e **senza mai cancellare dati**.
