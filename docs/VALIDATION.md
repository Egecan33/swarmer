# Validation

What has been run, and what each run shows. Updated with each release.

## 0.1.0

| Check | How | Result |
| --- | --- | --- |
| Rules of the hub | `node test/test.mjs`: jobs, dependencies, claims, hooks, MCP, messages, shifts, silent agents, tool arithmetic | pass, on Windows and Ubuntu |
| Broken game | The same test breaks the game on purpose and freezes it | the release is the last version that started |
| Second sprint | Same test, with feedback | builds on the first, the feedback is in the agents' brief |
| Browser | Same test, real Chrome without a window | starts; frame rate and errors are read |
| A thousand agents on one hub | `node test/test.mjs load 1000`: pretend agents, no AI, 45 seconds, on a 16-core computer that was busy with other work | 18,441 calls, 409 a second, none refused, no reconnects; half answered within 0.3 s, 99% within 1.5 s; 3,045 jobs, none given twice; 103 MB |
| Real sprint | Fener: 4 agents, 14 minutes, through the Workflow tool | 30 of 33 jobs done, 5 of 5 health checks passed, frozen on time, worth $10.68 at API prices |
| The game it made | Played in real time from the title to the ending, twice, by a script that only uses the mouse | 7 of 14 ships saved when leading them, 0 of 14 when doing nothing; no errors; restarts from the ending |
| Headless host | A real Claude Code process with the generated settings, not signed in | reaches the hub, has the `team` and Workflow tools, stops at the missing sign-in |

## What the real sprint taught

- **Two agents wrote into a file that belonged to somebody else.** The hub had said no, but `team claim` ended without an error, so the edit in the same command line still ran. Both told the owner, and nothing was lost. A refused claim now ends with an error, and the brief says to run it alone. When agents run through the Workflow tool, ownership is still a rule and not a lock; `headless` enforces it.
- **The hub had one door.** Windows lets only about 200 connections wait at one port, so a thousand agents knocking at once had to retry. A sprint with more than 60 agents now opens eight.

## Not tested

- **A real sprint with 100 or 1000 agents.** The hub has been tested at that size with pretend agents, the whole chain with four real ones. Memory, plan limits and the speed of your computer decide what happens in between. The cost of the large modes is an estimate.
- **A second sprint with real agents.** Only its preparation is covered by the test.
- **A headless sprint from start to finish.** It needs a sign-in of its own.
- **macOS.**
- **Fun.** A script can say that Fener works and that playing well matters. Whether it is good is for people to say.
