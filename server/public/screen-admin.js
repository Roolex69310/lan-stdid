// Admin : ouvrir l'écran de la salle (télé / projecteur). Voir server/screen.js et web/ecran.html.
// Utilise api() et showErr() de la page admin.
(() => {
  const anchor = document.getElementById('happyBox');
  if (!anchor) return;
  const box = document.createElement('div');
  box.id = 'screenBox';
  box.className = 'card';
  box.style.cssText = 'margin-bottom:12px; border-color:#b98cff';
  box.innerHTML = `
    <div class="row" style="align-items:center; justify-content:space-between; margin-top:0">
      <span>📺 <strong>Écran de la salle</strong> <span class="muted">— le classement, le programme et les derniers gages, à laisser sur la télé ou le projecteur</span></span>
      <span class="row" style="margin:0">
        <button type="button" id="scOpen">📺 Ouvrir l'écran</button>
        <button type="button" id="scPreview" class="ghost" title="Montre l'écran complet même si le site est encore caché">👁 Aperçu (orga)</button>
      </span>
    </div>
    <p class="muted" style="margin:8px 0 0; font-size:13px">Sur le PC branché à la télé, ouvre <code>${location.origin}/ecran.html</code> et clique une fois (plein écran + son).
      Tant que le site est caché, il n'affiche que le logo ; il jouera le dévoilement avec les autres écrans.</p>`;
  anchor.before(box);
  box.querySelector('#scOpen').addEventListener('click', () => window.open('/ecran.html', '_blank', 'noopener'));
  box.querySelector('#scPreview').addEventListener('click', async () => {
    const tab = window.open('', '_blank'); // ouvert tout de suite, sinon le navigateur le bloque
    try {
      const { key } = await api('GET', '/api/admin/reveal');
      tab.opener = null;
      tab.location = `/ecran.html${key ? `?orga=${encodeURIComponent(key)}` : ''}`;
    } catch (err) { tab?.close(); showErr(err); }
  });
})();
