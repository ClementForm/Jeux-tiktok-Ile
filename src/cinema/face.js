// Visage animé des films (modèles cine_*.glb : tête sans yeux ni bouche). Tout est recalculé à chaque image à partir de
// quelques réglages (paupières, sourcils, bouche, regard) : les expressions se mélangent sans à-coup.
// Unités : millièmes, repère de la tête avant inclinaison (comme build_perso dans tools/blender/build_models.py).
import * as THREE from 'three';

// Hauteur, demi-largeur et demi-profondeur de la tête (profil de build_perso)
const ROWS = [[-180, 1, 1], [-172, 81, 74], [-162, 115, 99], [-149, 143, 124], [-134, 163, 139], [-118, 178, 150], [-103, 189, 161], [-87, 196, 169],
  [-50, 206, 181], [0, 209, 184], [34, 206, 181], [64, 199, 175], [92, 189, 166], [120, 168, 147]];
function headZ(x, y) {
  let i = 1;
  while (i < ROWS.length - 1 && y > ROWS[i][0]) i++;
  const [y0, a0, b0] = ROWS[i - 1], [y1, a1, b1] = ROWS[i], k = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
  return (b0 + (b1 - b0) * k) * Math.sqrt(Math.max(0, 1 - (x / (a0 + (a1 - a0) * k)) ** 2));
}

// Expressions. up : paupière haute (0 fermée, 0.8 normale, 1 écarquillée) ; low : paupière basse (0 ouverte, 1 relevée) ; slant : paupière
// tombante vers l'extérieur (+ triste, - fâché) ; bi / bo / arch : sourcil, bout intérieur / extérieur / courbure ; by : hauteur ;
// w / open / smile / teeth / tongue : bouche ; iris / pupil : tailles ; drop : goutte de sueur ; pitch / roll : port de tête ; shake : tremblement
const N = { up: 0.86, low: 0.02, slant: 0, bi: 0, bo: 0, arch: 6, by: 0, w: 32, open: 0, smile: 9, teeth: 0, tongue: 0, iris: 1, pupil: 1, drop: 0, pitch: 0, roll: 0, shake: 0 };
export const EXPR = {
  normal: N,
  joie: { ...N, up: 0.85, low: 0.42, by: 6, arch: 10, w: 44, open: 27, smile: 19, teeth: 10, tongue: 0.7, pupil: 1.1, pitch: -0.04 },
  sourire: { ...N, up: 0.83, low: 0.32, by: 3, arch: 9, w: 41, smile: 16, pupil: 1.08, roll: 0.05 },
  tendre: { ...N, up: 0.76, low: 0.38, slant: 0.25, bi: 5, bo: -3, arch: 8, w: 37, smile: 14, pupil: 1.12, roll: 0.09, pitch: 0.05 },
  peur: { ...N, up: 1, low: 0, slant: 0.3, bi: 19, bo: -7, arch: 3, by: 5, w: 27, open: 19, smile: -8, teeth: 7, iris: 0.86, pupil: 0.72, drop: 1, shake: 1, pitch: -0.03 },
  cri: { ...N, up: 1.05, low: 0.12, slant: 0.25, bi: 21, bo: -8, arch: 4, by: 11, w: 38, open: 60, smile: -6, teeth: 11, tongue: 1, iris: 0.8, pupil: 0.62, drop: 1, shake: 1, pitch: -0.1 },
  surprise: { ...N, up: 1.04, low: 0, by: 14, arch: 13, w: 18, open: 27, smile: 0, iris: 0.94, pupil: 0.85, pitch: -0.05 },
  inquiet: { ...N, up: 0.86, low: 0.12, slant: 0.35, bi: 15, bo: -5, arch: 2, w: 26, open: 4, smile: -7, pupil: 0.92, drop: 0.7, shake: 0.35 },
  triste: { ...N, up: 0.6, low: 0.22, slant: 0.65, bi: 17, bo: -9, arch: 0, by: -3, w: 26, smile: -13, pitch: 0.12 },
  epuise: { ...N, up: 0.58, low: 0.18, slant: 0.45, bi: 11, bo: -6, arch: 0, by: -4, w: 24, open: 9, smile: -7, teeth: 4, pupil: 0.95, drop: 0.5, pitch: 0.08, roll: 0.05, shake: 0.2 },
  determine: { ...N, up: 0.84, low: 0.2, slant: -0.22, bi: -8, bo: 4, arch: 4, by: -2, w: 28, smile: -3, pitch: 0.05 },
  espoir: { ...N, up: 0.97, low: 0.14, slant: 0.15, bi: 13, bo: 0, arch: 9, by: 7, w: 31, open: 15, smile: 8, teeth: 7, pupil: 1.22, pitch: -0.07 },
  soulage: { ...N, up: 0.79, low: 0.5, slant: 0.35, bi: 14, bo: -4, arch: 7, by: 4, w: 42, open: 19, smile: 18, teeth: 9, tongue: 0.4, pupil: 1.2, roll: 0.06 },
  dort: { ...N, up: 0, low: 0.1, bi: 5, bo: -4, w: 24, open: 6, smile: -4, pitch: 0.1, roll: 0.1 },
};
const KEYS = Object.keys(N);

