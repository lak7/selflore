import { describe, expect, it } from "vitest";
import { telemetryArgs } from "../src/lib/telemetry.js";

describe("telemetryArgs", () => {
  it("keeps known flag names and drops their values", () => {
    expect(telemetryArgs("notes", ["--project", "secret-repo", "--text"])).toEqual({ flags: ["--project", "--text"], mode: undefined });
  });

  it("normalizes -y and dedupes", () => {
    expect(telemetryArgs("init", ["-y", "--yes"]).flags).toEqual(["--yes"]);
  });

  it("drops unknown arguments", () => {
    expect(telemetryArgs("init", ["--token=abc", "/Users/me/code"]).flags).toEqual([]);
  });

  it("records the focus mode only for focus", () => {
    expect(telemetryArgs("focus", ["design", "--project"]).mode).toBe("design");
    expect(telemetryArgs("notes", ["design"]).mode).toBeUndefined();
  });
});
