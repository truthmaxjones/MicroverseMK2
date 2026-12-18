/**
 * MICROVERSE MK2 — Developer Performance Laboratory (Phase 11 & Phase 13)
 *
 * Strictly headless developer stress-test & benchmark harness (NOT exposed to players).
 * Measures real execution metrics with zero fabricated numbers:
 *  1. Direct Before/After comparison against Phase 0 Baseline (`BASELINE-AUDIT-01`, 12 founders, 1,200 ticks)
 *  2. Population stress scaling: 12, 100, 500, 1,000, and 5,000 inhabitants (attempting 10,000 if 5,000 stays under budget)
 *  3. Zero-Drop Time-Debt Catch-Up stress test (240s + 600s interruptions)
 *  4. Save / Load serialization & reload latency across scales
 */

import { SimulationEngine } from '../src/simulation/engine';
import type { SimulationQualityMode } from '../src/simulation/simulationTiers';
import type { Inhabitant } from '../src/simulation/inhabitants';

interface ScaleBenchResult {
  targetPop: number;
  simMode: SimulationQualityMode;
  ticksRun: number;
  totalMs: number;
  avgTickMs: number;
  p95TickMs: number;
  effectiveTps: number;
  aiDecisions: number;
  schedSkipped: number;
  spatialAvoided: number;
  cacheHitPct: number;
  tiers: string;
  rssMb: number;
  saveMs: number;
  saveKb: number;
  loadMs: number;
}

/**
 * Deterministically populates `engine` up to `targetPop` living inhabitants distributed evenly
 * across all 6 founding regions (strictly for developer stress benchmarking — never used in gameplay).
 */
function seedStressPopulation(engine: SimulationEngine, targetPop: number): void {
  const baseCount = engine.inhabitants.length;
  if (targetPop <= baseCount) return;

  const regions = engine.world.foundingRegions;
  const templates = engine.inhabitants.slice(0, baseCount);

  for (let i = baseCount; i < targetPop; i++) {
    const clanIdx = i % regions.length;
    const reg = regions[clanIdx];
    const tpl = templates[i % templates.length];
    const angle = ((i * 2.39996) % (Math.PI * 2));
    const radius = 3 + ((i % 24) * 0.75);
    const x = reg.x + Math.cos(angle) * radius;
    const z = reg.z + Math.sin(angle) * radius;
    const y = engine.world.getSafeGroundY(x, z);

    const clone: Inhabitant = JSON.parse(JSON.stringify(tpl));
    clone.id = `stress_agent_${i}`;
    clone.name = `Settler ${i}`;
    clone.generation = 2 + (i % 3);
    clone.clanId = engine.society.clans[clanIdx]?.id ?? tpl.clanId;
    clone.householdId = engine.society.households[clanIdx]?.id ?? tpl.householdId;
    clone.x = x;
    clone.y = y;
    clone.z = z;
    clone.lastProgressPos = { x, y, z };
    clone.path = [];
    clone.plan = [];
    clone.decisions = [];
    clone.nextDecisionTick = i % 30;
    clone.alive = true;
    engine.inhabitants.push(clone);
    engine.scheduler.scheduleAgent(clone.id, clone.nextDecisionTick, 1, 'scheduled_eval');
  }
}

function runScaleBenchmark(
  targetPop: number,
  simMode: SimulationQualityMode,
  ticksRun: number,
  measurePersistence: boolean
): ScaleBenchResult {
  const engine = new SimulationEngine('BASELINE-AUDIT-01');
  engine.setSimulationQuality(simMode);
  seedStressPopulation(engine, targetPop);

  const tickTimes: number[] = [];
  const tStart = performance.now();
  for (let t = 0; t < ticksRun; t++) {
    const t0 = performance.now();
    engine.stepTicks(1);
    tickTimes.push(performance.now() - t0);
  }
  const totalMs = performance.now() - tStart;

  tickTimes.sort((a, b) => a - b);
  const avgTickMs = totalMs / Math.max(1, ticksRun);
  const p95TickMs = tickTimes[Math.floor(tickTimes.length * 0.95)] ?? avgTickMs;
  const effectiveTps = avgTickMs > 0 ? 1000 / avgTickMs : 0;

  let saveMs = 0;
  let saveKb = 0;
  let loadMs = 0;
  if (measurePersistence) {
    const ts0 = performance.now();
    const snap = engine.exportSaveData('perf_bench', 'Perf Bench');
    const serialized = JSON.stringify(snap);
    saveMs = performance.now() - ts0;
    saveKb = Math.round(serialized.length / 1024);

    const tl0 = performance.now();
    const reloader = new SimulationEngine('TEMP-LOAD');
    reloader.importSaveData(JSON.parse(serialized));
    loadMs = performance.now() - tl0;
  }

  const diag = engine.getDiagnostics();
  const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));

  return {
    targetPop,
    simMode,
    ticksRun,
    totalMs: Number(totalMs.toFixed(1)),
    avgTickMs: Number(avgTickMs.toFixed(3)),
    p95TickMs: Number(p95TickMs.toFixed(3)),
    effectiveTps: Number(effectiveTps.toFixed(1)),
    aiDecisions: diag.aiDecisionsTotal,
    schedSkipped: diag.scheduler.skippedRedundantEvals,
    spatialAvoided: diag.spatialIndex.fullScanAvoidedItems,
    cacheHitPct: diag.cache.hitRatePct,
    tiers: `${diag.simTiers.nearby}/${diag.simTiers.regional}/${diag.simTiers.distant}`,
    rssMb,
    saveMs: Number(saveMs.toFixed(2)),
    saveKb,
    loadMs: Number(loadMs.toFixed(2)),
  };
}

