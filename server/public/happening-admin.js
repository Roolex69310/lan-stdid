// Admin : happenings (défi avant une game, annoncé en énorme sur tous les écrans), voir server/happening.js.
// Lancer au hasard ou au choix, désigner le perdant, roulette du perdant, couper l'ASMR, gérer la liste.
// Utilise api(), showErr() et la variable profiles de la page admin.
(() => {
  const anchor = document.getElementById('happyBox');
  if (!anchor) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KIND = { message: 'message seul', roulette: '🎡 roulette du perdant', asmr: '🎧 ASMR du perdant' };
  const COLOR = { red: 'ROUGE', black: 'NOIR', green: 'VERT' };
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
  const box = document.createElement('div');
  box.id = 'happeningBox';
  box.className = 'card';
  box.style.marginBottom = '12px';
  box.style.borderColor = '#ff4fd8';
  box.innerHTML = `
    <div class="row" style="align-items:center; justify-content:space-between; margin-top:0">
      <span>⚡ <strong>Happening</strong> <span class="muted">— un défi avant la game, affiché en énorme sur l'écran de tous les joueurs (avec un son)</span></span>
    </div>
    <div class="row" style="align-items:center">
      <select id="hpGame" title="Jeu de la prochaine game (affiché sous le défi)"><option value="">— jeu (facultatif) —</option></select>
      <button type="button" id="hpRandom" style="font-size:17px; padding:10px 18px; background:linear-gradient(100deg,#ff4fd8,#7c5cff)">🎲 Lancer un happening au hasard</button>
    </div>
    <div id="hpCurrent" style="margin-top:12px"></div>
    <div id="hpAsmr"></div>
    <details style="margin-top:12px"><summary>Liste des happenings <span id="hpCount" class="tag"></span></summary>
      <div id="hpList" style="margin-top:8px"></div>
      <form id="hpNew" class="row" style="margin-top:10px; align-items:center">
        <input name="icon" placeholder="⚡" maxlength="8" style="width:60px; text-align:center">
        <input name="title" placeholder="Qui ? (ex : Celui qui perd la game…)" maxlength="100" style="flex:1; min-width:200px">
        <input name="text" placeholder="Le défi (ex : fait 10 pompes)" maxlength="160" required style="flex:2; min-width:220px">
        <select name="kind">${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <button>Ajouter</button>
      </form>
    </details>`;
  anchor.before(box);
  const $h = (s) => box.querySelector(s);
  let last = null;
  let offset = 0; // écart avec l'horloge du serveur
  const now = () => Date.now() + offset;

  function playerOptions(selected) {
    const list = (typeof profiles !== 'undefined' ? profiles : []).slice().sort((a, b) => a.name.localeCompare(b.name));
    return '<option value="">— perdant —</option>' + list.map((p) => `<option value="${esc(p.id)}"${p.id === selected ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  }
  const typing = () => box.contains(document.activeElement) && document.activeElement.matches('input, select');

  function renderCurrent() {
    const d = last;
    const c = d.current;
    const el = $h('#hpCurrent');
    if (!c || c.closed) { el.innerHTML = '<p class="muted" style="margin:0">Aucun happening en cours.</p>'; return; }
    const left = Math.ceil((c.at + d.revealDelay - now()) / 1000);
    const status = left > 0 ? `annonce sur les écrans dans ${left} s` : 'annoncé';
    let loser = '';
    if (c.roulette) {
      const r = c.roulette;
      loser = `<div>💀 Perdant : <b>${esc(c.loser.name)}</b> · 🎡 ${r.bet ? `misé ${r.bet} pts sur ${COLOR[r.color]} → <b>${r.number} ${COLOR[colorOf(r.number)]}</b> · ${r.payout > r.bet ? `<span style="color:var(--ok)">+${r.bet} pts</span>` : `<span style="color:var(--danger)">−${r.bet} pts</span>`}` : '0 pt à miser'}${r.auto ? ' <span class="tag">tiré par l\'orga</span>' : ''}</div>`;
    } else {
      loser = `<form id="hpLoserForm" class="row" style="align-items:center">
          <select id="hpLoser" required>${playerOptions(c.loser?.id)}</select>
          <button>💀 ${c.loser ? 'Changer le perdant' : 'Désigner le perdant'}</button>
          ${c.loser ? `<span>Perdant : <b>${esc(c.loser.name)}</b>${c.kind === 'roulette' ? ` <span class="tag">doit choisir rouge ou noir (${c.loser.points} pts)</span>` : ''}</span>` : '<span class="muted">à la fin de la game : annoncé sur tous les écrans</span>'}
          ${c.rouletteWaiting ? '<button type="button" id="hpAutoSpin" class="ghost">🎡 Tirer à sa place</button>' : ''}
        </form>`;
    }
    el.innerHTML = `<div style="padding:10px 12px; border:1px solid var(--line); border-radius:10px">
      <div class="row" style="justify-content:space-between; align-items:center; margin-top:0">
        <span style="font-size:17px; flex:1; min-width:0">${esc(c.icon)} <b>${esc(c.text)}</b> ${c.game ? `<span class="tag">${esc(c.game)}</span>` : ''}
          <span class="tag">${KIND[c.kind] || ''}</span> <span class="tag" id="hpStatus">${status}</span></span>
        <button type="button" id="hpClose" class="ghost">Terminer</button>
      </div>
      <div class="muted">${esc(c.title)}</div>
      ${loser}
    </div>`;
  }

  function render() {
    const d = last;
    const games = $h('#hpGame');
    if (document.activeElement !== games) {
      const v = games.value;
      games.innerHTML = '<option value="">— jeu (facultatif) —</option>' + d.games.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
      games.value = v;
    }
    if (!(typing() && document.activeElement.id === 'hpLoser')) renderCurrent();
    $h('#hpAsmr').innerHTML = d.asmr ? `<div class="row" style="align-items:center; justify-content:space-between; padding:8px 12px; margin-top:10px; border:1px solid #ff4fd8; border-radius:10px">
        <span>🎧 ASMR dans les oreilles de <b>${esc(d.asmr.name)}</b> ${d.asmr.startAt > now() ? '(démarre dans quelques secondes)' : `depuis ${Math.max(0, Math.round((now() - d.asmr.startAt) / 60000))} min`}</span>
        <button type="button" id="hpAsmrStop">Couper l'ASMR (fin de la game)</button></div>` : '';
    $h('#hpCount').textContent = d.list.length;
    $h('#hpList').innerHTML = d.list.length ? d.list.map((h) => `<div class="row" style="justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); margin-top:0">
        <span class="grow"><span style="font-size:20px">${esc(h.icon)}</span> <span class="muted">${esc(h.title)}</span> <b>${esc(h.text)}</b>
          ${h.kind !== 'message' ? `<span class="tag">${KIND[h.kind]}</span>` : ''}</span>
        <span class="row" style="gap:6px; margin-top:0"><button type="button" data-launch="${esc(h.id)}">Lancer</button>
          <button type="button" data-del="${esc(h.id)}" class="danger">Supprimer</button></span></div>`).join('')
      : '<p class="muted" style="margin:0">Liste vide : ajoute un happening ci-dessous.</p>';
  }

  async function load() {
    if (document.getElementById('app')?.hidden) return;
    try {
      last = await api('GET', '/api/admin/happenings');
      offset = last.now - Date.now();
      render();
    } catch (err) { showErr(err); }
  }

  const act = async (fn) => { try { const r = await fn(); showErr(null); await load(); return r; } catch (err) { showErr(err); } };
  const launch = (happeningId) => {
    if (last?.current && !last.current.closed && !last.current.loser && !confirm('Un happening est en cours sans perdant désigné. Le remplacer ?')) return;
    act(() => api('POST', '/api/admin/happening', { happeningId, gameId: $h('#hpGame').value || undefined }));
  };
  $h('#hpRandom').addEventListener('click', () => launch());
  box.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.launch) launch(t.dataset.launch);
    if (t.dataset.del && confirm('Supprimer ce happening de la liste ?')) act(() => api('DELETE', '/api/admin/happenings/' + t.dataset.del));
    if (t.id === 'hpClose' && confirm("Terminer ce happening ? (l'annonce ne s'affichera plus chez ceux qui ne l'ont pas encore vue)")) act(() => api('POST', '/api/admin/happening/close', {}));
    if (t.id === 'hpAutoSpin' && confirm('Faire tourner la roulette à sa place (couleur au hasard, tous ses points) ?')) act(() => api('POST', '/api/admin/happening/roulette', {}));
    if (t.id === 'hpAsmrStop') act(() => api('POST', '/api/admin/asmr/stop', {}));
  });
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.id === 'hpLoserForm') {
      const id = f.querySelector('#hpLoser').value;
      if (id) act(() => api('POST', '/api/admin/happening/loser', { profileId: id }));
    }
    if (f.id === 'hpNew') {
      act(async () => {
        await api('POST', '/api/admin/happenings', { icon: f.icon.value, title: f.title.value.trim() || undefined, text: f.text.value, kind: f.kind.value });
        f.reset();
      });
    }
  });
  // Compte à rebours de l'annonce
  setInterval(() => {
    const s = $h('#hpStatus');
    if (!s || !last?.current) return;
    const left = Math.ceil((last.current.at + last.revealDelay - now()) / 1000);
    s.textContent = left > 0 ? `annonce sur les écrans dans ${left} s` : 'annoncé';
  }, 1000);

  new MutationObserver(load).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['hidden'] });
  setInterval(() => { if (!typing()) load(); }, 8000);
  load();
})();
