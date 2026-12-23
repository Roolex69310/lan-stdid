// =========================================================
// Bonus de la LAN (côté site) : heure de nuit, équipes, dons de points, Killer, Wrapped.
// Les règles et les données sont sur le serveur (server/bonus.js) ; ici on affiche.
// Chargé après app.js : utilise $, $$, esc, REDUCED, fx, store, toast, state, api, refresh, replay,
// avatarUrl, countUp, timeAgo, show. Marche dans le navigateur comme dans le launcher.
// =========================================================
(() => {
  let data = null;
  let busy = false;

  // ---------- Éléments créés ici (pour ne pas toucher au reste de la page) ----------
  const nightBar = document.createElement('div');
  nightBar.id = 'night';
  nightBar.className = 'night-bar';
  nightBar.hidden = true;
  ($('#happy') || $('.content'))?.after(nightBar);

  const giftModal = document.createElement('div');
  giftModal.id = 'gift';
  giftModal.className = 'modal';
  giftModal.hidden = true;
  giftModal.innerHTML = `
    <form class="hud-panel gift-panel" role="dialog" aria-modal="true" aria-labelledby="gift-title">
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <div class="kicker">// CADEAU</div>
      <h1 id="gift-title">Donner des points</h1>
      <div class="gift-to"><img class="avatar md" alt=""><b></b></div>
      <div class="gift-amounts">${[10, 25, 50, 100].map((v) => `<button type="button" class="btn ghost" data-v="${v}">${v}</button>`).join('')}</div>
      <label class="field"><input id="gift-amount" type="number" min="1" step="1" placeholder=" " required inputmode="numeric"><span>Combien de points ?</span><i></i></label>
      <label class="field"><input id="gift-message" maxlength="100" placeholder=" " autocomplete="off"><span>Un petit mot (facultatif)</span><i></i></label>
      <p class="muted gift-balance"></p>
      <p id="gift-error" class="error"></p>
      <div class="row end">
        <button type="button" class="btn ghost" data-close>Annuler</button>
        <button class="btn primary" id="gift-ok">Donner 🎁</button>
      </div>
    </form>`;
  document.body.append(giftModal);

  const claimModal = document.createElement('div');
  claimModal.id = 'kclaim';
  claimModal.className = 'modal';
  claimModal.hidden = true;
  document.body.append(claimModal);

  const wrappedBtn = document.createElement('button');
  wrappedBtn.type = 'button';
  wrappedBtn.id = 'wrapped-btn';
  wrappedBtn.className = 'btn primary';
  wrappedBtn.innerHTML = '🎁 Ton Wrapped de la LAN';
  wrappedBtn.hidden = true;
  document.body.append(wrappedBtn);

  const wrapped = document.createElement('div');
  wrapped.id = 'wrapped';
  wrapped.hidden = true;
  document.body.append(wrapped);

  // ---------- Chargement ----------
  // Les bonus arrivent avec l'actualisation normale du site (/api/state, toutes les 15 s) : aucune requête en plus.
  function load() {
    if (!state.me || !state.bonus) return;
    data = state.bonus;
    render();
  }
  afterRefresh.push(load);

  function render() {
    renderConfessions();
    renderNowPlaying();
    renderNight();
    renderTeams();
    renderGifts();
    renderKiller();
    renderWrappedButton();
  }

  // =========================================================
  // Messages anonymes (onglet Classement)
  // Le site n'envoie JAMAIS l'identifiant du joueur quand il poste. La clé secrète qui permet de supprimer
  // son message reste uniquement dans ce navigateur (localStorage).
  // =========================================================
  const confessBox = $('#confess');
  const myKeys = () => store.get('confess.keys', {});
  const newKey = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (confessBox) {
    confessBox.innerHTML = `
      <h3 class="sub-title">🤫 Messages anonymes</h3>
      <form class="cf-form">
        <textarea id="cf-text" maxlength="280" rows="2" placeholder="Écris un message… personne ne saura que c'est toi"></textarea>
        <div class="cf-form-row">
          <small class="muted">🔒 100 % anonyme : ni les autres, ni l'orga ne peuvent savoir qui l'a écrit.</small>
          <span class="cf-count muted">0 / 280</span>
          <button class="btn primary">Envoyer 🤫</button>
        </div>
      </form>
      <div class="cf-list"></div>`;
    $('#cf-text').addEventListener('input', (e) => { confessBox.querySelector('.cf-count').textContent = `${e.target.value.length} / 280`; });
    confessBox.querySelector('.cf-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = $('#cf-text').value.trim();
      if (text.length < 3 || busy) return;
      busy = true;
      try {
        const key = newKey();
        // Pas de profileId ici : c'est voulu, le serveur ne doit pas savoir qui poste
        const { id } = await api('POST', '/api/confessions', { text, key });
        store.set('confess.keys', { ...myKeys(), [id]: key });
        $('#cf-text').value = '';
        confessBox.querySelector('.cf-count').textContent = '0 / 280';
        toast('🤫 Message envoyé, en tout anonymat.');
        await refresh();
      } catch (err) { toast(esc(err.message), 'error'); }
      busy = false;
    });
    confessBox.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-cf="delete"]');
      const id = btn?.closest('.cf-card')?.dataset.id;
      const key = id && myKeys()[id];
      if (!key || busy || !confirm('Supprimer ton message ?')) return;
      busy = true;
      try {
        await api('POST', `/api/confessions/${encodeURIComponent(id)}/delete`, { key });
        const k = myKeys(); delete k[id]; store.set('confess.keys', k);
        await refresh();
      } catch (err) { toast(esc(err.message), 'error'); }
      busy = false;
    });
  }

  function renderConfessions() {
    if (!confessBox) return;
    const list = data.confessions || [];
    const box = confessBox.querySelector('.cf-list');
    const keys = myKeys();
    const key = JSON.stringify([list, Object.keys(keys)]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = list.length ? list.map((c, i) => {
      const mine = !!keys[c.id];
      return `<article class="cf-card item ${mine ? 'mine' : ''}" style="--i:${i}" data-id="${esc(c.id)}">
        <div class="cf-quote">${esc(c.text)}</div>
        <div class="cf-meta">${timeAgo(c.at)}${mine ? ' · <span class="cf-you">ton message (toi seul le vois)</span> · <button type="button" class="cf-del" data-cf="delete">Supprimer</button>' : ''}</div>
      </article>`;
    }).join('') : '<p class="muted">Aucun message pour l\'instant.</p>';
  }

  // =========================================================
  // Qui joue à quoi : avatars sur les cartes de l'onglet Jeux
  // =========================================================
  function renderNowPlaying() {
    for (const card of $$('#games .game[data-id]')) {
      const players = state.profiles.filter((p) => p.playing?.game === card.dataset.id);
      let el = card.querySelector('.game-now');
      if (!players.length) { el?.remove(); continue; }
      if (!el) { el = document.createElement('div'); el.className = 'game-now'; card.querySelector('.game-in')?.prepend(el); }
      const html = `<i></i><span>EN JEU</span>${players.map((p) => `<img class="avatar xs" src="${esc(avatarUrl(p))}" alt="" title="${esc(p.name)}">`).join('')}`;
      if (el.innerHTML !== html) el.innerHTML = html;
    }
  }

  // =========================================================
  // Heure de nuit
  // =========================================================
  function renderNight() {
    const on = !!data.night;
    const was = document.body.classList.contains('night');
    document.body.classList.toggle('night', on);
    nightBar.hidden = !on;
    if (on) {
      const n = data.nightInfo;
      nightBar.innerHTML = `<span class="night-moon" aria-hidden="true">🌙</span><b>Heure de nuit</b>
        <span>XP <em>×${n.xpMult}</em> · <em>un tour de roue offert</em> au casino</span>
        <span class="night-until">jusqu'à ${n.to} h</span>`;
      if (!was && store.get('nightSeen', '') !== new Date().toDateString()) {
        store.set('nightSeen', new Date().toDateString());
        toast(`🌙 <b>Heure de nuit</b> jusqu'à ${n.to} h : XP ×${n.xpMult} et un tour de roue offert au casino !`);
      }
    }
  }

  // =========================================================
  // Équipes de 2
  // =========================================================
  function renderTeams() {
    const box = $('#teams');
    const teams = data.teams || [];
    box.hidden = !teams.length;
    if (!teams.length) return;
    const key = JSON.stringify(teams);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const started = teams[0].points > (state.startPoints || 0) * teams[0].members.length; // pas de couronne tant que personne n'a rien gagné
    box.innerHTML = `<h3 class="sub-title">Équipes</h3><div class="teams-grid">${teams.map((t, i) => {
      const mine = t.members.some((m) => m.id === state.me?.id);
      return `<div class="team item ${i === 0 && started ? 'first' : ''} ${mine ? 'mine' : ''}" style="--i:${i}">
        <div class="team-rank">${i === 0 && started ? '👑' : i + 1}</div>
        <div class="team-body">
          <div class="team-name"><span class="tn">${esc(t.name)}</span>${mine ? '<span class="you">TOI</span>' : ''}</div>
          <div class="team-members">${t.members.map((m) => `<span><img class="avatar xs" src="${esc(avatarUrl(m))}" alt="">${esc(m.name)}</span>`).join('')}</div>
        </div>
        <div class="team-pts"><b>${t.points}</b><small>PTS</small></div>
      </div>`;
    }).join('')}</div><h3 class="sub-title">Joueurs</h3>`;
  }

  // =========================================================
  // Dons de points
  // =========================================================
  function renderGifts() {
    const gifts = data.gifts || [];
    $('#gifts-title').hidden = !gifts.length;
    const box = $('#gifts-log');
    const key = JSON.stringify(gifts.map((g) => g.id));
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = gifts.slice(0, 10).map((g, i) => {
        const from = state.profiles.find((p) => p.id === g.fromId), to = state.profiles.find((p) => p.id === g.toId);
        return `<div class="infliction gift-row item ${g.toId === state.me?.id ? 'mine' : ''}" style="--i:${i}">
          <img class="avatar sm" src="${esc(avatarUrl(from || {}))}" alt=""><span class="arrow">🎁</span><img class="avatar sm" src="${esc(avatarUrl(to || {}))}" alt="">
          <div class="grow"><b>${esc(g.from)}</b> donne <b class="gift-amt">${g.amount} pts</b> à <b>${g.toId === state.me?.id ? 'TOI' : esc(g.to)}</b>
            ${g.message ? `<div class="gift-msg">« ${esc(g.message)} »</div>` : ''}<div class="when">${timeAgo(g.at)}</div></div>
        </div>`;
      }).join('');
    }
    // Dons reçus depuis la dernière visite : petite fête
    const seen = store.get('seenGifts', null);
    const mine = gifts.filter((g) => g.toId === state.me?.id);
    if (seen === null) { store.set('seenGifts', mine.map((g) => g.id)); return; }
    const fresh = mine.filter((g) => !seen.includes(g.id));
    if (!fresh.length) return;
    store.set('seenGifts', [...seen, ...fresh.map((g) => g.id)].slice(-200));
    for (const g of fresh) toast(`🎁 <b>${esc(g.from)}</b> t'offre <b>+${g.amount} pts</b>${g.message ? ` — « ${esc(g.message)} »` : ''}`);
    const r = $('#me .me-points')?.getBoundingClientRect();
    if (r) fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 50, power: 7, confetti: true });
    refresh();
  }

  let giftTo = null;
  const giveable = () => Math.max(0, state.me.points - (state.startPoints || 0)); // les points de départ ne se donnent pas
  $('#players').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gift]');
    if (!btn) return;
    e.stopPropagation();
    giftTo = state.profiles.find((p) => p.id === btn.dataset.gift);
    if (!giftTo) return;
    giftModal.querySelector('.gift-to img').src = avatarUrl(giftTo);
    giftModal.querySelector('.gift-to b').textContent = giftTo.name;
    giftModal.querySelector('.gift-balance').textContent = `Tu peux donner ${giveable()} pts${state.startPoints ? ` (tes ${state.startPoints} pts de départ ne se donnent pas)` : ''}.`;
    $('#gift-amount').value = '';
    $('#gift-message').value = '';
    $('#gift-error').textContent = '';
    giftModal.classList.remove('closing');
    giftModal.hidden = false;
    setTimeout(() => $('#gift-amount').focus(), 50);
  });
  function closeGift() {
    giftModal.classList.add('closing');
    setTimeout(() => { giftModal.hidden = true; }, REDUCED ? 0 : 300);
  }
  giftModal.addEventListener('click', (e) => {
    if (e.target === giftModal || e.target.closest('[data-close]')) closeGift();
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v) $('#gift-amount').value = v;
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !giftModal.hidden) closeGift(); });
  giftModal.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !giftTo) return;
    const amount = Math.round(Number($('#gift-amount').value));
    if (!amount || amount < 1) { $('#gift-error').textContent = 'Indique un nombre de points.'; return; }
    if (amount > giveable()) { $('#gift-error').textContent = `Tu peux donner ${giveable()} pts au maximum.`; return; }
    busy = true;
    try {
      await api('POST', '/api/gifts', { fromId: state.me.id, toId: giftTo.id, amount, message: $('#gift-message').value });
      const r = $('#gift-ok').getBoundingClientRect();
      fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 60, power: 8, confetti: true });
      toast(`🎁 Tu as donné <b>${amount} pts</b> à <b>${esc(giftTo.name)}</b>. Trop gentil !`);
      closeGift();
      await refresh();
    } catch (err) { $('#gift-error').textContent = err.message; }
    busy = false;
  });

  // =========================================================
  // Killer
  // =========================================================
  function renderKiller() {
    const k = data.killer;
    const box = $('#killer');
    box.hidden = !k || (!k.active && !k.finished);
    if (box.hidden) return;
    const me = k.me;
    const key = JSON.stringify(k);
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      let main;
      if (k.finished) {
        main = `<div class="k-big">🏆 <b>${esc(k.winner?.name || '?')}</b> remporte le Killer !</div>`;
      } else if (!me) {
        main = '<div class="k-big muted">Tu ne participes pas à cette partie (elle a commencé sans toi).</div>';
      } else if (!me.alive) {
        main = `<div class="k-big">☠️ Tu as été éliminé par <b>${esc(me.killedBy || '?')}</b>.</div>
          <p class="muted">${me.kills ? `Tu as quand même eu ${me.kills} victime${me.kills > 1 ? 's' : ''}. ` : ''}Profite du spectacle.</p>`;
      } else {
        const target = state.profiles.find((p) => p.id === me.target.id);
        main = `<div class="k-target">
            <img class="avatar lg" src="${esc(avatarUrl(target || {}))}" alt="">
            <div><small>TA CIBLE</small><b>${esc(me.target.name)}</b></div>
          </div>
          <div class="k-mission"><small>TA MISSION</small><p>${esc(me.mission)}</p></div>
          <div class="row k-actions">
            <button type="button" class="btn primary" data-k="claim" ${me.pending ? 'disabled' : ''}>${me.pending ? '⏳ En attente de confirmation…' : 'Mission accomplie 🔪'}</button>
            <span class="muted">${me.kills ? `${me.kills} victime${me.kills > 1 ? 's' : ''} · ` : ''}+${k.points.killPoints} pts par victime, +${k.points.winPoints} pts au dernier survivant</span>
          </div>`;
      }
      box.innerHTML = `
        <div class="k-head"><span class="k-knife" aria-hidden="true">🔪</span><div><div class="kicker">// JEU SECRET</div><h3>Killer</h3></div>
          <span class="k-alive">${k.alive} survivant${k.alive > 1 ? 's' : ''} sur ${k.players}</span></div>
        <div class="k-main">${main}</div>
        ${me?.alive && k.active ? '<p class="k-rules muted">Fais faire ta mission à ta cible sans qu\'elle se doute de rien, puis clique. Elle devra confirmer. Tu récupères alors sa cible et sa mission. 🤫 Ne montre ta cible à personne !</p>' : ''}
        ${k.feed.length ? `<div class="k-feed">${k.feed.slice(0, 8).map((f) => `<div>🔪 <b>${esc(f.killer)}</b> a eu <b>${esc(f.victim)}</b> <span class="muted">— « ${esc(f.mission)} » · ${timeAgo(f.at)}</span></div>`).join('')}</div>` : ''}`;
    }
    // Ma demande a été refusée par ma cible
    const seenRejected = store.get('killerRejected', []);
    const fresh = (me?.rejected || []).filter((id) => !seenRejected.includes(id));
    if (fresh.length) {
      store.set('killerRejected', [...seenRejected, ...fresh]);
      toast(`❌ <b>${esc(me.target?.name || 'Ta cible')}</b> conteste ta mission. Retente, ou va voir l'orga si tu es sûr de toi.`, 'error');
    }
    // Quelqu'un dit m'avoir eu : je dois répondre
    if (me?.claim && claimModal.hidden && claimModal.dataset.id !== me.claim.id) showClaim(me.claim);
  }
  $('#killer').addEventListener('click', async (e) => {
    if (e.target.closest('[data-k="claim"]') && !busy) {
      if (!confirm(`Tu as vraiment réussi ta mission sur ${data.killer.me.target.name} ? Ta cible va devoir confirmer.`)) return;
      busy = true;
      try { await api('POST', '/api/killer/claim', { profileId: state.me.id }); toast('🔪 Demande envoyée : ta cible doit confirmer.'); await refresh(); }
      catch (err) { toast(esc(err.message), 'error'); }
      busy = false;
    }
  });
  function showClaim(c) {
    claimModal.dataset.id = c.id;
    claimModal.innerHTML = `
      <div class="hud-panel kclaim-panel" role="dialog" aria-modal="true">
        <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
        <div class="kclaim-icon">🔪</div>
        <div class="kicker">// KILLER</div>
        <h1>${esc(c.killer)} dit t'avoir eu !</h1>
        <p class="kclaim-mission">Sa mission : <b>${esc(c.mission)}</b></p>
        <p class="muted">C'est vrai ? Sois fair-play 😇 (en cas de doute, l'orga tranchera).</p>
        <div class="row end">
          <button type="button" class="btn ghost" data-a="no">Non, c'est faux</button>
          <button type="button" class="btn primary" data-a="yes">Oui, il m'a eu ☠️</button>
        </div>
      </div>`;
    claimModal.classList.remove('closing');
    claimModal.hidden = false;
  }
  claimModal.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a || busy) return;
    busy = true;
    try {
      await api('POST', '/api/killer/answer', { profileId: state.me.id, claimId: claimModal.dataset.id, yes: a === 'yes' });
      claimModal.classList.add('closing');
      setTimeout(() => { claimModal.hidden = true; }, REDUCED ? 0 : 300);
      toast(a === 'yes' ? '☠️ Tu es éliminé du Killer. GG à ton assassin.' : 'Contestation envoyée. Ton assassin devra retenter.');
      await refresh();
    } catch (err) { toast(esc(err.message), 'error'); }
    busy = false;
  });

  // =========================================================
  // Wrapped : le récap de fin de LAN
  // =========================================================
  function renderWrappedButton() {
    wrappedBtn.hidden = !data.wrappedOpen;
    if (data.wrappedOpen && !store.get('wrappedSeen', false)) {
      store.set('wrappedSeen', true);
      replay(wrappedBtn, 'pulse');
      toast('🎁 Ton <b>Wrapped de la LAN</b> est prêt ! Clique sur le bouton en bas à gauche.');
    }
  }
  wrappedBtn.addEventListener('click', openWrapped);

  const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`);
  const signed = (n) => (n > 0 ? `+${n}` : String(n));

  let slides = [], slideIndex = 0, slideTimer = 0;
  async function openWrapped() {
    let w;
    try { w = await api('GET', `/api/wrapped?profileId=${encodeURIComponent(state.me.id)}`); } catch (err) { toast(esc(err.message), 'error'); return; }
    const me = w.me;
    slides = [
      { cls: 'intro', kicker: w.lanName || 'LAN STDID', big: '🎁', title: `Ton récap, ${esc(me.name)}`, sub: 'Trois jours de LAN, résumés en quelques écrans.' },
      { kicker: 'TEMPS DE JEU', big: fmtMin(me.minutes), title: 'passés à jouer', sub: me.topGame ? `dont <b>${fmtMin(me.topGame.minutes)}</b> sur <b>${esc(me.topGame.name)}</b>` : 'Tu as surtout… discuté ? 😄' },
      { kicker: 'NIVEAU', big: `Niv ${me.level}`, title: `${me.xp} XP gagnés`, sub: me.night ? `dont ${fmtMin(me.night)} jouées entre 3 h et 6 h 🦉` : '' },
      { kicker: 'GAGES', big: String(me.gagesGiven), title: `gage${me.gagesGiven > 1 ? 's' : ''} infligé${me.gagesGiven > 1 ? 's' : ''}`,
        sub: `${me.favoriteVictim ? `Ta victime préférée : <b>${esc(me.favoriteVictim.name)}</b> (${me.favoriteVictim.count}×)<br>` : ''}Tu en as reçu <b>${me.gagesReceived}</b>${me.nemesis ? `, surtout de <b>${esc(me.nemesis.name)}</b> 😈` : ''}.` },
      { kicker: 'CASINO', big: `${signed(me.casino.net)} pts`, cls: me.casino.net >= 0 ? 'win' : 'lose', title: `${me.casino.games} partie${me.casino.games > 1 ? 's' : ''}`,
        sub: me.casino.games ? (me.casino.bestWin ? `Ton plus gros coup : <b>+${me.casino.bestWin} pts</b>` : 'Pas un seul gain. La maison te remercie 🎰') : 'Tu n\'as jamais mis les pieds au casino. Sage.' },
      { kicker: 'TROPHÉES', big: String(me.trophies.length), title: `trophée${me.trophies.length > 1 ? 's' : ''}`, sub: `<span class="wr-icons">${esc(me.trophies.join(' '))}</span>` },
    ];
    if (me.giftsGiven || me.giftsReceived) slides.push({ kicker: 'DONS', big: `${me.giftsGiven} pts`, title: 'donnés aux potes', sub: `et <b>${me.giftsReceived} pts</b> reçus 🎁` });
    if (me.killer) slides.push({ kicker: 'KILLER', big: me.killer.winner ? '🏆' : String(me.killer.kills), title: me.killer.winner ? 'Tu as gagné le Killer !' : `victime${me.killer.kills > 1 ? 's' : ''}`, sub: me.killer.alive ? 'Toujours en vie 😎' : 'Éliminé… mais avec panache.' });
    slides.push({ cls: 'rank', kicker: 'CLASSEMENT FINAL', big: `#${me.rank}`, title: `sur ${me.of} joueurs · ${me.points} pts`, sub: me.team ? `Équipe <b>${esc(me.team.name)}</b> : ${me.team.rank === 1 ? '1re 👑' : `${me.team.rank}e`}` : '' });
    for (const a of w.awards) slides.push({ cls: 'award', kicker: 'LES AWARDS DE LA LAN', big: a.icon, title: esc(a.label), sub: `<b class="wr-winner">${esc(a.name)}</b><br>${a.value} ${esc(a.unit)}` });
    slides.push({ cls: 'end', kicker: 'GG À TOUS', big: '🎉', title: 'Merci pour cette LAN !', sub: 'Rendez-vous à la prochaine.' });

    wrapped.innerHTML = `<div class="wr-bars">${slides.map(() => '<i><b></b></i>').join('')}</div>
      <button type="button" class="wr-close" aria-label="Fermer">✕</button>
      <div class="wr-stage"></div>
      <div class="wr-hint">clique pour avancer</div>`;
    wrapped.hidden = false;
    document.body.classList.add('wrapped-open');
    showSlide(0);
  }
  function showSlide(i) {
    clearTimeout(slideTimer);
    if (i >= slides.length) return closeWrapped();
    slideIndex = Math.max(0, i);
    const s = slides[slideIndex];
    wrapped.querySelectorAll('.wr-bars i').forEach((bar, k) => { bar.className = k < slideIndex ? 'done' : k === slideIndex ? 'now' : ''; });
    wrapped.querySelector('.wr-stage').innerHTML = `<div class="wr-slide ${s.cls || ''}">
      <div class="wr-kicker">${s.kicker}</div><div class="wr-big">${s.big}</div><div class="wr-title">${s.title}</div>${s.sub ? `<div class="wr-sub">${s.sub}</div>` : ''}</div>`;
    if (['end', 'award', 'rank'].includes(s.cls) || s.cls === 'win') fx.burst(innerWidth / 2, innerHeight / 2.4, { count: s.cls === 'end' ? 160 : 70, power: 12, confetti: true });
    slideTimer = setTimeout(() => showSlide(slideIndex + 1), REDUCED ? 9000 : 6000);
  }
  function closeWrapped() {
    clearTimeout(slideTimer);
    wrapped.hidden = true;
    document.body.classList.remove('wrapped-open');
  }
  wrapped.addEventListener('click', (e) => {
    if (e.target.closest('.wr-close')) return closeWrapped();
    const left = e.clientX < innerWidth / 3;
    showSlide(slideIndex + (left ? -1 : 1));
  });
  addEventListener('keydown', (e) => {
    if (wrapped.hidden) return;
    if (e.key === 'Escape') closeWrapped();
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); showSlide(slideIndex + 1); }
    if (e.key === 'ArrowLeft') showSlide(slideIndex - 1);
  });
})();
