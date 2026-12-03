#!/usr/bin/env node
// The standard look: the whole page, Summary and In depth, light and dark, plus narrow views.
//   node shot.mjs explainer.html [outdir]
//   → summary-light.png, summary-dark.png, depth-light.png, depth-dark.png, phone-light.png, phone-depth-dark.png
// Also reports any sideways overflow, measured in the page (no need to judge it by eye).
// Uses headless Chrome/Chromium if found; otherwise says so and exits 0. Shots run in parallel.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync, execFile } from "node:child_process";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";

const [page, outdir = "."] = process.argv.slice(2);
if (!page) { console.error("usage: node shot.mjs explainer.html [outdir]"); process.exit(1); }
const which = c => { try { return execFileSync("which", [c], { encoding: "utf8" }).trim(); } catch { return null; } };
const chrome = [process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  which("google-chrome"), which("google-chrome-stable"), which("chromium"), which("chromium-browser")].find(p => p && existsSync(p));
if (!chrome) { console.log("No Chrome or Chromium found (set CHROME=/path/to/chrome). Skipping screenshots."); process.exit(0); }
mkdirSync(outdir, { recursive: true });
const url = "file://" + resolve(page);
const run = (args, timeout) => new Promise(done => {
  const profile = mkdtempSync(join(tmpdir(), "explainer-shot-"));
  execFile(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--virtual-time-budget=3000", `--user-data-dir=${profile}`, ...args],
    { encoding: "utf8", timeout, maxBuffer: 64 << 20 }, (err, stdout) => { rmSync(profile, { recursive: true, force: true }); done({ err, stdout: stdout || "" }); });
});

// The engine writes the rendered height and any overflow to <html data-h data-overflow>.
// 500 px is the narrowest window headless Chrome allows; it stands in for a phone.
const layouts = [["", 1280], ["#depth", 1280], ["", 500], ["#depth", 500]];
const measured = await Promise.all(layouts.map(async ([hash, width]) => {
  const { stdout } = await run([`--window-size=${width},1000`, "--dump-dom", url + hash], 60000);
  const m = stdout.match(/data-h="(\d+)"/), o = stdout.match(/data-overflow="(\d+)"/);
  if (o && +o[1] > 0) console.log(`! ${width}px${hash ? " " + hash : ""}: the page is ${o[1]}px wider than the screen and scrolls sideways — find the element that doesn't wrap.`);
  return [hash + "@" + width, m ? Math.min(+m[1] + 40, 16000) : 4000];
}));
const H = Object.fromEntries(measured);
const shots = [["summary-light", "", 1280, 1], ["summary-dark", "", 1280, 0], ["depth-light", "#depth", 1280, 1], ["depth-dark", "#depth", 1280, 0], ["phone-light", "", 500, 1], ["phone-depth-dark", "#depth", 500, 0]];
await Promise.all(shots.map(async ([name, hash, width, pref]) => {
  const out = join(outdir, name + ".png"), h = H[hash + "@" + width];
  const { err } = await run([`--blink-settings=preferredColorScheme=${pref}`, `--window-size=${width},${h}`, `--screenshot=${resolve(out)}`, url + hash], 150000);
  console.log(err ? `failed ${out}: ${err.message.split("\n")[0]}` : `wrote ${out}  (${width}×${h})`);
}));
console.log("View every image to the bottom. Look for: labels cut off at edges, text over lines, overlapping boxes, empty pictures, anything unreadable in one theme. Sideways overflow is reported above if there is any. Fix, rebuild, and re-check what you fixed.");
