# Code changes

A code change uses the same page with four questions, plus the change list and the real diff. Pass the diff with `--diff change.diff`; the build attaches each file's full diff to its change, so code is never typed into the spec.

## 1. Pin the range

| The user says | Window | Example |
| --- | --- | --- |
| "the past 24 hours", "the last day", "recently" | rolling, ending now | `--since "24 hours ago"` |
| "yesterday", "on 2 Dec", "this week" | calendar | `--since "2026-12-02 00:00" --until "2026-12-03 00:00"` |
| a PR, a branch, two tags | exact | `gh pr diff 412`, `git diff main...feature`, `git diff v1.2..v1.3` |

```
node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" range --repo <repo> --since "<when>" [--until "<when>"] [--branch main]
```

It lists the first-parent commits in the window (a merge counts when it landed, and brings its branch's commits with it), the base (the parent of the oldest one), the head, and the exact `git diff` to run. If the window is ambiguous, say which one you used in `sub1`, e.g. "Commits on main from 00:24 to 18:30 on 2 Dec, including 4 merged ticket branches."

Then list the files, their line ranges, and the commits that touched them:

```
node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" files change.diff --repo <repo> --range <base>..<head>
```

Then start the spec from a skeleton instead of a blank file:

```
node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" skeleton change.diff --repo <repo> --range <base>..<head> > spec.json
```

It groups files by the first-parent commit (or merge) that brought them in, sends housekeeping (tickets, decision records, lock files, generated code) to `others`, and quotes each commit subject in `why` as a starting point. Commit groups are not changes: merge groups that share a reason (several CI fixes are one change) until there are **6 or fewer**, split a commit that did two things, and put them in reading order. The `others` entries come with a guessed role and a folder glob; check them, and move a file into a change when it is part of that change's story (generated code that the change regenerated, for example). The size bars use `"fromChanges": true`, so the build draws them from your final changes (label: each change's `short`, else its `title`); never type those numbers. The build refuses any leftover TODO.

## 2. The four questions

Pick the set by what the range is.

| Range | Questions |
| --- | --- |
| One fix | *What broke?* · *Why did it break?* · *What changed?* · *What are the risks?* |
| One feature | *What does it add?* · *Why is it needed?* · *What changed?* · *What are the risks?* |
| A digest: a day, a release, several unrelated changes | *What shipped?* · *What matters most?* · *What changed?* · *What are the risks?* |

How each question uses the two depths:

| | Summary (anyone) | In depth (reviewer) |
| --- | --- | --- |
| **What broke? / What does it add?** | What a user saw or will see, in their words. Picture: `compare` (before → after). | The exact failure or capability: error messages, which call, versions and times. |
| **Why did it break? / Why is it needed?** | The cause in one or two plain sentences. Picture: the cause to scale if it has numbers (`chart`, `bars` or `custom`). | The mechanism, with exact function and file names. |
| **What shipped?** (digest) | One line per outcome a user would notice, as `ticks`, then `{ "overview": true, "level": "shallow" }`. Picture: `bars` of size per change (changes only, never `others`), or `compare`. | Which versions or releases, when, and anything process-related (bypasses, reverts). |
| **What matters most?** (digest) | The biggest change told like a fix or feature: what broke or what it adds, and why. Picture as above. | Its mechanism in detail. |
| **What changed?** | 2–4 ticks of what is different now. In a single fix or feature, end with `{ "overview": true, "level": "shallow" }`. Picture: `flow` of the new behaviour. | One paragraph on how it works, then `{ "h3": "N changes, in reading order", "level": "deep" }` and `{ "changes": true, "level": "deep" }`. |
| **What are the risks?** | What could go wrong for an ordinary user, plus anything important that wasn't tested. A status list of risks with levels. | `checks`, `where`, and a `list` of what nothing covered. |

Show the overview once: in "What shipped?" for a digest, otherwise in "What changed?".

## 3. changes

Split by intent into 1–6 changes, never by file or folder. One change is one reason the code changed. The commit list from `diffinfo files` usually marks the seams. Order them for reading: what changes behaviour first, then what supports it.

```json
"changes": [
  { "id": "cache", "kind": "fix", "title": "Search results are cached per user",
    "what": "md: what changed and how it works now (1–2 sentences).",
    "before": "What a user or caller saw (≤ 14 words).",
    "after": "What they see now (≤ 14 words).",
    "why": "md: the reason, only from a commit, PR, issue or spec. Omit rather than guess.",
    "risk": { "level": "medium", "t": "What could go wrong, for whom." },
    "files": ["src/search/cache.ts", "src/search/api/*.ts"],
    "notes": [
      { "file": "src/search/cache.ts", "match": "if (Date.now() >= deadline)", "t": "md: why this line matters." },
      { "file": "handler.ts", "match": "retry(3)", "removed": true, "t": "md: a note under a removed line." },
      { "file": "src/search/cache.ts", "line": 42, "t": "md: or give the new-side line number." }
    ] }
],
"others": [
  { "match": "package-lock.json", "role": "generated", "note": "Lock file." },
  { "match": "docs/adr/*.md", "role": "docs", "note": "Decision records." }
]
```

- `kind`: `fix`, `feature`, `change`, `refactor`, `perf`, `security`, `tests`, `docs`, `chore`.
- `short`: optional bar label, ≤ 28 characters (e.g. "Search cache").
- `files` are paths or globs: `*` matches within one folder, `**/` matches zero or more folders (`docs/**/*.md` includes `docs/a.md`), a lone `**` matches anything. **Every file in the diff must be claimed by a change or by `others`**, or the build fails and lists the leftovers.
- **A file can belong to more than one change** when it truly serves both (a version file bumped by two releases, a shared config). It's shown under each and counted once in the page totals; the build lists such files so you can confirm.
- `notes` go under real diff lines. Prefer `"match"`: text that appears on the line. Added lines are searched first, then unchanged context; `"removed": true` searches removed lines. If the text appears more than once, the build uses the first and warns; make it more specific or add `"nth": 2`. Put 1–6 notes on the lines a reviewer must read.
- `others` holds files that need no explanation (generated code, version bumps, lock files, decision records, tickets). Show them collapsed in an appendix: `"appendix": [{ "id": "other", "title": "Other files", "level": "deep", "blocks": [{ "otherFiles": true }] }]`.

## 4. where

```json
{ "level": "deep", "h3": "Where to look first" },
{ "level": "deep", "where": [
  { "at": "src/search/cache.ts", "match": "if (Date.now() >= deadline)", "t": "md: what to check here.", "change": "cache" }
] }
```

`at` is a path from the diff (a unique path ending is enough). Point at a line with `"match"` (text on an added or unchanged line; the build turns it into a line number) or `"line"`, or give neither to point at the file. Clicking an entry opens that file's diff. Order by what to read first: behaviour changes and anything hard to undo come first.

## 5. checks

Copy outcomes; never assume them. A check the author describes in a commit message is `reported`, not `passed`. Something that should have run but didn't is `skipped` (deliberately, with who decided) or `not run`, with the reason. If you ran nothing yourself, say so in the list of what nothing covered.

## 6. Brand

`brand.name`: what the range is, e.g. `"v2.3 → v2.4"`, `"main on 2 Dec"` or `"PR 412: faster search"`. Leave out `brand.sub` and the build writes "N files · +A −D", or write your own with `{totals}` where the counts go.
