#!/usr/bin/env node
import { focusArgs, focusCmd, notesCmd } from "./lib/commands.js";
import { removeFiles } from "./lib/install.js";
import { selfloreHome } from "./lib/paths.js";

const USAGE = `selflore — your agent wrote it, selflore remembers why

usage:
  npx selflore init              install skill + hooks, run onboarding (re-run to change answers)
  npx selflore init --yes        non-interactive; keep existing config or use defaults
  npx selflore notes             open your notes in the browser: 3D heat map, notes, stats (--project <name>; --text [--all] for plain text)
  npx selflore focus [mode]      show or set what gets captured: details | design | mixed
                                 --balance design|balanced|details (mixed), --project (this repo only), --reset
  npx selflore retag             propose real topics for entries still tagged "architecture"/"debugging" (changes nothing)
                                 --apply writes the proposal (entries are backed up first), --all re-tags every entry
  npx selflore remove            remove skill + hooks, keep your data
  npx selflore remove --purge    remove everything, including ${selfloreHome()}

inside Claude Code:  ask how or why something in your code works, or
                     /selflore recall <question>   /selflore test [anything]   /selflore notes   /selflore stats   /selflore log   /selflore focus`;

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case "init": {
      // Imported lazily: the prompt library is only needed here, not in the hook runtime.
      const { init } = await import("./init.js");
      await init({ yes: args.includes("--yes") || args.includes("-y") });
      return;
    }
    case "notes": {
      const i = args.indexOf("--project");
      console.log((await notesCmd({ all: args.includes("--all"), project: i >= 0 ? args[i + 1] : undefined, text: args.includes("--text") })).out);
      return;
    }
    case "focus": {
      const r = focusCmd(focusArgs(args));
      (r.code === 0 ? console.log : console.error)(r.out);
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
      (r.code === 0 ? console.log : console.error)(r.out);
      process.exitCode = r.code;
      return;
    }
    case "remove": {
      const purge = args.includes("--purge");
      removeFiles(purge);
      console.log(purge ? `selflore removed, including ${selfloreHome()}` : `selflore removed; data kept in ${selfloreHome()}`);
      return;
    }
    default:
      console.log(USAGE);
      if (cmd && cmd !== "help" && cmd !== "--help" && cmd !== "-h") process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`selflore: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
