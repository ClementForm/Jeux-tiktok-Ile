// Bandeau d'annonce en haut de l'écran (catastrophes) : gros texte gras à contour sombre.
export function createBanner(container) {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute; left:4%; right:4%; top:23%; text-align:center; pointer-events:none;
    font-family:"Arial Black","Segoe UI Black",sans-serif; color:#fff; paint-order:stroke fill;
    -webkit-text-stroke:0.16em #0d1220; transition:opacity .25s; opacity:0;`;
  const title = document.createElement('div');
  title.style.cssText = 'font-size:min(6.2vh, 9.5vw); line-height:1.15; letter-spacing:0.02em; white-space:nowrap;';
  const sub = document.createElement('div');
  sub.style.cssText = 'font-size:min(2.6vh, 4vw); margin-top:0.45em; -webkit-text-stroke-width:0.22em;';
  el.append(title, sub);
  container.appendChild(el);

  let hideAt = 0;
  return {
    // Affiche un titre (couleur au choix) et une ligne d'info ; duration en s (0 = jusqu'au prochain appel)
    show(text, info = '', color = '#fff', duration = 0) {
      title.textContent = text;
      title.style.color = color;
      // Titre long (ex. « NOUVEAU RECORD ! ») : police réduite pour tenir sur une ligne
      const k = Math.min(1, 11 / text.length);
      title.style.fontSize = `min(${(6.2 * k).toFixed(2)}vh, ${(9.5 * k).toFixed(2)}vw)`;
      sub.textContent = info;
      el.style.opacity = 1;
      hideAt = duration ? performance.now() + duration * 1000 : 0;
    },
    hide() { el.style.opacity = 0; hideAt = 0; },
    get visible() { return el.style.opacity === '1'; },
    update() { if (hideAt && performance.now() > hideAt) this.hide(); },
  };
}
