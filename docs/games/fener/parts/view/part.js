// The window onto the world: three layers (sea < stage < ui), one fixed camera, one shake.
// sx/sy/wx/wy work in CSS pixels (same as DOM and mouse events) and ignore the shake.
// ox/oy is the current shake in world units, for whoever draws without ctx (the sea shader).
const W = 1778, H = 1000;
export default {
  order: 5,
  init(game) {
    const mk = (tag, z, extra = '') => {
      const e = document.createElement(tag);
      e.style.cssText = `position:fixed;inset:0;width:100%;height:100%;z-index:${z};${extra}`;
      document.body.appendChild(e);
      return e;
    };
    const sea = mk('canvas', 1), stage = mk('canvas', 2, 'pointer-events:none;'), ui = mk('div', 3);
    const ctx = stage.getContext('2d');
    const v = game.view = {
      sea, stage, ctx, ui, w: 0, h: 0, dpr: 1, scale: 1, ox: 0, oy: 0, rot: 0,
      sx: x => v.w / 2 + x * v.scale, sy: y => v.h / 2 + y * v.scale,
      wx: px => (px - v.w / 2) / v.scale, wy: py => (py - v.h / 2) / v.scale,
    };
    game.state.shake = 0;
    this.fit = () => {
      v.w = innerWidth || 1; v.h = innerHeight || 1;
      v.dpr = Math.min(devicePixelRatio || 1, 2);
      v.scale = Math.min(v.w / W, v.h / H);
      stage.width = Math.round(v.w * v.dpr); stage.height = Math.round(v.h * v.dpr);
      ui.style.setProperty('--u', v.scale + 'px');
      game.emit('resize', v);
    };
    addEventListener('resize', this.fit);
    this.fit();
  },
  update(dt, game) {
    const v = game.view, s = game.state;
    if (innerWidth !== v.w || innerHeight !== v.h) this.fit();
    const k = Math.min(1, s.shake || 0), a = k * k * 16, t = game.time;
    // smooth noise, not jitter: it reads as weight
    v.ox = a * (Math.sin(t * 41.3) * .6 + Math.sin(t * 67.1 + 1.7) * .4);
    v.oy = a * (Math.sin(t * 47.9 + 4.1) * .6 + Math.sin(t * 73.7 + 2.3) * .4);
    if (!game.paused) s.shake = Math.max(0, k - dt * (0.9 + k));
    const c = v.ctx, z = v.scale * v.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none'; c.shadowBlur = 0;
    c.clearRect(0, 0, v.stage.width, v.stage.height);
    c.setTransform(z, 0, 0, z, v.stage.width / 2 + v.ox * z, v.stage.height / 2 + v.oy * z);
  },
};
