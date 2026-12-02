// Editable, runnable JavaScript for the book. A small editor (a textarea over
// a highlighted copy of the code, so it needs no external library), a Run
// button, and an output area. The code runs in a Web Worker, so a long or
// endless loop never freezes the page and can be stopped.
// Inside the code, two helpers are available:
//   plot(rows, options)  draws a chart in the book's style. `rows` is an array
//                        of objects such as {t, S, I, R}; the first key (or
//                        "t") goes on the x axis, the others become lines.
//                        An array of such arrays draws one thin line per run.
//                        Options: xLabel, yLabel, x, y, xDomain, yDomain, log.
//   print(...values)     shows text below the code (console.log does the same).
import {plot as bookPlot, palette, lineWidth} from "./bookplot.js";

const workerSource = `
const show = v => typeof v === "string" ? v : (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })();
self.onmessage = ({data: code}) => {
  const plot = (rows, options = {}) => self.postMessage({type: "plot", rows, options});
  const print = (...values) => self.postMessage({type: "print", text: values.map(show).join(" ")});
  try {
    new Function("plot", "print", "console", '"use strict";\\n' + code)(plot, print, {log: print, warn: print, error: print, info: print});
    self.postMessage({type: "done"});
  } catch (e) {
    const m = /<anonymous>:(\\d+):\\d+/.exec(e.stack || "") || /Function:(\\d+):\\d+/.exec(e.stack || "") || /(?:^|\\n)[^\\n]*?:(\\d+):\\d+\\)?\\s*$/m.exec(e.stack || "");
    self.postMessage({type: "error", name: e.name, message: e.message, line: m ? +m[1] - 3 : null});
  }
};`;

// ---------- Syntax highlighting (uses Quarto's code token classes) ----------
const tokens = new RegExp([
  /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))/.source,                                     // 1 comment
  /("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?)/.source,          // 2 string
  /(\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b|\.\d+\b)/.source,                                // 3 number
  /\b(const|let|var|function|return|new|of|in|typeof|class|this|true|false|null|undefined|Infinity|NaN)\b/.source, // 4 keyword
  /\b(for|while|if|else|break|continue|do|switch|case|default)\b/.source,           // 5 control flow
  /\b(Math|console|Array|Object|Number|String|JSON|plot|print)\b/.source,           // 6 built-in
  /([A-Za-z_$][\w$]*)(?=\s*\()/.source                                               // 7 function call
].join("|"), "g");
const classes = [null, "co", "st", "dv", "kw", "cf", "bu", "fu"];
const escape = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function highlight(code) {
  let html = "", last = 0;
  code.replace(tokens, (match, ...groups) => {
    const offset = groups[groups.length - 2];
    const g = groups.slice(0, 7).findIndex(x => x !== undefined) + 1;
    html += escape(code.slice(last, offset)) + `<span class="${classes[g]}">${escape(match)}</span>`;
    last = offset + match.length;
    return match;
  });
  return html + escape(code.slice(last)) + "\n";
}

// ---------- Charts for plot() ----------
const named = {S: palette[0], E: palette[3], I: palette[1], R: palette[2]};

function chart(Plot, rows, options = {}, width = 640) {
  const runs = Array.isArray(rows[0]) ? rows : [rows];
  const first = runs.find(r => r.length)?.[0];
  if (!first || typeof first !== "object") throw new Error("plot() needs an array of objects, such as [{t: 0, I: 0.001}, ...]");
  const keys = Object.keys(first);
  const x = options.x ?? (keys.includes("t") ? "t" : keys[0]);
  const ys = options.y ? [].concat(options.y) : keys.filter(k => k !== x && typeof first[k] === "number");
  const many = runs.length > 1;
  const color = (k, i) => named[k] ?? palette[(i + 1) % palette.length];
  const marks = [];
  for (const run of runs) {
    const step = Math.ceil(run.length / 4000);
    const thin = step > 1 ? run.filter((_, i) => i % step === 0 || i === run.length - 1) : run;
    ys.forEach((k, i) => marks.push(Plot.line(thin, {x, y: k, stroke: color(k, i),
      strokeWidth: many ? 1.2 : ys.length === 1 && thin.length > 1500 ? 1.5 : lineWidth, strokeOpacity: many ? 0.4 : 1})));
  }
  // small numbers (like 0.0012) need longer tick labels, so more room on the left
  let yMax = 0;
  for (const run of runs) for (const row of run) for (const k of ys) if (Math.abs(row[k]) > yMax) yMax = Math.abs(row[k]);
  const small = !options.log && yMax > 0 && yMax < 0.01;
  const svg = bookPlot(Plot, {
    width, height: Math.max(260, Math.min(400, width * 0.6)), ...(small ? {marginLeft: 84} : {}),
    x: {label: options.xLabel ?? x, domain: options.xDomain, nice: !options.xDomain},
    y: {label: options.yLabel ?? (ys.length === 1 ? ys[0] : null), domain: options.yDomain, nice: !options.yDomain,
        ...(options.log ? {type: "log", tickFormat: d => d} : {}), ...(small ? {labelOffset: 72} : {})},
    marks
  });
  if (ys.length < 2 || many) return svg;
  const legend = document.createElement("div");
  legend.className = "fig-legend";
  legend.innerHTML = ys.map((k, i) => `<span><i style="background:${color(k, i)}"></i>${escape(k)}</span>`).join("");
  const wrap = document.createElement("div");
  wrap.append(legend, svg);
  return wrap;
}

