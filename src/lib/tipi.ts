import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/* Elenchi di partenza: si usano finché il database non è aggiornato alla 1.4.0 (poi li gestiscono gli admin) */
export const TIPI_ATTIVITA_BASE = [
  'Accompagnamento', 'Battuta di zona', 'Escursione in grotta', 'Esplorazione/scavo', 'Fotografia',
  'Gita Sezionale', 'Palestra', 'Ricerca scientifica', 'Rilievo', 'Uscita ricreativa',
];
export const TIPI_PROGETTO_BASE = [
  'Battuta di zona', 'Corso', 'Esplorazione/scavo', 'Fotografia', 'Palestra', 'Ricerca scientifica',
  'Rilievo', 'Speleo-gita/postcorso', 'Stage',
];

const ordina = (v: string[]) => [...v].sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' }));

const unisci = (...liste: string[][]): string[] => {
  const visti = new Map<string, string>();
  liste.flat().forEach((n) => {
    const c = n.trim();
    if (c && !visti.has(c.toLowerCase())) visti.set(c.toLowerCase(), c);
  });
  return ordina([...visti.values()]);
};

async function leggi(tabella: 'tipi_attivita' | 'tipi_progetto', base: string[]): Promise<string[]> {
  const { data, error } = await supabase.from(tabella).select('nome');
  if (error || !data) return ordina(base);
  return ordina((data as { nome: string }[]).map((r) => r.nome));
}

/* Tipi di attività (usati anche per le uscite di progetto) */
export function useTipiAttivita(): string[] {
  const [tipi, setTipi] = useState<string[]>(ordina(TIPI_ATTIVITA_BASE));
  useEffect(() => { leggi('tipi_attivita', TIPI_ATTIVITA_BASE).then(setTipi); }, []);
  return tipi;
}

export function useTipiProgetto(): string[] {
  const [tipi, setTipi] = useState<string[]>(ordina(TIPI_PROGETTO_BASE));
  useEffect(() => { leggi('tipi_progetto', TIPI_PROGETTO_BASE).then(setTipi); }, []);
  return tipi;
}

/* Elenco dei tipi per i filtri: quelli in elenco + quelli già usati nelle relazioni (anche se tolti dall'elenco) */
export const tipiPerFiltro = (inElenco: string[], usati: (string | null)[]): string[] =>
  unisci(inElenco, usati.filter((u): u is string => !!u));
