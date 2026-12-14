// Tous les réglages du jeu sont ici.
export const CONFIG = {
  wsUrl: 'ws://localhost:8787',

  // Partie infinie : vagues de difficulté
  waves: {
    length: 6,               // catastrophes par vague (la 6e est le pic : presque tout le monde y passe)
    calm: 15,                // accalmie (s) entre deux vagues, puis retour au niveau 1
    rejoinDelay: 10,         // un éliminé peut revenir en réécrivant après ce délai (s)
  },
  disasterInterval: 25,      // pause (s) entre la fin d'une catastrophe et l'annonce de la suivante
  disasterWarning: 5,        // annoncée 5 s avant (compte à rebours)
  fleeReaction: [0.5, 3.5],  // délai (s) avant qu'un perso de la zone se mette à fuir (au hasard)
  // Difficulté qui monte dans une vague : chaque catastrophe est plus dure que la précédente
  // [valeur au niveau 1, ajout à chaque niveau, maximum]
  difficulty: {
    eliminationRate: [0.25, 0.15, 1], // chances d'être éliminé si la catastrophe vous atteint
    zoneShare: [0.35, 0.05, 0.6],     // tsunami : part de l'île touchée
    circles: [5, 1.5, 12],            // éruption : nombre de cercles
    circleRadius: [2, 0.12, 2.6],     // éruption : rayon des cercles
    reactionDelay: [0, 0.3, 1.5],     // secondes de réaction en plus (les persos paniquent)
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
  gifts: {
    small: { action: 'shield', maxDiamonds: 9 },
    medium: { action: 'raft', maxDiamonds: 99 },
    big: { action: 'shark' },
  },

  // Rendu
  maxPixelRatio: 1.5,
  bloom: { strength: 0.28, radius: 1.0, threshold: 1.0 }, // seuil haut : seule la lave brille ; radius 1 = halo serré

  // Caméra fixe (format 9:16)
  camera: { fov: 40, position: [0, 30, 46], target: [0, 0, -2] },

  // Modèles .glb présents dans public/models/ (les autres sont générés en code)
  glbModels: ['palmier', 'rocher', 'volcan', 'perso'],

  // Joueurs
  player: {
    max: 40,             // nombre maximum de joueurs sur l'île (les suivants sont ignorés)
    scale: 1.3,          // le modèle fait 0,8 unité de haut
    labelHeight: 0.6,    // hauteur du pseudo (unités du monde)
    colors: ['#ff3b5c', '#ffb020', '#2ee86b', '#1e9bff', '#a259ff', '#ff5fd2', '#00d8c8', '#ff7a1a'],
  },
};
