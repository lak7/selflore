import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addEntry, buildWebQuiz, heatCmd, recordCmd, statsCmd } from "../src/lib/commands.js";
import { DEFAULT_CONFIG, writeConfig } from "../src/lib/config.js";
import type { Entry } from "../src/lib/entries.js";
import { computeHeat, groupHeat, hotAreas, HOT } from "../src/lib/heat.js";
import { buildNotesData, recentActivity, renderNotesHtml } from "../src/lib/notes-html.js";
import { handlePromptSubmit, handleStop } from "../src/lib/hook-logic.js";
import type { Result } from "../src/lib/results.js";
import { readSession } from "../src/lib/session.js";
import { readSignals, type Signal } from "../src/lib/signals.js";
import { inArea, readPending, struggleArea } from "../src/lib/struggle.js";
import { useTempHomes } from "./helpers.js";

const now = new Date(2026, 10, 1, 12); // 1 Nov 2026, local
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const dateOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const entry = (id: string, over: Partial<Entry> = {}): Entry => ({
  id,
  date: dateOf(ago(5)),
  session: "s",
  project: "acme/api",
  commit: "",
  kind: "decision",
  level: "design",
  skill: "auth",
  topics: ["auth"],
  origin: "write",
  paths: [`src/${id}.ts`],
  sig: "",
  testable: `Why ${id}?`,
  suppressed: false,
  body: "b",
  ...over,
});
const result = (entry_id: string, grade: Result["grade"], days: number): Result => ({
  ts: ago(days).toISOString(),
  entry_id,
  project: "acme/api",
  skill: "auth",
  question_type: "recall",
  grade,
  is_retest: false,
});
const heatOf = (entries: Entry[], results: Result[] = [], signals: Signal[] = []) => computeHeat({ entries, results, signals, now });

