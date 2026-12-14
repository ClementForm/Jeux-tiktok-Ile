// Point d'entrée du front : monte la scène de l'île et la boucle de rendu.
import * as THREE from 'three';
import { connect } from './net.js';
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
import { createSurvival } from './game/survival.js';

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
// (net est créé plus bas : la fonction n'est appelée qu'une fois le jeu lancé)
const survival = createSurvival({ players, boards, banner, send: (msg) => net.send(msg) });

let simPanel = null; // panneau touches + FPS, seulement en mode simulation

// Boucle de rendu
const clock = new THREE.Clock();
let last = 0;
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  const dt = Math.min(0.1, t - last);
  last = t;
  disasters.update(t, dt);
  survival.update(t);
  banner.update();
  sea.userData.update(t);
  decor.userData.update(t);
  volcano.userData.update(t);
  players.update(t);
  composer.render();
  // Pseudos par-dessus l'image finale
  renderer.autoClear = false;
  renderer.render(players.labels, camera);
  renderer.autoClear = true;
  simPanel?.tick(players.list.length);
});

// --- Réseau : événements du live (ou du simulateur) ---
const net = connect((msg) => {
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
  }
});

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
  net.send(msg);
});
