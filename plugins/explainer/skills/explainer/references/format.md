# spec.json: the explainer format

## Contents
- Text formats
- Page fields
- Question fields
- Blocks
- Pictures: compare, flow, bars, chart, custom
- Build messages

`scripts/build.mjs` checks one JSON spec and writes one self-contained HTML page.

## Text formats

| Fields | Format |
| --- | --- |
| `summary`, `depth`, `html` blocks, `rows[].body` | *html*: `<p>`, `<b>`, `<i>`, `<code>`, `<ul class='ticks'><li>` |
| `answer`, change `what` / `why` / `before` / `after` / `risk.t`, notes, `items`, `checks`, `steps`, `list`, `where[].t`, `compare` rows | *md*: `**bold**` and `` `code` `` |
| picture labels drawn in SVG (`chart`), titles (`q`, `brand`, change `title`), `bars` and `flow` text | plain text |

## Page fields

| Key | Required | What it is |
| --- | --- | --- |
| `brand` | yes | `{ "name": "Why Leap Years Exist", "sub": "Calendars · numbers computed on this page" }`. Name: 2–5 words. Sub: facts. In code mode leave `sub` out (the build writes "N files · +A −D") or use `{totals}`, which expands to exactly that. |
| `title` | no | Browser tab name. Default: `brand.name`. |
| `answer` | yes | *md*. The headline: one sentence, ≤ 16 words, the outcome, ≤ 1 bold phrase. |
| `lede` | no | *md*, ≤ 45 words, under the headline: the cause and the rest of the story in one or two sentences. |
| `sub1` | no | One short line under the lede: the window or scope, in words anyone reads. |
| `move` | code: yes | *md*, ≤ 25 words, shown under `sub1` as "Your move": the one thing to do (numbered changes to review, a decision, or "Nothing to do"). The build then draws a verification strip from the `checks` blocks (or the sources count and the date in `checked`). |
| `questions` | yes | 3–5, usually 4. |
| `appendix` | no | Sections after the questions: `[{ "id", "title", "level": "deep", "blocks": [...] }]`. |
| `sources` | no | `[{ "label", "url", "note" }]`. `url` is an http(s) link or a `#section`. |
| `checked` | no | How and when facts were checked. Shown at the foot of every page, with the range and build date. |
| `prompts` | no | Ask mode only: 1–4 starter questions for the empty panel, each under 90 characters (`interactive.md`). |
| `range` | code only | `{ "base", "head", "branch" }`, written by the skeleton. Shown at the foot. |
| `changes`, `others` | code only | See `code-change.md`. Requires `--diff`. |

## Question fields

| Key | Required | Rule |
| --- | --- | --- |
| `id` | yes | Short, unique: `"why"`. The anchor. |
| `q` | yes | The question, ending in `?`. |
| `color` | yes | `blue`, `violet`, `orange`, `sky`, `plum`, `rose`, `teal`; one per question. Rose for the problem or risk, teal for the fix or what is known. |
| `summary` | yes | *html*, ≤ 80 words. Shown in both modes. |
| `depth` | no | *html*. In depth only, shown under the summary and picture. Adds, never restates. |
| `pic` | no | One picture, shown in both modes. |
| `deepPic` | no | A second picture, In depth only, answering a different technical question. |
| `blocks` | no | Extra content in order. `"level": "deep"` puts a block in the In-depth group; `"shallow"` shows it only in Summary; neither shows it in both. `"toc": "Title"` adds a rail entry. |

How a question renders: lead (summary) → shared picture → shared blocks → one "In depth" group (depth text, deepPic, deep blocks). Summary is therefore an exact prefix of In depth.

## Blocks

Each block has exactly one of these keys (plus optional `level`, `toc`, `id`). Empty lists are errors.

| Block | Shape |
| --- | --- |
| heading | `{ "h3": "What was checked" }` |
| status list | `{ "items": [{ "chip": "Proven", "tone": "teal", "t": "md title", "sub": "md detail" }] }`. Chips name a state: Proven/teal, Computed/blue, Reported/sky, Claimed/orange, Disputed/rose, Not yet/rose, or a risk level (a `high` chip is drawn solid). |
| checks | `{ "checks": [{ "state": "passed", "t": "…", "sub": "…" }] }`. `passed`: you saw it pass (say what ran). `reported`: someone else says so (say who, where). `partial`: passes with a caveat (flaky, alone only). `failed`. `skipped`: deliberately, say who decided. `not run`: say why. Passed and failed are drawn solid; reported is blue, never green. |
| steps | `{ "steps": [{ "t": "md", "sub": "md" }] }`, numbered. |
| plain list | `{ "list": ["md", "md"] }`, e.g. what nothing covered. |
| expandable rows | `{ "rows": [{ "title": "…", "meta": "short right label", "body": "html" }] }` |
| reviewer checklist | `{ "confirm": ["md", "md", "md"] }`: things the reader should confirm personally, each an action naming where ("A tag push can never set the skip switch: read `release.yml` line 49."). ≤ 3, ticked off in the page. |
| questions for the author | `{ "ask": ["Why 5 seconds per request rather than nearer the limit?"] }`: what the sources leave open, ≤ 3, each starting *Why*, *Was*, *Is* or *How*. |
| worked example | `{ "trace": { "label": "…", "cols": ["Year", "÷ 4", "÷ 100", "÷ 400", "Leap year?"], "rows": [[1900, "yes", "yes", "no", "no"], …], "mark": 0 } }`: one concrete case worked through, 3–6 rows, `mark` highlights the row the text discusses. Values from a script. Put it in Summary (shared), not In depth. For a code change: input → old output → new output, from a test or fixture. |
| change list (code) | `{ "overview": true }`: one row per change. A row opens in place to the change's `plain` account, before and after, why and risk, with buttons to its steps and its code. |
| how it works (code) | `{ "how": true }`: one card per change with `how` steps, in order, each step's chip opening its line; changes without steps get one line. Put it in "What changed?". |
| prose | `{ "html": "…" }` |
| picture | `{ "pic": { … } }` |
| code only | `{ "overview": true }`, `{ "changes": true }`, `{ "where": [...] }`, `{ "budget": true }`, `{ "otherFiles": true }`. See `code-change.md`. |

