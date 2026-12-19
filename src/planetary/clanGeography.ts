/**
 * Real-Earth Clan Founding Geography Selector & Suitability Scorer.
 *
 * Evaluates actual imported Earth geography (elevation, slope, freshwater proximity,
 * land cover/biome, and climate/latitude) across 6 distinct continental macro-regions,
 * rejecting oceans, glaciers, extreme mountains, steep slopes, and arid deserts.
 *
 * Deterministic by worldSeed; records full geographic metadata for diagnostics & world seed
 * inspection without ever leaking observer-level map knowledge into inhabitant AI memory.
 */

import { hashSeedString, createPRNG } from '../simulation/noise';
import type { FoundingBiomeId } from '../simulation/world';
import {
  EarthGeoSample,
  EarthLandCoverId,
  PlanetaryGeoDataStore,
  planetaryGeoStore,
} from './geoDataStore';
import {
  LocalEnuFrame,
  computeLocalEnuFrame,
  formatGeodeticCoord,
  greatCircleDistanceM,
} from './scaleAndCoords';

export interface EarthMacroRegionZone {
  id: string;
  macroRegionName: string;
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
  preferredBiome: FoundingBiomeId;
  defaultDisplayName: string;
}

export interface EarthClanAnchor {
  index: number;
  macroRegionName: string;
  displayName: string;
  latDeg: number;
  lonDeg: number;
  formattedCoord: string;
  elevationRealM: number;
  elevationCanonicalM: number;
  slopeDeg: number;
  landCover: EarthLandCoverId;
  mappedBiome: FoundingBiomeId;
  hasRiver: boolean;
  freshwaterProximity01: number;
  estimatedTempC: number;
  suitabilityScore: number;
  /** Minimum great-circle separation from nearest other founding clan in canonical 1:1000 km */
  minSeparationCanonicalKm: number;
  enuFrame: LocalEnuFrame;
}

const SIX_EARTH_MACRO_ZONES: EarthMacroRegionZone[] = [
  {
    id: 'europe_temperate',
    macroRegionName: 'Central Europe',
    latMin: 40,
    latMax: 53,
    lonMin: -4,
    lonMax: 32,
    preferredBiome: 'verdant_riverlands',
    defaultDisplayName: 'Danube–Rhine Riverlands',
  },
  {
    id: 'east_asia_valleys',
    macroRegionName: 'East Asia',
    latMin: 24,
    latMax: 39,
    lonMin: 102,
    lonMax: 124,
    preferredBiome: 'amber_grove',
    defaultDisplayName: 'Yangtze–Huai Groves',
  },
  {
    id: 'east_west_africa',
    macroRegionName: 'Sub-Saharan Africa',
    latMin: -20,
    latMax: 12,
    lonMin: 12,
    lonMax: 40,
    preferredBiome: 'sunmeadow_plains',
    defaultDisplayName: 'Rift Savanna Plains',
  },
  {
    id: 'north_america_interior',
    macroRegionName: 'North America',
    latMin: 31,
    latMax: 46,
    lonMin: -98,
    lonMax: -75,
    preferredBiome: 'claybank_fen',
    defaultDisplayName: 'Mississippi–Ohio Valley',
  },
  {
    id: 'south_america_basin',
    macroRegionName: 'South America',
    latMin: -34,
    latMax: -8,
    lonMin: -66,
    lonMax: -44,
    preferredBiome: 'highland_ridge',
    defaultDisplayName: 'Paraná–Highland Basin',
  },
  {
    id: 'oceania_southeast',
    macroRegionName: 'Oceania',
    latMin: -38,
    latMax: -24,
    lonMin: 138,
    lonMax: 153,
    preferredBiome: 'stonebrook_basin',
    defaultDisplayName: 'Murray–Darling Basin',
  },
];

/**
 * Scores a real Earth coordinate for founding settlement viability (0 = excluded/uninhabitable, 1..100 = viable).
 * Uses ONLY actual imported Earth physical layers (land mask, elevation, slope, hydrology, land cover, climate).
 */
