/**
 * 3-Level Hierarchical Spatial Partitioning Index (Local 16m, Regional 96m, Macro Sector 512m)
 * plus O(1) Agent ID and Per-Clan Living Indexes.
 *
 * Eliminates O(N^2) linear scans and reduces GC churn via numeric cell keys and pooled
 * bucket reuse across 100 to 25,000+ inhabitants.
 *
 * Strictly transient derived structure (rebuilt cleanly on cadence/load; never serialized).
 */

import type { Inhabitant } from './inhabitants';
import type { DynamicObject } from './world';
import type { Property } from './housing';

export const LOCAL_CELL_SIZE = 16;
export const REGION_CELL_SIZE = 96;
export const MACRO_SECTOR_SIZE = 512;

export interface SpatialIndexTelemetry {
  indexedAgents: number;
  indexedBundles: number;
  indexedProperties: number;
  localCellsOccupied: number;
  regionalCellsOccupied: number;
  macroSectorsOccupied: number;
  queriesExecuted: number;
  candidatesExamined: number;
  fullScanAvoidedItems: number;
  rebuildsExecuted: number;
}

const KEY_OFFSET = 32768;
const KEY_STRIDE = 65536;

function packCellKey(cx: number, cz: number): number {
  return (cx + KEY_OFFSET) * KEY_STRIDE + (cz + KEY_OFFSET);
}

export class HierarchicalSpatialIndex {
  private agentLocalCells = new Map<number, Inhabitant[]>();
  private agentRegionCells = new Map<number, Inhabitant[]>();
  private agentMacroSectors = new Map<number, Inhabitant[]>();
  private bundleLocalCells = new Map<number, DynamicObject[]>();
  private propertyRegionCells = new Map<number, Property[]>();

  // O(1) lookup indexes rebuilt alongside spatial buckets
  private agentById = new Map<string, Inhabitant>();
  private livingAgents: Inhabitant[] = [];
  private livingByClan = new Map<string, Inhabitant[]>();

  // Array pools to avoid allocating thousands of fresh bucket arrays per rebuild
  private agentBucketPool: Inhabitant[][] = [];
  private bundleBucketPool: DynamicObject[][] = [];
  private propertyBucketPool: Property[][] = [];

  private totalAgents = 0;
  private totalBundles = 0;
  private totalProperties = 0;
  private lastRebuildTick = -9999;

  public queriesExecuted = 0;
  public candidatesExamined = 0;
  public fullScanAvoidedItems = 0;
  public rebuildsExecuted = 0;

  private clearAndPoolMap<T>(map: Map<number, T[]>, pool: T[][]): void {
    for (const bucket of map.values()) {
      bucket.length = 0;
      if (pool.length < 4096) {
        pool.push(bucket);
      }
    }
    map.clear();
  }

  private allocBucket<T>(pool: T[][]): T[] {
    return pool.length > 0 ? pool.pop()! : [];
  }

  /**
   * Rebuilds transient spatial buckets & O(1) lookup maps in O(N) time with pooled bucket reuse.
   */
  public rebuild(
    inhabitants: Inhabitant[],
    dynamicObjects: DynamicObject[],
    properties: Property[],
    currentTick?: number
  ): void {
    this.clearAndPoolMap(this.agentLocalCells, this.agentBucketPool);
    this.clearAndPoolMap(this.agentRegionCells, this.agentBucketPool);
    this.clearAndPoolMap(this.agentMacroSectors, this.agentBucketPool);
    this.clearAndPoolMap(this.bundleLocalCells, this.bundleBucketPool);
    this.clearAndPoolMap(this.propertyRegionCells, this.propertyBucketPool);

    this.agentById.clear();
    this.livingAgents.length = 0;
    for (const list of this.livingByClan.values()) {
      list.length = 0;
    }

    let aliveCount = 0;
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      this.agentById.set(a.id, a);
      if (!a.alive) continue;
      aliveCount++;
      this.livingAgents.push(a);

      if (a.clanId) {
        let clanList = this.livingByClan.get(a.clanId);
        if (!clanList) {
          clanList = [];
          this.livingByClan.set(a.clanId, clanList);
        }
        clanList.push(a);
      }

      const lk = packCellKey(Math.floor(a.x / LOCAL_CELL_SIZE), Math.floor(a.z / LOCAL_CELL_SIZE));
      let lBucket = this.agentLocalCells.get(lk);
      if (!lBucket) {
        lBucket = this.allocBucket(this.agentBucketPool);
        this.agentLocalCells.set(lk, lBucket);
      }
      lBucket.push(a);

      const rk = packCellKey(Math.floor(a.x / REGION_CELL_SIZE), Math.floor(a.z / REGION_CELL_SIZE));
      let rBucket = this.agentRegionCells.get(rk);
      if (!rBucket) {
        rBucket = this.allocBucket(this.agentBucketPool);
        this.agentRegionCells.set(rk, rBucket);
      }
      rBucket.push(a);

      const mk = packCellKey(Math.floor(a.x / MACRO_SECTOR_SIZE), Math.floor(a.z / MACRO_SECTOR_SIZE));
      let mBucket = this.agentMacroSectors.get(mk);
      if (!mBucket) {
        mBucket = this.allocBucket(this.agentBucketPool);
        this.agentMacroSectors.set(mk, mBucket);
      }
      mBucket.push(a);
    }
    this.totalAgents = aliveCount;

