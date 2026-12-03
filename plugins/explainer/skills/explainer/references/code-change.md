# Code changes

## Contents
1. Pin the range and start the spec
2. The four questions
3. changes and notes
4. where
5. checks
6. others and brand

The page is the same four questions plus the change list and the real diff. The build attaches every file's full diff to its change, so code is never typed into the spec.

## 1. Pin the range and start the spec

| The user says | Run |
| --- | --- |
| "the past 24 hours", "the last day", "recently" (a rolling window ending now) | `diffinfo.mjs range --repo <repo> --since "24 hours ago"` |
| "yesterday", "on 2 Dec", "this week" (calendar days) | `diffinfo.mjs range --repo <repo> --since "2026-12-02 00:00" --until "2026-12-03 00:00"` |
| a branch or a PR (what it adds since it split off) | `diffinfo.mjs range --repo <repo> --from main --to feature --three-dot` (for a PR: `gh pr view 412 --json baseRefName,headRefName`) |
| two tags or commits | `diffinfo.mjs range --repo <repo> --from v1.2 --to v1.3` |
| a diff file you were given | skip `range`; use the file as `change.diff` |

If the user said what the window means, use theirs. `range` prints the commits (first-parent: a merge counts when it landed), the base and head, and the exact command that writes `change.diff`; run that command as printed (it pins git options so your config can't change the output). Say the window in `sub1` in plain words.

Then start the spec and see the files:

```
node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" skeleton change.diff --repo <repo> --range <base>..<head> > spec.json
node "${CLAUDE_SKILL_DIR}/scripts/diffinfo.mjs" files change.diff --repo <repo> --range <base>..<head>
```

The skeleton groups files by the first-parent commit that brought them in, lists housekeeping (tickets, decision records, lock files, generated code) in `others` by exact path with a role, records the range, and wires the size bars. Commit groups are not changes: merge groups that share a reason until there are **6 or fewer**, split a commit that did two things, put them in reading order, and rewrite every TODO (the build refuses leftovers). Move an `others` file into a change when it is part of that change's story.

The diff is the net change: an edit made and reverted inside the range doesn't appear.

## 2. The four questions

| Range | Questions |
| --- | --- |
| One fix | *What broke?* · *Why did it break?* · *What changed?* · *What are the risks?* |
| One feature | *What does it add?* · *Why is it needed?* · *What changed?* · *What are the risks?* |
| A refactor | *What stays the same?* · *Why change it?* · *What moved?* · *How was it checked?* |
| A digest: a day, a release, several unrelated changes | *What shipped?* · *What matters most?* · *What changed?* · *What are the risks?* |

Each question has its own job; none repeats another.

| | Summary (anyone) | In depth (reviewer) |
| --- | --- | --- |
| **What broke? / What does it add?** | What a user saw or will see. Picture: `compare`. | The exact failure or capability: messages, calls, versions, times. |
| **Why did it break? / Why is it needed?** | The cause in plain sentences. Picture: the cause to scale if it has numbers. | The mechanism, with exact names. |
| **What shipped?** (digest) | One sentence on what kind of day or release it was, then `{ "overview": true, "level": "shallow" }`. The overview is the list: don't also write ticks. No picture. | What released and what only landed, versions, times, process (bypasses, reverts). `deepPic`: `bars` with `"fromChanges": true`. |
| **What matters most?** (digest) | The biggest change told like a fix or feature. Numbers compared side by side must measure the same thing; say so when they don't. Picture: `compare`. | Its mechanism. |
| **What changed?** | How the main change works now, in 2–4 ticks; don't list the changes again. In a single fix or feature, end with the overview. Picture: `flow`. | One paragraph, then "Where to look first" (§4), then `{ "h3": "N changes, in reading order", "level": "deep" }` and `{ "changes": true, "level": "deep" }`. |
| **What are the risks?** | What a user could meet, most serious first. Process risks (skipped reviews, bypasses) go In depth unless they are the story. A status list of risks with levels. | `checks` (§5) and a `list` of what nothing covered. |

When several changes are equally important, "What matters most?" takes the one users notice most; if none is user-facing, the riskiest.

Above the questions, `move` tells the reader what to do: which numbered changes need review before merging, a decision to make, or "Nothing to do". The build draws the verification strip under it from your `checks`.

Under "What are the risks?", In depth, end with two short lists: `{ "h3": "Check yourself before merging", "level": "deep" }, { "confirm": [...], "level": "deep" }` (≤ 3 things to confirm personally, each naming where) and, when the sources leave something open, `{ "h3": "Questions for the author", "level": "deep" }, { "ask": [...], "level": "deep" }` (≤ 3).

## 3. changes and notes

```json
"changes": [
  { "id": "cache", "kind": "fix", "title": "Search results are cached per user", "short": "Search cache",
    "what": "md: what changed and how it works now (1–2 sentences).",
    "before": "What a user or caller saw (≤ 14 words).",
    "after": "What they see now (≤ 14 words).",
    "why": "md: the reason, only from a commit, PR, issue or spec. Omit rather than guess.",
    "risk": { "level": "medium", "t": "What could go wrong, for whom." },
    "files": ["src/search/cache.ts", "src/search/api/*.ts"],
    "notes": [
      { "file": "src/search/cache.ts", "match": "if (Date.now() >= deadline)", "t": "md: why this line matters." },
      { "file": "handler.ts", "match": "retry(3", "removed": true, "t": "md: a note under a removed line." }
    ] }
]
```

- `kind`: `fix`, `feature`, `change`, `refactor`, `perf`, `security`, `tests`, `docs`, `chore`. `short` labels the change's bar (≤ 28 characters).
- `why` comes only from a commit, PR, issue or spec, quoted or paraphrased; "From the commit message." alone says nothing, so give the reason itself. When no source gives one, leave `why` out: the card prints "Why: not stated in the commit or PR.", and the open question belongs in `ask`.
- `instead` (md, one sentence, optional): the alternative the sources say was rejected and why ("Not chosen: a longer timeout, because the host kills requests at 30 s."). Same rule: omit rather than guess.
- `roles` (optional): `{ "session-index.ts": "time-boxed refresh loop" }`, ≤ 6 words per file, shown on the collapsed file row so the reader knows what is inside. Files without a role show the opening words of their first note.
- `files`: paths or globs. `*` matches within one folder, `**/` zero or more folders, a lone `**` anything. Every file in the diff belongs to a change or to `others`, never both.
- A file can belong to two changes when it truly serves both (a version file bumped by two releases); the build notes it.
- `notes` go on lines of the change's own files. Give exactly one of `"match"` (text on the line; added lines first, then unchanged; `"removed": true` for removed lines; `"nth": 2` when the text repeats), `"line"` (new-side number) or `"old"` (removed line's old number). A fix, feature or security change over 30 lines needs at least one note.
- The page lists noted files first, then source, tests and docs; long lists fold the rest behind "Show N supporting files". "Open noted files" opens them all.

