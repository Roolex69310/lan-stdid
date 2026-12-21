// Fenêtre cachée du launcher (soundbank.html) : gage « Boîte à memes ».
// Sons de sons/banque/ (liste donnée par GET /api/sound-bank) enchaînés sans pause, dans un ordre tiré au hasard
// à chaque gage : on mélange toute la banque, on la joue, puis on la remélange (jamais deux fois le même d'affilée).
// Deux gages de suite donnent donc deux séquences différentes. Tout s'arrête au bout de ?s= secondes.
(async () => {
  const q = new URLSearchParams(location.search);
  const end = Date.now() + Math.min(120, Math.max(5, Number(q.get('s')) || 45)) * 1000;
  let list = [];
  try { list = (await (await fetch('/api/sound-bank')).json()).sounds || []; } catch {}
  if (!list.length) return; // banque vide : rien à jouer
  const sounds = list.map((src) => { const a = new Audio(src); a.preload = 'auto'; return a; });
  let current = null;
  // Paquet mélangé (Fisher-Yates) : chaque son passe une fois avant qu'on remélange
  let bag = [];
  let last = -1;
  const next = () => {
    if (!bag.length) {
      bag = sounds.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      if (bag.length > 1 && bag[0] === last) bag.push(bag.shift()); // pas le même son à la jonction de deux paquets
    }
    last = bag.shift();
    return sounds[last];
  };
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

  while (Date.now() < end) { // sans pause : le son suivant part dès que le précédent se termine
    current = next();
    await play(current);
  }
  if (current) current.pause();
})();
