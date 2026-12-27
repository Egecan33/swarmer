// Opens the game in a browser nobody sees, plays it for a moment, and reports what happened.
// Talks to Chrome or Edge directly (DevTools protocol), so there is nothing to install.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findChrome } from './util.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEYS = { space: [' ', 'Space', 32], enter: ['Enter', 'Enter', 13], esc: ['Escape', 'Escape', 27], escape: ['Escape', 'Escape', 27], tab: ['Tab', 'Tab', 9], shift: ['Shift', 'ShiftLeft', 16], ctrl: ['Control', 'ControlLeft', 17], alt: ['Alt', 'AltLeft', 18], up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], backspace: ['Backspace', 'Backspace', 8] };
const keyOf = k => { const s = KEYS[k.toLowerCase()]; if (s) return s; const c = k[0]; return /[a-z]/i.test(c) ? [c.toLowerCase(), 'Key' + c.toUpperCase(), c.toUpperCase().charCodeAt(0)] : /\d/.test(c) ? [c, 'Digit' + c, c.charCodeAt(0)] : [c, '', c.charCodeAt(0)]; };
const PAD = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right'];

// Runs in the page before the game: counts frames and pretends a standard controller is plugged in once it is used.
const INJECT = `(()=>{const S=window.__shot={frames:0,long:0,pad:null};let l=performance.now();const f=t=>{S.frames++;const n=performance.now();if(n-l>50)S.long++;l=n;requestAnimationFrame(f)};requestAnimationFrame(f);
const real=navigator.getGamepads?.bind(navigator);navigator.getGamepads=()=>S.pad?[S.pad,null,null,null]:(real?real():[null,null,null,null]);
S.plug=()=>{if(S.pad)return;S.pad={id:'Xbox 360 Controller (XInput STANDARD GAMEPAD)',index:0,connected:true,mapping:'standard',timestamp:performance.now(),axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0})),vibrationActuator:{playEffect:async()=>'complete',reset:async()=>'complete'}};const e=new Event('gamepadconnected');e.gamepad=S.pad;window.dispatchEvent(e)};
S.btn=(i,v)=>{S.plug();S.pad.buttons[i]={pressed:v>0,touched:v>0,value:v};S.pad.timestamp=performance.now()};S.axis=(i,v)=>{S.plug();S.pad.axes[i]=v;S.pad.timestamp=performance.now()}})()`;

async function connect(url) {
  const ws = new WebSocket(url); let n = 0; const wait = new Map(), on = [];
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('browser connection failed')); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } else on.forEach(f => f(m)); };
  ws.onclose = () => { for (const w of wait.values()) w[1](new Error('the browser closed')); wait.clear(); };
  return { on: f => on.push(f), close: () => ws.close(), send: (method, params = {}, sessionId) => new Promise((ok, no) => { if (ws.readyState !== 1) return no(new Error('the browser closed')); const id = ++n; wait.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); }) };
}

