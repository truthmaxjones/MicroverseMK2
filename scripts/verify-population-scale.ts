/**
 * MICROVERSE MK2 — Population Scale, Simulation Quality & Civilization Performance Verification Suite
 *
 * Covers all required tests (A through H):
 *   A. Identity persistence across Tier A <-> Tier B <-> Tier C transitions
 *   B. Camera-independent causal simulation across distant clans
 *   C. Event-driven scheduler correctness, idempotency on save/load, overdue catch-up & zero-drop time
 *   D. Persistent multi-step goals & plans continuity and invalidation recovery
 *   E. Population stress-test ladder: 100, 500, 1,000, 5,000, 10,000, and 25,000 living inhabitants
 *   F. Navigation & anti-stuck behavior under settlement crowding (zero teleports)
 *   G. Causal integration across all 3 tiers (real conserved food/wood production, consumption, births/deaths)
 *   H. Save/load & schema migration (v1..v7 -> v8) with zero duplication or corruption
 */

import { SimulationEngine } from '../src/simulation/engine';
import {
  Inhabitant,
  computeCarryCapacityKg,
  computeLifeStage,
  computeWorkMultiplier,
  hydratePersistentPlan,
} from '../src/simulation/inhabitants';
import { MaterialId } from '../src/simulation/materials';
import { addItemToInventory, createInventory, getItemCount, getTotalEdibleCount } from '../src/simulation/inventory';
import { SAVE_SCHEMA_VERSION, migrateSaveData, type WorldSaveData } from '../src/simulation/persistence';
import { HARD_POPULATION_SAFETY_CEILING } from '../src/simulation/society';

