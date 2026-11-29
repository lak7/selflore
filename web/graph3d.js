// The notes page's 3D heat map. Bundled by scripts/bundle-graph3d.mjs into dist/vendor/graph3d.js
// (three.js + 3d-force-graph, one self-contained file: the page loads nothing from the internet).
// It defines window.selfloreGraph3d(opts) with the same shape as the flat graph in
// src/lib/notes-graph.ts, and reuses that file's heat scale (selfloreHeat) and side panel
// (selfloreGraphPanel), which are already on the page when this loads.
//
// How it reads as a heat map: every note is a flat dot in its exact scale colour, bigger the
// hotter it is, and only a note the user is stuck on gets a glow. Hubs are neutral rings. Names
// are DOM text over the canvas, so they stay sharp and never overlap.
import ForceGraph3D from "3d-force-graph";
import * as THREE from "three";

const STAGE = "#0b0b0d";
const NO_SIGNAL = [104, 108, 120]; // grey, and small: it can't be read as "settled"
const NEUTRAL = [134, 132, 128]; // hub rings and "you": present, but quieter than any note with a signal
const LINK = "rgba(214, 220, 235, 0.14)";
const ELEVATION = 0.72; // radians above the disc the camera starts at: high enough to fill the stage and keep dots near one size
const NAMED_NOTES = 4; // the hottest notes get their name on the picture

