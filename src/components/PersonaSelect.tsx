import { useEffect, useState, useMemo, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Socio } from '@/lib/types';

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';

interface PersonaSelectProps {
  value: string;
  onChange: (label: string) => void;
  placeholder?: string;
}

export default function PersonaSelect({ value, onChange, placeholder }: PersonaSelectProps) {
  const [soci, setSoci] = useState<Socio[]>([]);
  const [esterne, setEsterne] = useState<string[]>([]);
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
  }, []);

  /* persone esterne già usate (organizzatori e ospiti che non sono soci) */
  useEffect(() => {
    supabase
      .from('persone_esterne')
      .select('nome')
      .then(({ data, error }) => {
        if (error || !data) return;
        setEsterne((data as { nome: string }[]).map((r) => r.nome).sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' })));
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
    if (!q) return soci;
    return soci.filter((s) => (s.label_socio ?? '').toLowerCase().includes(q));
  }, [soci, search]);

  const esterneFiltrate = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? esterne.filter((n) => n.toLowerCase().includes(q)) : esterne;
  }, [esterne, search]);
  const nomeLiberoNuovo = search.trim() && !soci.some((s) => (s.label_socio ?? '').toLowerCase() === search.trim().toLowerCase())
    && !esterne.some((n) => n.toLowerCase() === search.trim().toLowerCase());

  return (
    <div className="relative" ref={ref}>
      <div
        className={`${inputClass} flex items-center justify-between cursor-pointer`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={value ? 'text-slate-800' : 'text-slate-400'}>
          {value || placeholder || 'Seleziona o digita un nome…'}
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
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const libero = search.trim();
                  if (libero) {
                    onChange(libero);
                    setSearch('');
                    setOpen(false);
                  }
                }
              }}
              placeholder="Cerca o digita un nome libero…"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
            />
          </div>
          <ul className="max-h-52 overflow-y-auto">
            {nomeLiberoNuovo && (
              <li
                onClick={() => {
                  onChange(search.trim());
                  setSearch('');
                  setOpen(false);
                }}
                className="px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition"
              >
                <span className="text-blu-logo font-medium">Usa «{search.trim()}»</span>
                <span className="ml-2 text-slate-400 text-xs">(nome libero)</span>
              </li>
            )}
            {filtered.map((s) => (
              <li
                key={s.id_socio}
                onClick={() => {
                  onChange(s.label_socio ?? '');
                  setSearch('');
                  setOpen(false);
                }}
                className={`px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition ${
                  value === s.label_socio ? 'bg-giallo-sfondo/60 font-medium' : ''
                }`}
              >
                <span className="text-slate-800">{s.label_socio ?? s.id_socio}</span>
              </li>
            ))}
            {esterneFiltrate.length > 0 && (
              <li className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-50 border-t border-slate-100">
                Persone esterne
              </li>
            )}
            {esterneFiltrate.map((n) => (
              <li
                key={`e-${n}`}
                onClick={() => {
                  onChange(n);
                  setSearch('');
                  setOpen(false);
                }}
                className={`px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition ${
                  value === n ? 'bg-giallo-sfondo/60 font-medium' : ''
                }`}
              >
                <span className="text-slate-800">{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}