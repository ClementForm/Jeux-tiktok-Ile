// Relief continu de l'île, de la plage au pied du volcan.
// Exporte aussi des fonctions de forme utilisées par la mer et le placement des objets.
import * as THREE from 'three';

// Taille de l'île (demi-axes de l'ellipse) et position du volcan
export const ISLAND = { rx: 9.5, rz: 13, volcanoX: -1, volcanoZ: -8.5, volcanoR: 5 };

// Temps partagé pour les effets de vent (mis à jour par decor.js)
export const WIND_TIME = { value: 0 };

// Petit générateur aléatoire déterministe (même île à chaque lancement)
// Niveau de la mer vu par le sol (0 en jeu ; le mode cinéma le baisse quand la mer se retire)
export const SEA_LEVEL = { value: 0 };
// Sable détaillé (grains, coquillages, rides nettes) : 1 dans les films en gros plan, 0 en jeu (vue de loin)
export const GROUND_DETAIL = { value: 0 };

export function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

// Distance "normalisée" au centre : < 1 sur l'île, > 1 dans la mer.
// Le contour est déformé par quelques sinus pour éviter une ellipse parfaite.
export function islandDist(x, z) {
  const a = Math.atan2(z, x);
  const wobble = 1 + 0.1 * Math.sin(3 * a + 1) + 0.06 * Math.sin(5 * a + 2);
  return Math.hypot(x / ISLAND.rx, z / ISLAND.rz) / wobble;
}

const smooth = (a, b, t) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

// Part du volcan en un point (0 = pas de volcan, 1 = sommet)
function volcanoPart(x, z) {
  const d = Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ);
  return Math.max(0, 1 - d / ISLAND.volcanoR);
}

// Bruit de valeur (JS) pour les bosses du terrain
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
function fbm2(x, z) {
  return vnoise(x, z) * 0.6 + vnoise(x * 2.1 + 5, z * 2.1 + 9) * 0.3 + vnoise(x * 4.3 + 2, z * 4.3 + 7) * 0.1;
}

// Trois îlots sous-marins, avec un chenal libre devant la plage.
export const REEFS = [
  { x: -5.42, z: 14.85, scale: 0.88, side: -1 },
  { x: 3.42, z: 16.04, scale: 1.05, side: 1 },
  { x: 7.52, z: 11.22, scale: 0.61, side: 1 },
];

// La forme du haut-fond sert aussi à doser la transparence de l'eau au-dessus.
export function reefWeight(x, z, reef) {
  const d = Math.hypot((x - reef.x) / 2.8, (z - reef.z) / 1.95) / reef.scale;
  if (d >= 1.2) return 0;
  return 1 - smooth(0.37, 1.05, d + (fbm2(x * 0.7 + 3, z * 0.7) - 0.5) * 0.29);
}

// Hauteur du terrain (niveau de la mer = 0)
export function heightAt(x, z) {
  const r = islandDist(x, z);
  let h;
  if (r < 1) {
    const t = 1 - r;
    const grassZone = smooth(0.14, 0.3, t);
    h = 0.15 + smooth(0, 0.1, t) * 0.35   // plage
      + grassZone * 0.55;                  // plateau d'herbe
    // Petites collines douces sur l'herbe (uniquement vers le haut, pour rester en herbe)
    const hills = Math.max(0, fbm2(x * 0.22 + 3, z * 0.22 + 1) - 0.38);
    h += hills * 1.05 * smooth(0.2, 0.4, t);
    // Bosses plus petites (mottes de terre)
    h += (fbm2(x * 0.8, z * 0.8) - 0.5) * 0.11 * grassZone;
    // Dunes douces sur la plage
    h += Math.sin(x * 0.7 + z * 0.35 + fbm2(x * 0.3, z * 0.3) * 4) * 0.05 * smooth(0.02, 0.1, t) * (1 - grassZone);
  } else {
    h = 0.15 - (r - 1) * 6; // pente sous l'eau
    for (const reef of REEFS) {
      const weight = reefWeight(x, z, reef);
      const top = -0.22 - 1.05 * reef.scale;
      if (top > h) h += (top - h) * weight;
    }
  }
  // Socle du volcan (le volcan lui-même est un modèle à part, voir volcano.js)
  const v = volcanoPart(x, z);
  if (v > 0) h += Math.pow(v, 1.2) * 2;
  return h;
}

