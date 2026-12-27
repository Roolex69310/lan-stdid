// Serveur de la LAN : à lancer sur le PC de l'organisateur.
// - partage les jeux (.zip) listés dans games.json
// - stocke les profils (pseudo + avatar) et les trophées dans data/db.json (ou dans Redis en ligne, voir storage.js)
// - répond aux launchers qui cherchent le serveur sur le réseau (UDP)
// En ligne (Vercel), ce fichier est chargé par api/index.js : pas de listen() ni d'UDP, l'app est exportée.
const express = require('express');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const casinoModule = require('./casino');
const storage = require('./storage');
const casinoNet = casinoModule.netFor;
const bonusModule = require('./bonus');
const happeningModule = require('./happening');
const programModule = require('./program');
const revealModule = require('./reveal');
const readyModule = require('./ready');
const screenModule = require('./screen');
const accountsModule = require('./accounts');

const ROOT = __dirname;
const ONLINE = !!process.env.VERCEL; // hébergé sur Vercel (disque en lecture seule)
// config.json n'est pas dans Git (mot de passe admin) : on le crée depuis l'exemple au premier lancement
if (!ONLINE && !fs.existsSync(path.join(ROOT, 'config.json'))) {
  fs.copyFileSync(path.join(ROOT, 'config.example.json'), path.join(ROOT, 'config.json'));
  console.log('config.json créé depuis config.example.json — pense à changer adminPassword !');
}
const config = {
  ...JSON.parse(fs.readFileSync(path.join(ROOT, 'config.example.json'), 'utf8')),
  ...(fs.existsSync(path.join(ROOT, 'config.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8')) : {}),
};
// En ligne, la config vient des variables d'environnement du projet Vercel
if (process.env.ADMIN_PASSWORD) config.adminPassword = process.env.ADMIN_PASSWORD;
else if (ONLINE) config.adminPassword = null; // jamais le mot de passe d'exemple sur internet : admin bloqué
if (process.env.LAN_NAME) config.lanName = process.env.LAN_NAME;
if (process.env.LAN_DATES) config.dates = process.env.LAN_DATES;
const TIME_ZONE = process.env.LAN_TIMEZONE || config.timeZone || 'Europe/Paris'; // Vercel tourne en UTC
const GAMES_DIR = path.join(ROOT, 'games');
const COVERS_DIR = path.join(GAMES_DIR, 'covers');
const DATA_DIR = path.join(ROOT, 'data');
const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const WALLPAPER_DIR = path.join(DATA_DIR, 'wallpapers'); // images du gage « Fond d'écran piégé »
const DB_FILE = path.join(DATA_DIR, 'db.json');

if (!storage.REMOTE) for (const dir of [COVERS_DIR, AVATAR_DIR, WALLPAPER_DIR]) fs.mkdirSync(dir, { recursive: true });

