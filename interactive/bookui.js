// Slim controls for the interactive figures: one toolbar row above a chart,
// with inline sliders, buttons and segmented choices, and no panel box.
// Every control is a DOM element with a `value` that sends "input" events,
// so it works with Observable's `viewof`. Styles: .bk-* in interactive.css.

function el(tag, className, html) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html != null) e.innerHTML = html;
  return e;
}

// Inline slider: label, track, current value. `label` may contain simple HTML
// (e.g. <i>β</i>). `format` turns the value into the text shown next to it.
export function slider({label, min, max, step = "any", value, format = v => String(v), ariaLabel}) {
  const root = el("label", "bk-slider");
  const input = el("input");
  Object.assign(input, {type: "range", min, max, step, value});
  input.setAttribute("aria-label", ariaLabel || label.replace(/<[^>]+>/g, ""));
  const out = el("output", "bk-slider-value");
  root.append(el("span", "bk-slider-label", label), input, out);
  const update = () => {
    root.value = +input.value;
    out.textContent = format(root.value);
    input.style.setProperty("--bk-fill", `${(input.value - min) / (max - min) * 100}%`);
  };
  input.addEventListener("input", update);
  update();
  return root;
}

// Pill button. With `count: true` its value counts the clicks (for "Run again").
export function button(label, {onClick, count = false, className = ""} = {}) {
  const b = el("button", `bk-btn ${className}`.trim(), label);
  b.type = "button";
  if (count) b.value = 0;
  b.addEventListener("click", () => {
    if (count) { b.value++; b.dispatchEvent(new Event("input", {bubbles: true})); }
    if (onClick) onClick();
  });
  return b;
}

// Segmented choice: options [{label, value}] shown as joined pills.
export function segmented({label, options, value}) {
  const root = el("div", "bk-seg-wrap");
  const seg = el("div", "bk-seg");
  seg.setAttribute("role", "group");
  if (label) { root.append(el("span", "bk-slider-label", label)); seg.setAttribute("aria-label", label.replace(/<[^>]+>/g, "")); }
  const buttons = options.map(o => {
    const b = el("button", "", o.label);
    b.type = "button";
    b.addEventListener("click", () => { set(o.value); root.dispatchEvent(new Event("input", {bubbles: true})); });
    seg.append(b);
    return b;
  });
  function set(v) {
    root.value = v;
    buttons.forEach((b, i) => { b.classList.toggle("active", options[i].value === v); b.setAttribute("aria-pressed", options[i].value === v); });
  }
  root.append(seg);
  set(value);
  return root;
}

// A row of controls. Its value is an object built from the named controls,
// e.g. toolbar({beta: slider(...), gamma: slider(...)}) has value {beta, gamma}.
// Plain elements (buttons, notes) can be passed in `extra`.
export function toolbar(controls = {}, ...extra) {
  const root = el("div", "bk-toolbar");
  root.append(...Object.values(controls), ...extra);
  const sync = () => { root.value = Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.value])); };
  root.addEventListener("input", sync);
  sync();
  return root;
}

// Let readers drag along the x axis of a chart (or click, or use the arrow
// keys). `area` holds the chart; `getChart()` returns the current Plot svg;
// `onChange(x)` receives the data value under the pointer.
export function dragX(area, {getChart, onChange, getValue, step}) {
  let dragging = false;
  area.classList.add("bk-drag");
  area.tabIndex = 0;
  const at = e => {
    const svg = getChart();
    if (!svg || !svg.scale) return;
    const x = svg.scale("x"), r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) * (svg.width.baseVal.value / r.width);
    const [lo, hi] = x.domain;
    onChange(Math.max(lo, Math.min(hi, x.invert(px))));
  };
  area.addEventListener("pointerdown", e => { dragging = true; area.setPointerCapture(e.pointerId); at(e); });
  area.addEventListener("pointermove", e => { if (dragging) at(e); });
  area.addEventListener("pointerup", () => { dragging = false; });
  area.addEventListener("pointercancel", () => { dragging = false; });
  area.addEventListener("keydown", e => {
    const d = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    const svg = getChart(), [lo, hi] = svg.scale("x").domain;
    onChange(Math.max(lo, Math.min(hi, getValue() + d * step)));
  });
}

// Short line of help under a chart.
export function hint(text) { return el("div", "bk-hint", text); }
