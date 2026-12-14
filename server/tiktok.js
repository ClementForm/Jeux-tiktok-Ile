// Connexion au vrai live TikTok (finalisée à l'étape 14).
// Traduit les événements TikTok en messages simples pour le front.
import { TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';

// Pseudo du spectateur (le format varie selon les versions de la lib)
const who = (d) => d.user?.uniqueId ?? d.uniqueId;

export function startTiktok(username, emit) {
  const conn = new TikTokLiveConnection(username);

  conn.connect()
    .then(() => console.log(`Connecté au live de ${username}`))
    .catch((err) => console.error('Connexion TikTok impossible :', err.message));

  conn.on(WebcastEvent.CHAT, (d) => emit({ type: 'comment', user: who(d), text: d.comment }));
  conn.on(WebcastEvent.LIKE, (d) => emit({ type: 'like', user: who(d), count: d.likeCount }));
  conn.on(WebcastEvent.GIFT, (d) => emit({ type: 'gift', user: who(d), giftId: d.giftId, diamonds: d.giftDetails?.diamondCount ?? d.diamondCount }));
  conn.on(WebcastEvent.FOLLOW, (d) => emit({ type: 'follow', user: who(d) }));

  return {};
}
