// The night: mode, clock, acts, neglect map, spawn times, storm, thunder, ending.
const N = 24, SEC = Math.PI * 2 / N;
const DUR = 180, LASTCALL = 16;
// t, kind, pair: comes from the opposite side of the one before
const PLAN = [
  [2, 'boat'], [21, 'boat'], [39, 'steamer'],
  [57, 'steamer'], [64, 'boat'], [73, 'boat', true], [86, 'liner'], [98, 'boat', true], [107, 'steamer'],
  [122, 'boat'], [130, 'steamer'], [138, 'boat', true], [146, 'boat'], [153, 'boat'],
];
const NAMES = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
let next = 0, nextThunder = 60, lastA = 0;

function reset(g) {
  const s = g.state;
  s.night = { t: 0, dur: DUR, p: 0, act: 0, storm: 0, dawn: 0, saved: 0, lost: 0, total: PLAN.length, ending: null };
  s.gaze = new Float32Array(N); s.dark = new Float32Array(N);
  next = 0; nextThunder = 60;
}

// soft neglect of a direction, neighbours count a little
export const gloom = (dark, i) => dark[(i + N) % N] * .6 + dark[(i + 1) % N] * .2 + dark[(i + N - 1) % N] * .2;

function edge(a) {
  const c = Math.cos(a), s = Math.sin(a);
  const k = Math.min(945 / Math.max(1e-4, Math.abs(c)), 555 / Math.max(1e-4, Math.abs(s)));
  return [c * k, s * k];
}

function spawn(g, i) {
  const s = g.state, [, kind, pair] = PLAN[i];
  let a;
  if (i === 0) a = 0.05;              // light on it is enough: straight home it just clears the first rock
  else {
    let best = -1e9; a = 0;
    for (let k = 0; k < N; k++) {
      const c = k * SEC;
      let w = gloom(s.dark, k) * 1.5 + Math.random() * .45;
      // corners are far, the wide sides give the player time to answer
      w += .22 * Math.abs(Math.cos(c));
      for (const o of s.ships || []) if (o.state === 'sail') { const d = Math.abs(wrap(Math.atan2(o.y, o.x) - c)); if (d < .7) w -= (0.7 - d) * 2; }
      const d = Math.abs(wrap(lastA - c));
      if (pair) w += d > 2 ? 1.2 : 0; else if (d < .6) w -= .5;
      if (w > best) { best = w; a = c; }
    }
    a += (Math.random() - .5) * SEC;
  }
  lastA = a;
  const [x, y] = edge(a);
  g.launch?.({ x, y, kind, first: i === 0 });
}

function finish(g) {
  const s = g.state, n = s.night;
  let dark = 0, low = 1e9;
  for (let i = 0; i < N; i++) { let v = 0; for (let j = 0; j < N; j++) { const m = Math.min(j, N - j); v += s.gaze[(i + j) % N] / (1 + m * m); } if (v < low) { low = v; dark = i; } }
  const r = n.saved / n.total;
  n.ending = { id: n.lost === 0 ? 'all' : r >= .6 ? 'most' : n.saved > 0 ? 'few' : 'none', saved: n.saved, lost: n.lost, total: n.total, darkSector: dark, darkName: NAMES[Math.round(dark * 15 / 45) % 8], gaze: Float32Array.from(s.gaze) };
  s.mode = 'end';
  g.emit('end', { ending: n.ending });
}

export default {
  order: 15,
  init(g) {
    g.state.mode = 'title'; reset(g);
    const go = () => { reset(g); g.paused = false; g.state.mode = 'play'; g.emit('start', {}); g.emit('act', { act: 0 }); };
    g.on('ui:start', go); g.on('ui:restart', go);
    g.on('ship:home', () => { if (g.state.mode === 'play') g.state.night.saved++; });
    g.on('ship:wreck', () => { if (g.state.mode === 'play') g.state.night.lost++; });
    g.debug = Object.assign(g.debug || {}, {
      skip(sec) { for (let t = 0; t < sec && g.state.mode === 'play'; t += .05) for (const p of ['beam', 'night', 'rocks', 'ships', 'deep']) g.parts[p]?.sim?.(.05, g); },
    });
  },
  update(dt, g) { if (g.state.mode === 'play' && !g.paused) this.sim(dt, g); },
  sim(dt, g) {
    const s = g.state, n = s.night;
    const alive = (s.ships || []).some(o => o.state === 'sail');
    // nobody left out there: the morning comes sooner
    n.t += dt * (next >= PLAN.length && !alive && n.t < DUR ? 3.5 : 1);
    n.p = clamp(n.t / DUR, 0, 1);
    const act = n.t < 55 ? 0 : n.t < 120 ? 1 : 2;
    if (act !== n.act) { n.act = act; g.emit('act', { act }); if (act) { g.emit('thunder', { power: 1, x: 0 }); nextThunder = n.t + 9; } }
    n.dawn = ss(DUR - 11, DUR + 3, n.t);
    const swell = .08 + .5 * ss(42, 66, n.t) + .36 * ss(112, 130, n.t) + .06 * Math.sin(n.t * .23);
    n.storm = clamp(swell * (1 - .8 * n.dawn), 0, 1);

    // what the sea remembers
    const b = s.beam, glance = 1.5 + 1.3 * ss(.4, 1.1, Math.abs(b?.vel || 0));   // a beam that only rushes past is not looking
    for (let i = 0; i < N; i++) {
      let on = 0;
      if (b && b.power > .1) on = ss((b.half || .17) * 1.15 + SEC * .5, (b.half || .17) * .5, Math.abs(wrap(b.angle - i * SEC)));
      if (on > .15) { s.gaze[i] += dt * on; s.dark[i] = Math.max(0, s.dark[i] - dt * on / glance); }
      else s.dark[i] = Math.min(1, s.dark[i] + dt / 28);
    }

    while (next < PLAN.length && n.t >= PLAN[next][0]) spawn(g, next++);
    if (n.act > 0 && n.dawn < .3 && n.t > nextThunder) {
      nextThunder = n.t + (n.act === 1 ? 10 : 7) + Math.random() * 9;
      g.emit('thunder', { power: .45 + Math.random() * .55, x: (Math.random() - .5) * 1700 });
    }
    if (n.t >= DUR && (!alive || n.t > DUR + LASTCALL)) {
      for (const o of s.ships || []) if (o.state === 'sail') { o.state = 'home'; o.t = 0; g.emit('ship:home', { ship: o }); }
      finish(g);
    }
  },
};
