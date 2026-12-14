// Capture du jeu (le serveur `npm run sim` doit tourner).
// Usage : node scripts/capture.mjs captures/etape-1.png [largeur] [hauteur]
import { chromium } from 'playwright';

const [out = 'captures/capture.png', w = '540', h = '960'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5173');
await page.waitForTimeout(2500);
await page.screenshot({ path: out });
await browser.close();
console.log('Capture :', out);
if (errors.length) console.log('Erreurs :\n' + errors.join('\n'));
