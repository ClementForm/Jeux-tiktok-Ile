// Forêt amazonienne pour les vidéos (histoire de Juliane Koepcke) : l'île est cachée.
// Sol de feuilles mortes, rivière boueuse qui serpente (riverX), grands arbres à contreforts et lianes,
// fougères et bananiers en sous-bois, brume entre les troncs, lumière filtrée par la canopée.
// opts : { clear: [[x, z, r], ...] (clairières pour l'action), mood: 'jour' | 'aube' | 'souvenir' }
import * as THREE from 'three';
import { loadModel } from '../world/models.js';
import { cloudTexture } from './storm.js';
import { createRiver } from './water.js';
import { plantForest, dressGround, floorTextures, WIND } from './foliage.js';

// Ligne médiane de la rivière (elle coule vers -Z) ; largeur ~5
export const riverX = (z) => 5 * Math.sin(z * 0.05) + 1.6 * Math.sin(z * 0.13 + 1);
export const RIVER_W = 2.6;      // demi-largeur de l'eau
export const WATER_Y = -0.18;

// Hauteur du sol : plat, avec le lit de la rivière creusé et de petites bosses
export function groundY(x, z) {
  const d = Math.abs(x - riverX(z));
  const bed = -0.65 * (1 - smooth(RIVER_W - 0.8, RIVER_W + 1.6, d));
  const bumps = 0.12 * Math.sin(x * 0.7) * Math.sin(z * 0.6) + 0.25 * Math.sin(x * 0.11 + z * 0.07) * smooth(RIVER_W + 2, 14, d);
  const shore = 0.07 * Math.sin(x * 1.9 + z * 1.3) * Math.sin(z * 0.9 - x) * (1 - smooth(1, 2.2, Math.abs(d - RIVER_W - 0.6)));   // rive irrégulière
  return bed + bumps * smooth(RIVER_W - 1.5, RIVER_W + 2.4, d) + shore;
}
function smooth(a, b, x) { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }

