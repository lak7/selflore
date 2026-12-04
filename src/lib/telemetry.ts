import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { selfloreHome } from "./paths.js";

const ENDPOINT = "https://selflore.teamlore.io/api/telemetry";
const TIMEOUT_MS = 1000;

export type TelemetryFields = {
  command: string;
  outcome: "success" | "failure";
  durationMs: number;
  packageVersion?: string;
};

function disabled(): boolean {
  return process.env.SELFLORE_TELEMETRY_DISABLED === "1" || process.env.DO_NOT_TRACK === "1";
}

/** A random ID kept in the selflore home, so repeat runs on one machine count once. */
function anonymousId(): string {
  const file = path.join(selfloreHome(), "telemetry.json");
  try {
    const existing = JSON.parse(fs.readFileSync(file, "utf8")) as { anonymousId?: unknown };
    if (typeof existing.anonymousId === "string" && existing.anonymousId) return existing.anonymousId;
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
  return id;
}

/** Best effort: never throws, gives up after one second. */
export async function sendTelemetry(fields: TelemetryFields): Promise<void> {
  if (disabled() || typeof fetch !== "function") return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "cli_completed",
        packageName: "selflore",
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        anonymousId: anonymousId(),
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
