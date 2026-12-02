// Serveur de la LAN : à lancer sur le PC de l'organisateur.
// - partage les jeux (.zip) listés dans games.json
// - stocke les profils (pseudo + avatar) et les trophées dans data/db.json
// - répond aux launchers qui cherchent le serveur sur le réseau (UDP)
const express = require('express');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
// config.json n'est pas dans Git (mot de passe admin) : on le crée depuis l'exemple au premier lancement
if (!fs.existsSync(path.join(ROOT, 'config.json'))) {
  fs.copyFileSync(path.join(ROOT, 'config.example.json'), path.join(ROOT, 'config.json'));
  console.log('config.json créé depuis config.example.json — pense à changer adminPassword !');
}
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const GAMES_DIR = path.join(ROOT, 'games');
const COVERS_DIR = path.join(GAMES_DIR, 'covers');
const DATA_DIR = path.join(ROOT, 'data');
const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const DB_FILE = path.join(DATA_DIR, 'db.json');

for (const dir of [COVERS_DIR, AVATAR_DIR]) fs.mkdirSync(dir, { recursive: true });

// ---------- Mini base de données JSON ----------
let db;
try {
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
} catch {
  db = { profiles: [], trophies: [], awards: [] };
}
// Récompenses : débloquées automatiquement selon les points, le nombre de trophées ou la place au classement
// Récompenses par défaut : ajoutées aussi aux bases existantes, une seule fois chacune
// (une récompense supprimée dans l'admin ne revient pas au redémarrage)
const DEFAULT_REWARDS = [
  { name: 'Ticket pour la douche', description: "Une douche bien méritée. Présente ton ticket d'or à l'orga.", minPoints: 100, minTrophies: 5, maxRank: 0 },
  { name: 'Lancer de fromage', description: "Un lancer de fromage sur le crâne du Big. Lancer réussi : l'orga te rembourse le prix du ticket (100 pts). Présente ton ticket d'or à l'orga.", minPoints: 100, minTrophies: 0, maxRank: 0,
    previous: [{ description: "Un lancer de fromage sur le crâne du Big. Présente ton ticket d'or à l'orga.", minPoints: 50 }] },
];
// previous : anciennes versions d'une récompense par défaut, mises à jour au démarrage si l'orga ne les a pas modifiées
// Bases créées avant cette liste : seul le ticket douche y avait déjà été ajouté
if (!db.seededRewards) db.seededRewards = db.rewards ? [DEFAULT_REWARDS[0].name] : [];
if (!db.rewards) db.rewards = [];
let rewardsChanged = false;
for (const { previous = [], ...r } of DEFAULT_REWARDS) {
  if (!db.seededRewards.includes(r.name)) {
    db.rewards.push({ id: crypto.randomBytes(8).toString('hex'), ...r });
    db.seededRewards.push(r.name);
    rewardsChanged = true;
  }
  const old = db.rewards.find((x) => x.name === r.name
    && previous.some((v) => v.description === x.description && v.minPoints === x.minPoints));
  if (old) { Object.assign(old, r); rewardsChanged = true; }
}
if (rewardsChanged) saveDb();
if (!db.redemptions) db.redemptions = [];
// Gages : achetés avec des points et infligés à un autre joueur.
// Les gages par défaut sont ajoutés aussi aux bases existantes, une seule fois chacun
// (un gage retiré dans l'admin ne revient pas au redémarrage).
// notForOrga : ce gage ne peut pas être infligé à un organisateur (case « Orga » dans l'admin).
// action : effet appliqué par le launcher de la victime ('close-game' = ferme les jeux de la LAN,
//          'qwerty' = clavier en QWERTY pendant 5 minutes, 'fart-clicks' = un prout à chaque clic pendant 2 minutes).
const DEFAULT_FORFEITS = [
  { icon: '💪', name: '10 pompes', description: 'Maintenant, devant témoins. Pas de genoux par terre.', cost: 20 },
  { icon: '🥤', name: 'Corvée de boissons', description: "Va chercher à boire à celui qui t'a infligé ce gage.", cost: 15 },
  { icon: '🖱️', name: "Souris à l'envers", description: "Ta prochaine partie se joue avec la souris dans l'autre main.", cost: 30 },
  { icon: '🎤', name: 'Karaoké imposé', description: 'Chante un refrain choisi par ton bourreau, devant toute la LAN.', cost: 40 },
  { icon: '🥙', name: 'Un petit kebab', description: 'Ta prochaine vidange se fera dehors, dans les toilettes turques. Bon équilibre !', cost: 25,
    previous: ['Ta prochaine vidange se fera aux toilettes du dehors. Prévois une lampe.'] },
  { icon: '🥶', name: 'Dormir sans couette cette nuit', description: 'Couette confisquée jusqu\'à demain matin. Superpose les pulls.', cost: 50 },
  { icon: '📢', name: 'Dodo bruyant', description: 'Cette nuit, tu dors dans la même pièce qu\'Emilien. Bouchons d\'oreilles non fournis.', cost: 60, notForOrga: true },
  { icon: '🛒', name: 'Réapprovisionnement', description: 'Ravitaille celui qui t\'a infligé ce gage : à boire et à manger, servi avec le sourire.', cost: 20 },
  { icon: '🌶️', name: "Un p'tit tenders ?", description: 'Mange un tenders recouvert de sauce extra-forte. En entier, sans rien boire avant la dernière bouchée.', cost: 35 },
  { icon: '💧', name: 'Je te sens déshydraté', description: 'Descends une canette de tonic cul sec. Pas de pause.', cost: 30 },
  // action « close-game » : le launcher de la victime ferme son jeu après un compte à rebours
  { icon: '💥', name: 'Alt+F4', description: 'Ton jeu se ferme tout seul dans 5 secondes. Sauvegarde vite !', cost: 50, action: 'close-game' },
  { icon: '💨', name: 'Clic clic pan pan', description: 'Pendant 2 minutes, chaque clic de souris lâche un prout dans tes oreilles. Discrétion zéro.', cost: 35, action: 'fart-clicks' },
  { icon: '⌨️', name: 'QWERTY surprise', description: 'Ton clavier passe en QWERTY pendant 5 minutes. Bon courage pour avancer sur Minecraft !', cost: 40, action: 'qwerty' },
];
// previous : anciennes descriptions d'un gage par défaut, remplacées au démarrage si l'orga ne les a pas modifiées
// Bases créées avant cette liste : les 4 premiers gages y avaient déjà été ajoutés
if (!db.seededForfeits) db.seededForfeits = db.forfeits ? DEFAULT_FORFEITS.slice(0, 4).map((f) => f.name) : [];
if (!db.forfeits) db.forfeits = [];
let forfeitsChanged = false;
for (const { previous = [], ...f } of DEFAULT_FORFEITS) {
  if (!db.seededForfeits.includes(f.name)) {
    db.forfeits.push({ id: crypto.randomBytes(8).toString('hex'), ...f });
    db.seededForfeits.push(f.name);
    forfeitsChanged = true;
  }
  const existing = db.forfeits.find((x) => x.name === f.name && previous.includes(x.description));
  if (existing) { existing.description = f.description; forfeitsChanged = true; }
}
if (forfeitsChanged) saveDb();
if (!db.inflictions) db.inflictions = [];
// Bonus / malus de points donnés à la main par l'orga (avec une raison)
if (!db.adjustments) db.adjustments = [];

