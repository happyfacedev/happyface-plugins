#!/usr/bin/env node
// Regression tests for the explainer build: diff parsing, page safety and spec validation.
// Run by scripts/check.mjs. The render test uses Chrome when it is installed and is skipped otherwise.
import { writeFileSync, mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const K = join(here, "../../plugins/explainer/skills/explainer");
const T = mkdtempSync(join(tmpdir(), "explainer-tests-"));
const TRICKY = join(here, "tricky.diff");
const build = (spec, diff, name) => {
  writeFileSync(join(T, name + ".json"), JSON.stringify(spec)); if (diff) writeFileSync(join(T, name + ".diff"), diff);
  const r = spawnSync(process.execPath, [join(K, "scripts/build.mjs"), join(T, name + ".json"), join(T, name + ".html"), ...(diff ? ["--diff", join(T, name + ".diff")] : [])], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};
const q = (extra = {}) => [{ id: "a", q: "What changed?", color: "teal", summary: "<p>s</p>", depth: "<p>d</p>", blocks: [{ changes: true, level: "deep" }, { checks: [{ state: "reported", t: "x", sub: "y" }], level: "deep" }], ...extra },
  { id: "b", q: "B?", color: "rose", summary: "<p>s</p>" }, { id: "c", q: "C?", color: "blue", summary: "<p>s</p>" }];
const base = (more = {}) => ({ brand: { name: "Test" }, answer: "A test.", questions: q(), changes: [{ id: "x", title: "T", what: "w", before: "b", after: "a", files: ["**"] }], ...more });
let pass = 0, fail = 0;
const expect = (name, ok, detail) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : "\n     " + detail.trim().split("\n").join("\n     ")}`); ok ? pass++ : fail++; };
const sql = readFileSync(TRICKY, "utf8");

// Lines whose content starts with -- or ++ survive, with the right numbers.
let r = build(base({ changes: [{ id: "x", title: "T", what: "w", before: "b", after: "a", files: ["**"], notes: [{ file: "db/schema.sql", match: "++i;", t: "kept" }, { file: "db/schema.sql", match: "-- old comment", removed: true, t: "kept too" }] }] }), sql, "c1");
const page = r.code === 0 ? readFileSync(join(T, "c1.html"), "utf8") : "";
expect("'--' and '++' lines are kept and notes land on them", r.code === 0 && /"t":"\+\+i;"/.test(page) && /"n4":"kept"/.test(page) && /"o2":"kept too"/.test(page), r.out);

// A diff containing "<!--" and "<script" still renders.
const htmlDiff = "diff --git a/index.html b/index.html\nindex 1..2 100644\n--- a/index.html\n+++ b/index.html\n@@ -1,1 +1,3 @@\n <body>\n+<!-- start of block\n+<script src=\"x.js\"></script>\n";
r = build(base(), htmlDiff, "c2");
const chrome = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
if (!chrome) { expect("a diff containing <!-- and <script builds (render not checked: no Chrome)", r.code === 0, r.out); }
else {
  let rendered = false;
  try { const dom = execFileSync(chrome, ["--headless=new", "--disable-gpu", "--virtual-time-budget=3000", "--dump-dom", "file://" + join(T, "c2.html")], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); rendered = /data-h="\d+"/.test(dom) && /class="shell"/.test(dom); } catch {}
  expect("a diff containing <!-- and <script renders", r.code === 0 && rendered, r.out + (rendered ? "" : "\n(page did not render)"));
}

// Files in "others" must be shown, and can't also belong to a change.
r = build(base({ changes: [{ id: "x", title: "T", what: "w", before: "b", after: "a", files: ["db/**"] }], others: [{ match: "**", role: "docs" }] }), sql, "c3a");
expect("'others' must be shown, and a file can't be both", r.code === 1 && /nothing shows them/.test(r.out) && /also belongs to change/.test(r.out), r.out);
r = build(base({ questions: q({ blocks: [{ changes: true, level: "deep" }, { where: [], level: "deep" }] }) }), sql, "c3b");
expect("an empty 'where' block is an error", r.code === 1 && /empty "where" block/.test(r.out), r.out);
r = build(base({ appendix: [{ id: "z", title: "Z", blocks: [{ checks: [{ state: "passsed", t: "x" }] }] }] }), sql, "c3c");
expect("appendix blocks are validated (typo in a check state)", r.code === 1 && /"passsed" is not one of/.test(r.out), r.out);

// Notes stay with the change that owns the file.
r = build(base({ changes: [{ id: "x", title: "T", what: "w", before: "b", after: "a", files: ["db/**"], notes: [{ file: "logo.png", line: 1, t: "x" }] }, { id: "y", title: "U", what: "w", before: "b", after: "a", files: ["docs/**", "src/**", "logo.png"] }] }), sql, "own");
expect("a note on another change's file is an error", r.code === 1 && /belongs to another change/.test(r.out), r.out);

// A diff that mentions TODO doesn't trip the placeholder check.
r = build(base(), "diff --git a/a.ts b/a.ts\nindex 1..2 100644\n--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,1 @@\n-// TODO remove this\n+const done = true\n", "todo");
expect("a diff containing 'TODO' builds", r.code === 0, r.out);

// Jargon is caught anywhere Summary shows text.
r = build(base({ questions: q({ blocks: [{ changes: true, level: "deep" }, { checks: [{ state: "reported", t: "x", sub: "y" }], level: "deep" }, { items: [{ chip: "high", tone: "rose", t: "ADR-095 and `skip_ci` and fooBar()" }] }] }) }), sql, "jargon");
expect("jargon in a Summary status list is warned about", r.code === 0 && /Summary shows internal names/.test(r.out), r.out);

// The skeleton runs without --range, and the build refuses its placeholders.
const sk = spawnSync(process.execPath, [join(K, "scripts/diffinfo.mjs"), "skeleton", TRICKY], { encoding: "utf8" });
writeFileSync(join(T, "skel.json"), sk.stdout);
const r2 = spawnSync(process.execPath, [join(K, "scripts/build.mjs"), join(T, "skel.json"), join(T, "skel.html"), "--diff", TRICKY], { encoding: "utf8" });
expect("the skeleton works without --range and the build refuses its TODOs", sk.status === 0 && r2.status === 1 && /TODO placeholder/.test(r2.stderr), sk.stderr + r2.stderr);

// "Your move" must point somewhere: numbered changes, a decision, or "Nothing to do".
r = build(base({ move: "Review the changes carefully." }), sql, "move");
expect("a move that names no change or decision is warned about", r.code === 0 && /move should name a numbered change/.test(r.out), r.out);
// A bar limit needs a value in the bars' unit; a trace row needs one cell per column.
r = build(base({ questions: q({ pic: { kind: "bars", label: "x", rows: [{ label: "a", parts: [5] }], ref: { label: "limit" } } }) }), sql, "ref");
expect("a bars ref without a value is an error", r.code === 1 && /ref needs/.test(r.out), r.out);
r = build(base({ questions: q({ blocks: [{ changes: true, level: "deep" }, { checks: [{ state: "reported", t: "x", sub: "y" }], level: "deep" }, { trace: { cols: ["a", "b"], rows: [[1, 2], [3]] } }] }) }), sql, "trace");
expect("a trace row with the wrong number of cells is an error", r.code === 1 && /1 cells for 2 columns/.test(r.out), r.out);
// The reading budget and the verification strip are computed into the page.
r = build(base({ move: "Review change 1.", questions: q({ blocks: [{ changes: true, level: "deep" }, { checks: [{ state: "reported", t: "x", sub: "y" }], level: "deep" }, { budget: true, level: "deep" }] }) }), sql, "budget");
const bp = r.code === 0 ? readFileSync(join(T, "budget.html"), "utf8") : "";
expect("the build computes the reading budget and the verification strip", r.code === 0 && /"budget":\{"read":\d+,"total":\d+/.test(bp) && /"status":\{"items":\[\["reported",1\]\],"note":"Nothing was re-run for this page."/.test(bp), r.out);

// Ask mode: starter prompts are checked; serve.mjs --check builds and validates without any model client.
r = build(base({ prompts: ["x".repeat(120)] }), sql, "prompts");
expect("starter prompts over 90 characters are refused", r.code === 1 && /prompts:/.test(r.out), r.out);
writeFileSync(join(T, "ask.json"), JSON.stringify(base({ prompts: ["What should I review first?"] })));
const sv = spawnSync(process.execPath, [join(K, "scripts/serve.mjs"), join(T, "ask.json"), "--diff", TRICKY, "--check"], { encoding: "utf8", env: { ...process.env, PATH: "" } });
expect("serve.mjs --check builds and sizes the page with no client installed", sv.status === 0 && /^ok: page [\d,]+ characters/m.test(sv.stdout), sv.stdout + sv.stderr);
const svBad = spawnSync(process.execPath, [join(K, "scripts/serve.mjs"), join(T, "prompts.json"), "--diff", TRICKY, "--check"], { encoding: "utf8" });
expect("serve.mjs stops on the same build errors", svBad.status === 1 && /prompts:/.test(svBad.stderr), svBad.stdout + svBad.stderr);
// The headline is one short sentence; the rest belongs in the lede.
r = build(base({ answer: "One. Two sentences here make it too long for a headline that a reader takes in at a glance today." }), sql, "headline");
expect("a long or two-sentence headline is warned about", r.code === 0 && /it is the headline/.test(r.out) && /more than one sentence/.test(r.out), r.out);
// "How" steps: build without a line, must stay inside the change's files, and the block needs at least one change with steps.
const howQ = q({ blocks: [{ how: true }, { changes: true, level: "deep" }, { checks: [{ state: "reported", t: "x", sub: "y" }], level: "deep" }] });
const fixWith = how => base({ questions: howQ, changes: [{ id: "x", kind: "fix", title: "T", what: "w", before: "b", after: "a", plain: "p", files: ["**"], ...(how ? { how } : {}) }] });
r = build(fixWith([{ t: "first", code: "f()" }, { t: "second" }]), sql, "how-ok");
expect("how steps without a line build", r.code === 0, r.out);
r = build(fixWith([{ t: "first", at: "nope/missing.ts" }, { t: "second" }]), sql, "how-bad");
expect("a how step pointing outside the change is an error", r.code === 1 && /how\[0\]: "nope\/missing.ts" is not one of this change's files/.test(r.out), r.out);
r = build(fixWith(null), sql, "how-missing");
expect('{ how: true } with no steps anywhere is an error', r.code === 1 && /no change has "how" steps/.test(r.out), r.out);

// The question panel is inlined into the served page: it must parse and hold no "</script".
const chat = readFileSync(join(K, "assets/chat.js"), "utf8");
let parses = true; try { new Function(chat); } catch { parses = false; }
expect("chat.js parses and can be inlined", parses && !/<\/script/i.test(chat), "");

rmSync(T, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
