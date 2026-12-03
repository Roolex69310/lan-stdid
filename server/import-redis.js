// Copie les données locales (data/db.json + avatars + fonds d'écran) dans la base Redis du serveur en ligne.
// ⚠ Remplace ce qu'il y a en ligne. À lancer une fois, depuis le PC qui a les bonnes données :
//   KV_REST_API_URL=... KV_REST_API_TOKEN=... node import-redis.js
// (les deux valeurs sont dans Vercel : projet → Storage → la base Upstash → .env.local / Quickstart)
const fs = require('fs');
const path = require('path');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const PREFIX = process.env.REDIS_PREFIX || 'lan:';
if (!URL_ || !TOKEN) {
  console.error('Il manque KV_REST_API_URL et KV_REST_API_TOKEN (voir en haut de ce fichier).');
  process.exit(1);
}

async function redis(...cmd) {
  const res = await fetch(URL_, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cmd.map(String)) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || `Erreur ${res.status}`);
  return data.result;
}

(async () => {
  const DATA = path.join(__dirname, 'data');
  const db = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
  let images = 0;
  for (const kind of ['avatars', 'wallpapers']) {
    const dir = path.join(DATA, kind);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const ext = path.extname(f).slice(1).toLowerCase();
      const type = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      const data = fs.readFileSync(path.join(dir, f)).toString('base64');
      await redis('SET', `${PREFIX}img:${kind}/${path.parse(f).name}`, JSON.stringify({ type, data }));
      images += 1;
    }
  }
  await redis('SET', PREFIX + 'db', JSON.stringify(db));
  await redis('SET', PREFIX + 'ver', `import-${Date.now()}`);
  console.log(`OK : ${db.profiles.length} profils et ${images} images copiés en ligne.`);
})().catch((err) => { console.error('Échec :', err.message); process.exit(1); });
