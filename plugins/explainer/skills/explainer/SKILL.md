---
name: explainer
description: Explain something as one readable page that answers four plain questions, with a Summary / In depth switch, true pictures, a contents rail and light/dark themes. Use when the user wants to understand a code change (a pull request, commits, a branch, a diff, "what changed in the last day", a release, what the agent just did), a concept ("explain X", "what is X?"), or how a system or process works, or says "run /explainer". Not for choosing between options, and not for a fact one line of chat answers.
---

# explainer: four questions, two depths

Every explainer is the same page: a sticky contents rail on the left (with the **Summary / In depth** switch and a **Light / Dark** theme switch), one answer sentence at the top, then **four questions** down the page. Summary answers each question in plain words with one picture. In depth adds the technical detail under the same questions. The look is fixed by `assets/engine.css`; never restyle it, add fonts, or write your own page.

`${CLAUDE_SKILL_DIR}` below is the folder that holds this SKILL.md.

Read `references/format.md` before writing a spec. For a code change, also read `references/code-change.md`. Finished examples: `examples/leap-years.json` (+ `.js`) for a concept, `examples/change.json` (+ `change.diff`) for a code change.

## Procedure

1. **Get it right first.** Work in your scratchpad, never in the repository.
   - **A code change.** Pin the range before anything else:
     - If the user (or whoever briefed you) says what the window means, use theirs. Otherwise "the past N hours / the last day" is a rolling window ending now, and "yesterday" or "on <date>" is that calendar day. Count commits on the branch by when they landed (first-parent), so a merged branch counts on its merge date.
     - Run `node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" range --repo <repo> --since "<when>" [--until "<when>"]`. It prints the commits, the base and head, and the `git diff` command. Write the diff to `change.diff`.
     - Run `node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" files change.diff --repo <repo> --range <base>..<head>` to see every file, its line ranges, and which commit touched what.
     - Start the spec with `node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" skeleton change.diff --repo <repo> --range <base>..<head> > spec.json`. It groups files by the commit that brought them in, puts tickets, decision records and lock files in `others`, and computes the size bars. Then merge and split the groups by intent, reorder them, and rewrite every TODO (the build refuses leftovers). No generator script of your own is needed.
     - Read the diff, the commit messages and the tests. Take check results from real runs or the commits, never from memory.
   - **A concept.** Check anything that may have changed (status, records, prices, "is it solved?") against primary sources with a fresh search, and search for the opposite of what you believe. Record the date in `checked`.
   - Compute every number with a script instead of recalling it.
2. **Write the answer:** one or two sentences, 45 words or fewer, that answer the whole question for someone who reads nothing else. Bold at most two phrases with `**…**` (the build enforces it). Never start with "You asked".
3. **Pick four questions** a reader would ask, in the order they'd ask them (3–5 allowed):
   - **One fix:** *What broke?* · *Why did it break?* · *What changed?* · *What are the risks?*
   - **One feature:** *What does it add?* · *Why is it needed?* · *What changed?* · *What are the risks?*
   - **A day, a release, or several unrelated changes (a digest):** *What shipped?* · *What matters most?* · *What changed?* · *What are the risks?* "What shipped?" lists every outcome a user would notice, one line each. "What matters most?" explains the biggest change: what broke or what it adds, and why. When one story dominates (a hotfix in a busy day), it goes in "What matters most?"; every other change still gets its line in "What shipped?" and its card in "What changed?". When several are equal, pick the one users notice most; if none is user-facing, the riskiest. Don't let one change's story stand for the whole range.
   - **A concept:** *What does it say?* · *Why does it matter?* · *Where does it stand?* · *What's still unknown?*
   - **A system or process:** *What problem does it solve?* · *How does it work?* · *How do you know it's right?* · *What can still go wrong?*
4. **Write each question twice.**
   - `summary`: plain words for anyone, 80 words or fewer (the build counts the text with tags removed, list items included), no jargon or code names, key facts in `<b>`.
   - `depth`: the technical version for reviewers and experts: exact names, mechanisms, numbers, what was checked.
5. **One true picture per question** where a picture helps. Prefer the built-in kinds, which lay themselves out: `compare` (before → after), `flow` (steps with arrows), `bars` (amounts to scale), `chart` (lines on axes). Use `custom` SVG only when none fits. Data comes from a script, never by eye.
   - **Labels inside a drawing are fine and expected:** axis labels, values, box text, a label on a line.
   - **Nothing goes under or beside a picture as a caption:** no "Source: …", "Illustration of …", footnotes or "drawn to scale" lines. If it matters, say it in the question's text; put sources in `sources`.
   - Nothing animates or plays.
6. **Add depth blocks:** status lists (proven / claimed / disputed, or risk levels), numbered steps, rows that expand. For a code change: the change overview in Summary, the change cards with their files (each file collapsed; clicking opens its full diff with your notes), where to look first, checks, and what nothing covered. Place notes with `"match": "text on the line"`; no need to work out line numbers.
7. **Build:**
   `node "${CLAUDE_SKILL_DIR}/scripts/build.mjs" spec.json explainer.html [--custom pics.js] [--diff change.diff]`
   Fix every error and every warning. For a code change the build fails if any file in the diff belongs to no change or `others` entry, or if a note can't be placed.
8. **Look.** Run `node "${CLAUDE_SKILL_DIR}/scripts/shot.mjs" explainer.html shots`. It captures the whole page (Summary and In depth, light and dark, and two narrow views) and reports any sideways overflow. View every image to the bottom. Check for labels cut off at edges, text over lines, overlapping boxes, empty pictures, and anything unreadable in one theme. If you fix something, rebuild, re-shoot, and look at that spot once more. Then stop.
9. **Show it**, unless you were told not to: if you can publish an artifact, publish `explainer.html`; otherwise run `open explainer.html` (`xdg-open` on Linux). Always give the full path.
10. **Say in a few lines:** the one-sentence answer, the range or sources it covers, what the pictures are computed from, which checks ran and which didn't, and anything you couldn't verify.

## Writing

Plain words, short sentences, one idea each. Explain a term the moment it appears, or don't use it. Say what things do before what they're called. In Summary, write for someone who will never open In depth. In depth, write for someone who will review or rely on it. No filler, no em-dash asides, no "it's worth noting".

Keep what is known apart from what is claimed: proven, computed, reported by an author, claimed, disputed and not checked each get their own chip, and "not checked" is always stated.
