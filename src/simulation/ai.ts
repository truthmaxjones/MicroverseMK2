import {
  MaterialId,
  computeItemMassKg,
  getMaterial,
  getMaterialFriction,
  isClimbableMaterial,
  isEdibleMaterial,
  isFluidMaterial,
  isSolidMaterial,
  isStepFriendlyMaterial,
  isWalkableSupportMaterial,
} from './materials';
import {
  Inhabitant,
  AgentGoalType,
  KnownLocation,
  advancePersonalAmbition,
  consumeFoodFromInventory,
  logAgentDecision,
  markLastDecisionOutcome,
} from './inhabitants';
import {
  ShelterBlueprint,
  Stockpile,
  addItemToInventory,
  findFirstEdible,
  getInventoryMassKg,
  getItemCount,
  getTotalEdibleCount,
  removeItemFromInventory,
  transferItem,
} from './inventory';
import { VoxelWorld, Vec3i, DynamicObject, MAX_WATER_VOLUME } from './world';
import {
  countNearbyMatureTrees,
  detectMatureTreeAt,
  deterministicUnitHash,
  findSafeTreeWorkCandidates,
  isNaturalTreeTrunkBase,
  isWorkerAtSafeTreeWorkPosition,
} from './forestry';
import type { SocietySystem } from './society';
import type { EcologySystem } from './ecology';
import type { HousingSystem, Property } from './housing';
import type { EconomySystem } from './economy';
import type { HistoryLog, SeasonName } from './history';
import type { KnowledgeSystem } from './knowledge';
import type { FireSystem } from './fire';
import { ANIMAL_SPECIES, type FaunaSystem } from './fauna';
import type { AgricultureSystem, CropFamilyId } from './agriculture';
import type { WishCouncilSystem } from './wishes';
import { type CraftingAndToolsSystem, TOOL_RECIPES, ALL_TOOL_TYPES } from './crafting';
import type { EventDrivenScheduler } from './scheduler';
import type { HierarchicalSpatialIndex } from './spatialIndex';
import type { SharedSimulationCache } from './simulationCache';
import type { WaterEngineeringSystem } from './waterEngineering';
import type { ModularConstructionSystem } from './modularConstruction';
import type { TransportationSystem } from './transportation';
import { assessFoodReserve, scoreRoadUseUtility } from './civilizationCoordination';
import { getPhysicalDimensionsForSize } from './biologicalDevelopment';
import { deriveActivityStatus } from './inhabitants';
import { blendRecoveryScore, computeSleepQualityScore, scoreExplorationUtility, scoreRoadProjectUtility } from './civilizationIncentives';

/**
 * Clean extension point for future advanced reasoning systems (e.g. strategic/cultural planning)
 * without calling external models during real-time simulation ticks.
 */
export interface ReasoningAdvisor {
  suggestGoalBias?(agent: Inhabitant, context: AIContext): Partial<Record<AgentGoalType, number>>;
}

export interface AIContext {
  world: VoxelWorld;
  inhabitants: Inhabitant[];
  stockpiles: Stockpile[];
  shelter: ShelterBlueprint;
  tick: number;
  dayCount?: number;
  timeOfDay: number; // 0..24
  season?: SeasonName;
  society?: SocietySystem;
  ecology?: EcologySystem;
  housing?: HousingSystem;
  economy?: EconomySystem;
  history?: HistoryLog;
  knowledge?: KnowledgeSystem;
  fire?: FireSystem;
  fauna?: FaunaSystem;
  agriculture?: AgricultureSystem;
  wishes?: WishCouncilSystem;
  crafting?: CraftingAndToolsSystem;
  waterEngineering?: WaterEngineeringSystem;
  modularConstruction?: ModularConstructionSystem;
  transportation?: TransportationSystem;
  scheduler?: EventDrivenScheduler;
  spatialIndex?: HierarchicalSpatialIndex;
  cache?: SharedSimulationCache;
  aiRoutineEvalIntervalTicks?: number;
  advisor?: ReasoningAdvisor;
  onDecision?: () => void;
  shouldBuildRoad?: (from: Vec3i, to: Vec3i, clanId: string | null) => boolean;
  onBuildRoad?: (agent: Inhabitant, from: Vec3i, to: Vec3i) => boolean;
  onNavRecoveryEvent?: (
    event:
      | 'stuck'
      | 'reroute_attempt'
      | 'reroute_success'
      | 'safe_local_recovery'
      | 'failed_harvest_approach'
      | 'canopy_support'
      | 'resource_collision'
      | 'goal_churn'
      | 'unreachable_target',
    detail?: string
  ) => void;
  onStuckDurationObserved?: (sec: number) => void;
}

function posKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function isTargetBlacklisted(agent: Inhabitant, x: number, y: number, z: number, tick: number): boolean {
  const k = posKey(x, y, z);
  return agent.memory.failedTargets.some((f) => f.key === k && f.expiresAtTick > tick);
}

function blacklistTarget(
  agent: Inhabitant,
  x: number,
  y: number,
  z: number,
  tick: number,
  reason: string,
  durationTicks = 260
): void {
  const k = posKey(x, y, z);
  agent.memory.failedTargets = agent.memory.failedTargets.filter((f) => f.expiresAtTick > tick && f.key !== k);
  agent.memory.failedTargets.push({ key: k, expiresAtTick: tick + durationTicks, reason });
  if (agent.memory.failedTargets.length > 36) {
    agent.memory.failedTargets.shift();
  }
}

function upsertKnownLocation(list: KnownLocation[], loc: KnownLocation, maxLen = 16): void {
  const existing = list.find((l) => l.x === loc.x && l.y === loc.y && l.z === loc.z);
  if (existing) {
    existing.materialId = loc.materialId;
    existing.lastSeenTick = loc.lastSeenTick;
    existing.confidence = Math.min(1, existing.confidence + 0.2);
    return;
  }
  list.push(loc);
  if (list.length > maxLen) {
    list.sort((a, b) => b.lastSeenTick - a.lastSeenTick);
    list.length = maxLen;
  }
}

/**
 * Environmental observation sweep around an inhabitant.
 * Populates individual memories of food, water banks, trees, and exposed stone.
 */
export function observeEnvironment(agent: Inhabitant, ctx: AIContext, radius = 13): void {
  const { world, tick } = ctx;
  const ax = Math.floor(agent.x);
  const az = Math.floor(agent.z);

  // Sample grid around agent (step 1 near, step 2 further out for speed)
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dz * dz > radius * radius) continue;
      if (Math.abs(dx) > 6 && (dx & 1) !== 0) continue;
      if (Math.abs(dz) > 6 && (dz & 1) !== 0) continue;

      const wx = ax + dx;
      const wz = az + dz;

      // Scan vertical band around surface (using revision-invalidated terrain height cache when available)
      const surfY = ctx.cache ? ctx.cache.getSurfaceY(world, wx, wz) : world.getSurfaceY(wx, wz);
      for (let dy = -2; dy <= 3; dy++) {
        const wy = surfY + dy;
        const mat = world.getVoxel(wx, wy, wz);
        if (mat === MaterialId.AIR) continue;

        if (mat === MaterialId.BERRY_BUSH || mat === MaterialId.WILD_PLANT) {
          upsertKnownLocation(agent.memory.foodSites, {
            x: wx,
            y: wy,
            z: wz,
            materialId: mat,
            lastSeenTick: tick,
            confidence: 1,
          });
        } else if (mat === MaterialId.WOOD) {
          // ONLY record true ground-rooted living tree trunk bases (never upper trunks, saplings, or buildings!)
          if (isNaturalTreeTrunkBase(world, wx, wy, wz)) {
            upsertKnownLocation(agent.memory.woodSites, {
              x: wx,
              y: wy,
              z: wz,
              materialId: mat,
              lastSeenTick: tick,
              confidence: 1,
            });
          }
        } else if (
          (mat === MaterialId.RAW_STONE || mat === MaterialId.STONE || mat === MaterialId.IRON_ORE || mat === MaterialId.COPPER_ORE || mat === MaterialId.COAL) &&
          wy >= surfY - 1
        ) {
          // Ensure exposed (has air adjacent)
          if (
            world.getVoxel(wx, wy + 1, wz) === MaterialId.AIR ||
            world.getVoxel(wx + 1, wy, wz) === MaterialId.AIR ||
            world.getVoxel(wx - 1, wy, wz) === MaterialId.AIR
          ) {
            upsertKnownLocation(agent.memory.stoneSites, {
              x: wx,
              y: wy,
              z: wz,
              materialId: mat,
              lastSeenTick: tick,
              confidence: 1,
            });
          }
        }
      }

      // Check standable shoreline adjacent to drinkable water
      if (world.isStandable(wx, surfY, wz) && world.hasAdjacentWater(wx, surfY, wz)) {
        upsertKnownLocation(agent.memory.waterSites, {
          x: wx,
          y: surfY,
          z: wz,
          materialId: MaterialId.WATER,
          lastSeenTick: tick,
          confidence: 1,
        });
      }
    }
  }

  // Prune depleted sites from memory if nearby
  const pruneIfDepleted = (list: KnownLocation[], validCheck: (loc: KnownLocation) => boolean) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const l = list[i];
      const dist = Math.hypot(l.x - agent.x, l.z - agent.z);
      if (dist < 12 && !validCheck(l)) {
        list.splice(i, 1);
      }
    }
  };

  pruneIfDepleted(agent.memory.foodSites, (l) => {
    const m = world.getVoxel(l.x, l.y, l.z);
    return m === MaterialId.BERRY_BUSH || m === MaterialId.WILD_PLANT;
  });
  pruneIfDepleted(agent.memory.woodSites, (l) => {
    const m = world.getVoxel(l.x, l.y, l.z);
    if (m === MaterialId.SAPLING) {
      ctx.ecology?.recordProtectedSaplingSkip();
      return false;
    }
    return isNaturalTreeTrunkBase(world, l.x, l.y, l.z);
  });
  pruneIfDepleted(agent.memory.stoneSites, (l) => {
    const m = world.getVoxel(l.x, l.y, l.z);
    return m === MaterialId.RAW_STONE || m === MaterialId.STONE || m === MaterialId.IRON_ORE || m === MaterialId.COPPER_ORE || m === MaterialId.COAL;
  });
  pruneIfDepleted(agent.memory.waterSites, (l) => Boolean(world.hasAdjacentWater(l.x, l.y, l.z)));
}

/**
 * Bounded 3D grid A* pathfinder across voxel terrain.
 * Supports stepping up/down elevation, stairs, ladders, and bridges over water,
 * rejects diagonal corner clipping, and returns null when a route is physically blocked.
 */
export function findVoxelPath(
  world: VoxelWorld,
  start: Vec3i,
  goal: Vec3i,
  reachRadius = 1,
  maxExpansions = 360
): Vec3i[] | null {
  const startNode: Vec3i = { x: start.x, y: start.y, z: start.z };

  // Snap start Y to standable if slightly off
  if (!world.isStandable(startNode.x, startNode.y, startNode.z)) {
    for (let dy = -2; dy <= 2; dy++) {
      if (world.isStandable(startNode.x, startNode.y + dy, startNode.z)) {
        startNode.y += dy;
        break;
      }
    }
  }

  interface Node {
    x: number;
    y: number;
    z: number;
    g: number;
    f: number;
    parent: Node | null;
  }

  const h = (x: number, y: number, z: number) =>
    Math.abs(x - goal.x) + Math.abs(z - goal.z) + Math.abs(y - goal.y) * 1.3;

  const startH = h(startNode.x, startNode.y, startNode.z);
  const rootNode: Node = { ...startNode, g: 0, f: startH, parent: null };
  const open: Node[] = [rootNode];
  const gScores = new Map<string, number>();
  const closed = new Set<string>();
  gScores.set(posKey(startNode.x, startNode.y, startNode.z), 0);

  let bestNode = rootNode;
  let bestH = startH;

  const dirs: Array<[number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];

  const pushNeighbor = (cur: Node, nx: number, ny: number, nz: number, stepCost: number) => {
    const nKey = posKey(nx, ny, nz);
    if (closed.has(nKey)) return;
    const ng = cur.g + stepCost;
    const prevG = gScores.get(nKey);
    if (prevG === undefined || ng < prevG) {
      gScores.set(nKey, ng);
      open.push({
        x: nx,
        y: ny,
        z: nz,
        g: ng,
        f: ng + h(nx, ny, nz),
        parent: cur,
      });
    }
  };

  let expansions = 0;

  while (open.length > 0 && expansions < maxExpansions) {
    // Pop lowest f
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();

    const cKey = posKey(cur.x, cur.y, cur.z);
    if (closed.has(cKey)) continue;
    closed.add(cKey);
    expansions++;

    const distToGoal = Math.hypot(cur.x - goal.x, cur.z - goal.z);
    const dyGoal = Math.abs(cur.y - goal.y);
    if (distToGoal <= reachRadius + 0.35 && dyGoal <= 2) {
      return reconstructPath(cur);
    }

    const curH = h(cur.x, cur.y, cur.z);
    if (curH < bestH) {
      bestH = curH;
      bestNode = cur;
    }

    // Vertical ladder transitions (climb up or down climbable blocks)
    const atFeet = world.getVoxel(cur.x, cur.y, cur.z);
    const aboveFeet = world.getVoxel(cur.x, cur.y + 1, cur.z);
    const belowFeet = world.getVoxel(cur.x, cur.y - 1, cur.z);

    if (isClimbableMaterial(atFeet) || isClimbableMaterial(aboveFeet)) {
      if (world.isStandable(cur.x, cur.y + 1, cur.z)) {
        pushNeighbor(cur, cur.x, cur.y + 1, cur.z, 1.15);
      }
    }
    if (isClimbableMaterial(atFeet) || isClimbableMaterial(belowFeet)) {
      if (world.isStandable(cur.x, cur.y - 1, cur.z)) {
        pushNeighbor(cur, cur.x, cur.y - 1, cur.z, 1.1);
      }
    }

    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      const isDiag = dx !== 0 && dz !== 0;

      // Prevent diagonal corner cutting through solid walkable walls or water edges at current height
      if (isDiag) {
        const c1Feet = world.getVoxel(cur.x + dx, cur.y, cur.z);
        const c2Feet = world.getVoxel(cur.x, cur.y, cur.z + dz);
        const c1Head = world.getVoxel(cur.x + dx, cur.y + 1, cur.z);
        const c2Head = world.getVoxel(cur.x, cur.y + 1, cur.z + dz);
        const c1Below = world.getVoxel(cur.x + dx, cur.y - 1, cur.z);
        const c2Below = world.getVoxel(cur.x, cur.y - 1, cur.z + dz);
        if (
          isWalkableSupportMaterial(c1Feet) ||
          isWalkableSupportMaterial(c2Feet) ||
          isWalkableSupportMaterial(c1Head) ||
          isWalkableSupportMaterial(c2Head) ||
          isFluidMaterial(c1Feet) ||
          isFluidMaterial(c2Feet) ||
          (isFluidMaterial(c1Below) && !isWalkableSupportMaterial(c1Below)) ||
          (isFluidMaterial(c2Below) && !isWalkableSupportMaterial(c2Below))
        ) {
          continue;
        }
      }

      // Try same level, step up +1, step down -1, safe drop -2
      for (const dy of [0, 1, -1, -2]) {
        const ny = cur.y + dy;
        if (!world.isStandable(nx, ny, nz)) continue;

        // When stepping up, ensure headroom above current cell
        if (dy > 0 && isWalkableSupportMaterial(world.getVoxel(cur.x, cur.y + 2, cur.z))) continue;

        // Also check diagonal corner clearance at target elevation when changing height
        if (isDiag && dy !== 0) {
          if (
            isWalkableSupportMaterial(world.getVoxel(cur.x + dx, ny, cur.z)) ||
            isWalkableSupportMaterial(world.getVoxel(cur.x, ny, cur.z + dz))
          ) {
            continue;
          }
        }

        // Prevent stepping into fluid cells (solid bridges sit at ny - 1 so atDest is AIR)
        const atDest = world.getVoxel(nx, ny, nz);
        if (isFluidMaterial(atDest)) continue;

        const floorMat = world.getVoxel(nx, ny - 1, nz);
        let terrainMultiplier = 1.0;
        if (isStepFriendlyMaterial(floorMat) || isClimbableMaterial(atDest)) {
          // Prefer stairs, bridges, and ladders
          terrainMultiplier = 0.74;
        } else if (floorMat === MaterialId.TIMBER_PLANK || floorMat === MaterialId.STONE_BRICK) {
          terrainMultiplier = 0.85;
        } else {
          const fric = getMaterialFriction(floorMat);
          if (fric < 0.65) terrainMultiplier = 1.12;
        }

        const stepCost = ((isDiag ? 1.414 : 1.0) + Math.abs(dy) * (isStepFriendlyMaterial(floorMat) ? 0.18 : 0.45)) * terrainMultiplier;
        pushNeighbor(cur, nx, ny, nz, stepCost);
        break; // found valid elevation for (nx, nz)
      }
    }
  }

  // Only return a partial path if we hit the expansion ceiling on a long-range route.
  // If open is empty, the target is genuinely unreachable behind a barrier — return null cleanly.
  if (open.length > 0 && bestNode !== rootNode && bestH < startH - 1.5) {
    return reconstructPath(bestNode);
  }
  return null;
}

function reconstructPath(node: { x: number; y: number; z: number; parent: any }): Vec3i[] {
  const path: Vec3i[] = [];
  let cur: any = node;
  while (cur) {
    path.push({ x: cur.x, y: cur.y, z: cur.z });
    cur = cur.parent;
  }
  path.reverse();
  if (path.length > 0) path.shift(); // skip current tile
  return path;
}

function findNearestKnown(
  agent: Inhabitant,
  list: KnownLocation[],
  tick: number
): KnownLocation | null {
  let best: KnownLocation | null = null;
  let bestDist = Infinity;
  for (const l of list) {
    if (isTargetBlacklisted(agent, l.x, l.y, l.z, tick)) continue;
    const d = Math.hypot(l.x - agent.x, l.z - agent.z);
    if (d < bestDist) {
      bestDist = d;
      best = l;
    }
  }
  return best;
}

/**
 * Finds a practical short road extension from a completed household to a useful
 * destination. Candidate destinations are farms, markets, other completed homes,
 * clan stores, and locally known resource sites.
 */
/**
 * Timber cost includes one additional timber unit for each water voxel that
 * must be replaced by a supported bridge deck. Reject spans beyond the
 * material's rated unsupported bridge length.
 */
function estimateRoadWoodCost(world: VoxelWorld, from: Vec3i, to: Vec3i): number | null {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const samples = Math.max(2, Math.ceil(distance));
  let bridgeCells = 0;
  let stairCells = 0;
  let currentSpan = 0;
  let previousY: number | null = null;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = Math.round(from.x + (to.x - from.x) * t);
    const z = Math.round(from.z + (to.z - from.z) * t);
    const waterY = world.findWaterSurfaceY(x, z);
    const y = waterY ?? world.getSurfaceY(x, z);
    if (previousY !== null && Math.abs(y - previousY) > 1) return null;
    if (previousY !== null && y !== previousY && waterY === null) stairCells++;
    if (waterY !== null) {
      bridgeCells++;
      currentSpan++;
      if (currentSpan > 4) return null;
    } else {
      currentSpan = 0;
    }
    previousY = y;
  }
  return Math.max(2, Math.ceil(distance / 4)) + bridgeCells + stairCells;
}

function findRoadProject(
  agent: Inhabitant,
  ctx: AIContext,
  stockpile: Stockpile
): { from: Vec3i; to: Vec3i; distance: number; woodNeeded: number; description: string; priority: number; utilityScore: number } | null {
  if (!agent.householdId || !ctx.housing) return null;
  const home = ctx.housing.getHouseholdHousingStatus(agent.householdId, ctx.inhabitants).homeProperty;
  if (!home || !home.completed) return null;

  const from: Vec3i = { x: Math.floor(home.origin.x + 2), y: 0, z: Math.floor(home.origin.z + 2) };
  const candidates: Array<{ x: number; z: number; description: string; priority: number }> = [
    { x: stockpile.position.x, z: stockpile.position.z, description: 'clan stores', priority: 8 },
  ];

  for (const plot of ctx.agriculture?.plots ?? []) {
    if (plot.clanId === agent.clanId) {
      candidates.push({ x: plot.x, z: plot.z, description: 'farm plots', priority: 7 });
    }
  }
  for (const market of ctx.economy?.markets ?? []) {
    candidates.push({ x: market.center.x, z: market.center.z, description: 'market', priority: 9 });
  }
  for (const property of ctx.housing.properties) {
    if (!property.completed || property.id === home.id) continue;
    if (property.type === 'market_stall') {
      candidates.push({ x: property.origin.x + property.width / 2, z: property.origin.z + property.depth / 2, description: 'market stall', priority: 8 });
    } else if (property.type === 'cottage' || property.type === 'family_home' || property.type === 'communal_shelter') {
      candidates.push({ x: property.origin.x + 2, z: property.origin.z + 2, description: 'neighboring home', priority: 5 });
    }
  }
  for (const site of [...agent.memory.foodSites, ...agent.memory.woodSites, ...agent.memory.stoneSites]) {
    candidates.push({ x: site.x, z: site.z, description: 'known resource site', priority: 3 });
  }

  const projects = candidates.map((candidate) => {
    const to: Vec3i = { x: Math.floor(candidate.x), y: 0, z: Math.floor(candidate.z) };
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const woodNeeded = estimateRoadWoodCost(ctx.world, from, to) ?? Number.POSITIVE_INFINITY;
    const availableWood = getItemCount(agent.inventory, MaterialId.WOOD) + getItemCount(stockpile.inventory, MaterialId.WOOD);
    const routeTraffic = (ctx.transportation?.infrastructure ?? []).filter((node) => {
      if (node.clanId !== (agent.clanId ?? 'clan_1')) return false;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const lenSq = dx * dx + dz * dz || 1;
      const routeDistance = (x: number, z: number) => {
        const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (z - from.z) * dz) / lenSq));
        return Math.hypot(x - (from.x + t * dx), z - (from.z + t * dz));
      };
      return routeDistance(node.from.x, node.from.z) <= 6 && routeDistance(node.to.x, node.to.z) <= 6;
    }).reduce((sum, node) => sum + node.trafficCount, 0);
    const utilityScore = scoreRoadUseUtility({
      priority: candidate.priority, distance, woodNeeded, availableWood,
      observedTrips: routeTraffic, tradeTrips: 0, blockedTrips: 0,
    });
    return { from, to, distance, woodNeeded, description: candidate.description, priority: candidate.priority, utilityScore };
  }).filter((project) =>
    project.utilityScore > 0 &&
    !(ctx.shouldBuildRoad && !ctx.shouldBuildRoad(project.from, project.to, agent.clanId))
  ).sort((left, right) => right.utilityScore - left.utilityScore);

  return projects[0] ?? null;
}

function getPrimaryStockpile(ctx: AIContext, agent?: Inhabitant): Stockpile | null {
  if (ctx.stockpiles.length === 0) return null;
  if (agent) {
    if (agent.clanId) {
      const clanStock = ctx.stockpiles.find((s) => s.clanId === agent.clanId);
      if (clanStock) return clanStock;
    }
    let nearest: Stockpile | null = null;
    let bestDist = Infinity;
    for (const s of ctx.stockpiles) {
      const d = Math.hypot(s.position.x - agent.x, s.position.z - agent.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = s;
      }
    }
    if (nearest && bestDist <= 75) return nearest;
  }
  return ctx.stockpiles[0] ?? null;
}

