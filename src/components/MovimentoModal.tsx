import { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  ChevronDown,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { ArticoloOption, MovimentoArricchito } from '@/lib/types';

const TODAY = new Date().toISOString().slice(0, 10);

interface FormState {
  carico_scarico: 'Carico' | 'Scarico' | null;
  codice_articolo: string;
  pezzi: string;
  data: string;
}

const emptyForm = (): FormState => ({
  carico_scarico: null,
  codice_articolo: '',
  pezzi: '',
  data: TODAY,
});

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

interface MovimentoModalProps {
  open: boolean;
  onClose: () => void;
  articoli: ArticoloOption[];
  editing: MovimentoArricchito | null;
  fixedArticolo?: string;
  onSaved: () => void;
}

export default function MovimentoModal({
  open,
  onClose,
  articoli,
  editing,
  fixedArticolo,
  onSaved,
}: MovimentoModalProps) {
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [artSearch, setArtSearch] = useState('');
  const [artOpen, setArtOpen] = useState(false);
  const artRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editing) {
      setForm({
        carico_scarico: editing.carico_scarico,
        codice_articolo: editing.codice_articolo,
        pezzi: String(editing.carico_scarico === 'Carico' ? (editing.pezzi_nuovi ?? '') : (editing.pezzi_rottamati ?? '')),
        data: (editing.carico_scarico === 'Carico' ? editing.data_carico : editing.data_scarico) ?? TODAY,
      });
      const art = articoli.find((a) => a.codice_articolo === editing.codice_articolo);
      setArtSearch(art?.label_articolo ?? editing.codice_articolo);
    } else {
      setForm({
        ...emptyForm(),
        codice_articolo: fixedArticolo ?? '',
      });
      if (fixedArticolo) {
        const art = articoli.find((a) => a.codice_articolo === fixedArticolo);
        setArtSearch(art?.label_articolo ?? fixedArticolo);
      } else {
        setArtSearch('');
      }
    }
  }, [open, editing, fixedArticolo, articoli]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (artRef.current && !artRef.current.contains(e.target as Node)) setArtOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const artFiltered = useMemo(() => {
    const q = artSearch.trim().toLowerCase();
    if (!q) return articoli;
    return articoli.filter((a) =>
      (a.label_articolo ?? '').toLowerCase().includes(q) ||
      a.codice_articolo.toLowerCase().includes(q)
    );
  }, [articoli, artSearch]);

  const selectedArticolo = articoli.find((a) => a.codice_articolo === form.codice_articolo);
  const giacenzaAttuale = selectedArticolo?.giacenza ?? 0;
  const pezziInt = parseInt(form.pezzi, 10);
  const scaricaInEccesso = form.carico_scarico === 'Scarico' && !isNaN(pezziInt) && pezziInt > giacenzaAttuale;

  const handleSave = async () => {
    setFormError(null);
    if (!form.carico_scarico) { setFormError('Seleziona Carico o Scarico.'); return; }
    if (!form.codice_articolo) { setFormError('Seleziona un articolo.'); return; }
    if (!form.pezzi || isNaN(pezziInt) || pezziInt <= 0) { setFormError('Inserisci un numero di pezzi maggiore di 0.'); return; }
    if (!form.data) { setFormError('La data è obbligatoria.'); return; }

    setSaving(true);
    const payload =
      form.carico_scarico === 'Carico'
        ? {
            carico_scarico: 'Carico' as const,
            codice_articolo: form.codice_articolo,
            pezzi_nuovi: pezziInt,
            pezzi_rottamati: null,
            data_carico: form.data,
            data_scarico: null,
          }
        : {
            carico_scarico: 'Scarico' as const,
            codice_articolo: form.codice_articolo,
            pezzi_nuovi: null,
            pezzi_rottamati: pezziInt,
            data_carico: null,
            data_scarico: form.data,
          };

    let err: string | null = null;
    if (editing) {
      const { error } = await supabase
        .from('carico_scarico_magazzino')
        .update(payload)
        .eq('id_carico_scarico_materiale', editing.id_carico_scarico_materiale);
      err = error?.message ?? null;
    } else {
      const { error } = await supabase
        .from('carico_scarico_magazzino')
        .insert(payload);
      err = error?.message ?? null;
    }

    setSaving(false);
    if (err) { setFormError(err); return; }
    onSaved();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">
            {editing ? 'Modifica movimento' : 'Registra movimento'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Carico o scarico?</label>
            <div className="flex gap-2">
              {(['Carico', 'Scarico'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, carico_scarico: t }))}
                  className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
                    form.carico_scarico === t
                      ? t === 'Carico'
                        ? 'bg-giallo-logo text-blu-logo shadow'
                        : 'bg-blu-logo text-white shadow'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={labelClass}>Articolo</label>
            {fixedArticolo ? (
              <div className={`${inputClass} bg-slate-100 cursor-not-allowed`}>
                {selectedArticolo?.label_articolo ?? fixedArticolo}
              </div>
            ) : (
              <div className="relative" ref={artRef}>
                <div
                  className={`${inputClass} flex items-center justify-between cursor-pointer`}
                  onClick={() => { setArtOpen((o) => !o); }}
                >
                  <span className={form.codice_articolo ? 'text-slate-800' : 'text-slate-400'}>
                    {form.codice_articolo
                      ? (articoli.find((a) => a.codice_articolo === form.codice_articolo)?.label_articolo ?? form.codice_articolo)
                      : 'Seleziona articolo…'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </div>

                {artOpen && (
                  <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                    <div className="p-2 border-b border-slate-100">
                      <input
                        autoFocus
                        type="text"
                        value={artSearch}
                        onChange={(e) => setArtSearch(e.target.value)}
                        placeholder="Cerca…"
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
                      />
                    </div>
                    <ul className="max-h-52 overflow-y-auto">
                      {artFiltered.length === 0 && (
                        <li className="px-4 py-3 text-sm text-slate-400">Nessun risultato.</li>
                      )}
                      {artFiltered.map((a) => (
                        <li
                          key={a.codice_articolo}
                          onClick={() => {
                            setForm((f) => ({ ...f, codice_articolo: a.codice_articolo }));
                            setArtSearch('');
                            setArtOpen(false);
                          }}
                          className={`px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition ${
                            form.codice_articolo === a.codice_articolo ? 'bg-giallo-sfondo/60 font-medium' : ''
                          }`}
                        >
                          <span className="text-slate-800">{a.label_articolo ?? a.codice_articolo}</span>
                          <span className="ml-2 text-slate-400 text-xs">{a.codice_articolo}</span>
                          <span className="ml-1 text-slate-400 text-xs">— giacenza: {a.giacenza}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {form.carico_scarico && (
            <>
              <div>
                <label className={labelClass}>
                  {form.carico_scarico === 'Carico' ? 'Nr pezzi nuovi' : 'Nr pezzi rottamati'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.pezzi}
                  onChange={(e) => setForm((f) => ({ ...f, pezzi: e.target.value }))}
                  placeholder="Es. 1"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  {form.carico_scarico === 'Carico' ? 'Data acquisto' : 'Data rottamazione'}
                </label>
                <input
                  type="date"
                  value={form.data}
                  onChange={(e) => setForm((f) => ({ ...f, data: e.target.value }))}
                  className={inputClass}
                />
              </div>

              {scaricaInEccesso && (
                <div className="flex items-start gap-2 rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Stai rottamando <strong>{pezziInt}</strong> pezzi ma la giacenza attuale è{' '}
                    <strong>{giacenzaAttuale}</strong>. Il movimento verrà comunque registrato.
                  </span>
                </div>
              )}
            </>
          )}

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            Annulla
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {editing ? 'Salva modifiche' : 'Registra'}
          </button>
        </div>
      </div>
    </div>
  );
}
