# Come contribuire

Il progetto nasce nel mondo speleologico e vive di chi lo usa. Ogni contributo è benvenuto: segnalazioni, idee, correzioni, traduzioni, nuove funzioni.

## Segnalare un problema o proporre un'idea
Apri una *Issue* su GitHub. Indica: cosa volevi fare, cosa è successo, che browser/telefono usi. **Non incollare mai** chiavi, password o dati personali dei soci. Per problemi di sicurezza non usare le Issue pubbliche: segui [SECURITY.md](SECURITY.md). Per domande generali puoi scrivere a info@speleopop.it.

## Proporre una modifica
1. Fai un *fork* e crea un ramo con un nome chiaro (`correzione-pdf-presenze`).
2. Fai la modifica, piccola e mirata. Controlla che funzioni:
   `npm run typecheck` e `npm run build` devono passare senza errori.
3. Se cambia il database, aggiorna `001_installazione.sql` e aggiungi un file numerato in `database/migrazioni/` con le sole modifiche (vedi il suo `LEGGIMI.md`) e rispetta la sicurezza: ogni tabella nuova ha la RLS attiva e regole esplicite; le funzioni `security definer` hanno `search_path` fisso.
4. Aggiorna `CHANGELOG.md` e, se serve, la guida in `docs/`.
5. Apri una *Pull Request* spiegando il perché della modifica.

## Regole del progetto
- **Nessun dato personale** nel repository: niente soci, email, loghi o chiavi di un gruppo reale.
- Nome, colori e loghi si configurano dalla pagina Configurazione, non nel codice.
- Interfaccia in italiano, testi chiari per chi non è informatico.
- Con l'invio del contributo accetti che venga rilasciato con la stessa licenza del progetto (GNU AGPL-3.0).
