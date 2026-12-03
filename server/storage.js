// =========================================================
// Stockage des données de la LAN (profils, trophées, points, casino…) et des images (avatars, fonds d'écran).
//
// Deux modes :
// - local (par défaut) : data/db.json + data/avatars/ + data/wallpapers/ sur le disque, comme avant ;
// - en ligne (Vercel)  : une base Redis Upstash (variables KV_REST_API_URL / KV_REST_API_TOKEN ajoutées
//   par Vercel quand on branche « Upstash for Redis » au projet, ou UPSTASH_REDIS_REST_URL / _TOKEN).
//
// En ligne, plusieurs copies du serveur peuvent tourner en même temps : toute la base est un seul JSON
// (clé lan:db) avec un numéro de version (lan:ver). Les lectures gardent la base en mémoire et vérifient
// la version au plus toutes les READ_CACHE_MS. Une requête qui modifie (POST/PUT/DELETE) prend un verrou
// Redis, recharge la base si besoin, exécute la route (synchrone, comme avant), puis enregistre la base
// et rend le verrou avant de répondre.
// =========================================================
const crypto = require('crypto');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REMOTE = !!(URL_ && TOKEN);
const PREFIX = process.env.REDIS_PREFIX || 'lan:';
const K = { db: PREFIX + 'db', ver: PREFIX + 'ver', lock: PREFIX + 'lock', img: PREFIX + 'img:' };

const READ_CACHE_MS = 2000; // une lecture peut avoir au plus 2 s de retard sur une autre copie du serveur
const LOCK_MS = 15000; // un verrou oublié (copie plantée) se libère tout seul
const LOCK_WAIT_MS = 8000;

// Prend le verrou et renvoie la version actuelle (ou null si le verrou est déjà pris) : une seule commande
const ACQUIRE = `if not redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then return false end
return redis.call('GET', KEYS[2]) or '0'`;
// Enregistre la base (si ARGV[2] n'est pas vide) et rend le verrou, seulement si on le tient encore
const COMMIT = `if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[2] ~= '' then redis.call('SET', KEYS[2], ARGV[2]); redis.call('SET', KEYS[3], ARGV[3]) end
redis.call('DEL', KEYS[1])
return 1`;

async function redis(...cmd) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmd.map(String)),
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Redis : ${data.error || res.status}`);
  return data.result;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let db = null; // l'objet base de server.js (jamais remplacé : on change son contenu, casino.js garde la même référence)
let ver = null; // version de la base en mémoire
let checkedAt = 0;
let dirty = false;
let refreshing = null;
let pendingImages = [];

// Remplace le contenu de l'objet base sans changer sa référence
function replaceContent(data) {
  for (const k of Object.keys(db)) delete db[k];
  Object.assign(db, data);
}

async function load() {
  const [data, v] = await redis('MGET', K.db, K.ver);
  return { data: data ? JSON.parse(data) : null, ver: v || '0' };
}

// Chargement de départ (avant de lancer server.js) : la base telle qu'elle est dans Redis
let initial = null;
async function init() {
  if (!REMOTE) return;
  const r = await load();
  initial = r.data;
  ver = r.ver;
  checkedAt = Date.now();
}

function attach(obj) { db = obj; }
const initialData = () => initial;
function markDirty() { dirty = true; }

// Recharge la base si une autre copie du serveur l'a modifiée (une seule recharge à la fois)
function refresh(knownVer) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const v = knownVer !== undefined ? knownVer : (await redis('GET', K.ver)) || '0';
    if (v !== ver) {
      const r = await load();
      if (r.data) replaceContent(r.data);
      ver = r.ver;
    }
    checkedAt = Date.now();
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function acquire() {
  const token = crypto.randomBytes(12).toString('hex');
  const until = Date.now() + LOCK_WAIT_MS;
  for (let delay = 40; ; delay = Math.min(delay * 1.5, 300)) {
    const v = await redis('EVAL', ACQUIRE, 2, K.lock, K.ver, token, LOCK_MS);
    if (v !== null) return { token, ver: v };
    if (Date.now() > until) {
      const err = new Error('Le serveur est occupé, réessaie dans un instant');
      err.status = 503;
      throw err;
    }
    await wait(delay + Math.random() * 40);
  }
}

// Enregistre (si la route a modifié la base) et rend le verrou
async function commit(token, json) {
  const images = pendingImages;
  pendingImages = [];
  await Promise.all(images);
  const newVer = json ? `${Date.now()}-${crypto.randomBytes(4).toString('hex')}` : '';
  const ok = await redis('EVAL', COMMIT, 3, K.lock, K.db, K.ver, token, json || '', newVer);
  if (json) {
    if (!ok) { ver = null; throw new Error('Sauvegarde refusée (verrou expiré)'); }
    ver = newVer;
    checkedAt = Date.now();
  }
}

// Enregistre les changements faits au démarrage (tickets / gages / trophées par défaut ajoutés à la base)
async function flushInit() {
  if (!REMOTE || !dirty) return;
  const { token, ver: v } = await acquire();
  const json = v === ver ? JSON.stringify(db) : '';
  dirty = false;
  await commit(token, json);
  if (!json) await refresh(v); // une autre copie a enregistré entre-temps : elle a déjà fait ces ajouts
}

// Middleware Express pour /api : à mettre avant les routes
function middleware() {
  return async (req, res, next) => {
    if (!REMOTE) return next();
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!write) {
      try {
        if (Date.now() - checkedAt > READ_CACHE_MS || ver === null) await refresh();
        return next();
      } catch (err) { return next(err); }
    }
    let lock;
    try {
      lock = await acquire();
      if (refreshing) await refreshing;
      if (lock.ver !== ver) await refresh(lock.ver);
    } catch (err) {
      if (lock) redis('EVAL', COMMIT, 3, K.lock, K.db, K.ver, lock.token, '', '').catch(() => {});
      return next(err);
    }
    dirty = false;
    let done = false;
    const finish = (json) => { done = true; return commit(lock.token, json); };
    // La réponse part seulement une fois la base enregistrée
    const send = res.json.bind(res);
    res.json = (body) => {
      if (done) return send(body);
      const json = dirty ? JSON.stringify(db) : '';
      dirty = false;
      finish(json).then(() => send(body), (err) => {
        console.error(err);
        ver = null; // la mémoire n'est plus fiable : rechargée à la prochaine requête
        res.status(503);
        send({ error: "La sauvegarde a échoué, réessaie" });
      });
      return res;
    };
    // Requête abandonnée sans réponse : on rend le verrou sans rien enregistrer
    res.on('close', () => { if (!done) { ver = null; finish('').catch(() => {}); } });
    next();
  };
}

// ---------- Images (en ligne : dans Redis ; en local : server.js les écrit sur le disque) ----------
function putImage(name, type, buf) {
  pendingImages.push(redis('SET', K.img + name, JSON.stringify({ type, data: buf.toString('base64') })));
}

async function getImage(name) {
  const raw = await redis('GET', K.img + name);
  if (!raw) return null;
  const { type, data } = JSON.parse(raw);
  return { type, buf: Buffer.from(data, 'base64') };
}

module.exports = { REMOTE, init, attach, initialData, markDirty, flushInit, middleware, putImage, getImage };
