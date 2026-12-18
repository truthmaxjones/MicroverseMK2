/**
 * Controlled Tree Felling, Finite Timber Yield Planning, Sustainable Forestry
 * & Safe Ground Work-Position Selection for MICROVERSE MK2.
 *
 * Guarantees:
 * - Workers stand on verified ground-level non-canopy tiles when felling trees.
 * - Mature trees fall cleanly in a deterministic safe direction away from the worker.
 * - Entire connected trunk + canopy collapses without leaving floating unsupported leaves
 *   or re-solidified leaf/log piles on top of workers.
 * - Finite, bounded, mass-consistent resource bundles (logs, branches/kindling, leaves,
 *   and biologically finite seeds) are spawned on grounded reachable cells with strict
 *   idempotency (zero duplication across collapse, pickup, split, or save/load).
 */

import { MaterialId, isSolidMaterial, isWalkableSupportMaterial } from './materials';
import { hashSeedString } from './noise';
import type { Vec3i, VoxelWorld } from './world';

export interface PlannedResourceBundle {
  materialId: MaterialId;
  quantity: number;
  /** Distance in meters along the tree's fall direction */
  offsetAlongFall: number;
  /** Small perpendicular spread in meters */
  lateralOffset: number;
}

export interface FellingTreeState {
  id: string;
  baseX: number;
  baseY: number;
  baseZ: number;
  dirX: number;
  dirZ: number;
  trunkHeight: number;
  canopyRadius: number;
  elapsedSec: number;
  durationSec: number;
  workerAgentId: string | null;
  originClanId: string | null;
  /** Strict idempotency flag so bundles can never spawn more than once */
  yieldsSpawned: boolean;
  plannedBundles: PlannedResourceBundle[];
}

export interface DetectedTree {
  treeId: string;
  base: Vec3i;
  trunkVoxels: Vec3i[];
  canopyVoxels: Vec3i[];
  trunkHeight: number;
  canopyCount: number;
  isMature: boolean;
}

export interface ForestryStats {
  treesHarvested: number;
  timberFelledUnits: number;
  timberRecoveredUnits: number;
  timberDecayedUnits: number;
  branchesFelledUnits: number;
  branchesRecoveredUnits: number;
  leavesFelledUnits: number;
  leavesRecoveredUnits: number;
  seedsFelledUnits: number;
  firewoodSplitUnits: number;
  woodConsumedForFirewoodUnits: number;
  protectedSaplingsSkipped: number;
  seedReserveSkips: number;
}

export function createEmptyForestryStats(): ForestryStats {
  return {
    treesHarvested: 0,
    timberFelledUnits: 0,
    timberRecoveredUnits: 0,
    timberDecayedUnits: 0,
    branchesFelledUnits: 0,
    branchesRecoveredUnits: 0,
    leavesFelledUnits: 0,
    leavesRecoveredUnits: 0,
    seedsFelledUnits: 0,
    firewoodSplitUnits: 0,
    woodConsumedForFirewoodUnits: 0,
    protectedSaplingsSkipped: 0,
    seedReserveSkips: 0,
  };
}

/**
 * Documented decay / cleanup lifetimes (in simulated seconds; 1 sim day = 600 sim sec).
 * Uncollected organic litter decomposes first; felled hardwood logs endure much longer
 * and any decayed timber is recorded honestly in ForestryStats.timberDecayedUnits.
 */
export const RESOURCE_DECAY_SEC: Partial<Record<MaterialId, number>> = {
  [MaterialId.LEAVES]: 1800, // 3 sim days
  [MaterialId.SEEDS]: 2400, // 4 sim days
  [MaterialId.BERRIES]: 2100, // 3.5 sim days
  [MaterialId.HARVESTED_CROP]: 3000, // 5 sim days
  [MaterialId.BRANCHES]: 6000, // 10 sim days
  [MaterialId.WOOD]: 12000, // 20 sim days
  [MaterialId.FIREWOOD]: 12000, // 20 sim days
};

export const DEFAULT_RESOURCE_DECAY_SEC = 9000; // 15 sim days

export function getResourceDecaySec(materialId: MaterialId): number {
  return RESOURCE_DECAY_SEC[materialId] ?? DEFAULT_RESOURCE_DECAY_SEC;
}

/** Natural substrates on which a living wild tree trunk can be rooted. */
export function isNaturalTreeRootSoil(mat: MaterialId): boolean {
  return (
    mat === MaterialId.GRASS ||
    mat === MaterialId.FERTILE_SOIL ||
    mat === MaterialId.SOIL ||
    mat === MaterialId.SAND ||
    mat === MaterialId.CLAY
  );
}

