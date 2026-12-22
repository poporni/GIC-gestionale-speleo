import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  FolderKanban,
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Mountain,
  Package,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import type { ProgettoV } from '@/lib/types';
import PageLoader from '@/components/PageLoader';
import UsciteTab from '@/components/UsciteTab';
import MaterialeProgettoTab from '@/components/MaterialeProgettoTab';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import CompilatoreFisso from '@/components/CompilatoreFisso';
import PersonaSelect from '@/components/PersonaSelect';
import PartecipantiSelect from '@/components/PartecipantiSelect';
import type { CsvColumn } from '@/lib/csv';
import { oggiLocale, MSG_SENZA_SOCIO } from '@/lib/date';
import { useTipiProgetto, tipiPerFiltro } from '@/lib/tipi';
import type { DettaglioRichiesto } from '@/App';
import type { AzioneRapida } from '@/lib/azioniRapide';

type StatoFilter = 'aperti' | 'chiusi' | 'tutti';

interface FormState {
  descrizione_progetto: string;
  tipo_progetto: string;
  topos_progetto: string;
  id_socio: number | null;
  organizzatore: string;
  soci_partecipanti: string[];
  data_inizio_progetto: string;
  data_fine_progetto: string;
  chiuso: boolean;
  note: string;
}

const emptyForm = (idSocioDefault: number | null): FormState => ({
  descrizione_progetto: '',
  tipo_progetto: '',
  topos_progetto: '',
  id_socio: idSocioDefault,
  organizzatore: '',
  soci_partecipanti: [],
  data_inizio_progetto: oggiLocale(),
  data_fine_progetto: '',
  chiuso: false,
  note: '',
});

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const abbrevia = (elenco: string[] | null, max = 3) => {
  if (!elenco || elenco.length === 0) return '—';
  if (elenco.length <= max) return elenco.join(', ');
  return `${elenco.slice(0, max).join(', ')} +${elenco.length - max}`;
};

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

interface ProgettiProps {
  dettaglioIniziale?: DettaglioRichiesto | null;
  onConsumaDettaglio?: () => void;
  azione?: AzioneRapida | null;
  onConsumaAzione?: () => void;
}

