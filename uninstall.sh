#!/usr/bin/env bash
set -euo pipefail

EXTENSION_UUID="ai-usage-topbar@lterna"
TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXTENSION_UUID"

case "$TARGET_DIR" in
  */gnome-shell/extensions/$EXTENSION_UUID) ;;
  *)
    echo "Percorso di destinazione non sicuro: $TARGET_DIR" >&2
    exit 1
    ;;
esac

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "$EXTENSION_UUID" >/dev/null 2>&1 || true
fi

if [[ -d "$TARGET_DIR" ]]; then
  rm -rf "$TARGET_DIR"
  echo "Rimossa: $TARGET_DIR"
else
  echo "Estensione non installata: $TARGET_DIR"
fi
