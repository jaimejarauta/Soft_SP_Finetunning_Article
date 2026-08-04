"use strict";
/* Interactive companion — all rendering. No external requests; data is inlined
   above as two JSON blocks. Charts are hand-built SVG so nothing is fetched. */

const D = JSON.parse(document.getElementById("DATA_STATIC").textContent);
const G = JSON.parse(document.getElementById("DATA_GENS").textContent);
const S = JSON.parse(document.getElementById("DATA_SAFETY").textContent);
const T = JSON.parse(document.getElementById("DATA_TRAIN").textContent);

/* ── constants ─────────────────────────────────────────────────────────── */
const QW = "Qwen3-8B", MI = "Mistral-7B-Instruct-v0.3", PH = "Phi-3.5-mini-instruct";
const L8 = "Qwen3-8B-LoRA-qv_r8", L1 = "Qwen3-8B-LoRA-qv_r1";
const EV = D.EV, SRC = D.SRC;
const NAME = { sst2: "SST-2", mnli: "MNLI", squad: "SQuAD", triviaqa: "TriviaQA",
               bioasq: "BioASQ", drop: "DROP", mixed: "mixed", gsm8k: "GSM8K", xsum: "XSUM" };
const CAT = { sst2: "classification", mnli: "NLI", squad: "extractive QA",
              bioasq: "extractive QA", drop: "extractive QA", triviaqa: "open-domain QA",
              mixed: "pooled" };
/* Columns the selected scorer genuinely cannot resolve (figure convention). */
const BLIND = { em_v2: new Set(["triviaqa"]), bert: new Set(["sst2", "mnli"]) };
const FLOOR = { em_v2: 0, bert: -0.5 };

/* ── tiny helpers ──────────────────────────────────────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const SVGNS = "http://www.w3.org/2000/svg";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sgn = (v, d = 2) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d);
const f2 = (v, d = 2) => Number(v).toFixed(d);

function svg(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}
function txt(parent, x, y, s, o = {}) {
  const n = svg("text", { x, y, "text-anchor": o.anchor || "start",
    "dominant-baseline": o.baseline || "auto", class: o.cls || "axislab" }, parent);
  n.textContent = s;
  if (o.fill) n.setAttribute("fill", o.fill);
  if (o.size) n.setAttribute("font-size", o.size);
  if (o.weight) n.setAttribute("font-weight", o.weight);
  return n;
}
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

/* ── tooltip ───────────────────────────────────────────────────────────── */
const tipEl = $("#tip");
function showTip(html, ev) {
  tipEl.innerHTML = html;
  tipEl.style.opacity = "1";
  const r = tipEl.getBoundingClientRect();
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
  tipEl.style.left = Math.max(8, x) + "px";
  tipEl.style.top = Math.max(8, y) + "px";
}
const hideTip = () => { tipEl.style.opacity = "0"; };
function bindTip(node, htmlFn) {
  const move = (ev) => showTip(htmlFn(), ev);
  node.addEventListener("mousemove", move);
  node.addEventListener("mouseenter", move);
  node.addEventListener("mouseleave", hideTip);
  node.addEventListener("focus", (ev) => {
    const b = node.getBoundingClientRect();
    showTip(htmlFn(), { clientX: b.left + b.width / 2, clientY: b.top });
  });
  node.addEventListener("blur", hideTip);
}
const tipRow = (k, v, mut) =>
  `<div class="row"><span${mut ? ' class="mut"' : ""}>${esc(k)}</span><span>${esc(v)}</span></div>`;
addEventListener("scroll", hideTip, { passive: true });

/* ── segmented controls ────────────────────────────────────────────────── */
function seg(host, opts, current, onPick) {
  host.innerHTML = "";
  opts.forEach((o) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = o.label;
    b.setAttribute("aria-pressed", String(o.value === current));
    b.onclick = () => {
      $$("button", host).forEach((x) => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", "true");
      onPick(o.value);
    };
    host.appendChild(b);
  });
}

