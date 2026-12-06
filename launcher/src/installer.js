// Installation automatique des jeux :
// - type "lan"   : téléchargement du .zip (avec reprise) puis extraction. Le zip vient du serveur
//   (`archive`), ou d'un lien en ligne (`download` : Google Drive, Dropbox ou lien direct)
// - type "steam" : on détecte seulement si le jeu est installé ; Steam n'est ouvert
//   (steam://install/<appid>) que si le joueur clique lui-même sur « Installer »
// - type "externe" : le joueur l'installe de son côté (lien `url`) ; si on trouve son exe (champ `localExe`),
//   le jeu passe « Prêt » avec un bouton Jouer
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { shell, app } = require('electron');
const extract = require('extract-zip');
const steam = require('./steam');

const BUSY = ['queued', 'downloading', 'extracting', 'patching'];
// Clé du correctif (champ `patch` : lien du zip à coller par-dessus le jeu ; `patchVersion` pour forcer une nouvelle copie)
const patchKey = (g) => String(g.patchVersion || g.patch || '');

class Installer extends EventEmitter {
  constructor(dbFile) {
    super();
    this.dbFile = dbFile;
    try { this.installed = JSON.parse(fs.readFileSync(dbFile, 'utf8')); } catch { this.installed = {}; }
    this.state = {}; // id -> { status, progress, message }
    this.games = [];
    this.queue = [];
    this.running = false;
    this.lastEmit = 0;
  }

  setStatus(id, patch, throttle = false) {
    this.state[id] = { progress: 0, message: '', ...this.state[id], ...patch };
    const now = Date.now();
    if (throttle && now - this.lastEmit < 250) return;
    this.lastEmit = now;
    this.emit('state', this.state);
  }

  saveInstalled() {
    fs.writeFileSync(this.dbFile, JSON.stringify(this.installed, null, 2));
  }

  // Appelé à chaque rafraîchissement de la liste des jeux
  async sync({ serverUrl, installDir, games }) {
    this.serverUrl = serverUrl;
    this.installDir = installDir;
    this.games = games;
    for (const g of games) {
      if (g.type === 'steam') await this.checkSteam(g, false);
      else if (g.type === 'externe') this.checkExternal(g);
      else this.checkLan(g, false);
    }
    this.pump();
  }

  // Installation manuelle (jeu optionnel, ou "Réessayer" après une erreur)
  async install(id) {
    const g = this.games.find((x) => x.id === id);
    if (!g) return;
    if (g.type === 'externe') return;
    if (g.type === 'steam') {
      await this.checkSteam(g, true);
    } else {
      this.checkLan(g, true);
      this.pump();
    }
  }

  checkLan(g, manual) {
    const local = this.installed[g.id];
    const cur = this.state[g.id] && this.state[g.id].status;
    if (BUSY.includes(cur)) return;
    if (local && local.version === g.version && fs.existsSync(local.dir)) {
      if (!local.shortcut) this.desktopShortcut(g); // jeux installés avant les raccourcis : une seule fois
      // Correctif pas encore collé (ou nouvelle version) : automatique, sauf juste après une erreur
      if (g.patch && local.patched !== patchKey(g)) {
        if (cur === 'error' && !manual) return;
        this.setStatus(g.id, { status: 'queued', progress: 0, message: 'Correctif en attente' });
        this.queue.push('patch:' + g.id);
        return;
      }
      return this.setStatus(g.id, { status: 'installed', progress: 1, message: cur === 'installed' ? (this.state[g.id].message || '') : '' });
    }
    if (!g.available) {
      return this.setStatus(g.id, { status: 'unavailable', message: 'Bientôt disponible' });
    }
    // Pas de nouvel essai automatique après une erreur, et les jeux optionnels attendent un clic
    if (!manual && (cur === 'error' || (!g.autoInstall && !local))) {
      if (!cur) this.setStatus(g.id, { status: 'available', message: 'Optionnel' });
      return;
    }
    this.setStatus(g.id, { status: 'queued', progress: 0, message: local ? 'Mise à jour en attente' : 'En attente' });
    this.queue.push(g.id);
  }

  async pump() {
    if (this.running) return;
    this.running = true;
    while (this.queue.length) {
      const entry = this.queue.shift();
      const isPatch = entry.startsWith('patch:');
      const g = this.games.find((x) => x.id === (isPatch ? entry.slice(6) : entry));
      if (!g) continue;
      try {
        if (isPatch) await this.applyPatch(g);
        else await this.installLan(g);
      } catch (e) {
        this.setStatus(g.id, { status: 'error', message: isPatch ? `Correctif : ${e.message}` : e.message });
      }
    }
    this.running = false;
  }

