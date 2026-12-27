// Everything you hear is made here, from noise and sine waves. Nothing sounds before the first gesture.
// game.sound.play(name, {x, y, gain})   names: the keys of VOICES below
// M mutes. Pause ducks everything to a murmur.
const mtof = m => 440 * 2 ** ((m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let A = null, out, wet, white, brown, meter, duck, mute, bed, voices = 0, muted = false;

function noiseBuffer(kind, sec) {
  const n = A.sampleRate * sec | 0, buf = A.createBuffer(1, n, A.sampleRate), d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'white') d[i] = w * .5; else { b = (b + .02 * w) / 1.02; d[i] = b * 3.2; } }
  const x = A.sampleRate * .25 | 0; // seamless loop
  for (let i = 0; i < x; i++) { const t = i / x; d[i] = d[i] * Math.sqrt(t) + d[n - x + i] * Math.sqrt(1 - t); }
  buf.loopEnd = sec - .25; return buf;
}
const G = (v, to) => { const g = A.createGain(); g.gain.value = v; to && g.connect(to); return g; };
const F = (type, f, q, to) => { const b = A.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; to && b.connect(to); return b; };
const P = (x, to) => { const p = A.createStereoPanner(); p.pan.value = clamp(x, -1, 1); to && p.connect(to); return p; };
const loop = (buf, rate, to) => { const s = A.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - .25; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * 2); return s; };
const osc = (type, f, to) => { const o = A.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); return o; };
const glide = (p, v, tc = .1) => p.setTargetAtTime(v, A.currentTime, tc);

