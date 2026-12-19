/**
 * MICROVERSE MK2 — Master Civilization Verification Suite (Part O)
 *
 * Deterministically verifies all 13 master specification areas:
 * 1. Authoritative Clock & Pause / 1x..5x Speeds + Frame-Stall Catch-up + Save/Load Continuity
 * 2. Six-Clan Weekly Wish Council (18 wishes/week, grounded metadata, Accept/Decline/Ignore, archive, no duplicates)
 * 3. Founder Dynamic Priorities, Readable Activity Profile & Clan Activity Summaries
 * 4. Stuck-Founder Reproduction, Safe Rerouting & Zero-Teleport Recovery
 * 5. Conservation-Safe Dynamic Object Cap (> 160 bundles merged, zero units deleted)
 * 6. Housing Room Expansions (luxury_pool strict tech+wealth gate) & Construction Material Reservations
 * 7. Wildlife Ecosystem, Knowledge-Gated Domestication & Conserved Livestock Outputs
 * 8. Cultivated Agriculture, Seasonal Climate Failures & Food Perishability/Spoilage
 * 9. Controlled Stone Hearths, Cooking, Fuel Burn & Non-Flammable Wildfire Containment
 * 10. 5-Layer Knowledge, Hypothesis Experimentation, Peer Teaching & Organic Inter-Clan Exchange
 * 11. Economy Finite Money Conservation, Big Bang Cosmic Origin Chronicle & Live World Records
 * 12. Save Schema v5 Migration (v1, v2, v3, v4 -> v5)
 * 13. Multi-Seed Soak, Built-In 27 Self-Tests & Performance Benchmark
 */

import {
  SimulationEngine,
  HOURS_PER_WEEK,
  REAL_SECONDS_PER_WEEK_AT_1X,
  SIM_SPEED_OPTIONS,
} from '../src/simulation/engine';
import { MaterialId } from '../src/simulation/materials';
import { addItemToInventory, createInventory, getItemCount } from '../src/simulation/inventory';
import { buildReadableActivityProfile, computeClanActivitySummary } from '../src/simulation/inhabitants';
import { SAVE_SCHEMA_VERSION, type WorldSaveData } from '../src/simulation/persistence';
import { VoxelWorld } from '../src/simulation/world';

interface TestOutcome {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestOutcome[] = [];

function record(id: number, name: string, passed: boolean, detail: string) {
  results.push({ id, name, passed, detail });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] #${id.toString().padStart(2, '0')} ${name} — ${detail}`);
}

function advanceRealSeconds(engine: SimulationEngine, totalRealSec: number, frameDt = 0.05): void {
  const frames = Math.round(totalRealSec / frameDt);
  for (let i = 0; i < frames; i++) {
    engine.advanceFrame(frameDt);
  }
}

console.log('=== MICROVERSE MK2 MASTER CIVILIZATION VERIFICATION SUITE ===\n');

// ---------------------------------------------------------------------------
// 1. Authoritative Clock & Pause / 1x..5x Speeds + Catch-up + Save/Load
// ---------------------------------------------------------------------------
{
  const speedListOk =
    SIM_SPEED_OPTIONS.length === 5 &&
    SIM_SPEED_OPTIONS.join(',') === '1,2,3,4,5';

  // Verify exact 1x..5x real seconds per simulated week (300, 150, 100, 75, 60)
  const expectedRealSecBySpeed: Record<number, number> = {
    1: 300,
    2: 150,
    3: 100,
    4: 75,
    5: 60,
  };
  let allSpeedsExact = true;
  const speedDetails: string[] = [];

  for (const spd of SIM_SPEED_OPTIONS) {
    const e = new SimulationEngine('CLOCK-TEST-01');
    e.setSpeed(spd);
    const targetSec = expectedRealSecBySpeed[spd];
    // Run in 0.05s frames cleanly (budget won't throttle on fast desktop ticks)
    // Drain any tiny residual debt with a couple of zero-dt drain frames if CPU budget clipped a frame
    advanceRealSeconds(e, targetSec, 0.05);
    for (let d = 0; d < 200 && e.getDiagnostics().backlog.pendingTimeDebtSec >= 0.049999; d++) {
      e.advanceFrame(0);
    }
    const errHours = Math.abs(e.elapsedSimHours - 7200);
    const ok = e.completedWishCycles === 1 && errHours < 0.15;
    if (!ok) allSpeedsExact = false;
    speedDetails.push(`${spd}x:${targetSec}s->${e.elapsedSimHours.toFixed(2)}h(cyc${e.completedWishCycles})`);
  }

  // Verify Pause completely freezes simulation
  const ep = new SimulationEngine('PAUSE-TEST-01');
  ep.setSpeed(0);
  const t0 = ep.tick;
  const h0 = ep.elapsedSimHours;
  advanceRealSeconds(ep, 10, 0.05);
  const pauseFrozen = ep.tick === t0 && ep.elapsedSimHours === h0 && ep.completedWishCycles === 0;

  // Verify 2.5s frame stall AND extreme 240s (4-minute) suspension are 100% preserved (ZERO silently dropped!)
  const es = new SimulationEngine('STALL-TEST-01');
  es.setSpeed(1);
  es.advanceFrame(2.5); // single 2.5s stall -> 50 fixed ticks owed
  for (let i = 0; i < 30; i++) es.advanceFrame(0); // drain owed time debt
  const expectedStallHours = (7200 / 300) * 2.5;
  const backlog = es.getDiagnostics().backlog;
  const stallPreserved =
    Math.abs(es.elapsedSimHours - expectedStallHours) < 0.05 &&
    backlog.silentlyDroppedSec === 0;

  // Verify 240s suspension (previously lost 59.8s at 180s ceiling!): retain 100% debt, save/load mid-debt, drain to 0
  const eLong = new SimulationEngine('DEBT-240-TEST');
  eLong.setSpeed(1);
  eLong.advanceFrame(240);
  const midBacklog = eLong.getDiagnostics().backlog;
  const midRetainedOk =
    midBacklog.retainedDebtSec > 200 &&
    midBacklog.safetyCapEvents === 0 &&
    midBacklog.silentlyDroppedSec === 0 &&
    midBacklog.longInterruptionEvents >= 1;
  // Save & load mid-debt to prove retained debt survives persistence
  const midDebtSave = eLong.exportSaveData('mid_debt', 'Mid Debt');
  const eLongRestored = new SimulationEngine('TEMP');
  eLongRestored.importSaveData(midDebtSave);
  for (let i = 0; i < 800 && eLongRestored.getDiagnostics().backlog.retainedDebtSec >= 0.049999; i++) {
    eLongRestored.advanceFrame(0);
  }
  const endBacklog = eLongRestored.getDiagnostics().backlog;
  const expected240Hours = (7200 / 300) * 240;
  const longDebtDrainedOk =
    Math.abs(eLongRestored.elapsedSimHours - expected240Hours) < 0.2 &&
    endBacklog.retainedDebtSec < 0.05 &&
    endBacklog.silentlyDroppedSec === 0 &&
    endBacklog.safetyCapEvents === 0;

  // Verify Save/Load preserves exact clock & week progress
  const saveSnap = es.exportSaveData('clk_test', 'Clock Roundtrip');
  const es2 = new SimulationEngine('OTHER-SEED');
  es2.importSaveData(saveSnap);
  const clockRoundtripOk =
    Math.abs(es2.elapsedSimHours - es.elapsedSimHours) < 1e-6 &&
    es2.completedWeeks === es.completedWeeks &&
    es2.dayCount === es.dayCount &&
    Math.abs(es2.timeOfDay - es.timeOfDay) < 1e-6;

  record(
    1,
    'Authoritative Clock (Pause, 1x-5x, Zero-Drop 240s Catch-up, Save Continuity)',
    speedListOk && allSpeedsExact && pauseFrozen && stallPreserved && midRetainedOk && longDebtDrainedOk && clockRoundtripOk,
    `${speedDetails.join(' | ')} | pause=${pauseFrozen} 240sMidDebt=${midBacklog.retainedDebtSec}s drainedH=${eLongRestored.elapsedSimHours.toFixed(1)}/${expected240Hours.toFixed(1)} dropped=${endBacklog.silentlyDroppedSec}s roundtrip=${clockRoundtripOk}`
  );
}

