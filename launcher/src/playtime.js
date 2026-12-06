// Temps de jeu pour l'XP : un PowerShell tourne en arrière-plan et, une fois par minute, indique
// les programmes lancés, ceux qui ont été au premier plan pendant cette minute (fenêtre active, relevée
// toutes les 2 s) et depuis combien de secondes le joueur n'a rien touché (clavier, souris ou manette).
// Tout est en lecture seule (rien n'est injecté dans les jeux) : aucun risque avec les anti-triches.
const { spawn } = require('child_process');

const SAMPLE_S = 60;

const SCRIPT = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Activity {
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII i);
  [StructLayout(LayoutKind.Sequential)] struct XS { public uint packet; public ushort buttons; public byte lt; public byte rt; public short lx, ly, rx, ry; }
  [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint i, out XS s);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  // Programme de la fenêtre au premier plan (0 si aucune)
  public static uint ForegroundPid() {
    uint pid = 0;
    IntPtr h = GetForegroundWindow();
    if (h != IntPtr.Zero) GetWindowThreadProcessId(h, out pid);
    return pid;
  }
  static uint[] last = new uint[4];
  static DateTime lastPad = DateTime.MinValue;
  // Secondes depuis la dernière action clavier / souris
  public static double InputIdle() {
    var i = new LII(); i.cbSize = (uint)Marshal.SizeOf(i);
    if (!GetLastInputInfo(ref i)) return 0;
    return unchecked((uint)Environment.TickCount - i.dwTime) / 1000.0;
  }
  // Manettes : l'état change à chaque bouton / stick touché (GetLastInputInfo ne voit pas les manettes)
  public static void PollPads() {
    try {
      for (uint k = 0; k < 4; k++) {
        XS s;
        if (XInputGetState(k, out s) != 0) continue;
        if (last[k] != 0 && s.packet != last[k]) lastPad = DateTime.Now;
        last[k] = s.packet;
      }
    } catch { }
  }
  public static double PadIdle() { return lastPad == DateTime.MinValue ? 1e9 : (DateTime.Now - lastPad).TotalSeconds; }
}
'@
$n = 0
$fg = @{}
while ($true) {
  [Activity]::PollPads()
  $fpid = [Activity]::ForegroundPid()
  if ($fpid -ne 0) { try { $fg[(Get-Process -Id $fpid -ErrorAction Stop).ProcessName.ToLower()] = 1 } catch { } }
  if ($n % ${SAMPLE_S / 2} -eq 0) {
    $procs = @(Get-Process | ForEach-Object { $_.ProcessName.ToLower() } | Sort-Object -Unique)
    $idle = [Math]::Min([Activity]::InputIdle(), [Activity]::PadIdle())
    [Console]::Out.WriteLine((@{ procs = $procs; fg = @($fg.Keys); idle = [int]$idle } | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
    $fg = @{}
  }
  $n++
  Start-Sleep -Seconds 2
}
`;

let child = null;
let stopped = false;

// onSample({ procs: ['javaw', ...], fg: ['javaw', ...], idle: secondes }) est appelé environ une fois par minute
function start(onSample) {
  if (process.platform !== 'win32' || child) return;
  stopped = false;
  const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
  child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = '';
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      try { onSample(JSON.parse(line)); } catch {}
    }
  });
  let restarted = false;
  const restart = () => {
    if (restarted) return;
    restarted = true;
    child = null;
    if (!stopped) setTimeout(() => start(onSample), 30000); // relance si PowerShell s'arrête
  };
  child.on('exit', restart);
  child.on('error', restart);
}

function stop() {
  stopped = true;
  if (child) { child.kill(); child = null; }
}

module.exports = { start, stop };
