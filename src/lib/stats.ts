import { normalizeSkill, type Entry } from "./entries.js";
import { weekOfDate } from "./notes.js";
import type { Queue } from "./queue.js";
import type { Result } from "./results.js";

function pct(pass: number, total: number): string {
  return total === 0 ? "–" : `${Math.round((pass / total) * 100)}%`;
}

function table(header: string[], rows: string[][]): string {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const fmt = (r: string[]) => r.map((c, i) => (c ?? "").padEnd(widths[i])).join("  ").trimEnd();
  return [fmt(header), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(fmt)].join("\n");
}

export interface StatsInput {
  entries: Entry[];
  results: Result[];
  queue: Queue;
  rating: number;
  project?: string;
  /** "Where you get stuck" lines, shown first. */
  hot?: string[];
}

export interface Rate {
  pass: number;
  total: number;
}

export interface WeekStats extends Rate {
  week: string; // local Monday, YYYY-MM-DD
  entries: number;
  by_skill: Record<string, Rate>;
}

export interface Stats {
  project: string | null;
  entries: number;
  skills: string[];
  weeks: WeekStats[];
  overall: Rate;
  detail: Rate;
  design: Rate;
  first: Rate;
  retest: Rate;
  by_skill: Record<string, Rate>;
  by_project: Record<string, Rate>;
  backlog: number; // missed or partly right, waiting to come back
  self_graded: number;
  rating: number;
  observed: number | null; // overall pass rate, 0–1
}

const rate = (rs: Result[]): Rate => ({ pass: rs.filter((r) => r.grade === "got").length, total: rs.length });

function groupRate(results: Result[], key: (r: Result) => string): Record<string, Rate> {
  const groups: Record<string, Result[]> = {};
  for (const r of results) {
    const k = key(r);
    if (k) (groups[k] ??= []).push(r);
  }
  return Object.fromEntries(Object.keys(groups).sort().map((k) => [k, rate(groups[k])]));
}

/** The numbers behind `selflore stats`. Weeks are local Mondays, the same weeks the notes page shows. */
export function computeStats({ entries, results, queue, rating, project }: StatsInput): Stats {
  // A result follows its entry's current primary topic, so answers recorded before a re-tag aren't stranded under the old name.
  const topicOf = new Map(entries.map((e) => [e.id, e.skill]));
  results = results.map((r) => ({ ...r, skill: topicOf.get(r.entry_id) || normalizeSkill(r.skill) }));
  if (project) {
    entries = entries.filter((e) => e.project === project);
    results = results.filter((r) => r.project === project);
    const ids = new Set(entries.map((e) => e.id));
    queue = Object.fromEntries(Object.entries(queue).filter(([id]) => ids.has(id)));
  }

  const skills = [...new Set([...entries.map((e) => e.skill), ...results.map((r) => r.skill)])].filter(Boolean).sort();
  const weekKeys = [...new Set([...entries.map((e) => weekOfDate(e.date)), ...results.map((r) => weekOfDate(r.ts))])].sort();
  const weeks = weekKeys.map((week) => {
    const wr = results.filter((r) => weekOfDate(r.ts) === week);
    return {
      week,
      entries: entries.filter((e) => weekOfDate(e.date) === week).length,
      ...rate(wr),
      by_skill: Object.fromEntries(skills.map((s) => [s, rate(wr.filter((r) => r.skill === s))])),
    };
  });

  const entryLevel = new Map(entries.map((e) => [e.id, e.level]));
  const levelOf = (r: Result) => r.level ?? entryLevel.get(r.entry_id) ?? "detail";
  const backlog = Object.values(queue);
  const overall = rate(results);

  return {
    project: project ?? null,
    entries: entries.length,
    skills,
    weeks,
    overall,
    detail: rate(results.filter((r) => levelOf(r) === "detail")),
    design: rate(results.filter((r) => levelOf(r) === "design")),
    first: rate(results.filter((r) => !r.is_retest)),
    retest: rate(results.filter((r) => r.is_retest)),
    by_skill: groupRate(results, (r) => r.skill),
    by_project: groupRate(results, (r) => r.project),
    backlog: backlog.length,
    self_graded: results.filter((r) => r.source === "web").length,
    rating,
    observed: overall.total ? overall.pass / overall.total : null,
  };
}

export function renderStats(input: StatsInput): string {
  const s = computeStats(input);
  const { project } = input;
  if (s.entries === 0 && s.overall.total === 0) {
    return project ? `No selflore data for project "${project}" yet.` : "No selflore data yet. Work normally; entries appear as you go.";
  }
  const p = (r: Rate) => pct(r.pass, r.total);

  // Topics are open-ended, so only the ones that have been tested get a column, most answered first.
  const shown = Object.entries(s.by_skill)
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([k]) => k);
  const rows = s.weeks.map((w) => [w.week, String(w.entries), String(w.total), p(w), ...shown.map((k) => p(w.by_skill[k]))]);
  const lines = [
    `selflore stats${project ? ` — ${project}` : ""}`,
    "",
    ...(input.hot?.length ? [...input.hot, ""] : []),
    table(["week of", "entries", "questions", "pass", ...shown.map((k) => `pass:${k}`)], rows),
    "",
    `overall pass rate      ${p(s.overall)} (${s.overall.pass}/${s.overall.total})`,
    `detail pass            ${p(s.detail)}`,
    `design pass            ${p(s.design)}`,
    `first-attempt pass     ${p(s.first)}`,
    `retest pass            ${p(s.retest)}`,
    `to revisit             ${s.backlog} (missed or partly right; asked first next time)`,
    ...(s.self_graded ? [`self-graded (web)      ${s.self_graded} of ${s.overall.total} answers`] : []),
    `self-rating            ${s.rating}/10 (≈${s.rating * 10}%) vs observed ${s.observed === null ? "–" : `${Math.round(s.observed * 100)}%`}`,
  ];
  if (s.observed !== null && s.overall.total >= 10) {
    const gap = Math.round(s.observed * 100) - s.rating * 10;
    if (Math.abs(gap) >= 20)
      lines.push(`                       tests ${gap > 0 ? "rate you higher" : "rate you lower"} than you do; re-rate with \`npx selflore init\` if it holds`);
  }
  return lines.join("\n");
}
