import { describe, expect, it } from "vitest";
import type { Entry } from "../src/lib/entries.js";
import type { Result } from "../src/lib/results.js";
import { weekOfDate } from "../src/lib/notes.js";
import { computeStats, renderStats } from "../src/lib/stats.js";

const entry = (id: string, date: string, skill: string, project = "acme"): Entry => ({
  id,
  date,
  session: "s",
  project,
  commit: "",
  kind: "bug",
  level: "detail",
  skill,
  topics: [skill],
  origin: "write",
  paths: [],
  sig: "",
  testable: "q?",
  suppressed: false,
  body: "b",
});

const result = (entry_id: string, ts: string, skill: string, grade: Result["grade"], is_retest = false, project = "acme"): Result => ({
  ts,
  entry_id,
  project,
  skill,
  question_type: "explain-why",
  grade,
  is_retest,
});

describe("stats", () => {
  it("weekOfDate returns the local Monday, the same week the notes page uses", () => {
    expect(weekOfDate("2026-10-01")).toBe("2026-09-28"); // Thursday
    expect(weekOfDate("2026-10-04")).toBe("2026-09-28"); // Sunday
    expect(weekOfDate("2026-10-05")).toBe("2026-10-05"); // Monday: a date-only string is a local day, not UTC midnight
    // Late Sunday evening and just after midnight, in whatever zone the tests run in.
    expect(weekOfDate(new Date(2026, 9, 4, 23, 30))).toBe("2026-09-28");
    expect(weekOfDate(new Date(2026, 9, 5, 0, 30))).toBe("2026-10-05");
    expect(weekOfDate(new Date(2026, 9, 5, 0, 30).toISOString())).toBe("2026-10-05");
  });

  it("computes the numbers behind the text, with skills normalised", () => {
    const s = computeStats({
      entries: [entry("a", "2026-09-29", "debugging"), entry("b", "2026-09-30", "react")],
      results: [
        result("a", "2026-10-02T10:00:00Z", "debugging", "got"),
        result("b", "2026-10-02T10:05:00Z", " React ", "missed"),
        result("b", "2026-10-09T10:00:00Z", "react", "got", true),
      ],
      queue: { b: { entry_id: "b", due: ["2026-10-23T00:00:00Z"], streak: 1, added_at: "" } },
      rating: 5,
    });
    expect(s.skills).toEqual(["debugging", "react"]);
    expect(s.overall).toEqual({ pass: 2, total: 3 });
    expect(s.by_skill.react).toEqual({ pass: 1, total: 2 });
    expect(s.by_project.acme).toEqual({ pass: 2, total: 3 });
    expect(s.first).toEqual({ pass: 1, total: 2 });
    expect(s.retest).toEqual({ pass: 1, total: 1 });
    expect(s.weeks.map((w) => [w.week, w.entries, w.total])).toEqual([["2026-09-28", 2, 2], ["2026-10-05", 0, 1]]);
    expect(s.backlog).toBe(1);
  });

  it("renders weekly rows, per-skill pass rates and the rating gap", () => {
    const out = renderStats({
      entries: [entry("a", "2026-09-29", "debugging"), entry("b", "2026-09-30", "architecture"), entry("c", "2026-10-06", "debugging", "other")],
      results: [
        result("a", "2026-10-02T10:00:00Z", "debugging", "got"),
        result("b", "2026-10-02T10:05:00Z", "architecture", "missed"),
        result("b", "2026-10-09T10:00:00Z", "architecture", "got", true),
      ],
      queue: { b: { entry_id: "b", due: ["2026-10-23T00:00:00Z"], streak: 1, added_at: "" } },
      rating: 8,
    });
    // Topic columns are the tested topics, most answered first: architecture (2), debugging (1).
    expect(out).toMatch(/pass:architecture\s+pass:debugging/);
    expect(out).toMatch(/2026-09-28\s+2\s+2\s+50%\s+0%\s+100%/);
    expect(out).toMatch(/2026-10-05\s+1\s+1\s+100%\s+100%\s+–/);
    expect(out).toMatch(/first-attempt pass\s+50%/);
    expect(out).toMatch(/retest pass\s+100%/);
    expect(out).toMatch(/to revisit\s+1 /);
    expect(out).not.toMatch(/due|overdue|backlog/);
    expect(out).toMatch(/self-rating\s+8\/10 \(≈80%\) vs observed 67%/);
  });

  it("filters by project", () => {
    const out = renderStats({
      entries: [entry("a", "2026-09-29", "debugging"), entry("c", "2026-10-06", "debugging", "other")],
      results: [],
      queue: {},
      rating: 5,
      project: "other",
    });
    expect(out).toContain("— other");
    expect(out).not.toContain("2026-09-28");
    expect(renderStats({ entries: [], results: [], queue: {}, rating: 5 })).toMatch(/No selflore data/);
  });
});
