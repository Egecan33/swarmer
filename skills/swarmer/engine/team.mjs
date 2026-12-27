// `team N ...` and `shot N ...`: thin clients for the hub.
import path from 'node:path';
import { flags, findRoot, readJson } from './util.mjs';

const root = process.env.SWARM_ROOT || findRoot(), cfg = root && readJson(path.join(root, '.swarm', 'config.json'));
if (!cfg) { console.error('No swarm project here.'); process.exit(2); }
const [mode, as, ...rest] = process.argv.slice(2);
const post = async (p, body) => {
  for (let i = 0; ; i++) {
    try { const r = await fetch(`http://127.0.0.1:${cfg.doors?.length && i < 3 ? cfg.doors[as % cfg.doors.length] : cfg.port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-swarm-token': cfg.token }, body: JSON.stringify(body) }); return await r.json(); }
    catch (e) { if (i > 4) { console.error('The hub does not answer. Wait a moment and try again.'); process.exit(3); } await new Promise(r => setTimeout(r, 400 * 2 ** i)); }
  }
};
if (!/^\d+$/.test(as || '')) { console.log(`Your agent number comes first: ${mode} 17 ${mode === 'shot' ? '--steps "wait 2000; key w 800"' : 'next'}`); process.exit(2); }

if (mode === 'team') { const r = await post('/team', { as: +as, argv: rest }); console.log(r.text); process.exit(r.error || /^NO\b/.test(r.text) ? 1 : 0); } // a NO stops "claim X && edit X"

const a = flags(rest);
if (a.help || a._[0] === 'help') {
  console.log(`shot N [--label "what I look at"] [--size 1280x720] [--page other.html] [--steps "..."]
Steps, separated by ; :  wait MS | key w MS (key w+shift MS) | tap space | down k | up k | click X Y [MS] | rclick X Y | move X Y | drag X Y X2 Y2
  pad a|b|x|y|lb|rb|lt|rt|view|menu|up|down|left|right [MS] | stick left|right X Y MS | eval JS (no ; inside) | shot NAME | strip FRAMES MS
strip puts movement on one picture. Without shot or strip you get one picture at the end.
Look at the picture with the Read tool. Take few and good ones: everybody shares the browser places.`); process.exit(0);
}
const s = await post('/slot', { as: +as }); if (s.error) { console.log(s.error); process.exit(1); }
const { shoot } = await import('./shot.mjs');
const label = a.label && a.label !== true ? String(a.label) : a._.join(' ');
const out = path.join(root, 'shots', `${String(as).padStart(4, '0')}-${Date.now().toString(36)}${label ? '-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) : ''}.png`);
const size = String(a.size || '1280x720').split('x').map(Number);
const r = await shoot({ url: s.url, page: a.page && a.page !== true ? a.page : '', size, out, steps: a.steps && a.steps !== true ? a.steps : 'wait 2500', timeout: 100 });
const u = await post('/unslot', { key: s.key, report: { as: +as, label, file: r.file ? path.relative(root, r.file).replace(/\\/g, '/') : null, fps: r.fps, errors: r.errors.length } });
console.log([r.ok ? 'OK' : 'NOT OK', r.files.map(f => 'picture: ' + f.replace(/\\/g, '/')).join('\n'), `${r.fps} fps, ${r.long ?? 0} long frames, ${r.heapMB ?? 0} MB`, r.errors.length ? 'errors:\n  ' + r.errors.join('\n  ') : 'no errors', r.failed.length ? 'missing files:\n  ' + r.failed.join('\n  ') : '', r.log.length ? 'console:\n  ' + r.log.slice(-15).join('\n  ') : '', u.mail].filter(Boolean).join('\n'));
process.exit(0);