    let groundedBundles = 0;
    for (let i = 0; i < dynamicObjects.length; i++) {
      const obj = dynamicObjects[i];
      if (obj.isFallingBlock || obj.quantity <= 0) continue;
      groundedBundles++;
      const lk = packCellKey(Math.floor(obj.x / LOCAL_CELL_SIZE), Math.floor(obj.z / LOCAL_CELL_SIZE));
      let bucket = this.bundleLocalCells.get(lk);
      if (!bucket) {
        bucket = this.allocBucket(this.bundleBucketPool);
        this.bundleLocalCells.set(lk, bucket);
      }
      bucket.push(obj);
    }
    this.totalBundles = groundedBundles;

    for (let i = 0; i < properties.length; i++) {
      const p = properties[i];
      const rk = packCellKey(Math.floor(p.origin.x / REGION_CELL_SIZE), Math.floor(p.origin.z / REGION_CELL_SIZE));
      let bucket = this.propertyRegionCells.get(rk);
      if (!bucket) {
        bucket = this.allocBucket(this.propertyBucketPool);
        this.propertyRegionCells.set(rk, bucket);
      }
      bucket.push(p);
    }
    this.totalProperties = properties.length;
    this.rebuildsExecuted++;
    if (typeof currentTick === 'number') {
      this.lastRebuildTick = currentTick;
    }
  }

  public getLastRebuildTick(): number {
    return this.lastRebuildTick;
  }

  public getAgentById(id: string): Inhabitant | undefined {
    return this.agentById.get(id);
  }

  public getAgentMap(): Map<string, Inhabitant> {
    return this.agentById;
  }

  public getLivingAgents(): readonly Inhabitant[] {
    return this.livingAgents;
  }

  public getClanLivingAgents(clanId: string): readonly Inhabitant[] {
    return this.livingByClan.get(clanId) ?? [];
  }

  /**
   * Queries living agents within `radius` meters of (x, z) using local (or regional for large radii) buckets.
   * Supports optional `excludeId` and `maxResults` cap to prevent O(N^2) crowd blowups.
   */
  public queryNearbyAgents(
    x: number,
    z: number,
    radius: number,
    excludeId?: string,
    maxResults = 64
  ): Inhabitant[] {
    this.queriesExecuted++;
    const rSq = radius * radius;
    const useRegional = radius > LOCAL_CELL_SIZE * 3;
    const cellSize = useRegional ? REGION_CELL_SIZE : LOCAL_CELL_SIZE;
    const map = useRegional ? this.agentRegionCells : this.agentLocalCells;

    const minCx = Math.floor((x - radius) / cellSize);
    const maxCx = Math.floor((x + radius) / cellSize);
    const minCz = Math.floor((z - radius) / cellSize);
    const maxCz = Math.floor((z + radius) / cellSize);

    const out: Inhabitant[] = [];
    let examined = 0;
    outer: for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = map.get(packCellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          examined++;
          const a = bucket[i];
          if (excludeId && a.id === excludeId) continue;
          const dx = a.x - x;
          const dz = a.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(a);
            if (out.length >= maxResults) break outer;
          }
        }
      }
    }
    this.candidatesExamined += examined;
    if (this.totalAgents > examined) {
      this.fullScanAvoidedItems += this.totalAgents - examined;
    }
    return out;
  }

  /**
   * Queries living agents in planetary macro sectors within `radius` meters (for rendering/camera culling).
   */
  public queryCameraVisibleCandidates(x: number, z: number, radius: number, maxResults = 2500): Inhabitant[] {
    this.queriesExecuted++;
    const rSq = radius * radius;
    const useMacro = radius > REGION_CELL_SIZE * 2;
    const cellSize = useMacro ? MACRO_SECTOR_SIZE : REGION_CELL_SIZE;
    const map = useMacro ? this.agentMacroSectors : this.agentRegionCells;

    const minCx = Math.floor((x - radius) / cellSize);
    const maxCx = Math.floor((x + radius) / cellSize);
    const minCz = Math.floor((z - radius) / cellSize);
    const maxCz = Math.floor((z + radius) / cellSize);

    const out: Inhabitant[] = [];
    let examined = 0;
    outer: for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = map.get(packCellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          examined++;
          const a = bucket[i];
          const dx = a.x - x;
          const dz = a.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(a);
            if (out.length >= maxResults) break outer;
          }
        }
      }
    }
    this.candidatesExamined += examined;
    if (this.totalAgents > examined) {
      this.fullScanAvoidedItems += this.totalAgents - examined;
    }
    return out;
  }

  /**
   * Queries collectible ground bundles within `radius` meters of (x, z) using local cell buckets.
   */
  public queryNearbyBundles(x: number, z: number, radius: number, maxResults = 32): DynamicObject[] {
    this.queriesExecuted++;
    const rSq = radius * radius;
    const minCx = Math.floor((x - radius) / LOCAL_CELL_SIZE);
    const maxCx = Math.floor((x + radius) / LOCAL_CELL_SIZE);
    const minCz = Math.floor((z - radius) / LOCAL_CELL_SIZE);
    const maxCz = Math.floor((z + radius) / LOCAL_CELL_SIZE);

    const out: DynamicObject[] = [];
    let examined = 0;
    outer: for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.bundleLocalCells.get(packCellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          examined++;
          const obj = bucket[i];
          const dx = obj.x - x;
          const dz = obj.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(obj);
            if (out.length >= maxResults) break outer;
          }
        }
      }
    }
    this.candidatesExamined += examined;
    if (this.totalBundles > examined) {
      this.fullScanAvoidedItems += this.totalBundles - examined;
    }
    return out;
  }

  /**
   * Queries properties in regional neighborhood of (x, z).
   */
  public queryRegionalProperties(x: number, z: number, radius: number): Property[] {
    this.queriesExecuted++;
    const rSq = radius * radius;
    const minRx = Math.floor((x - radius) / REGION_CELL_SIZE);
    const maxRx = Math.floor((x + radius) / REGION_CELL_SIZE);
    const minRz = Math.floor((z - radius) / REGION_CELL_SIZE);
    const maxRz = Math.floor((z + radius) / REGION_CELL_SIZE);

    const out: Property[] = [];
    let examined = 0;
    for (let rx = minRx; rx <= maxRx; rx++) {
      for (let rz = minRz; rz <= maxRz; rz++) {
        const bucket = this.propertyRegionCells.get(packCellKey(rx, rz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          examined++;
          const p = bucket[i];
          const dx = p.origin.x - x;
          const dz = p.origin.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(p);
          }
        }
      }
    }
    this.candidatesExamined += examined;
    if (this.totalProperties > examined) {
      this.fullScanAvoidedItems += this.totalProperties - examined;
    }
    return out;
  }

  public getTelemetry(): SpatialIndexTelemetry {
    return {
      indexedAgents: this.totalAgents,
      indexedBundles: this.totalBundles,
      indexedProperties: this.totalProperties,
      localCellsOccupied: this.agentLocalCells.size + this.bundleLocalCells.size,
      regionalCellsOccupied: this.agentRegionCells.size + this.propertyRegionCells.size,
      macroSectorsOccupied: this.agentMacroSectors.size,
      queriesExecuted: this.queriesExecuted,
      candidatesExamined: this.candidatesExamined,
      fullScanAvoidedItems: this.fullScanAvoidedItems,
      rebuildsExecuted: this.rebuildsExecuted,
    };
  }
}
