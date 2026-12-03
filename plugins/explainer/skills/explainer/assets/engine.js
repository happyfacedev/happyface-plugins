// explainer engine. Renders window.SPEC (JSON, prepared by scripts/build.mjs) into the rail +
// questions format. Custom pictures come from window.PICS[id](EX) → an SVG or HTML node.
// Summary is an exact prefix of In depth: each question renders its lead, picture and shared
// blocks first, then one In-depth group, so switching never moves what is above the reader.
(function () {
  const h = (tag, a = {}, ...kids) => { const n = document.createElement(tag); for (const k in a) { if (k.startsWith("on")) n.addEventListener(k.slice(2), a[k]); else if (a[k] != null) n.setAttribute(k, a[k]); } kids.forEach(c => c != null && n.append(c)); return n; };
  const html = (tag, a, str) => { const n = h(tag, a); n.innerHTML = str; return n; };
  const esc = t => String(t).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, a = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); kids.forEach(c => n.append(c)); return n; };
  const text = (x, y, t, a = {}) => s("text", { x, y, fill: "var(--ink)", "font-size": 14, "font-family": "inherit", ...a }, t);
  const fmtv = (f, v) => !f ? String(v) : f === "k" ? (v ? v / 1000 + "k" : "0") : f.replace("{v}", v);
  const COLORS = ["blue", "violet", "orange", "sky", "plum", "teal"];
  const tone = v => v ? (v.startsWith("var(") ? v : `var(--c-${v})`) : "var(--qc)";
  const NARROW = 520; // below this many CSS px a chart thins its ticks and narrows its margins

  // ---- chart: drawn at the column's real width, so text stays its true size ----
  function chart(c, width) {
    const W = Math.max(300, Math.round(width || 760)), narrow = W < NARROW;
    const H = c.h || (narrow ? 300 : 340), L = c.left || (narrow ? 44 : 64), R = 24, T = 24, Bm = 50;
    const X = v => L + (v - c.x[0]) / (c.x[1] - c.x[0]) * (W - L - R), Y = v => H - Bm - (v - c.y[0]) / (c.y[1] - c.y[0]) * (H - T - Bm);
    // Narrow charts keep the first and last tick and every other one between.
    const thin = ts => !narrow || ts.length <= 3 ? ts : ts.filter((_, i) => i === 0 || i === ts.length - 1 || i % 2 === 0);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": c.label || "" });
    thin(c.yticks || []).forEach(v => svg.append(s("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--line)" }), text(L - 10, Y(v) + 4, fmtv(c.yfmt, v), { "text-anchor": "end", "font-size": 12.5, fill: "var(--muted)" })));
    thin(c.xticks || []).forEach(v => svg.append(s("line", { x1: X(v), x2: X(v), y1: H - Bm, y2: H - Bm + 5, stroke: "var(--line)" }), text(X(v), H - Bm + 20, fmtv(c.xfmt, v), { "text-anchor": "middle", "font-size": 12.5, fill: "var(--muted)" })));
    svg.append(s("line", { x1: L, x2: W - R, y1: H - Bm, y2: H - Bm, stroke: "var(--muted)" }));
    if (c.xlabel) svg.append(text((L + W - R) / 2, H - 8, c.xlabel, { "text-anchor": "middle", "font-size": 13, fill: "var(--muted)" }));
    if (c.ylabel) svg.append(text(L, T - 8, c.ylabel, { "font-size": 13, fill: "var(--muted)" }));
    (c.areas || []).forEach(a => { const top = a.top.map(([x, y]) => `${X(x)},${Y(y)}`), bot = a.bottom.map(([x, y]) => `${X(x)},${Y(y)}`).reverse(); svg.append(s("polygon", { points: [...top, ...bot].join(" "), fill: tone(a.color), opacity: a.opacity ?? .15 })); });
    (c.vlines || []).forEach(v => { svg.append(s("line", { x1: X(v.x), x2: X(v.x), y1: T, y2: H - Bm, stroke: tone(v.color), "stroke-dasharray": "4 4" })); if (v.label) svg.append(text(X(v.x) + (v.anchor === "end" ? -8 : 8), T + 14, v.label, { "font-size": 13, fill: tone(v.color), "text-anchor": v.anchor || "start" })); });
    (c.series || []).forEach(sr => {
      svg.append(s("polyline", { points: sr.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" "), fill: "none", stroke: tone(sr.color), "stroke-width": sr.width || 2.5, "stroke-dasharray": sr.dash || "none", "stroke-linejoin": "round" }));
      if (sr.label) { const [lx, ly] = sr.at || sr.pts[sr.pts.length - 1]; svg.append(text(X(lx) + (sr.dx ?? 8), Y(ly) + (sr.dy ?? 4), sr.label, { fill: tone(sr.color), "font-weight": 600, "font-size": 13.5, "text-anchor": sr.anchor || "start" })); }
    });
    (c.dots || []).forEach(d => { svg.append(s("circle", { cx: X(d.x), cy: Y(d.y), r: d.r ?? 5, fill: d.color ? tone(d.color) : "none" })); if (d.label) svg.append(text(X(d.x) + (d.dx ?? 10), Y(d.y) + (d.dy ?? 4), d.label, { "font-size": 13, fill: d.tcolor ? tone(d.tcolor) : "var(--ink)", "text-anchor": d.anchor || "start", "font-weight": 600 })); });
    return svg;
  }
  // ---- bars: HTML rows (label · values, then a proportional track) that reflow on a phone ----
  // A "ref" draws one limit (same unit as the bars) as a rule across every track, so each amount reads against it.
  function bars(p) {
    const colors = (p.colors || ["teal", "rose", "blue"]).map(tone);
    const max = p.max || Math.max(1, p.ref ? p.ref.value : 0, ...p.rows.map(r => r.parts.reduce((a, b) => a + b, 0)));
    const box = h("div", { class: "pb", role: "group", "aria-label": p.label || "" });
    p.rows.forEach(r => {
      const fill = h("div", { class: "pb-f" });
      r.parts.forEach((v, j) => fill.append(h("i", { style: `width:${(v / max) * 100}%;background:${colors[j % colors.length]};opacity:${j ? .78 : 1}` })));
      const track = h("div", { class: "pb-t", "aria-hidden": "true" }, fill);
      if (p.ref) track.append(h("b", { class: "pb-ref", style: `left:${(p.ref.value / max) * 100}%;background:${tone(p.ref.color || "rose")}` }));
      box.append(h("div", { class: "pb-r" }, h("span", { class: "pb-l" }, r.label), h("span", { class: "pb-v" }, r.note ?? r.parts.join(" · ")), track));
    });
    const legend = (p.legend || []).map((t, j) => h("span", {}, h("i", { style: "background:" + colors[j % colors.length] }), t));
    if (p.ref) legend.push(h("span", { class: "lref", style: "color:" + tone(p.ref.color || "rose") }, h("i", { style: "background:currentColor" }), p.ref.label));
    if (legend.length) box.append(h("div", { class: "legend" }, ...legend));
    return box;
  }
  // ---- flow: HTML boxes joined by arrows; a row on wide screens, a column on narrow ones ----
  function flow(p) {
    const box = st => h("div", { class: "fl-b" + (st.dashed ? " dash" : ""), style: "--fc:" + tone(st.color) }, h("b", {}, st.t), st.sub ? h("small", {}, st.sub) : null);
    const row = h("div", { class: "fl-row" });
    p.steps.forEach((st, i) => {
      const cell = h("div", { class: "fl-c" }, box(st));
      if (p.below && p.below.index === i) cell.append(h("div", { class: "fl-down", "aria-hidden": "true" }, "↓"), box(p.below));
      row.append(cell);
      if (i < p.steps.length - 1) row.append(h("div", { class: "fl-a", "aria-hidden": "true" }, "→"));
    });
    return h("div", { class: "fl", role: "group", "aria-label": p.label || "" }, row);
  }
  function compare(p) {
    const panel = side => h("div", { class: "cmp-p", style: "--pc:" + tone(side.color) }, h("div", { class: "cmp-t" }, side.title),
      ...(side.rows || []).map(r => h("div", { class: "cmp-r" }, html("b", {}, md(r.t)), r.sub ? html("small", {}, md(r.sub)) : null)));
    return h("div", { class: "cmp", role: "group", "aria-label": p.label || "" }, panel(p.left), h("div", { class: "cmp-a", "aria-hidden": "true" }, "→"), panel(p.right));
  }
  // Charts re-render when their column changes width; everything else reflows with CSS.
  const sized = [];
  function pic(p) {
    if (!p) return null;
    if (p.kind === "chart") { const wrap = h("div", { class: "pic-chart" }); sized.push({ wrap, p }); return wrap; }
    if (p.kind === "bars") return bars(p);
    if (p.kind === "flow") return flow(p);
    if (p.kind === "compare") return compare(p);
    if (p.kind === "custom") { const f = (window.PICS || {})[p.id]; return f ? f(EX) : h("p", { class: "checked" }, "Missing picture: " + p.id); }
    return null;
  }
  function drawCharts() { sized.forEach(x => { const w = Math.round(x.wrap.clientWidth); if (w && w !== x.w) { x.w = w; x.wrap.replaceChildren(chart(x.p, w)); } }); }

  // ---- code-change parts ----
  let SPEC;
  const colorOf = id => `var(--c-${COLORS[Math.max(0, (SPEC.changes || []).findIndex(c => c.id === id)) % COLORS.length]})`;
  const changeNo = id => (SPEC.changes || []).findIndex(c => c.id === id) + 1;
  const noteCount = f => Object.keys(f.notes || {}).length;
  // 1 source, 2 tests, 3 docs/spec/data: the order files are listed in after the noted ones.
  const kindOf = p => /(^|\/)(tests?|__tests__|integration_test)\/|[._-](test|spec)\.[a-z]+$/.test(p) ? 2 : /\.(md|mdx|txt|arb|json|ya?ml|lock)$|(^|\/)(docs?|spec|tickets|decisions)\//.test(p) ? 3 : 1;
  function pathLabel(f) {
    const i = f.path.lastIndexOf("/"), dir = f.path.slice(0, i + 1), base = f.path.slice(i + 1);
    const t = h("span", { class: "t", title: f.path });
    if (dir) t.append(h("span", { class: "dir" }, dir));
    t.append(h("b", {}, base));
    const st = f.binary ? "binary" : f.status !== "modified" ? (f.status === "added" ? "new" : f.status) : null;
    if (st) t.append(h("span", { class: "st" }, st));
    return t;
  }
  function ensureDiff(d) {
    if (d._built) return; d._built = true;
    const f = d._file, newFile = f.status === "added", tb = h("tbody");
    if (!f.lines.length) { d.append(h("div", { class: "code empty" }, f.binary ? "Binary file: no text to show." : f.status === "renamed" ? `Renamed from ${f.oldPath}, no content change.` : "No line changes (mode or metadata only).")); return; }
    f.lines.forEach(l => {
      if (l.gap) { if (!l.first || l.ctx) tb.append(h("tr", { class: "gap" }, h("td", { colspan: newFile ? 3 : 4 }, l.ctx ? "⋯ " + l.ctx : "⋯"))); return; }
      const tr = h("tr", { class: l.k === "+" ? "a" : l.k === "-" ? "r" : "", "data-n": l.k !== "-" ? l.n : null, "data-o": l.k === "-" ? l.o : null });
      if (!newFile) tr.append(h("td", { class: "ln" }, l.k !== "+" ? String(l.o) : ""));
      tr.append(h("td", { class: "ln" }, l.k !== "-" ? String(l.n) : ""), h("td", { class: "mk" }, l.k === " " ? " " : l.k), h("td", { class: "tx" }, l.t || " "));
      tb.append(tr);
      const note = l.k === "-" ? f.notes["o" + l.o] : f.notes["n" + l.n];
      if (note) tb.append(h("tr", { class: "note" }, html("td", { colspan: newFile ? 3 : 4 }, "<span>" + md(note) + "</span>")));
    });
    d.append(h("div", { class: "code", tabindex: "0", "aria-label": "Diff of " + f.path }, h("table", {}, tb)));
  }
  function fileRow(f, color, owner) {
    const d = h("details", { style: "--c:" + color, "data-path": f.path, "data-change": owner || "" });
    d._file = f;
    const n = noteCount(f);
    const lab = pathLabel(f);
    if (f.role) lab.append(h("span", { class: "role" }, f.role));
    d.append(h("summary", {}, lab, n ? h("span", { class: "tagn" }, n + " note" + (n > 1 ? "s" : "")) : null, h("span", { class: "num" }, h("span", { class: "add" }, "+" + f.add), " ", h("span", { class: "del" }, "−" + f.del))));
    d.addEventListener("toggle", () => d.open && ensureDiff(d));
    return d;
  }
  // Files with notes first, then source, tests, docs; long lists fold the supporting files.
  function fileList(files, color, owner) {
    const sorted = [...files].sort((a, b) => (noteCount(b) > 0) - (noteCount(a) > 0) || kindOf(a.path) - kindOf(b.path) || (b.add + b.del) - (a.add + a.del));
    const box = h("div", { class: "rows files" });
    const lead = sorted.length > 8 ? sorted.filter((f, i) => noteCount(f) || i < 4) : sorted, rest = sorted.filter(f => !lead.includes(f));
    lead.forEach(f => box.append(fileRow(f, color, owner)));
    if (rest.length) {
      const inner = h("div", { class: "rows files inner" }); rest.forEach(f => inner.append(fileRow(f, color, owner)));
      const t = rest.filter(f => kindOf(f.path) === 2).length, dc = rest.filter(f => kindOf(f.path) === 3).length;
      box.append(h("details", { class: "more" }, h("summary", {}, h("span", { class: "t" }, `Show ${rest.length} supporting file${rest.length > 1 ? "s" : ""}`), h("span", { class: "m" }, [t && `${t} test${t > 1 ? "s" : ""}`, dc && `${dc} doc${dc > 1 ? "s" : ""}`].filter(Boolean).join(" · "))), inner));
    }
    return box;
  }
  function changeCard(c, i) {
    const color = colorOf(c.id);
    const meta = h("div", { class: "meta" }, h("span", {}, c.kind ? c.kind[0].toUpperCase() + c.kind.slice(1) : ""), h("span", { class: "num" }, h("span", { class: "add" }, "+" + c.add), " ", h("span", { class: "del" }, "−" + c.del)), h("span", {}, c.files.length + " file" + (c.files.length === 1 ? "" : "s")));
    if (c.risk && c.risk.level !== "low") meta.append(h("span", { class: "risk " + c.risk.level }, c.risk.level + " risk"));
    if (c.files.some(noteCount)) meta.append(h("button", { class: "lnk", type: "button", onclick: e => e.currentTarget.closest(".chg").querySelectorAll("details[data-path]").forEach(d => { if (noteCount(d._file)) { d.closest("details.more")?.setAttribute("open", ""); d.open = true; ensureDiff(d); } }) }, "Open noted files"));
    const body = h("div", { class: "body" }, html("p", {}, md(c.what || "")));
    // Before and after are already in the overview row when the page has one.
    const shownAbove = SPEC.questions.some(x => (x.blocks || []).some(y => y.overview));
    if (c.before && c.after && !shownAbove) body.append(h("div", { class: "ba" }, h("div", {}, h("span", {}, "Before"), html("p", {}, md(c.before))), h("i", { "aria-hidden": "true" }, "→"), h("div", {}, h("span", {}, "After"), html("p", {}, md(c.after)))));
    // A missing reason is shown, not hidden: the reader learns the sources don't say.
    body.append(html("p", { class: "why" + (c.why ? "" : " unknown") }, "<b>Why:</b> " + (c.why ? md(c.why) : "not stated in the commit or PR.")));
    if (c.instead) body.append(html("p", { class: "why" }, "<b>Not chosen:</b> " + md(c.instead)));
    if (c.risk) body.append(html("p", { class: "why" }, `<b>Risk (${c.risk.level}):</b> ` + md(c.risk.t)));
    body.append(fileList(c.files, color, c.id));
    return h("article", { class: "chg", id: "c-" + c.id, style: "--c:" + color, tabindex: "-1" }, h("header", {}, h("span", { class: "n" }, String(i + 1)), h("div", {}, h("h4", {}, c.title), meta)), body);
  }
  // Opens the file (inside its change when known), builds its diff, and marks the line.
  function openFile(w) {
    const q = `details[data-path="${CSS.escape(w.at)}"]`;
    const d = (w.change && document.querySelector(`#c-${CSS.escape(w.change)} ${q}`)) || document.querySelector(q);
    if (!d) return;
    reveal(d); ensureDiff(d);
    document.querySelectorAll("tr.here").forEach(x => x.classList.remove("here"));
    const tr = w.line && d.querySelector(`tr[data-n="${w.line}"]`);
    if (tr) { tr.classList.add("here"); tr.setAttribute("tabindex", "-1"); }
    requestAnimationFrame(() => { if (tr) { tr.scrollIntoView({ block: "center" }); tr.focus({ preventScroll: true }); } else { d.scrollIntoView({ block: "start" }); d.querySelector("summary").focus({ preventScroll: true }); } });
  }

  const STATE = { passed: ["Passed", "teal", 1], reported: ["Reported", "sky"], partial: ["Partial", "orange"], failed: ["Failed", "rose", 1], skipped: ["Skipped", "orange"], "not run": ["Not run", "rose"] };
  const chip = (label, t, solid) => h("span", { class: "chip" + (solid ? " solid" : ""), style: `--tone:var(--c-${t})` }, label);
  let uid = 0, syncAll = () => {};
  // Opens every collapsed section that contains el (its In-depth group, a folded file list, the file itself).
  const reveal = el => { for (let p = el.closest("details"); p; p = p.parentElement && p.parentElement.closest("details")) p.open = true; };
  function block(b) {
    let n;
    if (b.h3) n = h("h3", { class: "h3" }, b.h3);
    else if (b.items) { n = h("ul", { class: "items" }); b.items.forEach(i => n.append(h("li", { class: "item" }, chip(i.chip, i.tone || "blue", /^high$/i.test(i.chip)), h("div", {}, html("b", {}, md(i.t)), i.sub ? html("small", {}, md(i.sub)) : null)))); }
    else if (b.checks) { n = h("ul", { class: "items" }); b.checks.forEach(c => { const [lab, t, solid] = STATE[c.state] || [c.state, "blue"]; n.append(h("li", { class: "item" }, chip(lab, t, solid), h("div", {}, html("b", {}, md(c.t)), c.sub ? html("small", {}, md(c.sub)) : null))); }); }
    else if (b.steps) { n = h("ol", { class: "steps" }); b.steps.forEach(st => n.append(h("li", {}, h("div", {}, html("b", {}, md(st.t)), st.sub ? html("small", {}, md(st.sub)) : null)))); }
    else if (b.list) { n = h("ul", { class: "plain" }); b.list.forEach(t => n.append(html("li", {}, md(t)))); }
    else if (b.rows) {
      n = h("div", { class: "rows" });
      b.rows.forEach(r => { const d = h("details", {}, h("summary", {}, h("span", { class: "t" }, r.title), r.meta ? h("span", { class: "m" }, r.meta) : null)); let built = false; d.addEventListener("toggle", () => { if (!d.open || built) return; built = true; d.append(html("div", { class: "rb" }, r.body)); }); n.append(d); });
    }
    else if (b.html) n = html("div", { class: "prose" }, b.html);
    else if (b.pic) n = pic(b.pic);
    // The list of changes. A row opens in place to a short, plain account of the change, with ways
    // on to how it works and to its code; it never jumps the reader into the diff.
    else if (b.overview) {
      n = h("div", { class: "ov" });
      const hasHow = SPEC.questions.some(x => (x.blocks || []).some(y => y.how));
      SPEC.changes.forEach((c, j) => {
        const sum = h("summary", {}, h("span", { class: "n" }, String(j + 1)), h("div", { class: "ovt" }, h("b", {}, c.title), html("small", {}, md(c.after || ""))),
          h("span", { class: "ovk" }, (c.kind || "change") + (c.risk && c.risk.level !== "low" ? " · " + c.risk.level + " risk" : "")));
        const body = h("div", { class: "ovb" });
        if (c.plain) body.append(html("p", { class: "ovp" }, md(c.plain)));
        if (c.before && c.after) body.append(h("div", { class: "ovba" }, h("div", { class: "was" }, h("span", {}, "Before"), html("p", {}, md(c.before))), h("i", { "aria-hidden": "true" }, "→"), h("div", { class: "now" }, h("span", {}, "After"), html("p", {}, md(c.after)))));
        const facts = h("dl", { class: "ovf" }), fact = (k, v, cls) => facts.append(h("div", cls ? { class: cls } : {}, h("dt", {}, k), html("dd", {}, v)));
        fact("Why", c.why ? md(c.why) : "Not stated in the commit or PR.", c.why ? "" : "unknown");
        if (c.risk) fact("Risk", `<span class="risk ${c.risk.level}">${c.risk.level}</span> ${md(c.risk.t)}`);
        body.append(facts);
        const acts = h("div", { class: "ova" });
        if (hasHow && c.how) acts.append(h("button", { type: "button", onclick: () => go("h-" + c.id) }, "How it works ↓"));
        acts.append(h("button", { type: "button", onclick: () => go("c-" + c.id) }, h("span", {}, "See the code"), h("span", { class: "num" }, ` · ${c.files.length} file${c.files.length === 1 ? "" : "s"} · `, h("span", { class: "add" }, "+" + c.add), " ", h("span", { class: "del" }, "−" + c.del))));
        body.append(acts);
        n.append(h("details", { class: "ovd", id: "o-" + c.id, style: "--c:" + colorOf(c.id) }, sum, body));
      });
    }
    // How each change works now: a few ordered steps of what the code does, each pointing at its line.
    else if (b.how) {
      n = h("div", { class: "how" });
      const rest = [];
      SPEC.changes.forEach((c, j) => {
        if (!c.how) { rest.push([c, j]); return; }
        const ol = h("ol", { class: "hows" });
        c.how.forEach(st => {
          const li = h("li", {}, html("p", {}, md(st.t)));
          if (st.at) li.append(h("button", { type: "button", class: "hcode", title: st.at + (st.line ? ":" + st.line : ""), onclick: () => openFile({ at: st.at, line: st.line, change: c.id }) }, (st.code || st.at.split("/").pop()) + (st.line ? " :" + st.line : "")));
          ol.append(li);
        });
        n.append(h("article", { class: "howc", id: "h-" + c.id, style: "--c:" + colorOf(c.id), tabindex: "-1" },
          h("header", {}, h("span", { class: "n" }, String(j + 1)), h("b", {}, c.title), h("button", { type: "button", class: "lnk", onclick: () => go("c-" + c.id) }, "code ↓")), ol));
      });
      if (rest.length) n.append(h("ul", { class: "howrest" }, ...rest.map(([c, j]) => h("li", { style: "--c:" + colorOf(c.id) }, h("span", { class: "n" }, String(j + 1)), h("span", {}, h("b", {}, c.title + ": "), html("span", {}, md(c.after || c.what || "")))))));
    }
    else if (b.changes) { n = h("div", { class: "stack" }); SPEC.changes.forEach((c, j) => n.append(changeCard(c, j))); }
    else if (b.where) {
      n = h("ol", { class: "where" });
      b.where.forEach(w => n.append(h("li", {}, h("div", {}, h("button", { type: "button", onclick: () => openFile(w) }, w.at + (w.line ? ":" + w.line : "")), w.change ? h("span", { class: "wc", style: "color:" + colorOf(w.change) }, "change " + changeNo(w.change)) : null, html("p", {}, md(w.t))))));
    }
    // Things a reviewer should confirm personally (kept to three: a forcing function, not a form).
    else if (b.confirm) { n = h("ul", { class: "confirm" }); b.confirm.forEach((t, i) => { const id = "cf-" + (++uid); n.append(h("li", {}, h("input", { type: "checkbox", id }), html("label", { for: id }, md(t)))); }); }
    // Questions only the author can answer.
    else if (b.ask) { n = h("ul", { class: "ask" }); b.ask.forEach(t => n.append(html("li", {}, md(t)))); }
    // How much of the change needs reading, computed from the diff by the build.
    else if (b.budget) {
      const g = SPEC.budget || { read: 0, total: 0, skim: [] }, fmt = x => x.toLocaleString("en-US");
      n = h("div", { class: "budget" }, html("p", {}, `About <strong>${fmt(g.read)}</strong> of ${fmt(g.total)} changed lines need reading.`));
      if (g.skim.length) { const p = html("p", { class: "skim" }, "<b>Safe to skim:</b> " + g.skim.map(s => `${s.files} ${s.label} file${s.files > 1 ? "s" : ""} (${fmt(s.lines)} lines)`).join(", ") + ". "); if (document.getElementById("other") || SPEC.others?.length) p.append(h("a", { href: "#other", onclick: e => { e.preventDefault(); go("other"); } }, "Other files")); n.append(p); }
    }
    // A worked example: real values, one row marked (concrete first, then the rule).
    else if (b.trace) {
      const t = b.trace, tb = h("tbody");
      t.rows.forEach((r, i) => tb.append(h("tr", { class: i === t.mark ? "mark" : "" }, ...r.map((c, j) => h(j === 0 ? "th" : "td", j === 0 ? { scope: "row" } : {}, String(c))))));
      n = h("div", { class: "trace", role: "region", "aria-label": t.label || "Worked example", tabindex: "0" }, h("table", {}, h("thead", {}, h("tr", {}, ...t.cols.map(c => h("th", { scope: "col" }, c)))), tb));
    }
    else if (b.otherFiles) { n = h("div", { class: "stack" }); (SPEC.others || []).forEach(o => n.append(h("h3", { class: "h3" }, `${o.role} · ${o.files.length} file${o.files.length === 1 ? "" : "s"}`), o.note ? html("p", { class: "why" }, md(o.note)) : null, fileList(o.files, "var(--muted)"))); }
    if (!n) return null;
    if (b.level === "shallow") n.classList.add("shallow");
    return n;
  }

  function theme(el) {
    const KEY = "explainer-theme"; let cur = "auto";
    try { cur = localStorage.getItem(KEY) || "auto"; } catch (e) {}
    const set = m => { cur = m; if (m === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = m; el.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === m)); try { localStorage.setItem(KEY, m); } catch (e) {} };
    [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].forEach(([m, t]) => el.append(h("button", { type: "button", "data-m": m, onclick: () => set(m) }, t)));
    set(cur);
  }

  // Jump to an element: open the sections around it, then scroll and focus.
  function go(id) {
    const el = document.getElementById(id); if (!el) return;
    reveal(el);
    try { history.pushState(null, "", "#" + id); } catch (e) {}
    requestAnimationFrame(() => { el.scrollIntoView({ block: "start" }); el.focus?.({ preventScroll: true }); drawCharts(); });
  }

  function render(spec) {
    SPEC = spec;
    document.title = spec.title || spec.brand.name;
    const shell = h("div", { class: "shell" });
    // One control opens or closes every question's In-depth section at once.
    const sw = h("button", { type: "button", class: "exall", "aria-pressed": "false", onclick: () => { const groups = [...document.querySelectorAll("details.dgroup")], open = !groups.every(g => g.open); groups.forEach(g => { g.open = open; }); } }, "Expand all");
    const toc = h("nav", { "aria-label": "Contents" }), th = h("div", { class: "sw three", role: "group", "aria-label": "Colour theme" });
    const menu = h("details", { class: "menu", open: "" }, h("summary", {}, "Contents"), h("div", { class: "panel" }, toc, h("div", { class: "foot" }, h("div", { class: "lbl" }, "Theme"), th)));
    // Desktop always shows the contents; a phone opens them from the bar.
    const phone = matchMedia("(max-width:900px)");
    phone.addEventListener("change", () => { menu.open = !phone.matches; });
    shell.append(h("aside", {}, h("div", { class: "in" }, html("div", { class: "brand" }, esc(spec.brand.name) + (spec.brand.sub ? `<small>${esc(spec.brand.sub)}</small>` : "")), sw, menu)));
    const main = h("main", { id: "main", tabindex: "-1" }); shell.append(main);
    document.body.append(h("a", { class: "skip", href: "#main" }, "Skip to content"), shell);
    // A short headline, then the detail in a lede the reader can take or leave.
    main.append(html("h1", {}, md(spec.answer)));
    if (spec.lede) main.append(html("p", { class: "lede" }, md(spec.lede)));
    if (spec.sub1) main.append(h("p", { class: "sub1" }, spec.sub1));
    // The reader's next step, then what was and wasn't verified: both on the first screen.
    if (spec.move) main.append(h("div", { class: "move" }, h("span", { class: "lbl" }, "Your move"), html("p", {}, md(spec.move))));
    if (spec.status) {
      const st = spec.status, strip = h("div", { class: "status", "aria-label": "Verification" });
      st.items.forEach(([state, count]) => { const [lab, t, solid] = STATE[state] || [state, "blue"]; strip.append(h("span", { class: "chip" + (solid ? " solid" : ""), style: `--tone:var(--c-${t})` }, `${count} ${lab.toLowerCase()}`)); });
      if (st.note) strip.append(h("span", { class: "snote" }, st.note));
      if (st.sources) strip.append(h("a", { href: "#sources", class: "snote", onclick: e => { e.preventDefault(); go("sources"); } }, `${st.sources} source${st.sources > 1 ? "s" : ""}`));
      if (st.checkedOn) strip.append(h("span", { class: "snote" }, "checked " + st.checkedOn));
      main.append(strip);
    }
    const tocLink = (id, title, cls, color, n) => { const a = h("a", { href: "#" + id, class: cls || "", "data-t": id, onclick: e => { e.preventDefault(); if (matchMedia("(max-width:900px)").matches) menu.open = false; go(id); } }); if (color) a.append(h("span", { class: "d", style: "--c:" + color }, n || "")); a.append(title); toc.append(a); };
    spec.questions.forEach((q, i) => {
      const color = `var(--c-${q.color})`;
      tocLink(q.id, q.q, "", color, String(i + 1));
      const sec = h("section", { class: "q", id: q.id, style: "--qc:" + color, tabindex: "-1" }, h("h2", {}, h("span", { class: "qn", "aria-hidden": "true" }, String(i + 1).padStart(2, "0")), q.q), html("div", { class: "lead" }, q.summary));
      const shared = [], deep = [];
      if (q.pic) shared.push(pic(q.pic));
      (q.blocks || []).forEach(b => { const n = block(b); if (!n) return; (b.level === "deep" ? deep : shared).push(n);
        if (b.changes) SPEC.changes.forEach((c, j) => tocLink("c-" + c.id, c.title, "sub deep", colorOf(c.id), String(j + 1)));
        else if (b.toc) { n.id = n.id || b.id || q.id + "-" + b.toc.toLowerCase().replace(/[^a-z0-9]+/g, "-"); tocLink(n.id, b.toc, "sub " + (b.level === "deep" ? "deep" : "")); } });
      shared.forEach(n => n && sec.append(n));
      // In depth for this question only, collapsed. Its label lists what is inside, so the reader knows whether to open it.
      const body = h("div", { class: "dbody" });
      if (q.depth) body.append(html("div", { class: "prose" }, q.depth));
      if (q.deepPic) body.append(pic(q.deepPic));
      deep.forEach(n => body.append(n));
      if (body.children.length) {
        // The label is the section's own headings, or else the opening words of its text.
        const heads = deep.filter(n => n.matches && n.matches("h3")).map(n => n.textContent.replace(/,? in reading order$/i, ""));
        const opening = q.depth ? q.depth.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 10).join(" ").replace(/[.,;:]$/, "") + "…" : "";
        const label = heads.length ? heads.slice(0, 4).join(" · ") : opening || "more detail";
        const dg = h("details", { class: "dgroup" }, h("summary", {}, h("span", { class: "dl" }, "In depth"), h("span", { class: "dp" }, label)), body);
        dg.addEventListener("toggle", () => { drawCharts(); syncAll(); });
        sec.append(dg);
      }
      main.append(sec);
    });
    (spec.appendix || []).forEach(a => {
      const sec = h("section", { class: "q appendix " + (a.level === "deep" ? "deep" : ""), id: a.id, style: "--qc:var(--muted)", tabindex: "-1" }, h("h2", {}, a.title));
      a.blocks.forEach(b => { const n = block(b); if (n) sec.append(n); }); main.append(sec); tocLink(a.id, a.title, a.level === "deep" ? "deep" : "");
    });
    if (spec.sources && spec.sources.length) {
      const sec = h("section", { class: "q appendix", id: "sources", style: "--qc:var(--muted)", tabindex: "-1" }, h("h2", {}, "Sources"));
      const ol = h("ol", { class: "src" }); spec.sources.forEach(x => ol.append(h("li", {}, x.url && /^(https?:|#)/.test(x.url) ? h("a", { href: x.url, target: "_blank", rel: "noopener" }, x.label) : x.label, x.note ? " — " + x.note : ""))); sec.append(ol);
      main.append(sec); tocLink("sources", "Sources", "");
    }
    // What the page covers, on every page: range, how facts were checked, build date.
    const r = spec.range, foot = [r ? `${r.base}..${r.head}${r.branch ? " on " + r.branch : ""}` : null, spec.checked, spec.built ? "Built " + spec.built : null].filter(Boolean).join(" · ");
    if (foot) main.append(h("p", { class: "checked pagefoot" }, foot));
    main.append(h("div", { id: "end", "aria-hidden": "true" }));

    // The Expand all button follows the sections' state.
    syncAll = () => { const groups = [...document.querySelectorAll("details.dgroup")], all = groups.length && groups.every(g => g.open); sw.textContent = all ? "Collapse all" : "Expand all"; sw.setAttribute("aria-pressed", String(!!all)); };
    // The hash is a target id; older links ("#depth", "#depth/c-x", "#summary/why") still work, and "#depth" opens everything.
    const hash = decodeURIComponent(location.hash.slice(1)), parts = hash.split("/"), mode = parts[0], target = ["depth", "summary"].includes(mode) ? parts.slice(1).join("/") : hash;
    const tEl = target && document.getElementById(target);
    if (mode === "depth" && !target) document.querySelectorAll("details.dgroup").forEach(g => { g.open = true; });
    if (tEl) reveal(tEl);
    syncAll();
    theme(th);
    if (phone.matches) menu.open = false;
    // Active entry: the last visible section or card whose top has passed the top band.
    const targets = [...main.querySelectorAll("section.q,.chg")];
    const mark = () => { const band = (matchMedia("(max-width:900px)").matches ? document.querySelector("aside").offsetHeight : 0) + 40; let cur = null; for (const t of targets) { if (t.offsetParent !== null && t.getBoundingClientRect().top <= band) cur = t; } toc.querySelectorAll("a").forEach(a => { const on = !!cur && a.dataset.t === cur.id; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current"); }); };
    addEventListener("scroll", mark, { passive: true });
    new ResizeObserver(() => { drawCharts(); mark(); }).observe(main);
    drawCharts();
    // For scripts/shot.mjs: ?open=1 opens every noted file, ?y=N scrolls; data-h/-overflow report size.
    const qs = new URLSearchParams(location.search);
    // ?expand=1 opens every In-depth section; ?open=1 also opens every noted file.
    if (qs.get("expand") || qs.get("open")) { document.querySelectorAll("details.dgroup").forEach(g => { g.open = true; }); syncAll(); }
    if (qs.get("open")) document.querySelectorAll(".chg details[data-path]").forEach(d => { if (noteCount(d._file)) { reveal(d); ensureDiff(d); } });
    drawCharts();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (tEl) tEl.scrollIntoView({ block: "start" });
      const d = document.documentElement; d.dataset.h = String(Math.ceil(d.scrollHeight)); d.dataset.overflow = String(Math.max(0, d.scrollWidth - innerWidth)); mark();
      // Headless screenshots ignore scrolling, so a slice is taken by shifting the page up instead.
      if (qs.get("y")) { d.style.overflow = "hidden"; shell.style.transform = `translateY(-${+qs.get("y")}px)`; }
    }));
  }
  // go, openFile and reveal are for scripts/serve.mjs's question panel, which points back into the page.
  window.EX = { render, chart, h, s, html, md, esc, text, go, openFile, reveal };
})();
