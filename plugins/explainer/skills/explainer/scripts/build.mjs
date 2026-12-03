#!/usr/bin/env node
// Build one self-contained explainer page. Run it; there is no need to read this file.
//   node build.mjs spec.json out.html [--custom pics.js] [--diff change.diff]
// Prints  error:   must fix; the page is not written (exit 1)
//         warning: should fix; the page is written
//         note:    check it; change the spec only if the note is right
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePatch } from "./lib/patch.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const customPath = opt("--custom"), diffPath = opt("--diff");
const [specPath, outPath] = args;
if (!specPath || !outPath) { console.error("usage: node build.mjs spec.json out.html [--custom pics.js] [--diff change.diff]"); process.exit(1); }

const errors = [], warns = [], notes = [];
const err = m => errors.push(m), warn = m => warns.push(m), note = m => notes.push(m);
let spec;
try { spec = JSON.parse(readFileSync(specPath, "utf8")); } catch (e) { console.error("error: spec is not valid JSON: " + e.message); process.exit(1); }
const custom = customPath ? readFileSync(customPath, "utf8") : "";
if (custom) { try { new Function("PICS", custom); } catch (e) { err(`${customPath}: JavaScript syntax error: ${e.message}`); } }

// Limits, each with its reason.
const ANSWER_WORDS = 45;          // two short sentences: the reader takes in the whole answer at a glance
const SUMMARY_WORDS = 80;         // the question's lead paragraph
const SUMMARY_VIEW_WORDS = 170;   // everything Summary shows for one question, blocks included
const DEPTH_WORDS = 180;          // longer depth belongs in steps, rows or items
const MAX_CHANGES = 6;            // more than six cards stops reading as a story
const EDGE = 0.82;                // a chart label past 82% of the x range runs off the right edge unless anchored at its end
const COLORS = ["blue", "violet", "orange", "sky", "plum", "rose", "teal"];
const STATES = ["passed", "reported", "partial", "failed", "skipped", "not run"];
const BLOCKS = ["h3", "items", "checks", "steps", "list", "rows", "html", "pic", "overview", "changes", "where", "otherFiles"];
const BLOCK_EXTRA = ["level", "toc", "id"];
const words = t => String(t || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const plain = t => String(t || "").replace(/<[^>]+>/g, " ");
// Names a general reader won't know: code spans, camelCase, snake_case, calls, ticket ids, file paths.
const JARGON = /`[^`]+`|\b[a-z]+[A-Z][A-Za-z]+\b|\b[a-z]+(?:_[a-z0-9]+)+\b|\b\w+\(\)|\b[A-Z]{2,6}-\d+\b|\b[\w-]+\/[\w./-]+\.\w+\b/g;
const PLACEHOLDER = /\bTODO\b/;

// ---- placeholders, checked in the author's own text before the diff is attached ----
// Note "match" text and file globs point into the diff, which may itself contain "TODO"; they are left out.
const authored = { ...spec, changes: (spec.changes || []).map(({ notes: n, files: _f, ...c }) => ({ ...c, notes: (n || []).map(x => x.t) })), others: (spec.others || []).map(({ match: _m, ...o }) => o) };
for (const [k, v] of Object.entries(authored)) if (PLACEHOLDER.test(JSON.stringify(v))) err(`${k}: still contains a TODO placeholder (from the skeleton).`);

// ---- page ----
if (!spec.brand || !spec.brand.name) err("brand.name is required (the page's name, 2–5 words).");
if (!spec.answer) err("answer is required: one or two sentences that answer the whole question.");
else {
  if (words(spec.answer) > ANSWER_WORDS) warn(`answer is ${words(spec.answer)} words; aim for ${ANSWER_WORDS} or fewer.`);
  if ((spec.answer.match(/\*\*/g) || []).length > 4) err("answer bolds more than two phrases; bold at most two.");
}
for (const k of ["answer", "sub1"]) {
  if (/you asked/i.test(spec[k] || "")) err(`${k}: don't echo the request ("You asked"); answer it.`);
  const hits = [...new Set(plain(spec[k]).match(JARGON) || [])];
  if (hits.length > 1) warn(`${k}: shows internal names (${hits.slice(0, 4).join(", ")}); the top of the page is for anyone.`);
}
if (!Array.isArray(spec.questions) || !spec.questions.length) err("questions: give 3–5, usually 4.");
else {
  if (spec.questions.length < 3 || spec.questions.length > 5) note(`${spec.questions.length} questions; 4 is the default (3–5 when a fourth would pad or two would merge).`);
  const cs = spec.questions.map(q => q.color); if (new Set(cs).size < cs.length) warn("two questions share a colour; give each its own.");
}

