// Gage « Boîte à memes » : pendant 45 secondes, des sons pris au hasard dans la banque du serveur
// (server/web/sons/banque/) s'enchaînent dans le casque du joueur. Fenêtre cachée qui charge soundbank.html
// depuis le serveur : on ajoute ou retire des sons sans mettre à jour le launcher (mp3, wav, ogg…).
const { BrowserWindow } = require('electron');

const DURATION_S = 45;
let win = null;
let timer = null;

// Un nouveau gage pendant le premier repart pour 45 secondes
function start(serverUrl) {
  if (!serverUrl) return;
  stop();
  const w = new BrowserWindow({
    show: false, skipTaskbar: true, focusable: false,
    webPreferences: { contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  const url = new URL('/soundbank.html', serverUrl);
  url.searchParams.set('s', String(DURATION_S));
  w.loadURL(url.toString());
  w.on('closed', () => { if (win === w) win = null; });
  win = w;
  timer = setTimeout(stop, (DURATION_S + 2) * 1000); // la page s'arrête d'elle-même, on ferme par sécurité
}

function stop() {
  clearTimeout(timer);
  timer = null;
  if (win && !win.isDestroyed()) win.close();
  win = null;
}

module.exports = { start, stop };
