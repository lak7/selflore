import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addEntry, recallCmd, showCmd } from "../src/lib/commands.js";
import { listEntries, type Entry } from "../src/lib/entries.js";
import { fileSig, freshness, rank, stem, terms, toDoc } from "../src/lib/recall.js";
import { useTempHomes } from "./helpers.js";

const entry = (id: string, testable: string, over: Partial<Entry> = {}): Entry => ({
  id,
  date: "2026-10-12",
  session: "s",
  project: "acme/api",
  commit: "",
  kind: "decision",
  level: "design",
  skill: "postgres",
  topics: ["postgres"],
  origin: "write",
  paths: [],
  sig: "",
  testable,
  suppressed: false,
  body: "",
  ...over,
});

describe("recall ranking", () => {
  const docs = [
    entry("a", "Why must the Stripe webhook handler be idempotent, and what fails without it?", {
      topics: ["stripe", "idempotency"],
      paths: ["src/payments/webhook.ts"],
      body: "Retries caused double refunds. Dedupe moved to a processed_events table.",
    }),
    entry("b", "Why a queue instead of cron for refunds?", { topics: ["celery", "job queues"], paths: ["src/jobs/refunds.py"], body: "Cron double-fires across replicas." }),
    entry("c", "Why does the cache key include the deploy version?", { topics: ["redis", "caching"], paths: ["src/cache.ts"], body: "Stale prices were served after deploys." }),
    entry("d", "Why does the webhook retry twice before giving up?", { project: "other/app", topics: ["stripe", "retry logic"] }),
  ].map(toDoc);

  it("stems and splits the way people ask", () => {
    expect(stem("retries")).toBe("retry");
    expect(stem("retrying")).toBe("retry");
    expect(stem("class")).toBe("class");
    expect(terms("Why does handleWebhook retry in processed_events?")).toEqual(["handle", "webhook", "retry", "process", "event"]);
  });

  it("finds the note a plainly worded question is about", () => {
    const hits = rank("why is the stripe webhook idempotent?", docs, { project: "acme/api" });
    expect(hits[0].doc.id).toBe("a");
    expect(hits[0].score).toBeGreaterThan(0.6);
    expect(hits.map((h) => h.doc.id)).not.toContain("d"); // another project
  });

  it("matches on a file named in the question", () => {
    expect(rank("what is going on in refunds.py with the jobs", docs, { project: "acme/api" })[0].doc.id).toBe("b");
  });

  it("returns nothing for a task that shares a word or none", () => {
    expect(rank("add a button to the settings page", docs)).toEqual([]);
    expect(rank("rename the cache module and update imports everywhere", docs, { project: "acme/api" })).toEqual([]);
  });

  it("searches every project when none is given", () => {
    expect(rank("why does the webhook retry twice", docs).map((h) => h.doc.id)[0]).toBe("d");
  });
});

describe("freshness", () => {
  let repo = "";
  const sh = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
  // --since reads the committer date, so the first commit has to be dated before the note.
  const shAt = (date: string, ...args: string[]) =>
    execFileSync("git", args, { cwd: repo, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), "selflore-repo-"));
    sh("init", "-q");
    sh("config", "user.email", "t@example.com");
    sh("config", "user.name", "t");
    fs.mkdirSync(path.join(repo, "src"));
    fs.writeFileSync(path.join(repo, "src/a.ts"), "export const a = 1;\n");
    sh("add", "-A");
    shAt("2026-10-01T10:00:00", "commit", "-qm", "init");
  });
  afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

  it("is exact when the entry has a fingerprint", () => {
    const sig = fileSig(repo, ["src/a.ts"]);
    expect(sig).toMatch(/^[0-9a-f]{12}$/);
    expect(freshness({ paths: ["src/a.ts"], sig, date: "2026-10-12" }, repo).status).toBe("unchanged");
    fs.writeFileSync(path.join(repo, "src/a.ts"), "export const a = 2;\n");
    const after = freshness({ paths: ["src/a.ts"], sig, date: "2026-10-12" }, repo);
    expect(after.status).toBe("changed");
    expect(after.detail).toContain("src/a.ts changed since 2026-10-12");
  });

  it("falls back to git history for entries from before fingerprints", () => {
    const old = { paths: ["src/a.ts"], sig: "", date: "2026-10-12" };
    expect(freshness(old, repo).status).toBe("unchanged"); // last commit was before the note
    fs.writeFileSync(path.join(repo, "src/a.ts"), "export const a = 3;\n");
    expect(freshness(old, repo)).toMatchObject({ status: "changed", detail: expect.stringContaining("uncommitted edits") });
    sh("commit", "-qam", "change");
    expect(freshness(old, repo)).toMatchObject({ status: "changed", detail: expect.stringContaining("1 commit since 2026-10-12") });
  });

  it("says when the files are gone, or when it can't tell", () => {
    expect(freshness({ paths: ["src/gone.ts"], sig: "", date: "2026-10-12" }, repo).status).toBe("missing");
    expect(freshness({ paths: ["src/a.ts"], sig: "", date: "2026-10-12" }, null).status).toBe("unknown");
    expect(freshness({ paths: [], sig: "", date: "2026-10-12" }, repo).status).toBe("unknown");
  });

  describe("through the CLI", () => {
    useTempHomes();

    it("fingerprints files at capture, then recall and show report on them", () => {
      const md = `---\nkind: decision\ntopics: ["config", "constants"]\npaths: ["src/a.ts"]\ntestable: "Why is the constant a exported from its own module?"\n---\nSo tests can stub it.\n`;
      const id = addEntry(md, { session: "s", cwd: repo, now: new Date("2026-10-12T10:00:00") }).out.split(" ")[1];
      expect(listEntries()[0].sig).toBe(fileSig(repo, ["src/a.ts"]));

      const found = recallCmd("why is the constant exported from a module", { cwd: repo });
      expect(found.out).toContain(id);
      expect(recallCmd("why is the constant exported from a module", { cwd: os.tmpdir() }).out).toMatch(/^no notes match in /);
      expect(recallCmd("why is the constant exported from a module", { cwd: os.tmpdir(), all: true }).out).toContain(id);

      expect(showCmd(id, { cwd: repo }).out).toContain("code: unchanged since capture");
      fs.writeFileSync(path.join(repo, "src/a.ts"), "export const a = 9;\n");
      const shown = showCmd(id, { cwd: repo }).out;
      expect(shown).toContain("So tests can stub it.");
      expect(shown).toContain("code: CHANGED since capture");
      expect(showCmd(id, { cwd: os.tmpdir() }).out).toContain("code: not checked");
      expect(showCmd("nope", { cwd: repo }).code).toBe(1);
    });
  });
});
