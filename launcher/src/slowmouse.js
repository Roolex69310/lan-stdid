// Gage « Souris au ralenti » : la vitesse du curseur est divisée par 4 pendant 2 minutes.
// Même réglage que « Vitesse du pointeur » de Windows (SystemParametersInfo SPI_SETMOUSESPEED, non enregistré :
// un redémarrage du PC remet aussi tout en ordre). Aucune interception de la souris.
// Les jeux qui lisent la souris en « raw input » (beaucoup de FPS) ne sont pas touchés.
const { ps, timedEffect } = require('./effect');

const DURATION_MS = 2 * 60000;
const SPI_GETMOUSESPEED = 0x70;
const SPI_SETMOUSESPEED = 0x71;

const TYPES = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Sm {
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint action, uint param, ref int value, uint ini);
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfo")] public static extern bool SetSpeed(uint action, uint param, IntPtr value, uint ini);
}
'@
`;

// Vitesse Windows : de 1 (lent) à 20 (rapide), 10 par défaut
const slow = (orig) => Math.max(1, Math.round(orig / 4));
const set = (speed) => ps(TYPES, `[void][Sm]::SetSpeed(${SPI_SETMOUSESPEED}, 0, [IntPtr]${Math.min(20, Math.max(1, speed | 0))}, 0)`);

module.exports = timedEffect({
  key: 'mouseSlow',
  ms: DURATION_MS,
  // orig = vitesse d'origine du curseur
  async apply(orig) {
    if (orig !== undefined) { await set(slow(orig)); return orig; }
    const out = await ps(TYPES, `$s = [int]0
[void][Sm]::SystemParametersInfo(${SPI_GETMOUSESPEED}, 0, [ref]$s, 0)
[void][Sm]::SetSpeed(${SPI_SETMOUSESPEED}, 0, [IntPtr][int][Math]::Max(1, [Math]::Round($s / 4)), 0)
Write-Output $s`);
    const speed = Number(out);
    return Number.isInteger(speed) && speed >= 1 && speed <= 20 ? speed : null;
  },
  undo: (orig) => set(orig),
});
