import { supabase } from '@/lib/supabase';

export interface ConfigGruppo {
  nome_app: string;
  sottotitolo: string;
  nome_gruppo: string;
  colore_giallo_logo: string;
  colore_giallo_sfondo: string;
  colore_blu_logo: string;
  colore_blu_sfondo: string;
  logo_file: string | null;
  logo_versione: number;
  logo_stampa_file: string | null;
  logo_stampa_versione: number;
  pagina_soci_utenti: boolean;
  contatti_soci_utenti: boolean;
  /* false = l'avvio guidato si propone all'admin al primo accesso */
  avvio_completato: boolean;
  /* 'tutti' = ognuno modifica tutto; 'propri' = ognuno solo ciò che ha inserito (gli admin sempre tutto) */
  modifica_inserimenti: 'tutti' | 'propri';
}

export const CONFIG_DEFAULT: ConfigGruppo = {
  nome_app: 'Gestionale',
  sottotitolo: 'Gruppo speleologico',
  nome_gruppo: '',
  colore_giallo_logo: '#F5C400',
  colore_giallo_sfondo: '#FFF1A8',
  colore_blu_logo: '#1F3A5F',
  colore_blu_sfondo: '#BBD6F2',
  logo_file: null,
  logo_versione: 0,
  logo_stampa_file: null,
  logo_stampa_versione: 0,
  pagina_soci_utenti: true,
  contatti_soci_utenti: false,
  /* true di proposito: se la colonna manca (database non aggiornato) l'avvio guidato non compare */
  avvio_completato: true,
  modifica_inserimenti: 'tutti',
};

/* Copia "globale" della configurazione, per i punti che non sono componenti React (PDF e immagini) */
let corrente: ConfigGruppo = CONFIG_DEFAULT;
export const getGruppo = (): ConfigGruppo => corrente;
export const setGruppo = (c: ConfigGruppo) => { corrente = c; };

const urlPubblico = (c: ConfigGruppo): string | null =>
  c.logo_file
    ? `${supabase.storage.from('logo-gruppo').getPublicUrl(c.logo_file).data.publicUrl}?v=${c.logo_versione}`
    : null;

/* Logo per schermo, icona del browser e schermata di accesso */
export const urlLogo = (c: ConfigGruppo = corrente): string => urlPubblico(c) ?? '/icona.png';

/* Logo per PDF e immagini */
export const urlLogoStampa = (c: ConfigGruppo = corrente): string =>
  c.logo_stampa_file
    ? `${supabase.storage.from('logo-gruppo').getPublicUrl(c.logo_stampa_file).data.publicUrl}?v=${c.logo_stampa_versione}`
    : urlPubblico(c) ?? '/logo.png';

export const etichettaApp = (c: ConfigGruppo = corrente): string => `${c.nome_app} · ${c.sottotitolo}`;

/* "#F5C400" → "245 196 0" (formato usato dalle variabili CSS dei colori) */
export const hexToTripletta = (hex: string): string => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
};