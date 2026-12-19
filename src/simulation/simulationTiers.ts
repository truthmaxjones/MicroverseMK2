/**
 * Three Simulation-Detail Tiers (Nearby / Regional / Distant), Adaptive Population
 * Quality Governor, & Predictive Workload Forecaster.
 *
 * Ensures mobile & desktop scalability from 12 founders up through 10,000–25,000+
 * inhabitants while strictly preserving causal simulation integrity and camera-independence:
 *  - Tier A (NEARBY): Full 20Hz micro-physics, local collision, A* pathing, step-by-step animation.
 *  - Tier B (REGIONAL): Batched stride stepping with exact scaled dt (`effDt = dt * stride`),
 *    preserving exact inventory, nutrition, shelter construction, and social transitions.
 *  - Tier C (DISTANT): Event-driven O(1) causal stepping with exact scaled dt — distant populations
 *    continue aging, eating real food, gathering, constructing homes, reproducing, advancing
 *    persistent plans, and generating Chronicle events without ever freezing or losing resources.
 *
 * Simulation Quality (`high` | `balanced` | `eco`) is strictly independent from Visual Quality
 * (`low` | `medium` | `high` | `ultra` | `auto`).
 */

import type { SeasonName } from './history';

export type SimulationDetailTier = 'nearby' | 'regional' | 'distant';
export type SimulationQualityMode = 'high' | 'balanced' | 'eco';

export interface SimulationTierPolicy {
  mode: SimulationQualityMode;
  label: string;
  description: string;
  nearbyRadiusM: number;
  regionalRadiusM: number;
  regionalStepStride: number; // ticks between batched regional updates
  distantStepStride: number; // ticks between batched distant updates
  aiRoutineEvalIntervalTicks: number;
}

export const SIMULATION_TIER_POLICIES: Record<SimulationQualityMode, SimulationTierPolicy> = {
  high: {
    mode: 'high',
    label: 'High Fidelity',
    description: 'Wide full-detail radius around observer; regional 2-tick batching, distant 3-tick causal batching.',
    nearbyRadiusM: 120,
    regionalRadiusM: 280,
    regionalStepStride: 2,
    distantStepStride: 3,
    aiRoutineEvalIntervalTicks: 10,
  },
  balanced: {
    mode: 'balanced',
    label: 'Balanced (Mobile Default)',
    description: 'Full fidelity near camera (75m); regional 2-tick and distant 4-tick causal stepping. Distant life never freezes.',
    nearbyRadiusM: 75,
    regionalRadiusM: 200,
    regionalStepStride: 2,
    distantStepStride: 4,
    aiRoutineEvalIntervalTicks: 14,
  },
  eco: {
    mode: 'eco',
    label: 'Eco (Large Population)',
    description: 'Compact nearby radius (48m); regional 3-tick and distant 5-tick causal stepping for high population scalability.',
    nearbyRadiusM: 48,
    regionalRadiusM: 145,
    regionalStepStride: 3,
    distantStepStride: 5,
    aiRoutineEvalIntervalTicks: 18,
  },
};

export interface SimulationTierCounts {
  nearby: number;
  regional: number;
  distant: number;
  transitionsTotal: number;
}

export type PopulationScaleBand =
  | 'hamlet'      // <= 120
  | 'village'     // 121..600
  | 'town'        // 601..2,000
  | 'city'        // 2,001..6,000
  | 'metropolis'  // 6,001..15,000
  | 'planetary';  // 15,001+

export interface PopulationGovernorState {
  band: PopulationScaleBand;
  livingPopulation: number;
  effectiveNearbyCap: number;
  effectiveRegionalCap: number;
  effectiveRegionalStride: number;
  effectiveDistantStride: number;
  spatialRebuildIntervalTicks: number;
  distantCausalFastPath: boolean;
  reason: string;
}

export interface WorkloadForecast {
  predictedTickMs: number;
  workloadLevel: 'light' | 'moderate' | 'heavy' | 'critical';
  drivers: string[];
  recommendedSimMode: SimulationQualityMode;
}

/**
 * Computes population-aware adaptive simulation strides and Tier A/B/C scheduling budgets.
 * Strictly preserves exact `effDt = dt * stride`, zero-drop time, and camera-independent causality.
 */
