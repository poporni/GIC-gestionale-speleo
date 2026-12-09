import { useEffect, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { MaterialeV, Tipologia } from '@/lib/types';

interface Props {
  open: boolean;
  articolo: MaterialeV;
  tipologie: Tipologia[];
  onClose: () => void;
  onSaved: () => void;
}

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

const ANCORAGGI = ['vrillee', 'coudee', 'anello'] as const;
const FORME = ['asimmetrico (D)', 'falsamaglia', 'simmetrico (ovale)', 'HMS (Pera)'] as const;

export default function ModificaArticoloModal({ open, articolo, tipologie, onClose, onSaved }: Props) {
  const [tipologia, setTipologia] = useState('');
  const [marca, setMarca] = useState('');
  const [modello, setModello] = useState('');
  const [anno, setAnno] = useState('');
  const [lunghezza, setLunghezza] = useState('');
  const [ancoraggio, setAncoraggio] = useState('');
  const [forma, setForma] = useState('');
  const [sicura, setSicura] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const a = articolo as unknown as Record<string, unknown>;
    setTipologia((a.codice_tipologia as string) ?? '');
    setMarca((a.marca as string) ?? '');
    setModello((a.modello as string) ?? '');
    setAnno(a.anno_fabbricazione != null ? String(a.anno_fabbricazione) : '');
    setLunghezza(a.lunghezza_corda != null ? String(a.lunghezza_corda) : '');
    setAncoraggio((a.tipo_ancoraggio as string) ?? '');
    setForma((a.forma_moschettone as string) ?? '');
    setSicura((a.sicura_moschettone as boolean | null) ?? null);
    setNote((a.note as string) ?? '');
    setError(null);
  }, [open, articolo]);

  if (!open) return null;

  const prefix = tipologia.slice(0, 3).toUpperCase();
  const showLunghezza = prefix === 'CRD' || prefix === 'CDN' || prefix === 'FTT';
  const showAncoraggio = prefix === 'NCR';
  const showMoschettone = prefix === 'MSC';

  const salva = async () => {
    setError(null);
    if (!tipologia) { setError('Seleziona una tipologia.'); return; }
    const annoNum = parseInt(anno, 10);
    if (!anno || isNaN(annoNum) || annoNum < 1950) { setError("L'anno di fabbricazione è obbligatorio (intero ≥ 1950)."); return; }
    if (showLunghezza) {
      const len = parseInt(lunghezza, 10);
      if (lunghezza === '' || isNaN(len) || len < 0) { setError('Inserisci una lunghezza valida (intero ≥ 0).'); return; }
    }
    if (showAncoraggio && !ancoraggio) { setError('Seleziona il tipo di ancoraggio.'); return; }
    if (showMoschettone) {
      if (!forma) { setError('Seleziona la forma del moschettone.'); return; }
      if (sicura === null) { setError('Indica se il moschettone ha la sicura.'); return; }
    }
    setSaving(true);
    const { error: err } = await supabase
      .from('materiale')
      .update({
        codice_tipologia: tipologia,
        marca: marca.trim() || null,
        modello: modello.trim() || null,
        anno_fabbricazione: annoNum,
        lunghezza_corda: showLunghezza ? parseInt(lunghezza, 10) : null,
        tipo_ancoraggio: showAncoraggio ? ancoraggio : null,
        forma_moschettone: showMoschettone ? forma : null,
        sicura_moschettone: showMoschettone ? sicura : null,
        note: note.trim() || null,
      })
      .eq('codice_articolo', articolo.codice_articolo);
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSaved();
  };

  const scelta = (attivo: boolean) =>
    `flex-1 min-w-[110px] py-2.5 px-3 rounded-xl text-sm font-semibold transition ${
      attivo ? 'bg-giallo-logo text-blu-logo shadow' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">Modifica articolo</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Codice articolo</label>
            <input value={articolo.codice_articolo} disabled className={inputClass + ' font-mono opacity-60'} />
            <p className="text-xs text-slate-500 mt-1">Il codice non si modifica: è collegato ai movimenti. Se è sbagliato, crea un nuovo articolo.</p>
          </div>

          <div>
            <label className={labelClass}>Tipologia <span className="text-red-500">*</span></label>
            <select value={tipologia} onChange={(e) => setTipologia(e.target.value)} className={inputClass}>
              <option value="">Seleziona tipologia…</option>
              {tipologie.map((t) => <option key={t.codice_tipologia} value={t.codice_tipologia}>{t.tipologia}</option>)}
            </select>
          </div>

          <div>
            <label className={labelClass}>Marca</label>
            <input value={marca} onChange={(e) => setMarca(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Modello</label>
            <input value={modello} onChange={(e) => setModello(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Anno di fabbricazione <span className="text-red-500">*</span></label>
            <input type="number" min={1950} value={anno} onChange={(e) => setAnno(e.target.value)} className={inputClass} />
          </div>

          {showLunghezza && (
            <div>
              <label className={labelClass}>Lunghezza <span className="text-red-500">*</span></label>
              <input type="number" min={0} value={lunghezza} onChange={(e) => setLunghezza(e.target.value)} className={inputClass} />
              <p className="text-xs text-slate-500 mt-1">Per le corde in metri, per gli altri articoli in centimetri</p>
            </div>
          )}

          {showAncoraggio && (
            <div>
              <label className={labelClass}>Tipo di ancoraggio <span className="text-red-500">*</span></label>
              <div className="flex gap-2">
                {ANCORAGGI.map((t) => (
                  <button key={t} type="button" onClick={() => setAncoraggio(t)} className={scelta(ancoraggio === t) + ' capitalize'}>{t}</button>
                ))}
              </div>
            </div>
          )}

          {showMoschettone && (
            <>
              <div>
                <label className={labelClass}>Forma del moschettone <span className="text-red-500">*</span></label>
                <div className="flex flex-wrap gap-2">
                  {FORME.map((f) => (
                    <button key={f} type="button" onClick={() => setForma(f)} className={scelta(forma === f)}>{f}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClass}>Moschettone con sicura <span className="text-red-500">*</span></label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setSicura(true)} className={scelta(sicura === true)}>Sì</button>
                  <button type="button" onClick={() => setSicura(false)} className={scelta(sicura === false)}>No</button>
                </div>
              </div>
            </>
          )}

          <div>
            <label className={labelClass}>Note</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={inputClass + ' resize-none'} />
          </div>

          {error && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Annulla</button>
          <button onClick={salva} disabled={saving}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Salva modifiche
          </button>
        </div>
      </div>
    </div>
  );
}