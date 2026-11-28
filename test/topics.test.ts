import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { toDraft } from "../src/lib/background.js";
import { capturePrompt } from "../src/lib/capture-prompt.js";
import { DEFAULT_CONFIG } from "../src/lib/config.js";
import { addEntry, buildWebQuiz } from "../src/lib/commands.js";
import { isSharp, listEntries, needsTopics, normalizeTopics, parseEntry } from "../src/lib/entries.js";
import { applyRetag, proposeRetag, readProposal, retagCmd } from "../src/lib/retag.js";
import { computeStats } from "../src/lib/stats.js";
import { sample, useTempHomes } from "./helpers.js";

const cwd = process.cwd();
const now = new Date("2026-10-01T10:00:00Z");

function add(word: string, fields: string, project = "acme/api"): string {
  const md = sample(`Why does ${word} matter?`).replace("skill: debugging", fields).replace("kind: bug", `kind: bug\nproject: ${project}`);
  const r = addEntry(md, { session: "s", cwd, now });
  expect(r.out).toMatch(/^logged/);
  return r.out.split(" ")[1];
}

describe("topics", () => {
  const homes = useTempHomes();

  it("are normalised, capped at three, and drop generic words when a real topic is there", () => {
    expect(normalizeTopics([" FastAPI ", "retry  logic", "fastapi", "a", "b"])).toEqual(["fastapi", "retry logic", "a"]);
    expect(normalizeTopics("postgres, Indexes")).toEqual(["postgres", "indexes"]);
    expect(normalizeTopics(["debugging", "celery"])).toEqual(["celery"]);
    expect(normalizeTopics(["debugging"])).toEqual(["debugging"]); // nothing better: kept, and flagged for a re-tag
    expect(normalizeTopics(undefined, "Architecture")).toEqual(["architecture"]);
    expect(needsTopics(["debugging"])).toBe(true);
    expect(needsTopics(["celery"])).toBe(false);
  });

  it("an entry from before topics existed reads as one topic, and its origin is inferred", () => {
    const id = add("alpha", "skill: debugging");
    const e = listEntries().find((x) => x.id === id)!;
    expect(e.topics).toEqual(["debugging"]);
    expect(e.skill).toBe("debugging");
    expect(e.origin).toBe("bugfix"); // kind: bug
  });

  it("stores topics and keeps skill as the first one", () => {
    const id = add("bravo", 'topics: ["Stripe Webhooks", "idempotency"]\norigin: asked');
    const raw = parseEntry(fs.readFileSync(path.join(homes.sl(), "entries", `${id}.md`), "utf8"));
    expect(raw.topics).toEqual(["stripe webhooks", "idempotency"]);
    expect(raw.skill).toBe("stripe webhooks");
    expect(raw.origin).toBe("asked");
  });

  it("a topic scope matches any of an entry's topics", () => {
    add("alpha", 'topics: ["stripe webhooks", "idempotency"]');
    add("bravo", 'topics: ["postgres", "idempotency"]');
    add("charlie", 'topics: ["postgres"]');
    expect(buildWebQuiz(now, { topic: "Idempotency" }).map((q) => q.testable).sort()).toEqual(["Why does alpha matter?", "Why does bravo matter?"]);
    expect(buildWebQuiz(now, { skill: "postgres" })).toHaveLength(2); // the older flag name still works
  });

  it("keep-sharp areas match the kind of work now that they are not topic names", () => {
    expect(isSharp({ topics: ["postgres"], kind: "bug", level: "detail" }, ["debugging"])).toBe(true);
    expect(isSharp({ topics: ["postgres"], kind: "decision", level: "design" }, ["architecture"])).toBe(true);
    expect(isSharp({ topics: ["postgres"], kind: "concept", level: "detail" }, ["debugging", "Postgres"])).toBe(true);
    expect(isSharp({ topics: ["react"], kind: "pattern", level: "detail" }, ["debugging", "postgres"])).toBe(false);
  });

  it("background capture reads topics from the model, falling back to the old skill field", () => {
    const base = { kind: "bug", level: "detail", testable: "Why?", body: "b" };
    expect(toDraft({ ...base, topics: ["Redis", "debugging"] }, "mixed")!.topics).toEqual(["redis"]);
    expect(toDraft({ ...base, skill: "redis" }, "mixed")!.topics).toEqual(["redis"]);
    expect(toDraft(base, "mixed")).toBeNull();
  });

  it("background capture keeps a valid origin and leaves anything else to be inferred", () => {
    const base = { kind: "concept", level: "detail", testable: "Why?", body: "b", topics: ["redis"] };
    expect(toDraft({ ...base, origin: "asked" }, "mixed")!.origin).toBe("asked");
    expect(toDraft({ ...base, origin: "nonsense" }, "mixed")).not.toHaveProperty("origin");
    const prompt = capturePrompt(DEFAULT_CONFIG, DEFAULT_CONFIG.focus);
    expect(prompt).toContain('"origin": "asked"|"bugfix"|"dependency"|"write"');
    expect(prompt).toContain("Lead with what the code alone can't tell anyone");
    expect(prompt).not.toMatch(/weekly test/);
  });

  it("stats follow an entry's current topic, so answers from before a re-tag aren't stranded", () => {
    const id = add("alpha", 'topics: ["postgres"]');
    const s = computeStats({
      entries: listEntries(),
      results: [{ ts: now.toISOString(), entry_id: id, project: "acme/api", skill: "debugging", question_type: "recall", grade: "got", is_retest: false }],
      queue: {},
      rating: 5,
    });
    expect(s.by_skill).toEqual({ postgres: { pass: 1, total: 1 } });
  });
});

