const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (!r.ok) {
    const err = new Error(r.error);
    err.status = r.status;
    throw err;
  }
  return r.data;
}

// API du launcher, disponible pour l'écran de connexion et pour le site de la LAN
// (le site détecte window.lan et active alors l'installation automatique des jeux)
contextBridge.exposeInMainWorld('lan', {
  isLauncher: true,
  connect: (url) => call('connect', url),
  changeServer: () => call('change-server'),
  settings: () => call('settings'),
  setProfile: (id) => call('set-profile', id),
  installState: () => call('install-state'),
  install: (id) => call('install', id),
  launch: (id) => call('launch', id),
  openFolder: (id) => call('open-folder', id),
  refresh: () => call('refresh'),
  chooseInstallDir: () => call('choose-install-dir'),
  on: (channel, fn) => {
    if (!['install-state', 'online', 'playing'].includes(channel)) return;
    ipcRenderer.on(channel, (e, payload) => fn(payload));
  },
});