  async installLan(g) {
    await fsp.mkdir(this.installDir, { recursive: true });
    const safeVersion = String(g.version || '0').replace(/[^\w.-]/g, '_');
    const zipPath = path.join(this.installDir, `${g.id}-${safeVersion}.zip.part`);
    const url = g.download ? directUrl(g.download)
      : `${this.serverUrl}/files/${encodeURIComponent(path.basename(g.archive))}`;

    this.setStatus(g.id, { status: 'downloading', progress: 0, message: 'Téléchargement…' });
    const t0 = Date.now();
    let startBytes = null;
    await download(url, zipPath, (done, total) => {
      if (startBytes === null) startBytes = done;
      const secs = (Date.now() - t0) / 1000;
      const speed = secs > 0.5 ? (done - startBytes) / secs : 0;
      this.setStatus(g.id, {
        progress: total ? done / total : 0,
        message: `${fmtSize(done)} / ${fmtSize(total)}${speed ? ` — ${fmtSize(speed)}/s` : ''}`,
      }, true);
    });

    this.setStatus(g.id, { status: 'extracting', progress: 1, message: 'Extraction…' });
    const dir = path.join(this.installDir, g.id);
    try {
      await fsp.rm(dir, { recursive: true, force: true });
      await extract(zipPath, { dir });
    } catch (e) {
      await fsp.rm(zipPath, { force: true }); // archive corrompue : on repartira de zéro
      throw new Error(`Extraction impossible : ${e.message}`);
    }
    await fsp.rm(zipPath, { force: true });

    this.installed[g.id] = { version: g.version, dir };
    this.desktopShortcut(g);
    this.saveInstalled();
    if (g.patch) {
      try { return await this.applyPatch(g); } catch (e) { throw new Error(`Correctif : ${e.message}`); }
    }
    this.setStatus(g.id, { status: 'installed', progress: 1, message: '' });
  }

  // Bouton FIX : recolle le correctif (même s'il l'a déjà été)
  patch(id) {
    const g = this.games.find((x) => x.id === id);
    if (!g || !g.patch) throw new Error("Pas de correctif pour ce jeu");
    if (!this.installed[id]) throw new Error("Le jeu n'est pas installé");
    if (BUSY.includes(this.state[id] && this.state[id].status)) return;
    this.setStatus(id, { status: 'queued', progress: 0, message: 'Correctif en attente' });
    this.queue.push('patch:' + id);
    this.pump();
  }

