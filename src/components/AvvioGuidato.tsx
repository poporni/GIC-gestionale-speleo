import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Compass, Loader2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import { useConfigurazione } from '@/lib/ConfigurazioneContext';
import type { PageKey } from '@/components/Layout';
import { VERSIONE } from '@/lib/versione';

interface Props {
  passo: number;
  onPasso: (p: number) => void;
  /** porta l'admin alla pagina indicata e riduce l'avvio guidato a un pulsante */
  onVai: (pagina: PageKey) => void;
  /** chiude per ora (riappare al prossimo accesso) */
  onPiuTardi: () => void;
  /** segnato come completato: non si ripropone più */
  onConcludi: () => void;
}

interface Stato {
  tipologie: number;
  soci: number;
  magazzinieri: number;
  utenti: number;
}

interface SocioMin { id_socio: number; label_socio: string | null }

const conta = async (tabella: string): Promise<number> => {
  const { count } = await supabase.from(tabella).select('*', { count: 'exact', head: true });
  return count ?? 0;
};

const btnPrimario =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition';
const btnSecondario =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition';

export default function AvvioGuidato({ passo, onPasso, onVai, onPiuTardi, onConcludi }: Props) {
  const { idSocio, ricaricaProfilo } = useRole();
  const { config } = useConfigurazione();
  const [stato, setStato] = useState<Stato | null>(null);
  const [soci, setSoci] = useState<SocioMin[]>([]);
  const [socioScelto, setSocioScelto] = useState('');
  const [collegando, setCollegando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [concludendo, setConcludendo] = useState(false);
  /* Passi solo informativi: si spuntano quando vengono visti (memorizzato finché la scheda resta aperta) */
  const [visti, setVisti] = useState<number[]>(() => {
    try { return JSON.parse(sessionStorage.getItem('avvio_visti') ?? '[]') as number[]; } catch { return []; }
  });
  useEffect(() => {
    setVisti((v) => {
      if (v.includes(passo)) return v;
      const nuovo = [...v, passo];
      try { sessionStorage.setItem('avvio_visti', JSON.stringify(nuovo)); } catch { /* memoria non disponibile: nessun problema */ }
      return nuovo;
    });
  }, [passo]);

  const carica = useCallback(async () => {
    const [tipologie, nSoci, magazzinieri, utenti, elenco] = await Promise.all([
      conta('tipologia_materiale'),
      conta('soci'),
      conta('magazzinieri'),
      conta('profili_utenti'),
      supabase.from('soci').select('id_socio, label_socio').order('label_socio'),
    ]);
    setStato({ tipologie, soci: nSoci, magazzinieri, utenti });
    setSoci((elenco.data ?? []) as SocioMin[]);
  }, []);

  useEffect(() => { carica(); }, [carica]);

  const collega = async () => {
    if (!socioScelto) return;
    setErrore(null);
    setCollegando(true);
    const { error } = await supabase.rpc('collega_mio_account', { p_id_socio: Number(socioScelto) });
    setCollegando(false);
    if (error) { setErrore(error.message); return; }
    await ricaricaProfilo();
  };

  const concludi = async () => {
    setErrore(null);
    setConcludendo(true);
    const { error } = await supabase.from('configurazione_gruppo').update({ avvio_completato: true }).eq('id', 1);
    setConcludendo(false);
    if (error) { setErrore(error.message); return; }
    onConcludi();
  };

  const Vai = ({ pagina, testo }: { pagina: PageKey; testo: string }) => (
    <button onClick={() => onVai(pagina)} className={btnPrimario}>
      {testo}
      <ChevronRight className="w-4 h-4" />
    </button>
  );

  interface Passo {
    titolo: string;
    breve: string;
    /** true/false = controllo automatico; null = solo informativo */
    fatto: boolean | null;
    corpo: ReactNode;
  }

  const passi: Passo[] = [
    {
      titolo: 'Benvenuto',
      breve: 'Benvenuto',
      fatto: null,
      corpo: (
        <>
          <p>
            Questa procedura ti guida nella prima configurazione del gestionale del tuo gruppo, in pochi passi. Alcuni passi
            si spuntano da soli quando l'operazione è stata fatta.
          </p>
          <p>
            Puoi uscire e riprendere quando vuoi: «Più tardi» ti riporta qui al prossimo accesso, mentre «Concludi»
            (all'ultimo passo) la nasconde. Si può riaprire in qualunque momento da <b>Configurazione → Avvio guidato</b>.
          </p>
          <p className="text-slate-500">Versione dell'app: {VERSIONE}.</p>
        </>
      ),
    },
    {
      titolo: 'Nome del gruppo e colori',
      breve: 'Nome e colori',
      fatto: config.nome_gruppo.trim() !== '',
      corpo: (
        <>
          <p>
            In <b>Configurazione</b> scrivi il nome del tuo gruppo e scegli i quattro colori.
            Compaiono nella schermata di accesso, nei PDF e nelle immagini esportate.
          </p>
          <p className="text-slate-500">Dopo aver scritto tutto premi «Salva nome e colori».</p>
          <Vai pagina="configurazione" testo="Apri Configurazione" />
        </>
      ),
    },
    {
      titolo: 'Loghi',
      breve: 'Loghi',
      fatto: !!config.logo_file,
      corpo: (
        <>
          <p>
            Sempre in <b>Configurazione</b> carica due loghi in formato PNG (massimo 2 MB ciascuno): uno per lo schermo,
            meglio quadrato e con sfondo trasparente, e uno più largo per l'intestazione di PDF e immagini. Se non carichi il
            secondo, i PDF usano il primo.
          </p>
          <Vai pagina="configurazione" testo="Apri Configurazione" />
        </>
      ),
    },
    {
      titolo: 'Permessi del magazzino',
      breve: 'Permessi',
      fatto: null,
      corpo: (
        <>
          <p>
            In <b>Configurazione</b> decidi chi può gestire articoli, tipologie, carico/scarico e movimentazione
            (solo admin, admin e magazzinieri, oppure tutti) e se la pagina Soci e i contatti dei soci sono visibili agli
            utenti semplici. I valori predefiniti sono prudenti: controllali.
          </p>
          <Vai pagina="configurazione" testo="Apri Configurazione" />
        </>
      ),
    },
    {
      titolo: 'Tipologie di articoli',
      breve: 'Tipologie',
      fatto: stato ? stato.tipologie > 0 : false,
      corpo: (
        <>
          <p>
            Le tipologie sono le categorie del materiale (corde, moschettoni, ancoraggi…). Creale prima degli articoli: ogni
            articolo appartiene a una tipologia.
          </p>
          <p className="text-slate-500">Tipologie presenti: {stato?.tipologie ?? '…'}.</p>
          <Vai pagina="tipologie" testo="Apri Tipologie articoli" />
        </>
      ),
    },
    {
      titolo: 'Soci',
      breve: 'Soci',
      fatto: stato ? stato.soci > 0 : false,
      corpo: (
        <>
          <p>
            Inserisci i soci del gruppo, a partire da te. Indica l'anno di associazione: un socio senza anno nasce non attivo
            e senza periodo di attività. I periodi di attività si gestiscono dalla scheda del socio.
          </p>
          <p className="text-slate-500">Soci presenti: {stato?.soci ?? '…'}.</p>
          <Vai pagina="soci" testo="Apri Soci" />
        </>
      ),
    },
    {
      titolo: 'Collega il tuo account al tuo socio',
      breve: 'Il tuo account',
      fatto: idSocio != null,
      corpo: (
        <>
          {idSocio != null ? (
            <p className="text-green-700 font-medium">Fatto: il tuo account è collegato a un socio.</p>
          ) : stato && stato.soci === 0 ? (
            <p className="text-slate-500">Il tuo accesso non è ancora collegato a un socio. Prima inserisci almeno il tuo socio (passo precedente).</p>
          ) : (
            <>
              <p>
                Il tuo accesso di amministratore non è ancora collegato a un socio: collegandolo, l'app sa chi sei (per esempio
                come compilatore delle relazioni e nel tuo profilo).
              </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={socioScelto}
                onChange={(e) => setSocioScelto(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 min-w-[14rem]"
              >
                <option value="">Scegli il tuo nome…</option>
                {soci.map((s) => (
                  <option key={s.id_socio} value={s.id_socio}>{s.label_socio}</option>
                ))}
              </select>
              <button onClick={collega} disabled={!socioScelto || collegando} className={btnPrimario}>
                {collegando && <Loader2 className="w-4 h-4 animate-spin" />}
                Collega
              </button>
            </div>
            </>
          )}
        </>
      ),
    },
    {
      titolo: 'Magazzinieri',
      breve: 'Magazzinieri',
      fatto: stato ? stato.magazzinieri > 0 : false,
      corpo: (
        <>
          <p>
            Indica i soci che gestiscono il materiale: potranno registrare consegne e riconsegne, secondo i permessi
            impostati. Un magazziniere deve essere un socio attivo.
          </p>
          <p className="text-slate-500">Magazzinieri presenti: {stato?.magazzinieri ?? '…'}.</p>
          <Vai pagina="magazzinieri" testo="Apri Magazzinieri" />
        </>
      ),
    },
    {
      titolo: 'Utenze per gli altri soci',
      breve: 'Utenze',
      fatto: stato ? stato.utenti > 1 : false,
      corpo: (
        <>
          <p>
            Chi deve accedere all'app ha bisogno di un'utenza. Si crea dalla scheda del socio (pulsante per creare l'utenza):
            email e ruolo; al primo accesso il socio sceglie la propria password. Non esiste registrazione libera: solo tu
            puoi creare gli accessi.
          </p>
          <p className="text-slate-500">Utenze presenti (compresa la tua): {stato?.utenti ?? '…'}.</p>
          <Vai pagina="soci" testo="Apri Soci" />
        </>
      ),
    },
    {
      titolo: 'Fine',
      breve: 'Fine',
      fatto: null,
      corpo: (
        <>
          <p>Ottimo: l'app è pronta. Qualche promemoria utile:</p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><b>Backup:</b> il piano gratuito di Supabase non li fa da solo. Da <b>Configurazione → Backup dei dati</b> crei e scarichi una copia: fallo dopo le modifiche importanti e a fine anno.</li>
            <li><b>Pausa:</b> un progetto Supabase gratuito non usato per una settimana viene messo in pausa: basta un accesso a settimana.</li>
            <li><b>Controlli:</b> lo script <code>integrita_dati.sql</code> verifica sicurezza e coerenza dei dati.</li>
            <li><b>Aggiornamenti:</b> leggi le novità nel file CHANGELOG del progetto prima di aggiornare.</li>
          </ul>
        </>
      ),
    },
  ];

  const n = passi.length;
  const corrente = Math.min(Math.max(passo, 0), n - 1);
  const p = passi[corrente];
  const ultimo = corrente === n - 1;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-blu-logo/60">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200 shrink-0">
          <Compass className="w-5 h-5 text-blu-logo shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Avvio guidato · passo {corrente + 1} di {n}</p>
            <h3 className="text-base font-semibold text-blu-logo truncate">{p.titolo}</h3>
          </div>
          <button onClick={onPiuTardi} className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Più tardi">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Indicatore dei passi */}
        <div className="flex items-center gap-1.5 px-5 py-3 border-b border-slate-100 overflow-x-auto shrink-0">
          {passi.map((q, i) => (
            <button
              key={q.titolo}
              onClick={() => onPasso(i)}
              title={q.breve}
              className={`shrink-0 w-7 h-7 rounded-full text-xs font-semibold flex items-center justify-center transition ${
                i === corrente
                  ? 'bg-blu-logo text-white'
                  : q.fatto || (q.fatto === null && visti.includes(i))
                  ? 'bg-green-100 text-green-700'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              {(q.fatto || (q.fatto === null && visti.includes(i))) && i !== corrente ? <Check className="w-3.5 h-3.5" /> : i + 1}
            </button>
          ))}
        </div>

        <div className="px-5 py-5 space-y-3 text-sm text-slate-700 overflow-y-auto">
          {p.fatto === true && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-green-50 text-green-700 border border-green-200 px-3 py-1 text-xs font-medium">
              <Check className="w-3.5 h-3.5" /> Già fatto
            </div>
          )}
          {p.corpo}
          {errore && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{errore}</div>
          )}
        </div>

        <div className="flex items-center gap-2 px-5 py-4 border-t border-slate-200 shrink-0">
          <button onClick={() => onPasso(corrente - 1)} disabled={corrente === 0} className={btnSecondario}>
            <ChevronLeft className="w-4 h-4" /> Indietro
          </button>
          <button onClick={onPiuTardi} className="ml-auto text-sm text-slate-500 hover:text-slate-800 px-2">
            Più tardi
          </button>
          {ultimo ? (
            <button onClick={concludi} disabled={concludendo} className={btnPrimario}>
              {concludendo && <Loader2 className="w-4 h-4 animate-spin" />}
              Concludi
            </button>
          ) : (
            <button onClick={() => onPasso(corrente + 1)} className={btnPrimario}>
              Avanti <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
