/**
 * Deterministic coordination policies for civilization-scale systems.
 * These pure policies keep strategic decisions explainable and regression-testable.
 */

export interface RoadUseInput {
  priority: number;
  distance: number;
  woodNeeded: number;
  availableWood: number;
  observedTrips: number;
  tradeTrips: number;
  blockedTrips: number;
}

/** Repeated successful travel and trade make a road more valuable; repeated blockage reduces it. */
export function scoreRoadUseUtility(input: RoadUseInput): number {
  const values = Object.values(input);
  if (values.some((v) => !Number.isFinite(v)) || input.distance < 1 || input.woodNeeded < 0) return 0;
  if (input.availableWood < input.woodNeeded) return 0;
  const traffic = Math.min(1, Math.max(0, input.observedTrips) / 40);
  const trade = Math.min(1, Math.max(0, input.tradeTrips) / 20);
  const blockage = Math.min(1, Math.max(0, input.blockedTrips) / Math.max(1, input.observedTrips));
  const reserve = Math.min(1, Math.max(0, (input.availableWood - input.woodNeeded) / Math.max(1, input.woodNeeded * 2)));
  const score = input.priority * 2.2 + traffic * 8 + trade * 6 + reserve * 2 - input.distance * 0.18 - blockage * 9;
  return Number(Math.max(0, Math.min(30, score)).toFixed(2));
}

export interface DiplomacyInput {
  affinity: number; // -1..1
  trust: number; // 0..1
  sharedInterests: number; // 0..1
  scarcityPressure: number; // 0..1
  aggression: number; // 0..1
  recentConflict: number; // 0..1
}

/** Scores peaceful contact from -100 (avoid) to +100 (strongly pursue). */
export function scoreDiplomaticOpening(input: DiplomacyInput): number {
  if (Object.values(input).some((v) => !Number.isFinite(v))) return -100;
  const score = input.affinity * 35 + input.trust * 25 + input.sharedInterests * 22
    - input.scarcityPressure * 16 - input.aggression * 18 - input.recentConflict * 30;
  return Number(Math.max(-100, Math.min(100, score)).toFixed(2));
}

export interface FoodReserveInput {
  population: number;
  edibleStock: number;
  dailyConsumptionPerPerson: number;
  targetDays: number;
  spoilageRate: number; // expected fraction lost over target period, 0..1
}

/** Converts edible stores into usable reserve days and a replenishment deficit. */
export function assessFoodReserve(input: FoodReserveInput): {
  reserveDays: number;
  targetQuantity: number;
  replenishmentDeficit: number;
  security: 'critical' | 'low' | 'secure' | 'surplus';
} {
  const safe = (v: number) => Number.isFinite(v) && v >= 0;
  if (![input.population, input.edibleStock, input.dailyConsumptionPerPerson, input.targetDays, input.spoilageRate].every(safe)
    || input.dailyConsumptionPerPerson <= 0 || input.targetDays <= 0) {
    return { reserveDays: 0, targetQuantity: 0, replenishmentDeficit: 0, security: 'critical' };
  }
  const daily = input.population * input.dailyConsumptionPerPerson;
  const usable = input.edibleStock * (1 - Math.min(1, input.spoilageRate));
  const reserveDays = daily > 0 ? usable / daily : Infinity;
  const targetQuantity = daily * input.targetDays / Math.max(0.05, 1 - Math.min(0.95, input.spoilageRate));
  const replenishmentDeficit = Math.max(0, targetQuantity - input.edibleStock);
  const security = reserveDays < 2 ? 'critical' : reserveDays < 7 ? 'low' : reserveDays < input.targetDays ? 'secure' : 'surplus';
  return { reserveDays: Number(reserveDays.toFixed(2)), targetQuantity: Math.ceil(targetQuantity), replenishmentDeficit: Math.ceil(replenishmentDeficit), security };
}

export interface LivestockCareInput {
  hunger: number; // 0..100
  thirst: number; // 0..100
  health: number; // 0..100
  feedAvailable: number;
  waterAvailable: number;
  herdCapacityRatio: number; // current herd / habitat carrying capacity
}

/** Prioritizes urgent welfare and avoids breeding/expansion pressure when habitat is overloaded. */
export function scoreLivestockCare(input: LivestockCareInput): {
  carePriority: number;
  breedingAllowed: boolean;
  needsFeed: boolean;
  needsWater: boolean;
} {
  const vals = Object.values(input);
  if (vals.some((v) => !Number.isFinite(v))) return { carePriority: 100, breedingAllowed: false, needsFeed: true, needsWater: true };
  const needsFeed = input.hunger >= 35 || input.feedAvailable <= 0;
  const needsWater = input.thirst >= 30 || input.waterAvailable <= 0;
  const carePriority = Math.min(100, Math.max(0,
    Math.max(0, input.hunger) * 0.42 + Math.max(0, input.thirst) * 0.48
    + Math.max(0, 60 - input.health) * 0.7
    + (needsFeed ? 12 : 0) + (needsWater ? 14 : 0)
  ));
  return {
    carePriority: Number(carePriority.toFixed(2)),
    breedingAllowed: input.health >= 65 && input.hunger < 35 && input.thirst < 30
      && input.herdCapacityRatio < 0.9 && input.feedAvailable > 0 && input.waterAvailable > 0,
    needsFeed,
    needsWater,
  };
}

export interface JointInferenceInput {
  materialA: string;
  materialB: string;
  expectedLoadKg: number;
  hasFastenerMaterial: boolean;
  hasMortar: boolean;
  hasWeldingKnowledge: boolean;
}

/** Suggests a physically plausible fastening method; proximity alone never creates a load-bearing joint. */
export function inferStructuralJoint(input: JointInferenceInput): {
  jointKind: 'friction_fit' | 'rope_lashing' | 'wooden_peg' | 'nail' | 'metal_bracket' | 'bolt' | 'mortar' | 'weld' | null;
  quantity: number;
} {
  if (!Number.isFinite(input.expectedLoadKg) || input.expectedLoadKg < 0) return { jointKind: null, quantity: 0 };
  const a = input.materialA.toLowerCase();
  const b = input.materialB.toLowerCase();
  const timber = /wood|timber|plank/.test(a) || /wood|timber|plank/.test(b);
  const masonry = /stone|brick|concrete/.test(a) || /stone|brick|concrete/.test(b);
  let jointKind: JointInferenceInput['materialA'] extends never ? never :
    'friction_fit' | 'rope_lashing' | 'wooden_peg' | 'nail' | 'metal_bracket' | 'bolt' | 'mortar' | 'weld' | null = null;
  if (input.hasWeldingKnowledge && input.hasFastenerMaterial && /steel|iron|metal/.test(a + b)) jointKind = 'weld';
  else if (input.hasFastenerMaterial && /steel|iron|metal/.test(a + b)) jointKind = 'bolt';
  else if (input.hasMortar && masonry) jointKind = 'mortar';
  else if (input.hasFastenerMaterial && timber) jointKind = 'nail';
  else if (timber) jointKind = 'wooden_peg';
  else if (input.hasFastenerMaterial) jointKind = 'metal_bracket';
  else if (timber || masonry) jointKind = 'friction_fit';
  return { jointKind, quantity: jointKind ? Math.max(1, Math.ceil(input.expectedLoadKg / 250)) : 0 };
}