## 4. where

```json
{ "level": "deep", "h3": "Where to look first", "toc": "Where to look first" },
{ "level": "deep", "budget": true },
{ "level": "deep", "where": [
  { "at": "src/search/cache.ts", "match": "if (Date.now() >= deadline)", "t": "md: what to check here.", "change": "cache" }
] }
```

Put it in "What changed?", before the change cards. `{ "budget": true }` prints, from the diff, how many changed lines need reading and what is safe to skim (tests, docs, generated and housekeeping files). Never let the reading order fall back to the alphabet. `at` is a path from the diff (a unique ending is enough), `change` the change it belongs to. Point at a line with `"match"` or `"line"`, or at the whole file with neither. Clicking opens the file inside that change, scrolls to the line and marks it. Order: behaviour changes and anything hard to undo first.

## 5. checks

Copy outcomes; never assume them. `passed` means you saw it pass: say what ran. A result described in a commit message is `reported`, with who said it. A test that passes alone but flaked in CI is `partial`. Something skipped on purpose is `skipped`, with who decided; something nobody ran is `not run`. If you ran nothing, say so in the list of what nothing covered (without "I": "Not re-run for this page").

## 6. others and brand

`others` holds files that need no explanation, listed by exact path (the skeleton does this) with a role: `generated`, `docs`, `tickets`, `version`. Show them with the appendix `{ "id": "other", "title": "Other files", "level": "deep", "blocks": [{ "otherFiles": true }] }`; the build refuses `others` with nothing showing them.

`brand.name` says what the range is: `"v2.3 → v2.4"`, `"main on 2 Dec"`, `"PR 412: faster search"`.
