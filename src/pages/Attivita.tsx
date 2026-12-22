import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  CalendarDays,
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Package,
  Copy,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderKanban,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import PageLoader from '@/components/PageLoader';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import MaterialeTrasferimentiTab from '@/components/MaterialeTrasferimentiTab';
import CompilatoreFisso from '@/components/CompilatoreFisso';
import PersonaSelect from '@/components/PersonaSelect';
import PartecipantiSelect from '@/components/PartecipantiSelect';
import CommentiRelazione from '@/components/CommentiRelazione';
import AvvisoData from '@/components/AvvisoData';
import { oggiLocale, dataFutura, MSG_DATA_FUTURA, MSG_SENZA_SOCIO } from '@/lib/date';
import { useTipiAttivita, useTipiProgetto, tipiPerFiltro } from '@/lib/tipi';
import type { CsvColumn } from '@/lib/csv';
import type { DettaglioRichiesto } from '@/App';
import type { AzioneRapida } from '@/lib/azioniRapide';
import { normalizzaLink } from '@/lib/link';

interface Attivita {
  id_attivita: string;
  data_compilazione: string | null;
  data_attivita: string | null;
  tipo_attivita: string | null;
  topos_attivita: string | null;
  descrizione_attivita: string | null;
  id_socio: number | null;
  organizzatore: string | null;
  soci_partecipanti: string[] | null;
  note: string | null;
  link_allegati: string | null;
}

