// Ships: a lamp and a guess in the dark; in the light they answer, heel over and follow the beam home.
const TAU = Math.PI * 2;
const KIND = {
  boat:    { L: 28, W: 11, dark: 31, lit: 50, turn: 1.75 },
  steamer: { L: 37, W: 13, dark: 27, lit: 43, turn: 1.25 },
  liner:   { L: 47, W: 15, dark: 23, lit: 37, turn: .95 },
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (dt, k) => 1 - Math.exp(-dt * k);
let id = 1, fx = [], flot = [];

function launch(g, { x, y, kind, first }) {
  const s = g.state, K = KIND[kind];
  let aim = Math.atan2(-y, -x);
  // an unlit ship is usually on its way to something hard
  let best = null, bw = 1e9;
  if (!first) for (const o of s.rocks || []) {
    const a = Math.abs(wrap(Math.atan2(o.y - y, o.x - x) - aim)), d = Math.hypot(o.x - x, o.y - y);
    if (a < .55 && d > 230 && d * .001 + a < bw) { bw = d * .001 + a; best = o; }
  } else if (s.rocks?.[0]) best = { x: s.rocks[0].x, y: s.rocks[0].y + 38 };
  if (best) aim = Math.atan2(best.y - y, best.x - x);
  const o = { id: id++, x, y, h: aim, v: K.dark, r: K.W * .55, kind, lit: 0, state: 'sail', t: 0, course: aim, turn: 0, heel: 0, held: false, memo: 0, danger: 0, flash: 0, bell: 0, wake: [], wt: 0, seed: Math.random() * 100, first };
  s.ships.push(o);
  fx.push({ type: 'call', o, t: 0, life: 2.4 });
  g.emit('ship:in', { ship: o });
  return o;
}

function wreck(g, o, by) {
  if (!o || o.state !== 'sail') return;
  o.state = 'wreck'; o.t = 0; o.by = by; o.held = false;
  g.state.shake = Math.max(g.state.shake || 0, by === 'deep' ? .75 : .55);
  fx.push({ type: 'crash', x: o.x, y: o.y, t: 0, life: 2.6 });
  for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, v = 14 + Math.random() * 46; flot.push({ x: o.x, y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: Math.random() * TAU, w: (Math.random() - .5) * 3, l: 3 + Math.random() * 7, t: 0, life: 7 + Math.random() * 7 }); }
  g.emit('ship:wreck', { ship: o, by });
}

function home(g, o) {
  o.state = 'home'; o.t = 0; o.held = false;
  fx.push({ type: 'home', x: o.x, y: o.y, t: 0, life: 2.2 });
  for (let i = 0; i < 14; i++) fx.push({ type: 'spark', x: o.x, y: o.y, a: Math.random() * TAU, v: 20 + Math.random() * 50, t: -Math.random() * .35, life: 1.1 + Math.random() * .8 });
  g.emit('ship:home', { ship: o });
}

