// Eau de la rivière (films de jungle) : miroir déformé par le courant, eau boueuse vue d'en haut, berges plus claires,
// écume légère au bord et ondes autour de la personne qui marche dedans.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }`;

export function createRiver(geometry, { souvenir = false } = {}) {
  const shader = {
    name: 'Riviere',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 },
      uDeep: { value: new THREE.Color(souvenir ? '#5a4c26' : '#3a4022') }, uShallow: { value: new THREE.Color(souvenir ? '#7f6c40' : '#635c38') },
      uSun: { value: new THREE.Vector3(0.25, 0.93, 0.19).normalize() }, uSunColor: { value: new THREE.Color('#fff0cc') },
      uWader: { value: new THREE.Vector4(0, 0, 0, 0) },              // x, z, force
      fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 100 },
    },
    vertexShader: `attribute float aDepth; varying float vBed; uniform mat4 textureMatrix; varying vec4 vRef; varying vec3 vWorld; varying vec2 vUv; varying float vDepth;
      void main() { vUv = uv; vBed = aDepth; vRef = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
        vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, fogNear, fogFar; uniform vec3 uDeep, uShallow, uSun, uSunColor, fogColor; uniform vec4 uWader;
      varying vec4 vRef; varying vec3 vWorld; varying vec2 vUv; varying float vDepth, vBed;
      ${NOISE}
      float relief(vec2 p) {
        float h = 0.55 * fbm(vec2(p.x * 1.5, p.y * 0.75 + uTime * 0.55)) + 0.3 * fbm(vec2(p.x * 3.4 + 7.0, p.y * 1.9 + uTime * 0.95));
        vec2 d = p - uWader.xy; float r = length(d);                    // ondes autour de la personne, sillage derrière elle
        h += uWader.z * 0.13 * sin(r * 9.0 - uTime * 7.0) * exp(-r * 1.25) * smoothstep(0.12, 0.5, r);
        return h;
      }
      void main() {
        vec2 p = vWorld.xz; float e = 0.05, h = relief(p);
        vec2 g = vec2(relief(p + vec2(e, 0.0)) - h, relief(p + vec2(0.0, e)) - h) / e;
        float far = smoothstep(4.0, 40.0, vDepth);
        vec3 n = normalize(vec3(-g.x * mix(0.34, 0.1, far), 1.0, -g.y * mix(0.34, 0.1, far)));
        vec3 v = normalize(cameraPosition - vWorld);
        vec2 uv = vRef.xy / vRef.w + n.xz * vec2(0.09, 0.14);
        vec3 refl = texture2D(tDiffuse, clamp(uv, 0.002, 0.998)).rgb;
        float fres = 0.05 + 0.8 * pow(1.0 - max(dot(n, v), 0.0), 3.2);
        float edge = clamp(vBed, 0.0, 0.5);                               // profondeur : 0 à la rive, 0,5 au milieu
        float wob = 0.03 * (fbm(p * 1.3) - 0.5);
        float shore = 1.0 - smoothstep(0.03, 0.3, edge + wob);
        vec3 body = mix(uDeep, uShallow, shore * 0.75 + 0.3 * smoothstep(0.35, 0.75, fbm(vec2(p.x * 0.9, p.y * 0.22 + uTime * 0.16))));
        body *= 0.75 + 0.5 * h + 0.35 * clamp(-g.y * 0.4, -0.5, 0.6);
        vec3 col = mix(body, refl, clamp(fres, 0.0, 0.85));
        float sp = pow(max(dot(reflect(-uSun, n), v), 0.0), 140.0);
        col += uSunColor * sp * 1.1;
        float foam = smoothstep(0.55, 0.8, fbm(vec2(p.x * 3.0, p.y * 2.0 + uTime * 0.5))) * (1.0 - smoothstep(0.06, 0.16, edge + wob));
        col = mix(col, vec3(0.62, 0.6, 0.46), foam * 0.35);
        col = mix(col, fogColor, smoothstep(fogNear, fogFar, vDepth));
        gl_FragColor = vec4(col, smoothstep(-0.005, 0.1, vBed + wob * 0.8));
      }`,
  };
  const water = new Reflector(geometry, { shader, textureWidth: 1080, textureHeight: 1080 });
  water.rotation.x = -Math.PI / 2;
  water.userData.noAO = true;
  water.material.transparent = true; water.renderOrder = -1;      // avant la brume et les rayons
  const u = water.material.uniforms;
  water.userData.update = (time, fog, wader) => {
    u.uTime.value = time; u.fogColor.value.copy(fog.color); u.fogNear.value = fog.near; u.fogFar.value = fog.far;
    if (wader) u.uWader.value.set(wader.x, wader.z, 1, 0); else u.uWader.value.z = 0;
  };
  return water;
}
