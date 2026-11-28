import { describe, expect, it } from "vitest";
import type { Entry } from "../src/lib/entries.js";
import { computeLinks, MAX_LINKS_PER_ENTRY, pathsOverlap } from "../src/lib/links.js";

const entry = (id: string, testable: string, paths: string[], over: Partial<Entry> = {}): Entry => ({
  id,
  date: "2026-10-01",
  session: "s",
  project: "acme",
  commit: "",
  kind: "bug",
  level: "detail",
  skill: "debugging",
  topics: ["debugging"],
  origin: "write",
  paths,
  sig: "",
  testable,
  suppressed: false,
  body: "b",
  ...over,
});

describe("links between entries", () => {
  it("paths overlap on a shared file or a shared folder, but not on the repo root", () => {
    expect(pathsOverlap(["src/pay/webhook.ts"], ["src/pay/webhook.ts"])).toBe(true);
    expect(pathsOverlap(["src/pay/webhook.ts"], ["src/pay/refund.ts"])).toBe(true);
    expect(pathsOverlap(["src/pay/webhook.ts"], ["src/auth/login.ts"])).toBe(false);
    expect(pathsOverlap(["README.md"], ["package.json"])).toBe(false);
    expect(pathsOverlap([], ["a/b.ts"])).toBe(false);
  });

  it("links entries that touch the same code or ask a similar question, within one project", () => {
    const links = computeLinks([
      entry("a", "Why must the webhook handler be idempotent?", ["src/pay/webhook.ts"]),
      entry("b", "What does the refund queue retry policy do?", ["src/pay/refund.ts"]), // same folder as a
      entry("c", "Why must the webhook handler stay idempotent under retries?", ["lib/other.ts"]), // similar to a
      entry("d", "How does the login cookie rotate?", ["src/auth/login.ts"]), // unrelated
      entry("e", "Why must the webhook handler be idempotent?", ["src/pay/webhook.ts"], { project: "other" }),
      entry("f", "Why must the webhook handler be idempotent?", ["src/pay/webhook.ts"], { suppressed: true }),
    ]);
    expect(links).toEqual([["a", "b"], ["a", "c"]]);
  });

  it("keeps only the strongest few links per entry", () => {
    const many = Array.from({ length: 12 }, (_, i) => entry(`e${String(i).padStart(2, "0")}`, `Question number ${i} about topic${i}?`, ["src/one/file.ts"]));
    const links = computeLinks(many);
    const degree = (id: string) => links.filter((l) => l.includes(id)).length;
    // Every pair overlaps (66 pairs); each entry nominates at most MAX_LINKS_PER_ENTRY of them.
    expect(links.length).toBeLessThanOrEqual(many.length * MAX_LINKS_PER_ENTRY);
    expect(links.length).toBeLessThan(66);
    expect(degree("e11")).toBeGreaterThanOrEqual(1);
    expect(new Set(links.map((l) => l.join())).size).toBe(links.length);
  });
});