// ---------- Mini base de données JSON ----------
let db;
try {
  db = storage.REMOTE ? storage.initialData() : JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
} catch {}
if (!db) db = { profiles: [], trophies: [], awards: [] };
storage.attach(db);
// Tickets d'or : achetés avec des points (comme les gages), puis présentés à l'orga qui les marque « utilisés ».
// Les tickets par défaut sont ajoutés aussi aux bases existantes, une seule fois chacun
// (un ticket supprimé dans l'admin ne revient pas au redémarrage).
// previous : anciennes descriptions d'un ticket par défaut, remplacées au démarrage si l'orga ne les a pas modifiées.
// renamedFrom : anciens noms (le ticket déjà en vente est renommé, pas ajouté en double).
const DEFAULT_REWARDS = [
  // diamond : le seul ticket diamant (les points reçus en dons ne comptent pas pour l'acheter). Sa rareté vient de unlockAt
  //   (pas en vente avant le samedi soir), pas de son prix : trop cher, les joueurs économiseraient au lieu d'envoyer des gages.
  { name: 'Ticket pour la douche', diamond: true, description: "Le luxe ultime de la LAN : une vraie douche. Il se mérite, présente ton ticket diamant à l'orga.", cost: 250, unlockAt: '2027-01-09T20:00:00+01:00',
    previous: ["Une douche bien méritée. Présente ton ticket d'or à l'orga."] },
  // ruby : « Ticket <person> », dédié à une personne de la LAN (n'importe qui peut l'acheter), rangé à part sur le site.
  //   win : défi gagné = l'acheteur récupère le prix × win (l'orga tranche dans l'admin) ; max : nombre d'exemplaires en tout ;
  //   perPlayer : nombre d'essais par joueur (sinon deux complices pourraient gagner en boucle)
  { name: 'Lancer de fromage', ruby: true, person: 'Lebig', win: 2, perPlayer: 1,
    description: 'Un lancer de fromage sur le crâne du Big. Un seul lancer : il touche, tu gagnes. Il rate, tes points sont perdus.', cost: 200,
    previous: [
      "Un lancer de fromage sur le crâne du Big. Présente ton ticket d'or à l'orga.",
      "Un lancer de fromage sur le crâne du Big. Lancer réussi : l'orga te rembourse le prix du ticket (100 pts). Présente ton ticket d'or à l'orga.",
      "Un lancer de fromage sur le crâne du Big. Lancer réussi : l'orga te rembourse le ticket. Raté : tes points sont perdus.",
    ] },
  // effect : ticket qui agit tout seul (pas besoin de le présenter à l'orga)
  { name: 'Double XP', description: "Ton XP compte double pendant 3 h, dès l'achat.", cost: 40, effect: 'double-xp',
    previous: ["Ton XP compte double pendant 1 h, dès l'achat."] },
  { name: 'Uno Reverse', description: "Le prochain gage qu'on t'inflige repart direct chez celui qui l'a envoyé.", cost: 70, effect: 'reverse' },
  { name: 'Bouclier', description: "Bloque le prochain gage qu'on t'inflige. L'envoyeur perd ses points.", cost: 40, effect: 'shield' },
  { name: 'Je choisis le jeu', description: "Tu imposes le prochain jeu à toute la LAN. Présente ton ticket d'or à l'orga.", cost: 200 },
  { name: 'Viens en 1v1', ruby: true, person: 'Valentos', win: 2, perPlayer: 1, cost: 200,
    description: "Un 1v1 contre Valentos sur MW3, celui de 2011. Pas d'excuse de manette, pas de « ça a laggé »." },
  { name: 'Duel de cheaters', ruby: true, person: 'Vincent', win: 2, perPlayer: 1, cost: 200,
    description: 'Un 1v1 PVP contre Vincent sur Minecraft, rempli de cheats des deux côtés. Fly, kill aura, tout est permis. Le dernier debout gagne.',
    renamedFrom: ['Le premier qui rit'], previous: ["Toi et Vincent côte à côte devant un « Essayez de ne pas rire ». Le premier qui craque a perdu, et un sourire ça compte."] },
  { name: 'Dans le pif', ruby: true, person: 'Viktor', win: 2, perPlayer: 1, cost: 200,
    description: 'Un squishy, une cible : le nez de Viktor. Tu as un seul lancer, et à côté du nez ça ne compte pas.' },
  { name: 'Cul sec', ruby: true, person: 'Emilien', win: 2, perPlayer: 1, cost: 200,
    description: 'Toi contre Emilien, une Despé 25 cL chacun. Le premier qui la termine gagne.' },
  { name: 'Manucure imposée', ruby: true, person: 'Maéva', max: 1, cost: 300,
    description: "Choisis quelqu'un de la LAN : Maéva lui fait une pose de capsules d'ongles. Il n'y en aura pas deux." },
];
// Bases créées avant cette liste : seul le ticket douche y avait déjà été ajouté
if (!db.seededRewards) db.seededRewards = db.rewards ? [DEFAULT_REWARDS[0].name] : [];
if (!db.rewards) db.rewards = [];
if (!db.ticketPurchases) db.ticketPurchases = [];
let rewardsChanged = false;
// Anciennes récompenses « débloquées par conditions » : elles deviennent des tickets à acheter
for (const r of db.rewards) {
  if (r.cost === undefined) {
    r.cost = r.minPoints > 0 ? r.minPoints : 100;
    delete r.minPoints; delete r.minTrophies; delete r.maxRank;
    rewardsChanged = true;
  }
}
for (const { previous = [], renamedFrom = [], ...r } of DEFAULT_REWARDS) {
  const oldName = renamedFrom.find((n) => db.seededRewards.includes(n));
  if (!db.seededRewards.includes(r.name) && oldName) {
    const before = db.rewards.find((x) => x.name === oldName);
    if (before) before.name = r.name; // supprimé par l'orga : il ne revient pas
    db.seededRewards.push(r.name);
    rewardsChanged = true;
  }
  if (!db.seededRewards.includes(r.name)) {
    db.rewards.push({ id: crypto.randomBytes(8).toString('hex'), ...r });
    db.seededRewards.push(r.name);
    rewardsChanged = true;
  }
  const old = db.rewards.find((x) => x.name === r.name && previous.includes(x.description));
  if (old) { old.description = r.description; rewardsChanged = true; }
  // Ticket d'or déjà en vente devenu ruby (lancer de fromage) ou diamant (douche) : converti sur place
  const same = db.rewards.find((x) => x.name.trim().toLowerCase() === r.name.toLowerCase());
  if (same && ((r.ruby && !same.ruby) || (r.diamond && !same.diamond))) {
    for (const k of ['ruby', 'diamond', 'unlockAt', 'person', 'win', 'perPlayer']) if (r[k]) same[k] = r[k];
    rewardsChanged = true;
  }
  // Nouvelle économie : les tickets par défaut déjà en vente passent aux nouveaux prix, une seule fois
  if (same && (db.economy || 1) < 2 && same.cost !== r.cost) { same.cost = r.cost; rewardsChanged = true; }
}
if ((db.economy || 1) < 2) { db.economy = 2; rewardsChanged = true; }
// Le Bouclier remplace l'ancien ticket « immunité » (retiré de la vente une seule fois ; les achats restent)
if (!db.immunityReplaced) {
  db.rewards = db.rewards.filter((r) => !/immunit/i.test(r.name));
  db.immunityReplaced = true;
  rewardsChanged = true;
}
if (rewardsChanged) saveDb();
// Gages : achetés avec des points et infligés à un autre joueur.
// Les gages par défaut sont ajoutés aussi aux bases existantes, une seule fois chacun
// (un gage retiré dans l'admin ne revient pas au redémarrage).
// notForOrga : ce gage ne peut pas être infligé à un organisateur (case « Orga » dans l'admin).
// daily : une seule vente par jour pour toute la LAN, et pas le dimanche (voir forfeitLock()).
// Tous les gages avec action sont SILENCIEUX : aucune pop-up ni animation chez la victime (launcher et site).
// action : effet appliqué par le launcher de la victime ('close-game' = ferme les jeux de la LAN,
//          'qwerty' = clavier en QWERTY pendant 5 minutes, 'fart-clicks' = un prout à chaque clic pendant 2 minutes,
//          'fly' = une mouche sur l'écran 5 min, 'swap-mouse' = boutons de souris inversés 2 min,
//          'flip-screen' = écran retourné 30 s, 'mute-mic' = micros coupés 2 min, 'slow-mouse' = souris lente 2 min,
//          'sound-bank' = sons au hasard de web/sons/banque/ pendant 45 s),
//          sauf 'ghost-sounds' = fausses notifications pendant 15 min, jouées par le site (web/ghost.js).
const DEFAULT_FORFEITS = [
  { icon: '💪', name: '10 pompes', description: 'Maintenant, devant témoins. Pas de genoux par terre.', cost: 20 },
  { icon: '🥤', name: 'Corvée de boissons', description: "Va chercher à boire à celui qui t'a infligé ce gage.", cost: 15 },
  { icon: '🖱️', name: "Souris à l'envers", description: "Ta prochaine partie se joue avec la souris dans l'autre main.", cost: 30 },
  { icon: '🎤', name: 'Karaoké imposé', description: 'Chante un refrain choisi par ton bourreau, devant toute la LAN.', cost: 40 },
  { icon: '🥙', name: 'Un petit kebab', description: 'Ta prochaine vidange se fera dehors, dans les toilettes turques. Bon équilibre !', cost: 25,
    previous: ['Ta prochaine vidange se fera aux toilettes du dehors. Prévois une lampe.'] },
  { icon: '🥶', name: 'Dormir sans couette cette nuit', description: 'Couette confisquée jusqu\'à demain matin. Superpose les pulls.', cost: 50 },
  { icon: '📢', name: 'Dodo bruyant', description: 'Cette nuit, tu dors dans la même pièce qu\'Emilien. Bouchons d\'oreilles non fournis.', cost: 60, notForOrga: true, daily: true },
  { icon: '🛒', name: 'Réapprovisionnement', description: 'Ravitaille celui qui t\'a infligé ce gage : à boire et à manger, servi avec le sourire.', cost: 20 },
  { icon: '🌶️', name: "Un p'tit tenders ?", description: 'Mange un tenders recouvert de sauce extra-forte. En entier, sans rien boire avant la dernière bouchée.', cost: 35 },
  { icon: '💧', name: 'Je te sens déshydraté', description: 'Descends une canette de tonic cul sec. Pas de pause.', cost: 30 },
  // action « close-game » : le launcher de la victime ferme son jeu après un compte à rebours
  { icon: '💥', name: 'Alt+F4', description: "Ton jeu se ferme d'un coup, sans prévenir. J'espère que tu avais sauvegardé…", cost: 50, action: 'close-game',
    previous: ['Ton jeu se ferme tout seul dans 5 secondes. Sauvegarde vite !'] },
  { icon: '💨', name: 'Clic clic pan pan', description: 'Pendant 2 minutes, chaque clic de souris lâche un prout dans tes oreilles. Discrétion zéro.', cost: 35, action: 'fart-clicks' },
  { icon: '🖼️', name: "Fond d'écran piégé", description: "Ton fond d'écran Windows devient l'image choisie par ton bourreau pendant 1 h.", cost: 45, action: 'wallpaper', input: 'image' },
  { icon: '📢', name: 'Message en pleine face', description: "Ton bourreau t'envoie un message qui s'affiche en énorme sur ton écran.", cost: 25, action: 'message', input: 'message' },
  // fake-bsod : gage silencieux (aucune pop-up chez la victime), juste un faux écran bleu de 8 s
  { icon: '💻', name: 'Écran bleu', description: "Faux plantage Windows en plein écran pendant 8 secondes. Tout le monde est prévenu, sauf lui : il ne saura pas d'où ça vient… sur le moment.", cost: 40, action: 'fake-bsod',
    previous: ["Faux plantage Windows en plein écran pendant 8 secondes. Aucune notification : il ne saura pas d'où ça vient… sur le moment."] },
  { icon: '🔔', name: 'Notif fantôme', description: 'Pendant 15 minutes, des notifications fantômes sonnent au hasard dans ton casque.', cost: 30, action: 'ghost-sounds' },
  { icon: '⌨️', name: 'QWERTY surprise', description: 'Ton clavier passe en QWERTY pendant 5 minutes. Bon courage pour avancer sur Minecraft !', cost: 40, action: 'qwerty' },
  { icon: '🪰', name: 'La mouche', description: "Une mouche se balade sur ton écran pendant 5 minutes. Inutile d'essayer de l'écraser.", cost: 35, action: 'fly' },
  { icon: '🐢', name: 'Souris au ralenti', description: 'Ta souris rame pendant 2 minutes : le curseur avance 4 fois moins vite. Bon courage pour viser.', cost: 40, action: 'slow-mouse' },
  { icon: '🔀', name: 'Clic gauche ↔ droit', description: 'Les boutons de ta souris sont inversés pendant 2 minutes. Viser, tirer… tout est à l\'envers.', cost: 45, action: 'swap-mouse' },
  { icon: '🙃', name: "Écran à l'envers", description: "Ton écran se retourne à 180° pendant 30 secondes. Accroche-toi.", cost: 70, action: 'flip-screen' },
  { icon: '🔊', name: 'Boîte à memes', description: "Pendant 45 secondes, des memes pris au hasard s'enchaînent dans ton casque. Bon courage pour rester concentré.", cost: 35, action: 'sound-bank',
    renamedFrom: ['Boîte à sons'], previous: ["Pendant 45 secondes, des bruitages pris au hasard s'enchaînent dans ton casque. Bon courage pour rester concentré."] },
  { icon: '🎙️', name: 'Micro coupé', description: 'Ton micro est coupé pendant 2 minutes. Tu peux parler, personne ne t\'entend.', cost: 40, action: 'mute-mic' },
];
// previous : anciennes descriptions d'un gage par défaut, remplacées au démarrage si l'orga ne les a pas modifiées
// renamedFrom : anciens noms d'un gage par défaut : renommé dans les bases existantes au lieu d'être ajouté en double
// Bases créées avant cette liste : les 4 premiers gages y avaient déjà été ajoutés
if (!db.seededForfeits) db.seededForfeits = db.forfeits ? DEFAULT_FORFEITS.slice(0, 4).map((f) => f.name) : [];
if (!db.forfeits) db.forfeits = [];
let forfeitsChanged = false;
for (const { previous = [], renamedFrom = [], ...f } of DEFAULT_FORFEITS) {
  const oldName = renamedFrom.find((n) => db.seededForfeits.includes(n));
  if (!db.seededForfeits.includes(f.name) && oldName) {
    const old = db.forfeits.find((x) => x.name === oldName);
    if (old) old.name = f.name; // supprimé par l'orga : il ne revient pas
    db.seededForfeits.push(f.name);
    forfeitsChanged = true;
  }
  if (!db.seededForfeits.includes(f.name)) {
    db.forfeits.push({ id: crypto.randomBytes(8).toString('hex'), ...f });
    db.seededForfeits.push(f.name);
    forfeitsChanged = true;
  }
  const existing = db.forfeits.find((x) => x.name === f.name && previous.includes(x.description));
  if (existing) { existing.description = f.description; forfeitsChanged = true; }
}
// Notif fantôme : jouée par le site (web/ghost.js) et plus par le launcher, pour changer les sons sans refaire le .exe
for (const f of db.forfeits) if (f.action === 'ghost-notif') { f.action = 'ghost-sounds'; forfeitsChanged = true; }
const DODO = 'Dodo bruyant';
for (const f of db.forfeits) if (f.name === DODO && f.daily === undefined) { f.daily = true; forfeitsChanged = true; }
if (forfeitsChanged) saveDb();
if (!db.inflictions) db.inflictions = [];
// Gage « daily » : vendu une fois par jour (de 00 h à 00 h, heure de la LAN), tous joueurs confondus, et jamais le dimanche :
// la LAN se termine le soir. Un gage annulé par l'orga le remet en vente. Renvoie la raison affichée sur le site, ou null.
const dayOf = (at) => new Date(at).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
const weekdayOf = (at) => new Date(at).toLocaleDateString('fr-FR', { timeZone: TIME_ZONE, weekday: 'long' });
function forfeitLock(f, now = Date.now()) {
  if (!f.daily) return null;
  if (weekdayOf(now) === 'dimanche') return 'Pas en vente le dimanche';
  if (!db.inflictions.some((i) => i.forfeitId === f.id && dayOf(i.at) === dayOf(now))) return null;
  const next = weekdayOf(now + 24 * 3600000);
  return next === 'dimanche' ? "Déjà pris, c'était le dernier" : `Déjà pris, de retour ${next} à 00 h`;
}
// Qui dort avec Emilien ce soir (écran de la salle) : la victime du « Dodo bruyant » du jour, encore affichée la nuit jusqu'à 8 h.
// Un autre acheté entre-temps, après minuit, est pour le soir suivant : il s'affiche à partir de 8 h.
function dodoTonight() {
  const now = Date.now();
  const victimOf = (day) => db.inflictions.findLast((i) => i.name === DODO && !i.blocked && dayOf(i.at) === dayOf(day) && Date.parse(i.at) + GAGE_NEWS.delay <= now)?.toId;
  return (bonusModule.hourIn(TIME_ZONE, new Date(now)) < 8 && victimOf(now - 24 * 3600000)) || victimOf(now) || null;
}
const shopForfeits = () => db.forfeits.map((f) => ({ ...f, price: priceOf(f), lock: forfeitLock(f) }));
// Happy hour : l'orga la lance depuis l'admin, tous les gages sont moins chers pendant quelques minutes
const HAPPY = { discount: 0.2, minutes: 10 };
if (!db.happyHour) db.happyHour = { until: 0, startedAt: 0 };
const happyActive = () => Date.now() < db.happyHour.until;
const priceOf = (f) => (happyActive() ? Math.ceil(f.cost * (1 - HAPPY.discount)) : f.cost);
const happyState = () => ({ active: happyActive(), until: db.happyHour.until, startedAt: db.happyHour.startedAt, discount: HAPPY.discount });
// Bonus / malus de points donnés à la main par l'orga (avec une raison)
if (!db.adjustments) db.adjustments = [];
// XP : temps de jeu envoyé par le launcher (1 XP par minute de jeu active)
if (!db.playtime) db.playtime = {};

