import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Search, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { MaterialeV } from '@/lib/types';
import { CFG_DEST, type TipoDest, type TrasferimentoMateriale } from '@/lib/materiale';
import RigaMaterialeModal, { type RigaMovimento } from '@/components/RigaMaterialeModal';
import SocioSelect from '@/components/SocioSelect';

interface WizardMovimentaProps {
  open: boolean;
  articolo: MaterialeV;
  onClose: () => void;
  onSaved: () => void;
}

interface DestinazioneOption {
  id: string;
  etichetta: string;
  inGiro: number;
  chiuso?: boolean;
}

type TipoScelto = TipoDest;

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';

/* Trasferimenti di un progetto o di un'attività, con l'etichetta del socio che preleva e del magazziniere */
async function caricaTrasferimenti(dest: TipoScelto, idPadre: string): Promise<(TrasferimentoMateriale & { magazziniere: string | null })[]> {
  const cfg = CFG_DEST[dest];
  const [trasfRes, magRes] = await Promise.all([
    supabase.from(cfg.tabTrasf).select(`${cfg.colIdTrasf}, id_socio, id_magazziniere, soci(label_socio)`).eq(cfg.colPadre, idPadre),
    supabase.from('magazzinieri_v').select('id_magazziniere, label_magazziniere'),
  ]);
  if (trasfRes.error) throw new Error(trasfRes.error.message);
  const etichetteMag = new Map<number, string>();
  for (const m of (magRes.data ?? []) as { id_magazziniere: number; label_magazziniere: string | null }[]) {
    etichetteMag.set(m.id_magazziniere, m.label_magazziniere ?? String(m.id_magazziniere));
  }
  return ((trasfRes.data ?? []) as unknown as Record<string, unknown>[]).map((t) => {
    const socRaw = t.soci as { label_socio: string | null } | { label_socio: string | null }[] | null;
    const soc = Array.isArray(socRaw) ? socRaw[0] : socRaw;
    const idMag = (t.id_magazziniere as number | null) ?? null;
    return {
      id: String(t[cfg.colIdTrasf]),
      id_socio: (t.id_socio as number | null) ?? null,
      id_magazziniere: idMag,
      etichetta: soc?.label_socio ?? 'Socio',
      magazziniere: idMag != null ? etichetteMag.get(idMag) ?? null : null,
    };
  });
}

function normalizzaRighe(dest: TipoScelto, rows: Record<string, unknown>[] | null): RigaMovimento[] {
  const cfg = CFG_DEST[dest];
  return (rows ?? []).map((r) => ({
    id: String(r[cfg.colIdDett]),
    data_trasferimento_materiale: r.data_trasferimento_materiale as string | null,
    ingresso_uscita: r.ingresso_uscita as 'Consegna' | 'Riconsegna',
    codice_articolo: r.codice_articolo as string | null,
    pezzi_consegnati: r.pezzi_consegnati as number | null,
    pezzi_restituiti: r.pezzi_restituiti as number | null,
    numero_per_in_giro: r.numero_per_in_giro as number | null,
    id_trasferimento: r[cfg.colIdTrasf] as string | null,
  }));
}

/* Movimenti della destinazione scelta e tutti i suoi trasferimenti
   (il saldo "in giro" si calcola a livello di progetto o di attività) */
async function caricaDatiDestinazione(
  dest: TipoScelto,
  idDest: string
): Promise<{ righe: RigaMovimento[]; menu: (TrasferimentoMateriale & { magazziniere: string | null })[] }> {
  const cfg = CFG_DEST[dest];
  const menu = await caricaTrasferimenti(dest, idDest);
  const ids = menu.map((t) => t.id);
  if (ids.length === 0) return { righe: [], menu };

  const { data, error } = await supabase.from(cfg.tabDett).select('*').in(cfg.colIdTrasf, ids);
  if (error) throw new Error(error.message);
  return { righe: normalizzaRighe(dest, data as Record<string, unknown>[] | null), menu };
}

