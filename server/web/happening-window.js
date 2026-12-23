// Fenêtre d'annonce du launcher (happening.html) : affiche l'annonce reçue dans l'adresse, avec ou sans son
// (le launcher ouvre une fenêtre par écran, le son n'est joué que dans une seule).
(async () => {
  const q = new URLSearchParams(location.search);
  let a = null;
  try { a = JSON.parse(q.get('d') || 'null'); } catch {}
  if (!a) return;
  // Grand dévoilement du jour J : cinématique à part, chargée seulement pour elle
  if (a.theme === 'reveal') {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'reveal.css';
    const js = document.createElement('script');
    js.src = 'reveal-fx.js';
    js.onload = () => RevealFX.live({ at: a.at, players: a.players, sound: q.get('sound') === '1' });
    document.head.append(css, js);
    return;
  }
  // La police d'affichage arrive de Google Fonts : on l'attend un court instant
  await Promise.race([document.fonts ? document.fonts.ready : null, new Promise((r) => setTimeout(r, 600))]);
  HappeningFX.show(a, { me: q.get('me') || null, sound: q.get('sound') === '1', clickable: false });
})();
