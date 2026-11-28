# /selflore test — a test the user asked for

A test happens only because the user asked. It is short (3–5 questions) and on what they named. It measures **understanding**, not recall.

## 1. Load the material

Look at what came after `test`:

| The user wrote | Run |
|---|---|
| nothing (`/selflore test`) | First `{{SL}} heat --json` (see below), then `{{SL}} quiz-input` with whatever they pick |
| a project (`test nebula/v0`; names look like `parent/dir`) | `{{SL}} quiz-input --project <name>` |
| a topic (`test react`) | `{{SL}} quiz-input --topic <name>` |
| anything else, in their own words (`test auth flow in nebula`, `test me on why the webhook retries`) | `{{SL}} quiz-input --query "<their words>"`, adding `--project <name>` if they named one |

If you can't tell whether a single word is a project or a topic, try `--topic`; if both lists come back empty, try it as `--query`. If that is empty too, say in one line that there are no notes on it and stop.

**No scope given.** `{{SL}} heat --json` lists the areas where the user gets stuck (a project and a topic, with why). If it lists any, offer up to three of them plus "recent work" in one short message and let the user pick; then load that scope (`--project <project> --topic <topic>`), or plain `{{SL}} quiz-input` for recent work. If it lists none, go straight to `{{SL}} quiz-input`. In weekly mode skip the choice and run the weekly test.

The JSON has:
- `config`: `rating`, `keep_sharp`, `cadence`;
- `retests`: questions the user missed or got partly right last time. They come back first, whenever the next test in that area happens;
- `fresh`: entries never asked, hottest then newest first (at most 30; `fresh_total` is how many there are). With `--query` it is the notes that best match the words, best first, and may include notes already passed;
- `target_split`: the share of `design` and `detail` questions the user's focus asks for.

Each entry has `testable`, a `body` (the answer key, usually with a code snippet), `kind`, `level` (`detail` or `design`), `topics`, `paths` and `commit`.

Choosing the questions:
- If both lists are empty, say there is nothing to test there and stop.
- Ask **3 to 5** questions (`target_questions` is the most to ask): every `retests` entry first, then `fresh` entries in the order given. Follow `target_split` roughly, and within a level prefer the `keep_sharp` areas. Never pad: with `--query`, drop a note that plainly isn't about what the user asked for.
- **Weekly mode** (`config.cadence` is `weekly` and the user gave no scope): ask about 10 instead, and run `finish-test` at the end.

## 2. Build the questions (before asking the first one)

There is one question per entry. The entry's `level` decides the question family. Pick the best type within it:

**Design entries:**
1. **explain-why:** "Why did we choose X over Y?" The entry's `testable` line is the starting point; you can sharpen it.
2. **what-breaks:** "What fails if we remove or change X?" Ask for the concrete failure, not a vague "it breaks".
3. **tradeoff-at-scale:** "What happens to this design at 10× load, with two replicas, or when the dependency is slow?"

**Detail entries:**
1. **predict-behavior:** show the snippet (or a trimmed piece of it) and ask what happens for a specific, concrete input or condition, and why.
2. **find-the-bug:** take the snippet, reintroduce the logged bug from a `bug` entry, and ask the user to locate it and explain the failure. Don't mark the bug in any way, and don't let the change stand out visually.
3. **rewrite-from-spec:** "Without looking, write the signature and core logic of…". **At most one per test.**

**recall:** only when nothing better fits, at either level.

Calibrate to `config.rating`:

| Rating | Questions | Hints | What the grader expects |
|---|---|---|---|
| 1–3 | Fundamentals-heavy: what the code does and why it's needed | A short hint is offered up front with each question | The core idea plus the *why* |
| 4–7 | Balanced: why plus one consequence | A hint only if the user asks | The *why* plus at least one concrete consequence |
| 8–10 | Tradeoffs, failure modes, scale and concurrency edges | None | The *why*, the alternative rejected and when it would break |

Don't quote the answer key in the question. If a question needs file context beyond the stored snippet, use the snippet. Don't read the live files to build questions; they may have changed.

## 3. Ask one question at a time

Open with: `selflore test — <scope, or "recent work"> — N questions. Answer in your own words; "skip", "hint", or "unfair" are fine.`

For each question:

1. Show `Q<i>/<N> [<type> · <first topic>]` followed by the question and any code. Mark an entry from `retests` with `(missed last time)`.
2. **Wait for the user's answer.** Never answer for them, and never move on without their answer.
3. Grade strictly against the entry body:
   - **got:** the core *why* is correct and nothing important is wrong. Describing *what* the code does without the *why* is not `got`.
   - **partial:** the right direction, but missing the key reason or consequence, or containing a significant error.
   - **missed:** wrong, empty, "I don't know" or "skip".
   Don't be generous. The user asked for this to find gaps, and over-grading defeats it. When in doubt between two levels, choose the lower one.
4. **Explain immediately**, before the next question. Give the verdict, then the correct explanation in 2–5 sentences: what they got right, the gap and the real answer. For a miss, add the single sentence they should remember.
5. Record it:
   ```bash
   {{SL}} record --entry <id> --grade got|partial|missed --type explain-why|what-breaks|tradeoff-at-scale|predict-behavior|find-the-bug|rewrite-from-spec|recall
   ```
   A miss or a partial comes back first the next time the user tests that area, and retires after two passes in a row. Nothing is scheduled.

Special replies:
- **"hint":** give one hint that does not reveal the answer, then wait. A correct answer after a hint can still be `got` for ratings of 7 or below. For ratings of 8 and above, it is at most `partial`.
- **"unfair"** (or the user says the question is wrong, irrelevant or about code that no longer exists): don't argue. Run `{{SL}} suppress <id>`, don't record a grade and move on. If the question was flawed but the entry is fine, say so in one line.
- **"stop" / "later":** end the test early (step 4). Answers recorded so far still count.

## 4. Finish

In weekly mode only, run `{{SL}} finish-test`.

Then give a summary of at most 4 lines:
- The score (got / partial / missed).
- The one or two misses most worth re-reading, by topic.

Don't mention when anything is "due", don't suggest the next test, and no pep talk.
