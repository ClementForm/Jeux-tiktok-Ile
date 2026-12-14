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
- **Catastrophes** : une toutes les ~30 s, annoncées 5 s avant (tsunami, éruption volcanique, requin). Les persos dans la zone fuient d'eux-mêmes ; ceux encore dedans à l'impact peuvent être éliminés
- **Vagues de difficulté** : la difficulté monte à chaque catastrophe (zone plus grande, plus d'éliminations, persos qui paniquent) jusqu'à un pic, puis « Accalmie » et retour au niveau 1
- **Retour sur l'île** : un éliminé réapparaît en réécrivant dans le chat (après un court délai) ; son chrono repart de zéro
- **Likes** : le perso du spectateur court plus vite, ce qui augmente ses chances d'esquiver la zone touchée
- **Cadeaux** :
  - petit = bouclier (protège d'une catastrophe)
  - moyen = radeau (survit au tsunami)
  - gros = requin envoyé sur un joueur ciblé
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
- Tests avec 50 joueurs, stress test avec 200 joueurs
- Compteur FPS visible en mode simulation uniquement

## Performance
- Objectif : 60 fps stables avec 200 joueurs simultanés (le PC fait aussi tourner LIVE Studio et l'encodage)
- InstancedMesh pour les persos, géométries et matériaux partagés
- Pseudos rendus en sprites/canvas, pas en éléments HTML
- Pixel ratio plafonné à 1.5, ombres limitées à la lumière principale
- Modèles Blender : moins de 2 000 triangles par perso, export .glb compressé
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

> **Où on en est (14/12/2026)** : étapes 0 à 4 validées. Déjà faits mais en attente de validation : tsunami (étape 5), éruption volcanique (étape 7, faite en avance) et une partie de l'étape 9/11 (partie infinie : vagues + accalmie, retour après 10 s, panneaux EN VIE / RECORDS, « NOUVEAU RECORD ! »). Prochaine action : obtenir le retour sur la partie infinie, puis valider l'étape 5.
- [x] 0. Plan des fichiers + installation du projet (aucun visuel)
- [x] 1. L'île seule : terrain lisse, mer animée, palmiers, lumière, caméra 9:16
- [x] 2. Un perso lisse avec son pseudo au-dessus (un seul modèle, bien fini)
- [x] 3. Apparition des joueurs via le simulateur (rebond d'entrée, 50 joueurs testés)
- [x] 4. Déplacements des persos sur l'île + course boostée par les likes
- [ ] 5. Catastrophe 1 : tsunami (annonce 10 s, animation, éliminations)
- [ ] 6. Catastrophe 2 : requin
- [ ] 7. Catastrophe 3 : volcan
- [ ] 8. Cadeaux : bouclier, radeau, requin ciblé
- [ ] 9. Partie infinie : vagues de difficulté + accalmie, retour sur l'île, temps de survie et records
- [ ] 10. UI : règle permanente, timer, survivants, annonces
- [ ] 11. Classements : top 5 du live (chronos) + top 5 permanent (meilleurs temps, leaderboard.json)
- [ ] 12. Juice global : secousse d'écran, particules, ralenti sur les moments forts
- [ ] 13. Optimisation : stress test 200 joueurs, 60 fps, rendu testé en 1080x1920
- [ ] 14. Connexion au vrai live TikTok

## Contraintes
- Code simple, pas de sur-ingénierie, pas de tests unitaires pour l'instant
- Code commenté en français
- README court : installation + lancement
- Réponses courtes : pas de longues explications, montre la capture et résume en 3 lignes
