// =========================================================
// Avant-première (côté site). Tant que l'orga cache le site (server/reveal.js), html.lan-teaser ne laisse voir que
// les jeux (style dans reveal.css ; le serveur, lui, n'envoie rien des autres fonctions). Au dévoilement :
// - navigateur : la cinématique (reveal-fx.js) est jouée ici, à l'heure du serveur, en même temps que tout le monde ;
// - launcher : c'est lui qui la joue, sur tous les écrans du PC (annonce « reveal », fenêtre happening.html) ;
// - retardataire (site ou launcher fermé à ce moment-là) : elle est jouée à sa prochaine ouverture ;
// puis les onglets se déverrouillent un par un.
// Mémoire de l'appareil : « teaser » = cet appareil a vu la version cachée et pas encore le dévoilement.
// Chargé après app.js : utilise $, $$, esc, REDUCED, wait, fx, store, toast, state, api, refresh, loadAll, setTab,
// positionInk, markAllSeen, isTeaser, afterRefresh, LAUNCHER.
// =========================================================
(() => {
  const FX = window.RevealFX;
  if (!FX) return;
  const html = document.documentElement;
  const now = () => Date.now() + (state.clockOffset || 0); // heure du serveur
  let timer = 0;
  let running = false;

  function check() {
    const r = state.reveal;
    $('#orga-bar').hidden = !r?.orga;
    if (!r || !state.me) return;
    if (running) { if (!r.hidden) markAllSeen(); return; } // rien ne doit s'animer sous la cinématique
    clearTimeout(timer);
    const left = r.at - now();
    if (left > 0) FX.preload().catch(() => {}); // la musique se télécharge pendant le compte à rebours
    if (left > 0) { timer = setTimeout(() => run(r, true), Math.max(0, left - 3000)); return; } // dévoilement programmé
    if (r.hidden || !isTeaser()) return;
    markAllSeen();
    if (r.at) run(r, false); // dévoilé pendant que ce joueur n'était pas là
    else { store.set('teaser', false); html.classList.remove('lan-teaser'); requestAnimationFrame(positionInk); } // accès orga, ou ouvert sans animation
  }
  afterRefresh.push(check);

  // Fenêtre réduite : le navigateur espace beaucoup les actualisations, on rattrape dès qu'elle revient
  document.addEventListener('visibilitychange', () => { if (!document.hidden && isTeaser() && state.screen === 'main' && !running) refresh(); });
  const visible = () => new Promise((resolve) => {
    if (!document.hidden) return resolve();
    document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); resolve(); } });
  });

  async function run(r, live) {
    running = true;
    try {
      let s = { offset: state.clockOffset || 0, dates: '', program: [] };
      try {
        s = await FX.sync();
        if (live && s.revealAt !== r.at) { running = false; refresh(); return; } // l'orga a annulé
      } catch {} // serveur lent : on garde l'horloge déjà connue
      const clock = () => (Date.now() + s.offset - r.at) / 1000;
      store.set('teaser', true); // l'orga (qui voyait déjà tout) a droit au spectacle aussi
      html.classList.add('lan-teaser');
      // Le launcher note les annonces qu'il a affichées : s'il a joué celle-ci sur les écrans, on attend juste la fin
      const seen = LAUNCHER ? (await LAUNCHER.settings().catch(() => ({}))).seenHappenings || [] : [];
      if (seen.includes(`reveal:${r.id}`)) await wait(Math.max(0, (FX.LENGTH - 1 - clock()) * 1000));
      else {
        await visible();
        const t0 = performance.now(), onTime = live && clock() < 20;
        await FX.play({ clock: onTime ? clock : () => (performance.now() - t0) / 1000, players: state.profiles, dates: s.dates, program: s.program, skippable: !onTime });
      }
    } catch (err) { console.error(err); } // quoi qu'il arrive, le site se déverrouille
    await unlock();
    running = false;
  }

  // Les onglets s'ouvrent un par un : texte brouillé qui se décode, étincelles, note de cloche
  const GLYPHS = '▓▒░#$%&/<>*+=?';
  async function unlock() {
    await visible();
    await refresh();
    store.set('teaser', false);
    if (state.screen !== 'main') { html.classList.remove('lan-teaser'); return; }
    if (state.tab !== 'games') setTab('games');
    scrollTo(0, 0);
    const tabs = $$('.tabs button').filter((b) => !b.hidden && !['games', 'settings'].includes(b.dataset.tab));
    const label = (b) => [...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
    const names = tabs.map((b) => label(b).data);
    const scramble = (s, k) => [...s].map((ch, i) => (i < k ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
    if (!REDUCED) {
      tabs.forEach((b, i) => { b.classList.add('rv-locked'); label(b).data = scramble(names[i], 0); });
      html.classList.add('rv-unlocking');
    }
    html.classList.remove('lan-teaser');
    requestAnimationFrame(positionInk);
    if (REDUCED) return done();
    await wait(700);
    for (const [i, b] of tabs.entries()) {
      b.classList.replace('rv-locked', 'rv-open');
      FX.unlockSound(i);
      const r = b.getBoundingClientRect();
      fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 55, power: 8, colors: ['#ffc83d', '#ff4fd8', '#b98cff', '#ffffff'] });
      let k = 0;
      const decode = setInterval(() => { label(b).data = scramble(names[i], ++k); if (k >= names[i].length) clearInterval(decode); }, 40);
      await wait(430);
    }
    html.classList.replace('rv-unlocking', 'rv-unlocked');
    FX.unlockSound(tabs.length);
    fx.burst(innerWidth / 2, innerHeight / 3, { count: 200, power: 15, confetti: true });
    await wait(1200);
    html.classList.remove('rv-unlocked');
    tabs.forEach((b, i) => { b.classList.remove('rv-open'); label(b).data = names[i]; });
    positionInk();
    done();
  }
  const done = () => toast('🔓 <b>Tout est déverrouillé !</b> Clique partout, il y a de quoi faire.');

  // Sortir de l'accès orga : cet appareil oublie la clé et redevient celui d'un joueur (la page se recharge, voir loadAll)
  $('#orga-bar button').addEventListener('click', async () => {
    store.set('orgaKey', '');
    await LAUNCHER?.setOrgaKey?.('').catch(() => {});
    refresh();
  });

  // Launcher, onglet Réglages : l'orga entre le mot de passe admin pour voir le site complet avant tout le monde
  $('#orga-access').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/admin/reveal', { headers: { 'x-admin-password': $('#orga-pwd').value } }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) return toast(esc(data.error || 'Serveur injoignable'), 'error');
    $('#orga-pwd').value = '';
    store.set('orgaKey', data.key);
    LAUNCHER?.setOrgaKey?.(data.key).catch(() => {});
    await refresh();
    toast('🔑 Accès orga : tu vois tout, les autres ne voient toujours que les jeux.');
  });
})();
