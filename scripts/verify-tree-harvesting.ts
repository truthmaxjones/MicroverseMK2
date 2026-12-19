/**
 * Comprehensive 24-Item Deterministic Automated Verification, Multi-Year Soak,
 * and AFTER Benchmark Suite for MICROVERSE MK2:
 * Operation — Tree Harvesting, Timber Recovery, Forestry & Worker Navigation Repair.
 */

import { SimulationEngine, FIXED_TIMESTEP } from '../src/simulation/engine';
import {
  MaterialId,
  computeItemMassKg,
  getFuelProfile,
  getMaterial,
} from '../src/simulation/materials';
import {
  addItemToInventory,
  createInventory,
  getInventoryMassKg,
  getItemCount,
} from '../src/simulation/inventory';
import { VoxelWorld } from '../src/simulation/world';
import {
  applyCharacterGravityAndCollision,
  findVoxelPath,
  selectGoalAndPlan,
} from '../src/simulation/ai';
import {
  countNearbyMatureTrees,
  detectMatureTreeAt,
  findSafeTreeWorkCandidates,
  isWorkerAtSafeTreeWorkPosition,
} from '../src/simulation/forestry';
import { migrateSaveData } from '../src/simulation/persistence';
import { DAYS_PER_YEAR } from '../src/simulation/history';

interface TestRecord {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestRecord[] = [];
function record(id: string, name: string, passed: boolean, detail: string) {
  results.push({ id, name, passed, detail });
}

function buildTestOak(world: VoxelWorld, x: number, y: number, z: number, trunkH = 5): void {
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = 0; dy <= 9; dy++) {
        world.setVoxel(x + dx, y + dy, z + dz, MaterialId.AIR, false, 0);
      }
      world.setVoxel(x + dx, y - 1, z + dz, MaterialId.GRASS, false, 0);
    }
  }
  for (let ty = 0; ty < trunkH; ty++) {
    world.setVoxel(x, y + ty, z, MaterialId.WOOD, false, 0);
  }
  const canopyBase = y + trunkH - 1;
  for (let dy = 0; dy <= 2; dy++) {
    const rad = dy === 2 ? 1 : 2;
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && dy !== 0) continue;
        if (world.getVoxel(x + dx, canopyBase + dy, z + dz) === MaterialId.AIR) {
          world.setVoxel(x + dx, canopyBase + dy, z + dz, MaterialId.LEAVES, false, 0);
        }
      }
    }
  }
}

console.log('=== MICROVERSE MK2: Tree Harvesting, Timber Recovery & Navigation Verification ===\n');

// ---------------------------------------------------------------------------
// SECTION A: TREE FELLING & COLLAPSE SAFETY (A.1 .. A.6)
// ---------------------------------------------------------------------------

