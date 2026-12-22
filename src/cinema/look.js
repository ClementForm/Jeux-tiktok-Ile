// Finition d'image des films (jamais en live) : ombres de contact (occlusion ambiante), profondeur de champ douce,
// puis étalonnage léger (contraste, teintes, coins assombris).
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Occlusion : on ignore tout ce qui est transparent (nuages, brume, pluie, rayons) et les cartes de feuilles
class CineAO extends GTAOPass {
  _overrideVisibility() {
    this._hidden = [];
    this.scene.traverse((o) => {
      if (!o.visible) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (o.isPoints || o.isLine || o.isSprite || o.userData.noAO || (o.isMesh && mat?.transparent)) { o.visible = false; this._hidden.push(o); }
    });
  }
  _restoreVisibility() { for (const o of this._hidden) o.visible = true; }
}

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const DofShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uFocus: { value: 5 }, uAperture: { value: 0 }, uNear: { value: 0.5 }, uFar: { value: 700 }, uRes: { value: new THREE.Vector2(1080, 1920) } },
  vertexShader: VS,
  fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform float uFocus, uAperture, uNear, uFar; uniform vec2 uRes; varying vec2 vUv;
    float dist(vec2 uv) { float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
    float coc(float d) { float s = max(0.0, abs(d - uFocus) - uFocus * 0.14); return min(uAperture * s / d, 1.0); }    // zone nette autour du sujet
    void main() {
      vec4 c = texture2D(tDiffuse, vUv); float R = uRes.x * 0.0095, d0 = dist(vUv), c0 = coc(d0);
      if (uAperture < 0.001) { gl_FragColor = c; return; }
      vec3 sum = c.rgb; float w = 1.0;
      for (int i = 1; i < 56; i++) {
        float r = sqrt(float(i) / 56.0), a = float(i) * 2.39996;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * R / uRes;
        float d = dist(uv), k = coc(d);
        float reach = d > d0 ? min(k, c0) : k;                          // un sujet net ne bave pas sur le fond flou
        float s = smoothstep(r - 0.12, r + 0.12, reach);
        sum += min(texture2D(tDiffuse, uv).rgb, vec3(6.0)) * s; w += s;
      }
      gl_FragColor = vec4(sum / w, c.a);
    }`,
};

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uContrast: { value: 0.12 }, uSat: { value: 1.06 }, uShadow: { value: new THREE.Color(0.0, 0.012, 0.02) }, uLight: { value: new THREE.Color(1.02, 1.005, 0.97) }, uVignette: { value: 0.24 }, uGain: { value: 1 } },
  vertexShader: VS,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uContrast, uSat, uVignette, uGain; uniform vec3 uShadow, uLight; varying vec2 vUv;
    void main() {
      vec3 c = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0); c = 1.0 - pow(1.0 - c, vec3(uGain));
      c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat);
      c = c * mix(vec3(1.0), uLight, l) + uShadow * (1.0 - l) * (1.0 - l);
      vec2 q = (vUv - 0.5) * vec2(0.9, 1.05); c *= 1.0 - uVignette * smoothstep(0.12, 0.62, dot(q, q) * 1.35);
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;      // évite les bandes dans les dégradés
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createLook({ composer, renderer, scene, camera, film }) {
  scene.traverse((o) => { if (o.isDirectionalLight) { o.shadow.normalBias = Math.max(o.shadow.normalBias, 0.03); o.shadow.bias = Math.min(o.shadow.bias, -0.0012); } });   // pas de points d'ombre sur la peau
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const ao = new CineAO(scene, camera, size.x, size.y);
  ao.normalMaterial.side = THREE.DoubleSide;
  ao.updateGtaoMaterial({ radius: film.look?.aoRadius ?? 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.blendIntensity = film.look?.ao ?? 0.85;
  const dof = new ShaderPass(DofShader), grade = new ShaderPass(GradeShader);
  composer.insertPass(ao, 1);
  composer.insertPass(dof, 2);
  composer.addPass(grade);
  // film.look.gain : éclaircit une scène sombre ; film.look.vignette : force des coins assombris
  grade.uniforms.uGain.value = film.look?.gain ?? 1;
  grade.uniforms.uVignette.value = film.look?.vignette ?? 0.24;
  const u = dof.uniforms;
  u.tDepth.value = ao.depthTexture;
  const target = new THREE.Vector3();
  // Mise au point sur ce que la caméra regarde (ou shot.focus) ; plus le sujet est proche, plus le fond est flou
  return (shot, look) => {
    renderer.getDrawingBufferSize(u.uRes.value);
    u.uNear.value = camera.near; u.uFar.value = camera.far;
    const f = shot.focus ?? camera.position.distanceTo(target.copy(look));
    u.uFocus.value = f;
    u.uAperture.value = shot.dof ?? (film.jungle ? THREE.MathUtils.clamp(3.4 / f, 0, 1.0) * THREE.MathUtils.smoothstep(16 - f, 0, 9) : 0);
  };
}
