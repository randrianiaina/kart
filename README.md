# Tana Rush

Jeu 3D multijoueur qui tourne dans le navigateur, sans installation. Huit jeux dans des villes de Madagascar :

- **Course de karts** : 3 à 6 tours selon la longueur sur 22 circuits (Antsirabe, Fianarantsoa, Toamasina, Lac Anosy, Analakely, Rizières d'Ivato, Ambohimanga, Rocade d'Iarivo, Marais Masay, Bypass, Iavoloha, Ambohijanaka, Alasora, Ambohimangakely, Betsizaraina, Ambohidratrimo), tremplins, dérapages à trois niveaux, aspiration, départ canon, boîtes d'objets, karts pilotés par l'ordinateur.
- **Course de plateformes** : parcours de plateformes au-dessus de la ville (sauts, double saut, plateformes mobiles, ressorts, points de contrôle). Le premier à l'arrivée gagne, y compris contre trois adversaires de l'ordinateur.
- **Aventure en coopération** : sur une île, retrouvez ensemble les 12 fragments puis entrez dans le temple. Attention aux bugs : on les écrase en sautant dessus ou on les assomme avec un élan.

## Modes de jeu

Chaque jeu se joue avec plusieurs règles, à choisir au menu ou dans la salle en ligne (`src/variants.js`) :

