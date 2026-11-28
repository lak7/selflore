import { readConfig } from "./config.js";
import { listEntries, splitBody, type Entry } from "./entries.js";
import { computeHeat, hotAreas, type Heat, type HotArea } from "./heat.js";
import { computeLinks } from "./links.js";
import { DAY_MS, readSignals, REASK_AFTER_DAYS, type Signal } from "./signals.js";
import { GRAPH_CSS, GRAPH_JS } from "./notes-graph.js";
import { entryStatus, weekOfDate, weekStart, type EntryStatus } from "./notes.js";
import { readQueue, type Grade, type Queue } from "./queue.js";
import { readResults, testedEntryIds, type Result } from "./results.js";

export interface NoteCard {
  id: string;
  date: string;
  project: string;
  kind: string;
  level: string;
  skill: string; // the primary topic: what the graph groups by
  topics: string[];
  origin: string;
  paths: string[];
  commit: string;
  testable: string;
  prose: string;
  snippet: string | null;
  snippetLang: string;
  status: EntryStatus;
  last_grade: Grade | null; // most recent answer; null = never tested
  attempts: number;
  heat: number | null; // 0 settled → 1 stuck; null = no signal yet
  heat_why: string[];
}

/** One graded answer, trimmed to what the page's stats view needs. */
export interface NoteResult {
  entry_id: string;
  week: string; // local Monday of the answer
  grade: Grade;
  is_retest: boolean;
}

export interface History {
  last: Grade;
  attempts: number;
}

/** Last grade and number of answers per entry (results are in the order they were recorded). */
export function gradeHistory(results: Result[]): Map<string, History> {
  const out = new Map<string, History>();
  for (const r of results) out.set(r.entry_id, { last: r.grade, attempts: (out.get(r.entry_id)?.attempts ?? 0) + 1 });
  return out;
}

export interface NotesData {
  generated_at: string;
  week_start: string;
  rating: number;
  keep_sharp: string[];
  entries: NoteCard[];
  links?: [string, string][]; // related entries, for the graph view
  results?: NoteResult[];
  hot?: HotArea[]; // where the user gets stuck, hottest first
  activity?: Activity;
  initial?: { all: boolean; project: string | null };
  server?: boolean; // served by the local notes server: the in-page test is available
}

