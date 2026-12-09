export type AzioneRapidaTipo =
  | 'nuova-relazione' // sceglie poi tra attività singola e uscita di progetto
  | 'nuova-attivita'
  | 'nuovo-progetto'
  | 'nuova-pianificazione'
  | 'registra-uscita'
  | 'movimenta'
  | 'registra-movimento'
  | 'stampa-pdf';

/* Richiesta inviata dal menu a una pagina: "apri questo modulo".
   ts cambia a ogni richiesta, così la stessa azione si può ripetere. */
export interface AzioneRapida {
  tipo: AzioneRapidaTipo;
  ts: number;
  idProgetto?: string;
}