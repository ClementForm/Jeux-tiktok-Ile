// Panneau du mode simulation (jamais affiché en live) : FPS, nombre de joueurs, touches du clavier.
// [touche, action envoyée au simulateur, texte affiché]
const KEYS = [
  ['c', 'comment', 'nouveau joueur'],
  ['b', 'burst', '+10 joueurs'],
  ['l', 'like', 'like'],
  ['1', 'gift-small', 'petit cadeau'],
  ['2', 'gift-medium', 'moyen cadeau'],
  ['3', 'gift-big', 'gros cadeau'],
  ['4', 'gift-huge', 'énorme cadeau'],
  ['d', 'disaster', 'catastrophe'],
];
export const SIM_KEYS = Object.fromEntries(KEYS.map(([k, action]) => [k, action]));

export function createSimPanel(container) {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute; left:8px; bottom:22%; padding:6px 9px; border-radius:6px;
    background:rgba(0,0,0,.45); color:#fff; font:600 11px/1.45 system-ui, sans-serif; pointer-events:none;`;
  const fps = document.createElement('div');
  fps.style.cssText = 'font-size:13px; font-weight:800;';
  const count = document.createElement('div');
  count.style.cssText = 'font-size:13px; font-weight:800; margin-bottom:3px;';
  const keys = document.createElement('div');
  keys.innerHTML = KEYS.map(([k, , label]) => `<b>${k.toUpperCase()}</b> ${label}`).join('<br>');
  // Dernier spectateur qui a liké (pour repérer son perso qui court)
  const liked = document.createElement('div');
  liked.style.cssText = 'margin-top:3px; color:#ffd84a; font-weight:800;';
  el.append(fps, count, keys, liked);
  container.appendChild(el);

  // Compte les images rendues chaque seconde ; players = nombre de joueurs sur l'île
  let frames = 0, last = performance.now(), shown = -1;
  return {
    like(user) { liked.textContent = `♥ like : ${user}`; },
    tick(players) {
      frames++;
      if (players !== shown) {
        count.textContent = `${players} joueur${players > 1 ? 's' : ''}`;
        shown = players;
      }
      const t = performance.now();
      if (t - last >= 1000) {
        fps.textContent = `${Math.round((frames * 1000) / (t - last))} FPS`;
        frames = 0;
        last = t;
      }
    },
  };
}