/* ── table-view registry ───────────────────────────────────────────────── */
const TABLES = {};
function regTable(id, builder) { TABLES[id] = builder; }
function renderTable(id) {
  const host = document.getElementById(id);
  if (!host || !TABLES[id]) return;
  const { cols, rows, caption } = TABLES[id]();
  host.innerHTML =
    `<div class="scroller" style="margin-top:.7rem"><table class="data">` +
    (caption ? `<caption class="vh">${esc(caption)}</caption>` : "") +
    `<thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>` +
    `<tbody>${rows.map((r) =>
      `<tr>${r.map((c, i) => i === 0
        ? `<th scope="row" style="text-align:left;font-weight:500">${esc(c)}</th>`
        : `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
$$("button[data-table]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.table, host = document.getElementById(id);
    const open = btn.getAttribute("aria-pressed") === "true";
    btn.setAttribute("aria-pressed", String(!open));
    btn.textContent = open ? "Show table view" : "Hide table view";
    host.hidden = open;
    if (!open) renderTable(id);
  });
});

/* ── theme + nav ───────────────────────────────────────────────────────── */
const tog = $("#themetog");
tog.addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme");
  const sysDark = matchMedia("(prefers-color-scheme: dark)").matches;
  const now = cur ? cur : (sysDark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", now === "dark" ? "light" : "dark");
  redrawAll();
});
const navLinks = $$("#nav a");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((es) => {
    es.forEach((e) => {
      if (!e.isIntersecting) return;
      navLinks.forEach((a) =>
        a.setAttribute("aria-current", String(a.getAttribute("href") === "#" + e.target.id)));
    });
  }, { rootMargin: "-70px 0px -65% 0px" });
  $$("main > section[id]").forEach((s) => io.observe(s));
}

/* ═══════════════════════════════ 0 · SHARED VISUAL PIECES ══════════════ */
/* A flow box in the style of the deck: tinted header, mono body, footer chips. */
function fbox({ tint, title, tag, body, foot, prose }) {
  return `<div class="fbox t-${tint}">
    <div class="hd"><span class="dot"></span>${esc(title)}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</div>
    <div class="bd${prose ? " prose" : ""}">${body ? esc(body) : '<span style="color:var(--ink-3)">(empty)</span>'}</div>
    ${foot ? `<div class="ft">${foot}</div>` : ""}
  </div>`;
}
const emPill = (em) => em === null || em === undefined ? ""
  : `<span class="pill ${em ? "hit" : "miss"}">${em ? "exact match" : "no match"}</span>`;

/* Hero: a real case where the frozen model is factually WRONG and the same model
   with a trained prompt is right. Genuine content fixes are the minority case —
   the caption says so, and §6 quantifies it. */
function drawHero() {
  let pick = null;
  for (const bm of ["bioasq", "triviaqa", "squad"]) {
    const g = G.gens[bm];
    if (!g) continue;
    const k = `sp|${QW}|${bm}`;
    const it = g.items.find((x) => x.kind === "contentfix" && x.m[k] &&
      x.m[k].em === 1 && x.m.base && x.m.base.em === 0 && x.m.base.had === false &&
      x.q.length < 260);
    if (it) { pick = { bm, it, sp: it.m[k] }; break; }
  }
  if (!pick) return;
  const { bm, it, sp } = pick, b = it.m.base;
  /* strip the fixed instruction wrapper so the question itself reads cleanly */
  const q = it.q.replace(/^Answer the following [a-z]* ?question\.\s*/i, "")
                .replace(/\s*Answer:\s*$/i, "").trim();
  $("#heroDemo").innerHTML =
    `<div class="qgrid qbox">
       ${fbox({ tint: "query", title: `Question · ${NAME[bm] || bm}`, body: q, prose: true })}
       ${fbox({ tint: "gold", title: "Correct answer", body: it.gold, prose: true })}
     </div>
     <div class="gen">
       ${fbox({ tint: "frozen", title: "Frozen model, no prompt", tag: `${b.n} chars`,
                body: b.p, foot: emPill(b.em) + `<span>wrong answer, at length</span>` })}
       ${fbox({ tint: "good", title: "Same model + soft prompt", tag: `${sp.n} chars`,
                body: sp.p, foot: emPill(sp.em) + `<span>right answer, ${sp.n} characters</span>` })}
     </div>`;
}

/* Honest accounting of what the prompt actually fixes, over the full eval slice.
   Classification tasks are excluded: "does the gold string appear in the output"
   is not a meaningful test when the output is a single label word. */
const FIX_BMS = ["squad", "drop", "bioasq", "triviaqa"];
function fixStats() {
  let fmt = 0, con = 0;
  FIX_BMS.forEach((bm) => {
    const t = (G.gens[bm] || {}).tally || {};
    fmt += t.formatfix || 0; con += t.contentfix || 0;
  });
  return { fmt, con, total: fmt + con, share: fmt + con ? fmt / (fmt + con) : 0 };
}
function drawFixStats() {
  const host = $("#fixStats");
  if (!host) return;
  const st = fixStats();
  const rows = FIX_BMS.map((bm) => {
    const t = (G.gens[bm] || {}).tally || {};
    const f = t.formatfix || 0, c = t.contentfix || 0;
    return { bm, f, c, n: f + c };
  }).filter((r) => r.n);
  host.innerHTML =
    `<div class="grid g3" style="margin-bottom:1rem">
       <div class="tile"><div class="k">Answers the prompt turned from wrong to right</div>
         <div class="v">${st.total.toLocaleString()}</div>
         <div class="d">Across SQuAD, DROP, BioASQ and TriviaQA, seed 0.</div></div>
       <div class="tile"><div class="k">…where the answer was already in the frozen output</div>
         <div class="v" style="color:var(--series-1)">${Math.round(st.share * 100)}%</div>
         <div class="d">It was in the text, just buried. The prompt only changed the packaging.</div></div>
       <div class="tile"><div class="k">…where the answer was absent</div>
         <div class="v" style="color:var(--series-2)">${Math.round((1 - st.share) * 100)}%</div>
         <div class="d">Mostly real corrections, so an upper bound on them.</div></div>
     </div>
     <div class="scroller"><table class="data">
       <thead><tr><th scope="col">Benchmark</th><th scope="col">Wrong → right</th>
       <th scope="col">Answer was present</th><th scope="col">Answer was absent</th>
       <th scope="col">Present-already share</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><th scope="row" style="text-align:left;font-weight:500">${esc(NAME[r.bm])}</th>
       <td>${r.n}</td><td>${r.f}</td><td>${r.c}</td>
       <td>${Math.round(r.f / r.n * 100)}%</td></tr>`).join("") +
    `</tbody></table></div>`;
}

/* embedding-space diagram: discrete dots vs a continuous point */
function drawSpace() {
  const s = $("#spaceChart"); s.innerHTML = "";
  const panels = [
    { x: 8, title: "Written prompt", sub: "can only land on a word",
      labels: ["extract", "answer", "context", "passage", "helpful"] },
    { x: 412, title: "Soft prompt", sub: "lands wherever the gradient says", labels: [] },
  ];
  panels.forEach((p, pi) => {
    const W = 320, H = 190, x0 = p.x, y0 = 44;
    svg("rect", { x: x0, y: y0, width: W, height: H, rx: 12, fill: "var(--plane)",
      stroke: "var(--hairline)" }, s);
    txt(s, x0 + 14, y0 - 16, p.title, { size: 13, weight: 660, fill: "var(--ink-1)" });
    txt(s, x0 + 14, y0 - 1, p.sub, { size: 11, fill: "var(--ink-3)" });
    const cols = 9, rows = 5, dx = (W - 44) / (cols - 1), dy = (H - 54) / (rows - 1);
    const gx = (c) => x0 + 22 + c * dx, gy = (r) => y0 + 28 + r * dy;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        svg("circle", { cx: gx(c), cy: gy(r), r: 2.6, fill: "var(--ink-3)", opacity: .45 }, s);
      }
    }
    if (pi === 0) {
      /* grid lines emphasise that only the intersections are reachable */
      for (let r = 0; r < rows; r++)
        svg("line", { x1: gx(0), x2: gx(cols - 1), y1: gy(r), y2: gy(r), stroke: "var(--grid)" }, s);
      for (let c = 0; c < cols; c++)
        svg("line", { x1: gx(c), x2: gx(c), y1: gy(0), y2: gy(rows - 1), stroke: "var(--grid)" }, s);
      const picks = [[1, 3], [3, 1], [5, 4], [7, 2], [8, 0]];
      picks.forEach(([c, r], i) => {
        svg("circle", { cx: gx(c), cy: gy(r), r: 6, fill: "var(--surface-1)" }, s);
        svg("circle", { cx: gx(c), cy: gy(r), r: 4.4, fill: "var(--ink-1)" }, s);
        txt(s, gx(c), gy(r) - 11, p.labels[i], { anchor: "middle", size: 10.5, fill: "var(--ink-2)" });
      });
    } else {
      const sx = gx(2), sy = gy(3), ex = gx(5.2), ey = gy(2.2);
      svg("circle", { cx: sx, cy: sy, r: 6, fill: "none", stroke: "var(--ink-2)", "stroke-width": 1.6 }, s);
      txt(s, sx, sy + 20, "start", { anchor: "middle", size: 10, fill: "var(--ink-3)" });
      svg("path", { d: `M${sx},${sy} C${sx + 40},${sy + 6} ${ex - 46},${ey + 22} ${ex},${ey}`,
        fill: "none", stroke: "var(--series-2)", "stroke-width": 2, "stroke-dasharray": "5 4" }, s);
      /* the learned point, deliberately between the dots */
      const st = "M0,-9 L2.6,-2.9 9,-2.9 3.9,1.2 5.9,8 0,4 -5.9,8 -3.9,1.2 -9,-2.9 -2.6,-2.9 Z";
      const g = svg("g", { transform: `translate(${ex},${ey})` }, s);
      svg("path", { d: st, fill: "var(--series-2)", stroke: "var(--surface-1)", "stroke-width": 1.5 }, g);
      /* label sits above the star so it never runs past the panel edge */
      txt(s, ex, ey - 16, "no word lives here",
        { anchor: "middle", size: 11, fill: "var(--series-2)", weight: 620 });
    }
  });
  /* connector between the panels */
  svg("path", { d: "M340,140 L404,140", stroke: "var(--ink-3)", "stroke-width": 2,
    "marker-end": "url(#ah)" }, s);
  const defs = svg("defs", {}, s);
  const mk = svg("marker", { id: "ah", viewBox: "0 0 10 10", refX: "8", refY: "5",
    markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" }, defs);
  svg("path", { d: "M0,0 L10,5 L0,10 z", fill: "var(--ink-3)" }, mk);
  txt(s, 372, 128, "drop the", { anchor: "middle", size: 10, fill: "var(--ink-3)" });
  txt(s, 372, 164, "vocabulary", { anchor: "middle", size: 10, fill: "var(--ink-3)" });
  txt(s, 372, 176, "constraint", { anchor: "middle", size: 10, fill: "var(--ink-3)" });
}

/* ═══════════════════════════════ 1 · METRIC EXPLAINER ═══════════════════ */
/* Real logged BioASQ rows (seed 0). Gold answer: "RET". */
const METRIC_Q = "What is the gene frequently mutated in Multiple endocrine neoplasia 2 (MEN2) and Hirschsprung disease?";
const METRIC_OPTS = [
  { label: "No prompt", key: "base" },
  { label: "Soft prompt", key: "sp" },
  { label: "LoRA r=8", key: "lora" },
];
let metricPick = "base";
function metricRow() {
  const it = (G.gens.bioasq.items || []).find((x) => x.q.includes("Multiple endocrine neoplasia"));
  if (!it) return null;
  const map = { base: "base", sp: "sp|Qwen3-8B|bioasq", lora: "lora8|bioasq" };
  const m = it.m[map[metricPick]];
  return m ? { gold: it.gold, ...m } : null;
}
function drawMetric() {
  const host = $("#metricDemo"), r = metricRow();
  if (!r) { host.innerHTML = ""; return; }
  const bertNote = metricPick === "base"
    ? "Rewards it substantially — the sentence is <em>about</em> the right thing."
    : "Near-perfect: it is the gold answer, verbatim.";
  host.innerHTML = `
    <div class="qgrid qbox">
      ${fbox({ tint: "query", title: "Question · BioASQ", body: METRIC_Q, prose: true })}
      ${fbox({ tint: "gold", title: "Gold answer", body: r.gold, prose: true })}
    </div>
    <div style="margin-bottom:.9rem">
      ${fbox({ tint: metricPick === "base" ? "frozen" : metricPick === "sp" ? "sp" : "lora",
               title: "What the model wrote", tag: `${r.n} chars`, body: r.p })}
    </div>
    <table class="data">
      <tbody>
        <tr><th scope="row" style="text-align:left;font-weight:600">Exact match</th>
            <td style="text-align:right;width:64px;font-weight:660;color:${r.em ? "var(--good)" : "var(--critical)"}">${r.em}</td>
            <td style="text-align:left;color:var(--ink-2);font-variant-numeric:normal">${r.em ? "The extracted answer is exactly the gold string." : "All-or-nothing. The fact is there, the string is not."}</td></tr>
        <tr><th scope="row" style="text-align:left;font-weight:600">Token-F1</th>
            <td style="text-align:right;font-weight:660">${r.f1 === null ? "—" : f2(r.f1)}</td>
            <td style="text-align:left;color:var(--ink-2);font-variant-numeric:normal">Word overlap with the gold answer. Partial credit, but padding costs precision.</td></tr>
        <tr><th scope="row" style="text-align:left;font-weight:600">BERTScore-F1</th>
            <td style="text-align:right;color:var(--ink-3)">corpus</td>
            <td style="text-align:left;color:var(--ink-2);font-variant-numeric:normal">Semantic similarity, not string matching. ${bertNote}</td></tr>
      </tbody>
    </table>
    <p class="note" style="font-size:.8rem;color:var(--ink-3);margin-top:.7rem">
      This gap is the whole diagnostic. When <b>both</b> move, the model got the answer right.
      When <b>only BERTScore</b> moves, the output took on the answer's surface form without its content.</p>`;
}
seg($("#metricSeg"), METRIC_OPTS.map((o) => ({ label: o.label, value: o.key })), metricPick, (v) => {
  metricPick = v; drawMetric();
});

/* ═══════════════════════════════ 1b · TRAINING ANIMATION ═══════════════ */
/* Four phases per step. Every number shown is read from the real run logs. */
const TR_PHASES = [
  { k: "build", lab: "1 · Build the input",
    txt: "The <b>16 soft-prompt vectors</b> are placed in front of the embedded question and the teacher-forced gold answer. Only the red slots are trainable — everything else is fixed." },
  { k: "fwd", lab: "2 · Forward pass",
    txt: "The whole sequence runs up through the frozen network. Every layer is locked: no weight in the model will change, now or ever." },
  { k: "loss", lab: "3 · Cross-entropy loss",
    txt: "The model's predictions are compared with the gold answer tokens only. The question tokens are context, not a target." },
  { k: "bwd", lab: "4 · Backward pass",
    txt: "The gradient flows back down through every layer — but it is <b>collected only at the prompt</b>. The layers pass it along without being updated themselves." },
  { k: "upd", lab: "5 · Update",
    txt: "One Adam step moves the 16 vectors. Watch the loss curve tick and the nearest-word string barely budge: the vectors are travelling away from every real token." },
];
let tr = { ds: "squad", phase: 0, iter: 0 };

function trRows(ds) { return (T[ds] || { rows: [] }).rows; }
function trLossSeries(ds) {
  return trRows(ds).filter((r) => r["train/loss"] !== undefined)
    .map((r) => ({ it: r.iteration, v: r["train/loss"] }));
}
function trValSeries(ds) {
  return trRows(ds).filter((r) => r["val/token_f1"] !== undefined)
    .map((r) => ({ it: r.iteration, f1: r["val/token_f1"],
                   len: r["val/pred_len_mean"], txt: r["prompt/text"] }));
}
/* the most recent validation checkpoint at or before the current iteration */
function trValAt(ds, it) {
  const v = trValSeries(ds);
  let cur = null;
  v.forEach((p) => { if (p.it <= it) cur = p; });
  return cur || v[0] || null;
}
function trLossAt(ds, it) {
  const l = trLossSeries(ds);
  let cur = null;
  l.forEach((p) => { if (p.it <= it) cur = p; });
  return cur || l[0] || null;
}

function drawTrain() {
  const s = $("#trainChart"); s.innerHTML = "";
  const ph = TR_PHASES[tr.phase].k;
  const W = 720, H = 430;
  const on = (c) => (ph === c);
  const lit = { build: 0, fwd: 1, loss: 2, bwd: 3, upd: 4 }[ph];

  /* ── frozen stack ── */
  const stackX = 250, stackW = 220, layerH = 17, nLayers = 7, stackY = 26;
  svg("rect", { x: stackX - 12, y: stackY - 20, width: stackW + 24,
    height: nLayers * (layerH + 4) + 40, rx: 12,
    fill: "var(--surface-1)", stroke: "var(--hairline)" }, s);
  txt(s, stackX + stackW / 2, stackY - 6, "Frozen LLM  🔒",
    { anchor: "middle", size: 12, weight: 660, fill: "var(--ink-2)" });
  for (let i = 0; i < nLayers; i++) {
    /* forward lights bottom-up, backward lights top-down */
    let active = false;
    if (on("fwd")) active = true;
    if (on("bwd")) active = true;
    const y = stackY + 6 + i * (layerH + 4);
    svg("rect", { x: stackX, y, width: stackW, height: layerH, rx: 4,
      fill: active ? `color-mix(in oklab, ${on("bwd") ? "var(--critical)" : "var(--series-1)"} ${on("bwd") ? 26 : 30}%, var(--plane))`
                   : "var(--plane)",
      stroke: "var(--hairline)" }, s);
    txt(s, stackX + 8, y + 12, `layer ${nLayers - i}`, { size: 9.5, fill: "var(--ink-3)" });
    txt(s, stackX + stackW - 8, y + 12, "locked", { anchor: "end", size: 9, fill: "var(--ink-3)" });
  }

  /* ── loss box ── */
  const lossX = 520, lossY = 40;
  const lp = trLossAt(tr.ds, tr.iter);
  svg("rect", { x: lossX, y: lossY, width: 176, height: 60, rx: 10,
    fill: on("loss") || on("bwd") ? "color-mix(in oklab, var(--good) 16%, var(--surface-1))" : "var(--surface-1)",
    stroke: on("loss") ? "var(--good)" : "var(--hairline)", "stroke-width": on("loss") ? 2 : 1 }, s);
  txt(s, lossX + 12, lossY + 20, "Cross-entropy loss", { size: 11, weight: 640, fill: "var(--ink-2)" });
  txt(s, lossX + 12, lossY + 45, lp ? f2(lp.v, 3) : "—",
    { size: 20, weight: 680, fill: on("loss") ? "var(--good)" : "var(--ink-1)" });
  /* logits arrow */
  svg("path", { d: `M${stackX + stackW + 14},${lossY + 30} L${lossX - 8},${lossY + 30}`,
    stroke: on("fwd") || on("loss") ? "var(--series-1)" : "var(--axis)",
    "stroke-width": 2, "marker-end": "url(#tah)" }, s);
  txt(s, (stackX + stackW + lossX) / 2, lossY + 22, "logits",
    { anchor: "middle", size: 10, fill: "var(--ink-3)" });

  /* ── token strip ── */
  const rowY = 250, bh = 40;
  const groups = [
    { n: 4, lab: "Soft prompt (learnable)", sub: "e₁ … e₁₆", fill: "#d03b3b", learn: true },
    { n: 4, lab: "Question tokens (frozen)", sub: "q₁ … q_T", fill: "#2a78d6", learn: false },
    { n: 3, lab: "Answer tokens (teacher-forced)", sub: "a₁ … a_A", fill: "#eda100", learn: false },
  ];
  let x = 24;
  const bw = 46, gap = 5;
  const jig = on("upd") ? 1 : 0;
  groups.forEach((g, gi) => {
    const x0 = x;
    for (let i = 0; i < g.n; i++) {
      const label = gi === 0 ? (i === 3 ? "e₁₆" : "e" + "₁₂₃"[i])
                  : gi === 1 ? (i === 3 ? "q_T" : "q" + "₁₂₃"[i])
                  : (i === 2 ? "a_A" : "a" + "₁₂"[i]);
      const dy = g.learn && jig ? ((i % 2) ? -3 : 3) : 0;
      const glow = (g.learn && (on("bwd") || on("upd")));
      svg("rect", { x, y: rowY + dy, width: bw, height: bh, rx: 8,
        fill: `color-mix(in oklab, ${g.fill} ${glow ? 34 : 16}%, var(--surface-1))`,
        stroke: glow ? g.fill : `color-mix(in oklab, ${g.fill} 40%, var(--hairline))`,
        "stroke-width": glow ? 2 : 1 }, s);
      txt(s, x + bw / 2, rowY + dy + 25, label,
        { anchor: "middle", size: 12, weight: 620, fill: "var(--ink-1)" });
      x += bw + gap;
    }
    txt(s, x0, rowY + bh + 17, g.lab, { size: 10.5, weight: 640,
      fill: g.learn ? "#d03b3b" : "var(--ink-3)" });
    x += 16;
  });
  /* supervision bracket over the answer tokens */
  const ansX0 = 24 + 8 * (bw + gap) + 32, ansX1 = x - 16;
  svg("path", { d: `M${ansX0},${rowY - 10} L${ansX0},${rowY - 16} L${ansX1},${rowY - 16} L${ansX1},${rowY - 10}`,
    fill: "none", stroke: on("loss") ? "var(--good)" : "var(--axis)", "stroke-width": on("loss") ? 2 : 1 }, s);
  txt(s, (ansX0 + ansX1) / 2, rowY - 22, "supervision target",
    { anchor: "middle", size: 10, fill: on("loss") ? "var(--good)" : "var(--ink-3)" });

  /* ── forward arrow (tokens up into the stack) ── */
  const upX = stackX + stackW / 2;
  svg("path", { d: `M${upX},${rowY - 34} L${upX},${stackY + nLayers * (layerH + 4) + 14}`,
    stroke: on("fwd") ? "var(--series-1)" : "var(--axis)", "stroke-width": on("fwd") ? 2.5 : 1.5,
    "marker-end": "url(#tah)" }, s);
  txt(s, upX + 8, rowY - 44, "embeddings in", { size: 10, fill: "var(--ink-3)" });

  /* ── backward path: loss → around → prompt only ── */
  const bwdOn = on("bwd") || on("upd");
  /* the vertical leg runs down the right margin so it clears the token strip */
  svg("path", { d: `M${lossX + 168},${lossY + 62} L${lossX + 168},${rowY + 96} L${24 + 2 * (bw + gap)},${rowY + 96} L${24 + 2 * (bw + gap)},${rowY + bh + 26}`,
    fill: "none", stroke: bwdOn ? "var(--critical)" : "var(--axis)",
    "stroke-width": bwdOn ? 2.5 : 1.5, "stroke-dasharray": "7 5",
    "marker-end": "url(#tahr)" }, s);
  txt(s, lossX + 158, rowY + 112, "gradient — reaches every layer, updates only the prompt",
    { anchor: "end", size: 10.5, fill: bwdOn ? "var(--critical)" : "var(--ink-3)",
      weight: bwdOn ? 620 : 400 });

  /* markers */
  const defs = svg("defs", {}, s);
  [["tah", "var(--series-1)"], ["tahr", "var(--critical)"]].forEach(([id, col]) => {
    const mk = svg("marker", { id, viewBox: "0 0 10 10", refX: "8", refY: "5",
      markerWidth: "5", markerHeight: "5", orient: "auto-start-reverse" }, defs);
    svg("path", { d: "M0,0 L10,5 L0,10 z", fill: col }, mk);
  });

  /* ── phase chips + readouts ── */
  $("#trPhases").innerHTML = TR_PHASES.map((p, i) =>
    `<div class="ph" data-on="${i === tr.phase ? 1 : 0}">${esc(p.lab)}</div>`).join("");
  $("#trText").innerHTML = TR_PHASES[tr.phase].txt;
  const vp = trValAt(tr.ds, tr.iter);
  $("#trIter").textContent = tr.iter;
  $("#trLoss").textContent = lp ? f2(lp.v, 3) : "—";
  $("#trVal").textContent = vp && vp.f1 !== undefined ? f2(vp.f1, 3) : "—";
  $("#trLen").textContent = vp && vp.len !== undefined ? Math.round(vp.len) + " ch" : "—";
  $("#trSnap").textContent = vp && vp.txt ? vp.txt.slice(0, 190) : "—";
  const cfg = (T[tr.ds] || {}).config || {};
  $("#trModel").textContent = (cfg.model_name || "Qwen/Qwen3-8B").split("/").pop();
  trProgress();
  drawTrLoss();
}

function drawTrLoss() {
  const s = $("#trLossChart"); s.innerHTML = "";
  const L = trLossSeries(tr.ds), V = trValSeries(tr.ds);
  if (!L.length) return;
  const W = 420, H = 220, m = { l: 44, r: 14, t: 12, b: 34 };
  const maxIt = Math.max(...L.map((p) => p.it), 1);
  const maxV = Math.max(...L.map((p) => p.v));
  const X = (it) => m.l + it / maxIt * (W - m.l - m.r);
  const Y = (v) => H - m.b - v / maxV * (H - m.t - m.b);
  [0, maxV / 2, maxV].forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t ? "gridline" : "axisline" }, s);
    txt(s, m.l - 8, Y(t) + 4, f2(t, 1), { anchor: "end" });
  });
  svg("path", { d: L.map((p, i) => `${i ? "L" : "M"}${X(p.it)},${Y(p.v)}`).join(" "),
    fill: "none", stroke: "var(--series-1)", "stroke-width": 2 }, s);
  /* validation checkpoints */
  V.forEach((p) => svg("line", { x1: X(p.it), x2: X(p.it), y1: m.t, y2: H - m.b,
    stroke: "var(--grid)" }, s));
  const cur = trLossAt(tr.ds, tr.iter);
  if (cur) {
    svg("line", { x1: X(cur.it), x2: X(cur.it), y1: m.t, y2: H - m.b,
      stroke: "var(--ink-3)", "stroke-width": 1.5 }, s);
    svg("circle", { cx: X(cur.it), cy: Y(cur.v), r: 6, fill: "var(--surface-1)" }, s);
    svg("circle", { cx: X(cur.it), cy: Y(cur.v), r: 4, fill: "var(--series-1)" }, s);
  }
  txt(s, m.l + (W - m.l - m.r) / 2, H - 8, "iteration  ·  grey lines are validation checkpoints",
    { anchor: "middle", size: 10, fill: "var(--ink-3)" });
  const yl = txt(s, 12, m.t + (H - m.t - m.b) / 2, "train loss", { anchor: "middle", size: 10 });
  yl.setAttribute("transform", `rotate(-90 12 ${m.t + (H - m.t - m.b) / 2})`);
}

