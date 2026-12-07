/**
 * High-Performance HTML5 Canvas 2D Choropleth Map Engine (1,793 Districts).
 * Projects geometry ONCE into reusable Path2D buffers. Temporal updates touch
 * ONLY fill colors from a precomputed 256-entry LUT — zero geometry rebuild.
 */

// Exact Peruvian & Bolivian Census Observatory 5-stop diverging palette:
// Blue (low) -> Light Blue -> Yellow (Active Panel Mean midpoint) -> Orange -> Red (high)
const RAMP_STOPS = [
  [0.00, [43, 92, 159]],
  [0.25, [116, 173, 209]],
  [0.50, [254, 224, 144]],
  [0.75, [244, 109, 67]],
  [1.00, [215, 48, 39]],
];

const SIGNED_FLOOR_IDS = new Set([
  "IND_B3_001", "IND_B3_002", "IND_B3_004", "IND_B3_005", "IND_B3_006",
  "IND_B3_016", "IND_B3_017", "IND_B3_018",
]);

const ALREADY_LOG_OR_INDEX_IDS = new Set([
  "IND_B3_001", "IND_B3_002", "IND_B3_004", "IND_B3_005", "IND_B3_006",
  "IND_B3_013", "IND_B3_014", "IND_B3_015", "IND_B3_016", "IND_B3_017", "IND_B3_018",
]);

export function getStructuralFloorCutoff(payload) {
  if (!payload || !SIGNED_FLOOR_IDS.has(payload.variableId)) return null;
  if (payload.variableId === "IND_B3_001") return -0.7011144555433326 + 1e-4;
  return payload.minVal + 1e-4;
}

export function shouldUseLogScale(payload) {
  if (!payload) return false;
  if (ALREADY_LOG_OR_INDEX_IDS.has(payload.variableId)) return false;
  return true;
}

const STATUS_COLORS = {
  1: "#828B93", // Absence of mining presence (Structural Empty Floor / Zero)
  2: "#9AA3AB", // Missing in Coverage
  3: "#B0B8C0", // Out of Coverage
  4: "#D6C9B0", // Model Unidentified
};

function buildColorLUT() {
  const lut = new Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let lo = RAMP_STOPS[0], hi = RAMP_STOPS[RAMP_STOPS.length - 1];
    for (let k = 0; k < RAMP_STOPS.length - 1; k++) {
      if (t >= RAMP_STOPS[k][0] && t <= RAMP_STOPS[k + 1][0]) {
        lo = RAMP_STOPS[k];
        hi = RAMP_STOPS[k + 1];
        break;
      }
    }
    const u = hi[0] === lo[0] ? 0 : (t - lo[0]) / (hi[0] - lo[0]);
    const r = Math.round(lo[1][0] + (hi[1][0] - lo[1][0]) * u);
    const g = Math.round(lo[1][1] + (hi[1][1] - lo[1][1]) * u);
    const b = Math.round(lo[1][2] + (hi[1][2] - lo[1][2]) * u);
    lut[i] = `rgb(${r},${g},${b})`;
  }
  return lut;
}

export const COLOR_LUT = buildColorLUT();
export const RAMP_CSS_GRADIENT = `linear-gradient(90deg, ${COLOR_LUT[0]} 0%, ${COLOR_LUT[64]} 25%, ${COLOR_LUT[128]} 50%, ${COLOR_LUT[191]} 75%, ${COLOR_LUT[255]} 100%)`;

export class MapCanvasEngine {
  constructor(canvas, container, onHover, onSelect) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.container = container;
    this.onHover = onHover;
    this.onSelect = onSelect;

    // Geometry projected once into normalized [0..1000] space
    this.paths = [];
    this.bboxes = [];
    this.nDistricts = 0;

    // View transform (pan & zoom)
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.baseFitScale = 1;
    this.baseFitTx = 0;
    this.baseFitTy = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Current frame state
    this.currentPayload = null;
    this.currentPeriodIdx = 0;
    this.scaleMin = 0;
    this.scaleMid = 0.5;
    this.scaleMax = 1;
    this.useLogScale = false;
    this.floorCutoff = null;
    this.activeMinVal = 0;
    this.activeMeanVal = 0.5;
    this.activeMaxVal = 1;
    this.hoveredIdx = -1;
    this.selectedIdx = -1;
    this.selectedSet = new Set();

    // Pointer interaction state
    this.dragging = false;
    this.dragMoved = false;
    this.lastX = 0;
    this.lastY = 0;

