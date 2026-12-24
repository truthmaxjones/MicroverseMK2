/**
 * Small deterministic utility helpers for civilization goal scoring.
 * Keep these pure so their behavior can be regression-tested independently.
 */
export interface RoadProjectUtilityInput {
  priority: number;
  distance: number;
  woodNeeded: number;
  availableWood: number;
}

/** Returns a bounded 0..18 score; infeasible or implausible projects score zero. */
export function scoreRoadProjectUtility(input: RoadProjectUtilityInput): number {
  const { priority, distance, woodNeeded, availableWood } = input;
  if (
    !Number.isFinite(priority) || !Number.isFinite(distance) ||
    !Number.isFinite(woodNeeded) || !Number.isFinite(availableWood) ||
    distance < 8 || distance > 24 || woodNeeded <= 0 || availableWood < woodNeeded
  ) return 0;
  const reserveRatio = Math.max(0, Math.min(1, (availableWood - woodNeeded) / Math.max(1, woodNeeded * 2)));
  const raw = priority * 3 - distance * 0.45 - woodNeeded * 0.35 + reserveRatio * 2;
  return Number(Math.max(0, Math.min(18, raw)).toFixed(2));
}

export interface ExplorationUtilityInput {
  isChild: boolean;
  curiosity: number;
  boldness: number;
  hunger: number;
  hydration: number;
  energy: number;
  hasProvisions: boolean;
}

/** Exploration remains optional: critical survival needs always suppress it. */
export function scoreExplorationUtility(input: ExplorationUtilityInput): number {
  const { isChild, curiosity, boldness, hunger, hydration, energy, hasProvisions } = input;
  if (hunger >= 85 || hydration <= 20 || energy <= 10) return 0;
  let score = (isChild ? 10 : 16) + curiosity * 18 + boldness * 10;
  if (hunger > 65) score -= 18;
  else if (hunger > 50) score -= 8;
  if (hydration < 40) score -= 18;
  else if (hydration < 55) score -= 8;
  if (energy < 25) score -= 14;
  else if (energy < 40) score -= 6;
  if (!hasProvisions) score -= 8;
  return Number(Math.max(0, Math.min(60, score)).toFixed(2));
}
