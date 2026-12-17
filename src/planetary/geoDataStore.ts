/**
 * Runtime Planetary Geographic Data Store & Authoritative Physical Sampler.
 *
 * Strictly separates:
 * - Authoritative physical layers: elevation (m), land/ocean mask, hydrology (rivers/lakes),
 *   glacier mask, land cover class, slope, and climate estimate.
 * - Visual surface shading: derived albedo RGB strictly for rendering, never driving collision/height.
 *
 * Bootstraps synchronously from compact Natural Earth 1:50m (180x90) & labeled Lunar fixture (90x45)
 * so Frame 0 and headless tests work deterministically with zero async races, then upgrades in browser
 * to high-resolution /planetary-data/earth_grid_720x360.bin (0.5°) & moon_grid_360x180.bin (1.0°).
 */

import {
  PLANETARY_MANIFEST_EMBEDDED,
  EARTH_BOOT_WIDTH,
  EARTH_BOOT_HEIGHT,
  EARTH_BOOT_BASE64,
  MOON_BOOT_WIDTH,
  MOON_BOOT_HEIGHT,
  MOON_BOOT_BASE64,
} from './earthBootstrapData';
import {
  CelestialBodyId,
  PLANETARY_SCALE_FACTOR,
  clampLatDeg,
  normalizeLonDeg,
} from './scaleAndCoords';

export type EarthLandCoverId =
  | 'deep_ocean'
  | 'coastal_shelf'
  | 'temperate_plains'
  | 'temperate_forest'
  | 'tropical_forest'
  | 'savanna_steppe'
  | 'desert_arid'
  | 'tundra_taiga'
  | 'alpine_highland'
  | 'glacier_ice'
  | 'inland_lake';

const LAND_COVER_BY_CODE: EarthLandCoverId[] = [
  'deep_ocean',       // 0
  'coastal_shelf',    // 1
  'temperate_plains', // 2
  'temperate_forest', // 3
  'tropical_forest',  // 4
  'savanna_steppe',   // 5
  'desert_arid',      // 6
  'tundra_taiga',     // 7
  'alpine_highland',  // 8
  'glacier_ice',      // 9
  'inland_lake',      // 10
];

const FLAG_LAND = 16;
const FLAG_RIVER = 32;
const FLAG_LAKE = 64;
const FLAG_GLACIER = 128;

export interface EarthGeoSample {
  latDeg: number;
  lonDeg: number;
  isLand: boolean;
  isOcean: boolean;
  hasRiver: boolean;
  hasLake: boolean;
  isGlacier: boolean;
  /** Elevation in real-world Earth meters (-11,000 .. +8,850 m) */
  elevationRealM: number;
  /** Elevation in authoritative 1:1000 canonical simulation meters */
  elevationCanonicalM: number;
  /** Approximate regional terrain slope in degrees */
  slopeDeg: number;
  landCover: EarthLandCoverId;
  /** 0..1 freshwater proximity (1 = on major river/lake, decaying over ~600 km real Earth) */
  freshwaterProximity01: number;
  /** Mean annual temperature estimate (°C) from latitude & altitude lapse rate */
  estimatedTempC: number;
}

export interface MoonGeoSample {
  latDeg: number;
  lonDeg: number;
  /** Elevation in real-world lunar meters (-9,120 .. +10,786 m) */
  elevationRealM: number;
  /** Elevation in authoritative 1:1000 canonical simulation meters */
  elevationCanonicalM: number;
  slopeDeg: number;
  albedo01: number;
  roughness01: number;
  isMare: boolean;
}

export interface GeoDataProvenanceStatus {
  tier: 'bootstrap' | 'high_res';
  earthResolutionDeg: number;
  earthGridSize: [number, number];
  moonResolutionDeg: number;
  moonGridSize: [number, number];
  earthCompleteness: string;
  moonCompleteness: string;
  earthSourcesCount: number;
  manifest: typeof PLANETARY_MANIFEST_EMBEDDED;
}

