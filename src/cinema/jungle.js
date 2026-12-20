// Forêt amazonienne pour les vidéos (histoire de Juliane Koepcke) : l'île est cachée.
// Sol de feuilles mortes, rivière boueuse qui serpente (riverX), grands arbres à contreforts et lianes,
// fougères et bananiers en sous-bois, brume entre les troncs, lumière filtrée par la canopée.
// opts : { clear: [[x, z, r], ...] (clairières pour l'action), mood: 'jour' | 'aube' | 'souvenir' }
import * as THREE from 'three';
import { loadModel } from '../world/models.js';
import { cloudTexture } from './storm.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Ligne médiane de la rivière (elle coule vers -Z) ; largeur ~5
export const riverX = (z) => 5 * Math.sin(z * 0.05) + 1.6 * Math.sin(z * 0.13 + 1);
export const RIVER_W = 2.6;      // demi-largeur de l'eau
export const WATER_Y = -0.18;

// Hauteur du sol : plat, avec le lit de la rivière creusé et de petites bosses
export function groundY(x, z) {
  const d = Math.abs(x - riverX(z));
  const bed = -0.65 * (1 - smooth(RIVER_W - 0.8, RIVER_W + 1.6, d));
  const bumps = 0.12 * Math.sin(x * 0.7) * Math.sin(z * 0.6) + 0.25 * Math.sin(x * 0.11 + z * 0.07) * smooth(RIVER_W + 2, 14, d);
  return bed + bumps;
}
function smooth(a, b, x) { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }

