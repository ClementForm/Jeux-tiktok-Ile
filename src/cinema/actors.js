// Acteurs des vidéos : persos dirigés par le film (Tilly, ses parents, les touristes...).
// Même modèle et même animation que les joueurs (perso.glb ou perso_fille.glb), mais chacun est
// un objet à part (variantes adulte et queue de cheval), avec un script de jeu (aller à, courir, attendre, paniquer).
//
// Acteur : { model: 'perso' | 'perso_fille' | 'perso_adulte' | 'perso_adulte_fille', color, x, z, yaw, script: [...] }
// Script : [{ at, to: [x, z], speed, mood: 'calme' | 'panique' | 'montre' | 'main', face: [x, z], expr: 'peur' | 'cri' | 'normal', sit }]
//   à l'instant at (s), il part vers « to » à la vitesse « speed » (unités/s, 0 = sur place),
//   « mood » change ses bras (montre = bras tendu devant, main = main levée), « sit » l'assoit (true) ou le relève, « face » le fait se tourner vers un point quand il est arrêté,
//   « expr » change son visage : le visage glisse vers l'expression (formes de morphing du .glb, faites
//   dans Blender), avec un petit rebond et un sursaut du corps. Les acteurs clignent des yeux tout seuls,
//   la bouche tremble de peur et vibre pendant le cri.
// Nouveaux visages (films de Juliane, option faces) : têtes cine_*.glb + face.js. En plus dans le script :
//   expr : toutes les expressions de face.js ; look : [x, y, z] (point du monde) ou 'cam' — les yeux y vont d'abord, la tête suit ;
//   look: null = droit devant ; talk : true / false (il parle) ; nod : true (il hoche la tête).
import * as THREE from 'three';
import { loadModel } from '../world/models.js';
import { heightAt } from '../world/island.js';
import { CONFIG } from '../config.js';
import { createFace, EXPR } from './face.js';
import { paintHair } from './hair.js';

const LIMBS = ['bras_g', 'bras_d', 'jambe_g', 'jambe_d'];
const limbs_hip = (a) => a.limbs.jambe_g.o.position.y;   // hauteur de la hanche (unités du modèle)
const CLOSED = 1; // yeux fermés (évanouie)
const SIT_DROP = 0.02, SIT_LEG = -1.45; // position assise : descente du bassin (unités du modèle) et angle des cuisses

