/**
 * Invalidation-Aware Shared Simulation Cache.
 *
 * Caches expensive, frequently repeated read queries across inhabitants:
 *  - Terrain safe-ground & surface height lookups using zero-allocation numeric keys
 *    (invalidated automatically on `terrainEditRevision` change)
 *  - Short-lived A* voxel path queries & coarse regional corridor routes
 *    (invalidated automatically on `terrainEditRevision` change)
 *  - Per-tick clan stockpile material summaries (invalidated on tick change or explicit inventory mutation)
 *
 * Strictly transient — rebuilt safely on load and explicitly invalidated so stale caches
 * never produce incorrect decisions.
 */

import type { Vec3i, VoxelWorld } from './world';
import type { Stockpile } from './inventory';
import { getItemCount, getTotalEdibleCount } from './inventory';
import { MaterialId } from './materials';

export interface ClanStockSummary {
  wood: number;
  stone: number;
  food: number;
  seeds: number;
  firewood: number;
  branches: number;
  clay: number;
}

export interface SimulationCacheTelemetry {
  hits: number;
  misses: number;
  invalidations: number;
  hitRatePct: number;
  terrainEntries: number;
  pathEntries: number;
  stockSummaryEntries: number;
}

const MAX_TERRAIN_CACHE = 16384;
const MAX_PATH_CACHE = 512;
const COORD_OFFSET = 65536;
const COORD_STRIDE = 131072;

function packCoord(ix: number, iz: number): number {
  return (ix + COORD_OFFSET) * COORD_STRIDE + (iz + COORD_OFFSET);
}

export class SharedSimulationCache {
  private lastTerrainRev = -1;
  private lastStockTick = -1;

  private safeGroundCache = new Map<number, number>();
  private surfaceYCache = new Map<number, number>();
  private pathCache = new Map<string, Vec3i[] | null>();
  private stockSummaryCache = new Map<string, ClanStockSummary>();

  public hits = 0;
  public misses = 0;
  public invalidations = 0;

  /**
   * Synchronizes revision-dependent caches with current world edit revision and tick.
   */
  public syncRevisions(terrainEditRevision: number, tick: number): void {
    if (terrainEditRevision !== this.lastTerrainRev) {
      if (this.safeGroundCache.size > 0 || this.surfaceYCache.size > 0 || this.pathCache.size > 0) {
        this.invalidations++;
      }
      this.safeGroundCache.clear();
      this.surfaceYCache.clear();
      this.pathCache.clear();
      this.lastTerrainRev = terrainEditRevision;
    }
    if (tick !== this.lastStockTick) {
      this.stockSummaryCache.clear();
      this.lastStockTick = tick;
    }
  }

  public invalidateStockSummaries(): void {
    if (this.stockSummaryCache.size > 0) {
      this.invalidations++;
      this.stockSummaryCache.clear();
    }
  }

  public invalidateAll(): void {
    this.safeGroundCache.clear();
    this.surfaceYCache.clear();
    this.pathCache.clear();
    this.stockSummaryCache.clear();
    this.invalidations++;
    this.lastTerrainRev = -1;
    this.lastStockTick = -1;
  }

  /**
   * Cached safe-ground height query keyed by integer (x, z) and `world.terrainEditRevision`.
   */
  public getSafeGroundY(world: VoxelWorld, x: number, z: number): number {
    if (world.terrainEditRevision !== this.lastTerrainRev) {
      this.syncRevisions(world.terrainEditRevision, this.lastStockTick);
    }
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const key = packCoord(ix, iz);
    const cached = this.safeGroundCache.get(key);
    if (cached !== undefined) {
      this.hits++;
      return cached;
    }
    this.misses++;
    const y = world.getSafeGroundY(ix, iz);
    if (this.safeGroundCache.size >= MAX_TERRAIN_CACHE) {
      this.safeGroundCache.clear();
    }
    this.safeGroundCache.set(key, y);
    return y;
  }

