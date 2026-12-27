const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Dans le launcher Windows, window.lan donne accès à l'installation automatique des jeux
const LAUNCHER = window.lan && window.lan.isLauncher ? window.lan : null;

// Logo LAN STDID : église à deux clochers (tracé néon, se dessine au démarrage)
const LOGO = (() => {
  let d = 0;
  const line = (cls, attrs) => `<${attrs.circle ? 'circle' : 'path'} class="${cls}" pathLength="1" style="--d:${d++}" ${attrs.circle || `d="${attrs.d}"`}/>`;
  return `<svg viewBox="0 0 64 64" aria-label="LAN STDID">
    ${line('ln', { d: 'M5 58H59' })}
    ${line('ln', { d: 'M9 58V26H23V58' })}
    ${line('ln', { d: 'M41 58V26H55V58' })}
    ${line('ln', { d: 'M8 26L16 9L24 26' })}
    ${line('ln', { d: 'M40 26L48 9L56 26' })}
    ${line('ln', { d: 'M23 36L32 26L41 36' })}
    ${line('ln', { d: 'M13 38V33a3 3 0 0 1 6 0V38' })}
    ${line('ln', { d: 'M45 38V33a3 3 0 0 1 6 0V38' })}
    ${line('ln accent', { d: 'M28 58V50a4 4 0 0 1 8 0V58' })}
    ${line('ln accent', { circle: 'cx="32" cy="40" r="3"' })}
    ${line('ln accent', { d: 'M16 9V3M13.5 5.5H18.5' })}
    ${line('ln accent', { d: 'M48 9V3M45.5 5.5H50.5' })}
    <path class="bell" d="M14.5 37c0-3 1-4 1.5-4s1.5 1 1.5 4z"/>
    <path class="bell" d="M46.5 37c0-3 1-4 1.5-4s1.5 1 1.5 4z"/>
  </svg>`;
})();
for (const el of document.querySelectorAll('[data-logo]')) el.innerHTML = LOGO;

const state = {
  me: null, games: null, profiles: [], trophies: [], awards: [],
  rewards: [], purchases: [], forfeits: [], inflictions: [], adjustments: [], install: {},
  tab: 'games', screen: 'boot', keys: {}, shownPoints: null,
};

// ---------- Stockage local (identité du joueur sur ce navigateur) ----------
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem('lan.' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('lan.' + key, JSON.stringify(value)); } catch {}
  },
};

// Lien « site complet (orga) » de l'admin : ?orga=<clé>, retenue sur cet appareil
{
  const key = new URLSearchParams(location.search).get('orga');
  if (key) { store.set('orgaKey', key); history.replaceState(null, '', location.pathname); }
}

async function api(method, path, body) {
  const headers = body ? { 'content-type': 'application/json' } : {};
  // Orga : accès au site complet avant le dévoilement (clé donnée par l'admin, voir reveal.js)
  const orgaKey = store.get('orgaKey', '');
  if (orgaKey) headers['x-lan-key'] = orgaKey;
  const res = await fetch(path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

// =========================================================
// Effets : particules de fond + explosions (confettis, étincelles)
// =========================================================
const fx = (() => {
  const bg = $('#fx');
  const top = document.createElement('canvas');
  top.id = 'burst';
  document.body.append(top);
  const bctx = bg.getContext('2d');
  const tctx = top.getContext('2d');
  let W = 0, H = 0;
  const embers = [];
  const parts = [];
  const COLORS = ['#b98cff', '#ff4fd8', '#b6ff3b', '#ffc83d', '#ffffff'];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    for (const [cv, ctx] of [[bg, bctx], [top, tctx]]) {
      cv.width = W * dpr; cv.height = H * dpr;
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const target = REDUCED ? 0 : Math.round(Math.min(80, (W * H) / 20000));
    while (embers.length < target) embers.push(newEmber(true));
    embers.length = target;
  }

  function newEmber(anywhere) {
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : H + 10,
      r: 0.6 + Math.random() * 1.8,
      vy: -(0.12 + Math.random() * 0.45),
      vx: (Math.random() - 0.5) * 0.15,
      c: Math.random() < 0.6 ? '185,140,255' : '255,79,216',
      ph: Math.random() * Math.PI * 2,
    };
  }

  function burst(x, y, { count = 60, power = 9, confetti = false, colors = COLORS } = {}) {
    if (REDUCED) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = power * (0.35 + Math.random() * 0.75);
      parts.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - (confetti ? power * 0.6 : 0),
        g: confetti ? 0.22 : 0.12,
        life: 0,
        max: 50 + Math.random() * (confetti ? 70 : 30),
        c: colors[(Math.random() * colors.length) | 0],
        s: confetti ? 5 + Math.random() * 6 : 1.5 + Math.random() * 2.5,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4,
        confetti,
      });
    }
  }

  function frame(t) {
    bctx.clearRect(0, 0, W, H);
    bctx.globalCompositeOperation = 'lighter';
    for (const e of embers) {
      e.y += e.vy; e.x += e.vx + Math.sin(t / 1500 + e.ph) * 0.12;
      if (e.y < -10) Object.assign(e, newEmber(false));
      const a = 0.25 + 0.25 * Math.sin(t / 600 + e.ph);
      bctx.fillStyle = `rgba(${e.c},${a})`;
      bctx.beginPath(); bctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); bctx.fill();
    }
    bctx.globalCompositeOperation = 'source-over';

    tctx.clearRect(0, 0, W, H);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life++; p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      if (p.life > p.max) { parts.splice(i, 1); continue; }
      tctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      tctx.fillStyle = p.c;
      if (p.confetti) {
        tctx.save(); tctx.translate(p.x, p.y); tctx.rotate(p.rot);
        tctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * Math.abs(Math.cos(p.rot * 2)) + 1);
        tctx.restore();
      } else {
        tctx.beginPath(); tctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); tctx.fill();
      }
    }
    tctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }

  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
  return { burst };
})();

// =========================================================
// Petits outils d'animation
// =========================================================
function countUp(el, from, to, dur = 900) {
  if (!el) return;
  if (REDUCED || from === to) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
    else replay(el, 'bump');
  };
  requestAnimationFrame(step);
}

function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // force le navigateur à relancer l'animation
  el.classList.add(cls);
}

function toast(html, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = html;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 5000);
}

// Transition "balayage" entre deux écrans
async function show(screen) {
  if (screen === state.screen) return;
  if (!REDUCED) {
    replay($('#wipe'), 'run');
    await wait(480);
  }
  for (const s of $$('.screen')) s.hidden = s.id !== `screen-${screen}`;
  state.screen = screen;
  scrollTo(0, 0);
  if (screen === 'main') requestAnimationFrame(positionInk);
}

// =========================================================
// Démarrage : séquence de "boot" pendant le vrai chargement
// =========================================================
async function boot() {
  const logBox = $('#boot-log');
  const fill = $('.boot-fill');
  logBox.innerHTML = '';
  const log = (html) => { const d = document.createElement('div'); d.innerHTML = html; logBox.append(d); };
  const t0 = performance.now();

  fill.style.width = '8%';
  log('&gt; initialisation du HUD…');
  await wait(250);
  try {
    log('&gt; recherche du serveur de la LAN…');
    fill.style.width = '30%';
    const info = await api('GET', '/api/info');
    $('#lan-name').textContent = info.name;
    document.title = `${info.name} — LAN STDID`;
    for (const el of $$('[data-dates]')) el.textContent = info.dates || '';
    log(`&gt; serveur <b>${esc(info.name)}</b> en ligne`);
    fill.style.width = '55%';
    await loadAll();
    const { games, profiles, trophies } = state;
    await wait(200);
    log(`&gt; ${games.length} jeu${games.length > 1 ? 'x' : ''} · ${profiles.length} joueur${profiles.length > 1 ? 's' : ''}${isTeaser() ? '' : ` · ${trophies.length} trophée${trophies.length > 1 ? 's' : ''}`} <b>[OK]</b>`);
    fill.style.width = '85%';
  } catch {
    log('<em>&gt; serveur injoignable — nouvel essai dans 3 s</em>');
    fill.style.width = '0';
    await wait(3000);
    return boot();
  }
  await wait(Math.max(0, 1500 - (performance.now() - t0)));
  fill.style.width = '100%';
  log('&gt; prêt. <b>GLHF</b>');
  await wait(450);

  const id = store.get('profileId', null);
  state.me = state.profiles.find((p) => p.id === id) || null;
  if (state.me) { rememberProfile(state.me.id); enterMain(); }
  else openProfileEditor(false);
}

// Retient le profil sur cet appareil (et le signale au launcher pour ses notifications)
function rememberProfile(id) {
  store.set('profileId', id);
  if (LAUNCHER) LAUNCHER.setProfile(id).catch(() => {});
}

// =========================================================
// Profil
// =========================================================
let pendingAvatar = null;
let randomHue = null;

function avatarUrl(p) {
  return p && p.avatar ? p.avatar : generatedAvatar(p ? p.name : '?');
}

