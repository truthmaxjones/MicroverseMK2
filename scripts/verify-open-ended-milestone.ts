/**
 * Comprehensive Automated Verification Suite for MICROVERSE MK2 Master Milestone:
 *  A. Authoritative Real-Time Clock (1x..5x = 1,2,4,8,12 mean Gregorian yr/hr), Pause, Catch-up
 *  B. Proleptic Gregorian Calendar (Year 0 Jan 1 Day 1, leap years, weekdays, seasons)
 *  C. 36 Original Founders (6 clans x 6: 3F/3M, age 18) & Multi-Year Survival Soak
 *  D. Biological Development & Adult Growth (1x..5x, 1.7m..8.5m, decoupled from mental traits)
 *  E. Scale-Aware Housing & End-to-End Physical Door / Bed / Furniture / Stair / Ladder Use
 *  F. Property-Based Composable Materials (250+ catalog, valid synthesis & physical failures)
 *  G. Living Knowledge Graph (120+ concepts, 12 disciplines, 4-level mastery, teaching, decay vs archive)
 *  H. Open-Ended Problem-Driven Invention & Efficiency Engine (500+ valid procedural outcomes, failure->revision->adoption)
 *  I. v14 Save/Load Roundtrip & Lossless Legacy v13 (24-founder) Migration
 */

