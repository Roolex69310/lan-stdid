// Gage « Clic clic pan pan » : pendant 2 minutes, chaque clic (gauche ou droit) joue un prout (prout*.wav, au hasard s'il y en a plusieurs).
// Un petit PowerShell en arrière-plan lit l'état des boutons de la souris (GetAsyncKeyState) :
// il observe seulement, sans bloquer ni modifier les clics (comme le push-to-talk de Discord),
// donc le jeu reçoit ses clics normalement et l'anti-triche n'a rien à redire.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

const DURATION_S = 120;
const MIN_GAP_MS = 150; // au plus un son toutes les 0,15 s (sinon bouillie sonore en tir automatique)

// Sons livrés à côté de l'appli (extraResources) : un fichier dans l'archive asar serait illisible par PowerShell
function soundFiles() {
  const dir = app.isPackaged
    ? path.join(process.resourcesPath, 'sounds')
    : path.join(__dirname, '..', 'assets', 'sounds');
  try {
    return fs.readdirSync(dir).filter((f) => /^prout.*\.wav$/i.test(f)).map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}

const psString = (s) => `'${String(s).replace(/'/g, "''")}'`;

function script(files) {
  return `
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class Mouse { [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k); }
'@
$players = @(${files.map(psString).join(', ')}) | ForEach-Object { $p = New-Object System.Media.SoundPlayer $_; $p.Load(); $p }
$end = (Get-Date).AddSeconds(${DURATION_S})
$down = @{ 1 = $false; 2 = $false }   # 1 = clic gauche, 2 = clic droit
$last = [DateTime]::MinValue
while ((Get-Date) -lt $end) {
  foreach ($k in 1, 2) {
    $pressed = ([Mouse]::GetAsyncKeyState($k) -band 0x8000) -ne 0
    if ($pressed -and -not $down[$k] -and ((Get-Date) - $last).TotalMilliseconds -ge ${MIN_GAP_MS}) {
      ($players | Get-Random).Play()
      $last = Get-Date
    }
    $down[$k] = $pressed
  }
  Start-Sleep -Milliseconds 10
}
`;
}

let child = null;

// Lance le gage (un nouveau gage pendant le premier repart pour 2 minutes)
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

module.exports = { start, stop, DURATION_S };
