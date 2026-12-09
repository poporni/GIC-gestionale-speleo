import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { ChevronDown, Loader2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { MaterialeV } from '@/lib/types';
import { calcolaInGiroDestinazione, CFG_DEST, type TipoDest, type TrasferimentoMateriale } from '@/lib/materiale';
import { confrontaTesto } from '@/lib/ordinamento';

export type TipoDestinazioneMateriale = TipoDest;

/* Riga di movimento normalizzata: id è id_dettaglio_attivita oppure id_dettaglio_progetto.
   Ogni riga porta il trasferimento (socio + magazziniere) a cui appartiene. */
export interface RigaMovimento {
  id: string;
  data_trasferimento_materiale: string | null;
  ingresso_uscita: 'Consegna' | 'Riconsegna';
  codice_articolo: string | null;
  pezzi_consegnati: number | null;
  pezzi_restituiti: number | null;
  numero_per_in_giro: number | null;
  id_trasferimento?: string | null;
}

export interface RigaMovimentoInitial {
  id?: string;
  data_trasferimento_materiale?: string | null;
  ingresso_uscita?: 'Consegna' | 'Riconsegna';
  codice_articolo?: string | null;
  pezzi_consegnati?: number | null;
  pezzi_restituiti?: number | null;
}

interface RigaMaterialeModalProps {
  open: boolean;
  tipoDestinazione: TipoDestinazioneMateriale;
  /* Trasferimento in cui registrare il movimento (null = lo sceglie il modulo, per le riconsegne) */
  idDestinazione: string | null;
  /* Progetto o attività a cui appartengono i trasferimenti (serve per creare un trasferimento nuovo) */
  idPadre: string | null;
  /* Tutti i movimenti della destinazione (tutte le righe del progetto o dell'attività) */
  movimentiDestinazione: RigaMovimento[];
  /* Trasferimenti del progetto o dell'attività */
  trasferimenti?: TrasferimentoMateriale[];
  /* Trasferimento dentro cui il modulo è stato aperto */
  trasferimentoCorrente?: string | null;
  /* Articolo già scelto fuori dal modulo (es. pulsante "Riconsegna" del riepilogo) */
  articoloFisso?: string | null;
  /* Blocca la scelta di tipo e articolo (procedura guidata da Magazzino) */
  bloccaScelta?: boolean;
  /* Tipo di movimento già scelto fuori dal modulo (es. procedura guidata da Magazzino) */
  tipoIniziale?: 'Consegna' | 'Riconsegna';
  /* Valori iniziali per la modifica (assente = nuova riga) */
  initial?: RigaMovimentoInitial | null;
  onClose: () => void;
  onSaved: () => void;
  /* Ricarica i dati mostrati dopo un errore (il modulo resta aperto con i dati inseriti) */
  onRicarica?: () => void;
}

const TODAY = new Date().toISOString().slice(0, 10);

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

/* Ordine alfabetico italiano per etichetta */
const perEtichetta = (a: MaterialeV, b: MaterialeV) =>
  confrontaTesto(a.label_articolo ?? a.codice_articolo, b.label_articolo ?? b.codice_articolo);

export default function RigaMaterialeModal({
  open,
  tipoDestinazione,
  idDestinazione,
  idPadre,
  movimentiDestinazione,
  trasferimenti,
  trasferimentoCorrente,
  articoloFisso,
  bloccaScelta,
  tipoIniziale,
  initial,
  onClose,
  onSaved,
  onRicarica,
}: RigaMaterialeModalProps) {
  const [articoli, setArticoli] = useState<MaterialeV[]>([]);
  const [data, setData] = useState(TODAY);
  const [tipo, setTipo] = useState<'Consegna' | 'Riconsegna'>('Consegna');
  const [codice, setCodice] = useState<string | null>(null);
  const [pezzi, setPezzi] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  /* Riconsegna: socio che ha il materiale ("Materiale in carico a") e magazziniere che lo riceve */
  const [inCaricoSocio, setInCaricoSocio] = useState<string | null>(null);
  const [magRiceve, setMagRiceve] = useState<number | null>(null);
  const [magazzinieri, setMagazzinieri] = useState<{ id_magazziniere: number; label_magazziniere: string | null; attivo: boolean }[]>([]);

  const [articoloOpen, setArticoloOpen] = useState(false);
  const [articoloSearch, setArticoloSearch] = useState('');
  const articoloRef = useRef<HTMLDivElement>(null);

  const cfg = CFG_DEST[tipoDestinazione];

  useEffect(() => {
    if (!open) return;
    supabase
      .from('materiale_v')
      .select('*')
      .then(({ data: rows }) => setArticoli((rows ?? []) as MaterialeV[]));
    supabase
      .from('magazzinieri_v')
      .select('id_magazziniere, label_magazziniere, attivo')
      .then(({ data: rows }) =>
        setMagazzinieri(
          ((rows ?? []) as { id_magazziniere: number; label_magazziniere: string | null; attivo: boolean }[]).sort((a, b) =>
            (a.label_magazziniere ?? '').localeCompare(b.label_magazziniere ?? '', 'it', { sensitivity: 'base' })
          )
        )
      );
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setData(initial?.data_trasferimento_materiale?.slice(0, 10) ?? TODAY);
    setTipo(initial?.ingresso_uscita ?? tipoIniziale ?? (articoloFisso ? 'Riconsegna' : 'Consegna'));
    setCodice(initial?.codice_articolo ?? articoloFisso ?? null);
    setPezzi(
      initial?.pezzi_consegnati != null
        ? String(initial.pezzi_consegnati)
        : initial?.pezzi_restituiti != null
          ? String(initial.pezzi_restituiti)
          : ''
    );
    setFormError(null);
    setArticoloOpen(false);
    setArticoloSearch('');
  }, [open, initial, articoloFisso, tipoIniziale]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (articoloRef.current && !articoloRef.current.contains(e.target as Node)) setArticoloOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  /* "In giro" a livello di destinazione (progetto o attività), esclusa la riga in modifica */
  const inGiroDestinazione = useCallback(
    (cod: string | null) => calcolaInGiroDestinazione(movimentiDestinazione, cod, initial?.id),
    [movimentiDestinazione, initial]
  );

  /* "In giro" su un singolo trasferimento del progetto, esclusa la riga in modifica */
  const inGiroTrasferimento = useCallback(
    (idTrasf: string | null, cod: string | null) =>
      idTrasf == null
        ? 0
        : calcolaInGiroDestinazione(
            movimentiDestinazione.filter((m) => m.id_trasferimento === idTrasf),
            cod,
            initial?.id
          ),
    [movimentiDestinazione, initial]
  );

  /* Soci che hanno ancora l'articolo in giro in questa destinazione: il saldo si somma su TUTTI i trasferimenti
     dello stesso socio (anche con magazzinieri diversi). */
  const candidatiInCarico = useMemo(() => {
    if (tipo !== 'Riconsegna' || !codice) return [];
    const perSocio = new Map<string, { chiave: string; id_socio: number | null; etichetta: string; giro: number; trasf: TrasferimentoMateriale[] }>();
    for (const t of trasferimenti ?? []) {
      const chiave = String(t.id_socio);
      const g = perSocio.get(chiave) ?? { chiave, id_socio: t.id_socio, etichetta: t.etichetta, giro: 0, trasf: [] };
      g.giro += inGiroTrasferimento(t.id, codice);
      g.trasf.push(t);
      perSocio.set(chiave, g);
    }
    return Array.from(perSocio.values()).filter((g) => g.giro > 0).sort((a, b) => b.giro - a.giro);
  }, [tipo, codice, trasferimenti, inGiroTrasferimento]);

  /* Preselezione: il socio del trasferimento aperto (o della riga in modifica) se ha materiale in giro,
     altrimenti quello con più pezzi in giro */
  useEffect(() => {
    if (!open || candidatiInCarico.length === 0) {
      setInCaricoSocio(null);
      return;
    }
    const rigaOrig = initial?.id ? movimentiDestinazione.find((m) => m.id === initial.id) ?? null : null;
    const origTrasf = rigaOrig && rigaOrig.ingresso_uscita === 'Riconsegna' ? rigaOrig.id_trasferimento ?? null : null;
    const preferito = trasferimentoCorrente ?? origTrasf;
    const socioPreferito = (trasferimenti ?? []).find((t) => t.id === preferito)?.id_socio;
    const corrente = candidatiInCarico.find((g) => g.id_socio === socioPreferito);
    setInCaricoSocio(corrente ? corrente.chiave : candidatiInCarico[0].chiave);
  }, [open, candidatiInCarico, initial, movimentiDestinazione, trasferimentoCorrente, trasferimenti]);

  const gruppoInCarico = candidatiInCarico.find((g) => g.chiave === inCaricoSocio) ?? null;

  /* Magazziniere che riceve: di norma quello del trasferimento da cui il socio ha ricevuto il materiale
     (o quello della riga in modifica); si può cambiare */
  useEffect(() => {
    if (!open || !gruppoInCarico) { setMagRiceve(null); return; }
    const rigaOrig = initial?.id ? movimentiDestinazione.find((m) => m.id === initial.id) ?? null : null;
    const trOrig = rigaOrig && rigaOrig.ingresso_uscita === 'Riconsegna'
      ? gruppoInCarico.trasf.find((t) => t.id === rigaOrig.id_trasferimento) ?? null
      : null;
    if (trOrig) { setMagRiceve(trOrig.id_magazziniere); return; }
    const conGiro = [...gruppoInCarico.trasf]
      .map((t) => ({ t, g: inGiroTrasferimento(t.id, codice) }))
      .sort((a, b) => b.g - a.g)[0];
    setMagRiceve(conGiro ? conGiro.t.id_magazziniere : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inCaricoSocio]);

  /* Massimo riconsegnabile: destinazione e socio scelto */
  const maxRiconsegnabile = useMemo(() => {
    if (tipo !== 'Riconsegna' || !codice) return null;
    const dest = inGiroDestinazione(codice);
    if (!gruppoInCarico) return 0;
    return Math.min(dest, gruppoInCarico.giro);
  }, [tipo, codice, gruppoInCarico, inGiroDestinazione]);

  const articoloScelto = articoli.find((a) => a.codice_articolo === codice) ?? null;

  /* Massimo consegnabile = disponibilità dell'articolo. In modifica di una riga esistente dello stesso articolo,
     i pezzi della riga stessa tornano disponibili (si può comunque riconfermare la quantità originale). */
  const maxConsegnabile = useMemo(() => {
    if (tipo !== 'Consegna' || !codice || !articoloScelto) return null;
    const orig = initial?.id ? movimentiDestinazione.find((m) => m.id === initial.id) ?? null : null;
    const stessoArticolo = orig != null && orig.codice_articolo === codice;
    const contributoRiga = stessoArticolo ? orig.numero_per_in_giro ?? 0 : 0;
    const pezziOriginali = stessoArticolo && orig.ingresso_uscita === 'Consegna' ? orig.numero_per_in_giro ?? 0 : 0;
    return Math.max(0, articoloScelto.disponibilita + contributoRiga, pezziOriginali);
  }, [tipo, codice, articoloScelto, initial, movimentiDestinazione]);

  /* Menu articoli, in ordine alfabetico.
     Consegna: solo articoli non rottamati con disponibilità (più quello già scelto, in modifica).
     Riconsegna: solo articoli ancora in giro in questa destinazione. */
  const articoliElencati = useMemo(() => {
    const q = articoloSearch.trim().toLowerCase();
    const base = articoli
      .filter((a) =>
        tipo === 'Consegna'
          ? a.rottamato === false && (a.disponibilita > 0 || a.codice_articolo === codice)
          : inGiroDestinazione(a.codice_articolo) > 0
      )
      .sort(perEtichetta);
    if (!q) return base;
    return base.filter(
      (a) =>
        (a.label_articolo ?? '').toLowerCase().includes(q) ||
        a.codice_articolo.toLowerCase().includes(q)
    );
  }, [articoli, tipo, codice, articoloSearch, inGiroDestinazione]);

  /* Nessun articolo con saldo in giro positivo: nessuna riconsegna possibile */
  const nessunArticoloInGiro =
    tipo === 'Riconsegna' && !articoli.some((a) => inGiroDestinazione(a.codice_articolo) > 0);

  const nPezzi = Number(pezzi);
  const pezziValidi = Number.isInteger(nPezzi) && nPezzi > 0;

  /* Blocco: riconsegna oltre il massimo (errore rosso, salvataggio disabilitato) */
  const bloccoRiconsegna =
    tipo === 'Riconsegna' && codice != null && pezziValidi && maxRiconsegnabile != null && nPezzi > maxRiconsegnabile;

  /* Blocco: consegna oltre la disponibilità (la disponibilità non può diventare negativa) */
  const bloccoConsegna =
    tipo === 'Consegna' && codice != null && pezziValidi && maxConsegnabile != null && nPezzi > maxConsegnabile;

  const salvaDisabilitato =
    saving ||
    bloccoRiconsegna ||
    bloccoConsegna ||
    (tipo === 'Riconsegna' && nessunArticoloInGiro && !initial?.id) ||
    (tipo === 'Riconsegna' && codice != null && !gruppoInCarico);

  if (!open) return null;

  const handleSave = async () => {
    setFormError(null);
    /* Riconsegna: il trasferimento di destinazione si determina da socio e magazziniere scelti */
    if (!idDestinazione && tipo !== 'Riconsegna') { setFormError('Destinazione non valida.'); return; }
    if (tipo === 'Riconsegna' && !idPadre) { setFormError('Destinazione non valida.'); return; }
    if (!data) { setFormError('La data del trasferimento è obbligatoria.'); return; }
    if (!codice) { setFormError('Seleziona un articolo.'); return; }
    if (!pezziValidi) {
      setFormError('Il numero di pezzi deve essere un intero maggiore di 0.');
      return;
    }
    if (tipo === 'Consegna' && maxConsegnabile != null && nPezzi > maxConsegnabile) {
      setFormError(
        maxConsegnabile === 0
          ? 'Nessun pezzo disponibile di questo articolo: non è possibile consegnarlo.'
          : `Puoi consegnare al massimo ${maxConsegnabile} pezzi (disponibilità dell'articolo).`
      );
      return;
    }
    if (tipo === 'Riconsegna' && maxRiconsegnabile != null && nPezzi > maxRiconsegnabile) {
      setFormError(`Puoi riconsegnare al massimo ${maxRiconsegnabile} pezzi.`);
      return;
    }
    if (tipo === 'Riconsegna' && !gruppoInCarico) {
      setFormError('Seleziona il socio che ha il materiale in carico.');
      return;
    }

    /* Modifica di una CONSEGNA: blocca se l'in giro di un articolo coinvolto diventerebbe negativo
       (o peggiorerebbe un saldo già negativo per dati storici) */
    const rigaOriginale = initial?.id ? movimentiDestinazione.find((m) => m.id === initial.id) ?? null : null;
    if (rigaOriginale && rigaOriginale.ingresso_uscita === 'Consegna') {
      const codiciDaControllare = new Set<string>();
      if (rigaOriginale.codice_articolo) codiciDaControllare.add(rigaOriginale.codice_articolo);
      if (tipo === 'Consegna' && codice) codiciDaControllare.add(codice);
      for (const cod of codiciDaControllare) {
        const gCur = calcolaInGiroDestinazione(movimentiDestinazione, cod);
        const gNew =
          gCur
          - (rigaOriginale.codice_articolo === cod ? rigaOriginale.numero_per_in_giro ?? 0 : 0)
          + (tipo === 'Consegna' && codice === cod ? nPezzi : 0);
        if (gNew < 0 && gNew < gCur) {
          setFormError(`Non puoi modificare questa consegna: risultano già riconsegnati ${-gNew} pezzi. Elimina o modifica prima le riconsegne`);
          return;
        }
      }
    }

    setSaving(true);
    /* Riconsegna: la riga va nel trasferimento del socio con il magazziniere che riceve
       (se non esiste ancora, viene creato) */
    let destinazioneEffettiva = idDestinazione;
    let trasfCreato: string | null = null;
    if (tipo === 'Riconsegna' && gruppoInCarico) {
      const esistente = gruppoInCarico.trasf.find((t) => (t.id_magazziniere ?? null) === (magRiceve ?? null));
      if (esistente) {
        destinazioneEffettiva = esistente.id;
      } else {
        const { data: nuovo, error: errNuovo } = await supabase
          .from(cfg.tabTrasf)
          .insert({ [cfg.colPadre]: idPadre, id_magazziniere: magRiceve, id_socio: gruppoInCarico.id_socio })
          .select(cfg.colIdTrasf)
          .maybeSingle();
        if (errNuovo || !nuovo) {
          setSaving(false);
          setFormError(errNuovo?.message ?? 'Creazione del trasferimento non riuscita.');
          onRicarica?.();
          return;
        }
        trasfCreato = String((nuovo as unknown as Record<string, unknown>)[cfg.colIdTrasf]);
        destinazioneEffettiva = trasfCreato;
      }
    }
    const payload =
      tipo === 'Consegna'
        ? {
            [cfg.colIdTrasf]: destinazioneEffettiva,
            data_trasferimento_materiale: data,
            ingresso_uscita: 'Consegna',
            codice_articolo: codice,
            pezzi_consegnati: nPezzi,
          }
        : {
            [cfg.colIdTrasf]: destinazioneEffettiva,
            data_trasferimento_materiale: data,
            ingresso_uscita: 'Riconsegna',
            codice_articolo: codice,
            pezzi_restituiti: nPezzi,
          };

    const { error: saveError } = initial?.id
      ? await supabase.from(cfg.tabDett).update(payload).eq(cfg.colIdDett, initial.id)
      : await supabase.from(cfg.tabDett).insert(payload);

    setSaving(false);
    if (saveError && trasfCreato) {
      /* il movimento non è stato salvato: non lasciare un trasferimento vuoto */
      await supabase.from(cfg.tabTrasf).delete().eq(cfg.colIdTrasf, trasfCreato);
    }
    if (saveError) {
      setFormError(saveError.message);
      onRicarica?.();
      return;
    }
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-2 sm:my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-blu-logo">
            {initial?.id ? 'Modifica movimento materiale' : 'Registra movimento materiale'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4">
          <div>
            <label className={labelClass}>Data del trasferimento <span className="text-red-500">*</span></label>
            <input
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Consegna o riconsegna? <span className="text-red-500">*</span></label>
            {bloccaScelta ? (
              <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">{tipo}</div>
            ) : (
              <>
                <select
                  value={tipo}
                  onChange={(e) => { setTipo(e.target.value as 'Consegna' | 'Riconsegna'); setCodice(null); setPezzi(''); }}
                  className={inputClass + ' cursor-pointer'}
                >
                  <option value="Consegna">Consegna</option>
                  <option value="Riconsegna">Riconsegna</option>
                </select>
                <p className="text-xs text-slate-500 mt-1">
                  Consegna al socio prelevatore o riconsegna a magazzino
                </p>
              </>
            )}
          </div>

          <div>
            <label className={labelClass}>Articolo <span className="text-red-500">*</span></label>
            {bloccaScelta ? (
              <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
                {articoloScelto
                  ? `${articoloScelto.label_articolo ?? articoloScelto.codice_articolo} (${articoloScelto.codice_articolo})`
                  : codice}
              </div>
            ) : (
            <div className="relative" ref={articoloRef}>
              <div
                className={`${inputClass} flex items-center justify-between cursor-pointer`}
                onClick={() => setArticoloOpen((o) => !o)}
              >
                <span className={codice ? 'text-slate-800' : 'text-slate-400'}>
                  {articoloScelto
                    ? `${articoloScelto.label_articolo ?? articoloScelto.codice_articolo} (${articoloScelto.codice_articolo})`
                    : 'Scegli un articolo…'}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </div>

              {articoloOpen && (
                <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                  <div className="p-2 border-b border-slate-100">
                    <input
                      autoFocus
                      type="text"
                      value={articoloSearch}
                      onChange={(e) => setArticoloSearch(e.target.value)}
                      placeholder="Cerca per etichetta o codice…"
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
                    />
                  </div>
                  <ul className="max-h-56 overflow-y-auto">
                    {articoliElencati.length === 0 && (
                      <li className="px-4 py-3 text-sm text-slate-400">
                        {tipo === 'Consegna'
                          ? 'Nessun articolo disponibile.'
                          : 'Nessun articolo in giro: non c\u2019è materiale da riconsegnare.'}
                      </li>
                    )}
                    {articoliElencati.map((a) => (
                      <li
                        key={a.codice_articolo}
                        onClick={() => { setCodice(a.codice_articolo); setArticoloOpen(false); setArticoloSearch(''); }}
                        className={`px-4 py-2.5 cursor-pointer text-sm hover:bg-giallo-sfondo transition ${
                          codice === a.codice_articolo ? 'bg-giallo-sfondo/60 font-medium' : ''
                        }`}
                      >
                        <p className="text-slate-800">{a.label_articolo ?? a.codice_articolo}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {a.codice_articolo}
                          {tipo === 'Consegna' ? ` · disponibilità: ${a.disponibilita}` : ` · in giro qui: ${inGiroDestinazione(a.codice_articolo)}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            )}
          </div>

          {tipo === 'Riconsegna' && (
            <>
              <div>
                <label className={labelClass}>Materiale in carico a <span className="text-red-500">*</span></label>
                {candidatiInCarico.length === 0 ? (
                  <p className="text-sm text-slate-500 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    Nessun socio di questo {cfg.nome} ha questo articolo in giro: non è possibile registrare la riconsegna.
                  </p>
                ) : (
                  <select
                    value={inCaricoSocio ?? ''}
                    onChange={(e) => setInCaricoSocio(e.target.value || null)}
                    className={inputClass + ' cursor-pointer'}
                  >
                    {candidatiInCarico.map((g) => (
                      <option key={g.chiave} value={g.chiave}>
                        {g.etichetta} — in giro: {g.giro}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {gruppoInCarico && (
                <div>
                  <label className={labelClass}>Magazziniere che riceve</label>
                  <select
                    value={magRiceve ?? ''}
                    onChange={(e) => setMagRiceve(e.target.value ? Number(e.target.value) : null)}
                    className={inputClass + ' cursor-pointer'}
                  >
                    <option value="">Nessuno</option>
                    {magazzinieri
                      .filter((m) => m.attivo || m.id_magazziniere === magRiceve)
                      .map((m) => (
                        <option key={m.id_magazziniere} value={m.id_magazziniere}>
                          {m.label_magazziniere ?? m.id_magazziniere}{m.attivo ? '' : ' (non attivo)'}
                        </option>
                      ))}
                  </select>
                  <p className="text-xs text-slate-500 mt-1">
                    La riconsegna viene registrata nel trasferimento di questo socio con questo magazziniere (se non esiste, viene creato).
                  </p>
                </div>
              )}
            </>
          )}

          <div>
            <label className={labelClass}>
              {tipo === 'Consegna' ? 'Nr pezzi consegnati' : 'Nr pezzi riconsegnati'} <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min={1}
              max={
                tipo === 'Riconsegna' && maxRiconsegnabile != null
                  ? maxRiconsegnabile
                  : tipo === 'Consegna' && maxConsegnabile != null
                    ? maxConsegnabile
                    : undefined
              }
              step={1}
              value={pezzi}
              onChange={(e) => setPezzi(e.target.value)}
              className={inputClass}
            />
            {tipo === 'Consegna' && maxConsegnabile != null && (
              <p className="text-xs text-slate-500 mt-1">Disponibili: {maxConsegnabile} pezzi</p>
            )}
            {tipo === 'Riconsegna' && maxRiconsegnabile != null && (
              <p className="text-xs text-slate-500 mt-1">In giro: {maxRiconsegnabile} pezzi</p>
            )}
          </div>

          {bloccoRiconsegna && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              Puoi riconsegnare al massimo {maxRiconsegnabile} pezzi.
            </div>
          )}

          {bloccoConsegna && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {maxConsegnabile === 0
                ? 'Nessun pezzo disponibile di questo articolo: non è possibile consegnarlo.'
                : `Puoi consegnare al massimo ${maxConsegnabile} pezzi (disponibilità dell'articolo).`}
            </div>
          )}

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            Annulla
          </button>
          <button
            onClick={handleSave}
            disabled={salvaDisabilitato}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {initial?.id ? 'Salva modifiche' : 'Registra movimento'}
          </button>
        </div>
      </div>
    </div>
  );
}
