// =========================================================
// Programme du week-end : l'orga l'écrit dans l'admin et l'affiche quelques secondes sur l'écran de tout
// le monde (arrivée en fondu). Il passe par les annonces des happenings (happening.js) : le site et le
// launcher (fenêtre happening.html par-dessus le jeu) savent déjà les afficher tous en même temps,
// donc rien à changer dans le .exe. Le rendu est dans web/happening-fx.js (theme 'program').
// Données dans db :
//   programText : le programme en texte (une ligne sans heure = un jour, « 18h00 Arrivée » = un créneau)
//   programShow : le dernier affichage { id, at, duration }
// =========================================================
const crypto = require('crypto');

const PROGRAM = {
  revealDelay: 16000, // comme les happenings : tous les clients (interrogation toutes les 15 s) l'ont reçu avant
  expire: 3 * 60000,  // raté depuis plus de 3 min : plus montré
  durations: [8, 12, 15, 20, 30], // secondes, au choix dans l'admin
  defaultDuration: 15,
};
// Fil rouge : le modpack Minecraft, par sessions de 2 à 3 h, coupées par des pauses « tous ensemble » de 1 à 2 h sur les autres jeux (pas de repas : voulu)
const DEFAULT_TEXT = `Vendredi 8 janvier
18h00 Arrivée et installation
20h00 Minecraft : objectif dragon
22h00 Lancement du modpack
00h30 R.E.P.O.
02h00 Minecraft / Temps libre
Samedi 9 janvier
10h00 Minecraft / Temps libre
12h00 Meccha Chameleon
13h00 Minecraft / Temps libre
15h00 LOCKDOWN Protocol
17h00 Minecraft / Temps libre
20h00 Petit Bac (Roblox)
21h00 Soirée Roblox Horror
23h00 Minecraft / Temps libre
00h00 Gartic Phone
01h00 Minecraft / Temps libre
Dimanche 10 janvier
10h00 Minecraft / Temps libre
12h00 Human: Fall Flat
13h00 Minecraft / Temps libre
15h00 Dale & Dawson
16h00 Minecraft / Temps libre
19h00 Résultats et podium
20h00 Fin de la LAN`;
// Empreinte du premier programme par défaut : une base qui l'a enregistré tel quel passe au nouveau (un programme modifié par l'orga n'est jamais touché)
const OLD_DEFAULT = '56acc422d2110393d5d8a5bf5ea2ae8bf22d4a39';
const digest = (s) => crypto.createHash('sha1').update(s.replace(/\s+/g, ' ').trim()).digest('hex');

// « 18h00 Arrivée », « 18:00 - Arrivée », « 9h Brunch » → créneau ; toute autre ligne → nouveau jour
const SLOT = /^(\d{1,2}\s*(?:[h:]\s*\d{0,2})?)\s*[-–—·:]?\s+(.+)$/i;
function parse(text) {
  const days = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(SLOT);
    if (m && /h|:/i.test(m[1])) {
      if (!days.length) days.push({ title: '', items: [] });
      days[days.length - 1].items.push({ time: m[1].replace(/\s+/g, ''), text: m[2].trim() });
    } else {
      days.push({ title: line, items: [] });
    }
  }
  return days.slice(0, 6).map((d) => ({ ...d, items: d.items.slice(0, 14) }));
}

module.exports = function mountProgram(app, ctx) {
  const { db, saveDb, HttpError, newId, requireAdmin, lanName } = ctx;
  const text = () => (typeof db.programText === 'string' && digest(db.programText) !== OLD_DEFAULT ? db.programText : DEFAULT_TEXT);

  // Annonce à ajouter à celles des happenings (dans /api/state)
  function announces() {
    const s = db.programShow;
    if (!s || s.closed) return [];
    const revealAt = s.at + PROGRAM.revealDelay;
    return [{ key: `program:${s.id}`, theme: 'program', revealAt, until: revealAt + PROGRAM.expire, duration: s.duration * 1000,
      kicker: 'Programme du week-end', icon: '📅', title: lanName || 'LAN', days: parse(text()) }];
  }

  app.get('/api/admin/program', requireAdmin, (req, res) => {
    res.json({ text: text(), days: parse(text()), title: lanName || 'LAN', show: db.programShow || null, now: Date.now(), revealDelay: PROGRAM.revealDelay,
      durations: PROGRAM.durations, defaultDuration: PROGRAM.defaultDuration });
  });
  app.put('/api/admin/program', requireAdmin, (req, res) => {
    db.programText = String(req.body.text ?? '').slice(0, 4000);
    saveDb();
    res.json({ text: text(), days: parse(text()) });
  });
  // Aperçu dans l'admin : le texte en cours de modification, sans l'enregistrer
  app.post('/api/admin/program/preview', requireAdmin, (req, res) => res.json({ days: parse(String(req.body.text ?? '').slice(0, 4000)) }));
  // Afficher le programme sur tous les écrans (dans 16 s, en même temps partout)
  app.post('/api/admin/program/show', requireAdmin, (req, res) => {
    const next = typeof req.body.text === 'string' ? req.body.text.slice(0, 4000) : text();
    if (!parse(next).some((d) => d.items.length)) throw new HttpError(400, 'Le programme est vide (aucune ligne avec une heure)');
    db.programText = next;
    const duration = PROGRAM.durations.includes(Number(req.body.duration)) ? Number(req.body.duration) : PROGRAM.defaultDuration;
    db.programShow = { id: newId(), at: Date.now(), duration, closed: false };
    saveDb();
    console.log(`📅 Programme affiché sur tous les écrans (${duration} s)`);
    res.status(201).json({ show: db.programShow, now: Date.now(), revealDelay: PROGRAM.revealDelay });
  });
  // Annuler (les écrans qui ne l'ont pas encore affiché ne l'affichent pas)
  app.post('/api/admin/program/cancel', requireAdmin, (req, res) => {
    if (db.programShow) db.programShow.closed = true;
    saveDb();
    res.json({ show: db.programShow || null });
  });

  return { announces, days: () => parse(text()) };
};

module.exports.parse = parse;
