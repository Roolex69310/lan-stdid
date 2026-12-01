// Détection des jeux Steam installés sur ce PC
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

let steamPath;

function getSteamPath() {
  if (steamPath !== undefined) return Promise.resolve(steamPath);
  return new Promise((resolve) => {
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true }, (err, out) => {
      const m = /SteamPath\s+REG_SZ\s+(.+)/.exec(out || '');
      steamPath = m ? path.normalize(m[1].trim()) : null;
      resolve(steamPath);
    });
  });
}

async function libraries() {
  const root = await getSteamPath();
  if (!root) return null;
  const libs = new Set([root]);
  try {
    const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.normalize(m[1].replace(/\\\\/g, '\\')));
  } catch {}
  return [...libs];
}

// 'installed' | 'downloading' | 'missing' | 'no-steam'
async function status(appId) {
  const libs = await libraries();
  if (!libs) return 'no-steam';
  for (const lib of libs) {
    try {
      const acf = fs.readFileSync(path.join(lib, 'steamapps', `appmanifest_${appId}.acf`), 'utf8');
      const flags = Number((/"StateFlags"\s+"(\d+)"/.exec(acf) || [])[1] || 0);
      return flags & 4 ? 'installed' : 'downloading';
    } catch {}
  }
  return 'missing';
}

module.exports = { status };
