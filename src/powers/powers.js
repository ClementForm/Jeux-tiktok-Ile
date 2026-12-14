// Pouvoirs achetés avec les cadeaux TikTok (palier de prix -> pouvoir : CONFIG.gifts) :
//   petit  = noix de coco : tombe sur un autre joueur au hasard et l'assomme (voir coconut.js)
//   moyen  = bouclier : bulle autour du perso, absorbe la prochaine élimination (quelle qu'elle soit)
//   gros   = requin   : vise un joueur au hasard (jamais celui qui offre, ni le n°1 du classement EN VIE),
//                       qui se fige de peur. L'aileron arrive dans la mer, le requin jaillit de l'eau,
//                       retombe gueule ouverte sur sa cible, la croque, fait demi-tour et replonge avec elle.
//                       Seul un bouclier la sauve.
//   énorme = kraken   : un tentacule attrape le n°1 du classement EN VIE (voir kraken.js)
// Celui qui offre un cadeau sans être sur l'île y apparaît d'abord.
// Le requin est modélisé dans Blender (public/models/requin.glb, voir tools/blender/build_models.py).
// Faits en code (kraken, noix de coco, bulle) : à remplacer plus tard par des .glb Blender.
import * as THREE from 'three';
import { heightAt, islandDist } from '../world/island.js';
import { loadModel } from '../world/models.js';
import { CONFIG } from '../config.js';
import { createCoconuts } from './coconut.js';
import { createKraken } from './kraken.js';

const SHARK_SCALE = 1.7;  // le modèle fait 2,8 de long : ≈ 4,8 unités en jeu, bien lisible sur un téléphone
const SWIM = 0.1;         // dans l'eau, seul ce qui dépasse y > 0,1 (repère du modèle) sort : dos, yeux, aileron
const HEAD = 0.8;         // distance entre le centre du corps et la tête (repère du modèle)
const BELLY = 0.38;       // du ventre au centre du corps (repère du modèle) : posé à plat sur le sable
const SHORE = 1.15;       // point de saut, un peu au large du rivage (islandDist : 1 = bord de l'île)
const TURN = 0.45;        // demi-tour sur la plage, la proie dans la gueule (s)
const MOUTH = new THREE.Vector3(0, -0.2, 1.08); // bout des mâchoires (repère du modèle) : la proie dépasse de la gueule

