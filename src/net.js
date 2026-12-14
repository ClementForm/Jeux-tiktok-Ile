// Connexion WebSocket au serveur : reçoit les événements, envoie les commandes.
import { CONFIG } from './config.js';

export function connect(onEvent) {
  let ws;
  function open() {
    ws = new WebSocket(CONFIG.wsUrl);
    ws.onmessage = (e) => onEvent(JSON.parse(e.data));
    ws.onclose = () => setTimeout(open, 1000); // reconnexion auto
  }
  open();
  return {
    send(msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); },
  };
}
