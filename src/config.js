// Tous les réglages du jeu sont ici.
export const CONFIG = {
  wsUrl: 'ws://localhost:8787',

  // Partie infinie : vagues de difficulté
  waves: {
    length: 6,               // catastrophes par vague (la 6e est le pic : presque tout le monde y passe)
    calm: 15,                // accalmie (s) entre deux vagues, puis retour au niveau 1
    rejoinDelay: 10,         // un éliminé peut revenir en réécrivant après ce délai (s)
  },
  // Sous ce nombre de joueurs en vie, le chrono de survie et les catastrophes sont en pause
  // (évite qu'un joueur seul prenne de l'avance en début de live). 1 = pause seulement si l'île est vide.
  minPlayers: 1,
  disasterInterval: 15,    // pause (s) entre la fin d'une catastrophe et l'annonce de la suivante
  disasterWarning: 5,        // annoncée 5 s avant (compte à rebours)
  fleeReaction: [0.5, 3.5],  // délai (s) avant qu'un perso de la zone se mette à fuir (au hasard)
  // Difficulté qui monte dans une vague : chaque catastrophe est plus dure que la précédente
  // [valeur au niveau 1, ajout à chaque niveau, maximum]
  difficulty: {
    // Un peu plus dur depuis le 19/12/2026 (avant : [0.25, 0.15, 1], [0.35, 0.05, 0.6], [5, 1.5, 12], [2, 0.12, 2.6], [0, 0.3, 1.5])
    eliminationRate: [0.35, 0.15, 1], // chances d'être éliminé si la catastrophe vous atteint
    zoneShare: [0.4, 0.06, 0.65],     // tsunami : part de l'île touchée
    circles: [6, 1.5, 13],            // éruption : nombre de cercles
    circleRadius: [2.2, 0.12, 2.8],   // éruption : rayon des cercles
    reactionDelay: [0.2, 0.3, 1.6],   // secondes de réaction en plus (les persos paniquent)
  },
  fleeSpeed: 0.75,           // fuite bras en l'air, moins rapide que la marche : les likes font la différence
  tsunami: {
    travel: 2.8,             // durée de l'arrivée de la vague (s)
    recede: 2.5,             // durée du retrait de l'eau (s)
  },

  // Likes -> vitesse de course
  baseSpeed: 1,
  likeSpeedBoost: 0.05,      // bonus par like
  maxSpeed: 3,
  likeBoostDecay: 0.15,      // le bonus de vitesse retombe de 0,15 par seconde

  // Cadeaux -> actions (seuils en diamants pour le vrai live)
  // Prix en pièces TikTok (1 pièce ≈ 1,4 centime pour le spectateur) :
  //   petit 1-9 (Rose : 0,01 €), moyen 10-99, gros 100-999 (Hand Heart : 1,40 €), énorme 1000+ (Galaxy : 13 €)
  // action = 'shield' | 'coconut' | 'shark' | 'kraken' (on peut les échanger librement)
  // example = cadeau TikTok conseillé dans le panneau du bas : [nom affiché, prix en pièces, icône dans public/]
  gifts: {
    small: { action: 'coconut', maxDiamonds: 9, example: ['Rose', 1, 'gifts/rose.png'] },                 // noix de coco sur un joueur au hasard
    medium: { action: 'shield', maxDiamonds: 99, example: ['Donut', 30, 'gifts/donut.png'] },             // bouclier
    big: { action: 'shark', maxDiamonds: 999, example: ['Hand Hearts', 100, 'gifts/hand_hearts.png'] },   // requin sur un joueur au hasard (jamais le n°1)
    huge: { action: 'kraken', example: ['Galaxy', 1000, 'gifts/galaxy.png'] },                            // kraken sur le n°1 du classement EN VIE
  },
  coconutStun: 3, // secondes pendant lesquelles un joueur touché par une noix de coco est assommé
  // Requin du gros cadeau : saute de la mer sur un joueur au hasard (jamais le n°1 du classement EN VIE)
  shark: {
    approach: 2,  // durée de l'approche de l'aileron dans la mer avant le saut (s)
  },

  // Sons (de 0 à 1) : volume général, puis dosage de l'ambiance (vagues, vent, oiseaux) et de la musique (0 = coupée)
  audio: { volume: 0.7, ambiance: 0.55, music: 1 },

  // Rendu
  maxPixelRatio: 1.5,
  bloom: { strength: 0.28, radius: 1.0, threshold: 1.0 }, // seuil haut : seule la lave brille ; radius 1 = halo serré

  // Caméra fixe (format 9:16)
  camera: { fov: 40, position: [0, 30, 46], target: [0, 0, -2] },

  // Modèles .glb présents dans public/models/ (les autres sont générés en code)
  glbModels: ['cine', 'cine_fille', 'cine_adulte', 'cine_adulte_fille', 'cine_adulte_fille_lunettes', 'palmier', 'rocher', 'volcan', 'perso', 'requin',
    'hotel', 'parasol', 'parasol2', 'transat', 'bateau', 'colline', 'perso_fille', 'perso_adulte', 'perso_adulte_fille', 'classe', 'pupitre', 'sieges', 'cabine', 'avion', 'arbre_jungle', 'arbre_jungle2', 'fougere', 'bananier', 'cabane', 'pirogue', 'perso_adulte_fille_lunettes'], // à partir d'hotel : vidéos (mode cinéma)

  // Joueurs
  player: {
    max: 40,             // nombre maximum de joueurs sur l'île (les suivants sont ignorés)
    scale: 1.3,          // le modèle fait 0,8 unité de haut
    labelHeight: 0.6,    // hauteur du pseudo (unités du monde)
    colors: ['#ff3b5c', '#ffb020', '#2ee86b', '#1e9bff', '#a259ff', '#ff5fd2', '#00d8c8', '#ff7a1a'],
  },
};
