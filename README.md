<div align="center">

# Swarmer

### Swarm it. 100 or 1000 agents build one game together, sprint after sprint.

[![CI](https://github.com/Egecan33/swarmer/actions/workflows/ci.yml/badge.svg)](https://github.com/Egecan33/swarmer/actions/workflows/ci.yml)
![Node 22+](https://img.shields.io/badge/node-22%2B-blue)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-brightgreen)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

<img src="assets/fener.png" alt="Fener: a lighthouse on a small island leads a ship home with its beam, at night in the rain, while something with two pale eyes rises beside it" width="820">

*Fener, made by four agents in fourteen minutes. [Play it in your browser](https://egecan33.github.io/swarmer/games/fener/) or [read its code](docs/games/fener).*

[Quick start](#quick-start) · [Modes](#modes) · [What a sprint looks like](#what-a-sprint-looks-like) · [Measured](#measured) · [How it works](#how-it-works) · [Türkçe](docs/KULLANIM-TR.md)

</div>

## What it is

A Claude Code skill that turns one sentence into a team. You say what the game
is. A director agent writes the plan, leads break it into jobs, and up to a
thousand agents build it in one shared folder against one clock. When the
time is up the folder is frozen, you play it, and what you say becomes the
next sprint.

- **Real agents, real sizes.** 100 side by side, 1000 in shifts, or any number you like, for one hour or twenty.
- **Nobody overwrites anybody.** Every job goes to one agent together with its files. New parts load by themselves, so nobody has to edit a shared file.
- **They look at what they make.** Agents play the running game in an invisible browser, with keyboard, mouse and a simulated controller, and look at the pictures.
- **You always get something that starts.** The game is saved every minute and opened every three. If the last version is broken, the release is the last one that worked.
- **Sprints.** Play, say what you want changed, go again on the same game, with five agents or a thousand.

The idea comes from the experiment [1 vs 10 vs 100 Opus 5.6 Agents Build the Same Game](https://www.youtube.com/watch?v=sP_5IYKaXl0).
What had to change to get from a hundred to a thousand is in [`docs/DESIGN.md`](docs/DESIGN.md).

## Quick start

```bash
git clone https://github.com/Egecan33/swarmer
```

```bash
node swarmer/skills/swarmer/engine/swarm.mjs install
```

Start a new Claude Code session and ask in plain words:

> swarmer: a soulslike boss fight against a lighthouse. 100 agents, one hour.

> Next sprint on the same game. The parry feels late and the second phase is boring. 10 agents, three hours.

The skill checks your computer, shows what the sprint would use, waits for your
yes, starts the agents and opens a live dashboard. You need Node 22 or newer,
git, Chrome or Edge, and Claude Code.

## Modes

| Mode | What runs | Worth at API prices, one hour | Share of a week on the $200 plan |
| --- | --- | --- | --- |
| **100** | 100 agents side by side | about $1,800 | about 37% |
| **1000** | 1000 agents in shifts of 250, each with one part and a fresh mind | about $4,500 | about 92% |
| 1000 side by side | `--concurrent 1000`, on a very large computer | about $18,000 | about 366% |
| Small and long | for example `--agents 5 --hours 20` | about $1,800 | about 37% |

These are estimates from the experiment's published numbers ($18 per agent and
hour), not measurements of Swarmer. The weekly shares were measured while plans
had double usage, until 3 January 2027 according to the video. Without it, count on
twice the share. `swarm plan` does the sum for any size and
checks your memory. `--max-usd 500` lands and freezes the game when that much
is used.

## What a sprint looks like

| Time | Phase | What happens |
| --- | --- | --- |
| 0 to 8% | Organize | The director writes the pitch, the contracts (names, units, events) and the teams. Leads write the jobs |
| 8 to 72% | Build | First the whole game in simple shapes, playable from start to end. Then the real thing, part by part |
| 72 to 92% | Polish | No new features. Those nobody has started are cut |
| 92 to 100% | Land | Only repairs |
| End | Freeze | `releases/sprint-01`, ready to play |

<img src="assets/dashboard.png" alt="The live dashboard: the clock, every agent as a square, the teams, their messages and the latest pictures of the game" width="820">

## Measured

One real sprint so far: [Fener](https://egecan33.github.io/swarmer/games/fener/), four agents, fourteen
minutes, published exactly as it was when the clock ran out.

| | |
| --- | --- |
| Jobs finished | 30 of 33; the clock cut the rest |
| Looks at the running game | 63 by the agents, 5 by the hub, and it started every time |
| Messages | 14 |
| Worth at API prices | $10.68, about $11 per agent and hour |
| Size | 14 files, 119 KB, no downloads |

Played afterwards from the first screen to the ending, in real time: a scripted
player that keeps the light on the nearest ship brings 7 of 14 home, one that
does nothing brings none. No errors, and a new night starts from the ending.

<img src="assets/fener-end.png" alt="The ending of Fener: a rose around the lighthouse shows where the player looked, and the text says: You never looked north. It did." width="820">

With a thousand pretend agents, which talk to the hub like real ones but use no
AI, one hub answered 409 calls a second. No call was refused and no job went
out twice. **No sprint with 100 or 1000 real agents has been run yet.**

What has been tested, how, and what has not, is in [`docs/VALIDATION.md`](docs/VALIDATION.md).

## How it works

```mermaid
flowchart LR
    Y[You: what the game is] --> S[skill]
    S --> H[hub<br>clock, board, chat, claims]
    S --> W[workflow runs<br>the agents]
    W <-->|team| H
    W -->|shot| B[invisible browser]
    W --> G[game/parts/*]
    H -->|every minute| V[snapshots]
    H -->|every 3 min| C[does it start?]
    V --> F[freeze]
    C --> F
    F --> P[You play it]
    P -->|feedback| S
```

**The board.** `team N next` hands every agent its next job, together with the
files that go with it. No job goes out twice. If an agent goes silent, its job
goes back. When the board is empty, agents play the game as critics.

**The game folder.** Every `parts/<name>/part.js` loads by itself. A part that
throws is reported and switched off, and the rest of the game goes on.

**Talk.** Messages stay in the team. Only the director, the integrator and the
leads can reach everybody, because at this size a message to all is read a
thousand times.

**Free tools.** Agents may download a free tool, a sound generator or Blender
for example, if fetching, installing and using it fits into the time that is
left. The hub does the sum and says yes or no. One agent fetches it, everybody
uses it.

**Fresh minds.** In the 1000 mode an agent does its part and leaves; a new one
takes the place. Director, integrator and leads stay to the end.

## Commands

The skill runs these for you. By hand it is `node skills/swarmer/engine/swarm.mjs` followed by:

| Command | What it does |
| --- | --- |
| `doctor` | Check node, git, browser, memory and how many agents fit |
| `plan --agents N --hours H` | What a sprint of that size would take |
| `new <dir> --brief "..."` | Create a project |
| `sprint <dir> --agents N --hours H` | Prepare a sprint (`--feedback`, `--concurrent`, `--max-usd`, `--worker-model`, `--effort`, `--shots`) |
| `hub <dir>` | Run the hub and the dashboard |
| `status`, `watch`, `say`, `extend`, `land`, `freeze` | Follow and steer a running sprint |
| `play <dir>` | Serve a frozen version and play it |
| `headless <dir> --yes` | Run the agents outside the app, in their own Claude Code processes |
| `install` | Put the skill into `~/.claude/skills` |

Inside the app the skill starts the agents through the Workflow tool. A session
runs up to 16 of them per workflow run, so a sprint is split into several runs;
with `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS=250` in the environment, one run
holds 250. `headless` needs `claude auth login` once. There the hub also enforces
file ownership and delivers messages by itself.

## Is it a good idea?

For a new game, usually not at first. The author of the experiment would take
five agents for twenty hours over a hundred for one, because then the ideas
stay yours. A good order: a few small sprints until you love the game, then the
big one for everything a small team never gets to.

## Sibling projects

[Balance-Anything](https://github.com/Egecan33/balance-anything) lets bots play
your rules thousands of times and fails the build when balance drifts.
[Puzzle-Anything](https://github.com/Egecan33/puzzle-anything) turns puzzle rules
into levels that are proven solvable and graded for difficulty.
[Migrate-Anything](https://github.com/Egecan33/migrate-anything) proves a rewrite
still does what the old code did.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

MIT
