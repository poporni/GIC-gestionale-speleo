import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X, Loader2, AlertCircle, ListChecks } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import PageLoader from '@/components/PageLoader';
import { erroreStrutturaMancante } from '@/lib/versioneDb';

type Scheda = 'tipi_attivita' | 'tipi_progetto' | 'persone_esterne';

interface Riga {
  id: number;
  nome: string;
  usi: number;
}

const inputClass =
  'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';

/* Dove si usa ogni elenco: tabella e colonna delle relazioni (serve a contare e ad aggiornare i nomi) */
const USI: Record<Scheda, { tabella: string; colonna: string }[]> = {
  tipi_attivita: [
    { tabella: 'attivita', colonna: 'tipo_attivita' },
    { tabella: 'uscite_di_progetto', colonna: 'tipo_uscita' },
  ],
  tipi_progetto: [{ tabella: 'progetti', colonna: 'tipo_progetto' }],
  persone_esterne: [],
};

const TESTI: Record<Scheda, { titolo: string; vuoto: string; nuovo: string; aiuto: string }> = {
  tipi_attivita: {
    titolo: 'Tipi di attività',
    vuoto: 'Nessun tipo di attività.',
    nuovo: 'Nuovo tipo',
    aiuto: 'Questi tipi vengono proposti quando si registra un\'attività o un\'uscita di progetto. Eliminare un tipo lo toglie solo dalle proposte: le relazioni già registrate restano come sono.',
  },
  tipi_progetto: {
    titolo: 'Tipi di progetto',
    vuoto: 'Nessun tipo di progetto.',
    nuovo: 'Nuovo tipo',
    aiuto: 'Questi tipi vengono proposti quando si crea un progetto. Eliminare un tipo lo toglie solo dalle proposte: i progetti già registrati restano come sono.',
  },
  persone_esterne: {
    titolo: 'Persone esterne',
    vuoto: 'Nessuna persona esterna.',
    nuovo: 'Nuova persona',
    aiuto: 'Organizzatori e ospiti che non sono soci. I nomi si aggiungono da soli quando vengono usati in una relazione e vengono riproposti nelle volte successive. Eliminare un nome lo toglie solo dalle proposte: le relazioni già registrate restano come sono.',
  },
};

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

async function contaUsi(scheda: Scheda, nomi: string[]): Promise<Map<string, number>> {
  const conteggi = new Map<string, number>();
  const aggiungi = (n: string | null | undefined) => {
    const k = norm(n);
    if (k) conteggi.set(k, (conteggi.get(k) ?? 0) + 1);
  };
  if (scheda === 'persone_esterne') {
    const risp = await Promise.all(
      ['attivita', 'progetti', 'uscite_di_progetto', 'pianificazione'].map((t) =>
        supabase.from(t).select('organizzatore, ospiti_partecipanti')),
    );
    for (const r of risp) {
      for (const riga of (r.data ?? []) as { organizzatore: string | null; ospiti_partecipanti: string[] | null }[]) {
        const inRelazione = new Set<string>();
        if (riga.organizzatore) inRelazione.add(norm(riga.organizzatore));
        (riga.ospiti_partecipanti ?? []).forEach((o) => inRelazione.add(norm(o)));
        inRelazione.forEach((k) => { if (k) conteggi.set(k, (conteggi.get(k) ?? 0) + 1); });
      }
    }
  } else {
    for (const u of USI[scheda]) {
      const { data } = await supabase.from(u.tabella).select(u.colonna);
      ((data ?? []) as unknown as Record<string, string | null>[]).forEach((r) => aggiungi(r[u.colonna]));
    }
  }
  void nomi;
  return conteggi;
}

