import fs from "node:fs";
import path from "node:path";
import { paths } from "./paths.js";

/**
 * The signal log: what the user's own behaviour says about what they understand. Append-only,
 * one JSON object per line. Test answers are not copied here; they stay in results.jsonl.
 *
 * - ask:   a note was used to answer the user's question (asking again later is a re-ask)
 * - loop:  a fail → edit → pass loop finished on these files
 * - touch: these files, which have notes, were edited with no loop: evidence the area is settled
 * - offer: selflore offered a check about this key (an entry id or an area); starts its snooze
 */
export type Signal =
  | { type: "ask"; ts: string; session: string; project: string; entry_id: string }
  | { type: "loop"; ts: string; session: string; project: string; paths: string[] }
  | { type: "touch"; ts: string; session: string; project: string; paths: string[] }
  | { type: "offer"; ts: string; session: string; project: string; kind: "reask" | "struggle"; key: string };

export const DAY_MS = 86_400_000;
export const REASK_AFTER_DAYS = 7; // the same question this much later means it didn't stick
export const OFFER_SNOOZE_DAYS = 30; // never offer about the same thing twice in this long

export function appendSignal(s: Signal): void {
  fs.mkdirSync(path.dirname(paths.signals()), { recursive: true });
  fs.appendFileSync(paths.signals(), JSON.stringify(s) + "\n");
}

export function readSignals(): Signal[] {
  let text: string;
  try {
    text = fs.readFileSync(paths.signals(), "utf8");
  } catch {
    return [];
  }
  const out: Signal[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const s = JSON.parse(line) as Signal;
      if (s && typeof s.type === "string" && typeof s.ts === "string") out.push(s);
    } catch {
      // skip a corrupt line rather than losing the whole history
    }
  }
  return out;
}

/** Record that a note answered a question in this session. Once per note per session. */
export function recordAsk(entryId: string, session: string, project: string, now = new Date(), signals = readSignals()): boolean {
  if (signals.some((s) => s.type === "ask" && s.entry_id === entryId && s.session === session)) return false;
  appendSignal({ type: "ask", ts: now.toISOString(), session, project, entry_id: entryId });
  return true;
}

/** The earliest time another session used this note at least REASK_AFTER_DAYS ago, or null. */
export function earlierAsk(entryId: string, session: string, now: Date, signals: Signal[]): string | null {
  const cutoff = now.getTime() - REASK_AFTER_DAYS * DAY_MS;
  const hits = signals.filter((s) => s.type === "ask" && s.entry_id === entryId && s.session !== session && new Date(s.ts).getTime() <= cutoff);
  return hits.length ? hits.map((s) => s.ts).sort()[0] : null;
}

/** Was an offer about this key made in the last OFFER_SNOOZE_DAYS? */
export function snoozed(key: string, project: string, now: Date, signals: Signal[]): boolean {
  const cutoff = now.getTime() - OFFER_SNOOZE_DAYS * DAY_MS;
  return signals.some((s) => s.type === "offer" && s.key === key && s.project === project && new Date(s.ts).getTime() > cutoff);
}
