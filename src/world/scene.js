// Scène Three.js : rendu, caméra 9:16, ciel, lumières, brume.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from '../config.js';

export function createScene(container) {
  // --- Rendu ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.maxPixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const horizon = new THREE.Color('#bfeaff');
  scene.fog = new THREE.Fog(horizon, 90, 230); // légère brume au loin

  // --- Caméra fixe, légèrement plongeante ---
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 9 / 16, 0.5, 700);
  camera.position.set(...CONFIG.camera.position);
  camera.lookAt(...CONFIG.camera.target);

  // --- Ciel : dégradé sur une grande sphère ---
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTop: { value: new THREE.Color('#2b9bff') }, uHorizon: { value: horizon } },
      vertexShader: `varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uTop, uHorizon; varying vec3 vDir;
        void main() { gl_FragColor = vec4(mix(uHorizon, uTop, pow(max(vDir.y, 0.0), 0.5)), 1.0); }`,
    })
  );
  sky.name = 'ciel';
  scene.add(sky);

  // --- Lumière d'ambiance et reflets tirés du ciel (ombres douces, mer qui reflète le ciel) ---
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.45;

  // --- Lumières : ciel + soleil (seule lumière qui projette des ombres) ---
  scene.add(new THREE.HemisphereLight('#cfeeff', '#ffd59a', 0.45));
  const sun = new THREE.DirectionalLight('#fff0d0', 3.2);
  sun.position.set(18, 28, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0005;
  const s = sun.shadow.camera;
  s.left = -20; s.right = 20; s.top = 20; s.bottom = -20; s.near = 1; s.far = 80;
  scene.add(sun);

  // --- Post-processing léger : bloom seulement sur ce qui est très lumineux (lave, effets) ---
  // Cible de rendu avec anticrénelage (MSAA x4) : sinon les feuilles fines scintillent en escalier
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const { strength, radius, threshold } = CONFIG.bloom;
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold));
  composer.addPass(new OutputPass()); // tone mapping ACES + couleurs sRGB

  // --- Adapte le rendu à la taille de la zone de jeu ---
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return { renderer, composer, scene, camera };
}