function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const newId = () => crypto.randomBytes(8).toString('hex');

// ---------- Jeux ----------
// games.json est relu à chaque requête : on peut ajouter un jeu pendant la LAN sans redémarrer.
function loadGames() {
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'games.json'), 'utf8'));
  return list.map((g) => {
    const game = { autoInstall: true, ...g };
    if (g.type === 'lan') {
      try {
        game.size = fs.statSync(path.join(GAMES_DIR, path.basename(g.archive))).size;
        game.available = true;
      } catch {
        game.available = false;
      }
    }
    if (g.cover && !/^https?:\/\//.test(g.cover)) {
      game.cover = '/covers/' + encodeURIComponent(g.cover);
    } else if (!g.cover && g.type === 'steam') {
      game.cover = `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.steamAppId}/header.jpg`;
    }
    return game;
  });
}

// ---------- Profils ----------
function cleanName(name) {
  name = String(name || '').trim();
  if (name.length < 2 || name.length > 24) throw new HttpError(400, 'Le pseudo doit faire entre 2 et 24 caractères');
  return name;
}

function assertNameFree(name, exceptId) {
  const taken = db.profiles.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());
  if (taken) throw new HttpError(409, 'Ce pseudo est déjà pris');
}

function saveAvatar(id, dataUrl) {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new HttpError(400, 'Avatar invalide (png, jpg, webp ou gif)');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 2 * 1024 * 1024) throw new HttpError(400, 'Avatar trop lourd (2 Mo max)');
  for (const f of fs.readdirSync(AVATAR_DIR)) {
    if (f.startsWith(id + '.')) fs.unlinkSync(path.join(AVATAR_DIR, f));
  }
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  fs.writeFileSync(path.join(AVATAR_DIR, `${id}.${ext}`), buf);
  return `/avatars/${id}.${ext}?v=${Date.now()}`;
}

