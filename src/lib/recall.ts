import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { splitBody, words, type Entry } from "./entries.js";

/**
 * Recall: find the notes that answer a question asked in plain words, and say whether the code
 * they describe has changed since. No model, no network: word overlap weighted by how rare each
 * word is, so it is cheap enough to run on every prompt.
 */

/** "retries", "retrying" and "retry" are the same word to someone asking a question. */
export function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** Content words of a text, stemmed: 3+ characters, no question scaffolding. camelCase and paths are split. */
export function terms(text: string): string[] {
  const spaced = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return [...new Set([...words(spaced)].flatMap((w) => w.split("_")).filter((w) => w.length > 2).map(stem))];
}

/** What recall needs to know about an entry. Small and plain so it can be cached to disk. */
export interface Doc {
  id: string;
  project: string;
  date: string;
  topics: string[];
  paths: string[];
  testable: string;
  /** stemmed words by field */
  tw: string[]; // topics
  pw: string[]; // paths
  qw: string[]; // the question
  bw: string[]; // the body prose
}

export function toDoc(e: Entry): Doc {
  return {
    id: e.id,
    project: e.project,
    date: e.date,
    topics: e.topics,
    paths: e.paths,
    testable: e.testable,
    tw: terms(e.topics.join(" ")),
    pw: terms(e.paths.join(" ")),
    qw: terms(e.testable),
    bw: terms(splitBody(e.body).prose),
  };
}

// A word found in a topic or a path says more about what the note is about than one in its prose.
const W_TOPIC = 2;
const W_PATH = 2;
const W_QUESTION = 1.5;
const W_BODY = 0.75;
const W_MAX = 2;

export interface Hit {
  doc: Doc;
  score: number; // 0–1: the weighted share of the query the note covers
  matched: string[];
}

export interface RankOpts {
  /** Only notes from this project. */
  project?: string;
  limit?: number;
  /** Lowest score kept. */
  min?: number;
}

export const RECALL_MIN = 0.3;

/**
 * Rank notes against a query. The score is the share of the query's words found in the note,
 * each word weighted by how rare it is among the candidates and by the field it was found in.
 * One shared word is never enough unless the query is that short.
 */
export function rank(query: string, docs: Doc[], opts: RankOpts = {}): Hit[] {
  const pool = opts.project ? docs.filter((d) => d.project === opts.project) : docs;
  const q = terms(query);
  if (!q.length || !pool.length) return [];

  const df = new Map<string, number>();
  const fields = pool.map((d) => ({ d, t: new Set(d.tw), p: new Set(d.pw), q: new Set(d.qw), b: new Set(d.bw) }));
  for (const f of fields) for (const w of q) if (f.t.has(w) || f.p.has(w) || f.q.has(w) || f.b.has(w)) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log(1 + pool.length / (1 + (df.get(w) ?? 0)));
  const total = q.reduce((sum, w) => sum + idf(w) * W_MAX, 0);
  const need = q.length >= 3 ? 2 : 1;

  const hits: Hit[] = [];
  for (const f of fields) {
    let got = 0;
    const matched: string[] = [];
    for (const w of q) {
      const weight = Math.max(f.t.has(w) ? W_TOPIC : 0, f.p.has(w) ? W_PATH : 0, f.q.has(w) ? W_QUESTION : 0, f.b.has(w) ? W_BODY : 0);
      if (!weight) continue;
      got += idf(w) * weight;
      matched.push(w);
    }
    if (matched.length < need) continue;
    const score = got / total;
    if (score >= (opts.min ?? RECALL_MIN)) hits.push({ doc: f.d, score, matched });
  }
  return hits.sort((a, b) => b.score - a.score || b.doc.date.localeCompare(a.doc.date) || a.doc.id.localeCompare(b.doc.id)).slice(0, opts.limit ?? 5);
}

// ---- has the code moved on since the note was written? ----

function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
}

/** Fingerprint of a set of files as they are now ("" when none of them exist). Stored on an entry at capture. */
export function fileSig(root: string, paths: string[]): string {
  const hash = createHash("sha1");
  let any = false;
  for (const p of [...paths].sort()) {
    try {
      const buf = fs.readFileSync(path.resolve(root, p));
      hash.update(`${p}\0`).update(buf).update("\0");
      any = true;
    } catch {
      hash.update(`${p}\0missing\0`);
    }
  }
  return any ? hash.digest("hex").slice(0, 12) : "";
}

export type Freshness = "unchanged" | "changed" | "missing" | "unknown";

export interface FreshnessReport {
  status: Freshness;
  detail: string;
}

/**
 * Compare an entry with the code as it is now. `root` is the project folder the entry's paths are
 * relative to; pass null when the current folder isn't that project.
 * - Entries with a fingerprint: exact.
 * - Older entries: any commit or uncommitted edit to their files after the capture date counts as
 *   changed. That errs toward "changed", which only costs a look at the file.
 */
export function freshness(e: Pick<Entry, "paths" | "sig" | "date">, root: string | null): FreshnessReport {
  if (!root) return { status: "unknown", detail: "this folder isn't the project the note is from" };
  if (!e.paths.length) return { status: "unknown", detail: "the note names no files" };
  const present = e.paths.filter((p) => fs.existsSync(path.resolve(root, p)));
  const gone = e.paths.filter((p) => !present.includes(p));
  if (!present.length) return { status: "missing", detail: `${gone.join(", ")} no longer ${gone.length === 1 ? "exists" : "exist"}` };
  const goneNote = gone.length ? `; ${gone.join(", ")} no longer ${gone.length === 1 ? "exists" : "exist"}` : "";

  if (e.sig) {
    return fileSig(root, e.paths) === e.sig
      ? { status: "unchanged", detail: "the files are as they were when this was captured" }
      : { status: "changed", detail: `${present.join(", ")} changed since ${e.date}${goneNote}` };
  }

  const [y, m, d] = e.date.split("-").map(Number);
  const dayAfter = new Date(y, m - 1, d + 1);
  const commits = git(root, ["log", "--oneline", `--since=${dayAfter.toISOString()}`, "--", ...present]);
  if (commits === null) {
    const touched = present.filter((p) => fs.statSync(path.resolve(root, p)).mtime.getTime() >= dayAfter.getTime());
    return touched.length || gone.length
      ? { status: "changed", detail: `${touched.join(", ") || "files"} modified since ${e.date}${goneNote}` }
      : { status: "unchanged", detail: `no file modified since ${e.date}` };
  }
  const n = commits ? commits.split("\n").length : 0;
  const dirty = Boolean(git(root, ["status", "--porcelain", "--", ...present]));
  if (!n && !dirty && !gone.length) return { status: "unchanged", detail: `no commits to these files since ${e.date}` };
  const why = [n ? `${n} ${n === 1 ? "commit" : "commits"} since ${e.date}` : "", dirty ? "uncommitted edits" : ""].filter(Boolean).join(" and ");
  return { status: "changed", detail: `${present.join(", ")}: ${why || "see below"}${goneNote}` };
}
