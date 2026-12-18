/**
 * Hierarchical Spatial Partitioning Index (Local 16m cells + Regional 96m cells).
 *
 * Eliminates O(N^2) linear scans across inhabitants, dynamic resource bundles,
 * stockpiles, and properties during AI perception, peer teaching, bundle pickup,
 * and regional summaries.
 *
 * Rebuilt cleanly on tick/load (transient derived structure; never serialized).
 */

import type { Inhabitant } from './inhabitants';
import type { DynamicObject } from './world';
import type { Property } from './housing';

export const LOCAL_CELL_SIZE = 16;
export const REGION_CELL_SIZE = 96;

export interface SpatialIndexTelemetry {
  indexedAgents: number;
  indexedBundles: number;
  indexedProperties: number;
  localCellsOccupied: number;
  regionalCellsOccupied: number;
  queriesExecuted: number;
  candidatesExamined: number;
  fullScanAvoidedItems: number;
}

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class HierarchicalSpatialIndex {
  private agentLocalCells = new Map<string, Inhabitant[]>();
  private agentRegionCells = new Map<string, Inhabitant[]>();
  private bundleLocalCells = new Map<string, DynamicObject[]>();
  private propertyRegionCells = new Map<string, Property[]>();

  private totalAgents = 0;
  private totalBundles = 0;
  private totalProperties = 0;

  public queriesExecuted = 0;
  public candidatesExamined = 0;
  public fullScanAvoidedItems = 0;

  /**
   * Rebuilds transient spatial buckets in O(N) time.
   */
  public rebuild(
    inhabitants: Inhabitant[],
    dynamicObjects: DynamicObject[],
    properties: Property[]
  ): void {
    this.agentLocalCells.clear();
    this.agentRegionCells.clear();
    this.bundleLocalCells.clear();
    this.propertyRegionCells.clear();

    let aliveCount = 0;
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive) continue;
      aliveCount++;
      const lx = Math.floor(a.x / LOCAL_CELL_SIZE);
      const lz = Math.floor(a.z / LOCAL_CELL_SIZE);
      const lk = cellKey(lx, lz);
      let lBucket = this.agentLocalCells.get(lk);
      if (!lBucket) {
        lBucket = [];
        this.agentLocalCells.set(lk, lBucket);
      }
      lBucket.push(a);

      const rx = Math.floor(a.x / REGION_CELL_SIZE);
      const rz = Math.floor(a.z / REGION_CELL_SIZE);
      const rk = cellKey(rx, rz);
      let rBucket = this.agentRegionCells.get(rk);
      if (!rBucket) {
        rBucket = [];
        this.agentRegionCells.set(rk, rBucket);
      }
      rBucket.push(a);
    }
    this.totalAgents = aliveCount;

    let groundedBundles = 0;
    for (let i = 0; i < dynamicObjects.length; i++) {
      const obj = dynamicObjects[i];
      if (obj.isFallingBlock || obj.quantity <= 0) continue;
      groundedBundles++;
      const lx = Math.floor(obj.x / LOCAL_CELL_SIZE);
      const lz = Math.floor(obj.z / LOCAL_CELL_SIZE);
      const lk = cellKey(lx, lz);
      let bucket = this.bundleLocalCells.get(lk);
      if (!bucket) {
        bucket = [];
        this.bundleLocalCells.set(lk, bucket);
      }
      bucket.push(obj);
    }
    this.totalBundles = groundedBundles;

    for (let i = 0; i < properties.length; i++) {
      const p = properties[i];
      const rx = Math.floor(p.origin.x / REGION_CELL_SIZE);
      const rz = Math.floor(p.origin.z / REGION_CELL_SIZE);
      const rk = cellKey(rx, rz);
      let bucket = this.propertyRegionCells.get(rk);
      if (!bucket) {
        bucket = [];
        this.propertyRegionCells.set(rk, bucket);
      }
      bucket.push(p);
    }
    this.totalProperties = properties.length;
  }

  /**
   * Queries living agents within `radius` meters of (x, z) using local cell buckets.
   */
  public queryNearbyAgents(x: number, z: number, radius: number): Inhabitant[] {
    this.queriesExecuted++;
    const rSq = radius * radius;
    const minCx = Math.floor((x - radius) / LOCAL_CELL_SIZE);
    const maxCx = Math.floor((x + radius) / LOCAL_CELL_SIZE);
    const minCz = Math.floor((z - radius) / LOCAL_CELL_SIZE);
    const maxCz = Math.floor((z + radius) / LOCAL_CELL_SIZE);

    const out: Inhabitant[] = [];
    let examined = 0;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.agentLocalCells.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          examined++;
          const a = bucket[i];
          const dx = a.x - x;
          const dz = a.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(a);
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
  public queryNearbyBundles(x: number, z: number, radius: number): DynamicObject[] {
    this.queriesExecuted++;
    const rSq = radius * radius;
    const minCx = Math.floor((x - radius) / LOCAL_CELL_SIZE);
    const maxCx = Math.floor((x + radius) / LOCAL_CELL_SIZE);
    const minCz = Math.floor((z - radius) / LOCAL_CELL_SIZE);
    const maxCz = Math.floor((z + radius) / LOCAL_CELL_SIZE);

    const out: DynamicObject[] = [];
    let examined = 0;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.bundleLocalCells.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          examined++;
          const obj = bucket[i];
          const dx = obj.x - x;
          const dz = obj.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(obj);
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
        const bucket = this.propertyRegionCells.get(cellKey(rx, rz));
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
      queriesExecuted: this.queriesExecuted,
      candidatesExamined: this.candidatesExamined,
      fullScanAvoidedItems: this.fullScanAvoidedItems,
    };
  }
}
