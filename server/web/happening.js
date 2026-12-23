// =========================================================
// Happenings (côté site) : annonce en énorme au même moment chez tout le monde (heure du serveur),
// roulette forcée du perdant, ASMR du perdant. Règles et textes : server/happening.js ; rendu : happening-fx.js.
// Dans un launcher récent (window.lan.features contient 'happening'), c'est le launcher qui affiche les
// annonces par-dessus le jeu et qui joue l'ASMR : le site ne garde que la roulette du perdant.
// Chargé après app.js : utilise $, esc, REDUCED, fx, store, toast, state, api, refresh, afterRefresh, LAUNCHER.
// =========================================================
(() => {
  const FX = window.HappeningFX;
  if (!FX) return;
  const NATIVE = !!(LAUNCHER && Array.isArray(LAUNCHER.features) && LAUNCHER.features.includes('happening'));
  const now = () => Date.now() + (state.clockOffset || 0); // heure du serveur
  const timers = new Map(); // clé d'annonce → minuteur jusqu'à son heure
  const queue = [];
  let showing = false;
  const BURST = {
    go: ['#ff4fd8', '#b98cff', '#ffc83d', '#ffffff'], loser: ['#ff3d6e', '#ff8a3d', '#ffffff'],
    win: ['#b6ff3b', '#3dffa8', '#ffc83d', '#ffffff'], lose: ['#ff3d6e', '#ff4fd8', '#ffffff'],
  };

  function markSeen(key) {
    const seen = store.get('seenHappenings', []);
    if (!seen.includes(key)) store.set('seenHappenings', [...seen, key].slice(-40));
  }

  // ---------- Annonces plein écran (une à la fois) ----------
  async function next() {
    if (showing) return;
    const a = queue.shift();
    if (!a) return;
    showing = true;
    await FX.show(a, {
      me: state.me?.id,
      onBurst: () => fx.burst(innerWidth / 2, innerHeight / 2, { count: 200, power: 15, confetti: true, colors: BURST[a.theme] || BURST.go }),
    });
    showing = false;
    next();
  }
  // Petits pop-ups de gages : dans la pile de toasts, l'un après l'autre, sans attendre les annonces plein écran
  let gages = Promise.resolve();
  function reveal(a) {
    timers.delete(a.key);
    markSeen(a.key);
    if (a.theme === 'gage') {
      if (!NATIVE) gages = gages.then(() => FX.show(a, { me: state.me?.id, host: $('#toasts') }));
      return;
    }
    if (!NATIVE) { queue.push(a); next(); }
    check();
  }

  function check() {
    const hp = state.happening;
    if (!hp || !state.me) return;
    const keys = new Set((hp.announces || []).map((a) => a.key));
    for (const [key, t] of timers) if (!keys.has(key)) { clearTimeout(t); timers.delete(key); } // annulée par l'orga
    const seen = store.get('seenHappenings', []);
    for (const a of hp.announces || []) {
      if (a.theme === 'reveal') continue; // le grand dévoilement a sa propre cinématique (reveal.js)
      if (seen.includes(a.key) || timers.has(a.key) || now() > a.until) continue;
      if (a.skipTarget && a.target === state.me.id) { markSeen(a.key); continue; }
      timers.set(a.key, setTimeout(() => reveal(a), Math.max(0, a.revealAt - now())));
    }
    renderRoulette(hp.current);
    renderAsmr(hp.asmr);
  }
  afterRefresh.push(check);

  // ---------- Roulette du perdant : tous ses points sur rouge ou noir ----------
  const modal = document.createElement('div');
  modal.className = 'modal hp-roulette';
  modal.hidden = true;
  modal.innerHTML = `
    <div class="hud-panel" role="dialog" aria-modal="true" aria-labelledby="hp-rl-title">
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <div class="kicker">// HAPPENING · ROULETTE</div>
      <h1 id="hp-rl-title">Tu as perdu 💀</h1>
      <p class="hp-bet"></p>
      <div class="hp-strip"><i class="hp-needle"></i><div class="hp-reel"></div></div>
      <div class="hp-colors">
        <button type="button" class="btn" data-color="red">Rouge</button>
        <button type="button" class="btn" data-color="black">Noir</button>
      </div>
      <div class="hp-result" aria-live="polite"></div>
      <div class="row end"><button type="button" class="btn ghost" data-close hidden>Fermer</button></div>
    </div>`;
  document.body.append(modal);
  const $m = (s) => modal.querySelector(s);
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
  const CELL = 60; // largeur d'une case + écart (happening.css)
  let busy = false;    // tirage en cours ou résultat affiché : on attend que le joueur ferme
  let revealTimer = 0;

  function fillReel(numbers) {
    $m('.hp-reel').innerHTML = numbers.map((n) => `<span class="hp-cell ${colorOf(n)}">${n}</span>`).join('');
  }
  function renderRoulette(cur) {
    if (busy) return;
    clearTimeout(revealTimer);
    const mine = !!cur && cur.rouletteWaiting && cur.loser?.id === state.me.id;
    if (!mine) { modal.hidden = true; return; }
    // Le choix s'ouvre au moment où le perdant est annoncé à tout le monde
    if (now() < cur.loser.revealAt) { revealTimer = setTimeout(check, cur.loser.revealAt - now() + 50); return; }
    if (!modal.hidden) return;
    $m('.hp-bet').innerHTML = `Tu mises <b>TOUS tes points : ${Math.max(0, cur.loser.points)} pts</b>. Double ou rien.`;
    $m('.hp-result').textContent = '';
    $m('.hp-result').className = 'hp-result';
    $m('[data-close]').hidden = true;
    for (const b of modal.querySelectorAll('[data-color]')) b.disabled = false;
    const reel = $m('.hp-reel');
    reel.style.transition = 'none';
    reel.style.transform = `translateX(-${CELL / 2}px)`;
    fillReel(Array.from({ length: 12 }, () => Math.floor(Math.random() * 37)));
    modal.hidden = false;
  }

  // Bande de numéros qui défile et s'arrête sur le numéro tiré par le serveur
  function spinStrip(n) {
    const reel = $m('.hp-reel');
    const count = 64, target = 56;
    const nums = Array.from({ length: count }, () => Math.floor(Math.random() * 37));
    nums[target] = n;
    fillReel(nums);
    reel.style.transition = 'none';
    reel.style.transform = `translateX(-${CELL / 2}px)`;
    void reel.offsetWidth;
    const end = -(target * CELL + CELL / 2) + (Math.random() * 30 - 15);
    const D = REDUCED ? 0 : 5200;
    reel.style.transition = D ? `transform ${D}ms cubic-bezier(.1, .65, .15, 1)` : 'none';
    reel.style.transform = `translateX(${end}px)`;
    let last = 0;
    const tick = () => { // petit « tic » à chaque case qui passe sous l'aiguille
      const x = new DOMMatrixReadOnly(getComputedStyle(reel).transform).m41;
      const cell = Math.floor(-x / CELL);
      if (cell !== last) { last = cell; FX.SYNTH.tick(); }
      if (reel.style.transform && Math.abs(x - end) > 1) requestAnimationFrame(tick);
    };
    if (D) requestAnimationFrame(tick);
    return new Promise((r) => setTimeout(() => { reel.children[target]?.classList.add('hit'); r(); }, D + 100));
  }

  async function play(color) {
    busy = true;
    for (const b of modal.querySelectorAll('[data-color]')) b.disabled = true;
    let r;
    try {
      r = await api('POST', '/api/happening/roulette', { profileId: state.me.id, color });
    } catch (err) {
      toast(esc(err.message), 'error');
      busy = false;
      modal.hidden = true;
      refresh();
      return;
    }
    const res = $m('.hp-result');
    if (r.number === null) {
      res.textContent = "0 pt à miser… même pas mal 😅";
    } else {
      await spinStrip(r.number);
      const won = r.payout > r.bet;
      res.className = `hp-result ${won ? 'win' : 'lose'}`;
      res.textContent = `${r.number} ${{ red: 'rouge', black: 'noir', green: 'vert' }[r.colorHit]} · ${won ? `+${r.bet}` : `−${r.bet}`} pts`;
      FX.sound(won ? 'win' : 'lose');
      if (won) fx.burst(innerWidth / 2, innerHeight / 2, { count: 160, power: 13, confetti: true, colors: BURST.win });
    }
    $m('[data-close]').hidden = false;
    refresh();
  }
  modal.addEventListener('click', (e) => {
    const c = e.target.closest('[data-color]');
    if (c && !c.disabled) play(c.dataset.color);
    if (e.target.closest('[data-close]')) { modal.hidden = true; busy = false; check(); }
  });

  // ---------- ASMR du perdant (dans le navigateur, ou un ancien launcher) ----------
  const bar = document.createElement('div');
  bar.className = 'hp-asmr-bar';
  bar.hidden = true;
  bar.innerHTML = `<span>🎧 Tu as perdu : l'ASMR t'attend…</span><button type="button" class="btn primary">Lancer le son</button>`;
  document.body.append(bar);
  let asmrTimer = 0, starting = false;
  async function startAsmr() {
    if (starting || FX.asmr.playing) return;
    starting = true;
    const ok = await FX.asmr.start();
    starting = false;
    bar.hidden = ok; // son bloqué par le navigateur : il faut un clic
  }
  bar.querySelector('button').addEventListener('click', startAsmr);
  function renderAsmr(as) {
    clearTimeout(asmrTimer);
    const mine = !NATIVE && !!as && as.profileId === state.me.id;
    if (!mine) { FX.asmr.stop(); bar.hidden = true; return; }
    if (now() < as.startAt) { asmrTimer = setTimeout(check, as.startAt - now() + 50); return; }
    startAsmr();
  }
})();
