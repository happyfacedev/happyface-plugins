// explainer question panel, added by scripts/serve.mjs. A conversation on the right of the page:
// point at a block (hover it and press Ask) or select words, ask, and a small local model answers
// from the page. Answers link back into the page; parts that were asked about carry a marker.
(function () {
  const C = window.CHAT; if (!C || !window.EX) return;
  const { h, md, esc } = EX;
  const $ = s => document.querySelector(s), main = $("#main");
  const squash = t => String(t || "").replace(/\s+/g, " ").trim();
  const WIDE = matchMedia("(min-width:1240px)"), TOUCH = matchMedia("(hover:none)").matches;
  let msgs = (C.saved.msgs || []).map(m => ({ ...m, done: true })), rev = C.saved.rev, ctx = null, running = null, unsaved = "";

  // ---------- askable parts: whole blocks only (a question's summary, a picture, a change, a list) ----------
  // Finer points are asked by selecting words; hovering never splits a block into lines.
  const PARTS = ["main>h1", ".lede", ".move", "section.q>.lead", ".dbody>.prose", ".pb", ".fl", ".cmp", ".pic-chart", ".trace", "section.q>svg", ".dbody>svg",
    ".ovd", ".howc", ".howrest", "section.q>.items", ".dbody>.items", "section.q>.steps", ".dbody>.steps", ".chg", ".where", ".confirm", ".ask", ".budget", ".dbody>.plain", ".dbody>.rows", ".appendix .stack", ".src"].join(",");
  const partOf = n => { const p = n && n.closest && n.closest(PARTS); return p && main.contains(p) ? p : null; };
  // A part's words, the same way when it is described and when it is found again. A picture is its description.
  const picLabel = el => el.getAttribute("aria-label") || el.querySelector(":scope>svg[aria-label],:scope>[role=img][aria-label],:scope>[role=group][aria-label]")?.getAttribute("aria-label") || "";
  const textOf = el => { const p = picLabel(el); if (p) return squash(p); const lines = el.matches(".where>li") ? [...el.querySelectorAll("button,.wc,p")].map(n => n.textContent) : String(el.innerText || el.textContent).split("\n"); return squash(lines.map(squash).filter(Boolean).join(" · ")); };
  const qTitle = sec => sec ? squash(sec.querySelector("h2")?.textContent.replace(/^\d+/, "")) : "";
  // A part is described for the model in words, and remembered by place and text so its marker survives a rebuild.
  function describe(el, quote) {
    // A change appears three times (its row, its steps, its card); each is one part, named by the change.
    const sec = el.closest("section.q"), chg = el.closest(".chg,.ovd,.howc"), file = el.closest("details[data-path]"), row = el.closest(".code tr");
    const qs = [...main.querySelectorAll("section.q:not(.appendix)")], qn = qs.indexOf(sec) + 1;
    const cn = chg ? +squash(chg.querySelector(".n")?.textContent) || 0 : 0, ctitle = chg ? squash((chg.querySelector("h4") || chg.querySelector("b"))?.textContent) : "";
    const a = { q: sec?.id || "", c: chg ? chg.id : "", path: "", line: null, side: "n", text: "", label: "" };
    const where = [qn ? "Q" + qn : sec ? qTitle(sec) : "", cn ? "change " + cn : ""].filter(Boolean);
    let about;
    if (row && file && !row.classList.contains("note")) {
      const n = row.dataset.n ? +row.dataset.n : +row.dataset.o, side = row.dataset.n ? "n" : "o", t = squash(row.querySelector(".tx")?.textContent);
      Object.assign(a, { path: file.dataset.path, line: n, side, text: t.slice(0, 160) });
      a.label = [...where, `${file.dataset.path.split("/").pop()}:${n}`].join(" · ");
      about = `${file.dataset.path} line ${n} (${row.classList.contains("a") ? "added" : row.classList.contains("r") ? "removed" : "unchanged"}): \`${t}\``;
    } else {
      // Blocks inside a part (a path, its change, its note) are joined with " · ", not run together.
      const t = textOf(el);
      Object.assign(a, { path: file ? file.dataset.path : "", text: t.slice(0, 160) });
      const kind = el.matches(".ovd") ? "summary" : el.matches(".howc") ? "how it works" : el.matches(".chg") ? "code" : picLabel(el) ? "picture" : el.matches(".where") ? "where to look first" : el.closest(".dbody") ? "in depth" : "";
      a.label = [...where, file ? file.dataset.path.split("/").pop() : kind].filter(Boolean).join(" · ") || "This page";
      about = `"${t.slice(0, 600)}"`;
    }
    if (quote) about = `the words "${quote.slice(0, 300)}" in ${about}`;
    const context = [sec ? `question "${qTitle(sec)}"` : "", cn ? `change ${cn} "${ctitle}"` : ""].filter(Boolean).join(", ");
    return { el, anchor: a, about: (context ? context + ": " : "") + about, quote: quote || "", snippet: quote || (el === chg ? ctitle : a.text) };
  }
  // Finds a remembered part again; if it is folded away, the nearest thing that shows.
  function find(a) {
    if (!a) return null;
    let el = null;
    if (a.path && a.line != null) {
      const scope = (a.c && document.getElementById(a.c)) || main;
      const d = scope.querySelector(`details[data-path="${CSS.escape(a.path)}"]`) || main.querySelector(`details[data-path="${CSS.escape(a.path)}"]`);
      el = d && (d.querySelector(`tr[data-${a.side}="${a.line}"]`) || d);
    } else {
      const scope = (a.c && document.getElementById(a.c)) || (a.q && document.getElementById(a.q)) || main, head = a.text.slice(0, 60);
      el = head && [...scope.querySelectorAll(PARTS)].reverse().find(n => textOf(n).startsWith(head)) || scope;
    }
    return el;
  }
  // A part inside a closed section shows its marker on that section's summary.
  // (Chrome still lays out what a closed <details> hides, so its boxes cannot tell; the outermost closed one decides.)
  const visible = el => { let t = el; for (let d = el && el.parentElement && el.parentElement.closest("details"); d; d = d.parentElement && d.parentElement.closest("details")) { const s = d.querySelector(":scope>summary"); if (!d.open && !(s && s.contains(el))) t = s || d; } return t; };
  function show(a) {
    if (!a) return;
    // A diff line exists only once its file has been opened, so open the file first, then find the line.
    if (a.path && a.line != null) { const d = (a.c && document.querySelector(`#${CSS.escape(a.c)} details[data-path="${CSS.escape(a.path)}"]`)) || main.querySelector(`details[data-path="${CSS.escape(a.path)}"]`); if (d) { EX.reveal(d); d.open = true; } }
    const el = find(a); if (!el) return;
    EX.reveal(el);
    requestAnimationFrame(() => { el.scrollIntoView({ block: "center" }); flash(el); place(); });
  }
  const flash = el => { el.classList.remove("ch-flash"); void el.offsetWidth; el.classList.add("ch-flash"); setTimeout(() => el.classList.remove("ch-flash"), 1600); };

  // ---------- panel ----------
  const list = h("div", { class: "ch-list", role: "log", "aria-live": "polite" });
  const q = h("textarea", { id: "ch-q", rows: "2", placeholder: "Ask about this page", "aria-label": "Your question" });
  const sendB = h("button", { type: "submit", class: "ch-send" }, "Ask");
  const ctxBox = h("div", { class: "ch-ctx", hidden: "" });
  const form = h("form", { class: "ch-f" }, ctxBox, q, h("div", { class: "ch-row" }, h("span", { class: "ch-hint" }, TOUCH ? "Select words on the page to ask about them." : "Hover any part of the page, then press Ask."), sendB));
  const clearB = h("button", { type: "button", class: "ch-mini" }, "Clear");
  const closeB = h("button", { type: "button", class: "ch-mini ch-x", "aria-label": "Hide the panel", title: "Hide the panel (the Ask button brings it back)" }, "Hide");
  const panel = h("aside", { class: "chat", id: "chat", "aria-label": "Questions about this page" },
    h("header", { class: "ch-h" }, h("div", {}, h("b", {}, "Ask about this page"), h("small", {}, "Answers by " + C.helper + ", from this page")), clearB, closeB), list, form);
  const opener = h("button", { type: "button", class: "ch-open", "aria-controls": "chat" }, h("span", { "aria-hidden": "true" }, "?"), " Ask");
  const here = h("button", { type: "button", class: "ch-here", tabindex: "-1", "aria-hidden": "true" }, "Ask");
  // One Ask control, one look: the pill beside a hovered block and the one under selected words are the same button.
  const selB = h("button", { type: "button", class: "ch-here ch-sel" }, "Ask");
  const marks = h("div", { class: "ch-marks" });
  document.body.append(panel, opener, selB);
  document.body.classList.add("has-chat");
  main.append(here, marks);
  // Resizing: drag the panel's left edge (or focus it and use the arrow keys); double-click resets. The width is remembered.
  const W_KEY = "explainer-chat-width", grip = h("div", { class: "ch-grip", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize the panel", tabindex: "0", title: "Drag to resize. Double-click to reset." });
  panel.prepend(grip);
  const maxW = () => Math.max(320, Math.min(900, innerWidth - (WIDE.matches ? 640 : 120)));
  const setW = (w, keep) => {
    if (w == null) { document.documentElement.style.removeProperty("--chw"); try { localStorage.removeItem(W_KEY); } catch (e) {} return; }
    w = Math.round(Math.max(320, Math.min(maxW(), w)));
    document.documentElement.style.setProperty("--chw", w + "px"); grip.setAttribute("aria-valuenow", String(w));
    if (keep) try { localStorage.setItem(W_KEY, String(w)); } catch (e) {}
  };
  try { const saved = +localStorage.getItem(W_KEY); if (saved) setW(saved); } catch (e) {}
  grip.addEventListener("pointerdown", e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); document.body.classList.add("ch-resizing");
    const move = ev => setW(innerWidth - ev.clientX);
    const up = ev => { grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); document.body.classList.remove("ch-resizing"); setW(innerWidth - ev.clientX, true); };
    grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
  });
  grip.addEventListener("dblclick", () => setW(null));
  grip.addEventListener("keydown", e => { const d = e.key === "ArrowLeft" ? 24 : e.key === "ArrowRight" ? -24 : 0; if (d) { e.preventDefault(); setW(panel.offsetWidth + d, true); } });
  addEventListener("resize", () => { const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chw")); if (cur > maxW()) setW(maxW()); });
  // Wide, the panel is a column that can be hidden (remembered); narrower, it is a drawer that opens over the page.
  const H_KEY = "explainer-chat-hidden";
  let hiddenWide = false; try { hiddenWide = localStorage.getItem(H_KEY) === "1"; } catch (e) {}
  const sync = () => { const shown = WIDE.matches ? !hiddenWide : panel.classList.contains("on"); document.body.classList.toggle("ch-collapsed", WIDE.matches && hiddenWide); opener.hidden = shown; };
  const setOpen = on => {
    if (WIDE.matches) { if (hiddenWide === on) { hiddenWide = !on; try { localStorage.setItem(H_KEY, hiddenWide ? "1" : "0"); } catch (e) {} } }
    else panel.classList.toggle("on", on);
    sync();
    if (on && !WIDE.matches) q.focus();
  };
  opener.addEventListener("click", () => { setOpen(true); q.focus(); });
  closeB.addEventListener("click", () => { setOpen(false); opener.focus(); });
  WIDE.addEventListener("change", () => { panel.classList.remove("on"); sync(); });

  function setCtx(c) {
    document.querySelectorAll(".ch-picked").forEach(n => n.classList.remove("ch-picked"));
    ctx = c;
    if (!c) { ctxBox.hidden = true; q.placeholder = "Ask about this page"; return; }
    c.el.classList.add("ch-picked");
    ctxBox.replaceChildren(h("span", { class: "ch-cl" }, c.anchor.label), h("span", { class: "ch-cs" }, c.snippet.slice(0, 140) + (c.snippet.length > 140 ? "…" : "")), h("button", { type: "button", class: "ch-cx", "aria-label": "Stop pointing at this part", onclick: () => { setCtx(null); q.focus(); } }, "×"));
    ctxBox.hidden = false; q.placeholder = "Ask about this part";
    setOpen(true); q.focus({ preventScroll: true });
  }

  // ---------- answers: light formatting, links back into the page ----------
  const refLabel = r => {
    const m = /^(.+?):(\d+)$/.exec(r);
    if (m) return m[1].split("/").pop() + ":" + m[2];
    const el = document.getElementById(r); if (!el) return r;
    if (el.matches(".chg")) return "Change " + ([...main.querySelectorAll(".chg")].indexOf(el) + 1);
    if (el.matches(".howc")) return "How change " + squash(el.querySelector(".n")?.textContent) + " works";
    const qs = [...main.querySelectorAll("section.q:not(.appendix)")]; return qs.includes(el) ? "Q" + (qs.indexOf(el) + 1) + " " + qTitle(el) : squash(el.querySelector("h2")?.textContent || r);
  };
  const okRef = r => C.refs.includes(r) || (/^(.+?):(\d+)$/.test(r) && !!main.querySelector(`details[data-path="${CSS.escape(r.replace(/:\d+$/, ""))}"]`));
  function goRef(r) {
    const m = /^(.+?):(\d+)$/.exec(r);
    if (m) { const d = main.querySelector(`details[data-path="${CSS.escape(m[1])}"]`); if (d) { EX.openFile({ at: m[1], line: +m[2], change: d.dataset.change }); } }
    else EX.go(r);
    if (!WIDE.matches) setOpen(false);
  }
  function inline(t) {
    // Links and [[refs]] are cut out first, so the text between them goes through md() escaped.
    const out = document.createDocumentFragment(), re = /\[\[([^\]\n]{1,200})\]\]|\[([^\]\n]{1,200})\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>)\]]+)/g;
    let last = 0, x;
    while ((x = re.exec(t))) {
      if (x.index > last) out.append(EX.html("span", {}, md(t.slice(last, x.index))));
      if (x[1]) { const r = x[1].trim(); out.append(okRef(r) ? h("button", { type: "button", class: "ch-ref", onclick: () => goRef(r) }, refLabel(r)) : document.createTextNode(r)); }
      else out.append(h("a", { href: x[3] || x[4], target: "_blank", rel: "noopener noreferrer" }, x[2] || x[4]));
      last = re.lastIndex;
    }
    if (last < t.length) out.append(EX.html("span", {}, md(t.slice(last))));
    return out;
  }
  function format(t) {
    const box = h("div", { class: "ch-a" });
    let ul = null;
    // The direct answer is the first sentence alone, so it can be read first; the rest follows as its own paragraph.
    const lines = String(t).split(/\n/), first = lines.findIndex(l => l.trim());
    if (first >= 0 && !/^\s*[-*•]\s/.test(lines[first])) { const m = /^(\s*.+?[.!?])\s+(?=[A-Z`"'(\[])(.+)$/.exec(lines[first]); if (m) lines.splice(first, 1, m[1], "", m[2]); }
    for (const line of lines) {
      const l = line.trim();
      if (!l) { ul = null; continue; }
      const li = /^[-*•]\s+(.*)$/.exec(l);
      if (li) { if (!ul) box.append(ul = h("ul")); ul.append(h("li", {}, inline(li[1]))); }
      else { ul = null; box.append(h("p", {}, inline(l))); }
    }
    return box;
  }
  const SRC = { page: ["teal", "From this page"], web: ["violet", "From a web search, not checked"], general: ["blue", "General knowledge, not checked"], unsure: ["orange", "Not sure: the page does not cover this"] };
  const starters = () => C.prompts || (C.change ? ["What should I review first?", "What could break, and how would I notice?", "Explain change 1 in plain words."] : ["Explain the main idea as if I were new to it.", "What do people most often get wrong here?", "Give me another example."]);
  function draw() {
    const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    if (!msgs.length) {
      list.replaceChildren(h("div", { class: "ch-empty" },
        h("p", {}, ...(TOUCH ? ["Ask anything about this page. To ask about one part, select some of its words."] : ["Ask anything about this page. To ask about one part, hover it and press ", h("b", {}, "Ask"), ", or select some words. Press ", h("b", {}, "/"), " to start typing."])),
        h("div", { class: "ch-starts" }, ...starters().map(s => h("button", { type: "button", onclick: () => send(s) }, s)))));
    } else list.replaceChildren(...msgs.map((m, i) => {
      const s = SRC[m.source], last = i === msgs.length - 1;
      const art = h("article", { class: "ch-m", "data-i": String(i) });
      if (m.anchor) art.append(h("button", { type: "button", class: "ch-about", title: "Show this part of the page", onclick: () => { show(m.anchor); if (!WIDE.matches) setOpen(false); } }, h("span", { class: "ch-cl" }, m.anchor.label), m.anchor.text ? h("span", { class: "ch-cs" }, m.anchor.text.slice(0, 90)) : null));
      art.append(h("p", { class: "ch-q" }, m.q));
      if (m.text || m.a) art.append(format(m.a || m.text));
      if (!m.done && !m.error) art.append(h("p", { class: "ch-wait" }, m.wait || "Thinking…"));
      if (m.error) art.append(h("p", { class: "ch-err", role: "alert" }, m.error));
      if (m.done) {
        const acts = h("div", { class: "ch-acts" }, s ? h("span", { class: "ch-src", style: `--tone:var(--c-${s[0]})` }, s[1]) : null);
        if (last && C.web && m.source !== "web" && !running) acts.append(h("button", { type: "button", class: "ch-mini", onclick: () => send(m.q, { web: true, anchor: m.anchor, about: m.about }) }, "Check the web"));
        // One quiet action, on the latest answer only: hand it to the main agent when the small model is not enough.
        if (last && !running) acts.append(h("button", { type: "button", class: "ch-mini ch-quiet", title: "Copies the question and answer to paste into your main chat", onclick: e => copyOut(m, e.currentTarget) }, "Copy for main chat"));
        art.append(acts);
      }
      return art;
    }));
    if (unsaved) list.append(h("p", { class: "ch-err", role: "alert" }, unsaved));
    if (stick) list.scrollTop = list.scrollHeight;
    sendB.textContent = running ? "Stop" : "Ask";
    clearB.hidden = !msgs.length || !!running;
    place();
  }
  function copyOut(m, b) {
    const text = `From the explainer "${document.title}".${m.about ? `\nAbout: ${m.about}` : ""}\nI asked: ${m.q}\nThe small model answered: ${m.a || m.text}\nPlease check this and explain it properly.`;
    navigator.clipboard.writeText(text).then(() => { b.textContent = "Copied. Paste it in the chat"; }, () => { b.textContent = "Copying was blocked"; });
  }

  // ---------- asking ----------
  async function save() {
    try {
      const r = await fetch("/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rev, msgs: msgs.filter(m => m.done && !m.error).map(m => ({ q: m.q, a: m.a, source: m.source, about: m.about, anchor: m.anchor, at: m.at })) }) });
      if (!r.ok) throw new Error(await r.text());
      rev = (await r.json()).rev; unsaved = "";
    } catch (e) { unsaved = e instanceof TypeError ? "Not saved: the local helper has stopped. Start it again from the terminal." : "Not saved. " + e.message; }
    draw();
  }
  const reading = () => { const a = document.querySelector("nav a.on"); return a ? squash(a.textContent) : ""; };
  async function send(text, o = {}) {
    if (running) return;
    const c = o.anchor !== undefined ? { anchor: o.anchor, about: o.about } : ctx ? { anchor: ctx.anchor, about: ctx.about } : { anchor: null, about: "" };
    const m = { q: o.web ? "Check the web: " + text : text, a: "", source: null, about: c.about, anchor: c.anchor, at: new Date().toISOString() };
    const past = msgs.filter(x => x.done && !x.error).map(x => ({ q: x.q, a: x.a, about: x.anchor?.label || "" }));
    msgs.push(m); setCtx(null); setOpen(true);
    const stop = (running = new AbortController());
    draw(); list.scrollTop = list.scrollHeight;
    try {
      const r = await fetch("/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: text, web: !!o.web, about: c.about, reading: reading(), past }), signal: stop.signal });
      if (!r.ok) throw new Error(await r.text());
      const rd = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let buf = "", done = false; !done;) {
        const x = await rd.read(); done = x.done; buf += x.value || "";
        for (let n; (n = buf.indexOf("\n")) >= 0; buf = buf.slice(n + 1)) {
          const e = JSON.parse(buf.slice(0, n));
          if (e.t === "error") throw new Error(e.error);
          if (e.t === "text") { m.a = e.text; m.wait = ""; }
          if (e.t === "wait") { m.wait = e.text; m.a = ""; }
          if (e.t === "source") m.source = e.source;
          if (e.t === "done") m.done = true;
          draw();
        }
      }
      if (!m.done) throw new Error("The answer stopped early. Ask again.");
    } catch (e) { m.error = e.name === "AbortError" ? "Stopped." : e instanceof TypeError ? "The local helper is not running. Start it again from the terminal." : e.message; m.done = true; }
    running = null;
    if (m.error) { msgs.splice(msgs.indexOf(m), 1); q.value = q.value || text; unsaved = m.error; draw(); unsaved = ""; return; }
    draw(); save();
  }
  form.addEventListener("submit", e => { e.preventDefault(); if (running) { running.abort(); return; } const t = q.value.trim(); if (!t) return; q.value = ""; send(t); });
  q.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } if (e.key === "Escape") { if (ctx) setCtx(null); else if (!WIDE.matches) { setOpen(false); opener.focus(); } } });
  let clearing = false;
  clearB.addEventListener("click", () => {
    if (!clearing) { clearing = true; clearB.textContent = "Clear all? Yes"; setTimeout(() => { clearing = false; clearB.textContent = "Clear"; }, 3000); return; }
    clearing = false; clearB.textContent = "Clear"; msgs = []; draw(); save();
  });

  // ---------- pointing: hover shows Ask in the right margin; selected words get their own button ----------
  let hot = null;
  const relTop = el => { const r = el.getBoundingClientRect(), b = main.getBoundingClientRect(); return r.top - b.top; };
  // The way from a part to its Ask pill crosses margins that belong to no part (or to a part around it):
  // while the pointer stays level with the highlighted part and to its right, it stays highlighted.
  const level = (e, el) => { const r = el.getBoundingClientRect(); return e.clientY >= r.top - 6 && e.clientY <= Math.max(r.bottom, r.top + here.offsetHeight) + 6 && e.clientX >= r.left; };
  main.addEventListener("mousemove", e => {
    if (e.target === here || e.target.closest(".ch-here,.ch-mark")) return;
    const p = partOf(e.target);
    if (p === hot) return;
    if (hot && hot.isConnected && (!p || p.contains(hot)) && level(e, hot) && e.clientX > hot.getBoundingClientRect().right - 2) return;
    hot?.classList.remove("ch-hot"); hot = p;
    if (!p) { here.hidden = true; return; }
    p.classList.add("ch-hot");
    here.hidden = false; here.style.top = Math.max(0, relTop(p)) + "px";
  });
  main.addEventListener("mouseleave", e => { if (e.relatedTarget && (e.relatedTarget === here)) return; hot?.classList.remove("ch-hot"); hot = null; here.hidden = true; });
  here.hidden = true;
  here.addEventListener("mousedown", e => e.preventDefault());
  here.addEventListener("click", () => { if (hot) setCtx(describe(hot)); });
  // Keyboard: "/" starts a question; Alt+Enter on a focused part points at it.
  document.addEventListener("keydown", e => {
    if (e.target.closest("input,textarea,select")) return;
    if (e.key === "/" && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setOpen(true); q.focus(); }
    if (e.key === "Enter" && e.altKey) { const p = partOf(document.activeElement); if (p) { e.preventDefault(); setCtx(describe(p)); } }
  });
  let selCtx = null;
  const onSel = () => {
    const s = getSelection(), t = squash(s && s.toString());
    if (!s || s.isCollapsed || t.length < 3 || !main.contains(s.anchorNode)) { selB.hidden = true; selCtx = null; return; }
    const p = partOf(s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement); if (!p) { selB.hidden = true; return; }
    selCtx = describe(p, t);
    const r = s.getRangeAt(0).getBoundingClientRect();
    selB.hidden = false;
    selB.style.left = Math.min(innerWidth - selB.offsetWidth - 12, Math.max(12, r.left + r.width / 2 - selB.offsetWidth / 2)) + "px";
    selB.style.top = (r.bottom + 8 + selB.offsetHeight > innerHeight ? r.top - selB.offsetHeight - 8 : r.bottom + 8) + "px";
  };
  let selT; document.addEventListener("selectionchange", () => { clearTimeout(selT); selT = setTimeout(onSel, 120); });
  addEventListener("scroll", () => { if (!selB.hidden) onSel(); }, { passive: true });
  selB.hidden = true;
  selB.addEventListener("mousedown", e => e.preventDefault());
  selB.addEventListener("click", () => { if (selCtx) { setCtx(selCtx); getSelection().removeAllRanges(); selB.hidden = true; } });

  // ---------- markers: where questions were asked ----------
  function place() {
    const groups = new Map();
    msgs.forEach((m, i) => { if (!m.anchor || !m.done) return; const el = visible(find(m.anchor)); if (!el || el === main) return; const g = groups.get(el) || []; g.push(i); groups.set(el, g); });
    marks.replaceChildren(...[...groups].map(([el, ix]) => h("button", { type: "button", class: "ch-mark", style: `top:${Math.max(0, relTop(el))}px`, title: ix.length + (ix.length > 1 ? " questions" : " question") + " here", "aria-label": `Show ${ix.length} question${ix.length > 1 ? "s" : ""} about this part`, onclick: () => { setOpen(true); const a = list.querySelector(`[data-i="${ix[0]}"]`); if (a) { a.scrollIntoView({ block: "nearest" }); flash(a); } } }, String(ix.length))));
  }
  new ResizeObserver(() => place()).observe(main);
  main.addEventListener("toggle", () => place(), true);

  // For screenshots: ?chat=1 opens the panel where it is a drawer.
  if (new URLSearchParams(location.search).has("chat")) setOpen(true); else sync();
  draw();
})();
