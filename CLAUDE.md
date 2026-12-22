# L'Île des Survivants — Jeu interactif pour live TikTok

## Concept
Jeu de survie compétitif piloté par le chat d'un live TikTok.
Chaque spectateur qui écrit apparaît sur une île tropicale. Des catastrophes éliminent régulièrement des joueurs. La partie est infinie : on est classé sur le temps tenu sur l'île (décision du 14/12/2026).

## Stack
- Front : Vite + Three.js
- Serveur : Node.js + tiktok-live-connector + ws (WebSocket)
- Plateforme : PC Windows, diffusion via TikTok LIVE Studio (capture de la fenêtre du navigateur)
- Format : 9:16 (fenêtre 540x960 en dev, rendu testé en 1080x1920)
- Lancement :
  - `npm run sim` : mode simulation (par défaut)
  - `npm run live -- @pseudo` : connexion au vrai live TikTok

## Outils connectés (MCP)
- **Blender MCP** : modélise les assets 3D low-poly dans Blender (île, palmiers, volcan, requin, radeau, bouclier, persos), les exporte en .glb dans `public/models/` et les charge avec GLTFLoader.
  Si Blender n'est pas connecté : génère des modèles simples en code Three.js avec les mêmes noms, pour pouvoir les remplacer plus tard.
- **Playwright MCP** : après chaque changement visuel, ouvre le jeu en mode simulation, fait une capture et vérifie le rendu (lisibilité, chevauchements, couleurs) avant de me rendre la main.

## Architecture
- `server/` : connexion TikTok OU simulateur, envoie les événements (comment, like, gift, follow) au front via WebSocket
- `server/leaderboard.json` : classement permanent (meilleurs temps de survie)
- `src/` : scène Three.js, logique de jeu, UI
- `src/config.js` : durées, % d'élimination, mapping cadeaux -> actions (tout ce qui se règle est ici)
- `public/models/` : modèles .glb exportés de Blender

## Style visuel
- Stylisé LISSE (smooth shading, dégradés doux) : PAS de facettes visibles (décision du 14/12/2026)
- Île tropicale lisse, mer animée avec reflets, palmiers, volcan avec lave animée
- Modèles faits dans Blender par script (tools/blender/build_models.py), polygones raisonnables
- Joueurs : petits persos stylisés colorés avec leur pseudo au-dessus
- Caméra fixe légèrement plongeante
- Palette lumineuse, saturée et contrastée, lisible sur téléphone
- Tous les modèles partagent la même palette et le même style
- Ambiance : compétitive (classements, records, tension)

## Rendu pour le live (compression vidéo TikTok)
- Tester en 1080x1920 (résolution de sortie du live)
- Textes gros, gras, avec contour sombre (lisibles après compression)
- Peu de petits détails, formes franches, couleurs saturées
- Éclairage : tone mapping ACES, ombres douces, légère brume au loin
- Post-processing léger : un peu de bloom sur le volcan et les effets, rien de plus
- Particules grosses et peu nombreuses plutôt que fines et nombreuses