function sail(dt, g, o) {
  const s = g.state, K = KIND[o.kind], n = s.night, d = Math.hypot(o.x, o.y), b = s.beam;
  const toHome = Math.atan2(-o.y, -o.x), light = g.lit ? g.lit(o.x, o.y) : 0;
  o.lit += (light - o.lit) * ease(dt, light > o.lit ? 12 : 5);
  if (!o.held && light > .3) { o.held = true; o.flash = 1; o.answered = (o.answered || 0) + 1; g.emit('ship:lit', { ship: o }); }
  else if (o.held && light < .08) { o.held = false; o.gutter = 1; o.memo = 2.6; o.course = o.h; g.emit('ship:unlit', { ship: o }); }
  let want, rate = K.turn, speed;
  const sight = n.t >= n.dur;
  if (o.held && b) {
    // the leash: a point on the beam's axis, a good length nearer to home
    const q = Math.max(40, d - 130);
    want = Math.atan2(Math.sin(b.angle) * q - o.y, Math.cos(b.angle) * q - o.x);
    speed = K.lit * (1 + .18 * (b.focus || 0)); rate *= 1 + .7 * o.flash;      // it answers at once, then settles
  } else {
    speed = o.first && d > 670 ? 78 : K.dark; rate *= .5; o.memo -= dt;
    if (o.memo > 0) want = o.course;                    // keeps its last heading for a breath
    else {
      if (d < 250) o.course = toHome + 1.45 * (o.id % 2 ? 1 : -1);        // cannot find the harbour in the dark
      else if (Math.abs(o.x) > 900 || Math.abs(o.y) > 520 || Math.abs(wrap(o.course - toHome)) > 1.9) o.course = toHome;
      want = o.course + Math.sin(g.time * .5 + o.seed) * .22;
      // the current pulls towards the teeth
      let near = null, nd = 170;
      for (const r of s.rocks) { const q = Math.hypot(r.x - o.x, r.y - o.y); if (q < nd && Math.abs(wrap(Math.atan2(r.y - o.y, r.x - o.x) - o.h)) < .9) { nd = q; near = r; } }
      if (near && o.t > (o.first ? 25 : 4)) want += wrap(Math.atan2(near.y - o.y, near.x - o.x) - want) * .65;
    }
    if (sight) { want = toHome; speed = K.lit * 1.35; rate = K.turn * 1.5; for (const r of s.rocks) { const q = Math.hypot(r.x - o.x, r.y - o.y), a = wrap(Math.atan2(r.y - o.y, r.x - o.x) - toHome); if (q < 150 && Math.abs(a) < 1.2) want = toHome - Math.sign(a || 1) * (1.2 - Math.abs(a)); } }
  }
  const diff = wrap(want - o.h), tv = clamp(diff * 3.2, -rate, rate);
  o.turn += (tv - o.turn) * ease(dt, o.held ? 9 : 2.5);
  o.heel += (clamp(o.turn / K.turn, -1, 1) - o.heel) * ease(dt, 5);
  o.h = wrap(o.h + o.turn * dt);
  o.v += (speed - o.v) * ease(dt, 1.8);
  o.x += Math.cos(o.h) * o.v * dt; o.y += Math.sin(o.h) * o.v * dt;
  for (const p of s.ships) if (p !== o && p.state === 'sail') { const dx = o.x - p.x, dy = o.y - p.y, q = Math.hypot(dx, dy) || 1; if (q < 44) { o.x += dx / q * (44 - q) * dt * 2; o.y += dy / q * (44 - q) * dt * 2; } }

  // teeth: three points along the hull against each rock, and how soon the bow will meet one
  let danger = 0;
  const cx = Math.cos(o.h), cy = Math.sin(o.h);
  for (const r of s.rocks) {
    const dx = r.x - o.x, dy = r.y - o.y, along = dx * cx + dy * cy, side = Math.abs(dy * cx - dx * cy);
    if (r.rise < .5) continue;
    if (along > 0 && along < 150 && side < r.r + K.W * .6) danger = Math.max(danger, 1 - Math.max(0, along - r.r - K.L * .5) / 130);
    for (const k of [-.32, 0, .36]) if (Math.hypot(o.x + cx * K.L * k - r.x, o.y + cy * K.L * k - r.y) < r.r * .86 + K.W * .32) { r.seen = 1; return wreck(g, o, 'rock'); }
  }
  o.danger += (danger - o.danger) * ease(dt, 6);
  if (d < 100) home(g, o);
}

export default {
  order: 32,
  init(g) {
    g.state.ships = [];
    g.launch = p => launch(g, p);
    g.wreck = (o, by = 'rock') => wreck(g, o, by);
    g.on('start', () => { g.state.ships = []; fx = []; flot = []; });
  },
  sim(dt, g) {
    const s = g.state;
    for (const o of s.ships) {
      o.t += dt; o.pulse = (o.pulse || 0) + dt * (1.1 + 1.4 * o.danger); o.flash = Math.max(0, o.flash - dt * 1.6); o.gutter = Math.max(0, (o.gutter || 0) - dt * .9); o.leash = clamp((o.leash || 0) + (o.held && o.state === 'sail' ? dt * 5 : -dt * 4), 0, 1);
      if (o.state === 'sail') sail(dt, g, o);
      else if (o.state === 'home') { const d = Math.hypot(o.x, o.y); o.h = wrap(o.h + wrap(Math.atan2(-o.y, -o.x) - o.h) * ease(dt, 3)); o.v *= Math.exp(-dt * .9); if (d > 74) { o.x += Math.cos(o.h) * o.v * dt; o.y += Math.sin(o.h) * o.v * dt; } }
      o.wt -= dt;
      if (o.wt <= 0 && o.state !== 'wreck') { o.wt = .13; const K = KIND[o.kind]; o.wake.push({ x: o.x - Math.cos(o.h) * K.L * .4, y: o.y - Math.sin(o.h) * K.L * .4, h: o.h, a: .16 + .84 * o.lit, t: 0, k: Math.min(1, Math.abs(o.turn) / K.turn), s: Math.sign(o.turn) }); if (o.wake.length > 30) o.wake.shift(); }
      for (const w of o.wake) w.t += dt;
    }
    s.ships = s.ships.filter(o => o.state === 'sail' || o.t < 6);
  },
  update(dt, g) {
    const s = g.state, run = s.mode === 'play' && !g.paused;
    if (run) this.sim(dt, g);
    const c = g.view?.ctx; if (!c) return;
    const go = g.paused ? 0 : dt, dawn = s.night?.dawn || 0;
    for (const f of flot) { f.t += go; f.x += f.vx * go; f.y += f.vy * go; f.vx *= Math.exp(-go * 1.1); f.vy *= Math.exp(-go * 1.1); f.a += f.w * go; f.w *= Math.exp(-go); }
    flot = flot.filter(f => f.t < f.life);
    for (const f of flot) { const l = Math.max(.22, g.lit ? g.lit(f.x, f.y) : 0) * (1 - f.t / f.life); c.save(); c.translate(f.x, f.y); c.rotate(f.a); c.fillStyle = `rgba(196,150,104,${l})`; c.fillRect(-f.l / 2, -1, f.l, 2.2); c.restore(); }
    for (const o of s.ships) wake(c, o);
    if (s.beam) for (const o of s.ships) if (o.leash > 0) leash(c, o, s.beam, g.time);
    for (const o of s.ships) ship(c, o, g.time, dawn);
    for (const f of fx) { f.t += go; effect(c, f); }
    fx = fx.filter(f => f.t < f.life);
  },
};