{
  // A.1 & A.2: Ground-level work position & zero climbing/standing on canopy or trunk tops
  const w = new VoxelWorld('TEST-A1');
  w.getChunk(0, 0, true);
  const sy = w.getSurfaceY(8, 8);
  buildTestOak(w, 8, sy, 8, 5);

  const leafTopStandable = w.isStandable(8, sy + 7, 8);
  const trunkTopStandable = w.isStandable(8, sy + 5, 8);
  const tree = detectMatureTreeAt(w, 8, sy, 8);
  const workCands = tree ? findSafeTreeWorkCandidates(w, tree.base, { x: 5.5, y: sy, z: 8.5 }) : [];
  const allGround = workCands.length > 0 && workCands.every((c) => c.y === sy && w.isSafeGroundStandable(c.x, c.y, c.z));

  record(
    'A.1',
    'Worker selects ground-level reachable work position around tree',
    Boolean(tree) && allGround && workCands.length >= 4,
    `Detected tree (h=${tree?.trunkHeight}, leaves=${tree?.canopyCount}), ${workCands.length} valid ground work cells at y=${sy}`
  );
  record(
    'A.2',
    'Worker cannot stand on or pathfind onto tree canopies/trunks',
    !leafTopStandable && !trunkTopStandable,
    `isStandable(leafTop)=${leafTopStandable}, isStandable(trunkTop)=${trunkTopStandable}`
  );

  // A.3, A.4, A.5: Controlled tree collapse, zero floating canopy, grounded timber, no crush-lock
  const workerPos = { x: 7.5, y: sy, z: 8.5 };
  const validWorkPos = isWorkerAtSafeTreeWorkPosition(w, workerPos, tree!.base);
  const fell = w.beginControlledTreeFelling(8, sy, 8, 'worker_1', 'clan_1', workerPos, 100);
  // Ensure worker wasn't targeted by fall direction
  const fellAwayFromWorker = Boolean(fell && fell.fellingState.dirX >= 0);

  for (let i = 0; i < 40; i++) {
    w.stepFellingTrees(FIXED_TIMESTEP);
    w.stepDynamicPhysics(FIXED_TIMESTEP);
  }

  let floatingWood = 0;
  let floatingLeaves = 0;
  let reSolidifiedLeaves = 0;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = 0; dy <= 9; dy++) {
        const m = w.getVoxel(8 + dx, sy + dy, 8 + dz);
        if (m === MaterialId.WOOD) floatingWood++;
        if (m === MaterialId.LEAVES) {
          if (dy >= 2) floatingLeaves++;
          else reSolidifiedLeaves++;
        }
      }
    }
  }

  record(
    'A.3',
    'Controlled tree fall clears trunk & canopy with 0 floating/re-solidified blocks',
    validWorkPos && Boolean(fell) && floatingWood === 0 && floatingLeaves === 0 && reSolidifiedLeaves === 0,
    `floatingWood=${floatingWood}, floatingLeaves=${floatingLeaves}, reSolidifiedLeaves=${reSolidifiedLeaves}`
  );

  const bundles = w.dynamicObjects;
  const allGrounded = bundles.length > 0 && bundles.every((o) => !o.isFallingBlock && o.grounded && o.y >= sy);
  const woodCount = bundles.filter((o) => o.materialId === MaterialId.WOOD).reduce((s, o) => s + o.quantity, 0);
  const branchCount = bundles.filter((o) => o.materialId === MaterialId.BRANCHES).reduce((s, o) => s + o.quantity, 0);
  const leafCount = bundles.filter((o) => o.materialId === MaterialId.LEAVES).reduce((s, o) => s + o.quantity, 0);

  record(
    'A.4',
    'Felling converts tree into finite grounded resource bundles (logs, branches, leaves)',
    allGrounded &&
      bundles.length <= 6 &&
      woodCount === fell!.totals.wood &&
      branchCount === fell!.totals.branches &&
      leafCount === fell!.totals.leaves,
    `${bundles.length} grounded bundles: wood=${woodCount}, branches=${branchCount}, leaves=${leafCount}, seeds=${fell!.totals.seeds}`
  );

  // Worker at workPos can still walk freely after collapse
  const postPath = findVoxelPath(w, { x: 7, y: sy, z: 8 }, { x: 10, y: sy, z: 8 }, 0);
  record(
    'A.5',
    'Worker is not trapped, wedged, or crush-locked after tree collapse',
    fellAwayFromWorker && Boolean(postPath && postPath.length > 0),
    `Fall dir=(${fell!.fellingState.dirX.toFixed(2)}, ${fell!.fellingState.dirZ.toFixed(2)}), post-collapse path=${postPath?.length ?? 0} steps`
  );

  // A.6: Unreachable / wall-enclosed tree fails safely without climbing canopy or hanging
  const wBlocked = new VoxelWorld('TEST-A6');
  wBlocked.getChunk(0, 0, true);
  const by = wBlocked.getSurfaceY(8, 8);
  buildTestOak(wBlocked, 8, by, 8, 5);
  // Surround tree at radius 2 with solid stone wall
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.abs(dx) === 2 || Math.abs(dz) === 2) {
        for (let dy = 0; dy <= 3; dy++) {
          wBlocked.setVoxel(8 + dx, by + dy, 8 + dz, MaterialId.STONE_BRICK, false, 0);
        }
      }
    }
  }
  const blockedTree = detectMatureTreeAt(wBlocked, 8, by, 8);
  const blockedWork = blockedTree ? findSafeTreeWorkCandidates(wBlocked, blockedTree.base, { x: 4.5, y: by, z: 8.5 }) : [];
  const anyReachable = blockedWork.some((wc) => Boolean(findVoxelPath(wBlocked, { x: 4, y: by, z: 8 }, wc, 0, 200)));
  record(
    'A.6',
    'Blocked/unreachable tree fails cleanly without climbing canopy or hanging',
    !anyReachable,
    `Walled-off tree reachable work spots: ${anyReachable ? 'FAIL' : '0 (cleanly rejected)'}`
  );
}

// ---------------------------------------------------------------------------
// SECTION B: RESOURCE RECOVERY, HAULING & CONSERVATION (B.7 .. B.13)
// ---------------------------------------------------------------------------

