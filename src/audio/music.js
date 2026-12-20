// Petite musique tropicale fabriquée en direct (Web Audio, aucun fichier : pas de droits d'auteur).
// Basse calypso, accords de marimba à contretemps, shaker, et un steel drum qui improvise
// sur la gamme pentatonique : la mélodie change sans arrêt, elle ne lasse pas pendant un long live.
import { CONFIG } from '../config.js';

const BPM = 100;
const STEP = 60 / BPM / 2; // une croche
// Grille d'accords (notes MIDI) : Do - La mineur - Fa - Sol, une mesure chacun
const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
// Gamme pentatonique de Do (do ré mi sol la) sur deux octaves, pour le steel drum
const SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function createMusic({ ctx, master }) {
  const out = ctx.createGain();
  out.gain.value = CONFIG.audio.music;
  out.connect(master);

  // Bruit blanc court pour le shaker
  const buf = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
  buf.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });

  // Une note : plusieurs sinusoïdes (partiels) qui s'éteignent vite, comme une percussion
  const note = (t, f, partials, vol, len, pan = 0, type = 'sine') => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(out);
    for (const [mult, amp] of partials) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      const a = ctx.createGain();
      a.gain.value = amp;
      o.connect(a).connect(g);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  };

  const steelDrum = (t, m) => note(t, hz(m), [[1, 1], [2, 0.45], [3.01, 0.12]], 0.16, 0.7, 0.15);
  const marimba = (t, m, pan) => note(t, hz(m), [[1, 1], [4, 0.1]], 0.05, 0.25, pan);
  const bass = (t, m, len) => note(t, hz(m), [[1, 1]], 0.22, len, 0, 'triangle');
  const shaker = (t, vol) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    s.connect(f).connect(g).connect(out);
    s.start(t);
  };

  let melody = 2; // position du steel drum dans la gamme (marche au hasard, par petits pas)

  // Joue la croche n° step à l'instant t
  const play = (step, t) => {
    const bar = Math.floor(step / 8);
    const s = step % 8;           // croche dans la mesure
    const chord = CHORDS[bar % 4];
    const root = chord[0] - 24;

    // Basse calypso : fondamentale, quinte, fondamentale, quinte
    if (s === 0) bass(t, root, STEP * 2.5);
    if (s === 3 || s === 6) bass(t, root + 7, STEP * 1.2);
    if (s === 4) bass(t, root, STEP * 1.5);

    // Marimba : accord bref sur les contretemps
    if (s % 2 === 1) chord.forEach((m, i) => marimba(t, m, (i - 1) * 0.4));

    // Shaker sur toutes les croches, plus fort à contretemps
    shaker(t, s % 2 ? 0.05 : 0.025);

    // Steel drum : plus de notes sur les temps forts, la 4e mesure de chaque phrase respire
    const phraseEnd = bar % 4 === 3;
    const chance = phraseEnd ? (s === 0 ? 1 : 0.12) : s % 2 === 0 ? 0.6 : 0.35;
    if (Math.random() < chance) {
      melody = Math.max(0, Math.min(SCALE.length - 1, melody + Math.round((Math.random() - 0.5) * 4)));
      // Sur le 1er temps, on se cale sur une note de l'accord pour rester juste
      let m = SCALE[melody];
      if (s === 0) {
        m = chord.map((c) => c + 12 * Math.round((m - c) / 12))
          .reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
      }
      steelDrum(t, m);
    }
  };

  // Programmation des notes un peu à l'avance (1,5 s), pour ne pas hacher si le navigateur ralentit les timers
  let step = 0;
  let next = 0;
  setInterval(() => {
    if (ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05; // reprise après une coupure
    while (next < ctx.currentTime + 1.5) {
      play(step++, next);
      next += STEP;
    }
  }, 200);
}
