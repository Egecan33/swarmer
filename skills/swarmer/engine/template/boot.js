// Loads every parts/<name>/part.js by itself (the list, parts.json, is kept up to date by the hub),
// so a hundred people can add to the game without touching one shared file.
// A part that breaks is reported and switched off. It never takes the game down with it.
//
//   export default {
//     order: 50,                     // lower starts and updates earlier
//     async init(game) {},           // game.on / game.emit / game.state / game.parts
//     update(dt, game) {},           // seconds, never more than 0.05
//   }
const bus = new Map();
export const game = {
  state: {}, parts: {}, time: 0, paused: false,
  on(name, fn) { (bus.get(name) || bus.set(name, new Set()).get(name)).add(fn); return () => bus.get(name).delete(fn); },
  emit(name, data) { for (const fn of bus.get(name) || []) { try { fn(data, game); } catch (e) { console.error(`[event ${name}]`, e); } } },
};
window.game = game;

const strikes = new Map();
const fail = (part, where, e) => { const n = (strikes.get(part) || 0) + 1; strikes.set(part, n); if (n <= 3) console.error(`[${part.name}] ${where}: ${e?.stack || e}`); if (n === 3) part.off = true; };

const list = await fetch('parts.json').then(r => r.ok ? r.json() : []).catch(() => []);
const parts = (await Promise.all(list.map(async src => {
  const name = src.split('/').slice(1, -1).join('/');
  try { return { name, order: 50, ...(await import('./' + src)).default }; } catch (e) { console.error(`[${name}] does not load: ${e.message}`); return null; }
}))).filter(Boolean).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
for (const p of parts) { game.parts[p.name] = p; try { await p.init?.(game); } catch (e) { fail(p, 'init', e); } }
game.emit('ready');

let last = performance.now();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; game.time += dt; // the first frame can be older than `last`
  for (const p of parts) if (!p.off && p.update) { try { p.update(dt, game); } catch (e) { fail(p, 'update', e); } }
});
