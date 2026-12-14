// Kraken (énorme cadeau) : attaque le n°1 du classement EN VIE (jamais celui qui offre).
//   alerte  : grand bandeau ; une ombre grandit sous la mer derrière l'île, la tête du kraken émerge
//             (yeux jaunes, pupilles fendues), deux tentacules ondulent ; la cible est figée de peur
//   attaque : le grand tentacule passe au-dessus de l'île et s'enroule autour de la cible
//   emporte : il la soulève et l'entraîne sous l'eau (seul un bouclier peut la sauver)
//   départ  : la tête et les tentacules replongent
// Tentacules = tubes dont la forme est recalculée à chaque image (même nombre de sommets),
// avec des ventouses en relief (InstancedMesh) sur leur face intérieure.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const WARN = 2.6;    // alerte avant l'attaque (s)
const REACH = 1.1;   // le tentacule passe au-dessus de l'île et s'enroule (s)
const DRAG = 1.4;    // il emporte la cible sous l'eau (s)
const BACK = 0.9;    // il replonge sans rien (bouclier) (s)
const LEAVE = 1.0;   // la tête replonge (s)

export function createKraken({ scene, players, toasts, banner, fx }) {
  const { scale } = CONFIG.player;
  const main = makeTentacle(1, 96);
  const arms = [makeTentacle(0.55, 48), makeTentacle(0.55, 48)];
  const head = makeHead();
  const shadow = makeShadow();
  const all = [main.group, ...arms.map((a) => a.group), head, shadow];
  for (const o of all) { o.visible = false; scene.add(o); }

  const queue = []; // krakens en attente : [pseudo de celui qui offre]
  let atk = null;   // attaque en cours
  const V = () => new THREE.Vector3();
  const tmp = V(), dir = V(), side = V();

  function start(t) {
    const from = queue.shift();
    const target = players.alive().filter((p) => p.name !== from)
      .sort((a, b) => players.survival(b) - players.survival(a))[0];
    if (!target) return;
    target.fear = true;
    target.stunUntil = t + 99; // figé jusqu'à la fin de l'attaque
    // La tête surgit dans la mer derrière l'île, à côté du volcan, du côté de la cible ;
    // le grand tentacule sort sur le flanc de l'île (son arche se voit alors de profil)
    const sx = target.x >= 0 ? 1 : -1;
    const lair = new THREE.Vector3(sx * 8.5, 0, -23);
    const arm = new THREE.Vector3(sx * 10.5, -1.6, -5);
    atk = { from, target, phase: 'warn', t0: t, start: t, lair, arm, sx, grabAt: null };
    banner.show('KRAKEN !', `${from} le réveille contre ${target.name}`, '#d08cff', WARN + 0.5);
    toasts.show('🐙', `{${from}} lâche le kraken sur le n°1, {${target.name}} !`, '#d08cff');
    for (const o of all) o.visible = true;
  }

  function finish() {
    atk.target.fear = false;
    atk.target.stunUntil = 0;
    atk = null;
    for (const o of all) o.visible = false;
  }

  // Grand tentacule : sort de la mer sur le flanc de l'île, monte en arche au-dessus des palmiers,
  // redescend sur « c » (milieu du corps de la cible) et s'enroule autour en spirale
  function mainCurve(a, c, t) {
    dir.set(c.x - a.arm.x, 0, c.z - a.arm.z).normalize();
    side.set(-dir.z, 0, dir.x);
    const base = a.arm.clone();
    const pts = [
      base,
      base.clone().addScaledVector(dir, 0.8).setY(4),
      base.clone().lerp(c, 0.5).setY(Math.max(c.y, 0) + 6 + 0.3 * Math.sin(t * 2.5)),
      c.clone().addScaledVector(dir, -1.2).setY(c.y + 2),
    ];
    // Spirale autour de la cible (1 tour et demi, du haut vers le bas)
    for (let i = 0; i <= 5; i++) {
      const ang = Math.PI * 0.5 + i * 0.95;
      const r = 0.48 * scale;
      pts.push(c.clone()
        .addScaledVector(side, Math.cos(ang) * r)
        .addScaledVector(dir, -Math.sin(ang) * r)
        .setY(c.y + 0.4 * scale - i * 0.11 * scale));
    }
    return { pts, normal: side.clone() };
  }

  // Petits tentacules : montent de part et d'autre de la tête, ondulent, bout recourbé
  function armCurve(k, grow, t) {
    const a = atk, s = k ? 1 : -1;
    const toIsland = tmp.set(-a.lair.x, 0, -a.lair.z).normalize().clone();
    const n = new THREE.Vector3(-toIsland.z, 0, toIsland.x);
    const base = a.lair.clone().addScaledVector(n, s * 3.4).addScaledVector(toIsland, 1).setY(-1.5);
    const sway = Math.sin(t * 2.2 + k * 2);
    const h = 5.5 * grow;
    return {
      pts: [
        base,
        base.clone().addScaledVector(n, s * 0.6 * sway).setY(base.y + h * 0.45),
        base.clone().addScaledVector(n, s * (1 + 0.8 * sway)).addScaledVector(toIsland, 0.6).setY(base.y + h * 0.85),
        base.clone().addScaledVector(n, s * (2.2 + sway)).addScaledVector(toIsland, 1.2).setY(base.y + h),
        base.clone().addScaledVector(n, s * (2.6 + sway)).addScaledVector(toIsland, 0.6).setY(base.y + h * 0.82),
      ],
      normal: toIsland,
    };
  }

  return {
    send(from) { queue.push(from); },

    update(t, dt) {
      if (!atk) { if (queue.length) start(t); return; }
      const a = atk, p = a.target, k = t - a.t0;
      const center = new THREE.Vector3(p.x, p.y + 0.55 * scale, p.z);

      // Présence du kraken : 0 = sous l'eau, 1 = sorti (émerge pendant l'alerte, replonge au départ)
      let up = Math.min(1, Math.max(0, (t - a.start - 0.8) / 1.4));
      if (a.phase === 'leave') up = Math.max(0, 1 - k / LEAVE);
      const e = up * up * (3 - 2 * up);

      // Ombre sous la mer, tête et petits tentacules
      const shadowK = a.phase === 'leave' ? e : Math.min(1, (t - a.start) / 1.2);
      shadow.position.set(a.lair.x, 0.06, a.lair.z);
      shadow.scale.setScalar(2 + 5 * shadowK);
      shadow.material.opacity = 0.55 * shadowK;
      head.position.set(a.lair.x, -4.5 + 4.8 * e + 0.12 * Math.sin(t * 2), a.lair.z); // yeux juste au ras de l'eau
      head.rotation.y = Math.atan2(p.x - a.lair.x, p.z - a.lair.z) * 0.6;
      head.userData.blink(t);
      arms.forEach((arm, i) => {
        const c = armCurve(i, 1, t);
        arm.update(c.pts, c.normal, e, t);
      });
      if (Math.random() < dt * 10 * up) {
        fx.burst(a.lair.x + (Math.random() - 0.5) * 5, 0.1, a.lair.z + 2 + (Math.random() - 0.5) * 2, '#e8f7ff', 2);
      }

      if (a.phase === 'warn') {
        main.group.visible = false;
        if (p.dead >= 0) { a.phase = 'leave'; a.t0 = t; return; }
        if (k >= WARN) { a.phase = 'reach'; a.t0 = t; main.group.visible = true; }
        return;
      }

      if (a.phase === 'reach') {
        const g = Math.min(1, k / REACH);
        const c = mainCurve(a, center, t);
        main.update(c.pts, c.normal, 1 - (1 - g) ** 2.2, t);
        if (g >= 1) {
          fx.burst(center.x, center.y + 0.6, center.z, '#ffffff', 8);
          a.grabAt = center.clone();
          if (players.eliminate(p, 0, 0, 'held')) {
            a.phase = 'drag';
            toasts.show('🐙', `{${p.name}} a été emporté par le kraken !`, '#d08cff');
          } else {
            a.phase = 'back'; // le bouclier a tenu
          }
          a.t0 = t;
        }
      } else if (a.phase === 'drag') {
        // La cible est soulevée puis entraînée dans la mer, là où sort le tentacule
        const u = Math.min(1, k / DRAG), s = u * u * (3 - 2 * u);
        const dest = a.arm.clone().setY(-2.5);
        const c = a.grabAt.clone().lerp(dest, s);
        c.y = a.grabAt.y + (dest.y - a.grabAt.y) * s + 4 * Math.sin(s * Math.PI);
        const cv = mainCurve(a, c, t);
        main.update(cv.pts, cv.normal, 1, t);
        p.hx = c.x; p.hy = c.y - 0.55 * scale; p.hz = c.z;
        if (u >= 1) { fx.burst(a.arm.x, 0.2, a.arm.z, '#e8f7ff', 12); a.phase = 'leave'; a.t0 = t; main.group.visible = false; }
      } else if (a.phase === 'back') {
        const u = Math.min(1, k / BACK);
        const c = mainCurve(a, a.grabAt, t);
        main.update(c.pts, c.normal, 1 - u, t);
        if (u >= 1) { a.phase = 'leave'; a.t0 = t; main.group.visible = false; }
      } else if (a.phase === 'leave') {
        if (k >= LEAVE) finish();
      }
    },
  };
}

