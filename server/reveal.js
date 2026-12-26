// =========================================================
// Avant-première et grand dévoilement du jour J.
// On envoie le launcher à l'avance : tant que le site est « caché », les joueurs ne voient QUE leurs jeux à
// télécharger (rien n'indique qu'il y a autre chose). Le jour J, l'orga clique sur « Dévoiler » dans l'admin :
// une cinématique part au même instant sur tous les écrans, puis le reste du site se déverrouille en direct.
// - C'est le serveur qui cache : /api/state et les autres routes ne renvoient rien des fonctions cachées
//   (pas seulement masqué à l'écran), et les actions (achats, casino, XP…) sont refusées.
// - L'orga garde l'accès complet avec le mot de passe admin ou une clé (en-tête x-lan-key).
// - La cinématique passe par les annonces des happenings (theme 'reveal') : un launcher déjà installé
//   l'affiche sur tous ses écrans. Rendu : web/reveal-fx.js ; déverrouillage du site : web/reveal.js.
// Données dans db :
//   reveal : { hidden, id, at, key }  hidden = caché ; at = heure du dévoilement (0 = pas lancé) ;
//            dès que at est passée, tout est visible (pas de minuteur : marche aussi sur Vercel)
// =========================================================
const crypto = require('crypto');

const REVEAL = {
  delay: 25000,   // clic de l'orga → début : interrogation toutes les 15 s + 2 s de cache en ligne (storage.js) + « lead » + marge
  lead: 5000,     // le launcher ouvre ses fenêtres (encore invisibles) 5 s avant, le temps de tout charger
  cancel: 8000,   // plus d'annulation dans les 8 dernières secondes : des écrans pourraient partir quand même
  length: 51500,  // durée de la cinématique : même valeur que LENGTH dans web/reveal-fx.js
};

// Routes encore ouvertes quand le site est caché (/admin/* a son mot de passe) ; ready = jeux installés (ready.js),
// screen = écran de la salle (screen.js), qui ne renvoie alors que le nom et les dates
const OPEN = [/^\/info$/, /^\/ready$/, /^\/screen$/, /^\/state$/, /^\/games$/, /^\/profiles(\/|$)/, /^\/admin\//];
// Routes lues par le launcher (set-profile) : une réponse vide plutôt qu'une erreur
const HAPPY_OFF = { active: false, until: 0, startedAt: 0, discount: 0 };
const EMPTY = {
  '/trophies': { trophies: [], awards: [] },
  '/forfeits': { forfeits: [], inflictions: [], happyHour: HAPPY_OFF },
  '/happy-hour': HAPPY_OFF,
};

// Profil sans rien qui trahisse les points, l'XP ou les trophées (les champs restent là pour les anciens launchers)
const strip = (p) => ({ id: p.id, name: p.name, avatar: p.avatar, createdAt: p.createdAt, points: 0, total: 0, trophyIds: [], level: 1, levelPoints: 0 });

module.exports = function mountReveal(app, ctx) {
  const { db, saveDb, HttpError, newId, requireAdmin, isAdmin } = ctx;
  // Lu à chaque fois : en ligne, la base peut être rechargée depuis Redis entre deux requêtes
  const R = () => db.reveal || (db.reveal = { hidden: false, id: '', at: 0, key: '' });
  const isHidden = () => R().hidden && !(R().at && Date.now() >= R().at);
  const hasKey = (req) => !!R().key && req.get('x-lan-key') === R().key;

  // À monter avant toutes les routes /api
  app.use('/api', (req, res, next) => {
    req.teaser = isHidden() && !isAdmin(req) && !hasKey(req);
    if (!req.teaser) return next();
    if (/^\/profiles(\/|$)/.test(req.path)) {
      const send = res.json.bind(res);
      res.json = (body) => send(Array.isArray(body) ? body.map(strip) : body && body.id ? strip(body) : body);
    }
    if (OPEN.some((r) => r.test(req.path))) return next();
    if (req.method === 'GET' && EMPTY[req.path]) return res.json(EMPTY[req.path]);
    next(new HttpError(403, 'Pas encore disponible : rendez-vous à la LAN !'));
  });

  // Annonce de la cinématique, dans le même canal que les happenings
  function announces() {
    const { id, at } = R();
    if (!at) return [];
    return [{ key: `reveal:${id}`, theme: 'reveal', at, revealAt: at - REVEAL.lead, until: at, duration: REVEAL.lead + REVEAL.length, focus: '*',
      players: db.profiles.slice(0, 24).map((p) => ({ name: p.name, avatar: p.avatar })) }];
  }
  // Pour le site : hidden dépend de qui demande ; orga = caché pour les joueurs, mais cet appareil voit tout grâce à la clé
  const view = (req) => ({ hidden: !!req.teaser, orga: !req.teaser && isHidden(), id: R().id, at: R().at });

  // /api/state quand le site est caché : les jeux, les pseudos, et c'est tout
  const teaserState = (req, games) => ({
    games, profiles: db.profiles.map(strip), trophies: [], awards: [], rewards: [], purchases: [], forfeits: [], inflictions: [],
    happyHour: HAPPY_OFF, adjustments: [], boss: null, bonus: null,
    happening: { current: null, asmr: null, announces: announces() }, reveal: view(req), now: Date.now(),
  });

  // ---------- Admin ----------
  const adminView = () => ({ hidden: isHidden(), at: R().at, key: R().key, now: Date.now(), delay: REVEAL.delay, cancel: REVEAL.cancel, length: REVEAL.length });
  app.get('/api/admin/reveal', requireAdmin, (req, res) => res.json(adminView()));
  // Tout cacher sauf les jeux (nouvel id : la cinématique pourra être rejouée)
  app.post('/api/admin/reveal/hide', requireAdmin, (req, res) => {
    db.reveal = { hidden: true, id: newId(), at: 0, key: R().key || crypto.randomBytes(16).toString('hex') };
    saveDb();
    console.log('🔒 Site caché : les joueurs ne voient que les jeux');
    res.json(adminView());
  });
  // Le grand moment : cinématique sur tous les écrans, puis tout devient visible
  app.post('/api/admin/reveal/start', requireAdmin, (req, res) => {
    if (!isHidden()) throw new HttpError(409, 'Le site est déjà visible');
    if (R().at) throw new HttpError(409, 'Le dévoilement est déjà lancé');
    R().at = Date.now() + REVEAL.delay;
    saveDb();
    console.log(`🎬 Dévoilement dans ${REVEAL.delay / 1000} s sur tous les écrans`);
    res.json(adminView());
  });
  // Annuler avant le départ (les écrans revérifient l'heure juste avant de commencer)
  app.post('/api/admin/reveal/cancel', requireAdmin, (req, res) => {
    if (!R().at || !isHidden()) throw new HttpError(409, 'Aucun dévoilement à annuler');
    if (R().at - Date.now() < REVEAL.cancel) throw new HttpError(409, 'Trop tard, les écrans sont déjà en train de démarrer');
    R().at = 0;
    saveDb();
    res.json(adminView());
  });
  // Rendre visible sans cinématique
  app.post('/api/admin/reveal/open', requireAdmin, (req, res) => {
    R().hidden = false;
    R().at = 0;
    saveDb();
    console.log('🔓 Site visible (sans animation)');
    res.json(adminView());
  });

  return { announces, view, teaserState, isHidden, at: () => R().at };
};
