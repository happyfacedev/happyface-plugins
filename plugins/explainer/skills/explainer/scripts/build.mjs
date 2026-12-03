#!/usr/bin/env node
// Build one self-contained explainer page.
//   node build.mjs spec.json out.html [--custom pics.js] [--diff change.diff]
// Checks the spec, attaches every file of the diff to a change (code changes), and inlines
// the engine. Fails on errors; prints warnings. Exit code 1 on any error.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const customPath = opt("--custom"), diffPath = opt("--diff");
const [specPath, outPath] = args;
if (!specPath || !outPath) { console.error("usage: node build.mjs spec.json out.html [--custom pics.js] [--diff change.diff]"); process.exit(1); }

const errors = [], warns = [];
const err = m => errors.push(m), warn = m => warns.push(m);
let spec;
try { spec = JSON.parse(readFileSync(specPath, "utf8")); } catch (e) { console.error("error: spec is not valid JSON: " + e.message); process.exit(1); }
const custom = customPath ? readFileSync(customPath, "utf8") : "";
const words = t => String(t || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const COLORS = ["blue", "violet", "orange", "sky", "plum", "rose", "teal"];
const BLOCKS = ["h3", "items", "checks", "steps", "list", "rows", "html", "pic", "overview", "changes", "where", "otherFiles"];

// ---- the page ----
if (!spec.brand || !spec.brand.name) err("brand.name is required (the page's name, 2–5 words).");
if (!spec.answer) err("answer is required: one or two sentences that answer the whole question.");
else {
  if (words(spec.answer) > 45) warn(`answer is ${words(spec.answer)} words; aim for 45 or fewer.`);
  if ((spec.answer.match(/\*\*/g) || []).length > 4) err("answer bolds more than two phrases; bold at most two.");
}
for (const k of ["answer", "sub1"]) if (/you asked/i.test(spec[k] || "")) err(`${k}: don't echo the request ("You asked") — answer it.`);
if (!Array.isArray(spec.questions) || !spec.questions.length) err("questions: give 3–5, usually 4.");
else if (spec.questions.length < 3 || spec.questions.length > 5) warn(`${spec.questions.length} questions; aim for 4 (3–5).`);

// ---- pictures ----
function checkPic(p, where) {
  if (!p) return;
  if (p.kind === "chart") {
    for (const k of ["x", "y"]) if (!Array.isArray(p[k]) || p[k].length !== 2) err(`${where}: chart needs ${k}: [min, max].`);
    if (!p.label) warn(`${where}: chart has no label (screen-reader description).`);
    const span = p.x ? p.x[1] - p.x[0] : 1;
    for (const sr of p.series || []) {
      if (!Array.isArray(sr.pts) || !sr.pts.length) err(`${where}: a series has no pts.`);
      if (sr.label) { const at = sr.at || sr.pts[sr.pts.length - 1]; if (at && p.x && (at[0] - p.x[0]) / span > 0.82 && sr.anchor !== "end") warn(`${where}: label "${sr.label}" sits near the right edge; set "anchor": "end" so it isn't cut off.`); }
    }
    for (const v of p.vlines || []) if (v.label && p.x && (v.x - p.x[0]) / span > 0.6 && v.anchor !== "end") warn(`${where}: vline label "${v.label}" will run off the right edge; set "anchor": "end".`);
    for (const d of p.dots || []) if (d.label && p.x && (d.x - p.x[0]) / span > 0.82 && d.anchor !== "end") warn(`${where}: dot label "${d.label}" near the right edge; set "anchor": "end".`);
  } else if (p.kind === "bars") {
    if (p.fromChanges) { if (!spec.changes) err(`${where}: bars "fromChanges" needs spec.changes and --diff.`); }
    else if (!Array.isArray(p.rows) || !p.rows.length) err(`${where}: bars needs rows: [{ label, parts: [n, …] }], or "fromChanges": true in a code change.`);
    else { if (p.rows.length > 12) warn(`${where}: ${p.rows.length} bars; 12 or fewer read well.`); p.rows.forEach((r, i) => { if (!r.label || !Array.isArray(r.parts) || r.parts.some(v => typeof v !== "number" || v < 0)) err(`${where}: rows[${i}] needs a label and non-negative numeric parts.`); if (r.label && r.label.length > 36) warn(`${where}: bar label "${r.label}" is long (${r.label.length} characters); keep it under 36 so the bars keep their width.`); }); }
    if (!p.label) warn(`${where}: bars has no label (screen-reader description).`);
  } else if (p.kind === "flow") {
    const n = (p.steps || []).length;
    if (n < 2 || n > 5) err(`${where}: flow needs 2–5 steps (got ${n}).`);
    const room = n ? Math.floor(((760 - 40 - 44 * (n - 1)) / n) / 8.2) : 0;
    for (const st of [...(p.steps || []), ...(p.below ? [p.below] : [])]) { if (!st.t) err(`${where}: every flow step needs t.`); else if (st.t.length > room) warn(`${where}: flow step "${st.t}" won't fit its box (≈ ${room} characters for ${n} steps); shorten it.`); if (st.sub && st.sub.length > room + 4) warn(`${where}: flow sub "${st.sub}" won't fit its box; shorten it.`); }
    if (p.below && (p.below.index == null || p.below.index < 0 || p.below.index >= n)) err(`${where}: flow.below.index must point at a step (0–${n - 1}).`);
  } else if (p.kind === "compare") {
    for (const side of ["left", "right"]) { const x = p[side]; if (!x || !x.title) err(`${where}: compare needs ${side}: { title, color, rows: [{ t, sub }] }.`); else if ((x.rows || []).length > 5) warn(`${where}: compare.${side} has ${(x.rows || []).length} rows; 5 or fewer.`); }
  } else if (p.kind === "custom") {
    if (!p.id) err(`${where}: custom picture needs an id.`);
    else if (!new RegExp(`PICS\\s*(\\.\\s*${p.id}\\b|\\[\\s*["']${p.id}["']\\s*\\])`).test(custom)) err(`${where}: custom picture "${p.id}" is not defined in ${customPath || "(no --custom file given)"}.`);
  } else err(`${where}: unknown picture kind "${p.kind}" (use chart, bars, flow, compare or custom).`);
  for (const k of ["caption", "src", "source"]) if (p[k]) warn(`${where}: "${k}" is not shown; pictures carry no captions. Put the source in sources.`);
}

// ---- questions and blocks ----
const ids = new Set();
(spec.questions || []).forEach((q, i) => {
  const w = `questions[${i}]${q.id ? " (" + q.id + ")" : ""}`;
  for (const k of ["id", "q", "color", "summary"]) if (!q[k]) err(`${w}: ${k} is required.`);
  if (q.id && ids.has(q.id)) err(`${w}: duplicate id.`); ids.add(q.id);
  if (q.color && !COLORS.includes(q.color)) err(`${w}: color must be one of ${COLORS.join(", ")}.`);
  if (q.q && !q.q.trim().endsWith("?")) warn(`${w}: a question should end with "?".`);
  if (words(q.summary) > 80) warn(`${w}: summary is ${words(q.summary)} words; keep it under 80 — move detail to depth.`);
  if (q.summary) {
    const codes = (q.summary.match(/<code>/g) || []).length;
    const idents = (q.summary.replace(/<[^>]+>/g, " ").match(/\b[a-z]+[A-Z][A-Za-z]+\b|\b\w+\(\)|\b\w+\.\w+\(/g) || []);
    if (codes > 2 || idents.length > 1) warn(`${w}: summary reads like code (${codes} <code>, identifiers: ${idents.slice(0, 3).join(", ") || "none"}). Summary is for anyone; name things by what they do and move identifiers to depth.`);
  }
  if (/TODO/.test(JSON.stringify(q))) err(`${w}: still contains TODO.`);
  if (!q.depth) warn(`${w}: no depth text; In depth will add nothing here.`);
  checkPic(q.pic, w + ".pic"); checkPic(q.deepPic, w + ".deepPic");
  (q.blocks || []).forEach((b, j) => {
    const kind = BLOCKS.find(k => k in b);
    if (!kind) err(`${w}.blocks[${j}]: unknown block (use one of ${BLOCKS.join(", ")}).`);
    if (b.level && !["deep", "shallow"].includes(b.level)) err(`${w}.blocks[${j}]: level must be "deep" or "shallow".`);
    if (kind === "pic") checkPic(b.pic, `${w}.blocks[${j}]`);
    if ((kind === "changes" || kind === "overview" || kind === "otherFiles") && !spec.changes) err(`${w}.blocks[${j}]: "${kind}" needs spec.changes and --diff.`);
  });
});

// ---- code change: attach the diff ----
if (diffPath || spec.changes) {
  if (!diffPath) err("spec.changes is set, so pass the diff with --diff change.diff.");
  else if (!spec.changes) err("--diff given but spec.changes is missing.");
  else {
    const files = []; let f = null, o = 0, n = 0;
    for (const line of readFileSync(diffPath, "utf8").split("\n")) {
      if (line.startsWith("diff --git")) { f = { path: line.split(" b/").slice(1).join(" b/"), add: 0, del: 0, status: "modified", lines: [], notes: {} }; files.push(f); continue; }
      if (!f) continue;
      if (line.startsWith("new file")) { f.status = "added"; continue; }
      if (line.startsWith("deleted file")) { f.status = "deleted"; continue; }
      const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (m) { o = +m[1]; n = +m[2]; if (f.lines.length) f.lines.push({ gap: true }); continue; }
      if (/^(\+\+\+|---|index |\\|similarity|rename|old mode|new mode|Binary)/.test(line)) continue;
      if (line.startsWith("+")) { f.add++; f.lines.push({ k: "+", n: n++, t: line.slice(1) }); }
      else if (line.startsWith("-")) { f.del++; f.lines.push({ k: "-", o: o++, t: line.slice(1) }); }
      else if (line.startsWith(" ")) f.lines.push({ k: " ", n: n++, o: o++, t: line.slice(1) });
    }
    if (!files.length) err("the diff has no files.");
    // "**/" matches zero or more folders, a lone "**" anything, "*" within one folder.
    const glob = g => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "\u0001").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0001/g, "(?:.*/)?").replace(/\u0000/g, ".*") + "$");
    const claimed = new Set();
    const byPath = p => files.find(x => x.path === p) || (files.filter(x => x.path.endsWith("/" + p)).length === 1 ? files.find(x => x.path.endsWith("/" + p)) : null);
    if (spec.changes.length < 1 || spec.changes.length > 6) warn(`${spec.changes.length} changes; group into 1–6 by intent.`);
    const seenIds = new Set();
    spec.changes = spec.changes.map((c, i) => {
      const w = `changes[${i}]${c.id ? " (" + c.id + ")" : ""}`;
      for (const k of ["id", "title", "what", "before", "after", "files"]) if (!c[k]) err(`${w}: ${k} is required.`);
      if (seenIds.has(c.id)) err(`${w}: duplicate id.`); seenIds.add(c.id);
      if (words(c.title) > 9) warn(`${w}: title is ${words(c.title)} words; aim for 8 or fewer.`);
      if (c.risk && !["low", "medium", "high"].includes(c.risk.level)) err(`${w}: risk.level must be low, medium or high.`);
      const fl = files.filter(x => (c.files || []).some(g => glob(g).test(x.path)));
      if (c.files && !fl.length) err(`${w}: files ${JSON.stringify(c.files)} match nothing in the diff.`);
      fl.forEach(x => claimed.add(x.path));
      for (const nt of c.notes || []) {
        const file = byPath(nt.file);
        if (!file) { err(`${w}: note file "${nt.file}" is not in the diff (or is ambiguous).`); continue; }
        let key;
        if (nt.match !== undefined) {
          // Locate by text: added lines first, then context; "removed": true searches removed lines.
          const pool = nt.removed ? file.lines.filter(l => !l.gap && l.k === "-") : [...file.lines.filter(l => !l.gap && l.k === "+"), ...file.lines.filter(l => !l.gap && l.k === " ")];
          const hits = pool.filter(l => l.t.includes(nt.match));
          if (!hits.length) { err(`${w}: note match ${JSON.stringify(nt.match)} found no ${nt.removed ? "removed" : "added or context"} line in ${file.path}.`); continue; }
          const pick = hits[(nt.nth || 1) - 1];
          if (!pick) { err(`${w}: note match ${JSON.stringify(nt.match)} has ${hits.length} hit(s) in ${file.path}; nth ${nt.nth} is out of range.`); continue; }
          if (hits.length > 1 && !nt.nth) warn(`${w}: note match ${JSON.stringify(nt.match)} hits ${hits.length} lines in ${file.path}; used the first (${nt.removed ? "old" : "new"} line ${nt.removed ? pick.o : pick.n}). Make the text more specific or set "nth".`);
          key = nt.removed ? "o" + pick.o : "n" + pick.n;
        } else {
          const isNew = nt.line !== undefined, ln = isNew ? nt.line : nt.old;
          const ok = file.lines.some(l => !l.gap && (isNew ? l.k !== "-" && l.n === ln : l.k === "-" && l.o === ln));
          if (!ok) { err(`${w}: note on ${file.path}:${ln} — that ${isNew ? "new-side" : "removed"} line is not in the diff. Tip: use "match": "some text on the line" instead.`); continue; }
          key = (isNew ? "n" : "o") + ln;
        }
        file.notes[key] = file.notes[key] ? file.notes[key] + " " + nt.t : nt.t;
      }
      if (c.short && c.short.length > 28) warn(`${w}: short "${c.short}" is long; it labels a bar, keep it ≤ 28 characters.`);
      return { id: c.id, kind: c.kind || "change", title: c.title, short: c.short, what: c.what, why: c.why, before: c.before, after: c.after, risk: c.risk, add: fl.reduce((s, x) => s + x.add, 0), del: fl.reduce((s, x) => s + x.del, 0), files: fl };
    });
    spec.others = (spec.others || []).map(x => { const fl = files.filter(y => glob(x.match).test(y.path)); fl.forEach(y => claimed.add(y.path)); if (!fl.length) warn(`others "${x.match}" matches nothing.`); return { role: x.role, note: x.note, files: fl }; });
    const owners = {};
    spec.changes.forEach(c => c.files.forEach(x => (owners[x.path] = owners[x.path] || []).push(c.id)));
    const shared = Object.entries(owners).filter(([, v]) => v.length > 1);
    if (shared.length) warn(`${shared.length} file(s) are listed under more than one change (shown in each; counted once in the totals): ${shared.map(([p, v]) => `${p} → ${v.join(", ")}`).join("; ")}. Fine when a file really serves both; otherwise narrow the globs.`);
    const inOthers = spec.others.flatMap(o => o.files.map(x => x.path)).filter(p => owners[p]);
    if (inOthers.length) warn(`${inOthers.length} file(s) are in a change and also in "others" (shown twice): ${inOthers.join(", ")}. Narrow the "others" match.`);
    const left = files.filter(x => !claimed.has(x.path)).map(x => x.path);
    if (left.length) err(`${left.length} file(s) belong to no change and no "others" entry:\n    ${left.join("\n    ")}`);
    // where-to-look entries must point at real files
    for (const q of spec.questions || []) for (const b of q.blocks || []) for (const wl of b.where || []) {
      const file = files.find(x => x.path === wl.at) || byPath(wl.at);
      if (!file) { err(`where: "${wl.at}" is not a path in the diff.`); continue; }
      wl.at = file.path;
      if (wl.match !== undefined) {
        const hit = [...file.lines.filter(l => !l.gap && l.k === "+"), ...file.lines.filter(l => !l.gap && l.k === " ")].find(l => l.t.includes(wl.match));
        if (!hit) err(`where: match ${JSON.stringify(wl.match)} found no added or context line in ${file.path}.`); else wl.line = hit.n;
        delete wl.match;
      } else if (wl.line && !file.lines.some(l => !l.gap && l.k !== "-" && l.n === wl.line)) warn(`where: ${wl.at}:${wl.line} is not shown in the diff's hunks; the reader can't see that line. Use "match" instead.`);
    }
    // Bars that chart the changes are filled from the final changes, so they always agree.
    const fill = p => { if (p && p.kind === "bars" && p.fromChanges) { p.rows = spec.changes.map(c => ({ label: c.short || c.title, parts: [c.add, c.del], note: `+${c.add} −${c.del} · ${c.files.length} file${c.files.length === 1 ? "" : "s"}` })); p.colors = p.colors || ["teal", "rose"]; p.legend = p.legend || ["added", "removed"]; } };
    for (const q of spec.questions || []) { fill(q.pic); fill(q.deepPic); (q.blocks || []).forEach(b => fill(b.pic)); }
    spec.total = { files: files.length, add: files.reduce((s, x) => s + x.add, 0), del: files.reduce((s, x) => s + x.del, 0) };
    const totals = `${spec.total.files} files · +${spec.total.add.toLocaleString("en-US")} −${spec.total.del.toLocaleString("en-US")}`;
    if (spec.brand && !spec.brand.sub) spec.brand.sub = totals;
    else if (spec.brand && spec.brand.sub.includes("{totals}")) spec.brand.sub = spec.brand.sub.replace("{totals}", totals);
  }
}
for (const s of spec.sources || []) if (!s.label) err("sources: every entry needs a label.");
for (const k of ["brand", "answer", "sub1", "changes", "others"]) if (/TODO/.test(JSON.stringify(spec[k] || ""))) err(`${k}: still contains TODO (from the skeleton).`);
for (const k of Object.keys(spec)) if (k.startsWith("_")) delete spec[k];

warns.forEach(m => console.error("warning: " + m));
if (errors.length) { errors.forEach(m => console.error("error: " + m)); console.error(`\n${errors.length} error(s); page not written.`); process.exit(1); }

const css = readFileSync(join(here, "../assets/engine.css"), "utf8");
const js = readFileSync(join(here, "../assets/engine.js"), "utf8");
const safe = s => s.replace(/<\/script/gi, "<\\/script");
const title = (spec.title || spec.brand.name).replace(/[<&]/g, "");
const out = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<style>${css}</style>
</head><body>
<script>${safe(js)}</script>
<script>window.PICS={};${safe(custom)}</script>
<script>window.SPEC=${safe(JSON.stringify(spec))};EX.render(window.SPEC);</script>
</body></html>
`;
writeFileSync(outPath, out);
const q = (spec.questions || []).length, c = spec.changes ? `, ${spec.changes.length} changes, ${spec.total.files} files` : "";
console.log(`wrote ${outPath}: ${q} questions${c}, ${warns.length} warning(s)`);
