import * as THREE from 'three';
import { loadModel } from '../world/models.js';
import { riverX, groundY, RIVER_W, WATER_Y } from './jungle.js';
// Films du mode cinéma (voir docs/cinema.md pour la grammaire des plans).
// Plan : { at (s), dur (s), fov, from: [position, cible], to: [position, cible] } ; coupe franche au plan suivant.
// Repères de l'île : plage avant vers z = 13, côtés x = ±9.5, volcan en (-1, -8.5), mer à y = 0.

// Lissage pour les mouvements de la mer
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// Plage d'un hôtel de Phuket (histoire de Tilly Smith) : volcan remplacé par une colline de jungle
const beachZ = (x) => 13 * Math.sqrt(1 - (x / 9.5) ** 2) - 1.3; // milieu de la bande de sable
const PHUKET = {
  hideVolcano: true,
  props: [
    { model: 'colline', x: -1, z: -8.5, y: 0.2 },
    // Palmiers sur la colline (jungle)
    ...[[-3.5, -7, 1.4], [1.8, -7.5, 1.6], [-1, -5.2, 0.9], [-4.6, -10, 0.8], [2.8, -10.5, 0.7], [0, -9.5, 3.2]]
      .map(([x, z, y]) => ({ model: 'palmier', x, z, y, rot: x * 1.7, scale: 1.1 })),
    { model: 'hotel', x: -2.2, z: 3.2, rot: 0.12 },
    ...[-5.6, -2.8, 0, 2.8, 5.6].flatMap((x, i) => [
      { model: i % 2 ? 'parasol2' : 'parasol', x, z: beachZ(x) - 0.3 },
      { model: 'transat', x: x + 0.55, z: beachZ(x) - 0.2, rot: -Math.atan2(x, 13) * 0.6 },
    ]),
    { model: 'bateau', x: 3.8, z: 16.4, y: -0.03, rot: 1.96, float: true }, // parallèles au rivage, s'échouent quand la mer part
    { model: 'bateau', x: -6.2, z: 15.6, y: -0.03, rot: -2.2, float: true },
  ],
};

// Tilly et ses parents près du parasol du milieu (mêmes acteurs dans toutes les scènes)
const TILLY = '#ff5fd2', MAMAN = '#ffb020', PAPA = '#1e9bff';

// Salle de classe en Angleterre (posée en hauteur, loin de l'île : murs et plafond la ferment)
const CY = 30;                                                   // hauteur du plancher
const DESKS = [-1.6, 0, 1.6].flatMap((x) => [-0.9, 0.5, 1.9].map((z) => [x, z]));
const CLASSE = {
  props: [
    { model: 'classe', x: 0, z: 0, y: CY },
    ...DESKS.map(([x, z]) => ({ model: 'pupitre', x, z, y: CY })),
  ],
  // Néons du plafond + ambiance chaude (sinon la pièce fermée est sombre)
  ambient: { intensity: 0.35 },
  lights: [[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.6], [1.5, 1.6]].map(([x, z]) => ({ x, y: CY + 2.5, z, intensity: 1.6, distance: 9 })),
};
// Élève assis à son pupitre (chaise 0,42 derrière), tourné vers le tableau
const pupil = (model, color, [x, z], extra = []) =>
  ({ model, color, x, z: z + 0.42, yaw: Math.PI, script: [{ at: 0, sit: true, face: [x, -3] }, ...extra] });

export const FILMS = {
  // Scène 4 (test) : deux semaines plus tôt, en Angleterre, le prof de géographie explique les tsunamis
  classe: {
    players: 0, duration: 10, events: [], set: CLASSE, floor: CY,
    cast: [
      // Le prof : il montre la vague dessinée au tableau, puis se tourne vers la classe
      { model: 'perso_adulte', color: '#7a5cff', x: -2.3, z: -2.5, yaw: Math.PI,
        script: [{ at: 0, mood: 'montre', face: [-1.4, -3] }, { at: 6.5, mood: 'calme', face: [-0.5, 0.5] }] },
      // Tilly au premier rang (pupitre de gauche) : elle écoute, puis lève la main
      pupil('perso_fille', TILLY, DESKS[0], [{ at: 6.8, mood: 'main', face: [-1.6, -3] }]),
      pupil('perso', '#2ee86b', DESKS[3]),
      pupil('perso_fille', '#ffb020', DESKS[6]),
      pupil('perso_fille', '#3fa7ff', DESKS[1]),
      pupil('perso', '#ff7a1a', DESKS[4]),
      pupil('perso', '#a259ff', DESKS[7]),
      pupil('perso_fille', '#ff3b5c', DESKS[2]),
      pupil('perso', '#00d8c8', DESKS[5]),
    ],
    shots: [
      // 1. Plan d'ensemble depuis le fond de la classe : les élèves de dos, le prof au tableau
      { at: 0, dur: 3, fov: 50, from: [[2.9, CY + 2.3, 3.2], [-0.3, CY + 0.9, -2.4]], to: [[2.6, CY + 2.2, 3.0], [-0.3, CY + 1.0, -2.6]] },
      // 2. Travelling avant sur le tableau : la leçon en 3 dessins
      { at: 3, dur: 3, fov: 45, from: [[-1.15, CY + 1.5, -0.4], [-1.15, CY + 1.5, -3]], to: [[1.15, CY + 1.5, -0.4], [1.15, CY + 1.5, -3]] },
      // 3. Tilly, de face, qui écoute… puis lève la main
      { at: 6, dur: 2.2, fov: 44, from: [[-1.0, CY + 1.15, -2.7], [-1.6, CY + 0.75, -0.5]], to: [[-1.1, CY + 1.1, -2.5], [-1.6, CY + 0.8, -0.5]] },
      // 4. Le prof face à la classe
      { at: 8.2, dur: 1.8, fov: 42, from: [[-1.5, CY + 1.35, 1.0], [-2.0, CY + 1.0, -2.6]], to: [[-1.6, CY + 1.35, 0.7], [-2.0, CY + 1.0, -2.6]] },
    ],
  },

  // Scène 3 (test) : la mer se retire d'un coup, poissons échoués, touristes curieux, Tilly inquiète
  mer: {
    players: 0, duration: 14, events: [], set: { ...PHUKET, hideCorals: true },
    sea: (t) => -2.4 * smooth(1, 6.5, t),
    stranded: { count: 26, x: [-7, 7], z: [12.5, 17.5], hero: [[0.9, 14.7], [-0.3, 14.4], [2.6, 13.6], [-0.9, 13.6]] },
    cast: [
      { model: 'perso_fille', color: TILLY, x: -1.4, z: 11.8, yaw: 0, script: [{ at: 0, face: [-1.4, 16] }, { at: 11.5, expr: 'peur', face: [-1.3, 16] }, { at: 12.7, mood: 'montre', expr: 'cri', face: [-1.3, 16] }] },
      { model: 'perso_adulte_fille', color: MAMAN, x: -0.5, z: 11.1, script: [{ at: 0, face: [-1, 16] }, { at: 12.5, expr: 'peur', face: [-1.4, 11.8] }] },
      { model: 'perso_adulte', color: PAPA, x: -2.3, z: 11.0, script: [{ at: 0, face: [-1.8, 16] }] },
      // Touristes : ils descendent sur le sable découvert pour ramasser les poissons
      { model: 'perso_adulte', color: '#2ee86b', x: -3.6, z: 11.3, script: [{ at: 4, to: [-3.9, 14.3], speed: 0.6 }, { at: 9, mood: 'montre' }] },
      { model: 'perso_adulte_fille', color: '#ff3b5c', x: 2.6, z: 11.3, script: [{ at: 5, to: [3.3, 13.8], speed: 0.6 }] },
      { model: 'perso_adulte', color: '#3fd0ff', x: 1.2, z: 11.0, script: [{ at: 0, face: [1, 16] }] },
      { model: 'perso', color: '#a259ff', x: 4.2, z: 11, script: [{ at: 4.5, to: [4.4, 14.8], speed: 1.2 }, { at: 8.5, mood: 'montre' }] },
      { model: 'perso_adulte_fille', color: '#00d8c8', x: 5.2, z: 10.2, script: [{ at: 6, to: [5.4, 12.8], speed: 0.5 }] },
      { model: 'perso_adulte', color: '#ff7a1a', x: -5, z: 9.8, script: [{ at: 3.5, to: [-4.8, 13], speed: 0.6 }] },
    ],
    shots: [
      // 1. Plan large de côté : l'eau se vide sous nos yeux, les bateaux se posent sur le fond
      { at: 0, dur: 5.5, fov: 45, from: [[11, 4.5, 23], [0, -0.8, 13]], to: [[10, 4, 21.5], [0, -1, 13.5]] },
      // 2. Ras du sable mouillé : les poissons se débattent au premier plan, la plage floue derrière
      { at: 5.5, dur: 3, fov: 40, from: [[1.8, -0.7, 16.9], [0.4, -0.35, 11]], to: [[1.2, -0.7, 16.7], [0.1, -0.3, 11]] },
      // 3. Depuis le large : les touristes s'avancent sur le fond, l'hôtel derrière eux
      { at: 8.5, dur: 2.5, fov: 36, from: [[1.5, 1.0, 23.5], [0, 0.3, 11]], to: [[0.5, 1.1, 22.5], [0, 0.4, 11]] },
      // 4. Gros plan de face sur Tilly, depuis le sable découvert : bouche bée, elle a compris
      { at: 11, dur: 3, fov: 34, from: [[-0.85, 0.9, 14.6], [-1.4, 0.9, 11.8]], to: [[-1.0, 0.95, 14.0], [-1.4, 0.9, 11.8]] },
    ],
  },

  // Contrôle du décor de Phuket : quelques plans fixes
  decor: {
    players: 0, duration: 12, events: [], set: PHUKET,
    cast: [
      // Tilly (chouchou rose), sa maman et son papa près du parasol du milieu
      { model: 'perso_fille', color: '#ff5fd2', x: 1.5, z: 10.4, yaw: 0.3,
        script: [{ at: 0, to: [1.7, 11.4], speed: 0.7 }, { at: 1.5, face: [3, 16] }] },
      { model: 'perso_adulte_fille', color: '#ffb020', x: 2.5, z: 9.9, yaw: -0.4, script: [{ at: 0, face: [1.7, 11.4] }] },
      { model: 'perso_adulte', color: '#1e9bff', x: 0.9, z: 9.8, yaw: 0.5, script: [{ at: 0, face: [1.7, 11.4] }] },
      // Touristes qui se promènent sur la plage
      { model: 'perso_adulte', color: '#2ee86b', x: -5, z: 10.3, script: [{ at: 0, to: [-2.5, 11.4], speed: 0.8 }] },
      { model: 'perso_adulte_fille', color: '#ff3b5c', x: -4.2, z: 9.6, script: [{ at: 0, to: [-1.8, 10.8], speed: 0.8 }] },
      { model: 'perso', color: '#a259ff', x: 4.5, z: 10.2, script: [{ at: 0, to: [6.5, 9.5], speed: 1.6 }] },
      { model: 'perso_adulte_fille', color: '#00d8c8', x: 5.4, z: 9.2, yaw: -1.2, script: [{ at: 0, face: [4.5, 10] }] },
      { model: 'perso_adulte', color: '#ff7a1a', x: -2.3, z: 8, script: [{ at: 0, to: [-0.5, 7], speed: 0.6 }] },
    ],
    shots: [
      { at: 0, dur: 3, fov: 32, from: [[3.2, 1.4, 15.2], [1.4, 1.0, 10.8]], to: [[3.2, 1.4, 15.2], [1.4, 1.0, 10.8]] },
      { at: 3, dur: 3, fov: 36, from: [[4.5, 1.6, 13.8], [1.6, 1.1, 10.4]], to: [[4.5, 1.6, 13.8], [1.6, 1.1, 10.4]] },
      { at: 6, dur: 3, fov: 42, from: [[5, 7, 31], [-1.5, 2, 3]], to: [[5, 7, 31], [-1.5, 2, 3]] },
      { at: 9, dur: 3, fov: 40, from: [[-1, 2.5, 18], [-2, 1, 9]], to: [[-1, 2.5, 18], [-2, 1, 9]] },
    ],
  },

  // Tilly Smith (36 s) : calé sur le script de la voix off
  tsunami: {
    players: 24,
    // Petit groupe sur la plage, face à la mer (premiers plans des plans 2 et 3)
    actors: [[-1.2, 10.6, '#ff4d6d'], [0.6, 11.2, '#3fa7ff'], [2.2, 10.4, '#ffc93c']],
    duration: 36,
    events: [
      // Annonce à 15 s (les persos fuient), la vague frappe 5 s plus tard, de face
      { at: 15, run: ({ disasters }) => disasters.force('tsunami', { side: 0 }) },
    ],
    // La mer se retire (9 → 14 s) et reste basse jusqu'à l'arrivée de la vague (20 s)
    sea: (t) => -1.3 * smooth(9, 14, t) * (1 - smooth(19.5, 20.5, t)),
    shots: [
      // 1. Accroche : survol drone au ras de la mer vers l'île (plan d'établissement)
      { at: 0, dur: 3, fov: 45, from: [[6, 3, 58], [0, 3, 0]], to: [[3, 4.5, 34], [0, 3, -4]] },
      // 2. Plage paisible : plan bas depuis l'eau, le groupe au premier plan, travelling latéral lent
      { at: 3, dur: 6, fov: 36, from: [[5, 1.0, 17], [0, 1.0, 9]], to: [[1.5, 1.0, 17.5], [-1, 1.0, 9]] },
      // 3. La mer se retire : par-dessus l'épaule du groupe, on regarde le large
      { at: 9, dur: 6, fov: 40, from: [[1, 2.3, 5.2], [1, 0.2, 24]], to: [[0.8, 2.4, 5.6], [0, 0, 26]] },
      // 4. Ils fuient : caméra derrière eux, plongée légère, qui avance (tracking)
      { at: 15, dur: 5, fov: 45, from: [[0, 7, 21], [0, 1, 2]], to: [[0, 5, 16], [-1, 1.5, -2]] },
      // 5a. La vague arrive : plan large de côté, on la voit entière foncer sur la plage
      { at: 20, dur: 1.4, fov: 50, from: [[16, 3.5, 4], [0, 2.2, 13]], to: [[15, 3.2, 5], [0, 2.2, 11]] },
      // 5b. Elle déferle : contre-plongée face à elle, elle s'écrase juste devant nous
      { at: 21.4, dur: 0.7, fov: 55, from: [[0.5, 2.2, 1.5], [0, 3.5, 12]], to: [[0.5, 2.0, 1.0], [0, 4, 10]] },
      // 6. L'eau envahit l'île puis se retire : grand plan aérien en orbite lente
      { at: 22.1, dur: 5.4, fov: 42, from: [[-14, 17, 24], [0, 0, 3]], to: [[-7, 19, 28], [0, 0, 3]] },
      // 7. Les survivants : travelling avant lent sur ceux qui sont au pied du volcan
      { at: 27.5, dur: 4.5, fov: 36, from: [[5, 3.5, 6], [-1, 1, -3]], to: [[3.5, 3, 3.5], [-1, 1, -3]] },
      // 8. Fin : la caméra recule et s'élève, l'île redevient petite dans l'océan
      { at: 32, dur: 4, fov: 42, from: [[0, 6, 24], [0, 1, -3]], to: [[0, 24, 62], [0, 0, -3]] },
    ],
  },
};