function truncate(s, n) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
/** A square canvas texture drawn by `paint(ctx, size)`. */
function texture(paint) {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

window.selfloreGraph3d = function selfloreGraph3d(opts) {
  const heat = window.selfloreHeat;
  const { wrap, panel } = opts;
  const emptyEl = opts.empty;
  const stage = wrap.parentNode; // the box that also holds the controls and the side panel
  const reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  let group = "project";
  let signature = "";
  let byId = {};
  let adj = {};
  let selected = null;
  let home = null; // where the camera was before a selection flew it to a node
  let moved = false; // the user moved the camera: leave it where they put it
  let inside = false; // pointer over the stage: hold still so clicks land
  let paused = false;
  let pending = null; // what to do when the layout has settled: { fit, ms }
  let labelsOn = true;
  let labels = [];
  let vw = 0;
  let vh = 0;
  let sized = ""; // the stage size the camera was last set up for
  let ready = false; // the library draws a first frame while it is being set up, before the rest of this exists

  // Names live in a DOM layer the library draws after every frame, like one more renderer.
  const layer = document.createElement("div");
  layer.className = "g3labels";
  const overlay = {
    domElement: layer,
    // The library applies a new size a moment after it is asked to; this is where it lands.
    setSize(w, h) { vw = w; vh = h; layer.style.width = `${w}px`; layer.style.height = `${h}px`; if (ready) offset(); },
    render(scene, cam) {
      if (!ready) return;
      // The library clears the camera's view offset on its own first update; put it back.
      if (!cam.view || !cam.view.enabled) offset();
      place(cam);
    },
  };

  const graph = new ForceGraph3D(wrap, { controlType: "orbit", extraRenderers: [overlay] })
    .backgroundColor(STAGE)
    .showNavInfo(false)
    .enableNodeDrag(false)
    .linkColor(() => LINK)
    .linkWidth(0)
    .linkOpacity(1)
    // The links between related notes pull them together but are not drawn: all at once they are a web.
    .linkVisibility((l) => !l.related)
    .nodeLabel((n) => (n.type === "root" ? "" : `<div class="g3tip">${escapeHtml(n.type === "hub" ? `${n.label} · ${n.leaves.length}` : truncate(n.e.testable, 110))}</div>`))
    .nodeThreeObject(build)
    .onNodeClick((n) => { if (n.type !== "root") select(n); })
    .onNodeHover((n) => { wrap.style.cursor = n && n.type !== "root" ? "pointer" : "grab"; })
    .onBackgroundClick(() => closePanel())
    .onEngineStop(settled);

  // Hubs push each other apart so their names have room; notes stay close to their hub.
  graph.d3Force("charge").strength((n) => (n.type === "root" ? -120 : n.type === "hub" ? -110 : -42)).distanceMax(190);
  graph.d3Force("link").distance((l) => l.rest).strength((l) => l.k);
  // A pull toward the y = 0 plane: the layout is a disc, not a ball, so it fills a wide view from
  // every angle of the rotation instead of leaving the sides empty.
  let simNodes = [];
  const flatten = (alpha) => { for (const n of simNodes) n.vy -= n.y * 0.2 * alpha; };
  flatten.initialize = (nodes) => { simNodes = nodes; };
  graph.d3Force("flatten", flatten);

  const camera = graph.camera();
  const controls = graph.controls();
  controls.enableDamping = true;
  controls.autoRotateSpeed = 0.45;
  controls.addEventListener("start", () => { moved = true; });
  // A plain wheel scrolls the page; pinch or ⌘/alt + wheel zooms. Same rule as the flat graph.
  wrap.addEventListener("wheel", (ev) => { if (!(ev.ctrlKey || ev.metaKey || ev.altKey)) ev.stopPropagation(); else moved = true; }, { capture: true });
  // It turns slowly while you only look, and holds still the moment the pointer is over it.
  // (The pointer may already be there when the page loads, so the first movement counts as entering.)
  const enter = () => { if (!inside) { inside = true; spin(); } };
  stage.addEventListener("pointerenter", enter);
  stage.addEventListener("pointermove", enter);
  stage.addEventListener("pointerdown", enter);
  stage.addEventListener("pointerleave", () => { inside = false; spin(); });
  function spin() { controls.autoRotate = !reduced && !inside && !selected && !paused; }
  graph.cameraPosition({ x: 0, y: 420 * Math.sin(ELEVATION), z: 420 * Math.cos(ELEVATION) }, { x: 0, y: 0, z: 0 }, 0);

  // ---- what a node looks like ----
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const glowMap = texture((ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.25, "rgba(255,255,255,0.42)");
    g.addColorStop(0.6, "rgba(255,255,255,0.1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  const ringMap = texture((ctx, s) => {
    ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2 - 9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fill();
    ctx.lineWidth = 9; ctx.strokeStyle = "#ffffff"; ctx.stroke();
  });
  const hollowMap = texture((ctx, s) => {
    ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2 - 16, 0, Math.PI * 2);
    ctx.lineWidth = 22; ctx.strokeStyle = "#ffffff"; ctx.stroke();
  });
  const haloMap = texture((ctx, s) => {
    ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2 - 3, 0, Math.PI * 2);
    ctx.lineWidth = 3; ctx.strokeStyle = "#ffffff"; ctx.stroke();
  });
  const color = (rgb) => new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  const cache = {};
  function once(key, make) { return cache[key] || (cache[key] = make()); }
  const solid = (rgb) => once(`s${rgb}`, () => new THREE.MeshBasicMaterial({ color: color(rgb), toneMapped: false }));
  const unseen = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const ringMat = new THREE.SpriteMaterial({ map: ringMap, color: color(NEUTRAL), transparent: true, depthWrite: false, toneMapped: false });
  // No signal yet is a small hollow ring, as in the legend and the flat view; never a filled dot.
  const hollowMat = new THREE.SpriteMaterial({ map: hollowMap, color: color(NO_SIGNAL), transparent: true, depthWrite: false, toneMapped: false });
  const noRay = () => {};

  // Bucket heat so a few hundred notes share a handful of materials.
  const bucket = (h) => Math.round(h * 20) / 20;
  function radius(n) {
    if (n.type === "root") return 3.2;
    if (n.type === "hub") return 6 + Math.min(6, Math.sqrt(n.leaves.length));
    const h = n.e.heat;
    return h == null ? 2 : 2.7 + h * 2.9;
  }
  function build(n) {
    const g = new THREE.Group();
    const r = radius(n);
    n.r = r;
    if (n.type === "hub") {
      // A sprite is clickable across its whole face, so the ring's empty middle still opens the hub.
      const ring = new THREE.Sprite(ringMat);
      ring.scale.setScalar(r * 2);
      g.add(ring);
      return g;
    }
    const h = n.type === "entry" ? n.e.heat : null;
    if (n.type === "entry" && h == null) {
      const hollow = new THREE.Sprite(hollowMat);
      hollow.scale.setScalar(r * 2.3);
      hollow.raycast = noRay; // the target below takes the click
      g.add(hollow);
    } else {
      const ball = new THREE.Mesh(sphere, solid(n.type === "root" ? NEUTRAL : heat.rgb(bucket(h))));
      ball.scale.setScalar(r);
      g.add(ball);
    }
    if (n.type === "entry") {
      // A generous invisible target: a 2-unit dot is hard to hit from across the map.
      const target = new THREE.Mesh(sphere, unseen);
      target.scale.setScalar(Math.max(r + 1.5, 4.5));
      g.add(target);
      if (h != null && h >= heat.HOT) {
        const t = (h - heat.HOT) / (1 - heat.HOT);
        const glow = new THREE.Sprite(once(`g${bucket(h)}`, () => new THREE.SpriteMaterial({
          map: glowMap, color: color(heat.rgb(bucket(h))), blending: THREE.AdditiveBlending, transparent: true, opacity: 0.7 + 0.3 * t, depthWrite: false, toneMapped: false,
        })));
        glow.scale.setScalar(r * (5.5 + 3 * t));
        glow.raycast = noRay; // the glow never steals a click meant for a neighbour
        g.add(glow);
      }
    }
    return g;
  }

  // One ring that sits on whatever is selected.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloMap, color: color([242, 241, 238]), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  halo.visible = false;
  halo.raycast = noRay;
  halo.renderOrder = 3;
  graph.scene().add(halo);

  // ---- names ----
  function makeLabel(node, text, tier, order, dotHeat) {
    const el = document.createElement("div");
    el.className = tier === 0 ? "g3l" : "g3l minor";
    if (dotHeat !== undefined) el.appendChild(heat.dot(opts.h, dotHeat));
    el.appendChild(document.createTextNode(text));
    layer.appendChild(el);
    return { el, node, tier, order, w: 0, h: 0, shown: false };
  }
  function buildLabels(root, hubs, leaves) {
    layer.textContent = "";
    labels = [makeLabel(root, "you", 0, -1)];
    hubs.forEach((hub, i) => labels.push(makeLabel(hub, `${truncate(hub.label, 28)} · ${hub.leaves.length}`, 0, i, hub.heat)));
    leaves.filter((n) => n.e.heat != null && n.e.heat >= heat.HOT)
      .sort((a, b) => b.e.heat - a.e.heat || (a.id < b.id ? -1 : 1)).slice(0, NAMED_NOTES)
      .forEach((n, i) => labels.push(makeLabel(n, truncate(n.e.testable, 34), 1, i)));
    labels.forEach((l) => { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight || 18; });
  }
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  /** Put each name under its node, hiding the ones that would land on a more important one. */
  function place(cam) {
    if (selected && selected.x !== undefined) {
      halo.visible = true;
      halo.position.set(selected.x, selected.y, selected.z);
      halo.scale.setScalar((selected.r || 4) * (selected.type === "hub" ? 2.9 : 3.6));
    } else halo.visible = false;
    if (!labelsOn || !vw) return;
    const focal = vh / 2 / Math.tan((cam.fov * Math.PI) / 360);
    // Tier first, then whatever was showing last frame, so names don't flicker as the map turns.
    labels.sort((a, b) => a.tier - b.tier || (b.shown ? 1 : 0) - (a.shown ? 1 : 0) || a.order - b.order);
    // Rings are obstacles for a note's name (it never lands on one), but not for the hubs' own names.
    const placed = [];
    const rings = [];
    for (const l of labels) {
      const n = l.node;
      if (l.tier !== 0 || n.type !== "hub" || n.x === undefined) continue;
      c.set(n.x, n.y, n.z).applyMatrix4(cam.matrixWorldInverse);
      if (c.z >= -1) continue;
      v.set(n.x, n.y, n.z).project(cam);
      const rp = (n.r * focal) / -c.z;
      rings.push({ x: ((v.x + 1) / 2) * vw - rp, y: ((1 - v.y) / 2) * vh - rp, w: rp * 2, h: rp * 2 });
    }
    for (const l of labels) {
      const n = l.node;
      let show = n.x !== undefined;
      let x = 0;
      let y = 0;
      if (show) {
        c.set(n.x, n.y, n.z).applyMatrix4(cam.matrixWorldInverse);
        v.set(n.x, n.y, n.z).project(cam);
        show = c.z < -1 && v.z < 1;
        if (show) {
          x = ((v.x + 1) / 2) * vw - l.w / 2;
          y = ((1 - v.y) / 2) * vh + ((n.r || 3) * focal) / -c.z + 5;
          show = x > 4 && y > 48 && x + l.w < vw - 4 && y + l.h < vh - 8
            && !(l.tier ? placed.concat(rings) : placed).some((p) => x < p.x + p.w + 6 && p.x < x + l.w + 6 && y < p.y + p.h + 2 && p.y < y + l.h + 2);
        }
      }
      if (show) {
        placed.push({ x, y, w: l.w, h: l.h });
        l.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      }
      if (show !== l.shown) { l.shown = show; l.el.style.opacity = show ? "1" : "0"; }
    }
  }

  // ---- data ----
  /** Rebuild the graph for a set of entries. Nodes that survive keep their positions. */
  function setData(entries, mode) {
    const list = entries.filter((e) => e.status !== "suppressed");
    const sig = `${mode}|${list.map((e) => `${e.id}:${e.heat}`).join(",")}`;
    resume();
    if (sig === signature) return;
    const old = byId;
    const regroup = mode !== group;
    signature = sig; group = mode;
    byId = {}; adj = {};
    if (selected && (selected.type !== "entry" || !list.some((e) => e.id === selected.id))) closePanel();
    emptyEl.hidden = list.length > 0;

    const root = { id: "__root__", type: "root", fx: 0, fy: 0, fz: 0, x: 0, y: 0, z: 0 };
    const nodes = [root];
    const links = [];
    const buckets = {};
    const order = [];
    list.forEach((e) => {
      const key = e[mode] || "(none)";
      if (!buckets[key]) { buckets[key] = []; order.push(key); }
      buckets[key].push(e);
    });
    order.sort((a, b) => buckets[b].length - buckets[a].length || (a < b ? -1 : 1));
    const restRoot = 40 + 4.2 * Math.sqrt(list.length) + 2.2 * order.length;
    const hubs = [];
    const leaves = [];
    let kept = 0;
    order.forEach((key, i) => {
      const kids = buckets[key];
      const prev = !regroup && old[`hub:${key}`];
      // New hubs start on a ring around "you", in a fixed order, so the same notes give the same map.
      const ang = i * 2.399963 + 0.6;
      const hub = { id: `hub:${key}`, type: "hub", key, label: key, leaves: [] };
      Object.assign(hub, prev ? { x: prev.x, y: prev.y, z: prev.z } : { x: Math.cos(ang) * restRoot, y: 0, z: Math.sin(ang) * restRoot });
      nodes.push(hub); hubs.push(hub); byId[hub.id] = hub;
      links.push({ source: root.id, target: hub.id, rest: restRoot, k: 0.5 });
      const restHub = 20 + 4.4 * Math.sqrt(kids.length);
      kids.forEach((e, j) => {
        const p = !regroup && old[e.id];
        const leaf = { id: e.id, type: "entry", e, hub };
        if (p) { leaf.x = p.x; leaf.y = p.y; leaf.z = p.z; kept++; }
        else {
          // New notes start in a ring around their hub, not at the origin.
          const a = j * 2.399963;
          leaf.x = hub.x + Math.cos(a) * restHub; leaf.y = hub.y + ((j % 5) - 2) * 3; leaf.z = hub.z + Math.sin(a) * restHub;
        }
        nodes.push(leaf); leaves.push(leaf); byId[e.id] = leaf; hub.leaves.push(leaf);
        links.push({ source: hub.id, target: e.id, rest: restHub, k: 0.6 });
      });
      hub.heat = heat.group(hub.leaves.map((n) => n.e.heat));
    });
    (opts.links || []).forEach((l) => {
      if (!byId[l[0]] || !byId[l[1]]) return;
      links.push({ source: l[0], target: l[1], rest: 26, k: 0.05, related: true });
      (adj[l[0]] = adj[l[0]] || {})[l[1]] = true;
      (adj[l[1]] = adj[l[1]] || {})[l[0]] = true;
    });

    if (regroup || kept < list.length * 0.6) {
      // A new layout: settle it out of sight, then show the finished map at the right size.
      wrap.classList.add("settling");
      moved = false;
      graph.warmupTicks(220).cooldownTicks(0);
      pending = { fit: true, ms: 0 };
    } else {
      // Mostly the same notes (a filter, a keystroke in search): a short visible settle, no blocking.
      graph.warmupTicks(0).cooldownTicks(90);
      pending = { fit: !moved, ms: 500 };
    }
    graph.graphData({ nodes, links });
    buildLabels(root, hubs, leaves);
  }
  /** The layout has stopped moving. Fires again on later prop changes, so it only acts when asked to. */
  function settled() {
    if (!pending) return;
    const p = pending;
    pending = null;
    if (p.fit && !moved) fit(p.ms);
    wrap.classList.remove("settling");
    spin();
  }

  function resize() {
    const w = wrap.clientWidth, hh = wrap.clientHeight;
    if (!w || !hh) return;
    if (sized === `${w}x${hh}`) return;
    sized = `${w}x${hh}`;
    graph.width(w).height(hh);
    offset();
    if (!moved && !pending && graph.graphData().nodes.length > 1) fit(0);
  }

  // ---- camera ----
  /**
   * Frame the whole disc from the camera's current height, at any angle of the rotation:
   * the widest radius against the horizontal field of view, the height against the vertical one.
   */
  function fit(ms) {
    const nodes = graph.graphData().nodes;
    const p = graph.cameraPosition();
    const len = Math.hypot(p.x, p.y, p.z) || 1;
    const sinE = Math.min(0.98, Math.abs(p.y) / len), cosE = Math.sqrt(1 - sinE * sinE);
    const vHalf = (camera.fov * Math.PI) / 360;
    const tanV = Math.tan(vHalf) * 0.9, tanH = Math.tan(vHalf) * camera.aspect * 0.95; // margins: names below, controls in the corners
    // A point on a ring of radius rho around the y axis, seen from height E, is widest on screen
    // where it is neither nearest nor furthest, and lowest where it is nearest.
    const wide = Math.sqrt(1 / (tanH * tanH) + cosE * cosE), tall = sinE / tanV + cosE;
    let dist = 80;
    nodes.forEach((n) => {
      const rho = Math.hypot(n.x || 0, n.z || 0) + (n.r || 0) + 3;
      dist = Math.max(dist, rho * wide, rho * tall + (Math.abs(n.y || 0) * cosE) / tanV);
    });
    const flat = Math.hypot(p.x, p.z);
    const dir = flat > 1 ? { x: p.x / flat, z: p.z / flat } : { x: 0, z: 1 };
    graph.cameraPosition({ x: dir.x * cosE * dist, y: sinE * dist, z: dir.z * cosE * dist }, { x: 0, y: 0, z: 0 }, reduced ? 0 : ms);
  }
  function zoom(factor) {
    moved = true;
    const p = graph.cameraPosition();
    const t = controls.target;
    graph.cameraPosition({ x: t.x + (p.x - t.x) / factor, y: t.y + (p.y - t.y) / factor, z: t.z + (p.z - t.z) / factor }, undefined, reduced ? 0 : 250);
  }
  /**
   * Nudge the picture inside the stage: up a little, because the near half of a tilted disc hangs
   * low, and left while the side panel covers the right, so the selection stays in view.
   */
  function offset() {
    if (!vw || !vh) return;
    const pw = panel.hidden ? 0 : panel.offsetWidth;
    camera.setViewOffset(vw, vh, pw && pw < vw * 0.7 ? (pw + 12) / 2 : 0, vh * 0.05, vw, vh);
  }

  // ---- selection and the shared side panel ----
  function closePanel() {
    const had = selected;
    selected = null;
    panel.hidden = true;
    panel.textContent = "";
    offset();
    // Put the camera back where it was before the selection flew it away, turning around "you" again.
    if (had && home) graph.cameraPosition(home.pos, { x: 0, y: 0, z: 0 }, reduced ? 0 : 600);
    home = null;
    spin();
  }
  function select(n) {
    if (!home) { const p = graph.cameraPosition(); home = { pos: { x: p.x, y: p.y, z: p.z } }; }
    selected = n;
    spin();
    const api = { close: closePanel, selectEntry: (id) => { if (byId[id]) select(byId[id]); } };
    if (n.type === "entry") {
      const near = Object.keys(adj[n.id] || {}).map((id) => byId[id]).filter(Boolean).map((m) => m.e);
      window.selfloreGraphPanel(opts, panel, { type: "entry", e: n.e, related: near }, api);
    } else {
      window.selfloreGraphPanel(opts, panel, { type: "hub", key: n.key, label: n.label, group, entries: n.leaves.map((l) => l.e) }, api);
    }
    offset();
    // Fly toward the node along the line from "you", stopping far enough back to see its neighbourhood.
    const p = graph.cameraPosition();
    const dx = p.x - n.x, dy = p.y - n.y, dz = p.z - n.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const back = Math.min(d, n.type === "hub" ? 300 : 170);
    graph.cameraPosition({ x: n.x + (dx / d) * back, y: n.y + (dy / d) * back, z: n.z + (dz / d) * back }, { x: n.x, y: n.y, z: n.z }, reduced ? 0 : 800);
  }

  /** Names on or off: off gives a picture with no project text in it. */
  function setLabels(on) {
    labelsOn = !!on;
    layer.style.display = labelsOn ? "" : "none";
  }
  function pause() { if (!paused) { paused = true; graph.pauseAnimation(); } }
  function resume() { if (paused) { paused = false; graph.resumeAnimation(); spin(); } }

  if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap); else window.addEventListener("resize", resize);
  ready = true;
  resize();
  spin();

  return {
    setData, resize, closePanel, hasPanel: () => !panel.hidden, zoom, setLabels, pause, resume,
    fit: () => { moved = false; fit(500); },
    /** Open a note by id, or the hub with this key, if it is on the map. */
    focus: (id) => { const n = byId[id] || byId[`hub:${id}`]; if (n) select(n); return !!n; },
  };
};
