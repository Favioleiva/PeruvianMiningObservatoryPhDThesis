/**
 * Peruvian Mining Observatory — Main Application Coordinator.
 * Single-map 1,793 Canvas engine + B3 default + 298 hierarchical indicators +
 * High-Performance Temporal Playback (ROADMAP §3.4) + Bilingual ES/EN Metadata.
 */

import { I18N, APA_CITATION_PLAIN } from "./i18n.js?v=20";
import { ObservatoryDataLoader } from "./dataLoader.js?v=4";
import { MapCanvasEngine, RAMP_CSS_GRADIENT, getStructuralFloorCutoff } from "./mapEngine.js?v=11";
import { TemporalPlaybackEngine } from "./playbackEngine.js?v=7";
import { DistrictDrawer, formatNumber } from "./districtDrawer.js?v=13";
import { AnalyticsPanel, MULTI_PALETTE } from "./analyticsPanel.js?v=17";
import { ReferencePriceModal, populateDownloadsModal } from "./priceTableModal.js?v=10";
import { exportMapPng } from "./exportPng.js?v=7";

const DEFAULT_INDICATOR = "IND_B3_001";
const CURATED_RESERVE_UI_IDS = new Set([
  "RES_SIG_013_RESERVE_END",
  "RES_SIG_015_RESERVE_SHARE_END",
]);

const CURATED_CAPITAL_UI_IDS = new Set([
  "CAP_PIM_031_CAPITAL_PHYSICAL_USD_REAL2007",
  "CAP_PIM_032_CAPITAL_EXPLORATION_USD_REAL2007",
  "CAP_PIM_033_CAPITAL_TOTAL_USD_REAL2007",
  "CAP_PIM_034_DEPRECIATION_PHYSICAL_USD_REAL2007",
  "CAP_PIM_035_DEPRECIATION_EXPLORATION_USD_REAL2007",
  "CAP_PIM_036_DEPRECIATION_TOTAL_USD_REAL2007",
]);

const CURATED_MINEM_EMP_UI_IDS = new Set([
  // Core MINEM monthly employment: Total, Metallic, Non-Metallic + Workers/Staff by Male, Female, National, Foreign (15 series)
  "EMP_MINEM_001_MINING_EMPLOYMENT_TOTAL",
  "EMP_MINEM_002_MINING_EMPLOYMENT_METALLIC",
  "EMP_MINEM_003_MINING_EMPLOYMENT_NONMETALLIC",
  "EMP_MINEM_034_WORKERS_TOTAL_TOTAL",
  "EMP_MINEM_016_WORKERS_MALE_TOTAL_TOTAL",
  "EMP_MINEM_031_WORKERS_FEMALE_TOTAL_TOTAL",
  "EMP_MINEM_010_WORKERS_MALE_NATIONAL_TOTAL",
  "EMP_MINEM_025_WORKERS_FEMALE_NATIONAL_TOTAL",
  "EMP_MINEM_013_WORKERS_MALE_FOREIGN_TOTAL",
  "EMP_MINEM_028_WORKERS_FEMALE_FOREIGN_TOTAL",
  "EMP_MINEM_067_STAFF_TOTAL_TOTAL",
  "EMP_MINEM_049_STAFF_MALE_TOTAL_TOTAL",
  "EMP_MINEM_064_STAFF_FEMALE_TOTAL_TOTAL",
  "EMP_MINEM_043_STAFF_MALE_NATIONAL_TOTAL",
  "EMP_MINEM_058_STAFF_FEMALE_NATIONAL_TOTAL",
  "EMP_MINEM_046_STAFF_MALE_FOREIGN_TOTAL",
  "EMP_MINEM_061_STAFF_FEMALE_FOREIGN_TOTAL",
]);

const EXCLUDED_WORKING_UI_IDS = new Set([
  // INEI Census working/QA flags & CIIU uranium/thorium noise (preserved in Parquet)
  "EMP_INEI_008_MINING_EAP_EMPLOYEES_URANIUM_THORIUM",
  "EMP_INEI_012_MINING_EAP_SELF_EMPLOYED_URANIUM_THORIUM",
  "EMP_INEI_016_OBSERVED_IN_SOURCE_CENSUS",
  "EMP_INEI_017_SOURCE_DISTRICT_COUNT",
  "EMP_INEI_018_GEOGRAPHY_HARMONIZED",
  "EMP_INEI_019_COMPONENTS_MATCH_TOTAL",
  "EMP_INEI_020_SOURCE_YEAR_SPECIFIC_DEFINITION",
  "EMP_INEI_021_VARIABLES_PRESENT_IN_SOURCE",
  "EMP_INEI_022_DENOMINATOR_AVAILABLE",
  // MINEM Employment working/reconciliation/QA columns (preserved in Parquet)
  "EMP_MINEM_070_PERSONNEL_REPORTED_TOTAL",
  "EMP_MINEM_071_PERSONNEL_REPORTED_METALLIC",
  "EMP_MINEM_072_PERSONNEL_REPORTED_NONMETALLIC",
  "EMP_MINEM_073_PERSONNEL_REPORTED_CORRECTED_TOTAL",
  "EMP_MINEM_074_PERSONNEL_REPORTED_CORRECTED_METALLIC",
  "EMP_MINEM_075_PERSONNEL_REPORTED_CORRECTED_NONMETALLIC",
  "EMP_MINEM_076_SOURCE_RECORD_COUNT",
  "EMP_MINEM_077_SOURCE_RECORD_COUNT_METALLIC",
  "EMP_MINEM_078_SOURCE_RECORD_COUNT_NONMETALLIC",
  "EMP_MINEM_079_BREAKDOWN_MATCHES_TOTAL",
  // Investment working/audit/Prompt01 columns (preserved in Parquet)
  "INV_MINEM_021_EXCHANGE_RATE_PEN_PER_USD_AVG",
  "INV_MINEM_022_INVESTMENT_PRICE_INDEX_2007",
  "INV_MINEM_023_N_SOURCE_RECORDS",
  "INV_MINEM_025_REAL_VALUES_AVAILABLE",
  "INV_MINEM_026_N_OPERATORS",
  "INV_MINEM_027_N_MINING_UNITS",
  "INV_MINEM_028_N_CAPEX_RECORDS",
  "INV_MINEM_029_OBSERVED_IN_PROMPT01",
  "INV_MINEM_030_OBSERVED_IN_NEW_MINEM",
  "INV_MINEM_031_REVISED_FROM_PROMPT01",
  "INV_MINEM_032_PROMPT01_INV_USD_NOM",
  "INV_MINEM_033_PROMPT01_MINUS_NEW_USD_NOM",
]);

