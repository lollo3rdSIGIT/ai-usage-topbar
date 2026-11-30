# Changelog

Tutte le modifiche rilevanti a questo progetto saranno documentate in questo file.

Il formato segue [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) e il progetto usa versioni semantiche quando vengono creati tag di release.

## [Unreleased]

### Added

- Estensione GNOME Shell 50.x con indicatore Top Bar per Claude Code e Codex CLI.
- Lettura dati locali da `ccusage` per blocchi 5 ore, settimana e mese.
- Refresh automatico configurabile tramite `config.json`.
- Menu dettagliato con token, cache, costo stimato e percentuali.
- Percentuali per finestra 5 ore, settimana e mese con soglie separate per Claude Code e GPT/Codex.
- Barre orizzontali nel menu espanso per rendere più leggibili le soglie correnti.
- Preferenze GNOME per modificare `config.json`.
- Script `install.sh` e `uninstall.sh`.
- Packaging con `gnome-extensions pack`.
- Test automatici per il parser `ccusage`.
- Template GitHub per issue e pull request.
- Workflow GitHub Actions per controlli portabili.

### Fixed

- Risolto il rilevamento di `ccusage` quando è installato tramite NVM o altri path utente non presenti nel `PATH` di GNOME Shell.
- Risolto l'avvio di script `ccusage` con shebang `env node` quando GNOME Shell non eredita il path di `node`.

## [1.0.0] - 2026-06-26

### Added

- Prima versione pubblica del progetto.
