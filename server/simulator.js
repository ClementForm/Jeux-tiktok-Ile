// Simulateur : faux spectateurs qui arrivent tout seuls,
// + commandes envoyées par le clavier du front (commentaire, like, cadeaux, catastrophe).

const FIRST = ['lea', 'max', 'zoe', 'tom', 'ines', 'noah', 'jade', 'lucas', 'emma', 'hugo', 'lina', 'sacha',
  'mila', 'enzo', 'chloe', 'nathan', 'sarah', 'yanis', 'lou', 'adam', 'manon', 'theo', 'camille', 'rayan'];
const SUFFIX = ['', '_off', '.tv', '_ttv', 'gaming', '_77', '2k9', '_le_s', 'xx', '_officiel'];

// Réglages de l'arrivée automatique
const AUTO_START = 8;           // spectateurs présents dès le lancement
const AUTO_MAX = 40;            // nouveaux spectateurs auto jusqu'à ce nombre, ensuite les anciens réécrivent
const AUTO_DELAY = [600, 1800]; // délai entre deux arrivées (ms)

export function startSimulator(emit) {
  console.log('Simulateur prêt');
  const users = [];

  // Nouveau faux spectateur (pseudo unique)
  function newUser() {
    let name;
    do {
      const first = FIRST[Math.floor(Math.random() * FIRST.length)];
      const suf = SUFFIX[Math.floor(Math.random() * SUFFIX.length)];
      name = first + suf + (Math.random() < 0.5 ? Math.floor(Math.random() * 100) : '');
    } while (users.includes(name));
    users.push(name);
    return name;
  }
  // Spectateur déjà présent (pour les likes et cadeaux)
  const someUser = () => users[Math.floor(Math.random() * users.length)] || newUser();
  const comment = (user) => emit({ type: 'comment', user, text: 'salut' });

  // Arrivées automatiques (la liste repart de zéro à chaque nouvelle page, voir reset)
  (function next() {
    const [a, b] = AUTO_DELAY;
    setTimeout(() => {
      if (users.length < AUTO_MAX) comment(newUser());
      // Partie infinie : des spectateurs déjà venus réécrivent (les éliminés reviennent sur l'île)
      else if (Math.random() < 0.6) comment(someUser());
      next();
    }, a + Math.random() * (b - a));
  })();

  // Action déclenchée par une touche clavier côté front (msg = message complet du front)
  function command(action, msg = {}) {
    switch (action) {
      case 'comment': comment(newUser()); break;
      case 'burst': for (let i = 0; i < 10; i++) comment(newUser()); break;
      // Touche L : la page désigne un perso présent sur son île (toujours le même, pour bien voir l'effet)
      case 'like': emit({ type: 'like', user: msg.user || someUser(), count: 10 }); break;
      // Cadeaux : la page désigne un perso présent sur son île (sinon un spectateur au hasard)
      case 'gift-small': emit({ type: 'gift', user: msg.user || someUser(), size: 'small' }); break;
      case 'gift-medium': emit({ type: 'gift', user: msg.user || someUser(), size: 'medium' }); break;
      case 'gift-big': emit({ type: 'gift', user: msg.user || someUser(), size: 'big' }); break;
      case 'gift-huge': emit({ type: 'gift', user: msg.user || someUser(), size: 'huge' }); break;
      case 'disaster': emit({ type: 'force-disaster' }); break;
    }
  }

  // Nouvelle page de jeu ouverte : on repart d'une île vide avec quelques spectateurs
  function reset() {
    users.length = 0;
    for (let i = 0; i < AUTO_START; i++) comment(newUser());
  }

  return { command, reset };
}
