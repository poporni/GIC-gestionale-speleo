import BackupDati from '@/components/BackupDati';
import { useEffect, useState, useCallback } from 'react';
import { Settings, Compass, Check, Loader2, AlertCircle, ShieldCheck, Palette, ImageIcon, Users, Trash2, Upload, RotateCcw, PencilLine } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRole } from '@/lib/RoleContext';
import PageLoader from '@/components/PageLoader';
import { useConfigurazione } from '@/lib/ConfigurazioneContext';
import { erroreStrutturaMancante } from '@/lib/versioneDb';
import { CONFIG_DEFAULT, urlLogo, urlLogoStampa, type ConfigGruppo } from '@/lib/gruppo';

type Livello = 'admin' | 'admin_magazzinieri' | 'tutti';

interface Permesso {
  chiave: string;
  livello: Livello;
  descrizione: string;
}

const ORDINE = ['tipi_articolo', 'articoli', 'carico_scarico', 'movimentazione'];

const DETTAGLI: Record<string, string> = {
  tipi_articolo: 'Crea, modifica ed elimina le tipologie (corde, moschettoni…). Il pannello Tipologie articoli resta comunque visibile solo agli admin.',
  articoli: 'Crea, modifica ed elimina gli articoli del magazzino.',
  carico_scarico: 'Registra, modifica ed elimina i movimenti di carico e scarico.',
  movimentazione: 'Registra consegne e riconsegne di materiale su attività e progetti.',
};

const LIVELLI: { valore: Livello; etichetta: string }[] = [
  { valore: 'admin', etichetta: 'Solo admin' },
  { valore: 'admin_magazzinieri', etichetta: 'Admin e magazzinieri' },
  { valore: 'tutti', etichetta: 'Tutti gli utenti' },
];

const COLORI: { chiave: keyof ConfigGruppo; etichetta: string; aiuto: string }[] = [
  { chiave: 'colore_giallo_logo', etichetta: 'Giallo del logo', aiuto: 'Pulsanti principali e voce di menu attiva' },
  { chiave: 'colore_giallo_sfondo', etichetta: 'Giallo di sfondo', aiuto: 'Evidenziazioni, righe al passaggio del mouse, barre delle attività' },
  { chiave: 'colore_blu_logo', etichetta: 'Blu del logo', aiuto: 'Menu laterale, titoli e testi principali' },
  { chiave: 'colore_blu_sfondo', etichetta: 'Blu di sfondo', aiuto: 'Sfondo della schermata di accesso, barre delle uscite' },
];