// Ouverture paisible (avant que la mer se retire) : mêmes acteurs que la scène 3, mer normale
FILMS.plage = {
  ...FILMS.mer, duration: 5.5, sea: () => 0,
  shots: [
    // 1. Survol au ras de l'eau vers la plage de l'hôtel
    { at: 0, dur: 2.6, fov: 45, from: [[5, 2.2, 38], [-0.5, 1.5, 8]], to: [[2.5, 2.4, 24], [-1, 1.2, 8]] },
    // 2. La famille sous le parasol, face à la mer
    { at: 2.6, dur: 2.9, fov: 44, from: [[0.2, 1.3, 16.0], [-1.4, 0.85, 11.2]], to: [[-0.3, 1.2, 15.4], [-1.4, 0.85, 11.2]] },
  ],
};

// La fuite et la vague : Tilly alerte, la plage se vide (on contourne l'hôtel par la droite ou la gauche),
// le tsunami frappe la plage vide, la famille est sauve sur la colline. La vague arrive à 8,5 s.
const RUN = 2.5;
const flee = (model, color, x, z, at, side, end) => ({
  model, color, x, z, script: [
    { at, expr: 'cri', mood: 'panique', to: [side > 0 ? 2.9 : -6.7, 6.6], speed: RUN },
    { at: at + Math.hypot((side > 0 ? 2.9 : -6.7) - x, 6.6 - z) / RUN, to: end, speed: RUN, mood: 'panique' },
  ],
});
FILMS.fuite = {
  // 21 s : 2 s de plus sur le dernier plan pour l'appel à l'abonnement
  players: 0, duration: 21, set: { ...PHUKET, hideCorals: true },
  events: [{ at: 3.5, run: ({ disasters }) => disasters.force('tsunami', { side: 0 }) }],
  // Mer encore retirée ; elle remonte pendant le plan en plongée (6,2 → 8,4 s), avant la vague :
  // remontée plus tardive = l'eau surgissait d'un coup en plein plan de la vague (saut visible)
  sea: (t) => -2.4 * (1 - smooth(6.2, 8.4, t)),
  stranded: { count: 26, x: [-7, 7], z: [12.5, 17.5] },
  cast: [
    // Tilly entraîne sa mère ; le père montre l'hôtel pour donner l'alerte puis les suit
    // Raccord avec la fin de « mer » : Tilly crie face à la mer en montrant le large, puis se retourne et court
    { model: 'perso_fille', color: TILLY, x: -1.4, z: 11.8, yaw: 0, expr: 'cri', mood: 'montre', script: [
      { at: 0, face: [-1.3, 16] },
      { at: 0.8, mood: 'panique', to: [2.9, 6.6], speed: RUN },
      { at: 3.7, to: [2.3, -3.4], speed: RUN, mood: 'panique' },
      { at: 13, expr: 'peur', mood: 'calme', face: [1, 12] }] },
    { model: 'perso_adulte_fille', color: MAMAN, x: -0.5, z: 11.1, expr: 'peur', script: [
      { at: 0, face: [-1.4, 11.8] },
      { at: 0.9, mood: 'panique', to: [3.3, 6.9], speed: RUN },
      { at: 3.9, to: [2.9, -3.0], speed: RUN, mood: 'panique' },
      { at: 13, mood: 'calme', face: [1, 12] }] },
    { model: 'perso_adulte', color: PAPA, x: -2.3, z: 11.0, expr: 'peur', script: [
      { at: 0.4, mood: 'montre', face: [-2.2, 3.2] },
      { at: 1.2, mood: 'panique', to: [2.5, 7.3], speed: RUN + 0.3 },
      { at: 3.7, to: [1.7, -3.2], speed: RUN + 0.3, mood: 'panique' },
      { at: 13, mood: 'calme', face: [1, 12] }] },
    flee('perso_adulte', '#2ee86b', -3.9, 14.3, 1.4, -1, [-4.5, -3.6]),
    flee('perso_adulte_fille', '#ff3b5c', 3.3, 13.8, 1.0, 1, [3.6, -2.6]),
    flee('perso_adulte', '#3fd0ff', 1.2, 11.0, 0.8, 1, [0.9, -3.8]),
    flee('perso', '#a259ff', 4.4, 14.8, 1.6, 1, [4.0, -3.3]),
    flee('perso_adulte_fille', '#00d8c8', 5.4, 12.8, 1.2, 1, [4.8, -2.8]),
    flee('perso_adulte', '#ff7a1a', -4.8, 13.0, 1.8, -1, [-5.6, -2.8]),
  ],
  shots: [
    // 1. Tilly crie et part en courant (de face, elle fonce vers nous)
    { at: 0, dur: 1.05, fov: 34, from: [[-0.85, 0.95, 14.0], [-1.4, 0.9, 11.8]], to: [[-0.9, 0.98, 13.8], [-1.2, 0.9, 11.2]] },
    // 1b. Plan large de côté : la famille détale vers l'hôtel
    { at: 1.05, dur: 1.25, fov: 46, from: [[8.5, 2.6, 13.5], [0.5, 0.6, 9.5]], to: [[8.5, 2.6, 13.0], [1.8, 0.6, 8.0]] },
    // 2. Plongée depuis l'hôtel : tout le monde quitte la plage, le sable plein de poissons
    { at: 2.3, dur: 2.9, fov: 46, from: [[4.5, 6.2, 1.0], [0, 0.2, 10.5]], to: [[4.0, 6.6, 0.0], [0.5, 0.2, 9]] },
    // 3. Depuis la colline : la plage vide, pleine de poissons, et la vague qui se lève au large
    { at: 5.2, dur: 3.3, fov: 46, from: [[-2.2, 5.4, 5.6], [-0.5, 0.2, 18]], to: [[-2.2, 5.9, 5.4], [-0.5, 0.8, 18]] },
    // 4. La vague de côté, entière, qui s'écrase sur la plage vide
    { at: 8.5, dur: 2.1, fov: 50, from: [[16, 3.5, 4], [0, 2.2, 13]], to: [[15, 3.4, 5], [0, 2.0, 11]] },
    // 5. Vue aérienne : l'eau envahit la plage et l'hôtel
    { at: 10.6, dur: 2.6, fov: 42, from: [[-14, 17, 24], [0, 0, 3]], to: [[-10, 18, 26], [0, 0, 3]] },
    // 6. La famille saine et sauve sur la colline, de dos, face à la plage inondée (travelling avant lent)
    { at: 13.2, dur: 7.8, fov: 44, from: [[2.5, 3.4, -8.0], [2.0, -0.1, 9]], to: [[2.4, 3.0, -7.0], [2.0, -0.1, 9]] },
  ],
};


