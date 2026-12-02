// Gage « Clic gauche ↔ droit » : les boutons de la souris sont inversés pendant 2 minutes.
// Même réglage que « Bouton principal : droit » de Windows (SwapMouseButton, non enregistré :
// un redémarrage du PC remet aussi tout en ordre). Aucune interception des clics.
// Les jeux qui lisent la souris en « raw input » (beaucoup de FPS) ne sont pas touchés.
const { ps, timedEffect } = require('./effect');

const DURATION_MS = 2 * 60000;
const SM_SWAPBUTTON = 23;

const TYPES = `
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class Ms {
  [DllImport("user32.dll")] public static extern bool SwapMouseButton(bool swap);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
}
'@
`;

const bool = (b) => (b ? '$true' : '$false');

module.exports = timedEffect({
  key: 'mouseSwap',
  ms: DURATION_MS,
  // orig = les boutons étaient-ils déjà inversés (gaucher) ? On fait l'inverse de l'état d'origine.
  async apply(orig) {
    if (orig !== undefined) { await ps(TYPES, `[void][Ms]::SwapMouseButton(${bool(!orig)})`); return orig; }
    const out = await ps(TYPES, `$o = [Ms]::GetSystemMetrics(${SM_SWAPBUTTON}) -ne 0
[void][Ms]::SwapMouseButton(-not $o)
Write-Output $o`);
    return out === 'True' ? true : out === 'False' ? false : null;
  },
  undo: (orig) => ps(TYPES, `[void][Ms]::SwapMouseButton(${bool(orig)})`),
});
