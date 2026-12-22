import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  Pencil,
  Trash2,
  X,
  Loader2,
  Mountain,
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Copy,
  ChevronLeft,
  ExternalLink,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import type { ProgettoV, UscitaDiProgetto as UscitaBase, Socio } from '@/lib/types';
import { normalizzaLink } from '@/lib/link';

type UscitaDiProgetto = UscitaBase & { link_allegati?: string | null };
import EsportaCsvButton from '@/components/EsportaCsvButton';
import CompilatoreFisso from '@/components/CompilatoreFisso';
import PersonaSelect from '@/components/PersonaSelect';
import PartecipantiSelect from '@/components/PartecipantiSelect';
import { impostaPartecipantiProgetto } from '@/lib/progetti';
import { oggiLocale, dataFutura, MSG_DATA_FUTURA, MSG_SENZA_SOCIO } from '@/lib/date';
import { useTipiAttivita } from '@/lib/tipi';
import AvvisoData from '@/components/AvvisoData';
import CommentiRelazione from '@/components/CommentiRelazione';
import type { CsvColumn } from '@/lib/csv';

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const abbrevia = (elenco: string[] | null, max = 3) => {
  if (!elenco || elenco.length === 0) return '—';
  if (elenco.length <= max) return elenco.join(', ');
  return `${elenco.slice(0, max).join(', ')} +${elenco.length - max}`;
};

