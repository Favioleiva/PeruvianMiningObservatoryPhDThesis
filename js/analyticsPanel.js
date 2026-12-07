/**
 * Territorial Rankings (Top 10 / Bottom 10), Cross-Sectional Distribution,
 * National Historical Trajectory, and Multi-District Territorial Trajectories.
 * Harmonized with the Peruvian & Bolivian Census Observatories.
 */

import { formatNumber } from "./districtDrawer.js?v=4";

const ALREADY_LOG_OR_INDEX_IDS = new Set([
  "IND_B3_001", "IND_B3_002", "IND_B3_004", "IND_B3_005", "IND_B3_006",
  "IND_B3_013", "IND_B3_014", "IND_B3_015", "IND_B3_016", "IND_B3_017", "IND_B3_018",
]);

// Explicit indicator-specific rule for signed indices where negative values are scientifically meaningful
const SIGNED_INDEX_IDS = new Set([
  "IND_B3_001", "IND_B3_002", "IND_B3_004", "IND_B3_005", "IND_B3_006",
  "IND_B3_016", "IND_B3_017", "IND_B3_018",
]);

export const MULTI_PALETTE = [
  "#C8102E", "#1D4ED8", "#0F766E", "#B45309", "#7C3AED",
  "#BE185D", "#0369A1", "#15803D", "#C2410C", "#4338CA",
];

export function isSignedIndicator(variableId, varMeta) {
  if (SIGNED_INDEX_IDS.has(variableId)) return true;
  if (varMeta && varMeta.variable_nature === "composite_index") return true;
  return false;
}

/**
 * Computes eligible district values for a given period and geographic filter.
 * - Non-negative indicators: strictly positive valid observations (status === 0 && v > 0).
 * - Signed composite/standardized indicators: active valid observations strictly above the
 *   structural empty floor (excluding structural Empty, missing, out-of-coverage, unidentified).
 * - Deterministic tie-breaking: (value DESC/ASC, ubigeo_1993 ASC).
 */
export function computeRankings(payload, varMeta, districts, periodIdx, geoMask) {
  const { nDistricts, values, status, variableId, minVal } = payload;
  const offset = periodIdx * nDistricts;
  const signed = isSignedIndicator(variableId, varMeta);

  // Structural floor threshold for signed indices (B3 floor = -0.7011144555)
  const floorCutoff = variableId === "IND_B3_001"
    ? -0.7011144555433326 + 1e-4
    : (signed ? minVal + 1e-5 : 0);

  const eligible = [];
  let nZero = 0, nMissing = 0, nUnid = 0, nScope = 0;

  for (let i = 0; i < nDistricts; i++) {
    if (geoMask && !geoMask[i]) continue;
    nScope++;
    const st = status[offset + i];
    const v = values[offset + i];
    if (st === 1) { nZero++; continue; }
    if (st === 2 || st === 3) { nMissing++; continue; }
    if (st === 4) { nUnid++; continue; }
    if (st !== 0 || !Number.isFinite(v)) { nMissing++; continue; }

    if (signed) {
      if (v > floorCutoff) {
        eligible.push({ idx: i, u: districts[i].u, name: districts[i].dist, dep: districts[i].dep, prov: districts[i].prov, val: v });
      } else {
        nZero++; // Structural empty floor counted separately from missing
      }
    } else {
      if (v > 0) {
        eligible.push({ idx: i, u: districts[i].u, name: districts[i].dist, dep: districts[i].dep, prov: districts[i].prov, val: v });
      } else if (v === 0) {
        nZero++;
      } else {
        nMissing++; // Exclude negative/invalid records on non-negative indicators
      }
    }
  }

  // Deterministic sort: value DESC, then ubigeo_1993 ASC
  const topSorted = [...eligible].sort((a, b) => (b.val - a.val) || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  // Deterministic sort: value ASC, then ubigeo_1993 ASC
  const botSorted = [...eligible].sort((a, b) => (a.val - b.val) || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));

  const valsAsc = botSorted.map((x) => x.val);
  const nElig = valsAsc.length;
  const mean = nElig > 0 ? valsAsc.reduce((s, x) => s + x, 0) / nElig : NaN;
  const median = nElig > 0 ? valsAsc[Math.floor(nElig / 2)] : NaN;

  return {
    signed,
    nScope,
    nEligible: nElig,
    nZero,
    nMissing,
    nUnid,
    mean,
    median,
    minEligible: nElig > 0 ? valsAsc[0] : NaN,
    maxEligible: nElig > 0 ? valsAsc[nElig - 1] : NaN,
    valsAsc,
    top10: topSorted.slice(0, 10),
    bottom10: botSorted.slice(0, 10),
  };
}

