// The hub: one small process that every agent talks to. It owns the clock, the job board, the chat,
// the claims, the screenshot queue, the minute-by-minute snapshots and the freeze.
// Agents reach it through the `team` command, or (headless hosts) through MCP and HTTP hooks,
// which cost no extra process per message. That is what makes a thousand of them affordable.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MIN, readJson, writeJson, clip, mins, words, flags, usd } from './util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', wasm: 'application/wasm', glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', wav: 'audio/wav', ogg: 'audio/ogg', mp3: 'audio/mpeg', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', ico: 'image/x-icon' };
const BOSSES = new Set(['director', 'integrator', 'lead']);
const LEASE = 14 * MIN;          // a job goes back on the board when its agent has been silent this long
const SHOT_LEASE = 3 * MIN;

// What agents do when the board is empty. Nobody idles, and nobody pads the game either.
const LENSES = [
  'a first-time player who reads nothing: is it clear within 20 seconds what to do and why it is fun?',
  'moment-to-moment feel: input delay, hit-stop, camera, recovery times, weight',
  'does the game notice what the player does and answer it? Find three habits it ignores',
  'fairness: every death must be explainable. Record the threats as a strip and check they are readable in time',
  'the look at 1920x1080: composition, light, contrast, colour, anything that looks unfinished or like a placeholder',
  'sound by its data: is every action audible, does anything clip, does the music follow the game?',
  'performance: frame rate in the busiest moment, load time, memory after five restarts',
  'menus, pause, settings, restart, the end screens: every button, with keyboard and with a controller',
  'controller only: play from the first screen to the end without touching the keyboard',
  'break it: resize, alt-tab, pause in odd moments, mash every key, restart during a transition',
  'the whole run from the first second to the last: pacing, dead air, repetition',
  'clutter: what is on screen that does not help the player? Remove or calm it',
];