// floor : hauteur du sol (ou fonction x, z) quand le film ne se passe pas sur l'île (ex. la salle de classe)
export async function createActors(scene, defs, floor = null, faces = false) {
  const actors = [];
  for (const d of defs) {
    const root = await loadModel(faces ? (d.model || 'perso').replace('perso', 'cine') : d.model || 'perso');
    // Couleur du t-shirt / bandeau : matériau propre à l'acteur
    root.traverse((o) => {
      if (o.isMesh && (o.name === 'teinte' || o.name === 'tete_teinte')) {
        o.material = o.material.clone();
        o.material.color.set(d.color || '#ffffff');
      }
    });
    if (faces) paintHair(root.getObjectByName('tete'));
    // Couleur de cheveux propre à l'acteur (ex. la mère de Juliane, blonde) : on repeint les sommets brun-roux des cheveux
    if (d.hair) {
      const f = root.getObjectByName(faces ? 'tete' : 'fixe');
      f.geometry = f.geometry.clone();
      const col = f.geometry.attributes.color, pos = f.geometry.attributes.position, hc = new THREE.Color(d.hair);
      let top = -Infinity, front = -Infinity;
      for (let i = 0; i < pos.count; i++) { top = Math.max(top, pos.getY(i)); front = Math.max(front, pos.getZ(i)); }
      for (let i = 0; i < col.count; i++) {
        const r = col.getX(i), g = col.getY(i), bl = col.getZ(i);
        const film = faces && r < 0.45 && r > 0.02 && g < r * 0.5 && bl < r * 0.7;     // tête séparée : seuls les cheveux ont cette teinte
        const hairy = r < 0.3 && r > 0.02 && g < r * 0.75 && bl < r * 0.7;            // brun-roux sombre
        if (film) { const k = Math.max(0.5, Math.min(1.5, r / 0.16)); col.setXYZ(i, Math.min(1, hc.r * k), Math.min(1, hc.g * k), Math.min(1, hc.b * k)); continue; }   // jamais au-dessus de 1 : la couleur déborderait (mèches vertes)
        if (!faces && hairy && pos.getY(i) > top * 0.55 && (pos.getY(i) > top * 0.86 || pos.getZ(i) < front * 0.45)) { // pas les yeux ni la bouche
          const k = Math.max(0.55, Math.min(1.25, r / 0.12));                          // garde les ombres des mèches
          col.setXYZ(i, hc.r * k, hc.g * k, hc.b * k);
        }
      }
      col.needsUpdate = true;
    }
    if (d.dress) d.dress(root);   // accessoires propres au film (chapeau, hache, bottes...), accrochés au modèle
    const limbs = {};
    for (const n of LIMBS) {
      const o = root.getObjectByName(n);
      limbs[n] = { o, rest: o.quaternion.clone() };
    }
    // Visage : formes de morphing peur / cri / cligne (influences réglées à chaque image)
    const head = root.getObjectByName(faces ? 'tete' : 'fixe');
    let face = null;
    if (faces) {
      const m = d.model || 'perso', female = m.includes('fille');
      const tinted = root.getObjectByName('tete_teinte'); if (tinted) head.attach(tinted);              // bandeau / chouchou : suivent la tête
      face = createFace({ female, adult: m.includes('adulte'), rise: female ? 595.7 : 580.706, hair: d.hair ?? '#4a2016', iris: d.iris, old: m.includes('lunettes'), head });
      head.add(face.group);
    }
    const morph = head.morphTargetDictionary ?? {};
    const scale = CONFIG.player.scale * ((d.model || '').includes('adulte') ? 1.3 : 1); // adultes bien plus grands que les enfants
    root.scale.setScalar(scale);
    scene.add(root);
    actors.push({
      // « expr » / « mood » dans la définition : l'acteur démarre déjà ainsi (raccord avec le plan d'avant)
      d, root, limbs, scale, head, morph, face, headRest: head.quaternion.clone(), look: d.look ?? null, talk: d.talk ?? false, nodT: 9, hy: 0, hp: 0, hr: 0, expr: d.expr ?? 'normal', eyes: d.eyes ?? 'ouverts',
      w: { peur: d.expr === 'peur' ? 1 : d.expr === 'cri' ? 0.35 : 0, cri: d.expr === 'cri' ? 1 : 0 }, v: { peur: 0, cri: 0 },
      blinkAt: 1 + Math.random() * 3, blink: 0, startle: 0, sit: 0, sitting: false,
      x: d.x, z: d.z, yaw: d.yaw ?? 0, target: null, speed: 0, mood: d.mood ?? 'calme', turnTo: null,
      stride: Math.random() * 6, phase: Math.random() * 6, moving: 0, panic: 0, next: 0,
    });
  }

  const euler = new THREE.Euler();
  const q = new THREE.Quaternion(), axisX = new THREE.Vector3(1, 0, 0), axisZ = new THREE.Vector3(0, 0, 1);

  function update(time, dt, camera) {
    for (const a of actors) {
      // Ordres du script arrivés à échéance
      const s = a.d.script ?? [];
      while (a.next < s.length && time >= s[a.next].at) {
        const c = s[a.next++];
        if (c.to) a.target = c.to;
        if (c.speed !== undefined) a.speed = c.speed;
        if (c.mood) a.mood = c.mood;
        if (c.sit !== undefined) a.sitting = c.sit;   // true : sur une chaise ; 'sol' : assis par terre
        if (c.look !== undefined) a.look = c.look;
        if (c.talk !== undefined) a.talk = c.talk;
        if (c.nod) a.nodT = 0;
        if (c.eyes) a.eyes = c.eyes;   // 'fermes' : yeux fermés (évanouie), 'ouverts'
        if (c.expr && c.expr !== a.expr) {
          if (faces ? ['peur', 'cri', 'surprise'].includes(c.expr) : c.expr !== 'normal') { a.startle = 1; a.face?.wide(); a.blinkAt = time + 0.05; } // sursaut + clignement de surprise
          a.expr = c.expr;
        }
        if (!faces || c.face !== undefined || c.to) a.turnTo = c.face ?? null;
      }
      // Déplacement vers la cible
      let moving = 0;
      if (a.target && a.speed > 0) {
        const dx = a.target[0] - a.x, dz = a.target[1] - a.z, dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const step = Math.min(dist, a.speed * dt);
          a.x += (dx / dist) * step;
          a.z += (dz / dist) * step;
          a.yaw = turn(a.yaw, Math.atan2(dx, dz), dt * 10);
          moving = 1;
        }
      }
      if (!moving && a.turnTo) a.yaw = turn(a.yaw, Math.atan2(a.turnTo[0] - a.x, a.turnTo[1] - a.z), dt * 6);
      a.moving += (moving - a.moving) * Math.min(1, dt * 10);
      const run = Math.min(1, Math.max(0, (a.speed - 1.2) / 2));
      a.stride += dt * a.speed * 7 / a.scale * moving;
      a.panic += ((a.mood === 'panique' ? 1 : 0) - a.panic) * Math.min(1, dt * 6);

      // Corps : petits sauts en marchant, buste penché en courant, respiration à l'arrêt
      const breathe = Math.sin(time * 2.4 + a.phase);
      const hop = a.moving * Math.abs(Math.cos(a.stride)) * (0.04 + 0.06 * run) * a.scale;
      // Sursaut quand il prend peur : petit bond, le buste recule puis revient
      a.startle = Math.max(0, a.startle - dt * 3);
      const jolt = Math.sin(a.startle * Math.PI) * a.startle;
      // Assis : cuisses à l'horizontale, bassin descendu sur la chaise
      a.sit += ((a.sitting ? 1 : 0) - a.sit) * Math.min(1, dt * 8);
      // Par terre : le bassin descend jusqu'au sol (hauteur de la hanche = pivot de la jambe, moins l'épaisseur des fesses)
      const drop = a.sitting === 'sol' ? limbs_hip(a) * 0.82 : SIT_DROP;
      const ground = typeof floor === 'function' ? floor(a.x, a.z) : floor ?? heightAt(a.x, a.z);
      a.root.position.set(a.x, ground + (a.d.lift ?? 0) + hop + jolt * 0.06 * a.scale - a.sit * drop * a.scale, a.z);
      a.root.rotation.set(a.moving * (0.06 + 0.22 * run) - jolt * 0.25, a.yaw, 0, 'YXZ');
      a.root.scale.set(a.scale, a.scale * (1 + 0.03 * breathe), a.scale);
      if (a.face) animateHead(a, time, dt, camera); else animateFace(a, time, dt);

      // Membres (comme les joueurs) : bras qui balancent, ou levés et agités en panique, ou un bras tendu
      const swing = Math.sin(a.stride);
      for (const n of LIMBS) {
        const L = a.limbs[n], side = n.endsWith('_g') ? 1 : -1;
        L.o.quaternion.copy(L.rest);
        if (n.startsWith('bras')) {
          const wave = a.panic * ((a.face ? 2.15 : 2.5) + (a.face ? 0.25 : 0.35) * Math.sin(time * 16 + a.phase + side));
          const point = side === -1 && a.mood === 'montre' ? 1.5 : 0;          // bras droit tendu devant
          // Main levée (bras droit) : en diagonale vers le haut et l'extérieur (verticale, elle serait cachée par la grosse tête), qui s'agite un peu
          const hand = side === -1 && a.mood === 'main';
          L.o.quaternion.multiply(q.setFromAxisAngle(axisZ, side * (0.06 + 0.05 * breathe * (1 - a.moving) + wave)));
          L.o.quaternion.multiply(q.setFromAxisAngle(axisX, -side * swing * a.moving * (0.6 + 0.5 * run) - point));
          if (hand) L.o.quaternion.multiply(q.setFromEuler(euler.set(-2.7 - 0.1 * Math.sin(time * 8), 0, -0.6 + 0.12 * Math.sin(time * 8 + 1))));
        } else {
          L.o.quaternion.multiply(q.setFromAxisAngle(axisX, side * swing * a.moving * (0.55 + 0.35 * run) + a.sit * SIT_LEG));
        }
      }
    }
  }

  return { update, list: actors };
}

