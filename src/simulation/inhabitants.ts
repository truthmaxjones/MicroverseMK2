import {
  MaterialId,
  getMaterial,
  isEdibleMaterial,
} from './materials';
import {
  Inventory,
  addItemToInventory,
  createInventory,
  removeItemFromInventory,
} from './inventory';
import type { Vec3i } from './world';

export type Sex = 'female' | 'male';

export type LifeStage = 'infant' | 'child' | 'adolescent' | 'adult' | 'elder';

export type EconomicRole =
  | 'dependent'
  | 'forager'
  | 'woodcutter'
  | 'miner'
  | 'builder'
  | 'forester'
  | 'merchant'
  | 'caretaker';

export interface GeneticsProfile {
  /** 0.7..1.3 vitality & lifespan factor */
  vigor: number;
  /** 0.8..1.2 metabolic efficiency */
  metabolism: number;
  /** 1.54..1.94 adult target height in meters */
  staturePotentialM: number;
  /** 28..75 natural adult strength baseline */
  strengthPotential: number;
  /** 0.2..0.95 inherited personality predispositions */
  curiosityGene: number;
  diligenceGene: number;
  sociabilityGene: number;
  cautionGene: number;
  boldnessGene: number;
  /** 0.35..0.95 reproductive fertility */
  fertility: number;
  /** 0..1 continuous skin tone blend index */
  skinToneIndex: number;
  /** 0..1 hair darkness index */
  hairToneIndex: number;
}

export interface PregnancyState {
  fatherId: string;
  conceivedDay: number;
  dueDay: number;
  /** 0..1 gestation progress */
  progress: number;
}

export type AgentGoalType =
  | 'SATISFY_HUNGER'
  | 'SATISFY_THIRST'
  | 'REST_RECOVER'
  | 'GATHER_FOOD'
  | 'GATHER_WOOD'
  | 'GATHER_STONE'
  | 'DEPOSIT_RESOURCES'
  | 'BUILD_SHELTER'
  | 'BUILD_HOME'
  | 'CARE_FOR_CHILD'
  | 'PLANT_SEED'
  | 'TRADE_GOODS'
  | 'BUILD_MARKET'
  | 'SHARE_KNOWLEDGE'
  | 'EXPLORE_TERRAIN'
  | 'ESCAPE_DANGER';

export type AgentActionType =
  | 'IDLE'
  | 'MOVE'
  | 'HARVEST'
  | 'EAT'
  | 'DRINK'
  | 'REST'
  | 'DEPOSIT'
  | 'WITHDRAW'
  | 'BUILD'
  | 'BUILD_PROPERTY'
  | 'CARE'
  | 'PLANT'
  | 'TRADE'
  | 'SOCIALIZE'
  | 'PICKUP';

export interface KnownLocation {
  x: number;
  y: number;
  z: number;
  materialId: MaterialId;
  lastSeenTick: number;
  confidence: number;
}

export interface FailedTarget {
  key: string;
  expiresAtTick: number;
  reason: string;
}

export interface DecisionRecord {
  tick: number;
  goal: AgentGoalType;
  action: AgentActionType;
  reason: string;
  outcome: 'pending' | 'success' | 'failed';
}

export interface AgentPersonality {
  curiosity: number; // 0..1
  diligence: number; // 0..1
  sociability: number; // 0..1
  caution: number; // 0..1
  boldness: number; // 0..1
}

export interface AgentSkills {
  foraging: number;
  woodcutting: number;
  mining: number;
  building: number;
  navigation: number;
  forestry: number;
  trading: number;
}

export interface AgentAppearance {
  skinHex: string;
  hairHex: string;
  tunicHex: string;
  trouserHex: string;
  accentHex: string;
  hairStyle: 'short' | 'bob' | 'long' | 'bun';
}

export interface NutritionReserves {
  caloriesKcal: number; // healthy range ~1200..3200
  proteinG: number; // ~20..120
  carbsG: number; // ~50..350
  fatG: number; // ~20..120
  qualityScore: number; // 0..1 rolling nutritional quality
}