function publicProfile(p) {
  const awards = db.awards.filter((a) => a.profileId === p.id);
  const trophyPoints = awards.reduce((sum, a) => {
    const t = db.trophies.find((t) => t.id === a.trophyId);
    return sum + (t ? t.points : 0);
  }, 0);
  const bonus = db.adjustments.filter((a) => a.profileId === p.id).reduce((sum, a) => sum + a.delta, 0);
  const points = trophyPoints + bonus;
  // points = points gagnés (classement, récompenses) ; balance = ce qu'il reste à dépenser en gages
  const spent = db.inflictions.filter((i) => i.fromId === p.id).reduce((sum, i) => sum + i.cost, 0);
  return { ...p, points, bonus, balance: points - spent, trophyIds: awards.map((a) => a.trophyId) };
}

function findProfile(id) {
  const p = db.profiles.find((p) => p.id === id);
  if (!p) throw new HttpError(404, 'Profil introuvable');
  return p;
}

// ---------- Serveur HTTP ----------
const app = express();
app.use(express.json({ limit: '3mb' }));

app.use('/covers', express.static(COVERS_DIR));
app.use('/avatars', express.static(AVATAR_DIR));
app.use('/admin', express.static(path.join(ROOT, 'public')));
app.use('/', express.static(path.join(ROOT, 'web')));

app.get('/api/info', (req, res) => res.json({ name: config.lanName, dates: config.dates || '' }));

app.get('/api/games', (req, res) => res.json(loadGames()));

// Téléchargement des archives (gère la reprise via l'en-tête Range)
app.get('/files/:archive', (req, res, next) => {
  const name = path.basename(req.params.archive);
  const known = loadGames().some((g) => g.type === 'lan' && path.basename(g.archive) === name);
  if (!known) return next(new HttpError(404, 'Archive inconnue'));
  res.download(name, name, { root: GAMES_DIR });
});

app.get('/api/profiles', (req, res) => res.json(db.profiles.map(publicProfile)));

app.get('/api/profiles/:id', (req, res) => res.json(publicProfile(findProfile(req.params.id))));

