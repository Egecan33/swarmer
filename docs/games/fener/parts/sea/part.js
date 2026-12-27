// The sea: one full-screen shader. Reads the state, writes nothing but its canvas.
import { vert, frag } from './shader.js';
import { makeTexture } from './noise.js';

let gl, cv, prog, U = {}, scale = 0.7, slow = 0, last = 0, settle = 0;
const rock = new Float32Array(96), rockB = new Float32Array(96), ship = new Float32Array(48), dark = new Float32Array(24);
const ring = { x: 0, y: 0, t: 9, p: 0 };
const flash = { t: 9, p: 0, x: 0 }, cur = { storm: 0.1, dawn: 0, dusk: 0 };
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

function build() {
  gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is not available');
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, vert)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray()); makeTexture(gl); U = {};
  for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(prog, i).name; U[n.replace('[0]', '')] = gl.getUniformLocation(prog, n); }
}

export default {
  order: 40,
  init(game) {
    cv = game.view?.sea;
    if (!cv) { cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'; document.body.prepend(cv); }
    build();
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
    cv.addEventListener('webglcontextrestored', () => build());
    const blow = (o, p) => { if (o) { ring.x = o.x; ring.y = o.y; ring.t = 0; ring.p = p; } };
    game.on('ship:wreck', e => blow(e?.ship, 1)); game.on('deep:rise', e => blow(e, 1)); game.on('deep:sink', e => blow(e, 0.8));
    game.on('thunder', e => { flash.t = 0; flash.p = clamp(e?.power ?? 0.8, 0.25, 1); flash.x = e?.x ?? 0; });
  },
  update(dt, game) {
    if (!gl) return;
    const now = performance.now(), real = now - last; last = now;
    if (real < 200 && now - settle > 1500) { slow = slow * 0.95 + real * 0.05; if (slow > 23 && scale > 0.5) { scale = Math.max(0.5, scale - 0.1); slow = 12; settle = now; } }
    const S = game.state, v = game.view || {}, W = v.w || innerWidth, H = v.h || innerHeight, k = Math.min(v.dpr || devicePixelRatio || 1, 1.5) * scale;
    const cw = Math.max(2, Math.round(W * k)), ch = Math.max(2, Math.round(H * k));
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    gl.viewport(0, 0, cw, ch);
    const s = 1000 / H, x0 = v.wx ? v.wx(0) : -W / 2 * s, x1 = v.wx ? v.wx(W) : W / 2 * s, y0 = v.wy ? v.wy(0) : -500, y1 = v.wy ? v.wy(H) : 500, ox = v.ox || 0, oy = v.oy || 0;
    const n = S.night || {}, b = S.beam || { angle: game.time * 0.4, half: 0.17, reach: 620, focus: 0, power: 1 }, e = 1 - Math.exp(-dt * 1.6);
    cur.storm += ((n.storm ?? 0.25) - cur.storm) * e; cur.dawn += ((n.dawn ?? 0) - cur.dawn) * e;
    const dusk = S.mode === 'play' ? clamp(1 - (n.t || 0) / 50) : S.mode === 'end' ? 0 : 0.55; cur.dusk += (dusk - cur.dusk) * e;
    if (!game.paused) ring.t += dt;
    flash.t += dt; const f = flash.t, fl = flash.p * (Math.exp(-f * 7) + (f > 0.16 ? 0.75 * Math.exp(-(f - 0.16) * 4.5) : 0));
    const rs = S.rocks || [], nr = Math.min(24, rs.length);
    for (let i = 0; i < nr; i++) {
      const r = rs[i], j = i * 4, up = r.rise ?? 1; rock[j] = r.x; rock[j + 1] = r.y; rock[j + 2] = r.r; rock[j + 3] = clamp(r.seen || 0);
      rockB[j] = up; rockB[j + 1] = ((r.seed ?? i * 0.37) * 0.6180339) % 1; rockB[j + 2] = r.risen && up < 1 ? Math.sin(clamp(up) * Math.PI) : 0;
    }
    let ns = 0; for (const q of S.ships || []) if (q.state !== 'wreck' && ns < 12) { const j = ns++ * 4; ship[j] = q.x; ship[j + 1] = q.y; ship[j + 2] = q.state === 'home' ? 0.35 : 0.8; ship[j + 3] = q.r || 12; }
    for (let i = 0; i < 24; i++) dark[i] += (((S.dark && S.dark[i]) || 0) - dark[i]) * (1 - Math.exp(-dt * 4));
    const D = S.deep || {};
    gl.uniform2f(U.uRes, cw, ch); gl.uniform4f(U.uRect, x0 - ox, y0 - oy, x1 - ox, y1 - oy); gl.uniform1f(U.uT, game.time % 3600);
    gl.uniform4f(U.uBeam, b.angle || 0, b.half || 0.17, b.reach || 620, b.power ?? 1); gl.uniform1f(U.uFocus, b.focus || 0);
    gl.uniform1f(U.uStorm, cur.storm); gl.uniform1f(U.uDawn, cur.dawn); gl.uniform1f(U.uDusk, cur.dusk); gl.uniform2f(U.uFlash, fl > 0.004 ? fl : 0, flash.x);
    gl.uniform4f(U.uRing, ring.x, ring.y, ring.t, ring.t < 4 ? ring.p * Math.exp(-ring.t * 1.1) : 0);
    gl.uniform1fv(U.uDark, dark); gl.uniform4fv(U.uRock, rock); gl.uniform4fv(U.uRockB, rockB); gl.uniform1i(U.uRocks, nr);
    gl.uniform4fv(U.uShip, ship); gl.uniform1i(U.uShips, ns); gl.uniform4f(U.uDeep, D.x || 0, D.y || 0, D.active ? D.out ?? 1 : 0, D.hurt || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  },
};
