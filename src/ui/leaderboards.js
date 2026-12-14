// Classements en haut de l'écran : à gauche le top 5 du live (persos en vie depuis le plus
// longtemps, chrono en direct), à droite le top 5 permanent (meilleurs temps de tous les lives).
// Habillage tropical : panneaux en planches de bois cloués, étiquette feuille / coucher de soleil,
// médailles or / argent / bronze, chronos dans des pastilles.
import '@fontsource/lilita-one';

export function createLeaderboards(container) {
  injectStyle();
  const live = panel(container, 'left', '🌴', 'EN VIE', 'live');
  const records = panel(container, 'right', '🏆', 'RECORDS', 'records');
  return {
    // rows : [{ name, secs }] déjà triés, 5 maximum
    setLive(rows) { live.set(rows); },
    setRecords(rows) { records.set(rows); },
  };
}

// Temps en m:ss
export function formatTime(secs) {
  const s = Math.floor(secs);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function panel(container, side, icon, title, kind) {
  const el = document.createElement('div');
  el.className = `lb lb--${side} lb--${kind}`;
  el.innerHTML = `<div class="lb__tag"><span class="lb__icon">${icon}</span>${title}</div><div class="lb__body"></div>`;
  container.appendChild(el);
  const body = el.querySelector('.lb__body');

  let last = '';
  return {
    set(rows) {
      const html = rows.length
        ? rows.map((r, i) => `<div class="lb__row">
            <span class="lb__rank lb__rank--${i + 1}">${i + 1}</span>
            <span class="lb__name${r.name.length > 12 ? ' lb__name--long' : ''}">${escape(r.name)}</span>
            <span class="lb__time">${formatTime(r.secs)}</span></div>`).join('')
        : '<div class="lb__empty">—</div>';
      if (html !== last) { body.innerHTML = html; last = html; } // ne touche au DOM que si ça change
    },
  };
}

// Styles du classement (injectés une seule fois)
function injectStyle() {
  if (document.getElementById('lb-style')) return;
  const style = document.createElement('style');
  style.id = 'lb-style';
  style.textContent = `
  /* contour des lettres en ombres (text-stroke laisse des traces sur cette police) ; --o = couleur */
  .lb__tag, .lb__name {
    --outline: 0.07em 0 0 var(--o), -0.07em 0 0 var(--o), 0 0.07em 0 var(--o), 0 -0.07em 0 var(--o),
      0.05em 0.05em 0 var(--o), -0.05em 0.05em 0 var(--o), 0.05em -0.05em 0 var(--o), -0.05em -0.05em 0 var(--o),
      0 0.11em 0 var(--o);
  }
  .lb {
    position:absolute; top:2.5%; width:35%; box-sizing:border-box; pointer-events:none;
    padding:1.25em 0.55em 0.5em; border-radius:0.55em;
    font-family:"Lilita One","Arial Black",sans-serif; font-size:min(1.55vh, 2.45vw); line-height:1.3; color:#fff;
    /* planches : joints sombres + veinage doux sur un bois chaud */
    background:
      repeating-linear-gradient(180deg, transparent 0 1.6em, rgba(55,22,4,.55) 1.6em 1.72em),
      repeating-linear-gradient(90deg, rgba(255,255,255,.04) 0 0.35em, transparent 0.35em 0.9em),
      linear-gradient(180deg, #c27a3e, #8f4a1d);
    border:0.17em solid #4a2109;
    box-shadow: inset 0 0.16em 0 rgba(255,214,160,.45), 0 0.32em 0 #3a1806, 0 0.7em 1.1em rgba(0,0,0,.35);
  }
  .lb--left { left:2.5%; transform:rotate(-1.6deg); }
  .lb--right { right:2.5%; transform:rotate(1.6deg); }
  /* clous dans les coins */
  .lb::before, .lb::after {
    content:''; position:absolute; top:0.4em; width:0.42em; height:0.42em; border-radius:50%;
    background:radial-gradient(circle at 35% 35%, #f3e6c8, #8d7d5c); box-shadow:0 0 0 0.08em #3a1806;
  }
  .lb::before { left:0.4em; }
  .lb::after { right:0.4em; }

  /* étiquette du titre, posée à cheval sur le haut du panneau */
  .lb__tag {
    position:absolute; left:50%; top:-0.85em; transform:translateX(-50%); white-space:nowrap;
    padding:0.12em 0.75em 0.08em; border-radius:0.6em; font-size:1.3em; letter-spacing:0.03em;
    --o:#10240f; text-shadow:var(--outline);
    border:0.13em solid #10240f; box-shadow:0 0.18em 0 rgba(0,0,0,.35);
  }
  .lb--live .lb__tag { background:linear-gradient(180deg, #7ef06a, #1fa548); }
  .lb--records .lb__tag {
    background:linear-gradient(180deg, #ffd84a, #ff7a2f); --o:#5a1d00; border-color:#5a1d00;
  }
  .lb__icon { text-shadow:none; margin-right:0.3em; }

  .lb__row { display:flex; align-items:center; gap:0.38em; margin:0.2em 0; }
  .lb__name {
    flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
    --o:#2a0f02; text-shadow:var(--outline);
  }
  .lb__name--long { font-size:0.86em; }
  /* médaille de rang */
  .lb__rank {
    flex:none; width:1.35em; height:1.35em; border-radius:50%; display:inline-flex;
    align-items:center; justify-content:center; font-size:0.92em; color:#3a1806;
    background:#f5dfb0; box-shadow:0 0 0 0.12em #3a1806, inset 0 -0.15em 0 rgba(0,0,0,.18);
  }
  .lb__rank--1 { background:radial-gradient(circle at 35% 30%, #fff3a0, #ffc21a 60%, #d98b00); }
  .lb__rank--2 { background:radial-gradient(circle at 35% 30%, #ffffff, #d4dee8 60%, #9aa8b5); }
  .lb__rank--3 { background:radial-gradient(circle at 35% 30%, #ffd0a0, #e88a45 60%, #b45a1f); }
  /* chrono en pastille */
  .lb__time {
    flex:none; padding:0.02em 0.42em; border-radius:0.8em; font-size:0.95em;
    box-shadow:0 0 0 0.11em #3a1806;
  }
  .lb--live .lb__time { background:#c8f7b8; color:#0f4a1c; }
  .lb--records .lb__time { background:#ffe7a3; color:#5a2400; }
  .lb__empty { text-align:center; opacity:.8; }
  `;
  document.head.appendChild(style);
}

// Les pseudos viennent du chat : on les affiche comme du texte, jamais comme du HTML
function escape(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
