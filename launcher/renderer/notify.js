// Pop-up « gage reçu » : données passées dans l'URL (?d=...) par main.js
const data = (() => { try { return JSON.parse(new URLSearchParams(location.search).get('d')) || {}; } catch { return {}; } })();
const $ = (id) => document.getElementById(id);
const duration = data.duration || 10000;

$('icon').textContent = data.icon || '😈';
$('name').textContent = data.name || 'Gage';
$('from').textContent = data.from || '???';
$('desc').textContent = data.description || '';
if (data.avatar) {
  $('avatar').src = data.avatar;
  $('avatar').hidden = false;
  $('avatar').onerror = () => { $('avatar').hidden = true; };
}
// !important : la barre de temps doit rester animée même avec « animations réduites »
$('timer').style.setProperty('animation-duration', `${duration}ms`, 'important');

// Petit son d'alerte (deux notes), pour le remarquer même concentré sur la partie
try {
  const ctx = new AudioContext();
  [[660, 0], [990, 0.12]].forEach(([freq, at]) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.22);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + at);
    o.stop(ctx.currentTime + at + 0.25);
  });
} catch {}

function close() {
  $('card').classList.add('out');
  setTimeout(() => window.close(), 450);
}
$('card').addEventListener('click', close);
setTimeout(close, duration);
