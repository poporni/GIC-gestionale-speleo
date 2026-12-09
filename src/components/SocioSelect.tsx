import { useEffect, useState, useMemo, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Socio } from '@/lib/types';

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';

interface SocioSelectProps {
  value: number | null;
  onChange: (id_socio: number | null) => void;
}

export function useSociAttivi() {
  const [soci, setSoci] = useState<Socio[]>([]);

  useEffect(() => {
    supabase
      .from('soci')
      .select('id_socio, nome, cognome, anno_di_associazione, attivo, label_socio')
      .eq('attivo', true)
      .then(({ data }) =>
        setSoci(
          ((data ?? []) as Socio[]).sort((a, b) =>
            (a.label_socio ?? '').localeCompare(b.label_socio ?? '', 'it', { sensitivity: 'base' })
          )
        )
      );
  }, []);

  return soci;
}

export default function SocioSelect({ value, onChange }: SocioSelectProps) {
  const soci = useSociAttivi();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return soci;
    return soci.filter((s) => (s.label_socio ?? '').toLowerCase().includes(q));
  }, [soci, search]);

  const selected = soci.find((s) => s.id_socio === value) ?? null;

  return (
    <div className="relative" ref={ref}>
      <div
        className={`${inputClass} flex items-center justify-between cursor-pointer`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={selected ? 'text-slate-800' : 'text-slate-400'}>
          {selected?.label_socio ?? 'Seleziona socio…'}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </div>

      {open && (
        <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <input
              autoFocus
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca…"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
            />
          </div>
          <ul className="max-h-52 overflow-y-auto">
            {filtered.length === 0 && (
              <li className="px-4 py-3 text-sm text-slate-400">Nessun risultato.</li>
            )}
            {filtered.map((s) => (
              <li
                key={s.id_socio}
                onClick={() => {
                  onChange(s.id_socio);
                  setSearch('');
                  setOpen(false);
                }}
                className={`px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition ${
                  value === s.id_socio ? 'bg-giallo-sfondo/60 font-medium' : ''
                }`}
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
