// Admin : happy hour et casino (voir server/casino.js). « En direct » : les interrupteurs. « Animations » : le bilan par joueur.
(() => {
  const { slot, paint, act, every, on, now, shared } = Admin;
  slot('quick-happy').innerHTML = `<div class="line"><i>🍻</i><div>Happy hour<small id="happyState"></small></div><span><button type="button" id="happyBtn"></button></span></div>`;
  slot('quick-casino').innerHTML = `<div class="line"><i>🎰</i><div>Casino<small id="casinoState"></small></div><span><button type="button" data-casino></button></span></div>`;
  slot('casino').innerHTML = `<div class="card"><div class="head"><h2>Casino</h2><span class="tag" id="casinoTag"></span><button type="button" data-casino></button></div>
    <p class="muted">Ferme-le si ça part en vrille : les parties déjà jouées restent comptées.</p><div id="casinoPlayers"></div></div>`;
  const left = () => (shared.state?.happyHour?.active ? shared.state.happyHour.until - now() : 0);
  const isOpen = () => shared.state?.bonus?.casino?.open;

  function happy() {
    const ms = left(), s = Math.max(0, Math.floor(ms / 1000));
    $('#happyState').textContent = ms > 0 ? `en cours, encore ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'gages à −20 % pendant 10 min';
    $('#happyState').classList.toggle('good', ms > 0);
    $('#happyBtn').textContent = ms > 0 ? 'Arrêter' : 'Lancer';
  }
  setInterval(happy, 1000);
  $('#happyBtn').addEventListener('click', () => { const start = left() <= 0; act(() => api('POST', '/api/admin/happy-hour', { start }), start ? 'Happy hour lancée' : 'Happy hour arrêtée'); });

  on(() => {
    happy();
    $('#casinoState').textContent = $('#casinoTag').textContent = isOpen() ? 'ouvert' : 'fermé';
    $('#casinoTag').classList.toggle('on', isOpen());
    for (const b of document.querySelectorAll('[data-casino]')) b.textContent = isOpen() ? 'Fermer' : 'Ouvrir';
  });
  for (const b of document.querySelectorAll('[data-casino]')) b.addEventListener('click', () => { const open = !isOpen(); act(() => api('POST', '/api/admin/casino', { open }), open ? 'Casino ouvert' : 'Casino fermé'); });

  every(['animations'], async () => {
    const { players } = await api('GET', '/api/admin/casino');
    paint($('#casinoPlayers'), players.map((p) => `<div class="line keep"><div><b>${esc(p.name)}</b><small>${p.games} partie${p.games > 1 ? 's' : ''} · ${p.bet} pts misés</small></div>
      <span><b class="${p.net > 0 ? 'good' : p.net < 0 ? 'bad' : ''}">${p.net > 0 ? '+' : ''}${p.net} pts</b></span></div>`).join('') || '<p class="empty">Personne n\'a encore joué.</p>');
  });
})();