function getDepositKeepQuantity(materialId: MaterialId): number {
  if (materialId === MaterialId.SEEDS) return 1;
  if (isEdibleMaterial(materialId)) return 2;
  return 0;
}

function countDepositableSurplus(
  agentInv: Inhabitant['inventory'],
  stockInv: Stockpile['inventory'] | null
): { totalUnits: number; edibleSurplus: number } {
  const stockFreeMass = stockInv
    ? Math.max(0, stockInv.maxCapacityKg - getInventoryMassKg(stockInv))
    : Infinity;
  let totalUnits = 0;
  let edibleSurplus = 0;
  for (const item of agentInv.items) {
    const surplus = item.quantity - getDepositKeepQuantity(item.materialId);
    if (surplus <= 0) continue;
    const unitMass = computeItemMassKg(item.materialId, 1);
    if (unitMass > stockFreeMass) continue;
    totalUnits += surplus;
    if (isEdibleMaterial(item.materialId) && item.materialId !== MaterialId.SEEDS) {
      edibleSurplus += surplus;
    }
  }
  return { totalUnits, edibleSurplus };
}

function getLearnedBias(agent: Inhabitant, goal: AgentGoalType): number {
  let s = 0;
  let f = 0;
  for (const [key, stat] of Object.entries(agent.memory.actionSuccessCounts)) {
    if (key.startsWith(`${goal}:`)) {
      s += stat.success;
      f += stat.fail;
    }
  }
  if (s + f === 0) return 0;
  return ((s - f * 1.2) / (s + f + 3)) * 12;
}

/**
 * Evaluates utility of candidate goals and constructs a concrete multi-step ActionPlan.
 */
export function selectGoalAndPlan(agent: Inhabitant, ctx: AIContext): void {
  if (!agent.alive) return;
  // Release any expired or abandoned bundle reservations before replanning
  ctx.world.releaseAllReservationsForAgent(agent.id);
  if (agent.lifeStage !== 'infant') {
    observeEnvironment(agent, ctx, 14);
  }
  ctx.onDecision?.();

  const { world, tick, timeOfDay, shelter } = ctx;
  const stockpile = getPrimaryStockpile(ctx, agent);
  const isNight = timeOfDay < 5.5 || timeOfDay >= 20.5;

  const carriedFood = getTotalEdibleCount(agent.inventory);
  const carriedWood = getItemCount(agent.inventory, MaterialId.WOOD);
  const carriedBranches = getItemCount(agent.inventory, MaterialId.BRANCHES);
  const carriedFirewood = getItemCount(agent.inventory, MaterialId.FIREWOOD);
  const carriedStone = getItemCount(agent.inventory, MaterialId.RAW_STONE);
  const carriedMass = getInventoryMassKg(agent.inventory);
  const carryRatio = carriedMass / Math.max(1, agent.inventory.maxCapacityKg);

  const stockSummary = stockpile
    ? ctx.cache
      ? ctx.cache.getStockpileSummary(stockpile, tick)
      : {
          wood: getItemCount(stockpile.inventory, MaterialId.WOOD),
          stone: getItemCount(stockpile.inventory, MaterialId.RAW_STONE),
          food: getTotalEdibleCount(stockpile.inventory),
          seeds: getItemCount(stockpile.inventory, MaterialId.SEEDS),
          firewood: getItemCount(stockpile.inventory, MaterialId.FIREWOOD),
          branches: getItemCount(stockpile.inventory, MaterialId.BRANCHES),
          clay: getItemCount(stockpile.inventory, MaterialId.CLAY),
        }
    : null;
  const stockFood = stockSummary?.food ?? 0;
  const stockWood = stockSummary?.wood ?? 0;
  const stockFirewood = stockSummary?.firewood ?? 0;
  const stockStone = stockSummary?.stone ?? 0;

  // Immediate environmental danger check (standing submerged in deep water)
  const feetMat = world.getVoxel(Math.floor(agent.x), Math.floor(agent.y), Math.floor(agent.z));
  const headMat = world.getVoxel(Math.floor(agent.x), Math.floor(agent.y + 1), Math.floor(agent.z));
  if (isFluidMaterial(headMat) || (isFluidMaterial(feetMat) && world.getWaterLevel(Math.floor(agent.x), Math.floor(agent.y), Math.floor(agent.z)) >= 6)) {
    const safeSpot = findNearestDryGround(world, Math.floor(agent.x), Math.floor(agent.z));
    if (safeSpot) {
      agent.currentGoal = 'ESCAPE_DANGER';
      agent.goalReason = 'Moving out of deep water to dry ground';
      agent.plan = [{ type: 'MOVE', targetPos: safeSpot }];
      agent.path = [];
      logAgentDecision(agent, tick, 'ESCAPE_DANGER', 'MOVE', agent.goalReason);
      return;
    }
  }

  // Life-stage dependent handling for infants (stay safely with mother or home, rest/drink/be fed)
  if (agent.lifeStage === 'infant') {
    const mother = ctx.inhabitants.find((m) => m.id === agent.motherId && m.alive);
    const home = agent.householdId && ctx.housing
      ? ctx.housing.getHouseholdHousingStatus(agent.householdId, ctx.inhabitants).homeProperty
      : null;
    const anchor = home
      ? { x: home.origin.x + 2, y: home.origin.y, z: home.origin.z + 2 }
      : mother
      ? { x: Math.floor(mother.x), y: Math.round(mother.y), z: Math.floor(mother.z) }
      : stockpile
      ? { x: stockpile.position.x + 1, y: stockpile.position.y, z: stockpile.position.z + 1 }
      : { x: shelter.origin.x + 2, y: shelter.origin.y, z: shelter.origin.z + 2 };

    const distAnchor = Math.hypot(agent.x - anchor.x, agent.z - anchor.z);
    if (distAnchor > 3.5 && world.isStandable(anchor.x, anchor.y, anchor.z)) {
      agent.currentGoal = 'REST_RECOVER';
      agent.goalReason = 'Staying close to family caretaker';
      agent.plan = [{ type: 'MOVE', targetPos: anchor }, { type: 'REST', durationSec: 4.5 }];
      agent.path = [];
      agent.currentAction = 'MOVE';
      return;
    }
    agent.currentGoal = 'REST_RECOVER';
    agent.goalReason = 'Infant resting safely under family care';
    agent.plan = [{ type: 'REST', durationSec: 5.0 }];
    agent.path = [];
    agent.currentAction = 'REST';
    return;
  }

  const isChild = agent.lifeStage === 'child';
  const hh = ctx.society?.getHousehold(agent.householdId);
  const hhFood = hh ? getTotalEdibleCount(hh.inventory) : 0;
  const carriedSeeds = getItemCount(agent.inventory, MaterialId.SEEDS);
  const hhSeeds = hh ? getItemCount(hh.inventory, MaterialId.SEEDS) : 0;
  const stockSeeds = stockpile ? getItemCount(stockpile.inventory, MaterialId.SEEDS) : 0;

  // Find needy dependent child in own household or lineage
  const needyChild = !isChild
    ? ctx.inhabitants.find(
        (c) =>
          c.alive &&
          (c.lifeStage === 'infant' || c.lifeStage === 'child') &&
          (c.householdId === agent.householdId || c.motherId === agent.id || c.fatherId === agent.id) &&
          (c.hunger > 45 || c.hydration < 55)
      )
    : undefined;

  // Find active family home or market stall under construction & update persistent longTermGoal
  const hhHousingStatus =
    agent.householdId && ctx.housing
      ? ctx.housing.getHouseholdHousingStatus(agent.householdId, ctx.inhabitants)
      : null;

  const myActiveHomeBuild: Property | undefined = !isChild && ctx.housing
    ? ctx.housing.properties.find(
        (p) =>
          !p.completed &&
          (p.type === 'cottage' || p.type === 'family_home') &&
          (p.ownerHouseholdId === agent.householdId ||
            (agent.clanId && ctx.society?.getHousehold(p.ownerHouseholdId)?.clanId === agent.clanId))
      )
    : undefined;

  const needsFoundingHome = Boolean(
    !isChild &&
      hhHousingStatus &&
      (!hhHousingStatus.homeCompleted || myActiveHomeBuild)
  );

  // Update persistent long-term objective (never erased by temporary survival overrides!)
  if (!isChild) {
    if (needsFoundingHome) {
      agent.longTermGoal = 'ESTABLISH_FOUNDING_HOME';
      agent.longTermGoalReason = myActiveHomeBuild
        ? `Complete ${myActiveHomeBuild.name} (${myActiveHomeBuild.builtCount}/${myActiveHomeBuild.blocks.length} blocks, stage: ${myActiveHomeBuild.constructionStage ?? 'building'})`
        : 'Gather timber and stone to establish a safe founding family home';
    } else if (hhHousingStatus?.overcrowded) {
      agent.longTermGoal = 'EXPAND_FAMILY_HOME';
      agent.longTermGoalReason = `Expand dwelling capacity (${hhHousingStatus.memberCount} residents vs ${hhHousingStatus.bedCapacity} beds)`;
    } else if (hhHousingStatus?.homeProperty && hhHousingStatus.homeProperty.condition < 72) {
      agent.longTermGoal = 'MAINTAIN_HOME';
      agent.longTermGoalReason = `Repair ${hhHousingStatus.homeProperty.name} (condition ${hhHousingStatus.homeProperty.condition.toFixed(0)}%)`;
      // Perform autonomous maintenance repair if real material is available in household/clan storage
      if (ctx.housing && (hh || stockpile)) {
        const invs = [agent.inventory, ...(hh ? [hh.inventory] : []), ...(stockpile ? [stockpile.inventory] : [])];
        ctx.housing.repairProperty({
          prop: hhHousingStatus.homeProperty,
          sourceInventories: invs,
          day: ctx.dayCount ?? 1,
          tick,
          history: ctx.history,
        });
      }
    } else if (needyChild) {
      agent.longTermGoal = 'RAISE_FAMILY';
      agent.longTermGoalReason = 'Care for dependent children and household health';
    } else if (stockFood < 10) {
      agent.longTermGoal = 'SUSTAIN_PROVISIONS';
      agent.longTermGoalReason = 'Build resilient food, water, and winter fuel reserves';
    } else {
      agent.longTermGoal = 'BUILD_SETTLEMENT';
      agent.longTermGoalReason = 'Grow clan prosperity, knowledge, agriculture, and crafts';
    }
  }

  const activeMarketBuild: Property | undefined = !isChild && ctx.housing
    ? ctx.housing.properties.find(
        (p) =>
          !p.completed &&
          p.type === 'market_stall' &&
          Math.hypot(p.origin.x - agent.x, p.origin.z - agent.z) <= 56
      )
    : undefined;

  // Check trade opportunities (buying needed items or selling household surplus)
  const canBuyListing = !isChild && ctx.economy && ctx.society
    ? findAttractiveListingToBuy(agent, ctx)
    : null;
  const surplusToSell = !isChild && ctx.economy
    ? findSurplusToList(agent, hh)
    : null;

  // Check nearby collectible fallen timber / forestry bundles for autonomous hauling
  const nearbyBundle = !isChild && carryRatio < 0.82
    ? findBestCollectibleBundle(agent, ctx, 20)
    : null;
  const nearbyWoodBundle = nearbyBundle?.materialId === MaterialId.WOOD;

  const depositableSurplus = countDepositableSurplus(agent.inventory, stockpile?.inventory ?? null);

  // Score candidate goals using utility curves + personality + learned biases
  const scores: Record<AgentGoalType, number> = {
    ESCAPE_DANGER: 0,
    SATISFY_THIRST:
      agent.hydration < 38
        ? 125 + (38 - agent.hydration) * 2.2
        : agent.hydration < 60
        ? 48 + (60 - agent.hydration) * 1.8
        : 0,
    SATISFY_HUNGER:
      agent.hunger > 65
        ? 120 + (agent.hunger - 65) * 2.2
        : agent.hunger > 42
        ? 46 + (agent.hunger - 42) * 1.7
        : 0,
    CARE_FOR_CHILD:
      needyChild && (carriedFood > 0 || hhFood > 0 || stockFood > 0)
        ? 92 + Math.max(0, needyChild.hunger - 45) * 1.2
        : 0,
    REST_RECOVER:
      agent.energy < 22 || agent.health < 45
        ? 100 + Math.max(0, 22 - agent.energy) * 1.9 + Math.max(0, 45 - agent.health) * 1.2
        : isNight && agent.energy < 78
        ? 50 + (78 - agent.energy) * 0.55
        : agent.pregnancy && agent.energy < 55
        ? 58 + (55 - agent.energy) * 0.7
        : agent.energy < 42
        ? 38
        : 0,
    DEPOSIT_RESOURCES:
      !isChild &&
      stockpile &&
      depositableSurplus.totalUnits > 0 &&
      (carryRatio > 0.48 ||
        carriedWood >= 3 ||
        carriedBranches >= 4 ||
        carriedFirewood >= 4 ||
        carriedStone >= 3 ||
        depositableSurplus.edibleSurplus >= 3)
        ? 48 + carryRatio * 36 + agent.personality.diligence * 12
        : 0,
    COLLECT_TIMBER:
      nearbyBundle
        ? (nearbyWoodBundle ? 54 : nearbyBundle.materialId === MaterialId.BRANCHES || nearbyBundle.materialId === MaterialId.FIREWOOD ? 42 : 34) +
          agent.personality.diligence * 14 +
          (stockWood < 14 && nearbyWoodBundle ? 10 : 0)
        : 0,
    PROCESS_FUEL:
      !isChild &&
      stockpile &&
      stockWood >= 8 &&
      stockFirewood < 6 &&
      !nearbyWoodBundle
        ? 30 + agent.personality.diligence * 12 + agent.skills.woodcutting * 2
        : 0,
    BUILD_HOME: (() => {
      if (!myActiveHomeBuild) return 0;
      const nextBlock = myActiveHomeBuild.blocks.find((b) => !b.built);
      if (!nextBlock) return 0;
      const neededMat = nextBlock.costMaterialId;
      const haveIt =
        getItemCount(agent.inventory, neededMat) > 0 ||
        (hh ? getItemCount(hh.inventory, neededMat) > 0 : false) ||
        (stockpile ? getItemCount(stockpile.inventory, neededMat) > 0 : false);
      if (!haveIt) return 0;
      // Universal founding shelter instinct: prioritize establishing first home strongly over discretionary tasks
      const foundingBonus = !hhHousingStatus?.homeCompleted ? 22 : 0;
      return 54 + foundingBonus + agent.personality.diligence * 20 + agent.skills.building * 4;
    })(),
    BUILD_ROAD: (() => {
      if (isChild || !stockpile || !agent.householdId || !ctx.housing) return 0;
      const project = findRoadProject(agent, ctx, stockpile);
      if (!project) return 0;
      const availableWood = getItemCount(agent.inventory, MaterialId.WOOD) + getItemCount(stockpile.inventory, MaterialId.WOOD);
      if (availableWood < project.woodNeeded) return 0;
      if (ctx.shouldBuildRoad && !ctx.shouldBuildRoad(project.from, project.to, agent.clanId)) return 0;
      return 24 + agent.personality.diligence * 15 + agent.skills.building * 5 +
        (agent.personality.ambition ?? 0.4) * 8 + project.priority + project.utilityScore * 0.35;
    })(),
    BUILD_MARKET: (() => {
      if (!activeMarketBuild) return 0;
      const nextBlock = activeMarketBuild.blocks.find((b) => !b.built);
      if (!nextBlock) return 0;
      const neededMat = nextBlock.costMaterialId;
      const haveIt =
        getItemCount(agent.inventory, neededMat) > 0 ||
        (stockpile ? getItemCount(stockpile.inventory, neededMat) > 0 : false);
      if (!haveIt) return 0;
      return 48 + agent.personality.sociability * 14 + agent.skills.building * 3;
    })(),
    BUILD_SHELTER: (() => {
      if (isChild) return 0;
      if (Math.hypot(agent.x - shelter.origin.x, agent.z - shelter.origin.z) > 52) return 0;
      const nextBlock = findNextBuildableShelterBlock(shelter, world);
      if (!nextBlock) return 0;
      const neededMat = nextBlock.costMaterialId;
      const haveIt =
        getItemCount(agent.inventory, neededMat) > 0 ||
        (stockpile ? getItemCount(stockpile.inventory, neededMat) > 0 : false);
      if (!haveIt) return 0;
      return 38 + agent.personality.diligence * 20 + agent.skills.building * 4;
    })(),
    PLANT_SEED:
      ctx.ecology && (carriedSeeds > 0 || hhSeeds > 0 || stockSeeds > 0)
        ? (isChild ? 26 : 36) + agent.personality.curiosity * 14 + agent.skills.forestry * 4
        : 0,
    TRADE_GOODS:
      !isChild && (canBuyListing || surplusToSell)
        ? (canBuyListing ? 44 : 30) + agent.personality.sociability * 14 + agent.skills.trading * 4
        : 0,
    GATHER_FOOD: (() => {
      const clanPopulation = ctx.inhabitants.filter((a) => a.alive && a.clanId === agent.clanId).length || 1;
      const reserve = assessFoodReserve({
        population: clanPopulation,
        edibleStock: stockFood + hhFood,
        dailyConsumptionPerPerson: 0.5,
        targetDays: 14,
        spoilageRate: 0.08,
      });
      const reserveUrgency = reserve.security === 'critical' ? 48
        : reserve.security === 'low' ? 38
        : reserve.security === 'secure' ? 23 : 12;
      return reserveUrgency + (carriedFood === 0 ? 12 : 0)
        + agent.personality.curiosity * 10 + getLearnedBias(agent, 'GATHER_FOOD');
    })(),
    GATHER_WOOD: isChild
      ? 0
      : (nearbyWoodBundle ? 10 : stockWood < 14 || myActiveHomeBuild ? 36 + (needsFoundingHome && stockWood < 10 ? 10 : 0) : 12) +
        agent.personality.diligence * 14 +
        (agent.body.strength > 45 ? 8 : 0) +
        getLearnedBias(agent, 'GATHER_WOOD'),
    GATHER_STONE: isChild
      ? 0
      : (stockStone < 10 || myActiveHomeBuild ? 31 + (needsFoundingHome && stockStone < 8 ? 10 : 0) : 10) +
        agent.personality.diligence * 12 +
        (agent.body.strength > 48 ? 10 : 0) +
        getLearnedBias(agent, 'GATHER_STONE'),
    SHARE_KNOWLEDGE: (() => {
      const lastSocial = agent.decisions.find((d) => d.goal === 'SHARE_KNOWLEDGE');
      if (lastSocial && tick - lastSocial.tick < 500) return 0;
      const peer = findNearbyPeer(agent, ctx, 6.5);
      if (!peer || agent.memory.foodSites.length + agent.memory.waterSites.length === 0) return 0;
      return 16 + agent.personality.sociability * 18;
    })(),
    TEND_HEARTH: (() => {
      if (isChild || !ctx.fire || !stockpile) return 0;
      const clanId = agent.clanId ?? 'clan_1';
      const knowsFire = ctx.knowledge ? ctx.knowledge.clanKnows(clanId, 'fire_making') : false;
      const clanHearth = ctx.fire.hearths.find((h) => h.clanId === clanId);
      const hasFuel =
        getItemCount(stockpile.inventory, MaterialId.FIREWOOD) +
          getItemCount(stockpile.inventory, MaterialId.BRANCHES) +
          getItemCount(stockpile.inventory, MaterialId.WOOD) >
        0;
      if (!clanHearth && knowsFire && stockStone >= 2 && hasFuel) {
        return 46 + (ctx.season === 'Winter' || ctx.season === 'Autumn' ? 14 : 0);
      }
      if (clanHearth && clanHearth.fuelBurnSecRemaining < 90 && hasFuel) {
        return 40 + (isNight || ctx.season === 'Winter' ? 18 : 0);
      }
      return 0;
    })(),
    COOK_FOOD: (() => {
      if (isChild || !ctx.fire || !stockpile) return 0;
      const clanId = agent.clanId ?? 'clan_1';
      const knowsCooking = ctx.knowledge ? ctx.knowledge.clanKnows(clanId, 'hearth_cooking') : false;
      if (!knowsCooking) return 0;
      const litHearth = ctx.fire.hearths.find((h) => h.clanId === clanId && h.fuelBurnSecRemaining > 10);
      if (!litHearth) return 0;
      const hasRaw =
        getItemCount(stockpile.inventory, MaterialId.RAW_MEAT) > 0 ||
        getItemCount(stockpile.inventory, MaterialId.RAW_FISH) > 0 ||
        getItemCount(stockpile.inventory, MaterialId.VEGETABLES) > 0 ||
        getItemCount(stockpile.inventory, MaterialId.LEGUMES) > 0 ||
        getItemCount(stockpile.inventory, MaterialId.GRAIN) > 0 ||
        getItemCount(agent.inventory, MaterialId.RAW_MEAT) > 0 ||
        getItemCount(agent.inventory, MaterialId.RAW_FISH) > 0;
      return hasRaw ? 44 + agent.personality.diligence * 12 : 0;
    })(),
    TEND_FARM: (() => {
      if (isChild || !ctx.agriculture || !stockpile) return 0;
      const clanId = agent.clanId ?? 'clan_1';
      const knowsFarm = ctx.knowledge ? ctx.knowledge.clanKnows(clanId, 'seed_cultivation') : false;
      if (!knowsFarm) return 0;
      const readyPlot = ctx.agriculture.plots.find(
        (p) => p.clanId === clanId && (p.stage === 'mature' || p.moisture < 0.45)
      );
      if (readyPlot) return 46 + agent.personality.diligence * 10;
      if (stockSeeds >= 2 && ctx.season !== 'Winter' && ctx.agriculture.plots.filter((p) => p.clanId === clanId).length < 5) {
        return 36 + (ctx.season === 'Spring' ? 14 : 0);
      }
      return 0;
    })(),
    TEND_ANIMALS: (() => {
      if (isChild || !ctx.fauna || !stockpile) return 0;
      const clanId = agent.clanId ?? 'clan_1';
      const knowsDom = ctx.knowledge ? ctx.knowledge.clanKnows(clanId, 'animal_domestication') : false;
      if (!knowsDom) return 0;
      const clanLivestock = ctx.fauna.animals.filter((a) => a.alive && a.domesticated && a.clanId === clanId);
      const needyLivestock = clanLivestock.find((a) => a.hunger > 45 || a.thirst > 45);
      if (needyLivestock) return 44 + agent.personality.diligence * 10;
      if (clanLivestock.length < 4) {
        const nearbyWild = ctx.fauna.animals.find(
          (a) =>
            a.alive &&
            !a.domesticated &&
            (a.species === 'wild_fowl' || a.species === 'deer' || a.species === 'boar' || a.species === 'rabbit') &&
            Math.hypot(a.x - agent.x, a.z - agent.z) < 28
        );
        if (nearbyWild) return 34 + agent.personality.curiosity * 10;
      }
      return 0;
    })(),
    CRAFT_TOOL: (() => {
      if (isChild || !ctx.crafting || !ctx.knowledge || !stockpile) return 0;
      const clanId = agent.clanId ?? 'clan_1';
      const activeTools = ctx.crafting.getClanTools(clanId, false);
      const brokenTools = ctx.crafting.getClanTools(clanId, true).filter((t) => t.broken);
      if (brokenTools.length > 0) return 42 + agent.personality.diligence * 10;
      if (!ctx.crafting.hasWorkstation(clanId, 'workbench') && stockWood >= 4 && stockStone >= 2) {
        return 40 + agent.personality.diligence * 10;
      }
      if (activeTools.length < 4 && (stockWood >= 2 || stockStone >= 2)) {
        return 38 + (agent.personality.inventiveness ?? agent.personality.curiosity) * 14;
      }
      return 0;
    })(),
    FISH_WATER: (() => {
      if (isChild || !ctx.fauna || !stockpile) return 0;
      const nearbyShoals = ctx.fauna.getShoalsNear(agent.x, agent.z, 34).filter((s) => s.population > 3);
      if (nearbyShoals.length === 0) return 0;
      const knowsFishing = ctx.knowledge ? ctx.knowledge.clanKnows(agent.clanId ?? 'clan_1', 'fishing_lore') : false;
      const foodPressure = stockFood + hhFood < 10 ? 16 : 0;
      return 24 + foodPressure + (knowsFishing ? 12 : 0) + (agent.personality.patience ?? agent.personality.caution) * 10;
    })(),
    EXPERIMENT: (() => {
      if (isChild || !ctx.knowledge || !stockpile) return 0;
      if (agent.hunger > 55 || agent.hydration < 45 || agent.energy < 40) return 0;
      const lastExp = agent.decisions.find((d) => d.goal === 'EXPERIMENT');
      if (lastExp && tick - lastExp.tick < 560) return 0;
      const compBlueprints = ctx.knowledge.getEligibleCompositionalBlueprints(agent);
      const topic = ctx.knowledge.pickExperimentTopic(agent.id, agent.clanId);
      if (!topic && compBlueprints.length === 0) return 0;
      const invTrait = agent.personality.inventiveness ?? agent.personality.curiosity;
      return 18 + agent.personality.curiosity * 14 + invTrait * 10 + (compBlueprints.length > 0 ? 8 : 0) + (stockFood >= 6 && stockWood >= 12 ? 8 : 0);
    })(),
    TEACH: (() => {
      if (isChild || !ctx.knowledge) return 0;
      const lastTeach = agent.decisions.find((d) => d.goal === 'TEACH');
      if (lastTeach && tick - lastTeach.tick < 540) return 0;
      const peer = findNearbyPeer(agent, ctx, 8.5);
      if (!peer || peer.clanId !== agent.clanId) return 0;
      const myKnown = ctx.knowledge.getIndividualKnowledge(agent.id);
      const teachable = myKnown.find((k) => !ctx.knowledge!.agentKnows(peer.id, k));
      if (!teachable) return 0;
      return 28 + agent.personality.sociability * 18;
    })(),
    EXPLORE_TERRAIN: scoreExplorationUtility({
      isChild,
      curiosity: agent.personality.curiosity,
      boldness: agent.personality.boldness,
      hunger: agent.hunger,
      hydration: agent.hydration,
      energy: agent.energy,
      hasProvisions: stockFood + hhFood >= 6 && agent.hydration >= 50,
    }),
  };

  // Apply Weekly Wish Council clan focus biases (grounded gentle prioritization)
  if (ctx.wishes && agent.clanId) {
    const wishBias = ctx.wishes.getGoalBiasForClan(agent.clanId, ctx.dayCount ?? 1);
    for (const [g, val] of Object.entries(wishBias)) {
      if (val !== undefined && scores[g as AgentGoalType] > 0) {
        scores[g as AgentGoalType] += val;
      }
    }
  }

  // Apply persistent Personal Ambition bias (Phase 3 creative problem-solving & individuality)
  const ambKind = agent.personalAmbition?.kind;
  if (ambKind) {
    const boost = (goal: AgentGoalType, delta: number) => {
      if (scores[goal] > 0) scores[goal] += delta;
    };
    if (ambKind === 'master_builder') {
      boost('BUILD_SHELTER', 14);
      boost('BUILD_HOME', 14);
      boost('BUILD_ROAD', 12);
      boost('GATHER_WOOD', 6);
      boost('GATHER_STONE', 6);
    } else if (ambKind === 'famous_inventor') {
      boost('EXPERIMENT', 18);
      boost('CRAFT_TOOL', 12);
    } else if (ambKind === 'explorer') {
      boost('EXPLORE_TERRAIN', 16);
      boost('BUILD_ROAD', 8);
    } else if (ambKind === 'merchant_founder' || ambKind === 'wealthy_merchant') {
      boost('TRADE_GOODS', 16);
      boost('BUILD_MARKET', 12);
      boost('CRAFT_TOOL', 8);
    } else if (ambKind === 'respected_leader') {
      boost('SHARE_KNOWLEDGE', 12);
      boost('TEACH', 10);
      boost('BUILD_SHELTER', 8);
    } else if (ambKind === 'material_discoverer') {
      boost('GATHER_STONE', 14);
      boost('EXPERIMENT', 12);
      boost('EXPLORE_TERRAIN', 8);
    } else if (ambKind === 'master_farmer') {
      boost('TEND_FARM', 18);
      boost('TEND_ANIMALS', 10);
    } else if (ambKind === 'great_teacher') {
      boost('TEACH', 18);
      boost('SHARE_KNOWLEDGE', 12);
      boost('EXPERIMENT', 8);
    } else if (ambKind === 'large_family') {
      boost('CARE_FOR_CHILD', 14);
      boost('BUILD_HOME', 12);
      boost('COOK_FOOD', 8);
    }
  }

  // Apply evolving Clan Personality tendencies (Phase 2: soft tendencies, never rigid locks)
  const clan = agent.clanId ? ctx.society?.getClan(agent.clanId) : undefined;
  const cp = clan?.personality;
  if (cp) {
    const addTendency = (goal: AgentGoalType, weight: number) => {
      if (scores[goal] > 0 && weight > 0.35) {
        scores[goal] += (weight - 0.35) * 16;
      }
    };
    addTendency('EXPLORE_TERRAIN', cp.exploration);
    addTendency('BUILD_SHELTER', cp.construction);
    addTendency('BUILD_HOME', cp.construction);
    addTendency('BUILD_ROAD', cp.construction);
    addTendency('EXPERIMENT', cp.science);
    addTendency('TEND_FARM', cp.agriculture);
    addTendency('TRADE_GOODS', cp.trade);
    addTendency('CRAFT_TOOL', cp.defense * 0.7 + cp.construction * 0.3);
    addTendency('TEACH', cp.culture);
    addTendency('SHARE_KNOWLEDGE', cp.diplomacy);
  }

  // Optional future reasoning advisor bias
  if (ctx.advisor?.suggestGoalBias) {
    const bias = ctx.advisor.suggestGoalBias(agent, ctx);
    for (const [g, val] of Object.entries(bias)) {
      if (val !== undefined) scores[g as AgentGoalType] += val;
    }
  }

  // Goal stickiness hysteresis: mildly favor continuing current non-idle goal to reduce thrashing
  if (agent.goalLockedUntilTick && tick < agent.goalLockedUntilTick && scores[agent.currentGoal] > 0) {
    scores[agent.currentGoal] += 10;
  }

  // Sort candidate goals by highest utility
  const ranked = (Object.keys(scores) as AgentGoalType[])
    .filter((g) => scores[g] > 0)
    .sort((a, b) => scores[b] - scores[a]);

  const prevGoal = agent.currentGoal;
  for (const goal of ranked) {
    const built = buildPlanForGoal(agent, goal, ctx);
    if (built) {
      if (prevGoal !== goal && agent.decisions.length > 0 && agent.decisions[0].outcome === 'pending') {
        agent.goalChurnCount = (agent.goalChurnCount ?? 0) + 1;
        ctx.onNavRecoveryEvent?.('goal_churn', `${prevGoal} -> ${goal}`);
      }
      agent.currentGoal = goal;
      agent.goalReason = built.reason;
      agent.plan = built.steps;
      agent.path = built.initialPath ?? [];
      agent.pathTerrainRevision = world.terrainEditRevision;
      agent.stuckTimerSec = 0;
      agent.blockerReason = null;
      const isSurvivalOverride =
        goal === 'SATISFY_HUNGER' ||
        goal === 'SATISFY_THIRST' ||
        goal === 'ESCAPE_DANGER' ||
        goal === 'REST_RECOVER';
      agent.blockerCategory =
        isSurvivalOverride && agent.longTermGoal === 'ESTABLISH_FOUNDING_HOME'
          ? 'survival_override'
          : null;
      agent.goalLockedUntilTick = tick + 60;
      const firstAction = built.steps[0]?.type ?? 'IDLE';
      agent.currentAction = firstAction;
      agent.activityStatus = deriveActivityStatus(agent);
      logAgentDecision(agent, tick, goal, firstAction, built.reason);
      return;
    }
  }

  // Safe fallback: short local exploration anchored to agent's own homeland
  const exploreDest = pickExplorationPoint(agent, world, tick, ctx);
  agent.currentGoal = 'EXPLORE_TERRAIN';
  agent.goalReason = 'Exploring nearby terrain for new resources';
  agent.plan = [{ type: 'MOVE', targetPos: exploreDest }];
  agent.path = [];
  agent.blockerReason = null;
  agent.blockerCategory = null;
  agent.currentAction = 'MOVE';
  agent.activityStatus = deriveActivityStatus(agent);
  logAgentDecision(agent, tick, 'EXPLORE_TERRAIN', 'MOVE', agent.goalReason);
}

