import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { MaterialeV } from '@/lib/types';
import { perEtichettaArticolo } from '@/lib/ordinamento';

interface Voce {
  id: string;
  titolo: string;
  sottotitolo: string;
}

interface ModalSceltaProps {
  titolo: string;
  segnaposto: string;
  voci: Voce[];
  loading: boolean;
  errore: string | null;
  testoVuoto: string;
  onScegli: (id: string) => void;
  onClose: () => void;
}

function ModalScelta({ titolo, segnaposto, voci, loading, errore, testoVuoto, onScegli, onClose }: ModalSceltaProps) {
  const [query, setQuery] = useState('');
  const filtrate = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return voci;
    return voci.filter((v) => `${v.titolo} ${v.sottotitolo}`.toLowerCase().includes(q));
  }, [voci, query]);

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-2 sm:my-0">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">{titolo}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={segnaposto}
              className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
            />
          </div>

          {loading && (
            <div className="flex items-center justify-center py-8 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          )}

          {!loading && errore && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{errore}</div>
          )}

          {!loading && !errore && (
            <ul className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {filtrate.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">{testoVuoto}</li>}
              {filtrate.map((v) => (
                <li
                  key={v.id}
                  onClick={() => onScegli(v.id)}
                  className="px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition"
                >
                  <p className="text-slate-800">{v.titolo}</p>
                  {v.sottotitolo && <p className="text-xs text-slate-500 mt-0.5">{v.sottotitolo}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            Annulla
          </button>
        </div>
      </div>
    </div>
  );
}

/* Scelta del progetto (solo progetti aperti) per "Registra uscita" */
export function SceltaProgettoModal({ onScegli, onClose }: { onScegli: (idProgetto: string) => void; onClose: () => void }) {
  const [voci, setVoci] = useState<Voce[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('progetti_v')
      .select('id_progetto, label_progetto, descrizione_progetto, data_inizio_progetto')
      .eq('chiuso', false)
      .order('data_inizio_progetto', { ascending: false })
      .then(({ data, error }) => {
        if (error) setErrore(error.message);
        else {
          const righe = (data ?? []) as {
            id_progetto: string;
            label_progetto: string | null;
            descrizione_progetto: string | null;
          }[];
          setVoci(
            righe.map((p) => ({
              id: p.id_progetto,
              titolo: p.descrizione_progetto ?? p.label_progetto ?? p.id_progetto,
              sottotitolo: p.label_progetto ?? '',
            }))
          );
        }
        setLoading(false);
      });
  }, []);

  return (
    <ModalScelta
      titolo="Registra uscita: scegli il progetto"
      segnaposto="Cerca un progetto…"
      voci={voci}
      loading={loading}
      errore={errore}
      testoVuoto="Nessun progetto aperto."
      onScegli={onScegli}
      onClose={onClose}
    />
  );
}

/* Scelta dell'articolo (non rottamati) per "Movimenta su attività/progetto" */
export function SceltaArticoloModal({ onScegli, onClose }: { onScegli: (articolo: MaterialeV) => void; onClose: () => void }) {
  const [articoli, setArticoli] = useState<MaterialeV[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('materiale_v')
      .select('*')
      .eq('rottamato', false)
      .then(({ data, error }) => {
        if (error) setErrore(error.message);
        else setArticoli(((data ?? []) as MaterialeV[]).sort(perEtichettaArticolo));
        setLoading(false);
      });
  }, []);

  const voci: Voce[] = articoli.map((a) => ({
    id: a.codice_articolo,
    titolo: a.label_articolo ?? a.codice_articolo,
    sottotitolo: `${a.codice_articolo} · giacenza ${a.giacenza} · in giro ${a.in_giro}`,
  }));

  return (
    <ModalScelta
      titolo="Movimenta: scegli l'articolo"
      segnaposto="Cerca per etichetta o codice…"
      voci={voci}
      loading={loading}
      errore={errore}
      testoVuoto="Nessun articolo trovato."
      onScegli={(id) => {
        const a = articoli.find((x) => x.codice_articolo === id);
        if (a) onScegli(a);
      }}
      onClose={onClose}
    />
  );
}