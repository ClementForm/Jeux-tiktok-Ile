// Poissons tropicaux sous la surface du lagon : bancs en grappe, poissons seuls, poissons-clowns.
import * as THREE from 'three';
import { heightAt, islandDist, seeded, ISLAND, WIND_TIME, REEFS } from './island.js';

// Le museau pointe vers +X. Corps, yeux et nageoires partagent un maillage.
// kind : 'gold' (doré), 'blue' (azur) ou 'clown' (poisson-clown orange à bandes blanches)
export function fishGeometry(kind) {
  const blue = kind === 'blue', clown = kind === 'clown';
  const pos = [], colors = [], indices = [];
  const color = (hex) => new THREE.Color(hex);
  const gold = color('#ffb413'), cream = color('#fff7bb'), ink = color('#071c42');
  const orange = color('#ff5a00');
  const body = blue ? color('#1561ec') : clown ? orange : gold;
  const accent = blue ? color('#31c8ff') : clown ? orange : color('#ff7910');
  const eye = new THREE.SphereGeometry(0.034, 9, 6);
  const tail = blue ? color('#ffcf16') : clown ? orange : color('#ff7710');
  // Poisson-clown : 3 bandes blanches bordées de noir (index des anneaux ci-dessous)
  const CLOWN_RINGS = { 0: ink, 1: cream, 2: ink, 4: ink, 5: cream, 6: cream, 8: ink, 9: cream, 10: cream, 11: ink };
  function point(x, y, z, c) {
    colors.push(c.r, c.g, c.b);
    pos.push(x, y, z);
    return pos.length / 3 - 1;
  }

  // Profil du pédoncule à la bouche, avec un ventre pâle et des bandes sur les flancs.
  const rings = [
    [-0.32, 0.04, 0.026], [-0.24, 0.067, 0.043], [-0.15, 0.125, 0.069],
    [-0.10, 0.151, 0.085], [-0.078, 0.16, 0.091], [-0.021, 0.176, 0.105],
    [0, 0.18, 0.11], [0.105, 0.185, 0.12], [0.123, 0.182, 0.119],
    [0.179, 0.17, 0.11], [0.196, 0.164, 0.106], [0.27, 0.125, 0.088],
    [0.337, 0.071, 0.05], [0.385, 0.016, 0.015], [0.39, 0, 0],
  ];
  const sides = 16;
  rings.forEach(([x, h, w], i) => {
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI*2 / sides;
      const t = Math.cos(a);
      const c = body.clone().lerp(cream, Math.max(0, -t)*0.82);
      if (clown) {
        c.copy(body).lerp(cream, Math.max(0, -t) * 0.25);
        if (CLOWN_RINGS[i]) c.copy(CLOWN_RINGS[i]);
      } else if (blue) {
        c.lerp(accent, Math.max(0, t)*0.7);
        if (t > 0.2 && t < 0.88 && x < 0.2) c.lerp(ink, 0.88);
      } else {
        if (i === 4 || i === 5) c.copy(cream);
        if (i === 8 || i === 9) c.copy(ink);
      }
      const n = point(x, h*t, w*Math.sin(a), c);
      const next = i*sides + (j+1)%sides;
      if (i) indices.push(n-sides, next-sides, n, next-sides, next, n);
    }
  });

  // Voile caudale échancrée, nageoires dorsale, anale et pectorales.
  function fin(center, outline, tint, edge) {
    const n = point(...center, tint);
    outline.forEach((v, i) => {
      point(...v, edge);
      indices.push(n, n+1+i, n+1+(i+1)%outline.length);
    });
  }
  fin([-0.37, 0, 0], [[-0.27, 0.036, 0], [-0.45, 0.158, 0], [-0.51, 0.164, 0],
    [-0.459, 0, 0], [-0.51, -0.164, 0], [-0.45, -0.158, 0], [-0.27, -0.036, 0]], tail, tail);
  for (const sign of [-1, 1]) {
    const y = sign > 0 ? 1 : -0.88;
    fin([-0.07, 0.13*y, 0], [[0.15, 0.14*y, 0], [0.02, 0.228*y, 0],
      [-0.13, 0.216*y, 0], [-0.25, 0.11*y, 0], [-0.19, 0.05*y, 0]], accent, blue || clown ? ink : tail);
    fin([0, -0.024, 0.14*sign], [[0.1, 0.015, 0.101*sign], [-0.074, -0.01, 0.221*sign],
      [-0.112, -0.065, 0.21*sign], [0.075, -0.067, 0.094*sign]], accent, blue ? gold : clown ? ink : tail);

    const start = pos.length/3, p = eye.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const glint = p.getY(i) > 0.014 && p.getX(i) > 0.003;
      point(0.255 + p.getX(i), 0.033 + p.getY(i), sign*0.086 + p.getZ(i)*0.7, glint ? cream : ink);
    }
    for (const i of eye.index.array) indices.push(start + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Ombres diffuses sur le sable. La mer les atténue à mesure que le fond s'éloigne.
function shadows(count) {
  const plane = new THREE.PlaneGeometry(1.07, 0.53).rotateX(-Math.PI/2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#064148', transparent: true, depthWrite: false, opacity: 0.39,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDisc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = uv * 2.0 - 1.0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDisc;')
      .replace('#include <color_fragment>', 'diffuseColor.a *= 1.0 - smoothstep(0.0, 1.0, length(vDisc));');
  };
  const mesh = new THREE.InstancedMesh(plane, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

// Matériau commun : ondulation du corps qui se propage vers la queue
function fishMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.56, side: THREE.DoubleSide, transparent: true, opacity: 0.77,
  });
  mat.forceSinglePass = true;
  // L'ondulation se propage vers la queue et s'amplifie à partir du milieu du corps.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WIND_TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float id = float(gl_InstanceID);
        float beat = uTime*(13.0 + 1.15*id) + 2.4*id + 0.7*sin(uTime*2.7 + id);
        float sway = smoothstep(0.18, 0.95, 0.43-position.x);
        float flick = sin(beat + position.x*6.2);
        transformed.z += flick*sway*0.134;
        transformed.x += 0.028*sway*flick*flick;
        vec4 world = instanceMatrix * vec4(transformed, 1.0);
        float glimmer = sin(world.x*8.0 + uTime*1.53 + sin(world.z*5.0 - uTime*0.9));
        vColor.rgb *= 0.94 + 0.34*smoothstep(0.35, 1.0, glimmer);
        transformed.z += 0.012*glimmer;
      `);
  };
  return mat;
}

// ---------- Nage libre ----------
// Chaque "nageur" a une position (x, z), un cap h et une vitesse. Il tourne au hasard en douceur,
// et revient vers le lagon s'il approche trop du rivage ou s'éloigne trop au large.
const TAU = Math.PI * 2;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function makeSwimmer(rand, speed) {
  const a = (0.15 + rand() * 0.7) * Math.PI, k = 1.22 + rand() * 0.25;   // devant l'île (côté caméra)
  return {
    x: Math.cos(a) * ISLAND.rx * k, z: Math.min(18, Math.sin(a) * ISLAND.rz * k),
    h: rand() * TAU, speed, seed: rand() * 100,
  };
}

function swim(f, dt, time) {
  // Virages aléatoires doux (deux sinus de périodes différentes = trajet imprévisible)
  f.h += (Math.sin(time * 0.37 + f.seed) + 0.6 * Math.sin(time * 0.93 + f.seed * 1.7)) * 0.8 * dt;
  // Reste dans l'eau du lagon : ni trop près du sable, ni trop loin, ni hors du fond modélisé
  const r = islandDist(f.x, f.z);
  const out = Math.atan2(f.z / ISLAND.rz ** 2, f.x / ISLAND.rx ** 2);   // direction "vers le large"
  let target = null;
  if (r < 1.16) target = out;
  else if (r > 1.55 || Math.abs(f.x) > 18 || Math.abs(f.z) > 18.5) target = out + Math.PI;
  else if (f.z < 5) target = Math.PI / 2;                     // reste devant l'île, là où on le voit
  if (target !== null) f.h += THREE.MathUtils.clamp(wrapAngle(target - f.h), -1, 1) * 2.2 * dt;
  const sp = f.speed * (0.75 + 0.35 * Math.sin(time * 0.5 + f.seed));
  f.x += Math.cos(f.h) * sp * dt;
  f.z += Math.sin(f.h) * sp * dt;
}

// Un type de poisson (doré ou bleu) : quelques bancs en grappe + des poissons seuls
function fishGroup(kind, rand, schoolSizes, solos) {
  const fish = [];
  const leaders = schoolSizes.map(() => makeSwimmer(rand, 0.75));
  schoolSizes.forEach((n, s) => {
    for (let i = 0; i < n; i++) {
      // Place dans la grappe (devant/derrière, gauche/droite), pas en file
      const a = rand() * TAU, d = Math.sqrt(rand()) * 0.55;
      fish.push({ leader: leaders[s], ox: Math.cos(a) * d, oz: Math.sin(a) * d * 0.8,
        x: leaders[s].x, z: leaders[s].z, h: leaders[s].h, size: 0.42 + rand() * 0.14, seed: rand() * 100, bank: 0 });
    }
  });
  for (let i = 0; i < solos; i++) {
    const f = makeSwimmer(rand, 0.55 + rand() * 0.4);
    fish.push(Object.assign(f, { solo: true, size: 0.45 + rand() * 0.15, bank: 0 }));
  }

  const mesh = new THREE.InstancedMesh(fishGeometry(kind), fishMaterial(), fish.length);
  mesh.renderOrder = 1;
  mesh.name = kind === 'blue' ? 'poissons_azur' : 'poissons_dores';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const shade = shadows(fish.length);
  mesh.add(shade);
  const pose = new THREE.Object3D();
  pose.rotation.order = 'YZX';
  let last = null;

  mesh.userData.update = (time) => {
    const dt = last === null ? 0 : Math.min(0.1, time - last);
    last = time;
    for (const l of leaders) swim(l, dt, time);
    fish.forEach((f, i) => {
      const oldH = f.h;
      if (f.solo) swim(f, dt, time);
      else {
        // Suit sa place dans la grappe, avec du retard (les virages se propagent dans le banc)
        const L = f.leader, c = Math.cos(L.h), sn = Math.sin(L.h);
        const ox = f.ox + 0.12 * Math.sin(time * 0.6 + f.seed), oz = f.oz + 0.1 * Math.cos(time * 0.5 + f.seed);
        const tx = L.x + c * ox - sn * oz, tz = L.z + sn * ox + c * oz;
        const k = Math.min(1, dt * 2.2);
        const mx = (tx - f.x) * k, mz = (tz - f.z) * k;
        f.x += mx; f.z += mz;
        if (mx * mx + mz * mz > 1e-8) f.h += wrapAngle(Math.atan2(mz, mx) - f.h) * Math.min(1, dt * 5);
      }
      // Penche un peu dans les virages
      const turn = dt > 0 ? wrapAngle(f.h - oldH) / dt : 0;
      f.bank += (THREE.MathUtils.clamp(-turn * 0.25, -0.4, 0.4) - f.bank) * Math.min(1, dt * 4);

      pose.position.set(f.x, -0.427 + 0.03 * Math.sin(time * 1.9 + i), f.z);
      pose.rotation.set(f.bank, -f.h, 0.06 * Math.cos(time * 1.9 + i));
      pose.scale.setScalar(f.size);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);

      // Ombre projetée sur le fond
      const gap = pose.position.y - heightAt(f.x, f.z);
      pose.position.set(f.x - gap * 0.46, pose.position.y - gap * 0.64, f.z - gap * 0.35);
      pose.rotation.set(0, -f.h, 0);
      pose.updateMatrix();
      shade.setMatrixAt(i, pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    shade.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}

// Poissons-clowns : par deux, ils tournent lentement au-dessus de chaque récif de corail
function clowns() {
  const spots = [];
  for (const reef of REEFS) {
    for (const [du, dv] of [[0.35, -0.25], [-0.45, 0.2]]) {
      const x = reef.x + du * reef.scale * reef.side, z = reef.z + dv * reef.scale;
      // Juste au-dessus des coraux, toujours sous la surface
      const y = Math.min(heightAt(x, z) + 0.8 * reef.scale, -0.22);
      for (let k = 0; k < 2; k++) spots.push({ x, z, y, phase: k * 2.4 + spots.length, dir: k ? -1 : 1 });
    }
  }
  const mesh = new THREE.InstancedMesh(fishGeometry('clown'), fishMaterial(), spots.length);
  mesh.name = 'poissons_clowns';
  mesh.renderOrder = 1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const pose = new THREE.Object3D();
  pose.rotation.order = 'YZX';
  mesh.userData.update = (time) => {
    spots.forEach((s, i) => {
      // Petit cercle irrégulier (rayon qui respire) + léger va-et-vient vertical
      const a = s.dir * time * 0.7 + s.phase;
      const rad = 0.28 + 0.08 * Math.sin(time * 0.9 + s.phase);
      pose.position.set(s.x + Math.cos(a) * rad, s.y + 0.03 * Math.sin(time * 1.7 + s.phase), s.z + Math.sin(a) * rad * 0.8);
      // Orienté dans le sens du déplacement (tangente au cercle)
      const dx = -Math.sin(a) * s.dir, dz = Math.cos(a) * 0.8 * s.dir;
      pose.rotation.set(0, -Math.atan2(dz, dx), 0);
      pose.scale.setScalar(0.44);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}


export function createFish() {
  const group = new THREE.Group();
  const rand = seeded(77);
  // Dorés : un banc de 7 + 3 seuls. Bleus : un banc de 5 + 2 petits groupes de 2 + 2 seuls.
  const gold = fishGroup('gold', rand, [7], 3);
  const blue = fishGroup('blue', rand, [5, 2, 2], 2);
  const clownFish = clowns();
  group.add(gold, blue, clownFish);
  group.userData.update = (time) => {
    gold.userData.update(time);
    blue.userData.update(time);
    clownFish.userData.update(time);
  };
  return group;
}
