// Point d'entrée : lance Vite (le front) + le serveur WebSocket,
// puis branche la source d'événements (simulateur ou vrai live TikTok).
//   npm run sim              -> simulateur
//   npm run live -- @pseudo  -> vrai live TikTok
import { createServer } from 'vite';
import { WebSocketServer } from 'ws';
import { startSimulator } from './simulator.js';
import { startTiktok } from './tiktok.js';
import { readLeaderboard, addTime } from './leaderboard.js';

const WS_PORT = 8787;
const args = process.argv.slice(2);
const isLive = args.includes('--live');
const username = args.find((a) => a.startsWith('@'));

// --- WebSocket : diffuse les événements à tous les fronts connectés ---
const wss = new WebSocketServer({ port: WS_PORT });

function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(data);
  }
}

// Source d'événements : chaque événement {type, user, ...} part vers le front
let source;
if (isLive) {
  if (!username) {
    console.error('Usage : npm run live -- @pseudo');
    process.exit(1);
  }
  source = startTiktok(username, broadcast);
} else {
  source = startSimulator(broadcast);
}

wss.on('connection', (ws) => {
  // À la connexion : on envoie le mode et le classement permanent
  ws.send(JSON.stringify({ type: 'hello', mode: isLive ? 'live' : 'sim' }));
  ws.send(JSON.stringify({ type: 'leaderboard', entries: readLeaderboard() }));
  source.reset?.(); // simulateur : nouvelle partie de test

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    // Temps de survie d'un joueur (éliminé, ou toujours en vie et dans le top) : classement permanent
    if (msg.type === 'survival') {
      const entries = addTime(msg.user, msg.seconds);
      if (entries) broadcast({ type: 'leaderboard', entries });
    }
    // Commandes clavier du simulateur (ignorées en live)
    if (msg.type === 'sim' && source.command) source.command(msg.action, msg);
  });
});

// --- Front : serveur de dev Vite ---
const vite = await createServer({ server: { port: 5173 } });
await vite.listen();
console.log(`Mode : ${isLive ? 'LIVE ' + username : 'SIMULATION'}`);
console.log(`Jeu : http://localhost:5173  |  WebSocket : ws://localhost:${WS_PORT}`);
