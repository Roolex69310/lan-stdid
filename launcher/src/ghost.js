// Gage « Notif fantôme » : pendant 15 minutes, un faux son de notification se joue au hasard
// (toutes les 20 à 90 secondes) sur la sortie audio du joueur. Rien d'autre : pas de fenêtre, pas de texte.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

const DURATION_S = 15 * 60;

function soundFiles() {
  const dir = app.isPackaged ? path.join(process.resourcesPath, 'sounds') : path.join(__dirname, '..', 'assets', 'sounds');
  try {
    return fs.readdirSync(dir).filter((f) => /^notif.*\.wav$/i.test(f)).map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}

const psString = (s) => `'${String(s).replace(/'/g, "''")}'`;

const script = (files) => `
$players = @(${files.map(psString).join(', ')}) | ForEach-Object { $p = New-Object System.Media.SoundPlayer $_; $p.Load(); $p }
$end = (Get-Date).AddSeconds(${DURATION_S})
Start-Sleep -Seconds (Get-Random -Minimum 8 -Maximum 25)
while ((Get-Date) -lt $end) {
  ($players | Get-Random).PlaySync()
  Start-Sleep -Seconds (Get-Random -Minimum 20 -Maximum 91)
}
`;

let child = null;

// Un nouveau gage pendant le premier repart pour 15 minutes
function start() {
  if (process.platform !== 'win32') return;
  const files = soundFiles();
  if (!files.length) return;
  stop();
  const encoded = Buffer.from(script(files), 'utf16le').toString('base64');
  child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true, stdio: 'ignore' });
  child.on('exit', () => { child = null; });
  child.on('error', () => { child = null; });
}

function stop() {
  if (child) { child.kill(); child = null; }
}

module.exports = { start, stop };
