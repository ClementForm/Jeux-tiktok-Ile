// Végétation détaillée des films de jungle : arbres couverts de vraies touffes de feuilles, herbes, feuilles mortes, galets.
// Tout est instancié (un seul dessin par espèce), les feuilles bougent au vent et laissent passer la lumière.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

export const WIND = { value: 0 };       // temps, partagé par toutes les feuilles

// Fusionne les morceaux d'un modèle en une seule géométrie (position, normale, couleur)
export function mergeModel(model, keep = () => true) {
  model.updateMatrixWorld(true);
  const parts = [];
  model.traverse((o) => {
    if (!o.isMesh || !keep(o)) return;
    const src = o.geometry, g = new THREE.BufferGeometry(), n = src.attributes.position.count, col = new Float32Array(n * 3).fill(1);
    if (src.attributes.color) for (let i = 0; i < n; i++) col.set([src.attributes.color.getX(i), src.attributes.color.getY(i), src.attributes.color.getZ(i)], i * 3);
    g.setAttribute('position', src.attributes.position.clone()); g.setAttribute('normal', src.attributes.normal.clone());
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(o.matrixWorld);
    parts.push(src.index ? g.toNonIndexed() : g);
  });
  return parts.length ? mergeGeometries(parts) : null;
}

// Une feuille pointue dessinée dans un canvas (dégradé + nervure) : base en (0, 0), pointe vers le haut
function leaf(x, L, W, a, b, rib) {
  const g = x.createLinearGradient(-W, 0, W, 0);
  g.addColorStop(0, a); g.addColorStop(0.49, b); g.addColorStop(0.51, a); g.addColorStop(1, b);
  x.fillStyle = g;
  x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(W * 1.25, -L * 0.25, W, -L * 0.7, 0, -L); x.bezierCurveTo(-W, -L * 0.7, -W * 1.25, -L * 0.25, 0, 0); x.fill();
  x.strokeStyle = rib; x.lineWidth = Math.max(1, W * 0.12); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -L * 0.94); x.stroke();
}
function canvasTexture(S, draw, color = true) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  draw(c.getContext('2d'), S);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const grey = (v) => `rgb(${v},${v},${Math.round(v * 0.92)})`;

// Touffe de feuilles (en gris : la teinte vient de l'arbre)
function clusterTexture(rnd) {
  return canvasTexture(512, (x, S) => {
    x.translate(S / 2, S / 2);
    for (let k = 0; k < 46; k++) {
      const r = (1 - k / 46) * S * 0.27, a = rnd() * 6.283, v = 135 + (k / 46) * 75 + rnd() * 40;
      x.save(); x.translate(Math.cos(a) * r, Math.sin(a) * r); x.rotate(a + Math.PI / 2 + (rnd() - 0.5) * 1.1);
      leaf(x, S * (0.15 + rnd() * 0.07), S * (0.035 + rnd() * 0.014), grey(v * 0.86), grey(v), grey(Math.min(255, v * 1.12)));
      x.restore();
    }
  });
}
function tuftTexture(rnd) {
  return canvasTexture(256, (x, S) => {
    for (let k = 0; k < 26; k++) {
      const v = 120 + rnd() * 120;
      x.save(); x.translate(S * (0.5 + (rnd() - 0.5) * 0.28), S); x.rotate((rnd() - 0.5) * 1.7);
      leaf(x, S * (0.45 + rnd() * 0.45), S * (0.022 + rnd() * 0.03), grey(v * 0.8), grey(v), grey(v * 1.1));
      x.restore();
    }
  });
}

// Matière de feuillage : normale de la couronne (pas de facettes), vent, lumière qui traverse la feuille
function leafMaterial({ map, sway = 0.12, glow = 0.35, alphaTest = 0.42 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, alphaTest: map ? alphaTest : 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWind = WIND;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind; varying float vUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp0 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp0 = instanceMatrix * wp0;
        #endif
        float ph = wp0.x * 0.55 + wp0.z * 0.45 + position.y * 0.8;
        float amp = ${sway.toFixed(3)} * smoothstep(0.0, 1.0, position.y);
        transformed.x += amp * (sin(uWind * 1.3 + ph) + 0.45 * sin(uWind * 3.1 + ph * 2.3));
        transformed.z += amp * 0.7 * sin(uWind * 1.7 + ph * 1.4);`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUp = normalize(objectNormal).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.15, 0.45) * ${glow.toFixed(3)} * (0.35 + 0.65 * smoothstep(0.3, -0.8, vUp));`);
  };
  return m;
}

