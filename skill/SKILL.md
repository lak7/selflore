---
name: selflore
description: Keeps dated notes on what the agent built for the developer and why, so the developer keeps understanding their own code. Use it when the developer asks how or why something in their own codebase works (answer from their notes), for /selflore recall, test, log, notes, stats and focus, and for any "selflore:" line in the session context. Capture normally happens automatically in the background; check the session context line "selflore capture=<mode>" before logging anything yourself.
argument-hint: "recall <question> | test | log | notes | stats | focus"
---

# selflore

selflore keeps notes on what you (the agent) did *for* the user and why. The notes answer the user's questions later, with a date, and the user can ask to be tested on any topic. Nothing is ever due or overdue: never tell the user they are behind, and never suggest a test unless a `selflore:` line in the session context tells you to.

All bookkeeping goes through the data CLI. Never edit `~/.selflore/` files by hand.

```
SL = {{SL}}
```

## Routing

Look at the arguments the skill was invoked with:

| Argument | Do this |
|---|---|
| `test`, with or without something after it (`test`, `test nebula/v0`, `test react`, `test auth flow in nebula`) | Read [references/test.md](references/test.md) and run a short test on what the user named. Anything in their own words works. |
| `log` | Read [references/log.md](references/log.md) and write a manual entry. |
| `recall <question>`, or the user asks how or why something in their own code works | Read [references/recall.md](references/recall.md) and answer from their notes. |
| `notes` | Run `{{SL}} notes` (add `--all` or `--project <name>` if the user asks). It opens the notes page in the browser. Reply with one line: that it opened (or the URL it printed), and that the page has List, Graph and Stats views and a **Test me** button for a self-graded test. Don't repeat the entries in chat. |
| `focus` | Run `{{SL}} focus <arguments>` and show the output verbatim. |
| `stats` | Run `{{SL}} stats` (add `--project <name>` if the user names one) and show the output verbatim in a code block. Add at most two sentences of interpretation. |
| none, or a `selflore:` hint in quiet mode | Capture: follow the rules below and [references/capture.md](references/capture.md). |

## Capture mode

The session context has a line `selflore capture=<mode>`:
- **background** (default): selflore captures automatically after turns, outside this session. **Don't log entries yourself.** Only log when the user runs `/selflore log`.
- **quiet**: you may receive a `selflore:` hint along with a user prompt. Act on it only at a natural pause in the task, after doing what the user asked. Never block or delay their work for it.
- **off**: log only when the user runs `/selflore log`.

## Focus

Run `{{SL}} focus` to see the effective focus for this project: details, design or mixed (with a balance). A project override beats the global setting.
- **details:** language, library and API specifics. How things behave, edge cases, gotchas.
- **design:** architecture, data flow, tradeoffs, failure modes, scale.
- **mixed:** both. Tag each entry honestly and lean toward the chosen balance.

`/selflore focus …` passes its arguments straight to `{{SL}} focus …` (e.g. `/selflore focus details --project`). Show the output as-is.

## Capture rules (when you do log)

- **The `testable` line is the gate.** If you can't write one sharp question that tests *understanding* (why / what breaks / what happens if / what does this print and why), don't log it.
- **There's no cap.** Log each real unit of work once. `entry add` merges near-duplicates into the existing untested entry automatically.
- **Session id:** this comes from the session context line `selflore session_id=<id>`. If it's missing, use `manual-<YYYY-MM-DD>`.
- **Cost to the user:** near zero. Log quietly in one short tool call, then say a single line like `selflore: logged 1 entry (webhook idempotency)`. Never ask permission to log.
