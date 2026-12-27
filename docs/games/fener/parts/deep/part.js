// The Deep. It rises where you looked least, glides to the nearest ship, and only light drives it back.
const N = 24, SEC = Math.PI * 2 / N, TAU = Math.PI * 2, SEGS = 30, GAP = 12.5, ARMS = 6;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let D, phase, timer, h, vx, vy, spine, flinch, blink, look, prey, grip, wasLit, seen, visits;

function reset(g) {
  D = g.state.deep = { active: false, x: 0, y: 0, out: 0, hurt: 0 };
  phase = 'under'; timer = 2.2; h = 0; vx = vy = 0; spine = []; flinch = 0; blink = 3; look = 0; prey = null; grip = 0; wasLit = 0; seen = 0; visits = 0;
}
function rise(g) {
  const dark = g.state.dark || [], ships = (g.state.ships || []).filter(s => s.state === 'sail');
  let best = -9, k = 0;
  for (let i = 0; i < N; i++) {
    let w = (dark[i] || 0) * .6 + (dark[(i + 1) % N] || 0) * .2 + (dark[(i + N - 1) % N] || 0) * .2 + Math.random() * .08;
    for (const s of ships) { const d = Math.abs(wrap(Math.atan2(s.y, s.x) - i * SEC)); if (d < .4 && Math.hypot(s.x, s.y) > 380) w -= .5; } // never straight under a ship
    if (w > best) { best = w; k = i; }
  }
  const a = k * SEC, r = Math.min(700, 440 / Math.max(.01, Math.abs(Math.sin(a))));
  D.x = Math.cos(a) * r; D.y = Math.sin(a) * r; h = a + Math.PI; vx = vy = 0; D.hurt = 0; D.active = true; phase = 'rise'; timer = 0; visits++;
  spine = Array.from({ length: SEGS }, (_, i) => ({ x: D.x + Math.cos(a) * GAP * i, y: D.y + Math.sin(a) * GAP * i }));
  g.state.shake = Math.max(g.state.shake || 0, .45);
  g.emit('deep:rise', { x: D.x, y: D.y });
}
function sink(g, wait) { phase = 'sink'; timer = wait; grip = 0; prey = null; g.emit('deep:sink', { x: D.x, y: D.y }); }

