// Shared plot style for the book's interactive figures, matching the
// matplotlib "digi_epi" style of the static figures: light grey grid, no
// axis lines or tick marks, centered axis labels (y label vertical), thick
// lines, a boxed legend with a title in the top left, 10^n log ticks.
export const palette = ["#008fd5", "#fc4f30", "#e5ae38", "#6d904f", "#8b8b8b", "#810f7c"];
export const lineWidth = 4;
const sup = {"-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹"};
export const pow10 = d => "10" + String(Math.round(Math.log10(d))).split("").map(c => sup[c]).join("");

function axis(a = {}) {
  return {labelAnchor: "center", labelArrow: "none", tickSize: 0, tickPadding: 6, ...a};
}

// Plot.plot with the book defaults; pass x/y as usual, plus marks.
export function plot(Plot, {x = {}, y = {}, marks = [], grid = true, ...rest} = {}) {
  const gridMarks = grid ? [
    Plot.gridX({stroke: "currentColor", strokeOpacity: 0.18, ...(x.ticks ? {ticks: x.ticks} : {})}),
    Plot.gridY({stroke: "currentColor", strokeOpacity: 0.18, ...(y.ticks ? {ticks: y.ticks} : {})})
  ] : [];
  return Plot.plot({
    marginLeft: 66, marginBottom: 54, marginTop: 14, marginRight: 18,
    ...rest,
    style: {fontSize: "15px", fontFamily: "inherit", background: "transparent", overflow: "visible", ...(rest.style || {})},
    x: axis({labelOffset: 46, ...x}),
    y: axis({labelOffset: 52, ...y}),
    marks: [...gridMarks, ...marks]
  });
}

// Legend swatch: a thick line in the item's color, dashed when `dash` is set,
// thin when `thin` is set.
export function swatch(d) {
  const bg = d.dash ? `repeating-linear-gradient(90deg, ${d.color} 0 7px, transparent 7px 11px)` : d.color;
  return `background:${bg};${d.thin ? "height:1.5px;" : ""}`;
}

// Boxed legend drawn over the top-left corner of a chart, like matplotlib's.
export function legend(html, {title, items, top = 22, left = 82, right, bottom}) {
  const pos = right != null || bottom != null
    ? `${bottom != null ? `bottom:${bottom}px;` : `top:${top}px;`}${right != null ? `right:${right}px;` : `left:${left}px;`}`
    : `top:${top}px;left:${left}px;`;
  return html`<div class="bp-legend" style="${pos}">
    ${title ? html`<div class="bp-legend-title">${title}</div>` : ""}
    ${items.map(d => html`<div class="bp-legend-item"><i style="${swatch(d)}"></i>${d.label}</div>`)}
  </div>`;
}

// Chart with its legend positioned inside it.
export function withLegend(html, chart, legendNode) {
  return html`<div class="bp-wrap">${chart}${legendNode}</div>`;
}