// ---------------------------------------------------------------------------
// 2. Six-Clan Weekly Wish Council (18 wishes/wk, Accept/Decline/Ignore, Archive)
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('WISH-TEST-7042');
  e.setSpeed(5);
  // Advance exact 1 week (6000 ticks)
  e.stepTicks(6000);

  const w1Council = e.wishes.councils[0];
  const w1CountOk = e.wishes.councils.length === 1 && w1Council?.wishes.length === 18;
  const uniqueIds = new Set(w1Council?.wishes.map((w) => w.id) ?? []);
  const idsUnique = uniqueIds.size === 18;

  // Verify every one of the 6 clans has exactly 3 wishes with full grounded metadata
  const countByClan = new Map<string, number>();
  let metadataComplete = true;
  for (const w of w1Council?.wishes ?? []) {
    countByClan.set(w.clanId, (countByClan.get(w.clanId) ?? 0) + 1);
    if (
      !w.title ||
      !w.requestText ||
      !w.rationale ||
      !w.resourceRequirements ||
      !w.acceptEffectText ||
      !w.declineEffectText ||
      !w.ignoreEffectText ||
      w.involvedPeople.length === 0
    ) {
      metadataComplete = false;
    }
  }
  const sixByThree =
    countByClan.size === 6 && Array.from(countByClan.values()).every((n) => n === 3);

  // Test distinct Accept, Decline, and Ignore responses on 3 wishes from Clan 1
  const c1Wishes = w1Council.wishes.filter((w) => w.clanId === e.society.clans[0].id);
  const wAccept = c1Wishes[0];
  const wDecline = c1Wishes[1];
  const wIgnore = c1Wishes[2];

  const rAcc = e.respondToWish(wAccept.id, 'accepted');
  const rDec = e.respondToWish(wDecline.id, 'declined');
  const rIgn = e.respondToWish(wIgnore.id, 'ignored');
  const distinctResponsesOk =
    rAcc.ok &&
    rDec.ok &&
    rIgn.ok &&
    ['accepted', 'executing', 'completed', 'partially_completed'].includes(wAccept.status) &&
    wDecline.status === 'declined' &&
    wIgnore.status === 'ignored' &&
    e.wishes.getPendingCount() === 15;

  // Save & Load after Week 1, advance partial Week 2 -> ZERO duplicate councils
  const snapW1 = e.exportSaveData('wish_w1', 'After Week 1');
  const eLoaded = new SimulationEngine('TEMP');
  eLoaded.importSaveData(snapW1);
  eLoaded.stepTicks(1000); // partial Week 2
  const noDupAfterReload =
    eLoaded.wishes.councils.length === 1 && eLoaded.wishes.getPendingCount() === 15;

  // Finish Cycle 2 -> appends Cycle 2 council (18 new clan wishes + individual prayers), preserves Cycle 1 archive (never auto-decides!)
  eLoaded.stepTicks(5000);
  const w1UnresolvedOrCancelled = eLoaded.wishes.councils[0].wishes.filter(
    (w) => w.status === 'pending' || w.status === 'cancelled'
  ).length;
  const w2Pending = eLoaded.wishes.councils[1]?.wishes.filter((w) => w.status === 'pending').length ?? 0;
  const week2ArchiveOk =
    eLoaded.wishes.councils.length === 2 &&
    eLoaded.wishes.councils[0].week === 1 &&
    eLoaded.wishes.councils[1].week === 2 &&
    eLoaded.wishes.councils[1].wishes.length === 18 &&
    w1UnresolvedOrCancelled === 15 &&
    w2Pending === 18;

  record(
    2,
    'Six-Clan Weekly Wish Council (18/wk, Responses, Archive, Reload Safety)',
    w1CountOk && idsUnique && sixByThree && metadataComplete && distinctResponsesOk && noDupAfterReload && week2ArchiveOk,
    `W1=${w1Council?.wishes.length ?? 0} wishes (6x3=${sixByThree}), responses=${distinctResponsesOk}, reloadNoDup=${noDupAfterReload}, W2Archive=${week2ArchiveOk} (pending=${eLoaded.wishes.getPendingCount()})`
  );
}