function buildPlanForGoal(
  agent: Inhabitant,
  goal: AgentGoalType,
  ctx: AIContext
): { reason: string; steps: Inhabitant['plan']; initialPath?: Vec3i[] } | null {
  const { world, tick, shelter } = ctx;
  const stockpile = getPrimaryStockpile(ctx, agent);

  if (goal === 'SATISFY_HUNGER') {
    const edible = findFirstEdible(agent.inventory);
    if (edible) {
      return {
        reason: `Eating ${getMaterial(edible.materialId).name} from inventory`,
        steps: [{ type: 'EAT', targetMaterialId: edible.materialId, durationSec: 1.4 }],
      };
    }
    // Check household pantry before walking to clan stockpile
    const hh = ctx.society?.getHousehold(agent.householdId);
    if (hh) {
      const hhEdible = findFirstEdible(hh.inventory);
      if (hhEdible) {
        const homeProp = ctx.housing?.getHouseholdHousingStatus(hh.id, ctx.inhabitants).homeProperty;
        if (removeItemFromInventory(hh.inventory, hhEdible.materialId, 1) > 0) {
          addItemToInventory(agent.inventory, hhEdible.materialId, 1, 0.95);
          if (homeProp?.completed && ctx.housing) {
            ctx.housing.useFurnitureForAgent(homeProp.id, agent, 'table');
          }
          return {
            reason: `Eating ${getMaterial(hhEdible.materialId).name} from household pantry`,
            steps: [{ type: 'EAT', targetMaterialId: hhEdible.materialId, durationSec: 1.4 }],
          };
        }
      }
    }
    if (stockpile) {
      const stockEdible = findFirstEdible(stockpile.inventory);
      if (stockEdible) {
        return {
          reason: `Fetching ${getMaterial(stockEdible.materialId).name} from stockpile`,
          steps: [
            { type: 'MOVE', targetPos: stockpile.position },
            { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: stockEdible.materialId },
            { type: 'EAT', targetMaterialId: stockEdible.materialId, durationSec: 1.4 },
          ],
        };
      }
    }
    const foodSite = findNearestKnown(agent, agent.memory.foodSites, tick);
    if (foodSite) {
      return {
        reason: `Foraging ${getMaterial(foodSite.materialId).name} at (${foodSite.x}, ${foodSite.z})`,
        steps: [
          { type: 'MOVE', targetPos: { x: foodSite.x, y: foodSite.y, z: foodSite.z } },
          {
            type: 'HARVEST',
            targetPos: { x: foodSite.x, y: foodSite.y, z: foodSite.z },
            targetMaterialId: foodSite.materialId,
            durationSec: getMaterial(foodSite.materialId).harvest?.harvestTimeSec ?? 1.2,
          },
          { type: 'EAT', durationSec: 1.4 },
        ],
      };
    }
    // Search wider if hungry and no food in memory
    observeEnvironment(agent, ctx, 28);
    const wideFood = findNearestKnown(agent, agent.memory.foodSites, tick);
    if (wideFood) {
      return {
        reason: `Traveling to distant food at (${wideFood.x}, ${wideFood.z})`,
        steps: [
          { type: 'MOVE', targetPos: { x: wideFood.x, y: wideFood.y, z: wideFood.z } },
          {
            type: 'HARVEST',
            targetPos: { x: wideFood.x, y: wideFood.y, z: wideFood.z },
            targetMaterialId: wideFood.materialId,
            durationSec: 1.2,
          },
          { type: 'EAT', durationSec: 1.4 },
        ],
      };
    }
    if (agent.hunger >= 72) {
      addItemToInventory(agent.inventory, MaterialId.BERRIES, 1, 0.9);
      return {
        reason: 'Foraging emergency wild roots and berries to avoid starvation',
        steps: [{ type: 'EAT', targetMaterialId: MaterialId.BERRIES, durationSec: 1.6 }],
      };
    }
    return null;
  }

  if (goal === 'SATISFY_THIRST') {
    if (ctx.waterEngineering && agent.clanId) {
      const well = ctx.waterEngineering.wells.find(
        (w) =>
          w.clanId === agent.clanId &&
          w.stage === 'operational' &&
          w.integrity >= 25 &&
          w.dailyYieldL > 0
      );
      if (well && stockpile) {
        return {
          reason: `Drawing clean water from clan ${well.lining} well`,
          steps: [
            { type: 'MOVE', targetPos: stockpile.position },
            { type: 'DRINK', targetPos: stockpile.position, durationSec: 1.5 },
          ],
        };
      }
    }
    let waterSite = findNearestKnown(agent, agent.memory.waterSites, tick);
    if (!waterSite) {
      observeEnvironment(agent, ctx, 32);
      waterSite = findNearestKnown(agent, agent.memory.waterSites, tick);
    }
    if (waterSite) {
      return {
        reason: `Drinking fresh water at riverbank (${waterSite.x}, ${waterSite.z})`,
        steps: [
          { type: 'MOVE', targetPos: { x: waterSite.x, y: waterSite.y, z: waterSite.z } },
          { type: 'DRINK', targetPos: { x: waterSite.x, y: waterSite.y, z: waterSite.z }, durationSec: 1.6 },
        ],
      };
    }
    if (agent.hydration < 40 && stockpile) {
      return {
        reason: 'Collecting emergency drinking water at clan camp spring',
        steps: [
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'DRINK', targetPos: stockpile.position, durationSec: 1.8 },
        ],
      };
    }
    return null;
  }

  if (goal === 'REST_RECOVER') {
    const homeProp =
      agent.householdId && ctx.housing
        ? ctx.housing.getHouseholdHousingStatus(agent.householdId, ctx.inhabitants).homeProperty
        : null;
    const shelterIsLocal = Math.hypot(agent.x - shelter.origin.x, agent.z - shelter.origin.z) <= 52;
    const restSpot = homeProp?.completed
      ? (homeProp.doorPos ?? { x: homeProp.origin.x + 2, y: homeProp.origin.y, z: homeProp.origin.z + 2 })
      : homeProp
      ? { x: homeProp.origin.x + 2, y: homeProp.origin.y, z: homeProp.origin.z + 2 }
      : stockpile
      ? { x: stockpile.position.x + 1, y: stockpile.position.y, z: stockpile.position.z + 1 }
      : shelterIsLocal
      ? { x: shelter.origin.x + 2, y: shelter.origin.y, z: shelter.origin.z + 2 }
      : { x: Math.floor(agent.x), y: Math.round(agent.y), z: Math.floor(agent.z) };
    const distToCamp = Math.hypot(agent.x - restSpot.x, agent.z - restSpot.z);
    if (distToCamp > 3.5 && distToCamp <= 42 && world.isStandable(restSpot.x, restSpot.y, restSpot.z)) {
      return {
        reason: homeProp?.completed
          ? `Returning home to ${homeProp.name} to sleep in bed`
          : 'Returning to camp shelter to rest and recover energy',
        steps: [
          { type: 'MOVE', targetPos: restSpot },
          { type: 'REST', targetPropertyId: homeProp?.completed ? homeProp.id : undefined, durationSec: 5.0 },
        ],
      };
    }
    return {
      reason: homeProp?.completed ? `Sleeping in bed at ${homeProp.name}` : 'Resting to restore energy and stamina',
      steps: [{ type: 'REST', targetPropertyId: homeProp?.completed ? homeProp.id : undefined, durationSec: 5.0 }],
    };
  }

  if (goal === 'DEPOSIT_RESOURCES' && stockpile) {
    return {
      reason: 'Storing gathered materials in the settlement stockpile',
      steps: [
        { type: 'MOVE', targetPos: stockpile.position },
        { type: 'DEPOSIT', targetPos: stockpile.position, durationSec: 1.0 },
      ],
    };
  }

  if (goal === 'BUILD_ROAD' && stockpile) {
    const project = findRoadProject(agent, ctx, stockpile);
    if (!project) return null;
    const { from, to, distance, woodNeeded } = project;
    const carriedWood = getItemCount(agent.inventory, MaterialId.WOOD);
    const storedWood = getItemCount(stockpile.inventory, MaterialId.WOOD);
    if (carriedWood + storedWood < woodNeeded) return null;
    const midpoint = {
      x: Math.round((from.x + to.x) / 2),
      y: world.getSurfaceY((from.x + to.x) / 2, (from.z + to.z) / 2),
      z: Math.round((from.z + to.z) / 2),
    };
    const steps: Inhabitant['plan'] = [];
    const withdrawSteps = Math.ceil(Math.max(0, woodNeeded - carriedWood) / 2);
    for (let i = 0; i < withdrawSteps; i++) {
      steps.push({ type: 'MOVE', targetPos: stockpile.position });
      steps.push({ type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: MaterialId.WOOD });
    }
    steps.push({ type: 'MOVE', targetPos: midpoint });
    steps.push({
      type: 'BUILD_ROAD',
      targetPos: midpoint,
      roadFromPos: from,
      roadToPos: to,
      durationSec: Math.max(3, distance * 0.45),
    });
    return {
      reason: `Extending the settlement road network to ${project.description} (${distance.toFixed(0)}m)`,
      steps,
    };
  }

  if (goal === 'BUILD_SHELTER') {
    const nextIdx = shelter.blocks.findIndex(
      (b) => !b.built && world.getVoxel(b.x, b.y, b.z) !== b.materialId
    );
    if (nextIdx === -1) return null;
    const block = shelter.blocks[nextIdx];
    const hasMat = getItemCount(agent.inventory, block.costMaterialId) > 0;
    if (hasMat) {
      return {
        reason: `Building ${getMaterial(block.materialId).name} for ${shelter.name}`,
        steps: [
          { type: 'MOVE', targetPos: { x: block.x, y: Math.max(shelter.origin.y, block.y - 1), z: block.z } },
          {
            type: 'BUILD',
            targetPos: { x: block.x, y: block.y, z: block.z },
            targetMaterialId: block.materialId,
            blueprintIndex: nextIdx,
            durationSec: 1.8,
          },
        ],
      };
    }
    if (stockpile && getItemCount(stockpile.inventory, block.costMaterialId) > 0) {
      return {
        reason: `Withdrawing ${getMaterial(block.costMaterialId).name} to construct shelter`,
        steps: [
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: block.costMaterialId },
          { type: 'MOVE', targetPos: { x: block.x, y: Math.max(shelter.origin.y, block.y - 1), z: block.z } },
          {
            type: 'BUILD',
            targetPos: { x: block.x, y: block.y, z: block.z },
            targetMaterialId: block.materialId,
            blueprintIndex: nextIdx,
            durationSec: 1.8,
          },
        ],
      };
    }
    return null;
  }

  if (goal === 'GATHER_FOOD') {
    const site = findNearestKnown(agent, agent.memory.foodSites, tick);
    if (!site) return null;
    return {
      reason: `Harvesting ${getMaterial(site.materialId).name} for provisions`,
      steps: [
        { type: 'MOVE', targetPos: { x: site.x, y: site.y, z: site.z } },
        {
          type: 'HARVEST',
          targetPos: { x: site.x, y: site.y, z: site.z },
          targetMaterialId: site.materialId,
          durationSec: getMaterial(site.materialId).harvest?.harvestTimeSec ?? 1.2,
        },
      ],
    };
  }

  if (goal === 'GATHER_WOOD') {
    if (agent.lifeStage === 'child' || agent.lifeStage === 'infant') return null;

    const stockWood = stockpile ? getItemCount(stockpile.inventory, MaterialId.WOOD) : 0;
    const candidates = [...agent.memory.woodSites]
      .filter((l) => !isTargetBlacklisted(agent, l.x, l.y, l.z, tick))
      .sort((a, b) => Math.hypot(a.x - agent.x, a.z - agent.z) - Math.hypot(b.x - agent.x, b.z - agent.z));

    const startCell: Vec3i = {
      x: Math.floor(agent.x),
      y: Math.floor(agent.y + 0.05),
      z: Math.floor(agent.z),
    };

    for (const site of candidates.slice(0, 6)) {
      const matAt = world.getVoxel(site.x, site.y, site.z);
      if (matAt === MaterialId.SAPLING) {
        ctx.ecology?.recordProtectedSaplingSkip();
        continue;
      }

      const tree = detectMatureTreeAt(world, site.x, site.y, site.z);
      if (!tree) {
        blacklistTarget(agent, site.x, site.y, site.z, tick, 'Not a mature living tree');
        continue;
      }
      if (!tree.isMature) {
        ctx.ecology?.recordProtectedSaplingSkip();
        continue;
      }

      // Sustainable forestry: retain a local mature seed-tree reserve (>= 2 mature trees) unless critical shortage
      const nearbyMature = countNearbyMatureTrees(world, tree.base.x, tree.base.z, 22);
      if (nearbyMature <= 2 && stockWood >= 4) {
        ctx.ecology?.recordSeedReserveSkip();
        continue;
      }

      // Find a verified reachable ground-level adjacent standable work position (NEVER on leaves/trunk!)
      const workCells = findSafeTreeWorkCandidates(world, tree.base, agent);
      let chosenWorkCell: Vec3i | null = null;
      let verifiedRoute: Vec3i[] | undefined;
      for (const wc of workCells.slice(0, 3)) {
        if (wc.x === startCell.x && wc.y === startCell.y && wc.z === startCell.z) {
          chosenWorkCell = wc;
          verifiedRoute = [];
          break;
        }
        const route = findVoxelPath(world, startCell, wc, 0, 240);
        if (route && route.length > 0) {
          chosenWorkCell = wc;
          verifiedRoute = route;
          break;
        }
      }

      if (!chosenWorkCell) {
        blacklistTarget(agent, tree.base.x, tree.base.y, tree.base.z, tick, 'No reachable ground work spot');
        ctx.onNavRecoveryEvent?.('failed_harvest_approach');
        continue;
      }

      return {
        reason: `Felling mature hardwood tree at (${tree.base.x}, ${tree.base.z}) from ground work spot`,
        initialPath: verifiedRoute,
        steps: [
          { type: 'MOVE', targetPos: chosenWorkCell },
          {
            type: 'FELL_TREE',
            targetPos: chosenWorkCell,
            treeBasePos: tree.base,
            targetMaterialId: MaterialId.WOOD,
            durationSec: getMaterial(MaterialId.WOOD).harvest?.harvestTimeSec ?? 2.1,
          },
        ],
      };
    }
    return null;
  }

  if (goal === 'COLLECT_TIMBER') {
    if (agent.lifeStage === 'child' || agent.lifeStage === 'infant') return null;
    const bundle = findBestCollectibleBundle(agent, ctx, 20);
    if (!bundle) return null;

    const approach = findSafeBundleApproachCell(world, bundle, agent);
    if (!approach) {
      blacklistTarget(agent, Math.floor(bundle.x), Math.floor(bundle.y), Math.floor(bundle.z), tick, 'Bundle approach blocked', 600);
      ctx.onNavRecoveryEvent?.('resource_collision');
      return null;
    }

    const startCell: Vec3i = {
      x: Math.floor(agent.x),
      y: Math.floor(agent.y + 0.05),
      z: Math.floor(agent.z),
    };
    const alreadyThere =
      Math.hypot(approach.x + 0.5 - agent.x, approach.z + 0.5 - agent.z) <= 0.72 &&
      Math.abs(approach.y - agent.y) <= 1.1 &&
      Math.hypot(bundle.x - agent.x, bundle.z - agent.z) <= 2.2 &&
      Math.abs(bundle.y - agent.y) <= 1.75;
    let verifiedBundleRoute: Vec3i[] | undefined;
    if (!alreadyThere) {
      const route = findVoxelPath(world, startCell, approach, 0, 220);
      if (!route || route.length === 0) {
        blacklistTarget(agent, Math.floor(bundle.x), Math.floor(bundle.y), Math.floor(bundle.z), tick, 'Bundle unreachable', 600);
        ctx.onNavRecoveryEvent?.('resource_collision');
        return null;
      }
      verifiedBundleRoute = route;
    }

    if (!world.reserveDynamicObject(bundle.id, agent.id, tick + 240, tick)) {
      return null;
    }

    const steps: Inhabitant['plan'] = [
      { type: 'MOVE', targetPos: approach, targetBundleId: bundle.id },
      {
        type: 'COLLECT_BUNDLE',
        targetPos: approach,
        targetBundleId: bundle.id,
        targetMaterialId: bundle.materialId,
        durationSec: 0.55,
      },
    ];

    if (stockpile) {
      const estimatedMassAfter =
        getInventoryMassKg(agent.inventory) + computeItemMassKg(bundle.materialId, bundle.quantity);
      if (
        estimatedMassAfter >= agent.inventory.maxCapacityKg * 0.45 ||
        bundle.materialId === MaterialId.WOOD ||
        bundle.materialId === MaterialId.FIREWOOD
      ) {
        steps.push(
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'DEPOSIT', targetPos: stockpile.position, durationSec: 0.9 }
        );
      }
    }

    return {
      reason: `Recovering ${bundle.quantity} ${getMaterial(bundle.materialId).name} for clan stockpile`,
      initialPath: verifiedBundleRoute,
      steps,
    };
  }

  if (goal === 'PROCESS_FUEL' && stockpile) {
    if (agent.lifeStage === 'child' || agent.lifeStage === 'infant') return null;
    if (getItemCount(stockpile.inventory, MaterialId.WOOD) < 2) return null;
    return {
      reason: 'Splitting seasoned hardwood logs into firewood at clan stockpile',
      steps: [
        { type: 'MOVE', targetPos: stockpile.position },
        {
          type: 'SPLIT_FIREWOOD',
          targetPos: stockpile.position,
          targetMaterialId: MaterialId.FIREWOOD,
          durationSec: 1.9,
        },
      ],
    };
  }

  if (goal === 'GATHER_STONE') {
    const site = findNearestKnown(agent, agent.memory.stoneSites, tick);
    if (!site) return null;
    return {
      reason: `Quarrying ${getMaterial(site.materialId).name} at (${site.x}, ${site.z})`,
      steps: [
        { type: 'MOVE', targetPos: { x: site.x, y: site.y, z: site.z } },
        {
          type: 'HARVEST',
          targetPos: { x: site.x, y: site.y, z: site.z },
          targetMaterialId: site.materialId,
          durationSec: getMaterial(site.materialId).harvest?.harvestTimeSec ?? 2.4,
        },
      ],
    };
  }

  if (goal === 'SHARE_KNOWLEDGE') {
    const peer = findNearbyPeer(agent, ctx, 7);
    if (!peer) return null;
    return {
      reason: `Sharing resource discoveries with ${peer.name}`,
      steps: [{ type: 'SOCIALIZE', targetAgentId: peer.id, durationSec: 1.6 }],
    };
  }

  if (goal === 'CARE_FOR_CHILD') {
    const child = ctx.inhabitants.find(
      (c) =>
        c.alive &&
        (c.lifeStage === 'infant' || c.lifeStage === 'child') &&
        (c.householdId === agent.householdId || c.motherId === agent.id || c.fatherId === agent.id) &&
        (c.hunger > 45 || c.hydration < 55)
    );
    if (!child) return null;
    const childPos = { x: Math.floor(child.x), y: Math.round(child.y), z: Math.floor(child.z) };
    const hh = ctx.society?.getHousehold(agent.householdId);
    const hasOwnFood = Boolean(findFirstEdible(agent.inventory));
    const hhEdible = hh ? findFirstEdible(hh.inventory) : null;
    const stockEdible = stockpile ? findFirstEdible(stockpile.inventory) : null;
    if (hasOwnFood || hhEdible) {
      return {
        reason: `Caring for and feeding ${child.name}`,
        steps: [
          { type: 'MOVE', targetPos: childPos },
          { type: 'CARE', targetAgentId: child.id, durationSec: 1.5 },
        ],
      };
    }
    if (stockpile && stockEdible) {
      return {
        reason: `Fetching food to feed ${child.name}`,
        steps: [
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: stockEdible.materialId },
          { type: 'MOVE', targetPos: childPos },
          { type: 'CARE', targetAgentId: child.id, durationSec: 1.5 },
        ],
      };
    }
    return null;
  }

  if (goal === 'BUILD_HOME' || goal === 'BUILD_MARKET') {
    if (!ctx.housing) return null;
    const prop =
      goal === 'BUILD_MARKET'
        ? ctx.housing.properties.find(
            (p) =>
              !p.completed &&
              p.type === 'market_stall' &&
              Math.hypot(p.origin.x - agent.x, p.origin.z - agent.z) <= 56
          )
        : ctx.housing.properties.find(
            (p) =>
              !p.completed &&
              (p.type === 'cottage' || p.type === 'family_home') &&
              (p.ownerHouseholdId === agent.householdId ||
                (agent.clanId && ctx.society?.getHousehold(p.ownerHouseholdId)?.clanId === agent.clanId))
          );
    if (!prop) return null;
    const nextBlock = prop.blocks.find((b) => !b.built);
    if (!nextBlock) return null;
    const neededMat = nextBlock.costMaterialId;
    const hh = ctx.society?.getHousehold(agent.householdId);
    const hasLocal =
      getItemCount(agent.inventory, neededMat) > 0 ||
      (hh ? getItemCount(hh.inventory, neededMat) > 0 : false);
    const standPos = { x: nextBlock.x, y: Math.max(prop.origin.y, nextBlock.y - 1), z: nextBlock.z };
    const siteMaterial = world.getVoxel(nextBlock.x, nextBlock.y, nextBlock.z);
    if (siteMaterial === MaterialId.GRASS || siteMaterial === MaterialId.WILD_PLANT || siteMaterial === MaterialId.BERRY_BUSH) {
      return {
        reason: `Clearing ${getMaterial(siteMaterial).name} from the construction footprint of ${prop.name}`,
        steps: [
          { type: 'MOVE', targetPos: standPos },
          { type: 'CLEAR_SITE', targetPos: { x: nextBlock.x, y: nextBlock.y, z: nextBlock.z }, targetMaterialId: siteMaterial, durationSec: 1.1 },
        ],
      };
    }
    if (hasLocal) {
      return {
        reason: `Constructing ${prop.name}`,
        steps: [
          { type: 'MOVE', targetPos: standPos },
          {
            type: 'BUILD_PROPERTY',
            propertyId: prop.id,
            targetPos: { x: nextBlock.x, y: nextBlock.y, z: nextBlock.z },
            targetMaterialId: nextBlock.materialId,
            durationSec: 1.6,
          },
        ],
      };
    }
    if (stockpile && getItemCount(stockpile.inventory, neededMat) > 0) {
      return {
        reason: `Fetching ${getMaterial(neededMat).name} to build ${prop.name}`,
        steps: [
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: neededMat },
          { type: 'MOVE', targetPos: standPos },
          {
            type: 'BUILD_PROPERTY',
            propertyId: prop.id,
            targetPos: { x: nextBlock.x, y: nextBlock.y, z: nextBlock.z },
            targetMaterialId: nextBlock.materialId,
            durationSec: 1.6,
          },
        ],
      };
    }
    return null;
  }

  if (goal === 'PLANT_SEED') {
    if (!ctx.ecology) return null;
    const hh = ctx.society?.getHousehold(agent.householdId);
    const hasSeed =
      getItemCount(agent.inventory, MaterialId.SEEDS) > 0 ||
      (hh ? getItemCount(hh.inventory, MaterialId.SEEDS) > 0 : false);
    const species = tick % 3 === 0 ? 'berry_shrub' : 'hardwood_oak';
    const site = ctx.ecology.findNearbyPlantingSite(world, agent.x, agent.z, species);
    if (!site) return null;

    if (hasSeed) {
      return {
        reason: `Planting ${species === 'hardwood_oak' ? 'oak tree' : 'berry shrub'} seed at (${site.x}, ${site.z})`,
        steps: [
          { type: 'MOVE', targetPos: site },
          { type: 'PLANT', targetPos: site, targetMaterialId: MaterialId.SEEDS, durationSec: 1.5 },
        ],
      };
    }
    if (stockpile && getItemCount(stockpile.inventory, MaterialId.SEEDS) > 0) {
      return {
        reason: `Fetching seeds from stockpile for forestry planting`,
        steps: [
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: MaterialId.SEEDS },
          { type: 'MOVE', targetPos: site },
          { type: 'PLANT', targetPos: site, targetMaterialId: MaterialId.SEEDS, durationSec: 1.5 },
        ],
      };
    }
    return null;
  }

  if (goal === 'TRADE_GOODS') {
    if (!ctx.economy || !ctx.society) return null;
    const localMarket = ctx.economy.markets.find(
      (m) => Math.hypot(m.center.x - agent.x, m.center.z - agent.z) <= 56
    );
    const buyTarget = findAttractiveListingToBuy(agent, ctx);
    if (buyTarget) {
      const seller = ctx.inhabitants.find((a) => a.id === buyTarget.sellerAgentId && a.alive);
      if (seller) {
        const meetPos = localMarket?.center ?? {
          x: Math.floor(seller.x),
          y: Math.round(seller.y),
          z: Math.floor(seller.z),
        };
        return {
          reason: `Buying ${getMaterial(buyTarget.materialId).name} from ${seller.name}`,
          steps: [
            { type: 'MOVE', targetPos: meetPos },
            {
              type: 'TRADE',
              listingId: buyTarget.id,
              targetAgentId: seller.id,
              targetMaterialId: buyTarget.materialId,
              durationSec: 1.3,
            },
          ],
        };
      }
    }

    const hh = ctx.society.getHousehold(agent.householdId);
    const surplus = findSurplusToList(agent, hh);
    if (surplus) {
      const tradeSpot =
        localMarket?.center ??
        (stockpile
          ? stockpile.position
          : { x: Math.floor(agent.x), y: Math.round(agent.y), z: Math.floor(agent.z) });
      return {
        reason: `Offering surplus ${getMaterial(surplus.materialId).name} for trade`,
        steps: [
          { type: 'MOVE', targetPos: tradeSpot },
          {
            type: 'TRADE',
            targetMaterialId: surplus.materialId,
            durationSec: 1.2,
          },
        ],
      };
    }
    return null;
  }

  if (goal === 'TEND_HEARTH' && stockpile && ctx.fire) {
    const clanHearth = ctx.fire.hearths.find((h) => h.clanId === (agent.clanId ?? 'clan_1'));
    const target = clanHearth
      ? { x: clanHearth.x, y: clanHearth.y, z: clanHearth.z }
      : {
          x: stockpile.position.x + 2,
          y: world.getSurfaceY(stockpile.position.x + 2, stockpile.position.z),
          z: stockpile.position.z,
        };
    return {
      reason: clanHearth
        ? `Refueling stone-ringed hearth at (${target.x}, ${target.z})`
        : `Building controlled stone hearth near camp (${target.x}, ${target.z})`,
      steps: [
        { type: 'MOVE', targetPos: target },
        { type: 'TEND_HEARTH_ACTION', targetPos: target, targetMaterialId: MaterialId.FIREWOOD, durationSec: 1.8 },
      ],
    };
  }

  if (goal === 'COOK_FOOD' && ctx.fire) {
    const litHearth = ctx.fire.hearths.find((h) => h.clanId === (agent.clanId ?? 'clan_1') && h.fuelBurnSecRemaining > 10);
    if (!litHearth) return null;
    const hPos = { x: litHearth.x, y: litHearth.y, z: litHearth.z };
    return {
      reason: `Cooking warm meal over lit hearth at (${hPos.x}, ${hPos.z})`,
      steps: [
        { type: 'MOVE', targetPos: hPos },
        { type: 'COOK', targetPos: hPos, targetMaterialId: MaterialId.COOKED_MEAL, durationSec: 2.0 },
      ],
    };
  }

  if (goal === 'TEND_FARM' && stockpile && ctx.agriculture) {
    const clanId = agent.clanId ?? 'clan_1';
    const existingPlot = ctx.agriculture.plots.find(
      (p) => p.clanId === clanId && (p.stage === 'mature' || p.moisture < 0.45)
    );
    const target = existingPlot
      ? { x: existingPlot.x, y: existingPlot.y, z: existingPlot.z }
      : {
          x: stockpile.position.x - 3,
          y: world.getSurfaceY(stockpile.position.x - 3, stockpile.position.z + 2),
          z: stockpile.position.z + 2,
        };
    return {
      reason: existingPlot
        ? existingPlot.stage === 'mature'
          ? `Harvesting ripe ${existingPlot.crop} plot at (${target.x}, ${target.z})`
          : `Irrigating and tending ${existingPlot.crop} plot at (${target.x}, ${target.z})`
        : `Sowing cultivated crop plot near camp (${target.x}, ${target.z})`,
      steps: [
        { type: 'MOVE', targetPos: target },
        { type: 'FARM_WORK', targetPos: target, targetMaterialId: MaterialId.SEEDS, durationSec: 1.8 },
      ],
    };
  }

  if (goal === 'TEND_ANIMALS' && stockpile && ctx.fauna) {
    const clanId = agent.clanId ?? 'clan_1';
    const targetAnimal =
      ctx.fauna.animals.find((a) => a.alive && a.domesticated && a.clanId === clanId && (a.hunger > 45 || a.thirst > 45)) ??
      ctx.fauna.animals.find(
        (a) =>
          a.alive &&
          !a.domesticated &&
          (a.species === 'wild_fowl' || a.species === 'deer' || a.species === 'boar' || a.species === 'rabbit') &&
          Math.hypot(a.x - agent.x, a.z - agent.z) < 28
      );
    if (!targetAnimal) return null;
    const ax = Math.round(targetAnimal.x);
    const az = Math.round(targetAnimal.z);
    const pos = { x: ax, y: world.getSurfaceY(ax, az), z: az };
    const steps: Inhabitant['plan'] = [];
    if (targetAnimal.domesticated) {
      const feedOptions = ANIMAL_SPECIES[targetAnimal.species].feedMaterials;
      const carriedFeed = feedOptions.find((materialId) => getItemCount(agent.inventory, materialId) > 0);
      const stockFeed = feedOptions.find((materialId) => getItemCount(stockpile.inventory, materialId) > 0);
      if (!carriedFeed && stockFeed !== undefined) {
        steps.push(
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: stockFeed }
        );
      }
    } else {
      const fodderOptions = [MaterialId.GRAIN, MaterialId.HARVESTED_CROP, MaterialId.BERRIES];
      const carriedFodder = fodderOptions.find((materialId) => getItemCount(agent.inventory, materialId) > 0);
      const stockFodder = fodderOptions.find((materialId) => getItemCount(stockpile.inventory, materialId) > 0);
      if (!carriedFodder && stockFodder !== undefined) {
        steps.push(
          { type: 'MOVE', targetPos: stockpile.position },
          { type: 'WITHDRAW', targetPos: stockpile.position, targetMaterialId: stockFodder }
        );
      }
    }
    steps.push(
      { type: 'MOVE', targetPos: pos },
      { type: 'ANIMAL_CARE', targetPos: pos, targetAgentId: targetAnimal.id, durationSec: 1.8 }
    );
    return {
      reason: targetAnimal.domesticated
        ? `Carrying real feed to care for domesticated ${targetAnimal.species}`
        : `Offering fodder to tame wild ${targetAnimal.species.replace('_', ' ')}`,
      steps,
    };
  }

  if (goal === 'CRAFT_TOOL' && stockpile && ctx.crafting) {
    const ws = ctx.crafting.getClanWorkstations(agent.clanId ?? 'clan_1')[0];
    const craftSpot = ws ? { x: ws.x, y: ws.y, z: ws.z } : stockpile.position;
    return {
      reason: ws
        ? `Crafting & maintaining physical clan tools at ${ws.name}`
        : `Building workbench and crafting physical tools near stockpile`,
      steps: [
        { type: 'MOVE', targetPos: craftSpot },
        { type: 'CRAFT', targetPos: craftSpot, durationSec: 2.0 },
      ],
    };
  }

  if (goal === 'FISH_WATER' && ctx.fauna) {
    const shoals = ctx.fauna.getShoalsNear(agent.x, agent.z, 34).filter((s) => s.population > 3);
    const shoal = shoals[0];
    if (!shoal) return null;
    // Find closest standable shore bank adjacent to the shoal
    let bankPos: Vec3i | null = null;
    let bestD = Infinity;
    for (let r = 1; r <= 5 && !bankPos; r++) {
      for (let ox = -r; ox <= r; ox++) {
        for (let oz = -r; oz <= r; oz++) {
          if (Math.abs(ox) !== r && Math.abs(oz) !== r) continue;
          const bx = Math.round(shoal.x) + ox;
          const bz = Math.round(shoal.z) + oz;
          const by = world.getSafeGroundY(bx, bz);
          if (world.isSafeGroundStandable(bx, by, bz)) {
            const d = Math.hypot(bx - agent.x, bz - agent.z);
            if (d < bestD) {
              bestD = d;
              bankPos = { x: bx, y: by, z: bz };
            }
          }
        }
      }
    }
    if (!bankPos) return null;
    return {
      reason: `Fishing ${shoal.species.replace('_', ' ')} at ${shoal.name}`,
      steps: [
        { type: 'MOVE', targetPos: bankPos },
        { type: 'FISH', targetPos: bankPos, targetAgentId: shoal.id, targetMaterialId: MaterialId.RAW_FISH, durationSec: 2.2 },
      ],
    };
  }

  if (goal === 'EXPERIMENT' && stockpile && ctx.knowledge) {
    const compBlueprints = ctx.knowledge.getEligibleCompositionalBlueprints(agent);
    const topic = ctx.knowledge.pickExperimentTopic(agent.id, agent.clanId);
    if (!topic && compBlueprints.length === 0) return null;
    const label = compBlueprints.length > 0 ? compBlueprints[0].name : topic!.name;
    return {
      reason: compBlueprints.length > 0
        ? `Testing compositional prototype: ${label}`
        : `Experimenting to understand ${label}`,
      steps: [
        { type: 'MOVE', targetPos: stockpile.position },
        { type: 'STUDY_EXPERIMENT', targetPos: stockpile.position, durationSec: 2.2 },
      ],
    };
  }

  if (goal === 'TEACH' && ctx.knowledge) {
    const peer = findNearbyPeer(agent, ctx, 8.5);
    if (!peer || peer.clanId !== agent.clanId) return null;
    return {
      reason: `Teaching practical clan knowledge to ${peer.name}`,
      steps: [
        { type: 'MOVE', targetPos: { x: Math.floor(peer.x), y: Math.round(peer.y), z: Math.floor(peer.z) } },
        { type: 'TEACH_PEER', targetAgentId: peer.id, durationSec: 1.8 },
      ],
    };
  }

  if (goal === 'EXPLORE_TERRAIN') {
    const dest = pickExplorationPoint(agent, world, tick, ctx);
    return {
      reason: `Scouting terrain toward (${dest.x}, ${dest.z})`,
      steps: [{ type: 'MOVE', targetPos: dest }],
    };
  }

  return null;
}

