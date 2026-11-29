#!/usr/bin/env node
// Builds a made-up selflore install to look at and test with: notes, signals and test results in
// <dir>/home, and one small git repo per project in <dir>/projects so recall can check the files.
// Your real ~/.selflore is never read or written.
//
//   node scripts/demo/seed.mjs [--dir <folder>] [--open]      (default folder: ~/selflore-demo)
//
// Dates are relative to the moment you run it, so run it again when the map has faded.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "..", "..", "dist");
const args = process.argv.slice(2);
const dirArg = args.indexOf("--dir");
const root = path.resolve(dirArg >= 0 ? args[dirArg + 1] : path.join(os.homedir(), "selflore-demo"));
const home = path.join(root, "home");
const projectsDir = path.join(root, "projects");
const MARKER = path.join(root, ".selflore-demo");

function fail(msg) {
  console.error(`demo: ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(path.join(dist, "lib", "entries.js"))) fail("build first: npm run build");
const realHome = path.resolve(process.env.SELFLORE_HOME ?? path.join(os.homedir(), ".selflore"));
if (root === realHome || root.startsWith(realHome + path.sep) || realHome.startsWith(root + path.sep))
  fail(`${root} overlaps your real selflore data (${realHome}). Pick another --dir.`);
// Only ever rebuild a folder this script made.
if (fs.existsSync(root) && fs.readdirSync(root).length && !fs.existsSync(MARKER))
  fail(`${root} exists and was not made by this script. Pick another --dir or remove it yourself.`);

process.env.SELFLORE_HOME = home;
const lib = (name) => import(pathToFileURL(path.join(dist, "lib", `${name}.js`)).href);
const { uniqueId, writeEntry, validateEntry, listEntries } = await lib("entries");
const { fileSig } = await lib("recall");
const { applyGrade } = await lib("queue");
const { DEFAULT_CONFIG, writeConfig } = await lib("config");
const { computeHeat, hotAreas } = await lib("heat");
const { struggleArea } = await lib("struggle");
const { notesCmd } = await lib("commands");

// ---------- the notes ----------

function parseNotes(text) {
  return text
    .split(/^=== /m)
    .slice(1)
    .map((block) => {
      const lines = block.split("\n");
      const [project, d, kinds, profile, flag] = lines[0].split("|").map((s) => s.trim());
      const [kind, level, origin] = kinds.split(/\s+/);
      const field = (name) => {
        const i = lines.findIndex((l) => l.startsWith(`${name}: `));
        if (i < 0) fail(`a note in ${project} has no ${name}`);
        return lines.splice(i, 1)[0].slice(name.length + 2).trim();
      };
      const topics = field("topics").split(",").map((s) => s.trim());
      const paths = field("paths").split(",").map((s) => s.trim());
      const q = field("q");
      return { project, days: Number(d.replace("d=", "")), kind, level, origin, profile, changed: flag === "changed", topics, paths, q, body: lines.slice(1).join("\n").trim() };
    });
}

const notes = parseNotes(fs.readFileSync(path.join(here, "notes.txt"), "utf8"));

// ---------- helpers ----------

// A fixed seed, so two runs give the same map.
let seed = 20261129;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const hex = (n) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join("");
const session = () => `demo-${hex(8)}-${hex(4)}`;

const DAY = 86_400_000;
const now = new Date();
/** A moment `days` ago, at some point in a working day. */
const ago = (days) => new Date(now.getTime() - days * DAY - Math.floor(rand() * 6 * 3_600_000));
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function git(cwd, ...a) {
  return execFileSync("git", ["-c", "user.name=selflore demo", "-c", "user.email=demo@example.invalid", "-c", "commit.gpgsign=false", ...a], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function comment(file) {
  if (/\.(py|ya?ml|conf|tf)$|Dockerfile/.test(file)) return "# ";
  if (/\.(sql|lua)$/.test(file)) return "-- ";
  if (/\.md$/.test(file)) return "";
  return "// ";
}

function snippet(body) {
  const m = body.match(/```[^\n]*\n([\s\S]*?)```/);
  return m ? m[1] : null;
}

// ---------- start clean ----------

fs.mkdirSync(root, { recursive: true });
fs.writeFileSync(MARKER, "Made by selflore's scripts/demo/seed.mjs. Everything in this folder is made up and is rebuilt on every run.\n");
fs.rmSync(projectsDir, { recursive: true, force: true });
for (const p of ["entries", "signals.jsonl", "results.jsonl", "queue.json", "notes.html", "app", "state/index.json", "state/_offers.json"])
  fs.rmSync(path.join(home, p), { recursive: true, force: true });
fs.mkdirSync(path.join(home, "state"), { recursive: true });
// The hooks tell Claude to run <home>/app/sl.js, so a Claude Code session started with
// SELFLORE_HOME pointing here needs the runtime in place, as `selflore init` would leave it.
fs.cpSync(dist, path.join(home, "app"), { recursive: true });
writeConfig({ ...DEFAULT_CONFIG, rating: 6, keep_sharp: ["debugging", "architecture"] });

// ---------- one small repo per project ----------

const byProject = new Map();
for (const n of notes) byProject.set(n.project, [...(byProject.get(n.project) ?? []), n]);

for (const [project, list] of byProject) {
  const repo = path.join(projectsDir, project);
  for (const n of list) {
    n.paths.forEach((p, i) => {
      const file = path.join(repo, p);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const code = i === 0 ? snippet(n.body) : null;
      fs.writeFileSync(file, code ?? `${comment(p)}Stand-in file for the selflore demo. The note about it: "${n.q}"\n`);
    });
  }
  fs.writeFileSync(path.join(repo, "README.md"), `# ${project}\n\nA made-up project for the selflore demo. The files are fragments, not a working app.\n`);
  git(repo, "init", "-q");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "demo project");
  const commit = git(repo, "rev-parse", "--short", "HEAD");
  for (const n of list) {
    n.commit = commit;
    n.sig = fileSig(repo, n.paths);
  }
  // Notes marked `changed`: the code moves on after the note was written.
  for (const n of list.filter((x) => x.changed)) {
    fs.appendFileSync(path.join(repo, n.paths[0]), `\n${comment(n.paths[0])}changed after the note was captured, so recall has something to report\nexport const PRODUCT_TTL_SECONDS = 300;\n`);
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "shorten the product cache time");
  }
}