/** steps: "wait 2000; key w 800; tap Space; click 640 360; move 900 300; drag 100 100 400 100; pad a; stick left 0 -1 900; eval CODE; shot NAME; strip 8 200" */
export async function shoot({ url, page = '', size = [1280, 720], out, steps = 'wait 2500', timeout = 90 }) {
  const exe = findChrome(); if (!exe) throw new Error('No Chrome or Edge found. Set SWARM_CHROME to a browser.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-shot-'));
  const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${tmp}`, `--window-size=${size.join(',')}`, '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--enable-unsafe-swiftshader', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let died = false; child.on('exit', () => { died = true; }); child.on('error', () => { died = true; });
  const R = { ok: false, file: null, files: [], errors: [], failed: [], log: [], fps: 0, title: '' };
  let cdp, timer;
  const work = async () => {
    const portFile = path.join(tmp, 'DevToolsActivePort'); let port;
    for (let i = 0; i < 200 && !port; i++) { if (died) throw new Error('The browser did not start.'); try { const t = fs.readFileSync(portFile, 'utf8').split('\n'); if (t[1]) port = t; } catch {} if (!port) await sleep(100); }
    if (!port) throw new Error('The browser did not answer.');
    cdp = await connect(`ws://127.0.0.1:${port[0].trim()}${port[1].trim()}`);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => cdp.send(m, p, sessionId);
    let loaded; const load = new Promise(r => loaded = r);
    cdp.on(m => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; R.errors.push(`${(d.exception?.description || d.text).split('\n').slice(0, 2).join(' ')} (${(d.url || '').replace(url, '')}:${(d.lineNumber ?? 0) + 1})`); }
      if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300); (m.params.type === 'error' ? R.errors : R.log).push(t); }
      if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !/favicon/.test(m.params.response.url)) R.failed.push(`${m.params.response.status} ${m.params.response.url.replace(url, '')}`);
      if (m.method === 'Page.loadEventFired') loaded();
    });
    await Promise.all([S('Page.enable'), S('Runtime.enable'), S('Network.enable')]);
    await S('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
    await S('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
    const nav = await S('Page.navigate', { url: new URL(page, url).href });
    if (nav.errorText) throw new Error(`The page did not open: ${nav.errorText}`);
    await Promise.race([load, sleep(30_000)]);
    const ev = async code => { const r = await S('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || 'eval failed'); return r.result.value; };
    const grab = async () => Buffer.from((await S('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    const save = (buf, tag) => { const f = tag ? out.replace(/\.png$/, `-${String(tag).replace(/[^\w-]+/g, '_')}.png`) : out; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); R.files.push(f); R.file = f; R.bytes = buf.length; };
    const key = async (type, k) => { const [ke, code, vk] = keyOf(k); await S('Input.dispatchKeyEvent', { type, key: ke, code, windowsVirtualKeyCode: vk, ...(type === 'keyDown' && ke.length === 1 ? { text: ke } : {}) }); };
    const mouse = (type, x, y, button = 'none', extra = {}) => S('Input.dispatchMouseEvent', { type, x: +x, y: +y, button, clickCount: type === 'mouseMoved' ? 0 : 1, ...extra });
    let at = [size[0] / 2, size[1] / 2];
    const t0 = Date.now(), f0 = await ev('__shot.frames').catch(() => 0);
    for (const raw of steps.split(';').map(s => s.trim()).filter(Boolean)) {
      const [op, ...a] = raw.split(/\s+/);
      if (op === 'wait') await sleep(Math.min(60_000, +a[0] || 500));
      else if (op === 'key') { const ks = a[0].split('+'); for (const k of ks) await key('keyDown', k); await sleep(+a[1] || 200); for (const k of ks) await key('keyUp', k); }
      else if (op === 'tap') { await key('keyDown', a[0]); await sleep(60); await key('keyUp', a[0]); }
      else if (op === 'down') await key('keyDown', a[0]);
      else if (op === 'up') await key('keyUp', a[0]);
      else if (op === 'move') { at = [a[0], a[1]]; await mouse('mouseMoved', ...at); }
      else if (op === 'click' || op === 'rclick') { const b = op === 'click' ? 'left' : 'right'; if (a.length > 1) at = [a[0], a[1]]; await mouse('mouseMoved', ...at); await mouse('mousePressed', ...at, b); await sleep(+(a[2] ?? 60)); await mouse('mouseReleased', ...at, b); }
      else if (op === 'drag') { await mouse('mouseMoved', a[0], a[1]); await mouse('mousePressed', a[0], a[1], 'left'); for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', +a[0] + (a[2] - a[0]) * i / 10, +a[1] + (a[3] - a[1]) * i / 10, 'left', { buttons: 1 }); await sleep(20); } await mouse('mouseReleased', a[2], a[3], 'left'); }
      else if (op === 'pad') { const i = PAD.indexOf(a[0]?.toLowerCase()); if (i < 0) throw new Error(`pad: one of ${PAD.join(' ')}`); await ev(`__shot.btn(${i},1)`); await sleep(+a[1] || 100); await ev(`__shot.btn(${i},0)`); }
      else if (op === 'stick') { const o = a[0] === 'right' ? 2 : 0; await ev(`__shot.axis(${o},${+a[1]});__shot.axis(${o + 1},${+a[2]})`); await sleep(+a[3] || 300); await ev(`__shot.axis(${o},0);__shot.axis(${o + 1},0)`); }
      else if (op === 'eval') R.log.push('eval: ' + JSON.stringify(await ev(raw.slice(5)))?.slice(0, 600));
      else if (op === 'shot') save(await grab(), a[0] || String(R.files.length + 1));
      else if (op === 'strip') {
        // Movement on one picture: N frames, MS apart, left to right.
        const n = Math.min(24, +a[0] || 8), ms = +a[1] || 200, frames = [];
        for (let i = 0; i < n; i++) { const t = Date.now(); frames.push((await S('Page.captureScreenshot', { format: 'jpeg', quality: 70 })).data); await sleep(Math.max(0, ms - (Date.now() - t))); }
        const cols = Math.ceil(Math.sqrt(n)), w = Math.floor(1600 / cols), h = Math.round(w * size[1] / size[0]);
        const T = await cdp.send('Target.createTarget', { url: 'about:blank' }), A = await cdp.send('Target.attachToTarget', { targetId: T.targetId, flatten: true });
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: w * cols, height: h * Math.ceil(n / cols), deviceScaleFactor: 1, mobile: false }, A.sessionId);
        await cdp.send('Runtime.evaluate', { awaitPromise: true, expression: `document.body.style.cssText='margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px);background:#000;font:16px sans-serif;color:#fff';document.body.innerHTML=${JSON.stringify(frames.map((f, i) => `<div style="position:relative;height:${h}px"><img src="data:image/jpeg;base64,${f}" style="width:100%;height:100%"><b style="position:absolute;left:6px;top:4px;text-shadow:0 0 4px #000">${i * ms} ms</b></div>`).join(''))};Promise.all([...document.images].map(i=>i.decode()))` }, A.sessionId);
        save(Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' }, A.sessionId)).data, 'base64'), 'strip');
        await cdp.send('Target.closeTarget', { targetId: T.targetId });
      } else throw new Error(`I don't know the step "${op}".`);
    }
    if (!R.files.length) save(await grab());
    const s = await ev(`({f:__shot.frames,long:__shot.long,title:document.title,heap:performance.memory?.usedJSHeapSize||0,body:(document.body?.innerText||'').trim().length,canvas:document.querySelectorAll('canvas,svg,img,video').length})`);
    R.fps = Math.round((s.f - f0) / ((Date.now() - t0) / 1000)); R.long = s.long; R.title = s.title; R.heapMB = Math.round(s.heap / 1048576);
    R.ok = !R.errors.length && (s.body > 0 || s.canvas > 0) && R.bytes > 3000;
  };
  try { await Promise.race([work(), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`gave up after ${timeout} s`)), timeout * 1000); })]); }
  catch (e) { R.errors.push('shot: ' + e.message); R.ok = false; }
  finally {
    clearTimeout(timer);
    if (cdp) { await Promise.race([cdp.send('Browser.close').catch(() => {}), sleep(1500)]); cdp.close(); }
    for (let i = 0; i < 20 && !died; i++) await sleep(50);
    if (!died) child.kill('SIGKILL');
    for (let i = 0; i < 10; i++) { try { fs.rmSync(tmp, { recursive: true, force: true }); break; } catch { await sleep(200); } }
  }
  R.errors = [...new Set(R.errors)].slice(0, 12); R.failed = [...new Set(R.failed)].slice(0, 12);
  return R;
}
