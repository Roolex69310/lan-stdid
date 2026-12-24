// =========================================================
// « Qui est prêt ? » (côté site, dans le launcher seulement) : envoie à l'orga l'état des jeux de ce PC, pour savoir
// qui relancer avant la LAN. Rien ne s'affiche ici. Serveur : server/ready.js ; admin : public/ready-admin.js.
// Envoyé seulement quand un état change (pas à chaque pourcent), pour limiter les appels au serveur en ligne.
// Chargé après app.js : utilise state, api, afterRefresh, LAUNCHER.
// =========================================================
(() => {
  if (!LAUNCHER) return;
  const SIMPLE = { installed: 'ok', queued: 'busy', downloading: 'busy', extracting: 'busy', patching: 'busy', steam: 'busy', error: 'error' };
  let sent = '', timer = 0;

  function report() {
    timer = 0;
    // Le launcher n'a pas encore tout vérifié : on attend, sinon l'admin verrait des jeux manquants à tort
    if (!state.me || !state.games?.length || !state.games.every((g) => state.install[g.id])) return;
    const games = Object.fromEntries(state.games.map((g) => [g.id, SIMPLE[state.install[g.id].status] || 'no']));
    const key = JSON.stringify([state.me.id, games]);
    if (key === sent) return;
    sent = key;
    api('POST', '/api/ready', { profileId: state.me.id, games }).catch(() => { sent = ''; }); // nouvel essai à la prochaine actualisation
  }
  // Au plus un envoi toutes les 3 s : un jeu passe vite de « en attente » à « téléchargement »
  const soon = () => { timer ||= setTimeout(report, 3000); };
  LAUNCHER.on('install-state', soon);
  afterRefresh.push(soon);
})();