// Tête et regard (nouveaux visages) : les yeux partent d'abord, la tête suit, puis tout respire
const headPos = new THREE.Vector3(), lookPos = new THREE.Vector3(), headQ = new THREE.Quaternion(), headE = new THREE.Euler();
function animateHead(a, time, dt, camera) {
  let ty = 0, tp = 0;
  if (a.look) {
    if (a.look === 'cam') lookPos.copy(camera.position); else lookPos.set(...a.look);
    a.root.updateWorldMatrix(true, false);
    a.root.worldToLocal(lookPos).sub(headPos.copy(a.head.position).setY(a.head.position.y + 0.14));      // hauteur des yeux
    ty = Math.atan2(lookPos.x, lookPos.z); tp = -Math.atan2(lookPos.y, Math.hypot(lookPos.x, lookPos.z));
    ty = THREE.MathUtils.clamp(ty, -1.25, 1.25); tp = THREE.MathUtils.clamp(tp, -0.8, 0.7);
  }
  const E = EXPR[a.expr] ?? EXPR.normal, calm = 1 - Math.min(1, a.panic), f = a.phase;
  a.nodT += dt;
  const nod = a.nodT < 0.9 ? 0.16 * Math.sin(a.nodT / 0.9 * Math.PI * 4) * (1 - a.nodT / 0.9) : 0;
  const k = 1 - Math.exp(-dt * 6);
  a.hy += (THREE.MathUtils.clamp(ty * 0.68, -0.8, 0.8) - a.hy) * k;
  a.hp += (THREE.MathUtils.clamp(tp * 0.6, -0.42, 0.34) + E.pitch - a.hp) * k;
  a.hr += (E.roll - a.hr) * k;
  // Micro-mouvements : la tête n'est jamais figée ; elle tremble de peur, parle avec de petits à-coups
  const sh = E.shake * 0.012 * Math.sin(time * 39 + f), tk = a.talk ? 1 : 0;
  headE.set(a.hp + nod + 0.02 * Math.sin(time * 1.1 + f) + sh + tk * 0.035 * Math.sin(time * 5.3), a.hy + 0.035 * Math.sin(time * 0.63 + f * 2) + tk * 0.04 * Math.sin(time * 2.7), a.hr + 0.022 * Math.sin(time * 0.8 + f) * calm + sh * 0.7, 'YXZ');
  a.head.quaternion.copy(a.headRest).multiply(headQ.setFromEuler(headE));
  const c = THREE.MathUtils.clamp;
  a.face.update(time, dt, { expr: a.eyes === 'fermes' ? 'dort' : a.expr, talk: tk, gaze: [c((ty - a.hy) * 1.9, -1, 1), c(-(tp - (a.hp - E.pitch)) * 1.9, -1, 1)] });
}

