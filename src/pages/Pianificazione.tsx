import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  CalendarRange,
  FileDown,
  MapPin,
  Users,
  Package,
  FolderKanban,
  Ban,
  RotateCcw,
  ExternalLink,
  ClipboardCheck,
  Paperclip,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import PageLoader from '@/components/PageLoader';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import CompilatoreFisso from '@/components/CompilatoreFisso';
import PersonaSelect from '@/components/PersonaSelect';
import PartecipantiSelect from '@/components/PartecipantiSelect';
import type { CsvColumn } from '@/lib/csv';
import { confrontaTesto } from '@/lib/ordinamento';
import { normalizzaLink } from '@/lib/link';
import { impostaPartecipantiProgetto } from '@/lib/progetti';
import { oggiLocale, dataFutura, MSG_DATA_FUTURA, MSG_SENZA_SOCIO } from '@/lib/date';
import { useTipiAttivita, useTipiProgetto, tipiPerFiltro } from '@/lib/tipi';
import AvvisoData from '@/components/AvvisoData';
import type { DettaglioRichiesto } from '@/App';
import {
  STATO_LABEL,
  PRIORITA_LABEL,
  fmtPeriodo,
  fmtDataSemplice,
  creaPdfProgramma,
  creaPdfScheda,
  type StatoPianificazione,
  type VocePdf,
  type RigaMatPdf,
} from '@/lib/esportaPianificazione';

/* ───────────────────────── Tipi ───────────────────────── */

interface Voce extends VocePdf {
  id_pianificazione: string;
  data_compilazione: string | null;
  id_socio: number | null;
  label_socio: string | null;
  id_progetto: string | null;
  n_articoli: number;
  creata_il: string;
  modificata_il: string;
}

interface RigaMat extends RigaMatPdf {
  id_riga: string;
  id_pianificazione: string;
  disponibilita: number | null;
}

interface Articolo {
  codice_articolo: string;
  label_articolo: string | null;
  disponibilita: number;
  rottamato: boolean;
}

interface ProgettoOpt {
  id_progetto: string;
  label_progetto: string | null;
  descrizione_progetto: string | null;
  chiuso: boolean;
  data_inizio_progetto: string | null;
}

interface RigaForm {
  codice_articolo: string;
  quantita: number;
}

/* ───────────────────────── Costanti ───────────────────────── */


const TIPI_COORDINATE = [
  'Gradi decimali (WGS84)',
  'UTM WGS84 fuso 32T',
  'UTM WGS84 fuso 33T',
  'Gradi e minuti (WGS84)',
  'Gauss-Boaga fuso Ovest',
  'Altro',
];

const STATI: StatoPianificazione[] = ['da_pianificare', 'programmata', 'annullata'];

const BADGE_STATO: Record<StatoPianificazione, string> = {
  da_pianificare: 'bg-amber-100 text-amber-800',
  programmata: 'bg-blue-100 text-blue-800',
  annullata: 'bg-slate-200 text-slate-600',
};

const BADGE_PRIORITA: Record<string, string> = {
  alta: 'bg-red-100 text-red-700',
  media: 'bg-orange-100 text-orange-700',
  bassa: 'bg-slate-100 text-slate-600',
};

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
const selectClass =
  'px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer';
const btnSecondario =
  'flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo disabled:opacity-60 disabled:cursor-not-allowed transition whitespace-nowrap';
const btnPrimario =
  'flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition whitespace-nowrap';

/* ───────────────────────── Mappa ───────────────────────── */