export async function createJungle(scene, opts = {}) {
  const group = new THREE.Group();
  group.name = 'jungle';
  scene.add(group);
  const mood = opts.mood ?? 'jour';

  // --- Ambiance : ciel blanc humide, brume verte entre les arbres, lumière douce
  const sky = scene.getObjectByName('ciel');
  const HOR = new THREE.Color(mood === 'souvenir' ? '#d8c08a' : '#8fa58a');
  sky.material.uniforms.uTop.value.set(mood === 'souvenir' ? '#f2dca0' : '#c9d8c4');
  sky.material.uniforms.uHorizon.value = HOR.clone();
  scene.fog = new THREE.Fog(HOR.clone(), 14, 85);
  scene.environmentIntensity = 0.55;
  let sun = null, hemi = null;
  scene.traverse((o) => { if (o.isDirectionalLight) sun = o; if (o.isHemisphereLight) hemi = o; });
  sun.color.set(mood === 'souvenir' ? '#ffd59a' : '#fff2d0'); sun.intensity = 2.2; sun.position.set(8, 30, 6);
  hemi.color.set('#e2f2d6'); hemi.groundColor.set('#5a4a30'); hemi.intensity = 1.7;
  const sh = sun.shadow.camera; sh.left = -25; sh.right = 25; sh.top = 25; sh.bottom = -25; sh.far = 90; sh.updateProjectionMatrix();

  // --- Sol : feuilles mortes et terre, relief doux, lit de la rivière
  const SIZE = 160, N = 220;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const mud = new THREE.Color('#5a4630'), leaf = new THREE.Color('#6e5a32'), moss = new THREE.Color('#3f5a2a'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i) - 20;
    pos.setZ(i, z);
    const y = groundY(x, z);
    pos.setY(i, y);
    const d = Math.abs(x - riverX(z));
    c.copy(leaf).lerp(moss, 0.5 + 0.5 * Math.sin(x * 0.9 + z * 0.4) * Math.sin(z * 0.7));
    c.lerp(mud, 1 - smooth(RIVER_W, RIVER_W + 2.2, d));                 // berges boueuses
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: floorTexture(), roughness: 0.95 }));
  ground.material.map.repeat.set(40, 40);
  ground.receiveShadow = true;
  group.add(ground);

  // --- Rivière : bande d'eau qui suit le lit, eau brune-verte qui reflète le ciel, rides qui défilent
  const L = 140, NZ = 280;
  const rg = new THREE.BufferGeometry();
  const rp = [], ru = [], ri = [];
  for (let k = 0; k <= NZ; k++) {
    const z = 40 - L * k / NZ, x = riverX(z);
    rp.push(x - RIVER_W - 0.6, -z, 0, x + RIVER_W + 0.6, -z, 0);   // dans le plan XY (le miroir est couché ensuite)
    ru.push(0, -z * 0.12, 1, -z * 0.12);
    if (k < NZ) { const a = k * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }   // face vers le haut
  }
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
  rg.setIndex(ri);
  rg.computeVertexNormals();
  const ripples = rippleTexture();
  // Eau : vrai miroir (reflète les arbres et le ciel), teinté brun-vert comme l'eau boueuse d'Amazonie
  const water = new Reflector(rg, { color: new THREE.Color('#7d7a5e'), textureWidth: 1024, textureHeight: 1024 });
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  group.add(water);
  // Voile d'eau boueuse par-dessus le miroir : vue d'en haut, la rivière reste brun-vert (sinon elle reflète le ciel blanc
  // et devient une nappe pâle sans relief) ; de près, au ras de l'eau, on voit encore les reflets à travers.
  const murk = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#333a20', transparent: true, opacity: 1, alphaMap: ripples, depthWrite: false }));   // rides : voile plus ou moins épais
  murk.rotation.x = -Math.PI / 2;
  murk.position.y = WATER_Y + 0.005;
  murk.renderOrder = 1;
  group.add(murk);

  // --- Objets du film (sièges, cabane, pirogue...) : { model, name, x, z, y, rot: [x, y, z], scale }
  for (const pr of opts.props ?? []) {
    const o = await loadModel(pr.model);
    if (pr.name) o.name = pr.name;
    o.position.set(pr.x, pr.y ?? groundY(pr.x, pr.z), pr.z);
    o.rotation.set(...(pr.rot ?? [0, 0, 0]), 'YXZ');
    o.scale.setScalar(pr.scale ?? 1);
    group.add(o);
  }

  // --- Végétation (placée au hasard, mais toujours la même) : arbres loin de l'eau et des clairières
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const clear = opts.clear ?? [];
  const free = (x, z, r) => Math.abs(x - riverX(z)) > RIVER_W + r && clear.every(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) > cr + r * 0.5);
  const models = {};
  for (const m of ['arbre_jungle', 'arbre_jungle2', 'fougere', 'bananier']) models[m] = await loadModel(m);
  const place = (m, x, z, s) => {
    const o = models[m].clone();
    o.position.set(x, groundY(x, z) - 0.05, z);
    o.rotation.y = rnd() * 6.28;
    o.scale.setScalar(s);
    group.add(o);
  };
  for (let i = 0; i < 320; i++) {
    const x = (rnd() - 0.5) * 120, z = 30 - rnd() * 120;
    if (free(x, z, 3.2)) place(rnd() < 0.7 ? 'arbre_jungle' : 'arbre_jungle2', x, z, 0.8 + rnd() * 0.6);
  }
  for (let i = 0; i < 1300; i++) {
    const x = (rnd() - 0.5) * 90, z = 25 - rnd() * 100;
    const d = Math.abs(x - riverX(z));
    if (d > RIVER_W + 0.4 && clear.every(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) > cr * 0.7))
      place(rnd() < 0.62 ? 'fougere' : 'bananier', x, z, 0.7 + rnd() * 0.7 * (d < RIVER_W + 3 ? 1.3 : 1));
  }

  // --- Brume entre les troncs (grandes taches douces, au ras du sol, au loin)
  const mistMat = new THREE.SpriteMaterial({ map: cloudTexture(4), color: mood === 'souvenir' ? '#f4e2b4' : '#b8c8b0', transparent: true, opacity: 0.4, depthWrite: false });
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(mistMat);
    const z = 10 - rnd() * 90, x = riverX(z) + (rnd() - 0.5) * 50;
    if (Math.hypot(x, z) < 14 || clear.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 13)) continue;   // jamais devant les caméras
    s.position.set(x, 1 + rnd() * 2, z);
    s.scale.set(14 + rnd() * 10, 5 + rnd() * 3, 1);
    group.add(s);
  }

  function update(time) {
  }
  return { update, group };
}

// Texture de sol : feuilles mortes de tons bruns (petites taches ovales)
function floorTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#c8b89a'; x.fillRect(0, 0, S, S);
  const tones = ['#a88a5a', '#8a6a40', '#b89a6a', '#7a6a3a', '#9aa070', '#c0a070'];
  for (let i = 0; i < 500; i++) {
    x.save();
    x.translate(Math.random() * S, Math.random() * S);
    x.rotate(Math.random() * 6.3);
    x.fillStyle = tones[(Math.random() * tones.length) | 0];
    x.beginPath(); x.ellipse(0, 0, 6 + Math.random() * 8, 3 + Math.random() * 3, 0, 0, Math.PI * 2); x.fill();
    x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Rides de l'eau (carte de normales dessinée) : ondulations allongées dans le sens du courant
function rippleTexture() {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d'), img = x.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S * Math.PI * 2, v = j / S * Math.PI * 2;
    const dx = 0.4 * Math.cos(u * 2 + Math.sin(v * 3) * 2) + 0.25 * Math.cos(u * 5 + v * 2);
    const dy = 0.4 * Math.cos(v * 3 + Math.sin(u * 2) * 1.5) + 0.25 * Math.sin(v * 5 + u * 3);
    const k = (j * S + i) * 4;
    img.data[k] = 128 + dx * 60; img.data[k + 1] = 128 + dy * 60; img.data[k + 2] = 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
}
