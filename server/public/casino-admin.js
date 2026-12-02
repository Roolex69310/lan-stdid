// Admin : ouvrir / fermer le casino de la LAN et voir le bilan par joueur (voir server/casino.js).
// Utilise api(), showErr() et $ de la page admin.
(() => {
  const happy = document.getElementById('happyBox');
  if (!happy) return;
  const box = document.createElement('div');
  box.id = 'casinoBox';
  box.className = 'card';
  box.style.marginTop = '12px';
  box.innerHTML = `
    <div class="row" style="align-items:center; justify-content:space-between">
      <span><b>🎰 Casino</b> <span id="casinoState" class="tag"></span></span>
      <button type="button" id="casinoBtn">…</button>
    </div>
    <p class="muted" style="margin:8px 0 0">Les joueurs misent leurs points (machine à sous, roulette, blackjack, roue).
      Ferme le casino si ça part en vrille : les parties déjà jouées restent comptées.</p>
    <div id="casinoPlayers" style="margin-top:10px"></div>`;
  happy.after(box);
  let open = true;

  async function load() {
    if (document.getElementById('app')?.hidden) return;
    try {
      const data = await api('GET', '/api/admin/casino');
      open = data.open;
      document.getElementById('casinoState').textContent = open ? 'ouvert' : 'fermé';
      document.getElementById('casinoBtn').textContent = open ? 'Fermer le casino' : 'Ouvrir le casino';
      const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      document.getElementById('casinoPlayers').innerHTML = data.players.length
        ? `<table style="width:100%; border-collapse:collapse; font-size:14px">
            <tr class="muted"><td>Joueur</td><td>Parties</td><td>Total misé</td><td>Bilan</td></tr>
            ${data.players.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.games}</td><td>${p.bet} pts</td>
              <td style="color:${p.net > 0 ? '#b6ff3b' : p.net < 0 ? '#ff3d6e' : 'inherit'}; font-weight:600">${p.net > 0 ? '+' : ''}${p.net} pts</td></tr>`).join('')}
          </table>`
        : '<p class="muted" style="margin:0">Personne n\'a encore joué.</p>';
    } catch (err) { showErr(err); }
  }
  document.getElementById('casinoBtn').addEventListener('click', async () => {
    try { await api('POST', '/api/admin/casino', { open: !open }); load(); } catch (err) { showErr(err); }
  });
  // Recharge quand l'admin est connecté (la page se dévoile après le login), puis toutes les 15 s
  new MutationObserver(load).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['hidden'] });
  setInterval(load, 15000);
  load();
})();
