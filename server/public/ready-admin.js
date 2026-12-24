// Admin : « Qui est prêt ? », les jeux déjà installés par chaque joueur (envoyés par son launcher). Voir server/ready.js.
// Utilise api(), esc() et showErr() de la page admin.
(() => {
  const anchor = document.getElementById('happyBox');
  if (!anchor) return;
  const box = document.createElement('div');
  box.id = 'readyBox';
  box.className = 'card';
  box.style.cssText = 'margin-bottom:12px; border-color:#7dff9b';
  box.innerHTML = `
    <style>
      #readyBox .rd-wrap { overflow-x: auto; margin-top: 12px; }
      #readyBox table { border-collapse: separate; border-spacing: 0; width: 100%; font-size: 14px; }
      #readyBox th, #readyBox td { padding: 7px 8px; border-top: 1px solid var(--line); text-align: center; white-space: nowrap; }
      #readyBox thead th { border-top: none; font-size: 12px; color: var(--muted); font-weight: 600; vertical-align: bottom; white-space: normal; min-width: 66px; }
      #readyBox tbody th { text-align: left; position: sticky; left: 0; background: var(--panel); font-weight: 600; }
      #readyBox tbody th small { display: block; color: var(--muted); font-weight: 400; }
      #readyBox .rd-off { opacity: .4; }
      #readyBox .rd-n { font-weight: 700; } #readyBox .rd-n.ok { color: var(--ok); }
    </style>
    <div class="row" style="align-items:center; justify-content:space-between; margin-top:0">
      <span>📥 <strong>Qui est prêt ?</strong> <span class="muted">— les jeux déjà installés par chaque joueur, d'après son launcher</span></span>
      <span class="row" style="margin:0; align-items:center"><span id="rdSum" class="tag"></span>
        <button type="button" id="rdCopy" class="ghost">📋 Copier la relance</button></span>
    </div>
    <div class="rd-wrap"><table id="rdTable"></table></div>
    <p class="muted" style="margin:10px 0 0; font-size:13px">✅ installé · ⏳ en cours · ⚠️ erreur · ❌ pas encore · 🌐 dans le navigateur, rien à installer · 🔗 lien de téléchargement pas encore ajouté (non compté)</p>`;
  anchor.before(box);
  const $r = (s) => box.querySelector(s);
  const ICON = { ok: ['✅', 'Installé'], busy: ['⏳', 'En cours'], error: ['⚠️', 'Erreur : il doit cliquer sur « Réessayer »'], no: ['❌', 'Pas encore'] };
  let last = null;
  const isReady = (p) => p.at && !p.missing.length;
  const when = (at) => new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function cell(p, g) {
    if (g.kind === 'web') return '<td title="Dans le navigateur"><span class="rd-off">🌐</span></td>';
    if (g.kind === 'soon' && p.games[g.id] !== 'ok') return '<td title="Lien pas encore ajouté"><span class="rd-off">🔗</span></td>';
    const [icon, label] = ICON[p.games[g.id]] || ['·', 'Inconnu'];
    return `<td title="${esc(g.name)} : ${esc(label)}">${icon}</td>`;
  }
  function render() {
    const { games, total, players } = last;
    const ok = players.filter(isReady).length;
    $r('#rdSum').textContent = `${ok} / ${players.length} prêt${ok > 1 ? 's' : ''}`;
    $r('#rdCopy').hidden = ok === players.length;
    // Ceux à relancer en premier
    const list = [...players].sort((a, b) => b.missing.length - a.missing.length || a.name.localeCompare(b.name));
    $r('#rdTable').innerHTML = !list.length ? '<tr><td class="muted">Aucun joueur pour l\'instant.</td></tr>' : `
      <thead><tr><th></th><th>Prêts</th>${games.map((g) => `<th>${esc(g.name)}</th>`).join('')}</tr></thead>
      <tbody>${list.map((p) => `<tr><th>${esc(p.name)}<small>${p.at ? `vu le ${when(p.at)}` : 'launcher pas encore ouvert'}</small></th>
        <td class="rd-n${isReady(p) ? ' ok' : ''}">${p.at ? `${total - p.missing.length} / ${total}` : '?'}</td>${games.map((g) => cell(p, g)).join('')}</tr>`).join('')}</tbody>`;
  }

  // Message prêt à coller dans le groupe : seulement des jeux que tout le monde voit déjà, rien de la surprise
  function reminder() {
    const name = (id) => last.games.find((g) => g.id === id)?.name || id;
    return ['Salut ! Il reste des jeux à télécharger avant la LAN, pensez-y (bouton « Télécharger » dans le launcher) :',
      ...last.players.filter((p) => !isReady(p)).map((p) => `• ${p.name} : ${p.at ? p.missing.map(name).join(', ') : 'ouvre le launcher et télécharge tes jeux'}`)].join('\n');
  }
  $r('#rdCopy').addEventListener('click', async () => {
    const text = reminder();
    try {
      await navigator.clipboard.writeText(text);
      $r('#rdCopy').textContent = '✔ Copié, colle-le dans le groupe';
      setTimeout(() => { $r('#rdCopy').textContent = '📋 Copier la relance'; }, 2500);
    } catch { prompt('Copie ce message :', text); } // presse-papiers bloqué (page ouverte en http)
  });

  let key = '';
  async function load() {
    if (document.getElementById('app')?.hidden) return;
    try {
      last = await api('GET', '/api/admin/ready');
      if (key !== (key = JSON.stringify(last))) render();
    } catch (err) { showErr(err); }
  }
  new MutationObserver(load).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['hidden'] });
  setInterval(load, 15000);
  load();
})();
