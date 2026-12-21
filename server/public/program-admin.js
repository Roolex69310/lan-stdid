// Admin : programme du week-end, affiché quelques secondes (en fondu) sur l'écran de tous les joueurs.
// Voir server/program.js. Le rendu est celui de web/happening-fx.js (theme 'program'), chargé ici pour l'aperçu.
// Utilise api() et showErr() de la page admin.
(() => {
  const anchor = document.getElementById('happyBox');
  if (!anchor) return;
  const box = document.createElement('div');
  box.id = 'programBox';
  box.className = 'card';
  box.style.marginBottom = '12px';
  box.style.borderColor = '#b98cff';
  box.innerHTML = `
    <div class="row" style="align-items:center; justify-content:space-between; margin-top:0">
      <span>📅 <strong>Programme du week-end</strong> <span class="muted">— affiché quelques secondes sur l'écran de tous les joueurs (site + launcher, par-dessus le jeu)</span></span>
      <span id="pgStatus" class="tag" hidden></span>
    </div>
    <div class="row" style="align-items:center">
      <select id="pgDuration" title="Durée d'affichage"></select>
      <button type="button" id="pgShow" style="font-size:17px; padding:10px 18px; background:linear-gradient(100deg,#b98cff,#ff4fd8)">📅 Afficher le programme sur tous les écrans</button>
      <button type="button" id="pgPreview" class="ghost">👁 Aperçu (ici seulement)</button>
      <button type="button" id="pgCancel" class="ghost" hidden>Annuler</button>
    </div>
    <details style="margin-top:12px"><summary>Modifier le programme</summary>
      <p class="muted" style="margin:8px 0">Une ligne sans heure = un jour (ex : <code>Samedi 9 janvier</code>), une ligne qui commence par une heure = un créneau (ex : <code>14h00 Tournoi Rocket League</code>).</p>
      <textarea id="pgText" rows="14" style="width:100%; box-sizing:border-box; font-family:inherit"></textarea>
      <div class="row" style="align-items:center"><button type="button" id="pgSave">Enregistrer</button><span id="pgSaved" class="muted"></span></div>
    </details>`;
  anchor.before(box);
  const $p = (s) => box.querySelector(s);
  let last = null;
  let offset = 0; // écart avec l'horloge du serveur
  const now = () => Date.now() + offset;

  // Rendu partagé avec le site (chargé à la demande, pour l'aperçu)
  function loadFx() {
    if (window.HappeningFX) return Promise.resolve();
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/happening.css';
    document.head.append(css);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/happening-fx.js'; s.onload = resolve; s.onerror = () => reject(new Error("Impossible de charger l'aperçu"));
      document.head.append(s);
    });
  }

  function status() {
    const s = last?.show;
    const el = $p('#pgStatus');
    const left = s && !s.closed ? Math.ceil((s.at + last.revealDelay - now()) / 1000) : 0;
    const on = s && !s.closed && left > -s.duration;
    el.hidden = !on;
    $p('#pgCancel').hidden = !(on && left > 0);
    if (on) el.textContent = left > 0 ? `sur les écrans dans ${left} s` : 'affiché en ce moment';
  }

  function render() {
    const sel = $p('#pgDuration');
    if (!sel.options.length) {
      sel.innerHTML = last.durations.map((d) => `<option value="${d}"${d === last.defaultDuration ? ' selected' : ''}>${d} s</option>`).join('');
    }
    const ta = $p('#pgText');
    if (document.activeElement !== ta && !ta.dataset.dirty) ta.value = last.text;
    status();
  }

  async function load() {
    if (document.getElementById('app')?.hidden) return;
    try {
      last = await api('GET', '/api/admin/program');
      offset = last.now - Date.now();
      render();
    } catch (err) { showErr(err); }
  }

  const act = async (fn) => { try { const r = await fn(); showErr(null); await load(); return r; } catch (err) { showErr(err); } };
  const text = () => $p('#pgText').value;
  $p('#pgText').addEventListener('input', () => { $p('#pgText').dataset.dirty = '1'; $p('#pgSaved').textContent = 'pas encore enregistré'; });
  const saved = () => { delete $p('#pgText').dataset.dirty; $p('#pgSaved').textContent = ''; };
  $p('#pgSave').addEventListener('click', () => act(async () => {
    await api('PUT', '/api/admin/program', { text: text() });
    saved();
    $p('#pgSaved').textContent = 'enregistré ✓';
  }));
  $p('#pgShow').addEventListener('click', () => {
    if (!confirm(`Afficher le programme sur l'écran de tous les joueurs pendant ${$p('#pgDuration').value} s ?`)) return;
    act(async () => {
      // Le texte en cours de modification est enregistré avant d'être affiché
      await api('POST', '/api/admin/program/show', { duration: Number($p('#pgDuration').value), ...($p('#pgText').dataset.dirty ? { text: text() } : {}) });
      saved();
    });
  });
  $p('#pgCancel').addEventListener('click', () => act(() => api('POST', '/api/admin/program/cancel', {})));
  $p('#pgPreview').addEventListener('click', async () => {
    try {
      await loadFx();
      const { days } = await api('POST', '/api/admin/program/preview', { text: text() });
      HappeningFX.show({ theme: 'program', kicker: 'Programme du week-end', icon: '📅', title: last?.title || 'LAN',
        days, duration: Number($p('#pgDuration').value) * 1000 });
    } catch (err) { showErr(err); }
  });

  setInterval(status, 1000);
  new MutationObserver(load).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['hidden'] });
  setInterval(() => { if (document.activeElement !== $p('#pgText')) load(); }, 8000);
  load();
})();
