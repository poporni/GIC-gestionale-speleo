# Novità

## 1.1.1 – dicembre 2026
- Avvio guidato: i passi solo informativi (benvenuto, permessi, fine) si spuntano quando li hai visti.
- Configurazione: nome dell'app e sottotitolo non sono modificabili dalla pagina (restano quelli del database); si imposta il nome del gruppo.

## 1.1.0 – dicembre 2026
- **Avvio guidato** al primo accesso dell'amministratore (10 passi, con controlli automatici); si riapre da Configurazione.
- **Versione visibile** in fondo al menu e nella pagina di accesso, con link al codice sorgente (variabile `VITE_URL_SORGENTE`).
- L'admin può **collegare il proprio account a un socio** dall'app.
- Database: nuova migrazione `database/migrazioni/002_avvio_guidato.sql` (chi ha già un database 1.0 la esegue prima di aggiornare l'app).
- Installazione da zero: corretta la creazione automatica degli identificativi di soci, magazzinieri e periodi di attività; le funzioni del database non sono più eseguibili da chi non ha fatto login.

## 1.0.0 – dicembre 2026
Prima versione pubblica.
- Soci con periodi di attività, utenze create dal socio, ruoli admin / magazziniere / utente.
- Attività e progetti con partecipanti (soci e ospiti), pianificazione e "Registra come…".
- Magazzino: articoli, carico/scarico, trasferimenti di materiale (socio + magazziniere) su attività e progetti.
- Panoramica con calendario, grafici e presenze; esportazione in PDF, immagini e CSV.
- Configurazione da pagina: nome, colori, due loghi, permessi del magazzino.
- Database con sicurezza RLS su tutte le tabelle e strumenti di verifica (`database/strumenti`).
