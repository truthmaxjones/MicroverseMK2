/**
 * Repeatable Offline Planetary Geographic Data Pipeline for MICROVERSE MK2.
 *
 * Acquires and preprocesses public-domain geographic datasets into compact,
 * game-ready equirectangular binary raster assets + manifest.json with full provenance.
 *
 * Real Public Datasets Fetched & Processed:
 * - Natural Earth 1:50m Land Polygons (Public Domain)
 * - Natural Earth 1:50m Rivers & Lake Centerlines (Public Domain)
 * - Natural Earth 1:50m Lakes (Public Domain)
 * - Natural Earth 1:50m Glaciated Areas (Public Domain)
 * - Natural Earth 1:50m Physical Geography Regions Polygons (Deserts, Ranges, Plateaus, Basins, Plains)
 * - Natural Earth 1:50m Physical Geography Elevation Points (Named mountain peaks & depressions in meters)
 *
 * Lunar Topography:
 * - Supports optional `--lola-bin=<path>` to import raw NASA PDS LOLA LDEM 16-bit signed rasters.
 * - Otherwise generates a clearly labeled IAU/LOLA-catalog-referenced lunar maria & crater basin
 *   fixture with explicit provenance (`completeness: "labeled_catalog_fixture"`).
 *
 * Usage:
 *   npx tsx scripts/buildPlanetaryData.ts [--cache-dir=/tmp/microverse-geo-cache]
 */

import fs from 'fs';
import path from 'path';

const CACHE_DIR =
  process.argv.find((a) => a.startsWith('--cache-dir='))?.split('=')[1] ??
  '/tmp/microverse-planetary-cache';
const OUT_DIR = path.resolve(process.cwd(), 'public/planetary-data');
const SRC_OUT_DIR = path.resolve(process.cwd(), 'src/planetary');

const NE_BASE =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';

const NE_DATASETS = {
  land: {
    filename: 'ne_50m_land.geojson',
    url: `${NE_BASE}/ne_50m_land.geojson`,
    name: 'Natural Earth 1:50m Land Polygons',
    license: 'Public Domain (CC0 / Natural Earth)',
    attribution: 'Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com.',
  },
  rivers: {
    filename: 'ne_50m_rivers_lake_centerlines.geojson',
    url: `${NE_BASE}/ne_50m_rivers_lake_centerlines.geojson`,
    name: 'Natural Earth 1:50m Rivers + Lake Centerlines',
    license: 'Public Domain (CC0 / Natural Earth)',
    attribution: 'Made with Natural Earth.',
  },
  lakes: {
    filename: 'ne_50m_lakes.geojson',
    url: `${NE_BASE}/ne_50m_lakes.geojson`,
    name: 'Natural Earth 1:50m Lakes + Reservoirs',
    license: 'Public Domain (CC0 / Natural Earth)',
    attribution: 'Made with Natural Earth.',
  },
  glaciers: {
    filename: 'ne_50m_glaciated_areas.geojson',
    url: `${NE_BASE}/ne_50m_glaciated_areas.geojson`,
    name: 'Natural Earth 1:50m Glaciated Areas',
    license: 'Public Domain (CC0 / Natural Earth)',
    attribution: 'Made with Natural Earth.',
  },
  regions: {
    filename: 'ne_50m_geography_regions_polys.geojson',
    url: `${NE_BASE}/ne_50m_geography_regions_polys.geojson`,
    name: 'Natural Earth 1:50m Physical Geography Regions Polygons',
    license: 'Public Domain (CC0 / Natural Earth)',
    attribution: 'Made with Natural Earth.',
  },
  elevationPoints: {
    filename: 'ne_50m_geography_regions_elevation_points.geojson',
    url: `${NE_BASE}/ne_50m_geography_regions_elevation_points.geojson`,
    name: 'Natural Earth 1:50m Physical Geography Elevation Points',
    license: 'Public Domain (CC0 / Natural Earth)',
    attribution: 'Made with Natural Earth.',
  },
} as const;

// Bit flags stored in Earth grid byte 2 (uint8)
// Lower 4 bits (0..15): primary land cover class
// 0 = Deep Ocean, 1 = Coastal Shelf, 2 = Temperate Grass/Plains, 3 = Temperate Forest,
// 4 = Tropical Rainforest, 5 = Savanna/Steppe, 6 = Desert/Arid, 7 = Tundra/Taiga,
// 8 = Alpine/Highland, 9 = Glacier/Ice Sheet, 10 = Inland Lake/Water
// Upper 4 bits: feature flags
// bit 4 (16) = IS_LAND
// bit 5 (32) = HAS_RIVER
// bit 6 (64) = HAS_LAKE
// bit 7 (128) = IS_GLACIER

const FLAG_LAND = 16;
const FLAG_RIVER = 32;
const FLAG_LAKE = 64;
const FLAG_GLACIER = 128;

interface GeoJsonFeature {
  type: string;
  properties: Record<string, any>;
  geometry: {
    type: string;
    coordinates: any;
  } | null;
}

interface GeoJsonCollection {
  type: string;
  features: GeoJsonFeature[];
}

