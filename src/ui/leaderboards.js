// Classements en haut de l'écran : à gauche le top 5 du live (persos en vie depuis le plus
// longtemps, chrono en direct), à droite le top 5 permanent (meilleurs temps de tous les lives).
export function createLeaderboards(container) {
  const live = panel(container, 'left', 'EN VIE', '#7dffa8');
  const records = panel(container, 'right', 'RECORDS', '#ffd84a');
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

function panel(container, side, title, color) {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute; top:2%; ${side}:2.5%; width:45%; box-sizing:border-box;
    padding:0.5em 0.7em; border-radius:0.6em; background:rgba(8,14,30,0.5); pointer-events:none;
    font-family:"Arial Black","Segoe UI Black",sans-serif; font-size:min(2vh, 3.1vw); color:#fff;
    paint-order:stroke fill; -webkit-text-stroke:0.2em #0d1220; line-height:1.35;`;
  const head = document.createElement('div');
  head.textContent = title;
  head.style.cssText = `color:${color}; font-size:1.15em; margin-bottom:0.15em;`;
  const body = document.createElement('div');
  el.append(head, body);
  container.appendChild(el);

  let last = '';
  return {
    set(rows) {
      const html = rows.length
        ? rows.map((r, i) => `<div style="display:flex; gap:0.4em">
            <span style="color:${color}">${i + 1}</span>
            <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap">${escape(r.name)}</span>
            <span>${formatTime(r.secs)}</span></div>`).join('')
        : '<div style="opacity:.7">—</div>';
      if (html !== last) { body.innerHTML = html; last = html; } // ne touche au DOM que si ça change
    },
  };
}

// Les pseudos viennent du chat : on les affiche comme du texte, jamais comme du HTML
function escape(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
