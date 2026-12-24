// Admin, « En direct » : ouvrir l'écran de la salle (télé / projecteur). Voir server/screen.js et web/ecran.html.
(() => {
  const { slot, openSite } = Admin;
  slot('quick-screen').innerHTML = `<div class="line"><i>📺</i><div>Écran de la salle<small>classement, programme et gages sur la télé</small></div>
      <span><button type="button" id="scOpen">Ouvrir</button><button type="button" id="scPreview" hidden>Aperçu</button></span></div>
    <details class="fold"><summary>Comment le brancher ?</summary><p class="muted">Sur le PC relié à la télé, ouvre <code>${location.origin}/ecran.html</code> et clique une fois : plein écran et son.
      Tant que le site est caché, il n'affiche que le logo, puis il joue le dévoilement avec les autres écrans.</p></details>`;
  $('#scOpen').addEventListener('click', () => window.open('/ecran.html', '_blank', 'noopener'));
  // Site caché (bouton montré par reveal-admin.js) : l'écran complet grâce à la clé orga, à ne pas ouvrir sur la télé, ça spoile
  $('#scPreview').addEventListener('click', () => openSite('/ecran.html'));
})();
