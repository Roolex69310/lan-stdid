// Gage « Écran bleu » : un faux plantage Windows (écran bleu « :( ») sur tous les écrans pendant 8 secondes.
// Gage silencieux : aucune pop-up « X t'inflige un gage » avant (main.js), la surprise est totale.
// Rien ne plante vraiment : fenêtres plein écran au-dessus de tout, qui laissent passer les clics et ne volent
// pas le focus (le jeu continue derrière). Comme la mouche, rien par-dessus un jeu en plein écran exclusif.
const { BrowserWindow, screen } = require('electron');
const path = require('path');

const DURATION_MS = 8000;
let wins = [];

function start() {
  if (wins.length) return; // déjà en cours
  for (const { bounds } of screen.getAllDisplays()) {
    const w = new BrowserWindow({
      ...bounds, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false, alwaysOnTop: true,
      backgroundColor: '#0078d7',
      webPreferences: { contextIsolation: true, sandbox: true },
    });
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    w.setIgnoreMouseEvents(true);
    w.loadFile(path.join(__dirname, '..', 'renderer', 'bsod.html'), { query: { ms: String(DURATION_MS) } });
    w.once('ready-to-show', () => !w.isDestroyed() && w.showInactive());
    wins.push(w);
  }
  setTimeout(close, DURATION_MS);
}

function close() {
  for (const w of wins) if (!w.isDestroyed()) w.close();
  wins = [];
}

module.exports = { start, close, DURATION_MS };