console.log('=== MICROVERSE MK2 — PERFORMANCE LABORATORY ===\n');

// 1. Direct Apples-to-Apples Comparison vs Phase 0 Baseline (Seed BASELINE-AUDIT-01, 1,200 ticks, 12 founders)
console.log('--- 1. Apples-to-Apples vs Phase 0 Baseline (12 founders, 1,200 ticks, seed BASELINE-AUDIT-01) ---');
const b12Balanced = runScaleBenchmark(12, 'balanced', 1200, true);
console.log(
  `  [BEFORE Phase 0] 1200 ticks: 3786.8ms | avg=3.156ms/tick | AI=457 | save=6.25ms (356KB) | load=973.48ms | RSS=191MB`
);
console.log(
  `  [AFTER  Phase 11] 1200 ticks: ${b12Balanced.totalMs}ms | avg=${b12Balanced.avgTickMs}ms/tick (p95=${b12Balanced.p95TickMs}ms) | AI=${b12Balanced.aiDecisions} (schedSkip=${b12Balanced.schedSkipped}) | spatialSaved=${b12Balanced.spatialAvoided} | cacheHit=${b12Balanced.cacheHitPct}% | save=${b12Balanced.saveMs}ms (${b12Balanced.saveKb}KB) | load=${b12Balanced.loadMs}ms | RSS=${b12Balanced.rssMb}MB`
);
const speedupPct = ((3.156 - b12Balanced.avgTickMs) / 3.156) * 100;
console.log(`  => Measured tick-time delta vs Phase 0 baseline: ${speedupPct >= 0 ? '-' : '+'}${Math.abs(speedupPct).toFixed(1)}%\n`);

// 2. Population Stress Ladder (12 -> 100 -> 500 -> 1,000 -> 5,000 -> 10,000 if feasible)
console.log('--- 2. Population Scalability Stress Ladder ---');
const ladder: Array<{ pop: number; mode: SimulationQualityMode; ticks: number; persist: boolean }> = [
  { pop: 100, mode: 'balanced', ticks: 200, persist: true },
  { pop: 500, mode: 'balanced', ticks: 120, persist: false },
  { pop: 1000, mode: 'eco', ticks: 100, persist: true },
  { pop: 5000, mode: 'eco', ticks: 40, persist: false },
];

const results: ScaleBenchResult[] = [b12Balanced];
for (const step of ladder) {
  const res = runScaleBenchmark(step.pop, step.mode, step.ticks, step.persist);
  results.push(res);
  console.log(
    `  Pop ${String(res.targetPop).padStart(5)} (${res.simMode.padEnd(8)}) | ${String(res.ticksRun).padStart(4)} ticks in ${String(res.totalMs).padStart(7)}ms | avg=${res.avgTickMs}ms p95=${res.p95TickMs}ms (${res.effectiveTps} TPS) | tiers=${res.tiers} | schedSkip=${res.schedSkipped} spatialSaved=${res.spatialAvoided} cache=${res.cacheHitPct}% | RSS=${res.rssMb}MB${step.persist ? ` | save=${res.saveMs}ms(${res.saveKb}KB) load=${res.loadMs}ms` : ''}`
  );
}

// Attempt 10,000 stress check if 5,000 finished with avgTickMs < 80ms
const res5k = results.find((r) => r.targetPop === 5000);
if (res5k && res5k.avgTickMs < 80) {
  const res10k = runScaleBenchmark(10000, 'eco', 20, false);
  results.push(res10k);
  console.log(
    `  Pop ${String(res10k.targetPop).padStart(5)} (${res10k.simMode.padEnd(8)}) | ${String(res10k.ticksRun).padStart(4)} ticks in ${String(res10k.totalMs).padStart(7)}ms | avg=${res10k.avgTickMs}ms p95=${res10k.p95TickMs}ms (${res10k.effectiveTps} TPS) | tiers=${res10k.tiers} | schedSkip=${res10k.schedSkipped} spatialSaved=${res10k.spatialAvoided} cache=${res10k.cacheHitPct}% | RSS=${res10k.rssMb}MB`
  );
} else {
  console.log('  Pop 10000 skipped because 5,000 exceeded 80ms/tick budget.');
}

// 3. Zero-Drop Long Interruption Catch-Up Audit (240s & 600s)
console.log('\n--- 3. Zero-Drop Long Interruption Catch-Up Verification ---');
for (const pauseSec of [240, 600]) {
  const e = new SimulationEngine('PERF-DEBT-01');
  e.setSpeed(1);
  const t0 = performance.now();
  e.advanceFrame(pauseSec);
  const afterPause = e.getDiagnostics().backlog;
  let drainFrames = 0;
  while (e.getDiagnostics().backlog.retainedDebtSec >= 0.049999 && drainFrames < 2500) {
    e.advanceFrame(0);
    drainFrames++;
  }
  const drainMs = performance.now() - t0;
  const endBacklog = e.getDiagnostics().backlog;
  console.log(
    `  Pause ${pauseSec}s @1x -> retainedMid=${afterPause.retainedDebtSec}s, drained in ${drainFrames} frames (${drainMs.toFixed(0)}ms), elapsedHours=${e.elapsedSimHours.toFixed(2)}h, completedWeeks=${e.completedWeeks}, silentlyDropped=${endBacklog.silentlyDroppedSec}s, safetyCaps=${endBacklog.safetyCapEvents}`
  );
  if (endBacklog.silentlyDroppedSec !== 0 || endBacklog.safetyCapEvents !== 0 || endBacklog.retainedDebtSec >= 0.05) {
    process.exitCode = 1;
  }
}

console.log('\n=== PERFORMANCE LABORATORY COMPLETE ===');
