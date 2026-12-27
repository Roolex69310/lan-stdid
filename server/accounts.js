// =========================================================
// Comptes (admin, onglet « Joueurs ») : remettre un joueur à zéro, ou le supprimer.
//
// Remise à zéro : le profil reste (nom, avatar, orga, équipe), tout le reste repart de zéro, comme un nouveau compte :
// 100 pts de départ, niveau 1, aucun trophée. On efface TOUT ce qui implique le joueur, dans les deux sens, pour que
// ses compteurs (et ses trophées automatiques) ne reviennent pas tout seuls :
//   XP / temps de jeu, trophées, bonus / malus, tickets achetés, parties de casino, succès secrets trouvés,
//   gages envoyés ET reçus (l'envoyeur d'un gage reçu récupère donc ses points), dons faits ET reçus
//   (un pote qui avait reçu un don de lui le perd), points et victimes du Killer.
// Suppression : la même chose, puis le profil disparaît (retiré aussi des équipes, du Killer, de l'ASMR en cours).
//
// Les messages anonymes ne sont jamais touchés : ils n'ont pas d'auteur (voir bonus.js).
// Routes déclarées après revealModule (server.js), comme toutes les routes /api.
// =========================================================
module.exports = function accountsModule(app, ctx) {
  const { db, saveDb, requireAdmin, findProfile, checkAutoTrophies, publicProfile, removeAvatar } = ctx;

  function wipe(id) {
    const not = (key) => (x) => x[key] !== id;
    db.awards = (db.awards || []).filter(not('profileId'));
    db.autoSkip = (db.autoSkip || []).filter(not('profileId'));
    db.adjustments = (db.adjustments || []).filter(not('profileId'));
    db.ticketPurchases = (db.ticketPurchases || []).filter(not('profileId'));
    db.casino = (db.casino || []).filter(not('profileId'));
    db.inflictions = (db.inflictions || []).filter((i) => i.fromId !== id && i.toId !== id && i.reversedBy !== id);
    db.gifts = (db.gifts || []).filter((g) => g.fromId !== id && g.toId !== id);
    if (db.playtime) delete db.playtime[id];
    if (db.secrets) delete db.secrets[id];
    if (db.ready) delete db.ready[id];
    // Killer : ses victimes et ses points sont effacés (adjustments ci-dessus), il garde sa place dans la partie
    const kp = db.killer?.players?.[id];
    if (kp) kp.kills = 0;
  }

  // Joueur supprimé pendant un Killer : celui qui le visait hérite de sa cible et de sa mission
  function leaveKiller(id) {
    const k = db.killer;
    if (!k || !k.players || !k.players[id]) return;
    const me = k.players[id];
    for (const p of Object.values(k.players)) {
      if (p.targetId === id) { p.targetId = me.targetId; p.mission = me.mission; }
      if (p.killedBy === id) p.killedBy = null;
    }
    delete k.players[id];
    k.claims = (k.claims || []).filter((c) => c.killerId !== id && c.victimId !== id);
    if (k.winnerId === id) k.winnerId = null;
    const alive = Object.entries(k.players).filter(([, p]) => p.alive);
    if (k.active && alive.length <= 1) { k.active = false; k.finished = true; k.winnerId = alive[0]?.[0] || null; }
    for (const [pid, p] of alive) if (p.targetId === pid && k.active) { k.active = false; k.finished = true; k.winnerId = pid; }
  }

  app.post('/api/admin/profiles/:id/reset', requireAdmin, (req, res) => {
    const profile = findProfile(req.params.id);
    wipe(profile.id);
    saveDb();
    checkAutoTrophies(); // un trophée « premier… » qu'il avait peut repartir chez un autre
    console.log(`↺ ${profile.name} remis à zéro`);
    res.json(publicProfile(profile));
  });

  app.delete('/api/admin/profiles/:id', requireAdmin, (req, res) => {
    const profile = findProfile(req.params.id);
    const id = profile.id;
    wipe(id);
    leaveKiller(id);
    for (const t of db.teams || []) t.members = t.members.filter((m) => m !== id);
    db.teams = (db.teams || []).filter((t) => t.members.length >= 2); // une équipe de 2 sans partenaire disparaît
    if (db.asmr && db.asmr.profileId === id && !db.asmr.endedAt) db.asmr.endedAt = Date.now();
    db.profiles = db.profiles.filter((p) => p.id !== id);
    removeAvatar(profile);
    saveDb();
    checkAutoTrophies();
    console.log(`✕ ${profile.name} supprimé`);
    res.json({ ok: true });
  });
};