const RESERVE_UI_OVERRIDES = {
  RES_SIG_013_RESERVE_END: {
    name_en: "Remaining Economic Mineral Reserves (2007 USD)",
    name_es: "Reservas Minerales Económicas Remanentes (USD 2007)",
    conceptual_definition_en: "Model-estimated remaining economic value of district mineral reserves at month-end, defined as estimated initial economic endowment (R0) minus cumulative extraction to date (strictly monotonically declining).",
    conceptual_definition_es: "Valor económico remanente estimado por modelo de las reservas minerales del distrito al cierre de cada mes, definido como la dotación económica inicial estimada (R0) menos la extracción acumulada hasta la fecha (estrictamente decreciente).",
    operational_methodology_en: "Estimated via a district-level sigmoidal (Weibull) extraction lifecycle model fitted to monthly constant-2007 USD mining production (GVP2007_PhD): R_t = R_0 - sum_{s<=t} P_s, where R_0 is the observed-plus-100-year finite-horizon economic endowment. Strictly separates the historical observed period (1993–2025) from the 100-year forward projection (2026–2125) and excludes unidentified districts. All 19 underlying model columns remain intact in the downloadable Float64 Parquet.",
    operational_methodology_es: "Estimado mediante un modelo sigmoidal (Weibull) del ciclo de vida extractivo a nivel distrital ajustado sobre la producción minera mensual en USD constantes de 2007 (GVP2007_PhD): R_t = R_0 - suma_{s<=t} P_s, donde R_0 es la dotación económica estimada (observada + proyección a 100 años). Separa explícitamente el período histórico observado (1993–2025) de la proyección a 100 años (2026–2125) y excluye distritos no identificados. Las 19 columnas originales del modelo permanecen íntegras en el Parquet descargable Float64.",
    methodological_limitations_en: "* Exploratory/speculative model-estimated economic reserves derived from historical extraction trajectories — NOT certified geological reserves and NOT included as such in the doctoral dissertation (Leiva, 2026). Unidentified districts are explicitly masked rather than imputed.",
    methodological_limitations_es: "* Reservas económicas estimadas por modelo con carácter exploratorio/especulativo a partir de trayectorias históricas de extracción — NO son reservas geológicas certificadas y NO fueron incluidas como tales en la tesis doctoral (Leiva, 2026). Los distritos no identificados se muestran enmascarados sin imputación artificial.",
  },
  RES_SIG_015_RESERVE_SHARE_END: {
    name_en: "Remaining Reserve Share (% of Initial Endowment R0)",
    name_es: "Proporción de Reservas Remanentes (% de Dotación Inicial R0)",
    conceptual_definition_en: "Proportion of each district's model-estimated initial economic mineral endowment (R0) still remaining at month-end (declining monotonically from 1.0 toward 0.0).",
    conceptual_definition_es: "Proporción de la dotación económica minera inicial estimada (R0) de cada distrito que permanece disponible al cierre del mes (decrece monotónicamente de 1.0 hacia 0.0).",
    operational_methodology_en: "Computed as reserve_end / R0_obs_plus_100y from the district-level Weibull sigmoidal extraction lifecycle model (Leiva, 2026), allowing direct cross-district comparison of relative depletion regardless of district size. Separates observed history (1993–2025) from forward 100-year projection (2026–2125).",
    operational_methodology_es: "Calculada como reserve_end / R0_obs_plus_100y a partir del modelo sigmoidal Weibull del ciclo de vida extractivo distrital (Leiva, 2026), permitiendo comparar directamente el grado relativo de agotamiento entre distritos de distinto tamaño. Separa el período observado (1993–2025) de la proyección a 100 años (2026–2125).",
    methodological_limitations_en: "* Exploratory/speculative model-estimated economic indicator (not certified geological reserves and not included as such in Leiva, 2026); depends on Weibull lifecycle identification.",
    methodological_limitations_es: "* Indicador económico estimado por modelo con carácter exploratorio/especulativo (no reservas geológicas certificadas ni incluido como tal en Leiva, 2026); depende de la identificación del ciclo de vida Weibull.",
  },
};

