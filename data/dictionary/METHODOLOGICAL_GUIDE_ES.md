# Guía Metodológica del Observatorio Minero del Perú (ES)

**Versión:** 1.0 (Contrato 06 — Consolidación Científica)  
**Base Territorial:** 1,793 distritos armonizados al marco censal de 1993 (`EPSG:4326`)  
**Divulgación Pública:** Exclusivamente a nivel distrital o superior (sin registros de unidades mineras, empresas, RUC, concesiones ni coordenadas individuales; sin supresión por operación única).

## 1. Familias de Indicadores Públicos Seleccionables (298 indicadores)

| Familia Temática | Indicadores Seleccionables |
|---|---:|
| Empleo Minero | 101 |
| Inversión Minera | 37 |
| Producción Minera Física | 78 |
| Producción Minera Valorizada | 1 |
| Reservas Minerales Económicas | 19 |
| Stock de Capital Físico | 46 |
| Índice Compuesto de Actividad Minera (B3) | 16 |

*(Además, el diccionario maestro documenta 2 entradas de tabla canónica de precios de referencia y 15 columnas auxiliares/parámetros; 13 variables internas de reproducibilidad doctoral quedan estrictamente excluidas del paquete público.)*

## 2. Corrección Vinculante de Potasio en Cajamarquilla (`150118`, nov. 2006)
Por directiva expresa del supervisor, los paneles públicos de producción física y monetaria (`GVP2007_PhD`) incorporan la corrección de escala (factor `0.001`) sobre el registro de potasio en Lurigancho (`150118`, noviembre de 2006):
- **Valor físico original erróneo (conservado solo internamente):** `29,389,872.96` T.M. (`29,389,872,960` kg).
- **Valor físico definitivo publicado:** `29,389.87296` T.M. (`29,389,872.96` kg).
- **Ajuste en `GVP2007_PhD`:** `-$9,395,354,587.8528` USD constantes de 2007 (Lurigancho nov. 2006 pasa de `$9,457,459,208.73` a `$62,104,620.87`).
- Esto garantiza consistencia exacta entre producción física, precios canónicos 2007, `GVP2007_PhD` y el índice compuesto **B3** (cuyos valores canónicos ya incorporaban la corrección).

## 3. Índice Compuesto de Actividad Minera (B3) y Componentes
- **B3** es el único índice compuesto publicado. Combina producción acumulada 12 meses (`P12`), empleo mediana 12 meses (`L12`) y capital armonizado corriente (`K`) mediante $\ln(1+x)$, estandarización *pooled* (`ddof=0`) sobre `2001-01`–`2024-12` (`N=516,384`) y PC1 orientado positivamente ($a_P=0.569755$, $a_L=0.613446$, $a_K=0.546866$, varianza explicada `78.8339%`, piso estructural `-0.7011144555433326`).
- **Extensión histórica (`1996-01`–`2025-03`):** Calculada con parámetros fijos de `2001–2024` sin reestimar PCA (`max_abs_diff = 0.0` dentro de `2001–2024`). En `1996–2000` refleja calentamiento inicial del PIM desde dic. 1995; en `2025-01`–`2025-03` el capital deprecia sin flujo real nuevo porque el deflactor INEI concluye en 2024.
- **B2** se conserva exclusivamente en el archivo interno de reproducibilidad (Producto A) para los Capítulos 3 y 4 de la tesis.

## 4. Diferenciación de Capital Físico, Inversión, Precios y Reservas
- **Capital PIM (Contrato 04) vs. Capital Armonizado B3:** Se preservan de forma independiente. El capital de Contrato 04 acumula toda la inversión reconciliada (891 distritos), mientras el capital armonizado de B3 aplica previamente el umbral anual unitario `>US$100,000` nominales y limpieza `<=1 USD -> 0` por componente (529 distritos positivos), junto con su serie de inversión armonizada específica.
- **Tabla Canónica de Precios (2007 USD/kg):** Exclusivamente consultable y descargable con equivalentes convencionales de mercado (USD/oz troy, USD/TM). No existen simuladores ni recálculos dinámicos.
- **Reservas Minerales:** Estimaciones económicas derivadas de modelo sigmoidal (no reservas geológicas certificadas), separando el período histórico (`1993–2025`) de la proyección a 100 años (`2026–2125`).
- **Separación Conceptual:** Producción física, Valor Bruto de Producción (`GVP2007_PhD`), índice B3 y VAB distrital total nunca se mezclan.
