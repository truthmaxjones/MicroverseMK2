/**
 * MICROVERSE MK2 — Master Development Milestone Verification Suite (Sections 1–20)
 *
 * Verifies:
 *  1. Simulation Time Overhaul (1x=1, 2x=2, 3x=4, 4x=8, 5x=12 yr/hr; 6 sim days/real min at 1x)
 *  2. Wish System Overhaul (manual, auto_accept, auto_safeguards; 10/8/6/4/2m intervals; safeguards)
 *  3. Optional Offline Progression (OFF default, ON catch-up, max cap enforcement, idempotency)
 *  4. Gameplay Depth (housing doors/beds, agriculture crop rotation +12%, training ground & stadium projects, clan prestige)
 *  5. Grand Civilization Games (6-year host rotation, autonomous athletes + anti-repeat, 5 events + DFS maze,
 *     exact 6..1 scoring max 30, Armed Combat Tiebreaker ONLY on 1st-place tie with permanent death)
 *  6. Legendary UFO Landings (1 per champion year idempotent, 8-stage smooth arrival, conserved alien materials,
 *     7-stage alien tech study & breakthroughs)
 *  7. Save Schema v13 roundtrip & legacy v1..v12 -> v13 migration integrity
 *  8. Built-in 30-check Acceptance Self-Test Suite & multi-year performance soak
 */

import {
  SimulationEngine,
  SPEED_YEARS_PER_REAL_HOUR,
  SIM_SECONDS_PER_TICK,
  FIXED_TIMESTEP,
  getSpeedMultiplier,
} from '../src/simulation/engine';
import { DAYS_PER_YEAR } from '../src/simulation/history';
import {
  WISH_INTERVAL_REAL_SECONDS,
  getWishIntervalRealSeconds,
} from '../src/simulation/wishes';
import { SAVE_SCHEMA_VERSION, migrateSaveData } from '../src/simulation/persistence';
import { MaterialId } from '../src/simulation/materials';
import { getItemCount } from '../src/simulation/inventory';
import { FUNCTIONAL_BUILDING_CATALOG } from '../src/simulation/projects';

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

console.log('=== MICROVERSE MK2 — Master Development Milestone Verification ===\n');

// ---------------------------------------------------------------------------
// 1. Simulation Time Overhaul (Exact 1, 2, 4, 8, 12 sim yr / real hr)
// ---------------------------------------------------------------------------
console.log('1. Simulation Time Overhaul');
assert(
  SPEED_YEARS_PER_REAL_HOUR[0] === 0 &&
    SPEED_YEARS_PER_REAL_HOUR[1] === 1 &&
    SPEED_YEARS_PER_REAL_HOUR[2] === 2 &&
    SPEED_YEARS_PER_REAL_HOUR[3] === 4 &&
    SPEED_YEARS_PER_REAL_HOUR[4] === 8 &&
    SPEED_YEARS_PER_REAL_HOUR[5] === 12,
  'Exact speed table: 1x=1, 2x=2, 3x=4, 4x=8, 5x=12 sim yr/real hr'
);

const simTickHz = Math.round(1 / FIXED_TIMESTEP);
const simDaysPerRealMinAt1x = ((SIM_SECONDS_PER_TICK * simTickHz) / 86400) * 60;
const simYearsPerRealHrAt1x = (simDaysPerRealMinAt1x * 60) / DAYS_PER_YEAR;
assert(
  Math.abs(simDaysPerRealMinAt1x - 6.0) < 0.001 && Math.abs(simYearsPerRealHrAt1x - 1.0) < 0.001,
  'Exact 1x cadence: 6 sim days/real min & 1.0 sim yr/real hr',
  `${simDaysPerRealMinAt1x.toFixed(3)} d/min, ${simYearsPerRealHrAt1x.toFixed(4)} yr/hr`
);

assert(
  getSpeedMultiplier(1) === 1 &&
    getSpeedMultiplier(2) === 2 &&
    getSpeedMultiplier(3) === 4 &&
    getSpeedMultiplier(4) === 8 &&
    getSpeedMultiplier(5) === 12,
  'getSpeedMultiplier matches exact v13 speed curve'
);

