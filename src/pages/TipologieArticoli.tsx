import { useEffect, useState, useCallback } from 'react';
import { Plus, Pencil, Trash2, X, Loader2, AlertCircle, Tags } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import PageLoader from '@/components/PageLoader';

interface Riga {
  codice_tipologia: string;
  tipologia: string;
  n_articoli: number;
}

export default function TipologieArticoli() {
  const { isAdmin } = useRole();
  const [righe, setRighe] = useState<Riga[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modale, setModale] = useState<{ codiceOriginale: string | null } | null>(null);
  const [codice, setCodice] = useState('');
  const [nome, setNome] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [daEliminare, setDaEliminare] = useState<Riga | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [tipRes, matRes] = await Promise.all([
      supabase.from('tipologia_materiale').select('codice_tipologia, tipologia').order('tipologia'),
      supabase.from('materiale').select('codice_tipologia'),
    ]);
    if (tipRes.error) { setError(tipRes.error.message); setLoading(false); return; }
    if (matRes.error) { setError(matRes.error.message); setLoading(false); return; }
    const conteggi = new Map<string, number>();
    (matRes.data ?? []).forEach((m: { codice_tipologia: string | null }) => {
      if (m.codice_tipologia) conteggi.set(m.codice_tipologia, (conteggi.get(m.codice_tipologia) ?? 0) + 1);
    });
    setRighe(
      (tipRes.data ?? []).map((t: { codice_tipologia: string; tipologia: string }) => ({
        ...t,
        n_articoli: conteggi.get(t.codice_tipologia) ?? 0,
      })),
    );
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
        Questa pagina è riservata agli amministratori.
      </div>
    );
  }

  const apriNuovo = () => { setModale({ codiceOriginale: null }); setCodice(''); setNome(''); setFormError(null); };
  const apriModifica = (r: Riga) => { setModale({ codiceOriginale: r.codice_tipologia }); setCodice(r.codice_tipologia); setNome(r.tipologia); setFormError(null); };

  const salva = async () => {
    if (!modale) return;
    setFormError(null);
    const cod = codice.trim().toUpperCase();
    const nom = nome.trim();
    if (cod.length !== 6 || /[^A-Z]/.test(cod)) { setFormError('Il codice deve essere di esattamente 6 lettere, senza cifre né simboli.'); return; }
    if (!nom) { setFormError('Il nome del tipo è obbligatorio.'); return; }
    setSaving(true);
    const { error: err } = modale.codiceOriginale
      ? await supabase.from('tipologia_materiale').update({ codice_tipologia: cod, tipologia: nom }).eq('codice_tipologia', modale.codiceOriginale)
      : await supabase.from('tipologia_materiale').insert({ codice_tipologia: cod, tipologia: nom });
    setSaving(false);
    if (err) {
      setFormError(err.code === '23505' ? 'Esiste già un tipo con questo codice.' : err.message);
      return;
    }
    setModale(null);
    await load();
  };

  const elimina = async () => {
    if (!daEliminare) return;
    setDeleting(true);
    setDelError(null);
    const { error: err } = await supabase.from('tipologia_materiale').delete().eq('codice_tipologia', daEliminare.codice_tipologia);
    setDeleting(false);
    if (err) { setDelError(err.message); return; }
    setDaEliminare(null);
    await load();
  };

  const inputClass =
    'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
  const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';
  const inUso = modale?.codiceOriginale
    ? (righe.find((r) => r.codice_tipologia === modale.codiceOriginale)?.n_articoli ?? 0) > 0
    : false;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Tipologie articoli</h3>
        <button
          onClick={apriNuovo}
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Nuovo tipo
        </button>
      </div>

      {loading && <PageLoader text="Caricamento tipologie…" />}

      {!loading && error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && righe.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 flex flex-col items-center py-16 text-slate-400">
          <Tags className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessuna tipologia presente.</p>
        </div>
      )}

      {!loading && !error && righe.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Codice</th>
                  <th className="px-4 py-3">Tipologia</th>
                  <th className="px-4 py-3 text-center">Articoli</th>
                  <th className="px-4 py-3 text-center">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {righe.map((r) => (
                  <tr key={r.codice_tipologia} className="hover:bg-giallo-sfondo/60 transition">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.codice_tipologia}</td>
                    <td className="px-4 py-3 text-slate-800">{r.tipologia}</td>
                    <td className="px-4 py-3 text-center text-slate-600">{r.n_articoli}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <button onClick={() => apriModifica(r)} title="Modifica"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => { setDelError(null); setDaEliminare(r); }}
                          disabled={r.n_articoli > 0}
                          title={r.n_articoli > 0 ? 'Non eliminabile: esistono articoli di questo tipo' : 'Elimina'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:hover:text-slate-400 disabled:hover:bg-transparent disabled:cursor-not-allowed transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modale && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">{modale.codiceOriginale ? 'Modifica tipo' : 'Nuovo tipo'}</h2>
              <button onClick={() => setModale(null)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div>
                <label className={labelClass}>Codice (6 lettere) <span className="text-red-500">*</span></label>
                <input
                  value={codice}
                  onChange={(e) => setCodice(e.target.value.toUpperCase())}
                  maxLength={6}
                  disabled={inUso}
                  className={inputClass + ' font-mono uppercase disabled:opacity-60'}
                  placeholder="Es. CORDAA"
                />
                {inUso && (
                  <p className="text-xs text-slate-500 mt-1">
                    Il codice non si può cambiare perché esistono articoli di questo tipo. Puoi cambiare il nome: si aggiorna subito su tutti gli articoli.
                  </p>
                )}
              </div>
              <div>
                <label className={labelClass}>Nome <span className="text-red-500">*</span></label>
                <input value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} placeholder="Es. Corde" />
              </div>
              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{formError}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setModale(null)} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Annulla</button>
              <button onClick={salva} disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Salva
              </button>
            </div>
          </div>
        </div>
      )}

      {daEliminare && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Elimina tipo</p>
                <p className="text-sm text-slate-500 mt-0.5">Eliminare «{daEliminare.tipologia}» ({daEliminare.codice_tipologia})? L'azione è irreversibile.</p>
              </div>
            </div>
            {delError && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{delError}</div>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setDaEliminare(null)} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Annulla</button>
              <button onClick={elimina} disabled={deleting}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed transition">
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}