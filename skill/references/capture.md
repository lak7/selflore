# Capturing an entry

## Format

Write one markdown entry with frontmatter and pipe it to `entry add`. `id`, `date`, `session`, `project` and `commit` are filled in automatically.

~~~bash
{{SL}} entry add --session <session_id> <<'LORE'
---
kind: bug                 # bug | decision | concept | pattern
level: detail             # detail | design (must match the effective focus)
topics: ["stripe webhooks", "idempotency"]   # 1–3: the technology first, then the concept
paths: ["src/payments/webhook.ts"]
testable: "Why must the Stripe webhook handler be idempotent, and what fails without it?"
---
Retries caused double refunds. In-memory dedupe fails across pods;
moved to a processed_events table keyed on event id.

```ts
export async function handleWebhook(evt: Stripe.Event) {
  const inserted = await db.processedEvents.insertIgnore({ id: evt.id });
  if (!inserted) return; // already handled
  await applyRefund(evt);
}
```
LORE
~~~

Run it from the project's working directory so `project` and `commit` are detected.

## Field rules

- **kind**
  - `bug`: something was root-caused and fixed.
  - `decision`: a tradeoff was made, either by you or after the user corrected you.
  - `concept`: an idea the user needs, such as how an API or library actually behaves.
  - `pattern`: a reusable structure that entered the codebase.
- **level** (check `{{SL}} focus` first):
  - `detail`: language, library or API specifics. Good: "What does this `await` inside `forEach` actually do, and why did the writes run out of order?" Bad: "Which method sorts the array?"
  - `design`: architecture and tradeoffs. Good: "Why a queue instead of cron here, and what breaks with two replicas?" Bad: "What is the queue library called?"
  - If the focus is `details` or `design`, log only that level. In `mixed`, tag each entry honestly.
- **topics:** 1 to 3, lowercase. First the technology, library or subsystem (`postgres`, `fastapi`, `stripe webhooks`), then the concept (`idempotency`, `retry logic`, `race condition`). This is how the user finds and groups notes later, so reuse a topic the project already has (`{{SL}} entry list` shows them) before inventing one. Never a kind of work: not `architecture`, `debugging`, `fundamentals` or `design`.
- **origin** (optional): `asked` when the user asked for this explanation, `bugfix` when something failed and was root-caused, `dependency` for a new or changed library, `write` otherwise. Left out, it is inferred from the kind.
- **paths:** the files involved, relative to the repo root.
- **testable:** a single question written *now*, while context is fresh. It should test understanding, not trivia:
  - Good: "Why X over Y?", "What breaks if…?", "What happens when the input is…?", "Where would this fail under concurrency?"
  - Bad: "What is the name of the function that…?", "Which file contains…?"
- **Body:** at most ~120 words. Lead with what the code alone can't tell anyone: why it was done this way, what was rejected, which bug or constraint forced it. Then what the code does, only as much as the why needs. This is the note the user reads later and the answer key a test is graded against, so include the facts a correct answer must contain.
- **Snippet (strongly recommended):** one fenced code block of at most 40 lines with the essential code *as it is now*. The weekly test uses it for predict-behavior and find-the-bug questions, even after the file changes. For a `bug` entry, include the **fixed** code and name the original bug in the prose.

## Responses from `entry add`

- `logged <id> [level]`: done. Tell the user in one line.
- `updated <id> (merged …)`: the moment was close to an existing untested entry, which has been refreshed. Also done.
- `entry rejected: …`: fix the listed problems and retry once. If there's no good `testable` line, drop the entry.

## Choosing what to log

When several moments are candidates, prefer:
1. Something the user asked to have explained. They have just said what they didn't know. (Skip one-line facts: what a flag does, where a file lives.)
2. Bugs and corrected decisions. These are the moments the user is most likely to have missed.
3. A match with the user's `keep_sharp` areas and the effective focus.

Prefer one deep entry over two shallow ones.
