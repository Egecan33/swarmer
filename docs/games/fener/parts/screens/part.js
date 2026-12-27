// Title, hints, act names, the moon line, pause and the ending. All text is DOM in view.ui; the rose is one canvas.
const TAU = Math.PI * 2, N = 24, STEP = TAU / N;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => 1 - Math.pow(1 - clamp(t), 3);
const back = t => { t = clamp(t); return 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2); };

const CSS = `
.fs{position:absolute;inset:0;pointer-events:none;user-select:none;color:#efe6d2;font-family:"Palatino Linotype","Book Antiqua",Palatino,Georgia,serif}
.fs>*{position:absolute;left:0;right:0;text-align:center;margin:0}
.fs canvas{inset:0;width:100%;height:100%}
.fs .veil{inset:0;background:#060b14;opacity:0}
.fs .ground{inset:0;opacity:0;background:linear-gradient(rgba(6,11,20,.62),rgba(6,11,20,0) 24%,rgba(6,11,20,0) 66%,rgba(6,11,20,.82))}
.fs .name{top:calc(50vh - 388*var(--u));font-size:calc(168*var(--u));line-height:1;letter-spacing:.3em;text-indent:.3em;white-space:nowrap}
.fs .name span{display:inline-block;text-indent:0}
.fs .tag{top:calc(50vh + 190*var(--u));font-size:calc(31*var(--u));font-style:italic;color:#e4dcc9;text-shadow:0 0 14px #060b14,0 0 30px #060b14}
.fs .go{font-size:calc(24*var(--u));letter-spacing:.2em;text-indent:.2em;font-variant:small-caps;color:#ffe2a0;text-shadow:0 0 12px #060b14,0 0 26px #060b14}
.fs .act{top:calc(50vh - 404*var(--u));font-size:calc(58*var(--u));letter-spacing:.42em;text-indent:.42em;font-variant:small-caps;text-shadow:0 0 24px #060b14,0 0 50px #060b14}
.fs .hint{right:auto;width:calc(420*var(--u));font-size:calc(27*var(--u));font-style:italic;color:#ffeec6;text-shadow:0 0 8px #060b14,0 0 20px #060b14,0 0 30px #060b14;opacity:0}
.fs .whisper{color:#b9f3d8}
.fs .pause{top:calc(50vh - 170*var(--u));font-size:calc(52*var(--u));letter-spacing:.36em;text-indent:.36em;font-variant:small-caps}
.fs .pause small{display:block;margin-top:calc(330*var(--u));font-size:calc(24*var(--u));letter-spacing:.1em;text-indent:.1em;font-variant:normal;font-style:italic;color:#cfc6b2}
.fs .head{top:calc(50vh - 452*var(--u));font-size:calc(50*var(--u));letter-spacing:.2em;text-indent:.2em;font-variant:small-caps;text-shadow:0 0 24px #060b14,0 0 50px #060b14}
.fs .line{top:calc(50vh + 336*var(--u));font-size:calc(34*var(--u));font-style:italic;text-shadow:0 0 12px #060b14,0 0 30px #060b14,0 0 44px #060b14}
.fs .end-go{top:calc(50vh + 438*var(--u))}
`;

let root, el = {}, cx, cv, t = 0, mode = '', modeT = 0, act = null, hints = [], ending = null, leaving = 0, leaveTo = '', actT = 9, whispers = 0, veil = 1;
let rosePower = [], taught = {}, letters = [], chimed = 0;

const add = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; d.style.opacity = 0; root.append(d); return d; };
const op = (e, v) => { const s = clamp(v).toFixed(3); if (e._o !== s) { e._o = s; e.style.opacity = s; e.style.visibility = v <= 0.002 ? 'hidden' : 'visible'; } };
const text = (e, s) => { if (e._t !== s) { e._t = s; e.textContent = s; } };
const verb = game => ({ pad: 'press A', keys: 'press enter' }[game.state.input?.device] || 'click');
const hold = game => ({ pad: 'hold RT to narrow the beam', keys: 'hold space to narrow the beam' }[game.state.input?.device] || 'hold the button to narrow the beam');

