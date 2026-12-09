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
  const ospiteProponibile =
    nuovoOspite.length > 1 &&
    !value.some((v) => v.toLowerCase() === nuovoOspite.toLowerCase()) &&
    !tuttiLabel.has(nuovoOspite.toLowerCase());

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
                  else if (ospiteProponibile) aggiungi(nuovoOspite);
                }
              }}
              placeholder="Cerca un socio o scrivi un ospite…"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
            />
          </div>
          <ul className="max-h-52 overflow-y-auto">
            {filtered.length === 0 && !ospiteProponibile && (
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