// ---------- Tentacule : tube effilé, dos violet sombre, intérieur rose, ventouses en relief ----------
// size = épaisseur relative ; rings = finesse le long du tentacule
function makeTentacle(size, rings) {
  const SIDES = 16;
  const n = rings * SIDES;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = [];
  const back = new THREE.Color('#5b1a6e'), flank = new THREE.Color('#a03a9e'), belly = new THREE.Color('#ffb3cf');
  const c = new THREE.Color();
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < SIDES; j++) {
      const s = Math.sin((j / SIDES) * Math.PI * 2); // +1 = intérieur (côté +B), -1 = dos
      c.copy(flank).lerp(back, Math.max(0, -s) ** 0.8).lerp(belly, Math.max(0, s) ** 2.5 * 0.85);
      c.toArray(col, (i * SIDES + j) * 3);
      if (i < rings - 1) {
        const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES);
        idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const tube = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }));
  tube.castShadow = true;
  tube.frustumCulled = false;

  // Ventouses : petits disques bombés, une tous les 3 anneaux, sur la face intérieure
  const STEP = 3;
  const suckerGeo = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  suckerGeo.scale(1, 0.45, 1);
  const suckers = new THREE.InstancedMesh(suckerGeo,
    new THREE.MeshStandardMaterial({ color: '#f59bc0', roughness: 0.35 }), Math.ceil(rings / STEP));
  suckers.frustumCulled = false;
  const group = new THREE.Group();
  group.name = 'kraken';
  group.add(tube, suckers);

  const curve = new THREE.CatmullRomCurve3([], false, 'centripetal');
  const P = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  return {
    group,
    // pts = points de la courbe ; normal = vecteur horizontal perpendiculaire au plan du tentacule ;
    // grow = part du tentacule sortie de l'eau (0..1)
    update(pts, normal, grow, t) {
      group.visible = grow > 0.001;
      if (!group.visible) return;
      curve.points = pts;
      curve.updateArcLengths();
      let ns = 0;
      N.copy(normal);
      for (let i = 0; i < rings; i++) {
        const s = i / (rings - 1);
        const u = Math.max(0.0005, s * grow);
        curve.getPointAt(u, P);
        curve.getTangentAt(u, T);
        // Repère transporté d'un anneau à l'autre (pas de torsion, même dans la spirale) :
        // N = N précédent rendu perpendiculaire à la nouvelle tangente
        const nx = N.x, ny = N.y, nz = N.z;
        N.addScaledVector(T, -N.dot(T));
        if (N.lengthSq() < 1e-6) N.set(nx, ny, nz); else N.normalize();
        B.crossVectors(T, N).normalize();
        // Ondulation légère (plus forte vers le bout), épaisseur qui diminue jusqu'à la pointe
        P.addScaledVector(N, 0.15 * Math.sin(s * 7 - t * 4) * s * size);
        const r = size * (0.95 * (1 - s) ** 1.1 + 0.07) * (1 + 0.05 * Math.sin(s * 30 - t * 6));
        for (let j = 0; j < SIDES; j++) {
          const ang = (j / SIDES) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
          pos[(i * SIDES + j) * 3] = P.x + (N.x * ca + B.x * sa) * r;
          pos[(i * SIDES + j) * 3 + 1] = P.y + (N.y * ca + B.y * sa) * r;
          pos[(i * SIDES + j) * 3 + 2] = P.z + (N.z * ca + B.z * sa) * r;
        }
        if (i % STEP === 1 && s < 0.93) {
          q.setFromUnitVectors(Y, B);
          sc.set(r * 0.3, r * 0.3, r * 0.3);
          m.compose(P.clone().addScaledVector(B, r * 0.86), q, sc);
          suckers.setMatrixAt(ns++, m);
        }
      }
      suckers.count = ns;
      suckers.instanceMatrix.needsUpdate = true;
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}

// ---------- Tête : manteau bombé incliné vers l'arrière, gros yeux jaunes à pupille fendue ----------
function makeHead() {
  const g = new THREE.Group();
  g.name = 'kraken_tete';
  // Manteau : dégradé du dos sombre vers le devant plus clair, quelques taches
  const geo = new THREE.SphereGeometry(1, 48, 32);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const dark = new THREE.Color('#4a1259'), light = new THREE.Color('#b0469f'), spot = new THREE.Color('#3a0d47');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    c.copy(light).lerp(dark, THREE.MathUtils.smoothstep(-z + y * 0.5, -0.6, 0.9));
    const spots = Math.sin(x * 9) * Math.sin(y * 8 + 1) * Math.sin(z * 7 + 2);
    if (spots > 0.6) c.lerp(spot, 0.25); // taches discrètes
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mantle = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
  mantle.scale.set(2.3, 2.4, 2.1);
  mantle.position.set(0, 1.2, -0.6);
  mantle.rotation.x = -0.45;
  mantle.castShadow = true;
  g.add(mantle);

  // Yeux : globe jaune lumineux, pupille noire fendue à l'horizontale, paupière lourde
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#ffd23a', emissive: '#ff9a1a', emissiveIntensity: 0.35, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#0d0410', roughness: 0.2 });
  const lidMat = new THREE.MeshStandardMaterial({ color: '#5b1a6e', roughness: 0.4 });
  const lids = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 16), eyeMat);
    eye.position.set(sx * 1.05, 0.95, 1.75); // yeux bien sortis du manteau, au-dessus de l eau
    eye.scale.setScalar(1.25);
    eye.rotation.x = -0.6; // regard levé vers la caméra plongeante
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), pupilMat);
    pupil.scale.set(0.13, 0.4, 0.2); // pupille fendue verticale : regard menaçant
    pupil.position.set(0, -0.02, 0.5);
    eye.add(pupil);
    // Paupière : demi-sphère qui couvre le haut de l'œil, inclinée (air méchant)
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.68, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat);
    lid.rotation.set(-0.95, 0, sx * -0.6); // basculée vers l arrière : on voit l œil depuis la caméra plongeante
    eye.add(lid);
    lids.push(lid);
    g.add(eye);
  }
  // Clignement de temps en temps (la paupière descend)
  g.userData.blink = (t) => {
    const b = (t % 3.7) < 0.14 ? 1 : 0;
    for (const lid of lids) lid.rotation.x = -0.95 + b * 2.1;
  };
  return g;
}

// ---------- Ombre sombre sous la surface : annonce l'arrivée du kraken ----------
function makeShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(20,4,30,1)');
  grad.addColorStop(0.55, 'rgba(25,6,40,0.75)');
  grad.addColorStop(1, 'rgba(25,6,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(1, 1, 1);
  mesh.renderOrder = 1;
  return mesh;
}