class ObservatoryApp {
  constructor() {
    this.lang = "en";
    this.loader = new ObservatoryDataLoader();
    this.selectableVars = [];
    this.currentVarId = DEFAULT_INDICATOR;
    this.currentPayload = null;
    this.selectedIndices = []; // Multi-selection (up to 10 districts)
    this.geoDept = "";
    this.geoProv = "";
    this.geoMask = null;
    this._lastAnalyticsTs = 0;

    this.map = new MapCanvasEngine(
      document.getElementById("map-canvas"),
      document.getElementById("map-container"),
      (idx, sx, sy) => this._handleHover(idx, sx, sy),
      (idx, isMulti) => this._handleSelectDistrict(idx, isMulti, false)
    );

    this.drawer = new DistrictDrawer(
      (periodIdx) => this.playback.jumpTo(periodIdx),
      () => {
        this.selectedIndices = [];
        this.map.setSelected(-1, []);
        this._renderSelectedChips();
        if (this.currentPayload) {
          this.analytics.update(this.playback.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
        }
      }
    );

    this.analytics = new AnalyticsPanel({
      onSelectDistrict: (idx, shouldCenter, peakPeriodIdx = -1) => {
        if (peakPeriodIdx >= 0) {
          this.playback.jumpTo(peakPeriodIdx);
        }
        this._handleSelectDistrict(idx, false, shouldCenter);
      },
      onJumpPeriod: (periodIdx) => this.playback.jumpTo(periodIdx),
    });

    this.playback = new TemporalPlaybackEngine(
      (periodIdx) => this._renderTemporalFrame(periodIdx),
      (state) => this._syncPlaybackUI(state)
    );

    this.priceModal = new ReferencePriceModal();
    this._bindUI();
  }

  async init() {
    this._setLoading(true, I18N[this.lang].loading_geom);
    await this.loader.loadCore();

    this.selectableVars = this.loader.dictionary.variables
      .filter((v) => {
        if (v.ui_role !== "SELECTABLE_MAP_INDICATOR" || !this.loader.manifest.indicators[v.variable_id]) return false;
        // Curate UI to substantive scientific indicators (all raw/QA/working columns remain intact in Parquet downloads)
        if (v.ui_family_en === "Economic Mineral Reserves" && !CURATED_RESERVE_UI_IDS.has(v.variable_id)) return false;
        if (v.ui_family_en === "Physical Capital Stock" && !CURATED_CAPITAL_UI_IDS.has(v.variable_id)) return false;
        if (v.variable_id.startsWith("EMP_MINEM_") && !CURATED_MINEM_EMP_UI_IDS.has(v.variable_id)) return false;
        if (EXCLUDED_WORKING_UI_IDS.has(v.variable_id)) return false;
        return true;
      })
      .map((v) => (RESERVE_UI_OVERRIDES[v.variable_id] ? Object.assign(v, RESERVE_UI_OVERRIDES[v.variable_id]) : v));

    this.map.initGeometry(this.loader.geometry);
    document.getElementById("legend-ramp").style.background = RAMP_CSS_GRADIENT;
    populateDownloadsModal();

    this._populateGeoFilters();
    this._applyLanguage();
    this._populateHierarchy(DEFAULT_INDICATOR);
    await this.selectIndicator(DEFAULT_INDICATOR);
    this._setLoading(false);

    // Expose read-only inspection & test hook for automated real-browser verification
    window.__PMO__ = {
      app: this,
      loader: this.loader,
      map: this.map,
      playback: this.playback,
      drawer: this.drawer,
      analytics: this.analytics,
      getSelectableCount: () => this.selectableVars.length,
    };
  }

  async selectIndicator(variableId) {
    // §3.4 Requirement 8: immediately cancel active playback on indicator switch
    this.playback.cancel();

    this._setLoading(true, I18N[this.lang].loading_ind);
    this.currentVarId = variableId;
    const payload = await this.loader.loadIndicator(variableId);
    this.currentPayload = payload;

    this.map.setIndicator(payload);
    this.analytics.setIndicator(payload, this.loader.varById.get(variableId), this.loader.districts);
    this._updateMetadataCard();
    this._updateLegend();
    this._buildRegimeTrack(payload.regimeCodes);

    // Default time window: for Mining Production (Physical & Monetary), default to consolidated
    // full-year administrative window 1994-01 to 2024-12 (1993 & Q1 2025 remain accessible via Full / From-To).
    const varMeta = this.loader.varById.get(variableId);
    const isProdFam = varMeta && (
      varMeta.ui_family_en === "Physical Mining Production" ||
      varMeta.ui_family_en === "Monetary Mining Production"
    );
    let winStart = 0;
    let winEnd = Math.max(0, payload.nPeriods - 1);
    if (isProdFam) {
      const i1994 = payload.periods.indexOf("1994-01");
      const i2024 = payload.periods.indexOf("2024-12");
      if (i1994 >= 0) winStart = i1994;
      if (i2024 >= winStart) winEnd = i2024;
    }

    // Default start period: latest canonical thesis month for B3 (2024-12), or window end
    let startIdx = winEnd;
    if (variableId === "IND_B3_001") {
      const idx2024 = payload.periods.indexOf("2024-12");
      if (idx2024 >= 0) startIdx = idx2024;
    }

    const slider = document.getElementById("time-slider");
    slider.min = String(winStart);
    slider.max = String(winEnd);
    slider.value = String(startIdx);
    document.getElementById("slider-min-label").textContent = payload.periods[winStart] || "—";
    document.getElementById("slider-max-label").textContent = payload.periods[winEnd] || "—";
    this._buildRegimeTrack(payload.regimeCodes.slice(winStart, winEnd + 1));

    // Populate [From, To] window selectors for this indicator
    this._populateTimeRangeSelectors(payload.periods, winStart, winEnd);

    this.playback.configure(payload.nPeriods, startIdx);
    if (winStart > 0 || winEnd < payload.nPeriods - 1) {
      this.playback.setRange(winStart, winEnd);
      this.analytics.setTimeRange(winStart, winEnd);
    }
    this.drawer.setIndicator(payload, varMeta, startIdx, this.lang, I18N[this.lang]);
    if (winStart > 0 || winEnd < payload.nPeriods - 1) {
      this.drawer.setTimeRange(winStart, winEnd, startIdx);
    }
    this._renderTemporalFrame(startIdx);

    this._syncHierarchyDropdowns(variableId);
    this._setLoading(false);
  }

  _populateTimeRangeSelectors(periods, rStart, rEnd) {
    const fromSel = document.getElementById("range-from");
    const toSel = document.getElementById("range-to");
    if (!fromSel || !toSel) return;
    const opts = periods.map((p, i) => `<option value="${i}">${p}</option>`).join("");
    fromSel.innerHTML = opts;
    toSel.innerHTML = opts;
    fromSel.value = String(rStart);
    toSel.value = String(rEnd);
  }

  setTimeWindow(startIdx, endIdx) {
    if (!this.currentPayload) return;
    const maxI = this.currentPayload.nPeriods - 1;
    let s = Math.min(Math.max(0, startIdx | 0), maxI);
    let e = Math.min(Math.max(0, endIdx | 0), maxI);
    if (s > e) e = s;

    const fromSel = document.getElementById("range-from");
    const toSel = document.getElementById("range-to");
    if (fromSel) fromSel.value = String(s);
    if (toSel) toSel.value = String(e);

    // Option A: map color scale stays fixed on full panel; playback, slider, charts, KPIs, CSV & rankings scope to [s, e]
    this.playback.setRange(s, e);
    const activeIdx = this.playback.currentIndex;

    const slider = document.getElementById("time-slider");
    slider.min = String(s);
    slider.max = String(e);
    slider.value = String(activeIdx);
    document.getElementById("slider-min-label").textContent = this.currentPayload.periods[s] || "—";
    document.getElementById("slider-max-label").textContent = this.currentPayload.periods[e] || "—";
    this._buildRegimeTrack(this.currentPayload.regimeCodes.slice(s, e + 1));

    this.analytics.setTimeRange(s, e);
    this.drawer.setTimeRange(s, e, activeIdx);
    this._renderTemporalFrame(activeIdx);
  }

  _renderTemporalFrame(periodIdx) {
    if (!this.currentPayload) return 0;
    const renderMs = this.map.setPeriod(periodIdx);

    // Lightweight DOM updates ONLY (period text, slider value, regime badge, drawer playhead)
    const pStr = this.currentPayload.periods[periodIdx] || "—";
    const reg = this.currentPayload.regimeCodes[periodIdx] ?? 0;
    document.getElementById("current-period-label").textContent = pStr;
    const regEl = document.getElementById("current-regime-badge");
    regEl.textContent = I18N[this.lang].regime_labels[reg] || "—";
    regEl.className = `regime-badge regime-${reg}`;

    const slider = document.getElementById("time-slider");
    if (Number(slider.value) !== periodIdx) slider.value = String(periodIdx);

    if (this.drawer.isOpen()) {
      this.drawer.updatePeriod(periodIdx);
    }

    // Throttle heavy DOM ranking updates to ~5 Hz during active high-speed playback
    // so the 20 obs/s Canvas movie stays <1 ms/frame; always update immediately when paused/scrubbed.
    const now = performance.now();
    if (!this.playback.playing || now - this._lastAnalyticsTs > 180) {
      this._lastAnalyticsTs = now;
      this.analytics.update(periodIdx, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
    }
    return renderMs;
  }

  _syncPlaybackUI(state) {
    const playBtn = document.getElementById("btn-pb-play");
    playBtn.textContent = state.playing ? "⏸" : "▶";
    playBtn.setAttribute("aria-pressed", String(state.playing));
    document.getElementById("btn-pb-loop").setAttribute("aria-pressed", String(state.loop));
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === state.speedObsPerSec));
    });
    // Ensure exact ranking sync immediately upon pause
    if (!state.playing && this.currentPayload) {
      this.analytics.update(state.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
    }
  }

  _handleHover(idx, sx, sy) {
    const tip = document.getElementById("map-tooltip");
    if (idx < 0 || !this.currentPayload) {
      tip.classList.add("hidden");
      return;
    }
    const d = this.loader.districts[idx];
    const pIdx = this.playback.currentIndex;
    const off = pIdx * this.currentPayload.nDistricts + idx;
    const st = this.currentPayload.status[off];
    const v = this.currentPayload.values[off];
    const floorCut = getStructuralFloorCutoff(this.currentPayload);
    const atFloor = floorCut !== null && st === 0 && Number.isFinite(v) && v <= floorCut;
    const valText = atFloor
      ? `${I18N[this.lang].no_mining_floor_badge} (${formatNumber(v, this.lang)})`
      : ((st === 0 || st === 1) && Number.isFinite(v)
        ? formatNumber(v, this.lang)
        : I18N[this.lang].status_labels[st]);

    tip.innerHTML = `<strong>${d.dist}</strong> (${d.u})<br/>${d.dep} · ${d.prov}<br/><span style="font-family:monospace">${valText}</span>`;
    tip.style.left = `${Math.min(sx + 14, this.map.container.clientWidth - 230)}px`;
    tip.style.top = `${Math.max(10, sy - 14)}px`;
    tip.classList.remove("hidden");
  }

  _handleSelectDistrict(idx, isMulti = false, shouldCenter = false) {
    if (idx < 0 || !this.currentPayload) return;
    if (isMulti) {
      const pos = this.selectedIndices.indexOf(idx);
      if (pos >= 0) {
        this.selectedIndices.splice(pos, 1);
      } else {
        if (this.selectedIndices.length >= 10) this.selectedIndices.shift();
        this.selectedIndices.push(idx);
      }
    } else {
      if (!this.selectedIndices.includes(idx)) {
        if (this.selectedIndices.length >= 10) this.selectedIndices.shift();
        this.selectedIndices.push(idx);
      } else {
        // Move to primary (last) slot
        this.selectedIndices = this.selectedIndices.filter((x) => x !== idx);
        this.selectedIndices.push(idx);
      }
    }

    const primary = this.selectedIndices.length ? this.selectedIndices[this.selectedIndices.length - 1] : -1;
    this.map.setSelected(primary, this.selectedIndices);
    const hasSel = primary >= 0;
    const fBtn = document.getElementById("btn-map-focus");
    const cBtn = document.getElementById("btn-map-clean");
    if (fBtn) fBtn.disabled = !hasSel;
    if (cBtn) cBtn.disabled = !hasSel;
    if (shouldCenter && primary >= 0) {
      this.map.focusDistrict(primary);
    }
    this._renderSelectedChips();

    if (primary >= 0) {
      this.drawer.open(
        primary,
        this.loader.districts[primary],
        this.currentPayload,
        this.loader.varById.get(this.currentVarId),
        this.playback.currentIndex,
        this.lang,
        I18N[this.lang],
        this.selectedIndices,
        this.loader.districts
      );
    } else {
      this.drawer.showNational(this.playback.currentIndex);
    }
    this.analytics.update(this.playback.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
  }

  _populateGeoFilters() {
    const deptSel = document.getElementById("select-dept");
    const depts = [...new Set(this.loader.districts.map((d) => d.dep))].sort();
    const allLabel = I18N[this.lang].all_depts;
    deptSel.innerHTML = `<option value="">${allLabel}</option>` + depts.map((d) => `<option value="${d}">${d}</option>`).join("");
    deptSel.value = this.geoDept;
    this._populateProvFilter();
  }

  _populateProvFilter() {
    const provSel = document.getElementById("select-prov");
    const allProv = I18N[this.lang].all_provs;
    const provs = [...new Set(
      this.loader.districts.filter((d) => !this.geoDept || d.dep === this.geoDept).map((d) => d.prov)
    )].sort();
    provSel.innerHTML = `<option value="">${allProv}</option>` + provs.map((p) => `<option value="${p}">${p}</option>`).join("");
    if (provs.includes(this.geoProv)) provSel.value = this.geoProv;
    else { this.geoProv = ""; provSel.value = ""; }
    this._rebuildGeoMask();
  }

  _rebuildGeoMask() {
    if (!this.geoDept && !this.geoProv) {
      this.geoMask = null;
    } else {
      const m = new Uint8Array(this.loader.districts.length);
      for (let i = 0; i < this.loader.districts.length; i++) {
        const d = this.loader.districts[i];
        if ((!this.geoDept || d.dep === this.geoDept) && (!this.geoProv || d.prov === this.geoProv)) {
          m[i] = 1;
        }
      }
      this.geoMask = m;
    }
    if (this.currentPayload) {
      this.analytics.update(this.playback.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
    }
  }

  _renderSelectedChips() {
    const box = document.getElementById("selected-chips");
    box.innerHTML = "";
    this.selectedIndices.forEach((dIdx, k) => {
      const d = this.loader.districts[dIdx];
      const chip = document.createElement("span");
      chip.className = "dist-chip";
      const color = MULTI_PALETTE[k % MULTI_PALETTE.length];
      chip.innerHTML = `<i class="dist-chip-dot" style="background:${color}"></i><span>${d.dist}</span><button type="button" aria-label="Remove ${d.dist}">×</button>`;
      chip.querySelector("button").addEventListener("click", () => {
        this.selectedIndices = this.selectedIndices.filter((x) => x !== dIdx);
        const primary = this.selectedIndices.length ? this.selectedIndices[this.selectedIndices.length - 1] : -1;
        this.map.setSelected(primary, this.selectedIndices);
        this._renderSelectedChips();
        if (primary >= 0) {
          this.drawer.open(primary, this.loader.districts[primary], this.currentPayload, this.loader.varById.get(this.currentVarId), this.playback.currentIndex, this.lang, I18N[this.lang], this.selectedIndices, this.loader.districts);
        } else {
          this.drawer.showNational(this.playback.currentIndex);
        }
        this.analytics.update(this.playback.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
      });
      box.appendChild(chip);
    });
  }

  _populateHierarchy(targetVarId) {
    const famSel = document.getElementById("select-family");
    const famKey = this.lang === "es" ? "ui_family_es" : "ui_family_en";
    const isResFam = (f) => f === "Economic Mineral Reserves" || f === "Reservas Minerales Económicas";
    const rawFams = [...new Set(this.selectableVars.map((v) => v[famKey]))];
    const families = [...rawFams.filter((f) => !isResFam(f)), ...rawFams.filter(isResFam)];
    famSel.innerHTML = families
      .map((f) => `<option value="${f}">${isResFam(f) ? `${f} *` : f}</option>`)
      .join("");
    this._syncHierarchyDropdowns(targetVarId);
  }

  _parseMineralProcess(v) {
    const raw = String(v.mineral_product_process_subtype || "");
    const sep = raw.includes("|") ? "|" : (raw.includes("::") ? "::" : "—");
    const parts = raw.split(sep).map((s) => s.trim()).filter(Boolean);
    const mineral = parts[0] || v.name_en;
    const process = parts.slice(1).join(" · ") || "Generic / Unspecified";
    return { mineral, process };
  }

  _syncHierarchyDropdowns(targetVarId) {
    const famKey = this.lang === "es" ? "ui_family_es" : "ui_family_en";
    const catKey = this.lang === "es" ? "ui_category_es" : "ui_category_en";
    const nameKey = this.lang === "es" ? "name_es" : "name_en";
    const target = this.loader.varById.get(targetVarId) || this.selectableVars[0];

    const famSel = document.getElementById("select-family");
    const catSel = document.getElementById("select-category");
    const indSel = document.getElementById("select-indicator");
    const prodGroup = document.getElementById("prod-filter-group");
    const genGroup = document.getElementById("generic-indicator-group");

    famSel.value = target[famKey];
    const catOrder = [
      "All Mining (Aggregate)", "Toda la Minería (Agregado)",
      "Metallic", "Metálica",
      "Non-Metallic", "No Metálica",
      "Coal", "Carbón",
    ];
    const catRank = (c) => { const i = catOrder.indexOf(c); return i >= 0 ? i : 999; };
    const cats = [...new Set(this.selectableVars.filter((v) => v[famKey] === target[famKey]).map((v) => v[catKey]))]
      .sort((a, b) => (catRank(a) - catRank(b)) || a.localeCompare(b));
    catSel.innerHTML = cats.map((c) => `<option value="${c}">${c}</option>`).join("");
    catSel.value = target[catKey];

    const inds = this.selectableVars.filter((v) => v[famKey] === target[famKey] && v[catKey] === target[catKey]);
    indSel.innerHTML = inds.map((v) => `<option value="${v.variable_id}">${v[nameKey]}</option>`).join("");
    indSel.value = target.variable_id;

    // Context-sensitive Mineral/Product -> Stage/Phase cascading filters for BOTH Monetary & Physical Production
    const useCascade = target.ui_family_en === "Physical Mining Production" || target.ui_family_en === "Monetary Mining Production";
    if (useCascade) {
      prodGroup.classList.remove("hidden");
      genGroup.classList.add("hidden");
      const minSel = document.getElementById("select-mineral");
      const procSel = document.getElementById("select-process");
      const parsed = inds.map((v) => {
        const mp = this._parseMineralProcess(v);
        const stLabel = this.lang === "es" ? (v.stage_es || mp.process) : (v.stage_en || mp.process);
        return { v, mineral: mp.mineral, stageLabel: stLabel };
      });
      const targetMP = this._parseMineralProcess(target);
      const isAllMin = (m) => m.startsWith("All ");
      const minerals = [...new Set(parsed.map((x) => x.mineral))]
        .sort((a, b) => (isAllMin(a) ? -1 : isAllMin(b) ? 1 : a.localeCompare(b)));
      minSel.innerHTML = minerals.map((m) => `<option value="${m}">${m}</option>`).join("");
      minSel.value = targetMP.mineral;

      const stOrder = [
        "All Stages (Total)", "Todas las Etapas (Total)",
        "Concentration", "Concentración",
        "Smelting", "Fundición",
        "Refining", "Refinación",
        "Extraction / Direct", "Extracción / Directo",
      ];
      const stRank = (s) => { const i = stOrder.indexOf(s); return i >= 0 ? i : 999; };
      const procs = parsed
        .filter((x) => x.mineral === targetMP.mineral)
        .sort((a, b) => (stRank(a.stageLabel) - stRank(b.stageLabel)) || a.stageLabel.localeCompare(b.stageLabel));
      procSel.innerHTML = procs.map((x) => `<option value="${x.v.variable_id}">${x.stageLabel}</option>`).join("");
      procSel.value = target.variable_id;
    } else {
      prodGroup.classList.add("hidden");
      genGroup.classList.remove("hidden");
    }
  }

  _updateMetadataCard() {
    const v = this.loader.varById.get(this.currentVarId);
    if (!v) return;
    const isEs = this.lang === "es";
    document.getElementById("meta-name").textContent = isEs ? v.name_es : v.name_en;
    document.getElementById("meta-nature-badge").textContent = I18N[this.lang].nature_labels[v.variable_nature] || v.variable_nature;
    document.getElementById("meta-definition").textContent = isEs ? v.conceptual_definition_es : v.conceptual_definition_en;
    document.getElementById("meta-unit").textContent = isEs ? v.unit_es : v.unit_en;
    document.getElementById("meta-coverage").textContent = `${v.first_observation} – ${v.last_observation} (${v.n_periods})`;
    document.getElementById("meta-districts").textContent = `${v.n_districts_with_data} / 1,793`;
    document.getElementById("meta-source").textContent = v.original_source;
    document.getElementById("meta-method").textContent = isEs ? v.operational_methodology_es : v.operational_methodology_en;
    document.getElementById("meta-agg").textContent = `${v.temporal_aggregation_rule} | ${v.spatial_aggregation_rule}`;
    document.getElementById("meta-limits").textContent = isEs ? v.methodological_limitations_es : v.methodological_limitations_en;
    document.getElementById("meta-ref").textContent = String(v.bibliographic_or_institutional_ref || "").replace(/Leiva\s+C[aá]rdenas/gi, "Leiva");
  }

  _updateLegend() {
    const v = this.loader.varById.get(this.currentVarId);
    const p = this.currentPayload;
    if (!v || !p) return;
    document.getElementById("legend-title").textContent = this.lang === "es" ? v.name_es : v.name_en;
    const isFloorInd = this.map.floorCutoff !== null;
    const zeroLabelEl = document.querySelector("#legend-states [data-i18n='st_zero']");
    if (zeroLabelEl) {
      zeroLabelEl.textContent = isFloorInd ? I18N[this.lang].st_no_mining_floor : I18N[this.lang].st_zero;
    }
    const lo = this.map.activeMinVal;
    const mid = this.map.activeMeanVal;
    const hi = this.map.activeMaxVal;
    document.getElementById("legend-ticks").innerHTML =
      `<span>${formatNumber(lo, this.lang)}</span><span title="Panel Mean">${formatNumber(mid, this.lang)}</span><span>${formatNumber(hi, this.lang)}</span>`;
  }

  _buildRegimeTrack(regimeCodes) {
    const track = document.getElementById("slider-regime-track");
    const n = regimeCodes.length;
    if (!n) { track.innerHTML = ""; return; }
    // Group contiguous regime runs
    const runs = [];
    let cur = regimeCodes[0], cnt = 1;
    for (let i = 1; i < n; i++) {
      if (regimeCodes[i] === cur) cnt++;
      else { runs.push([cur, cnt]); cur = regimeCodes[i]; cnt = 1; }
    }
    runs.push([cur, cnt]);
    const colors = { 0: "#CBD5E1", 1: "#FCD34D", 2: "#FCD34D", 3: "#C4B5FD" };
    track.innerHTML = runs
      .map(([r, c]) => `<span style="width:${(c / n) * 100}%;background:${colors[r] || "#CBD5E1"}"></span>`)
      .join("");
  }

  _applyLanguage() {
    const dict = I18N[this.lang];
    document.documentElement.lang = this.lang;
    document.getElementById("ui-brand-title").textContent = dict.brand_title;
    document.getElementById("ui-brand-sub").textContent = dict.brand_sub;
    document.getElementById("indicator-search").placeholder = dict.search_placeholder;
    const dsEl = document.getElementById("district-search");
    if (dsEl) dsEl.placeholder = dict.add_dist_placeholder;
    document.getElementById("about-attribution-text").textContent = dict.attribution_verbatim;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (dict[k]) el.textContent = dict[k];
    });

    document.getElementById("btn-lang-en").setAttribute("aria-pressed", String(this.lang === "en"));
    document.getElementById("btn-lang-es").setAttribute("aria-pressed", String(this.lang === "es"));

    if (this.selectableVars.length) {
      this._populateGeoFilters();
      this._populateHierarchy(this.currentVarId);
      this._updateMetadataCard();
      this._updateLegend();
      if (this.currentPayload) {
        this.drawer.lang = this.lang;
        this.drawer.i18n = dict;
        if (this.drawer.districtIdx < 0) {
          this.drawer.showNational(this.playback.currentIndex);
        } else {
          this.drawer.updatePeriod(this.playback.currentIndex);
        }
        this._renderTemporalFrame(this.playback.currentIndex);
      }
    }
  }

  _setLoading(visible, text = "") {
    const el = document.getElementById("map-loading");
    if (text) document.getElementById("map-loading-text").textContent = text;
    el.classList.toggle("hidden", !visible);
  }

  _bindUI() {
    // Language switch (cancels playback per §3.4 Requirement 8)
    document.getElementById("btn-lang-en").addEventListener("click", () => {
      if (this.lang !== "en") { this.playback.cancel(); this.lang = "en"; this._applyLanguage(); }
    });
    document.getElementById("btn-lang-es").addEventListener("click", () => {
      if (this.lang !== "es") { this.playback.cancel(); this.lang = "es"; this._applyLanguage(); }
    });

    // Hierarchical selects
    document.getElementById("select-family").addEventListener("change", (e) => {
      const famKey = this.lang === "es" ? "ui_family_es" : "ui_family_en";
      const first = this.selectableVars.find((v) => v[famKey] === e.target.value);
      if (first) this.selectIndicator(first.variable_id);
    });
    document.getElementById("select-category").addEventListener("change", (e) => {
      const famKey = this.lang === "es" ? "ui_family_es" : "ui_family_en";
      const catKey = this.lang === "es" ? "ui_category_es" : "ui_category_en";
      const famVal = document.getElementById("select-family").value;
      const first = this.selectableVars.find((v) => v[famKey] === famVal && v[catKey] === e.target.value);
      if (first) this.selectIndicator(first.variable_id);
    });
    document.getElementById("select-indicator").addEventListener("change", (e) => {
      this.selectIndicator(e.target.value);
    });
    document.getElementById("select-mineral").addEventListener("change", (e) => {
      const famKey = this.lang === "es" ? "ui_family_es" : "ui_family_en";
      const catKey = this.lang === "es" ? "ui_category_es" : "ui_category_en";
      const famVal = document.getElementById("select-family").value;
      const catVal = document.getElementById("select-category").value;
      const first = this.selectableVars.find(
        (v) => v[famKey] === famVal && v[catKey] === catVal && this._parseMineralProcess(v).mineral === e.target.value
      );
      if (first) this.selectIndicator(first.variable_id);
    });
    document.getElementById("select-process").addEventListener("change", (e) => {
      this.selectIndicator(e.target.value);
    });

    // v1.2.0: Custom [From, To] time window controls
    const fromSel = document.getElementById("range-from");
    const toSel = document.getElementById("range-to");
    const fullBtn = document.getElementById("btn-range-full");
    if (fromSel && toSel) {
      fromSel.addEventListener("change", () => {
        const s = Number(fromSel.value);
        const e = Math.max(s, Number(toSel.value));
        this.setTimeWindow(s, e);
      });
      toSel.addEventListener("change", () => {
        const e = Number(toSel.value);
        const s = Math.min(Number(fromSel.value), e);
        this.setTimeWindow(s, e);
      });
    }
    if (fullBtn) {
      fullBtn.addEventListener("click", () => {
        if (!this.currentPayload) return;
        this.setTimeWindow(0, this.currentPayload.nPeriods - 1);
      });
    }

    // v1.2.0: 3-Tab Left-Panel Ranking Switcher (Current | Global | Peaks)
    const tabsWrap = document.getElementById("rank-mode-tabs");
    if (tabsWrap) {
      tabsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest(".rank-tab");
        if (!btn) return;
        const mode = btn.dataset.rankMode || "current";
        this.analytics.setRankMode(mode);
        for (const el of tabsWrap.querySelectorAll(".rank-tab")) {
          const isAct = el === btn;
          el.classList.toggle("active", isAct);
          el.setAttribute("aria-selected", String(isAct));
        }
        if (this.currentPayload) {
          this.analytics.update(this.playback.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
        }
      });
    }

    // Instant bilingual search across all 298 indicators
    const searchInput = document.getElementById("indicator-search");
    const resultsBox = document.getElementById("search-results");
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      if (!q) { resultsBox.classList.add("hidden"); return; }
      const matches = this.selectableVars
        .filter((v) => `${v.name_en} ${v.name_es} ${v.ui_family_en} ${v.ui_family_es} ${v.mineral_product_process_subtype} ${v.variable_id}`.toLowerCase().includes(q))
        .slice(0, 25);
      if (!matches.length) { resultsBox.classList.add("hidden"); return; }
      const nKey = this.lang === "es" ? "name_es" : "name_en";
      const fKey = this.lang === "es" ? "ui_family_es" : "ui_family_en";
      resultsBox.innerHTML = matches
        .map((v) => `<div class="search-item" role="option" data-vid="${v.variable_id}"><strong>${v[nKey]}</strong><span class="search-item-sub">${v[fKey]} · ${v.first_observation}–${v.last_observation}</span></div>`)
        .join("");
      resultsBox.classList.remove("hidden");
    });
    resultsBox.addEventListener("click", (e) => {
      const item = e.target.closest(".search-item");
      if (item) {
        resultsBox.classList.add("hidden");
        searchInput.value = "";
        this.selectIndicator(item.dataset.vid);
      }
    });

    // Geographic filter & multi-district picker controls
    document.getElementById("select-dept").addEventListener("change", (e) => {
      this.geoDept = e.target.value;
      this._populateProvFilter();
    });
    document.getElementById("select-prov").addEventListener("change", (e) => {
      this.geoProv = e.target.value;
      this._rebuildGeoMask();
    });
    const distSearch = document.getElementById("district-search");
    const distRes = document.getElementById("district-search-results");
    distSearch.addEventListener("input", () => {
      const q = distSearch.value.trim().toLowerCase();
      if (!q || !this.loader.districts) { distRes.classList.add("hidden"); return; }
      const hits = this.loader.districts
        .filter((d) => `${d.dist} ${d.u} ${d.prov} ${d.dep}`.toLowerCase().includes(q))
        .slice(0, 20);
      if (!hits.length) { distRes.classList.add("hidden"); return; }
      distRes.innerHTML = hits
        .map((d) => `<div class="search-item" role="option" data-didx="${d.i}"><strong>${d.dist}</strong> (${d.u})<span class="search-item-sub">${d.dep} · ${d.prov}</span></div>`)
        .join("");
      distRes.classList.remove("hidden");
    });
    distRes.addEventListener("click", (e) => {
      const it = e.target.closest(".search-item");
      if (it) {
        distRes.classList.add("hidden");
        distSearch.value = "";
        this._handleSelectDistrict(Number(it.dataset.didx), true, true);
      }
    });
    const clearAllSelection = () => {
      this.selectedIndices = [];
      this.geoDept = "";
      this.geoProv = "";
      this._populateGeoFilters();
      this.map.setSelected(-1, []);
      const fBtn = document.getElementById("btn-map-focus");
      const cBtn = document.getElementById("btn-map-clean");
      if (fBtn) fBtn.disabled = true;
      if (cBtn) cBtn.disabled = true;
      this._renderSelectedChips();
      this.drawer.showNational(this.playback.currentIndex);
      if (this.currentPayload) {
        this.analytics.update(this.playback.currentIndex, this.geoMask, this.selectedIndices, this.lang, I18N[this.lang]);
      }
    };
    const focusPrimary = () => {
      if (this.selectedIndices.length) {
        this.map.focusDistrict(this.selectedIndices[this.selectedIndices.length - 1]);
      }
    };
    document.getElementById("btn-focus-sel").addEventListener("click", focusPrimary);
    document.getElementById("btn-clear-sel").addEventListener("click", clearAllSelection);

    // Map toolbar (Peru & Chile pattern: +, -, Focus, Reset, Clean, PNG)
    document.getElementById("btn-zoom-in").addEventListener("click", () => this.map.zoomBy(1.35));
    document.getElementById("btn-zoom-out").addEventListener("click", () => this.map.zoomBy(1 / 1.35));
    document.getElementById("btn-map-focus").addEventListener("click", focusPrimary);
    document.getElementById("btn-zoom-reset").addEventListener("click", () => this.map.resetView());
    document.getElementById("btn-map-clean").addEventListener("click", clearAllSelection);
    document.getElementById("btn-export-png").addEventListener("click", () => {
      const v = this.loader.varById.get(this.currentVarId);
      const p = this.currentPayload;
      if (!v || !p) return;
      const q = p.quantiles || [p.minVal, 0, 0, 0, 0, 0, p.maxVal];
      exportMapPng(document.getElementById("map-canvas"), {
        title: this.lang === "es" ? v.name_es : v.name_en,
        period: p.periods[this.playback.currentIndex],
        unit: this.lang === "es" ? v.unit_es : v.unit_en,
        lang: this.lang,
        minLabel: formatNumber(q[0], this.lang),
        maxLabel: formatNumber(q[6], this.lang),
      });
    });

    // Temporal Playback Controls (§3.4)
    document.getElementById("btn-pb-play").addEventListener("click", () => this.playback.togglePlay());
    document.getElementById("btn-pb-prev").addEventListener("click", () => { this.playback.pause(); this.playback.step(-1); });
    document.getElementById("btn-pb-next").addEventListener("click", () => { this.playback.pause(); this.playback.step(1); });
    document.getElementById("btn-pb-restart").addEventListener("click", () => this.playback.restart());
    document.getElementById("btn-pb-loop").addEventListener("click", () => this.playback.setLoop(!this.playback.loop));
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.addEventListener("click", () => this.playback.setSpeed(Number(b.dataset.speed)));
    });
    document.getElementById("time-slider").addEventListener("input", (e) => {
      this.playback.pause();
      this.playback.jumpTo(Number(e.target.value));
    });

    // Mobile sidebar toggle
    document.getElementById("btn-toggle-sidebar").addEventListener("click", (e) => {
      const body = document.getElementById("sidebar-body");
      const open = !body.classList.contains("hidden");
      body.classList.toggle("hidden", open);
      e.currentTarget.setAttribute("aria-expanded", String(!open));
    });

    // Modals (opening a modal cancels playback cleanly per §3.4 Requirement 8)
    const openModal = (id) => {
      this.playback.cancel();
      document.getElementById(id).classList.remove("hidden");
    };
    document.getElementById("btn-open-prices").addEventListener("click", async () => {
      openModal("modal-prices");
      await this.priceModal.ensureLoaded();
    });
    document.getElementById("btn-open-downloads").addEventListener("click", () => openModal("modal-downloads"));
    document.getElementById("btn-open-about").addEventListener("click", () => openModal("modal-about"));
    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", () => document.getElementById(btn.dataset.close).classList.add("hidden"));
    });
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.add("hidden"); });
    });

    // Copy Citation button
    document.getElementById("btn-copy-citation").addEventListener("click", () => {
      const fb = document.getElementById("copy-cite-feedback");
      fb.classList.remove("hidden");
      setTimeout(() => fb.classList.add("hidden"), 2000);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(APA_CITATION_PLAIN).catch(() => {});
      } else {
        const ta = document.createElement("textarea");
        ta.value = APA_CITATION_PLAIN;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
    });
  }
}

const app = new ObservatoryApp();
app.init().catch((err) => {
  console.error(err);
  document.getElementById("map-loading-text").textContent = `Error: ${err.message}`;
});