function sim(dt, g) {
  const n = g.state.night; if (!n) return;
  if (phase === 'under') { D.active = false; D.out = 0; if (n.act === 2 && (n.dawn || 0) < .1 && (timer -= dt) <= 0) rise(g); return; }
  const lit = g.lit ? Math.max(g.lit(D.x, D.y), .7 * g.lit(spine[4].x, spine[4].y)) : 0; seen += (lit - seen) * clamp(dt * 9);
  if (phase === 'sink') { D.out = Math.max(0, D.out - dt / 1.3); vx *= 1 - dt * 1.5; vy *= 1 - dt * 1.5; if (D.out <= 0) { phase = 'under'; D.active = false; } }
  else {
    if ((n.dawn || 0) > .25) return sink(g, 99);
    D.out = Math.min(1, D.out + dt / 2.2); if (D.out > .55 && phase === 'rise') phase = 'hunt';
    // light hurts, and it shoves
    if (lit > .25) {
      D.hurt = Math.min(1, D.hurt + dt * lit / 2);
      if (!wasLit) { wasLit = 1.3; flinch = 1; g.emit('deep:flinch', { x: D.x, y: D.y }); const r = Math.hypot(D.x, D.y) || 1; vx += D.x / r * 70; vy += D.y / r * 70; }
      if (D.hurt >= 1) { g.state.shake = Math.max(g.state.shake || 0, .3); return sink(g, 9); }
    } else D.hurt = Math.max(0, D.hurt - dt * .05);
    wasLit = lit > .25 ? Math.max(wasLit, .4) : Math.max(0, wasLit - dt);
    // the nearest ship; if there is none it comes to look at you
    let tx = D.x * .1, ty = D.y * .1, stop = 300, bd = 1e9;
    if (!prey || prey.state !== 'sail') { prey = null; grip = 0; }
    for (const s of g.state.ships || []) if (s.state === 'sail') { const d = Math.hypot(s.x - D.x, s.y - D.y) * (s === prey ? .7 : 1); if (d < bd) { bd = d; prey = s; } }
    if (prey) { tx = prey.x; ty = prey.y; stop = 0; }
    const d = Math.hypot(tx - D.x, ty - D.y), want = Math.atan2(ty - D.y, tx - D.x);
    h += clamp(wrap(want - h), -1, 1) * dt * 1.7;
    const sp = (prey ? 45 : Math.hypot(D.x, D.y) > stop ? 32 : 0) * D.out * (1 - .95 * clamp(lit * 1.6)), pull = clamp(dt * 1.6);
    vx += (Math.cos(h) * sp - vx) * pull; vy += (Math.sin(h) * sp - vy) * pull;
    if (lit > .1) { const r = Math.hypot(D.x, D.y) || 1; vx += D.x / r * lit * 95 * dt; vy += D.y / r * lit * 95 * dt; }
    // it holds a ship for a breath before it takes it: the last chance to look
    if (prey && d < 34 && lit < .25) { grip += dt; g.state.shake = Math.max(g.state.shake || 0, .16); if (grip > .9) { const s = prey; if (g.wreck) g.wreck(s, 'deep'); else { s.state = 'wreck'; s.t = 0; g.emit('ship:wreck', { ship: s, by: 'deep' }); } sink(g, 9); } }
    else grip = Math.max(0, grip - dt * 2);
  }
  flinch = Math.max(0, flinch - dt * .9);
  D.x += vx * dt; D.y += vy * dt;
  let px = D.x, py = D.y;
  for (let i = 0; i < SEGS; i++) {
    const s = spine[i], dx = s.x - px, dy = s.y - py, l = Math.hypot(dx, dy) || 1, k = i ? GAP : 0;
    s.x = px + dx / l * k; s.y = py + dy / l * k;
    if (i) { const w = Math.sin(g.time * 1.5 - i * .38) * 5 * dt * (i / SEGS) * 3; s.x += -dy / l * w; s.y += dx / l * w; }
    px = s.x; py = s.y;
  }
}
const width = u => 30 * Math.pow(Math.sin(Math.PI * clamp(.13 + u * .87)), .75) * (1 - u * .45);

