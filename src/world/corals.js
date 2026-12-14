// Récifs du lagon : un seul maillage pour le basalte, les coraux et les éponges.
import * as THREE from 'three';
import { heightAt, seeded, REEFS, WIND_TIME, NOISE_GLSL } from './island.js';

export function createCorals() {
  const rand = seeded(4242);
  const pos = [], colors = [], indices = [];
  const tau = Math.PI * 2;
  const color = (hex) => new THREE.Color(hex);
  const sphere = new THREE.SphereGeometry(1, 12, 8);

  function point(p, c) {
    pos.push(p.x, p.y, p.z);
    colors.push(c.r, c.g, c.b);
  }

  // Relie une succession d'anneaux. Les mêmes profils servent aux polypes
  // des branches, aux coupelles festonnées et aux éponges creuses.
  function rings(count, sides, sample) {
    for (let i = 0; i < count; i++) {
      const first = pos.length / 3;
      for (let j = 0; j < sides; j++) {
        sample(i, tau * j / sides);
        if (!i) continue;
        const a = first + j, b = first + (j + 1) % sides;
        indices.push(a - sides, a, b - sides, b - sides, a, b);
      }
    }
  }

  for (const [id, reef] of REEFS.entries()) {
    const { x, z, scale, side } = reef;
    const floor = heightAt(x, z);
    const local = (u, h, v) => new THREE.Vector3(x + u*side*scale, floor + h*scale, z + v*scale);

    // Les blocs se chevauchent et s'enfoncent dans le sable.
    function rock(u, v, size) {
      const center = local(u, 0, v);
      center.y = heightAt(center.x, center.z);
      const start = pos.length / 3, p = sphere.attributes.position;
      const base = color('#155360'), light = color('#38867d');
      const phase = rand()*tau;
      for (let i = 0; i < p.count; i++) {
        const d = new THREE.Vector3().fromBufferAttribute(p, i);
        const bump = 1 + 0.11*Math.sin(5*d.x + phase)*Math.cos(6*d.z);
        const c = base.clone().lerp(light, Math.max(d.y, 0)**2 * 0.8);
        d.multiplyScalar(size*scale*bump);
        d.y *= 0.49;
        if (d.y < 0.06) c.lerp(color('#349794'), 0.38);
        d.z *= 0.81;
        point(center.clone().add(d), c);
      }
      for (const n of sphere.index.array) indices.push(n + start);
    }

    // Bois de cerf : les ramifications s'ouvrent en éventail vers le large.
    function branch(path, radius, base, tip) {
      const curve = new THREE.CatmullRomCurve3(path);
      const frame = curve.computeFrenetFrames(7, false);
      const centers = curve.getSpacedPoints(7);
      // Termine chaque branche par un petit dôme clair.
      rings(10, 7, (i, a) => {
        const j = Math.min(i, 7);
        const t = j/7;
        const arc = (i-j)*Math.PI/4;
        const width = radius*scale*(1-0.38*t);
        const r = width*Math.cos(arc);
        const p = centers[j].clone()
          .addScaledVector(frame.tangents[j], width*Math.sin(arc))
          .addScaledVector(frame.normals[j], Math.cos(a)*r)
          .addScaledVector(frame.binormals[j], Math.sin(a)*r);
        point(p, base.clone().lerp(tip, t**2));
      });
    }

    function fan(u, v, size, hue) {
      const base = color(hue), tip = base.clone().lerp(color('#ffe3c3'), 0.49);
      for (let k = -2; k <= 2; k++) {
        const spread = k * 0.31 + (rand() - 0.5)*0.085;
        const h = 0.81 - 0.089*Math.abs(k) + rand()*0.16;
        const reach = 0.26 + rand()*0.23;
        const at = (dx, dy, dz) => local(u + dx*size, 0.16 + dy*size, v + dz*size);
        const elbow = at(spread*0.73, h*0.52, -reach*0.46);
        const end = at(spread + 0.056*Math.sin(3*k + id*5), h, -reach);
        branch([at(0, 0, 0), at(spread*0.24, 0.19, -0.07), elbow,
          at(spread*0.98, h*0.76, -reach*0.87), end], size*0.074, base, tip);
        const fork = spread + (k > 0 ? -0.15 : 0.15);
        branch([elbow, at(fork, h*0.66, -reach*0.48), at(fork + 0.058*Math.cos(k*2), h*0.88, -reach*0.65)],
          size*0.054, base, tip);
      }
    }

    // Coraux en plateaux : bord lumineux ondulé, creux central plus sombre.
    function plate(u, v, y, r, hue) {
      const phase = rand()*tau;
      const rim = color('#ffde82'), body = color(hue);
      const profile = [[0.08,-0.46], [0.74,-0.03], [1,0.13], [0.90,0.18], [0.60,0.11], [0.01,-0.04]];
      rings(profile.length, 32, (i, a) => {
        const [radius, rise] = profile[i];
        const wave = Math.sin(6*a + phase)*0.09 + Math.sin(3*a)*0.11;
        const d = r * radius * (1 + wave);
        const p = local(u, y + r*(rise + radius*wave*0.74), v);
        p.x += d*scale*Math.cos(a);
        p.z += d*scale*Math.sin(a)*0.87;
        const c = body.clone().lerp(rim, [0, 0, 0.95, 0.39, 0.04, 0][i]);
        const stripe = 0.94 + 0.12*Math.cos(14*a);
        point(p, c.multiplyScalar([0.24, 0.51, 1, 1, 0.85, 0.39][i]*stripe));
      });
    }

    function sponges(u, v) {
      const tint = ['#382066', '#7850b0', '#af79db', '#efc3ff', '#744aaa', '#351c5b'];
      const profile = [[0.54,0], [1,0.45], [0.91,0.93], [0.76,1], [0.54,0.95], [0.02,0.71]];
      for (const [du, dv, h] of [[0,0,0.52], [-0.19,0.03,0.38], [0.15,0.1,0.33]]) {
        rings(profile.length, 12, (i, a) => {
          const [radius, t] = profile[i];
          const p = local(u + du*(0.6+t), 0.08 + t*h, v + dv + 0.09*t);
          const r = radius * 0.29*h*scale;
          p.x += Math.cos(a)*r;
          p.z += Math.sin(a)*r;
          point(p, color(tint[i]));
        });
      }
    }

    rock(0,0,0.69);
    rock(-0.66,0.07,0.48);
    rock(0.65,-0.08,0.47);
    for (let j = 0; j < 17; j++) {
      const a = tau*j/17 + rand()*0.5;
      const d = 0.70 + rand()*0.72;
      rock(Math.cos(a)*d, Math.sin(a)*d*0.55, (0.13 + rand()*0.22)*(1.73 - d));
    }
    if (id === 0) {
      // Un bouquet rose et mauve s'étire vers le large.
      fan(0.31, -0.07, 0.96, '#f22863');
      fan(-0.37, -0.22, 0.68, '#bb47b6');
      plate(-0.61, 0.18, 0.32, 0.36, '#ff9625');
      plate(-0.28, 0.41, 0.24, 0.25, '#e9711a');
      sponges(0.75, 0.04);
    } else if (id === 1) {
      // Les plateaux se chevauchent sur la pente du plus grand récif.
      fan(0.26, -0.14, 1, '#ff3043');
      sponges(0.64, 0.25);
      plate(-0.54, -0.20, 0.46, 0.44, '#ea5915');
      plate(-0.89, 0.11, 0.28, 0.30, '#ff731b');
      plate(-0.32, 0.27, 0.35, 0.34, '#ff8928');
      fan(-0.02, 0.48, 0.45, '#ec497c');
    } else {
      fan(0.14, 0, 0.94, '#ff7632');
      sponges(-0.51, 0.24);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  // Réfraction légère et lumière qui glisse sous les vagues, sans déplacer le fond.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WIND_TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vLagoon;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLagoon = position.xz;
        transformed.x += 0.018 * sin(position.z*6.5 + position.x*2.0 + uTime*1.6);
        transformed.z += 0.014 * sin(position.x*5.0 - uTime*1.3);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec2 vLagoon;
        ${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wave = nNoise(vLagoon*3.1 + uTime*0.38);
        float band = abs(nNoise(vLagoon*1.84 + wave*0.65 - uTime*0.24) - 0.5);
        diffuseColor.rgb *= 0.82 + 0.28*wave + 0.74*(1.0 - smoothstep(0.0, 0.09, band));`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'coraux';
  return mesh;
}