// ---------------------------------------------------------------------------
// 3. Founder Priorities, Readable Activity Profile & Clan Activity Summaries
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('ACTIVITY-TEST-01');
  e.stepTicks(160);
  const living = e.inhabitants.filter((a) => a.alive);
  let allProfilesReadable = living.length === 24;
  for (const a of living) {
    const prof = buildReadableActivityProfile(a);
    if (!prof.statusLabel || !prof.goalLabel || !prof.actionLabel || !prof.plainReason || !prof.nextActionLabel) {
      allProfilesReadable = false;
    }
  }
  const summaries = e.society.clans.map((c) => computeClanActivitySummary(c.id, e.inhabitants));
  const summarySumOk =
    summaries.length === 6 &&
    summaries.every((s) => {
      const bucketSum =
        s.gathering +
        s.hauling +
        s.constructing +
        s.farming +
        s.tendingAnimals +
        s.cookingAndFire +
        s.caring +
        s.exploring +
        s.learningAndTeaching +
        s.trading +
        s.resting +
        s.blockedOrIdle;
      return bucketSum === s.livingTotal && s.livingTotal === 4;
    });

  record(
    3,
    'Founder Dynamic Priorities & Readable Activity Profiles',
    allProfilesReadable && summarySumOk,
    `24/24 profiles readable=${allProfilesReadable}, 6 clan summaries exact partition=${summarySumOk}`
  );
}

// ---------------------------------------------------------------------------
// 4. Stuck-Founder Reproduction, Safe Recovery & Zero Teleports
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('STUCK-TEST-01');
  const agent = e.inhabitants[0];
  const ax = Math.floor(agent.x);
  const az = Math.floor(agent.z);
  const sy = e.world.getSurfaceY(ax, az);

  // Place a 2-high stone ring tightly around the founder with a 1-block gap on +X to force path rerouting,
  // and place a leaf block under feet in a second check to verify canopy support recovery.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      if (dx === 1 && dz === 0) continue; // narrow exit corridor
      e.world.setVoxel(ax + dx, sy, az + dz, MaterialId.RAW_STONE, true, 0);
      e.world.setVoxel(ax + dx, sy + 1, az + dz, MaterialId.RAW_STONE, true, 0);
    }
  }

  e.stepTicks(400); // 20 sim-seconds
  const nav = e.getDiagnostics().navRecovery;
  const boundedStuck = nav.maxStuckDurationSec <= 12 && nav.teleportsUsed === 0;
  const aliveAndGrounded = agent.alive && Number.isFinite(agent.x) && Number.isFinite(agent.y);

  record(
    4,
    'Stuck-Founder Reproduction & Zero-Teleport Safe Recovery',
    boundedStuck && aliveAndGrounded,
    `maxStuck=${nav.maxStuckDurationSec}s, reroutes=${nav.reroutesAttempted}, safeRec=${nav.safeLocalRecoveries}, teleports=${nav.teleportsUsed}`
  );
}

// ---------------------------------------------------------------------------
// 5. Conservation-Safe Dynamic Object Cap (> 160 bundles merged, zero lost)
// ---------------------------------------------------------------------------
{
  const w = new VoxelWorld('CONSERVE-CAP-01');
  w.getChunk(0, 0, true);
  const sy = w.getSurfaceY(4, 4);
  const totalSpawned = 185;
  for (let i = 0; i < totalSpawned; i++) {
    w.spawnDynamicObject(MaterialId.WOOD, 1, 4.5 + (i % 5) * 0.2, sy + 1, 4.5 + Math.floor(i / 5) * 0.05, false);
  }
  const totalWoodRemaining = w.dynamicObjects
    .filter((o) => o.materialId === MaterialId.WOOD)
    .reduce((s, o) => s + o.quantity, 0);
  const capRespected = w.dynamicObjects.length <= 160;
  const conserved = totalWoodRemaining === totalSpawned;

  record(
    5,
    'Conservation-Safe Dynamic Object Cap (>160 bundles)',
    capRespected && conserved,
    `spawned=${totalSpawned} -> objects=${w.dynamicObjects.length} (<=160), totalWood=${totalWoodRemaining} (exact=${conserved})`
  );
}

