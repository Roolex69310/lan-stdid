// =========================================================
// Écran de la salle (télé / projecteur) : classement, programme du jour et derniers gages, en direct.
// - Données : GET /api/screen (server/screen.js), toutes les 10 s.
// - Les annonces plein écran (happenings, programme) s'affichent aussi ici, à l'heure du serveur, comme sur les PC.
// - Site encore caché : logo et dates seulement, puis la cinématique du dévoilement (reveal-fx.js) avec les autres écrans.
// - Orga : /ecran.html?orga=<clé> montre l'écran complet avant le dévoilement (gardé pour cet onglet seulement,
//   pour ne jamais spoiler la salle si le même navigateur ouvre ensuite l'écran normal).
// =========================================================
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const POLL = 10000;

  const query = new URLSearchParams(location.search);
  if (query.get('orga')) { sessionStorage.setItem('lan.screenKey', query.get('orga')); history.replaceState(null, '', location.pathname); }
  const key = sessionStorage.getItem('lan.screenKey') || '';

  let data = null;
  let offset = 0;        // écart avec l'horloge du serveur
  let started = false;   // le clic de départ a été fait (son autorisé)
  let cinematic = false; // dévoilement en cours : rien d'autre ne bouge
  const now = () => Date.now() + offset;

  // ---------- Rendu ----------
  // Ne touche à la page que si le contenu a changé (sinon les animations repartiraient à chaque actualisation)
  function put(el, html) {
    if (el._html === html) return false;
    el._html = html;
    el.innerHTML = html;
    return true;
  }
  // Couleur de l'avatar par défaut : la même que sur le site (generatedAvatar dans app.js)
  function avatar(p) {
    if (p.avatar) return `<img class="ec-av" src="${esc(p.avatar)}" alt="">`;
    const hue = [...(p.name || '?')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
    return `<span class="ec-av" style="background:linear-gradient(135deg, hsl(${hue}, 95%, 55%), hsl(${(hue + 70) % 360}, 90%, 30%))">${esc(p.name.trim().slice(0, 2).toUpperCase())}</span>`;
  }
  const minutes = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

  let totals = null; // points affichés avant cette actualisation, pour montrer les gains
  function renderRank() {
    const ol = $('#ec-rank ol');
    const before = new Map([...ol.children].filter((li) => li.dataset.id).map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
    ol.style.setProperty('--n', Math.max(1, data.players.length));
    const moved = put(ol, data.players.map((p, i) => `<li data-id="${esc(p.id)}">
      <span class="rank">${i + 1}</span>${avatar(p)}
      <div class="who"><b>${esc(p.name)}${p.boss ? ' 👑' : ''}</b>
        <small>Niv. ${p.level} · 🏆 ${p.trophies}${p.playing ? ` · <em>🎮 ${esc(p.playing.name)}, ${minutes(now() - p.playing.since)}</em>` : ''}</small></div>
      ${totals?.has(p.id) && p.total > totals.get(p.id) ? `<span class="gain">+${p.total - totals.get(p.id)}</span>` : ''}
      <span class="pts">${p.total} <small>pts</small></span></li>`).join('') || '<li class="ec-empty">Aucun joueur pour l\'instant</li>');
    totals = new Map(data.players.map((p) => [p.id, p.total]));
    if (REDUCED || !moved) return;
    for (const li of ol.children) { // un joueur qui change de place glisse jusqu'à la nouvelle
      const dy = before.has(li.dataset.id) ? before.get(li.dataset.id) - li.getBoundingClientRect().top : 0;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
  }

  let known = null; // gages déjà affichés
  function renderGages() {
    const fresh = known ? data.gages.filter((g) => !known.has(g.id)) : [];
    known = new Set(data.gages.map((g) => g.id));
    const b = (p) => `<b>${esc(p.name)}</b>`;
    put($('#ec-gages ul'), data.gages.map((g) => {
      const name = `<em>${esc(g.name)}</em>`;
      const text = g.by ? `${b(g.by)} renvoie ${name} à ${b(g.to)}${g.blocked ? '… qui le bloque' : ''}` // Uno Reverse
        : g.blocked ? `${b(g.to)} bloque ${name}, envoyé par ${b(g.from)}` : `${b(g.from)} a envoyé ${name} à ${b(g.to)}`;
      return `<li class="${g.by || g.blocked ? 'shield' : ''}${fresh.includes(g) ? ' new' : ''}"><i>${esc(g.icon || '😈')}</i><p>${text}</p><time>${hour(g.at)}</time></li>`;
    }).join('') || '<li class="ec-empty">Aucun gage pour l\'instant. Qui commence ?</li>');
    if (fresh.length && started) HappeningFX.SYNTH.gage();
  }
  const hour = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  // ---------- Programme : le jour en cours, avec « maintenant » et « ensuite » ----------
  const MONTHS = ['janv', 'fevr', 'mars', 'avri', 'mai', 'juin', 'juil', 'aout', 'sept', 'octo', 'nove', 'dece'];
  const WEEK = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  // « Samedi 9 janvier » (ou juste « Samedi ») → la date la plus proche d'aujourd'hui, sinon null
  function dateOf(title) {
    const s = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const today = new Date(now());
    const m = s.match(/(\d{1,2})(?:er)?\s+([a-z]{3,})/);
    const month = m ? MONTHS.findIndex((x) => m[2].startsWith(x.slice(0, m[2].length))) : -1;
    if (month >= 0) {
      return [-1, 0, 1].map((y) => new Date(today.getFullYear() + y, month, Number(m[1]))).sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
    }
    const w = WEEK.findIndex((d) => s.includes(d));
    if (w < 0) return null;
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((w - today.getDay() + 10) % 7) - 3);
  }
  function schedule() {
    return data.program.filter((d) => d.items.length).map((d) => {
      const base = dateOf(d.title);
      let last = -1, extra = 0;
      return { title: d.title, items: d.items.map((it) => {
        const [h, min] = it.time.toLowerCase().split(/[h:]/).map((x) => Number(x) || 0);
        if (h * 60 + min < last) extra = 1; // « 00h00 » après « 22h00 » : c'est la nuit suivante
        last = h * 60 + min;
        return { ...it, at: base ? new Date(base.getFullYear(), base.getMonth(), base.getDate() + extra, h, min).getTime() : null };
      }) };
    });
  }
  function renderProgram() {
    const days = schedule();
    const slots = days.flatMap((d) => d.items).filter((x) => x.at !== null).sort((a, b) => a.at - b.at);
    const t = now();
    const next = slots.find((x) => x.at > t);
    const past = slots.filter((x) => x.at <= t);
    // Une activité dure jusqu'à la suivante ; la dernière du week-end, 2 h
    const on = past.length && (next || t - past.at(-1).at < 2 * 3600000) ? past.at(-1) : null;
    const day = days.find((d) => d.items.includes(on)) || days.find((d) => d.items.includes(next)) || (slots.length ? days.at(-1) : days[0]);
    $('#ec-program h2 span').textContent = day ? day.title : '';
    const soon = next && next.at - t < 12 * 3600000 ? `dans ${minutes(next.at - t)}` : '';
    // Journée très chargée : 7 créneaux au plus, autour de celui en cours, pour rester lisible de loin
    const from = day ? Math.max(0, Math.min(day.items.findIndex((x) => x === on || x === next) - 1, day.items.length - 7)) : 0;
    const html = !day ? '<li class="ec-empty">Le programme arrive bientôt</li>' : day.items.slice(from, from + 7).map((x) => `<li class="${x === on ? 'on' : x.at !== null && x.at <= t ? 'past' : ''}">
      <b>${esc(x.time)}</b><span>${esc(x.text)}</span>${x === on ? '<em>Maintenant</em>' : x === next && soon ? `<em>${soon}</em>` : ''}</li>`).join('');
    put($('#ec-program ul'), html);
  }

  function renderNow() {
    const left = data.happy.active ? Math.max(0, Math.ceil((data.happy.until - now()) / 1000)) : 0;
    const html = (data.happening ? `<span>${esc(data.happening.icon)} ${esc(data.happening.text || data.happening.title)}</span>` : '')
      + (left ? `<span class="ec-happy">🍻 Happy hour −${Math.round(data.happy.discount * 100)} % · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</span>` : '')
      + (data.night ? '<span class="ec-night">🌙 Heure de nuit : XP ×2</span>' : '');
    put($('#ec-now'), html);
  }

  // Gage « Dodo bruyant » : sa place, sous le classement, n'apparaît que quand quelqu'un l'a reçu
  function renderDodo() {
    const p = data.sleeper;
    $('#ec-dodo').hidden = !p;
    put($('#ec-dodo'), p ? `<i>😴</i>${avatar(p)}<span>C'est <b>${esc(p.name)}</b> qui dort avec Emilien ce soir</span>` : '');
  }

  // Chaque seconde : horloge, comptes à rebours, programme
  function tick() {
    for (const el of $$('[data-clock]')) el.textContent = hour(now());
    if (data?.players && !cinematic) { renderNow(); renderProgram(); }
  }

  // ---------- Annonces plein écran (une à la fois) ----------
  const seen = new Set(), timers = new Map();
  let line = Promise.resolve();
  function planAnnounces() {
    const list = data.announces || [];
    for (const [k, id] of timers) if (!list.some((a) => a.key === k)) { clearTimeout(id); timers.delete(k); } // annulée par l'orga
    for (const a of list) {
      if (seen.has(a.key) || timers.has(a.key) || now() > a.until) continue;
      timers.set(a.key, setTimeout(() => {
        timers.delete(a.key);
        seen.add(a.key);
        line = line.then(() => HappeningFX.show(a, { sound: started, clickable: false }));
      }, Math.max(0, a.revealAt - now())));
    }
  }

  // ---------- Grand dévoilement, en même temps que les autres écrans ----------
  let revealTimer = 0;
  function planReveal() {
    clearTimeout(revealTimer);
    const at = data.reveal.at;
    if (cinematic || !at || at <= now()) { if (data.reveal.hidden) RevealFX.preload().catch(() => {}); return; }
    revealTimer = setTimeout(async () => {
      cinematic = true;
      try {
        const s = await RevealFX.sync();
        if (s.revealAt === at) { // sinon l'orga vient d'annuler
          await RevealFX.play({ clock: () => (Date.now() + s.offset - at) / 1000, players: data.players || (await (await fetch('/api/profiles')).json()),
            dates: s.dates, program: s.program, sound: started });
        }
      } catch (err) { console.error(err); }
      cinematic = false;
      load();
    }, Math.max(0, at - now() - 3000));
  }

  // ---------- Actualisation ----------
  let pollTimer = 0;
  async function load() {
    clearTimeout(pollTimer);
    try {
      const res = await fetch('/api/screen', { cache: 'no-store', headers: key ? { 'x-lan-key': key } : {}, signal: AbortSignal.timeout(9000) });
      if (!res.ok) throw new Error(res.status);
      const next = await res.json();
      $('#ec-off').hidden = true;
      if (!cinematic) {
        data = next;
        offset = data.now - Date.now();
        render();
      }
    } catch { $('#ec-off').hidden = false; } // on garde le dernier affichage
    pollTimer = setTimeout(load, POLL);
  }
  function render() {
    const open = !!data.players;
    $('#ec-main').hidden = !open;
    $('#ec-wait').hidden = open;
    $('#ec-preview').hidden = !data.preview;
    for (const el of $$('[data-name]')) el.textContent = data.name;
    for (const el of $$('[data-dates]')) el.textContent = data.dates;
    if (open) { renderDodo(); renderRank(); renderGages(); planAnnounces(); }
    planReveal();
    tick();
  }

  // ---------- Départ : plein écran, son, et la télé ne se met pas en veille ----------
  const full = () => document.documentElement.requestFullscreen?.().catch(() => {});
  const awake = () => { if (started && !document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
  $('#ec-start button').addEventListener('click', () => {
    started = true;
    $('#ec-start').hidden = true;
    full();
    awake();
    HappeningFX.SYNTH.gage(); // réveille le son pendant le clic, et confirme que les enceintes marchent
  });
  $('#ec-full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : full()));
  document.addEventListener('visibilitychange', awake); // le navigateur coupe l'anti-veille quand l'onglet est caché
  let idle = 0;
  const moved = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 3000); };
  addEventListener('pointermove', moved);
  moved();

  setInterval(tick, 1000);
  load();
})();