export function computePopulationGovernorState(params: {
  basePolicy: SimulationTierPolicy;
  livingPopulation: number;
  observedTickMs: number;
}): PopulationGovernorState {
  const { basePolicy, livingPopulation, observedTickMs } = params;
  const underCpuPressure = observedTickMs > 10;

  if (livingPopulation <= 120) {
    return {
      band: 'hamlet',
      livingPopulation,
      effectiveNearbyCap: 120,
      effectiveRegionalCap: 120,
      effectiveRegionalStride: basePolicy.regionalStepStride,
      effectiveDistantStride: basePolicy.distantStepStride,
      spatialRebuildIntervalTicks: 1,
      distantCausalFastPath: false,
      reason: 'Nominal population (<=120); full micro-fidelity enabled across tiers.',
    };
  }
  if (livingPopulation <= 600) {
    return {
      band: 'village',
      livingPopulation,
      effectiveNearbyCap: underCpuPressure ? 28 : 44,
      effectiveRegionalCap: underCpuPressure ? 40 : 64,
      effectiveRegionalStride: Math.max(basePolicy.regionalStepStride, 3),
      effectiveDistantStride: Math.max(basePolicy.distantStepStride, underCpuPressure ? 8 : 6),
      spatialRebuildIntervalTicks: 2,
      distantCausalFastPath: true,
      reason: `Village scale (${livingPopulation} people); Tier C O(1) causal stepper active (stride ${underCpuPressure ? 8 : 6}).`,
    };
  }
  if (livingPopulation <= 2000) {
    const dStride = underCpuPressure ? 16 : 12;
    return {
      band: 'town',
      livingPopulation,
      effectiveNearbyCap: underCpuPressure ? 22 : 34,
      effectiveRegionalCap: underCpuPressure ? 32 : 48,
      effectiveRegionalStride: Math.max(basePolicy.regionalStepStride, 4),
      effectiveDistantStride: dStride,
      spatialRebuildIntervalTicks: 4,
      distantCausalFastPath: true,
      reason: `Town scale (${livingPopulation} people); Tier C causal batching (stride ${dStride}), pooled 4-tick spatial refresh.`,
    };
  }
  if (livingPopulation <= 6000) {
    const dStride = underCpuPressure ? 32 : 24;
    return {
      band: 'city',
      livingPopulation,
      effectiveNearbyCap: underCpuPressure ? 18 : 28,
      effectiveRegionalCap: underCpuPressure ? 24 : 38,
      effectiveRegionalStride: Math.max(basePolicy.regionalStepStride, 6),
      effectiveDistantStride: dStride,
      spatialRebuildIntervalTicks: 8,
      distantCausalFastPath: true,
      reason: `City scale (${livingPopulation} people); Tier C causal batching (stride ${dStride}), nearby cap ${underCpuPressure ? 18 : 28}.`,
    };
  }
  if (livingPopulation <= 15000) {
    const dStride = underCpuPressure ? 50 : 40;
    return {
      band: 'metropolis',
      livingPopulation,
      effectiveNearbyCap: underCpuPressure ? 14 : 22,
      effectiveRegionalCap: underCpuPressure ? 18 : 28,
      effectiveRegionalStride: Math.max(basePolicy.regionalStepStride, 8),
      effectiveDistantStride: dStride,
      spatialRebuildIntervalTicks: 12,
      distantCausalFastPath: true,
      reason: `Metropolis scale (${livingPopulation} people); Tier C causal batching (stride ${dStride}), nearby cap ${underCpuPressure ? 14 : 22}.`,
    };
  }

  const dStride = underCpuPressure ? 80 : 60;
  return {
    band: 'planetary',
    livingPopulation,
    effectiveNearbyCap: underCpuPressure ? 12 : 18,
    effectiveRegionalCap: underCpuPressure ? 14 : 22,
    effectiveRegionalStride: Math.max(basePolicy.regionalStepStride, 10),
    effectiveDistantStride: dStride,
    spatialRebuildIntervalTicks: 16,
    distantCausalFastPath: true,
    reason: `Planetary scale (${livingPopulation} people); Tier C causal batching (stride ${dStride}), zero-drop time preserved.`,
  };
}

/**
 * Classifies an entity at (x, z) relative to observer focus (focusX, focusZ).
 * Observed/selected agents can be pinned to Tier 1 ('nearby').
 */
