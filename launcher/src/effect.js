// Outils communs aux gages qui changent un réglage de Windows pendant un temps limité
// (boutons de la souris, orientation de l'écran, micro).
// L'état d'origine est gardé dans les réglages du launcher : tout est remis comme avant à la fin du gage,
// avant de quitter le launcher, ou à son redémarrage s'il a été fermé ou a planté entre-temps.
const { execFile } = require('child_process');
const settings = require('./settings');

const psString = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Lance un script PowerShell (types C# via Add-Type + script) ; renvoie sa sortie, ou null en cas d'échec
function ps(types, script) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    // -EncodedCommand (UTF-16LE en base64) : aucun souci d'échappement des guillemets sur la ligne de commande
    const encoded = Buffer.from(types + script, 'utf16le').toString('base64');
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 30000 }, (err, out) => resolve(err ? null : String(out).trim()));
  });
}

// key : nom de l'entrée dans les réglages ; ms : durée du gage
// apply(orig) : applique l'effet. orig est undefined la 1re fois : apply renvoie alors l'état d'origine
//               (null = échec, rien n'est mémorisé). Si le gage est déjà en cours, orig est l'état mémorisé.
// undo(orig)  : remet l'état d'origine
function timedEffect({ key, ms, apply, undo }) {
  let timer = null;

  function schedule() {
    clearTimeout(timer);
    const s = settings.get()[key];
    if (s) timer = setTimeout(restore, Math.max(0, s.until - Date.now()));
  }

  // Un 2e gage pendant le 1er repart pour toute la durée, sans perdre l'état d'origine
  async function start() {
    if (process.platform !== 'win32') return;
    const until = Date.now() + ms;
    const s = settings.get()[key];
    if (s) {
      settings.set({ [key]: { ...s, until } });
      await apply(s.orig);
    } else {
      const orig = await apply(undefined);
      if (orig === null || orig === undefined) return;
      settings.set({ [key]: { orig, until } });
    }
    schedule();
  }

  async function restore() {
    clearTimeout(timer);
    const s = settings.get()[key];
    if (!s) return;
    settings.set({ [key]: null });
    await undo(s.orig);
  }

  return { start, restore, resume: schedule, active: () => !!settings.get()[key] };
}

module.exports = { ps, psString, timedEffect };
