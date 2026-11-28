# Recall: answering from the user's own notes

The user asked how or why something in their code works, and selflore has notes on it. The notes were written when the work was done, so they hold what the code can't: why it was built this way, what was rejected, which bug forced a change. The point is for the **user** to understand their code, so the answer is for them, not background for you.

## 1. Find the notes

If the session context already listed candidates (a block starting `selflore: the user's own notes may answer this question`), start from those ids. Otherwise:

```bash
{{SL}} recall "<the user's question, in their words>"     # this project; add --all for every project
```

Each line is a score (0–1), a date, an id and the note's question. Below about 0.5 a match is usually a coincidence of words. If nothing fits the question, **say nothing about selflore** and answer normally. Never mention a candidate you didn't use.

## 2. Read the ones that fit

```bash
{{SL}} show <id> --session <session_id>
```

`<session_id>` is in the session context (`selflore session_id=…`). Passing it records that this note answered the user, which is how selflore learns what they keep asking about. Only pass it for a note you actually use in your answer; to peek at one, leave it off.

This prints the note and a `code:` line:

| `code:` says | What to do |
|---|---|
| `unchanged since capture` | The note is current. Answer from it. |
| `CHANGED since capture` | Read the files it names before answering. Say what the note recorded, then what is different now. |
| `the files are GONE` | The code it describes may not exist. Say so, and offer to retire the note (`{{SL}} suppress <id>`). |
| `not checked` | You're in a different project folder. Answer from the note and say it's as of that date. |

Read at most the two or three notes that fit best.

## 3. Answer

- **Lead with the why and the date:** "From your notes, Oct 12: you moved dedupe to a `processed_events` table because retries were causing double refunds."
- Then answer the question they actually asked, in 2–6 sentences. Add current code only where it helps.
- **Never state an old note as current fact** when `code:` says changed or gone. "In October it was X; it has since changed to Z" is the useful answer.
- If the note turns out to be wrong or no longer matches anything, say so and offer `{{SL}} suppress <id>`.
- Keep the attribution to that one opening clause. No summary of what selflore is, no list of other notes.

## 4. Don't follow up with a quiz

Answer and stop. Offer a check only when the session context has a `selflore: offer` line for this prompt, and then exactly as that line says: one sentence at the end, once. If the user says no or doesn't reply to it, never bring it up again.
