import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Flag, FolderKanban, Loader2, Users, Users2, UserCheck, User, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import MaterialeInGiro from '@/components/MaterialeInGiro';
import { type CsvColumn } from '@/lib/csv';
import EsportaRendicontoButton from '@/components/EsportaRendicontoButton';
import type { DatiRendiconto } from '@/lib/esportaRendiconto';
import type { DettaglioRichiesto } from '@/App';

type Origine = 'Attività' | 'Uscita di progetto';

interface RigaUnificata {
  origine: Origine;
  id: number;
  data: string | null;
  anno: string | number | null;
  tipo: string | null;
  luogo: string | null;
  descrizione: string | null;
  id_progetto: number | null;
  progetto: string | null;
  id_socio: number | null;
  organizzatore: string | null;
  soci_partecipanti: string[] | string | null;
  note: string | null;
}

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

const PAGINA = 1000;
const RIGHE_COMPATTE = 15;

/* Stile Bolt, coerente con PDF e PNG: attività singole = giallo chiaro, uscite di progetto = azzurro */
const CLASSE_ATT = 'bg-giallo-sfondo border border-blu-logo/30';
const CLASSE_USC = 'bg-blu-sfondo';
// nelle barre il bordo sta sul contenitore (così gli angoli stondati sono continui); i segmenti hanno solo il colore
const BG_ATT = 'bg-giallo-sfondo';
const BG_USC = 'bg-blu-sfondo';
const BORDO_BARRA = 'border border-blu-logo/30 overflow-hidden';
const ANNO_CORRENTE = String(new Date().getFullYear());

const formattaData = (iso: string | null): string => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
};

const chiaveNome = (s: string) => s.trim().toLowerCase();

const partecipantiRiga = (r: RigaUnificata): string[] => {
  if (!r.soci_partecipanti) return [];
  if (Array.isArray(r.soci_partecipanti)) {
    return r.soci_partecipanti.map((p) => (p ?? '').trim()).filter((p) => p !== '');
  }
  const s = r.soci_partecipanti.trim().replace(/^\{/, '').replace(/\}$/, '');
  if (!s) return [];
  // literal Postgres array: split on commas outside quotes (names contain ", ")
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { inQ = !inQ; continue; }
    if (c === ',' && !inQ) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out.filter((p) => p !== '');
};

const inputClass =
  'w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';

interface RendicontoProps {
  onApri?: (pagina: 'attivita' | 'progetti', d: DettaglioRichiesto) => void;
}

function Legenda() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
      <span className="flex items-center gap-1.5"><span className={`inline-block w-3.5 h-3.5 rounded-sm ${CLASSE_ATT}`} />Attività singole</span>
      <span className="flex items-center gap-1.5"><span className={`inline-block w-3.5 h-3.5 rounded-sm ${CLASSE_USC}`} />Uscite di progetto</span>
    </div>
  );
}

