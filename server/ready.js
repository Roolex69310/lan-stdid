// =========================================================
// « Qui est prêt ? » : quels jeux chaque joueur a déjà installés, pour savoir qui relancer avant la LAN.
// Le site ouvert dans le launcher (web/ready.js) envoie l'état de ses jeux quand il change ; l'admin l'affiche
// (public/ready-admin.js). Marche aussi quand le site est caché (route ouverte dans reveal.js) et avec les
// launchers déjà installés. Un joueur qui n'utilise que le navigateur reste « launcher pas encore ouvert ».
// Données dans db :
//   ready : { <profileId>: { at, games: { <id du jeu>: ok | busy | error | no } } }
// =========================================================
const STATUS = ['ok', 'busy', 'error', 'no'];

module.exports = function mountReady(app, { db, saveDb, requireAdmin, findProfile, loadGames }) {
  // Jeu à compter ou non : dans le navigateur = rien à installer ; sans lien de téléchargement = pas la faute du joueur
  const kindOf = (g) => (g.browser ? 'web' : g.type === 'lan' && !g.available ? 'soon' : 'count');

  app.post('/api/ready', (req, res) => {
    const profile = findProfile(req.body.profileId);
    const sent = req.body.games && typeof req.body.games === 'object' ? req.body.games : {};
    const games = {};
    for (const g of loadGames()) if (Object.hasOwn(sent, g.id) && STATUS.includes(sent[g.id])) games[g.id] = sent[g.id];
    db.ready = { ...db.ready, [profile.id]: { at: Date.now(), games } };
    saveDb();
    res.json({ ok: true });
  });

  app.get('/api/admin/ready', requireAdmin, (req, res) => {
    const games = loadGames().map((g) => ({ id: g.id, name: g.name, kind: kindOf(g) }));
    const count = games.filter((g) => g.kind === 'count');
    const players = db.profiles.map((p) => {
      const r = (db.ready || {})[p.id];
      return { id: p.id, name: p.name, avatar: p.avatar, at: r ? r.at : 0, games: r ? r.games : {},
        missing: count.filter((g) => !r || r.games[g.id] !== 'ok').map((g) => g.id) };
    });
    res.json({ games, total: count.length, players });
  });
};
