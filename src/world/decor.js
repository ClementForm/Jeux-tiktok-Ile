// Décor de l'île : palmiers et rochers placés autour du rivage (positions fixes).
import * as THREE from 'three';
import { loadModel } from './models.js';
import { createGroundCover } from './groundCover.js';
import { createCorals } from './corals.js';
import { createFish } from './fish.js';
import { heightAt, islandDist, seeded, ISLAND, WIND_TIME } from './island.js';

export async function createDecor() {
  const group = new THREE.Group();
  const rand = seeded(7);
  const palms = [];

  // Palmiers : sur la plage / bord de l'herbe, loin du volcan
  let tries = 0;
  while (palms.length < 11 && tries++ < 500) {
    const a = rand() * Math.PI * 2;
    const k = 0.7 + rand() * 0.2;
    const x = Math.cos(a) * ISLAND.rx * k;
    const z = Math.sin(a) * ISLAND.rz * k;
    const r = islandDist(x, z);
    if (r > 0.92 || r < 0.65) continue;
    if (Math.sin(a) > 0.55) continue; // avant de l'île dégagé pour voir les joueurs
    if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR + 0.5) continue;
    if (palms.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < 2.6)) continue;

    const palm = await loadModel('palmier');
    palm.position.set(x, heightAt(x, z) - 0.05, z);
    // Penche vers la mer, avec un peu de hasard
    palm.rotation.y = -a + (rand() - 0.5) * 0.8;
    palm.scale.setScalar(0.85 + rand() * 0.35);
    palm.userData.phase = rand() * Math.PI * 2;
    palms.push(palm);
    group.add(palm);
  }

  // Côté gauche trop chargé : on retire un cocotier (le 3e en partant du fond)
  const left = palms.filter((p) => p.position.x < 0).sort((a, b) => a.position.z - b.position.z);
  if (left.length >= 4) {
    const removed = left[2];
    group.remove(removed);
    palms.splice(palms.indexOf(removed), 1);
  }

  // Quelques rochers sur la plage
  const rocks = [];
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * ISLAND.rx * 0.95;
    const z = Math.sin(a) * ISLAND.rz * 0.95;
    if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR) continue;
    const rock = await loadModel('rocher');
    rock.position.set(x, heightAt(x, z) - 0.072, z);
    rock.rotation.y = rand() * 6;
    rock.scale.multiplyScalar(0.7 + rand() * 0.6);
    rocks.push(rock);
    group.add(rock);
  }

  group.add(createGroundCover(palms, rocks));
  const corals = createCorals(); // coraux dans le lagon
  corals.name = 'coraux';        // le mode cinéma peut les cacher
  group.add(corals);
  const fish = createFish();
  fish.name = 'poissons'; // le mode cinéma les cache quand la mer se retire
  group.add(fish);

  // Balancement des couronnes au vent
  group.userData.update = (time) => {
    WIND_TIME.value = time;
    fish.userData.update(time);
    for (const p of palms) {
      const crown = p.getObjectByName('couronne');
      if (crown) {
        crown.rotation.z = Math.sin(time * 1.3 + p.userData.phase) * 0.06;
        crown.rotation.x = Math.cos(time * 1.1 + p.userData.phase) * 0.04;
      }
    }
  };
  return group;
}

