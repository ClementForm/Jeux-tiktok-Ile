// Modèles 3D : charge public/models/<nom>.glb (modélisés dans Blender, voir tools/blender/)
// s'il est déclaré dans CONFIG.glbModels, sinon utilise la version de secours générée en code.
// FINISH ajoute ensuite ce qui est animé en code (ex. la lave du volcan).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

const loader = new GLTFLoader();
const cache = {};

export async function loadModel(name) {
  if (!cache[name]) {
    cache[name] = (CONFIG.glbModels.includes(name)
      ? loader.loadAsync(`/models/${name}.glb`).then((g) => g.scene)
      : Promise.resolve(BUILDERS[name]())
    ).then((model) => {
      model.name = name;
      model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      FINISH[name]?.(model);
      return model;
    });
  }
  return (await cache[name]).clone();
}

// ---------- Modèles générés en code ----------

// Matériaux partagés (même palette pour tous les modèles)
const MAT = {
  trunk: new THREE.MeshStandardMaterial({ color: '#9a6232', flatShading: true, roughness: 0.9 }),
  leaf: new THREE.MeshStandardMaterial({ color: '#2fbf3a', flatShading: true, roughness: 0.8, side: THREE.DoubleSide }),
  coconut: new THREE.MeshStandardMaterial({ color: '#6b3d1f', flatShading: true, roughness: 0.9 }),
  rock: new THREE.MeshStandardMaterial({ color: '#9aa3ad', flatShading: true, roughness: 0.95 }),
};

