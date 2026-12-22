# Migrazioni del database

`database/001_installazione.sql` crea il database completo della **versione corrente** dell'app: chi installa da zero esegue solo quello (e `002_primo_admin.sql` in `database/`).

Le migrazioni qui sotto servono a chi ha **già** un database creato con una versione precedente:

| File | Introdotta con | Cosa fa |
| --- | --- | --- |
| `002_avvio_guidato.sql` | 1.1.0 | Segno "avvio guidato concluso" e funzione per collegare l'account admin a un socio |
| `003_backup.sql` | 1.2.0 | Tabella delle copie di backup e funzione `crea_backup()` (pagina Configurazione → Backup dei dati) |
| `004_tipologie_iniziali.sql` | 1.3.0 | Tipologie di articoli di uso comune (solo se mancano) |
| `005_permessi_funzione_utenze.sql` | 1.3.2 | Permessi per la funzione che crea le utenze (serve se compare l'errore 500 creando un'utenza) |
| `006_versione_1_4_0.sql` | 1.4.0 | Elenchi dei tipi di attività e di progetto, persone esterne, commenti alle relazioni, impostazione «chi può modificare gli inserimenti», compilatore obbligatorio, segno della versione del database |

Per aggiornare un database esistente:

1. fai un backup (`database/strumenti/backup_dati.sql`);
2. esegui nel SQL Editor, **in ordine**, solo i file che non hai ancora eseguito (e solo **prima** di pubblicare la nuova versione dell'app). Dalla 1.4.0 l'app controlla da sola la versione del database e, se manca un aggiornamento, mostra all'amministratore un avviso con i passi da fare;
3. esegui `database/strumenti/integrita_dati.sql` e controlla che non ci siano ERRORE.

Chi propone una modifica al database aggiunge qui un nuovo file numerato, scritto in modo da poter essere rieseguito senza danni (`if not exists`, `create or replace`, `drop ... if exists`) e **senza mai cancellare dati**; la stessa modifica va riportata anche in `001_installazione.sql`.

## Regole per chi rilascia una versione che cambia il database

Due file sempre allineati:

- **`001_installazione.sql`** è l'unico file per chi installa da zero. Va aggiornato a ogni modifica e deve sempre dare il database della versione corrente.
- **Un file numerato in `migrazioni/`** contiene solo le modifiche dell'ultima versione, per chi ha già un database. Ha lo stesso contenuto del blocco aggiunto in `001`.

Lista di controllo prima del rilascio:

1. il file numerato è rieseguibile e non cancella dati; finisce con una riga «OK: aggiornamento completato»;
2. la stessa modifica è in `001_installazione.sql`, e il file numerato aggiorna la riga della versione in `versione_schema`;
3. in `src/lib/versione.ts` si aggiornano `VERSIONE_DB_RICHIESTA` e `FILE_MIGRAZIONE` (l'app mostra così l'avviso giusto);
4. si aggiornano la tabella qui sopra, il `CHANGELOG.md` (con la scritta «questa versione cambia il database») e, se serve, gli script di backup, ripristino, integrità e demo;
5. prova: un database installato con la versione precedente + il file numerato deve avere la stessa struttura di un database nuovo creato con `001_installazione.sql`.
