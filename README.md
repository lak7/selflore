# selflore

**Own what your agent builds.**

selflore is a Claude Code skill. It captures the moments where Claude did real work *for* you (a bug root-caused, a tradeoff made, a 40-line module you never read), then tests you on them once a week. Misses come back at +7 and +21 days until they stick. Getting it wrong is the feature.

## Install

```bash
npx selflore init
```

A few questions:
- a self-rating from 1 to 10 (←/→ on a scale, starting at 5);
- what you want to keep sharp;
- **capture intensity** (light, normal or thorough);
- **focus**: details, design or mixed, plus a balance if you pick mixed;
- **how capture happens**: background, quiet or off;
- the model for background capture;
- whether you want a nudge when a test is overdue.

 Re-run `init` at any time to change your answers. Your data is kept. Restart any open Claude Code sessions afterwards.

## Use

Work normally. selflore never interrupts you:
- **background** (default): after turns with real code work, a separate headless Claude reads the new part of the session and writes entries. Your next session starts with a one-line "captured N entries" mention.
- **quiet**: Claude gets a one-line hint with your next message and logs at a natural pause.
- **off**: only `/selflore log`.

There's no cap. Near-duplicates are merged into the existing entry. Entries untested for 3 weeks drop out of the weekly quiz but stay in notes, marked stale. A cluster test (below) brings them back.

**Focus** sets what gets captured:
- `details`: language and library specifics;
- `design`: architecture and tradeoffs;
- `mixed`: both, with a balance you choose.

It's set globally and can be overridden per project; the project setting wins:

```bash
selflore focus design                     # global
selflore focus details --project          # just this repo (e.g. while learning a new language)
selflore focus mixed --balance design     # mostly design
selflore focus --reset --project          # back to the global setting
```

| Command | What it does |
|---|---|
| `/selflore test` | Weekly quiz, about 10 questions and about 20 minutes. Add a project or skill (`/selflore test nebula/v0`, `/selflore test react`) for a short cluster test on just that; it includes stale entries and doesn't count as the weekly test. Each answer is graded immediately as got it, partial or missed, with an explanation. Say `unfair` to drop a question for good. |
| `/selflore log` | Log the current thing manually. Also covers work done outside Claude Code. |
| `/selflore notes` | Opens a page in your browser with everything captured this week, grouped by day, with answers hidden until you click. You can browse weeks and filter. Three views: **List**, **Graph** and **Stats**. In the terminal, run `npx selflore notes` (`--all`, `--project <name>`, or `--text` for plain text). |
| `/selflore focus` | Same as `selflore focus` above, from inside Claude Code. |
| `/selflore stats` | Weekly table: entries, questions, pass rate overall and by skill, retest backlog, and self-rating vs. observed pass rate. |

**Testing from the browser.** The notes page has a **Take test** button. It picks the same questions as `/selflore test` (due retests first, then fresh entries). For each one you write your answer, reveal the answer key and grade yourself: got it, partial or missed. Each grade is saved the moment you click, so you can stop at any point: answered questions count, and unanswered ones come back next time. **Skip** records nothing. **Unfair question** drops the entry for good. No model is called here, so the grading is up to you; `/selflore stats` shows how many answers were self-graded.

**The graph.** The Graph view draws you → hubs → entries, with related entries (same files, or similar questions) joined by dashed lines. Group the hubs by project, skill or kind. Each dot shows how well you know that entry: got it, partial, missed, untested or stale, by colour and shape, so the picture is a map of your gaps. Search and filters prune it live. Click a dot for the entry, or a hub for its counts and **Test this cluster**. The same cluster test is offered in the List view whenever a project or skill filter is on.

**Stats in the page.** The Stats view shows pass rates by level, skill, project and week for the entries in view.

## Remove

```bash
npx selflore remove           # remove skill + hooks, keep data
npx selflore remove --purge   # remove everything
```

## How it works

- **Skill** at `~/.claude/skills/selflore/`. Claude writes entries, builds quizzes and grades answers.
- **Hooks** are merged into `~/.claude/settings.json`; existing hooks are never touched, and a backup is written to `settings.json.selflore-bak`.
  - `SessionStart` gives Claude the session id and capture mode, mentions background captures, and (if enabled) reminds you when a test is overdue.
  - `Stop` never blocks. It looks only at work since the last capture: real code changes (not docs, reports or one-off scripts), new dependencies, and fail → fix → pass loops. It then starts a background capture or, in quiet mode, leaves a hint.
  - `UserPromptSubmit` delivers that hint in quiet mode.
- **Notes server:** `selflore notes` starts a small local server (127.0.0.1 only, with a random token in the URL) so the in-page test can save answers. It stops by itself after 30 minutes with no use.
- **Data** lives globally in `~/.selflore/`, because learning spans projects:

```
~/.selflore/
  config.json        rating, keep_sharp, capture_intensity, focus, projects, capture, capture_model, nudge, last_test_at
  entries/           YYYY-MM-DD-slug.md   (frontmatter + ≤120 words + an optional code snippet)
  results.jsonl      one line per graded answer
  queue.json         retest due dates
  state/             per-session capture progress, background-capture log
  app/               the runtime the hooks call
```

Each entry stores the `testable` question written at capture time, while context is fresh. It also stores a code snippet and the commit SHA, so quiz questions still work after the code moves on.

## Develop

```bash
npm install
npm run build
npm test
SELFLORE_HOME=/tmp/sl CLAUDE_HOME=/tmp/cl node dist/cli.js init --yes   # sandboxed install
```

MIT
