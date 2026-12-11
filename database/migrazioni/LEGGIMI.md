# Migrazioni del database

`database/001_installazione.sql` crea il database completo della **versione corrente** dell'app: chi installa da zero esegue solo quello (e `002_primo_admin.sql` in `database/`).

Le migrazioni qui sotto servono a chi ha **già** un database creato con una versione precedente:

| File | Introdotta con | Cosa fa |
| --- | --- | --- |
| `002_avvio_guidato.sql` | 1.1.0 | Segno "avvio guidato concluso" e funzione per collegare l'account admin a un socio |
| `003_backup.sql` | 1.2.0 | Tabella delle copie di backup e funzione `crea_backup()` (pagina Configurazione → Backup dei dati) |

Per aggiornare un database esistente:

1. fai un backup (`database/strumenti/backup_dati.sql`);
2. esegui nel SQL Editor, **in ordine**, solo i file che non hai ancora eseguito (e solo **prima** di pubblicare la nuova versione dell'app);
3. esegui `database/strumenti/integrita_dati.sql` e controlla che non ci siano ERRORE.

Chi propone una modifica al database aggiunge qui un nuovo file numerato, scritto in modo da poter essere rieseguito senza danni (`if not exists`, `create or replace`, `drop ... if exists`) e **senza mai cancellare dati**; la stessa modifica va riportata anche in `001_installazione.sql`.
