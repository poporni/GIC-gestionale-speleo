import { useEffect, useState, useMemo, useRef } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Socio } from '@/lib/types';

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition min-h-[46px]';

interface PartecipantiSelectProps {
  value: string[];
  onChange: (partecipanti: string[]) => void;
}

export default function PartecipantiSelect({ value, onChange }: PartecipantiSelectProps) {
  const [soci, setSoci] = useState<Socio[]>([]);
  const [tuttiLabel, setTuttiLabel] = useState<Set<string>>(new Set());
  const [ospitiNoti, setOspitiNoti] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase
      .from('soci')
      .select('id_socio, nome, cognome, anno_di_associazione, attivo, label_socio')
      .eq('attivo', true)
      .then(({ data }) =>
        setSoci(((data ?? []) as Socio[]).sort((x, y) => (x.label_socio ?? '').localeCompare(y.label_socio ?? '', 'it', { sensitivity: 'base' }))));
    // tutte le etichette dei soci (anche non attivi), per riconoscere gli ospiti
    supabase
      .from('soci')
      .select('label_socio')
      .then(({ data }) =>
        setTuttiLabel(new Set((data ?? []).map((r: { label_socio: string | null }) => (r.label_socio ?? '').trim().toLowerCase()))));
    // ospiti già inseriti in attività, progetti, uscite e pianificazione: si riproporranno, dal più frequente
    Promise.all([
      supabase.from('persone_esterne').select('nome'),
      ...['attivita', 'progetti', 'uscite_di_progetto', 'pianificazione'].map((t) =>
        supabase.from(t).select('ospiti_partecipanti').not('ospiti_partecipanti', 'is', null),
      ),
    ]).then(([elencoRis, ...risposte]) => {
      // se l'elenco delle persone esterne esiste, propone solo quelle (l'admin può toglierne dall'elenco)
      const elenco = elencoRis.error || !elencoRis.data
        ? null
        : new Set((elencoRis.data as { nome: string }[]).map((r) => r.nome.trim().toLowerCase()));
      const conteggio = new Map<string, { nome: string; n: number }>();
      for (const r of risposte) {
        for (const riga of (r.data ?? []) as { ospiti_partecipanti: string[] | null }[]) {
          for (const nome of riga.ospiti_partecipanti ?? []) {
            const chiave = nome.trim().toLowerCase();
            if (!chiave) continue;
            if (elenco && !elenco.has(chiave)) continue;
            const voce = conteggio.get(chiave) ?? { nome: nome.trim(), n: 0 };
            voce.n += 1;
            conteggio.set(chiave, voce);
          }
        }
      }
      // persone dell'elenco mai usate come ospiti: in fondo, in ordine alfabetico
      if (elencoRis.data) {
        for (const r of elencoRis.data as { nome: string }[]) {
          const k = r.nome.trim().toLowerCase();
          if (k && !conteggio.has(k)) conteggio.set(k, { nome: r.nome.trim(), n: 0 });
        }
      }
      setOspitiNoti(
        [...conteggio.values()]
          .sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'it', { sensitivity: 'base' }))
          .map((v) => v.nome),
      );
    });
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return soci.filter((s) => {
      const label = s.label_socio ?? '';
      if (value.includes(label)) return false;
      if (!q) return true;
      return label.toLowerCase().includes(q);
    });
  }, [soci, search, value]);

  const nuovoOspite = search.trim();
  const ospitiProposti = useMemo(() => {
    const q = search.trim().toLowerCase();
    const giaScelti = new Set(value.map((v) => v.toLowerCase()));
    const elenco = ospitiNoti.filter(
      (o) => !giaScelti.has(o.toLowerCase()) && !tuttiLabel.has(o.toLowerCase()) && (!q || o.toLowerCase().includes(q)),
    );
    return q ? elenco : elenco.slice(0, 8);
  }, [ospitiNoti, search, value, tuttiLabel]);
  const ospiteProponibile =
    nuovoOspite.length > 1 &&
    !value.some((v) => v.toLowerCase() === nuovoOspite.toLowerCase()) &&
    !tuttiLabel.has(nuovoOspite.toLowerCase()) &&
    !ospitiNoti.some((o) => o.toLowerCase() === nuovoOspite.toLowerCase());

  const aggiungi = (label: string) => {
    label = label.trim();
    if (!label || value.includes(label)) return;
    onChange([...value, label]);
    setSearch('');
  };

  const rimuovi = (label: string) => {
    onChange(value.filter((p) => p !== label));
  };

  return (
    <div className="relative" ref={ref}>
      <div
        className={`${inputClass} flex flex-wrap items-center gap-1.5 cursor-pointer`}
        onClick={() => setOpen((o) => !o)}
      >
        {value.length === 0 && <span className="text-slate-400 text-sm">Seleziona partecipanti…</span>}
        {value.map((p) => (
          <span
            key={p}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-blu-logo text-xs font-medium ${
              tuttiLabel.size > 0 && !tuttiLabel.has(p.trim().toLowerCase()) ? 'bg-slate-100 border border-dashed border-slate-300' : 'bg-giallo-sfondo'
            }`}
            title={tuttiLabel.size > 0 && !tuttiLabel.has(p.trim().toLowerCase()) ? 'Ospite esterno (non socio)' : undefined}
          >
            {p}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); rimuovi(p); }}
              className="text-blu-logo/50 hover:text-blu-logo"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-auto" />
      </div>

      {open && (
        <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <input
              autoFocus
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const primo = filtered[0];
                  if (primo?.label_socio) aggiungi(primo.label_socio);
                  else if (ospitiProposti[0]) aggiungi(ospitiProposti[0]);
                  else if (ospiteProponibile) aggiungi(nuovoOspite);
                }
              }}
              placeholder="Cerca un socio o scrivi un ospite…"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
            />
          </div>
          <ul className="max-h-52 overflow-y-auto">
            {filtered.length === 0 && ospitiProposti.length === 0 && !ospiteProponibile && (
              <li className="px-4 py-3 text-sm text-slate-400">Nessun socio attivo trovato.</li>
            )}
            {ospiteProponibile && (
              <li
                onClick={() => aggiungi(nuovoOspite)}
                className="px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition border-b border-slate-100"
              >
                <span className="text-slate-800">Aggiungi «{nuovoOspite}» come ospite esterno</span>
              </li>
            )}
            {ospitiProposti.length > 0 && (
              <li className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 bg-slate-50">
                Ospiti già inseriti
              </li>
            )}
            {ospitiProposti.map((o) => (
              <li
                key={`ospite-${o}`}
                onClick={() => aggiungi(o)}
                className="px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition"
              >
                <span className="text-slate-800">{o}</span>
                <span className="ml-2 text-xs text-slate-400">ospite</span>
              </li>
            ))}
            {ospitiProposti.length > 0 && filtered.length > 0 && (
              <li className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 bg-slate-50">
                Soci
              </li>
            )}
            {filtered.map((s) => (
              <li
                key={s.id_socio}
                onClick={() => aggiungi(s.label_socio ?? '')}
                className="px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition"
              >
                <span className="text-slate-800">{s.label_socio ?? s.id_socio}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}