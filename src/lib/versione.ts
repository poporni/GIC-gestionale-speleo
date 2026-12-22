/* Versione dell'app (da package.json) e link al codice sorgente */
export const VERSIONE: string = __APP_VERSION__;
/* Primi caratteri del commit pubblicato (vuoto in locale): serve a capire quale versione sta girando */
export const COMMIT: string = __APP_COMMIT__;
/* Indirizzo del repository: si imposta con la variabile VITE_URL_SORGENTE (es. su Netlify). La licenza AGPL-3.0 chiede di offrirlo agli utenti. */
export const URL_SORGENTE: string = ((import.meta.env.VITE_URL_SORGENTE as string | undefined) ?? '').trim();

/* Versione del database richiesta da questa versione dell'app */
export const VERSIONE_DB_RICHIESTA = '1.4.0';
/* File da eseguire per portare il database alla versione richiesta */
export const FILE_MIGRAZIONE = 'database/migrazioni/006_versione_1_4_0.sql';
/* Contatto a cui scrivere per un aiuto con gli aggiornamenti (si può cambiare con la variabile VITE_CONTATTO_AIUTO) */
export const CONTATTO_AIUTO: string =
  ((import.meta.env.VITE_CONTATTO_AIUTO as string | undefined) ?? '').trim() || 'info@speleopop.it';