const tronca = (s: string | null, max = 50) => {
  if (!s) return '—';
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

const chiave = (s: string) => s.trim().toLowerCase();
const stesso = (a: string, b: string) => chiave(a) === chiave(b);

interface FormState {
  data_uscita: string;
  tipo_uscita: string;
  topos_uscita: string;
  descrizione_uscita: string;
  id_socio: number | null;
  organizzatore: string;
  soci_partecipanti: string[];
  note: string;
  link_allegati: string;
}

interface UsciteTabProps {
  progetto: ProgettoV;
  onChanged: () => void;
  /* Apre il modulo di nuova uscita da fuori (pulsante nell'intestazione del dettaglio progetto) */
  apriNuovaUscita?: number | null;
  /* Uscita (ed eventuale commento) da aprire subito, arrivando da una notifica */
  uscitaRichiesta?: { id: string; idCommento: number | null } | null;
}

export default function UsciteTab({ progetto, onChanged, apriNuovaUscita, uscitaRichiesta }: UsciteTabProps) {
  const [commentoEvidenziato, setCommentoEvidenziato] = useState<number | null>(null);
  const richiestaGestita = useRef<typeof uscitaRichiesta>(null);
  const { idSocio, puoModificareUscita } = useRole();
  const TIPI_USCITA = useTipiAttivita();
  const modificabile = (u: UscitaDiProgetto) => puoModificareUscita(u.id_socio, progetto.organizzatore);

  const [uscite, setUscite] = useState<UscitaDiProgetto[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isClone, setIsClone] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteUscita, setDeleteUscita] = useState<UscitaDiProgetto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [detail, setDetail] = useState<UscitaDiProgetto | null>(null);

  const [formOriginale, setFormOriginale] = useState<string[]>([]);
  const [avvisoAggiunti, setAvvisoAggiunti] = useState<string | null>(null);
  const [erroreProgetto, setErroreProgetto] = useState<string | null>(null);
  const [rimozioneProposta, setRimozioneProposta] = useState<string[] | null>(null);
  const [applicandoRimozione, setApplicandoRimozione] = useState(false);

  const [sociLabels, setSociLabels] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!avvisoAggiunti) return;
    const t = setTimeout(() => setAvvisoAggiunti(null), 8000);
    return () => clearTimeout(t);
  }, [avvisoAggiunti]);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('uscite_di_progetto')
      .select('*')
      .eq('progetto_padre', progetto.id_progetto);
    setUscite((data ?? []) as UscitaDiProgetto[]);
    setLoading(false);
  }, [progetto.id_progetto]);

  useEffect(() => { load(); }, [load]);

  /* Apre il modulo di nuova uscita su richiesta del dettaglio progetto */
  useEffect(() => {
    if (apriNuovaUscita != null) openNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apriNuovaUscita]);

  /* Etichette dei soci per il dettaglio (id_socio → label_socio) */
  useEffect(() => {
    supabase
      .from('soci')
      .select('id_socio, label_socio')
      .then(({ data }) => {
        const mappa: Record<number, string> = {};
        (data ?? []).forEach((s) => { mappa[(s as Socio).id_socio] = (s as Socio).label_socio ?? ''; });
        setSociLabels(mappa);
      });
  }, []);

  const compilatoreLabel = (id: number | null) => (id == null ? '—' : sociLabels[id] ?? String(id));

  const sorted = useMemo(
    () => [...uscite].sort((a, b) => (b.data_uscita ?? '').localeCompare(a.data_uscita ?? '')),
    [uscite]
  );

  /* Navigazione cronologica tra le uscite di questo progetto */
  const cronologiche = useMemo(
    () =>
      [...uscite].sort(
        (a, b) =>
          (a.data_uscita ?? '').localeCompare(b.data_uscita ?? '') ||
          (a.data_compilazione ?? '').localeCompare(b.data_compilazione ?? '') ||
          a.id_uscita.localeCompare(b.id_uscita)
      ),
    [uscite]
  );
  const indiceDetail = detail ? cronologiche.findIndex((u) => u.id_uscita === detail.id_uscita) : -1;
  const precedente = indiceDetail > 0 ? cronologiche[indiceDetail - 1] : null;
  const successiva =
    indiceDetail >= 0 && indiceDetail < cronologiche.length - 1 ? cronologiche[indiceDetail + 1] : null;

  /* Apre l'uscita richiesta da una notifica */
  useEffect(() => {
    if (!uscitaRichiesta || richiestaGestita.current === uscitaRichiesta) return;
    const u = uscite.find((x) => x.id_uscita === uscitaRichiesta.id);
    if (u) {
      richiestaGestita.current = uscitaRichiesta;
      setDetail(u);
      setCommentoEvidenziato(uscitaRichiesta.idCommento);
    }
  }, [uscitaRichiesta, uscite]);

  /* Aggiorna il dettaglio aperto quando la lista viene ricaricata */
  useEffect(() => {
    setDetail(prev => (prev ? uscite.find(u => u.id_uscita === prev.id_uscita) ?? null : null));
  }, [uscite]);

  const leggiPartecipantiProgetto = async (): Promise<string[]> => {
    const { data } = await supabase
      .from('progetti')
      .select('soci_partecipanti')
      .eq('id_progetto', progetto.id_progetto)
      .maybeSingle();
    return ((data as { soci_partecipanti: string[] | null } | null)?.soci_partecipanti) ?? [];
  };

  const leggiPartecipantiAltreUscite = async (esclusaId?: string): Promise<string[]> => {
    let q = supabase
      .from('uscite_di_progetto')
      .select('soci_partecipanti')
      .eq('progetto_padre', progetto.id_progetto);
    if (esclusaId) q = q.neq('id_uscita', esclusaId);
    const { data } = await q;
    return ((data ?? []) as { soci_partecipanti: string[] | null }[]).flatMap((u) => u.soci_partecipanti ?? []);
  };

  const dedupCaseInsensitive = (nomi: string[]): string[] => {
    const visti = new Set<string>();
    return nomi.filter((n) => {
      const k = chiave(n);
      if (visti.has(k)) return false;
      visti.add(k);
      return true;
    });
  };

  const sincronizzaPartecipanti = async (nuovi: string[], rimossi: string[], idUscita: string | null) => {
    const partProgetto = await leggiPartecipantiProgetto();
    const chiaviProgetto = new Set(partProgetto.map(chiave));

    const aggiunti = nuovi.filter((p) => p.trim() && !chiaviProgetto.has(chiave(p)));
    let partAggiornati = partProgetto;
    if (aggiunti.length > 0) {
      partAggiornati = [...partProgetto, ...aggiunti];
      const errMsg = await impostaPartecipantiProgetto(progetto.id_progetto, partAggiornati);
      if (errMsg) {
        setErroreProgetto(`Errore nell'aggiornamento dei partecipanti del progetto: ${errMsg}`);
        partAggiornati = partProgetto;
      } else {
        setAvvisoAggiunti(`Aggiunti ai partecipanti del progetto: ${aggiunti.join(', ')}`);
      }
    }

    if (rimossi.length === 0) return;
    const chiaviAggiornate = new Set(partAggiornati.map(chiave));
    const altreUscite = await leggiPartecipantiAltreUscite(idUscita ?? undefined);
    const chiaviAltre = new Set(altreUscite.map(chiave));
    const candidati = rimossi
      .filter((r) => r.trim() && chiaviAggiornate.has(chiave(r)) && !chiaviAltre.has(chiave(r)))
      .map((r) => partAggiornati.find((p) => stesso(p, r)) ?? r);
    const proposte = dedupCaseInsensitive(candidati);
    if (proposte.length > 0) setRimozioneProposta(proposte);
  };

  const colonne: CsvColumn<UscitaDiProgetto>[] = useMemo(() => [
    { header: 'Data', value: (u) => fmtData(u.data_uscita) },
    { header: 'Tipo', value: (u) => u.tipo_uscita ?? '' },
    { header: 'Luogo', value: (u) => u.topos_uscita ?? '' },
    { header: 'Descrizione', value: (u) => u.descrizione_uscita ?? '' },
    { header: 'Compilatore', value: (u) => compilatoreLabel(u.id_socio) },
    { header: 'Organizzatore', value: (u) => u.organizzatore ?? '' },
    { header: 'Partecipanti', value: (u) => (u.soci_partecipanti ?? []).join('; ') },
    { header: 'Note', value: (u) => u.note ?? '' },
    { header: 'Link ad allegati', value: (u) => u.link_allegati ?? '' },
  ], [compilatoreLabel]);

  const openNew = () => {
    setEditingId(null);
    setIsClone(false);
    setFormOriginale([]);
    setForm({
      data_uscita: oggiLocale(),
      tipo_uscita: '',
      topos_uscita: '',
      descrizione_uscita: '',
      id_socio: idSocio,
      organizzatore: progetto.organizzatore ?? '',
      soci_partecipanti: progetto.soci_partecipanti ?? [],
      note: '',
      link_allegati: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (u: UscitaDiProgetto) => {
    setEditingId(u.id_uscita);
    setIsClone(false);
    setFormOriginale(u.soci_partecipanti ?? []);
    setForm({
      data_uscita: u.data_uscita ?? oggiLocale(),
      tipo_uscita: u.tipo_uscita ?? '',
      topos_uscita: u.topos_uscita ?? '',
      descrizione_uscita: u.descrizione_uscita ?? '',
      id_socio: u.id_socio,
      organizzatore: u.organizzatore ?? '',
      soci_partecipanti: u.soci_partecipanti ?? [],
      note: u.note ?? '',
      link_allegati: u.link_allegati ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openClona = (u: UscitaDiProgetto) => {
    setEditingId(null);
    setIsClone(true);
    setFormOriginale([]);
    setForm({
      data_uscita: oggiLocale(),
      tipo_uscita: u.tipo_uscita ?? '',
      topos_uscita: u.topos_uscita ?? '',
      descrizione_uscita: u.descrizione_uscita ?? '',
      id_socio: idSocio,
      organizzatore: u.organizzatore ?? '',
      soci_partecipanti: u.soci_partecipanti ?? [],
      note: u.note ?? '',
      link_allegati: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form) return;
    setFormError(null);
    if (!form.data_uscita) { setFormError("La data dell'uscita è obbligatoria."); return; }
    if (dataFutura(form.data_uscita)) { setFormError(MSG_DATA_FUTURA); return; }
    if (!editingId && idSocio == null) { setFormError(MSG_SENZA_SOCIO); return; }

    setSaving(true);
    const payload = {
      progetto_padre: progetto.id_progetto,
      data_uscita: form.data_uscita,
      tipo_uscita: form.tipo_uscita.trim() || null,
      topos_uscita: form.topos_uscita.trim() || null,
      descrizione_uscita: form.descrizione_uscita.trim() || null,
      id_socio: form.id_socio,
      organizzatore: form.organizzatore.trim() || null,
      soci_partecipanti: form.soci_partecipanti,
      note: form.note.trim() || null,
      link_allegati: normalizzaLink(form.link_allegati),
    };

    const { error } = editingId
      ? await supabase.from('uscite_di_progetto').update(payload).eq('id_uscita', editingId)
      : await supabase.from('uscite_di_progetto').insert(payload);

    setSaving(false);
    if (error) { setFormError(error.message); return; }
    setModalOpen(false);
    if (isClone) setDetail(null);

    const rimossi = editingId
      ? formOriginale.filter((p) => p.trim() && !form.soci_partecipanti.some((n) => stesso(n, p)))
      : [];
    await sincronizzaPartecipanti(form.soci_partecipanti, rimossi, editingId);
    await load();
    onChanged();
  };

  const handleDelete = async () => {
    if (!deleteUscita) return;
    setDeleting(true);
    const { error } = await supabase.from('uscite_di_progetto').delete().eq('id_uscita', deleteUscita.id_uscita);
    setDeleting(false);
    if (error) return;
    const partecipantiUscita = deleteUscita.soci_partecipanti ?? [];
    setDeleteUscita(null);
    setDetail(null);
    await sincronizzaPartecipanti([], partecipantiUscita, null);
    await load();
    onChanged();
  };

  const confermaRimozione = async () => {
    if (!rimozioneProposta) return;
    setApplicandoRimozione(true);
    const partProgetto = await leggiPartecipantiProgetto();
    const rimasti = partProgetto.filter((p) => !rimozioneProposta.some((r) => stesso(r, p)));
    const errMsg = await impostaPartecipantiProgetto(progetto.id_progetto, rimasti);
    setApplicandoRimozione(false);
    if (errMsg) {
      setErroreProgetto(`Errore nell'aggiornamento dei partecipanti del progetto: ${errMsg}`);
    }
    setRimozioneProposta(null);
    onChanged();
  };

  /* ── Finestre condivise, sempre montate: si aprono sopra lista o dettaglio ── */
  const moduloUscita = modalOpen && form && (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">
            {editingId ? 'Modifica uscita' : isClone ? 'Clona uscita' : 'Registra uscita'}
          </h2>
          <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Progetto</label>
            <div className="w-full px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-sm text-slate-600">
              {progetto.label_progetto ?? progetto.descrizione_progetto ?? progetto.id_progetto}
            </div>
          </div>

          <div>
            <label className={labelClass}>Data dell'uscita <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={form.data_uscita}
              max={oggiLocale()}
              onChange={(e) => setForm(f => f ? { ...f, data_uscita: e.target.value } : f)}
              className={inputClass}
            />
            <AvvisoData data={form.data_uscita} />
          </div>

          <div>
            <label className={labelClass}>Tipo di uscita</label>
            <input
              type="text"
              list="tipi-uscita"
              value={form.tipo_uscita}
              onChange={(e) => setForm(f => f ? { ...f, tipo_uscita: e.target.value } : f)}
              placeholder="Seleziona o digita…"
              className={inputClass}
            />
            <datalist id="tipi-uscita">
              {TIPI_USCITA.map((t) => <option key={t} value={t} />)}
            </datalist>
          </div>

          <div>
            <label className={labelClass}>Luogo</label>
            <input
              type="text"
              value={form.topos_uscita}
              onChange={(e) => setForm(f => f ? { ...f, topos_uscita: e.target.value } : f)}
              className={inputClass}
            />
            <p className="text-xs text-slate-500 mt-1">
              Nome della grotta, palestra o zona; dopo un trattino il Comune o la montagna
            </p>
          </div>

          <div>
            <label className={labelClass}>Descrizione</label>
            <textarea
              value={form.descrizione_uscita}
              onChange={(e) => setForm(f => f ? { ...f, descrizione_uscita: e.target.value } : f)}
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
              onChange={(v) => setForm(f => f ? { ...f, organizzatore: v } : f)}
            />
          </div>

          <div>
            <label className={labelClass}>Partecipanti</label>
            <PartecipantiSelect
              value={form.soci_partecipanti}
              onChange={(v) => setForm(f => f ? { ...f, soci_partecipanti: v } : f)}
            />
          </div>

          <div>
            <label className={labelClass}>Link ad allegati</label>
            <input
              type="text"
              inputMode="url"
              value={form.link_allegati}
              onChange={(e) => setForm(f => f ? { ...f, link_allegati: e.target.value } : f)}
              placeholder="https://…"
              className={inputClass}
            />
            <p className="text-xs text-slate-500 mt-1">Facoltativo. Inserisci il link a una cartella esterna (es. Google Drive) dove hai caricato gli allegati da collegare a questa voce: foto, rilievi, documenti, ecc. Qui va solo il link: i file restano nella cartella esterna.</p>
          </div>

          <div>
            <label className={labelClass}>Note</label>
            <textarea
              value={form.note}
              onChange={(e) => setForm(f => f ? { ...f, note: e.target.value } : f)}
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
            {editingId ? 'Salva modifiche' : 'Registra uscita'}
          </button>
        </div>
      </div>
    </div>
  );

  const finestraRimozione = rimozioneProposta && (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-giallo-sfondo flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-blu-logo" />
          </div>
          <p className="text-sm text-slate-700">
            Questi soci non partecipano più a nessuna uscita del progetto:{' '}
            <strong>{rimozioneProposta.join(', ')}</strong>. Vuoi toglierli anche dai partecipanti del progetto?
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={() => setRimozioneProposta(null)}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            No, lascia nel progetto
          </button>
          <button
            onClick={confermaRimozione}
            disabled={applicandoRimozione}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blu-logo text-white text-sm font-semibold hover:brightness-125 disabled:opacity-60 transition"
          >
            {applicandoRimozione && <Loader2 className="w-4 h-4 animate-spin" />}
            Sì, togli dal progetto
          </button>
        </div>
      </div>
    </div>
  );

  const finestraEliminazione = deleteUscita && (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <p className="font-semibold text-slate-800">Elimina uscita</p>
            <p className="text-sm text-slate-500 mt-0.5">
              Vuoi eliminare l'uscita del <strong>{fmtData(deleteUscita.data_uscita)}</strong>? Questa azione è irreversibile.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={() => setDeleteUscita(null)}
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
  );

  /* ── Dettaglio uscita ── */
  if (detail) {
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
              title={precedente ? fmtData(precedente.data_uscita) : undefined}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />Precedente{precedente && <span className="hidden sm:inline text-slate-500">· {fmtData(precedente.data_uscita)}</span>}
            </button>
            <button
              onClick={() => successiva && setDetail(successiva)}
              disabled={!successiva}
              title={successiva ? fmtData(successiva.data_uscita) : undefined}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
            >
              Successiva{successiva && <span className="hidden sm:inline text-slate-500">· {fmtData(successiva.data_uscita)}</span>}<ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-blu-logo">Uscita del {fmtData(detail.data_uscita)}</h2>
              <p className="text-sm text-slate-500 mt-0.5">{detail.tipo_uscita ?? '—'}</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => openClona(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-blu-logo/20 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                Clona
              </button>
              {modificabile(detail) && <button
                onClick={() => openEdit(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
              >
                <Pencil className="w-4 h-4" />
                Modifica
              </button>}
              {modificabile(detail) && <button
                onClick={() => setDeleteUscita(detail)}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold shadow-sm hover:bg-red-50 transition whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                Elimina
              </button>}
            </div>
          </div>

          {!modificabile(detail) && (
            <p className="text-xs text-slate-500 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
              Puoi modificare solo le relazioni che hai inserito tu. Rivolgiti a {compilatoreLabel(detail.id_socio)} o a un amministratore.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div><span className="text-slate-400">Progetto:</span> <span className="text-slate-700">{progetto.label_progetto ?? progetto.descrizione_progetto ?? progetto.id_progetto}</span></div>
            <div><span className="text-slate-400">Data:</span> <span className="text-slate-700">{fmtData(detail.data_uscita)}</span></div>
            <div><span className="text-slate-400">Tipo:</span> <span className="text-slate-700">{detail.tipo_uscita ?? '—'}</span></div>
            <div><span className="text-slate-400">Luogo:</span> <span className="text-slate-700">{detail.topos_uscita ?? '—'}</span></div>
            <div><span className="text-slate-400">Compilatore:</span> <span className="text-slate-700">{compilatoreLabel(detail.id_socio)}</span></div>
            <div><span className="text-slate-400">Organizzatore:</span> <span className="text-slate-700">{detail.organizzatore ?? '—'}</span></div>
            <div><span className="text-slate-400">Data compilazione:</span> <span className="text-slate-700">{fmtData(detail.data_compilazione)}</span></div>
          </div>

          <div>
            <p className="text-slate-400 text-sm">Descrizione:</p>
            <p className="text-slate-700 text-sm mt-1 whitespace-pre-line">{detail.descrizione_uscita ?? '—'}</p>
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

        <CommentiRelazione idUscita={detail.id_uscita} idSocioCompilatore={detail.id_socio} evidenzia={commentoEvidenziato} />

        {moduloUscita}
        {finestraRimozione}
        {finestraEliminazione}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {avvisoAggiunti && (
        <div className="flex items-start justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          <span>{avvisoAggiunti}</span>
          <button onClick={() => setAvvisoAggiunti(null)} className="text-emerald-600 hover:text-emerald-800 transition">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {erroreProgetto && (
        <div className="flex items-start justify-between gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{erroreProgetto}</span>
          </div>
          <button onClick={() => setErroreProgetto(null)} className="text-red-500 hover:text-red-700 transition">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Intestazione + azioni */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">
          {loading ? 'Uscite…' : `${uscite.length} uscit${uscite.length === 1 ? 'a' : 'e'}`}
        </h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={sorted} colonne={colonne} nomePagina="uscite_progetto" disabled={loading || sorted.length === 0} />
        </div>
      </div>

      {loading && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-20 text-slate-400">
          <Loader2 className="w-8 h-8 mb-3 animate-spin" />
          <p className="text-sm">Caricamento uscite…</p>
        </div>
      )}

      {!loading && sorted.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center justify-center py-20 text-slate-400">
          <Mountain className="w-12 h-12 mb-3" />
          <p className="text-sm">Nessuna uscita registrata per questo progetto.</p>
        </div>
      )}

      {!loading && sorted.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3 whitespace-nowrap">Data</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Luogo</th>
                  <th className="px-4 py-3">Descrizione</th>
                  <th className="px-4 py-3">Organizzatore</th>
                  <th className="px-4 py-3">Partecipanti</th>
                  <th className="px-4 py-3 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((u) => (
                  <tr
                    key={u.id_uscita}
                    onClick={() => setDetail(u)}
                    className="hover:bg-giallo-sfondo/40 transition cursor-pointer"
                  >
                    <td className="px-4 py-3 text-slate-800 font-medium whitespace-nowrap">{fmtData(u.data_uscita)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{u.tipo_uscita ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{u.topos_uscita ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600" title={u.descrizione_uscita ?? undefined}>{tronca(u.descrizione_uscita)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{u.organizzatore ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600" title={(u.soci_partecipanti ?? []).join(', ')}>{abbrevia(u.soci_partecipanti)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={(e) => { e.stopPropagation(); setDetail(u); }}
                          title="Apri dettaglio"
                          className="p-2 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); openClona(u); }}
                          title="Clona"
                          className="p-2 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-slate-100 transition"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        {modificabile(u) && <button
                          onClick={(e) => { e.stopPropagation(); openEdit(u); }}
                          title="Modifica"
                          className="p-2 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-slate-100 transition"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>}
                        {modificabile(u) && <button
                          onClick={(e) => { e.stopPropagation(); setDeleteUscita(u); }}
                          title="Elimina"
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {moduloUscita}
      {finestraRimozione}
      {finestraEliminazione}
    </div>
  );
}
