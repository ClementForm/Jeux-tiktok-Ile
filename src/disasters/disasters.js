// Catastrophes : toutes les CONFIG.disasterInterval secondes (ou touche D du simulateur),
// annonce de CONFIG.disasterWarning secondes avec la zone en rouge : les persos qui s'y trouvent
// s'enfuient d'eux-mêmes (plus vite s'ils ont des likes), puis la catastrophe frappe.
import { CONFIG } from '../config.js';
import { createZone } from './zone.js';
import { createTsunami } from './tsunami.js';
import { createEruption } from './eruption.js';

export function createDisasters({ scene, players, banner }) {
  const zone = createZone();
  scene.add(zone.mesh);
  const all = [createTsunami(scene, zone, players), createEruption(scene, zone, players)]; // requin : étape 6

  let state = 'idle', current = null, nextAt = CONFIG.disasterInterval, warnEnd = 0, force = false;
  let auto = true;   // false en mode cinéma : seules les catastrophes imposées arrivent
  let forced = null; // mode cinéma : { kind: 'tsunami' | 'eruption', opts } imposés à la prochaine annonce
  let lastCount = -1;
  let count = 0; // catastrophes déjà passées dans la vague en cours (la difficulté monte)
  let calmEnd = 0;
  let waiting = null; // pas assez de joueurs : nombre de joueurs en vie (null = la partie tourne)
  let waitShown = '';  // texte du bandeau d'attente affiché
  // Réglages de la n-ième catastrophe (n = 0 pour la première)
  function difficulty(n) {
    const d = {};
    for (const [key, [start, step, max]] of Object.entries(CONFIG.difficulty)) d[key] = Math.min(max, start + step * n);
    return d;
  }

  // Annonce d'une catastrophe : zone en rouge, les persos dans la zone vont fuir
  function announce(t) {
    // Au hasard, mais jamais deux fois la même d'affilée
    const choices = all.filter((d) => d !== current);
    current = choices[Math.floor(Math.random() * choices.length)];
    if (forced) current = all[forced.kind === 'eruption' ? 1 : 0]; // catastrophe imposée (mode cinéma)
    const diff = difficulty(count++);
    current.prepare(diff, forced?.opts);
    forced = null;
    players.setDanger(zone.inside, diff.reactionDelay);
    state = 'warning';
    warnEnd = t + CONFIG.disasterWarning;
    lastCount = -1;
  }

  function update(t, dt) {
    zone.update(t);
    for (const d of all) d.animate(t, dt); // particules (s'éteignent même après la catastrophe)
    const u = zone.uniforms;

    if (state === 'idle') {
      u.uWarn.value = Math.max(0, u.uWarn.value - dt * 2);
      if (waiting !== null && !force) {
        // En attente de joueurs : la prochaine catastrophe est repoussée, bandeau d'invitation
        nextAt += dt;
        const info = `${waiting}/${CONFIG.minPlayers} · Écris pour rejoindre l'île !`;
        if (info !== waitShown || !banner.visible) { banner.show('EN ATTENTE', info, '#7dffa8'); waitShown = info; }
        return;
      }
      if (waitShown) { banner.hide(); waitShown = ''; } // assez de monde : la partie reprend
      if (force || (auto && t >= nextAt)) { force = false; announce(t); }
    } else if (state === 'warning') {
      u.uWarn.value = Math.min(1, u.uWarn.value + dt * 3);
      const left = Math.ceil(warnEnd - t);
      if (left !== lastCount) {
        lastCount = left;
        banner.show(`${current.title} ${left}`, `Niveau ${count} · ${current.hint}`, '#ffe14d');
      }
      if (t >= warnEnd) {
        state = 'impact';
        current.start(t);
        banner.show(current.title + ' !', '', '#7fe9ff');
      }
    } else if (state === 'impact') {
      if (current.update(t)) {
        // Fin : bilan, les persos reprennent leur promenade
        players.setDanger(null);
        const n = current.victims;
        banner.show(n ? `${n} ${current.verb}${n > 1 ? 's' : ''} !` : 'Ouf !', n ? '' : 'Tout le monde a survécu', '#fff', 3);
        if (count >= CONFIG.waves.length) {
          // Pic de la vague passé : accalmie, puis la difficulté repart du niveau 1
          state = 'calm';
          calmEnd = t + 3 + CONFIG.waves.calm;
        } else {
          state = 'idle';
          nextAt = t + CONFIG.disasterInterval;
        }
      }
    } else if (state === 'calm') {
      u.uWarn.value = Math.max(0, u.uWarn.value - dt * 2);
      if (calmEnd - t < CONFIG.waves.calm && !banner.visible) {
        banner.show('ACCALMIE', "Écris pour revenir sur l'île !", '#7dffa8', 4);
      }
      if (t >= calmEnd) {
        count = 0;
        state = 'idle';
        nextAt = t + 2;
      }
    }
  }

  return {
    update,
    // Nombre de joueurs en vie : sous CONFIG.minPlayers, plus de nouvelle catastrophe (celle en cours finit)
    setPlayers(n) { waiting = n < CONFIG.minPlayers ? n : null; },
    // Touche D du simulateur : déclenche une catastrophe tout de suite (même pendant l'accalmie)
    // kind (facultatif, mode cinéma) : 'tsunami' ou 'eruption', opts passés à prepare (ex. { side: 0 })
    force(kind, opts) {
      if (state === 'calm') { count = 0; state = 'idle'; }
      if (state === 'idle') { force = true; if (kind) forced = { kind, opts }; }
    },
    setAuto(on) { auto = on; },
    zone, // nappe de la zone (le mode cinéma cache le rouge)
    // Niveau de la vague (1 = début) pour l'affichage
    get level() { return count; },
  };
}