function hint(key, str, where, until, cls = '', life = 9) {
  if (taught[key]) return;
  const open = hints.filter(h => h.t < h.life);
  if (open.length && cls && key !== 'deep') return;   // a whisper never talks over a lesson
  for (const h of open) h.life = h.t;                 // one line at a time: the new one takes over
  taught[key] = 1;
  const e = add('hint ' + cls); text(e, str); hints.push({ e, where, until, life, t: -.45, o: 0 });
}

const LINES = {
  all: n => [`You looked everywhere. The sea had nowhere to hide.`],
  most: (n, e) => [`You seldom looked ${n}. It noticed.`],
  few: (n, e) => [`You never looked ${n}. It did.`],
  none: (n, e) => [`The light turned all night. ${n[0].toUpperCase() + n.slice(1)}, nobody saw it.`],
};
const HEADS = { all: 'every light came home', most: 'most came home', few: 'the sea kept its share', none: 'an empty harbour' };

function startEnding(e, game) {
  const g = Array.from(e.gaze || game.state.gaze || new Array(N).fill(0)), max = Math.max(0.001, ...g);
  rosePower = g.map(v => Math.pow(v / max, 0.6));
  let d = e.darkSector; if (d == null) d = g.indexOf(Math.min(...g));
  ending = { ...e, d, name: e.darkName || 'away' }; chimed = 0;
  text(el.head, HEADS[e.id] || HEADS.most);
  text(el.line, (LINES[e.id] || LINES.most)(ending.name, e)[0]);
}

