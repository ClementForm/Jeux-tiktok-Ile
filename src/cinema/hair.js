// Cheveux des films : de fines mèches peintes qui suivent la coiffure et un reflet doux en travers, comme sur un jouet verni.
// Le sens des mèches vient de Blender (couche « Cheveux » : tour de la mèche, longueur, nombre de cheveux).
import * as THREE from 'three';

const prepared = new WeakMap(), mats = new WeakMap();

// aHair = (place autour, longueur 0-1, nombre de cheveux, 1 si cheveu) ; aComb = direction du cheveu
function prepare(g) {
  if (prepared.has(g)) return;
  prepared.set(g, true);
  const uv = g.attributes.uv, P = g.attributes.position, n = P.count, H = new Float32Array(n * 4), T = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = 1 - uv.getY(i), count = Math.floor(v + 1e-3);
    if (count >= 4) H.set([uv.getX(i), Math.max(0, v - count) / 0.99, count, 1], i * 4);
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ix = g.index;
  for (let f = 0; f < ix.count; f += 3) {
    const [i, j, k] = [ix.getX(f), ix.getX(f + 1), ix.getX(f + 2)];
    if (!H[i * 4 + 3] || !H[j * 4 + 3] || !H[k * 4 + 3]) continue;
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, j).sub(a); c.fromBufferAttribute(P, k).sub(a);
    const u1 = H[j * 4] - H[i * 4], u2 = H[k * 4] - H[i * 4], v1 = H[j * 4 + 1] - H[i * 4 + 1], v2 = H[k * 4 + 1] - H[i * 4 + 1], det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-9) continue;
    c.multiplyScalar(u1).addScaledVector(b, -u2).multiplyScalar(Math.sign(det)).normalize();
    for (const q of [i, j, k]) { T[q * 3] += c.x; T[q * 3 + 1] += c.y; T[q * 3 + 2] += c.z; }
  }
  g.setAttribute('aHair', new THREE.BufferAttribute(H, 4));
  g.setAttribute('aComb', new THREE.BufferAttribute(T, 3));
}

const NOISE = `
  varying vec4 vHair; varying vec3 vComb; float hairLine = 0.5;
  float hHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Bruit étiré le long du cheveu ; n = nombre de cases sur un tour (le dessin se raccorde)
  float hNoise(float u, float n, float y) {
    float x = u * n, i = floor(x), j = floor(y); vec2 f = vec2(x - i, y - j); f = f * f * (3.0 - 2.0 * f);
    float a = mod(i, n), b = mod(i + 1.0, n);
    return mix(mix(hHash(vec2(a, j)), hHash(vec2(b, j)), f.x), mix(hHash(vec2(a, j + 1.0)), hHash(vec2(b, j + 1.0)), f.x), f.y);
  }`;

export function paintHair(head) {
  if (!head.geometry.attributes.uv) return;
  prepare(head.geometry);
  if (!mats.has(head.material)) {
    const m = head.material.clone();
    m.customProgramCacheKey = () => 'cheveux';
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aHair; attribute vec3 aComb; varying vec4 vHair; varying vec3 vComb;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHair = aHair; vComb = normalMatrix * aComb;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (vHair.w > 0.5) {
    float n = floor(vHair.z + 0.5), t = vHair.y, u = vHair.x + 0.006 * sin(t * 9.0 + vHair.x * 25.0);
    float px = fwidth(vHair.x * n); px = px > 8.0 ? 1.0 : px;                              // de loin ou au sommet du crâne : le détail s'efface
    float lock = hNoise(u, floor(n * 0.25), t * 1.6), line = hNoise(u, n, t * 2.2 + 7.0), fine = hNoise(u, n * 3.0, t * 4.0 + 19.0);
    float k1 = 1.0 - smoothstep(0.35, 1.0, px), k2 = 1.0 - smoothstep(0.12, 0.4, px);
    hairLine = mix(0.5, line, k1);
    float gap = (1.0 - smoothstep(0.0, 0.16, abs(line - 0.42))) * k1;                      // sillons entre les mèches
    diffuseColor.rgb *= 1.0 + 0.30 * (lock - 0.5) + 0.42 * (hairLine - 0.5) + 0.22 * (fine - 0.5) * k2 - 0.20 * gap;
  }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  if (vHair.w > 0.5 && dot(vComb, vComb) > 1e-6) {
    vec3 hT = normalize(normalize(vComb) + normal * (0.30 * (hairLine - 0.5)));
    vec3 hH = normalize(normalize(vViewPosition) + normalize((viewMatrix * vec4(0.25, 1.0, 0.35, 0.0)).xyz));
    float d = dot(hT, hH), sheen = pow(max(0.0, 1.0 - d * d), 26.0) * smoothstep(0.0, 0.5, dot(normal, hH));
    // Reflet teinté par le cheveu et par la lumière reçue : il s'éteint dans l'ombre
    reflectedLight.directSpecular += (reflectedLight.directDiffuse + 0.6 * reflectedLight.indirectDiffuse) * sheen * 0.9 * (0.55 + 0.9 * hairLine);
  }`);
    };
    mats.set(head.material, m);
  }
  head.material = mats.get(head.material);
}