function wake(c, o) {
  const W = o.wake, fade = o.state === 'sail' ? 1 : Math.max(0, 1 - o.t / 2);
  if (W.length < 2 || !fade) return;
  c.lineCap = 'butt';
  for (const side of [-1, 1]) for (let i = 1; i < W.length; i++) {
    const p = W[i - 1], q = W[i], a = q.a * Math.max(0, 1 - q.t / 3.9) * fade; if (a < .02) continue;
    const e = w => { const k = side * (3.4 + w.t * (4.4 + 5 * w.k * (side === w.s ? .2 : 1))); return [w.x - Math.sin(w.h) * k, w.y + Math.cos(w.h) * k]; };
    const [x1, y1] = e(p), [x2, y2] = e(q);
    c.strokeStyle = `rgba(207,230,223,${a * .55})`; c.lineWidth = 1 + 1.3 * (1 - q.t / 4);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }
}

// the leash: a warm thread on the water along the way it is about to sail
function leash(c, o, b, T) {
  const K = KIND[o.kind], pts = []; let { x, y, h } = o, turn = o.turn; const st = .16;
  for (let i = 0; i < 17; i++) {
    const d = Math.hypot(x, y); if (d < 78) break;
    const q = Math.max(40, d - 130), df = wrap(Math.atan2(Math.sin(b.angle) * q - y, Math.cos(b.angle) * q - x) - h);
    turn += (clamp(df * 3.2, -K.turn, K.turn) - turn) * .63; h += turn * st; x += Math.cos(h) * 50 * st; y += Math.sin(h) * 50 * st;
    pts.push([x, y, h]);
  }
  const n = pts.length; if (n < 4) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'butt';
  for (let i = 3; i < n; i++) {
    const u = i / 16, run = Math.pow(.5 + .5 * Math.cos((u * 2.2 - T * 1.7) * TAU), 6), a = o.leash * (1 - u * u) * (.42 + .58 * run);
    for (const [w, k] of [[10 * (1 - u) + 2, .22], [2.6 * (1 - u) + .7, .95]]) { c.strokeStyle = `rgba(255,214,140,${a * k})`; c.lineWidth = w; c.beginPath(); c.moveTo(pts[i - 1][0], pts[i - 1][1]); c.lineTo(pts[i][0], pts[i][1]); c.stroke(); }
  }
  c.restore();
}

