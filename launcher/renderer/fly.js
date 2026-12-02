// Gage « La mouche » : des mouches dessinées au canvas qui marchent, se frottent les pattes et s'envolent
// en bourdonnant. main.js appelle addFly() (une mouche de plus) et leave() (elles s'en vont).
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches; // pas d'envols rapides
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const MARGIN = 70;

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
}
resize();
addEventListener('resize', resize);

const flies = [];

function flyTo(f, x, y, speed) {
  f.mode = 'fly'; f.tx = x; f.ty = y; f.v = speed;
}

// Prochaine activité : marcher, se reposer (frotter les pattes) ou s'envoler ailleurs
function next(f) {
  const r = Math.random();
  if (!REDUCED && r < 0.3) flyTo(f, rand(MARGIN, W - MARGIN), rand(MARGIN, H - MARGIN), rand(550, 750));
  else if (r < 0.65) { f.mode = 'rest'; f.t = rand(1, 3.5); }
  else { f.mode = 'walk'; f.t = rand(1.5, 4); f.v = REDUCED ? rand(15, 30) : rand(25, 60); f.turn = 0; }
}

// Une mouche arrive par un bord de l'écran
function addFly() {
  const side = Math.floor(Math.random() * 4);
  const x = side === 0 ? -30 : side === 1 ? W + 30 : rand(0, W);
  const y = side === 2 ? -30 : side === 3 ? H + 30 : rand(0, H);
  const f = { x, y, a: 0, alt: 1, phase: rand(0, 10), s: rand(0.95, 1.2), turn: 0, t: 0 };
  flyTo(f, rand(MARGIN, W - MARGIN), rand(MARGIN, H - MARGIN), REDUCED ? 250 : 600);
  f.a = Math.atan2(f.ty - y, f.tx - x);
  flies.push(f);
}

// Fin du gage : chaque mouche file vers le bord le plus proche
function leave() {
  for (const f of flies) {
    const d = [f.x, W - f.x, f.y, H - f.y];
    const i = d.indexOf(Math.min(...d));
    f.leaving = true;
    flyTo(f, i === 0 ? -80 : i === 1 ? W + 80 : f.x, i === 2 ? -80 : i === 3 ? H + 80 : f.y, 900);
  }
}
window.addFly = addFly;
window.leave = leave;

function angleDiff(a, b) { return ((b - a + Math.PI * 3) % TAU) - Math.PI; }

function update(f, dt) {
  f.phase += dt;
  if (f.mode === 'fly') {
    const dx = f.tx - f.x, dy = f.ty - f.y, dist = Math.hypot(dx, dy);
    const want = Math.atan2(dy, dx) + Math.sin(f.phase * 13) * 0.45; // vol en zigzag
    f.a += angleDiff(f.a, want) * Math.min(1, dt * 10);
    const step = Math.min(dist, f.v * dt);
    f.x += Math.cos(f.a) * step; f.y += Math.sin(f.a) * step;
    f.alt += (1 - f.alt) * Math.min(1, dt * 8);
    if (dist < 12 && !f.leaving) next(f);
    return;
  }
  f.alt += (0 - f.alt) * Math.min(1, dt * 10); // atterrissage
  f.t -= dt;
  if (f.mode === 'walk') {
    f.turn = Math.max(-2.5, Math.min(2.5, f.turn + rand(-1, 1) * 8 * dt));
    // Près d'un bord : demi-tour vers le centre
    if (f.x < MARGIN || f.x > W - MARGIN || f.y < MARGIN || f.y > H - MARGIN) {
      f.turn = angleDiff(f.a, Math.atan2(H / 2 - f.y, W / 2 - f.x)) * 3;
    }
    f.a += f.turn * dt;
    f.x += Math.cos(f.a) * f.v * dt; f.y += Math.sin(f.a) * f.v * dt;
  } else if (Math.random() < dt * 0.6) {
    f.a += rand(-0.6, 0.6); // au repos, petit pivot de temps en temps
  }
  if (f.t <= 0) next(f);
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
  const k = f.s * (1 + 0.25 * f.alt) * 1.15;
  // Ombre (décalée quand la mouche vole)
  ctx.save();
  ctx.translate(f.x + 9 * f.alt, f.y + 14 * f.alt);
  ctx.rotate(f.a);
  ctx.scale(k, k);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.22 - 0.1 * f.alt})`;
  ctx.beginPath(); ctx.ellipse(-2, 0, 10, 5, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.a);
  ctx.scale(k, k);
  const walking = f.mode === 'walk', resting = f.mode === 'rest', flying = f.alt > 0.5;

  // Pattes (repliées en vol)
  if (!flying) {
    ctx.strokeStyle = '#121212'; ctx.lineWidth = 0.9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const w = walking ? f.phase * 22 : 0;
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

  // Ailes : repliées en arrière au repos, battement flou en vol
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
  if (flying) {
    const flap = Math.sin(f.phase * 95);
    wing(1.05 - flap * 0.75, 0.2);
    wing(1.05 + flap * 0.75, 0.12);
  } else wing(0.28, 0.38);
  ctx.restore();
}

// ---------- Bourdonnement (Web Audio, seulement quand une mouche vole) ----------
let audio = null;
function initAudio() {
  try {
    const ac = new AudioContext();
    const master = ac.createGain(); master.gain.value = 0;
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1400; filter.Q.value = 2;
    const oscs = [205, 211].map((hz) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; return o; });
    const lfo = ac.createOscillator(); lfo.frequency.value = 27;
    const depth = ac.createGain(); depth.gain.value = 14;
    lfo.connect(depth);
    for (const o of oscs) { depth.connect(o.frequency); o.connect(filter); o.start(); }
    lfo.start();
    filter.connect(master); master.connect(ac.destination);
    ac.resume().catch(() => {});
    audio = { ac, master, oscs };
  } catch { audio = null; }
}

function updateAudio() {
  if (!audio) return;
  const flying = flies.filter((f) => f.alt > 0.5);
  const t = audio.ac.currentTime;
  audio.master.gain.setTargetAtTime(flying.length ? 0.05 : 0, t, 0.06);
  const hz = 195 + Math.sin(t * 3) * 15 + flying.length * 8;
  audio.oscs[0].frequency.setTargetAtTime(hz, t, 0.1);
  audio.oscs[1].frequency.setTargetAtTime(hz * 1.03, t, 0.1);
}

// ---------- Boucle ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const f of flies) update(f, dt);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  for (const f of flies) drawFly(f);
  updateAudio();
  requestAnimationFrame(frame);
}

initAudio();
addFly();
requestAnimationFrame(frame);
