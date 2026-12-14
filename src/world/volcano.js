// Volcan : modèle 'volcan' (Blender) posé sur son socle + lave animée + fumée qui monte.
import * as THREE from 'three';
import { loadModel, LAVA_TIME } from './models.js';
import { ISLAND, seeded } from './island.js';

export async function createVolcano() {
  const group = new THREE.Group();
  const volcano = await loadModel('volcan');
  volcano.position.set(ISLAND.volcanoX, 1.0, ISLAND.volcanoZ);
  group.add(volcano);

  const craterY = volcano.position.y + (volcano.userData.craterY ?? 6) * volcano.scale.y;

  // Fumée : volutes douces (sprites avec une texture de nuage dessinée en canvas)
  const PUFFS = 20, CYCLE = 10;
  const smokeTex = makeSmokeTexture();
  const puffs = [];
  for (let i = 0; i < PUFFS; i++) {
    const puff = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, color: '#cfc8c2', transparent: true, depthWrite: false, fog: true,
    }));
    puff.userData.offset = (i / PUFFS) * CYCLE;
    puff.userData.spin = (i % 2 ? 1 : -1) * (0.25 + 0.35 * i / PUFFS);
    puff.renderOrder = 2; // dessinée après la mer transparente
    puffs.push(puff);
    group.add(puff);
  }

  // Lueur orange au-dessus du cratère (éclaire le bas de la fumée)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(), color: new THREE.Color(0.9, 0.3, 0.04),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.position.set(ISLAND.volcanoX, craterY + 0.56, ISLAND.volcanoZ);
  glow.scale.setScalar(2.3);
  glow.renderOrder = 3;
  group.add(glow);

  group.userData.update = (time) => {
    // Animation de la lave (plaques qui coulent, fissures qui pulsent)
    LAVA_TIME.value = time;

    for (const puff of puffs) {
      const p = ((time + puff.userData.offset) % CYCLE) / CYCLE; // 0 -> 1
      const plume = THREE.MathUtils.smoothstep(p, 0.29, 0.74);
      const wind = 1.98 * p * p + 0.45 * Math.sin(11*p - time*0.68) * p;
      puff.position.set(
        ISLAND.volcanoX + wind + Math.sin(puff.userData.offset * 7.3) * (0.06 + p*0.47 + plume*1.10),
        craterY + 0.18 + p * 6.46,
        ISLAND.volcanoZ - p*0.7 + Math.cos(puff.userData.offset * 5.1) * 0.48 * p
      );
      const billow = 1 + 0.18 * Math.sin(16*p - time*1.36);
      puff.scale.setScalar((0.94 + p * 1.42 + plume * 1.72) * billow);
      puff.material.rotation = Math.sin(puff.userData.offset)*0.45 + p * puff.userData.spin;
      puff.material.opacity = Math.min(1, p * 15) * Math.pow(1 - p, 0.62);
      const g = 0.16 + p * 0.80;
      const hot = Math.max(0, 1 - p * 4.7);
      puff.material.color.setRGB(g + hot * 1.7, g + hot * 0.29, g - hot * 0.06);
    }
  };
  return group;
}

// Nuage de cendre : superpose plusieurs échelles de bruit une seule fois
// au chargement. Le relief des volutes est éclairé depuis le haut à droite.
function makeSmokeTexture() {
  const size = 160;
  const rand = seeded(581);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const layer = document.createElement('canvas');
  const ctx = layer.getContext('2d');
  for (let n = 5; n <= 40; n *= 2) {
    layer.width = layer.height = n;
    for (let i = 0; i < n*n; i++) {
      const v = Math.floor(rand()*256);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(i%n, Math.floor(i/n), 1, 1);
    }
    g.globalAlpha = Math.pow(5/n, 1.32);
    g.drawImage(layer, 0, 0, size, size);
  }
  const pixels = g.getImageData(0, 0, size, size);
  const data = pixels.data;
  const density = new Float32Array(size*size);
  for (let i = 0; i < density.length; i++) {
    const r = Math.hypot(i%size - size/2, Math.floor(i/size) - size/2) / (size/2);
    density[i] = (1 - r*r) * (0.36 + data[i*4]/205);
  }
  for (let i = 0; i < density.length; i++) {
    const light = density[i] - (density[i - 12*size + 6] || 0);
    data[4*i] = data[4*i+1] = data[4*i+2] = 171 + 268*light;
    data[4*i+3] = 238 * THREE.MathUtils.smoothstep(density[i], 0.20, 0.87);
  }
  g.putImageData(pixels, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Texture de lueur : dégradé radial doux
function makeGlowTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.8)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
