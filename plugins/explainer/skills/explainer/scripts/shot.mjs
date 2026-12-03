#!/usr/bin/env node
// Screenshots to look at, in readable slices that cover each whole page. Run it; no need to read it.
//   node shot.mjs explainer.html [outdir] [--allow-skip]
// Views: summary and depth (light, dark), depth with every noted file open (light), and two
// narrow views (500 px: the narrowest window headless Chrome allows). Each view is cut into
// screen-sized slices: <view>-01.png, -02.png, … Sideways overflow is measured in the page.
// Exit 1 if a shot fails, or if no browser is found (unless --allow-skip: then "not checked").
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync, execFile } from "node:child_process";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";

const argv = process.argv.slice(2), allowSkip = argv.includes("--allow-skip");
const [page, outdir = "."] = argv.filter(a => a !== "--allow-skip");
if (!page) { console.error("usage: node shot.mjs explainer.html [outdir] [--allow-skip]"); process.exit(1); }
if (!existsSync(page)) { console.error(`no such page: ${page}`); process.exit(1); }
const SLICE = 1800;      // one slice ≈ one tall screen; small enough to read when viewed whole
const OVERLAP = 120;     // slices overlap so nothing falls between two of them
const MAX_H = 40000;     // longer pages are reported, not silently cut
const PARALLEL = 6;      // Chrome processes at once; dozens at once starve each other and fail
const which = c => { try { return execFileSync("which", [c], { encoding: "utf8" }).trim(); } catch { return null; } };
const chrome = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  which("google-chrome"), which("google-chrome-stable"), which("chromium"), which("chromium-browser")].find(p => p && existsSync(p));
if (!chrome) { console.log("No Chrome or Chromium found (set CHROME=/path/to/chrome)."); console.log(allowSkip ? "Screenshots: NOT CHECKED." : "Pass --allow-skip to continue without screenshots."); process.exit(allowSkip ? 0 : 1); }
mkdirSync(outdir, { recursive: true });
const file = "file://" + resolve(page);
const run = (args, timeout) => new Promise(done => {
  const profile = mkdtempSync(join(tmpdir(), "explainer-shot-"));
  execFile(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--virtual-time-budget=3000", `--user-data-dir=${profile}`, ...args], { encoding: "utf8", timeout, maxBuffer: 64 << 20 },
    (err, stdout) => { rmSync(profile, { recursive: true, force: true }); done({ err, stdout: stdout || "" }); });
});
// [name, query, hash, width, prefers-color-scheme (1 light, 0 dark)]
const views = [["summary-light", "", "#summary", 1280, 1], ["summary-dark", "", "#summary", 1280, 0], ["depth-light", "", "#depth", 1280, 1], ["depth-dark", "", "#depth", 1280, 0],
  ["open-light", "?open=1", "#depth", 1280, 1], ["phone-light", "", "#summary", 500, 1], ["phone-open-dark", "?open=1", "#depth", 500, 0]];
let failed = 0;
const measured = await Promise.all(views.map(async ([name, query, hash, width, pref]) => {
  const measure = () => run([`--blink-settings=preferredColorScheme=${pref}`, `--window-size=${width},1000`, "--dump-dom", file + query + hash], 60000);
  let { stdout } = await measure();
  if (!/data-h="\d+"/.test(stdout)) ({ stdout } = await measure()); // one retry: a busy machine can drop a launch
  const h = stdout.match(/data-h="(\d+)"/), o = stdout.match(/data-overflow="(\d+)"/);
  if (!h) { console.log(`! ${name}: the page did not finish rendering (no data-h); a script error?`); failed++; return null; }
  if (o && +o[1] > 0) console.log(`! ${name}: the page is ${o[1]}px wider than the screen and scrolls sideways; find the element that doesn't wrap.`);
  if (+h[1] > MAX_H) console.log(`! ${name}: the page is ${h[1]}px tall; slices stop at ${MAX_H}px.`);
  return Math.min(+h[1], MAX_H);
}));
const jobs = [];
views.forEach(([name, query, hash, width, pref], i) => {
  const H = measured[i]; if (!H) return;
  const n = Math.max(1, Math.ceil((H - OVERLAP) / (SLICE - OVERLAP)));
  for (let k = 0; k < n; k++) {
    const y = Math.min(k * (SLICE - OVERLAP), Math.max(0, H - SLICE)), sep = query ? "&" : "?";
    const out = join(outdir, `${name}-${String(k + 1).padStart(2, "0")}.png`);
    const args = [`--blink-settings=preferredColorScheme=${pref}`, `--window-size=${width},${Math.min(SLICE, H)}`, `--screenshot=${resolve(out)}`, `${file}${query}${sep}y=${y}${hash}`];
    jobs.push(async () => {
      let { err } = await run(args, 120000);
      if (err) ({ err } = await run(args, 120000)); // one retry: a busy machine can drop a launch
      if (err) { failed++; console.log(`failed ${out}: ${err.message.split("\n")[0]}`); } else console.log(`wrote ${out}  (${width}px, ${y}–${y + Math.min(SLICE, H)} of ${H})`);
    });
  }
});
// Run the slices a few at a time.
let next = 0;
await Promise.all(Array.from({ length: PARALLEL }, async () => { while (next < jobs.length) await jobs[next++](); }));
console.log("View every slice. Look for: labels cut off, text over lines, overlapping boxes, empty pictures, anything unreadable in one theme, and in the open views: notes on the right lines.");
process.exit(failed ? 1 : 0);
