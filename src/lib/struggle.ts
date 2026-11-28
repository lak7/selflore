import path from "node:path";
import { readJson, writeJson } from "./fsutil.js";
import { readIndex } from "./index-cache.js";
import { paths } from "./paths.js";
import { readSession, updateSession } from "./session.js";
import { appendSignal, DAY_MS, readSignals, snoozed, type Signal } from "./signals.js";
import { projectOf, repoRoot } from "./surface.js";
import type { Triggers } from "./transcript.js";

/**
 * Struggle detection. A fail → edit → pass loop is logged with the files that were fought with.
 * When the same file (or the same folder) has had loops in STRUGGLE_SESSIONS different sessions
 * inside STRUGGLE_WINDOW_DAYS, selflore says so once. Edits to files that have notes, with no
 * loop, are logged as "touch": evidence that the area gives no trouble.
 */

export const STRUGGLE_SESSIONS = 3;
export const STRUGGLE_WINDOW_DAYS = 60;
const PENDING_TTL_DAYS = 14; // an undelivered offer this old is about work the user has moved on from

export function normPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function dirOf(p: string): string {
  const clean = normPath(p);
  const i = clean.lastIndexOf("/");
  return i > 0 ? clean.slice(0, i) : "";
}

/** Does a file fall in an area? An area is a file, or a folder written with a trailing slash. */
export function inArea(file: string, area: string): boolean {
  const f = normPath(file);
  return area.endsWith("/") ? dirOf(f) === area.slice(0, -1) : f === area;
}

export interface Struggle {
  area: string; // "src/auth/token.ts" or "src/auth/"
  sessions: number;
}

/**
 * The area among `files` with loops in the most different sessions over the window, if it reaches
 * the bar. A file wins over its folder: "this file keeps biting you" is the more useful thing to say.
 */
export function struggleArea(project: string, files: string[], signals: Signal[], now: Date): Struggle | null {
  const since = now.getTime() - STRUGGLE_WINDOW_DAYS * DAY_MS;
  const loops = signals.filter((s): s is Extract<Signal, { type: "loop" }> => s.type === "loop" && s.project === project && new Date(s.ts).getTime() >= since);
  const count = (area: string) => new Set(loops.filter((l) => l.paths.some((p) => inArea(p, area))).map((l) => l.session)).size;
  const best = (areas: string[]): Struggle | null => {
    let top: Struggle | null = null;
    for (const area of new Set(areas)) {
      const sessions = count(area);
      if (sessions >= STRUGGLE_SESSIONS && (!top || sessions > top.sessions)) top = { area, sessions };
    }
    return top;
  };
  return best(files.map(normPath)) ?? best(files.map(dirOf).filter(Boolean).map((d) => `${d}/`));
}

export interface PendingOffer {
  area: string;
  sessions: number;
  ts: string;
}

type Pending = Record<string, PendingOffer>; // by project

export function readPending(): Pending {
  return readJson<Pending>(paths.pendingOffers(), {});
}

/** The offer waiting for this project, if it is still worth making. */
export function pendingFor(project: string, now: Date, signals: Signal[]): PendingOffer | null {
  const p = readPending()[project];
  if (!p) return null;
  if (now.getTime() - new Date(p.ts).getTime() > PENDING_TTL_DAYS * DAY_MS) return null;
  return snoozed(p.area, project, now, signals) ? null : p;
}

export function clearPending(project: string): void {
  const all = readPending();
  if (!(project in all)) return;
  delete all[project];
  writeJson(paths.pendingOffers(), all);
}

export interface WorkOpts {
  session: string;
  cwd: string;
  triggers: Pick<Triggers, "bugFixLoop" | "loopFiles" | "edited">;
  offers: boolean;
  now?: Date;
}

/**
 * Called by the Stop hook with what it found in the transcript since the last capture. Logs loop
 * and touch signals (each once per session, since a chunk can be scanned more than once) and
 * queues a struggle offer when a loop tips an area over the bar.
 */
export function recordWork(opts: WorkOpts): void {
  const { triggers } = opts;
  if (!triggers.edited.length && !triggers.loopFiles.length) return;
  const now = opts.now ?? new Date();
  const root = repoRoot(opts.cwd);
  const project = projectOf(opts.cwd);
  const rel = (file: string): string | null => {
    const r = path.relative(root, path.resolve(opts.cwd, file));
    return r && !r.startsWith("..") && !path.isAbsolute(r) ? normPath(r) : null;
  };
  const inRepo = (files: string[]) => [...new Set(files.map(rel).filter((f): f is string => f !== null))];
  const done = new Set(readSession(opts.session).signaled);
  const added: string[] = [];

  const loopFiles = triggers.bugFixLoop ? inRepo(triggers.loopFiles) : [];
  const loopKey = `loop:${[...loopFiles].sort().join("|")}`;
  if (loopFiles.length && !done.has(loopKey)) {
    appendSignal({ type: "loop", ts: now.toISOString(), session: opts.session, project, paths: loopFiles });
    added.push(loopKey);
    if (opts.offers) {
      const signals = readSignals();
      const hit = struggleArea(project, loopFiles, signals, now);
      if (hit && !snoozed(hit.area, project, now, signals)) writeJson(paths.pendingOffers(), { ...readPending(), [project]: { ...hit, ts: now.toISOString() } });
    }
  }

  // Edits to files that have notes, with no loop around them.
  const noted = new Set(readIndex().filter((d) => d.project === project).flatMap((d) => d.paths.map(normPath)));
  const touched = inRepo(triggers.edited).filter((f) => noted.has(f) && !loopFiles.includes(f) && !done.has(`touch:${f}`) && !done.has(`loopfile:${f}`));
  if (touched.length) {
    appendSignal({ type: "touch", ts: now.toISOString(), session: opts.session, project, paths: touched });
    added.push(...touched.map((f) => `touch:${f}`));
  }
  // A file that had a loop this session doesn't later count as trouble-free in the same session.
  added.push(...loopFiles.filter((f) => !done.has(`loopfile:${f}`)).map((f) => `loopfile:${f}`));

  if (added.length) updateSession(opts.session, { signaled: [...done, ...added] });
}

const ORDINALS = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh"];

/** The context line that asks Claude to make the struggle offer, once, at a natural pause. */
export function struggleLine(p: PendingOffer, project: string, sl: string): string {
  const nth = ORDINALS[p.sessions] ?? `${p.sessions}th`;
  const what = p.area.endsWith("/") ? `the files in ${p.area}` : p.area;
  return (
    `selflore: offer — ${p.sessions} separate sessions in the last ${STRUGGLE_WINDOW_DAYS} days had a test fail, get fixed and pass again in ${what} (project ${project}). ` +
    `At a natural pause, after doing what the user asked and never mid-task, say once, in one line: "${nth} time ${p.area} has bitten you. Want the 2-minute version?" ` +
    `If they say yes: run \`${sl} recall "${p.area}" --limit 5\`, read the notes that fit with \`${sl} show <id>\`, and explain how that code works and why it is built that way in under 200 words, checked against the current files. Then ask whether they want 2 questions on it (references/test.md). ` +
    `If they say no or don't answer, drop it and never raise it again.`
  );
}
