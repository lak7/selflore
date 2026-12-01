import type { Entry } from "./entries.js";
import type { Result } from "./results.js";
import { DAY_MS, REASK_AFTER_DAYS, type Signal } from "./signals.js";
import { normPath } from "./struggle.js";

/**
 * Heat: where the user gets stuck, read from what they did. One number per entry, 0 (cool,
 * settled) to 1 (hot), or null when there is no signal either way. It is a map, not a grade:
 * nothing here says "weak" or "failing", and every piece of evidence fades with a 30-day
 * half-life, so nothing stays hot (or cool) forever without new evidence.
 */

export const HALF_LIFE_DAYS = 30;
/** Below this much surviving evidence, an entry is neutral again. */
const MIN_EVIDENCE = 0.05;
const STEEPNESS = 2;

// How much each kind of evidence counts. Positive heats, negative cools.
const W = {
  originAsked: 0.35, // you asked for this explanation: warm from day one
  originBugfix: 0.3, // it came out of a fail → fix loop
  ask: 0.3, // a note was needed to answer you
  reask: 0.8, // …and needed again a week or more later
  loop: 0.5, // a fail → fix loop on its files
  missed: 1.0,
  partial: 0.6,
  got: -0.9,
  touch: -0.3, // its files were edited with no trouble
} as const;

export interface Heat {
  heat: number | null;
  why: string[]; // strongest evidence first, in plain words
}

interface Evidence {
  w: number;
  ts: number;
  label: string;
}

function day(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : `${n} ${many}`;
}

export interface HeatInput {
  entries: Entry[];
  results: Result[];
  signals: Signal[];
  now: Date;
}

/** Heat for every entry. Suppressed entries get none. */
export function computeHeat({ entries, results, signals, now }: HeatInput): Map<string, Heat> {
  const t = now.getTime();
  const byEntry = new Map<string, Evidence[]>();
  const add = (id: string, e: Evidence) => byEntry.set(id, [...(byEntry.get(id) ?? []), e]);
  const live = entries.filter((e) => !e.suppressed);

  for (const e of live) {
    const [y, m, d] = e.date.split("-").map(Number);
    const captured = new Date(y, m - 1, d, 12).getTime();
    if (e.origin === "asked") add(e.id, { w: W.originAsked, ts: captured, label: "you asked to have this explained" });
    else if (e.origin === "bugfix") add(e.id, { w: W.originBugfix, ts: captured, label: "it came out of a fix that took several tries" });
  }

  for (const r of results) {
    const ts = new Date(r.ts).getTime();
    if (r.grade === "got") add(r.entry_id, { w: W.got, ts, label: `answered right (${day(ts)})` });
    else add(r.entry_id, { w: r.grade === "missed" ? W.missed : W.partial, ts, label: `${r.grade === "missed" ? "missed" : "partly right"} in a test (${day(ts)})` });
  }

  // Asks, in order: the first is mild, one a week or more after an earlier ask is a re-ask.
  const asks = new Map<string, number[]>();
  for (const s of signals) if (s.type === "ask") asks.set(s.entry_id, [...(asks.get(s.entry_id) ?? []), new Date(s.ts).getTime()]);
  for (const [id, times] of asks) {
    times.sort((a, b) => a - b);
    times.forEach((ts, i) => {
      const again = i > 0 && ts - times[0] >= REASK_AFTER_DAYS * DAY_MS;
      add(id, again ? { w: W.reask, ts, label: `asked about it again (${day(ts)})` } : { w: i === 0 ? W.ask : W.ask / 2, ts, label: `asked about it (${day(ts)})` });
    });
  }

  // Loops and trouble-free edits, matched to entries through their files.
  const byFile = new Map<string, Entry[]>();
  for (const e of live) for (const p of e.paths) byFile.set(`${e.project}\n${normPath(p)}`, [...(byFile.get(`${e.project}\n${normPath(p)}`) ?? []), e]);
  for (const s of signals) {
    if (s.type !== "loop" && s.type !== "touch") continue;
    const ts = new Date(s.ts).getTime();
    const hit = new Set<string>();
    for (const p of s.paths) for (const e of byFile.get(`${s.project}\n${normPath(p)}`) ?? []) hit.add(e.id);
    for (const id of hit)
      add(id, s.type === "loop" ? { w: W.loop, ts, label: `a fix in its files took several tries (${day(ts)})` } : { w: W.touch, ts, label: `its files were edited without trouble (${day(ts)})` });
  }

  const out = new Map<string, Heat>();
  for (const e of live) {
    const ev = (byEntry.get(e.id) ?? []).map((x) => ({ ...x, now: x.w * 0.5 ** (Math.max(0, t - x.ts) / DAY_MS / HALF_LIFE_DAYS) }));
    const total = ev.reduce((sum, x) => sum + Math.abs(x.now), 0);
    if (total < MIN_EVIDENCE) {
      out.set(e.id, { heat: null, why: [] });
      continue;
    }
    const net = ev.reduce((sum, x) => sum + x.now, 0);
    const heat = 1 / (1 + Math.exp(-STEEPNESS * net));
    // The reasons that point the way the entry ended up, strongest first.
    const side = ev.filter((x) => (heat >= 0.5 ? x.now > 0 : x.now < 0)).sort((a, b) => Math.abs(b.now) - Math.abs(a.now));
    out.set(e.id, { heat: Math.round(heat * 100) / 100, why: side.slice(0, 3).map((x) => x.label) });
  }
  return out;
}

