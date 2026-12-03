#!/usr/bin/env node
// Helpers for code-change explainers. Run them; there is no need to read this file.
//   node diffinfo.mjs range --repo <path> --since "<when>" [--until "<when>"] [--branch main]
//   node diffinfo.mjs range --repo <path> --from <base> --to <head> [--three-dot]
//       The commits, the base and head to diff, and the exact command that writes change.diff.
//   node diffinfo.mjs files <change.diff> [--repo <path> --range <base>..<head>]
//       Every file with +/− and its hunks' new-side line ranges; with --range, which commit touched what.
//   node diffinfo.mjs skeleton <change.diff> [--repo <path> --range <base>..<head>] > spec.json
//       A starter spec: files grouped by commit, housekeeping in "others". Rewrite every TODO.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parsePatch, DIFF_FLAGS, EMPTY_TREE } from "./lib/patch.mjs";

const argv = process.argv.slice(2), mode = argv.shift();
const VALUED = ["--repo", "--since", "--until", "--branch", "--from", "--to", "--range"];
const opt = k => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const flag = k => argv.includes(k);
const positional = () => argv.find((x, i) => !x.startsWith("--") && !(i > 0 && VALUED.includes(argv[i - 1])));
const git = (repo, ...a) => { try { return execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { console.error(`git ${a.join(" ")} failed: ${(e.stderr || e.message).toString().trim()}`); process.exit(1); } };
const q = s => /^[\w./:@=+-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`;
const short = sha => sha === EMPTY_TREE ? "(empty tree)" : sha.slice(0, 9);
const diffCmd = (repo, base, head) => ["git", "-C", q(repo), ...DIFF_FLAGS, `${base}..${head}`].join(" ") + " > change.diff";

if (mode === "range") {
  const repo = opt("--repo") || ".", branch = opt("--branch") || "HEAD";
  let base, head, rows = [], label;
  if (opt("--from") || opt("--to")) {
    const from = opt("--from"), to = opt("--to") || "HEAD";
    if (!from) { console.error("need --from <base> (a branch, tag or commit) with --to"); process.exit(1); }
    head = git(repo, "rev-parse", "--verify", to + "^{commit}");
    // A branch or PR compares against where it split off (three dots); tags or commits compare directly.
    base = flag("--three-dot") ? git(repo, "merge-base", from, head) : git(repo, "rev-parse", "--verify", from + "^{commit}");
    label = `${from}${flag("--three-dot") ? "..." : ".."}${to}`;
    rows = git(repo, "log", "--first-parent", "--format=%H%x09%cd%x09%P%x09%s", "--date=format:%Y-%m-%d %H:%M", `${base}..${head}`).split("\n").filter(Boolean);
  } else {
    const since = opt("--since"), until = opt("--until");
    if (!since) { console.error('need --since "<when>" (e.g. "24 hours ago" or "2026-12-02 00:00"), or --from/--to'); process.exit(1); }
    const a = ["log", "--first-parent", "--format=%H%x09%cd%x09%P%x09%s", "--date=format:%Y-%m-%d %H:%M", `--since=${since}`];
    if (until) a.push(`--until=${until}`);
    rows = git(repo, ...a, branch).split("\n").filter(Boolean);
    label = `since "${since}"${until ? ` until "${until}"` : ""} on ${branch}`;
    if (!rows.length) { console.log("No commits on the branch in that window."); process.exit(0); }
    head = rows[0].split("\t")[0];
    base = rows[rows.length - 1].split("\t")[2].split(" ")[0] || EMPTY_TREE; // the repository's first commit has no parent
  }
  const list = rows.map(l => { const [sha, date, parents, subject] = l.split("\t"); return { sha, date, merge: parents.includes(" "), parents: parents.split(" "), subject }; });
  console.log(`Range: ${label}. Commits on the branch, first-parent (a merge counts when it landed):`);
  list.forEach(r => console.log(`  ${r.sha.slice(0, 9)}  ${r.date}  ${r.merge ? "merge " : ""}${r.subject.slice(0, 90)}`));
  // Commits brought in by merges, counted once across all merges.
  const side = new Set(); for (const r of list.filter(x => x.merge)) for (const p of r.parents.slice(1)) git(repo, "rev-list", `${r.parents[0]}..${p}`).split("\n").filter(Boolean).forEach(s => side.add(s));
  if (side.size) console.log(`Merges bring in ${side.size} more commit(s) from side branches (they may be dated earlier).`);
  console.log(`\nBase: ${short(base)}   Head: ${short(head)}`);
  console.log(`Range for the other commands: ${base}..${head}`);
  console.log(`Diff:  ${diffCmd(repo, base, head)}`);
  console.log(`\nThe diff is the net change: edits made and reverted inside the range don't appear in it.`);
  if (list.length) console.log(`Say the window in sub1, e.g. "${list.length} commits on main, ${list[list.length - 1].date.slice(11)}–${list[0].date.slice(11)}${side.size ? `, including ${list.filter(x => x.merge).length} merged branches` : ""}."`);
} else if (mode === "files") {
  const diffPath = positional();
  if (!diffPath) { console.error("need a diff file"); process.exit(1); }
  const files = parsePatch(readFileSync(diffPath, "utf8"));
  const T = files.reduce((a, x) => [a[0] + x.add, a[1] + x.del], [0, 0]);
  console.log(`${files.length} files, +${T[0]} −${T[1]}. Ranges are new-side lines; place notes with "match" text or these numbers.\n`);
  for (const x of files) {
    const st = x.binary ? " (binary)" : x.status === "modified" ? "" : x.status === "renamed" ? ` (renamed from ${x.oldPath})` : ` (${x.status === "added" ? "new" : x.status})`;
    console.log(`${x.path}${st}  +${x.add} −${x.del}`);
    let from = null, to = null, ctx = "";
    const flush = () => { if (from !== null) console.log(`    ${from}–${to}  ${ctx}`); from = null; };
    for (const l of x.lines) { if (l.gap) { flush(); ctx = l.ctx || ""; continue; } if (l.k !== "-") { if (from === null) from = l.n; to = l.n; } }
    flush();
  }
  const repo = opt("--repo"), range = opt("--range");
  if (repo && range) {
    console.log(`\nWhich commit touched what (commits often mark the seams between changes):`);
    const out = git(repo, "log", "--reverse", "--first-parent", "-m", "--format=@@%h %s", "--name-only", range);
    for (const block of out.split("@@").filter(Boolean)) { const [hd, ...paths] = block.trim().split("\n").filter(Boolean); console.log(`  ${hd.slice(0, 100)}`); paths.forEach(p => console.log(`      ${p}`)); }
  }
} else if (mode === "skeleton") {
  const repo = opt("--repo") || ".", range = opt("--range"), diffPath = positional();
  if (!diffPath) { console.error("usage: node diffinfo.mjs skeleton change.diff [--repo <path> --range <base>..<head>] > spec.json"); process.exit(1); }
  const files = parsePatch(readFileSync(diffPath, "utf8")), inDiff = new Set(files.map(f => f.path));
  // Housekeeping that rarely needs explaining goes to "others" with this role; version files stay with their change.
  const ROLE = [[/(^|\/)tickets\//, "tickets"], [/(^|\/)(decisions|adrs?)\//i, "docs"], [/(^|\/)CHANGELOG/i, "docs"],
    [/(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pubspec\.lock|Cargo\.lock|go\.sum|poetry\.lock)$/, "generated"], [/(^|\/)generated\/|\.g\.dart$|\.freezed\.dart$/, "generated"]];
  const roleOf = p => (ROLE.find(([r]) => r.test(p)) || [])[1];
  const groups = [], others = [], seen = new Set();
  const take = (title, paths) => { const mine = []; for (const p of paths) { if (!inDiff.has(p) || seen.has(p)) continue; seen.add(p); const r = roleOf(p); if (r) others.push({ match: p, role: r }); else mine.push(p); } if (mine.length) groups.push({ title, files: mine }); };
  let base = null, head = null;
  if (range) {
    [base, head] = range.split("..");
    const commits = git(repo, "log", "--first-parent", "--reverse", "--format=%H%x09%P%x09%s", range).split("\n").filter(Boolean).map(l => { const [sha, p, subject] = l.split("\t"); return { sha, parent: p.split(" ")[0] || EMPTY_TREE, subject }; });
    for (const c of commits) take(`${c.sha.slice(0, 9)} ${c.subject}`, git(repo, "diff", "--name-only", `${c.parent}..${c.sha}`).split("\n").filter(Boolean));
  }
  take("unclassified: no first-parent commit in the range touched these (or no --range was given)", files.map(f => f.path));
  const slug = s => s.toLowerCase().replace(/^[0-9a-f]{9} /, "").replace(/^merge (ticket\/)?/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "change";
  const used = new Set(), changes = groups.map(g => { let id = slug(g.title), k = 2; while (used.has(id)) id = slug(g.title) + "-" + k++; used.add(id);
    return { id, kind: "change", title: "TODO: what it does, ≤ 8 words", short: "TODO: bar label, ≤ 28 chars",
      plain: "TODO: what someone notices, in plain words, no code names (≤ 45 words).",
      how: [{ t: "TODO: what the code does first, as an action (≤ 28 words).", code: "TODO: name", at: g.files[0], match: "TODO: text on the line" }, { t: "TODO: what it does next." }],
      what: "TODO", before: "TODO", after: "TODO", why: `TODO from: ${g.title.slice(0, 140)}`, risk: { level: "low", t: "TODO" }, files: g.files, notes: [] }; });
  const spec = {
    _read_me: "Starter spec. Groups follow commits, not reasons: merge, split and reorder them (6 or fewer), rewrite every TODO, then build. The overview is the list of changes (each row opens to its \"plain\"); \"What changed?\" shows each change's \"how\" steps. Don't repeat either as ticks.",
    brand: { name: "TODO: what the range is", sub: "{totals}" },
    ...(base && head ? { range: { base: base === EMPTY_TREE ? "(empty tree)" : base.slice(0, 9), head: head.slice(0, 9), branch: "main" } } : {}),
    answer: "TODO: the headline, one sentence ≤ 16 words: the outcome. At most one **bold** phrase.",
    lede: "TODO: ≤ 45 words under the headline: the cause, and for a digest how many other changes there are.",
    sub1: "TODO: the window, e.g. \"12 commits on main, 2 Dec 00:24–18:30, including 4 merged branches.\"",
    questions: [
      { id: "shipped", q: "What shipped?", color: "blue", summary: "<p>TODO: two or three sentences: what went out, and what kinds of change there are.</p>", depth: "<p>TODO: versions, times, process.</p>",
        deepPic: { kind: "bars", label: "Lines added and removed per change (size, not importance)", fromChanges: true },
        blocks: [{ overview: true }] },
      { id: "matters", q: "What matters most?", color: "rose", summary: "<p>TODO: the biggest change, told like a fix or feature.</p>", depth: "<p>TODO: its mechanism.</p>", pic: { kind: "compare", label: "TODO", left: { title: "Before", color: "rose", rows: [{ t: "TODO" }] }, right: { title: "After", color: "teal", rows: [{ t: "TODO" }] } } },
      { id: "changed", q: "What changed?", color: "teal", summary: "<p>TODO: one or two sentences on the shape of the change: what moved from where to where.</p>", depth: "<p>TODO</p>",
        blocks: [{ how: true }, { h3: "Where to look first", level: "deep", toc: "Where to look first" }, { level: "deep", where: [{ at: changes[0] ? changes[0].files[0] : "TODO", t: "TODO: what to check here.", change: changes[0] ? changes[0].id : "TODO" }] },
          { h3: `${changes.length} changes, in reading order`, level: "deep" }, { changes: true, level: "deep" }] },
      { id: "risks", q: "What are the risks?", color: "orange", summary: "<p>TODO: what a user could meet; process risks go in depth.</p>", depth: "<p>TODO</p>",
        blocks: [{ items: [{ chip: "medium", tone: "orange", t: "TODO", sub: "TODO" }] }, { level: "deep", h3: "What was checked" }, { level: "deep", checks: [{ state: "reported", t: "TODO", sub: "TODO: who reported it, where" }] },
          { level: "deep", h3: "Not covered by any check" }, { level: "deep", list: ["TODO"] }] }
    ],
    changes,
    others: others.map(o => ({ ...o, note: "" })),
    appendix: others.length ? [{ id: "other", title: "Other files", level: "deep", blocks: [{ otherFiles: true }] }] : [],
    sources: []
  };
  console.log(JSON.stringify(spec, null, 1));
  console.error(`skeleton: ${changes.length} group(s), ${others.length} file(s) in others.` + (changes.length > 6 ? " Merge down to 6 or fewer changes by reason before building." : "") + " Uses the digest questions; switch to the fix/feature set for one change.");
} else {
  console.log("usage:\n  node diffinfo.mjs range --repo <path> --since \"<when>\" [--until \"<when>\"] [--branch main]\n  node diffinfo.mjs range --repo <path> --from <base> --to <head> [--three-dot]\n  node diffinfo.mjs files <change.diff> [--repo <path> --range <base>..<head>]\n  node diffinfo.mjs skeleton <change.diff> [--repo <path> --range <base>..<head>] > spec.json");
  process.exit(mode ? 1 : 0);
}