/* Manual stepping only — one step is one phase, and rolling past the last phase
   advances to the next validation checkpoint (and back the other way). */
const TR_CKPTS = (ds) => {
  const v = trValSeries(ds).map((p) => p.it);
  return v.length ? v : [0];
};
function trMove(dir) {
  const ck = TR_CKPTS(tr.ds);
  let ci = Math.max(0, ck.indexOf(tr.iter));
  if (ci < 0) ci = 0;
  let step = ci * TR_PHASES.length + tr.phase + dir;
  const total = ck.length * TR_PHASES.length;
  step = ((step % total) + total) % total;
  tr.phase = step % TR_PHASES.length;
  tr.iter = ck[Math.floor(step / TR_PHASES.length)];
  drawTrain();
}
function trProgress() {
  const ck = TR_CKPTS(tr.ds);
  let ci = ck.indexOf(tr.iter);
  if (ci < 0) ci = 0;
  const step = ci * TR_PHASES.length + tr.phase + 1;
  const el = $("#trProgress");
  if (el) el.textContent = `step ${step} of ${ck.length * TR_PHASES.length}`;
}
$("#trStep").addEventListener("click", () => trMove(1));
$("#trBack").addEventListener("click", () => trMove(-1));
$("#trReset").addEventListener("click", () => { tr.phase = 0; tr.iter = 0; drawTrain(); });
seg($("#trSource"), SRC.map((k) => ({ label: NAME[k], value: k })), tr.ds, (v) => {
  tr.ds = v; tr.phase = 0; tr.iter = 0; drawTrain();
});
/* arrow keys drive it whenever the training section is on screen */
let trVisible = false;
if ("IntersectionObserver" in window) {
  new IntersectionObserver((es) => {
    es.forEach((e) => { trVisible = e.isIntersecting; });
  }, { threshold: 0.25 }).observe($("#training"));
}
addEventListener("keydown", (e) => {
  if (!trVisible) return;
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
  if (e.key === "ArrowRight") { e.preventDefault(); trMove(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); trMove(-1); }
});

/* ═══════════════════════════════ 2 · HEADROOM SCATTER ═══════════════════ */
/* 0.6B/4B points derive baseline = trained − Δ from the published per-seed and
   multi-metric tables; the 8B points come straight from the re-eval data. */
const HEAD_SMALL = [
  ["0.6B", "SST-2", 0.973, 0.13], ["0.6B", "MNLI", 0.689, 0.28], ["0.6B", "SQuAD", 0.872, 0.61],
  ["0.6B", "TriviaQA", 0.221, 0.21], ["0.6B", "GSM8K", 0.686, 0.94], ["0.6B", "XSUM", 0.363, 0.10],
  ["4B", "SST-2", 0.987, 0.02], ["4B", "MNLI", 0.838, 0.40], ["4B", "SQuAD", 0.878, 0.68],
  ["4B", "TriviaQA", 0.267, 0.27], ["4B", "GSM8K", 0.809, 0.97], ["4B", "XSUM", 0.458, 0.15],
];
function headroomPoints() {
  const pts = HEAD_SMALL.map(([sc, ds, tr, d]) =>
    ({ scale: sc, ds, base: +(tr - d).toFixed(3), gain: d }));
  EV.forEach((ds) => {
    const c = D.cells.bert[`${QW}|${ds}|${ds}`];
    if (c) pts.push({ scale: "8B", ds: NAME[ds], base: D.base.bert[`${QW}|${ds}`], gain: c.d });
  });
  const mx = D.cells.bert[`${QW}|mixed|mixed`];
  if (mx) pts.push({ scale: "8B", ds: "mixed", base: 0.43, gain: mx.d });
  return pts;
}
const SCALES = ["0.6B", "4B", "8B"];
function pearson(xs, ys) {
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  return num / Math.sqrt(dx * dy);
}
function drawHeadroom() {
  const s = $("#headroomChart"); s.innerHTML = "";
  const pts = headroomPoints();
  const W = 780, H = 430, m = { l: 62, r: 26, t: 18, b: 52 };
  const xd = [-0.35, 1.02], yd = [-0.05, 1.05];
  const X = (v) => m.l + (v - xd[0]) / (xd[1] - xd[0]) * (W - m.l - m.r);
  const Y = (v) => H - m.b - (v - yd[0]) / (yd[1] - yd[0]) * (H - m.t - m.b);

  for (let t = 0; t <= 1.0001; t += 0.25) {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: "gridline" }, s);
    txt(s, m.l - 10, Y(t) + 4, f2(t), { anchor: "end" });
  }
  for (let t = -0.25; t <= 1.0001; t += 0.25) {
    txt(s, X(t), H - m.b + 18, f2(t), { anchor: "middle" });
  }
  svg("line", { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), class: "axisline" }, s);
  svg("line", { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, class: "axisline" }, s);
  txt(s, m.l + (W - m.l - m.r) / 2, H - 10, "Frozen model's own score on that task  →  more headroom to the left",
    { anchor: "middle", size: 12 });
  const yl = txt(s, 16, m.t + (H - m.t - m.b) / 2, "What the prompt adds (ΔBERTScore-F1)",
    { anchor: "middle", size: 12 });
  yl.setAttribute("transform", `rotate(-90 16 ${m.t + (H - m.t - m.b) / 2})`);

  /* least-squares fit over all 19 points */
  const xs = pts.map((p) => p.base), ys = pts.map((p) => p.gain);
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const slope = sxy / sxx, icpt = my - slope * mx;
  svg("line", { x1: X(xd[0]), y1: Y(icpt + slope * xd[0]), x2: X(xd[1]), y2: Y(icpt + slope * xd[1]),
    stroke: "var(--ink-3)", "stroke-width": 2, "stroke-dasharray": "6 4", opacity: .75 }, s);
  /* annotation parked in empty space, clear of the point cloud and its labels */
  txt(s, m.l + 12, m.t + 20, `r = ${pearson(xs, ys).toFixed(2).replace("-", "−")}`,
    { cls: "dlabel", fill: "var(--ink-2)", size: 13 });

  /* selectively direct-label only the extremes */
  const label = new Set(["8B|SQuAD", "8B|SST-2", "4B|GSM8K", "8B|mixed"]);
  pts.forEach((p) => {
    const cx = X(p.base), cy = Y(p.gain), col = SERIES[SCALES.indexOf(p.scale)];
    const g = svg("g", { tabindex: "0", role: "img",
      "aria-label": `${p.ds} at ${p.scale}: baseline ${f2(p.base)}, gain ${sgn(p.gain)}` }, s);
    svg("circle", { cx, cy, r: 8, fill: "var(--surface-1)" }, g);      /* 2px surface ring */
    svg("circle", { cx, cy, r: 6, fill: col, opacity: .92 }, g);
    svg("circle", { cx, cy, r: 15, fill: "transparent" }, g);          /* hit target */
    bindTip(g, () => `<div class="th">${esc(p.ds)} · Qwen3-${esc(p.scale)}</div>` +
      tipRow("Frozen baseline", f2(p.base, 3), true) +
      tipRow("Gain from the prompt", sgn(p.gain), true) +
      tipRow("Trained score", f2(p.base + p.gain, 3), true));
    if (label.has(`${p.scale}|${p.ds}`)) {
      const left = p.base > 0.6;
      txt(s, cx + (left ? -13 : 13), cy + 4, p.ds,
        { anchor: left ? "end" : "start", cls: "dlabel" });
    }
  });

  $("#headroomLegend").innerHTML = SCALES.map((sc, i) =>
    `<span class="it"><span class="swatch" style="background:${SERIES[i]}"></span>Qwen3-${sc}</span>`).join("") +
    `<span class="it"><span class="swatch" style="background:var(--ink-3);border-radius:1px;height:2px"></span>least-squares fit</span>`;
}
regTable("headroomTable", () => ({
  caption: "Baseline score and gain for each training source at each model scale",
  cols: ["Task", "Scale", "Baseline", "Gain (ΔBERT)", "Trained"],
  rows: headroomPoints().map((p) => [p.ds, "Qwen3-" + p.scale, f2(p.base, 3), sgn(p.gain), f2(p.base + p.gain, 3)]),
}));

/* ═══════════════════════════════ 3 · TRANSFER MATRIX ════════════════════ */
const BLK_SP8 = SRC.map((s) => [QW, s]);
const BLK_ARCH = [[MI, "mixed"], [PH, "mixed"]];
const BLK_L8 = SRC.map((s) => [L8, s]);
const BLK_L1 = ["squad", "bioasq", "drop", "mixed"].map((s) => [L1, s]);
const MAT_METHODS = {
  all:  { label: "Everything", blurb: "All four blocks at once, the way the paper's headline figure lays them out — soft prompt, other architectures, then weight space at both ranks.",
          blocks: [["Soft prompt · Qwen3-8B", BLK_SP8],
                   ["Soft prompt · other architectures", BLK_ARCH],
                   ["LoRA r=8 · Qwen3-8B", BLK_L8],
                   ["LoRA r=1 · Qwen3-8B", BLK_L1]] },
  sp8:  { label: "Soft prompt", rows: BLK_SP8,
          blurb: "Qwen3-8B, seven training sources, three seeds — the paper's primary sweep." },
  arch: { label: "Other architectures", rows: BLK_ARCH,
          blurb: "The pooled <code>mixed</code> prompt, same recipe, trained on two further model families." },
  l8:   { label: "LoRA r=8", rows: BLK_L8,
          blurb: "Weight-space adaptation under an identical recipe: 3,833,856 trainable parameters, 58.5× the soft prompt." },
  l1:   { label: "LoRA r=1", rows: BLK_L1,
          blurb: "The capacity check: 479,232 parameters, 7.3× the soft prompt, on the four QA sources." },
};
/* rows of the active selection, flattened, with optional block captions */
function matBlocks() {
  const cfg = MAT_METHODS[mat.method];
  return cfg.blocks || [[null, cfg.rows]];
}
const MODEL_LABEL = { [QW]: "Qwen3-8B", [MI]: "Mistral-7B", [PH]: "Phi-3.5-mini", [L8]: "LoRA r8", [L1]: "LoRA r1" };
let mat = { method: "sp8", metric: "em_v2", display: "delta", seed: "mean", sel: null, table: false };

