// Mouse, keys and pad become one thing: where the keeper wants the light.
// confirm and pause are true for exactly one frame.
// game.setPaused(on) for the screens; game.rumble(strong, weak, ms) for anybody.
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export default {
  order: 10,
  init(game) {
    const st = game.state;
    const I = st.input = { aim: -0.6, focus: false, confirm: false, pause: false, device: 'mouse', active: false };
    const q = this.q = { confirm: false, pause: false }, keys = this.keys = new Set();
    this.mouse = false; this.swing = 0; this.prev = [];
    const use = d => { I.device = d; I.active = true; };
    const aimAt = e => {
      const v = game.view, x = v.wx(e.clientX), y = v.wy(e.clientY);
      if (Math.hypot(x, y) > 14) I.aim = Math.atan2(y, x);
    };
    const moved = e => { if (e.pointerType === 'mouse' && !e.movementX && !e.movementY && I.device !== 'mouse') return; use('mouse'); aimAt(e); };
    addEventListener('pointermove', moved);
    addEventListener('pointerdown', e => {
      use('mouse'); aimAt(e);
      if (e.button === 0) { this.mouse = true; q.confirm = true; }
    });
    addEventListener('pointerup', e => { if (e.button === 0) this.mouse = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('keydown', e => {
      const k = e.code;
      if (/^(Arrow|Space)/.test(k)) e.preventDefault();
      if (e.repeat) return;
      keys.add(k);
      if (k === 'KeyA' || k === 'KeyD' || k === 'ArrowLeft' || k === 'ArrowRight') {
        if (I.device !== 'keys' && st.beam) I.aim = st.beam.angle;
        use('keys');
      }
      if (k === 'Escape' || k === 'KeyP') q.pause = true;
      // a focused button already answers Enter and Space by itself
      if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') q.confirm = true;
    });
    addEventListener('keyup', e => keys.delete(e.code));
    const lost = () => { keys.clear(); this.mouse = false; if (st.mode === 'play' && !game.paused) game.setPaused(true); };
    const robot = navigator.webdriver || /Headless/.test(navigator.userAgent); // test browsers lose focus all the time
    if (!robot) addEventListener('blur', lost);
    document.addEventListener('visibilitychange', () => { if (document.hidden && !robot) lost(); });

    game.setPaused = on => {
      on = !!on && st.mode === 'play';
      if (on === game.paused) return;
      game.paused = on; game.emit('pause', { on });
    };
    game.rumble = (strong, weak, ms = 120) => {
      if (I.device !== 'pad') return;
      const p = this.pad; if (!p?.vibrationActuator) return;
      p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
    };
    const clear = () => { if (game.paused) { game.paused = false; game.emit('pause', { on: false }); } };
    game.on('ui:restart', clear); game.on('ui:start', clear); game.on('end', clear);
    game.on('ship:wreck', () => game.rumble(1, .5, 380));
    game.on('ship:home', () => game.rumble(0, .35, 140));
    game.on('deep:rise', () => game.rumble(.8, 0, 700));
    game.on('deep:flinch', () => game.rumble(.3, .6, 160));
    game.on('lens', () => game.rumble(0, .3, 35));
  },
  update(dt, game) {
    const I = game.state.input, q = this.q, keys = this.keys, st = game.state;
    // pad
    this.pad = null;
    for (const p of navigator.getGamepads?.() || []) if (p && p.connected && (p.mapping === 'standard' || p.axes.length >= 4)) { this.pad = p; break; }
    let padFocus = false;
    if (this.pad) {
      const p = this.pad, b = i => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > .35);
      const edge = i => b(i) && !this.prev[i];
      const l = Math.hypot(p.axes[0], p.axes[1]), r = Math.hypot(p.axes[2] || 0, p.axes[3] || 0);
      const m = Math.max(l, r);
      if (m > .45) {
        const x = r >= l ? p.axes[2] : p.axes[0], y = r >= l ? p.axes[3] : p.axes[1];
        I.device = 'pad'; I.active = true; I.aim = Math.atan2(y, x);
      }
      padFocus = b(0) || b(7) || b(6) || b(5);
      if (padFocus) { I.device = 'pad'; I.active = true; }
      if (edge(0)) q.confirm = true;
      if (edge(9)) q.pause = true;
      this.prev = p.buttons.map((_, i) => b(i));
    }
    // keys: the aim gathers speed, so a tap is a nudge and a hold is a sweep
    const dir = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const top = I.focus ? 1.5 : 3.4;
    this.swing += (dir * top - this.swing) * Math.min(1, dt * (dir ? 6 : 16));
    if (I.device === 'keys' && !game.paused) I.aim = wrap(I.aim + this.swing * dt);

    I.focus = !game.paused && (this.mouse || keys.has('Space') || padFocus);
    I.confirm = q.confirm; I.pause = q.pause; q.confirm = q.pause = false;
    if (I.pause && st.mode === 'play') game.setPaused(!game.paused);

    const hide = (st.mode === 'play' && !game.paused) || I.device !== 'mouse';
    if (hide !== this.hidden) { this.hidden = hide; document.documentElement.style.cursor = hide ? 'none' : ''; }
  },
};
