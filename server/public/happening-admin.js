// Admin : happenings (défi avant une game, annoncé en énorme sur tous les écrans), voir server/happening.js.
// « En direct » : lancer, désigner le perdant, roulette, couper l'ASMR. « Catalogue » : la liste.
(() => {
  const { slot, paint, act, every, options, now } = Admin;
  const KIND = { message: 'message seul', roulette: 'roulette du perdant', asmr: 'ASMR du perdant' };
  const COLOR = { red: 'ROUGE', black: 'NOIR', green: 'VERT' };
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
  const live = slot('happening'), list = slot('happenings');
  live.innerHTML = `<div class="card" id="happeningBox"><h2>Happening</h2>
    <div id="hpCurrent" data-own></div><div id="hpAsmr"></div>
    <div id="hpStart"><p class="muted">Un défi avant la game, affiché en énorme chez tous les joueurs.</p>
      <div class="form"><select id="hpGame" class="wide" aria-label="Jeu de la prochaine game"></select><button type="button" class="big" id="hpRandom">🎲 Lancer au hasard</button></div>
      <details class="fold"><summary>Choisir le défi</summary><div id="hpPick"></div></details></div></div>`;
  list.innerHTML = `<div class="card">
    <details class="fold"><summary>Nouveau happening</summary><form class="form" id="hpNew">
      <input name="icon" class="emoji" placeholder="⚡" maxlength="8" aria-label="Emoji"><input name="title" class="wide" placeholder="Qui ? (ex : Celui qui perd la game…)" maxlength="100" aria-label="Qui">
      <input name="text" class="full" placeholder="Le défi (ex : fait 10 pompes)" maxlength="160" aria-label="Le défi" required>
      <select name="kind" aria-label="Effet">${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button class="go">Ajouter</button></form></details>
    <div id="hpList"></div></div>`;
  let last = null;

  function current(c) {
    if (!c || c.closed) return '';
    const r = c.roulette;
    const loser = r ? `<p>💀 <b>${esc(c.loser.name)}</b> ${r.bet ? `a misé ${r.bet} pts sur ${COLOR[r.color]} : ${r.number} ${COLOR[colorOf(r.number)]}, <b class="${r.payout > r.bet ? 'good' : 'bad'}">${r.payout > r.bet ? '+' : '−'}${r.bet} pts</b>` : 'n\'avait aucun point à miser'}</p>`
      : `${c.loser ? `<p>💀 Perdant : <b>${esc(c.loser.name)}</b>${c.rouletteWaiting ? ` · doit choisir rouge ou noir (${c.loser.points} pts en jeu)` : ''}</p>` : '<p class="muted">À la fin de la game, désigne le perdant : ce sera annoncé partout.</p>'}
        <form id="hpLoserForm" class="form"><select id="hpLoser" class="wide" aria-label="Le perdant" required>${options('Qui a perdu ?', profiles, c.loser?.id)}</select>
          <button class="${c.loser ? '' : 'go'}">${c.loser ? 'Changer le perdant' : '💀 Désigner le perdant'}</button>${c.rouletteWaiting ? '<button type="button" id="hpAutoSpin">🎡 Tirer à sa place</button>' : ''}</form>`;
    return `<p class="muted">${esc(c.title)}</p><p class="big-text">${esc(c.icon)} ${esc(c.text)}</p>
      <p>${c.game ? `<span class="tag">${esc(c.game)}</span> ` : ''}<span class="tag">${KIND[c.kind] || ''}</span> <span class="tag hot" id="hpStatus"></span></p>
      ${loser}<button type="button" id="hpClose">Terminer ce happening</button>`;
  }
  function status() {
    const s = $('#hpStatus');
    if (!s || !last?.current) return;
    const left = Math.ceil((last.current.at + last.revealDelay - now()) / 1000);
    s.textContent = left > 0 ? `sur les écrans dans ${left} s` : 'annoncé';
  }
  setInterval(status, 1000);

  const row = (h, pick) => `<div class="line keep"><i>${esc(h.icon)}</i><div><b>${esc(h.text)}</b><small>${esc(h.title)}${h.kind !== 'message' ? ` · ${KIND[h.kind]}` : ''}</small></div>
    <span>${pick ? `<button type="button" data-launch="${esc(h.id)}">Lancer</button>` : `<button type="button" class="off" data-delhap="${esc(h.id)}">Supprimer</button>`}</span></div>`;

  every(['direct', 'catalogue'], async () => {
    last = await api('GET', '/api/admin/happenings');
    const running = last.current && !last.current.closed;
    $('#happeningBox').classList.toggle('hot', !!running);
    paint($('#hpCurrent'), current(last.current));
    $('#hpStart').hidden = !!running;
    const a = last.asmr;
    paint($('#hpAsmr'), a ? `<div class="line"><i>🎧</i><div>ASMR dans les oreilles de <b>${esc(a.name)}</b><small>${a.startAt > now() ? 'démarre dans quelques secondes' : `depuis ${Math.round((now() - a.startAt) / 60000)} min`}</small></div>
      <span><button type="button" class="go" id="hpAsmrStop">Couper l'ASMR</button></span></div>` : '');
    if (!$('#hpGame').options.length) $('#hpGame').innerHTML = '<option value="">Pour quel jeu ? (facultatif)</option>' + last.games.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
    paint($('#hpPick'), last.list.map((h) => row(h, true)).join('') || '<p class="empty">Liste vide : ajoute un happening dans le Catalogue.</p>');
    paint($('#hpList'), last.list.map((h) => row(h)).join('') || '<p class="empty">Aucun happening. Ajoute le premier juste au-dessus.</p>');
    status();
  });

  const launch = (happeningId) => act(() => api('POST', '/api/admin/happening', { happeningId, gameId: $('#hpGame').value || undefined }), 'Happening lancé, annonce dans quelques secondes');
  live.addEventListener('click', (e) => {
    const t = e.target;
    if (t.id === 'hpRandom') launch();
    if (t.dataset.launch) launch(t.dataset.launch);
    if (t.id === 'hpClose' && ((last.current.loser && !last.current.rouletteWaiting) || confirm(last.current.loser ? 'La roulette du perdant n\'est pas tirée. Terminer quand même ?' : 'Aucun perdant désigné. Terminer quand même ?'))) act(() => api('POST', '/api/admin/happening/close', {}), 'Happening terminé');
    if (t.id === 'hpAutoSpin' && confirm('Faire tourner la roulette à sa place ? (couleur au hasard, tous ses points)')) act(() => api('POST', '/api/admin/happening/roulette', {}), 'Roulette lancée');
    if (t.id === 'hpAsmrStop') act(() => api('POST', '/api/admin/asmr/stop', {}), 'ASMR coupé');
  });
  live.addEventListener('submit', (e) => {
    e.preventDefault();
    const profileId = $('#hpLoser').value;
    act(() => api('POST', '/api/admin/happening/loser', { profileId }), `Perdant : ${Admin.nameOf(profileId)}`, e.target);
  });
  list.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    act(() => api('POST', '/api/admin/happenings', { icon: f.icon.value, title: f.title.value.trim() || undefined, text: f.text.value, kind: f.kind.value }), 'Happening ajouté', f);
  });
  list.addEventListener('click', (e) => {
    const id = e.target.dataset.delhap;
    if (id && confirm('Supprimer ce happening de la liste ?')) act(() => api('DELETE', `/api/admin/happenings/${id}`), 'Happening supprimé');
  });
})();
