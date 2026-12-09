import { useEffect, useState, useMemo, useCallback } from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2, Loader2, Undo2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import type { MagazziniereV, MaterialeV, Socio } from '@/lib/types';
import RigaMaterialeModal, { type RigaMovimento, type RigaMovimentoInitial } from '@/components/RigaMaterialeModal';
import { calcolaInGiroDestinazione, CFG_DEST, type TipoDest, type TrasferimentoMateriale } from '@/lib/materiale';
import SocioSelect from '@/components/SocioSelect';
import EsportaCsvButton from '@/components/EsportaCsvButton';
import type { CsvColumn } from '@/lib/csv';
import { confrontaTesto } from '@/lib/ordinamento';

interface Trasferimento {
  id: string;
  id_magazziniere: number | null;
  id_socio: number | null;
}

interface RigaMovimentoTrasf extends RigaMovimento {
  id_trasferimento: string;
}

export interface MaterialeTrasferimentiTabProps {
  /* Progetto o attività di cui si gestisce il materiale (tipo = 'progetto' | 'attivita') */
  tipo: TipoDest;
  idDestinazione: string;
  idSocioUtente: number | null;
  onChanged: () => void;
  /* Apre il modulo di nuovo trasferimento da fuori (pulsante nell'intestazione del dettaglio) */
  apriNuovoTrasferimento?: number | null;
}

const fmtData = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

