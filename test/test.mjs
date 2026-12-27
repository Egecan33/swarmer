// node test/test.mjs            rules, snapshots, freeze, browser
// node test/test.mjs load 1000  the hub with 1000 pretend agents talking to it over HTTP (no AI involved)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const E = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'swarmer', 'engine');
const { Hub } = await import(new URL(`file:///${path.join(E, 'hub.mjs').replace(/\\/g, '/')}`));
const { words, usd } = await import(new URL(`file:///${path.join(E, 'util.mjs').replace(/\\/g, '/')}`));
const swarm = (...a) => execFileSync(process.execPath, [path.join(E, 'swarm.mjs'), ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "swarmer's test ")); // the space and the apostrophe are on purpose
const sleep = ms => new Promise(r => setTimeout(r, ms));
let retries = 0; const why = {};
const client = h => async (p, body, token = h.cfg.token) => {
  for (let i = 0; ; i++) try { return await (await fetch(`http://127.0.0.1:${body.as ? h.cfg.doors[body.as % h.cfg.doors.length] : h.cfg.port}${p}`, { method: 'POST', headers: { 'x-swarm-token': token }, body: JSON.stringify(body) })).json(); }
  catch (e) { if (i > 4) throw e; retries++; why[e.cause?.code || e.message] = (why[e.cause?.code || e.message] || 0) + 1; await sleep(400 * 2 ** i); } // like team.mjs does
};

