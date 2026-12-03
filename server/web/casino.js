// =========================================================
// Casino de la LAN (onglet « Casino ») : machine à sous, roulette, blackjack, roue de la fortune.
// On mise ses vrais points. Les tirages sont faits par le serveur (server/casino.js) ; ici on ne fait
// qu'animer le résultat reçu, puis on met à jour le score.
// Fichier à part (chargé après app.js) : utilise $, $$, esc, REDUCED, fx, store, toast, state, api,
// renderMe, refresh, replay, LOGO d'app.js. Marche dans le navigateur comme dans le launcher.
// =========================================================
(() => {
  const tab = $('#tab-casino');
  const root = $('#casino');
  if (!tab || !root) return;

  const CHIPS = [5, 10, 25, 50, 100];
  const GAMES = [
    { id: 'slots', icon: '🎰', name: 'Machine à sous' },
    { id: 'roulette', icon: '🎡', name: 'Roulette' },
    { id: 'blackjack', icon: '🃏', name: 'Blackjack' },
    { id: 'wheel', icon: '🎯', name: 'Roue de la fortune' },
  ];
  const GAME_NAME = { slots: 'machine à sous', roulette: 'roulette', blackjack: 'blackjack', wheel: 'roue' };
  let info = null;
  let game = store.get('casino.game', 'slots');
  if (!GAMES.some((g) => g.id === game)) game = 'slots';
  let bet = store.get('casino.bet', 10);
  let busy = false;
  let muted = store.get('casino.mute', false);
  const pts = () => Math.max(0, state.me?.points ?? 0);
  const wait = (ms) => new Promise((r) => setTimeout(r, REDUCED ? Math.min(ms, 60) : ms));

  // ---------- Sons (synthétisés, aucun fichier) ----------
  const sfx = (() => {
    let ac = null;
    const ctx = () => {
      if (muted) return null;
      if (!ac) { const A = window.AudioContext || window.webkitAudioContext; ac = A ? new A() : null; }
      if (ac?.state === 'suspended') ac.resume();
      return ac;
    };
    function tone(freq, dur, { type = 'square', gain = 0.05, at = 0, slide = 0 } = {}) {
      const a = ctx(); if (!a) return;
      const t = a.currentTime + at;
      const o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
    }
    return {
      tick: () => tone(1800, 0.03, { type: 'square', gain: 0.025 }),
      chip: () => { tone(2400, 0.04, { type: 'triangle', gain: 0.06 }); tone(3100, 0.05, { type: 'triangle', gain: 0.04, at: 0.03 }); },
      clunk: () => tone(180, 0.12, { type: 'triangle', gain: 0.12, slide: -100 }),
      card: () => tone(900, 0.06, { type: 'sawtooth', gain: 0.025, slide: -600 }),
      lose: () => { tone(330, 0.25, { type: 'sawtooth', gain: 0.05, slide: -120 }); tone(220, 0.4, { type: 'sawtooth', gain: 0.05, at: 0.22, slide: -100 }); },
      win(big) {
        const notes = big ? [523, 659, 784, 1047, 1319, 1568] : [523, 659, 784, 1047];
        notes.forEach((f, i) => tone(f, 0.18, { type: 'square', gain: 0.05, at: i * 0.09 }));
        if (big) notes.forEach((f, i) => tone(f * 1.5, 0.3, { type: 'triangle', gain: 0.04, at: 0.6 + i * 0.07 }));
      },
    };
  })();

  // ---------- Squelette de l'onglet ----------
  root.innerHTML = `
    <div class="cs-top">
      <div class="cs-balance item" style="--i:0"><small>Ton solde</small><b id="cs-balance">0</b><span>pts</span></div>
      <div class="cs-jackpot item" style="--i:0" title="Jackpot commun : chaque mise à la machine à sous l'alimente, ⛪⛪⛪ le remporte"><small>💰 Jackpot</small><b id="cs-jackpot">…</b></div>
      <div class="cs-picks">${GAMES.map((g, i) => `<button type="button" class="cs-pick item" style="--i:${i + 1}" data-game="${g.id}">
        <span class="cs-pick-icon" aria-hidden="true">${g.icon}</span><span>${g.name}</span></button>`).join('')}</div>
      <button type="button" class="btn ghost cs-mute" title="Couper / remettre le son"></button>
    </div>
    <div class="cs-night" hidden>🌙 <b>Heure de nuit</b> : le casino paie <b>+20 %</b> sur tous les gains jusqu'à 6 h.</div>
    <div class="cs-closed hud-card" hidden>🔒 <b>Le casino est fermé</b> par l'orga pour l'instant. Reviens plus tard !</div>
    <div class="cs-bet item" style="--i:5">
      <span class="cs-bet-label">Mise</span>
      <div class="cs-chips">${CHIPS.map((v) => `<button type="button" class="cs-chip v${v}" data-v="${v}">${v}</button>`).join('')}</div>
      <label class="cs-bet-input"><input id="cs-bet" type="number" min="1" step="1" inputmode="numeric"><span>pts</span></label>
      <div class="cs-bet-tools">
        <button type="button" class="btn ghost" data-b="half">½</button>
        <button type="button" class="btn ghost" data-b="double">×2</button>
        <button type="button" class="btn ghost" data-b="max">Max</button>
      </div>
      <span class="cs-bet-hint muted"></span>
    </div>
    <div class="cs-stage item" style="--i:6">
      <section class="cs-panel" data-panel="slots">
        <div class="slot">
          <div class="slot-head"><span class="slot-lights"></span><b>MACHINE <span>STDID</span></b><span class="slot-lights"></span></div>
          <div class="slot-window">
            <div class="slot-reel"><div class="slot-strip"></div></div>
            <div class="slot-reel"><div class="slot-strip"></div></div>
            <div class="slot-reel"><div class="slot-strip"></div></div>
            <div class="slot-line"></div>
          </div>
          <div class="cs-result" data-r="slots"></div>
          <button type="button" class="btn primary cs-go" data-go="slots">Tirer le levier ▸</button>
        </div>
        <aside class="slot-pay"><h4>Gains</h4><div class="slot-pay-rows"></div></aside>
      </section>

      <section class="cs-panel" data-panel="roulette">
        <div class="rl-wheel"><canvas width="320" height="320"></canvas><div class="rl-num"></div></div>
        <div class="rl-side">
          <div class="rl-history"></div>
          <div class="rl-scroll"><div class="rl-table"></div></div>
          <div class="rl-actions">
            <span class="rl-total">Mise totale : <b>0</b> pts</span>
            <button type="button" class="btn ghost" data-rl="clear">Effacer</button>
            <button type="button" class="btn ghost" data-rl="again" hidden>↺ Remettre</button>
            <button type="button" class="btn primary cs-go" data-go="roulette">Lancer la bille ▸</button>
          </div>
          <div class="cs-result" data-r="roulette"></div>
          <p class="muted rl-help">Choisis un jeton (la mise) puis clique sur le tapis pour le poser. Clic droit : retirer.
            Numéro plein ×36 · douzaine / colonne ×3 · rouge, noir, pair, impair, 1-18, 19-36 ×2.</p>
        </div>
      </section>

      <section class="cs-panel" data-panel="blackjack">
        <div class="bj">
          <div class="bj-row" data-who="dealer"><div class="bj-label">Croupier <b class="bj-total"></b></div><div class="bj-cards"></div></div>
          <div class="cs-result" data-r="blackjack"></div>
          <div class="bj-row" data-who="player"><div class="bj-label">Toi <b class="bj-total"></b></div><div class="bj-cards"></div></div>
          <div class="bj-actions">
            <button type="button" class="btn primary cs-go" data-go="blackjack">Distribuer ▸</button>
            <button type="button" class="btn ghost" data-bj="hit" hidden>Tirer une carte</button>
            <button type="button" class="btn ghost" data-bj="stand" hidden>Rester</button>
            <button type="button" class="btn ghost" data-bj="double" hidden>Doubler</button>
          </div>
          <p class="muted bj-help">Approche-toi de 21 sans dépasser. Le croupier tire jusqu'à 17. Blackjack payé ×2,5, victoire ×2, égalité = mise rendue.</p>
        </div>
      </section>

      <section class="cs-panel" data-panel="wheel">
        <div class="wf"><div class="wf-pointer"></div><canvas width="360" height="360"></canvas></div>
        <div class="wf-side">
          <h4>La roue de la fortune</h4>
          <ul class="wf-legend">
            <li><i class="x2"></i><b>×2</b> ta mise est doublée</li>
            <li><i class="x1"></i><b>Remboursé</b> tu récupères ta mise</li>
            <li><i class="lose"></i><b>Perdu</b> la maison garde tout</li>
            <li><i class="ticket"></i><b>Ticket</b> un ticket d'or de la boutique offert</li>
            <li><i class="gage"></i><b>Gage</b> un gage gratuit infligé à un pote au hasard</li>
          </ul>
          <button type="button" class="btn play cs-free" data-go="free" hidden>🎁 Tour gratuit (30 pts offerts) ▸</button>
          <p class="cs-free-next muted" hidden></p>
          <button type="button" class="btn primary cs-go" data-go="wheel">Faire tourner ▸</button>
          <div class="cs-result" data-r="wheel"></div>
        </div>
      </section>
    </div>
    <h3 class="sub-title">Journal du casino</h3>
    <div class="cs-feed"></div>`;

  const $c = (s) => root.querySelector(s);
  const $$c = (s) => [...root.querySelectorAll(s)];
  const betInput = $c('#cs-bet');

  // ---------- Mise ----------
  const maxBet = () => Math.min(info?.maxBet ?? 500, pts());
  const minBet = () => (game === 'wheel' ? info?.wheelMinBet ?? 30 : info?.minBet ?? 1);
  function setBet(v, fromInput = false) {
    bet = Math.max(1, Math.round(Number(v) || 0));
    if (info) bet = Math.min(bet, info.maxBet);
    if (!fromInput) betInput.value = bet;
    store.set('casino.bet', bet);
    $$c('.cs-chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.v) === bet));
    const hint = $c('.cs-bet-hint');
    const mn = minBet();
    hint.textContent = game === 'roulette' ? 'valeur du jeton à poser' : bet < mn ? `minimum ${mn} pts ici` : bet > pts() ? 'pas assez de points' : '';
  }
  $$c('.cs-chip').forEach((c) => c.addEventListener('click', () => { setBet(c.dataset.v); sfx.chip(); }));
  betInput.addEventListener('input', () => setBet(betInput.value, true));
  betInput.addEventListener('change', () => setBet(betInput.value));
  $c('.cs-bet-tools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]')?.dataset.b;
    if (b === 'half') setBet(Math.max(1, Math.floor(bet / 2)));
    if (b === 'double') setBet(bet * 2);
    if (b === 'max') setBet(Math.max(1, maxBet()));
    if (b) sfx.chip();
  });

  function showResult(gameId, html, kind = '') {
    const el = $c(`[data-r="${gameId}"]`);
    el.className = `cs-result ${kind}`;
    el.innerHTML = html;
    if (html) replay(el, 'show');
  }
  const signed = (n) => (n > 0 ? `+${n}` : String(n));

  // Après l'animation : on affiche le nouveau score (compteur animé en haut à droite), puis on resynchronise
  function settle(points, net) {
    if (state.me && typeof points === 'number') { state.me.points = points; renderMe(); }
    syncBalance(net);
    refresh();
    loadInfo();
  }
  function syncBalance(net) {
    const el = $('#cs-balance');
    const v = pts();
    if (Number(el.textContent) !== v) {
      if (net) countUp(el, Number(el.textContent) || 0, v, 900); else el.textContent = v;
      if (net) replay(el.parentElement, net > 0 ? 'up' : 'down');
    }
  }
  function celebrate(el, big) {
    const r = el.getBoundingClientRect();
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, big
      ? { count: 160, power: 14, confetti: true, colors: ['#ffc83d', '#b6ff3b', '#ff4fd8', '#ffffff'] }
      : { count: 50, power: 8, colors: ['#ffc83d', '#b6ff3b', '#ffffff'] });
    sfx.win(big);
  }
  function guard(min) {
    if (busy) return false;
    if (info && !info.open) { toast('Le casino est fermé pour l\'instant.', 'error'); return false; }
    if (bet < min) { toast(`Mise minimum : ${min} pts`, 'error'); return false; }
    if (bet > pts()) { toast(`Pas assez de points : tu as ${pts()} pts`, 'error'); return false; }
    return true;
  }
  async function call(path, body) {
    return api('POST', path, { profileId: state.me.id, ...body });
  }
  function setBusy(on) {
    busy = on;
    root.classList.toggle('busy', on);
    $$c('.cs-go, .cs-pick, [data-bj], [data-rl]').forEach((b) => { b.disabled = on; });
  }

  // =========================================================
  // Machine à sous
  // =========================================================
  const SYMS = ['🍒', '🍋', '🔔', '⭐', '💎', '⛪'];
  const reels = $$c('.slot-reel');
  const reelState = reels.map(() => SYMS[(Math.random() * SYMS.length) | 0]);
  const randSym = () => SYMS[(Math.random() * SYMS.length) | 0];
  function fillStrip(i, list) {
    const strip = reels[i].querySelector('.slot-strip');
    strip.innerHTML = list.map((s) => `<div class="slot-cell">${s}</div>`).join('');
    return strip;
  }
  // Au repos : symbole du milieu = dernier résultat
  reels.forEach((_, i) => { const s = fillStrip(i, [randSym(), reelState[i], randSym()]); s.style.transform = 'translateY(0)'; });

  function renderPaytable() {
    if (!info) return;
    $c('.slot-pay-rows').innerHTML = info.slots.slice().reverse().map((x) =>
      `<div class="slot-pay-row${x.s === '⛪' ? ' jackpot' : ''}"><span>${x.s}${x.s}${x.s}</span><b>×${x.three}${x.s === '⛪' ? ' + 💰' : ''}</b></div>`).join('')
      + `<div class="slot-pay-row two"><span>2 identiques</span><b>×1</b></div>`
      + info.slots.filter((x) => x.two > 1).map((x) => `<div class="slot-pay-row two"><span>2 × ${x.s}</span><b>×${x.two}</b></div>`).join('');
  }

  async function playSlots() {
    if (!guard(minBet())) return;
    setBusy(true);
    showResult('slots', '');
    $c('.slot').classList.remove('won', 'jackpot');
    let res;
    try { res = await call('/api/casino/slots', { bet }); } catch (err) { toast(esc(err.message), 'error'); setBusy(false); return; }
    $c('.slot').classList.add('spinning');
    const cell = reels[0].querySelector('.slot-cell').offsetHeight || 90;
    const stops = [];
    res.reels.forEach((final, i) => {
      const n = 18 + i * 7; // le 3e rouleau tourne plus longtemps
      const list = [randSym(), reelState[i], randSym()];
      for (let k = 0; k < n; k++) list.push(randSym());
      list.push(final, randSym());
      // résultat au milieu de la fenêtre (3 cases visibles)
      const strip = fillStrip(i, list);
      strip.style.transition = 'none';
      strip.style.transform = 'translateY(0)';
      void strip.offsetHeight;
      const dur = REDUCED ? 0 : 1100 + i * 450;
      strip.style.transition = REDUCED ? 'none' : `transform ${dur}ms cubic-bezier(.15,.7,.25,1.04)`;
      strip.style.transform = `translateY(${-(list.length - 3) * cell}px)`;
      reelState[i] = final;
      stops.push(wait(dur).then(() => { sfx.clunk(); replay(reels[i], 'stop'); }));
    });
    // petits « tic » pendant que ça tourne
    const ticker = REDUCED ? 0 : setInterval(() => sfx.tick(), 70);
    await Promise.all(stops);
    clearInterval(ticker);
    $c('.slot').classList.remove('spinning');
    const net = res.payout - res.bet;
    if (typeof res.pot === 'number') setJackpot(res.pot);
    if (res.jackpot) {
      $c('.slot').classList.add('won', 'jackpot');
      showResult('slots', `<b>💰 JACKPOT STDID !</b> Tu remportes la cagnotte de ${res.jackpot} pts · <em>${signed(net)} pts</em>`, 'win big');
      celebrate($c('.slot-window'), true);
      setTimeout(() => celebrate($c('.cs-jackpot'), true), 600);
    } else if (res.mult >= 20) {
      $c('.slot').classList.add('won', 'jackpot');
      showResult('slots', `<b>${res.reels[0] === '⛪' ? 'JACKPOT STDID' : 'GROS LOT'} !</b> ×${res.mult} · <em>${signed(net)} pts</em>`, 'win big');
      celebrate($c('.slot-window'), true);
    } else if (res.mult > 1) {
      $c('.slot').classList.add('won');
      showResult('slots', `<b>Gagné !</b> ×${res.mult} · <em>${signed(net)} pts</em>`, 'win');
      celebrate($c('.slot-window'), false);
    } else if (res.mult === 1) {
      showResult('slots', '<b>Mise remboursée</b> · 2 symboles identiques', 'push');
    } else {
      showResult('slots', `<b>Perdu</b> · <em>${signed(net)} pts</em>`, 'lose');
      sfx.lose();
    }
    settle(res.points, net);
    setBusy(false);
  }

  // =========================================================
  // Roulette
  // =========================================================
  const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
  const COLORS = { red: '#e8295c', black: '#1b0f30', green: '#26c26b' };
  const rlCanvas = $c('.rl-wheel canvas');
  const rl = { ctx: rlCanvas.getContext('2d'), angle: 0, ball: null, ballRel: null, ballR: 0, raf: 0, last: 0, spinning: false };
  const rlBets = new Map(); // "kind:value" → montant
  let lastBets = null;
  const history = store.get('casino.rlHistory', []);

  function drawRoulette() {
    const g = rl.ctx, S = 320, c = S / 2;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (rlCanvas.width !== S * dpr) { rlCanvas.width = rlCanvas.height = S * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, S, S);
    // bord extérieur
    g.beginPath(); g.arc(c, c, 156, 0, Math.PI * 2);
    const rim = g.createRadialGradient(c, c, 120, c, c, 158);
    rim.addColorStop(0, '#2a1650'); rim.addColorStop(1, '#0b0614');
    g.fillStyle = rim; g.fill();
    g.strokeStyle = '#b98cff'; g.lineWidth = 2; g.shadowColor = '#b98cff'; g.shadowBlur = 12; g.stroke(); g.shadowBlur = 0;
    const seg = (Math.PI * 2) / 37;
    g.save(); g.translate(c, c); g.rotate(rl.angle);
    for (let i = 0; i < 37; i++) {
      const n = ORDER[i];
      const a0 = i * seg - Math.PI / 2 - seg / 2;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 140, a0, a0 + seg); g.closePath();
      g.fillStyle = COLORS[colorOf(n)]; g.fill();
      g.strokeStyle = 'rgba(255,200,61,.55)'; g.lineWidth = 1; g.stroke();
      g.save(); g.rotate(a0 + seg / 2 + Math.PI / 2);
      g.fillStyle = '#fff'; g.font = '700 12px "Chakra Petch", Bahnschrift, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(n), 0, -126);
      g.restore();
    }
    // cône central
    g.beginPath(); g.arc(0, 0, 104, 0, Math.PI * 2);
    const cone = g.createRadialGradient(-20, -20, 10, 0, 0, 104);
    cone.addColorStop(0, '#3b1d70'); cone.addColorStop(1, '#120826');
    g.fillStyle = cone; g.fill();
    g.strokeStyle = 'rgba(255,200,61,.6)'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = '#ffc83d'; g.lineWidth = 3;
    for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(-34, 0); g.lineTo(34, 0); g.stroke(); }
    g.beginPath(); g.arc(0, 0, 12, 0, Math.PI * 2); g.fillStyle = '#ffc83d'; g.fill();
    g.restore();
    // bille
    if (rl.ball !== null) {
      const bx = c + Math.cos(rl.ball) * rl.ballR, by = c + Math.sin(rl.ball) * rl.ballR;
      g.beginPath(); g.arc(bx, by, 6, 0, Math.PI * 2);
      g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 10; g.fill(); g.shadowBlur = 0;
    }
  }
  // Rotation lente au repos (seulement quand la roulette est visible)
  function rlIdle(t) {
    rl.raf = requestAnimationFrame(rlIdle);
    const dt = Math.min(0.05, (t - (rl.last || t)) / 1000); rl.last = t;
    if (!rl.spinning && !REDUCED) rl.angle += dt * 0.25;
    if (!rl.spinning && rl.ballRel !== null) rl.ball = rl.angle + rl.ballRel; // la bille reste dans sa case
    drawRoulette();
  }
  function rlLoop(on) {
    cancelAnimationFrame(rl.raf); rl.raf = 0; rl.last = 0;
    if (on) rl.raf = requestAnimationFrame(rlIdle);
  }
  // Fait tourner la roue et la bille pour finir sur le numéro n (angle de la case n : en haut quand rotation = 0)
  function rlSpin(n) {
    const seg = (Math.PI * 2) / 37;
    const idx = ORDER.indexOf(n);
    const D = REDUCED ? 1 : 5200;
    const a0 = rl.angle, a1 = a0 + Math.PI * 2 * 1.6 + Math.random() * 0.8;
    const pocket = idx * seg - Math.PI / 2; // angle de la case dans le repère de la roue
    const b0 = (rl.ball ?? -Math.PI / 2) + Math.random();
    rl.ballRel = null;
    let b1 = a1 + pocket;
    while (b1 > b0 - Math.PI * 2 * 4) b1 -= Math.PI * 2; // la bille tourne dans l'autre sens, ~4-5 tours
    const t0 = performance.now();
    rl.spinning = true;
    let lastPocket = -1;
    return new Promise((resolve) => {
      const step = (t) => {
        const k = Math.min(1, (t - t0) / D);
        const e = 1 - Math.pow(1 - k, 3);
        rl.angle = a0 + (a1 - a0) * e;
        rl.ball = b0 + (b1 - b0) * (1 - Math.pow(1 - k, 2.2));
        // la bille tourne sur la piste puis tombe dans les cases (petit rebond)
        rl.ballR = k < 0.62 ? 148 : 148 - (148 - 116) * Math.min(1, (k - 0.62) / 0.2) + (k > 0.82 && k < 0.92 ? Math.sin((k - 0.82) * 31) * 4 : 0);
        const p = Math.floor(((rl.ball - rl.angle) / seg) % 37);
        if (p !== lastPocket) { lastPocket = p; if (k > 0.62 && k < 0.95) sfx.tick(); }
        if (k < 1) requestAnimationFrame(step); else { rl.ballRel = rl.ball - rl.angle; rl.spinning = false; resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  // Tapis : 0 | 3 lignes × 12 colonnes | 2:1 ; douzaines ; chances simples
  function buildTable() {
    const t = $c('.rl-table');
    let html = '<button type="button" class="rl-cell zero green" data-k="number" data-v="0" style="grid-row:1/4;grid-column:1">0</button>';
    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < 3; row++) {
        const n = col * 3 + (3 - row);
        html += `<button type="button" class="rl-cell ${colorOf(n)}" data-k="number" data-v="${n}" style="grid-row:${row + 1};grid-column:${col + 2}">${n}</button>`;
      }
    }
    for (let row = 0; row < 3; row++) html += `<button type="button" class="rl-cell out" data-k="column" data-v="${3 - row}" style="grid-row:${row + 1};grid-column:14">2:1</button>`;
    ['1 à 12', '13 à 24', '25 à 36'].forEach((l, i) => { html += `<button type="button" class="rl-cell out" data-k="dozen" data-v="${i + 1}" style="grid-row:4;grid-column:${2 + i * 4}/span 4">${l}</button>`; });
    [['low', '1-18'], ['even', 'Pair'], ['red', '<i class="dot red"></i>'], ['black', '<i class="dot black"></i>'], ['odd', 'Impair'], ['high', '19-36']]
      .forEach(([k, l], i) => { html += `<button type="button" class="rl-cell out" data-k="${k}" style="grid-row:5;grid-column:${2 + i * 2}/span 2">${l}</button>`; });
    t.innerHTML = html;
  }
  const keyOf = (el) => `${el.dataset.k}:${el.dataset.v ?? ''}`;
  function renderChips() {
    for (const el of $$c('.rl-cell')) {
      const amount = rlBets.get(keyOf(el)) || 0;
      let chip = el.querySelector('.rl-chip');
      if (amount && !chip) { chip = document.createElement('span'); chip.className = 'rl-chip'; el.append(chip); }
      if (chip) { if (amount) chip.textContent = amount; else chip.remove(); }
    }
    const total = [...rlBets.values()].reduce((a, b) => a + b, 0);
    $c('.rl-total b').textContent = total;
    $c('.rl-total').classList.toggle('over', total > pts());
  }
  function renderHistory() {
    $c('.rl-history').innerHTML = history.length
      ? history.map((n, i) => `<span class="rl-h ${colorOf(n)}${i === 0 ? ' last' : ''}">${n}</span>`).join('')
      : '<span class="muted">Derniers numéros sortis</span>';
  }
  $c('.rl-table').addEventListener('click', (e) => {
    const el = e.target.closest('.rl-cell');
    if (!el || busy) return;
    clearWinners();
    const k = keyOf(el);
    rlBets.set(k, (rlBets.get(k) || 0) + bet);
    sfx.chip();
    renderChips();
    replay(el.querySelector('.rl-chip'), 'drop');
  });
  $c('.rl-table').addEventListener('contextmenu', (e) => {
    const el = e.target.closest('.rl-cell');
    if (!el) return;
    e.preventDefault();
    if (busy) return;
    rlBets.delete(keyOf(el));
    renderChips();
  });
  $c('.rl-actions').addEventListener('click', (e) => {
    const a = e.target.closest('[data-rl]')?.dataset.rl;
    if (a === 'clear') { rlBets.clear(); clearWinners(); renderChips(); }
    if (a === 'again' && lastBets) { rlBets.clear(); lastBets.forEach(([k, v]) => rlBets.set(k, v)); clearWinners(); renderChips(); sfx.chip(); }
  });
  function clearWinners() { $$c('.rl-cell.hit, .rl-cell.won, .rl-cell.lost').forEach((el) => el.classList.remove('hit', 'won', 'lost')); }

  async function playRoulette() {
    if (busy) return;
    if (info && !info.open) { toast('Le casino est fermé pour l\'instant.', 'error'); return; }
    const total = [...rlBets.values()].reduce((a, b) => a + b, 0);
    if (!total) { toast('Pose d\'abord des jetons sur le tapis 🎲', 'error'); return; }
    if (total > pts()) { toast(`Pas assez de points : tu as ${pts()} pts`, 'error'); return; }
    setBusy(true);
    showResult('roulette', '');
    $c('.rl-num').className = 'rl-num';
    const bets = [...rlBets.entries()].map(([k, amount]) => {
      const [kind, v] = k.split(':');
      return v === '' ? { kind, amount } : { kind, value: Number(v), amount };
    });
    let res;
    try { res = await call('/api/casino/roulette', { bets }); } catch (err) { toast(esc(err.message), 'error'); setBusy(false); return; }
    await rlSpin(res.number);
    lastBets = [...rlBets.entries()];
    $c('[data-rl="again"]').hidden = false;
    history.unshift(res.number); history.length = Math.min(history.length, 14);
    store.set('casino.rlHistory', history);
    renderHistory();
    const num = $c('.rl-num');
    num.textContent = res.number;
    num.className = `rl-num show ${res.color}`;
    // tapis : numéro gagnant, mises gagnantes / perdantes
    for (const el of $$c('.rl-cell')) {
      if (el.dataset.k === 'number' && Number(el.dataset.v) === res.number) el.classList.add('hit');
      const b = res.bets.find((x) => x.kind === el.dataset.k && String(x.value ?? '') === (el.dataset.v ?? ''));
      if (b) el.classList.add(b.won ? 'won' : 'lost');
    }
    rlBets.clear();
    renderChips();
    const net = res.payout - res.bet;
    const label = { red: 'rouge', black: 'noir', green: 'vert' }[res.color];
    if (net > 0) {
      showResult('roulette', `<b>Le ${res.number} ${label} !</b> Gagné · <em>${signed(net)} pts</em>`, net >= res.bet * 10 ? 'win big' : 'win');
      celebrate(num, net >= res.bet * 10);
    } else if (net === 0) showResult('roulette', `<b>Le ${res.number} ${label}</b> · mise récupérée`, 'push');
    else { showResult('roulette', `<b>Le ${res.number} ${label}</b> · perdu <em>${signed(net)} pts</em>`, 'lose'); sfx.lose(); }
    settle(res.points, net);
    setBusy(false);
  }

  // =========================================================
  // Blackjack
  // =========================================================
  let hand = null; // main affichée (vue serveur)
  const bjRow = (who) => $c(`.bj-row[data-who="${who}"]`);
  const RED_SUITS = new Set(['♥', '♦']);
  function cardHtml(c) {
    if (!c) return `<div class="pcard back"><div class="pcard-in"><div class="pcard-face back-face">${LOGO}</div></div></div>`;
    const red = RED_SUITS.has(c.s) ? ' red' : '';
    return `<div class="pcard${red}"><div class="pcard-in"><div class="pcard-face">
      <span class="pc-corner">${c.r}<br>${c.s}</span><span class="pc-suit">${c.s}</span><span class="pc-corner br">${c.r}<br>${c.s}</span>
    </div><div class="pcard-face back-face">${LOGO}</div></div></div>`;
  }
  // Ajoute les nouvelles cartes une par une (et retourne la carte cachée du croupier quand la main se termine)
  async function renderHand(next) {
    for (const who of ['player', 'dealer']) {
      const box = bjRow(who).querySelector('.bj-cards');
      const cards = next ? next[who] : [];
      if (!next) { box.innerHTML = ''; continue; }
      const shown = [...box.children];
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        const el = shown[i];
        if (el && el.classList.contains('back') && c) {
          // carte cachée révélée
          el.outerHTML = cardHtml(c).replace('class="pcard', 'class="pcard flip');
          sfx.card();
          await wait(380);
        } else if (!el) {
          box.insertAdjacentHTML('beforeend', cardHtml(c));
          const added = box.lastElementChild;
          added.classList.add('deal');
          added.style.setProperty('--n', i);
          sfx.card();
          await wait(who === 'dealer' && next.done ? 520 : 260);
        }
      }
    }
    const p = $c('.bj-row[data-who="player"] .bj-total'), d = $c('.bj-row[data-who="dealer"] .bj-total');
    p.textContent = next ? next.playerTotal : '';
    d.textContent = next ? (next.done ? next.dealerTotal : `${next.dealerTotal} + ?`) : '';
    p.classList.toggle('bust', !!next && next.playerTotal > 21);
    d.classList.toggle('bust', !!next && next.done && next.dealerTotal > 21);
  }
  function bjButtons() {
    const playing = hand && !hand.done;
    $c('[data-go="blackjack"]').hidden = !!playing;
    $c('[data-go="blackjack"]').textContent = hand ? 'Nouvelle main ▸' : 'Distribuer ▸';
    $c('[data-bj="hit"]').hidden = !playing;
    $c('[data-bj="stand"]').hidden = !playing;
    $c('[data-bj="double"]').hidden = !(playing && hand.canDouble);
  }
  function bjOutcome() {
    if (!hand?.done) return;
    const net = hand.payout - hand.bet;
    const msgs = {
      blackjack: [`<b>BLACKJACK !</b> · <em>${signed(net)} pts</em>`, 'win big'],
      win: [`<b>Gagné !</b> ${hand.dealerTotal > 21 ? 'Le croupier saute.' : `${hand.playerTotal} contre ${hand.dealerTotal}.`} <em>${signed(net)} pts</em>`, 'win'],
      push: ['<b>Égalité</b> · mise rendue', 'push'],
      lose: [`<b>Perdu</b> · ${hand.dealerTotal} contre ${hand.playerTotal} <em>${signed(net)} pts</em>`, 'lose'],
      bust: [`<b>Sauté !</b> Plus de 21 · <em>${signed(net)} pts</em>`, 'lose'],
    };
    const [html, kind] = msgs[hand.result] || ['', ''];
    showResult('blackjack', html, kind);
    if (net > 0) celebrate(bjRow('player'), hand.result === 'blackjack'); else if (net < 0) sfx.lose();
    return net;
  }
  async function bjAction(action) {
    if (action === 'deal') { if (!guard(minBet())) return; } else if (busy || !hand || hand.done) return;
    if (action === 'double' && hand.bet > pts()) { toast(`Pas assez de points pour doubler (il faut ${hand.bet} pts)`, 'error'); return; }
    setBusy(true);
    if (action === 'deal') { showResult('blackjack', ''); hand = null; await renderHand(null); }
    let res;
    try { res = await call('/api/casino/blackjack', { action, bet }); } catch (err) { toast(esc(err.message), 'error'); setBusy(false); bjButtons(); return; }
    hand = res.hand;
    await renderHand(hand);
    setBusy(false);
    bjButtons();
    if (hand.done) settle(res.points, bjOutcome());
    else if (state.me) { state.me.points = res.points; syncBalance(0); }
  }
  root.querySelector('.bj-actions').addEventListener('click', (e) => {
    const a = e.target.closest('[data-bj]')?.dataset.bj;
    if (a) bjAction(a);
  });

  // =========================================================
  // Roue de la fortune
  // =========================================================
  const wfCanvas = $c('.wf canvas');
  const wf = { ctx: wfCanvas.getContext('2d'), angle: 0 };
  const WF_STYLE = {
    x2: { fill: '#b6ff3b', text: '#0d1a00' }, x1: { fill: '#b98cff', text: '#16062a' }, lose: { fill: '#1b0f30', text: '#9d90bd' },
    ticket: { fill: '#ffc83d', text: '#241a00' }, gage: { fill: '#ff4fd8', text: '#2a0020' },
  };
  const WF_ICON = { ticket: '🎫', gage: '😈', x2: '', x1: '', lose: '' };
  function drawWheel() {
    const segs = info?.wheel || [];
    const g = wf.ctx, S = 360, c = S / 2;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (wfCanvas.width !== S * dpr) wfCanvas.width = wfCanvas.height = S * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(c, c, 172, 0, Math.PI * 2); g.fillStyle = '#0b0614'; g.fill();
    g.strokeStyle = '#ffc83d'; g.lineWidth = 3; g.shadowColor = '#ffc83d'; g.shadowBlur = 16; g.stroke(); g.shadowBlur = 0;
    // ampoules autour
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.beginPath(); g.arc(c + Math.cos(a) * 164, c + Math.sin(a) * 164, 3, 0, Math.PI * 2);
      g.fillStyle = (i + Math.floor(performance.now() / 300)) % 2 && !REDUCED ? '#fff6d6' : '#ffc83d'; g.fill();
    }
    if (!segs.length) return;
    const seg = (Math.PI * 2) / segs.length;
    g.save(); g.translate(c, c); g.rotate(wf.angle);
    segs.forEach((s, i) => {
      const st = WF_STYLE[s.id] || WF_STYLE.lose;
      const a0 = i * seg - Math.PI / 2 - seg / 2;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 155, a0, a0 + seg); g.closePath();
      g.fillStyle = st.fill; g.fill();
      g.strokeStyle = 'rgba(11,6,20,.8)'; g.lineWidth = 2; g.stroke();
      g.save(); g.rotate(a0 + seg / 2);
      const left = Math.cos(a0 + seg / 2 + wf.angle) < -0.05; // case sur la moitié gauche : on retourne le texte
      if (left) g.rotate(Math.PI);
      g.textAlign = left ? 'left' : 'right'; g.textBaseline = 'middle'; g.fillStyle = st.text;
      g.font = `700 ${s.label.length > 6 ? 13 : 18}px "Chakra Petch", Bahnschrift, sans-serif`;
      g.fillText(`${WF_ICON[s.id] ? WF_ICON[s.id] + ' ' : ''}${s.label}`, left ? -142 : 142, 0);
      g.restore();
    });
    g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fillStyle = '#160a28'; g.fill();
    g.strokeStyle = '#ffc83d'; g.lineWidth = 3; g.stroke();
    g.restore();
  }
  let wfRaf = 0;
  function wfLoop(on) {
    cancelAnimationFrame(wfRaf); wfRaf = 0;
    if (!on) return;
    const step = () => { wfRaf = requestAnimationFrame(step); drawWheel(); };
    wfRaf = requestAnimationFrame(step);
  }
  function wfSpin(index) {
    const n = info.wheel.length, seg = (Math.PI * 2) / n;
    const a0 = wf.angle % (Math.PI * 2);
    // la case index doit finir en haut (sous le pointeur) : angle = -index × seg, + petit décalage aléatoire dans la case
    let a1 = -index * seg + (Math.random() - 0.5) * seg * 0.6;
    while (a1 < a0 + Math.PI * 2 * 5) a1 += Math.PI * 2;
    const D = REDUCED ? 1 : 5000;
    const t0 = performance.now();
    let lastSeg = null;
    const pointer = $c('.wf-pointer');
    return new Promise((resolve) => {
      const step = (t) => {
        const k = Math.min(1, (t - t0) / D);
        wf.angle = a0 + (a1 - a0) * (1 - Math.pow(1 - k, 4));
        const s = Math.floor((wf.angle + seg / 2) / seg);
        if (s !== lastSeg) { lastSeg = s; sfx.tick(); if (!REDUCED) replay(pointer, 'flick'); }
        if (k < 1) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    });
  }
  async function playWheel(free = false) {
    if (!info) return;
    if (free) { if (busy || (info && !info.open)) return; } else if (!guard(minBet())) return;
    setBusy(true);
    showResult('wheel', '');
    let res;
    try { res = await call('/api/casino/wheel', free ? { free: true } : { bet }); } catch (err) { toast(esc(err.message), 'error'); setBusy(false); return; }
    if (free) { info.freeSpinAt = res.freeSpinAt; renderFree(); }
    await wfSpin(res.index);
    const net = res.payout - res.bet;
    const box = $c('.wf');
    if (res.segment === 'x2') { showResult('wheel', `<b>DOUBLÉ !</b> · <em>${signed(net)} pts</em>`, 'win'); celebrate(box, false); }
    else if (res.segment === 'x1') showResult('wheel', res.free ? `<b>Mise offerte gagnée</b> · <em>+${res.payout} pts</em>` : '<b>Remboursé</b> · tu récupères ta mise', res.free ? 'win' : 'push');
    else if (res.segment === 'ticket' && res.prize) {
      showResult('wheel', `<b>🎫 Ticket offert !</b> « ${esc(res.prize.name)} » (valeur ${res.prize.value} pts) est dans tes tickets.`, 'win big');
      celebrate(box, true);
    } else if (res.segment === 'gage' && res.prize) {
      const p = res.prize;
      const how = p.outcome === 'reversed' ? `… mais ${esc(p.victim)} avait un <b>Uno Reverse</b> : c'est pour toi 😱`
        : p.outcome === 'reversed-blocked' ? `… renvoyé par un Uno Reverse, mais ton bouclier l'a bloqué 😅`
        : p.outcome === 'blocked' ? `… mais ${esc(p.victim)} avait un <b>bouclier</b> 🛡️`
        : `infligé gratuitement à <b>${esc(p.victim)}</b> 😈`;
      showResult('wheel', `<b>${p.icon} ${esc(p.name)}</b> ${how}`, p.outcome === 'ok' ? 'win big' : 'push');
      if (p.outcome === 'ok') celebrate(box, true); else sfx.lose();
    } else if (res.prize === null && (res.segment === 'ticket' || res.segment === 'gage')) {
      showResult('wheel', '<b>Boutique vide</b> · mise remboursée', 'push');
    } else { showResult('wheel', res.free ? '<b>Perdu</b> · rien de perdu, c\'était gratuit 😉' : `<b>Perdu</b> · <em>${signed(net)} pts</em>`, 'lose'); sfx.lose(); }
    settle(res.points, net);
    setBusy(false);
  }

  // =========================================================
  // Navigation, journal, chargement
  // =========================================================
  function selectGame(id, focus = false) {
    game = id;
    store.set('casino.game', id);
    $$c('.cs-pick').forEach((b) => b.classList.toggle('active', b.dataset.game === id));
    $$c('.cs-panel').forEach((p) => { p.hidden = p.dataset.panel !== id; });
    const panel = $c(`.cs-panel[data-panel="${id}"]`);
    if (focus) replay(panel, 'entering');
    rlLoop(id === 'roulette' && !tab.hidden);
    wfLoop(id === 'wheel' && !tab.hidden);
    if (id === 'wheel' && bet < minBet()) setBet(minBet()); else setBet(bet);
  }
  $$c('.cs-pick').forEach((b) => b.addEventListener('click', () => { if (!busy && b.dataset.game !== game) selectGame(b.dataset.game, true); }));
  $c('[data-go="slots"]').addEventListener('click', playSlots);
  $c('[data-go="roulette"]').addEventListener('click', playRoulette);
  $c('[data-go="blackjack"]').addEventListener('click', () => bjAction('deal'));
  $c('[data-go="wheel"]').addEventListener('click', () => playWheel(false));
  $c('[data-go="free"]').addEventListener('click', () => playWheel(true));

  // ---------- Jackpot commun, tour gratuit (toutes les 12 h), heure de nuit ----------
  function setJackpot(v) {
    const el = $('#cs-jackpot');
    const old = Number(el.textContent);
    if (Number.isFinite(old) && old !== v) countUp(el, old, v, 800); else el.textContent = v;
  }
  const fmtWait = (ms) => { const m = Math.ceil(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  function renderFree() {
    if (!info) return;
    const ready = info.freeSpinAt === 0;
    $c('[data-go="free"]').hidden = !ready;
    const next = $c('.cs-free-next');
    next.hidden = ready || !info.freeSpinAt;
    if (!ready && info.freeSpinAt) next.textContent = `🎁 Prochain tour gratuit dans ${fmtWait(info.freeSpinAt - Date.now())}`;
    // Pastille sur l'onglet Casino quand un tour gratuit attend
    $('.tabs [data-tab="casino"]')?.classList.toggle('has-gift', ready);
  }

  const muteBtn = $c('.cs-mute');
  const renderMute = () => { muteBtn.textContent = muted ? '🔇' : '🔊'; muteBtn.setAttribute('aria-label', muted ? 'Remettre le son' : 'Couper le son'); };
  muteBtn.addEventListener('click', () => { muted = !muted; store.set('casino.mute', muted); renderMute(); });
  renderMute();

  // Espace = jouer (machine à sous / roue), quand on est sur l'onglet
  addEventListener('keydown', (e) => {
    const arcadeOpen = $('#arcade') && !$('#arcade').hidden;
    if (tab.hidden || e.key !== ' ' || arcadeOpen || e.target.closest?.('input, textarea, button, select')) return;
    if (game === 'slots' || game === 'wheel') { e.preventDefault(); (game === 'slots' ? playSlots : playWheel)(); }
  });

  function renderFeed() {
    const feed = info?.feed || [];
    $c('.cs-feed').innerHTML = feed.length ? feed.slice(0, 12).map((f) => {
      const net = f.payout - f.bet;
      const prize = (f.prize ? ` · ${f.prize.icon || '🎫'} ${esc(f.prize.name)}${f.prize.victim ? ` → ${esc(f.prize.victim)}` : ''}` : '')
        + (f.jackpot ? ` · <b class="cs-feed-jackpot">💰 JACKPOT ${f.jackpot} pts</b>` : '') + (f.free ? ' · tour gratuit' : '');
      const mine = f.profileId === state.me?.id ? ' mine' : '';
      return `<div class="cs-feed-row ${net > 0 ? 'win' : net < 0 ? 'lose' : 'push'}${mine}">
        <span class="cs-feed-game">${GAMES.find((g) => g.id === f.game)?.icon || '🎲'}</span>
        <span class="cs-feed-who"><b>${esc(f.name)}</b> · ${GAME_NAME[f.game] || f.game}${prize}</span>
        <span class="cs-feed-net">${net > 0 ? '+' : ''}${net}</span>
        <span class="cs-feed-when muted">${typeof timeAgo === 'function' ? timeAgo(f.at) : ''}</span></div>`;
    }).join('') : '<p class="muted">Personne n\'a encore joué. Lance-toi !</p>';
  }

  async function loadInfo() {
    try {
      const first = !info;
      info = await api('GET', `/api/casino?profileId=${encodeURIComponent(state.me?.id || '')}`);
      $c('.cs-closed').hidden = info.open;
      root.classList.toggle('closed', !info.open);
      renderPaytable();
      renderFeed();
      renderFree();
      setJackpot(info.jackpot ?? 0);
      $c('.cs-night').hidden = !info.night;
      betInput.max = info.maxBet;
      if (first) {
        setBet(bet);
        // main de blackjack en cours (ex. onglet rechargé) : on la reprend
        if (info.hand && !hand) { hand = info.hand; await renderHand(hand); bjButtons(); }
      }
    } catch { /* hors ligne : on réessaiera */ }
  }

  buildTable();
  renderChips();
  renderHistory();
  bjButtons();
  selectGame(game);
  drawRoulette();

  // Onglet fermé : jackpot, tour gratuit (pastille sur l'onglet) et heure de nuit arrivent avec /api/state
  afterRefresh.push(() => {
    const lite = state.bonus?.casino;
    if (!lite) return;
    // Casino pas encore ouvert : juste la pastille de l'onglet
    if (!info) { $('.tabs [data-tab="casino"]')?.classList.toggle('has-gift', lite.freeSpinAt === 0); return; }
    Object.assign(info, { open: lite.open, freeSpinAt: lite.freeSpinAt, night: lite.night });
    if (!busy) { renderFree(); setJackpot(lite.jackpot); $c('.cs-night').hidden = !lite.night; }
  });

  // L'onglet devient visible / caché : on charge et on (dés)active les animations
  let feedTimer = 0;
  new MutationObserver(() => {
    const visible = !tab.hidden;
    clearInterval(feedTimer);
    if (visible) {
      loadInfo();
      syncBalance(0);
      feedTimer = setInterval(() => { if (!busy) { loadInfo(); syncBalance(0); } }, 15000);
    }
    rlLoop(visible && game === 'roulette');
    wfLoop(visible && game === 'wheel');
  }).observe(tab, { attributes: true, attributeFilter: ['hidden'] });
})();