export function createPowers({ scene, players, toasts, banner }) {
  const { max, scale } = CONFIG.player;
  const fx = createPuffs(scene);
  const coconuts = createCoconuts({ scene, players, toasts, fx });
  const kraken = createKraken({ scene, players, toasts, banner, fx });

  // --- Bulles (bouclier) : une InstancedMesh pour tous les joueurs ---
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 32, 16), bubbleMaterial(), max);
  bubbles.count = 0;
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 2;
  scene.add(bubbles);

  // --- Requin (chargé en arrière-plan ; les requins offerts attendent dans la file) ---
  let shark = null;
  loadModel('requin').then((model) => {
    shark = setupShark(model);
    scene.add(shark.root);
  });
  const queue = [];   // requins en attente : [pseudo de celui qui offre]
  let hunt = null;    // attaque en cours
  const v = new THREE.Vector3();

  // Le bouclier a sauvé un joueur : la bulle éclate, petite annonce
  players.setOnSaved((p) => {
    fx.burst(p.x, p.y + 0.5 * scale, p.z, '#8ff3ff', 8);
    toasts.show('🛡️', `Le bouclier de {${p.name}} a tenu !`, '#7fe9ff');
  });

  // Cadeau reçu : size = 'small' | 'medium' | 'big' | 'huge' ; le pouvoir déclenché est dans CONFIG.gifts
  function gift(name, size) {
    const action = CONFIG.gifts[size]?.action;
    if (!action) return;
    const p = players.get(name) || players.spawn(name);
    if (action === 'coconut') return coconuts.drop(name);
    if (action === 'shark') return void queue.push(name);
    if (action === 'kraken') return kraken.send(name);
    if (!p || p.dead >= 0) return; // pas de place sur l'île, ou vient d'être éliminé
    p.shield = true;
    p.shieldAt = null; // l'animation d'apparition démarre à la prochaine image
    toasts.show('🛡️', `{${name}} a un bouclier !`, '#7fe9ff');
  }

  // Lance le requin suivant de la file : cible = un joueur au hasard, jamais celui qui offre,
  // ni le n°1 du classement EN VIE (le n°1 se paie plus cher) sauf s'il est le seul possible
  function startHunt(t) {
    const from = queue.shift();
    const others = players.alive().filter((p) => p.name !== from)
      .sort((a, b) => players.survival(b) - players.survival(a));
    const pool = others.length > 1 ? others.slice(1) : others;
    const target = pool[Math.floor(Math.random() * pool.length)];
    if (!target) return;
    // Point de saut : dans la mer du coin bas-droit de l'écran, la seule bien dégagée (en bas, le milieu
    // est caché par les annonces, le coin gauche par l'annonce et le panneau du simulateur, les côtés par
    // les palmiers) : entre 26° et 40° autour de l'axe de la caméra. On prend le plus proche de la cible,
    // en préférant un saut de biais (la gueule se voit de profil) à un saut droit vers le fond de l'écran.
    let best = null;
    for (let deg = 26; deg <= 40; deg += 2) {
      const a = THREE.MathUtils.degToRad(deg), ox = Math.sin(a), oz = Math.cos(a);
      const k = SHORE / islandDist(ox, oz); // islandDist est proportionnelle à la distance au centre
      const x = ox * k, z = oz * k, d = Math.hypot(target.x - x, target.z - z);
      const cost = d * (1 + 0.6 * ((target.z - z) / d) ** 2);
      if (!best || cost < best.cost) best = { x, z, ox, oz, cost };
    }
    const { x, z, ox, oz } = best, S = SHARK_SCALE;
    const d = Math.hypot(target.x - x, target.z - z), lx = (target.x - x) / d, lz = (target.z - z) / d;
    hunt = {
      target, from, phase: 'swim', t0: t, dur: CONFIG.shark.approach, eaten: false, splashed: false,
      // Approche : l'aileron arrive du large et vire pour finir face à sa cible
      p0: new THREE.Vector3(x + 2.4 * ox, 0, z + 2.4 * oz),
      p1: new THREE.Vector3(x - 1.6 * lx, 0, z - 1.6 * lz),
      w: new THREE.Vector3(x, -SWIM * S, z),                       // départ du saut
      dive: new THREE.Vector3(x + 0.6 * ox, -2 * S, z + 0.6 * oz), // replonge un peu plus au large
      a: new THREE.Vector3(), b: new THREE.Vector3(), height: 0,  // saut en cours : arc de a à b
      yaw: 0, yaw0: 0, yaw1: 0,
    };
    // La cible se fige de peur jusqu'à la morsure : bras en l'air, face à la mer
    target.fear = true;
    target.stunUntil = t + 99;
    target.yaw = Math.atan2(x - target.x, z - target.z);
    toasts.show('🦈', `{${from}} lâche un requin sur {${target.name}} !`, '#ff6b6b');
  }

  // Saut en arc de la position actuelle jusqu'à b (plus haut et plus long si c'est loin) ;
  // lift < 1 : saut plus bas et plus court
  function jump(h, t, b, phase, lift) {
    h.phase = phase;
    h.t0 = t;
    h.a.copy(shark.root.position);
    h.b.copy(b);
    const d = Math.hypot(b.x - h.a.x, b.z - h.a.z);
    h.height = lift * Math.min(6, 2 + 0.28 * d);
    h.dur = (0.75 + 0.04 * d) * (0.4 + 0.6 * lift);
    h.yaw0 = h.yaw;
    h.yaw1 = Math.atan2(b.x - h.a.x, b.z - h.a.z);
  }

  // Bout des mâchoires dans la scène (dans v)
  function mouth() {
    shark.root.updateMatrixWorld();
    return shark.root.localToWorld(v.copy(MOUTH));
  }

  function updateHunt(t, dt) {
    if (!hunt) { if (queue.length && shark) startHunt(t); return; }
    const h = hunt, p = h.target, S = SHARK_SCALE, root = shark.root;
    const k = Math.min(1, (t - h.t0) / h.dur);
    const ease = THREE.MathUtils.smoothstep;
    root.visible = true;

    if (h.phase === 'swim') {
      // La cible a disparu autrement (catastrophe) : le requin replonge sans sauter
      if (p.dead >= 0) { h.phase = 'sink'; h.t0 = t; h.dur = 0.6; return; }
      // Nage le long d'une courbe de p0 à w ; sort de l'eau au début (l'aileron d'abord)
      const u = 1 - k;
      const x = u * u * h.p0.x + 2 * u * k * h.p1.x + k * k * h.w.x;
      const z = u * u * h.p0.z + 2 * u * k * h.p1.z + k * k * h.w.z;
      h.yaw = Math.atan2(u * (h.p1.x - h.p0.x) + k * (h.w.x - h.p1.x), u * (h.p1.z - h.p0.z) + k * (h.w.z - h.p1.z));
      const rise = ease(t - h.t0, 0, 0.6);
      root.position.set(x, -S * (SWIM + 0.7 * (1 - rise)) + 0.04 * Math.sin(t * 9), z);
      root.rotation.set(-0.04 + 0.03 * Math.sin(t * 4.5), h.yaw, 0.05 * Math.sin(t * 6));
      shark.bend.value = 0.25 * Math.sin(t * 10);
      shark.jaw.rotation.x = 0.1 + 0.08 * Math.sin(t * 5);
      fx.trail(x + Math.sin(h.yaw) * HEAD * S, 0.05, z + Math.cos(h.yaw) * HEAD * S, dt); // écume devant l'aileron
      if (k >= 1) {
        // Jaillit de l'eau : retombera le corps à plat, le bout des mâchoires sur la cible
        const dx = p.x - root.position.x, dz = p.z - root.position.z, d = Math.hypot(dx, dz) || 1;
        v.set(p.x - (dx / d) * MOUTH.z * S, 0, p.z - (dz / d) * MOUTH.z * S);
        v.y = groundAt(v.x, v.z) + BELLY * S;
        jump(h, t, v, 'leap', 1);
        fx.burst(root.position.x, 0.15, root.position.z, '#ffffff', 16); // gerbe d'eau
      }
      return;
    }

    if (h.phase === 'sink') {
      root.position.y -= dt * 2.5;
      if (k >= 1) { hunt = null; root.visible = false; }
      return;
    }

    if (h.phase === 'turn') {
      // Demi-tour sur le sable en se tortillant, la proie dans la gueule
      h.yaw = lerpAngle(h.yaw0, h.yaw1, ease(k, 0, 1));
      root.position.set(h.b.x, h.b.y + 0.35 * Math.sin(k * Math.PI), h.b.z);
      root.rotation.set(0, h.yaw, 0.2 * Math.sin(k * Math.PI * 2));
      shark.bend.value = 0.45 * Math.sin(t * 20);
      shark.jaw.rotation.x = h.eaten ? 0.22 + 0.05 * Math.sin(t * 28) : 0.1;
      if (h.eaten) { mouth(); p.hx = v.x; p.hy = v.y - 0.4 * scale; p.hz = v.z; }
      if (k >= 1) jump(h, t, h.dive, 'back', 0.6);
      return;
    }

    // Saut ('leap' : de la mer vers la cible ; 'back' : de la plage vers la mer, avec la proie)
    root.position.lerpVectors(h.a, h.b, k);
    root.position.y += 4 * h.height * k * (1 - k);
    // Nez dans le sens de l'arc : en l'air en montant, vers le bas en descendant ;
    // à l'aller, il retombe à plat sur sa cible
    let pitch = Math.atan2(h.b.y - h.a.y + 4 * h.height * (1 - 2 * k), Math.hypot(h.b.x - h.a.x, h.b.z - h.a.z));
    pitch *= ease(k, 0, 0.12);
    if (h.phase === 'leap') pitch *= 1 - ease(k, 0.7, 1);
    h.yaw = lerpAngle(h.yaw0, h.yaw1, ease(k, 0, 0.25));
    root.rotation.set(-pitch, h.yaw, 0);
    shark.bend.value = 0.35 * Math.sin(t * 16);

    if (h.phase === 'leap') {
      shark.jaw.rotation.x = 0.1 + 0.75 * ease(k, 0, 0.2); // gueule grande ouverte
      if (k < 1) return;
      // Retombe sur sa cible : clac ! (un bouclier encaisse la morsure)
      mouth();
      fx.burst(v.x, v.y, v.z, '#ffffff', 8);
      fx.burst(h.b.x, groundAt(h.b.x, h.b.z) + 0.2, h.b.z, '#e9d3a0', 14);
      if (p.dead < 0) {
        h.eaten = players.eliminate(p, 0, 0, 'held');
        if (h.eaten) {
          p.hx = v.x; p.hy = v.y - 0.4 * scale; p.hz = v.z;
          toasts.show('🦈', `{${p.name}} s'est fait croquer !`, '#ff6b6b');
        }
      }
      p.fear = false;
      p.stunUntil = 0;
      h.phase = 'turn';
      h.t0 = t;
      h.dur = TURN;
      h.yaw0 = h.yaw;
      h.yaw1 = Math.atan2(h.dive.x - h.b.x, h.dive.z - h.b.z);
      return;
    }

    // Retour : la proie dans la gueule, plongeon dans une gerbe d'eau
    shark.jaw.rotation.x = h.eaten ? 0.22 + 0.05 * Math.sin(t * 28) : 0.1;
    mouth();
    if (h.eaten) { p.hx = v.x; p.hy = v.y - 0.4 * scale; p.hz = v.z; }
    if (!h.splashed && k > 0.4 && v.y < 0.2) {
      h.splashed = true;
      fx.burst(v.x, 0.15, v.z, '#ffffff', 18);
    }
    if (k >= 1) { hunt = null; root.visible = false; }
  }

  // Position de la bulle de chaque joueur protégé
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  function update(t, dt) {
    updateHunt(t, dt);
    coconuts.update(t, dt);
    kraken.update(t, dt);
    let nb = 0;
    for (const p of players.list) {
      if (p.dead >= 0) continue;
      if (p.shield) {
        // Bulle qui « pop » à l'arrivée puis respire doucement
        if (p.shieldAt == null) p.shieldAt = t;
        const age = t - p.shieldAt;
        const pop = age < 0.35 ? Math.sin((age / 0.35) * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) : 1;
        const k = scale * pop * (1 + 0.04 * Math.sin(t * 4 + p.phase));
        pos.set(p.x, p.y + 0.42 * scale, p.z);
        m.compose(pos, q.identity(), s.set(k, k * 1.05, k));
        bubbles.setMatrixAt(nb++, m);
      }
    }
    bubbles.count = nb;
    bubbles.instanceMatrix.needsUpdate = true;
    fx.update(dt);
  }

  return { gift, update };
}