/** Heat of a group: pulled toward its hottest entry, so one real trouble spot shows from a distance. Null if no entry has a signal. */
export function groupHeat(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  if (!known.length) return null;
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return Math.round((0.6 * mean + 0.4 * Math.max(...known)) * 100) / 100;
}

// From here up an entry counts as a place the user gets stuck. Set above what a warm start alone
// can reach: being captured from a bug fix, or asked about once, is not yet "stuck".
export const HOT = 0.7;

export interface HotArea {
  project: string;
  topic: string;
  heat: number;
  notes: number;
  hot_notes: number;
  why: string[];
}

/** The hottest project + topic groups, for "where you get stuck". Only groups with a hot entry are listed. */
export function hotAreas(entries: Entry[], heat: Map<string, Heat>, opts: { project?: string; limit?: number } = {}): HotArea[] {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.suppressed || (opts.project && e.project !== opts.project)) continue;
    const key = `${e.project}\n${e.skill}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const areas: HotArea[] = [];
  for (const [key, list] of groups) {
    const [project, topic] = key.split("\n");
    const values = list.map((e) => heat.get(e.id)?.heat ?? null);
    const h = groupHeat(values);
    const hot = list.filter((e) => (heat.get(e.id)?.heat ?? 0) >= HOT);
    if (h === null || !hot.length) continue;
    // What heated it, across its hot entries: "missed in a test (Nov 3)" ×2 → counted once per label kind.
    const kinds = new Map<string, number>();
    for (const e of hot) for (const w of heat.get(e.id)!.why) kinds.set(w.replace(/ \([^)]*\)$/, ""), (kinds.get(w.replace(/ \([^)]*\)$/, "")) ?? 0) + 1);
    const why = [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, n]) => (n > 1 ? `${label} ×${n}` : label));
    areas.push({ project, topic, heat: h, notes: list.length, hot_notes: hot.length, why });
  }
  return areas.sort((a, b) => b.heat - a.heat || b.hot_notes - a.hot_notes || a.topic.localeCompare(b.topic)).slice(0, opts.limit ?? 5);
}

export function renderHotAreas(areas: HotArea[], showProject: boolean): string[] {
  if (!areas.length) return ["Where you get stuck", "  nothing stands out yet"];
  return [
    "Where you get stuck",
    ...areas.map((a) => `  ${a.topic}${showProject ? ` · ${a.project}` : ""} — ${plural(a.hot_notes, "1 note", "notes")} of ${a.notes}: ${a.why.join("; ")}`),
  ];
}
