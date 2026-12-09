import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import {
  CONFIG_DEFAULT,
  hexToTripletta,
  setGruppo,
  urlLogo,
  etichettaApp,
  type ConfigGruppo,
} from '@/lib/gruppo';

interface ConfigurazioneValue {
  config: ConfigGruppo;
  logoUrl: string;
  ricaricaConfigurazione: () => Promise<void>;
}

const ConfigurazioneContext = createContext<ConfigurazioneValue | undefined>(undefined);

const applica = (c: ConfigGruppo) => {
  const root = document.documentElement;
  root.style.setProperty('--giallo-logo', hexToTripletta(c.colore_giallo_logo));
  root.style.setProperty('--giallo-sfondo', hexToTripletta(c.colore_giallo_sfondo));
  root.style.setProperty('--blu-logo', hexToTripletta(c.colore_blu_logo));
  root.style.setProperty('--blu-sfondo', hexToTripletta(c.colore_blu_sfondo));
  document.title = etichettaApp(c);
  const logo = urlLogo(c);
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((l) => {
    l.href = logo;
  });
};

export function ConfigurazioneProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConfigGruppo>(CONFIG_DEFAULT);

  const carica = useCallback(async () => {
    const { data, error } = await supabase.from('configurazione_gruppo').select('*').eq('id', 1).maybeSingle();
    if (error || !data) return; // se la tabella non c'è ancora restano i valori predefiniti
    const c = { ...CONFIG_DEFAULT, ...(data as Partial<ConfigGruppo>) };
    setGruppo(c);
    applica(c);
    setConfig(c);
  }, []);

  useEffect(() => { carica(); }, [carica]);

  return (
    <ConfigurazioneContext.Provider value={{ config, logoUrl: urlLogo(config), ricaricaConfigurazione: carica }}>
      {children}
    </ConfigurazioneContext.Provider>
  );
}

export function useConfigurazione() {
  const ctx = useContext(ConfigurazioneContext);
  if (!ctx) throw new Error('useConfigurazione deve essere usato dentro ConfigurazioneProvider');
  return ctx;
}