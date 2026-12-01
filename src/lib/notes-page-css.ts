// The notes page's stylesheet. One scale for everything:
//   type 12 / 13 / 15 / 18 / 24, radius 6 / 10 / 14, spacing 4 / 8 / 12 / 16 / 24 / 32.
// Colour carries two meanings only: the indigo accent marks what is selected or primary, and the
// heat scale (slate → amber → red, set per element by the page script) marks where the user gets
// stuck. Kind, level, status and grades are plain text.

/** The dark token set. Also applied to the 3D stage, which stays dark in the light theme. */
export const DARK_TOKENS = `
  --bg: #0f0f10; --surface: #17171a; --surface-2: #1f1f23; --stage: #0b0b0d;
  --text: #f2f1ee; --muted: #a8a59f; --faint: #8a8781; --border: #2a2a2f; --border-strong: #3a3a41;
  --accent: #a5b4fc; --accent-soft: #1e1f3a; --on-accent: #14152b; --code-bg: #121214; --danger: #ff8a6b;
  --shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  color-scheme: dark;
`;

export const PAGE_CSS = String.raw`
:root {
  --bg: #f7f6f3; --surface: #ffffff; --surface-2: #f1efea; --stage: #fbfaf8;
  --text: #1c1a17; --muted: #5f5a53; --faint: #6e6961; --border: #e3e0d9; --border-strong: #cfcbc2;
  --accent: #4f46e5; --accent-soft: #eef0ff; --on-accent: #ffffff; --code-bg: #f6f5f1; --danger: #b93a1f;
  --shadow: 0 8px 24px rgba(28, 26, 23, 0.1);
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {${DARK_TOKENS}}
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; }
html { scrollbar-color: var(--border-strong) transparent; }
body {
  background: var(--bg); color: var(--text); caret-color: var(--accent);
  font: 15px/1.55 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
::selection { background: var(--accent-soft); color: var(--text); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
button, input, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
code, pre, kbd { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ic { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }

.wrap { max-width: 1240px; margin: 0 auto; padding: 16px 24px 32px; }
.col { max-width: 820px; margin: 0 auto; }

/* ---- header: brand, the three views, the test ---- */
.top { display: flex; align-items: center; gap: 16px; min-height: 40px; }
.brand { display: flex; align-items: center; gap: 8px; margin-right: 8px; }
/* The logo is an alpha mask painted in the text colour, so one image serves both themes. */
.mark { display: block; flex-shrink: 0; height: 28px; aspect-ratio: var(--logo-ratio); background: var(--text); -webkit-mask: var(--logo) center / contain no-repeat; mask: var(--logo) center / contain no-repeat; }
.brand h1 { font-size: 18px; font-weight: 600; letter-spacing: -0.02em; margin: 0; }
.top .spacer { flex: 1; }
.seg { display: inline-flex; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 2px; gap: 2px; }
.seg button { font-size: 13px; border: 0; background: transparent; color: var(--muted); min-height: 32px; padding: 0 12px; border-radius: 6px; }
.seg button:hover { color: var(--text); }
.seg button[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 13px; font-weight: 600; min-height: 36px; padding: 0 16px; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 10px; }
.btn:hover:not(:disabled) { border-color: var(--border-strong); }
.btn:disabled { opacity: 0.5; cursor: default; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.btn.primary:hover:not(:disabled) { filter: brightness(1.06); border-color: var(--accent); }
.btn.quiet { border-color: transparent; background: transparent; color: var(--muted); font-weight: 500; padding: 0 8px; }
.btn.quiet:hover:not(:disabled) { color: var(--text); border-color: transparent; }
.btn.icon { width: 32px; min-height: 32px; padding: 0; }
.btn[aria-expanded="true"] { background: var(--accent-soft); border-color: var(--accent-soft); color: var(--accent); }
.btn kbd { margin-left: 4px; }

/* ---- one line of facts, the active filters, and the time range ---- */
.statline { display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; min-height: 36px; margin: 12px 0 16px; color: var(--muted); font-size: 13px; }
.statline b { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }
.active { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.range { margin-left: auto; display: flex; gap: 4px; align-items: center; }
.range .wk { min-width: 108px; text-align: center; color: var(--text); font-weight: 500; }
.chip { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; min-height: 32px; padding: 0 12px; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 6px; }
.chip:hover { border-color: var(--border-strong); }
.chip[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent-soft); color: var(--accent); font-weight: 600; }
.chip .n { color: var(--faint); font-variant-numeric: tabular-nums; }
.chip[aria-pressed="true"] .n { color: inherit; }

/* ---- heat marks: a dot, coloured by the page script from the heat scale ---- */
.hdot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; flex-shrink: 0; background: var(--hl, var(--faint)); }
.hdot.none { background: transparent; border: 1.5px solid var(--faint); }
.heatbar { display: inline-block; width: 96px; height: 6px; border-radius: 6px; background: var(--gl); }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .hdot:not(.none) { background: var(--hd, var(--faint)); }
  :root:not([data-theme="light"]) .heatbar { background: var(--gd); }
}

/* ---- Map: the graph and, beside it, where the user gets stuck ---- */
.map { display: grid; grid-template-columns: minmax(0, 1fr) 312px; gap: 24px; align-items: start; }
.rail { max-height: clamp(420px, calc(100vh - 148px), 760px); overflow: auto; }
.rail h2, .sec > h2 { font-size: 18px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.3; margin: 0 0 4px; }
.rail .sub, .sec > .sub { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
.area { display: grid; grid-template-columns: 10px minmax(0, 1fr); gap: 4px 12px; align-items: baseline; width: 100%; text-align: left; background: transparent; border: 0; border-top: 1px solid var(--border); padding: 12px 4px; border-radius: 0; }
.area:hover .aname { text-decoration: underline; text-underline-offset: 3px; }
.area .hdot { align-self: center; }
.area .aname { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.area .aname span { color: var(--muted); font-weight: 400; }
.area .awhy { grid-column: 2; color: var(--muted); font-size: 13px; line-height: 1.45; }
.more { display: inline-flex; align-items: center; min-height: 32px; margin-top: 4px; font-size: 13px; color: var(--accent); background: transparent; border: 0; padding: 0 4px; }
.more:hover { text-decoration: underline; text-underline-offset: 3px; }
.quietnote { color: var(--muted); font-size: 13px; margin: 8px 0 0; max-width: 65ch; }

/* ---- Notes: search, filters, compact rows ---- */
.toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.search { flex: 1; min-width: 200px; min-height: 36px; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 0 12px; outline: none; }
.search::placeholder, textarea.reply::placeholder { color: var(--faint); }
.search:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.fpanel { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 8px 12px; align-items: start; margin-top: 12px; padding: 16px; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; }
.fpanel .k { color: var(--muted); font-size: 13px; line-height: 32px; }
.fpanel .vals { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.fpanel .search { flex: 0 1 200px; min-height: 32px; }
.selrow { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-top: 12px; color: var(--muted); font-size: 13px; }
/* Notes are grouped (by week, or by how stuck). A group folds; only the first ones start open. */
#list { margin-top: 16px; }
.group + .group { border-top: 1px solid var(--border); }
.group[open] { padding-bottom: 16px; }
.group > summary { display: flex; align-items: center; gap: 10px; min-height: 40px; color: var(--muted); cursor: pointer; list-style: none; user-select: none; position: sticky; top: 0; z-index: 1; background: var(--bg); }
.group > summary::-webkit-details-marker { display: none; }
.group > summary:hover { color: var(--text); }
.group > summary .chev { display: inline-flex; color: var(--faint); transform: rotate(-90deg); transition: transform 0.15s ease-out; }
.group[open] > summary .chev { transform: none; }
.group > summary h2 { font-size: 13px; font-weight: 600; color: inherit; margin: 0; }
.group > summary .c { color: var(--faint); font-size: 13px; font-variant-numeric: tabular-nums; }
.group > .rest { border-top: 1px solid var(--border); padding: 4px 0 0 22px; }
.group > .rest .more { margin-top: 0; }
/* A closed note is one line: the question, cut short, with its project and date. Open, it shows everything. */
.note { border-top: 1px solid var(--border); }
.note.suppressed > summary { opacity: 0.6; }
.note > summary { display: grid; grid-template-columns: 10px minmax(0, 1fr) 176px 16px; gap: 4px 12px; align-items: center; min-height: 44px; padding: 8px 4px; cursor: pointer; list-style: none; }
.note > summary::-webkit-details-marker { display: none; }
.note > summary .chev { color: var(--faint); display: inline-flex; transition: transform 0.15s ease-out; }
.note[open] > summary .chev { transform: rotate(180deg); }
.note .q { font-size: 15px; font-weight: 500; line-height: 1.45; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note > summary:hover .q { text-decoration: underline; text-decoration-color: var(--border-strong); text-underline-offset: 3px; }
.note .side { display: flex; justify-content: flex-end; min-width: 0; color: var(--muted); font-size: 13px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.note .side .p { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.note .side .d::before { content: "·"; margin: 0 6px; }
.note .meta { display: none; grid-column: 2 / -1; color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
.note[open] > summary { padding: 12px 4px; }
.note[open] > summary .hdot { align-self: start; margin-top: 6px; }
.note[open] > summary .q { grid-column: 2 / 4; font-weight: 600; overflow: visible; white-space: normal; text-wrap: pretty; }
.note[open] > summary .side { display: none; }
.note[open] > summary .meta { display: block; }
.q code, .body p code, .qcard p code, .area code, .asked code, .related code, .summary li code { font-size: 13px; background: var(--surface-2); padding: 1px 4px; border-radius: 6px; }
.related code, .summary li code { font-size: 12px; }
.qcard .q code { font-size: 15px; }
.note .body { padding: 0 4px 16px 26px; }
.note .body p { margin: 0 0 12px; max-width: 70ch; }
.files { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; color: var(--muted); font-size: 13px; margin-top: 12px; }
.files code { font-size: 12px; background: var(--surface-2); padding: 1px 4px; border-radius: 6px; color: var(--text); }
.why { margin: 12px 0 0; padding: 0; list-style: none; color: var(--muted); font-size: 13px; }
.why li { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
.why li .hdot { width: 6px; height: 6px; align-self: center; }
.code { border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--code-bg); max-width: 100%; }
.codebar { display: flex; justify-content: space-between; align-items: center; padding: 4px 4px 4px 12px; border-bottom: 1px solid var(--border); font-size: 12px; color: var(--muted); }
.copy { font-size: 12px; min-height: 32px; padding: 0 12px; border: 1px solid transparent; background: transparent; color: var(--muted); border-radius: 6px; }
.copy:hover { color: var(--text); border-color: var(--border); }
pre { margin: 0; padding: 12px 0; overflow-x: auto; font-size: 12px; line-height: 1.6; counter-reset: ln; }
pre .ln { display: block; padding: 0 16px 0 0; white-space: pre; }
pre .ln::before { counter-increment: ln; content: counter(ln); display: inline-block; width: 3em; padding-right: 1em; text-align: right; color: var(--faint); user-select: none; }
.empty { text-align: center; color: var(--muted); padding: 32px 16px; margin-top: 24px; }
.empty strong { display: block; color: var(--text); font-size: 15px; margin-bottom: 4px; }
.empty .chip { margin-top: 12px; }

/* ---- Stats: two columns of short sections. Marks are neutral; only heat has colour. ---- */
.stats { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 32px 48px; align-items: start; margin-top: 8px; }
.stats .wide { grid-column: 1 / -1; }
.sec { min-width: 0; }
.sec > .btn { margin-top: 12px; }
.sec h3.label { margin: 16px 0 4px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.figs { color: var(--muted); font-size: 15px; margin: 0 0 4px; max-width: 70ch; }
.figs b { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 32px; margin-top: 8px; }
/* A column per week, growing from one baseline. The value sits on the cap, the week under the line. */
.cols { display: flex; align-items: flex-end; gap: 2px; min-height: 128px; border-bottom: 1px solid var(--border-strong); margin-bottom: 28px; }
.cols .c { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; position: relative; align-self: stretch; background: transparent; border: 0; border-radius: 6px 6px 0 0; padding: 0; color: var(--muted); font-size: 12px; cursor: default; }
.cols button.c { cursor: pointer; }
.cols .v { line-height: 16px; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
.cols .b { display: block; width: min(24px, 100%); border-radius: 4px 4px 0 0; background: var(--faint); }
.cols .c:hover .b:not(.stack), .cols .c:focus-visible .b:not(.stack) { background: var(--text); }
.cols .c:hover .v, .cols .c[aria-current="true"] .v { color: var(--text); }
.cols .c[aria-current="true"] .b { background: var(--accent); }
.cols .x { position: absolute; top: 100%; margin-top: 6px; white-space: nowrap; line-height: 16px; }
.cols .b.stack { display: flex; flex-direction: column; gap: 2px; background: transparent; }
.cols .b.stack i { display: block; flex: 1 1 0; min-height: 2px; background: var(--faint); }
.cols .b.stack i:first-child { border-radius: 4px 4px 0 0; }
.cols .b.stack i.rest, .key .sw.rest { background: transparent; box-shadow: inset 0 0 0 1.5px var(--faint); }
.key { display: inline-flex; align-items: center; gap: 4px; font-weight: 400; }
.key .sw { width: 10px; height: 10px; border-radius: 2px; background: var(--faint); margin-left: 8px; }
/* A count per row: the bar starts at the name column and the number sits at its tip. */
.rank { display: grid; grid-template-columns: minmax(0, 42%) minmax(0, 1fr); gap: 12px; align-items: center; width: 100%; min-height: 32px; background: transparent; border: 0; padding: 0; text-align: left; font-size: 13px; }
.rank .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rank .m { display: flex; align-items: center; gap: 8px; min-width: 0; }
.rank .m i { flex: 0 0 auto; min-width: 2px; height: 8px; border-radius: 0 4px 4px 0; background: var(--faint); }
.rank .m b { font-weight: 600; font-variant-numeric: tabular-nums; }
.rank:hover .name { text-decoration: underline; text-underline-offset: 3px; }
.rank:hover .m i { background: var(--text); }
/* One whole, split by heat: the figures are in the list under it. */
.split { display: flex; gap: 2px; height: 8px; margin: 12px 0; }
.split i { display: block; flex: 1 1 0; min-width: 6px; background: var(--hl, var(--faint)); }
.split i.none { background: transparent; box-shadow: inset 0 0 0 1.5px var(--faint); }
.split i:first-child { border-top-left-radius: 4px; border-bottom-left-radius: 4px; }
.split i:last-child { border-top-right-radius: 4px; border-bottom-right-radius: 4px; }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .split i:not(.none) { background: var(--hd, var(--faint)); }
}
.bands { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 4ch; gap: 4px 12px; align-items: center; font-size: 13px; margin: 0 0 4px; }
.bands b { font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.bands .p { color: var(--muted); font-variant-numeric: tabular-nums; text-align: right; }
.bands .zero { color: var(--faint); font-weight: 400; }
.sec .area { padding: 8px 4px; }
.sec .area .aname { font-size: 13px; }
.asked { display: flex; gap: 12px; width: 100%; min-height: 36px; align-items: center; text-align: left; font-size: 13px; background: transparent; border: 0; border-top: 1px solid var(--border); padding: 0 4px; }
.asked .n { color: var(--muted); font-variant-numeric: tabular-nums; min-width: 2.2em; }
.asked .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asked:hover .t { text-decoration: underline; text-underline-offset: 3px; }
.bar { display: grid; grid-template-columns: minmax(0, 34%) 1fr auto; gap: 12px; align-items: center; font-size: 13px; min-height: 28px; }
.bar .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar .track { height: 6px; background: var(--surface-2); border-radius: 6px; overflow: hidden; }
.bar .fill { display: block; height: 100%; background: var(--faint); border-radius: 6px; }
.bar .val { color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.bar .val b { color: var(--text); font-weight: 600; }
.tip { position: absolute; z-index: 20; pointer-events: none; transform: translate(-50%, -100%); background: var(--surface-2); color: var(--text); border: 1px solid var(--border-strong); border-radius: 6px; padding: 4px 8px; font-size: 12px; white-space: nowrap; box-shadow: var(--shadow); }

/* ---- the test: one question at a time ---- */
.testhead { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; margin: 16px 0 12px; color: var(--muted); font-size: 13px; }
.testhead .spacer { flex: 1; }
.progress { height: 6px; background: var(--surface-2); border-radius: 6px; overflow: hidden; margin-bottom: 16px; }
.progress span { display: block; height: 100%; background: var(--accent); border-radius: 6px; transition: width 0.2s ease-out; }
.qcard { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 24px; }
.qcard .q { font-size: 18px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.4; margin: 4px 0 8px; text-wrap: balance; }
.qcard .meta { color: var(--muted); font-size: 13px; }
.qcard p { margin: 0 0 12px; max-width: 70ch; }
.reveal { margin-top: 16px; }
.reveal > summary { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 12px; font-size: 13px; font-weight: 600; color: var(--accent); background: var(--accent-soft); border-radius: 6px; cursor: pointer; list-style: none; user-select: none; }
.reveal > summary::-webkit-details-marker { display: none; }
.reveal > .code { margin-top: 12px; }
.reveal[open] > summary .show, .reveal:not([open]) > summary .hide { display: none; }
textarea.reply { display: block; width: 100%; min-height: 128px; resize: vertical; background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin-top: 16px; outline: none; }
textarea.reply:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.answer { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border); }
.yours { white-space: pre-wrap; background: var(--surface-2); border-radius: 10px; padding: 12px; margin: 0 0 16px; }
.label { font-size: 13px; font-weight: 600; color: var(--muted); margin: 0 0 4px; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 16px; }
.err { color: var(--danger); font-size: 13px; margin-top: 8px; }
.err:empty { display: none; }
.summary ul { margin: 4px 0 0; padding-left: 18px; color: var(--muted); font-size: 13px; }
kbd { font-size: 12px; border: 1px solid var(--border); border-radius: 6px; padding: 0 4px; color: var(--muted); background: var(--surface); }

footer { margin-top: 32px; color: var(--faint); font-size: 12px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; }

/* Fingers need more room than a pointer. */
@media (pointer: coarse) {
  .seg button, .chip, .btn, .copy, .more { min-height: 44px; }
  .btn.icon { width: 44px; }
}
@media (max-width: 960px) {
  .map { grid-template-columns: 1fr; gap: 16px; }
  .rail { max-height: none; }
  .stats { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .wrap { padding: 12px 16px 32px; }
  .top { flex-wrap: wrap; gap: 8px 12px; }
  .top .seg { order: 3; width: 100%; }
  .top .seg button { flex: 1; }
  .range { margin-left: 0; }
  .pair { grid-template-columns: 1fr; gap: 16px; }
  .fpanel { grid-template-columns: 1fr; gap: 4px; }
  .fpanel .k { line-height: 1.55; margin-top: 8px; }
  .qcard { padding: 16px; }
  .note .body { padding-left: 4px; }
  /* Too narrow for one line to say anything: two lines, and the date alone beside them. */
  .note:not([open]) > summary { align-items: start; }
  .note:not([open]) > summary .q { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; }
  .note:not([open]) > summary .hdot { margin-top: 6px; }
  .note > summary { grid-template-columns: 10px minmax(0, 1fr) auto 16px; }
  .note .side .p, .note .side .d::before { display: none; }
}
`;
