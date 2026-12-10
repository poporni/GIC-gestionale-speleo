import { VERSIONE, COMMIT, URL_SORGENTE } from '@/lib/versione';

/* Riga discreta con versione, licenza e link al codice sorgente */
export default function InfoVersione({ className = '' }: { className?: string }) {
  return (
    <p className={className}>
      Versione {VERSIONE}
      {COMMIT ? ` (${COMMIT})` : ''} · Licenza AGPL-3.0
      {URL_SORGENTE && (
        <>
          {' · '}
          <a href={URL_SORGENTE} target="_blank" rel="noopener noreferrer" className="underline hover:no-underline">
            Codice sorgente
          </a>
        </>
      )}
    </p>
  );
}