// ---------- XP et niveaux ----------
// Équilibrage : 60 XP/h. Passer du niveau n à n+1 coûte base + step × n XP (25 + 9n)
// (≈ niv. 2 en 35 min, niv. 5 en 3 h 20, niv. 10 en 11 h, niv. 15 en 23 h).
// Chaque niveau rapporte des points ajoutés au compteur, plus un bonus tous les 5 niveaux.
// Repères (avec les 100 pts de départ, sans rien dépenser) : ≈ 240 pts après 4 h de jeu, 610 sur un week-end normal (16 h).
const XP = {
  perTick: 1,           // XP par minute de jeu
  tickMinMs: 50000,     // au plus 1 minute créditée toutes les 50 s par joueur
  base: 25,
  step: 9,
  pointsPerLevel: 20,
  milestoneEvery: 5,
  milestoneBonus: 40,
};

function levelInfo(xp) {
  let level = 1;
  let rest = xp;
  let need = XP.base + XP.step * level;
  while (rest >= need) {
    rest -= need;
    level += 1;
    need = XP.base + XP.step * level;
  }
  return { level, xpInLevel: rest, xpForNext: need };
}

const levelPoints = (level) => (level - 1) * XP.pointsPerLevel + Math.floor(level / XP.milestoneEvery) * XP.milestoneBonus;