// Couverture TikTok (image fixe) : Tilly crie face à nous, la vague géante se dresse derrière elle
FILMS.couverture = {
  ...FILMS.fuite, duration: 10,
  // Sans les deux parasols au-dessus de la caméra (leur dessous gâchait le ciel, où va le titre)
  set: { ...PHUKET, hideCorals: true, props: PHUKET.props.filter((p) => !(p.model.startsWith('parasol') && Math.abs(p.x - 1.4) < 2)) },
  cast: [
    { model: 'perso_fille', color: TILLY, x: 1.4, z: 11.9, yaw: Math.PI, expr: 'cri', mood: 'calme', script: [
      { at: 0, face: [1.5, 8.0] }] },
    flee('perso_adulte', '#2ee86b', -3.9, 14.3, 7.6, -1, [-4.5, -3.6]),
    flee('perso_adulte_fille', '#ff3b5c', 3.3, 13.8, 7.4, 1, [3.6, -2.6]),
  ],
  shots: [
    // Caméra basse devant Tilly, regard vers le large : elle au premier plan, la vague au-dessus d'elle
    { at: 0, dur: 10, fov: 50, from: [[1.5, 1.45, 9.1], [1.4, 1.75, 20]], to: [[1.5, 1.45, 9.1], [1.4, 1.75, 20]] },
  ],
};

// Miniature (modèle de la série) : même scène que la couverture, Tilly au centre de l'image (zone 3:4 de la grille du profil),
// la vague remplit le haut, derrière le titre
FILMS.miniature = {
  ...FILMS.couverture,
  shots: [{ at: 0, dur: 10, fov: 56, from: [[1.5, 1.25, 9.3], [1.4, 0.95, 20]], to: [[1.5, 1.25, 9.3], [1.4, 0.95, 20]] }],
};

// ---------------------------------------------------------------- HISTOIRE VRAIE #2 : Juliane Koepcke (Pérou, 1971)
// En plein ciel, l'île est cachée (storm.js) : sièges à l'origine, jungle 170 plus bas.
const JULIANE = '#4fc3f7';
// Juliane assise au milieu de sa rangée de sièges (accrochée aux sièges : elle tournoie avec eux)
const juliane = (script = [], extra = {}) => ({ model: 'perso_adulte_fille', color: JULIANE, x: 0, z: 0.03, yaw: 0, parent: 'sieges',
  expr: 'cri', mood: 'panique', script: [{ at: 0, sit: true }, ...script], ...extra });

// Plan 1 (accroche) : elle tombe en tournoyant dans l'orage, attachée à son siège ; éclairs derrière elle
FILMS.chute = {
  players: 0, duration: 6, events: [], floor: 0,
  storm: {
    fall: 24,
    // Les sièges basculent en arrière (elle regarde vers le haut, vers nous) et tournoient lentement
    spin: (t) => [-0.55 + 0.12 * Math.sin(t * 1.3), 0.5 * Math.sin(t * 0.9) - 0.2, 0.25 * Math.sin(t * 0.7 + 0.5)],
    strikes: [
      { at: 0.5, from: [-120, -40, 10], to: [-90, -150, -90] },
      { at: 3.4, from: [110, -40, 0], to: [85, -150, -95] },
    ],
  },
  cast: [juliane([{ at: 0, look: 'cam' }, { at: 1.35, expr: 'peur', look: [2, -8, 5] }, { at: 2.1, look: [-3, -8, 5] }, { at: 2.9, expr: 'cri', look: 'cam' }])],
  shots: [
    // Accroche : ses yeux paniqués plein cadre, puis recul brutal qui découvre le vide, puis elle s'éloigne vers la jungle
    { at: 0, dur: 0.55, fov: 50, from: [[-0.05, 1.75, 0.45], [-0.12, 1.1, -0.55]], to: [[-0.05, 1.85, 0.55], [-0.12, 1.1, -0.55]] },
    { at: 0.55, dur: 0.65, fov: 50, from: [[-0.05, 1.85, 0.55], [-0.12, 1.1, -0.55]], to: [[1.0, 5.4, 2.7], [0, 0, -0.7]] },
    { at: 1.2, dur: 2.5, fov: 50, from: [[1.0, 5.4, 2.7], [0, 0, -0.7]], to: [[0.8, 6.0, 2.6], [0, 0, -0.7]] },
    { at: 3.7, dur: 2.3, fov: 50, from: [[0.8, 6.0, 2.6], [0, 0, -0.7]], to: [[0.5, 17, 5], [0, 0, -0.7]] },
  ],
};

// ---- Cabine de l'avion (plans 2 et 3) : cabine à l'origine, plancher y = 0, avant vers +Z.
// Rangées tous les 0,9 (devant chaque hublot) ; Juliane côté droit (x > 0) au hublot, sa mère au milieu.
const ROWS = [...Array(16)].map((_, k) => -0.15 + (k - 8) * 0.9); // hublot 0,6 devant chaque rangée : on le voit à côté du visage
const SIDE = 1.29, PLACE = [-0.66, 0, 0.66];                         // centre d'une rangée de 3, décalage des places
const ROW_J = -0.15;                                                   // rangée de Juliane
const MAMAN_J = '#f2a65a';
const CABINE = {
  props: [
    { model: 'cabine', x: 0, z: 0, y: 0 },
    ...ROWS.flatMap((z) => [-1, 1].map((s) => ({ model: 'sieges', x: s * SIDE, z, y: 0 }))),
  ],
};
// Passagers des autres places : [côté, rangée, place (0 couloir, 1 milieu, 2 hublot), modèle, couleur]
const PASSAGERS = [
  [1, ROW_J + 0.9, 2, 'perso_adulte', '#2ee86b'], [1, ROW_J + 0.9, 1, 'perso_adulte_fille', '#ff3b5c'], [1, ROW_J + 1.8, 0, 'perso_adulte', '#ff7a1a'],
  [-1, ROW_J + 0.9, 0, 'perso_adulte', '#7a5cff'], [-1, ROW_J, 1, 'perso_adulte_fille', '#00b8c8'], [-1, ROW_J, 2, 'perso', '#ffd23f'],
  [-1, ROW_J + 1.8, 2, 'perso_adulte_fille', '#a259ff'], [-1, ROW_J + 2.7, 1, 'perso_adulte', '#3fa7ff'],
  [1, ROW_J + 2.7, 2, 'perso_fille', '#ff5fd2'], [1, ROW_J - 0.9, 1, 'perso_adulte', '#8bc34a'], [-1, ROW_J - 0.9, 0, 'perso_adulte_fille', '#e91e63'],
  [1, ROW_J + 3.6, 1, 'perso_adulte_fille', '#00d8c8'], [-1, ROW_J + 3.6, 2, 'perso_adulte', '#ffb020'],
];
const cabinCast = (jul = [], mom = [], others = [], hideFront = false) => [
  { model: 'perso_adulte_fille', color: JULIANE, x: SIDE + 0.66, z: ROW_J + 0.03, yaw: 0, script: [{ at: 0, sit: true }, ...jul] },
  { model: 'perso_adulte_fille', color: MAMAN_J, hair: '#d9a441', x: SIDE, z: ROW_J + 0.03, yaw: 0, script: [{ at: 0, sit: true }, ...mom] },
  ...PASSAGERS.filter(([s, z]) => !(hideFront && s > 0 && z > ROW_J + 0.5 && z < ROW_J + 3.2)).map(([s, z, p, m, c], i) => ({ model: m, color: c,
    hair: [null, '#1a1410', '#d9a441', '#8a8a8a', '#a0441c', null, '#2b1d14', '#e2c27a'][i % 8], x: s * SIDE + s * (p - 1) * 0.66, z: z + 0.03, yaw: 0,
    script: [{ at: 0, sit: true }, ...others] })),
];
// Lampes du plafond (allumées en continu, ou qui vacillent pendant l'orage) + cadeaux de Noël sur le porte-bagages
function cabinSetup({ scene }, storm) {
  const lamps = [];
  for (const z of [-6, -3, 0, 3, 6]) {
    const l = new THREE.PointLight('#ffe9c4', 2.2, 7, 1.4);
    l.position.set(0, 2.8, z);
    scene.add(l);
    lamps.push(l);
  }
  const amb = new THREE.AmbientLight('#ffeed8', storm ? 0.25 : 0.45);
  // Ciel vu par les hublots : ovale lumineux juste derrière chaque trou (bleu clair, ou gris d'orage qui s'éclaire aux éclairs)
  const skyMat = new THREE.MeshBasicMaterial({ color: storm ? '#3a4352' : '#d6ecff', toneMapped: false });
  const skyGeo = new THREE.CircleGeometry(1, 24);
  for (const side of [-1, 1]) for (let k = -9; k < 9; k++) {
    const w = new THREE.Mesh(skyGeo, skyMat);
    w.scale.set(0.28, 0.4, 1);
    w.position.set(side * 2.56, 1.25, 0.45 + k * 0.9);
    w.rotation.y = -side * Math.PI / 2;
    scene.add(w);
  }
  scene.add(amb);
  // Cadeaux emballés (papier coloré + ruban) au-dessus de la rangée de Juliane
  const gifts = [['#e23b3b', '#f2c230', 0.34], ['#2e9b4f', '#ffffff', 0.26], ['#1e6fd8', '#f2c230', 0.3]].map(([c, r, size], i) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.8, size), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })));
    const rib = new THREE.MeshStandardMaterial({ color: r, roughness: 0.4 });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(size + 0.01, size * 0.8 + 0.01, 0.05), rib));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, size * 0.8 + 0.01, size + 0.01), rib));
    g.position.set(0.5 + i * 0.16, 2.0, ROW_J + 0.75 + i * 0.32); // sous le coffre au-dessus de la rangée retirée : ils tombent devant elles
    g.visible = false;                                                // cachés dans le coffre tant qu'ils ne tombent pas
    g.rotation.y = i * 0.5;
    g.traverse((o) => { o.castShadow = true; });
    scene.add(g);
    return { g, v: new THREE.Vector3(), w: (i - 1) * 3, falling: false, rest: 0.34 + 0.1 + size * 0.4 };
  });
  // Le cadeau de Noël pour le père, sur les genoux de la mère
  const lap = new THREE.Group();
  lap.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.3), new THREE.MeshStandardMaterial({ color: '#d42a2a', roughness: 0.6 })));
  const rib = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.4 });
  lap.add(new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.25, 0.06), rib), new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.25, 0.31), rib));
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.025, 8, 16), rib);
  bow.position.y = 0.14; lap.add(bow);
  lap.position.set(SIDE, 0.62, ROW_J + 0.42);
  scene.add(lap);
  return { lamps, amb, gifts, lap, skyMat };
}