/**
 * Precomputes the national historical trajectory once per indicator switch (<3 ms).
 * Honors spatial aggregation rule: sum for additive variables, mean for indices/rates.
 */
export function computeNationalTrajectory(payload, varMeta, startIdx = 0, endIdx = null) {
  const { nPeriods, nDistricts, values, status, variableId, minVal } = payload;
  const rStart = Math.max(0, startIdx | 0);
  const rEnd = endIdx === null ? nPeriods - 1 : Math.min(nPeriods - 1, Math.max(rStart, endIdx | 0));
  const signed = isSignedIndicator(variableId, varMeta);
  const aggRule = String(varMeta?.spatial_aggregation_rule || "").toLowerCase();
  const fam = String(varMeta?.ui_family_en || "").toLowerCase();
  const isAdditive = aggRule.includes("sum") && !aggRule.includes("non-additive") && !signed;
  const isFlow = isAdditive && (
    fam.includes("production") || fam.includes("investment")
  );
  const isEmployment = fam.includes("employment");
  const mode = isFlow ? "cumulative_sum" : (isEmployment || !isAdditive ? "active_count" : "sum");

  const floorCutoff = variableId === "IND_B3_001"
    ? -0.7011144555433326 + 1e-4
    : (signed ? minVal + 1e-5 : 0);

  const series = new Float64Array(nPeriods);
  series.fill(NaN);
  const counts = new Uint16Array(nPeriods);
  let runningCum = 0;
  for (let t = rStart; t <= rEnd; t++) {
    const off = t * nDistricts;
    let acc = 0, cnt = 0;
    for (let i = 0; i < nDistricts; i++) {
      const st = status[off + i];
      const v = values[off + i];
      if (st !== 0 || !Number.isFinite(v)) continue;
      if (signed) {
        if (v > floorCutoff) { acc += v; cnt++; }
      } else if (mode === "active_count") {
        if (v > 0) { acc += v; cnt++; }
      } else if (isAdditive) {
        if (v >= 0) { acc += v; cnt++; }
      } else {
        if (v > 0) { acc += v; cnt++; }
      }
    }
    counts[t] = cnt;
    if (mode === "cumulative_sum") {
      if (cnt > 0) runningCum += acc;
      series[t] = cnt > 0 ? runningCum : (t > rStart ? series[t - 1] : NaN);
    } else if (mode === "sum") {
      series[t] = cnt > 0 ? acc : NaN;
    } else {
      series[t] = cnt;
    }
  }
  return { series, counts, mode };
}

/**
 * Computes Tab 2 ("period" — Cumulative Sum for flows, Active Mean for indices/stocks)
 * and Tab 3 ("peaks" — Ranking over each active district's maximum M_i = max X_{i,t} in [rStart, rEnd]).
 */
