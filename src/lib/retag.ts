import fs from "node:fs";
import path from "node:path";
import { askClaude, captureModel, knownTopics, parseCaptureReply } from "./background.js";
import { readConfig } from "./config.js";
import { GENERIC_TOPICS, listEntries, needsTopics, normalizeTopics, splitBody, writeEntry, type Entry } from "./entries.js";
import { readJson, writeJson } from "./fsutil.js";
import { paths } from "./paths.js";

/**
 * One-time re-tag: entries captured before topics existed are all "architecture" or "debugging".
 * A dry run asks the capture model for real topics and saves the proposal; `--apply` backs the
 * entries up and writes exactly that proposal, so what gets applied is what was shown.
 */

export const RETAG_BATCH = 20;
const MAX_NOTE_WORDS = 70;

export interface RetagItem {
  id: string;
  from: string[];
  topics: string[];
}

export interface RetagProposal {
  generated_at: string;
  items: RetagItem[];
}

export type Ask = (systemPrompt: string, input: string, model: string | null) => string;

export function retagPrompt(): string {
  return `You are selflore's re-tag step. You are given notes about work an AI agent did in a developer's codebases. Give each note 1 to 3 topics so the developer can find and group them.

Rules:
- The FIRST topic is the group the note sits in: the technology, framework, service or subsystem ("fastapi", "postgres", "stripe", "remotion", "claude code hooks", "notes server"). Notes are grouped by it, so keep these few and broad: a project with 30 notes should end up with roughly 4 to 8 distinct first topics, never one per note.
- The second and third topics, if any, are the concept ("retry logic", "idempotency", "race condition", "caching"). These can be more specific.
- Lowercase, short, the name a developer would search for. No file names, no sentences.
- Never a kind of work: not ${[...GENERIC_TOPICS].slice(0, 8).join(", ")}.
- Reuse a topic from "known topics" whenever it fits, spelled exactly, so one subject keeps one name. The number after each is how many notes use it; prefer the well-used ones, above all for the first topic.

Output ONLY a JSON array, no prose, no code fences, one element per note: {"id": "<id as given>", "topics": ["<technology>", "<concept>"]}`;
}

function clipWords(s: string, n: number): string {
  const w = s.split(/\s+/).filter(Boolean);
  return w.length <= n ? w.join(" ") : `${w.slice(0, n).join(" ")} …`;
}

/** Known topics with their use counts, this project's first: "postgres (12)". */
function knownTopicCounts(project: string, entries: Entry[]): string[] {
  const counts = new Map<string, number>();
  for (const e of entries) for (const t of e.topics) counts.set(t, (counts.get(t) ?? 0) + 1);
  return knownTopics(project, entries, 40).map((t) => `${t} (${counts.get(t)})`);
}

function batchInput(batch: Entry[], known: string[]): string {
  const notes = batch.map((e) => ({
    id: e.id,
    project: e.project,
    paths: e.paths.slice(0, 4),
    question: e.testable,
    note: clipWords(splitBody(e.body).prose, MAX_NOTE_WORDS),
  }));
  return `Known topics: ${known.length ? known.join(", ") : "(none yet)"}\n\nNotes:\n${JSON.stringify(notes, null, 1)}`;
}

export interface ProposeOpts {
  ask?: Ask;
  /** Re-tag every entry, not only those still on generic topics. */
  all?: boolean;
  project?: string;
  batch?: number;
  now?: Date;
  onBatch?: (done: number, total: number) => void;
}