export function toCard(e: Entry, tested: Set<string>, queue: Queue, history?: Map<string, History>, heat?: Map<string, Heat>): NoteCard {
  const h = history?.get(e.id);
  const ht = heat?.get(e.id);
  const { prose, snippet } = splitBody(e.body);
  return {
    id: e.id,
    date: e.date,
    project: e.project,
    kind: e.kind,
    level: e.level,
    skill: e.skill,
    topics: e.topics,
    origin: e.origin,
    paths: e.paths,
    commit: e.commit,
    testable: e.testable,
    prose,
    snippet: snippet ? snippet.replace(/\s+$/, "") : null,
    snippetLang: e.body.match(/```([\w+-]+)/)?.[1] ?? "",
    ...entryStatus(e, tested, queue),
    last_grade: h?.last ?? null,
    attempts: h?.attempts ?? 0,
    heat: ht?.heat ?? null,
    heat_why: ht?.why ?? [],
  };
}

/** What happened in the last 30 days outside of tests: the signals heat is read from. */
export interface Activity {
  days: number;
  asks: number; // questions answered from a note
  reasks: number; // …for a note that had already answered one a week or more before
  loops: number; // fail → fix → pass loops
  asked: { id: string; n: number }[]; // the notes needed most often, all time
}

export function recentActivity(signals: Signal[], now: Date, days = 30): Activity {
  const since = now.getTime() - days * DAY_MS;
  const recent = signals.filter((s) => new Date(s.ts).getTime() >= since);
  const firstAsk = new Map<string, number>();
  const count = new Map<string, number>();
  let reasks = 0;
  for (const s of [...signals].sort((a, b) => a.ts.localeCompare(b.ts))) {
    if (s.type !== "ask") continue;
    const ts = new Date(s.ts).getTime();
    count.set(s.entry_id, (count.get(s.entry_id) ?? 0) + 1);
    if (!firstAsk.has(s.entry_id)) firstAsk.set(s.entry_id, ts);
    else if (ts >= since && ts - firstAsk.get(s.entry_id)! >= REASK_AFTER_DAYS * DAY_MS) reasks++;
  }
  return {
    days,
    asks: recent.filter((s) => s.type === "ask").length,
    reasks,
    loops: recent.filter((s) => s.type === "loop").length,
    asked: [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([id, n]) => ({ id, n })),
  };
}

export function buildNotesData(now = new Date()): NotesData {
  const config = readConfig();
  const results = readResults();
  const tested = testedEntryIds(results);
  const history = gradeHistory(results);
  const queue = readQueue();
  const entries = listEntries();
  const signals = readSignals();
  const heat = computeHeat({ entries, results, signals, now });
  return {
    generated_at: now.toISOString(),
    week_start: weekStart(now),
    rating: config.rating,
    keep_sharp: config.keep_sharp,
    entries: entries.map((e) => toCard(e, tested, queue, history, heat)),
    hot: hotAreas(entries, heat, { limit: 8 }),
    activity: recentActivity(signals, now),
    links: computeLinks(entries),
    results: results.map((r) => ({ entry_id: r.entry_id, week: weekOfDate(r.ts), grade: r.grade, is_retest: r.is_retest })),
  };
}

/** JSON safe to embed in a <script> element: no "<" can close the tag early. */
export function embedJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

const CSS = String.raw`
:root {
  --bg: #f7f6f3; --surface: #ffffff; --surface-2: #f1efea; --text: #1c1a17; --muted: #6f6a62; --faint: #a39e95;
  --border: #e5e2db; --accent: #4f46e5; --accent-soft: #eef0ff; --code-bg: #f6f5f1;
  --bug: #c2410c; --decision: #6d28d9; --concept: #0f766e; --pattern: #a16207;
  --ok: #15803d; --warn: #b45309;

  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #0f0f10; --surface: #18181b; --surface-2: #1f1f23; --text: #f2f1ee; --muted: #a3a09a; --faint: #6b6862;
    --border: #2a2a2f; --accent: #a5b4fc; --accent-soft: #1e1f3a; --code-bg: #121214;
    --bug: #fb923c; --decision: #c4b5fd; --concept: #5eead4; --pattern: #fcd34d;
    --ok: #4ade80; --warn: #fbbf24;

    color-scheme: dark;
  }
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; }
body {
  background: var(--bg); color: var(--text);
  font: 15px/1.55 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.wrap { max-width: 880px; margin: 0 auto; padding: 40px 16px 80px; }
header.top { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 28px; }
.brand { display: flex; align-items: center; gap: 12px; }
.mark { width: 36px; height: 36px; border-radius: 10px; background: var(--accent); display: grid; place-items: center; color: var(--surface); font-weight: 700; font-size: 18px; }
.brand h1 { font-size: 22px; letter-spacing: -0.02em; margin: 0; line-height: 1.1; }
.brand p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
.weeknav { display: flex; align-items: center; gap: 6px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 4px; }
.weeknav button { border: 0; background: transparent; color: var(--text); font: inherit; padding: 6px 10px; border-radius: 8px; cursor: pointer; }
.weeknav button:hover:not(:disabled) { background: var(--surface-2); }
.weeknav button:disabled { color: var(--faint); cursor: default; }
.weeknav .label { min-width: 150px; text-align: center; font-weight: 600; font-size: 14px; text-transform: none; letter-spacing: 0; color: var(--text); margin: 0; }
.weeknav .alltime[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 14px; }
.tiles.four { grid-template-columns: repeat(4, 1fr); }
.tile { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; }
.tile .n { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; font-variant-numeric: tabular-nums; }
.tile .l { color: var(--muted); font-size: 12.5px; margin-top: 2px; }
.sharp { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; color: var(--muted); font-size: 12.5px; margin-bottom: 26px; }
.pill { border: 1px solid var(--border); border-radius: 999px; padding: 2px 10px; background: var(--surface); color: var(--text); font-size: 12.5px; }
.filters { padding: 0 0 14px; margin-bottom: 8px; border-bottom: 1px solid var(--border); }
.search { width: 100%; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 9px 12px; outline: none; }
.search:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.chiprows { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
.chiprow { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.chiprow .k { color: var(--faint); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; width: 62px; flex-shrink: 0; }
.chip { font: inherit; font-size: 12.5px; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 999px; padding: 3px 10px; cursor: pointer; }
.chip:hover { border-color: var(--faint); }
.chip[aria-pressed="true"] { background: var(--text); color: var(--bg); border-color: var(--text); }
.day { margin-top: 30px; }
.day h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--muted); margin: 0 0 10px; display: flex; gap: 8px; align-items: baseline; }
.day h2 .c { color: var(--faint); font-weight: 500; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 18px 20px; margin-bottom: 12px; border-left: 4px solid var(--kind, var(--border)); }
.card.suppressed { opacity: 0.6; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.badge { font-size: 11.5px; font-weight: 600; letter-spacing: 0.02em; border-radius: 6px; padding: 2px 8px; }
.kind { color: var(--kind); background: color-mix(in srgb, var(--kind) 12%, transparent); text-transform: capitalize; }
.skill { color: var(--muted); background: var(--surface-2); font-weight: 500; }
.level { color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent); font-weight: 500; }
.level.design { color: var(--decision); border-color: color-mix(in srgb, var(--decision) 35%, transparent); }
.grade { margin-left: auto; border: 1px solid currentColor; font-weight: 600; }
.grade.got { color: var(--ok); } .grade.partial { color: var(--warn); } .grade.missed { color: var(--bug); }
.grade + .status { margin-left: 0; }
.selrow { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 10px; color: var(--muted); font-size: 12.5px; }
.statgrid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-top: 14px; }
.stathead { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--faint); margin: 26px 0 10px; }
.hotrow { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; padding: 10px 0; border-top: 1px solid var(--border); }
.hotrow:first-of-type { border-top: 0; }
.hotrow .hdot { width: 12px; height: 12px; border-radius: 50%; grid-row: 1 / span 2; }
.hotrow .hname span { color: var(--muted); }
.hotrow .hwhy { grid-column: 2; color: var(--muted); font-size: 13px; }
.hotrow .hacts { grid-column: 3; grid-row: 1 / span 2; display: flex; gap: 6px; }
.askrow { display: flex; gap: 10px; width: 100%; text-align: left; font: inherit; font-size: 13.5px; color: var(--text); background: transparent; border: 0; border-top: 1px solid var(--border); padding: 9px 0; cursor: pointer; }
.askrow:first-of-type { border-top: 0; }
.askrow .n { color: var(--muted); font-variant-numeric: tabular-nums; min-width: 2.2em; }
.askrow:hover span:last-child { text-decoration: underline; }
.heatwhy { margin: 12px 0 0; padding: 0; list-style: none; font-size: 13px; color: var(--muted); }
.heatwhy li { padding: 3px 0 3px 18px; position: relative; }
.heatwhy li::before { content: ""; position: absolute; left: 2px; top: 9px; width: 8px; height: 8px; border-radius: 50%; background: var(--c, var(--faint)); }
.panel { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px 18px; }
.panel.wide { grid-column: 1 / -1; }
.panel h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--muted); margin: 0 0 12px; }
.bar { display: grid; grid-template-columns: minmax(90px, 32%) 1fr auto; gap: 10px; align-items: center; font-size: 13.5px; padding: 4px 0; }
.bar .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar .track { height: 8px; background: var(--surface-2); border-radius: 4px; overflow: hidden; }
.bar .fill { display: block; height: 100%; background: var(--accent); border-radius: 4px; }
.bar .val { color: var(--muted); font-variant-numeric: tabular-nums; font-size: 12.5px; white-space: nowrap; }
.bar .val b { color: var(--text); font-weight: 600; }
.statnote { color: var(--muted); font-size: 13px; margin: 14px 0 0; }
.status { margin-left: auto; border: 1px solid var(--border); color: var(--muted); font-weight: 500; }
.status.tested { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 35%, transparent); }
.status.retest { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 40%, transparent); }
.status.suppressed { text-decoration: line-through; }
.q { font-size: 18px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.4; margin: 12px 0 8px; }
.meta { color: var(--muted); font-size: 12.5px; display: flex; flex-wrap: wrap; gap: 4px 10px; }
.meta code { font: 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: var(--surface-2); padding: 1px 6px; border-radius: 5px; color: var(--text); }
details { margin-top: 14px; }
summary { list-style: none; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; font-weight: 600; color: var(--accent); padding: 6px 12px; border-radius: 8px; background: var(--accent-soft); user-select: none; }
summary::-webkit-details-marker { display: none; }
summary::before { content: "▸"; transition: transform 0.15s; }
details[open] summary::before { transform: rotate(90deg); }
details[open] summary .show { display: none; }
details:not([open]) summary .hide { display: none; }
.answer { margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--border); }
.answer p { margin: 0 0 10px; }
.code { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; margin-top: 6px; background: var(--code-bg); }
.codebar { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; border-bottom: 1px solid var(--border); font-size: 11.5px; color: var(--muted); }
.copy { font: inherit; border: 1px solid var(--border); background: var(--surface); color: var(--text); padding: 2px 8px; border-radius: 6px; cursor: pointer; }
pre { margin: 0; padding: 12px 0; overflow-x: auto; font: 12.5px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; counter-reset: ln; }
pre .ln { display: block; padding: 0 14px 0 0; white-space: pre; }
pre .ln::before { counter-increment: ln; content: counter(ln); display: inline-block; width: 3em; padding-right: 1em; text-align: right; color: var(--faint); user-select: none; }
.empty { text-align: center; color: var(--muted); padding: 60px 16px; border: 1px dashed var(--border); border-radius: 16px; margin-top: 24px; background: var(--surface); }
.empty strong { display: block; color: var(--text); font-size: 16px; margin-bottom: 4px; }
.empty button { margin-top: 12px; }
footer { margin-top: 48px; color: var(--faint); font-size: 12px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.testbtn { font: inherit; font-size: 14px; font-weight: 600; border: 0; background: var(--accent); color: var(--surface); padding: 9px 14px; border-radius: 10px; cursor: pointer; }
.testbtn:hover { filter: brightness(1.08); }
.btn { font: inherit; font-size: 13.5px; font-weight: 600; border: 1px solid var(--border); background: var(--surface); color: var(--text); padding: 8px 14px; border-radius: 9px; cursor: pointer; }
.btn:hover:not(:disabled) { border-color: var(--faint); }
.btn:disabled { opacity: 0.5; cursor: default; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--surface); }
.btn.quiet { border-color: transparent; background: transparent; color: var(--muted); }
.btn.got { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 45%, transparent); }
.btn.partial { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
.btn.missed { color: var(--bug); border-color: color-mix(in srgb, var(--bug) 45%, transparent); }
.btn kbd { margin-left: 6px; }
.testhead { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; color: var(--muted); font-size: 13px; }
.progress { height: 4px; background: var(--surface-2); border-radius: 999px; overflow: hidden; margin-bottom: 18px; }
.progress span { display: block; height: 100%; background: var(--accent); transition: width 0.2s; }
.retestbadge { color: var(--warn); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); font-weight: 500; }
textarea.reply { width: 100%; min-height: 130px; resize: vertical; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; margin-top: 14px; outline: none; }
textarea.reply:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 14px; }
.actions .spacer { flex: 1; }
.yours { white-space: pre-wrap; background: var(--surface-2); border-radius: 10px; padding: 10px 12px; margin: 0 0 12px; }
.label { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--faint); margin: 0 0 6px; }
.err { color: var(--bug); font-size: 13px; margin-top: 10px; }
.summary .tiles { margin: 14px 0; grid-template-columns: repeat(3, 1fr); }
.summary ul { margin: 10px 0 0; padding-left: 18px; color: var(--muted); font-size: 13.5px; }
kbd { font: 11px ui-monospace, Menlo, monospace; border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; color: var(--muted); background: var(--surface); }
@media (max-width: 640px) {
  .wrap { padding-top: 24px; }
  .tiles, .tiles.four { grid-template-columns: repeat(2, 1fr); }
  .statgrid { grid-template-columns: 1fr; }
  .weeknav { width: 100%; justify-content: space-between; }
  .weeknav .label { min-width: 0; }
  .q { font-size: 16.5px; }
  .card { padding: 16px; }
  .chiprow .k { width: 100%; }
  .testbtn { width: 100%; }
  .summary .tiles { grid-template-columns: repeat(3, 1fr); }
}
`;

// Client script. Plain ES2017, no template literals, so it embeds cleanly. All entry text goes through textContent.
const JS = String.raw`
(function () {
  var DATA = JSON.parse(document.getElementById("selflore-data").textContent);
  var NOW = new Date();
  var KIND_VAR = { bug: "--bug", decision: "--decision", concept: "--concept", pattern: "--pattern" };
  var STATUS_LABEL = { untested: "Untested", tested: "Tested", suppressed: "Suppressed", retest: "To revisit" };
  var LEVEL_LABEL = { detail: "Detail", design: "Design" };
  var GRADE_LABEL = { got: "Got it", partial: "Partial", missed: "Missed" };
  var VIEWS = ["list", "graph", "stats"];
  var GROUPS = ["project", "skill", "kind"];

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function parse(s) { var p = s.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function monday(s) { var d = parse(s); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d); }
  function addDays(s, n) { var d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function fmt(s, opts) { return parse(s).toLocaleDateString(undefined, Object.assign({ timeZone: "UTC" }, opts)); }

  var init = DATA.initial || {};
  var state = { week: DATA.week_start, all: !!init.all, project: init.project || null, level: null, skill: null, kind: null, status: null, q: "", view: "list", group: "project", filters: null };
  (location.hash.slice(1) || "").split("&").forEach(function (kv) {
    var p = kv.split("="); var k = decodeURIComponent(p[0] || ""); var v = p[1] ? decodeURIComponent(p[1]) : "";
    if (k === "all") state.all = true;
    else if (k === "week" && /^\d{4}-\d{2}-\d{2}$/.test(v)) state.week = monday(v);
    else if (k === "view" && VIEWS.indexOf(v) >= 0) state.view = v;
    else if (k === "group" && GROUPS.indexOf(v) >= 0) state.group = v;
    else if (["project", "level", "skill", "kind", "status"].indexOf(k) >= 0 && v) state[k] = v;
  });
  // A quiet week shouldn't open on an empty page: with no link state, fall back to All time.
  if (!location.hash.slice(1) && !state.all && DATA.entries.length &&
      !DATA.entries.some(function (e) { return monday(e.date) === state.week; })) state.all = true;
  var earliest = DATA.entries.reduce(function (m, e) { var w = monday(e.date); return w < m ? w : m; }, DATA.week_start);

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "class") el.className = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return el;
  }

  function inScope(e) { return state.all || monday(e.date) === state.week; }
  // "skill" is the filter key for a topic; an entry matches on any of its topics.
  function topicsOf(e) { return e.topics && e.topics.length ? e.topics : (e.skill ? [e.skill] : []); }
  function valuesOf(e, key) { return key === "skill" ? topicsOf(e) : (e[key] ? [e[key]] : []); }
  var MAX_TOPIC_CHIPS = 24;
  function matches(e, skip) {
    if (skip !== "project" && state.project && e.project !== state.project) return false;
    if (skip !== "level" && state.level && e.level !== state.level) return false;
    if (skip !== "skill" && state.skill && topicsOf(e).indexOf(state.skill) < 0) return false;
    if (skip !== "kind" && state.kind && e.kind !== state.kind) return false;
    if (skip !== "status" && state.status && e.status !== state.status) return false;
    if (state.q && !hasText(e, state.q)) return false;
    return true;
  }
  function hasText(e, q) {
    return (e.testable + " " + e.paths.join(" ") + " " + e.project + " " + topicsOf(e).join(" ")).toLowerCase().indexOf(q.toLowerCase()) >= 0;
  }

  function statusText(e) { return STATUS_LABEL[e.status] || e.status; }

  function renderNav() {
    var label = document.getElementById("weeklabel");
    label.textContent = state.all ? "Since " + fmt(earliest, { month: "short", day: "numeric" }) : (state.week === DATA.week_start ? "This week · " : "Week of ") + fmt(state.week, { month: "short", day: "numeric" });
    document.getElementById("prev").disabled = state.all || state.week <= earliest;
    document.getElementById("next").disabled = state.all || state.week >= DATA.week_start;
    document.getElementById("alltime").setAttribute("aria-pressed", String(state.all));
  }

  function renderTiles(scope) {
    var topics = {};
    scope.forEach(function (e) { topicsOf(e).forEach(function (t) { topics[t] = true; }); });
    var tiles = [
      [scope.length, state.all ? "Notes captured" : "Captured this week"],
      [Object.keys(topics).length, "Topics"],
      [scope.filter(function (e) { return e.status === "tested"; }).length, "Tested & solid"],
      [scope.filter(function (e) { return e.status === "retest"; }).length, "To revisit"],
    ];
    var el = document.getElementById("tiles"); el.textContent = "";
    tiles.forEach(function (t) { el.appendChild(h("div", { class: "tile" }, h("div", { class: "n", text: String(t[0]) }), h("div", { class: "l", text: t[1] }))); });
  }

  function chipRow(key, label, scope, labeler) {
    var values = {};
    scope.filter(function (e) { return matches(e, key); }).forEach(function (e) { valuesOf(e, key).forEach(function (v) { values[v] = (values[v] || 0) + 1; }); });
    if (state[key] && !values[state[key]]) values[state[key]] = 0;
    var keys = Object.keys(values).sort();
    if (keys.length < 2 && !state[key]) return null;
    // Topics are open-ended: show the most used, and leave the rest to search.
    var hidden = 0;
    if (key === "skill" && keys.length > MAX_TOPIC_CHIPS) {
      var top = keys.slice().sort(function (a, b) { return values[b] - values[a] || (a < b ? -1 : 1); }).slice(0, MAX_TOPIC_CHIPS);
      if (state[key] && top.indexOf(state[key]) < 0) top.push(state[key]);
      hidden = keys.length - top.length;
      keys = top.sort();
    }
    var row = h("div", { class: "chiprow" }, h("span", { class: "k", text: label }));
    row.appendChild(h("button", { class: "chip", "aria-pressed": String(!state[key]), onclick: function () { state[key] = null; render(); }, text: "All" }));
    keys.forEach(function (v) {
      row.appendChild(h("button", {
        class: "chip", "aria-pressed": String(state[key] === v),
        onclick: function () { state[key] = state[key] === v ? null : v; render(); },
        text: (labeler ? labeler(v) : v) + " · " + values[v],
      }));
    });
    if (hidden) row.appendChild(h("span", { class: "k", text: "+" + hidden + " more · search to find them" }));
    return row;
  }

  // The chip rows are tall, so the graph and stats views start with them folded away.
  function filtersOpen() { return state.filters === null ? state.view === "list" : state.filters; }
  function renderChips(scope) {
    var el = document.getElementById("chips"); el.textContent = "";
    var active = ["project", "level", "skill", "kind", "status"].filter(function (k) { return state[k]; });
    var fb = document.getElementById("filterbtn");
    fb.textContent = (filtersOpen() ? "Hide filters" : "Filters") + (active.length ? " · " + active.length : "");
    fb.setAttribute("aria-expanded", String(filtersOpen()));
    if (!filtersOpen()) {
      if (active.length) {
        var row = h("div", { class: "chiprow" });
        active.forEach(function (k) {
          row.appendChild(h("button", { class: "chip", "aria-pressed": "true", title: "Remove this filter", onclick: function () { state[k] = null; render(); }, text: state[k] + " ✕" }));
        });
        el.appendChild(row);
      }
    } else
    { [chipRow("project", "Project", scope),
     chipRow("level", "Level", scope, function (v) { return LEVEL_LABEL[v] || v; }),
     chipRow("skill", "Topic", scope),
     chipRow("kind", "Kind", scope, function (v) { return v.charAt(0).toUpperCase() + v.slice(1); }),
     chipRow("status", "Status", scope, function (v) { return STATUS_LABEL[v] || v; })]
      .forEach(function (r) { if (r) el.appendChild(r); }); }
    // A project or topic filter is a cluster: offer a short test on just that.
    var cluster = clusterScope();
    if (cluster && DATA.server) {
      var n = clusterCount(cluster);
      el.appendChild(h("div", { class: "selrow" },
        n ? h("button", { class: "btn primary", text: (cluster.q ? "Test these · " : "Test this selection · ") + n, onclick: function () { startTest(cluster); } }) : null,
        h("span", { text: n ? "A short test on " + scopeText(cluster) + ": what you missed last time first, then " + (cluster.q ? "the notes this search shows." : "what you haven't been asked.")
                              : "Nothing to test in " + scopeText(cluster) + " right now." })));
    }
  }

  // What "Test this selection" covers: a project, a topic, a search of 3+ characters, or any mix.
  function clusterScope() {
    var q = state.q.trim();
    if (!state.project && !state.skill && q.length < 3) return null;
    var s = {};
    if (state.project) s.project = state.project;
    if (state.skill) s.skill = state.skill;
    if (q.length >= 3) s.q = q;
    return s;
  }
  function scopeText(s) { return [s.project, s.skill, s.q ? "“" + s.q + "”" : null].filter(Boolean).join(" · "); }
  // The notes a scope would test, hottest first. A search tests what it shows, even notes already passed.
  function scopeEntries(s) {
    return DATA.entries.filter(function (e) {
      if (e.status === "suppressed") return false;
      if (s.project && e.project !== s.project) return false;
      if (s.skill && topicsOf(e).indexOf(s.skill) < 0) return false;
      if (s.q) return hasText(e, s.q);
      return e.status === "untested" || e.status === "retest";
    }).sort(function (a, b) { return (b.heat == null ? 0.5 : b.heat) - (a.heat == null ? 0.5 : a.heat); });
  }
  // Mirrors the server's cluster pool: untested plus anything to revisit, capped at a test's length.
  function clusterCount(s) {
    return Math.min(s.q ? 5 : 10, scopeEntries(s).length);
  }

  function codeBlock(e) {
    var pre = h("pre");
    e.snippet.split("\n").forEach(function (line) { pre.appendChild(h("span", { class: "ln", text: line || " " })); });
    var copy = h("button", { class: "copy", text: "Copy", onclick: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(e.snippet) : Promise.reject()).then(
        function () { copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy"; }, 1200); },
        function () { copy.textContent = "Select & copy"; });
    } });
    var lines = e.snippet.split("\n").length;
    var info = [e.snippetLang, lines + (lines === 1 ? " line" : " lines"), e.commit ? "@ " + e.commit : ""].filter(Boolean).join(" · ");
    return h("div", { class: "code" }, h("div", { class: "codebar" }, h("span", { text: info }), copy), pre);
  }

  // Only shown when there is something to say: warm or stuck. Settled and no-signal notes stay plain.
  function heatBadge(e) {
    if (e.heat == null || e.heat < selfloreHeat.WARM) return null;
    var b = h("span", { class: "badge heat", title: (e.heat_why || []).join("; "), text: e.heat >= selfloreHeat.HOT ? "Stuck here" : "Warm" });
    b.style.color = selfloreHeat.color(e.heat);
    b.style.borderColor = selfloreHeat.color(e.heat, 0.45);
    return b;
  }
  function topicBadges(e) {
    var f = document.createDocumentFragment();
    topicsOf(e).forEach(function (t) { f.appendChild(h("span", { class: "badge skill", text: t })); });
    return f;
  }
  function card(e) {
    var c = h("article", { class: "card" + (e.status === "suppressed" ? " suppressed" : ""), id: e.id });
    c.style.setProperty("--kind", "var(" + (KIND_VAR[e.kind] || "--border") + ")");
    c.appendChild(h("div", { class: "row" },
      h("span", { class: "badge kind", text: e.kind }),
      h("span", { class: "badge level " + e.level, text: LEVEL_LABEL[e.level] || e.level }),
      topicBadges(e),
      e.last_grade ? h("span", { class: "badge grade " + e.last_grade, title: "Your last answer", text: GRADE_LABEL[e.last_grade] + (e.attempts > 1 ? " ×" + e.attempts : "") }) : null,
      h("span", { class: "badge status " + e.status, text: statusText(e) }),
      heatBadge(e)));
    c.appendChild(h("div", { class: "q", text: e.testable }));
    var meta = h("div", { class: "meta" });
    if (e.project) meta.appendChild(h("span", { text: e.project }));
    e.paths.forEach(function (p) { meta.appendChild(h("code", { text: p })); });
    c.appendChild(meta);
    var answer = h("div", { class: "answer" });
    e.prose.split(/\n\s*\n/).forEach(function (para) { if (para.trim()) answer.appendChild(h("p", { text: para.replace(/\s*\n\s*/g, " ").trim() })); });
    if (e.snippet) answer.appendChild(codeBlock(e));
    c.appendChild(h("details", null,
      h("summary", null, h("span", { class: "show", text: "Show answer" }), h("span", { class: "hide", text: "Hide answer" })),
      answer));
    return c;
  }

  function renderList(scope) {
    var list = document.getElementById("list"); list.textContent = "";
    var shown = scope.filter(function (e) { return matches(e); });
    if (DATA.entries.length === 0) {
      list.appendChild(h("div", { class: "empty" }, h("strong", { text: "Nothing captured yet" }), "Work normally in Claude Code. Lore-worthy moments land here as they happen."));
      return;
    }
    if (shown.length === 0) {
      var filtered = state.project || state.level || state.skill || state.kind || state.status || state.q;
      list.appendChild(h("div", { class: "empty" },
        h("strong", { text: filtered ? "No entries match these filters" : "Nothing captured this week" }),
        filtered ? null : "Try another week or switch to All time.",
        filtered ? h("button", { class: "chip", text: "Clear filters", onclick: function () {
          state.project = state.level = state.skill = state.kind = state.status = null; state.q = ""; document.getElementById("search").value = ""; render();
        } }) : null));
      return;
    }
    var days = {};
    shown.forEach(function (e) { (days[e.date] = days[e.date] || []).push(e); });
    Object.keys(days).sort().reverse().forEach(function (d) {
      var sec = h("section", { class: "day" }, h("h2", null, fmt(d, { weekday: "long", month: "short", day: "numeric" }), h("span", { class: "c", text: String(days[d].length) })));
      days[d].sort(function (a, b) { return a.id < b.id ? -1 : 1; }).forEach(function (e) { sec.appendChild(card(e)); });
      list.appendChild(sec);
    });
  }

  function syncHash() {
    var parts = [];
    if (state.all) parts.push("all"); else if (state.week !== DATA.week_start) parts.push("week=" + state.week);
    if (state.view !== "list") parts.push("view=" + state.view);
    if (state.view === "graph" && state.group !== "project") parts.push("group=" + state.group);
    ["project", "level", "skill", "kind", "status"].forEach(function (k) { if (state[k]) parts.push(k + "=" + encodeURIComponent(state[k])); });
    history.replaceState(null, "", parts.length ? "#" + parts.join("&") : location.pathname);
  }

  // ---- Stats view: pass rates for the entries in view ----
  function pctText(pass, total) { return total ? Math.round((pass / total) * 100) + "%" : "–"; }
  function barPanel(title, rows, wide) {
    var box = h("section", { class: "panel" + (wide ? " wide" : "") }, h("h2", { text: title }));
    rows.forEach(function (r) {
      var fill = h("span", { class: "fill" }); fill.style.width = (r.total ? (r.pass / r.total) * 100 : 0) + "%";
      box.appendChild(h("div", { class: "bar", title: r.pass + " of " + r.total + " passed" },
        h("span", { class: "name", text: r.name }),
        h("span", { class: "track" }, fill),
        h("span", { class: "val" }, h("b", { text: pctText(r.pass, r.total) }), " · " + r.pass + "/" + r.total)));
    });
    return box;
  }
  function groupRows(rs, key, byName) {
    var g = {};
    rs.forEach(function (r) { var k = key(r); if (!k) return; g[k] = g[k] || { name: k, pass: 0, total: 0 }; g[k].total++; if (r.grade === "got") g[k].pass++; });
    return Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return byName ? (a.name < b.name ? -1 : 1) : b.total - a.total || (a.name < b.name ? -1 : 1); });
  }
  function renderStats(shown) {
    var el = document.getElementById("statsview"); el.textContent = "";
    var byId = {};
    shown.forEach(function (e) { byId[e.id] = e; });
    var rs = (DATA.results || []).filter(function (r) { return byId[r.entry_id]; });

    // 1. Where you get stuck: read from what you did, not from tests you were made to take.
    var stuck = h("section", { class: "panel wide" }, h("h2", { text: "Where you get stuck" }));
    var hot = (DATA.hot || []).filter(function (a) { return !state.project || a.project === state.project; });
    if (!hot.length) stuck.appendChild(h("p", { class: "statnote", text: "Nothing stands out yet. An area shows up here when you ask about it again, a test keeps failing in its files, or you miss a question on it." }));
    hot.forEach(function (a) {
      var row = h("div", { class: "hotrow" });
      var dot = h("i", { class: "hdot" }); dot.style.background = selfloreHeat.color(a.heat);
      row.appendChild(dot);
      row.appendChild(h("div", { class: "hname" }, h("strong", { text: a.topic }), h("span", { text: " · " + a.project })));
      row.appendChild(h("div", { class: "hwhy", text: a.hot_notes + " of " + a.notes + (a.notes === 1 ? " note" : " notes") + ": " + a.why.join("; ") }));
      var acts = h("div", { class: "hacts" });
      acts.appendChild(h("button", { class: "btn", text: "Show", onclick: function () { state.project = a.project; state.skill = a.topic; state.all = true; state.view = "list"; render(); window.scrollTo(0, 0); } }));
      if (DATA.server) acts.appendChild(h("button", { class: "btn", text: "Test me", onclick: function () { startTest({ project: a.project, skill: a.topic }); } }));
      row.appendChild(acts);
      stuck.appendChild(row);
    });
    stuck.style.marginBottom = "14px";
    el.appendChild(stuck);

    // 2. Recall activity: the notes doing their job.
    var act = DATA.activity || { days: 30, asks: 0, reasks: 0, loops: 0, asked: [] };
    var all = {}; DATA.entries.forEach(function (e) { all[e.id] = e; });
    var tiles2 = h("section", { class: "tiles four", "aria-label": "Recall activity" });
    [[String(act.asks), "Questions answered from your notes · " + act.days + " days"],
     [String(act.reasks), "Asked again"],
     [String(act.loops), "Fail → fix loops"],
     [String(shown.filter(function (e) { return e.heat != null && e.heat >= selfloreHeat.HOT; }).length), "Notes where you get stuck"]].forEach(function (t) {
      tiles2.appendChild(h("div", { class: "tile" }, h("div", { class: "n", text: t[0] }), h("div", { class: "l", text: t[1] })));
    });
    el.appendChild(tiles2);
    var asked = (act.asked || []).filter(function (a) { return all[a.id]; });
    if (asked.length) {
      var ap = h("section", { class: "panel wide" }, h("h2", { text: "Notes you needed most" }));
      asked.forEach(function (a) {
        ap.appendChild(h("button", { class: "askrow", onclick: function () { state.q = ""; state.all = true; state.view = "list"; state.project = all[a.id].project; render(); var c = document.getElementById(a.id); if (c) c.scrollIntoView({ block: "center" }); } },
          h("span", { class: "n", text: a.n + "×" }), h("span", { text: all[a.id].testable })));
      });
      ap.style.marginBottom = "14px";
      el.appendChild(ap);
    }

    // 3. Tests you chose to take.
    el.appendChild(h("h3", { class: "stathead", text: "Tests you took" }));
    if (!rs.length) {
      el.appendChild(h("p", { class: "statnote", text: shown.length ? "None of the " + shown.length + " notes in view have been tested. That is fine: a test is something you ask for." : "No notes in view. Try another week or All time." }));
      return;
    }
    var pass = function (list) { return list.filter(function (r) { return r.grade === "got"; }).length; };
    var first = rs.filter(function (r) { return !r.is_retest; }), retest = rs.filter(function (r) { return r.is_retest; });
    var tiles = h("section", { class: "tiles four", "aria-label": "Pass rates" });
    [[pctText(pass(rs), rs.length), "Pass rate · " + pass(rs) + "/" + rs.length],
     [String(rs.length), "Answers"],
     [pctText(pass(first), first.length), "First-attempt pass"],
     [pctText(pass(retest), retest.length), "Second-time pass"]].forEach(function (t) {
      tiles.appendChild(h("div", { class: "tile" }, h("div", { class: "n", text: t[0] }), h("div", { class: "l", text: t[1] })));
    });
    el.appendChild(tiles);
    var grid = h("div", { class: "statgrid" });
    grid.appendChild(barPanel("By level", groupRows(rs, function (r) { return LEVEL_LABEL[byId[r.entry_id].level] || byId[r.entry_id].level; })));
    grid.appendChild(barPanel("By topic", groupRows(rs, function (r) { return byId[r.entry_id].skill; })));
    grid.appendChild(barPanel("By project", groupRows(rs, function (r) { return byId[r.entry_id].project; }), true));
    var weeks = groupRows(rs, function (r) { return r.week; }, true);
    weeks.forEach(function (w) { w.name = "Week of " + fmt(w.name, { month: "short", day: "numeric" }); });
    grid.appendChild(barPanel("By week answered", weeks, true));
    el.appendChild(grid);
    var observed = Math.round((pass(rs) / rs.length) * 100);
    el.appendChild(h("p", { class: "statnote", text: "Pass rate is the share of answers graded Got it, for the entries in view. You rated yourself " + DATA.rating + "/10 (≈" + DATA.rating * 10 + "%); observed " + observed + "%." }));
  }

  // ---- Graph view: a 3D heat map by default, with the flat one a click away ----
  var heatbar = document.getElementById("heatbar");
  if (heatbar) heatbar.style.background = selfloreHeat.gradient();
  var graph = null, graph3d = null;
  // 3D needs the bundle the notes server ships and a browser with WebGL. Without either, the page is flat.
  var can3d = !!DATA.server && (function () {
    try { var c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; }
  })();
  var bundle = "none"; // none | loading | ready | failed
  function pref(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch (e) { return fallback; } }
  function setPref(key, v) { try { localStorage.setItem(key, v); } catch (e) {} }
  state.dim = can3d && pref("selflore-graph-dim", "3d") !== "2d" ? "3d" : "2d";
  state.labels = pref("selflore-graph-labels", "on") !== "off";
  function graphOpts() {
    return {
      h: h, card: card, now: NOW, links: DATA.links || [],
      wrap: document.getElementById("gwrap"), canvas: document.getElementById("gcanvas"),
      panel: document.getElementById("gpanel"), empty: document.getElementById("gempty"),
      canTest: !!DATA.server, clusterCount: clusterCount,
      onTest: function (scope) { startTest(scope); },
      onFilter: function (key, value) { state[key] = value === "(none)" ? null : value; state.view = "list"; render(); window.scrollTo(0, 0); },
    };
  }
  function activeGraph() { return state.dim === "3d" && graph3d ? graph3d : graph; }
  function loadBundle() {
    bundle = "loading";
    var s = document.createElement("script");
    s.src = "/vendor/graph3d.js";
    s.onload = function () { bundle = window.selfloreGraph3d ? "ready" : "failed"; if (bundle === "failed") state.dim = "2d"; render(); };
    s.onerror = function () { bundle = "failed"; state.dim = "2d"; render(); };
    document.head.appendChild(s);
  }
  function renderGraph(shown) {
    var live = shown.filter(function (e) { return e.status !== "suppressed"; });
    var wrapEl = document.getElementById("gwrap"), canvasEl = document.getElementById("gcanvas"), holder = document.getElementById("g3d");
    var hint = document.getElementById("ghint"); hint.textContent = "";
    if (state.dim === "3d" && bundle === "none") loadBundle();
    var three = state.dim === "3d" && bundle === "ready";
    if (state.dim === "3d" && bundle === "loading") hint.appendChild(h("span", { text: "Loading the 3D view…" }));
    if (!state.all && live.length < 8 && DATA.entries.length > live.length) {
      hint.appendChild(h("span", { text: live.length + (live.length === 1 ? " note" : " notes") + " in this week." }));
      hint.appendChild(h("button", { class: "chip", text: "Show all time", onclick: function () { state.all = true; render(); } }));
    }
    Array.prototype.forEach.call(document.querySelectorAll("#groupseg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-group") === state.group)); });
    Array.prototype.forEach.call(document.querySelectorAll("#dimseg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-dim") === state.dim)); });
    document.getElementById("dimseg").hidden = !can3d || bundle === "failed";
    var lb = document.getElementById("glabels");
    lb.hidden = !three; lb.setAttribute("aria-pressed", String(state.labels)); lb.textContent = state.labels ? "Labels on" : "Labels off";
    wrapEl.classList.toggle("three", three);
    holder.hidden = !three; canvasEl.hidden = three;

    if (three) {
      if (!graph3d) {
        var o = graphOpts(); o.wrap = holder;
        try { graph3d = window.selfloreGraph3d(o); graph3d.setLabels(state.labels); }
        catch (e) { bundle = "failed"; state.dim = "2d"; render(); return; }
      }
      if (graph && graph.hasPanel() ) graph.closePanel();
      graph3d.resize();
      graph3d.setData(live, state.group);
      return;
    }
    if (graph3d) { if (graph3d.hasPanel()) graph3d.closePanel(); graph3d.pause(); }
    if (!graph) graph = selfloreGraph(graphOpts());
    graph.resize();
    graph.setData(live, state.group);
  }
  document.getElementById("gzoomin").onclick = function () { var g = activeGraph(); if (g) g.zoom(1.3); };
  document.getElementById("gzoomout").onclick = function () { var g = activeGraph(); if (g) g.zoom(1 / 1.3); };
  document.getElementById("gzoomfit").onclick = function () { var g = activeGraph(); if (g) g.fit(); };
  Array.prototype.forEach.call(document.querySelectorAll("#dimseg button"), function (b) {
    b.onclick = function () { state.dim = b.getAttribute("data-dim"); setPref("selflore-graph-dim", state.dim); render(); };
  });
  document.getElementById("glabels").onclick = function () {
    state.labels = !state.labels; setPref("selflore-graph-labels", state.labels ? "on" : "off");
    if (graph3d) graph3d.setLabels(state.labels);
    render();
  };

  function render() {
    var scope = DATA.entries.filter(inScope);
    var shown = scope.filter(function (e) { return matches(e); });
    renderNav(); renderTiles(scope); renderChips(scope);
    VIEWS.forEach(function (v) { document.getElementById(v === "list" ? "list" : v + "view").hidden = state.view !== v; });
    Array.prototype.forEach.call(document.querySelectorAll("#viewseg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-view") === state.view)); });
    if (state.view !== "graph" && graph3d) graph3d.pause(); // no rendering while it is out of sight
    if (state.view === "graph") renderGraph(shown);
    else if (state.view === "stats") renderStats(shown);
    else renderList(scope);
    syncHash();
  }

  Array.prototype.forEach.call(document.querySelectorAll("#viewseg button"), function (b) {
    b.onclick = function () { state.view = b.getAttribute("data-view"); state.filters = null; render(); };
  });
  document.getElementById("filterbtn").onclick = function () { state.filters = !filtersOpen(); render(); };
  Array.prototype.forEach.call(document.querySelectorAll("#groupseg button"), function (b) {
    b.onclick = function () { state.group = b.getAttribute("data-group"); render(); };
  });

  document.getElementById("prev").onclick = function () { state.week = addDays(state.week, -7); render(); };
  document.getElementById("next").onclick = function () { state.week = addDays(state.week, 7); render(); };
  document.getElementById("alltime").onclick = function () { state.all = !state.all; render(); };
  var search = document.getElementById("search");
  search.addEventListener("input", function () { state.q = search.value.trim(); render(); });

  var sharp = document.getElementById("sharp");
  if (DATA.keep_sharp.length) {
    sharp.appendChild(document.createTextNode("Keeping sharp:"));
    DATA.keep_sharp.forEach(function (k) { sharp.appendChild(h("span", { class: "pill", text: k })); });
    sharp.appendChild(document.createTextNode("· self-rating " + DATA.rating + "/10"));
  }
  document.getElementById("generated").textContent = "Generated " + new Date(DATA.generated_at).toLocaleString();

  // ---- In-page test (only when served by the local notes server) ----
  var TOKEN = new URLSearchParams(location.search).get("t") || "";
  var test = null; // { questions, i, revealed, results: [{q, grade, message}], skipped, unfair }

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { "content-type": "application/json", "x-selflore-token": TOKEN },
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ("HTTP " + r.status + (r.status === 403 ? " (reopen with npx selflore notes)" : "")));
        return j;
      });
    });
  }
  function draftKey(id) { return "selflore-draft:" + id; }
  function getDraft(id) { try { return localStorage.getItem(draftKey(id)) || ""; } catch (e) { return ""; } }
  function setDraft(id, v) { try { if (v) localStorage.setItem(draftKey(id), v); else localStorage.removeItem(draftKey(id)); } catch (e) {} }

  function showTest(on) {
    document.getElementById("notesview").hidden = on;
    document.getElementById("testview").hidden = !on;
    document.getElementById("testbtn").hidden = on || !DATA.server;
    document.querySelector(".weeknav").hidden = on;
    window.scrollTo(0, 0);
  }

  function paras(text) {
    var box = h("div");
    text.split(/\n\s*\n/).forEach(function (p) { if (p.trim()) box.appendChild(h("p", { text: p.replace(/\s*\n\s*/g, " ").trim() })); });
    return box;
  }

  function quizUrl(scope) {
    var q = [];
    if (scope && scope.project) q.push("project=" + encodeURIComponent(scope.project));
    if (scope && scope.skill) q.push("skill=" + encodeURIComponent(scope.skill));
    // A search sends the notes it shows, so the test is on exactly what the user is looking at.
    if (scope && scope.q) q.push("ids=" + encodeURIComponent(scopeEntries(scope).slice(0, 12).map(function (e) { return e.id; }).join(",")));
    return "/api/quiz" + (q.length ? "?" + q.join("&") : "");
  }

  // scope = { project, skill } runs a cluster test; no scope is a general one across everything recent.
  function startTest(scope) {
    var btn = document.getElementById("testbtn");
    btn.disabled = true;
    api("GET", quizUrl(scope)).then(function (j) {
      btn.disabled = false;
      test = { questions: j.questions || [], i: 0, revealed: false, results: [], skipped: 0, unfair: 0, error: "", scope: scope || null };
      showTest(true);
      if (!test.questions.length) renderSummary(); else renderQuestion();
    }, function (err) { btn.disabled = false; btn.textContent = "Test unavailable: " + err.message; });
  }

  function renderQuestion() {
    var q = test.questions[test.i];
    var n = test.questions.length;
    var view = document.getElementById("testview"); view.textContent = "";
    view.appendChild(h("div", { class: "testhead" },
      h("span", { text: (test.scope ? "Cluster test · " + scopeText(test.scope) + " · question " : "Question ") + (test.i + 1) + " of " + n + " · answer in your own words, then grade yourself honestly" }),
      h("button", { class: "btn quiet", text: "End test", onclick: renderSummary })));
    var bar = h("div", { class: "progress" }, h("span")); bar.firstChild.style.width = Math.round((test.i / n) * 100) + "%";
    view.appendChild(bar);

    var c = h("article", { class: "card" });
    c.style.setProperty("--kind", "var(" + (KIND_VAR[q.kind] || "--border") + ")");
    c.appendChild(h("div", { class: "row" },
      h("span", { class: "badge kind", text: q.kind }),
      h("span", { class: "badge level " + q.level, text: LEVEL_LABEL[q.level] || q.level }),
      topicBadges(q),
      q.retest ? h("span", { class: "badge retestbadge", text: "Retest" }) : null));
    c.appendChild(h("div", { class: "q", text: q.testable }));
    var meta = h("div", { class: "meta" });
    if (q.project) meta.appendChild(h("span", { text: q.project }));
    q.paths.forEach(function (p) { meta.appendChild(h("code", { text: p })); });
    c.appendChild(meta);
    // Detail questions are often about the code itself, so it can be shown before answering.
    var codeFirst = q.snippet && q.level === "detail";
    if (codeFirst) c.appendChild(h("details", null,
      h("summary", null, h("span", { class: "show", text: "Show code" }), h("span", { class: "hide", text: "Hide code" })),
      codeBlock(q)));

    var reply = h("textarea", { class: "reply", placeholder: "Your answer: the why, and what would break…  (⌘/Ctrl+Enter to reveal)" });
    reply.value = getDraft(q.id);
    reply.addEventListener("input", function () { setDraft(q.id, reply.value); });
    c.appendChild(reply);

    var err = h("div", { class: "err" });
    var actions = h("div", { class: "actions" });
    function lock(on) { Array.prototype.forEach.call(actions.querySelectorAll("button"), function (b) { b.disabled = on; }); }
    function next() { test.i++; test.revealed = false; if (test.i >= test.questions.length) renderSummary(); else renderQuestion(); }
    function grade(g) {
      lock(true); err.textContent = "";
      api("POST", "/api/answer", { entry_id: q.id, grade: g, answer: reply.value, scoped: !!test.scope }).then(function (j) {
        test.results.push({ q: q, grade: g, message: j.message || "" });
        setDraft(q.id, "");
        next();
      }, function (e) { lock(false); err.textContent = "Couldn't save: " + e.message; });
    }
    function unfair() {
      lock(true); err.textContent = "";
      api("POST", "/api/suppress", { entry_id: q.id }).then(function () { test.unfair++; setDraft(q.id, ""); next(); },
        function (e) { lock(false); err.textContent = "Couldn't save: " + e.message; });
    }
    function reveal() {
      test.revealed = true;
      var ans = h("div", { class: "answer" });
      if (reply.value.trim()) { ans.appendChild(h("div", { class: "label", text: "Your answer" })); ans.appendChild(h("div", { class: "yours", text: reply.value.trim() })); }
      ans.appendChild(h("div", { class: "label", text: "Answer key" }));
      ans.appendChild(paras(q.prose));
      if (q.snippet && !codeFirst) ans.appendChild(codeBlock(q));
      c.insertBefore(ans, actions);
      actions.textContent = "";
      actions.appendChild(h("button", { class: "btn got", onclick: function () { grade("got"); } }, "Got it", h("kbd", { text: "1" })));
      actions.appendChild(h("button", { class: "btn partial", onclick: function () { grade("partial"); } }, "Partial", h("kbd", { text: "2" })));
      actions.appendChild(h("button", { class: "btn missed", onclick: function () { grade("missed"); } }, "Missed", h("kbd", { text: "3" })));
      actions.appendChild(h("span", { class: "spacer" }));
      actions.appendChild(h("button", { class: "btn quiet", text: "Unfair question", title: "Never ask this again", onclick: unfair }));
      // The answer is now shown read-only above the key; drop the box so 1/2/3 grade instead of typing.
      reply.remove();
      actions.firstChild.focus({ preventScroll: true });
      actions.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    test.grade = grade; test.reveal = reveal;
    reply.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && !test.revealed) { ev.preventDefault(); reveal(); } });

    actions.appendChild(h("button", { class: "btn primary", text: "Reveal answer", onclick: reveal }));
    actions.appendChild(h("button", { class: "btn", text: "Skip", title: "Not recorded; it stays for a later test", onclick: function () { test.skipped++; next(); } }));
    actions.appendChild(h("span", { class: "spacer" }));
    actions.appendChild(h("button", { class: "btn quiet", text: "Unfair question", title: "Never ask this again", onclick: unfair }));
    c.appendChild(actions);
    c.appendChild(err);
    view.appendChild(c);
    reply.focus();
  }

  function renderSummary() {
    var view = document.getElementById("testview"); view.textContent = "";
    var r = test.results;
    var count = function (g) { return r.filter(function (x) { return x.grade === g; }).length; };
    var left = Math.max(0, test.questions.length - test.i);
    var box = h("div", { class: "card summary" });
    if (!test.questions.length) {
      box.appendChild(h("div", { class: "q", text: "Nothing to test right now" }));
      box.appendChild(h("p", { text: test.scope ? "Nothing in " + scopeText(test.scope) + " is waiting to be tested." : "Everything has been asked and nothing is waiting to be revisited. Keep working; new notes show up here." }));
    } else {
      box.appendChild(h("div", { class: "q", text: left ? "Test paused" : "Test done" }));
      var tiles = h("div", { class: "tiles" });
      [[count("got"), "Got it"], [count("partial"), "Partial"], [count("missed"), "Missed"]].forEach(function (t) {
        tiles.appendChild(h("div", { class: "tile" }, h("div", { class: "n", text: String(t[0]) }), h("div", { class: "l", text: t[1] })));
      });
      box.appendChild(tiles);
      var notes = [];
      var retestPass = r.filter(function (x) { return x.q.retest && x.grade === "got"; }).length;
      if (retestPass) notes.push(retestPass + " you had missed before, now right.");
      if (r.length) notes.push("Every answer is already saved.");
      if (left) notes.push(left + " question" + (left === 1 ? "" : "s") + " not answered; " + (left === 1 ? "it stays" : "they stay") + " in the pool for next time.");
      if (test.skipped) notes.push(test.skipped + " skipped (not recorded).");
      if (test.unfair) notes.push(test.unfair + " marked unfair and removed from future tests.");
      var dues = r.filter(function (x) { return x.grade !== "got"; }).map(function (x) { return x.q.testable; });
      box.appendChild(paras(notes.join(" ")));
      if (dues.length) {
        box.appendChild(h("div", { class: "label", text: "Asked first next time you test this area" }));
        var ul = h("ul"); dues.forEach(function (d) { ul.appendChild(h("li", { text: d })); }); box.appendChild(ul);
      }
    }
    var actions = h("div", { class: "actions" });
    if (left && test.questions.length) actions.appendChild(h("button", { class: "btn primary", text: "Resume", onclick: function () { renderQuestion(); } }));
    actions.appendChild(h("button", { class: "btn", text: "Back to notes", onclick: function () { location.reload(); } }));
    box.appendChild(actions);
    view.appendChild(box);
    test.grade = test.reveal = null;
  }

  if (DATA.server) {
    var tb = document.getElementById("testbtn");
    tb.hidden = false;
    tb.onclick = function () { startTest(null); };
    api("GET", "/api/quiz").then(function (j) {
      var n = (j.questions || []).length;
      tb.textContent = n ? "Test me · " + n : "Test me";
    }, function () {});
  }

  document.addEventListener("keydown", function (ev) {
    if (test && !document.getElementById("testview").hidden) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey || (ev.target && ev.target.tagName === "TEXTAREA")) return;
      if (test.grade && test.revealed && ["1", "2", "3"].indexOf(ev.key) >= 0) { ev.preventDefault(); test.grade(["got", "partial", "missed"][+ev.key - 1]); }
      return;
    }
    if (ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA") ) {
      if (ev.key === "Escape") ev.target.blur();
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === "Escape" && activeGraph() && activeGraph().hasPanel()) activeGraph().closePanel();
    else if (ev.key === "/") { ev.preventDefault(); search.focus(); }
    else if (ev.key === "g") { state.view = state.view === "graph" ? "list" : "graph"; render(); }
    else if (ev.key === "a") {
      var all = Array.prototype.slice.call(document.querySelectorAll("#list details"));
      var open = all.some(function (d) { return !d.open; });
      all.forEach(function (d) { d.open = open; });
    }
    else if (ev.key === "ArrowLeft" && !document.getElementById("prev").disabled) document.getElementById("prev").click();
    else if (ev.key === "ArrowRight" && !document.getElementById("next").disabled) document.getElementById("next").click();
  });

  if (DATA.server) document.getElementById("testhint").textContent = "take the test here (you grade yourself), or run /selflore test in Claude Code for graded questions";
  render();
})();
`;

const FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#4f46e5"/><text x="16" y="22" font-family="system-ui,sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="#fff">s</text></svg>',
  );

export function renderNotesHtml(data: NotesData): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>selflore notes</title>
<link rel="icon" href="${FAVICON}">
<style>${CSS}${GRAPH_CSS}</style>
</head>
<body>
<div class="wrap">
  <header class="top">
    <div class="brand">
      <div class="mark" aria-hidden="true">s</div>
      <div><h1>selflore</h1><p>What your agent built for you, and what you should own.</p></div>
    </div>
    <nav class="weeknav" aria-label="Week">
      <button id="prev" aria-label="Previous week">‹</button>
      <span class="label" id="weeklabel"></span>
      <button id="next" aria-label="Next week">›</button>
      <button id="alltime" class="alltime" aria-pressed="false">All time</button>
    </nav>
    <button id="testbtn" class="testbtn" hidden title="Up to 10 questions: what you missed last time, then your newest notes">Test me</button>
  </header>
  <div id="notesview">
  <section class="tiles four" id="tiles" aria-label="Summary"></section>
  <div class="sharp" id="sharp"></div>
  <div class="filters">
    <div class="views">
      <div class="seg" id="viewseg" role="group" aria-label="View">
        <button data-view="list" aria-pressed="true">List</button>
        <button data-view="graph" aria-pressed="false">Graph</button>
        <button data-view="stats" aria-pressed="false">Stats</button>
      </div>
      <span class="spacer"></span>
      <button id="filterbtn" class="chip" aria-expanded="true" aria-controls="chips">Filters</button>
    </div>
    <input id="search" class="search" type="search" placeholder="Search questions, files, projects…  ( / )" autocomplete="off">
    <div class="chiprows" id="chips"></div>
  </div>
  <main id="list"></main>
  <section id="graphview" hidden aria-label="Graph of entries">
    <div class="gbar">
      <span class="k">Group by</span>
      <div class="seg" id="groupseg" role="group" aria-label="Group by">
        <button data-group="project" aria-pressed="true">Project</button>
        <button data-group="skill" aria-pressed="false">Topic</button>
        <button data-group="kind" aria-pressed="false">Kind</button>
      </div>
      <div class="seg" id="dimseg" role="group" aria-label="Graph view" hidden>
        <button data-dim="3d" aria-pressed="true" title="Drag to rotate, pinch or ⌘ + scroll to zoom, click a node to open it">3D</button>
        <button data-dim="2d" aria-pressed="false" title="The flat view: easier for reading labels and picking out one note">Flat</button>
      </div>
      <button class="chip" id="glabels" aria-pressed="true" hidden title="Hide the names to get a picture with no project text in it">Labels on</button>
      <div class="legend" aria-label="Dot colours: a heat map of where you get stuck">
        <span>Settled</span><span class="heatbar" id="heatbar" aria-hidden="true"></span><span>Stuck</span>
        <span><i class="hollow small" style="--c: var(--faint)"></i>No signal yet</span>
      </div>
    </div>
    <div class="gwrap" id="gwrap">
      <canvas id="gcanvas" role="img" aria-label="Notes grouped into clusters and coloured as a heat map: red where you get stuck, blue where things are settled, grey where there is no signal yet. The List view has the same notes as text."></canvas>
      <div class="g3d" id="g3d" hidden></div>
      <div class="ghint" id="ghint"></div>
      <div class="gempty" id="gempty" hidden>No entries match. Clear a filter or switch to All time.</div>
      <div class="gzoom">
        <button id="gzoomin" aria-label="Zoom in" title="Zoom in (or pinch, or ⌘ + scroll)">+</button>
        <button id="gzoomout" aria-label="Zoom out">−</button>
        <button id="gzoomfit" aria-label="Fit to view" title="Fit to view">⤢</button>
      </div>
      <aside class="gpanel" id="gpanel" hidden></aside>
    </div>
  </section>
  <section id="statsview" hidden aria-label="Stats"></section>
  </div>
  <div id="testview" hidden></div>
  <footer>
    <span id="generated"></span>
    <span><kbd>a</kbd> reveal all · <kbd>g</kbd> graph · <kbd>←</kbd><kbd>→</kbd> weeks · <kbd>/</kbd> search · <span id="testhint">run <code>/selflore test</code> in Claude Code to be quizzed</span></span>
  </footer>
</div>
<script type="application/json" id="selflore-data">${embedJson(data)}</script>
<script>${GRAPH_JS}${JS}</script>
</body>
</html>
`;
}
