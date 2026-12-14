// Éruption volcanique : pendant l'annonce, des cercles rouges apparaissent sur l'île.
// À l'impact, le volcan crache un débris en fusion vers chaque cercle ; quand il s'écrase,
// les persos encore dans le cercle ont diff.eliminationRate de chances d'être soufflés.
import * as THREE from 'three';
import { islandDist, heightAt, ISLAND } from '../world/island.js';
import { CONFIG } from '../config.js';

// Sortie des débris : le haut du cratère (modèle posé à y = 1, cratère à 6,7 au-dessus)
const CRATER = new THREE.Vector3(ISLAND.volcanoX, 7.7, ISLAND.volcanoZ);

export function createEruption(scene, zone, players) {
  const fx = createEffects(scene);
  const bombs = [];          // un débris par cercle
  let discs = [], startT = 0, lastT = 0, swept = 0, diff = null, done = 0;

  // Endroit praticable au hasard (hors volcan, sur l'île)
  function walkableSpot() {
    for (let k = 0; k < 50; k++) {
      const x = (Math.random() * 2 - 1) * ISLAND.rx, z = (Math.random() * 2 - 1) * ISLAND.rz;
      if (islandDist(x, z) > 0.85) continue;
      if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR + 1.2) continue;
      return { x, z };
    }
    return { x: 0, z: 4 };
  }

  return {
    title: 'ÉRUPTION',
    verb: 'brûlé',
    hint: 'Fuyez les cercles rouges !',

    // Annonce : place les cercles (plus nombreux quand la difficulté monte),
    // la moitié sur des joueurs pour mettre la pression
    prepare(difficulty) {
      diff = difficulty;
      const count = Math.round(diff.circles);
      const alive = players.alive();
      discs = [];
      for (let tries = 0; discs.length < count && tries < 200; tries++) {
        const onPlayer = alive.length && Math.random() < 0.5;
        const spot = onPlayer ? alive[Math.floor(Math.random() * alive.length)] : walkableSpot();
        const x = spot.x + (Math.random() - 0.5) * 0.8, z = spot.z + (Math.random() - 0.5) * 0.8;
        const r = diff.circleRadius * (0.85 + Math.random() * 0.3);
        if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR + 0.5) continue;
        if (discs.some((d) => Math.hypot(d.x - x, d.z - z) < d.r + r - 0.4)) continue; // peu de chevauchement
        discs.push({ x, z, r });
      }
      zone.setDiscs(discs);
    },

    // Impact : les débris partent du cratère les uns après les autres
    start(t) {
      startT = lastT = t;
      swept = 0;
      done = 0;
      bombs.length = 0;
      fx.resetBombs();
      discs.forEach((d, i) => {
        const launch = t + i * 0.22 + Math.random() * 0.15;
        bombs.push({
          i, launch,
          land: launch + 1.1 + Math.random() * 0.4,
          to: new THREE.Vector3(d.x, heightAt(d.x, d.z), d.z),
          apex: 4 + Math.random() * 2.5,
          mesh: fx.bomb(), landed: false,
        });
      });
      fx.crater(t);
    },

    // Renvoie true quand tous les débris sont tombés (les traces s'éteignent ensuite toutes seules)
    update(t) {
      const dt = Math.min(0.1, t - lastT);
      lastT = t;
      for (const b of bombs) {
        if (b.landed || t < b.launch) continue;
        const k = Math.min(1, (t - b.launch) / (b.land - b.launch));
        // Arc : ligne droite du cratère à la cible + bosse parabolique
        b.mesh.visible = true;
        b.mesh.position.lerpVectors(CRATER, b.to, k);
        b.mesh.position.y += b.apex * 4 * k * (1 - k);
        b.mesh.rotation.x += dt * 7;
        b.mesh.rotation.z += dt * 5;
        fx.trail(b.mesh.position, dt);
        if (k >= 1) {
          b.landed = true;
          done++;
          b.mesh.visible = false;
          fx.explode(b.to, t);
          zone.hitDisc(b.i, t);
          // Les persos dans ce cercle : soufflés ou épargnés
          const d = discs[b.i];
          for (const p of players.alive()) {
            const dx = p.x - d.x, dz = p.z - d.z, dist = Math.hypot(dx, dz);
            if (dist > d.r || Math.random() >= diff.eliminationRate) continue;
            if (players.eliminate(p, dx / (dist || 1), dz / (dist || 1), 'blast')) swept++; // bouclier : sauvé
          }
        }
      }
      return done === bombs.length && t - startT > 2.5;
    },

    // Appelé à chaque image, même après la catastrophe : braises et fumée finissent de s'éteindre
    animate(t, dt) { fx.update(t, dt); },

    get victims() { return swept; },
  };
}

