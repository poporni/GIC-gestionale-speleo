import { supabase } from '@/lib/supabase';
import { VERSIONE_DB_RICHIESTA } from '@/lib/versione';

export type StatoDatabase = 'aggiornato' | 'da_aggiornare' | 'sconosciuto';

const confronta = (a: string, b: string): number => {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/* Controlla se il database è all'altezza di questa versione dell'app.
   Reagisce solo quando la tabella (o la riga) della versione manca davvero:
   errori di rete, progetto in pausa o permessi non fanno comparire l'avviso. */
export async function controllaVersioneDatabase(): Promise<StatoDatabase> {
  try {
    const { data, error } = await supabase.from('versione_schema').select('versione').eq('id', 1).maybeSingle();
    if (error) {
      const manca = error.code === '42P01' || error.code === 'PGRST205' || /versione_schema/.test(error.message ?? '') && /(not find|does not exist|schema cache)/i.test(error.message ?? '');
      return manca ? 'da_aggiornare' : 'sconosciuto';
    }
    if (!data) return 'da_aggiornare';
    return confronta((data as { versione: string }).versione, VERSIONE_DB_RICHIESTA) >= 0 ? 'aggiornato' : 'da_aggiornare';
  } catch {
    return 'sconosciuto';
  }
}

/* true se l'errore indica che una tabella o colonna non esiste ancora (database non aggiornato) */
export const erroreStrutturaMancante = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (e.code === '42P01' || e.code === '42703' || e.code === 'PGRST205' || e.code === 'PGRST204');
