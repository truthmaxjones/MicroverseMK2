import {
  MaterialId,
  computeBlockMassKg,
  computeItemMassKg,
  getMaterial,
  getMaterialFriction,
  getMaterialLoadCapacity,
  isClimbableMaterial,
  isFluidMaterial,
  isSolidMaterial,
} from './materials';
import { SeededNoise, hashCoords2D, hashCoords3D } from './noise';
import {
  EarthClanAnchor,
  selectSixEarthFoundingAnchors,
} from '../planetary/clanGeography';
import {
  GeodeticCoord,
  Vec3d,
  ecefToGeodetic,
  getSurfaceGravityVector,
  localVoxelToPlanetaryEcef,
} from '../planetary/scaleAndCoords';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 48;
export const WATER_LEVEL = 14;
export const MAX_WATER_VOLUME = 8;

export interface Vec3i {
  x: number;
  y: number;
  z: number;
}

export interface VoxelModification {
  idx: number;
  mat: MaterialId;
  water: number;
}

export interface SerializedChunkMods {
  cx: number;
  cz: number;
  mods: Array<[number, number, number]>; // [localIdx, matId, waterLevel]
}

export interface Chunk {
  cx: number;
  cz: number;
  key: string;
  voxels: Uint8Array;
  water: Uint8Array;
  dirty: boolean;
  modified: boolean;
  lastTouchedTick: number;
}

