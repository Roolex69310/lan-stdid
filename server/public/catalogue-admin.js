// Admin, onglet « Catalogue » : trophées, tickets et gages (créer, retirer, historique). Les happenings y sont ajoutés
// par happening-admin.js. Une seule rubrique affichée à la fois.
(() => {
  const { slot, nameOf, when, paint, act, on, options } = Admin;
  const SUBS = ['trophies', 'tickets', 'gages', 'happenings'];
  function sub(name) {
    for (const s of SUBS) slot(s).hidden = s !== name;
    for (const b of document.querySelectorAll('.subnav button')) b.setAttribute('aria-pressed', String(b.dataset.sub === name));
  }
  $('.subnav').addEventListener('click', (e) => { if (e.target.dataset.sub) sub(e.target.dataset.sub); });
  sub('trophies');
  const b = (id) => `<b>${esc(nameOf(id))}</b>`;

  // ---------- Trophées ----------
  slot('trophies').innerHTML = `<div class="card">
    <details class="fold"><summary>Nouveau trophée</summary><form class="form" id="newTrophy">
      <input name="icon" class="emoji" value="🏆" maxlength="4" aria-label="Emoji"><input name="name" class="wide" placeholder="Nom (ex : Roi du headshot)" aria-label="Nom" required>
      <select name="tier" aria-label="Grade"><option value="bronze">🥉 Bronze · 5 pts</option><option value="silver" selected>🥈 Argent · 15 pts</option><option value="gold">🥇 Or · 30 pts</option></select>
      <select name="category" aria-label="Catégorie"><option value="jeu">En jeu</option><option value="irl">IRL</option></select>
      <textarea name="description" class="full" rows="2" placeholder="Quête à accomplir (ex : faire 3 headshots d'affilée)" aria-label="Description"></textarea><button class="go">Créer</button></form></details>
    <div id="trophies"></div>
    <details class="fold"><summary>Trophées automatiques <span class="tag" id="autoCount"></span></summary><p><small>Le site les donne tout seul. Platine = tous les trophées marqués « platine » ; la course, les jeux, les secrets et tes trophées sont en bonus.</small></p><div id="autoTrophies"></div></details></div>`;

  // Grade (comme tierOf() de server.js : les anciens trophées sans grade le déduisent de leurs points)
  const TIER = { bronze: '🥉 Bronze', silver: '🥈 Argent', gold: '🥇 Or', platinum: '💎 Platine' };
  const tierOf = (t) => (TIER[t.tier] ? t.tier : (t.points || 0) <= 10 ? 'bronze' : (t.points || 0) <= 20 ? 'silver' : 'gold');
  function trophyRow(t, s) {
    const holders = s.awards.filter((a) => a.trophyId === t.id);
    const tags = [TIER[tierOf(t)], t.core && 'platine', t.course && 'course', t.secret && 'secret', t.category === 'irl' && 'IRL'].filter(Boolean);
    return `<details class="row" data-key="${t.id}"><summary><i>${esc(t.icon)}</i><div><b>${esc(t.name)}</b>${tags.map((x) => ` <span class="tag">${esc(x)}</span>`).join('')}<br>
        <small>${holders.length ? holders.map((a) => esc(nameOf(a.profileId))).join(', ') : 'personne ne l\'a encore'}</small></div><span class="pts">${t.points} pts</span></summary>
      <div class="body"><p>${esc(t.description)}</p>
        <form class="form" data-award="${t.id}"><select name="profileId" aria-label="Joueur" required>${options('Donner à…', profiles.filter((p) => !holders.some((a) => a.profileId === p.id)))}</select>
          <input name="note" class="wide" placeholder="Note (facultatif)" aria-label="Note"><button class="go">Donner</button></form>
        <div class="chips">${holders.map((a) => `<span class="chip">${esc(nameOf(a.profileId))}<button type="button" data-revoke="${a.id}" title="Retirer" aria-label="Retirer à ${esc(nameOf(a.profileId))}">✕</button></span>`).join('')}</div>
        <button type="button" class="off" data-deltrophy="${t.id}">Supprimer ce trophée</button></div></details>`;
  }

  // ---------- Tickets ----------
  slot('tickets').innerHTML = `<div class="card">
    <details class="fold"><summary>Nouveau ticket d'or</summary><form class="form" id="newReward">
      <input name="name" class="wide" placeholder="Nom (ex : Je choisis la pizza)" aria-label="Nom" required><input name="cost" type="number" value="100" min="1" aria-label="Prix"> pts
      <textarea name="description" class="full" rows="2" placeholder="Description (ex : à présenter à l'orga)" aria-label="Description"></textarea><button class="go">Mettre en vente</button></form></details>
    <div id="rewards"></div></div>
    <div class="card"><h2>Tickets achetés</h2><div id="ticketPurchases"></div></div>`;

  function ticketRow(r) {
    const locked = Date.parse(r.unlockAt || '') > Date.now();
    const info = [r.ruby && `Ticket ${esc(r.person)}`, r.effect && 'agit tout seul', r.win && `gagné : +${r.cost * r.win} pts`, r.max && `${r.max} exemplaire${r.max > 1 ? 's' : ''}`,
      r.perPlayer && `${r.perPlayer} essai${r.perPlayer > 1 ? 's' : ''} par joueur`, locked && `🔒 en vente ${when(r.unlockAt)}`].filter(Boolean).map((x) => `<span class="tag">${x}</span>`).join(' ');
    return `<details class="row" data-key="${r.id}"><summary><i>${r.diamond ? '💎' : r.ruby ? '♦️' : '🎫'}</i><div><b>${esc(r.name)}</b><br>${info}</div><span class="pts">${r.cost} pts</span></summary>
      <div class="body"><p>${esc(r.description)}</p>
        ${locked ? `<button type="button" data-unlock-time="${r.id}" data-at="${esc(r.unlockAt)}">Changer l'heure</button> <button type="button" data-unlock="${r.id}">🔓 Débloquer maintenant</button> ` : ''}
        <button type="button" class="off" data-delreward="${r.id}">Retirer de la vente</button></div></details>`;
  }
  function purchaseRow(u) {
    const state = u.refunded ? 'remboursé' : u.won ? `gagné, +${u.cost * u.win} pts` : u.used ? (u.win ? 'perdu' : u.effect ? 'déclenché' : 'utilisé') : u.effect ? 'en réserve' : u.win ? 'défi à jouer' : 'à utiliser';
    const button = (field, val, label, cls = '') => `<button type="button" class="${cls}" data-ticket="${u.id}" data-field="${field}" data-val="${val}">${label}</button>`;
    return `<div class="line"><i>${u.diamond ? '💎' : u.ruby ? '♦️' : '🎫'}</i><div>${b(u.profileId)} : ${esc(u.name)}<small>${when(u.at)} · ${u.cost} pts · ${state}</small></div>
      <span>${u.refunded ? button('refunded', '', 'Annuler le remboursement') : u.used ? button('used', '', u.win ? 'Annuler le résultat' : 'Remettre à utiliser')
        : u.effect ? '' : u.win ? button('won', 1, '🏆 Gagné', 'go') + button('used', 1, 'Perdu') : button('used', 1, '✔ Utilisé', 'go')}
        ${u.refunded ? '' : button('refunded', 1, 'Rembourser', 'off')}</span></div>`;
  }

  // ---------- Gages ----------
  slot('gages').innerHTML = `<div class="card">
    <details class="fold"><summary>Nouveau gage</summary><form class="form" id="newForfeit">
      <input name="icon" class="emoji" value="😈" maxlength="4" aria-label="Emoji"><input name="name" class="wide" placeholder="Nom (ex : 10 pompes)" aria-label="Nom" required>
      <input name="cost" type="number" value="40" min="1" aria-label="Prix"> pts
      <textarea name="description" class="full" rows="2" placeholder="Ce que la victime doit faire" aria-label="Description"></textarea>
      <label class="full"><input type="checkbox" name="notForOrga" value="1"> Ne peut pas être envoyé aux orgas</label><button class="go">Ajouter</button></form></details>
    <div id="forfeits"></div></div>
    <div class="card"><h2>Gages envoyés</h2><div id="inflictions"></div></div>`;
  const forfeitRow = (f) => `<div class="line keep"><i>${esc(f.icon)}</i><div><b>${esc(f.name)}</b> <span class="pts">${f.cost} pts</span>${f.action ? ' <span class="tag">sur le PC</span>' : ''}${f.notForOrga ? ' <span class="tag">pas les orgas</span>' : ''}${f.daily ? ` <span class="tag">${esc(f.lock || '1 par jour')}</span>` : ''}
      <small>${esc(f.description)}</small></div><span><button type="button" class="off" data-delforfeit="${f.id}">Retirer</button></span></div>`;
  const inflictionRow = (i) => `<div class="line"><i>${esc(i.icon)}</i><div>${b(i.fromId)} → ${b(i.toId)} : ${esc(i.name)}
      <small>${when(i.at)} · ${i.cost} pts${i.done ? ' · fait' : ''}${i.blocked ? ' · bloqué par un bouclier' : ''}${i.reversedBy ? ` · renvoyé par ${esc(nameOf(i.reversedBy))}` : ''}</small>
      ${i.message ? `« ${esc(i.message)} »` : ''}${i.image ? `<a href="${esc(i.image)}" target="_blank" rel="noopener">voir l'image</a>` : ''}</div>
      <span><button type="button" data-done="${i.id}" data-val="${i.done ? '' : 1}">${i.done ? 'Remettre à faire' : '✔ Fait'}</button><button type="button" class="off" data-cancel="${i.id}">Annuler</button></span></div>`;

  // Historique : les 8 derniers, le reste replié
  const history = (rows, empty) => (!rows.length ? `<p class="empty">${empty}</p>` : rows.slice(0, 8).join('')
    + (rows.length > 8 ? `<details class="fold" data-key="old"><summary>Voir les ${rows.length - 8} plus anciens</summary>${rows.slice(8).join('')}</details>` : ''));

  on((s) => {
    const auto = s.trophies.filter((t) => t.auto);
    paint($('#trophies'), s.trophies.filter((t) => !t.auto).map((t) => trophyRow(t, s)).join('') || '<p class="empty">Aucun trophée à décerner. Crée le premier juste au-dessus.</p>');
    paint($('#autoTrophies'), auto.map((t) => trophyRow(t, s)).join(''));
    $('#autoCount').textContent = auto.length;
    const rank = (r) => (r.diamond ? 0 : r.ruby ? 2 : 1); // comme sur le site : diamant, or, ruby
    paint($('#rewards'), [...s.rewards].sort((x, y) => rank(x) - rank(y)).map(ticketRow).join('') || '<p class="empty">Aucun ticket en vente.</p>');
    paint($('#ticketPurchases'), history([...s.purchases].reverse().map(purchaseRow), 'Aucun ticket acheté pour l\'instant.'));
    paint($('#forfeits'), s.forfeits.map(forfeitRow).join('') || '<p class="empty">Aucun gage en boutique.</p>');
    paint($('#inflictions'), history([...s.inflictions].reverse().map(inflictionRow), 'Aucun gage envoyé pour l\'instant.'));
  });

  $('#tab-catalogue').addEventListener('submit', (e) => {
    const f = e.target, body = Object.fromEntries(new FormData(f));
    if (f.id === 'newTrophy') act(() => api('POST', '/api/trophies', body), 'Trophée créé', f);
    else if (f.id === 'newReward') act(() => api('POST', '/api/rewards', body), 'Ticket en vente', f);
    else if (f.id === 'newForfeit') act(() => api('POST', '/api/forfeits', body), 'Gage ajouté', f);
    else if (f.dataset.award) act(() => api('POST', '/api/awards', { trophyId: f.dataset.award, ...body }), `Trophée donné à ${nameOf(body.profileId)}`, f);
    else return;
    e.preventDefault();
  });

  // Ticket verrouillé (la douche) : nouvelle heure d'ouverture, si le programme bouge. null = annulé
  function askTime(at) {
    const d = new Date(at), two = (n) => String(n).padStart(2, '0');
    const v = prompt("Heure d'ouverture (jour/mois heure:minutes)", `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`);
    if (v === null) return null;
    const m = v.match(/^\s*(\d{1,2})\/(\d{1,2})\s+(\d{1,2})\s*[:h]\s*(\d{2})?\s*$/i);
    if (!m || m[1] < 1 || m[1] > 31 || m[2] < 1 || m[2] > 12 || m[3] > 23 || m[4] > 59) { showErr(new Error('Format attendu : 09/01 20:00')); return null; }
    return new Date(d.getFullYear(), m[2] - 1, m[1], m[3], m[4] || 0).toISOString();
  }

  $('#tab-catalogue').addEventListener('click', (e) => {
    const d = e.target.dataset;
    if (d.revoke && confirm('Retirer ce trophée à ce joueur ?')) act(() => api('DELETE', `/api/awards/${d.revoke}`), 'Trophée retiré');
    if (d.deltrophy && confirm('Supprimer ce trophée et le retirer à tous les joueurs ?')) act(() => api('DELETE', `/api/trophies/${d.deltrophy}`), 'Trophée supprimé');
    if (d.unlock && confirm('Mettre ce ticket en vente tout de suite ?')) act(() => api('PUT', `/api/rewards/${d.unlock}`, { unlockAt: null }), 'Ticket en vente');
    if (d.unlockTime) { const unlockAt = askTime(d.at); if (unlockAt) act(() => api('PUT', `/api/rewards/${d.unlockTime}`, { unlockAt }), `En vente ${when(unlockAt)}`); }
    if (d.delreward && confirm('Retirer ce ticket de la vente ? Ceux déjà achetés restent valables.')) act(() => api('DELETE', `/api/rewards/${d.delreward}`), 'Ticket retiré');
    if (d.ticket && (d.field !== 'refunded' || !d.val || confirm('Rembourser ce ticket ? Le joueur récupère ses points.'))) act(() => api('POST', `/api/ticket-purchases/${d.ticket}`, { [d.field]: !!d.val }), 'C\'est noté');
    if (d.delforfeit && confirm('Retirer ce gage de la boutique ? Ceux déjà envoyés restent.')) act(() => api('DELETE', `/api/forfeits/${d.delforfeit}`), 'Gage retiré');
    if (d.done) act(() => api('POST', `/api/inflictions/${d.done}/done`, { done: !!d.val }), 'C\'est noté');
    if (d.cancel && confirm('Annuler ce gage ? L\'acheteur récupère ses points.')) act(() => api('DELETE', `/api/inflictions/${d.cancel}`), 'Gage annulé, points rendus');
  });
})();