// Avatar par défaut : initiales sur un dégradé néon dont la couleur dépend du pseudo
function generatedAvatar(name, hue = null) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  if (hue === null) hue = [...(name || '?')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, `hsl(${hue}, 95%, 55%)`);
  g.addColorStop(1, `hsl(${(hue + 70) % 360}, 90%, 30%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,.12)';
  ctx.lineWidth = 2;
  for (let i = -256; i < 256; i += 22) { ctx.beginPath(); ctx.moveTo(i, 256); ctx.lineTo(i + 256, 0); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,.95)';
  ctx.font = 'bold 112px "Chakra Petch", Bahnschrift, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.35)';
  ctx.shadowBlur = 12;
  ctx.fillText((name || '?').trim().slice(0, 2).toUpperCase() || '?', 128, 136);
  return c.toDataURL('image/png');
}

// Recadre l'image choisie (ou la photo prise au téléphone) en carré 256x256
function cropToSquare(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 256, 256);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('Image illisible'));
    img.src = URL.createObjectURL(file);
  });
}

function openProfileEditor(editing) {
  pendingAvatar = null;
  randomHue = null;
  $('#profile-error').textContent = '';
  $('#profile-kicker').textContent = editing ? '// MON PROFIL' : '// NOUVEAU JOUEUR';
  $('#profile-title').textContent = editing ? 'Modifier mon profil' : 'Crée ton profil';
  $('#profile-submit span').textContent = editing ? 'Enregistrer' : "C'est parti";
  $('#profile-cancel').hidden = !editing;
  $('#profile-logout').hidden = !editing;
  $('#profile-name').value = editing ? state.me.name : '';
  $('#avatar-preview').src = editing ? avatarUrl(state.me) : generatedAvatar('?');

  // Sur un nouvel appareil (ex. téléphone), on peut reprendre un profil existant
  const others = state.profiles.filter((p) => !state.me || p.id !== state.me.id);
  $('#existing').hidden = editing || !others.length;
  $('#existing-list').innerHTML = others.map((p, i) =>
    `<button type="button" data-id="${esc(p.id)}" style="--i:${i}"><img class="avatar sm" src="${esc(avatarUrl(p))}" alt="">${esc(p.name)}</button>`).join('');
  show('profile').then(() => $('#profile-name').focus());
}

$('#existing-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn) return;
  state.me = state.profiles.find((p) => p.id === btn.dataset.id);
  rememberProfile(state.me.id);
  markAllSeen();
  enterMain();
});

// Pas d'animation pour les trophées, récompenses, gages et niveaux obtenus avant
function markAllSeen() {
  store.set('seenAwards', state.awards.filter((a) => a.profileId === state.me.id).map((a) => a.id));
  store.set('ticketStates', myTicketStates());
  store.set('seenForfeits', myInflictionIds());
  store.set('seenAdjustments', myAdjustmentIds());
  store.set('seenLevel', state.me.level ?? null);
  store.set('seenLevelPoints', state.me.levelPoints ?? 0);
}

$('#profile-name').addEventListener('input', () => {
  const name = $('#profile-name').value || '?';
  if (randomHue !== null) {
    pendingAvatar = generatedAvatar(name, randomHue);
    $('#avatar-preview').src = pendingAvatar;
  } else if (!state.me && !pendingAvatar) {
    $('#avatar-preview').src = generatedAvatar(name);
  }
});

$('#avatar-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    pendingAvatar = await cropToSquare(file);
    randomHue = null;
    $('#avatar-preview').src = pendingAvatar;
    replay($('#avatar-preview'), 'flip');
  } catch (err) {
    $('#profile-error').textContent = err.message;
  }
});

$('#avatar-random').addEventListener('click', (e) => {
  randomHue = Math.floor(Math.random() * 360);
  pendingAvatar = generatedAvatar($('#profile-name').value || '?', randomHue);
  $('#avatar-preview').src = pendingAvatar;
  replay($('#avatar-preview'), 'flip');
  const r = $('#avatar-preview').getBoundingClientRect();
  fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 26, power: 5 });
});

$('#profile-cancel').addEventListener('click', () => show('main'));

$('#profile-logout').addEventListener('click', () => {
  store.set('profileId', null);
  state.me = null;
  state.shownPoints = null;
  openProfileEditor(false);
});

$('#profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#profile-name').value.trim();
  const btn = $('#profile-submit');
  try {
    if (state.me) {
      const body = { name };
      if (pendingAvatar) body.avatar = pendingAvatar;
      state.me = await api('PUT', `/api/profiles/${state.me.id}`, body);
    } else {
      state.me = await api('POST', '/api/profiles', { name, avatar: pendingAvatar || generatedAvatar(name) });
      store.set('seenAwards', []);
      store.set('ticketStates', {});
      store.set('seenLevel', 1);
      store.set('seenLevelPoints', 0);
      store.set('seenForfeits', []);
      store.set('seenAdjustments', []);
      setTimeout(() => toast(`Bienvenue <b>${esc(state.me.name)}</b> ! ${LAUNCHER ? 'Tes jeux s\'installent automatiquement.' : 'Récupère les jeux de la LAN.'}`), 900);
    }
    rememberProfile(state.me.id);
    const r = btn.getBoundingClientRect();
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 50, power: 8 });
    enterMain();
  } catch (err) {
    $('#profile-error').textContent = err.message;
    replay($('#profile-error'), 'bump');
  }
});

$('#me').addEventListener('click', () => openProfileEditor(true));

// =========================================================
// Site principal
// =========================================================
let pollTimer = null;
async function enterMain() {
  state.keys = {};
  await initLauncher();
  // Première visite avec ce profil sur cet appareil : pas d'animation pour les récompenses déjà acquises
  if (store.get('ticketStates', null) === null) store.set('ticketStates', myTicketStates());
  if (store.get('seenLevel', null) === null && state.me.level !== undefined) {
    store.set('seenLevel', state.me.level);
    store.set('seenLevelPoints', state.me.levelPoints);
  }
  if (store.get('seenForfeits', null) === null) store.set('seenForfeits', myInflictionIds());
  if (store.get('seenAdjustments', null) === null) store.set('seenAdjustments', myAdjustmentIds());
  renderAll();
  await show('main');
  setTab(state.tab);
  clearInterval(pollTimer);
  pollTimer = setInterval(refresh, 15000);
  refresh();
}

function renderAll() {
  renderMe();
  renderGames();
  renderPlayers();
  renderTrophies();
  renderRewards();
  renderForfeits();
  renderHappy();
  renderXp();
  $('#player-count').textContent = `· ${state.profiles.length} joueur${state.profiles.length > 1 ? 's' : ''}`;
}

function renderMe() {
  if (!state.me) return;
  $('#me img').src = avatarUrl(state.me);
  $('#me .me-name').textContent = state.me.name;
  const pts = state.me.points || 0;
  const el = $('#me .me-points b');
  if (state.shownPoints === null) el.textContent = pts;
  else if (state.shownPoints !== pts) countUp(el, state.shownPoints, pts, 1200);
  state.shownPoints = pts;
  // Tickets d'or disponibles (débloqués et pas encore utilisés)
  const tickets = myTickets().filter(ticketReady).length;
  const tk = $('#me .me-tickets');
  tk.hidden = !tickets;
  tk.innerHTML = tickets ? `${ticketSvg('mini')}<b>${tickets}</b>` : '';
}

// ---------- Launcher Windows (installation automatique) ----------
let launcherReady = false;
async function initLauncher() {
  if (!LAUNCHER || launcherReady) return;
  launcherReady = true;
  $('.howto').hidden = true;
  $('#tab-btn-settings').hidden = false;
  try {
    state.install = await LAUNCHER.installState();
    const st = await LAUNCHER.settings();
    $('#install-dir').textContent = st.installDir;
    $('#server-url').textContent = st.serverUrl || location.origin;
  } catch {}
  // Jeu en cours détecté par le launcher (pour l'XP)
  LAUNCHER.on('playing', (p) => { state.playing = p; renderXpStatus(); });
  LAUNCHER.on('install-state', (next) => {
    celebrateInstalls(state.install, next);
    state.install = next;
    if (state.games) renderGames();
  });
  $('#change-dir').addEventListener('click', async () => {
    $('#install-dir').textContent = await LAUNCHER.chooseInstallDir();
    toast('Les prochains téléchargements iront dans ce dossier.');
  });
  $('#change-server').addEventListener('click', () => LAUNCHER.changeServer());
}

// Petit feu d'artifice quand un jeu vient de finir de s'installer
function celebrateInstalls(prev, next) {
  for (const [id, s] of Object.entries(next)) {
    const before = prev[id] && prev[id].status;
    if (s.status !== 'installed' || !['downloading', 'extracting'].includes(before)) continue;
    const g = (state.games || []).find((x) => x.id === id);
    const card = $(`.game[data-id="${CSS.escape(id)}"]`);
    if (card) {
      const r = card.getBoundingClientRect();
      fx.burst(r.left + r.width / 2, r.top + r.height / 3, { count: 70, power: 9, colors: ['#b6ff3b', '#b98cff', '#ffffff'] });
    }
    if (g) toast(`<b>${esc(g.name)}</b> est installé — prêt à jouer !`);
  }
}

// ---------- Onglets ----------
function positionInk() {
  const active = $('.tabs button.active');
  if (!active) return;
  const ink = $('.tab-ink');
  ink.style.left = active.offsetLeft + 'px';
  ink.style.width = active.offsetWidth + 'px';
}
addEventListener('resize', positionInk);

function setTab(name) {
  state.tab = name;
  for (const b of $$('.tabs button')) b.classList.toggle('active', b.dataset.tab === name);
  for (const t of $$('.tab')) t.hidden = t.id !== `tab-${name}`;
  positionInk();
  const tab = $(`#tab-${name}`);
  replay(tab, 'entering');
  clearTimeout(tab._timer);
  tab._timer = setTimeout(() => tab.classList.remove('entering'), 2000);
}

for (const btn of $$('.tabs button')) {
  btn.addEventListener('click', () => { if (btn.dataset.tab !== state.tab) setTab(btn.dataset.tab); });
}

// Récupère toutes les données du serveur d'un coup
async function loadAll() {
  // Tout en une seule requête (moins d'appels au serveur en ligne)
  const s = await api('GET', `/api/state${state.me ? `?profileId=${encodeURIComponent(state.me.id)}` : ''}`);
  Object.assign(state, {
    games: s.games, profiles: s.profiles, trophies: s.trophies, awards: s.awards,
    rewards: s.rewards, purchases: s.purchases, startPoints: s.startPoints || 0,
    forfeits: s.forfeits, inflictions: s.inflictions, happyHour: s.happyHour || null, adjustments: s.adjustments,
    boss: s.boss || null, // le 1er du classement : gages moins chers contre lui (bonus.js côté serveur)
    bonus: s.bonus || null, // équipes, dons, Killer, heure de nuit, Wrapped, jackpot (bonus.js / casino.js)
    happening: s.happening || null, clockOffset: s.now ? s.now - Date.now() : 0, // happenings (happening.js) à l'heure du serveur
    reveal: s.reveal || null, // avant-première : { hidden, id, at } (reveal.js)
    web: s.web || null, webAtOpen: state.webAtOpen || s.web || null, // version du site : maintenant / à l'ouverture de la page (update.js)
  });
  // Site encore caché par l'orga : on ne montre que les jeux, jusqu'à la fin de la cinématique (reveal.js enlève « teaser »)
  if (state.reveal?.hidden) {
    const wasOpen = state.screen === 'main' && !isTeaser();
    store.set('teaser', true);
    // L'orga vient de cacher le site : page neuve, sinon l'onglet, l'animation ou la partie en cours resteraient affichés
    if (wasOpen && isTeaser()) { location.reload(); return new Promise(() => {}); }
  }
  document.documentElement.classList.toggle('lan-teaser', isTeaser());
}
const isTeaser = () => store.get('teaser', false);

// Fonctions appelées après chaque actualisation (ajoutées par bonus.js et casino.js)
const afterRefresh = [];

