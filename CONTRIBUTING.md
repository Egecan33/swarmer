# Contributing

Node 22 or newer, git, and Chrome or Edge. There is nothing to install.

```bash
node test/test.mjs
```

```bash
node test/test.mjs load 1000
```

The second one puts a thousand pretend agents on one hub. Neither of them uses any AI.

## Rules for changes

- No npm dependencies in `skills/swarmer/engine`.
- A claim in the README or docs needs a run behind it; add the run to `docs/VALIDATION.md`.
- A change to what agents are told (`prompt.mjs`) needs a real sprint, even a small one: `--agents 4 --minutes 14`.
- Everything in the prompt is paid for by every agent. Shorter is better.

## Where things are

| File | What it does |
| --- | --- |
| `skills/swarmer/SKILL.md` | What the producing session does |
| `engine/swarm.mjs` | The `swarm` command |
| `engine/hub.mjs` | Clock, board, chat, claims, snapshots, freeze, dashboard data |
| `engine/prompt.mjs` | What every agent is told, and the workflow script |
| `engine/shot.mjs` | Plays the game in an invisible browser |
| `engine/template/` | The empty game a project starts from |