  // Correctif : zip téléchargé (Drive, Dropbox, lien direct) puis copié par-dessus le dossier du jeu
  // (celui de l'exe), en remplaçant les fichiers. Zip avec un seul dossier dedans → on prend son contenu.
  async applyPatch(g) {
    const local = this.installed[g.id];
    if (!local || !g.patch) return;
    const root = g.exe ? path.dirname(path.join(local.dir, g.exe)) : local.dir;
    const zipPath = path.join(this.installDir, `${g.id}-correctif.zip.part`);
    const tmp = path.join(this.installDir, `${g.id}-correctif`);
    try {
      this.setStatus(g.id, { status: 'patching', progress: 0, message: 'Correctif : téléchargement…' });
      await fsp.rm(zipPath, { force: true });
      await download(directUrl(g.patch), zipPath, (done, total) => {
        this.setStatus(g.id, { progress: total ? done / total : 0, message: `Correctif : ${fmtSize(done)} / ${fmtSize(total)}` }, true);
      });
      this.setStatus(g.id, { progress: 1, message: 'Correctif : copie des fichiers…' });
      await fsp.rm(tmp, { recursive: true, force: true });
      await extract(zipPath, { dir: tmp });
      let src = tmp;
      const top = await fsp.readdir(tmp, { withFileTypes: true });
      if (top.length === 1 && top[0].isDirectory() && !fs.existsSync(path.join(root, top[0].name))) src = path.join(tmp, top[0].name);
      await fsp.cp(src, root, { recursive: true, force: true });
    } finally {
      await fsp.rm(zipPath, { force: true }).catch(() => {});
      await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
    local.patched = patchKey(g);
    this.saveInstalled();
    this.setStatus(g.id, { status: 'installed', progress: 1, message: 'Correctif appliqué ✔' });
  }

  // Raccourci sur le bureau vers l'exe du jeu (Windows). Tenté une seule fois par installation :
  // si le joueur le supprime, on ne le recrée pas
  desktopShortcut(g) {
    const local = this.installed[g.id];
    if (!local || process.platform !== 'win32' || !g.exe) return;
    const exe = path.join(local.dir, g.exe);
    const name = String(g.name || g.id).replace(/[\\/:*?"<>|]/g, '').trim() || g.id;
    const lnk = path.join(app.getPath('desktop'), `${name}.lnk`);
    try {
      if (fs.existsSync(exe)) {
        shell.writeShortcutLink(lnk, 'create', { target: exe, cwd: path.dirname(exe), icon: exe, iconIndex: 0, description: `${g.name} — LAN STDID` });
      }
    } catch {}
    local.shortcut = lnk;
    this.saveInstalled();
  }

  // Jeu externe déjà installé sur ce PC ? (champ `localExe` : chemins possibles de l'exe)
  checkExternal(g) {
    const exe = [].concat(g.localExe || []).map(findPath).find(Boolean);
    this.externalExe = { ...this.externalExe, [g.id]: exe || null };
    if (exe) this.setStatus(g.id, { status: 'installed', progress: 1, message: '' });
    else this.setStatus(g.id, { status: 'external', message: '' });
  }

  // Le launcher n'ouvre jamais Steam tout seul : seulement quand le joueur clique sur « Installer »
  async checkSteam(g, manual) {
    const st = await steam.status(g.steamAppId);
    if (st === 'installed') return this.setStatus(g.id, { status: 'installed', progress: 1, message: '' });
    if (st === 'no-steam') return this.setStatus(g.id, { status: 'error', message: 'Steam introuvable sur ce PC' });
    if (st === 'downloading') return this.setStatus(g.id, { status: 'steam', message: 'Téléchargement en cours dans Steam' });
    if (!manual) {
      // On ne repasse pas en « à installer » si le joueur vient de cliquer (Steam n'a pas encore créé le manifeste)
      if (this.state[g.id] && this.state[g.id].status === 'steam') return;
      return this.setStatus(g.id, { status: 'missing', message: 'À installer via Steam' });
    }
    await shell.openExternal(`steam://install/${g.steamAppId}`);
    this.setStatus(g.id, { status: 'steam', message: 'Installation demandée à Steam — valide la fenêtre Steam' });
  }

  launch(id) {
    const g = this.games.find((x) => x.id === id);
    if (!g) throw new Error('Jeu inconnu');
    if (g.type === 'steam') return shell.openExternal(`steam://rungameid/${g.steamAppId}`);
    let exe;
    if (g.type === 'externe') {
      exe = this.externalExe && this.externalExe[id];
      if (!exe || !fs.existsSync(exe)) throw new Error('Lance ce jeu depuis son propre launcher');
    } else {
      const local = this.installed[id];
      if (!local) throw new Error("Le jeu n'est pas installé");
      exe = path.join(local.dir, g.exe);
      if (!fs.existsSync(exe)) throw new Error(`Exécutable introuvable : ${g.exe}`);
    }
    const child = spawn(exe, g.args || [], { cwd: path.dirname(exe), detached: true, stdio: 'ignore' });
    child.on('error', (e) => this.setStatus(id, { message: `Lancement impossible : ${e.message}` }));
    child.unref();
  }

  folder(id) {
    const local = this.installed[id];
    return local ? local.dir : null;
  }
}

// « %LOCALAPPDATA%\\Roblox\\Versions\\*\\RobloxPlayerBeta.exe » → chemin trouvé (le plus récent si plusieurs), ou null.
// Variables d'environnement %…% et * dans les noms de dossiers / fichiers acceptés.
function findPath(pattern) {
  const p = String(pattern).replace(/%([^%]+)%/g, (m, v) => process.env[v] || m);
  if (p.includes('%')) return null;
  const parts = p.split(/[\\/]+/);
  let found = [parts.shift() + path.sep];
  for (const part of parts) {
    if (!part) continue;
    const next = [];
    for (const dir of found) {
      if (!part.includes('*')) {
        if (fs.existsSync(path.join(dir, part))) next.push(path.join(dir, part));
        continue;
      }
      const re = new RegExp('^' + part.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');
      let names = [];
      try { names = fs.readdirSync(dir); } catch {}
      for (const n of names) if (re.test(n)) next.push(path.join(dir, n));
    }
    found = next;
    if (!found.length) return null;
  }
  const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  return found.sort((a, b) => mtime(b) - mtime(a))[0] || null;
}

// Lien de partage → lien qui donne directement le fichier
function directUrl(link) {
  let u;
  try { u = new URL(String(link).trim()); } catch { return link; }
  const host = u.hostname.replace(/^www\./, '');
  if (host === 'dropbox.com') { // dl=0 (page) → dl=1 (fichier), en gardant rlkey
    u.searchParams.set('dl', '1');
    return u.href;
  }
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const id = (u.pathname.match(/\/d\/([\w-]+)/) || [])[1] || u.searchParams.get('id');
    if (id) return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
  }
  return u.href;
}

// Page « impossible d'analyser les virus » de Google Drive : on suit son formulaire « Télécharger quand même »
function driveConfirmUrl(html, base) {
  const form = (html.match(/<form[^>]*id="download-form"[^>]*>/) || [])[0];
  const action = form && (form.match(/action="([^"]+)"/) || [])[1];
  if (!action) return null;
  const u = new URL(action.replace(/&amp;/g, '&'), base);
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = (m[0].match(/name="([^"]+)"/) || [])[1];
    const value = (m[0].match(/value="([^"]*)"/) || [])[1];
    if (name) u.searchParams.set(name, (value || '').replace(/&amp;/g, '&'));
  }
  return u.href;
}

// Téléchargement avec reprise (en-tête Range), redirections et http ou https
function download(url, dest, onProgress, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 10) return reject(new Error('Trop de redirections'));
    let start = 0;
    try { start = fs.statSync(dest).size; } catch {}
    const lib = url.startsWith('https:') ? https : http;
    const headers = { 'User-Agent': 'LAN-STDID-Launcher' };
    if (start) headers.Range = `bytes=${start}-`;
    const again = (next) => download(next, dest, onProgress, hops + 1).then(resolve, reject);
    const req = lib.get(url, { headers }, (res) => {
      const code = res.statusCode;
      if (code >= 300 && code < 400 && res.headers.location) { res.resume(); return again(new URL(res.headers.location, url).href); }
      if (code === 416) { res.resume(); return resolve(); } // déjà complet
      if (code !== 200 && code !== 206) {
        res.resume();
        return reject(new Error(code === 404 ? 'Fichier introuvable (lien supprimé ?)' : `Le serveur a répondu ${code}`));
      }
      // Une page web au lieu du zip : page d'avertissement de Google Drive, ou lien pas partagé
      if (/text\/html/i.test(res.headers['content-type'] || '')) {
        let html = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { if (html.length < 2e6) html += c; });
        res.on('end', () => {
          const next = driveConfirmUrl(html, url);
          if (next && next !== url) return again(next);
          reject(new Error(/quota|trop d.utilisateurs|too many users/i.test(html)
            ? 'Google Drive bloque le fichier (trop de téléchargements) : réessaie plus tard'
            : "Le lien donne une page web et pas le zip : vérifie qu'il est partagé à « tous ceux qui ont le lien »"));
        });
        return;
      }
      if (code === 200) start = 0; // le serveur a ignoré la reprise : on repart de zéro
      const range = /\/(\d+)\s*$/.exec(res.headers['content-range'] || '');
      const total = code === 206 && range ? Number(range[1]) : start + Number(res.headers['content-length'] || 0);
      let done = start;
      const out = fs.createWriteStream(dest, { flags: start ? 'a' : 'w' });
      res.on('data', (chunk) => { done += chunk.length; onProgress(done, total); });
      res.on('error', (e) => { out.destroy(); reject(e); });
      res.on('aborted', () => { out.destroy(); reject(new Error('Connexion interrompue (la reprise se fera au prochain essai)')); });
      out.on('error', reject);
      out.on('finish', () => (done >= total ? resolve() : reject(new Error('Téléchargement incomplet (la reprise se fera au prochain essai)'))));
      res.pipe(out);
    });
    req.on('error', (e) => reject(new Error(`Serveur injoignable : ${e.message}`)));
    req.setTimeout(30000, () => req.destroy(new Error('Délai dépassé')));
  });
}

function fmtSize(n) {
  if (!n) return '0 o';
  const u = ['o', 'Ko', 'Mo', 'Go', 'To'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${u[i]}`;
}

module.exports = Installer;
module.exports.download = download; // pour les tests
module.exports.directUrl = directUrl;
module.exports.findPath = findPath;
