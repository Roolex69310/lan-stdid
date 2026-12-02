// Pop-up « gage reçu » : données passées dans l'URL (?d=...) par main.js
const data = (() => { try { return JSON.parse(new URLSearchParams(location.search).get('d')) || {}; } catch { return {}; } })();
const $ = (id) => document.getElementById(id);
const duration = data.duration || 10000;

$('icon').textContent = data.icon || '😈';
$('name').textContent = data.name || 'Gage';
// Pop-up générique : gage reçu (« de la part de ») ou autre annonce (sous-titre libre, ex. niveau supérieur)
if (data.kicker) $('kicker').textContent = data.kicker;
if (data.theme) document.body.classList.add(`theme-${data.theme}`);
if (data.from) $('from').textContent = data.from;
else {
  $('from-line').hidden = true;
  $('subtitle').hidden = false;
  $('subtitle').textContent = data.subtitle || '';
}
$('desc').textContent = data.description || '';
if (data.avatar) {
  $('avatar').src = data.avatar;
  $('avatar').hidden = false;
  $('avatar').onerror = () => { $('avatar').hidden = true; };
}
// !important : la barre de temps doit rester animée même avec « animations réduites »
$('timer').style.setProperty('animation-duration', `${duration}ms`, 'important');

// Sons synthétisés (pas de fichier audio) : alerte à l'arrivée, bips du compte à rebours
let audio = null;
try { audio = new AudioContext(); } catch {}
function beep(freq, at = 0, length = 0.22, volume = 0.08) {
  if (!audio) return;
  const t = audio.currentTime + at;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = 'square';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + length + 0.03);
}
beep(660);
beep(990, 0.12);

// Gage « Alt+F4 » : compte à rebours avant que le launcher ferme le jeu
if (data.countdown > 0) {
  $('desc').hidden = true;
  $('countdown').hidden = false;
  let left = data.countdown;
  const show = () => {
    $('count').textContent = left;
    $('count').classList.remove('tick');
    void $('count').offsetWidth; // relance l'animation
    $('count').classList.add('tick');
  };
  show();
  const iv = setInterval(() => {
    left -= 1;
    if (left > 0) { show(); beep(880, 0, 0.12, 0.06); return; }
    clearInterval(iv);
    $('countdown').classList.add('boom');
    $('countdown').textContent = '💥 Jeu fermé !';
    $('card').classList.add('boom');
    beep(220, 0, 0.5, 0.1);
    beep(110, 0.08, 0.6, 0.1);
  }, 1000);
}

function close() {
  $('card').classList.add('out');
  setTimeout(() => window.close(), 450);
}
$('card').addEventListener('click', close);
setTimeout(close, duration);
