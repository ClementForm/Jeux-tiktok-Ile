// Mode cinéma : ouvrir le jeu avec ?cine=<film> (ex. ?cine=tsunami) pour tourner une vidéo TikTok.
// Plans de caméra scénarisés (voir films.js), sans interface ni pseudos, joueurs ajoutés en local
// (le jeu ne se connecte pas au serveur : rien ne part dans le classement), catastrophe imposée au bon moment.
// Avec &rec=1, l'image du jeu est enregistrée en vidéo et téléchargée à la fin du film.
import * as THREE from 'three';
import { FILMS } from './films.js';
import { loadModel } from '../world/models.js';
import { heightAt, SEA_LEVEL, GROUND_DETAIL } from '../world/island.js';
import { createActors } from './actors.js';
import { createStranded } from './stranded.js';
import { createStorm } from './storm.js';
import { createJungle, riverX, RIVER_W } from './jungle.js';
import { createLook } from './look.js';

const WARMUP = 3; // secondes avant le début du film : les persos finissent d'apparaître

export function createCinema({ name, record, renderer, composer, scene, camera, players, disasters, sea, volcano }) {
  GROUND_DETAIL.value = 1; // sable détaillé pour les gros plans
  const film = FILMS[name];
  if (!film) return null;

  // Image propre : on cache tout ce qui est par-dessus le rendu 3D (classements, annonces, panneau)
  const style = document.createElement('style');
  style.textContent = '#game > :not(canvas) { display: none !important; }';
  document.head.appendChild(style);

  // Décor du film : le volcan peut être caché, accessoires posés sur le sol (ou sur l'eau si y est donné)
  if (film.set?.hideVolcano) volcano.visible = false;
  let coralsHidden = !film.set?.hideCorals; // coraux du lagon cachés (cherchés à la 1re image : le décor charge après)
  // float : l'objet flotte (bateau) et se pose sur le fond quand la mer se retire
  const floating = [];
  for (const { model, x, z, y, rot = 0, scale = 1, float } of film.set?.props ?? []) {
    loadModel(model).then((m) => {
      m.position.set(x, y ?? heightAt(x, z) - 0.02, z);
      m.rotation.y = rot;
      m.scale.setScalar(scale);
      scene.add(m);
      if (float) {
        // Sol sous la poupe et sous la proue (le bateau fait ~4,9 de long, avant relevé) : il se posera sur la pente
        const dx = Math.sin(rot) * scale, dz = Math.cos(rot) * scale;
        const stern = heightAt(x - 1.9 * dx, z - 1.9 * dz), bow = heightAt(x + 1.5 * dx, z + 1.5 * dz);
        // Point le plus haut du fond sous la coque (milieu et flancs) : c'est là qu'elle touche en premier
        const under = Math.max(heightAt(x, z), heightAt(x + 0.5 * dz, z - 0.5 * dx), heightAt(x - 0.5 * dz, z + 0.5 * dx));
        floating.push({ m, y, rest: Math.max((stern + bow) / 2, under) + 0.16 * scale,
          pitch: -Math.atan2(bow - stern, 3.4 * scale), aground: 0 });
      }
    });
  }
  // Éclairage d'intérieur (salle de classe) : lumière d'ambiance + lampes ponctuelles sans ombre
  if (film.set?.ambient) scene.add(new THREE.AmbientLight(film.set.ambient.color ?? '#fff1dc', film.set.ambient.intensity));
  for (const l of film.set?.lights ?? []) {
    const light = new THREE.PointLight(l.color ?? '#fff6e8', l.intensity, l.distance ?? 0, 1.2);
    light.position.set(l.x, l.y, l.z);
    scene.add(light);
  }
  // Poissons échoués sur le sable découvert par la mer
  const stranded = film.stranded ? createStranded(scene, film.stranded) : null;

  // En plein ciel (orage de Juliane) : l'île, la mer et le décor du jeu sont cachés
  let storm = null;
  if (film.storm || film.jungle) for (const o of scene.children) if (!o.isLight && o.name !== 'ciel') o.visible = false;
  const stormReady = film.storm ? createStorm(scene, film.storm).then((s) => { storm = s; })
    : film.jungle ? createJungle(scene, { ...film.jungle, cast: film.cast, shots: film.shots }).then((s) => { storm = s; }) : Promise.resolve();

  // Finition d'image (ombres de contact, flou de profondeur, étalonnage) pour les films de Juliane
  const look = film.storm || film.jungle ? createLook({ composer, renderer, scene, camera, film }) : null;

  // Acteurs dirigés (Tilly, ses parents, les touristes)
  // « parent » dans la définition : l'acteur est accroché à un objet du décor (ex. Juliane sur ses sièges)
  let actors = null;
  if (film.cast) Promise.all([createActors(scene, film.cast, film.floor ?? null, !!(film.storm || film.jungle)), stormReady]).then(([a]) => {
    for (const ac of a.list) if (ac.d.parent) scene.getObjectByName(ac.d.parent).add(ac.root);
    actors = a;
  });

  // Réglages propres au film (lumières qui clignotent, objets qui tombent...) : film.setup une fois, film.update à chaque image
  let custom = null;
  Promise.resolve(stormReady).then(() => (film.setup ? film.setup({ scene, camera }) : null)).then((c) => { custom = c ?? {}; });

  disasters.setAuto(false); // pas de catastrophe surprise pendant le tournage

  // Acteurs placés à la main (premiers plans), puis figurants au hasard sur l'île
  for (const [i, [x, z, color]] of (film.actors ?? []).entries()) players.add('acteur' + i, color, x, z);
  for (let i = 0; i < film.players; i++) players.spawn('naufrage' + i);

  let last = 0, lagoonFish = null;
  let start = null, first = null, fired = new Set(), recorder = null, done = false;
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), l0 = new THREE.Vector3(), l1 = new THREE.Vector3();

  // Enregistre le canvas image par image avec l'encodeur vidéo du navigateur (WebCodecs) :
  // chaque image rendue est encodée, aucune n'est perdue même si le PC rame (MediaRecorder en sautait).
  // Sortie : flux H.264 brut (.h264), remis en MP4 à 60 images/s par ffmpeg.
  let encoder = null, nFrame = 0, chunks = [];
  function startRecording() {
    const c = renderer.domElement;
    encoder = new VideoEncoder({
      output: (chunk) => { const buf = new Uint8Array(chunk.byteLength); chunk.copyTo(buf); chunks.push(buf); },
      error: (e) => console.error('encodeur vidéo :', e),
    });
    encoder.configure({ codec: 'avc1.640034', width: c.width, height: c.height, bitrate: 40e6,
      framerate: 60, avc: { format: 'annexb' } });
    recorder = { stop: finish };
  }
  function grab() {
    const vf = new VideoFrame(renderer.domElement, { timestamp: Math.round(nFrame * 1e6 / 60) });
    encoder.encode(vf, { keyFrame: nFrame % 60 === 0 });
    vf.close();
    nFrame++;
  }
  async function finish() {
    await encoder.flush();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/h264' }));
    a.download = `${name}.h264`;
    a.click();
    window.cineDone = true;
  }

  function update(t) {
    first ??= t;
    if (start === null) {
      if (t - first < WARMUP || (film.cast && !actors) || !custom) return; // on attend que tout soit chargé
      start = t;
      if (record && !window.cineStills) startRecording();
    }
    const time = t - start;
    const dt = Math.min(0.1, t - last);
    last = t;
    actors?.update(time, dt, camera);
    window.cineTime = time; // pour les captures de contrôle
    window.cineScene = scene; window.cineCamera = camera;

    // Événements du film (catastrophe imposée...)
    for (const [i, ev] of film.events.entries()) {
      if (!fired.has(i) && time >= ev.at) { fired.add(i); ev.run({ disasters, players }); }
    }
    // Pas de zone rouge à l'écran : on raconte une histoire, pas une partie
    disasters.zone.uniforms.uWarn.value = 0;
    // Niveau de la mer (la mer qui se retire avant le tsunami)
    sea.position.y = film.sea ? film.sea(time) : 0;
    SEA_LEVEL.value = sea.position.y; // le sol découvert devient du sable mouillé
    // Les poissons du lagon nagent à hauteur fixe : on les cache dès que l'eau baisse
    if (!coralsHidden) { const c = scene.getObjectByName('coraux'); if (c) { c.visible = false; coralsHidden = true; } }
    lagoonFish ??= scene.getObjectByName('poissons');
    if (lagoonFish) lagoonFish.visible = sea.position.y > -0.15;
    stranded?.update(time, dt, sea.position.y);
    for (const b of floating) {
      // Le bateau descend avec l'eau, se pose sur le fond en suivant la pente, puis se couche un peu sur le côté
      const water = sea.position.y + b.y;
      const target = water < b.rest ? 1 : 0;
      b.aground += (target - b.aground) * Math.min(1, dt * 2.5);
      b.m.position.y = Math.max(water, b.rest) - 0.04 * b.aground;
      b.m.rotation.set(b.pitch * b.aground, b.m.rotation.y, 0.16 * b.aground, 'YXZ');
    }

    // Plan en cours : la caméra glisse de « from » à « to » (coupe franche entre deux plans)
    const shot = film.shots.findLast((s) => time >= s.at) ?? film.shots[0];
    const k = Math.min(1, (time - shot.at) / shot.dur);
    const e = 0.5 * k + 0.5 * k * k * (3 - 2 * k); // mouvement régulier, adouci au début et à la fin
    camera.position.lerpVectors(p0.set(...shot.from[0]), p1.set(...shot.to[0]), e);
    camera.lookAt(l0.set(...shot.from[1]).lerp(l1.set(...shot.to[1]), e));
    if (camera.fov !== shot.fov) { camera.fov = shot.fov; camera.updateProjectionMatrix(); }
    // Secousse (turbulences, impact) : petits à-coups irréguliers de la caméra
    if (shot.shake) {
      const a = typeof shot.shake === 'function' ? shot.shake(time) : shot.shake;
      camera.position.x += a * (Math.sin(time * 31) + 0.6 * Math.sin(time * 57 + 1)) * 0.5;
      camera.position.y += a * (Math.sin(time * 37 + 2) + 0.6 * Math.sin(time * 61)) * 0.5;
      camera.rotateZ(a * 0.4 * Math.sin(time * 23 + 3));
    }
    if (custom && film.update) film.update(time, dt, { scene, camera, ...custom });
    const wader = film.jungle && actors?.list.map((a) => a.root.position).find((p) => p.y < -0.3 && Math.abs(p.x - riverX(p.z)) < RIVER_W);
    storm?.update(time, dt, { camera, wader });
    look?.(shot, l0);

    if (time >= film.duration && !done) {
      done = true;
      if (recorder) recorder.stop(); else window.cineDone = true;
    }
  }

  // Appelé après le rendu : envoie l'image au fichier vidéo
  // window.cineStills = [t1, t2...] (avec &rec=1) : images fixes au temps exact au lieu de la vidéo, pour les contrôles
  function captured() {
    if (encoder && !done) grab();
    const want = window.cineStills;
    if (want?.length && start !== null && window.cineTime >= want[0] - 1e-4) { (window.cineShots ??= []).push(renderer.domElement.toDataURL('image/png')); want.shift(); }
  }

  // En mode images fixes, on ne calcule pas les images entre deux captures (bien plus rapide)
  const skipRender = () => !!window.cineStills && start !== null && !(window.cineStills.length && window.cineTime >= window.cineStills[0] - 0.05);

  return { update, captured, skipRender };
}
