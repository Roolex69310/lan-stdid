// Le pourcentage monte par à-coups, comme un vrai (mais il n'atteint jamais vraiment 100 avant la fermeture)
const ms = Number(new URLSearchParams(location.search).get('ms')) || 8000;
const el = document.getElementById('pct');
let pct = 0;
const t0 = Date.now();
(function tick() {
  const target = Math.min(100, Math.floor(((Date.now() - t0) / ms) * 110));
  if (pct < target) pct = Math.min(target, pct + 1 + Math.floor(Math.random() * 12));
  el.textContent = pct;
  setTimeout(tick, 250 + Math.random() * 700);
})();
