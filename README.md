# ai-usage-topbar

[![Validate](https://github.com/lollo3rdSIGIT/ai-usage-topbar/actions/workflows/validate.yml/badge.svg)](https://github.com/lollo3rdSIGIT/ai-usage-topbar/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GNOME Shell](https://img.shields.io/badge/GNOME%20Shell-50.x-4a86cf.svg)](https://gjs.guide/extensions/)
[![ES Modules](https://img.shields.io/badge/GJS-ES%20Modules-blue.svg)](https://gjs.guide/extensions/overview/imports-and-modules.html)
[![Data source](https://img.shields.io/badge/data-ccusage-informational.svg)](https://github.com/ryoppippi/ccusage)

`ai-usage-topbar` è una GNOME Shell Extension per GNOME Shell 50.x che mostra nella Top Bar l'utilizzo di Claude Code e Codex CLI leggendo i dati locali di `ccusage`.

L'obiettivo è avere un indicatore discreto, sempre visibile e configurabile tramite file, senza inserire soglie o budget direttamente nel codice.

## Funzionalità

- Indicatore nella Top Bar con percentuali della finestra 5 ore per Claude Code e GPT/Codex.
- Menu espanso con barre per 5 ore, settimana e mese.
- Soglie separate per Claude Code e GPT/Codex, perché costi e consumi sono diversi.
- Refresh automatico configurabile, 60 secondi di default.
- Pulsante `Refresh` nel menu.
- Tooltip sull'indicatore.
- Soglie lette da `config.json`, non hardcoded.
- Stati di errore chiari per `ccusage` mancante, dati assenti o configurazione non valida.
- Colori per soglia: verde sotto 60%, giallo tra 60% e 85%, rosso sopra 85%.

## Screenshot

![Anteprima AI Usage Topbar](docs/screenshot.svg)

Top Bar:

```text
🤖 C 62% | GPT 18%
```

Menu:

```text
Claude Code
5 ore      62%  $24.80 / $40.00
Settimana  28%  $78.40 / $280.00
Mese        7%  $84.10 / $1200.00
Token mese
Costo mese

GPT / Codex
5 ore      18%  $1.80 / $10.00
Settimana  12%  $8.40 / $70.00
Mese        3%  $9.40 / $300.00
Token mese
Costo mese

Ultimo aggiornamento
Refresh
```

## Requisiti

- GNOME Shell 50.x
- `ccusage` disponibile nel `PATH`
- Dati locali già raccolti da Claude Code e/o Codex CLI
- Node.js 20+ solo per eseguire i test di sviluppo

Se `ccusage` non è installato, l'indicatore mostra `ccusage non installato`. Se non ci sono dati nelle finestre correnti, mostra `Nessun dato nel periodo corrente`.

## Installazione

Da repository:

```bash
git clone https://github.com/lollo3rdSIGIT/ai-usage-topbar.git
cd ai-usage-topbar
./install.sh
```

Oppure da pacchetto generato localmente:

```bash
make pack
gnome-extensions install --force dist/ai-usage-topbar@lterna.shell-extension.zip
gnome-extensions enable ai-usage-topbar@lterna
```

`install.sh` copia l'estensione in:

```text
~/.local/share/gnome-shell/extensions/ai-usage-topbar@lterna/
```

Poi prova a riavviare l'estensione con `gnome-extensions disable/enable`. Se GNOME Shell non rileva subito una nuova estensione, esegui logout/login e abilitala con:

```bash
gnome-extensions enable ai-usage-topbar@lterna
```

## Disinstallazione

```bash
./uninstall.sh
```

Lo script disabilita l'estensione, se `gnome-extensions` è disponibile, e rimuove la directory installata.

## Configurazione

Le soglie non sono nel codice. L'estensione legge automaticamente `config.json` dalla directory installata:

```json
{
  "claudeFiveHourUsd": 40,
  "claudeWeeklyUsd": 280,
  "claudeMonthlyUsd": 1200,
  "codexFiveHourUsd": 10,
  "codexWeeklyUsd": 70,
  "codexMonthlyUsd": 300,
  "refreshSeconds": 60
}
```

Campi:

- `claudeFiveHourUsd`, `claudeWeeklyUsd`, `claudeMonthlyUsd`: soglie in USD per Claude Code.
- `codexFiveHourUsd`, `codexWeeklyUsd`, `codexMonthlyUsd`: soglie in USD per GPT/Codex.
- `refreshSeconds`: refresh automatico in secondi.
- `ccusagePath` opzionale: path assoluto o `~/...` verso l'eseguibile `ccusage`, utile quando GNOME Shell non eredita il `PATH` del terminale.

Le vecchie chiavi `claudeDailyUsd` e `codexDailyUsd` sono ancora accettate: vengono convertite in 5 ore, settimana e mese usando moltiplicatori 1x, 7x e 30x.

Puoi modificare il file direttamente oppure aprire le preferenze dell'estensione dall'app GNOME Extensions. Le modifiche vengono rilette al refresh successivo, senza riavviare GNOME Shell.

Per la finestra 5 ore, Claude usa il blocco attivo di `ccusage claude blocks`; GPT/Codex usa le sessioni Codex con attività nelle ultime 5 ore, perché `ccusage` non espone billing blocks Codex separati.

## Colori

- Verde: utilizzo sotto il 60%.
- Giallo: utilizzo tra 60% e 85%.
- Rosso: utilizzo sopra l'85%.

## Sviluppo

Installa il progetto e verifica la parte testabile:

```bash
npm test
make check
```

Comandi utili:

```bash
make test
make check
make pack
make validate
make install
make uninstall
```

`make check` esegue i controlli portabili usati anche da GitHub Actions. `make validate` esegue anche il packaging con `gnome-extensions pack`.

Il parser dei dati `ccusage` vive in `usageParser.js` ed è coperto dai test Node in `test/`. La UI GNOME Shell resta in `extension.js`.

## Packaging

`make pack` genera un archivio installabile in `dist/` usando `gnome-extensions pack`.

Il pacchetto include solo i file runtime necessari:

- `metadata.json`
- `extension.js`
- `prefs.js`
- `stylesheet.css`
- `usageParser.js`
- `config.json`

## Compatibilita

Il progetto usa ES Modules, `Extension` da `resource:///org/gnome/shell/extensions/extension.js`, `PanelMenu.Button` per l'indicatore e `Adw.PreferencesWindow` per le preferenze, come richiesto dalle estensioni moderne di GNOME Shell.

La compatibilità è stata verificata localmente con:

```text
GNOME Shell 50.1
gjs 1.88.0
```

## Risoluzione problemi

`ccusage non installato`

Installa `ccusage` e verifica dove si trova:

```bash
command -v ccusage
```

Se è installato tramite NVM, pnpm, bun o un altro gestore utente, GNOME Shell potrebbe non ereditarne il `PATH`. In quel caso aggiungi `ccusagePath` al file installato:

```json
{
  "claudeFiveHourUsd": 40,
  "claudeWeeklyUsd": 280,
  "claudeMonthlyUsd": 1200,
  "codexFiveHourUsd": 10,
  "codexWeeklyUsd": 70,
  "codexMonthlyUsd": 300,
  "refreshSeconds": 60,
  "ccusagePath": "/home/utente/.nvm/versions/node/v24.17.0/bin/ccusage"
}
```

`Nessun dato nel periodo corrente`

`ccusage` non ha trovato dati per le finestre correnti. Verifica con:

```bash
ccusage claude blocks --json --active --session-length 5
ccusage weekly --json
```

`config.json non valido`

Controlla che le soglie `*Usd` e `refreshSeconds` siano numeri positivi. `refreshSeconds` deve essere almeno 5.

L'estensione non compare dopo l'installazione

Esegui logout/login, poi:

```bash
gnome-extensions list | grep ai-usage-topbar
gnome-extensions enable ai-usage-topbar@lterna
```

## Contribuire

Contributi, bug report e proposte sono benvenuti. Leggi [CONTRIBUTING.md](CONTRIBUTING.md) prima di aprire una pull request.

## Changelog

Le modifiche rilevanti sono documentate in [CHANGELOG.md](CHANGELOG.md).

## Licenza

MIT. Vedi [LICENSE](LICENSE).
