#!/usr/bin/env node
// swarm: set up a game, start a sprint, watch it, freeze it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MIN, readJson, writeJson, flags, findRoot, findChrome, findClaude, freeMemMB, autoShots, mins } from './util.mjs';
import { prompt, workflow } from './prompt.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [cmd = 'help', ...argv] = process.argv.slice(2), a = flags(argv);
const die = m => { console.error(m); process.exit(1); };
const num = (v, d) => { if (v === undefined) return d; const n = Number(v); if (!Number.isFinite(n) || n <= 0) die(`Not a number: ${v}`); return n; };

// What the experiment in the video measured for Claude Opus 5.6: 100 agents for one hour were worth
// about $1,800 on the API, and $1,965 of runs were about 40% of one week on the $200 plan.
const USD_PER_AGENT_HOUR = 18, USD_PER_WEEK_PERCENT = 1965 / 40, JOB_MIN = 12, MB_PER_AGENT = 12;

function sessionCap() {
  const v = process.env.CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS;
  return /^\d+$/.test(v || '') && +v >= 1 && +v <= 256 ? +v : Math.max(1, Math.min(16, os.cpus().length - 2));
}
function sizes() {
  const agents = Math.round(num(a.agents ?? a.mode, 100)); if (agents > 5000) die('5000 agents is the limit.');
  const minutes = a.minutes ? num(a.minutes) : num(a.hours, 1) * 60;
  const concurrent = Math.min(agents, Math.round(num(a.concurrent, Math.min(agents, 250))));
  const per = Math.min(256, Math.round(num(a['per-run'], a.headless ? 250 : sessionCap()))), count = Math.ceil(Math.max(concurrent / per, agents / 900));
  const runs = []; let from = 1, lanes = concurrent;
  for (let i = 1; i <= count; i++) { const left = count - i + 1, to = from + Math.ceil((agents - from + 1) / left) - 1, l = Math.ceil(lanes / left); runs.push({ i, from, to, lanes: Math.min(l, to - from + 1) }); from = to + 1; lanes -= l; }
  const room = concurrent * Math.max(0.5, (minutes - Math.min(5, minutes * 0.1)) / JOB_MIN);
  const share = a['worker-model'] && /sonnet/i.test(a['worker-model']) ? 0.5 : a['worker-model'] && /haiku/i.test(a['worker-model']) ? 0.05 : /sonnet/i.test(a.model || '') ? 0.5 : 1;
  const usd = concurrent * minutes / 60 * USD_PER_AGENT_HOUR * share;
  return { agents, minutes, concurrent, runs, room, usd, week: usd / USD_PER_WEEK_PERCENT, quota: agents > concurrent ? Math.max(1, Math.floor(room / agents)) : 1e9, teams: agents < 12 ? Math.max(1, Math.floor(agents / 3)) : Math.min(40, Math.round(Math.sqrt(agents) * 1.1)) };
}
function report(z) {
  const L = [`${z.agents} agents, ${z.concurrent} at the same time, ${mins(z.minutes * MIN)}, ${z.runs.length} workflow run${z.runs.length > 1 ? 's' : ''}`];
  if (z.concurrent < z.agents) L.push(`Each agent makes about ${z.quota} job${z.quota > 1 ? 's' : ''} and hands its place to a fresh one. Room for about ${Math.round(z.room)} jobs.`);
  if (z.room < z.agents) L.push(`WARNING: with ${z.concurrent} at a time only about ${Math.round(z.room)} of the ${z.agents} agents will get a turn. Raise --concurrent (${Math.ceil(z.agents * JOB_MIN / Math.max(1, z.minutes - 5))} would do) or --hours.`);
  L.push(`Estimate: worth about $${Math.round(z.usd).toLocaleString('en')} at API prices, about ${z.week < 1 ? 'less than 1' : Math.round(z.week)}% of one week on the $200 plan (twice that share once the double usage of December 2026 is over; from the numbers in the video, so take it as a rough size).`);
  const free = freeMemMB(), need = z.concurrent * MB_PER_AGENT;
  L.push(`Memory: ${(free / 1024).toFixed(1)} GB free, the agents need very roughly ${need < 1024 ? need + ' MB' : (need / 1024).toFixed(1) + ' GB'} plus browsers.${need > free * 0.7 ? ' WARNING: close programs first or lower --concurrent.' : ''}`);
  return L.join('\n');
}