function hull(c, L, W) {
  c.beginPath(); c.moveTo(L * .5, 0);
  c.quadraticCurveTo(L * .28, -W * .5, -L * .05, -W * .5); c.lineTo(-L * .4, -W * .42);
  c.quadraticCurveTo(-L * .52, 0, -L * .4, W * .42); c.lineTo(-L * .05, W * .5);
  c.quadraticCurveTo(L * .28, W * .5, L * .5, 0); c.closePath();
}
function glow(c, x, y, r, rgb, a) {
  if (a <= .003) return; const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(.35, `rgba(${rgb},${a * .32})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

function ship(c, o, T, dawn) {
  const K = KIND[o.kind], L = K.L * 1.2, W = K.W * 1.22, sink = o.state === 'wreck' ? clamp(o.t / 4.2, 0, 1) : 0, gone = o.state === 'home' ? clamp((o.t - .7) / 1.4, 0, 1) : 0;
  const alpha = (1 - gone) * (1 - sink); if (alpha <= 0) return;
  const lit = Math.max(o.lit * (sink ? 1 - sink : 1), dawn * .75, o.state === 'home' ? 1 - gone : 0), d = Math.hypot(o.x, o.y) || 1;
  const bob = Math.sin(T * 1.7 + o.seed) * .5;
  c.save(); c.translate(o.x, o.y);
  // shadow thrown away from the lamp
  if (o.lit > .05 && !sink) {
    const ux = o.x / d, uy = o.y / d, S = 95, hw = Math.abs(Math.sin(o.h - Math.atan2(uy, ux))) * L * .42 + W * .4;
    const gr = c.createLinearGradient(0, 0, ux * S, uy * S); gr.addColorStop(0, `rgba(4,9,18,${.55 * o.lit * alpha})`); gr.addColorStop(1, 'rgba(4,9,18,0)');
    c.fillStyle = gr; c.beginPath(); c.moveTo(-uy * hw, ux * hw); c.lineTo(ux * S - uy * hw * 1.4, uy * S + ux * hw * 1.4); c.lineTo(ux * S + uy * hw * 1.4, uy * S - ux * hw * 1.4); c.lineTo(uy * hw, -ux * hw); c.fill();
  }
  const halves = o.state === 'wreck' ? [-1, 1] : [0];
  for (const half of halves) {
    c.save(); c.rotate(o.h + half * sink * .7); c.translate(half * sink * 13, half * sink * 5); c.scale(1 - sink * .35, 1 - sink * .35);
    if (half) { c.beginPath(); c.rect(half > 0 ? -1 : -L, -W, L, W * 2); c.clip(); }
    body(c, o, L, W, lit, alpha, bob);
    c.restore();
  }
  c.restore();
  // the lamp: always there, warm; reddens when the bow is on a rock
  const lx = o.x + Math.cos(o.h) * L * .16 - Math.sin(o.h) * o.heel * W * .4, ly = o.y + Math.sin(o.h) * L * .16 + Math.cos(o.h) * o.heel * W * .4;
  const warn = o.state === 'sail' ? o.danger * (.5 + .5 * Math.sin(T * (9 + 8 * o.danger))) : 0;
  const gut = o.gutter ? 1 - o.gutter * (.45 + .4 * Math.sin(T * 37 + o.seed) * Math.sin(T * 23)) : 1;   // the light left: the lamp gutters
  const drown = sink ? Math.max(0, 1 - sink * 1.25) * (.6 + .4 * Math.sin(T * 31)) : gut;
  if (o.state === 'sail' && o.danger > .12) { // the bow is on a rock: a red pulse runs out of the lamp
    const u = (o.pulse || 0) % 1; c.strokeStyle = `rgba(232,80,58,${.85 * o.danger * (1 - u)})`; c.lineWidth = 2.4 * (1 - u) + .4; c.beginPath(); c.arc(lx, ly, 6 + 26 * u, 0, TAU); c.stroke();
  }
  const col = sink || warn > .35 ? '232,80,58' : '255,157,74';
  c.save(); c.globalCompositeOperation = 'lighter';
  glow(c, lx, ly, (34 + 14 * o.lit + 56 * o.flash + 16 * warn) * (1 - sink * .4), col, (.74 + .18 * o.lit + .08 * bob) * drown * (1 - gone));
  c.fillStyle = `rgba(255,232,190,${.95 * drown * (1 - gone)})`; c.beginPath(); c.arc(lx, ly, 2.7 + 1.6 * o.flash, 0, TAU); c.fill();
  c.restore();
  if (o.flash > 0 && !sink) { c.strokeStyle = `rgba(255,226,160,${o.flash * .7})`; c.lineWidth = 1.6; c.beginPath(); c.arc(o.x, o.y, L * .6 + (1 - o.flash) * 34, 0, TAU); c.stroke(); }
}

function body(c, o, L, W, lit, alpha, bob) {
  const m = (r, g, b, k) => `rgba(${10 + (r - 10) * k | 0},${17 + (g - 17) * k | 0},${28 + (b - 28) * k | 0},${alpha * (.5 + .5 * Math.max(k, .15))})`;
  const h = -o.heel * W * .2 + bob * .3;                      // the deck leans out of the turn
  hull(c, L, W); c.fillStyle = m(96, 52, 38, lit); c.fill();
  c.strokeStyle = `rgba(207,230,223,${alpha * (.12 + .5 * lit)})`; c.lineWidth = 1; c.stroke();
  c.translate(0, h);
  hull(c, L * .9, W * .76); c.fillStyle = m(214, 176, 124, lit); c.fill();
  const win = `rgba(255,190,104,${alpha * (.3 + .7 * lit)})`, house = m(244, 232, 206, lit), dark = m(60, 48, 44, lit);
  if (o.kind === 'boat') {
    c.fillStyle = dark; c.fillRect(-L * .3, -W * .2, L * .16, W * .4);
    c.fillStyle = house; c.fillRect(-L * .1, -W * .24, L * .22, W * .48);
    c.fillStyle = win; c.fillRect(L * .08, -W * .16, 1.8, W * .32);
  } else if (o.kind === 'steamer') {
    c.fillStyle = house; c.fillRect(-L * .3, -W * .26, L * .46, W * .52);
    c.fillStyle = win; c.fillRect(L * .13, -W * .2, 1.8, W * .4);
    c.fillStyle = m(196, 64, 46, lit); c.beginPath(); c.arc(-L * .1, h * .8, W * .2, 0, TAU); c.fill();
    c.fillStyle = dark; c.beginPath(); c.arc(-L * .1, h * .8, W * .11, 0, TAU); c.fill();
  } else {
    c.fillStyle = house; c.fillRect(-L * .36, -W * .3, L * .6, W * .6);
    c.fillStyle = m(226, 206, 168, lit); c.fillRect(-L * .3, -W * .17 + h * .4, L * .48, W * .34);
    c.fillStyle = win; for (let i = 0; i < 7; i++) { c.fillRect(-L * .33 + i * L * .08, -W * .27, 1.7, 1.5); c.fillRect(-L * .33 + i * L * .08, W * .17, 1.7, 1.5); }
    for (const x of [-.18, -.02]) { c.fillStyle = m(196, 64, 46, lit); c.beginPath(); c.arc(L * x, h * .9, W * .17, 0, TAU); c.fill(); c.fillStyle = dark; c.beginPath(); c.arc(L * x, h * .9, W * .09, 0, TAU); c.fill(); }
  }
}

function effect(c, f) {
  if (f.t < 0) return; const p = f.t / f.life, q = 1 - p;
  const ring = (x, y, r, w, rgb, a) => { c.strokeStyle = `rgba(${rgb},${a})`; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); };
  if (f.type === 'call') { // a bell out there: rings that point at the newcomer
    const x = clamp(f.o.x, -868, 868), y = clamp(f.o.y, -478, 478), gl = Math.sin(Math.min(1, p * 1.25) * Math.PI);
    c.save(); c.globalCompositeOperation = 'lighter'; glow(c, x, y, 70, '255,170,90', .55 * gl);
    c.fillStyle = `rgba(255,226,170,${.8 * gl})`; for (const [w, h] of [[26 * gl, 1.1], [1.1, 16 * gl]]) { c.beginPath(); c.ellipse(x, y, w, h, 0, 0, TAU); c.fill(); } c.restore();
    for (const k of [0, .28]) { const u = clamp((p - k) / .7, 0, 1); if (u > 0 && u < 1) ring(x, y, 10 + 54 * u, 2.2 * (1 - u) + .4, '255,157,74', .75 * (1 - u)); }
  } else if (f.type === 'crash') {
    const u = 1 - q * q; ring(f.x, f.y, 12 + 95 * u, 5 * q, '207,230,223', .7 * q); ring(f.x, f.y, 6 + 52 * u, 3 * q, '232,80,58', .8 * q);
    if (p < .16) { c.save(); c.globalCompositeOperation = 'lighter'; glow(c, f.x, f.y, 130, '255,150,90', .8 * (1 - p / .16)); c.restore(); }
  } else if (f.type === 'home') {
    const u = 1 - q * q * q; ring(f.x, f.y, 14 + 62 * u, 3 * q, '255,226,160', .85 * q);
    c.save(); c.globalCompositeOperation = 'lighter'; glow(c, f.x, f.y, 90, '255,200,120', .5 * q * q); c.restore();
  } else {
    const r = f.v * (1 - Math.exp(-f.t * 2.2)) * .9; c.fillStyle = `rgba(255,214,140,${q})`;
    c.beginPath(); c.arc(f.x + Math.cos(f.a) * r, f.y + Math.sin(f.a) * r - f.t * 14, 1.7 * q + .4, 0, TAU); c.fill();
  }
}
