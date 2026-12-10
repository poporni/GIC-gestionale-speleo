import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import type { ProfiloUtente } from '@/lib/types';

export type ChiavePermesso = 'tipi_articolo' | 'articoli' | 'carico_scarico' | 'movimentazione';

interface RoleContextValue {
  ruolo: string;
  isAdmin: boolean;
  idSocio: number | null;
  loadingRole: boolean;
  /** true se l'utente può eseguire l'operazione (regole impostate dall'admin) */
  puo: (chiave: ChiavePermesso) => boolean;
  /** rilegge i permessi (da usare dopo averli modificati nella configurazione) */
  ricaricaPermessi: () => Promise<void>;
  /** rilegge ruolo e socio collegato (da usare dopo aver collegato l'account a un socio) */
  ricaricaProfilo: () => Promise<void>;
}

const RoleContext = createContext<RoleContextValue | undefined>(undefined);

export function RoleProvider({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  // dipende dall'utente, non dall'oggetto sessione: i rinnovi del token (es. quando si torna sulla scheda del browser) non devono ricaricare tutto
  const userId = session?.user.id ?? null;
  const [ruolo, setRuolo] = useState('utente');
  const [idSocio, setIdSocio] = useState<number | null>(null);
  const [permessi, setPermessi] = useState<Record<string, boolean>>({});
  const [loadingRole, setLoadingRole] = useState(true);

  const caricaPermessi = async () => {
    const { data, error } = await supabase.rpc('permessi_correnti');
    if (error || !data) { setPermessi({}); return; }
    const mappa: Record<string, boolean> = {};
    (data as { chiave: string; consentito: boolean }[]).forEach((r) => { mappa[r.chiave] = r.consentito; });
    setPermessi(mappa);
  };

  const ricaricaProfilo = async () => {
    if (!userId) return;
    const { data } = await supabase.from('profili_utenti').select('ruolo, id_socio').eq('user_id', userId).maybeSingle();
    const profilo = data as Pick<ProfiloUtente, 'ruolo' | 'id_socio'> | null;
    setRuolo(profilo?.ruolo ?? 'utente');
    setIdSocio(profilo?.id_socio ?? null);
  };

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      setRuolo('utente');
      setIdSocio(null);
      setPermessi({});
      setLoadingRole(false);
      return;
    }

    setLoadingRole(true);
    Promise.all([
      supabase
        .from('profili_utenti')
        .select('ruolo, id_socio')
        .eq('user_id', userId)
        .maybeSingle(),
      caricaPermessi(),
    ]).then(([{ data }]) => {
      const profilo = data as Pick<ProfiloUtente, 'ruolo' | 'id_socio'> | null;
      setRuolo(profilo?.ruolo ?? 'utente');
      setIdSocio(profilo?.id_socio ?? null);
      setLoadingRole(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, loading]);

  const isAdmin = ruolo === 'admin';
  const puo = (chiave: ChiavePermesso) => isAdmin || permessi[chiave] === true;

  return (
    <RoleContext.Provider value={{ ruolo, isAdmin, idSocio, loadingRole, puo, ricaricaPermessi: caricaPermessi, ricaricaProfilo }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) throw new Error('useRole deve essere usato dentro RoleProvider');
  return ctx;
}