// Admin, onglet « Joueurs » : une ligne par joueur, on l'ouvre pour donner des points, un trophée, de l'XP…
(() => {
  const { slot, avatar, paint, act, on } = Admin;
  const el = slot('players');
  el.innerHTML = '<div class="card" id="players"></div>';
  const time = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;

  function sheet(p, s) {
    const mine = s.awards.filter((a) => a.profileId === p.id);
    const won = mine.map((a) => {
      const t = s.trophies.find((x) => x.id === a.trophyId);
      return t ? `<span class="chip">${esc(t.icon)} ${esc(t.name)}<button type="button" data-revoke="${a.id}" title="Retirer ce trophée" aria-label="Retirer ${esc(t.name)}">✕</button></span>` : '';
    }).join('');
    const adj = s.adjustments.filter((a) => a.profileId === p.id).reverse().map((a) =>
      `<span class="chip"><b class="${a.delta > 0 ? 'good' : 'bad'}">${a.delta > 0 ? '+' : ''}${a.delta}</b> ${esc(a.reason || 'sans raison')}<button type="button" data-deladj="${a.id}" title="Annuler" aria-label="Annuler ces points">✕</button></span>`).join('');
    const missing = s.trophies.filter((t) => !mine.some((a) => a.trophyId === t.id));
    const group = (label, list) => (list.length ? `<optgroup label="${label}">${list.map((t) => `<option value="${t.id}">${esc(t.icon)} ${esc(t.name)} (${t.points} pts)</option>`).join('')}</optgroup>` : '');
    return `<h3>Points</h3>
      <form class="form" data-points="${p.id}">
        <input name="amount" type="number" min="1" placeholder="Points" aria-label="Nombre de points" required>
        ${[10, 25, 50].map((n) => `<button type="button" data-fill="${n}">${n}</button>`).join('')}
        <input name="reason" class="wide" placeholder="Raison (facultatif, le joueur la voit)" aria-label="Raison">
        <button class="go" value="1">+ Donner</button><button value="-1" class="off">− Retirer</button>
      </form>
      ${adj ? `<div class="chips">${adj}</div>` : ''}
      <h3>Trophées</h3>
      ${missing.length ? `<form class="form" data-give="${p.id}"><select name="trophyId" class="wide" aria-label="Trophée à donner" required><option value="">Choisir un trophée…</option>
        ${group('À décerner', missing.filter((t) => !t.auto))}${group('Automatiques', missing.filter((t) => t.auto))}</select><button class="go">Donner</button></form>` : ''}
      <div class="chips">${won || '<span class="muted">Aucun trophée</span>'}</div>
      <h3>XP et détails</h3>
      <form class="form" data-xp="${p.id}"><input name="amount" type="number" min="1" placeholder="XP" aria-label="Quantité d'XP" required>
        <button class="go" value="1">+ Donner</button><button value="-1" class="off">− Retirer</button><small>60 XP = 1 h de jeu</small></form>
      <p><small>${p.xp ?? 0} XP · ${time(p.minutesPlayed || 0)} de jeu · ${p.earned} pts gagnés · ${p.spent} dépensés</small></p>
      <label><input type="checkbox" data-orga="${p.id}"${p.orga ? ' checked' : ''}> Organisateur (certains gages ne peuvent pas lui être envoyés)</label>
      <h3>Compte</h3>
      <p><small>Remise à zéro : il garde son nom et son avatar, et repart à ${s.startPoints ?? 100} pts, niveau 1, sans trophée. Suppression : le compte disparaît.
        Dans les deux cas, ses gages (envoyés et reçus) et ses dons sont effacés : ses potes récupèrent ou perdent les points qui vont avec.</small></p>
      <div class="chips"><button type="button" class="off" data-reset="${p.id}">↺ Remettre à zéro</button><button type="button" class="off" data-delprofile="${p.id}">✕ Supprimer le joueur</button></div>`;
  }

  on((s) => paint($('#players'), profiles.map((p, i) => `<details class="row" data-key="${p.id}">
      <summary><i class="muted">${i + 1}</i>${avatar(p)}<div><b>${esc(p.name)}</b>${p.orga ? ' <span class="tag">orga</span>' : ''}<br><small>niv. ${p.level ?? 1} · ${p.points} à dépenser</small></div><span class="pts">${p.total} pts</span></summary>
      <div class="body">${sheet(p, s)}</div></details>`).join('') || '<p class="empty">Aucun joueur pour l\'instant : ils créent leur profil sur le site ou dans le launcher.</p>'));

  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, { points, xp, give } = f.dataset;
    const n = Number(e.submitter?.value || 1) * Number(f.amount?.value), who = Admin.nameOf(points || xp || give), signed = `${n > 0 ? '+' : ''}${n}`;
    if (points) act(() => api('POST', '/api/adjustments', { profileId: points, delta: n, reason: f.reason.value }), `${signed} pts pour ${who}`, f);
    if (xp) act(() => api('POST', '/api/admin/xp', { profileId: xp, delta: n }), `${signed} XP pour ${who}`, f);
    if (give) act(() => api('POST', '/api/awards', { trophyId: f.trophyId.value, profileId: give }), `Trophée donné à ${who}`, f);
  });
  el.addEventListener('click', (e) => {
    const { revoke, deladj, fill, reset, delprofile } = e.target.dataset;
    if (reset && confirm(`Remettre ${Admin.nameOf(reset)} à zéro ?\n\nXP, trophées, points, tickets, casino, gages envoyés et reçus, dons : tout est effacé. Impossible d'annuler.`)) {
      act(() => api('POST', `/api/admin/profiles/${reset}/reset`), `${Admin.nameOf(reset)} repart de zéro`);
    }
    if (delprofile) {
      const name = Admin.nameOf(delprofile);
      const typed = prompt(`Supprimer définitivement ${name} et tout ce qui le concerne ?\n\nPour confirmer, tape son nom :`);
      if (typed !== null && typed.trim().toLowerCase() === name.toLowerCase()) act(() => api('DELETE', `/api/admin/profiles/${delprofile}`), `${name} supprimé`);
      else if (typed !== null) alert('Nom différent : rien n\'a été supprimé.');
    }
    if (fill) Object.assign(e.target.form.amount, { value: fill, _typed: Date.now() }); // _typed : pas effacé par l'actualisation
    if (revoke && confirm('Retirer ce trophée à ce joueur ?')) act(() => api('DELETE', `/api/awards/${revoke}`), 'Trophée retiré');
    if (deladj && confirm('Annuler ces points ?')) act(() => api('DELETE', `/api/adjustments/${deladj}`), 'Annulé');
  });
  el.addEventListener('change', (e) => {
    const { orga } = e.target.dataset;
    if (orga) act(() => api('PUT', `/api/admin/profiles/${orga}`, { orga: e.target.checked }), e.target.checked ? 'Marqué comme orga' : 'N\'est plus orga');
  });
})();