function drawRose(game, T, fade) {
  const s = game.view.scale, r0 = 104, L = 206, d = ending.d;
  cx.save(); cx.translate(innerWidth / 2, innerHeight / 2); cx.scale(s, s); cx.globalAlpha = fade;
  // a quiet ground so the petals read over any sea
  const G = 1000, bg = cx.createRadialGradient(0, 0, 0, 0, 0, G);
  for (const [r, a] of [[0, .10], [60, .14], [104, .46], [200, .56], [330, .53], [480, .42], [650, .24], [820, .09], [G, 0]]) bg.addColorStop(r / G, `rgba(13,17,30,${a})`);
  cx.globalAlpha = fade * clamp(T / 1.6); cx.fillStyle = bg; cx.fillRect(-G, -G, G * 2, G * 2);
  cx.globalAlpha = fade * .28 * clamp(T); cx.strokeStyle = '#efe6d2'; cx.lineWidth = 1;
  cx.beginPath(); cx.arc(0, 0, r0 - 8, 0, TAU); cx.stroke();
  // petals open one after another, clockwise from the dark side
  for (let k = 0; k < N; k++) {
    const i = (d + k) % N, a = i * STEP, q = back((T - 0.7 - k * 0.075) / 0.7); if (q <= 0) continue;
    const p = rosePower[i], len = (10 + L * p) * q, w = STEP * 0.40;
    const breathe = 1 + 0.012 * Math.sin(t * 1.4 + i * 0.9);
    cx.save(); cx.rotate(a);
    const R = r0 + len * breathe, h0 = r0 * Math.tan(w) * 0.62, h1 = R * Math.tan(w) * 0.9;
    const g = cx.createLinearGradient(r0, 0, R, 0); g.addColorStop(0, 'rgba(255,214,130,.95)'); g.addColorStop(.55, 'rgba(255,226,160,.62)'); g.addColorStop(1, 'rgba(255,240,205,.30)');
    cx.globalAlpha = fade * (0.35 + 0.65 * p); cx.fillStyle = g;
    cx.beginPath(); cx.moveTo(r0, -h0); cx.bezierCurveTo(r0 + len * .5, -h1 * 1.1, R, -h1 * 1.05, R, 0); cx.bezierCurveTo(R, h1 * 1.05, r0 + len * .5, h1 * 1.1, r0, h0); cx.closePath(); cx.fill();
    cx.restore();
  }
  // the gap: a pale arc and two eyes that watch it
  const m = clamp((T - 3.1) / 0.9);
  if (m > 0) {
    const a = d * STEP, R = r0 + L + 32;
    cx.globalAlpha = fade * m * .85; cx.strokeStyle = '#a8f0cf'; cx.lineWidth = 2.2; cx.lineCap = 'round';
    cx.beginPath(); cx.arc(0, 0, R, a - STEP * 1.6 * m, a + STEP * 1.6 * m); cx.stroke();
    if (ending.id !== 'all') {
      const blink = (t % 5.2) < 0.16 ? 0.08 : 1, ex = Math.cos(a) * (R - 62), ey = Math.sin(a) * (R - 62);
      for (const sgn of [-1, 1]) {
        const x = ex + sgn * 13, gl = cx.createRadialGradient(x, ey, 0, x, ey, 17); gl.addColorStop(0, 'rgba(168,240,207,.75)'); gl.addColorStop(1, 'rgba(168,240,207,0)');
        cx.fillStyle = gl; cx.beginPath(); cx.arc(x, ey, 17, 0, TAU); cx.fill();
        cx.fillStyle = '#e6fff4'; cx.beginPath(); cx.ellipse(x, ey, 5.6, 3.4 * blink, sgn * 0.22, 0, TAU); cx.fill();
      }
    }
    cx.globalAlpha = fade * m; cx.fillStyle = '#c4f7df'; cx.font = 'italic 27px "Palatino Linotype","Book Antiqua",Palatino,Georgia,serif';
    const c = Math.cos(a), sn = Math.sin(a); cx.textAlign = c > .3 ? 'left' : c < -.3 ? 'right' : 'center'; cx.textBaseline = sn > .5 ? 'top' : sn < -.5 ? 'bottom' : 'middle';
    cx.shadowColor = '#060b14'; cx.shadowBlur = 14; if (sn > .8) { cx.textBaseline = 'middle'; cx.fillText(ending.name, c * (R - 26), sn * (R - 26)); } else cx.fillText(ending.name, c * (R + 16), sn * (R + 12)); cx.shadowBlur = 0;
  }
  // one window for each ship
  const total = Math.max(ending.total || 0, (ending.saved || 0) + (ending.lost || 0)), gap = 30, y = 402;
  for (let i = 0; i < total; i++) {
    const q = clamp((T - 3.9 - i * 0.11) / 0.3); if (!q) continue;
    const x = (i - (total - 1) / 2) * gap, on = i < (ending.saved || 0);
    cx.globalAlpha = fade * q;
    if (on) { const gl = cx.createRadialGradient(x, y, 0, x, y, 26); gl.addColorStop(0, 'rgba(255,190,100,.6)'); gl.addColorStop(1, 'rgba(255,190,100,0)'); cx.fillStyle = gl; cx.fillRect(x - 26, y - 26, 52, 52); }
    cx.beginPath(); cx.moveTo(x - 6.5, y + 11); cx.lineTo(x - 6.5, y - 4); cx.arc(x, y - 4, 6.5, Math.PI, 0); cx.lineTo(x + 6.5, y + 11); cx.closePath();
    cx.fillStyle = on ? '#ffd68a' : '#0a121d'; cx.fill(); cx.strokeStyle = on ? '#fff0cc' : '#6d7887'; cx.lineWidth = 1.4; cx.stroke();
    if (i >= chimed && on) { chimed = i + 1; game.sound?.play?.('window', { x: x * 4, gain: .5, i }); }
  }
  cx.restore();
}