// ---------- entries ----------

for (const n of notes) {
  const date = localDate(ago(n.days));
  const entry = {
    id: uniqueId(date, n.q),
    date,
    session: session(),
    project: n.project,
    commit: n.commit,
    kind: n.kind,
    level: n.level,
    skill: n.topics[0],
    topics: n.topics,
    origin: n.origin,
    paths: n.paths,
    sig: n.sig,
    testable: n.q,
    suppressed: false,
    body: n.body,
  };
  const errors = validateEntry(entry);
  if (errors.length) fail(`${n.project}: "${n.q.slice(0, 50)}…": ${errors.join("; ")}`);
  writeEntry(entry);
  n.id = entry.id;
}

// ---------- what the user "did": signals and test answers ----------

const signals = [];
const results = [];
const ask = (n, days) => signals.push({ type: "ask", ts: ago(days).toISOString(), session: session(), project: n.project, entry_id: n.id });
const loop = (n, days) => signals.push({ type: "loop", ts: ago(days).toISOString(), session: session(), project: n.project, paths: n.paths });
const touch = (n, days) => signals.push({ type: "touch", ts: ago(days).toISOString(), session: session(), project: n.project, paths: n.paths });
const TYPES = { design: ["explain-why", "what-breaks", "tradeoff-at-scale"], detail: ["predict-behavior", "find-the-bug", "explain-why"] };
const graded = (n, days, grade, is_retest = false) =>
  results.push({
    ts: ago(days).toISOString(),
    entry_id: n.id,
    project: n.project,
    skill: n.topics[0],
    level: n.level,
    question_type: TYPES[n.level][Math.floor(rand() * 3)],
    grade,
    is_retest,
    source: rand() < 0.5 ? "web" : "claude",
  });

