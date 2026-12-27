# Design

Why Swarmer is built the way it is. The starting point is the published experiment
[1 vs 10 vs 100 Opus 5.6 Agents Build the Same Game](https://www.youtube.com/watch?v=sP_5IYKaXl0):
separate agents, one folder, one group chat, one hour, then the folder is frozen. It worked with a
hundred. These are the things that stop working on the way to a thousand, and what replaces them.

## Chat does not scale, a board does

With a hundred agents, a message to everybody is read a hundred times. With a thousand it is read a
thousand times, and there are ten times as many senders. So work is not agreed in chat:

- One director writes the pitch, the contracts and the list of teams. Leads write the jobs. Everybody else asks the hub for the `next` one.
- A job goes to exactly one agent. Its files become that agent's files at the same moment.
- `say` reaches your own team. Only the director, the integrator and leads can message everybody; anyone else's message to all goes to their lead.
- When a reader falls behind, old team chatter is dropped first, and never a message addressed to them by number.

## Shared files are the real bottleneck

In the experiment, one agent saved an old copy over the file that runs the whole game, and half an
hour in it was decided that only one agent may write it. Swarmer starts there:

- `game/boot.js` finds and loads every `game/parts/<name>/part.js`. The list is written by the hub, so adding to the game touches no shared file.
- A part that throws is reported and, after three errors, switched off. The rest of the game goes on.
- One integrator holds the entry files for the whole sprint.
- Files are claimed. In headless runs the hub enforces that through a `PreToolUse` hook; inside the app it is a rule the agents follow, because the app offers no per-run hooks for them.

## A thousand agents, not a thousand processes

A Claude Code process takes roughly 200 to 300 MB, so one process per agent would need a few hundred GB
of memory for a thousand. Agents inside one process share it. Swarmer therefore runs them
through the Workflow tool, many to a process, and splits the swarm into several workflow runs when one
run may not hold enough of them.

The hub is one Node process without dependencies. Agents reach it with a small command, or, in headless
runs, over MCP and HTTP hooks, which start no process at all per message.

## Shifts

The 1000 mode runs 250 agents at a time. An agent does its part and returns; a fresh one with an empty
context takes the place. This is cheaper than keeping a thousand alive for an hour, it avoids long
contexts, and it means every job gets an agent that thinks only about that job. Director, integrator and
leads stay to the end, because their knowledge is the point of them.

`--concurrent 1000` really runs a thousand side by side. It is there, and `plan` tells you what it takes.

## The clock belongs to the hub

Agents are bad at judging time. The hub decides what may still be started: features until 72% of the
time, polish until 92%, then only repairs. Features that nobody has begun when polishing starts are cut,
because something half-finished makes a game worse. The shares are the same for one hour and for twenty.

## Never freeze a broken game

Every minute the game folder is committed to a private git directory. Every three minutes the hub opens
the game in a browser. If it does not start, a top-priority bug appears on the board. If the last version
does not start when time is up, the release is the last one that did, and the report says so.

## Nobody idles, nobody pads

When the board is empty, `next` hands out a critic round: play the game and judge one thing (feel,
fairness, sound, the first twenty seconds, clutter, a controller-only run, and so on), fix the worst and
post the rest. "What does not help the player?" is one of those questions on purpose. More hands tend to
add; somebody has to take away.

## Free tools, when the sum works out

The experiment allowed no tools. Its author's own conclusion was that the voice would have been better
with a free audio model. Swarmer allows free tools, but the hub does the arithmetic first: download time
from the size, plus installation, plus use, has to fit into 60% of the usable time that is left. One agent
fetches a tool, everybody uses it.

## Sprints

A sprint ends with something you can play. What you say about it becomes the brief of the next one, which
starts from the released version, with any number of agents and any length. The experiment's author would
rather have five agents for twenty hours than a hundred for one, because the player gets to steer.
Sprints give you both: small ones while the idea moves, a big one when you love it.

## What the estimate is based on

`plan` uses the experiment's published numbers for Claude Opus 5.6: about $1,800 at API prices for 100
agents in one hour, so $18 per agent-hour, and about 40% of one week on the $200 plan for $1,965 worth of
runs. That was while plans had double usage (until 3 January 2027, says the video), so without it the share is about twice as high. It is a rough size, not a quote. The meter in the
dashboard counts the tokens Claude Code itself records.
