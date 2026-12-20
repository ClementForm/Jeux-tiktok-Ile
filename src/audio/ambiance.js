// Sons d'ambiance de l'île, fabriqués en direct avec Web Audio (aucun fichier : pas de droits d'auteur).
// Vagues qui montent et retombent, vent léger, oiseaux tropicaux de temps en temps, grondement du volcan.
// Le navigateur interdit le son avant une action de l'utilisateur : un clic (ou une touche) sur la page l'active.
// Touche M : couper / remettre le son.
import { CONFIG } from '../config.js';

export function createAmbiance(container) {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = CONFIG.audio.volume;
  // Compresseur : égalise ambiance et musique (les vagues fortes ne couvrent plus la mélodie)
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.3;
  master.connect(comp).connect(ctx.destination);
  // Bus de l'ambiance (vagues, vent, oiseaux, volcan), réglé à part de la musique
  const amb = ctx.createGain();
  amb.gain.value = CONFIG.audio.ambiance;
  amb.connect(master);

  // Bruit enregistré une fois (4 s) et joué en boucle. brown = grave et doux (mer), sinon blanc (vent)
  const noise = (brown) => {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = brown ? last * 3.5 : w;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(0, Math.random() * 4);
    return src;
  };

  // Chaîne bruit -> filtre -> volume -> placement gauche/droite
  const layer = (brown, type, freq, q, pan, vol) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = vol;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    noise(brown).connect(f).connect(g).connect(p).connect(amb);
    return { f, g };
  };

  // --- Vagues : deux couches (gauche, droite) qui gonflent et retombent chacune à son rythme
  const waves = [layer(true, 'lowpass', 600, 0.5, -0.5, 0.3), layer(true, 'lowpass', 600, 0.5, 0.5, 0.3)];
  const swell = (w) => {
    const t = ctx.currentTime;
    const up = 1.5 + Math.random() * 1.5;   // la vague monte...
    const down = 2.5 + Math.random() * 2.5; // ...puis se retire sur le sable
    const peak = 0.4 + Math.random() * 0.3;
    w.g.gain.cancelScheduledValues(t);
    w.g.gain.setValueAtTime(w.g.gain.value, t);
    w.g.gain.linearRampToValueAtTime(peak, t + up);
    w.g.gain.linearRampToValueAtTime(0.2, t + up + down);
    w.f.frequency.cancelScheduledValues(t);
    w.f.frequency.setValueAtTime(w.f.frequency.value, t);
    w.f.frequency.linearRampToValueAtTime(1100, t + up); // plus clair quand la vague déferle
    w.f.frequency.linearRampToValueAtTime(500, t + up + down);
    setTimeout(() => swell(w), (up + down + Math.random() * 1.5) * 1000);
  };

  // --- Vent : souffle léger dont la force varie lentement
  const wind = layer(false, 'bandpass', 450, 0.7, 0, 0.04);
  const gust = () => {
    const t = ctx.currentTime;
    const d = 3 + Math.random() * 4;
    wind.g.gain.linearRampToValueAtTime(0.02 + Math.random() * 0.06, t + d);
    wind.f.frequency.linearRampToValueAtTime(350 + Math.random() * 300, t + d);
    setTimeout(gust, d * 1000);
  };

  // --- Grondement du volcan : très grave, discret
  layer(true, 'lowpass', 90, 0.7, -0.2, 0.2);

  // --- Oiseaux tropicaux : 2 à 5 petits cris montants, de temps en temps, à gauche ou à droite
  const chirp = (t, f0, f1, len, pan, vol) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + len * 0.2);
    g.gain.linearRampToValueAtTime(0, t + len);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    o.connect(g).connect(p).connect(amb);
    o.start(t);
    o.stop(t + len + 0.02);
  };
  const bird = () => {
    const t = ctx.currentTime + 0.05;
    const base = 1800 + Math.random() * 1500; // chaque oiseau a sa hauteur
    const pan = Math.random() * 1.6 - 0.8;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      chirp(t + i * 0.16, base, base * (1.3 + Math.random() * 0.3), 0.1, pan, 0.05);
    }
    setTimeout(bird, 4000 + Math.random() * 9000);
  };

  // Démarrage des boucles
  waves.forEach((w, i) => setTimeout(() => swell(w), i * 2200));
  gust();
  setTimeout(bird, 3000);

  // Petit rappel tant que le son est bloqué par le navigateur (disparaît au premier clic)
  const hint = document.createElement('div');
  hint.textContent = '🔇 Clique pour le son';
  hint.style.cssText = 'position:absolute;top:1%;right:2%;padding:0.4em 0.8em;border-radius:1em;'
    + 'background:rgba(0,0,0,0.55);color:#fff;font:bold 2.2vh sans-serif;pointer-events:none;z-index:50';
  container.appendChild(hint);
  let muted = false;
  const refresh = () => { hint.style.display = ctx.state === 'running' || muted ? 'none' : 'block'; };
  ctx.onstatechange = refresh;
  refresh();

  const unlock = () => { if (!muted) ctx.resume(); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'm') {
      muted = !muted;
      if (muted) ctx.suspend(); else ctx.resume();
    } else unlock();
  });
  return { ctx, master }; // pour brancher la musique sur le même son
}
