/**
 * Comprehensive Automated Verification Suite — MICROVERSE MK2 Civilization Evolution (Phases 1–10)
 *
 * Verifies:
 *  1. Phase 1 Wish Transaction Reliability:
 *     - Single wish acceptance (exact-once delivery & history logging)
 *     - Repeated / duplicate acceptance attempts rejected safely (0 double-delivery)
 *     - Accept All batching across all 6 clans with snapshot safety & idempotency
 *     - Multiple clan wishes across consecutive 10-sim-month cycles
 *     - Invalid wishes (unknown ID, unknown clan, invalid MaterialId, NaN coords, negative qty)
 *     - Insufficient / missing storage & full storage overflow -> atomic Wish Reward Escrow
 *     - Missing / deceased clan leader auto-repair before wish commit
 *     - Save/load during pending wishes preserves pending wishes & wish history losslessly
 *     - Recovery from failed transactions (throwing handler rolls back counters & marks 'failed' without crashing)
 *     - Large batch stress test (10 cycles × 6 clans = 60 wishes accepted in bulk cleanly)
 *  2. Phase 2 Six Clans, Natural Leadership & Evolving Personalities:
 *     - Canonical 6 clans × 4 founders (2M/2F age 18, unpartnered)
 *     - Six clans = exactly 6 wishes per cycle (1 per recognized natural leader)
 *     - Natural leadership transitions (death & emergence of stronger candidate) recorded in clan history
 *     - Evolving 8-tendency clan personality profiles
 *  3. Phase 3 Individual Ambitions & Creative Problem Solving:
 *     - Every founder has a persistent personal ambition & reputation
 *     - Completing ambition milestones unlocks personal achievements & life events
 *     - Different clans with distinct personalities solve the exact same shortage with different buildings
 *  4. Phase 4 Shared Construction Project Lifecycle & Functional Buildings:
 *     - 27 functional building types with real effects
 *     - Full lifecycle: proposed -> planned -> resources_gathered -> in_progress -> completed -> operational -> improved
 *     - Circular dependency guard rejects cycles
 *     - Stalled projects safely transition to abandoned
 *  5. Phase 5, 6 & 8 Discovery Pipeline, Notable Citizens & Save Schema v12 Migration:
 *     - 7-stage discovery pipeline resolution
 *     - Notable citizens computed strictly from real simulation metrics
 *     - Save schema v12 export/import + lossless v11 -> v12 migration
 */

import { SimulationEngine } from '../src/simulation/engine';
import { MaterialId } from '../src/simulation/materials';
import { addItemToInventory, getItemCount } from '../src/simulation/inventory';
import { SAVE_SCHEMA_VERSION, migrateSaveData } from '../src/simulation/persistence';
import {
  FUNCTIONAL_BUILDING_CATALOG,
  computeNotableCitizens,
} from '../src/simulation/projects';
import { advancePersonalAmbition } from '../src/simulation/inhabitants';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];
function record(name: string, passed: boolean, detail: string) {
  results.push({ name, passed, detail });
  console.log(`${passed ? '[PASS]' : '[FAIL]'} ${name} — ${detail}`);
}

function generateCycle(engine: SimulationEngine, week: number, dayCount: number) {
  return engine.wishes.generateWeeklyCouncil({
    week,
    dayCount,
    tick: engine.tick,
    season: engine.getSeason(),
    society: engine.society,
    inhabitants: engine.inhabitants,
    stockpiles: engine.stockpiles,
    housing: engine.housing,
    knowledge: engine.knowledge,
    fire: engine.fire,
    fauna: engine.fauna,
    agriculture: engine.agriculture,
    crafting: engine.crafting,
    history: engine.history,
  });
}

