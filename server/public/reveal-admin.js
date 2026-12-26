// Admin : avant-première (tout caché sauf les jeux) et grand dévoilement du jour J. Voir server/reveal.js.
// Tant que le site est caché, le bouton du jour J est en haut de « En direct » ; le reste est dans « Préparation ».
(() => {
  const { slot, act, every, now, loadFx, openSite } = Admin;
  slot('reveal-direct').innerHTML = `<div class="card hot" id="rvCard" hidden><div class="big-text" id="rvTitle"></div><p class="muted" id="rvText"></p>
    <div class="form"><button type="button" class="big" id="rvStart">🎬 Dévoiler en direct</button><button type="button" class="off" id="rvCancel">Annuler le départ</button></div></div>`;
  slot('reveal-prep').innerHTML = `<div class="card" id="revealBox"><div class="head"><h2>Avant-première</h2><span id="rvState" class="tag"></span></div>
    <p class="muted" id="rvHelp"></p>
    <div class="form"><button type="button" class="go" id="rvHide">🔒 Tout cacher sauf les jeux</button><button type="button" id="rvPreview">Voir l'animation (ici seulement)</button>
      <button type="button" id="rvFull">🔑 Ouvrir le site complet</button><button type="button" class="off" id="rvOpen">Rendre visible sans animation</button></div></div>`;
  let last = null;

  function render() {
    if (!last) return;
    const t = (now() - last.at) / 1000; // secondes depuis le départ (négatif : pas encore parti)
    const pending = !!last.at && t < 0, playing = !!last.at && t >= 0 && t * 1000 < last.length;
    const hidden = last.hidden && !(last.at && t >= 0);
    $('#rvCard').hidden = !hidden && !playing;
    $('#rvTitle').textContent = pending ? `🚀 Départ dans ${Math.ceil(-t)} s` : playing ? '🎆 Dévoilement en cours sur tous les écrans' : 'Le site est caché';
    $('#rvText').textContent = pending || playing ? 'Monte le son !' : `Les joueurs ne voient que les jeux. Le jour J, tous les écrans partent ensemble ${last.delay / 1000} s après ton clic (${Math.round(last.length / 1000)} s d'animation).`;
    $('#rvStart').hidden = !hidden || pending;
    $('#rvCancel').hidden = !(pending && -t * 1000 > last.cancel);
    $('#rvState').textContent = pending || playing ? 'dévoilement en cours' : hidden ? 'site caché' : 'visible par tous';
    $('#rvState').classList.toggle('on', !hidden);
    $('#rvHelp').textContent = hidden ? 'C\'est caché : les joueurs ne voient que les jeux. Le bouton pour tout dévoiler est dans « En direct ». Un de tes appareils voit encore tout ? Il a l\'accès orga : clique sur « Voir comme un joueur » en haut du site.' : 'Cache tout sauf les jeux, pour envoyer le launcher à l\'avance sans rien spoiler. Rien n\'est effacé.';
    $('#rvHide').hidden = hidden || playing;
    $('#rvFull').hidden = $('#rvOpen').hidden = !hidden || pending;
    $('#rvPreview').hidden = pending || playing;
    $('#scPreview').hidden = !hidden || pending; // aperçu de l'écran de la salle (screen-admin.js)
  }
  setInterval(render, 500);
  every(['direct', 'preparation'], async () => { last = await api('GET', '/api/admin/reveal'); render(); });
  const send = (route, message) => act(() => api('POST', `/api/admin/reveal/${route}`, {}), message);

  $('#rvStart').addEventListener('click', () => { if (confirm('C\'est le moment ? L\'animation va partir sur TOUS les écrans, puis tout le site sera visible.')) send('start', 'C\'est parti !'); });
  $('#rvCancel').addEventListener('click', () => send('cancel', 'Départ annulé'));
  $('#rvHide').addEventListener('click', () => { if (confirm('Cacher tout le site sauf les jeux ? Les joueurs ne pourront plus utiliser le reste jusqu\'au dévoilement (rien n\'est effacé).')) send('hide', 'Site caché'); });
  $('#rvOpen').addEventListener('click', () => { if (confirm('Rendre tout le site visible SANS l\'animation ? La surprise sera perdue.')) send('open', 'Site visible'); });
  $('#rvFull').addEventListener('click', () => openSite('/'));
  $('#rvPreview').addEventListener('click', async () => {
    try {
      await loadFx('RevealFX', '/reveal.css', '/reveal-fx.js');
      const [{ dates }, { days }] = await Promise.all([api('GET', '/api/info'), api('GET', '/api/admin/program')]);
      const t0 = performance.now() + 600;
      RevealFX.play({ clock: () => (performance.now() - t0) / 1000, players: profiles, dates, program: days, skippable: true });
    } catch (err) { showErr(err); }
  });
})();
