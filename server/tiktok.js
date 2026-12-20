// Connexion au vrai live TikTok (finalisée à l'étape 14).
// Traduit les événements TikTok en messages simples pour le front.
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

// Pseudo du spectateur (le format varie selon les versions de la lib)
const who = (d) => d.user?.uniqueId ?? d.uniqueId;

export function startTiktok(username, emit) {
  const conn = new TikTokLiveConnection(username);

  // Connexion, et nouvel essai toutes les 15 s si le live n'a pas encore commencé ou s'il coupe
  const connect = () => conn.connect()
    .then(() => console.log(`Connecté au live de ${username}`))
    .catch((err) => {
      console.error('Connexion TikTok impossible :', err.message, '(nouvel essai dans 15 s)');
      setTimeout(connect, 15000);
    });
  connect();
  conn.on(ControlEvent.DISCONNECTED, () => {
    console.log('Live déconnecté (nouvel essai dans 15 s)');
    setTimeout(connect, 15000);
  });

  conn.on(WebcastEvent.CHAT, (d) => emit({ type: 'comment', user: who(d), text: d.comment }));
  conn.on(WebcastEvent.LIKE, (d) => emit({ type: 'like', user: who(d), count: d.likeCount }));
  // Cadeaux en série (ex. 10 Roses d'affilée, giftType 1) : TikTok envoie un événement pendant la série
  // puis un dernier avec repeatEnd ; on ne compte que ce dernier, avec le nombre de cadeaux de la série
  conn.on(WebcastEvent.GIFT, (d) => {
    if (d.giftDetails?.giftType === 1 && !d.repeatEnd) return;
    emit({
      type: 'gift', user: who(d), giftId: d.giftId,
      diamonds: d.giftDetails?.diamondCount ?? d.diamondCount, // prix d'UN cadeau
      count: d.repeatCount || 1,
    });
  });
  conn.on(WebcastEvent.FOLLOW, (d) => emit({ type: 'follow', user: who(d) }));

  return {};
}
