import { useEffect, useMemo, useState } from 'react';
import { Loader2, Package } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';

type TipoDest = 'Attività' | 'Progetto';

interface RigaVista {
  id_riga: string;
  destinazione_tipo: TipoDest;
  id_destinazione: string | null;
  destinazione: string | null;
  codice_articolo: string | null;
  numero_per_in_giro: number | null;
  id_socio: number | null;
}

interface Voce {
  chiave: string;
  tipo: TipoDest;
  destinazione: string;
  articolo: string;
  codice: string;
  pezzi: number;
  presso: string;
}

const PAGINA = 1000;
const collator = new Intl.Collator('it', { numeric: true });

const selectClass =
  'px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer';

/* Materiale ancora in giro, per progetto e per attività, tutto insieme.
   Situazione attuale: non dipende dall'anno né dagli altri filtri della pagina. */
export default function MaterialeInGiro() {
  const [righe, setRighe] = useState<RigaVista[]>([]);
  const [articoli, setArticoli] = useState<Map<string, string>>(new Map());
  const [soci, setSoci] = useState<Map<number, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [filtroTipo, setFiltroTipo] = useState<'tutti' | TipoDest>('tutti');

  useEffect(() => {
    let attivo = true;
    const carica = async () => {
      setLoading(true);
      setErrore(null);
      try {
        const tutte: RigaVista[] = [];
        for (let from = 0; ; from += PAGINA) {
          const { data, error } = await supabase
            .from('trasferimenti_unificati')
            .select('id_riga, destinazione_tipo, id_destinazione, destinazione, codice_articolo, numero_per_in_giro, id_socio')
            .order('id_riga', { ascending: true })
            .range(from, from + PAGINA - 1);
          if (error) throw new Error(error.message);
          const pag = (data ?? []) as RigaVista[];
          tutte.push(...pag);
          if (pag.length < PAGINA) break;
        }
        const [artRes, sociRes] = await Promise.all([
          supabase.from('materiale_v').select('codice_articolo, label_articolo'),
          supabase.from('soci').select('id_socio, label_socio'),
        ]);
        if (!attivo) return;
        const mA = new Map<string, string>();
        for (const a of (artRes.data ?? []) as { codice_articolo: string; label_articolo: string | null }[]) {
          mA.set(a.codice_articolo, a.label_articolo ?? a.codice_articolo);
        }
        const mS = new Map<number, string>();
        for (const s of (sociRes.data ?? []) as { id_socio: number; label_socio: string | null }[]) {
          mS.set(s.id_socio, s.label_socio ?? String(s.id_socio));
        }
        setRighe(tutte);
        setArticoli(mA);
        setSoci(mS);
      } catch (e) {
        if (attivo) setErrore(e instanceof Error ? e.message : 'Errore nel caricamento del materiale in giro.');
      } finally {
        if (attivo) setLoading(false);
      }
    };
    carica();
    return () => { attivo = false; };
  }, []);

  /* Una voce per destinazione e articolo: saldo netto (consegne meno riconsegne), solo se maggiore di 0.
     Per i progetti indica anche i soci che hanno il materiale (saldo positivo). */
  const voci = useMemo<Voce[]>(() => {
    const mappa = new Map<
      string,
      { tipo: TipoDest; destinazione: string; codice: string; pezzi: number; soci: Map<number | null, number> }
    >();
    for (const r of righe) {
      if (!r.codice_articolo || !r.id_destinazione) continue;
      const chiave = `${r.destinazione_tipo}|${r.id_destinazione}|${r.codice_articolo}`;
      const v = mappa.get(chiave) ?? {
        tipo: r.destinazione_tipo,
        destinazione: r.destinazione ?? r.id_destinazione,
        codice: r.codice_articolo,
        pezzi: 0,
        soci: new Map<number | null, number>(),
      };
      const n = r.numero_per_in_giro ?? 0;
      v.pezzi += n;
      v.soci.set(r.id_socio, (v.soci.get(r.id_socio) ?? 0) + n);
      mappa.set(chiave, v);
    }
    const out: Voce[] = [];
    for (const [chiave, v] of mappa.entries()) {
      if (v.pezzi <= 0) continue;
      const presso =
        v.tipo === 'Progetto'
          ? Array.from(v.soci.entries())
              .filter(([, n]) => n > 0)
              .map(([id, n]) => `${id != null ? soci.get(id) ?? String(id) : '—'} (${n})`)
              .join('; ')
          : '—';
      out.push({
        chiave,
        tipo: v.tipo,
        destinazione: v.destinazione,
        articolo: articoli.get(v.codice) ?? v.codice,
        codice: v.codice,
        pezzi: v.pezzi,
        presso: presso || '—',
      });
    }
    /* Prima le destinazioni più recenti (l'etichetta inizia con la data), poi gli articoli in ordine alfabetico */
    return out.sort(
      (a, b) => b.destinazione.localeCompare(a.destinazione) || collator.compare(a.articolo, b.articolo)
    );
  }, [righe, articoli, soci]);

  const visibili = useMemo(
    () => (filtroTipo === 'tutti' ? voci : voci.filter((v) => v.tipo === filtroTipo)),
    [voci, filtroTipo]
  );

  const riepilogo = useMemo(() => {
    return {
      pezzi: visibili.reduce((s, v) => s + v.pezzi, 0),
      destinazioni: new Set(visibili.map((v) => `${v.tipo}|${v.destinazione}`)).size,
      articoli: new Set(visibili.map((v) => v.codice)).size,
    };
  }, [visibili]);

  const colonne: CsvColumn<Voce>[] = [
    { header: 'Tipo', value: (v) => v.tipo },
    { header: 'Destinazione', value: (v) => v.destinazione },
    { header: 'Articolo', value: (v) => v.articolo },
    { header: 'Codice', value: (v) => v.codice },
    { header: 'Pezzi in giro', value: (v) => v.pezzi },
    { header: 'In carico a', value: (v) => v.presso },
  ];

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-blu-logo flex items-center gap-2">
            <Package className="w-4 h-4 shrink-0" />
            Materiale in giro
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Situazione attuale per progetto e attività: non dipende dall'anno e dagli altri filtri della pagina.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value as 'tutti' | TipoDest)}
            className={selectClass}
          >
            <option value="tutti">Progetti e attività</option>
            <option value="Progetto">Solo progetti</option>
            <option value="Attività">Solo attività</option>
          </select>
          <EsportaCsvButton righe={visibili} colonne={colonne} nomePagina="materiale_in_giro" />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-blu-logo" />
        </div>
      ) : errore ? (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          Errore nel caricamento del materiale in giro: {errore}
        </p>
      ) : visibili.length === 0 ? (
        <p className="text-sm text-slate-500">Nessun materiale in giro.</p>
      ) : (
        <>
          <p className="text-sm text-slate-600 mb-3">
            <strong className="text-blu-logo">{riepilogo.pezzi}</strong> pezzi in giro, di{' '}
            <strong className="text-blu-logo">{riepilogo.articoli}</strong>{' '}
            {riepilogo.articoli === 1 ? 'articolo' : 'articoli'}, in{' '}
            <strong className="text-blu-logo">{riepilogo.destinazioni}</strong>{' '}
            {riepilogo.destinazioni === 1 ? 'destinazione' : 'destinazioni'}.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-semibold">Tipo</th>
                  <th className="py-2 pr-4 font-semibold">Destinazione</th>
                  <th className="py-2 pr-4 font-semibold">Articolo</th>
                  <th className="py-2 pr-4 font-semibold">Pezzi</th>
                  <th className="py-2 font-semibold">In carico a</th>
                </tr>
              </thead>
              <tbody>
                {visibili.map((v) => (
                  <tr key={v.chiave} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 align-top">
                    <td className="py-2 pr-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                          v.tipo === 'Progetto' ? 'bg-blu-sfondo text-blu-logo' : 'bg-giallo-sfondo text-blu-logo'
                        }`}
                      >
                        {v.tipo}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-blu-logo font-medium">{v.destinazione}</td>
                    <td className="py-2 pr-4 text-slate-700">
                      {v.articolo}
                      <span className="text-xs text-slate-500 ml-2">({v.codice})</span>
                    </td>
                    <td className="py-2 pr-4 text-slate-700 font-semibold">{v.pezzi}</td>
                    <td className="py-2 text-slate-700">{v.presso}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