function serveFile(res, base, rel) {
  const f = path.resolve(base, '.' + path.posix.normalize('/' + rel));
  if (f !== base && !f.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
  fs.stat(f, (e, st) => {
    if (!e && st.isDirectory()) return serveFile(res, base, rel.replace(/\/?$/, '/index.html'));
    if (e) { res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store' });
    fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
  });
}
const gameServer = dir => http.createServer((q, r) => { let p = '/'; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch {} serveFile(r, dir, p); });
/** A small web server for one folder, on this computer only. */
export const serve = (dir, port = 0) => new Promise((ok, no) => { const s = gameServer(path.resolve(dir)).once('error', no); s.listen(port, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/`)); });

export class Hub {
  constructor(root) {
    this.root = path.resolve(root);
    this.dir = path.join(this.root, '.swarm');
    this.game = path.join(this.root, 'game');
    this.cfg = readJson(path.join(this.dir, 'config.json'));
    if (!this.cfg) throw new Error(`No swarm project in ${this.root}`);
    this.stateFile = path.join(this.dir, `sprint-${this.cfg.sprint}.json`);
    this.S = readJson(this.stateFile) || {
      sprint: this.cfg.sprint, startedAt: 0, endsAt: 0, frozenAt: 0, people: {}, teams: {}, jobs: [], claims: {}, tools: {},
      chat: [], news: [], shots: [], shotCount: 0, says: 0, snaps: [], green: null, main: null, spend: { usd: 0, out: 0 }, landing: false, release: null,
    };
    this.box = new Map();        // id -> undelivered messages
    this.waiters = new Set();    // agents waiting for a job
    this.slots = new Map();      // running screenshots
    this.queue = [];             // waiting screenshots
    this.byHook = new Map();     // Claude Code's agent_id -> our number
    this.tail = new Map();       // transcript file -> { pos, ids }
    this.git = Promise.resolve();
    this.log = fs.createWriteStream(path.join(this.dir, 'events.jsonl'), { flags: 'a' });
    this.timers = [];
  }

  // ---------- clock ----------
  get N() { return this.cfg.agents; }
  now() { return Date.now(); }
  left() { return this.S.endsAt ? this.S.endsAt - this.now() : this.cfg.minutes * MIN; }
  phase() {
    const S = this.S;
    if (S.frozenAt) return 'frozen';
    if (!S.startedAt) return 'waiting';
    if (this.left() <= 0) return 'frozen';
    if (S.landing) return 'land';
    const f = (this.now() - S.startedAt) / (S.endsAt - S.startedAt);
    return f < 0.08 ? 'organize' : f < 0.72 ? 'build' : f < 0.92 ? 'polish' : 'land';
  }
  start() {
    if (this.S.startedAt) return;
    this.S.startedAt = this.now();
    this.S.endsAt = this.S.startedAt + this.cfg.minutes * MIN;
    this.addJob({ key: 'direction', title: 'Direct the game: pitch, contracts, teams', kind: 'direct', prio: 0, team: 'direction', detail: this.cfg.sprint > 1 ? 'Read notes/, look at the current game with `shot`, and read the player feedback in notes/BRIEF.md first. The feedback decides what this sprint is about. Then follow the "If you are the director" part of your instructions.' : 'Follow the "If you are the director" part of your instructions.' });
    this.event('start', { agents: this.N, minutes: this.cfg.minutes });
  }

  // ---------- people ----------
  person(id) {
    id = Number(id);
    if (!Number.isInteger(id) || id < 1 || id > this.N) throw new Error(`Agent numbers here run from 1 to ${this.N}.`);
    let p = this.S.people[id];
    if (!p) {
      p = this.S.people[id] = { id, role: 'maker', team: null, job: null, done: 0, joined: this.now(), seen: this.now(), out: false };
      this.box.set(id, this.S.news.slice(-3));
      this.start();
      this.event('join', { id });
    }
    p.seen = this.now();
    if (p.out && !this.S.frozenAt) p.out = false;
    return p;
  }
  active() { return Object.values(this.S.people).filter(p => !p.out); }
  unstarted() { return this.N - Object.keys(this.S.people).length; }

  // ---------- jobs ----------
  addJob(j, by = 0) {
    const S = this.S;
    if (!j || !j.title) throw new Error('A job needs a title.');
    const key = j.key ? String(j.key) : null;
    if (key && S.jobs.some(x => x.key === key && x.status !== 'cut')) return null;
    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (S.jobs.some(x => (x.status === 'todo' || x.status === 'doing') && norm(x.title) === norm(j.title))) return null;
    const job = {
      id: S.jobs.length + 1, key, title: clip(j.title, 140), detail: clip(j.detail || '', 1600), team: j.team || S.people[by]?.team || null,
      kind: ['feature', 'polish', 'bug', 'test', 'core', 'lead', 'direct'].includes(j.kind) ? j.kind : 'feature',
      prio: Math.max(0, Math.min(4, Number(j.prio ?? 2) || 0)), files: (Array.isArray(j.files) ? j.files : j.files ? [j.files] : []).map(f => this.rel(f)).slice(0, 12),
      needs: (Array.isArray(j.needs) ? j.needs : j.needs ? [j.needs] : []).map(String), status: 'todo', by: null, from: by, at: this.now(),
    };
    S.jobs.push(job);
    return job;
  }
  ready(j) { return j.needs.every(n => { const d = this.S.jobs.find(x => x.key === n || String(x.id) === n); return !d || d.status === 'done' || d.status === 'cut'; }); }
  fits(j, ph) {
    if (ph === 'land') return j.kind === 'bug' ? j.prio <= 1 : j.kind === 'direct' || j.kind === 'core';
    if (ph === 'polish') return j.kind !== 'feature' && j.kind !== 'lead';
    return true;
  }
  give(p, job) {
    job.status = 'doing'; job.by = p.id; job.since = this.now();
    p.job = job.id; if (job.team) p.team = job.team;
    if (job.kind === 'direct') p.role = 'director';
    if (job.kind === 'lead') { p.role = 'lead'; const t = this.S.teams[job.team]; if (t) t.lead = p.id; }
    if (job.key === 'integrator') { p.role = 'integrator'; this.S.main = p.id; }
    const taken = [];
    for (const f of job.files) { const c = this.conflict(f, p.id); if (c) taken.push(`${f} (agent ${c.by})`); else this.S.claims[f] = { by: p.id, note: job.title, at: this.now(), job: job.id }; }
    this.event('job', { id: p.id, job: job.id, title: job.title });
    return this.card(job, taken);
  }
  card(job, taken = []) {
    const S = this.S, lead = S.teams[job.team]?.lead;
    return [`JOB ${job.id} [${job.kind}]${job.team ? ` team ${job.team}` : ''}${lead ? `, lead: agent ${lead}` : ''}`, job.title, job.detail,
      job.files.length ? `Files that are yours now: ${job.files.filter(f => S.claims[f]?.by === job.by).join(', ') || 'none'}` : 'Claim the files you will write before you write them.',
      taken.length ? `Already somebody else's, talk to them: ${taken.join(', ')}` : '',
      `When it is in the game and you have seen it work: team ${job.by} done "what changed"`].filter(Boolean).join('\n');
  }
  next(p) {
    const S = this.S, ph = this.phase();
    if (ph === 'frozen') { p.out = true; return { stop: true, text: 'TIME IS UP. The folder is frozen. Return status "time_up" now.' }; }
    if (p.job) return { text: 'You still have this one:\n' + this.card(S.jobs[p.job - 1]) };
    // More agents than places: hand the place to a fresh one, unless this agent carries a role.
    if (p.done >= this.cfg.quota && !BOSSES.has(p.role) && this.unstarted() > 0) {
      p.out = true; return { stop: true, text: 'Good work, that was your part. A fresh agent takes your place. Return status "retired" now.' };
    }
    // With a cheaper model for the many, the few deciding jobs wait a while for an agent on the strong one.
    const mine = j => !this.cfg.workerModel || p.id <= this.cfg.heads || !(j.kind === 'direct' || j.kind === 'lead' || j.key === 'integrator') || this.now() - j.at > 4 * MIN;
    const open = S.jobs.filter(j => j.status === 'todo' && this.fits(j, ph) && this.ready(j) && mine(j));
    const boss = BOSSES.has(p.role);
    const rank = j => j.prio * 10 + (j.kind === 'direct' ? -100 : j.key === 'integrator' ? -90 : j.kind === 'core' ? -60 : j.kind === 'lead' ? -50 : j.kind === 'bug' ? -8 : 0) + (p.team && j.team === p.team ? -9 : 0) + (boss && j.kind === 'lead' ? 500 : 0);
    open.sort((a, b) => rank(a) - rank(b) || a.id - b.id);
    if (open[0]) return { text: this.give(p, open[0]) };
    const planning = S.jobs.some(j => (j.kind === 'direct' || j.kind === 'lead') && (j.status === 'todo' || (j.status === 'doing' && this.now() - j.since < 6 * MIN)));
    if (ph === 'organize' || (planning && ph === 'build')) return { wait: true };
    const extra = this.spare(ph);
    if (!extra) { p.out = true; return { stop: true, text: 'Nothing is left that needs you. Return status "time_up" now.' }; }
    return { text: this.give(p, extra) };
  }
  spare(ph) {
    const S = this.S;
    // Critics need the browser, and there are only so many places. The others go over what is there a second time.
    if (S.jobs.filter(j => j.critic && j.status === 'doing').length >= this.cfg.shots * 4) {
      if (ph === 'land') return null;
      const old = S.jobs.find(j => j.status === 'done' && !j.again && ['core', 'feature', 'polish'].includes(j.kind) && !j.second);
      if (old) {
        old.again = true;
        const j = this.addJob({ title: `Second look: ${clip(old.title, 110)}`, detail: `Agent ${old.by} made this (job ${old.id}): ${old.note || old.title}\nLook at the code and at the newest pictures of it (team N shots). Make it clearly better or clearly simpler. Do not add to it. If it is good already, say so and finish.`, kind: 'polish', prio: 3, team: old.team, files: old.files.filter(f => !this.conflict(f, 0)) });
        if (j) { j.second = true; return j; }
      }
    }
    S.spare = (S.spare || 0) + 1;
    const lens = LENSES[(S.spare - 1) % LENSES.length];
    const how = ph === 'land'
      ? 'Do not add anything now. Report only real breakage with `team N bug "title" "how to reproduce"`, and fix it if it is small and nobody holds the file.'
      : 'Play it with `shot`. Fix the worst thing you find yourself if the file is free, and put the rest on the board: `team N job "title" --kind polish|bug --team T --files a,b --detail "..."`. Few and good beats many.';
    const job = this.addJob({ title: `Critic round ${S.spare}: ${clip(lens, 90)}`, detail: `Play the game as it is right now and judge one thing only: ${lens}\n${how}`, kind: ph === 'land' ? 'core' : 'test', prio: 3, team: null });
    job.critic = true; return job;
  }
  finish(p, status, note) {
    const job = p.job && this.S.jobs[p.job - 1];
    if (!job) return null;
    job.status = status; job.note = clip(note, 300); job.ended = this.now();
    if (status === 'done') p.done++;
    p.job = null;
    for (const [f, c] of Object.entries(this.S.claims)) if (c.by === p.id && c.job === job.id) delete this.S.claims[f];
    this.event(status === 'done' ? 'done' : 'back', { id: p.id, job: job.id, title: job.title, note: job.note });
    this.wake();
    return job;
  }
  wake() { for (const w of [...this.waiters]) w(); }

  // ---------- claims ----------
  rel(f) {
    let s = String(f).replace(/\\/g, '/').trim();
    const r = this.root.replace(/\\/g, '/');
    s = s.replace(/^\/([a-zA-Z])\//, '$1:/');
    if (s.toLowerCase().startsWith(r.toLowerCase() + '/')) s = s.slice(r.length + 1);
    return path.posix.normalize(s).replace(/^\.\//, '').replace(/\/$/, '');
  }
  conflict(thing, id) {
    const a = thing.toLowerCase();
    for (const [k, c] of Object.entries(this.S.claims)) {
      if (c.by === id || this.S.people[c.by]?.out) continue;
      const b = k.toLowerCase();
      if (a === b || a.startsWith(b + '/')) return { ...c, thing: k };
    }
    return null;
  }

  // ---------- talk ----------
  say(from, to, text) {
    const S = this.S, p = S.people[from], msg = { from, to: to.join(' '), text: clip(text, 700), at: this.now() };
    const ids = new Set(); let note = '';
    if (!to.length) to = [p?.team && S.teams[p.team] ? '@' + p.team : '@leads'];
    for (let t of to) {
      t = t.replace(/^@/, '').toLowerCase();
      if (/^\d+$/.test(t)) ids.add(+t);
      else if (t === 'all' || t === 'everyone') {
        if (from && !BOSSES.has(p?.role) && this.N > 12) {
          const lead = S.teams[p?.team]?.lead || this.director();
          if (lead) ids.add(lead);
          note = ` Only the director, the integrator and leads can message all ${this.N}; I gave it to agent ${lead ?? '?'} instead.`;
        } else { this.active().forEach(x => ids.add(x.id)); S.news.push({ ...msg, all: true }); S.news = S.news.slice(-30); }
      }
      else if (t === 'leads') { this.active().filter(x => BOSSES.has(x.role)).forEach(x => ids.add(x.id)); }
      else if (t === 'director') ids.add(this.director());
      else if (t === 'integrator') ids.add(S.main || this.director());
      else {
        const name = Object.keys(S.teams).find(k => k.toLowerCase() === t);
        if (!name) { note += ` There is no team or person called ${t}.`; continue; }
        this.active().filter(x => x.team === name).forEach(x => ids.add(x.id));
      }
    }
    ids.delete(from); ids.delete(undefined); ids.delete(null);
    let n = 0;
    for (const id of ids) { if (!S.people[id] || S.people[id].out) continue; this.put(id, msg); n++; }
    S.says++; S.chat.push({ ...msg, n }); S.chat = S.chat.slice(-400);
    this.event('say', { ...msg, n });
    return `Sent to ${n}.${note}`;
  }
  put(id, m) {
    const b = this.box.get(id) || []; b.push(m);
    // A slow reader loses old team chatter first, never something said to it by number.
    while (b.length > 40) { const i = b.findIndex(x => !new RegExp(`@?\\b${id}\\b`).test(x.to)); b.splice(Math.max(0, i), 1); }
    this.box.set(id, b);
  }
  director() { return Object.values(this.S.people).find(p => p.role === 'director')?.id; }
  mail(id) {
    const b = this.box.get(Number(id)); if (!b?.length) return '';
    let size = 0, n = 0;
    while (n < b.length && n < 12 && size < 2600) size += b[n++].text.length;
    const got = b.splice(0, n);
    return `--- new messages ---\n${got.map(m => `[${m.from ? 'agent ' + m.from : 'hub'}${m.all ? ' to all' : ''}] ${m.text}`).join('\n')}${b.length ? `\n(${b.length} more: team ${id} inbox)` : ''}`;
  }
  clockLine() {
    const ph = this.phase();
    const tip = { waiting: '', organize: 'get organized', build: 'build', polish: 'POLISH: no new features, make what is there excellent', land: 'LANDING: only fix what is broken, keep it playable', frozen: 'frozen' }[ph];
    return `[${mins(this.left())} left, ${tip}]`;
  }

  // ---------- the `team` command ----------
  async command(as, argv) {
    const p = this.person(as), S = this.S, id = p.id;
    const [cmd = 'help', ...rest] = argv.map(String);
    const a = flags(rest), text = a._.join(' ');
    let out = '';
    switch (cmd) {
      case 'next': {
        let r = this.next(p);
        const until = this.now() + (this.cfg.wait ?? 90_000);
        while (r.wait && this.now() < until) {
          await new Promise(ok => { const w = () => { clearTimeout(t); this.waiters.delete(w); ok(); }; const t = setTimeout(w, Math.min(until - this.now(), 5000 + Math.random() * 3000)); this.waiters.add(w); });
          p.seen = this.now(); r = this.next(p);
        }
        out = r.wait ? 'The plan is still being written. Run `team ' + id + ' next` again.' : r.text;
        if (r.stop) return { text: out, stop: true };
        break;
      }
      case 'done': { const j = this.finish(p, 'done', text); out = j ? `Job ${j.id} is done. Now: team ${id} next` : 'You have no job. Run: team ' + id + ' next'; break; }
      case 'drop': { const j = this.finish(p, 'todo', text); if (j) { j.by = null; j.detail += `\nNote from agent ${id}, who gave it back: ${clip(text, 300)}`; } out = j ? `Job ${j.id} is back on the board. Now: team ${id} next` : 'You have no job.'; break; }
      case 'say': { const to = []; while (a._[0]?.startsWith('@')) to.push(...a._.shift().split(',').filter(Boolean)); if (!a._.length) throw new Error('Say what? team N say @audio "text"'); out = this.say(id, to, a._.join(' ')); break; }
      case 'inbox': out = this.mail(id) || 'Nothing new.'; return { text: out };
      case 'claim': {
        const f = this.rel(a._[0] || ''); if (!a._[0]) throw new Error('Claim what?');
        const c = this.conflict(f, id);
        if (c) { out = `NO: ${c.thing} belongs to agent ${c.by} (${c.note}). Ask them: team ${id} say @${c.by} "..."`; break; }
        S.claims[f] = { by: id, note: clip(a._.slice(1).join(' ') || S.jobs[p.job - 1]?.title || '', 120), at: this.now(), job: a.keep ? null : p.job };
        out = `${f} is yours${a.keep ? ' until you free it' : ' until your job is done'}.`; break;
      }
      case 'free': { const f = this.rel(a._[0] || ''); if (S.claims[f]?.by === id) delete S.claims[f]; out = `${f} is free.`; break; }
      case 'job': case 'bug': {
        const [title, ...d] = a._;
        const j = this.addJob({ title, detail: a.detail || d.join(' '), kind: cmd === 'bug' ? 'bug' : a.kind, prio: a.prio ?? (cmd === 'bug' ? 1 : 2), team: a.team, files: a.files && a.files !== true ? a.files.split(',') : [], needs: a.needs && a.needs !== true ? a.needs.split(',') : [], key: a.key }, id);
        out = j ? `Job ${j.id} is on the board.` : 'That is already on the board.'; this.wake(); break;
      }
      case 'jobs': {
        const list = this.file(a._[0]); if (!Array.isArray(list)) throw new Error('The file must hold a JSON array of jobs.');
        let n = 0, bad = []; list.slice(0, 400).forEach((j, i) => { try { if (this.addJob({ ...j, team: j.team || a.team }, id)) n++; } catch (e) { bad.push(`#${i + 1}: ${e.message}`); } });
        out = `${n} of ${list.length} jobs are on the board.${bad.length ? ' Skipped ' + bad.slice(0, 5).join('; ') : ''}`; this.wake(); break;
      }
      case 'teams': {
        if (!BOSSES.has(p.role) && this.N > 1) throw new Error('Only the director sets up teams.');
        const list = this.file(a._[0]); if (!Array.isArray(list)) throw new Error('The file must hold a JSON array: [{"name","mission","folder","jobs"}]');
        let n = 0; for (const t of list) {
          const name = String(t.name || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 24);
          if (!name || /^(all|leads|everyone|director|integrator|\d+)$/.test(name) || S.teams[name]) continue;
          const want = Math.max(2, Number(t.jobs) || Math.ceil(this.N * 1.2 / list.length));
          S.teams[name] = { name, mission: clip(t.mission, 600), folder: t.folder || '', lead: null }; n++;
          this.addJob({ key: 'lead-' + name, kind: 'lead', prio: 0, team: name, title: `Lead team ${name}`, detail: `Mission: ${clip(t.mission, 600)}\nFolder: ${t.folder || 'agree with the director'}\nWithin four minutes write about ${want} jobs for your team as a JSON file and post them (see "If you are a lead"). Post the first few at once, people are waiting. Then finish this job, stay the lead, and take jobs from your own team.` });
        }
        out = `${n} teams are set up, their leads are being called.`; this.wake(); break;
      }
      case 'who': {
        const c = Object.entries(S.claims).filter(([k]) => !text || k.includes(text));
        out = `${Object.values(S.teams).map(t => `${t.name}: lead agent ${t.lead ?? '-'}, ${this.active().filter(x => x.team === t.name).length} here`).join('\n') || 'No teams yet.'}\nIntegrator: agent ${S.main ?? '-'}\nClaims${text ? ' with ' + text : ''} (${c.length}):\n${c.slice(0, 60).map(([k, v]) => `${k} -> ${v.by} ${v.note}`).join('\n')}`; break;
      }
      case 'board': {
        const team = a._[0] || p.team, l = S.jobs.filter(j => (!team || team === 'all' || j.team === team) && j.status !== 'cut');
        const c = s => l.filter(j => j.status === s).length;
        out = `${team || 'all'}: ${c('todo')} open, ${c('doing')} in work, ${c('done')} done\n${l.filter(j => j.status !== 'done').slice(0, 50).map(j => `${j.id} ${j.status === 'doing' ? 'agent ' + j.by : 'open'} p${j.prio} [${j.kind}] ${j.title}`).join('\n')}`; break;
      }
      case 'cut': { const j = S.jobs[+a._[0] - 1]; if (!j || !BOSSES.has(p.role)) throw new Error('Leads can cut an open job by its number.'); if (j.status === 'todo') j.status = 'cut'; out = `Job ${j.id}: ${j.status}`; break; }
      case 'time': out = `${this.clockLine()} ${this.phase()}; the game ${S.snaps.at(-1)?.ok === false ? 'is BROKEN right now: ' + S.snaps.at(-1).error : 'runs'}.`; break;
      case 'tool': out = this.tool(p, a); break;
      case 'tools': out = Object.values(S.tools).map(t => `${t.name}: ${t.status}${t.how ? ' | ' + t.how : ''}${t.why ? ' | ' + t.why : ''}`).join('\n') || 'No shared tools yet.'; break;
      case 'shots': out = S.shots.filter(s => !text || (s.label || '').includes(text)).slice(-15).map(s => `${s.file} agent ${s.as} ${s.label || ''} ${s.fps ? s.fps + ' fps' : ''} ${s.errors ? s.errors + ' errors' : ''}`).join('\n') || 'None yet.'; break;
      default: out = HELP.replaceAll('N ', id + ' ');
    }
    const m = this.mail(id);
    return { text: `${out}\n${this.clockLine()}${m ? '\n' + m : ''}` };
  }
  file(f) {
    const abs = path.resolve(this.root, this.rel(f || ''));
    if (!abs.startsWith(this.root + path.sep)) throw new Error('That file is outside the project.');
    try { return JSON.parse(fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`Cannot read ${f}: ${e.message}`); }
  }

  // ---------- free tools, only when they pay off in time ----------
  tool(p, a) {
    const S = this.S, [verb, rawName, ...more] = a._;
    const name = String(rawName || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 40), t = S.tools[name];
    if (!name) throw new Error('team N tool want|ready|fail NAME');
    if (verb === 'want') {
      if (t?.status === 'ready') return `${name} is already here: ${t.how}`;
      if (t?.status === 'fetching') return `Agent ${t.by} is getting ${name} already. You will be told when it is ready.`;
      if (t?.status === 'no') return `No: ${t.why}`;
      const mb = Number(a.mb), inst = Number(a.install), use = Number(a.use);
      if (!(mb >= 0 && inst >= 0 && use > 0)) throw new Error('Give honest numbers: --mb <download size> --install <minutes> --use <minutes until its result is in the game>');
      const down = mb * 8 / (this.cfg.mbps || 40) / 60, total = down + inst + use;
      const room = Math.max(0, (S.startedAt + (S.endsAt - S.startedAt) * 0.85 - this.now()) / MIN);
      let free = Infinity; try { const s = fs.statfsSync(this.root); free = s.bavail * s.bsize / 1048576; } catch {}
      const sum = `download ${down.toFixed(1)} + install ${inst} + use ${use} = ${total.toFixed(1)} min, and ${room.toFixed(0)} min are usable`;
      if (total > room * 0.6) return `NO: ${sum}. Too tight. Make it in code instead.`;
      if (mb * 3 + 5000 > free) return `NO: not enough free disk (${Math.round(free / 1024)} GB). Make it in code instead.`;
      S.tools[name] = { name, status: 'fetching', by: p.id, mb, at: this.now() };
      this.event('tool', { id: p.id, name, status: 'fetching' });
      return `YES: ${sum}. You fetch it for everyone, into tools/${name}. Official source only, free to use, no account, no admin rights, nothing added to the system. Note source and licence in notes/TOOLS.md. Then: team ${p.id} tool ready ${name} "exact command to use it". If it is not running after ${Math.ceil((down + inst) * 1.5)} min, stop: team ${p.id} tool fail ${name} "why"`;
    }
    if (verb === 'ready' || verb === 'fail') {
      if (!t || (t.by !== p.id && !BOSSES.has(p.role))) throw new Error('That is not your tool to report on.');
      t.status = verb === 'ready' ? 'ready' : 'no';
      if (verb === 'ready') { t.how = clip(more.join(' '), 300); this.active().forEach(x => x.id !== p.id && this.put(x.id, { from: 0, to: '', text: `Tool ready for everyone: ${name}. ${t.how}`, at: this.now() })); }
      else t.why = clip(more.join(' ') || 'it did not work', 200);
      this.event('tool', { id: p.id, name, status: t.status });
      return 'Noted.';
    }
    throw new Error('team N tool want|ready|fail NAME');
  }

  // ---------- screenshot queue ----------
  slot(as) {
    this.writeParts();
    return new Promise(ok => { this.queue.push({ as, ok, at: this.now() }); this.pump(); });
  }
  pump() {
    for (const [k, s] of this.slots) if (this.now() - s.at > SHOT_LEASE) this.slots.delete(k);
    while (this.slots.size < this.cfg.shots && this.queue.length) {
      const q = this.queue.shift(); if (q.gone) continue;
      const key = crypto.randomUUID(); this.slots.set(key, { as: q.as, at: this.now() }); q.ok({ key, url: this.gameUrl, waited: this.now() - q.at });
    }
  }
  unslot(key, r) {
    this.slots.delete(key); this.pump();
    if (r) { this.S.shotCount++; this.S.shots.push({ ...r, at: this.now() }); this.S.shots = this.S.shots.slice(-300); this.event('shot', r); }
  }

  // ---------- parts, snapshots, health ----------
  /** Every game/parts/<name>/part.js joins the game by itself, so no shared file has to be edited. */
  writeParts() {
    const dir = path.join(this.game, 'parts'), out = [];
    if (this.S.frozenAt || !fs.existsSync(dir)) return;
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) walk(path.join(d, e.name)); else if (e.name === 'part.js') out.push(path.relative(this.game, path.join(d, e.name)).replace(/\\/g, '/')); };
    try { walk(dir); } catch { return; }
    const s = JSON.stringify(out.sort(), null, 1), f = path.join(this.game, 'parts.json');
    let old = ''; try { old = fs.readFileSync(f, 'utf8'); } catch {}
    if (old !== s) fs.writeFileSync(f, s);
  }
  run(args, env, cwd = this.root) {
    const base = ['--git-dir', path.join(this.dir, 'git'), '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true', '-c', 'gc.auto=0', '-c', 'user.name=swarm', '-c', 'user.email=swarm@localhost'];
    return new Promise((ok, no) => execFile('git', [...base, ...args], { cwd, maxBuffer: 1 << 26, windowsHide: true, env: { ...process.env, ...env } }, (e, o, er) => e ? no(new Error(er || e.message)) : ok(o.trim())));
  }
  snapshot(label = '') {
    return this.git = this.git.catch(() => {}).then(async () => {
      this.writeParts();
      if (!fs.existsSync(path.join(this.dir, 'git'))) await this.run(['init', '-q']);
      const W = ['--work-tree', this.game], g = a => this.run([...W, ...a], {}, this.game);
      // -f: a game's own .gitignore must not decide what gets released. A file being written right now is picked up a minute later.
      await g(['add', '-A', '-f', '.']).catch(() => g(['add', '-A', '-f', '--ignore-errors', '.']).catch(() => {}));
      const last = this.S.snaps.at(-1);
      const tree = await g(['write-tree']);
      if (last?.tree === tree) return last;
      await g(['commit', '-q', '--allow-empty', '-m', label || `sprint ${this.S.sprint} ${new Date().toISOString()}`]);
      const snap = { sha: await this.run(['rev-parse', 'HEAD']), tree, at: this.now(), ok: null };
      this.S.snaps.push(snap); this.S.snaps = this.S.snaps.slice(-2000);
      return snap;
    });
  }
  /** Opens the game the way a player would. The last version that passes is what the freeze can fall back on. */
  async health() {
    if (this.checking || !fs.existsSync(path.join(this.game, 'index.html'))) return null;
    this.checking = true;
    try {
      const snap = await this.snapshot(), was = this.S.snaps.findLast(s => s.ok !== null)?.ok;
      const { shoot } = await import('./shot.mjs');
      const s = await this.slot(0); let r;
      try { r = await shoot({ url: this.gameUrl, size: [1280, 720], out: path.join(this.root, 'shots', `health-${Date.now()}.png`), steps: 'wait 3500', timeout: 45 }); } catch (e) { r = { ok: false, errors: [e.message] }; }
      this.unslot(s.key, r.file ? { as: 0, file: this.rel(r.file), label: 'health check', fps: r.fps, errors: r.errors.length } : null);
      snap.ok = r.ok; snap.error = clip(r.errors?.[0] || (r.ok ? '' : 'nothing on screen'), 240); snap.fps = r.fps;
      if (r.ok) this.S.green = snap.sha;
      if (!r.ok && was !== false) {
        this.addJob({ title: 'The game does not start: ' + clip(snap.error, 90), detail: `The health check found: ${snap.error}\nFind the change that did it and fix it, or ask its owner. Everything else waits for this.`, kind: 'bug', prio: 0 });
        this.say(0, ['@leads'], `The game does not start right now: ${snap.error}`);
        this.wake();
      }
      this.event('health', { ok: r.ok, error: snap.error, fps: r.fps });
      return r;
    } finally { this.checking = false; }
  }
  async freeze() {
    if (this.S.frozenAt || this.freezing) return this.S.release; this.freezing = true;
    const S = this.S; let snap = await this.snapshot(`sprint ${S.sprint} final`).catch(() => null);
    S.frozenAt = this.now(); this.wake();
    while (this.checking) await new Promise(r => setTimeout(r, 300));
    await this.health().catch(() => {});
    snap = S.snaps.at(-1) || snap;
    const sha = snap?.ok === false && S.green ? S.green : snap?.sha;
    if (sha) {
      const name = `sprint-${String(S.sprint).padStart(2, '0')}`, dir = path.join(this.root, 'releases', name);
      fs.mkdirSync(dir, { recursive: true });
      await this.run(['--work-tree', dir, 'checkout', '-f', sha, '--', '.'], { GIT_INDEX_FILE: path.join(this.dir, 'release.index') }, dir);
      await this.run(['tag', '-f', name, sha]);
      S.release = { dir, sha, fallback: sha !== snap.sha, ok: snap.ok !== false || sha !== snap.sha };
      if (S.release.fallback) await this.run(['--work-tree', this.game, 'checkout', '-f', sha, '--', '.'], {}, this.game); // the next sprint starts from what works
    }
    // Agents that were in the middle of writing may still finish that one step. The next sprint must not start from it.
    if (sha) this.timers.push(setTimeout(() => this.run(['--work-tree', this.game, 'checkout', '-f', sha, '--', '.'], {}, this.game).catch(() => {}), 90_000));
    this.event('freeze', S.release || {}); this.save(); this.freezing = false;
    return S.release;
  }

  // ---------- spend meter: reads the token counts Claude Code itself writes down ----------
  meter() {
    const seen = d => { let r = []; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) r = r.concat(seen(f)); else if (/\.jsonl$/.test(e.name) && e.name !== 'journal.jsonl') r.push(f); } } catch {} return r; };
    for (const f of (this.cfg.transcripts || []).flatMap(d => seen(d))) {
      const t = this.tail.get(f) || { pos: 0, ids: new Map(), rest: '' }; this.tail.set(f, t);
      let size; try { size = fs.statSync(f).size; } catch { continue; }
      if (size <= t.pos) continue;
      const len = Math.min(size - t.pos, 1 << 25), buf = Buffer.alloc(len), fd = fs.openSync(f, 'r'); fs.readSync(fd, buf, 0, len, t.pos); fs.closeSync(fd); t.pos += len;
      const lines = (t.rest + buf.toString('utf8')).split('\n'); t.rest = lines.pop();
      for (const l of lines) { if (!l.includes('"usage"')) continue; try { const m = JSON.parse(l).message; if (m?.id && m.usage) t.ids.set(m.id, [usd(m.model, m.usage), m.usage.output_tokens || 0]); } catch {} }
    }
    let u = 0, o = 0; for (const t of this.tail.values()) for (const [a, b] of t.ids.values()) { u += a; o += b; }
    this.S.spend = { usd: u, out: o };
    if (this.cfg.maxUsd && u >= this.cfg.maxUsd && !this.S.landing && !this.S.frozenAt && this.S.startedAt) this.land(3, `the spending limit of $${this.cfg.maxUsd} is reached`);
  }
  land(minutes, why) {
    this.S.landing = true; this.S.endsAt = Math.min(this.S.endsAt, this.now() + minutes * MIN);
    this.say(0, ['@all'], `Landing now, ${minutes} minutes left: ${why}. Finish what you hold, keep the game playable, add nothing.`); this.wake();
  }

  tick() {
    const S = this.S, n = this.now(); this.pump(); if (!S.startedAt || S.frozenAt) return;
    const ph = this.phase();
    if (this.left() <= 0) { this.freeze(); return; }
    if (this.lastPhase && ph !== this.lastPhase) {
      if (ph === 'polish') { let c = 0; for (const j of S.jobs) if (j.status === 'todo' && (j.kind === 'feature' || j.kind === 'lead')) { j.status = 'cut'; c++; } this.say(0, ['@all'], `${mins(this.left())} left. From now on: no new features (${c} unstarted ones were cut). Finish, connect, tune, polish.`); }
      if (ph === 'land') this.say(0, ['@all'], `${mins(this.left())} left. Landing: only fix what is broken. Everything unfinished comes out of the game now.`);
      this.wake();
    }
    this.lastPhase = ph;
    for (const p of Object.values(S.people)) if (p.job && n - p.seen > LEASE) { const j = this.finish(p, 'todo', ''); if (j) { j.by = null; j.detail += `\n(Agent ${p.id} went silent on this. Look at what is already there.)`; } p.out = true; }
  }

  // ---------- HTTP ----------
  who(input) { return this.byHook.get(input.agent_id || input.session_id); }
  hook(h) {
    const ev = h.hook_event_name, tool = h.tool_name || '', ti = h.tool_input || {};
    if (/team$/.test(tool) && ti.as) this.byHook.set(h.agent_id || h.session_id, Number(ti.as));
    if (tool === 'Bash') { const m = /\bteam["']?\s+(\d+)\s/.exec(ti.command || ''); if (m) this.byHook.set(h.agent_id || h.session_id, Number(m[1])); }
    const id = this.who(h), p = id && this.S.people[id]; if (p) p.seen = this.now();
    if (ev === 'PreToolUse') {
      const deny = r => ({ hookSpecificOutput: { hookEventName: ev, permissionDecision: 'deny', permissionDecisionReason: r } });
      if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) {
        if (this.phase() === 'frozen') return deny('Time is up, the folder is frozen. Return now.');
        const f = this.rel(ti.file_path || ti.notebook_path || '');
        if (/^([a-z]:|\/|\.\.)/i.test(f)) return deny(`Write only inside ${this.root}.`);
        if (/^(\.swarm|releases)\//.test(f)) return deny('That folder belongs to the hub.');
        const c = this.conflict(f, id); if (c) return deny(`${c.thing} belongs to agent ${c.by} (${c.note}). Send them the change: team ${id ?? 'N'} say @${c.by} "..."`);
        if (id && !this.S.claims[f]) this.S.claims[f] = { by: id, note: this.S.jobs[p?.job - 1]?.title || 'editing', at: this.now(), job: p?.job ?? null };
      }
      return {};
    }
    if (ev === 'PostToolUse' && id) { const m = this.mail(id); if (m) return { hookSpecificOutput: { hookEventName: ev, additionalContext: `${m}\n${this.clockLine()}` } }; }
    if (ev === 'SubagentStop' && p?.job && this.left() > 2 * MIN && !h.stop_hook_active) return { decision: 'block', reason: `You still hold job ${p.job}. Finish it (team ${id} done "...") or give it back (team ${id} drop "why"), then team ${id} next.` };
    return {};
  }
  async mcp(q) {
    const ok = result => ({ jsonrpc: '2.0', id: q.id, result });
    if (q.method === 'initialize') return ok({ protocolVersion: q.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'swarm', version: '1.0.0' } });
    if (q.method === 'ping') return ok({});
    if (q.method === 'tools/list') return ok({ tools: [{ name: 'team', description: 'Your line to the team: get and finish jobs, talk, claim files, see the clock. Same words as the team shell command, without the leading "team N".', inputSchema: { type: 'object', properties: { as: { type: 'integer', description: 'your agent number' }, line: { type: 'string', description: 'for example: next | done "what changed" | say @audio "text" | claim game/parts/x/part.js | help' } }, required: ['as', 'line'] }, _meta: { 'anthropic/alwaysLoad': true } }] });
    if (q.method === 'tools/call') { const { as, line } = q.params?.arguments || {}; try { return ok({ content: [{ type: 'text', text: (await this.command(as, words(String(line || '')))).text }] }); } catch (e) { return ok({ content: [{ type: 'text', text: e.message }], isError: true }); } }
    return { jsonrpc: '2.0', id: q.id, error: { code: -32601, message: 'unknown method' } };
  }
  view() {
    const S = this.S, c = s => S.jobs.filter(j => j.status === s).length;
    return {
      name: this.cfg.name, sprint: S.sprint, agents: this.N, concurrent: this.cfg.concurrent, phase: this.phase(), left: this.left(), startedAt: S.startedAt, endsAt: S.endsAt, minutes: this.cfg.minutes,
      people: Object.values(S.people).map(p => [p.id, p.out ? 0 : p.job ? 2 : 1, p.team, p.role, p.done, p.job ? S.jobs[p.job - 1].title : '']),
      teams: Object.values(S.teams).map(t => ({ ...t, here: this.active().filter(p => p.team === t.name).length, open: S.jobs.filter(j => j.team === t.name && j.status === 'todo').length, doing: S.jobs.filter(j => j.team === t.name && j.status === 'doing').length, done: S.jobs.filter(j => j.team === t.name && j.status === 'done').length })),
      jobs: { todo: c('todo'), doing: c('doing'), done: c('done'), cut: c('cut') }, recent: S.jobs.filter(j => j.status === 'done').sort((a, b) => b.ended - a.ended).slice(0, 12).map(j => ({ id: j.id, by: j.by, title: j.title, note: j.note })),
      chat: S.chat.slice(-60), says: S.says, shots: S.shots.slice(-24), shotCount: S.shotCount, slots: [this.slots.size, this.cfg.shots, this.queue.length], tools: Object.values(S.tools), spend: S.spend, maxUsd: this.cfg.maxUsd || null,
      health: S.snaps.findLast(s => s.ok !== null) || null, snaps: S.snaps.length, release: S.release, game: this.gameUrl,
    };
  }
  event(type, d) { this.log.write(JSON.stringify({ t: this.now(), type, ...d }) + '\n'); this.dirty = true; }
  save() { if (this.dirty) { this.dirty = false; try { writeJson(this.stateFile, this.S); } catch { this.dirty = true; } } }

  async handle(req, res) {
    const url = new URL(req.url, 'http://x'), send = (o, c = 200) => { const b = JSON.stringify(o); res.writeHead(c, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) }).end(b); };
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host || '')) return send({ error: 'local only' }, 403);
    if (req.method === 'GET') {
      if (url.pathname === '/') { res.writeHead(200, { 'content-type': TYPES.html }).end(fs.readFileSync(path.join(HERE, 'dashboard.html'))); return; }
      if (url.pathname === '/state') return send(this.view());
      if (url.pathname.startsWith('/shots/')) return serveFile(res, path.join(this.root, 'shots'), decodeURIComponent(url.pathname.slice(7)));
      return send({ error: 'not found' }, url.pathname === '/mcp' ? 405 : 404);
    }
    if (req.headers['x-swarm-token'] !== this.cfg.token) return send({ error: 'wrong token' }, 403);
    let body = ''; for await (const c of req) { body += c; if (body.length > 3e7) return send({ error: 'too big' }, 413); }
    let q; try { q = JSON.parse(body || '{}'); } catch { return send({ error: 'bad json' }, 400); }
    try {
      switch (url.pathname) {
        case '/team': return send(await this.command(q.as, q.argv || []));
        case '/hook': return send(this.hook(q));
        case '/mcp': if (q.id === undefined) { res.writeHead(202).end(); return; } return send(await this.mcp(q));
        case '/slot': { if (this.S.frozenAt) return send({ error: 'Time is up, the folder is frozen.' }, 409); if (q.as) this.person(q.as); const s = await this.slot(q.as); if (res.destroyed) { this.unslot(s.key); return; } return send(s); }
        case '/unslot': this.unslot(q.key, q.report); return send({ ok: true, mail: q.report?.as ? this.mail(q.report.as) : '' });
        case '/admin': return send(await this.admin(q));
      }
      send({ error: 'not found' }, 404);
    } catch (e) { send({ error: e.message, text: e.message }, 400); }
  }
  async admin(q) {
    if (q.do === 'say') return { text: this.say(0, q.to?.length ? q.to : ['@all'], q.text) };
    if (q.do === 'land') { this.land(q.minutes || 5, q.why || 'the person in charge asked for it'); return { text: this.clockLine() }; }
    if (q.do === 'freeze') { this.S.endsAt = this.now(); return { release: await this.freeze() }; }
    if (q.do === 'extend') { if (this.S.frozenAt) throw new Error('Already frozen. Start a new sprint instead.'); this.S.endsAt += q.minutes * MIN; this.cfg.minutes += q.minutes; this.say(0, ['@all'], `The clock was extended by ${q.minutes} minutes.`); return { text: this.clockLine() }; }
    if (q.do === 'attach') { this.cfg.transcripts = [...new Set([...(this.cfg.transcripts || []), q.dir])]; writeJson(path.join(this.dir, 'config.json'), { ...this.cfg }); return { text: 'ok' }; }
    if (q.do === 'health') return { health: await this.health() };
    if (q.do === 'stop') { setTimeout(() => this.close().then(() => process.exit(0)), 50); return { text: 'Hub stops.' }; }
    throw new Error('unknown');
  }
  async listen() {
    // A thousand agents can knock in the same instant, and Windows lets only about 200 wait at one door.
    // So there are several doors, and every agent uses the one its number points to (see team.mjs).
    const bind = (srv, port) => new Promise((ok, no) => { srv.once('error', e => e.code === 'EADDRINUSE' && port ? bind(srv, 0).then(ok, no) : no(e)); srv.listen({ port, host: '127.0.0.1', backlog: 4096 }, () => ok(srv.address().port)); });
    this.server = http.createServer((q, r) => this.handle(q, r).catch(e => { try { r.writeHead(500).end(e.message); } catch {} }));
    const doors = Array.from({ length: this.N > 60 ? 8 : 1 }, () => http.createServer(this.server.listeners('request')[0]));
    this.servers = [this.server, ...doors];
    for (const s of this.servers) { s.keepAliveTimeout = 65_000; s.requestTimeout = 0; }
    this.play = gameServer(this.game);
    this.cfg.port = await bind(this.server, this.cfg.port || 0); this.cfg.gamePort = await bind(this.play, this.cfg.gamePort || 0);
    this.cfg.doors = []; for (const d of doors) this.cfg.doors.push(await bind(d, 0));
    this.gameUrl = `http://127.0.0.1:${this.cfg.gamePort}/`;
    writeJson(path.join(this.dir, 'config.json'), this.cfg);
    const every = (ms, f) => this.timers.push(setInterval(() => { try { const r = f(); r?.catch?.(e => this.event('error', { error: e.message })); } catch (e) { this.event('error', { error: e.message }); } }, ms));
    every(1000, () => this.tick()); every(3000, () => this.save()); every(15_000, () => this.meter());
    every(MIN, () => this.S.startedAt && !this.S.frozenAt && this.snapshot());
    if (this.cfg.health !== 0) every((this.cfg.health || 3) * MIN, () => this.S.startedAt && !this.S.frozenAt && this.health());
    return this;
  }
  async close() { this.timers.forEach(clearInterval); this.dirty = true; this.save(); const all = [...this.servers, this.play]; all.forEach(s => s.closeAllConnections()); await Promise.all(all.map(s => new Promise(r => s.close(r)))); await this.git.catch(() => {}); await new Promise(r => this.log.end(r)); }
}

const HELP = `team N next                      your next job (waits if there is none yet)
team N done "what changed"       finish your job
team N drop "why"                give your job back
team N say "text"                to your own team
team N say @audio @7 "text"      to a team or a person; also @leads @director @integrator (@all: leads only)
team N inbox                     more messages
team N claim PATH "note"         this file or folder is mine (--keep: longer than this job)
team N free PATH
team N who [text]                teams, leads, who holds which file
team N board [team|all]          the job board
team N job "title" --detail "..." --kind feature|polish|bug|test --prio 0-4 --team T --files a,b --needs KEY --key KEY
team N bug "title" "how to reproduce"
team N jobs notes/jobs-x.json    many jobs at once: [{"title","detail","kind","prio","team","files","key","needs"}]
team N tool want NAME --mb 300 --install 3 --use 10    may we download this free tool? The hub does the sum
team N tool ready NAME "how to run it"  |  team N tool fail NAME "why"  |  team N tools
team N shots [text]              pictures others took
team N time`;
