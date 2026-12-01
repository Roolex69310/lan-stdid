// Réglages locaux du joueur (serveur, id de profil, dossier d'installation)
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

let data = null;
const file = () => path.join(app.getPath('userData'), 'settings.json');

function get() {
  if (!data) {
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch {}
    data = { installDir: path.join(app.getPath('home'), 'LanGames'), seenAwards: [], ...saved };
  }
  return data;
}

function set(patch) {
  data = { ...get(), ...patch };
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(data, null, 2));
  return data;
}

module.exports = { get, set };