    this._bindEvents();
  }

  initGeometry(geojson) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const f of geojson.features) {
      const rings = f.geometry.type === "Polygon"
        ? [f.geometry.coordinates]
        : f.geometry.coordinates;
      for (const poly of rings) {
        for (const ring of poly) {
          for (const pt of ring) {
            if (pt[0] < minX) minX = pt[0];
            if (pt[0] > maxX) maxX = pt[0];
            if (pt[1] < minY) minY = pt[1];
            if (pt[1] > maxY) maxY = pt[1];
          }
        }
      }
    }

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const normScale = 1000 / Math.max(spanX, spanY);
    const padX = (1000 - spanX * normScale) / 2;
    const padY = (1000 - spanY * normScale) / 2;

    this.nDistricts = geojson.features.length;
    this.paths = new Array(this.nDistricts);
    this.bboxes = new Array(this.nDistricts);

    for (let i = 0; i < this.nDistricts; i++) {
      const f = geojson.features[i];
      const p = new Path2D();
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      const polys = f.geometry.type === "Polygon"
        ? [f.geometry.coordinates]
        : f.geometry.coordinates;
      for (const poly of polys) {
        for (const ring of poly) {
          for (let k = 0; k < ring.length; k++) {
            const x = padX + (ring[k][0] - minX) * normScale;
            const y = padY + (maxY - ring[k][1]) * normScale;
            if (k === 0) p.moveTo(x, y);
            else p.lineTo(x, y);
            if (x < bx0) bx0 = x;
            if (x > bx1) bx1 = x;
            if (y < by0) by0 = y;
            if (y > by1) by1 = y;
          }
          p.closePath();
        }
      }
      this.paths[i] = p;
      this.bboxes[i] = [bx0, by0, bx1, by1];
    }

    this.resize(true);
  }

  resize(resetView = false) {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(300, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);

    const pad = 20;
    this.baseFitScale = Math.min((w - pad * 2) / 1000, (h - pad * 2) / 1000);
    this.baseFitTx = (w - 1000 * this.baseFitScale) / 2;
    this.baseFitTy = (h - 1000 * this.baseFitScale) / 2;

    if (resetView) {
      this.scale = this.baseFitScale;
      this.tx = this.baseFitTx;
      this.ty = this.baseFitTy;
    }
    this.render();
  }

  setIndicator(payload) {
    this.currentPayload = payload;
    this.floorCutoff = getStructuralFloorCutoff(payload);
    this.useLogScale = shouldUseLogScale(payload);

    // Compute exact active-panel min, arithmetic mean (Yellow midpoint), and max across all periods
    let aMin = Infinity, aMax = -Infinity, sum = 0, cnt = 0;
    const vals = payload.values;
    const stat = payload.status;
    const fc = this.floorCutoff;
    for (let i = 0; i < vals.length; i++) {
      if (stat[i] === 0 && Number.isFinite(vals[i])) {
        const v = vals[i];
        const isActive = fc !== null ? v > fc : v > 0;
        if (isActive) {
          if (v < aMin) aMin = v;
          if (v > aMax) aMax = v;
          sum += v;
          cnt++;
        }
      }
    }
    this.activeMinVal = cnt > 0 ? aMin : 0;
    this.activeMeanVal = cnt > 0 ? sum / cnt : 0.5;
    this.activeMaxVal = cnt > 0 && aMax > aMin ? aMax : this.activeMinVal + 1;

    const xf = (x) => (this.useLogScale ? Math.log1p(Math.max(0, x)) : x);
    if (payload.variableId === "RES_SIG_013_RESERVE_END" && cnt > 0) {
      // For Remaining Economic Reserves (1993-2125), near-zero tail values in 2125 stretch log1p down to 0
      // and compress visual variability. Anchor the log1p color ramp to the active log-space [p5, mean(log1p), max]
      // so temporal depletion across 1993-2125 transitions vividly from Red -> Yellow -> Blue.
      let logSum = 0;
      const logSample = [];
      const step = Math.max(1, Math.floor(vals.length / 25000));
      for (let i = 0; i < vals.length; i += step) {
        if (stat[i] === 0 && Number.isFinite(vals[i]) && vals[i] > 0) {
          const lv = Math.log1p(vals[i]);
          logSum += lv;
          logSample.push(lv);
        }
      }
      logSample.sort((a, b) => a - b);
      const p5Log = logSample.length ? logSample[Math.floor(logSample.length * 0.05)] : xf(this.activeMinVal);
      const meanLog = logSample.length ? logSum / logSample.length : xf(this.activeMeanVal);
      this.scaleMin = p5Log;
      this.scaleMid = meanLog;
      this.scaleMax = xf(this.activeMaxVal);
      this.activeMinVal = Math.expm1(p5Log);
      this.activeMeanVal = Math.expm1(meanLog);
    } else {
      this.scaleMin = xf(this.activeMinVal);
      this.scaleMid = xf(this.activeMeanVal);
      this.scaleMax = xf(this.activeMaxVal);
    }
    if (this.scaleMid <= this.scaleMin) this.scaleMid = (this.scaleMin + this.scaleMax) / 2;
    if (this.scaleMax <= this.scaleMid) this.scaleMax = this.scaleMid + 1e-6;
  }

  setPeriod(periodIdx) {
    this.currentPeriodIdx = periodIdx;
    return this.render();
  }

  setSelected(idx, selectedList = null) {
    this.selectedIdx = idx;
    this.selectedSet = new Set(selectedList || (idx >= 0 ? [idx] : []));
    this.render();
  }

  focusDistrict(idx) {
    if (idx < 0 || idx >= this.nDistricts) return;
    const b = this.bboxes[idx];
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(300, rect.height);
    const bw = Math.max(b[2] - b[0], 18);
    const bh = Math.max(b[3] - b[1], 18);
    const cx = (b[0] + b[2]) / 2;
    const cy = (b[1] + b[3]) / 2;
    const targetScale = Math.min(Math.max(Math.min(w / (bw * 4.5), h / (bh * 4.5)), this.baseFitScale * 2.2), this.baseFitScale * 14);
    this.scale = targetScale;
    this.tx = w / 2 - cx * this.scale;
    this.ty = h / 2 - cy * this.scale;
    this.render();
  }

  zoomBy(factor, cx = null, cy = null) {
    const rect = this.container.getBoundingClientRect();
    const px = cx === null ? rect.width / 2 : cx;
    const py = cy === null ? rect.height / 2 : cy;
    const nextScale = Math.min(Math.max(this.scale * factor, this.baseFitScale * 0.8), this.baseFitScale * 24);
    const ratio = nextScale / this.scale;
    this.tx = px - (px - this.tx) * ratio;
    this.ty = py - (py - this.ty) * ratio;
    this.scale = nextScale;
    this.render();
  }

  resetView() {
    this.scale = this.baseFitScale;
    this.tx = this.baseFitTx;
    this.ty = this.baseFitTy;
    this.render();
  }

  render() {
    const t0 = performance.now();
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#EDF1F6";
    ctx.fillRect(0, 0, w, h);

    if (!this.nDistricts) return 0;

    ctx.setTransform(
      this.scale * this.dpr, 0, 0, this.scale * this.dpr,
      this.tx * this.dpr, this.ty * this.dpr
    );

    const payload = this.currentPayload;
    const offset = payload ? this.currentPeriodIdx * this.nDistricts : 0;
    const values = payload ? payload.values : null;
    const status = payload ? payload.status : null;
    const sMin = this.scaleMin;
    const sMid = this.scaleMid;
    const sMax = this.scaleMax;
    const loSpan = Math.max(sMid - sMin, 1e-9);
    const hiSpan = Math.max(sMax - sMid, 1e-9);
    const useLog = this.useLogScale;
    const floorCut = this.floorCutoff;

    // Zero-width transparent borders between districts (matches Bolivia/Peru clean artwork & maximizes Canvas FPS)
    for (let i = 0; i < this.nDistricts; i++) {
      let fill = "#9AA3AB";
      if (values && status) {
        const st = status[offset + i];
        if (st === 0) {
          const raw = values[offset + i];
          const isAbsent = floorCut !== null ? raw <= floorCut : raw <= 0;
          if (isAbsent) {
            fill = STATUS_COLORS[1]; // Gray ONLY for absence of mining presence
          } else {
            const v = useLog ? Math.log1p(Math.max(0, raw)) : raw;
            const pos = v <= sMid
              ? 0.5 * ((v - sMin) / loSpan)
              : 0.5 + 0.5 * ((v - sMid) / hiSpan);
            let idx = (pos * 255) | 0;
            if (idx < 0) idx = 0;
            else if (idx > 255) idx = 255;
            fill = COLOR_LUT[idx];
          }
        } else {
          fill = STATUS_COLORS[st] || "#9AA3AB";
        }
      }
      ctx.fillStyle = fill;
      ctx.fill(this.paths[i]);
    }

    // Highlight hovered & all multi-selected districts + Chile/Bolivia-style Focus Box for tiny districts
    if (this.hoveredIdx >= 0 && !this.selectedSet.has(this.hoveredIdx)) {
      ctx.lineWidth = 1.6 / this.scale;
      ctx.strokeStyle = "#27313D";
      ctx.stroke(this.paths[this.hoveredIdx]);
    }
    for (const sIdx of this.selectedSet) {
      if (sIdx >= 0 && sIdx < this.nDistricts) {
        const isPrimary = sIdx === this.selectedIdx;
        ctx.lineWidth = (isPrimary ? 2.4 : 1.8) / this.scale;
        ctx.strokeStyle = isPrimary ? "#C8102E" : "#1D4ED8";
        ctx.stroke(this.paths[sIdx]);
      }
    }

    // Draw screen-space Focus Bounding Box around selected districts (guarantees visibility even for 2px districts!)
    if (this.selectedSet.size > 0) {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      for (const sIdx of this.selectedSet) {
        if (sIdx < 0 || sIdx >= this.nDistricts) continue;
        const isPrimary = sIdx === this.selectedIdx;
        const b = this.bboxes[sIdx];
        const sx0 = b[0] * this.scale + this.tx;
        const sy0 = b[1] * this.scale + this.ty;
        const sx1 = b[2] * this.scale + this.tx;
        const sy1 = b[3] * this.scale + this.ty;
        const cx = (sx0 + sx1) / 2;
        const cy = (sy0 + sy1) / 2;
        const boxW = Math.max(sx1 - sx0 + 12, 26);
        const boxH = Math.max(sy1 - sy0 + 12, 26);
        const rx = cx - boxW / 2;
        const ry = cy - boxH / 2;

        // Outer high-contrast callout frame (Chile/Bolivia style)
        ctx.strokeStyle = isPrimary ? "#C8102E" : "#1D4ED8";
        ctx.lineWidth = isPrimary ? 2.4 : 1.8;
        ctx.setLineDash([]);
        ctx.strokeRect(rx, ry, boxW, boxH);

        // Inner white dashed frame for contrast on any color
        ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(rx + 2, ry + 2, boxW - 4, boxH - 4);
      }
      ctx.restore();
    }

    return performance.now() - t0;
  }

  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const mx = (sx - this.tx) / this.scale;
    const my = (sy - this.ty) / this.scale;

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < this.nDistricts; i++) {
      const b = this.bboxes[i];
      if (mx >= b[0] && mx <= b[2] && my >= b[1] && my <= b[3]) {
        if (ctx.isPointInPath(this.paths[i], mx, my)) {
          return { idx: i, sx, sy };
        }
      }
    }
    return { idx: -1, sx, sy };
  }

  _bindEvents() {
    window.addEventListener("resize", () => this.resize(false));
    if (typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => {
        if (this.nDistricts) this.resize(false);
      });
      this._ro.observe(this.container);
    }

    this.canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      this.zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.dragMoved = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) this.dragMoved = true;
        this.tx += dx;
        this.ty += dy;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.canvas.style.cursor = "grabbing";
        this.render();
        return;
      }
      const hit = this.hitTest(e.clientX, e.clientY);
      this.canvas.style.cursor = hit.idx >= 0 ? "pointer" : "default";
      if (hit.idx !== this.hoveredIdx) {
        this.hoveredIdx = hit.idx;
        this.render();
      }
      this.onHover(hit.idx, hit.sx, hit.sy);
    });

    this.canvas.addEventListener("pointerup", (e) => {
      if (this.dragging && !this.dragMoved) {
        const hit = this.hitTest(e.clientX, e.clientY);
        if (hit.idx >= 0) {
          this.onSelect(hit.idx, e.shiftKey || e.ctrlKey || e.metaKey);
        }
      }
      this.dragging = false;
      const hitAfter = this.hitTest(e.clientX, e.clientY);
      this.canvas.style.cursor = hitAfter.idx >= 0 ? "pointer" : "default";
    });

    this.canvas.addEventListener("pointerleave", () => {
      this.dragging = false;
      if (this.hoveredIdx !== -1) {
        this.hoveredIdx = -1;
        this.render();
      }
      this.onHover(-1, 0, 0);
    });
  }
}
