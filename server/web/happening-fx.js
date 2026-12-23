// =========================================================
// Happenings : annonce plein écran (texte énorme), petit son et lecteur ASMR.
// Partagé par le site (happening.js) et par les fenêtres du launcher, qui chargent depuis le serveur
// happening.html (annonce par-dessus le jeu) et asmr.html (son du perdant, fenêtre cachée) :
// le look et les sons changent sans mettre à jour le .exe.
// Les annonces sont préparées par le serveur (server/happening.js) : { key, theme, kicker, icon, title, text,
// sub, selfTitle, selfSub, target, duration }. theme : go (lancement), loser (perdant), win / lose (roulette),
// program (programme du week-end, server/program.js : champ days = [{ title, items: [{ time, text }] }]),
// gage (petit pop-up en bas à droite « X a envoyé tel gage à Y », gageAnnounces() de server.js : champs from, to, by, blocked, hide).
// =========================================================
window.HappeningFX = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Sons (Web Audio : rien à télécharger) ----------
  let ac = null;
  function audio() {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; ac = A ? new A() : null; }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  function tone(freq, dur, { type = 'square', gain = 0.06, at = 0, to = 0, lp = 0, vib = 0 } = {}) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + at;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    if (vib) { // vibrato (trombone triste)
      const l = a.createOscillator(), lg = a.createGain();
      l.frequency.value = 6; lg.gain.value = vib; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur);
    }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = o.connect(g);
    if (lp) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; out = out.connect(f); }
    out.connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  function noiseBuffer(a, seconds = 1) {
    const buf = a.createBuffer(1, a.sampleRate * seconds, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function boom(at = 0, gain = 0.5) { // impact : basse qui tombe + souffle
    const a = audio(); if (!a) return;
    tone(120, 0.7, { type: 'sine', gain, at, to: 38 });
    const t = a.currentTime + at;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = noiseBuffer(a, 0.6); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.5);
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    s.connect(f).connect(g).connect(a.destination); s.start(t);
  }
  const SYNTH = {
    tick: () => tone(1800, 0.03, { type: 'square', gain: 0.025 }),
    // Alarme qui monte deux fois, puis impact + accord néon
    go() {
      for (let i = 0; i < 2; i++) tone(380, 0.42, { type: 'sawtooth', gain: 0.05, at: i * 0.46, to: 1150, lp: 2600 });
      boom(0.95);
      [523, 659, 784, 1047].forEach((f) => tone(f, 0.9, { type: 'square', gain: 0.035, at: 0.95, lp: 3200 }));
      tone(1568, 0.5, { type: 'triangle', gain: 0.04, at: 1.15 });
    },
    // Trombone triste « wah wah wah waaah »
    loser() {
      [392, 370, 349].forEach((f, i) => tone(f, 0.4, { type: 'sawtooth', gain: 0.07, at: i * 0.45, lp: 1100 }));
      tone(330, 1.3, { type: 'sawtooth', gain: 0.07, at: 1.35, lp: 1100, vib: 9 });
    },
    win() {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.22, { type: 'square', gain: 0.045, at: i * 0.09 }));
      [784, 1047, 1319].forEach((f) => tone(f, 0.8, { type: 'triangle', gain: 0.04, at: 0.6 }));
    },
    // Programme du week-end : petit carillon doux (arrivée en fondu, pas d'alarme)
    program() {
      [659, 784, 988, 1319].forEach((f, i) => tone(f, 1.1, { type: 'triangle', gain: 0.045, at: i * 0.16 }));
      tone(1976, 1.4, { type: 'sine', gain: 0.02, at: 0.7 });
    },
    // Petit pop-up de gage : deux notes discrètes, il y en a souvent
    gage() {
      tone(784, 0.12, { type: 'triangle', gain: 0.035 });
      tone(1175, 0.2, { type: 'triangle', gain: 0.03, at: 0.09 });
    },
    lose() {
      boom(0, 0.35);
      tone(330, 0.3, { type: 'sawtooth', gain: 0.06, at: 0.1, to: 200, lp: 1500 });
      tone(220, 0.6, { type: 'sawtooth', gain: 0.06, at: 0.4, to: 90, lp: 1500 });
    },
  };
  // Son d'une annonce : web/sons/happening.mp3 (ou happening-loser.mp3…) s'il existe, sinon le son de synthèse
  function sound(theme) {
    let done = false;
    const fallback = () => { if (!done) { done = true; (SYNTH[theme] || SYNTH.go)(); } };
    const el = new Audio(`sons/happening${theme === 'go' ? '' : '-' + theme}.mp3`);
    el.addEventListener('error', fallback);
    el.play().then(() => { done = true; }).catch(fallback);
  }

  // ---------- Programme du week-end (theme 'program', server/program.js) : fondu, jours en colonnes ----------
  function programHtml(a) {
    const days = Array.isArray(a.days) ? a.days : [];
    return `
      <div class="hp-pg-glow"></div>
      <div class="hp-stage hp-pg">
        <div class="hp-kicker">${esc(a.kicker || 'Programme')}</div>
        <div class="hp-title">${esc(a.icon || '📅')} ${esc(a.title || '')}</div>
        <div class="hp-pg-days" style="--n:${Math.max(1, Math.min(days.length, 3))}">
          ${days.map((d, i) => `<section class="hp-pg-day" style="--i:${i}">
            ${d.title ? `<h2>${esc(d.title)}</h2>` : ''}
            <ul>${(d.items || []).map((it, j) => `<li style="--j:${j}"><b>${esc(it.time)}</b><span>${esc(it.text)}</span></li>`).join('')}</ul>
          </section>`).join('')}
        </div>
      </div>`;
  }

  // ---------- Petit pop-up « X a envoyé tel gage à Y » (theme 'gage') ----------
  // host : où l'ajouter (la pile de toasts du site) ; sans host (fenêtre du launcher), il se cale en bas à droite de l'écran
  function showGage(a, { me, sound: withSound, clickable, host }) {
    if ((a.hide || []).includes(me)) return Promise.resolve(); // ce joueur ne doit pas le voir (ex. victime de l'écran bleu)
    const b = (p) => `<b>${esc(p.name)}</b>`, gage = `<em>${esc(a.title)}</em>`;
    const iAmTarget = a.to.id === me, iAmFrom = a.from.id === me;
    const text = a.by // Uno Reverse : by renvoie le gage à celui qui l'avait envoyé
      ? `${b(a.by)} ${iAmTarget ? 'te renvoie' : 'renvoie'} ${gage}${iAmTarget ? '' : ` à ${b(a.to)}`}${a.blocked ? '… qui le bloque' : ''}`
      : a.blocked ? `${b(a.to)} a bloqué ${gage} ${iAmFrom ? '(ton gage)' : `${/^[aeiouàâäéèêëîïôöùûü]/i.test(a.from.name) ? "d'" : 'de '}${b(a.from)}`}`
        : iAmTarget ? `${b(a.from)} t'a envoyé ${gage}`
          : `${iAmFrom ? 'Tu as envoyé' : `${b(a.from)} a envoyé`} ${gage} à ${b(a.to)}`;
    const el = document.createElement('div');
    el.className = `hp-gage${a.by || a.blocked ? ' hp-shield' : ''}${iAmTarget ? ' hp-me' : ''}${host ? '' : ' hp-corner'}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `<span class="hp-g-icon">${esc(a.icon || '😈')}</span>
      <div><small>${a.by ? 'Uno Reverse' : a.blocked ? 'Bouclier' : 'Gage envoyé'}</small><p>${text}</p></div>
      <i style="animation-duration:${a.duration}ms"></i>`;
    (host || document.body).append(el);
    if (withSound) SYNTH.gage();
    return new Promise((resolve) => {
      let timer = 0;
      const close = () => { clearTimeout(timer); el.classList.add('hp-out'); setTimeout(() => { el.remove(); resolve(); }, REDUCED ? 0 : 350); };
      if (clickable) el.addEventListener('click', close, { once: true });
      timer = setTimeout(close, a.duration);
    });
  }

  // ---------- Annonce plein écran ----------
  const TAPE = { go: 'HAPPENING', loser: 'PERDANT', win: 'DOUBLÉ', lose: 'RUINÉ' };
  // a : annonce du serveur ; me : profil du joueur (« C'est toi ! ») ; opts.sound / opts.clickable
  function show(a, { me = null, sound: withSound = true, clickable = true, onBurst = null, host = null } = {}) {
    if (a.theme === 'gage') return showGage(a, { me, sound: withSound, clickable, host });
    const self = !!a.target && a.target === me;
    const title = self && a.selfTitle ? a.selfTitle : a.title;
    const sub = self && a.selfSub ? a.selfSub : a.sub;
    const duration = a.duration || 9000;
    const tape = `<span>${`${TAPE[a.theme] || 'HAPPENING'} ⚡ `.repeat(14)}</span>`;
    const el = document.createElement('div');
    el.className = `hp-overlay hp-${a.theme || 'go'}${self ? ' hp-self' : ''}`;
    const program = a.theme === 'program';
    const main = a.theme === 'loser' ? title : a.text; // le plus gros texte : le défi, ou le nom du perdant
    el.classList.toggle('hp-long', String(main || '').length > 55);
    el.setAttribute('role', 'alert');
    el.innerHTML = program ? `${programHtml(a)}<div class="hp-timer"><i style="animation-duration:${duration}ms"></i></div>` : `
      <div class="hp-flash"></div><div class="hp-rays"></div>
      <div class="hp-tape hp-top">${tape}</div><div class="hp-tape hp-bottom">${tape}</div>
      <div class="hp-stage">
        <div class="hp-kicker">⚡ ${esc(a.kicker || 'Happening')} ⚡</div>
        <div class="hp-icon">${esc(a.icon || '⚡')}</div>
        ${title ? `<div class="hp-title">${esc(title)}</div>` : ''}
        ${a.text ? `<div class="hp-text">${esc(a.text)}</div>` : ''}
        ${sub ? `<div class="hp-sub">${esc(sub)}</div>` : ''}
      </div>
      <div class="hp-timer"><i style="animation-duration:${duration}ms"></i></div>`;
    document.body.append(el);
    if (withSound) sound(a.theme);
    if (onBurst && !program) setTimeout(onBurst, REDUCED ? 0 : 900); // le programme arrive en douceur : pas de confettis
    return new Promise((resolve) => {
      let timer = 0;
      const close = () => {
        clearTimeout(timer);
        el.classList.add('hp-out');
        setTimeout(() => { el.remove(); resolve(); }, REDUCED ? 0 : program ? 900 : 450);
      };
      if (clickable) el.addEventListener('click', close, { once: true });
      timer = setTimeout(close, duration);
    });
  }

  // ---------- ASMR du perdant : web/sons/asmr.mp3 en boucle, qui tourne doucement d'une oreille à l'autre ----------
  const asmr = (() => {
    let el = null, nodes = [], tapTimer = 0, playing = false;
    function pan(a, input) { // panoramique lent gauche ↔ droite
      const p = a.createStereoPanner(), lfo = a.createOscillator(), depth = a.createGain();
      lfo.frequency.value = 0.09; depth.gain.value = 0.85;
      lfo.connect(depth).connect(p.pan); lfo.start();
      input.connect(p).connect(a.destination);
      nodes.push(p, lfo, depth);
    }
    async function running(a) {
      if (!a) return false;
      if (a.state !== 'running') await Promise.race([a.resume().catch(() => {}), wait(400)]);
      return a.state === 'running';
    }
    // Pas de fichier : chuchotement de synthèse (souffle filtré qui respire) + petits tapotements
    function synth(a) {
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), lfo = a.createOscillator(), lg = a.createGain();
      src.buffer = noiseBuffer(a, 3); src.loop = true;
      f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.9;
      g.gain.value = 0.12; lfo.frequency.value = 0.28; lg.gain.value = 0.1;
      lfo.connect(lg).connect(g.gain); lfo.start();
      src.connect(f).connect(g); pan(a, g); src.start();
      nodes.push(src, f, g, lfo, lg);
      const tap = () => {
        const t = a.currentTime, s = a.createBufferSource(), tf = a.createBiquadFilter(), tg = a.createGain(), tp = a.createStereoPanner();
        s.buffer = noiseBuffer(a, 0.05); tf.type = 'bandpass'; tf.frequency.value = 900 + Math.random() * 2400; tf.Q.value = 6;
        tg.gain.setValueAtTime(0.5, t); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); tp.pan.value = Math.random() * 2 - 1;
        s.connect(tf).connect(tg).connect(tp).connect(a.destination); s.start(t);
      };
      tapTimer = setInterval(() => { if (Math.random() < 0.6) { tap(); if (Math.random() < 0.5) setTimeout(tap, 120); } }, 700);
    }
    // true si ça joue ; false si le navigateur bloque le son (il faut un clic du joueur)
    async function start() {
      if (playing) return true;
      const a = audio();
      el = new Audio('sons/asmr.mp3');
      el.loop = true;
      try {
        await el.play();
        if (await running(a)) pan(a, a.createMediaElementSource(el));
        playing = true;
      } catch (err) {
        el = null;
        if (err && err.name === 'NotAllowedError') return false;
        if (!(await running(a))) return false; // fichier absent : son de synthèse (il faut l'audio autorisé)
        synth(a);
        playing = true;
      }
      return true;
    }
    function stop() {
      if (el) { el.pause(); el.src = ''; el = null; }
      clearInterval(tapTimer);
      for (const n of nodes) { try { n.stop?.(); } catch {} try { n.disconnect(); } catch {} }
      nodes = [];
      playing = false;
    }
    return { start, stop, get playing() { return playing; } };
  })();

  return { show, sound, asmr, SYNTH };
})();
