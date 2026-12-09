export interface MaterialeV {
  codice_articolo: string;
  marca: string | null;
  modello: string | null;
  codice_tipologia: string | null;
  anno_fabbricazione: number | null;
  lunghezza_corda: number | null;
  tipo_ancoraggio: string | null;
  forma_moschettone: string | null;
  sicura_moschettone: boolean | null;
  note: string | null;
  rottamato: boolean;
  label_articolo: string | null;
  giacenza: number;
  in_giro: number;
  disponibilita: number;
}

export interface CaricoScarico {
  id_carico_scarico_materiale: string;
  carico_scarico: 'Carico' | 'Scarico';
  codice_articolo: string;
  pezzi_nuovi: number | null;
  pezzi_rottamati: number | null;
  data_carico: string | null;
  data_scarico: string | null;
  numero_per_giacenza: number;
}

export interface Tipologia {
  codice_tipologia: string;
  tipologia: string;
}

export interface MovimentoArricchito extends CaricoScarico {
  label_articolo: string | null;
  giacenza: number;
}

export interface ArticoloOption {
  codice_articolo: string;
  label_articolo: string | null;
  giacenza: number;
  marca: string | null;
}

export interface ProfiloUtente {
  user_id: string;
  ruolo: string | null;
  id_socio: number | null;
}

export interface Socio {
  id_socio: number;
  nome: string | null;
  cognome: string | null;
  anno_di_associazione: number | null;
  attivo: boolean;
  label_socio: string | null;
}

export interface SocioRiservato {
  id_socio: number;
  email: string | null;
  numero_telefono: string | null;
  data_di_nascita: string | null;
}

export type SocioConRiservati = Socio & {
  soci_riservati: SocioRiservato | SocioRiservato[] | null;
};

export interface MagazziniereV {
  id_magazziniere: number;
  id_socio: number;
  attivo: boolean;
  nome: string | null;
  cognome: string | null;
  label_magazziniere: string | null;
  socio_attivo: boolean | null;
}

export interface Progetto {
  id_progetto: string;
  data_compilazione: string | null;
  tipo_progetto: string | null;
  topos_progetto: string | null;
  descrizione_progetto: string | null;
  id_socio: number | null;
  organizzatore: string | null;
  soci_partecipanti: string[] | null;
  data_inizio_progetto: string | null;
  data_fine_progetto: string | null;
  chiuso: boolean;
  note: string | null;
  anno_progetto: number | null;
}

export interface ProgettoV extends Progetto {
  label_progetto: string | null;
  label_socio: string | null;
}

export interface UscitaDiProgetto {
  id_uscita: string;
  data_compilazione: string | null;
  progetto_padre: string;
  data_uscita: string | null;
  tipo_uscita: string | null;
  topos_uscita: string | null;
  descrizione_uscita: string | null;
  id_socio: number | null;
  organizzatore: string | null;
  soci_partecipanti: string[] | null;
  note: string | null;
}