// Bruit GLSL partagé (valeur + fractal), utilisé pour varier les couleurs du sol
export const NOISE_GLSL = `
  float nHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float nNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(nHash(i), nHash(i + vec2(1.0, 0.0)), f.x),
               mix(nHash(i + vec2(0.0, 1.0)), nHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float nFbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * nNoise(p); p *= 2.07; a *= 0.5; }
    return v;
  }
`;

export function createIsland() {
  // Terrain lisse et fin (pas de facettes visibles)
  const size = 40, seg = 220;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const radius = new Float32Array(pos.count);
  const reefShade = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    radius[i] = islandDist(x, z);
    // Ombre diffuse sur le sable, plus soutenue au contact des roches.
    for (const reef of REEFS) {
      const d = Math.hypot((x - reef.x + 0.1) / 1.65, (z - reef.z + 0.06) / 0.99) / reef.scale;
      if (d < 1.6) reefShade[i] = 1 - smooth(0.15, 1.6, d);
    }
    pos.setY(i, heightAt(x, z));
  }
  geo.setAttribute('reefShade', new THREE.BufferAttribute(reefShade, 1));
  geo.setAttribute('radius', new THREE.BufferAttribute(radius, 1));
  geo.computeVertexNormals();

  // Sol calculé dans le shader : couleurs, petit relief (normales) et brillance.
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WIND_TIME;
    shader.uniforms.uSea = SEA_LEVEL;
    shader.uniforms.uDetail = GROUND_DETAIL;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float radius, reefShade; varying float vRadius, vReefShade; varying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvReefShade = reefShade; vRadius = radius; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vRadius, vReefShade;
        varying vec3 vWPos;
        uniform float uTime, uSea, uDetail;
        ${NOISE_GLSL}
        // Incline la normale selon une "carte de hauteur" procédurale (relief sans géométrie en plus)
        vec3 groundPerturb(vec3 pos, vec3 n, float h) {
          vec3 dpdx = dFdx(pos), dpdy = dFdy(pos);
          float dhdx = dFdx(h), dhdy = dFdy(h);
          vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
          return normalize(abs(det) * n - grad);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vWPos.xz;
        float h = vWPos.y;
        float broad = nFbm(q * 0.21 + 5.2);
        float mottle = nFbm(q * 0.62 + broad * 1.8);
        float flecks = nFbm(q * 2.45 + 7.7);
        float grain = nNoise(q * 13.0);

        // Plage vanille et ocre. Les rides du sable suivent la courbe du rivage.
        float coast = vRadius + 0.024*(mottle - 0.5) + 0.008*(flecks - 0.5);
        float wet = 1.0 - smoothstep(0.20, 0.46, h + 0.09*(flecks - 0.5));
        float ridges = sin(141.0 * coast + 4.5 * broad + mottle);
        float ripples = ridges * (0.32 + 0.68 * smoothstep(0.26, 0.66, mottle));
        vec3 sand = mix(vec3(0.85, 0.49, 0.18), vec3(1.0, 0.79, 0.43),
                        smoothstep(0.19, 0.70, 0.6*broad + 0.4*mottle));
        // Films : sable de Phuket plus clair et doré (moins orange)
        sand = mix(sand, mix(vec3(0.89, 0.70, 0.45), vec3(1.0, 0.87, 0.63),
                             smoothstep(0.19, 0.70, 0.6*broad + 0.4*mottle)), uDetail);
        sand *= 0.93 + 0.11*flecks + 0.038*ripples + 0.06*(grain - 0.5);

        // --- Détail fin des films : n'apparaît que de près (taille du pixel au sol), pour ne pas scintiller au loin ---
        float fw = length(fwidth(q));
        float near1 = uDetail * (1.0 - smoothstep(0.010, 0.030, fw));  // grains moyens, rides nettes
        float near2 = uDetail * (1.0 - smoothstep(0.004, 0.010, fw));  // grains fins
        float g1 = nNoise(q * 34.0), g2 = nNoise(q * 90.0 + 3.1);
        // Rides du vent au profil dissymétrique (pente douce face au vent, crête nette)
        float rph = fract((141.0 * coast + 4.5 * broad + mottle) / 6.2831853);
        float ridge = smoothstep(0.0, 0.75, rph) * (1.0 - smoothstep(0.75, 1.0, rph));
        // Grains isolés : quelques éclats de coquillage clairs et grains sombres (petits points ronds)
        vec2 cq = q * 60.0, ci = floor(cq);
        float rh = nHash(ci);
        float dotG = 1.0 - smoothstep(0.16, 0.3, length(fract(cq) - 0.5 - (vec2(nHash(ci + 7.1), nHash(ci + 3.3)) - 0.5) * 0.4));
        sand *= 1.0 + near1 * (0.10 * (g1 - 0.5) + 0.07 * (ridge - 0.5)) + near2 * 0.12 * (g2 - 0.5);
        sand = mix(sand, vec3(1.0, 0.96, 0.88), near2 * dotG * step(0.955, rh) * 0.85);
        sand = mix(sand, sand * 0.55, near2 * dotG * step(rh, 0.05));

        vec3 wetC = mix(vec3(0.69, 0.34, 0.12) * (0.86 + 0.25*mottle), vec3(0.67, 0.51, 0.32) * (0.88 + 0.22*mottle), uDetail);
        sand = mix(sand, wetC * (1.0 + near1 * 0.08 * (g1 - 0.5)), wet);
        sand = mix(vec3(0.095, 0.60, 0.49), sand, smoothstep(-0.37, 0.12, h - uSea));
        // Fond découvert quand la mer se retire (vidéos) : sable mouillé brillant, rides laissées par l'eau,
        // flaques dans les creux qui reflètent le ciel, quelques algues
        float seabed = (1.0 - smoothstep(-0.12, 0.04, h)) * smoothstep(-0.02, 0.12, h - uSea);
        float bedRip = sin(330.0 * coast + 9.0 * broad + 3.0 * mottle);              // rides de courant, serrées
        float pn = nFbm(q * 0.8 + 11.0) + 0.025 * bedRip;
        float puddle = smoothstep(0.60, 0.63, pn) * uDetail;
        float deep = smoothstep(0.63, 0.72, pn);                                     // milieu de la flaque, plus profond
        float halo = (smoothstep(0.55, 0.60, pn) - puddle) * uDetail;               // sable plus mouillé autour
        vec3 bed = mix(sand * vec3(0.62, 0.56, 0.5), vec3(0.26, 0.17, 0.09) * (0.9 + 0.2 * mottle), uDetail);
        bed *= 1.0 + 0.10 * bedRip * uDetail;
        bed = mix(bed, mix(vec3(0.16, 0.30, 0.12), vec3(0.30, 0.34, 0.16), uDetail),
                  smoothstep(0.55, 0.75, flecks + 0.3*mottle - 0.15) * mix(0.75, 0.4, uDetail));
        bed *= 1.0 - 0.25 * halo;
        // Flaque : bord clair (eau peu profonde sur le sable), milieu bleu qui reflète le ciel
        vec3 pud = mix(vec3(0.24, 0.27, 0.24), vec3(0.08, 0.24, 0.36), deep);
        pud += 0.10 * smoothstep(0.4, 0.8, nNoise(q * 6.0 + uTime * 0.3)) * deep;   // petits reflets qui bougent
        bed = mix(bed, pud, puddle);                       // flaque : reflet du ciel
        sand = mix(sand, bed, seabed);

        sand *= 1.0 - vReefShade * (0.92 + 0.15*(flecks - 0.5));

        // Clairière ensoleillée, verts plus froids sous les palmiers et sur les talus.
        float edge = smoothstep(0.39, 0.82, coast);
        float light = 0.52*broad + 0.34*mottle + 0.14*flecks - 0.17*edge;
        vec3 grass = mix(vec3(0.018, 0.185, 0.048), vec3(0.079, 0.420, 0.046),
                         smoothstep(0.18, 0.47, light));
        grass = mix(grass, vec3(0.275, 0.6, 0.063), smoothstep(0.41, 0.74, light));
        grass *= 0.89 + 0.23*flecks;
        // Les petits lobes d'herbe se détachent sur un liseré de sable ombragé.
        float bank = h - 0.712 + (mottle - 0.5)*0.46 + (flecks - 0.5)*0.23 + (grain - 0.5)*0.031;
        float cover = smoothstep(-0.042, 0.055, bank);
        sand *= 1.0 - 0.37*smoothstep(-0.12, 0.01, bank);
        grass = mix(grass * vec3(1.45, 1.04, 0.60), grass, smoothstep(0.0, 0.12, bank));
        // Rafales de vent : bandes plus claires qui glissent sur l'herbe (herbe couchée qui reflète la lumière)
        float windWave = nFbm(vec2(dot(q, vec2(0.8, 0.5)) * 0.35 - uTime * 0.55, dot(q, vec2(-0.5, 0.8)) * 0.25));
        grass *= 1.0 + 0.28 * smoothstep(0.45, 0.75, windWave);
        vec3 col = mix(sand, grass, cover);

        // Terre volcanique entre les éboulis et les premières pousses.
        float dist = distance(q, vec2(${ISLAND.volcanoX.toFixed(2)}, ${ISLAND.volcanoZ.toFixed(2)}));
        float ash = 1.0 - smoothstep(5.43, 6.24, dist + 0.83*(mottle - 0.5) + 0.43*(flecks - 0.5));
        diffuseColor.rgb = mix(col, vec3(0.095, 0.056, 0.038)*(0.65 + 0.7*flecks), ash);

        // --- Lame de rivage (vue de haut) ---
        // La vague brisée monte vite sur le sable : front d'écume blanc, eau mousseuse en traînées derrière.
        // Puis elle redescend lentement : l'écume se défait et il reste une marque de sable mouillé brillant.
        // Chaque portion de plage a son propre rythme.
        float ang = atan(q.y, q.x);
        // Mêmes tronçons que les rouleaux (sea.js) : toute la nappe d'un tronçon monte d'un bloc
        float su = (ang / 6.2831853 + 0.5) * 14.0;
        float sid = floor(su);
        float sBell = sin(fract(su) * 3.14159);
        float sOff = nHash(vec2(sid, 1.7));
        // Même horloge que les rouleaux (sea.js) : 2.5625 = 2.5 x rayon du rivage (1.025)
        // -> la nappe démarre quand le rouleau arrive sur le sable
        float cyc = uTime / 7.0 + sOff + 2.5625;
        float ph = fract(cyc);
        float up = smoothstep(0.0, 0.2, ph);                       // montée rapide
        float run = ph < 0.2 ? up : 1.0 - smoothstep(0.2, 1.0, ph); // descente lente
        // Hauteur atteinte = taille du rouleau qui arrive (même bruit que les segments de rouleau)
        // Forme en langue : la nappe monte haut au centre du tronçon, presque pas sur ses bords
        float waveSeg = smoothstep(0.1, 0.55, sBell) * (0.3 + 0.7 * nHash(vec2(sid, floor(cyc)) + 0.5));
        float strength = waveSeg;
        float maxReach = 0.22 * strength;
        float lip = (nFbm(vec2(ang * 22.0, uTime * 0.25)) - 0.5) * 0.035;      // front irrégulier
        float reach = 0.22 * strength * run + lip * strength;
        float beach = (1.0 - cover) * (1.0 - ash) * smoothstep(-0.05, 0.02, h) * (1.0 - smoothstep(-0.02, -0.2, uSea)); // pas de vagues sur le rivage quand la mer s'est retirée
        float dEdge = reach - h;                                    // > 0 : sous la nappe
        float sheet = smoothstep(0.0, 0.012, dEdge) * beach;

        // Sable sous la nappe : simplement mouillé (plus foncé, plus saturé), reflet du ciel léger
        vec3 wetSand = diffuseColor.rgb * vec3(0.62, 0.58, 0.55) + vec3(0.02, 0.04, 0.05);
        // Marque laissée par la vague : sable mouillé jusqu'où l'eau est montée, qui sèche peu à peu
        // Mouillé seulement là où l'eau est déjà passée : pendant la montée = niveau actuel, ensuite = point le plus haut
        float wetLevel = (ph < 0.2 ? 0.22 * strength * up : maxReach) + lip * strength;
        float mark = smoothstep(0.0, 0.015, wetLevel - h) * beach * (1.0 - smoothstep(0.3, 1.0, ph)) * (1.0 - sheet);
        diffuseColor.rgb = mix(diffuseColor.rgb, wetSand, max(sheet * 0.85, mark * 0.6));

        // Écume : traînées parallèles au rivage, denses au front, qui s'effilochent vers la mer
        float streak = nFbm(vec2(ang * 38.0, dEdge * 55.0 - uTime * 0.3));
        float streak2 = nNoise(vec2(ang * 90.0, dEdge * 120.0));
        float front = (1.0 - smoothstep(0.0, 0.03 + 0.02 * run, abs(dEdge - 0.008))) * smoothstep(0.02, 0.2, run);
        float behind = sheet * (1.0 - smoothstep(0.0, 0.09, dEdge)) * (0.25 + 0.75 * up) * run;
        front *= smoothstep(0.05, 0.3, strength);   // pas d'écume là où la vague est trop faible (pas de ligne)
        float foamAmt = front * (0.75 + 0.25 * streak2) + behind * smoothstep(0.45, 0.7, streak + 0.15 * streak2);
        // Quand la vague redescend, l'écume se fragmente en petits filaments
        foamAmt *= mix(smoothstep(0.35, 0.6, streak + 0.2 * streak2), 1.0, up * (1.0 - smoothstep(0.2, 0.45, ph)) + 0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 0.97), clamp(foamAmt, 0.0, 1.0) * beach);

        // Relief doux pour limiter le scintillement après compression vidéo.
        float groundH = mix(0.013*ripples + 0.016*flecks, 0.027*mottle + 0.024*flecks, cover);
        // Films : petit relief des grains et des rides visible de près ; rides de courant sur le fond découvert
        groundH += (1.0 - cover) * (near1 * (0.006 * ridge + 0.003 * g1) + near2 * 0.0015 * g2);
        groundH += seabed * uDetail * (0.004 * bedRip) * (1.0 - puddle);
        float groundRough = mix(mix(0.91, 0.39, wet), 0.1, max(sheet, mark * 0.6));  // eau et sable mouillé brillants
        groundRough = mix(groundRough, mix(0.18 + 0.3 * flecks, 0.5 + 0.2 * flecks, uDetail), seabed);                       // fond découvert qui luit
        groundRough = mix(groundRough, 0.22, seabed * puddle);                              // flaques : miroir
        groundH *= 1.0 - sheet * 0.8;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = groundRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = groundPerturb(-vViewPosition, normal, groundH);');
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ile';
  mesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