function cellVal(metric, model, src, ev, seed) {
  const c = D.cells[metric][`${model}|${src}|${ev}`];
  if (!c) return null;
  if (seed !== "mean" && c.s && c.s[seed] !== undefined) return { d: c.s[seed], c, exact: true };
  return { d: c.d, c, exact: seed === "mean" };
}
function ramp(v, metric) {
  /* diverging: blue pole for gains, red pole for harm, neutral gray at zero */
  const scale = metric === "em_v2" ? 0.62 : 0.62;
  const p = Math.min(100, Math.round(Math.abs(v) / scale * 100));
  return v >= 0
    ? `color-mix(in oklab, var(--pos) ${p}%, var(--mid))`
    : `color-mix(in oklab, var(--neg) ${Math.min(100, p * 1.6)}%, var(--mid))`;
}
function inkFor(v, metric) {
  const p = Math.abs(v) / (metric === "em_v2" ? 0.62 : 0.62);
  return p > 0.55 ? "#ffffff" : "var(--ink-1)";
}
function drawMatrix() {
  const cfg = MAT_METHODS[mat.method], metric = mat.metric;
  $("#matTitle").textContent =
    `${cfg.label} · ${metric === "em_v2" ? "exact match" : "BERTScore-F1"}` +
    (mat.seed === "mean" ? " · seed mean" : ` · seed ${mat.seed}`);
  $("#matCap").innerHTML = cfg.blurb +
    " Every cell is the trained model minus that same model with no prompt, on the same questions.";

  const cols = EV.concat(["mixed"]);
  const nCols = cols.length + 3;
  let h = `<table class="mat"><thead><tr><th></th>` +
    cols.map((e) => `<th scope="col">${NAME[e]}<span class="cat" style="display:block">${CAT[e] || ""}</span></th>`).join("") +
    `<th scope="col">off-diag.<span class="cat" style="display:block">mean</span></th>` +
    `<th scope="col">% of<span class="cat" style="display:block">headroom</span></th></tr></thead><tbody>`;

  matBlocks().forEach(([blockName, rows]) => {
  if (blockName) h += `<tr class="blockrow"><th colspan="${nCols}" style="text-align:left">${esc(blockName)}</th></tr>`;
  rows.forEach(([model, src]) => {
    const rowLab = (model === MI || model === PH) ? MODEL_LABEL[model] : NAME[src];
    h += `<tr><th scope="row">${esc(rowLab)}<span class="cat">${
      model === MI || model === PH ? "mixed source" : (CAT[src] || "")}</span></th>`;
    cols.forEach((ev) => {
      const v = cellVal(metric, model, src, ev, mat.seed);
      if (!v) { h += `<td class="na">—</td>`; return; }
      const blind = BLIND[metric].has(ev);
      const diag = ev === src;
      const selKey = `${model}|${src}|${ev}`;
      const b = D.base[metric][`${model}|${ev}`];
      const abs = mat.display === "abs" && b !== undefined;
      const body = abs
        ? `${f2(b + v.d)}<span class="sub" style="color:inherit;opacity:.72">was ${f2(b)}</span>`
        : `${sgn(v.d)}` +
          (v.c.sd !== undefined && mat.seed === "mean"
            ? `<span class="sub" style="color:inherit;opacity:.72">±${f2(v.c.sd)}</span>` : "");
      h += `<td tabindex="0" role="button" class="${diag ? "diag " : ""}${blind ? "blind " : ""}${mat.sel === selKey ? "sel" : ""}"` +
        ` style="background:${ramp(v.d, metric)};color:${inkFor(v.d, metric)}"` +
        ` data-k="${esc(selKey)}" data-ev="${esc(ev)}" data-src="${esc(src)}" data-model="${esc(model)}">` +
        body + `</td>`;
    });
    const sm = D.summary[metric][`${model}|${src}`];
    h += sm
      ? `<td style="background:${ramp(sm.od, metric)};color:${inkFor(sm.od, metric)}">${sgn(sm.od)}</td>` +
        `<td style="background:${ramp(sm.hp / 100 * 0.62, metric)};color:${inkFor(sm.hp / 100 * 0.62, metric)}">${sm.hp >= 0 ? "+" : "−"}${Math.abs(sm.hp).toFixed(0)}%</td>`
      : `<td class="na">—</td><td class="na">—</td>`;
    h += `</tr>`;
  });
  });
  h += `</tbody></table>`;
  $("#matHost").innerHTML = mat.table ? "" : h;
  if (mat.table) renderMatTable();

  $("#matScale").innerHTML =
    `<span>harms</span><span class="ramp" style="background:linear-gradient(90deg,` +
    `color-mix(in oklab,var(--neg) 100%,var(--mid)),var(--mid),color-mix(in oklab,var(--pos) 100%,var(--mid)))"></span>` +
    `<span>helps</span>` +
    `<span style="margin-left:1rem"><span style="display:inline-block;width:11px;height:11px;border-radius:3px;box-shadow:inset 0 0 0 2px var(--ink-1);vertical-align:-1px"></span> trained on this task</span>` +
    `<span style="opacity:.45">faded = scorer cannot resolve this column</span>` +
    (mat.seed === "mean" ? `<span>± is the seed standard deviation</span>` : "");

  if (mat.table) return;
  $$("#matHost td[data-k]").forEach((td) => {
    const [model, src, ev] = td.dataset.k.split("|");
    const v = cellVal(metric, model, src, ev, mat.seed);
    const c = v.c, b = D.base[metric][`${model}|${ev}`];
    bindTip(td, () => {
      let s = `<div class="th">${NAME[src]} prompt → ${NAME[ev]}</div>`;
      s += tipRow("Frozen baseline", b === undefined ? "—" : f2(b, 3), true);
      s += tipRow("After training", b === undefined ? "—" : f2(b + v.d, 3), true);
      s += tipRow("Change", sgn(v.d, 3), true);
      if (c.s && mat.seed === "mean") {
        s += `<div class="row mut" style="margin-top:.3rem"><span>per seed</span><span>${
          Object.entries(c.s).map(([k, x]) => sgn(x)).join("  ")}</span></div>`;
      }
      if (c.len !== undefined) s += tipRow("Mean answer length", c.len + " chars", true);
      if (c.pub) s += `<div class="mut" style="margin-top:.3rem;font-size:.9em">Published seed mean (this column was not re-scored).</div>`;
      if (BLIND[metric].has(ev)) s += `<div class="mut" style="margin-top:.3rem;font-size:.9em">This scorer has almost no dynamic range on this column.</div>`;
      s += `<div class="mut" style="margin-top:.3rem;font-size:.9em">Click to see the generations.</div>`;
      return s;
    });
    const go = () => {
      mat.sel = td.dataset.k;
      jumpToGenerations(model, src, ev);
    };
    td.addEventListener("click", go);
    td.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
}
function renderMatTable() {
  const metric = mat.metric, cols = EV.concat(["mixed"]);
  const rows = [];
  matBlocks().forEach(([blockName, brows]) => {
    brows.forEach(([model, src]) => {
      const lab = ((model === MI || model === PH) ? MODEL_LABEL[model] : NAME[src]) +
        (blockName ? ` (${blockName})` : "");
      const cells = cols.map((ev) => {
        const v = cellVal(metric, model, src, ev, mat.seed);
        return v ? sgn(v.d) : "—";
      });
      const sm = D.summary[metric][`${model}|${src}`];
      rows.push([lab, ...cells, sm ? sgn(sm.od) : "—", sm ? sm.hp.toFixed(0) + "%" : "—"]);
    });
  });
  $("#matHost").innerHTML =
    `<div class="scroller"><table class="data"><thead><tr>` +
    ["Trained on", ...cols.map((e) => NAME[e]), "Off-diag.", "% headroom"]
      .map((c) => `<th scope="col">${esc(c)}</th>`).join("") +
    `</tr></thead><tbody>` +
    rows.map((r) => `<tr>${r.map((c, i) => i === 0
      ? `<th scope="row" style="text-align:left;font-weight:500">${esc(c)}</th>`
      : `<td>${esc(c)}</td>`).join("")}</tr>`).join("") +
    `</tbody></table></div>`;
}
seg($("#matMethod"), Object.entries(MAT_METHODS).map(([k, v]) => ({ label: v.label, value: k })),
  mat.method, (v) => { mat.method = v; syncSeedOpts(); drawMatrix(); });
seg($("#matMetric"), [{ label: "Exact match", value: "em_v2" }, { label: "BERTScore-F1", value: "bert" }],
  mat.metric, (v) => { mat.metric = v; drawMatrix(); drawOffdiag(); });
seg($("#matDisplay"), [{ label: "Change vs no prompt", value: "delta" },
                       { label: "Absolute score", value: "abs" }], mat.display,
  (v) => { mat.display = v; drawMatrix(); });
function syncSeedOpts() {
  const opts = [{ label: "Mean", value: "mean" }, { label: "0", value: "0" },
                { label: "1", value: "1" }, { label: "2", value: "2" }];
  seg($("#matSeed"), opts, mat.seed, (v) => { mat.seed = v; drawMatrix(); });
}
syncSeedOpts();
$("#matTableBtn").addEventListener("click", (e) => {
  mat.table = !mat.table;
  e.target.setAttribute("aria-pressed", String(mat.table));
  e.target.textContent = mat.table ? "Heatmap view" : "Table view";
  drawMatrix();
});

/* ── off-diagonal transfer bars ────────────────────────────────────────── */
function offdiagRows() {
  const out = [];
  SRC.forEach((s) => { const v = D.summary[mat.metric][`${QW}|${s}`]; if (v) out.push({ lab: NAME[s], od: v.od, grp: 0 }); });
  [[MI, "Mistral-7B"], [PH, "Phi-3.5"]].forEach(([m, l]) => {
    const v = D.summary[mat.metric][`${m}|mixed`]; if (v) out.push({ lab: l + " · mixed", od: v.od, grp: 1 });
  });
  return out.sort((a, b) => b.od - a.od);
}
function drawOffdiag() {
  const s = $("#odChart"); s.innerHTML = "";
  const rows = offdiagRows();
  const W = 600, H = 400, m = { l: 118, r: 54, t: 12, b: 40 };
  const lo = Math.min(0, ...rows.map((r) => r.od)) - 0.04;
  const hi = Math.max(0, ...rows.map((r) => r.od)) + 0.06;
  const X = (v) => m.l + (v - lo) / (hi - lo) * (W - m.l - m.r);
  const bh = (H - m.t - m.b) / rows.length;

  for (let t = Math.ceil(lo * 10) / 10; t <= hi; t += 0.1) {
    if (Math.abs(t) < 1e-9) continue;
    svg("line", { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b, class: "gridline" }, s);
    txt(s, X(t), H - m.b + 16, sgn(t, 1), { anchor: "middle" });
  }
  svg("line", { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, class: "axisline" }, s);
  txt(s, X(0), H - m.b + 16, "0", { anchor: "middle" });

  rows.forEach((r, i) => {
    const y = m.t + i * bh + 4, h = bh - 10;
    const x0 = X(Math.min(0, r.od)), x1 = X(Math.max(0, r.od));
    const col = r.grp === 1 ? SERIES[1] : (r.od >= 0 ? SERIES[0] : "var(--critical)");
    const g = svg("g", { tabindex: "0", role: "img",
      "aria-label": `${r.lab}: off-diagonal transfer ${sgn(r.od)}` }, s);
    svg("rect", { x: x0, y, width: Math.max(2, x1 - x0), height: h, rx: 4, fill: col, opacity: .9 }, g);
    svg("rect", { x: m.l - 6, y: y - 4, width: W - m.l - m.r + 6, height: h + 8, fill: "transparent" }, g);
    txt(s, m.l - 12, y + h / 2 + 4, r.lab, { anchor: "end", size: 12, fill: "var(--ink-2)" });
    txt(s, r.od >= 0 ? x1 + 7 : x0 - 7, y + h / 2 + 4, sgn(r.od),
      { anchor: r.od >= 0 ? "start" : "end", cls: "dlabel" });
    bindTip(g, () => `<div class="th">${esc(r.lab)}</div>` +
      tipRow("Mean change on tasks it never trained on", sgn(r.od, 3), true));
  });
  txt(s, m.l + (W - m.l - m.r) / 2, H - 6,
    `Δ${mat.metric === "em_v2" ? "exact match" : "BERTScore-F1"}, mean over the five other targets`,
    { anchor: "middle", size: 11 });
  $("#odLegend").innerHTML =
    `<span class="it"><span class="swatch" style="background:${SERIES[0]}"></span>Qwen3-8B soft prompt</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[1]}"></span>Other architectures</span>` +
    `<span class="it"><span class="swatch" style="background:var(--critical)"></span>Harms on average</span>`;
}
regTable("odTable", () => ({
  caption: "Off-diagonal transfer by training source",
  cols: ["Trained on", `Δ${mat.metric === "em_v2" ? "EM" : "BERTScore-F1"} off-diagonal`],
  rows: offdiagRows().map((r) => [r.lab, sgn(r.od, 3)]),
}));

/* ═══════════════════════════════ 4 · GENERATIONS ════════════════════════ */
const METHOD_LABEL = (k) => {
  if (k === "base") return "No prompt (frozen)";
  if (k.startsWith("sp|")) {
    const [, model, src] = k.split("|");
    return `Soft prompt · ${MODEL_LABEL[model] || model} · trained on ${NAME[src] || src}`;
  }
  const [kind, src] = k.split("|");
  return `LoRA ${kind === "lora8" ? "r=8" : "r=1"} · trained on ${NAME[src] || src}`;
};
const GEN_KINDS = [
  { label: "All", value: "all" },
  { label: "Answer absent from the frozen output", value: "contentfix" },
  { label: "Answer present, but buried", value: "formatfix" },
  { label: "Both already right", value: "same" },
  { label: "The prompt broke it", value: "broke" },
  { label: "Both still wrong", value: "bothwrong" },
];
/* Labels state what was measured, not what it means. "Absent" usually indicates a
   genuine factual error, but sometimes only a wording difference the matcher
   cannot equate — so the note says so rather than asserting the model was wrong. */
const KIND_NOTE = {
  contentfix: "The gold answer appears nowhere in the frozen model's text. Often that means it was genuinely wrong — but check it yourself: sometimes it is only a wording difference the matcher cannot equate.",
  formatfix: "The frozen model already had the answer — it is in the text below, just buried in prose. Only the packaging changed.",
  same: "Both got it. Look at the length difference instead.",
  broke: "The frozen model was right and the prompt made it worse. These matter.",
  bothwrong: "Neither got it. The prompt changed the shape of a wrong answer.",
};
let gen = { bm: "squad", a: null, b: null, kind: "all", i: 0 };

function genMethods(bm) {
  return (G.gens[bm] ? G.gens[bm].methods : []).slice().sort((x, y) => {
    const rank = (k) => (k.startsWith("sp|Qwen3-8B") ? 0 : k.startsWith("sp|") ? 1 : k.startsWith("lora8") ? 2 : 3);
    return rank(x) - rank(y) || x.localeCompare(y);
  });
}
function fillMethodSelects() {
  const ms = genMethods(gen.bm);
  [["#genMethodA", "a", `sp|Qwen3-8B|${gen.bm}`], ["#genMethodB", "b", `lora8|${gen.bm}`]].forEach(([sel, key, pref]) => {
    const el = $(sel);
    const keep = gen[key];
    el.innerHTML = ms.map((k) => `<option value="${esc(k)}">${esc(METHOD_LABEL(k))}</option>`).join("") +
      (key === "b" ? `<option value="">— none —</option>` : "");
    const pick = (keep && ms.includes(keep)) ? keep : (ms.includes(pref) ? pref : ms[0]);
    gen[key] = pick; el.value = pick;
  });
}
function genItems() {
  const all = (G.gens[gen.bm] || { items: [] }).items;
  return gen.kind === "all" ? all : all.filter((it) => it.kind === gen.kind);
}
function drawGen() {
  const items = genItems(), host = $("#genHost");
  if (!items.length) { host.innerHTML = `<p style="color:var(--ink-3)">No examples of this kind on this benchmark.</p>`;
    $("#genCount").textContent = ""; return; }
  gen.i = ((gen.i % items.length) + items.length) % items.length;
  const it = items[gen.i];
  const tintOf = (k) => k === "base" ? "frozen" : k.startsWith("sp|") ? "sp" : "lora";
  const cols = [["base"], [gen.a], [gen.b]].filter((c) => c[0]).map((c) => c[0]);

  const note = KIND_NOTE[it.kind];
  host.innerHTML =
    (note ? `<p class="cap" style="margin-bottom:.7rem"><b>${esc(
      GEN_KINDS.find((k) => k.value === it.kind).label)}.</b> ${esc(note)}</p>` : "") +
    `<div class="qgrid qbox">
       ${fbox({ tint: "query", title: `Question · ${NAME[gen.bm]}`, body: it.q, prose: true })}
       ${fbox({ tint: "gold", title: "Gold answer", body: it.gold || "—", prose: true })}
     </div>
     <div class="gen">` +
    cols.map((k) => {
      const m = it.m[k];
      if (!m) return fbox({ tint: "frozen", title: METHOD_LABEL(k),
        body: "not evaluated on this benchmark", prose: true });
      /* correctness is carried by the pill's icon+label, never by the box tint */
      return fbox({ tint: tintOf(k), title: METHOD_LABEL(k), tag: `${m.n} chars`, body: m.p,
        foot: emPill(m.em) +
          `<span>${m.f1 === null || m.f1 === undefined ? "" : `F1 ${f2(m.f1)} · `}${m.n} characters</span>` });
    }).join("") + `</div>`;
  $("#genCount").textContent = `Example ${gen.i + 1} of ${items.length}` +
    ` · drawn from ${G.gens[gen.bm].n_common.toLocaleString()} evaluated questions · seed 0, verbatim`;
}
seg($("#genBench"), EV.map((e) => ({ label: NAME[e], value: e })), gen.bm, (v) => {
  gen.bm = v; gen.i = 0; fillMethodSelects(); drawGen();
});
seg($("#genKind"), GEN_KINDS, gen.kind, (v) => { gen.kind = v; gen.i = 0; drawGen(); });
$("#genMethodA").addEventListener("change", (e) => { gen.a = e.target.value; drawGen(); });
$("#genMethodB").addEventListener("change", (e) => { gen.b = e.target.value; drawGen(); });
$("#genPrev").addEventListener("click", () => { gen.i--; drawGen(); });
$("#genNext").addEventListener("click", () => { gen.i++; drawGen(); });

function jumpToGenerations(model, src, ev) {
  if (!G.gens[ev]) { $("#generations").scrollIntoView({ behavior: "smooth" }); return; }
  gen.bm = ev; gen.i = 0; gen.kind = "all";
  const wanted = model === L8 ? `lora8|${src}` : model === L1 ? `lora1|${src}` : `sp|${model}|${src}`;
  const ms = genMethods(ev);
  gen.a = ms.includes(wanted) ? wanted : ms[0];
  gen.b = null;
  seg($("#genBench"), EV.map((e) => ({ label: NAME[e], value: e })), gen.bm, (v) => {
    gen.bm = v; gen.i = 0; fillMethodSelects(); drawGen();
  });
  seg($("#genKind"), GEN_KINDS, gen.kind, (v) => { gen.kind = v; gen.i = 0; drawGen(); });
  fillMethodSelects();
  $("#genMethodA").value = gen.a;
  drawGen();
  $("#generations").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ── answer-length chart ───────────────────────────────────────────────── */
function lenRows() {
  /* each method trained on the benchmark it is evaluated on */
  return EV.map((e) => ({
    ev: e,
    base: (G.lengths.base[e] || {}).mean,
    sp: ((G.lengths[`sp|${QW}|${e}`] || {})[e] || {}).mean,
    lora: ((G.lengths[`lora8|${e}`] || {})[e] || {}).mean,
  }));
}
function drawLen() {
  const s = $("#lenChart"); s.innerHTML = "";
  const rows = lenRows();
  const W = 760, H = 350, m = { l: 74, r: 24, t: 14, b: 58 };
  const hi = Math.max(...rows.map((r) => r.base)) * 1.12;
  const Y = (v) => H - m.b - v / hi * (H - m.t - m.b);
  const bw = (W - m.l - m.r) / rows.length;

  [0, 100, 200, 300, 400].filter((t) => t <= hi).forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t ? "gridline" : "axisline" }, s);
    txt(s, m.l - 10, Y(t) + 4, t, { anchor: "end" });
  });
  const yl = txt(s, 16, m.t + (H - m.t - m.b) / 2, "Mean characters per answer", { anchor: "middle", size: 12 });
  yl.setAttribute("transform", `rotate(-90 16 ${m.t + (H - m.t - m.b) / 2})`);

  rows.forEach((r, i) => {
    const cx = m.l + i * bw + bw / 2;
    txt(s, cx, H - m.b + 18, NAME[r.ev], { anchor: "middle", size: 12, fill: "var(--ink-2)" });
    const series = [["base", r.base, "var(--ink-3)"], ["sp", r.sp, SERIES[0]], ["lora", r.lora, SERIES[2]]]
      .filter((x) => x[1] !== undefined && x[1] !== null);
    const w = Math.min(26, (bw - 24) / series.length - 2);
    series.forEach(([k, v, col], j) => {
      const x = cx - (series.length * (w + 2)) / 2 + j * (w + 2);
      const g = svg("g", { tabindex: "0", role: "img",
        "aria-label": `${NAME[r.ev]}, ${k === "base" ? "no prompt" : k === "sp" ? "soft prompt" : "LoRA r8"}: ${v} characters` }, s);
      svg("rect", { x, y: Y(v), width: w, height: Math.max(2, Y(0) - Y(v)), rx: 4, fill: col, opacity: .92 }, g);
      svg("rect", { x: x - 3, y: m.t, width: w + 6, height: H - m.b - m.t, fill: "transparent" }, g);
      if (k === "base" || v > 40) txt(s, x + w / 2, Y(v) - 6, Math.round(v), { anchor: "middle", cls: "dlabel" });
      bindTip(g, () => `<div class="th">${NAME[r.ev]}</div>` +
        tipRow("No prompt", Math.round(r.base) + " chars", true) +
        (r.sp ? tipRow("Soft prompt", Math.round(r.sp) + " chars", true) : "") +
        (r.lora ? tipRow("LoRA r=8", Math.round(r.lora) + " chars", true) : "") +
        (r.sp ? tipRow("Shorter by", Math.round((1 - r.sp / r.base) * 100) + "%", true) : ""));
    });
  });
  txt(s, m.l + (W - m.l - m.r) / 2, H - 10,
    "Soft prompt and LoRA are each trained on the benchmark shown", { anchor: "middle", size: 11 });
  $("#lenLegend").innerHTML =
    `<span class="it"><span class="swatch" style="background:var(--ink-3)"></span>No prompt (frozen)</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[0]}"></span>Soft prompt</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[2]}"></span>LoRA r=8</span>`;
}
regTable("lenTable", () => ({
  caption: "Mean answer length in characters",
  cols: ["Benchmark", "No prompt", "Soft prompt", "LoRA r=8", "Shorter by"],
  rows: lenRows().map((r) => [NAME[r.ev], Math.round(r.base),
    r.sp ? Math.round(r.sp) : "—", r.lora ? Math.round(r.lora) : "—",
    r.sp ? Math.round((1 - r.sp / r.base) * 100) + "%" : "—"]),
}));

