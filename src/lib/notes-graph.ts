// The notes page's graph view: you → hubs (project | topic | kind) → entries, laid out by a small
// force simulation and drawn on one canvas. Dot colour is heat: red where the user gets stuck, blue
// where things are settled, grey where there is no signal yet. It is a map, not a grade. The
// simulation and pan/zoom follow teamlore's scarmap; the rendering is dots instead of cards so a
// few hundred entries stay readable. This is the flat view; the 3D one (web/graph3d.js) shares the
// heat scale and the side panel defined here.

export const GRAPH_CSS = String.raw`
.views { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.seg { display: inline-flex; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 3px; gap: 2px; }
.seg button { font: inherit; font-size: 13px; border: 0; background: transparent; color: var(--muted); padding: 5px 12px; border-radius: 7px; cursor: pointer; }
.seg button:hover { color: var(--text); }
.seg button[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.views .k { color: var(--faint); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; }
.views .spacer { flex: 1; }
.gbar { display: flex; gap: 10px 16px; align-items: center; flex-wrap: wrap; margin: 14px 0 10px; }
.legend { display: flex; gap: 4px 14px; flex-wrap: wrap; color: var(--muted); font-size: 12.5px; margin-left: auto; }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.legend i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; background: var(--c); box-sizing: border-box; }
.legend i.hollow { background: transparent; border: 2px solid var(--c); }
.legend i.half { background: linear-gradient(90deg, var(--c) 50%, transparent 50%); border: 2px solid var(--c); }
.legend i.diamond { border-radius: 1px; transform: rotate(45deg) scale(0.85); }
.legend i.small { width: 8px; height: 8px; }
.legend i.ring { background: transparent; border: 1.5px solid var(--c); width: 13px; height: 13px; }
.legend .heatbar { width: 120px; height: 8px; border-radius: 4px; display: inline-block; }
.gpanel .counts dt i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; background: var(--c); box-sizing: border-box; }
.gpanel .counts dt i.hollow { background: transparent; border: 2px solid var(--c); }
.gwrap {
  position: relative; left: 50%; transform: translateX(-50%); width: min(1240px, calc(100vw - 32px));
  height: min(74vh, 780px); min-height: 440px; background: var(--surface); border: 1px solid var(--border); border-radius: 16px; overflow: hidden;
}
.gwrap canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
.gwrap canvas[hidden], .gwrap .g3d[hidden] { display: none; }
/* The 3D view always sits on a dark backdrop: the glow needs it, in either theme. */
.gwrap.three { background: #07090d; border-color: #1b2029; }
.gwrap .g3d { position: absolute; inset: 0; }
.gwrap.three .ghint { color: #9aa3b5; }
.gwrap.three .gempty { color: #9aa3b5; }
.gwrap.three .gzoom button { background: rgba(20, 24, 32, 0.85); color: #d5dbe7; border-color: #2a303c; }
.g3tip { max-width: 320px; font: 12.5px/1.4 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #e6eaf2; background: rgba(12, 15, 21, 0.92); border: 1px solid #2a303c; border-radius: 8px; padding: 6px 9px; }
.gwrap canvas.over { cursor: pointer; }
.gwrap canvas.drag { cursor: grabbing; }
.gzoom { position: absolute; left: 12px; bottom: 12px; display: flex; flex-direction: column; gap: 4px; }
.gzoom button { width: 32px; height: 32px; font: inherit; font-size: 16px; line-height: 1; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 8px; cursor: pointer; }
.gzoom button:hover { border-color: var(--faint); }
.ghint { position: absolute; left: 12px; top: 12px; right: 12px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; color: var(--muted); font-size: 13px; pointer-events: none; }
.ghint button { pointer-events: auto; }
.gempty { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; color: var(--muted); padding: 24px; }
.gpanel {
  position: absolute; top: 12px; right: 12px; bottom: 12px; width: min(400px, calc(100% - 24px)); overflow: auto;
  background: var(--bg); border: 1px solid var(--border); border-radius: 14px; padding: 14px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
}
.gpanel .card { margin-bottom: 0; }
.gpanel .phead { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }
.gpanel h3 { margin: 0; font-size: 16px; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.gpanel .sub { color: var(--muted); font-size: 12.5px; margin: 0 0 12px; }
.gpanel .counts { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; font-size: 13.5px; margin: 0 0 14px; }
.gpanel .counts dt { display: flex; align-items: center; gap: 8px; color: var(--muted); }
.gpanel .counts dd { margin: 0; font-variant-numeric: tabular-nums; font-weight: 600; text-align: right; }
.gpanel .related { margin-top: 14px; }
.gpanel .related button { display: block; width: 100%; text-align: left; font: inherit; font-size: 13px; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 9px; padding: 7px 10px; margin-top: 6px; cursor: pointer; }
.gpanel .related button:hover { border-color: var(--faint); }
@media (max-width: 640px) {
  .gwrap { height: 70vh; }
  .gpanel { top: auto; left: 12px; right: 12px; width: auto; max-height: 62%; }
  .legend { margin-left: 0; }
}
`;