// Hauteur du sol (ou de la mer, hors de l'île)
function groundAt(x, z) {
  return Math.max(0, heightAt(x, z));
}

// Angle entre a et b (k de 0 à 1), en tournant par le plus court chemin
function lerpAngle(a, b, k) {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}

// ---------- Bulle : transparente au centre, lumineuse sur les bords (effet de savon) ----------
function bubbleMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: '#9ff6ff', emissive: '#3fd8ff', emissiveIntensity: 0.25, roughness: 0.08, metalness: 0,
    transparent: true, depthWrite: false,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float fres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
      outgoingLight += vec3(0.35, 0.95, 1.0) * fres * 0.9;
      diffuseColor.a = 0.1 + 0.7 * fres;
      #include <opaque_fragment>`);
  };
  return mat;
}

// ---------- Requin : modèle Blender (nez vers +Z), habillé pour le jeu ----------
// 'corps' : la queue et l'arrière du corps ondulent (déformation dans le shader, réglée par bend) ;
// 'machoire' : pivot sur la charnière, s'ouvre en tournant autour de X.
function setupShark(model) {
  const bend = { value: 0 };
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = bend;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBend;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tailK = smoothstep(0.2, -1.7, position.z);
        transformed.x += uBend * tailK * tailK;`);
  };
  const jawSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
  const jaw = model.getObjectByName('machoire');
  model.getObjectByName('corps').traverse((o) => { if (o.isMesh) o.material = skin; });
  jaw.traverse((o) => { if (o.isMesh) o.material = jawSkin; });
  const root = new THREE.Group();
  root.name = 'requin_jeu';
  root.add(model);
  root.scale.setScalar(SHARK_SCALE);
  root.rotation.order = 'YXZ'; // d'abord tourné vers sa cible (Y), puis cabré nez en l'air (X)
  root.visible = false;
  return { root, jaw, bend };
}

// ---------- Particules : bouffées de sable, éclats de bulle (grosses et peu nombreuses) ----------
function createPuffs(scene) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);

  const pool = [];
  for (let i = 0; i < 60; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.visible = false;
    sp.userData = { age: 0, life: 1, vx: 0, vy: 0, vz: 0, size: 1 };
    scene.add(sp);
    pool.push(sp);
  }
  let next = 0, acc = 0;
  function spawn(x, y, z, color, vx, vy, vz, life, size) {
    const sp = pool[next];
    next = (next + 1) % pool.length;
    Object.assign(sp.userData, { age: 0, life, vx, vy, vz, size });
    sp.position.set(x, y, z);
    sp.material.color.set(color);
    sp.visible = true;
  }
  return {
    // Gerbe : n bouffées projetées tout autour
    burst(x, y, z, color, n) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 2;
        spawn(x, y, z, color, Math.cos(a) * v, 2 + Math.random() * 2.5, Math.sin(a) * v, 0.6 + Math.random() * 0.3, 0.55);
      }
    },
    // Écume soulevée par la tête du requin qui fend l'eau
    trail(x, y, z, dt) {
      acc += dt * 16;
      while (acc > 1) {
        acc--;
        spawn(x, y + 0.1, z, '#ffffff', (Math.random() - 0.5) * 1.4, 1 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4, 0.6, 0.65);
      }
    },
    update(dt) {
      for (const sp of pool) {
        if (!sp.visible) continue;
        const d = sp.userData;
        d.age += dt;
        const k = d.age / d.life;
        if (k >= 1) { sp.visible = false; continue; }
        d.vy -= 6 * dt;
        sp.position.x += d.vx * dt;
        sp.position.y += d.vy * dt;
        sp.position.z += d.vz * dt;
        sp.scale.setScalar(d.size * (0.7 + 0.8 * k));
        sp.material.opacity = 1 - k;
      }
    },
  };
}