// Each profile has a few variants, so the map has more than seven shades.
const PROFILES = {
  stuck: [(n) => (ask(n, 22), ask(n, 9), ask(n, 2), loop(n, 26), loop(n, 13), loop(n, 4), graded(n, 5, "missed"))],
  hot: [
    (n) => (ask(n, 19), ask(n, 6), loop(n, 8)),
    (n) => (loop(n, 6), ask(n, 3)),
    (n) => (ask(n, 12), graded(n, 5, "partial")),
  ],
  warm: [() => {}],
  mixed: [
    (n) => (graded(n, 21, "missed"), graded(n, 3, "got", true)),
    (n) => (graded(n, 18, "partial"), graded(n, 6, "got", true)),
    (n) => (loop(n, 24), touch(n, 6), touch(n, 2)),
  ],
  cool: [(n) => (touch(n, 10), touch(n, 3)), (n) => touch(n, 12), (n) => graded(n, 20, "got")],
  solid: [(n) => (graded(n, 16, "got"), graded(n, 5, "got"), touch(n, 2)), (n) => (graded(n, 9, "got"), touch(n, 4))],
  none: [() => {}],
};
const used = {};
for (const n of notes) {
  const variants = PROFILES[n.profile] ?? fail(`unknown heat profile "${n.profile}"`);
  used[n.profile] = (used[n.profile] ?? 0) + 1;
  variants[(used[n.profile] - 1) % variants.length](n);
}

signals.sort((a, b) => a.ts.localeCompare(b.ts));
results.sort((a, b) => a.ts.localeCompare(b.ts));
fs.writeFileSync(path.join(home, "signals.jsonl"), signals.map((s) => JSON.stringify(s)).join("\n") + "\n");
fs.writeFileSync(path.join(home, "results.jsonl"), results.map((r) => JSON.stringify(r)).join("\n") + "\n");
let queue = {};
for (const r of results) queue = applyGrade(queue, r.entry_id, r.grade, new Date(r.ts));
fs.writeFileSync(path.join(home, "queue.json"), JSON.stringify(queue, null, 2) + "\n");

// A struggle offer waiting in each project that has earned one: the next prompt there delivers it.
const pending = {};
for (const [project, list] of byProject) {
  const hit = struggleArea(project, list.filter((n) => n.profile === "stuck").flatMap((n) => n.paths), signals, now);
  if (hit) pending[project] = { ...hit, ts: now.toISOString() };
}
fs.writeFileSync(path.join(home, "state", "_offers.json"), JSON.stringify(pending, null, 2) + "\n");

// ---------- report ----------

const entries = listEntries();
const heat = computeHeat({ entries, results, signals, now });
const values = [...heat.values()].map((h) => h.heat);
const band = (lo, hi) => values.filter((v) => v !== null && v >= lo && v < hi).length;
console.log(`demo: ${entries.length} notes in ${byProject.size} projects, ${signals.length} signals, ${results.length} test answers, ${Object.keys(queue).length} to revisit`);
console.log(`      heat: ${band(0.7, 1.01)} stuck (red), ${band(0.5, 0.7)} warm, ${band(0.3, 0.5)} mixed, ${band(0, 0.3)} settled (blue), ${values.filter((v) => v === null).length} no signal (grey)`);
for (const a of hotAreas(entries, heat, { limit: 4 })) console.log(`      stuck: ${a.project} · ${a.topic} (${a.heat})`);
console.log(`      data:     ${home}`);
console.log(`      projects: ${projectsDir}`);

if (args.includes("--open")) console.log(`demo: ${(await notesCmd({ all: true }, now)).out}`);
else console.log(`\nopen it:  SELFLORE_HOME="${home}" node "${path.join(dist, "cli.js")}" notes --all`);
console.log(`\ntry it in Claude Code (asks, offers and /selflore test all read the demo data):\n  cd "${path.join(projectsDir, "acme", "checkout")}" && SELFLORE_HOME="${home}" claude`);