export interface BodyMetrics {
  heightM: number;
  bodyMassKg: number;
  muscleMassKg: number;
  fatMassKg: number;
  strength: number; // 10..100
  workOutputMultiplier: number;
}

export interface AgentMemory {
  foodSites: KnownLocation[];
  waterSites: KnownLocation[];
  woodSites: KnownLocation[];
  stoneSites: KnownLocation[];
  failedTargets: FailedTarget[];
  actionSuccessCounts: Record<string, { success: number; fail: number }>;
  discoveriesCount: number;
}

export interface ActionStep {
  type: AgentActionType;
  targetPos?: Vec3i;
  targetMaterialId?: MaterialId;
  targetAgentId?: string;
  propertyId?: string;
  listingId?: string;
  targetPropertyId?: string;
  targetListingId?: string;
  durationSec?: number;
  progressSec?: number;
  blueprintIndex?: number;
}

export interface Inhabitant {
  id: string;
  name: string;
  sex: Sex;
  ageYears: number;
  alive: boolean;

  // Operation 2: Identity, Genetics, Life Stage & Genealogy
  birthDay: number;
  expectedLifespanYears: number;
  lifeStage: LifeStage;
  deathDay: number | null;
  deathCause: string | null;
  generation: number;
  motherId: string | null;
  fatherId: string | null;
  adoptedByIds: string[];
  partnerId: string | null;
  formerPartnerIds: string[];
  childrenIds: string[];
  householdId: string | null;
  clanId: string | null;
  genetics: GeneticsProfile;
  pregnancy: PregnancyState | null;
  lastBirthDay: number;
  /** Personal currency balance in Settlement Marks (◈) */
  wallet: number;
  economicRole: EconomicRole;

  // Spatial physics state
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;

  // Survival & vitals (0..100)
  health: number;
  /** 0 = completely full, 100 = starving */
  hunger: number;
  /** 100 = fully hydrated, 0 = critically dehydrated */
  hydration: number;
  /** 100 = rested, 0 = exhausted */
  energy: number;
  /** 100 = fresh short-term stamina, 0 = winded */
  stamina: number;

  nutrition: NutritionReserves;
  body: BodyMetrics;
  appearance: AgentAppearance;
  personality: AgentPersonality;
  skills: AgentSkills;
  inventory: Inventory;

  // Autonomous AI state
  currentGoal: AgentGoalType;
  currentAction: AgentActionType;
  goalReason: string;
  plan: ActionStep[];
  path: Vec3i[];
  targetPos: Vec3i | null;
  stuckTimerSec: number;
  lastProgressPos: { x: number; y: number; z: number };
  nextDecisionTick: number;
  animPhase: number;
  heldMaterialId: MaterialId | null;

  memory: AgentMemory;
  relationships: Record<string, { affinity: number; sharedDiscoveries: number }>;
  decisions: DecisionRecord[];
}

