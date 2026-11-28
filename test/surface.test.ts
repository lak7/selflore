import { describe, expect, it } from "vitest";
import { addEntry, projectInfo, showCmd, suppressCmd } from "../src/lib/commands.js";
import { DEFAULT_CONFIG, writeConfig } from "../src/lib/config.js";
import { handlePromptSubmit } from "../src/lib/hook-logic.js";
import { readIndex } from "../src/lib/index-cache.js";
import { isQuestion } from "../src/lib/question.js";
import { readSession, updateSession } from "../src/lib/session.js";
import { readSignals } from "../src/lib/signals.js";
import { candidates, projectOf } from "../src/lib/surface.js";
import { useTempHomes } from "./helpers.js";

const cwd = process.cwd();
const day = (n: number) => new Date(Date.UTC(2026, 9, n, 10));

const NOTE = `---
kind: decision
topics: ["stripe", "idempotency"]
paths: ["src/payments/webhook.ts"]
testable: "Why must the Stripe webhook handler be idempotent, and what fails without it?"
---
Retries caused double refunds. Dedupe moved to a processed_events table keyed on event id.
`;
const QUESTION = "why does the stripe webhook handler need to be idempotent?";

function addNote(md = NOTE): string {
  const r = addEntry(md, { session: "capture", cwd, now: day(1) });
  expect(r.code).toBe(0);
  return r.out.split(" ")[1];
}
const ask = (prompt: string, session: string, now: Date) => handlePromptSubmit({ session_id: session, cwd, prompt }, now);

describe("isQuestion", () => {
  it("recognises questions about how or why something works", () => {
    for (const q of [
      "why does this retry twice?",
      "How does the notes server pick a port",
      "explain the retest queue to me",
      "I don't understand the webhook dedupe at all",
      "ok so what does finishTest actually do",
      "this cache thing makes no sense to me",
      "I keep hitting this migration heads error in alembic",
      "is the token checked on every request?",
    ])
      expect(isQuestion(q), q).toBe(true);
  });

  it("leaves tasks, commands and pasted material alone", () => {
    for (const t of [
      "add a button to the settings page",
      "can you fix the host check?",
      "Could you please add retries to the webhook?",
      "/selflore test",
      "<pasted_content>why?</pasted_content>",
      "refactor the queue module and update the tests",
      "",
      `why ${"x".repeat(1600)}?`,
    ])
      expect(isQuestion(t), t.slice(0, 40)).toBe(false);
    expect(isQuestion(undefined)).toBe(false);
  });
});

describe("surfacing", () => {
  useTempHomes();

  it("names the project the way capture does, without running git", () => {
    expect(projectOf(cwd)).toBe(projectInfo(cwd).project);
    expect(projectOf(`${cwd}/src/lib`)).toBe(projectInfo(cwd).project);
  });

  it("hands Claude the matching notes for a question, and nothing for a task", () => {
    writeConfig(DEFAULT_CONFIG);
    const id = addNote();
    const out = ask(QUESTION, "s1", day(2));
    expect(out).toContain("the user's own notes may answer this question");
    expect(out).toContain(`- ${id} (2026-10-01; stripe, idempotency)`);
    expect(out).toContain("show <id> --session s1");
    expect(out).not.toContain("offer");
    expect(ask("add idempotency to the stripe webhook handler", "s1", day(2))).toBe("");
    expect(ask("why is the sky blue?", "s1", day(2))).toBe("");
    expect(candidates(QUESTION, "/").hits).toEqual([]); // another project
    expect(readSignals()).toEqual([]); // being a candidate is not an ask
  });

  it("the index follows the entries", () => {
    writeConfig(DEFAULT_CONFIG);
    expect(readIndex()).toEqual([]);
    const id = addNote();
    expect(readIndex().map((d) => d.id)).toEqual([id]);
    expect(readIndex().map((d) => d.id)).toEqual([id]); // from the cache
    suppressCmd(id);
    expect(readIndex()).toEqual([]);
    expect(ask(QUESTION, "s1", day(2))).toBe("");
  });

  it("offers a check once, on a re-ask a week or more later, and then stays quiet about it", () => {
    writeConfig(DEFAULT_CONFIG);
    const id = addNote();

    // First time: Claude answers from the note. That is the ask.
    expect(ask(QUESTION, "s1", day(2))).not.toContain("offer");
    showCmd(id, { cwd, session: "s1", now: day(2) });
    showCmd(id, { cwd, session: "s1", now: day(2) });
    expect(readSignals()).toEqual([{ type: "ask", ts: day(2).toISOString(), session: "s1", project: projectOf(cwd), entry_id: id }]);

    // Same session again, and a new session too soon: no offer.
    expect(ask(QUESTION, "s1", day(12))).not.toContain("offer");
    expect(ask(QUESTION, "s2", day(5))).not.toContain("offer");

    // A week later, another session: the offer, once.
    const again = ask(QUESTION, "s3", day(10));
    expect(again).toContain(`selflore: offer — a note on this (${id}) already answered them on Oct 2`);
    expect(again).toContain("Second time you've asked about this. Want a 2-minute check?");
    expect(again).toContain('--topic "stripe"');
    expect(readSession("s3").offered).toBe(true);
    expect(ask(QUESTION, "s3", day(10))).not.toContain("offer");

    // Other sessions: snoozed for 30 days, then possible again.
    expect(ask(QUESTION, "s4", day(20))).not.toContain("offer");
    expect(ask(QUESTION, "s5", new Date(Date.UTC(2026, 10, 12, 10)))).toContain("selflore: offer");
  });

  it("makes no offer when offers are off, or when this session already made one", () => {
    const id = addNote();
    showCmd(id, { cwd, session: "s1", now: day(2) });
    writeConfig({ ...DEFAULT_CONFIG, offers: false });
    const off = ask(QUESTION, "s2", day(10));
    expect(off).toContain("may answer this question");
    expect(off).not.toContain("offer");

    writeConfig(DEFAULT_CONFIG);
    updateSession("s3", { offered: true });
    expect(ask(QUESTION, "s3", day(10))).not.toContain("offer");
    expect(readSignals().filter((s) => s.type === "offer")).toEqual([]);
  });

  it("still delivers the quiet-mode capture hint, alongside any notes", () => {
    writeConfig({ ...DEFAULT_CONFIG, capture: "quiet" });
    addNote();
    updateSession("s1", { pending: "changes to a.ts" });
    const out = ask(QUESTION, "s1", day(2));
    expect(out).toContain("may answer this question");
    expect(out).toContain("recent work had changes to a.ts");
    expect(readSession("s1").pending).toBeNull();
    expect(ask("carry on", "s1", day(2))).toBe("");
  });
});
