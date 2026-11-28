import { execFileSync } from "node:child_process";
import path from "node:path";
import {
  BALANCES,
  configExists,
  designShare,
  describeFocus,
  effectiveFocus,
  FOCUS_MODES,
  readConfig,
  writeConfig,
  type Balance,
  type FocusMode,
} from "./config.js";
import {
  inferLevel,
  inferOrigin,
  isSharp,
  listEntries,
  MERGE_SIMILARITY,
  normalizeSkill,
  normalizeTopics,
  ORIGINS,
  parseEntry,
  readEntry,
  similarity,
  splitBody,
  uniqueId,
  validateEntry,
  writeEntry,
  type Entry,
  type Origin,
} from "./entries.js";
import { applyGrade, queuedItems, readQueue, writeQueue, type Grade } from "./queue.js";
import { fileSig, freshness, rank, RECALL_MIN, toDoc } from "./recall.js";
import {
  appendResult,
  MAX_ANSWER_CHARS,
  QUESTION_TYPES,
  readResults,
  testedEntryIds,
  type QuestionType,
  type ResultSource,
} from "./results.js";
import { readSession, writeSession } from "./session.js";
import { readSignals, recordAsk } from "./signals.js";
import { computeHeat, hotAreas, renderHotAreas, type Heat } from "./heat.js";
import fs from "node:fs";
import { renderNotes } from "./notes.js";
import { buildNotesData, renderNotesHtml } from "./notes-html.js";
import { openInBrowser } from "./open.js";
import { paths } from "./paths.js";
import { ensureServer } from "./server-launch.js";
import { renderStats } from "./stats.js";

export interface CmdResult {
  code: number;
  out: string;
}

const ok = (out: string): CmdResult => ({ code: 0, out });
const fail = (out: string, code = 1): CmdResult => ({ code, out });

