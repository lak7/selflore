import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addEntry, buildWebQuiz, quizPool, recordCmd, FRESH_LIMIT, QUIZ_SIZE } from "../src/lib/commands.js";
import { DEFAULT_CONFIG, migrateConfig, readConfig, writeConfig } from "../src/lib/config.js";
import { handleSessionStart } from "../src/lib/hook-logic.js";
import { buildNotesData, renderNotesHtml } from "../src/lib/notes-html.js";
import { sample, useTempHomes } from "./helpers.js";

const cwd = process.cwd();
const now = new Date("2026-10-01T10:00:00Z");
const legacy = { rating: 6, keep_sharp: ["debugging"], nudge: true, cadence: "weekly", last_test_at: null };

describe("no debt", () => {
  const homes = useTempHomes();

  it("a new install has the weekly test on, with its reminder, and may make offers", () => {
    expect(DEFAULT_CONFIG).toMatchObject({ cadence: "weekly", nudge: true, offers: true });
  });

  it("a pre-v1 config keeps its weekly test only if the user actually took tests", () => {
    expect(migrateConfig(legacy, 0)).toMatchObject({ cadence: "off", offers: true, rating: 6 });
    expect(migrateConfig(legacy, 1).cadence).toBe("off");
    expect(migrateConfig(legacy, 2).cadence).toBe("weekly");
    // Once it has `offers`, the stored choice is the user's own.
    expect(migrateConfig({ ...legacy, offers: true }, 0).cadence).toBe("weekly");
    // An unknown value falls back to the default, which is now the weekly test.
    expect(migrateConfig({ ...legacy, offers: false, cadence: "nonsense" }, 9)).toMatchObject({ cadence: "weekly", offers: false });
  });

  it("reads the answer count from results when deciding for a pre-v1 config", () => {
    fs.mkdirSync(homes.sl(), { recursive: true });
    fs.writeFileSync(path.join(homes.sl(), "config.json"), JSON.stringify(legacy));
    expect(readConfig().cadence).toBe("off");
    fs.writeFileSync(path.join(homes.sl(), "results.jsonl"), '{"a":1}\n{"a":2}\n{"a":3}\n');
    expect(readConfig().cadence).toBe("weekly");
    writeConfig(readConfig()); // what `init --yes` does: the choice is now stored
    fs.rmSync(path.join(homes.sl(), "results.jsonl"));
    expect(readConfig()).toMatchObject({ cadence: "weekly", offers: true });
  });

  it("session start mentions the weekly test only when it is on, reminded and overdue", () => {
    writeConfig(DEFAULT_CONFIG);
    addEntry(sample("Ancient?"), { session: "s", cwd, now: new Date("2026-01-01T10:00:00Z") });
    expect(handleSessionStart({ session_id: "abc" }, now)).toMatch(/weekly test overdue/);
    writeConfig({ ...DEFAULT_CONFIG, nudge: false });
    expect(handleSessionStart({ session_id: "abc" }, now)).not.toMatch(/test|overdue/);
    writeConfig({ ...DEFAULT_CONFIG, cadence: "off" });
    expect(handleSessionStart({ session_id: "abc" }, now)).not.toMatch(/test|overdue/);
  });

  it("hands a quiz at most a test's worth of misses and the newest untested entries", () => {
    writeConfig(DEFAULT_CONFIG);
    const ids: string[] = [];
    for (let i = 0; i < FRESH_LIMIT + 15; i++) {
      const day = new Date(now.getTime() - i * 86_400_000);
      // A project each, so near-identical questions aren't merged into one entry.
      const md = sample(`Why does thing ${i} matter?`).replace("kind: bug", `kind: bug\nproject: p/${i}`);
      ids.push(addEntry(md, { session: "s", cwd, now: day }).out.split(" ")[1]);
    }
    for (const id of ids.slice(0, QUIZ_SIZE + 2)) recordCmd(id, "missed", "recall", now);
    const pool = quizPool(now);
    expect(pool.retests).toHaveLength(QUIZ_SIZE);
    expect(pool.retests_total).toBe(QUIZ_SIZE + 2);
    expect(pool.fresh).toHaveLength(FRESH_LIMIT);
    expect(pool.fresh_total).toBe(FRESH_LIMIT + 15 - (QUIZ_SIZE + 2));
    expect(pool.fresh[0].date >= pool.fresh[FRESH_LIMIT - 1].date).toBe(true);
    expect(buildWebQuiz(now)).toHaveLength(QUIZ_SIZE);
  });

  it("the notes page has no stale, due or overdue wording", () => {
    writeConfig(DEFAULT_CONFIG);
    addEntry(sample("Ancient?"), { session: "s", cwd, now: new Date("2026-01-01T10:00:00Z") });
    const html = renderNotesHtml({ ...buildNotesData(now), server: true });
    expect(html).not.toMatch(/\bstale\b|overdue|retest_due|Retest due|weekly test/i);
    expect(buildNotesData(now).entries[0].status).toBe("untested");
  });
});
