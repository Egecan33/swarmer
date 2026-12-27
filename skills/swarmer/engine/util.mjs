// Shared helpers. No npm dependencies on purpose: Node 22+ is enough.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export const MIN = 60_000;
export const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export function writeJson(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const t = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(t, JSON.stringify(v, null, 1));
  // Windows can refuse a rename for a moment while a virus scanner holds the target.
  for (let i = 0; ; i++) { try { fs.renameSync(t, f); return; } catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } }
}
export const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
export const mins = ms => { const m = Math.max(0, ms) / MIN; return m >= 90 ? `${(m / 60).toFixed(1)} h` : m >= 3 ? `${Math.round(m)} min` : `${Math.round(m * 60)} s`; };

/** Split a command line the way a shell would, for the MCP version of `team`. */
export function words(line) {
  const out = []; let cur = '', q = null, has = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && /["\\]/.test(line[i + 1] || '')) cur += line[++i]; else cur += c; }
    else if (c === '"' || (c === "'" && !cur)) { q = c; has = true; }
    else if (/\s/.test(c)) { if (cur || has) out.push(cur); cur = ''; has = false; }
    else cur += c;
  }
  if (cur || has) out.push(cur);
  return out;
}

/** argv -> { _: [positional], flag: value } */
export function flags(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    if (/^--[a-z]/.test(a)) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) o[k] = v;
      else if (argv[i + 1] !== undefined && !/^--[a-z]/.test(String(argv[i + 1]))) o[k] = argv[++i];
      else o[k] = true;
    } else o._.push(a);
  }
  return o;
}

export function findRoot(from = process.cwd()) {
  for (let d = path.resolve(from); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.swarm', 'config.json'))) return d;
    if (d === path.dirname(d)) return null;
  }
}

const which = n => { try { return execFileSync(process.platform === 'win32' ? 'where' : 'which', [n], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).filter(Boolean); } catch { return []; } };

export function findChrome() {
  if (process.env.SWARM_CHROME) return process.env.SWARM_CHROME;
  const pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const list = process.platform === 'win32'
    ? pf.flatMap(p => [`${p}\\Google\\Chrome\\Application\\chrome.exe`, `${p}\\Microsoft\\Edge\\Application\\msedge.exe`])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap(which);
  return list.find(f => fs.existsSync(f)) || null;
}

/** The unmodified Claude Code program: on PATH, or the copy the desktop app installed. */
export function findClaude() {
  if (process.env.SWARM_CLAUDE) return process.env.SWARM_CLAUDE;
  if (process.env.CLAUDE_CODE_EXECPATH && fs.existsSync(process.env.CLAUDE_CODE_EXECPATH)) return process.env.CLAUDE_CODE_EXECPATH;
  const onPath = which('claude').find(f => process.platform !== 'win32' || /\.exe$/i.test(f));
  if (onPath) return onPath;
  const base = process.platform === 'win32' ? path.join(process.env.APPDATA || '', 'Claude', 'claude-code')
    : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support/Claude/claude-code') : null;
  if (!base || !fs.existsSync(base)) return null;
  const found = [];
  const walk = (d, n) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory() && n) walk(f, n - 1); else if (/^claude(\.exe)?$/i.test(e.name)) found.push([fs.statSync(f).mtimeMs, f]);
  } };
  try { walk(base, 3); } catch {}
  return found.sort((a, b) => b[0] - a[0])[0]?.[1] || null;
}

export function freeMemMB() {
  if (process.platform === 'linux') { const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8')); if (m) return Math.round(m[1] / 1024); }
  return Math.round(os.freemem() / 1048576);
}
export const autoShots = () => Math.max(1, Math.min(12, Math.floor(os.cpus().length / 2), Math.floor(freeMemMB() / 900)));

// API list prices in USD per million tokens, December 2026: [input, 5m write, 1h write, cache read, output].
// Only for the spend meter; on a subscription nobody is billed these.
const PRICES = [
  [/fable-5/, [8, 10, 16, 0.2, 40]],
  [/opus-5/, [4, 5, 8, 0.2, 20]],
  [/sonnet-5/, [2, 2.5, 4, 0.1, 10]],
  [/haiku/, [0.1, 0.125, 0.2, 0.01, 0.5]],
];
export function usd(model, u) {
  let p = (PRICES.find(([r]) => r.test(model || '')) || PRICES[1])[1];
  const read = u.cache_read_input_tokens || 0, made = u.cache_creation_input_tokens || 0, inp = u.input_tokens || 0;
  if (/haiku/.test(model || '') && read + made + inp > 100_000) p = p.map(x => x * 5);
  const h1 = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  return (inp * p[0] + (made - h1) * p[1] + h1 * p[2] + read * p[3] + (u.output_tokens || 0) * p[4]) / 1e6;
}
