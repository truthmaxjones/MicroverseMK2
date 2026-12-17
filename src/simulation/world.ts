import {
  MaterialId,
  computeBlockMassKg,
  computeItemMassKg,
  getMaterial,
  isFluidMaterial,
  isSolidMaterial,
} from './materials';
import { SeededNoise, hashCoords2D, hashCoords3D } from './noise';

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

export class VoxelWorld {
  public readonly seed: string;
  public readonly noise: SeededNoise;
  public readonly chunks: Map<string, Chunk> = new Map();
  /** Persistent delta storage for modified chunks, retained even if a distant chunk unloads */
  public readonly persistentMods: Map<string, Map<number, [MaterialId, number]>> = new Map();
  /** Active water cells queued for cellular fluid simulation */
  public readonly activeWater: Set<string> = new Set();
  /** Active physical dynamic objects (falling blocks & dropped resources) */
  public dynamicObjects: DynamicObject[] = [];
  private nextObjId = 1;
  private waterStepCursor = 0;

  constructor(seed: string) {
    this.seed = seed;
    this.noise = new SeededNoise(seed);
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

  /** Checks if an inhabitant can safely stand at integer cell (wx, wy, wz) where feet rest at wy. */
  public isStandable(wx: number, wy: number, wz: number): boolean {
    if (wy < 1 || wy >= CHUNK_HEIGHT - 2) return false;
    const below = this.getVoxel(wx, wy - 1, wz);
    if (!isSolidMaterial(below)) return false;
    const atFeet = this.getVoxel(wx, wy, wz);
    const atHead = this.getVoxel(wx, wy + 1, wz);
    if (isSolidMaterial(atFeet) || isSolidMaterial(atHead)) return false;
    if (isFluidMaterial(atFeet) && this.getWaterLevel(wx, wy, wz) >= 3) return false;
    if (isFluidMaterial(atHead)) return false;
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

    // 1. Base heightmap & strata
    const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const riverMask = new Float32Array(CHUNK_SIZE * CHUNK_SIZE);
    const moistureMap = new Float32Array(CHUNK_SIZE * CHUNK_SIZE);

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = worldX0 + lx;
        const wz = worldZ0 + lz;

        // Distance from founding valley origin (0,0)
        const distFromOrigin = Math.hypot(wx, wz);

        // Gently meandering river running near the starting valley (around x ≈ 11..15)
        const riverCurve =
          Math.sin(wz * 0.045 + this.noise.value2D(0.1, wz * 0.02, 41) * 1.8) * 7.5 + 13;
        const distToRiver = Math.abs(wx - riverCurve);
        const riverChannel = Math.max(0, 1 - distToRiver / 5.2);

        // Macro hills & small mountains further out
        const rolling = this.noise.fbm2D(wx * 0.018, wz * 0.018, 4, 2.0, 0.5, 11);
        const ridge = this.noise.ridge2D(wx * 0.011, wz * 0.011, 3, 27);
        const detail = this.noise.fbm2D(wx * 0.065, wz * 0.065, 2, 2.0, 0.45, 53);

        // Keep starting meadow gentle & welcoming while mountains rise around the valley rim
        const valleyBlend = Math.min(1, Math.max(0, (distFromOrigin - 18) / 36));
        const mountainBoost = Math.pow(Math.max(0, ridge - 0.42), 1.65) * 26 * valleyBlend;

        let hFloat =
          17.2 +
          rolling * (3.5 + valleyBlend * 6.5) +
          mountainBoost +
          detail * 1.1;

        // Carve river valley smoothly below WATER_LEVEL
        if (riverChannel > 0) {
          const carve = riverChannel * riverChannel * 7.2;
          hFloat = hFloat * (1 - riverChannel * 0.45) + (WATER_LEVEL + 1.8) * (riverChannel * 0.45) - carve;
        }

        // Flatten founding hearth slightly near (0,0) for clean camp & shelter foundation
        if (distFromOrigin < 7) {
          const t = 1 - distFromOrigin / 7;
          hFloat = hFloat * (1 - t * 0.65) + 17.0 * (t * 0.65);
        }

        const surfaceY = Math.max(4, Math.min(CHUNK_HEIGHT - 8, Math.round(hFloat)));
        const colIdx = lz * CHUNK_SIZE + lx;
        heights[colIdx] = surfaceY;
        riverMask[colIdx] = riverChannel;
        moistureMap[colIdx] =
          (this.noise.fbm2D(wx * 0.03, wz * 0.03, 3, 2.0, 0.5, 77) + 1) * 0.5 +
          riverChannel * 0.45;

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
              mat = riverChannel > 0.35 ? MaterialId.CLAY : MaterialId.SAND;
            } else if (surfaceY >= 26) {
              mat = MaterialId.STONE;
            } else {
              mat = moistureMap[colIdx] > 0.65 ? MaterialId.FERTILE_SOIL : MaterialId.SOIL;
            }
          } else {
            // Top surface layer
            if (surfaceY < WATER_LEVEL) {
              mat = riverChannel > 0.5 ? MaterialId.CLAY : MaterialId.SAND;
            } else if (surfaceY === WATER_LEVEL) {
              mat = riverChannel > 0.4 && hashCoords2D(wx, wz, this.noise.seedInt + 9) > 0.5
                ? MaterialId.CLAY
                : MaterialId.SAND;
            } else if (surfaceY >= 27) {
              mat = hashCoords2D(wx, wz, this.noise.seedInt + 13) > 0.35
                ? MaterialId.STONE
                : MaterialId.RAW_STONE;
            } else if (surfaceY >= 24 && Math.abs(detail) > 0.32) {
              mat = MaterialId.RAW_STONE;
            } else if (moistureMap[colIdx] > 0.78 && surfaceY <= WATER_LEVEL + 3) {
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
        const distFromOrigin = Math.hypot(wx, wz);

        if (sy <= WATER_LEVEL || sy >= CHUNK_HEIGHT - 10) continue;
        // Keep a 5m radius around origin clear for the founding stockpile & shelter
        if (distFromOrigin < 5.5) continue;

        const rTree = hashCoords2D(wx, wz, this.noise.seedInt + 201);
        const rFlora = hashCoords2D(wx, wz, this.noise.seedInt + 307);
        const rRock = hashCoords2D(wx, wz, this.noise.seedInt + 419);

        // Exposed stone boulder outcrops (so founders have reachable surface stone nearby!)
        if (
          (surfaceMat === MaterialId.GRASS || surfaceMat === MaterialId.SOIL) &&
          rRock > 0.982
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

        // Procedural Trees (spaced so trunks don't fuse awkwardly)
        const forestDensity = (this.noise.fbm2D(wx * 0.04, wz * 0.04, 2, 2.0, 0.5, 91) + 1) * 0.5;
        const treeThreshold = 0.972 - forestDensity * 0.022;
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

        // Berry bushes & edible wild plants (richer in moist fertile meadows)
        const aboveIdx = voxelIndex(lx, sy + 1, lz);
        if (voxels[aboveIdx] === MaterialId.AIR) {
          if (rFlora > 0.968) {
            voxels[aboveIdx] = MaterialId.BERRY_BUSH;
          } else if (rFlora > 0.935) {
            voxels[aboveIdx] = MaterialId.WILD_PLANT;
          }
        }
      }
    }

    // Guarantee starter resources near the founding camp in chunk (0,0) so founders never starve on any seed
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
   * Checks if removing a block leaves gravity-affected blocks (Sand) or
   * detached overhang blocks unsupported, converting them into active falling physics objects.
   */
  private checkStructuralCollapseAbove(wx: number, wy: number, wz: number): void {
    for (let dy = 1; dy <= 5; dy++) {
      const y = wy + dy;
      if (y >= CHUNK_HEIGHT) break;
      const mat = this.getVoxel(wx, y, wz);
      if (mat === MaterialId.AIR || isFluidMaterial(mat)) break;

      const def = getMaterial(mat);
      const belowIsSolid = isSolidMaterial(this.getVoxel(wx, y - 1, wz));
      if (belowIsSolid) break;

      // Gravity-affected blocks (e.g. Sand) always detach when unsupported underneath.
      // Other non-leaf blocks detach if they have zero solid lateral neighbors (floating isolated block).
      let hasLateralSupport = false;
      if (!def.behavior.gravityAffected) {
        const neighbors: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dz] of neighbors) {
          if (isSolidMaterial(this.getVoxel(wx + dx, y, wz + dz))) {
            hasLateralSupport = true;
            break;
          }
        }
      }

      if (def.behavior.gravityAffected || (!hasLateralSupport && mat !== MaterialId.LEAVES)) {
        this.setVoxel(wx, y, wz, MaterialId.AIR, true, 0);
        this.spawnDynamicObject(mat, 1, wx + 0.5, y + 0.5, wz + 0.5, true);
      } else {
        break;
      }
    }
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