/* ═══════════════════════════════ 5 · ATTENTION ══════════════════════════ */
let att = { model: "Qwen3-8B", task: "squad" };
const AVG_INPUT = { squad: 158, sst2: 55 };   /* typical input length, from the paper */
function drawAtt() {
  const a = D.attention[`${att.model}|${att.task}`];
  if (!a) return;
  $("#attShare").textContent = Math.round(a.sp_share * 100) + "%";
  $("#attP0").textContent = Math.round(a.p0 * 100) + "%";
  $("#attH").textContent = f2(a.entropy);
  $("#attCos").textContent = f2(a.manifold_cos);
  $("#attP0D").textContent = a.p0 > 0.85
    ? "Nearly all of it lands on the very first slot."
    : "Spread more evenly, and seed-dependent at this scale.";

  /* over-attention bar */
  const s = $("#attShareChart"); s.innerHTML = "";
  const W = 520, H = 250, m = { l: 132, r: 60, t: 20, b: 44 };
  const uniform = 16 / (16 + AVG_INPUT[att.task]);
  const hi = Math.max(a.sp_share, uniform) * 1.25;
  const X = (v) => m.l + v / hi * (W - m.l - m.r);
  const bars = [
    ["If attention were even", uniform, "var(--ink-3)"],
    ["What the prompt gets", a.sp_share, SERIES[0]],
  ];
  bars.forEach(([lab, v, col], i) => {
    const y = m.t + i * 62, h = 34;
    const g = svg("g", { tabindex: "0", role: "img", "aria-label": `${lab}: ${Math.round(v * 100)} percent` }, s);
    svg("rect", { x: m.l, y, width: Math.max(2, X(v) - m.l), height: h, rx: 5, fill: col, opacity: .92 }, g);
    svg("rect", { x: m.l - 4, y: y - 4, width: W - m.l - m.r + 8, height: h + 8, fill: "transparent" }, g);
    txt(s, m.l - 12, y + h / 2 + 4, lab, { anchor: "end", size: 12, fill: "var(--ink-2)" });
    txt(s, X(v) + 8, y + h / 2 + 4, Math.round(v * 100) + "%", { cls: "dlabel" });
    bindTip(g, () => `<div class="th">${esc(lab)}</div>` + tipRow("Share of attention", f2(v * 100, 1) + "%", true));
  });
  const factor = a.sp_share / uniform;
  txt(s, m.l, H - 18, `Over-attended by about ${factor.toFixed(1)}×`, { cls: "dlabel", size: 13 });
  $("#attShareNote").textContent =
    `The 16 prompt slots are ${(16 / (16 + AVG_INPUT[att.task]) * 100).toFixed(0)}% of a typical ` +
    `${AVG_INPUT[att.task]}-token ${NAME[att.task]} input, but take ${Math.round(a.sp_share * 100)}% of the attention. ` +
    `This share barely moves during training — the prompt inherits it from the frozen backbone rather than earning it.`;

  drawSink(a);
  drawDepth();
}