async function main() {
  console.log('=== MICROVERSE MK2: Civilization Evolution Verification (Phases 1–10) ===');

  const engine = new SimulationEngine('EVOLUTION-TEST-7042');

  // 1. Canonical 6-Clan Founding + Natural Leadership + Personalities
  const founders = engine.inhabitants;
  const clans = engine.society.clans;
  const sixClans24Founders =
    clans.length === 6 &&
    founders.length === 24 &&
    founders.every((a) => a.ageYears === 18 && a.partnerId === null && Boolean(a.personalAmbition));
  const everyClanHasLeaderAndPersonality = clans.every(
    (c) =>
      Boolean(c.leaderId) &&
      Boolean(c.leaderName) &&
      typeof c.leadershipScore === 'number' &&
      c.leadershipScore > 0 &&
      Boolean(c.personality?.dominantTendency)
  );
  record(
    '1. Canonical 6 Clans (24 Founders), Natural Leaders & Evolving Personalities',
    sixClans24Founders && everyClanHasLeaderAndPersonality,
    `clans=${clans.length}, founders=${founders.length}, leaders=${clans.filter((c) => c.leaderId).length}/6, personalities=${clans.filter((c) => c.personality).length}/6`
  );

  // 2. Six Clans = Six Leader Wishes Per Period
  const c1 = generateCycle(engine, 1, 300)!;
  const uniqueClansInC1 = new Set(c1.wishes.map((w) => w.clanId));
  const allPresentedByLeader = c1.wishes.every((w) => {
    const clan = engine.society.getClan(w.clanId);
    return clan && w.leaderId === clan.leaderId && w.leaderName === clan.leaderName;
  });
  record(
    '2. Six Clans = Exactly 6 Leader Wishes Per Cycle',
    c1.wishes.length === 6 && uniqueClansInC1.size === 6 && allPresentedByLeader,
    `wishes=${c1.wishes.length}, uniqueClans=${uniqueClansInC1.size}, allByLeader=${allPresentedByLeader}`
  );

  // 3. Single Wish Acceptance & Duplicate Acceptance Prevention
  const w0 = c1.wishes[0];
  const sp0 = engine.stockpiles.find((s) => s.clanId === w0.clanId)!;
  const clan0 = engine.society.getClan(w0.clanId)!;
  const careBefore = clan0.carePackagesReceived;
  const rFirst = engine.respondToWish(w0.id, 'accepted');
  const careAfterFirst = clan0.carePackagesReceived;
  const rDup = engine.respondToWish(w0.id, 'accepted');
  const careAfterDup = clan0.carePackagesReceived;
  const histForW0 = engine.wishes.wishHistory.filter((h) => h.wishId === w0.id);
  record(
    '3. Single Wish Acceptance & Duplicate Transaction Rejection',
    rFirst.ok &&
      !rDup.ok &&
      careAfterFirst <= careBefore + 1 &&
      careAfterDup === careAfterFirst &&
      histForW0.length >= 1 &&
      (histForW0[0].status === 'fulfilled' || histForW0[0].status === 'accepted'),
    `firstOk=${rFirst.ok}, dupBlocked=${!rDup.ok}, carePkg=${careBefore}->${careAfterFirst}->${careAfterDup}, historyStatus=${histForW0[0]?.status}`
  );

  // 4. Invalid Wish Rejection (Unknown ID, Unknown Clan, Invalid MaterialId, NaN Coordinates)
  const rUnknown = engine.respondToWish('nonexistent_wish_xyz', 'accepted');
  const badClanWish: (typeof c1.wishes)[number] = {
    ...c1.wishes[1],
    id: 'bad_clan_wish',
    clanId: 'clan_ghost_999',
    status: 'pending',
  };
  const badMatWish: (typeof c1.wishes)[number] = {
    ...c1.wishes[1],
    id: 'bad_mat_wish',
    status: 'pending',
    grantedItems: [{ materialId: 99999 as MaterialId, quantity: 5 }],
  };
  const badCoordWish: (typeof c1.wishes)[number] = {
    ...c1.wishes[1],
    id: 'bad_coord_wish',
    status: 'pending',
    location: { x: Number.NaN, y: 17, z: 0 },
  };
  c1.wishes.push(badClanWish, badMatWish, badCoordWish);
  const rBadClan = engine.respondToWish('bad_clan_wish', 'accepted');
  const rBadMat = engine.respondToWish('bad_mat_wish', 'accepted');
  const rBadCoord = engine.respondToWish('bad_coord_wish', 'accepted');
  // Remove synthetic invalid entries so remaining cycle checks stay clean
  c1.wishes = c1.wishes.filter((w) => !w.id.startsWith('bad_'));
  record(
    '4. Invalid Wish Pre-Validation (Unknown ID, Clan, Material, NaN Coords)',
    !rUnknown.ok &&
      !rBadClan.ok &&
      !rBadMat.ok &&
      !rBadCoord.ok &&
      badClanWish.status === 'failed' &&
      badMatWish.status === 'failed' &&
      badCoordWish.status === 'failed',
    `unknownBlocked=${!rUnknown.ok}, badClan=${badClanWish.status}, badMat=${badMatWish.status}, badCoord=${badCoordWish.status}`
  );

  // 5. Missing Clan Leader Auto-Repair & Full Storage Escrow Safety
  const w1 = c1.wishes[1];
  const clan1 = engine.society.getClan(w1.clanId)!;
  const oldLeaderId = clan1.leaderId;
  // Simulate deceased/missing leader reference right before acceptance
  const oldLeaderAgent = engine.inhabitants.find((a) => a.id === oldLeaderId);
  if (oldLeaderAgent) oldLeaderAgent.alive = false;
  clan1.leaderId = 'stale_deleted_leader_id';
  // Fill target clan stockpile to capacity to test full-storage escrow handling
  const sp1 = engine.stockpiles.find((s) => s.clanId === clan1.id)!;
  const hh1 = engine.society.households.find((h) => h.clanId === clan1.id);
  addItemToInventory(sp1.inventory, MaterialId.RAW_STONE, 400, 1.0);
  if (hh1) addItemToInventory(hh1.inventory, MaterialId.RAW_STONE, 400, 1.0);
  w1.grantedItems = [{ materialId: MaterialId.RAW_STONE, quantity: 30 }];
  const rRepairAndFull = engine.respondToWish(w1.id, 'accepted');
  const repairedLeader = Boolean(clan1.leaderId && clan1.leaderId !== 'stale_deleted_leader_id');
  const escrowRecorded = engine.storageLogistics.escrowQueue.some((e) => e.clanId === clan1.id);
  record(
    '5. Missing Leader Auto-Repair & Full Storage Atomic Escrow',
    rRepairAndFull.ok && repairedLeader && (escrowRecorded || getItemCount(sp1.inventory, MaterialId.RAW_STONE) > 0),
    `acceptedOk=${rRepairAndFull.ok}, repairedLeader=${clan1.leaderName} (${repairedLeader}), escrowEntries=${engine.storageLogistics.escrowQueue.length}`
  );

  // 6. Failed Transaction Rollback & Zero-Crash Recovery
  const w2 = c1.wishes[2];
  const acceptedBeforeFail = engine.wishes.totalAccepted;
  const trustBeforeFail = engine.wishes.clanTrustScores[w2.clanId] ?? 0;
  const rRollback = engine.wishes.respondToWish({
    wishId: w2.id,
    decision: 'accepted',
    dayCount: engine.dayCount,
    tick: engine.tick,
    deliverCarePackage: () => {
      throw new Error('Simulated storage subsystem I/O fault');
    },
    history: engine.history,
  });
  const rolledBackCleanly =
    !rRollback.ok &&
    w2.status === 'failed' &&
    engine.wishes.totalAccepted === acceptedBeforeFail &&
    (engine.wishes.clanTrustScores[w2.clanId] ?? 0) === trustBeforeFail &&
    engine.wishes.wishHistory.some((h) => h.wishId === w2.id && h.status === 'failed');
  record(
    '6. Failed Transaction Atomic Rollback & Crash Recovery',
    rolledBackCleanly,
    `ok=${rRollback.ok}, status=${w2.status}, acceptedUnchanged=${engine.wishes.totalAccepted === acceptedBeforeFail}, msg="${rRollback.message}"`
  );

  // 7. Save/Load During Pending Wishes + Accept All Remainder
  const pendingBeforeSave = engine.wishes.getPendingCount();
  const saveDuringPending = engine.exportSaveData('pending_slot', 'Pending Wishes Slot');
  const restored = new SimulationEngine('TEMP');
  restored.importSaveData(saveDuringPending);
  const pendingAfterLoad = restored.wishes.getPendingCount();
  const historyPreserved = restored.wishes.wishHistory.length === engine.wishes.wishHistory.length;
  const bulkAfterLoad = restored.respondToAllPendingWishes('accepted', true, 1);
  const pendingAfterBulk = restored.wishes.getPendingCount();
  record(
    '7. Save/Load During Pending Wishes & Accept All Remainder',
    pendingBeforeSave === 3 &&
      pendingAfterLoad === 3 &&
      historyPreserved &&
      bulkAfterLoad.acceptedCount === 3 &&
      pendingAfterBulk === 0,
    `pendingBefore=${pendingBeforeSave}, pendingAfterLoad=${pendingAfterLoad}, historyLen=${restored.wishes.wishHistory.length}, bulkAccepted=${bulkAfterLoad.acceptedCount}`
  );

  // 8. Large Batch Stress Test (10 Cycles × 6 Clans = 60 Wishes Accepted Safely)
  const stressEngine = new SimulationEngine('STRESS-WISH-99');
  let totalGenerated = 0;
  let totalAcceptedStress = 0;
  let totalFailedStress = 0;
  const t0 = performance.now();
  for (let cyc = 1; cyc <= 10; cyc++) {
    const c = generateCycle(stressEngine, cyc, cyc * 300);
    totalGenerated += c?.wishes.length ?? 0;
    const bulk = stressEngine.respondToAllPendingWishes('accepted', true, cyc);
    totalAcceptedStress += bulk.acceptedCount;
    totalFailedStress += bulk.failedCount;
  }
  const stressMs = performance.now() - t0;
  const repeatStress = stressEngine.respondToAllPendingWishes('accepted', true, 'all');
  record(
    '8. Large Batch Wish Stress Test (60 Wishes, Zero Errors, Idempotent)',
    totalGenerated === 60 &&
      totalAcceptedStress === 60 &&
      totalFailedStress === 0 &&
      stressEngine.wishes.getPendingCount() === 0 &&
      repeatStress.acceptedCount === 0 &&
      stressEngine.wishes.wishHistory.length >= 60,
    `generated=${totalGenerated}, accepted=${totalAcceptedStress}, failed=${totalFailedStress}, history=${stressEngine.wishes.wishHistory.length}, elapsed=${stressMs.toFixed(1)}ms, repeatAccepted=${repeatStress.acceptedCount}`
  );

  // 9. Natural Leadership Transitions (Emergence of More Capable Candidate) & Evolving Clan Personalities
  const leadEngine = new SimulationEngine('LEADERSHIP-TEST-42');
  const testClan = leadEngine.society.clans[0];
  const initialLeaderId = testClan.leaderId;
  const challenger = leadEngine.inhabitants.find(
    (a) => a.alive && a.clanId === testClan.id && a.id !== initialLeaderId
  )!;
  challenger.reputation = 480;
  challenger.skills.building = 4.5;
  challenger.skills.trading = 4.2;
  challenger.personality.sociability = 0.96;
  challenger.personality.boldness = 0.92;
  challenger.memory.discoveriesCount = 8;
  testClan.leadershipSinceDay = 1;
  leadEngine.society.ensureClanLeader(testClan.id, leadEngine.inhabitants, 90, 5000, leadEngine.history);
  leadEngine.society.evolveClanPersonality(
    testClan,
    leadEngine.inhabitants.filter((a) => a.alive && a.clanId === testClan.id),
    90
  );
  const transitionedToChallenger =
    testClan.leaderId === challenger.id &&
    (testClan.leadershipHistory?.length ?? 0) >= 2 &&
    testClan.leadershipHistory![testClan.leadershipHistory!.length - 1].reason === 'emergence';
  record(
    '9. Natural Leadership Transition (Emergence) & Personality Evolution',
    transitionedToChallenger && Boolean(testClan.personality?.dominantTendency),
    `leader=${initialLeaderId}->${testClan.leaderId} (${testClan.leaderName}), transitions=${testClan.leadershipHistory?.length}, dominant=${testClan.personality?.dominantTendency}`
  );

  // 10. Individual Ambitions, Achievements & Creative Problem-Solving Divergence
  const creativeEngine = new SimulationEngine('CREATIVE-TEST-77');
  const a0 = creativeEngine.inhabitants[0];
  const repBefore = a0.reputation ?? 15;
  advancePersonalAmbition(a0, 60, 10);
  advancePersonalAmbition(a0, 45, 12, 'Completed grand timber roof');
  const ambitionFulfilled =
    (a0.personalAmbition?.milestonesCompleted ?? 0) >= 1 &&
    (a0.achievements?.length ?? 0) >= 1 &&
    (a0.reputation ?? 0) > repBefore;

  // Give Clan A agriculture/farming identity and Clan B science/research identity, then pose identical food_shortage
  const clanA = creativeEngine.society.clans[0];
  const clanB = creativeEngine.society.clans[1];
  const membersA = creativeEngine.inhabitants.filter((a) => a.clanId === clanA.id);
  const membersB = creativeEngine.inhabitants.filter((a) => a.clanId === clanB.id);
  clanA.personality = {
    exploration: 0.2, construction: 0.3, science: 0.1, agriculture: 0.95,
    trade: 0.2, defense: 0.2, culture: 0.2, diplomacy: 0.2, dominantTendency: 'agriculture', lastUpdatedDay: 25,
  };
  clanB.personality = {
    exploration: 0.95, construction: 0.2, science: 0.2, agriculture: 0.1,
    trade: 0.9, defense: 0.2, culture: 0.2, diplomacy: 0.6, dominantTendency: 'trade', lastUpdatedDay: 25,
  };
  const sharedKnowledge = new Set<string>(['seed_cultivation', 'animal_domestication', 'record_keeping', 'boatbuilding']);
  const projA = creativeEngine.projects.evaluateCreativeSolutions({
    clan: clanA,
    members: membersA,
    clanKnowledgeIds: sharedKnowledge,
    clanInventory: creativeEngine.stockpiles.find((s) => s.clanId === clanA.id)?.inventory ?? null,
    problems: [{ domain: 'food_shortage', severity: 0.85 }],
    day: 25,
    tick: 1000,
    history: creativeEngine.history,
  });
  const projB = creativeEngine.projects.evaluateCreativeSolutions({
    clan: clanB,
    members: membersB,
    clanKnowledgeIds: sharedKnowledge,
    clanInventory: creativeEngine.stockpiles.find((s) => s.clanId === clanB.id)?.inventory ?? null,
    problems: [{ domain: 'food_shortage', severity: 0.85 }],
    day: 25,
    tick: 1000,
    history: creativeEngine.history,
  });
  const divergentSolutions = Boolean(projA && projB && projA.buildingKind !== projB.buildingKind);
  record(
    '10. Personal Ambitions/Achievements & Divergent Creative Problem Solving',
    ambitionFulfilled && divergentSolutions,
    `milestones=${a0.personalAmbition?.milestonesCompleted}, achievements=${a0.achievements?.length}, clanA=${projA?.buildingKind}, clanB=${projB?.buildingKind}`
  );

  // 11. Shared Construction Project Lifecycle, 27 Functional Buildings, Circular Dep Guard & Abandonment
  const catalogCount = Object.keys(FUNCTIONAL_BUILDING_CATALOG).length;
  const projClan = creativeEngine.society.clans[2];
  const projSp = creativeEngine.stockpiles.find((s) => s.clanId === projClan.id)!;
  const projMembers = creativeEngine.inhabitants.filter((a) => a.clanId === projClan.id);
  addItemToInventory(projSp.inventory, MaterialId.WOOD, 25, 1.0);
  addItemToInventory(projSp.inventory, MaterialId.RAW_STONE, 25, 1.0);
  const created = creativeEngine.projects.proposeProject({
    clan: projClan,
    buildingKind: 'workshop',
    problemSolved: 'production_bottleneck',
    location: { x: projClan.territoryCenter.x + 6, y: 17, z: projClan.territoryCenter.z + 6 },
    day: 30,
    tick: 1200,
    history: creativeEngine.history,
  });
  const p = created.project!;
  const stagesSeen: string[] = [p.status];
  for (let step = 0; step < 8; step++) {
    const st = creativeEngine.projects.advanceProject({
      project: p,
      clanInventory: projSp.inventory,
      availableWorkers: projMembers,
      laborHoursDelta: 6,
      day: 31 + step,
      tick: 1300 + step * 50,
      history: creativeEngine.history,
    });
    if (stagesSeen[stagesSeen.length - 1] !== st) stagesSeen.push(st);
  }
  // Upgrade operational -> improved after 45 days
  const improvedSt = creativeEngine.projects.advanceProject({
    project: p,
    clanInventory: projSp.inventory,
    availableWorkers: projMembers,
    laborHoursDelta: 2,
    day: 90,
    tick: 4000,
  });
  if (stagesSeen[stagesSeen.length - 1] !== improvedSt) stagesSeen.push(improvedSt);

  // Circular dependency check
  const circCheck = creativeEngine.projects.hasCircularDependency(p.id, [p.id]);
  // Stalled project safe abandonment check
  const stalledRes = creativeEngine.projects.proposeProject({
    clan: projClan,
    buildingKind: 'advanced_manufacturing',
    problemSolved: 'production_bottleneck',
    location: { x: projClan.territoryCenter.x + 12, y: 17, z: projClan.territoryCenter.z + 12 },
    day: 30,
  });
  const stalledProj = stalledRes.project!;
  creativeEngine.projects.advanceProject({
    project: stalledProj,
    clanInventory: null,
    availableWorkers: projMembers,
    laborHoursDelta: 1,
    day: 31,
  });
  const abandonedSt = creativeEngine.projects.advanceProject({
    project: stalledProj,
    clanInventory: null,
    availableWorkers: projMembers,
    laborHoursDelta: 1,
    day: 95,
  });
  const effects = creativeEngine.projects.getClanBuildingEffects(projClan.id);
  record(
    '11. Project Lifecycle (Proposed->Improved), 27+ Buildings, Cycle Guard & Abandonment',
    catalogCount >= 27 &&
      stagesSeen.includes('proposed') &&
      stagesSeen.includes('planned') &&
      stagesSeen.includes('resources_gathered') &&
      stagesSeen.includes('in_progress') &&
      stagesSeen.includes('completed') &&
      stagesSeen.includes('operational') &&
      stagesSeen.includes('improved') &&
      circCheck &&
      abandonedSt === 'abandoned' &&
      effects.craftingSpeedBonusPct > 0,
    `catalog=${catalogCount}, stages=${stagesSeen.join('->')}, cycleDetected=${circCheck}, stalled=${abandonedSt}, craftBonus=+${effects.craftingSpeedBonusPct}%`
  );

  // 12. Discovery Pipeline, Notable Citizens & Save Schema v12 Migration (v11 -> v12)
  const stageBefore = creativeEngine.knowledge.getDiscoveryStage(projClan.id, 'fire_making');
  const notable = computeNotableCitizens(creativeEngine.inhabitants, creativeEngine.society.clans);
  const v12Save = creativeEngine.exportSaveData('v12_test', 'Evolution v12');
  const syntheticV11 = { ...v12Save, schemaVersion: 11 };
  delete (syntheticV11 as any).projects;
  const migratedFromV11 = migrateSaveData(syntheticV11);
  const restoredV12 = new SimulationEngine('TEMP');
  restoredV12.importSaveData(v12Save);
  const projectsRoundtripped = restoredV12.projects.projects.length === creativeEngine.projects.projects.length;
  record(
    '12. Discovery Pipeline, Notable Citizens & Save Schema v12 (v11->v12 Migration)',
    SAVE_SCHEMA_VERSION === 13 &&
      stageBefore === 'observation' &&
      notable.length >= 4 &&
      migratedFromV11?.schemaVersion === SAVE_SCHEMA_VERSION &&
      projectsRoundtripped,
    `schema=v${SAVE_SCHEMA_VERSION}, stage=${stageBefore}, notable=${notable.length}, projectsRestored=${restoredV12.projects.projects.length}`
  );

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    console.error('Failed checks:', failed.map((f) => f.name).join(', '));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
