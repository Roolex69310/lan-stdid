// =========================================================
// Bonus de la LAN : dons de points, équipes de 2, le Boss, l'heure de nuit, le Killer, le Wrapped.
// Monté par server.js (comme casino.js). Données dans db :
//   gifts   : [{ id, fromId, toId, amount, message, at }]          → points (publicProfile : champ gifts)
//   teams   : [{ id, name, members: [id, id] }]                    → score d'équipe = somme des totaux gagnés
//   killer  : { active, finished, startedAt, players: { id: { targetId, mission, alive, killedBy, kills } },
//               claims: [{ id, killerId, victimId, mission, status, at }], winnerId, missions: [] }
//   wrappedOpen : true quand l'orga dévoile le récap de fin de LAN
// =========================================================
const crypto = require('crypto');

// ---------- Heure de nuit : de 2 h à 6 h (heure de la LAN, Europe/Paris par défaut : Vercel tourne en UTC) ----------
// XP ×2, et un tour de roue gratuit en plus au casino (casino.js)
const NIGHT = { from: 2, to: 6, xpMult: 2 };
let timeZone = 'Europe/Paris';
// Heure (0-23) dans un fuseau donné. formatToParts : en français, format() donne « 03 h », pas « 03 ».
function hourIn(tz, date = new Date()) {
  const part = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).formatToParts(date).find((x) => x.type === 'hour');
  return Number(part ? part.value : new Date(date).getHours());
}
function isNight(date = new Date()) {
  const h = hourIn(timeZone, date);
  return h >= NIGHT.from && h < NIGHT.to;
}

// ---------- Points de départ : chaque joueur commence avec, mais ils ne se donnent pas ----------
const START_POINTS = 100;

// ---------- Le Boss : le 1er du classement, les gages contre lui coûtent moins cher ----------
const BOSS = { discount: 0.3 };

// ---------- Killer ----------
const KILLER = { killPoints: 30, winPoints: 100 };
const DEFAULT_MISSIONS = [
  'Fais-lui dire « baguette ».',
  'Fais-lui dire « six seven ».',
  'Fais-lui boire une gorgée de ta boisson.',
  'Fais-lui tenir ta souris ou ta manette pendant 5 secondes.',
  'Fais-lui faire un high five.',
  'Fais-lui dire « gg » à voix haute.',
  'Fais-lui dire « je suis nul ».',
  'Fais-lui lire à voix haute une phrase écrite sur ton téléphone.',
  'Fais-lui chanter au moins une phrase d\'une chanson.',
  'Fais-lui prendre une photo de toi.',
  'Fais-lui ramasser un objet que tu as fait tomber.',
  'Fais-lui goûter quelque chose que tu lui proposes.',
  'Fais-lui te donner l\'heure.',
  'Fais-lui imiter un animal.',
  'Fais-lui répéter mot pour mot une phrase que tu viens de dire.',
  'Fais-lui porter un de tes objets (casquette, sweat, lunettes…).',
  'Fais un selfie avec lui.',
  'Fais-lui dire « j\'ai faim ».',
  'Fais-lui changer de place ou de chaise.',
  'Fais-le rire pendant qu\'il est en pleine partie.',
  'Fais-lui citer le nom d\'un jeu qui n\'est pas dans la liste de la LAN.',
  'Fais-lui dire le mot « église ».',
];

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

