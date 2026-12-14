// Petites annonces au-dessus du panneau du bas (pouvoirs, requin) : 3 au maximum, empilées,
// chacune disparaît après quelques secondes. Ne gêne pas le grand bandeau des catastrophes.
const MAX = 3;
const LIFE = 3500; // ms

export function createToasts(container) {
  injectStyle();
  const el = document.createElement('div');
  el.className = 'toasts';
  container.appendChild(el);

  return {
    // icon : emoji ; parts : texte, les pseudos entre {} sont mis en couleur
    show(icon, text, color = '#ffd84a') {
      const t = document.createElement('div');
      t.className = 'toast';
      t.style.setProperty('--c', color);
      t.innerHTML = `<span class="toast__icon">${icon}</span><span>${format(text)}</span>`;
      el.appendChild(t);
      while (el.children.length > MAX) el.firstChild.remove();
      setTimeout(() => { t.classList.add('is-out'); setTimeout(() => t.remove(), 300); }, LIFE);
    },
  };
}

// « {lea} a un bouclier » -> pseudo en couleur ; tout le texte est échappé (pseudos venus du chat)
function format(text) {
  return escape(text).replace(/\{([^}]*)\}/g, '<b class="toast__name">$1</b>');
}
function escape(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function injectStyle() {
  if (document.getElementById('toasts-style')) return;
  const style = document.createElement('style');
  style.id = 'toasts-style';
  style.textContent = `
  .toasts {
    position:absolute; left:50%; bottom:23%; transform:translateX(-50%); width:94%;
    display:flex; flex-direction:column; align-items:center; gap:0.3em; pointer-events:none;
    font-family:"Lilita One","Arial Black",sans-serif; font-size:min(2.2vh, 3.4vw);
  }
  .toast {
    display:flex; align-items:center; gap:0.35em; max-width:100%; white-space:nowrap; overflow:hidden;
    padding:0.18em 0.7em 0.12em; border-radius:1em; color:#fff;
    background:rgba(20,10,4,.72); box-shadow:0 0 0 0.12em var(--c), 0 0.25em 0.6em rgba(0,0,0,.35);
    animation:toast-in .3s cubic-bezier(.3,1.6,.5,1); transition:opacity .3s, transform .3s;
  }
  .toast.is-out { opacity:0; transform:translateY(0.5em); }
  .toast__icon { font-size:1.15em; }
  .toast__name { color:var(--c); font-weight:normal; }
  @keyframes toast-in { from { opacity:0; transform:scale(.6); } to { opacity:1; transform:scale(1); } }
  `;
  document.head.appendChild(style);
}