async function refresh() {
  try {
    await loadAll();
    $('#offline').hidden = true;
    const me = state.profiles.find((p) => p.id === state.me?.id);
    if (me) state.me = me;
    else if (state.me) { // compte supprimé par l'orga (admin, fiche joueur)
      store.set('profileId', null);
      state.me = null;
      state.shownPoints = null;
      toast("Ton profil a été supprimé par l'orga : crée-en un nouveau");
      openProfileEditor(false);
      return;
    }
    renderAll();
    for (const fn of afterRefresh) fn(); // bonus.js, casino.js
    checkNewTrophies();
    checkTicketChanges();
    checkTicketLocks();
    checkNewForfeits();
    checkNewAdjustments();
    checkHappyHour();
    checkLevelUp();
  } catch {
    $('#offline').hidden = false;
  }
}

// Ne redessine une liste que si ses données ont changé (garde les animations fluides)
function changed(name, data) {
  const key = JSON.stringify(data);
  if (state.keys[name] === key) return false;
  state.keys[name] = key;
  return true;
}

// ---------- Jeux ----------
const TYPE_LABEL = { steam: 'Steam', lan: 'LAN', externe: 'Externe' };
const typeBadge = (g) => `<span class="badge">${g.browser ? 'Navigateur' : TYPE_LABEL[g.type] || esc(g.type)}</span>`;
// Jeu dans le navigateur (champ `browser`, ex. Gartic Phone) : rien à télécharger, le bouton ouvre le site du jeu
const browserPlay = (g) => `<a class="btn play" href="${esc(g.url)}" target="_blank" rel="noopener" data-fx>▶ Jouer ↗</a>`;

function renderGames() {
  const box = $('#games');
  if (!state.games) {
    box.innerHTML = Array.from({ length: 6 }, () => '<div class="skel"></div>').join('');
    return;
  }
  // Rappel : les jeux Steam ne se téléchargent que si Steam est lancé
  $('#steam-reminder').hidden = !state.games.some((g) => g.type === 'steam');
  if (LAUNCHER) return renderLauncherGames();
  const downloaded = store.get('downloaded', {});
  if (!changed('games', [state.games, downloaded])) return;

  box.innerHTML = state.games.length ? state.games.map((g, i) => {
    const badges = [typeBadge(g)];
    let actions = '';
    let hint = '';
    if (g.type === 'lan') {
      const dl = downloaded[g.id];
      if (dl && dl === g.version) badges.push('<span class="badge done">✔ Téléchargé</span>');
      else if (dl) badges.push('<span class="badge new">Nouvelle version</span>');
      actions = g.available
        ? (g.download ? `<a class="btn primary" href="${esc(g.download)}" target="_blank" rel="noopener" data-dl="${esc(g.id)}">⬇ Télécharger ↗</a>`
          : `<a class="btn primary" href="/files/${encodeURIComponent(g.archive)}" download data-dl="${esc(g.id)}">⬇ Télécharger${g.size ? ` · ${fmtSize(g.size)}` : ''}</a>`)
        : `<span class="btn ghost" aria-disabled="true">Bientôt dispo</span>`;
      if (g.exe) hint = `Après extraction, lance <code>${esc(g.exe)}</code>`;
    } else if (g.type === 'externe') {
      // Pas encore de lien : le bouton est là, mais prévient que ça arrive
      actions = g.browser && g.url ? browserPlay(g) : g.url ? `<a class="btn primary" href="${esc(g.url)}" target="_blank" rel="noopener" data-fx>⬇ Télécharger ↗</a>` : '<button class="btn primary" data-soon title="Lien de téléchargement bientôt disponible">⬇ Télécharger</button>';
    } else {
      actions = `<a class="btn primary" href="steam://install/${encodeURIComponent(g.steamAppId)}" data-fx>Installer</a>
        <a class="btn play" href="steam://rungameid/${encodeURIComponent(g.steamAppId)}" data-fx>▶ Jouer</a>`;
      hint = `<a href="https://store.steampowered.com/app/${encodeURIComponent(g.steamAppId)}" target="_blank" rel="noopener">Page Steam ↗</a>`;
    }
    const meta = [g.type === 'lan' && g.version ? `v${esc(g.version)}` : '', ''].filter(Boolean).join(' · ');
    return `<article class="game item" style="--i:${i}" data-id="${esc(g.id)}">
      <div class="game-in">
        <div class="cover">${esc(g.name.slice(0, 2).toUpperCase())}
          ${g.cover ? `<img src="${esc(g.cover)}" alt="" onerror="this.remove()">` : ''}
          <div class="badges">${badges.join('')}</div>
        </div>
        <div class="body">
          <div class="title">${esc(g.name)}</div>
          ${meta ? `<div class="meta">${meta}</div>` : ''}
          <div class="desc">${esc(g.description || '')}</div>
          <div class="actions">${actions}</div>
          ${hint ? `<div class="hint">${hint}</div>` : ''}
        </div>
      </div>
    </article>`;
  }).join('') : '<div class="empty item">Aucun jeu pour le moment — l\'orga prépare la liste.</div>';
}