// Visage vivant : les expressions glissent avec un ressort (léger dépassement), clignements au hasard,
// bouche qui tremble de peur et qui vibre pendant le cri
function animateFace(a, time, dt) {
  const inf = a.head.morphTargetInfluences;
  if (!inf) return;
  for (const k of ['peur', 'cri']) {
    // Ressort amorti : raideur 120, amortissement 14 -> arrive en ~0,3 s avec un petit rebond
    const target = a.expr === k ? 1 : (k === 'peur' && a.expr === 'cri' ? 0.35 : 0);
    a.v[k] += ((target - a.w[k]) * 120 - a.v[k] * 14) * dt;
    a.w[k] += a.v[k] * dt;
  }
  const tremble = 0.06 * Math.sin(time * 31 + a.phase) + 0.04 * Math.sin(time * 17);
  const shout = 0.12 * Math.sin(time * 9 + a.phase) + 0.06 * Math.sin(time * 23);
  // Clignement : 0,16 s, toutes les 2 à 5 s (plus souvent quand il a peur)
  if (time >= a.blinkAt) {
    a.blink = 0.16;
    a.blinkAt = time + (a.expr === 'normal' ? 2 + Math.random() * 3 : 1 + Math.random() * 1.5);
  }
  a.blink = Math.max(0, a.blink - dt);
  // Paupières : elles s'ouvrent lentement quand elle se réveille (pas d'un coup)
  a.lid = (a.lid ?? (a.eyes === 'fermes' ? 1 : 0)) + ((a.eyes === 'fermes' ? CLOSED : 0) - (a.lid ?? 0)) * Math.min(1, dt * 2.5);
  const closed = Math.max(a.lid, a.eyes === 'fermes' ? 0 : Math.sin((a.blink / 0.16) * Math.PI));
  const set = (k, v) => { if (a.morph[k] !== undefined) inf[a.morph[k]] = Math.max(0, v); };
  set('peur', a.w.peur * (1 + tremble));
  set('cri', a.w.cri * (1 + shout));
  set('cligne', closed);
}

// Tourne un angle vers un autre par le plus court chemin
function turn(a, b, k) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * Math.min(1, k);
}
