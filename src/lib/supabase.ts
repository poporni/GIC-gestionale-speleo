import { createClient } from '@supabase/supabase-js';

/*
 * Collegamento a Supabase.
 * Indirizzo e chiave "anon" (pubblica per progettazione: i dati sono protetti dal login e dalle
 * regole RLS del database) arrivano da due variabili d'ambiente:
 *   VITE_SUPABASE_URL
 *   VITE_SUPABASE_ANON_KEY
 * In locale stanno nel file .env (vedi .env.example); su Netlify nelle "Environment variables".
 * Non scrivere mai qui la chiave "service_role": aggira tutta la sicurezza.
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/* true se mancano le variabili: main.tsx mostra allora una pagina di aiuto invece dell'app */
export const configurazioneMancante = !supabaseUrl || !supabaseAnonKey;

export const supabase = createClient(
  supabaseUrl || 'https://non-configurato.invalid',
  supabaseAnonKey || 'non-configurato',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);
