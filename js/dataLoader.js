/**
 * Level 5 Data Loader with single-load geometry, selective on-demand binary
 * indicator fetching, DecompressionStream('gzip') decoding, and bounded LRU cache.
 */

const MAX_CACHE_ENTRIES = 6;

export class ObservatoryDataLoader {
  constructor() {
    this.geometry = null;
    this.districts = null;
    this.manifest = null;
    this.dictionary = null;
    this.varById = new Map();
    this.cache = new Map(); // LRU map: variable_id -> decoded payload
    this.lastDecodeMs = 0;
  }

  async loadCore() {
    const [geoRes, idxRes, manRes, dictRes] = await Promise.all([
      fetch("data/spatial/peru1793_topology_optimized.geojson"),
      fetch("data/spatial/district_index_1793.json"),
      fetch("data/manifest/observatory_data_manifest.json"),
      fetch("data/dictionary/MASTER_VARIABLE_DICTIONARY.json"),
    ]);
    if (!geoRes.ok || !idxRes.ok || !manRes.ok || !dictRes.ok) {
      throw new Error("Failed to load core Observatory metadata/spatial files.");
    }
    const [geometry, districts, manifest, dictionary] = await Promise.all([
      geoRes.json(),
      idxRes.json(),
      manRes.json(),
      dictRes.json(),
    ]);
    this.geometry = geometry;
    this.districts = districts;
    this.manifest = manifest;
    this.dictionary = dictionary;
    for (const v of dictionary.variables) {
      this.varById.set(v.variable_id, v);
    }
    return { geometry, districts, manifest, dictionary };
  }

  async loadIndicator(variableId) {
    // 100% in-memory cache hit (0 network requests)
    if (this.cache.has(variableId)) {
      const hit = this.cache.get(variableId);
      this.cache.delete(variableId);
      this.cache.set(variableId, hit);
      this.lastDecodeMs = 0;
      return hit;
    }

    const meta = this.manifest.indicators[variableId];
    if (!meta) throw new Error(`Indicator not found in manifest: ${variableId}`);

    const res = await fetch(`data/${meta.file}`);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${meta.file}`);

    const t0 = performance.now();
    const compressedBuf = await res.arrayBuffer();
    const rawBuf = await this._maybeGunzip(compressedBuf);

    const view = new DataView(rawBuf);
    const magic = String.fromCharCode(
      view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)
    );
    if (magic !== "PMO1") throw new Error(`Invalid binary magic: ${magic}`);
    const nDistricts = view.getUint32(4, true);
    const nPeriods = view.getUint32(8, true);
    const count = nDistricts * nPeriods;

    const values = new Float32Array(rawBuf, 16, count);
    const status = new Uint8Array(rawBuf, 16 + count * 4, count);
    this.lastDecodeMs = performance.now() - t0;

    const payload = {
      variableId,
      nDistricts,
      nPeriods,
      periods: meta.periods,
      regimeCodes: meta.regime_codes,
      quantiles: meta.quantiles,
      minVal: meta.min_val,
      maxVal: meta.max_val,
      values,
      status,
      decodeMs: this.lastDecodeMs,
    };

    // Bounded LRU eviction
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
    }
    this.cache.set(variableId, payload);
    return payload;
  }

  async _maybeGunzip(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    // Check gzip magic 0x1f 0x8b
    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const ds = new DecompressionStream("gzip");
      const stream = new Blob([arrayBuffer]).stream().pipeThrough(ds);
      return await new Response(stream).arrayBuffer();
    }
    return arrayBuffer;
  }
}
