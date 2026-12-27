// Rocks: a fair handful at dusk, more where nobody looks. They show while lit and glow for a moment after.
import { gloom } from '../night/part.js';
const TAU = Math.PI * 2, SEC = TAU / 24, MAX = 21;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
let nextRise = 24, seed = 1;

function free(g, x, y, r, gap, ships) {
  if (Math.abs(x) > 760 || Math.abs(y) > 425) return false;
  for (const o of g.state.rocks) if (Math.hypot(o.x - x, o.y - y) < o.r + r + gap) return false;
  if (ships) for (const o of g.state.ships || []) if (o.state === 'sail' && Math.hypot(o.x - x, o.y - y) < 130 + r) return false;
  return true;
}
const make = (x, y, r, rise, risen) => ({ x, y, r, seen: 0, rise, seed: (seed = (seed * 16807 + 11) % 2147483647) / 2147483647, risen });

function lay(g) {
  const R = g.state.rocks = [];
  R.push(make(455, -36, 27, 1, false));          // the first lesson: on the first ship's line
  const off = Math.random() * TAU;
  for (let i = 0, tries = 0; i < 8 && tries < 400; tries++) {
    const a = off + (i + (Math.random() - .5) * .7) / 8 * TAU, d = 215 + Math.random() * 270, r = 19 + Math.random() * 11;
    const x = Math.cos(a) * d * 1.12, y = Math.sin(a) * d * .86;
    if (Math.abs(Math.atan2(y, x)) < .3 && x > 0) { i++; continue; }  // keep the lesson clean
    if (free(g, x, y, r, 78)) { R.push(make(x, y, r, 1, false)); i++; }
  }
}

function rise(g) {
  const s = g.state;
  const order = [...Array(24).keys()].map(i => [gloom(s.dark, i) + Math.random() * .12, i]).sort((a, b) => b[0] - a[0]);
  for (const [w, i] of order.slice(0, 6)) {
    if (w < .42) return false;
    for (let k = 0; k < 14; k++) {
      const a = (i + Math.random() - .5) * SEC, d = 185 + Math.random() * 300, r = 18 + Math.random() * 13;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (!free(g, x, y, r, 72, true)) continue;
      const rock = make(x, y, r, .001, true);
      s.rocks.push(rock); g.emit('rock:rise', { rock, sector: i });
      return true;
    }
  }
  return false;
}

