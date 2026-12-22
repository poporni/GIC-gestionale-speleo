import { useState } from 'react';
import { DatabaseZap, Loader2 } from 'lucide-react';
import { useRole } from '@/lib/RoleContext';
import { VERSIONE, VERSIONE_DB_RICHIESTA, FILE_MIGRAZIONE, CONTATTO_AIUTO, URL_SORGENTE } from '@/lib/versione';

interface Props {
  onRicontrolla: () => Promise<void>;
}

/* Avviso che compare quando il database non è ancora aggiornato alla versione richiesta dall'app */
export default function AvvisoDatabase({ onRicontrolla }: Props) {
  const { isAdmin } = useRole();
  const [verifica, setVerifica] = useState(false);

  const ricontrolla = async () => {
    setVerifica(true);
    await onRicontrolla();
    setVerifica(false);
  };

  if (!isAdmin) {
    return (
      <div className="mb-5 rounded-2xl bg-giallo-sfondo border border-giallo-logo px-5 py-4 text-sm text-blu-logo">
        <p className="font-semibold">Aggiornamento in corso</p>
        <p className="mt-1">
          Il database non è ancora aggiornato alla versione di questa app, quindi alcune funzioni potrebbero non essere disponibili.
          Avvisa l'amministratore del gruppo.
        </p>
      </div>
    );
  }

  return (
    <div className="mb-5 rounded-2xl bg-giallo-sfondo border border-giallo-logo px-5 py-4 text-sm text-blu-logo space-y-3">
      <div className="flex items-start gap-3">
        <DatabaseZap className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Database da aggiornare</p>
          <p className="mt-1">
            Questa versione dell'app ({VERSIONE}) richiede un aggiornamento del database (versione {VERSIONE_DB_RICHIESTA}).
            Finché non lo esegui, alcune funzioni non sono disponibili.
          </p>
        </div>
      </div>
      <ol className="list-decimal pl-9 space-y-1">
        <li>Consigliato: da Configurazione → Backup dei dati, premi «Crea backup e scarica».</li>
        <li>Apri il progetto su Supabase e vai su SQL Editor → New query.</li>
        <li>Apri il file <code className="px-1 rounded bg-white/70">{FILE_MIGRAZIONE}</code> dal repository, copia tutto il contenuto e incollalo.</li>
        <li>Premi Run. Alla fine deve comparire «OK: aggiornamento completato».</li>
        <li>Ricarica questa pagina, oppure premi «Ricontrolla».</li>
      </ol>
      <div className="flex flex-wrap items-center gap-2 pl-9">
        {URL_SORGENTE && (
          <a
            href={`${URL_SORGENTE.replace(/\/$/, '')}/blob/main/${FILE_MIGRAZIONE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-xl bg-white border border-blu-logo/20 text-sm font-semibold hover:bg-white/70 transition"
          >
            Apri il file dell'aggiornamento
          </a>
        )}
        <button
          onClick={ricontrolla}
          disabled={verifica}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-giallo-logo text-blu-logo text-sm font-semibold hover:brightness-95 disabled:opacity-60 transition"
        >
          {verifica && <Loader2 className="w-4 h-4 animate-spin" />}
          Ricontrolla
        </button>
      </div>
      <p className="pl-9 text-xs text-blu-logo/80">
        Se hai bisogno di aiuto scrivi a <a className="underline" href={`mailto:${CONTATTO_AIUTO}`}>{CONTATTO_AIUTO}</a>.
      </p>
    </div>
  );
}