function MostraAltro({ totale, espansa, onToggle }: { totale: number; espansa: boolean; onToggle: () => void }) {
  if (totale <= RIGHE_COMPATTE) return null;
  return (
    <button
      onClick={onToggle}
      className="mt-3 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition"
    >
      {espansa ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      {espansa ? 'Mostra meno' : `Mostra tutte le ${totale} righe`}
    </button>
  );
}


interface VocePrevista { id: string; topos: string | null; tipo: string | null; data_inizio: string; data_fine: string | null }

const GIORNI_SETT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const chiaveGiorno = (a: number, m: number, g: number) => `${a}-${String(m + 1).padStart(2, '0')}-${String(g).padStart(2, '0')}`;

function CalendarioPanoramica({
  anno, righe, previste, onApriRiga,
}: {
  anno: number;
  righe: RigaUnificata[];
  previste: VocePrevista[];
  onApriRiga: (r: RigaUnificata) => void;
}) {
  const oggi = new Date();
  const [mese, setMese] = useState<number>(oggi.getFullYear() === anno ? oggi.getMonth() : 0);
  const [giornoSel, setGiornoSel] = useState<string | null>(null);

  const perGiorno = useMemo(() => {
    const m = new Map<string, { att: RigaUnificata[]; usc: RigaUnificata[]; prev: VocePrevista[] }>();
    const get = (k: string) => {
      let v = m.get(k);
      if (!v) { v = { att: [], usc: [], prev: [] }; m.set(k, v); }
      return v;
    };
    for (const r of righe) {
      const k = r.data!.slice(0, 10);
      (r.origine === 'Uscita di progetto' ? get(k).usc : get(k).att).push(r);
    }
    for (const p of previste) {
      // una voce su più giorni compare in ognuno (al massimo 31 giorni)
      const ini = new Date(p.data_inizio + 'T00:00:00');
      const fine = new Date((p.data_fine ?? p.data_inizio) + 'T00:00:00');
      for (let d = new Date(ini), n = 0; d <= fine && n < 31; d.setDate(d.getDate() + 1), n++) {
        get(chiaveGiorno(d.getFullYear(), d.getMonth(), d.getDate())).prev.push(p);
      }
    }
    return m;
  }, [righe, previste]);

  const primo = new Date(anno, mese, 1);
  const offset = (primo.getDay() + 6) % 7; // lunedì = 0
  const giorniMese = new Date(anno, mese + 1, 0).getDate();
  const celle: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: giorniMese }, (_, i) => i + 1),
  ];
  while (celle.length % 7 !== 0) celle.push(null);
  const oggiKey = chiaveGiorno(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  const sel = giornoSel ? perGiorno.get(giornoSel) : undefined;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
      <div className="flex items-center justify-between gap-4 mb-3">
        <h3 className="font-semibold text-blu-logo">Calendario</h3>
        <div className="flex items-center gap-1">
          <button onClick={() => { setMese((m) => Math.max(0, m - 1)); setGiornoSel(null); }} disabled={mese === 0}
            className="p-1.5 rounded-lg text-blu-logo hover:bg-giallo-sfondo disabled:opacity-30 transition" aria-label="Mese precedente">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="w-36 text-center text-sm font-semibold text-blu-logo capitalize">{MESI[mese]} {anno}</span>
          <button onClick={() => { setMese((m) => Math.min(11, m + 1)); setGiornoSel(null); }} disabled={mese === 11}
            className="p-1.5 rounded-lg text-blu-logo hover:bg-giallo-sfondo disabled:opacity-30 transition" aria-label="Mese successivo">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 mb-3">
        <span className="flex items-center gap-1.5"><span className={`inline-block w-2.5 h-2.5 rounded-full ${BG_ATT} border border-blu-logo/40`} />Attività singola</span>
        <span className="flex items-center gap-1.5"><span className={`inline-block w-2.5 h-2.5 rounded-full ${BG_USC}`} />Uscita di progetto</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-dashed border-blu-logo/60" />Pianificata</span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {GIORNI_SETT.map((g) => (
          <div key={g} className="text-center text-[10px] uppercase tracking-wide text-slate-400 py-1">{g}</div>
        ))}
        {celle.map((g, i) => {
          if (g === null) return <div key={`v${i}`} />;
          const k = chiaveGiorno(anno, mese, g);
          const v = perGiorno.get(k);
          const selezionato = giornoSel === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setGiornoSel(selezionato ? null : k)}
              disabled={!v}
              className={`h-12 sm:h-14 rounded-lg flex flex-col items-center justify-start pt-1 text-xs transition ${
                selezionato ? 'bg-giallo-sfondo ring-1 ring-blu-logo/40'
                : v ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'
              } ${k === oggiKey ? 'border border-blu-logo/50' : 'border border-transparent'}`}
            >
              <span className={`${v ? 'font-semibold text-blu-logo' : 'text-slate-400'}`}>{g}</span>
              {v && (
                <span className="flex items-center gap-0.5 mt-1">
                  {v.att.length > 0 && <span className={`w-2.5 h-2.5 rounded-full ${BG_ATT} border border-blu-logo/40`} />}
                  {v.usc.length > 0 && <span className={`w-2.5 h-2.5 rounded-full ${BG_USC}`} />}
                  {v.prev.length > 0 && <span className="w-2.5 h-2.5 rounded-full border-2 border-dashed border-blu-logo/60" />}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {sel && giornoSel && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
          <p className="text-sm font-semibold text-blu-logo">{formattaData(giornoSel)}</p>
          {[...sel.att, ...sel.usc].map((r) => (
            <button key={`${r.origine}-${r.id}`} type="button" onClick={() => onApriRiga(r)}
              className="w-full flex items-center gap-2 text-left text-sm px-2 py-1.5 rounded-lg hover:bg-giallo-sfondo/70 transition">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${r.origine === 'Uscita di progetto' ? BG_USC : `${BG_ATT} border border-blu-logo/40`}`} />
              <span className="text-slate-800 truncate">{r.tipo ?? r.origine}{r.descrizione ? ` — ${r.descrizione}` : ''}{r.progetto ? ` (${r.progetto})` : ''}</span>
            </button>
          ))}
          {sel.prev.map((p) => (
            <div key={p.id} className="flex items-center gap-2 text-sm px-2 py-1.5 text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 border-2 border-dashed border-blu-logo/60" />
              <span className="truncate">Pianificata: {p.topos ?? p.tipo ?? 'senza titolo'}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function Rendiconto({ onApri }: RendicontoProps) {
  const [espanse, setEspanse] = useState<Record<string, boolean>>({});
  const toggleEspansa = (k: string) => setEspanse((p) => ({ ...p, [k]: !p[k] }));
  const [periodiSoci, setPeriodiSoci] = useState<{ id_socio: number; anno_inizio: number; anno_fine: number | null }[]>([]);
  const [righe, setRighe] = useState<RigaUnificata[]>([]);
  const [etichetteSoci, setEtichetteSoci] = useState<Set<string>>(new Set());
  const [previste, setPreviste] = useState<VocePrevista[]>([]);
  const [anniVisti, setAnniVisti] = useState<Set<string>>(new Set([ANNO_CORRENTE]));
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  const [filtroAnno, setFiltroAnno] = useState<string>(ANNO_CORRENTE);
  const [filtroOrigine, setFiltroOrigine] = useState<string>('tutte');
  const [filtroTipo, setFiltroTipo] = useState<string>('tutti');
  const [mesiScelti, setMesiScelti] = useState<number[]>([]);
  const [progettiScelti, setProgettiScelti] = useState<number[]>([]);

  useEffect(() => {
    const carica = async () => {
      setLoading(true);
      setErrore(null);
      const tutte: RigaUnificata[] = [];
      for (let from = 0; ; from += PAGINA) {
        const { data, error } = await supabase
          .from('attivita_unificate')
          .select('*')
          .eq('anno', Number(filtroAnno))
          .range(from, from + PAGINA - 1);
        if (error) { setErrore(error.message); setRighe([]); setLoading(false); return; }
        const pag = (data ?? []) as RigaUnificata[];
        tutte.push(...pag.filter((r) => !!r.data));
        if (pag.length < PAGINA) break;
      }
      setRighe(tutte);
      setAnniVisti((prev) => {
        const next = new Set(prev);
        for (const r of tutte) next.add(String(r.anno ?? r.data!.slice(0, 4)));
        next.add(ANNO_CORRENTE);
        return next;
      });
      setLoading(false);
    };
    carica();
  }, [filtroAnno]);

  /* Anni disponibili: lista separata, indipendente dall'anno selezionato */
  useEffect(() => {
    const caricaAnni = async () => {
      const trovati = new Set<string>([ANNO_CORRENTE]);
      for (let from = 0; ; from += PAGINA) {
        const { data, error } = await supabase
          .from('attivita_unificate')
          .select('anno')
          .range(from, from + PAGINA - 1);
        if (error) return;
        const pag = (data ?? []) as { anno: string | number | null }[];
        for (const r of pag) if (r.anno != null) trovati.add(String(r.anno));
        if (pag.length < PAGINA) break;
      }
      setAnniVisti((prev) => {
        const next = new Set(prev);
        trovati.forEach((a) => next.add(a));
        return next;
      });
    };
    caricaAnni();
  }, []);

  useEffect(() => {
    supabase
      .from('soci_periodi_attivita')
      .select('id_socio, anno_inizio, anno_fine')
      .limit(10000)
      .then(({ data }) => setPeriodiSoci((data ?? []) as { id_socio: number; anno_inizio: number; anno_fine: number | null }[]));
  }, []);

  useEffect(() => {
    supabase
      .from('soci')
      .select('label_socio')
      .limit(10000)
      .then(({ data }) =>
        setEtichetteSoci(new Set((data ?? []).map((r: { label_socio: string | null }) => chiaveNome(r.label_socio ?? '')))));
  }, []);

  /* Attività pianificate (ancora da fare) dell'anno scelto, per il calendario */
  useEffect(() => {
    supabase
      .from('pianificazione')
      .select('id:id_pianificazione, topos, tipo, data_inizio, data_fine')
      .eq('stato', 'programmata')
      .gte('data_inizio', `${filtroAnno}-01-01`)
      .lte('data_inizio', `${filtroAnno}-12-31`)
      .limit(5000)
      .then(({ data }) => setPreviste(((data ?? []) as VocePrevista[]).filter((p) => !!p.data_inizio)));
  }, [filtroAnno]);

  const anni = useMemo(() => Array.from(anniVisti).sort((a, b) => b.localeCompare(a)), [anniVisti]);

  const tipi = useMemo(
    () =>
      Array.from(new Set(righe.map((r) => r.tipo).filter((t): t is string => !!t && t.trim() !== ''))).sort((a, b) =>
        a.localeCompare(b, 'it')
      ),
    [righe]
  );

  const base = useMemo(() => {
    return righe.filter((r) => {
      if (filtroOrigine !== 'tutte' && r.origine !== filtroOrigine) return false;
      if (filtroTipo !== 'tutti' && (r.tipo ?? '—') !== filtroTipo) return false;
      if (mesiScelti.length > 0 && !mesiScelti.includes(Number(r.data!.slice(5, 7)) - 1)) return false;
      if (progettiScelti.length > 0 && !(r.origine === 'Uscita di progetto' && r.id_progetto !== null && progettiScelti.includes(r.id_progetto))) return false;
      return true;
    });
  }, [righe, filtroOrigine, filtroTipo, mesiScelti, progettiScelti]);

  const senzaMesi = useMemo(
    () =>
      righe.filter((r) => {
        if (filtroOrigine !== 'tutte' && r.origine !== filtroOrigine) return false;
        if (filtroTipo !== 'tutti' && (r.tipo ?? '—') !== filtroTipo) return false;
        if (progettiScelti.length > 0 && !(r.origine === 'Uscita di progetto' && r.id_progetto !== null && progettiScelti.includes(r.id_progetto))) return false;
        return true;
      }),
    [righe, filtroOrigine, filtroTipo, progettiScelti]
  );

  const senzaTipo = useMemo(
    () =>
      righe.filter((r) => {
        if (filtroOrigine !== 'tutte' && r.origine !== filtroOrigine) return false;
        if (mesiScelti.length > 0 && !mesiScelti.includes(Number(r.data!.slice(5, 7)) - 1)) return false;
        if (progettiScelti.length > 0 && !(r.origine === 'Uscita di progetto' && r.id_progetto !== null && progettiScelti.includes(r.id_progetto))) return false;
        return true;
      }),
    [righe, filtroOrigine, mesiScelti, progettiScelti]
  );

  const senzaProgetti = useMemo(
    () =>
      righe.filter((r) => {
        if (filtroOrigine !== 'tutte' && r.origine !== filtroOrigine) return false;
        if (filtroTipo !== 'tutti' && (r.tipo ?? '—') !== filtroTipo) return false;
        if (mesiScelti.length > 0 && !mesiScelti.includes(Number(r.data!.slice(5, 7)) - 1)) return false;
        return true;
      }),
    [righe, filtroOrigine, filtroTipo, mesiScelti]
  );

  const perMese = useMemo(() => {
    const righe = MESI.map((mese) => ({ mese, attivita: 0, uscite: 0, totale: 0 }));
    for (const r of senzaMesi) {
      const m = Number(r.data!.slice(5, 7)) - 1;
      if (m < 0 || m > 11) continue;
      if (r.origine === 'Uscita di progetto') righe[m].uscite += 1;
      else righe[m].attivita += 1;
      righe[m].totale += 1;
    }
    return righe;
  }, [senzaMesi]);

  const perTipo = useMemo(() => {
    const mappa = new Map<string, { attivita: number; uscite: number }>();
    for (const r of senzaTipo) {
      const k = r.tipo ?? '—';
      const v = mappa.get(k) ?? { attivita: 0, uscite: 0 };
      if (r.origine === 'Uscita di progetto') v.uscite += 1;
      else v.attivita += 1;
      mappa.set(k, v);
    }
    return Array.from(mappa.entries())
      .map(([tipo, v]) => ({ tipo, ...v, totale: v.attivita + v.uscite }))
      .sort((a, b) => b.totale - a.totale || a.tipo.localeCompare(b.tipo, 'it'));
  }, [senzaTipo]);

  const perProgetto = useMemo(() => {
    const mappa = new Map<number, string>();
    const conteggi = new Map<number, number>();
    for (const r of senzaProgetti) {
      if (r.origine !== 'Uscita di progetto' || r.id_progetto === null) continue;
      mappa.set(r.id_progetto, r.progetto ?? `Progetto #${r.id_progetto}`);
      conteggi.set(r.id_progetto, (conteggi.get(r.id_progetto) ?? 0) + 1);
    }
    return Array.from(conteggi.entries())
      .map(([id, n]) => ({ id, progetto: mappa.get(id) ?? `Progetto #${id}`, uscite: n }))
      .sort((a, b) => b.uscite - a.uscite || a.progetto.localeCompare(b.progetto, 'it'));
  }, [senzaProgetti]);

  const presenze = useMemo(() => {
    const mappa = new Map<string, { forme: Map<string, number>; attivita: number; uscite: number }>();
    for (const r of base) {
      const giaContate = new Set<string>();
      for (const nome of partecipantiRiga(r)) {
        const k = chiaveNome(nome);
        if (!k || giaContate.has(k)) continue;
        giaContate.add(k);
        const v = mappa.get(k) ?? { forme: new Map<string, number>(), attivita: 0, uscite: 0 };
        v.forme.set(nome, (v.forme.get(nome) ?? 0) + 1);
        if (r.origine === 'Uscita di progetto') v.uscite += 1;
        else v.attivita += 1;
        mappa.set(k, v);
      }
    }
    return Array.from(mappa.entries())
      .map(([chiave, v]) => {
        let forma = '';
        let max = -1;
        for (const [f, n] of v.forme.entries()) {
          if (n > max || (n === max && f.localeCompare(forma, 'it') < 0)) { forma = f; max = n; }
        }
        return { chiave, partecipante: forma, socio: etichetteSoci.has(chiave), attivita: v.attivita, uscite: v.uscite, totale: v.attivita + v.uscite };
      })
      .sort((a, b) => b.totale - a.totale || a.partecipante.localeCompare(b.partecipante, 'it'));
  }, [base, etichetteSoci]);

  const elenco = useMemo(
    () =>
      [...base].sort((a, b) => {
        if (a.data! !== b.data!) return a.data! < b.data! ? -1 : 1;
        return a.id - b.id;
      }),
    [base]
  );

  const riepilogo = useMemo(() => {
    const progettiConUscite = new Set(
      base.filter((r) => r.origine === 'Uscita di progetto' && r.id_progetto !== null).map((r) => r.id_progetto)
    );
    return {
      totale: base.length,
      attivita: base.filter((r) => r.origine === 'Attività').length,
      uscite: base.filter((r) => r.origine === 'Uscita di progetto').length,
      progetti: progettiConUscite.size,
      partecipazioni: presenze.reduce((s, p) => s + p.totale, 0),
      soci: presenze.filter((p) => p.socio).length,
      ospiti: presenze.filter((p) => !p.socio).length,
      sociAttivi: new Set(
        periodiSoci
          .filter((p) => p.anno_inizio <= Number(filtroAnno) && (p.anno_fine == null || p.anno_fine >= Number(filtroAnno)))
          .map((p) => p.id_socio)
      ).size,
    };
  }, [base, presenze, periodiSoci, filtroAnno]);

  const azzeraFiltri = () => {
    setFiltroAnno(ANNO_CORRENTE);
    setFiltroOrigine('tutte');
    setFiltroTipo('tutti');
    setMesiScelti([]);
    setProgettiScelti([]);
  };

  const toggleMese = (i: number) =>
    setMesiScelti((prev) => (prev.includes(i) ? prev.filter((m) => m !== i) : [...prev, i]));
  const toggleProgetto = (id: number) =>
    setProgettiScelti((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

  const card = (label: string, valore: number, Icon: typeof BarChart3) => (
    <div key={label} className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3.5 flex items-center gap-3">
      <div className="w-9 h-9 rounded-xl bg-blu-sfondo flex items-center justify-center shrink-0">
        <Icon className="w-4.5 h-4.5 text-blu-logo" />
      </div>
      <div className="min-w-0">
        <p className="text-xl font-bold text-blu-logo leading-tight">{valore}</p>
        <p className="text-xs text-slate-500 truncate">{label}</p>
      </div>
    </div>
  );

  const maxMese = Math.max(...perMese.map((m) => m.totale), 1);

  const colonneMese: CsvColumn<(typeof perMese)[number]>[] = [
    { header: 'Mese', value: (r) => r.mese },
    { header: 'Attività singole', value: (r) => r.attivita },
    { header: 'Uscite di progetto', value: (r) => r.uscite },
    { header: 'Totale', value: (r) => r.totale },
  ];
  const colonneTipo: CsvColumn<(typeof perTipo)[number]>[] = [
    { header: 'Tipo', value: (r) => r.tipo },
    { header: 'Attività singole', value: (r) => r.attivita },
    { header: 'Uscite di progetto', value: (r) => r.uscite },
    { header: 'Totale', value: (r) => r.totale },
  ];
  const colonneProgetto: CsvColumn<(typeof perProgetto)[number]>[] = [
    { header: 'Progetto', value: (r) => r.progetto },
    { header: 'Uscite nel periodo', value: (r) => r.uscite },
  ];
  const colonnePresenze: CsvColumn<(typeof presenze)[number]>[] = [
    { header: 'Partecipante', value: (r) => r.partecipante },
    { header: 'Socio / ospite', value: (r) => (r.socio ? 'Socio' : 'Ospite') },
    { header: 'Partecipazioni totali', value: (r) => r.totale },
    { header: 'In attività singole', value: (r) => r.attivita },
    { header: 'In uscite di progetto', value: (r) => r.uscite },
  ];
  const colonneElenco: CsvColumn<(typeof elenco)[number]>[] = [
    { header: 'Data', value: (r) => formattaData(r.data) },
    { header: 'Origine', value: (r) => r.origine },
    { header: 'Tipo', value: (r) => r.tipo ?? '' },
    { header: 'Luogo', value: (r) => r.luogo ?? '' },
    { header: 'Progetto', value: (r) => r.progetto ?? '' },
    { header: 'Descrizione', value: (r) => r.descrizione ?? '' },
    { header: 'Organizzatore', value: (r) => r.organizzatore ?? '' },
    { header: 'N. partecipanti', value: (r) => partecipantiRiga(r).length },
    { header: 'Partecipanti', value: (r) => partecipantiRiga(r).join('; ') },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-blu-logo" />
      </div>
    );
  }

  if (errore) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 shadow-sm px-6 py-5 text-sm text-red-700">
        Errore durante il caricamento del rendiconto: {errore}
      </div>
    );
  }

  const intestazione = (titolo: string) => (
    <div className="flex items-center justify-between gap-4 mb-3">
      <h3 className="font-semibold text-blu-logo">{titolo}</h3>
    </div>
  );

  /* Per PDF e immagini i grafici seguono TUTTI i filtri attivi (a schermo ogni grafico ignora il proprio filtro,
     per poter cliccare le altre barre; nell'esportazione invece deve valere ciò che c'è scritto nei filtri) */
  const esportaPerMese = MESI.map((mese, i) => {
    const doMese = base.filter((r) => Number(r.data!.slice(5, 7)) - 1 === i);
    const uscite = doMese.filter((r) => r.origine === 'Uscita di progetto').length;
    return { mese, attivita: doMese.length - uscite, uscite, totale: doMese.length };
  });
  const esportaPerTipo = (() => {
    const mappa = new Map<string, { attivita: number; uscite: number }>();
    for (const r of base) {
      const k = r.tipo ?? '—';
      const v = mappa.get(k) ?? { attivita: 0, uscite: 0 };
      if (r.origine === 'Uscita di progetto') v.uscite += 1; else v.attivita += 1;
      mappa.set(k, v);
    }
    return Array.from(mappa.entries())
      .map(([tipo, v]) => ({ tipo, ...v, totale: v.attivita + v.uscite }))
      .sort((a, b) => b.totale - a.totale || a.tipo.localeCompare(b.tipo, 'it'));
  })();
  const esportaPerProgetto = (() => {
    const nomi = new Map<number, string>();
    const conteggi = new Map<number, number>();
    for (const r of base) {
      if (r.origine !== 'Uscita di progetto' || r.id_progetto === null) continue;
      nomi.set(r.id_progetto, r.progetto ?? `Progetto #${r.id_progetto}`);
      conteggi.set(r.id_progetto, (conteggi.get(r.id_progetto) ?? 0) + 1);
    }
    return Array.from(conteggi.entries())
      .map(([id, n]) => ({ progetto: nomi.get(id) ?? `Progetto #${id}`, uscite: n }))
      .sort((a, b) => b.uscite - a.uscite || a.progetto.localeCompare(b.progetto, 'it'));
  })();

  const datiExport: DatiRendiconto = {
    anno: filtroAnno,
    filtri: [
      filtroOrigine !== 'tutte' ? `Origine: ${filtroOrigine}` : '',
      filtroTipo !== 'tutti' ? `Tipo: ${filtroTipo}` : '',
      mesiScelti.length > 0 ? `Mesi: ${mesiScelti.map((i) => MESI[i]).join(', ')}` : '',
      progettiScelti.length > 0
        ? `Progetto: ${perProgetto.filter((p) => progettiScelti.includes(p.id)).map((p) => p.progetto).join(', ')}`
        : '',
    ].filter(Boolean).join(' · '),
    riepilogo,
    perMese: esportaPerMese,
    perTipo: esportaPerTipo,
    perProgetto: esportaPerProgetto,
    presenze: presenze.map((p) => ({
      partecipante: p.partecipante, socio: p.socio, attivita: p.attivita, uscite: p.uscite, totale: p.totale,
    })),
    elenco: elenco.map((r) => ({
      data: formattaData(r.data),
      origine: r.origine,
      tipo: r.tipo ?? '',
      luogo: r.luogo ?? '',
      progetto: r.progetto ?? '',
      descrizione: r.descrizione ?? '',
      organizzatore: r.organizzatore ?? '',
      nPartecipanti: partecipantiRiga(r).length,
      partecipanti: partecipantiRiga(r).join('; '),
    })),
  };
  const etichettaMesi = mesiScelti.map((i) => MESI[i]).join(', ');
  const maxTipo = Math.max(...perTipo.map((t) => t.totale), 1);
  const apriRiga = (r: RigaUnificata) => {
    if (!onApri) return;
    if (r.origine === 'Attività') onApri('attivita', { tipo: 'attivita', id: String(r.id) });
    else if (r.id_progetto !== null) onApri('progetti', { tipo: 'progetto', id: String(r.id_progetto), tab: 'uscite' });
  };
  const etichettaProgetti = perProgetto
    .filter((p) => progettiScelti.includes(p.id))
    .map((p) => p.progetto)
    .join(', ');

  return (
    <div className="space-y-6">
      {/* Materiale in giro */}
      <MaterialeInGiro />

      {/* Filtri */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-blu-logo">Anno</label>
          <select value={filtroAnno} onChange={(e) => setFiltroAnno(e.target.value)} className={inputClass + ' !w-auto'}>
            {anni.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-blu-logo">Origine</label>
          <select value={filtroOrigine} onChange={(e) => setFiltroOrigine(e.target.value)} className={inputClass + ' !w-auto'}>
            <option value="tutte">Tutte</option>
            <option value="Attività">Attività singole</option>
            <option value="Uscita di progetto">Uscite di progetto</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-blu-logo">Tipo</label>
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={inputClass + ' !w-auto'}>
            <option value="tutti">Tutti</option>
            {tipi.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        {etichettaMesi && (
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-giallo-sfondo text-blu-logo text-xs font-semibold">
            Mesi: {etichettaMesi}
            <button onClick={() => setMesiScelti([])} className="hover:text-red-600 transition" title="Rimuovi filtro mesi">
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
        {etichettaProgetti && (
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-giallo-sfondo text-blu-logo text-xs font-semibold max-w-md">
            <span className="truncate">Progetto: {etichettaProgetti}</span>
            <button onClick={() => setProgettiScelti([])} className="hover:text-red-600 transition shrink-0" title="Rimuovi filtro progetti">
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
        <button
          onClick={azzeraFiltri}
          className="ml-auto px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-blu-logo text-sm font-semibold shadow-sm hover:bg-giallo-sfondo transition whitespace-nowrap"
        >
          Azzera filtri
        </button>
      </div>

      {/* Riepilogo */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {card('Totale attività e uscite', riepilogo.totale, BarChart3)}
        {card('Attività singole', riepilogo.attivita, CalendarRange)}
        {card('Uscite di progetto', riepilogo.uscite, Flag)}
        {card('Progetti con uscite', riepilogo.progetti, FolderKanban)}
        {card('Partecipazioni totali', riepilogo.partecipazioni, Users2)}
        {card('Soci diversi coinvolti', riepilogo.soci, UserCheck)}
        {card(`Soci attivi nel ${filtroAnno}`, riepilogo.sociAttivi, Users)}
        {card(`Ospiti esterni nel ${filtroAnno}`, riepilogo.ospiti, User)}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 italic">Clicca su mesi, tipi o progetti per filtrare.</p>
        <EsportaRendicontoButton dati={datiExport} />
      </div>

      <CalendarioPanoramica anno={Number(filtroAnno)} key={filtroAnno} righe={senzaMesi} previste={previste} onApriRiga={apriRiga} />

      {/* 1. Per mese */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        {intestazione('Attività per mese')}
        <div className="mb-2"><Legenda /></div>
        <div className="flex items-end gap-1.5 h-40 mb-2 px-1">
          {perMese.map((m, i) => {
            const selezionato = mesiScelti.includes(i);
            return (
              <div
                key={m.mese}
                className={`flex-1 flex flex-col items-center justify-end h-full cursor-pointer rounded-md ${selezionato ? 'bg-blu-logo/5 ring-1 ring-blu-logo/30' : 'hover:bg-slate-50'}`}
                onClick={() => toggleMese(i)}
              >
                <span className="text-[10px] font-semibold text-blu-logo mb-1">{m.totale > 0 ? m.totale : ''}</span>
                <div
                  className={`w-full flex flex-col-reverse rounded-t-lg border-b-0 ${BORDO_BARRA}`}
                  style={{ height: `${(m.totale / maxMese) * 100}%`, minHeight: m.totale > 0 ? 4 : 0 }}
                  title={`${MESI[i]}: ${m.attivita} attività singole, ${m.uscite} uscite di progetto`}
                >
                  <div className={BG_ATT} style={{ height: `${m.totale ? (m.attivita / m.totale) * 100 : 0}%` }} />
                  <div className={BG_USC} style={{ height: `${m.totale ? (m.uscite / m.totale) * 100 : 0}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-1.5 px-1 mb-4">
          {MESI.map((m, i) => (
            <span
              key={m}
              className={`flex-1 text-center text-[10px] rounded ${mesiScelti.includes(i) ? 'bg-giallo-sfondo font-semibold text-blu-logo' : 'text-slate-500'}`}
            >
              {m.slice(0, 3)}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between gap-4 mb-3">
          <h4 className="text-sm font-semibold text-blu-logo">Dettaglio mensile</h4>
          <EsportaCsvButton righe={perMese} colonne={colonneMese} nomePagina={`rendiconto_mese_${filtroAnno}`} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                <th className="py-2 pr-4 font-semibold">Mese</th>
                <th className="py-2 pr-4 font-semibold">Attività singole</th>
                <th className="py-2 pr-4 font-semibold">Uscite di progetto</th>
                <th className="py-2 font-semibold">Totale</th>
              </tr>
            </thead>
            <tbody>
              {perMese.map((m, i) => {
                const selezionato = mesiScelti.includes(i);
                return (
                  <tr
                    key={m.mese}
                    onClick={() => toggleMese(i)}
                    className={`border-b border-slate-100 last:border-0 cursor-pointer transition-colors ${
                      selezionato ? 'bg-giallo-sfondo' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 pr-4 text-blu-logo font-medium capitalize">{m.mese}</td>
                    <td className="py-2 pr-4 text-slate-700">{m.attivita || '—'}</td>
                    <td className="py-2 pr-4 text-slate-700">{m.uscite || '—'}</td>
                    <td className="py-2 font-semibold text-blu-logo">{m.totale || '—'}</td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50 font-semibold text-blu-logo">
                <td className="py-2 pr-4">Totale</td>
                <td className="py-2 pr-4">{perMese.reduce((s, m) => s + m.attivita, 0)}</td>
                <td className="py-2 pr-4">{perMese.reduce((s, m) => s + m.uscite, 0)}</td>
                <td className="py-2">{perMese.reduce((s, m) => s + m.totale, 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Per tipo */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3 className="font-semibold text-blu-logo">Per tipo</h3>
          <EsportaCsvButton righe={perTipo} colonne={colonneTipo} nomePagina={`rendiconto_tipo_${filtroAnno}`} />
        </div>
        {perTipo.length === 0 ? (
          <p className="text-sm text-slate-500">Nessuna attività o uscita nel periodo.</p>
        ) : (
          <>
            <div className="mb-3"><Legenda /></div>
            <div className="space-y-1">
              {(espanse.tipo ? perTipo : perTipo.slice(0, RIGHE_COMPATTE)).map((t) => {
                const selezionato = filtroTipo === t.tipo;
                return (
                  <div
                    key={t.tipo}
                    onClick={() => setFiltroTipo(selezionato ? 'tutti' : t.tipo)}
                    title={`${t.tipo}: ${t.attivita} attività singole, ${t.uscite} uscite di progetto`}
                    className={`flex items-center gap-3 py-1 px-2 rounded-lg cursor-pointer transition-colors ${
                      selezionato ? 'bg-giallo-sfondo' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-36 sm:w-56 shrink-0 text-sm text-blu-logo truncate text-right">{t.tipo}</span>
                    <div className="flex-1 min-w-0 flex items-center gap-2">
                      <div className={`flex h-5 rounded-lg ${BORDO_BARRA}`} style={{ width: `${(t.totale / maxTipo) * 88}%`, minWidth: 8 }}>
                        {t.attivita > 0 && <div className={`h-full ${BG_ATT}`} style={{ flex: t.attivita }} />}
                        {t.uscite > 0 && <div className={`h-full ${BG_USC}`} style={{ flex: t.uscite }} />}
                      </div>
                      <span className="text-sm font-bold text-blu-logo">{t.totale}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <MostraAltro totale={perTipo.length} espansa={!!espanse.tipo} onToggle={() => toggleEspansa('tipo')} />
          </>
        )}
      </section>

      {/* 3. Per progetto */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3 className="font-semibold text-blu-logo">Per progetto (solo uscite di progetto)</h3>
          <EsportaCsvButton righe={perProgetto} colonne={colonneProgetto} nomePagina={`rendiconto_progetto_${filtroAnno}`} />
        </div>
        {perProgetto.length === 0 ? (
          <p className="text-sm text-slate-500">Nessuna uscita di progetto nel periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-semibold">Progetto</th>
                  <th className="py-2 font-semibold">Uscite nel periodo</th>
                </tr>
              </thead>
              <tbody>
                {(espanse.progetto ? perProgetto : perProgetto.slice(0, RIGHE_COMPATTE)).map((p) => {
                  const selezionato = progettiScelti.includes(p.id);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => toggleProgetto(p.id)}
                      className={`border-b border-slate-100 last:border-0 cursor-pointer transition-colors ${
                        selezionato ? 'bg-giallo-sfondo' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 pr-4 text-blu-logo font-medium">{p.progetto}</td>
                      <td className="py-2 text-slate-700">{p.uscite}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <MostraAltro totale={perProgetto.length} espansa={!!espanse.progetto} onToggle={() => toggleEspansa('progetto')} />
      </section>

      {/* 4. Presenze */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3 className="font-semibold text-blu-logo">Presenze</h3>
          <EsportaCsvButton righe={presenze} colonne={colonnePresenze} nomePagina={`rendiconto_presenze_${filtroAnno}`} />
        </div>
        {presenze.length === 0 ? (
          <p className="text-sm text-slate-500">Nessuna partecipazione nel periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 mb-2">
              <span className="flex items-center gap-1.5"><span className="inline-block w-3.5 h-3.5 rounded bg-giallo-sfondo border border-blu-logo/30" />Socio</span>
              <span className="flex items-center gap-1.5"><span className="inline-block w-3.5 h-3.5 rounded border border-dashed border-slate-400 bg-slate-50" />Ospite esterno</span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-semibold">Partecipante</th>
                  <th className="py-2 pr-4 font-semibold">Partecipazioni totali</th>
                  <th className="py-2 pr-4 font-semibold">In attività singole</th>
                  <th className="py-2 font-semibold">In uscite di progetto</th>
                </tr>
              </thead>
              <tbody>
                {(espanse.presenze ? presenze : presenze.slice(0, RIGHE_COMPATTE)).map((p) => (
                  <tr key={p.chiave} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="py-2 pr-4">
                      {p.socio ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-giallo-sfondo border border-blu-logo/20 text-blu-logo font-medium">
                          <Users className="w-3 h-3" />{p.partecipante}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-600 italic">
                          <User className="w-3 h-3" />{p.partecipante}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-slate-700">{p.totale}</td>
                    <td className="py-2 pr-4 text-slate-700">{p.attivita || '—'}</td>
                    <td className="py-2 text-slate-700">{p.uscite || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <MostraAltro totale={presenze.length} espansa={!!espanse.presenze} onToggle={() => toggleEspansa('presenze')} />
      </section>

      {/* 5. Elenco completo */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3 className="font-semibold text-blu-logo">Elenco completo ({elenco.length})</h3>
          <EsportaCsvButton righe={elenco} colonne={colonneElenco} nomePagina={`rendiconto_elenco_${filtroAnno}`} />
        </div>
        {elenco.length === 0 ? (
          <p className="text-sm text-slate-500">Nessuna attività o uscita nel periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-semibold">Data</th>
                  <th className="py-2 pr-4 font-semibold">Origine</th>
                  <th className="py-2 pr-4 font-semibold">Tipo</th>
                  <th className="py-2 pr-4 font-semibold">Luogo</th>
                  <th className="py-2 pr-4 font-semibold">Progetto</th>
                  <th className="py-2 pr-4 font-semibold">Descrizione</th>
                  <th className="py-2 pr-4 font-semibold">Organizzatore</th>
                  <th className="py-2 pr-4 font-semibold">N. partecipanti</th>
                  <th className="py-2 font-semibold">Partecipanti</th>
                </tr>
              </thead>
              <tbody>
                {(espanse.elenco ? elenco : elenco.slice(0, RIGHE_COMPATTE)).map((r) => (
                  <tr
                    key={`${r.origine}-${r.id}`}
                    onClick={() => apriRiga(r)}
                    className="border-b border-slate-100 last:border-0 hover:bg-giallo-sfondo/60 cursor-pointer transition-colors"
                  >
                    <td className="py-2 pr-4 text-blu-logo font-medium whitespace-nowrap">{formattaData(r.data)}</td>
                    <td className="py-2 pr-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap text-blu-logo ${
                          r.origine === 'Uscita di progetto' ? CLASSE_USC : CLASSE_ATT
                        }`}
                      >
                        {r.origine}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-slate-700 max-w-[10rem] truncate" title={r.tipo ?? ''}>{r.tipo ?? '—'}</td>
                    <td className="py-2 pr-4 text-slate-700 max-w-[10rem] truncate" title={r.luogo ?? ''}>{r.luogo ?? '—'}</td>
                    <td className="py-2 pr-4 text-slate-700 max-w-[12rem] truncate" title={r.progetto ?? ''}>{r.progetto ?? '—'}</td>
                    <td className="py-2 pr-4 text-slate-700 max-w-[16rem] truncate" title={r.descrizione ?? ''}>{r.descrizione || '—'}</td>
                    <td className="py-2 pr-4 text-slate-700 max-w-[10rem] truncate" title={r.organizzatore ?? ''}>{r.organizzatore ?? '—'}</td>
                    <td className="py-2 pr-4 text-slate-700">{partecipantiRiga(r).length}</td>
                    <td className="py-2 text-slate-700 max-w-[16rem] truncate" title={partecipantiRiga(r).join('; ')}>{partecipantiRiga(r).join('; ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <MostraAltro totale={elenco.length} espansa={!!espanse.elenco} onToggle={() => toggleEspansa('elenco')} />
      </section>
    </div>
  );
}