// Plain ES2017, no template literals, like the page script. Defines window.selfloreGraph(opts),
// plus the heat scale and side panel that the 3D graph reuses.
export const GRAPH_JS = String.raw`
// The heat scale: one place for the colours, the bands and the group rule (same as heat.ts).
var selfloreHeat = (function () {
  var STOPS = [[0, [47, 123, 255]], [0.45, [139, 92, 246]], [0.7, [239, 68, 95]], [1, [255, 48, 36]]];
  var HOT = 0.7, WARM = 0.5;
  function rgb(h) {
    h = Math.max(0, Math.min(1, h));
    for (var i = 1; i < STOPS.length; i++) {
      if (h <= STOPS[i][0]) {
        var a = STOPS[i - 1], b = STOPS[i], t = (h - a[0]) / (b[0] - a[0]);
        return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); });
      }
    }
    return STOPS[STOPS.length - 1][1];
  }
  function color(h, alpha) { var c = rgb(h); return alpha == null ? "rgb(" + c.join(",") + ")" : "rgba(" + c.join(",") + "," + alpha + ")"; }
  function band(h) { return h == null ? "none" : h >= HOT ? "stuck" : h >= WARM ? "warm" : "settled"; }
  // A group leans toward its hottest note, so one real trouble spot shows from a distance.
  function group(values) {
    var known = values.filter(function (v) { return v != null; });
    if (!known.length) return null;
    var sum = 0, max = 0;
    known.forEach(function (v) { sum += v; if (v > max) max = v; });
    return 0.6 * (sum / known.length) + 0.4 * max;
  }
  function gradient() { return "linear-gradient(90deg, " + [0, 0.25, 0.5, 0.75, 1].map(function (v) { return color(v); }).join(", ") + ")"; }
  return { HOT: HOT, WARM: WARM, rgb: rgb, color: color, band: band, group: group, gradient: gradient,
    BANDS: [["stuck", "Where you get stuck", 0.92], ["warm", "Warm", 0.6], ["settled", "Settled", 0.12], ["none", "No signal yet", null]] };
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
    return h("div", { class: "phead" }, h("h3", { text: title }), h("button", { class: "btn quiet", "aria-label": "Close", text: "✕", onclick: api.close }));
  }
  function dot(heat) {
    var i = h("i", { class: heat == null ? "hollow" : "" });
    i.style.setProperty("--c", heat == null ? "var(--faint)" : selfloreHeat.color(heat));
    return i;
  }
  if (node.type === "entry") {
    var e = node.e;
    panel.appendChild(head("Note"));
    panel.appendChild(opts.card(e));
    var why = h("ul", { class: "heatwhy" });
    why.style.setProperty("--c", e.heat == null ? "var(--faint)" : selfloreHeat.color(e.heat));
    if (e.heat == null) why.appendChild(h("li", { text: "No signal yet: nothing here has been asked about, tested or fought with." }));
    else (e.heat_why || []).forEach(function (w) { why.appendChild(h("li", { text: w.charAt(0).toUpperCase() + w.slice(1) })); });
    panel.appendChild(why);
    if (node.related && node.related.length) {
      var rel = h("div", { class: "related" }, h("div", { class: "label", text: "Related" }));
      node.related.forEach(function (m) { rel.appendChild(h("button", { text: m.testable, onclick: function () { api.selectEntry(m.id); } })); });
      panel.appendChild(rel);
    }
    return;
  }
  var list = node.entries, total = list.length, counts = { stuck: 0, warm: 0, settled: 0, none: 0 };
  list.forEach(function (e) { counts[selfloreHeat.band(e.heat)]++; });
  panel.appendChild(head(node.label));
  panel.appendChild(h("p", { class: "sub", text: total + (total === 1 ? " note" : " notes") + (counts.stuck ? " · you get stuck on " + counts.stuck : "") }));
  var dl = h("dl", { class: "counts" });
  selfloreHeat.BANDS.forEach(function (row) {
    dl.appendChild(h("dt", null, dot(row[2]), row[1]));
    dl.appendChild(h("dd", { text: String(counts[row[0]]) }));
  });
  panel.appendChild(dl);
  var actions = h("div", { class: "actions" });
  var scope = node.group === "project" ? { project: node.key } : node.group === "skill" ? { skill: node.key } : null;
  var n = scope && opts.canTest ? opts.clusterCount(scope) : 0;
  if (n) actions.appendChild(h("button", { class: "btn primary", text: "Test this cluster · " + n, onclick: function () { opts.onTest(scope); } }));
  actions.appendChild(h("button", { class: "btn", text: "Show in list", onclick: function () { opts.onFilter(node.group, node.key); } }));
  panel.appendChild(actions);
  if (scope && opts.canTest && !n) panel.appendChild(h("p", { class: "sub", text: "Nothing to test here right now: everything has been asked and passed." }));
  var hottest = list.filter(function (e) { return e.heat != null && e.heat >= selfloreHeat.WARM; }).sort(function (a, b) { return b.heat - a.heat; }).slice(0, 4);
  if (hottest.length) {
    var rel2 = h("div", { class: "related" }, h("div", { class: "label", text: "Hottest here" }));
    hottest.forEach(function (m) { rel2.appendChild(h("button", { text: m.testable, onclick: function () { api.selectEntry(m.id); } })); });
    panel.appendChild(rel2);
  }
}

function selfloreGraph(opts) {
  var h = opts.h;
  var wrap = opts.wrap, canvas = opts.canvas, panel = opts.panel, emptyEl = opts.empty;
  var ctx = canvas.getContext("2d");

  // ---- simulation constants (tuned for dots, not cards) ----
  var REPULSION = 900, GRAVITY = 0.012, DAMPING = 0.82, ALPHA_DECAY = 0.985, ALPHA_MIN = 0.02;
  var SPRING_ROOT = 0.03, SPRING_HUB = 0.05, SPRING_LINK = 0.012, REST_LINK = 46, COLLIDE_PAD = 3;
  var CHARGE = { root: 5, hub: 6, entry: 1 }; // hubs push each other hard: their labels need the room

  var nodes = [], edges = [], byId = {}, adj = {}, hubs = [], root = null;
  var signature = "", group = "project";
  var alpha = 0, fitted = false, running = false, anim = null;
  var touched = false; // the user panned, zoomed or dragged: stop auto-fitting until the data changes
  var view = { x: 0, y: 0, k: 1 };
  var width = 0, height = 0, dpr = 1;
  var hover = null, selected = null, drag = null, panning = false, moved = false, last = { x: 0, y: 0 };
  var colors = {};

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function readColors() {
    ["--bg", "--surface", "--text", "--muted", "--faint", "--border", "--accent"].forEach(function (v) { colors[v] = cssVar(v) || "#888"; });
  }

  function hubRadius(n) { return 6 + Math.min(13, Math.sqrt(n) * 2); }

  /** Rebuild the graph for a set of entries. Nodes that survive keep their positions. */
  function setData(entries, mode) {
    var list = entries.filter(function (e) { return e.status !== "suppressed"; });
    readColors();
    var sig = mode + "|" + list.map(function (e) { return e.id; }).join(",");
    if (sig === signature) { list.forEach(function (e) { if (byId[e.id]) byId[e.id].e = e; }); tallyHubs(); draw(); return; }
    var old = byId, regroup = mode !== group;
    signature = sig; group = mode;
    nodes = []; edges = []; byId = {}; adj = {}; hubs = [];
    hover = null; drag = null;
    if (selected && (selected.type !== "entry" || !list.some(function (e) { return e.id === selected.id; }))) closePanel();

    emptyEl.hidden = list.length > 0;
    root = { id: "__root__", type: "root", label: "you", x: 0, y: 0, vx: 0, vy: 0, r: 9, pinned: true };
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

    tallyHubs();
    // Mostly the same nodes (a filter changed): settle gently instead of re-exploding.
    var fresh = kept < list.length * 0.6;
    alpha = fresh ? 1 : 0.4;
    fitted = false; touched = false;
    if (fresh) for (var t = 0; t < 60; t++) tick();
    kick();
  }

  function tallyHubs() {
    hubs.forEach(function (hub) { hub.heat = selfloreHeat.group(hub.leaves.map(function (n) { return n.e.heat; })); });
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

  function label(text, x, y, strong) {
    ctx.font = (strong ? "600 12px " : "11.5px ") + "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    var w = ctx.measureText(text).width;
    ctx.globalAlpha *= 0.86;
    ctx.fillStyle = colors["--surface"];
    ctx.fillRect(x - w / 2 - 4, y - 2, w + 8, 17);
    ctx.globalAlpha /= 0.86;
    ctx.fillStyle = strong ? colors["--text"] : colors["--muted"];
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(text, x, y);
  }

  function draw() {
    if (!width) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    var on = lit(), i, n;
    // Naming every dot of a 40-entry hub is noise; name neighbours only when an entry has the focus.
    var nameLit = on && (hover || selected).type === "entry";

    for (i = 0; i < edges.length; i++) {
      var e = edges[i];
      var hot = on && on[e.a.id] && on[e.b.id];
      ctx.beginPath();
      ctx.setLineDash(e.link ? [4, 4] : []);
      ctx.moveTo(sx(e.a), sy(e.a)); ctx.lineTo(sx(e.b), sy(e.b));
      ctx.lineWidth = hot ? 1.8 : 1;
      ctx.strokeStyle = hot ? colors["--accent"] : colors[e.link ? "--faint" : "--border"];
      ctx.globalAlpha = on && !hot ? 0.12 : (e.link ? 0.7 : 1);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var x = sx(n), y = sy(n), r = sr(n);
      ctx.globalAlpha = on && !on[n.id] && n !== root ? 0.18 : 1;
      if (n.type === "entry") {
        var ht = n.e.heat;
        // Size and fill repeat what colour says, so the map still reads without colour vision:
        // no signal = small hollow ring; settled = small disc; the hotter, the bigger, with a glow.
        if (ht == null) {
          r *= 0.72;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = colors["--surface"]; ctx.fill();
          ctx.lineWidth = 1.4; ctx.strokeStyle = colors["--faint"]; ctx.stroke();
        } else {
          r *= 0.85 + ht * 0.6;
          var c = selfloreHeat.color(ht);
          if (ht >= selfloreHeat.HOT) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fillStyle = selfloreHeat.color(ht, 0.22); ctx.fill(); }
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = colors["--surface"]; ctx.stroke();
        }
        if (n === selected || n === hover) { ctx.beginPath(); ctx.arc(x, y, r + 3.5, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = colors["--text"]; ctx.stroke(); }
      } else {
        // A hub's ring is the heat of its notes: the hottest area of a codebase shows from a distance.
        var hc = n.type === "hub" && n.heat != null ? selfloreHeat.color(n.heat) : null;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = n.type === "root" ? colors["--text"] : colors["--surface"]; ctx.fill();
        ctx.lineWidth = hc ? 3.5 : 2;
        ctx.strokeStyle = hc || colors["--faint"];
        ctx.stroke();
        if (n === selected || n === hover) { ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = colors["--text"]; ctx.stroke(); }
      }
    }

    // Labels: hubs always, entries when zoomed in or lit.
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var dim = on && !on[n.id] && n !== root;
      if (n.type === "entry") {
        var show = n === hover || n === selected || (!dim && (view.k >= 1.7 || (nameLit && on[n.id])));
        if (!show) continue;
        ctx.globalAlpha = 1;
        label(truncate(n.e.testable, n === hover || n === selected ? 72 : 38), sx(n), sy(n) + sr(n) + 5, n === hover || n === selected);
      } else {
        ctx.globalAlpha = dim ? 0.25 : 1;
        label(n.type === "hub" ? truncate(n.label, 30) + " · " + n.leaves.length : n.label, sx(n), sy(n) + sr(n) + 6, true);
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame() {
    if (alpha >= ALPHA_MIN) {
      tick();
      if (!fitted && alpha < 0.3) { fitted = true; fit(); }
      // The layout keeps spreading after the first fit; fit again once it has settled.
      if (alpha < ALPHA_MIN && !touched) fit();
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
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      view.x = s.x + (tx - s.x) * e; view.y = s.y + (ty - s.y) * e; view.k = s.k + (tk - s.k) * e;
      if (t >= 1) anim = null;
    };
    kick();
  }
  function fit() {
    if (!width || nodes.length < 2) { view = { x: width / 2, y: height / 2, k: 1 }; draw(); return; }
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x - n.r); maxX = Math.max(maxX, n.x + n.r);
      minY = Math.min(minY, n.y - n.r); maxY = Math.max(maxY, n.y + n.r + 22);
    });
    var pad = 48;
    var k = clamp(Math.min((width - pad * 2) / Math.max(1, maxX - minX), (height - pad * 2) / Math.max(1, maxY - minY)), 0.15, 1.6);
    animateTo(width / 2 - ((minX + maxX) / 2) * k, height / 2 - ((minY + maxY) / 2) * k, k);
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
    var first = !width;
    dpr = window.devicePixelRatio || 1;
    width = w; height = hh;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
    if (first) { view = { x: w / 2, y: hh / 2, k: 1 }; fitted = false; if (alpha < ALPHA_MIN) fit(); }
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
    zoom: function (factor) { touched = true; zoomBy(factor, width / 2, height / 2); }, fit: fit,
  };
}
`;