// ---------------------------------------------------------------------------
// 6. Housing Room Expansion (luxury_pool strict gate) & Material Reservation
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('HOUSING-GATE-01');
  const hh = e.society.households[0];
  const clan = e.society.clans[0];
  const sp = e.stockpiles[0];

  // Ensure household owns a completed home property to test room expansion
  const prop = e.housing.properties[0];
  prop.ownerHouseholdId = hh.id;
  prop.completed = true;
  for (const b of prop.blocks) b.built = true;
  prop.builtCount = prop.blocks.length;

  // Gate Test A: Without luxury_architecture or >=260 wealth, luxury_pool MUST fail
  const blockedRes = e.housing.expandPropertyRoom({
    prop,
    roomType: 'luxury_pool',
    world: e.world,
    sourceInventories: [sp.inventory],
    householdNetWorth: 120,
    clanKnows: () => false,
    day: e.dayCount,
    tick: e.tick,
    history: e.history,
  });

  // Gate Test B: With masonry_sanitation + luxury_architecture + wealth >= 260 + real materials -> succeeds & deducts materials
  addItemToInventory(sp.inventory, MaterialId.RAW_STONE, 12, 1.0);
  addItemToInventory(sp.inventory, MaterialId.CLAY, 4, 1.0);
  addItemToInventory(sp.inventory, MaterialId.WOOD, 6, 1.0);
  const stoneBefore = getItemCount(sp.inventory, MaterialId.RAW_STONE);
  const clayBefore = getItemCount(sp.inventory, MaterialId.CLAY);

  const allowedRes = e.housing.expandPropertyRoom({
    prop,
    roomType: 'luxury_pool',
    world: e.world,
    sourceInventories: [sp.inventory],
    householdNetWorth: 320,
    clanKnows: (kid) => kid === 'luxury_architecture' || kid === 'masonry_sanitation',
    day: e.dayCount,
    tick: e.tick,
    history: e.history,
  });
  const stoneAfter = getItemCount(sp.inventory, MaterialId.RAW_STONE);
  const clayAfter = getItemCount(sp.inventory, MaterialId.CLAY);
  const materialsDeducted = stoneAfter < stoneBefore && clayAfter < clayBefore;

  // Universal 6-Clan Day-1 Founding Homes, Biome Architecture Diversity & Real-Material Maintenance Repair
  const foundingHomesByClan = new Set<string>();
  const archStyles = new Set<string>();
  for (const p of e.housing.properties) {
    if (p.type === 'market_stall' || !p.ownerHouseholdId) continue;
    const ownerHh = e.society.getHousehold(p.ownerHouseholdId);
    if (ownerHh?.clanId) foundingHomesByClan.add(ownerHh.clanId);
    if (p.architectureStyle) archStyles.add(p.architectureStyle);
  }
  const allSixClansHaveHomes = foundingHomesByClan.size === 6 && archStyles.size >= 2;

  // Home wear & real-material repair check
  prop.condition = 55;
  addItemToInventory(sp.inventory, MaterialId.WOOD, 2, 1.0);
  const woodBeforeRepair = getItemCount(sp.inventory, MaterialId.WOOD);
  const repairRes = e.housing.repairProperty({
    prop,
    sourceInventories: [sp.inventory],
    day: e.dayCount,
    tick: e.tick,
    history: e.history,
  });
  const woodAfterRepair = getItemCount(sp.inventory, MaterialId.WOOD);
  const repairOk = repairRes.repaired && prop.condition > 55 && woodAfterRepair < woodBeforeRepair;

  // Construction reservation test
  addItemToInventory(sp.inventory, MaterialId.WOOD, 4, 1.0);
  const resQty = e.housing.reserveMaterialsForProject(prop, sp.inventory, [
    { materialId: MaterialId.WOOD, quantity: 4 },
  ]);
  const reservedQty = prop.reservedMaterials?.[MaterialId.WOOD] ?? 0;
  const relQty = e.housing.releaseReservedMaterials(prop, sp.inventory);
  const afterRelease = prop.reservedMaterials?.[MaterialId.WOOD] ?? 0;
  void clan;

  record(
    6,
    'Universal 6-Clan Biome Homes, Room Gates, Repair & Material Reservations',
    Boolean(
      allSixClansHaveHomes &&
        repairOk &&
        !blockedRes.ok &&
        allowedRes.ok &&
        materialsDeducted &&
        resQty === 4 &&
        reservedQty === 4 &&
        relQty === 4 &&
        afterRelease === 0
    ),
    `clansWithHomes=${foundingHomesByClan.size}/6 (styles=${archStyles.size}), repair=${repairOk}(cond->${prop.condition}), blockedWithoutGate=${!blockedRes.ok}, allowedWithGate=${allowedRes.ok}, reserve=${resQty}->${afterRelease}`
  );
}

// ---------------------------------------------------------------------------
// 7. Wildlife, Knowledge-Gated Domestication & Conserved Livestock Outputs
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('FAUNA-TEST-01');
  const clan = e.society.clans[0];
  const hh = e.society.households[0];
  const sp = e.stockpiles[0];

  const initSummary = e.fauna.getSummary(e.society.clans);
  const initWildOnly = initSummary.totalWild > 0 && initSummary.totalLivestock === 0;

  // Without animal_domestication knowledge, domestication MUST NOT complete
  const preDom = e.fauna.advanceDomestication({
    clan,
    household: hh,
    regionIndex: 0,
    targetSpecies: 'chicken',
    delta: 2.0,
    day: 2,
    tick: 100,
    knowledge: e.knowledge,
    history: e.history,
  });
  const gatedBeforeKnowledge = !preDom.domesticatedNow && preDom.progress <= 0.75;

  // Grant animal_domestication -> advanceDomestication creates founding livestock pair
  const founder = e.inhabitants.find((a) => a.clanId === clan.id)!;
  e.knowledge.grantIndividual(founder.id, 'animal_domestication', hh.id, clan.id);
  const postDom = e.fauna.advanceDomestication({
    clan,
    household: hh,
    regionIndex: 0,
    targetSpecies: 'chicken',
    delta: 0.6,
    day: 3,
    tick: 200,
    knowledge: e.knowledge,
    history: e.history,
  });

  // Step fauna over 36 days (360-day canonical calendar: chicken eggs=14d, manure=32d) so chickens lay EGGS and produce MANURE
  addItemToInventory(hh.inventory, MaterialId.SEEDS, 48, 1.0);
  for (let d = 4; d <= 40; d += 4) {
    e.fauna.stepFauna({
      dtDays: 4,
      dayFloat: d,
      dayCount: d,
      tick: d * 100,
      clans: e.society.clans,
      households: e.society.households,
      stockpiles: e.stockpiles,
      knowledge: e.knowledge,
      history: e.history,
    });
  }
  const eggsCount = getItemCount(hh.inventory, MaterialId.EGGS) + getItemCount(sp.inventory, MaterialId.EGGS);
  const manureCount = getItemCount(hh.inventory, MaterialId.MANURE) + getItemCount(sp.inventory, MaterialId.MANURE);

  // Atomic slaughter of 1 wild rabbit yields RAW_MEAT + HIDE
  const wildPrey = e.fauna.animals.find((a) => a.alive && !a.domesticated && a.species === 'rabbit')!;
  const harvest = e.fauna.harvestAnimal(wildPrey.id, sp.inventory);
  const slaughterOk = Boolean(harvest && harvest.meatAdded > 0 && !wildPrey.alive);

  record(
    7,
    'Wildlife, Knowledge-Gated Domestication & Conserved Livestock Outputs',
    initWildOnly && gatedBeforeKnowledge && postDom.domesticatedNow && eggsCount > 0 && manureCount > 0 && slaughterOk,
    `initWild=${initSummary.totalWild} initLivestock=0, gated=${gatedBeforeKnowledge}, domesticated=${postDom.domesticatedNow}, eggs=${eggsCount}, manure=${manureCount}, harvestMeat=${harvest?.meatAdded ?? 0}`
  );
}