function fmtSize(n) {
  const u = ['o', 'Ko', 'Mo', 'Go', 'To'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 3 ? 1 : 0)} ${u[i]}`;
}

// Inclinaison 3D des cartes qui suit la souris
$('#games').addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || REDUCED) return;
  const card = e.target.closest('.game');
  if (!card) return;
  const r = card.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width;
  const py = (e.clientY - r.top) / r.height;
  card.style.setProperty('--ry', `${(px - 0.5) * 12}deg`);
  card.style.setProperty('--rx', `${(0.5 - py) * 9}deg`);
  card.style.setProperty('--mx', `${px * 100}%`);
  card.style.setProperty('--my', `${py * 100}%`);
});
$('#games').addEventListener('pointerout', (e) => {
  const card = e.target.closest('.game');
  if (card && !card.contains(e.relatedTarget)) {
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  }
});

// Jeu sans lien de téléchargement pour l'instant
$('#games').addEventListener('click', (e) => {
  const soon = e.target.closest('[data-soon]');
  if (!soon) return;
  const g = state.games.find((x) => x.id === soon.closest('.game')?.dataset.id) || {};
  toast(`⏳ Le lien de téléchargement${g.name ? ` de <b>${esc(g.name)}</b>` : ''} arrive bientôt, l'orga s'en occupe !`);
});

$('#games').addEventListener('click', (e) => {
  const link = e.target.closest('[data-dl], [data-fx]');
  if (!link) return;
  fx.burst(e.clientX, e.clientY, { count: 34, power: 6, colors: ['#b98cff', '#b6ff3b', '#ffffff'] });
  if (!link.dataset.dl) return;
  const g = state.games.find((x) => x.id === link.dataset.dl);
  const downloaded = store.get('downloaded', {});
  downloaded[g.id] = g.version;
  store.set('downloaded', downloaded);
  link.classList.add('fired');
  link.textContent = '✔ C\'est parti !';
  toast(`Téléchargement de <b>${esc(g.name)}</b> lancé. Extrais le .zip une fois fini.`);
  setTimeout(renderGames, 2200);
});

// ---------- Jeux en mode launcher : installation automatique ----------
const INSTALL_LABEL = {
  installed: 'Prêt', queued: 'En attente', downloading: 'Téléchargement', extracting: 'Extraction',
  steam: 'Via Steam', missing: 'À installer', available: 'À télécharger', unavailable: 'Bientôt', error: 'Erreur',
  external: 'À part', patching: 'Correctif',
};

function renderLauncherGames() {
  const box = $('#games');
  const statusOf = (g) => state.install[g.id] || { status: 'queued', message: 'Vérification…' };

  const required = state.games.filter((g) => g.type === 'lan' && g.available);
  const ready = required.filter((g) => statusOf(g).status === 'installed').length;
  const sum = $('#install-summary');
  sum.hidden = false;
  sum.innerHTML = ready >= required.length
    ? '<b class="ok">✔ Tous les jeux sont prêts</b> — GLHF'
    : `Installation : <b>${ready}</b> / ${required.length} jeux prêts<div class="sum-bar"><i style="width:${required.length ? (ready / required.length) * 100 : 100}%"></i></div>`;

  // On ne redessine les cartes que si un statut change ; la progression est mise à jour sur place
  if (changed('games', [state.games, state.games.map((g) => statusOf(g).status)])) {
    box.innerHTML = state.games.length ? state.games.map((g, i) => {
      const s = statusOf(g);
      let actions = '';
      if (s.status === 'installed') {
        actions = '<button class="btn play" data-act="launch">▶ Jouer</button>'
          + (g.type === 'lan' ? '<button class="btn ghost icon" data-act="folder" title="Ouvrir le dossier du jeu">📁</button>' : '');
      } else if (s.status === 'error') actions = '<button class="btn primary" data-act="install">↻ Réessayer</button>';
      else if (s.status === 'available') actions = '<button class="btn primary" data-act="install">⬇ Télécharger</button>';
      else if (s.status === 'missing') actions = '<button class="btn primary" data-act="install">⬇ Installer</button>';
      else if (s.status === 'external') actions = g.browser && g.url ? browserPlay(g) : g.url ? `<a class="btn primary" href="${esc(g.url)}" target="_blank" rel="noopener">⬇ Télécharger ↗</a>` : '<button class="btn primary" data-soon title="Lien de téléchargement bientôt disponible">⬇ Télécharger</button>';
      else if (s.status === 'steam') actions = '<button class="btn ghost" data-act="install">Relancer Steam</button>';
      else if (s.status === 'unavailable') actions = '<span class="btn ghost" aria-disabled="true">Bientôt dispo</span>';
      const busy = s.status === 'downloading' || s.status === 'extracting' || s.status === 'patching';
      return `<article class="game item" style="--i:${i}" data-id="${esc(g.id)}">
        <div class="game-in">
          <div class="cover">${esc(g.name.slice(0, 2).toUpperCase())}
            ${g.cover ? `<img src="${esc(g.cover)}" alt="" onerror="this.remove()">` : ''}
            <div class="badges">${typeBadge(g)}${g.browser && s.status === 'external' ? '<span class="badge st-installed">Prêt</span>' : `<span class="badge st-${s.status}">${INSTALL_LABEL[s.status] || s.status}</span>`}</div>
          </div>
          <div class="body">
            <div class="title">${esc(g.name)}</div>
            <div class="desc">${esc(g.description || '')}</div>
            <div class="progress"${busy ? '' : ' hidden'}><i></i></div>
            <div class="status"></div>
            <div class="actions">${actions}</div>
          </div>
        </div>
      </article>`;
    }).join('') : '<div class="empty item">Aucun jeu pour le moment — l\'orga prépare la liste.</div>';
  }
  patchProgress();
}

function patchProgress() {
  for (const g of state.games || []) {
    const s = state.install[g.id];
    const card = $(`.game[data-id="${CSS.escape(g.id)}"]`);
    if (!s || !card) continue;
    card.querySelector('.progress i').style.width = `${Math.round((s.progress || 0) * 100)}%`;
    const st = card.querySelector('.status');
    st.textContent = s.status === 'available' && s.message === 'Optionnel' ? '' : (s.message || ''); // ancien texte du launcher
    st.classList.toggle('err', s.status === 'error');
  }
}

$('#games').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn || !LAUNCHER) return;
  const id = btn.closest('.game').dataset.id;
  const g = state.games.find((x) => x.id === id);
  fx.burst(e.clientX, e.clientY, { count: 34, power: 6, colors: ['#b98cff', '#b6ff3b', '#ffffff'] });
  try {
    if (btn.dataset.act === 'launch') {
      await LAUNCHER.launch(id);
      toast(`Lancement de <b>${esc(g.name)}</b>… bon game !`);
    }
    if (btn.dataset.act === 'install') await LAUNCHER.install(id);
    if (btn.dataset.act === 'folder') await LAUNCHER.openFolder(id);
  } catch (err) {
    toast(esc(err.message), 'error');
  }
});

// ---------- Récompenses (tickets d'or, ruby et diamant) ----------
let ticketUid = 0;
// Ticket en SVG (dégradé, encoches, pointillés, reflet animé). t = ticket ou achat : doré avec une étoile, ruby avec
// une pierre taillée et le prénom de la personne visée (person), ou diamant
function ticketSvg(size = '', t = {}) {
  const u = `tk${++ticketUid}`;
  const kind = t.diamond ? 'diamond' : t.ruby ? 'ruby' : '';
  const [c1, c2, c3, c4, line, ink] = {
    ruby: ['#ffb8c6', '#ff3f63', '#d3083a', '#7d0020', '#4d0014', '#ffe9ee'],
    diamond: ['#ffffff', '#c9f5ff', '#7fd8ff', '#9db4ff', '#1d4f8f', '#123a6d'],
  }[kind] || ['#fff3b0', '#ffd34d', '#f5a800', '#b87400', '#8a5a00', '#6b4400'];
  // Facettes de la pierre : fond, table, gauche, droite, centre, ombre
  const gem = { ruby: ['#ff6d8a', '#ffd7df', '#ff9db0', '#c20535', '#f02250', '#94002a'], diamond: ['#8fe3ff', '#ffffff', '#d8f8ff', '#6fb9f5', '#a9ecff', '#4a86d8'] }[kind];
  const [big, small] = t.diamond ? ['DIAMANT', "L'UNIQUE"] : [String(t.person || '').toUpperCase(), 'TICKET RUBY'];
  return `<svg class="ticket-svg ${size} ${kind}" viewBox="0 0 120 64" aria-hidden="true">
    <defs>
      <linearGradient id="${u}g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${c1}"/><stop offset=".35" stop-color="${c2}"/>
        <stop offset=".7" stop-color="${c3}"/><stop offset="1" stop-color="${c4}"/>
      </linearGradient>
      <clipPath id="${u}c"><path d="M8 2H112a6 6 0 0 1 6 6V25a7 7 0 0 0 0 14V56a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V39a7 7 0 0 0 0-14V8a6 6 0 0 1 6-6Z"/></clipPath>
    </defs>
    <g clip-path="url(#${u}c)">
      <rect width="120" height="64" fill="url(#${u}g)"/>
      <rect class="ticket-shine" x="-60" y="-10" width="26" height="90" fill="#fff" opacity=".55" transform="skewX(-20)"/>
    </g>
    <path d="M8 2H112a6 6 0 0 1 6 6V25a7 7 0 0 0 0 14V56a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V39a7 7 0 0 0 0-14V8a6 6 0 0 1 6-6Z" fill="none" stroke="${line}" stroke-width="1.5"/>
    <rect x="9" y="8" width="102" height="48" rx="3" fill="none" stroke="${line}" stroke-opacity=".45" stroke-width="1" stroke-dasharray="2 2"/>
    <line x1="36" y1="9" x2="36" y2="55" stroke="${line}" stroke-width="1.5" stroke-dasharray="3 3"/>
    <text x="21" y="32" fill="${ink}" font-size="7" font-weight="700" letter-spacing="1" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 21 32)" font-family="Chakra Petch, Bahnschrift, sans-serif">STDID</text>
    ${kind ? `<g transform="translate(74 21)" stroke="${line}" stroke-width=".7" stroke-linejoin="round">
      <path fill="${gem[0]}" d="M-7-8H7L12-2L0 11L-12-2Z"/><path fill="${gem[1]}" d="M-7-8H7L4-2H-4Z"/>
      <path fill="${gem[2]}" d="M-7-8L-4-2H-12Z"/><path fill="${gem[3]}" d="M7-8L12-2H4Z"/>
      <path fill="${gem[4]}" d="M-4-2H4L0 11Z"/><path fill="${gem[5]}" d="M12-2L0 11L4-2Z"/>
    </g>
    <text x="74" y="46" fill="${t.diamond ? ink : '#fff'}" font-size="12" font-weight="700" letter-spacing=".6" text-anchor="middle" ${big.length > 8 ? 'textLength="66" lengthAdjust="spacingAndGlyphs"' : ''} font-family="Chakra Petch, Bahnschrift, sans-serif">${esc(big)}</text>
    <text x="74" y="53.5" fill="${ink}" font-size="5" font-weight="700" letter-spacing="1.6" text-anchor="middle" font-family="Chakra Petch, Bahnschrift, sans-serif">${small}</text>
  </svg>` : `<path transform="translate(77 27)" fill="#8a5a00" d="M0-11L3.2-4.4L10.5-3.4L5.2 1.7L6.5 9L0 5.5L-6.5 9L-5.2 1.7L-10.5-3.4L-3.2-4.4Z"/>
    <text x="77" y="49" fill="#6b4400" font-size="7.5" font-weight="700" letter-spacing="2" text-anchor="middle" font-family="Chakra Petch, Bahnschrift, sans-serif">TICKET D'OR</text>
  </svg>`}`;
}

const RUBY_COLORS = ['#ff3f63', '#ffb8c6', '#d3083a', '#ffffff'];
const DIAMOND_COLORS = ['#7fe3ff', '#ffffff', '#c9b8ff', '#a9ecff'];

// Tickets achetés par le joueur
function myTickets() {
  return state.me ? state.purchases.filter((u) => u.profileId === state.me.id) : [];
}
const ticketReady = (u) => !u.used && !u.refunded;
// Ticket pas encore en vente (unlockAt, à l'heure du serveur) : { when: « samedi à 20 h », left: « dans 2 j 5 h » }, sinon null
function ticketLock(r) {
  const at = Date.parse(r.unlockAt || ''), ms = at - Date.now() - (state.clockOffset || 0);
  if (!(ms > 0)) return null;
  const d = new Date(at), min = Math.ceil(ms / 60000), h = Math.floor(min / 60), days = Math.floor(h / 24);
  const when = `${d.toLocaleDateString('fr-FR', { weekday: 'long' })} à ${d.getHours()} h${d.getMinutes() ? ` ${String(d.getMinutes()).padStart(2, '0')}` : ''}`;
  return { when, left: `dans ${days ? `${days} j ${h % 24} h` : h ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${min} min`}` };
}
// Prévient quand un ticket verrouillé passe en vente
const lockedTickets = new Set();
function checkTicketLocks() {
  for (const r of state.rewards) {
    if (ticketLock(r)) lockedTickets.add(r.id);
    else if (lockedTickets.delete(r.id) && state.me) {
      toast(`${r.diamond ? '💎' : '🎫'} <b>${esc(r.name)}</b> est débloqué : ${r.cost} pts !`);
      fx.burst(innerWidth / 2, innerHeight / 3, { count: 160, power: 13, confetti: true, ...(r.diamond ? { colors: DIAMOND_COLORS } : {}) });
    }
  }
}