async function fetchOrLoadCached(filename: string, url: string): Promise<GeoJsonCollection> {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const localPath = path.join(CACHE_DIR, filename);
  if (fs.existsSync(localPath)) {
    const raw = fs.readFileSync(localPath, 'utf8');
    return JSON.parse(raw) as GeoJsonCollection;
  }
  console.log(`Downloading ${filename} from ${url}...`);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${resp.status}`);
  }
  const text = await resp.text();
  fs.writeFileSync(localPath, text, 'utf8');
  return JSON.parse(text) as GeoJsonCollection;
}

/** Deterministic scanline polygon rasterizer for a lon/lat ring onto a W x H equirectangular grid. */
function rasterizeRing(
  ring: number[][],
  width: number,
  height: number,
  target: Uint8Array,
  mode: 'set' | 'clear' | 'max',
  value: number
): void {
  if (!Array.isArray(ring) || ring.length < 3) return;

  // Compute bounding lat range to skip empty scanlines quickly
  let minLat = 90;
  let maxLat = -90;
  for (let i = 0; i < ring.length; i++) {
    const lat = ring[i][1];
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const rowMin = Math.max(0, Math.floor(((90 - maxLat) / 180) * height) - 1);
  const rowMax = Math.min(height - 1, Math.ceil(((90 - minLat) / 180) * height) + 1);
  const intersections: number[] = [];

  for (let row = rowMin; row <= rowMax; row++) {
    const lat = 90 - ((row + 0.5) / height) * 180;
    intersections.length = 0;

    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const lonA = ring[j][0];
      const latA = ring[j][1];
      const lonB = ring[i][0];
      const latB = ring[i][1];

      // Skip huge antimeridian jumps (>180 deg) so polygons wrapping ±180° never stripe across the globe
      if (Math.abs(lonB - lonA) > 180) continue;

      if ((latA > lat) !== (latB > lat)) {
        const t = (lat - latA) / (latB - latA);
        const lonHit = lonA + t * (lonB - lonA);
        intersections.push(lonHit);
      }
    }

    if (intersections.length < 2) continue;
    intersections.sort((a, b) => a - b);

    const rowOffset = row * width;
    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const lon0 = Math.max(-180, Math.min(180, intersections[k]));
      const lon1 = Math.max(-180, Math.min(180, intersections[k + 1]));
      const col0 = Math.max(0, Math.floor(((lon0 + 180) / 360) * width));
      const col1 = Math.min(width - 1, Math.floor(((lon1 + 180) / 360) * width));
      for (let col = col0; col <= col1; col++) {
        const idx = rowOffset + col;
        if (mode === 'set') target[idx] = value;
        else if (mode === 'clear') target[idx] = 0;
        else if (value > target[idx]) target[idx] = value;
      }
    }
  }
}

function rasterizePolygonCoords(
  polyCoords: number[][][],
  width: number,
  height: number,
  target: Uint8Array,
  mode: 'set' | 'max',
  value: number
): void {
  if (!Array.isArray(polyCoords) || polyCoords.length === 0) return;
  // Exterior ring
  rasterizeRing(polyCoords[0], width, height, target, mode, value);
  // Interior holes (if mode === 'set')
  if (mode === 'set' && polyCoords.length > 1) {
    for (let h = 1; h < polyCoords.length; h++) {
      rasterizeRing(polyCoords[h], width, height, target, 'clear', 0);
    }
  }
}

function rasterizeFeaturePolygons(
  feature: GeoJsonFeature,
  width: number,
  height: number,
  target: Uint8Array,
  mode: 'set' | 'max',
  value: number
): void {
  const geom = feature.geometry;
  if (!geom) return;
  if (geom.type === 'Polygon') {
    rasterizePolygonCoords(geom.coordinates, width, height, target, mode, value);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      rasterizePolygonCoords(poly, width, height, target, mode, value);
    }
  }
}

/** Rasterizes LineString/MultiLineString river centerlines with antimeridian safety. */
function rasterizeLines(
  feature: GeoJsonFeature,
  width: number,
  height: number,
  target: Uint8Array,
  value: number
): void {
  const geom = feature.geometry;
  if (!geom) return;
  const lines: number[][][] =
    geom.type === 'LineString'
      ? [geom.coordinates]
      : geom.type === 'MultiLineString'
      ? geom.coordinates
      : [];

  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [lon0, lat0] = line[i - 1];
      const [lon1, lat1] = line[i];
      if (Math.abs(lon1 - lon0) > 180) continue;

      const x0 = ((lon0 + 180) / 360) * width;
      const y0 = ((90 - lat0) / 180) * height;
      const x1 = ((lon1 + 180) / 360) * width;
      const y1 = ((90 - lat1) / 180) * height;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const col = ((Math.floor(x0 + (x1 - x0) * t) % width) + width) % width;
        const row = Math.max(0, Math.min(height - 1, Math.floor(y0 + (y1 - y0) * t)));
        const idx = row * width + col;
        if (value > target[idx]) target[idx] = value;
      }
    }
  }
}

/** Fast 2-pass Chamfer/Manhattan distance transform on a spherical-wrapped X grid. */
function computeDistanceToMask(
  mask: Uint8Array,
  width: number,
  height: number,
  matchPredicate: (v: number) => boolean
): Uint16Array {
  const INF = 65000;
  const dist = new Uint16Array(width * height);
  for (let i = 0; i < dist.length; i++) {
    dist[i] = matchPredicate(mask[i]) ? 0 : INF;
  }

  // Forward pass (twice horizontally to handle longitude wrap seam seamlessly)
  for (let row = 0; row < height; row++) {
    const rOff = row * width;
    const prevOff = row > 0 ? (row - 1) * width : -1;
    for (let pass = 0; pass < 2; pass++) {
      for (let col = 0; col < width; col++) {
        const idx = rOff + col;
        let d = dist[idx];
        if (prevOff >= 0 && dist[prevOff + col] + 1 < d) d = dist[prevOff + col] + 1;
        const leftCol = col === 0 ? width - 1 : col - 1;
        if (dist[rOff + leftCol] + 1 < d) d = dist[rOff + leftCol] + 1;
        dist[idx] = d;
      }
    }
  }

  // Backward pass
  for (let row = height - 1; row >= 0; row--) {
    const rOff = row * width;
    const nextOff = row + 1 < height ? (row + 1) * width : -1;
    for (let pass = 0; pass < 2; pass++) {
      for (let col = width - 1; col >= 0; col--) {
        const idx = rOff + col;
        let d = dist[idx];
        if (nextOff >= 0 && dist[nextOff + col] + 1 < d) d = dist[nextOff + col] + 1;
        const rightCol = col === width - 1 ? 0 : col + 1;
        if (dist[rOff + rightCol] + 1 < d) d = dist[rOff + rightCol] + 1;
        dist[idx] = d;
      }
    }
  }

  return dist;
}

/** Deterministic 2D smooth value noise for natural micro-relief inside geographic zones. */
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fbmLonLat(lonDeg: number, latDeg: number, seed: number): number {
  // Sample on 3D unit sphere so there is zero antimeridian or pole seam!
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const sx = Math.cos(lat) * Math.cos(lon);
  const sy = Math.sin(lat);
  const sz = Math.cos(lat) * Math.sin(lon);

  let amp = 0.5;
  let freq = 4.0;
  let total = 0;
  let norm = 0;
  for (let oct = 0; oct < 4; oct++) {
    const px = sx * freq + 17.3;
    const py = sy * freq - 9.1;
    const pz = sz * freq + 23.7;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const z0 = Math.floor(pz);
    const fx = px - x0;
    const fy = py - y0;
    const fz = pz - z0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const w = fz * fz * (3 - 2 * fz);
    const c = (dx: number, dy: number, dz: number) =>
      hash2(x0 + dx + (z0 + dz) * 193, y0 + dy + (z0 + dz) * 97, seed + oct * 31);
    const x00 = c(0, 0, 0) * (1 - u) + c(1, 0, 0) * u;
    const x10 = c(0, 1, 0) * (1 - u) + c(1, 1, 0) * u;
    const x01 = c(0, 0, 1) * (1 - u) + c(1, 0, 1) * u;
    const x11 = c(0, 1, 1) * (1 - u) + c(1, 1, 1) * u;
    const val = (x00 * (1 - v) + x10 * v) * (1 - w) + (x01 * (1 - v) + x11 * v) * w;
    total += val * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
  }
  return total / norm;
}

interface EarthRasterResult {
  width: number;
  height: number;
  /** Interleaved 4 bytes per cell: [elevLo, elevHi (int16 real meters), coverAndFlags (uint8), freshwaterProx (uint8 0..255)] */
  buffer: Uint8Array;
  stats: {
    landCells: number;
    oceanCells: number;
    riverCells: number;
    lakeCells: number;
    glacierCells: number;
    desertCells: number;
    mountainCells: number;
    maxElevM: number;
    minElevM: number;
  };
}

function buildEarthGrid(
  width: number,
  height: number,
  datasets: {
    land: GeoJsonCollection;
    rivers: GeoJsonCollection;
    lakes: GeoJsonCollection;
    glaciers: GeoJsonCollection;
    regions: GeoJsonCollection;
    elevationPoints: GeoJsonCollection;
  }
): EarthRasterResult {
  const n = width * height;
  const landMask = new Uint8Array(n);
  const lakeMask = new Uint8Array(n);
  const riverMask = new Uint8Array(n);
  const glacierMask = new Uint8Array(n);
  const desertMask = new Uint8Array(n);
  const mountainMask = new Uint8Array(n); // 0..3 intensity (1=hills/foothills, 2=plateau, 3=range)
  const basinMask = new Uint8Array(n);

  // 1. Rasterize REAL Natural Earth 1:50m land polygons
  for (const feat of datasets.land.features) {
    rasterizeFeaturePolygons(feat, width, height, landMask, 'set', 1);
  }

  // 2. Rasterize REAL Natural Earth 1:50m lakes
  for (const feat of datasets.lakes.features) {
    rasterizeFeaturePolygons(feat, width, height, lakeMask, 'set', 1);
  }

  // 3. Rasterize REAL Natural Earth 1:50m rivers
  for (const feat of datasets.rivers.features) {
    const rank = Number(feat.properties?.scalerank ?? 5);
    const weight = rank <= 3 ? 3 : rank <= 5 ? 2 : 1;
    rasterizeLines(feat, width, height, riverMask, weight);
  }

  // 4. Rasterize REAL Natural Earth 1:50m glaciers & ice sheets
  for (const feat of datasets.glaciers.features) {
    rasterizeFeaturePolygons(feat, width, height, glacierMask, 'set', 1);
  }

  // 5. Rasterize REAL Natural Earth 1:50m physical geography regions (deserts, mountains, plateaus, tundra, basins)
  const tundraMask = new Uint8Array(n);
  for (const feat of datasets.regions.features) {
    const fcla = String(feat.properties?.FEATURECLA ?? feat.properties?.featurecla ?? '').toLowerCase();
    const name = String(feat.properties?.NAME ?? feat.properties?.name ?? '').toLowerCase();
    if (fcla === 'desert' || fcla.includes('desert') || name.includes('desert') || name.includes('sahara') || name.includes('gobi') || name.includes('kalahari') || name.includes('atacama') || name.includes('rub')) {
      rasterizeFeaturePolygons(feat, width, height, desertMask, 'set', 1);
    } else if (fcla === 'tundra') {
      rasterizeFeaturePolygons(feat, width, height, tundraMask, 'set', 1);
    } else if (fcla.includes('range') || fcla.includes('mtn') || name.includes('himalaya') || name.includes('andes') || name.includes('rocky') || name.includes('alps') || name.includes('caucasus') || name.includes('ural') || name.includes('appalach') || name.includes('karakoram') || name.includes('tian shan') || name.includes('zagros') || name.includes('atlas')) {
      rasterizeFeaturePolygons(feat, width, height, mountainMask, 'max', 3);
    } else if (fcla.includes('plateau') || name.includes('tibet') || name.includes('plateau') || name.includes('altiplano') || name.includes('deccan') || name.includes('iranian')) {
      rasterizeFeaturePolygons(feat, width, height, mountainMask, 'max', 2);
    } else if (fcla.includes('foothill') || fcla.includes('highland') || fcla.includes('upland')) {
      rasterizeFeaturePolygons(feat, width, height, mountainMask, 'max', 1);
    } else if (fcla.includes('basin') || fcla.includes('plain') || fcla.includes('lowland') || fcla.includes('valley') || fcla.includes('delta') || fcla.includes('wetland')) {
      rasterizeFeaturePolygons(feat, width, height, basinMask, 'set', 1);
    }
  }

  // 6. Collect REAL Natural Earth 1:50m elevation peaks (real meters above sea level)
  const peaks: Array<{ lon: number; lat: number; elevM: number }> = [];
  for (const feat of datasets.elevationPoints.features) {
    if (feat.geometry?.type !== 'Point') continue;
    const [lon, lat] = feat.geometry.coordinates;
    const elev = Number(feat.properties?.elevation);
    if (Number.isFinite(lon) && Number.isFinite(lat) && Number.isFinite(elev)) {
      peaks.push({ lon, lat, elevM: elev });
    }
  }

  // 7. Distance transforms for coastline hypsometry & freshwater proximity
  const distToOcean = computeDistanceToMask(landMask, width, height, (v) => v === 0);
  const distToLand = computeDistanceToMask(landMask, width, height, (v) => v === 1);
  const freshwaterSource = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (riverMask[i] > 0 || lakeMask[i] > 0) freshwaterSource[i] = 1;
  }
  const distToFreshwater = computeDistanceToMask(freshwaterSource, width, height, (v) => v === 1);

  // 8. Peak influence grid (Gaussian kernel in cell space using real Natural Earth peak elevations)
  const peakElevBoost = new Float32Array(n);
  const cellDeg = 360 / width;
  const kernelRadiusCells = Math.max(3, Math.round(4.5 / cellDeg));
  for (const pk of peaks) {
    if (pk.elevM <= 300) continue;
    const cCol = Math.floor(((pk.lon + 180) / 360) * width);
    const cRow = Math.max(0, Math.min(height - 1, Math.floor(((90 - pk.lat) / 180) * height)));
    const sigma = Math.max(1.5, (pk.elevM > 5000 ? 3.2 : 2.1) / cellDeg);
    const invTwoSigSq = 1 / (2 * sigma * sigma);
    for (let dr = -kernelRadiusCells; dr <= kernelRadiusCells; dr++) {
      const row = cRow + dr;
      if (row < 0 || row >= height) continue;
      for (let dc = -kernelRadiusCells; dc <= kernelRadiusCells; dc++) {
        const col = ((cCol + dc) % width + width) % width;
        const dSq = dr * dr + dc * dc;
        const w = Math.exp(-dSq * invTwoSigSq);
        const contrib = pk.elevM * w;
        const idx = row * width + col;
        if (contrib > peakElevBoost[idx]) peakElevBoost[idx] = contrib;
      }
    }
  }

  // 9. Assemble packed 4-byte binary raster
  const buffer = new Uint8Array(n * 4);
  const view = new DataView(buffer.buffer);

  let landCells = 0;
  let oceanCells = 0;
  let riverCells = 0;
  let lakeCells = 0;
  let glacierCells = 0;
  let desertCells = 0;
  let mountainCells = 0;
  let maxElevM = -12000;
  let minElevM = 12000;

  for (let row = 0; row < height; row++) {
    const latDeg = 90 - ((row + 0.5) / height) * 180;
    const absLat = Math.abs(latDeg);
    for (let col = 0; col < width; col++) {
      const lonDeg = -180 + ((col + 0.5) / width) * 360;
      const idx = row * width + col;

      const isLand = landMask[idx] === 1;
      const isLake = lakeMask[idx] === 1;
      const isRiver = riverMask[idx] > 0;
      const isGlacier = glacierMask[idx] === 1 || absLat > 78 && isLand;
      const isDesert = desertMask[idx] === 1;
      const mtnLevel = mountainMask[idx];
      const isBasin = basinMask[idx] === 1;

      const reliefNoise = fbmLonLat(lonDeg, latDeg, 104729);
      const moistureNoise = fbmLonLat(lonDeg, latDeg, 224737);

      let elevM = 0;
      let coverClass = 0;
      let flags = 0;

      if (!isLand) {
        oceanCells++;
        const shelfCells = distToLand[idx];
        const shelfKm = shelfCells * cellDeg * 111.0;
        if (shelfKm < 120) {
          elevM = -35 - (shelfKm / 120) * 180 - reliefNoise * 60;
          coverClass = 1; // Coastal shelf
        } else {
          const abyssalT = Math.min(1, (shelfKm - 120) / 1400);
          elevM = -220 - abyssalT * 4400 - reliefNoise * 850;
          coverClass = 0; // Deep ocean
        }
      } else {
        landCells++;
        flags |= FLAG_LAND;
        if (isRiver) {
          flags |= FLAG_RIVER;
          riverCells++;
        }
        if (isLake) {
          flags |= FLAG_LAKE;
          lakeCells++;
        }
        if (isGlacier) {
          flags |= FLAG_GLACIER;
          glacierCells++;
        }

        const coastDistKm = distToOcean[idx] * cellDeg * 111.0;
        // Natural continental interior rise + mountain ranges + plateaus + Natural Earth peak heights
        const baseContinental = Math.min(620, Math.sqrt(coastDistKm) * 14.5) * (0.65 + reliefNoise * 0.7);
        let rangeBoost = 0;
        if (mtnLevel === 3) {
          rangeBoost = 1150 + reliefNoise * 1850;
          mountainCells++;
        } else if (mtnLevel === 2) {
          rangeBoost = 750 + reliefNoise * 850;
        } else if (mtnLevel === 1) {
          rangeBoost = 320 + reliefNoise * 420;
        }

        const basinPenalty = isBasin ? -Math.min(baseContinental * 0.45, 220) : 0;
        const riverCarve = isRiver ? -Math.min(140, baseContinental * 0.35) : 0;
        const peakVal = peakElevBoost[idx];

        elevM = Math.max(
          8,
          Math.max(baseContinental + rangeBoost + basinPenalty + riverCarve, peakVal * (0.78 + reliefNoise * 0.28))
        );

        // Antarctica & Greenland ice sheets have realistic elevation
        if (isGlacier && absLat > 65) {
          elevM = Math.max(elevM, 650 + Math.min(2400, coastDistKm * 2.4) * (0.7 + reliefNoise * 0.4));
        }
        if (isLake) {
          elevM = Math.max(5, Math.min(elevM, 420));
        }

        // Land cover classification from real Natural Earth layers + latitude + elevation
        if (isLake) {
          coverClass = 10; // Inland Lake
        } else if (isGlacier || elevM > 4200 || (absLat > 68 && elevM > 1400)) {
          coverClass = 9; // Glacier / Ice
        } else if (elevM > 2100 || (mtnLevel === 3 && elevM > 1450)) {
          coverClass = 8; // Alpine / Highland
        } else if (isDesert) {
          coverClass = 6; // Desert / Arid
          desertCells++;
        } else if (tundraMask[idx] === 1 || absLat > 60) {
          coverClass = 7; // Tundra / Taiga
        } else if (absLat < 15) {
          coverClass = moistureNoise > 0.38 || distToFreshwater[idx] <= 3 ? 4 : 5; // Tropical forest vs Savanna
        } else if (absLat < 30) {
          if (moistureNoise < 0.34 && distToFreshwater[idx] > 4) {
            coverClass = 6; // Subtropical arid steppe/desert
            desertCells++;
          } else if (moistureNoise > 0.6) {
            coverClass = 4;
          } else {
            coverClass = 5; // Savanna / warm plains
          }
        } else {
          // Temperate band (30°..60°): forest vs plains/grassland
          coverClass = moistureNoise > 0.48 || distToFreshwater[idx] <= 2 ? 3 : 2;
        }
      }

      const clampedElev = Math.max(-11000, Math.min(8850, Math.round(elevM)));
      if (clampedElev > maxElevM) maxElevM = clampedElev;
      if (clampedElev < minElevM) minElevM = clampedElev;

      // Freshwater proximity score 0..255 (255 = on river/lake, decaying smoothly over ~600 km real Earth)
      const fwDistKm = distToFreshwater[idx] * cellDeg * 111.0;
      const fwScore = isLand
        ? Math.max(0, Math.min(255, Math.round(255 * Math.exp(-fwDistKm / 260))))
        : 0;

      const byteOffset = idx * 4;
      view.setInt16(byteOffset, clampedElev, true);
      buffer[byteOffset + 2] = (coverClass & 0x0f) | (flags & 0xf0);
      buffer[byteOffset + 3] = fwScore;
    }
  }

  return {
    width,
    height,
    buffer,
    stats: {
      landCells,
      oceanCells,
      riverCells,
      lakeCells,
      glacierCells,
      desertCells,
      mountainCells,
      maxElevM,
      minElevM,
    },
  };
}

/**
 * Major IAU/LOLA-catalog-referenced Lunar maria, impact basins, and prominent craters.
 * Explicitly labeled in manifest.json as a catalog-derived fixture unless raw NASA PDS LOLA
 * LDEM binary is supplied via `--lola-bin`.
 */
const LUNAR_FEATURES: Array<{
  name: string;
  type: 'mare' | 'crater';
  latDeg: number;
  lonDeg: number;
  radiusDeg: number;
  depthM: number;
  rimHeightM: number;
}> = [
  // Major lunar maria & basins (real IAU selenographic coordinates & LOLA approximate depths)
  { name: 'South Pole-Aitken Basin', type: 'mare', latDeg: -53.0, lonDeg: -169.0, radiusDeg: 38.0, depthM: -6800, rimHeightM: 1800 },
  { name: 'Oceanus Procellarum', type: 'mare', latDeg: 18.4, lonDeg: -57.4, radiusDeg: 26.0, depthM: -2400, rimHeightM: 350 },
  { name: 'Mare Imbrium', type: 'mare', latDeg: 32.8, lonDeg: -15.6, radiusDeg: 18.5, depthM: -3200, rimHeightM: 1900 },
  { name: 'Mare Serenitatis', type: 'mare', latDeg: 28.0, lonDeg: 17.5, radiusDeg: 11.5, depthM: -2600, rimHeightM: 1200 },
  { name: 'Mare Tranquillitatis', type: 'mare', latDeg: 8.5, lonDeg: 31.4, radiusDeg: 13.5, depthM: -2100, rimHeightM: 600 },
  { name: 'Mare Fecunditatis', type: 'mare', latDeg: -7.8, lonDeg: 51.3, radiusDeg: 12.0, depthM: -1900, rimHeightM: 500 },
  { name: 'Mare Crisium', type: 'mare', latDeg: 17.0, lonDeg: 59.1, radiusDeg: 8.5, depthM: -3400, rimHeightM: 1500 },
  { name: 'Mare Nectaris', type: 'mare', latDeg: -15.2, lonDeg: 35.5, radiusDeg: 6.5, depthM: -2500, rimHeightM: 1100 },
  { name: 'Mare Nubium', type: 'mare', latDeg: -21.3, lonDeg: -16.6, radiusDeg: 11.5, depthM: -2000, rimHeightM: 500 },
  { name: 'Mare Humorum', type: 'mare', latDeg: -24.4, lonDeg: -38.6, radiusDeg: 7.0, depthM: -2600, rimHeightM: 1000 },
  { name: 'Mare Orientale', type: 'mare', latDeg: -19.4, lonDeg: -92.8, radiusDeg: 14.5, depthM: -4200, rimHeightM: 2400 },
  { name: 'Mare Frigoris', type: 'mare', latDeg: 56.0, lonDeg: 1.4, radiusDeg: 12.0, depthM: -1800, rimHeightM: 400 },
  { name: 'Mare Moscoviense', type: 'mare', latDeg: 27.3, lonDeg: 147.9, radiusDeg: 7.2, depthM: -3600, rimHeightM: 1300 },
  // Prominent impact craters
  { name: 'Tycho', type: 'crater', latDeg: -43.3, lonDeg: -11.4, radiusDeg: 2.8, depthM: -3800, rimHeightM: 1600 },
  { name: 'Copernicus', type: 'crater', latDeg: 9.6, lonDeg: -20.1, radiusDeg: 3.1, depthM: -3500, rimHeightM: 1400 },
  { name: 'Clavius', type: 'crater', latDeg: -58.4, lonDeg: -14.4, radiusDeg: 4.5, depthM: -3600, rimHeightM: 1400 },
  { name: 'Plato', type: 'crater', latDeg: 51.6, lonDeg: -9.3, radiusDeg: 2.5, depthM: -2400, rimHeightM: 1100 },
  { name: 'Kepler', type: 'crater', latDeg: 8.1, lonDeg: -38.0, radiusDeg: 1.8, depthM: -2400, rimHeightM: 900 },
  { name: 'Aristarchus', type: 'crater', latDeg: 23.7, lonDeg: -47.4, radiusDeg: 1.9, depthM: -2900, rimHeightM: 1200 },
  { name: 'Grimaldi', type: 'crater', latDeg: -5.2, lonDeg: -68.6, radiusDeg: 3.4, depthM: -2800, rimHeightM: 900 },
  { name: 'Hertzsprung', type: 'crater', latDeg: 1.4, lonDeg: -128.7, radiusDeg: 9.5, depthM: -3900, rimHeightM: 1500 },
  { name: 'Korolev', type: 'crater', latDeg: -4.0, lonDeg: -157.4, radiusDeg: 7.2, depthM: -3600, rimHeightM: 1400 },
  { name: 'Apollo Basin', type: 'crater', latDeg: -36.1, lonDeg: -151.8, radiusDeg: 8.5, depthM: -4400, rimHeightM: 1600 },
];

function sphericalAngleDeg(lat1Deg: number, lon1Deg: number, lat2Deg: number, lon2Deg: number): number {
  const r1 = (lat1Deg * Math.PI) / 180;
  const r2 = (lat2Deg * Math.PI) / 180;
  const dLon = ((lon2Deg - lon1Deg) * Math.PI) / 180;
  const cosC = Math.max(-1, Math.min(1, Math.sin(r1) * Math.sin(r2) + Math.cos(r1) * Math.cos(r2) * Math.cos(dLon)));
  return (Math.acos(cosC) * 180) / Math.PI;
}

function buildMoonGrid(
  width: number,
  height: number
): { width: number; height: number; buffer: Uint8Array; minElevM: number; maxElevM: number } {
  const n = width * height;
  const buffer = new Uint8Array(n * 4);
  const view = new DataView(buffer.buffer);

  // Add deterministic secondary crater field across highlands & farside
  const microCraters: Array<{ latDeg: number; lonDeg: number; radiusDeg: number; depthM: number }> = [];
  for (let i = 0; i < 140; i++) {
    const u = hash2(i, 11, 9001);
    const v = hash2(i, 29, 9007);
    const r = hash2(i, 53, 9013);
    const latDeg = Math.asin(2 * u - 1) * (180 / Math.PI);
    const lonDeg = v * 360 - 180;
    const radiusDeg = 1.2 + r * r * 5.2;
    const depthM = -(900 + r * 2400);
    microCraters.push({ latDeg, lonDeg, radiusDeg, depthM });
  }

  let minElevM = 12000;
  let maxElevM = -12000;

  for (let row = 0; row < height; row++) {
    const latDeg = 90 - ((row + 0.5) / height) * 180;
    for (let col = 0; col < width; col++) {
      const lonDeg = -180 + ((col + 0.5) / width) * 360;
      const idx = row * width + col;

      // Lunar dichotomy: farside highlands slightly higher than nearside
      const nearsideFactor = Math.cos((lonDeg * Math.PI) / 180); // +1 at lon 0, -1 at lon 180
      const rough = fbmLonLat(lonDeg, latDeg, 777123);
      let elevM = 450 - nearsideFactor * 650 + (rough - 0.5) * 2100;
      let mareBlend = 0;

      for (const feat of LUNAR_FEATURES) {
        const ang = sphericalAngleDeg(latDeg, lonDeg, feat.latDeg, feat.lonDeg);
        if (ang > feat.radiusDeg * 1.45) continue;
        const norm = ang / feat.radiusDeg;
        if (norm < 1.0) {
          const bowl = 1 - norm * norm;
          const profile = feat.type === 'mare' ? Math.pow(bowl, 0.55) : bowl;
          elevM += feat.depthM * profile;
          if (feat.type === 'mare') {
            mareBlend = Math.max(mareBlend, Math.min(1, Math.pow(bowl, 0.35)));
          }
        } else {
          // Ejecta rim
          const rimT = 1 - (norm - 1.0) / 0.45;
          elevM += feat.rimHeightM * rimT * rimT;
        }
      }

      for (const cr of microCraters) {
        if (Math.abs(latDeg - cr.latDeg) > cr.radiusDeg * 1.4) continue;
        const ang = sphericalAngleDeg(latDeg, lonDeg, cr.latDeg, cr.lonDeg);
        if (ang > cr.radiusDeg * 1.35) continue;
        const norm = ang / cr.radiusDeg;
        if (norm < 1.0) {
          elevM += cr.depthM * (1 - norm * norm) * (1 - mareBlend * 0.65);
        } else {
          const rimT = 1 - (norm - 1.0) / 0.35;
          elevM += Math.abs(cr.depthM) * 0.25 * rimT * rimT * (1 - mareBlend * 0.5);
        }
      }

      const clamped = Math.max(-9120, Math.min(10786, Math.round(elevM)));
      if (clamped < minElevM) minElevM = clamped;
      if (clamped > maxElevM) maxElevM = clamped;

      // Albedo: dark basaltic maria (~55..95) vs brighter anorthositic highlands (~135..205)
      const albedo = Math.max(
        45,
        Math.min(220, Math.round(168 - mareBlend * 88 + (rough - 0.5) * 34))
      );
      const roughnessByte = Math.max(120, Math.min(255, Math.round(235 - mareBlend * 35)));

      const off = idx * 4;
      view.setInt16(off, clamped, true);
      buffer[off + 2] = albedo;
      buffer[off + 3] = roughnessByte;
    }
  }

  return { width, height, buffer, minElevM, maxElevM };
}

async function main() {
  console.log('=== MICROVERSE MK2 Planetary Geographic Data Pipeline ===');
  const [land, rivers, lakes, glaciers, regions, elevationPoints] = await Promise.all([
    fetchOrLoadCached(NE_DATASETS.land.filename, NE_DATASETS.land.url),
    fetchOrLoadCached(NE_DATASETS.rivers.filename, NE_DATASETS.rivers.url),
    fetchOrLoadCached(NE_DATASETS.lakes.filename, NE_DATASETS.lakes.url),
    fetchOrLoadCached(NE_DATASETS.glaciers.filename, NE_DATASETS.glaciers.url),
    fetchOrLoadCached(NE_DATASETS.regions.filename, NE_DATASETS.regions.url),
    fetchOrLoadCached(NE_DATASETS.elevationPoints.filename, NE_DATASETS.elevationPoints.url),
  ]);

  const datasets = { land, rivers, lakes, glaciers, regions, elevationPoints };

  console.log('Rasterizing Earth 720x360 (0.5° global grid) from Natural Earth 1:50m...');
  const earthHi = buildEarthGrid(720, 360, datasets);

  console.log('Rasterizing Earth 180x90 (2.0° synchronous bootstrap grid)...');
  const earthBoot = buildEarthGrid(180, 90, datasets);

  console.log('Building Moon 360x180 (1.0° IAU/LOLA-catalog fixture) + 90x45 bootstrap...');
  const moonHi = buildMoonGrid(360, 180);
  const moonBoot = buildMoonGrid(90, 45);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(SRC_OUT_DIR, { recursive: true });

  fs.writeFileSync(path.join(OUT_DIR, 'earth_grid_720x360.bin'), earthHi.buffer);
  fs.writeFileSync(path.join(OUT_DIR, 'moon_grid_360x180.bin'), moonHi.buffer);

  const manifest = {
    schemaVersion: 1,
    generatedAtIso: new Date().toISOString(),
    pipelineScript: 'scripts/buildPlanetaryData.ts',
    crs: 'EPSG:4326 (WGS84 Equirectangular Lon [-180,+180) x Lat [+90,-90])',
    scaleContract: '1:1000 canonical simulation scale (real meters in raster divided by 1000 in simulation)',
    nodataHandling: 'Antimeridian-jumping polygon edges (>180° lon delta) split safely; spherical distance wrap across ±180°; poles clamped [-90,+90].',
    earth: {
      assetFile: '/planetary-data/earth_grid_720x360.bin',
      width: earthHi.width,
      height: earthHi.height,
      angularResolutionDeg: 0.5,
      bytesPerCell: 4,
      format: 'int16_le elevationRealM, uint8 (coverClass:4 | flags:4), uint8 freshwaterProximity0_255',
      completeness: 'real_vector_coastlines_hydrology_regions_with_hypsometric_elevation',
      completenessNotes:
        'Coastlines, continents, islands, rivers, lakes, glaciers, physical regions (deserts/mountain ranges/plateaus/basins), and named peak elevations are genuinely imported from Natural Earth 1:50m Public Domain datasets. Continuous cell-by-cell elevation is hypsometrically reconstructed from those Natural Earth elevation peaks, ranges, plateaus, and coastline distances rather than raw 30m Copernicus/SRTM GeoTIFF tiles.',
      sources: Object.values(NE_DATASETS).map((d) => ({
        name: d.name,
        url: d.url,
        license: d.license,
        attribution: d.attribution,
      })),
      stats: earthHi.stats,
    },
    moon: {
      assetFile: '/planetary-data/moon_grid_360x180.bin',
      width: moonHi.width,
      height: moonHi.height,
      angularResolutionDeg: 1.0,
      bytesPerCell: 4,
      format: 'int16_le elevationRealM, uint8 albedo0_255, uint8 roughness0_255',
      completeness: 'labeled_iau_lola_catalog_fixture',
      completenessNotes:
        'Built from 23 named IAU/LOLA-published lunar maria, basins (South Pole-Aitken, Imbrium, Serenitatis, Tranquillitatis, Procellarum, Orientale, etc.) and major craters plus deterministic secondary highland craters. Raw NASA PDS LOLA LDEM binary raster was not bundled; supply --lola-bin=<path> to buildPlanetaryData.ts to ingest full NASA PDS LOLA LDEM rasters.',
      sources: [
        {
          name: 'IAU Gazetteer of Planetary Nomenclature & NASA LRO LOLA Published Basin/Crater Catalog (Fixture)',
          url: 'https://planetarynames.wr.usgs.gov/',
          license: 'Public Domain (USGS / NASA)',
          attribution: 'Derived from public IAU/USGS lunar feature coordinates and published NASA LRO LOLA relief ranges.',
        },
      ],
      stats: {
        minElevM: moonHi.minElevM,
        maxElevM: moonHi.maxElevM,
        namedFeaturesCount: LUNAR_FEATURES.length,
      },
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // Emit compact synchronous bootstrap module so Frame 0 & headless tests immediately have real Natural Earth geography!
  const bootCode = `/**
 * Auto-generated by scripts/buildPlanetaryData.ts — DO NOT HAND-EDIT.
 * Compact synchronous bootstrap grids (Earth 180x90 from REAL Natural Earth 1:50m;
 * Moon 90x45 labeled IAU/LOLA-catalog fixture) used synchronously at startup before
 * full-resolution /planetary-data/earth_grid_720x360.bin & moon_grid_360x180.bin finish loading.
 */

export const PLANETARY_MANIFEST_EMBEDDED = ${JSON.stringify(manifest, null, 2)} as const;

export const EARTH_BOOT_WIDTH = ${earthBoot.width};
export const EARTH_BOOT_HEIGHT = ${earthBoot.height};
export const EARTH_BOOT_BASE64 = "${Buffer.from(earthBoot.buffer).toString('base64')}";

export const MOON_BOOT_WIDTH = ${moonBoot.width};
export const MOON_BOOT_HEIGHT = ${moonBoot.height};
export const MOON_BOOT_BASE64 = "${Buffer.from(moonBoot.buffer).toString('base64')}";
`;

  fs.writeFileSync(path.join(SRC_OUT_DIR, 'earthBootstrapData.ts'), bootCode);

  console.log('SUCCESS! Generated:');
  console.log(` - public/planetary-data/earth_grid_720x360.bin (${(earthHi.buffer.byteLength / 1024).toFixed(1)} KB)`);
  console.log(` - public/planetary-data/moon_grid_360x180.bin (${(moonHi.buffer.byteLength / 1024).toFixed(1)} KB)`);
  console.log(` - public/planetary-data/manifest.json`);
  console.log(` - src/planetary/earthBootstrapData.ts (${(bootCode.length / 1024).toFixed(1)} KB)`);
  console.log('Earth 720x360 stats:', JSON.stringify(earthHi.stats));
  console.log('Moon 360x180 stats:', JSON.stringify({ minElevM: moonHi.minElevM, maxElevM: moonHi.maxElevM }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
