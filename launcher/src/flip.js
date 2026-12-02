// Gage « Écran à l'envers » : l'écran principal pivote de 180° pendant 30 secondes.
// ChangeDisplaySettingsEx sans CDS_UPDATEREGISTRY : rien n'est enregistré, un redémarrage du PC
// remet aussi l'écran dans le bon sens. Un jeu en plein écran exclusif peut se réduire pendant la rotation.
const { ps, timedEffect } = require('./effect');

const DURATION_MS = 30000;

const TYPES = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
public struct DEVMODE {
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
  public short dmSpecVersion; public short dmDriverVersion; public short dmSize; public short dmDriverExtra;
  public int dmFields; public int dmPositionX; public int dmPositionY; public int dmDisplayOrientation; public int dmDisplayFixedOutput;
  public short dmColor; public short dmDuplex; public short dmYResolution; public short dmTTOption; public short dmCollate;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
  public short dmLogPixels; public int dmBitsPerPel; public int dmPelsWidth; public int dmPelsHeight;
  public int dmDisplayFlags; public int dmDisplayFrequency; public int dmICMMethod; public int dmICMIntent; public int dmMediaType;
  public int dmDitherType; public int dmReserved1; public int dmReserved2; public int dmPanningWidth; public int dmPanningHeight;
}
public static class Disp {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string dev, int mode, ref DEVMODE dm);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string dev, ref DEVMODE dm, IntPtr hwnd, int flags, IntPtr param);
  static bool Current(out DEVMODE dm) {
    dm = new DEVMODE(); dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    return EnumDisplaySettings(null, -1, ref dm); // -1 = ENUM_CURRENT_SETTINGS, null = écran principal
  }
  // Orientation actuelle : 0 = normal, 1 = 90°, 2 = 180°, 3 = 270° ; -1 = inconnue
  public static int Get() { DEVMODE dm; return Current(out dm) ? dm.dmDisplayOrientation : -1; }
  // Renvoie 0 si c'est bon (DISP_CHANGE_SUCCESSFUL)
  public static int Set(int o) {
    DEVMODE dm; if (!Current(out dm)) return -1;
    if ((dm.dmDisplayOrientation % 2) != (o % 2)) { int w = dm.dmPelsWidth; dm.dmPelsWidth = dm.dmPelsHeight; dm.dmPelsHeight = w; }
    dm.dmDisplayOrientation = o;
    dm.dmFields |= 0x80; // DM_DISPLAYORIENTATION
    return ChangeDisplaySettingsEx(null, ref dm, IntPtr.Zero, 0, IntPtr.Zero);
  }
}
'@
`;

const turned = (o) => (o + 2) % 4; // demi-tour, quel que soit le sens de départ (écran en portrait compris)

module.exports = timedEffect({
  key: 'screenFlip',
  ms: DURATION_MS,
  async apply(orig) {
    if (orig !== undefined) { await ps(TYPES, `[void][Disp]::Set(${turned(orig)})`); return orig; }
    const m = /^(\d) (-?\d+)$/.exec((await ps(TYPES, `$o = [Disp]::Get()
if ($o -lt 0) { Write-Output "x"; exit }
Write-Output "$o $([Disp]::Set(($o + 2) % 4))"`)) || '');
    return m && m[2] === '0' ? Number(m[1]) : null;
  },
  undo: (orig) => ps(TYPES, `[void][Disp]::Set(${Number(orig) || 0})`),
});