function renderRewards() {
  const me = state.me;
  if (!me) return;
  const points = me.points || 0;
  if (!changed('rewards', [state.rewards, state.rewards.map(ticketLock), state.purchases, me.id, points, state.profiles.map((p) => [p.id, p.avatar])])) return;

  const card = (r, i) => {
    const bought = state.purchases.filter((u) => u.rewardId === r.id && !u.refunded);
    const ready = bought.filter((u) => u.profileId === me.id && ticketReady(u)).length;
    // Ticket diamant : les points reçus en dons ne comptent pas (vérifié aussi par le serveur)
    const usable = r.diamond ? points - Math.max(0, me.gifts || 0) : points;
    const missing = r.cost - usable;
    const soldOut = r.max && bought.length >= r.max; // exemplaire unique déjà vendu
    const tried = r.perPlayer && bought.filter((u) => u.profileId === me.id).length >= r.perPlayer; // défi : un essai par joueur
    const lock = ticketLock(r); // pas encore en vente
    const cls = `${r.diamond ? 'diamond ' : r.ruby ? 'ruby ' : ''}${lock ? 'sealed ' : ''}${ready ? 'owned' : soldOut ? 'used' : missing > 0 ? 'locked' : 'buyable'}`;
    // Qui l'a acheté (grisé si tous ses tickets sont utilisés)
    const holders = [...new Set(bought.map((u) => u.profileId))].map((id) => state.profiles.find((p) => p.id === id)).filter(Boolean);
    const holdersHtml = holders.map((p) => {
      const left = bought.some((u) => u.profileId === p.id && ticketReady(u));
      return `<img class="avatar xs ${left ? '' : 'dim'}" title="${esc(p.name)}${left ? '' : ' (utilisé)'}" src="${esc(avatarUrl(p))}" alt="">`;
    }).join('');
    return `<div class="reward item ${cls}" style="--i:${i}" data-id="${esc(r.id)}">
      <div class="reward-ticket">${ticketSvg('', r)}${soldOut && !ready ? '<span class="stamp">Vendu</span>' : lock ? '<span class="padlock">🔒</span>' : ''}</div>
      <div class="reward-body">
        ${r.diamond ? '<div class="ruby-who">Ticket diamant <b>Le seul de la LAN</b></div>' : ''}
        ${r.ruby ? `<div class="ruby-who">Ticket ${esc(r.person)}${r.max === 1 ? ' <b>Exemplaire unique</b>' : ''}</div>` : ''}
        <div class="reward-head"><span class="name">${esc(r.name)}</span><span class="cost-chip">${r.cost} PTS</span>
          ${ready ? `<span class="reward-state ok">🎟️ ${ready > 1 ? `×${ready} ` : ''}à utiliser</span>` : ''}</div>
        <div class="desc">${esc(r.description)}</div>
        ${r.effect ? `<div class="f-note">⚡ Agit tout seul${r.effect === 'double-xp' ? " dès l'achat" : ' au prochain gage reçu'}, pas besoin de l'orga</div>` : ''}
        ${r.win > 1 ? `<div class="f-note">🏆 Gagné : <b>+${r.cost * r.win} pts</b> (le double) · un seul essai</div>` : ''}
        ${r.diamond ? `<div class="diamond-bar"><i style="width:${Math.min(100, Math.max(0, (usable / r.cost) * 100))}%"></i></div>
        <div class="f-note"><b>${Math.max(0, usable)}</b> / ${r.cost} pts · les dons reçus ne comptent pas</div>` : ''}
        ${soldOut
          ? `<span class="btn ghost" aria-disabled="true">${ready ? 'Il est à toi' : 'Déjà vendu'}</span>`
          : tried
          ? `<span class="btn ghost" aria-disabled="true">${ready ? 'À toi de jouer' : 'Défi déjà tenté'}</span>`
          : lock
          ? `<div class="lock-row"><span class="btn ghost" aria-disabled="true">🔒 Se débloque ${esc(lock.when)}</span><span class="lock-left">${esc(lock.left)}</span></div>`
          : missing > 0
          ? `<span class="btn ghost" aria-disabled="true">Il te manque ${missing} pts</span>`
          : `<button class="btn primary" data-buy-ticket>🎟️ Acheter · ${r.cost} pts</button>`}
        ${holdersHtml ? `<div class="holders">${holdersHtml}</div>` : ''}
      </div>
    </div>`;
  };
  const gold = state.rewards.filter((r) => !r.ruby && !r.diamond), ruby = state.rewards.filter((r) => r.ruby), diamond = state.rewards.filter((r) => r.diamond);
  $('#diamond').hidden = !diamond.length;
  $('#diamond').innerHTML = diamond.map(card).join('');
  $('#rewards').innerHTML = gold.map(card).join('') || '<div class="empty item">Aucun ticket d\'or en vente pour l\'instant.</div>';
  $('#ruby-zone').hidden = !ruby.length;
  $('#ruby').innerHTML = ruby.map((r, i) => card(r, gold.length + i)).join('');

  const mine = myTickets().reverse();
  $('#my-tickets-title').hidden = !mine.length;
  $('#my-tickets').innerHTML = mine.map((u, i) => {
    const EFFECT = { shield: '🛡️ En réserve', reverse: '🔄 En réserve', 'double-xp': '⚡ Activé' };
    const [cls, label] = u.refunded ? ['ok', '↩ Remboursé']
      : u.won ? ['ok', `🏆 Gagné +${u.cost * u.win} pts`]
      : u.win && u.used ? ['done', '✖ Perdu']
      : u.effect === 'double-xp' ? ['done', EFFECT['double-xp']]
        : u.effect && u.used ? ['done', '✔ Déclenché']
          : u.effect ? ['wait', EFFECT[u.effect]]
            : u.used ? ['done', '✔ Utilisé'] : ['wait', "🎟️ À présenter à l'orga"];
    return `<div class="infliction ticket-row item ${cls}" style="--i:${i}">
      <span class="t-mini">${ticketSvg('mini', u)}</span>
      <div class="grow"><span class="f-name">${esc(u.name)}</span>${u.ruby ? ` · Ticket ${esc(u.person)}` : ''} · ${u.cost} pts<div class="when">acheté ${timeAgo(u.at)}</div></div>
      <span class="state">${label}</span>
    </div>`;
  }).join('');
}

// Achat en deux clics (le premier demande confirmation), pour éviter les achats par erreur
$('#tab-rewards').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-buy-ticket]');
  if (!btn) return;
  const r = state.rewards.find((x) => x.id === btn.closest('.reward').dataset.id);
  if (!btn.classList.contains('confirm')) {
    btn.classList.add('confirm');
    btn.textContent = `Sûr ? −${r.cost} pts`;
    clearTimeout(btn._timer);
    btn._timer = setTimeout(() => { btn.classList.remove('confirm'); btn.textContent = `🎟️ Acheter · ${r.cost} pts`; }, 3000);
    return;
  }
  clearTimeout(btn._timer);
  btn.disabled = true;
  try {
    await api('POST', `/api/rewards/${r.id}/buy`, { profileId: state.me.id });
    unlockQueue.push({ ticket: true, ruby: r.ruby ? r.person : '', person: r.person, diamond: r.diamond, prize: r.win > 1 ? r.cost * r.win : 0, name: r.name, description: r.description });
    if (!unlocking) nextUnlock();
    await refresh();
  } catch (err) {
    toast(esc(err.message), 'error');
    btn.disabled = false;
  }
});

// Notification quand l'orga rembourse ou marque un ticket utilisé
const ticketState = (u) => (u.refunded ? 'refunded' : u.won ? 'won' : u.used ? 'used' : 'ready');
function myTicketStates() {
  return Object.fromEntries(myTickets().map((u) => [u.id, ticketState(u)]));
}

function checkTicketChanges() {
  if (!state.me) return;
  const before = store.get('ticketStates', {});
  store.set('ticketStates', myTicketStates());
  for (const u of myTickets()) {
    if (!(u.id in before) || before[u.id] === ticketState(u)) continue;
    if (u.refunded) {
      toast(`↩ Ticket <b>${esc(u.name)}</b> remboursé : <b>+${u.cost} pts</b> 🎉`);
      fx.burst(innerWidth / 2, innerHeight / 3, { count: 120, power: 12, confetti: true });
    } else if (u.won) {
      toast(`🏆 Défi gagné ! Ticket ${esc(u.person)} : <b>+${u.cost * u.win} pts</b> 🎉`);
      fx.burst(innerWidth / 2, innerHeight / 3, { count: 160, power: 13, confetti: true, colors: RUBY_COLORS });
    } else if (u.used) {
      toast(u.win ? `✖ Défi perdu… ${esc(u.person)} te remercie pour les <b>${u.cost} pts</b>.` : `✔ Ticket <b>${esc(u.name)}</b> utilisé.`);
    }
  }
}

// ---------- Classement ----------
// Trié sur le total gagné (total) : dépenser vide le porte-monnaie (points) sans faire perdre de place
function renderPlayers() {
  const sorted = [...state.profiles].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const playingLabel = (p) => {
    if (!p.playing) return '';
    const g = state.games.find((x) => x.id === p.playing.game);
    const min = Math.max(1, Math.round((Date.now() - p.playing.since) / 60000));
    return `${g ? g.name : p.playing.game} · ${min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`}`;
  };
  const data = sorted.map((p) => [p.id, p.name, p.avatar, p.total, p.trophyIds, p.id === state.me?.id, p.level, p.id === state.boss?.id, playingLabel(p)]);
  if (!changed('players', [data, state.trophies.map((t) => t.icon)])) return;

  const box = $('#players');
  const before = new Map([...box.children].map((el) => [el.dataset.id, { top: el.getBoundingClientRect().top, pts: Number(el.dataset.pts) }]));

  box.innerHTML = sorted.length ? sorted.map((p, i) => {
    const icons = p.trophyIds.map((id) => state.trophies.find((t) => t.id === id)?.icon || '').join('');
    const podium = p.total > (state.startPoints || 0) && i < 3 ? `p${i + 1}` : '';
    const mine = p.id === state.me?.id;
    return `<div class="player item ${podium} ${mine ? 'mine' : ''}" style="--i:${i}" data-id="${esc(p.id)}" data-pts="${p.total}">
      <div class="rank">${i + 1}</div>
      <img class="avatar md" src="${esc(avatarUrl(p))}" alt="">
      <div class="grow"><div class="name">${esc(p.name)}${p.level ? `<span class="lvl">NIV ${p.level}</span>` : ''}${mine ? '<span class="you">TOI</span>' : ''}${p.id === state.boss?.id ? `<span class="boss" title="Le Boss : les gages contre lui coûtent ${Math.round(state.boss.discount * 100)} % moins cher">👑 BOSS</span>` : ''}</div><div class="icons">${esc(icons)}</div>${p.playing ? `<div class="now-playing"><i></i>🎮 ${esc(playingLabel(p))}</div>` : ''}</div>
      <div class="pts"><b>${p.total}</b><small>PTS</small></div>
      ${mine || !state.me ? '' : `<button type="button" class="gift-btn" data-gift="${esc(p.id)}" title="Donner des points à ${esc(p.name)}" aria-label="Donner des points à ${esc(p.name)}">🎁</button>`}
    </div>`;
  }).join('') : '<div class="empty item">Personne n\'a encore créé de profil.</div>';

  // Animation FLIP : les joueurs glissent vers leur nouvelle place
  if (REDUCED || $('#tab-players').hidden) return;
  for (const el of box.children) {
    const old = before.get(el.dataset.id);
    if (!old) continue;
    const dy = old.top - el.getBoundingClientRect().top;
    if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const pts = Number(el.dataset.pts);
    if (old.pts !== pts) countUp(el.querySelector('.pts b'), old.pts, pts, 1100);
  }
}

// ---------- Trophées ----------
// Grades : bronze / silver / gold / platinum (champ tier, sinon déduit des points comme tierOf() de server.js).
// core = compte pour le platine ; course = un seul gagnant ; le reste (jeux, orga, secrets) est en bonus.
const TIERS = {
  platinum: { label: 'PLATINE', emoji: '💎', colors: ['#e9f6ff', '#9fd8ff', '#c9b8ff', '#ffffff'] },
  gold: { label: 'OR', emoji: '🥇', colors: ['#ffc83d', '#ffe9a6', '#ff9f1c', '#ffffff'] },
  silver: { label: 'ARGENT', emoji: '🥈', colors: ['#e6ebf5', '#aab4c8', '#ffffff', '#cfd8ea'] },
  bronze: { label: 'BRONZE', emoji: '🥉', colors: ['#e0904f', '#ffc79a', '#a65a24', '#ffffff'] },
};
const tierOf = (t) => (TIERS[t.tier] ? t.tier : (t.points || 0) <= 10 ? 'bronze' : (t.points || 0) <= 20 ? 'silver' : 'gold');
const TIER_ORDER = ['platinum', 'gold', 'silver', 'bronze'];

function trophyGroups() {
  const byTier = (a, b) => TIER_ORDER.indexOf(tierOf(a)) - TIER_ORDER.indexOf(tierOf(b));
  const core = state.trophies.filter((t) => t.core);
  const bonus = state.trophies.filter((t) => !t.core && tierOf(t) !== 'platinum');
  return [
    { title: 'Platine', sub: 'tous les bronze, argent et or ci-dessous', list: state.trophies.filter((t) => tierOf(t) === 'platinum') },
    ...['gold', 'silver', 'bronze'].map((tier) => ({ title: TIERS[tier].label, list: core.filter((t) => tierOf(t) === tier) })),
    { title: 'Bonus', sub: 'hors platine : la course, les jeux, les défis de l\'orga et les secrets',
      list: [...bonus.filter((t) => !t.secret).sort(byTier), ...bonus.filter((t) => t.secret).sort(byTier)] },
  ].filter((g) => g.list.length);
}

function renderTrophySummary() {
  const el = $('#trophy-sum');
  if (!el) return;
  const mine = state.me ? state.awards.filter((a) => a.profileId === state.me.id).map((a) => state.trophies.find((t) => t.id === a.trophyId)).filter(Boolean) : [];
  const core = state.trophies.filter((t) => t.core);
  if (!state.me || !state.trophies.length) { el.hidden = true; return; }
  const count = (tier) => mine.filter((t) => tierOf(t) === tier).length;
  const done = core.filter((t) => mine.includes(t)).length;
  const plat = mine.some((t) => tierOf(t) === 'platinum');
  el.hidden = false;
  el.classList.toggle('done', plat);
  el.innerHTML = `<div class="ts-medals">${TIER_ORDER.map((tier) => `<span class="ts-medal t-${tier} ${count(tier) ? '' : 'none'}"><i>${TIERS[tier].emoji}</i><b>${count(tier)}</b><small>${TIERS[tier].label}</small></span>`).join('')}</div>
    ${core.length ? `<div class="ts-plat"><div class="ts-plat-head"><span>${plat ? '💎 PLATINE OBTENU' : 'EN ROUTE VERS LE PLATINE'}</span><b>${done} / ${core.length}</b></div>
      <div class="ts-bar"><i style="--p:${Math.round((done / core.length) * 100)}%"></i></div></div>` : ''}`;
}

function renderTrophies() {
  const holdersOf = (t) => state.awards.filter((a) => a.trophyId === t.id)
    .map((a) => state.profiles.find((p) => p.id === a.profileId)).filter(Boolean);
  if (!changed('trophies', [state.trophies, state.awards, state.profiles.map((p) => [p.id, p.avatar]), state.me?.id])) return;
  renderTrophySummary();

  let i = 0;
  const card = (t) => {
    const holders = holdersOf(t);
    const owned = holders.some((p) => p.id === state.me?.id);
    const tier = tierOf(t);
    const medal = `<span class="medal t-${tier}">${TIERS[tier].label}</span>`;
    if (t.secret && !owned) {
      return `<div class="trophy item secret t-${tier}" style="--i:${i++}">
      <div class="icon">❔</div>
      <div class="grow">
        <div><span class="name">???</span><span class="pts">${t.points} PTS</span>${medal}<span class="tag secret">SECRET</span></div>
        <div class="desc">Succès secret : à toi de trouver comment le débloquer…</div>
        <div class="holders muted">${holders.length ? `Déjà trouvé par ${holders.length} joueur${holders.length > 1 ? 's' : ''}` : 'Personne ne l\'a encore trouvé'}</div>
      </div>
    </div>`;
    }
    const extra = t.secret ? '<span class="tag secret">SECRET</span>' : t.course ? '<span class="tag course">COURSE</span>'
      : t.category === 'irl' ? '<span class="tag irl">IRL</span>' : t.category !== 'auto' ? '<span class="tag">EN JEU</span>' : '';
    return `<div class="trophy item t-${tier} ${owned ? 'owned' : ''}" style="--i:${i++}">
      <div class="icon">${esc(t.icon)}</div>
      <div class="grow">
        <div><span class="name">${esc(t.name)}</span><span class="pts">${t.points} PTS</span>${medal}${extra}</div>
        <div class="desc">${esc(t.description)}</div>
        <div class="holders">${holders.map((p) => `<img class="avatar xs" title="${esc(p.name)}" src="${esc(avatarUrl(p))}" alt="">`).join('')}</div>
      </div>
    </div>`;
  };
  $('#trophies').innerHTML = state.trophies.length ? trophyGroups().map((g) =>
    `<h3 class="trophy-group item" style="--i:${i++}">${esc(g.title)}${g.sub ? `<small>${esc(g.sub)}</small>` : ''}</h3>${g.list.map(card).join('')}`).join('')
    : '<div class="empty item">Aucun trophée pour l\'instant… l\'orga prépare les quêtes 👀</div>';
}

// ---------- Trophée débloqué : animation plein écran ----------
const unlockQueue = [];
let unlocking = false;

function checkNewTrophies() {
  const seen = store.get('seenAwards', []);
  const mine = state.awards.filter((a) => a.profileId === state.me.id);
  const fresh = mine.filter((a) => !seen.includes(a.id));
  if (!fresh.length) return;
  store.set('seenAwards', mine.map((a) => a.id));
  for (const a of fresh) {
    const t = state.trophies.find((x) => x.id === a.trophyId);
    if (t) unlockQueue.push({ ...t, trophy: true });
  }
  // le platine en dernier, après les trophées qui l'ont débloqué
  unlockQueue.sort((a, b) => (a.trophy && tierOf(a) === 'platinum') - (b.trophy && tierOf(b) === 'platinum'));
  if (!unlocking) nextUnlock();
}

function nextUnlock() {
  const t = unlockQueue.shift();
  if (!t) { unlocking = false; return; }
  unlocking = true;
  const el = $('#unlock');
  // Variantes : trophée (emoji + points), ticket d'or, gage reçu ou niveau supérieur
  // Trophée : grade (bronze / argent / or / platine) = couleurs de l'overlay ; le platine a sa propre mise en scène
  const tier = t.trophy ? tierOf(t) : null;
  el.querySelector('.unlock-kicker').textContent = t.kicker || (t.gage ? 'GAGE REÇU' : t.diamond ? 'TICKET DIAMANT ACHETÉ' : t.ruby ? `TICKET ${t.ruby.toUpperCase()} ACHETÉ` : t.ticket ? "TICKET D'OR ACHETÉ" : t.level ? 'NIVEAU SUPÉRIEUR'
    : tier === 'platinum' ? 'PLATINE DÉBLOQUÉ' : tier ? `TROPHÉE ${TIERS[tier].label} DÉBLOQUÉ` : 'TROPHÉE DÉBLOQUÉ');
  for (const k of TIER_ORDER) el.classList.toggle(`t-${k}`, tier === k);
  el.classList.toggle('gage', !!t.gage);
  el.classList.toggle('level', !!t.level);
  el.classList.toggle('ruby', !!t.ruby);
  el.classList.toggle('diamond', !!t.diamond);
  el.querySelector('.unlock-icon').classList.toggle('is-ticket', !!t.ticket);
  if (t.ticket) el.querySelector('.unlock-icon').innerHTML = ticketSvg('big', t);
  else if (t.level) el.querySelector('.unlock-icon').innerHTML = `<span class="unlock-lvl"><small>NIV</small>${t.level}</span>`;
  else el.querySelector('.unlock-icon').textContent = t.icon;
  el.querySelector('.unlock-name').textContent = t.name;
  el.querySelector('.unlock-desc').textContent = t.description;
  el.querySelector('.unlock-desc').classList.toggle('big-msg', !!t.message); // gage « Message en pleine face »
  const pts = el.querySelector('.unlock-points');
  if (t.gage) pts.innerHTML = `<span class="gage-from"><img class="avatar sm" src="${esc(avatarUrl(t.from))}" alt="">${esc(t.fromLabel || 'de la part de')} <b>${esc(t.from ? t.from.name : '???')}</b></span>`;
  else pts.textContent = t.prize ? `Si tu gagnes : +${t.prize} pts` : t.ruby || t.diamond ? "Présente ton ticket à l'orga" : t.ticket ? "Présente ton ticket d'or à l'orga" : `+${t.points} PTS`;
  el.classList.remove('closing');
  el.hidden = false;
  const special = t.diamond ? DIAMOND_COLORS : t.ruby ? RUBY_COLORS : tier && tier !== 'gold' ? TIERS[tier].colors : null;
  if (tier === 'platinum') { // platine : deux salves de plus, sur les côtés
    setTimeout(() => fx.burst(innerWidth * 0.2, innerHeight / 2, { count: 120, power: 12, confetti: true, colors: special }), 1100);
    setTimeout(() => fx.burst(innerWidth * 0.8, innerHeight / 2, { count: 120, power: 12, confetti: true, colors: special }), 1300);
  }
  const colors = special || (t.gage ? ['#ff4fd8', '#ff3d6e', '#b98cff', '#ffffff'] : t.level ? ['#b6ff3b', '#3dffa8', '#eaffb8', '#ffffff'] : undefined);
  setTimeout(() => fx.burst(innerWidth / 2, innerHeight / 2 - 60, { count: 180, power: 14, confetti: true, colors }), 450);
  setTimeout(() => fx.burst(innerWidth / 2, innerHeight / 2 - 60, { count: 60, power: 7, colors: special || (t.gage ? ['#ff4fd8', '#ffffff'] : t.level ? ['#b6ff3b', '#ffffff'] : ['#ffc83d', '#ffffff']) }), 700);

  let timer;
  const close = () => {
    el.removeEventListener('click', close);
    clearTimeout(timer);
    el.classList.add('closing');
    setTimeout(() => { el.hidden = true; nextUnlock(); }, 400);
  };
  el.addEventListener('click', close);
  timer = setTimeout(close, t.gage || tier === 'platinum' ? 9000 : 6000);
}

// ---------- Gages ----------
// Gages qui me concernent : reçus, ou renvoyés par mon Uno Reverse
function myInflictionIds() {
  return state.me ? state.inflictions.filter((i) => i.toId === state.me.id || i.reversedBy === state.me.id).map((i) => i.id) : [];
}

function renderForfeits() {
  if (!state.me) return;
  const balance = state.me.balance ?? state.me.points ?? 0;
  const bal = $('#balance');
  const shown = Number(bal.dataset.value);
  bal.innerHTML = `Tes points <b>${shown >= 0 ? shown : balance}</b>`;
  if (shown >= 0 && shown !== balance) countUp(bal.querySelector('b'), shown, balance, 900);
  bal.dataset.value = balance;

  // Boucliers / Uno Reverse en réserve : visibles seulement par leur propriétaire (les autres ne savent pas)
  const prot = [state.me.shields ? `🛡️ Bouclier ×${state.me.shields}` : '', state.me.reverses ? `🔄 Uno Reverse ×${state.me.reverses}` : ''].filter(Boolean);
  $('#protect').hidden = !prot.length;
  $('#protect').innerHTML = prot.map((t) => `<span>${t}</span>`).join('');

  if (changed('forfeits', [state.forfeits, balance, state.profiles.length])) {
    const others = state.profiles.length > 1;
    $('#forfeits').innerHTML = state.forfeits.length ? state.forfeits.map((f, i) => {
      const price = f.price ?? f.cost;
      const missing = price - balance;
      return `<div class="forfeit item ${missing > 0 || f.lock ? 'poor' : ''}" style="--i:${i}" data-id="${esc(f.id)}">
        <div class="f-icon">${esc(f.icon)}</div>
        <div class="f-body">
          <div class="f-head"><span class="name">${esc(f.name)}</span><span class="cost ${price < f.cost ? 'promo' : ''}">${price < f.cost ? `<s>${f.cost}</s> ` : ''}${price} PTS</span></div>
          <div class="desc">${esc(f.description)}</div>
          ${f.notForOrga ? '<div class="f-note">🛡️ Pas pour les orgas</div>' : ''}
          ${f.daily ? '<div class="f-note">🌙 Un seul par jour pour toute la LAN</div>' : ''}
          ${f.action ? '<div class="f-note">💻 Marche seulement si la victime a le launcher ouvert</div>' : ''}
          ${f.lock
            ? `<span class="btn ghost sold" aria-disabled="true">🔒 ${esc(f.lock)}</span>`
            : missing > 0
            ? `<span class="btn ghost" aria-disabled="true">Il te manque ${missing} pts</span>`
            : `<button class="btn primary" data-buy ${others ? '' : 'disabled title="Personne à qui infliger un gage"'}>😈 Infliger</button>`}
        </div>
      </div>`;
    }).join('') : '<div class="empty item">Pas de gage en boutique pour l\'instant.</div>';
  }

  const list = [...state.inflictions].reverse().slice(0, 40);
  const who = (id) => state.profiles.find((p) => p.id === id);
  if (!changed('inflictions', [list, state.profiles.map((p) => [p.id, p.name, p.avatar]), state.me.id])) return;
  $('#inflictions').innerHTML = list.length ? list.map((inf, i) => {
    const from = who(inf.fromId), to = who(inf.toId);
    const mine = inf.toId === state.me.id;
    const state_ = inf.blocked ? '🛡️ Bloqué' : inf.reversedBy ? `🔄 Renvoyé par ${esc(who(inf.reversedBy)?.name || '?')}` : inf.done ? '✔ Fait' : 'À faire';
    return `<div class="infliction item ${mine ? 'mine' : ''} ${inf.done || inf.blocked ? 'done' : ''}" style="--i:${i}">
      <img class="avatar sm" src="${esc(avatarUrl(from))}" alt="" title="${esc(from?.name || '?')}">
      <span class="arrow">➜</span>
      <img class="avatar sm" src="${esc(avatarUrl(to))}" alt="" title="${esc(to?.name || '?')}">
      <div class="grow"><b>${esc(from?.name || '?')}</b> inflige <span class="f-name">${esc(inf.icon)} ${esc(inf.name)}</span> à <b>${mine ? 'TOI' : esc(to?.name || '?')}</b>
        <div class="when">${timeAgo(inf.at)}</div></div>
      <span class="state">${state_}</span>
    </div>`;
  }).join('') : '<div class="empty item">Aucun gage infligé… pour l\'instant.</div>';
}

function timeAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `il y a ${h} h` : new Date(iso).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
}

