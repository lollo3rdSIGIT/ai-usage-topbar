#!/usr/bin/env bash
set -euo pipefail

EXTENSION_UUID="ai-usage-topbar@lterna"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXTENSIONS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
TARGET_DIR="$EXTENSIONS_DIR/$EXTENSION_UUID"
RUNTIME_FILES=(metadata.json extension.js prefs.js stylesheet.css usageParser.js config.json)

for file in "${RUNTIME_FILES[@]}"; do
  if [[ ! -f "$SOURCE_DIR/$file" ]]; then
    echo "File richiesto mancante: $SOURCE_DIR/$file" >&2
    exit 1
  fi
done

mkdir -p "$TARGET_DIR"

for file in metadata.json extension.js prefs.js stylesheet.css usageParser.js; do
  install -m 0644 "$SOURCE_DIR/$file" "$TARGET_DIR/$file"
done

if [[ ! -f "$TARGET_DIR/config.json" ]]; then
  install -m 0644 "$SOURCE_DIR/config.json" "$TARGET_DIR/config.json"
else
  echo "config.json esistente mantenuto in $TARGET_DIR"
fi

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "$EXTENSION_UUID" >/dev/null 2>&1 || true
  if ! gnome-extensions enable "$EXTENSION_UUID" >/dev/null 2>&1; then
    echo "Estensione copiata. Se GNOME non la vede ancora, esegui logout/login e abilitala con: gnome-extensions enable $EXTENSION_UUID"
    exit 0
  fi
fi

echo "Installata: $TARGET_DIR"