    for (const obj of this.dynamicObjects) {
      obj.ageSec += dt;

      // Apply gravity
      obj.vy += GRAVITY * dt;
      // Air drag
      obj.vx *= 1 - 0.8 * dt;
      obj.vz *= 1 - 0.8 * dt;

      const nextX = obj.x + obj.vx * dt;
      const nextY = obj.y + obj.vy * dt;
      const nextZ = obj.z + obj.vz * dt;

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

      if (obj.vy <= 0 && isSolidMaterial(this.getVoxel(gx, gy, gz))) {
        const impactSpeed = Math.abs(obj.vy);
        obj.y = gy + 1 + obj.radius;

        // Physical impact damage on hard drops
        if (impactSpeed > 6.5) {
          obj.integrity = Math.max(0, obj.integrity - (impactSpeed - 6.5) * 6);
        }

        if (obj.isFallingBlock) {
          // Settle detached block back into voxel grid if cell is open, else turn into collectible resource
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
          // Ground friction
          const friction = Math.max(0, 1 - 10 * dt);
          obj.vx *= friction;
          obj.vz *= friction;
        }
      } else {
        obj.y = nextY;
        obj.grounded = false;
      }

      // Buoyancy / drag in water
      if (isFluidMaterial(this.getVoxel(Math.floor(obj.x), Math.floor(obj.y), Math.floor(obj.z)))) {
        const mat = getMaterial(obj.materialId);
        if (mat.density < 1000) {
          obj.vy += 12.5 * dt; // Wood/leaves/berries float!
        }
        obj.vx *= 1 - 3.5 * dt;
        obj.vy *= 1 - 3.5 * dt;
        obj.vz *= 1 - 3.5 * dt;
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