// Fenêtre de choix de la victime
let picking = null;
$('#forfeits').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-buy]');
  if (!btn) return;
  const f = state.forfeits.find((x) => x.id === btn.closest('.forfeit').dataset.id);
  picking = { forfeit: f, target: null };
  $('#pick-title').textContent = `${f.icon} ${f.name}`;
  $('#pick-desc').textContent = f.description;
  $('#pick-error').textContent = '';
  $('#pick-ok').disabled = true;
  $('#pick-ok').textContent = `Infliger · −${f.price ?? f.cost} pts`;
  // Gages qui demandent quelque chose à l'acheteur : un message, ou une image (fond d'écran)
  picking.image = null;
  $('#pick-input').innerHTML = f.input === 'message'
    ? `<label class="pick-field"><span>Ton message (140 caractères max)</span><textarea id="pick-message" maxlength="140" rows="2" placeholder="GG EZ"></textarea><small id="pick-count">0 / 140</small></label>`
    : f.input === 'image'
      ? `<label class="pick-field pick-image"><span>L'image qui deviendra son fond d'écran</span>
          <input id="pick-file" type="file" accept="image/*"><img id="pick-preview" alt="" hidden></label>`
      : '';
  const others = [...state.profiles].filter((p) => p.id !== state.me.id).sort((a, b) => a.name.localeCompare(b.name));
  $('#pick-list').innerHTML = others.map((p, i) => {
    const immune = f.notForOrga && p.orga; // certains gages ne peuvent pas viser un orga
    return `<button type="button" data-id="${esc(p.id)}" style="--i:${i}" ${immune ? 'disabled title="Les orgas sont épargnés par ce gage"' : ''}>
      <img class="avatar md" src="${esc(avatarUrl(p))}" alt=""><span>${esc(p.name)}</span>${immune ? '<em>ORGA</em>' : p.id === state.boss?.id ? `<em class="boss">👑 −${Math.round(state.boss.discount * 100)} %</em>` : ''}</button>`;
  }).join('');
  $('#pick').classList.remove('closing');
  $('#pick').hidden = false;
});

