// =========================================================
// Gage « Notif fantôme » (côté site, dans le launcher seulement) : pendant 15 minutes, un des sons de SOUNDS sonne au
// hasard dans le casque de la victime, toutes les 20 à 90 secondes. SILENCIEUX : rien ne s'affiche, jamais.
// Joué par le site et pas par le launcher : on change les sons sans refaire le .exe (action 'ghost-sounds' ; les anciens
// launchers ne connaissent que 'ghost-notif', leurs sons intégrés ne s'ajoutent donc pas aux nôtres).
// Chargé après app.js : utilise state, afterRefresh, LAUNCHER.
// =========================================================
(() => {
  if (!LAUNCHER) return;
  const SOUNDS = ['sons/notif/discord.mp3', 'sons/notif/carillon.mp3'];
  const DURATION = 15 * 60; // secondes
  const between = (a, b) => a + Math.random() * (b - a);
  const now = () => Date.now() + (state.clockOffset || 0); // heure du serveur
  const left = (inf) => DURATION - (now() - Date.parse(inf.at)) / 1000;
  let ctx = null, currentId = null, timer = 0;

  function stop() {
    clearTimeout(timer);
    ctx?.close();
    ctx = currentId = null;
  }

  // Tout est programmé d'avance sur l'horloge audio : Windows ralentit les minuteurs d'une fenêtre réduite ou cachée par un jeu
  async function start(inf) {
    stop();
    currentId = inf.id;
    const c = ctx = new AudioContext();
    try {
      const sounds = await Promise.all(SOUNDS.map(async (url) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(url);
        return c.decodeAudioData(await res.arrayBuffer());
      }));
      if (ctx !== c) return; // arrêté ou relancé pendant le chargement
      const end = left(inf);
      for (let t = between(8, 25); t < end; t += between(20, 90)) {
        const s = c.createBufferSource();
        s.buffer = sounds[Math.floor(Math.random() * sounds.length)];
        s.connect(c.destination);
        s.start(c.currentTime + t);
      }
      timer = setTimeout(stop, (end + 3) * 1000); // le temps de finir le dernier son
    } catch { if (ctx === c) stop(); } // nouvel essai à la prochaine actualisation
  }

  // Le dernier reçu compte : un nouveau gage repart pour 15 minutes, un gage annulé par l'orga s'arrête.
  // Rien n'est mémorisé : launcher fermé puis rouvert, le gage reprend pour le temps qui reste
  afterRefresh.push(() => {
    const inf = state.me && state.inflictions.findLast((i) => i.action === 'ghost-sounds' && i.toId === state.me.id && !i.blocked && !i.done && left(i) > 0);
    if (inf && inf.id !== currentId) start(inf);
    else if (!inf && currentId) stop();
  });
})();