// Plan 2 : vol paisible au-dessus des nuages, la veille de Noël. Juliane au hublot, sa mère à côté
const HOTESSE_Z = -0.6;                                      // l'hôtesse au milieu de l'allée, face à la caméra
FILMS.cabine = {
  players: 0, duration: 3, events: [], floor: 0, set: CABINE,
  storm: { calm: true, seats: false, flow: [0, 0, -14] },
  setup: (c) => {
    const r = cabinSetup(c, false);
    // Chariot de service (métal, liseré rouge) que l'hôtesse pousse dans l'allée
    const cart = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.6, roughness: 0.35 });
    cart.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.75, 0.62), metal));
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.07, 0.63), new THREE.MeshStandardMaterial({ color: '#c0392b' }));
    red.position.y = 0.22; cart.add(red);
    for (const [cx, cz, cc] of [[-0.1, -0.2, '#e8e2d0'], [0.08, 0.1, '#7a3b1e'], [-0.05, 0.22, '#2e6fb0']]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.12, 12), new THREE.MeshStandardMaterial({ color: cc }));
      cup.position.set(cx * 0.9, 0.44, cz * 0.85); cart.add(cup);
    }
    cart.position.set(0, 0.4, HOTESSE_Z - 0.7);
    cart.traverse((o) => { o.castShadow = true; });
    c.scene.add(cart);
    return r;
  },
  cast: [...cabinCast(), { model: 'perso_adulte_fille', color: '#1f3f7a', hair: '#2b1d14', x: 0, z: HOTESSE_Z, yaw: Math.PI,
    expr: 'sourire', script: [{ at: 0, face: [0, -6], look: [0.6, 1.2, -4] }, { at: 1.0, mood: 'montre', expr: 'joie', face: [-1.3, HOTESSE_Z - 1.2], look: [-1.3, 1.1, HOTESSE_Z - 1.2] }, { at: 1.3, talk: true, face: [-1.3, HOTESSE_Z - 1.2] }] }],
  shots: [
    // Allée vue de l'arrière : les rangées de passagers, la guirlande, les cadeaux sur les porte-bagages
    { at: 0, dur: 3, fov: 50, from: [[0.1, 2.0, -6.0], [0.4, 1.0, 4]], to: [[0.1, 2.0, -4.8], [0.4, 1.0, 5]] },
  ],
};
// Juliane et sa mère, de face : les 3 rangées devant elles (côté droit) sont retirées pour laisser la place à la caméra
// (têtes de dessin animé très grosses : il faut du recul). Le hublot est juste à côté du visage de Juliane.
const CABINE_FACE = { props: CABINE.props.filter((p) => !(p.model === 'sieges' && p.x > 0 && p.z > ROW_J + 0.5 && p.z < ROW_J + 3.2)) };
const FACE_SHOT = { fov: 44, from: [[0.45, 1.65, ROW_J + 3.5], [1.62, 1.0, ROW_J + 0.2]], to: [[0.5, 1.6, ROW_J + 3.2], [1.64, 1.0, ROW_J + 0.2]] };
FILMS.hublot = {
  players: 0, duration: 3.5, events: [], floor: 0, set: CABINE_FACE,
  storm: { calm: true, seats: false, flow: [0, 0, -14] },
  setup: (c) => cabinSetup(c, false),
  // Juliane regarde par le hublot, se tourne vers sa mère ; elles se sourient, complices
  cast: cabinCast(
    [{ at: 0, expr: 'sourire', look: [SIDE + 2.2, 1.35, ROW_J + 1.6] }, { at: 1.1, expr: 'joie', look: [SIDE, 1.25, ROW_J + 0.25] }, { at: 2.6, expr: 'sourire', look: [SIDE + 0.1, 0.75, ROW_J + 0.7] }],
    [{ at: 0, expr: 'tendre', look: [SIDE + 0.66, 1.2, ROW_J + 0.2] }, { at: 1.6, expr: 'joie' }, { at: 2.3, expr: 'sourire', look: [SIDE, 0.7, ROW_J + 0.8] }, { at: 3.0, look: [SIDE + 0.66, 1.2, ROW_J + 0.2] }],
    [{ at: 0, expr: 'sourire' }], true),
  shots: [{ at: 0, dur: 3.5, ...FACE_SHOT }],
};

// Plan 3 : l'avion entre dans l'orage. Lumières qui vacillent, éclairs dans les hublots, secousses, les cadeaux tombent
const FLASHES = [0.35, 1.45, 2.1];
FILMS.turbulence = {
  players: 0, duration: 2.8, events: [], floor: 0, set: CABINE_FACE,
  look: { gain: 1.35, vignette: 0.1 },
  storm: { seats: false, flow: [0, 0, -30], rain: false, light: 0.3 },
  setup: (c) => cabinSetup(c, true),
  update: (t, dt, { lamps, amb, gifts, skyMat }) => {
    // Éclair : flash blanc qui scintille dans les hublots et dans la cabine
    const f = Math.max(0, ...FLASHES.map((a) => { const k = t - a; return k < 0 || k > 0.25 ? 0 : (k < 0.06 || (k > 0.12 && k < 0.17) ? 1 : 0.2); }));
    skyMat.color.set('#3a4352').lerp(new THREE.Color('#ffffff'), f);
    amb.intensity = 0.12 + f * 1.4;
    // Lampes qui vacillent (coupures brèves, irrégulières)
    const cut = Math.sin(t * 23) + Math.sin(t * 37 + 1) > 1.2;
    for (const l of lamps) l.intensity = cut ? 0.03 : 0.4;
    // Cadeaux : ils glissent du porte-bagages et tombent en tournoyant, rebondissent un peu au sol
    for (const [i, g] of gifts.entries()) {
      if (t < 0.5 + i * 0.35) continue;
      g.g.visible = true;
      g.v.y -= 9.8 * dt;
      g.g.position.addScaledVector(g.v, dt);
      g.g.position.x -= 0.25 * dt;
      if (g.g.position.y < 0.15) { g.g.position.y = 0.15; g.v.y = Math.abs(g.v.y) * 0.3; g.w *= 0.5; }
      g.g.rotation.x += g.w * dt; g.g.rotation.z += g.w * 0.6 * dt;
    }
  },
  cast: cabinCast(
    [{ at: 0, expr: 'sourire', look: [SIDE, 1.2, ROW_J + 0.3] }, { at: 0.4, expr: 'surprise', look: [SIDE + 2, 1.5, ROW_J + 1.2] }, { at: 0.95, expr: 'peur', look: [SIDE, 3, ROW_J + 1.6] }, { at: 1.55, expr: 'cri', look: [SIDE - 0.4, 1.2, ROW_J + 1.4] }, { at: 2.2, expr: 'peur', look: [SIDE, 1.2, ROW_J + 0.3] }],
    [{ at: 0, expr: 'sourire', look: [SIDE + 0.66, 1.2, ROW_J + 0.3] }, { at: 0.5, expr: 'inquiet', look: [SIDE - 0.5, 3, ROW_J + 1.6] }, { at: 1.1, expr: 'peur', look: [SIDE + 2, 1.4, ROW_J + 1.4] }, { at: 1.65, mood: 'panique', expr: 'cri', look: [SIDE + 0.66, 1.2, ROW_J + 0.5] }], [{ at: 0.5, expr: 'peur' }], true),
  shots: [{ at: 0, dur: 2.8, ...FACE_SHOT, shake: (t) => 0.03 + 0.05 * Math.max(0, Math.sin(t * 3)) }],
};

