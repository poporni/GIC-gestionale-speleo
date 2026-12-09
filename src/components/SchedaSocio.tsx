import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Mail,
  Phone,
  Pencil,
  Loader2,
  X,
  ShieldCheck,
  AlertCircle,
  Lock,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  UserX,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import { useConfigurazione } from '@/lib/ConfigurazioneContext';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';
import CambiaPasswordModal from '@/components/CambiaPasswordModal';
import PeriodiAttivita from '@/components/PeriodiAttivita';

export interface SocioScheda {
  id_socio: number;
  nome: string | null;
  cognome: string | null;
  label_socio: string | null;
  anno_di_associazione: number | null;
  attivo: boolean;
}

interface Riservati {
  email: string | null;
  numero_telefono: string | null;
  data_di_nascita: string | null;
}

interface RigaUnificata {
  origine: string;
  id: string;
  data: string | null;
  anno: number | null;
  tipo: string | null;
  luogo: string | null;
  id_progetto: string | null;
  progetto: string | null;
  organizzatore: string | null;
  soci_partecipanti: string[] | null;
}

interface ProgettoRiga {
  id_progetto: string;
  label_progetto: string | null;
  descrizione_progetto: string | null;
  tipo_progetto: string | null;
  anno_progetto: number | null;
  chiuso: boolean;
  organizzatore: string | null;
  soci_partecipanti: string[] | null;
}

type Ruolo = 'Partecipante' | 'Organizzatore' | 'Partecipante e organizzatore';

interface PartecipazioneRiga extends RigaUnificata {
  ruolo: Ruolo;
}
interface ProgettoConRuolo extends ProgettoRiga {
  ruolo: Ruolo;
}

interface SchedaSocioProps {
  socio: SocioScheda;
  /* Solo per l'admin: ruolo dell'utenza del socio (null = nessuna utenza). Per gli altri: undefined */
  ruoloUtenza?: 'utente' | 'admin' | null;
  onIndietro: () => void;
  /* Navigazione tra i soci dell'elenco (se non disponibile il bottone è disattivato) */
  posizione?: string;
  onPrecedente?: () => void;
  onSuccessivo?: () => void;
  /* Chiamata dopo il salvataggio dei dati riservati (per ricaricare l'elenco) */
  onRiservatiSalvati?: () => void;
  /* Solo admin: stesse azioni dell'elenco soci */
  azioniAdmin?: {
    onModifica: () => void;
    onUtenza: (mode: 'crea' | 'reimposta' | 'revoca') => void;
    onElimina: () => void;
    puoRevocare: boolean;
  };
  onApri: (tipo: 'attivita' | 'progetto', id: string, tab?: 'uscite' | 'materiale') => void;
}

const PAGINA = 1000;

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const chiave = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';
const selectClass =
  'px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition cursor-pointer';

const calcolaRuolo = (
  mia: string,
  organizzatore: string | null,
  partecipanti: string[] | null
): Ruolo | null => {
  const partecipa = (partecipanti ?? []).some((p) => chiave(p) === mia);
  const organizza = chiave(organizzatore) === mia;
  if (partecipa && organizza) return 'Partecipante e organizzatore';
  if (organizza) return 'Organizzatore';
  if (partecipa) return 'Partecipante';
  return null;
};

