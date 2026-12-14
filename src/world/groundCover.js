// Petits reliefs du sol. Une seule géométrie pour toutes les plantes et les objets de plage.
import * as THREE from 'three';
import { heightAt, islandDist, seeded, ISLAND, WIND_TIME } from './island.js';

export function createGroundCover(palms, rocks) {
  const rand = seeded(913);
  // wind = hauteur au-dessus du pied : 0 = fixe (galets), plus c'est haut plus ça bouge
  const pos = [], colors = [], indices = [], wind = [];
  const tau = Math.PI * 2;
  const color = (hex) => new THREE.Color(hex);
  function point(x, y, z, c, w = 0) {
    colors.push(c.r, c.g, c.b);
    wind.push(w);
    pos.push(x, y, z);
    return pos.length / 3 - 1;
  }

  // Feuilles incurvées à nervure centrale. Les brins d'herbe ont un profil plus simple.
  function plant(x, z, size, broad = false) {
    const y = heightAt(x, z) - 0.045;
    const count = broad ? 11 : 4;
    const angle = rand() * tau;
    const tip = color(broad ? (rand() > 0.5 ? '#abdf37' : '#52dc62') : '#6fbf3a');
    const base = color(broad ? '#045038' : '#438d2d');
    for (let i = 0; i < count; i++) {
      const a = angle + i*2.4 + rand()*0.32;
      const dx = Math.cos(a), dz = Math.sin(a);
      const length = size * (0.72 + 0.48*rand());
      const spread = length * (broad ? 1 - i/count*0.67 : 0.36 + rand()*0.62);
      const rise = length * (broad ? 0.46 + i/count*0.49 : 0.65 + rand()*0.5);
      const width = length * (broad ? 0.204 : 0.2);
      const light = broad ? 0.6 + rand()*0.55 : 0.8 + rand()*0.2;
      const steps = broad ? 5 : 2;
      const lanes = broad ? 3 : 2;
      for (let k = 0; k <= steps; k++) {
        const t = k/steps;
        const arc = Math.sin(t*Math.PI);
        const w = width * (k === steps ? (broad ? 0.01 : 0.12) : 0.23 + 0.77*arc);
        const h = rise*t + arc*spread*0.39;
        const radius = spread * t * (0.41 + 0.59*t);
        for (let j = 0; j < lanes; j++) {
          const s = j*2/(lanes-1) - 1;
          const c = base.clone().lerp(tip, t*t*0.82 + arc*0.22).multiplyScalar(light*(1 + 0.16*s));
          const n = point(x + dx*radius - dz*w*s, y + h - Math.abs(s)*w*0.36, z + dz*radius + dx*w*s, c, h + radius*0.5);
          if (j && k) indices.push(n-lanes-1, n-1, n, n-lanes-1, n, n-lanes);
        }
      }
    }
  }

  // Petits galets arrondis, pétales et cœurs de fleurs.
  const sphere = new THREE.SphereGeometry(1, 8, 5);
  function oval(x, y, z, rx, ry, rz, a, tint, w = 0) {
    const origin = pos.length/3, p = sphere.attributes.position;
    const cos = Math.cos(a), sin = Math.sin(a);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i)*rx, v = p.getZ(i)*rz;
      point(x + u*cos - v*sin, y + p.getY(i)*ry, z + u*sin + v*cos,
        tint.clone().multiplyScalar(0.73 + 0.32*p.getY(i)), w);
    }
    for (const index of sphere.index.array) indices.push(index + origin);
  }

  function flowers(x, z, hue) {
    for (let i = 0; i < 3; i++) {
      const u = x + Math.cos(i*2.4)*0.21, v = z + Math.sin(i*2.4)*0.19;
      const y = heightAt(u, v) + 0.17 + rand()*0.1;
      const r = 0.052 + rand()*0.032;
      plant(u, v, 0.29);
      for (let j = 0; j < 5; j++) {
        const a = j*tau/5 + i;
        oval(u + r*Math.cos(a), y, v + r*Math.sin(a), r, r*0.56, r*0.7, a, color(hue), 0.3);
      }
      oval(u, y + 0.038, v, r*0.63, 0.045, r*0.63, 0, color('#ffaf0c'), 0.3);
    }
  }

  // Habille les troncs et les côtés du volcan en laissant libre la zone de jeu.
  for (const { position: { x, z } } of palms) {
    plant(x-0.18, z+0.12, 0.81, true);
    plant(x+0.4, z+0.27, 0.52, true);
    plant(x-0.57, z+0.38, 0.38, true);
  }
  for (const [x, z, s] of [[-5,-3.3,0.8], [-4.3,-3.45,0.57], [3.7,-3.9,0.78],
    [4.42,-3.48,0.54], [5.45,5.04,0.52], [-6.7,5.17,0.53], [-5.64,7.37,0.38], [4.62,6.83,0.41]]) {
    plant(x, z, s, true);
  }

  // Bouquets espacés, plus courts et rares au milieu du plateau.
  for (let i = 0; i < 365; i++) {
    const x = rand()*17 - 8.5, z = rand()*14 - 4.5;
    const r = islandDist(x, z);
    if (r > 0.81 || heightAt(x,z) < 0.7 || Math.hypot(x-ISLAND.volcanoX, z-ISLAND.volcanoZ) < 5.94) continue;
    if (r < 0.56) continue; // centre dégagé : pas de touffes isolées
    const size = 0.18 + rand()*0.17;
    plant(x, z, size);
    plant(x+0.17, z-0.05, size*0.78);
    plant(x-0.15, z+0.08, size*0.68);
  }
  flowers(-5.96, 5.04, '#fff6db');
  flowers(5.36, 4.63, '#ff7151');
  flowers(3.84, -3.1, '#fff1be');
  flowers(-4.74, -2.57, '#ff7142');
  flowers(3.43, 7.72, '#fff9df');

  // Plage : groupes de galets dans le sable et autour des gros rochers.
  const palette = ['#d99154', '#ffedbc', '#b77650', '#ead2a3', '#977c69'];
  function pebbles(x, z, size) {
    const count = 3 + Math.floor(rand()*6);
    for (let i = 0; i < count; i++) {
      const u = x + (rand()-0.5)*1.1, v = z + (rand()-0.5)*0.6;
      const s = (0.04 + rand()*0.08) * size;
      const c = color(palette[Math.floor(rand()*palette.length)]);
      oval(u, heightAt(u,v), v, s*1.25, s*0.65, s, rand()*tau, c);
    }
  }
  for (const {position: p} of rocks) {
    pebbles(p.x-Math.sign(p.x)*0.46, p.z-0.14, 1.84);
    pebbles(p.x+Math.sign(p.x)*0.51, p.z-0.26, 1.19);
  }
  for (const [x,z] of [[-6.75,8.52],[-5.32,9.83],[-3.14,10.63],[0.42,10.18],[3.94,9.39],[6.36,6.62]]) {
    pebbles(x,z,1);
  }

  // Étoiles de mer bombées, posées à plat sur la pente.
  function starfish(x,z,r,a) {
    const n = 50;
    const rim = color('#c43c1c'), top = color('#ff9b37');
    const center = point(x,heightAt(x,z)+0.13,z,top);
    for (let i = 0; i < n; i++) {
      const u = i*tau/n;
      const radius = r*(0.39 + 0.61*Math.pow(0.5 + 0.5*Math.cos(5*u), 2));
      for (const t of [0.65, 1]) {
        const px = x+Math.cos(a+u)*radius*t, pz = z+Math.sin(a+u)*radius*t;
        point(px, heightAt(px,pz)+(1-t)*0.18+0.013, pz, rim.clone().lerp(top, (1-t)*1.75));
      }
      const j = center+1+i*2, k = center+1+(i+1)%n*2;
      indices.push(center,k,j, j,k,j+1, k,k+1,j+1);
    }
  }
  starfish(-4.51, 10.27, 0.39, 0.41);
  starfish(5.7, 8.34, 0.32, 1.2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.setAttribute('wind', new THREE.Float32BufferAttribute(wind, 1));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, emissive: 0x091405, side: THREE.DoubleSide,
    specularIntensity: 0.15,
  });
  // Vent : le haut des feuilles et des fleurs se balance, avec des rafales qui traversent l'île
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WIND_TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float wind;
        uniform float uTime;
        varying float vPlant;`)
      // Plantes (wind > 0) : normale ramenée vers le haut -> pas de petits reflets qui scintillent
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vPlant = wind > 0.0 ? 1.0 : 0.0;
        objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), 0.75 * vPlant));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 p = position.xz;
          // Rafale : vague lente qui avance dans le sens du vent
          float gust = 0.5 + 0.5 * sin(dot(p, vec2(0.35, 0.22)) - uTime * 1.6);
          gust = gust * gust;
          // Frémissement rapide propre à chaque plante
          float flutter = sin(uTime * 5.0 + p.x * 3.1 + p.y * 2.3) * 0.35;
          // Amplitude proportionnelle à la hauteur, plafonnée pour les grandes feuilles
          float bend = min(wind, 0.5) * 0.22 * (0.3 + gust + flutter * (0.4 + gust));
          transformed.xz += vec2(0.8, 0.5) * bend;
          transformed.y -= bend * bend * 1.5; // la tige se couche un peu
        }`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  // Les deux faces d'un brin gardent la même normale (vers le ciel) : sinon le dos est noir
  const compile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPlant;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vPlant > 0.5) normal = normalize(vNormal);`);
  };
  // Les sommets bougent : on garde le mesh toujours affiché
  mesh.frustumCulled = false;
  mesh.name = 'bordure_et_plage';
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}
