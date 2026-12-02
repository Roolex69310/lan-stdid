// Gage « Fond d'écran piégé » : le fond d'écran Windows devient l'image choisie par le bourreau pendant 1 h,
// puis l'ancien revient. L'ancien fond est d'abord copié (Windows écrase son cache « TranscodedWallpaper »
// quand on change de fond, on ne pourrait donc pas le retrouver sinon).
// Si le launcher est fermé entre-temps, le fond d'origine est remis avant de quitter (ou au démarrage suivant).
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const settings = require('./settings');

const DURATION_MS = 60 * 60000;

const TYPES = `
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Wp {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint a, uint p, StringBuilder s, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint a, uint p, string s, uint f);
  public static string Get() { var sb = new StringBuilder(520); SystemParametersInfo(0x73, 520, sb, 0); return sb.ToString(); }
  public static bool Set(string file) { return SystemParametersInfo(0x14, 0, file, 3); }
}
'@
`;

const psString = (s) => `'${String(s).replace(/'/g, "''")}'`;

function ps(script) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    const encoded = Buffer.from(TYPES + script, 'utf16le').toString('base64');
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 30000 }, (err, out) => resolve(err ? null : String(out).trim()));
  });
}

const dir = () => path.join(app.getPath('userData'), 'wallpaper');
let timer = null;

function schedule() {
  clearTimeout(timer);
  const w = settings.get().wallpaper;
  if (w) timer = setTimeout(restore, Math.max(0, w.until - Date.now()));
}

// imageUrl : adresse de l'image sur le serveur de la LAN
async function apply(imageUrl) {
  if (process.platform !== 'win32') return;
  fs.mkdirSync(dir(), { recursive: true });
  const res = await fetch(imageUrl, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return;
  const ext = (path.extname(new URL(imageUrl).pathname) || '.jpg').replace(/[^.\w]/g, '');
  const file = path.join(dir(), `gage-${Date.now()}${ext}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));

  let w = settings.get().wallpaper;
  if (!w) {
    // Sauvegarde du fond actuel (s'il y en a un : un fond uni n'a pas de fichier)
    const current = (await ps('[Wp]::Get()')) || '';
    let backup = '';
    try {
      if (current && fs.existsSync(current)) {
        backup = path.join(dir(), `origine${path.extname(current) || '.jpg'}`);
        fs.copyFileSync(current, backup);
      }
    } catch { backup = ''; }
    w = { backup };
  }
  settings.set({ wallpaper: { ...w, current: file, until: Date.now() + DURATION_MS } });
  await ps(`[void][Wp]::Set(${psString(file)})`);
  schedule();
}

async function restore() {
  clearTimeout(timer);
  const w = settings.get().wallpaper;
  if (!w) return;
  settings.set({ wallpaper: null });
  await ps(`[void][Wp]::Set(${psString(w.backup || '')})`); // chaîne vide = fond uni d'origine
}

const active = () => !!settings.get().wallpaper;

module.exports = { apply, restore, resume: schedule, active };
