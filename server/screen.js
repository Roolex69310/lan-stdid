// =========================================================
// Écran de la salle (web/ecran.html) : une page à laisser sur la télé ou le projecteur, avec le classement, le
// programme et les derniers gages. Tout arrive en une requête, GET /api/screen, déjà trié et nettoyé.
// - Site encore caché (reveal.js) : la page ne reçoit rien d'autre que le nom et les dates, puis joue la
//   cinématique du dévoilement en même temps que tous les écrans.
// - Les gages dont la victime ne doit rien savoir (GAGE_NEWS.secret de server.js) n'y sont jamais : elle est dans la salle.
// =========================================================
const FEED = 8; // nombre de gages affichés

module.exports = function mountScreen(app, ctx) {
  const { db, publicProfile, loadGames, happyState, bossId, isNight, happeningApi, programApi, revealApi, announces, gageNews, dodoTonight, info } = ctx;

  app.get('/api/screen', (req, res) => {
    const base = { ...info, now: Date.now(), reveal: revealApi.view(req) };
    if (req.teaser) return res.json(base);
    const profiles = db.profiles.map(publicProfile).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)); // même ordre que le site
    const who = (id) => { const p = profiles.find((x) => x.id === id); return p ? { id, name: p.name, avatar: p.avatar } : { id, name: '???', avatar: null }; };
    const gameName = (id) => (loadGames().find((g) => g.id === id) || { name: id }).name;
    const boss = bossId(profiles);
    const secret = new Set(db.inflictions.filter((i) => gageNews.secret.includes(i.action)).map((i) => `gage:${i.id}`));
    const all = announces();
    const happening = happeningApi.stateFor().current;
    const sleeper = dodoTonight();
    const known = !all.some((a) => a.theme === 'go' && a.revealAt > Date.now()); // pas avant la grande annonce
    res.json({
      ...base,
      preview: revealApi.isHidden(), // vu par l'orga avec sa clé alors que les joueurs ne voient encore que les jeux
      players: profiles.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, total: p.total, level: p.level, trophies: p.trophyIds.length, boss: p.id === boss,
        playing: p.playing ? { name: gameName(p.playing.game), since: p.playing.since } : null })),
      // Comme le pop-up des joueurs : seulement une fois le gage arrivé chez la victime
      gages: db.inflictions.filter((i) => !secret.has(`gage:${i.id}`) && Date.parse(i.at) + gageNews.delay <= Date.now()).slice(-FEED).reverse()
        .map((i) => ({ id: i.id, at: Date.parse(i.at), icon: i.icon, name: i.name, from: who(i.fromId), to: who(i.toId), by: i.reversedBy ? who(i.reversedBy) : null, blocked: !!i.blocked })),
      sleeper: sleeper ? who(sleeper) : null, // « C'est X qui dort avec Emilien ce soir »
      program: programApi.days(),
      happy: happyState(), night: isNight(),
      happening: happening && !happening.closed && known ? { icon: happening.icon, title: happening.title, text: happening.text } : null,
      announces: all.filter((a) => a.theme !== 'gage' && a.theme !== 'reveal'), // les gages sont dans la liste, le dévoilement dans reveal
    });
  });
};
