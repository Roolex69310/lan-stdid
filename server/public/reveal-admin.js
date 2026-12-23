// Admin : avant-première (tout caché sauf les jeux) et grand dévoilement du jour J. Voir server/reveal.js.
// La cinématique est celle de web/reveal-fx.js, chargée ici pour l'aperçu. Utilise api() et showErr() de la page admin.
(() => {
  const anchor = document.getElementById('happyBox');
  if (!anchor) return;
  const box = document.createElement('div');
  box.id = 'revealBox';
  box.className = 'card';
  box.style.cssText = 'margin-bottom:12px; border-color:#ff4fd8';
  box.innerHTML = `
    <div class="row" style="align-items:center; justify-content:space-between; margin-top:0">
      <span>🎬 <strong>Dévoilement du jour J</strong> <span class="muted" id="rvText"></span></span>
      <span id="rvState" class="tag"></span>
    </div>
    <div class="row" style="align-items:center">
      <button type="button" id="rvStart" style="font-size:19px; padding:12px 22px; background:linear-gradient(100deg,#b98cff,#ff4fd8)">🎬 DÉVOILER EN DIRECT</button>
      <button type="button" id="rvCancel" class="danger">Annuler</button>
      <button type="button" id="rvHide">🔒 Tout cacher sauf les jeux</button>
      <button type="button" id="rvPreview" class="ghost">👁 Aperçu de l'animation (ici seulement)</button>
      <button type="button" id="rvFull" class="ghost">🔑 Ouvrir le site complet (orga)</button>
      <button type="button" id="rvOpen" class="ghost">Rendre visible sans animation</button>
    </div>`;
  anchor.before(box);
  const $v = (s) => box.querySelector(s);
  let last = null;
  let offset = 0; // écart avec l'horloge du serveur

  function render() {
    if (!last) return;
    const t = (Date.now() + offset - last.at) / 1000; // secondes depuis le départ (négatif : pas encore parti)
    const pending = last.at && t < 0;
    const playing = last.at && t >= 0 && t * 1000 < last.length;
    const hidden = last.hidden && !(last.at && t >= 0);
    $v('#rvState').textContent = pending ? `🚀 départ dans ${Math.ceil(-t)} s` : playing ? "🎆 en cours sur tous les écrans" : hidden ? '🔒 caché : les joueurs ne voient que les jeux' : '🔓 visible par tous';
    $v('#rvText').textContent = hidden || pending
      ? '— le jour J, tous les écrans partent en même temps ' + last.delay / 1000 + ' s après ton clic (' + last.length / 1000 + ' s d\'animation, monte le son !)'
      : '— cache tout le site sauf les jeux, pour envoyer le launcher à l\'avance sans rien spoiler';
    $v('#rvStart').hidden = !hidden || pending;
    $v('#rvCancel').hidden = !(pending && -t * 1000 > last.cancel);
    $v('#rvHide').hidden = hidden || playing;
    $v('#rvFull').hidden = !hidden || pending;
    $v('#rvOpen').hidden = !hidden || pending;
    $v('#rvPreview').hidden = pending || playing;
  }
  async function load() {
    if (document.getElementById('app')?.hidden) return;
    try { set(await api('GET', '/api/admin/reveal')); } catch (err) { showErr(err); }
  }
  function set(data) { last = data; offset = data.now - Date.now(); render(); }
  const act = async (route) => { try { set(await api('POST', `/api/admin/reveal/${route}`, {})); showErr(null); } catch (err) { showErr(err); } };

  $v('#rvStart').addEventListener('click', () => {
    if (confirm('C\'est le moment ? L\'animation va partir sur TOUS les écrans, puis tout le site sera visible.')) act('start');
  });
  $v('#rvCancel').addEventListener('click', () => act('cancel'));
  $v('#rvHide').addEventListener('click', () => {
    if (confirm('Cacher tout le site sauf les jeux ? Les joueurs ne pourront plus utiliser le reste jusqu\'au dévoilement (rien n\'est effacé).')) act('hide');
  });
  $v('#rvOpen').addEventListener('click', () => {
    if (confirm('Rendre tout le site visible SANS l\'animation ? La surprise sera perdue.')) act('open');
  });
  // Le lien contient la clé orga : à garder pour toi (ce navigateur s'en souvient ensuite)
  $v('#rvFull').addEventListener('click', () => window.open(`/?orga=${encodeURIComponent(last.key)}`, '_blank', 'noopener'));
  $v('#rvPreview').addEventListener('click', async () => {
    try {
      if (!window.RevealFX) {
        const css = document.createElement('link');
        css.rel = 'stylesheet'; css.href = '/reveal.css';
        const font = document.createElement('link');
        font.rel = 'stylesheet'; font.href = 'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&display=swap';
        document.head.append(css, font);
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/reveal-fx.js'; s.onload = resolve; s.onerror = () => reject(new Error("Impossible de charger l'aperçu"));
          document.head.append(s);
        });
      }
      const [players, { dates }, { days }] = await Promise.all([api('GET', '/api/profiles'), api('GET', '/api/info'), api('GET', '/api/admin/program')]);
      const t0 = performance.now() + 600;
      RevealFX.play({ clock: () => (performance.now() - t0) / 1000, players, dates, program: days, skippable: true });
    } catch (err) { showErr(err); }
  });

  setInterval(render, 500);
  setInterval(load, 8000);
  new MutationObserver(load).observe(document.getElementById('app'), { attributes: true, attributeFilter: ['hidden'] });
  load();
})();