function draw(g, dt) {
  if (!D.out || !spine.length || !g.view) return;
  const c = g.view.ctx, T = g.time, o = ss(0, 1, D.out), lit = p => g.lit ? g.lit(p.x, p.y) : 0;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  // arms: they reach past the head when it is close to something
  const reach = prey ? clamp(1 - (Math.hypot(prey.x - D.x, prey.y - D.y) - 40) / 200) : 0;
  const arms = [];
  for (let k = 0; k < ARMS; k++) {
    const side = k % 2 ? 1 : -1, r = Math.floor(k / 2), pts = []; let a = h + side * (.5 + r * .55) + side * (1 - reach) * (1.1 + r * .2), x = D.x + Math.cos(h + side * 1.3) * 15 - Math.cos(h) * r * 9, y = D.y + Math.sin(h + side * 1.3) * 15 - Math.sin(h) * r * 9;
    for (let i = 0; i < 13; i++) { pts.push({ x, y }); a += (Math.sin(T * 1.25 + k * 1.9 - i * .5) * .15 - side * reach * (.13 - r * .02) + side * flinch * .16); const L = 9.5 * (1 + reach * .25) * (1 - flinch * .3) * (.5 + .5 * o); x += Math.cos(a) * L; y += Math.sin(a) * L; }
    arms.push(pts);
  }
  // the body is a hole in the sea
  const hull = grow => { const L = [], R = []; for (let i = 0; i < SEGS; i++) { const p = spine[i], q = spine[Math.min(SEGS - 1, i + 1)], b = spine[Math.max(0, i - 1)], a = Math.atan2(q.y - b.y, q.x - b.x), w = width(i / (SEGS - 1)) * o + grow; L.push([p.x - Math.sin(a) * w, p.y + Math.cos(a) * w]); R.unshift([p.x + Math.sin(a) * w, p.y - Math.cos(a) * w]); }
    c.beginPath(); c.moveTo(D.x + Math.cos(h) * (20 * o + grow), D.y + Math.sin(h) * (20 * o + grow)); for (const q of L.concat(R)) c.lineTo(q[0], q[1]); c.closePath(); };
  c.fillStyle = '#01060a'; for (const [w, al] of [[20, .10], [11, .14], [4, .22], [0, .5]]) { c.globalAlpha = al * o; hull(w); c.fill(); }
  for (const pts of arms) for (let i = 1; i < pts.length; i++) { c.globalAlpha = .62 * o; c.strokeStyle = '#01060a'; c.lineWidth = 11 * (1 - i / 14) + 1; c.beginPath(); c.moveTo(pts[i - 1].x, pts[i - 1].y); c.lineTo(pts[i].x, pts[i].y); c.stroke(); }
  // faint cold seam along the back, so the eye can follow it in the dark
  c.strokeStyle = '#a8f0cf'; c.lineWidth = 1.6; for (let i = 2; i < SEGS - 1; i += 2) { const p = spine[i]; c.globalAlpha = o * (.10 + .10 * Math.max(0, Math.sin(T * 1.1 - i * .5))); c.beginPath(); c.arc(p.x, p.y, 1.8, 0, TAU); c.stroke(); }
  // wet skin, only where the beam lies on it, on the side that faces the lamp
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < SEGS; i++) {
    const p = spine[i], l = lit(p); if (l < .03) continue; const w = width(i / (SEGS - 1)) * o, a = Math.atan2(-p.y, -p.x);
    c.globalAlpha = l * o * .55; c.strokeStyle = '#ffe2a0'; c.lineWidth = 2.2; c.beginPath(); c.arc(p.x, p.y, w * .86, a - .62, a + .62); c.stroke();
    c.globalAlpha = l * o * .16; c.fillStyle = '#4f8f80'; c.beginPath(); c.arc(p.x, p.y, w * .8, 0, TAU); c.fill();
    if (i % 3 === 0) { c.globalAlpha = l * o * .5; c.fillStyle = '#fff3d0'; c.beginPath(); c.arc(p.x + Math.cos(a + Math.sin(T * 3 + i) * .8) * w * .5, p.y + Math.sin(a + Math.sin(T * 3 + i) * .8) * w * .5, 1.5, 0, TAU); c.fill(); }
  }
  for (const pts of arms) for (let i = 1; i < pts.length; i++) { const l = lit(pts[i]); if (l < .03) continue; c.globalAlpha = l * o * .5; c.strokeStyle = '#e8d9a4'; c.lineWidth = 1.8 * (1 - i / 14) + .4; c.beginPath(); c.moveTo(pts[i - 1].x, pts[i - 1].y); c.lineTo(pts[i].x, pts[i].y); c.stroke(); }
  // the eyes look at the lamp. At you.
  if (!g.paused) { blink -= dt; if (blink < 0) blink = 2.4 + Math.random() * 4; look += (Math.atan2(-D.y, -D.x) - look) * 1; }
  const shut = blink < .16 ? .08 : 1, open = shut * (1 - .72 * clamp(seen * 1.4)) * ss(.35, .9, D.out);
  for (const sd of [-1, 1]) {
    const x = D.x + Math.cos(h) * 6 + Math.cos(h + sd * 1.5708) * 12, y = D.y + Math.sin(h) * 6 + Math.sin(h + sd * 1.5708) * 12;
    const R = 30, gl = c.createRadialGradient(x, y, 0, x, y, R); gl.addColorStop(0, 'rgba(168,240,207,.62)'); gl.addColorStop(.35, 'rgba(120,220,180,.17)'); gl.addColorStop(1, 'rgba(120,220,180,0)');
    c.globalAlpha = o * (.25 + .75 * open); c.fillStyle = gl; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill();
    c.save(); c.translate(x, y); c.rotate(h + Math.PI / 2 + sd * .42); c.globalAlpha = o; c.fillStyle = '#d8ffee'; c.beginPath(); c.ellipse(0, 0, 6.8, Math.max(.5, 3.1 * open), 0, 0, TAU); c.fill(); c.restore();
  }
  c.restore();
}

export default {
  order: 35, sim,
  init(g) { reset(g); g.on('start', () => reset(g)); },
  update(dt, g) {
    if (g.state.mode === 'play' && !g.paused) sim(dt, g);
    else if (g.state.mode !== 'play' && D.out > 0) { D.out = Math.max(0, D.out - dt / 1.5); if (!D.out) D.active = false; }
    draw(g, dt);
  },
};
