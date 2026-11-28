import { describe, expect, it } from "vitest";
import { knownTopics } from "../src/lib/background.js";
import { capturePrompt } from "../src/lib/capture-prompt.js";
import { addEntry, buildWebQuiz, quizInput, recordCmd } from "../src/lib/commands.js";
import { DEFAULT_CONFIG, readConfig } from "../src/lib/config.js";
import { listEntries, normalizeSkill } from "../src/lib/entries.js";
import { buildNotesData, renderNotesHtml } from "../src/lib/notes-html.js";
import { handle, type Req } from "../src/lib/server.js";
import { sample, useTempHomes } from "./helpers.js";

const cwd = process.cwd();
const now = new Date("2026-10-01T10:00:00Z");
const old = new Date("2026-08-01T10:00:00Z"); // stale by `now`

function add(word: string, over: { skill?: string; project?: string; date?: Date; path?: string } = {}): string {
  let md = sample(`Why does ${word} matter?`).replace("skill: debugging", `skill: ${over.skill ?? "debugging"}`);
  if (over.project) md = md.replace("kind: bug", `kind: bug\nproject: ${over.project}`);
  if (over.path) md = md.replace("src/payments/webhook.ts", over.path);
  const r = addEntry(md, { session: "s", cwd, now: over.date ?? now });
  expect(r.code).toBe(0);
  return r.out.split(" ")[1];
}

const opts = { port: 4321, token: "secret", now };
const req = (over: Partial<Req>): Req => ({ method: "GET", url: "/", host: "127.0.0.1:4321", token: "secret", body: "", ...over });

describe("skill names", () => {
  useTempHomes();

  it("are normalised when stored and when read", () => {
    expect(normalizeSkill("  React  Query ")).toBe("react query");
    add("alpha", { skill: "Celery" });
    expect(listEntries()[0].skill).toBe("celery");
  });

  it("the capture prompt asks the model to reuse the project's topics, never a kind of work", () => {
    add("alpha", { skill: "postgres", project: "acme/api" });
    add("bravo", { skill: "Postgres", project: "acme/api", path: "src/b.ts" });
    add("charlie", { skill: "react", project: "elsewhere" });
    add("delta", { skill: "debugging", project: "acme/api", path: "src/d.ts" });
    const known = knownTopics("acme/api");
    expect(known).toEqual(["postgres", "react"]); // this project's first, then other projects'; "debugging" is not a topic
    const prompt = capturePrompt(DEFAULT_CONFIG, DEFAULT_CONFIG.focus, known);
    expect(prompt).toContain("Reuse these when they fit, spelled exactly: postgres, react");
    expect(prompt).toContain('"topics": ["<technology>", "<concept>"]');
    expect(capturePrompt(DEFAULT_CONFIG, DEFAULT_CONFIG.focus)).not.toContain("Reuse these");
  });
});

describe("cluster tests", () => {
  useTempHomes();

  it("nothing goes stale, and a scope narrows the pool to that project or topic", () => {
    add("alpha", { project: "acme/api" });
    add("bravo", { project: "acme/api", date: old });
    add("charlie", { project: "acme/web", skill: "react" });
    add("delta", { project: "acme/web", skill: "react", date: old });

    // Two of these are months old. They are still there to be asked.
    expect(buildWebQuiz(now)).toHaveLength(4);
    expect(JSON.parse(quizInput(now).out)).toMatchObject({ fresh_total: 4, retests_total: 0 });
    expect(quizInput(now).out).not.toContain("stale");

    expect(buildWebQuiz(now, { project: "acme/api" }).map((q) => q.testable).sort()).toEqual(["Why does alpha matter?", "Why does bravo matter?"]);
    expect(buildWebQuiz(now, { skill: "React" }).map((q) => q.testable).sort()).toEqual(["Why does charlie matter?", "Why does delta matter?"]);
    expect(buildWebQuiz(now, { project: "acme/api", skill: "react" })).toEqual([]);

    const scoped = JSON.parse(quizInput(now, { project: "acme/web" }).out);
    expect(scoped.fresh).toHaveLength(2);
    expect(scoped.fresh_total).toBe(2);
  });

  it("serves a scoped quiz, and a scoped answer does not count as the weekly test", () => {
    const a = add("alpha", { project: "acme/api" });
    const b = add("bravo", { project: "acme/web" });
    const quiz = JSON.parse(handle(req({ url: "/api/quiz?project=acme%2Fapi" }), opts).body).questions;
    expect(quiz.map((q: { id: string }) => q.id)).toEqual([a]);

    const answer = (id: string, scoped?: boolean) =>
      handle(req({ method: "POST", url: "/api/answer", body: JSON.stringify({ entry_id: id, grade: "got", scoped }) }), opts).status;
    expect(answer(a, true)).toBe(200);
    expect(readConfig().last_test_at).toBeNull();
    expect(answer(b)).toBe(200);
    expect(readConfig().last_test_at).toBe(now.toISOString());
  });
});

describe("notes page data for the graph and stats views", () => {
  useTempHomes();

  it("carries the last grade, attempts, links and trimmed results", () => {
    const a = add("alpha");
    const b = add("bravo");
    const c = add("charlie", { path: "lib/far/away.ts" });
    recordCmd(a, "missed", "recall", now);
    recordCmd(a, "got", "recall", new Date("2026-10-08T10:00:00Z"));
    recordCmd(b, "partial", "recall", now);

    const data = buildNotesData(new Date("2026-10-09T10:00:00Z"));
    const byId = Object.fromEntries(data.entries.map((e) => [e.id, e]));
    expect(byId[a]).toMatchObject({ last_grade: "got", attempts: 2 });
    expect(byId[b]).toMatchObject({ last_grade: "partial", attempts: 1 });
    expect(byId[c]).toMatchObject({ last_grade: null, attempts: 0 });
    expect(data.links).toContainEqual([a, b].sort()); // same file
    expect(data.results).toEqual([
      { entry_id: a, week: "2026-09-28", grade: "missed", is_retest: false },
      { entry_id: a, week: "2026-10-05", grade: "got", is_retest: true },
      { entry_id: b, week: "2026-09-28", grade: "partial", is_retest: false },
    ]);

    const html = renderNotesHtml(data);
    expect(html).toContain('id="gcanvas"');
    expect(html).toContain('id="viewseg"');
    expect(html).toContain('id="statsview"');
    expect(html).toContain("function selfloreGraph(");
  });
});