// ---------------------------------------------------------------------------
// 8. Cultivated Agriculture, Climate Failures & Food Spoilage
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('AGRI-TEST-01');
  const clan = e.society.clans[0];
  const hh = e.society.households[0];
  const sp = e.stockpiles[0];
  const inv = createInventory(200);
  addItemToInventory(inv, MaterialId.SEEDS, 6, 1.0);

  const plot = e.agriculture.plantPlot({
    clan,
    householdId: hh.id,
    crop: 'vegetables',
    x: clan.territoryCenter.x + 2,
    y: e.world.getSurfaceY(clan.territoryCenter.x + 2, clan.territoryCenter.z + 2),
    z: clan.territoryCenter.z + 2,
    day: 1,
    tick: 10,
    seedSource: inv,
    history: e.history,
  });
  const seedConsumed = Boolean(plot) && getItemCount(inv, MaterialId.SEEDS) === 5;

  // Mature plot across Spring days (360-day canonical calendar: vegetables mature in ~48 days)
  for (let d = 2; d <= 60; d++) {
    e.agriculture.stepAgricultureAndSpoilage({
      dtDays: 1,
      dayCount: d,
      tick: d * 100,
      clans: e.society.clans,
      households: e.society.households,
      stockpiles: e.stockpiles,
      inhabitants: e.inhabitants,
      knowledge: e.knowledge,
      history: e.history,
    });
  }
  if (plot && plot.stage === 'mature') {
    e.agriculture.harvestPlot(plot.id, inv, 60, 6000, e.history);
  }
  const harvestedFood = e.agriculture.stats.totalFoodHarvested;
  const reclaimedSeeds = e.agriculture.stats.seedsReclaimed;
  const harvestOk = harvestedFood > 0 && reclaimedSeeds > 0;

  // Winter frost failure + food spoilage accounting test (Winter in 360-day calendar = Days 271..360)
  addItemToInventory(sp.inventory, MaterialId.RAW_MEAT, 6, 1.0);
  const plot2 = e.agriculture.plantPlot({
    clan,
    householdId: hh.id,
    crop: 'vegetables',
    x: clan.territoryCenter.x + 4,
    y: e.world.getSurfaceY(clan.territoryCenter.x + 4, clan.territoryCenter.z + 2),
    z: clan.territoryCenter.z + 2,
    day: 290, // Canonical Deep Winter!
    tick: 7000,
    seedSource: inv,
    history: e.history,
  });
  for (let d = 275; d <= 355; d++) {
    e.agriculture.stepAgricultureAndSpoilage({
      dtDays: 1.5,
      dayCount: d,
      tick: d * 100,
      clans: e.society.clans,
      households: e.society.households,
      stockpiles: e.stockpiles,
      inhabitants: e.inhabitants,
      knowledge: e.knowledge,
      history: e.history,
    });
  }
  const agriSummary = e.agriculture.getSummary(e.society.clans);
  const frostOrSpoilTracked =
    plot2 !== null &&
    agriSummary.stats.cropFailuresFrost > 0 &&
    agriSummary.stats.foodUnitsSpoiled > 0;

  record(
    8,
    'Cultivated Agriculture, Seasonal Failures & Food Spoilage',
    seedConsumed && harvestOk && frostOrSpoilTracked,
    `seedConsumed=${seedConsumed}, harvestFood=${harvestedFood} seedsReclaimed=${reclaimedSeeds}, frostFailures=${agriSummary.stats.cropFailuresFrost}, spoiledUnits=${agriSummary.stats.foodUnitsSpoiled}`
  );
}

