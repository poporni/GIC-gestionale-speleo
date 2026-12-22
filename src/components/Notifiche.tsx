import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, MessageSquare, CheckCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { EVENTO_NOTIFICHE } from '@/lib/notificheEvento';

export interface Notifica {
  id: number;
  id_attivita: string | null;
  id_uscita: string | null;
  id_progetto: string | null;
  autore: string | null;
  testo: string;
  creato_il: string;
  letto: boolean;
  relazione: string | null;
  sulla_mia: boolean;
}

const INTERVALLO_MS = 60_000;

const quando = (s: string) => {
  const d = new Date(s);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'adesso';
  if (min < 60) return `${min} min fa`;
  const ore = Math.round(min / 60);
  if (ore < 24) return `${ore} ${ore === 1 ? 'ora' : 'ore'} fa`;
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

interface Props {
  /* pagina corrente: cambiando pagina le notifiche si rileggono */
  pagina: string;
  onApri: (n: Notifica) => void;
}

/* Campanella in alto a destra con il numero dei commenti da leggere */
export default function Notifiche({ pagina, onApri }: Props) {
  const { user } = useAuth();
  const [elenco, setElenco] = useState<Notifica[]>([]);
  const [disponibile, setDisponibile] = useState(true);
  const [aperto, setAperto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const carica = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase.rpc('mie_notifiche');
    if (error) {
      /* database non ancora aggiornato: la campanella non compare */
      if (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01' || error.code === 'PGRST205') setDisponibile(false);
      return;
    }
    setDisponibile(true);
    setElenco((data ?? []) as Notifica[]);
  }, [user]);

  useEffect(() => { void carica(); }, [carica, pagina]);

  useEffect(() => {
    const ogniMinuto = window.setInterval(() => { if (!document.hidden) void carica(); }, INTERVALLO_MS);
    const alRitorno = () => { if (!document.hidden) void carica(); };
    const suRichiesta = () => { void carica(); };
    document.addEventListener('visibilitychange', alRitorno);
    window.addEventListener(EVENTO_NOTIFICHE, suRichiesta);
    return () => {
      window.clearInterval(ogniMinuto);
      document.removeEventListener('visibilitychange', alRitorno);
      window.removeEventListener(EVENTO_NOTIFICHE, suRichiesta);
    };
  }, [carica]);

  useEffect(() => {
    if (!aperto) return;
    const fuori = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAperto(false); };
    document.addEventListener('mousedown', fuori);
    return () => document.removeEventListener('mousedown', fuori);
  }, [aperto]);

  if (!disponibile) return null;

  const nonLette = elenco.filter((n) => !n.letto).length;

  const apri = async (n: Notifica) => {
    setAperto(false);
    if (!n.letto) {
      setElenco((prev) => prev.map((x) => (x.id === n.id ? { ...x, letto: true } : x)));
      await supabase.rpc('segna_notifiche_lette', { p_ids: [n.id] });
    }
    onApri(n);
  };

  const tutteLette = async () => {
    setElenco((prev) => prev.map((x) => ({ ...x, letto: true })));
    await supabase.rpc('segna_notifiche_lette', { p_ids: null });
  };

  return (
    <div className="relative ml-auto" ref={ref}>
      <button
        onClick={() => { setAperto((v) => !v); if (!aperto) void carica(); }}
        title="Notifiche"
        aria-label={nonLette > 0 ? `Notifiche: ${nonLette} da leggere` : 'Notifiche'}
        className="relative p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition"
      >
        <Bell className="w-6 h-6" />
        {nonLette > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[1.25rem] h-5 px-1 rounded-full bg-giallo-logo text-blu-logo text-[11px] font-bold flex items-center justify-center">
            {nonLette > 99 ? '99+' : nonLette}
          </span>
        )}
      </button>

      {aperto && (
        <div className="absolute right-0 top-full mt-2 w-[22rem] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <p className="font-semibold text-blu-logo text-sm">Notifiche</p>
            {nonLette > 0 && (
              <button onClick={tutteLette} className="flex items-center gap-1 text-xs text-slate-500 hover:text-blu-logo transition">
                <CheckCheck className="w-3.5 h-3.5" />
                Segna tutte come lette
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {elenco.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-slate-400">Nessuna notifica.</p>
            )}
            {elenco.map((n) => (
              <button
                key={n.id}
                onClick={() => apri(n)}
                className={`w-full text-left px-4 py-3 border-b border-slate-50 hover:bg-giallo-sfondo/60 transition flex gap-3 ${n.letto ? '' : 'bg-giallo-sfondo/40'}`}
              >
                <MessageSquare className={`w-4 h-4 mt-0.5 shrink-0 ${n.letto ? 'text-slate-300' : 'text-blu-logo'}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm text-slate-800 ${n.letto ? '' : 'font-semibold'}`}>
                    {n.autore ?? 'Un utente'} ha commentato {n.sulla_mia ? 'una tua relazione' : 'una relazione dove hai commentato'}
                  </span>
                  <span className="block text-xs text-slate-500 truncate">{n.relazione}</span>
                  <span className="block text-xs text-slate-600 mt-1 line-clamp-2">{n.testo}</span>
                  <span className="block text-[11px] text-slate-400 mt-1">{quando(n.creato_il)}</span>
                </span>
                {!n.letto && <span className="w-2 h-2 rounded-full bg-giallo-logo mt-1.5 shrink-0" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
