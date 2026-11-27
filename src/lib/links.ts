import { similarity, type Entry } from "./entries.js";

/** Questions this alike are about the same idea even when they touch different files. */
export const LINK_SIMILARITY = 0.3;
/** Links kept per entry, so a project with many entries in one folder doesn't become a hairball. */
export const MAX_LINKS_PER_ENTRY = 4;
const PATH_BONUS = 0.3;

function dirOf(p: string): string {
  const clean = p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  const i = clean.lastIndexOf("/");
  return i > 0 ? clean.slice(0, i) : "";
}

/** Two entries touch the same code: a shared file, or files in the same folder (not the repo root). */
export function pathsOverlap(a: string[], b: string[]): boolean {
  for (const pa of a) {
    for (const pb of b) {
      if (pa === pb) return true;
      const da = dirOf(pa);
      if (da && da === dirOf(pb)) return true;
    }
  }
  return false;
}

/**
 * Related entries for the notes graph: same project, and either overlapping paths or a similar
 * question. Each entry keeps its strongest few links; a pair is kept when either side keeps it.
 */
export function computeLinks(entries: Entry[]): [string, string][] {
  const live = entries.filter((e) => !e.suppressed);
  const byProject = new Map<string, Entry[]>();
  for (const e of live) byProject.set(e.project, [...(byProject.get(e.project) ?? []), e]);

  const candidates = new Map<string, { other: string; score: number }[]>();
  const push = (id: string, other: string, score: number) => candidates.set(id, [...(candidates.get(id) ?? []), { other, score }]);
  for (const group of byProject.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const sim = similarity(a.testable, b.testable);
        const overlap = pathsOverlap(a.paths, b.paths);
        if (!overlap && sim < LINK_SIMILARITY) continue;
        const score = sim + (overlap ? PATH_BONUS : 0);
        push(a.id, b.id, score);
        push(b.id, a.id, score);
      }
    }
  }

  const keep = new Set<string>();
  for (const [id, list] of candidates) {
    list.sort((x, y) => y.score - x.score || x.other.localeCompare(y.other));
    for (const { other } of list.slice(0, MAX_LINKS_PER_ENTRY)) keep.add(id < other ? `${id}\n${other}` : `${other}\n${id}`);
  }
  return [...keep].sort().map((k) => k.split("\n") as [string, string]);
}
