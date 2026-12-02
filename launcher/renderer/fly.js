// Gage « La mouche » : des mouches dessinées au canvas qui marchent doucement partout sur l'écran,
// s'arrêtent pour se frotter les pattes, battent des ailes et font parfois un petit vol. Aucun son.
// main.js appelle addFly() (une mouche de plus) et leave() (elles disparaissent en fondu).
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const MARGIN = 40;
const MAX_TURN = 1.6; // rad/s : virages larges, jamais de petits ronds
const SIZE = 1.6;     // taille de la mouche (1 = ~18 px de long)
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches; // animations Windows coupées : pas de vol

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
}
resize();
addEventListener('resize', resize);

const flies = [];
let fading = false, opacity = 1;

// Prochaine destination : n'importe où sur l'écran, mais loin de la position actuelle (traverse l'écran)
function newTarget(f) {
  let x, y, tries = 0;
  do {
    x = rand(MARGIN, W - MARGIN); y = rand(MARGIN, H - MARGIN);
  } while (Math.hypot(x - f.x, y - f.y) < Math.min(W, H) * 0.4 && ++tries < 20);
  f.tx = x; f.ty = y;
}

function walk(f) { f.mode = 'walk'; f.t = rand(2, 6); f.v = rand(22, 40); }

// Petit vol de quelques secondes vers une nouvelle destination
function takeOff(f) { f.mode = 'fly'; f.t = rand(1.5, 3); f.v = rand(180, 260); newTarget(f); }

// Une mouche arrive en marchant depuis un bord de l'écran
function addFly() {
  const side = Math.floor(Math.random() * 4);
  const x = side === 0 ? -15 : side === 1 ? W + 15 : rand(MARGIN, W - MARGIN);
  const y = side === 2 ? -15 : side === 3 ? H + 15 : rand(MARGIN, H - MARGIN);
  const f = { x, y, a: 0, phase: rand(0, 10), s: rand(0.95, 1.2), wobble: rand(0, 10), alt: 0, flap: 0 };
  newTarget(f);
  f.a = Math.atan2(f.ty - y, f.tx - x);
  walk(f);
  flies.push(f);
}

// Fin du gage : fondu
function leave() { fading = true; }
window.addFly = addFly;
window.leave = leave;

function angleDiff(a, b) { return ((b - a + Math.PI * 3) % TAU) - Math.PI; }

function update(f, dt) {
  f.phase += dt;
  f.t -= dt;
  f.flap = Math.max(0, f.flap - dt);
  // Altitude : monte en vol, redescend pour se poser
  const up = f.mode === 'fly' && f.t > 0.45;
  f.alt += ((up ? 1 : 0) - f.alt) * Math.min(1, dt * (up ? 5 : 7));
  if (f.mode === 'rest') {
    if (f.t <= 0) walk(f);
    return;
  }
  if (f.mode === 'walk' && !f.flap && Math.random() < dt * 0.1) f.flap = rand(0.4, 0.9); // bat des ailes sur place
  const flying = f.mode === 'fly';
  // Cap vers la destination, avec une petite hésitation, tourné progressivement
  f.wobble += dt;
  const want = Math.atan2(f.ty - f.y, f.tx - f.x) + Math.sin(f.wobble * 1.3) * 0.25 + Math.sin(f.wobble * 0.47 + 2) * 0.3;
  const maxTurn = (flying ? 4 : MAX_TURN) * dt;
  const turn = Math.max(-maxTurn, Math.min(maxTurn, angleDiff(f.a, want)));
  f.a += turn;
  f.x += Math.cos(f.a) * f.v * dt;
  f.y += Math.sin(f.a) * f.v * dt;
  if (Math.hypot(f.tx - f.x, f.ty - f.y) < (flying ? 60 : 25)) newTarget(f);
  // De temps en temps : pause pour se frotter les pattes, ou petit vol
  if (f.t <= 0) {
    const r = Math.random();
    if (flying) walk(f);
    else if (!REDUCED && r < 0.25) takeOff(f);
    else if (r < 0.6) { f.mode = 'rest'; f.t = rand(1, 3); }
    else walk(f);
  }
}

