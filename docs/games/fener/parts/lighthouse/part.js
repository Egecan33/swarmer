// Home. A white tower on a black rock, and a row of small houses that fills with light, one window per ship.
// Seen from above with a hint of height: everything leans a little up the screen.
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// houses: x, y of the foot, width, depth, height, turn. Each has two windows towards the viewer
const HOUSES = [[-37, 4, 17, 11, 9, -.12], [-26, 27, 18, 12, 10, .1], [-3, 37, 19, 12, 9, -.04], [21, 30, 18, 12, 10, -.14], [37, 9, 17, 11, 9, .1], [-27, -19, 15, 10, 8, .14], [27, -16, 15, 10, 8, -.16]];
let glow;
function blob() {
  const e = document.createElement('canvas'); e.width = e.height = 128; const c = e.getContext('2d'), g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,214,140,1)'); g.addColorStop(.18, 'rgba(255,190,105,.55)'); g.addColorStop(.5, 'rgba(255,165,80,.14)'); g.addColorStop(1, 'rgba(255,150,70,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128); return e;
}
export default {
  order: 45,
  init(game) {
    glow = blob(); this.win = []; this.pulse = 0; this.t = 0;
    // the windows, from the front row outwards, so the first ship lights the one you look at
    this.slots = []; for (const w of [0, 1]) for (const h of [2, 3, 1, 4, 0, 6, 5]) this.slots.push([h, w]);
    const reset = () => { this.win.length = 0; this.pulse = 0; };
    game.on('start', reset); game.on('ui:restart', reset);
    const put = on => { if (this.win.length < this.slots.length) this.win.push({ on, t: 0 }); };
    game.on('ship:home', () => { put(true); this.pulse = 1; });
    game.on('ship:wreck', () => put(false));
  },
  update(dt, game) {
    const c = game.view?.ctx; if (!c) return;
    if (!game.paused) { this.t += dt; this.pulse = Math.max(0, this.pulse - dt * .7); for (const w of this.win) w.t += dt; }
    const s = game.state, b = s.beam || { angle: 0, power: 0, focus: 0 }, T = this.t, dawn = s.night?.dawn || 0, dim = .4 + .5 * dawn;
    const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
    const flash = this.flash = Math.max(0, (this.flash || 0) - dt * 3);
    const shade = (r, g, bl, k) => `rgb(${r * k | 0},${g * k | 0},${bl * k | 0})`;
    c.save(); c.lineJoin = 'round';

    // path from the houses to the door
    c.strokeStyle = 'rgba(150,135,105,.22)'; c.lineWidth = 3; c.lineCap = 'round';
    for (const h of HOUSES) { c.beginPath(); c.moveTo(0, 8); c.quadraticCurveTo(h[0] * .5, h[1] * .5 + 9, h[0], h[1] + 3); c.stroke(); }

    const order = HOUSES.map((h, i) => i).sort((p, q) => HOUSES[p][1] - HOUSES[q][1]);
    let tower = false;
    for (const i of order) { if (!tower && HOUSES[i][1] > 6) { this.tower(c, b, ca, sa, dim, T); tower = true; } this.house(c, i, b, dim, T, shade); }
    if (!tower) this.tower(c, b, ca, sa, dim, T);
    this.lamp(c, b, ca, sa, T);
    c.restore();
  },
  house(c, i, b, dim, T, shade) {
    const [x, y, w, d, h, r] = HOUSES[i], lit = Math.max(0, 1 - Math.abs(wrap(Math.atan2(y, x) - b.angle)) * 1.6) * b.power * .5, k = dim + lit;
    c.save(); c.translate(x, y); c.rotate(r);
    c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(2, 2, w * .62, d * .5, 0, 0, TAU); c.fill();
    c.fillStyle = shade(196, 186, 164, k * .8); c.fillRect(-w / 2, -h, w, h);                       // front wall
    c.fillStyle = shade(20, 22, 30, 1); c.fillRect(-w / 2, -1.2, w, 1.2);
    c.fillStyle = shade(112, 52, 42, k); c.beginPath(); c.moveTo(-w / 2 - 1.5, -h); c.lineTo(-w / 2 + 2, -h - d * .75); c.lineTo(w / 2 - 2, -h - d * .75); c.lineTo(w / 2 + 1.5, -h); c.closePath(); c.fill(); // roof
    c.strokeStyle = shade(160, 86, 66, k); c.lineWidth = .8; c.beginPath(); c.moveTo(-w / 2 + 2, -h - d * .75); c.lineTo(w / 2 - 2, -h - d * .75); c.stroke();
    c.fillStyle = shade(84, 72, 66, k); c.fillRect(w / 2 - 6, -h - d * .75 - 3, 2.6, 5);
    for (const n of [0, 1]) {
      const at = this.slots.findIndex(q => q[0] === i && q[1] === n), W = this.win[at], wx = n ? 1.8 : -w / 2 + 2.4, ww = w / 2 - 4.2, wy = -h + 2, wh = h - 4.4;
      const a = W?.on ? clamp(W.t / .25) : 0, pop = W?.on ? Math.max(0, 1 - W.t / 1.1) : 0;
      c.fillStyle = W && !W.on ? '#05070c' : '#141a26'; c.fillRect(wx, wy, ww, wh);
      if (a) {
        const fl = .92 + .08 * Math.sin(T * 7 + at * 2.1) * Math.sin(T * 3.3 + at);
        c.globalAlpha = a; c.fillStyle = '#ffdf9a'; c.fillRect(wx, wy, ww, wh);
        c.globalCompositeOperation = 'lighter'; const R = (19 + 34 * pop * pop) * fl; c.globalAlpha = a * (.62 + .38 * pop);
        c.drawImage(glow, wx + ww / 2 - R, wy + wh / 2 - R, R * 2, R * 2);
        c.globalAlpha = a * .4; c.drawImage(glow, wx + ww / 2 - 9, 0, 18, 9);                       // light on the ground
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      }
      c.fillStyle = 'rgba(30,24,20,.75)'; c.fillRect(wx + ww / 2 - .35, wy, .7, wh);
    }
    c.restore();
  },
  tower(c, b, ca, sa, dim, T) {
    const H = 30, r0 = 13, r1 = 8.6, k = dim + .28 + .1 * b.power;
    c.fillStyle = 'rgba(0,0,0,.42)'; c.beginPath(); c.ellipse(5, 8, 19, 10, .2, 0, TAU); c.fill();
    c.fillStyle = `rgb(${120 * k | 0},${116 * k | 0},${112 * k | 0})`; c.beginPath(); c.ellipse(0, 7, r0 + 4, 7.4, 0, 0, TAU); c.fill();
    const n = 5, rad = t => r0 + (r1 - r0) * t, yy = t => 6 - H * t;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, a = rad(t0), d = rad(t1), g = c.createLinearGradient(-a, 0, a, 0), red = i % 2;
      const L = red ? [186, 58, 44] : [240, 232, 214], m = f => `rgb(${L[0] * f * k | 0},${L[1] * f * k | 0},${L[2] * f * k | 0})`;
      g.addColorStop(0, m(.55)); g.addColorStop(.36, m(1.08)); g.addColorStop(1, m(.36));
      c.fillStyle = g; c.beginPath(); c.moveTo(-a, yy(t0)); c.ellipse(0, yy(t0), a, a * .42, 0, Math.PI, 0, true); c.lineTo(d, yy(t1)); c.ellipse(0, yy(t1), d, d * .42, 0, 0, Math.PI, false); c.closePath(); c.fill();
    }
    c.fillStyle = '#1b130f'; c.beginPath(); c.moveTo(-2.6, 11.4); c.lineTo(-2.6, 5.5); c.arc(0, 5.5, 2.6, Math.PI, 0); c.lineTo(2.6, 11.4); c.closePath(); c.fill();
  },
  // The light leaves the world at (0,0); the lamp room stands around that point's height
  lamp(c, b, ca, sa, T) {
    const y = -26, p = b.power;
    c.fillStyle = '#20242e'; c.beginPath(); c.ellipse(0, y + 2, 12, 5.4, 0, 0, TAU); c.fill();
    c.strokeStyle = '#59606d'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, y, 12, 5.4, 0, 0, TAU); c.stroke();
    c.fillStyle = '#0d1119'; c.fillRect(-6.6, y - 9, 13.2, 9);
    c.save(); c.globalCompositeOperation = 'lighter';
    c.globalAlpha = p; const g = c.createLinearGradient(-6.6, 0, 6.6, 0), at = clamp(.5 + ca * .42, .02, .98);
    g.addColorStop(0, 'rgba(255,190,100,.35)'); g.addColorStop(at, sa > -.35 ? 'rgba(255,248,225,1)' : 'rgba(255,214,140,.65)'); g.addColorStop(1, 'rgba(255,190,100,.35)');
    c.fillStyle = g; c.fillRect(-6.6, y - 9, 13.2, 9); c.restore();
    c.strokeStyle = '#2a303c'; c.lineWidth = 1; for (let i = 0; i < 6; i++) { const u = Math.sin(b.angle * .5 + i * Math.PI / 6 * 1) * 6.4; c.globalAlpha = .7; c.beginPath(); c.moveTo(u, y - 9); c.lineTo(u, y); c.stroke(); } c.globalAlpha = 1;
    c.fillStyle = '#8f2c22'; c.beginPath(); c.moveTo(-8.6, y - 8.4); c.quadraticCurveTo(-5, y - 15, 0, y - 17); c.quadraticCurveTo(5, y - 15, 8.6, y - 8.4); c.ellipse(0, y - 8.4, 8.6, 2.6, 0, 0, Math.PI); c.fill();
    c.fillStyle = '#d9b36a'; c.beginPath(); c.arc(0, y - 18, 1.5, 0, TAU); c.fill();
    c.globalCompositeOperation = 'lighter';
    const R = (44 + 16 * b.focus + 26 * this.pulse) * (.97 + .03 * Math.sin(T * 11)); c.globalAlpha = p * .75; c.drawImage(glow, ca * 5 - R, y - 5 + sa * 2 - R, R * 2, R * 2);
    // the shaft of light from the glass down to the water, so the beam visibly leaves the lamp
    if (p > .02) {
      const D = 250, h = b.half * .92, x0 = ca * 6, y0 = y - 4.5 + sa * 2, f = c.createRadialGradient(x0, y0, 2, x0, y0, D);
      const a = p * (.5 + .3 * b.focus); f.addColorStop(0, `rgba(255,240,200,${a})`); f.addColorStop(.25, `rgba(255,228,165,${a * .45})`); f.addColorStop(1, 'rgba(255,226,160,0)');
      c.fillStyle = f;
      for (const m of [1, .72, .42]) {
        c.globalAlpha = .4; c.beginPath(); c.moveTo(x0 - sa * 2.5 * m, y0 + ca * 2.5 * m);
        c.lineTo(Math.cos(b.angle + h * m) * D, Math.sin(b.angle + h * m) * D); c.lineTo(Math.cos(b.angle - h * m) * D, Math.sin(b.angle - h * m) * D);
        c.lineTo(x0 + sa * 2.5 * m, y0 - ca * 2.5 * m); c.closePath(); c.fill();
      }
    }
    if (this.pulse > 0) { const q = 1 - this.pulse; c.globalAlpha = this.pulse * .5; c.strokeStyle = '#ffdf9a'; c.lineWidth = 2.5 * this.pulse; c.beginPath(); c.arc(0, 0, 62 + 46 * q, 0, TAU); c.stroke(); }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  },
};
