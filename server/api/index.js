// Point d'entrée Vercel : toutes les requêtes qui ne sont pas un fichier de web/ arrivent ici (voir vercel.json).
// On charge la base depuis Redis avant de charger server.js (qui ajoute les tickets / gages / trophées par défaut).
const storage = require('../storage');

let ready = null;

function start() {
  if (!storage.REMOTE) {
    return Promise.reject(new Error(
      "Base de données non configurée : dans Vercel, onglet Storage, ajoute « Upstash for Redis » à ce projet puis redéploie."));
  }
  return storage.init().then(async () => {
    const app = require('../server');
    await storage.flushInit();
    return app;
  });
}

module.exports = async (req, res) => {
  if (!ready) ready = start();
  let app;
  try {
    app = await ready;
  } catch (err) {
    ready = null; // on réessaiera à la prochaine requête
    console.error(err);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: err.message }));
  }
  app(req, res);
};