describe("heat", () => {
  it("is neutral with no signal: never cool by default", () => {
    const h = heatOf([entry("a")]).get("a")!;
    expect(h).toEqual({ heat: null, why: [] });
  });

  it("starts warm when the user asked for the explanation or it came from a bug fix", () => {
    const h = heatOf([entry("asked", { origin: "asked" }), entry("bug", { origin: "bugfix" }), entry("plain")]);
    expect(h.get("asked")!.heat).toBeGreaterThan(0.6);
    expect(h.get("asked")!.heat).toBeLessThan(0.75); // warm, not hot
    expect(h.get("asked")!.why).toEqual(["you asked to have this explained"]);
    expect(h.get("bug")!.heat).toBeGreaterThan(0.55);
    expect(h.get("plain")!.heat).toBeNull();
  });

  it("misses and re-asks heat an entry; passes and trouble-free edits cool it", () => {
    const ask = (days: number, session: string): Signal => ({ type: "ask", ts: ago(days).toISOString(), session, project: "acme/api", entry_id: "re" });
    const h = heatOf(
      [entry("missed"), entry("passed"), entry("re"), entry("touched")],
      [result("missed", "missed", 2), result("passed", "got", 2)],
      [ask(12, "s1"), ask(2, "s2"), { type: "touch", ts: ago(1).toISOString(), session: "s3", project: "acme/api", paths: ["src/touched.ts"] }],
    );
    expect(h.get("missed")!.heat).toBeGreaterThan(0.85);
    expect(h.get("missed")!.why[0]).toMatch(/^missed in a test \(/);
    expect(h.get("passed")!.heat).toBeLessThan(0.2);
    expect(h.get("passed")!.why[0]).toMatch(/^answered right/);
    expect(h.get("re")!.heat).toBeGreaterThan(0.8);
    expect(h.get("re")!.why[0]).toMatch(/^asked about it again/);
    expect(h.get("touched")!.heat).toBeLessThan(0.5);
  });

  it("a loop heats the notes on those files, in that project only", () => {
    const loop: Signal = { type: "loop", ts: ago(1).toISOString(), session: "s1", project: "acme/api", paths: ["src/a.ts"] };
    const h = heatOf([entry("a"), entry("b"), entry("a2", { project: "other/x", paths: ["src/a.ts"] })], [], [loop]);
    expect(h.get("a")!.heat).toBeGreaterThan(0.7);
    expect(h.get("b")!.heat).toBeNull();
    expect(h.get("a2")!.heat).toBeNull();
  });

  it("fades: old evidence loses its pull and ends up neutral", () => {
    const fresh = heatOf([entry("x")], [result("x", "missed", 1)]).get("x")!.heat!;
    const month = heatOf([entry("x")], [result("x", "missed", 30)]).get("x")!.heat!;
    expect(month).toBeLessThan(fresh);
    expect(month).toBeGreaterThan(0.5);
    expect(heatOf([entry("x")], [result("x", "missed", 200)]).get("x")!.heat).toBeNull();
    expect(heatOf([entry("x", { origin: "asked", date: dateOf(ago(150)) })]).get("x")!.heat).toBeNull();
  });

  it("a later pass outweighs an old miss", () => {
    const h = heatOf([entry("x")], [result("x", "missed", 40), result("x", "got", 1)]).get("x")!;
    expect(h.heat).toBeLessThan(0.4);
  });

  it("group heat leans toward the hottest entry and ignores entries with no signal", () => {
    expect(groupHeat([null, null])).toBeNull();
    expect(groupHeat([0.9, 0.3, null])).toBeCloseTo(0.72, 2);
    expect(groupHeat([0.2])).toBe(0.2);
  });

  it("lists the areas with a hot entry, hottest first, with what heated them", () => {
    const entries = [entry("a"), entry("b"), entry("c", { skill: "billing", topics: ["billing"] }), entry("d", { skill: "search", topics: ["search"] })];
    const heat = heatOf(entries, [result("a", "missed", 1), result("b", "missed", 2), result("c", "partial", 1), result("d", "got", 1)]);
    const areas = hotAreas(entries, heat);
    expect(areas.map((a) => a.topic)).toEqual(["auth", "billing"]); // search was passed: not listed
    expect(areas[0]).toMatchObject({ project: "acme/api", notes: 2, hot_notes: 2, why: ["missed in a test ×2"] });
    expect(areas[0].heat).toBeGreaterThanOrEqual(HOT);
    expect(hotAreas(entries, heat, { project: "nope" })).toEqual([]);
  });
});

describe("struggle detection", () => {
  const loop = (session: string, days: number, paths: string[], project = "acme/api"): Signal => ({ type: "loop", ts: ago(days).toISOString(), session, project, paths });

  it("an area is a file, or a folder written with a trailing slash", () => {
    expect(inArea("src/auth/token.ts", "src/auth/token.ts")).toBe(true);
    expect(inArea("./src/auth/token.ts", "src/auth/")).toBe(true);
    expect(inArea("src/auth/deep/x.ts", "src/auth/")).toBe(false);
    expect(inArea("src/authz/x.ts", "src/auth/")).toBe(false);
  });

  it("needs loops in three different sessions inside the window", () => {
    const f = ["src/auth/token.ts"];
    expect(struggleArea("acme/api", f, [loop("s1", 20, f), loop("s2", 10, f)], now)).toBeNull();
    expect(struggleArea("acme/api", f, [loop("s1", 20, f), loop("s1", 19, f), loop("s2", 10, f)], now)).toBeNull(); // same session twice
    expect(struggleArea("acme/api", f, [loop("s1", 90, f), loop("s2", 10, f), loop("s3", 1, f)], now)).toBeNull(); // one is too old
    expect(struggleArea("acme/api", f, [loop("s1", 20, f, "other/x"), loop("s2", 10, f), loop("s3", 1, f)], now)).toBeNull(); // another project
    expect(struggleArea("acme/api", f, [loop("s1", 20, f), loop("s2", 10, f), loop("s3", 1, f)], now)).toEqual({ area: "src/auth/token.ts", sessions: 3 });
  });

  it("falls back to the folder when no single file reaches the bar", () => {
    const signals = [loop("s1", 20, ["src/auth/token.ts"]), loop("s2", 10, ["src/auth/session.ts"]), loop("s3", 1, ["src/auth/refresh.ts"])];
    expect(struggleArea("acme/api", ["src/auth/refresh.ts"], signals, now)).toEqual({ area: "src/auth/", sessions: 3 });
    expect(struggleArea("acme/api", ["top.ts"], [loop("s1", 3, ["top.ts"]), loop("s2", 2, ["other.ts"]), loop("s3", 1, ["third.ts"])], now)).toBeNull(); // the repo root is not an area
  });

  describe("through the hooks", () => {
    useTempHomes();
    let repo = "";
    let n = 0;
    beforeEach(() => {
      repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "selflore-struggle-")));
      fs.mkdirSync(path.join(repo, ".git"));
      fs.mkdirSync(path.join(repo, "src/auth"), { recursive: true });
      fs.writeFileSync(path.join(repo, "src/auth/token.ts"), "export const t = 1;\n");
    });
    afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

    const line = (o: unknown) => JSON.stringify(o);
    const use = (name: string, input: Record<string, unknown>) => {
      const id = `tu_${++n}`;
      return { id, line: line({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } }) };
    };
    const res = (id: string, content: string, is_error = false) => line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error }] } });
    function transcript(name: string, kind: "loop" | "edit"): string {
      const file = path.join(repo, "src/auth/token.ts");
      const edit = use("Edit", { file_path: file, old_string: "1", new_string: "2" });
      const lines =
        kind === "edit"
          ? [edit.line]
          : (() => {
              const t1 = use("Bash", { command: "npm test" });
              const t2 = use("Bash", { command: "npm test" });
              return [t1.line, res(t1.id, "1 FAILED", true), edit.line, t2.line, res(t2.id, "ok")];
            })();
      const p = path.join(repo, `${name}.jsonl`);
      fs.writeFileSync(p, lines.join("\n") + "\n");
      return p;
    }
    const stop = (session: string, kind: "loop" | "edit", when: Date) =>
      handleStop({ session_id: session, cwd: repo, transcript_path: transcript(session, kind) }, { spawn: () => true, keepWrite: () => true, now: when });
    const project = () => repo.split(path.sep).filter(Boolean).slice(-2).join("/");

    it("logs each loop once, and offers once when the third session hits the same file", () => {
      writeConfig(DEFAULT_CONFIG);
      stop("s1", "loop", ago(20));
      stop("s1", "loop", ago(20)); // the same chunk scanned again
      stop("s2", "loop", ago(10));
      expect(readSignals().filter((s) => s.type === "loop")).toHaveLength(2);
      expect(readPending()).toEqual({});
      expect(handlePromptSubmit({ session_id: "s2", cwd: repo, prompt: "carry on" }, ago(10))).toBe("");

      stop("s3", "loop", ago(1));
      expect(readPending()[project()]).toMatchObject({ area: "src/auth/token.ts", sessions: 3 });

      const out = handlePromptSubmit({ session_id: "s3", cwd: repo, prompt: "ok now add the refresh endpoint" }, ago(1));
      expect(out).toContain('"Third time src/auth/token.ts has bitten you. Want the 2-minute version?"');
      expect(out).toContain("At a natural pause");
      expect(readSession("s3").offered).toBe(true);
      expect(readPending()).toEqual({});
      expect(handlePromptSubmit({ session_id: "s3", cwd: repo, prompt: "and tests" }, ago(1))).toBe("");

      // A fourth session with another loop a day later: snoozed, so nothing is queued or said.
      stop("s4", "loop", now);
      expect(readPending()).toEqual({});
      expect(handlePromptSubmit({ session_id: "s4", cwd: repo, prompt: "hm" }, now)).toBe("");
      expect(readSignals().filter((s) => s.type === "offer")).toHaveLength(1);
    });

    it("makes no struggle offer when offers are off, or in another project", () => {
      writeConfig({ ...DEFAULT_CONFIG, offers: false });
      stop("s1", "loop", ago(20));
      stop("s2", "loop", ago(10));
      stop("s3", "loop", ago(1));
      expect(readPending()).toEqual({});

      writeConfig(DEFAULT_CONFIG);
      stop("s4", "loop", now);
      expect(readPending()[project()]).toBeTruthy();
      expect(handlePromptSubmit({ session_id: "s5", cwd: os.tmpdir(), prompt: "hi" }, now)).toBe("");
      expect(readPending()[project()]).toBeTruthy(); // still waiting for a prompt in its own project
    });

    it("logs an edit without trouble as a touch, once per file per session, only for files that have notes", () => {
      writeConfig(DEFAULT_CONFIG);
      stop("s1", "edit", now);
      expect(readSignals()).toEqual([]); // no note on this file yet
      const md = `---\nkind: decision\ntopics: ["auth"]\npaths: ["src/auth/token.ts"]\ntestable: "Why is the token rotated on every refresh?"\n---\nReplay protection.\n`;
      addEntry(md, { session: "cap", cwd: repo, now });
      stop("s2", "edit", now);
      stop("s2", "edit", now);
      expect(readSignals()).toEqual([{ type: "touch", ts: now.toISOString(), session: "s2", project: project(), paths: ["src/auth/token.ts"] }]);
      // A loop on the file in a session means its later edits there aren't "trouble-free".
      stop("s3", "loop", now);
      stop("s3", "edit", now);
      expect(readSignals().filter((s) => s.type === "touch")).toHaveLength(1);
    });
  });
});

