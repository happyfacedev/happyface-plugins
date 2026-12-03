# spec.json: the explainer format

`scripts/build.mjs` checks one JSON spec and writes one self-contained HTML page.

Which text fields format how:

| Fields | Format |
| --- | --- |
| `summary`, `depth`, `html` blocks, `rows[].body` | *html*: `<p>`, `<b>`, `<i>`, `<code>`, `<ul class='ticks'><li>` |
| `answer`, change `what` / `why` / `before` / `after` / `risk.t`, notes, `items[].t` / `sub`, `checks[].t` / `sub`, `steps`, `list`, `where[].t`, `compare` rows | *md*: `**bold**` and `` `code` `` |
| everything drawn inside an SVG: `chart`, `bars`, `flow` labels; titles (`q`, `brand`, change `title`) | plain text; backticks show literally |

## Page

| Key | Required | What it is |
| --- | --- | --- |
| `brand` | yes | `{ "name": "Why Leap Years Exist", "sub": "Calendars · numbers computed on this page" }`. The name is 2–5 words; the sub line is facts. |
| `title` | no | Browser tab name. Default: `brand.name`. |
| `answer` | yes | *md*. One or two sentences, ≤ 45 words, that answer everything. Bold ≤ 2 phrases. |
| `sub1` | no | One short line under the answer (context, not a summary). |
| `questions` | yes | 3–5, usually 4. See Question. |
| `appendix` | no | Extra sections after the questions: `[{ "id", "title", "level": "deep", "blocks": [...] }]`. |
| `sources` | no | `[{ "label", "url", "note" }]`, listed at the end. |
| `checked` | no | One line on when and how facts were checked. Shown above sources. |
| `changes`, `others` | code only | See `code-change.md`. Requires `--diff`. In code mode `brand.sub` may be left out (the build writes "N files · +A −D") or contain `{totals}`, which expands to exactly "N files · +A −D", so don't repeat the file count beside it. |

## Question

| Key | Required | Rule |
| --- | --- | --- |
| `id` | yes | Short, unique: `"why"`. Used as the anchor. |
| `q` | yes | The question, ending in `?`. |
| `color` | yes | `blue`, `violet`, `orange`, `sky`, `plum`, `rose` or `teal`. Use a different one per question. Rose = the problem or risk, teal = the fix or what is known. |
| `summary` | yes | *html*. Shown in both modes. ≤ 80 words, plain words. |
| `depth` | yes | *html*. Shown only In depth. The technical explanation. |
| `pic` | no | A picture shown in both modes. |
| `deepPic` | no | A second picture shown only In depth. |
| `blocks` | no | Extra content, in order. Each block may set `"level": "deep"` (In depth only) or `"shallow"` (Summary only), and `"toc": "Title"` to add a rail entry. |

## Blocks

| Block | Shape |
| --- | --- |
| heading | `{ "h3": "What was checked" }` |
| status list | `{ "items": [{ "chip": "Proven", "tone": "teal", "t": "md title", "sub": "md detail" }] }`. Tones as colors. Use chips for state: Proven/teal, Computed/blue, Reported/teal, Claimed/orange, Disputed/rose, Not yet/rose, or risk levels. |
| checks | `{ "checks": [{ "state": "passed", "t": "…", "sub": "…" }] }`. States: `passed` (you saw it pass), `reported` (the author says so), `partial` (passes with a caveat: flaky, passes alone, some cases only — say which in `sub`), `failed`, `skipped` (deliberately, say who decided), `not run`. |
| steps | `{ "steps": [{ "t": "md", "sub": "md" }] }` — numbered, in the question's colour. |
| plain list | `{ "list": ["md", "md"] }` — small muted bullets, e.g. what nothing covered. |
| expandable rows | `{ "rows": [{ "title": "…", "meta": "short right label", "body": "html" }] }` — collapsed until clicked. |
| prose | `{ "html": "…" }` |
| picture | `{ "pic": { … } }` |
| code only | `{ "overview": true }`, `{ "changes": true }`, `{ "where": [...] }`, `{ "otherFiles": true }` — see `code-change.md`. |

## Pictures

Use the built-in kinds first; they lay themselves out and follow the theme. **Labels inside a picture are part of it** (axis labels, values, box text). **Never add a caption line under or beside a picture** (no "Source:", "Illustration of", "drawn to scale"): say it in the question text, and list sources in `sources`.

### compare (built in): before → after, or any A → B

