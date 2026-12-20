// Tsunami : une grande vague arrive du large d'un côté de l'île, déferle sur la zone annoncée
// puis l'eau se retire. Les persos encore dans la zone quand l'eau les atteint ont
// diff.eliminationRate de chances d'être emportés (voir CONFIG.difficulty).
import * as THREE from 'three';
import { islandDist, ISLAND, NOISE_GLSL, GROUND_DETAIL } from '../world/island.js';
import { CONFIG } from '../config.js';

// Côtés d'où peut venir la vague : de face ou en diagonale (de derrière, le volcan la cacherait ;
// de côté, la caméra la voit par la tranche)
const SIDES = [[0, 1], [-0.75, 0.66], [0.75, 0.66]];

const WAVE_LEN = 34;       // longueur du modèle de vague (mise à l'échelle selon l'île)
const LIP = { y: 3.7, z: 1.45 }; // position de la lèvre du rouleau (repère de la vague)

export function createTsunami(scene, zone, players) {
  const wave = makeWave();
  scene.add(wave);
  const spray = createSpray(scene);

  // Points où les persos peuvent se trouver (pour régler la taille de la zone)
  const walkable = [];
  for (let x = -ISLAND.rx; x <= ISLAND.rx; x += 0.5) {
    for (let z = -ISLAND.rz; z <= ISLAND.rz; z += 0.5) {
      if (islandDist(x, z) > 0.9) continue;
      if (Math.hypot(x - ISLAND.volcanoX, z - ISLAND.volcanoZ) < ISLAND.volcanoR + 0.6) continue;
      walkable.push([x, z]);
    }
  }

  let dir = new THREE.Vector2(0, 1), c = 0, dStart = 0, dEnd = 0, startT = 0, lastT = 0;
  const touched = new Set();
  let swept = 0, diff = null, crashed = false, mist = 0;
  const tmp = new THREE.Vector3();

  // Lance des embruns depuis la lèvre de la vague (count gouttes, force = vitesse vers le haut)
  function emit(count, force, grow) {
    const half = (WAVE_LEN / 2 - 6) * wave.scale.x;
    for (let i = 0; i < count; i++) {
      tmp.set((Math.random() * 2 - 1) * half / wave.scale.x, LIP.y * grow, LIP.z);
      wave.localToWorld(tmp);
      spray.add(tmp, -dir.x, -dir.y, force);
    }
  }

  return {
    title: 'TSUNAMI',
    verb: 'emporté',
    hint: 'Fuyez la zone rouge !',

    // Annonce : choisit le côté et la zone (part diff.zoneShare des endroits praticables)
    // opts.side (mode cinéma) : indice dans SIDES (0 = de face), sinon au hasard
    prepare(difficulty, opts = {}) {
      diff = difficulty;
      const [sx, sz] = SIDES[opts.side ?? Math.floor(Math.random() * SIDES.length)];
      dir.set(sx, sz).normalize();
      const dots = walkable.map(([x, z]) => x * dir.x + z * dir.y).sort((a, b) => a - b);
      c = dots[Math.floor(dots.length * (1 - diff.zoneShare))];
      zone.setHalfPlane(dir.x, dir.y, c);
      dStart = dots[dots.length - 1] + 9; // la vague part du large
      dEnd = c - 0.2;                      // et s'arrête au bord de la zone
      const across = Math.abs(dir.y) * ISLAND.rx + Math.abs(dir.x) * ISLAND.rz;
      wave.userData.width = (across * 1.7) / WAVE_LEN;
    },

    // Impact : la vague se met en route
    start(t) {
      startT = lastT = t;
      touched.clear();
      swept = 0;
      crashed = false;
      wave.visible = true;
      wave.rotation.y = Math.atan2(-dir.x, -dir.y); // avance vers l'intérieur de l'île
      zone.uniforms.uFront.value = dStart;
      zone.uniforms.uWater.value = 1;
      zone.uniforms.uFlow.value = 1;
    },

    // Renvoie true quand le tsunami est terminé (les embruns finissent tout seuls)
    update(t) {
      const dt = Math.min(0.1, t - lastT);
      lastT = t;
      wave.userData.uniforms.uTime.value = t;

      const { travel, recede } = CONFIG.tsunami;
      const k = (t - startT) / travel;
      if (k <= 1) {
        // La vague ralentit en montant sur l'île, grandit en approchant puis s'effondre
        const front = dStart + (dEnd - dStart) * (1 - (1 - k) ** 2);
        wave.position.set(dir.x * front, 0, dir.y * front);
        const grow = Math.min(1, 0.45 + k * 1.2);
        const fall = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
        wave.scale.set(wave.userData.width, grow * (0.25 + 0.75 * fall), 1);
        wave.material.opacity = Math.min(1, fall * 1.8);
        zone.uniforms.uFront.value = front;

        // Embruns arrachés à la crête, puis grande gerbe quand la vague s'écrase
        if (!crashed && k > 0.78) { crashed = true; emit(GROUND_DETAIL.value ? 40 : 16, 1.3, grow * 0.6); }
        // Films : le vent arrache en continu un voile d'embruns à la crête, qui part vers l'arrière
        if (GROUND_DETAIL.value && k < 0.8) {
          mist += dt * 70;
          for (; mist >= 1; mist--) {
            const half = (WAVE_LEN / 2 - 6);
            tmp.set((Math.random() * 2 - 1) * half, LIP.y * grow * (0.95 + Math.random() * 0.1), LIP.z - 0.4);
            wave.localToWorld(tmp);
            spray.add(tmp, dir.x, dir.y, 0.45 + Math.random() * 0.3, 3.2);
          }
        }

        // Les persos atteints par l'eau dans la zone : emportés ou épargnés
        for (const p of players.alive()) {
          if (touched.has(p) || p.x * dir.x + p.z * dir.y < front || !zone.inside(p.x, p.z)) continue;
          touched.add(p);
          // (un bouclier peut le sauver : eliminate renvoie alors false)
          if (Math.random() < diff.eliminationRate && players.eliminate(p, -dir.x, -dir.y)) swept++;
        }
        return false;
      }
      // L'eau se retire vers le large
      wave.visible = false;
      zone.uniforms.uFlow.value = -1;
      const r = Math.min(1, (t - startT - travel) / recede);
      zone.uniforms.uFront.value = dEnd + (dStart - dEnd) * r * r;
      zone.uniforms.uWater.value = 1 - Math.max(0, (r - 0.6) / 0.4);
      zone.uniforms.uWarn.value = Math.max(0, 1 - r * 3); // la zone rouge disparaît avec l'eau
      return r >= 1;
    },

    // Appelé à chaque image, même après la catastrophe : les embruns finissent de retomber
    animate(t, dt) { spray.update(dt); },

    // Nombre de joueurs emportés par ce tsunami
    get victims() { return swept; },
  };
}

