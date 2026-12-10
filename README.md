# Calepineur — calepinage / nesting automatique

Application Windows autonome de calepinage de pièces sur tôles, dans l'esprit de Deepnest : import DXF / SVG, placement automatique optimisé, export DXF / SVG / CSV. Aucune installation, aucune connexion réseau, aucune licence.

## Télécharger

Page [Releases](https://github.com/fcrochet38-gif/calpinage/releases/latest), ou dernier build réussi dans [Actions](https://github.com/fcrochet38-gif/calpinage/actions/workflows/build.yml) → artefact `Calepineur-windows` (connecté à GitHub) :

| Fichier | Usage |
|---|---|
| `Calepineur-x.y.z-portable.exe` | **Exécutable unique**, double-clic, rien à installer (clé USB possible) |
| `Calepineur-x.y.z-setup.exe` | Installeur classique (menu Démarrer, raccourci bureau, sans droits admin) |
| `Calepineur-x.y.z-win-x64.zip` | Dossier décompressé, démarrage le plus rapide |

Windows 10 / 11 64 bits. L'exécutable n'est pas signé : au premier lancement, SmartScreen affiche « Windows a protégé votre ordinateur » → *Informations complémentaires* → *Exécuter quand même*.

## Fonctions

- **Moteur** : No-Fit Polygons par sommes de Minkowski (décomposition convexe + Clipper), placement gravitaire, algorithme génétique (ordre, rotation, miroir) parallélisé sur tous les cœurs.
- **Pièces dans les trous**, chutes polygonales avec défauts, espacement entre pièces, marge au bord, rotations globales (0°, pas de 90/45/30/15° ou **rotation libre** à tout angle) et par pièce (auto / 0-180° sens du fil / fixe), stock multi-formats consommé dans l'ordre.
- **Import DXF ASCII** : LINE, ARC, CIRCLE, LWPOLYLINE / POLYLINE (bulges), SPLINE, ELLIPSE, INSERT (blocs, échelles, rotations), OCS miroir, `$INSUNITS`, assemblage automatique des segments en contours, regroupement des pièces identiques.
- **Import SVG** : path, rect, circle, ellipse, polygon, polyline, line, use, transform ; échelle auto (width/viewBox) ou 96 / 72 dpi / 1 unité = 1 mm.
- **Export** : DXF R12 (arcs et cercles conservés, calques `TOLE` / `PIECES`), SVG en mm, nomenclature CSV par tôle, projet JSON.
- **Placement manuel** : glisser-déposer, rotation ±90° / ±1° / angle saisi, miroir, positionnement X/Y au mm, poussée jusqu'au contact, annuler/rétablir, réserve de pièces non placées, ajout/retrait de tôles. **Évaluation en direct** : remplissage, chute restante, comparaison au calcul automatique, détection des conflits (chevauchement, espacement insuffisant, hors marge). **Compléter automatiquement** : garde les pièces posées à la main et place le reste.
- Indicateurs : remplissage hors chute finale et sur tôles entières, dimensions de la chute restante, arrêt automatique sans amélioration.
- Bulles d'aide sur chaque réglage et bouton (survol ou focus clavier).

## Raccourcis

`Ctrl+O` importer des pièces · `F5` lancer / arrêter · `F6` placement manuel · `Ctrl+E` export DXF · `Ctrl+S` enregistrer le projet · `Ctrl+Maj+O` ouvrir un projet · clic sur une tôle : placement manuel (loupe pendant le calcul).

Placement manuel : glisser = déplacer · flèches = 1 mm (`Maj` 10 mm, `Alt` 0,1 mm) · `Ctrl`+flèche = pousser au contact · `R` / `Maj+R` = ±90° · `[` `]` = ±1° (`Maj` ±5°) · `M` = miroir · `Suppr` = retirer · `Ctrl+Z` / `Ctrl+Y` · molette = zoom · `Échap` = fermer.

## Publier une version

1. Mettre à jour `version` dans `package.json`, pousser sur `main`.
2. GitHub → *Releases* → *Draft a new release* → tag `vX.Y.Z` (créé sur `main`) → *Publish release*.
3. Le workflow construit l'exe sur Windows, exécute le self-test et attache portable, installeur, zip et `SHA256SUMS.txt` à la release (≈ 11 min).

## Développement

```bash
npm ci
npm test            # tests moteur (chevauchements, trous, chutes) et import DXF
npm start           # lance l'application (Electron)
npm run dist:win    # construit release/*.exe et *.zip
```

- `src/` : moteur (`engine.js`), géométrie (`shared.js`), import (`import.js`), interface (`app.js`, `index.html`) ; `build.js` assemble `dist/calepineur.html`, un fichier unique hors-ligne (polices incluses) utilisable aussi directement dans un navigateur.
- `electron/main.js` : fenêtre, menus, boîtes « Enregistrer sous » natives, mode `--self-test` (démo complète + export DXF, code retour 0 / 1).
- `.github/workflows/build.yml` : build Windows natif, tests, self-test de l'exe, publication automatique de la release sur tag `v*`.
- `scripts/afterPack.js` : icône et informations de version de l'exe (édition PE en JavaScript, pas besoin de Wine).

## Licence

MIT. Clipper (Angus Johnson) sous licence Boost.