describe("retag", () => {
  const homes = useTempHomes();

  // A model that names every note after its first path segment, and one note with a generic word only.
  const fakeAsk = (seen: string[]) => (_system: string, input: string) => {
    seen.push(input);
    const notes = JSON.parse(input.slice(input.indexOf("Notes:") + 6)) as { id: string; paths: string[] }[];
    return JSON.stringify(notes.map((n) => ({ id: n.id, topics: n.id.includes("charlie") ? ["debugging"] : [n.paths[0].split("/")[1], "Retry Logic"] })));
  };

  it("proposes topics only for entries still on generic ones, and changes nothing", () => {
    const a = add("alpha", "skill: debugging");
    const b = add("bravo", "skill: architecture");
    add("charlie", "skill: debugging");
    add("delta", 'topics: ["postgres"]');
    const seen: string[] = [];
    const p = proposeRetag({ ask: fakeAsk(seen), now });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("Known topics: postgres (1)");
    expect(seen[0]).not.toContain("Why does delta matter?"); // already has a real topic
    expect(p.items).toEqual([
      { id: a, from: ["debugging"], topics: ["payments", "retry logic"] },
      { id: b, from: ["architecture"], topics: ["payments", "retry logic"] },
    ]); // charlie's proposal was generic, so it is left alone
    expect(listEntries().find((e) => e.id === a)!.topics).toEqual(["debugging"]);
  });

  it("later batches see the topics earlier batches chose", () => {
    add("alpha", "skill: debugging");
    add("bravo", "skill: debugging");
    const seen: string[] = [];
    proposeRetag({ ask: fakeAsk(seen), batch: 1, now });
    expect(seen[0]).toContain("Known topics: (none yet)");
    expect(seen[1]).toContain("Known topics: payments (1), retry logic (1)");
  });

  it("apply backs the entries up and writes exactly the saved proposal", () => {
    const a = add("alpha", "skill: debugging");
    expect(retagCmd({ apply: true }).code).toBe(1); // nothing proposed yet
    const dry = retagCmd({ ask: fakeAsk([]), now });
    expect(dry.out).toContain("Nothing has changed yet");
    expect(readProposal()!.items).toHaveLength(1);

    const done = retagCmd({ apply: true, now });
    expect(done.out).toMatch(/^Re-tagged 1 entry/);
    const e = listEntries().find((x) => x.id === a)!;
    expect(e.topics).toEqual(["payments", "retry logic"]);
    expect(e.skill).toBe("payments");
    const backups = fs.readdirSync(path.join(homes.sl(), "backups"));
    expect(backups).toHaveLength(1);
    expect(fs.readFileSync(path.join(homes.sl(), "backups", backups[0], `${a}.md`), "utf8")).toContain("skill: debugging");
    expect(readProposal()).toBeNull();
    expect(retagCmd({ ask: fakeAsk([]), now }).out).toContain("Nothing to re-tag");
  });

  it("apply skips entries that have gone since the proposal", () => {
    add("alpha", "skill: debugging");
    expect(applyRetag({ generated_at: "", items: [{ id: "2020-01-01-gone", from: [], topics: ["x"] }] }, now).changed).toBe(0);
  });
});
