# Methodological Guide — Peruvian Mining Observatory (EN)

**Version:** 1.0 (Contract 06 — Scientific Consolidation)  
**Spatial Framework:** 1,793 districts harmonized to 1993 census boundaries (`EPSG:4326`)  
**Public Dissemination:** Strictly district-level or higher (zero mine-unit, company, RUC, concession, or individual coordinate records; zero single-operation suppression).

## 1. Selectable Public Indicator Families (298 indicators)

| Thematic Family | Selectable Indicators |
|---|---:|
| Composite Mining Index (B3) | 16 |
| Economic Mineral Reserves | 19 |
| Mining Employment | 101 |
| Mining Investment | 37 |
| Monetary Mining Production | 1 |
| Physical Capital Stock | 46 |
| Physical Mining Production | 78 |

*(Additionally, the master dictionary documents 2 canonical reference price table entries and 15 auxiliary flag/parameter columns; 13 internal doctoral reproducibility variables are strictly excluded from public packages.)*

## 2. Binding Cajamarquilla Potassium Correction (`150118`, Nov 2006)
Per explicit Supervisor Directive, public physical production and monetary `GVP2007_PhD` panels incorporate the factor-`0.001` scale correction on Potassium in Lurigancho (`150118`, November 2006):
- **Original erroneous value (preserved internally only):** `29,389,872.96` M.T. (`29,389,872,960` kg).
- **Definitive published physical value:** `29,389.87296` M.T. (`29,389,872.96` kg).
- **`GVP2007_PhD` adjustment:** `-$9,395,354,587.8528` constant-2007 USD (Lurigancho Nov 2006 changes from `$9,457,459,208.73` to `$62,104,620.87`).
- Guarantees 100% consistency across physical production, canonical 2007 prices, `GVP2007_PhD`, and the **B3** composite index (whose canonical values already incorporate this correction).

## 3. Composite Mining Activity Index (B3) & Independent Components
- **B3** is the sole published composite mining index, combining trailing 12-month production (`P12`), trailing 12-month median employment (`L12`), and current harmonized capital (`K`) via $\ln(1+x)$, pooled standardization (`ddof=0`) over `2001-01`–`2024-12` (`N=516,384`), and positively oriented PC1 ($a_P=0.569755$, $a_L=0.613446$, $a_K=0.546866$, variance explained `78.8339%`, structural floor `-0.7011144555433326`).
- **Historical Extension (`1996-01`–`2025-03`):** Computed with fixed `2001–2024` parameters without PCA refit (`max_abs_diff = 0.0` within `2001–2024`). `1996–2000` reflects PIM initial warm-up from Dec 1995; `2025-01`–`2025-03` reflects pure capital depreciation without new real investment flows as the INEI deflator ends in 2024.
- **B2** is preserved strictly in the internal reproducibility archive (Product A) for Dissertation Chapters 3 & 4.

## 4. Separation of Capital Stocks, Investment, Reference Prices & Reserves
- **Contract 04 PIM Capital vs. B3 Harmonized Capital:** Preserved independently. Contract 04 PIM accumulates all reconciled investment (891 districts), while B3 harmonized capital applies the annual unit-year `>US$100,000` nominal threshold and component-wise `<=1 USD -> 0` cleaning (529 positive districts), alongside its corresponding harmonized investment series.
- **Canonical Reference Price Table (2007 USD/kg):** Strictly consultable and downloadable with complementary market-unit equivalents (USD/troy oz, USD/MT). No simulators, editable prices, or interactive recalculation.
- **Mineral Reserves:** Model-estimated economic reserves (not certified geological reserves), explicitly separating the historical period (`1993–2025`) from the 100-year forward projection (`2026–2125`).
- **Conceptual Separation:** Physical production, Gross Value of Production (`GVP2007_PhD`), B3 index, and total district GVA are never conflated.
