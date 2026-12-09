// =========================================================
// Happenings : avant une game, l'orga lance un défi au hasard (« Celui qui perd la game… ») annoncé en
// ÉNORME au milieu de l'écran de tous les joueurs, avec un petit son (site + launcher, par-dessus le jeu).
// Après la game, l'orga désigne le perdant ; certains happenings ont un effet en plus du message :
//   kind 'roulette' : le perdant mise TOUS ses points sur rouge ou noir (tirage ici, partie enregistrée
//                     dans db.casino : elle compte donc dans ses points comme une partie de casino)
//   kind 'asmr'     : un son ASMR (web/sons/asmr.mp3) tourne en boucle dans les oreilles du perdant
//                     jusqu'à ce que l'orga l'arrête (fin de la game suivante), 2 h maximum
//   kind 'message'  : rien de plus, l'orga fait respecter le défi IRL
// Données dans db :
//   happenings : [{ id, icon, title, text, kind, builtin? }]  liste modifiable dans l'admin
//   seededHappenings : clés des happenings par défaut déjà ajoutés (un supprimé ne revient pas)
//   happening  : le dernier lancé { id, happeningId, icon, title, text, kind, game, at, loserId, loserAt,
//                roulette: { color, number, bet, payout, at, auto }, closed }
//   asmr       : { profileId, happeningId, startAt, endedAt } (à part : il dure pendant la game suivante,
//                donc aussi pendant le happening suivant)
// Les annonces (announces) sont calculées ici ; le site et le launcher ne font que les afficher, tous en
// même temps : revealAt est une heure du serveur, chaque client corrige l'écart avec le champ now de /api/state.
// =========================================================
const crypto = require('crypto');

const HAPPENING = {
  revealDelay: 16000,     // site et launcher interrogent le serveur toutes les 15 s : tout le monde l'a reçu avant l'annonce
  expire: 3 * 60000,      // une annonce ratée depuis plus de 3 min n'est plus montrée (launcher ouvert plus tard…)
  rouletteDelay: 6500,    // le résultat de la roulette est annoncé aux autres après l'animation chez le perdant
  asmrMaxMs: 2 * 3600000, // l'ASMR s'arrête tout seul au bout de 2 h si l'orga oublie
  duration: { go: 11000, loser: 9000, win: 8000, lose: 8000 }, // durée d'affichage des annonces
};
const KINDS = ['message', 'roulette', 'asmr'];
const LOSER = 'Celui qui perd la game (ou le premier éliminé)';
// id = builtin : ids fixes, la liste reste la même même si elle n'est pas encore enregistrée (en ligne, Redis)
const DEFAULT_HAPPENINGS = [
  { builtin: 'airsoft', icon: '🔫', kind: 'message', text: "Prend une bille d'airsoft, tirée par le gagnant" },
  { builtin: 'roulette', icon: '🎡', kind: 'roulette', text: 'Doit miser TOUS ses points à la roulette (rouge ou noir)' },
  { builtin: 'tenders', icon: '🌶️', kind: 'message', text: 'Mange un tenders pimenté + 1 minute sans boire ni manger derrière' },
  { builtin: 'cocktail', icon: '🍹', kind: 'message', text: 'Se voit offrir un cocktail surprise par le gagnant' },
  { builtin: 'asmr', icon: '🎧', kind: 'asmr', text: 'ASMR dans les oreilles pendant la prochaine game (ASMinautor)' },
];

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
const COLOR_NAME = { red: 'ROUGE', black: 'NOIR', green: 'VERT' };