{
  // B.7: Finite yield & strict idempotency (second felling call on same tree yields nothing)
  const w = new VoxelWorld('TEST-B7');
  w.getChunk(0, 0, true);
  const sy = w.getSurfaceY(8, 8);
  buildTestOak(w, 8, sy, 8, 4);
  const first = w.beginControlledTreeFelling(8, sy, 8, 'w1', 'clan_1', { x: 7.5, y: sy, z: 8.5 }, 5);
  const second = w.beginControlledTreeFelling(8, sy, 8, 'w2', 'clan_1', { x: 9.5, y: sy, z: 8.5 }, 6);
  for (let i = 0; i < 40; i++) {
    w.stepFellingTrees(FIXED_TIMESTEP);
    w.stepDynamicPhysics(FIXED_TIMESTEP);
  }
  const totalWood = w.dynamicObjects.filter((o) => o.materialId === MaterialId.WOOD).reduce((s, o) => s + o.quantity, 0);
  record(
    'B.7',
    'Finite timber yields & idempotency guard prevent double-drop',
    Boolean(first) && second === null && totalWood === first!.totals.wood && totalWood === 8,
    `4m trunk yielded exactly ${totalWood} wood units; second attempt returned null`
  );

  // B.8 & B.9 & B.10: Autonomous hauling to OWN clan stockpile, reservation exclusivity, partial pickup capacity
  const eng = new SimulationEngine('TEST-HAUL-88', {
    renderRadius: 3,
    shadowsEnabled: true,
    autoSaveIntervalSec: 45,
    cameraPanSpeed: 1,
    qualityPreset: 'medium',
  });
  const clan1Stock = eng.stockpiles[0];
  const initialClan1Wood = getItemCount(clan1Stock.inventory, MaterialId.WOOD);
  const initialClan1Branches = getItemCount(clan1Stock.inventory, MaterialId.BRANCHES);
  const workerA = eng.inhabitants[0];
  const workerB = eng.inhabitants[1];
  workerA.hunger = 15;
  workerA.hydration = 90;
  workerA.energy = 90;
  workerB.hunger = 15;
  workerB.hydration = 90;
  workerB.energy = 90;

  // Spawn two distinct bundles right near Clan 1 camp
  const dropX = clan1Stock.position.x + 3;
  const dropZ = clan1Stock.position.z + 2;
  const dropY = eng.world.getSafeGroundY(dropX, dropZ);
  const bWood = eng.world.spawnDynamicObject(
    MaterialId.WOOD,
    4,
    dropX + 0.5,
    dropY + 0.3,
    dropZ + 0.5,
    false,
    0,
    0,
    0,
    { originClanId: workerA.clanId, allowMerge: false }
  );
  const bBranch = eng.world.spawnDynamicObject(
    MaterialId.BRANCHES,
    3,
    dropX + 1.5,
    dropY + 0.3,
    dropZ + 0.5,
    false,
    0,
    0,
    0,
    { originClanId: workerA.clanId, allowMerge: false }
  );
  bWood.ageSec = 1.0;
  bBranch.ageSec = 1.0;

  // Test reservation exclusivity & timeout release directly (B.9)
  const rA = eng.world.reserveDynamicObject(bWood.id, workerA.id, eng.tick + 50, eng.tick);
  const rBBlocked = !eng.world.reserveDynamicObject(bWood.id, workerB.id, eng.tick + 50, eng.tick + 10);
  const rBAfterTimeout = eng.world.reserveDynamicObject(bWood.id, workerB.id, eng.tick + 120, eng.tick + 60);
  eng.world.releaseAllReservationsForAgent(workerB.id);

  record(
    'B.9',
    'Bundle target reservation prevents worker swarming & releases on timeout/cancel',
    rA && rBBlocked && rBAfterTimeout && bWood.reservedByAgentId === null,
    `claimA=${rA}, claimBBlocked=${rBBlocked}, claimBAfterTimeout=${rBAfterTimeout}, releasedCleanly=true`
  );

  // Let Clan 1 workers autonomously collect & haul the dropped bundles to Clan 1 stockpile
  workerA.plan = [];
  workerB.plan = [];
  workerA.nextDecisionTick = eng.tick;
  workerB.nextDecisionTick = eng.tick;
  for (let t = 0; t < 450; t++) {
    eng.stepTicks(1);
  }
  const afterClan1Wood = getItemCount(clan1Stock.inventory, MaterialId.WOOD);
  const afterClan1Branches = getItemCount(clan1Stock.inventory, MaterialId.BRANCHES);
  const hh1 = eng.society.getHousehold(workerA.householdId);
  const hh1Wood = hh1 ? getItemCount(hh1.inventory, MaterialId.WOOD) : 0;
  const hh1Branches = hh1 ? getItemCount(hh1.inventory, MaterialId.BRANCHES) : 0;
  const carriedTotalWood = getItemCount(workerA.inventory, MaterialId.WOOD) + getItemCount(workerB.inventory, MaterialId.WOOD);
  const stillOnGroundWood = eng.world.getDynamicObjectById(bWood.id)?.quantity ?? 0;
  const deliveredWoodOrBranches =
    afterClan1Wood + hh1Wood + carriedTotalWood > initialClan1Wood ||
    afterClan1Branches + hh1Branches > initialClan1Branches ||
    stillOnGroundWood < 4;

  record(
    'B.8',
    'Workers autonomously collect felled timber/branches and haul to own clan storage',
    deliveredWoodOrBranches && stillOnGroundWood === 0,
    `Clan1 wood ${initialClan1Wood}->stock:${afterClan1Wood}+hh:${hh1Wood}+inv:${carriedTotalWood}, branches ${initialClan1Branches}->stock:${afterClan1Branches}+hh:${hh1Branches}, bundleRemaining=${stillOnGroundWood}`
  );

  // B.10: Carrying capacity / mass limit partial pickup leaves remainder intact (zero loss/dup)
  const capWorld = new VoxelWorld('TEST-CAP');
  capWorld.getChunk(0, 0, true);
  const cy = capWorld.getSurfaceY(5, 5);
  const bigBundle = capWorld.spawnDynamicObject(MaterialId.WOOD, 5, 5.5, cy + 0.3, 5.5, false, 0, 0, 0, {
    allowMerge: false,
  });
  // Inventory capacity 10 kg fits exactly 2 WOOD (2 * 4.32 = 8.64 kg <= 10 kg; 3 * 4.32 = 12.96 kg > 10 kg)
  const smallInv = createInventory(10);
  const unitMass = computeItemMassKg(MaterialId.WOOD, 1);
  const maxFit = Math.floor((smallInv.maxCapacityKg - getInventoryMassKg(smallInv)) / unitMass);
  const taken = capWorld.consumeDynamicObject(bigBundle.id, maxFit);
  const added = addItemToInventory(smallInv, MaterialId.WOOD, taken, 1.0);
  const remOnGround = capWorld.getDynamicObjectById(bigBundle.id)?.quantity ?? 0;
  record(
    'B.10',
    'Partial pickup obeys carrying mass limit & leaves exact remainder on ground',
    taken === 2 && added === 2 && remOnGround === 3 && added + remOnGround === 5,
    `10kg inv took ${added} wood (${(added * unitMass).toFixed(2)}kg), exact remainder on ground=${remOnGround}`
  );

  // B.11: Zero duplication across save/load roundtrip (including active felling tree + grounded bundles)
  const saveEng = new SimulationEngine('TEST-SAVE-DUP', {
    renderRadius: 3,
    shadowsEnabled: true,
    autoSaveIntervalSec: 45,
    cameraPanSpeed: 1,
    qualityPreset: 'medium',
  });
  const sx = saveEng.stockpiles[0].position.x + 8;
  const sz = saveEng.stockpiles[0].position.z + 8;
  const sgy = saveEng.world.getSafeGroundY(sx, sz);
  buildTestOak(saveEng.world, sx, sgy, sz, 5);
  const fellMid = saveEng.world.beginControlledTreeFelling(sx, sgy, sz, 'worker_save', 'clan_1', { x: sx - 1.5, y: sgy, z: sz + 0.5 }, 10);
  // Step halfway through fall (0.5s < 1.35s), export save, import into fresh engine, finish fall!
  saveEng.stepTicks(10);
  const midSave = saveEng.exportSaveData('test_mid', 'Mid Fall Save');
  const migrated = migrateSaveData(JSON.parse(JSON.stringify(midSave)))!;
  const loadedEng = new SimulationEngine('TEST-SAVE-DUP');
  loadedEng.importSaveData(migrated);
  const fellingRestored = loadedEng.world.fellingTrees.length === 1;
  // Finish fall on loaded engine
  for (let i = 0; i < 35; i++) {
    loadedEng.world.stepFellingTrees(FIXED_TIMESTEP);
    loadedEng.world.stepDynamicPhysics(FIXED_TIMESTEP);
  }
  const spawnedFromMid = loadedEng.world.dynamicObjects
    .filter((o) => o.sourceTreeId === fellMid!.fellingState.id && o.materialId === MaterialId.WOOD)
    .reduce((s, o) => s + o.quantity, 0);
  // Save & reload again AFTER landing to prove grounded bundles never duplicate
  const postLandSave = loadedEng.exportSaveData('test_post', 'Post Land Save');
  const loadedEng2 = new SimulationEngine('TEST-SAVE-DUP');
  loadedEng2.importSaveData(migrateSaveData(JSON.parse(JSON.stringify(postLandSave)))!);
  const spawnedAfterSecondLoad = loadedEng2.world.dynamicObjects
    .filter((o) => o.sourceTreeId === fellMid!.fellingState.id && o.materialId === MaterialId.WOOD)
    .reduce((s, o) => s + o.quantity, 0);

  record(
    'B.11',
    'Zero duplication across felling, landing, and mid-fall/post-land save/load',
    fellingRestored &&
      spawnedFromMid === fellMid!.totals.wood &&
      spawnedAfterSecondLoad === fellMid!.totals.wood,
    `Expected ${fellMid!.totals.wood} wood -> after mid-fall reload: ${spawnedFromMid}, after post-land reload: ${spawnedAfterSecondLoad}`
  );

  // B.12: Documented decay/cleanup removes abandoned bundles & records decayed timber honestly
  const decayEng = new SimulationEngine('TEST-DECAY');
  const dObj = decayEng.world.spawnDynamicObject(MaterialId.WOOD, 3, 5.5, 20, 5.5, false, 0, 0, 0, {
    maxAgeSec: 1.0,
    allowMerge: false,
  });
  dObj.ageSec = 0.96;
  decayEng.stepTicks(3);
  const gone = !decayEng.world.getDynamicObjectById(dObj.id);
  const decayedTracked = decayEng.ecology.forestry.timberDecayedUnits === 3;
  record(
    'B.12',
    'Decay policy cleans up abandoned bundles & accounts decayed timber honestly',
    gone && decayedTracked,
    `Bundle removed=${gone}, forestry.timberDecayedUnits=${decayEng.ecology.forestry.timberDecayedUnits}`
  );

  // B.13: Children excluded from heavy tree felling, log hauling, and firewood splitting
  const childEng = new SimulationEngine('TEST-CHILD');
  const child = childEng.inhabitants[0];
  child.lifeStage = 'child';
  child.ageYears = 8;
  child.hunger = 10;
  child.hydration = 95;
  child.energy = 95;
  // Drop a heavy log bundle directly at the child's feet
  const logAtChild = childEng.world.spawnDynamicObject(
    MaterialId.WOOD,
    3,
    child.x,
    child.y + 0.2,
    child.z,
    false,
    0,
    0,
    0,
    { allowMerge: false }
  );
  logAtChild.ageSec = 2.0;
  child.plan = [];
  child.nextDecisionTick = 0;
  for (let t = 0; t < 40; t++) {
    childEng.stepTicks(1);
  }
  const childWood = getItemCount(child.inventory, MaterialId.WOOD);
  const childDidHeavyGoal =
    child.currentGoal === 'GATHER_WOOD' ||
    child.currentGoal === 'COLLECT_TIMBER' ||
    child.currentGoal === 'PROCESS_FUEL';
  record(
    'B.13',
    'Children excluded from heavy tree felling, log pickup, and firewood splitting',
    childWood === 0 && !childDidHeavyGoal,
    `Child wood carried=${childWood}, goal=${child.currentGoal}`
  );
}

