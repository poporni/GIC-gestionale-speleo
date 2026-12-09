import { useEffect, useState, useMemo } from 'react';
import { CalendarDays, FolderKanban, Loader2, AlertCircle, ArrowUpFromLine } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Socio } from '@/lib/types';
import type { RigaMovimento } from '@/components/RigaMaterialeModal';

export interface MovimentoArticolo extends RigaMovimento {
  destinazione_tipo: 'Attività' | 'Progetto';
  id_destinazione: string;
  destinazione: string | null;
  id_magazziniere: number | null;
  id_socio: number | null;
}

interface MaterialeArticoloTabProps {
  codiceArticolo: string;
  onApriDestinazione: (m: MovimentoArticolo) => void;
}

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

export default function MaterialeArticoloTab({ codiceArticolo, onApriDestinazione }: MaterialeArticoloTabProps) {
  const [righe, setRighe] = useState<MovimentoArticolo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [etichetteSoci, setEtichetteSoci] = useState<Map<number, string>>(new Map());
  const [etichetteMagazzinieri, setEtichetteMagazzinieri] = useState<Map<number, string>>(new Map());

  useEffect(() => {
    let attivo = true;
    setLoading(true);
    setError(null);
    Promise.all([
      supabase
        .from('trasferimenti_unificati')
        .select('*')
        .eq('codice_articolo', codiceArticolo)
        .order('data', { ascending: false }),
      supabase.from('soci').select('id_socio, label_socio'),
      supabase.from('magazzinieri_v').select('id_magazziniere, label_magazziniere'),
    ]).then(([trRes, sociRes, magRes]) => {
      if (!attivo) return;
      if (trRes.error) setError(trRes.error.message);
      else {
        const mapped = ((trRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
          id: String(r.id_riga),
          destinazione_tipo: r.destinazione_tipo as 'Attività' | 'Progetto',
          id_destinazione: String(r.id_destinazione),
          destinazione: (r.destinazione as string | null) ?? null,
          data_trasferimento_materiale: r.data as string | null,
          ingresso_uscita: r.ingresso_uscita as 'Consegna' | 'Riconsegna',
          codice_articolo: r.codice_articolo as string | null,
          pezzi_consegnati: r.pezzi_consegnati as number | null,
          pezzi_restituiti: r.pezzi_restituiti as number | null,
          numero_per_in_giro: r.numero_per_in_giro as number | null,
          id_magazziniere: (r.id_magazziniere as number | null) ?? null,
          id_socio: (r.id_socio as number | null) ?? null,
        }));
        setRighe(mapped);
      }
      if (!sociRes.error) {
        const m = new Map<number, string>();
        for (const s of (sociRes.data ?? []) as Socio[]) m.set(s.id_socio, s.label_socio ?? String(s.id_socio));
        setEtichetteSoci(m);
      }
      if (!magRes.error) {
        const m = new Map<number, string>();
        for (const g of (magRes.data ?? []) as { id_magazziniere: number; label_magazziniere: string | null }[]) {
          m.set(g.id_magazziniere, g.label_magazziniere ?? String(g.id_magazziniere));
        }
        setEtichetteMagazzinieri(m);
      }
      setLoading(false);
    });
    return () => { attivo = false; };
  }, [codiceArticolo]);

  /* Riepilogo "In giro per destinazione" */
  const perDestinazione = useMemo(() => {
    const mappa = new Map<string, { tipo: 'Attività' | 'Progetto'; id: string; etichetta: string; giro: number }>();
    for (const r of righe) {
      const k = `${r.destinazione_tipo}-${r.id_destinazione}`;
      const v = mappa.get(k) ?? {
        tipo: r.destinazione_tipo,
        id: r.id_destinazione,
        etichetta: r.destinazione ?? r.id_destinazione,
        giro: 0,
      };
      v.giro += r.numero_per_in_giro ?? 0;
      mappa.set(k, v);
    }
    return Array.from(mappa.values()).sort((a, b) =>
      b.giro - a.giro || a.etichetta.localeCompare(b.etichetta, 'it')
    );
  }, [righe]);

  return (
    <div className="space-y-5">
      {loading && (
        <div className="flex items-center justify-center py-12 gap-3 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-sm">Caricamento movimenti…</span>
        </div>
      )}

      {!loading && error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Errore nel caricamento</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Riepilogo In giro per destinazione */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-blu-logo mb-3">In giro per destinazione</h3>
            {perDestinazione.length === 0 ? (
              <p className="text-sm text-slate-500">Nessuna copia in giro: questo articolo non è stato movimentato su attività o progetti.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {perDestinazione.map((d) => (
                  <button
                    key={`${d.tipo}-${d.id}`}
                    onClick={() => onApriDestinazione({ destinazione_tipo: d.tipo, id_destinazione: d.id, destinazione: d.etichetta } as MovimentoArticolo)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition hover:shadow-sm ${
                      d.giro > 0
                        ? 'bg-giallo-sfondo/60 border-giallo-logo'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                        d.tipo === 'Attività' ? 'bg-blu-sfondo text-blu-logo' : 'bg-giallo-logo text-blu-logo'
                      }`}
                    >
                      {d.tipo === 'Attività' ? <CalendarDays className="w-3.5 h-3.5" /> : <FolderKanban className="w-3.5 h-3.5" />}
                      {d.tipo}
                    </span>
                    <span className="text-slate-800 font-medium truncate flex-1">{d.etichetta}</span>
                    {d.giro > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-blu-logo whitespace-nowrap">
                        <ArrowUpFromLine className="w-4 h-4 text-orange-500" />
                        Ancora in giro: {d.giro}
                      </span>
                    )}
                  </button>
                ))}
                {perDestinazione.every((d) => d.giro <= 0) && (
                  <p className="text-xs text-slate-500">Nessuna copia in giro: tutto il materiale è stato riconsegnato.</p>
                )}
              </div>
            )}
          </div>

          {/* Lista movimenti (sola lettura) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-blu-logo mb-3">N movimenti: {righe.length}</h3>
            {righe.length === 0 ? (
              <p className="text-sm text-slate-500">Nessun movimento registrato per questo articolo.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-4 font-semibold">Data</th>
                      <th className="py-2 pr-4 font-semibold">Destinazione</th>
                      <th className="py-2 pr-4 font-semibold">Tipo</th>
                      <th className="py-2 pr-4 font-semibold">Pezzi</th>
                      <th className="py-2 pr-4 font-semibold">Socio che preleva</th>
                      <th className="py-2 font-semibold">Magazziniere</th>
                    </tr>
                  </thead>
                  <tbody>
                    {righe.map((r) => (
                      <tr key={r.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                        <td className="py-2 pr-4 text-blu-logo font-medium whitespace-nowrap">{fmtData(r.data_trasferimento_materiale)}</td>
                        <td className="py-2 pr-4">
                          <button
                            onClick={() => onApriDestinazione(r)}
                            className="inline-flex items-center gap-2 text-blu-logo hover:underline"
                          >
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                                r.destinazione_tipo === 'Attività' ? 'bg-blu-sfondo text-blu-logo' : 'bg-giallo-sfondo text-blu-logo'
                              }`}
                            >
                              {r.destinazione_tipo}
                            </span>
                            {r.destinazione ?? r.id_destinazione}
                          </button>
                        </td>
                        <td className="py-2 pr-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                              r.ingresso_uscita === 'Consegna' ? 'bg-blu-sfondo text-blu-logo' : 'bg-giallo-sfondo text-blu-logo'
                            }`}
                          >
                            {r.ingresso_uscita}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-slate-700 font-medium">
                          {r.numero_per_in_giro != null && r.numero_per_in_giro > 0 ? '+' : ''}
                          {r.numero_per_in_giro ?? 0}
                        </td>
                        <td className="py-2 pr-4 text-slate-700 whitespace-nowrap">
                          {r.id_socio != null ? etichetteSoci.get(r.id_socio) ?? '—' : '—'}
                        </td>
                        <td className="py-2 text-slate-700 whitespace-nowrap">
                          {r.id_magazziniere != null ? etichetteMagazzinieri.get(r.id_magazziniere) ?? '—' : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
