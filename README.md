# Gestionale Speleo

Webapp gratuita e open source per gestire un gruppo speleologico: soci, attività e progetti, pianificazione, magazzino del materiale (con chi ha preso cosa e quando lo riporta) e una panoramica annuale con grafici ed esportazione in PDF.

Funziona da browser, anche da telefono. Ogni gruppo ha **il proprio database** e i propri dati: questo repository non contiene alcun dato personale.

## Cosa serve
- Un account gratuito su [Supabase](https://supabase.com) (database, login, file).
- Un account gratuito su [Netlify](https://www.netlify.com) (pubblicazione del sito).
- Un account [GitHub](https://github.com) (consigliato, per ricevere gli aggiornamenti).
- Nessun server da gestire. Costo: 0 € (un dominio proprio è facoltativo).

## Come iniziare
Segui la **[guida di avvio](docs/GUIDA_AVVIO.md)**: circa un'ora, senza scrivere codice. In breve:
1. crei un progetto Supabase e incolli `database/001_installazione.sql`;
2. crei il primo amministratore (`database/002_primo_admin.sql`) e pubblichi la funzione `gestione-utenze`;
3. pubblichi il sito su Netlify con due variabili (indirizzo e chiave pubblica di Supabase);
4. al primo accesso l'**avvio guidato** ti accompagna nella configurazione: nome, colori, loghi, tipologie, soci, magazzinieri e utenze.

## Struttura del repository
| Cartella | Contenuto |
| --- | --- |
| `src/` | L'app (React, Vite, TypeScript, Tailwind) |
| `database/` | Script SQL: installazione, primo admin, migrazioni e strumenti di verifica/backup |
| `supabase/functions/` | Funzione `gestione-utenze` (creazione e gestione utenze, solo admin) |
| `docs/` | Guide: avvio, backup e ripristino |
| `.github/workflows/` | Automazione facoltativa per non mandare in pausa Supabase |

## Sviluppo in locale
```bash
npm install
cp .env.example .env     # inserisci i valori del tuo Supabase
npm run dev
npm run typecheck && npm run build
```

## Sicurezza in breve
- La chiave `anon` nel `.env` è pubblica per progettazione: la protezione dei dati sta nelle regole RLS del database.
- **Non usare mai** la chiave `service_role` nel codice o in `.env`.
- Disattiva le registrazioni libere in Supabase (la guida spiega come): gli utenti li crea solo l'admin.
- `database/strumenti/integrita_dati.sql` controlla sicurezza e coerenza dei dati.

## Segnalare un problema di sicurezza
Non usare le Issue pubbliche: su GitHub apri la scheda **Security → Report a vulnerability** del repository. La segnalazione resta privata. Vedi [SECURITY.md](SECURITY.md).

## Contribuire
Segnalazioni, idee e modifiche sono benvenute: vedi [CONTRIBUTING.md](CONTRIBUTING.md). Le novità di ogni versione sono nel [CHANGELOG](CHANGELOG.md).

## Licenza
Copyright (C) 2026 POPORNI

Questo programma è software libero, rilasciato con licenza **GNU Affero General Public License v3.0** (AGPL-3.0): puoi usarlo, studiarlo, modificarlo e distribuirlo gratuitamente. Se pubblichi una versione modificata (anche solo come sito web), devi mettere a disposizione degli utenti il codice sorgente della tua versione con la stessa licenza e mantenere l'indicazione dell'autore originale. Il testo completo è nel file [LICENSE](LICENSE).