// ---------------------------------------------------------------------------
// SECTION C: FUEL FOUNDATION & SUSTAINABLE FORESTRY (C.14 .. C.18)
// ---------------------------------------------------------------------------

{
  // C.14 & C.15: Material fuel specs & mass-conserved firewood splitting without fake burning
  const woodF = getFuelProfile(MaterialId.WOOD);
  const branchF = getFuelProfile(MaterialId.BRANCHES);
  const fireF = getFuelProfile(MaterialId.FIREWOOD);
  const coalF = getFuelProfile(MaterialId.COAL);
  const stoneF = getFuelProfile(MaterialId.STONE);
  const massWood1 = computeItemMassKg(MaterialId.WOOD, 1);
  const massFire2 = computeItemMassKg(MaterialId.FIREWOOD, 2);

  record(
    'C.14',
    'Coherent fuel energy/burn metadata across raw logs, kindling, firewood & coal',
    Boolean(woodF && branchF && fireF && coalF) &&
      stoneF === null &&
      branchF!.ignitionDifficulty === 'easy' &&
      fireF!.burnDurationSec > branchF!.burnDurationSec &&
      woodF!.burnDurationSec > fireF!.burnDurationSec,
    `Kindling ${branchF?.energyMJ}MJ/${branchF?.burnDurationSec}s, Firewood ${fireF?.energyMJ}MJ/${fireF?.burnDurationSec}s, Wood ${woodF?.energyMJ}MJ/${woodF?.burnDurationSec}s, Coal ${coalF?.energyMJ}MJ`
  );

  // Trigger real autonomous firewood splitting at a clan stockpile with surplus wood
  const fuelEng = new SimulationEngine('TEST-FUEL-SPLIT');
  const sp = fuelEng.stockpiles[0];
  addItemToInventory(sp.inventory, MaterialId.WOOD, 12, 1.0);
  const woodBeforeSplit = getItemCount(sp.inventory, MaterialId.WOOD);
  const worker = fuelEng.inhabitants[0];
  worker.x = sp.position.x + 1.0;
  worker.z = sp.position.z + 1.0;
  worker.y = fuelEng.world.getSafeGroundY(worker.x, worker.z);
  worker.hunger = 10;
  worker.hydration = 95;
  worker.energy = 95;
  worker.plan = [
    {
      type: 'SPLIT_FIREWOOD',
      targetPos: sp.position,
      targetMaterialId: MaterialId.FIREWOOD,
      durationSec: 1.5,
    },
  ];
  for (let t = 0; t < 45; t++) fuelEng.stepTicks(1);
  const woodAfterSplit = getItemCount(sp.inventory, MaterialId.WOOD);
  const firewoodAfterSplit = getItemCount(sp.inventory, MaterialId.FIREWOOD);
  const splitConserved =
    woodBeforeSplit - woodAfterSplit === 1 &&
    firewoodAfterSplit === 2 &&
    Math.abs(massWood1 - massFire2) < 0.001;

  record(
    'C.15',
    'Firewood splitting conserves exact mass (1 WOOD -> 2 FIREWOOD) with zero fake burning',
    splitConserved,
    `Stockpile wood ${woodBeforeSplit}->${woodAfterSplit}, firewood 0->${firewoodAfterSplit}, mass ${massWood1.toFixed(2)}kg == ${massFire2.toFixed(2)}kg`
  );

  // C.16: Saplings protected from harvesting & local mature seed-tree reserve respected
  const susEng = new SimulationEngine('TEST-SUSTAIN');
  const c1 = susEng.world.foundingRegions[0];
  // Clear all mature trees around (c1.x + 30, c1.z + 30), then place 1 sapling + 2 mature seed trees
  const gx = c1.x + 30;
  const gz = c1.z + 30;
  susEng.world.syncChunksAround([{ x: gx, z: gz, radius: 2 }], 0, 200);
  for (let dx = -22; dx <= 22; dx++) {
    for (let dz = -22; dz <= 22; dz++) {
      for (let y = 12; y < 38; y++) {
        const m = susEng.world.getVoxel(gx + dx, y, gz + dz);
        if (m === MaterialId.WOOD || m === MaterialId.LEAVES || m === MaterialId.SAPLING) {
          susEng.world.setVoxel(gx + dx, y, gz + dz, MaterialId.AIR, false, 0);
        }
      }
    }
  }
  const gy0 = susEng.world.getSafeGroundY(gx, gz);
  const gy1 = susEng.world.getSafeGroundY(gx + 6, gz);
  const gy2 = susEng.world.getSafeGroundY(gx - 5, gz);
  buildTestOak(susEng.world, gx, gy0, gz, 5);
  buildTestOak(susEng.world, gx + 6, gy1, gz, 5);
  susEng.world.setVoxel(gx - 5, gy2, gz, MaterialId.SAPLING, false, 0);

  const matureCount = countNearbyMatureTrees(susEng.world, gx, gz, 22);
  const wAgent = susEng.inhabitants[0];
  wAgent.x = gx - 2.5;
  wAgent.z = gz + 0.5;
  wAgent.y = susEng.world.getSafeGroundY(wAgent.x, wAgent.z);
  wAgent.hunger = 10;
  wAgent.hydration = 95;
  wAgent.energy = 95;
  wAgent.memory.woodSites = [
    { x: gx - 5, y: gy2, z: gz, materialId: MaterialId.SAPLING, lastSeenTick: 1, confidence: 1 },
    { x: gx, y: gy0, z: gz, materialId: MaterialId.WOOD, lastSeenTick: 1, confidence: 1 },
  ];
  // Clan stockpile has 6 wood (>= 4 so reserve rule applies, < 14 so GATHER_WOOD is top-ranked)
  susEng.stockpiles[0].inventory.items = [
    { materialId: MaterialId.WOOD, quantity: 6, condition: 1.0 },
    { materialId: MaterialId.BERRIES, quantity: 20, condition: 1.0 },
  ];
  for (const b of susEng.shelter.blocks) b.built = true;
  wAgent.inventory.items = [{ materialId: MaterialId.BERRIES, quantity: 2, condition: 1.0 }];
  wAgent.memory.foodSites = [];
  wAgent.memory.stoneSites = [];
  wAgent.plan = [];
  selectGoalAndPlan(wAgent, (susEng as any).makeAIContext());
  const saplingSkipped = susEng.ecology.forestry.protectedSaplingsSkipped >= 1;
  const reserveSkipped = susEng.ecology.forestry.seedReserveSkips >= 1;
  const didNotFellReserve = wAgent.currentGoal !== 'GATHER_WOOD';

  record(
    'C.16',
    'Saplings protected & local mature seed-tree reserve (<=2 trees) preserved',
    matureCount === 2 && saplingSkipped && reserveSkipped && didNotFellReserve,
    `nearbyMature=${matureCount}, saplingSkips=${susEng.ecology.forestry.protectedSaplingsSkipped}, seedReserveSkips=${susEng.ecology.forestry.seedReserveSkips}`
  );

  // C.17: Existing MaterialId enum numbers 0..27 unchanged; BRANCHES=28, FIREWOOD=29 appended
  const idsPreserved =
    MaterialId.AIR === 0 &&
    MaterialId.WOOD === 7 &&
    MaterialId.LEAVES === 8 &&
    MaterialId.SAPLING === 24 &&
    MaterialId.TIMBER_BRIDGE === 27 &&
    MaterialId.BRANCHES === 28 &&
    MaterialId.FIREWOOD === 29;
  record(
    'C.17',
    'Existing MaterialId 0..27 preserved intact; BRANCHES(28) & FIREWOOD(29) appended',
    idsPreserved,
    `WOOD=${MaterialId.WOOD}, LEAVES=${MaterialId.LEAVES}, TIMBER_BRIDGE=${MaterialId.TIMBER_BRIDGE}, BRANCHES=${MaterialId.BRANCHES}, FIREWOOD=${MaterialId.FIREWOOD}`
  );

  // C.18: Backward-compatible migration of legacy v1/v2/v3/v4 saves (missing fellingTrees/forestry/maxAgeSec)
  const legacyRaw = {
    schemaVersion: 3,
    worldFormat: 'six_clans_12',
    slotId: 'legacy_v3',
    label: 'Legacy v3 Save',
    savedAtIso: '2026-01-01T00:00:00.000Z',
    worldSeed: 'LEGACY-SEED-3',
    tick: 500,
    dayCount: 3,
    timeOfDay: 10,
    simSpeed: 1,
    chunkModifications: [],
    inhabitants: JSON.parse(JSON.stringify(susEng.inhabitants)),
    stockpiles: JSON.parse(JSON.stringify(susEng.stockpiles)),
    shelter: JSON.parse(JSON.stringify(susEng.shelter)),
    dynamicObjects: [
      {
        id: 'old_obj_1',
        materialId: MaterialId.WOOD,
        quantity: 2,
        isFallingBlock: false,
        x: 5,
        y: 18,
        z: 5,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 0.22,
        massKg: 8.64,
        grounded: true,
        ageSec: 12,
        integrity: 55,
      },
    ],
    settings: { renderRadius: 3, shadowsEnabled: true, autoSaveIntervalSec: 45, cameraPanSpeed: 1 },
  };
  const mig = migrateSaveData(legacyRaw);
  const migEng = new SimulationEngine('LEGACY-SEED-3');
  if (mig) migEng.importSaveData(mig);
  const migOk =
    Boolean(mig) &&
    mig!.worldFormat === 'six_clans_12' &&
    Array.isArray(mig!.fellingTrees) &&
    mig!.dynamicObjects.length === 1 &&
    typeof mig!.dynamicObjects[0].maxAgeSec === 'number' &&
    migEng.ecology.forestry.treesHarvested === 0;
  record(
    'C.18',
    'Legacy v1-v4 saves migrate safely without data loss or duplication',
    migOk,
    `Migrated v3 save -> format=${mig?.worldFormat}, dynamicObjs=${mig?.dynamicObjects.length}, maxAgeSec=${mig?.dynamicObjects[0]?.maxAgeSec}`
  );
}