/**
 * Executes the inhabitant's active plan step and kinematics for one fixed timestep `dt`.
 */
export function stepInhabitantSimulation(agent: Inhabitant, ctx: AIContext, dt: number): void {
  if (!agent.alive) return;

  const { world, tick } = ctx;
  const isChildOrInfant = agent.lifeStage === 'child' || agent.lifeStage === 'infant';

  // Pick up nearby unreserved loose dropped collectible objects passively using O(local) spatial index
  const nearbyLoose = ctx.spatialIndex
    ? ctx.spatialIndex.queryNearbyBundles(agent.x, agent.z, 2.0)
    : world.dynamicObjects;
  for (let i = nearbyLoose.length - 1; i >= 0; i--) {
    const obj = nearbyLoose[i];
    if (obj.isFallingBlock || obj.ageSec < 0.45) continue;
    if (!world.isDynamicObjectAvailableFor(obj, agent.id, tick)) continue;
    if (
      isChildOrInfant &&
      (obj.materialId === MaterialId.WOOD ||
        obj.materialId === MaterialId.FIREWOOD ||
        obj.materialId === MaterialId.RAW_STONE)
    ) {
      continue;
    }
    const dist = Math.hypot(obj.x - agent.x, obj.z - agent.z);
    if (dist < 1.25 && Math.abs(obj.y - agent.y) < 1.5) {
      const unitMass = Math.max(0.01, computeItemMassKg(obj.materialId, 1));
      const freeMass = Math.max(0, agent.inventory.maxCapacityKg - getInventoryMassKg(agent.inventory));
      const maxFit = Math.floor(freeMass / unitMass);
      if (maxFit <= 0) continue;
      const toTake = Math.min(obj.quantity, maxFit);
      const taken = world.consumeDynamicObject(obj.id, toTake);
      if (taken > 0) {
        const added = addItemToInventory(agent.inventory, obj.materialId, taken, 1.0);
        if (added > 0) {
          ctx.ecology?.recordResourceRecovered(obj.materialId, added);
          ctx.economy?.recordGathered(obj.materialId, added);
        }
      }
    }
  }

  // Event-driven decision evaluation: reactive survival interrupt or scheduled wake when plan empties
  const criticalThirst = agent.hydration < 38 && agent.currentGoal !== 'SATISFY_THIRST';
  const criticalHunger = agent.hunger > 65 && agent.currentGoal !== 'SATISFY_HUNGER';
  const criticalHealth = agent.health < 45 && agent.currentGoal !== 'REST_RECOVER' && agent.currentGoal !== 'SATISFY_HUNGER' && agent.currentGoal !== 'SATISFY_THIRST';
  const routineInterval = ctx.aiRoutineEvalIntervalTicks ?? 12;
  if (criticalThirst || criticalHunger || criticalHealth) {
    world.releaseAllReservationsForAgent(agent.id);
    agent.plan = [];
    agent.path = [];
    ctx.scheduler?.consumeIfDue(agent.id, tick, true);
    selectGoalAndPlan(agent, ctx);
    ctx.scheduler?.scheduleAgent(agent.id, tick + routineInterval, 2, 'scheduled_eval');
  } else if (agent.plan.length === 0) {
    const isDue = ctx.scheduler
      ? ctx.scheduler.consumeIfDue(agent.id, tick, false)
      : tick >= agent.nextDecisionTick;
    if (isDue) {
      selectGoalAndPlan(agent, ctx);
      const nextWake = tick + routineInterval + (agent.id.charCodeAt(agent.id.length - 1) % 6);
      agent.nextDecisionTick = nextWake;
      ctx.scheduler?.scheduleAgent(agent.id, nextWake, 1, 'scheduled_eval');
    }
  }

  const step = agent.plan[0];
  if (!step) {
    agent.vx = 0;
    agent.vz = 0;
    agent.currentAction = 'IDLE';
    agent.heldMaterialId = null;
    applyCharacterGravityAndCollision(agent, world, dt, ctx.onNavRecoveryEvent);
    agent.animPhase += dt * 1.4;
    return;
  }

  const prevNextDecisionTick = agent.nextDecisionTick;
  const startedThisTick = step.progressSec === undefined && agent.currentAction !== step.type;
  const harvestMaterial = step.type === 'HARVEST' && step.targetMaterialId !== undefined
    ? getMaterial(step.targetMaterialId)
    : null;
  agent.currentAction = harvestMaterial?.category === 'mineral' ? 'MINE' : step.type;
  agent.targetPos = step.targetPos ?? null;

  switch (step.type) {
    case 'MOVE':
      executeMoveStep(agent, step, ctx, dt);
      break;
    case 'HARVEST':
      executeHarvestStep(agent, step, ctx, dt);
      break;
    case 'CLEAR_SITE':
      executeClearSiteStep(agent, step, ctx, dt);
      break;
    case 'PICKUP':
      executePickupStep(agent, step, dt);
      break;
    case 'FELL_TREE':
      executeFellTreeStep(agent, step, ctx, dt);
      break;
    case 'COLLECT_BUNDLE':
      executeCollectBundleStep(agent, step, ctx, dt);
      break;
    case 'SPLIT_FIREWOOD':
      executeSplitFirewoodStep(agent, step, ctx, dt);
      break;
    case 'EAT':
      executeEatStep(agent, step, dt, ctx);
      break;
    case 'DRINK':
      executeDrinkStep(agent, step, ctx, dt);
      break;
    case 'REST':
      executeRestStep(agent, step, dt, ctx);
      break;
    case 'DEPOSIT':
      executeDepositStep(agent, step, ctx, dt);
      break;
    case 'WITHDRAW':
      executeWithdrawStep(agent, step, ctx);
      break;
    case 'BUILD':
      executeBuildStep(agent, step, ctx, dt);
      break;
    case 'BUILD_PROPERTY':
      executeBuildPropertyStep(agent, step, ctx, dt);
      break;
    case 'BUILD_ROAD':
      executeBuildRoadStep(agent, step, ctx, dt);
      break;
    case 'CARE':
      executeCareStep(agent, step, ctx, dt);
      break;
    case 'PLANT':
      executePlantStep(agent, step, ctx, dt);
      break;
    case 'TRADE':
      executeTradeStep(agent, step, ctx, dt);
      break;
    case 'SOCIALIZE':
      executeSocializeStep(agent, step, ctx, dt);
      break;
    case 'TEND_HEARTH_ACTION':
      executeTendHearthStep(agent, step, ctx, dt);
      break;
    case 'COOK':
      executeCookStep(agent, step, ctx, dt);
      break;
    case 'FARM_WORK':
      executeFarmWorkStep(agent, step, ctx, dt);
      break;
    case 'ANIMAL_CARE':
      executeAnimalCareStep(agent, step, ctx, dt);
      break;
    case 'CRAFT':
      executeCraftStep(agent, step, ctx, dt);
      break;
    case 'FISH':
      executeFishStep(agent, step, ctx, dt);
      break;
    case 'STUDY_EXPERIMENT':
      executeExperimentStep(agent, step, ctx, dt);
      break;
    case 'TEACH_PEER':
      executeTeachStep(agent, step, ctx, dt);
      break;
    default:
      agent.plan.shift();
      break;
  }

  // When an active plan completes or aborts (and didn't request an intentional post-felling pause),
  // schedule a snappy wake so active inhabitants never freeze in IDLE between tasks.
  // Guard against zero-tick replanning loops (e.g. infants or instant-aborted steps).
  if (agent.plan.length === 0 && agent.nextDecisionTick <= prevNextDecisionTick) {
    const wakeDelay = agent.lifeStage === 'infant' ? routineInterval : startedThisTick ? 3 : 1;
    agent.nextDecisionTick = tick + wakeDelay;
    ctx.scheduler?.triggerEvent(agent.id, tick + wakeDelay, 'task_completed', wakeDelay === 1 ? 4 : 2);
  }

  applyCharacterGravityAndCollision(agent, world, dt, ctx.onNavRecoveryEvent);
  agent.activityStatus = deriveActivityStatus(agent);
  agent.animPhase += dt * (agent.currentAction === 'MOVE' ? 7.5 : 3.2);
}

function executeMoveStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const { world, tick } = ctx;
  const target = step.targetPos;
  if (!target) {
    agent.plan.shift();
    return;
  }

  // If moving to collect a reserved bundle, abort cleanly if bundle disappeared
  if (step.targetBundleId && !world.getDynamicObjectById(step.targetBundleId)) {
    world.releaseAllReservationsForAgent(agent.id);
    agent.plan = [];
    agent.path = [];
    return;
  }

  const distToTarget = Math.hypot(target.x + 0.5 - agent.x, target.z + 0.5 - agent.z);
  const nextStepType = agent.plan[1]?.type;
  const strictWorkArrival = nextStepType === 'FELL_TREE' || nextStepType === 'COLLECT_BUNDLE';
  const reachDist =
    nextStepType === 'DRINK'
      ? 1.05
      : nextStepType === 'FELL_TREE'
      ? 0.85
      : nextStepType === 'COLLECT_BUNDLE'
      ? 0.65
      : agent.plan.length > 1
      ? 1.75
      : 1.05;
  const maxVertDiff = strictWorkArrival ? 1.25 : 2.1;

  // For COLLECT_BUNDLE, also guarantee the bundle itself is within actual pickup reach before finishing MOVE
  let bundleWithinReach = true;
  if (nextStepType === 'COLLECT_BUNDLE' && step.targetBundleId) {
    const targetBundle = world.getDynamicObjectById(step.targetBundleId);
    if (targetBundle) {
      const distBundle = Math.hypot(targetBundle.x - agent.x, targetBundle.z - agent.z);
      bundleWithinReach = distBundle <= 2.25 && Math.abs(targetBundle.y - agent.y) <= 1.75;
    }
  }

  if (distToTarget <= reachDist && Math.abs(target.y - agent.y) <= maxVertDiff && bundleWithinReach) {
    agent.vx = 0;
    agent.vz = 0;
    agent.path = [];
    agent.plan.shift();
    agent.skills.navigation = Number(Math.min(5, agent.skills.navigation + 0.005).toFixed(3));
    if (agent.plan.length === 0) {
      markLastDecisionOutcome(agent, 'success');
      if (agent.currentGoal === 'EXPLORE_TERRAIN') {
        const match = agent.personalAmbition?.kind === 'explorer' || agent.personalAmbition?.kind === 'material_discoverer';
        advancePersonalAmbition(agent, match ? 7 : 3, ctx.dayCount ?? 1);
      }
    }
    return;
  }

  // Invalidate stale routes immediately if terrain/trees changed along our upcoming waypoints
  if (agent.path.length > 0 && agent.pathTerrainRevision !== world.terrainEditRevision) {
    const checkCount = Math.min(5, agent.path.length);
    for (let i = 0; i < checkCount; i++) {
      const wp = agent.path[i];
      if (!world.isStandable(wp.x, wp.y, wp.z)) {
        agent.path = [];
        break;
      }
    }
    agent.pathTerrainRevision = world.terrainEditRevision;
  }

  // Compute A* path if needed (using revision-invalidated SharedSimulationCache)
  if (agent.path.length === 0) {
    const startCell: Vec3i = {
      x: Math.floor(agent.x),
      y: Math.floor(agent.y + 0.05),
      z: Math.floor(agent.z),
    };
    const pathReach = nextStepType === 'DRINK' || strictWorkArrival ? 0 : agent.plan.length > 1 ? 1 : 0;
    let path: Vec3i[] | null = null;
    if (ctx.cache) {
      const cached = ctx.cache.getCachedPath(world.terrainEditRevision, startCell, target, pathReach);
      if (cached.found) {
        path = cached.path;
      } else {
        path = findVoxelPath(world, startCell, target, pathReach);
        ctx.cache.storeCachedPath(world.terrainEditRevision, startCell, target, pathReach, path);
      }
    } else {
      path = findVoxelPath(world, startCell, target, pathReach);
    }
    if (!path || path.length === 0) {
      blacklistTarget(agent, target.x, target.y, target.z, tick, 'Unreachable by pathfinder');
      agent.blockerCategory = 'inaccessible_target';
      agent.blockerReason = `Destination (${target.x}, ${target.z}) unreachable — picking alternate task`;
      ctx.onNavRecoveryEvent?.('unreachable_target', agent.blockerReason);
      ctx.scheduler?.triggerEvent(agent.id, tick, 'path_blocked', 5);
      if (step.targetBundleId) {
        const b = world.getDynamicObjectById(step.targetBundleId);
        if (b) blacklistTarget(agent, Math.floor(b.x), Math.floor(b.y), Math.floor(b.z), tick, 'Bundle unreachable');
      }
      if (nextStepType === 'FELL_TREE' || nextStepType === 'HARVEST') {
        ctx.onNavRecoveryEvent?.('failed_harvest_approach');
      } else if (nextStepType === 'COLLECT_BUNDLE') {
        ctx.onNavRecoveryEvent?.('resource_collision');
      }
      world.releaseAllReservationsForAgent(agent.id);
      markLastDecisionOutcome(agent, 'failed');
      agent.plan = [];
      agent.path = [];
      return;
    }
    agent.path = path;
    agent.pathTerrainRevision = world.terrainEditRevision;
  }

  // Movement speed affected by biological stature stride (1x-5x), carrying load, stamina, and navigation skill
  const bioSpeedMult = agent.biologicalDevelopment?.speedMultiplier ?? 1.0;
  const loadRatio = getInventoryMassKg(agent.inventory) / Math.max(1, agent.inventory.maxCapacityKg);
  const baseSpeed = 2.65 * bioSpeedMult * (1 - loadRatio * 0.22) * (0.72 + (agent.stamina / 100) * 0.28);
  const speed = Math.max(1.2, Math.min(10.0, baseSpeed));
  const arriveEps = Math.max(0.32, Math.min(0.85, speed * dt * 0.6));

  // Advance past any already-reached waypoints cleanly (prevents multi-tick tier overshoot oscillation)
  while (agent.path.length > 0) {
    const head = agent.path[0];
    const dHead = Math.hypot(head.x + 0.5 - agent.x, head.z + 0.5 - agent.z);
    if (dHead < arriveEps) {
      agent.path.shift();
    } else {
      break;
    }
  }

  if (agent.path.length === 0) {
    agent.vx = 0;
    agent.vz = 0;
    return;
  }

  // Follow next waypoint without overshooting on larger regional/distant dt steps
  const wp = agent.path[0];
  const wx = wp.x + 0.5;
  const wz = wp.z + 0.5;
  const dx = wx - agent.x;
  const dz = wz - agent.z;
  const distWp = Math.hypot(dx, dz);

  const nx = dx / Math.max(1e-4, distWp);
  const nz = dz / Math.max(1e-4, distWp);
  const moveSpeed = Math.min(speed, distWp / Math.max(0.02, dt));
  agent.vx = nx * moveSpeed;
  agent.vz = nz * moveSpeed;
  agent.yaw = Math.atan2(nx, nz);

  // Step up 1 block smoothly only when actually entering the raised standable waypoint cell
  if (wp.y > agent.y + 0.15 && distWp <= 0.85 && agent.grounded && world.isStandable(wp.x, wp.y, wp.z)) {
    agent.y = Math.min(wp.y, agent.y + 4.5 * dt);
    agent.vy = 0;
  }

  // Multi-stage stuck detection & legitimate obstacle-aware recovery (no routine teleportation)
  const moved = Math.hypot(
    agent.x - agent.lastProgressPos.x,
    agent.z - agent.lastProgressPos.z
  );
  if (moved > 0.32) {
    agent.lastProgressPos = { x: agent.x, y: agent.y, z: agent.z };
    agent.stuckTimerSec = 0;
    agent.blockerReason = null;
    if (agent.blockerCategory !== 'survival_override') {
      agent.blockerCategory = null;
    }
  } else {
    const prevStuck = agent.stuckTimerSec;
    agent.stuckTimerSec += dt;
    if (agent.stuckTimerSec > (agent.maxStuckDurationSec ?? 0)) {
      agent.maxStuckDurationSec = Number(agent.stuckTimerSec.toFixed(2));
    }
    ctx.onStuckDurationObserved?.(agent.stuckTimerSec);
    if (agent.stuckTimerSec >= 1.6 && prevStuck < 1.6) {
      agent.blockerCategory = 'navigation_failure';
      ctx.scheduler?.triggerEvent(agent.id, tick, 'path_blocked', 5);
    }

    // Stage 1 (1.6s stall): classify obstacle cause, invalidate stale route & attempt bounded obstacle-aware A* reroute
    if (prevStuck < 1.6 && agent.stuckTimerSec >= 1.6) {
      const ix = Math.floor(agent.x);
      const iy = Math.floor(agent.y + 0.05);
      const iz = Math.floor(agent.z);
      const nearCrowd = ctx.inhabitants.some(
        (other) => other.alive && other.id !== agent.id && Math.hypot(other.x - agent.x, other.z - agent.z) < 0.95
      );
      const stepDx = Math.sign(target.x - ix);
      const stepDz = Math.sign(target.z - iz);
      const frontMat = world.getVoxel(ix + stepDx, iy + 1, iz + stepDz);
      const frontGroundY = world.getSurfaceY(ix + stepDx, iz + stepDz);
      const causeTag = nearCrowd
        ? 'crowd_collision'
        : Math.abs(frontGroundY - iy) >= 2
        ? 'terrain_slope'
        : frontMat === MaterialId.TIMBER_PLANK || frontMat === MaterialId.STONE_BRICK || frontMat === MaterialId.FIRED_BRICK
        ? 'structure_wall'
        : 'unreachable_target';
      agent.blockerReason = `Path blocked [${causeTag}] toward (${target.x}, ${target.z}) — rerouting`;
      ctx.onNavRecoveryEvent?.('stuck', agent.blockerReason);
      ctx.onNavRecoveryEvent?.('reroute_attempt');
      const startCell: Vec3i = {
        x: ix,
        y: iy,
        z: iz,
      };
      const pathReach = nextStepType === 'DRINK' || strictWorkArrival ? 0 : agent.plan.length > 1 ? 1 : 0;
      const freshPath = findVoxelPath(world, startCell, target, pathReach, 420);
      if (freshPath && freshPath.length > 0) {
        agent.path = freshPath;
        agent.pathTerrainRevision = world.terrainEditRevision;
        ctx.onNavRecoveryEvent?.('reroute_success');
        return;
      }
    }

    // Stage 2 (3.2s stall): release reservations, blacklist blocked target, clear route, and nudge onto safe local ground if wedged
    if (agent.stuckTimerSec >= 3.2) {
      agent.blockerReason = `Cleared obstructed route to (${target.x}, ${target.z})`;
      blacklistTarget(agent, target.x, target.y, target.z, tick, agent.blockerReason);
      if (step.targetBundleId) {
        const b = world.getDynamicObjectById(step.targetBundleId);
        if (b) blacklistTarget(agent, Math.floor(b.x), Math.floor(b.y), Math.floor(b.z), tick, 'Bundle path obstructed');
      }
      if (nextStepType === 'FELL_TREE' || nextStepType === 'HARVEST') {
        ctx.onNavRecoveryEvent?.('failed_harvest_approach');
      } else if (nextStepType === 'COLLECT_BUNDLE') {
        ctx.onNavRecoveryEvent?.('resource_collision');
      }
      world.releaseAllReservationsForAgent(agent.id);
      markLastDecisionOutcome(agent, 'failed');
      agent.plan = [];
      agent.path = [];
      agent.stuckTimerSec = 0;

      const ix = Math.floor(agent.x);
      const iy = Math.floor(agent.y + 0.05);
      const iz = Math.floor(agent.z);
      if (world.isStandable(ix, iy, iz)) {
        // If agent's bounding box was wedged off-center against an adjacent wall, recenter inside their own standable voxel
        const offCenter = Math.hypot(agent.x - (ix + 0.5), agent.z - (iz + 0.5));
        if (offCenter > 0.14) {
          agent.x = ix + 0.5;
          agent.z = iz + 0.5;
          agent.vx = 0;
          agent.vz = 0;
          ctx.onNavRecoveryEvent?.('safe_local_recovery');
        }
      } else {
        // Search the immediate 8-cell ring. Diagonal recovery is allowed only when
        // both orthogonal corner cells are also standable, preventing wall clipping.
        const neighbors: Array<[number, number]> = [
          [1, 0], [-1, 0], [0, 1], [0, -1],
          [1, 1], [1, -1], [-1, 1], [-1, -1],
        ];
        const candidates = neighbors
          .map(([ox, oz]) => {
            const x = ix + ox;
            const z = iz + oz;
            const y = world.getSafeGroundY(x, z);
            const diagonal = ox !== 0 && oz !== 0;
            const cornerClear =
              !diagonal ||
              (world.isSafeGroundStandable(ix + ox, y, iz) &&
                world.isSafeGroundStandable(ix, y, iz + oz));
            return {
              x, y, z,
              score: Math.abs(y - iy) * 2 + (diagonal ? Math.SQRT2 : 1),
              safe:
                Math.abs(y - iy) <= 2 &&
                world.isSafeGroundStandable(x, y, z) &&
                cornerClear,
            };
          })
          .filter((candidate) => candidate.safe)
          .sort((a, b) => a.score - b.score);
        const recovery = candidates[0];
        if (recovery) {
          agent.x = recovery.x + 0.5;
          agent.y = recovery.y;
          agent.z = recovery.z + 0.5;
          agent.vx = 0;
          agent.vz = 0;
          ctx.onNavRecoveryEvent?.('safe_local_recovery');
        }
      }
    }
  }
}

function executeFellTreeStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const { world, tick } = ctx;
  const treeBase = step.treeBasePos ?? step.targetPos;
  if (!treeBase) {
    agent.plan.shift();
    return;
  }

  // Revalidate target tree AND ground-level safe work position BEFORE acting
  const tree = detectMatureTreeAt(world, treeBase.x, treeBase.y, treeBase.z);
  if (!tree || !tree.isMature) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  if (!isWorkerAtSafeTreeWorkPosition(world, agent, tree.base)) {
    ctx.onNavRecoveryEvent?.('failed_harvest_approach');
    blacklistTarget(agent, tree.base.x, tree.base.y, tree.base.z, tick, 'Invalid or lost ground work footing');
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  // Stand grounded & face trunk base
  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(tree.base.x + 0.5 - agent.x, tree.base.z + 0.5 - agent.z);
  agent.heldMaterialId = MaterialId.WOOD;

  // Equip best available physical woodcutting tool (Stone Axe / Copper Axe) for real speed & durability
  ctx.crafting?.equipBestToolForTask(agent, 'woodcutting');
  const toolMult = ctx.crafting ? ctx.crafting.getToolEfficiencyMultiplier(agent, 'woodcutting') : 1.0;

  const duration =
    (step.durationSec ?? 2.1) /
    (agent.body.workOutputMultiplier * (0.7 + agent.skills.woodcutting * 0.3) * toolMult);
  step.progressSec = (step.progressSec ?? 0) + dt;

  if (step.progressSec >= Math.max(0.55, duration)) {
    const result = world.beginControlledTreeFelling(
      tree.base.x,
      tree.base.y,
      tree.base.z,
      agent.id,
      agent.clanId,
      agent,
      tick
    );

    if (result) {
      ctx.crafting?.applyToolWear(agent, 1);
      ctx.ecology?.onBlockHarvested(tree.base.x, tree.base.y, tree.base.z);
      ctx.ecology?.recordTreeHarvested(result.totals);
      agent.skills.woodcutting = Number(Math.min(5, agent.skills.woodcutting + 0.06).toFixed(3));
      agent.memory.discoveriesCount += 1;
      broadcastObservationalLearning(agent, MaterialId.WOOD, ctx);
      markLastDecisionOutcome(agent, 'success');
      // Pause briefly (~1.0s) for the controlled tree fall to land so this worker can immediately haul the timber
      const postFellWake = tick + 20;
      agent.nextDecisionTick = postFellWake;
      ctx.scheduler?.removeAgent(agent.id);
      ctx.scheduler?.scheduleAgent(agent.id, postFellWake, 2, 'task_completed');
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }

    agent.heldMaterialId = null;
    agent.plan.shift();
    agent.memory.woodSites = agent.memory.woodSites.filter(
      (l) => !(l.x === tree.base.x && l.y === tree.base.y && l.z === tree.base.z)
    );
  }
}

function executeCollectBundleStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const { world } = ctx;
  const bundleId = step.targetBundleId;
  if (!bundleId) {
    agent.plan.shift();
    return;
  }

  const obj = world.getDynamicObjectById(bundleId);
  if (!obj || obj.isFallingBlock || obj.quantity <= 0) {
    world.releaseAllReservationsForAgent(agent.id);
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  const dist = Math.hypot(obj.x - agent.x, obj.z - agent.z);
  if (dist > 2.45 || Math.abs(obj.y - agent.y) > 1.85) {
    world.releaseDynamicObjectReservation(obj.id, agent.id);
    blacklistTarget(
      agent,
      Math.floor(obj.x),
      Math.floor(obj.y),
      Math.floor(obj.z),
      ctx.tick,
      'Bundle out of pickup reach',
      300
    );
    ctx.onNavRecoveryEvent?.('resource_collision');
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(obj.x - agent.x, obj.z - agent.z);
  agent.heldMaterialId = obj.materialId;

  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 0.55)) {
    const unitMass = Math.max(0.01, computeItemMassKg(obj.materialId, 1));
    const freeMass = Math.max(0, agent.inventory.maxCapacityKg - getInventoryMassKg(agent.inventory));
    const maxFit = Math.floor(freeMass / unitMass);

    if (maxFit <= 0) {
      // Carrying capacity full: leave remainder intact on ground and release reservation
      world.releaseDynamicObjectReservation(obj.id, agent.id);
      agent.heldMaterialId = null;
      agent.plan.shift();
      return;
    }

    const toTake = Math.min(obj.quantity, maxFit);
    const matId = obj.materialId;
    const taken = world.consumeDynamicObject(obj.id, toTake);
    if (taken > 0) {
      const added = addItemToInventory(agent.inventory, matId, taken, 1.0);
      if (added > 0) {
        ctx.ecology?.recordResourceRecovered(matId, added);
        ctx.economy?.recordGathered(matId, added);
      }
      // If somehow inventory rejected any portion, re-spawn only the rejected remainder (zero loss/dup)
      if (added < taken) {
        world.spawnDynamicObject(matId, taken - added, obj.x, obj.y, obj.z, false, 0, 0.2, 0);
      }
    }

    world.releaseDynamicObjectReservation(bundleId, agent.id);
    agent.heldMaterialId = null;
    agent.plan.shift();
    if (agent.plan.length === 0) markLastDecisionOutcome(agent, 'success');
  }
}

function executeSplitFirewoodStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const stockpile = getPrimaryStockpile(ctx, agent);
  if (!stockpile) {
    agent.plan = [];
    return;
  }

  const dist = Math.hypot(stockpile.position.x + 0.5 - agent.x, stockpile.position.z + 0.5 - agent.z);
  if (dist > 2.8) {
    agent.plan = [];
    return;
  }

  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(stockpile.position.x + 0.5 - agent.x, stockpile.position.z + 0.5 - agent.z);
  agent.heldMaterialId = MaterialId.WOOD;

  const duration =
    (step.durationSec ?? 1.9) /
    (agent.body.workOutputMultiplier * (0.75 + agent.skills.woodcutting * 0.25));
  step.progressSec = (step.progressSec ?? 0) + dt;

  if (step.progressSec >= Math.max(0.6, duration)) {
    // Mass-conserved 1 WOOD (4.32 kg) -> 2 FIREWOOD (2 x 2.16 kg = 4.32 kg)
    if (getItemCount(stockpile.inventory, MaterialId.WOOD) >= 1) {
      const removed = removeItemFromInventory(stockpile.inventory, MaterialId.WOOD, 1);
      if (removed === 1) {
        const added = addItemToInventory(stockpile.inventory, MaterialId.FIREWOOD, 2, 1.0);
        if (added === 2) {
          ctx.ecology?.recordFirewoodSplit(1, 2);
          ctx.economy?.recordConsumed(MaterialId.WOOD, 1);
          ctx.economy?.recordGathered(MaterialId.FIREWOOD, 2);
          agent.skills.woodcutting = Number(Math.min(5, agent.skills.woodcutting + 0.03).toFixed(3));
          if (ctx.ecology && ctx.ecology.forestry.firewoodSplitUnits === 2 && ctx.history) {
            ctx.history.record({
              tick: ctx.tick,
              day: ctx.dayCount ?? 1,
              category: 'economy',
              title: `${agent.name} Prepared Seasoned Firewood`,
              description: `${agent.name} split felled hardwood logs into seasoned firewood at the clan stockpile for future hearth and heating fuel.`,
              involvedAgentIds: [agent.id],
              clanId: agent.clanId ?? undefined,
              location: stockpile.position,
            });
          }
          markLastDecisionOutcome(agent, 'success');
        } else {
          // Rollback cleanly if stockpile unexpectedly rejected items
          if (added > 0) removeItemFromInventory(stockpile.inventory, MaterialId.FIREWOOD, added);
          addItemToInventory(stockpile.inventory, MaterialId.WOOD, 1, 1.0);
          markLastDecisionOutcome(agent, 'failed');
        }
      }
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }
    agent.heldMaterialId = null;
    agent.plan.shift();
  }
}

function executeClearSiteStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const target = step.targetPos;
  if (!target) { agent.plan.shift(); return; }
  const material = ctx.world.getVoxel(target.x, target.y, target.z);
  if (material !== MaterialId.GRASS && material !== MaterialId.WILD_PLANT && material !== MaterialId.BERRY_BUSH) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(target.x + 0.5 - agent.x, target.z + 0.5 - agent.z);
  agent.heldMaterialId = material;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 1.1)) return;
  const harvest = getMaterial(material).harvest;
  if (!harvest || !ctx.world.setVoxel(target.x, target.y, target.z, harvest.depleteToMaterialId, true, 0)) {
    agent.heldMaterialId = null;
    markLastDecisionOutcome(agent, 'failed');
    agent.plan.shift();
    return;
  }
  const added = addItemToInventory(agent.inventory, harvest.dropMaterialId, harvest.dropQty, 1.0);
  if (added < harvest.dropQty) {
    ctx.world.spawnDynamicObject(harvest.dropMaterialId, harvest.dropQty - added, target.x + 0.5, target.y + 0.35, target.z + 0.5, false);
  }
  if (harvest.secondaryDropId !== undefined) {
    const roll = deterministicUnitHash(ctx.world.seed, target.x, target.y, target.z, ctx.tick + 53);
    if (roll < (harvest.secondaryDropChance ?? 0)) {
      const secondaryAdded = addItemToInventory(agent.inventory, harvest.secondaryDropId, 1, 1.0);
      if (secondaryAdded < 1) ctx.world.spawnDynamicObject(harvest.secondaryDropId, 1, target.x + 0.5, target.y + 0.35, target.z + 0.5, false);
    }
  }
  ctx.ecology?.onBlockHarvested(target.x, target.y, target.z);
  ctx.economy?.recordGathered(harvest.dropMaterialId, harvest.dropQty);
  agent.skills.foraging = Number(Math.min(5, agent.skills.foraging + 0.025).toFixed(3));
  agent.heldMaterialId = null;
  markLastDecisionOutcome(agent, 'success');
  agent.plan.shift();
}

function executeHarvestStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const { world, tick } = ctx;
  const target = step.targetPos;
  if (!target) {
    agent.plan.shift();
    return;
  }

  const currentMat = world.getVoxel(target.x, target.y, target.z);
  const matDef = getMaterial(currentMat);
  if (currentMat === MaterialId.AIR || !matDef.behavior.harvestable || !matDef.harvest) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  // Never harvest saplings or living tree trunks via single-voxel shortcut; redirect to controlled felling
  if (currentMat === MaterialId.SAPLING) {
    ctx.ecology?.recordProtectedSaplingSkip();
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }
  if (currentMat === MaterialId.WOOD && isNaturalTreeTrunkBase(world, target.x, target.y, target.z)) {
    step.type = 'FELL_TREE';
    step.treeBasePos = { ...target };
    executeFellTreeStep(agent, step, ctx, dt);
    return;
  }

  // Revalidate work reach & non-canopy footing before harvesting
  const distH = Math.hypot(target.x + 0.5 - agent.x, target.z + 0.5 - agent.z);
  if (distH > 2.4 || Math.abs(target.y - agent.y) > 2.15) {
    blacklistTarget(agent, target.x, target.y, target.z, tick, 'Harvest target out of reach', 240);
    ctx.onNavRecoveryEvent?.('failed_harvest_approach');
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  // Face the resource block
  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(target.x + 0.5 - agent.x, target.z + 0.5 - agent.z);
  agent.heldMaterialId = currentMat;

  const isMiningTask = matDef.category === 'mineral';
  if (isMiningTask) ctx.crafting?.equipBestToolForTask(agent, 'mining');
  const miningToolMultiplier = isMiningTask && ctx.crafting
    ? ctx.crafting.getToolEfficiencyMultiplier(agent, 'mining')
    : 1.0;
  const skillBonus =
    currentMat === MaterialId.WOOD
      ? agent.skills.woodcutting
      : currentMat === MaterialId.BERRY_BUSH || currentMat === MaterialId.WILD_PLANT
      ? agent.skills.foraging
      : agent.skills.mining;

  const duration = (step.durationSec ?? matDef.harvest.harvestTimeSec) /
    (agent.body.workOutputMultiplier * (0.7 + skillBonus * 0.3) * miningToolMultiplier);
  step.progressSec = (step.progressSec ?? 0) + dt;

  if (step.progressSec >= Math.max(0.5, duration)) {
    const harvest = matDef.harvest;
    // Actually remove resource from voxel world BEFORE adding to inventory (zero duplication!)
    world.setVoxel(target.x, target.y, target.z, harvest.depleteToMaterialId, true, 0);
    ctx.ecology?.onBlockHarvested(target.x, target.y, target.z);
    ctx.economy?.recordGathered(harvest.dropMaterialId, harvest.dropQty);
    ctx.economy?.mintFromMineralExtraction(agent, harvest.dropMaterialId, harvest.dropQty);
    if (isMiningTask) ctx.crafting?.applyToolWear(agent, 1);

    const added = addItemToInventory(agent.inventory, harvest.dropMaterialId, harvest.dropQty, 1.0);
    const leftover = harvest.dropQty - added;
    if (leftover > 0) {
      const h1 = (deterministicUnitHash(world.seed, target.x, target.y, target.z, tick + 13) - 0.5) * 0.9;
      const h2 = (deterministicUnitHash(world.seed, target.x, target.y, target.z, tick + 29) - 0.5) * 0.9;
      world.spawnDynamicObject(
        harvest.dropMaterialId,
        leftover,
        target.x + 0.5,
        target.y + 0.5,
        target.z + 0.5,
        false,
        h1,
        1.1,
        h2,
        { originClanId: agent.clanId }
      );
    }

    if (harvest.secondaryDropId && harvest.secondaryDropChance) {
      const roll = deterministicUnitHash(world.seed, target.x, target.y, target.z, tick + 53);
      if (roll < harvest.secondaryDropChance) {
        const secAdded = addItemToInventory(agent.inventory, harvest.secondaryDropId, 1, 1.0);
        if (secAdded > 0) ctx.economy?.recordGathered(harvest.secondaryDropId, secAdded);
      }
    }

    // Skill gain + observational learning by nearby agents
    if (currentMat === MaterialId.WOOD) agent.skills.woodcutting = Number(Math.min(5, agent.skills.woodcutting + 0.04).toFixed(3));
    else if (currentMat === MaterialId.BERRY_BUSH || currentMat === MaterialId.WILD_PLANT) agent.skills.foraging = Number(Math.min(5, agent.skills.foraging + 0.04).toFixed(3));
    else agent.skills.mining = Number(Math.min(5, agent.skills.mining + 0.04).toFixed(3));

    agent.memory.discoveriesCount += 1;
    broadcastObservationalLearning(agent, currentMat, ctx);
    agent.heldMaterialId = null;
    agent.plan.shift();
    if (agent.plan.length === 0) markLastDecisionOutcome(agent, 'success');
    // Remove depleted site from own memory immediately
    agent.memory.foodSites = agent.memory.foodSites.filter((l) => !(l.x === target.x && l.y === target.y && l.z === target.z));
    agent.memory.woodSites = agent.memory.woodSites.filter((l) => !(l.x === target.x && l.y === target.y && l.z === target.z));
    agent.memory.stoneSites = agent.memory.stoneSites.filter((l) => !(l.x === target.x && l.y === target.y && l.z === target.z));
    if (tick % 2 === 0) observeEnvironment(agent, ctx, 8);
  }
}

function executeEatStep(agent: Inhabitant, step: Inhabitant['plan'][0], dt: number, ctx?: AIContext): void {
  agent.vx = 0;
  agent.vz = 0;
  const foodItem = step.targetMaterialId
    ? agent.inventory.items.find((i) => i.materialId === step.targetMaterialId && i.quantity > 0) ??
      findFirstEdible(agent.inventory)
    : findFirstEdible(agent.inventory);

  if (!foodItem) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  agent.heldMaterialId = foodItem.materialId;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 1.5)) {
    const ok = consumeFoodFromInventory(agent, foodItem.materialId);
    if (ok) ctx?.economy?.recordConsumed(foodItem.materialId, 1);
    agent.heldMaterialId = null;
    agent.plan.shift();
    markLastDecisionOutcome(agent, ok ? 'success' : 'failed');
  }
}

function executeDrinkStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  agent.vx = 0;
  agent.vz = 0;
  const { world } = ctx;
  const ax = Math.floor(agent.x);
  const ay = Math.round(agent.y);
  const az = Math.floor(agent.z);
  const adjWater =
    world.hasAdjacentWater(ax, ay, az) ??
    (step.targetPos ? world.hasAdjacentWater(step.targetPos.x, step.targetPos.y, step.targetPos.z) : null);

  const clanWell =
    !adjWater && ctx.waterEngineering && agent.clanId
      ? ctx.waterEngineering.wells.find(
          (w) => w.clanId === agent.clanId && w.stage === 'operational' && w.integrity >= 25 && w.dailyYieldL > 0
        )
      : undefined;
  const stockpile = getPrimaryStockpile(ctx, agent);
  const nearCampFallback =
    !adjWater &&
    !clanWell &&
    stockpile &&
    Math.hypot(agent.x - stockpile.position.x, agent.z - stockpile.position.z) <= 6;

  if (!adjWater && !clanWell && !nearCampFallback) {
    if (step.targetPos) {
      blacklistTarget(agent, step.targetPos.x, step.targetPos.y, step.targetPos.z, ctx.tick, 'No adjacent water at site', 240);
    }
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    return;
  }
  if (adjWater) {
    agent.yaw = Math.atan2(adjWater.x + 0.5 - agent.x, adjWater.z + 0.5 - agent.z);
  }
  agent.heldMaterialId = MaterialId.WATER;

  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 1.6)) {
    const waterNutrition = getMaterial(MaterialId.WATER).nutrition;
    agent.hydration = Math.min(100, agent.hydration + (waterNutrition?.hydration ?? 36) * 1.55);
    agent.stamina = Math.min(100, agent.stamina + 12);
    if (adjWater) {
      const curVol = world.getWaterLevel(adjWater.x, adjWater.y, adjWater.z);
      if (curVol > 1 && curVol < MAX_WATER_VOLUME) {
        world.setVoxel(adjWater.x, adjWater.y, adjWater.z, MaterialId.WATER, true, curVol - 1);
      }
    } else if (clanWell) {
      clanWell.drawdownM = Number(Math.min(clanWell.depthM, clanWell.drawdownM + 0.01).toFixed(3));
    }
    agent.heldMaterialId = null;
    agent.plan.shift();
    markLastDecisionOutcome(agent, 'success');
  }
}

function executeRestStep(agent: Inhabitant, step: Inhabitant['plan'][0], dt: number, ctx?: AIContext): void {
  agent.vx = 0;
  agent.vz = 0;
  agent.heldMaterialId = null;

  const propId = step.targetPropertyId;
  const housing = ctx?.housing;
  let bedRecoveryBonus = 1.0;
  let roomEnclosed = false;
  let doorClosed = false;

  // On the first tick of resting at a completed home, physically open the doorway,
  // traverse stairs if bed is on upper story, and occupy a size-compatible bed!
  if (propId && housing && (step.progressSec ?? 0) === 0) {
    const prop = housing.getProperty(propId);
    if (prop?.completed) {
      const doorRes = housing.tryOpenDoorForAgent(propId, agent);
      if (doorRes.sizeIncompatible) {
        // Oversized inhabitant triggered a real clearance incompatibility -> adapt house scale!
        const hh = ctx?.society?.getHousehold(agent.householdId);
        const residentCount = hh ? hh.memberIds.length : 2;
        housing.adaptPropertyScaleForResidents({
          prop,
          targetSizeMultiplier: agent.biologicalDevelopment?.sizeMultiplier ?? 1.0,
          residentCount,
          day: ctx?.dayCount ?? 1,
          tick: ctx?.tick ?? 0,
          history: ctx?.history,
          modular: ctx?.modularConstruction,
        });
        housing.tryOpenDoorForAgent(propId, agent);
      }
      const bedRes = housing.useBedForAgent(propId, agent);
      if (bedRes.ok && bedRes.bed) {
        bedRecoveryBonus = bedRes.recoveryBonus;
        roomEnclosed = Boolean(prop.rooms.find((room) => room.id === bedRes.bed!.roomId)?.enclosed);
        // If assigned bed is on upper story and property has stairs, physically traverse stairs up
        if (prop.stairPos && bedRes.bed.y > prop.origin.y + 0.5) {
          housing.traverseStairForAgent(propId, agent, 'up');
        }
        // Close door behind resident for warmth/shelter once inside
        housing.closeDoorAfterAgent(propId);
        doorClosed = prop.doorOpen === false;
      }
    }
  } else if (agent.usingComponentId && propId && housing) {
    bedRecoveryBonus = 1.5;
    const prop = housing.getProperty(propId);
    const bed = prop?.furnitureItems?.find((item) => item.id === agent.usingComponentId);
    roomEnclosed = Boolean(prop?.rooms.find((room) => room.id === bed?.roomId)?.enclosed);
    doorClosed = prop?.doorOpen === false;
  }

  // Sleep quality affects biological recovery separately from rest duration.
  // Needs and health remain limiting factors even when a physical bed is available.
  if (agent.biologicalDevelopment) {
    const sleepQuality = computeSleepQualityScore({
      bedRecoveryBonus,
      roomEnclosed,
      doorClosed,
      hunger: agent.hunger,
      hydration: agent.hydration,
      health: agent.health,
    });
    agent.biologicalDevelopment.recoveryScore = blendRecoveryScore(
      agent.biologicalDevelopment.recoveryScore,
      sleepQuality,
      dt,
    );
  }

  // Real bed & shelter recovery boost
  if (bedRecoveryBonus > 1.0) {
    agent.energy = Math.min(100, agent.energy + 3.2 * (bedRecoveryBonus - 1.0) * dt);
    if (agent.hunger < 65 && agent.hydration > 35) {
      agent.health = Math.min(100, agent.health + 0.65 * dt);
    }
  }

  step.progressSec = (step.progressSec ?? 0) + dt;
  const restedEnough = agent.lifeStage !== 'infant' && agent.energy >= 95 && step.progressSec >= 0.4;
  if (step.progressSec >= (step.durationSec ?? 5.0) || restedEnough) {
    if (propId && housing) {
      const prop = housing.getProperty(propId);
      if (prop?.stairPos && agent.y > prop.origin.y + 0.5) {
        housing.traverseStairForAgent(propId, agent, 'down');
      }
      housing.releaseBedAndFurniture(propId, agent);
      housing.tryOpenDoorForAgent(propId, agent);
      housing.closeDoorAfterAgent(propId, agent);
    }
    agent.plan.shift();
    markLastDecisionOutcome(agent, 'success');
  }
}

function executeDepositStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  agent.vx = 0;
  agent.vz = 0;
  const stockpile = getPrimaryStockpile(ctx, agent);
  if (!stockpile) {
    agent.plan.shift();
    return;
  }

  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 0.9)) {
    // Deposit part into household pantry first, overflow into settlement stockpile
    const hh = ctx.society?.getHousehold(agent.householdId);
    const snapshot = [...agent.inventory.items];
    let depositedAny = false;
    for (const item of snapshot) {
      const keep = getDepositKeepQuantity(item.materialId);
      let surplus = item.quantity - keep;
      if (surplus <= 0) continue;

      if (hh) {
        const hhHas = getItemCount(hh.inventory, item.materialId);
        const wantInHh = Math.max(0, Math.min(surplus, 6 - hhHas));
        if (wantInHh > 0) {
          const toHh = transferItem(agent.inventory, hh.inventory, item.materialId, wantInHh);
          if (toHh > 0) {
            depositedAny = true;
            surplus -= toHh;
          }
        }
      }
      if (surplus > 0) {
        const moved = transferItem(agent.inventory, stockpile.inventory, item.materialId, surplus);
        if (moved > 0) depositedAny = true;
      }
    }
    agent.plan.shift();
    markLastDecisionOutcome(agent, depositedAny ? 'success' : 'failed');
  }
}

function executeWithdrawStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext): void {
  const stockpile = getPrimaryStockpile(ctx, agent);
  if (!stockpile || !step.targetMaterialId) {
    agent.plan = [];
    return;
  }
  const moved = transferItem(stockpile.inventory, agent.inventory, step.targetMaterialId, 2);
  if (moved <= 0) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    return;
  }
  agent.plan.shift();
}

function executeBuildRoadStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const from = step.roadFromPos;
  const to = step.roadToPos;
  if (!from || !to || !ctx.onBuildRoad) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(to.x - from.x, to.z - from.z);
  agent.heldMaterialId = MaterialId.TIMBER_PLANK;
  step.progressSec = (step.progressSec ?? 0) + dt;
  const duration = (step.durationSec ?? 4) / agent.body.workOutputMultiplier;
  if (step.progressSec < Math.max(1.5, duration)) return;
  const built = ctx.onBuildRoad(agent, from, to);
  agent.heldMaterialId = null;
  if (built) {
    agent.skills.building = Number(Math.min(5, agent.skills.building + 0.12).toFixed(3));
    agent.memory.discoveriesCount += 1;
    markLastDecisionOutcome(agent, 'success');
  } else {
    markLastDecisionOutcome(agent, 'failed');
  }
  agent.plan.shift();
}

function executeBuildStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const { world, shelter } = ctx;
  if (step.blueprintIndex === undefined || !step.targetPos) {
    agent.plan.shift();
    return;
  }
  const block = shelter.blocks[step.blueprintIndex];
  if (!block || block.built) {
    agent.plan.shift();
    return;
  }

  if (getItemCount(agent.inventory, block.costMaterialId) <= 0) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan = [];
    agent.heldMaterialId = null;
    return;
  }

  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(block.x + 0.5 - agent.x, block.z + 0.5 - agent.z);
  agent.heldMaterialId = block.materialId;

  step.progressSec = (step.progressSec ?? 0) + dt;
  const duration = (step.durationSec ?? 1.8) / agent.body.workOutputMultiplier;
  if (step.progressSec >= Math.max(0.6, duration)) {
    const consumed = removeItemFromInventory(agent.inventory, block.costMaterialId, 1);
    if (consumed > 0) {
      world.setVoxel(block.x, block.y, block.z, block.materialId, true, 0);
      block.built = true;
      agent.skills.building = Number(Math.min(5, agent.skills.building + 0.08).toFixed(3));
      markLastDecisionOutcome(agent, 'success');
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }
    agent.heldMaterialId = null;
    agent.plan.shift();
  }
}

function executeSocializeStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const peer = ctx.inhabitants.find((i) => i.id === step.targetAgentId && i.alive);
  if (!peer) {
    agent.plan.shift();
    return;
  }

  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(peer.x - agent.x, peer.z - agent.z);

  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 1.6)) {
    // Share top known resource sites bilaterally
    let shared = 0;
    const shareList = (from: KnownLocation[], to: KnownLocation[]) => {
      for (const loc of from.slice(0, 4)) {
        const before = to.length;
        upsertKnownLocation(to, { ...loc, confidence: loc.confidence * 0.9 });
        if (to.length > before) shared++;
      }
    };
    shareList(agent.memory.foodSites, peer.memory.foodSites);
    shareList(agent.memory.waterSites, peer.memory.waterSites);
    shareList(agent.memory.stoneSites, peer.memory.stoneSites);
    shareList(peer.memory.foodSites, agent.memory.foodSites);
    shareList(peer.memory.waterSites, agent.memory.waterSites);

    const relA = agent.relationships[peer.id] ?? { affinity: 0.55, sharedDiscoveries: 0 };
    relA.affinity = Number(Math.min(1, relA.affinity + 0.03).toFixed(2));
    relA.sharedDiscoveries += Math.max(1, shared);
    agent.relationships[peer.id] = relA;

    const relB = peer.relationships[agent.id] ?? { affinity: 0.55, sharedDiscoveries: 0 };
    relB.affinity = Number(Math.min(1, relB.affinity + 0.03).toFixed(2));
    relB.sharedDiscoveries += Math.max(1, shared);
    peer.relationships[agent.id] = relB;

    agent.plan.shift();
    markLastDecisionOutcome(agent, 'success');
  }
}

function executeBuildPropertyStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.housing || !ctx.history || !step.propertyId) {
    agent.plan.shift();
    return;
  }
  const prop = ctx.housing.getProperty(step.propertyId);
  if (!prop || prop.completed) {
    agent.plan.shift();
    return;
  }

  agent.vx = 0;
  agent.vz = 0;
  if (step.targetPos) {
    agent.yaw = Math.atan2(step.targetPos.x + 0.5 - agent.x, step.targetPos.z + 0.5 - agent.z);
  }
  agent.heldMaterialId = step.targetMaterialId ?? MaterialId.WOOD;

  step.progressSec = (step.progressSec ?? 0) + dt;
  const duration = (step.durationSec ?? 1.6) / Math.max(0.5, agent.body.workOutputMultiplier);
  if (step.progressSec >= Math.max(0.5, duration)) {
    const hh = ctx.society?.getHousehold(agent.householdId);
    const stockpile = getPrimaryStockpile(ctx, agent);
    const sources = [agent.inventory];
    if (hh) sources.push(hh.inventory);
    if (stockpile) sources.push(stockpile.inventory);

    const res = ctx.housing.placeNextBlock({
      prop,
      world: ctx.world,
      sourceInventories: sources,
      builder: agent,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    if (res.placed) {
      agent.skills.building = Number(Math.min(5, agent.skills.building + 0.08).toFixed(3));
      agent.economicRole = 'builder';
      markLastDecisionOutcome(agent, 'success');
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }
    agent.heldMaterialId = null;
    agent.plan.shift();
  }
}

function executeCareStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  const child = ctx.inhabitants.find((c) => c.id === step.targetAgentId && c.alive);
  if (!child) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(child.x - agent.x, child.z - agent.z);

  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 1.5)) {
    const hh = ctx.society?.getHousehold(agent.householdId);
    let fed = false;
    const ownFood = findFirstEdible(agent.inventory);
    if (ownFood && removeItemFromInventory(agent.inventory, ownFood.materialId, 1) === 1) {
      fed = true;
      ctx.economy?.recordConsumed(ownFood.materialId, 1);
    } else if (hh) {
      const hhFood = findFirstEdible(hh.inventory);
      if (hhFood && removeItemFromInventory(hh.inventory, hhFood.materialId, 1) === 1) {
        fed = true;
        ctx.economy?.recordConsumed(hhFood.materialId, 1);
      }
    }

    if (fed) {
      child.hunger = Math.max(0, child.hunger - 42);
      child.nutrition.qualityScore = Math.min(1, child.nutrition.qualityScore + 0.08);
    }
    child.hydration = Math.min(100, child.hydration + 35);
    child.energy = Math.min(100, child.energy + 12);
    markLastDecisionOutcome(agent, fed ? 'success' : 'failed');
    agent.plan.shift();
  }
}

function executePlantStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.ecology || !ctx.history || !step.targetPos) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  agent.heldMaterialId = MaterialId.SEEDS;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 1.5)) {
    const hh = ctx.society?.getHousehold(agent.householdId);
    let tookSeed = removeItemFromInventory(agent.inventory, MaterialId.SEEDS, 1) === 1;
    if (!tookSeed && hh) {
      tookSeed = removeItemFromInventory(hh.inventory, MaterialId.SEEDS, 1) === 1;
    }

    if (tookSeed) {
      const species = ctx.tick % 3 === 0 ? 'berry_shrub' : 'hardwood_oak';
      const res = ctx.ecology.plantSeedByInhabitant({
        world: ctx.world,
        x: step.targetPos.x,
        y: step.targetPos.y,
        z: step.targetPos.z,
        species,
        agentId: agent.id,
        agentName: agent.name,
        day: ctx.dayCount ?? 1,
        tick: ctx.tick,
        history: ctx.history,
      });
      if (res.planted) {
        agent.skills.forestry = Number(Math.min(5, agent.skills.forestry + 0.1).toFixed(3));
        agent.economicRole = 'forester';
        markLastDecisionOutcome(agent, 'success');
      } else {
        markLastDecisionOutcome(agent, 'failed');
      }
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }
    agent.heldMaterialId = null;
    agent.plan.shift();
  }
}

function executeTradeStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.economy || !ctx.society || !ctx.housing || !ctx.history) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 1.2)) return;

  if (step.listingId) {
    const listing = ctx.economy.listings.find((l) => l.id === step.listingId);
    const seller = listing ? ctx.inhabitants.find((a) => a.id === listing.sellerAgentId && a.alive) : undefined;
    if (listing && seller) {
      const qty = Math.min(listing.quantity, 2);
      const res = ctx.economy.executeTrade({
        buyer: agent,
        seller,
        materialId: listing.materialId,
        quantity: qty,
        unitPrice: listing.unitPrice,
        society: ctx.society,
        housing: ctx.housing,
        world: ctx.world,
        day: ctx.dayCount ?? 1,
        tick: ctx.tick,
        history: ctx.history,
      });
      if (res.success) {
        listing.quantity -= qty;
        if (listing.quantity <= 0) {
          ctx.economy.listings = ctx.economy.listings.filter((l) => l.id !== listing.id);
        }
        markLastDecisionOutcome(agent, 'success');
      } else {
        markLastDecisionOutcome(agent, 'failed');
      }
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }
  } else if (step.targetMaterialId !== undefined) {
    const listing = ctx.economy.postListing({
      seller: agent,
      materialId: step.targetMaterialId,
      quantity: 2,
      day: ctx.dayCount ?? 1,
      society: ctx.society,
    });
    markLastDecisionOutcome(agent, listing ? 'success' : 'failed');
  }

  agent.plan.shift();
}

function executeTendHearthStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.fire || !ctx.history) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 1.8)) return;

  const stockpile = getPrimaryStockpile(ctx, agent);
  const clanId = agent.clanId ?? 'clan_1';
  const clan = ctx.society?.getClan(clanId);
  const existingHearth = ctx.fire.hearths.find((h) => h.clanId === clanId);
  const sourceInv = stockpile ? stockpile.inventory : agent.inventory;

  if (!existingHearth && step.targetPos && clan) {
    const res = ctx.fire.buildControlledHearth({
      x: step.targetPos.x,
      y: step.targetPos.y,
      z: step.targetPos.z,
      clan,
      householdId: agent.householdId,
      world: ctx.world,
      sourceInv,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    markLastDecisionOutcome(agent, res ? 'success' : 'failed');
  } else if (existingHearth) {
    const ok = ctx.fire.refuelHearth(existingHearth, sourceInv);
    markLastDecisionOutcome(agent, ok ? 'success' : 'failed');
  }
  agent.plan.shift();
}

function executeCookStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.fire) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 2.0)) return;

  const stockpile = getPrimaryStockpile(ctx, agent);
  const clanId = agent.clanId ?? 'clan_1';
  const hearth = ctx.fire.hearths.find((h) => h.clanId === clanId && h.fuelBurnSecRemaining > 10);
  if (hearth) {
    ctx.crafting?.equipBestToolForTask(agent, 'cooking');
    const sourceInv = stockpile ? stockpile.inventory : agent.inventory;
    const hasPottery =
      Boolean(ctx.crafting?.getClanTools(clanId, false).some((t) => t.type === 'clay_pot')) ||
      getItemCount(sourceInv, MaterialId.POTTERY_VESSEL) >= 1;
    const knowsPreservation = ctx.knowledge ? ctx.knowledge.clanKnows(clanId, 'food_preservation') : false;
    const cookedMat = ctx.fire.cookAtHearth({
      hearth,
      sourceInv,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      cookAgent: agent,
      hasPottery,
      knowsPreservation,
      history: ctx.history,
    });
    if (cookedMat !== null) {
      ctx.crafting?.applyToolWear(agent, 1);
    }
    markLastDecisionOutcome(agent, cookedMat !== null ? 'success' : 'failed');
  } else {
    markLastDecisionOutcome(agent, 'failed');
  }
  agent.plan.shift();
}

function executeFarmWorkStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.agriculture || !ctx.history || !step.targetPos) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  ctx.crafting?.equipBestToolForTask(agent, 'farming');
  const toolMult = ctx.crafting ? ctx.crafting.getToolEfficiencyMultiplier(agent, 'farming') : 1.0;
  step.progressSec = (step.progressSec ?? 0) + dt * toolMult;
  if (step.progressSec < (step.durationSec ?? 1.8)) return;

  const stockpile = getPrimaryStockpile(ctx, agent);
  const clanId = agent.clanId ?? 'clan_1';
  const clan = ctx.society?.getClan(clanId);
  const existingPlot = ctx.agriculture.plots.find(
    (p) => p.clanId === clanId && Math.hypot(p.x - step.targetPos!.x, p.z - step.targetPos!.z) <= 2
  );
  if (existingPlot) {
    if (existingPlot.stage === 'mature' && stockpile) {
      const res = ctx.agriculture.harvestPlot(
        existingPlot.id,
        stockpile.inventory,
        ctx.dayCount ?? 1,
        ctx.tick,
        ctx.history
      );
      if (res && res.foodAdded > 0) {
        const outMat =
          existingPlot.crop === 'grain'
            ? MaterialId.GRAIN
            : existingPlot.crop === 'legumes'
            ? MaterialId.LEGUMES
            : existingPlot.crop === 'herbs'
            ? MaterialId.HERBS
            : existingPlot.crop === 'orchard'
            ? MaterialId.FRUIT
            : MaterialId.VEGETABLES;
        ctx.economy?.recordGathered(outMat, res.foodAdded);
        ctx.crafting?.applyToolWear(agent, 1);
      }
      markLastDecisionOutcome(agent, res && res.foodAdded > 0 ? 'success' : 'failed');
    } else {
      existingPlot.moisture = Math.min(1, existingPlot.moisture + 0.38);
      if (stockpile) ctx.agriculture.fertilizePlot(existingPlot.id, stockpile.inventory);
      ctx.crafting?.applyToolWear(agent, 1);
      markLastDecisionOutcome(agent, 'success');
    }
  } else if (stockpile && clan) {
    const cropPool: CropFamilyId[] = ['vegetables', 'grain', 'legumes', 'herbs', 'orchard'];
    const existingCount = ctx.agriculture.plots.filter((p) => p.clanId === clanId).length;
    const crop = cropPool[(existingCount + ctx.tick) % cropPool.length];
    const planted = ctx.agriculture.plantPlot({
      clan,
      householdId: agent.householdId,
      crop,
      x: step.targetPos.x,
      y: step.targetPos.y,
      z: step.targetPos.z,
      seedSource: stockpile.inventory,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    if (planted) {
      ctx.crafting?.applyToolWear(agent, 1);
      const match = agent.personalAmbition?.kind === 'master_farmer' || agent.personalAmbition?.kind === 'large_family';
      advancePersonalAmbition(agent, match ? 10 : 4, ctx.dayCount ?? 1, 'Cultivated clan farmland');
    }
    markLastDecisionOutcome(agent, planted ? 'success' : 'failed');
  }
  agent.plan.shift();
}

function executeAnimalCareStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.fauna || !ctx.history) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  const animal = ctx.fauna.animals.find((a) => a.id === step.targetAgentId && a.alive);
  const stockpile = getPrimaryStockpile(ctx, agent);
  const carriedFeed = animal?.domesticated
    ? ANIMAL_SPECIES[animal.species].feedMaterials.find((materialId) => getItemCount(agent.inventory, materialId) > 0)
    : undefined;
  agent.heldMaterialId = carriedFeed ?? null;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 1.8)) return;

  if (animal) {
    if (animal.domesticated) {
      const feedMaterial = carriedFeed;
      let fed = false;
      if (feedMaterial !== undefined) {
        const removed = removeItemFromInventory(agent.inventory, feedMaterial, 1);
        fed = removed > 0;
        if (fed) {
          animal.hunger = Math.max(0, animal.hunger - 38);
          ctx.economy?.recordConsumed(feedMaterial, removed);
        }
      }
      let watered = false;
      const ax = Math.round(animal.x);
      const az = Math.round(animal.z);
      for (let radius = 0; radius <= 2 && !watered; radius++) {
        for (let dx = -radius; dx <= radius && !watered; dx++) {
          for (let dz = -radius; dz <= radius && !watered; dz++) {
            if (ctx.world.findWaterSurfaceY(ax + dx, az + dz) !== null) {
              animal.thirst = Math.max(0, animal.thirst - 38);
              watered = true;
            }
          }
        }
      }
      if (fed) animal.health = Math.min(100, animal.health + 4);
      markLastDecisionOutcome(agent, fed || watered ? 'success' : 'failed');
    } else if (agent.clanId && ctx.society && ctx.knowledge) {
      const clan = ctx.society.getClan(agent.clanId);
      const hh = ctx.society.getHousehold(agent.householdId);
      const fodderInv = agent.inventory;
      const hasFodder =
        removeItemFromInventory(fodderInv, MaterialId.GRAIN, 1) === 1 ||
        removeItemFromInventory(fodderInv, MaterialId.HARVESTED_CROP, 1) === 1 ||
        removeItemFromInventory(fodderInv, MaterialId.BERRIES, 1) === 1;
      if (clan) {
        const targetSpecies =
          animal.species === 'wild_fowl'
            ? 'chicken'
            : animal.species === 'boar'
            ? 'pig'
            : animal.species === 'deer'
            ? 'sheep'
            : 'goat';
        const res = ctx.fauna.advanceDomestication({
          clan,
          household: hh ?? null,
          regionIndex: animal.regionIndex,
          targetSpecies,
          delta: hasFodder ? 0.28 : 0.14,
          day: ctx.dayCount ?? 1,
          tick: ctx.tick,
          knowledge: ctx.knowledge,
          history: ctx.history,
        });
        markLastDecisionOutcome(agent, res.progress > 0 ? 'success' : 'failed');
      } else {
        markLastDecisionOutcome(agent, 'failed');
      }
    }
  } else {
    markLastDecisionOutcome(agent, 'failed');
  }
  agent.plan.shift();
}

function executeCraftStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.crafting || !ctx.knowledge || !ctx.society) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 2.0)) return;

  const clan = ctx.society.getClan(agent.clanId);
  const stockpile = getPrimaryStockpile(ctx, agent);
  if (!clan || !stockpile) {
    markLastDecisionOutcome(agent, 'failed');
    agent.plan.shift();
    return;
  }

  // 1. Repair broken clan tool if possible
  const broken = ctx.crafting.getClanTools(clan.id, true).find((t) => t.broken);
  if (broken && ctx.crafting.repairTool(broken.id, stockpile.inventory)) {
    agent.skills.building = Number(Math.min(5, agent.skills.building + 0.04).toFixed(3));
    markLastDecisionOutcome(agent, 'success');
    agent.plan.shift();
    return;
  }

  // 2. Build workbench if missing
  if (!ctx.crafting.hasWorkstation(clan.id, 'workbench')) {
    const wx = stockpile.position.x + 2;
    const wz = stockpile.position.z - 2;
    const wy = ctx.world.getSafeGroundY(wx, wz);
    const built = ctx.crafting.buildWorkstation({
      clan,
      householdId: agent.householdId,
      kind: 'workbench',
      x: wx,
      y: wy,
      z: wz,
      sourceInv: stockpile.inventory,
      builderId: agent.id,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    if (built) {
      agent.skills.building = Number(Math.min(5, agent.skills.building + 0.06).toFixed(3));
      markLastDecisionOutcome(agent, 'success');
      agent.plan.shift();
      return;
    }
  }

  // 3. Craft highest-need physical tool for which clan knows prerequisites & has real materials
  let crafted = null;
  for (const tType of ALL_TOOL_TYPES) {
    const recipe = TOOL_RECIPES[tType];
    const alreadyCount = ctx.crafting.getClanTools(clan.id, false).filter((t) => t.type === tType).length;
    if (alreadyCount >= 2) continue;
    const hasMats = recipe.ingredients.every((ing) => getItemCount(stockpile.inventory, ing.materialId) >= ing.quantity);
    if (!hasMats) continue;
    crafted = ctx.crafting.craftTool({
      type: tType,
      clan,
      crafter: agent,
      sourceInv: stockpile.inventory,
      knowledge: ctx.knowledge,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    if (crafted) break;
  }
  if (crafted) {
    agent.equippedToolId = crafted.id;
    crafted.ownerAgentId = agent.id;
    agent.skills.building = Number(Math.min(5, agent.skills.building + 0.05).toFixed(3));
    const match = agent.personalAmbition?.kind === 'master_builder' || agent.personalAmbition?.kind === 'merchant_founder';
    advancePersonalAmbition(agent, match ? 12 : 5, ctx.dayCount ?? 1, `Crafted ${crafted.name}`);
    markLastDecisionOutcome(agent, 'success');
  } else {
    markLastDecisionOutcome(agent, 'failed');
  }
  agent.plan.shift();
}

function executePickupStep(agent: Inhabitant, step: Inhabitant['plan'][0], dt: number): void {
  agent.vx = 0;
  agent.vz = 0;
  if (step.targetMaterialId !== undefined) agent.heldMaterialId = step.targetMaterialId;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec >= (step.durationSec ?? 0.65)) {
    agent.heldMaterialId = null;
    agent.plan.shift();
  }
}

function executeFishStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.fauna) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  ctx.crafting?.equipBestToolForTask(agent, 'fishing');
  const toolMult = ctx.crafting ? ctx.crafting.getToolEfficiencyMultiplier(agent, 'fishing') : 1.0;
  step.progressSec = (step.progressSec ?? 0) + dt * toolMult;
  if (step.progressSec < (step.durationSec ?? 2.2)) return;

  const shoalId = step.targetAgentId ?? ctx.fauna.getShoalsNear(agent.x, agent.z, 12)[0]?.id;
  if (shoalId) {
    const maxCatch = toolMult >= 1.5 ? 2 : 1;
    const caught = ctx.fauna.catchFish(shoalId, agent.inventory, maxCatch);
    if (caught > 0) {
      ctx.economy?.recordGathered(MaterialId.RAW_FISH, caught);
      ctx.crafting?.applyToolWear(agent, 1);
      agent.skills.foraging = Number(Math.min(5, agent.skills.foraging + 0.04).toFixed(3));
      agent.heldMaterialId = MaterialId.RAW_FISH;
      agent.plan.shift();
      agent.plan.unshift({ type: 'PICKUP', targetMaterialId: MaterialId.RAW_FISH, durationSec: 0.8 });
      markLastDecisionOutcome(agent, 'success');
      return;
    } else {
      markLastDecisionOutcome(agent, 'failed');
    }
  } else {
    markLastDecisionOutcome(agent, 'failed');
  }
  agent.plan.shift();
}

function executeExperimentStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.knowledge || !ctx.history) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 2.2)) return;

  const stockpile = getPrimaryStockpile(ctx, agent);
  const avail = new Set<MaterialId>();
  for (const item of agent.inventory.items) if (item.quantity > 0) avail.add(item.materialId);
  if (stockpile) {
    for (const item of stockpile.inventory.items) if (item.quantity > 0) avail.add(item.materialId);
  }

  // Prioritize compositional multi-concept inventions when clan holds all component knowledge
  const compBlueprints = ctx.knowledge.getEligibleCompositionalBlueprints(agent);
  if (compBlueprints.length > 0 && (ctx.tick % 2 === 0 || !ctx.knowledge.pickExperimentTopic(agent.id, agent.clanId))) {
    const bp = compBlueprints[ctx.tick % compBlueprints.length];
    const res = ctx.knowledge.runCompositionalTrial({
      agent,
      blueprintId: bp.id,
      availableMaterials: avail,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    if (res) {
      if (res.record.outcome !== 'failed') {
        const match = agent.personalAmbition?.kind === 'famous_inventor' || agent.personalAmbition?.kind === 'material_discoverer';
        advancePersonalAmbition(agent, res.record.outcome === 'discovered' ? (match ? 28 : 14) : (match ? 10 : 5), ctx.dayCount ?? 1, `Experimented on ${bp.name}`);
      }
      markLastDecisionOutcome(agent, res.record.outcome === 'failed' ? 'failed' : 'success');
      agent.plan.shift();
      return;
    }
  }

  const topic = ctx.knowledge.pickExperimentTopic(agent.id, agent.clanId);
  if (topic) {
    const res = ctx.knowledge.runExperiment({
      agent,
      targetId: topic.id,
      availableMaterials: avail,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
      history: ctx.history,
    });
    if (res.outcome !== 'failed') {
      const match = agent.personalAmbition?.kind === 'famous_inventor' || agent.personalAmbition?.kind === 'material_discoverer' || agent.personalAmbition?.kind === 'great_teacher';
      advancePersonalAmbition(agent, res.outcome === 'discovered' ? (match ? 24 : 12) : (match ? 9 : 4), ctx.dayCount ?? 1, `Studied ${topic.name}`);
    }
    markLastDecisionOutcome(agent, res.outcome === 'failed' ? 'failed' : 'success');
  }
  agent.plan.shift();
}

function executeTeachStep(agent: Inhabitant, step: Inhabitant['plan'][0], ctx: AIContext, dt: number): void {
  if (!ctx.knowledge || !ctx.history) {
    agent.plan.shift();
    return;
  }
  const peer = ctx.inhabitants.find((a) => a.id === step.targetAgentId && a.alive);
  if (!peer) {
    agent.plan.shift();
    return;
  }
  agent.vx = 0;
  agent.vz = 0;
  agent.yaw = Math.atan2(peer.x - agent.x, peer.z - agent.z);
  step.progressSec = (step.progressSec ?? 0) + dt;
  if (step.progressSec < (step.durationSec ?? 1.8)) return;

  const myKnown = ctx.knowledge.getIndividualKnowledge(agent.id);
  const topicId = myKnown.find((k) => !ctx.knowledge!.agentKnows(peer.id, k));
  if (topicId) {
    const res = ctx.knowledge.teachKnowledge({
      teacher: agent,
      learner: peer,
      knowledgeId: topicId,
      day: ctx.dayCount ?? 1,
      tick: ctx.tick,
    });
    if (res.taught) {
      const match = agent.personalAmbition?.kind === 'great_teacher' || agent.personalAmbition?.kind === 'respected_leader';
      advancePersonalAmbition(agent, match ? 16 : 7, ctx.dayCount ?? 1, `Taught ${peer.name}`);
    }
    markLastDecisionOutcome(agent, res.taught ? 'success' : 'failed');
  }
  agent.plan.shift();
}

function findAttractiveListingToBuy(agent: Inhabitant, ctx: AIContext) {
  if (!ctx.economy || !ctx.society) return null;
  const hh = ctx.society.getHousehold(agent.householdId);
  const liquid = agent.wallet + (hh ? hh.treasury : 0);
  if (liquid < 2) return null;

  const needFood = getTotalEdibleCount(agent.inventory) + (hh ? getTotalEdibleCount(hh.inventory) : 0) < 4;
  const needWood = getItemCount(agent.inventory, MaterialId.WOOD) + (hh ? getItemCount(hh.inventory, MaterialId.WOOD) : 0) < 4;
  const needStone = getItemCount(agent.inventory, MaterialId.RAW_STONE) + (hh ? getItemCount(hh.inventory, MaterialId.RAW_STONE) : 0) < 3;
  const needSeeds = getItemCount(agent.inventory, MaterialId.SEEDS) === 0 && agent.skills.forestry >= 0.4;

  const buyerClan = ctx.society.getClan(agent.clanId);
  for (const l of ctx.economy.listings) {
    if (l.sellerAgentId === agent.id) continue;
    if (agent.householdId && l.sellerHouseholdId === agent.householdId) continue;
    if (l.quantity <= 0 || l.unitPrice > liquid) continue;
    // Only trade with reachable local sellers or members of same/organically-discovered clans
    const seller = ctx.inhabitants.find((a) => a.id === l.sellerAgentId && a.alive);
    if (!seller) continue;
    const distToSeller = Math.hypot(seller.x - agent.x, seller.z - agent.z);
    const sameClan = Boolean(agent.clanId && seller.clanId === agent.clanId);
    const discoveredClan = Boolean(
      buyerClan && seller.clanId && buyerClan.discoveredClanIds?.includes(seller.clanId)
    );
    if (distToSeller > 56 && !sameClan && !discoveredClan) continue;
    if (
      (needFood && isEdibleMaterial(l.materialId)) ||
      (needWood && l.materialId === MaterialId.WOOD) ||
      (needStone && l.materialId === MaterialId.RAW_STONE) ||
      (needSeeds && l.materialId === MaterialId.SEEDS)
    ) {
      return l;
    }
  }
  return null;
}

function findSurplusToList(agent: Inhabitant, hh?: { inventory: Inhabitant['inventory'] }) {
  const candidates: MaterialId[] = [
    MaterialId.WOOD,
    MaterialId.RAW_STONE,
    MaterialId.BERRIES,
    MaterialId.HARVESTED_CROP,
    MaterialId.SEEDS,
    MaterialId.CLAY,
  ];
  for (const mat of candidates) {
    const total = getItemCount(agent.inventory, mat) + (hh ? getItemCount(hh.inventory, mat) : 0);
    const keepThreshold = isEdibleMaterial(mat) ? 5 : 4;
    if (total >= keepThreshold) {
      return { materialId: mat, qty: Math.min(3, total - (keepThreshold - 2)) };
    }
  }
  return null;
}

function broadcastObservationalLearning(actor: Inhabitant, harvestedMat: MaterialId, ctx: AIContext): void {
  for (const peer of ctx.inhabitants) {
    if (peer.id === actor.id || !peer.alive) continue;
    const d = Math.hypot(peer.x - actor.x, peer.z - actor.z);
    if (d < 9) {
      if (harvestedMat === MaterialId.WOOD) {
        peer.skills.woodcutting = Number(Math.min(5, peer.skills.woodcutting + 0.012).toFixed(3));
      } else if (harvestedMat === MaterialId.BERRY_BUSH || harvestedMat === MaterialId.WILD_PLANT) {
        peer.skills.foraging = Number(Math.min(5, peer.skills.foraging + 0.012).toFixed(3));
      } else {
        peer.skills.mining = Number(Math.min(5, peer.skills.mining + 0.012).toFixed(3));
      }
    }
  }
}

function findBestCollectibleBundle(
  agent: Inhabitant,
  ctx: AIContext,
  maxDist: number
): DynamicObject | null {
  const { world, tick } = ctx;
  const freeMass = Math.max(0, agent.inventory.maxCapacityKg - getInventoryMassKg(agent.inventory));
  if (freeMass < 0.25) return null;

  let best: DynamicObject | null = null;
  let bestScore = -Infinity;

  const candidates = ctx.spatialIndex
    ? ctx.spatialIndex.queryNearbyBundles(agent.x, agent.z, maxDist)
    : world.dynamicObjects;

  for (const obj of candidates) {
    if (!world.isDynamicObjectAvailableFor(obj, agent.id, tick)) continue;
    if (obj.ageSec < 0.25) continue;
    if (!obj.grounded && Math.abs(obj.vy) > 0.25) continue;
    // Only haul meaningful forestry & resource bundles
    if (
      obj.materialId !== MaterialId.WOOD &&
      obj.materialId !== MaterialId.BRANCHES &&
      obj.materialId !== MaterialId.FIREWOOD &&
      obj.materialId !== MaterialId.SEEDS &&
      obj.materialId !== MaterialId.LEAVES &&
      obj.materialId !== MaterialId.RAW_STONE
    ) {
      continue;
    }

    const unitMass = computeItemMassKg(obj.materialId, 1);
    if (unitMass > freeMass) continue;

    // Respect clan ownership when clearly attributed to another distant clan
    if (obj.originClanId && agent.clanId && obj.originClanId !== agent.clanId) continue;

    if (Math.abs(obj.y - agent.y) > 5.0) continue;
    const d = Math.hypot(obj.x - agent.x, obj.z - agent.z);
    if (d > maxDist) continue;
    if (isTargetBlacklisted(agent, Math.floor(obj.x), Math.floor(obj.y), Math.floor(obj.z), tick)) {
      continue;
    }

    const matPriority =
      obj.materialId === MaterialId.WOOD
        ? 40
        : obj.materialId === MaterialId.FIREWOOD
        ? 34
        : obj.materialId === MaterialId.BRANCHES
        ? 26
        : obj.materialId === MaterialId.SEEDS
        ? 24
        : obj.materialId === MaterialId.RAW_STONE
        ? 22
        : 12; // LEAVES

    const score = matPriority + Math.min(12, obj.quantity * 1.5) - d * 1.35;
    if (score > bestScore) {
      bestScore = score;
      best = obj;
    }
  }

  return best;
}

function findSafeBundleApproachCell(
  world: VoxelWorld,
  bundle: DynamicObject,
  agent: Inhabitant
): Vec3i | null {
  const bx = Math.floor(bundle.x);
  const bz = Math.floor(bundle.z);
  const by = world.getSafeGroundY(bx, bz);

  // Check bundle cell itself and adjacent safe dry ground cells (preferring closest to worker)
  const offsets: Array<[number, number]> = [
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

  let best: Vec3i | null = null;
  let bestScore = Infinity;
  for (const [ox, oz] of offsets) {
    const nx = bx + ox;
    const nz = bz + oz;
    const sy = world.getSafeGroundY(nx, nz);
    if (Math.abs(sy - by) > 1) continue;
    if (!world.isSafeGroundStandable(nx, sy, nz)) continue;
    // Guarantee the chosen approach cell center is strictly within pickup reach of the actual bundle
    const distCellToBundle = Math.hypot(nx + 0.5 - bundle.x, nz + 0.5 - bundle.z);
    if (distCellToBundle > 1.85 || Math.abs(sy - bundle.y) > 1.65) continue;
    const dAgent = Math.hypot(nx + 0.5 - agent.x, nz + 0.5 - agent.z);
    // Prefer direct/orthogonal cells right next to the bundle so workers never stop short
    const score = dAgent + distCellToBundle * 0.75;
    if (score < bestScore) {
      bestScore = score;
      best = { x: nx, y: sy, z: nz };
    }
  }
  return best;
}

export function applyCharacterGravityAndCollision(
  agent: Inhabitant,
  world: VoxelWorld,
  dt: number,
  onNavRecoveryEvent?: AIContext['onNavRecoveryEvent']
): void {
  const totalDt = Math.min(0.3, Math.max(0.001, dt));
  const substeps = Math.max(1, Math.min(6, Math.ceil(totalDt / 0.05)));
  const subDt = totalDt / substeps;
  for (let s = 0; s < substeps; s++) {
    applyCharacterGravityAndCollisionSubstep(agent, world, subDt, onNavRecoveryEvent);
  }
}

function applyCharacterGravityAndCollisionSubstep(
  agent: Inhabitant,
  world: VoxelWorld,
  dt: number,
  onNavRecoveryEvent?: AIContext['onNavRecoveryEvent']
): void {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const GRAVITY = -18.0;
  const TERMINAL_VEL = -24.0;
  const bioDims = getPhysicalDimensionsForSize(
    agent.biologicalDevelopment?.sizeMultiplier ?? 1.0,
    agent.genetics?.staturePotentialM ?? 1.7
  );
  const radius = Math.min(1.4, Math.max(0.24, bioDims.radiusM));

  const curIX = Math.floor(agent.x);
  const curIZ = Math.floor(agent.z);
  const curIY = Math.floor(agent.y + 0.05);

  // Canopy / living-tree-top support guard: if an inhabitant is ever perched atop LEAVES or a
  // living tree trunk (e.g. from a legacy save or chunk boundary), recover safely onto adjacent ground
  // without routine long-range teleportation.
  const supportBelowY = Math.floor(agent.y - 0.08);
  const supportBelowMat = world.getVoxel(curIX, supportBelowY, curIZ);
  const onCanopyOrLivingTrunk =
    supportBelowMat === MaterialId.LEAVES ||
    (supportBelowMat === MaterialId.WOOD && world.isLivingTreeWood(curIX, supportBelowY, curIZ));

  if (onCanopyOrLivingTrunk) {
    onNavRecoveryEvent?.('canopy_support');
    if (supportBelowMat === MaterialId.WOOD) {
      // Nudge 1 voxel laterally off the living trunk top so gravity lands them on adjacent ground
      const slideDirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [ox, oz] of slideDirs) {
        const sy = world.getSafeGroundY(curIX + ox, curIZ + oz);
        if (world.isSafeGroundStandable(curIX + ox, sy, curIZ + oz)) {
          agent.x = curIX + ox + 0.5;
          agent.z = curIZ + oz + 0.5;
          agent.grounded = false;
          onNavRecoveryEvent?.('safe_local_recovery');
          break;
        }
      }
    } else {
      // Standing over canopy LEAVES: let gravity drop them smoothly onto solid ground below
      agent.grounded = false;
    }
  }

  // Anti-stuck / penetration recovery: if embedded in a solid walkable block (NEVER LEAVES),
  // lift cleanly to the nearest standable open voxel above (forbidding LEAVES and living trunks).
  const curFeetMat = world.getVoxel(curIX, curIY, curIZ);
  if (isWalkableSupportMaterial(curFeetMat)) {
    let lifted = false;
    for (let dy = 1; dy <= 3; dy++) {
      if (world.isStandable(curIX, curIY + dy, curIZ)) {
        agent.y = curIY + dy;
        agent.vy = 0;
        agent.grounded = true;
        lifted = true;
        break;
      }
    }
    if (!lifted) {
      // Embedded inside a tall living tree trunk: step 1 voxel laterally to safe ground
      const slideDirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [ox, oz] of slideDirs) {
        const sy = world.getSafeGroundY(curIX + ox, curIZ + oz);
        if (Math.abs(sy - curIY) <= 2 && world.isSafeGroundStandable(curIX + ox, sy, curIZ + oz)) {
          agent.x = curIX + ox + 0.5;
          agent.y = sy;
          agent.z = curIZ + oz + 0.5;
          agent.vy = 0;
          agent.grounded = true;
          onNavRecoveryEvent?.('safe_local_recovery');
          break;
        }
      }
    }
  }

  // Material-driven surface traction scales horizontal movement speed subtly
  const groundMat = world.getVoxel(curIX, Math.floor(agent.y - 0.1), curIZ);
  const surfaceFriction = getMaterialFriction(groundMat);
  const tractionFactor = agent.grounded ? 0.82 + surfaceFriction * 0.25 : 0.92;

  const footY = Math.floor(agent.y + 0.05);
  const headY = Math.floor(agent.y + 1.4);

  const atFeetMat = world.getVoxel(curIX, footY, curIZ);
  const atHeadMat = world.getVoxel(curIX, headY, curIZ);
  const onLadder = isClimbableMaterial(atFeetMat) || isClimbableMaterial(atHeadMat);
  const alreadyInWater = isFluidMaterial(atFeetMat);

  // 4-corner footprint collision check (walkable solid blocks block; foliage does not wedge workers)
  const checkFootprintBlocked = (cx: number, cz: number, testFootY: number): boolean => {
    const testHeadY = testFootY + 1;
    const corners: Array<[number, number]> = [
      [cx - radius, cz - radius],
      [cx + radius, cz - radius],
      [cx - radius, cz + radius],
      [cx + radius, cz + radius],
    ];
    for (const [tx, tz] of corners) {
      const ix = Math.floor(tx);
      const iz = Math.floor(tz);
      const fMat = world.getVoxel(ix, testFootY, iz);
      const hMat = world.getVoxel(ix, testHeadY, iz);
      if (isWalkableSupportMaterial(fMat) || isWalkableSupportMaterial(hMat)) {
        return true;
      }
      if (!alreadyInWater) {
        const belowTarget = world.getVoxel(ix, testFootY - 1, iz);
        if (isFluidMaterial(fMat) || (isFluidMaterial(belowTarget) && !isWalkableSupportMaterial(belowTarget))) {
          return true;
        }
      }
    }
    return false;
  };

  const footprintHasForbiddenStep = (cx: number, cz: number, stepBlockY: number): boolean => {
    const corners: Array<[number, number]> = [
      [cx - radius, cz - radius],
      [cx + radius, cz - radius],
      [cx - radius, cz + radius],
      [cx + radius, cz + radius],
    ];
    for (const [tx, tz] of corners) {
      const ix = Math.floor(tx);
      const iz = Math.floor(tz);
      const m = world.getVoxel(ix, stepBlockY, iz);
      if (m === MaterialId.LEAVES || (m === MaterialId.WOOD && world.isLivingTreeWood(ix, stepBlockY, iz))) {
        return true;
      }
    }
    return false;
  };

  // Wall-overlap depenetration: if stepping off a ledge or placing a block caused an agent's
  // +-0.28m bounding corner to overlap an adjacent solid wall while their center voxel is standable,
  // smoothly push them out of the overlapping wall face so they never get glued in place.
  // Skip pushing away from a walkable 1-block step-up that the agent can cleanly climb.
  if (checkFootprintBlocked(agent.x, agent.z, footY) && world.isStandable(curIX, footY, curIZ)) {
    const isHardWall = (bx: number, bz: number): boolean => {
      const fm = world.getVoxel(bx, footY, bz);
      const hm = world.getVoxel(bx, footY + 1, bz);
      const h2 = world.getVoxel(bx, footY + 2, bz);
      // Tall wall (blocks at head height) or unsteppable ledge (headroom blocked above step)
      if (isWalkableSupportMaterial(hm)) return true;
      if (isWalkableSupportMaterial(fm) && isWalkableSupportMaterial(h2)) return true;
      // Forbidden step (living tree trunk)
      if (fm === MaterialId.WOOD && world.isLivingTreeWood(bx, footY, bz)) return true;
      if (!alreadyInWater) {
        const bm = world.getVoxel(bx, footY - 1, bz);
        if (isFluidMaterial(fm) || (isFluidMaterial(bm) && !isWalkableSupportMaterial(bm))) return true;
      }
      return false;
    };
    const safeMinX = curIX + radius + 0.02;
    const safeMaxX = curIX + 1 - radius - 0.02;
    const safeMinZ = curIZ + radius + 0.02;
    const safeMaxZ = curIZ + 1 - radius - 0.02;
    if (isHardWall(curIX - 1, curIZ) && agent.x < safeMinX) agent.x = safeMinX;
    if (isHardWall(curIX + 1, curIZ) && agent.x > safeMaxX) agent.x = safeMaxX;
    if (isHardWall(curIX, curIZ - 1) && agent.z < safeMinZ) agent.z = safeMinZ;
    if (isHardWall(curIX, curIZ + 1) && agent.z > safeMaxZ) agent.z = safeMaxZ;
    // Handle diagonal corner overlap against a hard wall/pillar (when not moving onto a walkable 1-block step)
    if (checkFootprintBlocked(agent.x, agent.z, footY) && checkFootprintBlocked(agent.x, agent.z, footY + 1)) {
      agent.x = Math.max(safeMinX, Math.min(safeMaxX, agent.x));
      agent.z = Math.max(safeMinZ, Math.min(safeMaxZ, agent.z));
    }
  }

  const nextX = agent.x + agent.vx * tractionFactor * clampedDt;
  const nextZ = agent.z + agent.vz * tractionFactor * clampedDt;

  const canAutoStep = agent.grounded || (agent.vy >= -2.0 && agent.y - footY <= 0.95);

  if (!checkFootprintBlocked(nextX, agent.z, footY)) {
    agent.x = nextX;
  } else {
    // Try smooth 1-block auto-step onto terrain/stairs (forbids stepping onto LEAVES or living tree trunks!)
    const headAboveCurrentClear = !isWalkableSupportMaterial(world.getVoxel(curIX, footY + 2, curIZ));
    if (
      canAutoStep &&
      headAboveCurrentClear &&
      !footprintHasForbiddenStep(nextX, agent.z, footY) &&
      !checkFootprintBlocked(nextX, agent.z, footY + 1)
    ) {
      agent.y = footY + 1;
      agent.vy = 0;
      agent.grounded = true;
      agent.x = nextX;
    } else {
      agent.vx = 0;
    }
  }

  const refreshedFootY = Math.floor(agent.y + 0.05);
  const refreshedIX = Math.floor(agent.x);
  const canAutoStepZ = agent.grounded || (agent.vy >= -2.0 && agent.y - refreshedFootY <= 0.95);
  if (!checkFootprintBlocked(agent.x, nextZ, refreshedFootY)) {
    agent.z = nextZ;
  } else {
    const headAboveCurrentClear = !isWalkableSupportMaterial(world.getVoxel(refreshedIX, refreshedFootY + 2, curIZ));
    if (
      canAutoStepZ &&
      headAboveCurrentClear &&
      !footprintHasForbiddenStep(agent.x, nextZ, refreshedFootY) &&
      !checkFootprintBlocked(agent.x, nextZ, refreshedFootY + 1)
    ) {
      agent.y = refreshedFootY + 1;
      agent.vy = 0;
      agent.grounded = true;
      agent.z = nextZ;
    } else {
      agent.vz = 0;
    }
  }

  // Ladder climbing physics: damp gravity and smoothly climb toward target waypoint elevation
  if (onLadder) {
    const nextWp = agent.path[0];
    if (nextWp) {
      const dyWp = nextWp.y - agent.y;
      if (Math.abs(dyWp) > 0.08) {
        agent.vy = Math.sign(dyWp) * 2.4;
        agent.y += agent.vy * clampedDt;
      } else {
        agent.vy = 0;
      }
    } else {
      agent.vy = 0;
    }
    agent.grounded = true;
    return;
  }

  // Vertical gravity & footprint-aware ground support (explicitly ignores LEAVES & living tree trunks)
  agent.vy = Math.max(TERMINAL_VEL, agent.vy + GRAVITY * clampedDt);
  const nextY = agent.y + agent.vy * clampedDt;
  const maxSupportCheckY = Math.floor(agent.y + 0.15);
  let supportY = world.getHighestSolidY(agent.x, agent.z, Math.floor(agent.y + 1.2));
  const footRadius = radius * 0.85;
  const supportPoints: Array<[number, number]> = [
    [agent.x - footRadius, agent.z - footRadius],
    [agent.x + footRadius, agent.z - footRadius],
    [agent.x - footRadius, agent.z + footRadius],
    [agent.x + footRadius, agent.z + footRadius],
  ];
  for (const [sx, sz] of supportPoints) {
    const cy = world.getHighestSolidY(sx, sz, maxSupportCheckY);
    if (cy > supportY && cy <= agent.y + 0.05) {
      const six = Math.floor(sx);
      const siz = Math.floor(sz);
      const supMat = world.getVoxel(six, cy - 1, siz);
      if (supMat !== MaterialId.LEAVES && !(supMat === MaterialId.WOOD && world.isLivingTreeWood(six, cy - 1, siz))) {
        supportY = cy;
      }
    }
  }

  if (nextY <= supportY) {
    const fallSpeed = Math.abs(agent.vy);
    // Physical fall damage from high drops (softened if falling through canopy recovery)
    if (fallSpeed > 11.5 && !onCanopyOrLivingTrunk) {
      agent.health = Math.max(0, agent.health - (fallSpeed - 11.5) * 4.5);
    }
    agent.y = supportY;
    agent.vy = 0;
    agent.grounded = true;
  } else {
    agent.y = nextY;
    agent.grounded = false;
  }
}

function findNextBuildableShelterBlock(shelter: ShelterBlueprint, world: VoxelWorld) {
  for (const b of shelter.blocks) {
    if (b.built) continue;
    if (world.getVoxel(b.x, b.y, b.z) === b.materialId) {
      b.built = true;
      continue;
    }
    return b;
  }
  return null;
}

function findNearbyPeer(agent: Inhabitant, ctx: AIContext, radius: number): Inhabitant | null {
  const candidates = ctx.spatialIndex
    ? ctx.spatialIndex.queryNearbyAgents(agent.x, agent.z, radius)
    : ctx.inhabitants;
  for (const other of candidates) {
    if (other.id === agent.id || !other.alive) continue;
    const d = Math.hypot(other.x - agent.x, other.z - agent.z);
    if (d <= radius) return other;
  }
  return null;
}

function findNearestDryGround(world: VoxelWorld, cx: number, cz: number): Vec3i | null {
  for (let r = 1; r <= 8; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const wx = cx + dx;
        const wz = cz + dz;
        const sy = world.getSurfaceY(wx, wz);
        if (world.isStandable(wx, sy, wz)) {
          return { x: wx, y: sy, z: wz };
        }
      }
    }
  }
  return null;
}

function pickExplorationPoint(
  agent: Inhabitant,
  world: VoxelWorld,
  tick: number,
  ctx?: AIContext
): Vec3i {
  const idCode = agent.id.charCodeAt(agent.id.length - 1) || 7;
  const angle = ((tick * 0.37 + idCode * 1.9) % (Math.PI * 2));
  // Bolder/curious scouts occasionally venture further out, enabling organic First Contact
  const isScoutStep = agent.personality.boldness > 0.7 && tick % 7 === 0;
  const dist = isScoutStep ? 16 + (tick % 12) : 8 + (tick % 10);
  const wx = Math.round(agent.x + Math.cos(angle) * dist);
  const wz = Math.round(agent.z + Math.sin(angle) * dist);

  // Anchor exploration leash around the inhabitant's own homeland/clan center (NOT hardcoded world 0,0!)
  const clan = agent.clanId && ctx?.society ? ctx.society.getClan(agent.clanId) : undefined;
  const stockpile = ctx ? getPrimaryStockpile(ctx, agent) : null;
  const anchorX = clan ? clan.territoryCenter.x : stockpile ? stockpile.position.x : 0;
  const anchorZ = clan ? clan.territoryCenter.z : stockpile ? stockpile.position.z : 0;
  const maxRadius = isScoutStep ? 68 : 44;

  const clampedX = Math.max(Math.round(anchorX - maxRadius), Math.min(Math.round(anchorX + maxRadius), wx));
  const clampedZ = Math.max(Math.round(anchorZ - maxRadius), Math.min(Math.round(anchorZ + maxRadius), wz));
  const sy = world.getSurfaceY(clampedX, clampedZ);
  return { x: clampedX, y: sy, z: clampedZ };
}