// Quads posés sur la surface de la couronne : le feuillage garde la forme de l'arbre mais avec un vrai contour de feuilles
function crownCards(crown, count, size, rnd) {
  const mesh = new THREE.Mesh(crown, new THREE.MeshBasicMaterial());
  const sampler = new MeshSurfaceSampler(mesh).setRandomGenerator(rnd).build();
  const P = [], N = [], U = [], C = [], I = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), face = new THREE.Vector3();
  crown.computeBoundingBox();
  const y0 = crown.boundingBox.min.y, h = crown.boundingBox.max.y - y0;
  for (let k = 0; k < count; k++) {
    sampler.sample(p, n, c);
    const s = size * (0.7 + rnd() * 0.65), b = P.length / 3;
    face.copy(n).add(v.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.5)).normalize();
    q.setFromUnitVectors(v.set(0, 0, 1), face);
    const spin = new THREE.Quaternion().setFromEuler(e.set(0, 0, rnd() * 6.283));
    q.multiply(spin);
    const tint = (0.72 + rnd() * 0.6) * (0.62 + 0.6 * (p.y - y0) / h), warm = rnd() * 0.16;     // dessous plus sombre, tons variés
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set(i * s / 2, j * s / 2, 0.12 * s * (1 - Math.abs(i * j) * 2)).applyQuaternion(q);
      P.push(p.x + v.x + n.x * 0.1, p.y + v.y + n.y * 0.1, p.z + v.z + n.z * 0.1);
      const l = v.multiplyScalar(0.55 / s).add(n).normalize();
      N.push(l.x, l.y, l.z); U.push((i + 1) / 2, (j + 1) / 2);
      C.push(c.r * tint * (1.25 + warm * 2), c.g * tint * 1.3, c.b * tint * (1.15 - warm));
    }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}

function instanced(group, geo, mat, matrices, { shadow = true, noAO = false, tint = null } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((x, i) => { m.setMatrixAt(i, x); if (tint) m.setColorAt(i, tint(i)); });
  m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.userData.noAO = noAO;
  group.add(m);
  return m;
}

// places : { modèle: [Matrix4, ...] }
export function plantForest(group, models, places, rnd) {
  const cluster = clusterTexture(rnd), cardMat = leafMaterial({ map: cluster, sway: 0.09, glow: 0.62 });
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  const inner = leafMaterial({ sway: 0.0, glow: 0.4 }); inner.color.set('#86a060');      // fond plus sombre sous les feuilles
  const shade = () => { const v = 0.8 + rnd() * 0.42; return new THREE.Color(v * (0.92 + rnd() * 0.2), v, v * (0.85 + rnd() * 0.2)); };
  for (const m of ['arbre_jungle', 'arbre_jungle2']) {
    const crown = mergeModel(models[m], (o) => o.name.startsWith('Sphere')), rest = mergeModel(models[m], (o) => !o.name.startsWith('Sphere'));
    const colors = places[m].map(shade), tint = (i) => colors[i];
    instanced(group, rest, wood, places[m]);
    instanced(group, crown, inner, places[m], { tint });
    instanced(group, crownCards(crown, m === 'arbre_jungle' ? 1700 : 2200, 1.45, rnd), cardMat, places[m], { noAO: true, tint });
  }
  const plant = leafMaterial({ sway: 0.05, glow: 0.22 });
  for (const m of ['fougere', 'bananier']) { const colors = places[m].map(shade); instanced(group, mergeModel(models[m]), plant, places[m], { tint: (i) => colors[i] }); }
}

