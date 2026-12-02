// Gage « QWERTY surprise » : passe le clavier en QWERTY (US) pendant quelques minutes, puis remet
// la disposition d'origine. Uniquement via l'API Windows de changement de disposition (comme Win+Espace) :
// aucune interception des touches, donc rien que l'anti-triche d'un jeu puisse détecter.
const { execFile } = require('child_process');
const settings = require('./settings');

const QWERTY_MINUTES = 5;
const US_LAYOUT = '00000409';
const WM_INPUTLANGCHANGEREQUEST = '0x50';
const HWND_BROADCAST = '0xffff';

// Fonctions de user32.dll appelées depuis PowerShell (pas de module natif à compiler)
const TYPES = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Kb {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern IntPtr GetKeyboardLayout(uint t);
  [DllImport("user32.dll")] public static extern int GetKeyboardLayoutList(int n, IntPtr[] l);
  [DllImport("user32.dll")] public static extern IntPtr LoadKeyboardLayout(string id, uint f);
  [DllImport("user32.dll")] public static extern bool UnloadKeyboardLayout(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
'@
function Set-Layout($hkl) {
  # Toutes les fenêtres, puis la fenêtre au premier plan (le jeu) pour être sûr
  [void][Kb]::PostMessage([IntPtr]${HWND_BROADCAST}, ${WM_INPUTLANGCHANGEREQUEST}, [IntPtr]::Zero, $hkl)
  [void][Kb]::PostMessage([Kb]::GetForegroundWindow(), ${WM_INPUTLANGCHANGEREQUEST}, [IntPtr]::Zero, $hkl)
}
`;

// Retient la disposition actuelle, charge le QWERTY US et l'active partout.
// Affiche : "<disposition d'origine> <QWERTY US> <True|False : le QWERTY était déjà installé>"
const ON = `
$fg = [Kb]::GetForegroundWindow()
$cur = [Kb]::GetKeyboardLayout([Kb]::GetWindowThreadProcessId($fg, [IntPtr]::Zero))
$n = [Kb]::GetKeyboardLayoutList(0, $null)
$list = New-Object IntPtr[] $n
[void][Kb]::GetKeyboardLayoutList($n, $list)
$us = [Kb]::LoadKeyboardLayout('${US_LAYOUT}', 1)
$had = $list -contains $us
Set-Layout $us
Write-Output "$($cur.ToInt64()) $($us.ToInt64()) $had"
`;

const num = (v) => String(v).replace(/[^\d-]/g, '') || '0';

function ps(script) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    // -EncodedCommand (UTF-16LE en base64) : aucun souci d'échappement des guillemets sur la ligne de commande
    const encoded = Buffer.from(TYPES + script, 'utf16le').toString('base64');
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 30000 }, (err, out) => resolve(err ? null : String(out).trim()));
  });
}

let timer = null;

function schedule() {
  clearTimeout(timer);
  const q = settings.get().qwerty;
  if (q) timer = setTimeout(restore, Math.max(0, q.until - Date.now()));
}

// Active le gage (ou le prolonge s'il est déjà en cours, sans perdre la disposition d'origine)
async function qwertyOn() {
  const until = Date.now() + QWERTY_MINUTES * 60000;
  const q = settings.get().qwerty;
  if (q) {
    settings.set({ qwerty: { ...q, until } });
    await ps(`Set-Layout ([IntPtr][long]${num(q.us)})`); // au cas où la victime aurait fait Win+Espace
  } else {
    const m = /^(-?\d+) (-?\d+) (True|False)$/.exec((await ps(ON)) || '');
    if (!m || m[2] === '0') return;
    settings.set({ qwerty: { cur: m[1], us: m[2], had: m[3] === 'True', until } });
  }
  schedule();
}

// Remet la disposition d'origine (et retire le QWERTY s'il n'était pas installé avant)
async function restore() {
  clearTimeout(timer);
  const q = settings.get().qwerty;
  if (!q) return;
  settings.set({ qwerty: null });
  await ps(`
Set-Layout ([IntPtr][long]${num(q.cur)})
Start-Sleep -Milliseconds 500
if (-not $${q.had ? 'true' : 'false'}) { [void][Kb]::UnloadKeyboardLayout([IntPtr][long]${num(q.us)}) }
`);
}

// Au démarrage du launcher : si un gage était en cours (launcher fermé ou planté), on reprend le minuteur
// (ou on rétablit tout de suite si les 5 minutes sont passées)
function resume() {
  schedule();
}

const active = () => !!settings.get().qwerty;

module.exports = { qwertyOn, restore, resume, active, QWERTY_MINUTES };
