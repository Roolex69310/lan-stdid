// Happenings (server/happening.js) côté launcher :
// - annonce en énorme au milieu de tous les écrans, par-dessus le jeu (fenêtres transparentes, non cliquables,
//   qui ne volent pas le focus), à l'heure donnée par le serveur : tous les joueurs la voient en même temps ;
// - ASMR du perdant : fenêtre cachée qui joue le son en boucle jusqu'à ce que l'orga le coupe.
// Les pages (happening.html, asmr.html) sont servies par le serveur : leur look et leurs sons changent sans
// mettre à jour le launcher. Comme les autres fenêtres, rien par-dessus un jeu en plein écran exclusif.
const { BrowserWindow, screen } = require('electron');
const settings = require('./settings');

const timers = new Map(); // clé d'annonce → minuteur jusqu'à son heure
let asmrWin = null;
let asmrTimer = null;

function markSeen(key) {
  const seen = settings.get().seenHappenings || [];
  if (!seen.includes(key)) settings.set({ seenHappenings: [...seen, key].slice(-40) });
}

// Une fenêtre par écran ; le son n'est joué que dans celle de l'écran principal
function show(serverUrl, a, profileId) {
  const primary = screen.getPrimaryDisplay().id;
  const wins = [];
  for (const display of screen.getAllDisplays()) {
    const w = new BrowserWindow({
      ...display.bounds, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false, alwaysOnTop: true,
      webPreferences: { contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
    });
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    w.setIgnoreMouseEvents(true);
    const url = new URL('/happening.html', serverUrl);
    url.searchParams.set('d', JSON.stringify(a));
    url.searchParams.set('me', profileId || '');
    url.searchParams.set('sound', display.id === primary ? '1' : '0');
    w.loadURL(url.toString());
    w.once('ready-to-show', () => !w.isDestroyed() && w.showInactive());
    wins.push(w);
  }
  setTimeout(() => { for (const w of wins) if (!w.isDestroyed()) w.close(); }, (a.duration || 9000) + 1500);
}

function startAsmr(serverUrl) {
  if (asmrWin && !asmrWin.isDestroyed()) return;
  asmrWin = new BrowserWindow({
    show: false, skipTaskbar: true, focusable: false,
    webPreferences: { contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  asmrWin.loadURL(new URL('/asmr.html', serverUrl).toString());
  asmrWin.on('closed', () => { asmrWin = null; });
}

function stopAsmr() {
  clearTimeout(asmrTimer);
  asmrTimer = null;
  if (asmrWin && !asmrWin.isDestroyed()) asmrWin.close();
  asmrWin = null;
}

// Appelée à chaque interrogation du serveur (poll() de main.js) avec /api/state
// onFocus : le perdant d'un happening « roulette » doit choisir rouge ou noir dans le launcher
// (focus '*' : tout le monde, à la fin de la cinématique du dévoilement — server/reveal.js)
function check(state, serverUrl, onFocus) {
  const hp = state && state.happening;
  const { profileId } = settings.get();
  const offset = state && state.now ? state.now - Date.now() : 0;
  const now = () => Date.now() + offset; // heure du serveur
  if (!hp) { stopAsmr(); return; }
  const list = hp.announces || [];
  const keys = new Set(list.map((a) => a.key));
  for (const [key, t] of timers) if (!keys.has(key)) { clearTimeout(t); timers.delete(key); } // annulée par l'orga
  const seen = settings.get().seenHappenings || [];
  for (const a of list) {
    if (seen.includes(a.key) || timers.has(a.key) || now() > a.until) continue;
    if (a.skipTarget && a.target === profileId) { markSeen(a.key); continue; }
    timers.set(a.key, setTimeout(() => {
      timers.delete(a.key);
      markSeen(a.key);
      show(serverUrl, a, profileId);
      if (a.focus && (a.focus === '*' || a.focus === profileId) && onFocus) setTimeout(onFocus, (a.duration || 9000) - 2000);
    }, Math.max(0, a.revealAt - now())));
  }
  // ASMR : seulement chez le perdant, à partir de l'annonce
  const asmr = hp.asmr;
  if (!asmr || !profileId || asmr.profileId !== profileId) { stopAsmr(); return; }
  const wait = asmr.startAt - now();
  if (wait <= 0) startAsmr(serverUrl);
  else if (!asmrTimer && !asmrWin) asmrTimer = setTimeout(() => { asmrTimer = null; startAsmr(serverUrl); }, wait);
}

function close() {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  stopAsmr();
}

module.exports = { check, close };