export function classifySimulationTier(
  x: number,
  z: number,
  focusX: number,
  focusZ: number,
  policy: SimulationTierPolicy,
  isObservedPin = false
): SimulationDetailTier {
  if (isObservedPin) return 'nearby';
  const dx = x - focusX;
  const dz = z - focusZ;
  const distSq = dx * dx + dz * dz;
  const nearSq = policy.nearbyRadiusM * policy.nearbyRadiusM;
  if (distSq <= nearSq) return 'nearby';
  const regSq = policy.regionalRadiusM * policy.regionalRadiusM;
  if (distSq <= regSq) return 'regional';
  return 'distant';
}

/**
 * Determines whether an agent in `tier` should execute its batched movement/action step on `tick`,
 * returning the effective `dtMultiplier` so total simulated time & physiology remain exact across tiers.
 *
 * Uses deterministic per-agent phase bucketing (`agentIndex % stride`) to spread CPU load evenly across ticks!
 */
export function getTierStepSchedule(
  tier: SimulationDetailTier,
  tick: number,
  agentIndex: number,
  policy: SimulationTierPolicy,
  governor?: PopulationGovernorState
): { shouldStep: boolean; dtMultiplier: number } {
  if (tier === 'nearby') {
    return { shouldStep: true, dtMultiplier: 1 };
  }
  const stride =
    tier === 'regional'
      ? governor?.effectiveRegionalStride ?? policy.regionalStepStride
      : governor?.effectiveDistantStride ?? policy.distantStepStride;
  if (stride <= 1) return { shouldStep: true, dtMultiplier: 1 };
  const phase = agentIndex % stride;
  return {
    shouldStep: tick % stride === phase,
    dtMultiplier: stride,
  };
}

/**
 * Deterministic predictive workload forecaster based on real simulation drivers
 * (population count, active construction, active fires, season transition, dynamic bundles).
 */
export function forecastSimulationWorkload(params: {
  livingPopulation: number;
  activeHomeBuilds: number;
  activeFires: number;
  dynamicObjectCount: number;
  season: SeasonName;
  observedAvgTickMs: number;
}): WorkloadForecast {
  const { livingPopulation, activeHomeBuilds, activeFires, dynamicObjectCount, season, observedAvgTickMs } = params;
  const drivers: string[] = [];

  // Cost model accounts for Tier C causal batching at large population scales
  const effectivePerPersonMs = livingPopulation > 1000 ? 0.0025 : livingPopulation > 200 ? 0.009 : 0.04;
  const baseMs =
    0.25 +
    livingPopulation * effectivePerPersonMs +
    activeHomeBuilds * 0.04 +
    activeFires * 0.06 +
    dynamicObjectCount * 0.003;
  const seasonMult = season === 'Spring' ? 1.12 : season === 'Winter' ? 1.08 : 1.0;
  const analyticalMs = baseMs * seasonMult;
  const predictedTickMs = Number(
    (observedAvgTickMs > 0 ? observedAvgTickMs * 0.65 + analyticalMs * 0.35 : analyticalMs).toFixed(2)
  );

  if (livingPopulation >= 1000) drivers.push(`Large civilization (${livingPopulation.toLocaleString()} people)`);
  else if (livingPopulation >= 80) drivers.push(`Growing population (${livingPopulation})`);
  if (activeHomeBuilds >= 6) drivers.push(`${activeHomeBuilds} active home builds`);
  if (activeFires >= 4) drivers.push(`${activeFires} active fires`);
  if (dynamicObjectCount >= 120) drivers.push(`${dynamicObjectCount} dynamic physics bundles`);
  if (season === 'Spring') drivers.push('Spring planting & wildlife growth surge');
  if (season === 'Winter') drivers.push('Winter hearth heating & frost checks');
  if (drivers.length === 0) drivers.push('Steady nominal load');

  let workloadLevel: WorkloadForecast['workloadLevel'] = 'light';
  let recommendedSimMode: SimulationQualityMode = 'high';
  if (predictedTickMs >= 10 || livingPopulation >= 1000) {
    workloadLevel = 'critical';
    recommendedSimMode = 'eco';
  } else if (predictedTickMs >= 5 || livingPopulation >= 250) {
    workloadLevel = 'heavy';
    recommendedSimMode = 'eco';
  } else if (predictedTickMs >= 2.2 || livingPopulation >= 45) {
    workloadLevel = 'moderate';
    recommendedSimMode = 'balanced';
  }

  return {
    predictedTickMs,
    workloadLevel,
    drivers,
    recommendedSimMode,
  };
}
