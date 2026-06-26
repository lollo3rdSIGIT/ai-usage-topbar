# Contributing

Grazie per l'interesse verso `ai-usage-topbar`. Questo progetto è pensato per restare piccolo, leggibile e facile da installare su GNOME Shell 50.x.

## Prima di iniziare

- Cerca nelle issue esistenti per evitare duplicati.
- Apri una issue per bug, regressioni o proposte che cambiano comportamento utente.
- Mantieni le modifiche focalizzate: una pull request dovrebbe risolvere un problema chiaro.

## Ambiente di sviluppo

Requisiti consigliati:

- GNOME Shell 50.x
- `gnome-extensions`
- `gjs`
- Node.js 20+
- `ccusage`

Clona il repository:

```bash
git clone https://github.com/lollo3rdSIGIT/ai-usage-topbar.git
cd ai-usage-topbar
```

Esegui i controlli portabili:

```bash
make check
```

Esegui anche il packaging locale quando lavori su file runtime:

```bash
make validate
```

## Stile del codice

- Usa ES Modules.
- Segui le API moderne GNOME Shell Extensions.
- Non inserire soglie o budget nel codice: usa `config.json`.
- Mantieni `usageParser.js` testabile fuori da GNOME Shell.
- Aggiungi commenti solo per logica non ovvia o vincoli GNOME/GJS.
- Evita refactor non necessari nelle pull request di bugfix.

## Test

Prima di aprire una pull request, esegui:

```bash
make check
make validate
```

Se tocchi `install.sh` o `uninstall.sh`, testa gli script con una directory temporanea:

```bash
XDG_DATA_HOME=/tmp/ai-usage-topbar-test ./install.sh
XDG_DATA_HOME=/tmp/ai-usage-topbar-test ./uninstall.sh
```

## Pull request

Una buona pull request include:

- descrizione del problema;
- sintesi della soluzione;
- output dei test eseguiti;
- screenshot o note visive se cambia la UI.

## Release

Checklist per maintainer:

- aggiornare `CHANGELOG.md`;
- verificare `metadata.json`;
- eseguire `make validate`;
- creare un tag Git;
- allegare il pacchetto `dist/ai-usage-topbar@lterna.shell-extension.zip` alla release GitHub.
