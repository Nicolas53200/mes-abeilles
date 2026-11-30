#!/usr/bin/env bash
# Copie les fichiers web de Mes Abeilles (racine du dépôt) dans www/, sans
# JAMAIS modifier les fichiers source. L'app native emballe l'application web
# existante. Depuis l'étape A du mode vocal, on injecte EN PLUS un petit addon
# natif (voix-test.js) dans la COPIE www/index.html — jamais dans le index.html
# du site web, qui reste strictement identique.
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

# --- Addon vocal natif (étape A : test micro) ---
# On copie voix-test.js dans www/ et on injecte son <script> AVANT </body>,
# uniquement dans la COPIE. voix-test.js se désactive tout seul hors de l'app
# native (il ne fait rien dans un navigateur web).
if [ -f "$ICI/voix-test.js" ]; then
  cp "$ICI/voix-test.js" "$WWW/voix-test.js"
  # ATTENTION : index.html contient plusieurs "</body>", dont deux à
  # l'intérieur de chaînes JavaScript (aperçus d'impression via d.write).
  # On ne doit toucher QUE la vraie fermeture du document = la DERNIÈRE
  # occurrence. On la cible par son numéro de ligne, et sans retour à la
  # ligne dans le remplacement (pour ne jamais casser une chaîne JS).
  ligne="$(grep -n '</body>' "$WWW/index.html" | tail -1 | cut -d: -f1)"
  if [ -n "$ligne" ]; then
    sed -i "${ligne}s#</body>#<script src=\"voix-test.js\" defer></script></body>#" "$WWW/index.html"
    echo "  ✓ addon vocal injecté (voix-test.js) avant la dernière </body> (ligne $ligne)"
  else
    echo "  ⚠ </body> introuvable : addon vocal non injecté" >&2
  fi
fi

echo "Terminé. www/ contient Mes Abeilles + l'addon vocal (app native)."