function ImpostazioniGruppo() {
  const { config, ricaricaConfigurazione } = useConfigurazione();
  const [bozza, setBozza] = useState<ConfigGruppo>(config);
  const [salvando, setSalvando] = useState(false);
  const [messaggio, setMessaggio] = useState<{ ok: boolean; testo: string } | null>(null);
  const [caricandoLogo, setCaricandoLogo] = useState(false);

  useEffect(() => { setBozza(config); }, [config]);

  const aggiorna = async (campi: Partial<ConfigGruppo>, ok = 'Salvato') => {
    setMessaggio(null);
    const { data, error } = await supabase.from('configurazione_gruppo').update(campi).eq('id', 1).select('id');
    if (error) { setMessaggio({ ok: false, testo: error.message }); return false; }
    if (!data || data.length === 0) { setMessaggio({ ok: false, testo: 'Salvataggio non riuscito: permesso negato.' }); return false; }
    await ricaricaConfigurazione();
    setMessaggio({ ok: true, testo: ok });
    return true;
  };

  const salvaTesti = async () => {
    setSalvando(true);
    await aggiorna({
      nome_gruppo: bozza.nome_gruppo.trim(),
      colore_giallo_logo: bozza.colore_giallo_logo,
      colore_giallo_sfondo: bozza.colore_giallo_sfondo,
      colore_blu_logo: bozza.colore_blu_logo,
      colore_blu_sfondo: bozza.colore_blu_sfondo,
    });
    setSalvando(false);
  };

  type TipoLogo = 'schermo' | 'stampa';
  const campiLogo = (t: TipoLogo) =>
    t === 'schermo'
      ? { file: 'logo_file' as const, ver: 'logo_versione' as const }
      : { file: 'logo_stampa_file' as const, ver: 'logo_stampa_versione' as const };

  const caricaLogo = async (file: File, tipo: TipoLogo) => {
    setMessaggio(null);
    if (file.type !== 'image/png') { setMessaggio({ ok: false, testo: 'Il logo deve essere un file PNG (meglio con sfondo trasparente).' }); return; }
    if (file.size > 2 * 1024 * 1024) { setMessaggio({ ok: false, testo: 'Il logo è troppo pesante: massimo 2 MB.' }); return; }
    const { file: cf, ver } = campiLogo(tipo);
    setCaricandoLogo(true);
    const nome = `logo-${tipo}-${Date.now()}.png`;
    const { error: upErr } = await supabase.storage.from('logo-gruppo').upload(nome, file, { contentType: 'image/png', upsert: false });
    if (upErr) { setCaricandoLogo(false); setMessaggio({ ok: false, testo: upErr.message }); return; }
    const vecchio = config[cf];
    const ok = await aggiorna({ [cf]: nome, [ver]: config[ver] + 1 } as Partial<ConfigGruppo>, 'Logo aggiornato');
    if (ok && vecchio) await supabase.storage.from('logo-gruppo').remove([vecchio]);
    setCaricandoLogo(false);
  };

  const rimuoviLogo = async (tipo: TipoLogo) => {
    const { file: cf, ver } = campiLogo(tipo);
    const vecchio = config[cf];
    setCaricandoLogo(true);
    const ok = await aggiorna({ [cf]: null, [ver]: config[ver] + 1 } as Partial<ConfigGruppo>, tipo === 'schermo' ? 'Logo predefinito ripristinato' : 'Il PDF userà di nuovo il logo dell\'app');
    if (ok && vecchio) await supabase.storage.from('logo-gruppo').remove([vecchio]);
    setCaricandoLogo(false);
  };

  const inputClass =
    'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blu-logo/30 focus:border-blu-logo/40 transition';
  const labelClass = 'block text-sm font-medium text-blu-logo mb-1.5';

  const Interruttore = ({ chiave, titolo, testo }: { chiave: 'pagina_soci_utenti' | 'contatti_soci_utenti'; titolo: string; testo: string }) => (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-medium text-slate-800">{titolo}</p>
        <p className="text-xs text-slate-500 mt-0.5">{testo}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={config[chiave]}
        onClick={() => aggiorna({ [chiave]: !config[chiave] })}
        className={`relative shrink-0 w-12 h-7 rounded-full transition ${config[chiave] ? 'bg-blu-logo' : 'bg-slate-300'}`}
      >
        <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${config[chiave] ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Settings className="w-5 h-5 text-blu-logo shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-blu-logo">Nome del gruppo</h4>
            <p className="text-sm text-slate-500 mt-0.5">Compare nella schermata di accesso, nel titolo del browser e nei PDF.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className={labelClass}>Nome del gruppo</label>
            <input value={bozza.nome_gruppo} onChange={(e) => setBozza({ ...bozza, nome_gruppo: e.target.value })} className={inputClass} placeholder="Es. Gruppo Speleologico…" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Palette className="w-5 h-5 text-blu-logo shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-blu-logo">Colori</h4>
            <p className="text-sm text-slate-500 mt-0.5">Dopo «Salva nome e colori» tutta l'app cambia colore, anche PDF e immagini della Panoramica.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {COLORI.map((c) => (
            <div key={c.chiave}>
              <label className={labelClass}>{c.etichetta}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={bozza[c.chiave] as string}
                  onChange={(e) => setBozza({ ...bozza, [c.chiave]: e.target.value.toUpperCase() })}
                  className="h-10 w-14 rounded-lg border border-slate-200 bg-white cursor-pointer p-1"
                />
                <input
                  value={bozza[c.chiave] as string}
                  onChange={(e) => setBozza({ ...bozza, [c.chiave]: e.target.value })}
                  maxLength={7}
                  className={inputClass + ' font-mono uppercase'}
                />
              </div>
              <p className="text-xs text-slate-500 mt-1">{c.aiuto}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            onClick={salvaTesti}
            disabled={salvando || COLORI.some((c) => !/^#[0-9A-Fa-f]{6}$/.test(bozza[c.chiave] as string))}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed transition"
          >
            {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
            Salva nome e colori
          </button>
          <button
            onClick={() => setBozza({
              ...bozza,
              colore_giallo_logo: CONFIG_DEFAULT.colore_giallo_logo,
              colore_giallo_sfondo: CONFIG_DEFAULT.colore_giallo_sfondo,
              colore_blu_logo: CONFIG_DEFAULT.colore_blu_logo,
              colore_blu_sfondo: CONFIG_DEFAULT.colore_blu_sfondo,
            })}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition"
          >
            <RotateCcw className="w-4 h-4" />
            Colori originali
          </button>
        </div>
      </div>

      {([
        { tipo: 'schermo' as const, titolo: 'Logo dell\'app', testo: 'File PNG, massimo 2 MB, meglio quadrato e con sfondo trasparente. Si vede nel menu, nella schermata di accesso e come icona del browser.', file: config.logo_file, url: urlLogo(config), ripristina: 'Torna al logo predefinito' },
        { tipo: 'stampa' as const, titolo: 'Logo dei PDF e delle immagini esportate', testo: 'File PNG, massimo 2 MB. Compare nell\'intestazione di PDF e immagini. Se non ne carichi uno, si usa il logo dell\'app.', file: config.logo_stampa_file, url: urlLogoStampa(config), ripristina: 'Usa il logo dell\'app' },
      ]).map((l) => (
        <div key={l.tipo} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ImageIcon className="w-5 h-5 text-blu-logo shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-blu-logo">{l.titolo}</h4>
              <p className="text-sm text-slate-500 mt-0.5">{l.testo}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
              <img src={l.url} alt={l.titolo} className="max-w-full max-h-full object-contain" />
            </div>
            <div className="flex flex-wrap gap-2">
              <label className={`flex items-center gap-2 px-4 py-2.5 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold shadow-sm hover:brightness-95 transition cursor-pointer ${caricandoLogo ? 'opacity-60 pointer-events-none' : ''}`}>
                {caricandoLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Carica nuovo logo
                <input
                  type="file"
                  accept="image/png"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) caricaLogo(f, l.tipo); }}
                />
              </label>
              {l.file && (
                <button
                  onClick={() => rimuoviLogo(l.tipo)}
                  disabled={caricandoLogo}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 disabled:opacity-60 transition"
                >
                  <Trash2 className="w-4 h-4" />
                  {l.ripristina}
                </button>
              )}
            </div>
          </div>
        </div>
      ))}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-start gap-3">
          <Users className="w-5 h-5 text-blu-logo shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-blu-logo">Visibilità dei soci per gli utenti semplici</h4>
            <p className="text-sm text-slate-500 mt-0.5">Gli admin vedono sempre tutto. La data di nascita resta visibile solo all'admin e al socio stesso.</p>
          </div>
        </div>
        <Interruttore
          chiave="pagina_soci_utenti"
          titolo="Voce «Soci» nel menu"
          testo="Se spenta, gli utenti semplici non vedono la pagina Soci nel menu (i nomi dei soci restano comunque disponibili nei campi di scelta, ad esempio i partecipanti). Il proprio profilo resta raggiungibile da «Il mio profilo»."
        />
        <Interruttore
          chiave="contatti_soci_utenti"
          titolo="Email e telefono dei soci visibili a tutti"
          testo="Se spenta, ognuno vede solo i propri contatti. Se accesa, gli utenti semplici li vedono nella scheda di ogni socio."
        />
      </div>

      {messaggio && (
        <div className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm border ${messaggio.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
          {messaggio.ok ? <Check className="w-4 h-4 mt-0.5" /> : <AlertCircle className="w-4 h-4 mt-0.5" />}
          <span>{messaggio.testo}</span>
        </div>
      )}
    </>
  );
}


function ModificaInserimenti() {
  const { config, ricaricaConfigurazione } = useConfigurazione();
  const [salvando, setSalvando] = useState(false);
  const [salvato, setSalvato] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const scegli = async (valore: 'tutti' | 'propri') => {
    if (valore === config.modifica_inserimenti) return;
    setSalvando(true);
    setSalvato(false);
    setErrore(null);
    const { data, error } = await supabase.from('configurazione_gruppo').update({ modifica_inserimenti: valore }).eq('id', 1).select('id');
    setSalvando(false);
    if (error) {
      setErrore(erroreStrutturaMancante(error)
        ? 'Per usare questa impostazione bisogna prima aggiornare il database alla versione 1.4.0 (vedi l\'avviso in alto).'
        : error.message);
      return;
    }
    if (!data || data.length === 0) { setErrore('Salvataggio non riuscito: permesso negato.'); return; }
    await ricaricaConfigurazione();
    setSalvato(true);
  };

  const OPZIONI: { valore: 'tutti' | 'propri'; etichetta: string; testo: string }[] = [
    { valore: 'tutti', etichetta: 'Tutti modificano tutto', testo: 'Ogni utente può modificare ed eliminare le attività, i progetti e le uscite inseriti da chiunque.' },
    { valore: 'propri', etichetta: 'Ognuno modifica le proprie', testo: 'Ogni utente può modificare ed eliminare solo ciò che ha inserito lui. Il referente di un progetto può modificare anche le uscite del suo progetto.' },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
      <div className="flex items-start gap-3">
        <PencilLine className="w-5 h-5 text-blu-logo shrink-0 mt-0.5" />
        <div>
          <div className="flex items-center gap-2">
            <h4 className="font-semibold text-blu-logo">Chi può modificare gli inserimenti</h4>
            {salvando && <Loader2 className="w-4 h-4 animate-spin text-blu-logo" />}
            {salvato && !salvando && <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><Check className="w-3.5 h-3.5" />Salvato</span>}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Vale per le informazioni di attività, progetti e uscite di progetto. Gli admin possono sempre modificare tutto.
            Le uscite si possono registrare sempre, in qualunque progetto, e la Pianificazione resta modificabile da tutti.
            Il materiale ha regole separate (sopra).
          </p>
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {OPZIONI.map((o) => (
          <button
            key={o.valore}
            type="button"
            disabled={salvando}
            onClick={() => scegli(o.valore)}
            className={`text-left rounded-xl border px-4 py-3 transition disabled:opacity-60 ${
              config.modifica_inserimenti === o.valore
                ? 'border-giallo-logo bg-giallo-sfondo'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <span className="block font-semibold text-blu-logo text-sm">{o.etichetta}</span>
            <span className="block text-xs text-slate-500 mt-1">{o.testo}</span>
          </button>
        ))}
      </div>
      {errore && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{errore}</div>}
    </div>
  );
}

export default function Configurazione({ onApriAvvio }: { onApriAvvio?: () => void } = {}) {
  const { isAdmin, ricaricaPermessi } = useRole();
  const [permessi, setPermessi] = useState<Permesso[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [salvato, setSalvato] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.from('configurazione_permessi').select('chiave, livello, descrizione');
    if (err) setError(err.message);
    else {
      const righe = (data ?? []) as Permesso[];
      righe.sort((a, b) => ORDINE.indexOf(a.chiave) - ORDINE.indexOf(b.chiave));
      setPermessi(righe);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
        Questa pagina è riservata agli amministratori.
      </div>
    );
  }

  const cambia = async (chiave: string, livello: Livello) => {
    setSalvando(chiave);
    setSalvato(null);
    setError(null);
    const { data, error: err } = await supabase
      .from('configurazione_permessi')
      .update({ livello })
      .eq('chiave', chiave)
      .select('chiave');
    setSalvando(null);
    if (err) { setError(err.message); return; }
    if (!data || data.length === 0) { setError('Salvataggio non riuscito: permesso negato.'); return; }
    setPermessi((prev) => prev.map((p) => (p.chiave === chiave ? { ...p, livello } : p)));
    setSalvato(chiave);
    await ricaricaPermessi();
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex items-center gap-2">
        <Settings className="w-5 h-5 text-blu-logo" />
        <h3 className="text-base font-semibold text-blu-logo">Configurazione</h3>
        {onApriAvvio && (
          <button
            onClick={onApriAvvio}
            className="ml-auto flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition"
          >
            <Compass className="w-4 h-4" />
            Avvio guidato
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-blu-logo shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-blu-logo">Permessi del magazzino</h4>
            <p className="text-sm text-slate-500 mt-0.5">
              Scegli chi può compiere ogni operazione. Gli admin possono sempre tutto. «Magazziniere» è un socio con il ruolo
              di magazziniere attivo e un'utenza collegata. Le modifiche valgono subito per tutti; chi ha già l'app aperta
              le vede ricaricando la pagina.
            </p>
          </div>
        </div>

        {loading && <PageLoader text="Caricamento…" />}

        {error && (
          <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        {!loading && permessi.map((p) => (
          <div key={p.chiave} className="border-t border-slate-100 pt-4 first:border-0 first:pt-0">
            <div className="flex items-center gap-2">
              <p className="font-medium text-slate-800">{p.descrizione}</p>
              {salvando === p.chiave && <Loader2 className="w-4 h-4 animate-spin text-blu-logo" />}
              {salvato === p.chiave && salvando !== p.chiave && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><Check className="w-3.5 h-3.5" />Salvato</span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 mb-2">{DETTAGLI[p.chiave]}</p>
            <div className="flex flex-wrap gap-2">
              {LIVELLI.map((l) => (
                <button
                  key={l.valore}
                  type="button"
                  disabled={salvando !== null}
                  onClick={() => p.livello !== l.valore && cambia(p.chiave, l.valore)}
                  className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition disabled:opacity-60 ${
                    p.livello === l.valore
                      ? 'bg-giallo-logo text-blu-logo shadow'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  {l.etichetta}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <ModificaInserimenti />

      <ImpostazioniGruppo />

      <BackupDati />
    </div>
  );
}