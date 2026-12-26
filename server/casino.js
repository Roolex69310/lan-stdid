// =========================================================
// Casino de la LAN : on mise ses points (roulette, machine à sous, blackjack, roue de la fortune).
// Tous les tirages se font ici, côté serveur : le site ne fait qu'afficher le résultat.
// Chaque partie est enregistrée dans db.casino : { id, profileId, game, bet, payout, done, at, detail }.
// Le gain net (payout − bet) de toutes les parties s'ajoute aux points du joueur (publicProfile() dans
// server.js). Une main de blackjack en cours a payout = 0 : sa mise est déjà retirée.
// =========================================================
const crypto = require('crypto');
const { isNight, DOUBLE_XP_HOURS } = require('./bonus');

const CASINO = {
  minBet: 1,
  maxBet: 100, // un gros coup ne doit pas valoir tout un week-end de jeu
  wheelMinBet: 30, // la roue fait gagner des lots de la boutique : mise minimum pour que ça reste équilibré
  freeSpinHours: 12, // roue gratuite : un tour offert (mise de 30 pts offerte) toutes les 12 h par joueur,
  // + un tour de plus pendant l'heure de nuit (2 h - 6 h). Pas de bonus sur les gains : le casino deviendrait rentable.
  jackpotSeed: 100,  // jackpot commun de la machine à sous : remis à 100 pts après chaque gagnant
  jackpotShare: 0.05, // 5 % de chaque mise à la machine à sous (1 pt minimum) va dans le jackpot
};

// Tirage équitable : entier dans [0, n[
const rnd = (n) => crypto.randomInt(n);

// ---------- Machine à sous ----------
// Poids des symboles sur chaque rouleau (même bande pour les 3) et gains pour 3 identiques / 2 identiques.
// Retour moyen aux joueurs ≈ 97 % (vérifié par simulation).
const SLOT_SYMBOLS = [
  { s: '🍒', w: 6, three: 6, two: 1 },
  { s: '🍋', w: 5, three: 10, two: 1 },
  { s: '🔔', w: 4, three: 12, two: 1 },
  { s: '⭐', w: 3, three: 20, two: 1 },
  { s: '💎', w: 2, three: 40, two: 2 },
  { s: '⛪', w: 1, three: 100, two: 3 }, // jackpot STDID
];
const SLOT_TOTAL = SLOT_SYMBOLS.reduce((a, x) => a + x.w, 0);
function slotSpin() {
  let r = rnd(SLOT_TOTAL);
  for (const x of SLOT_SYMBOLS) { if (r < x.w) return x; r -= x.w; }
  return SLOT_SYMBOLS[0];
}
function slotPay(reels) {
  const counts = {};
  for (const x of reels) counts[x.s] = (counts[x.s] || 0) + 1;
  let mult = 0;
  for (const x of SLOT_SYMBOLS) {
    if (counts[x.s] === 3) mult = x.three;
    else if (counts[x.s] === 2) mult = Math.max(mult, x.two);
  }
  return mult;
}

// ---------- Roulette (européenne : 0 à 36) ----------
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const ROULETTE_KINDS = {
  number: { pays: 35, test: (n, v) => n === v, valid: (v) => Number.isInteger(v) && v >= 0 && v <= 36 },
  red: { pays: 1, test: (n) => RED.has(n) },
  black: { pays: 1, test: (n) => n > 0 && !RED.has(n) },
  even: { pays: 1, test: (n) => n > 0 && n % 2 === 0 },
  odd: { pays: 1, test: (n) => n % 2 === 1 },
  low: { pays: 1, test: (n) => n >= 1 && n <= 18 },
  high: { pays: 1, test: (n) => n >= 19 },
  dozen: { pays: 2, test: (n, v) => n > 0 && Math.ceil(n / 12) === v, valid: (v) => [1, 2, 3].includes(v) },
  column: { pays: 2, test: (n, v) => n > 0 && ((n - 1) % 3) + 1 === v, valid: (v) => [1, 2, 3].includes(v) },
};

