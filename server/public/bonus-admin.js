// Admin : équipes de 2, Killer, Wrapped de fin de LAN, journal des dons (voir server/bonus.js).
// Utilise api(), showErr() et la variable profiles de la page admin.
(() => {
  const anchor = document.getElementById('casinoBox') || document.getElementById('happyBox');
  if (!anchor) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const box = document.createElement('div');
  box.id = 'bonusBox';
  box.innerHTML = `
    <h2>🤝 Équipes de 2</h2>
    <div class="card">
      <div id="teamsList"></div>
      <form id="newTeam" class="row" style="margin-top:10px; flex-wrap:wrap; gap:8px">
        <input name="name" placeholder="Nom de l'équipe" maxlength="30" required style="flex:1; min-width:140px">
        <select name="a" required></select><select name="b" required></select>
        <button>Créer l'équipe</button>
      </form>
    </div>

    <h2>🔪 Killer</h2>
    <div class="card">
      <p class="muted" style="margin:0 0 8px">Chaque joueur reçoit en secret une cible et une mission. Mission réussie et confirmée par la cible :
        +30 pts, et le tueur récupère la cible et la mission de sa victime. Le dernier survivant gagne +100 pts.</p>
      <div class="row" style="gap:8px; flex-wrap:wrap; align-items:center">
        <span id="killerState" class="tag"></span>
        <button type="button" id="killerStart">Lancer une partie (tous les joueurs)</button>
        <button type="button" id="killerStop">Arrêter</button>
      </div>
      <div id="killerClaims" style="margin-top:10px"></div>
      <details style="margin-top:10px"><summary>Voir les cibles et missions (spoiler !)</summary><div id="killerTable"></div></details>
      <details style="margin-top:10px"><summary>Modifier les missions</summary>
        <form id="killerMissions"><textarea name="missions" rows="10" style="width:100%; margin-top:8px"></textarea>
          <button style="margin-top:6px">Enregistrer les missions (une par ligne)</button></form></details>
    </div>

    <h2>🎁 Wrapped de fin de LAN</h2>
    <div class="card row" style="align-items:center; justify-content:space-between">
      <span>Le récap de chaque joueur + les awards de la LAN <span id="wrappedState" class="tag"></span></span>
      <span class="row" style="gap:8px"><button type="button" id="wrappedPreview">Aperçu (admin)</button><button type="button" id="wrappedBtn">…</button></span>
    </div>

    <h2>🤫 Messages anonymes</h2>
    <div class="card"><p class="muted" style="margin:0 0 8px">Messages anonymes : même ici, impossible de savoir qui les a écrits.
      Tu peux seulement supprimer un message déplacé.</p><div id="confessList"></div></div>

    <h2>🎁 Dons entre joueurs</h2>
    <div id="giftsList" class="card"><p class="muted" style="margin:0">Aucun don pour l'instant.</p></div>`;
  anchor.after(box);
  const $b = (s) => box.querySelector(s);
  let last = null;

  function playerOptions() {
    const list = (typeof profiles !== 'undefined' ? profiles : []).slice().sort((a, b) => a.name.localeCompare(b.name));
    return '<option value="">— joueur —</option>' + list.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  }

  async function load() {
    if (document.getElementById('app')?.hidden) return;
    try {
      const d = await api('GET', '/api/admin/bonus');
      last = d;
      // Équipes
      $b('#teamsList').innerHTML = d.teams.length ? d.teams.map((t, i) => `<div class="row" style="justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--line)">
        <span>${i === 0 ? '👑 ' : ''}<b>${esc(t.name)}</b> · ${t.members.map((m) => esc(m.name)).join(' + ')} · <b>${t.points} pts</b></span>
        <span class="row" style="gap:6px"><button type="button" data-trophy="${t.id}">🏆 Trophée d'équipe</button><button type="button" data-delteam="${t.id}" style="background:#3a2030">Supprimer</button></span></div>`).join('')
        : '<p class="muted" style="margin:0">Aucune équipe. Crée 3 équipes de 2 ci-dessous.</p>';
      const form = $b('#newTeam');
      if (document.activeElement?.form !== form) { const opts = playerOptions(); form.a.innerHTML = opts; form.b.innerHTML = opts; }
      // Killer
      const k = d.killer;
      $b('#killerState').textContent = k.active ? `en cours · ${k.alive}/${k.players} survivants` : k.finished ? `terminé · gagnant : ${k.winner?.name || '?'}` : 'pas lancé';
      $b('#killerStart').textContent = k.active || k.finished ? 'Relancer une nouvelle partie' : 'Lancer une partie (tous les joueurs)';
      $b('#killerStop').hidden = !k.active;
      $b('#killerClaims').innerHTML = k.claims.length ? '<b>Demandes à trancher</b>' + k.claims.map((c) => `<div class="row" style="justify-content:space-between; padding:6px 0">
          <span>${esc(c.killer)} dit avoir eu <b>${esc(c.victim)}</b> — « ${esc(c.mission)} » <span class="tag">${c.status === 'no' ? 'contesté par la cible' : 'en attente de la cible'}</span></span>
          <span class="row" style="gap:6px"><button type="button" data-claim="${c.id}" data-yes="1">Valider</button><button type="button" data-claim="${c.id}" style="background:#3a2030">Refuser</button></span></div>`).join('') : '';
      $b('#killerTable').innerHTML = k.table.length ? `<table style="width:100%; font-size:14px; border-collapse:collapse; margin-top:8px">
          <tr class="muted"><td>Joueur</td><td>Cible</td><td>Mission</td><td>Victimes</td></tr>
          ${k.table.map((r) => `<tr style="${r.alive ? '' : 'opacity:.5'}"><td>${r.alive ? '' : '☠️ '}${esc(r.name)}</td><td>${r.alive ? esc(r.target) : `éliminé par ${esc(r.killedBy || '?')}`}</td><td>${r.alive ? esc(r.mission) : ''}</td><td>${r.kills}</td></tr>`).join('')}</table>`
        : '<p class="muted">Pas de partie en cours.</p>';
      const ta = $b('#killerMissions textarea');
      if (document.activeElement !== ta) ta.value = k.missions.join('\n');
      // Wrapped
      $b('#wrappedState').textContent = d.wrappedOpen ? 'visible par les joueurs' : 'caché';
      $b('#wrappedBtn').textContent = d.wrappedOpen ? 'Cacher le Wrapped' : 'Dévoiler le Wrapped à tout le monde';
      // Messages anonymes (aucun auteur : le serveur ne le connaît pas)
      $b('#confessList').innerHTML = d.confessions.length ? d.confessions.map((c) => `<div class="row" style="justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--line)">
        <span>« ${esc(c.text)} » <span class="tag">anonyme</span></span>
        <button type="button" data-delconfess="${c.id}" style="background:#3a2030">Supprimer</button></div>`).join('')
        : '<p class="muted" style="margin:0">Aucun message.</p>';
      // Dons
      $b('#giftsList').innerHTML = d.gifts.length ? d.gifts.slice(0, 50).map((g) => `<div class="row" style="justify-content:space-between; padding:4px 0">
        <span><b>${esc(g.from)}</b> → <b>${esc(g.to)}</b> : ${g.amount} pts ${g.message ? `<span class="muted">« ${esc(g.message)} »</span>` : ''}</span>
        <button type="button" data-delgift="${g.id}" style="background:#3a2030">Annuler</button></div>`).join('')
        : '<p class="muted" style="margin:0">Aucun don pour l\'instant.</p>';
    } catch (err) { showErr(err); }
  }

  const act = async (fn) => { try { await fn(); showErr(null); await load(); } catch (err) { showErr(err); } };
  $b('#newTeam').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    act(async () => { await api('POST', '/api/admin/teams', { name: f.name.value, members: [f.a.value, f.b.value] }); f.reset(); });
  });
  box.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.delteam && confirm('Supprimer cette équipe ?')) act(() => api('DELETE', '/api/admin/teams/' + t.dataset.delteam));
    if (t.dataset.trophy && confirm("Donner le trophée « Équipe championne » (+50 pts chacun) aux 2 membres de cette équipe ?")) act(() => api('POST', `/api/admin/teams/${t.dataset.trophy}/trophy`));
    if (t.dataset.claim) act(() => api('POST', '/api/admin/killer/claims/' + t.dataset.claim, { yes: !!t.dataset.yes }));
    if (t.dataset.delgift && confirm('Annuler ce don ? Les points reviennent au donneur.')) act(() => api('DELETE', '/api/admin/gifts/' + t.dataset.delgift));
    if (t.dataset.delconfess && confirm('Supprimer ce message ?')) act(() => api('DELETE', '/api/admin/confessions/' + t.dataset.delconfess));
  });
  $b('#killerStart').addEventListener('click', () => {
    if (last?.killer.active && !confirm('Une partie est en cours : la relancer efface tout (cibles, éliminations). Sûr ?')) return;
    act(() => api('POST', '/api/admin/killer/start', {}));
  });
  $b('#killerStop').addEventListener('click', () => { if (confirm('Arrêter la partie de Killer ?')) act(() => api('POST', '/api/admin/killer/stop', {})); });
  $b('#killerMissions').addEventListener('submit', (e) => { e.preventDefault(); act(() => api('POST', '/api/admin/killer/missions', { missions: e.target.missions.value })); });
  $b('#wrappedBtn').addEventListener('click', () => act(() => api('POST', '/api/admin/wrapped', { open: !last?.wrappedOpen })));
  $b('#wrappedPreview').addEventListener('click', async () => {
    try {
      const w = await api('GET', '/api/wrapped');
      alert('Awards de la LAN :\n\n' + (w.awards.map((a) => `${a.icon} ${a.label} : ${a.name} (${a.value} ${a.unit})`).join('\n') || 'Pas encore assez de données.'));
    } catch (err) { showErr(err); }
  });

  new MutationObserver(load).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['hidden'] });
  setInterval(load, 15000);
  load();
})();
