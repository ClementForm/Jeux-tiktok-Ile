// Noix de coco (cadeau moyen) : tombe du ciel sur un autre joueur au hasard et l'assomme
// CONFIG.coconutStun secondes (il ne bouge plus et ne peut plus fuir une catastrophe).
// Des étoiles tournent au-dessus de sa tête tant qu'il est sonné. Un bouclier la fait rebondir.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const FALL = 0.7;       // durée de la chute (s)
const DROP = 11;        // hauteur de départ au-dessus de la tête
const BOUNCE = 0.9;     // durée du rebond après le choc (s)

export function createCoconuts({ scene, players, toasts, fx }) {
  const { scale } = CONFIG.player;
  const geo = new THREE.SphereGeometry(0.3, 24, 16);
  geo.scale(1, 1.15, 1);
  const mat = new THREE.MeshStandardMaterial({ color: '#7a4a24', roughness: 0.85 });
  const live = []; // noix en vol : { mesh, target, from, t0, phase, vx, vy, vz }
  const pool = [];
  const head = (p) => p.y + 1.05 * scale;

  // Étoiles « sonné » : 3 par joueur assommé, sprites partagés
  const starMat = new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false, toneMapped: false });
  const stars = [];
  for (let i = 0; i < 30; i++) {
    const s = new THREE.Sprite(starMat);
    s.scale.setScalar(0.32);
    s.visible = false;
    scene.add(s);
    stars.push(s);
  }

  function mesh() {
    const m = pool.pop() || new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.visible = true;
    scene.add(m);
    return m;
  }

  return {
    // Lance une noix de coco offerte par « from » sur un autre joueur en vie, au hasard
    drop(from) {
      const others = players.alive().filter((p) => p.name !== from);
      const target = others[Math.floor(Math.random() * others.length)];
      if (!target) return;
      live.push({ mesh: mesh(), target, from, t0: null, phase: 'fall', vx: 0, vy: 0, vz: 0 });
    },

    update(t, dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const c = live[i], p = c.target;
        if (c.t0 === null) c.t0 = t;
        const k = (t - c.t0) / (c.phase === 'fall' ? FALL : BOUNCE);
        if (c.phase === 'fall') {
          // Tombe en accélérant, en suivant la cible (elle ne peut pas l'esquiver)
          c.mesh.position.set(p.x, head(p) + DROP * (1 - k * k), p.z);
          c.mesh.rotation.x += dt * 8;
          if (k >= 1) {
            c.phase = 'bounce';
            c.t0 = t;
            const a = Math.random() * Math.PI * 2;
            c.vx = Math.cos(a) * 2; c.vz = Math.sin(a) * 2; c.vy = 4;
            fx.burst(p.x, head(p), p.z, '#ffffff', 5);
            if (p.dead >= 0) continue;
            if (p.shield) {
              toasts.show('🥥', `La noix de coco rebondit sur la bulle de {${p.name}} !`, '#7fe9ff');
            } else {
              p.stunUntil = t + CONFIG.coconutStun;
              toasts.show('🥥', `{${c.from}} assomme {${p.name}} !`, '#ffb46b');
            }
          }
        } else {
          // Rebond : part en cloche, rétrécit et disparaît
          c.vy -= 14 * dt;
          c.mesh.position.x += c.vx * dt;
          c.mesh.position.y += c.vy * dt;
          c.mesh.position.z += c.vz * dt;
          c.mesh.rotation.z += dt * 10;
          c.mesh.scale.setScalar(Math.max(0.01, 1 - k * k));
          if (k >= 1) {
            c.mesh.visible = false;
            c.mesh.scale.setScalar(1);
            scene.remove(c.mesh);
            pool.push(c.mesh);
            live.splice(i, 1);
          }
        }
      }

      // Étoiles qui tournent au-dessus de la tête des joueurs assommés (pas ceux figés par le kraken)
      let n = 0;
      for (const p of players.list) {
        if (p.dead >= 0 || p.fear || !(p.stunUntil > t)) continue;
        for (let j = 0; j < 3 && n < stars.length; j++, n++) {
          const a = t * 5 + (j * Math.PI * 2) / 3;
          const s = stars[n];
          s.visible = true;
          s.position.set(p.x + Math.cos(a) * 0.38, head(p) + 0.12 + 0.06 * Math.sin(a * 2), p.z + Math.sin(a) * 0.38);
        }
      }
      for (; n < stars.length; n++) stars[n].visible = false;
    },
  };
}

// Étoile jaune à contour sombre (dessinée dans un canvas)
function starTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 12 : 28, a = -Math.PI / 2 + (i * Math.PI) / 5;
    g[i ? 'lineTo' : 'moveTo'](32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 6;
  g.strokeStyle = '#2a1004';
  g.stroke();
  g.fillStyle = '#ffd84a';
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
