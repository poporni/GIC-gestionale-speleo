import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  Search,
  Warehouse,
  Plus,
  Power,
  PowerOff,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  ChevronDown,
  Pencil,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import type { MagazziniereV, Socio } from '@/lib/types';
import PageLoader from '@/components/PageLoader';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';

type AttivoFilter = 'attivi' | 'non-attivi' | 'tutti';

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';

export default function Magazzinieri() {
  const { isAdmin } = useRole();

  const [magazzinieri, setMagazzinieri] = useState<MagazziniereV[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filtroAttivo, setFiltroAttivo] = useState<AttivoFilter>('attivi');

  /* Modale nuovo magazziniere */
  const [modalOpen, setModalOpen] = useState(false);
  const [socioSelezionato, setSocioSelezionato] = useState<Socio | null>(null);
  const [sociDisp, setSociDisp] = useState<Socio[]>([]);
  const [socioSearch, setSocioSearch] = useState('');
  const [socioOpen, setSocioOpen] = useState(false);
  const socioRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  /* Azioni riga */
  const [actionItem, setActionItem] = useState<MagazziniereV | null>(null);
  const [actionMode, setActionMode] = useState<'elimina' | 'disattiva'>('elimina');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [riattivaItem, setRiattivaItem] = useState<MagazziniereV | null>(null);
  const [riattivaError, setRiattivaError] = useState<string | null>(null);
  const [riattivaBusy, setRiattivaBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [magRes, socRes] = await Promise.all([
      supabase
        .from('magazzinieri_v')
        .select('id_magazziniere, id_socio, attivo, nome, cognome, label_magazziniere, socio_attivo'),
      isAdmin
        ? supabase.from('soci').select('id_socio, nome, cognome, anno_di_associazione, attivo, label_socio').eq('attivo', true)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (magRes.error) setError(magRes.error.message);
    else setMagazzinieri((magRes.data ?? []) as MagazziniereV[]);
    if (!socRes.error) setSociDisp((socRes.data ?? []) as Socio[]);
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  /* Chiudi dropdown socio cliccando fuori */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (socioRef.current && !socioRef.current.contains(e.target as Node)) setSocioOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  /* Soci che sono già magazzinieri (anche non attivi) */
  const idSociGiaMagazzinieri = useMemo(
    () => new Set(magazzinieri.map((m) => m.id_socio)),
    [magazzinieri],
  );

  const sociDisponibili = useMemo(
    () =>
      sociDisp
        .filter((s) => !idSociGiaMagazzinieri.has(s.id_socio))
        .sort((a, b) => (a.label_socio ?? '').localeCompare(b.label_socio ?? '', 'it', { sensitivity: 'base' })),
    [sociDisp, idSociGiaMagazzinieri],
  );

  const sociFiltrati = useMemo(() => {
    const q = socioSearch.trim().toLowerCase();
    if (!q) return sociDisponibili;
    return sociDisponibili.filter((s) =>
      (s.label_socio ?? '').toLowerCase().includes(q)
    );
  }, [sociDisponibili, socioSearch]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return magazzinieri
      .filter((m) => {
        if (filtroAttivo === 'attivi' && !m.attivo) return false;
        if (filtroAttivo === 'non-attivi' && m.attivo) return false;
        if (q) {
          const hay = [m.label_magazziniere, m.nome, m.cognome].filter(Boolean).join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        (a.label_magazziniere ?? '').localeCompare(b.label_magazziniere ?? '', 'it', { numeric: false })
      );
  }, [magazzinieri, query, filtroAttivo]);

  const colonne: CsvColumn<MagazziniereV>[] = useMemo(() => [
    { header: 'Cognome', value: (m) => m.cognome ?? '' },
    { header: 'Nome', value: (m) => m.nome ?? '' },
    { header: 'Attivo', value: (m) => (m.attivo ? 'Sì' : 'No') },
  ], []);

  const openNew = () => {
    setSocioSelezionato(null);
    setSocioSearch('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setFormError(null);
    if (!socioSelezionato) { setFormError('Seleziona un socio.'); return; }

    setSaving(true);
    const { error: saveError } = await supabase
      .from('magazzinieri')
      .insert({ id_socio: socioSelezionato.id_socio, attivo: true });
    setSaving(false);

    if (saveError) { setFormError(saveError.message); return; }
    setModalOpen(false);
    await load();
  };

  const segnaNonAttivoRiga = (m: MagazziniereV) => {
    setActionMode('disattiva');
    setActionError(null);
    setActionItem(m);
  };

  const handleDelete = (m: MagazziniereV) => {
    setActionMode('elimina');
    setActionError(null);
    setActionItem(m);
  };

  const confermaAzione = async () => {
    if (!actionItem) return;
    setActionBusy(true);
    setActionError(null);

    if (actionMode === 'elimina') {
      const { error } = await supabase.from('magazzinieri').delete().eq('id_magazziniere', actionItem.id_magazziniere);
      setActionBusy(false);
      if (error) {
        setActionError(
          error.code === '23503' || error.message.includes('foreign key')
            ? 'Il magazziniere è collegato ad attività o trasferimenti: segnalo come non attivo invece di eliminarlo'
            : error.message
        );
        return;
      }
      setActionItem(null);
      await load();
      return;
    }

    /* disattiva */
    const { error } = await supabase.from('magazzinieri').update({ attivo: false }).eq('id_magazziniere', actionItem.id_magazziniere);
    setActionBusy(false);
    if (error) { setActionError(error.message); return; }
    setActionItem(null);
    await load();
  };

  const confermaRiattiva = async () => {
    if (!riattivaItem) return;
    setRiattivaBusy(true);
    setRiattivaError(null);
    const { error } = await supabase.from('magazzinieri').update({ attivo: true }).eq('id_magazziniere', riattivaItem.id_magazziniere);
    setRiattivaBusy(false);
    if (error) { setRiattivaError(error.message); return; }
    setRiattivaItem(null);
    await load();
  };

  return (
    <div className="space-y-5">
      {/* Barra superiore */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Elenco magazzinieri</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={filtered} colonne={colonne} nomePagina="magazzinieri" disabled={loading || !!error} />
          {isAdmin && (
            <button
              onClick={openNew}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nuovo magazziniere
            </button>
          )}
        </div>
      </div>

      {/* Ricerca + filtro */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per nome o cognome…"
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
          />
        </div>
        <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200">
          {(['attivi', 'non-attivi', 'tutti'] as AttivoFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFiltroAttivo(f)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                filtroAttivo === f
                  ? 'bg-giallo-logo text-blu-logo shadow-sm'
                  : 'text-slate-500 hover:text-blu-logo'
              }`}
            >
              {f === 'attivi' ? 'Attivi' : f === 'non-attivi' ? 'Non attivi' : 'Tutti'}
            </button>
          ))}
        </div>
      </div>

      {loading && <PageLoader text="Caricamento magazzinieri…" />}

      {!loading && error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Errore nel caricamento</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-20 text-slate-400">
          <Warehouse className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessun magazziniere trovato{(query || filtroAttivo !== 'attivi') && ' con i filtri attivi'}.</p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Magazziniere</th>
                  <th className="px-4 py-3 whitespace-nowrap">Attivo</th>
                  {isAdmin && <th className="px-4 py-3 text-center whitespace-nowrap">Azioni</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => (
                  <tr key={m.id_magazziniere} className="hover:bg-giallo-sfondo/60 transition">
                    <td className="px-4 py-3 text-slate-800 font-medium">{m.label_magazziniere ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${
                        m.attivo ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                      }`}>
                        {m.attivo ? 'Sì' : 'No'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-2">
                          {m.attivo ? (
                            <button
                              onClick={() => segnaNonAttivoRiga(m)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition"
                              title="Segna come non attivo"
                            >
                              <PowerOff className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              onClick={() => { setRiattivaItem(m); setRiattivaError(null); }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                              title="Riattiva"
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDelete(m)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                            title="Elimina"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {isAdmin && (
            <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-400 flex items-center gap-1.5">
              <Pencil className="w-3.5 h-3.5" />
              Nome e cognome si modificano dalla pagina Soci
            </div>
          )}
        </div>
      )}

      {/* Modale nuovo magazziniere */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">Nuovo magazziniere</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-blu-logo mb-1.5">
                  Socio <span className="text-red-500">*</span>
                </label>
                <div className="relative" ref={socioRef}>
                  <div
                    className={`${inputClass} flex items-center justify-between cursor-pointer`}
                    onClick={() => setSocioOpen((o) => !o)}
                  >
                    <span className={socioSelezionato ? 'text-slate-800' : 'text-slate-400'}>
                      {socioSelezionato?.label_socio ?? 'Seleziona socio attivo…'}
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>

                  {socioOpen && (
                    <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                      <div className="p-2 border-b border-slate-100">
                        <input
                          autoFocus
                          type="text"
                          value={socioSearch}
                          onChange={(e) => setSocioSearch(e.target.value)}
                          placeholder="Cerca…"
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
                        />
                      </div>
                      <ul className="max-h-52 overflow-y-auto">
                        {sociFiltrati.length === 0 && (
                          <li className="px-4 py-3 text-sm text-slate-400">Nessun socio attivo disponibile.</li>
                        )}
                        {sociFiltrati.map((s) => (
                          <li
                            key={s.id_socio}
                            onClick={() => {
                              setSocioSelezionato(s);
                              setSocioSearch('');
                              setSocioOpen(false);
                            }}
                            className={`px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition ${
                              socioSelezionato?.id_socio === s.id_socio ? 'bg-giallo-sfondo/60 font-medium' : ''
                            }`}
                          >
                            <span className="text-slate-800">{s.label_socio ?? s.id_socio}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Solo soci attivi che non sono già magazzinieri.
                </p>
              </div>

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {formError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={() => setModalOpen(false)}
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
                Crea magazziniere
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale conferma azione (elimina / segna non attivo) */}
      {actionItem && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                actionMode === 'elimina' ? 'bg-red-50' : 'bg-amber-50'
              }`}>
                {actionMode === 'elimina'
                  ? <Trash2 className="w-5 h-5 text-red-600" />
                  : <PowerOff className="w-5 h-5 text-amber-600" />}
              </div>
              <div>
                <p className="font-semibold text-slate-800">
                  {actionMode === 'elimina' ? 'Elimina magazziniere' : 'Segna come non attivo'}
                </p>
                <p className="text-sm text-slate-500 mt-0.5">
                  {actionMode === 'elimina'
                    ? <>Vuoi eliminare <strong>{actionItem.label_magazziniere}</strong>? Questa azione è irreversibile.</>
                    : <>Vuoi segnare <strong>{actionItem.label_magazziniere}</strong> come non attivo?</>}
                </p>
              </div>
            </div>

            {actionError && (
              <div className="rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo">
                {actionError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setActionItem(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              {actionMode === 'elimina' && actionError && actionError.startsWith('Il magazziniere è collegato') ? (
                <button
                  onClick={() => { const m = actionItem; setActionItem(null); segnaNonAttivoRiga(m); }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blu-logo text-white text-sm font-semibold hover:brightness-125 transition"
                >
                  Segna come non attivo
                </button>
              ) : (
                <button
                  onClick={confermaAzione}
                  disabled={actionBusy}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed transition ${
                    actionMode === 'elimina'
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-amber-500 text-white hover:brightness-105'
                  }`}
                >
                  {actionBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {actionMode === 'elimina' ? 'Elimina' : 'Segna come non attivo'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modale riattivazione */}
      {riattivaItem && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                <Power className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Riattiva magazziniere</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Vuoi riattivare <strong>{riattivaItem.label_magazziniere}</strong>?
                </p>
              </div>
            </div>

            {riattivaError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {riattivaError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRiattivaItem(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={confermaRiattiva}
                disabled={riattivaBusy}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                {riattivaBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Riattiva
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
