import { splitBody, type Entry } from "./entries.js";
import type { Queue } from "./queue.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local Monday of the week containing `now`, as YYYY-MM-DD. */
export function weekStart(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDate(d);
}

/**
 * Local Monday of the week an entry date (YYYY-MM-DD) or a timestamp falls in. Entry dates are
 * local calendar days, so a date-only string is read as that local day, never as UTC midnight.
 */
export function weekOfDate(d: Date | string): string {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split("-").map(Number);
    return weekStart(new Date(y, m - 1, day));
  }
  return weekStart(new Date(d));
}

export interface NotesInput {
  entries: Entry[];
  tested: Set<string>;
  queue: Queue;
  now: Date;
  all?: boolean;
  project?: string;
}

export type EntryStatus = "suppressed" | "retest" | "tested" | "untested" | "stale";

/** Untested entries older than this leave the quiz pool (they stay visible in notes as "stale"). */
export const STALE_AFTER_DAYS = 21;

export function staleBefore(now: Date): string {
  return localDate(new Date(now.getTime() - STALE_AFTER_DAYS * 86_400_000));
}

export function entryStatus(
  e: Entry,
  tested: Set<string>,
  queue: Queue,
  now = new Date(),
): { status: EntryStatus; retest_due: string | null } {
  if (e.suppressed) return { status: "suppressed", retest_due: null };
  if (queue[e.id]) return { status: "retest", retest_due: queue[e.id].due[0] ?? null };
  if (tested.has(e.id)) return { status: "tested", retest_due: null };
  return { status: e.date < staleBefore(now) ? "stale" : "untested", retest_due: null };
}

function status(e: Entry, tested: Set<string>, queue: Queue, now: Date): string {
  const s = entryStatus(e, tested, queue, now);
  return s.status === "retest" ? `retest ${s.retest_due?.slice(0, 10) ?? ""}`.trim() : s.status;
}

/** Plain-text list of captured entries, grouped by day. Defaults to the current week. */
export function renderNotes({ entries, tested, queue, now, all, project }: NotesInput): string {
  const since = weekStart(now);
  let list = entries;
  if (!all) list = list.filter((e) => e.date >= since);
  if (project) list = list.filter((e) => e.project === project);

  const scope = `${all ? "all time" : `week of ${since}`}${project ? ` · ${project}` : ""}`;
  if (list.length === 0) return `selflore notes — ${scope}\n\nNothing captured yet. Work normally; entries appear as you go.`;

  const out = [`selflore notes — ${scope} (${list.length} ${list.length === 1 ? "entry" : "entries"})`];
  let day = "";
  for (const e of [...list].sort((a, b) => a.id.localeCompare(b.id))) {
    if (e.date !== day) {
      day = e.date;
      out.push("", `${DAYS[new Date(`${e.date}T12:00:00`).getDay()]} ${e.date}`);
    }
    const { prose, snippet } = splitBody(e.body);
    const where = [e.project, e.paths.join(", ")].filter(Boolean).join(" · ");
    out.push(`  • [${e.kind} · ${e.level} · ${e.skill}] ${where}  (${status(e, tested, queue, now)})`);
    out.push(`    Q: ${e.testable}`);
    for (const line of prose.split("\n")) if (line.trim()) out.push(`    ${line.trim()}`);
    if (snippet) {
      const lines = snippet.trimEnd().split("\n").length;
      out.push(`    + ${lines}-line snippet${e.commit ? ` @ ${e.commit}` : ""}`);
    }
    out.push(`    id: ${e.id}`);
  }
  return out.join("\n");
}