// ---------- La vague ----------
// Un rouleau lisse extrudé sur toute la largeur de l'île (avance vers +Z local).
// La matière est calculée dans le shader : bleu profond à la base, turquoise lumineux
// près de la crête (la lumière traverse), stries qui montent, écume animée sur la crête
// et la lèvre, extrémités qui se dissolvent en écume.
function makeWave() {
  // Points de contrôle du profil (z, y) : dos, crête, lèvre qui retombe, face creuse
  const CTRL = [
    [-3.6, -1.3], [-2.6, 0.0], [-1.7, 1.1], [-0.8, 2.0], [0.0, 2.6], [0.7, 2.85], [1.3, 2.7],
    [1.65, 2.3], [1.62, 1.85], [1.35, 1.6], [1.0, 1.4], [0.8, 0.9], [0.85, 0.1], [1.15, -1.3],
  ];
  const curve = new THREE.CatmullRomCurve3(CTRL.map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
  const PROFILE = curve.getSpacedPoints(48);
  const n = PROFILE.length;

  const SEG = 90;
  const pos = [], prof = [], along = [], idx = [];
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG * 2 - 1;               // -1 .. 1 sur la longueur
    const x = u * WAVE_LEN / 2;
    // Extrémités plus basses, crête irrégulière, rouleau qui ondule le long de la vague
    const end = Math.min(1, (1 - Math.abs(u)) * WAVE_LEN / 2 / 8);
    const h = (0.35 + 0.65 * end * end * (3 - 2 * end)) * (1 + 0.12 * Math.sin(x * 0.33) + 0.07 * Math.sin(x * 0.9 + 1));
    const lean = 0.3 * Math.sin(x * 0.21 + 0.5);
    PROFILE.forEach((p, j) => {
      const y = p.y > 0 ? p.y * h * 1.35 : p.y * 0.4; // base juste sous la surface de la mer
      pos.push(x, y, p.z + (p.y > 0 ? lean * (p.y / 2.85) : 0));
      prof.push(j / (n - 1));
      along.push(u);
    });
  }
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = a + n;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('prof', new THREE.Float32BufferAttribute(prof, 1));
  geo.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const uniforms = { uTime: { value: 0 }, uDetail: GROUND_DETAIL };   // uDetail = 1 dans les films (vague détaillée)
  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.45, metalness: 0, transparent: true, side: THREE.DoubleSide, envMapIntensity: 0.25,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float prof, along;
        uniform float uTime, uDetail;
        varying float vProf, vAlong, vX, vWY;
        ${NOISE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vProf = prof; vAlong = along; vX = position.x;
        // Houle qui court le long de la crête et lèvre qui bouillonne
        float body = smoothstep(0.15, 0.55, prof);
        transformed.y += 0.09 * sin(position.x * 0.8 + uTime * 4.0) * body;
        transformed.z += 0.12 * sin(position.x * 1.7 + uTime * 6.0) * smoothstep(0.55, 0.75, prof);
        // Films : crête irrégulière qui bouillonne (bosses d'écume le long de la lèvre)
        float boil = nFbm(vec2(position.x * 1.3 - uTime * 0.7, prof * 5.0 + uTime * 0.9)) - 0.5;
        transformed.y += uDetail * 0.35 * boil * smoothstep(0.42, 0.62, prof) * (1.0 - smoothstep(0.75, 0.9, prof));
        transformed.z += uDetail * 0.22 * boil * smoothstep(0.5, 0.7, prof);
        vWY = (modelMatrix * vec4(transformed, 1.0)).y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uDetail;
        varying float vProf, vAlong, vX, vWY;
        ${NOISE_GLSL}
        // Relief fin (stries) qui accroche la lumière du soleil : normale inclinée sans géométrie en plus
        vec3 wavePerturb(vec3 pos, vec3 n, float h) {
          vec3 dpdx = dFdx(pos), dpdy = dFdy(pos);
          float dhdx = dFdx(h), dhdy = dFdy(h);
          vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
          return normalize(abs(det) * n - grad);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float t = uTime;
        // Corps : profond en bas, turquoise lumineux vers la crête, un peu plus sombre sous la lèvre
        vec3 deep = vec3(0.0, 0.12, 0.45), mid = vec3(0.01, 0.36, 0.75), glow = vec3(0.04, 0.78, 0.78);
        vec3 water = mix(deep, mid, smoothstep(0.0, 0.35, vProf));
        float lit = smoothstep(0.3, 0.48, vProf) * (1.0 - smoothstep(0.6, 0.85, vProf));
        water = mix(water, glow, lit * 0.6);
        water = mix(water, deep * 1.3, smoothstep(0.78, 0.95, vProf));
        // Stries d'eau qui montent vers la crête
        float streak = nFbm(vec2(vX * 0.4, vProf * 7.0 - t * 1.8));
        water *= 0.93 + 0.14 * streak;
        // Écume : déchiquetée et animée sur la crête et la lèvre, en traînées sur le dos
        float n = nFbm(vec2(vX * 0.55 + t * 0.4, vProf * 11.0 - t * 2.6));
        // Écume : une crête fine et déchiquetée sur la lèvre, quelques traînées sur le dos
        float crest = smoothstep(0.5, 0.55, vProf) * (1.0 - smoothstep(0.64, 0.7, vProf));
        float foam = crest * smoothstep(0.38, 0.5, n);
        foam = max(foam, smoothstep(0.7, 0.76, n) * smoothstep(0.3, 0.45, vProf) * (1.0 - smoothstep(0.55, 0.6, vProf)) * 0.6);
        // Extrémités : la vague se dissout en écume
        float ends = 1.0 - abs(vAlong);
        foam = max(foam, (1.0 - smoothstep(0.1, 0.3, ends)) * smoothstep(0.4, 0.55, n));
        // --- Films : vague détaillée (la caméra voit surtout la FACE AVANT : vProf 0,68 lèvre -> 1 pied) ---
        float fine = nFbm(vec2(vX * 2.4, vProf * 20.0 - t * 3.2));                      // stries fines
        float face = smoothstep(0.66, 0.74, vProf);                                     // face avant (sous la lèvre)
        float fy = clamp((vProf - 0.7) / 0.3, 0.0, 1.0);                                // 0 sous la lèvre -> 1 au pied
        // Face : turquoise lumineux sous la lèvre (la lumière traverse l'eau fine), bleu profond au pied
        vec3 faceC = mix(vec3(0.06, 0.62, 0.64), vec3(0.0, 0.1, 0.3), smoothstep(0.0, 0.6, fy));
        faceC *= 0.86 + 0.28 * fine;
        // Coulées d'écume qui descendent de la crête et se défont sur la face
        float runN = nFbm(vec2(vX * 2.8, vProf * 7.0 - t * 2.2));
        float runs = smoothstep(0.62, 0.72, runN + 0.18 * (1.0 - fy)) * (1.0 - smoothstep(0.05, 0.35, fy)) * face * 0.55;
        // Dentelle d'écume : filaments sur toute la face
        float lace = nFbm(vec2(vX * 1.9 + t * 0.2, vProf * 30.0 - t * 3.5) + fine * 0.7);
        float laceFoam = smoothstep(0.585, 0.6, lace) * (1.0 - smoothstep(0.615, 0.635, lace)) * face * (1.0 - smoothstep(0.2, 0.6, fy)) * 0.5;
        // Dos de la vague : lumière qui traverse sous la crête
        float trans = smoothstep(0.32, 0.47, vProf) * (1.0 - smoothstep(0.5, 0.58, vProf));
        vec3 waterD = mix(water * (0.88 + 0.24 * fine), vec3(0.10, 0.85, 0.78), trans * 0.5);
        waterD = mix(waterD, faceC, face);
        waterD = mix(waterD, vec3(0.45, 0.9, 0.88), runs * 0.7);   // coulées : eau plus claire qui dévale la face
        // Écume de crête texturée (bulles), ombrée en bleu-gris côté face
        float bub = nNoise(vec2(vX * 9.0, vProf * 60.0 - t * 5.0));
        vec3 foamC = mix(vec3(0.8, 0.92, 0.96), vec3(1.0), 0.5 + 0.5 * bub);
        foamC = mix(foamC, vec3(0.7, 0.88, 0.92), face * 0.4);
        // La bande blanche de crête se déchire en bas (bord irrégulier) au lieu d'un ruban uni
        float clump = nFbm(vec2(vX * 1.4 + t * 0.1, vProf * 9.0 - t * 1.5)) + 0.35 * nNoise(vec2(vX * 5.0, vProf * 30.0 - t * 3.0));
        float torn = smoothstep(0.5, 0.62, clump);   // paquets de mousse ronds (pas des franges fines)
        // Bord bas de l'écume net et découpé en paquets (pas de fondu gris sur la face)
        float edge = 0.6 + 0.06 * smoothstep(0.35, 0.75, clump);
        float crestD = smoothstep(0.5, 0.55, vProf) * (1.0 - smoothstep(edge - 0.012, edge + 0.012, vProf));
        float foamD = crestD;   // (dentelle retirée : elle faisait des éclairs)
        foamD = max(foamD, (1.0 - smoothstep(0.1, 0.3, ends)) * smoothstep(0.4, 0.55, n));
        water = mix(water, waterD, uDetail);
        foam = mix(foam, foamD, uDetail);
        diffuseColor.rgb = mix(water, mix(vec3(1.0), foamC, uDetail), foam);
        float wFine = fine * uDetail;
        diffuseColor.a *= smoothstep(0.0, 0.22, ends + (n - 0.5) * 0.15) * smoothstep(-0.2, 0.5, vWY);
        float wFoam = foam, wLit = lit + uDetail * (trans * 0.8 + face * (1.0 - fy) * (1.0 - fy) * 0.35);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.4, 0.18, uDetail), 0.9, wFoam);   // films : eau plus brillante (reflets)`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = wavePerturb(-vViewPosition, normal, wFine * 0.06 * (1.0 - wFoam));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Lumière qui traverse le haut de la vague
        totalEmissiveRadiance += vec3(0.05, 0.3, 0.3) * wLit * (1.0 - wFoam);
        totalEmissiveRadiance += uDetail * wFoam * vec3(0.1, 0.12, 0.14);   // films : écume lumineuse même à l'ombre`);
  };

  const wave = new THREE.Mesh(geo, mat);
  wave.name = 'tsunami';
  wave.visible = false;
  wave.renderOrder = -1;
  wave.userData.uniforms = uniforms;
  return wave;
}