```json
{ "kind": "compare", "label": "screen-reader description",
  "left":  { "title": "Version 1.2", "color": "rose", "rows": [{ "t": "md: what you saw", "sub": "md: detail" }] },
  "right": { "title": "Version 1.3", "color": "teal", "rows": [{ "t": "Results appear at once" }] } }
```

Up to 5 rows a side. Rose for the broken or old side, teal for the fixed or new side.

### flow (built in): steps joined by arrows

```json
{ "kind": "flow", "label": "…",
  "steps": [{ "t": "Request", "sub": "search or list" , "color": "blue" }, { "t": "Cache", "sub": "per user", "color": "teal" }, { "t": "Answer", "color": "blue" }],
  "below": { "index": 1, "t": "Refresh", "sub": "every 5 min", "color": "violet", "dashed": true } }
```

2–5 steps in one row; `below` hangs one optional box under a step. Box text must be short: about 22 characters for 3 steps, 16 for 4, 12 for 5 (the build warns).

### bars (built in): amounts to scale

```json
{ "kind": "bars", "label": "…", "colors": ["teal", "rose"], "legend": ["added", "removed"],
  "rows": [{ "label": "Search cache", "parts": [202, 43], "note": "+202 −43 · 13 files" }] }
```

In a code change, `{ "kind": "bars", "label": "…", "fromChanges": true }` draws one bar per change from the diff (lines added and removed, file count) — use it instead of typing rows. Otherwise: one bar per row, stacked from `parts` in `colors` order, all on one scale (`max` to fix it). `note` is the value text after the bar (default: the parts joined with " · "). The label column and the space for notes size themselves from the text; write notes in full ("13 files", not "13f"). Compare like with like: in a code change, chart the changes only, never `others` (tickets, docs, lock files are not a change).

### chart (built in): lines on axes

```json
{ "kind": "chart", "label": "screen-reader description", "x": [0, 1000], "y": [0, 190],
  "xticks": [0, 200, 400], "yticks": [0, 50, 100], "xfmt": "{v} s", "yfmt": "k",
  "xlabel": "x axis words", "ylabel": "y axis words (shown top-left)", "h": 340,
  "series": [{ "pts": [[0, 0], [10, 3]], "color": "rose", "width": 2.5, "dash": "5 4",
               "label": "365-day calendar", "at": [300, 72.6], "dx": -6, "dy": -10, "anchor": "end" }],
  "areas":  [{ "top": [[x, y]], "bottom": [[x, y]], "color": "teal", "opacity": 0.12 }],
  "vlines": [{ "x": 754, "label": "754 years: …", "color": "rose", "anchor": "end" }],
  "dots":   [{ "x": 100, "y": 24.2, "color": "rose", "label": "24 days per century" }] }
```

- Compute `pts` with a script; never type data by eye. Sample enough points for a smooth line (≈ 100–300).
- `xfmt`/`yfmt`: a template with `{v}`, or `"k"` for thousands.
- **Labels near the right edge must set `"anchor": "end"`** (the build warns), and labels must not sit on top of a line: move them with `dx`/`dy`.

### custom (your SVG): only when no built-in kind fits

`{ "kind": "custom", "id": "handshake" }`, defined in the file passed with `--custom`:

```js
PICS.handshake = ({ s, text, h }) => {
  const svg = s("svg", { viewBox: "0 0 760 400", role: "img", "aria-label": "…" });
  svg.append(s("rect", { x: 40, y: 40, width: 200, height: 60, rx: 10, fill: "var(--card)", stroke: "var(--c-blue)", "stroke-width": 2 }));
  svg.append(text(140, 76, "Your browser", { "text-anchor": "middle", "font-weight": 600 }));
  return svg;
};
```

- `s(tag, attrs, ...kids)` makes SVG, `h(tag, attrs, ...kids)` makes HTML, `text(x, y, str, attrs)` makes SVG text in the page font.
- Width is always 760 in the viewBox; choose the height. Keep everything, text included, ≥ 20 units from every edge. Text 12.5 or larger.
- Colours only from tokens: `var(--ink)`, `var(--muted)`, `var(--line)`, `var(--card)`, `var(--soft)`, `var(--c-blue|violet|orange|sky|plum|rose|teal)`. Never literal colours: the page has light and dark themes.
- Put labels above or beside lines, never across them. Prefer horizontal arrows. When items get crowded, alternate labels left and right or widen the drawing.
- Mark an illustration as such in the text if it is not to scale; data pictures must be to scale.
