// Admin : programme du week-end, voir server/program.js. « En direct » : l'afficher quelques secondes sur tous les écrans.
// « Préparation » : l'écrire. L'aperçu utilise le rendu du site (web/happening-fx.js, theme 'program').
(() => {
  const { slot, act, every, now, loadFx } = Admin;
  slot('quick-program').innerHTML = `<div class="line"><i>📅</i><div>Programme<small id="pgStatus">sur tous les écrans</small></div>
    <span><select id="pgDuration" aria-label="Durée d'affichage"></select><button type="button" id="pgShow">Afficher</button><button type="button" class="off" id="pgCancel" hidden>Annuler</button></span></div>`;
  slot('program').innerHTML = `<div class="card"><h2>Programme du week-end</h2>
    <p class="muted">Une ligne sans heure = un jour (<code>Samedi 9 janvier</code>). Une ligne qui commence par une heure = un créneau (<code>14h00 Tournoi Rocket League</code>).</p>
    <textarea id="pgText" rows="14" aria-label="Programme"></textarea>
    <div class="form" style="margin-top:10px"><button type="button" class="go" id="pgSave">Enregistrer</button><button type="button" id="pgPreview">Aperçu ici</button><span id="pgSaved" class="muted"></span></div></div>`;
  const ta = $('#pgText');
  let last = null, dirty = false;

  function status() {
    const s = last?.show;
    const left = s && !s.closed ? Math.ceil((s.at + last.revealDelay - now()) / 1000) : 0;
    const on = s && !s.closed && left > -s.duration;
    $('#pgStatus').textContent = !on ? 'sur tous les écrans' : left > 0 ? `s'affiche dans ${left} s` : 'affiché en ce moment';
    $('#pgStatus').classList.toggle('good', !!on);
    $('#pgCancel').hidden = !(on && left > 0);
    $('#pgShow').hidden = $('#pgDuration').hidden = !!on;
  }
  setInterval(status, 1000);

  every(['direct', 'preparation'], async () => {
    last = await api('GET', '/api/admin/program');
    if (!$('#pgDuration').options.length) $('#pgDuration').innerHTML = last.durations.map((d) => `<option value="${d}"${d === last.defaultDuration ? ' selected' : ''}>${d} s</option>`).join('');
    if (!dirty && document.activeElement !== ta) ta.value = last.text;
    status();
  });

  const saved = (text) => { dirty = false; $('#pgSaved').textContent = text; };
  ta.addEventListener('input', () => { dirty = true; $('#pgSaved').textContent = 'pas encore enregistré'; });
  $('#pgSave').addEventListener('click', () => act(async () => { await api('PUT', '/api/admin/program', { text: ta.value }); saved(''); }, 'Programme enregistré'));
  $('#pgShow').addEventListener('click', () => {
    const duration = Number($('#pgDuration').value);
    if (!confirm(`Afficher le programme sur l'écran de tous les joueurs pendant ${duration} s ?`)) return;
    // Un texte en cours de modification est enregistré avant d'être affiché
    act(async () => { await api('POST', '/api/admin/program/show', { duration, ...(dirty ? { text: ta.value } : {}) }); saved(''); }, 'Le programme arrive sur les écrans');
  });
  $('#pgCancel').addEventListener('click', () => act(() => api('POST', '/api/admin/program/cancel', {}), 'Affichage annulé'));
  $('#pgPreview').addEventListener('click', async () => {
    try {
      await loadFx('HappeningFX', '/happening.css', '/happening-fx.js');
      const { days } = await api('POST', '/api/admin/program/preview', { text: ta.value });
      HappeningFX.show({ theme: 'program', kicker: 'Programme du week-end', icon: '📅', title: last?.title || 'LAN', days, duration: Number($('#pgDuration').value) * 1000 });
    } catch (err) { showErr(err); }
  });
})();
