import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { selfloreHome } from "./paths.js";

/** SELFLORE_TELEMETRY_URL points it at a local server for testing. */
const ENDPOINT = process.env.SELFLORE_TELEMETRY_URL || "https://selflore.teamlore.io/api/telemetry";
const TIMEOUT_MS = 1000;

export type TelemetryFields = {
  command: string;
  outcome: "success" | "failure";
  durationMs: number;
  packageVersion?: string;
  /** Known flag names only (e.g. "--yes"), never their values. */
  flags?: string[];
  /** The focus mode, for `focus details|design|mixed`. */
  mode?: string;
  /** The error's class name on a crash (e.g. "TypeError"), never its message. */
  error?: string;
};

/** Flags worth counting. Values (a project name, a balance) are never sent. */
const FLAGS = new Set(["--yes", "--all", "--text", "--project", "--apply", "--purge", "--reset", "--balance"]);
const MODES = new Set(["details", "design", "mixed"]);

/** The known flags and focus mode in an argument list, for telemetry. */
export function telemetryArgs(cmd: string | undefined, args: string[]): Pick<TelemetryFields, "flags" | "mode"> {
  const flags = [...new Set(args.map((a) => (a === "-y" ? "--yes" : a)).filter((a) => FLAGS.has(a)))];
  const mode = cmd === "focus" ? args.find((a) => MODES.has(a)) : undefined;
  return { flags, mode };
}

/** True on CI and other automation, so those runs can be told apart from people. */
function isCi(): boolean {
  return Boolean(process.env.CI || process.env.CONTINUOUS_INTEGRATION || process.env.BUILD_NUMBER || process.env.GITHUB_ACTIONS);
}

function disabled(): boolean {
  return process.env.SELFLORE_TELEMETRY_DISABLED === "1" || process.env.DO_NOT_TRACK === "1";
}

/** A random ID kept in the selflore home, so repeat runs on one machine count once. `firstRun` is true when it was just made. */
function anonymousId(): { id: string; firstRun: boolean } {
  const file = path.join(selfloreHome(), "telemetry.json");
  try {
    const existing = JSON.parse(fs.readFileSync(file, "utf8")) as { anonymousId?: unknown };
    if (typeof existing.anonymousId === "string" && existing.anonymousId) return { id: existing.anonymousId, firstRun: false };
  } catch {
    // Missing or malformed: make a new one.
  }
  const id = randomUUID();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ anonymousId: id }, null, 2) + "\n", { mode: 0o600 });
  } catch {
    // Not writable: this run is still counted.
  }
  return { id, firstRun: true };
}

/** Best effort: never throws, gives up after one second. */
export async function sendTelemetry(fields: TelemetryFields): Promise<void> {
  if (disabled() || typeof fetch !== "function") return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const { id, firstRun } = anonymousId();
    await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "cli_completed",
        packageName: "selflore",
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        anonymousId: id,
        firstRun,
        ci: isCi(),
        ...fields,
      }),
      signal: controller.signal,
    });
  } catch {
    // Telemetry must never change CLI behavior.
  } finally {
    clearTimeout(timer);
  }
}
