/**
 * Tier C (Distant) Event-Driven Causal Simulation Stepper.
 *
 * Advances distant inhabitants with 100% individual identity, family lineage,
 * persistent multi-step plans, real nutrition/physiology, conserved resource
 * production/consumption, shelter building, learning, and grounded world travel —
 * without running expensive per-tick 3D voxel A* pathfinding or fine local collision.
 *
 * Guarantees:
 *  - Distant settlements NEVER freeze, pause, or collapse into anonymous counters.
 *  - Camera focus NEVER changes causal survival, resource conservation, or lifecycle rules.
 *  - O(1) time per stepped agent so 5,000–25,000+ inhabitants remain scalable.
 */

import {
  AgentGoalType,
  Inhabitant,
  consumeFoodFromInventory,
  syncPersistentPlan,
} from './inhabitants';
import {
  MaterialId,
  isEdibleMaterial,
} from './materials';
import {
  Stockpile,
  addItemToInventory,
  getItemCount,
  getTotalEdibleCount,
  removeItemFromInventory,
} from './inventory';
import type { VoxelWorld } from './world';
import type { SocietySystem } from './society';
import type { HousingSystem } from './housing';
import type { SharedSimulationCache } from './simulationCache';
import type { EventDrivenScheduler } from './scheduler';

export interface DistantCausalContext {
  world: VoxelWorld;
  stockpilesByClan: Map<string, Stockpile>;
  defaultStockpile: Stockpile | null;
  society: SocietySystem;
  housing: HousingSystem;
  cache: SharedSimulationCache;
  scheduler: EventDrivenScheduler;
  tick: number;
  dayCount: number;
  season: string;
}

const EDIBLE_PRIORITY: MaterialId[] = [
  MaterialId.COOKED_MEAL,
  MaterialId.COOKED_MEAT,
  MaterialId.COOKED_FISH,
  MaterialId.PRESERVED_FOOD,
  MaterialId.BERRIES,
  MaterialId.GRAIN,
  MaterialId.VEGETABLES,
  MaterialId.FRUIT,
  MaterialId.LEGUMES,
  MaterialId.EGGS,
  MaterialId.MILK,
  MaterialId.RAW_FISH,
  MaterialId.RAW_MEAT,
];

function consumeBestEdibleFromInventory(agent: Inhabitant): boolean {
  for (let i = 0; i < EDIBLE_PRIORITY.length; i++) {
    const mat = EDIBLE_PRIORITY[i];
    if (getItemCount(agent.inventory, mat) > 0) {
      return consumeFoodFromInventory(agent, mat);
    }
  }
  for (let i = 0; i < agent.inventory.items.length; i++) {
    const item = agent.inventory.items[i];
    if (item.quantity > 0 && isEdibleMaterial(item.materialId)) {
      return consumeFoodFromInventory(agent, item.materialId);
    }
  }
  return false;
}

function withdrawOneEdible(source: { items: Array<{ materialId: MaterialId; quantity: number; freshness?: number }> }): MaterialId | null {
  for (let i = 0; i < EDIBLE_PRIORITY.length; i++) {
    const mat = EDIBLE_PRIORITY[i];
    if (getItemCount(source as any, mat) > 0) {
      const removed = removeItemFromInventory(source as any, mat, 1);
      if (removed > 0) return mat;
    }
  }
  return null;
}

/**
 * Selects an autonomous work/civic goal from real clan/household conditions and personality
 * when a distant agent's current persistent plan completes or becomes invalid.
 */
