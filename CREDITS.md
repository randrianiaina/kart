# Sources et licences

## Données cartographiques (mention obligatoire)
- `public/assets/cities/analakely*`, `public/assets/real/*` : bâtiments, rues et eau © les contributeurs **OpenStreetMap**, licence [ODbL](https://www.openstreetmap.org/copyright). Relief des circuits réels : Copernicus DEM GLO-30 (© DLR e.V. et Airbus) et Mapzen Terrain Tiles. Extraits de modèles [TerraPrinter](https://terraprinter.com). Ces fichiers dérivés restent sous ODbL.

## CC0 1.0
- `public/assets/human/man*.glb`, `woman*.glb` : personnages de Tonio Loewald (projet [Dramatis](https://github.com/tonioloewald/dramatis3d)), allégés.
- `public/assets/human/anims.bin` : [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) de Quaternius, transposée.
- `public/assets/nature/asphalt*.webp`, `cracks.webp` : [Asphalt 02](https://polyhaven.com/a/asphalt_02) de Rob Tuytel, Poly Haven.
- `public/assets/hdri/night.exr` : ciel de Poly Haven, par le paquet `@pmndrs/assets`.

## Dessiné par le code de ce dépôt
- `public/assets/batiments/*` : `tools/textures_batiments.py` (brique, enduit, tuiles, bois, pavés, ouvertures, façades).
- `public/assets/nature/` pelouse, latérite, pavés, écorce, feuillages : `tools/textures_procedurales.py`.
- Ciels, véhicules, arbres, maisons, personnages low-poly et sons : créés à l'exécution.
- Enseignes et marques visibles dans le jeu : fictives.

## Bibliothèques
- three.js, PeerJS, Vite, Vitest (MIT) ; TypeScript, Rapier (Apache 2.0).
- Polices Rubik, Nunito et JetBrains Mono, par Fontsource (SIL OFL 1.1).
