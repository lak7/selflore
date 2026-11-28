import fs from "node:fs";
import path from "node:path";
import { readIndex } from "./index-cache.js";
import { isQuestion } from "./question.js";
import { rank, type Hit } from "./recall.js";
import { appendSignal, earlierAsk, readSignals, snoozed, type Signal } from "./signals.js";

/**
 * Surfacing: when the user asks a question, hand Claude the notes that may answer it. Runs inside
 * the UserPromptSubmit hook, so: no model, no git, no network. A wrong match costs more trust than
 * a miss, so the bar is higher than for an explicit `sl recall`.
 */

export const SURFACE_MIN = 0.5;
export const SURFACE_LIMIT = 3;

/** The repo root (the nearest folder with `.git`), or `dir` itself. No git process: this runs on every prompt. */
export function repoRoot(dir: string): string {
  const start = path.resolve(dir);
  for (let cur = start; ; ) {
    if (fs.existsSync(path.join(cur, ".git"))) return cur;
    const up = path.dirname(cur);
    if (up === cur) return start;
    cur = up;
  }
}

/** Last two path segments of the repo root. Matches projectInfo() without running git. */
export function projectOf(dir: string): string {
  const root = repoRoot(dir);
  return root.split(path.sep).filter(Boolean).slice(-2).join("/") || root;
}

export function candidates(prompt: string | undefined, cwd: string): { project: string; hits: Hit[] } {
  const project = projectOf(cwd);
  if (!isQuestion(prompt)) return { project, hits: [] };
  return { project, hits: rank(prompt!, readIndex(), { project, limit: SURFACE_LIMIT, min: SURFACE_MIN }) };
}

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function monthDay(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export interface SurfaceOpts {
  prompt: string | undefined;
  cwd: string;
  session: string;
  sl: string; // the data CLI command, as the skill writes it
  now?: Date;
  /** May an offer be made on this prompt (offers are on and this session hasn't made one)? */
  mayOffer?: boolean;
  signals?: Signal[];
}

export interface Surfaced {
  text: string;
  offered: boolean;
}

/**
 * The context block for a question that the user's notes may answer, or "" when there is nothing.
 * If one of the candidates was already used to answer them a week or more ago, in another session,
 * this is a re-ask: one offer of a short check is added (and logged, which snoozes that note).
 */
export function surface(opts: SurfaceOpts): Surfaced {
  const { project, hits } = candidates(opts.prompt, opts.cwd);
  if (!hits.length) return { text: "", offered: false };
  const now = opts.now ?? new Date();
  const lines = [
    "selflore: the user's own notes may answer this question. Candidates, most likely first:",
    ...hits.map((h) => `- ${h.doc.id} (${h.doc.date}; ${h.doc.topics.join(", ")}) ${clip(h.doc.testable, 150)}`),
    `If one fits what they asked, run \`${opts.sl} show <id> --session ${opts.session}\` and answer as the selflore skill's references/recall.md says, opening with "From your notes, <date>: …". If none fits, ignore this completely and never mention it.`,
  ];

  let offered = false;
  if (opts.mayOffer) {
    const signals = opts.signals ?? readSignals();
    for (const h of hits) {
      const before = earlierAsk(h.doc.id, opts.session, now, signals);
      if (!before || snoozed(h.doc.id, project, now, signals)) continue;
      const topic = h.doc.topics[0] ?? "";
      lines.push(
        `selflore: offer — a note on this (${h.doc.id}) already answered them on ${monthDay(before)}. Only if you answer from that note: end with one line, "Second time you've asked about this. Want a 2-minute check?", and nothing more about it. ` +
          `If they say yes, follow references/test.md with \`${opts.sl} quiz-input --project "${project}"${topic ? ` --topic "${topic}"` : ""}\` and ask 2 questions. If they say no or ignore it, drop it.`,
      );
      appendSignal({ type: "offer", ts: now.toISOString(), session: opts.session, project, kind: "reask", key: h.doc.id });
      offered = true;
      break;
    }
  }
  return { text: lines.join("\n"), offered };
}