function closePick() {
  picking = null;
  $('#pick').classList.add('closing');
  setTimeout(() => { $('#pick').hidden = true; }, REDUCED ? 0 : 300);
}

$('#pick-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn || !picking) return;
  picking.target = btn.dataset.id;
  const base = picking.forfeit.price ?? picking.forfeit.cost;
  const price = picking.target === state.boss?.id ? Math.ceil(base * (1 - state.boss.discount)) : base;
  $('#pick-ok').textContent = `Infliger · −${price} pts${price < base ? ' 👑' : ''}`;
  for (const b of $$('#pick-list button')) b.classList.toggle('selected', b === btn);
  $('#pick-ok').disabled = false;
  replay(btn, 'chosen');
});

$('#pick-input').addEventListener('input', (e) => {
  if (e.target.id === 'pick-message') $('#pick-count').textContent = `${e.target.value.length} / 140`;
});
$('#pick-input').addEventListener('change', async (e) => {
  if (e.target.id !== 'pick-file' || !picking) return;
  const file = e.target.files[0];
  if (!file) return;
  try {
    picking.image = await shrinkImage(file, 1920);
    $('#pick-preview').src = picking.image;
    $('#pick-preview').hidden = false;
  } catch (err) { $('#pick-error').textContent = err.message; }
});

// Réduit une image (max 1920 px de large) en JPEG, pour un envoi léger
function shrinkImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Image illisible'));
    img.src = URL.createObjectURL(file);
  });
}

$('#pick-cancel').addEventListener('click', closePick);
$('#pick').addEventListener('click', (e) => { if (e.target === $('#pick')) closePick(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#pick').hidden) closePick(); });

$('#pick-ok').addEventListener('click', async (e) => {
  if (!picking || !picking.target) return;
  const { forfeit, target } = picking;
  const btn = $('#pick-ok');
  btn.disabled = true;
  try {
    const body = { fromId: state.me.id, toId: target };
    if (forfeit.input === 'message') body.message = $('#pick-message').value;
    if (forfeit.input === 'image') body.image = picking.image;
    const { outcome } = await api('POST', `/api/forfeits/${forfeit.id}/buy`, body);
    const victim = state.profiles.find((p) => p.id === target);
    const name = esc(victim?.name || '?');
    const r = btn.getBoundingClientRect();
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 90, power: 10, colors: ['#ff4fd8', '#ff3d6e', '#b98cff', '#ffffff'] });
    closePick();
    if (outcome === 'blocked') toast(`🛡️ <b>${name}</b> avait un bouclier : gage bloqué, tes points sont perdus !`, 'error');
    else if (outcome === 'reversed') toast(`🔄 <b>UNO REVERSE !</b> ${name} te renvoie <b>${esc(forfeit.name)}</b> en pleine face.`, 'error');
    else if (outcome === 'reversed-blocked') toast(`🔄 ${name} t'a renvoyé le gage… mais ton bouclier l'a bloqué. Ouf !`);
    else toast(`😈 <b>${esc(forfeit.name)}</b> infligé à <b>${name}</b> ! Il va le recevoir sur son écran.`);
    refresh();
  } catch (err) {
    $('#pick-error').textContent = err.message;
    replay($('#pick-error'), 'bump');
    btn.disabled = false;
  }
});

// Animation plein écran quand on reçoit un gage
function checkNewForfeits() {
  if (!state.me) return;
  const seen = store.get('seenForfeits', []);
  const mineIds = myInflictionIds();
  const fresh = state.inflictions.filter((i) => mineIds.includes(i.id) && !seen.includes(i.id));
  if (!fresh.length) return;
  store.set('seenForfeits', mineIds);
  const who = (id) => state.profiles.find((p) => p.id === id);
  let overlay = false;
  for (const inf of fresh) {
    // Mon Uno Reverse a renvoyé un gage
    if (inf.reversedBy === state.me.id) {
      toast(`🔄 Ton <b>Uno Reverse</b> a renvoyé <b>${esc(inf.name)}</b> à ${esc(who(inf.toId)?.name || '?')} !`);
      continue;
    }
    if (inf.blocked) {
      toast(`🛡️ Ton bouclier a bloqué <b>${esc(inf.name)}</b>${inf.reversedBy ? '' : ` de ${esc(who(inf.fromId)?.name || '?')}`} !`);
      const r = $('#me').getBoundingClientRect();
      fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 50, power: 7, colors: ['#9ad8ff', '#ffffff', '#b98cff'] });
      continue;
    }
    if (inf.action) continue; // gages « sur le PC » : silencieux, la victime ne doit rien voir venir (petit pop-up après coup : gageAnnounces())
    unlockQueue.push({
      gage: true, icon: inf.icon, name: inf.name,
      description: inf.message ? `« ${inf.message} »` : inf.description,
      message: !!inf.message,
      kicker: inf.reversedBy ? 'UNO REVERSE !' : null,
      from: who(inf.reversedBy || inf.fromId),
      fromLabel: inf.reversedBy ? 'renvoyé par' : 'de la part de',
    });
    overlay = true;
  }
  if (overlay && !unlocking) nextUnlock();
}

// ---------- Bonus / malus de points donnés par l'orga ----------
function myAdjustmentIds() {
  return state.me ? state.adjustments.filter((a) => a.profileId === state.me.id).map((a) => a.id) : [];
}

