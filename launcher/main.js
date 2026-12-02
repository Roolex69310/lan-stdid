const { app, BrowserWindow, ipcMain, shell, dialog, Notification, screen } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const settings = require('./src/settings');
const { discoverServer } = require('./src/discovery');
const Installer = require('./src/installer');
const keyboard = require('./src/keyboard');
const clicks = require('./src/clicks');

const POLL_MS = 15000;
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
  const res = await fetch(serverUrl + urlPath, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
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

async function tryServer(url) {
  url = url.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(url)) url = 'http://' + url;
  if (!/:\d+$/.test(url)) url += ':8765';
  const res = await fetch(url + '/api/info', { signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error('Réponse inattendue');
  const info = await res.json();
  return { url, name: info.name };
}

// Connexion : adresse donnée > dernière adresse connue > recherche automatique sur le réseau
async function connect(manualUrl) {
  const candidates = [];
  if (manualUrl) candidates.push(manualUrl);
  else if (settings.get().serverUrl) candidates.push(settings.get().serverUrl);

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

async function poll() {
  try {
    const games = await api('GET', '/api/games');
    lastGames = games;
    send('games', games);
    await installer.sync({ serverUrl, installDir: settings.get().installDir, games });
    send('online', true);
  } catch {
    send('online', false);
  }
  await checkNewTrophies().catch(() => {});
  await checkNewForfeits().catch(() => {});
}

// Gage reçu : pop-up en bas à droite de l'écran, au-dessus de tout (même d'un jeu en plein écran fenêtré),
// pour que le joueur le voie en pleine partie. Le site affiche en plus l'animation plein écran dans le launcher.
async function checkNewForfeits() {
  const { profileId, seenForfeits } = settings.get();
  if (!profileId) return;
  const [{ inflictions }, profiles] = await Promise.all([api('GET', '/api/forfeits'), api('GET', '/api/profiles')]);
  const mine = inflictions.filter((i) => i.toId === profileId);
  // Première fois (mise à jour du launcher) : pas de pop-up pour les anciens gages
  if (!Array.isArray(seenForfeits)) return settings.set({ seenForfeits: mine.map((i) => i.id) });
  const fresh = mine.filter((i) => !seenForfeits.includes(i.id));
  if (!fresh.length) return;
  settings.set({ seenForfeits: mine.map((i) => i.id) });
  for (const inf of fresh) {
    const from = profiles.find((p) => p.id === inf.fromId);
    queuePopup({
      icon: inf.icon, name: inf.name, description: inf.description,
      from: from ? from.name : '???',
      avatar: from && from.avatar ? serverUrl + from.avatar : '',
      countdown: inf.action === 'close-game' ? CLOSE_GAME_DELAY : 0,
    });
    if (inf.action === 'qwerty') keyboard.qwertyOn().catch(() => {});
    if (inf.action === 'fart-clicks') clicks.start();
  }
}

// ---------- Gage « Alt+F4 » : fermeture des jeux de la LAN ----------
// Seuls les programmes des jeux de la LAN sont fermés (champ « process » de games.json, et l'exe des jeux LAN) :
// jamais la fenêtre au premier plan, qui pourrait être Discord, un navigateur, un document…
const CLOSE_GAME_DELAY = 5; // secondes de compte à rebours affiché dans la pop-up

function gameProcesses() {
  const names = new Set();
  for (const g of lastGames) {
    for (const name of [].concat(g.process || [])) names.add(name);
    if (g.type === 'lan' && g.exe) names.add(path.basename(g.exe));
  }
  return [...names].filter((n) => /^[\w .()+-]+\.exe$/i.test(n));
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

// Notification Windows quand le joueur reçoit un trophée alors que le launcher n'est pas au premier plan
// (quand il l'est, c'est le site qui affiche l'animation plein écran)
async function checkNewTrophies() {
  const { profileId, seenAwards } = settings.get();
  if (!profileId) return;
  const { trophies, awards } = await api('GET', '/api/trophies');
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

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0614',
    title: 'LAN STDID',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  showConnectPage();
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // Le titre de la fenêtre reste "LAN STDID" même quand le site change le sien
  win.on('page-title-updated', (e) => e.preventDefault());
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
  installer = new Installer(path.join(app.getPath('userData'), 'installed.json'));
  installer.on('state', (state) => send('install-state', state));

  handle('connect', async (url) => {
    const r = await connect(url);
    if (r.ok) setTimeout(showServerSite, 400); // laisse l'écran afficher "connecté" un instant
    return r;
  });
  handle('change-server', () => {
    clearInterval(pollTimer);
    serverUrl = null;
    showConnectPage({ manual: '1' });
  });
  handle('settings', () => settings.get());
  handle('api', (method, urlPath, body) => api(method, urlPath, body));
  // Le site indique quel profil est utilisé ; les trophées et gages déjà reçus ne déclenchent pas de notification
  handle('set-profile', async (profileId) => {
    if (settings.get().profileId === profileId) return;
    const [{ awards }, { inflictions }] = await Promise.all([api('GET', '/api/trophies'), api('GET', '/api/forfeits')]);
    settings.set({
      profileId,
      seenAwards: awards.filter((a) => a.profileId === profileId).map((a) => a.id),
      seenForfeits: inflictions.filter((i) => i.toId === profileId).map((i) => i.id),
    });
  });
  handle('install-state', () => installer.state);
  handle('install', (id) => installer.install(id));
  handle('launch', (id) => installer.launch(id));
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

// Gage « QWERTY surprise » en cours : on remet le clavier d'origine avant de quitter
let restoringKeyboard = false;
app.on('before-quit', (e) => {
  clicks.stop(); // gage « Clic clic pan pan » : on coupe les sons
  if (restoringKeyboard || !keyboard.active()) return;
  e.preventDefault();
  restoringKeyboard = true;
  keyboard.restore().finally(() => app.quit());
});
