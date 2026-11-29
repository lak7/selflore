// The notes page's 3D heat map. Bundled by scripts/bundle-graph3d.mjs into dist/vendor/graph3d.js
// (three.js + 3d-force-graph, one self-contained file: the page loads nothing from the internet).
// It defines window.selfloreGraph3d(opts) with the same shape as the flat graph in
// src/lib/notes-graph.ts, and reuses that file's heat scale (selfloreHeat) and side panel
// (selfloreGraphPanel), which are already on the page when this loads.
import ForceGraph3D from "3d-force-graph";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import SpriteText from "three-spritetext";

const BACKDROP = "#07090d";
const NEUTRAL = [104, 112, 128]; // no signal yet: grey, and dim, so it can't be read as cool
const LINK = "rgba(190, 200, 220, 0.16)";
const HUB_INTENSITY = 0.95; // a hub shows its colour but never flares: the glow belongs to the notes
const LABEL = "#949db0"; // dim enough that the bloom pass leaves the text sharp
const LINK_RELATED = "rgba(190, 200, 220, 0.07)";

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function truncate(s, n) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

window.selfloreGraph3d = function selfloreGraph3d(opts) {
  const heat = window.selfloreHeat;
  const { wrap, panel, emptyEl } = { wrap: opts.wrap, panel: opts.panel, emptyEl: opts.empty };
  const reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  let group = "project";
  let signature = "";
  let byId = {};
  let adj = {};
  let selected = null;
  let labels = true;
  let touched = false; // the user moved the camera: stop auto-rotating and auto-fitting
  let fitted = false;
  let paused = false;

  const graph = new ForceGraph3D(wrap, { controlType: "orbit" })
    .backgroundColor(BACKDROP)
    .showNavInfo(false)
    .enableNodeDrag(false)
    .nodeRelSize(4)
    .linkColor((l) => (l.related ? LINK_RELATED : LINK))
    .linkWidth(0)
    .linkOpacity(1)
    .warmupTicks(70)
    .cooldownTicks(220)
    .nodeLabel((n) => (labels && n.type === "entry" ? `<div class="g3tip">${escapeHtml(truncate(n.e.testable, 110))}</div>` : ""))
    .nodeThreeObject(build)
    .onNodeClick((n) => { if (n.type !== "root") select(n); })
    .onNodeHover((n) => { wrap.style.cursor = n && n.type !== "root" ? "pointer" : "grab"; })
    .onBackgroundClick(() => closePanel())
    .onEngineStop(() => { if (!fitted && !touched) { fitted = true; fit(); } });

  // The backdrop is set on the scene, not as the renderer's clear colour: a clear colour goes
  // through the colour conversion twice once a post-processing pass is in the chain, and comes out grey.
  graph.scene().background = new THREE.Color(BACKDROP);

  // Hubs push each other apart so their labels have room; notes stay close to their hub.
  graph.d3Force("charge").strength((n) => (n.type === "root" ? -120 : n.type === "hub" ? -95 : -42)).distanceMax(170);
  graph.d3Force("link").distance((l) => l.rest).strength((l) => l.k);

  // Glow: colours brighter than 1 survive into the bloom pass, so only the hot notes flare.
  const bloom = new UnrealBloomPass(new THREE.Vector2(wrap.clientWidth || 800, wrap.clientHeight || 600), 0.85, 0.6, 0.25);
  graph.postProcessingComposer().addPass(bloom);

  const controls = graph.controls();
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.55;
  controls.enableDamping = true;
  controls.addEventListener("start", () => { touched = true; controls.autoRotate = false; });
  // A plain wheel scrolls the page; pinch or ⌘/alt + wheel zooms. Same rule as the flat graph.
  wrap.addEventListener("wheel", (ev) => { if (!(ev.ctrlKey || ev.metaKey || ev.altKey)) ev.stopPropagation(); else { touched = true; controls.autoRotate = false; } }, { capture: true });

  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const materials = {};
  function material(rgb, intensity, opacity) {
    const key = `${rgb.join(",")}|${intensity.toFixed(2)}|${opacity}`;
    if (!materials[key]) {
      const color = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace).multiplyScalar(intensity);
      materials[key] = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: opacity < 1, opacity });
    }
    return materials[key];
  }
  // Bucket heat so a few hundred notes share a handful of materials.
  function look(h) {
    if (h == null) return { rgb: NEUTRAL, intensity: 0.55, opacity: 0.6 };
    const b = Math.round(h * 20) / 20;
    // Settled notes are lit too, so blue reads as a colour and not as "dim"; only the hot end flares.
    return { rgb: heat.rgb(b), intensity: 0.85 + 0.45 * (1 - b) * (1 - b) + 1.15 * b * b, opacity: 1 };
  }
  function radius(n) {
    if (n.type === "root") return 6;
    if (n.type === "hub") return 5 + Math.min(6, Math.sqrt(n.leaves.length));
    const h = n.e.heat;
    return h == null ? 2.3 : 3.4 + h * 2.2;
  }
  /** Set a label's height in screen pixels (sprites that ignore distance are sized as if one unit from the camera). */
  function sizeLabel(text) {
    const unit = (2 * Math.tan((graph.camera().fov * Math.PI) / 360)) / (wrap.clientHeight || 600);
    const h = text.userData.px * unit;
    text.padding = h * 0.28;
    text.borderRadius = h * 0.35;
    text.textHeight = h;
  }
  function build(n) {
    const g = new THREE.Group();
    const r = radius(n);
    const l = n.type === "root" ? { rgb: [235, 238, 245], intensity: 1.1, opacity: 1 } : look(n.type === "hub" ? n.heat : n.e.heat);
    const ball = new THREE.Mesh(sphere, material(l.rgb, n.type === "hub" ? HUB_INTENSITY : l.intensity, l.opacity));
    ball.scale.setScalar(r);
    g.add(ball);
    if (n.type !== "entry") {
      const text = new SpriteText(n.type === "hub" ? `${truncate(n.label, 28)} · ${n.leaves.length}` : "you", 1, LABEL);
      text.fontFace = "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      text.fontWeight = "600";
      text.backgroundColor = "rgba(7, 9, 13, 0.6)";
      // Labels keep one size on screen however far the camera is, and hang just under their ball.
      text.material.sizeAttenuation = false;
      text.material.depthWrite = false;
      text.material.depthTest = false;
      text.renderOrder = 2;
      text.center.set(0.5, 1);
      text.position.set(0, -(r + 2.5), 0);
      text.visible = labels;
      text.userData.label = true;
      text.userData.px = n.type === "hub" ? 12.5 : 11;
      sizeLabel(text);
      g.add(text);
    }
    n.r = r;
    return g;
  }

  function tallyHubs(hubs) {
    hubs.forEach((hub) => { hub.heat = heat.group(hub.leaves.map((n) => n.e.heat)); });
  }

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

    const root = { id: "__root__", type: "root", fx: 0, fy: 0, fz: 0 };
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
    const restRoot = 34 + 3.4 * Math.sqrt(list.length);
    const hubs = [];
    let kept = 0;
    order.forEach((key) => {
      const kids = buckets[key];
      const prev = !regroup && old[`hub:${key}`];
      const hub = { id: `hub:${key}`, type: "hub", key, label: key, leaves: [] };
      if (prev) { hub.x = prev.x; hub.y = prev.y; hub.z = prev.z; }
      nodes.push(hub); hubs.push(hub); byId[hub.id] = hub;
      links.push({ source: root.id, target: hub.id, rest: restRoot, k: 0.5 });
      const restHub = 22 + 5 * Math.sqrt(kids.length);
      kids.forEach((e) => {
        const p = !regroup && old[e.id];
        const leaf = { id: e.id, type: "entry", e, hub };
        if (p) { leaf.x = p.x; leaf.y = p.y; leaf.z = p.z; kept++; }
        nodes.push(leaf); byId[e.id] = leaf; hub.leaves.push(leaf);
        links.push({ source: hub.id, target: e.id, rest: restHub, k: 0.6 });
      });
    });
    (opts.links || []).forEach((l) => {
      if (!byId[l[0]] || !byId[l[1]]) return;
      links.push({ source: l[0], target: l[1], rest: 26, k: 0.05, related: true });
      (adj[l[0]] = adj[l[0]] || {})[l[1]] = true;
      (adj[l[1]] = adj[l[1]] || {})[l[0]] = true;
    });
    tallyHubs(hubs);
    // Mostly new nodes: let the camera fit again once the layout settles.
    if (kept < list.length * 0.6) fitted = false;
    graph.graphData({ nodes, links });
  }

  function resize() {
    const w = wrap.clientWidth, hh = wrap.clientHeight;
    if (!w || !hh) return;
    graph.width(w).height(hh);
    bloom.setSize(w, hh);
    graph.scene().traverse((o) => { if (o.userData && o.userData.label) sizeLabel(o); });
  }

  // ---- selection and the shared side panel ----
  function mark(n, on) {
    const obj = n && n.__threeObj;
    if (obj && obj.children[0]) obj.children[0].scale.setScalar(n.r * (on ? 1.35 : 1));
  }
  function closePanel() {
    mark(selected, false);
    selected = null;
    panel.hidden = true;
    panel.textContent = "";
  }
  function select(n) {
    mark(selected, false);
    selected = n;
    mark(n, true);
    touched = true; controls.autoRotate = false;
    const api = { close: closePanel, selectEntry: (id) => { if (byId[id]) select(byId[id]); } };
    if (n.type === "entry") {
      const near = Object.keys(adj[n.id] || {}).map((id) => byId[id]).filter(Boolean).map((m) => m.e);
      window.selfloreGraphPanel(opts, panel, { type: "entry", e: n.e, related: near }, api);
    } else {
      window.selfloreGraphPanel(opts, panel, { type: "hub", key: n.key, label: n.label, group, entries: n.leaves.map((l) => l.e) }, api);
    }
    // Fly to the node, stopping far enough back to see its neighbourhood.
    const d = Math.hypot(n.x, n.y, n.z) || 1;
    const back = n.type === "hub" ? 300 : 170;
    const k = 1 + back / d;
    graph.cameraPosition({ x: n.x * k, y: n.y * k, z: n.z * k }, { x: n.x, y: n.y, z: n.z }, reduced ? 0 : 900);
  }

  function zoom(factor) {
    touched = true; controls.autoRotate = false;
    const p = graph.cameraPosition();
    const t = controls.target;
    graph.cameraPosition({ x: t.x + (p.x - t.x) / factor, y: t.y + (p.y - t.y) / factor, z: t.z + (p.z - t.z) / factor }, undefined, reduced ? 0 : 250);
  }
  /** Frame the whole graph from wherever the camera is looking now. Tighter than zoomToFit, which frames the bounding box's far corners. */
  function fit() {
    const nodes = graph.graphData().nodes;
    let reach = 60;
    nodes.forEach((n) => { reach = Math.max(reach, Math.hypot(n.x || 0, n.y || 0, n.z || 0) + (n.r || 0)); });
    const cam = graph.camera();
    const half = (cam.fov * Math.PI) / 360;
    // Fit the sphere of nodes in the shorter side of the view, with room for the labels under the outer hubs.
    const dist = (reach * 1.1) / Math.tan(Math.min(half, Math.atan(Math.tan(half) * cam.aspect)));
    const p = graph.cameraPosition();
    const len = Math.hypot(p.x, p.y, p.z) || 1;
    graph.cameraPosition({ x: (p.x / len) * dist, y: (p.y / len) * dist, z: (p.z / len) * dist }, { x: 0, y: 0, z: 0 }, reduced ? 0 : 700);
  }

  /** Hub labels and hover text on or off: off gives a picture with no project text in it. */
  function setLabels(on) {
    labels = !!on;
    graph.scene().traverse((o) => { if (o.userData && o.userData.label) o.visible = labels; });
  }

  function pause() { if (!paused) { paused = true; graph.pauseAnimation(); } }
  function resume() { if (paused) { paused = false; graph.resumeAnimation(); } }

  if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap); else window.addEventListener("resize", resize);
  resize();

  return { setData, resize, closePanel, hasPanel: () => !panel.hidden, zoom, fit, setLabels, pause, resume };
};