function checkNewAdjustments() {
  if (!state.me) return;
  const seen = store.get('seenAdjustments', []);
  const fresh = state.adjustments.filter((a) => a.profileId === state.me.id && !seen.includes(a.id));
  if (!fresh.length) return;
  store.set('seenAdjustments', myAdjustmentIds());
  for (const a of fresh) {
    const why = a.reason ? ` — ${esc(a.reason)}` : '';
    if (a.source === 'killer') toast(`🔪 <b>+${a.delta} pts</b>${why}`);
    else if (a.delta > 0) toast(`🎁 L'orga t'offre <b>+${a.delta} pts</b>${why}`);
    else toast(`💀 L'orga te retire <b>${-a.delta} pts</b>${why}`, 'error');
  }
  const r = $('#me .me-points').getBoundingClientRect();
  if (fresh.some((a) => a.delta > 0)) fx.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 40, power: 6, colors: ['#ffc83d', '#b6ff3b', '#ffffff'] });
}

// =========================================================
// XP : barre en tube de verre (liquide vert fluo, bulles, étincelles)
// =========================================================
const xpFx = (() => {
  const canvas = $('#xp-canvas');
  const ctx = canvas.getContext('2d');
  const tube = $('#xp-tube');
  let W = 0, H = 0, fillPx = 0, running = false;
  const bubbles = [];
  const sparks = [];

  function resize() {
    const r = tube.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Bulles qui montent dans le liquide en ondulant
  function spawnBubble() {
    if (fillPx < 14) return;
    // Taille des bulles proportionnelle à l'épaisseur du tube
    const k = H / 40;
    bubbles.push({ x: 4 + Math.random() * (fillPx - 14), y: H + 2, r: (0.8 + Math.random() * 2.4) * k + 0.3, vy: (0.2 + Math.random() * 0.5) * k + 0.05, ph: Math.random() * 6, life: 0 });
  }
  // Étincelles qui jaillissent du front de la vague
  function spark(n = 1, power = 1) {
    if (fillPx < 4) return;
    for (let i = 0; i < n; i++) {
      sparks.push({ x: fillPx - 4, y: 2 + Math.random() * (H - 4), vx: (0.3 + Math.random() * 1.4) * power, vy: (Math.random() - 0.5) * 0.9 * power,
        life: 0, max: 25 + Math.random() * 35, r: 0.6 + Math.random() * 1.4, c: Math.random() < 0.7 ? '182,255,59' : '255,255,255' });
    }
  }

  function frame() {
    if (!running) return;
    ctx.clearRect(0, 0, W, H);
    if (Math.random() < Math.min(0.55, fillPx / 500)) spawnBubble();
    if (Math.random() < 0.25) spark();
    ctx.lineWidth = 0.8;
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.life++; b.y -= b.vy; b.x += Math.sin(b.life / 9 + b.ph) * 0.25;
      if (b.y < 2 || b.x > fillPx - 6) { bubbles.splice(i, 1); continue; }
      ctx.strokeStyle = 'rgba(240,255,210,.75)';
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fillRect(b.x - b.r * 0.45, b.y - b.r * 0.45, b.r * 0.4, b.r * 0.4); // petit reflet
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = 'rgba(182,255,59,.9)';
    ctx.shadowBlur = 6;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life++; p.x += p.vx; p.y += p.vy; p.vx *= 0.97;
      if (p.life > p.max || p.x > W) { sparks.splice(i, 1); continue; }
      ctx.fillStyle = `rgba(${p.c},${1 - p.life / p.max})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
    requestAnimationFrame(frame);
  }

  // Animations réduites : le filtre « liquide » reste figé
  if (REDUCED) document.querySelectorAll('#xp-wobble animate').forEach((a) => a.remove());

  function start() {
    if (REDUCED || running || document.hidden || $('#xp').hidden) return;
    running = true;
    resize();
    requestAnimationFrame(frame);
  }
  function stop() { running = false; }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  addEventListener('resize', () => { if (running) resize(); });

  return {
    start,
    // Position du front du liquide (en % du tube), suivie pendant l'animation de remplissage
    setFill(pct) { fillPx = (W || tube.getBoundingClientRect().width) * pct / 100; },
    splash(power = 1) { spark(Math.round(18 * power), 1.6 * power); },
  };
})();

let shownXp = null;
let xpAnim = 0;

function setLiquid(pct, instant = false) {
  const tube = $('#xp-tube');
  tube.classList.toggle('instant', instant);
  tube.style.setProperty('--fill', pct);
  tube.classList.toggle('xp-empty', pct <= 0); // pas « empty » : déjà utilisé par les messages vides du site
  tube.setAttribute('aria-valuenow', Math.round(pct));
  // Les particules suivent le front du liquide pendant sa transition
  const id = ++xpAnim;
  const t0 = performance.now();
  const from = instant ? pct : (shownXp ? shownXp.pct : pct);
  const step = (t) => {
    if (id !== xpAnim) return;
    const k = instant || REDUCED ? 1 : Math.min(1, (t - t0) / 1200);
    xpFx.setFill(from + (pct - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function floatXp(gain, pct) {
  const wrap = $('.xp-tube-wrap');
  const el = document.createElement('span');
  el.className = 'xp-float';
  el.textContent = `+${gain} XP`;
  el.style.left = `${12 + (wrap.clientWidth - 24) * pct / 100}px`;
  wrap.append(el);
  setTimeout(() => el.remove(), 1500);
}

function renderXp() {
  const me = state.me;
  if (!me || me.level === undefined) { $('#xp').hidden = true; return; } // ancien serveur sans XP
  const wasHidden = $('#xp').hidden;
  $('#xp').hidden = false;
  const pct = me.xpForNext ? Math.min(100, (me.xpInLevel / me.xpForNext) * 100) : 0;
  const prev = shownXp;
  if (prev && prev.xp === me.xp && prev.level === me.level) { renderXpStatus(); return; }
  const curEl = $('#xp-cur');

  if (prev && me.level > prev.level && !REDUCED) {
    // Montée de niveau : le tube se remplit à fond, flash, puis se vide et repart
    setLiquid(100);
    setTimeout(() => {
      replay($('#xp-tube'), 'flash');
      replay($('.xp-level'), 'up');
      xpFx.splash(3);
      $('#xp-level').textContent = me.level;
      setLiquid(0, true);
      shownXp = { ...shownXp, pct: 0 };
      setTimeout(() => setLiquid(pct), 80);
    }, 1250);
  } else {
    $('#xp-level').textContent = me.level;
    setLiquid(pct, !prev);
  }
  if (prev && me.xp > prev.xp) {
    floatXp(me.xp - prev.xp, pct);
    xpFx.splash();
    replay($('#xp-tube'), 'slosh');
    setTimeout(() => $('#xp-tube').classList.remove('slosh'), 1200);
    countUp(curEl, prev.level === me.level ? prev.xpInLevel : 0, me.xpInLevel, 900);
  } else {
    curEl.textContent = me.xpInLevel;
  }
  $('#xp-need').textContent = me.xpForNext;
  $('#xp-next').innerHTML = `Niveau ${me.level + 1} : <b>+${me.nextLevelPoints} pts</b>`;
  shownXp = { level: me.level, xp: me.xp, xpInLevel: me.xpInLevel, pct: prev && me.level > prev.level ? 100 : pct };
  renderXpStatus();
  if (wasHidden) xpFx.start();
}

function fmtPlayed(min) {
  if (!min) return '';
  const h = Math.floor(min / 60);
  return ` · ${h ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${min} min`} de jeu`;
}

function renderXpStatus() {
  const el = $('#xp-status');
  if (!state.me) return;
  let played = fmtPlayed(state.me.minutesPlayed);
  const dbl = state.me.doubleXpUntil - Date.now();
  if (dbl > 0) played += ` · <span class="xp-double">⚡ Double XP : ${Math.ceil(dbl / 60000)} min</span>`;
  const p = state.playing;
  el.className = 'xp-status';
  if (!LAUNCHER) el.innerHTML = `<i></i>L'XP se gagne en jouant, launcher ouvert${played}`;
  else if (p && p.bg) { el.classList.add('afk'); el.innerHTML = `<i></i>⏸ ${esc(p.name)} est ouvert en arrière-plan : pas d'XP${played}`; }
  else if (p && p.afk) { el.classList.add('afk'); el.innerHTML = `<i></i>💤 AFK sur ${esc(p.name)} : pas d'XP${played}`; }
  else if (p) { el.classList.add('on'); el.innerHTML = `<i></i>En jeu : ${esc(p.name)} · +1 XP / min${played}`; }
  else el.innerHTML = `<i></i>Lance un jeu de la LAN pour gagner de l'XP${played}`;
}

// Animation plein écran quand le joueur passe un niveau
function checkLevelUp() {
  const me = state.me;
  if (!me || me.level === undefined) return;
  const seen = store.get('seenLevel', null);
  const seenPts = store.get('seenLevelPoints', 0);
  store.set('seenLevel', me.level);
  store.set('seenLevelPoints', me.levelPoints);
  if (seen === null || me.level <= seen) return;
  unlockQueue.push({ level: me.level, name: `Niveau ${me.level}`, description: 'Ton temps de jeu paie !', points: me.levelPoints - seenPts });
  if (!unlocking) { unlocking = true; setTimeout(nextUnlock, REDUCED ? 0 : 1500); } // après l'animation du tube
}

// ---------- Happy hour : bandeau + compte à rebours ----------
let happyTimer = null;
function renderHappy() {
  const h = state.happyHour;
  const left = h && h.active ? h.until - Date.now() : 0;
  $('#happy').hidden = left <= 0;
  clearInterval(happyTimer);
  if (left <= 0) return;
  $('#happy-discount').textContent = `−${Math.round(h.discount * 100)} %`;
  const tick = () => {
    const ms = h.until - Date.now();
    if (ms <= 0) { clearInterval(happyTimer); $('#happy').hidden = true; refresh(); return; }
    const s = Math.ceil(ms / 1000);
    $('#happy-timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  tick();
  happyTimer = setInterval(tick, 1000);
}

// Annonce une seule fois chaque happy hour
function checkHappyHour() {
  const h = state.happyHour;
  if (!h || !h.active || store.get('seenHappy', 0) === h.startedAt) return;
  store.set('seenHappy', h.startedAt);
  toast(`🍻 <b>HAPPY HOUR !</b> Tous les gages à −${Math.round(h.discount * 100)} % pendant ${Math.round((h.until - h.startedAt) / 60000)} min !`);
  fx.burst(innerWidth / 2, 120, { count: 140, power: 12, confetti: true, colors: ['#ffc83d', '#ff4fd8', '#fff3b0', '#ffffff'] });
}

renderGames();
boot();