function ElencoGestione({ scheda }: { scheda: Scheda }) {
  const t = TESTI[scheda];
  const [righe, setRighe] = useState<Riga[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aggiornare, setAggiornare] = useState(false);

  const [modale, setModale] = useState<{ id: number | null } | null>(null);
  const [nome, setNome] = useState('');
  const [aggiornaStorico, setAggiornaStorico] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [daEliminare, setDaEliminare] = useState<Riga | null>(null);
  const [svuota, setSvuota] = useState(false);
  const [working, setWorking] = useState(false);
  const [azioneError, setAzioneError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.from(scheda).select('id, nome').order('nome');
    if (err) {
      if (erroreStrutturaMancante(err)) setAggiornare(true);
      else setError(err.message);
      setLoading(false);
      return;
    }
    const elenco = (data ?? []) as { id: number; nome: string }[];
    const conteggi = await contaUsi(scheda, elenco.map((r) => r.nome));
    setRighe(
      elenco
        .map((r) => ({ ...r, usi: conteggi.get(norm(r.nome)) ?? 0 }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'it', { sensitivity: 'base' })),
    );
    setLoading(false);
  }, [scheda]);

  useEffect(() => { load(); }, [load]);

  const apriNuovo = () => { setModale({ id: null }); setNome(''); setFormError(null); };
  const apriModifica = (r: Riga) => { setModale({ id: r.id }); setNome(r.nome); setAggiornaStorico(true); setFormError(null); };

  const salva = async () => {
    if (!modale) return;
    const nuovo = nome.trim();
    if (!nuovo) { setFormError('Il nome è obbligatorio.'); return; }
    if (righe.some((r) => r.id !== modale.id && norm(r.nome) === norm(nuovo))) {
      setFormError('Nell\'elenco esiste già un nome uguale.');
      return;
    }
    setSaving(true);
    setFormError(null);
    if (modale.id == null) {
      const { error: err } = await supabase.from(scheda).insert({ nome: nuovo });
      if (err) { setSaving(false); setFormError(err.message); return; }
    } else {
      const vecchio = righe.find((r) => r.id === modale.id)!;
      if (scheda === 'persone_esterne') {
        const { error: err } = await supabase.rpc('rinomina_persona_esterna', {
          p_id: modale.id, p_nuovo: nuovo, p_aggiorna_storico: aggiornaStorico,
        });
        if (err) { setSaving(false); setFormError(err.message); return; }
      } else {
        const { error: err } = await supabase.from(scheda).update({ nome: nuovo }).eq('id', modale.id);
        if (err) { setSaving(false); setFormError(err.message); return; }
        if (aggiornaStorico && vecchio.nome !== nuovo) {
          for (const u of USI[scheda]) {
            const { error: e2 } = await supabase.from(u.tabella).update({ [u.colonna]: nuovo }).eq(u.colonna, vecchio.nome);
            if (e2) { setSaving(false); setFormError(`Nome cambiato nell'elenco, ma non in tutte le relazioni: ${e2.message}`); await load(); return; }
          }
        }
      }
    }
    setSaving(false);
    setModale(null);
    await load();
  };

  const elimina = async () => {
    if (!daEliminare) return;
    setWorking(true);
    setAzioneError(null);
    const { error: err } = await supabase.from(scheda).delete().eq('id', daEliminare.id);
    setWorking(false);
    if (err) { setAzioneError(err.message); return; }
    setDaEliminare(null);
    await load();
  };

  const svuotaElenco = async () => {
    setWorking(true);
    setAzioneError(null);
    const { error: err } = await supabase.from(scheda).delete().gt('id', 0);
    setWorking(false);
    if (err) { setAzioneError(err.message); return; }
    setSvuota(false);
    await load();
  };

  if (aggiornare) {
    return (
      <div className="rounded-xl bg-giallo-sfondo border border-giallo-logo px-4 py-3 text-sm text-blu-logo">
        Questo elenco richiede l'aggiornamento del database alla versione 1.4.0. Segui le istruzioni nell'avviso in alto.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">{t.aiuto}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-blu-logo">{t.titolo}</h3>
        <div className="flex gap-2">
          {righe.length > 0 && (
            <button
              onClick={() => { setAzioneError(null); setSvuota(true); }}
              className="px-3.5 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 transition whitespace-nowrap"
            >
              Svuota elenco
            </button>
          )}
          <button
            onClick={apriNuovo}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t.nuovo}
          </button>
        </div>
      </div>

      {loading && <PageLoader text="Caricamento…" />}

      {!loading && error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && righe.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 flex flex-col items-center py-14 text-slate-400">
          <ListChecks className="w-12 h-12 mb-3" />
          <p className="text-sm">{t.vuoto}</p>
        </div>
      )}

      {!loading && !error && righe.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 font-medium">
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3 text-center">Usato in</th>
                  <th className="px-4 py-3 text-center">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {righe.map((r) => (
                  <tr key={r.id} className="hover:bg-giallo-sfondo/60 transition">
                    <td className="px-4 py-3 text-slate-800">{r.nome}</td>
                    <td className="px-4 py-3 text-center text-slate-600">{r.usi} {r.usi === 1 ? 'relazione' : 'relazioni'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <button onClick={() => apriModifica(r)} title="Modifica"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button onClick={() => { setAzioneError(null); setDaEliminare(r); }} title="Elimina"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modale && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-blu-logo">{modale.id == null ? t.nuovo : 'Modifica nome'}</h2>
              <button onClick={() => setModale(null)} className="text-slate-400 hover:text-slate-700 transition"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-blu-logo mb-1.5">Nome <span className="text-red-500">*</span></label>
                <input value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} autoFocus />
              </div>
              {modale.id != null && (
                <label className="flex items-start gap-2 text-sm text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={aggiornaStorico} onChange={(e) => setAggiornaStorico(e.target.checked)} className="mt-0.5" />
                  <span>Cambia il nome anche nelle relazioni già registrate</span>
                </label>
              )}
              {formError && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{formError}</div>}
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setModale(null)} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Annulla</button>
              <button onClick={salva} disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 transition">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Salva
              </button>
            </div>
          </div>
        </div>
      )}

      {(daEliminare || svuota) && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-blu-logo/50 overflow-y-auto overscroll-contain">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0"><Trash2 className="w-5 h-5 text-red-600" /></div>
              <div>
                <p className="font-semibold text-slate-800">{svuota ? 'Svuota elenco' : 'Elimina dall\'elenco'}</p>
                <p className="text-sm text-slate-500 mt-0.5">
                  {svuota
                    ? `Vuoi togliere tutti i ${righe.length} nomi dall'elenco? Le relazioni già registrate restano come sono.`
                    : `Vuoi togliere «${daEliminare!.nome}» dall'elenco? Le relazioni già registrate restano come sono.`}
                </p>
              </div>
            </div>
            {azioneError && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{azioneError}</div>}
            <div className="flex justify-end gap-2">
              <button onClick={() => { setDaEliminare(null); setSvuota(false); }} className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition">Annulla</button>
              <button onClick={svuota ? svuotaElenco : elimina} disabled={working}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 transition">
                {working && <Loader2 className="w-4 h-4 animate-spin" />}
                {svuota ? 'Svuota' : 'Elimina'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Elenchi() {
  const { isAdmin } = useRole();
  const [scheda, setScheda] = useState<Scheda>('tipi_attivita');

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
        Questa pagina è riservata agli amministratori.
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap gap-1 p-1 bg-white rounded-xl border border-slate-200 w-fit">
        {(Object.keys(TESTI) as Scheda[]).map((k) => (
          <button
            key={k}
            onClick={() => setScheda(k)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              scheda === k ? 'bg-giallo-logo text-blu-logo shadow-sm' : 'text-slate-500 hover:text-blu-logo'
            }`}
          >
            {TESTI[k].titolo}
          </button>
        ))}
      </div>
      <ElencoGestione key={scheda} scheda={scheda} />
    </div>
  );
}
