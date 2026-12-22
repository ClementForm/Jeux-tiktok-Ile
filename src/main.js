// Point d'entrée du front : monte la scène de l'île et la boucle de rendu.
import * as THREE from 'three';
import { connect } from './net.js';
import { CONFIG } from './config.js';
import { createScene } from './world/scene.js';
import { createIsland } from './world/island.js';
import { createSea } from './world/sea.js';
import { createDecor } from './world/decor.js';
import { createVolcano } from './world/volcano.js';
import { createPlayers } from './players/players.js';
import { createSimPanel, SIM_KEYS } from './ui/simPanel.js';
import { createBanner } from './ui/banner.js';
import { createDisasters } from './disasters/disasters.js';
import { createLeaderboards } from './ui/leaderboards.js';
import { createGuide } from './ui/guide.js';
import { createToasts } from './ui/toasts.js';
import { createPowers } from './powers/powers.js';
import { createSurvival } from './game/survival.js';
import { createAmbiance } from './audio/ambiance.js';
import { createMusic } from './audio/music.js';
import { createCinema } from './cinema/cinema.js';

const container = document.getElementById('game');
const { renderer, composer, scene, camera } = createScene(container);

const sea = createSea();
scene.add(createIsland(), sea);
const decor = await createDecor();
scene.add(decor);
const volcano = await createVolcano();
scene.add(volcano);
const players = await createPlayers();
scene.add(players.group);
const banner = createBanner(container);
const disasters = createDisasters({ scene, players, banner });
const boards = createLeaderboards(container);
// Mode cinéma (?cine=tsunami) : tournage de vidéos TikTok, sans son ni serveur
const params = new URLSearchParams(location.search);
const cineName = params.get('cine');
if (!cineName) createMusic(createAmbiance(container)); // vagues, vent, oiseaux, volcan + musique tropicale (touche M : couper le son)
createGuide(container); // en bas : comment rejoindre, liker, cadeaux
const toasts = createToasts(container); // petites annonces (pouvoirs, requin)
const powers = createPowers({ scene, players, toasts, banner }); // bouclier, noix de coco, requin, kraken
// (net est créé plus bas : la fonction n'est appelée qu'une fois le jeu lancé)
const survival = createSurvival({ players, boards, banner, send: (msg) => net.send(msg) });

const cinema = cineName
  ? createCinema({ name: cineName, record: params.has('rec'), renderer, composer, scene, camera, players, disasters, sea, volcano })
  : null;

let simPanel = null; // panneau touches + FPS, seulement en mode simulation

// Boucle de rendu
const clock = new THREE.Clock();
let last = 0;
// Enregistrement d'un film : temps fixe de 1/60 s par image, même si le PC rame
// (en temps réel, une image lente faisait sauter le film et figeait la vidéo)
const fixedStep = cineName && params.has('rec');
let frame = 0;
// Ralenti pour l'enregistrement (?lent=0.4 : tout le film tourne à 40 % de sa vitesse)
const slowMo = Number(params.get('lent') ?? 1);
renderer.setAnimationLoop(() => {
  const t = fixedStep ? frame++ * slowMo / 60 : clock.getElapsedTime();
  const dt = Math.min(0.1, t - last);
  last = t;
  // Pas assez de joueurs en vie : chrono de survie et catastrophes en pause (CONFIG.minPlayers)
  const alive = players.alive().length;
  players.setRunning(alive >= CONFIG.minPlayers);
  disasters.setPlayers(alive);
  disasters.update(t, dt);
  powers.update(t, dt); // avant les persos : le requin et le kraken placent la proie qu'ils tiennent
  survival.update(t);
  banner.update();
  sea.userData.update(t);
  decor.userData.update(t);
  volcano.userData.update(t);
  players.update(t);
  cinema?.update(t); // place la caméra du plan en cours
  if (!cinema?.skipRender()) composer.render();
  // Pseudos par-dessus l'image finale (pas en mode cinéma)
  if (!cinema) {
    renderer.autoClear = false;
    renderer.render(players.labels, camera);
    renderer.autoClear = true;
  }
  cinema?.captured(); // l'image rendue part dans la vidéo (une image = 1/60 s de film)
  simPanel?.tick(players.list.length);
});

// --- Réseau : événements du live (ou du simulateur) ---
// En mode cinéma, pas de connexion : rien ne part dans le classement
const net = cinema ? { send() {} } : connect((msg) => {
  switch (msg.type) {
    case 'hello':
      if (msg.mode === 'sim' && !simPanel) simPanel = createSimPanel(container);
      break;
    case 'comment':
      players.spawn(msg.user); // un spectateur qui écrit apparaît (ou revient) sur l'île
      break;
    case 'leaderboard':
      survival.setRecords(msg.entries); // meilleurs temps de tous les lives
      break;
    case 'force-disaster':
      disasters.force(); // touche D du simulateur
      break;
    case 'like':
      players.like(msg.user, msg.count); // ses likes le font courir plus vite
      simPanel?.like(msg.user);
      break;
    case 'gift':
      // Une série de cadeaux (10 Roses...) déclenche le pouvoir plusieurs fois, 5 au maximum
      for (let i = 0; i < Math.min(5, msg.count || 1); i++) powers.gift(msg.user, giftSize(msg));
      break;
  }
});

// Taille d'un cadeau : donnée par le simulateur, ou d'après son prix en diamants (vrai live)
function giftSize(msg) {
  if (msg.size) return msg.size;
  const { small, medium, big } = CONFIG.gifts;
  const d = msg.diamonds ?? 1;
  return d <= small.maxDiamonds ? 'small' : d <= medium.maxDiamonds ? 'medium' : d <= big.maxDiamonds ? 'big' : 'huge';
}

// Touches du simulateur (le serveur les ignore en live)
// Touche L : likes envoyés toujours au même perso présent sur l'île (un autre s'il a été éliminé)
let simLiker = null;
window.addEventListener('keydown', (e) => {
  const action = SIM_KEYS[e.key.toLowerCase()];
  if (!action) return;
  const msg = { type: 'sim', action };
  if (action === 'like') {
    if (!players.alive().some((p) => p.name === simLiker)) {
      const alive = players.alive();
      simLiker = alive.length ? alive[Math.floor(Math.random() * alive.length)].name : null;
    }
    if (!simLiker) return;
    msg.user = simLiker;
  }
  // Cadeaux : offerts par un perso présent sur l'île, au hasard (pour voir l'effet)
  if (action.startsWith('gift')) {
    const alive = players.alive();
    if (alive.length) msg.user = alive[Math.floor(Math.random() * alive.length)].name;
  }
  net.send(msg);
});