// ---- pictures ----
function checkPic(p, at) {
  if (!p) return;
  if (!p.label) warn(`${at}: no label (the screen-reader description; say the takeaway, not just the topic).`);
  for (const k of ["caption", "src", "source"]) if (p[k]) warn(`${at}: "${k}" is not shown; pictures carry no captions. Put the source in sources.`);
  if (p.kind === "chart") {
    for (const k of ["x", "y"]) if (!Array.isArray(p[k]) || p[k].length !== 2 || !(p[k][1] > p[k][0])) err(`${at}: chart ${k} must be [min, max] with max > min.`);
    if (!Array.isArray(p.x) || !Array.isArray(p.y)) return;
    const span = p.x[1] - p.x[0];
    for (const [i, sr] of (p.series || []).entries()) {
      if (!Array.isArray(sr.pts) || !sr.pts.length || sr.pts.some(q => !Array.isArray(q) || q.length !== 2 || !q.every(Number.isFinite))) { err(`${at}.series[${i}]: pts must be [[x, y], …] numbers.`); continue; }
      if (sr.label) { const a = sr.at || sr.pts[sr.pts.length - 1]; if ((a[0] - p.x[0]) / span > EDGE && sr.anchor !== "end") warn(`${at}: label "${sr.label}" sits near the right edge; set "anchor": "end".`); }
    }
    for (const v of p.vlines || []) if (v.label && (v.x - p.x[0]) / span > 0.6 && v.anchor !== "end") warn(`${at}: vline label "${v.label}" will run off the right edge; set "anchor": "end".`);
    for (const d of p.dots || []) if (d.label && (d.x - p.x[0]) / span > EDGE && d.anchor !== "end") warn(`${at}: dot label "${d.label}" near the right edge; set "anchor": "end".`);
  } else if (p.kind === "bars") {
    if (p.fromChanges) { if (!spec.changes) err(`${at}: bars "fromChanges" needs spec.changes and --diff.`); }
    else if (!Array.isArray(p.rows) || !p.rows.length) err(`${at}: bars needs rows: [{ label, parts: [n, …] }], or "fromChanges": true in a code change.`);
    else p.rows.forEach((r, i) => { if (!r.label || !Array.isArray(r.parts) || !r.parts.length || r.parts.some(v => !Number.isFinite(v) || v < 0)) err(`${at}.rows[${i}]: needs a label and non-negative numeric parts.`); });
  } else if (p.kind === "flow") {
    const n = (p.steps || []).length;
    if (n < 2 || n > 5) err(`${at}: flow needs 2–5 steps (got ${n}).`);
    for (const st of [...(p.steps || []), ...(p.below ? [p.below] : [])]) if (!st.t) err(`${at}: every flow step needs t.`);
    if (p.below && !(Number.isInteger(p.below.index) && p.below.index >= 0 && p.below.index < n)) err(`${at}: flow.below.index must be a step number 0–${n - 1}.`);
  } else if (p.kind === "compare") {
    for (const side of ["left", "right"]) { const x = p[side]; if (!x || !x.title) err(`${at}: compare needs ${side}: { title, color, rows: [{ t, sub }] }.`); else if ((x.rows || []).length > 5) warn(`${at}: compare.${side} has ${x.rows.length} rows; 5 or fewer.`); }
  } else if (p.kind === "custom") {
    if (!p.id) err(`${at}: custom picture needs an id.`);
    else if (!new RegExp(`PICS\\s*(\\.\\s*${p.id}\\b|\\[\\s*["']${p.id}["']\\s*\\])`).test(custom)) err(`${at}: custom picture "${p.id}" is not defined in ${customPath || "(no --custom file given)"}.`);
  } else err(`${at}: unknown picture kind "${p.kind}" (use chart, bars, flow, compare or custom).`);
}

