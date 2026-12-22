import { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Pencil, Trash2, Loader2, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useRole } from '@/lib/RoleContext';
import { erroreStrutturaMancante } from '@/lib/versioneDb';
import { aggiornaNotifiche } from '@/lib/notificheEvento';

interface Commento {
  id: number;
  user_id: string;
  id_socio: number | null;
  testo: string;
  creato_il: string;
  modificato_il: string | null;
  soci: { label_socio: string | null } | null;
}

interface Props {
  /* una sola delle due: la relazione a cui si riferiscono i commenti */
  idAttivita?: string;
  idUscita?: string;
  /* socio che ha compilato la relazione (può modificare ed eliminare tutti i commenti) */
  idSocioCompilatore: number | null;
  /* commento da evidenziare (arrivando da una notifica) */
  evidenzia?: number | null;
}

const fmt = (s: string) =>
  new Date(s).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function CommentiRelazione({ idAttivita, idUscita, idSocioCompilatore, evidenzia }: Props) {
  const { user } = useAuth();
  const { isAdmin, idSocio } = useRole();
  const [commenti, setCommenti] = useState<Commento[]>([]);
  const [loading, setLoading] = useState(true);
  const [nonDisponibile, setNonDisponibile] = useState(false);
  const [nuovo, setNuovo] = useState('');
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [inModifica, setInModifica] = useState<number | null>(null);
  const [testoModifica, setTestoModifica] = useState('');
  const [daEliminare, setDaEliminare] = useState<number | null>(null);

  const chiave = idAttivita ? 'id_attivita' : 'id_uscita';
  const valore = idAttivita ?? idUscita ?? '';

  const carica = useCallback(async () => {
    const { data, error } = await supabase
      .from('commenti_relazioni')
      .select('id, user_id, id_socio, testo, creato_il, modificato_il, soci(label_socio)')
      .eq(chiave, valore)
      .order('creato_il', { ascending: true });
    if (error) {
      if (erroreStrutturaMancante(error)) setNonDisponibile(true);
      else setErrore(error.message);
    } else {
      const elenco = (data ?? []) as unknown as Commento[];
      setCommenti(elenco);
      /* guardare i commenti li fa risultare letti nelle notifiche */
      const altrui = elenco.filter((c) => c.user_id !== user?.id).map((c) => c.id);
      if (altrui.length > 0) {
        void supabase.rpc('segna_notifiche_lette', { p_ids: altrui }).then(({ error: e }) => { if (!e) aggiornaNotifiche(); });
      }
    }
    setLoading(false);
  }, [chiave, valore, user?.id]);

  useEffect(() => { setLoading(true); setErrore(null); carica(); }, [carica]);

  /* Chi può modificare/eliminare un commento: l'autore, chi ha compilato la relazione, un admin */
  const puoGestire = (c: Commento) =>
    isAdmin || c.user_id === user?.id || (idSocio != null && idSocio === idSocioCompilatore);

  const invia = async () => {
    const testo = nuovo.trim();
    if (!testo) return;
    setErrore(null);
    if (idSocio == null) {
      setErrore('Il tuo utente non è collegato a nessun socio, quindi non puoi scrivere commenti.');
      return;
    }
    setInvio(true);
    const { error } = await supabase.from('commenti_relazioni').insert({ [chiave]: valore, testo });
    setInvio(false);
    if (error) { setErrore(error.message); return; }
    setNuovo('');
    await carica();
  };

  const salvaModifica = async () => {
    if (inModifica == null) return;
    const testo = testoModifica.trim();
    if (!testo) return;
    setErrore(null);
    const { data, error } = await supabase.from('commenti_relazioni').update({ testo }).eq('id', inModifica).select('id');
    if (error) { setErrore(error.message); return; }
    if (!data || data.length === 0) {
      setErrore('Questo commento può essere modificato solo da chi lo ha scritto, da chi ha compilato la relazione o da un amministratore.');
      return;
    }
    setInModifica(null);
    await carica();
  };

  const elimina = async (id: number) => {
    setErrore(null);
    const { data, error } = await supabase.from('commenti_relazioni').delete().eq('id', id).select('id');
    setDaEliminare(null);
    if (error) { setErrore(error.message); return; }
    if (!data || data.length === 0) {
      setErrore('Questo commento può essere eliminato solo da chi lo ha scritto, da chi ha compilato la relazione o da un amministratore.');
      return;
    }
    await carica();
  };

  /* porta in vista il commento indicato dalla notifica */
  useEffect(() => {
    if (loading || evidenzia == null) return;
    document.getElementById(`commento-${evidenzia}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [loading, evidenzia, commenti.length]);

  if (nonDisponibile) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-blu-logo" />
        <h3 className="font-semibold text-blu-logo text-sm">
          Commenti{commenti.length > 0 ? ` (${commenti.length})` : ''}
        </h3>
      </div>

      {loading && <div className="flex justify-center py-3"><Loader2 className="w-5 h-5 animate-spin text-blu-logo" /></div>}

      {!loading && commenti.length === 0 && <p className="text-sm text-slate-400">Nessun commento.</p>}

      {!loading && commenti.map((c) => (
        <div
          key={c.id}
          id={`commento-${c.id}`}
          className={`rounded-xl px-4 py-3 border ${c.id === evidenzia ? 'bg-giallo-sfondo border-giallo-logo ring-2 ring-giallo-logo/50' : 'bg-slate-50 border-slate-100'}`}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{c.soci?.label_socio ?? 'Utente'}</span>
              {' · '}{fmt(c.creato_il)}
              {c.modificato_il && <span className="italic"> · modificato</span>}
            </p>
            {puoGestire(c) && inModifica !== c.id && (
              <div className="flex gap-1 shrink-0">
                <button
                  onClick={() => { setInModifica(c.id); setTestoModifica(c.testo); setErrore(null); }}
                  title="Modifica" className="p-1 rounded-lg text-slate-400 hover:text-blu-logo hover:bg-giallo-sfondo transition"
                ><Pencil className="w-3.5 h-3.5" /></button>
                <button
                  onClick={() => setDaEliminare(c.id)}
                  title="Elimina" className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                ><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            )}
          </div>

          {inModifica === c.id ? (
            <div className="mt-2 space-y-2">
              <textarea
                value={testoModifica}
                onChange={(e) => setTestoModifica(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30"
              />
              <div className="flex justify-end gap-2">
                <button onClick={() => setInModifica(null)} className="px-3 py-1.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100 transition">Annulla</button>
                <button onClick={salvaModifica} className="px-3 py-1.5 rounded-lg bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 transition">Salva</button>
              </div>
            </div>
          ) : daEliminare === c.id ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-600">Eliminare questo commento?</span>
              <button onClick={() => elimina(c.id)} className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition">Elimina</button>
              <button onClick={() => setDaEliminare(null)} className="px-3 py-1 rounded-lg text-xs text-slate-600 hover:bg-slate-100 transition">Annulla</button>
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-700 whitespace-pre-line">{c.testo}</p>
          )}
        </div>
      ))}

      {errore && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{errore}</div>}

      <div className="space-y-2">
        <textarea
          value={nuovo}
          onChange={(e) => setNuovo(e.target.value)}
          rows={2}
          placeholder="Scrivi un commento…"
          className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition resize-none"
        />
        <div className="flex justify-end">
          <button
            onClick={invia}
            disabled={invio || !nuovo.trim()}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {invio ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Commenta
          </button>
        </div>
      </div>
    </div>
  );
}