async function rules() {
  assert.deepEqual(words(`say @audio "two words" it's 'a b'`), ['say', '@audio', 'two words', "it's", 'a b']);
  assert.equal(usd('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  const dir = path.join(tmp, 'rules');
  swarm('new', dir, '--brief', 'A tiny game', '--name', 'Tiny'); swarm('sprint', dir, '--agents', '20', '--concurrent', '6', '--minutes', '60', '--shots', '2');
  const h = await new Hub(dir).listen(), post = client(h), t = async (as, ...argv) => (await post('/team', { as, argv })).text;
  h.cfg.wait = 300;
  try {
    assert.equal((await post('/team', { as: 1, argv: ['time'] }, 'wrong')).error, 'wrong token');
    assert.match(await t(21, 'time'), /1 to 20/);
    assert.match(await t(1, 'next'), /Direct the game/); assert.equal(h.S.people[1].role, 'director');
    assert.match(await t(2, 'next'), /still being written/);
    fs.writeFileSync(path.join(dir, 'notes', 'core.json'), '\uFEFF' + JSON.stringify([{ key: 'integrator', title: 'Own the main files', kind: 'core', prio: 0, files: ['game/index.html', 'game/boot.js'] }, { key: 'player', title: 'Player', kind: 'core', prio: 0, files: ['game/parts/player'] }, { title: 'Sword', prio: 0, needs: ['player'], files: ['game/parts/sword'] }]));
    assert.match(await t(1, 'jobs', 'notes/core.json'), /3 of 3/); assert.match(await t(1, 'jobs', 'notes/core.json'), /0 of 3/);
    assert.match(await t(1, 'jobs', '../../x.json'), /outside/);
    fs.writeFileSync(path.join(dir, 'notes', 'teams.json'), JSON.stringify([{ name: 'Audio', mission: 'sound', folder: 'game/parts/audio' }, { name: 'all', mission: 'bad name' }]));
    assert.match(await t(1, 'teams', 'notes/teams.json'), /1 teams/); assert.match(await t(2, 'teams', 'notes/teams.json'), /Only the director/);
    assert.match(await t(2, 'next'), /Own the main files/); assert.equal(h.S.main, 2);
    assert.match(await t(3, 'next'), /Player/); assert.match(await t(4, 'next'), /Lead team audio/); assert.equal(h.S.teams.audio.lead, 4);
    // claims
    assert.match(await t(5, 'claim', 'game/parts/player/arm.js'), /^NO: game\/parts\/player belongs to agent 3/);
    assert.match(await t(5, 'claim', path.join(dir, 'game', 'parts', 'x.js')), /^game\/parts\/x.js is yours/);
    // hooks: numbers are learned from the team call, foreign files are refused, mail arrives by itself
    await post('/hook', { hook_event_name: 'PostToolUse', agent_id: 'abc', tool_name: 'mcp__swarm__team', tool_input: { as: 5, line: 'time' } });
    const edit = f => post('/hook', { hook_event_name: 'PreToolUse', agent_id: 'abc', tool_name: 'Edit', tool_input: { file_path: path.join(dir, f) } });
    assert.match((await edit('game/boot.js')).hookSpecificOutput.permissionDecisionReason, /belongs to agent 2/);
    assert.match((await edit('../other.txt')).hookSpecificOutput.permissionDecisionReason, /only inside/); assert.deepEqual(await edit('game/parts/new.js'), {});
    assert.equal(h.S.claims['game/parts/new.js'].by, 5);
    // talk
    assert.match(await t(3, 'say', '@5', 'hello five'), /Sent to 1/); assert.match(await t(3, 'say', '@all', 'x'), /gave it to agent 1/);
    assert.match((await post('/hook', { hook_event_name: 'PostToolUse', agent_id: 'abc', tool_name: 'Read', tool_input: {} })).hookSpecificOutput.additionalContext, /hello five/);
    assert.match(await t(1, 'say', '@all', 'use metres'), /Sent to 4/); assert.match(await t(6, 'time'), /use metres/); // a late joiner still hears it
    // MCP speaks the same words
    const rpc = async (method, params) => (await post('/mcp', { jsonrpc: '2.0', id: 1, method, params })).result;
    assert.equal((await rpc('tools/list')).tools[0].name, 'team'); assert.match((await rpc('tools/call', { name: 'team', arguments: { as: 7, line: 'say @3 "from mcp"' } })).content[0].text, /Sent to 1/);
    // done, dependencies, rotation
    assert.match(await t(3, 'done', 'walks'), /Job 3 is done/); assert.equal(h.S.claims['game/parts/player'], undefined);
    assert.match(await t(3, 'next'), /fresh agent takes your place/); assert.match(await t(8, 'next'), /Sword/);
    assert.match(await t(8, 'drop', 'too hard'), /back on the board/); assert.match(await t(9, 'next'), /Sword[\s\S]*too hard/);
    h.S.people[9].seen -= 20 * 60000; h.tick(); assert.equal(h.S.jobs.find(j => j.title === 'Sword').status, 'todo'); // silent agents lose their job
    // tools: the sum decides
    assert.match(await t(5, 'tool', 'want', 'blender', '--mb', '350', '--install', '2', '--use', '10'), /^YES/); assert.match(await t(6, 'tool', 'want', 'blender', '--mb', '350', '--install', '2', '--use', '10'), /Agent 5 is getting/);
    assert.match(await t(6, 'tool', 'want', 'giant', '--mb', '9000', '--install', '20', '--use', '30'), /^NO: .*Too tight/); assert.match(await t(5, 'tool', 'ready', 'blender', 'tools/blender/blender -b'), /Noted/); assert.match(await t(6, 'tools'), /blender: ready/);
    // health, a broken game, the freeze falls back to the last version that started
    const good = await h.health(); assert.equal(good.ok, true, JSON.stringify(good)); assert.ok(good.fps > 5, `fps ${good.fps}`);
    fs.writeFileSync(path.join(dir, 'game', 'boot.js'), 'throw new Error("broken on purpose")');
    assert.equal((await h.health()).ok, false); assert.ok(h.S.jobs.some(j => j.prio === 0 && /does not start/.test(j.title)));
    h.S.startedAt -= 45 * 60000; h.S.endsAt -= 45 * 60000; h.lastPhase = 'build'; h.tick(); assert.equal(h.phase(), 'polish'); assert.equal(h.S.jobs.find(j => j.title === 'Sword').status, 'cut');
    const rel = (await post('/admin', { do: 'freeze' })).release; assert.equal(rel.fallback, true);
    assert.match(fs.readFileSync(path.join(rel.dir, 'boot.js'), 'utf8'), /Loads every parts/); assert.ok(fs.existsSync(path.join(rel.dir, 'parts.json')));
    assert.match(await t(6, 'next'), /TIME IS UP/); assert.match((await edit('game/boot.js')).hookSpecificOutput.permissionDecisionReason, /frozen/);
  } finally { await h.close(); }
  // an empty board: critics up to the browser places, then second looks, and in landing the rest may go home
  const idle = path.join(tmp, 'idle'); swarm('new', idle, '--brief', 'x'); swarm('sprint', idle, '--agents', '40', '--shots', '1', '--worker-model', 'sonnet');
  const h2 = await new Hub(idle).listen(); h2.cfg.wait = 1;
  try {
    const say = async (id, ...a) => (await h2.command(id, a)).text;
    assert.match(await say(40, 'next'), /still being written/); assert.match(await say(1, 'next'), /Direct the game/); // the strong model directs
    await say(1, 'job', 'Door', '--files', 'game/parts/door'); h2.S.startedAt -= 10 * 60000; h2.S.endsAt -= 10 * 60000; h2.S.jobs[0].since -= 10 * 60000;
    assert.match(await say(39, 'next'), /Door/); await say(39, 'done', 'opens with a creak');
    for (let i = 20; i < 24; i++) assert.match(await say(i, 'next'), /Critic round/);
    assert.match(await say(24, 'next'), /Second look: Door[\s\S]*opens with a creak/); assert.match(await say(25, 'next'), /Critic round/);
    h2.S.landing = true; assert.match(await say(26, 'next'), /Nothing is left/);
  } finally { await h2.close(); }
  // the shell command works from a folder with awkward characters
  assert.match(execFileSync(process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'sh', ['-c', '"$0" 2>&1 || true', path.join(idle, '.swarm', 'bin', 'team').replace(/\\/g, '/')], { encoding: 'utf8' }), /agent number comes first/);
  // the command line against a running hub, with the folder given once
  const cli = path.join(tmp, 'cli'); swarm('new', cli, '--brief', 'x'); swarm('sprint', cli, '--agents', '2');
  const c = spawn(process.execPath, [path.join(E, 'swarm.mjs'), 'hub', cli], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => c.stdout.once('data', r));
  assert.match(swarm('watch', cli, '--minutes', '0.05'), /sprint 1: waiting/); assert.match(swarm('say', cli, '@all', 'hello'), /Sent to 0/); 
  // a refused claim ends with an error, so "claim X && edit X" stops there
  const agent = (...a) => { try { return [0, execFileSync(process.execPath, [path.join(E, 'team.mjs'), 'team', ...a], { encoding: 'utf8', env: { ...process.env, SWARM_ROOT: cli } })]; } catch (e) { return [e.status, e.stdout]; } };
  assert.equal(agent('1', 'claim', 'game/x.js')[0], 0); const [code, text] = agent('2', 'claim', 'game/x.js'); assert.equal(code, 1); assert.match(text, /^NO: game\/x.js belongs to agent 1/);
  swarm('stop', cli); await new Promise(r => c.exitCode === null ? c.on('exit', r) : r());
  // a second sprint builds on the first
  assert.match(swarm('sprint', dir, '--agents', '3', '--hours', '2', '--feedback', 'Make the jump higher'), /Sprint 2/);
  const js = fs.readFileSync(path.join(dir, '.swarm', 'sprint-2', 'run-1.js'), 'utf8'); assert.match(js, /Make the jump higher/);
  // the workflow script really hands out every number once and stops on time_up
  const seen = [], run = src => new (Object.getPrototypeOf(async function () {}).constructor)('agent', 'parallel', 'phase', 'log', src.replace('export const meta', 'const meta'));
  const big = path.join(tmp, 'big'); swarm('new', big, '--brief', 'x'); swarm('sprint', big, '--agents', '1000', '--per-run', '250');
  await run(fs.readFileSync(path.join(big, '.swarm', 'sprint-1', 'run-1.js'), 'utf8'))(async p => { seen.push(+/You are agent (\d+)\.$/.exec(p)[1]); await sleep(0); return { status: 'retired', jobs: 1, note: '' }; }, ts => Promise.all(ts.map(f => f())), () => {}, () => {});
  const range = /agents (\d+)-(\d+) of 1000/.exec(fs.readFileSync(path.join(big, '.swarm', 'sprint-1', 'run-1.js'), 'utf8')); assert.equal(seen.length, range[2] - range[1] + 1); assert.equal(new Set(seen).size, seen.length);
  let n = 0; await run(js)(async () => { n++; return { status: 'time_up', jobs: 0, note: '' }; }, ts => Promise.all(ts.map(f => f())), () => {}, () => {}); assert.ok(n <= 3);
  console.log('rules: all good');
}

async function load(N) {
  const dir = path.join(tmp, 'load'); swarm('new', dir, '--brief', 'load'); swarm('sprint', dir, '--agents', String(N), '--concurrent', String(N), '--minutes', '60');
  const h = await new Hub(dir).listen(), post = client(h); h.cfg.wait = 20_000; h.cfg.quota = 1e9; clearInterval(h.timers.at(-1));
  const times = [], got = new Map(); let calls = 0, bad = 0, peak = 0;
  const t = async (as, ...argv) => { const a = performance.now(); const r = await post('/team', { as, argv }); calls++; if (r.error) { bad++; if (bad < 4) console.log(as, argv.slice(0, 2), r.error); } if (argv[0] !== 'next') times.push(performance.now() - a); return r.text; };
  await t(1, 'next'); const T = Math.round(Math.sqrt(N) * 1.1);
  fs.writeFileSync(path.join(dir, 'notes', 't.json'), JSON.stringify(Array.from({ length: T }, (_, i) => ({ name: 'team' + i, mission: 'm', folder: `game/parts/t${i}`, jobs: 5 }))));
  await t(1, 'teams', 'notes/t.json');
  const cpu = process.cpuUsage(), start = Date.now(), end = start + 25_000;
  const agent = async id => {
    await sleep(Math.random() * 3000);
    while (Date.now() < end) {
      const card = await t(id, 'next'), m = /^JOB (\d+) \[(\w+)\](?: team (\S+?),?\b)?/m.exec(card || ''); if (!m) continue;
      const k = m[1]; assert.ok(!got.has(k), `job ${k} was given to ${got.get(k)} and ${id}`); got.set(k, id);
      if (m[2] === 'lead') { const team = h.S.people[id].team; fs.writeFileSync(path.join(dir, 'notes', `j${id}.json`), JSON.stringify(Array.from({ length: Math.ceil(N * 3 / T) }, (_, i) => ({ title: `${team} job ${i}`, prio: 2, files: [`game/parts/${team}/f${i}.js`] })))); await t(id, 'jobs', `notes/j${id}.json`); }
      for (let i = 0; i < 4; i++) { await sleep(500 + Math.random() * 1500); await t(id, ...[['time'], ['say', 'short note'], ['claim', `game/x/${id}-${i}.js`], ['who']][i]); }
      await t(id, 'done', 'ok'); peak = Math.max(peak, h.S.jobs.filter(j => j.status === 'doing').length);
    }
  };
  await Promise.all(Array.from({ length: N - 1 }, (_, i) => agent(i + 2)));
  const sec = (Date.now() - start) / 1000, c = process.cpuUsage(cpu); times.sort((a, b) => a - b); const q = p => times[Math.floor(times.length * p)].toFixed(0);
  h.save(); console.log(`${N} pretend agents, ${sec.toFixed(0)} s: ${calls} calls (${Math.round(calls / sec)}/s), ${bad} refused, ${retries} connection retries ${retries ? JSON.stringify(why) : ''}, answer time ${q(.5)} ms middle, ${q(.99)} ms slowest 1%, up to ${peak} jobs at once, ${got.size} jobs, none given twice; ${h.S.says} messages; ${Math.round(process.memoryUsage().rss / 1048576)} MB, processor ${((c.user + c.system) / 1e4 / sec).toFixed(0)}% of one core; state file ${(fs.statSync(h.stateFile).size / 1048576).toFixed(1)} MB`);
  assert.equal(Object.keys(h.S.people).length, N); assert.equal(bad, 0); await h.close();
}

try { if (process.argv[2] === 'load') await load(+process.argv[3] || 1000); else await rules(); }
finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
process.exit(0);
