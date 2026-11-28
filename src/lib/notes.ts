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

/** "retest" = missed or partly right last time: it comes back first the next time that area is tested. Nothing is ever due. */
export type EntryStatus = "suppressed" | "retest" | "tested" | "untested";

export function entryStatus(e: Entry, tested: Set<string>, queue: Queue): { status: EntryStatus } {
  if (e.suppressed) return { status: "suppressed" };
  if (queue[e.id]) return { status: "retest" };
  if (tested.has(e.id)) return { status: "tested" };
  return { status: "untested" };
}

function status(e: Entry, tested: Set<string>, queue: Queue): string {
  const s = entryStatus(e, tested, queue).status;
  return s === "retest" ? "to revisit" : s;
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
    out.push(`  • [${e.kind} · ${e.level} · ${e.topics.join(", ")}] ${where}  (${status(e, tested, queue)})`);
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