// Tronc courbé : segments de cylindre empilés qui penchent de plus en plus
function trunkGeometry() {
  const parts = [];
  const n = 6, h = 0.55;
  for (let i = 0; i < n; i++) {
    const r0 = 0.2 - i * 0.018, r1 = 0.2 - (i + 1) * 0.018;
    const g = new THREE.CylinderGeometry(r1, r0, h, 6);
    const s = i / n;
    g.rotateZ(-0.12 * s * 2);
    g.translate(0.9 * s * s, h * (i + 0.5), 0);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// Une feuille de palmier : nervure arquée, bords repliés en V
function leafGeometry() {
  const L = 2.1;
  const widths = [0, 0.38, 0.42, 0.28, 0];
  const verts = [];
  const spine = [], left = [], right = [];
  for (let i = 0; i < widths.length; i++) {
    const s = i / (widths.length - 1);
    const x = s * L, y = 0.55 * s - 1.25 * s * s, w = widths[i];
    spine.push([x, y, 0]);
    left.push([x, y - w * 0.35, -w]);
    right.push([x, y - w * 0.35, w]);
  }
  for (let i = 0; i < widths.length - 1; i++) {
    verts.push(...spine[i], ...left[i], ...left[i + 1]);
    verts.push(...spine[i], ...left[i + 1], ...spine[i + 1]);
    verts.push(...spine[i], ...right[i + 1], ...right[i]);
    verts.push(...spine[i], ...spine[i + 1], ...right[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

// Géométries partagées entre tous les palmiers
let PALM_GEO;
function palmGeometries() {
  if (PALM_GEO) return PALM_GEO;
  const leaf = leafGeometry();
  const leaves = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const g = leaf.clone();
    g.rotateZ(0.15 * ((i % 2) ? 1 : -1));
    g.rotateY((i / count) * Math.PI * 2 + 0.3);
    leaves.push(g);
  }
  const nuts = [0, 1, 2].map((i) => {
    const g = new THREE.IcosahedronGeometry(0.14, 0);
    const a = (i / 3) * Math.PI * 2;
    g.translate(Math.cos(a) * 0.16, -0.15, Math.sin(a) * 0.16);
    return g;
  });
  PALM_GEO = { trunk: trunkGeometry(), leaves: mergeGeometries(leaves), nuts: mergeGeometries(nuts) };
  return PALM_GEO;
}

// ---------- Volcan ----------
// Profil du cône, de la base au fond du cratère : [rayon, hauteur]
// 0-4 : flancs extérieurs, 5 : bord du cratère, 6 : bord intérieur, 7 : fond
const PROFILE = [[5.6, -0.6], [4.6, 0.9], [3.6, 2.6], [2.7, 4.3], [1.95, 5.9], [1.5, 6.9], [1.15, 6.7], [0.85, 6.5]];
const RIM = 5;

// Arêtes du volcan : le rayon varie avec l'angle
const ridge = (a) => 0.09 * Math.sin(5 * a + 1) + 0.05 * Math.sin(8 * a + 2) + 0.03 * Math.sin(13 * a);

// Point de la surface pour un anneau (éventuellement fractionnaire) et un angle
function volcanoPoint(i, a) {
  const i0 = Math.min(Math.floor(i), PROFILE.length - 2), f = i - i0;
  const r = PROFILE[i0][0] + (PROFILE[i0 + 1][0] - PROFILE[i0][0]) * f;
  let y = PROFILE[i0][1] + (PROFILE[i0 + 1][1] - PROFILE[i0][1]) * f;
  if (i > 0 && i < RIM) y += 0.25 * Math.sin(7 * a + i);
  const rr = r * (1 + ridge(a) * (i < RIM ? 1 : 0.4));
  return new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
}

const VOLCANO_COLORS = {
  moss: new THREE.Color('#45b13a'),
  base: new THREE.Color('#5b4a45'),
  mid: new THREE.Color('#3f3533'),
  top: new THREE.Color('#2b2423'),
  crater: new THREE.Color('#1c1514'),
};

function volcanoGeometry() {
  const S = 14; // nombre de faces autour
  const rand = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();
  const ring = (i) => Array.from({ length: S }, (_, j) => volcanoPoint(i, (j / S) * Math.PI * 2));
  const rings = PROFILE.map((_, i) => ring(i));
  const floor = new THREE.Vector3(0, PROFILE[PROFILE.length - 1][1] - 0.2, 0);

  const pos = [], col = [], flow = [];
  const c = new THREE.Color();
  const tri = (a, b, d, i) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    // Sans GLB, conserve le bassin et quelques filets sur le cône de secours.
    for (const p of [a, b, d]) {
      const angle = Math.atan2(p.x, p.z);
      flow.push(i > RIM ? 0 : Math.min(4, Math.abs(Math.sin(angle * 3)) * 3), 1 - p.y / 6.9);
    }
    // Couleur de la facette selon la hauteur (mousse en bas, basalte en haut, cratère sombre)
    const y = (a.y + b.y + d.y) / 3;
    if (i >= RIM) c.copy(VOLCANO_COLORS.crater);
    else if (i === 0) c.copy(rand() < 0.55 ? VOLCANO_COLORS.moss : VOLCANO_COLORS.base);
    else if (y < 3) c.copy(VOLCANO_COLORS.base);
    else if (y < 5) c.copy(VOLCANO_COLORS.mid);
    else c.copy(VOLCANO_COLORS.top);
    c.multiplyScalar(0.9 + rand() * 0.16);
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < S; j++) {
      const a = rings[i][j], b = rings[i][(j + 1) % S];
      const d = rings[i + 1][j], e = rings[i + 1][(j + 1) % S];
      tri(a, d, b, i);
      tri(b, d, e, i);
    }
  }
  // Fond du cratère
  const last = rings[rings.length - 1];
  for (let j = 0; j < S; j++) tri(last[j], floor, last[(j + 1) % S], RIM);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(flow, 2));
  g.computeVertexNormals();
  return g;
}

// ---------- Lave ----------
// Lave en fusion : matière orange-jaune très lumineuse, parcourue de veines rouges
// qui tourbillonnent (bruit fractal déformé) et coulent dans le sens de la pente.
// Les zones les plus chaudes (jaunes) dépassent le seuil du bloom.
export const LAVA_TIME = { value: 0 }; // animé par volcano.js

const LAVA_GLSL = `
  // Hash sans sinus : reste précis même avec de grandes coordonnées (sinon rayures après quelques minutes)
  float lavaHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float lavaNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lavaHash(i), lavaHash(i + vec2(1.0, 0.0)), f.x),
               mix(lavaHash(i + vec2(0.0, 1.0)), lavaHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float lavaFbm(vec2 p) {
    float v = 0.0, amp = 0.5;
    for (int i = 0; i < 4; i++) { v += amp * lavaNoise(p); p *= 2.03; amp *= 0.5; }
    return v;
  }
  // p : coordonnées (déjà décalées dans le sens de l'écoulement), heat : 0 froid -> 1 chaud
  vec3 lavaColor(vec2 p, float heat, float t) {
    vec2 q = vec2(lavaFbm(p + vec2(0.0, t * 0.15)), lavaFbm(p + vec2(5.2, 1.3) - vec2(t * 0.1, 0.0)));
    float n = lavaFbm(p + 1.8 * q) + (heat - 0.5) * 0.3;
    vec3 deep = vec3(0.35, 0.025, 0.0);   // veines rouge sombre
    vec3 mid  = vec3(1.25, 0.22, 0.01);    // orange
    vec3 hot  = vec3(2.2, 0.85, 0.08);     // jaune incandescent (bloom)
    vec3 c = mix(deep, mid, smoothstep(0.36, 0.5, n));
    c = mix(c, hot, smoothstep(0.58, 0.74, n));
    return c * (1.0 + 0.08 * sin(t * 2.0 + p.y * 3.0));
  }
`;

// Le modèle Blender fournit dans ses UV la distance à la veine la plus proche
// (0 au centre, 1 au bord) et la progression du cratère vers le pied.
function volcanoMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = LAVA_TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; varying vec2 vFlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position; vFlow = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec3 vLocal;
        varying vec2 vFlow;
        ${LAVA_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 st = vLocal.xy + vec2(0.65, -0.5) * vLocal.z;
        float rock = lavaFbm(st * vec2(3.2, 1.7));
        diffuseColor.rgb *= 0.59 + 0.68 * rock + 0.19 * lavaNoise(st * 16.0);

        float depth = vFlow.y;
        float d = vFlow.x + (rock - 0.5) * 0.48;
        float edge = clamp(fwidth(d) * 0.52, 0.10, 0.42);
        float mask = 1.0 - smoothstep(0.91 - edge, 0.91 + edge, d);
        float heat = 1.0 - smoothstep(0.0, 1.05, d);
        float pool = 1.0 - smoothstep(0.85, 1.2, length(vLocal.xz));
        vec3 glow = vec3(0.59, 0.052, 0.002) * exp(-1.68 * max(d - 0.9, 0.0)) * (1.0 - smoothstep(2.5, 3.9, d));
        glow += vec3(0.65, 0.09, 0.002) * pool;
        if (mask > 0.0) {
          vec2 uvLava = mix(vec2(vLocal.x * 1.55 + vLocal.z, depth * 6.0 - uTime * 0.47),
                            vLocal.xz * 1.7 + uTime * 0.09, pool);
          vec3 molten = lavaColor(uvLava, 0.48 + 0.34*heat - 0.28*depth, uTime);
          vec3 core = mix(vec3(1.04, 0.043, 0.001), molten, 0.25 + 0.75 * heat);
          glow = mix(glow, core + vec3(0.85, 0.10, 0.0) * heat, mask);
          diffuseColor.rgb *= 1.0 - mask;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Légères stries dans le sens de la pente sur les pans de basalte.
        vec3 dxRock = dFdx(-vViewPosition), dyRock = dFdy(-vViewPosition);
        vec3 rx = cross(dyRock, normal), ry = cross(normal, dxRock);
        float detRock = dot(dxRock, rx);
        vec3 slope = sign(detRock) * (dFdx(rock)*rx + dFdy(rock)*ry);
        normal = normalize(max(abs(detRock), 0.0000001)*normal - 0.065*slope*(1.0-mask));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;');
  };
  return mat;
}

// Compléments en code appliqués après chargement (modèle Blender ou de secours)
const FINISH = {
  volcan(volcano) {
    const mat = volcanoMaterial();
    volcano.traverse((o) => { if (o.isMesh) o.material = mat; });
    volcano.userData.craterY = 6.72;
  },
  palmier(palm) {
    const crown = palm.getObjectByName('couronne');
    crown?.traverse((o) => {
      if (!o.isMesh) return;
      // Folioles très fines : l'ombre qu'elles se font entre elles et les reflets du soleil
      // créent des petits points qui scintillent. Feuilles mates et sans ombre reçue.
      o.receiveShadow = false;
      o.material = o.material.clone();
      o.material.roughness = 0.9;
      o.material.metalness = 0;
      o.material.specularIntensity = 0.2;
      o.material.envMapIntensity = 0.6;
    });
  },
};

const BUILDERS = {
  volcan() {
    const volcano = new THREE.Group();
    volcano.add(new THREE.Mesh(volcanoGeometry()));
    return volcano;
  },

  palmier() {
    const geo = palmGeometries();
    const palm = new THREE.Group();
    palm.name = 'palmier';
    const trunk = new THREE.Mesh(geo.trunk, MAT.trunk);
    // Couronne (feuilles + noix de coco) au sommet du tronc, animée par le vent
    const crown = new THREE.Group();
    crown.name = 'couronne';
    crown.position.set(0.9 * (5 / 6) ** 2 + 0.12, 0.55 * 6, 0);
    crown.add(new THREE.Mesh(geo.leaves, MAT.leaf), new THREE.Mesh(geo.nuts, MAT.coconut));
    palm.add(trunk, crown);
    palm.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return palm;
  },

  rocher() {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), MAT.rock);
    rock.name = 'rocher';
    rock.scale.set(1, 0.6, 0.8);
    rock.castShadow = true;
    rock.receiveShadow = true;
    return rock;
  },
};
