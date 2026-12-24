// Admin, onglet « En direct » : tout ce qui attend une décision de l'orga, au même endroit.
// Demandes du Killer, défis ruby à trancher, tickets présentés, gages IRL à valider (ceux « sur le PC » se font tout seuls).
(() => {
  const { slot, nameOf, when, paint, act, on } = Admin;
  const SHOWN = 6; // au-delà, repliés
  const el = slot('todo');
  el.innerHTML = '<div class="card"><h2>À traiter</h2><div id="todo"></div></div>';
  const b = (id) => `<b>${esc(nameOf(id))}</b>`;
  const line = (icon, text, sub, buttons) => `<div class="line"><i>${icon}</i><div>${text}<small>${sub}</small></div><span>${buttons}</span></div>`;

  on((s, bonus) => {
    const list = [
      ...bonus.killer.claims.map((c) => line('🔪', `<b>${esc(c.killer)}</b> dit avoir eu <b>${esc(c.victim)}</b>`,
        `« ${esc(c.mission)} » · ${c.status === 'no' ? 'contesté par la cible' : 'la cible n\'a pas encore répondu'}`,
        `<button type="button" class="go" data-claim="${c.id}" data-yes="1">Valider</button><button type="button" class="off" data-claim="${c.id}">Refuser</button>`)),
      ...s.purchases.filter((u) => !u.used && !u.refunded && !u.effect).reverse().map((u) => line(u.diamond ? '💎' : u.ruby ? '♦️' : '🎫',
        `${b(u.profileId)} : ${esc(u.name)}`, `${u.ruby ? `Ticket ${esc(u.person)} · ` : ''}acheté ${when(u.at)}`,
        (u.win ? `<button type="button" class="go" data-ticket="${u.id}" data-field="won">🏆 Gagné (+${u.cost * u.win})</button><button type="button" data-ticket="${u.id}" data-field="used">Perdu</button>`
          : `<button type="button" class="go" data-ticket="${u.id}" data-field="used">✔ Utilisé</button>`)
          + `<button type="button" class="off" data-ticket="${u.id}" data-field="refunded">Rembourser</button>`)),
      ...s.inflictions.filter((i) => !i.done && !i.blocked && !i.action).reverse().map((i) => line(esc(i.icon || '😈'), `${b(i.toId)} doit faire : ${esc(i.name)}`,
        `envoyé par ${esc(nameOf(i.fromId))} · ${when(i.at)}`,
        `<button type="button" class="go" data-done="${i.id}">✔ Fait</button><button type="button" class="off" data-cancel="${i.id}">Annuler</button>`)),
    ];
    paint($('#todo'), !list.length ? '<p class="empty">Rien à trancher pour l\'instant ✔</p>' : list.slice(0, SHOWN).join('')
      + (list.length > SHOWN ? `<details class="fold" data-key="more"><summary>Voir les ${list.length - SHOWN} autres</summary>${list.slice(SHOWN).join('')}</details>` : ''));
    $('#todoCount').hidden = !list.length;
    $('#todoCount').textContent = list.length;
  });

  el.addEventListener('click', (e) => {
    const { claim, yes, ticket, field, done, cancel } = e.target.dataset;
    if (claim) act(() => api('POST', `/api/admin/killer/claims/${claim}`, { yes: !!yes }), yes ? 'Élimination validée' : 'Demande refusée');
    if (ticket && (field !== 'refunded' || confirm('Rembourser ce ticket ? Le joueur récupère ses points.'))) {
      act(() => api('POST', `/api/ticket-purchases/${ticket}`, { [field]: true }), { won: 'Défi gagné, points versés', used: 'C\'est noté', refunded: 'Ticket remboursé' }[field]);
    }
    if (done) act(() => api('POST', `/api/inflictions/${done}/done`, { done: true }), 'Gage validé');
    if (cancel && confirm('Annuler ce gage ? L\'acheteur récupère ses points.')) act(() => api('DELETE', `/api/inflictions/${cancel}`), 'Gage annulé, points rendus');
  });
})();
