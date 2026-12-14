// Panneau « comment jouer » en bas de l'écran, même habillage bois que les classements.
// Tout est affiché en permanence :
//   ligne 1 : comment rejoindre l'île (le plus important, en plus gros)
//   ligne 2 : les likes
//   puis 4 cartes (2 x 2) : un pouvoir par palier de cadeau — ce qu'il fait et quel cadeau envoyer.
// Les cartes suivent CONFIG.gifts : si on échange les pouvoirs entre paliers, le panneau suit.
import { CONFIG } from '../config.js';

// Pouvoirs : [icône, nom, effet, couleur]
const POWERS = {
  coconut: ['🥥', 'NOIX DE COCO', `assomme un joueur ${CONFIG.coconutStun} s`, '#ffb46b'],
  shield: ['🛡️', 'BOUCLIER', "te protège d'une élimination", '#7fe9ff'],
  shark: ['🦈', 'REQUIN', 'croque un joueur au hasard', '#ff8a8a'],
  kraken: ['🐙', 'KRAKEN', 'emporte le n°1 !', '#d08cff'],
};

export function createGuide(container) {
  injectStyle();
  const el = document.createElement('div');
  el.className = 'guide';
  el.innerHTML = `
    <div class="guide__row guide__row--main">
      <span class="guide__icon">💬</span><span class="guide__key" style="--k:#7ef06a">ÉCRIS</span>
      <span class="guide__text">pour rejoindre l'île !</span>
    </div>
    <div class="guide__row">
      <span class="guide__icon">❤️</span><span class="guide__key" style="--k:#ff7aa2">LIKE</span>
      <span class="guide__text">= tu cours plus vite</span>
    </div>
    <div class="guide__cards">${cards()}</div>`;
  container.appendChild(el);
}

// Une carte par palier : pouvoir, effet, cadeau à envoyer (« Rose · 1 🪙 » ou « dès 10 🪙 »)
function cards() {
  let min = 1;
  return Object.values(CONFIG.gifts).map((tier) => {
    const [icon, name, effect, color] = POWERS[tier.action];
    const [gift, coins, img] = tier.example || [];
    const price = gift ? `${gift} · ${coins} 🪙` : `dès ${min} 🪙`;
    min = (tier.maxDiamonds ?? 0) + 1;
    // Icône du vrai cadeau TikTok (public/gifts/), sinon un paquet cadeau
    const giftIcon = img ? `<img class="guide__gift-img" src="${img}" alt="">` : '🎁';
    return `
      <div class="guide__card" style="--c:${color}">
        <div class="guide__card-head"><span class="guide__icon">${icon}</span><span class="guide__text">${name}</span></div>
        <div class="guide__card-effect">${effect}</div>
        <div class="guide__price">${giftIcon}<span>${price}</span></div>
      </div>`;
  }).join('');
}

function injectStyle() {
  if (document.getElementById('guide-style')) return;
  const style = document.createElement('style');
  style.id = 'guide-style';
  style.textContent = `
  .guide {
    position:absolute; left:50%; bottom:1.5%; transform:translateX(-50%) rotate(-0.6deg);
    width:80%; box-sizing:border-box; padding:0.4em 0.5em 0.5em; border-radius:0.55em; pointer-events:none;
    font-family:"Lilita One","Arial Black",sans-serif; font-size:min(1.7vh, 2.65vw); line-height:1.25; color:#fff;
    background:
      repeating-linear-gradient(180deg, transparent 0 1.85em, rgba(55,22,4,.5) 1.85em 1.97em),
      repeating-linear-gradient(90deg, rgba(255,255,255,.04) 0 0.35em, transparent 0.35em 0.9em),
      linear-gradient(180deg, #c27a3e, #8f4a1d);
    border:0.15em solid #4a2109;
    box-shadow: inset 0 0.14em 0 rgba(255,214,160,.45), 0 0.3em 0 #3a1806, 0 0.6em 1em rgba(0,0,0,.35);
  }
  .guide__row { display:flex; align-items:center; justify-content:center; gap:0.35em; white-space:nowrap; margin-top:0.2em; }
  .guide__row--main { font-size:1.2em; margin-top:0; }
  .guide__icon { font-size:1.05em; }
  /* mot-clé dans une étiquette colorée */
  .guide__key {
    padding:0.04em 0.45em 0; border-radius:0.5em; background:var(--k); color:#2a0f02;
    box-shadow:0 0 0 0.11em #2a0f02, inset 0 -0.14em 0 rgba(0,0,0,.18);
  }
  .guide__text {
    --o:#2a0f02;
    text-shadow: 0.07em 0 0 var(--o), -0.07em 0 0 var(--o), 0 0.07em 0 var(--o), 0 -0.07em 0 var(--o),
      0.05em 0.05em 0 var(--o), -0.05em 0.05em 0 var(--o), 0.05em -0.05em 0 var(--o), -0.05em -0.05em 0 var(--o),
      0 0.11em 0 var(--o);
  }
  /* cartes des pouvoirs : 2 x 2 */
  .guide__cards { display:grid; grid-template-columns:1fr 1fr; gap:0.35em; margin-top:0.4em; }
  .guide__card {
    display:flex; flex-direction:column; align-items:center; gap:0.12em; padding:0.25em 0.3em 0.3em;
    border-radius:0.5em; background:rgba(40,16,3,.55); box-shadow:inset 0 0 0 0.12em var(--c);
  }
  .guide__card-head { display:flex; align-items:center; gap:0.3em; font-size:1.05em; color:var(--c); white-space:nowrap; }
  .guide__card-effect { font-size:0.85em; color:#fff3dc; white-space:nowrap; }
  .guide__price {
    display:flex; align-items:center; gap:0.3em;
    padding:0.04em 0.55em 0 0.2em; border-radius:0.8em; font-size:0.85em; white-space:nowrap;
    background:#ffe7a3; color:#4a1d00; box-shadow:0 0 0 0.1em #3a1806;
  }
  /* icône du cadeau, un peu plus grande que le texte et qui déborde de la pastille */
  .guide__gift-img { width:1.9em; height:1.9em; margin:-0.45em 0 -0.4em; object-fit:contain; filter:drop-shadow(0 0.06em 0.08em rgba(0,0,0,.45)); }
  `;
  document.head.appendChild(style);
}
