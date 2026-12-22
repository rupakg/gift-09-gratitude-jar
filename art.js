// Original inline SVG for the jar. Built with DOM calls (no innerHTML). Colors come from CSS classes.
const NS = "http://www.w3.org/2000/svg";
export const MAX_SLIPS = 40; // slips drawn in the jar; the count text always shows the true total

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
}

// Deterministic slot for slip k (0 = bottom left). Five per row, small jitter from a hash so slips never move between renders.
export function slipSlot(k) {
  const col = k % 5, row = Math.floor(k / 5);
  const h = ((k + 1) * 2654435761) >>> 0;
  const jx = ((h >>> 3) % 9) - 4, jy = ((h >>> 9) % 5) - 2, rot = ((h >>> 15) % 41) - 20;
  return { x: 78 + col * 33 + jx + (row % 2 ? 8 : 0), y: 296 - row * 30 + jy, rot, tone: k % 5 };
}

export function buildJar(svg) {
  svg.textContent = "";
  const defs = el("defs", {}, svg);
  const glow = el("filter", { id: "jar-heart-blur", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
  el("feGaussianBlur", { stdDeviation: 9 }, glow);
  const clip = el("clipPath", { id: "jar-clip" }, defs);
  el("path", { d: "M62 92 H238 Q254 96 254 118 V312 Q254 336 230 336 H70 Q46 336 46 312 V118 Q46 96 62 92Z" }, clip);
  const back = el("g", { class: "jar-back" }, svg);
  el("path", { class: "jar-glass", d: "M62 92 H238 Q254 96 254 118 V312 Q254 336 230 336 H70 Q46 336 46 312 V118 Q46 96 62 92Z" }, back);
  const slips = el("g", { class: "jar-slips", "clip-path": "url(#jar-clip)" }, svg);
  const front = el("g", { class: "jar-front" }, svg);
  el("path", { class: "jar-shine", d: "M64 110 Q60 200 66 300" }, front);
  el("path", { class: "jar-rim", d: "M62 92 H238 Q254 96 254 118 V312 Q254 336 230 336 H70 Q46 336 46 312 V118 Q46 96 62 92Z" }, front);
  const lid = el("g", { class: "jar-lid" }, svg);
  el("rect", { class: "jar-lid-body", x: 56, y: 62, width: 188, height: 30, rx: 9 }, lid);
  el("path", { class: "jar-lid-line", d: "M70 72 H230 M70 82 H230" }, lid);
  const glowWrap = el("g", { class: "jar-heart-glow-wrap" }, front);
  el("path", { class: "jar-heart-glow", d: "M150 244 C150 244 128 229 128 215 C128 204 142 202 150 212 C158 202 172 204 172 215 C172 229 150 244 150 244Z", filter: "url(#jar-heart-blur)" }, glowWrap);
  el("path", { class: "jar-heart", d: "M150 244 C150 244 128 229 128 215 C128 204 142 202 150 212 C158 202 172 204 172 215 C172 229 150 244 150 244Z" }, front);
  return { slips };
}

// Draw `count` slips (capped). Returns the new slip's <g> when asked so the caller can animate it.
export function renderSlips(slipsGroup, count, { animateNewest = false } = {}) {
  slipsGroup.textContent = "";
  const n = Math.min(count, MAX_SLIPS);
  let newest = null;
  for (let k = 0; k < n; k++) {
    const s = slipSlot(k);
    const outer = el("g", { class: "slip-outer" }, slipsGroup);
    const g = el("g", { transform: `translate(${s.x} ${s.y}) rotate(${s.rot})` }, outer);
    el("rect", { class: `slip slip-${s.tone}`, x: -23, y: -12, width: 46, height: 24, rx: 4 }, g);
    el("path", { class: "slip-heart", d: "M-14 5 C-20 0.5 -19.5 -4.5 -16.3 -4.5 C-15.2 -4.5 -14 -3.7 -14 -2.7 C-14 -3.7 -12.8 -4.5 -11.7 -4.5 C-8.5 -4.5 -8 0.5 -14 5Z" }, g);
    el("path", { class: "slip-line", d: "M-5 -3.5 H16 M-5 3.5 H10" }, g);
    if (k === n - 1) newest = outer;
  }
  return animateNewest ? newest : null;
}