// ---- blocks (questions and appendix alike) ----
const allBlocks = [];
function checkBlock(b, at) {
  const keys = Object.keys(b).filter(k => !BLOCK_EXTRA.includes(k));
  const kinds = keys.filter(k => BLOCKS.includes(k));
  if (kinds.length !== 1) { err(`${at}: a block needs exactly one of ${BLOCKS.join(", ")} (found ${kinds.join(", ") || "none"}).`); return; }
  const extra = keys.filter(k => !BLOCKS.includes(k)); if (extra.length) warn(`${at}: unknown key(s) ${extra.join(", ")} are ignored.`);
  if (b.level && !["deep", "shallow"].includes(b.level)) err(`${at}: level must be "deep" or "shallow".`);
  const kind = kinds[0]; allBlocks.push(b);
  if (["items", "checks", "steps", "list", "rows", "where"].includes(kind) && (!Array.isArray(b[kind]) || !b[kind].length)) err(`${at}: an empty "${kind}" block; fill it or delete it and its heading.`);
  if (kind === "checks") b.checks.forEach((c, i) => { if (!STATES.includes(c.state)) err(`${at}.checks[${i}].state: "${c.state}" is not one of ${STATES.join(", ")}.`); if (!c.t) err(`${at}.checks[${i}]: t is required.`); if (["skipped", "not run", "partial"].includes(c.state) && !c.sub) warn(`${at}.checks[${i}]: say why in sub (who skipped it, what is missing).`); });
  if (kind === "items") b.items.forEach((x, i) => { if (!x.chip || !x.t) err(`${at}.items[${i}]: chip and t are required.`); if (x.tone && !COLORS.includes(x.tone)) err(`${at}.items[${i}].tone: one of ${COLORS.join(", ")}.`); });
  if (kind === "pic") checkPic(b.pic, at + ".pic");
  if (["changes", "overview", "otherFiles"].includes(kind) && !spec.changes) err(`${at}: "${kind}" needs spec.changes and --diff.`);
}
const ids = new Set();
(spec.questions || []).forEach((q, i) => {
  const at = `questions[${i}]${q.id ? " (" + q.id + ")" : ""}`;
  for (const k of ["id", "q", "color", "summary"]) if (!q[k]) err(`${at}: ${k} is required.`);
  if (q.id) { if (ids.has(q.id)) err(`${at}: duplicate id.`); ids.add(q.id); }
  if (q.color && !COLORS.includes(q.color)) err(`${at}: color must be one of ${COLORS.join(", ")}.`);
  if (q.q && !q.q.trim().endsWith("?")) warn(`${at}: a question ends with "?".`);
  if (words(q.summary) > SUMMARY_WORDS) warn(`${at}: summary is ${words(q.summary)} words; keep it under ${SUMMARY_WORDS}.`);
  checkPic(q.pic, at + ".pic"); checkPic(q.deepPic, at + ".deepPic");
  (q.blocks || []).forEach((b, j) => checkBlock(b, `${at}.blocks[${j}]`));
  // Everything Summary shows for this question: the lead, the shared picture's text, shared blocks.
  const picText = p => p && p.kind === "compare" ? [p.left, p.right].flatMap(x => (x && x.rows || []).flatMap(r => [r.t, r.sub])).join(" ") : "";
  const blockText = b => b.level === "deep" ? "" : [b.html, ...(b.items || []).flatMap(x => [x.t, x.sub]), ...(b.steps || []).flatMap(x => [x.t, x.sub]), ...(b.list || [])].filter(Boolean).join(" ");
  const shown = [q.summary, picText(q.pic), ...(q.blocks || []).map(blockText)].join(" ");
  const hits = [...new Set(plain(shown).match(JARGON) || [])];
  if (hits.length > 2) warn(`${at}: Summary shows internal names (${hits.slice(0, 4).join(", ")}). Name things by what they do; move ids into depth or "level": "deep" blocks. Names the reader types or sees, like a command, are fine.`);
  if (words(shown) > SUMMARY_VIEW_WORDS) warn(`${at}: Summary shows ${words(shown)} words with its blocks; keep the whole Summary view under ${SUMMARY_VIEW_WORDS}.`);
  if (!q.depth && !(q.blocks || []).some(b => b.level === "deep") && !q.deepPic) note(`${at}: nothing In depth; fine if the summary says it all.`);
  if (q.depth) {
    if (words(q.depth) > DEPTH_WORDS) warn(`${at}: depth is ${words(q.depth)} words; move detail into steps, rows or items.`);
    const set = t => new Set(plain(t).toLowerCase().match(/[a-z0-9]{4,}/g) || []), a = set(q.summary), d = set(q.depth), same = [...d].filter(x => a.has(x)).length;
    if (d.size >= 8 && same / d.size > 0.6) warn(`${at}: depth mostly repeats the summary (${Math.round(100 * same / d.size)}% of its words); add what the summary leaves out.`);
  }
});
(spec.appendix || []).forEach((a, i) => { const at = `appendix[${i}]${a.id ? " (" + a.id + ")" : ""}`; if (!a.id || !a.title) err(`${at}: id and title are required.`); if (a.id) { if (ids.has(a.id)) err(`${at}: id "${a.id}" is used twice.`); ids.add(a.id); } (a.blocks || []).forEach((b, j) => checkBlock(b, `${at}.blocks[${j}]`)); });
for (const [i, x] of (spec.sources || []).entries()) { if (!x.label) err(`sources[${i}]: label is required.`); if (x.url && !/^(https?:|#)/.test(x.url)) err(`sources[${i}].url: use an http(s) link or a #section.`); }

// ---- code change: attach the diff ----
if (diffPath || spec.changes) {
  if (!diffPath) err("spec.changes is set, so pass the diff with --diff change.diff.");
  else if (!spec.changes) err("--diff given but spec.changes is missing.");
  else {
    let files = [];
    try { files = parsePatch(readFileSync(diffPath, "utf8")); } catch (e) { err(e.message); }
    if (!files.length) err("the diff has no files.");
    for (const f of files) if (f.malformed) warn(`${f.path}: a hunk's declared length didn't match its lines; was the patch edited by hand? Create it with the command diffinfo prints.`);
    // "**/" matches zero or more folders, a lone "**" anything, "*" within one folder.
    const glob = g => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "\u0001").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0001/g, "(?:.*/)?").replace(/\u0000/g, ".*") + "$");
    const byPath = (p, pool = files) => pool.find(x => x.path === p) || (pool.filter(x => x.path.endsWith("/" + p)).length === 1 ? pool.find(x => x.path.endsWith("/" + p)) : null);
    // Resolve a line by text (added lines first, then unchanged; removed lines with "removed": true) or by number.
    const locate = (file, t, at) => {
      if (t.match !== undefined) {
        const pool = t.removed ? file.lines.filter(l => !l.gap && l.k === "-") : [...file.lines.filter(l => !l.gap && l.k === "+"), ...file.lines.filter(l => !l.gap && l.k === " ")];
        const hits = pool.filter(l => l.t.includes(t.match));
        if (!hits.length) { err(`${at}: match ${JSON.stringify(t.match)} found no ${t.removed ? "removed" : "added or unchanged"} line in ${file.path}.`); return null; }
        const pick = hits[(t.nth || 1) - 1];
        if (!pick) { err(`${at}: match ${JSON.stringify(t.match)} has ${hits.length} hit(s); nth ${t.nth} is out of range.`); return null; }
        if (hits.length > 1 && !t.nth) warn(`${at}: match ${JSON.stringify(t.match)} hits ${hits.length} lines in ${file.path}; used the first. Make it more specific or set "nth".`);
        return t.removed ? { side: "o", ln: pick.o } : { side: "n", ln: pick.n };
      }
      const isNew = t.line !== undefined, ln = isNew ? t.line : t.old;
      if (ln === undefined) return { side: null };
      if (!file.lines.some(l => !l.gap && (isNew ? l.k !== "-" && l.n === ln : l.k === "-" && l.o === ln))) { err(`${at}: ${file.path}:${ln} is not a ${isNew ? "new-side" : "removed"} line in the diff; use "match": "text on the line".`); return null; }
      return { side: isNew ? "n" : "o", ln };
    };
    if (spec.changes.length < 1 || spec.changes.length > MAX_CHANGES) warn(`${spec.changes.length} changes; group into 1–${MAX_CHANGES} by reason (merge the smallest into "Smaller changes").`);
    const seen = new Set();
    // Each change gets its own copy of a file, so notes stay with the change that wrote them.
    spec.changes = spec.changes.map((c, i) => {
      const at = `changes[${i}]${c.id ? " (" + c.id + ")" : ""}`;
      for (const k of ["id", "title", "what", "before", "after", "files"]) if (!c[k]) err(`${at}: ${k} is required.`);
      if (seen.has(c.id)) err(`${at}: duplicate id.`); seen.add(c.id);
      if (words(c.title) > 9) warn(`${at}: title is ${words(c.title)} words; aim for 8 or fewer.`);
      if (c.short && c.short.length > 28) warn(`${at}: short is ${c.short.length} characters; it labels a bar, keep it ≤ 28.`);
      if (c.risk && !["low", "medium", "high"].includes(c.risk.level)) err(`${at}: risk.level must be low, medium or high.`);
      const owned = files.filter(x => (c.files || []).some(g => glob(g).test(x.path))).map(x => ({ ...x, notes: {} }));
      for (const g of c.files || []) if (!files.some(x => glob(g).test(x.path))) err(`${at}: files entry "${g}" matches nothing in the diff.`);
      (c.notes || []).forEach((nt, j) => {
        const nat = `${at}.notes[${j}]`;
        if (!nt.t) { err(`${nat}: t is required.`); return; }
        if ([nt.match !== undefined, nt.line !== undefined, nt.old !== undefined].filter(Boolean).length !== 1) { err(`${nat}: give exactly one of match, line or old.`); return; }
        const file = byPath(nt.file, owned);
        if (!file) { err(`${nat}: "${nt.file}" is not one of this change's files${byPath(nt.file) ? " (it belongs to another change; move the note there)" : ""}.`); return; }
        const pos = locate(file, nt, nat); if (!pos || !pos.side) return;
        const key = pos.side + pos.ln; file.notes[key] = file.notes[key] ? file.notes[key] + " " + nt.t : nt.t;
      });
      const size = owned.reduce((s, x) => s + x.add + x.del, 0);
      if (["fix", "feature", "security"].includes(c.kind) && size > 30 && !(c.notes || []).length) warn(`${at}: a ${c.kind} with ${size} changed lines has no notes; point the reviewer at the lines that matter.`);
      return { id: c.id, kind: c.kind || "change", title: c.title, short: c.short, what: c.what, why: c.why, before: c.before, after: c.after, risk: c.risk, add: owned.reduce((s, x) => s + x.add, 0), del: owned.reduce((s, x) => s + x.del, 0), files: owned };
    });
    const owners = {}; spec.changes.forEach(c => c.files.forEach(x => (owners[x.path] = owners[x.path] || []).push(c.id)));
    const shared = Object.entries(owners).filter(([, v]) => v.length > 1);
    if (shared.length) note(`${shared.length} file(s) are listed under more than one change (shown in each, counted once in the totals): ${shared.map(([p, v]) => `${p} → ${v.join(", ")}`).join("; ")}. Fine when a file really serves both.`);
    const inOthers = new Set();
    spec.others = (spec.others || []).map((x, i) => {
      const fl = files.filter(y => glob(x.match).test(y.path));
      if (!fl.length) err(`others[${i}]: "${x.match}" matches nothing in the diff.`);
      for (const y of fl) { if (owners[y.path]) err(`others[${i}]: ${y.path} also belongs to change ${owners[y.path].join(", ")}; a file is either explained or "other", not both.`); if (inOthers.has(y.path)) err(`others[${i}]: ${y.path} is matched by two "others" entries.`); inOthers.add(y.path); }
      return { role: x.role, note: x.note, files: fl.map(y => ({ ...y, notes: {} })) };
    });
    const left = files.filter(x => !owners[x.path] && !inOthers.has(x.path)).map(x => x.path);
    if (left.length) err(`${left.length} file(s) belong to no change and no "others" entry:\n    ${left.join("\n    ")}`);
    // What actually reaches the page.
    if (!allBlocks.some(b => b.changes)) err('spec.changes is set but nothing shows it: add { "changes": true, "level": "deep" } to "What changed?".');
    if (inOthers.size && !allBlocks.some(b => b.otherFiles)) err('"others" has files but nothing shows them: add the appendix { "id": "other", "title": "Other files", "level": "deep", "blocks": [{ "otherFiles": true }] }.');
    if (!allBlocks.some(b => b.overview)) note('no { "overview": true } block: Summary has no list of the changes.');
    if (!allBlocks.some(b => b.checks)) warn('no "checks" block: say what was run, reported, skipped or not run.');
    // Where to look first: resolved to a file of the named change and a real line.
    for (const b of allBlocks) for (const [k, wl] of (b.where || []).entries()) {
      const at = `where[${k}]`, scope = wl.change ? (spec.changes.find(c => c.id === wl.change) || {}).files : null;
      if (wl.change && !scope) { err(`${at}: change "${wl.change}" does not exist.`); continue; }
      const file = byPath(wl.at, scope || files) || byPath(wl.at);
      if (!file) { err(`${at}: "${wl.at}" is not a path in the diff.`); continue; }
      if (scope && !scope.some(x => x.path === file.path)) warn(`${at}: ${file.path} is not one of change "${wl.change}"'s files.`);
      wl.at = file.path;
      const pos = locate(file, wl, at); if (pos && pos.side) wl.line = pos.side === "n" ? pos.ln : undefined; delete wl.match;
    }
    // Bars that chart the changes are filled from the final changes, so they always agree.
    const fill = p => { if (p && p.kind === "bars" && p.fromChanges) { p.rows = spec.changes.map(c => ({ label: c.short || c.title, parts: [c.add, c.del], note: `+${c.add} −${c.del} · ${c.files.length} file${c.files.length === 1 ? "" : "s"}` })); p.colors = p.colors || ["teal", "rose"]; p.legend = p.legend || ["lines added", "lines removed"]; } };
    for (const q of spec.questions || []) { fill(q.pic); fill(q.deepPic); (q.blocks || []).forEach(b => fill(b.pic)); }
    spec.total = { files: files.length, add: files.reduce((s, x) => s + x.add, 0), del: files.reduce((s, x) => s + x.del, 0) };
    const totals = `${spec.total.files} files · +${spec.total.add.toLocaleString("en-US")} −${spec.total.del.toLocaleString("en-US")}`;
    if (spec.brand && !spec.brand.sub) spec.brand.sub = totals; else if (spec.brand && spec.brand.sub.includes("{totals}")) spec.brand.sub = spec.brand.sub.replace("{totals}", totals);
  }
}
for (const k of Object.keys(spec)) if (k.startsWith("_")) delete spec[k];
spec.built = new Date().toISOString().slice(0, 10);

