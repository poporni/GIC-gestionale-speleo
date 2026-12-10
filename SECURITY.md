# Sicurezza

## Segnalare una vulnerabilita'
Se trovi un problema di sicurezza (accesso a dati senza permesso, regole del database troppo aperte, chiavi esposte) **non aprire una Issue pubblica**.

Su GitHub vai nella scheda **Security** del repository e premi **Report a vulnerability**: la segnalazione arriva privata ai manutentori. Descrivi cosa hai trovato e come riprodurlo, senza allegare dati personali reali.

## Cosa aspettarti
I manutentori sono volontari: rispondono appena possibile, correggono e pubblicano una nuova versione con una nota nel `CHANGELOG.md`.

## Buone pratiche per chi usa l'app
- Non mettere mai la chiave `service_role` nel codice o nel `.env`.
- Disattiva le registrazioni libere in Supabase.
- Esegui ogni tanto `database/strumenti/integrita_dati.sql`.