function decodeBase64Bytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node.js fallback
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export class PlanetaryGeoDataStore {
  private earthBuf: Uint8Array;
  private earthView: DataView;
  private earthW: number;
  private earthH: number;

  private moonBuf: Uint8Array;
  private moonView: DataView;
  private moonW: number;
  private moonH: number;

  private tier: 'bootstrap' | 'high_res' = 'bootstrap';
  private loadingPromise: Promise<boolean> | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.earthBuf = decodeBase64Bytes(EARTH_BOOT_BASE64);
    this.earthView = new DataView(this.earthBuf.buffer, this.earthBuf.byteOffset, this.earthBuf.byteLength);
    this.earthW = EARTH_BOOT_WIDTH;
    this.earthH = EARTH_BOOT_HEIGHT;

    this.moonBuf = decodeBase64Bytes(MOON_BOOT_BASE64);
    this.moonView = new DataView(this.moonBuf.buffer, this.moonBuf.byteOffset, this.moonBuf.byteLength);
    this.moonW = MOON_BOOT_WIDTH;
    this.moonH = MOON_BOOT_HEIGHT;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  public getProvenanceStatus(): GeoDataProvenanceStatus {
    return {
      tier: this.tier,
      earthResolutionDeg: Number((360 / this.earthW).toFixed(2)),
      earthGridSize: [this.earthW, this.earthH],
      moonResolutionDeg: Number((360 / this.moonW).toFixed(2)),
      moonGridSize: [this.moonW, this.moonH],
      earthCompleteness: PLANETARY_MANIFEST_EMBEDDED.earth.completeness,
      moonCompleteness: PLANETARY_MANIFEST_EMBEDDED.moon.completeness,
      earthSourcesCount: PLANETARY_MANIFEST_EMBEDDED.earth.sources.length,
      manifest: PLANETARY_MANIFEST_EMBEDDED,
    };
  }

  /**
   * Loads full-resolution /planetary-data/earth_grid_720x360.bin & moon_grid_360x180.bin in browser.
   * Safe and idempotent; falls back cleanly to Natural Earth 1:50m bootstrap grid if offline.
   */
  public loadHighResInBrowser(): Promise<boolean> {
    if (this.tier === 'high_res') return Promise.resolve(true);
    if (this.loadingPromise) return this.loadingPromise;
    if (typeof fetch !== 'function') return Promise.resolve(false);

    this.loadingPromise = (async () => {
      try {
        const [eRes, mRes] = await Promise.all([
          fetch('/planetary-data/earth_grid_720x360.bin'),
          fetch('/planetary-data/moon_grid_360x180.bin'),
        ]);
        if (!eRes.ok || !mRes.ok) return false;
        const [eAb, mAb] = await Promise.all([eRes.arrayBuffer(), mRes.arrayBuffer()]);
        if (eAb.byteLength !== 720 * 360 * 4 || mAb.byteLength !== 360 * 180 * 4) return false;
        this.installHighResBuffers(new Uint8Array(eAb), 720, 360, new Uint8Array(mAb), 360, 180);
        return true;
      } catch {
        return false;
      }
    })();

    return this.loadingPromise;
  }

  /** Allows headless Node tests or custom loaders to inject binary rasters directly. */
  public installHighResBuffers(
    earthBytes: Uint8Array,
    earthW: number,
    earthH: number,
    moonBytes: Uint8Array,
    moonW: number,
    moonH: number
  ): void {
    this.earthBuf = earthBytes;
    this.earthView = new DataView(earthBytes.buffer, earthBytes.byteOffset, earthBytes.byteLength);
    this.earthW = earthW;
    this.earthH = earthH;

    this.moonBuf = moonBytes;
    this.moonView = new DataView(moonBytes.buffer, moonBytes.byteOffset, moonBytes.byteLength);
    this.moonW = moonW;
    this.moonH = moonH;

    this.tier = 'high_res';
    this.notify();
  }

  private sampleEarthElevationRealM(latDeg: number, lonDeg: number): number {
    const lat = clampLatDeg(latDeg);
    const lon = normalizeLonDeg(lonDeg);
    const fx = ((lon + 180) / 360) * this.earthW - 0.5;
    const fy = ((90 - lat) / 180) * this.earthH - 0.5;

    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;

    const c0 = ((x0 % this.earthW) + this.earthW) % this.earthW;
    const c1 = (c0 + 1) % this.earthW;
    const r0 = Math.max(0, Math.min(this.earthH - 1, y0));
    const r1 = Math.max(0, Math.min(this.earthH - 1, y0 + 1));

    const e00 = this.earthView.getInt16((r0 * this.earthW + c0) * 4, true);
    const e10 = this.earthView.getInt16((r0 * this.earthW + c1) * 4, true);
    const e01 = this.earthView.getInt16((r1 * this.earthW + c0) * 4, true);
    const e11 = this.earthView.getInt16((r1 * this.earthW + c1) * 4, true);

    const top = e00 * (1 - tx) + e10 * tx;
    const bot = e01 * (1 - tx) + e11 * tx;
    return top * (1 - ty) + bot * ty;
  }

  /**
   * Authoritative Earth geographic sampler (bilinear elevation + nearest flags/cover,
   * pole-clamped & antimeridian-wrapped).
   */
  public sampleEarth(latDeg: number, lonDeg: number, includeSlope = false): EarthGeoSample {
    const lat = clampLatDeg(latDeg);
    const lon = normalizeLonDeg(lonDeg);

    const col = ((Math.floor(((lon + 180) / 360) * this.earthW) % this.earthW) + this.earthW) % this.earthW;
    const row = Math.max(0, Math.min(this.earthH - 1, Math.floor(((90 - lat) / 180) * this.earthH)));
    const off = (row * this.earthW + col) * 4;

    const coverAndFlags = this.earthBuf[off + 2];
    const fwByte = this.earthBuf[off + 3];

    const isLand = (coverAndFlags & FLAG_LAND) !== 0;
    const hasRiver = (coverAndFlags & FLAG_RIVER) !== 0;
    const hasLake = (coverAndFlags & FLAG_LAKE) !== 0;
    const isGlacier = (coverAndFlags & FLAG_GLACIER) !== 0;
    const coverCode = coverAndFlags & 0x0f;
    const landCover: EarthLandCoverId = LAND_COVER_BY_CODE[coverCode] ?? (isLand ? 'temperate_plains' : 'deep_ocean');

    const elevRealM = this.sampleEarthElevationRealM(lat, lon);
    const elevationRealM = isLand ? Math.max(0, elevRealM) : Math.min(0, elevRealM);
    const elevationCanonicalM = elevationRealM * PLANETARY_SCALE_FACTOR;

    let slopeDeg = 0;
    if (includeSlope) {
      const stepDeg = 360 / this.earthW;
      const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
      const dNS =
        (this.sampleEarthElevationRealM(lat + stepDeg, lon) -
          this.sampleEarthElevationRealM(lat - stepDeg, lon)) /
        (2 * stepDeg * 111320);
      const dEW =
        (this.sampleEarthElevationRealM(lat, lon + stepDeg) -
          this.sampleEarthElevationRealM(lat, lon - stepDeg)) /
        (2 * stepDeg * 111320 * cosLat);
      // Macro cell slopes represent mountain steepness; scale modestly for local terrain readability
      slopeDeg = (Math.atan(Math.hypot(dNS, dEW) * 18) * 180) / Math.PI;
    }

    // Standard atmospheric mean temp model: ~27°C at equator -> -24°C at poles, minus 6.5°C per km elevation
    const absLat = Math.abs(lat);
    const seaLevelTempC = 27.5 - Math.pow(absLat / 90, 1.35) * 52;
    const estimatedTempC = seaLevelTempC - (Math.max(0, elevationRealM) / 1000) * 6.5;

    return {
      latDeg: lat,
      lonDeg: lon,
      isLand,
      isOcean: !isLand,
      hasRiver,
      hasLake,
      isGlacier,
      elevationRealM,
      elevationCanonicalM,
      slopeDeg,
      landCover,
      freshwaterProximity01: fwByte / 255,
      estimatedTempC,
    };
  }

  private sampleMoonElevationRealM(latDeg: number, lonDeg: number): number {
    const lat = clampLatDeg(latDeg);
    const lon = normalizeLonDeg(lonDeg);
    const fx = ((lon + 180) / 360) * this.moonW - 0.5;
    const fy = ((90 - lat) / 180) * this.moonH - 0.5;

    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;

    const c0 = ((x0 % this.moonW) + this.moonW) % this.moonW;
    const c1 = (c0 + 1) % this.moonW;
    const r0 = Math.max(0, Math.min(this.moonH - 1, y0));
    const r1 = Math.max(0, Math.min(this.moonH - 1, y0 + 1));

    const e00 = this.moonView.getInt16((r0 * this.moonW + c0) * 4, true);
    const e10 = this.moonView.getInt16((r0 * this.moonW + c1) * 4, true);
    const e01 = this.moonView.getInt16((r1 * this.moonW + c0) * 4, true);
    const e11 = this.moonView.getInt16((r1 * this.moonW + c1) * 4, true);

    const top = e00 * (1 - tx) + e10 * tx;
    const bot = e01 * (1 - tx) + e11 * tx;
    return top * (1 - ty) + bot * ty;
  }

  public sampleMoon(latDeg: number, lonDeg: number, includeSlope = false): MoonGeoSample {
    const lat = clampLatDeg(latDeg);
    const lon = normalizeLonDeg(lonDeg);

    const col = ((Math.floor(((lon + 180) / 360) * this.moonW) % this.moonW) + this.moonW) % this.moonW;
    const row = Math.max(0, Math.min(this.moonH - 1, Math.floor(((90 - lat) / 180) * this.moonH)));
    const off = (row * this.moonW + col) * 4;

    const elevationRealM = this.sampleMoonElevationRealM(lat, lon);
    const albedo01 = this.moonBuf[off + 2] / 255;
    const roughness01 = this.moonBuf[off + 3] / 255;

    let slopeDeg = 0;
    if (includeSlope) {
      const stepDeg = 360 / this.moonW;
      const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
      const dNS =
        (this.sampleMoonElevationRealM(lat + stepDeg, lon) -
          this.sampleMoonElevationRealM(lat - stepDeg, lon)) /
        (2 * stepDeg * 30323);
      const dEW =
        (this.sampleMoonElevationRealM(lat, lon + stepDeg) -
          this.sampleMoonElevationRealM(lat, lon - stepDeg)) /
        (2 * stepDeg * 30323 * cosLat);
      slopeDeg = (Math.atan(Math.hypot(dNS, dEW) * 8) * 180) / Math.PI;
    }

    return {
      latDeg: lat,
      lonDeg: lon,
      elevationRealM,
      elevationCanonicalM: elevationRealM * PLANETARY_SCALE_FACTOR,
      slopeDeg,
      albedo01,
      roughness01,
      isMare: albedo01 < 0.44,
    };
  }

  /**
   * Authoritative physical surface height sampler (canonical 1:1000 meters above mean radius),
   * strictly decoupled from visual Cube-Sphere LOD mesh resolution.
   */
  public samplePhysicalSurfaceHeightCanonicalM(
    latDeg: number,
    lonDeg: number,
    body: CelestialBodyId
  ): number {
    if (body === 'moon') {
      return this.sampleMoonElevationRealM(latDeg, lonDeg) * PLANETARY_SCALE_FACTOR;
    }
    const sample = this.sampleEarth(latDeg, lonDeg, false);
    // Ocean physical surface sits at mean sea level (0 m canonical)
    return sample.isLand ? sample.elevationCanonicalM : 0;
  }

  /**
   * Visual surface RGB albedo strictly for rendering (NEVER used for collision, height, or hydrology).
   */
  public sampleVisualSurfaceRgb(
    latDeg: number,
    lonDeg: number,
    body: CelestialBodyId
  ): [number, number, number] {
    if (body === 'moon') {
      const m = this.sampleMoon(latDeg, lonDeg, false);
      const v = 0.24 + m.albedo01 * 0.56;
      return [v * 1.01, v, v * 0.98];
    }

    const e = this.sampleEarth(latDeg, lonDeg, false);
    if (!e.isLand) {
      if (e.landCover === 'coastal_shelf') {
        return [0.11, 0.34, 0.52];
      }
      const depthT = Math.min(1, Math.abs(e.elevationRealM) / 5000);
      return [
        0.04 + (1 - depthT) * 0.05,
        0.13 + (1 - depthT) * 0.14,
        0.28 + (1 - depthT) * 0.18,
      ];
    }

    if (e.hasLake) return [0.13, 0.38, 0.58];
    if (e.isGlacier || e.landCover === 'glacier_ice') return [0.89, 0.93, 0.96];
    if (e.hasRiver) return [0.22, 0.44, 0.36];

    switch (e.landCover) {
      case 'tropical_forest':
        return [0.16, 0.37, 0.17];
      case 'temperate_forest':
        return [0.23, 0.42, 0.21];
      case 'temperate_plains':
        return [0.39, 0.50, 0.27];
      case 'savanna_steppe':
        return [0.56, 0.53, 0.30];
      case 'desert_arid':
        return [0.74, 0.64, 0.45];
      case 'tundra_taiga':
        return [0.43, 0.48, 0.41];
      case 'alpine_highland': {
        const snowT = Math.max(0, Math.min(1, (e.elevationRealM - 2400) / 2600));
        return [
          0.46 + snowT * 0.44,
          0.43 + snowT * 0.48,
          0.40 + snowT * 0.53,
        ];
      }
      default:
        return [0.34, 0.48, 0.26];
    }
  }
}

export const planetaryGeoStore = new PlanetaryGeoDataStore();
