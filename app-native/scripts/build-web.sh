#!/usr/bin/env bash
# Copie les fichiers web de Mes Abeilles (racine du dépôt) dans www/, sans
# JAMAIS les modifier. L'app native emballe exactement l'application web
# existante. Étape 1 : à l'identique, sans Mode Vocal.
set -euo pipefail

ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"   # app-native/
RACINE="$(cd "$ICI/.." && pwd)"                          # racine du dépôt
WWW="$ICI/www"

echo "Copie des fichiers web de Mes Abeilles vers $WWW"
rm -rf "$WWW"
mkdir -p "$WWW"

# Fichiers de l'application web. On les COPIE tels quels, octet pour octet.
for f in index.html sw.js manifest.json icon192.png icon512.png; do
  if [ -f "$RACINE/$f" ]; then
    cp "$RACINE/$f" "$WWW/$f"
    echo "  ✓ $f"
  else
    echo "  ⚠ manquant : $f" >&2
  fi
done

echo "Terminé. www/ contient une copie fidèle de Mes Abeilles."
