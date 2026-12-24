// Admin : équipes de 2 et dons (« Joueurs »), Killer, Wrapped et messages anonymes (« Animations »). Voir server/bonus.js.
// Les demandes du Killer à trancher sont dans « À traiter » (todo-admin.js).
(() => {
  const { slot, paint, act, on, options, shared } = Admin;
  slot('teams').innerHTML = `<div class="card"><h2>Équipes de 2</h2><div id="teamsList"></div>
    <details class="fold"><summary>Nouvelle équipe</summary><form class="form" id="newTeam"><input name="name" class="wide" placeholder="Nom de l'équipe" maxlength="30" aria-label="Nom de l'équipe" required>
      <select name="a" aria-label="Premier joueur" required></select><select name="b" aria-label="Deuxième joueur" required></select><button class="go">Créer</button></form></details></div>`;
  slot('gifts').innerHTML = '<div class="card"><h2>Dons entre joueurs</h2><div id="giftsList"></div></div>';
  slot('killer').innerHTML = `<div class="card"><div class="head"><h2>Killer</h2><span id="killerState" class="tag"></span></div>
    <p class="muted">Chacun reçoit en secret une cible et une mission. +30 pts par victime, +100 pour le dernier survivant.</p>
    <div class="form"><button type="button" class="go" id="killerStart"></button><button type="button" class="off" id="killerStop">Arrêter la partie</button></div>
    <details class="fold"><summary>Voir les cibles et missions (spoiler !)</summary><div id="killerTable"></div></details>
    <details class="fold"><summary>Modifier les missions</summary><form id="killerMissions"><textarea name="missions" rows="10" aria-label="Missions, une par ligne"></textarea>
      <div class="form" style="margin-top:8px"><button class="go">Enregistrer</button><small>Une mission par ligne</small></div></form></details></div>`;
  slot('wrapped').innerHTML = `<div class="card"><div class="head"><h2>Wrapped de fin de LAN</h2><span id="wrappedState" class="tag"></span></div>
    <p class="muted">Le récap de chaque joueur et les awards de la LAN.</p>
    <div class="form"><button type="button" class="go" id="wrappedBtn"></button><button type="button" id="wrappedPreview">Voir les awards</button></div><div id="wrappedList"></div></div>`;
  slot('confessions').innerHTML = `<div class="card"><h2>Messages anonymes</h2><p class="muted">Même ici, impossible de savoir qui les a écrits. Tu peux seulement supprimer un message déplacé.</p><div id="confessList"></div></div>`;

  on((s, d) => {
    paint($('#teamsList'), d.teams.map((t, i) => `<div class="line"><i>${i ? '🤝' : '👑'}</i><div><b>${esc(t.name)}</b> <span class="pts">${t.points} pts</span><small>${t.members.map((m) => esc(m.name)).join(' + ')}</small></div>
      <span><button type="button" data-trophy="${t.id}">🏆 Champions</button><button type="button" class="off" data-delteam="${t.id}">Supprimer</button></span></div>`).join('') || '<p class="empty">Aucune équipe pour l\'instant.</p>');
    const f = $('#newTeam'), opts = options('Joueur…');
    if (f._opts !== opts && !f.a.value && !f.b.value) { f._opts = opts; f.a.innerHTML = f.b.innerHTML = opts; }
    paint($('#giftsList'), d.gifts.slice(0, 50).map((g) => `<div class="line keep"><div><b>${esc(g.from)}</b> → <b>${esc(g.to)}</b> : <span class="pts">${g.amount} pts</span>${g.message ? `<small>« ${esc(g.message)} »</small>` : ''}</div>
      <span><button type="button" class="off" data-delgift="${g.id}">Annuler</button></span></div>`).join('') || '<p class="empty">Aucun don pour l\'instant.</p>');

    const k = d.killer;
    $('#killerState').textContent = k.active ? `en cours · ${k.alive}/${k.players} survivants` : k.finished ? `terminé · ${k.winner?.name || '?'} a gagné` : 'pas lancé';
    $('#killerState').classList.toggle('on', k.active);
    $('#killerStart').textContent = k.active || k.finished ? 'Relancer une partie' : 'Lancer avec tous les joueurs';
    $('#killerStart').classList.toggle('go', !k.active);
    $('#killerStop').hidden = !k.active;
    paint($('#killerTable'), k.table.map((r) => `<div class="line keep"><i>${r.alive ? '🎯' : '☠️'}</i><div><b>${esc(r.name)}</b> ${r.alive ? `→ ${esc(r.target)}<small>${esc(r.mission)}</small>` : `<small>éliminé par ${esc(r.killedBy || '?')}</small>`}</div>
      <span class="muted">${r.kills} victime${r.kills > 1 ? 's' : ''}</span></div>`).join('') || '<p class="empty">Pas de partie en cours.</p>');
    const ta = $('#killerMissions textarea');
    if (!ta._dirty && document.activeElement !== ta) ta.value = k.missions.join('\n');

    $('#wrappedState').textContent = d.wrappedOpen ? 'visible par les joueurs' : 'caché';
    $('#wrappedState').classList.toggle('on', d.wrappedOpen);
    $('#wrappedBtn').textContent = d.wrappedOpen ? 'Cacher le Wrapped' : 'Dévoiler à tout le monde';
    paint($('#confessList'), d.confessions.map((c) => `<div class="line keep"><div>« ${esc(c.text)} »</div><span><button type="button" class="off" data-delconfess="${c.id}">Supprimer</button></span></div>`).join('') || '<p class="empty">Aucun message.</p>');
  });

  $('#newTeam').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    act(() => api('POST', '/api/admin/teams', { name: f.name.value, members: [f.a.value, f.b.value] }), 'Équipe créée', f);
  });
  $('main').addEventListener('click', (e) => {
    const { trophy, delteam, delgift, delconfess } = e.target.dataset;
    if (trophy && confirm('Donner le trophée « Équipe championne » (+50 pts chacun) aux 2 membres de cette équipe ?')) act(() => api('POST', `/api/admin/teams/${trophy}/trophy`), 'Trophée donné à l\'équipe');
    if (delteam && confirm('Supprimer cette équipe ?')) act(() => api('DELETE', `/api/admin/teams/${delteam}`), 'Équipe supprimée');
    if (delgift && confirm('Annuler ce don ? Les points reviennent au donneur.')) act(() => api('DELETE', `/api/admin/gifts/${delgift}`), 'Don annulé');
    if (delconfess && confirm('Supprimer ce message ?')) act(() => api('DELETE', `/api/admin/confessions/${delconfess}`), 'Message supprimé');
  });
  $('#killerStart').addEventListener('click', () => {
    if (shared.bonus?.killer.active && !confirm('Une partie est en cours : la relancer efface tout (cibles, éliminations). Sûr ?')) return;
    act(() => api('POST', '/api/admin/killer/start', {}), 'Killer lancé, chacun a sa cible');
  });
  $('#killerStop').addEventListener('click', () => { if (confirm('Arrêter la partie de Killer ?')) act(() => api('POST', '/api/admin/killer/stop', {}), 'Partie arrêtée'); });
  $('#killerMissions').addEventListener('input', (e) => { e.target._dirty = true; });
  $('#killerMissions').addEventListener('submit', (e) => {
    e.preventDefault();
    const ta = e.target.missions;
    act(async () => { await api('POST', '/api/admin/killer/missions', { missions: ta.value }); ta._dirty = false; }, 'Missions enregistrées');
  });
  $('#wrappedBtn').addEventListener('click', () => {
    const open = !shared.bonus?.wrappedOpen;
    if (open && !confirm('Montrer le Wrapped à tous les joueurs maintenant ?')) return;
    act(() => api('POST', '/api/admin/wrapped', { open }), open ? 'Wrapped dévoilé' : 'Wrapped caché');
  });
  $('#wrappedPreview').addEventListener('click', async () => {
    try {
      const { awards } = await api('GET', '/api/wrapped');
      $('#wrappedList').innerHTML = awards.map((a) => `<div class="line keep"><i>${esc(a.icon)}</i><div>${esc(a.label)}<small>${esc(a.name)} · ${esc(a.value)} ${esc(a.unit)}</small></div></div>`).join('') || '<p class="empty">Pas encore assez de données.</p>';
    } catch (err) { showErr(err); }
  });
})();