describe("heat in the CLI", () => {
  useTempHomes();
  const cwd = process.cwd();
  const note = (word: string, topic: string) =>
    addEntry(`---\nkind: decision\ntopics: ["${topic}"]\nproject: acme/api\npaths: ["src/${word}.ts"]\ntestable: "Why does ${word} work the way it does?"\n---\nBecause.\n`, { session: "s", cwd, now: ago(3) }).out.split(" ")[1];

  it("sl heat and stats open with where the user gets stuck", () => {
    writeConfig(DEFAULT_CONFIG);
    expect(heatCmd({}, now).out).toBe("Where you get stuck\n  nothing stands out yet");
    const a = note("alpha", "auth");
    note("bravo", "billing");
    recordCmd(a, "missed", "recall", ago(1));
    expect(heatCmd({}, now).out).toMatch(/^Where you get stuck\n {2}auth · acme\/api — 1 note of 1: missed in a test$/);
    expect(JSON.parse(heatCmd({ json: true }, now).out)[0]).toMatchObject({ project: "acme/api", topic: "auth", hot_notes: 1 });
    expect(statsCmd(undefined, now).out).toMatch(/^selflore stats\n\nWhere you get stuck\n {2}auth · acme\/api/);
    expect(statsCmd("acme/api", now).out).toMatch(/Where you get stuck\n {2}auth — 1 note of 1/);
  });

  it("the notes page carries heat, the hot areas and recent activity", () => {
    writeConfig(DEFAULT_CONFIG);
    const a = note("alpha", "auth");
    const b = note("bravo", "billing");
    recordCmd(a, "missed", "recall", ago(1));
    const data = buildNotesData(now);
    const card = (id: string) => data.entries.find((c) => c.id === id)!;
    expect(card(a).heat).toBeGreaterThan(HOT);
    expect(card(a).heat_why[0]).toMatch(/^missed in a test/);
    expect(card(b)).toMatchObject({ heat: null, heat_why: [], topics: ["billing"], origin: "write" });
    expect(data.hot!.map((h) => h.topic)).toEqual(["auth"]);
    const html = renderNotesHtml({ ...data, server: true });
    expect(html).toContain("var selfloreHeat");
    expect(html).toContain("Where you get stuck");
    expect(html).not.toContain("--m-got");
  });

  it("counts recent asks, re-asks and loops", () => {
    const ask = (days: number, session: string, id = "x"): Signal => ({ type: "ask", ts: ago(days).toISOString(), session, project: "p", entry_id: id });
    const act = recentActivity(
      [ask(50, "s0"), ask(12, "s1"), ask(3, "s2"), ask(2, "s3", "y"), { type: "loop", ts: ago(4).toISOString(), session: "s4", project: "p", paths: ["a.ts"] }, { type: "loop", ts: ago(70).toISOString(), session: "s5", project: "p", paths: ["a.ts"] }],
      now,
    );
    expect(act).toMatchObject({ days: 30, asks: 3, reasks: 2, loops: 1 });
    expect(act.asked).toEqual([{ id: "x", n: 3 }, { id: "y", n: 1 }]);
  });

  it("a test asks about the hot notes first", () => {
    writeConfig(DEFAULT_CONFIG);
    note("alpha", "auth");
    const asked = addEntry(`---\nkind: concept\norigin: asked\ntopics: ["billing"]\nproject: acme/api\npaths: ["src/b.ts"]\ntestable: "How does proration round?"\n---\nDown.\n`, { session: "s", cwd, now: ago(9) }).out.split(" ")[1];
    note("charlie", "search");
    expect(buildWebQuiz(now)[0].id).toBe(asked); // older than the others, but warm
  });
});