A concept page may end with a "Check yourself" appendix that asks for a prediction before showing the answer: `{ "id": "check", "title": "Check yourself", "blocks": [{ "rows": [{ "title": "Is 2100 a leap year? Decide before you open this.", "body": "<p><b>No.</b> It divides by 100 but not by 400.</p>" }] }] }`. 2–3 questions, each answerable from the page, no tricks. Never on a code change.

## Pictures

Every picture needs a `label`: a sentence saying its takeaway, read by screen readers. Labels inside a picture are part of it; never add a caption line under it ("Source:", "drawn to scale"). Built-in pictures lay themselves out at the width they are shown, so their text stays readable on a phone.

### compare: before → after

```json
{ "kind": "compare", "label": "A repeat search no longer reaches the engine",
  "left":  { "title": "Before", "color": "rose", "rows": [{ "t": "md: what you saw", "sub": "md: detail" }] },
  "right": { "title": "After",  "color": "teal", "rows": [{ "t": "Results come from your saved copy" }] } }
```

Up to 5 rows a side. Stacks vertically on a phone.

### flow: steps joined by arrows

```json
{ "kind": "flow", "label": "…",
  "steps": [{ "t": "Request", "sub": "user + query", "color": "blue" }, { "t": "Cache", "sub": "≤ 5 min old?", "color": "teal" }, { "t": "Answer", "color": "blue" }],
  "below": { "index": 1, "t": "Search engine", "sub": "only on a miss", "color": "violet", "dashed": true } }
```

2–5 steps in a row, turning into a column when narrow. `below` hangs one box under a step. For real branching (two named paths), draw a `custom` picture.

### bars: amounts to scale

```json
{ "kind": "bars", "label": "…", "colors": ["teal", "rose"], "legend": ["lines added", "lines removed"],
  "rows": [{ "label": "Search cache", "parts": [202, 43], "note": "+202 −43 · 13 files" }] }
```

Rows of label, value and a proportional track, all on one scale; on a phone the track takes its own line. `"ref": { "value": 30, "label": "host limit: 30 s", "color": "rose" }` draws a limit in the same unit as a line across every track: use it whenever an amount matters because of a limit or an old value. In a code change use `{ "kind": "bars", "label": "…", "fromChanges": true }`: the build draws one bar per change from the diff. Line counts measure size, not importance, so they belong In depth (`deepPic`) unless the reader asked about size.

### chart: lines on axes

```json
{ "kind": "chart", "label": "…", "x": [0, 1000], "y": [0, 190], "xticks": [0, 200, 400], "yticks": [0, 50, 100],
  "xfmt": "{v} s", "yfmt": "k", "xlabel": "…", "ylabel": "… (top left)",
  "series": [{ "pts": [[0, 0], [10, 3]], "color": "rose", "label": "365-day calendar", "at": [300, 72.6], "dx": -6, "dy": -10, "anchor": "end" }],
  "areas":  [{ "top": [[x, y]], "bottom": [[x, y]], "color": "teal", "opacity": 0.12 }],
  "vlines": [{ "x": 754, "label": "…", "color": "rose", "anchor": "end" }],
  "dots":   [{ "x": 100, "y": 24.2, "color": "rose", "label": "…" }] }
```

- `pts` come from a script. A straight trend needs only its endpoints; a stepped series keeps its steps.
- Drawn at the column's width; on a narrow screen every other tick is dropped.
- Labels near the right edge set `"anchor": "end"` (the build warns). Move labels off lines with `dx`/`dy`.

### custom: only when no built-in kind fits

`{ "kind": "custom", "id": "years", "label": "…" }`, defined in the `--custom` file:

```js
PICS.years = ({ h, s, text }) => h("div", {}, /* HTML reflows; prefer it for grids and lists */);
```

- `h(tag, attrs, ...kids)` makes HTML, `s(...)` SVG, `text(x, y, str, attrs)` SVG text in the page font.
- Prefer HTML (it reflows). For SVG use a 760-wide viewBox, keep text ≥ 20 units from every edge and ≥ 13 units tall.
- Colours only from tokens: `var(--ink)`, `var(--muted)`, `var(--line)`, `var(--card)`, `var(--soft)`, `var(--c-blue|violet|orange|sky|plum|rose|teal)`.

## Build messages

- `error:` the page is not written; fix it.
- `warning:` the page is written; fix it anyway (jargon in Summary, depth repeating the summary, a label that will be cut off).
- `note:` confirm it; change the spec only if the note is right (a file shared by two changes, an unusual number of questions).