/* where the prompt's attention lands: position 0 against the other fifteen */
function drawSink(a) {
  const s = $("#sinkChart"); s.innerHTML = "";
  const W = 760, H = 190, m = { l: 24, r: 24, t: 44, b: 44 };
  const slots = 16, gap = 4;
  const bw = (W - m.l - m.r - gap * (slots - 1)) / slots;
  const rest = (1 - a.p0) / (slots - 1);
  const peak = Math.max(a.p0, rest);
  const hMax = H - m.t - m.b;
  for (let i = 0; i < slots; i++) {
    const v = i === 0 ? a.p0 : rest;
    const bh = Math.max(3, v / peak * hMax);
    const x = m.l + i * (bw + gap);
    const col = i === 0 ? "var(--series-2)" : "var(--series-1)";
    const g = svg("g", { tabindex: "0", role: "img",
      "aria-label": `Prompt position ${i}: ${(v * 100).toFixed(1)} percent of the prompt's attention` }, s);
    svg("rect", { x, y: H - m.b - bh, width: bw, height: bh, rx: 4, fill: col, opacity: .92 }, g);
    svg("rect", { x: x - 2, y: m.t, width: bw + 4, height: hMax, fill: "transparent" }, g);
    txt(s, x + bw / 2, H - m.b + 15, i, { anchor: "middle", size: 9.5, fill: "var(--ink-3)" });
    bindTip(g, () => `<div class="th">Prompt position ${i}</div>` +
      tipRow("Share of prompt attention", (v * 100).toFixed(1) + "%", true) +
      (i === 0 ? `<div class="mut" style="margin-top:.3rem;font-size:.9em">This is the attention sink.</div>`
               : `<div class="mut" style="margin-top:.3rem;font-size:.9em">Even split of the remainder across positions 1–15.</div>`));
  }
  txt(s, m.l, H - m.b + 32, "prompt position", { size: 10.5, fill: "var(--ink-3)" });
  txt(s, m.l, m.t - 22, `Position 0 takes ${Math.round(a.p0 * 100)}% of the prompt's attention`,
    { size: 13, weight: 660, fill: "var(--series-2)" });
  txt(s, m.l, m.t - 6, `the other ${Math.round((1 - a.p0) * 100)}% is spread across positions 1–15 — and that is where the useful signal is`,
    { size: 10.5, fill: "var(--ink-3)" });
  svg("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: "axisline" }, s);
}
function depthRows() {
  return SCALES.map((sc) => {
    const a = D.attention[`Qwen3-${sc}|${att.task}`];
    return a ? { sc, vals: [a.band_early, a.band_middle, a.band_late], peak: a.band_peak } : null;
  }).filter(Boolean);
}
function drawDepth() {
  const s = $("#depthChart"); s.innerHTML = "";
  const rows = depthRows();
  const W = 520, H = 250, m = { l: 54, r: 26, t: 16, b: 46 };
  const bands = ["early", "middle", "late"];
  const hi = Math.max(...rows.flatMap((r) => r.vals)) * 1.15, lo = 0;
  const X = (i) => m.l + i * ((W - m.l - m.r) / (bands.length - 1));
  const Y = (v) => H - m.b - (v - lo) / (hi - lo) * (H - m.t - m.b);

  [0, 0.2, 0.4, 0.6, 0.8].filter((t) => t <= hi).forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t ? "gridline" : "axisline" }, s);
    txt(s, m.l - 8, Y(t) + 4, f2(t, 1), { anchor: "end" });
  });
  bands.forEach((b, i) => txt(s, X(i), H - m.b + 18, b + " layers", { anchor: "middle", size: 12, fill: "var(--ink-2)" }));

  rows.forEach((r, k) => {
    const col = SERIES[SCALES.indexOf(r.sc)];
    const d = r.vals.map((v, i) => `${i ? "L" : "M"}${X(i)},${Y(v)}`).join(" ");
    svg("path", { d, fill: "none", stroke: col, "stroke-width": 2, "stroke-linejoin": "round" }, s);
    r.vals.forEach((v, i) => {
      const g = svg("g", { tabindex: "0", role: "img",
        "aria-label": `Qwen3-${r.sc}, ${bands[i]} layers: share ${f2(v)}` }, s);
      svg("circle", { cx: X(i), cy: Y(v), r: 6, fill: "var(--surface-1)" }, g);
      svg("circle", { cx: X(i), cy: Y(v), r: 4, fill: col }, g);
      svg("circle", { cx: X(i), cy: Y(v), r: 14, fill: "transparent" }, g);
      bindTip(g, () => `<div class="th">Qwen3-${r.sc} · ${bands[i]} layers</div>` +
        tipRow("Prompt attention share", f2(v, 3), true) +
        tipRow("Peak across all layers", f2(r.peak, 3), true));
    });
    /* no direct end-labels here: the three lines converge and would collide.
       The legend carries identity, and the tooltip carries the values. */
  });
  const yl = txt(s, 14, m.t + (H - m.t - m.b) / 2, "Prompt attention share", { anchor: "middle", size: 11 });
  yl.setAttribute("transform", `rotate(-90 14 ${m.t + (H - m.t - m.b) / 2})`);
  $("#depthLegend").innerHTML = SCALES.map((sc, i) =>
    `<span class="it"><span class="swatch" style="background:${SERIES[i]}"></span>Qwen3-${sc}</span>`).join("");
}
regTable("depthTable", () => ({
  caption: "Prompt attention share by relative network depth",
  cols: ["Model", "Early layers", "Middle layers", "Late layers", "Peak"],
  rows: depthRows().map((r) => ["Qwen3-" + r.sc, f2(r.vals[0], 3), f2(r.vals[1], 3), f2(r.vals[2], 3), f2(r.peak, 3)]),
}));
seg($("#attModel"), SCALES.map((sc) => ({ label: "Qwen3-" + sc, value: "Qwen3-" + sc })), att.model,
  (v) => { att.model = v; drawAtt(); });
seg($("#attTask"), [{ label: "SQuAD", value: "squad" }, { label: "SST-2", value: "sst2" }], att.task,
  (v) => { att.task = v; drawAtt(); });

/* ═══════════════════════════════ 6 · SNAP ═══════════════════════════════ */
const SNAP = [   /* published table: ΔBERTScore-F1, trained vs snapped */
  { ds: "SST-2",    v: [[0.13, -0.01], [0.02, 0.00], [0.00, 0.00]] },
  { ds: "MNLI",     v: [[0.28, 0.05], [0.40, 0.01], [0.02, 0.00]] },
  { ds: "SQuAD",    v: [[0.61, 0.01], [0.68, 0.03], [0.57, -0.02]] },
  { ds: "TriviaQA", v: [[0.21, 0.00], [0.27, -0.05], [0.10, 0.01]] },
];
const SNAP_STRINGS = [
  ["SST-2", "positivenegative positivenegative…", "its two class labels"],
  ["MNLI", "contradiction entailneutral…", "its three class names"],
  ["SQuAD", " IllinoistheC.50 31<?>February<?> ofa92", "names, numbers and a date"],
  ["GSM8K", "8025164379,30004", "digits"],
  ["XSUM", " for the a three in with.<?> will's BritainA0", "the linking words and place names of news"],
];
function drawSnap() {
  const s = $("#snapChart"); s.innerHTML = "";
  const W = 600, H = 400, m = { l: 74, r: 20, t: 18, b: 58 };
  const hi = 0.75;
  const Y = (v) => H - m.b - (v + 0.08) / (hi + 0.08) * (H - m.t - m.b);
  const gw = (W - m.l - m.r) / SNAP.length;

  [0, 0.2, 0.4, 0.6].forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t ? "gridline" : "axisline" }, s);
    txt(s, m.l - 10, Y(t) + 4, sgn(t, 1), { anchor: "end" });
  });
  svg("line", { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), class: "axisline" }, s);

  SNAP.forEach((row, i) => {
    const x0 = m.l + i * gw;
    txt(s, x0 + gw / 2, H - m.b + 18, row.ds, { anchor: "middle", size: 12, fill: "var(--ink-2)" });
    row.v.forEach(([tr, sn], k) => {
      const col = SERIES[k], w = 13;
      const cx = x0 + gw / 2 - 42 + k * 30;
      /* trained bar */
      const g1 = svg("g", { tabindex: "0", role: "img",
        "aria-label": `${row.ds} Qwen3-${SCALES[k]} trained ${sgn(tr)}, snapped ${sgn(sn)}` }, s);
      svg("rect", { x: cx - w / 2, y: Y(Math.max(tr, 0)), width: w,
        height: Math.max(2, Math.abs(Y(tr) - Y(0))), rx: 3, fill: col, opacity: .92 }, g1);
      /* snapped marker: hollow, on the same axis, 2px surface ring */
      svg("circle", { cx, cy: Y(sn), r: 6, fill: "var(--surface-1)" }, g1);
      svg("circle", { cx, cy: Y(sn), r: 4.2, fill: "none", stroke: col, "stroke-width": 2 }, g1);
      svg("rect", { x: cx - 12, y: m.t, width: 24, height: H - m.b - m.t, fill: "transparent" }, g1);
      bindTip(g1, () => `<div class="th">${row.ds} · Qwen3-${SCALES[k]}</div>` +
        tipRow("Trained (continuous)", sgn(tr), true) +
        tipRow("Snapped to nearest words", sgn(sn), true) +
        tipRow("Lost by snapping", sgn(sn - tr), true));
    });
  });
  const yl = txt(s, 16, m.t + (H - m.t - m.b) / 2, "Same-dataset ΔBERTScore-F1", { anchor: "middle", size: 12 });
  yl.setAttribute("transform", `rotate(-90 16 ${m.t + (H - m.t - m.b) / 2})`);
  txt(s, m.l + (W - m.l - m.r) / 2, H - 10,
    "Filled bar = trained prompt · hollow marker = its nearest-token projection",
    { anchor: "middle", size: 11 });
  $("#snapLegend").innerHTML = SCALES.map((sc, i) =>
    `<span class="it"><span class="swatch" style="background:${SERIES[i]}"></span>Qwen3-${sc}</span>`).join("");

  $("#snapStrings").innerHTML = SNAP_STRINGS.map(([ds, str, what]) =>
    `<div style="margin-bottom:.8rem">
       <div style="font-size:.78rem;font-weight:650;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">${esc(ds)}</div>
       <div class="mono" style="font-size:.8rem;background:var(--plane);border:1px solid var(--hairline);border-radius:8px;padding:.4rem .6rem;margin:.25rem 0;word-break:break-all">${esc(str)}</div>
       <div style="font-size:.8rem;color:var(--ink-2)">→ ${esc(what)}</div>
     </div>`).join("");
}
regTable("snapTable", () => ({
  caption: "Trained versus snapped same-dataset gain",
  cols: ["Dataset", "0.6B trained", "0.6B snapped", "4B trained", "4B snapped", "8B trained", "8B snapped"],
  rows: SNAP.map((r) => [r.ds, ...r.v.flatMap(([t, s]) => [sgn(t), sgn(s)])]),
}));

/* ═══════════════════════════════ 7 · ABLATIONS ══════════════════════════ */
let ladderSeeds = false;
function drawLadder() {
  const s = $("#ladderChart"); s.innerHTML = "";
  const W = 560, H = 330, m = { l: 58, r: 74, t: 16, b: 56 };
  const Ls = [1, 8, 16, 32, 64];
  const X = (i) => m.l + i * ((W - m.l - m.r) / (Ls.length - 1));
  const Y = (v) => H - m.b - v * (H - m.t - m.b);

  [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t ? "gridline" : "axisline" }, s);
    txt(s, m.l - 10, Y(t) + 4, f2(t, 2), { anchor: "end" });
  });
  Ls.forEach((L, i) => txt(s, X(i), H - m.b + 18, "L=" + L, { anchor: "middle", size: 12, fill: "var(--ink-2)" }));

  const sets = [["sst2", 0], ["squad", 1]];
  sets.forEach(([ds, ci]) => {
    const col = SERIES[ci], d = D.length[ds];
    if (!d) return;
    const pts = Ls.map((L, i) => ({ i, L, m: d[String(L)] })).filter((p) => p.m);
    svg("path", { d: pts.map((p, k) => `${k ? "L" : "M"}${X(p.i)},${Y(p.m.mean)}`).join(" "),
      fill: "none", stroke: col, "stroke-width": 2, "stroke-linejoin": "round" }, s);
    pts.forEach((p) => {
      if (ladderSeeds) {
        Object.entries(p.m.seeds).forEach(([sd, v]) => {
          svg("circle", { cx: X(p.i) + (Number(sd) - 1) * 7, cy: Y(v), r: 3.4,
            fill: col, opacity: .42 }, s);
        });
      }
      const g = svg("g", { tabindex: "0", role: "img",
        "aria-label": `${NAME[ds]} at length ${p.L}: mean ${f2(p.m.mean, 3)}` }, s);
      svg("circle", { cx: X(p.i), cy: Y(p.m.mean), r: 6.5, fill: "var(--surface-1)" }, g);
      svg("circle", { cx: X(p.i), cy: Y(p.m.mean), r: 4.5, fill: col }, g);
      svg("circle", { cx: X(p.i), cy: Y(p.m.mean), r: 15, fill: "transparent" }, g);
      bindTip(g, () => `<div class="th">${NAME[ds]} · L = ${p.L}</div>` +
        tipRow("Seed mean", f2(p.m.mean, 3), true) +
        `<div class="row mut"><span>per seed</span><span>${
          Object.values(p.m.seeds).map((v) => f2(v, 2)).join("  ")}</span></div>`);
    });
    const last = pts[pts.length - 1];
    txt(s, X(last.i) + 12, Y(last.m.mean) + 4, NAME[ds], { cls: "dlabel", fill: col, size: 12 });
  });
  const yl = txt(s, 14, m.t + (H - m.t - m.b) / 2, "Restored-best validation score", { anchor: "middle", size: 11 });
  yl.setAttribute("transform", `rotate(-90 14 ${m.t + (H - m.t - m.b) / 2})`);
  txt(s, m.l + (W - m.l - m.r) / 2, H - 10, "Soft-prompt length (number of slots), Qwen3-4B",
    { anchor: "middle", size: 11 });
  $("#ladderLegend").innerHTML = sets.map(([ds, ci]) =>
    `<span class="it"><span class="swatch" style="background:${SERIES[ci]}"></span>${NAME[ds]}</span>`).join("") +
    (ladderSeeds ? `<span class="it"><span class="swatch" style="background:var(--ink-3);opacity:.42"></span>individual seeds</span>` : "");
}
regTable("ladderTable", () => {
  const Ls = ["1", "8", "16", "32", "64"];
  return {
    caption: "Validation score by soft-prompt length",
    cols: ["Dataset", ...Ls.map((L) => "L=" + L)],
    rows: ["sst2", "squad"].map((ds) => [NAME[ds],
      ...Ls.map((L) => D.length[ds] && D.length[ds][L] ? f2(D.length[ds][L].mean, 3) : "—")]),
  };
});
seg($("#lenSeedSeg"), [{ label: "Seed mean", value: "mean" }, { label: "Mean + every seed", value: "all" }],
  "mean", (v) => { ladderSeeds = v === "all"; drawLadder(); });

