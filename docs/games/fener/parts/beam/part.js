// The lamp. A ton of glass on a mercury bath: it follows the hand at once, but it has weight,
// goes a hair past the mark and settles. Holding focus narrows it and the lens clicks home.
// Emits lens{on} when the glass locks in or lets go. The night may dim it with state.lampPower (0..1).
const TAU = Math.PI * 2, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
// one soft wedge of light, stretched to whatever the lens does; a little noise so it never bands
function cone() {
  const w = 640, h = 320, el = document.createElement('canvas'); el.width = w; el.height = h;
  const c = el.getContext('2d'), im = c.createImageData(w, h), d = im.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + .5) / w, v = Math.abs((y + .5) / h * 2 - 1) / u, i = (y * w + x) * 4;
    const side = v >= 1 ? 0 : (1 - v * v) ** 2.2, core = Math.exp(-v * v * 14) * .5;
    const along = (1 - ss(.3, 1, u)) * (.22 + .5 * Math.exp(-u * 7)) * ss(0, .03, u);
    d[i] = 255; d[i + 1] = 226 + 12 * core; d[i + 2] = 160 + 40 * core;
    d[i + 3] = Math.max(0, (side + core * side) * along * 255 + (side > 0 ? Math.random() - .5 : 0));
  }
  c.putImageData(im, 0, 0); return el;
}
export default {
  order: 20,
  init(game) {
    const b = game.state.beam = { angle: -0.6, vel: 0, half: .17, reach: 620, focus: 0, power: 0 };
    this.f = 0; this.click = 0; this.clickT = 9; this.locked = false; this.ign = 9; this.dip = 0; this.glow = 0;
    game.lit = (x, y) => {
      const d = Math.hypot(x, y); if (d < 1) return b.power;
      const da = Math.abs(wrap(Math.atan2(y, x) - b.angle));
      return ss(b.half * 1.25, b.half * .6, da) * ss(b.reach, b.reach * .72, d) * b.power;
    };
    game.on('start', () => { this.ign = 0; });
    game.on('thunder', e => { this.dip = Math.max(this.dip, .35 * (e?.power ?? .6)); });
    game.on('ship:wreck', () => { this.dip = Math.max(this.dip, .3); });
  },
  update(dt, game) {
    if (!game.paused) this.sim(dt, game);
    this.draw(game, game.state.beam);
  },
  sim(dt, game) {
    const s = game.state, b = s.beam, I = s.input, play = s.mode === 'play';
    {
      // where to: in the title the lamp turns by itself until somebody takes it
      let aim = I.aim;
      if (!play && !I.active) aim = b.angle + .5;
      let d = wrap(aim - b.angle);
      // straight behind: keep turning the way it already turns
      if (Math.abs(d) > 2.5 && Math.abs(b.vel) > .6 && Math.sign(d) !== Math.sign(b.vel)) d -= Math.sign(d) * TAU;
      const w = mix(17, 13, this.f), z = mix(.68, .76, this.f), max = (!play && !I.active) ? .28 : mix(5, 3.6, this.f);
      const n = Math.max(1, Math.ceil(dt / .006)), h = dt / n;
      for (let i = 0; i < n; i++) {
        // brake distance keeps the top speed from turning into a big overshoot
        const want = Math.max(-max, Math.min(max, d * w / (2 * z)));
        const acc = (want - b.vel) * 2 * z * w;
        b.vel += Math.max(-70, Math.min(70, acc)) * h;
        b.angle += b.vel * h; d -= b.vel * h;
      }
      b.angle = wrap(b.angle);

      // the lens
      const on = I.focus && play;
      this.f = Math.max(0, Math.min(1, this.f + (on ? dt / .25 : -dt / .3)));
      if (this.f === 1 && !this.locked) { this.locked = true; this.clickT = 0; game.emit('lens', { on: true }); }
      if (!on && this.locked) { this.locked = false; this.clickT = 9; game.emit('lens', { on: false }); }
      this.clickT += dt;
      const e = this.f * this.f * (3 - 2 * this.f);
      this.click = this.clickT < .5 ? Math.exp(-this.clickT * 11) * Math.cos(this.clickT * 34) : 0;
      b.focus = e;
      b.half = mix(.17, .075, e) * (1 - .16 * this.click * (this.locked ? 1 : 0));
      b.reach = mix(620, 1060, e) + 40 * this.click * (this.locked ? 1 : 0);

      // the flame
      this.ign += dt; this.dip = Math.max(0, this.dip - dt * 1.6);
      let p = play ? 1 : s.mode === 'end' ? (s.night?.ending?.id === 'none' ? .12 : .8) : .72;
      if (this.ign < 1.5) p *= ss(0, 1.1, this.ign) * (this.ign > .12 && this.ign < .75 ? .55 + .45 * Math.sin(this.ign * 46) ** 2 : 1);
      p *= s.lampPower ?? 1;
      p *= 1 - this.dip * (.6 + .4 * Math.sin(game.time * 71));
      p *= 1 - .025 * (Math.sin(game.time * 13.7) * Math.sin(game.time * 5.1) + 1) * .5;
      b.power += (p - b.power) * Math.min(1, dt * (this.ign < 1.5 ? 30 : 9));
      b.power = Math.max(0, Math.min(1, b.power));
    }
  },
  draw(game, b) {
    const c = game.view?.ctx; if (!c || b.power < .01) return;
    // light in the wet air, above the water the sea part paints; strong only while there is no sea yet
    const k = (game.parts.sea && !game.parts.sea.off ? .3 : .8) * b.power;
    const R = b.reach * 1.02, H = R * Math.tan(b.half * 1.3);
    c.save(); c.globalCompositeOperation = 'lighter'; c.rotate(b.angle);
    c.globalAlpha = Math.min(1, k * mix(1, 1.5, b.focus));
    c.drawImage(this.cone ||= cone(), 0, -H, R, H * 2);
    c.restore();
  },
};