// a place in the world for one sound: dry to the sea, a share of it into the big dark room
function spot(o, share = .35) {
  const p = P((o.x || 0) / 889 * .85, null), far = clamp(1.15 - Math.hypot(o.x || 0, o.y || 0) / 1500, .45, 1);
  const g = G((o.gain ?? 1) * far, p); p.connect(out); p.connect(G(share, wet)); return g;
}
function tone(dst, type, f, t, a, peak, dec, f2) {
  const g = G(0, dst), o = osc(type, f, g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dec);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + dec);
  o.start(t); o.stop(t + a + dec + .05); voices++; o.onended = () => { voices--; g.disconnect(); }; return o;
}
function hiss(dst, buf, t, a, peak, dec, type, f, q, f2) {
  const g = G(0, dst), fl = F(type, f, q, g), s = A.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(fl);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dec);
  fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + dec);
  s.start(t, Math.random() * 2); s.stop(t + a + dec + .05); voices++; s.onended = () => { voices--; g.disconnect(); };
}
function bell(dst, f, t, peak, dec, sink) {
  for (const [r, a, d] of [[.5, .35, 1.1], [1, 1, 1], [1.19, .35, .7], [1.5, .22, .6], [2.01, .45, .5], [2.76, .25, .3], [4.1, .14, .14]])
    tone(dst, 'sine', f * r, t, .004, peak * a, dec * d, sink ? f * r * sink : 0);
  hiss(dst, white, t, .001, peak * .3, .03, 'bandpass', f * 5, 2);
}
function piano(dst, m, t, peak, dec = 4) {
  const f = mtof(m), lp = F('lowpass', 1500, .3, dst);
  tone(lp, 'triangle', f, t, .012, peak, dec); tone(lp, 'sine', f * 2.002, t, .008, peak * .35, dec * .5);
  tone(lp, 'sine', f * 3.01, t, .006, peak * .12, dec * .25); tone(lp, 'sine', f * .999, t, .02, peak * .4, dec * 1.2);
}
function bowed(dst, m, t, peak, len) {
  const lp = F('lowpass', 520, .4, dst), f = mtof(m), g = G(0, lp);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + len * .4); g.gain.linearRampToValueAtTime(0, t + len);
  for (const c of [.997, 1.003]) { const o = osc('sawtooth', f * c, g); o.start(t); o.stop(t + len + .05); voices++; o.onended = () => { voices--; g.disconnect(); }; }
}
const HOME = [62, 66, 69, 74, 78, 81, 86, 90];
const VOICES = {
  bell(o, t) { bell(spot(o, .5), o.f || 520, t, .11, 2.4); },
  alarm(o, t) { const s = spot(o, .4), f = o.f || 520; bell(s, f, t, .16, 1); bell(s, f * 1.01, t + .19, .13, 1.1); },
  horn(o, t) {
    const s = F('lowpass', 620, .7, spot(o, .6)), f = o.f || 110;
    for (const [r, a] of [[1, .13], [1.498, .08], [2, .05]]) {
      const g = G(0, s), k = osc('sawtooth', f * r * .97, g); k.frequency.linearRampToValueAtTime(f * r, t + .18);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .15); g.gain.setValueAtTime(a, t + 1); g.gain.linearRampToValueAtTime(0, t + 1.6);
      k.start(t); k.stop(t + 1.7); voices++; k.onended = () => { voices--; g.disconnect(); };
    }
  },
  home(o, t) {
    const s = spot({ ...o, x: (o.x || 0) * .4, y: 0 }, .7), n = clamp(o.n || 1, 1, 8), k = Math.min(3 + (n >> 1), 7);
    for (let i = 0; i < k; i++) { piano(s, HOME[(i + (n > 4 ? 1 : 0)) % 8], t + i * .11, .13 - i * .007, 2.6); if (i > k - 3) bell(s, mtof(HOME[i % 8] + 12), t + i * .11, .025, 1.6); }
    tone(s, 'sine', mtof(50), t, .1, .2, 2.4);
  },
  wreck(o, t) {
    const s = spot(o, .6);
    for (let i = 0; i < 6; i++) hiss(s, white, t + i * rnd(.05, .1), .002, .5 - i * .05, rnd(.05, .14), 'bandpass', rnd(260, 1100), 2.5);
    tone(s, 'sine', 95, t, .005, .7, .7, 34); hiss(s, brown, t, .01, .9, 1.2, 'lowpass', 500, .5, 70);
    hiss(s, white, t + .35, .12, .22, 1.9, 'bandpass', 1500, .6, 260);
    bell(F('lowpass', 900, .5, s), o.f || 440, t + .55, .16, 3.2, .62);
  },
  thunder(o, t) {
    const p = o.power ?? .6, s = spot(o, .8); t += .4;
    if (p > .5) hiss(s, white, t, .004, .3 * p, .22, 'bandpass', 1400, .5, 240);
    hiss(s, brown, t, .03, 1.7 * p, 1.5, 'lowpass', 420, .4, 70); hiss(s, brown, t + .5, .5, 1.3 * p, 3.6, 'lowpass', 170, .5, 45);
    tone(s, 'sine', 48, t + .05, .05, .5 * p, 2, 28);
  },
  grind(o, t) {
    const s = spot(o, .7), am = G(.6, s), l = osc('triangle', 8, G(.4, am.gain)); l.frequency.linearRampToValueAtTime(3.5, t + 4); l.start(t); l.stop(t + 5);
    hiss(am, brown, t, 1.1, 2, 3.2, 'bandpass', 150, 2.2, 62); tone(am, 'sawtooth', 46, t, 1, .12, 3, 33);
  },
  rise(o, t) {
    const s = spot(o, .9); tone(s, 'sine', 55, t, .8, .6, 4, 36); tone(s, 'sine', 58.3, t, 1.2, .4, 3.6, 38);
    tone(F('lowpass', 420, 4, s), 'sawtooth', 87, t, 1.4, .13, 3.2, 55);
  },
  cry(o, t) {
    const s = F('lowpass', 1100, .5, spot(o, 1.1)), g = G(0, s);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + .16); g.gain.linearRampToValueAtTime(.13, t + .9); g.gain.exponentialRampToValueAtTime(.0001, t + 2.1);
    for (const [r, ty] of [[1, 'sine'], [2.02, 'triangle'], [.5, 'sine']]) {
      const k = osc(ty, 210 * r, r > 2 ? G(.25, g) : g), f = k.frequency; f.setValueAtTime(210 * r, t); f.exponentialRampToValueAtTime(470 * r, t + .45); f.exponentialRampToValueAtTime(330 * r, t + 1); f.exponentialRampToValueAtTime(120 * r, t + 2.1);
      const v = osc('sine', 6.2, G(7 * r, f)); v.start(t); v.stop(t + 2.2); k.start(t); k.stop(t + 2.2);
    }
    hiss(s, white, t, .1, .1, 1, 'bandpass', 700, 1, 250);
  },
  sink(o, t) { const s = spot(o, .8); hiss(s, brown, t, .2, 1.1, 2, 'lowpass', 500, .7, 60); tone(s, 'sine', 90, t, .1, .35, 2.2, 30); for (let i = 0; i < 7; i++) tone(s, 'sine', rnd(180, 380), t + .5 + i * rnd(.12, .2), .01, .05, .09, rnd(500, 800)); },
  lens(o, t) { const s = spot(o, .25); hiss(s, white, t, .001, .16, .025, 'bandpass', 3100, 5); tone(s, 'sine', 2350, t, .001, .035, .16); tone(s, 'sine', 3520, t + .012, .001, .018, .22); tone(s, 'triangle', 190, t, .001, .1, .05); },
  unlens(o, t) { const s = spot(o, .2); hiss(s, white, t, .001, .08, .02, 'bandpass', 1900, 4); tone(s, 'triangle', 150, t, .001, .06, .05); },
  caught(o, t) { const s = spot(o, .6); tone(s, 'sine', (o.f || 520), t, .02, .055, .6); tone(s, 'sine', (o.f || 520) * 1.5, t + .07, .02, .045, .8); },
  lost(o, t) { tone(spot(o, .5), 'sine', (o.f || 520) * .75, t, .03, .035, .5, (o.f || 520) * .66); },
  strike(o, t) { const s = spot(o, .4); hiss(s, white, t, .01, .22, .3, 'highpass', 2200, .5); hiss(s, brown, t + .1, .15, .9, .9, 'bandpass', 380, .7, 160); tone(s, 'sine', 73.4, t + .2, .3, .3, 2.6); },
  window(o, t) { const s = spot(o, .7), m = [62, 66, 69, 74, 76, 78, 81, 86][(o.i | 0) % 8] + (o.i > 7 ? 5 : 0); piano(s, m, t, .14, 1.8); tone(s, 'sine', mtof(m + 12), t, .004, .04, .9); },
  ui(o, t) { const s = spot(o, .4); tone(s, 'triangle', 392, t, .004, .05, .25); tone(s, 'sine', 587, t + .03, .004, .03, .35); },
};