export interface DynamicObject {
  id: string;
  materialId: MaterialId;
  quantity: number;
  /** True if detached falling full block; false if collectible harvested resource item */
  isFallingBlock: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  massKg: number;
  grounded: boolean;
  ageSec: number;
  integrity: number;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function voxelIndex(lx: number, y: number, lz: number): number {
  return (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

export function worldToChunkCoord(n: number): number {
  return Math.floor(n / CHUNK_SIZE);
}

export function worldToLocalCoord(n: number): number {
  return ((n % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
}

export type FoundingBiomeId =
  | 'verdant_riverlands'
  | 'sunmeadow_plains'
  | 'highland_ridge'
  | 'claybank_fen'
  | 'amber_grove'
  | 'stonebrook_basin';

export interface FoundingRegionSpec {
  index: number;
  id: string;
  name: string;
  biome: FoundingBiomeId;
  x: number;
  z: number;
  baseElevation: number;
  waterOffsetX: number;
  waterOffsetZ: number;
  description: string;
  /** Present on planetary_earth_moon worlds: real Earth founding geography & ENU tangent frame */
  earthAnchor?: EarthClanAnchor;
}

const REGION_BLUEPRINTS: Array<{
  id: string;
  name: string;
  biome: FoundingBiomeId;
  baseElevation: number;
  description: string;
}> = [
  {
    id: 'region_1',
    name: 'Verdant Riverlands',
    biome: 'verdant_riverlands',
    baseElevation: 17,
    description: 'Lush riverside loam with berry thickets and sheltered timber groves.',
  },
  {
    id: 'region_2',
    name: 'Sunmeadow Plains',
    biome: 'sunmeadow_plains',
    baseElevation: 18,
    description: 'Warm sunlit grasslands rich in wild edible flora and clear spring pools.',
  },
  {
    id: 'region_3',
    name: 'Highland Ridge',
    biome: 'highland_ridge',
    baseElevation: 19,
    description: 'Elevated foothill terrace with abundant surface stone and alpine spring water.',
  },
  {
    id: 'region_4',
    name: 'Claybank Fen',
    biome: 'claybank_fen',
    baseElevation: 16,
    description: 'Fertile clay-rich lowlands ringed by reeds, fruiting brambles, and calm water.',
  },
  {
    id: 'region_5',
    name: 'Amber Grove',
    biome: 'amber_grove',
    baseElevation: 18,
    description: 'Dense woodland clearing with tall timber stands, shaded brooks, and berry glades.',
  },
  {
    id: 'region_6',
    name: 'Stonebrook Basin',
    biome: 'stonebrook_basin',
    baseElevation: 17,
    description: 'Sheltered stone-rimmed hollow with mineral scree, clear brook, and mixed forage.',
  },
];

/**
 * Deterministically places 6 geographically separated, viable starting regions
 * on a wide ring (radius ~110..124 blocks, pairwise separation >= 95 blocks)
 * so founding clans begin isolated without immediate contact or overlap.
 * When planetaryAnchors are provided (planetary_earth_moon worlds), binds each
 * local voxel settlement region to its real Earth geodetic anchor & ENU tangent frame.
 */
export function computeFoundingRegions(
  seed: string,
  planetaryAnchors?: EarthClanAnchor[]
): FoundingRegionSpec[] {
  const noise = new SeededNoise(seed);
  const baseAngleOffset = hashCoords2D(17, 31, noise.seedInt + 101) * Math.PI * 2;

  return REGION_BLUEPRINTS.map((bp, idx) => {
    const sectorAngle = baseAngleOffset + (idx * Math.PI * 2) / 6;
    const angleJitter = (hashCoords2D(idx * 13 + 5, 41, noise.seedInt + 203) - 0.5) * 0.22; // ±6.3°
    const radius = 110 + hashCoords2D(idx * 19 + 7, 59, noise.seedInt + 307) * 14; // 110..124 blocks
    const angle = sectorAngle + angleJitter;

    const x = Math.round(Math.cos(angle) * radius);
    const z = Math.round(Math.sin(angle) * radius);

    // Place fresh-water spring 10..12 blocks away from camp center on a deterministic bearing
    const waterBearing = angle + Math.PI * 0.5 + (hashCoords2D(idx, 97, noise.seedInt + 409) - 0.5) * 0.6;
    const waterDist = 10.5 + hashCoords2D(idx, 113, noise.seedInt + 509) * 1.5;
    const waterOffsetX = Math.round(Math.cos(waterBearing) * waterDist);
    const waterOffsetZ = Math.round(Math.sin(waterBearing) * waterDist);

    const anchor = planetaryAnchors?.[idx];
    const biome = anchor ? anchor.mappedBiome : bp.biome;
    const name = anchor ? `${anchor.displayName} (${anchor.macroRegionName})` : bp.name;
    const baseElevation = anchor
      ? Math.max(16, Math.min(21, Math.round(16 + (anchor.elevationRealM / 1800) * 5)))
      : bp.baseElevation;
    const description = anchor
      ? `${anchor.macroRegionName} (${anchor.formattedCoord}, ${anchor.elevationRealM}m, ${anchor.landCover.replace('_', ' ')}). ${bp.description}`
      : bp.description;

    return {
      index: idx,
      id: bp.id,
      name,
      biome,
      x,
      z,
      baseElevation,
      waterOffsetX,
      waterOffsetZ,
      description,
      earthAnchor: anchor,
    };
  });
}

export class VoxelWorld {
  public readonly seed: string;
  public readonly noise: SeededNoise;
  public readonly legacySingleValley: boolean;
  public readonly planetaryMode: boolean;
  public readonly earthAnchors: EarthClanAnchor[];
  public readonly foundingRegions: FoundingRegionSpec[];
  public readonly chunks: Map<string, Chunk> = new Map();
  /** Persistent delta storage for modified chunks, retained even if a distant chunk unloads */
  public readonly persistentMods: Map<string, Map<number, [MaterialId, number]>> = new Map();
  /** Active water cells queued for cellular fluid simulation */
  public readonly activeWater: Set<string> = new Set();
  /** Active physical dynamic objects (falling blocks & dropped resources) */
  public dynamicObjects: DynamicObject[] = [];
  private nextObjId = 1;
  private waterStepCursor = 0;

  constructor(
    seed: string,
    options?: {
      legacySingleValley?: boolean;
      planetaryMode?: boolean;
      savedEarthAnchors?: EarthClanAnchor[];
    }
  ) {
    this.seed = seed;
    this.noise = new SeededNoise(seed);
    this.legacySingleValley = Boolean(options?.legacySingleValley);
    this.planetaryMode = !this.legacySingleValley && options?.planetaryMode !== false;
    this.earthAnchors = this.planetaryMode
      ? options?.savedEarthAnchors && options.savedEarthAnchors.length === 6
        ? options.savedEarthAnchors
        : selectSixEarthFoundingAnchors(seed)
      : [];
    this.foundingRegions = this.legacySingleValley
      ? []
      : computeFoundingRegions(seed, this.planetaryMode ? this.earthAnchors : undefined);
  }

  /**
   * Maps a local voxel position (wx, wy, wz) to its canonical 1:1000 Earth ECEF & geodetic coordinate
   * via the nearest founding settlement's local orthonormal ENU tangent frame.
   */
  public getPlanetaryCoordForLocal(
    wx: number,
    wy: number,
    wz: number
  ): { ecef: Vec3d; geodetic: GeodeticCoord; anchorIndex: number } | null {
    if (!this.planetaryMode || this.foundingRegions.length === 0) return null;
    let bestReg = this.foundingRegions[0];
    let bestDistSq = Infinity;
    for (const reg of this.foundingRegions) {
      if (!reg.earthAnchor) continue;
      const dx = wx - reg.x;
      const dz = wz - reg.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestReg = reg;
      }
    }
    if (!bestReg.earthAnchor) return null;
    const ecef = localVoxelToPlanetaryEcef(
      bestReg.earthAnchor.enuFrame,
      wx,
      wy,
      wz,
      bestReg.x,
      bestReg.baseElevation,
      bestReg.z
    );
    return {
      ecef,
      geodetic: ecefToGeodetic(ecef, 'earth'),
      anchorIndex: bestReg.index,
    };
  }

  /** Returns the true spherical surface-normal gravity vector (m/s²) at a local voxel position. */
  public getLocalSurfaceGravityVector(wx: number, wy: number, wz: number): Vec3d {
    const mapped = this.getPlanetaryCoordForLocal(wx, wy, wz);
    if (!mapped) return { x: 0, y: -9.80665, z: 0 };
    return getSurfaceGravityVector(mapped.ecef, 'earth');
  }

  public getChunk(cx: number, cz: number, generateIfMissing = false): Chunk | undefined {
    const key = chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (!chunk && generateIfMissing) {
      chunk = this.generateChunk(cx, cz);
      this.chunks.set(key, chunk);
    }
    return chunk;
  }

  public getVoxel(wx: number, wy: number, wz: number): MaterialId {
    if (wy < 0) return MaterialId.STONE;
    if (wy >= CHUNK_HEIGHT) return MaterialId.AIR;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return MaterialId.AIR;
    const lx = worldToLocalCoord(wx);
    const lz = worldToLocalCoord(wz);
    return chunk.voxels[voxelIndex(lx, wy, lz)] as MaterialId;
  }

  public getWaterLevel(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_HEIGHT) return 0;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return 0;
    const lx = worldToLocalCoord(wx);
    const lz = worldToLocalCoord(wz);
    return chunk.water[voxelIndex(lx, wy, lz)];
  }

  public setVoxel(
    wx: number,
    wy: number,
    wz: number,
    mat: MaterialId,
    recordMod = true,
    waterVol?: number
  ): boolean {
    if (wy < 1 || wy >= CHUNK_HEIGHT) return false;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz, true)!;
    const lx = worldToLocalCoord(wx);
    const lz = worldToLocalCoord(wz);
    const idx = voxelIndex(lx, wy, lz);

    const actualWater =
      waterVol !== undefined
        ? Math.max(0, Math.min(MAX_WATER_VOLUME, Math.round(waterVol)))
        : mat === MaterialId.WATER
        ? MAX_WATER_VOLUME
        : 0;

    if (chunk.voxels[idx] === mat && chunk.water[idx] === actualWater) {
      return false;
    }

    chunk.voxels[idx] = mat;
    chunk.water[idx] = actualWater;
    chunk.dirty = true;

    if (recordMod) {
      chunk.modified = true;
      const cKey = chunk.key;
      let modMap = this.persistentMods.get(cKey);
      if (!modMap) {
        modMap = new Map();
        this.persistentMods.set(cKey, modMap);
      }
      modMap.set(idx, [mat, actualWater]);
    }

    // Mark neighbor chunks dirty if on chunk edge so face culling stays seamless
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);

    // Wake nearby water cells
    if (mat === MaterialId.WATER || mat === MaterialId.AIR) {
      this.wakeWaterNeighborhood(wx, wy, wz);
    }

    // Check gravity-affected blocks above if a supporting block was removed
    if (mat === MaterialId.AIR && recordMod) {
      this.checkStructuralCollapseAbove(wx, wy, wz);
    }

    return true;
  }

  private markDirty(cx: number, cz: number): void {
    const c = this.chunks.get(chunkKey(cx, cz));
    if (c) c.dirty = true;
  }

  public wakeWaterNeighborhood(wx: number, wy: number, wz: number): void {
    const coords: Array<[number, number, number]> = [
      [wx, wy, wz],
      [wx, wy + 1, wz],
      [wx, wy - 1, wz],
      [wx + 1, wy, wz],
      [wx - 1, wy, wz],
      [wx, wy, wz + 1],
      [wx, wy, wz - 1],
    ];
    for (const [x, y, z] of coords) {
      if (y < 1 || y >= CHUNK_HEIGHT) continue;
      if (this.getVoxel(x, y, z) === MaterialId.WATER || this.getWaterLevel(x, y, z) > 0) {
        this.activeWater.add(`${x},${y},${z}`);
      }
    }
  }

  /** Returns the highest solid (or water) ground Y suitable for standing at (wx, wz). */
  public getSurfaceY(wx: number, wz: number): number {
    const ix = Math.floor(wx);
    const iz = Math.floor(wz);
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const mat = this.getVoxel(ix, y, iz);
      if (isSolidMaterial(mat) && mat !== MaterialId.LEAVES && mat !== MaterialId.WOOD) {
        return y + 1;
      }
    }
    return WATER_LEVEL + 1;
  }

  /** Returns highest solid block Y including constructed blocks, for character physics. */
  public getHighestSolidY(wx: number, wz: number, maxY = CHUNK_HEIGHT - 1): number {
    const ix = Math.floor(wx);
    const iz = Math.floor(wz);
    const top = Math.min(CHUNK_HEIGHT - 1, Math.floor(maxY));
    for (let y = top; y >= 0; y--) {
      const mat = this.getVoxel(ix, y, iz);
      if (isSolidMaterial(mat)) {
        return y + 1;
      }
    }
    return 1;
  }

  /** Checks if an inhabitant can safely stand or climb at integer cell (wx, wy, wz) where feet rest at wy. */
  public isStandable(wx: number, wy: number, wz: number): boolean {
    if (wy < 1 || wy >= CHUNK_HEIGHT - 2) return false;
    const atFeet = this.getVoxel(wx, wy, wz);
    const atHead = this.getVoxel(wx, wy + 1, wz);
    if (isSolidMaterial(atFeet) || isSolidMaterial(atHead)) return false;
    if (isFluidMaterial(atHead)) return false;

    // Ladders allow vertical positioning along solid walls without a floor directly underneath
    if (isClimbableMaterial(atFeet) || isClimbableMaterial(atHead)) {
      return true;
    }

    const below = this.getVoxel(wx, wy - 1, wz);
    if (!isSolidMaterial(below) && !isClimbableMaterial(below)) return false;
    if (isFluidMaterial(atFeet) && this.getWaterLevel(wx, wy, wz) >= 3) return false;
    return true;
  }

