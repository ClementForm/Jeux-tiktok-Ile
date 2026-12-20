// Joueurs : le perso (perso.glb, modélisé dans Blender) affiché avec des InstancedMesh.
// Deux looks tirés du pseudo : garçon (perso.glb) ou fille (perso_fille.glb : frange, queue de cheval, robe).
// Une géométrie et un matériau par partie du corps et par look, partagés par tous les joueurs :
// 12 appels de dessin quel que soit le nombre de joueurs.
// Le t-shirt et le bandeau (partie « teinte ») prennent la couleur du joueur.
// Les pseudos sont des sprites dessinés dans un canvas, rendus par-dessus la scène.
import * as THREE from 'three';
import { loadModel } from '../world/models.js';
import { heightAt, islandDist, ISLAND } from '../world/island.js';
import { CONFIG } from '../config.js';

const PARTS = ['fixe', 'teinte', 'bras_g', 'bras_d', 'jambe_g', 'jambe_d'];
const LOOKS = ['perso', 'perso_fille']; // garçon / fille (choisi d'après le pseudo, voir lookOf)

// Apparition : le perso tombe du ciel, s'écrase un peu en touchant le sol puis rebondit
const FALL = 0.35;      // durée de la chute (s)
const DROP = 4;         // hauteur de départ (unités)
const LABEL_POP = 0.3;  // durée du « pop » du pseudo après l'atterrissage (s)
const WALK_DELAY = 0.6; // le perso commence à marcher un peu après l'atterrissage (s)
const SWEPT = 1.8;      // durée de l'animation d'un perso éliminé avant d'être retiré (s)