// Feu : boules lumineuses orange (le bloom les fait briller) qui naissent sur un point et filent vers l'arrière, puis fumée
function createFire(scene, parent, at, { n = 40, size = 0.9, back = 9 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const parts = [...Array(n)].map((_, i) => {
    const smoke = i % 3 === 0;
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false,
      blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
      color: smoke ? new THREE.Color('#2a2a2e') : new THREE.Color(4, 1.6, 0.4), toneMapped: smoke });
    const sp = new THREE.Sprite(m);
    sp.visible = false;
    parent.add(sp);
    return { sp, smoke, phase: i / n };
  });
  return (t, on) => {
    for (const p of parts) {
      p.sp.visible = on > 0;
      if (!on) continue;
      const k = (t * (p.smoke ? 0.7 : 1.6) + p.phase) % 1;     // âge de la particule (0 → 1)
      p.sp.position.set(at[0] + Math.sin(p.phase * 50) * 0.3 * k, at[1] + k * (p.smoke ? 1.2 : 0.4), at[2] - k * back);
      const sz = size * on * (p.smoke ? 0.8 + 2.5 * k : 1.2 - 0.8 * k);
      p.sp.scale.set(sz, sz, 1);
      p.sp.material.opacity = p.smoke ? 0.7 * (1 - k) : 1 - k;
    }
  };
}

// Plan 4 : vu de l'extérieur, l'avion à hélices file dans l'orage ; la foudre frappe l'aile, le moteur prend feu,
// puis l'avion se brise en deux en plein ciel. (Avion à l'origine, nez vers +Z ; nuages et pluie défilent vers l'arrière.)
const STRIKE = 0.7, BREAK = 1.9;
FILMS.foudre = {
  players: 0, duration: 3.4, events: [],
  storm: { seats: false, flow: [0, 0, -45], light: 0.8, clear: [27, -6],
    strikes: [{ at: STRIKE, from: [14, 45, 10], to: [6.8, -0.3, 1.8] }] },
  setup: async ({ scene }) => {
    const plane = await loadModel('avion');
    scene.add(plane);
    const props = [1, 2, 3, 4].map((i) => plane.getObjectByName('helice_' + i));
    const front = plane.getObjectByName('avant'), back = plane.getObjectByName('arriere');
    const fire = createFire(scene, plane, [6.8, -0.4, 2.2]);
    const fire2 = createFire(scene, back, [0, 0.2, -1.5], { n: 30, size: 1.3, back: 4 });
    return { plane, props, front, back, fire, fire2 };
  },
  update: (t, dt, { plane, props, front, back, fire, fire2 }) => {
    for (const [i, p] of props.entries()) p.rotation.z = t * (i === 3 && t > STRIKE ? 8 : 40); // le moteur touché ralentit
    // Vol un peu chahuté par l'orage
    plane.position.y = 0.25 * Math.sin(t * 2.1);
    plane.rotation.z = 0.05 * Math.sin(t * 1.7);
    fire(t, t > STRIKE ? Math.min(1, (t - STRIKE) * 3) : 0);
    // Rupture : la queue se détache et tombe en arrière en tournant, l'avant pique du nez
    const k = Math.max(0, t - BREAK);
    back.position.set(0.4 * k, -2.2 * k * k, -3.5 * k);
    back.rotation.set(-0.9 * k, 0.3 * k, 0.5 * k);
    front.rotation.x = 0.35 * k;
    front.position.y = -1.2 * k * k;
    fire2(t, k > 0 ? Math.min(1, k * 4) : 0);
  },
  shots: [
    // Derrière l'aile, au-dessus : l'aile et ses 2 moteurs au premier plan, le fuselage, l'orage autour
    // De trois quarts avant, un peu en dessous : l'avion en diagonale, l'aile et ses moteurs vers nous, le ciel au-dessus (d'où tombe l'éclair)
    { at: 0, dur: 3.4, fov: 50, from: [[27, -6, 30], [0.5, 1.5, -1]], to: [[25, -5.5, 28], [0.5, 1.2, -1]],
      shake: (t) => (t > STRIKE && t < STRIKE + 0.5 ? 0.25 : 0) + (t > BREAK && t < BREAK + 0.6 ? 0.35 : 0.02) },
  ],
};

// Plan 5 : éjectée avec sa rangée de sièges, elle tournoie comme une hélice ; la caméra recule et révèle le vide,
// la jungle tout en bas et l'épave en feu qui tombe plus loin
FILMS.ejection = {
  players: 0, duration: 3.6, events: [], floor: 0,
  storm: {
    fall: 26,
    spin: (t) => [-0.35 + 0.15 * Math.sin(t * 2.3), t * 4.2, 0.3 * Math.sin(t * 1.9)],
    strikes: [{ at: 2.2, from: [-110, -30, -40], to: [-80, -150, -90] }],
  },
  setup: async ({ scene }) => {
    const plane = await loadModel('avion');
    scene.add(plane);
    plane.scale.setScalar(0.9);
    const front = plane.getObjectByName('avant'), back = plane.getObjectByName('arriere');
    const fire = createFire(scene, front, [6.8, -0.4, 2.2], { size: 1.6 });
    const fire2 = createFire(scene, back, [0, 0.2, -1.5], { n: 30, size: 2, back: 4 });
    return { plane, front, back, fire, fire2 };
  },
  update: (t, dt, { plane, front, back, fire, fire2 }) => {
    // L'épave tombe plus vite qu'elle, loin derrière, les deux morceaux s'écartent en tournant
    plane.position.set(-14 - t * 0.8, -16 - t * 5, -34);
    plane.rotation.set(0.6 + t * 0.15, 0.8, 0.4 + t * 0.2);
    back.position.set(1.5 + t, -3 - t * 1.5, -4 - t);
    back.rotation.set(-0.9 - t * 0.4, 0.3, 0.5);
    front.rotation.x = 0.5;
    fire(t, 1); fire2(t, 1);
  },
  cast: [juliane()],
  shots: [
    // Pull-out : de près (elle tourne, cheveux au vent) à très loin (un point minuscule au-dessus de la jungle)
    { at: 0, dur: 3.6, fov: 50, from: [[2.6, 2.4, 3.2], [0, 0.3, 0]], to: [[9, 12, 13], [-2, -2, -4]] },
  ],
};

// Contrôle du modèle de l'avion : 4 vues fixes, lumière d'orage
FILMS.avion_vue = {
  players: 0, duration: 8, events: [],
  storm: { seats: false, flow: [0, 0, -20], rain: false, light: 0.8, clear: [27, -6] },
  setup: async ({ scene }) => { const p = await loadModel('avion'); scene.add(p); return {}; },
  shots: [
    { at: 0, dur: 2, fov: 50, from: [[27, -6, 30], [0.5, 1.2, -1]], to: [[27, -6, 30], [0.5, 1.2, -1]] },
    { at: 2, dur: 2, fov: 40, from: [[9, 3, 12], [4, -0.3, 2]], to: [[9, 3, 12], [4, -0.3, 2]] },
    { at: 4, dur: 2, fov: 45, from: [[-14, 6, -22], [0, 1, -3]], to: [[-14, 6, -22], [0, 1, -3]] },
    { at: 6, dur: 2, fov: 35, from: [[4, 1.8, 17], [0, 0.2, 9.5]], to: [[4, 1.8, 17], [0, 0.2, 9.5]] },
  ],
};

// Contrôle du décor de la jungle
FILMS.jungle_vue = {
  players: 0, duration: 9, events: [], jungle: { clear: [[6, 0, 4.5]] }, floor: groundY(6, 0),
  cast: [{ model: 'perso_adulte_fille', color: JULIANE, x: 6, z: 0, yaw: -1.2, expr: 'peur', script: [] }],
  shots: [
    { at: 0, dur: 3, fov: 50, from: [[riverX(14), 2.2, 14], [riverX(-10), 1, -10]], to: [[riverX(14), 2.2, 14], [riverX(-10), 1, -10]] },
    { at: 3, dur: 3, fov: 45, from: [[9, 1.6, 4], [6, 1.0, 0]], to: [[9, 1.6, 4], [6, 1.0, 0]] },
    { at: 6, dur: 3, fov: 60, from: [[6.5, 0.8, 1.5], [5, 12, -4]], to: [[6.5, 0.8, 1.5], [5, 12, -4]] },
  ],
};

// ================================================================ La jungle (plans 6 à 13)
// Repères : rivière x = riverX(z), coule vers -Z. Lieu du crash à l'écart de l'eau, cabane des bûcherons en aval.
const CRASH = [-6, 8];
const SEAT_ROT = 0.6;                                         // la rangée tombée regarde vers (sin 0,6 ; cos 0,6)
const HUT_Z = -40, HUT = [riverX(-40) + RIVER_W + 3.4, -40];
const JUNGLE_CLEAR = [[CRASH[0], CRASH[1], 5], [8, 20.5, 3], [HUT[0], HUT_Z, 5]];
const BED = WATER_Y - 0.36;                                   // fond de la rivière là où elle marche (eau aux genoux)
const onSeat = (extra = {}) => ({ model: 'perso_adulte_fille', color: JULIANE, x: 0, z: 0.03, yaw: 0, script: [{ at: 0, sit: true }], ...extra });
const heli = (plane, t, speed = 40) => { for (let i = 1; i <= 4; i++) plane.getObjectByName('helice_' + i).rotation.z = t * speed; };