## Gameplay
- **Commentaire** : le spectateur apparaît sur l'île
- **Partie infinie** : pas de manche ni de dernier survivant
- **Minimum de joueurs** : sous `minPlayers` (config.js) joueurs en vie, le chrono de survie et les catastrophes sont en pause, bandeau « EN ATTENTE x/n ». Fixé à 1 pour l'instant (décision du 14/12/2026), à monter quand il y aura du monde en live
- **Catastrophes** : une toutes les ~25 s (pause de 15 s après chaque catastrophe, réglée le 14/12/2026), annoncées 5 s avant (tsunami, éruption volcanique, requin). Les persos dans la zone fuient d'eux-mêmes ; ceux encore dedans à l'impact peuvent être éliminés
- **Vagues de difficulté** : la difficulté monte à chaque catastrophe (zone plus grande, plus d'éliminations, persos qui paniquent) jusqu'à un pic, puis « Accalmie » et retour au niveau 1
- **Retour sur l'île** : un éliminé réapparaît en réécrivant dans le chat (après un court délai) ; son chrono repart de zéro
- **Likes** : le perso du spectateur court plus vite, ce qui augmente ses chances d'esquiver la zone touchée
- **Cadeaux** (paliers en pièces TikTok dans config.js) :
  - petit = noix de coco (assomme un joueur au hasard 3 s)
  - moyen = bouclier (protège d'une élimination)
  - gros = requin sur un joueur au hasard (jamais le n°1 EN VIE)
  - énorme = kraken sur le n°1 EN VIE
- **Classement** : au temps de survie. Top 5 du live = persos en vie depuis le plus longtemps (chrono en direct) ; top 5 permanent = meilleurs temps de tous les lives, annonce « NOUVEAU RECORD »

## UI à l'écran
- Règle permanente : « Écris pour rejoindre l'île »
- Compte à rebours avant catastrophe + niveau de la vague
- Nombre de joueurs sur l'île
- Top 5 du live (chronos en direct)
- Top 5 permanent (meilleurs temps)
- Annonces des éliminations (« @pseudo s'est fait manger ! »)

## Juice
- Rebond à l'apparition des joueurs
- Secousse d'écran aux catastrophes
- Particules : eau, braises, confettis
- Ralenti sur les moments forts (pic de la vague, nouveau record)

## Simulateur
- Faux spectateurs qui arrivent automatiquement
- Touches clavier : commentaire, like, cadeaux (petit / moyen / gros), forcer une catastrophe
- Tests avec 50 joueurs, stress test avec 100 joueurs
- Compteur FPS visible en mode simulation uniquement

## Performance
- Objectif : 60 fps stables avec ~60 joueurs simultanés (décision du 20/12/2026 : il n'y aura jamais 200 joueurs ; PC avec RTX 5060, qui fait aussi tourner LIVE Studio et l'encodage)
- InstancedMesh pour les persos, géométries et matériaux partagés
- Pseudos rendus en sprites/canvas, pas en éléments HTML
- Pixel ratio plafonné à 1.5, ombres limitées à la lumière principale
- Modèles Blender : moins de 5 000 triangles par perso (relevé le 20/12/2026), export .glb compressé
- Joueurs éliminés retirés de la scène (pas juste cachés)

## Méthode de travail (OBLIGATOIRE)
Tu travailles sur UNE SEULE étape à la fois. À la fin de chaque étape :
1. Lance le jeu en mode simulation
2. Fais une capture avec Playwright et montre-la-moi
3. Résume en 3 lignes ce que tu as fait
4. ARRÊTE-TOI et attends mon retour

- Je réponds « validé » : tu passes à l'étape suivante.
- Je donne des retours : tu corriges uniquement cette étape, nouvelle capture, et tu attends encore.
- Ne touche jamais aux étapes déjà validées sauf si je le demande.
- Ne commence jamais l'étape suivante sans mon « validé ».
- Quand une étape est validée, coche-la dans la liste ci-dessous.

## Étapes

> **Où on en est (15/12/2026)**
> - Validées : étapes 0 à 5, 7, 9 et 11.
> - Faites, en attente de « validé » :
>   - Classements en panneaux de bois tropicaux (police Lilita One), réduits à 35 % de la largeur ; panneau « comment jouer » en bas (80 % de large, vraies icônes des cadeaux TikTok dans public/gifts/) ; petites annonces (src/ui/toasts.js) juste au-dessus.
>   - Pause du chrono et des catastrophes sous `minPlayers` (fixé à 1), bandeau « EN ATTENTE x/n ».
>   - Catastrophes plus rapprochées (`disasterInterval` : 15 s).
>   - Étape 8 faite en avance (src/powers/), cadeaux décidés le 14/12/2026 (paliers en pièces dans config.js) : petit 1-9 = noix de coco qui assomme 3 s un joueur au hasard ; moyen 10-99 = bouclier ; gros 100-999 = requin sur un joueur au hasard, jamais le n°1 EN VIE ; énorme 1000+ = kraken sur le n°1 EN VIE. Seul le bouclier sauve du requin et du kraken. Radeau abandonné ; coco et bouclier échangés exprès (la coco pas chère crée du chaos).
>   - Kraken (en code, src/powers/kraken.js) : la tête sort de la mer derrière l'île, à côté du volcan (yeux jaunes à pupille fendue) ; un grand tentacule sort sur le flanc de l'île, passe en arche, s'enroule autour du n°1 et l'emporte.
>   - Requin modélisé dans Blender le 14/12/2026 (public/models/requin.glb) : depuis le 15/12/2026, l'aileron arrive dans la mer du coin bas-droit de l'écran (seule mer bien visible : le bas est caché par les annonces et le panneau, les côtés par les palmiers), le requin saute sur sa cible figée de peur, la croque, fait demi-tour et replonge avec elle. Les likes ne permettent plus de le semer.
> - À savoir pour reprendre :
>   - Blender MCP pas branché : les modèles se font par script Blender en ligne de commande (commande dans le README ; `-- --requin --apercu` pour le requin seul et ses images de contrôle dans tools/blender/preview/). Kraken et noix de coco encore faits en code (à refaire en .glb Blender).
>   - Captures : Playwright (devDependency) avec Edge (`channel: 'msedge'`, `--use-angle=d3d11 --enable-gpu`), fenêtre 1080x1920, attendre ~14 s le chargement ; `npm run sim` doit tourner. Touches du simulateur : 1-4 = cadeaux, D = catastrophe.
>   - `server/leaderboard.json` contient les faux records du simulateur : le vider avant le vrai live.
> - Vidéos TikTok : relire docs/cinema.md (grammaire des plans) avant de tourner. Mode cinéma `?cine=<film>&rec=1` (src/cinema/) : plans scriptés, acteurs dirigés (actors.js), décor de Phuket, mer qui se retire avec sable mouillé (SEA_LEVEL dans island.js), poissons échoués (stranded.js), bateaux qui s'échouent.
>   - Vidéo Tilly Smith (tsunami 2004) TERMINÉE le 20/12/2026 : Bureau `tilly-smith-montage.mp4` (45,8 s, films `couverture` en accroche au ralenti, `plage`, `mer`, `classe`, `fuite`) et miniature `tilly-smith-couverture.jpg` (film `miniature`, série « HISTOIRE VRAIE #1 »). Publication prévue le 26/12/2026 vers 18-19 h (anniversaire), après un test en privé.
>     - Voix : ElevenLabs Harry (narrateur). Textes animés mot à mot, bruitages ElevenLabs, mixage -14 LUFS. Scripts de montage : `C:\Users\narut\voix-ia\montage\` (montage.py, textes.py, miniature.py, cine-rec.mjs).
>     - Enregistrement : `node cine-rec.mjs <film> <sortie.mp4> [lent=0.4]` → `?cine=<film>&rec=1`, pas fixe + WebCodecs (src/cinema/cinema.js), aucune image perdue ; `&lent=` = ralenti.
>     - Rendu « films seulement » via `GROUND_DETAIL.value = 1` (island.js, mis par createCinema) : sable détaillé, fond découvert mouillé avec flaques, vague du tsunami détaillée (écume en paquets, face turquoise → bleu nuit, voile d'embruns ; src/disasters/tsunami.js, uniform `uDetail`). En jeu (valeur 0) rien ne change.
>     - Reste : la vague surgit d'un coup près du rivage.
>   - Vidéo Juliane Koepcke (« HISTOIRE VRAIE #2 », crash LANSA 508 de 1971, sans détails durs) : 14 films jungle/avion dans src/cinema/films.js (chute, cabine, hublot, turbulence, foudre, ejection, canopee, reveil, secours, souvenir, riviere, cabane, sauvee, fin), décor jungle.js. Aperçu complet le 20/12/2026 avec textes, titres et bruitages : `C:\Users\narut\voix-ia\juliane\apercu.py` → Bureau `juliane-complet-essai.mp4` (68,5 s). Refaite les 21 et 22/12/2026 : nouvelle accroche, jungle et eau (foliage.js, water.js), finition d'image (look.js), visages animés à 14 expressions (face.js), cheveux peints (hair.js). Têtes réservées aux films : `cine*.glb` (`build_models.py -- --cine`), les `perso*.glb` du jeu ne changent pas. Planche des expressions : `?cine=visages`. Reste : « validé » de Clément, miniature, date de publication.
>   - Persos refaits le 20/12/2026 (tools/blender/build_models.py, `-- --perso` et `-- --fille`) : visages haute définition, variante fille utilisée par ~la moitié des joueurs (selon le pseudo), formes de morphing peur / cri / cligne sur la partie « fixe » (retirées en jeu, animées dans les vidéos avec `expr` dans le script d'un acteur).
>   - Tout est sur GitHub depuis le 22/12/2026, sauf le dossier de montage `C:\Users\narut\voix-ia` (voix, bruitages, scripts) et les vidéos.
> - Ensuite : étape 6 (requin en catastrophe, réutiliser le requin de powers.js).

- [x] 0. Plan des fichiers + installation du projet (aucun visuel)
- [x] 1. L'île seule : terrain lisse, mer animée, palmiers, lumière, caméra 9:16
- [x] 2. Un perso lisse avec son pseudo au-dessus (un seul modèle, bien fini)
- [x] 3. Apparition des joueurs via le simulateur (rebond d'entrée, 50 joueurs testés)
- [x] 4. Déplacements des persos sur l'île + course boostée par les likes
- [x] 5. Catastrophe 1 : tsunami (annonce 10 s, animation, éliminations)
- [ ] 6. Catastrophe 2 : requin
- [x] 7. Catastrophe 3 : volcan
- [ ] 8. Cadeaux : bouclier, radeau, requin ciblé
- [x] 9. Partie infinie : vagues de difficulté + accalmie, retour sur l'île, temps de survie et records
- [ ] 10. UI : règle permanente, timer, survivants, annonces
- [x] 11. Classements : top 5 du live (chronos) + top 5 permanent (meilleurs temps, leaderboard.json)
- [ ] 12. Juice global : secousse d'écran, particules, ralenti sur les moments forts
- [ ] 13. Optimisation : stress test 100 joueurs, 60 fps, rendu testé en 1080x1920
- [ ] 14. Connexion au vrai live TikTok

## Contraintes
- Code simple, pas de sur-ingénierie, pas de tests unitaires pour l'instant
- Code commenté en français
- README court : installation + lancement
- Réponses courtes : pas de longues explications, montre la capture et résume en 3 lignes