export async function createPlayers() {
  const { max, scale, labelHeight } = CONFIG.player;
  // Un « kit » par look : une InstancedMesh par partie ; « local » = position de la partie dans le perso (pivot des membres)
  const group = new THREE.Group();
  const kits = [];
  for (const look of LOOKS) {
    const model = await loadModel(look);
    model.updateMatrixWorld(true);
    const parts = {};
    for (const name of PARTS) {
      const src = model.getObjectByName(name);
      // Le visage a des formes de morphing (expressions des vidéos) : inutiles en jeu, on les retire
      let geometry = src.geometry;
      if (Object.keys(geometry.morphAttributes).length) {
        geometry = geometry.clone();
        geometry.morphAttributes = {};
      }
      const mesh = new THREE.InstancedMesh(geometry, src.material, max);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // les joueurs couvrent toute l'île
      if (name === 'teinte') mesh.setColorAt(0, new THREE.Color()); // crée les couleurs d'instance
      parts[name] = { mesh, local: src.matrixWorld.clone() };
      group.add(mesh);
    }
    kits.push({ parts, count: 0 });
  }

  // Scène des pseudos : dessinée après le post-processing (pas de brume, de bloom ni de tone mapping)
  const labels = new THREE.Scene();
  const bolts = makeBoltMaterials(); // éclairs « boost » : 1, 2 ou 3 selon la vitesse
  const list = [];
  const byName = new Map();
  let now = 0; // temps de la dernière image (sert de date d'apparition)
  let danger = null; // catastrophe annoncée : fonction (x, z) -> true si l'endroit est dans la zone
  const gone = new Map(); // pseudo -> instant de son élimination (délai avant de pouvoir revenir)
  let onEliminated = null; // appelé avec (joueur, secondes tenues) quand un joueur est éliminé
  // Horloge de survie : n'avance que quand le chrono tourne (assez de joueurs, voir CONFIG.minPlayers)
  let clock = 0, running = true;
  let onSaved = null; // appelé avec (joueur, 'shield') quand le bouclier le sauve

  // Ajoute un joueur à la position (x, z) de l'île
  function add(name, color, x, z) {
    const player = {
      name, x, z, y: heightAt(x, z),
      color: new THREE.Color(color),
      kit: lookOf(name),              // look garçon (0) ou fille (1)
      yaw: 0,                         // 0 = regarde la caméra
      phase: Math.random() * Math.PI * 2,
      born: now,
      joinedAt: clock,                // début du chrono de survie (horloge de survie)
      label: makeLabel(name, labelHeight),
      badge: new THREE.Sprite(bolts[0]), // éclairs à gauche du pseudo quand il est boosté
      // Déplacement : cible, pause avant de repartir, bonus de vitesse des likes
      tx: x, tz: z, wait: 0.5 + Math.random() * 2,
      boost: 0, speed: 0, stride: 0, moving: 0,
      // Catastrophes : fuite (après un temps de réaction), bras en l'air, élimination
      fleeing: false, reactAt: 0, panic: 0, dead: -1, vx: 0, vz: 0,
    };
    byName.set(name, player);
    player.badge.center.set(1, 0);
    player.badge.visible = false;
    labels.add(player.label, player.badge);
    list.push(player);
    return player;
  }

  // Retire vraiment le joueur (instance et pseudo libérés)
  function remove(player) {
    const i = list.indexOf(player);
    if (i < 0) return;
    list.splice(i, 1);
    byName.delete(player.name);
    labels.remove(player.label, player.badge);
    player.label.material.map.dispose();
    player.label.material.dispose();
  }

  // Fait apparaître un joueur à un endroit libre de l'île (couleur tirée de son pseudo).
  // Un éliminé peut revenir en réécrivant, après CONFIG.waves.rejoinDelay secondes.
  function spawn(name) {
    if (byName.has(name) || list.length >= max) return null;
    if (now - (gone.get(name) ?? -1e9) < CONFIG.waves.rejoinDelay) return null;
    const { x, z } = freeSpot();
    return add(name, colorOf(name), x, z);
  }

  // Point au hasard sur l'herbe ou le sable, loin du volcan et des autres joueurs
  function freeSpot() {
    let best = null, bestGap = -1;
    for (let k = 0; k < 40; k++) {
      const x = (Math.random() * 2 - 1) * ISLAND.rx, z = (Math.random() * 2 - 1) * ISLAND.rz;
      if (islandDist(x, z) > 0.9) continue; // reste sur le sable sec
      if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR + 0.6) continue;
      let gap = Infinity;
      for (const p of list) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z));
      if (gap > 1.4) return { x, z };          // assez de place : on prend
      if (gap > bestGap) { best = { x, z }; bestGap = gap; }
    }
    return best || { x: 0, z: 4 };
  }

  // Likes : le perso du spectateur court plus vite (le bonus retombe petit à petit)
  function like(name, count) {
    const p = byName.get(name);
    if (!p) return;
    const { baseSpeed, maxSpeed, likeSpeedBoost } = CONFIG;
    p.boost = Math.min(maxSpeed - baseSpeed, p.boost + count * likeSpeedBoost);
    p.wait = 0; // repart tout de suite
  }

  // Point au hasard sur l'île, hors du volcan (cible de promenade) ; avoid = évite aussi la zone de danger
  function randomSpot(avoid = true) {
    for (let k = 0; k < 40; k++) {
      const x = (Math.random() * 2 - 1) * ISLAND.rx, z = (Math.random() * 2 - 1) * ISLAND.rz;
      if (islandDist(x, z) > 0.88) continue;
      if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR + 0.6) continue;
      if (avoid && danger && danger(x, z)) continue;
      return { x, z };
    }
    return { x: 0, z: 4 };
  }

  // Endroit sûr assez proche pour fuir : un des plus proches parmi des points tirés au hasard
  // (pas toujours le plus proche, sinon tout le monde s'entasse au bord de la zone)
  function safeSpotNear(p) {
    const spots = [];
    for (let k = 0; k < 30; k++) {
      const spot = randomSpot();
      spot.d = Math.hypot(spot.x - p.x, spot.z - p.z);
      spots.push(spot);
    }
    spots.sort((a, b) => a.d - b.d);
    return spots[Math.floor(Math.random() * 6)];
  }

  // Catastrophe annoncée (zone = fonction (x, z) -> bool) ou terminée (null) ; extraDelay = réaction plus lente
  function setDanger(zone, extraDelay = 0) {
    danger = zone;
    const [r0, r1] = CONFIG.fleeReaction;
    for (const p of list) {
      p.fleeing = false;
      p.reactAt = now + extraDelay + r0 + Math.random() * (r1 - r0); // chacun réagit plus ou moins vite
    }
  }

  // Élimination : le perso est emporté dans la direction (dx, dz), tourne, s'enfonce puis disparaît
  // style 'swept' (emporté par l'eau), 'blast' (soufflé par une explosion : projeté en l'air, noirci)
  // ou 'held' (attrapé par le kraken ou dans la gueule du requin : sa position p.hx, p.hy, p.hz
  // est donnée à chaque image par powers.js / kraken.js).
  // Le bouclier sauve d'une élimination (un seul usage). Renvoie true si le joueur est vraiment éliminé.
  function eliminate(p, dx, dz, style = 'swept') {
    if (p.dead >= 0) return false;
    if (p.shield) { p.shield = false; onSaved?.(p, 'shield'); return false; }
    p.dead = now;
    p.deathStyle = style;
    gone.set(p.name, now);
    onEliminated?.(p, clock - p.joinedAt);
    const force = style === 'blast' ? 3 : style === 'swept' ? 4.5 : 0;
    p.vx = dx * force;
    p.vz = dz * force;
    p.ground = p.y;
    return true;
  }

  // Promenade : marche vers une cible, s'arrête un moment, repart vers une autre
  function move(p, dt, age) {
    p.boost = Math.max(0, p.boost - CONFIG.likeBoostDecay * dt);
    // Assommé (noix de coco) ou figé de peur (kraken) : ne bouge plus, ne peut pas fuir
    if (p.stunUntil > now) {
      p.fleeing = false;
      p.moving += (0 - p.moving) * Math.min(1, dt * 8);
      p.panic += ((p.fear ? 1 : 0) - p.panic) * Math.min(1, dt * 6); // figé de peur : bras en l'air
      p.speed = 0;
      p.y = heightAt(p.x, p.z);
      return;
    }
    // Fuite : un perso dans la zone annoncée part vers l'endroit sûr le plus proche
    if (danger && !p.fleeing && age > FALL && now >= p.reactAt && danger(p.x, p.z)) {
      p.fleeing = true;
      const spot = safeSpotNear(p);
      p.tx = spot.x; p.tz = spot.z;
      p.wait = 0;
    }
    p.speed = CONFIG.baseSpeed * (p.fleeing ? CONFIG.fleeSpeed : 1) + p.boost;
    let walking = false;
    if (age > FALL + WALK_DELAY || p.fleeing) {
      if (p.wait > 0) {
        p.wait -= dt;
      } else {
        const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.15) {
          p.fleeing = false;
          // Arrivé : petite pause (plus courte quand il est boosté), puis nouvelle cible
          p.wait = (0.4 + Math.random() * 2.5) / (1 + p.boost * 2);
          // Tant qu'il n'a pas réagi à l'annonce, il se promène sans faire attention à la zone
          const spot = randomSpot(now >= p.reactAt);
          p.tx = spot.x; p.tz = spot.z;
        } else {
          const step = Math.min(d, p.speed * dt);
          p.x += (dx / d) * step;
          p.z += (dz / d) * step;
          // Se tourne vers sa direction (par le plus court chemin)
          const turn = Math.atan2(dx, dz) - p.yaw;
          p.yaw += (((turn + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 10);
          walking = true;
        }
      }
    }

    // Les persos s'écartent un peu les uns des autres
    for (const o of list) {
      if (o === p || o.dead >= 0) continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
      if (d > 0 && d < 0.55) { p.x += (dx / d) * (0.55 - d) * 0.5; p.z += (dz / d) * (0.55 - d) * 0.5; }
    }
    // Ni dans le volcan, ni dans la mer
    const vx = p.x - ISLAND.volcanoX, vz = p.z - ISLAND.volcanoZ, vd = Math.hypot(vx, vz);
    const vr = ISLAND.volcanoR + 0.4;
    if (vd < vr) { p.x = ISLAND.volcanoX + (vx / vd) * vr; p.z = ISLAND.volcanoZ + (vz / vd) * vr; }
    const r = islandDist(p.x, p.z);
    if (r > 0.9) { p.x *= 0.9 / r; p.z *= 0.9 / r; }
    p.y = heightAt(p.x, p.z);

    // Avancement du cycle de marche (plus rapide quand il court) et fondu marche/arrêt
    p.moving += ((walking ? 1 : 0) - p.moving) * Math.min(1, dt * 8);
    p.panic += ((p.fleeing ? 1 : 0) - p.panic) * Math.min(1, dt * 6);
    p.stride += dt * (4 + p.speed * 5);
  }

  // Matrices de travail (réutilisées à chaque image)
  const base = new THREE.Matrix4(), m = new THREE.Matrix4(), rot = new THREE.Matrix4();
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0), lean = new THREE.Quaternion();
  const charred = new THREE.Color(), CHAR = new THREE.Color('#2a2220'); // perso noirci par une explosion

  function update(t) {
    const dt = Math.min(0.1, t - now);
    now = t;
    if (running) clock += dt;
    for (const k of kits) k.count = 0;
    // Retire ceux dont l'animation d'élimination est finie
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].dead >= 0 && t - list[i].dead > SWEPT) remove(list[i]);
    }
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const kit = kits[p.kit], slot = kit.count++; // place du joueur dans les InstancedMesh de son look
      if (p.dead >= 0) { drawSwept(p, kit, slot, t, dt); continue; }
      // Attente : respiration (léger étirement vertical) et bras qui se balancent doucement
      const breathe = Math.sin(t * 2.4 + p.phase);

      // Apparition : chute étirée, puis écrasement et rebond amorti
      const age = t - p.born;
      move(p, dt, age);
      // Marche / course : balancement des membres, petits sauts, buste penché selon la vitesse
      const walk = p.moving, swing = Math.sin(p.stride);
      const run = Math.min(1, (p.speed - CONFIG.baseSpeed) / (CONFIG.maxSpeed - CONFIG.baseSpeed));
      let drop = 0, sx = 1, sy = 1;
      if (age < FALL) {
        const k = age / FALL;
        drop = DROP * (1 - k * k);
        sx = 0.9; sy = 1.15;
      } else if (age < FALL + 1.2) {
        const e = Math.exp(-7 * (age - FALL)) * Math.cos(16 * (age - FALL));
        sx = 1 + 0.2 * e; sy = 1 - 0.35 * e;
      }

      pos.set(p.x, p.y + drop + walk * Math.abs(Math.cos(p.stride)) * (0.04 + 0.06 * run) * scale, p.z);
      quat.setFromAxisAngle(UP, p.yaw);
      quat.multiply(lean.setFromAxisAngle(SIDE, walk * (0.06 + 0.22 * run)));
      size.set(scale * sx, scale * sy * (1 + 0.03 * breathe), scale * sx);
      base.compose(pos, quat, size);

      for (const name of PARTS) {
        const part = kit.parts[name];
        m.multiplyMatrices(base, part.local);
        const side = name.endsWith('_g') ? 1 : -1;
        if (name.startsWith('bras')) {
          // Bras le long du corps, ou levés et agités quand il fuit (panique)
          const wave = p.panic * (2.5 + 0.35 * Math.sin(t * 16 + p.phase + side));
          rot.makeRotationZ(side * (0.06 + 0.05 * breathe * (1 - walk) + wave));
          m.multiply(rot);
          rot.makeRotationX(-side * swing * walk * (0.6 + 0.5 * run)); // opposé à la jambe du même côté
          m.multiply(rot);
        } else if (name.startsWith('jambe')) {
          rot.makeRotationX(side * swing * walk * (0.55 + 0.35 * run));
          m.multiply(rot);
        }
        part.mesh.setMatrixAt(slot, m);
      }
      kit.parts.teinte.mesh.setColorAt(slot, p.color);

      // Pseudo au-dessus de la tête : il « pope » quand le perso touche le sol
      const pop = backOut(Math.min(1, Math.max(0, (age - FALL) / LABEL_POP)));
      p.label.visible = pop > 0;
      // Pseudo en jaune tant que le perso est boosté par des likes
      p.label.material.color.setRGB(1, 1, p.boost > 0 ? 0.25 : 1);
      // Pseudo à peine plus gros tant qu'il est boosté (le grossissement suit le bonus)
      p.big = (p.big || 0) + ((p.boost > 0 ? 1 : 0) - (p.big || 0)) * Math.min(1, dt * 8);
      const grow = pop * (1 + 0.08 * p.big);
      p.label.scale.set(p.label.userData.w * grow, p.label.userData.h * grow, 1);
      p.label.position.set(p.x, p.y + 0.8 * scale * sy + 0.08, p.z);

      // Boost visible pour les spectateurs : éclairs jaunes qui pulsent à gauche du pseudo
      // (1 éclair jusqu'à x1,75, 2 jusqu'à x2,5, 3 au-delà)
      const mult = p.speed / CONFIG.baseSpeed;
      p.badge.visible = p.label.visible && p.boost > 0;
      if (p.badge.visible) {
        const level = mult >= 2.5 ? 2 : mult >= 1.75 ? 1 : 0;
        p.badge.material = bolts[level];
        const beat = 1 + 0.1 * Math.max(0, Math.sin(t * 14 + p.phase));
        const h = labelHeight * 1.05 * beat * pop;
        p.badge.scale.set(h * bolts[level].userData.ratio, h, 1);
        p.badge.position.copy(p.label.position);
        p.badge.position.x -= p.label.scale.x / 2 - 0.02;
        p.badge.position.y -= labelHeight * 0.03;
      }
    }
    for (const kit of kits) {
      for (const name of PARTS) {
        const mesh = kit.parts[name].mesh;
        mesh.count = kit.count;
        mesh.instanceMatrix.needsUpdate = true;
      }
      const tint = kit.parts.teinte.mesh;
      if (tint.instanceColor) tint.instanceColor.needsUpdate = true;
    }
  }

  // Perso emporté : glisse avec l'eau en tournoyant, bascule, s'enfonce et rétrécit ; le pseudo s'efface
  function drawSwept(p, kit, slot, t, dt) {
    const k = (t - p.dead) / SWEPT;
    const slow = Math.max(0, 1 - k);
    p.x += p.vx * slow * dt;
    p.z += p.vz * slow * dt;
    p.yaw += dt * 9;
    let shrink = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    const blast = p.deathStyle === 'blast';
    if (p.deathStyle === 'held') {
      // Attrapé (tentacule du kraken, gueule du requin) : suit ce qui le tient, se débat, puis disparaît
      shrink = k < 0.85 ? 1 : 1 - (k - 0.85) / 0.15;
      pos.set(p.hx ?? p.x, p.hy ?? p.y, p.hz ?? p.z);
      p.x = pos.x; p.z = pos.z;
      quat.setFromAxisAngle(UP, p.yaw);
      quat.multiply(lean.setFromAxisAngle(SIDE, 0.4 * Math.sin(t * 14)));
    } else if (blast) {
      // Projeté en l'air (arc), fait des saltos et noircit
      const air = t - p.dead;
      pos.set(p.x, p.ground + Math.max(0, 5 * air - 6 * air * air), p.z);
      quat.setFromAxisAngle(UP, p.yaw);
      quat.multiply(lean.setFromAxisAngle(SIDE, air * 11));
      charred.copy(p.color).lerp(CHAR, Math.min(1, k * 3));
    } else {
      pos.set(p.x, heightAt(p.x, p.z) + 0.25 * Math.sin(k * Math.PI) - 0.5 * k * k, p.z);
      quat.setFromAxisAngle(UP, p.yaw);
      quat.multiply(lean.setFromAxisAngle(SIDE, Math.min(1.4, k * 4)));
    }
    size.setScalar(scale * Math.max(0.001, shrink));
    base.compose(pos, quat, size);
    for (const name of PARTS) {
      const part = kit.parts[name];
      m.multiplyMatrices(base, part.local);
      if (name.startsWith('bras')) {
        rot.makeRotationZ((name.endsWith('_g') ? 1 : -1) * (2.4 + 0.4 * Math.sin(t * 20)));
        m.multiply(rot);
      }
      part.mesh.setMatrixAt(slot, m);
    }
    kit.parts.teinte.mesh.setColorAt(slot, blast ? charred : p.color);
    p.badge.visible = false;
    p.label.material.opacity = Math.max(0, 1 - k * 1.5);
    p.label.position.set(p.x, pos.y + 0.8 * scale * shrink + 0.08, p.z);
  }

  return {
    group, labels, list, has: (name) => byName.has(name),
    alive: () => list.filter((p) => p.dead < 0),
    // Secondes tenues sur l'île par un joueur
    survival: (p) => clock - p.joinedAt,
    // Met en pause / relance le chrono de survie de tout le monde
    setRunning(on) { running = on; },
    setOnEliminated(fn) { onEliminated = fn; },
    setOnSaved(fn) { onSaved = fn; },
    get: (name) => byName.get(name),
    add, spawn, remove, like, setDanger, eliminate, update,
  };
}