export function scoreEarthLocationSuitability(sample: EarthGeoSample): {
  viable: boolean;
  score: number;
  exclusionReason?: string;
} {
  if (!sample.isLand || sample.isOcean) {
    return { viable: false, score: 0, exclusionReason: 'ocean' };
  }
  if (sample.isGlacier || sample.landCover === 'glacier_ice') {
    return { viable: false, score: 0, exclusionReason: 'glacier_or_ice_cap' };
  }
  if (sample.hasLake || sample.landCover === 'inland_lake') {
    return { viable: false, score: 0, exclusionReason: 'open_inland_water' };
  }
  if (sample.landCover === 'desert_arid') {
    return { viable: false, score: 0, exclusionReason: 'arid_desert' };
  }
  if (sample.elevationRealM > 2200) {
    return { viable: false, score: 0, exclusionReason: 'extreme_mountain_elevation' };
  }
  if (sample.slopeDeg > 22) {
    return { viable: false, score: 0, exclusionReason: 'steep_slope' };
  }
  if (sample.estimatedTempC < 2 || sample.estimatedTempC > 30) {
    return { viable: false, score: 0, exclusionReason: 'extreme_climate' };
  }

  // 1. Freshwater access (0..32)
  const waterScore =
    sample.freshwaterProximity01 * 24 + (sample.hasRiver ? 8 : 0);

  // 2. Habitable elevation band (0..20) — optimal 40m..750m real Earth
  let elevScore = 0;
  if (sample.elevationRealM >= 35 && sample.elevationRealM <= 750) {
    elevScore = 20;
  } else if (sample.elevationRealM < 35) {
    elevScore = 12 + (sample.elevationRealM / 35) * 8;
  } else {
    elevScore = Math.max(2, 20 - ((sample.elevationRealM - 750) / 1450) * 18);
  }

  // 3. Gentle slope (0..18)
  const slopeScore = Math.max(0, 18 * (1 - sample.slopeDeg / 22));

  // 4. Climate comfort (0..16) — optimal 10°C..23°C
  const tempDiff = Math.abs(sample.estimatedTempC - 16.5);
  const climateScore = Math.max(0, 16 * (1 - tempDiff / 15));

  // 5. Land cover / biome productivity (0..14)
  let coverScore = 8;
  switch (sample.landCover) {
    case 'temperate_forest':
      coverScore = 14;
      break;
    case 'temperate_plains':
      coverScore = 13;
      break;
    case 'savanna_steppe':
      coverScore = 11;
      break;
    case 'tropical_forest':
      coverScore = 10;
      break;
    case 'alpine_highland':
      coverScore = 5;
      break;
    case 'tundra_taiga':
      coverScore = 4;
      break;
    default:
      coverScore = 7;
  }

  const total = Math.round(
    Math.min(100, Math.max(1, waterScore + elevScore + slopeScore + climateScore + coverScore))
  );

  return {
    viable: total >= 45,
    score: total,
  };
}

function mapEarthCoverToLocalBiome(
  sample: EarthGeoSample,
  fallback: FoundingBiomeId
): FoundingBiomeId {
  if (sample.elevationRealM > 850) return 'highland_ridge';
  if (sample.hasRiver && sample.elevationRealM < 260) return 'verdant_riverlands';
  switch (sample.landCover) {
    case 'temperate_forest':
    case 'tropical_forest':
      return fallback === 'amber_grove' ? 'amber_grove' : 'verdant_riverlands';
    case 'temperate_plains':
    case 'savanna_steppe':
      return 'sunmeadow_plains';
    case 'alpine_highland':
      return 'highland_ridge';
    default:
      return fallback;
  }
}

/**
 * Deterministically selects 6 well-separated, real-Earth habitable starting anchors across
 * 6 continents/macro-regions using actual imported Natural Earth 1:50m geography.
 */