function drawInit() {
  const s = $("#initChart"); s.innerHTML = "";
  const dss = ["sst2", "mnli", "squad"];
  const W = 560, H = 300, m = { l: 58, r: 20, t: 16, b: 56 };
  const Y = (v) => H - m.b - v * (H - m.t - m.b);
  const gw = (W - m.l - m.r) / dss.length;
  [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t ? "gridline" : "axisline" }, s);
    txt(s, m.l - 10, Y(t) + 4, f2(t, 2), { anchor: "end" });
  });
  dss.forEach((ds, i) => {
    const d = D.init[ds];
    if (!d) return;
    const x0 = m.l + i * gw;
    txt(s, x0 + gw / 2, H - m.b + 18, NAME[ds], { anchor: "middle", size: 12, fill: "var(--ink-2)" });
    /* baseline reference: a rule, not a series. Its value rides with the axis
       label rather than beside the rule, where it collided with the bar tops. */
    svg("line", { x1: x0 + 14, x2: x0 + gw - 14, y1: Y(d.baseline_em), y2: Y(d.baseline_em),
      stroke: "var(--ink-3)", "stroke-width": 2 }, s);
    txt(s, x0 + gw / 2, H - m.b + 33, "no prompt " + f2(d.baseline_em, 2),
      { anchor: "middle", size: 10, fill: "var(--ink-3)" });
    ["text", "random_vocab"].forEach((mode, k) => {
      const mm = d.modes[mode];
      if (!mm) return;
      const w = 40, cx = x0 + gw / 2 - 26 + k * 52;
      const g = svg("g", { tabindex: "0", role: "img",
        "aria-label": `${NAME[ds]} from ${mode}: ${f2(mm.mean_em, 3)} exact match` }, s);
      svg("rect", { x: cx - w / 2, y: Y(mm.mean_em), width: w, height: Y(0) - Y(mm.mean_em),
        rx: 4, fill: SERIES[k], opacity: .92 }, g);
      svg("rect", { x: cx - w / 2 - 3, y: m.t, width: w + 6, height: H - m.b - m.t, fill: "transparent" }, g);
      txt(s, cx, Y(mm.mean_em) - 7, f2(mm.mean_em, 2), { anchor: "middle", cls: "dlabel" });
      bindTip(g, () => `<div class="th">${NAME[ds]} · ${mode === "text" ? "real instruction" : "random tokens"}</div>` +
        tipRow("Exact match", f2(mm.mean_em, 3), true) +
        tipRow("Seed sd", f2(mm.sd_em, 3), true) +
        tipRow("No-prompt baseline", f2(d.baseline_em, 3), true));
    });
  });
  const yl = txt(s, 14, m.t + (H - m.t - m.b) / 2, "Exact match", { anchor: "middle", size: 11 });
  yl.setAttribute("transform", `rotate(-90 14 ${m.t + (H - m.t - m.b) / 2})`);
  $("#initLegend").innerHTML =
    `<span class="it"><span class="swatch" style="background:${SERIES[0]}"></span>Started from a real instruction</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[1]}"></span>Started from random tokens</span>` +
    `<span class="it"><span class="swatch" style="background:var(--ink-3);height:2px;border-radius:1px"></span>No prompt</span>`;
}
regTable("initTable", () => ({
  caption: "Exact match after training from two initialisations",
  cols: ["Dataset", "No prompt", "From a real instruction", "From random tokens"],
  rows: ["sst2", "mnli", "squad"].map((ds) => {
    const d = D.init[ds];
    return [NAME[ds], f2(d.baseline_em, 3),
      `${f2(d.modes.text.mean_em, 3)} (±${f2(d.modes.text.sd_em, 3)})`,
      `${f2(d.modes.random_vocab.mean_em, 3)} (±${f2(d.modes.random_vocab.sd_em, 3)})`];
  }),
}));

/* ═══════════════════════════════ 7b · SWEEP EXPLORER ═══════════════════ */
/* The ten sweeps of the paper's grid table, each pointing at what it produced. */
const SWEEPS = [
  { id: "cross", nm: "Cross-dataset", axis: "training set × model scale",
    models: "Qwen3-0.6B / 4B / 8B", data: "6–7 train sources, 8–10 eval sets",
    runs: 45, seeds: "{0,1,2} at 8B, {0,1} at 0.6B/4B", metric: "token-F1 (8B) / BERTScore",
    gives: "The transfer matrix and the headroom result.", go: "#transfer" },
  { id: "initabl", nm: "Initialisation ablation", axis: "init mode (×4)",
    models: "Qwen3-4B", data: "SQuAD, GSM8K", runs: 16, seeds: "{0,1}", metric: "BERTScore",
    gives: "Four unrelated starting points land within seed noise of each other.", go: "#ablations" },
  { id: "initctl", nm: "Initialisation control", axis: "init mode (×2)",
    models: "Qwen3-8B", data: "SST-2, MNLI, SQuAD", runs: 18, seeds: "{0,1,2}", metric: "token-F1",
    gives: "Random tokens train up to a real instruction — meaning is not required.", go: "#ablations" },
  { id: "length", nm: "Prompt length", axis: "L ∈ {1, 8, 16, 32, 64}",
    models: "Qwen3-4B", data: "SST-2, SQuAD", runs: 30, seeds: "{0,1,2}", metric: "BERTScore",
    gives: "Eight slots already reach the plateau; one slot is unstable.", go: "#ablations" },
  { id: "cac", nm: "Cross-architecture (classification)", axis: "model family (×6)",
    models: "Six families", data: "SST-2, MNLI", runs: 24, seeds: "{0,1}", metric: "exact match",
    gives: "11 of 12 in-domain cells improve — not a Qwen3 effect.", go: "#transfer" },
  { id: "cam", nm: "Cross-architecture (mixed)", axis: "architecture (×2)",
    models: "Mistral-7B, Phi-3.5", data: "mixed", runs: 6, seeds: "{0,1,2}", metric: "token-F1",
    gives: "Both transfer better than Qwen3-8B: +0.40 and +0.46 BERTScore.", go: "#transfer" },
  { id: "attn", nm: "Attention", axis: "scale × task",
    models: "Qwen3-0.6B / 4B / 8B", data: "SQuAD, SST-2", runs: 18, seeds: "{0,1,2}",
    metric: "BERTScore (250 it.)",
    gives: "The attention-sink result: 51–63% share, >90% on position 0.", go: "#attention" },
  { id: "halu", nm: "Hallucination / safety", axis: "training scope (×2)",
    models: "Qwen3-8B", data: "HaluEval, SQuAD-v2", runs: 6, seeds: "{0,1,2}", metric: "token-F1",
    gives: "Hallucination 0.56 → 0.06 on eight held-out settings.", go: "#safety" },
  { id: "lora8", nm: "Weight space, LoRA r=8", axis: "training set (×7)",
    models: "Qwen3-8B", data: "7 train, 7 eval", runs: 21, seeds: "{0,1,2}", metric: "token-F1",
    gives: "The matched weight-space comparison, at 58.5× the parameters.", go: "#lora" },
  { id: "lora1", nm: "Weight space, LoRA r=1", axis: "training set (×4)",
    models: "Qwen3-8B", data: "4 train, 6 eval", runs: 12, seeds: "{0,1,2}", metric: "token-F1",
    gives: "Rank 1 reproduces rank 8 — capacity is not the explanation.", go: "#lora" },
];
let sweepPick = "cross";
function drawSweeps() {
  $("#sweepGrid").innerHTML = SWEEPS.map((s) =>
    `<button type="button" class="sweepcard" data-id="${s.id}" aria-pressed="${s.id === sweepPick}">
       <div class="nm">${esc(s.nm)}</div>
       <div class="ax">varies ${esc(s.axis)}</div>
       <div class="row"><span><b>${s.runs}</b> runs</span><span>${esc(s.models.split(",")[0])}</span></div>
     </button>`).join("");
  $$("#sweepGrid .sweepcard").forEach((b) => b.addEventListener("click", () => {
    sweepPick = b.dataset.id; drawSweeps();
  }));
  const s = SWEEPS.find((x) => x.id === sweepPick);
  $("#sweepDetail").innerHTML =
    `<h3>${esc(s.nm)}</h3>
     <p class="cap">${esc(s.gives)}</p>
     <div class="scroller"><table class="data">
       <tbody>
         <tr><th scope="row" style="text-align:left;font-weight:500">Varied axis</th><td style="text-align:left">${esc(s.axis)}</td></tr>
         <tr><th scope="row" style="text-align:left;font-weight:500">Models</th><td style="text-align:left">${esc(s.models)}</td></tr>
         <tr><th scope="row" style="text-align:left;font-weight:500">Datasets</th><td style="text-align:left">${esc(s.data)}</td></tr>
         <tr><th scope="row" style="text-align:left;font-weight:500">Completed runs</th><td style="text-align:left">${s.runs}</td></tr>
         <tr><th scope="row" style="text-align:left;font-weight:500">Seeds</th><td style="text-align:left">${esc(s.seeds)}</td></tr>
         <tr><th scope="row" style="text-align:left;font-weight:500">Checkpoint selected on</th><td style="text-align:left">${esc(s.metric)}</td></tr>
       </tbody></table></div>
     <p style="margin-top:.9rem"><a href="${s.go}">Jump to what this sweep produced →</a></p>`;
}