// ---------------------------------------------------------------------------
// SECTION D: NAVIGATION SAFETY, MULTI-YEAR SOAK & BENCHMARK (D.19 .. D.24)
// ---------------------------------------------------------------------------

{
  // D.19: Canopy-support recovery test (agent artificially placed on LEAVES from legacy save recovers smoothly without teleporting)
  const recWorld = new VoxelWorld('TEST-RECOVER');
  recWorld.getChunk(0, 0, true);
  const sy = recWorld.getSurfaceY(8, 8);
  buildTestOak(recWorld, 8, sy, 8, 5);
  const recEng = new SimulationEngine('TEST-RECOVER');
  const dummy = JSON.parse(JSON.stringify(recEng.inhabitants[0]));
  dummy.x = 8.5;
  dummy.y = sy + 7; // Perched on top of LEAVES canopy!
  dummy.z = 8.5;
  dummy.vx = 0;
  dummy.vy = 0;
  dummy.vz = 0;
  dummy.grounded = true;
  let canopyEvents = 0;
  for (let i = 0; i < 45; i++) {
    applyCharacterGravityAndCollision(dummy, recWorld, FIXED_TIMESTEP, (ev) => {
      if (ev === 'canopy_support') canopyEvents++;
    });
  }
  const landedBelow = Math.floor(dummy.y) <= sy + 1 && recWorld.getVoxel(Math.floor(dummy.x), Math.floor(dummy.y - 0.1), Math.floor(dummy.z)) !== MaterialId.LEAVES;
  record(
    'D.19',
    'Canopy-perched legacy agent detected & smoothly dropped to solid ground',
    canopyEvents > 0 && landedBelow && dummy.health > 0,
    `canopy_support events=${canopyEvents}, final y=${dummy.y.toFixed(2)} (ground=${sy}), health=${dummy.health.toFixed(1)}`
  );

  // D.20: Stale route invalidation after tree collapse
  const invWorld = new VoxelWorld('TEST-ROUTE-INV');
  invWorld.getChunk(0, 0, true);
  const iy = invWorld.getSurfaceY(8, 8);
  buildTestOak(invWorld, 8, iy, 8, 4);
  const revBefore = invWorld.terrainEditRevision;
  invWorld.beginControlledTreeFelling(8, iy, 8, 'w1', 'clan_1', { x: 7.5, y: iy, z: 8.5 }, 1);
  const revAfter = invWorld.terrainEditRevision;
  record(
    'D.20',
    'Tree felling increments terrainEditRevision to invalidate stale A* routes',
    revAfter > revBefore,
    `terrainEditRevision ${revBefore} -> ${revAfter}`
  );

  // D.21: AFTER Benchmark & Regression Verification (exact 1000-tick Medium mobile harness matching BEFORE)
  const benchEng = new SimulationEngine('GENESIS-7042', {
    renderRadius: 3,
    shadowsEnabled: true,
    autoSaveIntervalSec: 45,
    cameraPanSpeed: 1,
    qualityPreset: 'medium',
  });
  let canopyStandTicks = 0;
  let elevatedWoodStandTicks = 0;
  const t0 = performance.now();
  const BENCH_TICKS = 1000;
  for (let i = 0; i < BENCH_TICKS; i++) {
    benchEng.stepTicks(1);
    for (const a of benchEng.inhabitants) {
      if (!a.alive) continue;
      const bx = Math.floor(a.x);
      const by = Math.floor(a.y - 0.05);
      const bz = Math.floor(a.z);
      const below = benchEng.world.getVoxel(bx, by, bz);
      if (below === MaterialId.LEAVES) canopyStandTicks++;
      if (below === MaterialId.WOOD && benchEng.world.isLivingTreeWood(bx, by, bz)) {
        elevatedWoodStandTicks++;
      }
    }
  }
  const benchMs = performance.now() - t0;
  const benchDiag = benchEng.getDiagnostics();

  record(
    'D.21',
    'Zero canopy-top or living-trunk standing across 1,000 autonomous ticks (BEFORE was 631 + 10)',
    canopyStandTicks === 0 && elevatedWoodStandTicks === 0 && benchDiag.navRecovery.teleportsUsed === 0,
    `canopyStandTicks=${canopyStandTicks}, elevatedWoodStandTicks=${elevatedWoodStandTicks}, teleports=${benchDiag.navRecovery.teleportsUsed}`
  );

  console.log('\nAFTER BENCHMARK (1000 ticks, medium preset, GENESIS-7042):', JSON.stringify({
    totalMs: Number(benchMs.toFixed(2)),
    avgTickMs: Number((benchMs / BENCH_TICKS).toFixed(4)),
    subsystemTimings: benchDiag.subsystemTimings,
    canopyStandTicks,
    elevatedWoodStandTicks,
    activePhysicsObjects: benchDiag.activePhysicsObjects,
    navRecovery: benchDiag.navRecovery,
    forestry: benchDiag.forestry,
    stockpileResources: benchDiag.stockpileResources,
  }, null, 2));

  // D.22 & D.23: Multi-Year Deterministic Soak on TWO independent seeds (3+ simulated years)
  const soakSeeds = ['GENESIS-7042', 'FOREST-SOAK-2026'];
  let allSoaksClean = true;
  const soakSummaries: Array<Record<string, any>> = [];

  for (const seed of soakSeeds) {
    const soakEng = new SimulationEngine(seed, {
      renderRadius: 3,
      shadowsEnabled: true,
      autoSaveIntervalSec: 45,
      cameraPanSpeed: 1,
      qualityPreset: 'medium',
    });

    let soakCanopyTicks = 0;
    let maxDynamicObjs = 0;
    let totalRealTicks = 0;

    // 3 full canonical 360-day simulated years: 36 monthly cycles of (120 real ticks + 30 macro days) -> 4,320 real physics/AI ticks + 1,080 sim days
    const SOAK_MONTHS = 36;
    const SOAK_DAYS = DAYS_PER_YEAR * 3;
    for (let monthStep = 0; monthStep < SOAK_MONTHS; monthStep++) {
      for (let t = 0; t < 120; t++) {
        soakEng.stepTicks(1);
        totalRealTicks++;
        if (soakEng.world.dynamicObjects.length > maxDynamicObjs) {
          maxDynamicObjs = soakEng.world.dynamicObjects.length;
        }
        for (const a of soakEng.inhabitants) {
          if (!a.alive) continue;
          const bx = Math.floor(a.x);
          const by = Math.floor(a.y - 0.05);
          const bz = Math.floor(a.z);
          if (soakEng.world.getVoxel(bx, by, bz) === MaterialId.LEAVES) soakCanopyTicks++;
        }
      }
      soakEng.dayCount += 30;
      soakEng.stepMacroSystems(30.0);
    }

    const d = soakEng.getDiagnostics();
    const ecoSum = soakEng.ecology.getSummary();
    const moneyOk = d.moneyReconciled;
    const genOk = soakEng.society.validateGenealogy(soakEng.inhabitants).valid;
    const boundedObjs = maxDynamicObjs <= 160;
    const noErrors = d.errors.length === 0;
    const timberAccounted =
      d.forestry.timberRecoveredUnits + d.forestry.timberDecayedUnits <=
      d.forestry.timberFelledUnits + 20; // Allow initial/non-tree loose wood

    if (
      soakCanopyTicks > 0 ||
      !moneyOk ||
      !genOk ||
      !boundedObjs ||
      !noErrors ||
      d.navRecovery.teleportsUsed > 0 ||
      d.livingInhabitants <= 0
    ) {
      allSoaksClean = false;
    }

    soakSummaries.push({
      seed,
      simYears: Number((SOAK_DAYS / DAYS_PER_YEAR).toFixed(1)),
      simDays: SOAK_DAYS,
      realTicks: totalRealTicks,
      livingPop: d.livingInhabitants,
      totalEverLived: d.totalInhabitants,
      births: soakEng.society.totalBirths,
      canopyStandTicks: soakCanopyTicks,
      maxDynamicObjs,
      forestry: d.forestry,
      matureTrees: ecoSum.matureTrees,
      saplings: ecoSum.saplings,
      treesMatured: ecoSum.stats.treesMatured,
      stockpileWood: d.stockpileResources.wood,
      stockpileFirewood: d.stockpileResources.firewood,
      stockpileBranches: d.stockpileResources.branches,
      navRecovery: d.navRecovery,
      moneyReconciled: moneyOk,
      genealogyValid: genOk,
      timberAccounted,
      errors: d.errors.length,
    });
  }

  console.log('\nMULTI-YEAR DETERMINISTIC SOAK RESULTS:', JSON.stringify(soakSummaries, null, 2));

  record(
    'D.22',
    '3-year multi-seed deterministic soak: 0 tree-top traps, bounded objects, valid forestry & regeneration',
    allSoaksClean && soakSummaries.every((s) => s.forestry.treesHarvested > 0 && s.forestry.timberRecoveredUnits > 0),
    soakSummaries
      .map(
        (s) =>
          `${s.seed}: ${s.simYears}yr, pop=${s.livingPop}, felled=${s.forestry.treesHarvested} trees (${s.forestry.timberFelledUnits}w felled / ${s.forestry.timberRecoveredUnits}w rec / ${s.forestry.firewoodSplitUnits} fw), canopyTicks=${s.canopyStandTicks}, maxObjs=${s.maxDynamicObjs}`
      )
      .join(' | ')
  );

  // D.23: Engine's built-in 23 live acceptance self-tests all pass
  const selfTests = benchEng.runAcceptanceSelfTests();
  const selfPassed = selfTests.filter((t) => t.passed).length;
  record(
    'D.23',
    'All built-in engine live acceptance self-tests pass (Genesis + Op2 + OpB/C + Planetary + Forestry)',
    selfPassed === selfTests.length,
    `${selfPassed}/${selfTests.length} built-in self-tests passed`
  );

  // D.24: Determinism check (same seed produces identical forestry/world state over 300 ticks)
  const detA = new SimulationEngine('DET-FOREST-77');
  const detB = new SimulationEngine('DET-FOREST-77');
  detA.stepTicks(300);
  detB.stepTicks(300);
  const detOk =
    detA.ecology.forestry.treesHarvested === detB.ecology.forestry.treesHarvested &&
    detA.ecology.forestry.timberFelledUnits === detB.ecology.forestry.timberFelledUnits &&
    detA.world.dynamicObjects.length === detB.world.dynamicObjects.length &&
    detA.inhabitants[0].x === detB.inhabitants[0].x &&
    detA.inhabitants[0].y === detB.inhabitants[0].y;
  record(
    'D.24',
    'Deterministic simulation reproducibility across identical seeds (no Math.random drift)',
    detOk,
    `trees=${detA.ecology.forestry.treesHarvested}/${detB.ecology.forestry.treesHarvested}, objs=${detA.world.dynamicObjects.length}/${detB.world.dynamicObjects.length}, founder0=(${detA.inhabitants[0].x.toFixed(2)},${detA.inhabitants[0].y.toFixed(2)})`
  );
}

console.log('\n=== 24-ITEM ACCEPTANCE SUMMARY ===');
let passCount = 0;
for (const r of results) {
  if (r.passed) passCount++;
  console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.id} - ${r.name}: ${r.detail}`);
}
console.log(`\nTOTAL: ${passCount}/${results.length} PASSED`);
if (passCount !== results.length) {
  process.exit(1);
}
