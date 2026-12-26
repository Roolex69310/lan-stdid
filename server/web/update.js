// =========================================================
// Mise à jour automatique (dans le launcher seulement) : un launcher resté ouvert garde l'ancienne page quand le site
// change. Le serveur envoie l'empreinte des fichiers du site dans /api/state (champ `web`, webVersion() de server.js) :
// quand elle change, la page se recharge toute seule, seulement à un moment calme, et revient au même endroit.
// Une nouvelle fenêtre ou animation plein écran à ne pas couper = l'ajouter à BUSY (les .modal y sont déjà).
// Chargé après app.js : utilise $, $$, state, refresh, toast, isTeaser, unlockQueue, afterRefresh, LAUNCHER.
// =========================================================
(() => {
  if (!LAUNCHER) return;
  const CHECK = 5000;
  const SETTLE = 30000; // la nouvelle version doit être là depuis 30 s (mise en ligne ou git pull bien terminés)
  const IDLE = 30000;   // souris et clavier au repos depuis 30 s, ou fenêtre réduite / cachée
  const BUSY = ['#unlock', '.modal', '#arcade', '#sixseven', '#wrapped', '.hp-asmr-bar'].map((s) => `${s}:not([hidden])`)
    .concat('.hp-overlay', '.rv', '#casino.busy').join(',');
  let lastInput = 0, seen = null, since = 0, reloading = false;
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown']) {
    addEventListener(ev, () => { lastInput = performance.now(); }, { capture: true, passive: true });
  }

  // Dévoilement en cours (ou programmé) : du compte à rebours jusqu'au déverrouillage des onglets
  function revealing() {
    const r = state.reveal;
    return !!r && ((r.at > 0 && Date.now() + state.clockOffset < r.at + 90000) || (isTeaser() && !r.hidden));
  }
  const typing = () => $$('textarea, input:not([type="file"]):not([type="number"])').some((el) => el.value && el.offsetParent);
  const calm = () => state.screen === 'main' && $('#offline').hidden && !unlockQueue.length && !$(BUSY)
    && !revealing() && !typing() && (document.hidden || performance.now() - lastInput > IDLE);

  async function check() {
    if (reloading) return;
    if (!state.web || state.web === state.webAtOpen) { seen = null; return; }
    if (state.web !== seen) { seen = state.web; since = performance.now(); }
    if (performance.now() - since < SETTLE || !calm()) return;
    reloading = true;
    // Dernière actualisation : vérifie que le serveur répond, et ce qui vient d'arriver (gage, trophée) s'affiche d'abord
    await refresh();
    if (state.web !== seen || !calm()) { reloading = false; return; }
    try { sessionStorage.setItem('lan.update', JSON.stringify({ tab: isTeaser() ? 'games' : state.tab, y: scrollY })); } catch {}
    location.reload();
  }
  setInterval(check, CHECK);

  // Après le rechargement : même onglet, même hauteur de page
  let back = null;
  try {
    back = JSON.parse(sessionStorage.getItem('lan.update'));
    sessionStorage.setItem('lan.update', 'null');
  } catch {}
  if (!back) return;
  if ($(`#tab-${back.tab}`)) state.tab = back.tab;
  afterRefresh.push(() => {
    if (!back || state.screen !== 'main') return; // page encore en train de démarrer
    scrollTo(0, back.y);
    back = null;
    toast('🔄 Le site vient de se mettre à jour.');
  });
})();