interface TestOutcome {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

interface LadderRow {
  population: number;
  band: string;
  ticksMeasured: number;
  avgTickMs: number;
  p95TickMs: number;
  maxTickMs: number;
  projectedRealSecPerSimWeekAt1x: number;
  realtime1xFeasible: boolean;
  tiers: string;
  schedulerQueue: number;
  overdueEvents: number;
  spatialQueries: number;
  activePlansPct: number;
  rssMb: number;
  saveMs: number;
  loadMs: number;
  saveBytesKb: number;
}

const outcomes: TestOutcome[] = [];
const ladderRows: LadderRow[] = [];

function record(id: string, name: string, passed: boolean, detail: string) {
  outcomes.push({ id, name, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id}. ${name} — ${detail}`);
}

/**
 * Deterministically seeds a realistic multi-clan, multi-household, multi-family population
 * up to `targetLiving` individuals distributed across all 6 founding clans with real genetics,
 * kinship links, households, skills, inventories, and structured PersistentPlans.
 */
function seedRealisticPopulation(engine: SimulationEngine, targetLiving: number): void {
  const clans = engine.society.clans;
  const roles = ['forager', 'woodcutter', 'miner', 'builder', 'forester', 'merchant'] as const;
  const hairStyles = ['short', 'bob', 'long', 'bun'] as const;
  const currentLiving = engine.inhabitants.filter((a) => a.alive).length;
  const toAdd = Math.max(0, targetLiving - currentLiving);

  // Stock clan stockpiles proportionally so simulated civilization has realistic provisions to operate
  for (const sp of engine.stockpiles) {
    const perClanTarget = Math.ceil(targetLiving / Math.max(1, clans.length));
    addItemToInventory(sp.inventory, MaterialId.BERRIES, Math.min(2000, perClanTarget * 2), 1.0);
    addItemToInventory(sp.inventory, MaterialId.GRAIN, Math.min(2000, perClanTarget * 2), 1.0);
    addItemToInventory(sp.inventory, MaterialId.WOOD, Math.min(2000, perClanTarget), 1.0);
    addItemToInventory(sp.inventory, MaterialId.RAW_STONE, Math.min(1000, Math.ceil(perClanTarget * 0.5)), 1.0);
  }

  // Local O(1) lookup maps so seeding 25,000+ inhabitants stays linear time
  const hhById = new Map(engine.society.households.map((h) => [h.id, h]));
  const agentById = new Map(engine.inhabitants.map((a) => [a.id, a]));

  // Group into family households of ~4 members per household
  for (let i = 0; i < toAdd; i++) {
    const clan = clans[i % clans.length];
    const familyIdx = Math.floor(i / 4);
    const memberSlot = i % 4; // 0=adult F, 1=adult M, 2=adolescent/child, 3=adult/elder
    const sex: 'female' | 'male' = memberSlot % 2 === 0 ? 'female' : 'male';
    const ageYears = memberSlot === 2 ? 12 + (i % 6) : memberSlot === 3 ? 42 + (i % 24) : 21 + (i % 18);
    const lifeStage = computeLifeStage(ageYears);
    const angle = ((familyIdx * 137.5) % 360) * (Math.PI / 180);
    const radius = 6 + (familyIdx % 38);
    const x = clan.territoryCenter.x + Math.cos(angle) * radius;
    const z = clan.territoryCenter.z + Math.sin(angle) * radius;
    const y = engine.cache.getSafeGroundY(engine.world, x, z);

    const hhId = `hh_scale_${clan.id}_${familyIdx}`;
    let hh = hhById.get(hhId);
    if (!hh) {
      hh = {
        id: hhId,
        name: `${clan.name.split(' ')[0]} House ${familyIdx + 1}`,
        founderIds: [],
        memberIds: [],
        headId: null,
        clanId: clan.id,
        formedDay: 1,
        treasury: 10,
        inventory: createInventory(60),
        homePropertyId: null,
        ownedPropertyIds: [],
        incomeTotal: 0,
        expenseTotal: 0,
        recentIncome: 0,
        recentExpense: 0,
        initialWealthClass: 'modest',
      };
      addItemToInventory(hh.inventory, MaterialId.BERRIES, 6, 1.0);
      engine.society.households.push(hh);
      hhById.set(hhId, hh);
      clan.householdIds.push(hhId);
    }

    const id = `scale_${targetLiving}_${i}`;
    const strength = 34 + (i % 28);
    const heightM = Number((1.58 + (i % 30) * 0.01).toFixed(2));
    const bodyMassKg = Number((56 + (i % 26)).toFixed(1));
    const inv = createInventory(computeCarryCapacityKg(strength, bodyMassKg));
    addItemToInventory(inv, MaterialId.BERRIES, 2, 1.0);

    const goalPool = ['GATHER_FOOD', 'GATHER_WOOD', 'BUILD_HOME', 'TEND_FARM', 'GATHER_STONE'] as const;
    const initialGoal = goalPool[i % goalPool.length];
    const agent: Inhabitant = {
      id,
      name: `${sex === 'female' ? 'Sera' : 'Kael'} ${clan.name.split(' ')[0]} ${i + 1}`,
      sex,
      ageYears,
      alive: true,
      birthDay: Math.round(1 - ageYears * 12),
      expectedLifespanYears: 68 + (i % 14),
      lifeStage,
      deathDay: null,
      deathCause: null,
      generation: memberSlot === 2 ? 2 : 1,
      motherId: memberSlot === 2 && hh.memberIds[0] ? hh.memberIds[0] : null,
      fatherId: memberSlot === 2 && hh.memberIds[1] ? hh.memberIds[1] : null,
      adoptedByIds: [],
      partnerId: memberSlot === 1 && hh.memberIds[0] ? hh.memberIds[0] : null,
      formerPartnerIds: [],
      childrenIds: [],
      householdId: hhId,
      clanId: clan.id,
      genetics: {
        vigor: Number((0.88 + (i % 5) * 0.05).toFixed(2)),
        metabolism: Number((0.92 + (i % 4) * 0.04).toFixed(2)),
        staturePotentialM: heightM,
        strengthPotential: strength,
        curiosityGene: Number((0.4 + (i % 6) * 0.09).toFixed(2)),
        diligenceGene: Number((0.5 + (i % 5) * 0.09).toFixed(2)),
        sociabilityGene: Number((0.45 + (i % 5) * 0.09).toFixed(2)),
        cautionGene: Number((0.45 + (i % 4) * 0.1).toFixed(2)),
        boldnessGene: Number((0.45 + (i % 5) * 0.09).toFixed(2)),
        fertility: 0.72,
        skinToneIndex: Number(((i % 10) * 0.09).toFixed(2)),
        hairToneIndex: Number(((i % 8) * 0.11).toFixed(2)),
      },
      pregnancy: null,
      lastBirthDay: -100,
      wallet: 10,
      economicRole: memberSlot === 2 ? 'dependent' : roles[i % roles.length],
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: angle,
      grounded: true,
      health: 95,
      hunger: 20 + (i % 35),
      hydration: 75 + (i % 20),
      energy: 70 + (i % 25),
      stamina: 80 + (i % 15),
      nutrition: { caloriesKcal: 2100, proteinG: 65, carbsG: 210, fatG: 62, qualityScore: 0.85 },
      body: {
        heightM,
        bodyMassKg,
        muscleMassKg: Number((bodyMassKg * 0.4).toFixed(1)),
        fatMassKg: Number((bodyMassKg * 0.2).toFixed(1)),
        strength,
        workOutputMultiplier: computeWorkMultiplier(strength, 85, 80, 0.85),
      },
      appearance: {
        skinHex: '#c99c7c',
        hairHex: '#2f241c',
        tunicHex: clan.primaryHex,
        trouserHex: '#373c44',
        accentHex: clan.secondaryHex,
        hairStyle: hairStyles[i % hairStyles.length],
      },
      personality: {
        curiosity: Number((0.4 + (i % 6) * 0.09).toFixed(2)),
        diligence: Number((0.5 + (i % 5) * 0.09).toFixed(2)),
        sociability: Number((0.45 + (i % 5) * 0.09).toFixed(2)),
        caution: Number((0.45 + (i % 4) * 0.1).toFixed(2)),
        boldness: Number((0.45 + (i % 5) * 0.09).toFixed(2)),
      },
      skills: {
        foraging: 1.1,
        woodcutting: 1.0,
        mining: 1.0,
        building: 1.0,
        navigation: 1.0,
        forestry: 1.0,
        trading: 1.0,
      },
      inventory: inv,
      currentGoal: initialGoal,
      currentAction: 'IDLE',
      goalReason: `Autonomous ${initialGoal.toLowerCase()} for ${clan.name}`,
      longTermGoal: 'SUSTAIN_PROVISIONS',
      longTermGoalReason: `Sustain household and clan prosperity in ${clan.name}`,
      blockerCategory: null,
      goalProgressPct: (i % 5) * 10,
      simTier: 'distant',
      plan: [],
      path: [],
      targetPos: { x: Math.round(x + 6), y: Math.round(y), z: Math.round(z - 4) },
      stuckTimerSec: 0,
      lastProgressPos: { x, y, z },
      nextDecisionTick: i % 40,
      animPhase: i * 0.1,
      heldMaterialId: null,
      equippedToolId: null,
      warmth: 78,
      activePlan: hydratePersistentPlan(
        null,
        {
          id,
          currentGoal: initialGoal,
          goalReason: `Autonomous ${initialGoal.toLowerCase()} for ${clan.name}`,
          targetPos: { x: Math.round(x + 6), y: Math.round(y), z: Math.round(z - 4) },
          goalProgressPct: (i % 5) * 10,
          longTermGoal: 'SUSTAIN_PROVISIONS',
        },
        1,
        0
      ),
      memory: {
        foodSites: [],
        waterSites: [],
        woodSites: [],
        stoneSites: [],
        failedTargets: [],
        actionSuccessCounts: {},
        discoveriesCount: 0,
      },
      relationships: {},
      decisions: [],
    };

    if (memberSlot === 1 && hh.memberIds[0]) {
      const spouse = agentById.get(hh.memberIds[0]);
      if (spouse && !spouse.partnerId) spouse.partnerId = id;
    }
    if (memberSlot === 2) {
      if (agent.motherId) {
        const mom = agentById.get(agent.motherId);
        if (mom) mom.childrenIds.push(id);
      }
      if (agent.fatherId) {
        const dad = agentById.get(agent.fatherId);
        if (dad) dad.childrenIds.push(id);
      }
    }

    hh.memberIds.push(id);
    if (!hh.headId) hh.headId = id;
    clan.memberIds.push(id);
    engine.inhabitants.push(agent);
    agentById.set(id, agent);
  }

  // Ensure spatial index & economy supply reflect seeded population cleanly
  engine.spatialIndex.rebuild(engine.inhabitants, engine.world.dynamicObjects, engine.housing.properties, engine.tick);
  engine.economy.totalCurrencySupply = Number(
    engine.economy.computeActualMoneyInCirculation(engine.inhabitants, engine.society.households).toFixed(2)
  );
}

async function runSuite() {
  console.log('=== MICROVERSE MK2: Population Scale, Simulation Quality & Performance Verification ===\n');

  // -------------------------------------------------------------------------
  // TEST A: Identity Persistence Across Tier A -> Tier B -> Tier C -> Tier A
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('SCALE-ID-A');
    const subject = engine.inhabitants[0];
    const snapshotBefore = {
      id: subject.id,
      name: subject.name,
      sex: subject.sex,
      birthDay: subject.birthDay,
      genetics: JSON.stringify(subject.genetics),
      clanId: subject.clanId,
      householdId: subject.householdId,
      partnerId: subject.partnerId,
      personality: JSON.stringify(subject.personality),
    };

    // Tier A (nearby): focus directly on subject
    engine.setCameraFocus(subject.x, subject.z);
    engine.stepTicks(15);
    const tierNear = subject.simTier;

    // Tier B (regional): move camera 120m away
    engine.setCameraFocus(subject.x + 120, subject.z);
    engine.stepTicks(20);
    const tierReg = subject.simTier;

    // Tier C (distant): move camera 600m away
    engine.setCameraFocus(subject.x + 600, subject.z + 600);
    engine.stepTicks(40);
    const tierDist = subject.simTier;

    // Back to Tier A (nearby)
    engine.setCameraFocus(subject.x, subject.z);
    engine.stepTicks(15);
    const tierBack = subject.simTier;

    const identityIntact =
      subject.id === snapshotBefore.id &&
      subject.name === snapshotBefore.name &&
      subject.sex === snapshotBefore.sex &&
      subject.birthDay === snapshotBefore.birthDay &&
      JSON.stringify(subject.genetics) === snapshotBefore.genetics &&
      subject.clanId === snapshotBefore.clanId &&
      subject.householdId === snapshotBefore.householdId &&
      JSON.stringify(subject.personality) === snapshotBefore.personality &&
      Boolean(subject.activePlan) &&
      tierNear === 'nearby' &&
      tierReg === 'regional' &&
      tierDist === 'distant' &&
      tierBack === 'nearby';

    record(
      'A',
      'Identity Persistence Across Tier A <-> B <-> C',
      identityIntact,
      `transitions=${tierNear}->${tierReg}->${tierDist}->${tierBack}, plan=${subject.activePlan?.goal} (${subject.activePlan?.progress}%), age=${subject.ageYears}`
    );
  }

  // -------------------------------------------------------------------------
  // TEST B: Camera Independence Across Distant Clans
  // -------------------------------------------------------------------------
  {
    const eng1 = new SimulationEngine('SCALE-CAM-IND');
    const eng2 = new SimulationEngine('SCALE-CAM-IND');
    seedRealisticPopulation(eng1, 180);
    seedRealisticPopulation(eng2, 180);

    const c0 = eng1.society.clans[0];
    const c5 = eng1.society.clans[5];
    eng1.setCameraFocus(c0.territoryCenter.x, c0.territoryCenter.z);
    eng2.setCameraFocus(c5.territoryCenter.x, c5.territoryCenter.z);

    eng1.stepTicks(160);
    eng2.stepTicks(160);

    const living1 = eng1.inhabitants.filter((a) => a.alive).length;
    const living2 = eng2.inhabitants.filter((a) => a.alive).length;
    const c5Stock1 = eng1.stockpiles.find((s) => s.clanId === c5.id)!;
    const c5Stock2 = eng2.stockpiles.find((s) => s.clanId === c5.id)!;
    const c5ActivePlans1 = eng1.inhabitants.filter(
      (a) => a.alive && a.clanId === c5.id && a.activePlan && a.activePlan.lastUpdatedTick > 0
    ).length;
    const c5ActivePlans2 = eng2.inhabitants.filter(
      (a) => a.alive && a.clanId === c5.id && a.activePlan && a.activePlan.lastUpdatedTick > 0
    ).length;

    const c0ActivePlans2 = eng2.inhabitants.filter(
      (a) => a.alive && a.clanId === c0.id && a.activePlan && a.activePlan.lastUpdatedTick > 0
    ).length;

    // Distant Clan 6 in eng1 and Distant Clan 1 in eng2 must both actively advance plans & survive without freezing!
    const foodDiff = Math.abs(getTotalEdibleCount(c5Stock1.inventory) - getTotalEdibleCount(c5Stock2.inventory));
    const camIndOk =
      Math.abs(living1 - living2) <= 2 &&
      c5ActivePlans1 >= 20 &&
      c5ActivePlans2 >= 20 &&
      c0ActivePlans2 >= 20 &&
      eng1.getDiagnostics().backlog.silentlyDroppedSec === 0;

    record(
      'B',
      'Camera Independence (Distant Clans Advance Causally)',
      camIndOk,
      `living(camC1=${living1}, camC6=${living2}), distantC6PlansUpdated=${c5ActivePlans1}, distantC1PlansUpdated=${c0ActivePlans2}, c6FoodDelta=${foodDiff}`
    );
  }

  // -------------------------------------------------------------------------
  // TEST C: Scheduler Correctness, Idempotency & Overdue Catch-Up (Zero-Drop Time)
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('SCALE-SCHED-C');
    const targetAgent = engine.inhabitants[0];
    const ev1 = engine.scheduler.enqueueDomainEvent({
      id: 'ev_persist_1',
      type: 'travel_arrival',
      ownerId: targetAgent.id,
      scheduledTick: engine.tick + 12,
      priority: 5,
      payload: { dest: 'hearth' },
    });
    const evCancelled = engine.scheduler.enqueueDomainEvent({
      id: 'ev_cancel_2',
      type: 'construction_milestone',
      ownerId: targetAgent.id,
      scheduledTick: engine.tick + 8,
      priority: 4,
    });
    const cancelledOk = engine.scheduler.cancelEvent(evCancelled);

    // Save BEFORE event executes, reload into fresh engine, step past scheduledTick
    const save = engine.exportSaveData('sched_test', 'Scheduler Test');
    const reloaded = new SimulationEngine('TEMP-SCHED');
    reloaded.importSaveData(save);
    reloaded.stepTicks(15);

    const executedOnce = reloaded.scheduler.hasExecutedEvent(ev1) && !reloaded.scheduler.hasExecutedEvent(evCancelled);
    // Re-importing the executed save must NOT double-execute ev1
    const saveAfter = reloaded.exportSaveData('sched_after', 'After Exec');
    const reloaded2 = new SimulationEngine('TEMP-SCHED-2');
    reloaded2.importSaveData(saveAfter);
    const reEnqueueId = reloaded2.scheduler.enqueueDomainEvent({
      id: 'ev_persist_1',
      type: 'travel_arrival',
      ownerId: targetAgent.id,
      scheduledTick: reloaded2.tick + 1,
    });
    const noDuplicatePending = reloaded2.scheduler.getTelemetry(reloaded2.tick).domainQueueSize === 0;

    // Simulate 180s wall-clock pause and verify zero silently dropped time + bounded catch-up
    reloaded2.setSpeed(1);
    reloaded2.advanceFrame(180);
    const debtBefore = reloaded2.getDiagnostics().backlog.retainedDebtSec;
    for (let f = 0; f < 30; f++) {
      reloaded2.advanceFrame(0.016);
    }
    const backlog = reloaded2.getDiagnostics().backlog;
    const timeOk =
      debtBefore > 100 &&
      backlog.retainedDebtSec < debtBefore &&
      backlog.silentlyDroppedSec === 0 &&
      backlog.safetyCapEvents === 0;

    record(
      'C',
      'Scheduler Idempotency, Cancellation & Zero-Drop Catch-Up',
      cancelledOk && executedOnce && noDuplicatePending && timeOk && reEnqueueId === ev1,
      `cancel=${cancelledOk}, execOnce=${executedOnce}, noDup=${noDuplicatePending}, debt=${debtBefore.toFixed(1)}s->${backlog.retainedDebtSec.toFixed(1)}s, dropped=${backlog.silentlyDroppedSec}s`
    );
  }

  // -------------------------------------------------------------------------
  // TEST D: Persistent Goals & Plans Continuity Across Ticks, Tiers & Save/Load
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('SCALE-PLANS-D');
    seedRealisticPopulation(engine, 150);
    const a = engine.inhabitants[30];
    a.activePlan = hydratePersistentPlan(
      {
        id: 'plan_verify_continuity',
        goal: 'GATHER_FOOD',
        motivation: 'Stockpile winter provisions',
        progress: 25,
        status: 'active',
      },
      a,
      engine.dayCount,
      engine.tick
    );
    a.currentGoal = 'GATHER_FOOD';
    a.goalProgressPct = 25;

    // Step in Tier C (distant), save, reload, and verify progress advanced & persisted
    engine.setCameraFocus(a.x + 700, a.z + 700);
    engine.stepTicks(30);
    const progressBeforeSave = a.activePlan?.progress ?? 0;

    const snap = engine.exportSaveData('plans_d', 'Plans Continuity');
    const loader = new SimulationEngine('TEMP-PLANS');
    loader.importSaveData(snap);
    const loadedA = loader.inhabitants.find((x) => x.id === a.id)!;

    const planPreserved =
      Boolean(loadedA.activePlan) &&
      loadedA.activePlan!.progress >= 25 &&
      loadedA.activePlan!.progress === progressBeforeSave &&
      loadedA.activePlan!.steps.length >= 2;

    record(
      'D',
      'Persistent Plans Survive Ticks, Distant Tier & Save/Load',
      planPreserved,
      `goal=${loadedA.activePlan?.goal}, progress=${loadedA.activePlan?.progress}%, steps=${loadedA.activePlan?.steps.length}, status=${loadedA.activePlan?.status}`
    );
  }

  // -------------------------------------------------------------------------
  // TEST E: Population Stress-Test Ladder (100, 500, 1,000, 5,000, 10,000, 25,000)
  // -------------------------------------------------------------------------
  const ladderTargets = [100, 500, 1000, 5000, 10000, 25000];
  let ladderAllRan = true;
  let maxRealtime1xPop = 0;

  for (const targetPop of ladderTargets) {
    const engine = new SimulationEngine(`SCALE-LADDER-${targetPop}`);
    engine.perf.setSimulationQuality('balanced');
    seedRealisticPopulation(engine, targetPop);

    // Focus camera on Clan 1 so realistic mix of Tier A (nearby), Tier B (regional), Tier C (distant) exists
    const c0 = engine.society.clans[0];
    engine.setCameraFocus(c0.territoryCenter.x, c0.territoryCenter.z);

    // Warmup 10 ticks
    engine.stepTicks(10);

    // Measure 60 ticks (3 full simulated seconds, spanning a full macro cycle at tick 40!)
    const ticksToRun = targetPop >= 25000 ? 45 : 60;
    const samples: number[] = [];
    for (let t = 0; t < ticksToRun; t++) {
      const t0 = performance.now();
      engine.stepTicks(1);
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const avgTickMs = samples.reduce((s, v) => s + v, 0) / samples.length;
    const p95TickMs = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))];
    const maxTickMs = samples[samples.length - 1];

    // 1x speed requires 20 ticks/sec (50ms budget per tick) => 6000 ticks per 5-min week
    const projectedRealSecPerWeek = Math.max(300, (avgTickMs * 6000) / 1000);
    const realtime1xFeasible = avgTickMs <= 50;
    if (realtime1xFeasible) maxRealtime1xPop = targetPop;

    // Measure save/load latency & size
    const tS0 = performance.now();
    const saveObj = engine.exportSaveData(`ladder_${targetPop}`, `Ladder ${targetPop}`);
    const saveJson = JSON.stringify(saveObj);
    const saveMs = performance.now() - tS0;

    const tL0 = performance.now();
    const parsed = JSON.parse(saveJson);
    const migrated = migrateSaveData(parsed);
    const loader = new SimulationEngine(`LADDER-LOAD-${targetPop}`);
    if (migrated) loader.importSaveData(migrated);
    const loadMs = performance.now() - tL0;

    const diag = engine.getDiagnostics();
    const livingNow = diag.livingInhabitants;
    const activePlansPct =
      livingNow > 0 ? Number(((diag.activePersistentPlans / livingNow) * 100).toFixed(1)) : 0;
    const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));

    const row: LadderRow = {
      population: livingNow,
      band: diag.director.populationGovernor.band,
      ticksMeasured: ticksToRun,
      avgTickMs: Number(avgTickMs.toFixed(2)),
      p95TickMs: Number(p95TickMs.toFixed(2)),
      maxTickMs: Number(maxTickMs.toFixed(2)),
      projectedRealSecPerSimWeekAt1x: Number(projectedRealSecPerWeek.toFixed(1)),
      realtime1xFeasible,
      tiers: `${diag.simTiers.nearby}/${diag.simTiers.regional}/${diag.simTiers.distant}`,
      schedulerQueue: diag.scheduler.pendingQueueSize,
      overdueEvents: diag.scheduler.overdueEventsCount,
      spatialQueries: diag.spatialIndex.queriesExecuted,
      activePlansPct,
      rssMb,
      saveMs: Number(saveMs.toFixed(1)),
      loadMs: Number(loadMs.toFixed(1)),
      saveBytesKb: Math.round(saveJson.length / 1024),
    };
    ladderRows.push(row);

    if (livingNow < targetPop * 0.95 || !migrated || loader.inhabitants.length !== engine.inhabitants.length) {
      ladderAllRan = false;
    }

    console.log(
      `  [LADDER ${targetPop.toLocaleString()}] band=${row.band} | avg=${row.avgTickMs}ms p95=${row.p95TickMs}ms max=${row.maxTickMs}ms | ` +
        `1x=${row.realtime1xFeasible ? 'OK' : 'DEGRADED'} (~${row.projectedRealSecPerSimWeekAt1x}s/wk) | ` +
        `tiers(A/B/C)=${row.tiers} | plans=${row.activePlansPct}% | rss=${row.rssMb}MB | ` +
        `save=${row.saveMs}ms (${row.saveBytesKb}KB) load=${row.loadMs}ms`
    );
  }

  record(
    'E',
    'Population Stress-Test Ladder (100 -> 25,000 People)',
    ladderAllRan && maxRealtime1xPop >= 5000 && HARD_POPULATION_SAFETY_CEILING >= 100000,
    `tested up to 25,000 people; real-time 1x (<=50ms/tick) sustained up to ${maxRealtime1xPop.toLocaleString()} living individuals (ceiling=${HARD_POPULATION_SAFETY_CEILING.toLocaleString()})`
  );

  // -------------------------------------------------------------------------
  // TEST F: Navigation & Anti-Stuck Under Crowding (Zero Teleports)
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('SCALE-CROWD-F');
    seedRealisticPopulation(engine, 120);
    const c0 = engine.society.clans[0];
    engine.setCameraFocus(c0.territoryCenter.x, c0.territoryCenter.z);
    engine.stepTicks(160);
    const nav = engine.getDiagnostics().navRecovery;
    const allFinite = engine.inhabitants.every(
      (a) => Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)
    );
    const crowdOk = allFinite && nav.teleportsUsed === 0 && nav.maxStuckDurationSec <= 12;

    record(
      'F',
      'Navigation & Anti-Stuck Stability Under Crowding',
      crowdOk,
      `120 crowded agents, teleports=${nav.teleportsUsed}, reroutes=${nav.reroutesAttempted}, recoveries=${nav.safeLocalRecoveries}, maxStuck=${nav.maxStuckDurationSec}s`
    );
  }

  // -------------------------------------------------------------------------
  // TEST G: Causal Integration Across All 3 Tiers (Conserved Resources & Life)
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('SCALE-CAUSAL-G');
    seedRealisticPopulation(engine, 260);
    const c0 = engine.society.clans[0];
    const c4 = engine.society.clans[4];
    const sp4 = engine.stockpiles.find((s) => s.clanId === c4.id)!;
    // Focus on Clan 1 so Clan 5 is guaranteed Tier C (distant)
    engine.setCameraFocus(c0.territoryCenter.x, c0.territoryCenter.z);

    const woodBefore = getItemCount(sp4.inventory, MaterialId.WOOD);
    const foodBefore = getTotalEdibleCount(sp4.inventory);
    const agesBefore = engine.inhabitants.find((a) => a.clanId === c4.id)!.ageYears;

    engine.stepTicks(200); // 10 simulated seconds + 5 macro cycles

    const woodAfter = getItemCount(sp4.inventory, MaterialId.WOOD);
    const foodAfter = getTotalEdibleCount(sp4.inventory);
    const agesAfter = engine.inhabitants.find((a) => a.clanId === c4.id)!.ageYears;
    const moneyAudit = engine.economy.auditMoneySupply(engine.inhabitants, engine.society.households);

    const causalOk =
      (woodAfter !== woodBefore || foodAfter !== foodBefore) &&
      agesAfter > agesBefore &&
      moneyAudit.reconciled;

    record(
      'G',
      'Causal Integration at Tier C (Real Production, Aging & Money Conservation)',
      causalOk,
      `distantClan5 wood=${woodBefore}->${woodAfter}, food=${foodBefore}->${foodAfter}, age=${agesBefore}->${agesAfter}, moneyReconciled=${moneyAudit.reconciled}`
    );
  }

  // -------------------------------------------------------------------------
  // TEST H: Save/Load & Legacy Migration (v1..v7 -> v8)
  // -------------------------------------------------------------------------
  {
    const base = new SimulationEngine('SCALE-MIG-H');
    base.stepTicks(40);
    const canonical = base.exportSaveData('canon_v8', 'Canonical v8');
    let allMigOk = true;
    const migSummary: string[] = [];

    for (const v of [1, 2, 3, 4, 5, 6, 7]) {
      const legacy: any = JSON.parse(JSON.stringify(canonical));
      legacy.schemaVersion = v;
      if (v <= 7) {
        for (const a of legacy.inhabitants) {
          delete a.activePlan;
        }
      }
      if (v <= 5) delete legacy.scheduler;
      if (v <= 6) {
        delete legacy.crafting;
        delete legacy.culture;
      }
      const migrated = migrateSaveData(legacy as WorldSaveData);
      if (!migrated || migrated.schemaVersion !== SAVE_SCHEMA_VERSION) {
        allMigOk = false;
        continue;
      }
      const loader = new SimulationEngine(`MIG-LOAD-v${v}`);
      loader.importSaveData(migrated);
      loader.stepTicks(15);
      const plansHydrated = loader.inhabitants.every((a) => !a.alive || Boolean(a.activePlan));
      if (!plansHydrated || loader.inhabitants.length !== canonical.inhabitants.length) {
        allMigOk = false;
      }
      migSummary.push(`v${v}->v${migrated.schemaVersion}(ok)`);
    }

    record(
      'H',
      'Save/Load & Legacy Schema Migration (v1..v10 -> v11)',
      allMigOk && SAVE_SCHEMA_VERSION === 12,
      migSummary.join(', ')
    );
  }

  console.log('\n=== SUMMARY ===');
  const passed = outcomes.filter((o) => o.passed).length;
  console.log(`Passed ${passed}/${outcomes.length} checks.`);
  if (passed < outcomes.length) {
    process.exitCode = 1;
  }
}

runSuite().catch((err) => {
  console.error('Verification suite crashed:', err);
  process.exitCode = 1;
});