/** Ask the model for topics, batch by batch, feeding the topics chosen so far back in. Writes nothing to entries. */
export function proposeRetag(opts: ProposeOpts = {}): RetagProposal {
  const config = readConfig();
  const ask = opts.ask ?? askClaude;
  // There is no session to copy a model from; naming things doesn't need the largest one.
  const model = captureModel(config, "sonnet");
  const all = listEntries();
  const todo = all.filter((e) => (!opts.project || e.project === opts.project) && (opts.all || needsTopics(e.topics)));
  const size = opts.batch ?? RETAG_BATCH;
  // Work on a copy so each batch sees the topics the earlier batches chose.
  const working = new Map(all.map((e) => [e.id, { ...e }]));
  const items: RetagItem[] = [];

  // One project at a time, so a project's notes are named against each other.
  const ordered = [...todo].sort((a, b) => a.project.localeCompare(b.project) || a.id.localeCompare(b.id));
  for (let i = 0; i < ordered.length; i += size) {
    const batch = ordered.slice(i, i + size);
    const ids = new Set(batch.map((e) => e.id));
    const known = knownTopicCounts(batch[0].project, [...working.values()].filter((e) => !ids.has(e.id)));
    const reply = ask(retagPrompt(), batchInput(batch, known), model);
    for (const raw of parseCaptureReply(reply)) {
      const r = raw as { id?: unknown; topics?: unknown };
      const entry = typeof r?.id === "string" ? working.get(r.id) : undefined;
      if (!entry || !ids.has(entry.id)) continue;
      const topics = normalizeTopics(r.topics);
      if (!topics.length || needsTopics(topics)) continue; // the model had nothing better: leave the entry alone
      if (topics.join("\n") === entry.topics.join("\n")) continue;
      items.push({ id: entry.id, from: entry.topics, topics });
      entry.topics = topics;
      ids.delete(entry.id);
    }
    opts.onBatch?.(Math.min(i + size, ordered.length), ordered.length);
  }
  return { generated_at: (opts.now ?? new Date()).toISOString(), items: items.sort((a, b) => a.id.localeCompare(b.id)) };
}

export function saveProposal(p: RetagProposal): void {
  writeJson(paths.retagProposal(), p);
}

export function readProposal(): RetagProposal | null {
  const p = readJson<RetagProposal | null>(paths.retagProposal(), null);
  return p && Array.isArray(p.items) ? p : null;
}

export function describeProposal(p: RetagProposal, total: number): string {
  if (!p.items.length) return "Nothing to re-tag: every entry already has a real topic.";
  const counts = new Map<string, number>();
  for (const it of p.items) for (const t of it.topics) counts.set(t, (counts.get(t) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const singles = top.filter(([, n]) => n === 1).length;
  return [
    `Proposed topics for ${p.items.length} of ${total} entries (${counts.size} distinct topics, ${singles} used once):`,
    "",
    ...top.slice(0, 40).map(([t, n]) => `  ${String(n).padStart(3)}  ${t}`),
    ...(top.length > 40 ? [`  … and ${top.length - 40} more`] : []),
    "",
    ...p.items.slice(0, 12).map((it) => `  ${it.id}\n      ${it.from.join(", ") || "(none)"} → ${it.topics.join(", ")}`),
    ...(p.items.length > 12 ? [`  … and ${p.items.length - 12} more in ${paths.retagProposal()}`] : []),
  ].join("\n");
}

function timestamp(now: Date): string {
  return now.toISOString().replace(/[:.]/g, "-");
}

/** Copy the entries folder aside, then write the proposal's topics. Entries that have gone are skipped. */
export function applyRetag(p: RetagProposal, now = new Date()): { changed: number; backup: string } {
  const backup = path.join(paths.backups(), `entries-${timestamp(now)}`);
  fs.mkdirSync(backup, { recursive: true });
  for (const f of fs.readdirSync(paths.entries())) fs.copyFileSync(path.join(paths.entries(), f), path.join(backup, f));
  const byId = new Map(listEntries().map((e) => [e.id, e]));
  let changed = 0;
  for (const it of p.items) {
    const e = byId.get(it.id);
    const topics = normalizeTopics(it.topics);
    if (!e || !topics.length) continue;
    writeEntry({ ...e, topics, skill: topics[0] });
    changed++;
  }
  return { changed, backup };
}

export interface RetagCmdOpts extends ProposeOpts {
  apply?: boolean;
}

/** `selflore retag`: propose (default), or `--apply` the saved proposal. */
export function retagCmd(opts: RetagCmdOpts = {}): { code: number; out: string } {
  const total = listEntries().length;
  if (opts.apply) {
    const p = readProposal();
    if (!p) return { code: 1, out: "No proposal to apply. Run `selflore retag` first; it shows the new topics without changing anything." };
    if (!p.items.length) return { code: 0, out: "Nothing to apply: the proposal is empty." };
    const { changed, backup } = applyRetag(p, opts.now);
    fs.rmSync(paths.retagProposal(), { force: true });
    return { code: 0, out: `Re-tagged ${changed} ${changed === 1 ? "entry" : "entries"}. The old ones are in ${backup}` };
  }
  const p = proposeRetag(opts);
  saveProposal(p);
  const out = describeProposal(p, total);
  return { code: 0, out: p.items.length ? `${out}\n\nNothing has changed yet. Run \`selflore retag --apply\` to write these (the entries are backed up first).` : out };
}
