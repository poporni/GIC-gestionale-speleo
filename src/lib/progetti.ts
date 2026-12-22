import { supabase } from '@/lib/supabase';

/* Imposta l'elenco dei partecipanti di un progetto (le uscite li aggiornano anche se il progetto è di un altro).
   Usa la funzione del database 1.4.0; se non c'è ancora, aggiorna direttamente come prima. */
export async function impostaPartecipantiProgetto(idProgetto: string, partecipanti: string[]): Promise<string | null> {
  const { error } = await supabase.rpc('imposta_partecipanti_progetto', { p_progetto: idProgetto, p_partecipanti: partecipanti });
  if (!error) return null;
  if (error.code === 'PGRST202' || error.code === '42883') {
    const { error: e2 } = await supabase.from('progetti').update({ soci_partecipanti: partecipanti }).eq('id_progetto', idProgetto);
    return e2 ? e2.message : null;
  }
  return error.message;
}