  /** Checks whether a voxel coordinate is within drinking reach of fresh water (including low riverbanks). */
  public hasAdjacentWater(wx: number, wy: number, wz: number): Vec3i | null {
    for (let r = 1; r <= 2; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          for (const dy of [-1, -2, 0]) {
            const nx = wx + dx;
            const ny = wy + dy;
            const nz = wz + dz;
            if (this.getVoxel(nx, ny, nz) === MaterialId.WATER && this.getWaterLevel(nx, ny, nz) >= 2) {
              return { x: nx, y: ny, z: nz };
            }
          }
        }
      }
    }
    return null;
  }

  /** Generates a deterministic Earth-like habitable terrain chunk. */
  private generateChunk(cx: number, cz: number): Chunk {
    const voxels = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const water = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const cKey = chunkKey(cx, cz);

    const worldX0 = cx * CHUNK_SIZE;
    const worldZ0 = cz * CHUNK_SIZE;
    const chunkCenterX = worldX0 + CHUNK_SIZE * 0.5;
    const chunkCenterZ = worldZ0 + CHUNK_SIZE * 0.5;

    // Pre-filter founding regions that can influence this chunk (within ~34 blocks of chunk center)
    const nearbyRegions = this.legacySingleValley
      ? []
      : this.foundingRegions.filter(
          (r) => Math.hypot(chunkCenterX - r.x, chunkCenterZ - r.z) <= 36
        );

    // 1. Base heightmap & strata
    const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const riverMask = new Float32Array(CHUNK_SIZE * CHUNK_SIZE);
    const moistureMap = new Float32Array(CHUNK_SIZE * CHUNK_SIZE);
    const regionBiomeMap: Array<FoundingBiomeId | null> = new Array(CHUNK_SIZE * CHUNK_SIZE).fill(null);

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = worldX0 + lx;
        const wz = worldZ0 + lz;
        const colIdx = lz * CHUNK_SIZE + lx;

        // Distance from world origin (0,0)
        const distFromOrigin = Math.hypot(wx, wz);

        // Gently meandering river running through the central valley
        const riverCurve =
          Math.sin(wz * 0.045 + this.noise.value2D(0.1, wz * 0.02, 41) * 1.8) * 7.5 + 13;
        const distToRiver = Math.abs(wx - riverCurve);
        let riverChannel = Math.max(0, 1 - distToRiver / 5.2);

        // Macro hills & small mountains
        const rolling = this.noise.fbm2D(wx * 0.018, wz * 0.018, 4, 2.0, 0.5, 11);
        const ridge = this.noise.ridge2D(wx * 0.011, wz * 0.011, 3, 27);
        const detail = this.noise.fbm2D(wx * 0.065, wz * 0.065, 2, 2.0, 0.45, 53);

        let hFloat: number;
        let localBiome: FoundingBiomeId | null = null;
        let regionMoistureBoost = 0;

        if (this.legacySingleValley) {
          // Preserve Genesis / Operation 2 single-valley terrain bit-for-bit
          const valleyBlend = Math.min(1, Math.max(0, (distFromOrigin - 18) / 36));
          const mountainBoost = Math.pow(Math.max(0, ridge - 0.42), 1.65) * 26 * valleyBlend;

          hFloat =
            17.2 +
            rolling * (3.5 + valleyBlend * 6.5) +
            mountainBoost +
            detail * 1.1;

          if (riverChannel > 0) {
            const carve = riverChannel * riverChannel * 7.2;
            hFloat = hFloat * (1 - riverChannel * 0.45) + (WATER_LEVEL + 1.8) * (riverChannel * 0.45) - carve;
          }

          if (distFromOrigin < 7) {
            const t = 1 - distFromOrigin / 7;
            hFloat = hFloat * (1 - t * 0.65) + 17.0 * (t * 0.65);
          }
        } else {
          // Six-clan world: sweeping wilderness with natural rivers, valleys, hills, and 6 distinct viable biomes
          const mountainBoost = Math.pow(Math.max(0, ridge - 0.46), 1.7) * 22;
          hFloat = 17.4 + rolling * 6.2 + mountainBoost + detail * 1.15;

          // Secondary winding stream across the outer ring
          const outerRiverCurve =
            Math.cos(wx * 0.032 + this.noise.value2D(wx * 0.015, 0.4, 67) * 2.1) * 14 - 42;
          const distToOuterRiver = Math.abs(wz - outerRiverCurve);
          const outerRiverChannel = Math.max(0, 1 - distToOuterRiver / 4.8);
          riverChannel = Math.max(riverChannel, outerRiverChannel);

          if (riverChannel > 0) {
            const carve = riverChannel * riverChannel * 6.8;
            hFloat = hFloat * (1 - riverChannel * 0.45) + (WATER_LEVEL + 1.6) * (riverChannel * 0.45) - carve;
          }

          // Shape each of the 6 separated founding biomes with habitable camp ground + guaranteed fresh spring pond
          for (const region of nearbyRegions) {
            const distToCenter = Math.hypot(wx - region.x, wz - region.z);
            if (distToCenter < 28) {
              localBiome = region.biome;
              // Smoothly temper harsh mountains near the founding region
              const regionBlend = Math.max(0, 1 - distToCenter / 24);
              const gentleTarget = region.baseElevation + rolling * 2.0 + detail * 0.65;
              hFloat = hFloat * (1 - regionBlend * 0.8) + gentleTarget * (regionBlend * 0.8);

              // Flatten the central camp clearing (radius 7.5m) for dry, standable settlement ground
              if (distToCenter < 7.5) {
                const flatT = 1 - distToCenter / 7.5;
                hFloat = hFloat * (1 - flatT * 0.85) + region.baseElevation * (flatT * 0.85);
              }

              // Carve the region's fresh-water spring pond ~10-12m from camp center
              const waterX = region.x + region.waterOffsetX;
              const waterZ = region.z + region.waterOffsetZ;
              const distToSpring = Math.hypot(wx - waterX, wz - waterZ);
              if (distToSpring < 5.6) {
                const pondT = Math.max(0, 1 - distToSpring / 5.6);
                const pondDepth = pondT * pondT * 6.8;
                // Blend smoothly down to WATER_LEVEL - 2 so clean, deep drinkable water pools reliably
                const targetPondY = WATER_LEVEL + 1.4 - pondDepth;
                hFloat = Math.min(hFloat, targetPondY * pondT + hFloat * (1 - pondT));
                riverChannel = Math.max(riverChannel, pondT * 0.95);
                regionMoistureBoost = Math.max(regionMoistureBoost, pondT * 0.55);
              }
            }
          }
        }

        const surfaceY = Math.max(4, Math.min(CHUNK_HEIGHT - 8, Math.round(hFloat)));
        heights[colIdx] = surfaceY;
        riverMask[colIdx] = riverChannel;
        regionBiomeMap[colIdx] = localBiome;
        moistureMap[colIdx] =
          (this.noise.fbm2D(wx * 0.03, wz * 0.03, 3, 2.0, 0.5, 77) + 1) * 0.5 +
          riverChannel * 0.45 +
          regionMoistureBoost +
          (localBiome === 'claybank_fen' || localBiome === 'verdant_riverlands' ? 0.16 : 0);

        // Fill vertical column
        for (let y = 0; y <= surfaceY; y++) {
          let mat = MaterialId.STONE;

          if (y === 0) {
            mat = MaterialId.STONE;
          } else if (y < surfaceY - 3) {
            // Deep stone strata + mineral veins
            mat = this.pickUndergroundMaterial(wx, y, wz);
          } else if (y < surfaceY) {
            // Subsurface layer
            if (surfaceY <= WATER_LEVEL + 1) {
              mat =
                riverChannel > 0.35 || localBiome === 'claybank_fen'
                  ? MaterialId.CLAY
                  : MaterialId.SAND;
            } else if (surfaceY >= 26) {
              mat = MaterialId.STONE;
            } else {
              mat = moistureMap[colIdx] > 0.65 ? MaterialId.FERTILE_SOIL : MaterialId.SOIL;
            }
          } else {
            // Top surface layer with biome-distinct variation
            if (surfaceY < WATER_LEVEL) {
              mat =
                riverChannel > 0.5 || localBiome === 'claybank_fen'
                  ? MaterialId.CLAY
                  : MaterialId.SAND;
            } else if (surfaceY === WATER_LEVEL) {
              mat =
                (riverChannel > 0.4 || localBiome === 'claybank_fen') &&
                hashCoords2D(wx, wz, this.noise.seedInt + 9) > 0.42
                  ? MaterialId.CLAY
                  : MaterialId.SAND;
            } else if (surfaceY >= 27) {
              mat = hashCoords2D(wx, wz, this.noise.seedInt + 13) > 0.35
                ? MaterialId.STONE
                : MaterialId.RAW_STONE;
            } else if (
              (surfaceY >= 24 && Math.abs(detail) > 0.32) ||
              ((localBiome === 'highland_ridge' || localBiome === 'stonebrook_basin') &&
                Math.abs(detail) > 0.46 &&
                surfaceY > WATER_LEVEL + 1)
            ) {
              mat = MaterialId.RAW_STONE;
            } else if (
              (moistureMap[colIdx] > 0.78 && surfaceY <= WATER_LEVEL + 3) ||
              (localBiome === 'claybank_fen' &&
                moistureMap[colIdx] > 0.68 &&
                surfaceY <= WATER_LEVEL + 3)
            ) {
              mat = MaterialId.FERTILE_SOIL;
            } else {
              mat = MaterialId.GRASS;
            }
          }

          voxels[voxelIndex(lx, y, lz)] = mat;
        }

        // Fill water up to WATER_LEVEL
        if (surfaceY < WATER_LEVEL) {
          for (let y = surfaceY + 1; y <= WATER_LEVEL; y++) {
            const idx = voxelIndex(lx, y, lz);
            voxels[idx] = MaterialId.WATER;
            water[idx] = MAX_WATER_VOLUME;
          }
        }
      }
    }

    // 2. Exposed stone outcrops, trees, berry bushes, and edible wild plants
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = worldX0 + lx;
        const wz = worldZ0 + lz;
        const colIdx = lz * CHUNK_SIZE + lx;
        const sy = heights[colIdx];
        const surfaceMat = voxels[voxelIndex(lx, sy, lz)] as MaterialId;
        const localBiome = regionBiomeMap[colIdx];

        if (sy <= WATER_LEVEL || sy >= CHUNK_HEIGHT - 10) continue;

        if (this.legacySingleValley) {
          // Keep a 5.5m radius around origin clear for the legacy founding stockpile & shelter
          if (Math.hypot(wx, wz) < 5.5) continue;
        } else {
          // Keep a 5.5m radius around each founding region's camp center clear for founders & camp
          let insideCampClearing = false;
          for (const region of nearbyRegions) {
            if (Math.hypot(wx - region.x, wz - region.z) < 5.5) {
              insideCampClearing = true;
              break;
            }
          }
          if (insideCampClearing) continue;
        }

        const rTree = hashCoords2D(wx, wz, this.noise.seedInt + 201);
        const rFlora = hashCoords2D(wx, wz, this.noise.seedInt + 307);
        const rRock = hashCoords2D(wx, wz, this.noise.seedInt + 419);

        // Exposed stone boulder outcrops (higher density in Highland Ridge & Stonebrook Basin)
        const rockThreshold =
          localBiome === 'highland_ridge' || localBiome === 'stonebrook_basin' ? 0.968 : 0.982;
        if (
          (surfaceMat === MaterialId.GRASS ||
            surfaceMat === MaterialId.SOIL ||
            surfaceMat === MaterialId.RAW_STONE) &&
          rRock > rockThreshold
        ) {
          voxels[voxelIndex(lx, sy + 1, lz)] = MaterialId.RAW_STONE;
          if (rRock > 0.991 && sy + 2 < CHUNK_HEIGHT) {
            voxels[voxelIndex(lx, sy + 2, lz)] = MaterialId.STONE;
          }
          continue;
        }

        if (surfaceMat !== MaterialId.GRASS && surfaceMat !== MaterialId.FERTILE_SOIL) {
          continue;
        }

        // Procedural Trees (denser in Amber Grove & Verdant Riverlands)
        const forestDensity = (this.noise.fbm2D(wx * 0.04, wz * 0.04, 2, 2.0, 0.5, 91) + 1) * 0.5;
        const biomeTreeBonus =
          localBiome === 'amber_grove'
            ? 0.018
            : localBiome === 'verdant_riverlands'
            ? 0.008
            : localBiome === 'sunmeadow_plains'
            ? -0.006
            : 0;
        const treeThreshold = 0.972 - forestDensity * 0.022 - biomeTreeBonus;
        if (rTree > treeThreshold && (wx & 1) === 0 && (wz & 1) === 0) {
          const trunkHeight = 4 + Math.floor(hashCoords2D(wx, wz, this.noise.seedInt + 211) * 3);
          for (let ty = 1; ty <= trunkHeight; ty++) {
            if (sy + ty < CHUNK_HEIGHT) {
              voxels[voxelIndex(lx, sy + ty, lz)] = MaterialId.WOOD;
            }
          }
          // Rounded voxel canopy
          const canopyBase = sy + trunkHeight - 1;
          for (let dy = 0; dy <= 2; dy++) {
            const rad = dy === 2 ? 1 : 2;
            for (let dz = -rad; dz <= rad; dz++) {
              for (let dx = -rad; dx <= rad; dx++) {
                if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && dy !== 0) continue;
                const nx = lx + dx;
                const nz = lz + dz;
                const ny = canopyBase + dy;
                if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE || ny >= CHUNK_HEIGHT) {
                  continue;
                }
                const idx = voxelIndex(nx, ny, nz);
                if (voxels[idx] === MaterialId.AIR) {
                  voxels[idx] = MaterialId.LEAVES;
                }
              }
            }
          }
          continue;
        }

        // Berry bushes & edible wild plants (richer in Sunmeadow Plains & Verdant Riverlands)
        const aboveIdx = voxelIndex(lx, sy + 1, lz);
        if (voxels[aboveIdx] === MaterialId.AIR) {
          const berryCut = localBiome === 'verdant_riverlands' || localBiome === 'claybank_fen' ? 0.96 : 0.968;
          const plantCut = localBiome === 'sunmeadow_plains' ? 0.915 : 0.935;
          if (rFlora > berryCut) {
            voxels[aboveIdx] = MaterialId.BERRY_BUSH;
          } else if (rFlora > plantCut) {
            voxels[aboveIdx] = MaterialId.WILD_PLANT;
          }
        }
      }
    }

    // Guarantee starter resources so founders never starve or stall on any seed
    if (this.legacySingleValley) {
      if (cx === 0 && cz === 0) {
        const guaranteedSpots: Array<{ lx: number; lz: number; mat: MaterialId }> = [
          { lx: 6, lz: 4, mat: MaterialId.BERRY_BUSH },
          { lx: 5, lz: 6, mat: MaterialId.BERRY_BUSH },
          { lx: 4, lz: 8, mat: MaterialId.WILD_PLANT },
          { lx: 7, lz: 9, mat: MaterialId.WILD_PLANT },
          { lx: 9, lz: 5, mat: MaterialId.BERRY_BUSH },
          { lx: 3, lz: 11, mat: MaterialId.RAW_STONE },
          { lx: 4, lz: 11, mat: MaterialId.RAW_STONE },
          { lx: 2, lz: 4, mat: MaterialId.WOOD },
        ];
        for (const spot of guaranteedSpots) {
          const sy = heights[spot.lz * CHUNK_SIZE + spot.lx];
          if (sy > WATER_LEVEL && sy + 4 < CHUNK_HEIGHT) {
            if (spot.mat === MaterialId.WOOD) {
              for (let ty = 1; ty <= 4; ty++) {
                voxels[voxelIndex(spot.lx, sy + ty, spot.lz)] = MaterialId.WOOD;
              }
              for (let dz = -1; dz <= 1; dz++) {
                for (let dx = -1; dx <= 1; dx++) {
                  const idx = voxelIndex(spot.lx + dx, sy + 4, spot.lz + dz);
                  if (voxels[idx] === MaterialId.AIR) voxels[idx] = MaterialId.LEAVES;
                }
              }
              voxels[voxelIndex(spot.lx, sy + 5, spot.lz)] = MaterialId.LEAVES;
            } else if (voxels[voxelIndex(spot.lx, sy + 1, spot.lz)] === MaterialId.AIR) {
              voxels[voxelIndex(spot.lx, sy + 1, spot.lz)] = spot.mat;
            }
          }
        }
      }
    } else if (nearbyRegions.length > 0) {
      // Place guaranteed starter timber, edible flora, and stone around EACH of the 6 founding regions,
      // oriented away from each region's spring pond so they always land on dry walkable ground.
      for (const region of nearbyRegions) {
        const waterAngle = Math.atan2(region.waterOffsetZ, region.waterOffsetX);
        const regionalSpots: Array<{ angleOffset: number; dist: number; mat: MaterialId }> = [
          { angleOffset: Math.PI * 0.55, dist: 7.5, mat: MaterialId.BERRY_BUSH },
          { angleOffset: Math.PI * 0.72, dist: 8.5, mat: MaterialId.BERRY_BUSH },
          { angleOffset: Math.PI * 0.92, dist: 7.8, mat: MaterialId.WILD_PLANT },
          { angleOffset: Math.PI * 1.12, dist: 8.8, mat: MaterialId.WILD_PLANT },
          { angleOffset: Math.PI * 1.32, dist: 8.0, mat: MaterialId.BERRY_BUSH },
          { angleOffset: Math.PI * 1.50, dist: 9.2, mat: MaterialId.RAW_STONE },
          { angleOffset: Math.PI * 1.60, dist: 9.6, mat: MaterialId.RAW_STONE },
          { angleOffset: Math.PI * 0.80, dist: 11.2, mat: MaterialId.WOOD },
          { angleOffset: Math.PI * 1.22, dist: 11.4, mat: MaterialId.WOOD },
          { angleOffset: Math.PI * 1.42, dist: 12.2, mat: MaterialId.WOOD },
        ];

        for (const spot of regionalSpots) {
          const sx = region.x + Math.round(Math.cos(waterAngle + spot.angleOffset) * spot.dist);
          const sz = region.z + Math.round(Math.sin(waterAngle + spot.angleOffset) * spot.dist);
          if (sx < worldX0 || sx >= worldX0 + CHUNK_SIZE || sz < worldZ0 || sz >= worldZ0 + CHUNK_SIZE) {
            continue;
          }
          const lx = sx - worldX0;
          const lz = sz - worldZ0;
          const sy = heights[lz * CHUNK_SIZE + lx];
          if (sy <= WATER_LEVEL || sy + 5 >= CHUNK_HEIGHT) continue;

          if (spot.mat === MaterialId.WOOD) {
            for (let ty = 1; ty <= 4; ty++) {
              voxels[voxelIndex(lx, sy + ty, lz)] = MaterialId.WOOD;
            }
            for (let dz = -1; dz <= 1; dz++) {
              for (let dx = -1; dx <= 1; dx++) {
                const nx = lx + dx;
                const nz = lz + dz;
                if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE) continue;
                const idx = voxelIndex(nx, sy + 4, nz);
                if (voxels[idx] === MaterialId.AIR) voxels[idx] = MaterialId.LEAVES;
              }
            }
            voxels[voxelIndex(lx, sy + 5, lz)] = MaterialId.LEAVES;
          } else if (voxels[voxelIndex(lx, sy + 1, lz)] === MaterialId.AIR) {
            voxels[voxelIndex(lx, sy + 1, lz)] = spot.mat;
          }
        }
      }
    }

    // 3. Replay any saved persistent modifications for this chunk
    let modified = false;
    const savedMods = this.persistentMods.get(cKey);
    if (savedMods && savedMods.size > 0) {
      modified = true;
      for (const [idx, [mat, wLevel]] of savedMods.entries()) {
        voxels[idx] = mat;
        water[idx] = wLevel;
      }
    }

    return {
      cx,
      cz,
      key: cKey,
      voxels,
      water,
      dirty: true,
      modified,
      lastTouchedTick: 0,
    };
  }

  private pickUndergroundMaterial(wx: number, wy: number, wz: number): MaterialId {
    const nCoal = this.noise.value3D(wx * 0.14, wy * 0.16, wz * 0.14, 601);
    if (nCoal > 0.62 && wy >= 3 && wy <= 16) return MaterialId.COAL;

    const nIron = this.noise.value3D(wx * 0.16, wy * 0.18, wz * 0.16, 709);
    if (nIron > 0.66 && wy >= 2 && wy <= 14) return MaterialId.IRON_ORE;

    const nCopper = this.noise.value3D(wx * 0.15, wy * 0.17, wz * 0.15, 811);
    if (nCopper > 0.68 && wy >= 4 && wy <= 15) return MaterialId.COPPER_ORE;

    const nQuartz = this.noise.value3D(wx * 0.18, wy * 0.2, wz * 0.18, 919);
    if (nQuartz > 0.72 && wy >= 1 && wy <= 11) return MaterialId.QUARTZ;

    if (hashCoords3D(wx, wy, wz, this.noise.seedInt + 997) > 0.88) {
      return MaterialId.RAW_STONE;
    }
    return MaterialId.STONE;
  }

  /**
   * Streams chunks around active focus points (camera + inhabitants)
   * and unloads distant chunks to bound memory usage.
   */
  public syncChunksAround(
    focusPoints: Array<{ x: number; z: number; radius: number }>,
    currentTick: number,
    maxGeneratePerStep = 4
  ): { loaded: string[]; unloaded: string[] } {
    const needed = new Set<string>();
    const toGenerate: Array<{ cx: number; cz: number; distSq: number }> = [];

    for (const fp of focusPoints) {
      const fcx = worldToChunkCoord(fp.x);
      const fcz = worldToChunkCoord(fp.z);
      for (let dz = -fp.radius; dz <= fp.radius; dz++) {
        for (let dx = -fp.radius; dx <= fp.radius; dx++) {
          if (dx * dx + dz * dz > fp.radius * fp.radius + 1) continue;
          const cx = fcx + dx;
          const cz = fcz + dz;
          const key = chunkKey(cx, cz);
          needed.add(key);
          const existing = this.chunks.get(key);
          if (existing) {
            existing.lastTouchedTick = currentTick;
          } else {
            toGenerate.push({ cx, cz, distSq: dx * dx + dz * dz });
          }
        }
      }
    }

    // Prioritize closest missing chunks
    toGenerate.sort((a, b) => a.distSq - b.distSq);
    const loaded: string[] = [];
    const seen = new Set<string>();
    for (const item of toGenerate) {
      if (loaded.length >= maxGeneratePerStep) break;
      const key = chunkKey(item.cx, item.cz);
      if (seen.has(key) || this.chunks.has(key)) continue;
      seen.add(key);
      const chunk = this.generateChunk(item.cx, item.cz);
      chunk.lastTouchedTick = currentTick;
      this.chunks.set(key, chunk);
      loaded.push(key);
      // Mark neighbors dirty so edge faces cull cleanly
      this.markDirty(item.cx - 1, item.cz);
      this.markDirty(item.cx + 1, item.cz);
      this.markDirty(item.cx, item.cz - 1);
      this.markDirty(item.cx, item.cz + 1);
    }

    // Unload chunks far from all focus points (persistentMods stays safely in memory!)
    const unloaded: string[] = [];
    for (const [key, chunk] of this.chunks.entries()) {
      if (!needed.has(key) && currentTick - chunk.lastTouchedTick > 60) {
        this.chunks.delete(key);
        unloaded.push(key);
      }
    }

    return { loaded, unloaded };
  }

  /**
   * Cellular fluid simulation step for active water cells.
   * Water falls under gravity first, then spreads laterally to lower pressure levels.
   */
  public stepWaterSimulation(maxCellsPerStep = 48): void {
    if (this.activeWater.size === 0) return;
    const cells = Array.from(this.activeWater);
    const count = Math.min(maxCellsPerStep, cells.length);

    for (let i = 0; i < count; i++) {
      const key = cells[(this.waterStepCursor + i) % cells.length];
      this.activeWater.delete(key);

      const parts = key.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);

      const mat = this.getVoxel(x, y, z);
      const vol = this.getWaterLevel(x, y, z);
      if (mat !== MaterialId.WATER || vol <= 0) continue;

      // 1. Gravity: flow straight down if space below is air or unsaturated water
      if (y > 1) {
        const belowMat = this.getVoxel(x, y - 1, z);
        const belowVol = this.getWaterLevel(x, y - 1, z);
        if (belowMat === MaterialId.AIR || (belowMat === MaterialId.WATER && belowVol < MAX_WATER_VOLUME)) {
          const capacity = MAX_WATER_VOLUME - (belowMat === MaterialId.WATER ? belowVol : 0);
          const transfer = Math.min(vol, capacity);
          if (transfer > 0) {
            const newBelow = (belowMat === MaterialId.WATER ? belowVol : 0) + transfer;
            const remain = vol - transfer;
            this.setVoxel(x, y - 1, z, MaterialId.WATER, true, newBelow);
            if (remain <= 0) {
              this.setVoxel(x, y, z, MaterialId.AIR, true, 0);
            } else {
              this.setVoxel(x, y, z, MaterialId.WATER, true, remain);
            }
            continue;
          }
        }
      }

      // 2. Lateral spread if volume > 1
      if (vol <= 1) continue;
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      let currentVol = vol;
      for (const [dx, dz] of dirs) {
        if (currentVol <= 1) break;
        const nx = x + dx;
        const nz = z + dz;
        const nMat = this.getVoxel(nx, y, nz);
        const nVol = this.getWaterLevel(nx, y, nz);
        if (nMat === MaterialId.AIR || (nMat === MaterialId.WATER && nVol + 1 < currentVol)) {
          const diff = currentVol - (nMat === MaterialId.WATER ? nVol : 0);
          const flow = Math.max(1, Math.floor(diff / 2));
          if (flow > 0 && currentVol - flow >= 1) {
            currentVol -= flow;
            this.setVoxel(
              nx,
              y,
              nz,
              MaterialId.WATER,
              true,
              (nMat === MaterialId.WATER ? nVol : 0) + flow
            );
          }
        }
      }
      if (currentVol !== vol) {
        this.setVoxel(x, y, z, MaterialId.WATER, true, currentVol);
      }
    }

    this.waterStepCursor = (this.waterStepCursor + count) % Math.max(1, cells.length);
  }

  /**
   * Checks whether a column at (wx, wz) descending from wy reaches solid ground (y <= 1)
   * without encountering an air or fluid gap. Unloaded chunks are treated conservatively as
   * grounded so chunk load/unload order never causes false structural collapse.
   */
  private hasDirectGroundColumn(wx: number, wy: number, wz: number): boolean {
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    if (!this.chunks.has(chunkKey(cx, cz))) return true;
    for (let y = wy; y >= 1; y--) {
      const m = this.getVoxel(wx, y, wz);
      if (!isSolidMaterial(m)) return false;
      if (y <= 2) return true;
    }
    return true;
  }

  /**
   * Deterministic, localized, chunk-boundary-safe structural support evaluation.
   * Returns whether the voxel at (wx, wy, wz) has a valid load path to ground respecting
   * material loadCapacity (max cantilever span) and tree-rooting rules.
   */
  public evaluateVoxelSupport(
    wx: number,
    wy: number,
    wz: number,
    maxVisited = 88
  ): { supported: boolean; reason: string } {
    if (wy <= 1) return { supported: true, reason: 'bedrock_anchor' };
    const cx0 = worldToChunkCoord(wx);
    const cz0 = worldToChunkCoord(wz);
    if (!this.chunks.has(chunkKey(cx0, cz0))) {
      return { supported: true, reason: 'unloaded_chunk_conservative' };
    }

    const startMat = this.getVoxel(wx, wy, wz);
    if (startMat === MaterialId.AIR || isFluidMaterial(startMat)) {
      return { supported: true, reason: 'non_structural' };
    }
    const startDef = getMaterial(startMat);

    // Ladders require either a solid block below or an adjacent solid wall/ladder to anchor to
    if (isClimbableMaterial(startMat)) {
      if (isSolidMaterial(this.getVoxel(wx, wy - 1, wz)) || isClimbableMaterial(this.getVoxel(wx, wy - 1, wz))) {
        return { supported: true, reason: 'ladder_base' };
      }
      const wallDirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of wallDirs) {
        if (isSolidMaterial(this.getVoxel(wx + dx, wy, wz + dz))) {
          return { supported: true, reason: 'ladder_wall_anchor' };
        }
      }
      return { supported: false, reason: 'ladder_unanchored' };
    }

    if (!startDef.behavior.solid) {
      // Biological non-solid ground flora (berries, wild plants, saplings) must rest on solid ground
      const below = this.getVoxel(wx, wy - 1, wz);
      return isSolidMaterial(below)
        ? { supported: true, reason: 'rooted_flora' }
        : { supported: false, reason: 'uprooted_flora' };
    }

    // Gravity-affected granular materials (Sand) require direct vertical solid support
    if (startDef.behavior.gravityAffected) {
      const below = this.getVoxel(wx, wy - 1, wz);
      return isSolidMaterial(below)
        ? { supported: true, reason: 'granular_supported' }
        : { supported: false, reason: 'granular_unsupported' };
    }

    // Fast path: direct continuous solid column down to bedrock
    if (this.hasDirectGroundColumn(wx, wy, wz)) {
      return { supported: true, reason: 'direct_ground_column' };
    }

    // Trees: LEAVES must connect to a rooted WOOD trunk within canopy radius <= 3
    if (startMat === MaterialId.LEAVES) {
      const q: Array<[number, number, number, number]> = [[wx, wy, wz, 0]];
      const visited = new Set<string>([`${wx},${wy},${wz}`]);
      while (q.length > 0 && visited.size < maxVisited) {
        const [x, y, z, dist] = q.shift()!;
        if (dist > 3) continue;
        const dirs: Array<[number, number, number]> = [
          [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0],
        ];
        for (const [dx, dy, dz] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          const nz = z + dz;
          if (!this.chunks.has(chunkKey(worldToChunkCoord(nx), worldToChunkCoord(nz)))) {
            return { supported: true, reason: 'chunk_border_conservative' };
          }
          const k = `${nx},${ny},${nz}`;
          if (visited.has(k)) continue;
          const m = this.getVoxel(nx, ny, nz);
          if (m === MaterialId.WOOD) {
            if (this.hasDirectGroundColumn(nx, ny, nz)) {
              return { supported: true, reason: 'canopy_rooted_trunk' };
            }
          }
          if (m === MaterialId.LEAVES && dist + 1 <= 3) {
            visited.add(k);
            q.push([nx, ny, nz, dist + 1]);
          }
        }
      }
      return { supported: false, reason: 'detached_canopy' };
    }

    // General localized load-path BFS respecting horizontal span (loadCapacity) from grounded supports.
    // Moving downward resets lateral cantilever span; moving laterally consumes 1 span step.
    const maxSpan = Math.max(1, getMaterialLoadCapacity(startMat));
    const q: Array<[number, number, number, number]> = [[wx, wy, wz, 0]];
    const bestSpan = new Map<string, number>([[`${wx},${wy},${wz}`, 0]]);
    let visitedCount = 0;

    while (q.length > 0 && visitedCount < maxVisited) {
      const [x, y, z, span] = q.shift()!;
      visitedCount++;

      // Check unloaded neighbor chunk conservatively (never collapse across unloaded border)
      if (!this.chunks.has(chunkKey(worldToChunkCoord(x), worldToChunkCoord(z)))) {
        return { supported: true, reason: 'chunk_border_conservative' };
      }

      if (y <= 1 || this.hasDirectGroundColumn(x, y, z)) {
        return { supported: true, reason: 'grounded_span_path' };
      }

      // 1. Downward load transfer (does not increase cantilever span)
      const belowY = y - 1;
      if (belowY >= 1) {
        const belowMat = this.getVoxel(x, belowY, z);
        if (isSolidMaterial(belowMat) && belowMat !== MaterialId.LEAVES) {
          const bk = `${x},${belowY},${z}`;
          const prev = bestSpan.get(bk);
          if (prev === undefined || 0 < prev) {
            bestSpan.set(bk, 0);
            q.push([x, belowY, z, 0]);
          }
        }
      }

      // 2. Lateral load transfer within material span limit
      const localCap = Math.min(maxSpan, Math.max(1, getMaterialLoadCapacity(this.getVoxel(x, y, z))));
      if (span < localCap) {
        const lateral: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dz] of lateral) {
          const nx = x + dx;
          const nz = z + dz;
          if (!this.chunks.has(chunkKey(worldToChunkCoord(nx), worldToChunkCoord(nz)))) {
            return { supported: true, reason: 'chunk_border_conservative' };
          }
          const nMat = this.getVoxel(nx, y, nz);
          if (!isSolidMaterial(nMat) || nMat === MaterialId.LEAVES || getMaterial(nMat).behavior.gravityAffected) {
            continue;
          }
          const nSpan = span + 1;
          const nk = `${nx},${y},${nz}`;
          const prev = bestSpan.get(nk);
          if (prev === undefined || nSpan < prev) {
            bestSpan.set(nk, nSpan);
            q.push([nx, y, nz, nSpan]);
          }
        }
      }
    }

    // If BFS hit the local search budget on natural stone/soil strata, assume anchored to geological formation
    if (
      visitedCount >= maxVisited &&
      (startMat === MaterialId.STONE || startMat === MaterialId.RAW_STONE || startMat === MaterialId.SOIL || startMat === MaterialId.GRASS)
    ) {
      return { supported: true, reason: 'geological_mass' };
    }

    return { supported: false, reason: 'exceeded_structural_span' };
  }

  /**
   * Localized structural integrity validation triggered around a voxel modification.
   * Bounded to prevent runaway collapse cascades and never scans the full world.
   */
  public validateLocalStructuralSupport(
    originX: number,
    originY: number,
    originZ: number,
    maxCollapse = 18
  ): number {
    const queue: Vec3i[] = [];
    const queued = new Set<string>();
    const enqueue = (x: number, y: number, z: number) => {
      if (y < 2 || y >= CHUNK_HEIGHT) return;
      const k = `${x},${y},${z}`;
      if (queued.has(k)) return;
      const m = this.getVoxel(x, y, z);
      if (m === MaterialId.AIR || isFluidMaterial(m)) return;
      queued.add(k);
      queue.push({ x, y, z });
    };

    // Seed immediate neighbors around the removed/changed voxel (upward + lateral)
    for (let dy = 0; dy <= 2; dy++) {
      enqueue(originX, originY + dy, originZ);
    }
    enqueue(originX + 1, originY, originZ);
    enqueue(originX - 1, originY, originZ);
    enqueue(originX, originY, originZ + 1);
    enqueue(originX, originY, originZ - 1);
    enqueue(originX + 1, originY + 1, originZ);
    enqueue(originX - 1, originY + 1, originZ);
    enqueue(originX, originY + 1, originZ + 1);
    enqueue(originX, originY + 1, originZ - 1);

    let collapsed = 0;
    let inspected = 0;
    const maxInspect = 72;

    while (queue.length > 0 && collapsed < maxCollapse && inspected < maxInspect) {
      const cell = queue.shift()!;
      inspected++;

      const mat = this.getVoxel(cell.x, cell.y, cell.z);
      if (mat === MaterialId.AIR || isFluidMaterial(mat)) continue;
      // Protected settlement crates/stalls are anchored infrastructure
      if (mat === MaterialId.STORAGE_CRATE || mat === MaterialId.MARKET_STALL) continue;

      const check = this.evaluateVoxelSupport(cell.x, cell.y, cell.z, 72);
      if (!check.supported) {
        this.setVoxel(cell.x, cell.y, cell.z, MaterialId.AIR, true, 0);
        const def = getMaterial(mat);
        if (def.behavior.solid) {
          this.spawnDynamicObject(mat, 1, cell.x + 0.5, cell.y + 0.5, cell.z + 0.5, true);
        } else if (def.harvest) {
          this.spawnDynamicObject(
            def.harvest.dropMaterialId,
            def.harvest.dropQty,
            cell.x + 0.5,
            cell.y + 0.5,
            cell.z + 0.5,
            false,
            0,
            0.5,
            0
          );
        }
        collapsed++;

        // Propagate locally to voxels directly above and laterally adjacent to the collapsed voxel
        enqueue(cell.x, cell.y + 1, cell.z);
        enqueue(cell.x + 1, cell.y, cell.z);
        enqueue(cell.x - 1, cell.y, cell.z);
        enqueue(cell.x, cell.y, cell.z + 1);
        enqueue(cell.x, cell.y, cell.z - 1);
        enqueue(cell.x + 1, cell.y + 1, cell.z);
        enqueue(cell.x - 1, cell.y + 1, cell.z);
        enqueue(cell.x, cell.y + 1, cell.z + 1);
        enqueue(cell.x, cell.y + 1, cell.z - 1);
      }
    }

    return collapsed;
  }

  /**
   * Triggered automatically on voxel removal to enforce localized structural integrity.
   */
  private checkStructuralCollapseAbove(wx: number, wy: number, wz: number): void {
    this.validateLocalStructuralSupport(wx, wy, wz, 18);
  }

  public spawnDynamicObject(
    materialId: MaterialId,
    quantity: number,
    x: number,
    y: number,
    z: number,
    isFallingBlock: boolean,
    vx = 0,
    vy = 0,
    vz = 0
  ): DynamicObject {
    const massKg = isFallingBlock
      ? computeBlockMassKg(materialId)
      : computeItemMassKg(materialId, quantity);
    const obj: DynamicObject = {
      id: `obj_${this.nextObjId++}`,
      materialId,
      quantity,
      isFallingBlock,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      radius: isFallingBlock ? 0.45 : 0.22,
      massKg: Math.max(0.05, massKg),
      grounded: false,
      ageSec: 0,
      integrity: getMaterial(materialId).durability || 20,
    };
    this.dynamicObjects.push(obj);
    // Cap active dynamic objects to preserve performance
    if (this.dynamicObjects.length > 160) {
      this.dynamicObjects.shift();
    }
    return obj;
  }

  /**
   * Fixed-timestep rigid-body physics for falling blocks and loose resource items:
   * gravity, solid terrain collision, friction, impact damage, and settling.
   */
  public stepDynamicPhysics(dt: number): void {
    const GRAVITY = -9.81;
    const toRemove = new Set<string>();

    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

    for (const obj of this.dynamicObjects) {
      obj.ageSec += clampedDt;

      // Apply gravity (clamped terminal velocity prevents thin-floor tunneling)
      obj.vy = Math.max(-24, obj.vy + GRAVITY * clampedDt);
      // Air drag
      obj.vx *= 1 - 0.8 * clampedDt;
      obj.vz *= 1 - 0.8 * clampedDt;

      const nextX = obj.x + obj.vx * clampedDt;
      const nextY = obj.y + obj.vy * clampedDt;
      const nextZ = obj.z + obj.vz * clampedDt;

      // Horizontal collision against solid voxels
      const blockX = Math.floor(nextX + Math.sign(obj.vx) * obj.radius);
      const blockY = Math.floor(obj.y);
      const blockZ = Math.floor(obj.z);
      if (isSolidMaterial(this.getVoxel(blockX, blockY, blockZ))) {
        obj.vx = -obj.vx * 0.25;
      } else {
        obj.x = nextX;
      }

      const blockZ2 = Math.floor(nextZ + Math.sign(obj.vz) * obj.radius);
      if (isSolidMaterial(this.getVoxel(Math.floor(obj.x), blockY, blockZ2))) {
        obj.vz = -obj.vz * 0.25;
      } else {
        obj.z = nextZ;
      }

      // Vertical collision against ground / ceiling
      const footY = nextY - obj.radius;
      const gx = Math.floor(obj.x);
      const gy = Math.floor(footY);
      const gz = Math.floor(obj.z);
      const groundMat = this.getVoxel(gx, gy, gz);

      if (obj.vy <= 0 && isSolidMaterial(groundMat)) {
        const impactSpeed = Math.abs(obj.vy);
        obj.y = gy + 1 + obj.radius;

        // Material-driven impact damage (tougher materials resist shattering on impact)
        if (impactSpeed > 6.5) {
          const matToughness = Math.max(1, getMaterial(obj.materialId).toughness);
          const damage = ((impactSpeed - 6.5) * 8) / (0.6 + matToughness * 0.25);
          obj.integrity = Math.max(0, obj.integrity - damage);
        }

        if (obj.isFallingBlock) {
          const placeY = gy + 1;
          const existing = this.getVoxel(gx, placeY, gz);
          if (existing === MaterialId.AIR || isFluidMaterial(existing)) {
            this.setVoxel(gx, placeY, gz, obj.materialId, true);
            toRemove.add(obj.id);
          } else {
            obj.isFallingBlock = false;
            obj.radius = 0.22;
            obj.massKg = Math.max(0.1, computeItemMassKg(obj.materialId, obj.quantity));
            obj.vy = 1.4;
          }
        } else {
          if (impactSpeed > 2.2) {
            obj.vy = impactSpeed * 0.22;
            obj.grounded = false;
          } else {
            obj.vy = 0;
            obj.grounded = true;
          }
          // Real material-driven surface friction
          const surfFriction = getMaterialFriction(groundMat);
          const damping = Math.max(0, 1 - (4 + surfFriction * 12) * clampedDt);
          obj.vx *= damping;
          obj.vz *= damping;
        }
      } else {
        obj.y = nextY;
        obj.grounded = false;
      }

      // Buoyancy / drag in water
      if (isFluidMaterial(this.getVoxel(Math.floor(obj.x), Math.floor(obj.y), Math.floor(obj.z)))) {
        const mat = getMaterial(obj.materialId);
        if (mat.density < 1000) {
          obj.vy += 12.5 * clampedDt; // Wood/leaves/berries float
        }
        obj.vx *= 1 - 3.5 * clampedDt;
        obj.vy *= 1 - 3.5 * clampedDt;
        obj.vz *= 1 - 3.5 * clampedDt;
      }

      if (obj.y < -10) {
        toRemove.add(obj.id);
      }
    }

    // Simple pairwise separation impulse for nearby dynamic objects
    for (let i = 0; i < this.dynamicObjects.length; i++) {
      const a = this.dynamicObjects[i];
      if (toRemove.has(a.id)) continue;
      for (let j = i + 1; j < this.dynamicObjects.length; j++) {
        const b = this.dynamicObjects[j];
        if (toRemove.has(b.id)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        const minDist = a.radius + b.radius;
        if (distSq > 0.0001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          const totalMass = a.massKg + b.massKg;
          const aShare = b.massKg / totalMass;
          const bShare = a.massKg / totalMass;
          a.x -= nx * overlap * aShare;
          a.z -= nz * overlap * aShare;
          b.x += nx * overlap * bShare;
          b.z += nz * overlap * bShare;
        }
      }
    }

    if (toRemove.size > 0) {
      this.dynamicObjects = this.dynamicObjects.filter((o) => !toRemove.has(o.id));
    }
  }

  /** Serializes all modified chunk deltas compactly for persistence. */
  public exportModifications(): SerializedChunkMods[] {
    const result: SerializedChunkMods[] = [];
    for (const [key, modMap] of this.persistentMods.entries()) {
      if (modMap.size === 0) continue;
      const [cxStr, czStr] = key.split(',');
      const mods: Array<[number, number, number]> = [];
      for (const [idx, [mat, wLevel]] of modMap.entries()) {
        mods.push([idx, mat, wLevel]);
      }
      result.push({
        cx: Number(cxStr),
        cz: Number(czStr),
        mods,
      });
    }
    return result;
  }

  public importModifications(serialized: SerializedChunkMods[]): void {
    this.persistentMods.clear();
    for (const entry of serialized) {
      const key = chunkKey(entry.cx, entry.cz);
      const map = new Map<number, [MaterialId, number]>();
      for (const [idx, mat, wLevel] of entry.mods) {
        map.set(idx, [mat as MaterialId, wLevel]);
      }
      this.persistentMods.set(key, map);
      const chunk = this.chunks.get(key);
      if (chunk) {
        for (const [idx, [mat, wLevel]] of map.entries()) {
          chunk.voxels[idx] = mat;
          chunk.water[idx] = wLevel;
        }
        chunk.modified = true;
        chunk.dirty = true;
      }
    }
  }
}