// ---------- Roue de la fortune ----------
// 12 cases : doublé, remboursé, perdu, ou un lot gratuit de la boutique (ticket d'or ou gage).
const WHEEL = [
  { id: 'x2', label: '×2', mult: 2 },
  { id: 'lose', label: 'PERDU', mult: 0 },
  { id: 'x1', label: 'REMBOURSÉ', mult: 1 },
  { id: 'lose', label: 'PERDU', mult: 0 },
  { id: 'ticket', label: 'TICKET', mult: 0 },
  { id: 'x2', label: '×2', mult: 2 },
  { id: 'lose', label: 'PERDU', mult: 0 },
  { id: 'x1', label: 'REMBOURSÉ', mult: 1 },
  { id: 'lose', label: 'PERDU', mult: 0 },
  { id: 'gage', label: 'GAGE', mult: 0 },
  { id: 'x2', label: '×2', mult: 2 },
  { id: 'lose', label: 'PERDU', mult: 0 },
];

// ---------- Blackjack ----------
// Sabot « infini » (chaque carte tirée au hasard), le croupier tire jusqu'à 17, blackjack payé 3:2,
// doubler possible sur les 2 premières cartes.
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const draw = () => ({ r: RANKS[rnd(13)], s: SUITS[rnd(4)] });
function total(cards) {
  let t = 0, aces = 0;
  for (const c of cards) {
    if (c.r === 'A') { aces++; t += 11; } else t += ['J', 'Q', 'K'].includes(c.r) ? 10 : Number(c.r);
  }
  while (t > 21 && aces) { t -= 10; aces--; }
  return t;
}
const isBlackjack = (cards) => cards.length === 2 && total(cards) === 21;