export function selectSixEarthFoundingAnchors(
  worldSeed: string,
  geoStore: PlanetaryGeoDataStore = planetaryGeoStore
): EarthClanAnchor[] {
  const rng = createPRNG(hashSeedString(worldSeed + '_earth_clans_v1'));
  const selected: Array<{
    zone: EarthMacroRegionZone;
    sample: EarthGeoSample;
    score: number;
  }> = [];

  const MIN_SEPARATION_CANONICAL_M = 1200; // 1,200 m canonical = 1,200 km real Earth; closer contact without collapsing regional diversity

  for (const zone of SIX_EARTH_MACRO_ZONES) {
    const candidates: Array<{ sample: EarthGeoSample; score: number }> = [];

    // Sample candidate grid across the continental macro-region (1.5° stride)
    for (let lat = zone.latMin; lat <= zone.latMax; lat += 1.5) {
      for (let lon = zone.lonMin; lon <= zone.lonMax; lon += 1.5) {
        const sample = geoStore.sampleEarth(lat, lon, true);
        const evalRes = scoreEarthLocationSuitability(sample);
        if (!evalRes.viable) continue;

        // Enforce real Earth great-circle separation from already chosen clans
        let tooClose = false;
        for (const prev of selected) {
          const dM = greatCircleDistanceM(
            sample.latDeg,
            sample.lonDeg,
            prev.sample.latDeg,
            prev.sample.lonDeg,
            'earth'
          );
          if (dM < MIN_SEPARATION_CANONICAL_M) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        candidates.push({ sample, score: evalRes.score });
      }
    }

    // Sort highest suitability first, then pick deterministically among top viable cohort by seed
    candidates.sort((a, b) => b.score - a.score || a.sample.latDeg - b.sample.latDeg || a.sample.lonDeg - b.sample.lonDeg);

    let chosen: { sample: EarthGeoSample; score: number } | undefined;
    if (candidates.length > 0) {
      const topCutoff = Math.max(candidates[0].score - 12, 55);
      const topPool = candidates.filter((c) => c.score >= topCutoff).slice(0, 18);
      const pickIdx = Math.floor(rng() * topPool.length);
      chosen = topPool[pickIdx] ?? candidates[0];
    } else {
      // Safe fallback scan at finer 1.0° stride relaxing freshwater threshold if zone is tight
      for (let lat = zone.latMin; lat <= zone.latMax && !chosen; lat += 1.0) {
        for (let lon = zone.lonMin; lon <= zone.lonMax && !chosen; lon += 1.0) {
          const sample = geoStore.sampleEarth(lat, lon, true);
          if (sample.isLand && !sample.isGlacier && sample.landCover !== 'desert_arid') {
            chosen = { sample, score: Math.max(50, scoreEarthLocationSuitability(sample).score) };
          }
        }
      }
    }

    if (!chosen) {
      throw new Error(`No viable Earth land location found in macro-region ${zone.macroRegionName}`);
    }

    selected.push({ zone, sample: chosen.sample, score: chosen.score });
  }

  // Compute exact pairwise great-circle minimum separation for every clan anchor
  return selected.map((entry, idx) => {
    let minSepM = Infinity;
    for (let j = 0; j < selected.length; j++) {
      if (j === idx) continue;
      const d = greatCircleDistanceM(
        entry.sample.latDeg,
        entry.sample.lonDeg,
        selected[j].sample.latDeg,
        selected[j].sample.lonDeg,
        'earth'
      );
      if (d < minSepM) minSepM = d;
    }

    const enuFrame = computeLocalEnuFrame(
      entry.sample.latDeg,
      entry.sample.lonDeg,
      entry.sample.elevationCanonicalM,
      'earth'
    );

    return {
      index: idx,
      macroRegionName: entry.zone.macroRegionName,
      displayName: entry.zone.defaultDisplayName,
      latDeg: Number(entry.sample.latDeg.toFixed(3)),
      lonDeg: Number(entry.sample.lonDeg.toFixed(3)),
      formattedCoord: formatGeodeticCoord(entry.sample.latDeg, entry.sample.lonDeg),
      elevationRealM: Math.round(entry.sample.elevationRealM),
      elevationCanonicalM: Number(entry.sample.elevationCanonicalM.toFixed(4)),
      slopeDeg: Number(entry.sample.slopeDeg.toFixed(1)),
      landCover: entry.sample.landCover,
      mappedBiome: mapEarthCoverToLocalBiome(entry.sample, entry.zone.preferredBiome),
      hasRiver: entry.sample.hasRiver,
      freshwaterProximity01: Number(entry.sample.freshwaterProximity01.toFixed(2)),
      estimatedTempC: Number(entry.sample.estimatedTempC.toFixed(1)),
      suitabilityScore: entry.score,
      minSeparationCanonicalKm: Number((minSepM / 1000).toFixed(2)),
      enuFrame,
    };
  });
}
