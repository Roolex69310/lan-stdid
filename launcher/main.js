const { app, BrowserWindow, ipcMain, shell, dialog, Notification, screen } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const settings = require('./src/settings');
const { discoverServer } = require('./src/discovery');
const Installer = require('./src/installer');
const keyboard = require('./src/keyboard');
const clicks = require('./src/clicks');
const playtime = require('./src/playtime');
const ghost = require('./src/ghost');
const wallpaper = require('./src/wallpaper');
const mouse = require('./src/mouse');
const slowMouse = require('./src/slowmouse');
const flip = require('./src/flip');
const mic = require('./src/mic');
const fly = require('./src/fly');
const bsod = require('./src/bsod');
const happening = require('./src/happening');
const soundbank = require('./src/soundbank');

const POLL_MS = 15000;
// Serveur en ligne (Vercel) essayé avant la recherche sur le réseau local : champ « lanServerUrl » de package.json
const ONLINE_SERVER = process.env.LAN_SERVER_URL || require('./package.json').lanServerUrl || '';
let win = null;
let installer = null;
let serverUrl = null;
let lanName = '';
let pollTimer = null;
let lastGames = []; // dernière liste des jeux reçue du serveur (pour le gage « Alt+F4 »)

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.setAppUserModelId('lan.stdid'); // nécessaire pour les notifications Windows

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