export const FOUNDER_TEMPLATES: Array<{
  id: string;
  name: string;
  sex: Sex;
  ageYears: number;
  heightM: number;
  bodyMassKg: number;
  muscleMassKg: number;
  strength: number;
  personality: AgentPersonality;
  appearance: AgentAppearance;
  starterOffset: [number, number];
}> = [
  {
    id: 'founder_elena',
    name: 'Elena Vance',
    sex: 'female',
    ageYears: 26,
    heightM: 1.68,
    bodyMassKg: 61,
    muscleMassKg: 24,
    strength: 38,
    personality: { curiosity: 0.85, diligence: 0.72, sociability: 0.76, caution: 0.58, boldness: 0.62 },
    appearance: {
      skinHex: '#dfbaa0',
      hairHex: '#3c291d',
      tunicHex: '#3e7355',
      trouserHex: '#373e46',
      accentHex: '#d4a96a',
      hairStyle: 'bun',
    },
    starterOffset: [-2, -2],
  },
  {
    id: 'founder_marcus',
    name: 'Marcus Thorne',
    sex: 'male',
    ageYears: 29,
    heightM: 1.81,
    bodyMassKg: 79,
    muscleMassKg: 35,
    strength: 54,
    personality: { curiosity: 0.55, diligence: 0.90, sociability: 0.58, caution: 0.65, boldness: 0.72 },
    appearance: {
      skinHex: '#c89b7b',
      hairHex: '#2c2520',
      tunicHex: '#3b5978',
      trouserHex: '#3d3730',
      accentHex: '#b9935a',
      hairStyle: 'short',
    },
    starterOffset: [2, -2],
  },
  {
    id: 'founder_nadia',
    name: 'Nadia Okafor',
    sex: 'female',
    ageYears: 24,
    heightM: 1.72,
    bodyMassKg: 64,
    muscleMassKg: 27,
    strength: 44,
    personality: { curiosity: 0.92, diligence: 0.68, sociability: 0.80, caution: 0.45, boldness: 0.85 },
    appearance: {
      skinHex: '#7d4f34',
      hairHex: '#1b1715',
      tunicHex: '#b98332',
      trouserHex: '#34363c',
      accentHex: '#e6d3b1',
      hairStyle: 'bob',
    },
    starterOffset: [-3, 1],
  },
  {
    id: 'founder_tomas',
    name: 'Tomas Lindqvist',
    sex: 'male',
    ageYears: 31,
    heightM: 1.78,
    bodyMassKg: 76,
    muscleMassKg: 32,
    strength: 48,
    personality: { curiosity: 0.64, diligence: 0.86, sociability: 0.70, caution: 0.82, boldness: 0.52 },
    appearance: {
      skinHex: '#e7c6ae',
      hairHex: '#b8945e',
      tunicHex: '#9d513b',
      trouserHex: '#3e3d3a',
      accentHex: '#c9b79c',
      hairStyle: 'short',
    },
    starterOffset: [3, 1],
  },
  {
    id: 'founder_hana',
    name: 'Hana Sato',
    sex: 'female',
    ageYears: 23,
    heightM: 1.63,
    bodyMassKg: 56,
    muscleMassKg: 22,
    strength: 36,
    personality: { curiosity: 0.78, diligence: 0.78, sociability: 0.92, caution: 0.70, boldness: 0.56 },
    appearance: {
      skinHex: '#e3c3a6',
      hairHex: '#1d1e24',
      tunicHex: '#6c4969',
      trouserHex: '#31373d',
      accentHex: '#d7b589',
      hairStyle: 'long',
    },
    starterOffset: [-1, 3],
  },
  {
    id: 'founder_darius',
    name: 'Darius Kael',
    sex: 'male',
    ageYears: 27,
    heightM: 1.84,
    bodyMassKg: 83,
    muscleMassKg: 38,
    strength: 58,
    personality: { curiosity: 0.58, diligence: 0.82, sociability: 0.64, caution: 0.50, boldness: 0.84 },
    appearance: {
      skinHex: '#a57252',
      hairHex: '#231d19',
      tunicHex: '#56693d',
      trouserHex: '#3c342b',
      accentHex: '#c59d5f',
      hairStyle: 'short',
    },
    starterOffset: [2, 3],
  },
];