let found; const project = () => found ||= locate();
const locate = () => { const r = a.dir && a.dir !== true ? path.resolve(a.dir) : a._[0] && fs.existsSync(path.join(a._[0], '.swarm')) ? path.resolve(a._.shift()) : findRoot(); if (!r || !fs.existsSync(path.join(r, '.swarm', 'config.json'))) die('No swarm project here. Start with: swarm new <folder> --brief "..."'); return r; };
const conf = r => readJson(path.join(r, '.swarm', 'config.json'));
async function admin(r, body, quiet) {
  const c = conf(r);
  try { const x = await fetch(`http://127.0.0.1:${c.port}/admin`, { method: 'POST', headers: { 'x-swarm-token': c.token }, body: JSON.stringify(body) }); const j = await x.json(); if (j.error) die(j.error); return j; }
  catch (e) { if (quiet) return null; die('The hub is not running. Start it with: swarm hub'); }
}
const state = async r => { try { return await (await fetch(`http://127.0.0.1:${conf(r).port}/state`)).json(); } catch { return null; } };
const read = v => fs.existsSync(v) && fs.statSync(v).isFile() ? fs.readFileSync(v, 'utf8') : v;

const C = {
  doctor() {
    const claude = findClaude(), git = spawnSync('git', ['--version'], { encoding: 'utf8', windowsHide: true }).stdout?.trim();
    const login = claude ? { true: 'yes', false: 'no (only needed for headless runs)' }[signedIn(claude)] || 'unknown' : 'unknown';
    let disk = '?'; try { const s = fs.statfsSync(process.cwd()); disk = Math.round(s.bavail * s.bsize / 2 ** 30); } catch {}
    console.log([`node ${process.version}${+process.versions.node.split('.')[0] >= 22 ? '' : '  TOO OLD, 22 or newer is needed'}`, git || 'git: MISSING', `browser: ${findChrome() || 'MISSING (Chrome or Edge)'}`, `claude: ${claude || 'not found (only needed for headless runs)'}`, `signed in on its own: ${login}`,
      `${os.cpus().length} processors, ${(freeMemMB() / 1024).toFixed(1)} of ${Math.round(os.totalmem() / 2 ** 30)} GB memory free, ${disk} GB disk free`, `agents at the same time per workflow in this session: ${sessionCap()}`, `browser places for shot: ${autoShots()}`].join('\n'));
  },
  plan() { console.log(report(sizes())); },
  new() {
    const r = path.resolve(a._[0] || die('swarm new <folder> --brief "what the game is" (or --brief file.md)')); if (fs.existsSync(path.join(r, '.swarm'))) die('There is a project in that folder already. Use: swarm sprint');
    if (!a.brief || a.brief === true) die('--brief is missing: what is the game?');
    for (const d of ['notes', 'shots', 'tools', 'releases', '.swarm/bin']) fs.mkdirSync(path.join(r, d), { recursive: true });
    if (!fs.existsSync(path.join(r, 'game'))) fs.cpSync(path.join(HERE, 'template'), path.join(r, 'game'), { recursive: true });
    fs.writeFileSync(path.join(r, 'notes', 'BRIEF.md'), read(a.brief).trim() + '\n');
    writeJson(path.join(r, '.swarm', 'config.json'), { name: a.name && a.name !== true ? a.name : path.basename(r), sprint: 0, token: crypto.randomBytes(18).toString('hex') });
    console.log(`Project ready: ${r}\nNext: swarm sprint "${r}" --agents 100 --hours 1`);
  },
  async sprint() {
    const r = project(), old = conf(r), z = sizes();
    if (old.sprint) {
      const s = readJson(path.join(r, '.swarm', `sprint-${old.sprint}.json`));
      if (s?.startedAt && !s.frozenAt) die(`Sprint ${old.sprint} is not frozen yet. Finish it first: swarm freeze`);
      if (await state(r)) await admin(r, { do: 'stop' }, true);
    }
    const again = old.sprint && !readJson(path.join(r, '.swarm', `sprint-${old.sprint}.json`))?.startedAt;
    const cfg = { name: old.name, token: old.token, port: old.port, gamePort: old.gamePort, sprint: again ? old.sprint : old.sprint + 1, agents: z.agents, concurrent: z.concurrent, minutes: z.minutes, quota: z.quota, teams: z.teams, heads: Math.min(z.agents, 2 + z.teams + 8),
      shots: Math.round(num(a.shots, autoShots())), mbps: num(a.mbps, 40), maxUsd: a['max-usd'] ? num(a['max-usd']) : 0, model: a.model || '', workerModel: a['worker-model'] || '', effort: a.effort || '', runs: z.runs };
    const file = path.join(r, 'notes', 'BRIEF.md');
    if (a.feedback && a.feedback !== true) fs.appendFileSync(file, `\n## Sprint ${cfg.sprint}: what the player says about the last version\n${read(a.feedback).trim()}\n`);
    const text = prompt({ root: r, cfg, brief: fs.readFileSync(file, 'utf8') });
    const dir = path.join(r, '.swarm', `sprint-${cfg.sprint}`); fs.mkdirSync(dir, { recursive: true });
    for (const run of cfg.runs) { run.script = path.join(dir, `run-${run.i}.js`); fs.writeFileSync(run.script, workflow({ text, cfg, run })); }
    fs.writeFileSync(path.join(dir, 'prompt.txt'), text);
    const q = f => `'${f.replace(/\\/g, '/').replace(/'/g, `'\\''`)}'`;
    fs.mkdirSync(path.join(r, '.swarm', 'bin'), { recursive: true });
    for (const n of ['team', 'shot']) { const f = path.join(r, '.swarm', 'bin', n); fs.writeFileSync(f, `#!/bin/sh\nSWARM_ROOT=${q(r)} exec ${q(process.execPath)} ${q(path.join(HERE, 'team.mjs'))} ${n} "$@"\n`); fs.chmodSync(f, 0o755); }
    writeJson(path.join(r, '.swarm', 'config.json'), cfg);
    console.log(`Sprint ${cfg.sprint} is prepared. The clock starts when the first agent reports in.\n${report(z)}\n\n1. Hub (keep it running in the background):\n   node "${path.join(HERE, 'swarm.mjs')}" hub "${r}"\n2. Workflow runs, all at once:\n${cfg.runs.map(x => `   ${x.script}`).join('\n')}`);
  },
  async hub() {
    const r = project(); if (!conf(r).sprint) die('No sprint yet: swarm sprint'); if (await state(r)) die(`The hub is running already: http://127.0.0.1:${conf(r).port}/`);
    const { Hub } = await import('./hub.mjs'); const h = await new Hub(r).listen();
    console.log(`Dashboard: http://127.0.0.1:${h.cfg.port}/\nThe game:  ${h.gameUrl}`);
    const end = () => h.close().then(() => process.exit(0)); process.on('SIGINT', end); process.on('SIGTERM', end);
    let last = ''; setInterval(() => { const v = h.phase(); if (v !== last) { last = v; console.log(`${new Date().toLocaleTimeString()} ${v}${v === 'frozen' && h.S.release ? ` -> ${h.S.release.dir}` : ''}`); } }, 1000);
  },
  async status() {
    const s = await state(project()); if (!s) die('The hub is not running.');
    if (a.json) return console.log(JSON.stringify(s));
    const on = s.people.filter(p => p[1]).length;
    console.log([`${s.name}, sprint ${s.sprint}: ${s.phase}, ${mins(s.left)} left`, `agents: ${on} here (${s.people.filter(p => p[1] === 2).length} on a job), ${s.people.length} of ${s.agents} have had a turn`, `jobs: ${s.jobs.done} done, ${s.jobs.doing} in work, ${s.jobs.todo} open`, `messages: ${s.says}, pictures: ${s.shotCount}, worth $${s.spend.usd.toFixed(2)} at API prices`,
      `game: ${s.health ? (s.health.ok ? `starts, ${s.health.fps} fps` : 'DOES NOT START: ' + s.health.error) : 'not checked yet'}`, s.release ? `release: ${s.release.dir}${s.release.fallback ? ' (the last version that started, the final one did not)' : ''}` : `play it now: ${s.game}`].join('\n'));
  },
  /** Blocks until something worth telling happens, then prints it. For the session that watches over the swarm. */
  async watch() {
    const r = project(), until = Date.now() + num(a.minutes, 9) * MIN; const f = await state(r); if (!f) die('The hub is not running.');
    for (;;) { await new Promise(k => setTimeout(k, 3000)); const s = await state(r); if (!s || s.phase !== f.phase || (s.health && s.health.ok !== f.health?.ok) || s.release || Date.now() > until) return C.status(); }
  },
  async say() { const to = a._.filter(x => x.startsWith('@')); console.log((await admin(project(), { do: 'say', to, text: 'From the person in charge: ' + a._.filter(x => !x.startsWith('@')).join(' ') })).text); },
  async freeze() { const x = await admin(project(), { do: 'freeze' }); console.log(x.release ? `Frozen: ${x.release.dir}${x.release.fallback ? '\nThe final version did not start, so this is the last one that did.' : ''}` : 'Nothing to freeze.'); },
  async land() { console.log((await admin(project(), { do: 'land', minutes: num(a.minutes, 5) })).text); },
  async extend() { console.log((await admin(project(), { do: 'extend', minutes: num(a.minutes, 30) })).text); },
  async attach() { const r = project(); console.log((await admin(r, { do: 'attach', dir: path.resolve(String(a.transcripts || a._[0] || die('--transcripts <folder>'))) })).text); },
  /** Serves a frozen version (or any folder with an index.html), long after the hub is gone. */
  async play() {
    const given = a._[0] && path.resolve(a._[0]); let dir = given && fs.existsSync(path.join(given, 'index.html')) ? given : null;
    if (!dir) { const r = project(), rel = path.join(r, 'releases'), all = fs.readdirSync(rel).sort(); dir = a.sprint ? path.join(rel, `sprint-${String(a.sprint).padStart(2, '0')}`) : all.length ? path.join(rel, all.at(-1)) : path.join(r, 'game'); }
    const { serve } = await import('./hub.mjs'); console.log(`${dir}\nPlay: ${await serve(dir, a.port ? num(a.port) : 0)}\nCtrl+C stops it.`);
  },
  /** Copies the skill to where Claude Code looks for it. */
  install() {
    const to = path.join(a.project ? path.resolve(a.project === true ? '.' : a.project) : os.homedir(), '.claude', 'skills', 'swarmer'), from = path.join(HERE, '..');
    if (path.resolve(from) === to) return console.log(`Already there: ${to}`);
    if (fs.existsSync(to) && !fs.existsSync(path.join(to, 'engine', 'swarm.mjs'))) die(`${to} exists and is something else.`);
    fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(from, to, { recursive: true });
    console.log(`Installed: ${to}\nStart a new Claude Code session and say: swarmer, make a game about ...`);
  },
  async stop() { await admin(project(), { do: 'stop' }, true); console.log('The hub is stopped.'); },
  /** Without the app: one Claude Code process per workflow run, up to 250 agents in each. Needs `claude auth login` once. */
  async headless() {
    const r = project(), c = conf(r), exe = findClaude(); if (!exe) die('Claude Code was not found.'); if (!(await state(r))) die('Start the hub first: swarm hub');
    const z = { ...c, usd: c.concurrent * c.minutes / 60 * USD_PER_AGENT_HOUR };
    if (signedIn(exe) === false) die(`Claude Code is not signed in on its own. Do that once, then run this again:\n  "${exe}" auth login`);
    if (!a.yes) die(`This starts ${c.agents} real agents (${c.concurrent} at a time) for ${c.minutes} minutes, worth very roughly $${Math.round(z.usd)} at API prices. Run it again with --yes to start.`);
    const h = { 'x-swarm-token': c.token }, dir = path.join(r, '.swarm', `sprint-${c.sprint}`), hook = matcher => [{ ...(matcher ? { matcher } : {}), hooks: [{ type: 'http', url: `http://127.0.0.1:${c.port}/hook`, headers: h, timeout: 20 }] }];
    writeJson(path.join(dir, 'settings.json'), { hooks: { PreToolUse: hook('Write|Edit|MultiEdit|NotebookEdit'), PostToolUse: hook('*'), SubagentStop: hook() }, permissions: { allow: ['Workflow', 'Read', 'Glob', 'Grep', 'mcp__swarm__team', `Bash("${r.replace(/\\/g, '/')}/.swarm/bin/team" *)`, `Bash("${r.replace(/\\/g, '/')}/.swarm/bin/shot" *)`], deny: ['Agent'] } });
    writeJson(path.join(dir, 'mcp.json'), { mcpServers: { swarm: { type: 'http', url: `http://127.0.0.1:${c.port}/mcp`, headers: h, alwaysLoad: true } } });
    const kids = c.runs.map(run => {
      const log = fs.openSync(path.join(dir, `run-${run.i}.log`), 'a');
      const k = spawn(exe, ['-p', `Call the Workflow tool once with scriptPath ${JSON.stringify(run.script)}. When it has finished, answer with what it returned. Do nothing else.`, '--output-format', 'stream-json', '--verbose', '--permission-mode', a['permission-mode'] || 'auto', '--setting-sources', '', '--strict-mcp-config', '--mcp-config', path.join(dir, 'mcp.json'), '--settings', path.join(dir, 'settings.json'), ...(c.model ? ['--model', c.model] : [])],
        { cwd: r, windowsHide: true, stdio: ['ignore', log, log], env: { ...cleanEnv(), CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS: String(Math.min(256, run.lanes)), CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0', CLAUDE_CODE_RETRY_WATCHDOG: '1', CLAUDE_CODE_RETRY_WATCHDOG_MAX_WAIT_MS: '900000' } });
      console.log(`run ${run.i}: process ${k.pid}, agents ${run.from}-${run.to}`); k.live = true; k.on('error', e => { k.live = false; console.log(`run ${run.i}: ${e.message}`); }); k.on('exit', code => { k.live = false; console.log(`run ${run.i} ended (${code})`); }); return k;
    });
    let over = 0;
    while (kids.some(k => k.live)) { await new Promise(k => setTimeout(k, 3000)); const s = await state(r); if (s?.phase === 'frozen') { over ||= Date.now(); if (Date.now() - over > 4 * MIN) kids.forEach(k => k.live && k.kill()); } }
    await C.status();
  },
  help() { console.log(`swarm doctor
swarm plan --agents 100|1000 --hours 1 [--concurrent 250]     what it would take
swarm new <folder> --brief "..."|file.md [--name "..."]
swarm sprint [folder] --agents 100 --hours 1 [--concurrent N] [--feedback "..."|file] [--max-usd N] [--model M] [--worker-model M] [--effort E] [--shots N]
swarm hub [folder]            the clock, board, chat and dashboard; runs until stopped
swarm status | watch          where things stand | wait for the next change
swarm say [@team] "..."       talk to the swarm
swarm land | freeze | extend --minutes N
swarm headless [folder] --yes run the sprint without the app
swarm stop                    stop the hub
swarm play [folder] [--sprint N]   serve a frozen version to play it
swarm install [--project DIR] put the skill into ~/.claude/skills (or into one project)`); },
};
const signedIn = exe => { try { return !!JSON.parse(spawnSync(exe, ['auth', 'status'], { encoding: 'utf8', windowsHide: true, env: cleanEnv() }).stdout).loggedIn; } catch { return null; } };
/** A Claude Code of its own, not a child of the session that happened to start it. */
function cleanEnv() { const e = { ...process.env }; for (const k of Object.keys(e)) if (/^(CLAUDECODE|CLAUDE_(CODE|AGENT|PID|EFFORT|PREVIEW).*|AI_AGENT)$/.test(k) && k !== 'CLAUDE_CODE_GIT_BASH_PATH' && k !== 'CLAUDE_CODE_OAUTH_TOKEN') delete e[k]; return e; }

if (!Object.hasOwn(C, cmd)) die(`Unknown command: ${cmd}`);
await C[cmd]();
