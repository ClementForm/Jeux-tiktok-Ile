// Ciel d'orage pour les vidéos (histoire de Juliane Koepcke, 1971) : on est en plein ciel, l'île est cachée.
// Nuages qui défilent vers le haut (on tombe), pluie, éclairs avec flash, jungle d'Amazonie très loin en dessous
// (avec la rivière qu'elle suivra plus tard), et la rangée de sièges arrachée de l'avion qui tournoie.
//
// opts : { spin(t) -> [rx, ry, rz] (rotation des sièges), fall (vitesse de chute apparente, unités/s),
//          strikes: [{ at, from: [x, y, z], to: [x, y, z] }] (éclairs), ground (hauteur de la jungle) }
import * as THREE from 'three';
import { loadModel } from '../world/models.js';

export async function createStorm(scene, opts) {
  const fall = opts.fall ?? 22;
  const group = new THREE.Group();
  group.name = 'orage';
  scene.add(group);

  // --- Ambiance : ciel gris-bleu, brume épaisse, lumière blafarde ---
  const sky = scene.getObjectByName('ciel');
  // calm : ciel de beau temps au-dessus des nuages (avant l'orage)
  const calm = !!opts.calm;
  const TOP = new THREE.Color(calm ? '#3f86d6' : '#1f2733'), HOR = new THREE.Color(calm ? '#cfe3f3' : '#4c5767'), FLASH = new THREE.Color('#e8eeff');
  const CLOUD = calm ? '#f4f7fb' : '#7f8a9b';
  // flow : sens de défilement des nuages (vers le haut quand on tombe, vers l'arrière quand l'avion vole)
  const flow = new THREE.Vector3(...(opts.flow ?? [0, fall, 0]));
  const horizontal = Math.abs(flow.y) < 1e-3;
  sky.material.uniforms.uTop.value.copy(TOP);
  sky.material.uniforms.uHorizon.value = HOR.clone();
  scene.fog = new THREE.Fog(HOR.clone(), 40, 420);
  scene.environmentIntensity = 0.12;
  let sun = null, hemi = null;
  scene.traverse((o) => { if (o.isDirectionalLight) sun = o; if (o.isHemisphereLight) hemi = o; });
  if (calm) { sun.color.set('#fff0d6'); sun.intensity = 2.6; sun.position.set(14, 16, 6); hemi.color.set('#cfe6ff'); hemi.intensity = 0.8; }
  else { sun.color.set('#c9d5e8'); sun.intensity = 1.1; sun.position.set(-6, 30, 10); hemi.color.set('#a9b6ca'); hemi.intensity = 1.1; }
  hemi.groundColor.set('#33402f');
  const dim = opts.light ?? 1; // < 1 : scène plus sombre (intérieur de l'avion dans l'orage)
  sun.intensity *= dim; hemi.intensity *= dim;
  const base = { sun: sun.intensity, hemi: hemi.intensity };

  // --- Jungle d'Amazonie très loin en dessous : cimes des arbres et une rivière qui serpente ---
  const jungle = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({ map: jungleTexture(), roughness: 1 }));
  jungle.rotation.x = -Math.PI / 2;
  jungle.position.y = opts.ground ?? -170;
  jungle.receiveShadow = false;
  group.add(jungle);

  // --- Nuages : grandes boules floues qui montent autour de nous (on tombe à travers) ---
  const cloudMat = [0, 1, 2].map((i) => new THREE.SpriteMaterial({
    map: cloudTexture(i), color: CLOUD, transparent: true, depthWrite: false, fog: true }));
  const clouds = [];
  for (let i = 0; i < 150; i++) {
    const s = new THREE.Sprite(cloudMat[i % 3]);
    const a = Math.random() * Math.PI * 2, r = 12 + Math.pow(Math.random(), 0.7) * 90;
    const size = 8 + Math.random() * 26 * (r / 40 + 0.4);
    if (!horizontal) s.position.set(Math.cos(a) * r, -90 + Math.random() * 160, Math.sin(a) * r);   // autour de la chute
    else s.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.5 - 6, -90 + Math.random() * 160);    // autour de l'avion
    // clear : [x, y] de la caméra — aucun nuage entre elle et l'avion (ils défilent selon Z : on regarde leur position en x, y)
    if (horizontal && opts.clear) {
      const [cx, cy] = opts.clear, px = s.position.x, py = s.position.y;
      const k = Math.max(0, Math.min(1, (px * cx + py * cy) / (cx * cx + cy * cy)));
      if (Math.hypot(px - k * cx, py - k * cy) < 6 + size / 2) s.position.y -= 22 + size;
    }
    // Jamais dans l'avion : un nuage est une grande image plate tournée vers la caméra, elle traverserait la paroi.
    // On l'écarte de l'axe de l'avion d'au moins sa taille.
    if (horizontal) {
      const rad = Math.hypot(s.position.x, s.position.y), min = 6 + size * 0.8;
      if (rad < min) { const k = min / Math.max(rad, 0.01); s.position.x *= k; s.position.y = s.position.y * k - (rad < 0.01 ? min : 0); }
    }
    s.scale.set(size, size * 0.75, 1);
    s.material.rotation = Math.random() * 6;
    s.userData.speed = 0.85 + Math.random() * 0.3;
    group.add(s);
    clouds.push(s);
  }
  // Couche de nuages sous elle : elle va la traverser
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Sprite(cloudMat[i % 3]);
    const a = Math.random() * Math.PI * 2, r = 40 + Math.sqrt(Math.random()) * 130; // trou au milieu : on voit la jungle
    const size = 30 + Math.random() * 40;
    s.position.set(Math.cos(a) * r, -55 - Math.random() * 12, Math.sin(a) * r);
    s.scale.set(size, size * 0.6, 1);
    s.userData.speed = 0; s.userData.layer = true;
    group.add(s);
    clouds.push(s);
  }

  // --- Pluie : traits qui filent vers le haut (elle tombe plus vite que les gouttes) ---
  const N = 2200, rainPos = new Float32Array(N * 6), drops = [];
  for (let i = 0; i < N; i++) drops.push([(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 26]);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#d6deea', transparent: true, opacity: 0.22, fog: false }));
  rain.frustumCulled = false;
  rain.visible = !calm && opts.rain !== false;
  if (horizontal) rain.material.opacity = 0.12;
  group.add(rain);

  // --- La rangée de sièges arrachée de l'avion ---
  const seats = opts.seats === false ? new THREE.Group() : await loadModel('sieges');
  seats.name = 'sieges';
  group.add(seats);

  // --- Éclairs : zigzag lumineux (le bloom le fait briller) + flash sur tout le ciel ---
  const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.5, 8), toneMapped: false, fog: false, transparent: true });
  const strikes = (opts.strikes ?? []).map((s) => ({ ...s, mesh: null }));
  const flashLight = new THREE.PointLight('#dfe7ff', 0, 0, 0);
  group.add(flashLight);
  let flash = 0;

  function update(time, dt) {
    // Nuages et pluie montent (vitesse de chute), on recycle ceux qui sont passés au-dessus
    for (const c of clouds) {
      if (c.userData.layer) continue;
      c.position.addScaledVector(flow, c.userData.speed * dt);
      if (horizontal) { if (c.position.z < -90) c.position.z += 160; if (c.position.z > 70) c.position.z -= 160; }
      else if (c.position.y > 70) c.position.y -= 160;
    }
    for (let i = 0; i < N; i++) {
      const d = drops[i];
      // pluie : elle file vers le haut quand on tombe, vers l'arrière (et un peu vers le bas) quand l'avion vole
      if (horizontal) { d[2] -= 45 * dt; d[1] -= 6 * dt; if (d[2] < -13) d[2] += 26; if (d[1] < -15) d[1] += 30; }
      else { d[1] += fall * 1.6 * dt; if (d[1] > 15) d[1] -= 30; }
      const tail = horizontal ? [0, 0.12, 1.4] : [-0.05, -0.9, 0.03];
      rainPos.set([d[0], d[1], d[2], d[0] + tail[0], d[1] + tail[1], d[2] + tail[2]], i * 6);
    }
    rainGeo.attributes.position.needsUpdate = true;

    // Sièges : ils tournoient (rotation donnée par le film) avec des secousses de turbulence
    const [rx, ry, rz] = opts.spin ? opts.spin(time) : [0, time, 0];
    const j = 0.02;
    seats.rotation.set(rx + j * Math.sin(time * 37), ry, rz + j * Math.sin(time * 29 + 1), 'YXZ');
    seats.position.set(0.03 * Math.sin(time * 23), 0.04 * Math.sin(time * 31), 0);

    // Éclairs : un zigzag neuf à chaque coup, qui scintille ~0,35 s
    flash = Math.max(0, flash - dt * 4);
    for (const s of strikes) {
      const k = time - s.at;
      if (k >= 0 && k < 0.35) {
        if (!s.mesh) {
          s.mesh = new THREE.Mesh(boltGeometry(new THREE.Vector3(...s.from), new THREE.Vector3(...s.to)), boltMat);
          group.add(s.mesh);
          flashLight.position.set(...s.to);
        }
        const on = k < 0.07 || (k > 0.13 && k < 0.2) || (k > 0.26 && k < 0.3);
        s.mesh.visible = on;
        if (on) flash = 1;
      } else if (s.mesh) { group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
    }
    // Flash : le ciel, les nuages et la lumière blanchissent d'un coup
    sky.material.uniforms.uTop.value.copy(TOP).lerp(FLASH, flash * 0.35);
    sky.material.uniforms.uHorizon.value.copy(HOR).lerp(FLASH, flash * 0.45);
    scene.fog.color.copy(sky.material.uniforms.uHorizon.value);
    for (const m of cloudMat) m.color.set(CLOUD).lerp(FLASH, flash * 0.5);
    sun.intensity = base.sun + flash * 2.2;
    hemi.intensity = base.hemi + flash * 1.2;
    flashLight.intensity = flash * 2.5;
  }

  return { update, seats, group };
}

