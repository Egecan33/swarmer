# Validation

What has been run, and what each run shows. Updated with each release.

## 0.1.0

| Check | How | Result |
| --- | --- | --- |
| Rules of the hub | `node test/test.mjs`: jobs, dependencies, claims, hooks, MCP, messages, shifts, silent agents, tool arithmetic | pass |
| Broken game | The same test breaks the game on purpose and freezes it | the release is the last version that started |
| Second sprint | Same test, with feedback | builds on the first, the feedback is in the agents' brief |
| Browser | Same test, real Chrome without a window | starts, frame rate and errors are read |
| A thousand agents on one hub | `node test/test.mjs load 1000`, pretend agents, no AI | no call lost, no job given twice |
| Headless host | A real Claude Code process with the generated settings, not signed in | reaches the hub, has the `team` and Workflow tools, stops at the missing sign-in |

## Not tested

- **A real sprint with 100 or 1000 agents.** The hub has been tested at that size with pretend agents, the whole chain with four real ones. Memory, plan limits and the speed of your computer decide what happens in between.
- **A headless sprint from start to finish.** It needs a sign-in of its own.
- **macOS and Linux** beyond what CI runs.