export default function MaterialeTrasferimentiTab({ tipo, idDestinazione, idSocioUtente, onChanged, apriNuovoTrasferimento }: MaterialeTrasferimentiTabProps) {
  const cfg = CFG_DEST[tipo];
  const { puo } = useRole();
  const puoMovimentare = puo('movimentazione');
  const [trasferimenti, setTrasferimenti] = useState<Trasferimento[]>([]);
  const [righe, setRighe] = useState<RigaMovimentoTrasf[]>([]);
  const [articoliMappa, setArticoliMappa] = useState<Map<string, MaterialeV>>(new Map());
  const [sociLabels, setSociLabels] = useState<Record<number, string>>({});
  const [magazzinieri, setMagazzinieri] = useState<MagazziniereV[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  /* Modulo trasferimento (crea/modifica) */
  const [trasfModalOpen, setTrasfModalOpen] = useState(false);
  const [trasfEditing, setTrasfEditing] = useState<Trasferimento | null>(null);
  const [trasfMagazziniere, setTrasfMagazziniere] = useState<number | null>(null);
  const [trasfSocio, setTrasfSocio] = useState<number | null>(null);
  const [trasfSaving, setTrasfSaving] = useState(false);
  const [trasfError, setTrasfError] = useState<string | null>(null);

  /* Modulo riga movimento */
  const [rigaModalTrasfId, setRigaModalTrasfId] = useState<string | null>(null);
  const [rigaEditing, setRigaEditing] = useState<RigaMovimentoInitial | null>(null);
  const [rigaArticoloFisso, setRigaArticoloFisso] = useState<string | null>(null);

  /* Eliminazioni con conferma */
  const [deleteTrasf, setDeleteTrasf] = useState<Trasferimento | null>(null);
  const [deleteRiga, setDeleteRiga] = useState<RigaMovimentoTrasf | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [eliminandoRiga, setEliminandoRiga] = useState(false);

  /* Trasferimento espanso */
  const [espanso, setEspanso] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrore(null);
    const trasfRes = await supabase.from(cfg.tabTrasf).select('*').eq(cfg.colPadre, idDestinazione);
    if (trasfRes.error) { setErrore(trasfRes.error.message); setLoading(false); return; }
    const trasf = ((trasfRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r[cfg.colIdTrasf]),
      id_magazziniere: (r.id_magazziniere as number | null) ?? null,
      id_socio: (r.id_socio as number | null) ?? null,
    }));
    let righeDb: Record<string, unknown>[] = [];
    if (trasf.length > 0) {
      const righeRes = await supabase.from(cfg.tabDett).select('*').in(cfg.colIdTrasf, trasf.map((t) => t.id));
      if (righeRes.error) { setErrore(righeRes.error.message); setLoading(false); return; }
      righeDb = (righeRes.data ?? []) as Record<string, unknown>[];
    }
    setTrasferimenti(trasf);
    setRighe(
      righeDb.map((r) => ({
        id: String(r[cfg.colIdDett]),
        data_trasferimento_materiale: r.data_trasferimento_materiale as string | null,
        ingresso_uscita: r.ingresso_uscita as 'Consegna' | 'Riconsegna',
        codice_articolo: r.codice_articolo as string | null,
        pezzi_consegnati: r.pezzi_consegnati as number | null,
        pezzi_restituiti: r.pezzi_restituiti as number | null,
        numero_per_in_giro: r.numero_per_in_giro as number | null,
        id_trasferimento: String(r[cfg.colIdTrasf]),
      }))
    );
    setLoading(false);
  }, [cfg, idDestinazione]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadArticoli(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Apre il modulo di nuovo trasferimento su richiesta del dettaglio */
  useEffect(() => {
    if (apriNuovoTrasferimento != null && puoMovimentare) openNuovoTrasferimento();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apriNuovoTrasferimento]);

  const loadArticoli = () =>
    supabase
      .from('materiale_v')
      .select('*')
      .then(({ data }) => {
        const mappa = new Map<string, MaterialeV>();
        for (const a of (data ?? []) as MaterialeV[]) mappa.set(a.codice_articolo, a);
        setArticoliMappa(mappa);
      });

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

  useEffect(() => {
    supabase
      .from('magazzinieri_v')
      .select('*')
      .then(({ data }) => setMagazzinieri(((data ?? []) as MagazziniereV[]).sort((a, b) => (a.label_magazziniere ?? '').localeCompare(b.label_magazziniere ?? '', 'it', { sensitivity: 'base' }))));
  }, []);

  const socioLabel = useCallback(
    (id: number | null) => (id == null ? '—' : sociLabels[id] ?? String(id)),
    [sociLabels]
  );
  const magazziniereLabel = useCallback(
    (id: number | null) =>
      id == null ? '—' : magazzinieri.find((m) => m.id_magazziniere === id)?.label_magazziniere ?? String(id),
    [magazzinieri]
  );

  const righeDi = useCallback(
    (idTrasf: string) => righe.filter((r) => r.id_trasferimento === idTrasf),
    [righe]
  );

  /* "In giro" a livello di PROGETTO: tutte le righe di dettaglio di tutti i trasferimenti del progetto,
     esclusa la riga in modifica quando si sta modificando */
  const inGiroProgetto = useCallback(
    (cod: string | null, excludeId?: string) => calcolaInGiroDestinazione(righe, cod, excludeId),
    [righe]
  );

  /* Saldo in giro per articolo di un singolo trasferimento */
  const inGiroTrasferimento = useCallback(
    (idTrasf: string, cod: string | null) =>
      calcolaInGiroDestinazione(righe.filter((r) => r.id_trasferimento === idTrasf), cod),
    [righe]
  );

  /* Nome dell'articolo con il codice una sola volta (l'etichetta di solito lo contiene già) */
  const nomeArticolo = (cod: string) => {
    const label = articoliMappa.get(cod)?.label_articolo;
    if (!label) return cod;
    return label.includes(cod) ? label : `${label} (${cod})`;
  };

  const trasferimentiOrdinati = useMemo(
    () =>
      [...trasferimenti].sort((a, b) => {
        const dateA = righeDi(a.id).map((r) => r.data_trasferimento_materiale ?? '');
        const dateB = righeDi(b.id).map((r) => r.data_trasferimento_materiale ?? '');
        const minA = dateA.length > 0 ? dateA.sort()[0] : '';
        const minB = dateB.length > 0 ? dateB.sort()[0] : '';
        return minB.localeCompare(minA) || a.id.localeCompare(b.id);
      }),
    [trasferimenti, righeDi]
  );

  const riepilogoMateriale = useMemo(() => {
    const mappa = new Map<string, { consegnati: number; riconsegnati: number; inGiro: number }>();
    for (const m of righe) {
      if (!m.codice_articolo) continue;
      const v = mappa.get(m.codice_articolo) ?? { consegnati: 0, riconsegnati: 0, inGiro: 0 };
      v.consegnati += m.pezzi_consegnati ?? 0;
      v.riconsegnati += m.pezzi_restituiti ?? 0;
      v.inGiro += m.numero_per_in_giro ?? 0;
      mappa.set(m.codice_articolo, v);
    }
    return Array.from(mappa.entries()).sort((a, b) =>
      confrontaTesto(
        articoliMappa.get(a[0])?.label_articolo ?? a[0],
        articoliMappa.get(b[0])?.label_articolo ?? b[0]
      )
    );
  }, [righe, articoliMappa]);

  const colonne: CsvColumn<RigaMovimentoTrasf>[] = useMemo(() => [
    { header: 'Data', value: (m) => fmtData(m.data_trasferimento_materiale) },
    { header: 'Tipo', value: (m) => m.ingresso_uscita },
    { header: 'Articolo', value: (m) => articoliMappa.get(m.codice_articolo ?? '')?.label_articolo ?? m.codice_articolo ?? '' },
    { header: 'Codice', value: (m) => m.codice_articolo ?? '' },
    { header: 'Pezzi', value: (m) => (m.ingresso_uscita === 'Consegna' ? `+${m.numero_per_in_giro ?? 0}` : `${m.numero_per_in_giro ?? 0}`) },
    { header: 'Nr pezzi consegnati', value: (m) => m.pezzi_consegnati ?? '' },
    { header: 'Nr pezzi riconsegnati', value: (m) => m.pezzi_restituiti ?? '' },
    {
      header: 'Socio che preleva',
      value: (m) => {
        const t = trasferimenti.find((x) => x.id === m.id_trasferimento);
        return t ? socioLabel(t.id_socio) : '';
      },
    },
    {
      header: 'Magazziniere',
      value: (m) => {
        const t = trasferimenti.find((x) => x.id === m.id_trasferimento);
        return t ? magazziniereLabel(t.id_magazziniere) : '';
      },
    },
  ], [articoliMappa, trasferimenti, socioLabel, magazziniereLabel]);

  /* Predefinito magazziniere: quello dell'utente loggato, se l'utente è un magazziniere attivo */
  const openNuovoTrasferimento = () => {
    setTrasfEditing(null);
    const mio = magazzinieri.find((m) => m.id_socio === idSocioUtente);
    setTrasfMagazziniere(mio?.id_magazziniere ?? null);
    setTrasfSocio(null);
    setTrasfError(null);
    setTrasfModalOpen(true);
  };

  const openModificaTrasferimento = (t: Trasferimento) => {
    setTrasfEditing(t);
    setTrasfMagazziniere(t.id_magazziniere);
    setTrasfSocio(t.id_socio);
    setTrasfError(null);
    setTrasfModalOpen(true);
  };

  const handleSaveTrasferimento = async () => {
    setTrasfError(null);
    if (!trasfSocio) { setTrasfError('Il socio che preleva è obbligatorio.'); return; }

    setTrasfSaving(true);
    const payload = {
      [cfg.colPadre]: idDestinazione,
      id_magazziniere: trasfMagazziniere,
      id_socio: trasfSocio,
    };

    const { data, error: saveError } = trasfEditing
      ? await supabase
          .from(cfg.tabTrasf)
          .update(payload)
          .eq(cfg.colIdTrasf, trasfEditing.id)
          .select()
      : await supabase.from(cfg.tabTrasf).insert(payload).select();

    setTrasfSaving(false);
    if (saveError) { setTrasfError(saveError.message); return; }
    const salvatoRaw = ((data ?? []) as Record<string, unknown>[])[0] ?? null;
    const salvato: Trasferimento | null = salvatoRaw ? { id: String(salvatoRaw[cfg.colIdTrasf]), id_magazziniere: null, id_socio: null } : null;
    setTrasfModalOpen(false);

    await load();
    await loadArticoli();
    onChanged();

    /* Dopo la creazione apri subito il modulo del primo movimento */
    if (!trasfEditing && salvato) {
      setRigaEditing(null);
      setRigaArticoloFisso(null);
      setRigaModalTrasfId(salvato.id);
      setEspanso(salvato.id);
    }
  };

  /* Elimina trasferimento: blocca se, tolte le sue righe, qualche articolo avrebbe in giro negativo nel progetto */
  const handleDeleteTrasferimento = async () => {
    if (!deleteTrasf) return;
    const righeTrasf = righeDi(deleteTrasf.id);
    const codici = new Set(righeTrasf.map((r) => r.codice_articolo).filter(Boolean) as string[]);
    for (const cod of codici) {
      const gProgetto = inGiroProgetto(cod);
      const gTrasf = inGiroTrasferimento(deleteTrasf.id, cod);
      if (gProgetto - gTrasf < 0) {
        const label = articoliMappa.get(cod)?.label_articolo ?? cod;
        setDeleteError(
          `Impossibile eliminare il trasferimento: l'articolo "${label}" risulterebbe in giro ${gProgetto - gTrasf} pezzi nel ${cfg.nome} (riconsegne già registrate). Elimina o modifica prima le riconsegne.`
        );
        return;
      }
    }
    const { error } = await supabase
      .from(cfg.tabTrasf)
      .delete()
      .eq(cfg.colIdTrasf, deleteTrasf.id);
    if (error) {
      setDeleteError(
        error.message.startsWith('Operazione non consentita')
          ? error.message
          : `Eliminazione non riuscita: ${error.message}`
      );
      await load();
      await loadArticoli();
      return;
    }
    setDeleteError(null);
    setDeleteTrasf(null);
    await load();
    await loadArticoli();
    onChanged();
  };

  const handleDeleteRiga = async () => {
    if (!deleteRiga) return;
    /* Eliminazione di una CONSEGNA: blocca se l'in giro dell'articolo diventerebbe negativo (o peggiorerebbe) */
    if (deleteRiga.ingresso_uscita === 'Consegna' && deleteRiga.codice_articolo) {
      const gCur = inGiroProgetto(deleteRiga.codice_articolo);
      const gNew = gCur - (deleteRiga.numero_per_in_giro ?? 0);
      if (gNew < 0 && gNew < gCur) {
        setDeleteError(
          `Non puoi eliminare questa consegna: risultano già riconsegnati ${-gNew} pezzi. Elimina o modifica prima le riconsegne`
        );
        return;
      }
    }
    setEliminandoRiga(true);
    const { data: eliminate, error } = await supabase
      .from(cfg.tabDett)
      .delete()
      .eq(cfg.colIdDett, deleteRiga.id)
      .select(cfg.colIdDett);
    setEliminandoRiga(false);
    if (error) {
      setDeleteError(
        error.message.startsWith('Operazione non consentita')
          ? error.message
          : `Eliminazione non riuscita: ${error.message}`
      );
      await load();
      await loadArticoli();
      return;
    }
    if (!eliminate || eliminate.length === 0) {
      setDeleteError('Eliminazione non riuscita: il movimento non è stato trovato (forse già eliminato). Ricarica la pagina.');
      return;
    }
    setDeleteError(null);
    setDeleteRiga(null);
    await load();
    await loadArticoli();
    onChanged();
  };

  const openNuovaRiga = (idTrasf: string) => {
    setRigaEditing(null);
    setRigaArticoloFisso(null);
    setRigaModalTrasfId(idTrasf);
  };

  const openModificaRiga = (idTrasf: string, m: RigaMovimento) => {
    setRigaEditing({
      id: m.id,
      data_trasferimento_materiale: m.data_trasferimento_materiale,
      ingresso_uscita: m.ingresso_uscita,
      codice_articolo: m.codice_articolo,
      pezzi_consegnati: m.pezzi_consegnati,
      pezzi_restituiti: m.pezzi_restituiti,
    });
    setRigaArticoloFisso(null);
    setRigaModalTrasfId(idTrasf);
  };

  /* In giro di un articolo presso un socio: somma di tutti i suoi trasferimenti (anche con magazzinieri diversi) */
  const inGiroSocio = (idSocio: number | null, cod: string | null) =>
    trasferimenti
      .filter((x) => x.id_socio === idSocio)
      .reduce((somma, x) => somma + inGiroTrasferimento(x.id, cod), 0);

  const openRiconsegnaRapida = (idTrasf: string, codice: string) => {
    const maxDest = inGiroProgetto(codice);
    const socio = trasferimenti.find((x) => x.id === idTrasf)?.id_socio ?? null;
    setRigaEditing({
      ingresso_uscita: 'Riconsegna',
      codice_articolo: codice,
      pezzi_restituiti: Math.max(0, Math.min(maxDest, inGiroSocio(socio, codice))),
    });
    setRigaArticoloFisso(codice);
    setRigaModalTrasfId(idTrasf);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-7 h-7 animate-spin text-blu-logo" />
      </div>
    );
  }

  if (errore) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 shadow-sm px-6 py-5 text-sm text-red-700">
        Errore nel caricamento del materiale: {errore}
      </div>
    );
  }

  const trasferimentiMenu: TrasferimentoMateriale[] = trasferimenti.map((t) => ({
    id: t.id,
    id_socio: t.id_socio,
    id_magazziniere: t.id_magazziniere,
    etichetta: socioLabel(t.id_socio),
  }));

  return (
    <div className="space-y-5">
      {/* Intestazione scheda: conteggio movimenti + Esporta CSV (come nella scheda Uscite) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">N movimenti: {righe.length}</h3>
        <div className="flex gap-2 flex-wrap">
          <EsportaCsvButton righe={righe} colonne={colonne} nomePagina={`materiale_${tipo}_${idDestinazione.slice(0, 8)}`} />
        </div>
      </div>

      {/* Riepilogo materiale per articolo */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <h4 className="font-semibold text-blu-logo mb-3">Materiale per {tipo === 'attivita' ? 'questa attività' : 'questo progetto'}</h4>
        {riepilogoMateriale.length === 0 ? (
          <p className="text-sm text-slate-500">Nessun materiale registrato per {tipo === 'attivita' ? 'questa attività' : 'questo progetto'}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4 font-semibold">Articolo</th>
                  <th className="py-2 pr-4 font-semibold">Consegnati</th>
                  <th className="py-2 pr-4 font-semibold">Riconsegnati</th>
                  <th className="py-2 font-semibold">Ancora in giro</th>
                </tr>
              </thead>
              <tbody>
                {riepilogoMateriale.map(([cod, v]) => (
                  <tr key={cod} className={`border-b border-slate-100 last:border-0 ${v.inGiro > 0 ? 'bg-giallo-sfondo' : ''}`}>
                    <td className="py-2 pr-4 text-blu-logo font-medium">
                      {nomeArticolo(cod)}
                    </td>
                    <td className="py-2 pr-4 text-slate-700">{v.consegnati || '—'}</td>
                    <td className="py-2 pr-4 text-slate-700">{v.riconsegnati || '—'}</td>
                    <td className="py-2 font-semibold text-blu-logo">
                      {v.inGiro < 0 ? (
                        <span className="text-orange-600 font-medium" title="Sono state registrate più riconsegne dei pezzi consegnati">
                          Riconsegne in eccesso ({-v.inGiro})
                        </span>
                      ) : (
                        v.inGiro || '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Elenco trasferimenti */}
      {trasferimentiOrdinati.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-6 py-8 text-sm text-slate-500 text-center">
          Nessun trasferimento di materiale. Usa "Nuovo trasferimento" per iniziare.
        </div>
      ) : (
        trasferimentiOrdinati.map((t) => {
          const righeT = righeDi(t.id).sort(
            (a, b) =>
              (b.data_trasferimento_materiale ?? '').localeCompare(a.data_trasferimento_materiale ?? '') ||
              confrontaTesto(
                articoliMappa.get(a.codice_articolo ?? '')?.label_articolo ?? a.codice_articolo,
                articoliMappa.get(b.codice_articolo ?? '')?.label_articolo ?? b.codice_articolo
              )
          );
          const totConsegnati = righeT.reduce((somma, r) => somma + (r.pezzi_consegnati ?? 0), 0);
          const totRiconsegnati = righeT.reduce((somma, r) => somma + (r.pezzi_restituiti ?? 0), 0);
          /* Articoli che questo socio ha ancora in giro (da riconsegnare) */
          const codiciDaRiconsegnare = Array.from(
            new Set(righeDi(t.id).filter((r) => r.codice_articolo).map((r) => r.codice_articolo as string))
          ).filter((cod) => inGiroSocio(t.id_socio, cod) > 0);
          const aperto = espanso === t.id;
          return (
            <div key={t.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm">
              {/* Riga trasferimento */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setEspanso(aperto ? null : t.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setEspanso(aperto ? null : t.id);
                  }
                }}
                className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-giallo-sfondo/40 transition cursor-pointer"
              >
                {aperto ? <ChevronUp className="w-4 h-4 text-blu-logo shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-blu-logo truncate">
                    {socioLabel(t.id_socio)}
                    <span className="text-slate-400 font-normal"> · magazziniere: {magazziniereLabel(t.id_magazziniere)}</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {righeT.length} {righeT.length === 1 ? 'movimento' : 'movimenti'} ·{' '}
                    consegnati {totConsegnati} · riconsegnati {totRiconsegnati}
                  </p>
                </div>
                {puoMovimentare && <div className="flex gap-1 shrink-0">
                  <button
                    onClick={(e) => { e.stopPropagation(); openModificaTrasferimento(t); }}
                    title="Modifica trasferimento"
                    className="p-2 rounded-lg text-slate-500 hover:bg-giallo-sfondo hover:text-blu-logo transition"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setDeleteTrasf(t); setDeleteError(null); }}
                    title="Elimina trasferimento"
                    className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>}
              </div>

              {/* Movimenti del trasferimento */}
              {aperto && (
                <div className="px-5 pb-5 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-4 my-3">
                    <h5 className="text-sm font-semibold text-blu-logo">
                      Movimenti ({righeT.length})
                    </h5>
                    <EsportaCsvButton righe={righeT} colonne={colonne} nomePagina={`materiale_${tipo}_${t.id.slice(0, 8)}`} />
                  </div>
                  {righeT.length === 0 ? (
                    <p className="text-sm text-slate-500">Nessun movimento in questo trasferimento.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                            <th className="py-2 pr-4 font-semibold">Data</th>
                            <th className="py-2 pr-4 font-semibold">Tipo</th>
                            <th className="py-2 pr-4 font-semibold">Articolo</th>
                            <th className="py-2 pr-4 font-semibold">Pezzi</th>
                            {puoMovimentare && <th className="py-2 font-semibold text-right">Azioni</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {righeT.map((m) => {
                            const segno = m.numero_per_in_giro != null && m.numero_per_in_giro > 0 ? '+' : '';
                            return (
                              <tr key={m.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                                <td className="py-2 pr-4 text-blu-logo font-medium whitespace-nowrap">{fmtData(m.data_trasferimento_materiale)}</td>
                                <td className="py-2 pr-4">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                                      m.ingresso_uscita === 'Consegna' ? 'bg-blu-sfondo text-blu-logo' : 'bg-giallo-sfondo text-blu-logo'
                                    }`}
                                  >
                                    {m.ingresso_uscita}
                                  </span>
                                </td>
                                <td className="py-2 pr-4 text-slate-700">
                                  {m.codice_articolo ? nomeArticolo(m.codice_articolo) : '—'}
                                </td>
                                <td className="py-2 pr-4 text-slate-700 font-medium">{segno}{m.numero_per_in_giro ?? 0}</td>
                                {puoMovimentare && <td className="py-2">
                                  <div className="flex justify-end gap-1">
                                    <button
                                      onClick={() => openModificaRiga(t.id, m)}
                                      title="Modifica"
                                      className="p-2 rounded-lg text-slate-500 hover:bg-giallo-sfondo hover:text-blu-logo transition"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() => { setDeleteRiga(m); setDeleteError(null); }}
                                      title="Elimina"
                                      className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 transition"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </td>}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {puoMovimentare && codiciDaRiconsegnare.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {codiciDaRiconsegnare.map((cod) => (
                        <button
                          key={cod}
                          onClick={() => openRiconsegnaRapida(t.id, cod)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-blu-logo/20 text-blu-logo text-xs font-semibold hover:bg-giallo-logo transition"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          Riconsegna {articoliMappa.get(cod)?.label_articolo ?? cod} ({inGiroSocio(t.id_socio, cod)})
                        </button>
                      ))}
                    </div>
                  )}
                  {puoMovimentare && <button
                    onClick={() => openNuovaRiga(t.id)}
                    className="mt-3 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blu-logo text-white text-sm font-semibold hover:brightness-125 transition"
                  >
                    <Plus className="w-4 h-4" />
                    Registra movimento
                  </button>}
                </div>
              )}
            </div>
          );
        })
      )}

      {/* Modulo trasferimento */}
      {trasfModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-2 sm:my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">
                {trasfEditing ? 'Modifica trasferimento' : 'Nuovo trasferimento'}
              </h2>
              <button onClick={() => setTrasfModalOpen(false)} className="text-slate-400 hover:text-slate-700 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div>
                <label className={labelClass}>Magazziniere</label>
                <select
                  value={trasfMagazziniere ?? ''}
                  onChange={(e) => setTrasfMagazziniere(e.target.value ? Number(e.target.value) : null)}
                  className={inputClass + ' cursor-pointer'}
                >
                  <option value="">Nessuno</option>
                  {[...magazzinieri].sort((a, b) => (a.label_magazziniere ?? '').localeCompare(b.label_magazziniere ?? '', 'it', { sensitivity: 'base' })).map((m) => (
                    <option key={m.id_magazziniere} value={m.id_magazziniere}>{m.label_magazziniere}</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 mt-1">Facoltativo</p>
              </div>

              <div>
                <label className={labelClass}>Socio che preleva <span className="text-red-500">*</span></label>
                <SocioSelect
                  value={trasfSocio}
                  onChange={(v) => setTrasfSocio(v)}
                />
              </div>

              {trasfError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {trasfError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={() => setTrasfModalOpen(false)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={handleSaveTrasferimento}
                disabled={trasfSaving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                {trasfSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {trasfEditing ? 'Salva modifiche' : 'Crea trasferimento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modulo riga movimento (condiviso, a livello tab) */}
      <RigaMaterialeModal
        open={rigaModalTrasfId !== null}
        tipoDestinazione={tipo}
        idDestinazione={rigaModalTrasfId}
        idPadre={idDestinazione}
        movimentiDestinazione={righe}
        trasferimenti={trasferimentiMenu}
        trasferimentoCorrente={rigaModalTrasfId}
        articoloFisso={rigaArticoloFisso}
        initial={rigaEditing}
        onClose={() => setRigaModalTrasfId(null)}
        onSaved={async () => {
          await load();
          await loadArticoli();
          onChanged();
        }}
        onRicarica={async () => {
          await load();
          await loadArticoli();
        }}
      />

      {/* Modale conferma eliminazione trasferimento */}
      {deleteTrasf && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Elimina trasferimento</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Vuoi eliminare il trasferimento di <strong>{socioLabel(deleteTrasf.id_socio)}</strong>? Questa azione è irreversibile.
                </p>
                {righeDi(deleteTrasf.id).length > 0 && (
                  <p className="text-sm text-blu-logo mt-2 font-medium">
                    Verranno eliminati anche {righeDi(deleteTrasf.id).length} movimenti di materiale.
                  </p>
                )}
                {deleteError && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mt-2">
                    {deleteError}
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setDeleteTrasf(null); setDeleteError(null); }}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={handleDeleteTrasferimento}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition"
              >
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale conferma eliminazione riga movimento */}
      {deleteRiga && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Elimina movimento</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  Vuoi eliminare il movimento del <strong>{fmtData(deleteRiga.data_trasferimento_materiale)}</strong>{' '}
                  ({deleteRiga.ingresso_uscita}, {articoliMappa.get(deleteRiga.codice_articolo ?? '')?.label_articolo ?? deleteRiga.codice_articolo})?
                  Questa azione è irreversibile.
                </p>
                {deleteError && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mt-2">
                    {deleteError}
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setDeleteRiga(null); setDeleteError(null); }}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Annulla
              </button>
              <button
                onClick={handleDeleteRiga}
                disabled={eliminandoRiga}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition"
              >
                {eliminandoRiga && <Loader2 className="w-4 h-4 animate-spin" />}
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}