// Feuilles arrachées : petites feuilles vertes qui volent puis tombent en tournoyant
function leafBurst(scene, center, n = 70) {
  const geo = new THREE.PlaneGeometry(0.35, 0.18);
  const mats = ['#2d7030', '#4a9a3c', '#6ab84a', '#1f5a24'].map((c) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }));
  const leaves = [...Array(n)].map((_, i) => {
    const m = new THREE.Mesh(geo, mats[i % 4]);
    m.visible = false;
    scene.add(m);
    const a = Math.random() * 6.28, sp = 2 + Math.random() * 5;
    return { m, v: new THREE.Vector3(Math.cos(a) * sp, Math.random() * 3, Math.sin(a) * sp), w: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) };
  });
  let t0 = null;
  return (t, dt, go) => {
    if (go && t0 === null) { t0 = t; for (const l of leaves) { l.m.position.set(...center); l.m.visible = true; } }
    if (t0 === null) return;
    for (const l of leaves) {
      l.v.multiplyScalar(1 - dt * 1.8); l.v.y -= 2.5 * dt;          // freinées par l'air, elles flottent en tombant
      l.m.position.addScaledVector(l.v, dt);
      l.m.rotation.x += l.w.x * dt; l.m.rotation.y += l.w.y * dt; l.m.rotation.z += l.w.z * dt;
    }
  };
}

// Plan 6 : vue d'en bas, la rangée de sièges traverse la canopée (les feuilles freinent sa chute) et s'écrase. Noir.
FILMS.canopee = {
  players: 0, duration: 2.6, events: [], floor: 0,
  jungle: { clear: JUNGLE_CLEAR, props: [
    { model: 'arbre_jungle', x: CRASH[0] - 2.5, z: CRASH[1] - 2, scale: 1.4 },
    { model: 'sieges', name: 'sieges_chute', x: CRASH[0], z: CRASH[1], y: 30 },
  ] },
  setup: ({ scene }) => ({ seats: scene.getObjectByName('sieges_chute'), burst: leafBurst(scene, [CRASH[0] - 1.5, 13, CRASH[1] - 1]),
    burst2: leafBurst(scene, [CRASH[0], 1.2, CRASH[1]], 40) }),
  update: (t, dt, { seats, burst, burst2 }) => {
    // Chute rapide, puis freinée en traversant les feuillages (y 15 → 10), puis dernière chute jusqu'au sol
    const y = t < 0.8 ? 30 - 21 * (t / 0.8) ** 1.3 : t < 1.7 ? 9 - 5 * ((t - 0.8) / 0.9) : Math.max(0.05, 4 - 9 * (t - 1.7) ** 1.2 * 2);
    seats.position.set(CRASH[0] + 0.4 * Math.sin(t * 3), y, CRASH[1]);
    seats.rotation.set(0.5 * Math.sin(t * 5), t * 5 * (t < 1.9 ? 1 : 0) + SEAT_ROT, 0.3 * Math.cos(t * 4), 'YXZ');
    burst(t, dt, t > 0.75);
    burst2(t, dt, y < 0.1);
  },
  cast: [onSeat({ parent: 'sieges_chute', expr: 'cri', mood: 'panique' })],
  shots: [
    // Du sol, on regarde la canopée : elle arrive du ciel, traverse les feuilles, fonce vers nous
    // 1. À hauteur des cimes, sur le côté : la rangée tombe du ciel et s'enfonce dans les feuillages (gerbe de feuilles)
    { at: 0, dur: 1.05, fov: 55, from: [[CRASH[0] + 11, 18, CRASH[1] + 9], [CRASH[0], 25, CRASH[1]]], to: [[CRASH[0] + 10.5, 17, CRASH[1] + 8.5], [CRASH[0], 11, CRASH[1]]] },
    // 2. Du sol : elle traverse les branches et fonce vers nous
    { at: 1.05, dur: 1.55, fov: 62, from: [[CRASH[0] + 1.5, 1.0, CRASH[1] + 3.5], [CRASH[0] - 0.6, 10, CRASH[1] - 0.8]],
      to: [[CRASH[0] + 1.6, 0.9, CRASH[1] + 3.6], [CRASH[0] - 0.3, 6, CRASH[1] - 0.5]],
      shake: (t) => (t > 2.05 && t < 2.4 ? 0.3 : 0) },
  ],
};

// Plan 7 : elle se réveille, toujours attachée à son siège, seule sous les arbres géants. Gros plan puis grue qui s'élève.
const SEAT_FWD = [Math.sin(SEAT_ROT), Math.cos(SEAT_ROT)];
const atSeat = (d, y, side = 0) => [CRASH[0] + SEAT_FWD[0] * d + SEAT_FWD[1] * side, y, CRASH[1] + SEAT_FWD[1] * d - SEAT_FWD[0] * side];
const CRASH_PROPS = [
  { model: 'arbre_jungle', x: CRASH[0] - 2.5, z: CRASH[1] - 2, scale: 1.4 },
  { model: 'sieges', name: 'sieges_sol', x: CRASH[0], z: CRASH[1], y: groundY(...CRASH) + 0.02, rot: [0.08, SEAT_ROT, -0.12] },
];
FILMS.reveil = {
  players: 0, duration: 6, events: [], floor: 0,
  jungle: { clear: JUNGLE_CLEAR, props: CRASH_PROPS },
  cast: [onSeat({ parent: 'sieges_sol', eyes: 'fermes', expr: 'epuise', script: [{ at: 0, sit: true }, { at: 1.1, eyes: 'ouverts' },
    // Elle ouvre les yeux, encore sonnée ; regarde d'un côté, de l'autre ; puis comprend qu'elle est seule
    { at: 1.75, look: [CRASH[0] + 5, 1.6, CRASH[1] + 1.5], expr: 'inquiet' }, { at: 2.35, look: [CRASH[0] - 1, 2.2, CRASH[1] + 6], expr: 'surprise' }, { at: 2.95, look: [CRASH[0] + 2, 5, CRASH[1] + 4], expr: 'peur' }, { at: 4.4, look: [CRASH[0] + 5, 1, CRASH[1] + 2] }] })],
  shots: [
    // 1. Gros plan : yeux fermés... ils s'ouvrent
    { at: 0, dur: 2.6, fov: 38, from: [atSeat(1.9, 1.35, 0.25), atSeat(0, 1.05)], to: [atSeat(1.6, 1.3, 0.2), atSeat(0, 1.05)] },
    // 2. La caméra s'élève et recule : minuscule, seule, au pied des arbres géants
    { at: 2.6, dur: 3.4, fov: 50, from: [atSeat(3.5, 2.2, 1.2), atSeat(0, 0.8)], to: [atSeat(9, 13, 4), atSeat(0, 0)] },
  ],
};

// Plan 8 : un avion de recherche passe très haut, au-dessus des arbres ; elle agite le bras... il ne la voit pas
FILMS.secours = {
  players: 0, duration: 4.2, events: [], floor: groundY(CRASH[0] + 2, CRASH[1] + 1.5),
  jungle: { clear: JUNGLE_CLEAR, props: CRASH_PROPS },
  setup: async ({ scene }) => { const p = await loadModel('avion'); p.scale.setScalar(0.6); scene.add(p);
    // Blanc un peu cassé : en plein soleil, il débordait en halo
    p.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.62); } });
    return { plane: p }; },
  update: (t, dt, { plane }) => {
    // Il survole la forêt en ligne droite, juste au-dessus des cimes, et passe à la verticale de l'endroit où elle est
    plane.position.set(CRASH[0] - 30 + t * 18, 27, CRASH[1] - 26);
    plane.rotation.set(0, Math.PI / 2, 0.05 * Math.sin(t * 2));
    heli(plane, t);
  },
  cast: [{ model: 'perso_adulte_fille', color: JULIANE, x: CRASH[0] + 2, z: CRASH[1] + 1.5, yaw: 0.3, expr: 'peur',
    script: [{ at: 0, face: [CRASH[0] + 3, CRASH[1] + 5], look: [CRASH[0] - 2, 9, CRASH[1] + 7] }, { at: 1.7, mood: 'main', expr: 'espoir', talk: true, face: [CRASH[0] + 3, CRASH[1] + 5], look: [CRASH[0] + 3, 7, CRASH[1] + 8] }, { at: 3.1, expr: 'triste', talk: false, look: [CRASH[0] + 9, 7, CRASH[1] + 7], face: [CRASH[0] + 3, CRASH[1] + 5] }] }],
  shots: [
    // 1. Au-dessus de la canopée : l'avion de recherche file au ras des cimes, la forêt à perte de vue
    { at: 0, dur: 2, fov: 50, from: [[CRASH[0] - 18, 31, CRASH[1] + 8], [CRASH[0] - 30, 26.5, CRASH[1] - 26]], to: [[CRASH[0] - 8, 31, CRASH[1] + 8], [CRASH[0] + 6, 26.5, CRASH[1] - 26]] },
    // 2. En bas, sous les arbres : elle lève le bras vers le bruit du moteur (contre-plongée de face)
    { at: 2, dur: 2.2, fov: 46, from: [[CRASH[0] + 2.6, 0.55, CRASH[1] + 3.6], [CRASH[0] + 1.8, 2.2, CRASH[1] + 0.5]], to: [[CRASH[0] + 2.6, 0.5, CRASH[1] + 3.3], [CRASH[0] + 1.8, 2.4, CRASH[1] + 0.5]] },
  ],
};

