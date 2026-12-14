// Classement permanent : meilleur temps de survie (en secondes) de chaque joueur, stocké dans leaderboard.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FILE = new URL('./leaderboard.json', import.meta.url);

export function readLeaderboard() {
  if (!existsSync(FILE)) return {};
  try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return {}; }
}

// Enregistre un temps de survie s'il bat le meilleur temps du joueur ; renvoie le classement si changé
export function addTime(user, seconds) {
  const board = readLeaderboard();
  seconds = Math.floor(seconds);
  if (!user || !(seconds > (board[user] || 0))) return null;
  board[user] = seconds;
  writeFileSync(FILE, JSON.stringify(board, null, 2));
  return board;
}
