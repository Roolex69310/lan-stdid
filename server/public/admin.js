// =========================================================
// Socle de l'admin : connexion, onglets, données communes et petites briques d'affichage.
// Chaque fonctionnalité a son fichier (*-admin.js) : elle remplit son emplacement (Admin.slot) et déclare ce qu'elle
// charge, et pour quels onglets (Admin.every). Seul l'onglet affiché est actualisé : bien moins d'appels au serveur en ligne.
// =========================================================
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let pwd = sessionStorage.getItem('adminPwd') || '';
let profiles = []; // les joueurs, par ordre du classement

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json', 'x-admin-password': pwd }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText || 'Serveur injoignable'), { status: res.status });
  return data;
}

let errTimer = 0;
function showErr(e) {
  clearTimeout(errTimer);
  $('#err').hidden = !e;
  if (!e) return;
  $('#err').textContent = e instanceof TypeError ? 'Serveur injoignable, nouvel essai…' : e.message;
  errTimer = setTimeout(() => { $('#err').hidden = true; }, 8000);
}

const Admin = (() => {
  const EVERY = 10000;
  const loaders = [];
  const TABS = ['direct', 'joueurs', 'catalogue', 'animations', 'preparation'];
  let tab = '', timer = 0, clicked = null, okTimer = 0, offset = 0;
  const shared = { state: null, bonus: null }; // /api/state et /api/admin/bonus, utiles à plusieurs onglets

  const now = () => Date.now() + offset; // l'horloge du serveur, pour les comptes à rebours
  const slot = (name) => $(`[data-slot="${name}"]`);
  const nameOf = (id) => profiles.find((p) => p.id === id)?.name || '?';
  const avatar = (p) => (p.avatar ? `<img class="av" src="${esc(p.avatar)}" alt="">` : `<span class="av">${esc(p.name.slice(0, 2).toUpperCase())}</span>`);
  const options = (first, list = profiles, selected = '') => `<option value="">${esc(first)}</option>`
    + [...list].sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<option value="${esc(p.id)}"${p.id === selected ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  // « 14:32 » aujourd'hui, sinon « sam. 9 janv. 14:32 »
  function when(at) {
    const d = new Date(at), today = d.toDateString() === new Date().toDateString();
    return d.toLocaleString('fr-FR', { ...(today ? {} : { weekday: 'short', day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });
  }

  // ---------- Affichage ----------
  // Redessine un bloc seulement s'il a changé, jamais pendant qu'on écrit dedans, et garde ouvert ce qui l'était (data-key)
  const FIELD = 'input:not([type=checkbox]), select, textarea';
  function paint(el, html) {
    if (el._html === html) return;
    const busy = [...el.querySelectorAll(FIELD)].some((f) => f === document.activeElement || (f.value && f._typed > Date.now() - 60000));
    if (busy) return;
    const open = new Set([...el.querySelectorAll('details[open][data-key]')].map((d) => d.dataset.key));
    el._html = html;
    el.innerHTML = html;
    for (const d of el.querySelectorAll('details[data-key]')) if (open.has(d.dataset.key)) d.open = true;
  }
  document.addEventListener('input', (e) => { e.target._typed = Date.now(); });

  function ok(message) {
    clearTimeout(okTimer);
    $('#ok').textContent = message;
    $('#ok').hidden = false;
    okTimer = setTimeout(() => { $('#ok').hidden = true; }, 2600);
  }

  // Une action de l'orga : bouton bloqué pendant l'envoi, message de confirmation, formulaire vidé, page à jour
  document.addEventListener('click', (e) => { clicked = e.target.closest('button'); }, true);
  async function act(fn, message, form) {
    const b = clicked;
    if (b) b.disabled = true;
    try {
      const r = await fn();
      // Envoyé : ces champs peuvent être redessinés (voir paint)
      for (const f of (form || b?.closest('form, [data-own]'))?.querySelectorAll(FIELD) || []) delete f._typed;
      if (form) { form.reset(); document.activeElement?.blur(); }
      showErr(null);
      if (message) ok(typeof message === 'function' ? message(r) : message);
      await tick();
      // En ligne, une autre copie du serveur peut avoir 2 s de retard : on revérifie juste après
      clearTimeout(timer);
      timer = setTimeout(tick, 2500);
      return r;
    } catch (err) { showErr(err); } finally { if (b) b.disabled = false; }
  }

  // ---------- Actualisation ----------
  // fn est appelée à l'ouverture de l'un de ces onglets, puis toutes les 10 s et après chaque action
  function every(tabs, fn) { loaders.push({ tabs, fn }); }
  async function tick() {
    if ($('#app').hidden) return;
    clearTimeout(timer);
    timer = setTimeout(tick, EVERY);
    if (document.hidden) return;
    const common = loadShared();
    if (!shared.state) await common.catch(() => {}); // la toute première fois, les autres blocs ont besoin des joueurs
    const res = await Promise.allSettled([common, ...loaders.filter((l) => l.tabs.includes(tab)).map((l) => l.fn())]);
    const bad = res.find((r) => r.status === 'rejected');
    if (bad) { console.error(bad.reason); showErr(bad.reason); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  // Données communes : une seule requête chacune, puis tous ceux qui en dépendent (Admin.on) se redessinent
  const listeners = [];
  const on = (fn) => listeners.push(fn);
  async function loadShared() {
    const [state, bonus] = await Promise.all([api('GET', '/api/state'), api('GET', '/api/admin/bonus')]);
    Object.assign(shared, { state, bonus });
    offset = state.now - Date.now();
    profiles = state.profiles.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    for (const fn of listeners) fn(state, bonus);
  }

  // ---------- Onglets (dans l'adresse : recharger la page ou « Retour » garde l'endroit) ----------
  function show(name) {
    const next = TABS.includes(name) ? name : 'direct';
    if (next === tab) return;
    tab = next;
    for (const t of TABS) $(`#tab-${t}`).hidden = t !== tab;
    for (const b of document.querySelectorAll('#nav [data-tab]')) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    scrollTo(0, 0);
    tick();
  }
  const go = (name) => { location.hash = name; };
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  $('#nav').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });

  // Ouvre une page du site ; tant qu'il est caché, avec la clé orga (à garder pour toi) pour tout voir quand même
  async function openSite(path) {
    const page = window.open('', '_blank'); // tout de suite, sinon le navigateur bloque l'onglet
    if (!page) return showErr(new Error('Ton navigateur bloque les nouveaux onglets'));
    try {
      const { key, hidden } = await api('GET', '/api/admin/reveal');
      page.opener = null;
      page.location = hidden && key ? `${path}?orga=${encodeURIComponent(key)}` : path;
    } catch (err) { page.close(); showErr(err); }
  }
  $('#openSite').addEventListener('click', () => openSite('/'));

  // ---------- Connexion ----------
  async function login(value) {
    pwd = value;
    try {
      await api('POST', '/api/admin/check');
      sessionStorage.setItem('adminPwd', pwd);
      $('#login').hidden = true;
      $('#app').hidden = false;
      show(location.hash.slice(1));
    } catch (err) {
      sessionStorage.removeItem('adminPwd');
      $('#loginErr').textContent = err instanceof TypeError ? 'Serveur injoignable' : err.message;
    }
  }
  $('#login').addEventListener('submit', (e) => { e.preventDefault(); $('#loginErr').textContent = ''; login($('#pwd').value); });
  $('#logout').addEventListener('click', () => { sessionStorage.removeItem('adminPwd'); location.reload(); });
  const start = () => { if (pwd) login(pwd); };

  // Charge un rendu du site (script + style) à la demande, pour les aperçus
  function loadFx(name, css, js) {
    if (window[name]) return Promise.resolve();
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: css }));
    return new Promise((resolve, reject) => {
      document.head.append(Object.assign(document.createElement('script'), { src: js, onload: resolve, onerror: () => reject(new Error("Impossible de charger l'aperçu")) }));
    });
  }

  return { now, loadFx, shared, slot, nameOf, avatar, options, when, paint, ok, act, every, on, tick, go, openSite, start };
})();
