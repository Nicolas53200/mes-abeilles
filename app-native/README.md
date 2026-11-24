# Mes Abeilles — application native (Étape 1)

Emballage **Capacitor** de l'application web Mes Abeilles, **à l'identique, sans
Mode Vocal**. But de l'étape 1 : vérifier que Mes Abeilles tourne exactement
pareil une fois installée comme application, avant d'ajouter le vocal (étape 2).

- **Mes Abeilles web** (racine du dépôt) : **non modifiée**, reste en ligne.
- **Ce dossier** : projet natif séparé. `www/` est une **copie** générée des
  fichiers web ; supprimer ce dossier n'a aucun effet sur Mes Abeilles.

---

## Ce qui est fait ici (dans le dépôt)

- `capacitor.config.json` — identité de l'app (`fr.mesabeilles.app`), webDir `www`.
- `scripts/build-web.sh` — **copie** `index.html`, `sw.js`, `manifest.json` et les
  icônes depuis la racine vers `www/`, **sans les modifier** (vérifié : copies
  identiques à l'octet près).
- `package.json` — Capacitor 6 épinglé, **aucune dépendance vocale**.

## Ce qui reste à faire sur votre PC (je ne peux pas compiler d'APK ici)

```bash
cd app-native
npm install
npx cap add android        # crée le projet Android natif (une seule fois)
npm run sync               # copie les fichiers web + « cap sync android »
npx cap open android       # ouvre Android Studio
```

Dans Android Studio : brancher le téléphone (débogage USB) → **Run**, ou
`Build > Build APK(s)` pour un `.apk`.

> Après toute évolution de Mes Abeilles web, relancer `npm run sync` avant de
> reconstruire : `www/` est régénéré depuis la racine.

---

## Vérification de non-régression (sur l'appareil)

Mes Abeilles doit se comporter **exactement comme la version web**. À vérifier
une fois l'app installée :

1. Création d'une ruche, ajout d'une visite, enregistrement — données présentes.
2. Scanner un QR code de ruche → ouvre la bonne ruche.
3. Carte + zones de butinage s'affichent (réseau requis pour les tuiles).
4. Registre d'élevage s'imprime / s'enregistre en PDF.
5. Export / import des données.
6. Fonctionnement **hors connexion** (mode avion) des écrans déjà chargés.
7. Aucune donnée existante perdue (si vous importez une sauvegarde).

Côté tests automatisés : les **27 suites / 799 contrôles** de Mes Abeilles
restent la référence (inchangés — ce dossier ne touche à rien).

---

## Points à surveiller sur l'appareil (différences web ↔ natif)

Ces points ne peuvent se juger que sur un vrai téléphone ; ils ne sont pas des
défauts, mais des comportements à confirmer :

- **Service worker** : embarqué tel quel. Dans une app native, les fichiers sont
  déjà locaux ; le bandeau « nouvelle version » et la mise en cache peuvent se
  comporter différemment. À observer ; ajustement éventuel plus tard, **sans
  toucher à la version web**.
- **Liens QR `?code=…`** : ouverts dans l'app, à vérifier (le scanner interne
  doit continuer d'ouvrir la bonne ruche).
- **Réseau** : contrairement au compagnon vocal, cette app **a besoin d'Internet**
  pour la carte (MapTiler) et la météo (open-meteo) — la permission Internet reste
  donc active ici. Le reste fonctionne hors ligne.

---

## Rappel — ce que l'étape 1 ne fait PAS

- Pas de Mode Vocal, pas de micro, pas de Vosk (étape 2).
- Pas de publication sur le store (installation directe, débogage USB).
- Pas de modification du stockage, des données, ni de Mes Abeilles web.