| Jeu | Modes |
| --- | --- |
| Karts | Course, Élimination (le dernier sort toutes les 20 secondes) |
| Moto | Course, Élimination, Cascades (90 secondes de figures) |
| Plateformes | Course, La vague (elle rattrape les retardataires) |
| Aventure | Ensemble, Contre la montre, Duel (à deux ou plus, un élan vole un fragment) |
| Football | Match, But en or, Tirs au but |
| Baston | Combat, Survie (vagues d'adversaires, à plusieurs dans la même équipe) |
| Tennis | Match, Super jeu décisif, Cibles |
| BMX | Descente, Concours de figures |

**Difficulté automatique** : après chaque partie contre l'ordinateur, le niveau monte ou baisse un peu, jeu par jeu. Facile, Normal et Difficile restent au choix.

## Lumière et matières

Tout est calculé, sans image à télécharger (`src/light.js`) : bruit procédural, relief et rugosité des surfaces, ombres nettes au contact et floues au loin, brume au sol, rayons de soleil volumétriques, lumière à travers la peau et les feuilles, liseré de Fresnel, reflets plans sur l'eau et les flaques, caustiques, occlusion ambiante, lueurs et tons ACES. Ces effets concernent les styles Réaliste, Course réaliste, Ultra réaliste et, en partie, Cyberpunk.

« Effets de lumière » au menu : Auto (s'adapte à la vitesse de l'appareil), Élevée ou Légère. Sur téléphone, les reflets plans, les rayons et l'occlusion sont coupés.

## Jouer

- **Sur le même écran** : jusqu'à 4 joueurs en écran partagé. Chaque joueur rejoint en appuyant sur A (manette), Espace (clavier ZQSD/WASD) ou Entrée (flèches).
- **En ligne** : jusqu'à 6 joueurs. Un joueur crée une salle et partage le code ou le lien, les autres le saisissent. Les appareils se connectent directement (WebRTC via [PeerJS](https://peerjs.com)), il n'y a pas de serveur de jeu à héberger.
- **Manettes Bluetooth** : appairez la manette à l'appareil, puis appuyez sur un de ses boutons dans le jeu. Xbox, PlayStation et Switch Pro fonctionnent dans Chrome, Edge et Firefox (API Gamepad). Les vibrations sont utilisées quand la manette les gère.
- **Commandes du football et de la baston** : la liste complète est dans le menu Pause, avec les noms PlayStation, Xbox, clavier ou tactile (`src/controls.js`).
- **Mobile** : joystick et boutons tactiles à l'écran.
- **Hors ligne** : après une première visite, les huit jeux marchent sans Internet, en solo ou à plusieurs sur un écran. La pastille en haut du menu montre l'avancement du téléchargement (environ 12 Mo), qui reprend où il s'est arrêté et ne démarre pas seul en mode économie de données. Seul le jeu en ligne a besoin d'une connexion.
- **Quartiers réels** : les circuits « Anosy », « Mahamasina », « Ivato » et « Ambohidratrimo » (carte réelle) utilisent les vrais bâtiments, rues, lac et arbres du quartier, extraits d'un modèle 3D terraprinter.com (`assets/real/*.bin`). Ivato et Ambohidratrimo ont le vrai relief : les karts montent et descendent, ralentissent en côte et accélèrent en descente. Données © contributeurs OpenStreetMap, licence ODbL.
- **Solo** : course contre l'ordinateur (quatre réglages de difficulté, étoiles), 5 championnats, contre-la-montre avec médailles et fantôme de votre record.
- **Football** : à 5, à 7 ou à 11, contre l'ordinateur, ensemble ou les uns contre les autres. Règles simplifiées (ni hors-jeu ni fautes). Passe courte, profondeur, centre, tir enroulé, lob, feintes, pressing, charge, tacle et sortie du gardien. Solo, écran partagé et en ligne.
- **Baston** : 2 à 4 combattants. Garde, poing, pied et projection : les frappes battent les projections, les projections battent les contres, les contres battent les frappes. Coups hauts, moyens et bas, pas de côté, relevées, jauge. Solo, écran partagé et en ligne (jusqu'à 6).
- **Tennis** : simple ou double sur la terre battue d'Antsirabe, en 2, 3 ou 6 jeux gagnants. Solo, écran partagé et en ligne.
- **Moto** : course sur les mêmes circuits, au milieu des taxis. Trois motos, roue arrière, frôlements. Solo, écran partagé et en ligne.
- **BMX** : descente des escaliers de Fianarantsoa, avec tremplins, rampes à glisser et figures. Solo, écran partagé et en ligne.
- **Progression** (gardée sur l'appareil) : XP, niveaux, défis du jour, badges, 7 voitures originales et 6 couleurs à débloquer.
- **Circuits sur carte réelle avec relief** : Fenoarivo et Ambohidratrimo est viennent de tuiles GLB géolocalisées (`tools/glb_export.py`).
- **Rendu** : personnages réalistes animés (CC0), asphalte, pelouse et arbres d'après photos (CC0 et CC BY 4.0, voir `assets/human/LICENCE.md` et `assets/nature/LICENCE.md`), glissières, traces de pneus, fumée, flou de vitesse.
- **Conduite à la manette** : RT ou A accélère, LT ou B freine, RB saute puis dérape (trois paliers d'étincelles, turbo au relâchement), LB ou X utilise l'objet, Y regarde derrière. Les gâchettes sont progressives. Les voitures se touchent et se poussent.
- **Objets** : tirage d'une seconde après une boîte. La noix voanio part dans la direction du kart, rebondit sur les bords et se lance aussi en arrière en regardant derrière soi.
- **Véhicules** (course) : Kart, Taxi de Tana, GT sport, 4x4 brousse, Monoplace, chacun avec sa vitesse, son freinage et son adhérence. La GT utilise le modèle « Car Concept » (CC BY 4.0, voir `assets/cars/LICENCE.md`).
- **Conduite** : Arcade, ou Simulation (adhérence limitée des pneus, freinage avant les virages, sous-virage, frein à main, boîte automatique à rapports). Ce n'est pas un simulateur du niveau d'Assetto Corsa.
- **Caméra** : vues Poursuite, Proche, Large, Pilote (cockpit) et Dessus, avec réglage de la distance, de la hauteur et du champ de vision (menu et pause). En course : bouton « Vue », touche V (ZQSD) ou O (flèches), bouton Select/Back de la manette. En écran partagé, chaque joueur change sa propre vue.
- **Application (PWA)** : installable (bouton « Installer l’application » en haut du menu ; là où le navigateur n'a pas d'installation directe, il montre les étapes), avec des raccourcis vers les jeux. Une mise à jour ne télécharge que les fichiers modifiés et n'interrompt jamais une partie. L'écran reste allumé pendant le jeu.
- **Style graphique** : Auto (choisi selon l'appareil), Réaliste, Low poly, Cartoon, Cyberpunk, Cubes, Course réaliste, Ultra réaliste. La résolution s'ajuste toute seule pour rester fluide. Les ciels photo (HDRI) viennent de Poly Haven, licence CC0, via le paquet @pmndrs/assets (`assets/hdri`).
- **Vos photos dans le jeu** : « 📷 Visage » met une photo de visage sur le personnage et sur le pilote du kart ; « 🚗 Voiture » transforme la photo d'une voiture en décoration et couleur du kart. En local la photo reste sur l'appareil ; en ligne elle n'est envoyée qu'aux joueurs de la salle.

| Action | Manette | Clavier 1 | Clavier 2 |
| --- | --- | --- | --- |
| Bouger / tourner | Stick gauche | ZQSD ou WASD | Flèches |
| Sauter / accélérer | A ou RT | Espace | Entrée |
| Courir / déraper / freiner | B ou LT | Maj gauche | Maj droite |
| Objet / action | X ou RB | E | / ou : |
| Caméra (aventure) | Stick droit | J / L | — |
| Pause | Start | Échap | Retour arrière |

## Techniques de jeu

- **Course** : accélérez juste avant le feu vert pour un départ canon. Un dérapage tenu donne un turbo de plus en plus long (trois niveaux d'étincelles). Restez derrière une voiture pour profiter de l'aspiration. Sur un tremplin, B en l'air fait une figure et donne un turbo à la réception. Objets : turbo, triple turbo, akondro, voanio, zébu (il charge la voiture de devant) et lamba (bouclier). Les tremplins, l'aspiration et le départ canon sont coupés en contre-la-montre, pour que les temps restent comparables.
- **Plateformes** : X donne un élan, dix pièces donnent un sprint de 3 secondes.
- **Aventure** : la boussole montre le fragment le plus proche, les mangues rendent un cœur.
- **Football** : à 5, à 7 ou à 11, contre l'ordinateur, ensemble ou les uns contre les autres. Règles simplifiées (ni hors-jeu ni fautes). Passe courte, profondeur, centre, tir enroulé, lob, feintes, pressing, charge, tacle et sortie du gardien. Solo, écran partagé et en ligne.
- **Baston** : 2 à 4 combattants. Garde, poing, pied et projection : les frappes battent les projections, les projections battent les contres, les contres battent les frappes. Coups hauts, moyens et bas, pas de côté, relevées, jauge. Solo, écran partagé et en ligne (jusqu'à 6).

- **Tennis** : A lifte, X frappe à plat, B coupe la balle. Appuyez avant que la balle arrive : plus la préparation est longue, plus le coup est puissant. Le stick vise pendant la préparation. B vers le fond : lob, B vers soi : amorti. Au service, A lance la balle, puis A au plus haut.

- **Moto** : B lève la roue avant. Relâchez avant la zone rouge et reprenez, pour rester dans la zone verte : le turbo se remplit, X l'utilise. Passer près d'un taxi le remplit aussi. Sur un tremplin, B en l'air fait un salto arrière.

- **BMX** : A tenu puis relâché fait sauter. En l'air, stick bas : salto arrière, haut : salto avant, côtés : 360, X : superman, B : barspin. Lâchez tout pour que le vélo se redresse. Le classement prend le temps et retire une seconde tous les 1 000 points.

Les règles communes à la course (objets, dérapage, tremplins, niveau des adversaires) sont dans `src/karting.js`.

## Style « Ultra réaliste »

Heure dorée, rues pavées, maisons à balcons, jacarandas, lanternes et collines habitées, avec ses propres écrans : menu en images, affichage en jeu brun et ambre, commandes de l'appareil utilisé en bas de l'écran.

- `src/ultra.js` : ciel, textures et décor, construits par le code ; `src/court.js` : terrain à 3 contre 3 de Toamasina, où les murs renvoient le ballon.
- `src/hud.js` et `ultra.css` : affichage et écrans de ce style. Les autres styles gardent `style.css`.
- `assets/shots/` : images du menu, prises dans le jeu.
- `assets/fonts/` : Rubik, Nunito et JetBrains Mono (SIL Open Font License).

## Lancer en local

Aucune étape de build : ce sont des fichiers statiques. three.js, PeerJS et les polices sont dans le dépôt (`lib/`, `assets/fonts/`), rien n'est chargé d'un autre site.

La liste des fichiers gardés hors ligne est dans `sw.js`. Netlify la refait à chaque déploiement ; en local, lancez `node tools/offline.mjs` après une modification.

```
python3 -m http.server 8080
# puis ouvrir http://localhost:8080
```

Pour tester le jeu en ligne sans réseau, ouvrez deux onglets avec `?net=tabs` : ils communiquent par BroadcastChannel.

## Mettre en ligne

- **Netlify** : importer le dépôt, aucun réglage (voir `netlify.toml`).
- **GitHub Pages** : Settings → Pages → déployer depuis la branche `main`, dossier racine.

La caméra, les manettes et WebRTC demandent une page servie en HTTPS (ou `localhost`).

## Limites connues

- Le jeu en ligne passe par le serveur public gratuit de PeerJS pour la mise en relation. Sur certains réseaux très fermés (réseau d'entreprise, certains opérateurs mobiles), la connexion directe peut échouer : il faudrait alors ajouter un serveur TURN.
- Chaque appareil calcule la position de ses propres joueurs ; l'hôte décide des objets ramassés et des bugs en mode aventure. Au football, en Baston et au tennis, l'appareil de l'hôte calcule toute la partie : les autres envoient leurs commandes et reçoivent l'état environ 30 fois par seconde (`src/sync.js`). Si l'hôte met son onglet en arrière-plan, la partie s'arrête pour tous. Ce n'est pas protégé contre la triche.

## Structure

```
index.html          menus et interface
style.css
src/main.js         menus, salles, boucle de jeu, écran partagé, réseau
src/input.js        claviers, manettes (Gamepad API), tactile, vibrations
src/net.js          salles en ligne (PeerJS) ou entre onglets (BroadcastChannel)
src/sync.js         parties décidées par l'hôte (football, Baston, tennis)
src/gfx.js          rendu, lumières, textures, modèles (personnage, kart, arbres…)
src/tracks.js       les circuits de karts
src/style.js        styles graphiques, choix automatique, ciels HDRI
src/photo.js        photos (caméra ou image) pour le visage et la voiture
src/char.js         déplacement du personnage (sauts, collisions, plateformes mobiles)
src/karting.js      objets, dérapage, tremplins, zébu
src/modes/kart.js
src/modes/platform.js
src/modes/adventure.js
src/modes/foot.js
src/modes/fight.js
src/modes/moto.js    hérite de kart.js ; les deux-roues sont dans src/bikes.js
src/modes/bmx.js     et src/downhill.js, la descente de Fianarantsoa
src/modes/tennis.js  et src/clay.js, le court d'Antsirabe
```