module.exports = function mountHappening(app, ctx) {
  const { db, saveDb, publicProfile, findProfile, HttpError, newId, requireAdmin, loadGames, checkAutoTrophies } = ctx;
  // Champs créés à la demande (en ligne, la base peut être rechargée depuis Redis entre deux requêtes)
  function ensure() {
    if (!db.happenings) db.happenings = [];
    if (!db.seededHappenings) db.seededHappenings = [];
    for (const h of DEFAULT_HAPPENINGS) {
      if (db.seededHappenings.includes(h.builtin)) continue;
      db.seededHappenings.push(h.builtin);
      db.happenings.push({ id: h.builtin, title: LOSER, ...h });
    }
    if (db.happening === undefined) db.happening = null;
    if (db.asmr === undefined) db.asmr = null;
  }
  ensure();
  app.use('/api', (req, res, next) => { ensure(); next(); }); // pour les routes ci-dessous

  const nameOf = (id) => db.profiles.find((p) => p.id === id)?.name || '???';
  const pointsOf = (id) => { const p = db.profiles.find((x) => x.id === id); return p ? publicProfile(p).points : 0; };
  const asmrActive = () => !!db.asmr && !db.asmr.endedAt && Date.now() < db.asmr.startAt + HAPPENING.asmrMaxMs;
  const rouletteWaiting = (h) => !!h && h.kind === 'roulette' && !!h.loserId && !h.roulette && !h.closed;

  // Annonces à afficher partout (clé unique : chaque client ne montre une annonce qu'une fois)
  function announces(h) {
    if (!h) return [];
    const list = [];
    const add = (a) => list.push({ ...a, until: a.revealAt + HAPPENING.expire, duration: HAPPENING.duration[a.theme] });
    add({ key: `${h.id}:go`, theme: 'go', revealAt: h.at + HAPPENING.revealDelay,
      kicker: 'Happening', icon: h.icon, title: h.title, text: h.text, sub: h.game ? `Sur ${h.game}` : '' });
    if (h.loserId) {
      const sub = { roulette: 'Rouge ou noir ? Tous ses points sur la table…', asmr: '🎧 Le son démarre dans son casque…' }[h.kind] || '';
      const selfSub = { roulette: 'Choisis ROUGE ou NOIR sur ton écran (launcher)', asmr: "Mets ton casque : l'ASMR arrive…" }[h.kind] || 'Assume 😈';
      add({ key: `${h.id}:loser:${h.loserId}`, theme: 'loser', revealAt: h.loserAt + HAPPENING.revealDelay,
        kicker: 'Perdant', icon: '💀', title: nameOf(h.loserId), text: h.text, sub, selfTitle: "C'est toi !", selfSub, target: h.loserId,
        focus: h.kind === 'roulette' ? h.loserId : undefined }); // roulette : le launcher du perdant passe au premier plan
    }
    if (h.roulette) {
      const r = h.roulette;
      const won = r.payout > r.bet;
      add({ key: `${h.id}:roulette`, theme: won ? 'win' : 'lose', revealAt: r.at + HAPPENING.rouletteDelay,
        kicker: 'Roulette', icon: won ? '🤑' : '💸', title: `${nameOf(h.loserId)} a tout misé sur ${COLOR_NAME[r.color]}`,
        text: r.bet ? `${r.number} ${COLOR_NAME[colorOf(r.number)]} · ${won ? '+' : '−'}${r.bet} pts` : "0 pt à miser… même pas mal",
        sub: !r.bet ? '' : won ? 'Points doublés, la chance du perdant !' : 'Tous ses points sont partis…', target: h.loserId,
        skipTarget: !r.auto }); // le perdant a déjà vu sa roulette tourner (sauf si l'orga a tiré à sa place)
    }
    return list;
  }

  // Ce que voient le site et le launcher (dans /api/state)
  function stateFor() {
    ensure();
    const h = db.happening;
    return {
      current: h ? {
        id: h.id, icon: h.icon, title: h.title, text: h.text, kind: h.kind, game: h.game || '', at: h.at, closed: !!h.closed,
        loser: h.loserId ? { id: h.loserId, name: nameOf(h.loserId), revealAt: h.loserAt + HAPPENING.revealDelay, points: pointsOf(h.loserId) } : null,
        roulette: h.roulette || null,
        rouletteWaiting: rouletteWaiting(h),
      } : null,
      asmr: asmrActive() ? { profileId: db.asmr.profileId, name: nameOf(db.asmr.profileId), startAt: db.asmr.startAt } : null,
      announces: h && !h.closed ? announces(h) : [], // fermé par l'orga : plus rien à annoncer
    };
  }

  // Le perdant mise tous ses points sur rouge ou noir : double ou rien (le 0 fait perdre, comme au casino)
  function spin(h, color, auto) {
    const profile = findProfile(h.loserId);
    const bet = Math.max(0, publicProfile(profile).points);
    const at = Date.now();
    if (!bet) {
      h.roulette = { color, number: null, bet: 0, payout: 0, at, auto };
      return h.roulette;
    }
    const number = crypto.randomInt(37);
    const payout = colorOf(number) === color ? bet * 2 : 0;
    h.roulette = { color, number, bet, payout, at, auto };
    db.casino.push({ id: newId(), profileId: profile.id, game: 'roulette', bet, payout, done: true, at: new Date(at).toISOString(),
      detail: { number, bets: [{ kind: color, amount: bet, won: payout }], happening: h.id } });
    console.log(`🎡 Happening : ${profile.name} mise ${bet} pts sur ${COLOR_NAME[color]} → ${number} ${COLOR_NAME[colorOf(number)]} (${payout ? '+' : '−'}${bet})`);
    checkAutoTrophies();
    return h.roulette;
  }

  const current = () => {
    if (!db.happening || db.happening.closed) throw new HttpError(404, 'Aucun happening en cours');
    return db.happening;
  };

  // ---------- Joueur : la roulette du perdant ----------
  app.post('/api/happening/roulette', (req, res) => {
    const profile = findProfile(req.body.profileId);
    const h = current();
    if (!rouletteWaiting(h) || h.loserId !== profile.id) throw new HttpError(409, "Ce n'est pas à toi de faire tourner la roulette");
    const color = req.body.color;
    if (!['red', 'black'].includes(color)) throw new HttpError(400, 'Choisis rouge ou noir');
    const r = spin(h, color, false);
    saveDb();
    res.json({ ...r, colorHit: r.number === null ? null : colorOf(r.number), points: publicProfile(profile).points });
  });

  // ---------- Admin ----------
  app.get('/api/admin/happenings', requireAdmin, (req, res) => {
    res.json({ list: db.happenings, ...stateFor(), now: Date.now(), revealDelay: HAPPENING.revealDelay,
      games: loadGames().map((g) => ({ id: g.id, name: g.name })) });
  });
  // Ajout manuel d'un happening dans la liste
  app.post('/api/admin/happenings', requireAdmin, (req, res) => {
    const text = String(req.body.text || '').trim().slice(0, 160);
    if (!text) throw new HttpError(400, 'Écris le happening');
    const kind = KINDS.includes(req.body.kind) ? req.body.kind : 'message';
    const item = { id: newId(), icon: String(req.body.icon || '').trim().slice(0, 8) || '⚡',
      title: String(req.body.title ?? LOSER).trim().slice(0, 100), text, kind };
    db.happenings.push(item);
    saveDb();
    res.status(201).json(item);
  });
  app.delete('/api/admin/happenings/:id', requireAdmin, (req, res) => {
    db.happenings = db.happenings.filter((h) => h.id !== req.params.id);
    saveDb();
    res.json({ ok: true });
  });

  // Lancer un happening : celui demandé (happeningId), ou un au hasard (jamais deux fois le même d'affilée)
  app.post('/api/admin/happening', requireAdmin, (req, res) => {
    if (rouletteWaiting(db.happening)) {
      throw new HttpError(409, `${nameOf(db.happening.loserId)} n'a pas encore fait tourner sa roulette : attends-le ou tire à sa place`);
    }
    let pick;
    if (req.body.happeningId) {
      pick = db.happenings.find((h) => h.id === req.body.happeningId);
      if (!pick) throw new HttpError(404, 'Happening introuvable');
    } else {
      if (!db.happenings.length) throw new HttpError(400, 'La liste des happenings est vide');
      const pool = db.happenings.length > 1 ? db.happenings.filter((h) => h.id !== db.happening?.happeningId) : db.happenings;
      pick = pool[crypto.randomInt(pool.length)];
    }
    const game = req.body.gameId ? loadGames().find((g) => g.id === req.body.gameId) : null;
    db.happening = { id: newId(), happeningId: pick.id, icon: pick.icon, title: pick.title, text: pick.text, kind: pick.kind,
      game: game ? game.name : '', at: Date.now(), loserId: null, loserAt: 0, roulette: null, closed: false };
    saveDb();
    console.log(`⚡ Happening : ${pick.text}${game ? ` (${game.name})` : ''}`);
    res.status(201).json(stateFor());
  });

  // Désigner le perdant (on peut corriger tant que la roulette n'a pas tourné)
  app.post('/api/admin/happening/loser', requireAdmin, (req, res) => {
    const h = current();
    const profile = findProfile(req.body.profileId);
    if (h.roulette) throw new HttpError(409, 'La roulette a déjà tourné');
    h.loserId = profile.id;
    h.loserAt = Date.now();
    if (h.kind === 'asmr') db.asmr = { profileId: profile.id, happeningId: h.id, startAt: h.loserAt + HAPPENING.revealDelay, endedAt: 0 };
    saveDb();
    console.log(`💀 Perdant du happening : ${profile.name}`);
    res.json(stateFor());
  });

  // Roulette tirée par l'orga à la place du perdant (couleur au hasard)
  app.post('/api/admin/happening/roulette', requireAdmin, (req, res) => {
    const h = current();
    if (!rouletteWaiting(h)) throw new HttpError(409, 'Pas de roulette en attente');
    spin(h, crypto.randomInt(2) ? 'red' : 'black', true);
    saveDb();
    res.json(stateFor());
  });

  // Fermer le happening (l'annonce disparaît des écrans qui ne l'ont pas encore vue)
  app.post('/api/admin/happening/close', requireAdmin, (req, res) => {
    if (db.happening) db.happening.closed = true;
    saveDb();
    res.json(stateFor());
  });

  // Couper l'ASMR (fin de la game suivante)
  app.post('/api/admin/asmr/stop', requireAdmin, (req, res) => {
    if (db.asmr && !db.asmr.endedAt) db.asmr.endedAt = Date.now();
    saveDb();
    res.json(stateFor());
  });

  return { stateFor };
};

module.exports.HAPPENING = HAPPENING;