function git(cwd: string, args: string[]): string {
  try {
    return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

/** Last two path segments ("selflore/v0"), so same-named folders in different parents stay distinct. */
export function projectName(dir: string): string {
  return path.resolve(dir).split(path.sep).filter(Boolean).slice(-2).join("/") || dir;
}

export function projectInfo(cwd: string): { project: string; commit: string; root: string } {
  const top = git(cwd, ["rev-parse", "--show-toplevel"]);
  return {
    project: projectName(top || cwd),
    commit: top ? git(cwd, ["rev-parse", "--short", "HEAD"]) : "",
    root: top || path.resolve(cwd),
  };
}

function today(now: Date): string {
  // Local calendar date: an entry logged at 1am belongs to the user's today, not UTC's.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function summarize(e: Entry): string {
  return `- ${e.id} [${e.kind}/${e.level}/${e.topics.join(", ")}] ${e.testable}`;
}

export interface AddOpts {
  session: string;
  cwd: string;
  now?: Date;
}

export interface StoreResult {
  action: "logged" | "updated";
  entry: Entry;
}

/**
 * Find an untested entry this one should be merged into: same project, a shared path,
 * and a similar question. Long sessions keep touching the same area; this keeps one
 * entry per idea instead of a pile of near-duplicates.
 */
export function findMergeTarget(candidate: Pick<Entry, "project" | "paths" | "testable">, tested: Set<string>): Entry | null {
  const queue = readQueue();
  let best: Entry | null = null;
  let bestScore = 0;
  for (const e of listEntries()) {
    if (e.suppressed || e.project !== candidate.project || tested.has(e.id) || queue[e.id]) continue;
    const sharesPath = e.paths.some((p) => candidate.paths.includes(p));
    const score = similarity(e.testable, candidate.testable);
    const threshold = sharesPath ? MERGE_SIMILARITY : 0.8; // without a shared file, only near-identical questions merge
    if (score >= threshold && score > bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return best;
}

/** Enrich, merge-or-create and store a validated entry. Shared by `entry add` and the background worker. */
export function storeEntry(parsed: Partial<Entry>, opts: AddOpts): StoreResult {
  const now = opts.now ?? new Date();
  const info = projectInfo(opts.cwd);
  const project = parsed.project ? String(parsed.project) : info.project;
  const commit = parsed.commit ? String(parsed.commit) : info.commit;
  const paths = Array.isArray(parsed.paths) ? parsed.paths.map(String) : [];
  const testable = String(parsed.testable);
  const level = parsed.level ?? inferLevel(parsed.kind);
  const topics = normalizeTopics(parsed.topics, parsed.skill);
  const origin: Origin = ORIGINS.includes(parsed.origin as Origin) ? (parsed.origin as Origin) : inferOrigin(parsed.kind);
  const session = readSession(opts.session);
  // Fingerprint the files now, so a later recall can tell whether the code has moved on.
  const sigOf = (ps: string[]) => (project === info.project ? fileSig(info.root, ps) : "");

  const target = findMergeTarget({ project, paths, testable }, testedEntryIds(readResults()));
  if (target) {
    const merged: Entry = {
      ...target,
      kind: parsed.kind!,
      level,
      skill: topics[0] ?? "",
      topics,
      origin,
      paths: [...new Set([...target.paths, ...paths])],
      sig: sigOf([...new Set([...target.paths, ...paths])]),
      testable,
      commit: commit || target.commit,
      body: parsed.body ?? target.body,
    };
    writeEntry(merged);
    if (!session.entries.includes(merged.id)) writeSession(opts.session, { ...session, entries: [...session.entries, merged.id] });
    return { action: "updated", entry: merged };
  }

  const date = typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : today(now);
  const entry: Entry = {
    id: uniqueId(date, testable),
    date,
    session: opts.session,
    project,
    commit,
    kind: parsed.kind!,
    level,
    skill: topics[0] ?? "",
    topics,
    origin,
    paths,
    sig: sigOf(paths),
    testable,
    suppressed: false,
    body: parsed.body ?? "",
  };
  writeEntry(entry);
  writeSession(opts.session, { ...session, entries: [...session.entries, entry.id] });
  return { action: "logged", entry };
}

/** Validate and store an entry from markdown. There is no per-session cap; near-duplicates are merged. */
export function addEntry(markdown: string, opts: AddOpts): CmdResult {
  const parsed = parseEntry(markdown);
  const errors = validateEntry(parsed);
  if (errors.length) return fail(`entry rejected:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  const { action, entry } = storeEntry(parsed, opts);
  return ok(
    action === "updated"
      ? `updated ${entry.id} (merged with a similar untested entry) [${entry.level}]`
      : `logged ${entry.id} [${entry.level}]`,
  );
}

export function listCmd(session?: string): CmdResult {
  let entries = listEntries();
  if (session) {
    const ids = new Set(readSession(session).entries);
    entries = entries.filter((e) => ids.has(e.id));
  }
  return ok(entries.length ? entries.map(summarize).join("\n") : "no entries");
}

export interface RecallOpts {
  cwd: string;
  /** Search this project instead of the one in `cwd`. */
  project?: string;
  /** Search every project. */
  all?: boolean;
  limit?: number;
  json?: boolean;
}

/** `sl recall "<question>"`: the notes that best answer it, from this project unless told otherwise. */
export function recallCmd(query: string, opts: RecallOpts): CmdResult {
  if (!query.trim()) return fail('usage: sl recall "<question>" [--project <name> | --all] [--limit n] [--json]');
  const project = opts.all ? undefined : (opts.project ?? projectInfo(opts.cwd).project);
  const docs = listEntries().filter((e) => !e.suppressed).map(toDoc);
  const hits = rank(query, docs, { project, limit: opts.limit ?? 5, min: RECALL_MIN });
  if (opts.json)
    return ok(JSON.stringify(hits.map((h) => ({ id: h.doc.id, date: h.doc.date, project: h.doc.project, topics: h.doc.topics, question: h.doc.testable, score: Number(h.score.toFixed(2)) })), null, 2));
  if (!hits.length) return ok(`no notes match${project ? ` in ${project} (add --all to search every project)` : ""}`);
  return ok(
    hits
      .map((h) => `${h.score.toFixed(2)}  ${h.doc.date}  ${h.doc.id}${project ? "" : `  (${h.doc.project})`}
      [${h.doc.topics.join(", ")}] ${h.doc.testable}`)
      .join("\n"),
  );
}

/**
 * `sl show <id>`: one note in full, and whether the files it describes have changed since.
 * With a session id, it also records that this note was used to answer the user (an "ask").
 */
export function showCmd(entryId: string, opts: { cwd: string; session?: string; now?: Date }): CmdResult {
  const e = readEntry(entryId);
  if (!e) return fail(`no entry ${entryId}`);
  if (opts.session) recordAsk(e.id, opts.session, e.project, opts.now);
  const info = projectInfo(opts.cwd);
  const fresh = freshness(e, info.project === e.project ? info.root : null);
  const verdict = {
    unchanged: "unchanged since capture",
    changed: "CHANGED since capture — read the current files before relying on this note, and say what is different",
    missing: "the files are GONE — this note may describe code that no longer exists",
    unknown: "not checked",
  }[fresh.status];
  return ok(
    [
      `${e.id}  ·  ${e.date}  ·  ${e.project}  ·  ${e.kind}/${e.level}  ·  ${e.topics.join(", ")}`,
      `Q: ${e.testable}`,
      "",
      e.body.trim(),
      "",
      `files: ${e.paths.join(", ") || "(none)"}${e.commit ? `  @ ${e.commit}` : ""}`,
      `code: ${verdict} (${fresh.detail})`,
    ].join("\n"),
  );
}

/** Heat for every entry, from everything recorded so far. */
export function heatNow(now = new Date(), entries = listEntries()): Map<string, Heat> {
  return computeHeat({ entries, results: readResults(), signals: readSignals(), now });
}

/** `sl heat`: where the user gets stuck, hottest first. */
export function heatCmd(opts: { project?: string; json?: boolean; limit?: number } = {}, now = new Date()): CmdResult {
  const entries = listEntries();
  const areas = hotAreas(entries, heatNow(now, entries), { project: opts.project, limit: opts.limit ?? 5 });
  if (opts.json) return ok(JSON.stringify(areas, null, 2));
  return ok(renderHotAreas(areas, !opts.project).join("\n"));
}

export const QUIZ_SIZE = 10;

/** Split QUIZ_SIZE into design/detail counts from the candidates' effective focus (per project). */
export function targetSplit(entries: Entry[], config = readConfig()): { design: number; detail: number } {
  if (!entries.length) {
    const design = Math.round(QUIZ_SIZE * designShare(effectiveFocus(config)));
    return { design, detail: QUIZ_SIZE - design };
  }
  const share = entries.reduce((sum, e) => sum + designShare(effectiveFocus(config, e.project)), 0) / entries.length;
  const design = Math.round(QUIZ_SIZE * share);
  return { design, detail: QUIZ_SIZE - design };
}

type PoolEntry = Entry & { focus: FocusMode; heat: number | null };
type RetestEntry = PoolEntry & { retest: { streak: number } };

/**
 * What to test: one project, one topic, anything in plain words (`query`), or an explicit list of
 * entries (`ids`, what the notes page sends for "test these"). They combine. (`skill` is the older
 * name for `topic`.)
 */
export interface QuizScope {
  project?: string;
  topic?: string;
  skill?: string;
  query?: string;
  ids?: string[];
}

/** A test on something the user described or picked is short. */
export const QUERY_SIZE = 5;
const QUERY_CANDIDATES = 12;

export function scopeTopic(scope?: QuizScope): string {
  return normalizeSkill(scope?.topic || scope?.skill);
}

export function isScoped(scope?: QuizScope): boolean {
  return Boolean(scope?.project || scopeTopic(scope) || isPicked(scope));
}

/** A free-text or hand-picked scope: the user chose these notes, so they are asked as given. */
export function isPicked(scope?: QuizScope): boolean {
  return Boolean(scope?.query?.trim() || scope?.ids?.length);
}

export interface QuizPool {
  now: string;
  config: { rating: number; keep_sharp: string[]; cadence: string; last_test_at: string | null };
  target_questions: number;
  target_split: { design: number; detail: number };
  retests_total: number;
  fresh_total: number;
  retests: RetestEntry[];
  fresh: PoolEntry[];
}

/** Untested entries handed to a quiz: enough to choose from without dumping hundreds of notes. */
export const FRESH_LIMIT = 30;

/**
 * The material for a quiz: questions missed last time (they come back first, whenever that is) and
 * untested entries, newest first. Nothing goes stale and nothing is due: an entry waits until the
 * user asks to be tested on its area. With a scope, only that project/topic.
 */
export function quizPool(now = new Date(), scope: QuizScope = {}): QuizPool {
  const config = readConfig();
  const results = readResults();
  const tested = testedEntryIds(results);
  const queue = readQueue();
  const topic = scopeTopic(scope);
  const ids = scope.ids?.length ? new Set(scope.ids) : null;
  let entries = listEntries().filter(
    (e) => !e.suppressed && (!scope.project || e.project === scope.project) && (!topic || e.topics.includes(topic)) && (!ids || ids.has(e.id)),
  );
  // Free text: the notes that best match what the user typed, best first.
  const picked = isPicked(scope);
  if (scope.query?.trim()) {
    const order = rank(scope.query, entries.map(toDoc), { limit: QUERY_CANDIDATES, min: RECALL_MIN }).map((h) => h.doc.id);
    const found = new Map(entries.map((e) => [e.id, e]));
    entries = order.map((id) => found.get(id)!);
  }
  const size = picked ? QUERY_SIZE : QUIZ_SIZE;
  const byId = new Map(entries.map((e) => [e.id, e]));
  const heat = heatNow(now, entries);
  const warmth = (e: Entry) => heat.get(e.id)?.heat ?? 0.5;
  const withFocus = (e: Entry): PoolEntry => ({ ...e, focus: effectiveFocus(config, e.project).mode, heat: heat.get(e.id)?.heat ?? null });

  const waiting = queuedItems(queue).filter((q) => byId.has(q.entry_id));
  const retests = waiting
    .slice(0, size)
    .map((q) => ({ ...withFocus(byId.get(q.entry_id)!), retest: { streak: q.streak } }));
  // A picked scope may ask again about something already passed: the user chose it.
  const untested = entries.filter((e) => !queue[e.id] && (picked || !tested.has(e.id)));
  // Where the user gets stuck comes first; among the rest, the newest. A query keeps its own order: best match first.
  const fresh = scope.query?.trim() ? untested : [...untested].sort((a, b) => warmth(b) - warmth(a) || b.id.localeCompare(a.id)).slice(0, FRESH_LIMIT);

  return {
    now: now.toISOString(),
    config: { rating: config.rating, keep_sharp: config.keep_sharp, cadence: config.cadence, last_test_at: config.last_test_at },
    target_questions: size,
    target_split: targetSplit([...retests, ...fresh], config),
    retests_total: waiting.length,
    fresh_total: untested.length,
    retests,
    fresh: fresh.map(withFocus),
  };
}

/** Everything the skill needs to build this week's quiz, as JSON. */
export function quizInput(now = new Date(), scope: QuizScope = {}): CmdResult {
  return ok(JSON.stringify(quizPool(now, scope), null, 2));
}

export interface WebQuestion {
  id: string;
  project: string;
  kind: string;
  level: string;
  skill: string;
  topics: string[];
  paths: string[];
  commit: string;
  testable: string;
  prose: string;
  snippet: string | null;
  snippetLang: string;
  retest: boolean;
}

/**
 * The web test: the selection test.md asks Claude to make, done in code. What was missed last
 * time first, then untested entries up to QUIZ_SIZE following the focus split (keep-sharp areas
 * first, then newest). Never padded: if a level runs short, the other level fills in.
 */
export function buildWebQuiz(now = new Date(), scope: QuizScope = {}): WebQuestion[] {
  const pool = quizPool(now, scope);
  const retestIds = new Set(pool.retests.map((e) => e.id));
  // The user picked these notes: ask them as given, what was missed last time first.
  if (isPicked(scope)) return [...pool.retests, ...pool.fresh].slice(0, pool.target_questions).map((e) => toQuestion(e, retestIds.has(e.id)));
  // Hot first; keep-sharp areas break ties, then the newest.
  const sharp = (e: Entry) => Number(isSharp(e, pool.config.keep_sharp));
  const warmth = (e: PoolEntry) => e.heat ?? 0.5;
  const rank = (a: PoolEntry, b: PoolEntry) => warmth(b) - warmth(a) || sharp(b) - sharp(a) || b.id.localeCompare(a.id);
  const room = Math.max(0, QUIZ_SIZE - pool.retests.length);
  const design = pool.fresh.filter((e) => e.level === "design").sort(rank);
  const detail = pool.fresh.filter((e) => e.level === "detail").sort(rank);
  const scale = room / QUIZ_SIZE;
  let wantDesign = Math.min(design.length, Math.round(pool.target_split.design * scale));
  const wantDetail = Math.min(detail.length, room - wantDesign);
  wantDesign = Math.min(design.length, room - wantDetail);
  // The split decides which entries are in; heat decides the order they are asked in.
  const picked: Entry[] = [...pool.retests, ...[...design.slice(0, wantDesign), ...detail.slice(0, wantDetail)].sort(rank)];
  return picked.map((e) => toQuestion(e, retestIds.has(e.id)));
}

function toQuestion(e: Entry, retest: boolean): WebQuestion {
  const { prose, snippet } = splitBody(e.body);
  return {
    id: e.id,
    project: e.project,
    kind: e.kind,
    level: e.level,
    skill: e.skill,
    topics: e.topics,
    paths: e.paths,
    commit: e.commit,
    testable: e.testable,
    prose,
    snippet: snippet ? snippet.replace(/\s+$/, "") : null,
    snippetLang: e.body.match(/```([\w+-]+)/)?.[1] ?? "",
    retest,
  };
}

export interface RecordOpts {
  source?: ResultSource;
  answer?: string;
}

export function recordCmd(entryId: string, grade: string, type: string, now = new Date(), opts: RecordOpts = {}): CmdResult {
  if (!["got", "partial", "missed"].includes(grade)) return fail("grade must be got | partial | missed");
  if (!QUESTION_TYPES.includes(type as QuestionType)) return fail(`type must be one of ${QUESTION_TYPES.join(" | ")}`);
  const entry = readEntry(entryId);
  if (!entry) return fail(`no entry ${entryId}`);

  const queue = readQueue();
  const isRetest = Boolean(queue[entryId]);
  appendResult({
    ts: now.toISOString(),
    entry_id: entryId,
    project: entry.project,
    skill: entry.skill,
    level: entry.level,
    question_type: type as QuestionType,
    grade: grade as Grade,
    is_retest: isRetest,
    ...(opts.source && opts.source !== "claude" ? { source: opts.source } : {}),
    ...(opts.answer?.trim() ? { answer: opts.answer.trim().slice(0, MAX_ANSWER_CHARS) } : {}),
  });
  const next = applyGrade(queue, entryId, grade as Grade, now);
  writeQueue(next);

  let status: string;
  if (next[entryId]) status = `it comes back first the next time this area is tested (${next[entryId].streak}/2 passes in a row)`;
  else if (isRetest) status = "retired after two passes in a row";
  else status = "passed";
  return ok(`recorded ${grade} for ${entryId}: ${status}`);
}

export function suppressCmd(entryId: string): CmdResult {
  const entry = readEntry(entryId);
  if (!entry) return fail(`no entry ${entryId}`);
  writeEntry({ ...entry, suppressed: true });
  const queue = readQueue();
  if (queue[entryId]) {
    delete queue[entryId];
    writeQueue(queue);
  }
  return ok(`suppressed ${entryId}; it will not appear in future tests`);
}

export function finishTest(now = new Date()): CmdResult {
  const config = readConfig();
  writeConfig({ ...config, last_test_at: now.toISOString() });
  const backlog = Object.keys(readQueue()).length;
  return ok(`test finished at ${now.toISOString()}; to revisit: ${backlog}`);
}

export function statsCmd(project?: string, now = new Date()): CmdResult {
  const all = listEntries();
  return ok(
    renderStats({
      hot: renderHotAreas(hotAreas(all, heatNow(now, all), { project, limit: 3 }), !project),
      entries: all,
      results: readResults(),
      queue: readQueue(),
      rating: readConfig().rating,
      project,
    }),
  );
}

export interface NotesOpts {
  all?: boolean;
  project?: string;
  text?: boolean;
}

/**
 * Open the notes page, served by the local notes server so the in-page test can record answers.
 * Falls back to a static file (no test) if the server can't start; `text` prints the plain-text list.
 */
export async function notesCmd(opts: NotesOpts = {}, now = new Date()): Promise<CmdResult> {
  if (!opts.text) {
    const server = await ensureServer();
    if (server) {
      const hash = [opts.all ? "all" : "", opts.project ? `project=${encodeURIComponent(opts.project)}` : ""].filter(Boolean).join("&");
      const url = `http://127.0.0.1:${server.port}/?t=${server.token}${hash ? `#${hash}` : ""}`;
      return ok(openInBrowser(url) ? `opened ${url}` : `notes page: ${url}`);
    }
    const file = paths.notesHtml();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, renderNotesHtml({ ...buildNotesData(now), initial: { all: !!opts.all, project: opts.project ?? null } }));
    return ok(openInBrowser(file) ? `opened ${file} (test unavailable: notes server didn't start)` : `notes page written: file://${file}`);
  }
  return ok(
    renderNotes({
      entries: listEntries(),
      tested: testedEntryIds(readResults()),
      queue: readQueue(),
      now,
      all: opts.all,
      project: opts.project,
    }),
  );
}

export interface FocusOpts {
  mode?: string;
  balance?: string;
  project?: boolean;
  reset?: boolean;
  cwd: string;
}

/** Parse `focus` CLI args: [mode] [--balance x] [--project] [--reset]. Shared by `selflore` and `sl`. */
export function focusArgs(args: string[], cwd = process.cwd()): FocusOpts {
  const i = args.indexOf("--balance");
  const mode = args.find((a, j) => !a.startsWith("--") && (i < 0 || j !== i + 1));
  return {
    mode,
    balance: i >= 0 ? args[i + 1] : undefined,
    project: args.includes("--project"),
    reset: args.includes("--reset"),
    cwd,
  };
}

/** Show or change the capture focus, globally or for the current project (which then takes priority). */
export function focusCmd(opts: FocusOpts): CmdResult {
  if (!configExists()) return fail("selflore is not set up yet; run `npx selflore init` first");
  const config = readConfig();
  const project = projectInfo(opts.cwd).project;

  if (opts.mode && !FOCUS_MODES.includes(opts.mode as FocusMode))
    return fail(`focus must be one of ${FOCUS_MODES.join(" | ")}`);
  if (opts.balance && !BALANCES.includes(opts.balance as Balance))
    return fail(`--balance must be one of ${BALANCES.join(" | ")}`);

  if (opts.reset) {
    if (!opts.project) return fail("--reset only applies with --project (it removes this project's override)");
    const { [project]: _removed, ...rest } = config.projects;
    writeConfig({ ...config, projects: rest });
  } else if (opts.mode || opts.balance) {
    const change = {
      ...(opts.mode ? { mode: opts.mode as FocusMode } : {}),
      ...(opts.balance ? { balance: opts.balance as Balance } : {}),
    };
    if (opts.project) writeConfig({ ...config, projects: { ...config.projects, [project]: { ...config.projects[project], ...change } } });
    else writeConfig({ ...config, focus: { ...config.focus, ...change } });
  }

  const next = readConfig();
  const eff = effectiveFocus(next, project);
  return ok(
    [
      `global focus:  ${describeFocus(next.focus)}`,
      `${project}:  ${describeFocus(eff)} (${eff.source === "project" ? "project override" : "from global"})`,
    ].join("\n"),
  );
}
