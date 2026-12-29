// =========================================================
// « Avant d'installer les jeux » (dans le launcher seulement) : couper l'antivirus de Windows (tuto) et mettre les jeux
// en fenêtré. S'ouvre toute seule à chaque ouverture du launcher tant que le site est caché (avant-première) et que les
// deux cases ne sont pas cochées ; se relit avec le bouton « Avant d'installer » de l'onglet Jeux.
// Vu avant le dévoilement : ne rien y écrire qui trahisse les fonctions cachées (gages, pop-ups…).
// Windows rallume son antivirus tout seul au bout d'un moment : c'est l'exclusion du dossier des jeux qui les protège.
// Chargé après app.js : utilise $, $$, store, state, afterRefresh, LAUNCHER.
// =========================================================
(() => {
  if (!LAUNCHER) return;
  const el = document.createElement('div');
  el.id = 'consignes';
  el.className = 'modal';
  el.hidden = true;
  // Les liens windowsdefender:// ouvrent directement la page des réglages (le launcher les passe à Windows) ;
  // le chemin à la main est toujours écrit à côté, au cas où
  el.innerHTML = `
    <div class="hud-panel av-panel" role="dialog" aria-modal="true" aria-labelledby="av-title">
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <h1 id="av-title">Avant d'installer les jeux</h1>
      <p class="muted">Deux choses à régler, 3 minutes en tout. Sans ça, des jeux risquent de ne pas se lancer.</p>
      <div class="av-cards">
        <section class="av-card">
          <h2><i>1</i>Désactive l'antivirus de Windows</h2>
          <p class="av-why">Il peut prendre des fichiers de jeux pour des virus et les supprimer sans te prévenir.</p>
          <ol>
            <li>
              <a class="btn primary av-open" href="windowsdefender://threatsettings" target="_blank" rel="noopener">Ouvrir le réglage ↗</a>
              <small>Rien ne s'ouvre ? Menu Démarrer → <b>Sécurité Windows</b> → <b>Protection contre les virus et menaces</b> → <b>Gérer les paramètres</b>.</small>
            </li>
            <li>
              Coupe la <b>Protection en temps réel</b>, puis réponds <b>Oui</b> à Windows.
              <div class="av-win" aria-hidden="true"><span>Protection en temps réel</span><span class="av-toggle"><i></i></span><em></em></div>
              <small>Windows refuse ? Coupe d'abord la <b>Protection contre les falsifications</b>, plus bas.</small>
            </li>
            <li>
              Ajoute le dossier des jeux aux exclusions. <b class="av-key">Le plus important</b> : Windows rallume son antivirus tout seul, et là il ne touchera pas aux jeux.
              <div class="av-line"><a class="btn primary av-open" href="windowsdefender://exclusions" target="_blank" rel="noopener">Ouvrir les exclusions ↗</a>
                <div class="av-win" aria-hidden="true"><span class="av-add">+ Ajouter une exclusion</span><b>›</b><span class="av-menu">Dossier</span></div></div>
              <small>Ou tout en bas de la même page : <b>Ajouter ou supprimer des exclusions</b>. Le dossier à choisir (crée-le s'il n'existe pas encore) :</small>
              <div class="av-path"><code id="av-dir"></code><button type="button" class="btn ghost" id="av-copy">Copier</button></div>
            </li>
          </ol>
          <p class="av-note">Les jeux sont installés ? Tu peux rallumer la protection, l'exclusion suffit. Avast, Norton, McAfee… : pareil dans leurs réglages.</p>
        </section>
        <section class="av-card">
          <h2><i>2</i>Tous tes jeux en fenêtré</h2>
          <p class="av-why">Jamais en plein écran : ça gêne le launcher, et l'écran devient noir à chaque changement de fenêtre.</p>
          <div class="av-screens" aria-hidden="true">
            <figure class="no"><div><i></i></div><figcaption>✕ Plein écran</figcaption></figure>
            <figure class="yes"><div><i></i></div><figcaption>✓ Fenêtré</figcaption></figure>
          </div>
          <ul>
            <li>Dans le jeu : <b>Options</b> → <b>Graphismes</b> (ou Affichage) → <b>Mode d'affichage</b>.</li>
            <li>Choisis <b>Fenêtré sans bordure</b> : l'image prend quand même tout l'écran. Sinon, <b>Fenêtré</b>.</li>
            <li>Pas d'option ? Essaie <kbd>Alt</kbd> + <kbd>Entrée</kbd>. Minecraft et Roblox : <kbd>F11</kbd>.</li>
          </ul>
          <p class="av-note">À faire au premier lancement de chaque jeu.</p>
        </section>
      </div>
      <div class="av-foot">
        <label class="check"><input type="checkbox"> Antivirus : c'est fait</label>
        <label class="check"><input type="checkbox"> Jeux en fenêtré : compris</label>
        <button type="button" id="av-ok" class="btn primary" disabled></button>
      </div>
    </div>`;
  document.body.append(el);
  const boxes = $$('#consignes input[type="checkbox"]');
  let forced = false; // ouverte toute seule : il faut cocher les deux cases pour la fermer

  // Pour la relire quand on veut, en haut de l'onglet Jeux
  const again = document.createElement('button');
  again.type = 'button';
  again.id = 'av-again';
  again.className = 'btn ghost';
  again.textContent = '⚠️ Avant d\'installer';
  $('.howto').after(again);
  again.addEventListener('click', () => open(false));

  const ready = () => boxes.every((b) => b.checked);
  function sync() {
    $('#av-ok').disabled = forced && !ready();
    $('#av-ok').textContent = !forced ? 'Fermer' : ready() ? 'C\'est bon, on installe' : 'Coche les deux cases';
  }
  async function open(auto) {
    if (!el.hidden) return;
    forced = auto;
    for (const b of boxes) b.checked = store.get('consignes', false);
    sync();
    el.hidden = false;
    $('.av-cards').scrollTop = 0;
    $('.av-open').focus({ preventScroll: true });
    const { installDir } = await LAUNCHER.settings().catch(() => ({}));
    $('#av-dir').textContent = installDir || 'le dossier affiché dans Réglages';
    $('#av-copy').hidden = !installDir;
    $('#av-copy').textContent = 'Copier';
  }
  function close() {
    if (ready()) store.set('consignes', true);
    el.hidden = true;
  }
  for (const b of boxes) b.addEventListener('change', sync);
  $('#av-ok').addEventListener('click', close);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.hidden && !forced) close(); });
  $('#av-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('#av-dir').textContent); } catch { // serveur local en http : pas de presse-papiers
      getSelection().selectAllChildren($('#av-dir'));
      document.execCommand('copy');
    }
    $('#av-copy').textContent = 'Copié ✓';
  });

  // À l'ouverture du launcher, tant que le site est caché ; se retire dès que l'orga lance le dévoilement
  afterRefresh.push(() => {
    const teaser = !!state.reveal?.hidden && !state.reveal.at;
    if (teaser && state.screen === 'main' && !store.get('consignes', false)) open(true);
    else if (!teaser && forced) { forced = false; el.hidden = true; }
  });
})();