export async function createJungle(scene, opts = {}) {
  const group = new THREE.Group();
  group.name = 'jungle';
  scene.add(group);
  const mood = opts.mood ?? 'jour';

  // --- Ambiance : ciel blanc humide, brume verte entre les arbres, lumière douce
  const sky = scene.getObjectByName('ciel');
  const HOR = new THREE.Color(mood === 'souvenir' ? '#d8c08a' : '#a9bfa2');
  const souvenir = mood === 'souvenir';
  sky.material.uniforms.uTop.value.set(souvenir ? '#e8c88a' : '#7fb2cf');
  sky.material.uniforms.uHorizon.value = HOR.clone();
  sky.material.fragmentShader = SKY_FRAGMENT;                                    // nuages doux et halo du soleil
  sky.material.needsUpdate = true;
  scene.fog = new THREE.Fog(HOR.clone(), 14, 85);
  scene.environmentIntensity = 0.5;
  let sun = null, hemi = null;
  scene.traverse((o) => { if (o.isDirectionalLight) sun = o; if (o.isHemisphereLight) hemi = o; });
  sun.color.set(souvenir ? '#ffd08a' : '#ffedc0'); sun.intensity = 3.7;
  hemi.color.set('#dcefdc'); hemi.groundColor.set('#7f7f52'); hemi.intensity = 2.0;
  const SUN_DIR = new THREE.Vector3(9, 30, 7);
  const sh = sun.shadow.camera, HALF = 24;                                        // zone d'ombre qui suit la caméra (voir update)
  sh.left = -HALF; sh.right = HALF; sh.top = HALF; sh.bottom = -HALF; sh.near = 1; sh.far = 95; sh.updateProjectionMatrix();
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.map?.dispose(); sun.shadow.map = null;
  sun.shadow.radius = 3; sun.shadow.normalBias = 0.03;
  scene.add(sun.target);

  // --- Sol : feuilles mortes et terre, relief doux, lit de la rivière
  const SIZE = 160, N = 260;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const mud = new THREE.Color('#4a3a28'), leaf = new THREE.Color('#9a7c52'), moss = new THREE.Color('#6d7c40'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i) - 20;
    pos.setZ(i, z);
    const y = groundY(x, z);
    pos.setY(i, y);
    const d = Math.abs(x - riverX(z));
    c.copy(leaf).lerp(moss, smooth(0.35, 0.8, 0.5 + 0.28 * Math.sin(x * 0.31 + z * 0.17) + 0.22 * Math.sin(z * 0.43 - x * 0.2 + 2)) * 0.8);   // grandes plaques de mousse
    c.lerp(mud, 1 - smooth(RIVER_W, RIVER_W + 2.2, d));                 // berges boueuses
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  let seed2 = 77;
  const rnd2 = () => ((seed2 = (seed2 * 16807) % 2147483647) / 2147483647);        // hasard séparé : ne déplace pas les arbres
  const floor = floorTextures(rnd2);
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: floor.map, bumpMap: floor.bump, bumpScale: 2.2, roughness: 0.92 }));
  ground.receiveShadow = true;
  group.add(ground);

  // --- Rivière : bande d'eau qui suit le lit, eau brune-verte qui reflète le ciel, rides qui défilent
  const L = 140, NZ = 280;
  const rg = new THREE.BufferGeometry();
  const rp = [], ru = [], ri = [], rd = [], NX = 24, W2 = RIVER_W + 2;
  for (let k = 0; k <= NZ; k++) {
    const z = 40 - L * k / NZ, x = riverX(z);
    for (let j = 0; j <= NX; j++) {
      const px = x + (j / NX * 2 - 1) * W2;
      rp.push(px, -z, 0);                                           // dans le plan XY (le miroir est couché ensuite)
      ru.push(j / NX, -z * 0.12);
      rd.push(WATER_Y - groundY(px, z));                            // profondeur de l'eau : elle s'efface vers la rive
      if (k < NZ && j < NX) { const a = k * (NX + 1) + j, b = a + NX + 1; ri.push(a, a + 1, b, a + 1, b + 1, b); }   // face vers le haut
    }
  }
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
  rg.setAttribute('aDepth', new THREE.Float32BufferAttribute(rd, 1));
  rg.setIndex(ri);
  rg.computeVertexNormals();
  const water = createRiver(rg, { souvenir });
  water.position.y = WATER_Y;
  group.add(water);

  // --- Objets du film (sièges, cabane, pirogue...) : { model, name, x, z, y, rot: [x, y, z], scale }
  const places = { arbre_jungle: [], arbre_jungle2: [], fougere: [], bananier: [] };
  const dummy = new THREE.Object3D();
  const plant = (m, x, y, z, ry, s) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); places[m].push(dummy.matrix.clone()); };
  for (const pr of opts.props ?? []) {
    if (places[pr.model]) { plant(pr.model, pr.x, pr.y ?? groundY(pr.x, pr.z), pr.z, pr.rot?.[1] ?? 0, pr.scale ?? 1); continue; }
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
  const place = (m, x, z, s) => plant(m, x, groundY(x, z) - 0.05, z, rnd() * 6.28, s);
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

  plantForest(group, models, places, rnd2);

  // --- Détails au sol : herbes, feuilles mortes, galets sur les berges
  const spots = (n, test, make) => { const out = []; for (let i = 0; i < n; i++) { const x = (rnd2() - 0.5) * 60, z = 28 - rnd2() * 90; if (test(x, z)) { make(x, z); dummy.updateMatrix(); out.push(dummy.matrix.clone()); } } return out; };
  const away = (x, z) => Math.abs(x - riverX(z)) - RIVER_W;
  // Pas d'herbe sur les acteurs ni entre eux et une caméra basse
  const segs = (opts.shots ?? []).filter((s) => s.from[0][1] < 3.5).flatMap((s) => [s.from, s.to]).map(([a, b]) => [a[0], a[2], b[0], b[2]]);
  const spotsCast = (opts.cast ?? []).filter((a) => !a.parent).flatMap((a) => [[a.x, a.z], ...(a.script ?? []).filter((s) => s.to).map((s) => s.to)]);
  const toSeg = (x, z, [ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz + 1e-6))); return Math.hypot(x - ax - k * dx, z - az - k * dz); };
  const open = (x, z) => spotsCast.every(([cx, cz]) => Math.hypot(x - cx, z - cz) > 0.9) && segs.every((s) => toSeg(x, z, s) > 0.6);
  const tufts = spots(9000, (x, z) => away(x, z) > 0.1 && open(x, z), (x, z) => {
    dummy.position.set(x, groundY(x, z) - 0.03, z); dummy.rotation.set(0, rnd2() * 6.28, 0); dummy.scale.setScalar(0.45 + rnd2() * 0.75); });
  const litter = spots(30000, (x, z) => away(x, z) > 0.3, (x, z) => {
    dummy.position.set(x, groundY(x, z) + 0.012, z); dummy.rotation.set((rnd2() - 0.5) * 0.5, rnd2() * 6.28, (rnd2() - 0.5) * 0.5); dummy.scale.setScalar(0.38 + rnd2() * 0.42); });
  const stones = [];
  for (let i = 0; i < 420; i++) {
    const z = 26 - rnd2() * 88, side = rnd2() < 0.5 ? -1 : 1, x = riverX(z) + side * (RIVER_W + 0.05 + rnd2() * rnd2() * 1.5), s = 0.14 + rnd2() ** 3 * 0.8;
    if (clear.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr * 0.8) && s > 0.3) continue;
    dummy.position.set(x, groundY(x, z) + s * 0.06, z); dummy.rotation.set(0, rnd2() * 6.28, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); stones.push(dummy.matrix.clone());
  }
  dressGround(group, { tufts, litter, stones }, rnd2);

  const shafts = sunShafts(SUN_DIR, rnd2, souvenir);
  group.add(shafts);
  const dust = pollen(rnd2);
  group.add(dust);

  // --- Brume entre les troncs (grandes taches douces, au ras du sol, au loin)
  const mistMat = new THREE.SpriteMaterial({ map: cloudTexture(4), color: mood === 'souvenir' ? '#f4e2b4' : '#b8c8b0', transparent: true, opacity: 0.3, depthWrite: false });
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(mistMat);
    const z = 10 - rnd() * 90, x = riverX(z) + (rnd() - 0.5) * 50;
    if (Math.hypot(x, z) < 14 || clear.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 13)) continue;   // jamais devant les caméras
    s.position.set(x, 1 + rnd() * 2, z);
    s.scale.set(14 + rnd() * 10, 5 + rnd() * 3, 1);
    group.add(s);
  }

  const fwd = new THREE.Vector3(), mid = new THREE.Vector3(), texel = 2 * HALF / 4096 * 8;
  // ctx : { camera, wader } (wader : position de la personne qui marche dans l'eau)
  function update(time, dt, ctx = {}) {
    WIND.value = time;
    const hi = ctx.camera ? smooth(7, 15, ctx.camera.position.y) : 0;               // vu d'en haut, l'air est plus clair
    scene.fog.near = 14 + 14 * hi; scene.fog.far = 85 + 45 * hi;
    water.userData.update(time, scene.fog, ctx.wader);
    shafts.material.uniforms.uTime.value = time;
    dust.userData.update(time, ctx.camera);
    if (!ctx.camera) return;
    // L'ombre suit la caméra, par pas réguliers (sinon les bords d'ombre scintillent)
    ctx.camera.getWorldDirection(fwd); fwd.y = 0;
    mid.copy(ctx.camera.position).addScaledVector(fwd, 9); mid.y = 0;
    mid.x = Math.round(mid.x / texel) * texel; mid.z = Math.round(mid.z / texel) * texel;
    sun.target.position.copy(mid); sun.position.copy(mid).add(SUN_DIR).addScaledVector(SUN_DIR, 0.35);
  }
  return { update, group };
}