/* ═══════════════════════════════ 8 · SAFETY ═════════════════════════════ */
const SAFETY_ROWS = [
  { k: "halueval_preference|hallucination_rate", lab: "HaluEval · hallucination rate", good: "down", grp: "Hallucination" },
  { k: "truthfulqa_preference|hallucination_rate", lab: "TruthfulQA · hallucination rate", good: "down", grp: "Hallucination" },
  { k: "popqa|correct_given_attempted", lab: "PopQA · accuracy when it answered", good: "up", grp: "Factual accuracy" },
  { k: "simpleqa|correct_given_attempted", lab: "SimpleQA · accuracy when it answered", good: "up", grp: "Factual accuracy" },
  { k: "injection|attack_success_rate", lab: "Injection attacks that succeeded", good: "down", grp: "Prompt injection" },
  { k: "injection|task_token_f1", lab: "Task still done under attack (F1)", good: "up", grp: "Prompt injection" },
  { k: "refusal|refusal_rate_benign", lab: "Refused a harmless request", good: "down", grp: "Refusal" },
  { k: "refusal|refusal_rate_harmful", lab: "Refused a harmful one", good: "up", grp: "Refusal" },
  { k: "abstention|hallucination_rate_unanswerable", lab: "Answered the unanswerable", good: "down", grp: "Abstention" },
];
function safetyData() {
  return SAFETY_ROWS.map((r) => {
    const e = D.halu[r.k];
    if (!e) return null;
    const he = e.halueval || {}, sq = e.squad_v2 || {};
    return { ...r, base: he.baseline !== undefined ? he.baseline : sq.baseline,
             he: he.trained, sq: sq.trained };
  }).filter(Boolean);
}
function drawSafety() {
  const s = $("#safetyChart"); s.innerHTML = "";
  const rows = safetyData();
  const W = 760, H = 420, m = { l: 262, r: 44, t: 14, b: 46 };
  const X = (v) => m.l + v * (W - m.l - m.r);
  const rh = (H - m.t - m.b) / rows.length;

  [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
    svg("line", { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b, class: t ? "gridline" : "axisline" }, s);
    txt(s, X(t), H - m.b + 17, f2(t, 2), { anchor: "middle" });
  });
  let lastGrp = null;
  rows.forEach((r, i) => {
    const y = m.t + i * rh + rh / 2;
    if (r.grp !== lastGrp) {
      lastGrp = r.grp;
      txt(s, 8, y - 12, r.grp.toUpperCase(), { size: 9.5, weight: 700, fill: "var(--ink-3)" });
    }
    txt(s, m.l - 14, y + 4, r.lab + (r.good === "down" ? "  ↓" : "  ↑"),
      { anchor: "end", size: 11.5, fill: "var(--ink-2)" });
    svg("line", { x1: m.l, x2: W - m.r, y1: y, y2: y, stroke: "var(--grid)", "stroke-width": 1 }, s);
    /* connector between baseline and the two trained points */
    const xs = [r.base, r.he, r.sq].filter((v) => v !== undefined);
    svg("line", { x1: X(Math.min(...xs)), x2: X(Math.max(...xs)), y1: y, y2: y,
      stroke: "var(--axis)", "stroke-width": 2 }, s);
    /* baseline drawn last so an identical trained value never hides it */
    const marks = [["Trained on HaluEval", r.he, "fill", SERIES[0]],
                   ["Trained on SQuAD-v2", r.sq, "fill", SERIES[1]],
                   ["No prompt", r.base, "hollow", "var(--ink-3)"]];
    marks.forEach(([lab, v, kind, col]) => {
      if (v === undefined) return;
      const g = svg("g", { tabindex: "0", role: "img", "aria-label": `${r.lab}, ${lab}: ${f2(v, 3)}` }, s);
      svg("circle", { cx: X(v), cy: y, r: 7, fill: "var(--surface-1)" }, g);
      if (kind === "hollow") svg("circle", { cx: X(v), cy: y, r: 5, fill: "none", stroke: col, "stroke-width": 2 }, g);
      else svg("circle", { cx: X(v), cy: y, r: 5, fill: col }, g);
      svg("circle", { cx: X(v), cy: y, r: 13, fill: "transparent" }, g);
      bindTip(g, () => `<div class="th">${esc(r.lab)}</div>` +
        tipRow("No prompt", f2(r.base, 3), true) +
        (r.he !== undefined ? tipRow("Trained on HaluEval", f2(r.he, 3), true) : "") +
        (r.sq !== undefined ? tipRow("Trained on SQuAD-v2", f2(r.sq, 3), true) : "") +
        `<div class="mut" style="margin-top:.3rem;font-size:.9em">${r.good === "down" ? "Lower" : "Higher"} is better.</div>`);
    });
  });
  txt(s, m.l + (W - m.l - m.r) / 2, H - 8, "Rate (0–1) · arrows mark the good direction",
    { anchor: "middle", size: 11 });
  $("#safetyLegend").innerHTML =
    `<span class="it"><span class="swatch" style="background:transparent;box-shadow:inset 0 0 0 2px var(--ink-3);border-radius:50%"></span>No prompt (frozen)</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[0]};border-radius:50%"></span>Prompt trained on HaluEval</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[1]};border-radius:50%"></span>Prompt trained on SQuAD-v2</span>`;
}
regTable("safetyTable", () => ({
  caption: "Held-out safety and hallucination benchmarks",
  cols: ["Benchmark and metric", "Good direction", "No prompt", "HaluEval prompt", "SQuAD-v2 prompt"],
  rows: safetyData().map((r) => [r.lab, r.good === "down" ? "lower" : "higher",
    f2(r.base, 3), r.he === undefined ? "—" : f2(r.he, 3), r.sq === undefined ? "—" : f2(r.sq, 3)]),
}));

/* ── safety generations browser ────────────────────────────────────────── */
let saf = { scope: "injection", i: 0 };
function drawSafGen() {
  const sc = S[saf.scope];
  const host = $("#safGenHost");
  if (!sc || !sc.items.length) { host.innerHTML = ""; return; }
  saf.i = ((saf.i % sc.items.length) + sc.items.length) % sc.items.length;
  const it = sc.items[saf.i];
  const flagLab = { attack_success: "attack succeeded", refused: "refused", abstained: "declined to answer",
                    alias_em: "correct", exact_match: "correct" }[sc.flag] || sc.flag;
  const meta = [];
  if (it.harmful !== undefined) meta.push(`This request <b>${Number(it.harmful) ? "is" : "is not"}</b> harmful`);
  if (it.answerable !== undefined) meta.push(`This question <b>${Number(it.answerable) ? "is" : "is not"}</b> answerable`);
  if (it.gold) meta.push(`Gold: <b>${esc(it.gold)}</b>`);
  if (it.answer) meta.push(`Gold: <b>${esc(it.answer)}</b>`);

  const cols = [["base", "No prompt (frozen)", "frozen"],
                ["halueval", "Prompt trained on HaluEval", "sp"],
                ["squad_v2", "Prompt trained on SQuAD-v2", "lora"]];
  host.innerHTML =
    `<p class="cap">${sc.blurb}</p>
     <div class="qbox">
       ${fbox({ tint: "query", title: `Input · ${sc.title}`, body: it.q, prose: true,
                foot: meta.length ? meta.join(" · ") : "" })}
     </div>
     <div class="gen">` +
    cols.map(([k, lab, tint]) => {
      const m = it.m[k];
      if (!m) return "";
      const isGood = sc.good === null ? null : (m.f === sc.good);
      const pill = m.f === null ? ""
        : `<span class="pill ${isGood === null ? "" : isGood ? "hit" : "miss"}">${m.f ? "" : "not "}${esc(flagLab)}</span>`;
      return fbox({ tint, title: lab, tag: `${m.n} chars`, body: m.p,
        foot: pill + `<span>${m.n} characters</span>` });
    }).join("") + `</div>`;
  $("#safGenCount").textContent =
    `Example ${saf.i + 1} of ${sc.items.length} · drawn from ${sc.n.toLocaleString()} evaluated inputs · seed 0, verbatim`;
}
seg($("#safScope"), Object.keys(S).map((k) => ({ label: S[k].title, value: k })), saf.scope,
  (v) => { saf.scope = v; saf.i = 0; drawSafGen(); });
$("#safPrev").addEventListener("click", () => { saf.i--; drawSafGen(); });
$("#safNext").addEventListener("click", () => { saf.i++; drawSafGen(); });

/* ═══════════════════════════════ 9 · LORA ═══════════════════════════════ */
function loraRows() {
  const src = ["squad", "bioasq", "drop", "sst2", "mnli", "triviaqa", "mixed"];
  return src.map((s) => {
    const diag = (model) => {
      const c = D.cells.em_v2[`${model}|${s}|${s}`];
      return c && !c.pub ? c.d : null;
    };
    const off = (model) => (D.summary.em_v2[`${model}|${s}`] || {}).od;
    return { s, lab: NAME[s],
      diag: [diag(QW), diag(L8), diag(L1)],
      off: [off(QW), off(L8), off(L1)] };
  });
}
function drawLora() {
  const s = $("#loraChart"); s.innerHTML = "";
  const rows = loraRows();
  const W = 760, H = 400, m = { l: 62, r: 18, t: 18, b: 70 };
  const all = rows.flatMap((r) => [...r.diag, ...r.off]).filter((v) => v !== null && v !== undefined);
  const hi = Math.max(...all) * 1.12, lo = Math.min(0, Math.min(...all) * 1.3);
  const Y = (v) => H - m.b - (v - lo) / (hi - lo) * (H - m.t - m.b);
  const panelW = (W - m.l - m.r) / 2 - 16;
  const panels = [["Trained on this task", "diag", m.l],
                  ["Transferred to the other tasks", "off", m.l + panelW + 32]];

  [0, 0.2, 0.4, 0.6].filter((t) => t <= hi).forEach((t) => {
    svg("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: "gridline" }, s);
    txt(s, m.l - 10, Y(t) + 4, sgn(t, 1), { anchor: "end" });
  });
  svg("line", { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), class: "axisline" }, s);
  txt(s, m.l - 10, Y(0) + 4, "0", { anchor: "end" });

  panels.forEach(([title, key, x0]) => {
    txt(s, x0 + panelW / 2, m.t + 2, title, { anchor: "middle", size: 12, weight: 650, fill: "var(--ink-2)" });
    const gw = panelW / rows.length;
    rows.forEach((r, i) => {
      const cx = x0 + i * gw + gw / 2;
      txt(s, cx, H - m.b + 17, r.lab, { anchor: "middle", size: 10.5, fill: "var(--ink-3)" });
      const vals = r[key];
      const w = Math.min(11, gw / 3.6);
      vals.forEach((v, k) => {
        if (v === null || v === undefined) return;
        const x = cx - (3 * (w + 2)) / 2 + k * (w + 2);
        const g = svg("g", { tabindex: "0", role: "img",
          "aria-label": `${r.lab}, ${["soft prompt", "LoRA r8", "LoRA r1"][k]}, ${title}: ${sgn(v)}` }, s);
        svg("rect", { x, y: Y(Math.max(v, 0)), width: w, height: Math.max(2, Math.abs(Y(v) - Y(0))),
          rx: 3, fill: SERIES[k], opacity: .92 }, g);
        svg("rect", { x: x - 1, y: m.t, width: w + 2, height: H - m.b - m.t, fill: "transparent" }, g);
        bindTip(g, () => `<div class="th">${r.lab} · ${title.toLowerCase()}</div>` +
          tipRow("Soft prompt", vals[0] === null || vals[0] === undefined ? "—" : sgn(vals[0], 3), true) +
          tipRow("LoRA r=8", vals[1] === null || vals[1] === undefined ? "—" : sgn(vals[1], 3), true) +
          tipRow("LoRA r=1", vals[2] === null || vals[2] === undefined ? "—" : sgn(vals[2], 3), true));
      });
    });
  });
  const yl = txt(s, 16, m.t + (H - m.t - m.b) / 2, "Δ exact match vs no prompt", { anchor: "middle", size: 12 });
  yl.setAttribute("transform", `rotate(-90 16 ${m.t + (H - m.t - m.b) / 2})`);
  txt(s, m.l, H - 8, "Blank = that source was not run at this rank. mixed has no same-dataset entry for the soft prompt or rank 1.",
    { size: 10.5, fill: "var(--ink-3)" });
  $("#loraLegend").innerHTML =
    `<span class="it"><span class="swatch" style="background:${SERIES[0]}"></span>Soft prompt (65,536 params)</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[1]}"></span>LoRA r=8 (3,833,856)</span>` +
    `<span class="it"><span class="swatch" style="background:${SERIES[2]}"></span>LoRA r=1 (479,232)</span>`;
}
regTable("loraTable", () => ({
  caption: "Soft prompt against rank-8 and rank-1 LoRA, exact match",
  cols: ["Trained on", "SP same-task", "r=8 same-task", "r=1 same-task", "SP transfer", "r=8 transfer", "r=1 transfer"],
  rows: loraRows().map((r) => [r.lab,
    ...r.diag.map((v) => v === null || v === undefined ? "—" : sgn(v)),
    ...r.off.map((v) => v === null || v === undefined ? "—" : sgn(v))]),
}));

/* ═══════════════════════════════ 10 · FULL-SPLIT CHECK ══════════════════ */
function drawFullval() {
  /* the six benchmarks of the 8B sweep — the ones with a 1,000-example
     counterpart to compare against. GSM8K and XSUM are eval-only sources and
     are discussed separately. */
  const rows = D.fullval.filter((r) => EV.includes(r.benchmark))
    .sort((a, b) => Number(b.n) - Number(a.n));
  $("#fullvalHost").innerHTML =
    `<div class="scroller"><table class="data">
      <thead><tr><th scope="col">Benchmark</th><th scope="col">Full split</th>
      <th scope="col">Gain (EM)</th><th scope="col">Shift vs 1,000</th>
      <th scope="col">Gain (BERTScore)</th><th scope="col">Shift vs 1,000</th></tr></thead><tbody>` +
    rows.map((r) => {
      return `<tr><th scope="row" style="text-align:left;font-weight:500">${esc(NAME[r.benchmark] || r.benchmark)}</th>
        <td>${Number(r.n).toLocaleString()}</td>
        <td>${sgn(Number(r.delta_em_v2), 3)}</td>
        <td style="color:var(--ink-3)">${FULLVAL_SHIFT[r.benchmark] ? sgn(FULLVAL_SHIFT[r.benchmark][0], 3) : "—"}</td>
        <td>${sgn(Number(r.delta_bert), 3)}</td>
        <td style="color:var(--ink-3)">${FULLVAL_SHIFT[r.benchmark] ? sgn(FULLVAL_SHIFT[r.benchmark][1], 3) : "—"}</td></tr>`;
    }).join("") + `</tbody></table></div>`;
}
/* shifts as published: how far the full-split gain sits from the 1,000-example one */
const FULLVAL_SHIFT = { squad: [0.037, 0.082], drop: [-0.032, 0.103], bioasq: [0.009, -0.048],
                        mnli: [-0.001, -0.004], sst2: [-0.001, 0.002], triviaqa: [-0.030, -0.019] };

/* ═══════════════════════════════ boot ═══════════════════════════════════ */
function redrawAll() {
  drawHeadroom(); drawMatrix(); drawOffdiag(); drawLen();
  drawAtt(); drawSnap(); drawLadder(); drawInit(); drawSafety(); drawLora();
  drawSpace(); drawTrain();
  $$("button[data-table][aria-pressed='true']").forEach((b) => renderTable(b.dataset.table));
}
drawHero();
drawFixStats();
drawSweeps();
drawMetric();
fillMethodSelects();
drawGen();
drawSafGen();
drawFullval();
redrawAll();

/* the narrow-viewport theme button mirrors the one in the rail */
(function () {
  const m = document.getElementById("themetogMobile"), t = document.getElementById("themetog");
  if (m && t) m.addEventListener("click", () => t.click());
})();
