/**
 * Consultable & Downloadable Canonical 2007 Reference Price Gallery (NO Simulators)
 * — Products with monthly 2007 price series (19) render clean Trajectory figures (Jan–Dec 2007).
 * — Products with a single fixed 2007 reference price (64) render crisp single-number cards.
 * — Unpriced composite records (1) render an explicit methodological note.
 * Also populates the Authoritative Float64 Scientific Downloads Modal.
 */

function parseCsvLine(line) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === "," && !inQ) {
      out.push(cur); cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function fmtUsdKg(v) {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "$0.0000";
  if (Math.abs(v) < 0.01) return `$${v.toFixed(6)}`;
  if (Math.abs(v) >= 1000) return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
}

function fmtAxisVal(v) {
  if (!Number.isFinite(v)) return "";
  if (Math.abs(v) >= 1000) return `$${(v / 1000).toFixed(1)}k`;
  if (Math.abs(v) >= 100) return `$${v.toFixed(0)}`;
  if (Math.abs(v) >= 1) return `$${v.toFixed(2)}`;
  if (Math.abs(v) >= 0.01) return `$${v.toFixed(3)}`;
  return `$${v.toFixed(5)}`;
}

function fmtMarketEquiv(val, unit) {
  if (!Number.isFinite(val)) return "";
  const num = val >= 100
    ? val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const shortUnit = (unit || "")
    .replace("USD / metric ton (MT)", "/ MT")
    .replace("USD / troy ounce", "/ troy oz")
    .replace("USD / pound (lb)", "/ lb")
    .replace("USD / kg", "/ kg");
  return `$${num} ${shortUnit}`.trim();
}

function drawMonthlyPriceChart(canvas, months) {
  const cssW = 260;
  const cssH = 92;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, cssW, cssH);

  const vals = months.map((m) => m.px).filter(Number.isFinite);
  if (!vals.length) return;

  let minV = Math.min(...vals);
  let maxV = Math.max(...vals);
  if (maxV === minV) {
    minV *= 0.95;
    maxV *= 1.05;
  } else {
    const padY = (maxV - minV) * 0.12;
    minV = Math.max(0, minV - padY);
    maxV = maxV + padY;
  }

  const padL = 46, padR = 10, padT = 10, padB = 20;
  const w = cssW - padL - padR;
  const h = cssH - padT - padB;

  const xOf = (mIdx) => padL + (mIdx / 11) * w;
  const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV)) * h;

  // Subtle horizontal gridlines
  ctx.strokeStyle = "#E6ECF2";
  ctx.lineWidth = 1;
  for (let g = 0; g <= 2; g++) {
    const gy = padT + (g / 2) * h;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + w, gy);
    ctx.stroke();
  }

  // Area fill under trajectory
  const pts = months.map((m, i) => ({ x: xOf(i), y: yOf(m.px), v: m.px })).filter((p) => Number.isFinite(p.v));
  if (pts.length >= 2) {
    const grad = ctx.createLinearGradient(0, padT, 0, padT + h);
    grad.addColorStop(0, "rgba(184, 29, 58, 0.18)");
    grad.addColorStop(1, "rgba(184, 29, 58, 0.01)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, padT + h);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(pts[pts.length - 1].x, padT + h);
    ctx.closePath();
    ctx.fill();

    // Main trajectory line
    ctx.strokeStyle = "#B81D3A";
    ctx.lineWidth = 1.9;
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }

  // Monthly observation points
  ctx.fillStyle = "#B81D3A";
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Y-axis labels (max & min)
  ctx.fillStyle = "#5B6878";
  ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(fmtAxisVal(maxV), padL - 5, padT + 2);
  ctx.fillText(fmtAxisVal(minV), padL - 5, padT + h - 1);

  // X-axis labels (Jan, Jun, Dec 2007)
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("Jan", padL, padT + h + 5);
  ctx.textAlign = "center";
  ctx.fillText("Jun '07", padL + w * (5 / 11), padT + h + 5);
  ctx.textAlign = "right";
  ctx.fillText("Dec", padL + w, padT + h + 5);
}

