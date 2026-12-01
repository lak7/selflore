import { readConfig } from "./config.js";
import { listEntries, splitBody, type Entry } from "./entries.js";
import { computeHeat, hotAreas, type Heat, type HotArea } from "./heat.js";
import { computeLinks } from "./links.js";
import { DAY_MS, readSignals, REASK_AFTER_DAYS, type Signal } from "./signals.js";
import { GRAPH_CSS, GRAPH_JS } from "./notes-graph.js";
import { PAGE_CSS } from "./notes-page-css.js";
import { PAGE_JS } from "./notes-page-js.js";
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

const FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#4f46e5"/><text x="16" y="22" font-family="system-ui,sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="#fff">s</text></svg>',
  );

// Icons are drawn, one stroke weight, and inherit the text colour.
const svg = (d: string) => `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  left: svg("M10 3L5 8l5 5"),
  right: svg("M6 3l5 5-5 5"),
  plus: svg("M8 3v10M3 8h10"),
  minus: svg("M3 8h10"),
  fit: svg("M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3"),
};

export function renderNotesHtml(data: NotesData): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>selflore notes</title>
<link rel="icon" href="${FAVICON}">
<style>${PAGE_CSS}${GRAPH_CSS}</style>
</head>
<body>
<div class="wrap">
  <header class="top">
    <div class="brand"><div class="mark" aria-hidden="true">s</div><h1>selflore</h1></div>
    <div class="seg" id="viewseg" role="group" aria-label="View">
      <button data-view="graph" aria-pressed="true">Map</button>
      <button data-view="list" aria-pressed="false">Notes</button>
      <button data-view="stats" aria-pressed="false">Stats</button>
    </div>
    <span class="spacer"></span>
    <button id="testbtn" class="btn primary" hidden title="Up to 10 questions: what you missed last time, then the notes where you get stuck">Test me</button>
  </header>
  <div id="notesview">
  <div class="statline">
    <span id="facts"></span>
    <span class="active" id="active"></span>
    <div class="range">
      <button id="prev" class="btn quiet icon" aria-label="Previous week" hidden>${ICON.left}</button>
      <span class="wk" id="weeklabel" hidden></span>
      <button id="next" class="btn quiet icon" aria-label="Next week" hidden>${ICON.right}</button>
      <div class="seg" id="rangeseg" role="group" aria-label="Time range">
        <button data-range="all" aria-pressed="true">All time</button>
        <button data-range="week" aria-pressed="false">By week</button>
      </div>
    </div>
  </div>
  <section id="graphview" class="map" aria-label="Map of your notes">
    <div class="gwrap" id="gwrap">
      <canvas id="gcanvas" role="img" aria-label="Your notes as a heat map, grouped into clusters. Dots run from dim slate where things are settled, through amber, to red where you get stuck; a hollow grey dot has no signal yet. The Notes tab has the same notes as text."></canvas>
      <div class="g3d" id="g3d" hidden></div>
      <div class="gctl tl">
        <div class="seg" id="groupseg" role="group" aria-label="Group by">
          <button data-group="project" aria-pressed="true" title="Group by project">Project</button>
          <button data-group="skill" aria-pressed="false" title="Group by topic">Topic</button>
          <button data-group="kind" aria-pressed="false" title="Group by kind of note">Kind</button>
        </div>
      </div>
      <div class="gctl tr">
        <div class="seg" id="dimseg" role="group" aria-label="Graph view" hidden>
          <button data-dim="3d" aria-pressed="true" title="Drag to rotate, pinch or ⌘ + scroll to zoom, click a dot to open it">3D</button>
          <button data-dim="2d" aria-pressed="false" title="The flat view: easier for reading names and picking out one note">Flat</button>
        </div>
        <button class="chip" id="glabels" aria-pressed="true" title="Hide the names to get a picture with no project text in it">Labels</button>
      </div>
      <div class="ghint" id="ghint"></div>
      <div class="gempty" id="gempty" hidden>No notes match. Remove a filter or switch to All time.</div>
      <div class="gctl bl">
        <div class="legend" aria-label="Dot colour is heat">
          <span>Settled</span><span class="heatbar" id="heatbar" aria-hidden="true"></span><span>Stuck</span>
          <span><i class="hdot none" aria-hidden="true"></i>No signal yet</span>
          <span><i class="hring" aria-hidden="true"></i><span id="lgroup">A project</span></span>
        </div>
        <div class="gcap" id="gcap"></div>
      </div>
      <div class="gctl br">
        <button id="gzoomin" class="btn icon" aria-label="Zoom in" title="Zoom in (or pinch, or ⌘ + scroll)">${ICON.plus}</button>
        <button id="gzoomout" class="btn icon" aria-label="Zoom out" title="Zoom out">${ICON.minus}</button>
        <button id="gzoomfit" class="btn icon" aria-label="Fit to view" title="Fit to view">${ICON.fit}</button>
      </div>
      <aside class="gpanel" id="gpanel" hidden></aside>
    </div>
    <aside class="rail" id="rail" aria-label="Where you get stuck"></aside>
  </section>
  <section id="listview" class="col" hidden aria-label="Notes">
    <div class="toolbar">
      <input id="search" class="search" type="search" placeholder="Search questions, files, projects" aria-label="Search notes" autocomplete="off">
      <button id="filterbtn" class="btn" aria-expanded="false" aria-controls="filters">Filters</button>
      <div class="seg" id="sortseg" role="group" aria-label="Order">
        <button data-sort="new" aria-pressed="true">Newest</button>
        <button data-sort="stuck" aria-pressed="false">Stuck first</button>
      </div>
    </div>
    <div class="fpanel" id="filters" hidden></div>
    <div id="selrow"></div>
    <main id="list"></main>
  </section>
  <section id="statsview" class="stats" hidden aria-label="Stats"></section>
  </div>
  <div id="testview" class="col" hidden></div>
  <footer>
    <span>What your agent built for you, and what you should own. <span id="generated"></span></span>
    <span><kbd>g</kbd> map or notes · <kbd>/</kbd> search · <kbd>a</kbd> open all · <span id="testhint">run <code>/selflore test</code> in Claude Code to be quizzed</span></span>
  </footer>
</div>
<script type="application/json" id="selflore-data">${embedJson(data)}</script>
<script>${GRAPH_JS}${PAGE_JS}</script>
</body>
</html>
`;
}