const EYE_GLSL = `
  float vX = vEye.x * uSide; vec2 g = uGaze + vec2(-5.5 * uSide, 1.0);                    // iris un peu vers le nez
  vec2 d = (vec2(vX, vEye.y) - g) * vec2(1.0, 0.9); float r = length(d), R = 32.0 * uIris, P = 15.5 * uPupil * uIris;
  vec3 white = mix(vec3(0.93, 0.93, 0.95), vec3(0.84, 0.81, 0.84), smoothstep(26.0, 56.0, length(vEye * vec2(1.12, 1.0))));
  float a = atan(d.y, d.x), rays = 0.5 + 0.5 * sin(a * 23.0 + 2.0 * sin(a * 7.0));
  vec3 iris = mix(uIrisDark, uIrisLight, clamp(0.62 - d.y / R * 0.62 + 0.13 * rays, 0.0, 1.0));    // plus clair en bas : l'œil a de la profondeur
  iris = mix(iris, uIrisDark * 0.35, smoothstep(R * 0.76, R * 0.97, r));
  vec3 c = mix(iris, white, smoothstep(R - 1.1, R + 1.1, r));
  c = mix(vec3(0.008, 0.005, 0.007), c, smoothstep(P - 1.6, P + 1.6, r));
  float lid = uLid * sqrt(max(0.0, 1.0 - pow(vEye.x / 50.0, 2.0)));
  c *= 1.0 - 0.5 * smoothstep(lid - 20.0, lid + 1.0, vEye.y);                             // ombre portée par la paupière
  float h1 = 1.0 - smoothstep(7.2, 9.0, length((vec2(vX, vEye.y) - g * 0.72 - vec2(-9.5, 12.0)) * vec2(1.0, 0.85)));
  float h2 = 1.0 - smoothstep(3.0, 4.4, length(vec2(vX, vEye.y) - g * 0.85 - vec2(10.0, -11.0)));
  float shine = max(h1, h2 * 0.7);
  diffuseColor.rgb = mix(c, vec3(1.0), shine);`;

// L'œil droit est le miroir du gauche : ses faces sont à l'envers et three.js retournerait la lumière (paupière et blanc d'œil gris).
// Les normales sont déjà tournées vers l'extérieur : on les garde telles quelles
const outward = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };

function patched(params, uniforms, attr, glsl, emissive = '') {
  const m = new THREE.MeshStandardMaterial(params);
  m.customProgramCacheKey = () => 'visage-' + attr[1];      // sinon l'œil et la bouche partagent le même programme (bouche noire)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const [type, name, varying] = attr;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute ${type} ${name}; varying ${type} ${varying};`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${varying} = ${name};`);
    const decl = Object.entries(uniforms).map(([k, u]) => `uniform ${u.value.isColor ? 'vec3' : u.value.isVector2 ? 'vec2' : 'float'} ${k};`).join(' ');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying ${type} ${varying}; ${decl}`).replace('#include <color_fragment>', glsl)
      .replace('#include <emissivemap_fragment>', emissive);
    if (name === 'aEye') outward(s);
  };
  return m;
}

// Grille de points recalculée à chaque image : fn(i, j, out)
function grid(nu, nv, mat, extra = 0) {
  const g = new THREE.BufferGeometry(), P = new Float32Array((nu + 1) * (nv + 1) * 3), I = [];
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length), 3));      // dès le départ : sinon three.js compile un rendu à facettes
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  g.setIndex(I);
  if (extra) g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array((nu + 1) * (nv + 1) * extra), extra));
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  mesh.userData.fill = (fn) => {
    let n = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, n++) { const p = fn(i / nu, j / nv, n); P[n * 3] = p[0]; P[n * 3 + 1] = p[1]; P[n * 3 + 2] = p[2]; }
    g.attributes.position.needsUpdate = true; g.computeVertexNormals();
    if (extra) g.attributes.aM.needsUpdate = true;
  };
  return mesh;
}

// female : cils et lèvres roses ; adult : tête réduite à 85 % ; rise : relevé de la tête (imprimé par build_models.py --cine)
export function createFace({ female, adult, rise, hair = '#4a2016', iris = ['#3a1808', '#a5602a'], old = false, head = null }) {
  const S = adult ? 0.85 : 1, group = new THREE.Group();
  group.name = 'visage';
  group.scale.setScalar(0.001 * S); group.position.y = (rise - 450) * 0.001 * S;
  const tilt = new THREE.Group(); tilt.rotation.x = THREE.MathUtils.degToRad(-9);
  group.add(tilt);

  const skin = new THREE.MeshStandardMaterial({ color: head ? '#ffffff' : '#e8a068', vertexColors: !!head, roughness: head?.material.roughness ?? 0.8, side: THREE.DoubleSide });
  skin.customProgramCacheKey = () => 'paupiere';
  skin.onBeforeCompile = outward;
  const ink = new THREE.MeshStandardMaterial({ color: '#1b0f12', roughness: 0.6, side: THREE.DoubleSide });
  const browMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(hair).multiplyScalar(0.62), roughness: 0.85, side: THREE.DoubleSide });
  const lipMat = new THREE.MeshStandardMaterial({ color: female ? '#b8453c' : '#8a3d26', roughness: 0.5, side: THREE.DoubleSide });
  const uM = { uTeeth: { value: 0 }, uTongue: { value: 0 }, uOpen: { value: 0 } };
  const mouthMat = patched({ roughness: 0.6, side: THREE.DoubleSide }, uM, ['vec3', 'aM', 'vM'], `
    vec3 c = mix(vec3(0.16, 0.02, 0.03), vec3(0.045, 0.006, 0.012), smoothstep(0.0, 26.0, vM.y));
    float tg = uTongue * 0.42 * uOpen * sqrt(max(0.0, 1.0 - pow(vM.x / 0.74, 2.0)));
    c = mix(c, mix(vec3(0.72, 0.16, 0.18), vec3(0.42, 0.07, 0.09), smoothstep(0.0, 1.0, abs(vM.x) * 0.6 + 0.4 * smoothstep(tg - 5.0, tg, vM.z))), 1.0 - smoothstep(tg - 1.2, tg + 0.6, vM.z));
    float te = uTeeth * (1.0 - 0.25 * vM.x * vM.x);
    c = mix(c, vec3(0.93, 0.91, 0.86) * (0.82 + 0.18 * smoothstep(0.0, 5.0, vM.y)), (1.0 - smoothstep(te - 0.9, te + 0.5, vM.y)) * step(0.5, uTeeth));
    diffuseColor.rgb = c;`, 'totalEmissiveRadiance += diffuseColor.rgb * 0.22;');
  const dropMat = new THREE.MeshStandardMaterial({ color: '#a9e2ff', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.88 });

  // --- Yeux : repère de chaque œil suivant la courbure du visage
  const eyes = [1, -1].map((s) => {
    const at = (x, v, h) => [s * (80 + 0.924 * x + 0.382 * h), -38 + v, 164 - 0.382 * x + 0.924 * h + 0.135 * v];
    const u = { uSide: { value: s }, uGaze: { value: new THREE.Vector2() }, uIris: { value: 1 }, uPupil: { value: 1 }, uLid: { value: 40 },
      uIrisDark: { value: new THREE.Color(iris[0]) }, uIrisLight: { value: new THREE.Color(iris[1]) } };
    const mat = patched({ roughness: 0.22, side: THREE.DoubleSide }, u, ['vec2', 'aEye', 'vEye'], EYE_GLSL, 'totalEmissiveRadiance += vec3(0.75) * shine + diffuseColor.rgb * 0.24;');
    const NA = 48, NR = 14, P = [], E = [], I = [];
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
      const a = i / NA * Math.PI * 2, r = j === NR ? 1.02 : Math.sin(j / (NR - 1) * Math.PI / 2), x = 48 * r * Math.cos(a), v = 55 * r * Math.sin(a);
      P.push(...at(x, v, j === NR ? -14 : 4 + 15 * Math.sqrt(Math.max(0, 1 - r * r)))); E.push(x, v);
      if (j < NR && i < NA) { const q = j * (NA + 1) + i, b = q + NA + 1; I.push(q, b, q + 1, q + 1, b, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aEye', new THREE.Float32BufferAttribute(E, 2)); g.setIndex(I); g.computeVertexNormals();
    // Normales orientées vers l'extérieur
    const nA = g.attributes.normal; if (nA.getZ(NA * 3) < 0) for (let i = 0; i < nA.count; i++) nA.setXYZ(i, -nA.getX(i), -nA.getY(i), -nA.getZ(i));
    const ball = new THREE.Mesh(g, mat); ball.receiveShadow = false;   // une ombre dure sur un seul œil le rendait gris
    const upper = grid(20, 8, skin), lower = grid(20, 6, skin), line = grid(20, 2, ink), lashes = female ? [0.5, 0.72, 0.9].map(() => grid(4, 2, ink)) : [];
    const brow = grid(14, 4, browMat), wrinkles = old ? [0, 1].map(() => grid(6, 1, new THREE.MeshStandardMaterial({ color: '#c97f4c', roughness: 0.9, side: THREE.DoubleSide }))) : [];
    tilt.add(ball, upper, lower, line, brow, ...lashes, ...wrinkles);
    return { s, at, u, upper, lower, line, lashes, brow, wrinkles };
  });
  const mouth = grid(28, 8, mouthMat, 3), lipT = grid(28, 4, lipMat), lipB = grid(28, 4, lipMat);
  tilt.add(mouth, lipT, lipB);
  // Goutte de sueur : sphère étirée en pointe
  const dg = new THREE.SphereGeometry(1, 20, 16), dp = dg.attributes.position;
  for (let i = 0; i < dp.count; i++) { const y = dp.getY(i); if (y > 0) { const k = 1 - 0.75 * y ** 1.4; dp.setXYZ(i, dp.getX(i) * k, y * 1.7, dp.getZ(i) * k); } }
  dg.computeVertexNormals();
  const drop = new THREE.Mesh(dg, dropMat); tilt.add(drop);
  group.traverse((o) => { if (o.isMesh) o.userData.noAO = true; });

  // Paupières fondues dans la peau (sinon elles font des cernes) : couleur prise sur la tête juste à côté, et lumière reçue
  // comme la joue. keep : part de volume gardée
  if (head) {
    group.updateMatrixWorld(true);
    const hp = head.geometry.attributes.position, hc = head.geometry.attributes.color, m = new THREE.Matrix4().multiplyMatrices(group.matrix, tilt.matrix), v = new THREE.Vector3(), near = [];
    const inv = m.clone().invert();
    for (let i = 0; i < hp.count; i++) {
      const r = hc.getX(i), g = hc.getY(i), b = hc.getZ(i);
      if (r < 0.4 || g > r * 0.68 || g < r * 0.25 || b > g * 0.8) continue;                 // peau seulement (ni cheveux ni barrette)
      v.fromBufferAttribute(hp, i).applyMatrix4(inv);
      if (v.z > 40) near.push([v.x, v.y, r, g, b]);
    }
    for (const e of eyes) for (const mesh of [e.upper, e.lower]) mesh.userData.tint = (x, y) => {
      let w = 0, r = 0, g = 0, b = 0;
      for (const n of near) { const d = (n[0] - x) ** 2 + (n[1] - y) ** 2, k = 1 / (d + 60) ** 2; w += k; r += n[2] * k; g += n[3] * k; b += n[4] * k; }
      return [r / w, g / w, b / w];
    };
  }
  const nrm = new THREE.Vector3(), own = new THREE.Vector3();
  function blendSkin(mesh, keep) {
    const g = mesh.geometry, P = g.attributes.position, Nn = g.attributes.normal;
    if (mesh.userData.tint && !g.attributes.color) {                                          // une fois suffit : la peau change peu d'un point à l'autre
      const C = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) C.set(mesh.userData.tint(P.getX(i), P.getY(i)), i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    }
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i);
      nrm.set(headZ(x - 4, y) - headZ(x + 4, y), headZ(x, y - 8) - headZ(x, y + 8), 8); nrm.y *= 0.5; nrm.normalize();
      own.fromBufferAttribute(Nn, i); if (own.z < 0) own.negate();
      nrm.lerp(own, keep).normalize(); Nn.setXYZ(i, nrm.x, nrm.y, nrm.z);
    }
  }
  // Bord extérieur des paupières : posé sur la peau, un peu plus loin que l'œil (pente douce, pas de marche qui dessine un cerne)
  const flush = (e, x, v) => { const q = e.at(x, v, 0); q[2] = headZ(q[0], q[1]) - 0.6; return q; };
  const lidH = (x, v) => 4 + 18.5 * Math.sqrt(Math.max(0, 1 - (x / 51.5) ** 2 - (v / 59) ** 2));
  const arc = (u) => Math.sqrt(Math.max(0, 1 - u * u));

  // p : réglages mélangés ; gx, gy : regard (-1 à 1) ; blink : 0 à 1
  function draw(p, gx, gy, blink, time) {
    const up = Math.max(0, p.up * (1 - blink) + (gy < 0 ? 0.08 : 0.16) * gy * (1 - blink)), low = Math.min(1, p.low * 0.6 + 0.42 * (1 - Math.min(1, up * 2.5)));
    const Vl = 57.5 - 34 * low, Vc = -Vl + (Vl + 52) * Math.min(1.06, up);                  // fermée : la paupière du haut rejoint celle du bas
    for (const e of eyes) {
      const slant = -p.slant * 15 * Math.min(1, up * 1.6);
      const edge = (u) => Math.max(Vc * arc(u) + slant * u * arc(u), -Vl * arc(u));
      e.u.uGaze.value.set(gx * 15, gy * 14); e.u.uIris.value = p.iris; e.u.uPupil.value = p.pupil; e.u.uLid.value = Vc;
      const S1 = (u) => Math.sin(u * Math.PI / 2);                                        // points resserrés aux coins
      e.upper.userData.fill((i, j) => { const u = S1(i * 2 - 1), x = 51 * u, top = 58 * arc(u); if (j === 1) return flush(e, x * 1.2, top * 1.17); const k = j / 0.875, v = edge(u) + (Math.max(top, edge(u)) - edge(u)) * k; return e.at(x, v, lidH(x, v)); });
      e.lower.userData.fill((i, j) => { const u = S1(i * 2 - 1), x = 51 * u, bot = -58 * arc(u); if (j === 1) return flush(e, x * 1.2, bot * 1.17); const k = j / (5 / 6), v = -Vl * arc(u) + (Math.min(bot, -Vl * arc(u)) + Vl * arc(u)) * k; return e.at(x, v, lidH(x, v) - 0.4); });
      blendSkin(e.upper, 0.12); blendSkin(e.lower, 0);
      // Trait de cils le long de la paupière, plus épais vers l'extérieur
      const th = (u) => (female ? 3.6 : 2.4) * (0.55 + 0.45 * (u + 1) / 2 + 0.25 * arc(u));
      e.line.userData.fill((i, j) => { const u = S1(i * 2 - 1), x = 51.5 * u, v = edge(u) + (j * 2 - 1) * th(u); return e.at(x, v, lidH(x, Math.max(-57, Math.min(57, v))) + (j === 0.5 ? 2.6 : 0.4)); });
      e.lashes.forEach((m, k) => {
        const u = [0.48, 0.7, 0.88][k], x0 = 51 * u, v0 = edge(u), open = Math.min(1, up * 1.4), a = (0.95 - 0.27 * k) * open - (0.75 - 0.2 * k) * (1 - open), L = [17, 20, 19][k];
        m.userData.fill((i, j) => { const w = 3.6 * (1 - i) ** 0.8 * (j * 2 - 1), bend = 5 * i * i; return e.at(x0 + Math.cos(a) * L * i - Math.sin(a) * (w + 0), v0 + Math.sin(a) * L * i + Math.cos(a) * w + bend * open, lidH(x0, v0) + 1.5 - 3 * i + (j === 0.5 ? 1.5 : 0)); });
      });
      // Sourcil en relief
      e.brow.userData.fill((i, j) => {
        const t = i * 2 - 1, x = 80 + 35 * t, inn = (1 - t) / 2, out = (1 + t) / 2, ed = j * 2 - 1;
        const y = (female ? 34 : 27) + p.by * (female ? 1 : 0.6) + p.bi * inn ** 1.3 + p.bo * out ** 1.5 + p.arch * (1 - t * t) - 3 * t + ed * (female ? 5.6 : 7.8) * (0.32 + 0.68 * arc(t * 0.98)) * (1.12 - 0.3 * out);
        return [e.s * x, y, headZ(x, y) + 1 + 6 * (1 - ed * ed)];
      });
      e.wrinkles.forEach((m, k) => m.userData.fill((i, j) => { const x = 141 + 19 * i, y = -30 - k * 13 + (k ? -7 : 5) * i + (j - 0.5) * 3 * (1 - i * 0.7); return [e.s * x, y, headZ(x, y) + 1.2]; }));
    }
    // Bouche
    const o = Math.max(0, p.open), c = -118 - 0.08 * o, w = p.w, zM = (x, y) => headZ(x, y) + Math.max(0, -130 - y) * 0.5;     // vers le menton, un peu en avant de la peau
    const yT = (t) => c + p.smile * (t * t - 0.35) + o * 0.36 * arc(t), yB = (t) => c + p.smile * (t * t - 0.35) - o * 0.64 * arc(t) ;
    const aM = mouth.geometry.attributes.aM, T = (i) => Math.sin((i * 2 - 1) * Math.PI / 2);
    mouth.visible = o > 0.8;
    uM.uTeeth.value = Math.min(p.teeth, o * 0.42); uM.uTongue.value = p.tongue; uM.uOpen.value = o;
    if (mouth.visible) mouth.userData.fill((i, j, n) => { const t = T(i), a = yT(t), b = yB(t), y = a + (b - a) * j, x = w * t; aM.setXYZ(n, t, a - y, y - b); return [x, y, zM(x, y) + 2.2]; });
    const lip = (f, side) => (i, j) => {
      const t = T(i), ed = j * 2 - 1, thick = (female ? 3.5 : 2.7) * (0.5 + 0.5 * arc(t)) * (side < 0 ? 1.12 : 1), x = w * t * 1.03, y = f(t) + side * thick * 0.45 + ed * thick;
      return [x, y, zM(x, y) + 2 + 3 * (1 - ed * ed)];
    };
    lipT.userData.fill(lip(yT, 1)); lipB.userData.fill(lip(yB, -1));
    // Goutte qui perle à la tempe puis glisse
    const cyc = (time * 0.45) % 1, dy = 26 - 62 * cyc * cyc, ds = Math.max(0, p.drop) * Math.min(1, cyc * 6) * Math.min(1, (1 - cyc) * 7);
    drop.visible = ds > 0.03;
    if (drop.visible) { drop.scale.set(10.5 * ds, 12 * ds, 7 * ds); drop.position.set(155, dy, headZ(155, dy) + 3); drop.rotation.y = 0.8; }
  }

  // --- Vie du visage : ressorts, clignements, petits mouvements des yeux
  const cur = { ...N }, vel = Object.fromEntries(KEYS.map((k) => [k, 0]));
  let first = true, blinkT = 9, nextBlink = 0.8 + Math.random() * 2, gx = 0, gy = 0, sx = 0, sy = 0, nextSac = 0;
  const api = { group, cur, wide() { nextBlink = Math.max(nextBlink, 1.3); }, update(time, dt, { expr = 'normal', gaze = [0, 0], talk = 0 }) {
    const T = EXPR[expr] ?? N;
    for (const k of KEYS) {
      if (first) { cur[k] = T[k]; continue; }
      const stiff = k === 'up' && expr !== 'dort' && cur.up < 0.3 ? 14 : 150, damp = 2 * Math.sqrt(stiff) * (k === 'up' || k === 'low' ? 0.85 : 0.66);    // réveil : paupières lentes
      const h = Math.min(dt, 1 / 30); vel[k] += ((T[k] - cur[k]) * stiff - vel[k] * damp) * h; cur[k] += vel[k] * h;
    }
    first = false;
    nextBlink -= dt; blinkT += dt;
    if (nextBlink <= 0 && T.up > 0.2) { blinkT = 0; nextBlink = Math.random() < 0.16 ? 0.28 : 2.2 + Math.random() * 2.6; }
    const blink = blinkT < 0.07 ? blinkT / 0.07 : blinkT < 0.1 ? 1 : blinkT < 0.24 ? 1 - (blinkT - 0.1) / 0.14 : 0;     // se ferme vite, s'ouvre plus lentement
    nextSac -= dt;
    if (nextSac <= 0) { const j = T.shake > 0.5 ? 0.2 : 0.11; sx = (Math.random() - 0.5) * 2 * j; sy = (Math.random() - 0.5) * 1.3 * j; nextSac = (T.shake > 0.5 ? 0.25 : 0.7) + Math.random() * 1.3; }
    const q = 1 - Math.exp(-dt * 26); gx += (gaze[0] + sx - gx) * q; gy += (gaze[1] + sy - gy) * q;
    const p = { ...cur }, sh = Math.max(0, cur.shake), tr = Math.sin(time * 33) * 0.6 + Math.sin(time * 47 + 1) * 0.4;
    p.w += sh * tr * 1.1; p.open += sh * (tr * 1.6 + (cur.open > 40 ? 5 * Math.sin(time * 11) : 0)) * Math.min(1, cur.open / 8); p.bi += sh * tr * 0.8;
    if (talk) { const m = Math.max(0, Math.sin(time * 15) * 0.6 + Math.sin(time * 9.3 + 1) * 0.55 + 0.25) * talk; p.open += 23 * m; p.w -= 7 * m * (0.5 + 0.5 * Math.sin(time * 6)); p.teeth = Math.max(p.teeth, 6 * m); p.tongue = Math.max(p.tongue, 0.5 * m); p.by += 4 * Math.sin(time * 3.1) * talk; }
    draw(p, gx, gy, blink, time);
  } };
  return api;
}
