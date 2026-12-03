// Custom picture for leap-years.json: every year divisible by 4 from 1880 to 2120, coloured by the Gregorian rule.
PICS.years = ({ h }) => {
  const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const grid = h("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px" });
  for (let y = 1880; y <= 2120; y += 4) {
    const on = leap(y);
    grid.append(h("div", { title: on ? "leap year" : "skipped", style: "padding:8px 0;text-align:center;border-radius:8px;font:600 13px var(--mono);" + (on ? "background:color-mix(in srgb,var(--c-teal) 18%,transparent);color:var(--c-teal)" : "border:1.5px dashed var(--c-rose);color:var(--c-rose)") }, String(y)));
  }
  const key = h("div", { style: "display:flex;gap:18px;font-size:13.5px;color:var(--muted);margin-top:10px;flex-wrap:wrap" },
    h("span", {}, h("b", { style: "color:var(--c-teal)" }, "■ "), "leap year"), h("span", {}, h("b", { style: "color:var(--c-rose)" }, "▢ "), "divisible by 4 but skipped"));
  return h("div", {}, grid, key);
};