// a craggy outline that is always the same for one rock
const shapes = new WeakMap();
function shape(o) {
  let p = shapes.get(o); if (p) return p;
  let q = o.seed * 9301 + 7; const rnd = () => (q = (q * 16807) % 2147483647, (q % 10007) / 10007);
  for (let i = 0; i < 5; i++) rnd();
  const n = 9 + (rnd() * 3 | 0), out = [], squash = .72 + rnd() * .25, tilt = rnd() * TAU;
  for (let i = 0; i < n; i++) {
    const a = (i + (rnd() - .5) * .55) / n * TAU, k = .78 + rnd() * .34;
    const x = Math.cos(a) * k, y = Math.sin(a) * k * squash;
    out.push([x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  p = { out, px: (rnd() - .5) * .4, py: (rnd() - .5) * .4 };
  shapes.set(o, p); return p;
}

export default {
  order: 30,
  init(g) { g.state.rocks = []; lay(g); g.on('start', () => { nextRise = 24; lay(g); }); g.on('ship:wreck', e => { if (e?.by === 'rock') for (const o of g.state.rocks) if (Math.hypot(o.x - e.ship.x, o.y - e.ship.y) < o.r + 40) { o.seen = 1; o.hold = 2.5; } }); },
  sim(dt, g) {
    const s = g.state, n = s.night;
    if (n.t > nextRise && n.t < 166 && s.rocks.length < MAX) nextRise = n.t + (rise(g) ? [15, 12, 9][n.act] : 2);
    for (const o of s.rocks) if (o.rise < 1) o.rise = Math.min(1, o.rise + dt / 6);
  },
  update(dt, g) {
    const s = g.state;
    if (s.mode === 'play' && !g.paused) this.sim(dt, g);
    const c = g.view?.ctx, dawn = s.night?.dawn || 0;
    for (const o of s.rocks) {
      const lit = g.lit ? g.lit(o.x, o.y) : 0;
      if (lit > .12) o.seen = Math.min(1, Math.max(o.seen, 0) + dt * 7 * lit); else if (!g.paused) {
        if (o.hold > 0) o.hold -= dt; else o.seen = Math.max(0, o.seen - dt / 4);
        // a ship's own lamp finds the rock it is about to hit: late, but never a surprise
        for (const q of g.state.ships || []) if (q.state === 'sail') { const d = Math.hypot(q.x - o.x, q.y - o.y) - o.r; if (d < 95) o.seen = Math.max(o.seen, .6 * Math.min(1, (95 - d) / 45)); }
      }
      if (c && (!g.parts.sea || g.parts.sea.off)) draw(c, o, lit, Math.max(o.seen, dawn * .8), g.time);
    }
  },
};

function draw(c, o, lit, seen, T) {
  const { out, px, py } = shape(o), up = o.rise * o.rise * (3 - 2 * o.rise), R = o.r * (.35 + .65 * up);
  const d = Math.hypot(o.x, o.y) || 1, lx = -o.x / d, ly = -o.y / d;  // towards the lamp
  const breathe = Math.sin(T * 1.3 + o.seed * 40) * .5 + .5;
  const rising = o.rise < 1 ? 1 - o.rise : 0;
  c.save(); c.translate(o.x, o.y);
  const path = (k, wob = 0) => { c.beginPath(); for (let i = 0; i <= out.length; i++) { const a = out[i % out.length], b = out[(i + 1) % out.length], w = k + wob * Math.sin(T * 2.1 + (i % out.length) * 1.9), mx = (a[0] + b[0]) / 2 * R * w, my = (a[1] + b[1]) / 2 * R * w; i ? c.quadraticCurveTo(a[0] * R * w, a[1] * R * w, mx, my) : c.moveTo(mx, my); } };
  // long shadow behind it while the light is on it
  if (lit > .04) {
    const nx = -ly, ny = lx, L = 150;
    const gr = c.createLinearGradient(0, 0, -lx * L, -ly * L); gr.addColorStop(0, `rgba(4,9,18,${.62 * lit * up})`); gr.addColorStop(1, 'rgba(4,9,18,0)');
    c.fillStyle = gr; c.beginPath(); c.moveTo(nx * R * .85, ny * R * .85); c.lineTo(-lx * L + nx * R * 1.35, -ly * L + ny * R * 1.35); c.lineTo(-lx * L - nx * R * 1.35, -ly * L - ny * R * 1.35); c.lineTo(-nx * R * .85, -ny * R * .85); c.fill();
  }
  // foam: always a breath of it, bright when seen
  const f = .03 + .04 * breathe + .5 * seen + .22 * rising * breathe;
  c.lineJoin = 'round';
  c.strokeStyle = `rgba(207,230,223,${f * .32})`; c.lineWidth = 7; path(1.22 + .07 * breathe, .035); c.stroke();
  c.strokeStyle = `rgba(207,230,223,${f})`; c.lineWidth = 1.5; c.setLineDash([R * .9, R * .22, R * .4, R * .3]); c.lineDashOffset = -T * 5 - o.seed * 90; path(1.1 + .04 * breathe, .03); c.stroke(); c.setLineDash([]);
  // body
  path(1); c.fillStyle = `rgba(5,11,20,${.13 + .87 * Math.max(seen, .06)})`; c.fill();
  if (seen > .02) {
    const a = seen, warm = Math.max(lit, .18);
    for (let i = 0; i < out.length; i++) {
      const p = out[i], q = out[(i + 1) % out.length], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, m = Math.hypot(mx, my) || 1;
      const face = Math.max(0, (mx * lx + my * ly) / m), v = (.16 + .84 * face) * (.35 + .65 * warm);
      c.fillStyle = `rgba(${26 + 190 * v | 0},${36 + 142 * v | 0},${46 + 72 * v | 0},${a})`;
      c.beginPath(); c.moveTo(px * R, py * R); c.lineTo(p[0] * R * .95, p[1] * R * .95); c.lineTo(q[0] * R * .95, q[1] * R * .95); c.closePath(); c.fill();
    }
  }
  if (seen > .02) {
    c.strokeStyle = `rgba(255,226,160,${.5 * seen * Math.max(lit, .15)})`; c.lineWidth = 1; c.beginPath();
    for (let i = 0; i < out.length; i++) { const p = out[i]; if (p[0] * lx + p[1] * ly > .1) { c.moveTo(px * R, py * R); c.lineTo(p[0] * R * .9, p[1] * R * .9); } } c.stroke();
    c.strokeStyle = `rgba(120,160,170,${.28 * seen})`; c.beginPath();
    for (let i = 0; i < out.length; i++) { const p = out[i]; if (p[0] * lx + p[1] * ly < -.1) { c.moveTo(px * R, py * R); c.lineTo(p[0] * R * .9, p[1] * R * .9); } } c.stroke();
  }
  c.restore();
}