function saveDb() {
  if (storage.REMOTE) return storage.markDirty(); // enregistré par storage.js avant la réponse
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
    const game = { autoInstall: false, ...g }; // les jeux se téléchargent au clic (autoInstall: true = automatique)
    if (g.type === 'lan' && g.download) {
      game.available = true; // zip hébergé en ligne (Drive, Dropbox…), téléchargé par le launcher
    } else if (g.type === 'lan') {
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
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  if (storage.REMOTE) {
    storage.putImage(`avatars/${id}`, `image/${m[1]}`, buf);
    return `/avatars/${id}.${ext}?v=${Date.now()}`;
  }
  for (const f of fs.readdirSync(AVATAR_DIR)) {
    if (f.startsWith(id + '.')) fs.unlinkSync(path.join(AVATAR_DIR, f));
  }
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
  const play = db.playtime[p.id] || { xp: 0, minutes: 0 };
  const lvl = levelInfo(play.xp);
  const lvlPoints = levelPoints(lvl.level);
  // Tickets ruby à défi gagnés : prix × win (le prix reste compté dans spent)
  const ticketWins = db.ticketPurchases.filter((u) => u.profileId === p.id && u.won).reduce((sum, u) => sum + u.cost * u.win, 0);
  const earned = bonusModule.START_POINTS + trophyPoints + bonus + lvlPoints + ticketWins;
  // Les gages et les tickets d'or achetés sont retirés des points (un ticket remboursé ne compte plus)
  const spent = db.inflictions.filter((i) => i.fromId === p.id).reduce((sum, i) => sum + i.cost, 0)
    + db.ticketPurchases.filter((u) => u.profileId === p.id && !u.refunded).reduce((sum, u) => sum + u.cost, 0);
  // Casino : gain net de toutes les parties (négatif si le joueur a perdu), voir casino.js
  const casino = casinoNet(db, p.id);
  // Dons entre joueurs : reçu − donné (voir bonus.js)
  const gifts = bonusModule.giftsNet(db, p.id);
  const points = earned - spent + casino + gifts; // le porte-monnaie : ce qu'il lui reste à dépenser
  // Classement : tout ce qui est rentré, dépenses non comptées. Casino = gain net s'il est positif (compter chaque gain brut
  // ferait monter à l'infini en misant en boucle) ; les dons n'y sont pas (deux potes pourraient se renvoyer les mêmes points).
  const total = earned + Math.max(0, casino);
  // balance = points (gardé pour compatibilité)
  return {
    ...p, points, total, balance: points, earned, spent, casino, gifts, bonus, trophyIds: awards.map((a) => a.trophyId),
    xp: play.xp, minutesPlayed: play.minutes, ...lvl, levelPoints: lvlPoints,
    playing: bonusModule.playingOf(play), // { game, since } si le launcher a signalé un jeu il y a moins de 2 min 30
    nextLevelPoints: levelPoints(lvl.level + 1) - lvlPoints,
    // Tickets à effet en cours : double XP (jusqu'à quand), boucliers et Uno Reverse en réserve
    doubleXpUntil: play.doubleUntil > Date.now() ? play.doubleUntil : 0,
    shields: activeCharges(p.id, 'shield').length,
    reverses: activeCharges(p.id, 'reverse').length,
  };
}

// Tickets « Bouclier » / « Uno Reverse » achetés et pas encore déclenchés
function activeCharges(profileId, effect) {
  return db.ticketPurchases.filter((u) => u.profileId === profileId && u.effect === effect && !u.used && !u.refunded);
}

function findProfile(id) {
  const p = db.profiles.find((p) => p.id === id);
  if (!p) throw new HttpError(404, 'Profil introuvable');
  return p;
}

// ---------- Trophées automatiques ----------
// Décernés tout seuls dès que la condition est remplie (vérifié après chaque événement + chaque minute).
// first : un seul gagnant pour toute la LAN (« la course », hors platine).
// Grades (tier) : bronze / silver (argent) / gold (or) / platinum, points fixés par TROPHY_TIERS.
// core : compte pour le platine (« Platine » = avoir tous les trophées core). Hors platine : la course,
// les « Accro à <jeu> », les secrets et les trophées créés par l'orga.
const TROPHY_TIERS = { bronze: 5, silver: 15, gold: 30, platinum: 75 };
const TIER_NAMES = Object.keys(TROPHY_TIERS);
// Grade d'un trophée (les trophées créés avant les grades : déduit de ses points)
const tierOf = (t) => (TIER_NAMES.includes(t.tier) ? t.tier : (t.points || 0) <= 10 ? 'bronze' : (t.points || 0) <= 20 ? 'silver' : 'gold');
const graded = (tier, list) => list.map((t) => ({ ...t, tier, points: TROPHY_TIERS[tier] }));
const DEFAULT_TROPHIES = [
  // 🥉 Bronze : tout le monde les aura
  ...graded('bronze', [
    { icon: '🩸', name: 'Premier gage', description: 'Infliger ton premier gage.', auto: 'gages-given-1', core: true },
    { icon: '🎯', name: 'Baptême', description: 'Recevoir ton premier gage.', auto: 'gages-received-1', core: true },
    { icon: '🎮', name: 'Échauffement', description: '1 h de jeu.', auto: 'playtime-1h', core: true },
    { icon: '🎟️', name: 'Premier achat', description: 'Acheter ton premier ticket.', auto: 'tickets-1', core: true },
    { icon: '🎰', name: 'Mise de départ', description: 'Jouer une partie au casino.', auto: 'casino-1', core: true },
    { icon: '🧭', name: 'Touche-à-tout', description: 'Jouer à 3 jeux différents (15 min chacun).', auto: 'games-3', core: true },
  ]),
  // 🥈 Argent : il faut s'investir un peu
  ...graded('silver', [
    { icon: '😈', name: 'Bourreau', description: 'Infliger 5 gages.', auto: 'gages-given-5', core: true },
    { icon: '🥴', name: 'Souffre-douleur', description: 'Recevoir 5 gages.', auto: 'gages-received-5', core: true },
    { icon: '⭐', name: 'Niveau 5', description: 'Atteindre le niveau 5 (environ 3 h de jeu).', auto: 'level-5', core: true },
    { icon: '🦉', name: 'Nuit blanche', description: 'Jouer 30 min entre 3 h et 6 h du matin.', auto: 'night-owl', core: true },
    { icon: '🛒', name: 'Client fidèle', description: 'Acheter 3 tickets.', auto: 'tickets-3', core: true },
    { icon: '🎲', name: 'Flambeur', description: 'Jouer 10 parties au casino.', auto: 'casino-10', core: true },
  ]),
  // 🥇 Or : les vrais
  ...graded('gold', [
    { icon: '⛓️', name: 'Tortionnaire', description: 'Infliger 12 gages.', auto: 'gages-given-12', core: true },
    { icon: '🌟', name: 'Niveau 10', description: 'Atteindre le niveau 10 (environ 10 h 30 de jeu).', auto: 'level-10', core: true },
    { icon: '📚', name: 'Collectionneur', description: 'Jouer 1 h à 5 jeux différents.', auto: 'games-5x1h', core: true },
    { icon: '🧟', name: 'Insomniaque', description: 'Jouer 2 h entre 3 h et 6 h du matin.', auto: 'night-2h', core: true },
  ]),
  // 🏁 La course : un seul gagnant pour toute la LAN, hors platine
  ...graded('gold', [
    { icon: '🥇', name: 'Premier sang', description: 'Infliger le tout premier gage de la LAN.', auto: 'first-gage', course: true },
    { icon: '🏃', name: 'Premier niveau 5', description: 'Être le premier à atteindre le niveau 5.', auto: 'first-level-5', course: true },
  ]),
  // Succès secrets (« ??? » sur le site tant qu'on ne les a pas) : voir bonus.js (grade déjà fixé)
  ...bonusModule.SECRET_TROPHIES.map((t) => ({ ...t, points: TROPHY_TIERS[t.tier] })),
  // 💎 Platine : en dernier, pour être vérifié après les autres
  ...graded('platinum', [
    { icon: '💎', name: 'Platine', description: 'Avoir tous les trophées bronze, argent et or (hors course et secrets).', auto: 'platinum' },
  ]),
];
// Anciens trophées par défaut retirés de la liste (supprimés une seule fois des bases existantes)
const RETIRED_TROPHIES = ['playtime-10h'];

function stats(p) {
  const play = db.playtime[p.id] || {};
  const games = play.games || {};
  const core = db.trophies.filter((t) => t.core);
  return {
    level: levelInfo(play.xp || 0).level,
    minutes: play.minutes || 0,
    games,
    played15: Object.values(games).filter((m) => m >= 15).length, // jeux joués au moins 15 min
    played60: Object.values(games).filter((m) => m >= 60).length, // jeux joués au moins 1 h
    night: play.nightMinutes || 0,
    // les gages / tickets gagnés à la roue du casino (casino: true) ne comptent pas comme « infligés » / « achetés »
    given: db.inflictions.filter((i) => i.fromId === p.id && !i.reversedBy && !i.casino).length,
    received: db.inflictions.filter((i) => i.toId === p.id && !i.blocked).length,
    tickets: db.ticketPurchases.filter((u) => u.profileId === p.id && !u.refunded && !u.casino).length,
    // parties de casino (la roulette forcée du perdant d'un happening ne compte pas)
    casino: (db.casino || []).filter((c) => c.profileId === p.id && !c.detail?.happening).length,
    // platine : trophées « core » obtenus / à obtenir
    core: core.filter((t) => db.awards.some((a) => a.trophyId === t.id && a.profileId === p.id)).length,
    coreTotal: core.length,
    secret: bonusModule.secretStats(db, p.id), // succès secrets (bonus.js)
  };
}

const AUTO_RULES = {
  'gages-given-1': { test: (s) => s.given >= 1 },
  'gages-received-1': { test: (s) => s.received >= 1 },
  'playtime-1h': { test: (s) => s.minutes >= 60 },
  'tickets-1': { test: (s) => s.tickets >= 1 },
  'casino-1': { test: (s) => s.casino >= 1 },
  'games-3': { test: (s) => s.played15 >= 3 },
  'gages-given-5': { test: (s) => s.given >= 5 },
  'gages-received-5': { test: (s) => s.received >= 5 },
  'level-5': { test: (s) => s.level >= 5 },
  'night-owl': { test: (s) => s.night >= 30 },
  'tickets-3': { test: (s) => s.tickets >= 3 },
  'casino-10': { test: (s) => s.casino >= 10 },
  'gages-given-12': { test: (s) => s.given >= 12 },
  'level-10': { test: (s) => s.level >= 10 },
  'games-5x1h': { test: (s) => s.played60 >= 5 },
  'night-2h': { test: (s) => s.night >= 120 },
  'first-gage': { first: true, test: (s) => s.given >= 1 },
  'first-level-5': { first: true, test: (s) => s.level >= 5 },
  'platinum': { test: (s) => s.coreTotal > 0 && s.core >= s.coreTotal },
  ...bonusModule.SECRET_RULES,
};

if (!db.trophies) db.trophies = [];
if (!db.awards) db.awards = [];
if (!db.autoSkip) db.autoSkip = [];
if (!db.seededTrophies) db.seededTrophies = [];
{
  let changed = false;
  // Grades (une seule fois) : les trophées par défaut déjà dans la base prennent leur nouveau nom, grade et points,
  // les anciens retirés de la liste disparaissent (avec leurs attributions)
  if ((db.trophyGrades || 0) < 1) {
    const byAuto = Object.fromEntries(DEFAULT_TROPHIES.map((t) => [t.auto, t]));
    const retired = db.trophies.filter((t) => RETIRED_TROPHIES.includes(t.auto)).map((t) => t.id);
    db.trophies = db.trophies.filter((t) => !retired.includes(t.id));
    db.awards = db.awards.filter((a) => !retired.includes(a.trophyId));
    db.autoSkip = db.autoSkip.filter((x) => !retired.includes(x.trophyId));
    for (const t of db.trophies) {
      const def = byAuto[t.auto];
      if (def) Object.assign(t, def);
      else if (t.auto && t.auto.startsWith('game:')) Object.assign(t, { tier: 'silver', points: TROPHY_TIERS.silver });
    }
    db.trophyGrades = 1;
    changed = true;
  }
  const fresh = DEFAULT_TROPHIES.filter((t) => !db.seededTrophies.includes(t.auto));
  for (const t of fresh) {
    db.trophies.push({ id: crypto.randomBytes(8).toString('hex'), category: 'auto', game: '', ...t });
    db.seededTrophies.push(t.auto);
  }
  if (fresh.length || changed) saveDb();
}

// Trophées par jeu : « Accro à <jeu> » (3 h de jeu dessus), créés tout seuls pour chaque jeu dont le temps
// de jeu est mesuré (champ « process » de games.json). Un trophée supprimé dans l'admin ne revient pas.
const GAME_TROPHY = { minutes: 180, points: TROPHY_TIERS.silver, tier: 'silver' };
if (!db.seededGameTrophies) db.seededGameTrophies = [];
function seedGameTrophies() {
  if (!db.seededGameTrophies) db.seededGameTrophies = []; // en ligne, la base peut être rechargée depuis Redis
  let added = false;
  const games = loadGames();
  // Jeu retiré de la liste : son trophée « Accro à X » part avec lui, sauf si quelqu'un l'a déjà gagné
  const gone = db.trophies.filter((t) => t.auto?.startsWith('game:') && !games.some((g) => `game:${g.id}` === t.auto) && !db.awards.some((a) => a.trophyId === t.id));
  if (games.length && gone.length) {
    db.trophies = db.trophies.filter((t) => !gone.includes(t));
    db.seededGameTrophies = db.seededGameTrophies.filter((id) => !gone.some((t) => t.auto === `game:${id}`)); // il reviendra si le jeu revient
    added = true;
  }
  for (const g of games) {
    if (!g.process || !g.process.length || db.seededGameTrophies.includes(g.id)) continue;
    db.trophies.push({ id: newId(), icon: '🎮', name: `Accro à ${g.name}`, description: `Jouer ${GAME_TROPHY.minutes / 60} h à ${g.name}.`,
      points: GAME_TROPHY.points, tier: GAME_TROPHY.tier, category: 'auto', game: g.id, auto: `game:${g.id}` });
    db.seededGameTrophies.push(g.id);
    added = true;
  }
  return added;
}
const ruleFor = (auto) => {
  if (!auto) return null;
  if (auto.startsWith('game:')) { const id = auto.slice(5); return { test: (s) => (s.games[id] || 0) >= GAME_TROPHY.minutes }; }
  return AUTO_RULES[auto];
};

function checkAutoTrophies() {
  let changed = seedGameTrophies();
  for (const t of db.trophies) {
    const rule = ruleFor(t.auto);
    if (!rule) continue;
    const holders = db.awards.filter((a) => a.trophyId === t.id);
    if (rule.first && holders.length) continue;
    for (const p of db.profiles) {
      if (holders.some((a) => a.profileId === p.id)) continue;
      if (db.autoSkip.some((x) => x.trophyId === t.id && x.profileId === p.id)) continue;
      if (!rule.test(stats(p))) continue;
      db.awards.push({ id: newId(), trophyId: t.id, profileId: p.id, note: 'automatique', at: new Date().toISOString() });
      console.log(`🏆 ${p.name} débloque « ${t.name} » (automatique)`);
      changed = true;
      if (rule.first) break;
    }
  }
  if (changed) saveDb();
}
checkAutoTrophies();
// En ligne, pas de minuteur : les trophées sont vérifiés après chaque événement (XP, achats, casino…)
if (require.main === module) setInterval(checkAutoTrophies, 60000);

// ---------- Serveur HTTP ----------
const app = express();
app.use(express.json({ limit: '3mb' }));

app.use('/covers', express.static(COVERS_DIR));
if (storage.REMOTE) {
  // Avatars et fonds d'écran rangés dans Redis : /avatars/<id>.<ext> → image « avatars/<id> »
  for (const kind of ['avatars', 'wallpapers']) {
    app.get(`/${kind}/:file`, async (req, res, next) => {
      try {
        const img = await storage.getImage(`${kind}/${path.parse(req.params.file).name}`);
        if (!img) return res.status(404).end();
        res.set('cache-control', 'public, max-age=86400, s-maxage=86400').type(img.type).send(img.buf);
      } catch (err) { next(err); }
    });
  }
} else {
  app.use('/avatars', express.static(AVATAR_DIR));
  app.use('/wallpapers', express.static(WALLPAPER_DIR));
}
app.use('/admin', express.static(path.join(ROOT, 'public')));
app.use('/', express.static(path.join(ROOT, 'web')));

// En ligne : base rechargée / verrouillée / enregistrée autour de chaque requête (voir storage.js)
app.use('/api', storage.middleware());

// ---------- Avant-première : tout caché sauf les jeux jusqu'au dévoilement du jour J (voir reveal.js) ----------
// Monté avant les autres routes : c'est lui qui bloque ce qui n'est pas encore dévoilé.
const revealApi = revealModule(app, { db, saveDb, HttpError, newId, requireAdmin, isAdmin: (req) => isAdmin(req) });

// Gage « Boîte à memes » : sons de web/sons/banque/, joués au hasard par le launcher de la victime (web/soundbank.html)
const SOUND_BANK_DIR = path.join(ROOT, 'web', 'sons', 'banque');
app.get('/api/sound-bank', (req, res) => {
  let files = [];
  try { files = fs.readdirSync(SOUND_BANK_DIR).filter((f) => /\.(mp3|wav|ogg|m4a|webm)$/i.test(f)).sort(); } catch {}
  res.json({ sounds: files.map((f) => 'sons/banque/' + encodeURIComponent(f)) });
});

// now / revealAt : la cinématique du dévoilement se cale sur l'horloge du serveur (web/reveal-fx.js) et finit par le
// programme du week-end (envoyé seulement une fois le dévoilement lancé)
app.get('/api/info', (req, res) => res.json({ name: config.lanName, dates: config.dates || '', now: Date.now(), revealAt: revealApi.at(),
  ...(revealApi.at() ? { program: programApi.days() } : {}) }));

// Version du site = empreinte des fichiers de web/ (sans les sons) : quand elle change, les launchers ouverts rechargent la
// page (web/update.js). En ligne les fichiers ne bougent pas : calculée une fois ; en local, revue toutes les 10 s.
const WEB_DIR = path.join(ROOT, 'web');
const web = { version: null, at: 0 };
function webVersion() {
  if (web.at && (ONLINE || Date.now() - web.at < 10000)) return web.version;
  web.at = Date.now();
  try {
    const hash = crypto.createHash('sha1');
    const files = fs.readdirSync(WEB_DIR, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort();
    for (const name of files) hash.update(name).update(fs.readFileSync(path.join(WEB_DIR, name)));
    web.version = hash.digest('hex').slice(0, 12);
  } catch {} // fichier en cours d'écriture : on garde la version connue
  return web.version;
}

// Tout l'état en une requête (site et launcher le demandent toutes les 15 s : 1 requête au lieu de 6)
app.get('/api/state', (req, res) => {
  if (req.teaser) return res.json({ ...revealApi.teaserState(req, loadGames()), web: webVersion() });
  const profiles = db.profiles.map(publicProfile);
  const profileId = req.query.profileId ? String(req.query.profileId) : null;
  res.json({
    games: loadGames(), profiles,
    trophies: db.trophies, awards: db.awards,
    rewards: db.rewards, purchases: db.ticketPurchases, startPoints: bonusModule.START_POINTS,
    forfeits: shopForfeits(), inflictions: db.inflictions, happyHour: happyState(),
    adjustments: db.adjustments,
    // Le Boss (1er du classement) et les bonus du joueur (bonus.js, casino.js) : toujours dans la même requête
    boss: { id: bonusModule.bossId(profiles), discount: bonusModule.BOSS.discount },
    bonus: bonusApi ? { ...bonusApi.stateFor(profileId), casino: casinoApi.lite(profileId) } : null,
    // Happenings (happening.js) : annonces à afficher à l'heure du serveur (now = son horloge, pour se caler dessus)
    // + le programme du week-end (program.js), affiché par le même canal
    happening: happeningApi ? withProgram(happeningApi.stateFor()) : null, now: Date.now(),
    reveal: revealApi.view(req), web: webVersion(),
  });
});

app.get('/api/games', (req, res) => res.json(loadGames()));

// Téléchargement des archives (gère la reprise via l'en-tête Range)
app.get('/files/:archive', (req, res, next) => {
  const name = path.basename(req.params.archive);
  const known = loadGames().some((g) => g.type === 'lan' && g.archive && path.basename(g.archive) === name);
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

// Plusieurs mots de passe admin possibles (un par orga), séparés par des virgules dans ADMIN_PASSWORD / adminPassword
const adminPasswords = () => String(config.adminPassword || '').split(',').map((s) => s.trim()).filter(Boolean);
const isAdmin = (req) => adminPasswords().includes(req.get('x-admin-password') || '');

function requireAdmin(req, res, next) {
  if (!adminPasswords().length) return next(new HttpError(401, "Admin désactivé : ajoute la variable ADMIN_PASSWORD au projet Vercel"));
  if (!isAdmin(req)) return next(new HttpError(401, 'Mot de passe admin incorrect'));
  next();
}

app.post('/api/admin/check', requireAdmin, (req, res) => res.json({ ok: true }));

app.post('/api/trophies', requireAdmin, (req, res) => {
  const { name, description = '', icon = '🏆', category = 'jeu', game = '' } = req.body;
  // Grade choisi dans l'admin (bronze / argent / or) : il fixe les points, sauf si l'orga en donne d'autres
  const tier = ['bronze', 'silver', 'gold'].includes(req.body.tier) ? req.body.tier : 'silver';
  const points = req.body.points === undefined || req.body.points === '' ? TROPHY_TIERS[tier] : req.body.points;
  if (!String(name || '').trim()) throw new HttpError(400, 'Nom du trophée manquant');
  const trophy = {
    id: newId(),
    name: String(name).trim(),
    description: String(description),
    icon: String(icon || '🏆'),
    points: Number(points) || 0,
    tier,
    category: ['irl', 'auto'].includes(category) ? category : 'jeu',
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
  const award = db.awards.find((a) => a.id === req.params.id);
  const trophy = award && db.trophies.find((t) => t.id === award.trophyId);
  // Trophée automatique retiré par l'orga : il ne sera pas redonné tout seul à ce joueur
  if (trophy && trophy.auto) db.autoSkip.push({ trophyId: trophy.id, profileId: award.profileId });
  db.awards = db.awards.filter((a) => a.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

// ---------- XP : minutes de jeu envoyées par le launcher ----------
// Le launcher appelle cette route une fois par minute quand un jeu de la LAN tourne et que le joueur
// n'est pas AFK. Au plus une minute créditée toutes les 50 s par joueur (deux launchers ne comptent pas double).
app.post('/api/xp/tick', (req, res) => {
  const profile = findProfile(req.body.profileId);
  const game = loadGames().find((g) => g.id === req.body.game);
  const play = db.playtime[profile.id] || (db.playtime[profile.id] = { xp: 0, minutes: 0, games: {}, lastTick: 0 });
  const now = Date.now();
  if (now - play.lastTick < XP.tickMinMs) return res.status(429).json({ error: 'Trop tôt' });
  play.lastTick = now;
  // Qui joue à quoi : jeu en cours (la session continue si le même jeu a déjà été signalé il y a moins de 3 min)
  if (game) {
    const cur = play.current;
    const same = cur && cur.game === game.id && now - cur.at < 180000;
    play.current = { game: game.id, since: same ? cur.since : now - 60000, at: now };
  }
  // ticket « Double XP » et heure de nuit (2 h - 6 h, voir bonus.js) : cumulables
  play.xp += XP.perTick * (play.doubleUntil > now ? 2 : 1) * (bonusModule.isNight(new Date(now)) ? bonusModule.NIGHT.xpMult : 1);
  play.minutes += 1;
  const hour = bonusModule.hourIn(TIME_ZONE, now); // (format() en français donne « 03 h » : Number() renvoyait NaN)
  if (hour >= 3 && hour < 6) play.nightMinutes = (play.nightMinutes || 0) + 1; // trophée « Nuit blanche »
  if (game) play.games[game.id] = (play.games[game.id] || 0) + 1;
  saveDb();
  checkAutoTrophies();
  const { level, xp, levelPoints: pts } = publicProfile(profile);
  res.json({ xp, level, levelPoints: pts });
});

app.get('/api/xp/config', (req, res) => res.json(XP));

// L'orga ajoute ou retire de l'XP à la main (correction, bonus, ou pour tester la barre)
app.post('/api/admin/xp', requireAdmin, (req, res) => {
  const profile = findProfile(req.body.profileId);
  const delta = Math.round(Number(req.body.delta) || 0);
  if (!delta) throw new HttpError(400, "Indique une quantité d'XP (ex. 100 ou -50)");
  const play = db.playtime[profile.id] || (db.playtime[profile.id] = { xp: 0, minutes: 0, games: {}, lastTick: 0 });
  play.xp = Math.max(0, play.xp + delta);
  saveDb();
  checkAutoTrophies();
  console.log(`✨ ${profile.name} : ${delta > 0 ? '+' : ''}${delta} XP (total ${play.xp})`);
  res.json(publicProfile(profile));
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

// ---------- Tickets d'or ----------
app.get('/api/rewards', (req, res) => res.json({ rewards: db.rewards, purchases: db.ticketPurchases }));

app.post('/api/rewards', requireAdmin, (req, res) => {
  const { name, description = '' } = req.body;
  if (!String(name || '').trim()) throw new HttpError(400, 'Nom du ticket manquant');
  const reward = {
    id: newId(),
    name: String(name).trim(),
    description: String(description),
    cost: Math.max(1, Math.round(Number(req.body.cost) || 0)),
  };
  db.rewards.push(reward);
  saveDb();
  res.status(201).json(reward);
});

// Changer l'heure d'ouverture d'un ticket (unlockAt), ou l'ouvrir tout de suite (null)
app.put('/api/rewards/:id', requireAdmin, (req, res) => {
  const reward = db.rewards.find((r) => r.id === req.params.id);
  if (!reward) throw new HttpError(404, 'Ticket introuvable');
  const at = req.body.unlockAt;
  if (at === null) delete reward.unlockAt;
  else if (typeof at === 'string' && !Number.isNaN(Date.parse(at))) reward.unlockAt = new Date(at).toISOString();
  else throw new HttpError(400, "Heure d'ouverture invalide");
  saveDb();
  res.json(reward);
});

// Retirer un ticket de la vente : les tickets déjà achetés restent valables
app.delete('/api/rewards/:id', requireAdmin, (req, res) => {
  db.rewards = db.rewards.filter((r) => r.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.post('/api/rewards/:id/buy', (req, res) => {
  const reward = db.rewards.find((r) => r.id === req.params.id);
  if (!reward) throw new HttpError(404, "Ce ticket n'est plus en vente");
  const profile = findProfile(req.body.profileId);
  if (reward.unlockAt && Date.now() < Date.parse(reward.unlockAt)) {
    const when = new Date(reward.unlockAt).toLocaleString('fr-FR', { timeZone: TIME_ZONE, weekday: 'long', hour: '2-digit', minute: '2-digit' });
    throw new HttpError(409, `Patience : ce ticket se débloque ${when}`);
  }
  const { points, gifts } = publicProfile(profile);
  const sold = db.ticketPurchases.filter((u) => u.rewardId === reward.id && !u.refunded);
  if (reward.max && sold.length >= reward.max) throw new HttpError(409, 'Trop tard : ce ticket est déjà vendu');
  if (reward.perPlayer && sold.filter((u) => u.profileId === profile.id).length >= reward.perPlayer) throw new HttpError(409, 'Tu as déjà tenté ce défi : un seul essai par joueur');
  const ownPoints = points - Math.max(0, gifts);
  if (reward.diamond && points >= reward.cost && ownPoints < reward.cost) throw new HttpError(409, `Le ticket diamant se mérite : les dons ne comptent pas, il te manque ${reward.cost - ownPoints} pts à toi`);
  if (points < reward.cost) throw new HttpError(409, `Pas assez de points : il te manque ${reward.cost - points} pts`);
  // Nom et prix copiés dans l'achat : le ticket reste valable même si l'orga le retire de la vente
  const purchase = {
    id: newId(), rewardId: reward.id, name: reward.name, cost: reward.cost,
    profileId: profile.id, used: false, refunded: false, at: new Date().toISOString(),
  };
  if (reward.effect) purchase.effect = reward.effect;
  if (reward.ruby) Object.assign(purchase, { ruby: true, person: reward.person, ...(reward.win ? { win: reward.win } : {}) });
  if (reward.diamond) purchase.diamond = true;
  // Double XP : appliqué tout de suite (3 h, cumulable) ; Bouclier / Uno Reverse : en réserve jusqu'au prochain gage
  if (reward.effect === 'double-xp') {
    const play = db.playtime[profile.id] || (db.playtime[profile.id] = { xp: 0, minutes: 0, games: {}, lastTick: 0 });
    play.doubleUntil = Math.max(Date.now(), play.doubleUntil || 0) + bonusModule.DOUBLE_XP_HOURS * 3600000;
    purchase.used = true;
  }
  db.ticketPurchases.push(purchase);
  saveDb();
  checkAutoTrophies();
  console.log(`🎫 ${profile.name} achète « ${reward.name} »`);
  res.status(201).json({ purchase, points: points - reward.cost });
});

// L'orga marque un ticket acheté comme utilisé, et/ou le rembourse.
// Ticket ruby à défi : won = gagné (l'acheteur récupère prix × win) ; perdu = utilisé sans won.
app.post('/api/ticket-purchases/:id', requireAdmin, (req, res) => {
  const purchase = db.ticketPurchases.find((u) => u.id === req.params.id);
  if (!purchase) throw new HttpError(404, 'Ticket introuvable');
  if (req.body.used !== undefined) purchase.used = !!req.body.used;
  if (req.body.refunded !== undefined) purchase.refunded = !!req.body.refunded;
  if (purchase.win) {
    if (req.body.won) Object.assign(purchase, { won: true, used: true, refunded: false });
    else if (req.body.won !== undefined || !purchase.used || purchase.refunded) purchase.won = false; // jamais gagné ET remboursé
  }
  saveDb();
  checkAutoTrophies(); // succès secret « Tout ou rien » (défi ruby gagné)
  res.json(purchase);
});

// ---------- Gages ----------
// Un joueur dépense ses points (retirés de son score) pour infliger un gage à un autre joueur.
// Le gage est copié dans l'achat : il reste affiché même si l'orga le retire ensuite de la boutique.
app.get('/api/forfeits', (req, res) => res.json({
  forfeits: shopForfeits(), inflictions: db.inflictions, happyHour: happyState(),
  boss: { id: bonusModule.bossId(db.profiles.map(publicProfile)), discount: bonusModule.BOSS.discount },
}));

app.get('/api/happy-hour', (req, res) => res.json(happyState()));

app.post('/api/admin/happy-hour', requireAdmin, (req, res) => {
  const now = Date.now();
  db.happyHour = req.body.start === false ? { until: 0, startedAt: 0 } : { until: now + HAPPY.minutes * 60000, startedAt: now };
  saveDb();
  console.log(req.body.start === false ? '🍻 Happy hour arrêtée' : `🍻 Happy hour : gages à -${HAPPY.discount * 100} % pendant ${HAPPY.minutes} min`);
  res.json(happyState());
});

// Image du gage « Fond d'écran piégé » (envoyée par l'acheteur, déjà réduite par le site)
function saveWallpaper(id, dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new HttpError(400, "Choisis une image pour le fond d'écran (png, jpg ou webp)");
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 4 * 1024 * 1024) throw new HttpError(400, 'Image trop lourde (4 Mo max)');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  if (storage.REMOTE) storage.putImage(`wallpapers/${id}`, `image/${m[1]}`, buf);
  else fs.writeFileSync(path.join(WALLPAPER_DIR, `${id}.${ext}`), buf);
  return `/wallpapers/${id}.${ext}`;
}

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
  const lock = forfeitLock(forfeit);
  if (lock) throw new HttpError(409, `${forfeit.name} : ${lock.toLowerCase()}`);
  const from = findProfile(req.body.fromId);
  const to = findProfile(req.body.toId);
  if (from.id === to.id) throw new HttpError(400, "Tu ne peux pas t'infliger un gage à toi-même");
  if (forfeit.notForOrga && to.orga) throw new HttpError(400, `Ce gage ne peut pas être infligé à un orga (${to.name})`);
  const { points: balance } = publicProfile(from);
  let cost = priceOf(forfeit); // -20 % pendant la happy hour
  // Le Boss (1er du classement) : les gages contre lui coûtent 30 % moins cher (cumulable avec la happy hour)
  if (to.id === bonusModule.bossId(db.profiles.map(publicProfile))) cost = Math.ceil(cost * (1 - bonusModule.BOSS.discount));
  if (balance < cost) throw new HttpError(409, `Pas assez de points : il te manque ${cost - balance} pts`);
  const infliction = {
    id: newId(), forfeitId: forfeit.id, icon: forfeit.icon, name: forfeit.name, description: forfeit.description,
    cost, fromId: from.id, toId: to.id, done: false, at: new Date().toISOString(),
  };
  if (forfeit.action) infliction.action = forfeit.action;
  if (forfeit.input === 'message') {
    const message = String(req.body.message || '').trim().slice(0, 140);
    if (!message) throw new HttpError(400, 'Écris le message à envoyer');
    infliction.message = message;
  }
  if (forfeit.input === 'image') infliction.image = saveWallpaper(infliction.id, req.body.image);

  // Protections de la cible : Uno Reverse (le gage repart chez l'envoyeur), sinon Bouclier (gage bloqué).
  // L'envoyeur paie dans tous les cas.
  let outcome = 'ok';
  const reverse = activeCharges(to.id, 'reverse')[0];
  const shield = activeCharges(to.id, 'shield')[0];
  if (reverse && !(forfeit.notForOrga && from.orga)) {
    reverse.used = true;
    infliction.toId = from.id;
    infliction.reversedBy = to.id;
    outcome = 'reversed';
    const senderShield = activeCharges(from.id, 'shield')[0]; // l'envoyeur peut encore se protéger avec un bouclier
    if (senderShield) { senderShield.used = true; infliction.blocked = true; outcome = 'reversed-blocked'; }
  } else if (shield) {
    shield.used = true;
    infliction.blocked = true;
    outcome = 'blocked';
  }
  db.inflictions.push(infliction);
  saveDb();
  checkAutoTrophies();
  console.log(`😈 ${from.name} inflige « ${forfeit.name} » à ${to.name}${outcome === 'ok' ? '' : ` (${outcome})`}`);
  res.status(201).json({ infliction, outcome, balance: balance - cost });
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

// ---------- Casino (roulette, machine à sous, blackjack, roue) : voir casino.js ----------
const casinoApi = casinoModule(app, { db, saveDb, publicProfile, findProfile, HttpError, newId, priceOf, forfeitLock, activeCharges, checkAutoTrophies, requireAdmin });
// ---------- Bonus (dons, équipes, Boss, heure de nuit, Killer, Wrapped) : voir bonus.js ----------
bonusModule.setTimeZone(TIME_ZONE); // heure de nuit à l'heure de la LAN (Vercel tourne en UTC)
const bonusApi = bonusModule(app, { db, saveDb, publicProfile, findProfile, HttpError, newId, requireAdmin, loadGames, checkAutoTrophies, lanName: config.lanName,
  adminOk: isAdmin });
// ---------- Happenings (défi avant une game, annoncé sur tous les écrans) : voir happening.js ----------
const happeningApi = happeningModule(app, { db, saveDb, publicProfile, findProfile, HttpError, newId, requireAdmin, loadGames, checkAutoTrophies });
// ---------- Programme du week-end (affiché quelques secondes sur tous les écrans) : voir program.js ----------
const programApi = programModule(app, { db, saveDb, HttpError, newId, requireAdmin, lanName: config.lanName });
const withProgram = (hp) => ({ ...hp, announces: [...(hp.announces || []), ...programApi.announces(), ...revealApi.announces(), ...gageAnnounces()] });

// ---------- « Maéva a envoyé La mouche à Alexis » : petit pop-up en bas à droite chez tous les joueurs ----------
// Même canal que les happenings (theme 'gage', rendu dans web/happening-fx.js) : marche avec les launchers déjà installés.
const GAGE_NEWS = {
  delay: 18000,  // le launcher de la victime applique le gage à sa prochaine interrogation (15 s max) : toujours l'effet AVANT le pop-up
  duration: 6000, gap: 800, // un seul à la fois : les gages rapprochés s'affichent l'un après l'autre
  expire: 20000, // raté depuis plus de 20 s : on ne le montre plus
  secret: ['fake-bsod', 'mute-mic', 'ghost-sounds'], // la victime n'est pas prévenue, sinon la blague tombe à l'eau (les autres si)
};
function gageAnnounces() {
  const now = Date.now(), list = [];
  let free = 0;
  for (const i of db.inflictions.slice(-100)) {
    const at = Date.parse(i.at);
    if (!(at > now - 10 * 60000)) continue;
    const revealAt = Math.max(at + GAGE_NEWS.delay, free);
    free = revealAt + GAGE_NEWS.duration + GAGE_NEWS.gap;
    if (now > revealAt + GAGE_NEWS.expire) continue;
    const who = (id) => { const p = db.profiles.find((x) => x.id === id); return { id, name: p ? p.name : '???' }; };
    // La victime ne le voit pas : pour les gages secrets (GAGE_NEWS.secret), et quand elle a déjà son propre pop-up
    // (gage IRL reçu, bouclier). Pareil pour celui dont l'Uno Reverse vient de renvoyer le gage.
    const skipTarget = GAGE_NEWS.secret.includes(i.action) || !i.action || !!i.blocked;
    list.push({ key: `gage:${i.id}`, theme: 'gage', revealAt, until: revealAt + GAGE_NEWS.expire, duration: GAGE_NEWS.duration,
      icon: i.icon, title: i.name, from: who(i.fromId), to: who(i.toId), by: i.reversedBy ? who(i.reversedBy) : null, blocked: !!i.blocked,
      target: i.toId, skipTarget, hide: [...(skipTarget ? [i.toId] : []), ...(i.reversedBy ? [i.reversedBy] : [])] });
  }
  return list;
}

// ---------- Qui est prêt ? (jeux installés par chaque joueur, pour l'admin) : voir ready.js ----------
readyModule(app, { db, saveDb, requireAdmin, findProfile, loadGames });
// ---------- Écran de la salle (télé / projecteur, web/ecran.html) : voir screen.js ----------
screenModule(app, { db, publicProfile, loadGames, happyState, bossId: bonusModule.bossId, isNight: bonusModule.isNight, happeningApi, programApi, revealApi,
  announces: () => withProgram(happeningApi.stateFor()).announces, gageNews: GAGE_NEWS, dodoTonight, info: { name: config.lanName, dates: config.dates || '' } });

// Admin, fiche joueur : remise à zéro / suppression d'un compte (accounts.js)
accountsModule(app, { db, saveDb, requireAdmin, findProfile, checkAutoTrophies, publicProfile,
  removeAvatar: (p) => { // en ligne, l'image reste dans Redis (plus aucun lien ne pointe dessus)
    if (storage.REMOTE) return;
    try { for (const f of fs.readdirSync(AVATAR_DIR)) if (f.startsWith(p.id + '.')) fs.unlinkSync(path.join(AVATAR_DIR, f)); } catch {}
  } });

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message || 'Erreur serveur' });
});

module.exports = app;
// Chargé par api/index.js (Vercel) : pas de serveur HTTP ni de découverte UDP
if (require.main === module) startLocal();

function startLocal() {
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
}