// Zigzag d'éclair : on casse la ligne en deux en décalant le milieu, plusieurs fois, plus quelques branches
function boltGeometry(a, b) {
  const path = (p0, p1, rough, depth) => {
    let pts = [p0, p1];
    for (let g = 0; g < depth; g++) {
      const next = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const m = pts[i - 1].clone().add(pts[i]).multiplyScalar(0.5);
        const len = pts[i - 1].distanceTo(pts[i]);
        m.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5) * 0.4, (Math.random() - 0.5)).multiplyScalar(len * rough));
        next.push(m, pts[i]);
      }
      pts = next;
    }
    return pts;
  };
  const tube = (pts, r) => {
    const curve = new THREE.CurvePath();
    for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    return new THREE.TubeGeometry(curve, pts.length * 2, r, 5, false);
  };
  const main = path(a, b, 0.55, 6);
  const geos = [tube(main, 0.32)];
  for (let k = 0; k < 4; k++) {
    const i = 8 + Math.floor(Math.random() * (main.length - 20));
    const p = main[i], dir = b.clone().sub(a).multiplyScalar(0.25 + Math.random() * 0.2);
    dir.add(new THREE.Vector3((Math.random() - 0.5) * 30, 0, (Math.random() - 0.5) * 30));
    geos.push(tube(path(p, p.clone().add(dir), 0.6, 4), 0.16));
  }
  const g = new THREE.BufferGeometry();
  const merged = geos.reduce((acc, x) => { acc.push(x.toNonIndexed()); return acc; }, []);
  const total = merged.reduce((n, x) => n + x.attributes.position.count, 0);
  const pos = new Float32Array(total * 3);
  let o = 0;
  for (const x of merged) { pos.set(x.attributes.position.array, o); o += x.attributes.position.array.length; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return g;
}