// Plan 9 : SOUVENIR (lumière dorée) — quelques années plus tôt, son père lui montre la rivière : « suis l'eau »
const PERE = [7.4, 20.2], PETITE = [8.3, 21.0];
FILMS.souvenir = {
  players: 0, duration: 8, events: [], floor: groundY,
  jungle: { clear: JUNGLE_CLEAR, mood: 'souvenir' },
  cast: [
    { model: 'perso_adulte', color: '#8d6e3f', hair: '#4e3522', x: PERE[0], z: PERE[1], yaw: -1.6, expr: 'sourire',
      // Il montre la rivière, puis se tourne vers elle pour lui donner son conseil
      script: [{ at: 0, face: [3, 20], look: [2, 0.4, 20] }, { at: 1.8, mood: 'montre', face: [3, 19] }, { at: 3.1, talk: true, face: [3.6, 21.5], look: [PETITE[0], 0.95, PETITE[1]] }, { at: 5.2, mood: 'calme', expr: 'tendre', face: [4.2, 22.6] }, { at: 7.0, talk: false, expr: 'sourire', face: [4.2, 22.6] }] },
    { model: 'perso_fille', color: '#ffd23f', x: PETITE[0], z: PETITE[1], yaw: -1.6, expr: 'sourire',
      script: [{ at: 0, face: [5.5, 21.5], look: [PERE[0], 1.45, PERE[1]] }, { at: 2.4, expr: 'surprise', face: [3, 21], look: [2, 0.3, 19.5] }, { at: 3.6, expr: 'espoir', face: [4.5, 22], look: [PERE[0], 1.45, PERE[1]] }, { at: 6.0, expr: 'joie', face: [4.5, 22] }, { at: 6.7, nod: true, face: [4.5, 22] }] },
  ],
  shots: [
    // Depuis la rivière, au ras de l'eau (reflets) : le père et sa fille sur la berge, travelling avant lent
    { at: 0, dur: 4, fov: 42, from: [[3.6, 0.55, 24.5], [7.8, 1.0, 20.5]], to: [[4.0, 0.6, 23.6], [7.8, 1.0, 20.5]] },
    // Plus près : la petite écoute son père
    { at: 4, dur: 4, fov: 40, from: [[4.4, 1.2, 23.4], [7.85, 1.0, 20.6]], to: [[4.7, 1.15, 23.0], [7.85, 1.0, 20.6]] },
  ],
};

// Plan 10 : elle descend la rivière, de l'eau jusqu'aux genoux ; puis vue du ciel, minuscule dans l'immensité
const wade = (z0, z1, t0, speed) => {
  const s = [];
  let t = t0;
  for (let z = z0; z >= z1; z -= 1) { s.push({ at: t, to: [riverX(z - 1) + 0.6, z - 1], speed }); t += 1 / speed; }
  return s;
};
FILMS.riviere = {
  players: 0, duration: 5.4, events: [], floor: BED,
  jungle: { clear: JUNGLE_CLEAR },
  cast: [{ model: 'perso_adulte_fille', color: JULIANE, x: riverX(-4) + 0.6, z: -4, yaw: Math.PI, expr: 'epuise', script: [...wade(-4, -16, 0, 1.1), { at: 0.7, expr: 'determine' }, { at: 1.6, look: [riverX(-9) + 5, 1.5, -11] }, { at: 2.2, look: null }].sort((a, b) => a.at - b.at) }],
  shots: [
    // 1. Travelling latéral depuis la berge : elle avance dans l'eau, la forêt derrière
    { at: 0, dur: 2.7, fov: 44, from: [[riverX(-8) - 0.2, 1.0, -8], [riverX(-4) + 0.6, 0.7, -4]], to: [[riverX(-9.6) - 0.2, 1.0, -9.6], [riverX(-6.8) + 0.6, 0.7, -6.8]] },
    // 2. Vue du ciel, dans l'axe de la rivière : elle n'est qu'un point dans l'immensité
    { at: 2.7, dur: 2.7, fov: 50, from: [[riverX(-2), 9, -2], [riverX(-9), 0, -9]], to: [[riverX(1), 15, 1.5], [riverX(-10), 0, -11]] },
  ],
};

// Plans 11 et 12 : la cabane des bûcherons dans la brume ; le lendemain, ils la trouvent
const HUT_PROPS = [
  { model: 'cabane', x: HUT[0], z: HUT[1], rot: [0, -Math.PI / 2, 0] },
  { model: 'pirogue', x: riverX(-37.5) + 1.2, z: -37.5, y: WATER_Y - 0.12, rot: [0, 0.15, 0] },
];
FILMS.cabane = {
  players: 0, duration: 3.2, events: [], floor: BED,
  jungle: { clear: JUNGLE_CLEAR, props: HUT_PROPS },
  cast: [{ model: 'perso_adulte_fille', color: JULIANE, x: riverX(-31) + 0.5, z: -31, yaw: Math.PI, expr: 'peur',
    script: [...wade(-31, -34, 0, 0.9), { at: 0.9, look: [HUT[0], 1.4, HUT_Z] }, { at: 2.0, expr: 'espoir', face: HUT }] }],
  shots: [
    // Par-dessus son épaule : au détour de la rivière, la cabane apparaît dans la brume
    { at: 0, dur: 3.2, fov: 40, from: [[riverX(-26.5) - 0.9, 1.8, -26.3], [HUT[0] - 1.6, 1.3, HUT_Z]], to: [[riverX(-28.5) - 0.7, 1.7, -28.4], [HUT[0] - 1.6, 1.2, HUT_Z]] },
  ],
};
// Tenue de bûcheron : chapeau de paille à large bord, hache à la main, bottes en caoutchouc.
// Les accessoires sont accrochés à la tête et aux membres du modèle (ils suivent la marche), placés d'après leurs dimensions.
function dressLumberjack(root, { hat = '#d8b36a', band = '#5a3a1e', boots = '#3b2a1e', hair = '#2b1d14', axe: withAxe = true, hand: side = 'bras_d' } = {}) {
  root.updateMatrixWorld(true);
  const pts = (o) => { const p = o.geometry.attributes.position, v = new THREE.Vector3(), out = [];
    for (let i = 0; i < p.count; i++) out.push(v.fromBufferAttribute(p, i).clone().applyMatrix4(o.matrixWorld)); return out; };
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
  const put = (limb, mesh, worldPos) => { mesh.position.copy(limb.worldToLocal(worldPos.clone())); limb.add(mesh); mesh.traverse((m) => { m.castShadow = true; }); };
  // Chapeau : sur le haut de la tête
  const head = root.getObjectByName('tete') ?? root.getObjectByName('fixe');
  const hp = pts(head), top = Math.max(...hp.map((p) => p.y)), bottom = Math.min(...hp.map((p) => p.y));
  const cap = new THREE.Box3().setFromPoints(hp.filter((p) => p.y > top - (top - bottom) * 0.25));
  const c = cap.getCenter(new THREE.Vector3()), r = Math.max(cap.max.x - cap.min.x, cap.max.z - cap.min.z) / 2;
  const h = new THREE.Group();
  const straw = M(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.55, r * 1.6, r * 0.07, 48), straw);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 1.02, r * 0.62, 40), straw);
  crown.position.y = r * 0.28;
  const rib = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.03, r * 0.14, 40), M(band));
  rib.position.y = r * 0.1;
  h.add(brim, crown, rib);
  h.rotation.x = -0.12;
  put(head, h, new THREE.Vector3(c.x, top - r * 0.5, c.z));
  // Pas de bandeau ni d'étoile de mer : le bandeau (haut de la partie « teinte ») et l'étoile dorée sont rentrés dans la tête
  const hideInside = (mesh, test) => {
    mesh.geometry = mesh.geometry.clone();
    const p = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, v = new THREE.Vector3();
    const inv = mesh.matrixWorld.clone().invert(), centre = new THREE.Vector3(c.x, top - r * 1.1, c.z);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      if (!test(v, col, i)) continue;
      v.copy(centre).applyMatrix4(inv);                                  // replié en un point caché dans la tête
      p.setXYZ(i, v.x, v.y, v.z);
    }
    p.needsUpdate = true;
  };
  const teinte = root.getObjectByName('tete_teinte') ?? root.getObjectByName('teinte');
  // Seuil = le plus grand vide en hauteur entre le haut du t-shirt (col) et le bas du bandeau
  const ty = pts(teinte).map((q) => q.y).sort((x, y) => x - y);
  let cut = 0, gap = 0;
  for (let i = 1; i < ty.length; i++) if (ty[i] - ty[i - 1] > gap) { gap = ty[i] - ty[i - 1]; cut = (ty[i] + ty[i - 1]) / 2; }
  // Cheveux à la place du bandeau : sans eux, on voyait le jour entre la tête et le chapeau
  const bb0 = new THREE.Box3().setFromPoints(pts(teinte).filter((q) => q.y > cut)), bs = bb0.getSize(new THREE.Vector3());
  const under = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 1, 40), M(hair));
  under.scale.set(Math.min(bs.x, r * 2) * 1.04, bs.y * 1.25, Math.min(bs.z, r * 2) * 1.09);
  put(head, under, bb0.getCenter(new THREE.Vector3()));
  if (teinte.name === 'tete_teinte') { cut = -1; const b = new THREE.Box3().setFromPoints(pts(teinte).filter((q) => Math.abs(q.x) < r * 1.1)); b.getSize(bs); b.getCenter(bb0.min); bb0.max.copy(bb0.min); teinte.visible = false; }
  hideInside(teinte, (v) => v.y > cut);
  hideInside(head, (v, col, i) => col && col.getX(i) > 0.45 && col.getY(i) > 0.2 && col.getY(i) < col.getX(i) * 0.8 && col.getZ(i) < 0.12 && v.y > cut);
  // Hache à la main : manche en bois, fer gris, tenue vers le sol
  const arm = root.getObjectByName(side);
  const ap = pts(arm), low = Math.min(...ap.map((p) => p.y));
  const hand = new THREE.Box3().setFromPoints(ap.filter((p) => p.y < low + r * 0.25)).getCenter(new THREE.Vector3());
  const axe = new THREE.Group();
  const L = r * 2.9, out = Math.sign(hand.x) || 1;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.025, L * 0.03, L, 10), M('#8a5a32'));
  handle.position.y = -L * 0.15;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(L * 0.3, L * 0.22, L * 0.035), M('#9aa3ad', { metalness: 0.7, roughness: 0.35 }));
  blade.position.set(out * L * 0.12, -L * 0.55, 0);                       // fer sur le côté, face à la caméra : bien visible
  axe.add(handle, blade);
  // Orientation fixée dans le repère du monde (le membre a sa propre rotation au repos) : manche presque vertical
  axe.quaternion.copy(arm.getWorldQuaternion(new THREE.Quaternion()).invert())
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0, out * 0.15)));
  if (withAxe) put(arm, axe, hand);
  // Bottes : le bas des jambes
  for (const n of ['jambe_g', 'jambe_d']) {
    const leg = root.getObjectByName(n);
    const lp = pts(leg), y0 = Math.min(...lp.map((p) => p.y)), y1 = Math.max(...lp.map((p) => p.y));
    const bb = new THREE.Box3().setFromPoints(lp.filter((p) => p.y < y0 + (y1 - y0) * 0.45));
    const bc = bb.getCenter(new THREE.Vector3()), br = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2;
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(br * 1.02, br * 1.06, (y1 - y0) * 0.4, 20), M(boots, { roughness: 0.5 }));
    put(leg, boot, bc);
  }
}
const MEET = [riverX(-38) + RIVER_W + 0.9, -36.8];
FILMS.sauvee = {
  players: 0, duration: 5.4, events: [], floor: groundY,
  jungle: { clear: JUNGLE_CLEAR, props: HUT_PROPS },
  cast: [
    { model: 'perso_adulte_fille', color: JULIANE, x: MEET[0], z: MEET[1], yaw: 1.2, script: [{ at: 0, sit: 'sol', expr: 'epuise', face: [HUT[0], HUT_Z] }, { at: 1.0, expr: 'surprise', look: [HUT[0] - 2.6, 1.4, HUT_Z + 0.5] }, { at: 2.7, expr: 'espoir', look: [MEET[0] + 1.0, 1.5, MEET[1] - 1.0] }, { at: 3.6, expr: 'soulage' }] },
    { model: 'perso_adulte', color: '#b03a2e', hair: '#5c3e2a', dress: (r) => dressLumberjack(r, { axe: false, hair: '#5c3e2a' }), x: HUT[0] - 0.6, z: HUT_Z - 2.9,   // sort de derrière la cabane (jamais sous le plancher)
      script: [{ at: 0.3, to: [HUT[0] - 2.7, HUT_Z - 1.6], speed: 1.8 }, { at: 1.5, to: [HUT[0] - 2.6, HUT_Z + 1.0], speed: 1.8 }, { at: 2.5, to: [MEET[0] + 1.0, MEET[1] - 1.0], speed: 1.4 }, { at: 2.6, expr: 'tendre', look: [MEET[0], 0.8, MEET[1]] }, { at: 3.4, mood: 'montre', face: MEET, talk: true }] },
    { model: 'perso_adulte', color: '#3d6b3a', hair: '#2b1d14', dress: (r) => dressLumberjack(r, { hat: '#c9a25a', band: '#8a2a1e' }), x: HUT[0] - 0.4, z: HUT_Z + 2.7,
      script: [{ at: 0.6, to: [MEET[0] + 1.6, MEET[1] + 0.3], speed: 1.4 }, { at: 0.7, expr: 'surprise', look: [MEET[0], 0.8, MEET[1]] }, { at: 2.4, expr: 'tendre' }, { at: 3.6, face: MEET }] },
  ],
  shots: [
    // Plan large de côté : la cabane, les deux bûcherons qui accourent vers elle
    { at: 0, dur: 2.7, fov: 46, from: [[MEET[0] - 3.5, 1.6, MEET[1] + 6], [HUT[0] - 1.5, 1.2, HUT_Z + 1]], to: [[MEET[0] - 3.2, 1.6, MEET[1] + 5.4], [HUT[0] - 1.5, 1.2, HUT_Z + 1]] },
    // Plus près : ils la trouvent, elle sourit enfin
    { at: 2.7, dur: 2.7, fov: 56, from: [[MEET[0] + 0.2, 1.35, MEET[1] - 3.4], [MEET[0] + 0.6, 0.8, MEET[1] - 0.2]], to: [[MEET[0] + 0.3, 1.3, MEET[1] - 2.9], [MEET[0] + 0.6, 0.8, MEET[1] - 0.2]] },
  ],
};

