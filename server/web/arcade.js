// =========================================================
// Arcade secrète : 3 mini-jeux cachés (Démineur, Blocs néon, Crypte)
// Pour la débloquer : 6 clics sur l'église puis 7 clics sur « LAN STDID » (barre du haut) → gros « 6 7 »,
// puis le bouton Arcade apparaît dans l'onglet Jeux.
// Fichier à part (chargé après app.js) pour ne pas toucher au reste du site ; il utilise
// les outils globaux d'app.js : $, esc, REDUCED, fx, store, toast, state, replay.
// Marche dans le navigateur comme dans le launcher (rien de spécifique à window.lan).
// =========================================================
(() => {
  const C = {
    bg: '#0b0614', bg2: '#160a28', card: '#130a22', violet: '#b98cff', pink: '#ff4fd8', lime: '#b6ff3b',
    gold: '#ffc83d', silver: '#cfd8ff', bronze: '#ff9a5c', danger: '#ff3d6e', text: '#f4eeff', muted: '#9d90bd',
  };
  const FONT = '"Chakra Petch", Bahnschrift, "Arial Narrow", sans-serif';
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  const now = () => performance.now();
  const rand = (n) => (Math.random() * n) | 0;

  // ---------- Meilleurs scores (par profil, sur ce PC / navigateur) ----------
  const bestKey = () => 'arcade.best.' + (state.me?.id || 'invite');
  const getBest = (id) => store.get(bestKey(), {})[id];
  function saveBest(id, value, lowerIsBetter = false) {
    const all = store.get(bestKey(), {});
    const old = all[id];
    const better = old === undefined || (lowerIsBetter ? value < old : value > old);
    if (better) { all[id] = value; store.set(bestKey(), all); }
    return better;
  }
  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---------- Dessin : petits outils communs ----------
  // Rectangle aux coins biseautés (haut-gauche et bas-droite), comme les boutons du site
  function bevel(ctx, x, y, w, h, k) {
    ctx.beginPath();
    ctx.moveTo(x + k, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - k);
    ctx.lineTo(x + w - k, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + k);
    ctx.closePath();
  }
  function glow(ctx, color, blur) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
  function noGlow(ctx) { ctx.shadowBlur = 0; }
  function text(ctx, str, x, y, { size = 16, color = C.text, align = 'center', weight = 700, blur = 0 } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    if (blur) glow(ctx, color, blur);
    ctx.fillText(str, x, y);
    noGlow(ctx);
  }

  // =========================================================
  // Interface de l'arcade (panneau plein écran)
  // =========================================================
  const root = document.createElement('div');
  root.id = 'arcade';
  root.hidden = true;
  root.innerHTML = `
    <div class="arcade-panel hud-panel" role="dialog" aria-modal="true" aria-labelledby="arcade-title">
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <header class="arcade-head">
        <div>
          <div class="kicker">// SALLE SECRÈTE</div>
          <h1 id="arcade-title" class="title-xl">Arcade <span>STDID</span></h1>
        </div>
        <button type="button" class="btn ghost arcade-x" data-act="close" aria-label="Fermer l'arcade">✕</button>
      </header>
      <div class="arcade-menu"></div>
      <div class="arcade-game" hidden>
        <div class="arcade-hud">
          <button type="button" class="btn ghost" data-act="menu">◂ Jeux</button>
          <b class="arcade-name"></b>
          <div class="arcade-stats"></div>
          <button type="button" class="btn ghost" data-act="pause">Pause</button>
        </div>
        <div class="arcade-stage"><canvas></canvas><div class="arcade-msg" hidden></div></div>
        <div class="arcade-pad"></div>
        <p class="arcade-help"></p>
      </div>
    </div>`;
  document.body.append(root);

  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const stage = root.querySelector('.arcade-stage');
  const msgEl = root.querySelector('.arcade-msg');
  const statsEl = root.querySelector('.arcade-stats');
  const padEl = root.querySelector('.arcade-pad');
  let W = 0, H = 0, scale = 1;
  let current = null, paused = false, raf = 0, last = 0;

  // Taille logique du jeu ; le canvas est ensuite agrandi / réduit pour tenir à l'écran
  function size(w, h) { W = w; H = h; fit(); }
  function fit() {
    if (!W || root.hidden) return;
    const maxW = stage.clientWidth || W;
    const maxH = Math.max(240, innerHeight * (TOUCH ? 0.52 : 0.64));
    scale = Math.min(maxW / W, maxH / H, 2.2);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.style.width = Math.round(W * scale) + 'px';
    canvas.style.height = Math.round(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  }
  addEventListener('resize', fit);

  const ui = {
    size,
    get W() { return W; },
    get H() { return H; },
    stat(id, value) { const b = statsEl.querySelector(`[data-stat="${id}"]`); if (b) b.textContent = value; },
    // Message par-dessus le jeu, avec des boutons [{ label, primary, run }]
    message(html, buttons = []) {
      msgEl.innerHTML = `<div class="arcade-msg-box">${html}<div class="row">${buttons.map((b, i) =>
        `<button type="button" class="btn ${b.primary ? 'primary' : 'ghost'}" data-i="${i}">${b.label}</button>`).join('')}</div></div>`;
      const shownAt = now();
      // Petit délai : évite de relancer une partie par accident en martelant Espace / Entrée
      msgEl.querySelectorAll('button').forEach((el) => el.addEventListener('click', () => { if (now() - shownAt > 600) buttons[el.dataset.i].run(); }));
      msgEl.hidden = false;
      msgEl.querySelector('.btn.primary')?.focus({ preventScroll: true });
    },
    hideMessage() { msgEl.hidden = true; msgEl.innerHTML = ''; },
    // Explosion de particules à un endroit du jeu (coordonnées logiques)
    burst(x, y, opts) {
      const r = canvas.getBoundingClientRect();
      fx.burst(r.left + (x / W) * r.width, r.top + (y / H) * r.height, opts);
    },
    shake() { if (!REDUCED) replay(stage, 'shaking'); },
    best: getBest,
    saveBest,
    // Fin de partie commune : enregistre le record et propose de rejouer
    gameOver({ title, score, scoreLabel, bestId, lowerIsBetter = false, format = (v) => v, win = false }) {
      const record = bestId !== undefined && (lowerIsBetter || score > 0) && saveBest(bestId, score, lowerIsBetter);
      const best = getBest(bestId);
      if (win || record) setTimeout(() => ui.burst(W / 2, H / 2, { count: 120, power: 12, confetti: true }), 150);
      ui.message(`
        <div class="kicker">${win ? '// VICTOIRE' : '// FIN DE PARTIE'}</div>
        <h2>${title}</h2>
        <div class="arcade-final"><small>${scoreLabel}</small><b>${format(score)}</b></div>
        ${record ? '<div class="arcade-record">★ Nouveau record !</div>' : best !== undefined ? `<p class="muted">Record : ${format(best)}</p>` : ''}`,
      [{ label: 'Rejouer', primary: true, run: () => start(current) }, { label: 'Autres jeux', run: showMenu }]);
    },
  };

  // ---------- Menu des jeux ----------
  const ICONS = {
    mines: `<svg viewBox="0 0 48 48"><path class="a-ln" d="M6 6h36v36H6zM18 6v36M30 6v36M6 18h36M6 30h36"/><path class="a-pk" d="M34 9v7M34 9l5 2-5 2"/><circle class="a-gd" cx="24" cy="24" r="3.5"/></svg>`,
    stack: `<svg viewBox="0 0 48 48"><path class="a-ln" d="M8 40h32"/><path class="a-pk" d="M10 30h9v9h-9zM19 30h9v9h-9zM19 21h9v9h-9z"/><path class="a-lm" d="M28 30h9v9h-9zM28 21h9v9h-9z"/><path class="a-gd" d="M15 6h9v9h-9zM24 6h9v9h-9z"/></svg>`,
    crypt: `<svg viewBox="0 0 48 48"><path class="a-ln" d="M4 44V12h40v32M4 28h12M32 28h12M24 12v10"/><path class="a-gd" d="M14 40c0-6 2-9 5-9s5 3 5 9zM19 41v2"/><path class="a-pk" d="M30 20l4 2 4-2 4 3-4-1-4 3-4-3-4 1z"/></svg>`,
  };

  function showMenu() {
    stop();
    current = null;
    ui.hideMessage();
    root.querySelector('.arcade-game').hidden = true;
    const menu = root.querySelector('.arcade-menu');
    menu.hidden = false;
    menu.innerHTML = Object.values(GAMES).map((g, i) => {
      const best = g.bestLabel();
      return `<button type="button" class="arcade-card item" style="--i:${i}" data-game="${g.id}">
        <span class="arcade-icon">${ICONS[g.id]}</span>
        <span class="arcade-card-name">${g.name}</span>
        <span class="arcade-card-tag">${g.tagline}</span>
        <span class="arcade-card-best">${best ? `★ ${esc(best)}` : 'Pas encore de record'}</span>
      </button>`;
    }).join('');
    menu.classList.remove('entering'); void menu.offsetWidth; menu.classList.add('entering');
    menu.querySelectorAll('[data-game]').forEach((b) => b.addEventListener('click', () => start(GAMES[b.dataset.game])));
    menu.querySelector('button')?.focus({ preventScroll: true });
  }

  function start(game) {
    stop();
    current = game;
    paused = false;
    root.querySelector('.arcade-menu').hidden = true;
    const view = root.querySelector('.arcade-game');
    view.hidden = false;
    root.querySelector('.arcade-name').textContent = game.name;
    statsEl.innerHTML = game.stats.map((s) => `<span><small>${s.label}</small><b data-stat="${s.id}">${s.value ?? 0}</b></span>`).join('');
    root.querySelector('.arcade-help').innerHTML = TOUCH ? game.helpTouch : game.help;
    padEl.innerHTML = (TOUCH ? game.pad : []).map((p, i) => `<button type="button" class="btn ghost ${p.cls || ''}" data-i="${i}" aria-label="${p.aria || p.label}">${p.label}</button>`).join('');
    padEl.hidden = !padEl.children.length;
    padEl.querySelectorAll('button').forEach((b) => {
      const p = game.pad[b.dataset.i];
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); current?.key(p.key, true); });
      const up = () => current?.key(p.key, false);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
    root.querySelector('[data-act="pause"]').hidden = !game.realtime;
    ui.hideMessage();
    game.init(ui);
    document.activeElement?.blur();
    last = now();
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    current?.destroy?.();
  }

  function setPause(on) {
    if (!current?.realtime || !current.playing?.()) return;
    paused = on;
    root.querySelector('[data-act="pause"]').textContent = on ? 'Reprendre' : 'Pause';
    if (on) ui.message('<div class="kicker">// PAUSE</div><h2>Pause</h2>', [{ label: 'Reprendre', primary: true, run: () => setPause(false) }, { label: 'Autres jeux', run: showMenu }]);
    else { ui.hideMessage(); last = now(); document.activeElement?.blur(); }
  }

  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    // En pause aussi pendant l'animation plein écran (trophée, gage reçu…) ou si la fenêtre est cachée
    const blocked = paused || !$('#unlock').hidden || document.hidden;
    if (!blocked) current.update(dt);
    ctx.save();
    current.draw(ctx, t);
    ctx.restore();
  }

  function open() {
    if (!root.hidden) return;
    root.hidden = false;
    document.body.classList.add('arcade-open');
    showMenu();
  }
  function close() {
    stop();
    current = null;
    root.classList.add('closing');
    setTimeout(() => { root.hidden = true; root.classList.remove('closing'); document.body.classList.remove('arcade-open'); }, REDUCED ? 0 : 300);
  }
  // Échap / bouton retour : jeu → menu → fermeture
  function back() {
    if (current) showMenu();
    else close();
  }

  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    if (act === 'menu') showMenu();
    if (act === 'pause') setPause(!paused);
  });
  addEventListener('blur', () => setPause(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });

  // Souris / doigt sur le jeu (coordonnées logiques)
  function pointer(type, e) {
    if (!current?.pointer) return;
    const r = canvas.getBoundingClientRect();
    current.pointer(type, ((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H, e);
  }
  canvas.addEventListener('pointerdown', (e) => pointer('down', e));
  canvas.addEventListener('pointermove', (e) => pointer('move', e));
  canvas.addEventListener('pointerup', (e) => pointer('up', e));
  canvas.addEventListener('pointercancel', (e) => pointer('cancel', e));
  canvas.addEventListener('pointerleave', (e) => pointer('leave', e));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- Clavier (commandes des jeux) ----------
  const GAME_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']);

  addEventListener('keydown', (e) => {
    if (root.hidden) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { e.preventDefault(); back(); return; }
    if (!current) return;
    if (k === 'p' && current.realtime && (paused || msgEl.hidden)) { setPause(!paused); return; }
    if (!msgEl.hidden) return; // les touches servent aux boutons du message
    if (GAME_KEYS.has(k)) e.preventDefault();
    if (!e.repeat) current.key(k, true);
  });
  addEventListener('keyup', (e) => {
    if (root.hidden || !current) return;
    const k = e.key.toLowerCase();
    if (GAME_KEYS.has(k) && msgEl.hidden) e.preventDefault();
    current.key(k, false);
  });

  // =========================================================
  // Code secret : 6 clics sur l'église, puis 7 clics sur « LAN STDID » (barre du haut)
  // → gros « 6 7 » + confettis, et le bouton Arcade apparaît dans l'onglet Jeux
  // =========================================================
  const brand = document.querySelector('.topbar .brand');
  const church = brand?.querySelector('.mark');
  const word = brand?.querySelector('.logo');
  let six = 0, seven = 0, lastClick = 0;

  function tick() {
    const t = now();
    if (t - lastClick > 2500) { six = 0; seven = 0; } // trop lent : on recommence
    lastClick = t;
  }
  church?.addEventListener('click', (e) => {
    e.stopPropagation();
    tick();
    if (seven) { six = 0; seven = 0; } // retour sur l'église en plein milieu : on recommence
    six++;
    church.querySelectorAll('.bell').forEach((b) => replay(b, 'arcade-ding'));
  });
  word?.addEventListener('click', (e) => {
    e.stopPropagation();
    tick();
    if (six !== 6 || isTeaser()) { six = 0; seven = 0; return; } // introuvable avant le dévoilement (reveal.js)
    seven++;
    replay(word, 'arcade-tap');
    if (seven === 7) { six = 0; seven = 0; sixSeven(); }
  });

  // Bouton Arcade dans l'onglet Jeux (visible une fois le code trouvé, mémorisé sur ce PC)
  const arcadeBtn = document.createElement('button');
  arcadeBtn.type = 'button';
  arcadeBtn.className = 'btn primary arcade-open-btn';
  arcadeBtn.innerHTML = '<span aria-hidden="true">🕹️</span> Arcade';
  arcadeBtn.hidden = !store.get('arcade.found', false);
  arcadeBtn.addEventListener('click', open);
  document.querySelector('#tab-games .tab-head .title-xl')?.after(arcadeBtn);

  // Le gros « 6 7 » : chaque chiffre posé dans une main paume vers le haut, les mains « pèsent » chacune leur tour
  // (le dégradé n'est défini qu'une fois, dans la 1re main, pour ne pas dupliquer son id)
  const HAND = (defs) => `<svg class="ss-hand" viewBox="0 0 200 160" aria-hidden="true">
    ${defs ? `<defs><linearGradient id="ss-skin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffd9f6"/><stop offset=".45" stop-color="#ff86e6"/><stop offset="1" stop-color="#a23ad0"/></linearGradient></defs>` : ''}
    <path class="ss-palm" d="M118 160L122 96C122 84 118 76 104 74C80 76 50 76 26 70C10 66 8 53 20 51C40 49 62 51 82 49
      C86 41 90 29 96 23C101 17 110 20 109 29C108 37 106 43 113 47C126 50 146 52 156 66L164 160Z"/>
    <path class="ss-fold" d="M26 58C46 60 62 61 82 60M28 64C48 67 64 68 86 67M110 52C122 56 132 60 140 70"/>
    <path class="ss-sleeve" d="M113 122H167L171 162H110Z"/>
  </svg>`;
  const ss = document.createElement('div');
  ss.id = 'sixseven';
  ss.hidden = true;
  ss.innerHTML = `
    <div class="ss-rays"></div>
    <div class="ss-card">
      <div class="ss-digits">
        <div class="ss-side ss-6"><b>6</b>${HAND(true)}</div>
        <div class="ss-side ss-7"><b>7</b>${HAND(false)}</div>
      </div>
      <div class="ss-kicker">ARCADE DÉBLOQUÉE</div>
      <div class="ss-desc">Le bouton <b>🕹️ Arcade</b> t'attend dans l'onglet <b>Jeux</b>. Chut, ne le dis à personne…</div>
      <div class="ss-hint">clique pour continuer</div>
    </div>`;
  document.body.append(ss);
  let ssTimers = [];

  // ---------- Le son : « SIX SEVEN ! » hurlé + klaxon de stade + gros boum ----------
  // Si un fichier sons/six-seven.mp3 existe sur le serveur (ex. un pote qui hurle), on le joue ;
  // sinon c'est la voix de synthèse de Windows / du navigateur qui crie.
  const sfx = (() => {
    let ac = null, clip = null;
    const audio = () => {
      if (!ac) { const A = window.AudioContext || window.webkitAudioContext; ac = A ? new A() : null; }
      if (ac?.state === 'suspended') ac.resume();
      return ac;
    };
    // Klaxon : accord de dents de scie légèrement désaccordées, filtré, avec un petit vibrato
    function horn(at, dur) {
      const a = audio(); if (!a) return;
      const t = a.currentTime + at;
      const out = a.createGain();
      out.gain.setValueAtTime(0, t);
      out.gain.linearRampToValueAtTime(0.16, t + 0.02);
      out.gain.setValueAtTime(0.16, t + dur - 0.06);
      out.gain.linearRampToValueAtTime(0, t + dur);
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      out.connect(lp).connect(a.destination);
      const lfo = a.createOscillator(), lfoGain = a.createGain();
      lfo.frequency.value = 7; lfoGain.gain.value = 6;
      lfo.connect(lfoGain);
      for (const f of [233, 294, 349, 466]) {
        const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = Math.random() * 14 - 7;
        lfoGain.connect(o.frequency);
        o.connect(out); o.start(t); o.stop(t + dur + 0.05);
      }
      lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    // Boum grave quand un chiffre atterrit
    function boom(at) {
      const a = audio(); if (!a) return;
      const t = a.currentTime + at;
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.45);
      g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.6);
    }
    function voice() {
      const voices = speechSynthesis.getVoices();
      return voices.find((v) => /^en/i.test(v.lang) && /david|mark|guy|male|google us/i.test(v.name))
        || voices.find((v) => /^en-US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
    }
    function shout(text, at) {
      if (!('speechSynthesis' in window)) return;
      ssTimers.push(setTimeout(() => {
        const u = new SpeechSynthesisUtterance(text);
        const v = voice();
        if (v) u.voice = v;
        u.lang = v?.lang || 'en-US';
        u.volume = 1; u.rate = 1.05; u.pitch = 1.35;
        speechSynthesis.speak(u);
      }, at * 1000));
    }
    if ('speechSynthesis' in window) { speechSynthesis.getVoices(); speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices()); }

    return {
      play() {
        audio();
        boom(0.55); boom(0.85);
        horn(0.55, 0.22); horn(0.85, 0.22); horn(1.15, 0.7);
        clip = new Audio('sons/six-seven.mp3');
        clip.volume = 1;
        clip.play().catch(() => {
          clip = null;
          shout('SIX!', 0.3); shout('SEVEN!', 0.6);
          shout('SIX SEVEN!', 1.9); shout('SIX SEVEN!', 3.1);
        });
      },
      stop() {
        if (clip) { clip.pause(); clip = null; }
        if ('speechSynthesis' in window) speechSynthesis.cancel();
      },
    };
  })();

  function sixSeven() {
    if (!ss.hidden) return;
    store.set('arcade.found', true);
    // Succès secret « Six seven » (vérifié par le serveur, voir bonus.js)
    if (state.me) api('POST', '/api/secret', { profileId: state.me.id, key: 'arcade' }).then(() => refresh()).catch(() => {});
    ss.hidden = false;
    ss.classList.remove('closing');
    replay(ss, 'run');
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const boom = (x, y, power = 13) => fx.burst(x, y, { count: 120, power, confetti: true });
    ssTimers = [
      setTimeout(() => boom(cx - 120, cy - 40), 550),  // le 6 atterrit
      setTimeout(() => boom(cx + 120, cy - 40), 850),  // le 7 atterrit
      setTimeout(() => { boom(innerWidth * 0.15, innerHeight * 0.85, 16); boom(innerWidth * 0.85, innerHeight * 0.85, 16); }, 1200),
      setTimeout(() => boom(cx, cy, 18), 1900),
      setTimeout(closeSixSeven, 6500),
    ];
    sfx.play();
  }
  function closeSixSeven() {
    if (ss.hidden || ss.classList.contains('closing')) return;
    ssTimers.forEach(clearTimeout);
    sfx.stop();
    ss.classList.add('closing');
    setTimeout(() => {
      ss.hidden = true;
      // On emmène le joueur jusqu'au nouveau bouton
      if (state.screen === 'main') setTab('games');
      const reveal = arcadeBtn.hidden;
      arcadeBtn.hidden = false;
      if (reveal) replay(arcadeBtn, 'arcade-new');
      arcadeBtn.scrollIntoView({ block: 'center', behavior: REDUCED ? 'auto' : 'smooth' });
    }, REDUCED ? 0 : 400);
  }
  ss.addEventListener('click', closeSixSeven);
  addEventListener('keydown', (e) => { if (!ss.hidden && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); closeSixSeven(); } });

  // =========================================================
  // DÉMINEUR
  // =========================================================
  const mines = (() => {
    const LEVELS = [
      { id: 'easy', label: 'Facile', cols: 9, rows: 9, mines: 10 },
      { id: 'mid', label: 'Moyen', cols: 14, rows: 14, mines: 32 },
      { id: 'hard', label: 'Expert', cols: 18, rows: 18, mines: 62 },
    ];
    const CELL = 30;
    const NUM = [null, C.violet, C.lime, C.pink, C.gold, C.danger, C.silver, C.bronze, C.text];
    let lv, cells, placed, over, won, time, flags, opened, hover = -1, flagMode = false, press = null;

    const idx = (x, y) => y * lv.cols + x;
    const around = (i) => {
      const x = i % lv.cols, y = (i / lv.cols) | 0, out = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < lv.cols && ny < lv.rows) out.push(idx(nx, ny));
      }
      return out;
    };

    function setup(level) {
      lv = level;
      cells = Array.from({ length: lv.cols * lv.rows }, () => ({ mine: false, n: 0, open: false, flag: false, t: 0 }));
      placed = false; over = false; won = false; time = 0; flags = 0; opened = 0; flagMode = false;
      ui.size(lv.cols * CELL, lv.rows * CELL);
      ui.hideMessage();
      refreshStats();
      game.pad[0].label = '⚑ Drapeau : non';
      const padBtn = padEl.querySelector('button');
      if (padBtn) { padBtn.textContent = game.pad[0].label; padBtn.classList.remove('on'); }
    }

    // Les mines sont posées au 1er clic, jamais sur la case cliquée ni autour
    function place(first) {
      const safe = new Set([first, ...around(first)]);
      let n = lv.mines;
      while (n > 0) {
        const i = rand(cells.length);
        if (safe.has(i) || cells[i].mine) continue;
        cells[i].mine = true; n--;
      }
      cells.forEach((c, i) => { c.n = around(i).filter((j) => cells[j].mine).length; });
      placed = true;
    }

    function refreshStats() {
      ui.stat('left', lv.mines - flags);
      ui.stat('time', fmtTime(time));
    }

    // Ouverture en vague (propagation sur les cases vides)
    function reveal(start) {
      if (!placed) place(start);
      const c0 = cells[start];
      if (c0.open || c0.flag) return;
      if (c0.mine) return boom(start);
      const t0 = now();
      const queue = [[start, 0]];
      c0.open = true; c0.t = t0; opened++;
      while (queue.length) {
        const [i, d] = queue.shift();
        if (cells[i].n) continue;
        for (const j of around(i)) {
          const c = cells[j];
          if (c.open || c.flag || c.mine) continue;
          c.open = true; c.t = t0 + (REDUCED ? 0 : (d + 1) * 28); opened++;
          queue.push([j, d + 1]);
        }
      }
      if (opened === cells.length - lv.mines) win();
    }

    // Clic sur un chiffre déjà ouvert : ouvre les voisins si le bon nombre de drapeaux est posé
    function chord(i) {
      const c = cells[i];
      if (!c.open || !c.n) return;
      const nb = around(i);
      if (nb.filter((j) => cells[j].flag).length !== c.n) return;
      for (const j of nb) if (!cells[j].open && !cells[j].flag) { reveal(j); if (over) return; }
    }

    function toggleFlag(i) {
      const c = cells[i];
      if (c.open || over) return;
      c.flag = !c.flag;
      flags += c.flag ? 1 : -1;
      c.t = now();
      navigator.vibrate?.(12);
      refreshStats();
    }

    function boom(i) {
      over = true;
      const t0 = now();
      const x = i % lv.cols, y = (i / lv.cols) | 0;
      cells.forEach((c, j) => {
        if (!c.mine) return;
        const jx = j % lv.cols, jy = (j / lv.cols) | 0;
        c.open = true; c.t = t0 + (REDUCED ? 0 : Math.hypot(jx - x, jy - y) * 45);
      });
      cells[i].hit = true;
      ui.burst((x + 0.5) * CELL, (y + 0.5) * CELL, { count: 90, power: 11, colors: [C.danger, C.pink, C.gold, '#fff'] });
      ui.shake();
      setTimeout(() => {
        if (current !== game) return;
        ui.message(`<div class="kicker">// BOUM</div><h2>Tu as sauté !</h2><p class="muted">${lv.label} · ${opened} cases ouvertes en ${fmtTime(time)}</p>`,
          [{ label: 'Rejouer', primary: true, run: () => setup(lv) }, { label: 'Changer de niveau', run: chooseLevel }]);
      }, REDUCED ? 300 : 1300);
    }

    function win() {
      over = true; won = true;
      cells.forEach((c) => { if (c.mine && !c.flag) { c.flag = true; c.t = now(); } });
      flags = lv.mines;
      refreshStats();
      const record = ui.saveBest('mines-' + lv.id, Math.round(time * 10) / 10, true);
      ui.burst(ui.W / 2, ui.H / 2, { count: 140, power: 12, confetti: true });
      setTimeout(() => {
        if (current !== game) return;
        ui.message(`<div class="kicker">// TERRAIN DÉMINÉ</div><h2>Bien joué !</h2>
          <div class="arcade-final"><small>${lv.label}</small><b>${fmtTime(time)}</b></div>
          ${record ? '<div class="arcade-record">★ Nouveau record !</div>' : `<p class="muted">Record : ${fmtTime(ui.best('mines-' + lv.id))}</p>`}`,
        [{ label: 'Rejouer', primary: true, run: () => setup(lv) }, { label: 'Changer de niveau', run: chooseLevel }]);
      }, REDUCED ? 200 : 900);
    }

    function chooseLevel() {
      ui.message(`<div class="kicker">// DÉMINEUR</div><h2>Choisis ton niveau</h2>`,
        LEVELS.map((l, i) => {
          const b = ui.best('mines-' + l.id);
          return { label: `${l.label} · ${l.cols}×${l.rows}${b !== undefined ? ` · ★ ${fmtTime(b)}` : ''}`, primary: i === 0, run: () => setup(l) };
        }));
    }

    function cellAt(x, y) {
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      if (cx < 0 || cy < 0 || cx >= lv.cols || cy >= lv.rows) return -1;
      return idx(cx, cy);
    }

    const game = {
      id: 'mines', name: 'Démineur', tagline: 'Ouvre tout le terrain sans tomber sur une mine.',
      realtime: false,
      stats: [{ id: 'left', label: 'Mines' }, { id: 'time', label: 'Temps', value: '0:00' }],
      help: '<b>Clic</b> : ouvrir · <b>Clic droit</b> : drapeau · <b>Clic sur un chiffre</b> : ouvre autour si les drapeaux sont posés',
      helpTouch: '<b>Tape</b> : ouvrir · <b>Appui long</b> ou mode drapeau : poser un drapeau',
      pad: [{ label: '⚑ Drapeau : non', key: 'flag', cls: 'wide' }],
      bestLabel() {
        const b = LEVELS.map((l) => [l, getBest('mines-' + l.id)]).filter(([, v]) => v !== undefined);
        return b.length ? b.map(([l, v]) => `${l.label} ${fmtTime(v)}`).join(' · ') : '';
      },
      init() { setup(LEVELS[0]); chooseLevel(); },
      playing: () => placed && !over,
      key(k, down) {
        if (!down) return;
        if (k === 'flag' || k === 'f') {
          flagMode = !flagMode;
          const b = padEl.querySelector('button');
          if (b) { b.textContent = `⚑ Drapeau : ${flagMode ? 'oui' : 'non'}`; b.classList.toggle('on', flagMode); }
        }
      },
      pointer(type, x, y, e) {
        if (over || !msgEl.hidden) { press = null; return; }
        const i = cellAt(x, y);
        if (type === 'move' || type === 'leave') { hover = type === 'leave' ? -1 : i; if (press && press.i !== i) { clearTimeout(press.timer); press = null; } return; }
        if (type === 'cancel') { if (press) clearTimeout(press.timer); press = null; return; }
        if (i < 0) return;
        if (type === 'down') {
          if (e.button === 2) { toggleFlag(i); return; }
          press = { i, long: false, timer: e.pointerType === 'mouse' ? 0 : setTimeout(() => { if (press) { press.long = true; toggleFlag(i); } }, 420) };
        }
        if (type === 'up' && press && press.i === i && e.button !== 2) {
          clearTimeout(press.timer);
          if (!press.long) {
            if (flagMode && !cells[i].open) toggleFlag(i);
            else if (cells[i].open) chord(i);
            else reveal(i);
            refreshStats();
          }
          press = null;
        }
      },
      update(dt) {
        if (placed && !over) { time += dt; ui.stat('time', fmtTime(time)); }
      },
      draw(g, t) {
        g.fillStyle = C.bg; g.fillRect(0, 0, ui.W, ui.H);
        const tn = now();
        for (let i = 0; i < cells.length; i++) {
          const c = cells[i];
          const x = (i % lv.cols) * CELL, y = ((i / lv.cols) | 0) * CELL;
          const shown = c.open && tn >= c.t;
          if (!shown) {
            const grad = g.createLinearGradient(x, y, x, y + CELL);
            grad.addColorStop(0, '#2a1650'); grad.addColorStop(1, C.bg2);
            g.fillStyle = grad;
            bevel(g, x + 1.5, y + 1.5, CELL - 3, CELL - 3, 6); g.fill();
            g.strokeStyle = i === hover && !over ? C.violet : 'rgba(185,140,255,.28)';
            g.lineWidth = 1; g.stroke();
            if (c.flag) {
              const pop = REDUCED ? 1 : Math.min(1, (tn - c.t) / 180);
              const s = 0.6 + 0.4 * pop;
              g.save(); g.translate(x + CELL / 2, y + CELL / 2); g.scale(s, s);
              g.strokeStyle = C.text; g.lineWidth = 2; g.beginPath(); g.moveTo(-4, 9); g.lineTo(-4, -9); g.stroke();
              glow(g, C.pink, 10); g.fillStyle = C.pink;
              g.beginPath(); g.moveTo(-4, -9); g.lineTo(8, -4); g.lineTo(-4, 1); g.closePath(); g.fill();
              noGlow(g); g.restore();
              if (over && !won && !c.mine) { g.strokeStyle = C.danger; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 7, y + 7); g.lineTo(x + CELL - 7, y + CELL - 7); g.moveTo(x + CELL - 7, y + 7); g.lineTo(x + 7, y + CELL - 7); g.stroke(); }
            }
            continue;
          }
          const age = tn - c.t;
          const k = REDUCED ? 1 : Math.min(1, age / 160);
          g.fillStyle = c.hit ? 'rgba(255,61,110,.35)' : '#0f0820';
          g.fillRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
          if (age < 260 && !REDUCED) { g.fillStyle = `rgba(185,140,255,${0.35 * (1 - age / 260)})`; g.fillRect(x, y, CELL, CELL); }
          g.save(); g.translate(x + CELL / 2, y + CELL / 2); g.scale(0.5 + 0.5 * k, 0.5 + 0.5 * k);
          if (c.mine) {
            glow(g, C.danger, 14); g.fillStyle = C.danger;
            g.beginPath(); g.arc(0, 0, 6.5, 0, Math.PI * 2); g.fill();
            g.strokeStyle = C.danger; g.lineWidth = 2; g.beginPath();
            for (let a = 0; a < 8; a++) { const r = a * Math.PI / 4; g.moveTo(Math.cos(r) * 6, Math.sin(r) * 6); g.lineTo(Math.cos(r) * 10.5, Math.sin(r) * 10.5); }
            g.stroke(); noGlow(g);
            g.fillStyle = '#fff'; g.beginPath(); g.arc(-2, -2, 1.8, 0, Math.PI * 2); g.fill();
          } else if (c.n) {
            text(g, String(c.n), 0, 1, { size: 18, color: NUM[c.n] });
          }
          g.restore();
        }
        if (won && !REDUCED) { // balayage lumineux de victoire
          const p = ((t / 900) % 1) * (ui.W + ui.H);
          const grad = g.createLinearGradient(p - 80, 0, p, ui.H);
          grad.addColorStop(0, 'rgba(182,255,59,0)'); grad.addColorStop(0.5, 'rgba(182,255,59,.16)'); grad.addColorStop(1, 'rgba(182,255,59,0)');
          g.fillStyle = grad; g.fillRect(0, 0, ui.W, ui.H);
        }
      },
      destroy() { if (press) clearTimeout(press.timer); press = null; hover = -1; },
    };
    return game;
  })();

  // =========================================================
  // BLOCS NÉON (blocs qui tombent : complète des lignes)
  // =========================================================
  const stack = (() => {
    const COLS = 10, ROWS = 20, CELL = 24, SIDE = 120;
    const SHAPES = {
      I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
      O: [[1, 1], [1, 1]],
      T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
      S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
      Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
      J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
      L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    };
    const COLOR = { I: C.violet, O: C.gold, T: C.pink, S: C.lime, Z: C.danger, J: C.silver, L: C.bronze };
    const POINTS = [0, 100, 300, 500, 800];
    let grid, piece, queue, bag, score, lines, level, fall, lockT, lockMoves, clearing, dead, held, softDrop;

    const rotate = (m) => m[0].map((_, c) => m.map((row) => row[c]).reverse());
    const rotateCcw = (m) => m[0].map((_, c) => m.map((row) => row[row.length - 1 - c]));
    function nextType() {
      if (!bag.length) { bag = Object.keys(SHAPES); for (let i = bag.length - 1; i > 0; i--) { const j = rand(i + 1); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
      return bag.pop();
    }
    function fits(m, px, py) {
      for (let y = 0; y < m.length; y++) for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue;
        const gx = px + x, gy = py + y;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return false;
        if (gy >= 0 && grid[gy][gx]) return false;
      }
      return true;
    }
    function spawn() {
      const type = queue.shift();
      queue.push(nextType());
      const m = SHAPES[type];
      piece = { type, m, x: Math.floor((COLS - m[0].length) / 2), y: type === 'I' ? -1 : 0 };
      lockT = 0; lockMoves = 0; fall = 0;
      if (!fits(piece.m, piece.x, piece.y)) end();
    }
    const grounded = () => !fits(piece.m, piece.x, piece.y + 1);
    function moved() { if (grounded() && lockMoves < 15) { lockT = 0; lockMoves++; } }
    function shift(dx) { if (piece && fits(piece.m, piece.x + dx, piece.y)) { piece.x += dx; moved(); return true; } return false; }
    function turn(ccw) {
      if (!piece || piece.type === 'O') return;
      const m = ccw ? rotateCcw(piece.m) : rotate(piece.m);
      for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]) {
        if (fits(m, piece.x + dx, piece.y + dy)) { piece.m = m; piece.x += dx; piece.y += dy; moved(); return; }
      }
    }
    const ghostY = () => { let y = piece.y; while (fits(piece.m, piece.x, y + 1)) y++; return y; };
    function hardDrop() {
      if (!piece) return;
      const y = ghostY();
      score += (y - piece.y) * 2;
      piece.y = y;
      lock(true);
    }
    function lock(hard) {
      for (let y = 0; y < piece.m.length; y++) for (let x = 0; x < piece.m[y].length; x++) {
        if (!piece.m[y][x]) continue;
        if (piece.y + y < 0) { end(); return; }
        grid[piece.y + y][piece.x + x] = piece.type;
      }
      if (hard) ui.burst((piece.x + piece.m[0].length / 2) * CELL, (piece.y + piece.m.length) * CELL, { count: 14, power: 4, colors: [COLOR[piece.type], '#fff'] });
      piece = null;
      const full = [];
      grid.forEach((row, y) => { if (row.every(Boolean)) full.push(y); });
      if (full.length) { clearing = { rows: full, t: 0 }; }
      else spawn();
      updateStats();
    }
    function finishClear() {
      const n = clearing.rows.length;
      for (const y of clearing.rows) {
        ui.burst(COLS * CELL / 2, (y + 0.5) * CELL, { count: 22 * n, power: 7 + n, colors: [C.violet, C.pink, C.lime, '#fff'] });
      }
      grid = grid.filter((_, y) => !clearing.rows.includes(y));
      while (grid.length < ROWS) grid.unshift(Array(COLS).fill(null));
      score += POINTS[n] * level;
      lines += n;
      const newLevel = 1 + Math.floor(lines / 10);
      if (newLevel > level) { level = newLevel; ui.burst(COLS * CELL / 2, ROWS * CELL / 2, { count: 80, power: 11, confetti: true }); }
      if (n === 4) ui.shake();
      clearing = null;
      spawn();
      updateStats();
    }
    function updateStats() { ui.stat('score', score); ui.stat('lines', lines); ui.stat('level', level); }
    function end() {
      if (dead) return;
      dead = true; piece = null;
      ui.shake();
      setTimeout(() => {
        if (current !== game) return;
        ui.gameOver({ title: 'La pile a débordé', score, scoreLabel: `Score · ${lines} lignes`, bestId: 'stack' });
      }, REDUCED ? 200 : 900);
    }
    const gravity = () => Math.max(0.05, 0.8 * Math.pow(0.85, level - 1));

    function drawBlock(g, x, y, color, alpha = 1) {
      g.globalAlpha = alpha;
      g.fillStyle = color;
      bevel(g, x + 1, y + 1, CELL - 2, CELL - 2, 5); g.fill();
      g.fillStyle = 'rgba(11,6,20,.45)'; g.fillRect(x + 6, y + 6, CELL - 12, CELL - 12);
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 5, y + 3, CELL - 10, 2);
      g.globalAlpha = 1;
    }
    function drawShape(g, m, px, py, color, cell = CELL) {
      for (let y = 0; y < m.length; y++) for (let x = 0; x < m[y].length; x++) if (m[y][x]) {
        if (cell === CELL) drawBlock(g, px + x * cell, py + y * cell, color);
        else { g.fillStyle = color; bevel(g, px + x * cell + 1, py + y * cell + 1, cell - 2, cell - 2, 3); g.fill(); }
      }
    }

    const game = {
      id: 'stack', name: 'Blocs néon', tagline: 'Empile les blocs qui tombent et complète des lignes.',
      realtime: true,
      stats: [{ id: 'score', label: 'Score' }, { id: 'lines', label: 'Lignes' }, { id: 'level', label: 'Niveau', value: 1 }],
      help: '<b>← →</b> : déplacer · <b>↑</b> ou <b>X</b> : tourner · <b>Z</b>/<b>W</b> : tourner à gauche · <b>↓</b> : descendre · <b>Espace</b> : lâcher · <b>P</b> : pause',
      helpTouch: 'Utilise les boutons sous le jeu. <b>⤓</b> lâche le bloc d\'un coup.',
      pad: [
        { label: '◀', key: 'arrowleft', aria: 'Gauche' }, { label: '↻', key: 'arrowup', aria: 'Tourner' },
        { label: '▶', key: 'arrowright', aria: 'Droite' }, { label: '▼', key: 'arrowdown', aria: 'Descendre' },
        { label: '⤓', key: ' ', aria: 'Lâcher' },
      ],
      bestLabel() { const b = getBest('stack'); return b !== undefined ? `${b} pts` : ''; },
      init() {
        ui.size(COLS * CELL + SIDE, ROWS * CELL);
        grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
        bag = []; queue = [nextType(), nextType(), nextType()];
        score = 0; lines = 0; level = 1; clearing = null; dead = false; held = {}; softDrop = false;
        spawn(); updateStats();
      },
      playing: () => !dead,
      key(k, down) {
        if (k === 'arrowleft' || k === 'arrowright') {
          if (down) { held[k] = { t: 0, rep: false }; if (!clearing) shift(k === 'arrowleft' ? -1 : 1); }
          else delete held[k];
        }
        if (k === 'arrowdown') softDrop = down;
        if (!down || dead || clearing || !piece) return;
        if (k === 'arrowup' || k === 'x') turn(false);
        if (k === 'z' || k === 'w') turn(true);
        if (k === ' ') hardDrop();
      },
      update(dt) {
        if (dead) return;
        if (clearing) { clearing.t += dt; if (clearing.t > (REDUCED ? 0.05 : 0.28)) finishClear(); return; }
        if (!piece) return;
        // Répétition quand on garde la flèche enfoncée
        for (const k of Object.keys(held)) {
          const h = held[k]; h.t += dt;
          const delay = h.rep ? 0.045 : 0.16;
          if (h.t >= delay) { h.t = 0; h.rep = true; shift(k === 'arrowleft' ? -1 : 1); }
        }
        fall += dt;
        const interval = softDrop ? Math.min(0.04, gravity()) : gravity();
        while (fall >= interval && piece) {
          fall -= interval;
          if (!grounded()) { piece.y++; if (softDrop) { score += 1; updateStats(); } }
          else break;
        }
        if (piece && grounded()) { lockT += dt; if (lockT >= 0.5) lock(false); }
      },
      draw(g, t) {
        const bw = COLS * CELL;
        g.fillStyle = C.bg; g.fillRect(0, 0, ui.W, ui.H);
        // Puits : grille légère + bord néon
        g.fillStyle = '#0f0820'; g.fillRect(0, 0, bw, ui.H);
        g.strokeStyle = 'rgba(185,140,255,.07)'; g.lineWidth = 1; g.beginPath();
        for (let x = 1; x < COLS; x++) { g.moveTo(x * CELL + 0.5, 0); g.lineTo(x * CELL + 0.5, ui.H); }
        for (let y = 1; y < ROWS; y++) { g.moveTo(0, y * CELL + 0.5); g.lineTo(bw, y * CELL + 0.5); }
        g.stroke();
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
          const v = grid[y][x];
          if (!v) continue;
          if (clearing?.rows.includes(y)) {
            const k = REDUCED ? 1 : clearing.t / 0.28;
            drawBlock(g, x * CELL, y * CELL, '#fff', 1 - k * 0.8);
          } else drawBlock(g, x * CELL, y * CELL, dead ? '#3a2a55' : COLOR[v]);
        }
        if (piece) {
          const gy = ghostY();
          g.strokeStyle = COLOR[piece.type]; g.globalAlpha = 0.45; g.lineWidth = 1.5;
          for (let y = 0; y < piece.m.length; y++) for (let x = 0; x < piece.m[y].length; x++) if (piece.m[y][x]) {
            bevel(g, (piece.x + x) * CELL + 2.5, (gy + y) * CELL + 2.5, CELL - 5, CELL - 5, 4); g.stroke();
          }
          g.globalAlpha = 1;
          glow(g, COLOR[piece.type], 14);
          drawShape(g, piece.m, piece.x * CELL, piece.y * CELL, COLOR[piece.type]);
          noGlow(g);
        }
        g.strokeStyle = C.violet; g.lineWidth = 2; glow(g, C.violet, 10);
        g.beginPath(); g.moveTo(1, 0); g.lineTo(1, ui.H - 1); g.lineTo(bw - 1, ui.H - 1); g.lineTo(bw - 1, 0); g.stroke();
        noGlow(g);
        // Panneau de droite : blocs suivants
        const sx = bw + 14;
        text(g, 'SUIVANT', sx, 18, { size: 12, color: C.violet, align: 'left' });
        queue.forEach((type, i) => {
          const m = SHAPES[type], cell = i ? 12 : 16;
          const w = m[0].length * cell;
          drawShape(g, m, sx + (SIDE - 28 - w) / 2, 34 + i * 64 + (type === 'I' ? -cell / 2 : 0), COLOR[type], cell);
        });
        text(g, 'NIVEAU', sx, 250, { size: 12, color: C.violet, align: 'left' });
        text(g, String(level), sx, 278, { size: 30, color: C.text, align: 'left', blur: 10 });
        text(g, 'LIGNES', sx, 320, { size: 12, color: C.violet, align: 'left' });
        text(g, String(lines), sx, 348, { size: 30, color: C.lime, align: 'left', blur: 10 });
        const b = getBest('stack');
        if (b !== undefined) {
          text(g, 'RECORD', sx, 390, { size: 12, color: C.violet, align: 'left' });
          text(g, String(b), sx, 414, { size: 20, color: C.gold, align: 'left' });
        }
      },
      destroy() { held = {}; softDrop = false; },
    };
    return game;
  })();

  // =========================================================
  // CRYPTE (labyrinthe : la cloche ramasse les notes et fuit les chauves-souris)
  // =========================================================
  const crypt = (() => {
    // # mur · . note · o grand carillon · H nid des chauves-souris · - porte du nid · P départ
    const MAP = [
      '###################',
      '#o..#.........#..o#',
      '#.#.#.###.###.#.#.#',
      '#.................#',
      '#.##.#.##-##.#.##.#',
      '#....#.#HHH#.#....#',
      '##.#.#.#####.#.#.##',
      '#..#...........#..#',
      '#.##.##.###.##.##.#',
      '...................',
      '#.##.##.###.##.##.#',
      '#..#...........#..#',
      '##.#.#.#####.#.#.##',
      '#o...#.......#...o#',
      '#.##.#.##.##.#.##.#',
      '#........P........#',
      '#.#.#.###.###.#.#.#',
      '#.................#',
      '###################',
    ];
    const COLS = MAP[0].length, ROWS = MAP.length, T = 24;
    const DIRS = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];
    const KEYDIR = { arrowup: 0, arrowleft: 1, arrowdown: 2, arrowright: 3, z: 0, q: 1, s: 2, d: 3, w: 0, a: 1 };
    const EXIT = { x: 9, y: 3 }, NEST = { x: 9, y: 5 };
    const BATS = [
      { color: C.pink, corner: { x: COLS - 2, y: 0 } },
      { color: C.violet, corner: { x: 1, y: 0 } },
      { color: C.danger, corner: { x: COLS - 2, y: ROWS } },
      { color: C.bronze, corner: { x: 1, y: ROWS } },
    ];
    const PHASES = [6, 20, 6, 20, 5, Infinity]; // dispersion / chasse en alternance
    const wall = (x, y) => y < 0 || y >= ROWS || (x < 0 || x >= COLS ? MAP[y][0] === '#' : MAP[y][x] === '#');
    const cell = (x, y) => (x < 0 || x >= COLS || y < 0 || y >= ROWS ? ' ' : MAP[y][x]);
    let readyText = 'PRÊT ?', maze, notes, left, player, bats, score, lives, level, phase, phaseT, fright, combo, mode, modeT, startPos, swipe;

    // Murs dessinés une seule fois (traits néon le long des bords, coins raccordés)
    function buildMaze() {
      const k = 3;
      const cv = document.createElement('canvas');
      cv.width = COLS * T * k; cv.height = ROWS * T * k;
      const g = cv.getContext('2d');
      g.scale(k, k);
      g.fillStyle = C.bg; g.fillRect(0, 0, COLS * T, ROWS * T);
      const I = 4; // retrait du trait par rapport au bord de la case
      const segs = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (!wall(x, y)) continue;
        for (const d of DIRS) {
          if (wall(x + d.x, y + d.y)) continue;
          // bord de la case du côté d (ouvert) ; on longe le bord perpendiculairement
          const p = { x: -d.y, y: d.x }; // direction le long du bord
          const cx = x * T + T / 2 + d.x * (T / 2 - I), cy = y * T + T / 2 + d.y * (T / 2 - I);
          const end = (s) => {
            const nx = x + p.x * s, ny = y + p.y * s;
            const ext = !wall(nx, ny) ? -I : wall(nx + d.x, ny + d.y) ? I : 0;
            return { x: cx + p.x * s * (T / 2 + ext), y: cy + p.y * s * (T / 2 + ext) };
          };
          segs.push([end(-1), end(1)]);
        }
      }
      const stroke = (w, color, blur) => {
        g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; glow(g, C.violet, blur);
        g.beginPath(); for (const [a, b] of segs) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } g.stroke();
      };
      stroke(3, 'rgba(185,140,255,.55)', 12);
      stroke(1.6, C.violet, 4);
      noGlow(g);
      // Porte du nid
      g.strokeStyle = C.pink; g.lineWidth = 3; glow(g, C.pink, 10);
      g.beginPath(); g.moveTo(9 * T + 2, 4 * T + T / 2); g.lineTo(10 * T - 2, 4 * T + T / 2); g.stroke();
      noGlow(g);
      return cv;
    }

    function passable(x, y, e) {
      if (wall(x, y)) return false;
      const ch = cell(x, y);
      if (ch === 'H' || ch === '-') return !!e.bat && (e.mode === 'home' || e.mode === 'leave' || e.mode === 'eaten');
      return true;
    }

    // Avance une entité de `dist` cases ; onArrive est appelé à chaque centre de case
    function move(e, dist, onArrive) {
      let guard = 0;
      while (dist > 1e-6 && guard++ < 10) {
        const dx = e.tx - e.x, dy = e.ty - e.y, d = Math.abs(dx) + Math.abs(dy);
        if (d <= dist) {
          e.x = e.tx; e.y = e.ty; dist -= d;
          if (e.x <= -1) { e.x = COLS; e.tx = COLS - 1; continue; } // tunnel
          if (e.x >= COLS) { e.x = -1; e.tx = 0; continue; }
          onArrive(e);
          if (e.tx === e.x && e.ty === e.y) break;
        } else {
          e.x += Math.sign(dx) * dist; e.y += Math.sign(dy) * dist; dist = 0;
        }
      }
    }
    function aim(e, d) { e.dir = d; e.tx = e.x + d.x; e.ty = e.y + d.y; }
    // Demi-tour, même au milieu d'un couloir : la cible devient la case qu'on vient de quitter
    function reverse(e) {
      const d = { x: -e.dir.x, y: -e.dir.y };
      e.dir = d;
      if (e.tx === e.x && e.ty === e.y) return;
      e.tx = d.x > 0 ? Math.ceil(e.x) : d.x < 0 ? Math.floor(e.x) : Math.round(e.x);
      e.ty = d.y > 0 ? Math.ceil(e.y) : d.y < 0 ? Math.floor(e.y) : Math.round(e.y);
    }

    function resetPositions() {
      player = { x: startPos.x, y: startPos.y, tx: startPos.x, ty: startPos.y, dir: DIRS[1], want: 1, moving: false, swing: 0 };
      bats = BATS.map((b, i) => {
        const p = i === 0 ? EXIT : { x: 7 + i, y: 5 };
        return { ...b, bat: true, i, x: p.x, y: p.y, tx: p.x, ty: p.y, dir: DIRS[1], mode: i === 0 ? 'scatter' : 'home', wait: [0, 1.5, 4.5, 7.5][i] / (1 + (level - 1) * 0.2) };
      });
      phase = 0; phaseT = 0; fright = 0; combo = 0;
    }

    function setupLevel() {
      notes = new Map(); left = 0;
      MAP.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === '.' || ch === 'o') { notes.set(y * COLS + x, ch); left++; }
        if (ch === 'P') startPos = { x, y };
      }));
      resetPositions();
      mode = 'ready'; modeT = 1.8;
      readyText = level > 1 ? `NIVEAU ${level}` : 'PRÊT ?';
    }

    const globalMode = () => (phase % 2 === 0 ? 'scatter' : 'chase');
    const speed = (base) => base * (1 + Math.min(level - 1, 6) * 0.06);

    function batTarget(b) {
      const p = { x: Math.round(player.x), y: Math.round(player.y) };
      if (b.mode === 'leave') return EXIT;
      if (b.mode === 'eaten') return NEST;
      if (b.mode === 'scatter') return b.corner;
      if (b.i === 1) return { x: p.x + player.dir.x * 4, y: p.y + player.dir.y * 4 };
      if (b.i === 2 && Math.hypot(b.x - p.x, b.y - p.y) < 6) return b.corner;
      if (b.i === 3 && Math.random() < 0.35) return { x: rand(COLS), y: rand(ROWS) };
      return p;
    }

    function batArrive(b) {
      if (b.mode === 'leave' && b.x === EXIT.x && b.y === EXIT.y) b.mode = fright > 0 && !b.calm ? 'fright' : globalMode();
      if (b.mode === 'eaten' && b.x === NEST.x && b.y === NEST.y) { b.mode = 'home'; b.wait = 1; b.calm = true; b.tx = b.x; b.ty = b.y; return; }
      if (b.mode === 'home') { b.tx = b.x; b.ty = b.y; return; }
      const back = (d) => d.x === -b.dir.x && d.y === -b.dir.y;
      let opts = DIRS.filter((d) => passable(b.x + d.x, b.y + d.y, b) && !back(d));
      if (!opts.length) opts = DIRS.filter((d) => passable(b.x + d.x, b.y + d.y, b));
      if (!opts.length) return;
      let pick;
      if (b.mode === 'fright') pick = opts[rand(opts.length)];
      else {
        const tg = batTarget(b);
        let bestD = Infinity;
        for (const d of opts) {
          const dd = (b.x + d.x - tg.x) ** 2 + (b.y + d.y - tg.y) ** 2 + Math.random() * 0.01;
          if (dd < bestD) { bestD = dd; pick = d; }
        }
      }
      aim(b, pick);
    }

    function playerArrive(e) {
      const key = e.y * COLS + e.x;
      const n = notes.get(key);
      if (n) {
        notes.delete(key); left--;
        if (n === 'o') powerUp(e);
        else score += 10;
        ui.stat('score', score);
        if (!left) { mode = 'clear'; modeT = REDUCED ? 0.6 : 1.8; ui.burst(ui.W / 2, ui.H / 2, { count: 120, power: 12, confetti: true }); return; }
      }
      const want = DIRS[e.want];
      if (passable(e.x + want.x, e.y + want.y, e)) aim(e, want);
      else if (passable(e.x + e.dir.x, e.y + e.dir.y, e)) aim(e, e.dir);
      else { e.tx = e.x; e.ty = e.y; }
    }

    function powerUp(e) {
      score += 50;
      combo = 0;
      fright = Math.max(2, 7 - (level - 1) * 0.8);
      for (const b of bats) {
        b.calm = false;
        if (b.mode === 'scatter' || b.mode === 'chase') { b.mode = 'fright'; reverse(b); }
      }
      ui.burst((e.x + 0.5) * T, (e.y + 0.5) * T, { count: 40, power: 7, colors: [C.gold, '#fff', C.lime] });
    }

    function hitCheck() {
      for (const b of bats) {
        if (b.mode === 'home' || b.mode === 'eaten') continue;
        if (Math.abs(b.x - player.x) + Math.abs(b.y - player.y) > 0.75) continue;
        if (b.mode === 'fright') {
          const pts = 200 * 2 ** combo++;
          score += pts; ui.stat('score', score);
          b.mode = 'eaten';
          b.popup = { pts, x: b.x, y: b.y, t: 1 };
          ui.burst((b.x + 0.5) * T, (b.y + 0.5) * T, { count: 50, power: 8, colors: [b.color, '#fff'] });
        } else {
          mode = 'dying'; modeT = REDUCED ? 0.6 : 1.4;
          ui.burst((player.x + 0.5) * T, (player.y + 0.5) * T, { count: 80, power: 10, colors: [C.gold, C.danger, '#fff'] });
          ui.shake();
          return;
        }
      }
    }

    function drawBell(g, x, y, tilt, s = 1) {
      g.save(); g.translate(x, y); g.rotate(tilt); g.scale(s, s);
      glow(g, C.gold, 14); g.fillStyle = C.gold;
      g.beginPath();
      g.moveTo(-8, 6); g.lineTo(-6, 3); g.bezierCurveTo(-6, -7, -3.5, -8, 0, -8);
      g.bezierCurveTo(3.5, -8, 6, -7, 6, 3); g.lineTo(8, 6); g.closePath(); g.fill();
      noGlow(g);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-3.5, -5, 1.6, 7);
      g.strokeStyle = C.gold; g.lineWidth = 1.6; g.beginPath(); g.arc(0, -9.5, 2, 0, Math.PI * 2); g.stroke();
      g.fillStyle = C.pink; g.beginPath(); g.arc(Math.sin(tilt) * -4, 8.5, 2.3, 0, Math.PI * 2); g.fill();
      g.restore();
    }

    function drawBat(g, b, t) {
      const x = (b.x + 0.5) * T, y = (b.y + 0.5) * T + (b.mode === 'home' ? Math.sin(t / 220 + b.i) * 2.5 : 0);
      const flap = REDUCED ? 0.3 : Math.sin(t / 70 + b.i * 2);
      const ending = b.mode === 'fright' && fright < 1.8 && Math.floor(t / 160) % 2;
      const body = b.mode === 'fright' ? (ending ? '#f4eeff' : '#3a2a7a') : b.color;
      const eye = b.mode === 'fright' ? C.lime : '#fff';
      g.save(); g.translate(x, y);
      if (b.mode !== 'eaten') {
        glow(g, b.mode === 'fright' ? C.lime : b.color, 12);
        g.fillStyle = body;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(s * 3, -2);
          g.lineTo(s * 11, -6 + flap * 4);
          g.lineTo(s * 10, 1 + flap * 2);
          g.lineTo(s * 7, -1 + flap);
          g.lineTo(s * 5, 3);
          g.closePath(); g.fill();
        }
        g.beginPath(); g.ellipse(0, 0, 4.5, 6, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(-3.5, -4); g.lineTo(-2.5, -8.5); g.lineTo(-1, -5); g.moveTo(3.5, -4); g.lineTo(2.5, -8.5); g.lineTo(1, -5); g.fill();
        noGlow(g);
      }
      const lx = b.dir.x * 1.2, ly = b.dir.y * 1.2;
      g.fillStyle = eye; glow(g, eye, 6);
      g.beginPath(); g.arc(-1.8 + lx, -1.5 + ly, 1.3, 0, Math.PI * 2); g.arc(1.8 + lx, -1.5 + ly, 1.3, 0, Math.PI * 2); g.fill();
      noGlow(g);
      g.restore();
    }

    const game = {
      id: 'crypt', name: 'Crypte', tagline: 'Fais sonner toutes les notes de la crypte sans croiser les chauves-souris.',
      realtime: true,
      stats: [{ id: 'score', label: 'Score' }, { id: 'level', label: 'Niveau', value: 1 }, { id: 'lives', label: 'Vies', value: '🔔🔔🔔' }],
      help: '<b>Flèches</b> ou <b>ZQSD</b> : se déplacer · Les <b>grands carillons</b> dorés font fuir les chauves-souris : attrape-les ! · <b>P</b> : pause',
      helpTouch: 'Glisse le doigt sur le jeu ou utilise les flèches. Les <b>grands carillons</b> dorés font fuir les chauves-souris.',
      pad: [
        { label: '▲', key: 'arrowup', aria: 'Haut', cls: 'pad-up' }, { label: '◀', key: 'arrowleft', aria: 'Gauche', cls: 'pad-left' },
        { label: '▼', key: 'arrowdown', aria: 'Bas', cls: 'pad-down' }, { label: '▶', key: 'arrowright', aria: 'Droite', cls: 'pad-right' },
      ],
      bestLabel() { const b = getBest('crypt'); return b !== undefined ? `${b} pts` : ''; },
      init() {
        maze = buildMaze();
        ui.size(COLS * T, ROWS * T);
        score = 0; lives = 3; level = 1;
        setupLevel();
        ui.stat('score', 0); ui.stat('level', 1); ui.stat('lives', '🔔'.repeat(lives));
      },
      playing: () => mode !== 'over',
      key(k, down) {
        if (!down || !(k in KEYDIR)) return;
        player.want = KEYDIR[k];
        const d = DIRS[player.want];
        if (d.x === -player.dir.x && d.y === -player.dir.y) reverse(player);
      },
      pointer(type, x, y) {
        if (type === 'down') swipe = { x, y };
        if (type === 'move' && swipe) {
          const dx = x - swipe.x, dy = y - swipe.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) > 14) {
            game.key(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'arrowright' : 'arrowleft') : (dy > 0 ? 'arrowdown' : 'arrowup'), true);
            swipe = { x, y };
          }
        }
        if (type === 'up' || type === 'cancel' || type === 'leave') swipe = null;
      },
      update(dt) {
        if (mode === 'over') return;
        for (const b of bats) if (b.popup) { b.popup.t -= dt; if (b.popup.t <= 0) b.popup = null; }
        if (mode === 'ready') { modeT -= dt; if (modeT <= 0) mode = 'play'; return; }
        if (mode === 'clear') {
          modeT -= dt;
          if (modeT <= 0) { level++; ui.stat('level', level); setupLevel(); }
          return;
        }
        if (mode === 'dying') {
          modeT -= dt;
          if (modeT <= 0) {
            lives--;
            ui.stat('lives', lives ? '🔔'.repeat(lives) : '—');
            if (!lives) {
              mode = 'over';
              ui.gameOver({ title: 'Les chauves-souris ont gagné', score, scoreLabel: `Score · niveau ${level}`, bestId: 'crypt' });
            } else { resetPositions(); mode = 'ready'; modeT = 1.5; readyText = 'PRÊT ?'; }
          }
          return;
        }
        // Alternance dispersion / chasse (gelée pendant la peur)
        if (fright > 0) {
          fright -= dt;
          if (fright <= 0) for (const b of bats) if (b.mode === 'fright') b.mode = globalMode();
        } else {
          phaseT += dt;
          if (phaseT >= PHASES[phase]) {
            phaseT = 0; phase = Math.min(phase + 1, PHASES.length - 1);
            for (const b of bats) if (b.mode === 'scatter' || b.mode === 'chase') b.mode = globalMode();
          }
        }
        // Joueur
        if (player.tx === player.x && player.ty === player.y) playerArrive(player);
        const pBefore = player.x + player.y;
        move(player, speed(6.2) * dt, playerArrive);
        player.moving = player.x + player.y !== pBefore;
        player.swing += dt * (player.moving ? 1 : 0);
        if (mode !== 'play') return;
        // Chauves-souris
        for (const b of bats) {
          if (b.mode === 'home') {
            b.wait -= dt;
            if (b.wait <= 0) { b.mode = 'leave'; batArrive(b); }
            continue;
          }
          let v = b.mode === 'eaten' ? 13 : b.mode === 'fright' ? 3.6 : speed(5.6);
          if (b.y === 9 && (b.x < 3 || b.x > COLS - 4)) v *= 0.55; // ralenties dans le tunnel
          if (b.tx === b.x && b.ty === b.y) batArrive(b);
          move(b, v * dt, batArrive);
        }
        hitCheck();
      },
      draw(g, t) {
        g.drawImage(maze, 0, 0, COLS * T, ROWS * T);
        if (mode === 'clear' && !REDUCED && Math.floor(t / 180) % 2) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 0, ui.W, ui.H); }
        // Notes et grands carillons
        for (const [key, ch] of notes) {
          const x = (key % COLS + 0.5) * T, y = (Math.floor(key / COLS) + 0.5) * T;
          if (ch === 'o') {
            const r = 6 + (REDUCED ? 0 : Math.sin(t / 180) * 1.5);
            g.strokeStyle = C.gold; g.lineWidth = 2.5; glow(g, C.gold, 14);
            g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
            g.fillStyle = C.gold; g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
            noGlow(g);
          } else {
            g.fillStyle = '#d9c6ff';
            g.fillRect(x - 1.6, y - 1.6, 3.2, 3.2);
          }
        }
        for (const b of bats) drawBat(g, b, t);
        // La cloche du joueur (se balance quand elle avance)
        const px = (player.x + 0.5) * T, py = (player.y + 0.5) * T;
        if (mode === 'dying') {
          const k = 1 - Math.max(0, modeT) / 1.4;
          drawBell(g, px, py, k * 8, Math.max(0.01, 1 - k));
        } else if (mode !== 'over') {
          const tilt = REDUCED ? player.dir.x * 0.15 : player.dir.x * 0.2 + (player.moving ? Math.sin(player.swing * 14) * 0.28 : 0);
          drawBell(g, px, py, tilt);
        }
        for (const b of bats) if (b.popup) text(g, String(b.popup.pts), (b.popup.x + 0.5) * T, (b.popup.y + 0.5) * T - (1 - b.popup.t) * 14, { size: 13, color: C.lime, blur: 8 });
        if (mode === 'ready') {
          text(g, readyText, ui.W / 2, (11 + 0.5) * T, { size: 22, color: C.gold, blur: 14 });
        }
      },
      destroy() { swipe = null; },
    };
    return game;
  })();

  const GAMES = { mines, stack, crypt };
})();