// Petites choses au sol : touffes d'herbe, feuilles mortes, galets des berges
export function dressGround(group, { tufts, litter, stones }, rnd) {
  const quad = (w, h, ry, y = 0) => { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2 + y, 0); g.rotateY(ry); return g; };
  const white = (g, r, gg, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([r, gg, b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const tuft = mergeGeometries([quad(0.6, 0.42, 0), quad(0.6, 0.42, 1.05), quad(0.6, 0.42, 2.1)]);
  for (let i = 0; i < tuft.attributes.normal.count; i++) tuft.attributes.normal.setXYZ(i, 0, 1, 0);
  const greens = ['#5f8f35', '#7ba543', '#4b7a35', '#8aa650'].map((c) => new THREE.Color(c));
  instanced(group, white(tuft, 1, 1, 1), leafMaterial({ map: tuftTexture(rnd), sway: 0.05, glow: 0.12, alphaTest: 0.4 }), tufts, { shadow: false, noAO: true, tint: () => greens[(rnd() * 4) | 0] });

  // Feuille morte : petite forme pointue, un peu enroulée
  const lf = new THREE.PlaneGeometry(0.15, 0.3, 4, 6), a = lf.attributes.position;
  for (let i = 0; i < a.count; i++) { const v = a.getY(i) / 0.3 + 0.5, w = Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.06)); const x = a.getX(i) * w; a.setXYZ(i, x, a.getY(i), Math.abs(x) * 0.55 + 0.05 * (v - 0.5) ** 2 * 4); }
  lf.rotateX(-Math.PI / 2); lf.computeVertexNormals();
  const browns = ['#94693c', '#7c5632', '#a67c48', '#664a2e', '#87803f', '#96562f'].map((c) => new THREE.Color(c));
  instanced(group, lf, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), litter, { tint: () => browns[(rnd() * 6) | 0] });

  const st = new THREE.IcosahedronGeometry(0.5, 4), sp = st.attributes.position, v3 = new THREE.Vector3();
  for (let i = 0; i < sp.count; i++) { v3.fromBufferAttribute(sp, i); const k = 1 + 0.16 * Math.sin(v3.x * 5 + 1) * Math.sin(v3.z * 6) + 0.1 * Math.sin(v3.y * 9 + v3.x * 4); sp.setXYZ(i, v3.x * k, v3.y * k * 0.62, v3.z * k); }
  st.computeVertexNormals();
  const greys = ['#6d6a5c', '#57564b', '#7d7766', '#4f5a42'].map((c) => new THREE.Color(c));
  instanced(group, st, new THREE.MeshStandardMaterial({ roughness: 0.55 }), stones, { tint: () => greys[(rnd() * 4) | 0] });
}

// Sol : tapis de feuilles mortes (couleur + relief)
export function floorTextures(rnd) {
  const S = 1024, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const c = mk(), h = mk(), x = c.getContext('2d'), y = h.getContext('2d');
  x.fillStyle = '#8d7f66'; x.fillRect(0, 0, S, S); y.fillStyle = '#303030'; y.fillRect(0, 0, S, S);
  const tones = ['#b39670', '#9c8260', '#c4a67c', '#87745a', '#a39a72', '#ba9a76', '#94805f'];
  for (let i = 0; i < 5200; i++) {
    const px = rnd() * S, py = rnd() * S, a = rnd() * 6.283, L = 16 + rnd() * 20, W = L * (0.2 + rnd() * 0.12), k = i / 5200, t = tones[(rnd() * 7) | 0];
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (px + ox < -50 || px + ox > S + 50 || py + oy < -50 || py + oy > S + 50) continue;      // raccord sans couture
      x.save(); x.translate(px + ox, py + oy); x.rotate(a); x.globalAlpha = 0.35; x.translate(2, 3); leaf(x, L, W, '#3a2f22', '#3a2f22', '#3a2f22');
      x.translate(-2, -3); x.globalAlpha = 0.55 + 0.4 * k; leaf(x, L, W, t, '#a28b68', '#d0b78e'); x.restore();
      const v = Math.round(70 + 150 * k); y.save(); y.translate(px + ox, py + oy); y.rotate(a); leaf(y, L, W, `rgb(${v},${v},${v})`, `rgb(${v + 30},${v + 30},${v + 30})`, `rgb(${v - 30},${v - 30},${v - 30})`); y.restore();
    }
  }
  const map = new THREE.CanvasTexture(c), bump = new THREE.CanvasTexture(h);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26); t.anisotropy = 16; }
  return { map, bump };
}