module.exports = function mountBonus(app, ctx) {
  const { db, saveDb, publicProfile, findProfile, HttpError, newId, requireAdmin, loadGames } = ctx;
  // Champs de la base créés à la demande : en ligne (Vercel), la base peut être rechargée depuis Redis
  // entre deux requêtes, donc on ne compte pas sur une initialisation unique au démarrage.
  function ensure() {
    if (!db.gifts) db.gifts = [];
    if (!db.teams) db.teams = [];
    if (!db.killer) db.killer = { active: false, finished: false, players: {}, claims: [], missions: [...DEFAULT_MISSIONS] };
    if (!db.killer.missions?.length) db.killer.missions = [...DEFAULT_MISSIONS];
    if (db.wrappedOpen === undefined) db.wrappedOpen = false;
    if (!db.confessions) db.confessions = [];
  }
  ensure();
  app.use('/api', (req, res, next) => { ensure(); next(); }); // pour les routes ci-dessous

  const nameOf = (id) => db.profiles.find((p) => p.id === id)?.name || '???';
  const ranking = () => db.profiles.map(publicProfile).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)); // total gagné, dépenses non comptées

  // ---------- Dons de points ----------
  app.post('/api/gifts', (req, res) => {
    const from = findProfile(req.body.fromId);
    const to = findProfile(req.body.toId);
    if (from.id === to.id) throw new HttpError(400, 'Tu ne peux pas te faire un don à toi-même');
    const amount = Math.round(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount < 1) throw new HttpError(400, 'Montant invalide');
    const { points } = publicProfile(from);
    if (points < amount) throw new HttpError(409, `Pas assez de points : tu as ${Math.max(0, points)} pts`);
    if (points - amount < START_POINTS) throw new HttpError(409, `Tes ${START_POINTS} pts de départ ne se donnent pas : tu peux donner ${Math.max(0, points - START_POINTS)} pts au maximum`);
    const gift = { id: newId(), fromId: from.id, toId: to.id, amount, message: String(req.body.message || '').trim().slice(0, 100), at: new Date().toISOString() };
    db.gifts.push(gift);
    saveDb();
    ctx.checkAutoTrophies();
    console.log(`🎁 ${from.name} donne ${amount} pts à ${to.name}`);
    res.status(201).json({ gift, points: points - amount });
  });
  app.delete('/api/admin/gifts/:id', requireAdmin, (req, res) => {
    db.gifts = db.gifts.filter((g) => g.id !== req.params.id);
    saveDb();
    res.json({ ok: true });
  });

  // ---------- Succès secrets signalés par le site (ex. l'arcade secrète trouvée) ----------
  app.post('/api/secret', (req, res) => {
    const profile = findProfile(req.body.profileId);
    const key = String(req.body.key || '');
    if (!CLIENT_SECRETS.includes(key)) throw new HttpError(400, 'Secret inconnu');
    if (!db.secrets) db.secrets = {};
    const list = db.secrets[profile.id] || (db.secrets[profile.id] = []);
    if (!list.includes(key)) { list.push(key); saveDb(); ctx.checkAutoTrophies(); }
    res.json({ ok: true });
  });

  // ---------- Équipes ----------
  function teamsView() {
    const ranked = ranking();
    return db.teams.map((t) => {
      const members = t.members.map((id) => ranked.find((p) => p.id === id)).filter(Boolean);
      return { id: t.id, name: t.name, members: members.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, points: p.total })),
        points: members.reduce((s, p) => s + p.total, 0) };
    }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  }
  app.post('/api/admin/teams', requireAdmin, (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 30);
    if (!name) throw new HttpError(400, "Nom d'équipe manquant");
    const members = [...new Set((req.body.members || []).map(String))];
    if (members.length !== 2) throw new HttpError(400, 'Une équipe = 2 joueurs différents');
    members.forEach(findProfile);
    const taken = members.find((id) => db.teams.some((t) => t.members.includes(id)));
    if (taken) throw new HttpError(409, `${nameOf(taken)} est déjà dans une équipe`);
    const team = { id: newId(), name, members };
    db.teams.push(team);
    saveDb();
    res.status(201).json(team);
  });
  app.delete('/api/admin/teams/:id', requireAdmin, (req, res) => {
    db.teams = db.teams.filter((t) => t.id !== req.params.id);
    saveDb();
    res.json({ ok: true });
  });
  // Trophée « Équipe championne » donné aux 2 membres de l'équipe choisie
  app.post('/api/admin/teams/:id/trophy', requireAdmin, (req, res) => {
    const team = db.teams.find((t) => t.id === req.params.id);
    if (!team) throw new HttpError(404, 'Équipe introuvable');
    let trophy = db.trophies.find((t) => t.special === 'team-champion');
    if (!trophy) {
      trophy = { id: newId(), icon: '🤝', name: 'Équipe championne', description: "Finir 1re équipe de la LAN.", points: 50, category: 'irl', game: '', special: 'team-champion' };
      db.trophies.push(trophy);
    }
    for (const id of team.members) {
      if (!db.awards.some((a) => a.trophyId === trophy.id && a.profileId === id)) {
        db.awards.push({ id: newId(), trophyId: trophy.id, profileId: id, note: `équipe ${team.name}`, at: new Date().toISOString() });
      }
    }
    saveDb();
    res.json({ ok: true });
  });

  // ---------- Le Boss ----------
  function boss() {
    const r = ranking();
    if (r.length < 2 || r[0].total <= START_POINTS) return null;
    return { id: r[0].id, name: r[0].name, discount: BOSS.discount };
  }

  // ---------- Killer ----------
  const K = () => db.killer;
  function killerView(profileId) {
    const k = K();
    const alive = Object.entries(k.players).filter(([, p]) => p.alive).map(([id]) => id);
    const feed = k.claims.filter((c) => c.status === 'yes').map((c) => ({ killer: nameOf(c.killerId), victim: nameOf(c.victimId), killerId: c.killerId, victimId: c.victimId, mission: c.mission, at: c.at }));
    const view = {
      active: k.active, finished: k.finished, startedAt: k.startedAt || null,
      players: Object.keys(k.players).length, alive: alive.length, aliveIds: alive,
      winner: k.winnerId ? { id: k.winnerId, name: nameOf(k.winnerId) } : null,
      feed: feed.reverse(), points: KILLER,
    };
    const me = profileId && k.players[profileId];
    if (me) {
      view.me = { alive: me.alive, kills: me.kills || 0, killedBy: me.killedBy ? nameOf(me.killedBy) : null };
      if (me.alive && k.active) {
        view.me.target = { id: me.targetId, name: nameOf(me.targetId) };
        view.me.mission = me.mission;
        view.me.pending = k.claims.find((c) => c.killerId === profileId && c.status === 'pending') ? true : false;
        view.me.rejected = k.claims.filter((c) => c.killerId === profileId && c.status === 'no').map((c) => c.id);
      }
      // Quelqu'un dit m'avoir eu : je dois confirmer
      const claim = k.claims.find((c) => c.victimId === profileId && c.status === 'pending');
      if (claim) view.me.claim = { id: claim.id, killer: nameOf(claim.killerId), mission: claim.mission };
    }
    return view;
  }
  function confirmKill(claim) {
    const k = K();
    claim.status = 'yes';
    claim.doneAt = new Date().toISOString();
    const killer = k.players[claim.killerId], victim = k.players[claim.victimId];
    victim.alive = false;
    victim.killedBy = claim.killerId;
    killer.kills = (killer.kills || 0) + 1;
    // Le tueur hérite de la cible et de la mission de sa victime
    killer.targetId = victim.targetId;
    killer.mission = victim.mission;
    db.adjustments.push({ id: newId(), profileId: claim.killerId, delta: KILLER.killPoints, reason: `Killer : tu as eu ${nameOf(claim.victimId)}`, source: 'killer', at: new Date().toISOString() });
    // Les autres demandes en attente contre cette victime n'ont plus de sens
    for (const c of k.claims) if ((c.status === 'pending' || c.status === 'no') && c.victimId === claim.victimId && c !== claim) c.status = 'void';
    const alive = Object.values(k.players).filter((p) => p.alive);
    if (alive.length <= 1 || killer.targetId === claim.killerId) {
      k.active = false; k.finished = true; k.winnerId = claim.killerId;
      db.adjustments.push({ id: newId(), profileId: claim.killerId, delta: KILLER.winPoints, reason: 'Killer : dernier survivant, tu gagnes la partie !', source: 'killer', at: new Date().toISOString() });
      console.log(`🔪 ${nameOf(claim.killerId)} gagne le Killer`);
    }
    console.log(`🔪 ${nameOf(claim.killerId)} élimine ${nameOf(claim.victimId)}`);
  }

  app.post('/api/killer/claim', (req, res) => {
    const k = K();
    const profile = findProfile(req.body.profileId);
    const me = k.players[profile.id];
    if (!k.active || !me || !me.alive) throw new HttpError(409, "Tu n'es pas (ou plus) dans la partie de Killer");
    if (k.claims.some((c) => c.killerId === profile.id && c.status === 'pending')) throw new HttpError(409, 'Ta cible doit encore confirmer');
    const claim = { id: newId(), killerId: profile.id, victimId: me.targetId, mission: me.mission, status: 'pending', at: new Date().toISOString() };
    k.claims.push(claim);
    saveDb();
    res.status(201).json(killerView(profile.id));
  });
  app.post('/api/killer/answer', (req, res) => {
    const k = K();
    const profile = findProfile(req.body.profileId);
    const claim = k.claims.find((c) => c.id === req.body.claimId && c.victimId === profile.id && c.status === 'pending');
    if (!claim) throw new HttpError(404, 'Aucune demande en attente');
    if (req.body.yes) confirmKill(claim); else claim.status = 'no';
    saveDb();
    ctx.checkAutoTrophies();
    res.json(killerView(profile.id));
  });

  app.post('/api/admin/killer/start', requireAdmin, (req, res) => {
    const ids = (req.body.players && req.body.players.length ? req.body.players : db.profiles.map((p) => p.id)).map(String);
    ids.forEach(findProfile);
    if (ids.length < 3) throw new HttpError(400, 'Il faut au moins 3 joueurs pour un Killer');
    const k = K();
    const order = shuffle(ids);
    const missions = shuffle(k.missions);
    k.players = {};
    order.forEach((id, i) => {
      k.players[id] = { targetId: order[(i + 1) % order.length], mission: missions[i % missions.length], alive: true, kills: 0 };
    });
    k.claims = []; k.active = true; k.finished = false; k.winnerId = null; k.startedAt = new Date().toISOString();
    saveDb();
    console.log(`🔪 Killer lancé avec ${ids.length} joueurs`);
    res.json(adminKiller());
  });
  app.post('/api/admin/killer/stop', requireAdmin, (req, res) => {
    const k = K();
    k.active = false;
    saveDb();
    res.json(adminKiller());
  });
  app.post('/api/admin/killer/missions', requireAdmin, (req, res) => {
    const list = String(req.body.missions || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 100);
    if (list.length < 3) throw new HttpError(400, 'Mets au moins 3 missions (une par ligne)');
    K().missions = list;
    saveDb();
    res.json(adminKiller());
  });
  // L'orga tranche une contestation : valide ou refuse une demande
  app.post('/api/admin/killer/claims/:id', requireAdmin, (req, res) => {
    const claim = K().claims.find((c) => c.id === req.params.id && (c.status === 'pending' || c.status === 'no'));
    if (!claim) throw new HttpError(404, 'Demande introuvable');
    if (!K().players[claim.victimId]?.alive) throw new HttpError(409, 'Cette cible est déjà éliminée');
    if (req.body.yes) confirmKill(claim); else Object.assign(claim, { status: 'no', judged: true }); // refusée par l'orga : tranchée
    saveDb();
    ctx.checkAutoTrophies();
    res.json(adminKiller());
  });
  function adminKiller() {
    const k = K();
    return {
      ...killerView(null), missions: k.missions,
      table: Object.entries(k.players).map(([id, p]) => ({ id, name: nameOf(id), alive: p.alive, kills: p.kills || 0, target: nameOf(p.targetId), mission: p.mission, killedBy: p.killedBy ? nameOf(p.killedBy) : null })),
      // demandes encore utiles : en attente, ou contestées alors que la cible est toujours en vie et toujours visée
      claims: k.claims.filter((c) => c.status === 'pending' || (c.status === 'no' && !c.judged && k.players[c.victimId]?.alive && k.players[c.killerId]?.alive && k.players[c.killerId].targetId === c.victimId)).map((c) => ({ id: c.id, status: c.status, killer: nameOf(c.killerId), victim: nameOf(c.victimId), mission: c.mission, at: c.at })),
    };
  }

  // ---------- Messages anonymes ----------
  // Personne ne peut savoir qui a écrit un message, pas même l'orga : le site n'envoie pas l'identifiant du joueur,
  // le serveur ne garde ni auteur, ni adresse, ni journal (aucun console.log), l'heure est arrondie à la minute.
  // L'auteur garde seul une clé secrète (dans son navigateur) : on ne stocke que son empreinte SHA-256, qui lui permet
  // de supprimer son message, sans rien révéler de son identité.
  const CONFESS = { maxLength: 280, max: 300 };
  const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
  const minute = () => { const d = new Date(); d.setSeconds(0, 0); return d.toISOString(); };
  const confessionsView = () => db.confessions.slice().reverse().map((c) => ({ id: c.id, text: c.text, at: c.at }));

  // Poster : AUCUN identifiant de joueur n'est envoyé ni enregistré
  app.post('/api/confessions', (req, res) => {
    const text = String(req.body.text || '').trim().replace(/\s+\n/g, '\n').slice(0, CONFESS.maxLength);
    if (text.length < 3) throw new HttpError(400, 'Ton message est trop court');
    const token = req.body.key;
    if (typeof token !== 'string' || !/^[0-9a-f]{32,128}$/.test(token)) throw new HttpError(400, 'Clé secrète invalide');
    const c = { id: newId(), text, at: minute(), keyHash: sha256(token) };
    db.confessions.push(c);
    if (db.confessions.length > CONFESS.max) db.confessions.shift();
    saveDb();
    res.status(201).json({ id: c.id });
  });
  // Supprimer son propre message (avec sa clé secrète)
  app.post('/api/confessions/:id/delete', (req, res) => {
    const c = db.confessions.find((x) => x.id === req.params.id);
    if (!c) throw new HttpError(404, 'Message introuvable');
    const token = req.body.key;
    if (typeof token !== 'string' || sha256(token) !== c.keyHash) throw new HttpError(403, "Ce message n'est pas le tien");
    db.confessions = db.confessions.filter((x) => x !== c);
    saveDb();
    res.json({ ok: true });
  });
  // Modération : l'orga peut supprimer un message… mais ne voit toujours pas qui l'a écrit
  app.delete('/api/admin/confessions/:id', requireAdmin, (req, res) => {
    db.confessions = db.confessions.filter((x) => x.id !== req.params.id);
    saveDb();
    res.json({ ok: true });
  });

  // ---------- Vue d'ensemble pour le site (aussi incluse dans /api/state : une seule requête) ----------
  function stateFor(profileId) {
    ensure();
    return {
      night: isNight(), nightInfo: NIGHT,
      teams: teamsView(),
      gifts: db.gifts.slice(-30).reverse().map((g) => ({ ...g, from: nameOf(g.fromId), to: nameOf(g.toId) })),
      boss: boss(),
      killer: killerView(profileId),
      wrappedOpen: db.wrappedOpen,
      confessions: confessionsView(),
    };
  }
  app.get('/api/bonus', (req, res) => res.json(stateFor(req.query.profileId ? String(req.query.profileId) : null)));
  app.get('/api/admin/bonus', requireAdmin, (req, res) => {
    res.json({ teams: teamsView(), killer: adminKiller(), wrappedOpen: db.wrappedOpen, confessions: confessionsView(),
      gifts: db.gifts.slice().reverse().map((g) => ({ ...g, from: nameOf(g.fromId), to: nameOf(g.toId) })) });
  });
  app.post('/api/admin/wrapped', requireAdmin, (req, res) => {
    db.wrappedOpen = req.body.open !== false;
    saveDb();
    console.log(db.wrappedOpen ? '🎁 Wrapped dévoilé' : '🎁 Wrapped caché');
    res.json({ open: db.wrappedOpen });
  });

  // ---------- Wrapped : le récap de fin de LAN ----------
  function wrappedFor(profileId) {
    const p = findProfile(profileId);
    const pub = publicProfile(p);
    const ranked = ranking();
    const games = loadGames();
    const gameName = (id) => games.find((g) => g.id === id)?.name || id;
    const play = db.playtime[p.id] || { minutes: 0, games: {} };
    const topGame = Object.entries(play.games || {}).sort((a, b) => b[1] - a[1])[0];
    const given = db.inflictions.filter((i) => i.fromId === p.id && !i.reversedBy && !i.casino);
    const received = db.inflictions.filter((i) => i.toId === p.id && !i.blocked);
    const mostCommon = (ids) => {
      const c = {};
      for (const id of ids) c[id] = (c[id] || 0) + 1;
      const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
      return best ? { name: nameOf(best[0]), count: best[1] } : null;
    };
    const casino = (db.casino || []).filter((c) => c.profileId === p.id && c.done);
    const bestWin = casino.reduce((m, c) => Math.max(m, c.payout - c.bet), 0);
    const team = teamsView().find((t) => t.members.some((m) => m.id === p.id));
    const kp = db.killer.players[p.id];
    return {
      name: p.name, avatar: p.avatar, rank: ranked.findIndex((x) => x.id === p.id) + 1, of: ranked.length, points: pub.total,
      level: pub.level, xp: pub.xp, minutes: play.minutes || 0, night: play.nightMinutes || 0,
      topGame: topGame ? { name: gameName(topGame[0]), minutes: topGame[1] } : null,
      gagesGiven: given.length, favoriteVictim: mostCommon(given.map((i) => i.toId)),
      gagesReceived: received.length, nemesis: mostCommon(received.map((i) => i.reversedBy || i.fromId)),
      casino: { games: casino.length, net: casino.reduce((s, c) => s + c.payout - c.bet, 0), bestWin },
      trophies: db.awards.filter((a) => a.profileId === p.id).map((a) => db.trophies.find((t) => t.id === a.trophyId)?.icon).filter(Boolean),
      giftsGiven: db.gifts.filter((g) => g.fromId === p.id).reduce((s, g) => s + g.amount, 0),
      giftsReceived: db.gifts.filter((g) => g.toId === p.id).reduce((s, g) => s + g.amount, 0),
      team: team ? { name: team.name, rank: teamsView().indexOf(team) + 1 } : null,
      killer: kp ? { kills: kp.kills || 0, alive: kp.alive, winner: db.killer.winnerId === p.id } : null,
    };
  }
  function awards() {
    const all = db.profiles.map((p) => wrappedFor(p.id));
    const top = (key, label, icon, unit, filter = (v) => v > 0, low = false) => {
      const list = all.filter((w) => filter(key(w))).sort((a, b) => (low ? key(a) - key(b) : key(b) - key(a)));
      return list.length ? { label, icon, name: list[0].name, value: key(list[0]), unit } : null;
    };
    const minutesByGame = {};
    for (const play of Object.values(db.playtime)) for (const [g, m] of Object.entries(play.games || {})) minutesByGame[g] = (minutesByGame[g] || 0) + m;
    const bestGame = Object.entries(minutesByGame).sort((a, b) => b[1] - a[1])[0];
    const games = loadGames();
    return [
      top((w) => w.minutes, 'Le plus accro', '🕹️', 'min de jeu'),
      top((w) => w.night, 'Oiseau de nuit', '🦉', 'min jouées entre 3 h et 6 h'),
      top((w) => w.gagesGiven, 'Le bourreau', '😈', 'gages infligés'),
      top((w) => w.gagesReceived, 'Le souffre-douleur', '🎯', 'gages reçus'),
      top((w) => w.casino.net, 'Roi du casino', '🎰', 'pts gagnés au casino'),
      top((w) => w.casino.net, 'Ruiné au casino', '💸', 'pts au casino', (v) => v < 0, true),
      top((w) => w.giftsGiven, 'Le plus généreux', '🎁', 'pts donnés'),
      top((w) => w.killer?.kills || 0, 'Le tueur', '🔪', 'éliminations au Killer'),
      bestGame ? { label: 'Le jeu de la LAN', icon: '🏆', name: games.find((g) => g.id === bestGame[0])?.name || bestGame[0], value: bestGame[1], unit: 'min jouées en tout' } : null,
    ].filter(Boolean);
  }
  app.get('/api/wrapped', (req, res) => {
    const admin = ctx.adminOk(req);
    if (!db.wrappedOpen && !admin) throw new HttpError(403, "Le Wrapped n'est pas encore dévoilé 👀");
    res.json({ me: req.query.profileId ? wrappedFor(String(req.query.profileId)) : null, awards: awards(), lanName: ctx.lanName });
  });

  return { stateFor };

};