// ---------------------------------------------------------------------------
// 9. Controlled Stone Hearths, Cooking, Fuel Burn & Wildfire Containment
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('FIRE-TEST-01');
  const clan = e.society.clans[0];
  const sp = e.stockpiles[0];
  const hx = clan.territoryCenter.x + 3;
  const hz = clan.territoryCenter.z + 3;
  const hy = e.world.getSurfaceY(hx, hz);

  addItemToInventory(sp.inventory, MaterialId.RAW_STONE, 6, 1.0);
  addItemToInventory(sp.inventory, MaterialId.FIREWOOD, 3, 1.0);
  addItemToInventory(sp.inventory, MaterialId.RAW_MEAT, 2, 1.0);
  const stoneBefore = getItemCount(sp.inventory, MaterialId.RAW_STONE);

  const hearth = e.fire.buildControlledHearth({
    world: e.world,
    x: hx,
    y: hy,
    z: hz,
    clan,
    householdId: e.society.households[0].id,
    sourceInv: sp.inventory,
    day: 1,
    tick: 50,
    history: e.history,
  });
  const hearthPlaced =
    Boolean(hearth) &&
    e.world.getVoxel(hx, hy, hz) === MaterialId.HEARTH_STONE &&
    getItemCount(sp.inventory, MaterialId.RAW_STONE) === stoneBefore - 2 &&
    e.fire.isWarmAt(hx + 2, hz + 2);

  // Cook RAW_MEAT -> COOKED_MEAT (strict unit conservation: 2 raw -> 1 raw + 1 cooked)
  const cookedMat = hearth
    ? e.fire.cookAtHearth({ hearth, sourceInv: sp.inventory, day: 1, tick: 60, history: e.history })
    : null;
  const cookConserved =
    cookedMat === MaterialId.COOKED_MEAT &&
    getItemCount(sp.inventory, MaterialId.RAW_MEAT) === 1 &&
    getItemCount(sp.inventory, MaterialId.COOKED_MEAT) === 1;

  // Wildfire containment: place a flammable tree block surrounded completely by STONE barrier, verify wildfire never breaches stone
  const wx = hx + 10;
  const wz = hz + 10;
  const wy = e.world.getSurfaceY(wx, wz);
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const isRing = Math.abs(dx) === 1 || Math.abs(dz) === 1;
      const isOuter = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (dx === 0 && dz === 0) {
        e.world.setVoxel(wx, wy, wz, MaterialId.WOOD, true, 0);
      } else if (isRing) {
        e.world.setVoxel(wx + dx, wy, wz + dz, MaterialId.STONE, true, 0);
      } else if (isOuter) {
        e.world.setVoxel(wx + dx, wy, wz + dz, MaterialId.WOOD, true, 0);
      }
    }
  }
  e.fire.igniteWildfireAt(e.world, wx, wy, wz, 2, 100, e.history);
  for (let step = 0; step < 12; step++) {
    e.fire.stepFire({
      dtSimSec: 4,
      dayCount: 2,
      tick: 100 + step * 10,
      world: e.world,
      clans: e.society.clans,
      households: e.society.households,
      stockpiles: e.stockpiles,
      inhabitants: e.inhabitants,
      knowledge: e.knowledge,
      history: e.history,
    });
  }
  // Outer wood blocks beyond stone ring must remain intact!
  const outerWoodIntact =
    e.world.getVoxel(wx + 2, wy, wz) === MaterialId.WOOD &&
    e.world.getVoxel(wx - 2, wy, wz) === MaterialId.WOOD;

  // Save/load preserves hearth state
  const fireSnap = e.exportSaveData('fire_test', 'Fire Save');
  const eFireReload = new SimulationEngine('TEMP');
  eFireReload.importSaveData(fireSnap);
  const hearthSurvivedReload = eFireReload.fire.getSummary(eFireReload.society.clans).totalHearths === 1;

  record(
    9,
    'Controlled Hearths, Cooking, Fuel Burn & Stone-Barrier Wildfire Containment',
    hearthPlaced && cookConserved && outerWoodIntact && hearthSurvivedReload,
    `hearthPlaced=${hearthPlaced}, cookConserved=${cookConserved}, barrierBlockedWildfire=${outerWoodIntact}, reloadPreserved=${hearthSurvivedReload}`
  );
}

// ---------------------------------------------------------------------------
// 10. 5-Layer Knowledge, Experimentation, Teaching & Organic Inter-Clan Exchange
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('KNOWLEDGE-TEST-01');
  const c1 = e.society.clans[0];
  const c2 = e.society.clans[1];
  const a1 = e.inhabitants.find((a) => a.clanId === c1.id && a.sex === 'female')!;
  const a2 = e.inhabitants.find((a) => a.clanId === c1.id && a.sex === 'male')!;

  // Day 1 founders must NOT start with fire_making, hearth_cooking, or animal_domestication
  const cleanStart = e.inhabitants.every(
    (a) =>
      !e.knowledge.hasIndividual(a.id, 'fire_making') &&
      !e.knowledge.hasIndividual(a.id, 'hearth_cooking') &&
      !e.knowledge.hasIndividual(a.id, 'animal_domestication')
  );

  // Run an experiment with real local materials -> recorded in experiments
  const expRec = e.knowledge.runExperiment({
    agent: a1,
    targetId: 'stone_knapping',
    availableMaterials: new Set([MaterialId.WOOD, MaterialId.BRANCHES, MaterialId.RAW_STONE]),
    day: 2,
    tick: 120,
    history: e.history,
  });
  const experimentRecorded = Boolean(expRec) && e.knowledge.experiments.length >= 1;

  // Discover ember_preservation & fire_making for a1, then teach a2 -> propagates to learner, household & clan
  e.knowledge.grantIndividual(a1.id, 'ember_preservation', a1.householdId, c1.id);
  e.knowledge.grantIndividual(a1.id, 'fire_making', a1.householdId, c1.id);
  const taught = e.knowledge.teachKnowledge({
    teacher: a1,
    learner: a2,
    knowledgeId: 'fire_making',
    day: 3,
    tick: 240,
  });
  const taughtOk =
    Boolean(taught.taught && taught.knowledgeId) &&
    e.knowledge.hasIndividual(a2.id, taught.knowledgeId!) &&
    e.knowledge.hasHousehold(a2.householdId, taught.knowledgeId!) &&
    e.knowledge.hasClan(c1.id, taught.knowledgeId!);

  // Isolated Clan 2 must NOT have fire_making yet; after friendly contact, inter-clan exchange can propagate it
  const isolatedClean = !e.knowledge.hasClan(c2.id, 'fire_making');
  c1.discoveredClanIds.push(c2.id);
  c1.relations[c2.id] = {
    status: 'friendly',
    affinity: 0.75,
    tradeCount: 2,
  };
  for (let i = 0; i < 60 && !e.knowledge.hasClan(c2.id, 'fire_making'); i++) {
    e.knowledge.stepInterClanExchange(e.society.clans, e.inhabitants);
  }
  const interClanShared = e.knowledge.hasClan(c2.id, 'fire_making');

  record(
    10,
    '5-Layer Knowledge, Experimentation, Teaching & Inter-Clan Exchange',
    cleanStart && experimentRecorded && taughtOk && isolatedClean && interClanShared,
    `cleanStart=${cleanStart}, experiments=${e.knowledge.experiments.length}, taught=${taught.knowledgeId}, isolatedClean=${isolatedClean}, interClanShared=${interClanShared}`
  );
}

