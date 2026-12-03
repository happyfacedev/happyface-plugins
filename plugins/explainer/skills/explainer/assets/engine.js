// explainer engine. Renders window.SPEC (JSON, prepared by scripts/build.mjs) into the
// rail + questions format. Custom pictures come from window.PICS[id](EX) → SVG/HTML node.
(function () {
  const h = (tag, a = {}, ...kids) => { const n = document.createElement(tag); for (const k in a) { if (k.startsWith("on")) n.addEventListener(k.slice(2), a[k]); else if (a[k] != null) n.setAttribute(k, a[k]); } kids.forEach(c => c != null && n.append(c)); return n; };
  const html = (tag, a, str) => { const n = h(tag, a); n.innerHTML = str; return n; };
  const esc = t => String(t).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<mark>$1</mark>").replace(/`([^`]+)`/g, "<code>$1</code>");
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, a = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); kids.forEach(c => n.append(c)); return n; };
  const text = (x, y, t, a = {}) => s("text", { x, y, fill: "var(--ink)", "font-size": 14, "font-family": "inherit", ...a }, t);
  const fmtv = (f, v) => !f ? String(v) : f === "k" ? (v ? v / 1000 + "k" : "0") : f.replace("{v}", v);
  const COLORS = ["blue", "violet", "orange", "sky", "plum", "teal"];

  // Line chart on one scale. Labels near the right edge must use anchor "end".
  function chart(c) {
    const W = 760, H = c.h || 340, L = c.left || 64, R = 24, T = 24, Bm = 50;
    const X = v => L + (v - c.x[0]) / (c.x[1] - c.x[0]) * (W - L - R), Y = v => H - Bm - (v - c.y[0]) / (c.y[1] - c.y[0]) * (H - T - Bm);
    const col = v => v && !v.startsWith("var(") && /^[a-z]+$/.test(v) ? `var(--c-${v})` : v;
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": c.label || "" });
    (c.yticks || []).forEach(v => svg.append(s("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--line)" }), text(L - 10, Y(v) + 4, fmtv(c.yfmt, v), { "text-anchor": "end", "font-size": 12, fill: "var(--muted)" })));
    (c.xticks || []).forEach(v => svg.append(s("line", { x1: X(v), x2: X(v), y1: H - Bm, y2: H - Bm + 5, stroke: "var(--line)" }), text(X(v), H - Bm + 20, fmtv(c.xfmt, v), { "text-anchor": "middle", "font-size": 12, fill: "var(--muted)" })));
    svg.append(s("line", { x1: L, x2: W - R, y1: H - Bm, y2: H - Bm, stroke: "var(--muted)" }));
    if (c.xlabel) svg.append(text((L + W - R) / 2, H - 8, c.xlabel, { "text-anchor": "middle", "font-size": 12.5, fill: "var(--muted)" }));
    if (c.ylabel) svg.append(text(L, T - 8, c.ylabel, { "font-size": 12.5, fill: "var(--muted)" }));
    (c.areas || []).forEach(a => { const top = a.top.map(([x, y]) => `${X(x)},${Y(y)}`), bot = a.bottom.map(([x, y]) => `${X(x)},${Y(y)}`).reverse(); svg.append(s("polygon", { points: [...top, ...bot].join(" "), fill: col(a.color), opacity: a.opacity ?? .15 })); });
    (c.vlines || []).forEach(v => { svg.append(s("line", { x1: X(v.x), x2: X(v.x), y1: T, y2: H - Bm, stroke: col(v.color) || "var(--muted)", "stroke-dasharray": "4 4" })); if (v.label) svg.append(text(X(v.x) + (v.anchor === "end" ? -8 : 8), T + 14, v.label, { "font-size": 12.5, fill: col(v.color) || "var(--muted)", "text-anchor": v.anchor || "start" })); });
    (c.series || []).forEach(sr => {
      svg.append(s("polyline", { points: sr.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" "), fill: "none", stroke: col(sr.color), "stroke-width": sr.width || 2.5, "stroke-dasharray": sr.dash || "none", "stroke-linejoin": "round" }));
      if (sr.label) { const [lx, ly] = sr.at || sr.pts[sr.pts.length - 1]; svg.append(text(X(lx) + (sr.dx ?? 8), Y(ly) + (sr.dy ?? 4), sr.label, { fill: col(sr.color), "font-weight": 600, "font-size": 13.5, "text-anchor": sr.anchor || "start" })); }
    });
    (c.dots || []).forEach(d => { svg.append(s("circle", { cx: X(d.x), cy: Y(d.y), r: d.r ?? 5, fill: col(d.color) || "none" })); if (d.label) svg.append(text(X(d.x) + (d.dx ?? 10), Y(d.y) + (d.dy ?? 4), d.label, { "font-size": 13, fill: col(d.tcolor) || "var(--ink)", "text-anchor": d.anchor || "start", "font-weight": 600 })); });
    return svg;
  }

  const tone = v => v ? (v.startsWith("var(") ? v : `var(--c-${v})`) : "var(--qc)";
  // Horizontal bars to one scale: rows of [label, parts…].
  function bars(p) {
    const rows = p.rows, colors = (p.colors || ["teal", "rose", "blue"]).map(tone);
    const notes = rows.map(r => r.note ?? r.parts.join(" · "));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    // Size the label column and the value margin from the text so nothing is cut off.
    const L = p.labelWidth || clamp(Math.max(...rows.map(r => r.label.length)) * 7.6 + 30, 110, 320);
    const W = 760, R = clamp(Math.max(...notes.map(t => t.length)) * 7.6 + 24, 60, 280), rowH = 40, H = rows.length * rowH + 20;
    const max = p.max || Math.max(...rows.map(r => r.parts.reduce((a, b) => a + b, 0)));
    const X = v => (v / max) * (W - L - R);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": p.label || "" });
    rows.forEach((r, i) => {
      const y = 10 + i * rowH; let x = L;
      svg.append(text(L - 14, y + 19, r.label, { "text-anchor": "end", "font-size": 13.5, "font-weight": 600 }));
      r.parts.forEach((v, j) => { const w = X(v); if (w > 0) svg.append(s("rect", { x, y: y + 5, width: Math.max(w, 2), height: 20, rx: 3, fill: colors[j % colors.length], opacity: j ? .75 : 1 })); x += w; });
      svg.append(text(x + 10, y + 19, notes[i], { "font-size": 12.5, fill: "var(--muted)", "font-family": "var(--mono)" }));
    });
    const wrap = h("div", { class: "pic-bars" }, svg);
    if (p.legend) wrap.append(h("div", { class: "legend" }, ...p.legend.map((t, j) => h("span", {}, h("i", { style: "background:" + colors[j % colors.length] }), t))));
    return wrap;
  }
  // Boxes in a row joined by arrows; an optional box hangs under one step ("below": index).
  function flow(p) {
    const n = p.steps.length, W = 760, gap = 44, bw = (W - 40 - gap * (n - 1)) / n, bh = 66, hasBelow = p.below && p.below.index != null;
    const H = hasBelow ? 210 : 106;
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": p.label || "" });
    const box = (x, y, st) => { const c = tone(st.color); svg.append(s("rect", { x, y, width: bw, height: bh, rx: 10, fill: "var(--card)", stroke: c, "stroke-width": 2, "stroke-dasharray": st.dashed ? "5 4" : "none" })); svg.append(text(x + bw / 2, y + (st.sub ? 28 : 38), st.t, { "text-anchor": "middle", "font-weight": 600, "font-size": 14.5 })); if (st.sub) svg.append(text(x + bw / 2, y + 48, st.sub, { "text-anchor": "middle", "font-size": 12.5, fill: "var(--muted)" })); };
    const arrow = (x1, y1, x2, y2) => { svg.append(s("line", { x1, y1, x2, y2, stroke: "var(--muted)", "stroke-width": 2 })); const a = Math.atan2(y2 - y1, x2 - x1), k = 8; svg.append(s("path", { d: `M${x2},${y2} L${x2 - k * Math.cos(a - .45)},${y2 - k * Math.sin(a - .45)} L${x2 - k * Math.cos(a + .45)},${y2 - k * Math.sin(a + .45)} z`, fill: "var(--muted)" })); };
    p.steps.forEach((st, i) => { const x = 20 + i * (bw + gap); box(x, 20, st); if (i < n - 1) arrow(x + bw + 4, 20 + bh / 2, x + bw + gap - 4, 20 + bh / 2); });
    if (hasBelow) { const x = 20 + p.below.index * (bw + gap); arrow(x + bw / 2, 20 + bh + 4, x + bw / 2, 124); box(x, 128, p.below); }
    return svg;
  }
  // Two panels side by side: before → after (or any A → B).
  function compare(p) {
    const panel = side => h("div", { class: "cmp-p", style: "--pc:" + tone(side.color) }, h("div", { class: "cmp-t" }, side.title),
      ...(side.rows || []).map(r => h("div", { class: "cmp-r" }, html("b", {}, md(r.t)), r.sub ? html("small", {}, md(r.sub)) : null)));
    return h("div", { class: "cmp", role: "img", "aria-label": p.label || "" }, panel(p.left), h("div", { class: "cmp-a" }, "→"), panel(p.right));
  }

  function pic(p) {
    if (!p) return null;
    if (p.kind === "chart") return chart(p);
    if (p.kind === "bars") return bars(p);
    if (p.kind === "flow") return flow(p);
    if (p.kind === "compare") return compare(p);
    if (p.kind === "custom") { const f = (window.PICS || {})[p.id]; if (!f) return h("p", { class: "checked" }, "Missing picture: " + p.id); return f(EX); }
    return null;
  }

  // ---- code-change parts ----
  let SPEC;
  const colorOf = id => `var(--c-${COLORS[Math.max(0, (SPEC.changes || []).findIndex(c => c.id === id)) % COLORS.length]})`;
  function fileRow(f, color) {
    const d = h("details", { style: "--c:" + color, "data-path": f.path });
    const notes = Object.keys(f.notes || {}).length;
    d.append(h("summary", {}, h("span", { class: "t" }, f.path + (f.status === "added" ? "  (new)" : f.status === "deleted" ? "  (deleted)" : "")), notes ? h("span", { class: "tagn" }, notes + " note" + (notes > 1 ? "s" : "")) : null, h("span", { class: "num" }, h("span", { class: "add" }, "+" + f.add), " ", h("span", { class: "del" }, "−" + f.del))));
    let built = false;
    d.addEventListener("toggle", () => {
      if (!d.open || built) return; built = true;
      const tb = h("tbody");
      f.lines.forEach(l => {
        if (l.gap) { tb.append(h("tr", { class: "gap" }, h("td", { colspan: 4 }, "⋯"))); return; }
        tb.append(h("tr", { class: l.k === "+" ? "a" : l.k === "-" ? "r" : "" }, h("td", { class: "ln" }, l.k !== "+" ? String(l.o) : ""), h("td", { class: "ln" }, l.k !== "-" ? String(l.n) : ""), h("td", { class: "mk" }, l.k === " " ? " " : l.k), h("td", { class: "tx" }, l.t || " ")));
        const note = l.k === "-" ? f.notes["o" + l.o] : f.notes["n" + l.n];
        if (note) tb.append(h("tr", { class: "note" }, html("td", { colspan: 4 }, "<span>" + md(note) + "</span>")));
      });
      d.append(h("div", { class: "code" }, h("table", {}, tb)));
    });
    return d;
  }
  const fileList = (files, color) => { const box = h("div", { class: "rows files" }); files.forEach(f => box.append(fileRow(f, color))); return box; };
  function changeCard(c, i) {
    const color = colorOf(c.id);
    const meta = h("div", { class: "meta" }, h("span", {}, c.kind ? c.kind[0].toUpperCase() + c.kind.slice(1) : ""), h("span", { class: "num" }, h("span", { class: "add" }, "+" + c.add), " ", h("span", { class: "del" }, "−" + c.del)), h("span", {}, c.files.length + " file" + (c.files.length === 1 ? "" : "s")));
    if (c.risk && c.risk.level !== "low") meta.append(h("span", { class: "risk " + c.risk.level }, c.risk.level + " risk"));
    const body = h("div", { class: "body" }, html("p", {}, md(c.what || "")));
    if (c.before && c.after) body.append(h("div", { class: "ba" }, h("div", {}, h("span", {}, "Before"), html("p", { style: "margin:0" }, md(c.before))), h("i", {}, "→"), h("div", {}, h("span", {}, "After"), html("p", { style: "margin:0" }, md(c.after)))));
    if (c.why) body.append(html("p", { class: "why" }, "<b>Why:</b> " + md(c.why)));
    if (c.risk) body.append(html("p", { class: "why" }, `<b>Risk (${c.risk.level}):</b> ` + md(c.risk.t)));
    body.append(fileList(c.files, color));
    return h("article", { class: "chg", id: "c-" + c.id, style: "--c:" + color }, h("header", {}, h("span", { class: "n" }, String(i + 1)), h("div", {}, h("h4", {}, c.title), meta)), body);
  }
  function openFile(path) { const d = document.querySelector(`details[data-path="${CSS.escape(path)}"]`); if (!d) return; d.open = true; d.scrollIntoView({ block: "start" }); d.querySelector("summary").focus({ preventScroll: true }); }

  const STATE = { passed: ["Passed", "teal"], reported: ["Reported", "teal"], partial: ["Partial", "orange"], failed: ["Failed", "rose"], skipped: ["Skipped", "orange"], "not run": ["Not run", "rose"] };
  let setDepth = () => {};
  function block(b) {
    let n;
    if (b.h3) n = h("div", { class: "h3" }, b.h3);
    else if (b.items) { n = h("div", { class: "items" }); b.items.forEach(i => n.append(h("div", { class: "item" }, h("span", { class: "chip", style: `--tone:var(--c-${i.tone || "blue"})` }, i.chip), h("div", {}, html("b", {}, md(i.t)), i.sub ? html("small", {}, md(i.sub)) : null)))); }
    else if (b.checks) { n = h("div", { class: "items" }); b.checks.forEach(c => { const [lab, tone] = STATE[c.state] || [c.state, "blue"]; n.append(h("div", { class: "item" }, h("span", { class: "chip", style: `--tone:var(--c-${tone})` }, lab), h("div", {}, html("b", {}, md(c.t)), c.sub ? html("small", {}, md(c.sub)) : null))); }); }
    else if (b.steps) { n = h("div", { class: "steps" }); b.steps.forEach(st => n.append(h("div", {}, h("div", {}, html("b", {}, md(st.t)), st.sub ? html("small", {}, md(st.sub)) : null)))); }
    else if (b.list) { n = h("ul", { class: "plain" }); b.list.forEach(t => n.append(html("li", {}, md(t)))); }
    else if (b.rows) {
      n = h("div", { class: "rows" });
      b.rows.forEach(r => { const d = h("details", {}, h("summary", {}, h("span", { class: "t" }, r.title), r.meta ? h("span", { class: "m" }, r.meta) : null)); let built = false; d.addEventListener("toggle", () => { if (!d.open || built) return; built = true; d.append(html("div", { class: "rb" }, r.body)); }); n.append(d); });
    }
    else if (b.html) n = html("div", { class: "prose" }, b.html);
    else if (b.pic) n = pic(b.pic);
    else if (b.overview) {
      n = h("div", { class: "ov" });
      SPEC.changes.forEach((c, j) => n.append(h("a", { href: "#c-" + c.id, style: "--c:" + colorOf(c.id), onclick: e => { e.preventDefault(); setDepth("depth"); requestAnimationFrame(() => document.getElementById("c-" + c.id).scrollIntoView({ block: "start" })); } },
        h("span", { class: "n" }, String(j + 1)), h("div", {}, h("b", {}, c.title), html("small", {}, md(c.after || ""))), h("span", { class: "num" }, h("span", { class: "add" }, "+" + c.add), " ", h("span", { class: "del" }, "−" + c.del)))));
    }
    else if (b.changes) { n = h("div", { class: "stack" }); SPEC.changes.forEach((c, j) => n.append(changeCard(c, j))); }
    else if (b.where) {
      n = h("div", { class: "where" });
      b.where.forEach((w, k) => n.append(h("div", {}, h("span", { class: "n", style: "--c:" + (w.change ? colorOf(w.change) : "var(--qc)") }, String(k + 1)), h("div", {}, h("button", { type: "button", onclick: () => openFile(w.at) }, w.at + (w.line ? ":" + w.line : "")), html("p", {}, md(w.t))))));
    }
    else if (b.otherFiles) { n = h("div", { class: "stack" }); (SPEC.others || []).forEach(o => n.append(h("div", { class: "h3" }, o.role + (o.note ? " · " + o.note : "")), fileList(o.files, "var(--muted)"))); }
    if (!n) return null;
    if (b.level) n.classList.add(b.level);
    return n;
  }

  function theme(el) {
    const KEY = "explainer-theme"; let cur = "auto";
    try { cur = localStorage.getItem(KEY) || "auto"; } catch (e) {}
    const set = m => { cur = m; if (m === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = m; el.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === m)); try { localStorage.setItem(KEY, m); } catch (e) {} };
    [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].forEach(([m, t]) => el.append(h("button", { type: "button", "data-m": m, onclick: () => set(m) }, t)));
    set(cur);
  }

  function render(spec) {
    SPEC = spec;
    document.title = spec.title || spec.brand.name;
    const shell = h("div", { class: "shell" });
    const sw = h("div", { class: "sw", role: "group", "aria-label": "Level of detail" }), toc = h("nav", { "aria-label": "Contents" }), th = h("div", { class: "sw three", role: "group", "aria-label": "Colour theme" });
    shell.append(h("aside", {}, h("div", { class: "in" }, html("div", { class: "brand" }, esc(spec.brand.name) + (spec.brand.sub ? `<small>${esc(spec.brand.sub)}</small>` : "")), sw, h("div", { class: "lbl contents" }, "Contents"), toc, h("div", { class: "foot" }, h("div", { class: "lbl" }, "Theme"), th))));
    const main = h("main"); shell.append(main); document.body.append(shell);
    main.append(html("h1", {}, md(spec.answer)));
    if (spec.sub1) main.append(h("p", { class: "sub1" }, spec.sub1));
    const tocLink = (id, title, cls, color, n) => { const a = h("a", { href: "#" + id, class: cls || "", "data-t": id }); if (color) a.append(h("span", { class: "d", style: "--c:" + color }, n || "")); a.append(title); toc.append(a); };
    spec.questions.forEach((q, i) => {
      const color = `var(--c-${q.color})`;
      tocLink(q.id, q.q, "", color, String(i + 1));
      const sec = h("section", { class: "q", id: q.id, style: "--qc:" + color }, h("span", { class: "qn" }, "QUESTION " + (i + 1)), h("h2", {}, q.q), html("div", { class: "lead" }, q.summary));
      if (q.depth) sec.append(html("div", { class: "deep prose" }, q.depth));
      if (q.pic) { const p = pic(q.pic); if (p) sec.append(p); }
      if (q.deepPic) { const p = pic(q.deepPic); if (p) { p.classList.add("deep"); sec.append(p); } }
      (q.blocks || []).forEach(b => {
        const n = block(b); if (!n) return; sec.append(n);
        if (b.changes) SPEC.changes.forEach((c, j) => tocLink("c-" + c.id, c.title, "sub " + (b.level || ""), colorOf(c.id), String(j + 1)));
        else if (b.toc) { n.id = n.id || q.id + "-" + b.toc.toLowerCase().replace(/[^a-z0-9]+/g, "-"); tocLink(n.id, b.toc, "sub " + (b.level || "")); }
      });
      main.append(sec);
    });
    (spec.appendix || []).forEach(a => {
      const sec = h("section", { class: "q " + (a.level || ""), id: a.id, style: "--qc:var(--muted)" }, h("span", { class: "qn" }, a.kicker || "APPENDIX"), h("h2", {}, a.title));
      a.blocks.forEach(b => { const n = block(b); if (n) sec.append(n); }); main.append(sec); tocLink(a.id, a.title, a.level || "");
    });
    if (spec.sources && spec.sources.length) {
      const sec = h("section", { class: "q", id: "sources", style: "--qc:var(--muted)" }, h("span", { class: "qn" }, "SOURCES"), h("h2", {}, "Sources"));
      if (spec.checked) sec.append(h("p", { class: "checked" }, spec.checked));
      const ol = h("ol", { class: "src" }); spec.sources.forEach(x => ol.append(h("li", {}, x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener" }, x.label) : x.label, x.note ? " — " + x.note : ""))); sec.append(ol);
      main.append(sec); tocLink("sources", "Sources", "");
    }
    const set = m => { document.documentElement.dataset.depth = m; sw.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === m)); try { history.replaceState(null, "", "#" + m); } catch (e) {} };
    [["summary", "Summary"], ["depth", "In depth"]].forEach(([m, t]) => sw.append(h("button", { type: "button", "data-m": m, onclick: () => set(m) }, t)));
    set(location.hash === "#depth" ? "depth" : "summary"); setDepth = set;
    theme(th);
    // Rendered height, for scripts/shot.mjs.
    requestAnimationFrame(() => { const d = document.documentElement; d.dataset.h = String(Math.ceil(d.scrollHeight)); d.dataset.overflow = String(Math.max(0, d.scrollWidth - window.innerWidth)); });
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) toc.querySelectorAll("a").forEach(a => a.classList.toggle("on", a.dataset.t === e.target.id)); }), { rootMargin: "-30% 0px -65% 0px" });
    main.querySelectorAll("section.q,.chg,[id]").forEach(x => x.id && io.observe(x));
  }
  window.EX = { render, chart, h, s, html, md, esc, text };
})();