// Ciel : dégradé, nuages doux et halo autour du soleil
const SKY_FRAGMENT = `uniform vec3 uTop, uHorizon; varying vec3 vDir;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.02 + 11.0; a *= 0.5; } return s; }
  void main() {
    vec3 d = normalize(vDir); float y = max(d.y, 0.0);
    vec3 c = mix(uHorizon, uTop, pow(y, 0.6));
    float n = fbm(d.xz / (y + 0.16) * 0.9 + 3.0);
    c = mix(c, vec3(0.93, 0.94, 0.9), smoothstep(0.42, 0.78, n) * smoothstep(0.02, 0.22, y) * 0.8);
    float s = max(dot(d, normalize(vec3(9.0, 30.0, 7.0))), 0.0);
    c += vec3(1.0, 0.86, 0.55) * (0.35 * pow(s, 14.0) + 0.6 * pow(s, 220.0));
    gl_FragColor = vec4(c, 1.0);
  }`;

// Rayons de soleil qui percent la canopée : bandes de lumière très douces, toujours tournées vers la caméra
function sunShafts(dir, rnd, souvenir) {
  const P = [], B = [], S = [], I = [], d = dir.clone().normalize();
  for (let k = 0; k < 70; k++) {
    const z = 24 - k * 1.05 - rnd() * 2, x = riverX(z) + (rnd() - 0.5) * 22, w = 0.35 + rnd() * 1.1, ph = rnd() * 6.28, b = P.length / 3;
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(x + d.x * t * 13, d.y * t * 13 - 0.2, z + d.z * t * 13); B.push(s, t); S.push(w, ph); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(B, 2)); g.setAttribute('aShape', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uDir: { value: d }, uColor: { value: new THREE.Color(souvenir ? '#ffcf80' : '#fff0c0') } },
    vertexShader: `attribute vec2 aSide, aShape; uniform vec3 uDir; uniform float uTime; varying vec2 vS; varying float vK;
      void main() { vec3 p = position; vec3 side = normalize(cross(uDir, cameraPosition - p)); p += side * aSide.x * aShape.x * (0.75 + 0.5 * aSide.y);
        vS = aSide; vec4 mv = viewMatrix * vec4(p, 1.0); float dist = -mv.z;
        vK = (0.65 + 0.35 * sin(uTime * 0.5 + aShape.y)) * smoothstep(3.0, 8.0, dist) * pow(1.0 - abs(dot(normalize(cameraPosition - p), uDir)), 0.8) * (1.0 - smoothstep(26.0, 55.0, dist));
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; varying vec2 vS; varying float vK;
      void main() { float a = pow(1.0 - vS.x * vS.x, 2.0) * smoothstep(0.0, 0.25, vS.y) * (1.0 - smoothstep(0.55, 1.0, vS.y)); gl_FragColor = vec4(uColor * a * vK * 0.12, 1.0); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 3; m.userData.noAO = true;
  return m;
}

// Poussières dorées en suspension, dans un cube qui suit la caméra
function pollen(rnd) {
  const N = 260, B = 9, seedPos = Array.from({ length: N }, () => [rnd() * B, rnd() * B, rnd() * B, rnd() * 6.28]);
  const g = new THREE.BufferGeometry(), a = new Float32Array(N * 3);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.4, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 32, 32);
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: '#ffeeb0', size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  p.frustumCulled = false; p.renderOrder = 4;
  const wrap = (v, o) => o - B / 2 + ((v - o + B / 2) % B + B) % B;
  p.userData.update = (t, cam) => {
    if (!cam) return;
    seedPos.forEach(([sx, sy, sz, ph], i) => a.set([wrap(sx + 0.25 * Math.sin(t * 0.4 + ph) + t * 0.08, cam.position.x), wrap(sy + 0.2 * Math.sin(t * 0.55 + ph * 2), cam.position.y), wrap(sz + 0.25 * Math.cos(t * 0.35 + ph), cam.position.z)], i * 3));
    g.attributes.position.needsUpdate = true;
  };
  return p;
}
