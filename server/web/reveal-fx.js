// =========================================================
// Le grand dévoilement du jour J : cinématique plein écran (38 s, image + musique).
// Partagée par le site (reveal.js), les fenêtres du launcher (happening-window.js) et l'aperçu de l'admin.
//
// Scénario (en secondes) : 0 coupure de courant → 1,6 terminal → 8 / 10 / 12 le glas sonne 3-2-1 et l'église
// du logo se construit → 14 la porte s'ouvre, on vole dans la nef (WebGL) et chaque fonction arrive sur un temps
// fort → 30 on traverse la rosace, elle explose → logo, cloches, feux d'artifice → 36,5 fondu vers le site.
//
// Tout est calculé à partir d'une horloge t (secondes depuis le départ, à l'heure du serveur) : tous les PC sont
// synchronisés, image et son, et une fenêtre qui charge en retard rejoint l'animation au bon endroit.
// Musique : web/sons/reveal.mp3 si le fichier existe, sinon la musique de synthèse ci-dessous (Web Audio).
// « Animations réduites » dans Windows : même déroulé et même musique, mais sans vol, secousses ni flashs.
// =========================================================
window.RevealFX = (() => {
  const LENGTH = 38; // même durée que REVEAL.length dans server/reveal.js
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ramp = (t, a, b) => clamp((t - a) / (b - a)); // 0 → 1 entre a et b
  const smooth = (x) => x * x * (3 - 2 * x);
  const mix = (a, b, k) => a + (b - a) * k;
  const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);

  const T = { off: 0.9, term: 1.6, tolls: [8, 10, 12], door: 13, drop: 14, features: 16, rest: 28, boom: 30, out: 36.5 };
  const BAR = 2; // une mesure à 120 BPM : une fonction par mesure

  // Couleurs (r, g, b de 0 à 1) : lumière de la nef pendant chaque scène
  const VIOLET = [0.73, 0.55, 1], PINK = [1, 0.31, 0.85], GOLD = [1, 0.78, 0.24], RED = [1, 0.2, 0.36], LIME = [0.71, 1, 0.23],
    ORANGE = [1, 0.5, 0.2], GREEN = [0.12, 0.85, 0.5], TEAL = [0.24, 1, 0.75];
  const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

  // ---------- Les scènes de la nef : ce qui est dévoilé (seulement les onglets du site, les secrets restent secrets) ----------
  const TICKET = (u) => `<svg viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="${u}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff3b0"/><stop offset=".35" stop-color="#ffd34d"/><stop offset=".7" stop-color="#f5a800"/><stop offset="1" stop-color="#b87400"/></linearGradient></defs>
    <path d="M8 2H112a6 6 0 0 1 6 6V25a7 7 0 0 0 0 14V56a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V39a7 7 0 0 0 0-14V8a6 6 0 0 1 6-6Z" fill="url(#${u})" stroke="#8a5a00" stroke-width="1.5"/>
    <rect x="9" y="8" width="102" height="48" rx="3" fill="none" stroke="#8a5a00" stroke-opacity=".5" stroke-dasharray="2 2"/>
    <path transform="translate(60 27)" fill="#8a5a00" d="M0-13L3.8-5.2L12.4-4L6.1 2L7.7 10.6L0 6.5L-7.7 10.6L-6.1 2L-12.4-4L-3.8-5.2Z"/>
    <text x="60" y="51" fill="#6b4400" font-size="8" font-weight="700" letter-spacing="2" text-anchor="middle" font-family="Chakra Petch, Bahnschrift, sans-serif">TICKET D'OR</text></svg>`;
  const CUP = `<svg viewBox="0 0 120 130" aria-hidden="true"><defs><linearGradient id="rvCup" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff6c8"/><stop offset=".4" stop-color="#ffc83d"/><stop offset="1" stop-color="#a86200"/></linearGradient>
    <clipPath id="rvCupC"><path d="M30 8H90V40C90 66 76 78 60 78C44 78 30 66 30 40Z"/></clipPath></defs>
    <path d="M30 18H12C12 42 20 54 36 56M90 18H108C108 42 100 54 84 56" fill="none" stroke="url(#rvCup)" stroke-width="7" stroke-linecap="round"/>
    <path d="M30 8H90V40C90 66 76 78 60 78C44 78 30 66 30 40Z" fill="url(#rvCup)"/>
    <path d="M54 76H66V96H54ZM40 96H80L86 112H34ZM28 112H92V122H28Z" fill="url(#rvCup)"/>
    <path transform="translate(60 40)" fill="#fff" fill-opacity=".85" d="M0-15L4.4-6L14.3-4.6L7.1 2.4L8.9 12.3L0 7.5L-8.9 12.3L-7.1 2.4L-14.3-4.6L-4.4-6Z"/>
    <g clip-path="url(#rvCupC)"><rect class="rv-shine" x="-40" y="-10" width="18" height="110" fill="#fff" opacity=".7" transform="skewX(-18)"/></g></svg>`;
  const face = (p) => (p?.avatar ? `<img src="${esc(p.avatar)}" alt="">` : `<b>${esc((p?.name || '?').slice(0, 2).toUpperCase())}</b>`);

  const FEATURES = [
    { title: 'Classement', line: 'Chaque point compte. Un seul finira premier.', a: VIOLET, b: GOLD, art: (players) => {
      const p = [1, 0, 2].map((i) => players[i % Math.max(1, players.length)] || null);
      return `<div class="rv-podium">${p.map((x, i) => `<div class="rv-step s${[2, 1, 3][i]}" style="--i:${i}"><span class="rv-face">${face(x)}</span><i>${[2, 1, 3][i]}</i></div>`).join('')}</div>`;
    } },
    { title: 'Trophées', line: 'Des quêtes en jeu… et en vrai.', a: GOLD, b: VIOLET, art: () => `<div class="rv-halo"></div><div class="rv-cup">${CUP}</div>
      ${['🩸', '🥇', '🎯', '🦉', '🕹️', '😈', '🛒', '💪'].map((e, i) => `<span class="rv-orbit" style="--i:${i}"><em>${e}</em></span>`).join('')}` },
    { title: "Tickets d'or", line: 'Dépense tes points, offre-toi des privilèges.', a: GOLD, b: ORANGE, art: () => `<div class="rv-ticket">${TICKET('rvTk')}</div>
      ${Array.from({ length: 16 }, (_, i) => `<span class="rv-fall" style="--x:${(i * 37) % 100};--i:${i};--s:${0.5 + ((i * 7) % 5) / 6}">${TICKET('rvT' + i)}</span>`).join('')}` },
    { title: 'Gages', line: 'Paie. Choisis ta victime. Savoure.', a: RED, b: PINK, shake: true, art: () => `<div class="rv-aim"><i></i><i></i></div><div class="rv-devil">😈</div>
      ${['10 pompes', 'Karaoké imposé', "Souris à l'envers", 'Dodo sans couette'].map((g, i) => `<span class="rv-tag g${i}" style="--i:${i}">${g}</span>`).join('')}` },
    { title: 'Casino', line: 'Double tes points… ou perds tout.', a: RED, b: GREEN, art: () => `<div class="rv-wheel"><div class="rv-slots"></div><div class="rv-hub">⛪</div></div><div class="rv-ball"><i></i></div>
      ${Array.from({ length: 10 }, (_, i) => `<span class="rv-chip" style="--i:${i};--a:${i * 36 + 12}deg"></span>`).join('')}` },
    { title: 'XP & niveaux', line: 'Plus tu joues, plus tu montes.', a: LIME, b: TEAL, art: () => `<div class="rv-hex"><small>NIV</small><b data-level>1</b></div>
      <div class="rv-tube"><i></i></div>` },
  ];
  // Toutes les scènes « titre » de la nef : [début, fin, …]
  const SCENES = [
    { from: T.drop, to: T.features, cls: 'welcome', title: 'Bienvenue', line: 'dans la vraie LAN STDID', a: VIOLET, b: PINK, art: () => '' },
    ...FEATURES.map((f, i) => ({ ...f, n: i + 1, from: T.features + i * BAR, to: T.features + (i + 1) * BAR })),
    { from: T.rest, to: T.boom, cls: 'rest', title: 'Et le reste ?', line: 'À toi de le découvrir…', a: VIOLET, b: PINK, art: () => '' },
  ];

  // ---------- Terminal : [début, texte, classe] ----------
  const CPS = 34; // caractères par seconde
  function termLines(players) {
    const names = players.slice(0, 8).map((p) => p.name).join(', ');
    return [
      [1.9, '> LAN STDID · réveil du système'],
      [2.9, names ? `> joueurs repérés : ${names}${players.length > 8 ? '…' : ''}` : '> joueurs repérés : tous'],
      [4.5, '> « c\'est juste pour télécharger les jeux »', 'dim'],
      [6.0, '> … vous y avez vraiment cru ?', 'pink'],
      [7.0, '> OUVERTURE', 'lime'],
    ];
  }

  // =========================================================
  // Musique et sons (Web Audio, rien à télécharger)
  // =========================================================
  // Fabrique les instruments sur un contexte audio et renvoie la partition : [{ t, play(heure audio) }]
  function score(ac, dest, lines) {
    const master = ac.createGain(), comp = ac.createDynamicsCompressor(), verb = ac.createConvolver(), send = ac.createGain(), pads = ac.createGain(),
      boost = ac.createGain(), limit = ac.createWaveShaper();
    master.gain.value = 0.62;
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
    // Plus de volume, puis limiteur doux : jamais de saturation, même quand tout sonne en même temps
    boost.gain.value = 1.7; limit.oversample = '2x';
    limit.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 4) * 0.97);
    const pre = ac.createGain(); pre.gain.value = 0.25; // la courbe couvre ±4
    master.connect(comp).connect(boost).connect(pre).connect(limit).connect(dest);
    // Réverbération de cathédrale : bruit qui s'éteint en 3,5 s
    const ir = ac.createBuffer(2, ac.sampleRate * 3.5, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    }
    verb.buffer = ir; send.gain.value = 0.5;
    send.connect(verb).connect(master);
    pads.connect(master); pads.connect(send);
    const hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    { const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

    function env(g, t, a, dur, peak) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    function osc(t, f, dur, { type = 'sine', g = 0.1, a = 0.006, to = 0, lp = 0, lpTo = 0, q = 0.7, detune = 0, out = master, wet = false } = {}) {
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = type; o.detune.value = detune;
      o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      env(v, t, a, dur, g);
      let n = o;
      if (lp) {
        const fl = ac.createBiquadFilter();
        fl.type = 'lowpass'; fl.Q.value = q; fl.frequency.setValueAtTime(lp, t);
        if (lpTo) fl.frequency.exponentialRampToValueAtTime(lpTo, t + dur);
        n = n.connect(fl);
      }
      n.connect(v).connect(out);
      if (wet) v.connect(send);
      o.start(t); o.stop(t + dur + 0.05);
    }
    function noise(t, dur, { g = 0.1, type = 'bandpass', f = 1000, to = 0, q = 0.8, a = 0.004, swell = false, wet = false } = {}) {
      const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), v = ac.createGain();
      s.buffer = hiss; s.loop = true;
      fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
      if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
      if (swell) { v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + dur * 0.97); v.gain.linearRampToValueAtTime(0, t + dur); } // monte puis coupe net
      else env(v, t, a, dur, g);
      s.connect(fl).connect(v).connect(master);
      if (wet) v.connect(send);
      s.start(t, Math.random()); s.stop(t + dur + 0.05);
    }
    // Cloche d'église : partiels inharmoniques d'une vraie cloche (bourdon, prime, tierce mineure, quinte, nominal…)
    function bell(t, f, g = 0.2, dur = 5) {
      [[0.5, 0.55, 1], [1, 1, 0.8], [1.19, 0.6, 0.62], [1.5, 0.4, 0.5], [2, 0.8, 0.42], [2.52, 0.3, 0.3], [3.01, 0.25, 0.22], [4.17, 0.16, 0.14]]
        .forEach(([r, amp, life]) => osc(t, f * r, dur * life, { g: g * amp * 0.5, a: 0.003, detune: rnd(4, -4), wet: true }));
      noise(t, 0.06, { g: g * 0.5, f: 3200, q: 1.5 });
    }
    const kick = (t, g = 0.9) => {
      osc(t, 150, 0.32, { g, a: 0.002, to: 42 });
      noise(t, 0.02, { g: g * 0.25, type: 'highpass', f: 3000 });
      pads.gain.setValueAtTime(0.3, t); pads.gain.linearRampToValueAtTime(1, t + 0.36); // les nappes « respirent » avec le kick
    };
    const clap = (t, g = 0.3) => { for (const d of [0, 0.012, 0.026]) noise(t + d, 0.16, { g: g * 0.6, f: 1700, q: 0.9, wet: d > 0.02 }); };
    const hat = (t, g = 0.07, dur = 0.05) => noise(t, dur, { g, type: 'highpass', f: 8500 });
    const impact = (t, g = 1) => {
      osc(t, 95, 1.8, { g: 0.9 * g, a: 0.003, to: 27 });
      noise(t, 1.6, { g: 0.55 * g, type: 'lowpass', f: 6000, to: 160, wet: true });
    };
    const chord = (t, notes, dur, g, lp = 1800, lpTo = 0) => {
      for (const n of notes) for (const d of [-11, 0, 12]) osc(t, n, dur, { type: 'sawtooth', g: g / 3, a: 0.02, lp, lpTo, detune: d, out: pads });
    };

    const ev = [];
    const at = (t, play) => ev.push({ t, play });
    const N = (m) => 440 * Math.pow(2, (m - 69) / 12); // numéro MIDI → fréquence

    // 0 – 1,6 : grésillements, puis le courant tombe
    at(0, (t) => { osc(t, 50, 0.95, { type: 'sawtooth', g: 0.1, lp: 500 }); for (const d of [0, 0.3, 0.62]) noise(t + d, 0.12, { g: 0.35, f: 2400, q: 0.5 }); });
    at(T.off, (t) => { osc(t, 1100, 0.75, { type: 'sawtooth', g: 0.22, to: 28, lp: 2600, lpTo: 90 }); osc(t, 60, 0.8, { g: 0.6, to: 24 }); noise(t, 0.05, { g: 0.6, type: 'highpass', f: 2000 }); });
    // 1,6 – 8 : bourdon grave, battement de cœur, frappe au clavier
    at(1.7, (t) => { for (const [f, d] of [[36.7, 0], [55, 6], [73.4, -7]]) osc(t, f, 6.6, { type: 'sawtooth', g: 0.13, a: 3, lp: 110, lpTo: 620, detune: d, wet: true }); });
    for (let s = 2.5; s < 7.6; s += 1) at(s, (t) => { osc(t, 62, 0.22, { g: 0.55, to: 38 }); osc(t + 0.2, 54, 0.2, { g: 0.35, to: 34 }); });
    for (const [start, text] of lines) for (let i = 0; i < text.length; i++) if (text[i] !== ' ') at(start + i / CPS, (t) => noise(t, 0.018, { g: 0.05, f: rnd(5200, 3400), q: 3 }));
    for (let i = 0; i < 8; i++) at(7.25 + i * 0.08, (t) => osc(t, N(74 + i * 2), 0.07, { type: 'square', g: 0.035, lp: 4000 }));
    // 8, 10, 12 : le glas
    T.tolls.forEach((s, i) => {
      at(s - 0.9, (t) => noise(t, 0.9, { g: 0.16, type: 'highpass', f: 1200, to: 7000, swell: true, wet: true }));
      at(s, (t) => { bell(t, 146.8, 0.42, 6.5); bell(t, 73.4, 0.3, 7); impact(t, 0.75 + i * 0.12); });
      at(s + 0.02, (t) => chord(t, [N(38), N(45), N(50 + i * 3)], 1.95, 0.05 + i * 0.03, 200, 700 + i * 700));
    });
    // Montée vers l'ouverture de la porte, puis un quart de seconde de silence
    const rise = (from, to) => {
      at(from, (t) => {
        noise(t, to - from, { g: 0.34, type: 'highpass', f: 300, to: 9000, swell: true });
        osc(t, 110, to - from, { type: 'sawtooth', g: 0.12, a: (to - from) * 0.95, to: 880, lp: 500, lpTo: 6000 });
      });
      for (let s = from + (to - from) * 0.3, step = 0.25; s < to - 0.02; s += step) {
        if (s > from + (to - from) * 0.7) step = 0.0625; else if (s > from + (to - from) * 0.5) step = 0.125;
        const k = (s - from) / (to - from);
        at(s, (t) => noise(t, 0.09, { g: 0.08 + 0.26 * k * k, f: 1100 + 1600 * k, q: 0.8 }));
      }
    };
    rise(11.75, 13.75);
    rise(28, 29.75);
    // 14 – 28 : le vol. Ré mineur, une harmonie par mesure
    const BARS = [
      { r: 38, c: [62, 65, 69], m: [81, 0, 77, 0, 74, 0, 76, 77] },
      { r: 34, c: [58, 62, 65], m: [77, 0, 74, 0, 70, 0, 72, 74] },
      { r: 41, c: [60, 65, 69], m: [81, 0, 77, 0, 72, 0, 74, 76] },
      { r: 36, c: [60, 64, 67], m: [79, 0, 76, 0, 72, 0, 74, 76] },
      { r: 38, c: [62, 65, 69], m: [74, 0, 77, 0, 81, 0, 82, 81] },
      { r: 34, c: [62, 65, 70], m: [82, 0, 81, 0, 77, 0, 74, 77] },
      { r: 31, c: [62, 67, 70], m: [79, 0, 82, 0, 86, 0, 84, 82] },
      { r: 33, c: [61, 64, 69], m: [81, 0, 0, 0, 85, 0, 0, 0] },
    ];
    BARS.forEach((b, i) => {
      const s = T.drop + i * BAR, last = i === BARS.length - 1;
      at(s, (t) => {
        chord(t, b.c.map(N), 2.05, last ? 0.1 : 0.13, last ? 700 : 2600, last ? 5200 : 1300);
        impact(t, i === 0 ? 1 : 0.5);
        if (i) noise(t, 0.5, { g: 0.12, type: 'highpass', f: 6000, wet: true }); // cymbale
      });
      if (!last) at(s + 1.65, (t) => noise(t, 0.35, { g: 0.22, f: 500, to: 5200, q: 1.1, swell: true })); // souffle entre deux scènes
      b.m.forEach((n, k) => { if (n) at(s + k * 0.25, (t) => { bell(t, N(n), 0.09, 1.5); osc(t, N(n), 0.3, { type: 'square', g: 0.028, lp: 3600, wet: true }); }); });
      if (last) return;
      for (let k = 0; k < 4; k++) {
        at(s + k * 0.5, (t) => kick(t));
        if (k % 2) at(s + k * 0.5, (t) => clap(t));
        at(s + k * 0.5 + 0.25, (t) => { hat(t, 0.1, 0.11); osc(t, N(b.r), 0.24, { type: 'sawtooth', g: 0.3, lp: 900, lpTo: 180, q: 5 }); });
        at(s + k * 0.5 + 0.375, (t) => osc(t, N(b.r), 0.12, { type: 'sawtooth', g: 0.2, lp: 700, lpTo: 180, q: 5 }));
      }
      for (let k = 0; k < 16; k++) {
        const n = b.c[k % 3] + (k % 6 > 2 ? 24 : 12);
        at(s + k * 0.125, (t) => { osc(t, N(n), 0.13, { type: 'sawtooth', g: 0.035, lp: 1400 + i * 420, lpTo: 600, q: 4, out: pads }); hat(t, k % 2 ? 0.025 : 0.045); });
      }
    });
    // 30 : la rosace explose. Accord de ré MAJEUR et toutes les cloches à la volée
    at(T.boom, (t) => {
      impact(t, 1.25);
      noise(t, 1.1, { g: 0.4, type: 'highpass', f: 5200, wet: true });
      for (let i = 0; i < 26; i++) osc(t + rnd(0.9), rnd(7000, 2600), rnd(0.35, 0.08), { g: 0.03, wet: true }); // éclats de verre
      chord(t, [N(38), N(50), N(57), N(62), N(66), N(69), N(74)], 7.5, 0.2, 5600, 700);
    });
    const PEAL = [86, 85, 83, 81, 79, 78, 76, 74];
    for (let i = 0; i < 24; i++) at(T.boom + 0.1 + i * 0.24, (t) => bell(t, N(PEAL[(i + Math.floor(i / 8) * 2) % 8] - 12), 0.2 * (1 - i / 40), 2.8));
    for (const [d, n] of [[0, 50], [2, 45], [4, 50]]) at(T.boom + d, (t) => bell(t, N(n), 0.34, 6));
    for (let k = 0; k < 8; k++) at(T.boom + k * 0.5, (t) => kick(t, 0.75 - k * 0.05));
    at(T.out, (t) => { master.gain.setValueAtTime(0.62, t); master.gain.linearRampToValueAtTime(0.0001, t + 1.5); });
    return ev.sort((a, b) => a.t - b.t);
  }

  let ac = null;
  function audio() {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; ac = A ? new A() : null; }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  // Joue la musique calée sur l'horloge ; renvoie une fonction pour l'arrêter
  function startMusic(clock, lines) {
    let stopped = false, stop = () => {};
    const file = new Audio('sons/reveal.mp3'); // musique choisie par l'orga (facultative)
    const synth = () => {
      const a = audio();
      if (!a || stopped) return;
      const out = a.createGain();
      out.connect(a.destination);
      const ev = score(a, out, lines);
      let i = 0;
      const pump = () => { // programme les notes un peu à l'avance, à l'heure exacte
        const t = clock();
        if (a.state !== 'running') return; // navigateur sans clic : silencieux
        for (; i < ev.length && ev[i].t < t + 0.35; i++) if (ev[i].t > t - 0.03) ev[i].play(a.currentTime + Math.max(0, ev[i].t - t));
      };
      const timer = setInterval(pump, 60);
      pump();
      stop = () => { clearInterval(timer); out.gain.setTargetAtTime(0, a.currentTime, 0.12); setTimeout(() => out.disconnect(), 900); };
    };
    file.addEventListener('error', synth, { once: true });
    file.addEventListener('canplay', () => {
      if (stopped) return;
      const go = () => { if (stopped) return; file.currentTime = Math.max(0, clock()); file.play().catch(() => {}); };
      setTimeout(go, Math.max(0, -clock() * 1000));
      stop = () => file.pause();
    }, { once: true });
    return () => { stopped = true; stop(); };
  }
  // Petit son de chaque onglet qui se déverrouille (reveal.js) : cloches qui montent
  function unlockSound(i) {
    const a = audio();
    if (!a || a.state !== 'running') return;
    const f = 587.3 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14][i % 7] / 12), t = a.currentTime;
    for (const [r, g, d] of [[1, 0.16, 1.4], [2, 0.09, 0.9], [2.52, 0.04, 0.6], [4.17, 0.02, 0.3]]) {
      const o = a.createOscillator(), v = a.createGain();
      o.frequency.value = f * r;
      v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + 0.005); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(v).connect(a.destination); o.start(t); o.stop(t + d + 0.05);
    }
  }

  // =========================================================
  // Décor WebGL : nuit devant l'église (0), vol dans la nef (1), gloire finale (2)
  // =========================================================
  const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
  const FRAG = `precision highp float;
uniform vec2 uRes, uCam; uniform float uT, uZ, uBeat, uLight, uEnd, uRoll, uMode; uniform vec3 uA, uB;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return v; }

// Coupe de la nef : murs droits puis voûte en ogive (> 0 à l'intérieur). Elle ne change pas avec z :
// on avance donc seulement dans le plan (x, y), très peu d'étapes suffisent.
const float YS = .55, FL = -.75;
float arch(vec2 p){ p.x = abs(p.x); return p.y < YS ? 1. - p.x : 2. - length(vec2(p.x + 1., p.y - YS)); }
float march(vec2 o, vec2 d){ float s = 0., L = length(d) + 1e-4; vec2 p = o;
  for (int i = 0; i < 16; i++) { s += min(arch(p), p.y - FL) / L; if (s > 70.) break; p = o + d * s; } return min(s, 70.); }
// Fenêtre en ogive d'une travée (> 0 dans le vitrail)
float win(vec2 q){ float w = q.y < .6 ? .5 - abs(q.x) : 1. - length(vec2(abs(q.x) + .5, q.y - .6)); return min(w, q.y + .32); }
vec3 glass(vec2 q, float seed){ vec2 g = mat2(.707, -.707, .707, .707) * q * 7.5, id = floor(g), f = abs(fract(g) - .5); float h = hash(id + seed);
  vec3 c = h < .42 ? uA : h < .8 ? uB : h < .92 ? vec3(1., .82, .35) : vec3(.45, .85, 1.);
  return c * (.3 + hash(id * 1.7 + seed + 3.)) * smoothstep(.5, .4, max(f.x, f.y)); }
vec3 wall(vec2 p, float z, float far){
  float b = z * .5, i = floor(b), zf = (b - i) * 2., rib = min(zf, 2. - zf), side = p.x > 0. ? 1. : 0.;
  vec2 q = vec2(zf - 1., p.y); float w = win(q);
  vec3 c = vec3(.045, .022, .085) * (.4 + noise(vec2(z * 5., p.y * 7. + p.x * 3.)));
  float lit = .75 + .35 * sin(i * 2.4 + side * 1.9 + uT) + uBeat * .7;
  c += glass(q, i * 7. + side * 31.) * smoothstep(.0, .03, w) * smoothstep(.0, .025, abs(q.x)) * lit * 1.7;
  c += uA * exp(-abs(w) * 24.) * .8;
  c += uB * (exp(-rib * 13.) * .5 + exp(-rib * 60. * far) * 1.4);
  if (p.y > YS) { float v = smoothstep(1.35, 1.7, p.y);
    c += uB * v * exp(-abs(abs(p.x) - abs(q.x) * .55) * 34.) * .8 + uA * exp(-abs(p.x) * 38.) * .9; }
  c += uA * exp(-abs(p.y - YS) * 50.) * .3;
  return c; }
vec3 rose(vec2 q){ // rosace du fond de la nef
  float r = length(q) / .66, a = atan(q.y, q.x) / 6.28318; vec3 c = vec3(.03, .015, .06);
  c += (uA + uB) * .5 * exp(-abs(r - 1.) * 22.) * 1.6;
  if (r < 1.) { float ring = r < .22 ? 1. : r < .6 ? 8. : 16., k = a * ring + (r < .6 ? 0. : .5), id = floor(k), f = abs(fract(k) - .5);
    float lead = smoothstep(.5, .43, f) * smoothstep(0., .03, abs(r - .22)) * smoothstep(0., .03, abs(r - .6)) * smoothstep(1., .96, r);
    float petal = r < .22 ? 1. : smoothstep(.0, .06, .47 - f - .25 * abs(r - (r < .6 ? .44 : .82)));
    float h = hash(vec2(mod(id, ring), ring)); vec3 g = h < .4 ? uA : h < .75 ? uB : vec3(1., .82, .35);
    c += (r < .22 ? vec3(1., .9, .6) : g) * lead * mix(.25, 1.6, petal) * (1. + uBeat * .5); }
  return c; }

vec3 nave(vec2 uv){
  float cr = cos(uRoll), sr = sin(uRoll); vec2 d = mat2(cr, -sr, sr, cr) * uv * 1.25; vec2 o = uCam;
  float s = march(o, d); vec3 c;
  if (s > uEnd) { s = uEnd; vec2 p = o + d * s; c = rose(p - vec2(0., .95)) * 1.5; }
  else { vec2 p = o + d * s; float z = uZ + s, far = exp(-s * .05);
    if (p.y < FL + .012) { vec2 f = abs(fract(vec2(p.x, z) * 2.) - .5);
      c = uA * smoothstep(.45, .5, max(f.x, f.y)) * .22 * exp(-s * .12) + uB * exp(-abs(abs(p.x) - .36) * 42.) * .9;
      vec2 rd = vec2(d.x, -d.y), rp = vec2(p.x, FL + .02); float rs = march(rp, rd); // sol poli : reflet des vitraux
      c += wall(rp + rd * rs, z + rs, far) * .42 * exp(-rs * .1) * (.6 + .4 * noise(vec2(p.x * 9., z * 9.))); }
    else c = wall(p, z, far); }
  c *= exp(-s * .052);
  float m = min(s, 16.), j = hash(uv * 311. + uT) * .1; // rayons de lumière qui tombent des vitraux
  for (int i = 0; i < 9; i++) { float k = (float(i) / 9. + j) * m; vec2 p = o + d * k; float zf = fract((uZ + k) * .5) * 2. - 1.;
    float l = smoothstep(0., .12, win(vec2(zf, p.y + (p.x + 1.) * .75))), r = smoothstep(0., .12, win(vec2(zf, p.y + (1. - p.x) * .75)));
    c += (uA * l * (1. - p.x) + uB * r * (1. + p.x)) * .022 * m / 9. * (1. + uBeat); }
  vec2 e = uv * 1.25 + o - vec2(0., .3); c += mix(uA, vec3(1.), .5) * .02 / (dot(e, e) + .012) * smoothstep(3., 20., uEnd);
  return c; }

vec3 night(vec2 uv){
  float f = fbm(uv * 1.6 + vec2(uT * .05, -uT * .03)), g = fbm(uv * 3.1 - vec2(uT * .08, 0.) + f);
  vec3 c = mix(vec3(.02, .008, .045), uA * .5, f * g * 1.1) * (.35 + uLight);
  c += uB * .05 / (dot(uv * vec2(1., 1.25), uv * vec2(1., 1.25)) + .12) * (.25 + uLight);
  float h = -.34 - uv.y; if (h > 0.) { float z = .3 / (h + .015); vec2 q = abs(fract(vec2(uv.x * z * 2.4, z * 3. + uT * .6)) - .5);
    c += uA * smoothstep(.44, .5, max(q.x, q.y)) * smoothstep(0., .12, h) * .45 * (.3 + uLight); }
  vec2 sg = uv * 64., si = floor(sg); float sh = hash(si); // étoiles : petits points ronds qui scintillent
  c += vec3(.85, .8, 1.) * step(.955, sh) * smoothstep(-.3, -.1, uv.y) * smoothstep(.085, .0, length(fract(sg) - .5 + .3 * (vec2(hash(si + 5.), hash(si + 9.)) - .5))) * (.55 + .45 * sin(uT * (1. + sh * 2.) + sh * 900.));
  return c; }
vec3 glory(vec2 uv){ vec2 q = uv - vec2(0., .1); float a = atan(q.y, q.x), r = length(q);
  float ray = pow(.5 + .5 * sin(a * 9. + uT * .35), 3.) + pow(.5 + .5 * sin(a * 14. - uT * .5 + 1.), 4.) * .7;
  vec3 c = mix(uA, uB, .5 + .5 * sin(a * 2. + uT * .4)) * ray * .34 * smoothstep(1.5, .05, r) * uLight;
  return c + mix(uB, vec3(1.), .35) * .045 / (r * r + .07) * uLight * (1. + uBeat * .5) + night(uv) * .8; }

void main(){ vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
  vec3 c = uMode < .5 ? night(uv) : uMode < 1.5 ? nave(uv) : glory(uv);
  c = 1. - exp(-c * 1.5); c *= 1. - .55 * dot(uv * vec2(.62, 1.), uv * vec2(.62, 1.)); c += (hash(uv * 517. + fract(uT)) - .5) * .025;
  gl_FragColor = vec4(c, 1.); }`;

  function makeGl(canvas) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('Dévoilement : décor 3D indisponible', gl.getShaderInfoLog(s)); return null; }
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
    const u = {};
    for (const n of ['uRes', 'uCam', 'uT', 'uZ', 'uBeat', 'uLight', 'uEnd', 'uRoll', 'uMode', 'uA', 'uB']) u[n] = gl.getUniformLocation(prog, n);
    let scale = 0.8, slow = 0, last = 0;
    function resize() {
      const w = Math.min(innerWidth, 1600) * scale;
      canvas.width = Math.max(160, Math.round(w)); canvas.height = Math.max(90, Math.round(w * innerHeight / innerWidth));
    }
    resize();
    return {
      resize,
      draw(v) {
        // PC trop lent : on baisse la définition du décor (les textes restent nets)
        const now = performance.now(), dt = now - last; last = now;
        if (dt > 24 && dt < 400) { if (++slow > 12 && scale > 0.3) { scale *= 0.75; slow = 0; resize(); } } else slow = Math.max(0, slow - 0.5);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(u.uRes, canvas.width, canvas.height); gl.uniform2f(u.uCam, v.cam[0], v.cam[1]);
        for (const n of ['uT', 'uZ', 'uBeat', 'uLight', 'uEnd', 'uRoll', 'uMode']) gl.uniform1f(u[n], v[n]);
        gl.uniform3fv(u.uA, v.a); gl.uniform3fv(u.uB, v.b);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  }

  // =========================================================
  // Canvas 2D : coupure de courant, église au néon, vitesse, éclats de verre, feux d'artifice
  // =========================================================
  // Tracé du logo (viewBox 64, même église que LOGO dans app.js) : [tracé, accent, début, fin] dans la construction (0 → 1)
  const CHURCH = [
    ['M5 58H59', 0, 0, 0.12], ['M9 58V26H23V58', 0, 0.02, 0.3], ['M41 58V26H55V58', 0, 0.02, 0.3],
    ['M8 26L16 9L24 26', 0, 0.36, 0.56], ['M40 26L48 9L56 26', 0, 0.36, 0.56], ['M23 36L32 26L41 36', 0, 0.42, 0.64],
    ['M13 38V33a3 3 0 0 1 6 0V38', 0, 0.68, 0.8], ['M45 38V33a3 3 0 0 1 6 0V38', 0, 0.68, 0.8],
    ['M28 58V50a4 4 0 0 1 8 0V58', 1, 0.72, 0.95], ['M35 40a3 3 0 1 1-6 0a3 3 0 1 1 6 0', 1, 0.72, 0.9],
    ['M16 9V3M13.5 5.5H18.5', 1, 0.8, 1], ['M48 9V3M45.5 5.5H50.5', 1, 0.8, 1],
  ].map(([d, accent, a, b]) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    el.setAttribute('d', d);
    return { path: new Path2D(d), len: el.getTotalLength() + 0.5, accent, a, b };
  });
  const DOOR = [32, 53.5]; // centre de la porte : la caméra y plonge
  const BELL = new Path2D('M-2.2 4.1C-1.5 3.6-1.5 2.7-1.4 1.8C-1.3.6-.7 0 0 0S1.3.6 1.4 1.8C1.5 2.7 1.5 3.6 2.2 4.1ZM.6 4.5a.6.6 0 1 1-1.2 0a.6.6 0 1 1 1.2 0Z');

  function drawChurch(c, x, y, size, build, { zoom = 1, light = 0, swing = 0, alpha = 1, pulse = 0 } = {}) {
    const k = size / 64;
    c.save();
    c.globalAlpha = alpha;
    // Le zoom se fait autour de la porte
    c.translate(x + (DOOR[0] - 32) * k, y + (DOOR[1] - 32) * k); c.scale(k * zoom, k * zoom); c.translate(-DOOR[0], -DOOR[1]);
    if (light > 0) { // la lumière sort de la porte
      const g = c.createRadialGradient(32, 53, 0, 32, 53, 26);
      g.addColorStop(0, `rgba(255,255,255,${light})`); g.addColorStop(0.25, `rgba(255,190,245,${light * 0.6})`); g.addColorStop(1, 'rgba(185,140,255,0)');
      c.fillStyle = g; c.fillRect(0, 20, 64, 60);
      c.fillStyle = `rgba(255,255,255,${light})`; c.fill(CHURCH[8].path);
    }
    c.lineCap = c.lineJoin = 'round';
    for (const s of CHURCH) {
      const p = smooth(ramp(build, s.a, s.b));
      if (p <= 0) continue;
      c.setLineDash([s.len * p, s.len * 2]);
      const rgb = s.accent ? '255,79,216' : '185,140,255';
      // Halo néon : plusieurs traits de plus en plus fins (bien plus léger que shadowBlur)
      for (const [w, a] of [[7.5, 0.025 + pulse * 0.03], [6, 0.035 + pulse * 0.03], [4.7, 0.05 + pulse * 0.04], [3.6, 0.07 + pulse * 0.04], [2.7, 0.12 + pulse * 0.04], [2, 0.3], [1.5, 0.9]]) { c.strokeStyle = `rgba(${rgb},${a})`; c.lineWidth = w; c.stroke(s.path); }
      c.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.45})`; c.lineWidth = 0.5; c.stroke(s.path);
    }
    c.setLineDash([]);
    const b = ramp(build, 0.85, 0.95);
    if (b > 0) for (const bx of [16, 48]) {
      c.save(); c.translate(bx, 33); c.rotate(swing); c.scale(b, b);
      const g = c.createRadialGradient(0, 2.4, 0, 0, 2.4, 5.5);
      g.addColorStop(0, 'rgba(255,200,61,.45)'); g.addColorStop(1, 'rgba(255,200,61,0)');
      c.fillStyle = g; c.fillRect(-6, -4, 12, 13);
      c.fillStyle = '#ffd35c'; c.fill(BELL); c.restore();
    }
    c.restore();
  }

  // =========================================================
  // Lecture
  // =========================================================
  // clock : secondes depuis le départ (peut être négative : on attend) ; players : [{ name, avatar }] ; skippable : clic / Échap pour passer
  function play({ clock, players = [], dates = '', sound = true, skippable = false }) {
    const lines = termLines(players);
    const root = document.createElement('div');
    root.className = `rv${REDUCED ? ' rv-calm' : ''}`;
    root.setAttribute('role', 'img');
    root.setAttribute('aria-label', 'La LAN STDID se dévoile');
    root.innerHTML = `<canvas class="rv-gl"></canvas><canvas class="rv-2d"></canvas><div class="rv-term"></div><div class="rv-stage"></div>
      <div class="rv-cine"><i></i><i></i></div><div class="rv-flash"></div>${skippable ? '<button type="button" class="rv-skip">Passer ▸</button>' : ''}`;
    document.body.append(root);
    const $r = (s) => root.querySelector(s);
    const cv = $r('.rv-2d'), c = cv.getContext('2d'), stage = $r('.rv-stage'), term = $r('.rv-term'), flashEl = $r('.rv-flash');
    let gl = null;
    if (!REDUCED) { try { gl = makeGl($r('.rv-gl')); } catch {} }
    if (!gl) $r('.rv-gl').remove();
    let W = 0, H = 0;
    function resize() {
      W = root.clientWidth; H = root.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      cv.width = W * dpr; cv.height = H * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      gl?.resize();
    }
    resize();
    addEventListener('resize', resize);

    // Particules
    const sparks = [], shards = [], rings = [];
    const stars = Array.from({ length: 130 }, () => ({ x: rnd(1, -1) * 1.6, y: rnd(1, -1) * 1.1, z: rnd(1) }));
    function burst(x, y, n, power, colors, { gravity = 0.05, trail = 1, life = 70 } = {}) {
      if (REDUCED) return;
      for (let i = 0; i < n; i++) {
        const a = rnd(Math.PI * 2), v = power * Math.sqrt(rnd(1, 0.05));
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: gravity, trail, life: 0, max: life * rnd(1.2, 0.6), c: colors[(Math.random() * colors.length) | 0], w: rnd(2.6, 1) });
      }
    }
    const NEON = ['185,140,255', '255,79,216', '255,255,255'], PARTY = ['185,140,255', '255,79,216', '255,200,61', '182,255,59', '255,255,255', '120,220,255'];
    function shatter() {
      if (REDUCED) return;
      const R = Math.max(W, H) * 0.42;
      for (let i = 0; i < 110; i++) {
        const a = rnd(Math.PI * 2), r = R * Math.sqrt(Math.random()), n = 3 + (Math.random() * 2 | 0), size = rnd(1, 0.25) * H * 0.09, off = rnd(6);
        shards.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: 1, vz: rnd(0.03, 0.012), rx: rnd(6), ry: rnd(6), rot: rnd(6), vr: rnd(0.12, -0.12), va: rnd(0.2, -0.2),
          pts: Array.from({ length: n }, (_, k) => { const q = off + k / n * Math.PI * 2 + rnd(0.5); return [Math.cos(q) * size, Math.sin(q) * size]; }),
          c: PARTY[(Math.random() * PARTY.length) | 0], life: 0 });
      }
    }

    // ---------- Scènes HTML (titres) : créées et retirées à l'heure ----------
    let sceneIndex = -2, sceneEl = null;
    const lettersOf = (s) => [...s].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
    function mount(html, cls, t, from) {
      sceneEl?.remove();
      sceneEl = document.createElement('div');
      sceneEl.className = `rv-scene ${cls}`;
      sceneEl.style.setProperty('--late', `${-Math.max(0, t - from)}s`); // arrivé en retard : les animations CSS démarrent plus loin
      sceneEl.innerHTML = html;
      stage.append(sceneEl);
    }
    function scenes(t) {
      let i = -1;
      if (t >= T.boom) i = 100;
      else if (t >= T.drop) i = SCENES.findIndex((s) => t >= s.from && t < s.to);
      else if (t >= T.tolls[0]) i = 50 + Math.min(2, Math.floor((t - T.tolls[0]) / 2));
      if (i === sceneIndex) return;
      sceneIndex = i;
      if (i === -1) { sceneEl?.remove(); sceneEl = null; return; }
      if (i === 100) {
        mount(`<div class="rv-logo">LAN <em>STDID</em></div><div class="rv-go">Que la LAN commence</div>${dates ? `<div class="rv-dates">${esc(dates)}</div>` : ''}`, 'final', t, T.boom);
      } else if (i >= 50) mount(`<div class="rv-count">${3 - (i - 50)}</div>`, 'count', t, T.tolls[i - 50]);
      else {
        const s = SCENES[i];
        mount(`<div class="rv-art">${s.art(players)}</div><div class="rv-title" style="--n:${s.title.length}">${lettersOf(s.title)}</div><div class="rv-line">${esc(s.line)}</div>
          ${s.n ? `<div class="rv-num">0${s.n}<small> / 0${FEATURES.length}</small></div>` : ''}`, `feature ${s.cls || ''} f${s.n || 0}${s.shake ? ' shake' : ''}`, t, s.from);
        sceneEl.style.setProperty('--a', css(s.a)); sceneEl.style.setProperty('--b', css(s.b));
        const lv = sceneEl.querySelector('[data-level]');
        if (lv) sceneEl.tick = (u) => { lv.textContent = 1 + Math.floor(14 * smooth(ramp(u, 0.3, 1.6))); };
      }
    }
    function terminal(t) {
      const on = t >= T.term && t < 7.95;
      term.hidden = !on;
      if (!on) return;
      const shown = lines.filter(([s]) => t >= s);
      term.innerHTML = shown.map(([s, text, cls], i) => {
        const n = Math.floor((t - s) * CPS), end = i === shown.length - 1;
        return `<p class="${cls || ''}">${esc(text.slice(0, n))}${end && (n < text.length || t % 0.8 < 0.45) ? '<u></u>' : ''}</p>`;
      }).join('') + (t > 7.2 ? `<div class="rv-bar"><i style="width:${ramp(t, 7.2, 7.8) * 100}%"></i></div>` : '');
    }

    // ---------- Une image ----------
    const fired = new Set();
    const cue = (id, t, at, fn) => { if (t >= at && !fired.has(id)) { fired.add(id); if (t < at + 0.6) fn(); } }; // effet ponctuel (sauté si on arrive trop tard)
    const sinceToll = (t) => { const p = [...T.tolls, T.boom].filter((x) => x <= t).pop(); return p === undefined ? 99 : t - p; };
    let last = 0, skipping = false;

    function frame(t) {
      const dt = clamp((t - last) * 60, 0.2, 3); // en images de 1/60 s
      last = t;
      scenes(t); terminal(t);
      const scene = SCENES[sceneIndex];
      if (scene && sceneEl?.tick) sceneEl.tick(t - scene.from);
      root.classList.toggle('dark', t >= (REDUCED ? 0 : T.off + 0.16));
      if (!skipping) root.style.opacity = t < T.out ? 1 : 1 - smooth(ramp(t, T.out, LENGTH));

      // --- Décor 3D ---
      const flying = t >= T.drop && t < T.boom;
      const beat = flying || t >= T.boom ? Math.pow(1 - ((t * 2) % 1), 3) * (t > 34 ? 0 : 1) : 0;
      if (gl && t >= T.term) {
        const v = { uT: t, uBeat: beat, uLight: 0, uZ: 0, uEnd: 70, uRoll: 0, uMode: 0, cam: [0, 0], a: VIOLET, b: PINK };
        if (t < T.drop) {
          const toll = T.tolls.filter((x) => x <= t).length;
          v.uLight = t < T.tolls[0] ? 0.05 : 0.12 + toll * 0.16 + Math.exp(-sinceToll(t) * 2.2) * 0.9;
        } else if (flying) {
          v.uMode = 1;
          const u = (t - T.drop) / BAR, n = Math.floor(u), f = u - n;
          v.uZ = 11 * (n + f + 0.86 * Math.sin(f * Math.PI * 2) / (Math.PI * 2)); // rapide entre deux titres, presque à l'arrêt pendant qu'on lit
          v.uRoll = 0.09 * Math.sin(t * 0.9) + 0.12 * Math.exp(-f * 5) * (n % 2 ? 1 : -1);
          v.cam = [0.22 * Math.sin(t * 0.7), 0.18 + 0.1 * Math.sin(t * 1.1)];
          if (scene) {
            const k = smooth(ramp(t, scene.from, scene.from + 0.35)), before = SCENES[sceneIndex - 1] || scene;
            v.a = scene.a.map((x, i) => mix(before.a[i], x, k)); v.b = scene.b.map((x, i) => mix(before.b[i], x, k));
          }
          if (t > T.rest) { // on fonce vers la rosace
            const k = ramp(t, T.rest, T.boom);
            v.uEnd = mix(34, 0.12, 1 - Math.pow(1 - k, 1.6));
            v.uRoll *= 1 - k; v.cam = [v.cam[0] * (1 - k), mix(v.cam[1], 0.95, smooth(k))];
          }
        } else { v.uMode = 2; v.uLight = 0.75 + 1.6 * Math.exp(-(t - T.boom) * 1.6); }
        gl.draw(v);
      }

      // --- Canvas 2D ---
      c.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2;
      if (!REDUCED && t < T.term) powerCut(t);
      c.globalCompositeOperation = 'lighter';

      // Église : construite par les trois coups de cloche, puis la porte nous avale
      if (t >= T.tolls[0] && t < T.drop) {
        const build = REDUCED ? 1 : 0.34 * T.tolls.reduce((s, x) => s + smooth(ramp(t, x, x + 1.3)), 0);
        const dive = REDUCED ? 0 : ramp(t, T.door + 0.3, T.drop);
        const s = sinceToll(t), quake = REDUCED ? 0 : Math.exp(-s * 5) * H * 0.012;
        drawChurch(c, cx + rnd(quake, -quake), cy + H * 0.02 + rnd(quake, -quake), Math.min(H * 0.72, W * 0.8), build, {
          zoom: Math.pow(60, dive * dive * dive), light: smooth(ramp(t, T.door - 0.4, T.door + 0.6)) * 0.95,
          swing: 0.5 * Math.exp(-s * 0.9) * Math.sin(s * 7), pulse: Math.exp(-s * 2.5), alpha: REDUCED ? ramp(t, 8, 9.5) : 1,
        });
      }
      if (t >= T.boom) {
        const s = t - T.boom, k = REDUCED ? 1 : 1 + 1.6 * Math.exp(-s * 7);
        drawChurch(c, cx, H * 0.36, Math.min(H * 0.44, W * 0.6) * k, 1, { light: 0.75, swing: 0.55 * Math.sin(s * 6.5) * ramp(6.5 - s, 0, 5), pulse: 0.35 + 0.4 * beat, alpha: ramp(s, 0, REDUCED ? 1 : 0.15) });
      }
      T.tolls.forEach((x, i) => cue(`toll${i}`, t, x, () => { rings.push({ at: x }, { at: x + 0.12 }); burst(cx, cy, 60, H * 0.012, NEON, { gravity: 0 }); }));
      cue('drop', t, T.drop, () => burst(cx, cy, 160, H * 0.03, NEON, { gravity: 0 }));
      SCENES.forEach((s, i) => { if (s.n) cue(`f${i}`, t, s.from + 0.1, () => burst(cx, cy * 0.85, 70, H * 0.02, [s.a, s.b].map((q) => q.map((n) => Math.round(n * 255)).join(',')).concat('255,255,255'))); });
      cue('boom', t, T.boom, () => { shatter(); rings.push({ at: T.boom }, { at: T.boom + 0.1 }, { at: T.boom + 0.25 }); burst(cx, cy, 220, H * 0.03, PARTY); });
      for (let i = 0; i < 20; i++) cue(`fw${i}`, t, T.boom + 0.7 + i * 0.28, () => { // feux d'artifice, à gauche puis à droite
        const one = PARTY[(Math.random() * PARTY.length) | 0], two = PARTY[(Math.random() * PARTY.length) | 0], x = W * (i % 2 ? rnd(0.97, 0.7) : rnd(0.3, 0.03)), y = H * rnd(0.55, 0.12);
        burst(x, y, 90, H * rnd(0.021, 0.014), [one, one, '255,255,255'], { gravity: 0.07, trail: 3, life: 95 });
        burst(x, y, 40, H * 0.008, [two, '255,255,255'], { gravity: 0.05, trail: 2, life: 70 });
      });

      if (!REDUCED) {
        // Poussière qui file vers nous pendant le vol
        if (flying) {
          const f = ((t - T.drop) / BAR) % 1, speed = 0.006 + 0.022 * Math.pow(Math.abs(Math.cos(f * Math.PI)), 3);
          c.lineCap = 'round';
          for (const s of stars) {
            const z0 = s.z; s.z -= speed * dt;
            if (s.z < 0.03) { s.z = 1; s.x = rnd(1, -1) * 1.6; s.y = rnd(1, -1) * 1.1; continue; }
            c.strokeStyle = `rgba(${s.x > 0 ? '255,190,240' : '205,180,255'},${(1 - s.z) * 0.8})`; c.lineWidth = (1 - s.z) * 2.4;
            c.beginPath(); c.moveTo(cx + s.x / z0 * H * 0.3, cy + s.y / z0 * H * 0.3); c.lineTo(cx + s.x / s.z * H * 0.3, cy + s.y / s.z * H * 0.3); c.stroke();
          }
        }
        for (const r of rings) { // ondes de choc
          const s = t - r.at; if (s < 0 || s > 1.6) continue;
          const k = 1 - Math.pow(1 - s / 1.6, 3);
          c.strokeStyle = `rgba(230,190,255,${0.55 * (1 - s / 1.6)})`; c.lineWidth = H * 0.02 * (1 - s / 1.6) + 1;
          c.beginPath(); c.arc(cx, cy, k * Math.max(W, H) * 0.75, 0, Math.PI * 2); c.stroke();
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const p = sparks[i], drag = Math.pow(0.965, dt);
          p.life += dt; p.vx *= drag; p.vy = p.vy * drag + p.g * dt;
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.life > p.max) { sparks.splice(i, 1); continue; }
          c.strokeStyle = `rgba(${p.c},${1 - p.life / p.max})`; c.lineWidth = p.w; c.lineCap = 'round';
          c.beginPath(); c.moveTo(p.x - p.vx * (1.2 + p.trail), p.y - p.vy * (1.2 + p.trail)); c.lineTo(p.x, p.y); c.stroke();
        }
        for (let i = shards.length - 1; i >= 0; i--) { // éclats de vitrail : ils foncent vers la caméra en tournant
          const s = shards[i];
          s.life += dt; s.z -= s.vz * dt * 0.55; s.rx += s.va * dt; s.ry += s.vr * dt; s.rot += s.vr * dt * 0.5;
          if (s.z < 0.08) { shards.splice(i, 1); continue; }
          c.save(); c.translate(cx + s.x / s.z, cy + s.y / s.z); c.rotate(s.rot); c.scale(Math.cos(s.rx) / s.z * 0.7, Math.cos(s.ry) / s.z * 0.7);
          const a = Math.min(1, s.z * 2.2);
          c.fillStyle = `rgba(${s.c},${0.32 * a})`; c.strokeStyle = `rgba(255,255,255,${0.7 * a})`; c.lineWidth = 1.2;
          c.beginPath(); s.pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); c.stroke(); c.restore();
        }
      }
      c.globalCompositeOperation = 'source-over';
      // Seulement deux grands flashs, à l'ouverture de la porte et à l'explosion (pas de stroboscope)
      flashEl.style.opacity = REDUCED ? 0 : Math.max(smooth(ramp(t, T.drop - 0.12, T.drop)) * Math.exp(-Math.max(0, t - T.drop) * 4.5), smooth(ramp(t, T.boom - 0.1, T.boom)) * Math.exp(-Math.max(0, t - T.boom) * 3.2));
    }

    // Coupure de courant : l'écran bugge, puis s'éteint comme une vieille télé
    function powerCut(t) {
      if (t < 0) return;
      const cx = W / 2, cy = H / 2;
      if (t < T.off) {
        const step = Math.floor(t * 9), k = 0.4 + 0.6 * t / T.off;
        let seed = step * 97.13;
        const r = () => { seed = Math.sin(seed * 12.9898 + 4.1) * 43758.5453; seed -= Math.floor(seed); return seed; };
        c.fillStyle = `rgba(6,2,14,${0.25 + 0.45 * t / T.off})`; c.fillRect(0, 0, W, H);
        for (let i = 0; i < 16 * k; i++) {
          const y = r() * H, h = (0.004 + r() * 0.05) * H, x = (r() - 0.5) * W * 0.3;
          c.fillStyle = ['rgba(255,79,216,.5)', 'rgba(120,220,255,.45)', 'rgba(185,140,255,.45)', 'rgba(8,3,18,.9)'][(r() * 4) | 0];
          c.fillRect(x, y, W * (0.4 + r() * 0.8), h);
        }
        c.fillStyle = 'rgba(255,255,255,.05)';
        for (let y = (t * 300) % 4; y < H; y += 4) c.fillRect(0, y, W, 1);
        return;
      }
      const shut = smooth(ramp(t, T.off, T.off + 0.16)), thin = smooth(ramp(t, T.off + 0.16, T.off + 0.42)), fade = 1 - ramp(t, T.off + 0.42, T.term);
      c.fillStyle = '#000';
      c.fillRect(0, 0, W, cy * shut); c.fillRect(0, H - cy * shut, W, cy * shut + 1);
      const w = mix(W, H * 0.012, thin), h = mix(H * (1 - shut) * 0.4 + 5, 5, shut);
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w * 0.6, H * 0.08));
      g.addColorStop(0, `rgba(255,255,255,${fade})`); g.addColorStop(0.3, `rgba(210,170,255,${0.7 * fade})`); g.addColorStop(1, 'rgba(120,60,255,0)');
      c.fillStyle = g; c.fillRect(cx - w / 2 - H * 0.08, cy - h / 2 - 2, w + H * 0.16, h + 4);
      c.fillStyle = `rgba(255,255,255,${fade})`; c.fillRect(cx - w / 2, cy - h / 2, w, h);
    }

    return new Promise((resolve) => {
      const stopMusic = sound ? startMusic(clock, lines) : () => {};
      let raf = 0, done = false;
      const finish = () => {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf); clearInterval(guard); stopMusic();
        removeEventListener('resize', resize); removeEventListener('keydown', onKey); removeEventListener('pointerdown', wake);
        gl?.close(); root.remove(); resolve();
      };
      const loop = () => {
        const t = clock();
        if (t >= LENGTH) return finish();
        try { if (t >= 0) frame(t); } catch (err) { console.error(err); return finish(); } // jamais bloqué sur un écran noir
        raf = requestAnimationFrame(loop);
      };
      const guard = setInterval(() => { if (clock() >= LENGTH) finish(); }, 500); // fenêtre réduite : pas d'images, mais on finit à l'heure
      const skip = () => { skipping = true; root.style.transition = 'opacity .5s'; root.style.opacity = 0; setTimeout(finish, REDUCED ? 0 : 500); };
      const onKey = (e) => { if (skippable && e.key === 'Escape') skip(); };
      const wake = () => { if (sound) audio(); }; // navigateur : le son démarre au premier clic s'il était bloqué
      addEventListener('keydown', onKey); addEventListener('pointerdown', wake);
      $r('.rv-skip')?.addEventListener('click', skip);
      loop();
    });
  }

  // Horloge du serveur (3 mesures, on garde la plus rapide) + heure du dévoilement en ce moment (0 si l'orga a annulé)
  async function sync() {
    let best = null;
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      const r = await (await fetch('/api/info', { cache: 'no-store', signal: AbortSignal.timeout(4000) })).json();
      const trip = Date.now() - t0;
      if (!best || trip < best.trip) best = { trip, offset: r.now + trip / 2 - Date.now(), revealAt: r.revealAt || 0, dates: r.dates || '' };
    }
    return best;
  }
  // Fenêtre du launcher : ouverte quelques secondes avant, elle attend l'heure exacte
  async function live({ at, players, sound }) {
    const s = await sync();
    if (s.revealAt !== at) return; // annulé entre-temps
    await play({ clock: () => (Date.now() + s.offset - at) / 1000, players, dates: s.dates, sound });
  }

  return { LENGTH, play, live, sync, unlockSound, score, termLines };
})();
