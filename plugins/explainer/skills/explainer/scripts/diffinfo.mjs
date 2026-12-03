#!/usr/bin/env node
// Helpers for code-change explainers.
//   node diffinfo.mjs range --repo <path> --since "<when>" [--until "<when>"] [--branch main]
//       First-parent commits on the branch in the window, the base to diff from, and the command.
//   node diffinfo.mjs files <change.diff> [--repo <path> --range <base>..<head>]
//       Every file with +/− and its hunks' new-side line ranges; with --range, which commit touched what.
//   node diffinfo.mjs skeleton <change.diff> --repo <path> --range <base>..<head> > spec.json
//       A starter spec: files grouped by commit, housekeeping in "others", size bars computed. Rewrite every TODO.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const argv = process.argv.slice(2), mode = argv.shift();
const opt = k => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const git = (repo, ...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", maxBuffer: 64 << 20 }).trim();

if (mode === "range") {
  const repo = opt("--repo") || ".", since = opt("--since"), until = opt("--until"), branch = opt("--branch") || "HEAD";
  if (!since) { console.error('need --since, e.g. --since "24 hours ago" or --since "2026-12-02 00:00"'); process.exit(1); }
  const a = ["log", "--first-parent", "--format=%H%x09%cd%x09%P%x09%s", "--date=format:%Y-%m-%d %H:%M", `--since=${since}`];
  if (until) a.push(`--until=${until}`);
  a.push(branch);
  const rows = git(repo, ...a).split("\n").filter(Boolean).map(l => { const [sha, date, parents, subject] = l.split("\t"); return { sha, date, parents: parents.split(" "), subject }; });
  if (!rows.length) { console.log("No commits on the branch in that window."); process.exit(0); }
  const head = rows[0].sha, oldest = rows[rows.length - 1], base = oldest.parents[0];
  console.log(`Window: since "${since}"${until ? ` until "${until}"` : ""} on ${branch}, first-parent (merges count when they landed).`);
  console.log(`${rows.length} commit(s) on the branch, newest first:`);
  rows.forEach(r => console.log(`  ${r.sha.slice(0, 9)}  ${r.date}  ${r.parents.length > 1 ? "merge " : ""}${r.subject.slice(0, 90)}`));
  const merged = rows.filter(r => r.parents.length > 1).map(r => git(repo, "rev-list", "--count", `${r.parents[0]}..${r.parents[1]}`)).reduce((s, n) => s + +n, 0);
  if (merged) console.log(`Merges bring in ${merged} more commit(s) from side branches (they may be dated earlier).`);
  console.log(`\nBase: ${base.slice(0, 9)} (parent of the oldest)   Head: ${head.slice(0, 9)}`);
  console.log(`Diff:  git -C ${repo} diff ${base.slice(0, 9)}..${head.slice(0, 9)} > change.diff`);
  console.log(`Log:   git -C ${repo} log --format='%h %s%n%b' ${base.slice(0, 9)}..${head.slice(0, 9)}`);
  console.log(`\nSay the window in sub1, e.g. "Commits on main from <first time> to <last time>, including N merged ticket branches."`);
} else if (mode === "files") {
  const diffPath = argv.find(x => !x.startsWith("--") && x !== opt("--repo") && x !== opt("--range"));
  if (!diffPath) { console.error("need a diff file"); process.exit(1); }
  const files = []; let f = null, n = 0, o = 0;
  for (const line of readFileSync(diffPath, "utf8").split("\n")) {
    if (line.startsWith("diff --git")) { f = { path: line.split(" b/").slice(1).join(" b/"), add: 0, del: 0, st: "", hunks: [] }; files.push(f); continue; }
    if (!f) continue;
    if (line.startsWith("new file")) f.st = " (new)"; if (line.startsWith("deleted file")) f.st = " (deleted)";
    const m = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)/);
    if (m) { o = +m[1]; n = +m[3]; f.hunks.push({ from: n, to: n + (m[4] === undefined ? 1 : +m[4]) - 1, add: 0, del: 0, ctx: m[5].slice(0, 60) }); continue; }
    if (/^(\+\+\+|---)/.test(line)) continue;
    const hk = f.hunks[f.hunks.length - 1];
    if (line.startsWith("+")) { f.add++; if (hk) hk.add++; n++; } else if (line.startsWith("-")) { f.del++; if (hk) hk.del++; o++; } else if (line.startsWith(" ")) { n++; o++; }
  }
  const T = files.reduce((a, x) => [a[0] + x.add, a[1] + x.del], [0, 0]);
  console.log(`${files.length} files, +${T[0]} −${T[1]}. Hunk ranges are new-side lines (use them, or "match" text, for notes).\n`);
  files.forEach(x => { console.log(`${x.path}${x.st}  +${x.add} −${x.del}`); x.hunks.forEach(hk => console.log(`    ${hk.from}–${hk.to}  +${hk.add} −${hk.del}  ${hk.ctx}`)); });
  const repo = opt("--repo"), range = opt("--range");
  if (repo && range) {
    console.log(`\nWhich commit touched what (commits often mark the seams between changes):`);
    const out = git(repo, "log", "--reverse", "--format=@@%h %s", "--name-only", range);
    for (const block of out.split("@@").filter(Boolean)) { const [head, ...paths] = block.trim().split("\n").filter(Boolean); console.log(`  ${head.slice(0, 100)}`); paths.slice(0, 12).forEach(p => console.log(`      ${p}`)); if (paths.length > 12) console.log(`      … ${paths.length - 12} more`); }
  }
} else if (mode === "skeleton") {
  // A starter spec: files grouped by the first-parent commit (or merge) that brought them in,
  // housekeeping files sent to "others", and size bars computed per group. Edit everything.
  const repo = opt("--repo") || ".", range = opt("--range");
  const diffPath = argv.find(x => !x.startsWith("--") && x !== opt("--repo") && x !== opt("--range"));
  if (!diffPath || !range) { console.error("usage: node diffinfo.mjs skeleton change.diff --repo <path> --range <base>..<head> > spec.json"); process.exit(1); }
  const stat = {}; let cur = null;
  for (const line of readFileSync(diffPath, "utf8").split("\n")) {
    if (line.startsWith("diff --git")) { cur = line.split(" b/").slice(1).join(" b/"); stat[cur] = [0, 0]; continue; }
    if (!cur || /^(\+\+\+|---)/.test(line)) continue;
    if (line.startsWith("+")) stat[cur][0]++; else if (line.startsWith("-")) stat[cur][1]++;
  }
  const HOUSE = [/(^|\/)tickets\//, /(^|\/)(decisions|adr|adrs)\//i, /(^|\/)CHANGELOG/i, /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pubspec\.lock|Cargo\.lock|go\.sum)$/, /(^|\/)generated\//, /\.g\.dart$|\.freezed\.dart$/];
  const commits = git(repo, "log", "--first-parent", "--reverse", "--format=%H%x09%P%x09%s", range).split("\n").filter(Boolean).map(l => { const [sha, p, subject] = l.split("\t"); return { sha, parent: p.split(" ")[0], merge: p.includes(" "), subject }; });
  const seen = new Set(), groups = [], others = new Set();
  for (const c of commits) {
    const touched = git(repo, "diff", "--name-only", `${c.parent}..${c.sha}`).split("\n").filter(p => p && stat[p] && !seen.has(p));
    const mine = [];
    for (const p of touched) { seen.add(p); if (HOUSE.some(r => r.test(p))) others.add(p); else mine.push(p); }
    if (mine.length) groups.push({ c, files: mine });
  }
  for (const p of Object.keys(stat)) if (!seen.has(p)) (HOUSE.some(r => r.test(p)) ? others.add(p) : groups.length ? groups[groups.length - 1].files.push(p) : others.add(p));
  const slug = s => s.toLowerCase().replace(/^merge (ticket\/)?/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "change";
  const changes = groups.map((g, i) => {
    const add = g.files.reduce((s, p) => s + stat[p][0], 0), del = g.files.reduce((s, p) => s + stat[p][1], 0);
    return { id: slug(g.c.subject) + (groups.slice(0, i).some(x => slug(x.c.subject) === slug(g.c.subject)) ? "-" + i : ""), kind: "change", title: "TODO: what it does, ≤ 8 words", short: "TODO: bar label, ≤ 28 chars",
      what: "TODO", before: "TODO", after: "TODO", why: `TODO from: ${g.c.sha.slice(0, 9)} ${g.c.subject.slice(0, 120)}`, risk: { level: "low", t: "TODO" },
      files: g.files, notes: [], _size: { add, del, files: g.files.length } };
  });
  const spec = {
    _read_me: "Starter spec from diffinfo skeleton. Groups follow commits, not intent: merge, split and reorder them by reason, rewrite every TODO, drop the _ keys, then build.",
    brand: { name: "TODO: what the range is", sub: "{totals}" },
    answer: "TODO: one or two sentences, ≤ 45 words, at most two **bold** phrases.",
    sub1: `TODO: say the window. ${commits.length} first-parent commit(s) in ${range}.`,
    questions: [
      { id: "shipped", q: "What shipped?", color: "blue", summary: "<ul class='ticks'><li>TODO</li></ul>", depth: "<p>TODO</p>",
        pic: { kind: "bars", label: "Lines added and removed per change", fromChanges: true },
        blocks: [{ overview: true, level: "shallow" }] },
      { id: "matters", q: "What matters most?", color: "rose", summary: "<p>TODO</p>", depth: "<p>TODO</p>" },
      { id: "changed", q: "What changed?", color: "teal", summary: "<ul class='ticks'><li>TODO</li></ul>", depth: "<p>TODO</p>",
        blocks: [{ h3: `${changes.length} changes, in reading order`, level: "deep" }, { changes: true, level: "deep" }] },
      { id: "risks", q: "What are the risks?", color: "orange", summary: "<p>TODO</p>", depth: "<p>TODO</p>",
        blocks: [{ items: [{ chip: "medium", tone: "orange", t: "TODO", sub: "TODO" }] }, { level: "deep", h3: "What was checked" }, { level: "deep", checks: [{ state: "reported", t: "TODO", sub: "TODO" }] },
          { level: "deep", h3: "Where to look first" }, { level: "deep", where: [] }, { level: "deep", h3: "Not covered by any check" }, { level: "deep", list: ["TODO"] }] }
    ],
    changes: changes.map(({ _size, ...c }) => c),
    others: (() => {
      // One entry per folder and role, as a glob, with the role guessed from the path.
      const role = p => /(^|\/)tickets\//.test(p) ? "tickets" : /(decisions|adr|adrs)\//i.test(p) || /CHANGELOG/i.test(p) ? "docs" : /lock|\.sum$/.test(p) ? "generated" : "generated";
      const byDir = {};
      for (const p of others) { const d = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ""; const k = d + "|" + role(p); (byDir[k] = byDir[k] || []).push(p); }
      return Object.entries(byDir).map(([k, ps]) => { const [d, r] = k.split("|"); const ext = [...new Set(ps.map(p => p.slice(p.lastIndexOf("."))))]; const match = ps.length === 1 ? ps[0] : `${d ? d + "/" : ""}*${ext.length === 1 ? ext[0] : ""}`; return { match, role: r, note: `${ps.length} file${ps.length === 1 ? "" : "s"}` }; });
    })(),
    appendix: [{ id: "other", title: "Other files", level: "deep", blocks: [{ otherFiles: true }] }],
    sources: []
  };
  console.log(JSON.stringify(spec, null, 1));
  console.error(`skeleton: ${changes.length} group(s) from ${commits.length} commit(s), ${others.size} file(s) in others. Questions use the digest set; switch to the fix/feature set if it's one change.` + (changes.length > 6 ? `\nMerge the ${changes.length} groups down to 6 or fewer changes by reason before building (the build warns above 6).` : ""));
} else {
  console.log("usage:\n  node diffinfo.mjs range --repo <path> --since \"<when>\" [--until \"<when>\"] [--branch main]\n  node diffinfo.mjs files <change.diff> [--repo <path> --range <base>..<head>]\n  node diffinfo.mjs skeleton <change.diff> --repo <path> --range <base>..<head> > spec.json");
  process.exit(mode ? 1 : 0);
}
