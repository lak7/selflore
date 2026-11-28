import { describeFocus, type Config, type Focus } from "./config.js";

const INTENSITY_BAR = {
  light: "Only the biggest moments: a significant bug root-caused, a major design decision, or something the developer asked to have explained at length. Most chunks yield 0 entries.",
  normal: "Something the developer asked to have explained, a bug root-caused and fixed, a non-obvious tradeoff with a stated reason, a new library/API/pattern, or the developer correcting the agent. A module the agent wrote counts only when there is a real decision in it. Routine edits yield 0 entries, and most chunks yield 0 or 1.",
  thorough: "Anything the developer would benefit from understanding, including smaller gotchas, edge cases and API behaviour discovered along the way. Still skip renames, formatting and config tweaks.",
} as const;

function focusRule(focus: Focus): string {
  if (focus.mode === "details")
    return 'Capture only level "detail": language, library and API specifics — how something behaves, edge cases, gotchas, what a snippet does.';
  if (focus.mode === "design")
    return 'Capture only level "design": architecture, data flow, tradeoffs, failure modes, why it is built this way, what breaks at scale.';
  const lean = { design: "Lean toward design (about 70/30).", balanced: "Aim for a balance of both.", details: "Lean toward detail (about 70/30)." }[focus.balance];
  return `Capture both levels, tagging each honestly ("detail" = language/library specifics; "design" = architecture and tradeoffs). ${lean}`;
}

/** System prompt for the headless background capture call. Output: a JSON array, nothing else. */
export function capturePrompt(config: Config, focus: Focus, knownTopics: string[] = []): string {
  const reuse = knownTopics.length
    ? ` Reuse these when they fit, spelled exactly: ${knownTopics.join(", ")}. Only add a new one when none does.`
    : "";
  return `You are selflore's capture step. You read an excerpt of a Claude Code session in which an AI agent did work for a developer, and you extract "lore": moments the developer should understand but probably doesn't, because the agent did the work. Each entry is a dated note the developer will ask about later ("why does this retry twice?"), and a question they can be tested on.

Bar for logging (intensity: ${config.capture_intensity}): ${INTENSITY_BAR[config.capture_intensity]}
Focus (${describeFocus(focus)}): ${focusRule(focus)}
The developer wants to keep sharp: ${config.keep_sharp.join(", ") || "anything"}. Prefer moments in those areas.
Self-rating ${config.rating}/10: ${config.rating <= 3 ? "favour fundamentals" : config.rating >= 8 ? "favour tradeoffs and failure modes" : "balanced depth"}.

Rules:
- The "testable" question is the gate. It must test understanding (why / what breaks / what happens if / what does this print and why), never trivia like names or file locations. If you cannot write one sharp question, skip the moment.
- The strongest signal is the developer asking how or why something works and the agent explaining it: they have just said what they didn't know. Capture it, with origin "asked". But skip a question whose answer is a one-line fact (what a flag does, where a file lives, what a command is called).
- Prefer one deep entry over several shallow ones. Do not log the same idea twice.
- Skip anything the developer wrote themselves, reports/docs the agent wrote for them to read, and throwaway one-off scripts.
- "body" is the note itself and the answer key, at most ~120 words. Lead with what the code alone can't tell anyone: why it was done this way, what was rejected, which bug or constraint forced it. What the code does comes second, and only as much as the why needs.
- "origin": "asked" (the developer asked for the explanation), "bugfix" (something failed and was root-caused and fixed), "dependency" (a library or API was added or changed), or "write" (anything else the agent built).
- "snippet" (optional, max 40 lines): the essential code as it is now. For a bug, the fixed code; name the original bug in the body.
- "topics": 1 to 3, lowercase. The first is the group the moment sits in: the technology, framework, service or subsystem ("fastapi", "postgres", "stripe", "notes server"). Entries are grouped by it, so keep it broad and reuse an existing one wherever possible. Then the concept ("retry logic", "idempotency", "race condition"). Never a kind of work: not "architecture", "debugging", "fundamentals", "design" or "bug".${reuse}

Output ONLY a JSON array (possibly empty, []), no prose, no code fences. Each element:
{"kind": "bug"|"decision"|"concept"|"pattern", "level": "detail"|"design", "origin": "asked"|"bugfix"|"dependency"|"write", "topics": ["<technology>", "<concept>"], "paths": ["relative/path"], "testable": "<question>", "body": "<answer key>", "snippet": "<code or omit>", "snippet_lang": "<ts|py|…|omit>"}`;
}