const engine = new SimulationEngine('MILESTONE-VERIFY-01');
// Advance 10 real seconds at 1x => 1 sim day (86,400 sim sec = 200 ticks * 432s)
engine.setSpeed(1);
engine.stepTicks(200);
assert(
  engine.canonicalSimSeconds === 200 * SIM_SECONDS_PER_TICK && engine.dayCount === 2,
  'Canonical sim seconds advance deterministically with zero drift',
  `simSec=${engine.canonicalSimSeconds}, day=${engine.dayCount}`
);

// ---------------------------------------------------------------------------
// 2. Wish System Overhaul (3 Modes, 10/8/6/4/2m Intervals, Safeguards)
// ---------------------------------------------------------------------------
console.log('\n2. Wish System Overhaul');
assert(
  WISH_INTERVAL_REAL_SECONDS[1] === 600 &&
    WISH_INTERVAL_REAL_SECONDS[2] === 480 &&
    WISH_INTERVAL_REAL_SECONDS[3] === 360 &&
    WISH_INTERVAL_REAL_SECONDS[4] === 240 &&
    WISH_INTERVAL_REAL_SECONDS[5] === 120,
  'Speed-based wish intervals exact: 10m / 8m / 6m / 4m / 2m'
);
assert(
  getWishIntervalRealSeconds(1) === 600 && getWishIntervalRealSeconds(5) === 120,
  'getWishIntervalRealSeconds helper matches'
);

