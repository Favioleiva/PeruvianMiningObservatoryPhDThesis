/**
 * Always-Open National Benchmark & District Comparison Inspector Panel.
 * - Default (no district selected): displays the non-empty National Benchmark
 *   (Active-District Mean & Median) across all periods.
 * - District selected: compares the selected district directly against the
 *   National Active-District Mean benchmark on the same synchronized Canvas chart.
 * Clicking anywhere on the chart jumps the map & slider to that period.
 */

const SIGNED_INDEX_IDS = new Set([
  "IND_B3_001", "IND_B3_002", "IND_B3_004", "IND_B3_005", "IND_B3_006",
  "IND_B3_016", "IND_B3_017", "IND_B3_018",
]);

const ALREADY_LOG_OR_INDEX_IDS = new Set([
  "IND_B3_001", "IND_B3_002", "IND_B3_004", "IND_B3_005", "IND_B3_006",
  "IND_B3_013", "IND_B3_014", "IND_B3_015", "IND_B3_016", "IND_B3_017", "IND_B3_018",
]);

export function formatNumber(val, lang = "en") {
  if (!Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  const loc = lang === "es" ? "es-PE" : "en-US";
  if (abs === 0) return "0";
  if (abs >= 1e9) return (val / 1e9).toLocaleString(loc, { maximumFractionDigits: 2 }) + "B";
  if (abs >= 1e6) return (val / 1e6).toLocaleString(loc, { maximumFractionDigits: 2 }) + "M";
  if (abs >= 1e3) return val.toLocaleString(loc, { maximumFractionDigits: 1 });
  if (abs >= 1) return val.toLocaleString(loc, { maximumFractionDigits: 3 });
  return val.toLocaleString(loc, { maximumFractionDigits: 5 });
}

const MULTI_PALETTE = [
  "#C8102E", "#1D4ED8", "#0F766E", "#B45309", "#7C3AED",
  "#BE185D", "#0369A1", "#15803D", "#C2410C", "#4338CA",
];

export class DistrictDrawer {
  constructor(onJumpPeriod, onReturnNational = null) {
    this.el = document.getElementById("district-drawer");
    this.canvas = document.getElementById("district-chart-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.onJumpPeriod = onJumpPeriod;
    this.onReturnNational = onReturnNational;

    this.districtIdx = -1;
    this.districtInfo = null;
    this.selectedIndices = [];
    this.allDistricts = [];
    this.payload = null;
    this.varMeta = null;
    this.lang = "en";
    this.i18n = null;

    // Precomputed National Monthly Total (for additive flows/stocks/counts) + Active-District Mean & Median
    this._natTotal = null;
    this._natMean = null;
    this._natMedian = null;
    this._natActiveCount = null;
    this._isAdditiveDefault = false;
    this._useLogChart = false;

    // Selected district series & custom [rangeStart, rangeEnd] window
    this._seriesVals = null;
    this._seriesStat = null;
    this.rangeStart = 0;
    this.rangeEnd = 0;
    this._yMin = 0;
    this._yMax = 1;

    this.canvas.addEventListener("click", (e) => {
      if (!this.payload || this.rangeEnd <= this.rangeStart) return;
      const rect = this.canvas.getBoundingClientRect();
      const isReserveDual = this.districtIdx < 0 && this.payload.variableId === "RES_SIG_013_RESERVE_END";
      const padL = 44, padR = isReserveDual ? 46 : 10;
      const x = e.clientX - rect.left;
      const ratio = Math.min(Math.max((x - padL) / (rect.width - padL - padR), 0), 1);
      const idx = this.rangeStart + Math.round(ratio * (this.rangeEnd - this.rangeStart));
      this.onJumpPeriod(idx);
    });

    document.getElementById("btn-close-drawer").addEventListener("click", () => {
      this.showNational();
      if (this.onReturnNational) this.onReturnNational();
    });
    document.getElementById("btn-download-district-csv").addEventListener("click", () => this.downloadCsv());
  }

  /**
   * Called on indicator switch: precomputes non-empty National Active-District
   * Mean & Median across all periods so the right panel is ALWAYS informative.
   */
  setIndicator(payload, varMeta, periodIdx, lang, i18n) {
    this.payload = payload;
    this.varMeta = varMeta;
    this.lang = lang;
    this.i18n = i18n;
    this.rangeStart = 0;
    this.rangeEnd = Math.max(0, payload.nPeriods - 1);
    this._computeNationalBenchmark();

    if (this.districtIdx >= 0 && this.districtInfo) {
      this.open(this.districtIdx, this.districtInfo, payload, varMeta, periodIdx, lang, i18n, this.selectedIndices, this.allDistricts);
    } else {
      this.showNational(periodIdx);
    }
  }

  setTimeRange(startIdx, endIdx, activeIdx) {
    if (!this.payload) return;
    this.rangeStart = Math.max(0, startIdx | 0);
    this.rangeEnd = Math.min(this.payload.nPeriods - 1, Math.max(this.rangeStart, endIdx | 0));
    if (this.districtIdx >= 0 && this._seriesVals) {
      this._updateDistrictSummaryStats();
    } else {
      this._updateNationalSummaryStats();
    }
    this.updatePeriod(activeIdx);
  }

  _computeNationalBenchmark() {
    const { nPeriods, nDistricts, values, status, variableId, minVal } = this.payload;
    const signed = SIGNED_INDEX_IDS.has(variableId) || this.varMeta?.variable_nature === "composite_index";
    const aggRule = String(this.varMeta?.spatial_aggregation_rule || "").toLowerCase();
    this._isAdditiveDefault = !signed && !ALREADY_LOG_OR_INDEX_IDS.has(variableId) && aggRule.includes("sum") && !aggRule.includes("non-additive");
    this._useLogChart = !ALREADY_LOG_OR_INDEX_IDS.has(variableId);

    const floorCutoff = variableId === "IND_B3_001"
      ? -0.7011144555433326 + 1e-4
      : (signed ? minVal + 1e-4 : 0);

    const natTotal = new Float64Array(nPeriods);
    const natMean = new Float64Array(nPeriods);
    const natMed = new Float64Array(nPeriods);
    const natCnt = new Uint16Array(nPeriods);
    const buf = [];

    for (let t = 0; t < nPeriods; t++) {
      const off = t * nDistricts;
      buf.length = 0;
      let sum = 0;
      for (let i = 0; i < nDistricts; i++) {
        const st = status[off + i];
        const v = values[off + i];
        if (st === 0 && Number.isFinite(v)) {
          if ((signed && v > floorCutoff) || (!signed && v > 0)) {
            buf.push(v);
            sum += v;
          }
        }
      }
      natCnt[t] = buf.length;
      if (buf.length > 0) {
        buf.sort((a, b) => a - b);
        natTotal[t] = sum;
        natMean[t] = sum / buf.length;
        natMed[t] = buf[Math.floor(buf.length / 2)];
      } else {
        natTotal[t] = NaN;
        natMean[t] = NaN;
        natMed[t] = NaN;
      }
    }
    this._natTotal = natTotal;
    this._natMean = natMean;
    this._natMedian = natMed;
    this._natActiveCount = natCnt;
  }

  showNational(periodIdx = null) {
    this.districtIdx = -1;
    this.districtInfo = null;
    this.selectedIndices = [];
    this._seriesVals = null;
    this._seriesStat = null;
    this._multiSeries = [];
    this.el.classList.remove("hidden");
    document.getElementById("btn-close-drawer").classList.add("hidden");

    const isEs = this.lang === "es";
    document.getElementById("drawer-ubigeo").textContent = isEs ? "PERÚ · 1,793 DISTRITOS" : "PERU · 1,793 DISTRICTS";
    if (this._isAdditiveDefault) {
      document.getElementById("drawer-district").textContent = isEs ? "Total Nacional Mensual" : "National Monthly Total";
      document.getElementById("drawer-admin").textContent = isEs
        ? "Suma nacional · Clic en un distrito para comparar vs. media activa"
        : "National sum · Click a district to compare vs. active mean";
    } else {
      document.getElementById("drawer-district").textContent = isEs ? "Referencia Nacional (Activos)" : "National Benchmark (Active)";
      document.getElementById("drawer-admin").textContent = isEs
        ? "Media y mediana de distritos activos no vacíos"
        : "Mean & median of non-empty active districts";
    }

    this._updateNationalSummaryStats();
    if (periodIdx !== null) this.updatePeriod(periodIdx);
  }

  open(districtIdx, districtInfo, payload, varMeta, periodIdx, lang, i18n, selectedIndices = null, allDistricts = null) {
    this.districtIdx = districtIdx;
    this.districtInfo = districtInfo;
    this.selectedIndices = (selectedIndices && selectedIndices.length) ? [...selectedIndices] : [districtIdx];
    this.allDistricts = allDistricts || [];
    this.payload = payload;
    this.varMeta = varMeta;
    this.lang = lang;
    this.i18n = i18n;
    if (!this._natMean || this._natMean.length !== payload.nPeriods) {
      this._computeNationalBenchmark();
    }

    this.el.classList.remove("hidden");
    document.getElementById("btn-close-drawer").classList.remove("hidden");
    document.getElementById("drawer-ubigeo").textContent = this.selectedIndices.length > 1
      ? `UBIGEO 1993: ${districtInfo.u} (+${this.selectedIndices.length - 1})`
      : `UBIGEO 1993: ${districtInfo.u}`;
    document.getElementById("drawer-district").textContent = districtInfo.dist;
    document.getElementById("drawer-admin").textContent = `${districtInfo.dep} · ${districtInfo.prov}`;

    this._extractSeries();
    this.updatePeriod(periodIdx);
  }

  close() {
    this.showNational();
  }

  isOpen() {
    return true; // Always open
  }

  _updateNationalSummaryStats() {
    const srcArr = this._isAdditiveDefault ? this._natTotal : this._natMean;
    if (!srcArr) return;
    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const winLen = rEnd - rStart + 1;
    const valid = [];
    for (let t = rStart; t <= rEnd; t++) {
      if (Number.isFinite(srcArr[t])) valid.push(srcArr[t]);
    }
    if (valid.length > 0) {
      valid.sort((a, b) => a - b);
      this._yMin = valid[0];
      this._yMax = valid[valid.length - 1];
      document.getElementById("drawer-stat-min").textContent = formatNumber(this._yMin, this.lang);
      document.getElementById("drawer-stat-med").textContent = formatNumber(valid[Math.floor(valid.length / 2)], this.lang);
      document.getElementById("drawer-stat-max").textContent = formatNumber(this._yMax, this.lang);
      document.getElementById("drawer-stat-obs").textContent = `${valid.length} / ${winLen}`;
    } else {
      this._yMin = 0; this._yMax = 1;
      document.getElementById("drawer-stat-min").textContent = "—";
      document.getElementById("drawer-stat-med").textContent = "—";
      document.getElementById("drawer-stat-max").textContent = "—";
      document.getElementById("drawer-stat-obs").textContent = `0 / ${winLen}`;
    }
  }

  _updateDistrictSummaryStats() {
    if (!this._seriesVals || !this._seriesStat) return;
    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const winLen = rEnd - rStart + 1;
    const valid = [];
    for (let t = rStart; t <= rEnd; t++) {
      if ((this._seriesStat[t] === 0 || this._seriesStat[t] === 1) && Number.isFinite(this._seriesVals[t])) {
        valid.push(this._seriesVals[t]);
      }
    }
    if (valid.length > 0) {
      valid.sort((a, b) => a - b);
      document.getElementById("drawer-stat-min").textContent = formatNumber(valid[0], this.lang);
      document.getElementById("drawer-stat-med").textContent = formatNumber(valid[Math.floor(valid.length / 2)], this.lang);
      document.getElementById("drawer-stat-max").textContent = formatNumber(valid[valid.length - 1], this.lang);
      document.getElementById("drawer-stat-obs").textContent = `${valid.length} / ${winLen}`;
    } else {
      document.getElementById("drawer-stat-min").textContent = "—";
      document.getElementById("drawer-stat-med").textContent = "—";
      document.getElementById("drawer-stat-max").textContent = "—";
      document.getElementById("drawer-stat-obs").textContent = `0 / ${winLen}`;
    }
  }

  _extractSeries() {
    const { nPeriods, nDistricts, values, status } = this.payload;
    const extractOne = (d) => {
      const sv = new Float32Array(nPeriods);
      const ss = new Uint8Array(nPeriods);
      for (let t = 0; t < nPeriods; t++) {
        const off = t * nDistricts + d;
        sv[t] = values[off];
        ss[t] = status[off];
      }
      return { idx: d, vals: sv, stat: ss };
    };

    this._multiSeries = this.selectedIndices.map((d) => extractOne(d));
    const primary = this._multiSeries[this._multiSeries.length - 1] || extractOne(this.districtIdx);
    this._seriesVals = primary.vals;
    this._seriesStat = primary.stat;
    this._updateDistrictSummaryStats();
  }

  updatePeriod(periodIdx) {
    if (!this.payload || !this._natMean) return;
    const pStr = this.payload.periods[periodIdx];
    const reg = this.payload.regimeCodes[periodIdx] ?? 0;
    const isEs = this.lang === "es";
    const natM = this._natMean[periodIdx];
    const natMed = this._natMedian[periodIdx];
    const natN = this._natActiveCount[periodIdx];

    document.getElementById("drawer-period-label").textContent = pStr;

    const stBadge = document.getElementById("drawer-status-badge");
    const cmpLine = document.getElementById("drawer-compare-line");
    const legendEl = document.getElementById("drawer-chart-legend");

    if (this.districtIdx >= 0 && this._seriesVals) {
      const val = this._seriesVals[periodIdx];
      const st = this._seriesStat[periodIdx];
      const hasVal = (st === 0 || st === 1) && Number.isFinite(val);
      const isSigned = SIGNED_INDEX_IDS.has(this.payload.variableId) || this.varMeta?.variable_nature === "composite_index";
      const floorCut = this.payload.variableId === "IND_B3_001"
        ? -0.7011144555433326 + 1e-4
        : (isSigned ? this.payload.minVal + 1e-4 : null);
      const atEmptyFloor = floorCut !== null && st === 0 && Number.isFinite(val) && val <= floorCut;

      document.getElementById("drawer-current-val").textContent = hasVal ? formatNumber(val, this.lang) : "—";
      stBadge.textContent = atEmptyFloor
        ? (this.i18n.no_mining_floor_badge || "No Recorded Mining (Floor)")
        : (this.i18n.status_labels[st] || "—");

      if (atEmptyFloor) {
        cmpLine.textContent = isEs
          ? `Sin minería registrada · Media Nac. activos: ${formatNumber(natM, this.lang)}`
          : `No recorded mining · Active Nat. Mean: ${formatNumber(natM, this.lang)}`;
      } else if (hasVal && Number.isFinite(natM)) {
        const diff = val - natM;
        const sign = diff >= 0 ? "+" : "";
        cmpLine.textContent = isEs
          ? `vs. Media Nac. (${formatNumber(natM, this.lang)}): ${sign}${formatNumber(diff, this.lang)}`
          : `vs. Nat. Mean (${formatNumber(natM, this.lang)}): ${sign}${formatNumber(diff, this.lang)}`;
      } else {
        cmpLine.textContent = isEs
          ? `Media Nac. (activos): ${formatNumber(natM, this.lang)}`
          : `Nat. Mean (active): ${formatNumber(natM, this.lang)}`;
      }

      const multiLegend = (this._multiSeries || []).map((s, k) => {
        const dObj = this.allDistricts[s.idx];
        const nm = dObj ? dObj.dist : (s.idx === this.districtIdx ? this.districtInfo.dist : `#${s.idx}`);
        const col = MULTI_PALETTE[k % MULTI_PALETTE.length];
        return `<span class="legend-line-chip"><i style="background:${col}"></i>${nm}</span>`;
      }).join("");
      legendEl.innerHTML = `${multiLegend}<span class="legend-line-chip"><i style="background:#525C6C;border-top:1px dashed #525C6C"></i>${isEs ? "Media Nac." : "Nat. Mean"}</span>`;
    } else {
      const natTot = this._natTotal[periodIdx];
      const isReserveDual = this.payload.variableId === "RES_SIG_013_RESERVE_END";
      if (isReserveDual) {
        document.getElementById("drawer-current-val").textContent = Number.isFinite(natTot) ? formatNumber(natTot, this.lang) : "—";
        cmpLine.textContent = isEs
          ? `Media distrital: ${formatNumber(natM, this.lang)} · ${natN} distritos`
          : `District mean: ${formatNumber(natM, this.lang)} · ${natN} districts`;
        stBadge.textContent = isEs ? "Reservas Nac. (eje der.)" : "Nat. Reserves (right axis)";
        legendEl.innerHTML = `
          <span class="legend-line-chip"><i style="background:#27313D"></i>${isEs ? "Media (I)" : "Mean (L)"}</span>
          <span class="legend-line-chip"><i style="background:#5B7C99"></i>${isEs ? "Mediana (I)" : "Median (L)"}</span>
          <span class="legend-line-chip"><i style="background:#C8102E"></i>${isEs ? "Reservas Nac. (D)" : "Nat. Reserves (R)"}</span>`;
      } else if (this._isAdditiveDefault) {
        document.getElementById("drawer-current-val").textContent = Number.isFinite(natTot) ? formatNumber(natTot, this.lang) : "—";
        cmpLine.textContent = isEs
          ? `Media activos: ${formatNumber(natM, this.lang)} · ${natN} distritos`
          : `Active mean: ${formatNumber(natM, this.lang)} · ${natN} districts`;
        stBadge.textContent = isEs ? "Total Nacional Mensual (log1p)" : "National Monthly Total (log1p)";
        legendEl.innerHTML = `<span class="legend-line-chip"><i style="background:#27313D"></i>${isEs ? "Total Nacional (log)" : "National Total (log)"}</span>`;
      } else {
        document.getElementById("drawer-current-val").textContent = Number.isFinite(natM) ? formatNumber(natM, this.lang) : "—";
        cmpLine.textContent = isEs
          ? `Mediana: ${formatNumber(natMed, this.lang)} · ${natN} distritos activos`
          : `Median: ${formatNumber(natMed, this.lang)} · ${natN} active districts`;
        stBadge.textContent = isEs ? "Media Nac. Activos" : "Active Nat. Mean";
        legendEl.innerHTML = `
          <span class="legend-line-chip"><i style="background:#27313D"></i>${isEs ? "Media" : "Mean"}</span>
          <span class="legend-line-chip"><i style="background:#5B7C99"></i>${isEs ? "Mediana" : "Median"}</span>
        `;
      }
    }

    const rgBadge = document.getElementById("drawer-regime-badge");
    rgBadge.textContent = this.i18n.regime_labels[reg] || "—";
    rgBadge.className = `regime-badge regime-${reg}`;

    this._drawChart(periodIdx);
  }

  _drawChart(activeIdx) {
    const canvas = this.canvas;
    const ctx = this.ctx;
    const w = canvas.width;
    const h = canvas.height;
    const isReserveDual = this.districtIdx < 0 && this.payload.variableId === "RES_SIG_013_RESERVE_END";
    const padL = 44, padR = isReserveDual ? 46 : 10, padT = 10, padB = 22;
    const cw = w - padL - padR;
    const ch = h - padT - padB;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);

    const n = this.payload.nPeriods;
    if (n === 0) return;
    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const spanN = Math.max(1, rEnd - rStart);
    const barW = Math.max(cw / (rEnd - rStart + 1) + 1, 1);

    // Regime background shading (scoped to [rStart, rEnd])
    const regimes = this.payload.regimeCodes;
    for (let t = rStart; t <= rEnd; t++) {
      const r = regimes[t];
      if (r === 1 || r === 2) {
        ctx.fillStyle = "rgba(254, 243, 199, 0.55)";
        ctx.fillRect(padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : 0), padT, barW, ch);
      } else if (r === 3) {
        ctx.fillStyle = "rgba(237, 233, 254, 0.55)";
        ctx.fillRect(padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : 0), padT, barW, ch);
      }
    }

    // Joint Y-axis range (with log1p compression ONLY for non-B3 raw level indicators, scoped to [rStart, rEnd])
    const useLog = this._useLogChart;
    const yXf = (v) => (useLog ? Math.log1p(Math.max(0, v)) : v);
    let yLoRaw = Infinity, yHiRaw = -Infinity;
    let yLo = Infinity, yHi = -Infinity;
    const scanArr = (arr, statArr = null) => {
      for (let t = rStart; t <= rEnd; t++) {
        if (statArr && statArr[t] !== 0 && statArr[t] !== 1) continue;
        const v = arr[t];
        if (Number.isFinite(v)) {
          if (v < yLoRaw) yLoRaw = v;
          if (v > yHiRaw) yHiRaw = v;
          const yv = yXf(v);
          if (yv < yLo) yLo = yv;
          if (yv > yHi) yHi = yv;
        }
      }
    };
    if (this.districtIdx >= 0 && this._multiSeries && this._multiSeries.length) {
      scanArr(this._natMean);
      for (const s of this._multiSeries) scanArr(s.vals, s.stat);
    } else if (isReserveDual) {
      scanArr(this._natMean);
      scanArr(this._natMedian);
    } else if (this._isAdditiveDefault) {
      scanArr(this._natTotal);
    } else {
      scanArr(this._natMean);
      scanArr(this._natMedian);
    }
    if (!Number.isFinite(yLo)) { yLo = 0; yHi = 1; yLoRaw = 0; yHiRaw = 1; }
    if (yHi <= yLo) yHi = yLo + 1;

    // Grid lines
    ctx.strokeStyle = "#E5EAF0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT); ctx.lineTo(w - padR, padT);
    ctx.moveTo(padL, padT + ch / 2); ctx.lineTo(w - padR, padT + ch / 2);
    ctx.moveTo(padL, padT + ch); ctx.lineTo(w - padR, padT + ch);
    ctx.stroke();

    const drawCurve = (arr, color, lineWidth, dashed = false, statArr = null) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let down = false;
      for (let t = rStart; t <= rEnd; t++) {
        if (statArr && statArr[t] !== 0 && statArr[t] !== 1) { down = false; continue; }
        const v = arr[t];
        if (Number.isFinite(v)) {
          const x = padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : cw / 2);
          const y = padT + ch - ((yXf(v) - yLo) / (yHi - yLo)) * ch;
          if (!down) { ctx.moveTo(x, y); down = true; } else ctx.lineTo(x, y);
        } else {
          down = false;
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (this.districtIdx >= 0 && this._multiSeries && this._multiSeries.length) {
      drawCurve(this._natMean, "#525C6C", 1.5, true);
      this._multiSeries.forEach((s, k) => {
        drawCurve(s.vals, MULTI_PALETTE[k % MULTI_PALETTE.length], 2.0, false, s.stat);
      });
    } else if (isReserveDual) {
      drawCurve(this._natMedian, "#5B7C99", 1.5, true);
      drawCurve(this._natMean, "#27313D", 1.8, false);
      // Right Y-axis: National Total Economic Mineral Reserves (linear USD 2007, scoped to [rStart, rEnd])
      let rLo = Infinity, rHi = -Infinity;
      for (let t = rStart; t <= rEnd; t++) {
        const rv = this._natTotal[t];
        if (Number.isFinite(rv)) {
          if (rv < rLo) rLo = rv;
          if (rv > rHi) rHi = rv;
        }
      }
      if (!Number.isFinite(rLo)) { rLo = 0; rHi = 1; }
      if (rHi <= rLo) rHi = rLo + 1;
      ctx.save();
      ctx.strokeStyle = "#C8102E";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      let rDown = false;
      for (let t = rStart; t <= rEnd; t++) {
        const rv = this._natTotal[t];
        if (Number.isFinite(rv)) {
          const x = padL + (rEnd > rStart ? ((t - rStart) / spanN) * cw : cw / 2);
          const y = padT + ch - ((rv - rLo) / (rHi - rLo)) * ch;
          if (!rDown) { ctx.moveTo(x, y); rDown = true; } else ctx.lineTo(x, y);
        } else { rDown = false; }
      }
      ctx.stroke();
      ctx.fillStyle = "#C8102E";
      ctx.font = "10px monospace";
      ctx.textAlign = "left";
      ctx.fillText(formatNumber(rHi, this.lang), w - padR + 4, padT + 8);
      ctx.fillText(formatNumber(rLo, this.lang), w - padR + 4, padT + ch);
      ctx.restore();
    } else if (this._isAdditiveDefault) {
      drawCurve(this._natTotal, "#27313D", 2.0, false);
    } else {
      drawCurve(this._natMedian, "#5B7C99", 1.5, true);
      drawCurve(this._natMean, "#27313D", 2.0, false);
    }

    // Y-axis ticks (always show exact raw values even when curve is log-compressed) & X-axis endpoints
    ctx.fillStyle = "#525C6C";
    ctx.font = "10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(formatNumber(yHiRaw, this.lang), padL - 4, padT + 8);
    ctx.fillText(formatNumber(yLoRaw, this.lang), padL - 4, padT + ch);
    ctx.textAlign = "left";
    ctx.fillText(this.payload.periods[rStart], padL, h - 5);
    ctx.textAlign = "right";
    ctx.fillText(this.payload.periods[rEnd], w - padR, h - 5);

    // Synchronized red playhead (clamped to [rStart, rEnd])
    const clampedIdx = Math.min(Math.max(activeIdx, rStart), rEnd);
    const px = padL + (rEnd > rStart ? ((clampedIdx - rStart) / spanN) * cw : cw / 2);
    ctx.strokeStyle = "#C8102E";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + ch);
    ctx.stroke();

    const dotVal = (this.districtIdx >= 0 && this._seriesVals)
      ? ((this._seriesStat[activeIdx] === 0 || this._seriesStat[activeIdx] === 1) ? this._seriesVals[activeIdx] : NaN)
      : (isReserveDual ? this._natMean[activeIdx] : (this._isAdditiveDefault ? this._natTotal[activeIdx] : this._natMean[activeIdx]));
    if (Number.isFinite(dotVal)) {
      const py = padT + ch - ((yXf(dotVal) - yLo) / (yHi - yLo)) * ch;
      ctx.fillStyle = "#C8102E";
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  downloadCsv() {
    if (!this.payload) return;
    const vid = this.payload.variableId;
    const rStart = this.rangeStart;
    const rEnd = this.rangeEnd;
    const isWindowed = rStart > 0 || rEnd < this.payload.nPeriods - 1;
    const rangeTag = isWindowed ? `_${this.payload.periods[rStart]}_${this.payload.periods[rEnd]}` : "";
    let rows, fname;
    if (this.districtIdx >= 0 && this._seriesVals) {
      const d = this.districtInfo;
      rows = ["ubigeo_1993,department,province,district,variable_id,period,district_value,national_active_mean,national_active_median,statistical_status_code,methodological_regime_code"];
      for (let t = rStart; t <= rEnd; t++) {
        const st = this._seriesStat[t];
        const v = (st === 0 || st === 1) && Number.isFinite(this._seriesVals[t]) ? this._seriesVals[t] : "";
        const nm = Number.isFinite(this._natMean[t]) ? this._natMean[t] : "";
        const nmd = Number.isFinite(this._natMedian[t]) ? this._natMedian[t] : "";
        rows.push(`${d.u},"${d.dep}","${d.prov}","${d.dist}",${vid},${this.payload.periods[t]},${v},${nm},${nmd},${st},${this.payload.regimeCodes[t]}`);
      }
      fname = `PMO_${d.u}_vs_National_${vid}${rangeTag}.csv`;
    } else {
      rows = ["scope,variable_id,period,national_active_mean,national_active_median,active_districts_count,methodological_regime_code"];
      for (let t = rStart; t <= rEnd; t++) {
        const nm = Number.isFinite(this._natMean[t]) ? this._natMean[t] : "";
        const nmd = Number.isFinite(this._natMedian[t]) ? this._natMedian[t] : "";
        rows.push(`PERU_NATIONAL_ACTIVE,${vid},${this.payload.periods[t]},${nm},${nmd},${this._natActiveCount[t]},${this.payload.regimeCodes[t]}`);
      }
      fname = `PMO_National_Benchmark_${vid}${rangeTag}.csv`;
    }
    const blob = new Blob([rows.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
