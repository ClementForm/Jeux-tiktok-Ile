// Mer animée avec des reflets doux
// - maillage plus fin près de l'île, plus grossier au large (performance)
// - lagon transparent près du rivage (on voit le sable), bleu profond au large
// - écume sur le rivage + lignes de vagues qui arrivent sur la plage
import * as THREE from 'three';
import { ISLAND, heightAt, NOISE_GLSL, REEFS, reefWeight } from './island.js';

export function createSea() {
  // Grille resserrée au centre : x = signe(u) * |u|^1.7 * 200
  const N = 320, HALF = 200;
  const geo = new THREE.PlaneGeometry(2, 2, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const floor = new Float32Array(pos.count);
  const reefs = new Float32Array(pos.count);
  const remap = (u) => Math.sign(u) * Math.pow(Math.abs(u), 1.7) * HALF;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, remap(pos.getX(i)));
    pos.setZ(i, remap(pos.getZ(i)));
    const x = pos.getX(i), z = pos.getZ(i);
    floor[i] = heightAt(x, z);
    // À la surface, la ligne de vue passe un peu devant le récif immergé.
    for (const reef of REEFS) {
      reefs[i] = Math.max(reefs[i], reefWeight(x, z - reef.scale*0.68, reef));
    }
  }
  geo.setAttribute('reef', new THREE.BufferAttribute(reefs, 1));
  geo.setAttribute('seaFloor', new THREE.BufferAttribute(floor, 1));

  const uniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color('#46f2dc') },
    uMid: { value: new THREE.Color('#14b8e6') },
    uDeep: { value: new THREE.Color('#0757c4') },
    uFoam: { value: new THREE.Color('#efffff') },
    uRadii: { value: new THREE.Vector2(ISLAND.rx, ISLAND.rz) },
  };

  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.12,   // reflets du soleil et du ciel
    metalness: 0.0,
    transparent: true, // pour le lagon
    depthWrite: false, // les poissons proches de la surface sont teintés après le fond
  });

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float seaFloor, reef;
        uniform float uTime;
        varying vec2 vWorldXZ;
        varying float vWave, vDepth, vReef;`)
      .replace('#include <beginnormal_vertex>', `
        // Somme de vagues dans plusieurs directions : hauteur + pente (pour des normales lisses)
        float t = uTime;
        vec2 p = position.xz;
        vec2 D1 = vec2(0.32, 0.12), D2 = vec2(-0.18, 0.41), D3 = vec2(0.6, -0.5), D4 = vec2(-0.9, -0.7);
        float a1 = dot(p, D1) + t * 1.3, a2 = dot(p, D2) + t * 1.05, a3 = dot(p, D3) + t * 2.1, a4 = dot(p, D4) + t * 2.7;
        // Houle forte au large, presque nulle près du rivage (sinon l'eau "envahit" la plage)
        float va = atan(p.y, p.x);
        float vr = length(p / vec2(${ISLAND.rx.toFixed(2)}, ${ISLAND.rz.toFixed(2)})) / (1.0 + 0.1 * sin(3.0 * va + 1.0) + 0.06 * sin(5.0 * va + 2.0));
        float amp = mix(0.08, 1.0, smoothstep(1.15, 2.2, vr));
        float w = (sin(a1) * 0.22 + sin(a2) * 0.18 + sin(a3) * 0.08 + sin(a4) * 0.04) * amp;
        vec2 grad = (D1 * cos(a1) * 0.22 + D2 * cos(a2) * 0.18 + D3 * cos(a3) * 0.08 + D4 * cos(a4) * 0.04) * amp;
        vec3 objectNormal = normalize(vec3(-grad.x, 1.0, -grad.y));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y += w;
        vWave = w;
        vDepth = w - seaFloor;
        vReef = reef;
        vWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        ${NOISE_GLSL}
        uniform vec3 uShallow, uMid, uDeep, uFoam;
        uniform vec2 uRadii;
        varying vec2 vWorldXZ;
        varying float vWave, vDepth, vReef;

        // Cellules de Voronoï animées : renvoie la distance au bord de cellule (0 = sur le bord)
        float voro(vec2 p, float speed) {
          vec2 i = floor(p), f = fract(p);
          float d1 = 8.0, d2 = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y));
            vec2 h = vec2(nHash(i + o), nHash(i + o + 17.3));
            h = 0.5 + 0.4 * sin(uTime * speed + 6.2831 * h);
            float d = length(o + h - f);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
          }
          return d2 - d1;
        }
        // Relief de surface sans géométrie (même principe que le sol)
        vec3 seaPerturb(vec3 pos, vec3 n, float h) {
          vec3 dpdx = dFdx(pos), dpdy = dFdy(pos);
          float dhdx = dFdx(h), dhdy = dFdy(h);
          vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
          return normalize(abs(det) * n - grad);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Même contour que l'île (voir islandDist en JS) : r < 1 sur l'île
        float a = atan(vWorldXZ.y, vWorldXZ.x);
        float wob = 1.0 + 0.1 * sin(3.0 * a + 1.0) + 0.06 * sin(5.0 * a + 2.0);
        float r = length(vWorldXZ / uRadii) / wob;

        vec2 q = vWorldXZ;
        float depth = max(vDepth, 0.0);

        // --- Couleur selon la profondeur réelle : sable visible -> turquoise -> bleu ---
        vec3 col = mix(vec3(0.55, 0.98, 0.86), uShallow, smoothstep(0.0, 0.6, depth));
        col = mix(col, uMid, smoothstep(0.7, 3.0, depth));
        col = mix(col, uDeep, smoothstep(1.4, 2.6, r));
        // Crêtes de la houle plus claires
        col += vec3(0.08, 0.10, 0.10) * smoothstep(0.12, 0.4, vWave) * (1.0 - smoothstep(1.3, 1.8, r)); // pas au large (taches molles)

        // --- Caustiques : réseau de lumière qui ondule au fond du lagon ---
        // Deux couches de bruit "en crêtes" déformées : lignes de lumière souples et organiques
        vec2 cw = q * 0.9 + vec2(nNoise(q * 0.6 + uTime * 0.2), nNoise(q * 0.6 - uTime * 0.17)) * 1.2;
        float c1 = 1.0 - abs(nNoise(cw * 1.3 + uTime * 0.15) * 2.0 - 1.0);
        float c2 = 1.0 - abs(nNoise(cw * 1.7 - uTime * 0.12 + 7.0) * 2.0 - 1.0);
        float caus = pow(c1 * c2, 6.0);
        caus *= smoothstep(0.02, 0.25, depth) * (1.0 - smoothstep(0.3, 1.8, depth));
        col += vec3(0.2, 0.28, 0.24) * caus;

        // --- Rouleaux qui arrivent sur la plage : front raide côté plage, dos en pente douce ---
        float swellH = 0.0, foam = 0.0;
        if (r < 1.5) {
          float drift = nNoise(q * 0.9 + uTime * 0.15);
          // Même horloge que la lame de rivage (island.js) : le rouleau touche le bord quand la nappe démarre
          // Rivage découpé en 14 tronçons : chacun a sa vague (décalage propre), qui arrive parallèle à la plage
          float su = (a / 6.2831853 + 0.5) * 14.0;
          float sid = floor(su);
          float sBell = sin(fract(su) * 3.14159);   // 0 aux bords du tronçon, 1 au centre
          float phase = r * 2.5 + uTime / 7.0 + nHash(vec2(sid, 1.7));
          float f = fract(phase);
          float roll = smoothstep(0.0, 0.07, f) * (1.0 - smoothstep(0.07, 0.3, f));
          // Les rouleaux naissent au large, grossissent puis se brisent près du bord
          // Le rouleau va jusqu'au rivage (il devient une barre d'écume juste avant le sable)
          float life = smoothstep(1.3, 1.15, r) * smoothstep(0.0, 0.06, depth);
          // Rouleaux interrompus par endroits (pas des anneaux parfaits)
          // Taille de chaque vague (aléatoire), le rouleau s'efface aux bords du tronçon
          float seg = smoothstep(0.1, 0.55, sBell) * (0.3 + 0.7 * nHash(vec2(sid, floor(phase)) + 0.5));
          roll *= life * seg;
          swellH = roll;
          col = mix(col, vec3(0.6, 1.0, 0.92), roll * 0.35);         // dos du rouleau éclairé
          // Écume en bulles sur le front du rouleau
          float bubbles = 1.0 - smoothstep(0.0, 0.35, voro(q * 3.2, 1.5));
          float front = smoothstep(0.0, 0.03, f) * (1.0 - smoothstep(0.04, 0.15, f)) * life * seg;
          // Écume qui se défait en traînées derrière le front
          float trail = (1.0 - smoothstep(0.05, 0.22, f)) * smoothstep(0.015, 0.05, f) * life * seg;
          foam = clamp(front * (0.45 + 0.6 * bubbles) + trail * bubbles * 0.35, 0.0, 1.0);

          // --- Écume au contact du sable : le bord monte et descend (ressac) ---
          float swash = 0.06 * sin(uTime * 0.9 + a * 2.0);
          float edge = 1.0 - smoothstep(0.03, 0.28, depth + swash + (drift - 0.5) * 0.12);
          float lace = 1.0 - smoothstep(0.0, 0.22, voro(q * 3.6 + 5.0, 1.2));
          foam = max(foam, clamp(edge * (0.35 + 0.9 * lace) + edge * edge * 0.4, 0.0, 1.0));
        }
        // --- Large : grandes nappes de couleur + moutons d'écume qui apparaissent et disparaissent ---
        float farT = smoothstep(1.5, 2.6, r);
        float patchA = nFbm(q * 0.035 + vec2(uTime * 0.004, 0.0));
        col = mix(col, uDeep * vec3(0.7, 0.75, 0.85), smoothstep(0.45, 0.75, patchA) * farT * 0.6);   // zones plus sombres
        col += vec3(0.0, 0.05, 0.07) * smoothstep(0.55, 0.3, patchA) * farT;                           // zones plus claires
        // Moutons : petites crêtes étirées dans le sens du vent, en dentelle, qui naissent et s'effacent
        vec2 qc = vec2(q.x * 0.9 + q.y * 0.45, -q.x * 0.2 + q.y * 1.6);
        float capN = nFbm(qc * 0.45 + vec2(uTime * 0.06, uTime * 0.03));
        float capLife = nNoise(q * 0.15 + vec2(uTime * 0.15, -uTime * 0.1));
        float caps = smoothstep(0.7, 0.78, capN) * smoothstep(0.55, 0.8, capLife) * farT;
        caps *= 1.0 - smoothstep(0.0, 0.35, voro(q * 1.3, 0.8));
        foam = max(foam, caps * 0.6);
        diffuseColor.rgb = mix(col, uFoam, foam);
        // Lagon plus transparent : on voit le fond et les coraux
        float opacity = mix(0.3, 1.0, smoothstep(0.3, 2.2, depth));
        diffuseColor.a = mix(mix(opacity, 0.16, vReef), 1.0, foam);

        // Petites rides qui bougent + volume des rouleaux (normales seulement)
        float ripple = nFbm(q * 1.4 + vec2(uTime * 0.25, -uTime * 0.18)) + nFbm(q * 2.3 - vec2(uTime * 0.2, uTime * 0.12));
        float rippleFade = 1.0 - smoothstep(1.3, 2.4, r);   // au large : lisse (évite le scintillement)
        // Au large : vaguelettes plus grandes (taille à l'écran constante) qui cassent le reflet du ciel en traînées
        float chop = nFbm(q * 0.22 + vec2(uTime * 0.07, uTime * 0.035)) + 0.5 * nFbm(q * 0.5 - vec2(uTime * 0.09, 0.0));
        float seaH = ripple * 0.03 * rippleFade + swellH * 0.035 + chop * 0.45 * farT;
        // Surface moins lisse au large : évite les petits reflets de soleil qui scintillent
        float seaRough = mix(0.3, 0.55, smoothstep(1.1, 3.0, r));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = seaRough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = seaPerturb(-vViewPosition, normal, seaH);`)
      // Reflets plafonnés : ils ne passent plus le seuil du bloom (sinon points brillants)
      .replace('#include <opaque_fragment>', `outgoingLight = min(outgoingLight, vec3(0.95));
        #include <opaque_fragment>`);
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mer';
  mesh.receiveShadow = false; // pas d'ombres des palmes sur l'eau (sinon grésillement de petits points)
  mesh.userData.update = (time) => { uniforms.uTime.value = time; };
  return mesh;
}