  /**
   * Cached surface elevation query keyed by integer (x, z) and `world.terrainEditRevision`.
   */
  public getSurfaceY(world: VoxelWorld, x: number, z: number): number {
    if (world.terrainEditRevision !== this.lastTerrainRev) {
      this.syncRevisions(world.terrainEditRevision, this.lastStockTick);
    }
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const key = packCoord(ix, iz);
    const cached = this.surfaceYCache.get(key);
    if (cached !== undefined) {
      this.hits++;
      return cached;
    }
    this.misses++;
    const y = world.getSurfaceY(ix, iz);
    if (this.surfaceYCache.size >= MAX_TERRAIN_CACHE) {
      this.surfaceYCache.clear();
    }
    this.surfaceYCache.set(key, y);
    return y;
  }

  /**
   * Looks up a cached path (cloned shallowly so callers can mutate/consume steps safely).
   */
  public getCachedPath(
    terrainEditRevision: number,
    start: Vec3i,
    goal: Vec3i,
    maxGoalDist: number
  ): { found: boolean; path: Vec3i[] | null } {
    if (terrainEditRevision !== this.lastTerrainRev) {
      this.syncRevisions(terrainEditRevision, this.lastStockTick);
    }
    const key = `${start.x},${start.y},${start.z}->${goal.x},${goal.y},${goal.z}@${maxGoalDist}`;
    if (!this.pathCache.has(key)) {
      this.misses++;
      return { found: false, path: null };
    }
    this.hits++;
    const val = this.pathCache.get(key) ?? null;
    return {
      found: true,
      path: val ? val.map((p) => ({ x: p.x, y: p.y, z: p.z })) : null,
    };
  }

  public storeCachedPath(
    terrainEditRevision: number,
    start: Vec3i,
    goal: Vec3i,
    maxGoalDist: number,
    path: Vec3i[] | null
  ): void {
    if (terrainEditRevision !== this.lastTerrainRev) {
      this.syncRevisions(terrainEditRevision, this.lastStockTick);
    }
    if (this.pathCache.size >= MAX_PATH_CACHE) {
      const oldestKey = this.pathCache.keys().next().value;
      if (oldestKey !== undefined) this.pathCache.delete(oldestKey);
    }
    const key = `${start.x},${start.y},${start.z}->${goal.x},${goal.y},${goal.z}@${maxGoalDist}`;
    this.pathCache.set(key, path ? path.map((p) => ({ x: p.x, y: p.y, z: p.z })) : null);
  }

  /**
   * Shared per-tick stockpile resource summary for a clan stockpile.
   */
  public getStockpileSummary(stockpile: Stockpile, tick: number): ClanStockSummary {
    if (tick !== this.lastStockTick) {
      this.stockSummaryCache.clear();
      this.lastStockTick = tick;
    }
    const existing = this.stockSummaryCache.get(stockpile.id);
    if (existing) {
      this.hits++;
      return existing;
    }
    this.misses++;
    const summary: ClanStockSummary = {
      wood: getItemCount(stockpile.inventory, MaterialId.WOOD),
      stone: getItemCount(stockpile.inventory, MaterialId.RAW_STONE),
      food: getTotalEdibleCount(stockpile.inventory),
      seeds: getItemCount(stockpile.inventory, MaterialId.SEEDS),
      firewood: getItemCount(stockpile.inventory, MaterialId.FIREWOOD),
      branches: getItemCount(stockpile.inventory, MaterialId.BRANCHES),
      clay: getItemCount(stockpile.inventory, MaterialId.CLAY),
    };
    this.stockSummaryCache.set(stockpile.id, summary);
    return summary;
  }

  public getTelemetry(): SimulationCacheTelemetry {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
      hitRatePct: total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 0,
      terrainEntries: this.safeGroundCache.size + this.surfaceYCache.size,
      pathEntries: this.pathCache.size,
      stockSummaryEntries: this.stockSummaryCache.size,
    };
  }
}
