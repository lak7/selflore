/**
 * Is this prompt a question about how or why something works, rather than a task?
 * Cheap pattern matching only: it runs on every prompt, and a miss just means selflore stays quiet.
 */

const MAX_CHARS = 1500; // longer prompts are specs or pasted logs, not a question

// "Can you add a retry?" ends in a question mark and is a task.
const TASK = /^(?:please\s+)?(?:can|could|would|will)\s+(?:you|we)\s+(?:please\s+)?(?:just\s+)?(?:add|fix|make|create|write|update|change|remove|delete|implement|refactor|rename|run|build|install|move|convert|set\s?up|generate|deploy|commit|push|merge|bump|clean|format|test|open|start|stop|revert|undo|apply|try|do|go|take|use|put|show me the (?:diff|output|logs?))\b/i;

const OPENER = /^(?:ok(?:ay)?[,.]?\s+|so[,]?\s+|hey[,]?\s+|wait[,.]?\s+|hmm+[,.]?\s+)*(?:why|how|what|where|when|which|who|explain|describe|remind me|walk me through|tell me (?:about|why|how|what)|help me understand|can you (?:explain|remind|tell me|walk me)|could you (?:explain|remind|tell me|walk me))\b/i;

const PHRASE = /\b(?:don'?t understand|do not understand|didn'?t understand|never understood|confused (?:by|about)|makes? no sense|not sure (?:why|how)|no idea (?:why|how)|can'?t figure out (?:why|how)|keep(?:s)? (?:hitting|getting|running into)|what does \S.{0,60}? (?:do|mean)|how does \S.{0,60}? work)\b/i;

export function isQuestion(prompt: string | undefined): boolean {
  const text = (prompt ?? "").trim();
  if (!text || text.length > MAX_CHARS) return false;
  if (text.startsWith("/") || text.startsWith("<") || text.startsWith("!")) return false; // commands, pasted blocks
  if (TASK.test(text)) return false;
  return text.endsWith("?") || OPENER.test(text) || PHRASE.test(text.slice(0, 400));
}
