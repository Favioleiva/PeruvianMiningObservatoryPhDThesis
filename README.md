# Peruvian Mining Observatory | Observatorio Minero del Perú (`v1.2.0`)

**Author:** Favio Leiva (Nagoya University)  
**Powered by:** Gemini 4 Neon via Antigravity

An interactive, bilingual (English / Spanish), high-performance geospatial observatory of Peruvian mining activity across **1,793 harmonized 1993 districts** (`1993–2025`), built as a zero-dependency static HTML5 Canvas application ready for instant deployment on Vercel.

## Key Features
- **B3 Composite Mining Activity Index (`1996-01`–`2025-03`):** Canonical doctoral thesis window (`2001–2024`) plus fixed-parameter historical extensions (`1996–2000` and `2025-01`–`2025-03`).
- **158 Curated Substantive Public Indicators** across 7 thematic families (with 100% of original columns preserved in the downloadable Float64 Parquet datasets):
  - Composite Mining Index (B3)
  - Physical Mining Production (78 mineral/product/process series, Cajamarquilla potassium scale correction applied)
  - Monetary Mining Production (`GVP2007_PhD`, constant 2007 USD)
  - Mining Employment (MINEM monthly administrative series & INEI 1993/2007/2017 census benchmarks)
  - Mining Investment (MINEM reconciled & B3 harmonized series)
  - Physical Capital Stock (differentiated PIM 12% physical / 17% exploration)
  - Economic Mineral Reserves (`*` exploratory Weibull sigmoidal lifecycle extension, not included as such in Leiva, 2026)
- **High-Performance Temporal Playback:** `20 obs/s` smooth `requestAnimationFrame` Canvas 2D playback with zero network requests during preloaded playback, live zoom/pan/district selection, Top 10 / Bottom 10 territorial rankings, multi-district comparison (up to 10 districts), and synchronized trajectory & distribution charts.
- **Canonical 2007 Reference Prices:** Visual gallery of 84 disjoint mineral–process series (19 monthly 2007 price trajectories + 64 fixed 2007 point prices + 1 unpriced composite) with exact sources and downloadable CSV/XLSX tables (no editable prices or simulators).

## Scientific Foundation & Citation
The Peruvian Mining Observatory builds upon the data and methodological foundations developed in **Chapter 2** of Leiva's doctoral dissertation (*Stylized Facts of Mining in Peruvian Districts: An Exploratory and Conditional Space-Time Data Analysis*):

> Leiva, F. (2026). *Essays in mining and regional development in Peru: Spatial methods and satellite data* [Doctoral dissertation, Nagoya University].

Specific citation: `(Leiva, 2026, Chapter 2)`.

## Local Preview & Deployment
- **Local:** Serve the repository root with any static HTTP server (e.g., `python -m http.server 8080`).
- **Vercel:** Import this repository directly in Vercel as a static site (root directory `.`, no build command required; `vercel.json` is preconfigured).

## Version History / Versiones

### English
- **Version 1.2.0 — Custom Time Window & 3-Mode Territorial Rankings.**
  - Added customizable `[From, To]` analysis time windows (Option A: fixed full-panel color scale for intertemporal comparability; scoped playback, trajectory zoom, cumulative totals, KPIs, and CSV exports) and 3 left-panel ranking tabs: **Current** (slider month), **Global** (Cumulative Sum for flows / Active Mean for indices & stocks), and **Peaks** (ranking of each active district's maximum value $M_i$ with click-to-jump-peak-month).
- **Version 1.1.0 — Mineral × Metallurgical Stage Disaggregation.**
  - Added full cascading `Category → Mineral/Product → Stage/Phase` (`Concentration`, `Smelting`, `Refining`, `Extraction / Direct`) disaggregation for both **Monetary (`GVP2007_PhD`, constant 2007 USD)** and **Physical (`kg`)** Mining Production across all 1,793 districts (`95` active `Mineral × Stage` series each, exact additivity to `VAL_MON_001_GVP2007_PHD`), plus downloadable by-stage Float64 Parquets.
- **Version 1.0.0 — First official release.**
  - **Published on Vercel:** December 8, 2026, 1:24 AM (JST, UTC+9).

### Español
- **Versión 1.2.0 — Ventana Temporal Personalizada y Rankings en 3 Modos.**
  - Se incorporó la ventana temporal personalizable `[Desde, Hasta]` (Opción A: escala de color fija en el panel completo para comparabilidad intertemporal; reproducción, zoom de trayectorias, acumulados, KPIs y descarga CSV acotados al tramo) y 3 pestañas de ranking en el panel izquierdo: **Actual** (mes del slider), **Global** (Suma Acumulada para flujos / Media Activa para índices y stocks) y **Máximos** (ranking del valor máximo $M_i$ de cada distrito activo con salto automático al mes pico).
- **Versión 1.1.0 — Desagregación por Mineral y Etapa Metalúrgica.**
  - Se incorporó el desglose completo en cascada `Categoría → Mineral/Producto → Etapa/Fase` (`Concentración`, `Fundición`, `Refinación`, `Extracción / Directo`) tanto en **Producción Monetaria (`GVP2007_PhD`, USD constantes de 2007)** como en **Producción Física (`kg`)** en los 1,793 distritos (`95` series activas `Mineral × Etapa` en cada familia, con aditividad exacta respecto a `VAL_MON_001_GVP2007_PHD`), junto con los Parquets Float64 descargables por etapa.
- **Versión 1.0.0 — Primera publicación oficial.**
  - **Publicado en Vercel:** 8 de diciembre de 2026, 01:24 a. m. (JST, UTC+9).
