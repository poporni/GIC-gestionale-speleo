import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Database, Download, Loader2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useConfigurazione } from '@/lib/ConfigurazioneContext';
import { VERSIONE } from '@/lib/versione';

interface Copia {
  id: number;
  creato_il: string;
  versione_app: string | null;
  righe: number;
}

const GIORNI_AVVISO = 30;

const formatta = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });

export default function BackupDati() {
  const { config } = useConfigurazione();
  const [copie, setCopie] = useState<Copia[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [lavoro, setLavoro] = useState<string | null>(null);

  const carica = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('backup_dati')
      .select('id, creato_il, versione_app, righe')
      .order('id', { ascending: false });
    if (error) {
      setErrore(
        /backup_dati/.test(error.message)
          ? "La funzione di backup non è ancora attiva nel database: esegui lo script database/migrazioni/003_backup.sql nel SQL Editor di Supabase."
          : error.message,
      );
    } else {
      setErrore(null);
      setCopie((data ?? []) as Copia[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { carica(); }, [carica]);

  const nomeFile = (iso: string) => {
    const base = (config.nome_gruppo || 'gestionale')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'gestionale';
    const d = new Date(iso);
    const due = (n: number) => String(n).padStart(2, '0');
    return `backup_${base}_${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}_${due(d.getHours())}${due(d.getMinutes())}.json`;
  };

  const scarica = async (c: Copia) => {
    setErrore(null);
    setLavoro(`scarica-${c.id}`);
    const { data, error } = await supabase.from('backup_dati').select('contenuto').eq('id', c.id).single();
    setLavoro(null);
    if (error || !data) { setErrore(error?.message ?? 'Copia non trovata'); return; }
    const file = {
      formato: 'gestionale-speleo-backup',
      versione_app: c.versione_app,
      creato_il: c.creato_il,
      tabelle: (data as { contenuto: unknown }).contenuto,
    };
    const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nomeFile(c.creato_il);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const creaEScarica = async () => {
    setErrore(null);
    setLavoro('crea');
    const { data, error } = await supabase.rpc('crea_backup', { p_versione: VERSIONE });
    if (error) { setLavoro(null); setErrore(error.message); return; }
    const { data: lista } = await supabase
      .from('backup_dati')
      .select('id, creato_il, versione_app, righe')
      .order('id', { ascending: false });
    const elenco = (lista ?? []) as Copia[];
    setCopie(elenco);
    setLavoro(null);
    const nuova = elenco.find((c) => c.id === Number(data));
    if (nuova) await scarica(nuova);
  };

  const elimina = async (c: Copia) => {
    if (!window.confirm(`Eliminare la copia del ${formatta(c.creato_il)}?`)) return;
    setErrore(null);
    setLavoro(`elimina-${c.id}`);
    const { error } = await supabase.from('backup_dati').delete().eq('id', c.id);
    setLavoro(null);
    if (error) { setErrore(error.message); return; }
    carica();
  };

  const ultima = copie[0] ? new Date(copie[0].creato_il) : null;
  const giorni = ultima ? Math.floor((Date.now() - ultima.getTime()) / 86400000) : null;
  const vecchia = giorni === null || giorni > GIORNI_AVVISO;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
      <div>
        <h4 className="font-semibold text-blu-logo flex items-center gap-2">
          <Database className="w-4 h-4" /> Backup dei dati
        </h4>
        <p className="text-sm text-slate-500 mt-0.5">
          Salva una copia di tutte le tabelle nel database (si conservano le ultime 10) e la scarica sul tuo computer come file.
          Il piano gratuito di Supabase non fa backup automatici: scarica una copia dopo le modifiche importanti e a fine anno.
        </p>
      </div>

      {!loading && !errore && vecchia && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{giorni === null ? 'Non è ancora stato fatto nessun backup.' : `L'ultimo backup risale a ${giorni} giorni fa.`}</p>
        </div>
      )}

      {errore && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{errore}</p>
        </div>
      )}

      <button
        onClick={creaEScarica}
        disabled={lavoro !== null}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 disabled:opacity-60 transition"
      >
        {lavoro === 'crea' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
        Crea backup e scarica
      </button>

      {loading ? (
        <p className="text-sm text-slate-500">Caricamento…</p>
      ) : (
        copie.length > 0 && (
          <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
            {copie.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800">{formatta(c.creato_il)}</p>
                  <p className="text-xs text-slate-500">{c.righe} righe{c.versione_app ? ` · versione ${c.versione_app}` : ''}</p>
                </div>
                <button
                  onClick={() => scarica(c)}
                  disabled={lavoro !== null}
                  className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-medium hover:bg-slate-200 disabled:opacity-60"
                >
                  {lavoro === `scarica-${c.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  Scarica
                </button>
                <button
                  onClick={() => elimina(c)}
                  disabled={lavoro !== null}
                  title="Elimina questa copia"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      <p className="text-xs text-slate-500">
        Attenzione: il file contiene i dati personali dei soci. Conservalo in un posto sicuro e non condividerlo.
        Una copia dentro lo stesso progetto protegge dagli errori, non dalla perdita del progetto: tieni anche il file scaricato.
      </p>
    </div>
  );
}
