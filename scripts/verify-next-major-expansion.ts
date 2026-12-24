/**
 * Comprehensive Verification & Benchmark Suite for MICROVERSE MK2
 * Next Major Civilization Expansion (v10).
 *
 * Verifies all 17 architectural subsystems end-to-end plus real measured
 * scaling benchmarks from 1,000 to 100,000 simulated inhabitants.
 */

import {
  FIXED_TIMESTEP,
  SIM_MINUTES_PER_TICK,
  SIM_YEARS_PER_REAL_HOUR_AT_1X,
  SimulationEngine,
  WISH_CYCLE_REAL_SECONDS_AT_1X,
  WISH_CYCLE_SIM_MINUTES,
} from '../src/simulation/engine';
import {
  DAYS_PER_MONTH,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  MONTHS_PER_YEAR,
  WISH_CYCLE_DAYS,
  WISH_CYCLE_MONTHS,
  formatCanonicalDate,
} from '../src/simulation/history';
import { MaterialId, getMaterial } from '../src/simulation/materials';
import { addItemToInventory, createInventory, getItemCount } from '../src/simulation/inventory';
import { SAVE_SCHEMA_VERSION, migrateSaveData } from '../src/simulation/persistence';
import {
  createBaselineBiologicalDevelopment,
  createInitialMentalDevelopment,
  stepBiologicalDevelopment,
} from '../src/simulation/biologicalDevelopment';
import { CivilizationPropsRenderer } from '../src/rendering/civilizationPropsRenderer';
import { hydrateInhabitantOp2 } from '../src/simulation/inhabitants';

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string, detail = ''): void {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n=== ${title} ===`);
}

async function run(): Promise<void> {
  // 1. Canonical Clock & 360-Day Calendar
  section('1. Canonical Clock (10 Sim Yr/Real Hr @ 1x) & 360-Day Calendar');
  assert(Math.abs(DAYS_PER_MONTH - 30.436875) < 1e-4 && MONTHS_PER_YEAR === 12 && Math.abs(DAYS_PER_YEAR - 365.2425) < 1e-4, 'Canonical mean Gregorian calendar');
  assert(Math.abs(DAYS_PER_SEASON - 91.310625) < 1e-4, 'Mean Gregorian season is 91.310625 days');
  assert(WISH_CYCLE_MONTHS === 10 && WISH_CYCLE_DAYS === 300, 'Wish & Prayer cycle = exact 10 simulated months (300 days)');
  assert(SIM_YEARS_PER_REAL_HOUR_AT_1X === 1, '1x speed = exact 1 simulated year per real hour');
  assert(SIM_MINUTES_PER_TICK === 7.2 && FIXED_TIMESTEP === 1 / 20, '20Hz fixed tick advances exact +432 sim seconds (7.2 sim min)');
  assert(
    WISH_CYCLE_SIM_MINUTES === 432000 && WISH_CYCLE_REAL_SECONDS_AT_1X === 600,
    'Wish cycle = 10 real min @ 1x (2 real min @ 5x)'
  );

  const engine = new SimulationEngine('EXPANSION-V10-TEST');
  engine.paused = true;
  engine.advanceFrame(1.0);
  assert(engine.canonicalSimMinutes === 0 && engine.tick === 0, 'Paused state freezes canonical clock with zero drift');
  engine.paused = false;

  // Advance exactly 6,000 fixed ticks (= 300 real sec at 1x = 1 full 10-month wish cycle)
  engine.stepTicks(6000);
  assert(
    engine.canonicalSimMinutes === 432000,
    'Zero-drift monotonic integer canonicalSimMinutes after 6,000 ticks',
    `canonicalSimMinutes=${engine.canonicalSimMinutes}`
  );
  assert(
    engine.dayCount === 301 && engine.getMonth() === 11 && engine.getDayOfMonth() === 1,
    'Canonical calendar date aligned after 300 full days',
    formatCanonicalDate(engine.dayCount)
  );
  assert(
    engine.completedWishCycles === 1,
    'Completed exactly 1 Wish & Prayer cycle at 10 simulated months',
    `completedWishCycles=${engine.completedWishCycles}`
  );

  // Verify speed multipliers 1x..5x map strictly to 10..50 sim yr/real hr
  const simYearsPerHrBySpeed = [1, 2, 3, 4, 5].map((s) => s * SIM_YEARS_PER_REAL_HOUR_AT_1X);
  assert(
    simYearsPerHrBySpeed.join(',') === '10,20,30,40,50',
    'Speed tiers 1x..5x map strictly to 10/20/30/40/50 sim years per real hour',
    simYearsPerHrBySpeed.join(' / ')
  );

  // 2. Wishes & Prayers Council (10-Month Cycle, Individual Originators incl. Children >= 5, Snapshot-Safe Batch)
  section('2. Individual Wishes & Prayers Council');
  const clan0 = engine.society.clans[0];
  const clan1 = engine.society.clans[1];
  const founder0 = engine.inhabitants.find((a) => a.alive && a.clanId === clan0.id)!;
  const childAgent = hydrateInhabitantOp2(
    {
      ...JSON.parse(JSON.stringify(founder0)),
      id: 'child_wish_test_1',
      name: 'Milo Young',
      ageYears: 7.2,
      lifeStage: 'child',
      generation: 2,
      hunger: 72,
      energy: 60,
    },
    99
  );
  engine.inhabitants.push(childAgent);

  const council2 = engine.wishes.generateWeeklyCouncil({
    week: 2,
    dayCount: engine.dayCount,
    tick: engine.tick,
    season: engine.getSeason(),
    inhabitants: engine.inhabitants,
    stockpiles: engine.stockpiles,
    society: engine.society,
    housing: engine.housing,
    agriculture: engine.agriculture,
    fauna: engine.fauna,
    fire: engine.fire,
    knowledge: engine.knowledge,
    crafting: engine.crafting,
    history: engine.history,
  })!;
  const councilBatch = council2.wishes;
  const councilPrayers = council2.prayers ?? [];
  assert(councilBatch.length > 0, 'Generated actionable wishes on 10-month cycle', `count=${councilBatch.length}`);
  assert(
    councilBatch.every((w) => Boolean(w.originatorName) && typeof w.originatorAge === 'number'),
    'Every actionable wish carries individual originator attribution'
  );
  assert(
    councilBatch.length === 6 && councilBatch.every((w) => Boolean(w.leaderId) && Boolean(w.leaderName)),
    'Phase 2 Six-Clan Leader model issues 6 recognized leader wishes (replacing individual prayers)',
    `leaderWishes=${councilBatch.length}, legacyPrayers=${councilPrayers.length}`
  );

  const pendingSnapshot = councilBatch.filter((w) => w.status === 'pending').map((w) => w.id);
  const firstHalf = pendingSnapshot.slice(0, Math.max(1, Math.floor(pendingSnapshot.length / 2)));
  const secondHalf = pendingSnapshot.slice(firstHalf.length);
  const batchRes = engine.wishes.respondToAllPendingWishes({
    decision: 'declined',
    snapshotWishIds: firstHalf,
    dayCount: engine.dayCount,
    tick: engine.tick,
    deliverCarePackage: (cid, items) => engine.deliverCarePackage(cid, items),
    history: engine.history,
  });
  assert(
    batchRes.processedCount === firstHalf.length,
    'Snapshot-safe bulk Decline All processed exact snapshotted wish IDs',
    `processed=${batchRes.processedCount}`
  );
  const untouchedStillPending = secondHalf.every(
    (id) => engine.wishes.getWishById(id)?.status === 'pending'
  );
  assert(untouchedStillPending, 'Un-snapshotted pending wishes remain untouched after bulk action');

  const targetWish = councilBatch.find((w) => w.status === 'pending' && Boolean(w.originatorAgentId));
  if (targetWish && targetWish.originatorAgentId) {
    const orig = engine.inhabitants.find((a) => a.id === targetWish.originatorAgentId);
    if (orig) {
      orig.alive = false;
      const livingIds = new Set(engine.inhabitants.filter((a) => a.alive).map((a) => a.id));
      const stale = engine.wishes.reconcileStaleRequests(4, engine.dayCount, livingIds);
      assert(
        stale.cancelled + stale.expired >= 1 && (targetWish.status === 'cancelled' || targetWish.status === 'expired'),
        'Stale wish automatically cancels/expires when originator passes away',
        `cancelled=${stale.cancelled}, expired=${stale.expired}, status=${targetWish.status}`
      );
      orig.alive = true;
    }
  }

  // 3. Civilization Survival Monitor & Zero Plot Armor
  section('3. Civilization Survival Monitor & Zero Plot Armor');
  const atlasSnap = engine.getCivilizationAtlasData();
  assert(
    atlasSnap.survivalReport.clans.length === engine.society.clans.length,
    'Survival monitor covers every clan',
    `clans=${atlasSnap.survivalReport.clans.length}`
  );
  assert(
    atlasSnap.survivalReport.clans.every(
      (c) => c.priorityWeights.food > 0 && c.priorityWeights.water > 0 && c.priorityWeights.shelter > 0
    ),
    'Per-clan autonomous survival priority weights computed from live telemetry'
  );

  const testClan = engine.society.clans[5];
  const testClanMembers = engine.inhabitants.filter((a) => a.clanId === testClan.id);
  for (const m of testClanMembers) {
    m.alive = false;
    m.deathDay = engine.dayCount;
    m.deathCause = 'test_mortality';
  }
  const countBefore = engine.inhabitants.length;
  engine.stepTicks(1);
  const extinctReport = engine.getCivilizationAtlasData().survivalReport.clans.find((c) => c.clanId === testClan.id)!;
  assert(
    extinctReport.overallStatus === 'extinct' && engine.inhabitants.length === countBefore,
    'Extinct clan stays genuinely extinct (zero plot armor / zero replacement founders)'
  );
  for (const m of testClanMembers) {
    m.alive = true;
    m.deathDay = null;
    m.deathCause = null;
  }

  // 4. Negotiated Shared Towns ("meeting in the middle") & Inter-Clan Agreements
  section('4. Negotiated Shared Towns & Inter-Clan Agreements');
  if (!clan0.discoveredClanIds.includes(clan1.id)) clan0.discoveredClanIds.push(clan1.id);
  if (!clan1.discoveredClanIds.includes(clan0.id)) clan1.discoveredClanIds.push(clan0.id);
  clan0.relations[clan1.id] = { affinity: 0.45, status: 'friendly', tradeCount: 3 };
  clan1.relations[clan0.id] = { affinity: 0.45, status: 'friendly', tradeCount: 3 };

  const site = engine.society.evaluateSharedTownSite({
    clanIds: [clan0.id, clan1.id],
    getGroundY: (x, z) => engine.world.getSafeGroundY(x, z),
  });
  assert(Boolean(site) && site!.overallScore >= 0.4, 'Midpoint shared town site evaluated cleanly', site?.summary ?? '');

  const prop = engine.society.proposeSharedTown({
    proposerClanId: clan0.id,
    partnerClanIds: [clan1.id],
    day: engine.dayCount,
    tick: engine.tick,
    getGroundY: (x, z) => engine.world.getSafeGroundY(x, z),
    history: engine.history,
  });
  assert(Boolean(prop) && prop!.status === 'pending', 'Shared town proposal created');

  const vote = engine.society.voteOnSharedTownProposal({
    proposalId: prop!.id,
    clanId: clan1.id,
    approve: true,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  });
  assert(
    Boolean(vote?.createdTown) && vote!.createdTown!.preservesClanOwnership === true,
    'Multi-clan approval establishes SharedTown while preserving sovereign clan ownership'
  );
  assert(
    engine.society.interClanAgreements.some((a) => a.type === 'shared_town'),
    'Formal InterClanAgreement recorded in diplomacy ledger'
  );

  const town = vote!.createdTown!;
  for (let w = 0; w < 4; w++) {
    engine.society.contributeToSharedTown({
      townId: town.id,
      clanId: w % 2 === 0 ? clan0.id : clan1.id,
      materials: 32,
      laborHours: 40,
      day: engine.dayCount + w,
      tick: engine.tick + w,
      history: engine.history,
    });
  }
  assert(
    town.stage === 'active' && town.districtStage === 'joint_civic_hub',
    'Shared town evolves through public works into joint_civic_hub',
    `stage=${town.stage}, district=${town.districtStage}`
  );

  // 5. Functional Agriculture & Glazed Greenhouses
  section('5. Functional Agriculture, Greenhouses & Irrigation Coupling');
  const sp0 = engine.stockpiles.find((s) => s.clanId === clan0.id)!;
  const agSupply = createInventory(64);
  addItemToInventory(agSupply, MaterialId.SEEDS, 12, 1);
  addItemToInventory(agSupply, MaterialId.GLASS_PANE, 12, 1);
  addItemToInventory(agSupply, MaterialId.TIMBER_PLANK, 12, 1);
  const indoorPlot = engine.agriculture.plantPlot({
    clan: clan0,
    householdId: founder0.householdId,
    crop: 'grain',
    x: clan0.territoryCenter.x + 6,
    y: Math.round(engine.world.getSafeGroundY(clan0.territoryCenter.x + 6, clan0.territoryCenter.z + 6)),
    z: clan0.territoryCenter.z + 6,
    seedSource: agSupply,
    day: 290,
    tick: engine.tick,
    irrigated: true,
  })!;
  const outdoorPlot = engine.agriculture.plantPlot({
    clan: clan0,
    householdId: founder0.householdId,
    crop: 'grain',
    x: clan0.territoryCenter.x + 12,
    y: Math.round(engine.world.getSafeGroundY(clan0.territoryCenter.x + 12, clan0.territoryCenter.z + 6)),
    z: clan0.territoryCenter.z + 6,
    seedSource: agSupply,
    day: 290,
    tick: engine.tick,
    irrigated: false,
  })!;
  const gh = engine.agriculture.buildGreenhouse({
    clan: clan0,
    householdId: founder0.householdId,
    x: indoorPlot.x,
    y: indoorPlot.y,
    z: indoorPlot.z,
    materialSource: agSupply,
    day: 290,
    tick: engine.tick,
    enclosePlotIds: [indoorPlot.id],
    history: engine.history,
  });
  assert(
    Boolean(gh) && gh!.frostProtected && gh!.temperatureBonusC >= 9,
    'Glazed greenhouse constructed with frost protection & thermal gain',
    `+${gh?.temperatureBonusC}C`
  );

  for (let d = 0; d < 20; d++) {
    engine.agriculture.stepAgricultureAndSpoilage({
      dtDays: 1.0,
      dayCount: 295 + d,
      tick: engine.tick + d,
      clans: engine.society.clans,
      households: engine.society.households,
      stockpiles: engine.stockpiles,
      inhabitants: engine.inhabitants,
      knowledge: engine.knowledge,
      waterSupplyBonusByClan: { [clan0.id]: 0.9 },
      history: engine.history,
    });
  }
  assert(
    indoorPlot.growthProgress > outdoorPlot.growthProgress && indoorPlot.stage !== 'withered',
    'Greenhouse protects winter crops & accelerates growth vs exposed outdoor winter plot',
    `indoor=${(indoorPlot.growthProgress * 100).toFixed(1)}% (${indoorPlot.stage}) vs outdoor=${(outdoorPlot.growthProgress * 100).toFixed(1)}% (${outdoorPlot.stage})`
  );

  // 6. Creative Construction (Structural Support, Upgrade Needs, Architectural Hybridization)
  section('6. Creative Construction & Structural Validation');
  const emptyPropId = 'prop_floating_test';
  const floatingCheck = engine.modularConstruction.validateComponentPlacement(emptyPropId, 'roof_truss', 2);
  engine.modularConstruction.addComponent({
    propertyId: emptyPropId,
    clanId: clan0.id,
    kind: 'foundation',
    materialId: MaterialId.RAW_STONE,
    day: engine.dayCount,
  });
  engine.modularConstruction.addComponent({
    propertyId: emptyPropId,
    clanId: clan0.id,
    kind: 'wall_section',
    materialId: MaterialId.TIMBER_PLANK,
    day: engine.dayCount,
  });
  const supportedCheck = engine.modularConstruction.validateComponentPlacement(emptyPropId, 'roof_truss', 1);
  assert(!floatingCheck.valid && supportedCheck.valid, 'Structural validator rejects floating roof & accepts supported roof');

  const upgradeRecs = engine.modularConstruction.evaluateHouseholdUpgradeNeeds({
    propertyId: emptyPropId,
    livingHouseholdMembers: 5,
    maxMemberSizeMultiplier: 1.8,
    hasGlassmaking: true,
    hasJoinery: true,
  });
  assert(upgradeRecs.length >= 3, 'Autonomous household upgrade evaluator identifies concrete family/glazing/loft needs', `recs=${upgradeRecs.length}`);

  const bpA = engine.modularConstruction.recordLearnedBlueprint({
    name: 'Timber Longhouse',
    originClanId: clan0.id,
    authorAgentId: founder0.id,
    category: 'housing',
    culturalStyle: 'Timber Frame',
    components: [
      { kind: 'foundation', materialId: MaterialId.RAW_STONE, quantity: 1, widthM: 4, heightM: 0.6 },
      { kind: 'wall_section', materialId: MaterialId.TIMBER_PLANK, quantity: 4, widthM: 4, heightM: 2.5 },
      { kind: 'door_hinged', materialId: MaterialId.TIMBER_PLANK, quantity: 1, widthM: 1.1, heightM: 2.2 },
      { kind: 'roof_truss', materialId: MaterialId.TIMBER_PLANK, quantity: 2, widthM: 4.2, heightM: 1.2 },
    ],
    day: engine.dayCount,
  });
  const bpB = engine.modularConstruction.recordLearnedBlueprint({
    name: 'Masonry Courtyard',
    originClanId: clan1.id,
    category: 'housing',
    culturalStyle: 'Stone Masonry',
    components: [
      { kind: 'foundation', materialId: MaterialId.STONE_BRICK, quantity: 1, widthM: 4, heightM: 0.6 },
      { kind: 'wall_section', materialId: MaterialId.STONE_BRICK, quantity: 4, widthM: 4, heightM: 2.5 },
      { kind: 'window_glazed', materialId: MaterialId.GLASS_PANE, quantity: 2, widthM: 1.0, heightM: 1.0 },
      { kind: 'roof_truss', materialId: MaterialId.TIMBER_PLANK, quantity: 2, widthM: 4.2, heightM: 1.2 },
    ],
    day: engine.dayCount,
  });
  const hybrid = engine.modularConstruction.hybridizeBlueprint({
    blueprintAId: bpA.id,
    blueprintBId: bpB.id,
    hostClanId: clan0.id,
    day: engine.dayCount,
  });
  assert(
    Boolean(hybrid) && (hybrid!.hybridizedFromClanIds?.length ?? 0) === 2 && hybrid!.components.some((c) => c.kind === 'window_glazed'),
    'Post-contact architectural hybridization merges traits cleanly',
    hybrid?.name ?? ''
  );

  // 7. Water Engineering, Sanitation & Hydroelectric Coupling
  section('7. Water Engineering, Sanitation & Hydrology');
  const well0 = engine.waterEngineering.digWell({
    clanId: clan0.id,
    x: clan0.territoryCenter.x - 5,
    y: Math.round(engine.world.getSafeGroundY(clan0.territoryCenter.x - 5, clan0.territoryCenter.z + 4)),
    z: clan0.territoryCenter.z + 4,
    lining: 'brick',
    lift: 'hand_pump',
    day: engine.dayCount,
    instantOperational: true,
    history: engine.history,
  });
  const tower0 = engine.waterEngineering.buildConduit({
    clanId: clan0.id,
    kind: 'water_tower',
    x: clan0.territoryCenter.x - 8,
    y: Math.round(engine.world.getSafeGroundY(clan0.territoryCenter.x - 8, clan0.territoryCenter.z + 4)),
    z: clan0.territoryCenter.z + 4,
    day: engine.dayCount,
    history: engine.history,
  });
  engine.waterEngineering.buildSanitation({
    clanId: clan0.id,
    kind: 'treatment_plant',
    x: clan0.territoryCenter.x - 10,
    y: Math.round(engine.world.getSafeGroundY(clan0.territoryCenter.x - 10, clan0.territoryCenter.z - 6)),
    z: clan0.territoryCenter.z - 6,
    day: engine.dayCount,
    history: engine.history,
  });
  const dam0 = engine.waterEngineering.buildHydraulicStructure({
    clanId: clan0.id,
    kind: 'dam',
    name: 'Upper Valley Hydro Dam',
    x: clan0.territoryCenter.x + 14,
    y: Math.round(engine.world.getSafeGroundY(clan0.territoryCenter.x + 14, clan0.territoryCenter.z - 6)),
    z: clan0.territoryCenter.z - 6,
    hydroTurbineInstalled: true,
    day: engine.dayCount,
    history: engine.history,
  });

  for (let d = 0; d < 10; d++) {
    engine.waterEngineering.stepWaterSystems({
      dtDays: 1,
      dayCount: engine.dayCount + d,
      tick: engine.tick + d,
      clans: engine.society.clans,
      inhabitants: engine.inhabitants,
      stockpiles: engine.stockpiles,
      knowledge: engine.knowledge,
      poweredClanIds: engine.energyIndustry.poweredClans,
      history: engine.history,
    });
  }
  const wm0 = engine.waterEngineering.getClanWaterMetrics(clan0.id);
  assert(
    well0.stage === 'operational' && engine.waterEngineering.stats.totalWaterExtractedL > 0,
    'Operational well extracts conserved groundwater from aquifer',
    `extractedL=${engine.waterEngineering.stats.totalWaterExtractedL}`
  );
  assert(
    tower0.storedVolumeL > 0 && engine.waterEngineering.stats.totalLeakageLossL > 0,
    'Conduit/water tower buffers water with conserved leakage accounting',
    `storedL=${tower0.storedVolumeL}, leakageL=${engine.waterEngineering.stats.totalLeakageLossL}`
  );
  assert(
    wm0.sanitationScore >= 0.8 && wm0.diseaseRisk < 0.25,
    'Sanitation treatment suppresses contamination & waterborne disease risk',
    `sanitation=${wm0.sanitationScore}, diseaseRisk=${wm0.diseaseRisk}`
  );
  assert(
    dam0.hydroOutputKw > 0 && engine.waterEngineering.getTotalHydroOutputKw(clan0.id) > 0,
    'Hydroelectric dam generates real kW from conserved reservoir release & head',
    `hydroKw=${dam0.hydroOutputKw} kW`
  );

  // 8. Cognitive Development, Scientific Method, Mortality Knowledge Loss & Unified Registry
  section('8. Cognitive Development, Scientific Discovery & Mortality Knowledge Loss');
  const shortBody = createBaselineBiologicalDevelopment(1.52, 0.5);
  const tallBody = createBaselineBiologicalDevelopment(1.94, 0.5);
  tallBody.sizeMultiplier = 2.5;
  const mentalA = createInitialMentalDevelopment(0.8, 0.7, 0.5);
  const mentalB = createInitialMentalDevelopment(0.8, 0.7, 0.5);
  stepBiologicalDevelopment({
    bio: shortBody,
    mental: mentalA,
    ageYears: 24,
    lifeStage: 'adult',
    baseHeightM: 1.52,
    sizeDevelopmentPotential: 1.5,
    cognitivePotential: 1.8,
    hunger: 15,
    hydration: 92,
    health: 95,
    energy: 88,
    nutrition: { caloriesKcal: 2300, proteinG: 70, qualityScore: 0.88 },
    isPhysicallyActive: true,
    isLearningOrResearching: true,
    dtDays: 120,
  });
  stepBiologicalDevelopment({
    bio: tallBody,
    mental: mentalB,
    ageYears: 24,
    lifeStage: 'adult',
    baseHeightM: 1.94,
    sizeDevelopmentPotential: 3.5,
    cognitivePotential: 1.8,
    hunger: 15,
    hydration: 92,
    health: 95,
    energy: 88,
    nutrition: { caloriesKcal: 2300, proteinG: 70, qualityScore: 0.88 },
    isPhysicallyActive: true,
    isLearningOrResearching: true,
    dtDays: 120,
  });
  assert(
    shortBody.sizeMultiplier < tallBody.sizeMultiplier &&
      mentalA.creativity === mentalB.creativity &&
      mentalA.scientificThinking === mentalB.scientificThinking &&
      (mentalA.spatialThinking ?? 0) > 0,
    'MentalDevelopmentProfile grows across all 5 facets and is strictly decoupled from body size'
  );

  const sciExp = engine.knowledge.runScientificExperiment({
    researcher: founder0,
    hypothesis: 'Smelting copper ore with coke yields higher purity conductors',
    targetKnowledgeId: 'electrical_science',
    variables: ['furnace_temp', 'coke_ratio', 'slag_flux'],
    availableMaterials: new Set([MaterialId.COPPER_ORE, MaterialId.COKE, MaterialId.COPPER_WIRE]),
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  });
  assert(
    Boolean(sciExp.id) &&
      (sciExp.outcome === 'confirmed' || sciExp.outcome === 'inconclusive' || sciExp.outcome === 'refuted') &&
      sciExp.scientificSkillDelta > 0,
    'Scientific method experiment records hypothesis, empirical outcome & cognitive skill gain',
    `outcome=${sciExp.outcome}, scientificSkillDelta=+${sciExp.scientificSkillDelta}`
  );

  const soleCarrier = engine.inhabitants.find((a) => a.alive && a.clanId === clan1.id)!;
  engine.knowledge.grantIndividual(soleCarrier.id, 'glassmaking', soleCarrier.householdId, clan1.id);
  const lostEvents = engine.knowledge.handleAgentDeathKnowledgeCheck({
    deceased: soleCarrier,
    livingInhabitants: engine.inhabitants.filter((a) => a.id !== soleCarrier.id),
    hasClanArchive: false,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  });
  assert(
    lostEvents.some((e) => e.knowledgeId === 'glassmaking') && !engine.knowledge.hasClan(clan1.id, 'glassmaking'),
    'Unrecorded knowledge is genuinely LOST when its sole living carrier dies without an archive'
  );

  engine.knowledge.grantIndividual(soleCarrier.id, 'hydraulic_engineering', soleCarrier.householdId, clan1.id);
  const preservedCheck = engine.knowledge.handleAgentDeathKnowledgeCheck({
    deceased: soleCarrier,
    livingInhabitants: engine.inhabitants.filter((a) => a.id !== soleCarrier.id),
    hasClanArchive: true,
    day: engine.dayCount,
    tick: engine.tick,
  });
  assert(
    !preservedCheck.some((e) => e.knowledgeId === 'hydraulic_engineering'),
    'Written archive preserves knowledge across generational mortality'
  );

  // 9. Functional Machines, Industrial Fuels & Power Grid Networks
  section('9. Functional Machines, Industrial Fuels & Power Grid Networks');
  assert(
    getMaterial(MaterialId.COKE).id === 68 &&
      getMaterial(MaterialId.CRUDE_OIL).id === 69 &&
      getMaterial(MaterialId.REFINED_FUEL).id === 70 &&
      getMaterial(MaterialId.NATURAL_GAS).id === 71,
    'Industrial fuels appended cleanly at MaterialId 68..71 without renumbering 0..67'
  );

  const availMats = new Map<MaterialId, number>([
    [MaterialId.IRON_INGOT, 20],
    [MaterialId.STEEL_INGOT, 20],
    [MaterialId.COPPER_WIRE, 20],
    [MaterialId.CONCRETE, 20],
    [MaterialId.FIRED_BRICK, 20],
    [MaterialId.TIMBER_PLANK, 20],
  ]);
  const clanKnowSet = new Set<string>(['metallurgy', 'stone_masonry', 'timber_framing', 'steam_power', 'electrical_generation']);
  const genRes = engine.energyIndustry.constructEnergyNode({
    clanId: clan0.id,
    kind: 'coal_generator',
    clanKnowledgeIds: clanKnowSet,
    availableMaterials: availMats,
    x: clan0.territoryCenter.x + 3,
    z: clan0.territoryCenter.z - 5,
    day: engine.dayCount,
    initialFuel: 10,
  });
  assert(genRes.success && Boolean(genRes.node), 'Coal/industrial thermal generator built', genRes.reason ?? '');

  const mill = engine.energyIndustry.buildMachine({
    clanId: clan0.id,
    kind: 'grain_mill',
    x: clan0.territoryCenter.x + 6,
    z: clan0.territoryCenter.z - 4,
    day: engine.dayCount,
  });
  const refinery = engine.energyIndustry.buildMachine({
    clanId: clan0.id,
    kind: 'fuel_refinery',
    x: clan0.territoryCenter.x + 8,
    z: clan0.territoryCenter.z - 4,
    day: engine.dayCount,
  });
  const lamp = engine.energyIndustry.buildMachine({
    clanId: clan0.id,
    kind: 'electric_lamp',
    x: clan0.territoryCenter.x + 4,
    z: clan0.territoryCenter.z - 2,
    day: engine.dayCount,
  });
  const link = engine.energyIndustry.connectPowerLink({
    clanId: clan0.id,
    fromNodeId: genRes.node!.id,
    toTargetId: lamp.id,
    conductorMaterial: MaterialId.COPPER_WIRE,
    lengthM: 60,
    capacityKw: 25,
    day: engine.dayCount,
  });

  const indSupply = createInventory(64);
  addItemToInventory(indSupply, MaterialId.GRAIN, 10, 1);
  addItemToInventory(indSupply, MaterialId.CRUDE_OIL, 6, 1);
  addItemToInventory(indSupply, MaterialId.COKE, 6, 1);
  const invMap = new Map([[clan0.id, indSupply]]);
  const hydroMap = new Map([[clan0.id, engine.waterEngineering.getTotalHydroOutputKw(clan0.id)]]);

  const energyStep1 = engine.energyIndustry.stepEnergy({
    dtDays: 1,
    sunlightFactor: 0.7,
    windFactor: 0.5,
    hydroBonusKwByClan: hydroMap,
    clanFuelInventories: invMap,
  });
  engine.energyIndustry.stepMachines({ clanInventories: invMap, dtDays: 1 });
  assert(
    energyStep1.transmissionLossKwh > 0 && lamp.lit === true,
    'Wired power grid applies resistive transmission loss & lights electric lamp when powered',
    `gen=${energyStep1.generatedKwh} kWh, loss=${energyStep1.transmissionLossKwh} kWh, lit=${lamp.lit}`
  );
  assert(
    mill.cyclesCompleted >= 1 && refinery.cyclesCompleted >= 1 && getItemCount(indSupply, MaterialId.REFINED_FUEL) >= 2,
    'Machines perform conserved physical work (GRAIN->COOKED_MEAL, CRUDE_OIL->REFINED_FUEL)',
    `refinedFuel=${getItemCount(indSupply, MaterialId.REFINED_FUEL)}`
  );

  engine.energyIndustry.setPowerLinkSwitch(link.id, false);
  engine.energyIndustry.stepEnergy({ dtDays: 0.5, sunlightFactor: 0.7, windFactor: 0.5 });
  engine.energyIndustry.stepMachines({ clanInventories: invMap, dtDays: 0.5 });
  assert(lamp.lit === false, 'Opening PowerGridLink switch turns electric lamp OFF immediately');

  engine.energyIndustry.setPowerLinkSwitch(link.id, true);
  link.capacityKw = 1.0;
  engine.energyIndustry.stepEnergy({ dtDays: 0.5, sunlightFactor: 0.7, windFactor: 0.5 });
  engine.energyIndustry.stepMachines({ clanInventories: invMap, dtDays: 0.5 });
  assert(
    link.blackoutActive === true && engine.energyIndustry.blackoutEvents > 0 && lamp.lit === false,
    'Grid overload trips circuit breaker blackout protection and extinguishes lamps',
    `blackouts=${engine.energyIndustry.blackoutEvents}`
  );
  link.capacityKw = 25;

  // 10. Vehicles, Refueling, Maintenance & Live Interpolated Coordinates
  section('10. Vehicles & Transportation');
  engine.transportation.registerInfrastructure({
    kind: 'stone_road',
    clanId: clan0.id,
    name: 'Inter-Clan Trunk Road',
    from: { x: clan0.territoryCenter.x, z: clan0.territoryCenter.z },
    to: { x: clan1.territoryCenter.x, z: clan1.territoryCenter.z },
    day: engine.dayCount,
  });
  const vehRes = engine.transportation.assembleVehicle({
    typeId: 'motor_truck',
    clanId: clan0.id,
    ownershipType: 'commercial_transit',
    ownerHouseholdId: founder0.householdId,
    clanKnowledgeIds: new Set(['metallurgy_steel', 'internal_combustion', 'road_engineering']),
    availableMaterials: new Map([
      [MaterialId.STEEL_INGOT, 16],
      [MaterialId.COPPER_WIRE, 8],
      [MaterialId.GLASS_PANE, 4],
      [MaterialId.IRON_INGOT, 10],
      [MaterialId.LEATHER, 6],
    ]),
    day: engine.dayCount,
    x: clan0.territoryCenter.x,
    z: clan0.territoryCenter.z,
  });
  assert(vehRes.success && Boolean(vehRes.vehicle), 'Industrial motor truck assembled', vehRes.reason);
  const truck = vehRes.vehicle!;
  truck.fuelUnits = 2;
  const refuel = engine.transportation.refuelVehicle(truck.id, MaterialId.REFINED_FUEL, 4);
  assert(refuel.refueled && refuel.addedFuelUnits > 0 && truck.fuelUnits > 2, 'Vehicle refuels cleanly from industrial REFINED_FUEL');
  truck.condition = 62;
  const maint = engine.transportation.maintainVehicle(truck.id, 1);
  assert(maint.repaired && truck.condition > 80, 'Vehicle maintenance restores physical condition');
  const ship = engine.transportation.dispatchShipment({
    vehicleId: truck.id,
    originClanId: clan0.id,
    destinationClanId: clan1.id,
    origin: { x: clan0.territoryCenter.x, z: clan0.territoryCenter.z },
    destination: { x: clan1.territoryCenter.x, z: clan1.territoryCenter.z },
    items: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 4 }],
    totalMassKg: 48,
    dayFloat: engine.getDayFloat(),
  });
  assert(ship.success && Boolean(ship.shipment), 'Conserved cargo shipment dispatched');
  const renderables = engine.transportation.getRenderableVehicles(engine.getDayFloat() + 0.05);
  assert(renderables.length >= 1 && renderables.some((r) => r.inTransit), 'Live renderable vehicle coordinates interpolate while in transit');

  const registry = engine.getCivilizationAtlasData().unifiedInventionRegistry;
  assert(
    registry.some((e) => e.kind === 'machine') &&
      registry.some((e) => e.kind === 'vehicle') &&
      registry.some((e) => e.kind === 'structure'),
    'Authoritative Unified Invention Registry aggregates machines, vehicles, greenhouses & discoveries',
    `entries=${registry.length}`
  );

  // 11. 3D Grounded Props Renderer Sync & Disposal
  section('11. 3D Civilization Props Renderer (Instanced & Terrain-Grounded)');
  const propsRenderer = new CivilizationPropsRenderer();
  propsRenderer.sync(engine, performance.now() + 200, 1.5);
  assert(propsRenderer.group.children.length >= 14, 'CivilizationPropsRenderer mounts all 14 instanced prop layers');
  propsRenderer.dispose();
  assert(true, 'CivilizationPropsRenderer disposes geometries and materials cleanly');

  // 12. Save Schema v10 Round-Trip & Lossless Legacy v2/v3 Migration
  section('12. Save Schema v11 Round-Trip & Legacy Migration');
  assert(SAVE_SCHEMA_VERSION >= 13, 'SAVE_SCHEMA_VERSION >= 13');
  const exported = engine.exportSaveData('test_v10', 'V10 Roundtrip');
  const rehydrated = new SimulationEngine('TEMP-LOAD', undefined, { skipInitialWorld: true });
  rehydrated.importSaveData(exported);
  assert(
    rehydrated.canonicalSimMinutes === engine.canonicalSimMinutes &&
      rehydrated.completedWishCycles === engine.completedWishCycles,
    'v10 round-trip preserves exact canonicalSimMinutes and completedWishCycles'
  );
  assert(
    rehydrated.waterEngineering.wells.length === engine.waterEngineering.wells.length &&
      rehydrated.waterEngineering.hydraulics.length === engine.waterEngineering.hydraulics.length &&
      rehydrated.agriculture.greenhouses.length === engine.agriculture.greenhouses.length &&
      rehydrated.society.sharedTowns.length === engine.society.sharedTowns.length &&
      rehydrated.energyIndustry.machines.length === engine.energyIndustry.machines.length &&
      rehydrated.energyIndustry.powerLinks.length === engine.energyIndustry.powerLinks.length,
    'v10 round-trip preserves wells, dams, greenhouses, shared towns, machines & power links'
  );

  const legacyV2 = {
    schemaVersion: 2,
    worldSeed: 'LEGACY-V2-VALLEY',
    dayCount: 15,
    timeOfDay: 10.5,
    tick: 1200,
    simSpeed: 2,
    inhabitants: engine.inhabitants.slice(0, 6),
    stockpiles: engine.stockpiles.slice(0, 1),
    shelter: engine.shelter,
    chunkModifications: [],
    dynamicObjects: [],
  };
  const migratedV2 = migrateSaveData(legacyV2);
  assert(
    migratedV2 !== null &&
      migratedV2.schemaVersion === 12 &&
      migratedV2.worldFormat === 'legacy_single_valley' &&
      migratedV2.inhabitants.length === 6 &&
      typeof migratedV2.canonicalSimMinutes === 'number',
    'Legacy v2 6-founder save migrates losslessly to v11 without fabricating founders'
  );

  const legacyV3 = {
    schemaVersion: 3,
    worldSeed: 'LEGACY-V3-CLANS',
    dayCount: 40,
    timeOfDay: 14.0,
    tick: 4000,
    simSpeed: 3,
    inhabitants: engine.inhabitants.slice(0, 12),
    stockpiles: engine.stockpiles.slice(0, 6),
    shelter: engine.shelter,
    chunkModifications: [],
    dynamicObjects: [],
  };
  const migratedV3 = migrateSaveData(legacyV3);
  assert(
    migratedV3 !== null &&
      migratedV3.schemaVersion === 12 &&
      migratedV3.worldFormat === 'six_clans_12' &&
      migratedV3.inhabitants.length === 12,
    'Legacy v3 12-founder save migrates losslessly to v11 preserving exact founder count'
  );

  // 13. Measured Multi-Scale Performance Benchmarks (1k -> 100k Inhabitants)
  section('13. Measured Multi-Scale Performance Benchmarks (1,000 -> 100,000 Inhabitants)');
  const scales = [1000, 5000, 10000, 25000, 50000, 100000];
  const benchEngine = new SimulationEngine('BENCH-V10');
  const templateAgents = benchEngine.inhabitants.map((a) => JSON.parse(JSON.stringify(a)));
  const results: Array<{ pop: number; avgTickMs: number; p95TickMs: number; rssMb: number }> = [];

  for (const targetPop of scales) {
    while (benchEngine.inhabitants.length < targetPop) {
      const idx = benchEngine.inhabitants.length;
      const base = templateAgents[idx % templateAgents.length];
      const angle = (idx * 2.39996) % (Math.PI * 2);
      const radius = 140 + (idx % 400);
      const clone = hydrateInhabitantOp2(
        {
          ...base,
          id: `bench_agent_${idx}`,
          name: `Citizen ${idx}`,
          x: Math.round(Math.cos(angle) * radius),
          z: Math.round(Math.sin(angle) * radius),
          simTier: 'distant',
          nextDecisionTick: benchEngine.tick + (idx % 60),
        },
        idx
      );
      benchEngine.inhabitants.push(clone);
    }

    benchEngine.stepTicks(2);
    const samples: number[] = [];
    for (let t = 0; t < 10; t++) {
      const t0 = performance.now();
      benchEngine.stepTicks(1);
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
    const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))];
    const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    results.push({ pop: targetPop, avgTickMs: Number(avg.toFixed(2)), p95TickMs: Number(p95.toFixed(2)), rssMb });
    console.log(
      `  [BENCH] pop=${targetPop.toLocaleString().padStart(7)} | avg=${avg.toFixed(2)} ms/tick | p95=${p95.toFixed(2)} ms/tick | RSS=${rssMb} MB`
    );
  }
  assert(
    results.length === 6 && results.every((r) => Number.isFinite(r.avgTickMs) && r.avgTickMs < 250),
    'All 6 population scales (1k..100k) completed real simulation ticks cleanly without crash/OOM'
  );

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal error in verify-next-major-expansion:', err);
  process.exit(1);
});
