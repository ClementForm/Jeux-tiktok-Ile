// Zone de danger : nappe posée sur le relief de l'île qui montre la zone qui va être touchée
// (rouge, rayée, qui pulse) puis, pour le tsunami, l'eau qui l'envahit et se retire.
// Formes possibles (réutilisées par toutes les catastrophes) :
//   - demi-plan : dot(p, dir) > c   (tsunami : tout ce qui est du côté de la vague)
//   - cercles   : jusqu'à MAX_DISCS cercles (éruption : un cercle par débris, requin)
// Un cercle « touché » perd son rouge et laisse une trace brûlée avec des braises qui s'éteignent.
import * as THREE from 'three';
import { heightAt, islandDist, ISLAND, NOISE_GLSL } from '../world/island.js';

const MAX_DISCS = 12;

export function createZone() {
  // Grille qui épouse le relief, un peu plus grande que l'île
  const W = ISLAND.rx * 2 + 4, D = ISLAND.rz * 2 + 4;
  const geo = new THREE.PlaneGeometry(W, D, 110, 140);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const radius = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, heightAt(x, z) + 0.04);
    radius[i] = islandDist(x, z);
  }
  geo.setAttribute('radius', new THREE.BufferAttribute(radius, 1));
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uMode: { value: 0 },                       // 0 = demi-plan, 1 = cercles
    uDir: { value: new THREE.Vector2(0, 1) },  // demi-plan : direction d'où vient le danger
    uC: { value: 0 },                          // demi-plan : limite (dot(p, dir) > c)
    // Cercles : (x, z, rayon, instant de l'impact ou -1 tant qu'il n'est pas touché)
    uDiscs: { value: Array.from({ length: MAX_DISCS }, () => new THREE.Vector4(0, 0, 0, -1)) },
    uDiscCount: { value: 0 },
    uWarn: { value: 0 },                       // 0..1 : visibilité de la zone rouge
    uWater: { value: 0 },                      // 0..1 : visibilité de l'eau
    uFront: { value: 99 },                     // l'eau couvre dot(p, dir) > uFront
    uFlow: { value: 1 },                       // 1 = l'eau avance dans l'île, -1 = elle se retire
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    vertexShader: `
      attribute float radius;
      varying vec2 vP;
      varying float vR;
      void main() {
        vP = position.xz;
        vR = radius;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime, uMode, uC, uWarn, uWater, uFront, uFlow;
      uniform vec2 uDir;
      uniform vec4 uDiscs[${MAX_DISCS}];
      uniform int uDiscCount;
      varying vec2 vP;
      varying float vR;
      ${NOISE_GLSL}
      void main() {
        // Distance signée au bord de la zone (positive à l'intérieur), en unités du monde
        float s = -99.0, burn = 0.0, embers = 0.0;
        if (uMode < 0.5) s = dot(vP, uDir) - uC;
        else for (int i = 0; i < ${MAX_DISCS}; i++) {
          if (i >= uDiscCount) break;
          vec4 d = uDiscs[i];
          float ds = d.z - length(vP - d.xy);
          if (d.w < 0.0) { s = max(s, ds); continue; }      // pas encore touché : zone rouge
          // Touché : sol brûlé irrégulier qui s'estompe, braises qui s'éteignent plus vite
          float age = uTime - d.w;
          float n = nFbm((vP - d.xy) * 1.6 + d.xy);
          float k = smoothstep(-0.2, 0.6, ds * 0.9 + (n - 0.5) * 1.2);
          burn = max(burn, k * (1.0 - smoothstep(3.0, 6.0, age)));
          embers = max(embers, k * smoothstep(0.55, 0.75, nFbm((vP - d.xy) * 3.0 - age * 0.3)) * (1.0 - smoothstep(0.5, 2.5, age)));
        }
        float island = 1.0 - smoothstep(0.96, 1.04, vR);
        float aa = fwidth(s) * 1.5;

        // Zone rouge : teinte, rayures qui défilent, bord épais clair, le tout pulse
        float inside = smoothstep(-aa, aa, s);
        float pulse = 0.85 + 0.15 * sin(uTime * 7.0);
        float stripes = smoothstep(0.45, 0.55, fract((vP.x + vP.y) * 0.45 - uTime * 0.6));
        float border = (1.0 - smoothstep(0.18, 0.18 + aa * 2.0, abs(s - 0.12))) * inside;
        vec3 col = mix(vec3(0.85, 0.0, 0.02), vec3(1.0, 0.12, 0.06), stripes);
        col = mix(col, vec3(1.0, 0.92, 0.85), border);
        float a = (inside * (0.6 + 0.15 * stripes) + border * 0.8) * pulse * uWarn;
        // Traces de l'éruption : sol noirci et braises incandescentes (bloom)
        if (burn > 0.0) {
          vec3 scorch = mix(vec3(0.03, 0.02, 0.02), vec3(2.4, 0.55, 0.06), embers);
          col = mix(col, scorch, burn / max(a + burn, 0.001));
          a = max(a, burn * 0.85);
        }

        // Eau du tsunami : turquoise transparente, frange d'écume au front
        if (uWater > 0.0 && uMode < 0.5) {
          float w = dot(vP, uDir) - uFront;           // > 0 : déjà sous l'eau
          float wet = smoothstep(-0.05, 0.05, w) * inside;
          // Repère de l'eau : a = le long du front, d = dans le sens du courant
          float along = dot(vP, vec2(-uDir.y, uDir.x)), d = dot(vP, uDir);
          // Front d'écume épais et bouillonnant
          float n = nFbm(vec2(along * 1.1, d * 1.1 + uTime * 2.2 * uFlow));
          float foam = (1.0 - smoothstep(0.0, 0.8 + n * 1.4, w)) * wet;
          foam = smoothstep(0.3, 0.55, foam + (n - 0.5) * 0.6) * wet;
          // Eau turquoise transparente (plus profonde loin du front) et rides fines qui filent avec le courant
          float depthW = smoothstep(0.0, 6.0, w);
          vec3 water = mix(vec3(0.05, 0.7, 0.78), vec3(0.01, 0.38, 0.72), depthW);
          float rip = nNoise(vec2(along * 2.6, d * 2.6 + uTime * 3.2 * uFlow));
          water *= 0.9 + 0.2 * rip;
          water = mix(water, vec3(0.95, 1.0, 1.0), foam);
          float wa = wet * mix(0.62 + 0.22 * depthW, 0.95, foam) * uWater;
          col = mix(col, water, wet);
          a = mix(a, wa, wet);
        }
        gl_FragColor = vec4(col, a * island);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'zone-danger';
  mesh.renderOrder = 1;
  mesh.visible = false;

  let lastHit = -99; // dernier impact (les traces restent visibles quelques secondes)

  // Le point (x, z) est-il dans la zone ? (pour les cercles : un cercle pas encore touché)
  function inside(x, z) {
    const u = uniforms;
    if (u.uMode.value < 0.5) return x * u.uDir.value.x + z * u.uDir.value.y > u.uC.value;
    for (let i = 0; i < u.uDiscCount.value; i++) {
      const d = u.uDiscs.value[i];
      if (d.w < 0 && Math.hypot(x - d.x, z - d.y) < d.z) return true;
    }
    return false;
  }

  return {
    mesh,
    uniforms,
    inside,
    // Zone en demi-plan (tsunami)
    setHalfPlane(dx, dz, c) {
      uniforms.uMode.value = 0;
      uniforms.uDir.value.set(dx, dz);
      uniforms.uC.value = c;
    },
    // Zone en cercles : liste de { x, z, r } (éruption, requin)
    setDiscs(discs) {
      uniforms.uMode.value = 1;
      uniforms.uDiscCount.value = Math.min(MAX_DISCS, discs.length);
      uniforms.uDiscs.value.forEach((v, i) => {
        const d = discs[i];
        if (d) v.set(d.x, d.z, d.r, -1); else v.set(0, 0, 0, -1);
      });
    },
    // Le cercle i vient d'être touché à l'instant t
    hitDisc(i, t) {
      uniforms.uDiscs.value[i].w = t;
      lastHit = t;
    },
    update(t) {
      uniforms.uTime.value = t;
      mesh.visible = uniforms.uWarn.value > 0.001 || uniforms.uWater.value > 0.001 || t - lastHit < 6;
    },
  };
}