module.exports = function mountCasino(app, ctx) {
  const { db, saveDb, publicProfile, findProfile, HttpError, newId, priceOf, forfeitLock, activeCharges, checkAutoTrophies } = ctx;
  // Champs créés à la demande (en ligne, la base peut être rechargée depuis Redis entre deux requêtes)
  function ensure() {
    if (!db.casino) db.casino = [];
    if (db.casinoOpen === undefined) db.casinoOpen = true;
    if (!db.jackpot) db.jackpot = { pot: CASINO.jackpotSeed };
  }
  ensure();
  app.use('/api', (req, res, next) => { ensure(); next(); }); // pour les routes ci-dessous
  // Prochain tour gratuit normal, toutes les 12 h (0 = disponible maintenant)
  const freeSpins = (profileId, night) => db.casino.filter((c) => c.profileId === profileId && c.detail?.free && !!c.detail.night === night);
  function normalSpinAt(profileId) {
    const last = freeSpins(profileId, false).pop();
    if (!last) return 0;
    const at = new Date(last.at).getTime() + CASINO.freeSpinHours * 3600000;
    return at > Date.now() ? at : 0;
  }
  // Tour offert de l'heure de nuit : un par nuit (la nuit dure 4 h, le précédent date donc d'une autre nuit s'il a plus de 5 h)
  function nightSpinReady(profileId) {
    const last = freeSpins(profileId, true).pop();
    return isNight() && (!last || Date.now() - new Date(last.at).getTime() > 5 * 3600000);
  }
  const freeSpinAt = (profileId) => (nightSpinReady(profileId) ? 0 : normalSpinAt(profileId));

  function checkOpen() {
    if (!db.casinoOpen) throw new HttpError(403, "Le casino est fermé par l'orga pour l'instant");
  }
  // Vérifie la mise : entier, dans les limites, et le joueur a assez de points
  function takeBet(profile, amount, min = CASINO.minBet) {
    const bet = Math.round(Number(amount));
    if (!Number.isFinite(bet) || bet < min) throw new HttpError(400, `Mise minimum : ${min} pts`);
    if (bet > CASINO.maxBet) throw new HttpError(400, `Mise maximum : ${CASINO.maxBet} pts`);
    const { points } = publicProfile(profile);
    if (points < bet) throw new HttpError(409, `Pas assez de points : tu as ${Math.max(0, points)} pts`);
    return bet;
  }
  function record(profile, game, bet, payout, detail, done = true) {
    const entry = { id: newId(), profileId: profile.id, game, bet, payout, done, at: new Date().toISOString(), detail };
    db.casino.push(entry);
    if (done) checkAutoTrophies(); // succès secrets (jackpot, zéro, ruiné…)
    return entry;
  }
  const pointsOf = (profile) => publicProfile(profile).points;
  const log = (profile, game, bet, payout) =>
    console.log(`🎰 ${profile.name} · ${game} · mise ${bet} → ${payout >= bet ? '+' : ''}${payout - bet} pts`);

  // Lots de la roue : un ticket d'or au hasard (gratuit) ou un gage gratuit infligé à un pote au hasard
  function freeTicket(profile) {
    const pool = db.rewards.filter((r) => r.cost > 0 && !r.ruby && !r.diamond); // tickets d'or seulement
    if (!pool.length) return null;
    const reward = pool[rnd(pool.length)];
    const purchase = {
      id: newId(), rewardId: reward.id, name: reward.name, cost: 0, casino: true,
      profileId: profile.id, used: false, refunded: false, at: new Date().toISOString(),
    };
    if (reward.effect) purchase.effect = reward.effect;
    if (reward.effect === 'double-xp') {
      const play = db.playtime[profile.id] || (db.playtime[profile.id] = { xp: 0, minutes: 0, games: {}, lastTick: 0 });
      play.doubleUntil = Math.max(Date.now(), play.doubleUntil || 0) + DOUBLE_XP_HOURS * 3600000;
      purchase.used = true;
    }
    db.ticketPurchases.push(purchase);
    return { name: reward.name, value: reward.cost };
  }
  function freeGage(from) {
    // Pas les gages qui demandent un message / une image à l'acheteur, ni ceux déjà pris aujourd'hui
    const pool = db.forfeits.filter((f) => !f.input && !forfeitLock(f));
    const victims = db.profiles.filter((p) => p.id !== from.id);
    if (!pool.length || !victims.length) return null;
    const to = victims[rnd(victims.length)];
    const choices = pool.filter((f) => !(f.notForOrga && to.orga));
    if (!choices.length) return null;
    const forfeit = choices[rnd(choices.length)];
    const infliction = {
      id: newId(), forfeitId: forfeit.id, icon: forfeit.icon, name: forfeit.name, description: forfeit.description,
      cost: 0, casino: true, fromId: from.id, toId: to.id, done: false, at: new Date().toISOString(),
    };
    if (forfeit.action) infliction.action = forfeit.action;
    // Mêmes protections qu'un gage acheté : Uno Reverse puis Bouclier
    let outcome = 'ok';
    const reverse = activeCharges(to.id, 'reverse')[0];
    const shield = activeCharges(to.id, 'shield')[0];
    if (reverse && !(forfeit.notForOrga && from.orga)) {
      reverse.used = true; infliction.toId = from.id; infliction.reversedBy = to.id; outcome = 'reversed';
      const senderShield = activeCharges(from.id, 'shield')[0];
      if (senderShield) { senderShield.used = true; infliction.blocked = true; outcome = 'reversed-blocked'; }
    } else if (shield) { shield.used = true; infliction.blocked = true; outcome = 'blocked'; }
    db.inflictions.push(infliction);
    return { name: forfeit.name, icon: forfeit.icon, victim: to.name, victimId: to.id, outcome, value: priceOf(forfeit) };
  }

  // Ce que le site a le droit de voir d'une main de blackjack (la carte cachée du croupier reste cachée)
  function handView(entry) {
    const st = entry.detail;
    const over = entry.done;
    return {
      id: entry.id, bet: entry.bet, payout: entry.payout, done: over, result: st.result || null,
      player: st.player, playerTotal: total(st.player), doubled: !!st.doubled,
      dealer: over ? st.dealer : [st.dealer[0], null], dealerTotal: over ? total(st.dealer) : total([st.dealer[0]]),
      canDouble: !over && st.player.length === 2,
    };
  }
  function finishHand(entry, profile) {
    const st = entry.detail;
    const p = total(st.player);
    if (p > 21) { st.result = 'bust'; entry.payout = 0; }
    else {
      while (total(st.dealer) < 17) st.dealer.push(draw());
      const d = total(st.dealer);
      const pBj = isBlackjack(st.player) && !st.doubled, dBj = isBlackjack(st.dealer);
      if (pBj && !dBj) { st.result = 'blackjack'; entry.payout = Math.floor(entry.bet * 2.5); }
      else if (dBj && !pBj) { st.result = 'lose'; entry.payout = 0; }
      else if (d > 21 || p > d) { st.result = 'win'; entry.payout = entry.bet * 2; }
      else if (p === d) { st.result = 'push'; entry.payout = entry.bet; }
      else { st.result = 'lose'; entry.payout = 0; }
    }
    entry.done = true;
    log(profile, 'blackjack', entry.bet, entry.payout);
  }
  const pendingHand = (profileId) => db.casino.find((c) => c.game === 'blackjack' && !c.done && c.profileId === profileId);

  // Fil des dernières parties (pour l'animation « gros gain » et le journal)
  function feedItem(c) {
    const p = db.profiles.find((x) => x.id === c.profileId);
    return { id: c.id, game: c.game, name: p ? p.name : '?', profileId: c.profileId, bet: c.bet, payout: c.payout, at: c.at, prize: c.detail?.prize || null, jackpot: c.detail?.jackpot || 0, free: !!c.detail?.free };
  }

  // ---------- Routes ----------
  app.get('/api/casino', (req, res) => {
    const hand = req.query.profileId ? pendingHand(String(req.query.profileId)) : null;
    res.json({
      open: db.casinoOpen, ...CASINO,
      slots: SLOT_SYMBOLS.map(({ s, three, two }) => ({ s, three, two })),
      wheel: WHEEL.map(({ id, label }) => ({ id, label })),
      hand: hand ? handView(hand) : null,
      jackpot: db.jackpot.pot,
      freeSpinAt: req.query.profileId ? freeSpinAt(String(req.query.profileId)) : null,
      freeSpinStake: CASINO.wheelMinBet,
      night: isNight(),
      feed: db.casino.filter((c) => c.done).slice(-30).reverse().map(feedItem),
    });
  });

  app.post('/api/casino/slots', (req, res) => {
    checkOpen();
    const profile = findProfile(req.body.profileId);
    const bet = takeBet(profile, req.body.bet);
    const reels = [slotSpin(), slotSpin(), slotSpin()];
    const mult = slotPay(reels);
    let payout = bet * mult;
    // Jackpot commun : une part de chaque mise l'alimente, ⛪⛪⛪ le remporte en plus du ×100
    db.jackpot.pot += Math.max(1, Math.round(bet * CASINO.jackpotShare));
    let jackpot = 0;
    if (reels.every((x) => x.s === '⛪')) {
      jackpot = db.jackpot.pot;
      payout += jackpot;
      db.jackpot.pot = CASINO.jackpotSeed;
      console.log(`💰 ${profile.name} remporte le JACKPOT : ${jackpot} pts`);
    }
    record(profile, 'slots', bet, payout, { reels: reels.map((x) => x.s), mult, jackpot });
    saveDb();
    log(profile, 'slots', bet, payout);
    res.json({ reels: reels.map((x) => x.s), mult, bet, payout, jackpot, pot: db.jackpot.pot, points: pointsOf(profile) });
  });

  app.post('/api/casino/roulette', (req, res) => {
    checkOpen();
    const profile = findProfile(req.body.profileId);
    const bets = Array.isArray(req.body.bets) ? req.body.bets.slice(0, 60) : [];
    if (!bets.length) throw new HttpError(400, 'Pose au moins un jeton sur le tapis');
    const clean = bets.map((b) => {
      const kind = ROULETTE_KINDS[b.kind];
      if (!kind) throw new HttpError(400, 'Mise inconnue');
      const value = b.value === undefined ? undefined : Number(b.value);
      if (kind.valid && !kind.valid(value)) throw new HttpError(400, 'Mise invalide');
      const amount = Math.round(Number(b.amount));
      if (!Number.isFinite(amount) || amount < 1) throw new HttpError(400, 'Mise invalide');
      return { kind: b.kind, value, amount };
    });
    const totalBet = takeBet(profile, clean.reduce((s, b) => s + b.amount, 0));
    const n = rnd(37);
    let payout = 0;
    for (const b of clean) {
      const kind = ROULETTE_KINDS[b.kind];
      if (kind.test(n, b.value)) { b.won = b.amount * (kind.pays + 1); payout += b.won; } else b.won = 0;
    }
    record(profile, 'roulette', totalBet, payout, { number: n, bets: clean });
    saveDb();
    log(profile, 'roulette', totalBet, payout);
    res.json({ number: n, color: n === 0 ? 'green' : RED.has(n) ? 'red' : 'black', bets: clean, bet: totalBet, payout, points: pointsOf(profile) });
  });

  app.post('/api/casino/wheel', (req, res) => {
    checkOpen();
    const profile = findProfile(req.body.profileId);
    // Tour gratuit (toutes les 12 h) : la mise de 30 pts est offerte, on ne paie rien
    const free = !!req.body.free;
    if (free) {
      const at = freeSpinAt(profile.id);
      if (at) throw new HttpError(409, `Prochain tour gratuit dans ${Math.ceil((at - Date.now()) / 60000)} min`);
    }
    const nightSpin = free && normalSpinAt(profile.id) > 0; // le tour normal n'est pas prêt : c'est celui de la nuit
    const stake = free ? CASINO.wheelMinBet : takeBet(profile, req.body.bet, CASINO.wheelMinBet);
    const bet = free ? 0 : stake;
    const index = rnd(WHEEL.length);
    const seg = WHEEL[index];
    // Tour gratuit : on reçoit ce que paierait une mise de 30 pts (×2 = 60, remboursé = 30, perdu = 0)
    let payout = stake * seg.mult;
    let prize = null;
    if (seg.id === 'ticket') prize = freeTicket(profile);
    if (seg.id === 'gage') prize = freeGage(profile);
    if ((seg.id === 'ticket' || seg.id === 'gage') && !prize) payout = free ? stake : bet; // boutique vide : on rembourse (ou on offre la mise)
    payout = Math.max(0, payout);
    record(profile, 'wheel', bet, payout, { index, segment: seg.id, prize, free, stake, ...(nightSpin ? { night: true } : {}) });
    saveDb();
    if (prize) checkAutoTrophies();
    log(profile, 'wheel', bet, payout);
    res.json({ index, segment: seg.id, label: seg.label, prize, bet, stake, free, payout, freeSpinAt: freeSpinAt(profile.id), points: pointsOf(profile) });
  });

  app.post('/api/casino/blackjack', (req, res) => {
    checkOpen();
    const profile = findProfile(req.body.profileId);
    const action = req.body.action;
    let entry = pendingHand(profile.id);
    if (action === 'deal') {
      if (entry) throw new HttpError(409, 'Termine ta main en cours');
      const bet = takeBet(profile, req.body.bet);
      entry = record(profile, 'blackjack', bet, 0, { player: [draw(), draw()], dealer: [draw(), draw()] }, false);
      // Blackjack d'entrée (joueur ou croupier) : la main se termine tout de suite
      if (isBlackjack(entry.detail.player) || isBlackjack(entry.detail.dealer)) finishHand(entry, profile);
    } else {
      if (!entry) throw new HttpError(404, 'Aucune main en cours');
      const st = entry.detail;
      if (action === 'hit') {
        st.player.push(draw());
        if (total(st.player) >= 21) finishHand(entry, profile);
      } else if (action === 'stand') {
        finishHand(entry, profile);
      } else if (action === 'double') {
        if (st.player.length !== 2) throw new HttpError(400, 'Tu ne peux doubler que sur tes 2 premières cartes');
        const { points } = publicProfile(profile);
        if (points < entry.bet) throw new HttpError(409, `Pas assez de points pour doubler (il faut ${entry.bet} pts)`);
        entry.bet *= 2;
        st.doubled = true;
        st.player.push(draw());
        finishHand(entry, profile);
      } else throw new HttpError(400, 'Action inconnue');
    }
    saveDb();
    if (entry.done) checkAutoTrophies(); // succès secret « Blackjack ! »
    res.json({ hand: handView(entry), points: pointsOf(profile) });
  });

  // Résumé léger inclus dans /api/state (pas de requête en plus) : jackpot et prochain tour gratuit
  function lite(profileId) {
    ensure();
    return { open: db.casinoOpen, jackpot: db.jackpot.pot, freeSpinAt: profileId ? freeSpinAt(profileId) : null, night: isNight() };
  }

  // Admin : ouvrir / fermer le casino, et bilan
  app.get('/api/admin/casino', ctx.requireAdmin, (req, res) => {
    const byPlayer = {};
    for (const c of db.casino) {
      const b = byPlayer[c.profileId] || (byPlayer[c.profileId] = { games: 0, bet: 0, net: 0 });
      b.games++; b.bet += c.bet; b.net += c.payout - c.bet;
    }
    res.json({
      open: db.casinoOpen, ...CASINO,
      players: Object.entries(byPlayer).map(([id, b]) => ({ id, name: db.profiles.find((p) => p.id === id)?.name || '?', ...b }))
        .sort((a, b) => b.net - a.net),
    });
  });
  app.post('/api/admin/casino', ctx.requireAdmin, (req, res) => {
    db.casinoOpen = req.body.open !== false;
    saveDb();
    console.log(db.casinoOpen ? '🎰 Casino ouvert' : '🎰 Casino fermé');
    res.json({ open: db.casinoOpen });
  });

  return { lite };
};

// Gain net d'un joueur au casino (utilisé par publicProfile dans server.js)
module.exports.netFor = (db, profileId) =>
  (db.casino || []).filter((c) => c.profileId === profileId).reduce((sum, c) => sum + c.payout - c.bet, 0);
module.exports.SLOT_SYMBOLS = SLOT_SYMBOLS;
module.exports.slotPay = slotPay;
module.exports.WHEEL = WHEEL;