import {
  SimulationEngine,
  SPEED_YEARS_PER_REAL_HOUR,
  SIM_SECONDS_PER_REAL_SECOND_AT_1X,
  SIM_SPEED_OPTIONS,
} from '../src/simulation/engine';
import {
  MEAN_GREGORIAN_YEAR_DAYS,
  dayCountToGregorianDate,
  gregorianDateToDayCount,
  isGregorianLeapYear,
  daysInGregorianYear,
  daysInGregorianMonth,
  dayToSeason,
  formatGregorianDate,
} from '../src/simulation/history';
import {
  INITIAL_FOUNDING_CLANS_COUNT,
  INITIAL_FOUNDERS_PER_CLAN,
  INITIAL_TOTAL_FOUNDERS,
} from '../src/simulation/inhabitants';
import {
  DEFAULT_BIOLOGICAL_CONFIG,
  getPhysicalDimensionsForSize,
  stepBiologicalDevelopment,
} from '../src/simulation/biologicalDevelopment';
import {
  ALL_RICH_MATERIAL_KEYS,
  RICH_MATERIAL_CATALOG,
  evaluateMaterialCombination,
  getMaterialsByFamily,
  MaterialDiscoverySystem,
} from '../src/simulation/materialFramework';
import {
  ALL_CONCEPT_IDS,
  LIVING_KNOWLEDGE_GRAPH,
} from '../src/simulation/knowledgeGraphData';
import {
  OpenEndedInventionEngine,
  countValidProceduralOutcomes,
} from '../src/simulation/inventionEngine';
import { MaterialId } from '../src/simulation/materials';
import {
  SAVE_SCHEMA_VERSION,
  migrateSaveData,
} from '../src/simulation/persistence';

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n=== ${title} ===`);
}

function main(): void {
  const SEED = 'open-ended-20260401';

  // =========================================================================
  // A. AUTHORITATIVE REAL-TIME CLOCK (1x..5x), PAUSE & CATCH-UP
  // =========================================================================
  section('A. Authoritative Real-Time Clock (1x..5x), Pause & Catch-up');

  assert(
    SPEED_YEARS_PER_REAL_HOUR[1] === 1 &&
      SPEED_YEARS_PER_REAL_HOUR[2] === 2 &&
      SPEED_YEARS_PER_REAL_HOUR[3] === 4 &&
      SPEED_YEARS_PER_REAL_HOUR[4] === 8 &&
      SPEED_YEARS_PER_REAL_HOUR[5] === 12,
    'Authoritative speed ladder matches 1x=1, 2x=2, 3x=4, 4x=8, 5x=12 yr/hr',
    JSON.stringify(SPEED_YEARS_PER_REAL_HOUR)
  );

  const expectedSimSecPerRealSecAt1x = (MEAN_GREGORIAN_YEAR_DAYS * 86400) / 3600;
  assert(
    Math.abs(SIM_SECONDS_PER_REAL_SECOND_AT_1X - expectedSimSecPerRealSecAt1x) < 1e-4,
    'SIM_SECONDS_PER_REAL_SECOND_AT_1X matches exact mean Gregorian year/hr rate',
    `${SIM_SECONDS_PER_REAL_SECOND_AT_1X.toFixed(4)} vs ${expectedSimSecPerRealSecAt1x.toFixed(4)}`
  );

  for (const spd of SIM_SPEED_OPTIONS) {
    const clkEng = new SimulationEngine(`${SEED}_spd_${spd}`);
    clkEng.setSpeed(spd);
    const startSimSec = clkEng.canonicalSimSeconds;
    const realSecondsToRun = 1.0;
    const frames = 60; // Realistic 60 FPS cadence
    for (let i = 0; i < frames; i++) {
      clkEng.advanceFrame(realSecondsToRun / frames);
    }
    const deltaSimSec = clkEng.canonicalSimSeconds - startSimSec;
    const expectedDelta = expectedSimSecPerRealSecAt1x * SPEED_YEARS_PER_REAL_HOUR[spd] * realSecondsToRun;
    const relErr = Math.abs(deltaSimSec - expectedDelta) / expectedDelta;
    const cd = clkEng.getClockDiagnostics();
    assert(
      relErr < 0.025 && cd.requestedYearsPerHour === SPEED_YEARS_PER_REAL_HOUR[spd],
      `Speed ${spd}x (${SPEED_YEARS_PER_REAL_HOUR[spd]} yr/hr) advances exact sim time within 2.5%`,
      `delta=${deltaSimSec.toFixed(1)}s vs expected=${expectedDelta.toFixed(1)}s (err=${(relErr * 100).toFixed(2)}%, measured=${cd.measuredYearsPerHour.toFixed(2)} yr/hr)`
    );
  }

  // Pause invariant: 0 sim seconds advance when paused
  const pauseEng = new SimulationEngine(`${SEED}_pause`);
  pauseEng.setSpeed(5);
  pauseEng.togglePause();
  const simBeforePause = pauseEng.canonicalSimSeconds;
  const tickBeforePause = pauseEng.tick;
  for (let i = 0; i < 20; i++) pauseEng.advanceFrame(0.25);
  assert(
    pauseEng.paused &&
      pauseEng.canonicalSimSeconds === simBeforePause &&
      pauseEng.tick === tickBeforePause,
    'Paused simulation advances exactly 0 sim seconds and 0 ticks'
  );

  // Slow-frame catch-up: 1 slow 1.0s frame + drain vs 20x 0.05s frames produce identical sim elapsed time
  const fastFramesEng = new SimulationEngine(`${SEED}_catchup`);
  const slowFrameEng = new SimulationEngine(`${SEED}_catchup`);
  fastFramesEng.setSpeed(2);
  slowFrameEng.setSpeed(2);
  for (let i = 0; i < 20; i++) fastFramesEng.advanceFrame(0.05);
  slowFrameEng.advanceFrame(1.0);
  let drainGuard = 0;
  while (slowFrameEng.getClockDiagnostics().pendingTimeDebtRealSec > 0.01 && drainGuard < 40) {
    slowFrameEng.advanceFrame(0.0001);
    drainGuard++;
  }
  const drift = Math.abs(fastFramesEng.canonicalSimSeconds - slowFrameEng.canonicalSimSeconds);
  assert(
    drift < 600,
    'Slow-frame wall-clock catch-up preserves total sim elapsed time without silent time loss',
    `fast=${fastFramesEng.canonicalSimSeconds.toFixed(1)}s, slow=${slowFrameEng.canonicalSimSeconds.toFixed(1)}s, diff=${drift.toFixed(1)}s`
  );

  // =========================================================================
  // B. PROLEPTIC GREGORIAN CALENDAR
  // =========================================================================
  section('B. Proleptic Gregorian Calendar');

  const d1 = dayCountToGregorianDate(1);
  assert(
    d1.year === 0 &&
      d1.month === 1 &&
      d1.monthName === 'January' &&
      d1.dayOfMonth === 1 &&
      d1.dayOfYear === 1 &&
      d1.weekdayName === 'Saturday' &&
      d1.isLeapYear === true &&
      d1.daysInYear === 366,
    'Day 1 is exact Year 0 — January 1 (Saturday, Leap Year, 366 days)',
    formatGregorianDate(1)
  );

  const feb29Y0 = dayCountToGregorianDate(60);
  assert(
    feb29Y0.year === 0 && feb29Y0.month === 2 && feb29Y0.dayOfMonth === 29,
    'Day 60 is Year 0 — February 29 (proleptic leap day)',
    formatGregorianDate(60)
  );

  const dec31Y0 = dayCountToGregorianDate(366);
  const jan1Y1 = dayCountToGregorianDate(367);
  assert(
    dec31Y0.year === 0 &&
      dec31Y0.month === 12 &&
      dec31Y0.dayOfMonth === 31 &&
      jan1Y1.year === 1 &&
      jan1Y1.month === 1 &&
      jan1Y1.dayOfMonth === 1 &&
      jan1Y1.weekdayName === 'Monday' &&
      jan1Y1.isLeapYear === false &&
      jan1Y1.daysInYear === 365,
    'Day 366 -> Dec 31 Year 0, Day 367 -> Jan 1 Year 1 (Monday, 365 days)'
  );

  assert(
    isGregorianLeapYear(0) === true &&
      isGregorianLeapYear(1) === false &&
      isGregorianLeapYear(4) === true &&
      isGregorianLeapYear(100) === false &&
      isGregorianLeapYear(200) === false &&
      isGregorianLeapYear(300) === false &&
      isGregorianLeapYear(400) === true &&
      daysInGregorianYear(100) === 365 &&
      daysInGregorianYear(400) === 366 &&
      daysInGregorianMonth(0, 2) === 29 &&
      daysInGregorianMonth(100, 2) === 28 &&
      daysInGregorianMonth(400, 2) === 29,
    '400-year Gregorian leap-year rule (div4 / !div100 / div400) holds accurately'
  );

  // Round-trip & weekday continuity across 2,000 consecutive days
  let continuityOk = true;
  let roundTripOk = true;
  let prevWeekday = dayCountToGregorianDate(1).weekdayIndex;
  for (let day = 2; day <= 2000; day++) {
    const g = dayCountToGregorianDate(day);
    if ((prevWeekday + 1) % 7 !== g.weekdayIndex) {
      continuityOk = false;
      break;
    }
    prevWeekday = g.weekdayIndex;
    if (gregorianDateToDayCount(g.year, g.month, g.dayOfMonth) !== day) {
      roundTripOk = false;
      break;
    }
  }
  assert(continuityOk && roundTripOk, '2,000-day weekday continuity & date<->dayCount round-trip are exact');

  // North & South hemisphere season flip
  const julyDay = gregorianDateToDayCount(1, 7, 15);
  const janDay = gregorianDateToDayCount(1, 1, 15);
  assert(
    dayToSeason(julyDay, 'north') === 'Summer' &&
      dayToSeason(julyDay, 'south') === 'Winter' &&
      dayToSeason(janDay, 'north') === 'Winter' &&
      dayToSeason(janDay, 'south') === 'Summer',
    'North and South hemisphere seasons mirror accurately'
  );

  // =========================================================================
  // C. 36 ORIGINAL FOUNDERS & MULTI-YEAR SURVIVAL SOAK
  // =========================================================================
  section('C. 36 Original Founders & Multi-Year Survival Soak');

  const eng = new SimulationEngine(SEED);
  assert(
    INITIAL_FOUNDING_CLANS_COUNT === 6 &&
      INITIAL_FOUNDERS_PER_CLAN === 6 &&
      INITIAL_TOTAL_FOUNDERS === 36,
    'Founder constants configured to 6 clans x 6 founders = 36'
  );

  const founders = eng.inhabitants;
  const clanCounts = new Map<string, { f: number; m: number; total: number }>();
  for (const a of founders) {
    const c = clanCounts.get(a.clanId ?? 'none') ?? { f: 0, m: 0, total: 0 };
    c.total++;
    if (a.sex === 'female') c.f++;
    else c.m++;
    clanCounts.set(a.clanId ?? 'none', c);
  }
  const allClansBalanced =
    eng.society.clans.length === 6 &&
    Array.from(clanCounts.values()).every((c) => c.total === 6 && c.f === 3 && c.m === 3);
  const allAge18Unpartnered = founders.every(
    (a) => Math.abs(a.ageYears - 18) < 0.05 && a.partnerId === null && !a.pregnancy
  );
  const noPrematureFireMaking = eng.society.clans.every(
    (c) => !eng.knowledge.hasClan(c.id, 'fire_making')
  );

  assert(
    founders.length === 36 && allClansBalanced && allAge18Unpartnered && noPrematureFireMaking,
    'Fresh world spawns exactly 36 founders (6 clans x 3F/3M, age 18, unpartnered, zero pregnancies, no premature fire_making)',
    `total=${founders.length}, clans=${eng.society.clans.length}`
  );

  // Multi-week live survival soak (24 real sec at 5x = 5,760 fixed ticks = ~29.2 simulated days)
  eng.setSpeed(5);
  const realSecForSoak = 24;
  const stepDt = 1.0;
  const soakFrames = Math.ceil(realSecForSoak / stepDt);
  for (let i = 0; i < soakFrames; i++) {
    eng.advanceFrame(stepDt, { maxBudgetMs: Infinity, maxSubstepsOverride: 500 });
  }

  const soakDash = eng.getCivilizationAtlasData().populationHealthDashboard;
  const livingClansAfterSoak = soakDash.activeClans;
  const starvationOrDehydrationDeaths =
    soakDash.deathCauseBreakdown.starvation + soakDash.deathCauseBreakdown.dehydration;

  assert(
    eng.dayCount >= 28,
    'Live survival soak advanced >= 28 full simulated days (4 weeks) across all 6 clans',
    `Reached ${formatGregorianDate(eng.dayCount)} (Day ${eng.dayCount})`
  );
  assert(
    soakDash.totalLiving >= 30 && livingClansAfterSoak === 6,
    'All 6 clans survive multi-week live soak with healthy population continuity (zero mass collapse)',
    `living=${soakDash.totalLiving}, activeClans=${livingClansAfterSoak}/6, births=${soakDash.totalBirths}, deaths=${soakDash.totalDeaths}`
  );
  assert(
    starvationOrDehydrationDeaths <= 2,
    'Starvation and dehydration deaths remain near zero during live survival soak',
    `starvation=${soakDash.deathCauseBreakdown.starvation}, dehydration=${soakDash.deathCauseBreakdown.dehydration}, foodSec=${soakDash.foodSecurityScore}%, waterSec=${soakDash.waterSecurityScore}%`
  );

  // =========================================================================
  // D. BIOLOGICAL DEVELOPMENT & ADULT GROWTH (1x..5x)
  // =========================================================================
  section('D. Biological Development & Adult Growth (1x..5x)');

  assert(
    DEFAULT_BIOLOGICAL_CONFIG.adultSizeGrowthPolicy === 'allow_adult_growth',
    'Default biological policy enables gradual adult size growth (allow_adult_growth)'
  );

  const dim1 = getPhysicalDimensionsForSize(1.0);
  const dim3 = getPhysicalDimensionsForSize(3.0);
  const dim5 = getPhysicalDimensionsForSize(5.0);
  assert(
    Math.abs(dim1.heightM - 1.7) < 0.01 &&
      Math.abs(dim3.heightM - 5.1) < 0.01 &&
      Math.abs(dim5.heightM - 8.5) < 0.01 &&
      dim5.doorMinHeightM > dim3.doorMinHeightM &&
      dim3.doorMinHeightM > dim1.doorMinHeightM,
    'Physical stature dimensions scale cleanly from 1.7m (1x) to 8.5m (5x) with coherent doorway/bed clearance'
  );

  // Test gradual adult vs youth growth + mental decoupling + no instant growth on brief surplus
  const bioEng = new SimulationEngine(`${SEED}_bio`);
  const adultAgent = bioEng.inhabitants[0];
  const youthAgent = bioEng.inhabitants[1];
  youthAgent.ageYears = 13.0;
  adultAgent.ageYears = 24.0;
  const adultInitialSize = adultAgent.biologicalDevelopment!.sizeMultiplier;
  const adultInitialReasoning = adultAgent.mentalDevelopment!.reasoning;
  const youthInitialSize = youthAgent.biologicalDevelopment!.sizeMultiplier;

  // Brief surplus (5 days) should NOT cause instant size jump
  for (let d = 1; d <= 5; d++) {
    stepBiologicalDevelopment({
      bio: adultAgent.biologicalDevelopment!,
      mental: adultAgent.mentalDevelopment!,
      ageYears: 24,
      lifeStage: 'adult',
      baseHeightM: adultAgent.genetics.staturePotentialM,
      sizeDevelopmentPotential: 4.0,
      cognitivePotential: adultAgent.genetics.cognitivePotential ?? 1.2,
      hunger: 8,
      hydration: 96,
      health: 98,
      energy: 92,
      nutrition: { caloriesKcal: 2600, proteinG: 90, qualityScore: 0.92 },
      isPhysicallyActive: true,
      isLearningOrResearching: false,
      dtDays: 1,
      day: d,
      config: DEFAULT_BIOLOGICAL_CONFIG,
    });
  }
  const sizeAfterBriefSurplus = adultAgent.biologicalDevelopment!.sizeMultiplier;
  assert(
    sizeAfterBriefSurplus - adultInitialSize < 0.02,
    'Brief 5-day surplus causes zero instant size jump',
    `delta=${(sizeAfterBriefSurplus - adultInitialSize).toFixed(4)}`
  );

  // Sustained multi-year abundance (360 days) grows both youth & adult gradually, with youth faster than adult
  for (let d = 6; d <= 365; d++) {
    stepBiologicalDevelopment({
      bio: adultAgent.biologicalDevelopment!,
      mental: adultAgent.mentalDevelopment!,
      ageYears: 24 + d / 365.2425,
      lifeStage: 'adult',
      baseHeightM: 1.7,
      sizeDevelopmentPotential: 4.2,
      cognitivePotential: adultAgent.genetics.cognitivePotential ?? 1.2,
      hunger: 8,
      hydration: 97,
      health: 99,
      energy: 92,
      nutrition: { caloriesKcal: 2700, proteinG: 95, qualityScore: 0.94 },
      isPhysicallyActive: true,
      isLearningOrResearching: false,
      dtDays: 1,
      day: d,
      config: DEFAULT_BIOLOGICAL_CONFIG,
    });
    stepBiologicalDevelopment({
      bio: youthAgent.biologicalDevelopment!,
      mental: youthAgent.mentalDevelopment!,
      ageYears: 13 + d / 365.2425,
      lifeStage: 'adolescent',
      baseHeightM: 1.7,
      sizeDevelopmentPotential: 4.2,
      cognitivePotential: youthAgent.genetics.cognitivePotential ?? 1.2,
      hunger: 8,
      hydration: 97,
      health: 99,
      energy: 92,
      nutrition: { caloriesKcal: 2700, proteinG: 95, qualityScore: 0.94 },
      isPhysicallyActive: true,
      isLearningOrResearching: false,
      dtDays: 1,
      day: d,
      config: DEFAULT_BIOLOGICAL_CONFIG,
    });
  }
  const adultGain = adultAgent.biologicalDevelopment!.sizeMultiplier - adultInitialSize;
  const youthGain = youthAgent.biologicalDevelopment!.sizeMultiplier - youthInitialSize;
  assert(
    adultGain > 0.04 && youthGain > adultGain && adultAgent.mentalDevelopment!.reasoning === adultInitialReasoning,
    'Sustained abundance drives gradual youth & adult growth (adult < youth) with mental traits strictly decoupled',
    `adultGain=+${adultGain.toFixed(3)}x, youthGain=+${youthGain.toFixed(3)}x, reasoning unchanged=${adultAgent.mentalDevelopment!.reasoning}`
  );

  // =========================================================================
  // E. SCALE-AWARE HOUSING & END-TO-END PHYSICAL COMPONENT USE
  // =========================================================================
  section('E. Scale-Aware Housing & End-to-End Physical Component Use');

  const houseEng = new SimulationEngine(`${SEED}_housing`);
  const testClan = houseEng.society.clans[0];
  const testAgent = houseEng.inhabitants.find((a) => a.clanId === testClan.id)!;
  const testHh = houseEng.society.households.find((h) => h.id === testAgent.householdId)!;

  let prop = houseEng.housing.properties.find((p) => p.completed) ?? null;
  if (!prop) {
    prop = houseEng.housing.commissionProperty({
      type: 'cottage',
      name: 'Verification Longhouse',
      ownerHousehold: testHh,
      world: houseEng.world,
      nearX: Math.floor(testAgent.x),
      nearZ: Math.floor(testAgent.z),
      day: 1,
      tick: 1,
      history: houseEng.history,
      biome: testClan.regionName,
    });
    if (prop) {
      prop.completed = true;
      prop.builtCount = prop.blocks.length;
      houseEng.housing.ensurePhysicalLayout(prop);
    }
  }
  assert(Boolean(prop), 'Completed residential property is available for physical interaction test');

  if (prop) {
    // Ensure 2 stories so stair & ladder traversal are both physically present
    if ((prop.stories ?? 1) < 2) {
      houseEng.housing.adaptPropertyScaleForResidents({
        prop,
        targetSizeMultiplier: 1.0,
        residentCount: 5,
        day: 2,
        tick: 100,
      });
    }

    const telBefore = { ...houseEng.housing.interactionTelemetry };
    const doorOpen1x = houseEng.housing.tryOpenDoorForAgent(prop.id, testAgent);
    const stairUp = houseEng.housing.traverseStairForAgent(prop.id, testAgent, 'up');
    const bedRes = houseEng.housing.useBedForAgent(prop.id, testAgent);
    houseEng.housing.releaseBedAndFurniture(prop.id, testAgent);
    const tableRes = houseEng.housing.useFurnitureForAgent(prop.id, testAgent, 'table');
    houseEng.housing.releaseBedAndFurniture(prop.id, testAgent);
    const ladderUp = houseEng.housing.climbLadderForAgent(prop.id, testAgent, 'up');
    const stairDown = houseEng.housing.traverseStairForAgent(prop.id, testAgent, 'down');
    const doorClose = houseEng.housing.closeDoorAfterAgent(prop.id, testAgent);

    assert(
      doorOpen1x.ok && stairUp.ok && bedRes.ok && tableRes.ok && ladderUp.ok && stairDown.ok && doorClose,
      'End-to-end physical door -> stair -> bed -> table -> ladder -> stair -> door lifecycle succeeds cleanly',
      `doorsOpened=${houseEng.housing.interactionTelemetry.doorsOpened - telBefore.doorsOpened}, beds=${houseEng.housing.interactionTelemetry.bedsUsed - telBefore.bedsUsed}, stairs=${houseEng.housing.interactionTelemetry.stairsTraversed - telBefore.stairsTraversed}, ladders=${houseEng.housing.interactionTelemetry.laddersClimbed - telBefore.laddersClimbed}`
    );

    // Oversized 2.6x resident must be rejected by 1.0x doorway, trigger scale expansion, and then enter & use bed!
    testAgent.biologicalDevelopment!.sizeMultiplier = 2.6;
    const rejectedDoor = houseEng.housing.tryOpenDoorForAgent(prop.id, testAgent);
    assert(
      !rejectedDoor.ok && rejectedDoor.sizeIncompatible,
      'Oversized 2.6x resident is honestly rejected by 1.0x doorway (sizeRejections tracked)',
      rejectedDoor.reason
    );

    const adaptRes = houseEng.housing.adaptPropertyScaleForResidents({
      prop,
      targetSizeMultiplier: 2.6,
      residentCount: 4,
      day: 5,
      tick: 200,
    });
    const adaptedDoor = houseEng.housing.tryOpenDoorForAgent(prop.id, testAgent);
    const adaptedBed = houseEng.housing.useBedForAgent(prop.id, testAgent);
    houseEng.housing.releaseBedAndFurniture(prop.id, testAgent);
    houseEng.housing.closeDoorAfterAgent(prop.id, testAgent);
    assert(
      adaptRes.adapted && adaptRes.newScaleFactor >= 2.6 && adaptedDoor.ok && adaptedBed.ok,
      'Proactive scale adaptation upgrades doorway/ceiling/beds so 2.6x resident enters and rests cleanly',
      `newScale=${adaptRes.newScaleFactor}x, doorH=${prop.doorHeightM}m, bedLen=${adaptedBed.bed?.lengthM}m`
    );
  }

  // =========================================================================
  // F. PROPERTY-BASED COMPOSABLE MATERIALS (250+ CATALOG)
  // =========================================================================
  section('F. Property-Based Composable Materials (250+ Catalog)');

  assert(
    ALL_RICH_MATERIAL_KEYS.length >= 250,
    'Rich property-based material catalog contains >= 250 materials',
    `count=${ALL_RICH_MATERIAL_KEYS.length}`
  );

  const familiesPresent =
    getMaterialsByFamily('geological').length >= 30 &&
    getMaterialsByFamily('biological').length >= 30 &&
    getMaterialsByFamily('metal_alloy').length >= 30 &&
    getMaterialsByFamily('manufactured').length >= 30 &&
    getMaterialsByFamily('advanced').length >= 30;
  assert(familiesPresent, 'All 5 material families have rich coverage (>= 30 materials each)');

  const bronzeOk = evaluateMaterialCombination('metal:copper', 'metal:tin', 'alloy', 1050);
  const glassOk = evaluateMaterialCombination('voxel:sand', 'mfg:soda_ash', 'kiln_fire', 1200);
  const cfrpOk = evaluateMaterialCombination('adv:carbon_fiber', 'mfg:epoxy_resin', 'press_laminate', 120);
  assert(
    bronzeOk.success &&
      bronzeOk.resultMaterialKey === 'metal:tin_bronze' &&
      glassOk.success &&
      glassOk.resultMaterialKey === 'mfg:soda_lime_glass' &&
      cfrpOk.success &&
      cfrpOk.resultMaterialKey === 'adv:cfrp_composite',
    'Valid physical material syntheses succeed (tin bronze, soda-lime glass, CFRP composite)',
    `bronze=${bronzeOk.resultMaterialKey}, glass=${glassOk.resultMaterialKey}, cfrp=${cfrpOk.resultMaterialKey}`
  );

  const coldAlloyFail = evaluateMaterialCombination('metal:copper', 'metal:tin', 'alloy', 350);
  const burntWoodFail = evaluateMaterialCombination('bio:pine_timber', 'voxel:clay', 'kiln_fire', 850);
  const brittleWeaveFail = evaluateMaterialCombination('geo:granite', 'geo:flint', 'weave', 25);
  assert(
    !coldAlloyFail.success &&
      coldAlloyFail.failureCategory === 'insufficient_heat' &&
      !burntWoodFail.success &&
      burntWoodFail.failureCategory === 'thermal_charring_or_fire' &&
      !brittleWeaveFail.success &&
      brittleWeaveFail.failureCategory === 'brittle_fracture',
    'Physically invalid material combinations fail with truthful causal diagnostics',
    `${coldAlloyFail.failureCategory}, ${burntWoodFail.failureCategory}, ${brittleWeaveFail.failureCategory}`
  );

  const matSys = new MaterialDiscoverySystem();
  matSys.discoverMaterial('clan_test', 'metal:copper');
  matSys.discoverMaterial('clan_test', 'metal:tin');
  const expRun = matSys.runCombinationExperiment({
    clanId: 'clan_test',
    agentId: 'a1',
    agentName: 'Tester',
    matKeyA: 'metal:copper',
    matKeyB: 'metal:tin',
    processKind: 'alloy',
    furnaceTempC: 1080,
    day: 10,
  });
  assert(
    expRun.outcome.success && matSys.getDiscoveredForClan('clan_test').includes('metal:tin_bronze'),
    'MaterialDiscoverySystem unlocks newly synthesized alloys for the discovering clan'
  );

  // =========================================================================
  // G. LIVING KNOWLEDGE GRAPH (120+ CONCEPTS, 4-LEVEL MASTERY, TEACHING, DECAY)
  // =========================================================================
  section('G. Living Knowledge Graph (120+ Concepts, Teaching & Institutional Decay)');

  const disciplines = new Set(Object.values(LIVING_KNOWLEDGE_GRAPH).map((n) => n.discipline));
  assert(
    ALL_CONCEPT_IDS.length >= 120 && disciplines.size >= 12,
    'Living Knowledge Graph contains >= 120 connected concepts across 12 disciplines',
    `concepts=${ALL_CONCEPT_IDS.length}, disciplines=${disciplines.size}`
  );

  const knowEng = new SimulationEngine(`${SEED}_know`);
  const teacher = knowEng.inhabitants[0];
  const learner = knowEng.inhabitants[1];
  const cidUnarchived = 'c:expedition_navigation';
  const cidArchived = 'c:water_purification';
  const cidDecayTarget = 'c:resin_distillation';

  const r1 = knowEng.knowledge.recordConceptMastery(teacher.id, cidUnarchived, 20, 1, null, teacher.clanId, false);
  const r2 = knowEng.knowledge.recordConceptMastery(teacher.id, cidUnarchived, 45, 2, null, teacher.clanId, false);
  const r3 = knowEng.knowledge.recordConceptMastery(teacher.id, cidUnarchived, 70, 3, null, teacher.clanId, false);
  const r4 = knowEng.knowledge.recordConceptMastery(teacher.id, cidUnarchived, 90, 4, null, teacher.clanId, false);
  assert(
    r1?.level === 'familiarity' &&
      r2?.level === 'theoretical' &&
      r3?.level === 'practical' &&
      r4?.level === 'able_to_teach',
    '4-level mastery progression (familiarity -> theoretical -> practical -> able_to_teach) works cleanly'
  );

  const teachRes = knowEng.knowledge.conductConceptTeachingSession({
    teacher,
    learner,
    conceptId: cidUnarchived,
    day: 5,
  });
  assert(
    teachRes.success && Boolean(knowEng.knowledge.getConceptMastery(learner.id, cidUnarchived)),
    'Concept teaching session transfers mastery from teacher to learner',
    teachRes.reason
  );

  knowEng.knowledge.recordConceptMastery(teacher.id, cidArchived, 65, 5, null, teacher.clanId, false);
  knowEng.knowledge.archiveConceptInInstitution(teacher.clanId!, cidArchived);
  knowEng.knowledge.recordConceptMastery(teacher.id, cidDecayTarget, 35, 5, null, teacher.clanId, false);
  const decayRes = knowEng.knowledge.stepConceptDecayAndTransmission({
    currentDay: 520,
    dtDays: 220,
    inhabitants: knowEng.inhabitants,
  });
  const unarchivedForgotten = !knowEng.knowledge.getConceptMastery(teacher.id, cidDecayTarget);
  const archivedPreserved =
    knowEng.knowledge.isConceptArchived(teacher.clanId, cidArchived) &&
    knowEng.knowledge.clanHasConcept(teacher.clanId, cidArchived);
  assert(
    decayRes.forgottenCount >= 1 && unarchivedForgotten && archivedPreserved,
    'Unarchived unpracticed concepts realistically decay/forget while archived institutional concepts stay preserved',
    `decayed=${decayRes.decayedCount}, forgotten=${decayRes.forgottenCount}`
  );

  // =========================================================================
  // H. OPEN-ENDED PROBLEM-DRIVEN INVENTION & EFFICIENCY ENGINE (500+ OUTCOMES)
  // =========================================================================
  section('H. Open-Ended Problem-Driven Invention & Efficiency Engine (500+ Outcomes)');

  const outcomeSpace = countValidProceduralOutcomes();
  assert(
    outcomeSpace.validProceduralOutcomes >= 500,
    'Procedural invention space yields >= 500 physically valid outcomes',
    `valid=${outcomeSpace.validProceduralOutcomes} / theoretical=${outcomeSpace.theoreticalCombinations}`
  );

  const invEngine = new OpenEndedInventionEngine(`${SEED}_inv`);
  const invAgent = knowEng.inhabitants[0];
  const invClanId = invAgent.clanId!;
  const problems = invEngine.detectClanBottlenecks(
    {
      clanId: invClanId,
      clanName: 'Test Clan',
      livingPop: 12,
      foodUnits: 18,
      preservedFoodUnits: 2,
      waterWells: 0,
      avgHydration: 68,
      avgHunger: 52,
      avgHealth: 74,
      homesCount: 2,
      oversizedResidentsCount: 2,
      avgTravelDistance: 45,
      fuelUnits: 5,
      toolCount: 1,
      stockpileUsageRatio: 0.9,
      recentDeathsCount: 1,
    },
    20
  );
  assert(problems.length >= 3, 'Bottleneck detector identifies real prioritized clan challenges', `found=${problems.length}`);

  const candidates = invEngine.generateCandidateInventions({
    problem: problems[0],
    inventor: invAgent,
    clanDiscoveredMaterials: ['bio:pine_timber', 'voxel:stone', 'mfg:stoneware', 'metal:copper', 'metal:tin_bronze'],
    clanConceptCount: 16,
    day: 20,
    candidateCount: 3,
  });
  assert(
    candidates.length >= 2 && candidates.length <= 4,
    'Generates 2-4 distinct competing invention candidates for a detected bottleneck',
    candidates.map((c) => c.title).join(' | ')
  );

  const emptyBuild = invEngine.buildPrototype({
    projectId: candidates[0].id,
    hasMaterial: () => false,
    consumeMaterial: () => false,
    day: 21,
  });
  assert(!emptyBuild.built, 'Prototype fabrication fails cleanly when conserved stockpile lacks materials');

  const mockPool = new Map<MaterialId, number>();
  for (const req of candidates[0].materialCost) mockPool.set(req.materialId, req.qty + 5);
  const built = invEngine.buildPrototype({
    projectId: candidates[0].id,
    hasMaterial: (m, q) => (mockPool.get(m) ?? 0) >= q,
    consumeMaterial: (m, q) => {
      const cur = mockPool.get(m) ?? 0;
      if (cur < q) return false;
      mockPool.set(m, cur - q);
      return true;
    },
    day: 22,
  });
  assert(built.built, 'Prototype fabrication succeeds when conserved materials are available');

  // Force a deliberate physical mismatch (flammable pine wood on high-heat vented_draft furnace mechanism) -> MUST FAIL -> REVISE -> PASS -> ADOPT
  candidates[0].mechanism = 'vented_draft';
  candidates[0].primaryMaterialKey = 'bio:pine_timber';
  candidates[0].primaryMaterialName = RICH_MATERIAL_CATALOG['bio:pine_timber'].name;
  const failTest = invEngine.testPrototype({
    projectId: candidates[0].id,
    inventor: invAgent,
    day: 23,
  });
  assert(
    failTest.outcome === 'failed' && candidates[0].lastFailureReason === 'thermal_failure',
    'Flammable timber inside high-temperature vented_draft mechanism fails physical test with thermal_failure diagnosis',
    failTest.reason
  );

  const revRes = invEngine.revisePrototype({
    projectId: candidates[0].id,
    clanDiscoveredMaterials: ['bio:pine_timber', 'mfg:firebrick', 'geo:granite'],
    day: 24,
  });
  assert(
    revRes.revised && candidates[0].primaryMaterialKey !== 'bio:pine_timber',
    'Revision replaces flammable material with fireproof material based on causal failure diagnosis',
    revRes.summary
  );

  let verified = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const t = invEngine.testPrototype({
      projectId: candidates[0].id,
      inventor: invAgent,
      day: 25 + attempt,
    });
    if (t.outcome === 'passed') {
      verified = true;
      break;
    }
    if (t.outcome === 'partial') {
      invEngine.revisePrototype({
        projectId: candidates[0].id,
        clanDiscoveredMaterials: ['mfg:firebrick', 'geo:granite'],
        day: 25 + attempt,
      });
    }
  }
  const adoptRes = invEngine.adoptInvention({
    projectId: candidates[0].id,
    day: 34,
    tick: 500,
  });
  const modsAfter = invEngine.getClanEfficiencyModifiers(invClanId);
  const anyModImproved = Object.values(modsAfter).some((v) => v > 1.0);
  assert(
    verified && adoptRes.adopted && anyModImproved,
    'Revised prototype passes physical testing, adopts cleanly, and improves real clan efficiency modifiers',
    `gain=+${candidates[0].measuredEfficiencyGainPct}%, mods=${JSON.stringify(modsAfter)}`
  );

  // =========================================================================
  // I. V14 SAVE/LOAD ROUNDTRIP & LEGACY V13 MIGRATION (24-FOUNDER PRESERVATION)
  // =========================================================================
  section('I. v14 Save/Load Roundtrip & Lossless Legacy v13 Migration');

  assert(SAVE_SCHEMA_VERSION === 14, 'SAVE_SCHEMA_VERSION is 14');

  eng.materialDiscovery.runCombinationExperiment({
    clanId: eng.society.clans[0].id,
    agentId: eng.inhabitants[0].id,
    agentName: eng.inhabitants[0].name,
    matKeyA: 'metal:copper',
    matKeyB: 'metal:tin',
    processKind: 'alloy',
    furnaceTempC: 1100,
    day: eng.dayCount,
  });
  eng.knowledge.archiveConceptInInstitution(eng.society.clans[0].id, 'c:water_purification');

  const exportedV14 = eng.exportSaveData('verify-v14', 'Verify v14');
  const migratedV14 = migrateSaveData(JSON.parse(JSON.stringify(exportedV14)));
  const reloadedEng = new SimulationEngine(`${SEED}_reload`);
  if (migratedV14) reloadedEng.importSaveData(migratedV14);

  assert(
    Boolean(migratedV14) &&
      migratedV14!.schemaVersion === 14 &&
      reloadedEng.dayCount === eng.dayCount &&
      Math.abs(reloadedEng.canonicalSimSeconds - eng.canonicalSimSeconds) < 0.01 &&
      reloadedEng.inhabitants.length === eng.inhabitants.length &&
      reloadedEng.materialDiscovery.getDiscoveredForClan(eng.society.clans[0].id).includes('metal:tin_bronze') &&
      reloadedEng.knowledge.isConceptArchived(eng.society.clans[0].id, 'c:water_purification'),
    'v14 save/load roundtrip preserves exact Gregorian date, canonicalSimSeconds, inhabitants, materials, and living knowledge archives',
    `day=${reloadedEng.dayCount}, pop=${reloadedEng.inhabitants.length}`
  );

  // Simulate a legacy v13 24-founder save and verify lossless migration NEVER injects 12 extra founders!
  const legacyV13Raw = JSON.parse(JSON.stringify(exportedV14));
  legacyV13Raw.schemaVersion = 13;
  delete legacyV13Raw.hemisphere;
  delete legacyV13Raw.materialDiscovery;
  delete legacyV13Raw.inventionEngine;
  legacyV13Raw.inhabitants = legacyV13Raw.inhabitants.slice(0, 24);
  const legacyMigrated = migrateSaveData(legacyV13Raw);
  const legacyEngine = new SimulationEngine(`${SEED}_legacy`);
  if (legacyMigrated) legacyEngine.importSaveData(legacyMigrated);

  assert(
    Boolean(legacyMigrated) &&
      legacyMigrated!.schemaVersion === 14 &&
      legacyEngine.inhabitants.length === 24,
    'Legacy v13 24-founder save migrates losslessly to v14 preserving exact 24 inhabitants (zero founder injection)',
    `schemaVersion=${legacyMigrated?.schemaVersion}, popAfterLoad=${legacyEngine.inhabitants.length}`
  );

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log(`\n========================================`);
  console.log(`OPEN-ENDED MILESTONE VERIFICATION: ${passed} passed, ${failed} failed`);
  console.log(`========================================`);
  if (failed > 0) {
    process.exit(1);
  }
}

main();