// ---------- Effets : débris en fusion, traînées, explosions, souffle du cratère ----------
function createEffects(scene) {
  const glowTex = radialTexture(['rgba(255,255,230,1)', 'rgba(255,170,60,0.8)', 'rgba(255,80,10,0)']);
  const smokeTex = radialTexture(['rgba(70,60,58,0.85)', 'rgba(60,52,50,0.5)', 'rgba(50,45,45,0)']);

  // Débris : roche sombre et lisse, très chaude (brille avec le bloom) + halo
  const bombGeo = new THREE.IcosahedronGeometry(0.45, 3);
  const bombMat = new THREE.MeshStandardMaterial({
    color: '#3b1d12', emissive: '#ff5a12', emissiveIntensity: 2.4, roughness: 0.7,
  });
  const bombPool = [];
  let used = 0;
  function bomb() {
    let m = bombPool[used++];
    if (!m) {
      m = new THREE.Mesh(bombGeo, bombMat);
      m.castShadow = true;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: '#ff7a20', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      halo.scale.setScalar(2.4);
      m.add(halo);
      scene.add(m);
      bombPool.push(m);
    }
    m.visible = false;
    return m;
  }

  // Particules : grosses et peu nombreuses (braises, flash, fumée)
  const parts = [];
  for (let i = 0; i < 90; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }));
    s.visible = false;
    s.userData = { age: 0, life: 1, v: new THREE.Vector3(), g: 0, s0: 1, s1: 1, a: 1 };
    scene.add(s);
    parts.push(s);
  }
  let next = 0;
  function spawn(pos, v, { life, g = 0, s0, s1, color, additive = true, tex = glowTex, a = 1 }) {
    const s = parts[next];
    next = (next + 1) % parts.length;
    Object.assign(s.userData, { age: 0, life, g, s0, s1, a });
    s.userData.v.copy(v);
    s.position.copy(pos);
    s.material.map = tex;
    s.material.color.set(color);
    s.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    s.material.needsUpdate = true;
    s.visible = true;
  }
  const v = new THREE.Vector3();
  let trailAcc = 0;

  // Lumière du cratère (flash orange au moment de l'éruption)
  const light = new THREE.PointLight('#ff7a2a', 0, 40, 1.5);
  light.position.copy(CRATER).y += 1;
  scene.add(light);
  let craterT = -99;

  return {
    bomb,
    // Nouvelle éruption : tous les débris redeviennent disponibles
    resetBombs() { used = 0; },
    // Traînée de braises derrière un débris
    trail(pos, dt) {
      trailAcc += dt * 30;
      while (trailAcc > 1) {
        trailAcc--;
        spawn(pos, v.set((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4),
          { life: 0.45, s0: 0.7, s1: 0.2, color: '#ff8a30' });
      }
    },
    // Écrasement : flash, gerbe de braises, fumée sombre
    explode(pos, t) {
      spawn(pos, v.set(0, 0.5, 0), { life: 0.45, s0: 1.2, s1: 4.2, color: '#ffd080' });
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 2.5;
        spawn(pos, v.set(Math.cos(a) * sp, 3 + Math.random() * 3, Math.sin(a) * sp),
          { life: 0.8 + Math.random() * 0.4, g: 9, s0: 0.5, s1: 0.25, color: '#ff7a1a' });
      }
      for (let i = 0; i < 3; i++) {
        spawn(v.copy(pos).add(new THREE.Vector3((Math.random() - 0.5), 0.3, (Math.random() - 0.5))),
          new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4),
          { life: 2.2, s0: 1.2, s1: 3.2, color: '#ffffff', additive: false, tex: smokeTex, a: 0.75 });
      }
    },
    // Le volcan crache : flash du cratère et jet de braises
    crater(t) {
      craterT = t;
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2, sp = Math.random() * 2;
        spawn(CRATER, v.set(Math.cos(a) * sp, 5 + Math.random() * 4, Math.sin(a) * sp),
          { life: 1.1, g: 7, s0: 0.9, s1: 0.4, color: '#ff8a2a' });
      }
    },
    update(t, dt) {
      const ct = t - craterT;
      light.intensity = ct < 3 ? 60 * Math.exp(-ct * 1.6) * (0.8 + 0.2 * Math.sin(t * 30)) : 0;
      for (const s of parts) {
        if (!s.visible) continue;
        const d = s.userData;
        d.age += dt;
        const k = d.age / d.life;
        if (k >= 1) { s.visible = false; continue; }
        d.v.y -= d.g * dt;
        s.position.addScaledVector(d.v, dt);
        s.scale.setScalar(d.s0 + (d.s1 - d.s0) * k);
        s.material.opacity = d.a * (1 - k);
      }
    },
  };
}

// Texture ronde en dégradé (3 couleurs : centre, milieu, bord)
function radialTexture([c0, c1, c2]) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.4, c1);
  grad.addColorStop(1, c2);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
