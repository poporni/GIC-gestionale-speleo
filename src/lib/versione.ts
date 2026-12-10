/* Versione dell'app (da package.json) e link al codice sorgente */
export const VERSIONE: string = __APP_VERSION__;
/* Primi caratteri del commit pubblicato (vuoto in locale): serve a capire quale versione sta girando */
export const COMMIT: string = __APP_COMMIT__;
/* Indirizzo del repository: si imposta con la variabile VITE_URL_SORGENTE (es. su Netlify). La licenza AGPL-3.0 chiede di offrirlo agli utenti. */
export const URL_SORGENTE: string = ((import.meta.env.VITE_URL_SORGENTE as string | undefined) ?? '').trim();
