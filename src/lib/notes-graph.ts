// The notes page's map: you → hubs (project | topic | kind) → notes, laid out by a small force
// simulation and drawn on one canvas. Dot colour and size are heat: slate where things are settled,
// through amber, to red where the user gets stuck; a hollow grey dot means no signal yet. It is a
// map, not a grade. This is the flat view; the 3D one (web/graph3d.js) shares the heat scale and
// the side panel defined here.
import { DARK_TOKENS } from "./notes-page-css.js";

export const GRAPH_CSS = String.raw`
.gwrap { position: relative; height: clamp(420px, calc(100vh - 148px), 760px); background: var(--stage); border: 1px solid var(--border); border-radius: 14px; overflow: hidden; }
/* The 3D view always sits on a dark stage: the glow of a stuck note needs it, in either theme. */
.gwrap.three {${DARK_TOKENS} color: var(--text); }
.gwrap.three .hdot:not(.none) { background: var(--hd, var(--faint)); }
.gwrap.three .heatbar { background: var(--gd); }
.gwrap canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
.gwrap canvas[hidden], .gwrap .g3d[hidden] { display: none; }
.gwrap canvas.over { cursor: pointer; }
.gwrap canvas.drag { cursor: grabbing; }
.gwrap .g3d { position: absolute; inset: 0; transition: opacity 0.2s ease-out; }
.gwrap .g3d.settling { opacity: 0; transition: none; }
.gctl { position: absolute; display: flex; gap: 8px; align-items: center; z-index: 2; }
.gctl.tl { top: 12px; left: 12px; }
.gctl.tr { top: 12px; right: 12px; }
.gctl.br { bottom: 12px; right: 12px; flex-direction: column; gap: 4px; }
.gctl.bl { bottom: 12px; left: 12px; max-width: calc(100% - 72px); flex-direction: column; align-items: flex-start; gap: 4px; pointer-events: none; padding: 8px 12px; border-radius: 10px; background: color-mix(in srgb, var(--stage) 82%, transparent); }
.gctl .seg, .gctl .btn, .gctl .chip { background: color-mix(in srgb, var(--surface) 90%, transparent); }
.gctl .seg button[aria-pressed="true"] { background: var(--accent-soft); }
.legend { display: flex; gap: 4px 12px; flex-wrap: wrap; align-items: center; color: var(--muted); font-size: 12px; }
.legend span { display: inline-flex; align-items: center; gap: 8px; }
.gcap { color: var(--faint); font-size: 12px; }
.gcap b { color: var(--muted); font-weight: 600; }
.ghint { position: absolute; left: 12px; right: 12px; top: 56px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; color: var(--muted); font-size: 13px; pointer-events: none; z-index: 2; }
.ghint button { pointer-events: auto; }
.gempty { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; color: var(--muted); padding: 24px; }
.g3labels { overflow: hidden; z-index: 1; }
.gwrap .float-tooltip-kap { z-index: 2; }
.hring { width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid var(--faint); display: inline-block; flex-shrink: 0; }
.legend .hdot.none { width: 8px; height: 8px; }
.g3l { position: absolute; left: 0; top: 0; display: flex; gap: 4px; align-items: center; white-space: nowrap; font-size: 13px; font-weight: 600; color: var(--text); text-shadow: 0 0 3px var(--stage), 0 0 6px var(--stage), 0 1px 2px var(--stage); opacity: 0; transition: opacity 0.15s ease-out; will-change: transform; }
.g3l.minor { font-weight: 500; color: var(--muted); }
.g3l .hdot { width: 6px; height: 6px; }
.g3tip { max-width: 320px; font-size: 13px; line-height: 1.4; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 4px 8px; }
.gpanel { position: absolute; top: 12px; right: 12px; bottom: 12px; width: min(400px, calc(100% - 24px)); overflow: auto; background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 16px; box-shadow: var(--shadow); z-index: 3; }
.gpanel .phead { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
.gpanel .phead h2 { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.gpanel .sub { color: var(--muted); font-size: 13px; margin: 0 0 12px; }
.gpanel .counts { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; font-size: 13px; margin: 0 0 16px; }
.gpanel .counts dt { display: flex; align-items: center; gap: 8px; color: var(--muted); }
.gpanel .counts dd { margin: 0; font-variant-numeric: tabular-nums; font-weight: 600; text-align: right; }
.gpanel .note { border-top: 0; }
.gpanel .note > summary { padding-top: 4px; grid-template-columns: 10px minmax(0, 1fr) auto 16px; }
.gpanel .note .side .p, .gpanel .note .side .d::before { display: none; }
.gpanel .note .body { padding-left: 4px; }
.gpanel .related { margin-top: 16px; }
.gpanel .related button { display: block; width: 100%; text-align: left; font-size: 13px; line-height: 1.45; color: var(--text); background: transparent; border: 0; border-top: 1px solid var(--border); padding: 8px 4px; }
.gpanel .related button:hover { text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 960px) {
  .gwrap { height: min(72vh, 100vw); min-height: 360px; }
}
@media (max-width: 640px) {
  .gpanel { top: 56px; left: 12px; right: 12px; width: auto; }
  .gctl.tl .seg button, .gctl.tr .seg button { padding: 0 8px; }
  /* A phone has pinch to zoom; keep only "fit", and the one-line legend. */
  #gzoomin, #gzoomout, .gcap { display: none; }
}
`;

