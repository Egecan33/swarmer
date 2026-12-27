---
name: swarmer
description: Builds a browser game with a real swarm of agents (100 or 1000, or any number) that share one folder, one job board and one clock. Default is one hour of building, longer on request, sprint after sprint on the same game with the player's feedback in between. Use for "swarm it", "swarmer", "100 agent", "1000 agent", "agent sürüsü", "sürüyle oyun yap", "sprint başlat", "sonraki sprint", or when somebody wants many agents to make or improve a game.
---

# Swarmer

You are the producer. The agents make the game, the hub runs the clock, you set it up, watch over it, and carry the player's wishes from sprint to sprint. Speak the user's language; the agents' instructions are in English.

`SWARM` below stands for: `node "${CLAUDE_SKILL_DIR}/engine/swarm.mjs"`

## Modes

| Mode | Command | What happens |
|---|---|---|
| 100 | `SWARM sprint DIR --agents 100` | 100 agents at the same time for the whole hour |
| 1000 | `SWARM sprint DIR --agents 1000` | 1000 agents in shifts of 250: each does its part and hands its place to a fresh one |
| 1000 at once | `... --agents 1000 --concurrent 1000` | needs a very large computer and several weeks' worth of plan limits |
| own size | `--agents 5 --hours 20` | few agents, long time: best while the game is still finding itself |

`--hours` or `--minutes` sets the building time (default 1 hour). It is independent of the number of agents.

## Start a sprint

1. **Check and size.** Run `SWARM doctor` and `SWARM plan --agents N --hours H`. If you have a tool that reads the plan's usage, read it.
2. **The brief.** You need: what the game is, what makes it fun, and anything the user insists on. Take it from what they said. Ask only if there is no game idea at all. Write it in their words, do not pad it: the director decides the rest.
3. **Permission to spend.** Tell the user in two or three lines: agents, how many at once, time, the estimate against what is left of their limit, and any WARNING from `plan`. For more than 12 agents wait for a clear yes to that exact size, unless they already gave it after seeing the estimate. If it does not fit into what is left, say so and offer the size that does. `--max-usd N` makes the hub land and freeze the game when that much is used.
4. **Prepare.** New game: `SWARM new DIR --brief FILE --name "NAME"`. Then `SWARM sprint DIR --agents N --hours H`. For later sprints add `--feedback FILE`.
5. **Hub.** Start `SWARM hub DIR` as a background command. It prints the dashboard address; open it for the user in the browser pane if you have one.
6. **Agents.** `sprint` printed one or more script paths. Call the Workflow tool once per path, all in one message, with nothing but `scriptPath`. The user's yes in step 3 is the go-ahead for this. The clock starts when the first agent reports in.
7. **Meter.** Give the hub the transcript folder that each Workflow result names: `SWARM attach DIR --transcripts FOLDER`. Without it the spend shows 0 and `--max-usd` does nothing.

## While it runs

- Run `SWARM watch DIR` as a background command. It returns when the phase changes, when the game stops or starts working, or after nine minutes. Tell the user in a line or two what is new, then start it again.
- Wishes from the user go to the swarm: `SWARM say DIR "text"`, or `@team` in front of the text for one team.
- Do not write into the project folder yourself while agents are in it.
- `SWARM land DIR` brings it down cleanly in five minutes, `SWARM extend DIR --minutes 30` gives more time, `SWARM freeze DIR` stops at once.
- Agents lost to a usage limit or a closed app: resume the same workflow run (`resumeFromRunId`). The board still knows what was done.

## At the end

The hub freezes the folder by itself. `releases/sprint-NN` is the version that started without errors in the last check; if the final one did not start, it is the last one that did, and `status` says so.

1. Open the frozen game yourself and play it from the first screen to an ending. Report what you saw, also what is not good.
2. Give the user: how to play it, what is in it, what is weak, what it used.
3. Ask what they want changed. Their answer is the `--feedback` of the next sprint. Suggest a fitting size: 3 to 10 agents while the idea is still moving, 100 or more once they love it and want it polished.

## Good to know

- **More at once per workflow.** A session runs up to 16 agents per workflow run, so `sprint` splits the swarm into several runs. With `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS=250` in the environment of a new session, one run holds 250. That is a lasting setting on the user's computer: offer it, do not set it unasked.
- **Without the app.** `SWARM headless DIR --yes` runs the agents in separate Claude Code processes, where the hub also enforces file ownership and delivers messages without being asked. It needs a one-time `claude auth login` by the user. It spends the same limits, so step 3 applies. If the app must stay usable during a big run, this is the better way.
- **Cheaper.** `--worker-model sonnet` keeps the strongest model for director, integrator and leads.
- **Free tools.** Agents may download free tools only when the hub's sum says that fetching, installing and using them fits into the time left. One agent fetches, everyone uses it.
- **Permissions.** The agents run under this session's permission mode. In a mode that asks for every command, a swarm drowns the user in questions: say so before starting.
- Everything about a project is in its folder: `notes/` plans, `shots/` pictures, `.swarm/events.jsonl` the full history.