const CH = [[38, 57, 62, 65], [34, 53, 58, 65], [31, 55, 58, 62], [33, 52, 57, 61]]; // Dm Bb Gm A
export default {
  order: 80,
  init(game) {
    const S = game.sound = {
      play: (name, o = {}) => { if (!A || A.state !== 'running' || voices > 150 || !VOICES[name]) return; try { VOICES[name](o, A.currentTime + .005); } catch (e) { console.error('[sound]', name, e); } },
      get muted() { return muted; }, meter: () => { if (!A) return null; const d = new Float32Array(2048); meter.getFloatTimeDomainData(d); let p = 0, r = 0; for (const x of d) { p = Math.max(p, Math.abs(x)); r += x * x; } return { state: A.state, peak: +p.toFixed(3), rms: +Math.sqrt(r / 2048).toFixed(4), voices }; },
      wake: () => { if (!A) this.build(game); if (A.state === 'suspended') A.resume(); },
    };
    for (const e of ['pointerdown', 'keydown', 'touchstart']) addEventListener(e, S.wake, { capture: true });
    addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) { muted = !muted; if (A) glide(mute.gain, muted ? 0 : 1, .05); game.emit('mute', { on: muted }); } });
    this.next = new Map(); this.home = 0; this.t = 0; this.step = 0; this.beat = 0;
    const pitch = s => mtof([74, 77, 81, 72, 79, 84, 69, 76][(s.id | 0) % 8]), at = s => ({ x: s.x, y: s.y, f: pitch(s) });
    this.call = (s, hot) => S.play(hot ? 'alarm' : s.kind === 'boat' || !s.kind ? 'bell' : 'horn', { ...at(s), f: !hot && s.kind === 'steamer' ? 146.8 : !hot && s.kind === 'liner' ? 87.3 : pitch(s), gain: hot ? 1 : .8 });
    const on = (e, f) => game.on(e, d => f(d || {}));
    on('start', () => { this.home = 0; this.next.clear(); this.step = 0; this.beat = 1.6; S.play('strike'); });
    on('ship:in', d => d.ship && (this.call(d.ship), this.next.set(d.ship.id, game.time + 5)));
    on('ship:lit', d => d.ship && S.play('caught', at(d.ship))); on('ship:unlit', d => d.ship && S.play('lost', at(d.ship)));
    on('ship:home', d => S.play('home', { x: d.ship?.x, n: ++this.home })); on('ship:wreck', d => S.play('wreck', d.ship ? at(d.ship) : {}));
    on('rock:rise', d => S.play('grind', { x: d.rock?.x, y: d.rock?.y, gain: .8 }));
    on('deep:rise', d => S.play('rise', d)); on('deep:flinch', d => { if (game.time > (this.cried || 0)) { this.cried = game.time + 2.4; S.play('cry', d); } }); on('deep:sink', d => S.play('sink', d));
    on('thunder', d => S.play('thunder', d)); on('lens', d => S.play(d.on ? 'lens' : 'unlens')); on('ui:start', () => S.play('ui'));
    on('pause', d => A && glide(duck.gain, d.on ? .16 : 1, .15));
    on('end', d => this.finale(d.ending?.id));
  },
  build(game) {
    A = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    white = noiseBuffer('white', 4); brown = noiseBuffer('brown', 6);
    const lim = A.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .003; lim.release.value = .22;
    meter = A.createAnalyser(); meter.fftSize = 2048;
    mute = G(muted ? 0 : 1, A.destination); lim.connect(meter); meter.connect(mute); duck = G(0, lim); glide(duck.gain, 1, .5); out = G(.8, duck);
    const len = A.sampleRate * 3.2 | 0, ir = A.createBuffer(2, len, A.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < len; i++) { const t = i / len; l += (Math.random() * 2 - 1 - l) * (.5 - .42 * t); d[i] = l * (1 - t) ** 3.2; } }
    const cv = A.createConvolver(); cv.buffer = ir; cv.connect(G(.7, out)); wet = G(1, cv);
    const b = bed = {};
    b.sw = [-.6, .6].map((x, i) => { const g = G(0, P(x, out)); const f = F('lowpass', 420, .3, g); loop(brown, .9 + i * .13, f); return { g, f }; });
    b.wash = G(0, out); loop(white, .8, F('bandpass', 1100, .4, b.wash));
    b.wind = G(0, out); b.windF = F('bandpass', 420, 1.6, b.wind); loop(white, 1, b.windF);
    b.howl = G(0, P(.3, out)); b.howlF = F('bandpass', 640, 14, b.howl); loop(white, .7, b.howlF);
    b.rain = G(0, out); loop(white, 1.1, F('highpass', 2600, .3, F('lowpass', 7500, .3, b.rain)));
    b.lampP = P(0, out); b.lamp = G(0, b.lampP); const lf = F('lowpass', 340, .5, b.lamp);
    for (const [f, a] of [[73.4, .5], [110.2, .3], [146.9, .16], [220.6, .05]]) osc('triangle', f, G(a, lf)).start();
    b.whirr = G(0, b.lampP); b.whirrF = F('bandpass', 300, 3, b.whirr); loop(brown, 1.6, G(2, b.whirrF)); b.gear = osc('sawtooth', 24, G(.3, b.whirrF)); b.gear.start();
    b.darkP = P(0, out); b.dark = G(0, b.darkP); const df = F('lowpass', 150, .6, b.dark); for (const f of [36.7, 38.9]) osc('sawtooth', f, G(.5, df)).start();
    b.deepP = P(0, out); b.deep = G(0, b.deepP); b.deepF = F('lowpass', 130, 2, b.deep); for (const f of [41.2, 43.7, 61.7]) osc('sawtooth', f, G(.4, b.deepF)).start(); loop(brown, .6, G(.8, b.deepF));
    b.mus = G(.85, out); b.mus.connect(G(.8, wet));
  },
  finale(id) {
    if (!A || A.state !== 'running') return;
    const t = A.currentTime + 1.2, m = bed.mus, good = id === 'all' || id === 'most';
    const seq = good ? [[43, 59, 62, 67], [45, 61, 64, 69], [38, 62, 66, 69, 74]] : id === 'few' ? [[34, 58, 62, 65], [36, 60, 64, 67], [38, 57, 62, 69]] : [[34, 53, 58], [31, 50, 55], [38, 53, 57]];
    seq.forEach((c, i) => c.forEach((n, j) => { piano(m, n, t + i * 2.6 + j * .16, .13, i === 2 ? 7 : 4); bowed(m, n, t + i * 2.6, .028, i === 2 ? 9 : 3.6); }));
    if (id === 'all') [78, 81, 86].forEach((n, i) => bell(m, mtof(n), t + 6.4 + i * .5, .03, 3.5));
    this.beat = 17; this.after = good;
  },
  music(game, act, storm) {
    const t = A.currentTime + .03, i = this.step++, m = bed.mus, play = game.state.mode === 'play', c = CH[(i >> 3) % 4];
    if (!play) { // title and after the end: a few notes, far apart
      const n = this.after ? [62, 66, 69, 74] : [62, 65, 69, 57]; if (i % 2 === 0) piano(m, n[(i >> 1) % 4], t, .07, 5); return 1.5;
    }
    if (i % 8 === 0) { piano(m, c[0], t, .15, 5); bowed(m, c[0] + 12, t, .02 + .025 * act, 7); if (act) { bowed(m, c[1], t, .022, 7); bowed(m, c[2], t + .4, .018, 7); } }
    const show = act === 0 ? [3, 6] : act === 1 ? [2, 3, 5, 6] : [1, 2, 3, 5, 6, 7];
    if (show.includes(i % 8) && Math.random() < .8) piano(m, c[1 + (i * 5 + (i >> 3)) % 3] + (i % 3 === 0 ? 12 : 0), t + rnd(0, .03), .06 + .015 * act, 3.2);
    if (act === 2) { piano(m, c[0] - (c[0] > 34 ? 12 : 0), t, .12, .9); if (i % 2) tone(m, 'sine', 52, t, .008, .22, .3, 34); }
    return act === 2 ? .62 : act === 1 ? .82 : 1.02;
  },
  update(dt, game) {
    if (!A) { if (game.parts.input?.pad?.buttons.some(b => b.pressed)) game.sound.wake(); return; }
    if (A.state !== 'running') return;
    const s = game.state, N = s.night || {}, b = s.beam || {}, T = game.time, play = s.mode === 'play';
    if (!game.paused && (this.beat -= dt) <= 0) this.beat = this.music(game, N.act | 0, N.storm || 0);
    if ((this.t += dt) < .05) return; this.t = 0;
    const st = play ? N.storm || 0 : s.mode === 'end' ? .1 : .22, gust = .5 + .5 * Math.sin(T * .37) * Math.sin(T * .23 + 1) + .2 * Math.sin(T * .91);
    bed.sw.forEach((w, i) => { const k = .5 + .5 * Math.sin(T * (.52 + i * .09) + i * 2.4); glide(w.g.gain, (.28 + .5 * st) * (.35 + .65 * k * k), .2); glide(w.f.frequency, 240 + 520 * k * k + 300 * st, .25); });
    const sw = .5 + .5 * Math.sin(T * .52 - .9); glide(bed.wash.gain, (.012 + .04 * st) * sw * sw, .3);
    glide(bed.wind.gain, .02 + .17 * st * (.4 + .6 * gust), .4); glide(bed.windF.frequency, 300 + 420 * gust * (.4 + st), .5);
    glide(bed.howl.gain, .5 * Math.max(0, st - .3) * gust * gust, .5); glide(bed.howlF.frequency, 480 + 330 * gust, .6);
    glide(bed.rain.gain, .085 * Math.max(0, st - .08), .6);
    const pw = b.power || 0, v = Math.min(5, Math.abs(b.vel || 0));
    glide(bed.lampP.pan, Math.cos(b.angle || 0) * .6, .06); glide(bed.lamp.gain, pw * (.075 + .05 * (b.focus || 0)), .08);
    glide(bed.whirr.gain, (play ? 1 : .4) * v / 5 * .3, .05); glide(bed.whirrF.frequency, 170 + v * 95, .06); glide(bed.gear.frequency, 16 + v * 13, .06);
    let mx = 0, mi = 0; const dk = s.dark || []; for (let i = 0; i < dk.length; i++) if (dk[i] > mx) { mx = dk[i]; mi = i; }
    glide(bed.darkP.pan, Math.cos(mi * Math.PI / 12) * .8, .6); glide(bed.dark.gain, play ? .3 * mx ** 3 * (N.dawn ? 1 - N.dawn : 1) : 0, .8);
    const D = s.deep || {}, o = play && D.active !== false ? D.out || 0 : 0;
    glide(bed.deepP.pan, clamp((D.x || 0) / 889, -.9, .9), .2); glide(bed.deep.gain, o * (.3 + .22 * Math.sin(T * 1.9)) * (1 - .5 * (D.hurt || 0)), .15); glide(bed.deepF.frequency, 105 + 70 * Math.sin(T * 1.9) + 260 * (D.hurt || 0), .15);
    if (!play || game.paused) return;
    for (const q of s.ships || []) {
      if (q.state && q.state !== 'sail') continue;
      let near = 1e9; for (const r of s.rocks || []) { const a = Math.atan2(r.y - q.y, r.x - q.x) - (q.h || 0); near = Math.min(near, Math.hypot(r.x - q.x, r.y - q.y) - r.r - (q.r || 10) + (Math.cos(a) < 0 ? 200 : 0)); }
      const hot = near < 110 && (q.lit || 0) < .4, due = this.next.get(q.id) ?? T + 3;
      if (hot && due > T + 1.1) this.next.set(q.id, T); else if (T >= due) { this.call(q, hot); this.next.set(q.id, T + (hot ? .85 : (q.lit || 0) > .4 ? rnd(6, 8) : rnd(3.6, 5.2))); } else if (!this.next.has(q.id)) this.next.set(q.id, due);
    }
  },
};
