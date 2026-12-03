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

// ---------- Live captions ----------
// Parts of a caption (or of a sentence about a figure) that describe what the
// figure shows are wrapped in a span with an id, e.g. [305]{#live-sp-days}.
// When readers change the figure (Run again, a slider), these show the new
// values; back in the default state, the book's own wording returns.
function liveEl(id) {
  const el = document.getElementById(id);
  if (el && el.dataset.orig == null) el.dataset.orig = el.innerHTML;
  return el;
}
// text == null restores the original wording.
export function live(id, text) {
  const el = liveEl(id);
  if (!el) return;
  if (text == null) { if (el.innerHTML !== el.dataset.orig) el.innerHTML = el.dataset.orig; delete el.dataset.live; return; }
  if (el.dataset.live !== text) { el.textContent = text; el.dataset.live = text; }
}
// Same for math: tex is typeset with MathJax (tex == null restores the original).
export function liveMath(id, tex) {
  const el = liveEl(id);
  if (!el) return;
  const mj = window.MathJax;
  if (tex == null) {
    if (el.dataset.live != null) { mj?.typesetClear?.([el]); el.innerHTML = el.dataset.orig; delete el.dataset.live; }
    return;
  }
  if (el.dataset.live === tex) return;
  mj?.typesetClear?.([el]);
  el.textContent = `\\(${tex}\\)`;
  el.dataset.live = tex;
  mj?.typesetPromise?.([el]);
}
// Show or hide a sentence that only applies to some states of the figure.
export function liveShow(id, show) {
  const el = liveEl(id);
  if (el) el.hidden = !show;
}