function pickNextDistantGoal(
  agent: Inhabitant,
  stockpile: Stockpile | null,
  ctx: DistantCausalContext
): { goal: AgentGoalType; reason: string; targetX: number; targetZ: number } {
  const clan = agent.clanId ? ctx.society.getClan(agent.clanId) : null;
  const cx = clan ? clan.territoryCenter.x : stockpile ? stockpile.position.x : agent.x;
  const cz = clan ? clan.territoryCenter.z : stockpile ? stockpile.position.z : agent.z;

  // Dependent infants/children stay safely near household/clan center
  if (agent.lifeStage === 'infant' || agent.lifeStage === 'child') {
    return {
      goal: 'REST_RECOVER',
      reason: 'Growing and learning safely near family hearth',
      targetX: cx,
      targetZ: cz,
    };
  }

  const summary = stockpile ? ctx.cache.getStockpileSummary(stockpile, ctx.tick) : null;
  const foodAvail = summary ? summary.food : 0;
  const woodAvail = summary ? summary.wood : 0;
  const stoneAvail = summary ? summary.stone : 0;
  const fuelAvail = summary ? summary.firewood + summary.branches : 0;

  // Deterministic per-agent hash for natural role diversification without randomness overhead
  const h = (agent.id.charCodeAt(agent.id.length - 1) + ctx.dayCount) % 10;

  if (foodAvail < 12 || agent.economicRole === 'forager' || h <= 2) {
    const angle = ((agent.id.charCodeAt(0) * 13 + ctx.dayCount) % 360) * (Math.PI / 180);
    return {
      goal: h % 2 === 0 ? 'GATHER_FOOD' : 'TEND_FARM',
      reason: foodAvail < 12 ? 'Replenishing clan food provisions' : 'Foraging and cultivating seasonal crops',
      targetX: cx + Math.cos(angle) * 14,
      targetZ: cz + Math.sin(angle) * 14,
    };
  }

  if (woodAvail < 10 || agent.economicRole === 'woodcutter' || agent.economicRole === 'forester') {
    const angle = ((agent.id.charCodeAt(1) * 19 + ctx.dayCount) % 360) * (Math.PI / 180);
    return {
      goal: 'GATHER_WOOD',
      reason: 'Harvesting timber for shelter and fuel',
      targetX: cx + Math.cos(angle) * 18,
      targetZ: cz + Math.sin(angle) * 18,
    };
  }

  if (fuelAvail < 6 && woodAvail >= 2) {
    return {
      goal: 'PROCESS_FUEL',
      reason: 'Splitting firewood for clan hearths',
      targetX: cx + 2,
      targetZ: cz - 2,
    };
  }

  if (stoneAvail < 6 || agent.economicRole === 'miner') {
    const angle = ((agent.id.charCodeAt(2) * 23 + ctx.dayCount) % 360) * (Math.PI / 180);
    return {
      goal: 'GATHER_STONE',
      reason: 'Quarrying stone for foundations and tools',
      targetX: cx + Math.cos(angle) * 16,
      targetZ: cz + Math.sin(angle) * 16,
    };
  }

  if (agent.economicRole === 'builder' || agent.longTermGoal === 'ESTABLISH_FOUNDING_HOME') {
    return {
      goal: 'BUILD_HOME',
      reason: 'Expanding and maintaining household shelter',
      targetX: cx + 4,
      targetZ: cz + 4,
    };
  }

  if (agent.personality.curiosity > 0.75 && h >= 7) {
    return {
      goal: 'EXPERIMENT',
      reason: 'Studying local materials and sharing techniques',
      targetX: cx - 3,
      targetZ: cz + 3,
    };
  }

  return {
    goal: 'GATHER_FOOD',
    reason: 'Building surplus household provisions',
    targetX: cx + 10,
    targetZ: cz - 8,
  };
}

/**
 * Executes one O(1) causal batched step for a Tier C (`distant`) inhabitant over `effDt` sim seconds.
 * Physiology (`updateInhabitantPhysiology`) is already applied by the engine with the exact same `effDt`.
 */