app.post('/api/profiles', (req, res) => {
  const name = cleanName(req.body.name);
  assertNameFree(name);
  const profile = { id: newId(), name, avatar: null, createdAt: new Date().toISOString() };
  if (req.body.avatar) profile.avatar = saveAvatar(profile.id, req.body.avatar);
  db.profiles.push(profile);
  saveDb();
  console.log(`+ Nouveau joueur : ${name}`);
  res.status(201).json(publicProfile(profile));
});

app.put('/api/profiles/:id', (req, res) => {
  const profile = findProfile(req.params.id);
  if (req.body.name !== undefined) {
    const name = cleanName(req.body.name);
    assertNameFree(name, profile.id);
    profile.name = name;
  }
  if (req.body.avatar) profile.avatar = saveAvatar(profile.id, req.body.avatar);
  saveDb();
  res.json(publicProfile(profile));
});

// L'orga marque les organisateurs (certains gages ne peuvent pas leur être infligés)
app.put('/api/admin/profiles/:id', requireAdmin, (req, res) => {
  const profile = findProfile(req.params.id);
  profile.orga = !!req.body.orga;
  saveDb();
  res.json(publicProfile(profile));
});

// ---------- Trophées ----------
app.get('/api/trophies', (req, res) => res.json({ trophies: db.trophies, awards: db.awards }));

function requireAdmin(req, res, next) {
  if (req.get('x-admin-password') !== config.adminPassword) return next(new HttpError(401, 'Mot de passe admin incorrect'));
  next();
}

app.post('/api/admin/check', requireAdmin, (req, res) => res.json({ ok: true }));

app.post('/api/trophies', requireAdmin, (req, res) => {
  const { name, description = '', icon = '🏆', points = 10, category = 'jeu', game = '' } = req.body;
  if (!String(name || '').trim()) throw new HttpError(400, 'Nom du trophée manquant');
  const trophy = {
    id: newId(),
    name: String(name).trim(),
    description: String(description),
    icon: String(icon || '🏆'),
    points: Number(points) || 0,
    category: category === 'irl' ? 'irl' : 'jeu',
    game: String(game),
  };
  db.trophies.push(trophy);
  saveDb();
  res.status(201).json(trophy);
});