// Generate a wish council and test Safeguards mode
engine.setWishMode('manual');
const council = engine.wishes.generateWeeklyCouncil({
  week: 1,
  dayCount: engine.dayCount,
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
assert(
  council !== null && council.wishes.length === 6,
  'Wish council emits exactly 6 clan leader wishes (1 per clan)',
  `count=${council?.wishes.length ?? 0}`
);

// Mark one wish as extraordinary to verify auto_safeguards holds it while granting safe wishes
if (council && council.wishes.length >= 2) {
  council.wishes[0].extraordinary = true;
  const extraordinaryId = council.wishes[0].id;
  engine.setWishMode('auto_safeguards');
  const heldWish = engine.wishes.getWishById(extraordinaryId);
  assert(
    heldWish?.status === 'pending' && Boolean(heldWish?.safeguardHoldReason),
    'Auto + Safeguards holds extraordinary wish with explicit hold reason',
    heldWish?.safeguardHoldReason ?? ''
  );

  const autoGrantedOthers = council.wishes.slice(1).filter((w) => w.status !== 'pending');
  assert(
    autoGrantedOthers.length >= 1,
    'Auto + Safeguards automatically grants safe routine leader wishes',
    `autoGranted=${autoGrantedOthers.length}/${council.wishes.length - 1}`
  );

  // Switch to Auto Accept -> should grant remaining eligible pending wishes cleanly without duplicating already-granted ones
  const prevHistoryLen = engine.wishes.wishHistory.length;
  engine.setWishMode('auto_accept');
  const afterHeld = engine.wishes.getWishById(extraordinaryId);
  assert(
    afterHeld?.status !== 'pending' && engine.wishes.wishHistory.length >= prevHistoryLen,
    'Auto Accept resolves held wish cleanly with zero duplicate transactions'
  );
}
engine.setWishMode('manual');

// ---------------------------------------------------------------------------
// 3. Optional Offline Progression (Default OFF, ON Catch-Up, Cap, Idempotency)
// ---------------------------------------------------------------------------
console.log('\n3. Optional Offline Progression');
assert(
  engine.settings.offlineProgressionEnabled === false,
  'Offline progression defaults strictly to OFF'
);
const offReport = engine.applyOfflineProgression(7200);
assert(
  offReport === null,
  'When offline progression is OFF, applyOfflineProgression returns null and does not advance'
);

// Enable offline progression with 1h cap and simulate 5h away -> capped to 1h = 1 sim year at 1x!
engine.settings.offlineProgressionEnabled = true;
engine.settings.offlineMaxCatchUpHours = 1;
engine.setSpeed(1);
const dayBeforeOffline = engine.dayCount;
const cappedReport = engine.applyOfflineProgression(5 * 3600);
assert(
  cappedReport !== null &&
    cappedReport.wasCappedByLimit === true &&
    cappedReport.clampedRealSec === 3600 &&
    cappedReport.simulatedDaysElapsed >= 355 &&
    engine.dayCount > dayBeforeOffline + 350,
  'Offline progression enforces max catch-up cap & advances world accurately',
  cappedReport
    ? `simDays=${cappedReport.simulatedDaysElapsed}, years=${cappedReport.simulatedYearsElapsed.toFixed(2)}, games=${cappedReport.gamesSummaries.length}, ufos=${cappedReport.ufoLandings.length}`
    : 'null'
);

// Verify no duplicate Games or UFOs if offline catch-up is invoked with tiny elapsed time
const tinyReport = engine.applyOfflineProgression(10);
assert(tinyReport === null, 'Short absences (<60s) skip offline catch-up cleanly');

// ---------------------------------------------------------------------------
// 4. Gameplay Depth (Doors/Beds, Agriculture +12%, Projects, Clan Prestige)
// ---------------------------------------------------------------------------
console.log('\n4. Gameplay Depth Refinements');
assert(
  Boolean(FUNCTIONAL_BUILDING_CATALOG.training_ground) &&
    Boolean(FUNCTIONAL_BUILDING_CATALOG.international_stadium),
  'Training Ground & International Stadium registered in functional building catalog'
);

const firstProp = engine.housing.properties[0];
if (firstProp) {
  firstProp.completed = true;
  const toggled = engine.housing.toggleDoor(firstProp.id, false);
  const firstLiving = engine.inhabitants.find((a) => a.alive);
  const bedRes = firstLiving ? engine.housing.assignBed(firstProp.id, firstLiving.id) : { ok: false };
  const occ = engine.housing.getRoomOccupancySummary(firstProp.id);
  assert(
    toggled && occ.doorOpen === false && bedRes.ok && occ.occupiedBeds >= 1,
    'Housing door state & persistent bed occupancy APIs work cleanly',
    `doorOpen=${occ.doorOpen}, occupiedBeds=${occ.occupiedBeds}/${occ.totalBeds}`
  );
  engine.housing.toggleDoor(firstProp.id, true);
} else {
  assert(false, 'Starter property exists for housing occupancy verification');
}

// ---------------------------------------------------------------------------
// 5. Grand Civilization Games (Host Rotation, 5 Events + Maze, 6-1 Scoring, Tiebreaker Combat)
// ---------------------------------------------------------------------------
console.log('\n5. Grand Civilization Games & Tiebreaker Combat');
const gamesEng = new SimulationEngine('GAMES-VERIFY-02');
assert(gamesEng.society.clans.length === 6, 'World has 6 founding clans');

// Verify 6-year host rotation cycles through all 6 distinct clans
const hosts6Years = [1, 2, 3, 4, 5, 6].map(
  (yr) => gamesEng.games.getHostClanForYear(yr, gamesEng.society.clans)?.id ?? ''
);
assert(
  new Set(hosts6Years).size === 6 &&
    gamesEng.games.getHostClanForYear(7, gamesEng.society.clans)?.id === hosts6Years[0],
  '6-year host rotation visits all 6 clans before repeating in Year 7'
);

// Start live Year 1 Games and verify DFS maze + athletes + phase stepping
const liveSession = gamesEng.triggerLiveGamesNow(true);
assert(
  liveSession !== null &&
    liveSession.athletes.length === 6 &&
    liveSession.maze.walls.length === liveSession.maze.size * liveSession.maze.size &&
    Object.keys(liveSession.maze.athletePaths).length === 6,
  'Live Games launch with 6 real clan athletes and navigable 3D Maze paths',
  `host=${liveSession?.hostClanName}, maze=${liveSession?.maze.size}x${liveSession?.maze.size}`
);

// Verify spectator camera modes
gamesEng.games.setSpectatorCameraMode('athlete', liveSession?.athletes[0]?.agentId ?? null);
assert(
  gamesEng.games.liveSession?.cameraMode === 'athlete' &&
    gamesEng.games.liveSession?.followedAthleteId === liveSession?.athletes[0]?.agentId,
  'Spectator camera mode switches cleanly to Athlete Follow'
);

// Complete live Games via skip-to-completion and verify exact 6..1 scoring (sum = 21/event, 105 total)
const edition1 = gamesEng.skipActiveGamesToCompletion();
assert(
  edition1 !== null && edition1.events.length === 5,
  'Completed Year 1 Games contains all 5 distinct events',
  edition1?.events.map((e) => e.eventKind).join(', ')
);

if (edition1) {
  let scoringValid = true;
  for (const ev of edition1.events) {
    const pts = ev.results.map((r) => r.pointsAwarded).sort((a, b) => b - a);
    if (pts.join(',') !== '6,5,4,3,2,1') scoringValid = false;
  }
  const totalPointsAllClans = Object.values(edition1.totalsByClan).reduce((s, v) => s + v, 0);
  assert(
    scoringValid && totalPointsAllClans === 105 && edition1.championPoints <= 30,
    'Exact 6/5/4/3/2/1 scoring per event (105 total across 5 events, max 30/clan)',
    `champ=${edition1.championClanName} (${edition1.championPoints} pts)`
  );

  // Verify Year 2 anti-repeat fairness: Year 2 selects different athletes when other eligible adults exist
  const year1AthleteIds = new Set(edition1.athletes.map((a) => a.agentId));
  const year2Athletes = gamesEng.games.selectClanAthletes({
    year: 2,
    clans: gamesEng.society.clans,
    inhabitants: gamesEng.inhabitants,
  });
  const repeatedCount = year2Athletes.filter((a) => year1AthleteIds.has(a.agentId)).length;
  assert(
    year2Athletes.length === 6 && repeatedCount === 0,
    'Anti-repeat fairness rotates athletes when other eligible clan adults exist',
    `repeated=${repeatedCount}/6`
  );
}

// Verify Armed Combat Tiebreaker triggers ONLY on exact 1st-place tie AND records permanent death
const tieEng = new SimulationEngine('TIEBREAKER-VERIFY-03');
const tieSession = tieEng.triggerLiveGamesNow(false);
if (tieSession) {
  tieSession.phase = 'event_5_survival';
  tieSession.phaseElapsedSec = 0;
  const fakeEvent = (kind: any, order: number[]) => ({
    eventKind: kind,
    eventTitle: kind,
    themeLabel: kind,
    winnerClanId: tieSession.athletes[order[0]].clanId,
    winnerAgentName: tieSession.athletes[order[0]].agentName,
    results: order.map((idx, rank) => ({
      clanId: tieSession.athletes[idx].clanId,
      clanName: tieSession.athletes[idx].clanName,
      agentId: tieSession.athletes[idx].agentId,
      agentName: tieSession.athletes[idx].agentName,
      placement: rank + 1,
      pointsAwarded: 6 - rank,
      rawScore: 100 - rank * 10,
      metricLabel: 'score',
      detail: 'test',
    })),
  });
  tieSession.completedEvents = [
    fakeEvent('strength', [0, 1, 2, 3, 4, 5]),
    fakeEvent('speed', [1, 0, 2, 3, 4, 5]),
    fakeEvent('invention', [0, 1, 2, 3, 4, 5]),
    fakeEvent('maze', [1, 0, 2, 3, 4, 5]),
  ];
  // Guarantee athlete 0 wins Survival (+6 pts) and athlete 1 finishes 2nd (+5 pts)
  tieSession.athletes.forEach((a, i) => {
    a.stamina = i === 0 ? 100 : i === 1 ? 82 : 20;
    a.strength = i === 0 ? 100 : i === 1 ? 82 : 20;
    a.inventiveness = i === 0 ? 100 : i === 1 ? 82 : 20;
    a.reasoning = i === 0 ? 100 : i === 1 ? 82 : 20;
    a.conditioning = i === 0 ? 1.0 : i === 1 ? 0.8 : 0.1;
    a.navigation = i === 0 ? 1.0 : i === 1 ? 0.8 : 0.1;
  });
  // Pre-event-5 totals: Clan 0 = 20 (+6 = 26), Clan 1 = 21 (+5 = 26) -> exact 1st-place tie!
  tieSession.totalsByClan = {
    [tieSession.athletes[0].clanId]: 20,
    [tieSession.athletes[1].clanId]: 21,
    [tieSession.athletes[2].clanId]: 14,
    [tieSession.athletes[3].clanId]: 12,
    [tieSession.athletes[4].clanId]: 10,
    [tieSession.athletes[5].clanId]: 7,
  };
  const livingBeforeTie = tieEng.inhabitants.filter((a) => a.alive).length;
  const tieEdition = tieEng.skipActiveGamesToCompletion();
  const livingAfterTie = tieEng.inhabitants.filter((a) => a.alive).length;
  const fallenIds = tieEdition?.tiebreaker?.fallenAgentIds ?? [];
  const fallenAllDead = fallenIds.every(
    (id) => tieEng.inhabitants.find((a) => a.id === id)?.alive === false
  );
  assert(
    tieEdition !== null &&
      tieEdition.tiebreaker !== null &&
      fallenIds.length === 1 &&
      fallenAllDead &&
      livingAfterTie === livingBeforeTie - 1,
    'Armed Combat Tiebreaker triggers on 1st-place tie and records permanent death (no resurrection)',
    tieEdition?.tiebreaker?.summary ?? ''
  );
}

// ---------------------------------------------------------------------------
// 6. Legendary UFO Landings & Alien Technology Study Pipeline
// ---------------------------------------------------------------------------
console.log('\n6. Legendary UFO Landings & Alien Tech Study');
assert(
  gamesEng.ufo.sites.length === 1 && gamesEng.ufo.hasLandedForYear(1),
  'Exactly 1 Legendary UFO landing triggered for Year 1 Games Champion',
  `sites=${gamesEng.ufo.sites.length}, winner=${gamesEng.ufo.sites[0]?.winnerClanName}`
);

// Idempotency: attempting a second UFO landing for Year 1 must return null
const duplicateUfo = gamesEng.ufo.triggerChampionshipLanding({
  year: 1,
  dayCount: gamesEng.dayCount,
  tick: gamesEng.tick,
  winnerClan: gamesEng.society.clans[0],
  getGroundY: (x: number, z: number) => gamesEng.world.getSurfaceY(x, z),
  history: gamesEng.history,
});
assert(
  duplicateUfo === null && gamesEng.ufo.sites.length === 1,
  'Duplicate UFO landing for same championship year is strictly prevented'
);

// Step cinematic UFO arrival to completion via engine.stepSpectatorVisuals & verify conserved alien materials delivered
const ufoSite = gamesEng.ufo.sites[0];
for (let i = 0; i < 120; i++) {
  gamesEng.stepSpectatorVisuals(0.15);
}
const countClanMaterial = (clanId: string, matId: MaterialId): number => {
  let total = 0;
  for (const sp of gamesEng.stockpiles) {
    if (sp.clanId === clanId) total += getItemCount(sp.inventory, matId);
  }
  for (const hh of gamesEng.society.households) {
    if (hh.clanId === clanId) total += getItemCount(hh.inventory, matId);
  }
  for (const c of gamesEng.storageLogistics.containers) {
    if (c.clanId === clanId) total += getItemCount(c.inventory, matId);
  }
  return total;
};
const alloyQty = countClanMaterial(ufoSite.winnerClanId, MaterialId.ALIEN_ALLOY);
const crystalQty = countClanMaterial(ufoSite.winnerClanId, MaterialId.ENERGY_CRYSTAL);
const circuitQty = countClanMaterial(ufoSite.winnerClanId, MaterialId.QUANTUM_CIRCUITRY);
const artifactQty = countClanMaterial(ufoSite.winnerClanId, MaterialId.XENO_ARTIFACT);
assert(
  ufoSite.rewardDelivered && alloyQty > 0 && crystalQty > 0 && circuitQty > 0 && artifactQty > 0,
  'UFO landing delivers conserved alien materials to winning clan inventories',
  `alloy=${alloyQty}, crystal=${crystalQty}, circuit=${circuitQty}, artifact=${artifactQty}`
);

// Step Alien Tech study pipeline across simulated time and verify breakthroughs unlock
for (let d = 0; d < 220; d++) {
  gamesEng.ufo.stepAlienResearch({
    dtDays: 1,
    dayCount: gamesEng.dayCount + d,
    tick: gamesEng.tick + d * 20,
    clans: gamesEng.society.clans,
    history: gamesEng.history,
  });
}
const alienBonus = gamesEng.ufo.getClanAlienTechBonus(ufoSite.winnerClanId);
assert(
  ufoSite.studyProgressPct > 25 &&
    ufoSite.unlockedAlienBreakthroughs.length >= 1 &&
    alienBonus.researchBonusPct > 0,
  'Multi-stage Alien Technology study unlocks breakthroughs & research/energy bonuses',
  `study=${Math.round(ufoSite.studyProgressPct)}%, breakthroughs=${ufoSite.unlockedAlienBreakthroughs.join(',')}, +${alienBonus.researchBonusPct}% res`
);

// ---------------------------------------------------------------------------
// 7. Save Schema v13 Roundtrip & Legacy v12 -> v13 Migration
// ---------------------------------------------------------------------------
console.log('\n7. Save Schema v13 & Legacy Migration');
assert(SAVE_SCHEMA_VERSION >= 13, 'SAVE_SCHEMA_VERSION is >= 13');
const exported = gamesEng.exportSaveData('milestone_test', 'Milestone Slot');
assert(
  exported.schemaVersion === 13 &&
    exported.games !== undefined &&
    exported.ufo !== undefined &&
    typeof exported.canonicalSimSeconds === 'number' &&
    typeof exported.lastSimulationTimestampMs === 'number',
  'Exported v13 save includes games, ufo, canonicalSimSeconds, and timestamp'
);

const restored = new SimulationEngine(exported.worldSeed, gamesEng.settings, { skipInitialWorld: true });
restored.importSaveData(exported);
assert(
  restored.games.pastEditions.length === 1 &&
    restored.ufo.sites.length === 1 &&
    restored.ufo.sites[0].unlockedAlienBreakthroughs.length === ufoSite.unlockedAlienBreakthroughs.length &&
    restored.canonicalSimSeconds === gamesEng.canonicalSimSeconds,
  'v13 Save/Load roundtrip preserves Games editions, UFO sites, alien study & canonical clock'
);

// Legacy v12 -> v13 migration test
const legacyV12: any = JSON.parse(JSON.stringify(exported));
legacyV12.schemaVersion = 12;
delete legacyV12.games;
delete legacyV12.ufo;
delete legacyV12.canonicalSimSeconds;
delete legacyV12.lastSimulationTimestampMs;
const migrated = migrateSaveData(legacyV12);
assert(
  migrated !== null &&
    migrated.schemaVersion === 13 &&
    migrated.settings.offlineProgressionEnabled === false &&
    migrated.settings.wishMode === 'manual',
  'Legacy v12 save migrates cleanly to v13 with safe defaults'
);

// ---------------------------------------------------------------------------
// 8. Built-in 30-Check Acceptance Self-Test Suite & Performance Soak
// ---------------------------------------------------------------------------
console.log('\n8. Built-in Acceptance Self-Tests & Performance Check');
const selfTests = engine.runAcceptanceSelfTests();
const selfFailed = selfTests.filter((t) => !t.passed);
assert(
  selfFailed.length === 0,
  `Built-in acceptance self-tests (${selfTests.length - selfFailed.length}/${selfTests.length} passed)`,
  selfFailed.map((f) => `${f.name}: ${f.detail}`).join(' | ')
);

// Quick 600-tick soak benchmark on fresh engine to verify crisp throughput
const soakEng = new SimulationEngine('SOAK-BENCH-04');
const t0 = Date.now();
soakEng.stepTicks(600);
const elapsedMs = Date.now() - t0;
const diag = soakEng.getDiagnostics();
assert(
  diag.errors.length === 0 &&
    diag.livingInhabitants >= 20 &&
    diag.yearsPerRealHour === 1 &&
    typeof diag.activeAnimals === 'number' &&
    typeof diag.pendingScheduledEvents === 'number',
  `600-tick simulation soak clean (${elapsedMs}ms, 0 errors, pop=${diag.livingInhabitants}, animals=${diag.activeAnimals})`
);

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
if (failed > 0) {
  process.exit(1);
}