notes.forEach(m => console.error("note: " + m));
warns.forEach(m => console.error("warning: " + m));
if (errors.length) { errors.forEach(m => console.error("error: " + m)); console.error(`\n${errors.length} error(s); page not written.`); process.exit(1); }

const css = readFileSync(join(here, "../assets/engine.css"), "utf8");
const js = readFileSync(join(here, "../assets/engine.js"), "utf8");
// Inside <script>, "</script" ends the element and "<!--" can change how the parser finds the end.
const safe = s => s.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
// In the page data every "<" is written as a JSON escape, which keeps diff text (HTML, templates)
// inert; the line and paragraph separators are escaped because older parsers end a line at them.
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029), LT = "\\" + "u003c";
const json = JSON.stringify(spec).split("<").join(LT).split(LS).join("\\" + "u2028").split(PS).join("\\" + "u2029");
const title = (spec.title || spec.brand.name).replace(/[<&]/g, "");
writeFileSync(outPath, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<style>${css}</style>
</head><body>
<script>${safe(js)}</script>
<script>window.PICS={};${safe(custom)}</script>
<script>window.SPEC=${json};EX.render(window.SPEC);</script>
</body></html>
`);
const q = (spec.questions || []).length, c = spec.changes ? `, ${spec.changes.length} changes, ${spec.total.files} files` : "";
console.log(`wrote ${outPath}: ${q} questions${c}, ${warns.length} warning(s), ${notes.length} note(s)`);