// ---------- The code box ----------
export function codebox(Plot, {code, title = "JavaScript", autorun = true}) {
  const original = code.replace(/^\n+|\s+$/g, "");
  const root = document.createElement("div");
  root.className = "bk-code";
  root.innerHTML = `
    <div class="bk-code-bar">
      <span class="bk-code-title"></span>
      <span class="bk-code-status" aria-live="polite"></span>
      <span class="bk-code-actions">
        <button type="button" class="bk-btn bk-code-reset" title="Go back to the original code">Reset</button>
        <button type="button" class="bk-btn bk-btn-solid bk-code-run" title="Run the code (Ctrl+Enter or ⌘+Enter)">Run</button>
      </span>
    </div>
    <div class="bk-code-scroll">
      <div class="bk-code-gutter" aria-hidden="true"></div>
      <div class="bk-code-area">
        <pre class="bk-code-hl" aria-hidden="true"><code></code></pre>
        <textarea class="bk-code-input" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"
          aria-label="Editable JavaScript code"></textarea>
      </div>
    </div>
    <div class="bk-code-output"></div>`;
  const $ = s => root.querySelector(s);
  const input = $(".bk-code-input"), hl = $(".bk-code-hl code"), gutter = $(".bk-code-gutter");
  const runBtn = $(".bk-code-run"), resetBtn = $(".bk-code-reset"), status = $(".bk-code-status"), output = $(".bk-code-output");
  $(".bk-code-title").textContent = title;
  input.value = original;

  let errorLine = null;
  function refresh() {
    hl.innerHTML = highlight(input.value);
    const n = input.value.split("\n").length;
    gutter.innerHTML = Array.from({length: n}, (_, i) => `<div${i + 1 === errorLine ? ' class="bk-code-errline"' : ""}>${i + 1}</div>`).join("");
    resetBtn.disabled = input.value === original;
  }
  input.addEventListener("input", () => { errorLine = null; refresh(); });

  // Editing keys: Tab indents, Enter keeps the indentation, Ctrl/⌘+Enter runs.
  // Escape releases the Tab key, so keyboard users can leave the editor.
  let tabReleased = false;
  const insert = text => { if (!document.execCommand("insertText", false, text)) input.setRangeText(text, input.selectionStart, input.selectionEnd, "end"); refresh(); };
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); return; }
    if (e.key === "Escape") { tabReleased = true; return; }
    if (e.key === "Tab" && !tabReleased && !e.shiftKey) { e.preventDefault(); insert("  "); return; }
    if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
      const before = input.value.slice(0, input.selectionStart);
      const line = before.slice(before.lastIndexOf("\n") + 1);
      const indent = line.match(/^\s*/)[0] + (/[{[(]\s*$/.test(line) ? "  " : "");
      e.preventDefault();
      insert("\n" + indent);
    }
  });
  input.addEventListener("blur", () => { tabReleased = false; });

  let worker = null, timer = null;
  function stop(message) {
    if (worker) worker.terminate();
    worker = null; clearTimeout(timer);
    runBtn.textContent = "Run"; runBtn.classList.remove("bk-running");
    status.textContent = message || "";
  }
  function run() {
    if (worker) { stop("Stopped."); return; }
    errorLine = null; refresh();
    const started = performance.now();
    const results = [];
    worker = new Worker(URL.createObjectURL(new Blob([workerSource], {type: "text/javascript"})));
    runBtn.textContent = "Stop"; runBtn.classList.add("bk-running");
    status.textContent = "";
    timer = setTimeout(() => { status.textContent = "Running…"; }, 300);
    worker.onmessage = ({data}) => {
      if (data.type === "plot") {
        try { results.push(chart(Plot, data.rows, data.options, Math.min(640, root.clientWidth || 640))); }
        catch (e) { results.push(errorBox(e.message)); }
      } else if (data.type === "print") {
        const pre = document.createElement("pre"); pre.className = "bk-code-print"; pre.textContent = data.text; results.push(pre);
      } else if (data.type === "error") {
        errorLine = data.line > 0 ? data.line : null; refresh();
        results.push(errorBox(`${data.name}${errorLine ? ` on line ${errorLine}` : ""}: ${data.message}`));
        output.replaceChildren(...results); stop("");
      } else if (data.type === "done") {
        output.replaceChildren(...(results.length ? results : [note("The code ran without output. Use plot(…) or print(…) to show results.")]));
        const s = (performance.now() - started) / 1000;
        stop(s > 0.5 ? `Ran in ${s.toFixed(1)} s` : "");
      }
    };
    worker.onerror = e => { e.preventDefault(); results.push(errorBox(e.message)); output.replaceChildren(...results); stop(""); };
    worker.postMessage(input.value);
  }
  const errorBox = text => { const d = document.createElement("div"); d.className = "bk-code-error"; d.textContent = text; return d; };
  const note = text => { const d = document.createElement("div"); d.className = "bk-hint"; d.textContent = text; return d; };

  runBtn.addEventListener("click", run);
  resetBtn.addEventListener("click", () => { input.value = original; errorLine = null; refresh(); run(); });
  refresh();
  if (autorun) requestAnimationFrame(run);
  return root;
}