// ---------- Embruns ----------
// Grosses gouttes d'écume (peu nombreuses) projetées par la vague, qui retombent et s'effacent
function createSpray(scene) {
  const tex = foamTexture();
  const pool = [];
  for (let i = 0; i < 220; i++) {   // 48 suffisent en jeu ; les films en lancent beaucoup plus (voile d'embruns)
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false;
    s.userData = { age: 0, life: 1, vx: 0, vy: 0, vz: 0, size: 1 };
    scene.add(s);
    pool.push(s);
  }
  let next = 0;
  return {
    // Nouvelle goutte en p, poussée dans la direction (dx, dz)
    add(p, dx, dz, force, big = 1) {
      const s = pool[next];
      next = (next + 1) % pool.length;
      const d = s.userData;
      const fwd = (1.5 + Math.random() * 2.5) * force, side = (Math.random() - 0.5) * 1.5;
      d.vx = dx * fwd - dz * side;
      d.vz = dz * fwd + dx * side;
      d.vy = (2.5 + Math.random() * 2.5) * force;
      d.age = 0;
      d.life = 0.9 + Math.random() * 0.6;
      d.size = (0.6 + Math.random() * 0.5) * force * big;
      s.position.copy(p);
      s.material.rotation = Math.random() * Math.PI * 2;
      s.visible = true;
    },
    update(dt) {
      for (const s of pool) {
        if (!s.visible) continue;
        const d = s.userData;
        d.age += dt;
        const k = d.age / d.life;
        if (k >= 1) { s.visible = false; continue; }
        d.vy -= 7 * dt;
        s.position.x += d.vx * dt;
        s.position.y += d.vy * dt;
        s.position.z += d.vz * dt;
        s.scale.setScalar(d.size * (0.8 + 0.6 * k));
        s.material.opacity = (1 - k * k) * Math.min(1, k * 8);
      }
    },
  };
}

// Tache d'écume : quelques disques blancs flous qui se chevauchent (bord irrégulier)
function foamTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const blob = (x, y, r, a) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.45, `rgba(250,254,255,${a * 0.7})`);
    grad.addColorStop(1, 'rgba(240,252,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  blob(64, 64, 60, 0.85);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