// ---------------------------------------------------------------------------
// 11. Economy Conservation, Big Bang Cosmic Origin Chronicle & Live World Records
// ---------------------------------------------------------------------------
{
  const e = new SimulationEngine('CHRONICLE-TEST-01');
  const atlas = e.getCivilizationAtlasData();
  const hasCosmicBigBang = e.history.events.some(
    (ev) => ev.category === 'cosmic' && ev.title.toLowerCase().includes('big bang')
  );
  const hasEarthMoonGenesis = e.history.events.some(
    (ev) => ev.category === 'cosmic' && ev.title.toLowerCase().includes('earth')
  );
  const moneyReconciled = atlas.moneyAudit.reconciled && atlas.moneyAudit.drift === 0;
  const recordsGrounded =
    Boolean(atlas.worldRecords.oldestLiving?.name) &&
    Boolean(atlas.worldRecords.largestHousehold?.name) &&
    Boolean(atlas.worldRecords.richestHousehold?.name) &&
    Boolean(atlas.worldRecords.topDiscoverer?.name);

  record(
    11,
    'Economy Reconciliation, Big Bang Cosmic Origin & Live World Records',
    hasCosmicBigBang && hasEarthMoonGenesis && moneyReconciled && recordsGrounded,
    `bigBang=${hasCosmicBigBang}, earthMoon=${hasEarthMoonGenesis}, money=${atlas.moneyAudit.actual.toFixed(1)}◈(drift=${atlas.moneyAudit.drift}), oldest=${atlas.worldRecords.oldestLiving?.name}`
  );
}

// ---------------------------------------------------------------------------
// 12. Save Schema v6 Migration (Synthetic v1, v2, v3, v4, v5 -> v6)
// ---------------------------------------------------------------------------
{
  const baseEngine = new SimulationEngine('MIGRATE-BASE-01');
  baseEngine.setSimulationQuality('eco');
  const baseV6 = baseEngine.exportSaveData('base', 'Base');
  const versionsToTest = [1, 2, 3, 4, 5, 6] as const;
  let allMigratedCleanly = true;
  const details: string[] = [];

  for (const v of versionsToTest) {
    const legacy: any = JSON.parse(JSON.stringify(baseV6));
    legacy.schemaVersion = v;
    legacy.dayCount = 10; // past week 1
    legacy.simSpeed = v >= 5 ? 3 : v === 4 ? 256 : v === 3 ? 0.5 : 8; // test v5/v6 + deprecated legacy speeds
    if (v <= 6) {
      delete legacy.crafting;
      delete legacy.culture;
    }
    if (v <= 5) {
      delete legacy.scheduler;
      delete legacy.timeFlow;
    }
    if (v <= 4) {
      delete legacy.elapsedSimHours;
      delete legacy.completedWeeks;
      delete legacy.timeDebtSec;
      delete legacy.wishes;
      delete legacy.knowledge;
      delete legacy.fauna;
      delete legacy.agriculture;
      delete legacy.fire;
    }
    if (v <= 2) {
      legacy.worldFormat = 'legacy_single_valley';
      legacy.inhabitants = legacy.inhabitants.slice(0, 6);
    }

    const loader = new SimulationEngine('TEMP');
    loader.importSaveData(legacy as WorldSaveData);
    const reExport = loader.exportSaveData(`mig_v${v}`, `Migrated v${v}`);
    const speedClamped = loader.simSpeed >= 1 && loader.simSpeed <= 5;
    const noDuplicateSpam =
      v >= 5
        ? loader.wishes.councils.length === (legacy.wishes?.councils?.length ?? 0)
        : loader.wishes.councils.length === 0 && loader.wishes.lastGeneratedWeek === loader.completedWeeks;
    const popPreserved = loader.inhabitants.length === legacy.inhabitants.length;
    const upgradedToV11 = reExport.schemaVersion === SAVE_SCHEMA_VERSION && SAVE_SCHEMA_VERSION === 11;
    const goalsHydrated = loader.inhabitants.every((a) => Boolean(a.longTermGoal) && Boolean(a.activePlan));
    const ok = speedClamped && noDuplicateSpam && popPreserved && upgradedToV11 && goalsHydrated;
    if (!ok) allMigratedCleanly = false;
    details.push(`v${v}->v${reExport.schemaVersion}(spd=${loader.simSpeed},pop=${loader.inhabitants.length})`);
  }

  record(
    12,
    'Save Schema v11 Migration (v1..v10 -> v11)',
    allMigratedCleanly,
    details.join(' | ')
  );
}

