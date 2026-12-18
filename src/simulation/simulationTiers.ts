/**
 * Three Simulation-Detail Tiers (Nearby / Regional / Distant) & Predictive Workload Forecaster.
 *
 * Ensures mobile-friendly performance at high populations while strictly preserving
 * causal simulation integrity and camera-independence:
 *  - Tier 1 (NEARBY): Full 20Hz micro-physics, local collision, A* pathing, step-by-step animation.
 *  - Tier 2 (REGIONAL): Batched 2x-3x stride stepping with scaled dt, preserving exact inventory,
 *    nutrition, shelter construction, and social transitions.
 *  - Tier 3 (DISTANT): Event-driven / coarse-stride stepping with scaled dt — distant populations
 *    continue aging, eating, gathering, constructing homes, reproducing, and generating Chronicle
 *    events without ever freezing or losing resources.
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

export interface WorkloadForecast {
  predictedTickMs: number;
  workloadLevel: 'light' | 'moderate' | 'heavy' | 'critical';
  drivers: string[];
  recommendedSimMode: SimulationQualityMode;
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
  policy: SimulationTierPolicy
): { shouldStep: boolean; dtMultiplier: number } {
  if (tier === 'nearby') {
    return { shouldStep: true, dtMultiplier: 1 };
  }
  const stride = tier === 'regional' ? policy.regionalStepStride : policy.distantStepStride;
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

  // Deterministic analytical cost model blended with observed tick average
  const baseMs = 0.25 + livingPopulation * 0.045 + activeHomeBuilds * 0.06 + activeFires * 0.08 + dynamicObjectCount * 0.004;
  const seasonMult = season === 'Spring' ? 1.12 : season === 'Winter' ? 1.08 : 1.0;
  const analyticalMs = baseMs * seasonMult;
  const predictedTickMs = Number(
    (observedAvgTickMs > 0 ? observedAvgTickMs * 0.65 + analyticalMs * 0.35 : analyticalMs).toFixed(2)
  );

  if (livingPopulation >= 80) drivers.push(`High population (${livingPopulation})`);
  if (activeHomeBuilds >= 6) drivers.push(`${activeHomeBuilds} active home builds`);
  if (activeFires >= 4) drivers.push(`${activeFires} active fires`);
  if (dynamicObjectCount >= 120) drivers.push(`${dynamicObjectCount} dynamic physics bundles`);
  if (season === 'Spring') drivers.push('Spring planting & wildlife growth surge');
  if (season === 'Winter') drivers.push('Winter hearth heating & frost checks');
  if (drivers.length === 0) drivers.push('Steady nominal load');

  let workloadLevel: WorkloadForecast['workloadLevel'] = 'light';
  let recommendedSimMode: SimulationQualityMode = 'high';
  if (predictedTickMs >= 10 || livingPopulation >= 400) {
    workloadLevel = 'critical';
    recommendedSimMode = 'eco';
  } else if (predictedTickMs >= 5 || livingPopulation >= 120) {
    workloadLevel = 'heavy';
    recommendedSimMode = 'eco';
  } else if (predictedTickMs >= 2.2 || livingPopulation >= 35) {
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