export function createFoundingInhabitants(
  getGroundY: (x: number, z: number) => number
): Inhabitant[] {
  const founders: Inhabitant[] = FOUNDER_TEMPLATES.map((tpl, idx) => {
    const x = tpl.starterOffset[0] + 0.5;
    const z = tpl.starterOffset[1] + 0.5;
    const y = getGroundY(x, z);
    const inv = createInventory(computeCarryCapacityKg(tpl.strength, tpl.bodyMassKg));
    // Give each founder a tiny realistic starting ration (2 wild berries)
    addItemToInventory(inv, MaterialId.BERRIES, 2, 1.0);

    const skinToneMap = [0.22, 0.36, 0.78, 0.16, 0.24, 0.56];
    const hairToneMap = [0.72, 0.85, 0.94, 0.28, 0.92, 0.88];
    const genetics: GeneticsProfile = {
      vigor: Number((0.92 + (idx % 3) * 0.08).toFixed(2)),
      metabolism: Number((0.94 + ((idx + 1) % 3) * 0.06).toFixed(2)),
      staturePotentialM: tpl.heightM,
      strengthPotential: tpl.strength,
      curiosityGene: tpl.personality.curiosity,
      diligenceGene: tpl.personality.diligence,
      sociabilityGene: tpl.personality.sociability,
      cautionGene: tpl.personality.caution,
      boldnessGene: tpl.personality.boldness,
      fertility: Number((0.68 + (idx % 3) * 0.09).toFixed(2)),
      skinToneIndex: skinToneMap[idx] ?? 0.4,
      hairToneIndex: hairToneMap[idx] ?? 0.7,
    };

    return {
      id: tpl.id,
      name: tpl.name,
      sex: tpl.sex,
      ageYears: tpl.ageYears,
      alive: true,
      birthDay: Math.round(1 - tpl.ageYears * 12),
      expectedLifespanYears: Math.round(64 + genetics.vigor * 14),
      lifeStage: computeLifeStage(tpl.ageYears),
      deathDay: null,
      deathCause: null,
      generation: 1,
      motherId: null,
      fatherId: null,
      adoptedByIds: [],
      partnerId: null,
      formerPartnerIds: [],
      childrenIds: [],
      householdId: null,
      clanId: null,
      genetics,
      pregnancy: null,
      lastBirthDay: -100,
      wallet: 20, // Modest founding pouch (6 * 20 = 120 ◈ total initial supply)
      economicRole:
        idx === 0 || idx === 4
          ? 'forager'
          : idx === 1 || idx === 3
          ? 'builder'
          : idx === 5
          ? 'woodcutter'
          : 'forester',
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: idx * 1.05,
      grounded: true,
      health: 100,
      hunger: 18 + idx * 4,
      hydration: 82 - idx * 3,
      energy: 92 - idx * 2,
      stamina: 100,
      nutrition: {
        caloriesKcal: 2100 - idx * 50,
        proteinG: 65,
        carbsG: 210,
        fatG: 62,
        qualityScore: 0.85,
      },
      body: {
        heightM: tpl.heightM,
        bodyMassKg: tpl.bodyMassKg,
        muscleMassKg: tpl.muscleMassKg,
        fatMassKg: Number((tpl.bodyMassKg - tpl.muscleMassKg - 22).toFixed(1)),
        strength: tpl.strength,
        workOutputMultiplier: computeWorkMultiplier(tpl.strength, 100, 92, 0.85),
      },
      appearance: { ...tpl.appearance },
      personality: { ...tpl.personality },
      skills: {
        foraging: 1.0 + (tpl.personality.curiosity > 0.8 ? 0.25 : 0),
        woodcutting: 1.0 + (tpl.strength > 50 ? 0.25 : 0),
        mining: 1.0 + (tpl.personality.diligence > 0.85 ? 0.2 : 0),
        building: 1.0,
        navigation: 1.0 + (tpl.personality.boldness > 0.8 ? 0.2 : 0),
        forestry: 1.0 + (tpl.personality.curiosity > 0.75 ? 0.15 : 0),
        trading: 1.0 + (tpl.personality.sociability > 0.75 ? 0.2 : 0),
      },
      inventory: inv,
      currentGoal: 'EXPLORE_TERRAIN',
      currentAction: 'IDLE',
      goalReason: 'Surveying the founding valley',
      plan: [],
      path: [],
      targetPos: null,
      stuckTimerSec: 0,
      lastProgressPos: { x, y, z },
      nextDecisionTick: idx * 3,
      animPhase: idx * 0.9,
      heldMaterialId: null,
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
  });

  // Initialize peer relationships among the 6 founders
  for (const a of founders) {
    for (const b of founders) {
      if (a.id !== b.id) {
        a.relationships[b.id] = { affinity: 0.55, sharedDiscoveries: 0 };
      }
    }
  }

  return founders;
}

export function computeLifeStage(ageYears: number): LifeStage {
  if (ageYears < 2) return 'infant';
  if (ageYears < 10) return 'child';
  if (ageYears < 16) return 'adolescent';
  if (ageYears < 58) return 'adult';
  return 'elder';
}

/**
 * Safely migrates a Genesis v1 Inhabitant record into a full Operation 2 Inhabitant
 * without losing identity, stats, inventory, memories, or relationships.
 */
export function hydrateInhabitantOp2(raw: any, currentDay = 1): Inhabitant {
  const ageYears = Number(raw.ageYears ?? 25);
  const personality = raw.personality ?? {
    curiosity: 0.65,
    diligence: 0.7,
    sociability: 0.65,
    caution: 0.6,
    boldness: 0.6,
  };
  const body = raw.body ?? {
    heightM: 1.72,
    bodyMassKg: 68,
    muscleMassKg: 28,
    fatMassKg: 15,
    strength: 42,
    workOutputMultiplier: 1.0,
  };
  const genetics: GeneticsProfile = raw.genetics ?? {
    vigor: 1.0,
    metabolism: 1.0,
    staturePotentialM: body.heightM || 1.72,
    strengthPotential: body.strength || 42,
    curiosityGene: personality.curiosity,
    diligenceGene: personality.diligence,
    sociabilityGene: personality.sociability,
    cautionGene: personality.caution,
    boldnessGene: personality.boldness,
    fertility: 0.75,
    skinToneIndex: 0.4,
    hairToneIndex: 0.7,
  };

  return {
    ...raw,
    ageYears,
    birthDay: raw.birthDay ?? Math.round(currentDay - ageYears * 12),
    expectedLifespanYears: raw.expectedLifespanYears ?? Math.round(64 + genetics.vigor * 14),
    lifeStage: raw.lifeStage ?? computeLifeStage(ageYears),
    deathDay: raw.deathDay ?? null,
    deathCause: raw.deathCause ?? null,
    generation: raw.generation ?? 1,
    motherId: raw.motherId ?? null,
    fatherId: raw.fatherId ?? null,
    adoptedByIds: Array.isArray(raw.adoptedByIds) ? raw.adoptedByIds : [],
    partnerId: raw.partnerId ?? null,
    formerPartnerIds: Array.isArray(raw.formerPartnerIds) ? raw.formerPartnerIds : [],
    childrenIds: Array.isArray(raw.childrenIds) ? raw.childrenIds : [],
    householdId: raw.householdId ?? null,
    clanId: raw.clanId ?? null,
    genetics,
    pregnancy: raw.pregnancy ?? null,
    lastBirthDay: raw.lastBirthDay ?? -100,
    wallet: typeof raw.wallet === 'number' ? raw.wallet : 20,
    economicRole: raw.economicRole ?? (ageYears < 10 ? 'dependent' : 'forager'),
    skills: {
      foraging: raw.skills?.foraging ?? 1.0,
      woodcutting: raw.skills?.woodcutting ?? 1.0,
      mining: raw.skills?.mining ?? 1.0,
      building: raw.skills?.building ?? 1.0,
      navigation: raw.skills?.navigation ?? 1.0,
      forestry: raw.skills?.forestry ?? 1.0,
      trading: raw.skills?.trading ?? 1.0,
    },
  };
}

export function computeCarryCapacityKg(strength: number, bodyMassKg: number): number {
  return Number((12 + strength * 0.45 + bodyMassKg * 0.12).toFixed(1));
}

export function computeWorkMultiplier(
  strength: number,
  stamina: number,
  energy: number,
  nutritionQuality: number
): number {
  const strengthFactor = 0.65 + (strength / 100) * 0.75;
  const fatigueFactor = 0.45 + (Math.min(stamina, energy) / 100) * 0.55;
  const nutritionFactor = 0.75 + nutritionQuality * 0.25;
  return Number((strengthFactor * fatigueFactor * nutritionFactor).toFixed(2));
}

/**
 * Advances survival needs, metabolism, nutrition reserves, and body development
 * for one inhabitant over `dt` simulation seconds.
 */
export function updateInhabitantPhysiology(agent: Inhabitant, dt: number): void {
  if (!agent.alive) return;

  const exertion =
    agent.currentAction === 'HARVEST' || agent.currentAction === 'BUILD'
      ? 2.2
      : agent.currentAction === 'MOVE'
      ? 1.35
      : agent.currentAction === 'REST'
      ? 0.45
      : 0.75;

  // Caloric burn (scaled so survival needs are meaningfully observable within minutes of play)
  const kcalBurn = (1.6 + agent.body.bodyMassKg * 0.014) * exertion * dt;
  agent.nutrition.caloriesKcal = Math.max(0, agent.nutrition.caloriesKcal - kcalBurn);
  agent.nutrition.carbsG = Math.max(0, agent.nutrition.carbsG - kcalBurn * 0.12);
  agent.nutrition.proteinG = Math.max(0, agent.nutrition.proteinG - kcalBurn * 0.025);
  agent.nutrition.fatG = Math.max(0, agent.nutrition.fatG - kcalBurn * 0.02);

  // Hunger rises steadily, accelerated if calorie reserves are low
  const hungerRate = (0.20 + (agent.nutrition.caloriesKcal < 900 ? 0.14 : 0)) * (0.75 + exertion * 0.25);
  agent.hunger = Math.min(100, agent.hunger + hungerRate * dt);

  // Hydration drains steadily, faster during physical labor
  const thirstRate = 0.23 * (0.75 + exertion * 0.25);
  agent.hydration = Math.max(0, agent.hydration - thirstRate * dt);

  // Energy & Stamina dynamics
  if (agent.currentAction === 'REST') {
    const recoveryBonus = agent.hunger < 70 && agent.hydration > 30 ? 1.0 : 0.45;
    agent.energy = Math.min(100, agent.energy + 3.6 * recoveryBonus * dt);
    agent.stamina = Math.min(100, agent.stamina + 6.0 * recoveryBonus * dt);
  } else {
    const energyDrain = 0.18 * exertion;
    agent.energy = Math.max(0, agent.energy - energyDrain * dt);
    if (exertion > 1.5) {
      agent.stamina = Math.max(0, agent.stamina - 1.1 * dt);
    } else {
      agent.stamina = Math.min(100, agent.stamina + 1.4 * dt);
    }
  }

  // Body development model (muscle growth from work + protein; weight loss in caloric deficit)
  const hasGoodNutrition = agent.nutrition.caloriesKcal > 1400 && agent.nutrition.proteinG > 30;
  if (exertion > 1.6 && hasGoodNutrition) {
    const muscleGain = 0.0009 * dt * agent.nutrition.qualityScore;
    agent.body.muscleMassKg = Math.min(agent.body.heightM * 28, agent.body.muscleMassKg + muscleGain);
    agent.body.strength = Math.min(95, agent.body.strength + muscleGain * 3.2);
  } else if (agent.nutrition.caloriesKcal < 500 || agent.hunger > 85) {
    // Catabolic weight loss during starvation
    if (agent.body.fatMassKg > 4) {
      agent.body.fatMassKg = Math.max(4, agent.body.fatMassKg - 0.004 * dt);
    } else {
      agent.body.muscleMassKg = Math.max(14, agent.body.muscleMassKg - 0.002 * dt);
      agent.body.strength = Math.max(12, agent.body.strength - 0.008 * dt);
    }
  }

  // Recompute body mass & carrying capacity
  const baseLeanMass = agent.body.heightM * 12.8;
  agent.body.bodyMassKg = Number(
    (baseLeanMass + agent.body.muscleMassKg + agent.body.fatMassKg).toFixed(1)
  );
  agent.inventory.maxCapacityKg = computeCarryCapacityKg(
    agent.body.strength,
    agent.body.bodyMassKg
  );

  // Survival consequences: starvation & dehydration cause real health damage
  let healthDelta = 0;
  if (agent.hunger >= 95) healthDelta -= 0.45;
  else if (agent.hunger >= 85) healthDelta -= 0.14;

  if (agent.hydration <= 5) healthDelta -= 0.75;
  else if (agent.hydration <= 18) healthDelta -= 0.22;

  // Natural health regeneration when well-fed, hydrated, and nourished
  if (agent.hunger < 45 && agent.hydration > 55 && agent.energy > 35 && agent.health < 100) {
    healthDelta += 0.22 * agent.nutrition.qualityScore;
  }

  agent.health = Math.max(0, Math.min(100, agent.health + healthDelta * dt));
  if (agent.health <= 0) {
    agent.alive = false;
    agent.currentAction = 'IDLE';
    agent.goalReason = 'Succumbed to harsh survival conditions';
  }

  agent.body.workOutputMultiplier = computeWorkMultiplier(
    agent.body.strength,
    agent.stamina,
    agent.energy,
    agent.nutrition.qualityScore
  );
}

/**
 * Consumes 1 unit of an edible food item from the inhabitant's inventory.
 * Applies real caloric, macro-nutrient, hunger, energy, and hydration effects.
 */
export function consumeFoodFromInventory(agent: Inhabitant, materialId: MaterialId): boolean {
  if (!isEdibleMaterial(materialId)) return false;
  const mat = getMaterial(materialId);
  if (!mat.nutrition) return false;

  const removed = removeItemFromInventory(agent.inventory, materialId, 1);
  if (removed <= 0) return false;

  const n = mat.nutrition;
  agent.nutrition.caloriesKcal = Math.min(3400, agent.nutrition.caloriesKcal + n.calories);
  agent.nutrition.proteinG = Math.min(140, agent.nutrition.proteinG + n.protein);
  agent.nutrition.carbsG = Math.min(400, agent.nutrition.carbsG + n.carbs);
  agent.nutrition.fatG = Math.min(140, agent.nutrition.fatG + n.fat);
  agent.nutrition.qualityScore = Number(
    (agent.nutrition.qualityScore * 0.7 + n.quality * 0.3).toFixed(2)
  );

  // Reduce hunger proportionally to calories + satiety
  const hungerRelief = Math.min(55, (n.calories / 250) * 34);
  agent.hunger = Math.max(0, agent.hunger - hungerRelief);
  agent.hydration = Math.min(100, agent.hydration + n.hydration);
  agent.energy = Math.min(100, agent.energy + 8 * n.quality);

  // Surplus calories gradually restore healthy fat reserves up to baseline
  if (agent.nutrition.caloriesKcal > 2600 && agent.body.fatMassKg < 16) {
    agent.body.fatMassKg = Number((agent.body.fatMassKg + 0.08).toFixed(2));
  }
  return true;
}

/** Records a decision in the agent's bounded history ring buffer for diagnostics. */
export function logAgentDecision(
  agent: Inhabitant,
  tick: number,
  goal: AgentGoalType,
  action: AgentActionType,
  reason: string,
  outcome: 'pending' | 'success' | 'failed' = 'pending'
): void {
  agent.decisions.unshift({ tick, goal, action, reason, outcome });
  if (agent.decisions.length > 18) {
    agent.decisions.length = 18;
  }
}

export function markLastDecisionOutcome(
  agent: Inhabitant,
  outcome: 'success' | 'failed'
): void {
  if (agent.decisions.length > 0 && agent.decisions[0].outcome === 'pending') {
    agent.decisions[0].outcome = outcome;
  }
  const key = `${agent.currentGoal}:${agent.currentAction}`;
  const stat = agent.memory.actionSuccessCounts[key] ?? { success: 0, fail: 0 };
  if (outcome === 'success') stat.success += 1;
  else stat.fail += 1;
  agent.memory.actionSuccessCounts[key] = stat;
}
