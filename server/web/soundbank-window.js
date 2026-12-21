// Fenêtre cachée du launcher (soundbank.html) : gage « Boîte à sons ».
// Sons pris au hasard dans sons/banque/ (liste donnée par GET /api/sound-bank), à la suite, avec une petite
// pause aléatoire entre deux, jamais deux fois le même d'affilée. Tout s'arrête au bout de ?s= secondes.
(async () => {
  const q = new URLSearchParams(location.search);
  const end = Date.now() + Math.min(120, Math.max(5, Number(q.get('s')) || 45)) * 1000;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let list = [];
  try { list = (await (await fetch('/api/sound-bank')).json()).sounds || []; } catch {}
  if (!list.length) return; // banque vide : rien à jouer
  const sounds = list.map((src) => { const a = new Audio(src); a.preload = 'auto'; return a; });
  let last = -1;
  let current = null;
  setTimeout(() => { if (current) current.pause(); }, Math.max(0, end - Date.now())); // coupe le son en cours à la fin

  // Joue un son jusqu'au bout (ou jusqu'à la fin du gage) ; résout aussi si le fichier est illisible
  const play = (a) => new Promise((resolve) => {
    const done = () => { clearTimeout(t); a.removeEventListener('ended', done); a.removeEventListener('error', done); resolve(); };
    const t = setTimeout(done, Math.max(0, end - Date.now()));
    a.addEventListener('ended', done);
    a.addEventListener('error', done);
    a.currentTime = 0;
    a.play().catch(done);
  });

  await wait(300 + Math.random() * 1200);
  while (Date.now() < end) {
    let i = Math.floor(Math.random() * sounds.length);
    if (sounds.length > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (sounds.length - 1))) % sounds.length;
    last = i;
    current = sounds[i];
    await play(current);
    if (Date.now() < end) await wait(400 + Math.random() * 2600);
  }
  if (current) current.pause();
})();