/** Constructed structural materials that must never be mistaken for a wild tree. */
function isConstructedBuildingBlock(mat: MaterialId): boolean {
  return (
    mat === MaterialId.TIMBER_PLANK ||
    mat === MaterialId.STONE_BRICK ||
    mat === MaterialId.STORAGE_CRATE ||
    mat === MaterialId.MARKET_STALL ||
    mat === MaterialId.TIMBER_STAIR ||
    mat === MaterialId.TIMBER_LADDER ||
    mat === MaterialId.TIMBER_BRIDGE
  );
}

/** Deterministic [0, 1) hash helper (no Math.random in sim-critical forestry paths). */
export function deterministicUnitHash(seed: string, x: number, y: number, z: number, salt: number): number {
  let h = hashSeedString(seed) ^ Math.imul(x + 37, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(z + 53, 1442695041) ^ Math.imul(salt + 11, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Checks whether (wx, wy, wz) is the ground-rooted base of a natural living tree trunk
 * (not a sapling, not an upper trunk block, and not part of a constructed timber shelter).
 */
export function isNaturalTreeTrunkBase(world: VoxelWorld, wx: number, wy: number, wz: number): boolean {
  if (world.getVoxel(wx, wy, wz) !== MaterialId.WOOD) return false;
  const below = world.getVoxel(wx, wy - 1, wz);
  if (!isNaturalTreeRootSoil(below)) return false;

  // Must have at least one more trunk block above (distinguishes tree from lone placed log)
  if (world.getVoxel(wx, wy + 1, wz) !== MaterialId.WOOD) return false;

  // Reject if directly adjacent to constructed housing/shelter blocks
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let dy = 0; dy <= 2; dy++) {
    for (const [dx, dz] of dirs) {
      if (isConstructedBuildingBlock(world.getVoxel(wx + dx, wy + dy, wz + dz))) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Detects a natural tree containing (wx, wy, wz) by tracing down to its ground-rooted trunk base
 * and collecting its complete trunk column + owned canopy LEAVES (excluding leaves strictly
 * closer to a neighboring living tree trunk).
 */
export function detectMatureTreeAt(world: VoxelWorld, wx: number, wy: number, wz: number): DetectedTree | null {
  if (world.getVoxel(wx, wy, wz) !== MaterialId.WOOD) return null;

  // Trace downward to trunk base (max 8 blocks)
  let baseY = wy;
  for (let step = 0; step < 8; step++) {
    if (world.getVoxel(wx, baseY - 1, wz) === MaterialId.WOOD) {
      baseY--;
    } else {
      break;
    }
  }

  if (!isNaturalTreeTrunkBase(world, wx, baseY, wz)) {
    return null;
  }

  // Collect full vertical trunk column
  const trunkVoxels: Vec3i[] = [];
  for (let ty = 0; ty < 10; ty++) {
    const curY = baseY + ty;
    if (world.getVoxel(wx, curY, wz) === MaterialId.WOOD) {
      trunkVoxels.push({ x: wx, y: curY, z: wz });
    } else {
      break;
    }
  }

  const trunkHeight = trunkVoxels.length;
  if (trunkHeight < 2) return null;

  // Discover neighboring living trunks within radius 6 so shared canopies partition cleanly
  const otherTrunks: Vec3i[] = [];
  for (let dx = -6; dx <= 6; dx++) {
    for (let dz = -6; dz <= 6; dz++) {
      if (dx === 0 && dz === 0) continue;
      const nx = wx + dx;
      const nz = wz + dz;
      for (let ny = baseY - 2; ny <= baseY + 2; ny++) {
        if (isNaturalTreeTrunkBase(world, nx, ny, nz)) {
          otherTrunks.push({ x: nx, y: ny, z: nz });
          break;
        }
      }
    }
  }

  // Bounded BFS from trunk upper blocks to collect owned canopy LEAVES
  const canopyVoxels: Vec3i[] = [];
  const visited = new Set<string>();
  const queue: Vec3i[] = [];
  const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

  for (const tv of trunkVoxels) {
    visited.add(keyOf(tv.x, tv.y, tv.z));
    queue.push(tv);
  }

  const maxY = baseY + trunkHeight + 3;
  const minY = Math.max(1, baseY + 1);
  const dirs6: Array<[number, number, number]> = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];

  let head = 0;
  while (head < queue.length && canopyVoxels.length < 140) {
    const cur = queue[head++];
    for (const [dx, dy, dz] of dirs6) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nz = cur.z + dz;
      if (ny < minY || ny > maxY) continue;
      if (Math.abs(nx - wx) > 3 || Math.abs(nz - wz) > 3) continue;
      const k = keyOf(nx, ny, nz);
      if (visited.has(k)) continue;
      visited.add(k);

      const mat = world.getVoxel(nx, ny, nz);
      if (mat !== MaterialId.LEAVES) continue;

      // Ownership test: if strictly closer to another living trunk, leave it with that neighbor
      const distSelfSq = (nx - wx) * (nx - wx) + (nz - wz) * (nz - wz);
      let closerToNeighbor = false;
      for (const ot of otherTrunks) {
        const distOtherSq = (nx - ot.x) * (nx - ot.x) + (nz - ot.z) * (nz - ot.z);
        if (distOtherSq < distSelfSq) {
          closerToNeighbor = true;
          break;
        }
      }
      if (closerToNeighbor) continue;

      canopyVoxels.push({ x: nx, y: ny, z: nz });
      queue.push({ x: nx, y: ny, z: nz });
    }
  }

  // Also sweep any directly overhanging orphan leaves right over this trunk (dist <= 2)
  // that may have been separated by 1 diagonal voxel from the trunk
  for (let dy = Math.max(2, trunkHeight - 2); dy <= trunkHeight + 2; dy++) {
    const ny = baseY + dy;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const nx = wx + dx;
        const nz = wz + dz;
        const k = keyOf(nx, ny, nz);
        if (visited.has(k)) continue;
        if (world.getVoxel(nx, ny, nz) !== MaterialId.LEAVES) continue;
        const distSelfSq = dx * dx + dz * dz;
        let closerToNeighbor = false;
        for (const ot of otherTrunks) {
          const distOtherSq = (nx - ot.x) * (nx - ot.x) + (nz - ot.z) * (nz - ot.z);
          if (distOtherSq < distSelfSq) {
            closerToNeighbor = true;
            break;
          }
        }
        if (!closerToNeighbor) {
          visited.add(k);
          canopyVoxels.push({ x: nx, y: ny, z: nz });
        }
      }
    }
  }

  const isMature = trunkHeight >= 3 && canopyVoxels.length >= 6;
  return {
    treeId: `tree_${wx}_${baseY}_${wz}`,
    base: { x: wx, y: baseY, z: wz },
    trunkVoxels,
    canopyVoxels,
    trunkHeight,
    canopyCount: canopyVoxels.length,
    isMature,
  };
}

/**
 * Computes deterministic, finite, bounded timber & byproduct bundles proportional to tree size.
 * Produces at most 6 compact bundles per felled tree (zero spam, zero duplication).
 */
export function planTreeYields(
  tree: DetectedTree,
  worldSeed: string,
  tick: number
): {
  bundles: PlannedResourceBundle[];
  totals: { wood: number; branches: number; leaves: number; seeds: number };
} {
  const trunkH = Math.max(2, Math.min(8, tree.trunkHeight));
  const canopyN = tree.canopyCount;

  // Finite timber yield: 2 raw wood units per trunk meter (e.g. 4m oak -> 8 wood units = 34.56 kg)
  const totalWood = trunkH * 2;
  // Branches / kindling proportional to canopy volume (2..5 units)
  const totalBranches = canopyN > 0 ? Math.max(2, Math.min(5, Math.round(canopyN / 9))) : 1;
  // Organic foliage proportional to canopy volume (2..4 units)
  const totalLeaves = canopyN >= 6 ? Math.max(2, Math.min(4, Math.round(canopyN / 12))) : 0;
  // Biologically finite viable seeds: 0..2 from mature trees only (deterministic hash)
  let totalSeeds = 0;
  if (tree.isMature) {
    const r = deterministicUnitHash(worldSeed, tree.base.x, tree.base.y, tree.base.z, tick + 71);
    if (r < 0.35) totalSeeds = 1;
    else if (r < 0.72) totalSeeds = 2;
    else totalSeeds = 0;
  }

  const bundles: PlannedResourceBundle[] = [];

  // Split raw logs into 2..3 compact bundles along the fallen trunk axis
  const logBundleCount = totalWood >= 10 ? 3 : 2;
  let remainingWood = totalWood;
  for (let i = 0; i < logBundleCount; i++) {
    const qty = i === logBundleCount - 1 ? remainingWood : Math.ceil(remainingWood / (logBundleCount - i));
    remainingWood -= qty;
    if (qty > 0) {
      bundles.push({
        materialId: MaterialId.WOOD,
        quantity: qty,
        offsetAlongFall: 1.5 + i * 1.15,
        lateralOffset: i % 2 === 0 ? -0.25 : 0.25,
      });
    }
  }

  // 1 compact branch/kindling bundle near upper trunk / lower crown
  if (totalBranches > 0) {
    bundles.push({
      materialId: MaterialId.BRANCHES,
      quantity: totalBranches,
      offsetAlongFall: Math.min(trunkH + 0.3, 4.2),
      lateralOffset: -0.65,
    });
  }

  // 1 compact foliage bundle in the crown landing zone
  if (totalLeaves > 0) {
    bundles.push({
      materialId: MaterialId.LEAVES,
      quantity: totalLeaves,
      offsetAlongFall: Math.min(trunkH + 0.8, 4.8),
      lateralOffset: 0.65,
    });
  }

  // 0..1 finite seed bundle near the crown edge
  if (totalSeeds > 0) {
    bundles.push({
      materialId: MaterialId.SEEDS,
      quantity: totalSeeds,
      offsetAlongFall: Math.min(trunkH + 0.5, 4.4),
      lateralOffset: 0.15,
    });
  }

  return {
    bundles,
    totals: {
      wood: totalWood,
      branches: totalBranches,
      leaves: totalLeaves,
      seeds: totalSeeds,
    },
  };
}

/**
 * Returns candidate ground-level, non-canopy, standable work cells adjacent to a tree base,
 * sorted by preference (cardinal adjacent first, then closest to the approaching worker).
 */
export function findSafeTreeWorkCandidates(
  world: VoxelWorld,
  base: Vec3i,
  agentPos: { x: number; y: number; z: number }
): Vec3i[] {
  const candidates: Array<{ pos: Vec3i; score: number }> = [];
  const offsets: Array<[number, number, boolean]> = [
    [1, 0, true],
    [-1, 0, true],
    [0, 1, true],
    [0, -1, true],
    [1, 1, false],
    [1, -1, false],
    [-1, 1, false],
    [-1, -1, false],
  ];

  for (const [dx, dz, isCardinal] of offsets) {
    const nx = base.x + dx;
    const nz = base.z + dz;
    // Check ground-level elevations within ±1 block of the trunk base ONLY (never elevated canopy!)
    for (const dy of [0, -1, 1]) {
      const ny = base.y + dy;
      if (!world.isSafeGroundStandable(nx, ny, nz)) continue;
      // Verify the block directly beneath is NOT leaves and NOT a natural trunk top
      const belowMat = world.getVoxel(nx, ny - 1, nz);
      if (!isWalkableSupportMaterial(belowMat) || belowMat === MaterialId.WOOD) continue;

      const distToAgent = Math.hypot(nx + 0.5 - agentPos.x, nz + 0.5 - agentPos.z);
      const score = distToAgent + (isCardinal ? 0 : 0.75) + Math.abs(dy) * 0.6;
      candidates.push({ pos: { x: nx, y: ny, z: nz }, score });
      break;
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates.map((c) => c.pos);
}

/**
 * Validates that an inhabitant is standing on a valid ground-level work cell within safe
 * felling reach of the tree trunk base (NOT on LEAVES, NOT on top of a trunk, NOT floating).
 */
export function isWorkerAtSafeTreeWorkPosition(
  world: VoxelWorld,
  agentPos: { x: number; y: number; z: number },
  treeBase: Vec3i
): boolean {
  const ax = Math.floor(agentPos.x);
  const ay = Math.floor(agentPos.y + 0.05);
  const az = Math.floor(agentPos.z);

  // Must be horizontally within 2.05m of trunk center, and NOT occupying the trunk column itself
  const horizDist = Math.hypot(agentPos.x - (treeBase.x + 0.5), agentPos.z - (treeBase.z + 0.5));
  if (horizDist > 2.05 || horizDist < 0.45) return false;
  if (ax === treeBase.x && az === treeBase.z) return false;

  // Must be at ground level near trunk base (within ±1.35m vertically)
  if (Math.abs(agentPos.y - treeBase.y) > 1.35) return false;

  // Must be supported by safe non-leaf, non-trunk ground
  const below = world.getVoxel(ax, ay - 1, az);
  if (!isWalkableSupportMaterial(below) || below === MaterialId.WOOD) return false;

  return world.isSafeGroundStandable(ax, ay, az);
}

/**
 * Deterministically chooses a safe tree fall direction pointing AWAY from the worker
 * and preferring open, dry, non-structural ground.
 */
export function chooseSafeFallDirection(
  world: VoxelWorld,
  base: Vec3i,
  workerPos: { x: number; y: number; z: number } | null,
  trunkHeight: number
): { dirX: number; dirZ: number } {
  const compass: Array<[number, number]> = [
    [1, 0],
    [0.7071, 0.7071],
    [0, 1],
    [-0.7071, 0.7071],
    [-1, 0],
    [-0.7071, -0.7071],
    [0, -1],
    [0.7071, -0.7071],
  ];

  let awayX = 1;
  let awayZ = 0;
  if (workerPos) {
    const dx = base.x + 0.5 - workerPos.x;
    const dz = base.z + 0.5 - workerPos.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.05) {
      awayX = dx / len;
      awayZ = dz / len;
    }
  }

  let bestDir = { dirX: awayX, dirZ: awayZ };
  let bestScore = -Infinity;

  for (const [cx, cz] of compass) {
    // Dot product with "away from worker": +1 is directly away, -1 is directly onto worker
    const awayDot = cx * awayX + cz * awayZ;
    let score = awayDot * 14;
    if (awayDot < -0.15) score -= 30; // Never fall toward worker if avoidable

    // Sample landing corridor 2..trunkHeight+1 meters out
    for (let step = 2; step <= Math.min(6, trunkHeight + 1); step++) {
      const sx = Math.round(base.x + cx * step);
      const sz = Math.round(base.z + cz * step);
      const gy = world.getSafeGroundY(sx, sz);
      const surfBelow = world.getVoxel(sx, gy - 1, sz);
      const atSurf = world.getVoxel(sx, gy, sz);
      if (atSurf === MaterialId.WATER || surfBelow === MaterialId.WATER) {
        score -= 8;
      } else if (isConstructedBuildingBlock(surfBelow) || isConstructedBuildingBlock(atSurf)) {
        score -= 14;
      } else if (Math.abs(gy - base.y) <= 2) {
        score += 2.2;
      } else {
        score -= Math.abs(gy - base.y) * 1.4;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestDir = { dirX: cx, dirZ: cz };
    }
  }

  return bestDir;
}

/**
 * Resolves a safe, grounded, non-overlapping world coordinate for a resource bundle
 * along a fallen tree's corridor so bundles never spawn inside solid terrain, underwater,
 * or on floating canopy blocks.
 */
export function resolveGroundedBundlePosition(
  world: VoxelWorld,
  base: Vec3i,
  dirX: number,
  dirZ: number,
  offsetAlongFall: number,
  lateralOffset: number
): { x: number; y: number; z: number } {
  const perpX = -dirZ;
  const perpZ = dirX;
  const idealX = base.x + 0.5 + dirX * offsetAlongFall + perpX * lateralOffset;
  const idealZ = base.z + 0.5 + dirZ * offsetAlongFall + perpZ * lateralOffset;

  const tryOffsets: Array<[number, number]> = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
  ];

  for (const [ox, oz] of tryOffsets) {
    const gx = Math.floor(idealX) + ox;
    const gz = Math.floor(idealZ) + oz;
    const gy = world.getSafeGroundY(gx, gz);
    const below = world.getVoxel(gx, gy - 1, gz);
    const at = world.getVoxel(gx, gy, gz);
    if (
      isWalkableSupportMaterial(below) &&
      below !== MaterialId.WOOD &&
      at !== MaterialId.WATER &&
      !isSolidMaterial(at)
    ) {
      const fx = ox === 0 && oz === 0 ? idealX : gx + 0.5;
      const fz = ox === 0 && oz === 0 ? idealZ : gz + 0.5;
      return { x: fx, y: gy + 0.28, z: fz };
    }
  }

  // Guaranteed fallback: exact trunk base ground (which was just cleared to AIR)
  const fallbackY = world.getSafeGroundY(base.x, base.z);
  return { x: base.x + 0.5, y: fallbackY + 0.28, z: base.z + 0.5 };
}

/**
 * Counts distinct living mature trees within a horizontal radius of (centerX, centerZ)
 * for sustainable forestry seed-tree reserve decisions.
 */
export function countNearbyMatureTrees(
  world: VoxelWorld,
  centerX: number,
  centerZ: number,
  radius: number
): number {
  const cx = Math.floor(centerX);
  const cz = Math.floor(centerZ);
  let count = 0;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > radius * radius) continue;
      const wx = cx + dx;
      const wz = cz + dz;
      const gy = world.getSafeGroundY(wx, wz);
      if (
        world.getVoxel(wx, gy, wz) === MaterialId.WOOD &&
        isNaturalTreeTrunkBase(world, wx, gy, wz)
      ) {
        // Confirm trunk has at least 3 blocks + leaves nearby
        if (world.getVoxel(wx, gy + 2, wz) === MaterialId.WOOD) {
          count++;
        }
      }
    }
  }
  return count;
}
