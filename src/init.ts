import * as p from "@clack/prompts";
import {
  configExists,
  DEFAULT_CONFIG,
  readConfig,
  writeConfig,
  type Balance,
  type CaptureMode,
  type CaptureModel,
  type Config,
  type FocusMode,
  type Intensity,
} from "./lib/config.js";
import { installFiles } from "./lib/install.js";
import { paths } from "./lib/paths.js";
import { createUi } from "./lib/ui.js";
import { ratingPrompt } from "./rating-prompt.js";

const BUILTIN_SHARP = ["debugging", "architecture", "fundamentals"];

function bail<T>(v: T): Exclude<T, symbol> {
  if (p.isCancel(v)) {
    p.cancel("selflore init cancelled; nothing changed.");
    process.exit(1);
  }
  return v as Exclude<T, symbol>;
}

async function ask(existing: Config, reinstall: boolean): Promise<Config> {
  // Starts on 5 (or the previous answer on re-run).
  const rating = bail(await ratingPrompt("Rate yourself as a software engineer, 1–10.", existing.rating));

  const prevStack = existing.keep_sharp.filter((k) => !BUILTIN_SHARP.includes(k));
  const sharp = bail(
    await p.multiselect({
      message: "What do you most want to keep sharp? (pick one or more: space to select, enter to confirm)",
      options: [
        { value: "debugging", label: "Debugging" },
        { value: "architecture", label: "Architecture & tradeoffs" },
        { value: "fundamentals", label: "Language & framework fundamentals" },
        { value: "__stack", label: "A named stack", hint: "you'll type it next" },
      ],
      // Nothing pre-ticked on a fresh install, so enter alone can't silently submit a default.
      initialValues: reinstall
        ? [...existing.keep_sharp.filter((k) => BUILTIN_SHARP.includes(k)), ...(prevStack.length ? ["__stack"] : [])]
        : [],
      required: true,
    }),
  );
  const keep_sharp = sharp.filter((s) => s !== "__stack");
  if (sharp.includes("__stack")) {
    const stack = bail(
      await p.text({
        message: "Which stack? (comma-separated, e.g. postgres, react)",
        initialValue: prevStack.join(", "),
        validate: (v) => ((v ?? "").trim() ? undefined : "Name at least one"),
      }),
    );
    keep_sharp.push(...stack.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  }

  const capture_intensity = bail(
    await p.select<Intensity>({
      message: "Capture intensity: how much should count as worth capturing?",
      options: [
        { value: "light", label: "Light", hint: "only the big moments: major bugs and design decisions" },
        { value: "normal", label: "Normal", hint: "every real unit of work: bugs, tradeoffs, new APIs, unread modules" },
        { value: "thorough", label: "Thorough", hint: "smaller gotchas and edge cases too" },
      ],
      initialValue: existing.capture_intensity,
    }),
  );

  const mode = bail(
    await p.select<FocusMode>({
      message: "What should selflore capture? (you can override this per project later)",
      options: [
        { value: "details", label: "Details", hint: "language & library specifics, edge cases, gotchas" },
        { value: "design", label: "Design", hint: "architecture, tradeoffs, failure modes" },
        { value: "mixed", label: "Mixed", hint: "both; you choose the balance next" },
      ],
      initialValue: existing.focus.mode,
    }),
  );
  let balance: Balance = existing.focus.balance;
  if (mode === "mixed") {
    balance = bail(
      await p.select<Balance>({
        message: "Mixed: what balance?",
        options: [
          { value: "design", label: "Mostly design", hint: "~70% design, 30% details" },
          { value: "balanced", label: "Balanced", hint: "50/50" },
          { value: "details", label: "Mostly details", hint: "~70% details, 30% design" },
        ],
        initialValue: existing.focus.balance,
      }),
    );
  }

  const capture = bail(
    await p.select<CaptureMode>({
      message: "How should capture happen?",
      options: [
        { value: "background", label: "In the background", hint: "recommended; never interrupts, runs a separate Claude call" },
        { value: "quiet", label: "Quiet hint", hint: "Claude logs at a natural pause in your session; no extra calls" },
        { value: "off", label: "Off", hint: "only when you run /selflore log" },
      ],
      initialValue: existing.capture,
    }),
  );

  let capture_model: CaptureModel = existing.capture_model;
  if (capture === "background") {
    capture_model = bail(
      await p.select<CaptureModel>({
        message: "Which model should background capture use?",
        options: [
          { value: "session", label: "Same as the session", hint: "default" },
          { value: "sonnet", label: "Sonnet", hint: "sharp questions, moderate cost" },
          { value: "haiku", label: "Haiku", hint: "cheapest and fastest" },
        ],
        initialValue: existing.capture_model,
      }),
    );
  }

  const weekly = bail(
    await p.select<"off" | "quiet" | "nudge">({
      message: "Weekly test: about 10 questions on what Claude built for you that week",
      options: [
        { value: "nudge", label: "On, and remind me", hint: "recommended; a one-line reminder when the week's test is due" },
        { value: "quiet", label: "On, no reminder", hint: "it runs when you type /selflore test" },
        { value: "off", label: "Off", hint: "you only get tested when you ask for a test on something" },
      ],
      initialValue: existing.cadence === "weekly" ? (existing.nudge ? "nudge" : "quiet") : "off",
    }),
  );

  const offers = bail(
    await p.select({
      message: "May selflore offer a 2-minute check when you ask about the same thing twice, or the same code keeps breaking?",
      options: [
        { value: true, label: "Yes", hint: "at most one offer per session, and never twice about the same area in a month" },
        { value: false, label: "No", hint: "never offer anything; just answer from my notes" },
      ],
      initialValue: existing.offers,
    }),
  );

  return {
    ...existing,
    rating,
    keep_sharp,
    capture_intensity,
    focus: { mode, balance },
    capture,
    capture_model,
    cadence: weekly === "off" ? "off" : "weekly",
    nudge: weekly === "nudge",
    offers,
  };
}

export async function init(opts: { yes: boolean; version?: string }): Promise<void> {
  const ui = createUi();
  const reinstall = configExists();
  const existing = reinstall ? readConfig() : DEFAULT_CONFIG;

  console.log(ui.banner(opts.version));

  if (opts.yes || !process.stdin.isTTY) {
    writeConfig(existing);
    installFiles();
    const kept = reinstall ? "kept existing config" : "default config";
    console.log(`  ${ui.symbols.ok}  ${ui.bold("selflore installed")}  ${ui.symbols.dot}  ${ui.dim(`${kept} → ${paths.config()}`)}\n`);
    return;
  }

  p.intro(ui.bold(reinstall ? "Update your setup" : "Set up selflore"));
  if (reinstall) p.log.info("Existing config found; your previous answers are pre-filled. Data is kept.");
  const config = await ask(existing, reinstall);
  writeConfig(config);
  installFiles();
  p.note(
    [
      `config   ${paths.config()}`,
      `skill    ${paths.skill()}`,
      `hooks    SessionStart + Stop + UserPromptSubmit in ${paths.settings()}`,
      "",
      "Work normally. selflore notes what Claude did that you should understand.",
      "Per-project focus: run `selflore focus details --project` inside a repo.",
      "Ask Claude how or why something in your code works: it answers from what you were told before.",
      config.cadence === "weekly"
        ? "Once a week, /selflore test checks you still know it. /selflore test <anything> tests one area now."
        : "/selflore test <anything> tests you on an area whenever you want.",
      "Restart any open Claude Code sessions to pick up the skill and hooks.",
    ].join("\n"),
    "Installed",
  );
  p.outro("Ship with Claude. Still know your shit.");
}