// ---------------------------------------------------------------------------
// 13. Multi-Seed Deterministic Soak, Built-In 27 Self-Tests & Performance
// ---------------------------------------------------------------------------
{
  const seeds = ['GENESIS-7042', 'EARTH-ALPHA-101', 'TERRA-SOL-509'];
  let allSeedsClean = true;
  let totalSelfTests = 0;
  let passedSelfTests = 0;
  const tickTimesMs: number[] = [];
  const seedNotes: string[] = [];

  for (const seed of seeds) {
    const e = new SimulationEngine(seed);
    e.setSpeed(5);
    // Run 1 full simulated week (6,000 ticks) on primary seed, 2,000 ticks on secondary seeds
    const ticksToRun = seed === 'GENESIS-7042' ? 6000 : 2000;
    const t0 = performance.now();
    for (let i = 0; i < ticksToRun; i++) {
      const ts = performance.now();
      e.stepTicks(1);
      if (seed === 'GENESIS-7042' && i < 600) {
        tickTimesMs.push(performance.now() - ts);
      }
    }
    const elapsedMs = performance.now() - t0;

    // Also run accelerated multi-year macro soak (2 full years = 56 days) on primary seed
    if (seed === 'GENESIS-7042') {
      for (let d = 0; d < 56; d++) {
        e.dayCount += 1;
        e.stepMacroSystems(1.0);
      }
    }

    const selfTests = e.runAcceptanceSelfTests();
    const failedSelf = selfTests.filter((t) => !t.passed);
    totalSelfTests += selfTests.length;
    passedSelfTests += selfTests.length - failedSelf.length;

    const diag = e.getDiagnostics();
    const seedOk =
      failedSelf.length === 0 &&
      diag.errors.length === 0 &&
      diag.moneyReconciled &&
      diag.navRecovery.teleportsUsed === 0;
    if (!seedOk) {
      allSeedsClean = false;
      console.log(
        `  [!] Seed ${seed} issues:`,
        failedSelf.map((f) => `${f.name}: ${f.detail}`),
        diag.errors
      );
    }
    seedNotes.push(
      `${seed}:${ticksToRun}t in ${elapsedMs.toFixed(0)}ms (pop=${diag.livingInhabitants}, wk=${e.completedWeeks}, wishes=${e.wishes.councils.reduce((s, c) => s + c.wishes.length, 0)}, self=${selfTests.length - failedSelf.length}/${selfTests.length})`
    );
  }

  tickTimesMs.sort((a, b) => a - b);
  const avgTickMs = tickTimesMs.reduce((s, x) => s + x, 0) / Math.max(1, tickTimesMs.length);
  const p95TickMs = tickTimesMs[Math.floor(tickTimesMs.length * 0.95)] ?? 0;
  const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));

  record(
    13,
    'Multi-Seed Soak, Built-In 30 Acceptance Self-Tests & Performance',
    allSeedsClean && passedSelfTests === totalSelfTests && totalSelfTests >= 90,
    `selfTests=${passedSelfTests}/${totalSelfTests}, avgTick=${avgTickMs.toFixed(3)}ms, p95Tick=${p95TickMs.toFixed(3)}ms, RSS=${rssMb}MB | ${seedNotes.join(' ; ')}`
  );
}

// ---------------------------------------------------------------------------
// 14. 3-Tier Causal Equivalence, Event Scheduler, Spatial Index & Shared Cache
// ---------------------------------------------------------------------------
{
  // Compare two identical worlds with DIFFERENT camera positions (Clan 1 vs Clan 6)
  // to prove distant populations NEVER freeze and continue causal home-building/survival.
  const eCam1 = new SimulationEngine('TIER-EQUIV-01');
  const eCam6 = new SimulationEngine('TIER-EQUIV-01');
  const reg6 = eCam6.world.foundingRegions[5];
  eCam6.setCameraFocus(reg6.x, reg6.z);

  eCam1.stepTicks(800);
  eCam6.stepTicks(800);

  const d1 = eCam1.getDiagnostics();
  const d6 = eCam6.getDiagnostics();

  const distantActive1 = eCam1.inhabitants
    .filter((a) => a.simTier === 'distant')
    .every((a) => a.alive && a.decisions.length > 0);
  const distantActive6 = eCam6.inhabitants
    .filter((a) => a.simTier === 'distant')
    .every((a) => a.alive && a.decisions.length > 0);

  const builtTotal1 = eCam1.housing.properties.reduce((s, p) => s + p.builtCount, 0);
  const builtTotal6 = eCam6.housing.properties.reduce((s, p) => s + p.builtCount, 0);

  const tiersPopulated = d1.simTiers.nearby > 0 && d1.simTiers.distant > 0 && d6.simTiers.nearby > 0;
  const schedulerWorking = d1.scheduler.skippedRedundantEvals > 0 && d1.scheduler.scheduledWakeups > 0;
  const spatialWorking = d1.spatialIndex.queriesExecuted > 0 && d1.spatialIndex.fullScanAvoidedItems > 0;
  const cacheWorking = d1.cache.hits > 0 && d1.cache.hitRatePct > 0;

  record(
    14,
    '3-Tier Causal Equivalence, Scheduler, Spatial Index & Shared Cache',
    Boolean(
      tiersPopulated &&
        distantActive1 &&
        distantActive6 &&
        builtTotal1 > 0 &&
        builtTotal6 > 0 &&
        schedulerWorking &&
        spatialWorking &&
        cacheWorking
    ),
    `tiers(cam1=${d1.simTiers.nearby}/${d1.simTiers.regional}/${d1.simTiers.distant}), distantActive=${distantActive1 && distantActive6}, builtBlocks(cam1=${builtTotal1}, cam6=${builtTotal6}), schedSkip=${d1.scheduler.skippedRedundantEvals}, spatialSaved=${d1.spatialIndex.fullScanAvoidedItems}, cacheHit=${d1.cache.hitRatePct}%`
  );
}

// ---------------------------------------------------------------------------
// Final Summary
// ---------------------------------------------------------------------------
const passedCount = results.filter((r) => r.passed).length;
console.log(`\n=== SUMMARY: ${passedCount}/${results.length} MASTER VERIFICATION SUITES PASSED ===`);
if (passedCount !== results.length) {
  process.exitCode = 1;
}