const numeri = (s: string) => (s.match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((x) => parseFloat(x.replace(',', '.')));

/* UTM (WGS84, emisfero nord) → gradi decimali */
function utmInGradi(E: number, N: number, zona: number): [number, number] {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const x = E - 500000;
  const M = N / k0;
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const s = Math.sin(phi1);
  const c = Math.cos(phi1);
  const t = Math.tan(phi1);
  const N1 = a / Math.sqrt(1 - e2 * s * s);
  const T1 = t * t;
  const C1 = ep2 * c * c;
  const R1 = (a * (1 - e2)) / Math.pow(1 - e2 * s * s, 1.5);
  const D = x / (N1 * k0);
  const lat =
    phi1 -
    ((N1 * t) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720);
  const lon0 = (((zona - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const lon =
    lon0 +
    (D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120) /
      c;
  return [(lat * 180) / Math.PI, (lon * 180) / Math.PI];
}

/* Link "Apri in mappa": solo per gradi decimali e UTM; per gli altri formati nessun link */
function linkMappa(tipo: string | null, coord: string | null): string | null {
  if (!coord || !tipo) return null;
  const n = numeri(coord);
  if (n.length < 2) return null;
  let lat: number;
  let lon: number;
  if (tipo.startsWith('Gradi decimali')) {
    [lat, lon] = n;
  } else if (tipo.startsWith('UTM')) {
    const zona = parseInt(/fuso\s+(\d+)/i.exec(tipo)?.[1] ?? '', 10);
    if (!zona) return null;
    [lat, lon] = utmInGradi(n[0], n[1], zona);
  } else {
    return null;
  }
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
}

/* ───────────────────────── Form ───────────────────────── */

interface FormState {
  data_inizio: string;
  data_fine: string;
  tipo: string;
  topos: string;
  descrizione: string;
  organizzatore: string;
  soci_partecipanti: string[];
  note: string;
  stato: StatoPianificazione;
  priorita: string;
  numero_catasto: string;
  tipo_coordinate: string;
  coordinate: string;
  perche_interessante: string;
  segnalata_da: string;
  link_allegati: string;
  id_progetto: string;
  materiale_extra: string;
  id_socio: number | null;
}

const emptyForm = (idSocio: number | null): FormState => ({
  data_inizio: '',
  data_fine: '',
  tipo: '',
  topos: '',
  descrizione: '',
  organizzatore: '',
  soci_partecipanti: [],
  note: '',
  stato: 'da_pianificare',
  priorita: '',
  numero_catasto: '',
  tipo_coordinate: TIPI_COORDINATE[0],
  coordinate: '',
  perche_interessante: '',
  segnalata_da: '',
  link_allegati: '',
  id_progetto: '',
  materiale_extra: '',
  id_socio: idSocio,
});

const daVoce = (v: Voce): FormState => ({
  data_inizio: v.data_inizio ?? '',
  data_fine: v.data_fine ?? '',
  tipo: v.tipo ?? '',
  topos: v.topos ?? '',
  descrizione: v.descrizione ?? '',
  organizzatore: v.organizzatore ?? '',
  soci_partecipanti: v.soci_partecipanti ?? [],
  note: v.note ?? '',
  stato: v.stato,
  priorita: v.priorita ?? '',
  numero_catasto: v.numero_catasto ?? '',
  tipo_coordinate: v.tipo_coordinate ?? TIPI_COORDINATE[0],
  coordinate: v.coordinate ?? '',
  perche_interessante: v.perche_interessante ?? '',
  segnalata_da: v.segnalata_da ?? '',
  link_allegati: v.link_allegati ?? '',
  id_progetto: v.id_progetto ?? '',
  materiale_extra: v.materiale_extra ?? '',
  id_socio: v.id_socio,
});

const nn = (s: string) => (s.trim() === '' ? null : s.trim());

/* ───────────────────────── Pagina ───────────────────────── */

interface PianificazioneProps {
  onApri: (pagina: 'attivita' | 'progetti', d: DettaglioRichiesto) => void;
  /* Azione rapida dal menu: { tipo: 'nuova-pianificazione' } apre il modulo di nuova voce */
  azione?: { tipo: string } | null;
  onConsumaAzione?: () => void;
}

export default function Pianificazione({ onApri, azione, onConsumaAzione }: PianificazioneProps) {
  const { idSocio } = useRole();
  const tipiAtt = useTipiAttivita();
  const tipiProg = useTipiProgetto();
  const TIPI = useMemo(() => tipiPerFiltro(tipiAtt, tipiProg), [tipiAtt, tipiProg]);

  const [voci, setVoci] = useState<Voce[]>([]);
  const [articoli, setArticoli] = useState<Articolo[]>([]);
  const [progetti, setProgetti] = useState<ProgettoOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filtroStato, setFiltroStato] = useState<string>('da_fare');
  const [filtroTipo, setFiltroTipo] = useState('tutti');
  const [filtroPriorita, setFiltroPriorita] = useState('tutte');

  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = useMemo(() => voci.find((v) => v.id_pianificazione === detailId) ?? null, [voci, detailId]);
  const [righeDetail, setRigheDetail] = useState<RigaMat[]>([]);
  const [azioneInCorso, setAzioneInCorso] = useState(false);
  const [erroreAzione, setErroreAzione] = useState<string | null>(null);

  /* modulo */
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm(null));
  const [righeForm, setRigheForm] = useState<RigaForm[]>([]);
  const [inLocoForm, setInLocoForm] = useState<Map<string, number>>(new Map());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cercaArt, setCercaArt] = useState('');
  const [artScelto, setArtScelto] = useState('');
  const [qtaNuova, setQtaNuova] = useState(1);

  /* eliminazione, registrazione, PDF */
  const [daEliminare, setDaEliminare] = useState<Voce | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [registraOpen, setRegistraOpen] = useState(false);
  const [regDest, setRegDest] = useState<'attivita' | 'uscita' | 'trasforma'>('attivita');
  const [reg, setReg] = useState({
    data: '',
    tipo: '',
    topos: '',
    descrizione: '',
    organizzatore: '',
    soci_partecipanti: [] as string[],
    note: '',
    link_allegati: '',
  });
  const [trasf, setTrasf] = useState({
    modo: 'nuovo' as 'nuovo' | 'esistente',
    titolo: '',
    tipo: '',
    progetto: '',
    filtro: 'aperti' as 'aperti' | 'chiusi' | 'tutti',
  });
  const [regError, setRegError] = useState<string | null>(null);
  const [regWorking, setRegWorking] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfDa, setPdfDa] = useState(oggiLocale());
  const [pdfA, setPdfA] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [pdfChiuse, setPdfChiuse] = useState(false);
  const [pdfSenzaData, setPdfSenzaData] = useState(true);
  const [pdfInCorso, setPdfInCorso] = useState(false);

  /* ── Caricamento ── */
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [v, a, p] = await Promise.all([
      supabase.from('pianificazione_v').select('*'),
      supabase.from('materiale_v').select('codice_articolo, label_articolo, disponibilita, rottamato'),
      supabase
        .from('progetti_v')
        .select('id_progetto, label_progetto, descrizione_progetto, chiuso, data_inizio_progetto')
        .order('data_inizio_progetto', { ascending: false }),
    ]);
    if (v.error) setError(v.error.message);
    setVoci((v.data ?? []) as Voce[]);
    setArticoli((a.data ?? []) as Articolo[]);
    setProgetti((p.data ?? []) as ProgettoOpt[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const articoliMappa = useMemo(() => new Map(articoli.map((a) => [a.codice_articolo, a])), [articoli]);
  const etichettaArt = useCallback(
    (cod: string) => articoliMappa.get(cod)?.label_articolo?.trim() || cod,
    [articoliMappa]
  );

  const caricaRighe = useCallback(async (id: string) => {
    const { data } = await supabase.from('pianificazione_materiale_v').select('*').eq('id_pianificazione', id);
    const righe = ((data ?? []) as RigaMat[]).sort((a, b) =>
      confrontaTesto(a.label_articolo ?? a.codice_articolo, b.label_articolo ?? b.codice_articolo)
    );
    setRigheDetail(righe);
  }, []);

  const apriDettaglio = (v: Voce) => {
    setErroreAzione(null);
    setDetailId(v.id_pianificazione);
  };

  useEffect(() => {
    if (detailId) caricaRighe(detailId);
    else setRigheDetail([]);
  }, [detailId, caricaRighe]);

  const ricaricaDettaglio = async (id: string) => {
    await load();
    await caricaRighe(id);
  };

  /* ── Elenco filtrato e ordinato (prossime in alto) ── */
  const ordinate = useMemo(() => {
    const gruppo = (v: Voce) => {
      if (!v.data_inizio) return 1;
      const fine = v.data_fine ?? v.data_inizio;
      return fine >= oggiLocale() ? 0 : 2;
    };
    const rank: Record<string, number> = { alta: 0, media: 1, bassa: 2 };
    const q = query.trim().toLowerCase();
    return voci
      .filter((v) => {
        if (filtroStato === 'da_fare') {
          if (v.stato !== 'programmata' && v.stato !== 'da_pianificare') return false;
        } else if (filtroStato === 'da_registrare') {
          if (v.stato !== 'programmata' || !v.data_inizio || (v.data_fine ?? v.data_inizio) >= oggiLocale()) return false;
        } else if (filtroStato !== 'tutti' && v.stato !== filtroStato) return false;
        if (filtroTipo !== 'tutti' && v.tipo !== filtroTipo) return false;
        if (filtroPriorita !== 'tutte' && v.priorita !== filtroPriorita) return false;
        if (q) {
          const testo = [
            v.tipo, v.topos, v.descrizione, v.organizzatore, v.note, v.perche_interessante,
            v.numero_catasto, v.label_progetto, v.segnalata_da, v.materiale_extra,
            (v.soci_partecipanti ?? []).join(' '),
          ].join(' ').toLowerCase();
          if (!testo.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ga = gruppo(a);
        const gb = gruppo(b);
        if (ga !== gb) return ga - gb;
        if (ga === 0) return (a.data_inizio ?? '').localeCompare(b.data_inizio ?? '');
        if (ga === 2) return (b.data_inizio ?? '').localeCompare(a.data_inizio ?? '');
        return (rank[a.priorita ?? ''] ?? 3) - (rank[b.priorita ?? ''] ?? 3) || confrontaTesto(a.topos, b.topos);
      });
  }, [voci, query, filtroStato, filtroTipo, filtroPriorita]);

  const colonneCsv: CsvColumn<Voce>[] = useMemo(() => [
    { header: 'Data inizio', value: (v) => fmtDataSemplice(v.data_inizio) },
    { header: 'Data fine', value: (v) => fmtDataSemplice(v.data_fine) },
    { header: 'Stato', value: (v) => STATO_LABEL[v.stato] },
    { header: 'Tipo', value: (v) => v.tipo ?? '' },
    { header: 'Luogo', value: (v) => v.topos ?? '' },
    { header: 'Descrizione', value: (v) => v.descrizione ?? '' },
    { header: 'Organizzatore', value: (v) => v.organizzatore ?? '' },
    { header: 'Partecipanti previsti', value: (v) => (v.soci_partecipanti ?? []).join('; ') },
    { header: 'Priorità', value: (v) => (v.priorita ? PRIORITA_LABEL[v.priorita] : '') },
    { header: 'Progetto', value: (v) => v.label_progetto ?? '' },
    { header: 'N. catasto', value: (v) => v.numero_catasto ?? '' },
    { header: 'Coordinate', value: (v) => (v.coordinate ? `${v.coordinate} (${v.tipo_coordinate ?? ''})` : '') },
    { header: 'Perché è interessante', value: (v) => v.perche_interessante ?? '' },
    { header: 'Note', value: (v) => v.note ?? '' },
    { header: 'Materiale non a magazzino', value: (v) => v.materiale_extra ?? '' },
    { header: 'Segnalata da', value: (v) => v.segnalata_da ?? '' },
    { header: 'Inserita il', value: (v) => fmtDataSemplice(v.data_compilazione) },
  ], []);

  /* ── Modulo ── */
  const caricaInLoco = useCallback(async (idProgetto: string) => {
    if (!idProgetto) { setInLocoForm(new Map()); return; }
    const { data } = await supabase
      .from('materiale_in_loco_progetto_v')
      .select('codice_articolo, in_loco')
      .eq('id_progetto', idProgetto);
    setInLocoForm(new Map(((data ?? []) as { codice_articolo: string; in_loco: number }[]).map((r) => [r.codice_articolo, r.in_loco])));
  }, []);

  const resetAggiunta = () => { setCercaArt(''); setArtScelto(''); setQtaNuova(1); };

  const apriNuova = () => {
    setEditingId(null);
    setForm(emptyForm(idSocio));
    setRigheForm([]);
    setInLocoForm(new Map());
    resetAggiunta();
    setFormError(null);
    setFormOpen(true);
  };

  /* Azione rapida dal menu: apre "Nuova voce" */
  useEffect(() => {
    if (azione?.tipo !== 'nuova-pianificazione') return;
    apriNuova();
    onConsumaAzione?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azione]);

  const apriModifica = async (v: Voce) => {
    setEditingId(v.id_pianificazione);
    setForm(daVoce(v));
    resetAggiunta();
    setFormError(null);
    const { data } = await supabase
      .from('pianificazione_materiale')
      .select('codice_articolo, quantita')
      .eq('id_pianificazione', v.id_pianificazione);
    setRigheForm((data ?? []) as RigaForm[]);
    await caricaInLoco(v.id_progetto ?? '');
    setFormOpen(true);
  };

  const articoliSceglibili = useMemo(() => {
    const q = cercaArt.trim().toLowerCase();
    const usati = new Set(righeForm.map((r) => r.codice_articolo));
    return articoli
      .filter((a) => !a.rottamato && !usati.has(a.codice_articolo))
      .filter((a) => !q || `${a.label_articolo ?? ''} ${a.codice_articolo}`.toLowerCase().includes(q))
      .sort((a, b) => confrontaTesto(a.label_articolo ?? a.codice_articolo, b.label_articolo ?? b.codice_articolo));
  }, [articoli, cercaArt, righeForm]);

  const aggiungiRiga = () => {
    if (!artScelto || qtaNuova < 1) return;
    setRigheForm((r) => [...r, { codice_articolo: artScelto, quantita: Math.floor(qtaNuova) }]);
    resetAggiunta();
  };

  const salva = async () => {
    setFormError(null);
    if (!form.topos.trim() && !form.descrizione.trim()) { setFormError('Indica almeno il luogo o la descrizione.'); return; }
    if (form.data_fine && !form.data_inizio) { setFormError('Per indicare la data di fine serve anche la data di inizio.'); return; }
    if (form.data_fine && form.data_inizio && form.data_fine < form.data_inizio) {
      setFormError('La data di fine non può essere precedente a quella di inizio.');
      return;
    }
    setSaving(true);
    const payload = {
      data_inizio: nn(form.data_inizio),
      data_fine: form.data_inizio ? nn(form.data_fine) : null,
      tipo: nn(form.tipo),
      topos: nn(form.topos),
      descrizione: nn(form.descrizione),
      organizzatore: nn(form.organizzatore),
      soci_partecipanti: form.soci_partecipanti,
      note: nn(form.note),
      stato: form.stato,
      priorita: nn(form.priorita),
      numero_catasto: nn(form.numero_catasto),
      tipo_coordinate: form.coordinate.trim() ? nn(form.tipo_coordinate) : null,
      coordinate: nn(form.coordinate),
      perche_interessante: nn(form.perche_interessante),
      segnalata_da: nn(form.segnalata_da),
      link_allegati: normalizzaLink(form.link_allegati),
      id_progetto: nn(form.id_progetto),
      materiale_extra: nn(form.materiale_extra),
    };

    let id = editingId;
    if (id) {
      const { error: err } = await supabase.from('pianificazione').update(payload).eq('id_pianificazione', id);
      if (err) { setSaving(false); setFormError(err.message); return; }
    } else {
      id = crypto.randomUUID();
      const { error: err } = await supabase
        .from('pianificazione')
        .insert({ ...payload, id_pianificazione: id, id_socio: form.id_socio });
      if (err) { setSaving(false); setFormError(err.message); return; }
    }

    // righe di materiale: si riscrivono tutte
    const { error: errDel } = await supabase.from('pianificazione_materiale').delete().eq('id_pianificazione', id);
    if (errDel) { setSaving(false); setFormError(errDel.message); return; }
    if (righeForm.length > 0) {
      const { error: errIns } = await supabase.from('pianificazione_materiale').insert(
        righeForm.map((r) => ({ id_pianificazione: id, codice_articolo: r.codice_articolo, quantita: r.quantita }))
      );
      if (errIns) { setSaving(false); setFormError(errIns.message); return; }
    }

    setSaving(false);
    setFormOpen(false);
    if (detail && detail.id_pianificazione === id) await ricaricaDettaglio(id);
    else await load();
  };

  /* ── Azioni sul dettaglio ── */
  const cambiaStato = async (v: Voce, stato: StatoPianificazione) => {
    setErroreAzione(null);
    setAzioneInCorso(true);
    const { error: err } = await supabase.from('pianificazione').update({ stato }).eq('id_pianificazione', v.id_pianificazione);
    setAzioneInCorso(false);
    if (err) { setErroreAzione(err.message); return; }
    await ricaricaDettaglio(v.id_pianificazione);
  };

  const elimina = async () => {
    if (!daEliminare) return;
    setEliminando(true);
    const { error: err } = await supabase.from('pianificazione').delete().eq('id_pianificazione', daEliminare.id_pianificazione);
    setEliminando(false);
    if (err) { setErroreAzione(err.message); setDaEliminare(null); return; }
    setDaEliminare(null);
    setDetailId(null);
    await load();
  };

  const esportaScheda = async (v: Voce) => {
    setErroreAzione(null);
    setAzioneInCorso(true);
    try {
      await creaPdfScheda(v, righeDetail);
    } catch (e) {
      setErroreAzione(e instanceof Error ? e.message : 'Errore nella creazione del PDF.');
    } finally {
      setAzioneInCorso(false);
    }
  };

  /* ── Registra come attività / uscita di progetto ── */
  const apriRegistra = (v: Voce) => {
    setReg({
      data: v.data_inizio && v.data_inizio <= oggiLocale() ? v.data_inizio : oggiLocale(),
      tipo: v.tipo ?? '',
      topos: v.topos ?? '',
      descrizione: v.descrizione ?? '',
      organizzatore: v.organizzatore ?? '',
      soci_partecipanti: v.soci_partecipanti ?? [],
      note: v.note ?? '',
      link_allegati: v.link_allegati ?? '',
    });
    setRegDest(v.id_progetto ? 'uscita' : 'attivita');
    setTrasf({ modo: 'nuovo', titolo: v.topos ?? v.tipo ?? '', tipo: v.tipo ?? '', progetto: '', filtro: 'aperti' });
    setRegError(null);
    setRegistraOpen(true);
  };

  const confermaRegistra = async () => {
    if (!detail) return;
    if (!reg.data) { setRegError('La data è obbligatoria.'); return; }
    if (dataFutura(reg.data)) { setRegError(MSG_DATA_FUTURA); return; }
    if (idSocio == null) { setRegError(MSG_SENZA_SOCIO); return; }
    if (regDest === 'trasforma') {
      if (trasf.modo === 'nuovo' && !trasf.titolo.trim()) { setRegError('Il titolo del nuovo progetto è obbligatorio.'); return; }
      if (trasf.modo === 'esistente' && !trasf.progetto) { setRegError('Scegli il progetto.'); return; }
    }
    setRegError(null);
    setRegWorking(true);
    const campi = {
      organizzatore: nn(reg.organizzatore),
      soci_partecipanti: reg.soci_partecipanti,
      note: nn(reg.note),
      link_allegati: normalizzaLink(reg.link_allegati),
    };
    const comeUscita = regDest === 'uscita' && !!detail.id_progetto;
    let idCreato: string;
    let progettoFinale: string | null = null;

    if (comeUscita) {
      idCreato = crypto.randomUUID();
      const { error: err } = await supabase.from('uscite_di_progetto').insert({
        id_uscita: idCreato,
        progetto_padre: detail.id_progetto,
        data_uscita: reg.data,
        tipo_uscita: nn(reg.tipo),
        topos_uscita: nn(reg.topos),
        descrizione_uscita: nn(reg.descrizione),
        id_socio: idSocio,
        ...campi,
      });
      if (err) { setRegWorking(false); setRegError(err.message); return; }

      // i partecipanti dell'uscita entrano tra quelli del progetto
      const { data: pr } = await supabase
        .from('progetti').select('soci_partecipanti').eq('id_progetto', detail.id_progetto!).maybeSingle();
      const attuali = ((pr as { soci_partecipanti: string[] | null } | null)?.soci_partecipanti ?? []) as string[];
      const nuovi = reg.soci_partecipanti.filter(
        (p) => !attuali.some((q) => q.trim().toLowerCase() === p.trim().toLowerCase())
      );
      if (nuovi.length > 0) {
        await impostaPartecipantiProgetto(detail.id_progetto!, [...attuali, ...nuovi]);
      }
    } else {
      idCreato = crypto.randomUUID();
      const { error: err } = await supabase.from('attivita').insert({
        id_attivita: idCreato,
        data_attivita: reg.data,
        tipo_attivita: nn(reg.tipo),
        topos_attivita: nn(reg.topos),
        descrizione_attivita: nn(reg.descrizione),
        id_socio: idSocio,
        ...campi,
      });
      if (err) { setRegWorking(false); setRegError(err.message); return; }

      if (regDest === 'trasforma') {
        const { data: idProg, error: errT } = await supabase.rpc('trasforma_attivita', {
          p_id_attivita: idCreato,
          p_progetto: trasf.modo === 'esistente' ? trasf.progetto : null,
          p_titolo: trasf.modo === 'nuovo' ? trasf.titolo.trim() : null,
          p_tipo: trasf.modo === 'nuovo' ? (trasf.tipo.trim() || null) : null,
        });
        if (errT) {
          // trasformazione fallita: l'attività appena creata si toglie e la voce resta pianificata
          await supabase.from('attivita').delete().eq('id_attivita', idCreato);
          setRegWorking(false);
          setRegError(errT.message);
          return;
        }
        progettoFinale = String(idProg);
      }
    }

    // la voce pianificata è diventata un'attività/uscita: si toglie dalla pianificazione
    const { error: errDel } = await supabase
      .from('pianificazione')
      .delete()
      .eq('id_pianificazione', detail.id_pianificazione);
    setRegWorking(false);
    if (errDel) {
      window.alert(`Registrata correttamente, ma non sono riuscito a togliere la voce dalla pianificazione (${errDel.message}). Eliminala a mano dall'elenco.`);
    }

    setRegistraOpen(false);
    setDetailId(null);
    await load();
    // si apre la scheda creata: da lì si gestisce il materiale rimasto in giro
    if (progettoFinale) onApri('progetti', { tipo: 'progetto', id: progettoFinale, tab: 'uscite' });
    else if (comeUscita) onApri('progetti', { tipo: 'progetto', id: detail.id_progetto!, tab: 'materiale' });
    else onApri('attivita', { tipo: 'attivita', id: idCreato });
  };

  /* ── PDF programma ── */
  const vociPdf = useMemo(() => {
    return voci
      .filter((v) => {
        if (!pdfChiuse && v.stato === 'annullata') return false;
        if (!v.data_inizio) return pdfSenzaData && v.stato !== 'annullata';
        const fine = v.data_fine ?? v.data_inizio;
        return fine >= pdfDa && v.data_inizio <= pdfA;
      })
      .sort((a, b) => (a.data_inizio ?? '9999').localeCompare(b.data_inizio ?? '9999') || confrontaTesto(a.topos, b.topos));
  }, [voci, pdfDa, pdfA, pdfChiuse, pdfSenzaData]);

  const creaProgramma = async () => {
    setPdfInCorso(true);
    try {
      await creaPdfProgramma(vociPdf, `Dal ${fmtDataSemplice(pdfDa)} al ${fmtDataSemplice(pdfA)}`);
      setPdfOpen(false);
    } finally {
      setPdfInCorso(false);
    }
  };

  /* ───────────────────────── Render ───────────────────────── */

  const badgeStato = (v: Voce) => (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${BADGE_STATO[v.stato]}`}>
      {STATO_LABEL[v.stato]}
    </span>
  );

  const scaduta = (v: Voce) => v.stato === 'programmata' && !!v.data_inizio && (v.data_fine ?? v.data_inizio) < oggiLocale();

  const linkMappaDetail = detail ? linkMappa(detail.tipo_coordinate, detail.coordinate) : null;

  const moduloForm = formOpen && (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">{editingId ? 'Modifica voce' : 'Nuova voce di pianificazione'}</h2>
          <button onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Data di inizio</label>
              <input type="date" value={form.data_inizio} onChange={(e) => setForm((f) => ({ ...f, data_inizio: e.target.value }))} className={inputClass} />
              <p className="text-xs text-slate-500 mt-1">
                Vuota = da definire
                {form.data_inizio && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, data_inizio: '', data_fine: '', stato: 'da_pianificare' }))}
                      className="underline text-blu-logo"
                    >
                      Cancella la data
                    </button>
                  </>
                )}
              </p>
            </div>
            <div>
              <label className={labelClass}>Data di fine</label>
              <input type="date" value={form.data_fine} min={form.data_inizio || undefined} onChange={(e) => setForm((f) => ({ ...f, data_fine: e.target.value }))} className={inputClass} />
              <p className="text-xs text-slate-500 mt-1">Solo se dura più giorni</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Stato</label>
              <select value={form.stato} onChange={(e) => {
                const stato = e.target.value as StatoPianificazione;
                // «da pianificare» significa senza data: la data si cancella da sola
                setForm((f) => (stato === 'da_pianificare' ? { ...f, stato, data_inizio: '', data_fine: '' } : { ...f, stato }));
              }} className={inputClass}>
                {STATI.map((s) => <option key={s} value={s}>{STATO_LABEL[s]}</option>)}
              </select>
              <p className="text-xs text-slate-500 mt-1">Senza data è «da pianificare»; con una data diventa «programmata»</p>
            </div>
            <div>
              <label className={labelClass}>Priorità</label>
              <select value={form.priorita} onChange={(e) => setForm((f) => ({ ...f, priorita: e.target.value }))} className={inputClass}>
                <option value="">—</option>
                <option value="alta">Alta</option>
                <option value="media">Media</option>
                <option value="bassa">Bassa</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Tipo</label>
            <input type="text" list="tipi-pianificazione" value={form.tipo} onChange={(e) => setForm((f) => ({ ...f, tipo: e.target.value }))} placeholder="Seleziona o digita…" className={inputClass} />
            <datalist id="tipi-pianificazione">{TIPI.map((t) => <option key={t} value={t} />)}</datalist>
          </div>

          <div>
            <label className={labelClass}>Luogo</label>
            <input type="text" value={form.topos} onChange={(e) => setForm((f) => ({ ...f, topos: e.target.value }))} className={inputClass} />
            <p className="text-xs text-slate-500 mt-1">Nome della grotta, palestra o zona; dopo un trattino il Comune o la montagna</p>
          </div>

          <div>
            <label className={labelClass}>Descrizione</label>
            <textarea value={form.descrizione} onChange={(e) => setForm((f) => ({ ...f, descrizione: e.target.value }))} rows={2} className={inputClass + ' resize-none'} />
          </div>

          <div>
            <label className={labelClass}>Organizzatore</label>
            <PersonaSelect value={form.organizzatore} onChange={(v) => setForm((f) => ({ ...f, organizzatore: v }))} />
          </div>

          <div>
            <label className={labelClass}>Partecipanti previsti</label>
            <PartecipantiSelect value={form.soci_partecipanti} onChange={(v) => setForm((f) => ({ ...f, soci_partecipanti: v }))} />
          </div>

          <div>
            <label className={labelClass}>Progetto collegato</label>
            <select
              value={form.id_progetto}
              onChange={(e) => { setForm((f) => ({ ...f, id_progetto: e.target.value })); caricaInLoco(e.target.value); }}
              className={inputClass}
            >
              <option value="">— nessuno —</option>
              {progetti.filter((p) => !p.chiuso || p.id_progetto === form.id_progetto).map((p) => (
                <option key={p.id_progetto} value={p.id_progetto}>{p.label_progetto ?? p.descrizione_progetto}</option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1">Facoltativo. Se scelto, il materiale già in loco si legge dal progetto.</p>
          </div>

          {/* Materiale da magazzino */}
          <div className="rounded-xl border border-slate-200 p-3 space-y-3">
            <p className="text-sm font-medium text-blu-logo">Materiale da magazzino</p>
            {righeForm.length > 0 && (
              <div className="space-y-2">
                {righeForm.map((r, i) => {
                  const inLoco = inLocoForm.get(r.codice_articolo) ?? 0;
                  const daPortare = Math.max(r.quantita - inLoco, 0);
                  return (
                    <div key={r.codice_articolo} className="flex items-center gap-2 text-sm">
                      <div className="flex-1 min-w-0">
                        <p className="text-slate-800 truncate">{etichettaArt(r.codice_articolo)}</p>
                        {form.id_progetto && (
                          <p className="text-xs text-slate-500">già in loco {inLoco} · da portare {daPortare}</p>
                        )}
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={r.quantita}
                        onChange={(e) => {
                          const q = Math.max(1, Math.floor(Number(e.target.value) || 1));
                          setRigheForm((rs) => rs.map((x, j) => (j === i ? { ...x, quantita: q } : x)));
                        }}
                        className="w-20 px-2 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-center"
                      />
                      <button onClick={() => setRigheForm((rs) => rs.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600 transition p-1">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="space-y-2">
              <input type="text" value={cercaArt} onChange={(e) => setCercaArt(e.target.value)} placeholder="Cerca articolo da aggiungere…" className={inputClass} />
              <div className="flex gap-2">
                <select value={artScelto} onChange={(e) => setArtScelto(e.target.value)} className={inputClass + ' flex-1 min-w-0'}>
                  <option value="">Scegli articolo…</option>
                  {articoliSceglibili.slice(0, 300).map((a) => (
                    <option key={a.codice_articolo} value={a.codice_articolo}>
                      {(a.label_articolo ?? '').trim() || a.codice_articolo} (disp. {a.disponibilita})
                    </option>
                  ))}
                </select>
                <input type="number" min={1} value={qtaNuova} onChange={(e) => setQtaNuova(Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-20 px-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-center" />
                <button onClick={aggiungiRiga} disabled={!artScelto} className={btnPrimario}>
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-500">Serve solo come promemoria: il materiale non viene prenotato.</p>
            </div>
          </div>

          <div>
            <label className={labelClass}>Materiale non a magazzino</label>
            <textarea value={form.materiale_extra} onChange={(e) => setForm((f) => ({ ...f, materiale_extra: e.target.value }))} rows={2} placeholder="es. motosega (Francesco), 2 trapani di Luca" className={inputClass + ' resize-none'} />
            <p className="text-xs text-slate-500 mt-1">Testo libero: non crea articoli e non tocca la giacenza.</p>
          </div>

          <div>
            <label className={labelClass}>Perché è interessante</label>
            <textarea value={form.perche_interessante} onChange={(e) => setForm((f) => ({ ...f, perche_interessante: e.target.value }))} rows={2} className={inputClass + ' resize-none'} />
          </div>

          <div>
            <label className={labelClass}>Note pratiche</label>
            <textarea value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} rows={3} className={inputClass + ' resize-none'} />
            <p className="text-xs text-slate-500 mt-1">Accesso, difficoltà, cose da decidere…</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Numero di catasto</label>
              <input type="text" value={form.numero_catasto} onChange={(e) => setForm((f) => ({ ...f, numero_catasto: e.target.value }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Tipo di coordinate</label>
              <select value={form.tipo_coordinate} onChange={(e) => setForm((f) => ({ ...f, tipo_coordinate: e.target.value }))} className={inputClass}>
                {TIPI_COORDINATE.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Coordinate</label>
            <input type="text" value={form.coordinate} onChange={(e) => setForm((f) => ({ ...f, coordinate: e.target.value }))} placeholder="es. 45.9123, 9.3456  oppure  530123 5078456" className={inputClass} />
            <p className="text-xs text-slate-500 mt-1">Facoltative. Con gradi decimali o UTM compare «Apri in mappa».</p>
          </div>

          <div>
            <label className={labelClass}>Segnalata da</label>
            <PersonaSelect value={form.segnalata_da} onChange={(v) => setForm((f) => ({ ...f, segnalata_da: v }))} />
          </div>

          <div>
            <label className={labelClass}>Link ad allegati</label>
            <input type="text" value={form.link_allegati} onChange={(e) => setForm((f) => ({ ...f, link_allegati: e.target.value }))} placeholder="https://…" className={inputClass} />
          </div>

          <div>
            <label className={labelClass}>Socio compilatore</label>
            <CompilatoreFisso idSocio={form.id_socio} />
          </div>

          {formError && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              {formError}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-4 sm:px-6 py-4 border-t border-slate-100">
          <button onClick={() => setFormOpen(false)} className={btnSecondario}>Annulla</button>
          <button onClick={salva} disabled={saving} className={btnPrimario}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Salva
          </button>
        </div>
      </div>
    </div>
  );

  const moduloRegistra = registraOpen && detail && (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">
            {regDest === 'attivita' ? 'Registra come attività' : regDest === 'uscita' ? 'Registra come uscita di progetto' : 'Registra e trasforma in uscita di progetto'}
          </h2>
          <button onClick={() => setRegistraOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Registra come</label>
            <div className="flex flex-col gap-2">
              {([
                { v: 'attivita', t: 'Attività singola', d: 'La voce diventa un\'attività.', ok: true },
                { v: 'uscita', t: 'Uscita nel progetto collegato', d: 'La voce diventa un\'uscita del progetto già collegato.', ok: !!detail.id_progetto },
                { v: 'trasforma', t: 'Uscita di progetto (scegli o crea il progetto)', d: 'La voce diventa un\'uscita di un nuovo progetto o di un progetto esistente: lo scegli qui sotto. Se annulli, la voce resta pianificata.', ok: true },
              ] as const).filter((o) => o.ok).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  onClick={() => setRegDest(o.v)}
                  className={`text-left px-3.5 py-2.5 rounded-xl border text-sm transition ${
                    regDest === o.v ? 'bg-giallo-sfondo border-giallo-logo text-blu-logo' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-semibold">{o.t}</span>
                  <span className="block text-xs text-slate-500 mt-0.5">{o.d}</span>
                </button>
              ))}
            </div>
          </div>
          {regDest === 'trasforma' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
              <div className="flex gap-2">
                {([{ l: 'Nuovo progetto', v: 'nuovo' }, { l: 'Progetto esistente', v: 'esistente' }] as const).map((o) => (
                  <button key={o.v} type="button" onClick={() => setTrasf((t) => ({ ...t, modo: o.v }))}
                    className={`flex-1 py-2 rounded-xl text-sm font-semibold transition ${trasf.modo === o.v ? 'bg-giallo-logo text-blu-logo shadow' : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'}`}>
                    {o.l}
                  </button>
                ))}
              </div>
              {trasf.modo === 'nuovo' ? (
                <>
                  <div>
                    <label className={labelClass}>Titolo del nuovo progetto <span className="text-red-500">*</span></label>
                    <input type="text" value={trasf.titolo} onChange={(e) => setTrasf((t) => ({ ...t, titolo: e.target.value }))} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Tipo di progetto</label>
                    <input type="text" list="tipi-pianificazione" value={trasf.tipo} onChange={(e) => setTrasf((t) => ({ ...t, tipo: e.target.value }))} className={inputClass} />
                  </div>
                </>
              ) : (
                <div>
                  <label className={labelClass}>Progetto <span className="text-red-500">*</span></label>
                  <div className="flex gap-2 mb-2">
                    {([{ l: 'Aperti', v: 'aperti' }, { l: 'Chiusi', v: 'chiusi' }, { l: 'Tutti', v: 'tutti' }] as const).map((o) => (
                      <button key={o.v} type="button" onClick={() => setTrasf((t) => ({ ...t, filtro: o.v, progetto: '' }))}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${trasf.filtro === o.v ? 'bg-blu-logo text-white' : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'}`}>
                        {o.l}
                      </button>
                    ))}
                  </div>
                  <select value={trasf.progetto} onChange={(e) => setTrasf((t) => ({ ...t, progetto: e.target.value }))} className={inputClass}>
                    <option value="">Scegli il progetto…</option>
                    {progetti
                      .filter((p) => trasf.filtro === 'tutti' || (trasf.filtro === 'chiusi' ? p.chiuso : !p.chiuso))
                      .map((p) => (
                        <option key={p.id_progetto} value={p.id_progetto}>
                          {p.descrizione_progetto ?? p.label_progetto ?? p.id_progetto}{p.chiuso ? ' - chiuso' : ''}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          )}
          <p className="text-sm text-slate-600">
            I dati della pianificazione sono già compilati: correggili se è andata diversamente. Alla conferma la voce pianificata viene sostituita da quella registrata e si apre la sua scheda, dove puoi segnare il materiale rimasto in giro. Se annulli, non cambia nulla.
          </p>
          {detail.data_fine && detail.data_fine !== detail.data_inizio && (
            <p className="text-xs text-slate-500">L'uscita pianificata dura più giorni: qui registri un solo giorno (indica quello di inizio o il principale).</p>
          )}
          <div>
            <label className={labelClass}>Data <span className="text-red-500">*</span></label>
            <input type="date" value={reg.data} max={oggiLocale()} onChange={(e) => setReg((r) => ({ ...r, data: e.target.value }))} className={inputClass} />
            <AvvisoData data={reg.data} />
          </div>
          <div>
            <label className={labelClass}>Tipo</label>
            <input type="text" list="tipi-pianificazione" value={reg.tipo} onChange={(e) => setReg((r) => ({ ...r, tipo: e.target.value }))} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Luogo</label>
            <input type="text" value={reg.topos} onChange={(e) => setReg((r) => ({ ...r, topos: e.target.value }))} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Descrizione</label>
            <textarea value={reg.descrizione} onChange={(e) => setReg((r) => ({ ...r, descrizione: e.target.value }))} rows={3} className={inputClass + ' resize-none'} />
          </div>
          <div>
            <label className={labelClass}>Organizzatore</label>
            <PersonaSelect value={reg.organizzatore} onChange={(v) => setReg((r) => ({ ...r, organizzatore: v }))} />
          </div>
          <div>
            <label className={labelClass}>Partecipanti</label>
            <PartecipantiSelect value={reg.soci_partecipanti} onChange={(v) => setReg((r) => ({ ...r, soci_partecipanti: v }))} />
          </div>
          <div>
            <label className={labelClass}>Note</label>
            <textarea value={reg.note} onChange={(e) => setReg((r) => ({ ...r, note: e.target.value }))} rows={3} className={inputClass + ' resize-none'} />
          </div>
          <div>
            <label className={labelClass}>Link ad allegati</label>
            <input type="text" value={reg.link_allegati} onChange={(e) => setReg((r) => ({ ...r, link_allegati: e.target.value }))} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Socio compilatore</label>
            <CompilatoreFisso idSocio={idSocio} />
          </div>
          {regError && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              {regError}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-4 sm:px-6 py-4 border-t border-slate-100">
          <button onClick={() => setRegistraOpen(false)} className={btnSecondario}>Annulla</button>
          <button onClick={confermaRegistra} disabled={regWorking} className={btnPrimario}>
            {regWorking && <Loader2 className="w-4 h-4 animate-spin" />}
            Registra
          </button>
        </div>
      </div>
    </div>
  );


  /* ── Navigazione tra le voci (nell'ordine dell'elenco) ── */
  const indiceDetail = detail ? ordinate.findIndex((v) => v.id_pianificazione === detail.id_pianificazione) : -1;
  const precedente = indiceDetail > 0 ? ordinate[indiceDetail - 1] : null;
  const successiva = indiceDetail >= 0 && indiceDetail < ordinate.length - 1 ? ordinate[indiceDetail + 1] : null;
  const etichettaNav = (v: Voce) => fmtPeriodo(v.data_inizio, v.data_fine);

  const modaliComuni = (
    <>
      {moduloRegistra}
      {moduloForm}

      {daEliminare && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-blu-logo/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h2 className="font-semibold text-blu-logo">Eliminare la voce?</h2>
            <p className="text-sm text-slate-600">
              «{daEliminare.topos || daEliminare.descrizione || 'Senza titolo'}» e il suo elenco di materiale saranno eliminati.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDaEliminare(null)} className={btnSecondario}>Annulla</button>
              <button onClick={elimina} disabled={eliminando} className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition">
                {eliminando && <Loader2 className="w-4 h-4 animate-spin" />}
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-2 sm:my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">PDF del programma</h2>
              <button onClick={() => setPdfOpen(false)} className="text-slate-400 hover:text-slate-700 transition"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-4 sm:px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Dal</label>
                  <input type="date" value={pdfDa} onChange={(e) => setPdfDa(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Al</label>
                  <input type="date" value={pdfA} min={pdfDa} onChange={(e) => setPdfA(e.target.value)} className={inputClass} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={pdfSenzaData} onChange={(e) => setPdfSenzaData(e.target.checked)} />
                Includi le voci ancora senza data
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={pdfChiuse} onChange={(e) => setPdfChiuse(e.target.checked)} />
                Includi anche le annullate
              </label>
              <p className="text-sm text-slate-500">{vociPdf.length} voci nel PDF.</p>
            </div>
            <div className="flex justify-end gap-2 px-4 sm:px-6 py-4 border-t border-slate-100">
              <button onClick={() => setPdfOpen(false)} className={btnSecondario}>Chiudi</button>
              <button onClick={creaProgramma} disabled={pdfInCorso || !pdfDa || !pdfA} className={btnPrimario}>
                {pdfInCorso ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                Crea PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  /* ── Scheda di dettaglio ── */
  if (detail) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => setDetailId(null)}
            className="flex items-center gap-2 text-sm font-medium text-blu-logo hover:gap-3 transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            Indietro
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => precedente && apriDettaglio(precedente)}
              disabled={!precedente}
              title={precedente ? etichettaNav(precedente) : undefined}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />Precedente{precedente && <span className="hidden sm:inline text-slate-500">· {etichettaNav(precedente)}</span>}
            </button>
            <button
              onClick={() => successiva && apriDettaglio(successiva)}
              disabled={!successiva}
              title={successiva ? etichettaNav(successiva) : undefined}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
            >
              Successiva{successiva && <span className="hidden sm:inline text-slate-500">· {etichettaNav(successiva)}</span>}<ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-blu-logo break-words">{detail.topos || detail.descrizione || detail.tipo || 'Voce'}</h2>
              <p className="text-sm text-slate-500 mt-0.5">{fmtPeriodo(detail.data_inizio, detail.data_fine)}</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {badgeStato(detail)}
                {scaduta(detail) && (
                  <span className="inline-block px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">Data passata: da registrare o annullare</span>
                )}
                {detail.priorita && (
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${BADGE_PRIORITA[detail.priorita]}`}>
                    Priorità {PRIORITA_LABEL[detail.priorita].toLowerCase()}
                  </span>
                )}
                {detail.tipo && <span className="inline-block px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">{detail.tipo}</span>}
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button onClick={() => apriRegistra(detail)} className={btnPrimario}>
                <ClipboardCheck className="w-4 h-4" />
                Registra come…
              </button>
              <button onClick={() => apriModifica(detail)} className={btnPrimario}><Pencil className="w-4 h-4" />Modifica</button>
              <button onClick={() => esportaScheda(detail)} disabled={azioneInCorso} className={btnSecondario}>
                {azioneInCorso ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                PDF scheda
              </button>
              {detail.stato !== 'annullata' && (
                <button onClick={() => cambiaStato(detail, 'annullata')} disabled={azioneInCorso} className={btnSecondario}><Ban className="w-4 h-4" />Annulla uscita</button>
              )}
              {detail.stato === 'annullata' && (
                <button onClick={() => cambiaStato(detail, 'programmata')} disabled={azioneInCorso} className={btnSecondario}><RotateCcw className="w-4 h-4" />Riporta in programma</button>
              )}
              <button onClick={() => setDaEliminare(detail)} className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold shadow-sm hover:bg-red-50 transition whitespace-nowrap">
                <Trash2 className="w-4 h-4" />Elimina
              </button>
            </div>
          </div>

          {erroreAzione && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              {erroreAzione}
            </div>
          )}

          <dl className="grid grid-cols-1 sm:grid-cols-[170px_1fr] gap-x-4 gap-y-2 text-sm">
            {detail.descrizione && (<><dt className="text-slate-400">Descrizione</dt><dd className="text-slate-800 whitespace-pre-wrap">{detail.descrizione}</dd></>)}
            {detail.organizzatore && (<><dt className="text-slate-400">Organizzatore</dt><dd className="text-slate-800">{detail.organizzatore}</dd></>)}
            {(detail.soci_partecipanti ?? []).length > 0 && (
              <><dt className="text-slate-400 flex items-center gap-1"><Users className="w-3.5 h-3.5" />Partecipanti previsti</dt><dd className="text-slate-800">{(detail.soci_partecipanti ?? []).join('; ')}</dd></>
            )}
            {detail.label_progetto && (<><dt className="text-slate-400 flex items-center gap-1"><FolderKanban className="w-3.5 h-3.5" />Progetto</dt><dd className="text-slate-800">{detail.label_progetto}</dd></>)}
            {detail.perche_interessante && (<><dt className="text-slate-400">Perché è interessante</dt><dd className="text-slate-800 whitespace-pre-wrap">{detail.perche_interessante}</dd></>)}
            {detail.note && (<><dt className="text-slate-400">Note pratiche</dt><dd className="text-slate-800 whitespace-pre-wrap">{detail.note}</dd></>)}
            {detail.numero_catasto && (<><dt className="text-slate-400">N. catasto</dt><dd className="text-slate-800">{detail.numero_catasto}</dd></>)}
            {detail.coordinate && (
              <>
                <dt className="text-slate-400 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />Coordinate</dt>
                <dd className="text-slate-800">
                  {detail.coordinate}{detail.tipo_coordinate ? ` (${detail.tipo_coordinate})` : ''}
                  {linkMappaDetail && (
                    <a href={linkMappaDetail} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-blu-logo font-semibold hover:underline">
                      Apri in mappa <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </dd>
              </>
            )}
            {detail.link_allegati && (
              <><dt className="text-slate-400 flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" />Allegati</dt><dd><a href={detail.link_allegati} target="_blank" rel="noopener noreferrer" className="text-blu-logo font-semibold hover:underline break-all">{detail.link_allegati}</a></dd></>
            )}
            <dt className="text-slate-400">Segnalata da</dt>
            <dd className="text-slate-800">{detail.segnalata_da || '—'}</dd>
            <dt className="text-slate-400">Inserita</dt>
            <dd className="text-slate-800">
              {fmtDataSemplice(detail.data_compilazione)}{detail.label_socio ? ` da ${detail.label_socio}` : ''}
              <span className="text-slate-400"> · ultima modifica {new Date(detail.modificata_il).toLocaleDateString('it-IT')}</span>
            </dd>
          </dl>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 text-sm">
          <h3 className="flex items-center gap-2 font-semibold text-blu-logo mb-3"><Package className="w-4 h-4" />Materiale</h3>
          {righeDetail.length === 0 && !detail.materiale_extra && <p className="text-slate-500">Nessun materiale indicato.</p>}
          {righeDetail.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-4 font-semibold">Articolo</th>
                    <th className="py-2 pr-4 font-semibold">Serve</th>
                    <th className="py-2 pr-4 font-semibold">{detail.id_progetto ? 'In loco' : 'In loco*'}</th>
                    <th className="py-2 font-semibold">Da portare</th>
                  </tr>
                </thead>
                <tbody>
                  {righeDetail.map((r) => (
                    <tr key={r.id_riga} className={`border-b border-slate-100 last:border-0 ${r.da_portare > 0 ? 'bg-giallo-sfondo' : ''}`}>
                      <td className="py-2 pr-4 text-blu-logo font-medium">{r.label_articolo?.trim() || r.codice_articolo}</td>
                      <td className="py-2 pr-4 text-slate-700">{r.necessario}</td>
                      <td className="py-2 pr-4 text-slate-700">{r.in_loco}</td>
                      <td className="py-2 font-semibold text-blu-logo">{r.da_portare}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {righeDetail.length > 0 && !detail.id_progetto && (
            <p className="text-xs text-slate-500 mt-2">* Senza un progetto collegato non si sa cosa sia già in loco: va tutto portato.</p>
          )}
          {detail.materiale_extra && (
            <p className="mt-3 text-slate-800 whitespace-pre-wrap"><span className="text-slate-400">Altro materiale: </span>{detail.materiale_extra}</p>
          )}
        </div>

        {modaliComuni}
      </div>
    );
  }

  /* ── Elenco ── */
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">Pianificazione e grotte da esplorare</h3>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setPdfOpen(true)} disabled={loading || !!error} className={btnSecondario}>
            <CalendarRange className="w-4 h-4" />
            PDF programma
          </button>
          <EsportaCsvButton righe={ordinate} colonne={colonneCsv} nomePagina="pianificazione" disabled={loading || !!error} />
          <button onClick={apriNuova} className={btnPrimario}>
            <Plus className="w-4 h-4" />
            Nuova voce
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 flex-wrap items-start">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per luogo, descrizione, catasto, persona…"
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition"
          />
        </div>
        <select value={filtroStato} onChange={(e) => setFiltroStato(e.target.value)} className={selectClass}>
          <option value="da_fare">Da fare (programmate e da pianificare)</option>
          <option value="da_registrare">Da registrare (data passata)</option>
          <option value="tutti">Tutti gli stati</option>
          {STATI.map((s) => <option key={s} value={s}>{STATO_LABEL[s]}</option>)}
        </select>
        <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={selectClass}>
          <option value="tutti">Tutti i tipi</option>
          {TIPI.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={filtroPriorita} onChange={(e) => setFiltroPriorita(e.target.value)} className={selectClass}>
          <option value="tutte">Tutte le priorità</option>
          <option value="alta">Alta</option>
          <option value="media">Media</option>
          <option value="bassa">Bassa</option>
        </select>
      </div>

      {loading && <PageLoader text="Caricamento pianificazione…" />}

      {!loading && error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {!loading && !error && ordinate.length === 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 px-6 py-10 text-center text-slate-500 text-sm">
          Nessuna voce con questi filtri.
        </div>
      )}

      {!loading && !error && ordinate.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Stato</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Luogo</th>
                  <th className="px-4 py-3">Descrizione</th>
                  <th className="px-4 py-3">Organizzatore</th>
                  <th className="px-4 py-3">Partecipanti</th>
                  <th className="px-4 py-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ordinate.map((v) => (
                  <tr
                    key={v.id_pianificazione}
                    onClick={() => apriDettaglio(v)}
                    className={`hover:bg-giallo-sfondo/60 transition cursor-pointer ${v.stato === 'annullata' ? 'opacity-60' : ''}`}
                  >
                    <td className={`px-4 py-3 font-medium whitespace-nowrap ${v.data_inizio ? 'text-slate-800' : 'text-amber-700'}`}>{fmtPeriodo(v.data_inizio, v.data_fine)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-wrap gap-1">
                        {badgeStato(v)}
                        {scaduta(v) && <span className="inline-block px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">Da registrare</span>}
                        {v.priorita && (
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${BADGE_PRIORITA[v.priorita]}`}>
                            {PRIORITA_LABEL[v.priorita]}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{v.tipo ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-800 font-medium" title={v.topos ?? undefined}>{tronca(v.topos, 40)}</td>
                    <td className="px-4 py-3 text-slate-600" title={v.descrizione ?? undefined}>{tronca(v.descrizione)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{v.organizzatore ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600" title={(v.soci_partecipanti ?? []).join(', ')}>{abbrevia(v.soci_partecipanti)}</td>
                    <td className="px-4 py-3 text-slate-600" title={v.note ?? undefined}>{tronca(v.note, 30)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modaliComuni}
    </div>
  );
}