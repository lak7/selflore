# selflore

**Your agent wrote it. selflore remembers why.**

selflore is a Claude Code skill. While you work, it keeps dated notes on what Claude built for you and why: the bug that was root-caused, the tradeoff that was made, the thing you asked to have explained. Later, when you ask "why does this retry twice?", Claude answers from your own notes, with the date, checked against today's code.

Nothing is ever due. There is no weekly test unless you ask for one. selflore reads what you understand from what you do: asking about the same thing again, or the same code breaking on you again, marks it as a place you get stuck. You test yourself only on what you pick.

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
- whether you also want a weekly test (default: no);
- whether selflore may offer a 2-minute check (default: yes).

Re-run `init` at any time to change your answers. Your data is kept. Restart any open Claude Code sessions afterwards.

## Use

Work normally. selflore never interrupts a task.

**It captures.** After turns with real work, a separate headless Claude reads the new part of the session and writes notes. What counts:
- something you asked to have explained (the strongest signal: you just said what you didn't know);
- a bug root-caused and fixed (a test failed, was fixed, passed);
- a new dependency;
- a large piece of code with a real decision in it.

Each note has 1–3 topics (`stripe`, `idempotency`), the files it is about, a question, and a short body that leads with the why. Near-duplicates are merged. Capture modes: **background** (default), **quiet** (Claude logs at a natural pause, no extra call) or **off** (only `/selflore log`).

**It answers.** Ask how or why something in your code works. If your notes cover it, Claude answers from them: "From your notes, Oct 12: you moved dedupe to a table because retries were causing double refunds." If the files changed since the note was written, Claude reads them and tells you what is different. If nothing matches, selflore says nothing.

**It notices.** Two things mark an area as a place you get stuck:
- you ask about something a note already answered, a week or more later;
- a test fails, gets fixed and passes again in the same file or folder, in three different sessions within 60 days.

When that happens, selflore says so once ("Third time `src/auth/token.ts` has bitten you. Want the 2-minute version?"). At most one offer per session, never twice about the same thing in a month, and you can turn offers off.

**It tests you when you ask.** `/selflore test auth flow in nebula`, or a project, or a topic. Three to five questions, graded straight away, each miss explained. A question you miss comes back first the next time you test that area. A bare `/selflore test` suggests the areas where you get stuck and lets you pick.

| Command | What it does |
|---|---|
| ask in plain words, or `/selflore recall <question>` | Answers from your notes, with the date, checked against the current code. |
| `/selflore test [anything]` | A short test on a project (`nebula/v0`), a topic (`react`) or anything in your own words. Say `unfair` to drop a question for good. |
| `/selflore notes` | Opens your notes in the browser: **Map**, **Notes** and **Stats**. In the terminal: `npx selflore notes` (`--project <name>`, or `--text` for plain text, with `--all` for every week). |
| `/selflore stats` | Where you get stuck and why, then the results of the tests you chose to take. |
| `/selflore log` | Write a note by hand. Also covers work done outside Claude Code. |
| `/selflore focus` | What gets captured: `details`, `design` or `mixed`, globally or per project. |

**The map.** The page opens on a 3D heat map of all your notes: you → projects (or topics) → notes, with a short "Where you get stuck" list beside it. Colour and size are heat: dim slate where things are settled, through amber, to red where you get stuck, and only a stuck note glows. A small hollow dot has no signal yet. It turns slowly and holds still while your pointer is over it. Drag to rotate, pinch or ⌘ + scroll to zoom, click a dot to see why it is the colour it is. **Flat** switches to a 2D view that is easier to read; **Labels** off gives you a picture with no project text in it. The 3D renderer ships with selflore; the page loads nothing from the internet.

**Notes** is the same notes as text: search, filters, newest or stuck first. Each note is one line and opens in place with its answer, code, files and the reasons for its heat. Notes are grouped by week (or by how stuck); the newest groups start open, older ones are folded to a heading with a count, and a long group shows its first 15.

**Stats** starts with what you have: notes per week, and your biggest projects and topics. Beside it, one bar splits your notes by heat, with the warmest areas under it. Test results come last, and show percentages only after 5 answers (3 per topic or project), so one right answer never reads as 100%. Click a week, a project, a topic or an area to see those notes.

**Testing from the browser.** **Test me** runs a self-graded test: write your answer, reveal the note, grade yourself. Filter to a project or topic, or search, and the button tests just that. Every grade is saved the moment you click.

**Focus** sets what gets captured:

```bash
selflore focus design                     # global
selflore focus details --project          # just this repo (e.g. while learning a new language)
selflore focus mixed --balance design     # mostly design
selflore focus --reset --project          # back to the global setting
```

**Upgrading from 0.1.** Run `npx selflore init`. Your notes are kept. Notes from before topics existed are tagged `architecture` or `debugging`; `npx selflore retag` proposes real topics for them (it changes nothing), and `npx selflore retag --apply` writes them after backing the notes up. The weekly test is switched off unless you had actually been taking it.

## Remove

```bash
npx selflore remove           # remove skill + hooks, keep data
npx selflore remove --purge   # remove everything
```

## How it works

- **Skill** at `~/.claude/skills/selflore/`. Claude answers from notes, writes entries, builds and grades tests.
- **Hooks** are merged into `~/.claude/settings.json`; existing hooks are never touched, and a backup is written to `settings.json.selflore-bak`.
  - `SessionStart` gives Claude the session id and capture mode, and mentions background captures.
  - `Stop` never blocks. It looks at the work since the last capture, starts a background capture when there is something worth keeping, and logs fail → fix → pass loops and trouble-free edits.
  - `UserPromptSubmit` checks whether your prompt is a question your notes may answer, and hands Claude up to three candidates. No model call, no network; it adds nothing when there is no match.
- **Heat** is one number per note, from settled to stuck, or none when there is no signal. Re-asks, loops and missed answers heat a note; passed answers and trouble-free edits cool it; everything fades with a 30-day half-life.
- **Notes server:** `selflore notes` starts a small local server (127.0.0.1 only, with a random token in the URL) so the in-page test can save answers. It stops by itself after 30 minutes with no use.
- **Data** lives globally in `~/.selflore/`, because understanding spans projects:

```
~/.selflore/
  config.json        rating, keep_sharp, capture_intensity, focus, projects, capture, capture_model, cadence, offers
  entries/           YYYY-MM-DD-slug.md   (frontmatter + ≤120 words + an optional code snippet)
  signals.jsonl      asks, loops, trouble-free edits and offers: what heat is read from
  results.jsonl      one line per graded answer
  queue.json         questions to ask first next time
  backups/           copies of entries/ made by `retag --apply`
  state/             per-session capture progress, recall index, background-capture log
  app/               the runtime the hooks call
```

Each note stores its question, a code snippet, the commit and a fingerprint of its files, so selflore can tell whether the code has moved on.

## Develop

```bash
npm install
npm run build        # tsc, then bundles the 3D graph into dist/vendor
npm test
SELFLORE_HOME=/tmp/sl CLAUDE_HOME=/tmp/cl node dist/cli.js init --yes   # sandboxed install
npm run demo         # 62 made-up notes with signals and test results, opened in the browser
```

`npm run demo` builds a throwaway install in `~/selflore-demo` (`--dir` to change it) and never touches `~/.selflore`. The notes are in `scripts/demo/notes.txt`. It also makes one small git repo per made-up project, so you can try the whole thing in Claude Code: `cd ~/selflore-demo/projects/acme/checkout && SELFLORE_HOME=~/selflore-demo/home claude`.

MIT