// Éclairs jaunes à contour sombre (dessinés, pas d'emoji) : 3 matériaux partagés par tous les joueurs
function makeBoltMaterials() {
  // Contour de l'éclair dans un carré 1 x 1 (y vers le bas)
  const BOLT = [[0.62, 0], [0.12, 0.58], [0.44, 0.58], [0.3, 1], [0.88, 0.38], [0.55, 0.38], [0.74, 0]];
  return [1, 2, 3].map((n) => {
    const size = 100, step = 62, pad = 14;
    const canvas = document.createElement('canvas');
    canvas.width = pad * 2 + size + step * (n - 1);
    canvas.height = size + pad * 2;
    const ctx = canvas.getContext('2d');
    ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      BOLT.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](pad + i * step + x * size, pad + y * size));
      ctx.closePath();
      ctx.lineWidth = 16;
      ctx.strokeStyle = '#0d1220';
      ctx.stroke();
      ctx.fillStyle = '#ffd400';
      ctx.fill();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
    });
    mat.userData.ratio = canvas.width / canvas.height;
    return mat;
  });
}

// Grossit un peu trop puis revient à 1 (effet « pop »)
function backOut(k) {
  const c = 1.7;
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
}

// Couleur du joueur : toujours la même pour un pseudo donné
// Look d'un joueur d'après son pseudo (toujours le même pour un pseudo) : environ moitié garçons, moitié filles
function lookOf(name) {
  let h = 7;
  for (const ch of name) h = (h * 131 + ch.charCodeAt(0)) >>> 0;
  return (h >>> 5) % LOOKS.length;
}

function colorOf(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const colors = CONFIG.player.colors;
  return colors[h % colors.length];
}

// Pseudo : texte blanc très gras avec un épais contour sombre (lisible après compression vidéo)
function makeLabel(text, height) {
  const font = '900 72px "Arial Black", "Segoe UI Black", sans-serif';
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  const pad = 18;
  canvas.width = Math.ceil(ctx.measureText(text).width) + pad * 2;
  canvas.height = 100;

  ctx.font = font; // le redimensionnement du canvas réinitialise le contexte
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const cx = canvas.width / 2, cy = canvas.height / 2 + 3;
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#0d1220';
  ctx.strokeText(text, cx, cy);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, cx, cy);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  }));
  sprite.center.set(0.5, 0); // ancré par le bas, juste au-dessus de la tête
  sprite.userData.w = height * canvas.width / canvas.height;
  sprite.userData.h = height;
  sprite.scale.set(sprite.userData.w, height, 1);
  return sprite;
}