// Plan 13 : aujourd'hui, Juliane (cheveux gris, chemise de biologiste) protège cette même jungle. Grue finale vers le ciel.
const TODAY = [9, 18];
const STATION = [TODAY[0] + 4.2, TODAY[1] - 3.8];
// Station de recherche d'aujourd'hui : bâtiment blanc sur pilotis, toit en tôle verte, panneaux solaires, antenne, panneau.
function buildStation(scene) {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const box = (w, h, d, m, x, y, z, ry = 0, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, 0); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  const white = M('#eef1f0'), green = M('#3f7d4e', { metalness: 0.4, roughness: 0.4 }), wood = M('#6b4a2e'), glass = M('#9fd3ff', { metalness: 0.3, roughness: 0.1 });
  for (const x of [-1.8, 1.8]) for (const z of [-1.2, 1.2]) box(0.15, 0.8, 0.15, wood, x, 0.4, z);
  box(4.2, 0.12, 3, wood, 0, 0.8, 0);                                    // plancher
  box(4, 1.9, 2.8, white, 0, 1.8, 0);                                    // murs blancs
  for (const x of [-1.1, 0.9]) box(0.9, 0.7, 0.05, glass, x, 1.95, 1.42); // grandes fenêtres vitrées
  box(0.7, 1.4, 0.05, M('#2e5d7a'), 0, 1.55, 1.42);                      // porte
  for (const sd of [-1, 1]) box(4.6, 0.08, 1.9, green, 0, 3.05, sd * 0.8, 0, sd * 0.42);   // toit en tôle
  for (let k = 0; k < 3; k++) box(0.9, 0.04, 1.3, M('#1d3f7a', { metalness: 0.6, roughness: 0.25 }), -1.3 + k * 1.05, 3.12, 0.85, 0, 0.42);  // panneaux solaires
  box(0.05, 1.6, 0.05, M('#9aa3ad', { metalness: 0.7 }), 1.7, 3.9, -0.5);  // antenne
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 10, 0, Math.PI * 2, 0, 1.1), M('#dfe3e6', { side: THREE.DoubleSide }));
  dish.position.set(1.7, 4.6, -0.5); dish.rotation.x = -1.1; g.add(dish);
  // Panneau « STATION DE RECHERCHE » devant
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
  const cx = cv.getContext('2d'); cx.fillStyle = '#2f6b3f'; cx.fillRect(0, 0, 512, 192);
  cx.strokeStyle = '#f3efe2'; cx.lineWidth = 10; cx.strokeRect(10, 10, 492, 172);
  cx.fillStyle = '#f3efe2'; cx.font = 'bold 58px sans-serif'; cx.textAlign = 'center';
  cx.fillText('STATION DE', 256, 86); cx.fillText('RECHERCHE', 256, 150);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.52), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv) }));
  for (const x of [-0.6, 0.6]) box(0.07, 1.4, 0.07, wood, -2.6 + x, 0.7, 2.6);
  sign.position.set(-2.6, 1.25, 2.64); g.add(sign);
  g.position.set(STATION[0], groundY(...STATION), STATION[1]);
  g.rotation.y = -0.75;                                                   // face à la caméra du plan
  scene.add(g);
  return g;
}
FILMS.fin = {
  players: 0, duration: 8, events: [], floor: groundY,
  jungle: { clear: [...JUNGLE_CLEAR, [TODAY[0] - 2, TODAY[1] + 3, 6.5], [STATION[0], STATION[1], 5.5]] },
  setup: ({ scene }) => { buildStation(scene); return {}; },
  cast: [{ model: 'perso_adulte_fille_lunettes', color: '#4f7a3a', hair: '#c4c4c0', x: TODAY[0], z: TODAY[1], yaw: -0.9,
    expr: 'tendre', script: [{ at: 0, face: [TODAY[0] - 3, TODAY[1] + 2.5], look: [TODAY[0] - 5, 2.4, TODAY[1] - 1] }, { at: 1.1, expr: 'sourire', look: 'cam', face: [TODAY[0] - 3, TODAY[1] + 2.5] }, { at: 2.3, expr: 'joie' }, { at: 4.2, look: [TODAY[0] - 4, 1, TODAY[1] + 6] }] }],
  shots: [
    // Elle, souriante, devant sa station de recherche ; la caméra monte au-dessus des arbres jusqu'à voir la forêt immense
    { at: 0, dur: 3, fov: 44, from: [[TODAY[0] - 3.2, 1.35, TODAY[1] + 2.8], [TODAY[0] + 0.6, 1.3, TODAY[1] - 0.4]], to: [[TODAY[0] - 2.9, 1.4, TODAY[1] + 2.5], [TODAY[0] + 0.6, 1.3, TODAY[1] - 0.4]] },
    { at: 3, dur: 5, fov: 50, from: [[TODAY[0] - 3.5, 2.5, TODAY[1] + 3.2], [TODAY[0] + 1.5, 1.2, TODAY[1] - 1.5]], to: [[TODAY[0] - 5, 24, TODAY[1] + 9], [TODAY[0] + 1.5, 0, TODAY[1] - 4]] },
  ],
};

// Planche de contrôle des visages : ?cine=visages (toutes les expressions de face.js, en gros plan)
const PLANCHE = ['normal', 'joie', 'sourire', 'tendre', 'peur', 'cri', 'surprise', 'inquiet', 'triste', 'epuise', 'determine', 'espoir', 'soulage', 'dort'];
FILMS.visages = {
  players: 0, duration: 9, events: [], floor: 0,
  storm: { calm: true, seats: false, flow: [0, 0, -14] },
  cast: [...PLANCHE.map((e, i) => ({ model: 'perso_adulte_fille', color: JULIANE, x: (i % 3 - 1) * 1.12, z: Math.floor(i / 3) * 0.75, yaw: 0, expr: e, eyes: e === 'dort' ? 'fermes' : undefined, lift: Math.floor(i / 3) * -0.98 })),
    { model: 'perso_adulte', color: '#8d6e3f', hair: '#4e3522', x: 1.12, z: 3, yaw: 0, expr: 'sourire', lift: -3.92 }],
  shots: [{ at: 0, dur: 9, fov: 24, from: [[0, -0.7, 16], [0, -0.7, 0]], to: [[0, -0.7, 16], [0, -0.7, 0]] }],
};