interface AttivitaV extends Attivita {
  label_attivita: string | null;
  label_socio: string | null;
}

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const tronca = (s: string | null, max = 50) => {
  if (!s) return '—';
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

const abbrevia = (elenco: string[] | null, max = 3) => {
  if (!elenco || elenco.length === 0) return '—';
  if (elenco.length <= max) return elenco.join(', ');
  return `${elenco.slice(0, max).join(', ')} +${elenco.length - max}`;
};

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

interface FormState {
  data_attivita: string;
  tipo_attivita: string;
  topos_attivita: string;
  descrizione_attivita: string;
  id_socio: number | null;
  organizzatore: string;
  soci_partecipanti: string[];
  note: string;
  link_allegati: string;
}

const emptyForm = (idSocioDefault: number | null): FormState => ({
  data_attivita: oggiLocale(),
  tipo_attivita: '',
  topos_attivita: '',
  descrizione_attivita: '',
  id_socio: idSocioDefault,
  organizzatore: '',
  soci_partecipanti: [],
  note: '',
  link_allegati: '',
});

interface AttivitaProps {
  dettaglioIniziale?: DettaglioRichiesto | null;
  onConsumaDettaglio?: () => void;
  azione?: AzioneRapida | null;
  onConsumaAzione?: () => void;
  /* Apre un progetto (usato dopo "Trasforma in uscita di progetto") */
  onApriProgetto?: (idProgetto: string) => void;
}

export default function Attivita({ dettaglioIniziale, onConsumaDettaglio, azione, onConsumaAzione, onApriProgetto }: AttivitaProps) {
  const { idSocio, puo, puoModificare } = useRole();
  const TIPI_ATTIVITA = useTipiAttivita();
  const TIPI_PROGETTO = useTipiProgetto();
  const puoMovimentare = puo('movimentazione');

  const [attivita, setAttivita] = useState<AttivitaV[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filtroAnno, setFiltroAnno] = useState('tutti');
  const [filtroTipo, setFiltroTipo] = useState('tutti');

  const [detail, setDetail] = useState<AttivitaV | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isClone, setIsClone] = useState(false);

  /* Trasforma in uscita di progetto */
  const [trasfOpen, setTrasfOpen] = useState(false);
  const [trasfModo, setTrasfModo] = useState<'nuovo' | 'esistente'>('nuovo');
  const [trasfTitolo, setTrasfTitolo] = useState('');
  const [trasfTipo, setTrasfTipo] = useState('');
  const [trasfProgetto, setTrasfProgetto] = useState('');
  const [trasfFiltroStato, setTrasfFiltroStato] = useState<'aperti' | 'chiusi' | 'tutti'>('aperti');
  const [progettiElenco, setProgettiElenco] = useState<
    { id_progetto: string; descrizione_progetto: string | null; anno_progetto: number | null; chiuso: boolean }[]
  >([]);
  const [trasfWorking, setTrasfWorking] = useState(false);
  const [trasfError, setTrasfError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm(idSocio));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteAttivita, setDeleteAttivita] = useState<AttivitaV | null>(null);
  const [numeroTrasferimenti, setNumeroTrasferimenti] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  /* Scheda Materiale del dettaglio: movimenti gestiti da MaterialeTrasferimentiTab; qui solo il numero e il segnale di apertura */
  const [nMovimenti, setNMovimenti] = useState(0);
  const [apriNuovoTrasferimento, setApriNuovoTrasferimento] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.from('attivita_v').select('*');
    if (err) setError(err.message);
    else setAttivita((data ?? []) as AttivitaV[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  /* Numero di movimenti di materiale dell'attività aperta (serve al messaggio di «Registra come…») */
  useEffect(() => {
    if (!detail) { setNMovimenti(0); return; }
    supabase
      .from('dettaglio_trasferimento_attivita')
      .select('id_dettaglio_attivita, trasferimento_materiale_attivita!inner(id_attivita)', { count: 'exact', head: true })
      .eq('trasferimento_materiale_attivita.id_attivita', detail.id_attivita)
      .then(({ count }) => setNMovimenti(count ?? 0));
  }, [detail]);

  useEffect(() => {
    setDetail(prev => (prev ? attivita.find(a => a.id_attivita === prev.id_attivita) ?? null : null));
  }, [attivita]);
  const [richiediTrasf, setRichiediTrasf] = useState(false);
  const [commentoEvidenziato, setCommentoEvidenziato] = useState<number | null>(null);

  /* Dettaglio richiesto da un'altra pagina (es. dal dettaglio articolo), aperto direttamente sulla scheda Materiale */
  useEffect(() => {
    if (!dettaglioIniziale || dettaglioIniziale.tipo !== 'attivita') return;
    const a = attivita.find(x => x.id_attivita === dettaglioIniziale.id);
    if (a) {
      setDetail(a);
      if (dettaglioIniziale.apriTrasforma) setRichiediTrasf(true);
      setCommentoEvidenziato(dettaglioIniziale.idCommento ?? null);
      onConsumaDettaglio?.();
    }
  }, [dettaglioIniziale, attivita, onConsumaDettaglio]);

  const anni = useMemo(() => {
    const set = new Set<string>();
    attivita.forEach((a) => {
      if (a.data_attivita) set.add(a.data_attivita.slice(0, 4));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [attivita]);

  const tipiFiltro = useMemo(
    () => tipiPerFiltro(TIPI_ATTIVITA, attivita.map((a) => a.tipo_attivita)),
    [TIPI_ATTIVITA, attivita]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attivita
      .filter((a) => {
        if (filtroAnno !== 'tutti' && (a.data_attivita ?? '').slice(0, 4) !== filtroAnno) return false;
        if (filtroTipo !== 'tutti' && a.tipo_attivita !== filtroTipo) return false;
        if (q) {
          const hay = [
            a.label_attivita, a.tipo_attivita, a.topos_attivita, a.descrizione_attivita,
            a.label_socio, a.organizzatore, a.note,
          ].filter(Boolean).join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((x, y) => (y.data_attivita ?? '').localeCompare(x.data_attivita ?? ''));
  }, [attivita, query, filtroAnno, filtroTipo]);

  /* Navigazione cronologica tra tutte le attività (dalla più vecchia alla più recente) */
  const cronologiche = useMemo(
    () =>
      [...attivita].sort(
        (a, b) =>
          (a.data_attivita ?? '').localeCompare(b.data_attivita ?? '') ||
          (a.data_compilazione ?? '').localeCompare(b.data_compilazione ?? '') ||
          a.id_attivita.localeCompare(b.id_attivita)
      ),
    [attivita]
  );
  const indiceDetail = detail ? cronologiche.findIndex((a) => a.id_attivita === detail.id_attivita) : -1;
  const precedente = indiceDetail > 0 ? cronologiche[indiceDetail - 1] : null;
  const successiva =
    indiceDetail >= 0 && indiceDetail < cronologiche.length - 1 ? cronologiche[indiceDetail + 1] : null;

  const colonne: CsvColumn<AttivitaV>[] = useMemo(() => [
    { header: 'Attività', value: (a) => a.label_attivita ?? '' },
    { header: 'Data', value: (a) => fmtData(a.data_attivita) },
    { header: 'Tipo', value: (a) => a.tipo_attivita ?? '' },
    { header: 'Luogo', value: (a) => a.topos_attivita ?? '' },
    { header: 'Descrizione', value: (a) => a.descrizione_attivita ?? '' },
    { header: 'Compilatore', value: (a) => a.label_socio ?? '' },
    { header: 'Organizzatore', value: (a) => a.organizzatore ?? '' },
    { header: 'Partecipanti', value: (a) => (a.soci_partecipanti ?? []).join('; ') },
    { header: 'Note', value: (a) => a.note ?? '' },
    { header: 'Link ad allegati', value: (a) => a.link_allegati ?? '' },
  ], []);

  const openNew = () => {
    setEditingId(null);
    setIsClone(false);
    setForm(emptyForm(idSocio));
    setFormError(null);
    setModalOpen(true);
  };
    /* Azione rapida dal menu: apre "Nuova attività" */
  useEffect(() => {
    if (azione?.tipo !== 'nuova-attivita') return;
    openNew();
    onConsumaAzione?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azione]);

  const openEdit = (a: AttivitaV) => {
    setEditingId(a.id_attivita);
    setIsClone(false);
    setForm({
      data_attivita: a.data_attivita ?? oggiLocale(),
      tipo_attivita: a.tipo_attivita ?? '',
      topos_attivita: a.topos_attivita ?? '',
      descrizione_attivita: a.descrizione_attivita ?? '',
      id_socio: a.id_socio,
      organizzatore: a.organizzatore ?? '',
      soci_partecipanti: a.soci_partecipanti ?? [],
      note: a.note ?? '',
      link_allegati: a.link_allegati ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openClona = (a: AttivitaV) => {
    setEditingId(null);
    setIsClone(true);
    setForm({
      data_attivita: oggiLocale(),
      tipo_attivita: a.tipo_attivita ?? '',
      topos_attivita: a.topos_attivita ?? '',
      descrizione_attivita: a.descrizione_attivita ?? '',
      id_socio: idSocio,
      organizzatore: a.organizzatore ?? '',
      soci_partecipanti: a.soci_partecipanti ?? [],
      note: a.note ?? '',
      link_allegati: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setFormError(null);
    if (!form.data_attivita) { setFormError("La data dell'attività è obbligatoria."); return; }
    if (dataFutura(form.data_attivita)) { setFormError(MSG_DATA_FUTURA); return; }
    if (!editingId && idSocio == null) { setFormError(MSG_SENZA_SOCIO); return; }

    setSaving(true);
    const payload = {
      data_attivita: form.data_attivita,
      tipo_attivita: form.tipo_attivita.trim() || null,
      topos_attivita: form.topos_attivita.trim() || null,
      descrizione_attivita: form.descrizione_attivita.trim() || null,
      id_socio: form.id_socio,
      organizzatore: form.organizzatore.trim() || null,
      soci_partecipanti: form.soci_partecipanti,
      note: form.note.trim() || null,
      link_allegati: normalizzaLink(form.link_allegati),
    };

    const { error: saveError } = editingId
      ? await supabase.from('attivita').update(payload).eq('id_attivita', editingId)
      : await supabase.from('attivita').insert(payload);

    setSaving(false);
    if (saveError) { setFormError(saveError.message); return; }
    setModalOpen(false);
    if (isClone) setDetail(null);
    await load();
  };

  const apriTrasforma = (a: AttivitaV) => {
    setTrasfModo('nuovo');
    setTrasfTitolo(a.topos_attivita ?? a.tipo_attivita ?? '');
    setTrasfTipo(a.tipo_attivita && TIPI_PROGETTO.includes(a.tipo_attivita) ? a.tipo_attivita : '');
    setTrasfProgetto('');
    setTrasfFiltroStato('aperti');
    setTrasfError(null);
    setTrasfOpen(true);
    supabase
      .from('progetti_v')
      .select('id_progetto, descrizione_progetto, anno_progetto, chiuso, data_inizio_progetto')
      .order('data_inizio_progetto', { ascending: false })
      .then(({ data }) => setProgettiElenco((data ?? []) as typeof progettiElenco));
  };

  /* Aperto da Pianificazione: apre subito «Trasforma in uscita di progetto» */
  useEffect(() => {
    if (richiediTrasf && detail) {
      setRichiediTrasf(false);
      apriTrasforma(detail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [richiediTrasf, detail]);

  const confermaTrasforma = async () => {
    if (!detail) return;
    setTrasfError(null);
    if (trasfModo === 'nuovo' && !trasfTitolo.trim()) { setTrasfError('Il titolo del progetto è obbligatorio.'); return; }
    if (trasfModo === 'esistente' && !trasfProgetto) { setTrasfError('Scegli il progetto.'); return; }
    setTrasfWorking(true);
    const { data, error: err } = await supabase.rpc('trasforma_attivita', {
      p_id_attivita: detail.id_attivita,
      p_progetto: trasfModo === 'esistente' ? trasfProgetto : null,
      p_titolo: trasfModo === 'nuovo' ? trasfTitolo.trim() : null,
      p_tipo: trasfModo === 'nuovo' ? (trasfTipo.trim() || null) : null,
    });
    setTrasfWorking(false);
    if (err) { setTrasfError(err.message); return; }
    setTrasfOpen(false);
    setDetail(null);
    await load();
    if (data) onApriProgetto?.(String(data));
  };

  const chiediEliminazione = async (a: AttivitaV) => {
    setDeleteAttivita(a);
    setNumeroTrasferimenti(null);
    const { count } = await supabase
      .from('dettaglio_trasferimento_attivita')
      .select('id_dettaglio_attivita, trasferimento_materiale_attivita!inner(id_attivita)', { count: 'exact', head: true })
      .eq('trasferimento_materiale_attivita.id_attivita', a.id_attivita);
    setNumeroTrasferimenti(count ?? 0);
  };

  const handleDelete = async () => {
    if (!deleteAttivita) return;
    setDeleting(true);
    const { error } = await supabase.from('attivita').delete().eq('id_attivita', deleteAttivita.id_attivita);
    setDeleting(false);
    if (error) return;
    setDeleteAttivita(null);
    setDetail(null);
    await load();
  };

  /* ── Modulo attività (a livello pagina: si apre anche sopra il dettaglio) ── */
  const moduloAttivita = modalOpen && (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">
            {editingId ? 'Modifica attività' : isClone ? 'Clona attività' : 'Nuova attività'}
          </h2>
          <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Data dell'attività <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={form.data_attivita}
              max={oggiLocale()}
              onChange={(e) => setForm(f => ({ ...f, data_attivita: e.target.value }))}
              className={inputClass}
            />
            <AvvisoData data={form.data_attivita} />
          </div>

          <div>
            <label className={labelClass}>Tipo di attività</label>
            <input
              type="text"
              list="tipi-attivita"
              value={form.tipo_attivita}
              onChange={(e) => setForm(f => ({ ...f, tipo_attivita: e.target.value }))}
              placeholder="Seleziona o digita…"
              className={inputClass}
            />
            <datalist id="tipi-attivita">
              {TIPI_ATTIVITA.map((t) => <option key={t} value={t} />)}
            </datalist>
          </div>

          <div>
            <label className={labelClass}>Luogo</label>
            <input
              type="text"
              value={form.topos_attivita}
              onChange={(e) => setForm(f => ({ ...f, topos_attivita: e.target.value }))}
              className={inputClass}
            />
            <p className="text-xs text-slate-500 mt-1">
              Nome della grotta, palestra o zona; dopo un trattino il Comune o la montagna
            </p>
          </div>

          <div>
            <label className={labelClass}>Descrizione</label>
            <textarea
              value={form.descrizione_attivita}
              onChange={(e) => setForm(f => ({ ...f, descrizione_attivita: e.target.value }))}
              rows={3}
              className={inputClass + ' resize-none'}
            />
          </div>

          <div>
            <label className={labelClass}>Socio compilatore</label>
            <CompilatoreFisso idSocio={form.id_socio} />
          </div>

          <div>
            <label className={labelClass}>Organizzatore</label>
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

          <div>
            <label className={labelClass}>Link ad allegati</label>
            <input
              type="text"
              inputMode="url"
              value={form.link_allegati}
              onChange={(e) => setForm(f => ({ ...f, link_allegati: e.target.value }))}
              placeholder="https://…"
              className={inputClass}
            />
            <p className="text-xs text-slate-500 mt-1">Facoltativo. Inserisci il link a una cartella esterna (es. Google Drive) dove hai caricato gli allegati da collegare a questa voce: foto, rilievi, documenti, ecc. Qui va solo il link: i file restano nella cartella esterna.</p>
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
            {editingId ? 'Salva modifiche' : 'Crea attività'}
          </button>
        </div>
      </div>
    </div>
  );

  /* ── Finestra "Trasforma in uscita di progetto" ── */
  const modaleTrasforma = trasfOpen && detail && (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">Trasforma in uscita di progetto</h2>
          <button onClick={() => setTrasfOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div className="flex gap-2">
            {([
              { label: 'Nuovo progetto', value: 'nuovo' },
              { label: 'Progetto esistente', value: 'esistente' },
            ] as const).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTrasfModo(opt.value)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition ${
                  trasfModo === opt.value
                    ? 'bg-giallo-logo text-blu-logo shadow'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {trasfModo === 'nuovo' ? (
            <>
              <div>
                <label className={labelClass}>Titolo del nuovo progetto <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={trasfTitolo}
                  onChange={(e) => setTrasfTitolo(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Tipo di progetto</label>
                <input
                  type="text"
                  list="tipi-progetto-trasf"
                  value={trasfTipo}
                  onChange={(e) => setTrasfTipo(e.target.value)}
                  placeholder="Seleziona o digita…"
                  className={inputClass}
                />
                <datalist id="tipi-progetto-trasf">
                  {TIPI_PROGETTO.map((t) => <option key={t} value={t} />)}
                </datalist>
              </div>
              <p className="text-xs text-slate-500">
                Il progetto parte dalla data di questa attività e prende luogo, organizzatore e partecipanti; poi potrai modificarlo.
              </p>
            </>
          ) : (
            <div>
              <label className={labelClass}>Progetto <span className="text-red-500">*</span></label>
              <div className="flex gap-2 mb-2">
                {([
                  { label: 'Aperti', value: 'aperti' },
                  { label: 'Chiusi', value: 'chiusi' },
                  { label: 'Tutti', value: 'tutti' },
                ] as const).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => { setTrasfFiltroStato(opt.value); setTrasfProgetto(''); }}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
                      trasfFiltroStato === opt.value
                        ? 'bg-blu-logo text-white'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <select
                value={trasfProgetto}
                onChange={(e) => setTrasfProgetto(e.target.value)}
                className={inputClass}
              >
                <option value="">Scegli il progetto…</option>
                {progettiElenco
                  .filter((p) => trasfFiltroStato === 'tutti' || (trasfFiltroStato === 'chiusi' ? p.chiuso : !p.chiuso))
                  .map((p) => (
                  <option key={p.id_progetto} value={p.id_progetto}>
                    {p.descrizione_progetto ?? p.id_progetto}
                    {p.anno_progetto ? ` (${p.anno_progetto})` : ''}
                    {p.chiuso ? ' - chiuso' : ''}
                  </option>
                ))}
              </select>
              <p className="text-xs text-slate-500 mt-1">
                I partecipanti dell'attività vengono aggiunti a quelli del progetto.
              </p>
            </div>
          )}

          <div className="rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo space-y-1">
            <p className="font-medium">Cosa succede</p>
            <p>
              L'attività diventa un'uscita del progetto, con gli stessi dati (data, tipo, luogo, descrizione, organizzatore,
              partecipanti, note, link ad allegati) e lo stesso compilatore.
              {nMovimenti > 0 && ` I ${nMovimenti} movimenti di materiale registrati passano al progetto.`}
              {' '}L'attività originale viene eliminata. L'operazione non si può annullare.
            </p>
          </div>

          {trasfError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {trasfError}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
          <button
            onClick={() => setTrasfOpen(false)}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            Annulla
          </button>
          <button
            onClick={confermaTrasforma}
            disabled={trasfWorking}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
          >
            {trasfWorking && <Loader2 className="w-4 h-4 animate-spin" />}
            Trasforma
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => setDetail(null)}
            className="flex items-center gap-2 text-sm font-medium text-blu-logo hover:gap-3 transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            Indietro
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => precedente && setDetail(precedente)}
              disabled={!precedente}
              title={precedente ? fmtData(precedente.data_attivita) : undefined}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />Precedente{precedente && <span className="hidden sm:inline text-slate-500">· {fmtData(precedente.data_attivita)}</span>}
            </button>
            <button
              onClick={() => successiva && setDetail(successiva)}
              disabled={!successiva}
              title={successiva ? fmtData(successiva.data_attivita) : undefined}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
            >
              Successiva{successiva && <span className="hidden sm:inline text-slate-500">· {fmtData(successiva.data_attivita)}</span>}<ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-blu-logo">{detail.tipo_attivita ?? 'Attività'}</h2>
              <p className="text-sm text-slate-500 mt-0.5">{detail.label_attivita ?? detail.id_attivita}</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              {puoMovimentare && <button
                onClick={() => setApriNuovoTrasferimento(Date.now())}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
              >
                <Package className="w-4 h-4" />
                Nuovo trasferimento
              </button>}
              {modificabile && <button
                onClick={() => apriTrasforma(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-blu-logo/20 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition whitespace-nowrap"
              >
                <FolderKanban className="w-4 h-4" />
                Trasforma in uscita di progetto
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
                onClick={() => chiediEliminazione(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold shadow-sm hover:bg-red-50 transition whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                Elimina
              </button>}
            </div>
          </div>

          {!modificabile && (
            <p className="text-xs text-slate-500 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
              Puoi modificare solo le relazioni che hai inserito tu. Rivolgiti a {detail.label_socio ?? 'chi l\'ha compilata'} o a un amministratore.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            <div><span className="text-slate-400">Data:</span> <span className="text-slate-700">{fmtData(detail.data_attivita)}</span></div>
            <div><span className="text-slate-400">Tipo:</span> <span className="text-slate-700">{detail.tipo_attivita ?? '—'}</span></div>
            <div><span className="text-slate-400">Luogo:</span> <span className="text-slate-700">{detail.topos_attivita ?? '—'}</span></div>
            <div><span className="text-slate-400">Compilatore:</span> <span className="text-slate-700">{detail.label_socio ?? '—'}</span></div>
            <div><span className="text-slate-400">Organizzatore:</span> <span className="text-slate-700">{detail.organizzatore ?? '—'}</span></div>
            <div><span className="text-slate-400">Data compilazione:</span> <span className="text-slate-700">{fmtData(detail.data_compilazione)}</span></div>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Descrizione:</p>
            <p className="text-slate-700 text-sm mt-1 whitespace-pre-line">{detail.descrizione_attivita ?? '—'}</p>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Partecipanti:</p>
            <p className="text-slate-700 text-sm mt-1">
              {(detail.soci_partecipanti ?? []).length > 0 ? detail.soci_partecipanti!.join(', ') : '—'}
            </p>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Allegati:</p>
            <p className="text-sm mt-1">
              {detail.link_allegati ? (
                <a
                  href={detail.link_allegati}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-blu-logo font-medium underline underline-offset-2 hover:text-blu-logo/70"
                >
                  <ExternalLink className="w-4 h-4" />
                  Apri allegati
                </a>
              ) : (
                <span className="text-slate-700">—</span>
              )}
            </p>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Note:</p>
            <p className="text-slate-700 text-sm mt-1 whitespace-pre-line">{detail.note ?? '—'}</p>
          </div>
        </div>

        <CommentiRelazione idAttivita={detail.id_attivita} idSocioCompilatore={detail.id_socio} evidenzia={commentoEvidenziato} />

        {/* Scheda Materiale */}
        <div className="flex gap-1 p-1 bg-white rounded-xl border border-slate-200 w-fit">
          <button className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-giallo-logo text-blu-logo shadow-sm">
            <Package className="w-4 h-4" />
            Materiale
          </button>
        </div>

        <MaterialeTrasferimentiTab
          tipo="attivita"
          idDestinazione={detail.id_attivita}
          idSocioUtente={idSocio}
          onChanged={() => setNMovimenti((n) => n)}
          apriNuovoTrasferimento={apriNuovoTrasferimento}
        />

        {moduloAttivita}
        {modaleTrasforma}

        {/* Modale conferma eliminazione attività */}
        {deleteAttivita && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Elimina attività</p>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Vuoi eliminare l'attività del <strong>{fmtData(deleteAttivita.data_attivita)}</strong>? Questa azione è irreversibile.
                  </p>
                  {numeroTrasferimenti !== null && numeroTrasferimenti > 0 && (
                    <p className="text-sm text-blu-logo mt-2 font-medium">
                      Verranno eliminate anche {numeroTrasferimenti} righe di trasferimento materiale collegate all'attività.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setDeleteAttivita(null)}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
                >
                  Annulla
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition"
                >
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

  return (
    <div className="space-y-5">
      {/* Barra superiore */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Attività</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={filtered} colonne={colonne} nomePagina="attivita" disabled={loading || !!error} />
          <button
            onClick={openNew}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Nuova attività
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
            placeholder="Cerca per tipo, luogo, descrizione, compilatore…"
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
          />
        </div>
        <select
          value={filtroAnno}
          onChange={(e) => setFiltroAnno(e.target.value)}
          className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer"
        >
          <option value="tutti">Tutti gli anni</option>
          {anni.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer"
        >
          <option value="tutti">Tutti i tipi</option>
          {tipiFiltro.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {loading && <PageLoader text="Caricamento attività…" />}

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
          <CalendarDays className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessuna attività trovata{(query || filtroAnno !== 'tutti' || filtroTipo !== 'tutti') && ' con i filtri attivi'}.</p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Attività</th>
                  <th className="px-4 py-3">Descrizione</th>
                  <th className="px-4 py-3">Compilatore</th>
                  <th className="px-4 py-3">Organizzatore</th>
                  <th className="px-4 py-3">Partecipanti</th>
                  <th className="px-4 py-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr
                    key={a.id_attivita}
                    onClick={() => setDetail(a)}
                    className="hover:bg-giallo-sfondo/60 transition cursor-pointer"
                  >
                    <td className="px-4 py-3 text-slate-800 font-medium whitespace-nowrap">{a.label_attivita ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600" title={a.descrizione_attivita ?? undefined}>{tronca(a.descrizione_attivita)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{a.label_socio ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{a.organizzatore ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600" title={(a.soci_partecipanti ?? []).join(', ')}>{abbrevia(a.soci_partecipanti)}</td>
                    <td className="px-4 py-3 text-slate-600" title={a.note ?? undefined}>{tronca(a.note, 30)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {moduloAttivita}
    </div>
  );
}