// ---------- Succès secrets : trophées cachés (« ??? ») tant qu'on ne les a pas ----------
// Ajoutés aux trophées automatiques de server.js (DEFAULT_TROPHIES / AUTO_RULES / stats()).
// tier = grade (bronze / silver / gold) : les points viennent de TROPHY_TIERS dans server.js. Hors platine.
const SECRET_TROPHIES = [
  // 🥉 Bronze
  { icon: '🕹️', name: 'Six seven', description: "Trouver l'arcade secrète.", tier: 'bronze', auto: 'secret-arcade' },
  { icon: '💻', name: 'Panique à bord', description: 'Se prendre un faux écran bleu.', tier: 'bronze', auto: 'secret-bsod' },
  { icon: '🔄', name: "Retour à l'envoyeur", description: 'Renvoyer un gage avec un Uno Reverse.', tier: 'bronze', auto: 'secret-reverse' },
  { icon: '💸', name: 'Ruiné', description: 'Perdre 300 pts au casino (au total).', tier: 'bronze', auto: 'secret-broke' },
  { icon: '📢', name: 'Nuit agitée', description: 'Se prendre le Dodo bruyant.', tier: 'bronze', auto: 'secret-dodo' },
  { icon: '🚿', name: 'Enfin propre', description: 'Acheter le ticket diamant de la douche.', tier: 'bronze', auto: 'secret-shower' },
  // 🥈 Argent
  { icon: '🃏', name: 'Blackjack !', description: "Faire un blackjack d'entrée.", tier: 'silver', auto: 'secret-blackjack' },
  { icon: '🎯', name: 'Acharnement', description: 'Recevoir 3 gages en moins de 10 minutes.', tier: 'silver', auto: 'secret-rapid' },
  { icon: '🛡️', name: 'Intouchable', description: 'Bloquer 2 gages avec un bouclier.', tier: 'silver', auto: 'secret-shield' },
  { icon: '🎁', name: 'Mécène', description: 'Donner 100 pts (au total) à tes potes.', tier: 'silver', auto: 'secret-generous' },
  { icon: '♦️', name: 'Tout ou rien', description: 'Gagner un défi ruby.', tier: 'silver', auto: 'secret-ruby' },
  { icon: '🍀', name: 'Miraculé', description: "Gagner la roulette du perdant d'un happening.", tier: 'silver', auto: 'secret-miracle' },
  // 🥇 Or
  { icon: '💰', name: 'Jackpot !', description: 'Remporter le jackpot commun de la machine à sous.', tier: 'gold', auto: 'secret-jackpot' },
  { icon: '🟢', name: 'Tout sur le zéro', description: 'Gagner sur le 0 à la roulette.', tier: 'gold', auto: 'secret-zero' },
  { icon: '🔪', name: 'Tueur en série', description: 'Éliminer 3 joueurs au Killer.', tier: 'gold', auto: 'secret-serial' },
].map((t) => ({ ...t, secret: true }));
const SECRET_RULES = {
  'secret-arcade': { test: (s) => s.secret.found.includes('arcade') },
  'secret-jackpot': { test: (s) => s.secret.jackpots >= 1 },
  'secret-broke': { test: (s) => s.secret.casinoNet <= -300 },
  'secret-blackjack': { test: (s) => s.secret.blackjacks >= 1 },
  'secret-zero': { test: (s) => s.secret.zeroWins >= 1 },
  'secret-rapid': { test: (s) => s.secret.rapid },
  'secret-reverse': { test: (s) => s.secret.reversed >= 1 },
  'secret-shield': { test: (s) => s.secret.blocked >= 2 },
  'secret-generous': { test: (s) => s.secret.given >= 100 },
  'secret-serial': { test: (s) => s.secret.kills >= 3 },
  'secret-bsod': { test: (s) => s.secret.bsod >= 1 },
  'secret-dodo': { test: (s) => s.secret.dodo >= 1 },
  'secret-shower': { test: (s) => s.secret.shower >= 1 },
  'secret-ruby': { test: (s) => s.secret.rubyWins >= 1 },
  'secret-miracle': { test: (s) => s.secret.miracles >= 1 },
};
// Ce que le site peut signaler lui-même (découvertes faites dans le navigateur)
const CLIENT_SECRETS = ['arcade'];
function secretStats(db, id) {
  const casino = (db.casino || []).filter((c) => c.profileId === id && c.done);
  const received = (db.inflictions || []).filter((i) => i.toId === id);
  const times = received.filter((i) => !i.blocked).map((i) => new Date(i.at).getTime()).sort((a, b) => a - b);
  let rapid = false;
  for (let k = 2; k < times.length; k++) if (times[k] - times[k - 2] <= 10 * 60000) { rapid = true; break; }
  return {
    found: (db.secrets && db.secrets[id]) || [],
    jackpots: casino.filter((c) => c.detail?.jackpot > 0).length,
    casinoNet: casino.reduce((s, c) => s + c.payout - c.bet, 0),
    blackjacks: casino.filter((c) => c.game === 'blackjack' && c.detail?.result === 'blackjack').length,
    zeroWins: casino.filter((c) => c.game === 'roulette' && c.detail?.number === 0 && c.detail.bets?.some((b) => b.kind === 'number' && b.value === 0 && b.won > 0)).length,
    rapid,
    reversed: (db.inflictions || []).filter((i) => i.reversedBy === id).length,
    blocked: received.filter((i) => i.blocked).length,
    given: (db.gifts || []).filter((g) => g.fromId === id).reduce((s, g) => s + g.amount, 0),
    kills: db.killer?.players?.[id]?.kills || 0,
    bsod: received.filter((i) => i.action === 'fake-bsod' && !i.blocked).length,
    // Dodo bruyant reçu (gage « daily », retrouvé par son id dans la boutique, ou par son nom s'il a été retiré)
    dodo: received.filter((i) => !i.blocked && ((db.forfeits || []).find((f) => f.id === i.forfeitId)?.daily || i.name === 'Dodo bruyant')).length,
    shower: (db.ticketPurchases || []).filter((u) => u.profileId === id && u.diamond && !u.refunded).length,
    rubyWins: (db.ticketPurchases || []).filter((u) => u.profileId === id && u.won).length,
    miracles: casino.filter((c) => c.detail?.happening && c.payout > 0).length,
  };
}
module.exports.SECRET_TROPHIES = SECRET_TROPHIES;
module.exports.SECRET_RULES = SECRET_RULES;
module.exports.secretStats = secretStats;

// ---------- Qui joue à quoi : le dernier jeu signalé par le launcher (minute d'XP), valable 2 min 30 ----------
const PLAYING_MS = 150000;
module.exports.playingOf = (play) => (play && play.current && Date.now() - play.current.at < PLAYING_MS
  ? { game: play.current.game, since: play.current.since } : null);

module.exports.isNight = isNight;
module.exports.hourIn = hourIn;
module.exports.setTimeZone = (tz) => { if (tz) timeZone = tz; };
module.exports.START_POINTS = START_POINTS;
module.exports.DOUBLE_XP_HOURS = 3; // durée du ticket « Double XP »
module.exports.NIGHT = NIGHT;
module.exports.BOSS = BOSS;
// Gain net des dons pour un joueur (reçu − donné), utilisé par publicProfile
module.exports.giftsNet = (db, id) => (db.gifts || []).reduce((s, g) => s + (g.toId === id ? g.amount : 0) - (g.fromId === id ? g.amount : 0), 0);
// Le 1er du classement (null si personne n'a de points) : utilisé pour le prix des gages
module.exports.bossId = (profiles) => {
  const r = [...profiles].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return r.length >= 2 && r[0].total > START_POINTS ? r[0].id : null;
};
