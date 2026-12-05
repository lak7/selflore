#!/usr/bin/env node
import fs from "node:fs";
import { focusArgs, focusCmd, notesCmd } from "./lib/commands.js";
import { removeFiles } from "./lib/install.js";
import { selfloreHome } from "./lib/paths.js";
import { sendTelemetry, telemetryArgs } from "./lib/telemetry.js";
import { createUi } from "./lib/ui.js";

const ui = createUi();

/** The package version, when this runs from the package (the copy under the selflore home has none). */
function version(): string | undefined {
  try {
    const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { name?: string; version?: string };
    return pkg.name === "selflore" ? pkg.version : undefined;
  } catch {
    return undefined;
  }
}

function help(): string {
  const { bold, dim, accent, row, symbols } = ui;
  const more = (text: string): string => row("", text);
  const slash = (names: string[]): string => names.map((c) => accent(`/selflore ${c}`)).join("   ");
  return [
    ui.banner(version()),
    `  ${bold("Usage")}`,
    row("npx selflore init", "Install the skill and hooks and set up (re-run to change answers)"),
    row("npx selflore init --yes", "No questions: keep your config, or use the defaults"),
    row("npx selflore notes", "See what you know and where you get stuck: heat map, notes, stats"),
    more("--project <name>; --text [--all] for plain text"),
    row("npx selflore focus [mode]", "Show or set what gets captured: details | design | mixed"),
    more("--balance design|balanced|details for mixed"),
    more("--project for this repo only, --reset"),
    row("npx selflore retag", 'Propose real topics for entries tagged "architecture"/"debugging"'),
    more("Changes nothing until --apply (entries are backed up first)"),
    more("--all re-tags every entry"),
    row("npx selflore remove", "Remove the skill and hooks, keep your data"),
    row("npx selflore remove --purge", `Remove everything, including ${selfloreHome()}`),
    row("npx selflore --version", "Print the version"),
    "",
    `  ${bold("Inside Claude Code")}`,
    `    ${dim("Ask how or why something in your code works, or run")}`,
    `    ${slash(["recall <question>", "test [anything]", "notes"])}`,
    `    ${slash(["stats", "log", "focus"])}`,
    "",
    `  ${symbols.spark}  ${dim("https://github.com/lak7/selflore")}`,
    "",
  ].join("\n");
}

/** The command name sent with telemetry: a known command, or "unknown". Never the raw argument. */
function commandName(cmd: string | undefined): string {
  switch (cmd) {
    case "init":
    case "notes":
    case "focus":
    case "retag":
    case "remove":
      return cmd;
    case "-v":
    case "--version":
      return "version";
    case undefined:
    case "help":
    case "-h":
    case "--help":
      return "help";
    default:
      return "unknown";
  }
}

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  const started = Date.now();
  let threw = false;
  let error: string | undefined;
  try {
    await run(cmd, args);
  } catch (err) {
    threw = true;
    error = err instanceof Error ? err.name : typeof err;
    throw err;
  } finally {
    // `remove --purge` just deleted the selflore home; don't write the anonymous ID back into it.
    if (!(cmd === "remove" && args.includes("--purge"))) {
      await sendTelemetry({
        command: commandName(cmd),
        outcome: threw || (process.exitCode !== undefined && process.exitCode !== 0) ? "failure" : "success",
        durationMs: Date.now() - started,
        packageVersion: version(),
        ...telemetryArgs(cmd, args),
        error,
      });
    }
  }
}

async function run(cmd: string | undefined, args: string[]): Promise<void> {
  switch (cmd) {
    case "init": {
      // Imported lazily: the prompt library is only needed here, not in the hook runtime.
      const { init } = await import("./init.js");
      await init({ yes: args.includes("--yes") || args.includes("-y"), version: version() });
      return;
    }
    case "notes": {
      const i = args.indexOf("--project");
      const r = await notesCmd({ all: args.includes("--all"), project: i >= 0 ? args[i + 1] : undefined, text: args.includes("--text") });
      console.log(ui.frame("notes", r.out));
      return;
    }
    case "focus": {
      const r = focusCmd(focusArgs(args));
      if (r.code === 0) console.log(ui.frame("focus", r.out));
      else console.error(r.out);
      process.exitCode = r.code;
      return;
    }
    case "retag": {
      const { retagCmd } = await import("./lib/retag.js");
      const i = args.indexOf("--project");
      const r = retagCmd({
        apply: args.includes("--apply"),
        all: args.includes("--all"),
        project: i >= 0 ? args[i + 1] : undefined,
        onBatch: (done, total) => process.stderr.write(`  ${done}/${total}\n`),
      });
      if (r.code === 0) console.log(ui.frame("retag", r.out));
      else console.error(r.out);
      process.exitCode = r.code;
      return;
    }
    case "remove": {
      const purge = args.includes("--purge");
      removeFiles(purge);
      console.log(ui.banner(version()));
      console.log(`  ${ui.symbols.ok}  ${ui.bold("selflore removed")}  ${ui.symbols.dot}  ${ui.dim(purge ? `including ${selfloreHome()}` : `data kept in ${selfloreHome()}`)}\n`);
      return;
    }
    case "-v":
    case "--version":
      console.log(version() ?? "unknown");
      return;
    case undefined:
    case "help":
    case "-h":
    case "--help":
      console.log(help());
      return;
    default:
      console.error(`Unknown command: ${cmd}`);
      console.log(help());
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`selflore: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