app.delete('/api/trophies/:id', requireAdmin, (req, res) => {
  db.trophies = db.trophies.filter((t) => t.id !== req.params.id);
  db.awards = db.awards.filter((a) => a.trophyId !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.post('/api/awards', requireAdmin, (req, res) => {
  const { trophyId, profileId, note = '' } = req.body;
  const trophy = db.trophies.find((t) => t.id === trophyId);
  if (!trophy) throw new HttpError(404, 'Trophée introuvable');
  const profile = findProfile(profileId);
  if (db.awards.some((a) => a.trophyId === trophyId && a.profileId === profileId)) {
    throw new HttpError(409, `${profile.name} a déjà ce trophée`);
  }
  const award = { id: newId(), trophyId, profileId, note: String(note), at: new Date().toISOString() };
  db.awards.push(award);
  saveDb();
  console.log(`🏆 ${profile.name} reçoit « ${trophy.name} »`);
  res.status(201).json(award);
});

app.delete('/api/awards/:id', requireAdmin, (req, res) => {
  db.awards = db.awards.filter((a) => a.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

// ---------- Bonus / malus de points ----------
app.get('/api/adjustments', (req, res) => res.json(db.adjustments));

app.post('/api/adjustments', requireAdmin, (req, res) => {
  const profile = findProfile(req.body.profileId);
  const delta = Math.round(Number(req.body.delta) || 0);
  if (!delta) throw new HttpError(400, 'Indique un nombre de points (ex. 20 ou -10)');
  const adj = { id: newId(), profileId: profile.id, delta, reason: String(req.body.reason || '').trim(), at: new Date().toISOString() };
  db.adjustments.push(adj);
  saveDb();
  console.log(`${delta > 0 ? '➕' : '➖'} ${profile.name} : ${delta > 0 ? '+' : ''}${delta} pts${adj.reason ? ` (${adj.reason})` : ''}`);
  res.status(201).json(adj);
});

app.delete('/api/adjustments/:id', requireAdmin, (req, res) => {
  db.adjustments = db.adjustments.filter((a) => a.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

// ---------- Récompenses ----------
// Une récompense est débloquée si AU MOINS une de ses conditions est remplie (0 = condition ignorée).
// Une fois "utilisée" (marquée par l'orga), elle reste acquise même si le joueur perd sa place.
function ranking() {
  return db.profiles.map(publicProfile).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

function isUnlocked(reward, profile, index) {
  if (db.redemptions.some((u) => u.rewardId === reward.id && u.profileId === profile.id)) return true;
  return (reward.minPoints > 0 && profile.points >= reward.minPoints)
    || (reward.minTrophies > 0 && profile.trophyIds.length >= reward.minTrophies)
    || (reward.maxRank > 0 && profile.points > 0 && index < reward.maxRank);
}

function rewardsState() {
  const ranked = ranking();
  const unlocked = {};
  for (const r of db.rewards) unlocked[r.id] = ranked.filter((p, i) => isUnlocked(r, p, i)).map((p) => p.id);
  return { rewards: db.rewards, unlocked, used: db.redemptions };
}

app.get('/api/rewards', (req, res) => res.json(rewardsState()));

app.post('/api/rewards', requireAdmin, (req, res) => {
  const { name, description = '' } = req.body;
  if (!String(name || '').trim()) throw new HttpError(400, 'Nom de la récompense manquant');
  const reward = {
    id: newId(),
    name: String(name).trim(),
    description: String(description),
    minPoints: Math.max(0, Number(req.body.minPoints) || 0),
    minTrophies: Math.max(0, Number(req.body.minTrophies) || 0),
    maxRank: Math.max(0, Number(req.body.maxRank) || 0),
  };
  if (!reward.minPoints && !reward.minTrophies && !reward.maxRank) {
    throw new HttpError(400, 'Indique au moins une condition (points, trophées ou place au classement)');
  }
  db.rewards.push(reward);
  saveDb();
  res.status(201).json(reward);
});

app.delete('/api/rewards/:id', requireAdmin, (req, res) => {
  db.rewards = db.rewards.filter((r) => r.id !== req.params.id);
  db.redemptions = db.redemptions.filter((u) => u.rewardId !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

// L'orga marque une récompense comme utilisée (ex. le ticket douche a été consommé)
app.post('/api/rewards/:id/use', requireAdmin, (req, res) => {
  const reward = db.rewards.find((r) => r.id === req.params.id);
  if (!reward) throw new HttpError(404, 'Récompense introuvable');
  const profile = findProfile(req.body.profileId);
  if (!rewardsState().unlocked[reward.id].includes(profile.id)) throw new HttpError(409, `${profile.name} n'a pas encore débloqué cette récompense`);
  if (!db.redemptions.some((u) => u.rewardId === reward.id && u.profileId === profile.id)) {
    db.redemptions.push({ rewardId: reward.id, profileId: profile.id, at: new Date().toISOString() });
    saveDb();
    console.log(`🎫 ${profile.name} utilise « ${reward.name} »`);
  }
  res.json({ ok: true });
});

app.delete('/api/rewards/:id/use/:profileId', requireAdmin, (req, res) => {
  db.redemptions = db.redemptions.filter((u) => !(u.rewardId === req.params.id && u.profileId === req.params.profileId));
  saveDb();
  res.json({ ok: true });
});

// ---------- Gages ----------
// Un joueur dépense ses points (son solde, pas son score) pour infliger un gage à un autre joueur.
// Le gage est copié dans l'achat : il reste affiché même si l'orga le retire ensuite de la boutique.
app.get('/api/forfeits', (req, res) => res.json({ forfeits: db.forfeits, inflictions: db.inflictions }));

app.post('/api/forfeits', requireAdmin, (req, res) => {
  const { name, description = '', icon = '😈' } = req.body;
  if (!String(name || '').trim()) throw new HttpError(400, 'Nom du gage manquant');
  const cost = Math.max(1, Math.round(Number(req.body.cost) || 0));
  const forfeit = { id: newId(), icon: String(icon || '😈'), name: String(name).trim(), description: String(description), cost };
  if (req.body.notForOrga) forfeit.notForOrga = true;
  db.forfeits.push(forfeit);
  saveDb();
  res.status(201).json(forfeit);
});

app.delete('/api/forfeits/:id', requireAdmin, (req, res) => {
  db.forfeits = db.forfeits.filter((f) => f.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.post('/api/forfeits/:id/buy', (req, res) => {
  const forfeit = db.forfeits.find((f) => f.id === req.params.id);
  if (!forfeit) throw new HttpError(404, "Ce gage n'existe plus");
  const from = findProfile(req.body.fromId);
  const to = findProfile(req.body.toId);
  if (from.id === to.id) throw new HttpError(400, "Tu ne peux pas t'infliger un gage à toi-même");
  if (forfeit.notForOrga && to.orga) throw new HttpError(400, `Ce gage ne peut pas être infligé à un orga (${to.name})`);
  const { balance } = publicProfile(from);
  if (balance < forfeit.cost) throw new HttpError(409, `Pas assez de points : il te manque ${forfeit.cost - balance} pts`);
  const infliction = {
    id: newId(), forfeitId: forfeit.id, icon: forfeit.icon, name: forfeit.name, description: forfeit.description,
    cost: forfeit.cost, fromId: from.id, toId: to.id, done: false, at: new Date().toISOString(),
  };
  if (forfeit.action) infliction.action = forfeit.action;
  db.inflictions.push(infliction);
  saveDb();
  console.log(`😈 ${from.name} inflige « ${forfeit.name} » à ${to.name}`);
  res.status(201).json({ infliction, balance: balance - forfeit.cost });
});

// L'orga valide un gage accompli (ou le remet à faire)
app.post('/api/inflictions/:id/done', requireAdmin, (req, res) => {
  const inf = db.inflictions.find((i) => i.id === req.params.id);
  if (!inf) throw new HttpError(404, 'Gage introuvable');
  inf.done = req.body.done !== false;
  saveDb();
  res.json(inf);
});

// Annuler un gage : l'acheteur récupère ses points
app.delete('/api/inflictions/:id', requireAdmin, (req, res) => {
  db.inflictions = db.inflictions.filter((i) => i.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message || 'Erreur serveur' });
});

const httpServer = app.listen(config.port, '0.0.0.0', () => {
  console.log(`\n=== ${config.lanName} — serveur démarré ===`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal) console.log(`  Site de la LAN (à donner aux joueurs) : http://${i.address}:${config.port}`);
    }
  }
  console.log(`  Admin trophées : http://localhost:${config.port}/admin/`);
  console.log(`  Jeux partagés depuis : ${GAMES_DIR}\n`);
});

httpServer.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(`\n[X] Le port ${config.port} est déjà utilisé : un autre serveur LAN STDID tourne sans doute déjà`);
  console.error('    (Gestionnaire des tâches → « Node.js JavaScript Runtime »). Ferme-le, ou utilise « Lancer le serveur.bat ».\n');
  process.exit(1);
});

// ---------- Découverte automatique (UDP broadcast) ----------
const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('message', (msg, rinfo) => {
  if (msg.toString() !== 'LANLAUNCHER_DISCOVER') return;
  const reply = JSON.stringify({ type: 'LANLAUNCHER_HERE', name: config.lanName, port: config.port });
  udp.send(reply, rinfo.port, rinfo.address);
});
udp.on('error', (err) => console.error('Découverte UDP indisponible :', err.message));
udp.bind(config.discoveryPort);
