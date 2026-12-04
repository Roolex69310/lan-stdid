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

// =========================================================
// Barre de titre maison (la fenêtre est sans cadre Windows : frame: false dans main.js)
// Injectée ici, dans le preload : elle apparaît sur l'écran de connexion comme sur le site de la LAN,
// quelle que soit la version du site. Zone « drag » pour déplacer la fenêtre (double-clic = agrandir),
// boutons réduire / agrandir / fermer au style néon du launcher.
// =========================================================
const BAR_H = 34;
const ICONS = {
  min: '<svg viewBox="0 0 12 12"><path d="M1.5 6.5h9"/></svg>',
  max: '<svg viewBox="0 0 12 12"><rect x="1.5" y="1.5" width="9" height="9" rx="1"/></svg>',
  restore: '<svg viewBox="0 0 12 12"><rect x="1.5" y="3.5" width="7" height="7" rx="1"/><path d="M3.5 3.5V1.5h7v7h-2"/></svg>',
  close: '<svg viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8"/></svg>',
};
const LOGO_SVG = `<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="4">
  <g stroke="#b98cff"><path d="M5 58H59M9 58V26H23V58M8 26L16 9L24 26M41 58V26H55V58M40 26L48 9L56 26M23 36L32 26L41 36"/></g>
  <g stroke="#ff4fd8"><path d="M16 9V3M13.5 5.5H18.5M48 9V3M45.5 5.5H50.5M28 58V50a4 4 0 0 1 8 0V58"/></g></svg>`;
const BAR_CSS = `
html.lan-frame { --lan-bar: ${BAR_H}px; }
html.lan-frame body { padding-top: ${BAR_H}px !important; box-sizing: border-box; }
#lan-titlebar { position: fixed; top: 0; left: 0; right: 0; height: ${BAR_H}px; z-index: 2147483647; display: flex; align-items: stretch;
  background: linear-gradient(180deg, #170b2c, #0b0614); -webkit-app-region: drag; user-select: none;
  font: 700 12px "Chakra Petch", Bahnschrift, "Arial Narrow", system-ui, sans-serif; color: #f4eeff; letter-spacing: .16em; }
#lan-titlebar::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; pointer-events: none;
  background: linear-gradient(90deg, transparent, #b98cff 20%, #ff4fd8 50%, #b98cff 80%, transparent);
  background-size: 200% 100%; box-shadow: 0 0 8px rgba(255, 79, 216, .6); animation: lan-bar-shine 6s linear infinite; }
@keyframes lan-bar-shine { to { background-position: -200% 0; } }
#lan-titlebar .ltb-brand { display: flex; align-items: center; gap: 9px; padding: 0 14px; text-transform: uppercase; }
#lan-titlebar .ltb-brand svg { width: 20px; height: 20px; filter: drop-shadow(0 0 5px rgba(185, 140, 255, .8)); }
#lan-titlebar .ltb-brand b { color: #ff4fd8; font-weight: 700; }
#lan-titlebar .ltb-grow { flex: 1; }
#lan-titlebar button { -webkit-app-region: no-drag; width: 46px; border: 0; padding: 0; margin: 0; background: transparent; cursor: pointer;
  display: grid; place-items: center; transition: background .15s; outline: none; }
#lan-titlebar button svg { width: 12px; height: 12px; fill: none; stroke: #b98cff; stroke-width: 1.3; transition: stroke .15s, filter .15s; }
#lan-titlebar button:hover { background: rgba(185, 140, 255, .16); }
#lan-titlebar button:hover svg { stroke: #fff; filter: drop-shadow(0 0 4px #b98cff); }
#lan-titlebar button.ltb-close:hover { background: #ff3d6e; }
#lan-titlebar button.ltb-close:hover svg { stroke: #fff; filter: drop-shadow(0 0 4px #fff); }
#lan-titlebar button:active { filter: brightness(.85); }
#lan-titlebar.blur .ltb-brand, #lan-titlebar.blur button svg { opacity: .55; }
@media (prefers-reduced-motion: reduce) { #lan-titlebar::after { animation: none; } }`;

function injectTitlebar() {
  if (document.getElementById('lan-titlebar') || !document.body) return;
  document.documentElement.classList.add('lan-frame');
  const style = document.createElement('style');
  style.id = 'lan-titlebar-style';
  style.textContent = BAR_CSS;
  document.head.append(style);
  const bar = document.createElement('div');
  bar.id = 'lan-titlebar';
  bar.innerHTML = `<div class="ltb-brand">${LOGO_SVG}<span>LAN <b>STDID</b></span></div><div class="ltb-grow"></div>
    <button type="button" class="ltb-min" title="Réduire">${ICONS.min}</button>
    <button type="button" class="ltb-max" title="Agrandir">${ICONS.max}</button>
    <button type="button" class="ltb-close" title="Fermer">${ICONS.close}</button>`;
  document.body.append(bar);
  bar.querySelector('.ltb-min').addEventListener('click', () => ipcRenderer.invoke('win-minimize'));
  bar.querySelector('.ltb-max').addEventListener('click', () => ipcRenderer.invoke('win-toggle-maximize'));
  bar.querySelector('.ltb-close').addEventListener('click', () => ipcRenderer.invoke('win-close'));
  ipcRenderer.invoke('win-state').then((r) => r && r.ok && applyState(r.data)).catch(() => {});
}

// Agrandie → icône « restaurer » ; fenêtre inactive → barre un peu éteinte
function applyState({ maximized, focused }) {
  const bar = document.getElementById('lan-titlebar');
  if (!bar) return;
  const max = bar.querySelector('.ltb-max');
  max.innerHTML = maximized ? ICONS.restore : ICONS.max;
  max.title = maximized ? 'Restaurer' : 'Agrandir';
  bar.classList.toggle('blur', !focused);
}
ipcRenderer.on('win-state', (e, state) => applyState(state));

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectTitlebar);
else injectTitlebar();
