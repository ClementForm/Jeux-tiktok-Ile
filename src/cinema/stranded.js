// Poissons échoués : quand la mer se retire, ils restent couchés à plat sur le sable mouillé et se débattent.
// Même modèle que les poissons du lagon (fish.js), en matière opaque et luisante.
// Un poisson hors de l'eau ne saute pas en l'air : il reste sur le flanc, se cambre en C d'un coup
// (tête et queue qui se relèvent), claque de la queue, puis retombe et reste immobile un moment.
import * as THREE from 'three';
import { fishGeometry } from '../world/fish.js';
import { heightAt, seeded } from '../world/island.js';

const KINDS = ['gold', 'blue', 'clown'];
const UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0);
const qYaw = new THREE.Quaternion(), qRoll = new THREE.Quaternion();

// Matériau d'un poisson : uBend courbe le corps (en C) vers le haut quand il est couché sur le flanc
function bendMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide });
  const uBend = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = uBend;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBend;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // Le milieu du corps reste au sol, la tête et surtout la queue se relèvent (axe z = vers le ciel une fois couché)
        float u = position.x - 0.05;
        transformed.z += uBend * (u * u * (u < 0.0 ? 2.2 : 1.1));`);
  };
  return { mat, uBend };
}

// opts : { count, x: [min, max], z: [min, max], scale, hero: [[x, z], ...] (poissons placés exprès devant la caméra) }
export function createStranded(scene, { count = 24, x = [-7, 7], z = [12.5, 17], scale = 0.55, hero = [] } = {}) {
  const rand = seeded(42);
  const geos = KINDS.map((k) => fishGeometry(k));
  const fish = [];
  while (fish.length < count + hero.length) {
    const [fx, fz] = hero[fish.length] ?? [x[0] + rand() * (x[1] - x[0]), z[0] + rand() * (z[1] - z[0])];
    const ground = heightAt(fx, fz);
    if (ground > -0.25) continue; // seulement là où il y avait de l'eau
    const { mat, uBend } = bendMaterial();
    const mesh = new THREE.Mesh(geos[fish.length % KINDS.length], mat);
    const s = scale * (0.8 + rand() * 0.4);
    mesh.scale.setScalar(s);
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    // Normale du sol sous le poisson, pour le poser bien à plat sur la pente du sable
    const e = 0.2;
    const normal = new THREE.Vector3(heightAt(fx - e, fz) - heightAt(fx + e, fz), 2 * e, heightAt(fx, fz - e) - heightAt(fx, fz + e)).normalize();
    const tilt = new THREE.Quaternion().setFromUnitVectors(UP, normal);
    fish.push({ mesh, uBend, s, x: fx, z: fz, ground, tilt, yaw: rand() * Math.PI * 2, side: rand() < 0.5 ? 1 : -1,
      next: 0.3 + rand() * 2, flop: 0, dir: 1 });
  }

  // seaY : niveau actuel de la mer ; un poisson n'apparaît que quand l'eau l'a découvert
  function update(time, dt, seaY) {
    for (const f of fish) {
      const out = seaY < f.ground - 0.08;
      f.mesh.visible = out;
      if (!out) continue;
      // Crise de temps en temps (0,5 s), puis repos de 0,8 à 2,5 s
      f.next -= dt;
      if (f.next <= 0) {
        f.flop = 0.5;
        f.next = 1.3 + Math.random() * 1.7;
        f.dir = Math.random() < 0.5 ? 1 : -1;
        if (Math.random() < 0.15) f.side *= -1;       // rarement, il se retourne sur l'autre flanc
        f.yaw += (Math.random() - 0.5) * 0.5;          // il pivote un peu sur le sable
      }
      f.flop = Math.max(0, f.flop - dt);
      const k = f.flop / 0.5;                          // 1 → 0 pendant la crise
      const slap = Math.sin(time * 26) * k;            // claquements rapides qui s'amortissent
      // Couché sur le flanc droit (side 1) le z local pointe vers le sol, sur le gauche vers le ciel
      f.uBend.value = -(0.9 * Math.sin(k * Math.PI) * f.dir + 0.5 * slap) * f.side;
      const lift = Math.max(0, Math.sin(k * Math.PI)) * 0.03; // à peine décollé du sol
      // Repos : respiration à peine visible (les ouïes qui battent)
      const gasp = 0.04 * Math.sin(time * 5 + f.x * 7) * (1 - k);
      f.mesh.position.set(f.x, f.ground + 0.075 * f.s / 0.55 + lift, f.z);
      // Pente du sable, puis cap du poisson, puis couché sur le flanc (90° autour de son axe de nage x)
      qYaw.setFromAxisAngle(UP, f.yaw + 0.15 * slap);
      qRoll.setFromAxisAngle(AX, f.side * (Math.PI / 2) + gasp);
      f.mesh.quaternion.copy(f.tilt).multiply(qYaw).multiply(qRoll);
    }
  }
  return { update };
}
