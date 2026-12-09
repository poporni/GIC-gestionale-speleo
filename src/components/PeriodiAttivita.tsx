import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X, Loader2, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface Periodo {
  id_periodo: number;
  anno_inizio: number;
  anno_fine: number | null;
  provvisorio: boolean;
}

interface Props {
  idSocio: number;
  attivo: boolean;
  isAdmin: boolean;
}

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

export default function PeriodiAttivita({ idSocio, attivo, isAdmin }: Props) {
  const [periodi, setPeriodi] = useState<Periodo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [annoAssoc, setAnnoAssoc] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Periodo | null>(null);
  const [inizio, setInizio] = useState('');
  const [fine, setFine] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [daEliminare, setDaEliminare] = useState<Periodo | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('soci_periodi_attivita')
      .select('id_periodo, anno_inizio, anno_fine, provvisorio')
      .eq('id_socio', idSocio)
      .order('anno_inizio', { ascending: true });
    const { data: soc } = await supabase.from('soci').select('anno_di_associazione').eq('id_socio', idSocio).maybeSingle();
    setAnnoAssoc((soc as { anno_di_associazione: number | null } | null)?.anno_di_associazione ?? null);
    if (error) setErrore(error.message);
    else { setErrore(null); setPeriodi((data ?? []) as Periodo[]); }
    setLoading(false);
  }, [idSocio]);

  useEffect(() => { load(); }, [load]);

  const apriNuovo = () => {
    setEditing(null);
    setInizio(String(new Date().getFullYear()));
    setFine('');
    setFormError(null);
    setModalOpen(true);
  };
  const apriModifica = (p: Periodo) => {
    setEditing(p);
    setInizio(String(p.anno_inizio));
    setFine(p.anno_fine == null ? '' : String(p.anno_fine));
    setFormError(null);
    setModalOpen(true);
  };

  const salva = async () => {
    setFormError(null);
    const a = parseInt(inizio, 10);
    const b = fine.trim() === '' ? null : parseInt(fine, 10);
    if (isNaN(a) || a < 1950) { setFormError("L'anno di inizio deve essere un intero di almeno 1950."); return; }
    if (b !== null && (isNaN(b) || b < a)) { setFormError("L'anno di fine non può precedere quello di inizio."); return; }
    if (annoAssoc && a < annoAssoc) { setFormError(`Il primo anno di attività non può precedere l'anno di associazione (${annoAssoc}). Se serve, correggi prima l'anno di associazione del socio.`); return; }
    // i periodi dello stesso socio non devono sovrapporsi
    const altri = periodi.filter((p) => p.id_periodo !== editing?.id_periodo);
    const sovrapposto = altri.find((p) => a <= (p.anno_fine ?? 9999) && (b ?? 9999) >= p.anno_inizio);
    if (sovrapposto) {
      setFormError(`Si sovrappone al periodo ${sovrapposto.anno_inizio} – ${sovrapposto.anno_fine ?? 'in corso'}.`);
      return;
    }
    setSaving(true);
    const payload = { anno_inizio: a, anno_fine: b, provvisorio: false };
    const { error } = editing
      ? await supabase.from('soci_periodi_attivita').update(payload).eq('id_periodo', editing.id_periodo)
      : await supabase.from('soci_periodi_attivita').insert({ ...payload, id_socio: idSocio });
    setSaving(false);
    if (error) { setFormError(error.message); return; }
    setModalOpen(false);
    await load();
  };

  const elimina = async () => {
    if (!daEliminare) return;
    setEliminando(true);
    const { error } = await supabase.from('soci_periodi_attivita').delete().eq('id_periodo', daEliminare.id_periodo);
    setEliminando(false);
    if (error) { setErrore(error.message); return; }
    setDaEliminare(null);
    await load();
  };

  const aperto = periodi.some((p) => p.anno_fine == null);
  const incoerente = !loading && !errore && (attivo !== aperto);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-blu-logo">Anni di attività</h3>
        {isAdmin && (
          <button
            onClick={apriNuovo}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo transition"
          >
            <Plus className="w-4 h-4" />
            Aggiungi periodo
          </button>
        )}
      </div>

      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin text-blu-logo" />
      ) : errore ? (
        <p className="text-sm text-red-600">{errore}</p>
      ) : periodi.length === 0 ? (
        <p className="text-sm text-slate-500">Nessun periodo registrato.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {periodi.map((p) => (
            <li key={p.id_periodo} className="flex items-center justify-between gap-3 py-2">
              <span className="text-slate-700">
                <span className="font-medium text-blu-logo">{p.anno_inizio}</span>
                {' – '}
                <span className="font-medium text-blu-logo">{p.anno_fine ?? 'in corso'}</span>
                {p.provvisorio && (
                  <span className="ml-2 inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold bg-giallo-sfondo text-blu-logo">
                    da verificare
                  </span>
                )}
              </span>
              {isAdmin && (
                <span className="flex items-center gap-1">
                  <button onClick={() => apriModifica(p)} className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition" title="Modifica">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => setDaEliminare(p)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition" title="Elimina">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-slate-500">
        Gli anni tra un periodo e il successivo sono anni di inattività. I periodi si aggiornano da soli quando
        «Attivo» cambia in «Modifica socio»; qui puoi correggerli a mano.
      </p>
      {incoerente && (
        <div className="flex items-start gap-2 rounded-xl bg-giallo-sfondo border border-giallo-logo px-3 py-2 text-xs text-blu-logo">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          {attivo
            ? 'Il socio risulta attivo ma nessun periodo è «in corso».'
            : 'Il socio risulta non attivo ma un periodo è ancora «in corso».'}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm my-2 sm:my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">{editing ? 'Modifica periodo' : 'Nuovo periodo di attività'}</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 sm:px-6 py-5 space-y-4">
              <div>
                <label className={labelClass}>Primo anno di attività</label>
                <input type="number" min={annoAssoc ?? 1950} value={inizio} onChange={(e) => setInizio(e.target.value)} className={inputClass} />
                {annoAssoc && <p className="text-xs text-slate-500 mt-1">Non prima dell'anno di associazione ({annoAssoc}).</p>}
              </div>
              <div>
                <label className={labelClass}>Ultimo anno di attività</label>
                <input
                  type="number"
                  min={annoAssoc ?? 1950}
                  value={fine}
                  onChange={(e) => setFine(e.target.value)}
                  placeholder="Vuoto = ancora attivo"
                  className={inputClass}
                />
              </div>
              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{formError}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setModalOpen(false)} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">
                Annulla
              </button>
              <button
                onClick={salva}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Salva
              </button>
            </div>
          </div>
        </div>
      )}

      {daEliminare && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm my-4 sm:my-0 p-6 space-y-4">
            <p className="font-semibold text-slate-800">Elimina periodo</p>
            <p className="text-sm text-slate-500">
              Vuoi eliminare il periodo {daEliminare.anno_inizio} – {daEliminare.anno_fine ?? 'in corso'}?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDaEliminare(null)} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">
                Annulla
              </button>
              <button
                onClick={elimina}
                disabled={eliminando}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition"
              >
                {eliminando && <Loader2 className="w-4 h-4 animate-spin" />}
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}