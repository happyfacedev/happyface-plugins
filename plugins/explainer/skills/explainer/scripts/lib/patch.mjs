// One unified-diff parser for build.mjs and diffinfo.mjs.
// Inside a hunk a line is classified by its first character only, and the hunk's declared
// lengths are counted down, so content such as "-- comment" or "++i" is never taken for a
// header. Paths come from the ---/+++ headers (quoted paths unescaped), falling back to the
// "diff --git" line; renames, binary files and mode-only changes are marked, not dropped.

const unquote = s => {
  if (!s.startsWith('"')) return s;
  const bytes = []; const body = s.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== "\\") { bytes.push(...Buffer.from(c)); continue; }
    const nx = body[++i];
    if (/[0-7]/.test(nx)) { bytes.push(parseInt(body.slice(i, i + 3), 8)); i += 2; }
    else bytes.push({ n: 10, t: 9, r: 13, '"': 34, "\\": 92 }[nx] ?? nx.charCodeAt(0));
  }
  return Buffer.from(bytes).toString("utf8");
};
const strip = p => (p === "/dev/null" ? null : p.replace(/^[abciwo12]\//, ""));
const headerPath = rest => strip(unquote(rest.replace(/\t.*$/, "").trim()));

export function parsePatch(text) {
  const files = [];
  let f = null, o = 0, n = 0, left = [0, 0];
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  for (const line of lines) {
    // Hunk content always starts with " ", "+", "-" or "\", so a "diff --git" line ends a hunk
    // even if its declared lengths were wrong (a hand-edited patch).
    const inHunk = f && (left[0] > 0 || left[1] > 0) && !line.startsWith("diff --git ");
    if (f && !inHunk && (left[0] > 0 || left[1] > 0)) { f.malformed = true; left = [0, 0]; }
    if (inHunk) {
      const c = line[0];
      if (c === "+") { f.add++; left[1]--; f.lines.push({ k: "+", n: n++, t: line.slice(1) }); }
      else if (c === "-") { f.del++; left[0]--; f.lines.push({ k: "-", o: o++, t: line.slice(1) }); }
      else if (c === "\\") { /* "\ No newline at end of file" */ }
      else { left[0]--; left[1]--; f.lines.push({ k: " ", n: n++, o: o++, t: line.slice(1) }); } // " " or a blank line stripped of its space
      continue;
    }
    if (line.startsWith("\\")) continue;
    if (line.startsWith("diff --git ")) {
      const m = line.slice(11).match(/^("(?:[^"\\]|\\.)*"|\S+) ("(?:[^"\\]|\\.)*"|\S+)$/);
      const b = m ? strip(unquote(m[2])) : line.split(" b/").slice(1).join(" b/");
      f = { path: b, oldPath: m ? strip(unquote(m[1])) : b, status: "modified", binary: false, add: 0, del: 0, lines: [], notes: {} };
      files.push(f); left = [0, 0]; continue;
    }
    if (!f) continue;
    const h = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/);
    if (h) {
      o = +h[1]; n = +h[3];
      left = [h[2] === undefined ? 1 : +h[2], h[4] === undefined ? 1 : +h[4]];
      f.lines.push({ gap: true, ctx: h[5].trim().slice(0, 90), first: f.lines.length === 0, at: n });
      continue;
    }
    if (line.startsWith("--- ")) { const p = headerPath(line.slice(4)); if (p) f.oldPath = p; else f.status = "added"; continue; }
    if (line.startsWith("+++ ")) { const p = headerPath(line.slice(4)); if (p) f.path = p; else { f.status = "deleted"; f.path = f.oldPath; } continue; }
    if (line.startsWith("new file")) { f.status = "added"; continue; }
    if (line.startsWith("deleted file")) { f.status = "deleted"; continue; }
    if (line.startsWith("rename from ")) { f.oldPath = unquote(line.slice(12)); f.status = "renamed"; continue; }
    if (line.startsWith("rename to ")) { f.path = unquote(line.slice(10)); f.status = "renamed"; continue; }
    if (line.startsWith("Binary files") || line.startsWith("GIT binary patch")) { f.binary = true; continue; }
  }
  for (const x of files) {
    if (!x.path) throw new Error("could not read a file path from the diff; create it with the command diffinfo prints");
    // A first hunk that starts at line 1 needs no "⋯" row above it.
    if (x.lines[0] && x.lines[0].gap && x.lines[0].at <= 1 && !x.lines[0].ctx) x.lines.shift();
  }
  return files;
}

// Stable patch flags, independent of the user's git config (prefixes, colour, external diff tools, quoting).
export const DIFF_FLAGS = ["-c", "diff.noprefix=false", "-c", "diff.mnemonicPrefix=false", "-c", "core.quotepath=false", "diff", "--no-color", "--no-ext-diff", "-M"];
// Git's empty tree: the base for a range that starts at the repository's first commit.
export const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
