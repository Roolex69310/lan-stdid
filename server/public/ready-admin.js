// Admin, onglet « Préparation » : « Qui est prêt ? », les jeux déjà installés par chaque joueur (envoyés par son launcher).
// Voir server/ready.js. Une ligne par joueur, ceux à relancer en premier ; on l'ouvre pour le détail par jeu.
(() => {
  const { slot, paint, every, when, ok } = Admin;
  slot('ready').innerHTML = `<div class="card" id="readyBox"><div class="head"><h2>Qui est prêt ?</h2><span id="rdSum" class="tag"></span><button type="button" id="rdCopy">📋 Copier la relance</button></div>
    <div id="rdTable"></div></div>`;
  const ICON = { ok: ['✅', 'installé'], busy: ['⏳', 'en cours'], error: ['⚠️', 'erreur : il faut cliquer sur « Réessayer »'], no: ['❌', 'pas encore'] };
  let last = null;
  const isReady = (p) => p.at && !p.missing.length;
  const name = (id) => last.games.find((g) => g.id === id)?.name || id;

  function game(p, g) {
    const s = p.games[g.id];
    const [icon, label] = g.kind === 'web' ? ['🌐', 'dans le navigateur, rien à installer'] : g.kind === 'soon' && s !== 'ok' ? ['🔗', 'lien pas encore ajouté, non compté'] : ICON[s] || ['·', 'inconnu'];
    return `<span class="chip" title="${esc(label)}">${icon} ${esc(g.name)}</span>`;
  }
  const row = (p) => `<details class="row" data-key="${esc(p.id)}"><summary><i>${isReady(p) ? '✅' : p.at ? '⏳' : '💤'}</i>
      <div><b>${esc(p.name)}</b><br><small>${!p.at ? 'launcher pas encore ouvert' : p.missing.length ? `il manque ${esc(p.missing.map(name).join(', '))}` : 'tout est installé'}</small></div>
      <b class="${isReady(p) ? 'good' : 'muted'}">${p.at ? `${last.total - p.missing.length} / ${last.total}` : '?'}</b></summary>
    <div class="body"><div class="chips">${last.games.map((g) => game(p, g)).join('')}</div>${p.at ? `<small>Vu ${when(p.at)}</small>` : ''}</div></details>`;

  every(['preparation'], async () => {
    last = await api('GET', '/api/admin/ready');
    const ready = last.players.filter(isReady).length;
    $('#rdSum').textContent = `${ready} / ${last.players.length} prêt${ready > 1 ? 's' : ''}`;
    $('#rdSum').classList.toggle('on', ready > 0 && ready === last.players.length);
    $('#rdCopy').hidden = ready === last.players.length;
    paint($('#rdTable'), [...last.players].sort((a, b) => b.missing.length - a.missing.length || a.name.localeCompare(b.name)).map(row).join('') || '<p class="empty">Aucun joueur pour l\'instant.</p>');
  });

  // Message prêt à coller dans le groupe : seulement des jeux que tout le monde voit déjà, rien de la surprise
  $('#rdCopy').addEventListener('click', async () => {
    const text = ['Salut ! Il reste des jeux à télécharger avant la LAN, pensez-y (bouton « Télécharger » dans le launcher) :',
      ...last.players.filter((p) => !isReady(p)).map((p) => `• ${p.name} : ${p.at ? p.missing.map(name).join(', ') : 'ouvre le launcher et télécharge tes jeux'}`)].join('\n');
    try { await navigator.clipboard.writeText(text); ok('Copié, colle-le dans le groupe'); } catch { prompt('Copie ce message :', text); } // presse-papiers bloqué (page en http)
  });
})();
