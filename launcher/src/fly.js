// Gage « La mouche » : une mouche se balade sur l'écran pendant 5 minutes (marche, se frotte les pattes,
// s'envole en bourdonnant). Fenêtre transparente plein écran, au-dessus de tout, qui laisse passer les clics :
// impossible de l'écraser. Un 2e gage pendant le 1er ajoute une mouche et relance les 5 minutes.
// Comme le « Message en pleine face », elle n'apparaît pas par-dessus un jeu en plein écran exclusif.
const { BrowserWindow, screen } = require('electron');
const path = require('path');

const DURATION_MS = 5 * 60000;
const LEAVE_MS = 1500; // les mouches s'envolent hors de l'écran avant la fermeture

let win = null;
let timer = null;

function start() {
  clearTimeout(timer);
  timer = setTimeout(stop, DURATION_MS);
  if (win && !win.isDestroyed()) {
    win.webContents.executeJavaScript('addFly()').catch(() => {});
    return;
  }
  const { bounds } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); // l'écran où l'on joue
  win = new BrowserWindow({
    ...bounds, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false, alwaysOnTop: true,
    webPreferences: { contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'fly.html'));
  win.once('ready-to-show', () => win && !win.isDestroyed() && win.showInactive());
  win.on('closed', () => { win = null; });
}

// Fin du gage : les mouches s'en vont, puis la fenêtre se ferme
function stop() {
  clearTimeout(timer);
  const w = win;
  if (!w || w.isDestroyed()) return;
  w.webContents.executeJavaScript('leave()').catch(() => {});
  setTimeout(() => { if (!w.isDestroyed()) w.close(); }, LEAVE_MS);
}

// Fermeture immédiate (le launcher quitte)
function close() {
  clearTimeout(timer);
  if (win && !win.isDestroyed()) win.close();
}

module.exports = { start, stop, close, DURATION_MS };
