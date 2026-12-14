// Temps de survie : alimente les classements, envoie les temps au serveur (classement permanent)
// et annonce « NOUVEAU RECORD ! » quand un perso dépasse le meilleur temps de tous les lives.
import { formatTime } from '../ui/leaderboards.js';

const RECORD_MIN = 20;  // pas d'annonce de record pour moins de 20 s
const SAVE_EVERY = 5;   // (s) les persos en vie qui entrent dans le top permanent sont enregistrés

export function createSurvival({ players, boards, banner, send }) {
  let records = [];      // [{ name, secs }] triés du meilleur au moins bon
  let nextTick = 0, nextSave = 0;

  // Un joueur éliminé : son temps part au classement permanent
  players.setOnEliminated((p, secs) => {
    if (secs >= 5) send({ type: 'survival', user: p.name, seconds: secs });
  });

  return {
    // Classement permanent reçu du serveur : { pseudo: secondes }
    setRecords(entries) {
      records = Object.entries(entries || {})
        .map(([name, secs]) => ({ name, secs }))
        .sort((a, b) => b.secs - a.secs);
      boards.setRecords(records.slice(0, 5));
    },

    update(t) {
      if (t < nextTick) return; // une fois par seconde suffit
      nextTick = t + 1;
      const alive = players.alive()
        .map((p) => ({ p, name: p.name, secs: players.survival(p) }))
        .sort((a, b) => b.secs - a.secs);
      boards.setLive(alive.slice(0, 5));

      // Nouveau record : le perso qui tient depuis le plus longtemps dépasse le meilleur temps
      // enregistré (annoncé une seule fois par vie)
      const top = alive[0];
      // (on compare aux records des joueurs qui ne sont plus en vie : les vivants y figurent déjà)
      const vivants = new Set(alive.map((a) => a.name));
      const best = records.find((r) => !vivants.has(r.name))?.secs ?? 0;
      if (top && top.secs >= RECORD_MIN && top.secs > best && !top.p.recordAnnounced) {
        top.p.recordAnnounced = true;
        banner.show('NOUVEAU RECORD !', `${top.name} · ${formatTime(top.secs)}`, '#ffd84a', 3);
      }

      // Les persos en vie assez bons pour le top permanent y entrent en direct
      if (t >= nextSave) {
        nextSave = t + SAVE_EVERY;
        const fifth = records[4]?.secs ?? 0;
        for (const a of alive) {
          if (a.secs >= 10 && a.secs > fifth) send({ type: 'survival', user: a.name, seconds: a.secs });
        }
      }
    },
  };
}