export function computeWindowRankings(payload, varMeta, districts, rStart, rEnd, geoMask, mode) {
  const { nDistricts, values, status, variableId, minVal, periods } = payload;
  const signed = isSignedIndicator(variableId, varMeta);
  const aggRule = String(varMeta?.spatial_aggregation_rule || "").toLowerCase();
  const fam = String(varMeta?.ui_family_en || "").toLowerCase();
  const isFlowSum = !signed && aggRule.includes("sum") && !aggRule.includes("non-additive") && (
    fam.includes("production") || fam.includes("investment")
  );
  const floorCutoff = variableId === "IND_B3_001"
    ? -0.7011144555433326 + 1e-4
    : (signed ? minVal + 1e-5 : 0);

  const eligible = [];
  for (let i = 0; i < nDistricts; i++) {
    if (geoMask && !geoMask[i]) continue;
    let acc = 0, cnt = 0, maxV = -Infinity, peakIdx = -1;
    for (let t = rStart; t <= rEnd; t++) {
      const off = t * nDistricts + i;
      const st = status[off];
      const v = values[off];
      if (st !== 0 || !Number.isFinite(v)) continue;
      const active = signed ? (v > floorCutoff) : (v > 0);
      if (!active) continue;
      acc += v;
      cnt++;
      if (v > maxV) { maxV = v; peakIdx = t; }
    }
    if (cnt > 0) {
      const val = mode === "peaks" ? maxV : (isFlowSum ? acc : acc / cnt);
      eligible.push({
        idx: i,
        u: districts[i].u,
        name: districts[i].dist,
        dep: districts[i].dep,
        prov: districts[i].prov,
        val,
        peakIdx: mode === "peaks" ? peakIdx : -1,
        peakPeriod: mode === "peaks" && peakIdx >= 0 ? periods[peakIdx] : "",
      });
    }
  }

  const topSorted = [...eligible].sort((a, b) => (b.val - a.val) || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  const botSorted = [...eligible].sort((a, b) => (a.val - b.val) || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  return {
    mode,
    isFlowSum,
    signed,
    nEligible: eligible.length,
    maxEligible: topSorted.length ? topSorted[0].val : 1,
    top10: topSorted.slice(0, 10),
    bottom10: botSorted.slice(0, 10),
  };
}

export class AnalyticsPanel {
  constructor({ onSelectDistrict, onJumpPeriod }) {
    this.onSelectDistrict = onSelectDistrict;
    this.onJumpPeriod = onJumpPeriod;

    this.histCanvas = document.getElementById("chart-distribution");
    this.natCanvas = document.getElementById("chart-national");
    this.terrCanvas = document.getElementById("chart-territorial");

    this.payload = null;
    this.varMeta = null;
    this.districts = null;
    this.nationalData = null;
    this.lastRanking = null;
    this.lastWindowRanking = null;
    this.rankMode = "current"; // "current" | "period" | "peaks"
    this.rangeStart = 0;
    this.rangeEnd = 0;
    this._winCacheKey = "";
    this.lang = "en";

    // Click-to-jump-month on National & Territorial historical charts (scoped to [rangeStart, rangeEnd])
    for (const c of [this.natCanvas, this.terrCanvas]) {
      c.addEventListener("click", (e) => {
        if (!this.payload || this.rangeEnd <= this.rangeStart) return;
        const rect = c.getBoundingClientRect();
        const padL = 48, padR = 12;
        const ratio = Math.min(Math.max((e.clientX - rect.left - padL) / (rect.width - padL - padR), 0), 1);
        this.onJumpPeriod(this.rangeStart + Math.round(ratio * (this.rangeEnd - this.rangeStart)));
      });
    }
  }

  setIndicator(payload, varMeta, districts) {
    this.payload = payload;
    this.varMeta = varMeta;
    this.districts = districts;
    this.rangeStart = 0;
    this.rangeEnd = Math.max(0, payload.nPeriods - 1);
    this._winCacheKey = "";
    this.nationalData = computeNationalTrajectory(payload, varMeta, this.rangeStart, this.rangeEnd);
  }

  setTimeRange(startIdx, endIdx) {
    if (!this.payload) return;
    this.rangeStart = Math.max(0, startIdx | 0);
    this.rangeEnd = Math.min(this.payload.nPeriods - 1, Math.max(this.rangeStart, endIdx | 0));
    this._winCacheKey = "";
    this.nationalData = computeNationalTrajectory(this.payload, this.varMeta, this.rangeStart, this.rangeEnd);
  }

  setRankMode(mode) {
    this.rankMode = mode === "period" || mode === "peaks" ? mode : "current";
    this._winCacheKey = "";
  }

  update(periodIdx, geoMask, selectedIndices, lang, i18n) {
    if (!this.payload || !this.districts) return null;
    this.lang = lang;

    const rk = computeRankings(this.payload, this.varMeta, this.districts, periodIdx, geoMask);
    this.lastRanking = rk;

    // 1. Update Summary Stat Strip
    document.getElementById("stat-eligible").textContent = rk.nEligible.toLocaleString();
    document.getElementById("stat-zero").textContent = rk.nZero.toLocaleString();
    document.getElementById("stat-missing").textContent = (rk.nMissing + rk.nUnid).toLocaleString();
    document.getElementById("stat-mean").textContent = formatNumber(rk.mean, lang);
    document.getElementById("stat-median").textContent = formatNumber(rk.median, lang);

    // 2. Render Top 10 & Bottom 10 Rankings (Tab 1: Current | Tab 2: Period Sum/Mean | Tab 3: Peaks M_i)
    const unit = lang === "es" ? this.varMeta.unit_es : this.varMeta.unit_en;
    const pFrom = this.payload.periods[this.rangeStart];
    const pTo = this.payload.periods[this.rangeEnd];
    let displayRk = rk;
    let ruleText = rk.signed ? i18n.rank_rule_signed : i18n.rank_rule_pos;

    if (this.rankMode === "period" || this.rankMode === "peaks") {
      const geoSig = geoMask ? `${geoMask.reduce((a, b) => a + b, 0)}` : "ALL";
      const key = `${this.payload.variableId}|${this.rangeStart}|${this.rangeEnd}|${geoSig}|${this.rankMode}`;
      if (this._winCacheKey !== key) {
        this.lastWindowRanking = computeWindowRankings(
          this.payload, this.varMeta, this.districts, this.rangeStart, this.rangeEnd, geoMask, this.rankMode
        );
        this._winCacheKey = key;
      }
      displayRk = this.lastWindowRanking;
      if (this.rankMode === "period") {
        ruleText = displayRk.isFlowSum
          ? `${i18n.rank_rule_period_sum} (${pFrom}–${pTo})`
          : `${i18n.rank_rule_period_mean} (${pFrom}–${pTo})`;
      } else {
        ruleText = `${i18n.rank_rule_peaks} (${pFrom}–${pTo})`;
      }
    }

    document.getElementById("ranking-rule-note").textContent = `${ruleText} · ${i18n.rank_unit_prefix}: ${unit}`;
    document.getElementById("top10-count").textContent = `${displayRk.top10.length}`;
    document.getElementById("bot10-count").textContent = `${displayRk.bottom10.length}`;

    const selectedSet = new Set(selectedIndices);
    this._renderRankList("rank-top-list", displayRk.top10, displayRk.maxEligible, unit, selectedSet, i18n.rank_empty, true);
    this._renderRankList("rank-bottom-list", displayRk.bottom10, displayRk.maxEligible, unit, selectedSet, i18n.rank_empty, false);

    // 3. Draw 3 Synchronized Canvas Charts
    const primarySel = selectedIndices.length ? selectedIndices[selectedIndices.length - 1] : -1;
    this._drawDistribution(rk, primarySel, periodIdx);
    this._drawNational(periodIdx, i18n);
    this._drawTerritorial(selectedIndices, periodIdx, i18n);

    return rk;
  }

  _renderRankList(elId, rows, maxVal, unit, selectedSet, emptyMsg, isTop) {
    const ol = document.getElementById(elId);
    if (!rows.length) {
      ol.innerHTML = `<li class="rank-empty">${emptyMsg}</li>`;
      return;
    }
    const maxAbs = Math.max(Math.abs(maxVal || 1), 1e-9);
    const frag = document.createDocumentFragment();
    rows.forEach((r, i) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rank-button";
      btn.dataset.idx = String(r.idx);
      btn.dataset.ubigeo = r.u;
      btn.setAttribute("aria-pressed", String(selectedSet.has(r.idx)));
      const pct = Math.min(100, Math.max(4, (Math.abs(r.val) / maxAbs) * 100));
      const metaSuffix = r.peakPeriod ? `${r.peakPeriod}·${r.dep}` : `${r.u}·${r.dep}`;
      btn.innerHTML = `
        <span class="rank-row-top">
          <span class="rank-row-left">
            <span class="rank-pos">${i + 1}.</span>
            <span class="rank-name" title="${r.name} (${r.u} · ${r.dep}${r.peakPeriod ? ` · Peak ${r.peakPeriod}` : ""})">${r.name}</span>
            <span class="rank-meta-inline">${metaSuffix}</span>
          </span>
          <span class="rank-val">${formatNumber(r.val, this.lang)}</span>
        </span>
        <span class="rank-track"><span class="rank-bar ${isTop ? "bar-top" : "bar-bot"}" style="width:${pct.toFixed(1)}%"></span></span>
      `;
      btn.addEventListener("click", () => this.onSelectDistrict(r.idx, true, r.peakIdx ?? -1));
      li.appendChild(btn);
      frag.appendChild(li);
    });
    ol.innerHTML = "";
    ol.appendChild(frag);
  }

  _drawDistribution(rk, primarySelIdx, periodIdx) {
    const c = this.histCanvas;
    const ctx = c.getContext("2d");
    const w = c.width, h = c.height;
    const padL = 38, padR = 12, padT = 12, padB = 22;
    const cw = w - padL - padR, ch = h - padT - padB;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);

    const vals = rk.valsAsc;
    if (!vals.length) {
      ctx.fillStyle = "#525C6C";
      ctx.font = "12px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("—", w / 2, h / 2);
      return;
    }

    const useLog = !ALREADY_LOG_OR_INDEX_IDS.has(this.payload.variableId);
    const xf = (x) => (useLog ? Math.log1p(Math.max(0, x)) : x);
    const loRaw = vals[0], hiRaw = vals[vals.length - 1];
    const lo = xf(loRaw), hi = xf(hiRaw);
    const span = hi > lo ? hi - lo : 1;
    const nBins = Math.min(20, Math.max(5, Math.ceil(Math.sqrt(vals.length))));
    const bins = new Uint32Array(nBins);
    for (const v of vals) {
      let b = Math.floor(((xf(v) - lo) / span) * nBins);
      if (b >= nBins) b = nBins - 1;
      if (b < 0) b = 0;
      bins[b]++;
    }
    const maxB = Math.max(...bins, 1);

    // Bars
    const bw = cw / nBins;
    for (let b = 0; b < nBins; b++) {
      const bh = (bins[b] / maxB) * ch;
      ctx.fillStyle = "#5B7C99";
      ctx.fillRect(padL + b * bw + 1, padT + ch - bh, Math.max(bw - 2, 1), bh);
    }

    // Selected district marker
    if (primarySelIdx >= 0) {
      const off = periodIdx * this.payload.nDistricts + primarySelIdx;
      const sv = this.payload.values[off];
      const st = this.payload.status[off];
      if (st === 0 && Number.isFinite(sv) && sv >= loRaw && sv <= hiRaw) {
        const mx = padL + ((xf(sv) - lo) / span) * cw;
        ctx.strokeStyle = "#C8102E";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx, padT);
        ctx.lineTo(mx, padT + ch);
        ctx.stroke();
      }
    }

    // Axes labels (raw values)
    ctx.fillStyle = "#525C6C";
    ctx.font = "10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(maxB), padL - 4, padT + 8);
    ctx.fillText("0", padL - 4, padT + ch);
    ctx.textAlign = "left";
    ctx.fillText(formatNumber(loRaw, this.lang), padL, h - 5);
    ctx.textAlign = "right";
    ctx.fillText(formatNumber(hiRaw, this.lang), w - padR, h - 5);
  }

  _drawNational(activeIdx, i18n) {
    const c = this.natCanvas;
    const ctx = c.getContext("2d");
    const w = c.width, h = c.height;
    const padL = 48, padR = 12, padT = 12, padB = 22;
    const cw = w - padL - padR, ch = h - padT - padB;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);

    const { series, mode } = this.nationalData;
    const n = series.length;
    if (!n) return;

    const useLogNat = this.payload.variableId === "RES_SIG_013_RESERVE_END";
    const xf = (v) => (useLogNat && Number.isFinite(v) ? Math.log1p(Math.max(0, v)) : v);

    const badge = document.getElementById("national-mode-badge");
    const titleEl = document.querySelector(".national-below-card h3");
    if (mode === "cumulative_sum") {
      badge.textContent = i18n.nat_mode_cum_sum;
      if (titleEl) titleEl.textContent = i18n.chart_nat_title_cum;
    } else if (mode === "sum") {
      badge.textContent = useLogNat ? `${i18n.nat_mode_sum} · ln(1+x)` : i18n.nat_mode_sum;
      if (titleEl) titleEl.textContent = i18n.chart_nat_title_sum;
    } else {
      const activeCnt = Number.isFinite(series[activeIdx]) ? Math.round(series[activeIdx]) : 0;
      badge.textContent = `${activeCnt.toLocaleString()} / 1,793 ${i18n.nat_active_suffix}`;
      if (titleEl) titleEl.textContent = i18n.chart_nat_title_active;
    }

    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const spanN = Math.max(1, rEnd - rStart);

    this._shadeRegimes(ctx, padL, padT, cw, ch);

    let yMin = Infinity, yMax = -Infinity;
    for (let t = rStart; t <= rEnd; t++) {
      if (Number.isFinite(series[t])) {
        const tv = xf(series[t]);
        if (tv < yMin) yMin = tv;
        if (tv > yMax) yMax = tv;
      }
    }
    if (!Number.isFinite(yMin)) { yMin = 0; yMax = 1; }
    if (yMax <= yMin) yMax = yMin + 1;

    ctx.strokeStyle = "#27313D";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    let down = false;
    for (let t = rStart; t <= rEnd; t++) {
      if (Number.isFinite(series[t])) {
        const x = padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : cw / 2);
        const y = padT + ch - ((xf(series[t]) - yMin) / (yMax - yMin)) * ch;
        if (!down) { ctx.moveTo(x, y); down = true; } else ctx.lineTo(x, y);
      } else { down = false; }
    }
    ctx.stroke();

    this._drawPlayheadAndAxes(ctx, w, h, padL, padR, padT, cw, ch, yMin, yMax, activeIdx, xf(series[activeIdx]));
  }

  _drawTerritorial(selectedIndices, activeIdx, i18n) {
    const c = this.terrCanvas;
    const ctx = c.getContext("2d");
    const w = c.width, h = c.height;
    const padL = 48, padR = 12, padT = 12, padB = 22;
    const cw = w - padL - padR, ch = h - padT - padB;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);

    if (!selectedIndices.length) {
      ctx.fillStyle = "#525C6C";
      ctx.font = "12px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(i18n.terr_empty_hint, w / 2, h / 2);
      return;
    }

    this._shadeRegimes(ctx, padL, padT, cw, ch);

    const { nPeriods, nDistricts, values, status } = this.payload;
    let yMin = Infinity, yMax = -Infinity;
    for (const d of selectedIndices) {
      for (let t = 0; t < nPeriods; t++) {
        const off = t * nDistricts + d;
        const st = status[off], v = values[off];
        if ((st === 0 || st === 1) && Number.isFinite(v)) {
          if (v < yMin) yMin = v;
          if (v > yMax) yMax = v;
        }
      }
    }
    if (!Number.isFinite(yMin)) { yMin = 0; yMax = 1; }
    if (yMax <= yMin) yMax = yMin + 1;

    selectedIndices.forEach((d, k) => {
      ctx.strokeStyle = MULTI_PALETTE[k % MULTI_PALETTE.length];
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      let down = false;
      for (let t = 0; t < nPeriods; t++) {
        const off = t * nDistricts + d;
        const st = status[off], v = values[off];
        if ((st === 0 || st === 1) && Number.isFinite(v)) {
          const x = padL + (nPeriods > 1 ? (t / (nPeriods - 1)) * cw : cw / 2);
          const y = padT + ch - ((v - yMin) / (yMax - yMin)) * ch;
          if (!down) { ctx.moveTo(x, y); down = true; } else ctx.lineTo(x, y);
        } else { down = false; }
      }
      ctx.stroke();
    });

    this._drawPlayheadAndAxes(ctx, w, h, padL, padR, padT, cw, ch, yMin, yMax, activeIdx, NaN);
  }

  _shadeRegimes(ctx, padL, padT, cw, ch) {
    const regimes = this.payload.regimeCodes;
    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const spanN = Math.max(1, rEnd - rStart);
    const barW = Math.max(cw / (rEnd - rStart + 1) + 1, 1);
    for (let t = rStart; t <= rEnd; t++) {
      const r = regimes[t];
      if (r === 1 || r === 2) {
        ctx.fillStyle = "rgba(254, 243, 199, 0.5)";
        ctx.fillRect(padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : 0), padT, barW, ch);
      } else if (r === 3) {
        ctx.fillStyle = "rgba(237, 233, 254, 0.5)";
        ctx.fillRect(padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : 0), padT, barW, ch);
      }
    }
  }

  _drawPlayheadAndAxes(ctx, w, h, padL, padR, padT, cw, ch, yMin, yMax, activeIdx, dotVal) {
    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const spanN = Math.max(1, rEnd - rStart);
    ctx.strokeStyle = "#E5EAF0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT); ctx.lineTo(w - padR, padT);
    ctx.moveTo(padL, padT + ch); ctx.lineTo(w - padR, padT + ch);
    ctx.stroke();

    const clampedIdx = Math.min(Math.max(activeIdx, rStart), rEnd);
    const px = padL + (rEnd > rStart ? ((clampedIdx - rStart) / spanN) * cw : cw / 2);
    ctx.strokeStyle = "#C8102E";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + ch);
    ctx.stroke();

    if (Number.isFinite(dotVal)) {
      const py = padT + ch - ((dotVal - yMin) / (yMax - yMin)) * ch;
      ctx.fillStyle = "#C8102E";
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#525C6C";
    ctx.font = "10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(formatNumber(yMax, this.lang), padL - 4, padT + 8);
    ctx.fillText(formatNumber(yMin, this.lang), padL - 4, padT + ch);
    ctx.textAlign = "left";
    ctx.fillText(this.payload.periods[rStart], padL, h - 5);
    ctx.textAlign = "right";
    ctx.fillText(this.payload.periods[rEnd], w - padR, h - 5);
  }
}
