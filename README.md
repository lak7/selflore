<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/selflore-mark.png">
    <img src="public/selflore-mark-dark.png" alt="The selflore logo: an S above the pages of an open book" width="128">
  </picture>
</p>

<h1 align="center">SelfLore</h1>

<p align="center"><strong>Ship with Claude. Still know your shit.</strong></p>

<p align="center">
  <img src="public/3d-map.png" alt="The selflore heat map: you in the middle, your topics around you, and every note as a dot that runs from slate where you're settled to glowing red where you get stuck" width="760">
</p>

<p align="center">
  <a href="https://deepwiki.com/lak7/selflore"><img src="https://img.shields.io/badge/Ask-DeepWiki-1f6feb" alt="Ask DeepWiki"></a>
</p>

When Claude writes the code, fixes the bug and makes the call, the work gets done and you learn nothing. A month later you can't explain your own codebase, and the next time it breaks you ask Claude again.

selflore is a Claude Code skill that keeps you the engineer, not just the person approving diffs:

- **It catches what you should have learned.** While you work, it notes what Claude built for you and why: the bug that was root-caused, the tradeoff that was made, the thing you had to ask about.
- **It shows where you're leaning on Claude.** Asking about the same thing twice, or the same code breaking on you again and again, marks a place you get stuck. The heat map shows all of them at a glance.
- **It tests you.** A short weekly test on what Claude did for you that week, and a test on any area whenever you ask. Each miss is explained, and comes back next time until you get it.
- **It answers from what you were already told.** Ask "why does this retry twice?" and Claude answers from your notes, with the date, checked against today's code, so you see you've asked before.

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
- **the weekly test**: on with a reminder (default), on without one, or off;
- whether selflore may offer a 2-minute check (default: yes).

Re-run `init` at any time to change your answers. Your data is kept. Restart any open Claude Code sessions afterwards.

## Use

Work normally. selflore never stops you mid-task; the learning happens around the work, not in the middle of it.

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

**It tests you.** Once a week, `/selflore test` asks about 10 questions on that week's work (a one-line reminder at the start of a session tells you when it is due; turn the reminder or the test off in `init`). Any time, `/selflore test auth flow in nebula`, or a project, or a topic. Three to five questions, graded straight away, each miss explained. A question you miss comes back first the next time you test that area. A bare `/selflore test` suggests the areas where you get stuck and lets you pick.

| Command | What it does |
|---|---|
| ask in plain words, or `/selflore recall <question>` | Answers from your notes, with the date, checked against the current code. |
| `/selflore test [anything]` | A short test on a project (`nebula/v0`), a topic (`react`) or anything in your own words. Say `unfair` to drop a question for good. |
| `/selflore notes` | Opens your notes in the browser: **Map**, **Notes** and **Stats**. In the terminal: `npx selflore notes` (`--project <name>`, or `--text` for plain text, with `--all` for every week). |
| `/selflore stats` | Where you get stuck and why, then how your tests went. |
| `/selflore log` | Write a note by hand. Also covers work done outside Claude Code. |
| `/selflore focus` | What gets captured: `details`, `design` or `mixed`, globally or per project. |

### `selflore notes`

```bash
npx selflore notes     # or /selflore notes inside Claude Code
```

Opens a page in your browser that shows what you know and where you get stuck, with **Map**, **Notes** and **Stats** tabs and a **Test me** button.

<p align="center">
  <img src="public/selflore-ss.png" alt="The selflore notes page: the 3D heat map of your projects, with a list of where you get stuck beside it" width="900">
</p>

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

**Upgrading from 0.1.** Run `npx selflore init`. Your notes are kept. Notes from before topics existed are tagged `architecture` or `debugging`; `npx selflore retag` proposes real topics for them (it changes nothing), and `npx selflore retag --apply` writes them after backing the notes up. An old config keeps the weekly test only if you had actually been taking it; re-running `init` lets you turn it on.

## Remove

```bash
npx selflore remove           # remove skill + hooks, keep data
npx selflore remove --purge   # remove everything
```

## Telemetry

The `npx selflore` CLI sends one anonymous event per command: the command name, which known flags were used (names only, such as `--yes`; never their values), the focus mode for `focus`, whether it succeeded, the error type if it crashed (such as `TypeError`; never the message), how long it took, the selflore version, Node version, platform, architecture, whether it ran on CI, whether this was the first run on the machine, and a random ID stored in `~/.selflore/telemetry.json`. It never sends your notes, prompts, code, file paths, repo or project names, usernames or hostnames. The Claude Code hooks send nothing.

Turn it off with either:

```bash
SELFLORE_TELEMETRY_DISABLED=1 npx selflore init
DO_NOT_TRACK=1 npx selflore init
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
```

MIT

## License

[MIT](LICENSE)