export default function WizardMovimenta({ open, articolo, onClose, onSaved }: WizardMovimentaProps) {
  /* Stato procedura */
  const [tipo, setTipo] = useState<'Consegna' | 'Riconsegna' | null>(null);
  const [destScelto, setDestScelto] = useState<TipoScelto | null>(null);
  const [step, setStep] = useState(1);
  const [errore, setErrore] = useState<string | null>(null);

  /* Dati per i menu */
  const [attivita, setAttivita] = useState<{ id_attivita: string; label_attivita: string | null; data_attivita: string | null }[]>([]);
  const [progetti, setProgetti] = useState<{ id_progetto: string; label_progetto: string | null; descrizione_progetto: string | null; chiuso: boolean | null }[]>([]);
  const [inGiroMappa, setInGiroMappa] = useState<Map<string, number>>(new Map());

  /* Menu destinazione */
  const [searchDest, setSearchDest] = useState('');
  const [mostraChiusi, setMostraChiusi] = useState(false);
  /* Attività o progetto scelto al passo 3 */
  const [idDestinazione, setIdDestinazione] = useState<string | null>(null);

  /* Passo 4: trasferimento progetto per la consegna */
  const [trasferimenti, setTrasferimenti] = useState<(TrasferimentoMateriale & { magazziniere: string | null })[]>([]);
  const [idTrasferimento, setIdTrasferimento] = useState<string | 'nuovo' | null>(null);
  const [idMagazziniere, setIdMagazziniere] = useState<number | null>(null);
  const [idSocioNuovo, setIdSocioNuovo] = useState<number | null>(null);
  const [magazzinieri, setMagazzinieri] = useState<{ id_magazziniere: number; label_magazziniere: string | null }[]>([]);

  /* Dati passati a RigaMaterialeModal */
  const [movimentiDest, setMovimentiDest] = useState<RigaMovimento[]>([]);
  const [trasfMenu, setTrasfMenu] = useState<TrasferimentoMateriale[]>([]);
  /* Destinazione effettiva per il modulo: attività, oppure (consegna su progetto) il trasferimento scelto o creato */
  const [idPerModulo, setIdPerModulo] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingDest, setLoadingDest] = useState(false);

  /* Trasferimento creato in questa procedura: se il modulo viene chiuso senza salvare, viene eliminato */
  const trasfCreatoRef = useRef<string | null>(null);
  const salvatoRef = useRef(false);

  const codice = articolo.codice_articolo;

  useEffect(() => {
    if (!open) return;
    setTipo(null);
    setDestScelto(null);
    setStep(1);
    setErrore(null);
    setSearchDest('');
    setMostraChiusi(false);
    setIdDestinazione(null);
    setIdTrasferimento(null);
    setIdMagazziniere(null);
    setIdSocioNuovo(null);
    setMovimentiDest([]);
    setTrasfMenu([]);
    setIdPerModulo(null);
    trasfCreatoRef.current = null;
    salvatoRef.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    supabase
      .from('attivita_v')
      .select('id_attivita, label_attivita, data_attivita')
      .order('data_attivita', { ascending: false })
      .then(({ data }) => setAttivita((data ?? []) as { id_attivita: string; label_attivita: string | null; data_attivita: string | null }[]));
    supabase
      .from('progetti_v')
      .select('id_progetto, label_progetto, descrizione_progetto, chiuso')
      .then(({ data }) => setProgetti((data ?? []) as { id_progetto: string; label_progetto: string | null; descrizione_progetto: string | null; chiuso: boolean | null }[]));
    supabase
      .from('magazzinieri_v')
      .select('id_magazziniere, label_magazziniere')
      .eq('attivo', true)
      .then(({ data }) =>
        setMagazzinieri(((data ?? []) as { id_magazziniere: number; label_magazziniere: string | null }[]).sort((a, b) => (a.label_magazziniere ?? '').localeCompare(b.label_magazziniere ?? '', 'it', { sensitivity: 'base' })))
      );
  }, [open]);

  /* In giro dell'articolo per ogni attività e progetto (dalla vista unificata) */
  useEffect(() => {
    if (!open) return;
    supabase
      .from('trasferimenti_unificati')
      .select('destinazione_tipo, id_destinazione, numero_per_in_giro')
      .eq('codice_articolo', codice)
      .then(({ data }) => {
        const mappa = new Map<string, number>();
        for (const r of (data ?? []) as { destinazione_tipo: string; id_destinazione: string; numero_per_in_giro: number | null }[]) {
          const k = `${r.destinazione_tipo}-${r.id_destinazione}`;
          mappa.set(k, (mappa.get(k) ?? 0) + (r.numero_per_in_giro ?? 0));
        }
        setInGiroMappa(mappa);
      });
  }, [open, codice]);

  const giroAttivita = (id: string) => inGiroMappa.get(`Attività-${id}`) ?? 0;
  const giroProgetto = (id: string) => inGiroMappa.get(`Progetto-${id}`) ?? 0;

  /* Opzioni del passo 3 (le destinazioni sono sempre attività o progetti) */
  const opzioniDestinazione: DestinazioneOption[] = useMemo(() => {
    if (tipo === 'Consegna') {
      if (destScelto === 'attivita') {
        return attivita.map((a) => ({ id: a.id_attivita, etichetta: a.label_attivita ?? a.id_attivita, inGiro: giroAttivita(a.id_attivita) }));
      }
      return progetti
        .filter((p) => mostraChiusi || !p.chiuso)
        .map((p) => ({ id: p.id_progetto, etichetta: p.label_progetto ?? p.descrizione_progetto ?? p.id_progetto, inGiro: giroProgetto(p.id_progetto), chiuso: !!p.chiuso }));
    }
    /* Riconsegna: solo destinazioni con questo articolo ancora in giro (chiusi inclusi) */
    if (destScelto === 'attivita') {
      return attivita
        .map((a) => ({ id: a.id_attivita, etichetta: a.label_attivita ?? a.id_attivita, inGiro: giroAttivita(a.id_attivita) }))
        .filter((o) => o.inGiro > 0);
    }
    return progetti
      .map((p) => ({ id: p.id_progetto, etichetta: p.label_progetto ?? p.descrizione_progetto ?? p.id_progetto, inGiro: giroProgetto(p.id_progetto) }))
      .filter((o) => o.inGiro > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, destScelto, attivita, progetti, mostraChiusi, inGiroMappa]);

  const opzioniFiltrate = useMemo(() => {
    const q = searchDest.trim().toLowerCase();
    if (!q) return opzioniDestinazione;
    return opzioniDestinazione.filter((o) => o.etichetta.toLowerCase().includes(q));
  }, [opzioniDestinazione, searchDest]);

  /* Passo 4 (solo consegna su progetto): trasferimenti esistenti del progetto scelto */
  useEffect(() => {
    if (step !== 4 || !destScelto || !idDestinazione) return;
    let attivo = true;
    caricaTrasferimenti(destScelto, idDestinazione)
      .then((r) => { if (attivo) setTrasferimenti(r); })
      .catch((e: unknown) => { if (attivo) setErrore(e instanceof Error ? e.message : 'Errore nel caricamento dei trasferimenti.'); });
    return () => { attivo = false; };
  }, [step, destScelto, idDestinazione]);

  /* Apre RigaMaterialeModal.
     idDest = attività o progetto scelto al passo 3 (passato esplicitamente, non letto dallo stato).
     trasfScelto = solo consegna su progetto: id di un trasferimento esistente oppure 'nuovo'.
     Riconsegna su progetto: il modulo sceglie il trasferimento in "Materiale in carico a". */
  const apriModulo = async (idDest: string, trasfScelto?: string | 'nuovo' | null): Promise<void> => {
    if (!tipo || !destScelto) return;
    setLoadingDest(true);
    setErrore(null);
    try {
      let idModulo: string | null = idDest;

      if (tipo === 'Consegna') {
        if (trasfScelto === 'nuovo') {
          if (!idSocioNuovo) throw new Error('Seleziona il socio che preleva.');
          if (trasfCreatoRef.current) {
            idModulo = trasfCreatoRef.current;
          } else {
            const cfgDest = CFG_DEST[destScelto];
            const { data: nuovo, error: errNuovo } = await supabase
              .from(cfgDest.tabTrasf)
              .insert({ [cfgDest.colPadre]: idDest, id_magazziniere: idMagazziniere, id_socio: idSocioNuovo })
              .select(cfgDest.colIdTrasf)
              .maybeSingle();
            if (errNuovo || !nuovo) throw new Error(errNuovo?.message ?? 'Creazione del trasferimento non riuscita.');
            const nuovoId = String((nuovo as unknown as Record<string, unknown>)[cfgDest.colIdTrasf]);
            trasfCreatoRef.current = nuovoId;
            idModulo = nuovoId;
          }
        } else if (trasfScelto) {
          idModulo = trasfScelto;
        } else {
          throw new Error('Scegli un trasferimento.');
        }
      }

      const { righe, menu } = await caricaDatiDestinazione(destScelto, idDest);
      setMovimentiDest(righe);
      setTrasfMenu(menu);
      setIdPerModulo(idModulo);
      salvatoRef.current = false;
      setModalOpen(true);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : 'Errore imprevisto.');
    } finally {
      setLoadingDest(false);
    }
  };

  /* Dopo un errore di salvataggio nel modulo: ricarica solo i dati mostrati (non crea né apre nulla) */
  const ricaricaDati = async (): Promise<void> => {
    if (!destScelto || !idDestinazione) return;
    try {
      const { righe, menu } = await caricaDatiDestinazione(destScelto, idDestinazione);
      setMovimentiDest(righe);
      setTrasfMenu(menu);
    } catch {
      /* il modulo mostra già l'errore del salvataggio */
    }
  };

  /* Chiusura del modulo: se era stato creato un nuovo trasferimento e non è stato salvato nulla, lo elimina */
  const chiudiModulo = async (): Promise<void> => {
    setModalOpen(false);
    const creato = trasfCreatoRef.current;
    if (creato && !salvatoRef.current) {
      trasfCreatoRef.current = null;
      if (destScelto) {
        await supabase.from(CFG_DEST[destScelto].tabTrasf).delete().eq(CFG_DEST[destScelto].colIdTrasf, creato);
      }
    }
  };

  if (!open) return null;

  const titoloStep =
    step === 1
      ? 'Consegna o riconsegna?'
      : step === 2
        ? 'Su cosa vuoi movimentare?'
        : step === 3
          ? 'Scegli la destinazione'
          : 'Trasferimento (socio che preleva e magazziniere)';

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-2 sm:my-8">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
            <h2 className="font-semibold text-blu-logo">
              Movimenta su attività/progetto
              <span className="block text-xs font-normal text-slate-500 mt-0.5">{articolo.label_articolo ?? codice} · passo {step} di {step === 4 ? 4 : 3}</span>
            </h2>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 sm:px-6 py-5 space-y-4">
            <p className="text-sm font-medium text-blu-logo">{titoloStep}</p>

            {errore && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {errore}
              </div>
            )}

            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['Consegna', 'Riconsegna'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => {
                      setTipo(t);
                      setDestScelto(null);
                      setIdDestinazione(null);
                      setErrore(null);
                      setStep(2);
                    }}
                    disabled={t === 'Riconsegna' && articolo.in_giro <= 0}
                    className={`flex flex-col items-center gap-2 py-8 rounded-2xl border-2 text-base font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                      tipo === t
                        ? 'border-blu-logo bg-giallo-sfondo/60 text-blu-logo'
                        : 'border-slate-200 text-slate-600 hover:border-blu-logo/40 hover:bg-giallo-sfondo/30'
                    }`}
                  >
                    <span className="text-2xl">{t === 'Consegna' ? '→' : '←'}</span>
                    {t}
                  </button>
                ))}
              </div>
            )}

            {step === 1 && articolo.in_giro <= 0 && (
              <p className="text-sm text-slate-500">Questo articolo non è in giro: non c'è nulla da riconsegnare.</p>
            )}

            {step === 2 && tipo && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Per la riconsegna: solo i tipi con ancora materiale in giro */}
                  {(
                    [
                      { key: 'attivita' as const, label: 'Attività', disabilitato: tipo === 'Riconsegna' && !attivita.some((a) => giroAttivita(a.id_attivita) > 0) },
                      { key: 'progetto' as const, label: 'Progetto', disabilitato: tipo === 'Riconsegna' && !progetti.some((p) => giroProgetto(p.id_progetto) > 0) },
                    ]
                  ).map((d) => (
                    <button
                      key={d.key}
                      onClick={() => {
                        setDestScelto(d.key);
                        setIdDestinazione(null);
                        setSearchDest('');
                        setMostraChiusi(false);
                        setErrore(null);
                        setStep(3);
                      }}
                      disabled={d.disabilitato}
                      className={`flex flex-col items-center gap-2 py-8 rounded-2xl border-2 text-base font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                        destScelto === d.key
                          ? 'border-blu-logo bg-giallo-sfondo/60 text-blu-logo'
                          : 'border-slate-200 text-slate-600 hover:border-blu-logo/40 hover:bg-giallo-sfondo/30'
                      }`}
                    >
                      {d.label}
                      {tipo === 'Riconsegna' && !d.disabilitato && (
                        <span className="text-xs font-normal text-slate-500">con questo articolo in giro</span>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                {tipo === 'Consegna' && destScelto === 'progetto' && (
                  <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={mostraChiusi}
                      onChange={(e) => setMostraChiusi(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 accent-blu-logo cursor-pointer"
                    />
                    Mostra anche chiusi
                  </label>
                )}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchDest}
                    onChange={(e) => setSearchDest(e.target.value)}
                    placeholder="Cerca…"
                    className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
                  />
                </div>
                <ul className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {opzioniFiltrate.length === 0 && (
                    <li className="px-4 py-3 text-sm text-slate-400">Nessun risultato.</li>
                  )}
                  {opzioniFiltrate.map((o) => (
                    <li key={o.id}>
                      <button
                        disabled={loadingDest}
                        onClick={() => {
                          setIdDestinazione(o.id);
                          if (tipo === 'Consegna') {
                            setIdTrasferimento(null);
                            setErrore(null);
                            setStep(4);
                          } else {
                            /* l'id viene passato esplicitamente: lo stato non è ancora aggiornato */
                            void apriModulo(o.id);
                          }
                        }}
                        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-left hover:bg-giallo-sfondo transition disabled:opacity-60"
                      >
                        <span className="text-slate-800 truncate">{o.etichetta}{o.chiuso ? ' (chiuso)' : ''}</span>
                        {tipo === 'Riconsegna' && (
                          <span className="text-xs text-slate-500 whitespace-nowrap">in giro qui: {o.inGiro}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {step === 4 && tipo === 'Consegna' && destScelto && (
              <>
                <div className="space-y-1">
                  {trasferimenti.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { setIdTrasferimento(t.id); }}
                      className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-sm text-left transition ${
                        idTrasferimento === t.id
                          ? 'border-blu-logo bg-giallo-sfondo/60 font-medium text-blu-logo'
                          : 'border-slate-200 text-slate-700 hover:bg-giallo-sfondo/30'
                      }`}
                    >
                      <span>{t.etichetta}<span className="text-slate-400 font-normal"> · magazziniere: {t.magazziniere ?? '—'}</span></span>
                    </button>
                  ))}
                  <button
                    onClick={() => { setIdTrasferimento('nuovo'); }}
                    className={`w-full flex items-center px-4 py-2.5 rounded-xl border text-sm font-medium transition ${
                      idTrasferimento === 'nuovo'
                        ? 'border-blu-logo bg-giallo-sfondo/60 text-blu-logo'
                        : 'border-slate-200 text-slate-700 hover:bg-giallo-sfondo/30'
                    }`}
                  >
                    Nuovo trasferimento
                  </button>
                </div>

                {idTrasferimento === 'nuovo' && (
                  <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
                    <div>
                      <label className="block text-sm font-medium text-blu-logo mb-1.5">Magazziniere</label>
                      <select
                        value={idMagazziniere ?? ''}
                        onChange={(e) => setIdMagazziniere(e.target.value === '' ? null : Number(e.target.value))}
                        className={inputClass + ' cursor-pointer'}
                      >
                        <option value="">Nessuno</option>
                        {magazzinieri.map((m) => (
                          <option key={m.id_magazziniere} value={m.id_magazziniere}>{m.label_magazziniere ?? m.id_magazziniere}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-blu-logo mb-1.5">
                        Socio che preleva <span className="text-red-500">*</span>
                      </label>
                      <SocioSelect value={idSocioNuovo} onChange={(v) => setIdSocioNuovo(v)} />
                    </div>
                  </div>
                )}

                <div className="flex justify-between gap-2 pt-2">
                  <button
                    onClick={() => { setStep(3); setIdTrasferimento(null); setErrore(null); }}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Indietro
                  </button>
                  <button
                    onClick={() => { if (idDestinazione) void apriModulo(idDestinazione, idTrasferimento); }}
                    disabled={!idDestinazione || !idTrasferimento || (idTrasferimento === 'nuovo' && !idSocioNuovo) || loadingDest}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
                  >
                    {loadingDest ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                    Continua
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <RigaMaterialeModal
        open={modalOpen}
        tipoDestinazione={destScelto ?? 'progetto'}
        idPadre={idDestinazione}
        idDestinazione={tipo === 'Riconsegna' ? null : idPerModulo}
        movimentiDestinazione={movimentiDest}
        trasferimenti={trasfMenu}
        trasferimentoCorrente={tipo === 'Consegna' ? idPerModulo : undefined}
        articoloFisso={codice}
        tipoIniziale={tipo ?? undefined}
        bloccaScelta
        onClose={() => { void chiudiModulo(); }}
        onSaved={() => { salvatoRef.current = true; onSaved(); }}
        onRicarica={() => { void ricaricaDati(); }}
      />
    </>
  );
}
