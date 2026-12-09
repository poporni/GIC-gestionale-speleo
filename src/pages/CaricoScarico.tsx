import { useEffect, useState, useMemo, useRef } from 'react';
import {
  Trash2,
  Pencil,
  Search,
  AlertCircle,
  X,
  Loader2,
  PackagePlus,
  PackageMinus,
  ChevronDown,
  Package,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { CaricoScarico as CaricoScaricoType, MaterialeV } from '@/lib/types';
import PageLoader from '@/components/PageLoader';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';
import type { AzioneRapida } from '@/lib/azioniRapide';
import { perEtichettaArticolo } from '@/lib/ordinamento';
import { useRole } from '@/lib/RoleContext';

type TipoFilter = 'tutti' | 'Carico' | 'Scarico';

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

/* Unisce la lista movimenti con le etichette di materiale_v */
interface MovimentoArricchito extends CaricoScaricoType {
  label_articolo: string | null;
  giacenza: number;
}

interface Tipologia {
  codice_tipologia: string;
  tipologia: string;
}

interface ArtFormState {
  codice_tipologia: string;
  marca: string;
  modello: string;
  anno_fabbricazione: string;
  lunghezza_corda: string;
  tipo_ancoraggio: string;
  forma_moschettone: string;
  sicura_moschettone: boolean | null;
  note: string;
  codice_articolo: string;
  manualCodeEdit: boolean;
}

const emptyArtForm = (): ArtFormState => ({
  codice_tipologia: '',
  marca: '',
  modello: '',
  anno_fabbricazione: '',
  lunghezza_corda: '',
  tipo_ancoraggio: '',
  forma_moschettone: '',
  sicura_moschettone: null,
  note: '',
  codice_articolo: '',
  manualCodeEdit: false,
});

const computeAutoCode = (form: ArtFormState): string => {
  if (!form.codice_tipologia || !form.anno_fabbricazione) return '';
  const prefix = form.codice_tipologia.slice(0, 3).toUpperCase();
  let suffix = 'DPI';
  if (prefix === 'CRD' || prefix === 'CDN' || prefix === 'FTT') {
    const len = parseInt(form.lunghezza_corda || '0', 10);
    suffix = String(isNaN(len) ? 0 : Math.max(0, len)).padStart(3, '0');
  } else if (prefix === 'NCR') {
    if (form.tipo_ancoraggio === 'anello') suffix = 'NLL';
    else if (form.tipo_ancoraggio === 'coudee') suffix = 'CDE';
    else if (form.tipo_ancoraggio === 'vrillee') suffix = 'VRL';
    else suffix = '';
  } else if (prefix === 'MSC') {
    let letter = '';
    if (form.forma_moschettone === 'asimmetrico (D)') letter = 'D';
    else if (form.forma_moschettone === 'falsamaglia') letter = 'F';
    else if (form.forma_moschettone === 'HMS (Pera)') letter = 'P';
    else if (form.forma_moschettone === 'simmetrico (ovale)') letter = 'O';
    const safety = form.sicura_moschettone === true ? 'SG' : form.sicura_moschettone === false ? 'NG' : '';
    suffix = letter + safety;
  }
  return form.codice_tipologia + suffix + form.anno_fabbricazione;
};
interface CaricoScaricoProps {
  azione?: AzioneRapida | null;
  onConsumaAzione?: () => void;
}
export default function CaricoScarico({ azione, onConsumaAzione }: CaricoScaricoProps) {
  const { puo } = useRole();
  const puoMovimenti = puo('carico_scarico');
  const puoArticoli = puo('articoli');
  const [movimenti, setMovimenti] = useState<MovimentoArricchito[]>([]);
  const [articoli, setArticoli] = useState<Pick<MaterialeV, 'codice_articolo' | 'label_articolo' | 'giacenza' | 'marca'>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* Filtri lista */
  const [query, setQuery] = useState('');
  const [tipoFilter, setTipoFilter] = useState<TipoFilter>('tutti');

  /* Modulo */
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  /* Conferma eliminazione */
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [tipologie, setTipologie] = useState<Tipologia[]>([]);
  const [artModalOpen, setArtModalOpen] = useState(false);
  const [artForm, setArtForm] = useState<ArtFormState>(emptyArtForm());
  const [artSaving, setArtSaving] = useState(false);
  const [artError, setArtError] = useState<string | null>(null);

  /* Dropdown articolo */
  const [artSearch, setArtSearch] = useState('');
  const [artOpen, setArtOpen] = useState(false);
  const artRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    const [movRes, artRes, tipRes] = await Promise.all([
      supabase
        .from('carico_scarico_magazzino')
        .select('id_carico_scarico_materiale, carico_scarico, codice_articolo, pezzi_nuovi, pezzi_rottamati, data_carico, data_scarico, numero_per_giacenza')
        .order('data_carico', { ascending: false, nullsFirst: false }),
      supabase
        .from('materiale_v')
        .select('codice_articolo, label_articolo, giacenza, marca')
        .order('label_articolo', { ascending: true }),
      supabase
        .from('tipologia_materiale')
        .select('codice_tipologia, tipologia')
        .order('tipologia', { ascending: true }),
    ]);

    if (movRes.error) { setError(movRes.error.message); setLoading(false); return; }
    if (artRes.error) { setError(artRes.error.message); setLoading(false); return; }

    const artMap = new Map<string, { label_articolo: string | null; giacenza: number }>(
      (artRes.data ?? []).map((a) => [a.codice_articolo, { label_articolo: a.label_articolo, giacenza: a.giacenza }])
    );

    const rawMovimenti = (movRes.data ?? []) as CaricoScaricoType[];
    const arricchiti: MovimentoArricchito[] = rawMovimenti
      .map((m) => ({
        ...m,
        label_articolo: artMap.get(m.codice_articolo)?.label_articolo ?? null,
        giacenza: artMap.get(m.codice_articolo)?.giacenza ?? 0,
      }))
      .sort((a, b) => {
        const da = a.data_carico ?? a.data_scarico ?? '';
        const db = b.data_carico ?? b.data_scarico ?? '';
        return db.localeCompare(da);
      });

    setMovimenti(arricchiti);
    setArticoli([...(artRes.data ?? [])].sort(perEtichettaArticolo));
    if (!tipRes.error) setTipologie((tipRes.data ?? []) as Tipologia[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  /* Chiudi dropdown articolo cliccando fuori */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (artRef.current && !artRef.current.contains(e.target as Node)) setArtOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const marche = useMemo(() => {
    const set = new Set<string>();
    articoli.forEach((a) => { if (a.marca) set.add(a.marca); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [articoli]);

  const artPrefix = artForm.codice_tipologia.slice(0, 3).toUpperCase();
  const showLunghezza = artPrefix === 'CRD' || artPrefix === 'CDN' || artPrefix === 'FTT';
  const showAncoraggio = artPrefix === 'NCR';
  const showMoschettone = artPrefix === 'MSC';

  const autoCode = useMemo(() => computeAutoCode(artForm), [
    artForm.codice_tipologia,
    artForm.anno_fabbricazione,
    artForm.lunghezza_corda,
    artForm.tipo_ancoraggio,
    artForm.forma_moschettone,
    artForm.sicura_moschettone,
  ]);

  useEffect(() => {
    if (artForm.manualCodeEdit) return;
    setArtForm(prev => ({ ...prev, codice_articolo: autoCode }));
  }, [autoCode, artForm.manualCodeEdit]);

  const openNewArticle = () => {
    setArtForm(emptyArtForm());
    setArtError(null);
    setArtModalOpen(true);
  };
    /* Azione rapida dal menu: apre "Registra movimento" */
  useEffect(() => {
    if (azione?.tipo !== 'registra-movimento') return;
    if (puoMovimenti) openNew();
    onConsumaAzione?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azione]);

  const handleArtSave = async () => {
    setArtError(null);

    if (!artForm.codice_tipologia) { setArtError('Seleziona una tipologia.'); return; }
    const anno = parseInt(artForm.anno_fabbricazione, 10);
    if (!artForm.anno_fabbricazione || isNaN(anno) || anno < 1950) {
      setArtError('L\'anno di fabbricazione è obbligatorio (intero ≥ 1950).'); return;
    }

    if (showLunghezza) {
      const len = parseInt(artForm.lunghezza_corda, 10);
      if (artForm.lunghezza_corda === '' || isNaN(len) || len < 0) {
        setArtError('Inserisci una lunghezza valida (intero ≥ 0).'); return;
      }
    }
    if (showAncoraggio && !artForm.tipo_ancoraggio) {
      setArtError('Seleziona il tipo di ancoraggio.'); return;
    }
    if (showMoschettone) {
      if (!artForm.forma_moschettone) { setArtError('Seleziona la forma del moschettone.'); return; }
      if (artForm.sicura_moschettone === null) { setArtError('Indica se il moschettone ha la sicura.'); return; }
    }
    if (!artForm.codice_articolo.trim()) { setArtError('Il codice articolo è obbligatorio.'); return; }

    const codice = artForm.codice_articolo.trim();
    setArtSaving(true);

    const { data: existing } = await supabase
      .from('materiale')
      .select('codice_articolo')
      .ilike('codice_articolo', codice)
      .limit(1);

    if (existing && existing.length > 0) {
      setArtSaving(false);
      setArtError('Esiste già un articolo con questo codice: modificalo a mano o controlla i dati');
      return;
    }

    const payload = {
      codice_articolo: codice,
      codice_tipologia: artForm.codice_tipologia,
      marca: artForm.marca.trim() || null,
      modello: artForm.modello.trim() || null,
      anno_fabbricazione: anno,
      lunghezza_corda: showLunghezza ? parseInt(artForm.lunghezza_corda, 10) : null,
      tipo_ancoraggio: showAncoraggio ? artForm.tipo_ancoraggio : null,
      forma_moschettone: showMoschettone ? artForm.forma_moschettone : null,
      sicura_moschettone: showMoschettone ? artForm.sicura_moschettone : null,
      note: artForm.note.trim() || null,
    };

    const { error: insertError } = await supabase.from('materiale').insert(payload);
    setArtSaving(false);

    if (insertError) { setArtError(insertError.message); return; }
    setArtModalOpen(false);
    await load();
  };

  /* Lista filtrata */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return movimenti.filter((m) => {
      if (tipoFilter !== 'tutti' && m.carico_scarico !== tipoFilter) return false;
      if (q) {
        const hay = [m.label_articolo, m.codice_articolo].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [movimenti, query, tipoFilter]);

  /* Articoli dropdown filtrati */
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

  const openNew = () => {
    setEditingId(null);
    setForm(emptyForm());
    setArtSearch('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (m: MovimentoArricchito) => {
    setEditingId(m.id_carico_scarico_materiale);
    setForm({
      carico_scarico: m.carico_scarico,
      codice_articolo: m.codice_articolo,
      pezzi: String(m.carico_scarico === 'Carico' ? (m.pezzi_nuovi ?? '') : (m.pezzi_rottamati ?? '')),
      data: (m.carico_scarico === 'Carico' ? m.data_carico : m.data_scarico) ?? TODAY,
    });
    const art = articoli.find((a) => a.codice_articolo === m.codice_articolo);
    setArtSearch(art?.label_articolo ?? m.codice_articolo);
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => { setModalOpen(false); setEditingId(null); };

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
    if (editingId) {
      const { error } = await supabase
        .from('carico_scarico_magazzino')
        .update(payload)
        .eq('id_carico_scarico_materiale', editingId);
      err = error?.message ?? null;
    } else {
      const { error } = await supabase
        .from('carico_scarico_magazzino')
        .insert(payload);
      err = error?.message ?? null;
    }

    setSaving(false);
    if (err) { setFormError(err); return; }
    closeModal();
    await load();
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    const { error: delErr } = await supabase.from('carico_scarico_magazzino').delete().eq('id_carico_scarico_materiale', deleteId);
    setDeleting(false);
    setDeleteId(null);
    if (delErr) { setError(delErr.message); return; }
    await load();
  };

  const fmtData = (s: string | null) =>
    s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

  const colonne: CsvColumn<MovimentoArricchito>[] = useMemo(() => [
    { header: 'Data', value: (m) => fmtData(m.carico_scarico === 'Carico' ? m.data_carico : m.data_scarico) },
    { header: 'Tipo', value: (m) => m.carico_scarico },
    { header: 'Articolo', value: (m) => m.label_articolo ?? m.codice_articolo },
    { header: 'Pezzi', value: (m) => m.numero_per_giacenza },
  ], []);

  /* ── Classi riutilizzabili ── */
  const inputClass =
    'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
  const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

  return (
    <div className="space-y-5">
      {/* Intestazione + azioni */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Movimenti di magazzino</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={filtered} colonne={colonne} nomePagina="carico_scarico" disabled={loading || !!error || filtered.length === 0} />
          {puoMovimenti && <button
            onClick={() => openNew()}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
          >
            <PackagePlus className="w-4 h-4" />
            Registra movimento
          </button>}
          {puoArticoli && <button
            onClick={openNewArticle}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition whitespace-nowrap"
          >
            <Package className="w-4 h-4" />
            Nuovo articolo
          </button>}
        </div>
      </div>

      {/* Filtri lista */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per articolo o codice…"
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
          />
        </div>
        <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200">
          {(['tutti', 'Carico', 'Scarico'] as TipoFilter[]).map((t) => (
            <button
              key={t}
              onClick={() => setTipoFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                tipoFilter === t
                  ? 'bg-giallo-logo text-blu-logo shadow-sm'
                  : 'text-slate-500 hover:text-blu-logo'
              }`}
            >
              {t === 'tutti' ? 'Tutti' : t}
            </button>
          ))}
        </div>
      </div>

      {loading && <PageLoader text="Caricamento movimenti…" />}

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
          {tipoFilter === 'Scarico'
            ? <PackageMinus className="w-12 h-12 mb-3" />
            : <PackagePlus className="w-12 h-12 mb-3" />}
          <p className="text-sm">Nessun movimento registrato{(query || tipoFilter !== 'tutti') && ' con i filtri attivi'}.</p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3 whitespace-nowrap">Data</th>
                  <th className="px-4 py-3 whitespace-nowrap">Tipo</th>
                  <th className="px-4 py-3">Articolo</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Pezzi</th>
                  {puoMovimenti && <th className="px-4 py-3 text-center whitespace-nowrap">Azioni</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => (
                  <tr key={m.id_carico_scarico_materiale} className="hover:bg-giallo-sfondo/60 transition">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {fmtData(m.carico_scarico === 'Carico' ? m.data_carico : m.data_scarico)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {m.carico_scarico === 'Carico' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700">
                          <PackagePlus className="w-3.5 h-3.5" /> Carico
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold bg-red-50 text-red-600">
                          <PackageMinus className="w-3.5 h-3.5" /> Scarico
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {m.label_articolo ?? m.codice_articolo}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                      <span className={m.numero_per_giacenza >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                        {m.numero_per_giacenza >= 0 ? '+' : ''}{m.numero_per_giacenza}
                      </span>
                    </td>
                    {puoMovimenti && <td className="px-4 py-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => openEdit(m)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition"
                          title="Modifica"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteId(m.id_carico_scarico_materiale)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                          title="Elimina"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Modale modulo ── */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">
                {editingId ? 'Modifica movimento' : 'Registra movimento'}
              </h2>
              <button onClick={closeModal} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              {/* Tipo */}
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

              {/* Articolo */}
              <div>
                <label className={labelClass}>Articolo</label>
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
              </div>

              {/* Pezzi + Data (solo dopo la scelta del tipo) */}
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

                  {/* Avviso scarico in eccesso */}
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

              {/* Errore form */}
              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {formError}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={closeModal}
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
                {editingId ? 'Salva modifiche' : 'Registra'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modale conferma eliminazione ── */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Elimina movimento</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Questa azione è irreversibile. Il movimento verrà rimosso e la giacenza si aggiornerà di conseguenza.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteId(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modale nuovo articolo ── */}
      {artModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">Nuovo articolo</h2>
              <button onClick={() => setArtModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-4 sm:px-6 py-5 space-y-4">
              {/* Tipologia */}
              <div>
                <label className={labelClass}>Tipologia <span className="text-red-500">*</span></label>
                <select
                  value={artForm.codice_tipologia}
                  onChange={(e) => setArtForm(f => ({ ...f, codice_tipologia: e.target.value }))}
                  className={inputClass}
                >
                  <option value="">Seleziona tipologia…</option>
                  {tipologie.map(t => (
                    <option key={t.codice_tipologia} value={t.codice_tipologia}>{t.tipologia}</option>
                  ))}
                </select>
              </div>

              {/* Marca */}
              <div>
                <label className={labelClass}>Marca</label>
                <input
                  type="text"
                  list="marche-suggestions"
                  value={artForm.marca}
                  onChange={(e) => setArtForm(f => ({ ...f, marca: e.target.value }))}
                  placeholder="Es. Petzl"
                  className={inputClass}
                />
                <datalist id="marche-suggestions">
                  {marche.map(m => <option key={m} value={m} />)}
                </datalist>
              </div>

              {/* Modello */}
              <div>
                <label className={labelClass}>Modello</label>
                <input
                  type="text"
                  value={artForm.modello}
                  onChange={(e) => setArtForm(f => ({ ...f, modello: e.target.value }))}
                  placeholder="Es. Grigri"
                  className={inputClass}
                />
              </div>

              {/* Anno di fabbricazione */}
              <div>
                <label className={labelClass}>Anno di fabbricazione <span className="text-red-500">*</span></label>
                <input
                  type="number"
                  min={1950}
                  value={artForm.anno_fabbricazione}
                  onChange={(e) => setArtForm(f => ({ ...f, anno_fabbricazione: e.target.value }))}
                  placeholder="Es. 2024"
                  className={inputClass}
                />
              </div>

              {/* Lunghezza (condizionale) */}
              {showLunghezza && (
                <div>
                  <label className={labelClass}>Lunghezza <span className="text-red-500">*</span></label>
                  <input
                    type="number"
                    min={0}
                    value={artForm.lunghezza_corda}
                    onChange={(e) => setArtForm(f => ({ ...f, lunghezza_corda: e.target.value }))}
                    placeholder="Es. 60"
                    className={inputClass}
                  />
                  <p className="text-xs text-slate-500 mt-1">Per le corde in metri, per gli altri articoli in centimetri</p>
                </div>
              )}

              {/* Tipo di ancoraggio (condizionale) */}
              {showAncoraggio && (
                <div>
                  <label className={labelClass}>Tipo di ancoraggio <span className="text-red-500">*</span></label>
                  <div className="flex gap-2">
                    {(['vrillee', 'coudee', 'anello'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setArtForm(f => ({ ...f, tipo_ancoraggio: t }))}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition capitalize ${
                          artForm.tipo_ancoraggio === t
                            ? 'bg-giallo-logo text-blu-logo shadow'
                            : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Forma moschettone + sicura (condizionale) */}
              {showMoschettone && (
                <>
                  <div>
                    <label className={labelClass}>Forma del moschettone <span className="text-red-500">*</span></label>
                    <div className="flex flex-wrap gap-2">
                      {(['asimmetrico (D)', 'falsamaglia', 'simmetrico (ovale)', 'HMS (Pera)'] as const).map(f => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setArtForm(prev => ({ ...prev, forma_moschettone: f }))}
                          className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-xl text-sm font-semibold transition ${
                            artForm.forma_moschettone === f
                              ? 'bg-giallo-logo text-blu-logo shadow'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Moschettone con sicura <span className="text-red-500">*</span></label>
                    <div className="flex gap-2">
                      {([
                        { label: 'Sì', value: true },
                        { label: 'No', value: false },
                      ] as const).map(opt => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setArtForm(prev => ({ ...prev, sicura_moschettone: opt.value }))}
                          className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
                            artForm.sicura_moschettone === opt.value
                              ? 'bg-giallo-logo text-blu-logo shadow'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Note */}
              <div>
                <label className={labelClass}>Note</label>
                <textarea
                  value={artForm.note}
                  onChange={(e) => setArtForm(f => ({ ...f, note: e.target.value }))}
                  placeholder="Note aggiuntive…"
                  rows={3}
                  className={inputClass + ' resize-none'}
                />
              </div>

              {/* Codice articolo */}
              <div>
                <label className={labelClass}>Codice articolo <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={artForm.codice_articolo}
                  onChange={(e) => setArtForm(f => ({ ...f, codice_articolo: e.target.value, manualCodeEdit: true }))}
                  placeholder="Generato automaticamente"
                  className={inputClass + ' font-mono'}
                />
                {!artForm.manualCodeEdit && (
                  <p className="text-xs text-slate-400 mt-1">Calcolato automaticamente — modificalo a mano se necessario</p>
                )}
              </div>

              {/* Errore form */}
              {artError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {artError}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={() => setArtModalOpen(false)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={handleArtSave}
                disabled={artSaving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                {artSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                Crea articolo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}