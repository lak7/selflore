import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/lib/config.js";
import { sessionStartContext, testOverdue } from "../src/lib/nudge.js";
import { anyTrigger, detectTriggers } from "../src/lib/transcript.js";

let n = 0;
const toolUse = (name: string, input: Record<string, unknown>) => {
  const id = `tu_${++n}`;
  return { id, line: JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } }) };
};
const toolResult = (id: string, content: string, is_error = false) =>
  JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error }] } });
const userText = (text: string) => JSON.stringify({ type: "user", message: { content: text } });

describe("transcript triggers", () => {
  it("ignores trivial sessions", () => {
    const small = toolUse("Edit", { file_path: "/r/a.ts", old_string: "a", new_string: "b" });
    const t = detectTriggers([userText("rename a to b"), small.line, "not json"].join("\n"));
    expect(anyTrigger(t)).toBe(false);
  });

  it("detects a large write, at the bar the intensity sets", () => {
    const w = toolUse("Write", { file_path: "/r/src/big.ts", content: "x\n".repeat(90) });
    expect(detectTriggers(w.line).largeWrites).toEqual(["/r/src/big.ts"]);
    expect(detectTriggers(w.line).edited).toEqual(["/r/src/big.ts"]);
    const small = toolUse("Write", { file_path: "/r/src/small.ts", content: "x\n".repeat(40) });
    expect(anyTrigger(detectTriggers(small.line))).toBe(false); // 40 lines no longer counts on its own
    expect(detectTriggers(small.line, { minLines: 30 }).largeWrites).toEqual(["/r/src/small.ts"]);
  });

  it("ignores writes inside ~/.selflore", () => {
    const w = toolUse("Write", { file_path: "/home/u/.selflore/entries/x.md", content: "x\n".repeat(40) });
    expect(anyTrigger(detectTriggers(w.line))).toBe(false);
  });

  it("detects dependency changes", () => {
    const e = toolUse("Edit", { file_path: "/r/package.json", old_string: "{", new_string: '{"zod": "1"' });
    expect(detectTriggers(e.line).depChanges).toHaveLength(1);
    const b = toolUse("Bash", { command: "npm install zod" });
    expect(detectTriggers(b.line).depChanges).toHaveLength(1);
  });

  it("detects a fail → edit → pass loop but not pass → edit → pass", () => {
    const t1 = toolUse("Bash", { command: "npm test" });
    const fix = toolUse("Edit", { file_path: "/r/a.ts", old_string: "a", new_string: "b" });
    const t2 = toolUse("Bash", { command: "npm test" });
    const loop = [t1.line, toolResult(t1.id, "1 FAILED", true), fix.line, t2.line, toolResult(t2.id, "all passed")];
    expect(detectTriggers(loop.join("\n")).bugFixLoop).toBe(true);

    const noFail = [t1.line, toolResult(t1.id, "ok"), fix.line, t2.line, toolResult(t2.id, "ok")];
    expect(detectTriggers(noFail.join("\n")).bugFixLoop).toBe(false);
  });

  it("reports the files fought with inside each loop, and only those", () => {
    const before = toolUse("Edit", { file_path: "/r/setup.ts", old_string: "a", new_string: "b" });
    const t1 = toolUse("Bash", { command: "npm test" });
    const fixA = toolUse("Edit", { file_path: "/r/src/a.ts", old_string: "a", new_string: "b" });
    const t2 = toolUse("Bash", { command: "npm test" });
    const fixB = toolUse("Edit", { file_path: "/r/src/b.ts", old_string: "a", new_string: "b" });
    const t3 = toolUse("Bash", { command: "npm test" });
    const after = toolUse("Edit", { file_path: "/r/docs.ts", old_string: "a", new_string: "b" });
    const t = detectTriggers(
      [before.line, t1.line, toolResult(t1.id, "1 FAILED", true), fixA.line, t2.line, toolResult(t2.id, "1 FAILED", true), fixB.line, t3.line, toolResult(t3.id, "ok"), after.line].join("\n"),
    );
    expect(t.bugFixLoop).toBe(true);
    expect(t.loopFiles).toEqual(["/r/src/a.ts", "/r/src/b.ts"]);
    expect(t.edited).toEqual(["/r/setup.ts", "/r/src/a.ts", "/r/src/b.ts", "/r/docs.ts"]);
  });

  it("detects an explanation the user asked for: a question, a real answer, no code written", () => {
    const says = (text: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } });
    const long = "Because the handler can be retried by the provider. ".repeat(20); // ~180 words
    const explained = detectTriggers([userText("why does the webhook dedupe on event id?"), says(long)].join("\n"));
    expect(explained.explained).toBe(1);
    expect(anyTrigger(explained)).toBe(true);

    // A short answer, a task, or an answer that came with code is not an explanation.
    expect(detectTriggers([userText("why does the webhook dedupe on event id?"), says("Retries.")].join("\n")).explained).toBe(0);
    expect(detectTriggers([userText("add dedupe to the webhook"), says(long)].join("\n")).explained).toBe(0);
    const edit = toolUse("Edit", { file_path: "/r/a.ts", old_string: "a", new_string: "b" });
    expect(detectTriggers([userText("why does the webhook dedupe on event id?"), says(long), edit.line].join("\n")).explained).toBe(0);

    // Reminders and tool output between the question and the answer don't reset it; a second question counts again.
    const reminder = JSON.stringify({ type: "user", message: { content: [{ type: "text", text: "<system-reminder>x</system-reminder>" }] } });
    const two = detectTriggers([userText("how does the queue retire an entry?"), reminder, says(long), userText("and what does streak mean?"), says(long)].join("\n"));
    expect(two.explained).toBe(2);
  });
});

describe("session start nudge", () => {
  const now = new Date("2026-10-10T00:00:00Z");

  it("is overdue only with entries and a week since the last test (or first entry)", () => {
    expect(testOverdue(DEFAULT_CONFIG, null, now)).toBe(false);
    expect(testOverdue(DEFAULT_CONFIG, "2026-10-08", now)).toBe(false);
    expect(testOverdue(DEFAULT_CONFIG, "2026-10-01", now)).toBe(true);
    expect(testOverdue({ ...DEFAULT_CONFIG, last_test_at: "2026-10-05T00:00:00Z" }, "2026-09-01", now)).toBe(false);
    expect(testOverdue({ ...DEFAULT_CONFIG, last_test_at: "2026-10-01T00:00:00Z" }, "2026-09-01", now)).toBe(true);
  });

  it("always injects the session id; nothing is overdue unless the user opted into a weekly test", () => {
    const weekly = { ...DEFAULT_CONFIG, cadence: "weekly" as const };
    expect(sessionStartContext("abc", DEFAULT_CONFIG, "2026-10-01", now)).toMatch(/^selflore session_id=abc\nselflore capture=background[^\n]*$/);
    expect(sessionStartContext("abc", weekly, "2026-10-01", now)).toMatch(/session_id=abc\nselflore capture=background.*\nselflore: weekly test overdue/);
    expect(sessionStartContext("abc", { ...weekly, nudge: false }, "2026-10-01", now)).not.toMatch(/overdue/);
    expect(sessionStartContext("abc", { ...DEFAULT_CONFIG, capture: "quiet" }, null, now)).toMatch(/capture=quiet/);
  });
});
