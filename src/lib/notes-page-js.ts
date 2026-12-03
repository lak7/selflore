// The notes page's script. Plain ES2017 with no template literals, so it embeds cleanly in the
// page. All note text reaches the DOM through textContent. It runs after GRAPH_JS, which defines
// selfloreHeat, selfloreGraphPanel and selfloreGraph.
export const PAGE_JS = String.raw`
(function () {
  var DATA = JSON.parse(document.getElementById("selflore-data").textContent);
  var NOW = new Date();
  var HEAT = selfloreHeat;
  var STATUS_LABEL = { untested: "Untested", tested: "Tested", suppressed: "Suppressed", retest: "To revisit" };
  var LEVEL_LABEL = { detail: "Detail", design: "Design" };
  var KIND_LABEL = { bug: "Bug", decision: "Decision", concept: "Concept", pattern: "Pattern" };
  var GRADE_LABEL = { got: "Got it", partial: "Partial", missed: "Missed" };
  var VIEWS = ["graph", "list", "stats"];
  var GROUPS = ["project", "skill", "kind"];
  var FILTER_KEYS = ["project", "level", "skill", "kind", "status"];
  var TICK = String.fromCharCode(96);
  var ICONS = {
    x: "M4 4l8 8M12 4l-8 8", left: "M10 3L5 8l5 5", right: "M6 3l5 5-5 5", down: "M3.5 6l4.5 4.5L12.5 6",
  };

  function $(id) { return document.getElementById(id); }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function parse(s) { var p = s.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function monday(s) { var d = parse(s); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d); }
  function addDays(s, n) { var d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function fmt(s, opts) { return parse(s).toLocaleDateString(undefined, Object.assign({ timeZone: "UTC" }, opts)); }
  function shortDate(s) { return fmt(s, { month: "short", day: "numeric" }); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "class") el.className = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return el;
  }
  // Icons are fixed strings from the table above, never note text, so parsing them as markup is safe.
  function icon(name) {
    var t = document.createElement("template");
    t.innerHTML = '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>';
    return t.content.firstChild;
  }
  /** Fill an element with text, turning backtick-quoted parts into inline code. Text nodes only. */
  function rich(el, text) {
    String(text).split(TICK).forEach(function (part, i) {
      if (!part) return;
      el.appendChild(i % 2 ? h("code", { text: part }) : document.createTextNode(part));
    });
    return el;
  }
  function facts(el, parts) {
    el.textContent = "";
    parts.filter(Boolean).forEach(function (p, i) {
      if (i) el.appendChild(document.createTextNode(" · "));
      el.appendChild(h("b", { text: String(p[0]) }));
      el.appendChild(document.createTextNode(" " + p[1]));
    });
    return el;
  }

  // ---- state: what is shown, kept in the URL so a reload or a shared link lands in the same place ----
  var init = DATA.initial || {};
  var state = { week: DATA.week_start, all: true, project: null, level: null, skill: null, kind: null, status: null, q: "", view: "graph", group: "project", filters: false, sort: "new" };
  function readHash(first) {
    state.all = true; state.week = DATA.week_start; state.view = "graph"; state.group = "project";
    FILTER_KEYS.forEach(function (k) { state[k] = null; });
    if (first && init.project) state.project = init.project;
    (location.hash.slice(1) || "").split("&").forEach(function (kv) {
      var i = kv.indexOf("="), k, v;
      try { k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)); v = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1)); } catch (e) { return; }
      if (k === "week" && /^\d{4}-\d{2}-\d{2}$/.test(v)) { state.week = monday(v); state.all = false; }
      else if (k === "view" && VIEWS.indexOf(v) >= 0) state.view = v;
      else if (k === "group" && GROUPS.indexOf(v) >= 0) state.group = v;
      else if (FILTER_KEYS.indexOf(k) >= 0 && v) state[k] = v;
    });
  }
  function syncHash() {
    var parts = [];
    if (!state.all) parts.push("week=" + state.week);
    if (state.view !== "graph") parts.push("view=" + state.view);
    if (state.view === "graph" && state.group !== "project") parts.push("group=" + state.group);
    FILTER_KEYS.forEach(function (k) { if (state[k]) parts.push(k + "=" + encodeURIComponent(state[k])); });
    // Keep the query string: it carries the token the in-page test needs after a reload.
    history.replaceState(null, "", location.pathname + location.search + (parts.length ? "#" + parts.join("&") : ""));
  }
  readHash(true);
  var earliest = DATA.entries.reduce(function (m, e) { var w = monday(e.date); return w < m ? w : m; }, DATA.week_start);

  function inScope(e) { return state.all || monday(e.date) === state.week; }
  // "skill" is the filter key for a topic; a note matches on any of its topics.
  function topicsOf(e) { return e.topics && e.topics.length ? e.topics : (e.skill ? [e.skill] : []); }
  function valuesOf(e, key) { return key === "skill" ? topicsOf(e) : (e[key] ? [e[key]] : []); }
  function matches(e, skip) {
    if (skip !== "project" && state.project && e.project !== state.project) return false;
    if (skip !== "level" && state.level && e.level !== state.level) return false;
    if (skip !== "skill" && state.skill && topicsOf(e).indexOf(state.skill) < 0) return false;
    if (skip !== "kind" && state.kind && e.kind !== state.kind) return false;
    if (skip !== "status" && state.status && e.status !== state.status) return false;
    if (state.q && !hasText(e, state.q)) return false;
    return true;
  }
  function hasText(e, q) {
    return (e.testable + " " + e.paths.join(" ") + " " + e.project + " " + topicsOf(e).join(" ")).toLowerCase().indexOf(q.toLowerCase()) >= 0;
  }
  function valueLabel(key, v) {
    return key === "level" ? LEVEL_LABEL[v] || v : key === "kind" ? KIND_LABEL[v] || v : key === "status" ? STATUS_LABEL[v] || v : v;
  }
  function isStuck(e) { return e.status !== "suppressed" && e.heat != null && e.heat >= HEAT.HOT; }

  // ---- header: the facts, the active filters, the range ----
  function renderHead(scope, shown) {
    each("#viewseg button", function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-view") === state.view)); });
    var el = $("facts");
    if (!scope.length) el.textContent = DATA.entries.length ? "No notes in this week" : "No notes yet";
    else facts(el, [
      [shown.length === scope.length ? scope.length : shown.length + " of " + scope.length, scope.length === 1 ? "note" : "notes"],
      shown.some(isStuck) ? [shown.filter(isStuck).length, "where you get stuck"] : null,
      shown.some(function (e) { return e.status === "retest"; }) ? [shown.filter(function (e) { return e.status === "retest"; }).length, "to revisit"] : null,
    ]);

    var act = $("active"); act.textContent = "";
    function removable(text, off) {
      act.appendChild(h("button", { class: "chip", title: "Remove this filter", "aria-label": "Remove filter: " + text, onclick: off }, text, icon("x")));
    }
    FILTER_KEYS.forEach(function (k) { if (state[k]) removable(valueLabel(k, state[k]), function () { state[k] = null; render(); }); });
    if (state.q) removable("“" + state.q + "”", function () { state.q = ""; search.value = ""; render(); });

    each("#rangeseg button", function (b) { b.setAttribute("aria-pressed", String((b.getAttribute("data-range") === "all") === state.all)); });
    $("prev").hidden = $("next").hidden = $("weeklabel").hidden = state.all;
    $("weeklabel").textContent = state.week === DATA.week_start ? "This week" : "Week of " + shortDate(state.week);
    $("prev").disabled = state.week <= earliest;
    $("next").disabled = state.week >= DATA.week_start;
  }

  // ---- Notes: filters ----
  function counts(key, scope) {
    var values = {};
    scope.filter(function (e) { return matches(e, key); }).forEach(function (e) { valuesOf(e, key).forEach(function (v) { values[v] = (values[v] || 0) + 1; }); });
    if (state[key] && !values[state[key]]) values[state[key]] = 0;
    return values;
  }
  function chip(key, v, n) {
    return h("button", { class: "chip", "aria-pressed": String(state[key] === v), onclick: function () { state[key] = state[key] === v ? null : v; render(); } },
      valueLabel(key, v), h("span", { class: "n", text: String(n) }));
  }
  var topicInput = h("input", { class: "search", type: "search", placeholder: "Find a topic", "aria-label": "Find a topic", autocomplete: "off" });
  var topicVals = h("span", { class: "vals" });
  var topicCounts = {};
  // Topics are open-ended: show the most used, and let typing find the rest.
  function renderTopics() {
    topicVals.textContent = "";
    var q = topicInput.value.trim().toLowerCase();
    var keys = Object.keys(topicCounts).sort(function (a, b) { return topicCounts[b] - topicCounts[a] || (a < b ? -1 : 1); });
    var pick = q ? keys.filter(function (k) { return k.toLowerCase().indexOf(q) >= 0; }).slice(0, 12) : keys.slice(0, 8);
    if (state.skill && pick.indexOf(state.skill) < 0) pick.unshift(state.skill);
    pick.forEach(function (k) { topicVals.appendChild(chip("skill", k, topicCounts[k])); });
    if (!pick.length) topicVals.appendChild(h("span", { class: "k", text: "No topic matches." }));
    else if (!q && keys.length > pick.length) topicVals.appendChild(h("span", { class: "k", text: (keys.length - pick.length) + " more" }));
  }
  topicInput.addEventListener("input", renderTopics);
  function renderFilters(scope) {
    var active = FILTER_KEYS.filter(function (k) { return state[k]; }).length;
    var fb = $("filterbtn");
    fb.textContent = "Filters" + (active ? " · " + active : "");
    fb.setAttribute("aria-expanded", String(state.filters));
    each("#sortseg button", function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-sort") === state.sort)); });
    var el = $("filters"); el.hidden = !state.filters; el.textContent = "";
    if (state.filters) {
      [["project", "Project"], ["skill", "Topic"], ["kind", "Kind"], ["status", "Status"], ["level", "Level"]].forEach(function (row) {
        var key = row[0], values = counts(key, scope), keys = Object.keys(values).sort();
        if (keys.length < 2 && !state[key]) return;
        el.appendChild(h("span", { class: "k", text: row[1] }));
        if (key === "skill") {
          topicCounts = values;
          renderTopics();
          el.appendChild(h("div", { class: "vals" }, topicInput, topicVals));
          return;
        }
        var vals = h("div", { class: "vals" });
        keys.forEach(function (v) { vals.appendChild(chip(key, v, values[v])); });
        el.appendChild(vals);
      });
    }
    // A project, a topic or a search is a selection: offer a short test on just that.
    var sel = $("selrow"); sel.textContent = "";
    var cluster = clusterScope();
    if (cluster && DATA.server) {
      var n = clusterCount(cluster);
      sel.appendChild(h("div", { class: "selrow" },
        n ? h("button", { class: "btn primary", text: "Test me · " + plural(n, "question", "questions"), onclick: function () { startTest(cluster); } }) : null,
        h("span", { text: n ? "A short test on " + scopeText(cluster) + ": what you missed last time first, then " + (cluster.q ? "the notes this search shows." : "what you haven't been asked.")
                              : "Nothing to test in " + scopeText(cluster) + " right now." })));
    }
  }

  // What "Test these notes" covers: a project, a topic, a search of 3+ characters, or any mix.
  function clusterScope() {
    var q = state.q.trim();
    if (!state.project && !state.skill && q.length < 3) return null;
    var s = {};
    if (state.project) s.project = state.project;
    if (state.skill) s.skill = state.skill;
    if (q.length >= 3) s.q = q;
    return s;
  }
  function scopeText(s) { return [s.project, s.skill, s.q ? "“" + s.q + "”" : null].filter(Boolean).join(" · "); }
  // The notes a scope would test, hottest first. A search tests what it shows, even notes already passed.
  function scopeEntries(s) {
    return DATA.entries.filter(function (e) {
      if (e.status === "suppressed") return false;
      if (s.project && e.project !== s.project) return false;
      if (s.skill && topicsOf(e).indexOf(s.skill) < 0) return false;
      if (s.q) return hasText(e, s.q);
      return e.status === "untested" || e.status === "retest";
    }).sort(function (a, b) { return (b.heat == null ? 0.5 : b.heat) - (a.heat == null ? 0.5 : a.heat); });
  }
  // Mirrors the server's cluster pool: untested plus anything to revisit, capped at a test's length.
  function clusterCount(s) {
    return Math.min(s.q ? 5 : 10, scopeEntries(s).length);
  }

  // ---- Notes: one row per note, opened in place ----
  function codeBlock(e) {
    var pre = h("pre");
    e.snippet.split("\n").forEach(function (line) { pre.appendChild(h("span", { class: "ln", text: line || " " })); });
    var copy = h("button", { class: "copy", text: "Copy", onclick: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(e.snippet) : Promise.reject()).then(
        function () { copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy"; }, 1200); },
        function () { copy.textContent = "Select and copy"; });
    } });
    var lines = e.snippet.split("\n").length;
    var info = [e.snippetLang, plural(lines, "line", "lines"), e.commit ? "@ " + e.commit : ""].filter(Boolean).join(" · ");
    return h("div", { class: "code" }, h("div", { class: "codebar" }, h("span", { text: info }), copy), pre);
  }
  function paras(box, text) {
    text.split(/\n\s*\n/).forEach(function (p) { if (p.trim()) box.appendChild(rich(h("p"), p.replace(/\s*\n\s*/g, " ").trim())); });
    return box;
  }
  // What is worth saying about a note in one line. Heat is in the dot; the words only name the ends.
  function metaText(e) {
    var band = HEAT.band(e.heat);
    return [
      e.project, topicsOf(e).join(", "), shortDate(e.date),
      band === "stuck" ? "Stuck here" : band === "warm" ? "Warm" : null,
      e.status === "retest" ? "To revisit" : e.status === "tested" ? "Tested" : e.status === "suppressed" ? "Hidden from tests" : null,
    ].filter(Boolean).join(" · ");
  }
  function noteRow(e, opt) {
    opt = opt || {};
    var d = h("details", { class: "note" + (e.status === "suppressed" ? " suppressed" : ""), id: opt.bare ? null : e.id });
    if (opt.open) d.open = true;
    d.appendChild(h("summary", null,
      HEAT.dot(h, e.status === "suppressed" ? null : e.heat),
      rich(h("span", { class: "q" }), e.testable),
      h("span", { class: "side" }, h("span", { class: "p", text: e.project }), h("span", { class: "d", text: shortDate(e.date) })),
      h("span", { class: "chev" }, icon("down")),
      h("span", { class: "meta", text: metaText(e) })));
    var body = paras(h("div", { class: "body" }), e.prose);
    if (e.snippet) body.appendChild(codeBlock(e));
    var files = h("div", { class: "files" }, h("span", { text: [KIND_LABEL[e.kind] || e.kind, LEVEL_LABEL[e.level] || e.level].join(" · ") }));
    e.paths.forEach(function (p) { files.appendChild(h("code", { text: p })); });
    if (e.last_grade) files.appendChild(h("span", { text: "Last answer: " + GRADE_LABEL[e.last_grade] + (e.attempts > 1 ? " (" + e.attempts + " answers)" : "") }));
    body.appendChild(files);
    // Why the dot is the colour it is, in plain words.
    var why = h("ul", { class: "why" });
    if (e.heat == null) why.appendChild(h("li", null, HEAT.dot(h, null), "No signal yet: nothing here has been asked about, tested or fought with."));
    else (e.heat_why || []).forEach(function (w) { why.appendChild(h("li", null, HEAT.dot(h, e.heat), w.charAt(0).toUpperCase() + w.slice(1))); });
    if (why.firstChild) body.appendChild(why);
    d.appendChild(body);
    return d;
  }

  var OPEN_ROWS = 8, GROUP_ROWS = 15, OPEN_ALL = 60;
  var groupOpen = {}, groupAll = {}, wanted = null;
  function renderList(shown) {
    var list = $("list"); list.textContent = "";
    if (DATA.entries.length === 0) {
      list.appendChild(h("div", { class: "empty" }, h("strong", { text: "Nothing captured yet" }), "Work normally in Claude Code. Notes land here as the work happens."));
      return;
    }
    if (shown.length === 0) {
      var filtered = FILTER_KEYS.some(function (k) { return state[k]; }) || state.q;
      list.appendChild(h("div", { class: "empty" },
        h("strong", { text: filtered ? "No notes match these filters" : "Nothing captured this week" }),
        filtered ? "Remove a filter, or clear them all." : "Try another week, or switch to All time.",
        h("div", null, filtered
          ? h("button", { class: "chip", text: "Clear filters", onclick: function () { FILTER_KEYS.forEach(function (k) { state[k] = null; }); state.q = ""; search.value = ""; render(); } })
          : h("button", { class: "chip", text: "Show all time", onclick: function () { state.all = true; render(); } }))));
      return;
    }
    var groups = {}, order = [];
    function add(key, label, e) { if (!groups[key]) { groups[key] = { label: label, items: [] }; order.push(key); } groups[key].items.push(e); }
    if (state.sort === "stuck") {
      // Grouped by how stuck: the same bands as the map.
      var rank = {}; HEAT.BANDS.forEach(function (b, i) { rank[b[0]] = i; });
      shown.slice().sort(function (a, b) {
        var ba = rank[HEAT.band(a.heat)], bb = rank[HEAT.band(b.heat)];
        return ba - bb || (b.heat || 0) - (a.heat || 0) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || (a.id < b.id ? -1 : 1);
      }).forEach(function (e) { var b = HEAT.BANDS[rank[HEAT.band(e.heat)]]; add(b[0], b[1], e); });
    } else {
      shown.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? -1 : 1); }).forEach(function (e) {
        var w = monday(e.date);
        add(w, w === DATA.week_start ? "This week" : w === addDays(DATA.week_start, -7) ? "Last week" : "Week of " + shortDate(w), e);
      });
    }
    // A few hundred notes is a long page, so groups fold. The first ones start open (enough to fill
    // a screen), a search or a short result opens everything, and a long group shows its first rows.
    var narrowed = state.q || ((!state.all || FILTER_KEYS.some(function (k) { return state[k]; })) && shown.length <= OPEN_ALL);
    var seen = 0;
    order.forEach(function (key) {
      var g = groups[key], id = state.sort + ":" + key;
      if (wanted && g.items.some(function (e) { return e.id === wanted; })) groupOpen[id] = groupAll[id] = true;
      var open = id in groupOpen ? groupOpen[id] : narrowed || seen < OPEN_ROWS;
      seen += g.items.length;
      var head = h("summary", null, h("span", { class: "chev" }, icon("down")), h("h2", { text: g.label }), h("span", { class: "c", text: String(g.items.length) }));
      var sec = h("details", { class: "group" }, head);
      var built = false;
      function build() {
        if (built) return;
        built = true;
        var limit = groupAll[id] || g.items.length <= GROUP_ROWS + 3 ? g.items.length : GROUP_ROWS;
        g.items.slice(0, limit).forEach(function (e) { sec.appendChild(noteRow(e)); });
        if (limit === g.items.length) return;
        var rest = h("div", { class: "rest" }, h("button", { class: "more", text: "Show " + (g.items.length - limit) + " more", onclick: function () {
          groupAll[id] = true;
          g.items.slice(limit).forEach(function (e) { sec.insertBefore(noteRow(e), rest); });
          sec.removeChild(rest);
        } }));
        sec.appendChild(rest);
      }
      if (open) { sec.open = true; build(); }
      // The click comes before the browser flips "open": remember what the user chose, and fill on first open.
      head.addEventListener("click", function () { groupOpen[id] = !sec.open; if (!sec.open) build(); });
      list.appendChild(sec);
    });
    wanted = null;
  }
  // Jump to one note in the list, unfolding whatever hides it.
  function showNote(id) {
    wanted = id; state.view = "list"; render();
    var c = $(id);
    if (c) { c.open = true; c.scrollIntoView({ block: "center" }); }
  }

  // ---- "Where you get stuck": read from what you did, not from tests you were made to take ----
  function areaRow(a, onclick) {
    var name = h("span", { class: "aname" }, a.topic, h("span", { text: " · " + a.project }));
    return h("button", { class: "area", onclick: onclick },
      HEAT.dot(h, a.heat), name,
      h("span", { class: "awhy", text: a.hot_notes + " of " + plural(a.notes, "note", "notes") + ": " + a.why.join("; ") }));
  }
  function showArea(a) { state.project = a.project; state.skill = a.topic; state.q = ""; search.value = ""; state.all = true; state.view = "list"; render(); window.scrollTo(0, 0); }
  // The areas are worked out over all time; the project and topic filters narrow them.
  function hotAreas() { return (DATA.hot || []).filter(function (a) { return (!state.project || a.project === state.project) && (!state.skill || a.topic === state.skill); }); }
  function hottestNote(a) {
    return DATA.entries.filter(function (e) { return e.project === a.project && e.skill === a.topic && e.status !== "suppressed" && e.heat != null; })
      .sort(function (x, y) { return y.heat - x.heat || (x.id < y.id ? -1 : 1); })[0];
  }
  var NOTHING_STUCK = "Nothing stands out yet. An area shows up here when you ask about it again, a test keeps failing in its files, or you miss a question on it.";
  function renderRail() {
    var el = $("rail"); el.textContent = "";
    var hot = hotAreas();
    el.appendChild(h("h2", { text: "Where you get stuck" }));
    if (!hot.length) { el.appendChild(h("p", { class: "quietnote", text: NOTHING_STUCK })); return; }
    el.appendChild(h("p", { class: "sub", text: (state.all ? "" : "Over all time. ") + "Read from what you did: asking again, tests that kept failing, missed answers." }));
    hot.slice(0, 5).forEach(function (a) {
      el.appendChild(areaRow(a, function () {
        // Fly to the hottest note of the area; if it isn't on the map right now, show the area's notes instead.
        var top = hottestNote(a), g = activeGraph();
        if (!top || !g || !g.focus(top.id)) showArea(a);
      }));
    });
    if (hot.length > 5) el.appendChild(h("button", { class: "more", text: "All " + hot.length + " areas", onclick: function () { state.view = "stats"; render(); window.scrollTo(0, 0); } }));
  }

  // ---- Stats: what was captured, how well it is known, and what was done with it ----
  // A percentage needs a few answers behind it before it means anything.
  var MIN_ANSWERS = 5, MIN_ROW = 3, WEEKS = 12, TOP = 6, PLOT = 104;
  function pctText(pass, total) { return total ? Math.round((pass / total) * 100) + "%" : "–"; }
  function passed(list) { return list.filter(function (r) { return r.grade === "got"; }).length; }

  // One small tooltip for every mark on the page that has more to say than fits on it.
  var tipEl = h("div", { class: "tip", role: "tooltip" });
  tipEl.hidden = true;
  document.body.appendChild(tipEl);
  function tip(el, text, anchor) {
    function show() {
      var r = (anchor || el).getBoundingClientRect();
      tipEl.textContent = text; tipEl.hidden = false;
      var half = tipEl.offsetWidth / 2;
      var x = Math.max(half + 8, Math.min(document.documentElement.clientWidth - half - 8, r.left + r.width / 2));
      tipEl.style.left = (x + window.pageXOffset) + "px";
      tipEl.style.top = (r.top + window.pageYOffset - 6) + "px";
    }
    function hide() { tipEl.hidden = true; }
    el.addEventListener("mouseenter", show); el.addEventListener("focus", show);
    el.addEventListener("mouseleave", hide); el.addEventListener("blur", hide);
    return el;
  }

  // One column per week. items: { label, value, part, cap, text, on, onclick }.
  // "part" is the share of the column drawn solid (right answers); the rest is an outline.
  function columns(items, name) {
    var max = items.reduce(function (m, it) { return Math.max(m, it.value); }, 1);
    var step = items.length > 8 ? 2 : 1;
    var box = h("div", { class: "cols", role: "group", "aria-label": name });
    items.forEach(function (it, i) {
      var bar = null;
      if (it.value) {
        if (it.part == null) bar = h("span", { class: "b" });
        else {
          bar = h("span", { class: "b stack" });
          if (it.part < it.value) { var rest = h("i", { class: "rest" }); rest.style.flexGrow = String(it.value - it.part); bar.appendChild(rest); }
          if (it.part) { var got = h("i"); got.style.flexGrow = String(it.part); bar.appendChild(got); }
        }
        bar.style.height = Math.max(4, Math.round((it.value / max) * PLOT)) + "px";
      }
      var attrs = { class: "c", "aria-label": it.text };
      if (it.on) attrs["aria-current"] = "true";
      if (it.onclick) attrs.onclick = it.onclick; else attrs.tabindex = "0";
      var cap = it.value ? h("span", { class: "v", text: it.cap || String(it.value) }) : null;
      var c = h(it.onclick ? "button" : "div", attrs, cap, bar,
        (items.length - 1 - i) % step === 0 ? h("span", { class: "x", text: it.label }) : null);
      box.appendChild(tip(c, it.text, cap));
    });
    return box;
  }
  function weekName(w) { return w === DATA.week_start ? "This week" : "Week of " + shortDate(w); }
  function lastWeeks(from) {
    var out = [], w = DATA.week_start;
    while (out.length < WEEKS && w >= from) { out.unshift(w); w = addDays(w, -7); }
    return out;
  }

  // How many notes carry each value, most first. Each row opens those notes.
  function countBy(list, values) {
    var g = {};
    list.forEach(function (e) { values(e).forEach(function (v) { if (v) g[v] = (g[v] || 0) + 1; }); });
    return Object.keys(g).map(function (k) { return { name: k, n: g[k] }; }).sort(function (a, b) { return b.n - a.n || (a.name < b.name ? -1 : 1); });
  }
  function rankList(title, rows, onpick) {
    var box = h("div", null, h("h3", { class: "label", text: title }));
    var max = rows.length ? rows[0].n : 1;
    rows.slice(0, TOP).forEach(function (r) {
      var bar = h("i");
      bar.style.width = "calc((100% - 44px) * " + (r.n / max).toFixed(3) + ")";
      box.appendChild(h("button", { class: "rank", title: "Show these notes", onclick: function () { onpick(r.name); } },
        h("span", { class: "name", text: r.name }), h("span", { class: "m" }, bar, h("b", { text: String(r.n) }))));
    });
    if (rows.length > TOP) box.appendChild(h("p", { class: "quietnote", text: "and " + (rows.length - TOP) + " more" }));
    return box;
  }
  function pick(key, value) { state[key] = value; state.q = ""; search.value = ""; state.view = "list"; render(); window.scrollTo(0, 0); }

  // Project + topic groups with at least one warm note, warmest first. The Map's list only has
  // the stuck ones; this one also says where things are merely warm.
  function warmAreas(list) {
    var g = {};
    list.forEach(function (e) { var k = e.project + "\n" + (e.skill || ""); (g[k] = g[k] || []).push(e); });
    return Object.keys(g).map(function (k) {
      var items = g[k], warm = items.filter(function (e) { return e.heat != null && e.heat >= HEAT.WARM; });
      if (!warm.length) return null;
      var kinds = {};
      warm.forEach(function (e) { (e.heat_why || []).forEach(function (w) { w = w.replace(/ \([^)]*\)$/, ""); kinds[w] = (kinds[w] || 0) + 1; }); });
      var why = Object.keys(kinds).sort(function (a, b) { return kinds[b] - kinds[a] || (a < b ? -1 : 1); }).slice(0, 3)
        .map(function (w) { return kinds[w] > 1 ? w + " ×" + kinds[w] : w; });
      return { project: items[0].project, topic: items[0].skill || "", heat: HEAT.group(items.map(function (e) { return e.heat; })), notes: items.length, hot_notes: warm.length, why: why };
    }).filter(Boolean).sort(function (a, b) { return b.heat - a.heat || b.hot_notes - a.hot_notes || (a.topic < b.topic ? -1 : 1); });
  }

  // Right answers per row, weakest first. Rows with too few answers are left out and counted.
  function gradeRows(rs, key) {
    var g = {};
    rs.forEach(function (r) { var k = key(r); if (!k) return; g[k] = g[k] || { name: k, pass: 0, total: 0 }; g[k].total++; if (r.grade === "got") g[k].pass++; });
    var all = Object.keys(g).map(function (k) { return g[k]; });
    return { all: all, rows: all.filter(function (r) { return r.total >= MIN_ROW; })
      .sort(function (a, b) { return a.pass / a.total - b.pass / b.total || b.total - a.total || (a.name < b.name ? -1 : 1); }) };
  }
  function weakest(rs, key) {
    var row = gradeRows(rs, key).rows.filter(function (r) { return r.pass < r.total; })[0];
    return row ? row.name : null;
  }
  function meterList(title, rs, key) {
    var graded = gradeRows(rs, key), all = graded.all, rows = graded.rows;
    var box = h("div", null, h("h3", { class: "label", text: title }));
    rows.slice(0, TOP).forEach(function (r) {
      var fill = h("span", { class: "fill" }); fill.style.width = (r.pass / r.total) * 100 + "%";
      box.appendChild(h("div", { class: "bar" },
        h("span", { class: "name", text: r.name }),
        h("span", { class: "track" }, fill),
        h("span", { class: "val" }, h("b", { text: pctText(r.pass, r.total) }), " · " + r.pass + " of " + r.total)));
    });
    var left = all.length - Math.min(rows.length, TOP);
    if (!rows.length) box.appendChild(h("p", { class: "quietnote", text: "None has " + MIN_ROW + " answers yet." }));
    else if (left) box.appendChild(h("p", { class: "quietnote", text: left + " more, most with fewer than " + MIN_ROW + " answers" }));
    return box;
  }

  function renderStats(shown) {
    var el = $("statsview"); el.textContent = "";
    tipEl.hidden = true;
    if (!shown.length) {
      el.appendChild(h("div", { class: "empty wide" },
        h("strong", { text: DATA.entries.length ? "No notes in view" : "Nothing captured yet" }),
        DATA.entries.length ? "Try another week, All time, or remove a filter." : "Work normally in Claude Code. Notes land here as the work happens."));
      return;
    }
    var byId = {};
    shown.forEach(function (e) { byId[e.id] = e; });
    var rs = (DATA.results || []).filter(function (r) { return byId[r.entry_id]; });
    var live = shown.filter(function (e) { return e.status !== "suppressed"; });

    // 1. What you captured: works from the first note, before anything has been asked or tested.
    var cap = h("section", { class: "sec" }, h("h2", { text: "What you captured" }));
    var projects = countBy(shown, function (e) { return [e.project]; }), topics = countBy(shown, topicsOf);
    var first = shown.reduce(function (m, e) { return e.date < m ? e.date : m; }, shown[0].date);
    cap.appendChild(facts(h("p", { class: "figs" }), [
      [shown.length, shown.length === 1 ? "note" : "notes"],
      [projects.length, (projects.length === 1 ? "project" : "projects") + (state.all ? ", since " + shortDate(first) : ", " + (state.week === DATA.week_start ? "this week" : "week of " + shortDate(state.week)))],
    ]));
    // The weeks show every note the filters allow, whatever the range, so a single week has its context.
    var perWeek = {};
    DATA.entries.forEach(function (e) { if (matches(e)) { var w = monday(e.date); perWeek[w] = (perWeek[w] || 0) + 1; } });
    var weeks = lastWeeks(earliest);
    cap.appendChild(h("h3", { class: "label", text: "Notes per week" + (earliest < weeks[0] ? ", last " + WEEKS + " weeks" : "") }));
    cap.appendChild(columns(weeks.map(function (w) {
      var n = perWeek[w] || 0;
      return { label: shortDate(w), value: n, on: !state.all && w === state.week, text: weekName(w) + ": " + plural(n, "note", "notes"),
        onclick: n ? function () { state.week = w; state.all = false; state.view = "list"; render(); window.scrollTo(0, 0); } : null };
    }), "Notes per week"));
    cap.appendChild(h("div", { class: "pair" },
      rankList("Projects", projects, function (v) { pick("project", v); }),
      rankList("Topics", topics, function (v) { pick("skill", v); })));
    el.appendChild(cap);

    // 2. How well you know it: the same heat as the map, as one bar.
    var know = h("section", { class: "sec" }, h("h2", { text: "How well you know it" }));
    var counts = {};
    HEAT.BANDS.forEach(function (b) { counts[b[0]] = 0; });
    live.forEach(function (e) { counts[HEAT.band(e.heat)]++; });
    var split = h("div", { class: "split", role: "img", "aria-label": HEAT.BANDS.map(function (b) { return b[1] + ": " + counts[b[0]]; }).join(", ") });
    var bands = h("div", { class: "bands" });
    HEAT.BANDS.forEach(function (b) {
      var n = counts[b[0]], share = live.length ? (n / live.length) * 100 : 0;
      var pct = !n ? "" : share < 1 ? "<1%" : Math.round(share) + "%";
      if (n) {
        var s = h("i", { class: b[2] == null ? "none" : "" });
        s.style.flexGrow = String(n);
        if (b[2] != null) { s.style.setProperty("--hd", HEAT.color(b[2])); s.style.setProperty("--hl", HEAT.color(b[2], null, true)); }
        split.appendChild(tip(s, b[1] + ": " + plural(n, "note", "notes") + " (" + pct + ")"));
      }
      bands.appendChild(HEAT.dot(h, b[2]));
      bands.appendChild(h("span", { class: n ? "" : "zero", text: b[1] }));
      bands.appendChild(h("b", { class: n ? "" : "zero", text: String(n) }));
      bands.appendChild(h("span", { class: "p", text: pct }));
    });
    know.appendChild(split);
    know.appendChild(bands);
    var areas = warmAreas(live);
    if (areas.length) {
      know.appendChild(h("h3", { class: "label", text: "Warmest areas" }));
      areas.slice(0, 5).forEach(function (a) {
        know.appendChild(areaRow({ project: a.project, topic: a.topic || "No topic", heat: a.heat, notes: a.notes, hot_notes: a.hot_notes, why: a.why },
          function () { showArea(a); }));
      });
      know.appendChild(h("button", { class: "more", text: "Show the warmest notes first", onclick: function () { state.sort = "stuck"; state.view = "list"; render(); window.scrollTo(0, 0); } }));
    }
    know.appendChild(h("p", { class: "quietnote", text: "Heat is read from what you did: asking for an explanation, asking about it again, a fix that took several tries, a missed answer. No signal yet means none of that has happened around the note." }));
    el.appendChild(know);

    // 3. Tests you chose to take. No percentages until there are enough answers to mean something.
    var tests = h("section", { class: "sec" }, h("h2", { text: "Tests you took" }));
    var testBtn = DATA.server ? h("button", { class: "btn", text: $("testbtn").textContent, onclick: function () { startTest(null); } }) : null;
    if (!rs.length) {
      tests.appendChild(h("p", { class: "figs", text: "None yet on these notes. A test is something you ask for: a few questions, and you grade yourself." }));
      if (testBtn) tests.appendChild(testBtn);
    } else if (rs.length < MIN_ANSWERS) {
      tests.appendChild(facts(h("p", { class: "figs" }), [[rs.length, (rs.length === 1 ? "answer" : "answers") + " so far"], [passed(rs), "right"]]));
      tests.appendChild(h("p", { class: "quietnote", text: "Percentages show up after " + MIN_ANSWERS + " answers, so a single answer can't read as 100%." }));
      if (testBtn) tests.appendChild(testBtn);
    } else {
      var once = rs.filter(function (r) { return !r.is_retest; }), again = rs.filter(function (r) { return r.is_retest; });
      tests.appendChild(facts(h("p", { class: "figs" }), [
        [rs.length, "answers"],
        [pctText(passed(rs), rs.length), "right"],
        once.length >= MIN_ROW ? [pctText(passed(once), once.length), "right the first time"] : null,
        again.length >= MIN_ROW ? [pctText(passed(again), again.length), "right the second time"] : null,
      ]));
      var byWeek = {};
      rs.forEach(function (r) { var w = byWeek[r.week] = byWeek[r.week] || { pass: 0, total: 0 }; w.total++; if (r.grade === "got") w.pass++; });
      var tested = Object.keys(byWeek).sort();
      if (tested.length > 1) {
        tests.appendChild(h("h3", { class: "label" }, "Answers per week",
          h("span", { class: "key" }, h("i", { class: "sw" }), "right", h("i", { class: "sw rest" }), "not right")));
        tests.appendChild(columns(lastWeeks(tested[0]).map(function (w) {
          var x = byWeek[w] || { pass: 0, total: 0 };
          return { label: shortDate(w), value: x.total, part: x.pass, cap: x.pass + "/" + x.total, text: weekName(w) + ": " + x.pass + " of " + plural(x.total, "answer", "answers") + " right" };
        }), "Answers per week"));
      }
      tests.appendChild(h("div", { class: "pair" },
        meterList("Weakest topics", rs, function (r) { return byId[r.entry_id].skill; }),
        meterList("Weakest projects", rs, function (r) { return byId[r.entry_id].project; })));
      // The one thing to do about it: a short test on the weakest topic that still has something to ask.
      var weak = weakest(rs, function (r) { return byId[r.entry_id].skill; });
      var wn = weak && DATA.server ? clusterCount({ skill: weak }) : 0;
      if (wn) tests.appendChild(h("button", { class: "btn", text: "Test me on " + weak + " · " + plural(wn, "question", "questions"), onclick: function () { startTest({ skill: weak }); } }));
    }
    el.appendChild(tests);

    // 4. Where the user still leaned on Claude: questions about their own code, re-asks, fixes that looped.
    var act = DATA.activity || { days: 30, asks: 0, reasks: 0, loops: 0, asked: [] };
    var all = {}; DATA.entries.forEach(function (e) { all[e.id] = e; });
    var recall = h("section", { class: "sec" }, h("h2", { text: "Where you leaned on Claude, last " + act.days + " days" }));
    if (!act.asks && !act.reasks && !act.loops) {
      recall.appendChild(h("p", { class: "figs", text: "Nothing yet. This fills in when you ask Claude about your own code, or a fix takes several tries." }));
    } else {
      recall.appendChild(facts(h("p", { class: "figs" }), [
        [act.asks, act.asks === 1 ? "question about your own code" : "questions about your own code"],
        act.reasks ? [act.reasks, "asked again"] : null,
        act.loops ? [act.loops, act.loops === 1 ? "fix that took several tries" : "fixes that took several tries"] : null,
      ]));
    }
    var asked = (act.asked || []).filter(function (a) { return all[a.id]; });
    if (asked.length) {
      recall.appendChild(h("h3", { class: "label", text: "What you keep asking about" }));
      asked.forEach(function (a) {
        recall.appendChild(h("button", { class: "asked", title: "Show this note", onclick: function () {
          state.q = ""; search.value = ""; state.all = true; FILTER_KEYS.forEach(function (k) { state[k] = null; }); state.project = all[a.id].project; showNote(a.id);
        } }, h("span", { class: "n", text: a.n + "×" }), rich(h("span", { class: "t" }), all[a.id].testable)));
      });
    }
    el.appendChild(recall);

    var closing = [];
    if (rs.length >= MIN_ANSWERS) closing.push("You rated yourself " + DATA.rating + "/10; " + pctText(passed(rs), rs.length) + " of your answers here were right.");
    if (DATA.keep_sharp.length) closing.push("Keeping sharp: " + DATA.keep_sharp.join(", ") + ".");
    if (closing.length) el.appendChild(h("p", { class: "quietnote wide", text: closing.join(" ") }));
  }

  // ---- Map: a 3D heat map by default, with the flat one a click away ----
  var heatbar = $("heatbar");
  heatbar.style.setProperty("--gd", HEAT.gradient());
  heatbar.style.setProperty("--gl", HEAT.gradient(true));
  var graph = null, graph3d = null;
  // 3D needs the bundle the notes server ships and a browser with WebGL. Without either, the page is flat.
  var can3d = !!DATA.server && (function () {
    try { var c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; }
  })();
  var bundle = "none"; // none | loading | ready | failed
  function pref(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch (e) { return fallback; } }
  function setPref(key, v) { try { localStorage.setItem(key, v); } catch (e) {} }
  state.dim = can3d && pref("selflore-graph-dim", "3d") !== "2d" ? "3d" : "2d";
  state.labels = pref("selflore-graph-labels", "on") !== "off";
  function graphOpts() {
    return {
      h: h, icon: icon, rich: rich, card: function (e) { return noteRow(e, { open: true, bare: true }); }, now: NOW, links: DATA.links || [],
      wrap: $("gwrap"), canvas: $("gcanvas"), panel: $("gpanel"), empty: $("gempty"),
      canTest: !!DATA.server, clusterCount: clusterCount,
      onTest: function (scope) { startTest(scope); },
      onFilter: function (key, value) { state[key] = value === "(none)" ? null : value; state.view = "list"; render(); window.scrollTo(0, 0); },
    };
  }
  function activeGraph() { return state.dim === "3d" && graph3d ? graph3d : graph; }
  function loadBundle() {
    bundle = "loading";
    var s = document.createElement("script");
    s.src = "/vendor/graph3d.js";
    s.onload = function () { bundle = window.selfloreGraph3d ? "ready" : "failed"; if (bundle === "failed") state.dim = "2d"; render(); };
    s.onerror = function () { bundle = "failed"; state.dim = "2d"; render(); };
    document.head.appendChild(s);
  }
  function renderGraph(shown) {
    var live = shown.filter(function (e) { return e.status !== "suppressed"; });
    var wrapEl = $("gwrap"), canvasEl = $("gcanvas"), holder = $("g3d");
    var hint = $("ghint"); hint.textContent = "";
    if (state.dim === "3d" && bundle === "none") loadBundle();
    var three = state.dim === "3d" && bundle === "ready";
    if (!state.all && live.length < 8 && DATA.entries.length > live.length) {
      hint.appendChild(h("span", { text: plural(live.length, "note", "notes") + " in this week." }));
      hint.appendChild(h("button", { class: "chip", text: "Show all time", onclick: function () { state.all = true; render(); } }));
    }
    each("#groupseg button", function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-group") === state.group)); });
    each("#dimseg button", function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-dim") === state.dim)); });
    $("dimseg").hidden = !can3d || bundle === "failed";
    $("glabels").setAttribute("aria-pressed", String(state.labels));
    // The stage is dark from the moment 3D is chosen, so the box doesn't flash while the bundle loads.
    wrapEl.classList.toggle("three", state.dim === "3d");
    holder.hidden = !three; canvasEl.hidden = state.dim === "3d";

    // The caption and the legend name what the rings are in this grouping.
    var GROUP_WORD = { project: ["project", "projects"], skill: ["topic", "topics"], kind: ["kind", "kinds"] }[state.group];
    var groups = {};
    live.forEach(function (e) { groups[e[state.group] || "(none)"] = true; });
    $("lgroup").textContent = "A " + GROUP_WORD[0];
    var cap = $("gcap"); cap.textContent = "";
    cap.appendChild(h("b", { text: "selflore" }));
    cap.appendChild(document.createTextNode(" · " + [plural(live.length, "note", "notes"), plural(Object.keys(groups).length, GROUP_WORD[0], GROUP_WORD[1]),
      live.some(isStuck) ? live.filter(isStuck).length + " where you get stuck" : null].filter(Boolean).join(" · ")));

    if (state.dim === "3d") {
      if (graph && graph.hasPanel()) graph.closePanel();
      if (!three) return; // the bundle is on its way; render() runs again when it lands
      if (!graph3d) {
        var o = graphOpts(); o.wrap = holder;
        try { graph3d = window.selfloreGraph3d(o); }
        catch (e) { bundle = "failed"; state.dim = "2d"; render(); return; }
      }
      graph3d.setLabels(state.labels);
      graph3d.resize();
      graph3d.setData(live, state.group);
      return;
    }
    if (graph3d) { if (graph3d.hasPanel()) graph3d.closePanel(); graph3d.pause(); }
    if (!graph) graph = selfloreGraph(graphOpts());
    graph.setLabels(state.labels);
    graph.resize();
    graph.setData(live, state.group);
  }
  $("gzoomin").onclick = function () { var g = activeGraph(); if (g) g.zoom(1.3); };
  $("gzoomout").onclick = function () { var g = activeGraph(); if (g) g.zoom(1 / 1.3); };
  $("gzoomfit").onclick = function () { var g = activeGraph(); if (g) g.fit(); };
  each("#dimseg button", function (b) {
    b.onclick = function () { state.dim = b.getAttribute("data-dim"); setPref("selflore-graph-dim", state.dim); render(); };
  });
  $("glabels").onclick = function () { state.labels = !state.labels; setPref("selflore-graph-labels", state.labels ? "on" : "off"); render(); };

  function render() {
    var scope = DATA.entries.filter(inScope);
    var shown = scope.filter(function (e) { return matches(e); });
    renderHead(scope, shown);
    $("graphview").hidden = state.view !== "graph";
    $("listview").hidden = state.view !== "list";
    $("statsview").hidden = state.view !== "stats";
    if (state.view !== "graph" && graph3d) graph3d.pause(); // no rendering while it is out of sight
    if (state.view === "graph") { renderGraph(shown); renderRail(); }
    else if (state.view === "stats") renderStats(shown);
    else { renderFilters(scope); renderList(shown); }
    syncHash();
  }

  each("#viewseg button", function (b) { b.onclick = function () { state.view = b.getAttribute("data-view"); render(); }; });
  each("#groupseg button", function (b) { b.onclick = function () { state.group = b.getAttribute("data-group"); render(); }; });
  each("#sortseg button", function (b) { b.onclick = function () { state.sort = b.getAttribute("data-sort"); render(); }; });
  each("#rangeseg button", function (b) { b.onclick = function () { state.all = b.getAttribute("data-range") === "all"; render(); }; });
  $("filterbtn").onclick = function () { state.filters = !state.filters; render(); };
  $("prev").onclick = function () { state.week = addDays(state.week, -7); render(); };
  $("next").onclick = function () { state.week = addDays(state.week, 7); render(); };
  var search = $("search");
  search.addEventListener("input", function () { state.q = search.value.trim(); render(); });
  window.addEventListener("hashchange", function () { readHash(false); render(); });
  $("generated").textContent = "Generated " + new Date(DATA.generated_at).toLocaleString();

  // ---- In-page test (only when served by the local notes server) ----
  var TOKEN = new URLSearchParams(location.search).get("t") || "";
  var test = null; // { questions, i, revealed, results: [{q, grade, message}], skipped, unfair }

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { "content-type": "application/json", "x-selflore-token": TOKEN },
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ("HTTP " + r.status + (r.status === 403 ? " (reopen with npx selflore notes)" : "")));
        return j;
      });
    });
  }
  function draftKey(id) { return "selflore-draft:" + id; }
  function getDraft(id) { try { return localStorage.getItem(draftKey(id)) || ""; } catch (e) { return ""; } }
  function setDraft(id, v) { try { if (v) localStorage.setItem(draftKey(id), v); else localStorage.removeItem(draftKey(id)); } catch (e) {} }

  function showTest(on) {
    $("notesview").hidden = on;
    $("testview").hidden = !on;
    $("viewseg").hidden = on;
    $("testbtn").hidden = on || !DATA.server;
    if (on && graph3d) graph3d.pause();
    window.scrollTo(0, 0);
    if (!on) render();
  }

  function quizUrl(scope) {
    var q = [];
    if (scope && scope.project) q.push("project=" + encodeURIComponent(scope.project));
    if (scope && scope.skill) q.push("skill=" + encodeURIComponent(scope.skill));
    // A search sends the notes it shows, so the test is on exactly what the user is looking at.
    if (scope && scope.q) q.push("ids=" + encodeURIComponent(scopeEntries(scope).slice(0, 12).map(function (e) { return e.id; }).join(",")));
    return "/api/quiz" + (q.length ? "?" + q.join("&") : "");
  }

  // scope = { project, skill, q } tests a selection; no scope is a general test across everything recent.
  function startTest(scope) {
    var btn = $("testbtn");
    btn.disabled = true;
    api("GET", quizUrl(scope)).then(function (j) {
      btn.disabled = false;
      test = { questions: j.questions || [], i: 0, revealed: false, results: [], skipped: 0, unfair: 0, error: "", scope: scope || null };
      showTest(true);
      if (!test.questions.length) renderSummary(); else renderQuestion();
    }, function (err) { btn.disabled = false; btn.textContent = "Test unavailable: " + err.message; });
  }
  // Leaving a test nobody answered goes straight back; otherwise the summary says what was saved.
  function endTest() { if (test.results.length || test.unfair) renderSummary(); else showTest(false); }

  function renderQuestion() {
    var q = test.questions[test.i];
    var n = test.questions.length;
    var view = $("testview"); view.textContent = "";

    var c = h("article", { class: "qcard" });
    c.appendChild(h("div", { class: "meta", text: [q.project, topicsOf(q).join(", "), KIND_LABEL[q.kind] || q.kind, LEVEL_LABEL[q.level] || q.level, q.retest ? "You missed this before" : null].filter(Boolean).join(" · ") }));
    c.appendChild(rich(h("div", { class: "q" }), q.testable));
    var files = h("div", { class: "files" });
    q.paths.forEach(function (p) { files.appendChild(h("code", { text: p })); });
    if (q.paths.length) c.appendChild(files);
    // Detail questions are often about the code itself, so it can be shown before answering.
    var codeFirst = q.snippet && q.level === "detail";
    if (codeFirst) c.appendChild(h("details", { class: "reveal" },
      h("summary", null, h("span", { class: "show", text: "Show code" }), h("span", { class: "hide", text: "Hide code" })),
      codeBlock(q)));

    var reply = h("textarea", { class: "reply", "aria-label": "Your answer", placeholder: "Your answer: the why, and what would break.  ⌘/Ctrl + Enter to reveal" });
    reply.value = getDraft(q.id);
    reply.addEventListener("input", function () { setDraft(q.id, reply.value); });
    c.appendChild(reply);

    var err = h("div", { class: "err" });
    var actions = h("div", { class: "actions" });
    var unfairBtn = h("button", { class: "btn quiet", text: "Unfair question", title: "Never ask this again", onclick: unfair });
    function lock(on) { Array.prototype.forEach.call(actions.querySelectorAll("button"), function (b) { b.disabled = on; }); unfairBtn.disabled = on; }
    function next() { test.i++; test.revealed = false; if (test.i >= test.questions.length) renderSummary(); else renderQuestion(); }
    function grade(g) {
      lock(true); err.textContent = "";
      api("POST", "/api/answer", { entry_id: q.id, grade: g, answer: reply.value, scoped: !!test.scope }).then(function (j) {
        test.results.push({ q: q, grade: g, message: j.message || "" });
        setDraft(q.id, "");
        next();
      }, function (e) { lock(false); err.textContent = "Couldn't save: " + e.message; });
    }
    function unfair() {
      lock(true); err.textContent = "";
      api("POST", "/api/suppress", { entry_id: q.id }).then(function () { test.unfair++; setDraft(q.id, ""); next(); },
        function (e) { lock(false); err.textContent = "Couldn't save: " + e.message; });
    }
    function reveal() {
      test.revealed = true;
      var ans = h("div", { class: "answer" });
      if (reply.value.trim()) { ans.appendChild(h("div", { class: "label", text: "Your answer" })); ans.appendChild(h("div", { class: "yours", text: reply.value.trim() })); }
      ans.appendChild(h("div", { class: "label", text: "From your notes" }));
      paras(ans, q.prose);
      if (q.snippet && !codeFirst) ans.appendChild(codeBlock(q));
      c.insertBefore(ans, actions);
      actions.textContent = "";
      actions.appendChild(h("button", { class: "btn", onclick: function () { grade("got"); } }, "Got it", h("kbd", { text: "1" })));
      actions.appendChild(h("button", { class: "btn", onclick: function () { grade("partial"); } }, "Partial", h("kbd", { text: "2" })));
      actions.appendChild(h("button", { class: "btn", onclick: function () { grade("missed"); } }, "Missed", h("kbd", { text: "3" })));
      // The answer is now shown read-only above the notes; drop the box so 1/2/3 grade instead of typing.
      reply.remove();
      actions.firstChild.focus({ preventScroll: true });
      actions.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    test.grade = grade; test.reveal = reveal;
    reply.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && !test.revealed) { ev.preventDefault(); reveal(); } });

    view.appendChild(h("div", { class: "testhead" },
      h("span", { text: "Question " + (test.i + 1) + " of " + n + (test.scope ? " on " + scopeText(test.scope) : "") + ". Answer in your own words, then grade yourself honestly." }),
      h("span", { class: "spacer" }), unfairBtn,
      h("button", { class: "btn quiet", text: "End test", onclick: endTest })));
    var bar = h("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(n), "aria-valuenow": String(test.i) }, h("span"));
    bar.firstChild.style.width = Math.round((test.i / n) * 100) + "%";
    view.appendChild(bar);

    actions.appendChild(h("button", { class: "btn primary", text: "Reveal answer", onclick: reveal }));
    actions.appendChild(h("button", { class: "btn", text: "Skip", title: "Not recorded; it stays for a later test", onclick: function () { test.skipped++; next(); } }));
    c.appendChild(actions);
    c.appendChild(err);
    view.appendChild(c);
    reply.focus();
  }

  function renderSummary() {
    var view = $("testview"); view.textContent = "";
    var r = test.results;
    var count = function (g) { return r.filter(function (x) { return x.grade === g; }).length; };
    var left = Math.max(0, test.questions.length - test.i);
    var box = h("div", { class: "qcard summary" });
    if (!test.questions.length) {
      box.appendChild(h("div", { class: "q", text: "Nothing to test right now" }));
      box.appendChild(h("p", { text: test.scope ? "Nothing in " + scopeText(test.scope) + " is waiting to be tested." : "Everything has been asked and nothing is waiting to be revisited. Keep working; new notes show up here." }));
    } else {
      box.appendChild(h("div", { class: "q", text: left ? "Stopped after " + plural(test.i, "question", "questions") : "Test done" }));
      box.appendChild(facts(h("p", { class: "figs" }), [[count("got"), "got it"], [count("partial"), "partial"], [count("missed"), "missed"]]));
      var notes = [];
      var retestPass = r.filter(function (x) { return x.q.retest && x.grade === "got"; }).length;
      if (retestPass) notes.push(retestPass + " you had missed before, now right.");
      if (r.length) notes.push("Every answer is already saved.");
      if (left) notes.push(plural(left, "question", "questions") + " not answered; " + (left === 1 ? "it stays" : "they stay") + " in the pool for next time.");
      if (test.skipped) notes.push(test.skipped + " skipped (not recorded).");
      if (test.unfair) notes.push(test.unfair + " marked unfair and removed from future tests.");
      var dues = r.filter(function (x) { return x.grade !== "got"; }).map(function (x) { return x.q.testable; });
      paras(box, notes.join(" "));
      if (dues.length) {
        box.appendChild(h("div", { class: "label", text: "Asked first next time you test this area" }));
        var ul = h("ul"); dues.forEach(function (d) { ul.appendChild(rich(h("li"), d)); }); box.appendChild(ul);
      }
    }
    var actions = h("div", { class: "actions" });
    if (left && test.questions.length) actions.appendChild(h("button", { class: "btn primary", text: "Resume", onclick: function () { renderQuestion(); } }));
    // A reload picks up the new grades; the URL keeps the view and filters the test was started from.
    actions.appendChild(h("button", { class: "btn", text: "Back to notes", onclick: function () { location.reload(); } }));
    box.appendChild(actions);
    view.appendChild(box);
    test.grade = test.reveal = null;
  }

  if (DATA.server) {
    var tb = $("testbtn");
    tb.hidden = false;
    tb.onclick = function () { startTest(null); };
    api("GET", "/api/quiz").then(function (j) {
      var n = (j.questions || []).length;
      tb.textContent = n ? "Test me · " + n : "Test me";
    }, function () {});
  }

  document.addEventListener("keydown", function (ev) {
    if (test && !$("testview").hidden) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey || (ev.target && ev.target.tagName === "TEXTAREA")) return;
      if (test.grade && test.revealed && ["1", "2", "3"].indexOf(ev.key) >= 0) { ev.preventDefault(); test.grade(["got", "partial", "missed"][+ev.key - 1]); }
      return;
    }
    if (ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA")) {
      if (ev.key === "Escape") ev.target.blur();
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === "Escape" && activeGraph() && activeGraph().hasPanel()) activeGraph().closePanel();
    else if (ev.key === "/") { ev.preventDefault(); if (state.view !== "list") { state.view = "list"; render(); } search.focus(); }
    else if (ev.key === "g") { state.view = state.view === "graph" ? "list" : "graph"; render(); }
    else if (ev.key === "a" && state.view === "list") {
      var all = Array.prototype.slice.call(document.querySelectorAll("#list details.note"));
      var open = all.some(function (d) { return !d.open; });
      all.forEach(function (d) { d.open = open; });
    }
    else if (ev.key === "ArrowLeft" && !state.all && !$("prev").disabled) $("prev").click();
    else if (ev.key === "ArrowRight" && !state.all && !$("next").disabled) $("next").click();
  });

  if (DATA.server) $("testhint").textContent = "take a test here (you grade yourself), or run /selflore test in Claude Code for graded questions";
  render();
})();
`;