function drawMoon(game, o) { // how much night is left: a small moon crossing a hairline
  const n = game.state.night; if (!n || o <= 0) return;
  const s = game.view.scale, W = 250, p = clamp(n.p ?? n.t / (n.dur || 180));
  cx.save(); cx.translate(innerWidth / 2, innerHeight / 2 - 466 * s); cx.scale(s, s); cx.globalAlpha = o * .5; cx.strokeStyle = '#efe6d2'; cx.lineWidth = 1.4;
  cx.beginPath(); cx.moveTo(-W, 14); cx.quadraticCurveTo(0, -14, W, 14); cx.stroke();
  const x = -W + 2 * W * p, y = 14 - 28 * 2 * p * (1 - p);
  cx.globalAlpha = o; const g = cx.createRadialGradient(x, y, 0, x, y, 24); g.addColorStop(0, 'rgba(239,230,210,.5)'); g.addColorStop(1, 'rgba(239,230,210,0)'); cx.fillStyle = g; cx.fillRect(x - 24, y - 24, 48, 48);
  cx.fillStyle = p > .93 ? '#ffd2a0' : '#f6f0e0'; cx.beginPath(); cx.arc(x, y, 7, 0, TAU); cx.fill();
  cx.restore();
}

export default {
  order: 90,
  init(game) {
    const host = game.view?.ui || document.body;
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    root = document.createElement('div'); root.className = 'fs'; host.append(root);
    cv = document.createElement('canvas'); root.append(cv); cx = cv.getContext('2d');
    el.shade = add('veil'); el.ground = add('ground'); root.prepend(el.ground);
    el.name = add('name'); el.name.innerHTML = [...'FENER'].map(c => `<span>${c}</span>`).join(''); letters = [...el.name.children].map(s => ({ s, v: 0 }));
    el.tag = add('tag', 'The sea remembers where you never look.');
    el.go = add('go'); el.go.style.top = 'calc(50vh + 252*var(--u))';
    el.act = add('act'); el.pause = add('pause', 'the storm waits<small></small>');
    el.head = add('head'); el.line = add('line'); el.again = add('go end-go');
    el.veil = add('veil');
    game.on('start', () => { ending = null; whispers = 0; actT = 0; text(el.act, 'dusk'); for (const h of hints) h.life = 0; });
    game.on('act', e => { const a = e?.act ?? 0; if (a > 0) { actT = 0; text(el.act, ['dusk', 'storm', 'the deep'][a] || ''); } });
    game.on('end', e => { startEnding(e?.ending || game.state.night?.ending || {}, game); });
    game.on('ship:in', ({ ship }) => {
      hint('catch', 'catch it in the light', () => ship, () => ship.lit > .5 || ship.state !== 'sail', '', 14);
    });
    game.on('ship:lit', ({ ship }) => hint('lead', 'it follows the beam. lead it home, around the rocks', () => ship, () => ship.state !== 'sail', '', 8));
    game.on('ship:home', () => { if (!taught.focus) hint('focus', hold(game), () => ({ x: 0, y: 118 }), () => game.state.input?.focus && (game.state.beam?.focus ?? 1) > .7, '', 10); });
    game.on('rock:rise', ({ rock, sector }) => {
      if (whispers > 1 || !rock) return; const k = 'w' + whispers; const a = Math.atan2(rock.y, rock.x), r = Math.min(400, Math.hypot(rock.x, rock.y));
      if (hints.some(h => h.t < h.life)) return; delete taught[k]; hint(k, whispers ? 'you still do not look here' : 'you have not looked here', () => ({ x: Math.cos(a) * r, y: Math.sin(a) * r }), () => false, 'whisper', 5); whispers++;
    });
    game.on('deep:rise', p => { if (p) { delete taught.deep; hint('deep', 'only light drives it back', () => game.state.deep?.active ? game.state.deep : p, () => (game.state.deep?.hurt || 0) > .5, 'whisper', 6); } });
  },
  update(dt, game) {
    const S = game.state, I = S.input || {}, m = S.mode || 'title', paused = game.paused; t += dt;
    if (m !== mode) { mode = m; modeT = 0; if (m === 'end' && !ending) startEnding(S.night?.ending || {}, game); } else if (!paused) modeT += dt;
    const W = Math.round(innerWidth * Math.min(2, devicePixelRatio || 1)), H = Math.round(innerHeight * Math.min(2, devicePixelRatio || 1));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cx.setTransform(W / innerWidth, 0, 0, H / innerHeight, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight);

    // curtain
    if (leaving > 0) { leaving -= dt; veil = clamp(veil + dt / 0.45); if (leaving <= 0) { game.emit(leaveTo); } }
    else veil = clamp(veil - dt / (mode === 'title' ? 1.6 : 0.8));
    op(el.veil, veil);

    // title: the letters are only as bright as your light makes them
    const title = mode === 'title' ? 1 : 0, out = mode === 'title' ? 1 : clamp(1 - modeT / 0.7);
    op(el.name, title ? clamp(modeT / 1.2) : out * (mode === 'play' ? 1 : 0));
    if (title || out > 0) letters.forEach((l, i) => {
      const x = (i - 2) * 170, hit = Math.max(game.lit ? game.lit(x, -300) : 0, 0); l.v += (hit - l.v) * clamp(dt * (hit > l.v ? 14 : 1.6));
      const v = l.v; l.s.style.color = `rgb(${120 + 135 * v | 0},${132 + 102 * v | 0},${146 + 40 * v | 0})`; l.s.style.textShadow = `0 0 ${10 + 46 * v}px rgba(255,205,120,${(0.75 * v).toFixed(2)}),0 2px 22px rgba(6,11,20,.9)`;
    });
    op(el.tag, title ? clamp((modeT - 1) / 1.2) * .9 : 0);
    text(el.go, `${verb(game)} to light the lamp`); op(el.go, title ? clamp((modeT - 1.6) / 0.8) * (.78 + .22 * Math.sin(t * 2.2)) : 0);
    if (title && I.confirm) el.want = 1;
    if (title && el.want && modeT > .3) { el.want = 0; game.emit('ui:start'); }

    // act names, the moon
    if (!paused) actT += dt; const ao = mode === 'play' ? clamp((actT - .5) / 1.1) * clamp((4.6 - actT) / 1.4) : 0; op(el.act, ao * (paused ? 0 : 1));
    el.act.style.letterSpacing = (.36 + actT * .018).toFixed(3) + 'em';
    drawMoon(game, mode === 'play' ? clamp(modeT / 3) * .8 : 0);

    // hints stay beside what they speak of
    for (const h of hints) {
      if (!paused) h.t += dt; if (h.until() || mode !== 'play') h.life = Math.min(h.life, Math.max(0, h.t));
      h.o += ((h.t > 0 && h.t < h.life ? 1 : 0) - h.o) * clamp(dt * 4); const p = h.where() || { x: 0, y: 0 }, s = game.view.scale, hw = innerWidth / 2 / s;
      const x = clamp(p.x, -hw + 220, hw - 220), y = clamp(p.y + (p.y > 360 ? -92 : 40), -430, 440);
      h.e.style.transform = `translate(${(innerWidth / 2 + (x - 210) * s).toFixed(1)}px,${(innerHeight / 2 + y * s).toFixed(1)}px)`; op(h.e, h.o * (paused ? .2 : 1));
    }
    hints = hints.filter(h => { if (h.t > h.life && h.o < .02) { h.e.remove(); return false; } return true; });

    // pause
    const po = (el.po = (el.po || 0) + ((paused ? 1 : 0) - (el.po || 0)) * clamp(dt * 9)); op(el.pause, po); op(el.shade, po * .55);
    if (paused && I.confirm) game.setPaused?.(false);
    text(el.pause.lastElementChild, I.device === 'pad' ? 'Start to go on' : 'Esc to go on  ·  M for silence');

    // ending
    if (mode === 'end' && ending) {
      const T = modeT - 1.2; if (T > 0) drawRose(game, T, 1);
      op(el.ground, T / 2); op(el.head, (T - .2) / 1.2); op(el.line, (T - 4.4) / 1.2);
      text(el.again, `${verb(game)} to light it again`); op(el.again, clamp((T - 5.6) / 1) * (.78 + .22 * Math.sin(t * 2.2)));
      if (I.confirm && T > 2.2 && !leaving) { leaveTo = 'ui:restart'; leaving = .5; }
    } else { op(el.ground, 0); op(el.head, 0); op(el.line, 0); op(el.again, 0); }
  },
};