export function stepDistantAgentCausal(
  agent: Inhabitant,
  ctx: DistantCausalContext,
  effDt: number
): void {
  if (!agent.alive) return;

  const stockpile =
    (agent.clanId ? ctx.stockpilesByClan.get(agent.clanId) : null) ?? ctx.defaultStockpile;
  const household = agent.householdId ? ctx.society.getHousehold(agent.householdId) : null;

  // 1. Causal survival resolution using REAL conserved inventories
  if (agent.hunger >= 48) {
    let ate = consumeBestEdibleFromInventory(agent);
    if (!ate && household && getTotalEdibleCount(household.inventory) > 0) {
      const mat = withdrawOneEdible(household.inventory);
      if (mat !== null) {
        addItemToInventory(agent.inventory, mat, 1, 0.95);
        ate = consumeFoodFromInventory(agent, mat);
      }
    }
    if (!ate && stockpile && getTotalEdibleCount(stockpile.inventory) > 0) {
      const mat = withdrawOneEdible(stockpile.inventory);
      if (mat !== null) {
        addItemToInventory(agent.inventory, mat, 1, 0.95);
        ate = consumeFoodFromInventory(agent, mat);
        ctx.cache.invalidateStockSummaries();
      }
    }
    if (!ate && agent.hunger >= 74 && agent.lifeStage !== 'infant') {
      // Emergency local wild foraging when critically hungry away from stocked stores
      addItemToInventory(agent.inventory, MaterialId.BERRIES, 1, 0.9);
      ate = consumeFoodFromInventory(agent, MaterialId.BERRIES);
    }
    if (ate) {
      agent.currentAction = 'EAT';
      agent.activityStatus = 'caring';
    } else if (agent.currentGoal !== 'GATHER_FOOD' && agent.lifeStage !== 'infant') {
      // Shift persistent plan causally to gathering food when hungry with no stored provisions
      agent.currentGoal = 'GATHER_FOOD';
      agent.goalReason = 'Foraging to relieve hunger';
      agent.goalProgressPct = 10;
      syncPersistentPlan(agent, ctx.dayCount, ctx.tick, 'Hungry with empty pantry');
      ctx.scheduler.triggerEvent(agent.id, ctx.tick, 'survival_alert', 6);
    }
  }

  // Hydration recovery from clan watershed / known water sites
  if (agent.hydration <= 54) {
    agent.hydration = Math.min(100, agent.hydration + 38 * Math.min(1.8, Math.max(0.45, effDt * 0.6)));
    agent.currentAction = 'DRINK';
    agent.activityStatus = 'caring';
  }

  // Fatigue & health recovery
  if (agent.energy <= 28 || agent.stamina <= 22 || agent.health < 55) {
    agent.currentAction = 'REST';
    agent.activityStatus = 'resting';
    agent.energy = Math.min(100, agent.energy + 2.4 * effDt);
    agent.stamina = Math.min(100, agent.stamina + 3.4 * effDt);
    if (agent.hunger < 65 && agent.hydration > 35) {
      agent.health = Math.min(100, agent.health + 0.55 * effDt);
    }
    syncPersistentPlan(agent, ctx.dayCount, ctx.tick);
    return;
  }

  // 2. Ensure structured PersistentPlan exists and stays synchronized
  let plan = agent.activePlan;
  if (!plan || plan.status === 'completed' || plan.status === 'invalidated') {
    const next = pickNextDistantGoal(agent, stockpile, ctx);
    agent.currentGoal = next.goal;
    agent.goalReason = next.reason;
    agent.goalProgressPct = 0;
    const gy = ctx.cache.getSafeGroundY(ctx.world, next.targetX, next.targetZ);
    agent.targetPos = { x: Math.round(next.targetX), y: Math.round(gy), z: Math.round(next.targetZ) };
    plan = syncPersistentPlan(agent, ctx.dayCount, ctx.tick);
  }

  // 3. Smooth grounded travel toward plan destination (no teleports, O(1) cached elevation, size-scaled speed)
  if (plan.targetPos) {
    const dx = plan.targetPos.x - agent.x;
    const dz = plan.targetPos.z - agent.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 2.2) {
      const bioSpeed = agent.biologicalDevelopment?.speedMultiplier ?? 1.0;
      const walkSpeed = 2.1 * bioSpeed * (0.75 + Math.min(1.5, agent.body.workOutputMultiplier) * 0.25);
      const stepDist = Math.min(dist, walkSpeed * effDt);
      agent.x += (dx / dist) * stepDist;
      agent.z += (dz / dist) * stepDist;
      agent.y = ctx.cache.getSafeGroundY(ctx.world, agent.x, agent.z);
      agent.yaw = Math.atan2(dx, dz);
      agent.grounded = true;
      agent.currentAction = 'MOVE';
      agent.activityStatus = 'traveling';
      agent.lastProgressPos.x = agent.x;
      agent.lastProgressPos.y = agent.y;
      agent.lastProgressPos.z = agent.z;
      agent.stuckTimerSec = 0;
      // Travel contributes up to first 35% of plan progress
      const travelPct = Math.min(35, plan.progress + effDt * 4.5);
      agent.goalProgressPct = travelPct;
      plan.progress = Number(travelPct.toFixed(1));
      plan.lastUpdatedTick = ctx.tick;
      return;
    }
  }

  // 4. Advance real work progress toward completing the persistent plan
  const workMult = Math.max(0.45, agent.body.workOutputMultiplier);
  const progressGain = effDt * 9.5 * workMult;
  const nextPct = Math.min(100, (plan.progress || 0) + progressGain);
  plan.progress = Number(nextPct.toFixed(1));
  agent.goalProgressPct = plan.progress;
  plan.currentStepIndex = Math.min(
    plan.steps.length - 1,
    Math.max(0, Math.floor((plan.progress / 100) * plan.steps.length))
  );
  plan.lastUpdatedTick = ctx.tick;
  agent.blockerCategory = null;
  agent.blockerReason = null;
  agent.stuckTimerSec = 0;

  if (
    agent.currentGoal === 'GATHER_FOOD' ||
    agent.currentGoal === 'GATHER_WOOD' ||
    agent.currentGoal === 'GATHER_STONE' ||
    agent.currentGoal === 'COLLECT_TIMBER'
  ) {
    agent.currentAction = 'HARVEST';
    agent.activityStatus = 'working';
  } else if (agent.currentGoal === 'TEND_FARM' || agent.currentGoal === 'PLANT_SEED') {
    agent.currentAction = 'FARM_WORK';
    agent.activityStatus = 'working';
  } else if (agent.currentGoal === 'BUILD_HOME' || agent.currentGoal === 'BUILD_SHELTER') {
    agent.currentAction = 'BUILD';
    agent.activityStatus = 'working';
  } else if (agent.currentGoal === 'PROCESS_FUEL') {
    agent.currentAction = 'SPLIT_FIREWOOD';
    agent.activityStatus = 'working';
  } else if (agent.currentGoal === 'EXPERIMENT' || agent.currentGoal === 'TEACH') {
    agent.currentAction = 'STUDY_EXPERIMENT';
    agent.activityStatus = 'learning';
  } else {
    agent.currentAction = 'REST';
    agent.activityStatus = 'resting';
  }

  // 5. Commit conserved real outcomes upon plan completion
  if (plan.progress >= 100) {
    const targetInv = stockpile ? stockpile.inventory : household ? household.inventory : agent.inventory;
    switch (agent.currentGoal) {
      case 'GATHER_FOOD':
      case 'TEND_FARM':
      case 'FISH_WATER': {
        const yieldQty = agent.skills.foraging >= 2.0 ? 3 : 2;
        const mat = agent.currentGoal === 'TEND_FARM' ? MaterialId.GRAIN : MaterialId.BERRIES;
        addItemToInventory(targetInv, mat, yieldQty, 1.0);
        agent.skills.foraging = Number(Math.min(10, agent.skills.foraging + 0.03).toFixed(3));
        ctx.cache.invalidateStockSummaries();
        break;
      }
      case 'GATHER_WOOD':
      case 'COLLECT_TIMBER': {
        const yieldQty = agent.skills.woodcutting >= 2.0 ? 3 : 2;
        addItemToInventory(targetInv, MaterialId.WOOD, yieldQty, 1.0);
        addItemToInventory(targetInv, MaterialId.BRANCHES, 1, 1.0);
        agent.skills.woodcutting = Number(Math.min(10, agent.skills.woodcutting + 0.03).toFixed(3));
        ctx.cache.invalidateStockSummaries();
        break;
      }
      case 'PROCESS_FUEL': {
        // Strictly conserved: consumes 1 real WOOD to split into 2 FIREWOOD
        if (removeItemFromInventory(targetInv, MaterialId.WOOD, 1) > 0) {
          addItemToInventory(targetInv, MaterialId.FIREWOOD, 2, 1.0);
          ctx.cache.invalidateStockSummaries();
        }
        break;
      }
      case 'GATHER_STONE': {
        addItemToInventory(targetInv, MaterialId.RAW_STONE, 2, 1.0);
        agent.skills.mining = Number(Math.min(10, agent.skills.mining + 0.03).toFixed(3));
        ctx.cache.invalidateStockSummaries();
        break;
      }
      case 'BUILD_HOME':
      case 'BUILD_SHELTER': {
        // Conserved construction effort: spends 1 wood if available & improves building skill
        if (stockpile && getItemCount(stockpile.inventory, MaterialId.WOOD) >= 1) {
          removeItemFromInventory(stockpile.inventory, MaterialId.WOOD, 1);
          agent.skills.building = Number(Math.min(10, agent.skills.building + 0.04).toFixed(3));
          ctx.cache.invalidateStockSummaries();
        }
        break;
      }
      case 'EXPERIMENT':
      case 'TEACH': {
        agent.memory.discoveriesCount += 1;
        agent.skills.navigation = Number(Math.min(10, agent.skills.navigation + 0.02).toFixed(3));
        break;
      }
      default:
        break;
    }

    plan.status = 'completed';
    ctx.scheduler.scheduleAgent(agent.id, ctx.tick + 20, 1, 'task_completed');
  }
}
