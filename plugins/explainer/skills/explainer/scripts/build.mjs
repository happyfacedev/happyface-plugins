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
const ANSWER_WORDS = 16;          // the headline: one sentence read at a glance; detail goes in the lede
const LEDE_WORDS = 45;            // the lede under it: one or two sentences
const PLAIN_WORDS = 45;           // a change told in plain words, in its opened overview row
const HOW_STEPS = [2, 4];         // how a change works now, in ordered steps
const HOW_WORDS = 28;             // one step
const SUMMARY_WORDS = 80;         // the question's lead paragraph
const SUMMARY_VIEW_WORDS = 170;   // everything Summary shows for one question, blocks included
const DEPTH_WORDS = 180;          // longer depth belongs in steps, rows or items
const MAX_CHANGES = 6;            // more than six cards stops reading as a story
const EDGE = 0.82;                // a chart label past 82% of the x range runs off the right edge unless anchored at its end
const COLORS = ["blue", "violet", "orange", "sky", "plum", "rose", "teal"];
const STATES = ["passed", "reported", "partial", "failed", "skipped", "not run"];
const BLOCKS = ["h3", "items", "checks", "steps", "list", "rows", "html", "pic", "overview", "changes", "how", "where", "otherFiles", "confirm", "ask", "budget", "trace"];
const MOVE_WORDS = 25;            // one line the reader acts on
const LEAD_WORDS = 22;            // a first sentence a skimmer can take in alone (aim 18)
const FILLER = /^(this|there|it|in order to|basically|so)\b/i;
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
  if (words(spec.answer) > ANSWER_WORDS) warn(`answer is ${words(spec.answer)} words; it is the headline: say the outcome in ${ANSWER_WORDS} or fewer and move the rest to "lede".`);
  if ((plain(spec.answer).trim().match(/[.!?](\s|$)/g) || []).length > 1) warn('answer has more than one sentence; keep the headline to one and move the rest to "lede".');
  if ((spec.answer.match(/\*\*/g) || []).length > 2) err("answer bolds more than one phrase; bold at most one, or none.");
}
if (spec.lede && words(spec.lede) > LEDE_WORDS) warn(`lede is ${words(spec.lede)} words; keep it to ${LEDE_WORDS}.`);
if (spec.move) {
  if (words(spec.move) > MOVE_WORDS) warn(`move is ${words(spec.move)} words; keep it to ${MOVE_WORDS}: the one thing the reader should do.`);
  if (spec.changes && !/changes?\s*\d|decid|decision|nothing to do/i.test(spec.move)) warn('move should name a numbered change, a decision, or say "Nothing to do".');
} else if (spec.changes) note('no "move": the first screen does not tell the reader what to do (a numbered change to review, a decision, or "Nothing to do").');
for (const k of ["answer", "lede", "sub1", "move"]) {
  if (/you asked/i.test(spec[k] || "")) err(`${k}: don't echo the request ("You asked"); answer it.`);
  const hits = [...new Set(plain(spec[k]).match(JARGON) || [])];
  if (hits.length > 1) warn(`${k}: shows internal names (${hits.slice(0, 4).join(", ")}); the top of the page is for anyone.`);
}
// Starter questions for the question panel (scripts/serve.mjs); a plain page ignores them.
if (spec.prompts !== undefined && (!Array.isArray(spec.prompts) || !spec.prompts.length || spec.prompts.length > 4 || spec.prompts.some(p => typeof p !== "string" || !p.trim() || p.length > 90))) err("prompts: 1–4 starter questions, each under 90 characters.");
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
    if (p.ref && (!Number.isFinite(p.ref.value) || p.ref.value < 0 || !p.ref.label)) err(`${at}: ref needs { value: a number in the bars' unit, label: "30 s limit" }.`);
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
  if (["items", "checks", "steps", "list", "rows", "where", "confirm", "ask"].includes(kind) && (!Array.isArray(b[kind]) || !b[kind].length)) err(`${at}: an empty "${kind}" block; fill it or delete it and its heading.`);
  if ((kind === "confirm" || kind === "ask") && b[kind].length > 3) warn(`${at}: ${b[kind].length} entries in "${kind}"; keep it to three, the ones that matter most.`);
  if (kind === "budget" && !spec.changes) err(`${at}: "budget" needs spec.changes and --diff.`);
  if (kind === "trace") { const t = b.trace || {}; if (!Array.isArray(t.cols) || !Array.isArray(t.rows) || !t.rows.length) err(`${at}: trace needs cols: [...] and rows: [[...], …].`); else t.rows.forEach((r, i) => { if (!Array.isArray(r) || r.length !== t.cols.length) err(`${at}.trace.rows[${i}]: ${Array.isArray(r) ? r.length : 0} cells for ${t.cols.length} columns.`); }); if (t.rows && t.rows.length > 8) warn(`${at}: a trace of ${t.rows.length} rows; 3–6 well-chosen cases teach more.`); }
  if (kind === "checks") b.checks.forEach((c, i) => { if (!STATES.includes(c.state)) err(`${at}.checks[${i}].state: "${c.state}" is not one of ${STATES.join(", ")}.`); if (!c.t) err(`${at}.checks[${i}]: t is required.`); if (["skipped", "not run", "partial"].includes(c.state) && !c.sub) warn(`${at}.checks[${i}]: say why in sub (who skipped it, what is missing).`); });
  if (kind === "items") b.items.forEach((x, i) => { if (!x.chip || !x.t) err(`${at}.items[${i}]: chip and t are required.`); if (x.tone && !COLORS.includes(x.tone)) err(`${at}.items[${i}].tone: one of ${COLORS.join(", ")}.`); });
  if (kind === "pic") checkPic(b.pic, at + ".pic");
  if (["changes", "overview", "otherFiles", "how"].includes(kind) && !spec.changes) err(`${at}: "${kind}" needs spec.changes and --diff.`);
}
const ids = new Set();
(spec.questions || []).forEach((q, i) => {
  const at = `questions[${i}]${q.id ? " (" + q.id + ")" : ""}`;
  for (const k of ["id", "q", "color", "summary"]) if (!q[k]) err(`${at}: ${k} is required.`);
  if (q.id) { if (ids.has(q.id)) err(`${at}: duplicate id.`); ids.add(q.id); }
  if (q.color && !COLORS.includes(q.color)) err(`${at}: color must be one of ${COLORS.join(", ")}.`);
  if (q.q && !q.q.trim().endsWith("?")) warn(`${at}: a question ends with "?".`);
  if (words(q.summary) > SUMMARY_WORDS) warn(`${at}: summary is ${words(q.summary)} words; keep it under ${SUMMARY_WORDS}.`);
  // A skimmer reads the heading and the first sentence: that sentence must answer the question alone.
  const firstText = plain(q.summary).replace(/\s+/g, " ").trim(), first = (firstText.match(/^.*?[.!?](\s|$)/) || [firstText])[0];
  if (firstText && !/^<ul/.test(q.summary.trim())) { if (words(first) > LEAD_WORDS) warn(`${at}: the first sentence of the summary is ${words(first)} words; make it answer "${q.q}" on its own in about 18.`); if (FILLER.test(first)) warn(`${at}: the summary opens with "${first.split(" ")[0]}"; start with the answer's subject and verb.`); }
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
      // Each collapsed file says what it does here: the author's role phrase, else its first note's opening words.
      for (const f of owned) {
        const given = c.roles && Object.entries(c.roles).find(([p]) => f.path === p || f.path.endsWith("/" + p));
        const firstNote = Object.values(f.notes)[0];
        f.role = given ? given[1] : firstNote ? firstNote.replace(/[`*]/g, "").split(/\s+/).slice(0, 6).join(" ").replace(/[.,;:]$/, "") + (firstNote.split(/\s+/).length > 6 ? "…" : "") : undefined;
        if (given && words(given[1]) > 6) warn(`${at}: role for ${f.path} is ${words(given[1])} words; keep it to 6.`);
      }
      if (c.roles) for (const p of Object.keys(c.roles)) if (!owned.some(f => f.path === p || f.path.endsWith("/" + p))) err(`${at}: roles names "${p}", which is not one of this change's files.`);
      // In plain words, for the opened overview row: what someone notices, no code names.
      if (c.plain) {
        if (words(c.plain) > PLAIN_WORDS) warn(`${at}: plain is ${words(c.plain)} words; keep it to ${PLAIN_WORDS}.`);
        const hits = [...new Set(plain(c.plain).match(JARGON) || [])];
        if (hits.length > 1) warn(`${at}: plain shows internal names (${hits.slice(0, 4).join(", ")}); say what they do. Names belong in "how" and "what".`);
      }
      // How it works now: ordered steps of what the code does, each optionally pointing at its line.
      let how;
      if (c.how !== undefined) {
        if (!Array.isArray(c.how) || c.how.length < HOW_STEPS[0] || c.how.length > HOW_STEPS[1]) warn(`${at}: how has ${Array.isArray(c.how) ? c.how.length : 0} steps; give ${HOW_STEPS[0]}–${HOW_STEPS[1]}, in the order the code runs.`);
        how = (Array.isArray(c.how) ? c.how : []).map((st, j) => {
          const sat = `${at}.how[${j}]`;
          if (!st || !st.t) { err(`${sat}: t is required.`); return null; }
          if (words(st.t) > HOW_WORDS) warn(`${sat}: ${words(st.t)} words; keep a step to ${HOW_WORDS}.`);
          if (st.code && st.code.length > 28) warn(`${sat}: code label is ${st.code.length} characters; keep it to 28 (a function or setting name).`);
          const out = { t: st.t, code: st.code };
          if (st.at) {
            const file = byPath(st.at, owned);
            if (!file) { err(`${sat}: "${st.at}" is not one of this change's files.`); return out; }
            out.at = file.path;
            const pos = locate(file, st, sat); if (pos && pos.side === "n") out.line = pos.ln;
          } else if (st.match !== undefined || st.line !== undefined) err(`${sat}: "match" and "line" need "at": the file they are in.`);
          return out;
        }).filter(Boolean);
      }
      return { id: c.id, kind: c.kind || "change", title: c.title, short: c.short, plain: c.plain, how, what: c.what, why: c.why, instead: c.instead, before: c.before, after: c.after, risk: c.risk, add: owned.reduce((s, x) => s + x.add, 0), del: owned.reduce((s, x) => s + x.del, 0), files: owned };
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
    else { const bare = spec.changes.filter(c => !c.plain && !["tests", "docs", "chore"].includes(c.kind)); if (bare.length) warn(`overview rows open to a plain account of each change, but ${bare.map(c => c.id).join(", ")} ${bare.length > 1 ? "have" : "has"} no "plain": add 1–2 sentences on what someone notices.`); }
    const withHow = spec.changes.filter(c => c.how && c.how.length);
    if (withHow.length && !allBlocks.some(b => b.how)) warn('changes have "how" steps but nothing shows them: add { "how": true } to "What changed?".');
    if (allBlocks.some(b => b.how) && !withHow.length) err('{ "how": true } is shown but no change has "how" steps.');
    const behaviour = spec.changes.filter(c => ["fix", "feature", "change", "perf", "security", "refactor"].includes(c.kind) && !(c.how && c.how.length));
    if (allBlocks.some(b => b.how) && behaviour.length) warn(`${behaviour.map(c => c.id).join(", ")}: a ${behaviour[0].kind} with no "how"; say in 2–4 steps what the code does now.`);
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
    // Reading budget: lines in source files that changes explain; tests, docs and "others" are safe to skim.
    const kindOf = p => /(^|\/)(tests?|__tests__|integration_test)\/|[._-](test|spec)\.[a-z]+$/.test(p) ? "test" : /\.(md|mdx|txt|arb)$|(^|\/)(docs?|tickets|decisions|adrs?)\//i.test(p) ? "doc" : "source";
    const skim = {}, add = (label, f) => { const s = (skim[label] = skim[label] || { label, files: 0, lines: 0 }); s.files++; s.lines += f.add + f.del; };
    let read = 0; const counted = new Set();
    for (const c of spec.changes) for (const f of c.files) { if (counted.has(f.path)) continue; counted.add(f.path); const k = kindOf(f.path); if (k === "source" && f.lines.length) read += f.add + f.del; else add(k === "test" ? "test" : k === "doc" ? "docs" : "moved", f); }
    for (const o of spec.others) for (const f of o.files) if (!counted.has(f.path)) { counted.add(f.path); add(o.role || "other", f); }
    spec.budget = { read, total: spec.total.add + spec.total.del, skim: Object.values(skim).sort((a, b) => b.lines - a.lines) };
    const totals = `${spec.total.files} files · +${spec.total.add.toLocaleString("en-US")} −${spec.total.del.toLocaleString("en-US")}`;
    if (spec.brand && !spec.brand.sub) spec.brand.sub = totals; else if (spec.brand && spec.brand.sub.includes("{totals}")) spec.brand.sub = spec.brand.sub.replace("{totals}", totals);
  }
}
for (const k of Object.keys(spec)) if (k.startsWith("_")) delete spec[k];
spec.built = new Date().toISOString().slice(0, 10);
// Verification strip for the first screen: counts of each check state, or the sources behind a concept page.
{
  const ORDER = ["passed", "reported", "partial", "failed", "skipped", "not run"], counts = {};
  for (const b of allBlocks) for (const c of b.checks || []) counts[c.state] = (counts[c.state] || 0) + 1;
  const items = ORDER.filter(s => counts[s]).map(s => [s, counts[s]]);
  const dated = String(spec.checked || "").match(/\b\d{1,2} [A-Z][a-z]{2} \d{4}\b|\b\d{4}-\d{2}-\d{2}\b/);
  if (items.length || (spec.sources || []).length) spec.status = { items, note: items.length && !counts.passed ? "Nothing was re-run for this page." : null, sources: (spec.sources || []).length, checkedOn: dated ? dated[0] : null };
}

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
