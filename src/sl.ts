#!/usr/bin/env node
// Data CLI the selflore skill calls for bookkeeping that must be exact.
import { readStdin } from "./hooks/io.js";
import {
  addEntry,
  finishTest,
  heatCmd,
  recallCmd,
  showCmd,
  focusArgs,
  focusCmd,
  listCmd,
  notesCmd,
  quizInput,
  recordCmd,
  statsCmd,
  suppressCmd,
  type CmdResult,
} from "./lib/commands.js";

const USAGE = `usage: sl <command>
  entry add --session <id>                read entry markdown from stdin and store it (merges near-duplicates)
  entry list [--session <id>]
  recall "<question>" [--project <name> | --all] [--limit n] [--json]
                                          the notes that best answer a question (this project unless told otherwise)
  show <id> [--session <id>]              one note in full, and whether its files changed since it was captured;
                                          with a session id, records that the note was used to answer the user
  quiz-input [--project <name>] [--topic <name>] [--query "<anything>"]
                                          JSON of what was missed last time + untested entries; with a scope, that cluster only;
                                          with --query, the notes that best match those words (at most 5 questions)
  record --entry <id> --grade got|partial|missed --type <question-type>
  suppress <id>                           flag an entry as unfair; never test it again
  finish-test
  stats [--project <name>]
  heat [--project <name>] [--json]        where the user gets stuck: the hottest project + topic areas, and why
  notes [--all] [--project <name>] [--text]  open the notes page, with an in-page test (or print text)
  focus [details|design|mixed] [--balance design|balanced|details] [--project] [--reset]`;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(argv: string[]): Promise<CmdResult> {
  const [cmd, sub, ...rest] = argv;
  const args = [sub, ...rest].filter((a): a is string => a !== undefined);

  switch (cmd) {
    case "entry": {
      const session = flag(args, "session");
      if (sub === "list") return listCmd(session);
      if (sub !== "add") break;
      if (!session) return { code: 1, out: "missing --session <id> (it is in the session context as selflore session_id=…)" };
      return addEntry(await readStdin(), { session, cwd: process.cwd() });
    }
    case "recall": {
      const flags = new Set(["--project", "--limit"]);
      const text = args.filter((a, i) => !a.startsWith("--") && !flags.has(args[i - 1] ?? "")).join(" ");
      const limit = Number(flag(args, "limit"));
      return recallCmd(text, {
        cwd: process.cwd(),
        project: flag(args, "project"),
        all: args.includes("--all"),
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        json: args.includes("--json"),
      });
    }
    case "show":
      if (!sub) break;
      return showCmd(sub, { cwd: process.cwd(), session: flag(args, "session") });
    case "quiz-input":
      return quizInput(new Date(), { project: flag(args, "project"), topic: flag(args, "topic") ?? flag(args, "skill"), query: flag(args, "query") });
    case "record": {
      const entry = flag(args, "entry");
      const grade = flag(args, "grade");
      const type = flag(args, "type");
      if (!entry || !grade || !type) break;
      return recordCmd(entry, grade, type);
    }
    case "suppress":
      if (!sub) break;
      return suppressCmd(sub);
    case "finish-test":
      return finishTest();
    case "heat":
      return heatCmd({ project: flag(args, "project"), json: args.includes("--json") });
    case "stats":
      return statsCmd(flag(args, "project"));
    case "focus":
      return focusCmd(focusArgs(args));
    case "notes":
      return notesCmd({ all: args.includes("--all"), project: flag(args, "project"), text: args.includes("--text") });
  }
  return { code: 1, out: USAGE };
}

main(process.argv.slice(2)).then(
  (r) => {
    (r.code === 0 ? process.stdout : process.stderr).write(r.out + "\n");
    process.exit(r.code);
  },
  (err) => {
    process.stderr.write(`sl: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  },
);