export default function Progetti({ dettaglioIniziale, onConsumaDettaglio, azione, onConsumaAzione }: ProgettiProps) {
  const { idSocio, puo, puoModificare } = useRole();
  const TIPI_PROGETTO = useTipiProgetto();

  const [progetti, setProgetti] = useState<ProgettoV[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filtroAnno, setFiltroAnno] = useState('tutti');
  const [filtroTipo, setFiltroTipo] = useState('tutti');
  const [filtroStato, setFiltroStato] = useState<StatoFilter>('aperti');

  const [detail, setDetail] = useState<ProgettoV | null>(null);
  const [detailTab, setDetailTab] = useState<'uscite' | 'materiale'>('uscite');
  /* Segnale per aprire i moduli dei tab dall'intestazione del dettaglio */
  const [apriNuovaUscita, setApriNuovaUscita] = useState<number | null>(null);
  const [apriNuovoTrasferimento, setApriNuovoTrasferimento] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isClone, setIsClone] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm(idSocio));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteProgetto, setDeleteProgetto] = useState<ProgettoV | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  /* Link agli album fotografici delle uscite del progetto aperto */
  const [albumUscite, setAlbumUscite] = useState<
    { id_uscita: string; data_uscita: string | null; topos_uscita: string | null; link_allegati: string }[]
  >([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('progetti_v')
      .select('*');
    if (err) setError(err.message);
    else setProgetti((data ?? []) as ProgettoV[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  /* Aggiorna il dettaglio aperto quando la lista viene ricaricata */
  useEffect(() => {
    setDetail(prev => (prev ? progetti.find(p => p.id_progetto === prev.id_progetto) ?? null : null));
  }, [progetti]);

  const [uscitaRichiesta, setUscitaRichiesta] = useState<{ id: string; idCommento: number | null } | null>(null);

  /* Dettaglio richiesto da un'altra pagina (es. dal dettaglio articolo), aperto direttamente sulla scheda Materiale */
  useEffect(() => {
    if (!dettaglioIniziale || dettaglioIniziale.tipo !== 'progetto') return;
    const p = progetti.find(pr => pr.id_progetto === dettaglioIniziale.id);
    if (p) {
      setDetail(p);
      setDetailTab(dettaglioIniziale.tab ?? 'materiale');
      setUscitaRichiesta(dettaglioIniziale.idUscita ? { id: dettaglioIniziale.idUscita, idCommento: dettaglioIniziale.idCommento ?? null } : null);
      onConsumaDettaglio?.();
    }
  }, [dettaglioIniziale, progetti, onConsumaDettaglio]);
    /* Azioni rapide dal menu: "Nuovo progetto" e "Registra uscita" */
  useEffect(() => {
    if (!azione) return;
    if (azione.tipo === 'nuovo-progetto') {
      openNew();
      onConsumaAzione?.();
      return;
    }
    if (azione.tipo === 'registra-uscita') {
      const p = progetti.find((x) => x.id_progetto === azione.idProgetto);
      if (p) {
        setDetail(p);
        setDetailTab('uscite');
        setApriNuovaUscita(Date.now());
        onConsumaAzione?.();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azione, progetti]);

  useEffect(() => {
    if (!detail) { setAlbumUscite([]); return; }
    let annullato = false;
    supabase
      .from('uscite_di_progetto')
      .select('id_uscita, data_uscita, topos_uscita, link_allegati')
      .eq('progetto_padre', detail.id_progetto)
      .not('link_allegati', 'is', null)
      .neq('link_allegati', '')
      .order('data_uscita', { ascending: true })
      .then(({ data }) => {
        if (!annullato) setAlbumUscite((data ?? []) as typeof albumUscite);
      });
    return () => { annullato = true; };
  }, [detail]);

  const anni = useMemo(() => {
    const set = new Set<number>();
    progetti.forEach((p) => { if (p.anno_progetto != null) set.add(p.anno_progetto); });
    return Array.from(set).sort((a, b) => b - a);
  }, [progetti]);

  const tipiFiltro = useMemo(
    () => tipiPerFiltro(TIPI_PROGETTO, progetti.map((p) => p.tipo_progetto)),
    [TIPI_PROGETTO, progetti]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return progetti
      .filter((p) => {
        if (filtroStato === 'aperti' && p.chiuso) return false;
        if (filtroStato === 'chiusi' && !p.chiuso) return false;
        if (filtroAnno !== 'tutti' && String(p.anno_progetto) !== filtroAnno) return false;
        if (filtroTipo !== 'tutti' && p.tipo_progetto !== filtroTipo) return false;
        if (q) {
          const hay = [
            p.label_progetto, p.descrizione_progetto, p.tipo_progetto, p.topos_progetto,
            p.label_socio, p.organizzatore,
          ].filter(Boolean).join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.data_inizio_progetto ?? '').localeCompare(a.data_inizio_progetto ?? ''));
  }, [progetti, query, filtroAnno, filtroTipo, filtroStato]);

  const colonne: CsvColumn<ProgettoV>[] = useMemo(() => [
    { header: 'Progetto', value: (p) => p.label_progetto ?? '' },
    { header: 'Titolo', value: (p) => p.descrizione_progetto ?? '' },
    { header: 'Compilatore', value: (p) => p.label_socio ?? '' },
    { header: 'Referente', value: (p) => p.organizzatore ?? '' },
    { header: 'Partecipanti', value: (p) => (p.soci_partecipanti ?? []).join('; ') },
    { header: 'Inizio', value: (p) => fmtData(p.data_inizio_progetto) },
    { header: 'Fine', value: (p) => fmtData(p.data_fine_progetto) },
    { header: 'Chiuso', value: (p) => (p.chiuso ? 'Sì' : 'No') },
  ], []);

  const openNew = () => {
    setEditingId(null);
    setIsClone(false);
    setForm(emptyForm(idSocio));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (p: ProgettoV) => {
    setEditingId(p.id_progetto);
    setIsClone(false);
    setForm({
      descrizione_progetto: p.descrizione_progetto ?? '',
      tipo_progetto: p.tipo_progetto ?? '',
      topos_progetto: p.topos_progetto ?? '',
      id_socio: p.id_socio,
      organizzatore: p.organizzatore ?? '',
      soci_partecipanti: p.soci_partecipanti ?? [],
      data_inizio_progetto: p.data_inizio_progetto ?? oggiLocale(),
      data_fine_progetto: p.data_fine_progetto ?? '',
      chiuso: p.chiuso,
      note: p.note ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openClona = (p: ProgettoV) => {
    setEditingId(null);
    setIsClone(true);
    setForm({
      descrizione_progetto: `${p.descrizione_progetto ?? ''} (copia)`,
      tipo_progetto: p.tipo_progetto ?? '',
      topos_progetto: p.topos_progetto ?? '',
      id_socio: idSocio,
      organizzatore: p.organizzatore ?? '',
      soci_partecipanti: p.soci_partecipanti ?? [],
      data_inizio_progetto: oggiLocale(),
      data_fine_progetto: '',
      chiuso: false,
      note: p.note ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setFormError(null);
    if (!form.descrizione_progetto.trim()) { setFormError('Il titolo del progetto è obbligatorio.'); return; }
    if (!form.data_inizio_progetto) { setFormError('La data di inizio è obbligatoria.'); return; }
    if (!editingId && idSocio == null) { setFormError(MSG_SENZA_SOCIO); return; }
    if (form.data_fine_progetto && form.data_fine_progetto < form.data_inizio_progetto) {
      setFormError('La data di fine non può essere anteriore alla data di inizio.');
      return;
    }

    setSaving(true);
    const payload = {
      descrizione_progetto: form.descrizione_progetto.trim(),
      tipo_progetto: form.tipo_progetto.trim() || null,
      topos_progetto: form.topos_progetto.trim() || null,
      id_socio: form.id_socio,
      organizzatore: form.organizzatore.trim() || null,
      soci_partecipanti: form.soci_partecipanti,
      data_inizio_progetto: form.data_inizio_progetto,
      data_fine_progetto: form.data_fine_progetto || null,
      chiuso: form.chiuso,
      note: form.note.trim() || null,
    };

    const { error: saveError } = editingId
      ? await supabase.from('progetti').update(payload).eq('id_progetto', editingId)
      : await supabase.from('progetti').insert(payload);

    setSaving(false);
    if (saveError) { setFormError(saveError.message); return; }
    setModalOpen(false);
    if (isClone) setDetail(null);
    await load();
  };

  const handleDelete = async () => {
    if (!deleteProgetto) return;
    setDeleting(true);
    setDeleteError(null);
    const { error } = await supabase.from('progetti').delete().eq('id_progetto', deleteProgetto.id_progetto);
    setDeleting(false);
    if (error) {
      setDeleteError(
        error.code === '23503' || error.message.includes('foreign key')
          ? 'Il progetto ha uscite o trasferimenti di materiale collegati: eliminali prima, oppure segna il progetto come chiuso'
          : error.message
      );
      return;
    }
    setDeleteProgetto(null);
    setDetail(null);
    await load();
  };

  const segnaChiuso = async () => {
    if (!deleteProgetto) return;
    setDeleting(true);
    await supabase.from('progetti').update({ chiuso: true }).eq('id_progetto', deleteProgetto.id_progetto);
    setDeleting(false);
    setDeleteProgetto(null);
    await load();
  };

  const moduloProgetto = modalOpen && (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">
            {editingId ? 'Modifica progetto' : isClone ? 'Clona progetto' : 'Nuovo progetto'}
          </h2>
          <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Titolo del progetto <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={form.descrizione_progetto}
              onChange={(e) => setForm(f => ({ ...f, descrizione_progetto: e.target.value }))}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Tipo di progetto</label>
            <input
              type="text"
              list="tipi-progetto"
              value={form.tipo_progetto}
              onChange={(e) => setForm(f => ({ ...f, tipo_progetto: e.target.value }))}
              placeholder="Seleziona o digita…"
              className={inputClass}
            />
            <datalist id="tipi-progetto">
              {TIPI_PROGETTO.map((t) => <option key={t} value={t} />)}
            </datalist>
          </div>

          <div>
            <label className={labelClass}>Luogo</label>
            <input
              type="text"
              value={form.topos_progetto}
              onChange={(e) => setForm(f => ({ ...f, topos_progetto: e.target.value }))}
              className={inputClass}
            />
            <p className="text-xs text-slate-500 mt-1">
              Nome della grotta, palestra o zona; dopo un trattino il Comune o la montagna
            </p>
          </div>

          <div>
            <label className={labelClass}>Socio compilatore</label>
            <CompilatoreFisso idSocio={form.id_socio} />
          </div>

          <div>
            <label className={labelClass}>Referente di progetto</label>
            <PersonaSelect
              value={form.organizzatore}
              onChange={(v) => setForm(f => ({ ...f, organizzatore: v }))}
            />
          </div>

          <div>
            <label className={labelClass}>Partecipanti</label>
            <PartecipantiSelect
              value={form.soci_partecipanti}
              onChange={(v) => setForm(f => ({ ...f, soci_partecipanti: v }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Data di inizio</label>
              <input
                type="date"
                value={form.data_inizio_progetto}
                onChange={(e) => setForm(f => ({ ...f, data_inizio_progetto: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Data di fine</label>
              <input
                type="date"
                min={form.data_inizio_progetto || undefined}
                value={form.data_fine_progetto}
                onChange={(e) => setForm(f => ({ ...f, data_fine_progetto: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Chiuso</label>
            <div className="flex gap-2">
              {([
                { label: 'Sì', value: true },
                { label: 'No', value: false },
              ] as const).map(opt => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setForm(f => ({ ...f, chiuso: opt.value }))}
                  className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
                    form.chiuso === opt.value
                      ? 'bg-giallo-logo text-blu-logo shadow'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={labelClass}>Note</label>
            <textarea
              value={form.note}
              onChange={(e) => setForm(f => ({ ...f, note: e.target.value }))}
              rows={3}
              className={inputClass + ' resize-none'}
            />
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
            {editingId ? 'Salva modifiche' : 'Crea progetto'}
          </button>
        </div>
      </div>
    </div>
  );

  /* ── Dettaglio ── */
  if (detail) {
    const modificabile = puoModificare(detail.id_socio);
    return (
      <div className="space-y-5">
        <button
          onClick={() => setDetail(null)}
          className="flex items-center gap-2 text-sm font-medium text-blu-logo hover:gap-3 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          Indietro
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-blu-logo">{detail.descrizione_progetto ?? '—'}</h2>
              <p className="text-sm text-slate-500 mt-0.5">{detail.label_progetto ?? detail.id_progetto}</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => { setDetailTab('uscite'); setApriNuovaUscita(Date.now()); }}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Registra uscita
              </button>
              {puo('movimentazione') && <button
                onClick={() => { setDetailTab('materiale'); setApriNuovoTrasferimento(Date.now()); }}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
              >
                <Package className="w-4 h-4" />
                Nuovo trasferimento
              </button>}
              <button
                onClick={() => openClona(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-blu-logo/20 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                Clona
              </button>
              {modificabile && <button
                onClick={() => openEdit(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
              >
                <Pencil className="w-4 h-4" />
                Modifica
              </button>}
              {modificabile && <button
                onClick={() => { setDeleteProgetto(detail); setDeleteError(null); }}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold shadow-sm hover:bg-red-50 transition whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                Elimina
              </button>}
            </div>
          </div>

          {!modificabile && (
            <p className="text-xs text-slate-500 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
              Puoi modificare solo i progetti che hai inserito tu. Rivolgiti a {detail.label_socio ?? 'chi l\'ha compilato'} o a un amministratore.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            <div><span className="text-slate-400">Tipo:</span> <span className="text-slate-700">{detail.tipo_progetto ?? '—'}</span></div>
            <div><span className="text-slate-400">Luogo:</span> <span className="text-slate-700">{detail.topos_progetto ?? '—'}</span></div>
            <div><span className="text-slate-400">Compilatore:</span> <span className="text-slate-700">{detail.label_socio ?? '—'}</span></div>
            <div><span className="text-slate-400">Referente:</span> <span className="text-slate-700">{detail.organizzatore ?? '—'}</span></div>
            <div><span className="text-slate-400">Inizio:</span> <span className="text-slate-700">{fmtData(detail.data_inizio_progetto)}</span></div>
            <div><span className="text-slate-400">Fine:</span> <span className="text-slate-700">{fmtData(detail.data_fine_progetto)}</span></div>
            <div><span className="text-slate-400">Data compilazione:</span> <span className="text-slate-700">{fmtData(detail.data_compilazione)}</span></div>
            <div className="sm:col-span-2">
              <span className="text-slate-400">Stato:</span>{' '}
              <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${
                detail.chiuso ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'
              }`}>
                {detail.chiuso ? 'Chiuso' : 'Aperto'}
              </span>
            </div>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Partecipanti:</p>
            <p className="text-slate-700 text-sm mt-1">
              {(detail.soci_partecipanti ?? []).length > 0 ? detail.soci_partecipanti!.join(', ') : '—'}
            </p>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Note:</p>
            <p className="text-slate-700 text-sm mt-1 whitespace-pre-line">{detail.note ?? '—'}</p>
          </div>
        </div>

        {albumUscite.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-blu-logo mb-3">Allegati delle uscite</h3>
            <ul className="space-y-2 text-sm">
              {albumUscite.map((a) => (
                <li key={a.id_uscita} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-slate-500 whitespace-nowrap">{fmtData(a.data_uscita)}</span>
                  {a.topos_uscita && <span className="text-slate-700">{a.topos_uscita}</span>}
                  <a
                    href={a.link_allegati}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-blu-logo font-medium underline underline-offset-2 hover:text-blu-logo/70"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Apri allegati
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Schede */}
        <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200 w-fit">
          <button
            onClick={() => setDetailTab('uscite')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
              detailTab === 'uscite' ? 'bg-giallo-logo text-blu-logo shadow-sm' : 'text-slate-500 hover:text-blu-logo'
            }`}
          >
            <Mountain className="w-4 h-4" />
            Uscite
          </button>
          <button
            onClick={() => setDetailTab('materiale')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
              detailTab === 'materiale' ? 'bg-giallo-logo text-blu-logo shadow-sm' : 'text-slate-500 hover:text-blu-logo'
            }`}
          >
            <Package className="w-4 h-4" />
            Materiale
          </button>
        </div>

        {detailTab === 'uscite' && <UsciteTab progetto={detail} onChanged={load} apriNuovaUscita={apriNuovaUscita} uscitaRichiesta={uscitaRichiesta} />}

        {detailTab === 'materiale' && (
          <MaterialeProgettoTab
            progetto={detail}
            idSocioUtente={idSocio}
            onChanged={load}
            apriNuovoTrasferimento={apriNuovoTrasferimento}
          />
        )}

        {moduloProgetto}

        {/* Modale conferma eliminazione */}
        {deleteProgetto && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Elimina progetto</p>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Vuoi eliminare <strong>{deleteProgetto.descrizione_progetto}</strong>? Questa azione è irreversibile.
                  </p>
                </div>
              </div>

              {deleteError && (
                <div className="rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo">
                  {deleteError}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setDeleteProgetto(null)}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
                >
                  Annulla
                </button>
                {deleteError && deleteError.startsWith('Il progetto ha uscite') ? (
                  <button
                    onClick={segnaChiuso}
                    disabled={deleting}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blu-logo text-white text-sm font-semibold hover:brightness-125 disabled:opacity-60 transition"
                  >
                    {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Segna come chiuso
                  </button>
                ) : (
                  <button
                    onClick={handleDelete}
                    disabled={deleting}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition"
                  >
                    {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Elimina
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Barra superiore */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Progetti</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={filtered} colonne={colonne} nomePagina="progetti" disabled={loading || !!error} />
          <button
            onClick={openNew}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Nuovo progetto
          </button>
        </div>
      </div>

      {/* Ricerca + filtri */}
      <div className="flex flex-col sm:flex-row gap-3 flex-wrap items-start">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per titolo, luogo, compilatore, referente…"
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
          />
        </div>
        <select
          value={filtroAnno}
          onChange={(e) => setFiltroAnno(e.target.value)}
          className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer"
        >
          <option value="tutti">Tutti gli anni</option>
          {anni.map((a) => <option key={a} value={String(a)}>{a}</option>)}
        </select>
        <select
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer"
        >
          <option value="tutti">Tutti i tipi</option>
          {tipiFiltro.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200">
          {(['aperti', 'chiusi', 'tutti'] as StatoFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFiltroStato(f)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                filtroStato === f
                  ? 'bg-giallo-logo text-blu-logo shadow-sm'
                  : 'text-slate-500 hover:text-blu-logo'
              }`}
            >
              {f === 'aperti' ? 'Aperti' : f === 'chiusi' ? 'Chiusi' : 'Tutti'}
            </button>
          ))}
        </div>
      </div>

      {loading && <PageLoader text="Caricamento progetti…" />}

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
          <FolderKanban className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessun progetto trovato{(query || filtroAnno !== 'tutti' || filtroTipo !== 'tutti' || filtroStato !== 'aperti') && ' con i filtri attivi'}.</p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Progetto</th>
                  <th className="px-4 py-3">Titolo</th>
                  <th className="px-4 py-3">Compilatore</th>
                  <th className="px-4 py-3">Referente</th>
                  <th className="px-4 py-3">Partecipanti</th>
                  <th className="px-4 py-3 whitespace-nowrap">Inizio</th>
                  <th className="px-4 py-3 whitespace-nowrap">Fine</th>
                  <th className="px-4 py-3 whitespace-nowrap">Chiuso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr
                    key={p.id_progetto}
                    onClick={() => { setDetail(p); setDetailTab('uscite'); }}
                    className="hover:bg-giallo-sfondo/60 transition cursor-pointer"
                  >
                    <td className="px-4 py-3 text-slate-800 font-medium whitespace-nowrap">{p.label_progetto ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{p.descrizione_progetto ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{p.label_socio ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{p.organizzatore ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600" title={(p.soci_partecipanti ?? []).join(', ')}>
                      {abbrevia(p.soci_partecipanti)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtData(p.data_inizio_progetto)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtData(p.data_fine_progetto)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${
                        p.chiuso ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'
                      }`}>
                        {p.chiuso ? 'Sì' : 'No'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {moduloProgetto}
    </div>
  );
}