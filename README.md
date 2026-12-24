# Tana Rush

Jeux 3D dans le navigateur, à la manette, dans les rues de villes de Madagascar. On se promène à Analakely et on entre dans les jeux là où ils se passent.

**Phase 2 sur 9.** Jouables : course, football, combat, plateformes, aventure. Prévu ensuite : moto, BMX, parkour, tennis, pétanque, jeu en ligne complet, six autres villes.

## Lancer

```
npm install
npm run dev        # développement, http://localhost:5173
npm test           # tests unitaires
npm run build      # vérifie les types et construit dist/
npm run preview    # essaie la version construite
```

Netlify construit seul (`netlify.toml`). Le site ne peut plus être servi directement depuis la racine du dépôt.

## Commandes

Tout se fait à la manette, menus compris : croix ou stick pour se déplacer, A valider, B revenir, LB et RB changer d'onglet, Start lancer ou mettre en pause. Les boutons se changent jeu par jeu dans Réglages, Manettes. Une manette inconnue du navigateur ouvre un assistant. Clavier (ZQSD ou WASD, flèches) et écran tactile marchent aussi.

`?net=tabs` relie deux onglets du même navigateur pour essayer le jeu en ligne sans réseau.

## Structure

```
src/core/      boucle à pas fixe, partie en cours, qualité, langues, progression
src/input/     manettes, actions par jeu, remappage, profils
src/physics/   monde Rapier, personnage
src/render/    matières, ciel, styles, personnages, véhicules, arbres
src/cities/    un dossier par ville
src/hub/       la ville où l'on se promène
src/modes/     les jeux, chargés à la demande
src/ui/        menus, navigation à la manette, réglages
tools/         conversion des cartes et dessin des textures (Python)
tests/         tests unitaires
```

Les fichiers `.js` viennent de la première version. Chacun passe en TypeScript quand la phase qui le concerne le réécrit.

Sources et licences : [CREDITS.md](CREDITS.md). Style visuel : [docs/direction-artistique.md](docs/direction-artistique.md).