// ---------- Dessin (vue de dessus, tête vers +x) ----------
function leg(x, side, swing, len) {
  ctx.beginPath();
  ctx.moveTo(x, side * 1.5);
  const kx = x + Math.sin(swing) * 2.5, ky = side * (len * 0.55);
  ctx.lineTo(kx, ky);
  ctx.lineTo(kx + Math.sin(swing) * 2 - 1.2, side * len);
  ctx.stroke();
}

function drawFly(f) {
  const k = f.s * SIZE * (1 + 0.2 * f.alt); // un peu plus grosse en vol (plus près de l'écran)
  // Ombre : s'éloigne et s'estompe quand la mouche vole
  ctx.save();
  ctx.translate(f.x + 14 * f.alt, f.y + 22 * f.alt);
  ctx.rotate(f.a);
  ctx.scale(k, k);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.2 - 0.08 * f.alt})`;
  ctx.beginPath(); ctx.ellipse(-2, 1, 10, 5, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.a);
  ctx.scale(k, k);

  // Pattes (repliées en vol)
  const walking = f.mode === 'walk', resting = f.mode === 'rest';
  if (f.alt < 0.3) {
  ctx.strokeStyle = '#121212'; ctx.lineWidth = 0.9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const w = walking ? f.phase * f.v * 0.45 : 0; // pas en rythme avec la vitesse
  for (const side of [-1, 1]) {
    // pattes avant : se frottent l'une contre l'autre au repos
    if (resting) {
      const rub = Math.sin(f.phase * 25) * 0.8;
      ctx.beginPath(); ctx.moveTo(2.5, side * 1.4); ctx.lineTo(6.5, side * (2.2 + rub)); ctx.lineTo(8.2, side * (0.6 + rub * 0.5)); ctx.stroke();
    } else leg(2.5, side, Math.sin(w + (side > 0 ? 0 : Math.PI)) * 0.5 + 0.5, 7);
    leg(0, side, Math.sin(w + (side > 0 ? Math.PI : 0)) * 0.5, 8);
    leg(-2.5, side, Math.sin(w + (side > 0 ? 0 : Math.PI)) * 0.5 - 0.6, 8.5);
  }
  }

  // Abdomen rayé
  const g = ctx.createRadialGradient(-5, -1.5, 0.5, -5, 0, 7);
  g.addColorStop(0, '#4a4a48'); g.addColorStop(1, '#0c0c0c');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(-5.5, 0, 6.2, 4.3, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(160, 160, 150, .35)'; ctx.lineWidth = 0.6;
  for (const x of [-4, -6.5, -9]) { ctx.beginPath(); ctx.ellipse(x, 0, 1.2, 3.6, 0, -1.2, 1.2); ctx.stroke(); }

  // Thorax et tête
  ctx.fillStyle = '#1b1b1a';
  ctx.beginPath(); ctx.ellipse(0.3, 0, 3.8, 3.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#141414';
  ctx.beginPath(); ctx.arc(4.4, 0, 2.6, 0, TAU); ctx.fill();
  // Gros yeux rouges
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#8c2114';
    ctx.beginPath(); ctx.ellipse(5, side * 1.9, 1.9, 1.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, .55)';
    ctx.beginPath(); ctx.arc(5.5, side * 1.5, 0.45, 0, TAU); ctx.fill();
  }

  // Ailes : repliées vers l'arrière, ou battement rapide (flou) en vol / sur place
  const wing = (angle, alpha) => {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(0, side * 1.2);
      ctx.rotate(side * angle);
      ctx.fillStyle = `rgba(215, 225, 245, ${alpha})`;
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 0.4;
      ctx.beginPath(); ctx.ellipse(-5, 0, 6.5, 2.6, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  };
  if (f.mode === 'fly' || f.flap > 0) {
    const flap = Math.sin(f.phase * 95);
    wing(1.05 - flap * 0.75, 0.2);
    wing(1.05 + flap * 0.75, 0.12);
  } else wing(0.28, 0.38);
  ctx.restore();
}

// ---------- Boucle ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (fading) opacity = Math.max(0, opacity - dt / 1.2);
  for (const f of flies) update(f, dt);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = opacity;
  for (const f of flies) drawFly(f);
  requestAnimationFrame(frame);
}

addFly();
requestAnimationFrame(frame);