export default function SchedaSocio({ socio, ruoloUtenza, onIndietro, posizione, onPrecedente, onSuccessivo, onRiservatiSalvati, azioniAdmin, onApri }: SchedaSocioProps) {
  const { isAdmin, idSocio } = useRole();
  const isOwn = idSocio === socio.id_socio;
  const { config } = useConfigurazione();
  const vedeRiservati = isAdmin || isOwn;
  const vedeContatti = !vedeRiservati && config.contatti_soci_utenti;
  const mia = chiave(socio.label_socio);

  const [partecipazioni, setPartecipazioni] = useState<PartecipazioneRiga[]>([]);
  const [progetti, setProgetti] = useState<ProgettoConRuolo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  const [filtroAnno, setFiltroAnno] = useState('tutti');
  const [filtroOrigine, setFiltroOrigine] = useState('tutti');

  /* Dati riservati (solo admin o il socio stesso) */
  const [ris, setRis] = useState<Riservati | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Riservati>({ email: '', numero_telefono: '', data_di_nascita: '' });
  const [saving, setSaving] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const caricaRiservati = useCallback(async () => {
    if (!vedeRiservati) {
      if (!vedeContatti) { setRis(null); return; }
      const { data } = await supabase.rpc('contatti_socio', { p_id_socio: socio.id_socio });
      const riga = ((data ?? []) as { email: string | null; numero_telefono: string | null }[])[0];
      setRis(riga ? { email: riga.email, numero_telefono: riga.numero_telefono, data_di_nascita: null } : null);
      return;
    }
    const { data } = await supabase
      .from('soci_riservati')
      .select('email, numero_telefono, data_di_nascita')
      .eq('id_socio', socio.id_socio)
      .maybeSingle();
    setRis((data as Riservati | null) ?? null);
  }, [vedeRiservati, vedeContatti, socio.id_socio]);

  useEffect(() => { caricaRiservati(); }, [caricaRiservati]);

  /* Carica partecipazioni e progetti, poi filtra per questo socio (senza distinguere maiuscole/minuscole) */
  useEffect(() => {
    let annullato = false;
    const carica = async () => {
      setLoading(true);
      setErrore(null);

      const tutte: RigaUnificata[] = [];
      for (let from = 0; ; from += PAGINA) {
        const { data, error } = await supabase
          .from('attivita_unificate')
          .select('origine, id, data, anno, tipo, luogo, id_progetto, progetto, organizzatore, soci_partecipanti')
          .order('data', { ascending: false })
          .order('id')
          .range(from, from + PAGINA - 1);
        if (error) {
          if (!annullato) { setErrore(error.message); setLoading(false); }
          return;
        }
        const pag = (data ?? []) as RigaUnificata[];
        tutte.push(...pag);
        if (pag.length < PAGINA) break;
      }

      const { data: pr, error: errPr } = await supabase
        .from('progetti_v')
        .select('id_progetto, label_progetto, descrizione_progetto, tipo_progetto, anno_progetto, chiuso, organizzatore, soci_partecipanti')
        .limit(5000);
      if (errPr) {
        if (!annullato) { setErrore(errPr.message); setLoading(false); }
        return;
      }

      if (annullato) return;

      const mie: PartecipazioneRiga[] = [];
      for (const r of tutte) {
        const ruolo = calcolaRuolo(mia, r.organizzatore, r.soci_partecipanti);
        if (ruolo) mie.push({ ...r, ruolo });
      }
      const mieiProgetti: ProgettoConRuolo[] = [];
      for (const p of (pr ?? []) as ProgettoRiga[]) {
        const ruolo = calcolaRuolo(mia, p.organizzatore, p.soci_partecipanti);
        if (ruolo) mieiProgetti.push({ ...p, ruolo });
      }
      mieiProgetti.sort((a, b) => (b.anno_progetto ?? 0) - (a.anno_progetto ?? 0));

      setPartecipazioni(mie);
      setProgetti(mieiProgetti);
      setLoading(false);
    };
    carica();
    return () => { annullato = true; };
  }, [mia]);

  const anni = useMemo(() => {
    const set = new Set<string>();
    partecipazioni.forEach((p) => { if (p.data) set.add(p.data.slice(0, 4)); });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [partecipazioni]);

  const filtrate = useMemo(
    () =>
      partecipazioni.filter((p) => {
        if (filtroAnno !== 'tutti' && (p.data ?? '').slice(0, 4) !== filtroAnno) return false;
        if (filtroOrigine !== 'tutti' && p.origine !== filtroOrigine) return false;
        return true;
      }),
    [partecipazioni, filtroAnno, filtroOrigine]
  );

  const nAttivita = filtrate.filter((p) => p.origine === 'Attività').length;
  const nUscite = filtrate.length - nAttivita;

  const colonne: CsvColumn<PartecipazioneRiga>[] = useMemo(() => [
    { header: 'Data', value: (p) => fmtData(p.data) },
    { header: 'Voce', value: (p) => p.origine },
    { header: 'Tipo', value: (p) => p.tipo ?? '' },
    { header: 'Luogo', value: (p) => p.luogo ?? '' },
    { header: 'Progetto', value: (p) => p.progetto ?? '' },
    { header: 'Ruolo', value: (p) => p.ruolo },
  ], []);

  const apriModifica = () => {
    setForm({
      email: ris?.email ?? '',
      numero_telefono: ris?.numero_telefono ?? '',
      data_di_nascita: ris?.data_di_nascita ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const salvaRiservati = async () => {
    setFormError(null);
    setSaving(true);
    const { error } = await supabase.from('soci_riservati').upsert({
      id_socio: socio.id_socio,
      email: (form.email ?? '').trim() || null,
      numero_telefono: (form.numero_telefono ?? '').trim() || null,
      data_di_nascita: form.data_di_nascita || null,
    });
    setSaving(false);
    if (error) { setFormError(error.message); return; }
    setModalOpen(false);
    await caricaRiservati();
    onRiservatiSalvati?.();
  };

  const apriRiga = (p: PartecipazioneRiga) => {
    if (p.origine === 'Attività') onApri('attivita', p.id);
    else if (p.id_progetto) onApri('progetto', p.id_progetto, 'uscite');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onIndietro}
          className="flex items-center gap-2 text-sm font-medium text-blu-logo hover:gap-3 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          Indietro
        </button>
        {(onPrecedente || onSuccessivo) && (
          <div className="flex items-center gap-2">
            {posizione && <span className="text-xs text-slate-500">{posizione}</span>}
            <button
              onClick={onPrecedente}
              disabled={!onPrecedente}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <ChevronLeft className="w-4 h-4" />
              Precedente
            </button>
            <button
              onClick={onSuccessivo}
              disabled={!onSuccessivo}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Successivo
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Anagrafica */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-blu-logo">{socio.label_socio ?? '—'}</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {socio.anno_di_associazione ? `Socio dal ${socio.anno_di_associazione}` : 'Anno di associazione non indicato'}
            </p>
          </div>
          <span className={`inline-flex self-start px-2.5 py-1 rounded-lg text-xs font-semibold ${
            socio.attivo ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
          }`}>
            {socio.attivo ? 'Attivo' : 'Non attivo'}
          </span>
        </div>

        {azioniAdmin && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button
              onClick={azioniAdmin.onModifica}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition"
            >
              <Pencil className="w-4 h-4" />
              Modifica socio
            </button>
            {!ruoloUtenza ? (
              <button
                onClick={() => azioniAdmin.onUtenza('crea')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo transition"
              >
                <KeyRound className="w-4 h-4" />
                Crea utenza
              </button>
            ) : (
              <>
                <button
                  onClick={() => azioniAdmin.onUtenza('reimposta')}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo transition"
                >
                  <KeyRound className="w-4 h-4" />
                  Reimposta password
                </button>
                <button
                  onClick={() => azioniAdmin.onUtenza('revoca')}
                  disabled={!azioniAdmin.puoRevocare}
                  title={azioniAdmin.puoRevocare ? 'Revoca accesso' : 'Non puoi revocare il tuo stesso accesso'}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <UserX className="w-4 h-4" />
                  Revoca accesso
                </button>
              </>
            )}
            <button
              onClick={azioniAdmin.onElimina}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-red-600 hover:bg-red-50 transition"
            >
              <Trash2 className="w-4 h-4" />
              Elimina socio
            </button>
          </div>
        )}

        {isOwn && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button
              onClick={() => setPasswordOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-medium text-blu-logo hover:bg-giallo-sfondo transition"
            >
              <KeyRound className="w-4 h-4" />
              Cambia password
            </button>
          </div>
        )}

        {vedeContatti && (
          <div className="border-t border-slate-100 pt-4 space-y-2">
            <p className="text-sm font-semibold text-blu-logo flex items-center gap-2">
              <Mail className="w-4 h-4" />
              Contatti
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div className="min-w-0 break-words">
                <span className="text-slate-400">Email:</span>{' '}
                {ris?.email ? (
                  <a href={`mailto:${ris.email}`} className="inline-flex items-center gap-1.5 text-blu-logo hover:underline">{ris.email}</a>
                ) : <span className="text-slate-700">—</span>}
              </div>
              <div>
                <span className="text-slate-400">Telefono:</span>{' '}
                {ris?.numero_telefono ? (
                  <a href={`tel:${ris.numero_telefono}`} className="inline-flex items-center gap-1.5 text-blu-logo hover:underline">{ris.numero_telefono}</a>
                ) : <span className="text-slate-700">—</span>}
              </div>
            </div>
          </div>
        )}

        {vedeRiservati && (
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-blu-logo flex items-center gap-2">
                <Lock className="w-4 h-4" />
                Dati riservati
                <span className="text-xs font-normal text-slate-500">
                  {isOwn && !isAdmin ? '(visibili solo a te e agli admin)' : '(visibili solo al socio e agli admin)'}
                </span>
              </p>
              <button
                onClick={azioniAdmin ? azioniAdmin.onModifica : apriModifica}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
              >
                <Pencil className="w-4 h-4" />
                Modifica
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2 text-sm">
              <div className="min-w-0 break-words">
                <span className="text-slate-400">Email:</span>{' '}
                {ris?.email ? (
                  <a href={`mailto:${ris.email}`} className="inline-flex items-center gap-1.5 text-blu-logo hover:underline">
                    <Mail className="w-4 h-4 text-slate-400" />
                    {ris.email}
                  </a>
                ) : <span className="text-slate-700">—</span>}
              </div>
              <div>
                <span className="text-slate-400">Telefono:</span>{' '}
                {ris?.numero_telefono ? (
                  <a href={`tel:${ris.numero_telefono}`} className="inline-flex items-center gap-1.5 text-blu-logo hover:underline">
                    <Phone className="w-4 h-4 text-slate-400" />
                    {ris.numero_telefono}
                  </a>
                ) : <span className="text-slate-700">—</span>}
              </div>
              <div>
                <span className="text-slate-400">Data di nascita:</span>{' '}
                <span className="text-slate-700">{fmtData(ris?.data_di_nascita ?? null)}</span>
              </div>
              {isAdmin && (
                <div>
                  <span className="text-slate-400">Utenza:</span>{' '}
                  {ruoloUtenza ? (
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold ${
                      ruoloUtenza === 'admin' ? 'bg-blu-logo text-white' : 'bg-emerald-50 text-emerald-700'
                    }`}>
                      {ruoloUtenza === 'admin' && <ShieldCheck className="w-3.5 h-3.5" />}
                      {ruoloUtenza === 'admin' ? 'Admin' : 'Utente'}
                    </span>
                  ) : (
                    <span className="text-slate-700">Nessuna</span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <PeriodiAttivita idSocio={socio.id_socio} attivo={socio.attivo} isAdmin={isAdmin} />

      {errore && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Errore nel caricamento</p>
            <p className="mt-0.5">{errore}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-blu-logo" /></div>
      ) : (
        <>
          {/* Numeri riassuntivi */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { etichetta: 'Partecipazioni', valore: filtrate.length },
              { etichetta: 'Attività', valore: nAttivita },
              { etichetta: 'Uscite di progetto', valore: nUscite },
              { etichetta: 'Progetti', valore: progetti.length },
            ].map((t) => (
              <div key={t.etichetta} className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3">
                <p className="text-2xl font-bold text-blu-logo">{t.valore}</p>
                <p className="text-xs text-slate-500 mt-0.5">{t.etichetta}</p>
              </div>
            ))}
          </div>
          {(filtroAnno !== 'tutti' || filtroOrigine !== 'tutti') && (
            <p className="text-xs text-slate-500 -mt-2">
              Partecipazioni, attività e uscite tengono conto dei filtri scelti sotto; i progetti sono sempre tutti.
            </p>
          )}

          {/* Progetti */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <h3 className="font-semibold text-blu-logo mb-3">Progetti</h3>
            {progetti.length === 0 ? (
              <p className="text-sm text-slate-500">Nessun progetto.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-4 font-semibold">Progetto</th>
                      <th className="py-2 pr-4 font-semibold">Tipo</th>
                      <th className="py-2 pr-4 font-semibold">Anno</th>
                      <th className="py-2 pr-4 font-semibold">Ruolo</th>
                      <th className="py-2 font-semibold">Stato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {progetti.map((p) => (
                      <tr
                        key={p.id_progetto}
                        onClick={() => onApri('progetto', p.id_progetto, 'uscite')}
                        className="border-b border-slate-100 last:border-0 hover:bg-giallo-sfondo/60 cursor-pointer transition"
                      >
                        <td className="py-2 pr-4 text-blu-logo font-medium">{p.descrizione_progetto ?? p.label_progetto ?? p.id_progetto}</td>
                        <td className="py-2 pr-4 text-slate-600 whitespace-nowrap">{p.tipo_progetto ?? '—'}</td>
                        <td className="py-2 pr-4 text-slate-600">{p.anno_progetto ?? '—'}</td>
                        <td className="py-2 pr-4 text-slate-600 whitespace-nowrap">{p.ruolo}</td>
                        <td className="py-2 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-semibold ${
                            p.chiuso ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {p.chiuso ? 'Chiuso' : 'Aperto'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Partecipazioni */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold text-blu-logo">Attività e uscite di progetto</h3>
              <div className="flex flex-wrap gap-2 items-center">
                <select value={filtroAnno} onChange={(e) => setFiltroAnno(e.target.value)} className={selectClass}>
                  <option value="tutti">Tutti gli anni</option>
                  {anni.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
                <select value={filtroOrigine} onChange={(e) => setFiltroOrigine(e.target.value)} className={selectClass}>
                  <option value="tutti">Tutte le voci</option>
                  <option value="Attività">Solo attività</option>
                  <option value="Uscita di progetto">Solo uscite di progetto</option>
                </select>
                <EsportaCsvButton
                  righe={filtrate}
                  colonne={colonne}
                  nomePagina={`partecipazioni_${(socio.cognome ?? 'socio').replace(/\s+/g, '_')}`}
                  disabled={filtrate.length === 0}
                />
              </div>
            </div>

            {filtrate.length === 0 ? (
              <p className="text-sm text-slate-500">Nessuna partecipazione trovata.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-4 font-semibold">Data</th>
                      <th className="py-2 pr-4 font-semibold">Voce</th>
                      <th className="py-2 pr-4 font-semibold">Tipo</th>
                      <th className="py-2 pr-4 font-semibold">Luogo</th>
                      <th className="py-2 pr-4 font-semibold">Progetto</th>
                      <th className="py-2 font-semibold">Ruolo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrate.map((p) => (
                      <tr
                        key={`${p.origine}-${p.id}`}
                        onClick={() => apriRiga(p)}
                        className="border-b border-slate-100 last:border-0 hover:bg-giallo-sfondo/60 cursor-pointer transition"
                      >
                        <td className="py-2 pr-4 text-blu-logo font-medium whitespace-nowrap">{fmtData(p.data)}</td>
                        <td className="py-2 pr-4 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            p.origine === 'Attività' ? 'bg-blu-sfondo text-blu-logo' : 'bg-giallo-sfondo text-blu-logo'
                          }`}>
                            {p.origine}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-slate-600 whitespace-nowrap">{p.tipo ?? '—'}</td>
                        <td className="py-2 pr-4 text-slate-600">{p.luogo ?? '—'}</td>
                        <td className="py-2 pr-4 text-slate-600">{p.progetto ?? '—'}</td>
                        <td className="py-2 text-slate-600 whitespace-nowrap">{p.ruolo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {isOwn && (
        <CambiaPasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      )}

      {/* Modifica dati riservati */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-2 sm:my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">Modifica dati riservati</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-5 space-y-4">
              <div>
                <label className={labelClass}>Email</label>
                <input
                  type="email"
                  value={form.email ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Numero di telefono</label>
                <input
                  type="tel"
                  value={form.numero_telefono ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, numero_telefono: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Data di nascita</label>
                <input
                  type="date"
                  value={form.data_di_nascita ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, data_di_nascita: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <p className="text-xs text-slate-500">
                Questi dati sono visibili solo al socio e agli admin. L'email qui indicata non cambia l'email usata per accedere.
              </p>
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
                onClick={salvaRiservati}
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
    </div>
  );
}