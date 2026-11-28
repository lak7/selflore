#!/usr/bin/env node
import { handlePromptSubmit } from "../lib/hook-logic.js";
import { readHookInput, runHook } from "./io.js";

// Adds context for the next turn and never blocks: the notes that may answer a question the user
// just asked, and (quiet capture mode) a pending capture hint.
runHook(async () => {
  const out = handlePromptSubmit(await readHookInput());
  if (out) process.stdout.write(out + "\n");
});