async function api(method, urlPath, body) {
  if (!serverUrl) throw new Error('Pas connecté au serveur');
  const { orgaKey } = settings.get(); // accès de l'orga avant le dévoilement
  const res = await fetch(serverUrl + urlPath, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(orgaKey ? { 'x-lan-key': orgaKey } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Erreur ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Adresses possibles pour ce qui a été tapé : « 192.168.1.10 » → http://…:8765 (serveur local),
// « lan-stdid.vercel.app » → https://… (serveur en ligne) puis http://…:8765
function urlCandidates(url) {
  url = url.trim().replace(/\/+$/, '');
  if (/^https:\/\//.test(url)) return [url];
  if (/^http:\/\//.test(url)) return [/:\d+$/.test(url) ? url : url + ':8765'];
  if (/:\d+$/.test(url)) return ['http://' + url];
  const local = /^(localhost|[\d.]+)$/.test(url) || !url.includes('.');
  return local ? [`http://${url}:8765`] : [`https://${url}`, `http://${url}:8765`];
}

async function tryServer(input) {
  let lastErr;
  for (const url of urlCandidates(input)) {
    try {
      const res = await fetch(url + '/api/info', { signal: AbortSignal.timeout(url.startsWith('https') ? 8000 : 3000) });
      if (!res.ok) throw new Error('Réponse inattendue');
      const info = await res.json();
      if (!info || !info.name) throw new Error('Réponse inattendue');
      return { url, name: info.name };
    } catch (err) { lastErr = err; }
  }
  throw lastErr;
}

// Connexion : adresse donnée > dernière adresse connue > serveur en ligne > recherche automatique sur le réseau
async function connect(manualUrl) {
  const candidates = [];
  if (manualUrl) candidates.push(manualUrl);
  else {
    if (settings.get().serverUrl) candidates.push(settings.get().serverUrl);
    if (ONLINE_SERVER && ONLINE_SERVER !== settings.get().serverUrl) candidates.push(ONLINE_SERVER);
  }

  for (const url of candidates) {
    try {
      const s = await tryServer(url);
      return onConnected(s);
    } catch {}
  }
  if (manualUrl) return { ok: false, error: `Aucun serveur de LAN à l'adresse ${manualUrl}` };

  const found = await discoverServer();
  if (found) return onConnected(found);
  return { ok: false, error: 'Serveur de la LAN introuvable sur le réseau' };
}

function onConnected({ url, name }) {
  serverUrl = url;
  lanName = name;
  settings.set({ serverUrl: url });
  startPolling();
  return { ok: true, serverUrl, lanName };
}

function startPolling() {
  clearInterval(pollTimer);
  poll();
  pollTimer = setInterval(poll, POLL_MS);
}

// Tout l'état du serveur en une requête (/api/state) ; un ancien serveur sans cette route : une requête par liste
async function getState() {
  try {
    return await api('GET', '/api/state');
  } catch (err) {
    if (err.status !== 404) throw err;
    const [games, t, fo, profiles] = await Promise.all(['/api/games', '/api/trophies', '/api/forfeits', '/api/profiles'].map((u) => api('GET', u)));
    return { games, profiles, trophies: t.trophies, awards: t.awards, inflictions: fo.inflictions, happyHour: fo.happyHour };
  }
}

async function poll() {
  let state;
  try {
    state = await getState();
    lastGames = state.games;
    send('games', state.games);
    await installer.sync({ serverUrl, installDir: settings.get().installDir, games: state.games });
    send('online', true);
  } catch {
    send('online', false);
  }
  if (!state) return;
  if (!checkTeaser(state)) {
    await checkNewTrophies(state).catch(() => {});
    await checkNewForfeits(state).catch(() => {});
    await checkLevelUp(state).catch(() => {});
    await checkHappyHour(state).catch(() => {});
  }
  try { happening.check(state, serverUrl, bringToFront); } catch {} // happenings : annonce par-dessus le jeu, ASMR du perdant
}

// Avant-première (server/reveal.js) : tant que l'orga cache le site, aucune pop-up ni XP. Au dévoilement, ce qui
// existait déjà (trophées, gages, niveau) est noté comme vu, pour que rien ne se déclenche d'un coup.
function checkTeaser(state) {
  const hidden = !!(state.reveal && state.reveal.hidden);
  const { teaser, profileId } = settings.get();
  if (hidden && !teaser) settings.set({ teaser: true });
  if (!hidden && teaser) {
    const me = state.profiles.find((p) => p.id === profileId);
    settings.set({
      teaser: false,
      seenAwards: state.awards.filter((a) => a.profileId === profileId).map((a) => a.id),
      seenForfeits: state.inflictions.filter((i) => i.toId === profileId || i.reversedBy === profileId).map((i) => i.id),
      ...(me ? { seenLevel: me.level, seenLevelPoints: me.levelPoints } : {}),
    });
  }
  return hidden;
}

// Le launcher passe devant : perdant d'un happening « roulette » (choisir rouge ou noir), fin du dévoilement
function bringToFront() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.moveTop();
  win.focus();
}

// Happy hour lancée par l'orga : annonce en pop-up (même en jeu), une fois par happy hour
async function checkHappyHour(state) {
  const h = (state && state.happyHour) || await api('GET', '/api/happy-hour');
  if (!h.active || settings.get().seenHappy === h.startedAt) return;
  settings.set({ seenHappy: h.startedAt });
  queuePopup({
    theme: 'happy', kicker: 'HAPPY HOUR', icon: '🍻',
    name: `Gages à −${Math.round(h.discount * 100)} % !`,
    subtitle: `Pendant ${Math.round((h.until - h.startedAt) / 60000)} minutes`,
    description: "Fonce dans l'onglet Gages du launcher.",
  });
}

// Gage reçu : pop-up en bas à droite de l'écran, au-dessus de tout (même d'un jeu en plein écran fenêtré),
// pour que le joueur le voie en pleine partie. Le site affiche en plus l'animation plein écran dans le launcher.
async function checkNewForfeits(state) {
  const { profileId, seenForfeits } = settings.get();
  if (!profileId) return;
  const { inflictions, profiles } = state;
  // Gages qui me concernent : reçus, ou renvoyés par mon Uno Reverse
  const mine = inflictions.filter((i) => i.toId === profileId || i.reversedBy === profileId);
  // Première fois (mise à jour du launcher) : pas de pop-up pour les anciens gages
  if (!Array.isArray(seenForfeits)) return settings.set({ seenForfeits: mine.map((i) => i.id) });
  const fresh = mine.filter((i) => !seenForfeits.includes(i.id));
  if (!fresh.length) return;
  settings.set({ seenForfeits: mine.map((i) => i.id) });
  const nameOf = (id) => (profiles.find((p) => p.id === id) || { name: '???' }).name;
  for (const inf of fresh) {
    // Mon Uno Reverse a renvoyé le gage à son envoyeur
    if (inf.reversedBy === profileId) {
      queuePopup({ theme: 'shield', kicker: 'UNO REVERSE', icon: '🔄', name: 'Gage renvoyé !', subtitle: `« ${inf.name} » repart chez ${nameOf(inf.toId)}`, description: inf.description });
      continue;
    }
    // Mon bouclier a bloqué le gage : rien ne se passe
    if (inf.blocked) {
      queuePopup({ theme: 'shield', kicker: 'BOUCLIER', icon: '🛡️', name: 'Gage bloqué !', subtitle: `« ${inf.name} »${inf.reversedBy ? '' : ` de ${nameOf(inf.fromId)}`}`, description: 'Ton bouclier a encaissé à ta place.' });
      continue;
    }
    const fromId = inf.reversedBy || inf.fromId;
    const from = profiles.find((p) => p.id === fromId);
    // Gages « sur le PC » (champ action) : SILENCIEUX, aucune pop-up, la victime est prise par surprise.
    // Seuls les gages « IRL » (sans action : pompes, karaoké…) s'annoncent, sinon la victime ne saurait pas quoi faire.
    if (inf.action) { applyAction(inf, from); continue; }
    queuePopup({
      kicker: inf.reversedBy ? 'UNO REVERSE !' : undefined,
      icon: inf.icon, name: inf.name,
      description: inf.message ? `« ${inf.message} »` : inf.description,
      from: from ? from.name : '???',
      avatar: from && from.avatar ? serverUrl + from.avatar : '',
    });
  }
}

// Déclenche l'effet d'un gage « sur le PC », sans prévenir
function applyAction(inf, from) {
  if (inf.action === 'close-game') setTimeout(closeGames, 1500); // le jeu se ferme d'un coup
  if (inf.action === 'fake-bsod') bsod.start();
  if (inf.action === 'qwerty') keyboard.qwertyOn().catch(() => {});
  if (inf.action === 'fart-clicks') clicks.start();
  if (inf.action === 'ghost-notif') ghost.start();
  if (inf.action === 'wallpaper' && inf.image) wallpaper.apply(serverUrl + inf.image).catch(() => {});
  if (inf.action === 'message' && inf.message) showMessage(inf.message, from ? from.name : '');
  if (inf.action === 'swap-mouse') mouse.start().catch(() => {});
  if (inf.action === 'slow-mouse') slowMouse.start().catch(() => {});
  if (inf.action === 'flip-screen') flip.start().catch(() => {});
  if (inf.action === 'mute-mic') mic.start().catch(() => {});
  if (inf.action === 'fly') fly.start();
  if (inf.action === 'sound-bank') soundbank.start(serverUrl);
}

// ---------- Gage « Message en pleine face » ----------
// Fenêtre transparente plein écran, au-dessus de tout, qui laisse passer les clics et ne prend pas le focus
const MESSAGE_MS = 6000;
function showMessage(message, from) {
  const { bounds } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const w = new BrowserWindow({
    ...bounds, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false, alwaysOnTop: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  w.setIgnoreMouseEvents(true);
  w.loadFile(path.join(__dirname, 'renderer', 'message.html'), { query: { d: JSON.stringify({ message, from }) } });
  w.once('ready-to-show', () => w.showInactive());
  setTimeout(() => { if (!w.isDestroyed()) w.close(); }, MESSAGE_MS + 300);
}

// ---------- Gage « Alt+F4 » : fermeture des jeux de la LAN ----------
// Seuls les programmes des jeux de la LAN sont fermés (champ « process » de games.json, et l'exe des jeux LAN) :
// jamais la fenêtre au premier plan, qui pourrait être Discord, un navigateur, un document…
const CLOSE_GAME_DELAY = 5; // secondes de compte à rebours affiché dans la pop-up

// Programmes d'un jeu : champ « process » de games.json, plus l'exe des jeux LAN
function processesOf(g) {
  const names = [].concat(g.process || []);
  if (g.type === 'lan' && g.exe) names.push(path.basename(g.exe));
  return names.filter((n) => /^[\w .()+-]+\.exe$/i.test(n));
}

function gameProcesses() {
  return [...new Set(lastGames.flatMap(processesOf))];
}

function closeGames() {
  if (process.platform !== 'win32') return;
  for (const name of gameProcesses()) {
    // /F : fermeture forcée (comme « Fin de tâche ») ; erreur ignorée si le jeu n'est pas lancé
    execFile('taskkill', ['/IM', name, '/F', '/T'], { windowsHide: true }, () => {});
  }
}

const POPUP = { width: 440, height: 170, margin: 18, duration: 10000 };
const popupQueue = [];
let popupWin = null;

function queuePopup(data) {
  popupQueue.push(data);
  if (!popupWin) nextPopup();
}

function nextPopup() {
  const data = popupQueue.shift();
  if (!data) return;
  // Écran où se trouve la souris (en jeu : l'écran du jeu)
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  popupWin = new BrowserWindow({
    width: POPUP.width,
    height: POPUP.height,
    x: Math.round(workArea.x + workArea.width - POPUP.width - POPUP.margin),
    y: Math.round(workArea.y + workArea.height - POPUP.height - POPUP.margin),
    frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false,
    alwaysOnTop: true,
    webPreferences: { contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  popupWin.setAlwaysOnTop(true, 'screen-saver');
  popupWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Avec compte à rebours : la pop-up reste jusqu'à la fermeture du jeu, puis encore quelques secondes
  const duration = data.countdown ? data.countdown * 1000 + 4000 : POPUP.duration;
  popupWin.loadFile(path.join(__dirname, 'renderer', 'notify.html'), { query: { d: JSON.stringify({ ...data, duration }) } });
  popupWin.once('ready-to-show', () => popupWin && popupWin.showInactive()); // sans voler le focus du jeu
  // Le jeu est fermé même si la victime clique sur la pop-up pour la faire disparaître
  if (data.countdown) setTimeout(closeGames, data.countdown * 1000 + 300);
  const w = popupWin;
  const timer = setTimeout(() => { if (!w.isDestroyed()) w.close(); }, duration + 800);
  w.on('closed', () => {
    clearTimeout(timer);
    popupWin = null;
    setTimeout(nextPopup, 400);
  });
}

// ---------- XP : temps de jeu ----------
// Une fois par minute, playtime.js donne les programmes lancés et le temps d'inactivité du joueur.
// Si un jeu de la LAN tourne et que le joueur n'est pas AFK, on crédite une minute de jeu au serveur.
const AFK_S = 300; // plus de 5 min sans toucher clavier, souris ni manette = AFK, pas d'XP

// Un jeu ne compte (XP, « en jeu ») que s'il a été au premier plan pendant la minute : un jeu resté ouvert
// en arrière-plan (ex. Roblox fantôme sans fenêtre, ou accueil de Roblox derrière le navigateur) ne rapporte rien
async function onPlaySample({ procs = [], fg = null, idle = 0 }) {
  const running = new Set(procs.map((n) => String(n).toLowerCase()));
  const front = Array.isArray(fg) ? new Set(fg.map((n) => String(n).toLowerCase())) : null;
  const name = (n) => n.toLowerCase().replace(/\.exe$/, '');
  const isFront = (g) => !front || processesOf(g).some((n) => front.has(name(n)));
  const open = lastGames.filter((g) => processesOf(g).some((n) => running.has(name(n))));
  const game = open.find(isFront) || open[0]; // plusieurs jeux ouverts : celui qui est devant
  const bg = !!game && !isFront(game);
  const afk = idle > AFK_S;
  send('playing', game ? { id: game.id, name: game.name, afk, bg } : null);
  const { profileId, teaser } = settings.get();
  if (!game || bg || afk || !profileId || !serverUrl || teaser) return;
  await api('POST', '/api/xp/tick', { profileId, game: game.id }).catch(() => {});
  await checkLevelUp().catch(() => {});
}

// Pop-up en bas à droite quand le joueur passe un niveau (même en pleine partie)
async function checkLevelUp(state) {
  const { profileId, seenLevel, seenLevelPoints } = settings.get();
  if (!profileId) return;
  const me = (state && state.profiles.find((p) => p.id === profileId)) || await api('GET', `/api/profiles/${encodeURIComponent(profileId)}`);
  if (typeof seenLevel !== 'number' || me.level <= seenLevel) {
    if (me.level !== seenLevel) settings.set({ seenLevel: me.level, seenLevelPoints: me.levelPoints });
    return;
  }
  settings.set({ seenLevel: me.level, seenLevelPoints: me.levelPoints });
  queuePopup({
    theme: 'level',
    kicker: 'NIVEAU SUPÉRIEUR',
    icon: '⬆️',
    name: `Niveau ${me.level} !`,
    subtitle: `+${me.levelPoints - (seenLevelPoints || 0)} pts ajoutés à ton compteur`,
    description: `Prochain niveau dans ${me.xpForNext - me.xpInLevel} XP (+${me.nextLevelPoints} pts)`,
  });
}

// Notification Windows quand le joueur reçoit un trophée alors que le launcher n'est pas au premier plan
// (quand il l'est, c'est le site qui affiche l'animation plein écran)
async function checkNewTrophies(state) {
  const { profileId, seenAwards } = settings.get();
  if (!profileId) return;
  const { trophies, awards } = state;
  const mine = awards.filter((a) => a.profileId === profileId);
  const fresh = mine.filter((a) => !seenAwards.includes(a.id));
  if (!fresh.length) return;
  settings.set({ seenAwards: mine.map((a) => a.id) });
  for (const a of fresh) {
    const t = trophies.find((t) => t.id === a.trophyId);
    if (!t) continue;
    if (Notification.isSupported() && !(win && win.isFocused())) {
      new Notification({ title: `${t.icon} Trophée débloqué : ${t.name}`, body: `${t.description} (+${t.points} pts)` }).show();
    }
  }
}

const winState = () => ({ maximized: !!win && !win.isDestroyed() && win.isMaximized(), focused: !!win && !win.isDestroyed() && win.isFocused() });

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0614',
    title: 'LAN STDID',
    frame: false, // barre de titre maison (néon), dessinée par preload.js
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  showConnectPage();
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // Barre de titre maison : on lui signale si la fenêtre est agrandie et si elle a le focus
  const sendWinState = () => send('win-state', winState());
  for (const ev of ['maximize', 'unmaximize', 'focus', 'blur', 'enter-full-screen', 'leave-full-screen']) win.on(ev, sendWinState);
  // Le titre de la fenêtre reste "LAN STDID" même quand le site change le sien
  win.on('page-title-updated', (e) => e.preventDefault());
  win.on('closed', () => { fly.close(); bsod.close(); happening.close(); soundbank.stop(); }); // sinon la mouche / l'écran bleu garderaient le launcher ouvert
  // Serveur injoignable pendant le chargement du site : retour à l'écran de connexion
  win.webContents.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (isMainFrame && url.startsWith('http')) showConnectPage({ error: 'Serveur de la LAN injoignable' });
  });
}

// Écran de connexion local (avant de trouver le serveur)
function showConnectPage(query = {}) {
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query });
}

// Une fois connecté, la fenêtre affiche le site de la LAN servi par le serveur :
// même interface que dans le navigateur, avec en plus les fonctions du launcher (window.lan)
function showServerSite() {
  win.loadURL(serverUrl + '/');
}

function allowedSender(frame) {
  const url = (frame && frame.url) || '';
  return url.startsWith('file://') || (serverUrl && url.startsWith(serverUrl + '/'));
}

function handle(channel, fn) {
  // Les erreurs sont renvoyées proprement au renderer au lieu d'être des exceptions IPC
  ipcMain.handle(channel, async (e, ...args) => {
    if (!allowedSender(e.senderFrame)) return { ok: false, error: 'Origine non autorisée' };
    try { return { ok: true, data: await fn(...args) }; }
    catch (err) { return { ok: false, error: err.message, status: err.status }; }
  });
}

app.whenReady().then(() => {
  keyboard.resume(); // gage QWERTY interrompu (launcher fermé ou planté) : on reprend son minuteur
  playtime.start((sample) => onPlaySample(sample).catch(() => {})); // temps de jeu pour l'XP
  wallpaper.resume(); // gage « Fond d'écran piégé » interrompu : on reprend son minuteur
  mouse.resume(); slowMouse.resume(); flip.resume(); mic.resume(); // pareil pour la souris inversée / lente, l'écran à l'envers, le micro coupé
  installer = new Installer(path.join(app.getPath('userData'), 'installed.json'));
  installer.on('state', (state) => send('install-state', state));

  handle('connect', async (url) => {
    const r = await connect(url);
    if (r.ok) setTimeout(showServerSite, 400); // laisse l'écran afficher "connecté" un instant
    return r;
  });
  handle('change-server', () => {
    clearInterval(pollTimer);
    happening.close();
    serverUrl = null;
    showConnectPage({ manual: '1' });
  });
  handle('settings', () => settings.get());
  // Boutons de la barre de titre maison (preload.js)
  handle('win-minimize', () => win.minimize());
  handle('win-toggle-maximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
  handle('win-close', () => win.close());
  handle('win-state', () => winState());
  handle('api', (method, urlPath, body) => api(method, urlPath, body));
  // Le site indique quel profil est utilisé ; les trophées et gages déjà reçus ne déclenchent pas de notification
  handle('set-profile', async (profileId) => {
    if (settings.get().profileId === profileId) return;
    const [{ awards }, { inflictions }, me] = await Promise.all([
      api('GET', '/api/trophies'), api('GET', '/api/forfeits'), api('GET', `/api/profiles/${encodeURIComponent(profileId)}`),
    ]);
    settings.set({
      profileId,
      seenAwards: awards.filter((a) => a.profileId === profileId).map((a) => a.id),
      seenForfeits: inflictions.filter((i) => i.toId === profileId).map((i) => i.id),
      seenLevel: me.level,
      seenLevelPoints: me.levelPoints,
    });
  });
  handle('set-orga-key', (key) => { settings.set({ orgaKey: String(key || '') }); return poll(); });
  handle('install-state', () => installer.state);
  handle('install', (id) => installer.install(id));
  handle('launch', (id) => installer.launch(id));
  handle('patch', (id) => installer.patch(id));
  handle('open-folder', (id) => { const dir = installer.folder(id); if (dir) shell.openPath(dir); });
  handle('refresh', () => poll());
  handle('choose-install-dir', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Dossier des jeux', properties: ['openDirectory', 'createDirectory'], defaultPath: settings.get().installDir });
    if (r.canceled || !r.filePaths[0]) return settings.get().installDir;
    settings.set({ installDir: r.filePaths[0] });
    return r.filePaths[0];
  });

  createWindow();
});

app.on('window-all-closed', () => app.quit());

// Gages en cours (QWERTY, fond d'écran, souris, écran, micro) : on remet tout comme avant de quitter
let restoring = false;
app.on('before-quit', (e) => {
  clicks.stop(); // gage « Clic clic pan pan » : on coupe les sons
  ghost.stop();  // gage « Notif fantôme »
  soundbank.stop(); // gage « Boîte à memes »
  fly.close();   // gage « La mouche »
  bsod.close();  // gage « Écran bleu »
  happening.close(); // ASMR du perdant d'un happening
  playtime.stop();
  const effects = [keyboard, wallpaper, mouse, slowMouse, flip, mic];
  if (restoring || !effects.some((m) => m.active())) return;
  e.preventDefault();
  restoring = true;
  Promise.allSettled(effects.map((m) => m.restore())).finally(() => app.quit());
});