// Nuage flou : amas de taches rondes douces (gris clair au-dessus, plus sombre dessous)
export function cloudTexture(seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 38; i++) {
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.8) * 70;
    const cx = 128 + Math.cos(a) * d * 1.3, cy = 135 + Math.sin(a) * d * 0.7, rad = 30 + rnd() * 45;
    const g = x.createRadialGradient(cx, cy - rad * 0.25, 0, cx, cy, rad);
    const shade = Math.round(200 + 55 * (1 - cy / 256));
    g.addColorStop(0, `rgba(${shade},${shade},${shade + 6},0.42)`);
    g.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
  }
  // Bords fondus : sans ça, le nuage était coupé net au bord de l'image (lignes droites dans le ciel et la brume)
  x.globalCompositeOperation = 'destination-in';
  const edge = x.createRadialGradient(128, 128, 50, 128, 128, 127);
  edge.addColorStop(0, 'rgba(0,0,0,1)'); edge.addColorStop(0.5, 'rgba(0,0,0,0.6)'); edge.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = edge; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Forêt amazonienne vue de très haut : milliers de cimes rondes de verts variés, et une rivière brune qui serpente
function jungleTexture() {
  const S = 2048, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#10301a';
  x.fillRect(0, 0, S, S);
  // Grandes zones plus claires ou plus sombres (relief, essences d'arbres différentes)
  for (let i = 0; i < 70; i++) {
    const cx = Math.random() * S, cy = Math.random() * S, r = 120 + Math.random() * 260;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, Math.random() < 0.5 ? 'rgba(70,120,50,0.35)' : 'rgba(5,25,10,0.4)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }
  // Cimes : chacune est un bouquet de 3 à 6 touffes, éclairée en haut à gauche, ombre portée en bas à droite
  const greens = [[38, 92, 40], [48, 110, 44], [34, 84, 38], [60, 124, 50], [28, 72, 34], [72, 130, 58], [44, 100, 36], [86, 128, 52]];
  for (let i = 0; i < 30000; i++) {
    const cx = Math.random() * S, cy = Math.random() * S, R = 3 + Math.pow(Math.random(), 2) * 12;
    const [r0, g0, b0] = greens[(Math.random() * greens.length) | 0];
    x.fillStyle = 'rgba(4,16,8,0.45)';
    x.beginPath(); x.arc(cx + R * 0.35, cy + R * 0.35, R * 1.05, 0, Math.PI * 2); x.fill();
    const n = 3 + ((Math.random() * 4) | 0);
    for (let k = 0; k < n; k++) {
      const px = cx + (Math.random() - 0.5) * R, py = cy + (Math.random() - 0.5) * R, pr = R * (0.45 + Math.random() * 0.35);
      const g = x.createRadialGradient(px - pr * 0.4, py - pr * 0.4, 0, px, py, pr);
      g.addColorStop(0, `rgb(${r0 + 30},${g0 + 35},${b0 + 15})`);
      g.addColorStop(0.7, `rgb(${r0},${g0},${b0})`);
      g.addColorStop(1, `rgba(${r0 >> 1},${g0 >> 1},${b0 >> 1},0)`);
      x.fillStyle = g;
      x.beginPath(); x.arc(px, py, pr, 0, Math.PI * 2); x.fill();
    }
  }
  // Rivière : courbe qui serpente, eau boueuse avec reflet du ciel
  x.lineCap = 'round';
  const river = [];
  for (let k = 0; k <= 60; k++) {
    const t = k / 60;
    river.push([S * (0.5 + 0.2 * Math.sin(t * Math.PI * 2) + 0.08 * Math.sin(t * Math.PI * 8 + 0.6)), S * t]);   // se raccorde d'une tuile à l'autre
  }
  for (const [w, col] of [[26, '#2c3a22'], [17, '#6e5a3a'], [8, '#8a7a5c']]) {
    x.strokeStyle = col; x.lineWidth = w;
    x.beginPath(); river.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6); // une tuile = ~230 unités : les cimes paraissent minuscules, vues de 3 000 m
  return t;
}