export class ReferencePriceModal {
  constructor() {
    this.loaded = false;
    this.products = [];
    this.filterMode = "all";
    this.gallery = document.getElementById("price-gallery-body");
    this.searchInput = document.getElementById("price-search");
    this.pillsWrap = document.getElementById("price-filter-pills");

    this.searchInput.addEventListener("input", () => this.render());
    if (this.pillsWrap) {
      this.pillsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest(".price-pill");
        if (!btn) return;
        this.filterMode = btn.dataset.filter || "all";
        for (const el of this.pillsWrap.querySelectorAll(".price-pill")) {
          el.classList.toggle("active", el === btn);
        }
        this.render();
      });
    }
  }

  async ensureLoaded() {
    if (this.loaded) return;
    const res = await fetch("data/downloads/MASTER_MINERAL_PRICE_TABLE.csv");
    if (!res.ok) throw new Error("Failed to load canonical reference price table.");
    const text = await res.text();
    const lines = text.trim().split(/\r?\n/);
    const headers = parseCsvLine(lines[0]);
    const idx = (name) => headers.indexOf(name);

    const iCat = idx("mining_category");
    const iMin = idx("mineral_and_product");
    const iProc = idx("process_and_subtype");
    const iMon = idx("month_number");
    const iPxKg = idx("definitive_thesis_price_2007_usdkg");
    const iMktPx = idx("equivalent_conventional_market_price_2007_usd");
    const iMktU = idx("conventional_market_quotation_unit");
    const iSrc = idx("price_source");
    const iMethod = idx("valuation_method");

    const grouped = new Map();
    for (let r = 1; r < lines.length; r++) {
      if (!lines[r].trim()) continue;
      const cols = parseCsvLine(lines[r]);
      const cat = iCat >= 0 ? (cols[iCat] || "").trim() : "";
      const min = iMin >= 0 ? (cols[iMin] || "").trim() : "";
      const proc = iProc >= 0 ? (cols[iProc] || "").trim() : "";
      const key = `${cat}||${min}||${proc}`;

      const rawPx = iPxKg >= 0 ? (cols[iPxKg] || "").trim() : "";
      const rawMkt = iMktPx >= 0 ? (cols[iMktPx] || "").trim() : "";
      const px = rawPx !== "" ? Number(rawPx) : NaN;
      const mkt = rawMkt !== "" ? Number(rawMkt) : NaN;
      const mon = iMon >= 0 ? Number(cols[iMon]) : 0;
      const srcCell = iSrc >= 0 ? (cols[iSrc] || "").trim() : "";
      const methCell = iMethod >= 0 ? (cols[iMethod] || "").trim() : "";

      if (!grouped.has(key)) {
        grouped.set(key, {
          cat,
          min,
          proc,
          mktUnit: iMktU >= 0 ? (cols[iMktU] || "").trim() : "",
          src: srcCell,
          methods: new Set(),
          hasImputed: false,
          months: [],
        });
      }
      const entry = grouped.get(key);
      if (methCell) entry.methods.add(methCell);
      if (srcCell.includes("ANNUAL_MEAN_IMPUTED") || methCell.includes("MEAN_IMPUTATION")) entry.hasImputed = true;
      entry.months.push({ mon, px, mkt });
    }

    const formatSourceRef = (p) => {
      const mStr = Array.from(p.methods).join(" ");
      if (mStr.includes("CASE_1_VALIDATED_FINE_PRICE")) {
        return p.hasImputed
          ? "LME / LBMA / Kitco / ESTAMIN (2007; missing mos. mean-imputed)"
          : "LME / LBMA / Kitco / ESTAMIN (2007 validated monthly)";
      }
      if (mStr.includes("CASE_2_RP_ANCHORED_MONTHLY_PROFILE")) {
        return "Resources Policy (2007) anchor × ESTAMIN monthly profile";
      }
      if (mStr.includes("CASE_3_RESOURCES_POLICY")) {
        return mStr.includes("Fallback")
          ? "Resources Policy (2007) constant benchmark (fallback)"
          : "Resources Policy (2007) constant benchmark";
      }
      return "ESTAMIN taxonomy (not directly priced)";
    };

    this.products = Array.from(grouped.values()).map((p) => {
      p.months.sort((a, b) => a.mon - b.mon);
      const validPx = p.months.map((m) => m.px).filter(Number.isFinite);
      const validMkt = p.months.map((m) => m.mkt).filter(Number.isFinite);
      const uniqPx = new Set(validPx.map((v) => v.toFixed(8)));
      let mode = "unpriced";
      if (uniqPx.size > 1) mode = "monthly";
      else if (uniqPx.size === 1) mode = "point";

      const avgPx = validPx.length ? validPx.reduce((a, b) => a + b, 0) / validPx.length : NaN;
      const minPx = validPx.length ? Math.min(...validPx) : NaN;
      const maxPx = validPx.length ? Math.max(...validPx) : NaN;
      const avgMkt = validMkt.length ? validMkt.reduce((a, b) => a + b, 0) / validMkt.length : NaN;
      const sourceRef = formatSourceRef(p);
      return { ...p, mode, avgPx, minPx, maxPx, avgMkt, sourceRef };
    });

    // Update filter pill counts dynamically from canonical CSV
    const nAll = this.products.length;
    const nMon = this.products.filter((p) => p.mode === "monthly").length;
    const nPt = this.products.filter((p) => p.mode === "point").length;
    if (this.pillsWrap) {
      const bAll = this.pillsWrap.querySelector('[data-filter="all"]');
      const bMon = this.pillsWrap.querySelector('[data-filter="monthly"]');
      const bPt = this.pillsWrap.querySelector('[data-filter="point"]');
      if (bAll) bAll.textContent = `All (${nAll})`;
      if (bMon) bMon.textContent = `Monthly 2007 Series (${nMon})`;
      if (bPt) bPt.textContent = `Fixed 2007 Price (${nPt})`;
    }

    this.loaded = true;
    this.render();
  }

  render() {
    const q = (this.searchInput.value || "").trim().toLowerCase();
    const filtered = this.products.filter((p) => {
      if (this.filterMode === "monthly" && p.mode !== "monthly") return false;
      if (this.filterMode === "point" && p.mode !== "point") return false;
      if (q && !`${p.cat} ${p.min} ${p.proc} ${p.src}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const byPriceDesc = (a, b) => (b.avgPx - a.avgPx) || a.min.localeCompare(b.min);
    const monthlyList = filtered.filter((p) => p.mode === "monthly").sort(byPriceDesc);
    const pointList = filtered.filter((p) => p.mode === "point").sort(byPriceDesc);
    const unpricedList = filtered.filter((p) => p.mode === "unpriced");

    this.gallery.innerHTML = "";
    const frag = document.createDocumentFragment();

    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "price-empty-msg";
      empty.textContent = "No mineral/product matches the current filter.";
      frag.appendChild(empty);
      this.gallery.appendChild(frag);
      return;
    }

    // Section 1: Monthly 2007 Price Trajectory Figures
    if (monthlyList.length) {
      const head = document.createElement("div");
      head.className = "price-section-head";
      head.innerHTML = `<h3>Monthly 2007 Price Trajectories <span>(${monthlyList.length} products · 12 monthly 2007 USD/kg observations)</span></h3>`;
      frag.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "price-grid-monthly";
      for (const p of monthlyList) {
        const card = document.createElement("article");
        card.className = "price-card price-card-monthly";
        card.dataset.priceMode = "monthly";
        card.dataset.pxKg = String(p.avgPx);

        const mktStr = fmtMarketEquiv(p.avgMkt, p.mktUnit);
        const catCls = p.cat.toLowerCase().includes("non") ? "badge-nonmet" : "badge-met";
        card.innerHTML = `
          <div class="price-card-top">
            <div>
              <div class="price-card-title">${p.min}</div>
              <div class="price-card-proc">${p.proc}</div>
            </div>
            <span class="price-cat-badge ${catCls}">${p.cat}</span>
          </div>
          <canvas class="price-spark-canvas" aria-label="${p.min} ${p.proc} 2007 monthly prices"></canvas>
          <div class="price-card-stats">
            <span><strong>Avg 2007:</strong> ${fmtUsdKg(p.avgPx)}/kg</span>
            <span>${mktStr}</span>
          </div>
          <div class="price-card-meta">Range: ${fmtUsdKg(p.minPx)} – ${fmtUsdKg(p.maxPx)}/kg</div>
          <div class="price-card-src">Source: ${p.sourceRef}</div>
        `;
        const canvas = card.querySelector("canvas");
        drawMonthlyPriceChart(canvas, p.months);
        grid.appendChild(card);
      }
      frag.appendChild(grid);
    }

    // Section 2: Fixed 2007 Single-Point Reference Prices
    if (pointList.length || unpricedList.length) {
      const head = document.createElement("div");
      head.className = "price-section-head";
      head.innerHTML = `<h3>Fixed 2007 Point Reference Prices <span>(${pointList.length} products · constant 2007 valuation)</span></h3>`;
      frag.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "price-grid-point";
      for (const p of pointList) {
        const card = document.createElement("article");
        card.className = "price-card price-card-point";
        card.dataset.priceMode = "point";
        card.dataset.pxKg = String(p.avgPx);

        const mktStr = fmtMarketEquiv(p.avgMkt, p.mktUnit);
        const catCls = p.cat.toLowerCase().includes("non") ? "badge-nonmet" : "badge-met";
        card.innerHTML = `
          <div class="price-card-top">
            <div>
              <div class="price-card-title">${p.min}</div>
              <div class="price-card-proc">${p.proc}</div>
            </div>
            <span class="price-cat-badge ${catCls}">${p.cat}</span>
          </div>
          <div class="price-big-num">${fmtUsdKg(p.avgPx)} <span>/ kg</span></div>
          <div class="price-mkt-line">${mktStr || "Constant 2007 USD/kg"}</div>
          <div class="price-card-src">Source: ${p.sourceRef}</div>
        `;
        grid.appendChild(card);
      }

      for (const p of unpricedList) {
        const card = document.createElement("article");
        card.className = "price-card price-card-unpriced";
        card.dataset.priceMode = "unpriced";
        card.innerHTML = `
          <div class="price-card-top">
            <div>
              <div class="price-card-title">${p.min}</div>
              <div class="price-card-proc">${p.proc}</div>
            </div>
            <span class="price-cat-badge badge-met">${p.cat}</span>
          </div>
          <div class="price-big-num price-unpriced-label">Not directly priced</div>
          <div class="price-mkt-line">Valued via constituent fine metals to avoid double-counting.</div>
        `;
        grid.appendChild(card);
      }
      frag.appendChild(grid);
    }

    this.gallery.appendChild(frag);
  }
}

export function populateDownloadsModal() {
  const container = document.getElementById("downloads-list");
  const items = [
    { title: "B3 Composite Mining Activity Index (1996–2025, 1,793 districts)", sub: "Parquet Float64 · Canonical 2001–2024 + Fixed-Parameter Extensions", href: "data/downloads/district_month_mining_index_b3_1793.parquet" },
    { title: "B3 Independent Components Panel (P12, L12, K, Stages A/B)", sub: "Parquet Float64 · Production, Employment & Harmonized Capital", href: "data/downloads/district_month_b3_components_1793.parquet" },
    { title: "Physical Mining Production (Cajamarquilla Corrected, genuine kg/MT)", sub: "Parquet Float64 · 78 Mineral/Product/Process Series (1993–2025)", href: "data/downloads/district_month_physical_production_public_1793.parquet" },
    { title: "Physical Mining Production by Mineral & Metallurgical Stage (v1.1.0)", sub: "Parquet Float64 · 95 Mineral × Stage Series in kg (Concentration / Smelting / Refining)", href: "data/downloads/district_month_physical_production_by_stage_1793.parquet" },
    { title: "Monetary Mining Production GVP2007_PhD (Cajamarquilla Corrected)", sub: "Parquet Float64 · Constant 2007 USD Total (1993–2025)", href: "data/downloads/district_month_monetary_production_public_1793.parquet" },
    { title: "Monetary Mining Production by Mineral & Metallurgical Stage (v1.1.0)", sub: "Parquet Float64 · 95 Mineral × Stage Series in Constant 2007 USD (Exact Additivity)", href: "data/downloads/district_month_monetary_production_by_stage_1793.parquet" },
    { title: "Mining Employment — MINEM Monthly & INEI Censuses (1993/2007/2017)", sub: "Parquet Float64 · Strictly separated administrative & census series", href: "data/downloads/district_month_mining_employment_1793.parquet" },
    { title: "Mining Investment (Reconciled, Harmonized B3 & Category Crosswalk)", sub: "Parquet Float64 + CSV Crosswalk · 1996–2025", href: "data/downloads/INVESTMENT_CATEGORY_HISTORICAL_CROSSWALK.csv" },
    { title: "Physical Capital Stock (Contract 04 PIM) & Economic Mineral Reserves", sub: "Parquet Float64 · Differentiated 12%/17% PIM & Model-Estimated Reserves", href: "data/downloads/district_month_mining_capital_stock_pim_c04_1793.parquet" },
    { title: "Bilingual Master Variable Dictionary (ES/EN, 315 Public Entries)", sub: "Excel XLSX · Authoritative Metadata & Definitions", href: "data/dictionary/MASTER_VARIABLE_DICTIONARY.xlsx" },
    { title: "Master Variable Dictionary (CSV & JSON) + Methodological Guides", sub: "CSV / JSON / ES & EN Markdown Guides", href: "data/dictionary/MASTER_VARIABLE_DICTIONARY.csv" },
    { title: "Canonical 2007 Reference Price Table & Unit Conversions", sub: "Excel XLSX · Exact 2007 USD/kg & Market Equivalents (No Simulator)", href: "data/downloads/MASTER_MINERAL_PRICE_TABLE.xlsx" },
    { title: "Cajamarquilla Potassium Correction Impact Register (150118, 2006-11)", sub: "CSV · Full Before/After District & National Audit", href: "data/downloads/CAJAMARQUILLA_CORRECTION_IMPACT_REGISTER.csv" },
  ];

  container.innerHTML = "";
  for (const it of items) {
    const row = document.createElement("div");
    row.className = "dl-row";
    row.innerHTML = `<div><div class="dl-row-title">${it.title}</div><div class="dl-row-sub">${it.sub}</div></div><a class="dl-pill" href="${it.href}" download>Download</a>`;
    container.appendChild(row);
  }
}