// Plain ES2017, no template literals, like the page script. Defines window.selfloreGraph(opts),
// plus the heat scale and side panel that the 3D graph reuses.
export const GRAPH_JS = String.raw`
// The heat scale: one place for the colours, the bands and the group rule (same as heat.ts).
// It is warm only, and ordered by brightness as well as hue, so it still ranks without colour
// vision: on the dark stage hotter is brighter, on a light surface hotter is darker.
var selfloreHeat = (function () {
  var DARK = [[0, [96, 106, 133]], [0.3, [124, 119, 104]], [0.5, [163, 125, 58]], [0.7, [219, 119, 41]], [1, [255, 106, 70]]];
  var LIGHT = [[0, [135, 145, 165]], [0.3, [148, 138, 110]], [0.5, [169, 122, 34]], [0.7, [198, 90, 24]], [1, [205, 45, 29]]];
  var HOT = 0.7, WARM = 0.5, MIXED = 0.3;
  function rgb(h, light) {
    var stops = light ? LIGHT : DARK;
    h = Math.max(0, Math.min(1, h));
    for (var i = 1; i < stops.length; i++) {
      if (h <= stops[i][0]) {
        var a = stops[i - 1], b = stops[i], t = (h - a[0]) / (b[0] - a[0]);
        return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); });
      }
    }
    return stops[stops.length - 1][1];
  }
  function color(h, alpha, light) { var c = rgb(h, light); return alpha == null ? "rgb(" + c.join(",") + ")" : "rgba(" + c.join(",") + "," + alpha + ")"; }
  function band(h) { return h == null ? "none" : h >= HOT ? "stuck" : h >= WARM ? "warm" : h >= MIXED ? "mixed" : "settled"; }
  // A group leans toward its hottest note, so one real trouble spot shows from a distance.
  function group(values) {
    var known = values.filter(function (v) { return v != null; });
    if (!known.length) return null;
    var sum = 0, max = 0;
    known.forEach(function (v) { sum += v; if (v > max) max = v; });
    return 0.6 * (sum / known.length) + 0.4 * max;
  }
  function gradient(light) { return "linear-gradient(90deg, " + [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1].map(function (v) { return color(v, null, light); }).join(", ") + ")"; }
  function lightTheme() {
    if (document.documentElement.getAttribute("data-theme") === "light") return true;
    return !(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }
  /** A heat dot for the page: both colour sets ride along, and the stylesheet picks one. */
  function dot(h, heat) {
    var i = h("i", { class: "hdot" + (heat == null ? " none" : ""), "aria-hidden": "true" });
    if (heat != null) { i.style.setProperty("--hd", color(heat)); i.style.setProperty("--hl", color(heat, null, true)); }
    return i;
  }
  return { HOT: HOT, WARM: WARM, MIXED: MIXED, rgb: rgb, color: color, band: band, group: group, gradient: gradient, lightTheme: lightTheme, dot: dot,
    BANDS: [["stuck", "Stuck", 0.92], ["warm", "Warm", 0.6], ["mixed", "Mostly settled", 0.4], ["settled", "Settled", 0.08], ["none", "No signal yet", null]] };
})();

/**
 * Fill the side panel for a selected node. Shared by the flat and the 3D graph.
 * node: { type: "entry", e, related: [entry…] } or { type: "hub", key, label, group, entries: [entry…] }
 * api:  { close(), selectEntry(id) }
 */
function selfloreGraphPanel(opts, panel, node, api) {
  var h = opts.h;
  panel.textContent = ""; panel.hidden = false;
  function head(title) {
    return h("div", { class: "phead" }, h("h2", { text: title }), h("button", { class: "btn quiet icon", "aria-label": "Close", onclick: api.close }, opts.icon("x")));
  }
  function related(title, list) {
    var box = h("div", { class: "related" }, h("div", { class: "label", text: title }));
    list.forEach(function (m) { var b = h("button", { onclick: function () { api.selectEntry(m.id); } }); opts.rich(b, m.testable); box.appendChild(b); });
    return box;
  }
  if (node.type === "entry") {
    panel.appendChild(head("Note"));
    panel.appendChild(opts.card(node.e));
    if (node.related && node.related.length) panel.appendChild(related("Related", node.related));
    return;
  }
  var list = node.entries, total = list.length, counts = { stuck: 0, warm: 0, mixed: 0, settled: 0, none: 0 };
  list.forEach(function (e) { counts[selfloreHeat.band(e.heat)]++; });
  panel.appendChild(head(node.label));
  panel.appendChild(h("p", { class: "sub", text: total + (total === 1 ? " note" : " notes") + (counts.stuck ? " · you get stuck on " + counts.stuck : "") }));
  var dl = h("dl", { class: "counts" });
  selfloreHeat.BANDS.forEach(function (row) {
    if (!counts[row[0]]) return;
    dl.appendChild(h("dt", null, selfloreHeat.dot(h, row[2]), row[1]));
    dl.appendChild(h("dd", { text: String(counts[row[0]]) }));
  });
  panel.appendChild(dl);
  var actions = h("div", { class: "actions" });
  var scope = node.group === "project" ? { project: node.key } : node.group === "skill" ? { skill: node.key } : null;
  var n = scope && opts.canTest ? opts.clusterCount(scope) : 0;
  if (n) actions.appendChild(h("button", { class: "btn primary", text: "Test me · " + (n === 1 ? "1 question" : n + " questions"), onclick: function () { opts.onTest(scope); } }));
  actions.appendChild(h("button", { class: "btn", text: "Show in Notes", onclick: function () { opts.onFilter(node.group, node.key); } }));
  panel.appendChild(actions);
  if (scope && opts.canTest && !n) panel.appendChild(h("p", { class: "sub", text: "Nothing to test here right now: everything has been asked and passed." }));
  var hottest = list.filter(function (e) { return e.heat != null && e.heat >= selfloreHeat.WARM; }).sort(function (a, b) { return b.heat - a.heat; }).slice(0, 4);
  if (hottest.length) panel.appendChild(related("Hottest here", hottest));
}

function selfloreGraph(opts) {
  var h = opts.h;
  var wrap = opts.wrap, canvas = opts.canvas, panel = opts.panel, emptyEl = opts.empty;
  var ctx = canvas.getContext("2d");
  var FONT = "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

  // ---- simulation constants (tuned for dots, not cards) ----
  var REPULSION = 900, GRAVITY = 0.012, DAMPING = 0.82, ALPHA_DECAY = 0.985, ALPHA_MIN = 0.02;
  var SPRING_ROOT = 0.03, SPRING_HUB = 0.05, SPRING_LINK = 0.012, REST_LINK = 46, COLLIDE_PAD = 3;
  var CHARGE = { root: 5, hub: 6, entry: 1 }; // hubs push each other hard: their labels need the room

  var nodes = [], edges = [], byId = {}, adj = {}, hubs = [], named = {}, root = null;
  var signature = "", group = "project";
  var alpha = 0, running = false, anim = null;
  var touched = false; // the user panned, zoomed or dragged: stop auto-fitting until the data changes
  var labelsOn = true;
  var view = { x: 0, y: 0, k: 1 };
  var width = 0, height = 0, dpr = 1;
  var hover = null, selected = null, drag = null, panning = false, moved = false, last = { x: 0, y: 0 };
  var colors = {}, light = false;

  function cssVar(name) { return getComputedStyle(wrap).getPropertyValue(name).trim(); }
  function readColors() {
    ["--stage", "--text", "--muted", "--faint", "--border", "--border-strong", "--accent"].forEach(function (v) { colors[v] = cssVar(v) || "#888"; });
    light = selfloreHeat.lightTheme();
  }

  function hubRadius(n) { return 6 + Math.min(8, Math.sqrt(n) * 1.4); }

  /** Rebuild the graph for a set of entries. Nodes that survive keep their positions. */
  function setData(entries, mode) {
    var list = entries.filter(function (e) { return e.status !== "suppressed"; });
    readColors();
    var sig = mode + "|" + list.map(function (e) { return e.id; }).join(",");
    if (sig === signature) { list.forEach(function (e) { if (byId[e.id]) byId[e.id].e = e; }); tally(); draw(); return; }
    var old = byId, regroup = mode !== group;
    signature = sig; group = mode;
    nodes = []; edges = []; byId = {}; adj = {}; hubs = [];
    hover = null; drag = null;
    if (selected && (selected.type !== "entry" || !list.some(function (e) { return e.id === selected.id; }))) closePanel();

    emptyEl.hidden = list.length > 0;
    root = { id: "__root__", type: "root", label: "you", x: 0, y: 0, vx: 0, vy: 0, r: 7, pinned: true };
    nodes.push(root);
    if (!list.length) { alpha = 0; draw(); return; }

    var buckets = {}, order = [];
    list.forEach(function (e) {
      var key = e[mode] || "(none)";
      if (!buckets[key]) { buckets[key] = []; order.push(key); }
      buckets[key].push(e);
    });
    order.sort(function (a, b) { return buckets[b].length - buckets[a].length || (a < b ? -1 : 1); });
    var restRoot = 150 + 11 * Math.sqrt(list.length);
    var kept = 0;

    order.forEach(function (key, i) {
      var kids = buckets[key];
      var ang = (i / order.length) * Math.PI * 2 - Math.PI / 2;
      var prev = !regroup && old["hub:" + key];
      var hub = {
        id: "hub:" + key, type: "hub", key: key, label: key, leaves: [], r: hubRadius(kids.length),
        x: prev ? prev.x : Math.cos(ang) * restRoot, y: prev ? prev.y : Math.sin(ang) * restRoot, vx: 0, vy: 0,
      };
      nodes.push(hub); hubs.push(hub); byId[hub.id] = hub;
      edges.push({ a: root, b: hub, rest: restRoot, k: SPRING_ROOT, link: false });
      var restHub = 34 + 7 * Math.sqrt(kids.length);
      kids.forEach(function (e, c) {
        var p = !regroup && old[e.id];
        if (p) kept++;
        // Fan new entries out behind their hub so the simulation starts untangled.
        var a2 = ang + (c - (kids.length - 1) / 2) * (2.4 / Math.max(6, kids.length));
        var leaf = {
          id: e.id, type: "entry", e: e, hub: hub, r: 5,
          x: p ? p.x : hub.x + Math.cos(a2) * restHub, y: p ? p.y : hub.y + Math.sin(a2) * restHub, vx: 0, vy: 0,
        };
        nodes.push(leaf); byId[e.id] = leaf; hub.leaves.push(leaf);
        edges.push({ a: hub, b: leaf, rest: restHub, k: SPRING_HUB, link: false });
      });
    });

    opts.links.forEach(function (l) {
      var a = byId[l[0]], b = byId[l[1]];
      if (!a || !b) return;
      edges.push({ a: a, b: b, rest: REST_LINK, k: SPRING_LINK, link: true });
      (adj[a.id] = adj[a.id] || {})[b.id] = true;
      (adj[b.id] = adj[b.id] || {})[a.id] = true;
    });

    tally();
    touched = false;
    if (kept < list.length * 0.6) {
      // A new layout: settle it out of sight and fit once, so the first thing drawn is the finished map.
      alpha = 1;
      for (var t = 0; t < 320 && alpha >= ALPHA_MIN; t++) tick();
      fit(true);
    } else {
      // Mostly the same notes (a filter changed): settle gently, then fit.
      alpha = 0.4;
      kick();
    }
  }

  /** Hub heat, and the few hottest notes that get their name on the map. */
  function tally() {
    hubs.forEach(function (hub) { hub.heat = selfloreHeat.group(hub.leaves.map(function (n) { return n.e.heat; })); });
    named = {};
    nodes.filter(function (n) { return n.type === "entry" && n.e.heat != null && n.e.heat >= selfloreHeat.HOT; })
      .sort(function (a, b) { return b.e.heat - a.e.heat || (a.id < b.id ? -1 : 1); }).slice(0, 4)
      .forEach(function (n, i) { named[n.id] = i + 1; });
  }

  function tick() {
    var i, j, n, m, dx, dy, d2, d, f, count = nodes.length;
    for (i = 0; i < count; i++) {
      n = nodes[i];
      for (j = i + 1; j < count; j++) {
        m = nodes[j];
        dx = m.x - n.x; dy = m.y - n.y;
        d2 = dx * dx + dy * dy;
        if (d2 > 360000) continue; // beyond 600px: negligible
        if (d2 < 16) { d2 = 16; dx = dx || (i % 2 ? 1 : -1); dy = dy || (j % 2 ? 1 : -1); }
        d = Math.sqrt(d2);
        f = (REPULSION * CHARGE[n.type] * CHARGE[m.type] / d2) * alpha;
        var ux = dx / d, uy = dy / d;
        n.vx -= ux * f; n.vy -= uy * f;
        m.vx += ux * f; m.vy += uy * f;
      }
    }
    for (i = 0; i < edges.length; i++) {
      var e = edges[i];
      dx = e.b.x - e.a.x; dy = e.b.y - e.a.y;
      d = Math.sqrt(dx * dx + dy * dy) || 1;
      f = (d - e.rest) * e.k * alpha;
      var sx = (dx / d) * f, sy = (dy / d) * f;
      e.a.vx += sx; e.a.vy += sy;
      e.b.vx -= sx; e.b.vy -= sy;
    }
    for (i = 0; i < count; i++) {
      n = nodes[i];
      if (n.pinned || n === drag) { n.vx = 0; n.vy = 0; continue; }
      n.vx = (n.vx - n.x * GRAVITY * alpha) * DAMPING;
      n.vy = (n.vy - n.y * GRAVITY * alpha) * DAMPING;
      n.x += n.vx; n.y += n.vy;
    }
    // Circle collision: dots never sit on top of each other.
    for (i = 0; i < count; i++) {
      n = nodes[i];
      for (j = i + 1; j < count; j++) {
        m = nodes[j];
        dx = m.x - n.x; dy = m.y - n.y;
        var min = n.r + m.r + COLLIDE_PAD;
        d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        d = Math.sqrt(d2) || 0.01;
        var push = (min - d) / d, nf = !(n.pinned || n === drag), mf = !(m.pinned || m === drag);
        if (nf && mf) { n.x -= dx * push / 2; n.y -= dy * push / 2; m.x += dx * push / 2; m.y += dy * push / 2; }
        else if (nf) { n.x -= dx * push; n.y -= dy * push; }
        else if (mf) { m.x += dx * push; m.y += dy * push; }
      }
    }
    alpha *= ALPHA_DECAY;
  }

  // ---- drawing (screen space, so text stays one size at any zoom) ----
  function sx(n) { return n.x * view.k + view.x; }
  function sy(n) { return n.y * view.k + view.y; }
  function sr(n) { return Math.max(n.type === "entry" ? 2.5 : 5, n.r * Math.min(2.2, Math.max(0.55, view.k))); }
  /** A note's drawn radius: size repeats what colour says, so the map reads without colour vision. */
  function er(n) { var ht = n.e.heat; return sr(n) * (ht == null ? 0.7 : 0.8 + ht * 0.7); }

  function lit() {
    // The node under the pointer (or the selected one) plus its neighbourhood.
    var focus = hover || selected;
    if (!focus) return null;
    var on = {};
    on[focus.id] = true;
    if (focus.type === "hub") focus.leaves.forEach(function (n) { on[n.id] = true; });
    else if (focus.type === "entry") { on[focus.hub.id] = true; for (var id in adj[focus.id] || {}) on[id] = true; }
    else return null;
    return on;
  }

  function truncate(s, n) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }

  /** Draw the labels that fit, most important first: a label never lands on another one. */
  function drawLabels(list) {
    var placed = [];
    list.sort(function (a, b) { return a.rank - b.rank; }).forEach(function (l) {
      ctx.font = (l.strong ? "600 12px " : "12px ") + FONT;
      var w = ctx.measureText(l.text).width + (l.heat === undefined ? 0 : 12);
      var box = { x: l.x - w / 2 - 4, y: l.y - 2, w: w + 8, h: 18 };
      var clash = l.rank > 0 && placed.some(function (p) { return box.x < p.x + p.w && p.x < box.x + box.w && box.y < p.y + p.h && p.y < box.y + box.h; });
      if (clash) return;
      placed.push(box);
      ctx.globalAlpha = l.alpha * 0.88;
      ctx.fillStyle = colors["--stage"];
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.globalAlpha = l.alpha;
      var tx = l.x - w / 2;
      if (l.heat !== undefined) {
        ctx.beginPath(); ctx.arc(tx + 3, l.y + 7, 3, 0, Math.PI * 2);
        if (l.heat == null) { ctx.lineWidth = 1.2; ctx.strokeStyle = colors["--faint"]; ctx.stroke(); }
        else { ctx.fillStyle = selfloreHeat.color(l.heat, null, light); ctx.fill(); }
        tx += 12;
      }
      ctx.fillStyle = l.strong ? colors["--text"] : colors["--muted"];
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(l.text, tx, l.y);
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!width) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    var on = lit(), i, n;
    // Naming every dot of a 40-note hub is noise; name neighbours only when a note has the focus.
    var nameLit = on && (hover || selected).type === "entry";

    for (i = 0; i < edges.length; i++) {
      var e = edges[i];
      var hot = on && on[e.a.id] && on[e.b.id];
      // The links between related notes only show around the note in focus: all at once they are a web.
      if (e.link && !hot) continue;
      ctx.beginPath();
      ctx.setLineDash(e.link ? [4, 4] : []);
      ctx.moveTo(sx(e.a), sy(e.a)); ctx.lineTo(sx(e.b), sy(e.b));
      ctx.lineWidth = hot ? 1.6 : 1;
      ctx.strokeStyle = hot ? colors["--accent"] : colors["--border-strong"];
      ctx.globalAlpha = on && !hot ? 0.3 : 1;
      ctx.stroke();
    }
    ctx.setLineDash([]);

    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var x = sx(n), y = sy(n), r = sr(n);
      ctx.globalAlpha = on && !on[n.id] && n !== root ? 0.22 : 1;
      if (n.type === "entry") {
        var ht = n.e.heat;
        r = er(n);
        if (ht == null) {
          // No signal: a small hollow ring.
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = colors["--stage"]; ctx.fill();
          ctx.lineWidth = 1.4; ctx.strokeStyle = colors["--faint"]; ctx.stroke();
        } else {
          // Only a stuck note gets a halo.
          if (ht >= selfloreHeat.HOT) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fillStyle = selfloreHeat.color(ht, 0.24, light); ctx.fill(); }
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = selfloreHeat.color(ht, null, light); ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = colors["--stage"]; ctx.stroke();
        }
        if (n === selected || n === hover) { ctx.beginPath(); ctx.arc(x, y, r + 3.5, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = colors["--text"]; ctx.stroke(); }
      } else {
        // Hubs are neutral rings: colour belongs to the notes. A hub's own heat is the dot in its label.
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = n.type === "root" ? colors["--text"] : colors["--stage"]; ctx.fill();
        if (n.type === "hub") { ctx.lineWidth = 1.5; ctx.strokeStyle = colors["--faint"]; ctx.stroke(); }
        if (n === selected || n === hover) { ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = colors["--text"]; ctx.stroke(); }
      }
    }

    // Labels: hubs and the hottest notes always, other notes when zoomed in or lit.
    var labels = [];
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var dim = on && !on[n.id] && n !== root;
      var focus = n === hover || n === selected;
      if (n.type === "entry") {
        var show = focus || (!dim && labelsOn && (named[n.id] || view.k >= 1.7 || (nameLit && on[n.id])));
        if (!show) continue;
        labels.push({ text: truncate(n.e.testable, focus ? 72 : 38), x: sx(n), y: sy(n) + er(n) + 6, strong: focus, alpha: 1, rank: focus ? 0 : named[n.id] ? 200 + named[n.id] : 400 });
      } else {
        if (!labelsOn && !focus) continue;
        labels.push({
          text: n.type === "hub" ? truncate(n.label, 30) + " · " + n.leaves.length : n.label, x: sx(n), y: sy(n) + sr(n) + 6, strong: true,
          heat: n.type === "hub" ? n.heat : undefined, alpha: dim ? 0.3 : 1, rank: focus ? 0 : n.type === "root" ? 1 : 100 - Math.min(90, n.leaves.length),
        });
      }
    }
    drawLabels(labels);
  }

  function frame() {
    if (alpha >= ALPHA_MIN) {
      tick();
      if (alpha < ALPHA_MIN && !touched) fit(false);
    }
    if (anim) anim();
    draw();
    if (alpha >= ALPHA_MIN || anim || drag) requestAnimationFrame(frame);
    else running = false;
  }
  function kick() { if (!running && width) { running = true; requestAnimationFrame(frame); } }

  // ---- view ----
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function animateTo(tx, ty, tk) {
    var s = { x: view.x, y: view.y, k: view.k }, t0 = performance.now();
    anim = function () {
      var t = Math.min(1, (performance.now() - t0) / 400);
      var e = 1 - Math.pow(1 - t, 4);
      view.x = s.x + (tx - s.x) * e; view.y = s.y + (ty - s.y) * e; view.k = s.k + (tk - s.k) * e;
      if (t >= 1) anim = null;
    };
    kick();
  }
  /** Frame every node, leaving room for the controls in the corners and the labels under the hubs. */
  function fit(now) {
    if (!width) return;
    if (nodes.length < 2) { view = { x: width / 2, y: height / 2, k: 1 }; draw(); return; }
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x - n.r); maxX = Math.max(maxX, n.x + n.r);
      minY = Math.min(minY, n.y - n.r); maxY = Math.max(maxY, n.y + n.r);
    });
    var padX = 56, top = 60, bottom = 84;
    var k = clamp(Math.min((width - padX * 2) / Math.max(1, maxX - minX), (height - top - bottom) / Math.max(1, maxY - minY)), 0.15, 1.6);
    var tx = width / 2 - ((minX + maxX) / 2) * k, ty = top + (height - top - bottom) / 2 - ((minY + maxY) / 2) * k;
    if (now) { anim = null; view = { x: tx, y: ty, k: k }; draw(); } else animateTo(tx, ty, k);
  }
  function zoomBy(factor, cx, cy) {
    var k = clamp(view.k * factor, 0.15, 4);
    view.x = cx - (cx - view.x) * (k / view.k);
    view.y = cy - (cy - view.y) * (k / view.k);
    view.k = k;
    draw();
  }
  function resize() {
    var w = wrap.clientWidth, hh = wrap.clientHeight;
    if (!w || !hh) return;
    var first = !width, same = w === width && hh === height;
    dpr = window.devicePixelRatio || 1;
    width = w; height = hh;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
    if (first || (!same && !touched)) fit(true);
    draw(); kick();
  }

  // ---- pointer ----
  function at(ev) { var b = canvas.getBoundingClientRect(); return { x: ev.clientX - b.left, y: ev.clientY - b.top }; }
  function hit(p) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.type === "root") continue;
      var dx = sx(n) - p.x, dy = sy(n) - p.y;
      var d = Math.sqrt(dx * dx + dy * dy) - sr(n);
      if (d < 7 && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }
  canvas.addEventListener("pointerdown", function (ev) {
    var p = at(ev), n = hit(p);
    moved = false; last = p;
    if (n) drag = n; else panning = true;
    canvas.setPointerCapture(ev.pointerId);
    canvas.classList.add("drag");
  });
  canvas.addEventListener("pointermove", function (ev) {
    var p = at(ev);
    if (drag || panning) {
      var dx = p.x - last.x, dy = p.y - last.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (!moved) return;
      last = p;
      touched = true;
      if (drag) { drag.x += dx / view.k; drag.y += dy / view.k; alpha = Math.max(alpha, 0.3); kick(); }
      else { view.x += dx; view.y += dy; draw(); }
      return;
    }
    var n = hit(p);
    if (n !== hover) { hover = n; canvas.classList.toggle("over", !!n); draw(); }
  });
  function release(ev) {
    var was = drag;
    canvas.classList.remove("drag");
    drag = null; panning = false;
    if (ev.type === "pointercancel" || moved) return;
    if (was) select(was); else closePanel();
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", function () { if (hover && !drag) { hover = null; canvas.classList.remove("over"); draw(); } });
  // Plain wheel scrolls the page; pinch (ctrl) or ⌘/alt + wheel zooms, so the canvas never traps scrolling.
  canvas.addEventListener("wheel", function (ev) {
    if (!(ev.ctrlKey || ev.metaKey || ev.altKey)) return;
    ev.preventDefault();
    touched = true;
    var p = at(ev);
    zoomBy(Math.pow(2, -ev.deltaY * (ev.ctrlKey ? 0.02 : 0.004)), p.x, p.y);
  }, { passive: false });

  // ---- side panel ----
  function closePanel() { selected = null; panel.hidden = true; panel.textContent = ""; draw(); }
  function select(n) {
    selected = n;
    var api = { close: closePanel, selectEntry: function (id) { if (byId[id]) select(byId[id]); } };
    if (n.type === "entry") {
      var near = Object.keys(adj[n.id] || {}).map(function (id) { return byId[id]; }).filter(Boolean).map(function (m) { return m.e; });
      selfloreGraphPanel(opts, panel, { type: "entry", e: n.e, related: near }, api);
    } else {
      selfloreGraphPanel(opts, panel, { type: "hub", key: n.key, label: n.label, group: group, entries: n.leaves.map(function (l) { return l.e; }) }, api);
    }
    // Keep the selected node in the part of the canvas the panel doesn't cover.
    var free = width - panel.offsetWidth - 24;
    if (panel.offsetWidth < width * 0.7 && sx(n) > free - 40) animateTo(view.x - (sx(n) - free / 2), view.y, view.k);
    draw();
  }

  if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap); else window.addEventListener("resize", resize);
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    var recolor = function () { readColors(); draw(); };
    if (mq.addEventListener) mq.addEventListener("change", recolor); else if (mq.addListener) mq.addListener(recolor);
  }
  readColors();

  return {
    setData: setData, resize: resize, closePanel: closePanel, hasPanel: function () { return !panel.hidden; },
    zoom: function (factor) { touched = true; zoomBy(factor, width / 2, height / 2); },
    fit: function () { touched = false; fit(false); },
    setLabels: function (on) { labelsOn = !!on; draw(); },
    /** Open a note by id, or the hub with this key, if it is on the map. */
    focus: function (id) { var n = byId[id] || byId["hub:" + id]; if (n) select(n); return !!n; },
  };
}
`;
