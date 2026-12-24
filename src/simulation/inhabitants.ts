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
import type { FoundingRegionSpec, Vec3i } from './world';
import {
  type BiologicalDevelopmentState,
  type MentalDevelopmentProfile,
  createBaselineBiologicalDevelopment,
  createInitialMentalDevelopment,
} from './biologicalDevelopment';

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
  /** Heritable biological development ceiling (1.15..5.0x), strictly separate from individual lifetime development */
  sizeDevelopmentPotential?: number;
  /** Heritable cognitive potential (0.85..1.85), strictly independent of body size */
  cognitivePotential?: number;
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
  | 'COLLECT_TIMBER'
  | 'PROCESS_FUEL'
  | 'GATHER_STONE'
  | 'DEPOSIT_RESOURCES'
  | 'BUILD_SHELTER'
  | 'BUILD_HOME'
  | 'CARE_FOR_CHILD'
  | 'PLANT_SEED'
  | 'TRADE_GOODS'
  | 'BUILD_MARKET'
  | 'BUILD_ROAD'
  | 'SHARE_KNOWLEDGE'
  | 'TEND_HEARTH'
  | 'COOK_FOOD'
  | 'TEND_FARM'
  | 'TEND_ANIMALS'
  | 'CRAFT_TOOL'
  | 'FISH_WATER'
  | 'EXPERIMENT'
  | 'TEACH'
  | 'EXPLORE_TERRAIN'
  | 'ESCAPE_DANGER';

export type AgentActionType =
  | 'IDLE'
  | 'MOVE'
  | 'HARVEST'
  | 'MINE'
  | 'CLEAR_SITE'
  | 'FELL_TREE'
  | 'COLLECT_BUNDLE'
  | 'SPLIT_FIREWOOD'
  | 'EAT'
  | 'DRINK'
  | 'REST'
  | 'DEPOSIT'
  | 'WITHDRAW'
  | 'BUILD'
  | 'BUILD_PROPERTY'
  | 'BUILD_ROAD'
  | 'CARE'
  | 'PLANT'
  | 'TRADE'
  | 'SOCIALIZE'
  | 'COOK'
  | 'TEND_HEARTH_ACTION'
  | 'FARM_WORK'
  | 'ANIMAL_CARE'
  | 'CRAFT'
  | 'FISH'
  | 'STUDY_EXPERIMENT'
  | 'TEACH_PEER'
  | 'PICKUP';

export type ActivityStatusCategory =
  | 'working'
  | 'traveling'
  | 'resting'
  | 'caring'
  | 'learning'
  | 'socializing'
  | 'blocked'
  | 'idle';

export type LongTermGoalType =
  | 'ESTABLISH_FOUNDING_HOME'
  | 'EXPAND_FAMILY_HOME'
  | 'MAINTAIN_HOME'
  | 'SUSTAIN_PROVISIONS'
  | 'RAISE_FAMILY'
  | 'ADVANCE_KNOWLEDGE'
  | 'BUILD_SETTLEMENT';

export type BlockerCategory =
  | 'navigation_failure'
  | 'collision'
  | 'inaccessible_target'
  | 'missing_resource'
  | 'reservation_conflict'
  | 'invalid_work_position'
  | 'changed_terrain'
  | 'survival_override'
  | null;

export type PersonalAmbitionKind =
  | 'master_builder'
  | 'famous_inventor'
  | 'explorer'
  | 'merchant_founder'
  | 'respected_leader'
  | 'material_discoverer'
  | 'master_farmer'
  | 'great_teacher'
  | 'large_family'
  | 'wealthy_merchant';

export interface PersonalAmbition {
  kind: PersonalAmbitionKind;
  title: string;
  motivation: string;
  /** 0..100 progress toward fulfilling or evolving this life ambition */
  progress: number;
  milestonesCompleted: number;
  evolvedCount: number;
  adoptedDay: number;
}

export interface PersonalAchievement {
  day: number;
  title: string;
  category: 'building' | 'invention' | 'exploration' | 'leadership' | 'trade' | 'teaching' | 'family' | 'farming';
}

export interface PersonalLifeEvent {
  day: number;
  summary: string;
}

export interface ReadableActivityProfile {
  status: ActivityStatusCategory;
  statusLabel: string;
  longTermGoalLabel: string;
  longTermGoalReason: string;
  goalLabel: string;
  actionLabel: string;
  plainReason: string;
  destinationText: string;
  nextActionLabel: string;
  requiredResourcesText: string;
  progressPct: number;
  blockerCategory: BlockerCategory;
  blockerReason: string | null;
  stuckDurationSec: number;
  simTier: 'nearby' | 'regional' | 'distant';
  recentHistory: DecisionRecord[];
}

export interface ClanActivitySummary {
  clanId: string;
  livingTotal: number;
  gathering: number;
  hauling: number;
  constructing: number;
  farming: number;
  tendingAnimals: number;
  cookingAndFire: number;
  caring: number;
  exploring: number;
  learningAndTeaching: number;
  trading: number;
  resting: number;
  blockedOrIdle: number;
}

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
  inventiveness?: number; // 0..1
  ambition?: number; // 0..1
  generosity?: number; // 0..1
  patience?: number; // 0..1
  artisticInterest?: number; // 0..1
  riskTolerance?: number; // 0..1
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
  roadFromPos?: Vec3i;
  roadToPos?: Vec3i;
  /** Target DynamicObject bundle id for COLLECT_BUNDLE */
  targetBundleId?: string;
  /** Exact trunk base coordinate for FELL_TREE when worker stands at adjacent ground cell */
  treeBasePos?: Vec3i;
}

export type PersistentPlanStatus = 'active' | 'paused' | 'completed' | 'invalidated';

export interface PersistentPlan {
  id: string;
  goal: AgentGoalType;
  motivation: string;
  steps: string[];
  currentStepIndex: number;
  /** 0..100 continuous completion percentage that survives tier transitions and save/load */
  progress: number;
  requiredKnowledge: string[];
  requiredMaterials: MaterialId[];
  targetPos: Vec3i | null;
  createdDay: number;
  lastUpdatedTick: number;
  invalidationReason: string | null;
  status: PersistentPlanStatus;
}

export type DeathCauseCategory =
  | 'starvation'
  | 'dehydration'
  | 'exposure'
  | 'illness'
  | 'injury'
  | 'predation'
  | 'childbirth'
  | 'old_age'
  | 'combat'
  | 'other';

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
  deathCauseCategory?: DeathCauseCategory | null;
  /** Currently occupied physical component (bed, workbench, table, ladder, etc.) */
  usingComponentId?: string | null;
  /** Currently occupied property ID when inside a home or building */
  insidePropertyId?: string | null;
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
  /** Lifetime adaptive biological development (1.0x..5.0x scaling, nutrition/conditioning history) */
  biologicalDevelopment?: BiologicalDevelopmentState;
  /** Decoupled mental/cognitive development (independent of body size) */
  mentalDevelopment?: MentalDevelopmentProfile;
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
  /** World terrainEditRevision when current path was computed (for stale-route invalidation) */
  pathTerrainRevision?: number;
  targetPos: Vec3i | null;
  stuckTimerSec: number;
  lastProgressPos: { x: number; y: number; z: number };
  nextDecisionTick: number;
  animPhase: number;
  heldMaterialId: MaterialId | null;
  /** Currently equipped physical ToolObject ID from CraftingAndToolsSystem (rendered in hand & provides real task multipliers) */
  equippedToolId?: string | null;

  /** Thermal comfort 0..100 (warmth from hearths, enclosed homes, clothing) */
  warmth?: number;
  /** Persistent long-term life/household objective that survives temporary survival overrides */
  longTermGoal?: LongTermGoalType;
  longTermGoalReason?: string;
  /** Structured blocker classification for transparent UI and stuck-agent recovery */
  blockerCategory?: BlockerCategory;
  /** Measurable progress (0..100) toward current action/plan */
  goalProgressPct?: number;
  /** Current adaptive simulation detail tier (never freezes distant life) */
  simTier?: 'nearby' | 'regional' | 'distant';
  /** Live human-readable activity status & blocker transparency */
  activityStatus?: ActivityStatusCategory;
  blockerReason?: string | null;
  /** Hysteresis lock tick to prevent rapid goal thrashing */
  goalLockedUntilTick?: number;
  /** Stuck-founder diagnostic counters */
  goalChurnCount?: number;
  maxStuckDurationSec?: number;
  /** Structured persistent multi-step plan surviving ticks, tier transitions, and save/load */
  activePlan?: PersistentPlan;
  /** Persistent personal life ambition shaping autonomous choices and evolving over time */
  personalAmbition?: PersonalAmbition;
  /** Earned social standing / reputation (0..1000) from real contributions & discoveries */
  reputation?: number;
  /** Earned notable achievements */
  achievements?: PersonalAchievement[];
  /** Compact personal life chronicle (bounded to recent 24 milestones) */
  personalHistory?: PersonalLifeEvent[];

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
      longTermGoal: 'ESTABLISH_FOUNDING_HOME',
      longTermGoalReason: 'Establish a safe founding household home',
      blockerCategory: null,
      goalProgressPct: 0,
      simTier: 'nearby',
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

export interface FoundingPersonTemplate {
  id: string;
  name: string;
  sex: Sex;
  ageYears: number;
  heightM: number;
  bodyMassKg: number;
  muscleMassKg: number;
  strength: number;
  skinToneIndex: number;
  hairToneIndex: number;
  economicRole: EconomicRole;
  personality: AgentPersonality;
  appearance: AgentAppearance;
}

export const INITIAL_FOUNDING_CLANS_COUNT = 6;
export const INITIAL_FOUNDERS_PER_CLAN = 6;
export const INITIAL_TOTAL_FOUNDERS = INITIAL_FOUNDING_CLANS_COUNT * INITIAL_FOUNDERS_PER_CLAN; // 36

export interface FoundingClanQuartetSpec {
  clanName: string;
  emblem: 'river' | 'sun' | 'peak' | 'wheat' | 'oak' | 'anvil';
  primaryHex: string;
  secondaryHex: string;
  members: FoundingPersonTemplate[];
}

export interface FoundingClanPairSpec {
  clanName: string;
  emblem: 'river' | 'sun' | 'peak' | 'wheat' | 'oak' | 'anvil';
  primaryHex: string;
  secondaryHex: string;
  female: Omit<FoundingPersonTemplate, 'sex'>;
  male: Omit<FoundingPersonTemplate, 'sex'>;
}

export interface FoundingClanGroup {
  region: FoundingRegionSpec;
  clanName: string;
  emblem: 'river' | 'sun' | 'peak' | 'wheat' | 'oak' | 'anvil';
  primaryHex: string;
  secondaryHex: string;
  /** All 6 founding adults (3 female + 3 male, all age 18, zero preassigned pairings) */
  founders: Inhabitant[];
  females: Inhabitant[];
  males: Inhabitant[];
  /** Legacy compatibility references to the first female & male founder */
  female: Inhabitant;
  male: Inhabitant;
}

/**
 * Canonical 36 Original Founders across 6 geographically separated founding clans:
 *  - Exactly 6 unrelated founders per clan (3 adult females + 3 adult males)
 *  - Every founder begins at exactly 18 years old
 *  - Zero predetermined couples, pregnancies, or cross-clan relationships
 *  - Complementary varied personalities, roles, skills, and appearances
 */
export const SIX_CLAN_FOUNDER_QUARTETS: FoundingClanQuartetSpec[] = [
  {
    clanName: 'Rivervale Kin',
    emblem: 'river',
    primaryHex: '#2f8a6e',
    secondaryHex: '#d8b66c',
    members: [
      {
        id: 'founder_c1_f',
        name: 'Elena Vance',
        sex: 'female',
        ageYears: 18,
        heightM: 1.68,
        bodyMassKg: 60,
        muscleMassKg: 24,
        strength: 38,
        skinToneIndex: 0.22,
        hairToneIndex: 0.72,
        economicRole: 'forager',
        personality: { curiosity: 0.84, diligence: 0.74, sociability: 0.78, caution: 0.58, boldness: 0.64 },
        appearance: { skinHex: '#dfbaa0', hairHex: '#3c291d', tunicHex: '#2f7a62', trouserHex: '#333b42', accentHex: '#d8b66c', hairStyle: 'bun' },
      },
      {
        id: 'founder_c1_f2',
        name: 'Clara Lind',
        sex: 'female',
        ageYears: 18,
        heightM: 1.64,
        bodyMassKg: 57,
        muscleMassKg: 22,
        strength: 36,
        skinToneIndex: 0.34,
        hairToneIndex: 0.52,
        economicRole: 'forester',
        personality: { curiosity: 0.72, diligence: 0.82, sociability: 0.86, caution: 0.74, boldness: 0.48 },
        appearance: { skinHex: '#cfa182', hairHex: '#6c492d', tunicHex: '#398a70', trouserHex: '#383d42', accentHex: '#d8b66c', hairStyle: 'long' },
      },
      {
        id: 'founder_c1_f3',
        name: 'Linnea Holm',
        sex: 'female',
        ageYears: 18,
        heightM: 1.70,
        bodyMassKg: 62,
        muscleMassKg: 25,
        strength: 41,
        skinToneIndex: 0.26,
        hairToneIndex: 0.38,
        economicRole: 'caretaker',
        personality: { curiosity: 0.76, diligence: 0.80, sociability: 0.84, caution: 0.68, boldness: 0.56 },
        appearance: { skinHex: '#dbb295', hairHex: '#8c6940', tunicHex: '#2d725e', trouserHex: '#353d44', accentHex: '#d8b66c', hairStyle: 'bob' },
      },
      {
        id: 'founder_c1_m',
        name: 'Marcus Thorne',
        sex: 'male',
        ageYears: 18,
        heightM: 1.81,
        bodyMassKg: 77,
        muscleMassKg: 34,
        strength: 54,
        skinToneIndex: 0.36,
        hairToneIndex: 0.85,
        economicRole: 'builder',
        personality: { curiosity: 0.58, diligence: 0.88, sociability: 0.62, caution: 0.64, boldness: 0.72 },
        appearance: { skinHex: '#c89b7b', hairHex: '#2c2520', tunicHex: '#2b5c6e', trouserHex: '#3a352f', accentHex: '#d8b66c', hairStyle: 'short' },
      },
      {
        id: 'founder_c1_m2',
        name: 'Julian Brooks',
        sex: 'male',
        ageYears: 18,
        heightM: 1.76,
        bodyMassKg: 73,
        muscleMassKg: 31,
        strength: 47,
        skinToneIndex: 0.52,
        hairToneIndex: 0.90,
        economicRole: 'woodcutter',
        personality: { curiosity: 0.78, diligence: 0.68, sociability: 0.80, caution: 0.54, boldness: 0.68 },
        appearance: { skinHex: '#ad7b59', hairHex: '#1f1b18', tunicHex: '#256c59', trouserHex: '#35373b', accentHex: '#d8b66c', hairStyle: 'short' },
      },
      {
        id: 'founder_c1_m3',
        name: 'Owen Mercer',
        sex: 'male',
        ageYears: 18,
        heightM: 1.74,
        bodyMassKg: 71,
        muscleMassKg: 30,
        strength: 46,
        skinToneIndex: 0.42,
        hairToneIndex: 0.64,
        economicRole: 'miner',
        personality: { curiosity: 0.82, diligence: 0.76, sociability: 0.70, caution: 0.62, boldness: 0.66 },
        appearance: { skinHex: '#bf9070', hairHex: '#503724', tunicHex: '#316a5e', trouserHex: '#373a3e', accentHex: '#d8b66c', hairStyle: 'short' },
      },
    ],
  },
  {
    clanName: 'Sunmeadow Hearth',
    emblem: 'sun',
    primaryHex: '#c47a2c',
    secondaryHex: '#f0d599',
    members: [
      {
        id: 'founder_c2_f',
        name: 'Nadia Okafor',
        sex: 'female',
        ageYears: 18,
        heightM: 1.72,
        bodyMassKg: 63,
        muscleMassKg: 27,
        strength: 44,
        skinToneIndex: 0.78,
        hairToneIndex: 0.94,
        economicRole: 'forager',
        personality: { curiosity: 0.90, diligence: 0.70, sociability: 0.82, caution: 0.48, boldness: 0.84 },
        appearance: { skinHex: '#7d4f34', hairHex: '#1b1715', tunicHex: '#c47a2c', trouserHex: '#34363c', accentHex: '#f0d599', hairStyle: 'bob' },
      },
      {
        id: 'founder_c2_f2',
        name: 'Amina Diallo',
        sex: 'female',
        ageYears: 18,
        heightM: 1.67,
        bodyMassKg: 59,
        muscleMassKg: 24,
        strength: 40,
        skinToneIndex: 0.68,
        hairToneIndex: 0.88,
        economicRole: 'merchant',
        personality: { curiosity: 0.74, diligence: 0.80, sociability: 0.90, caution: 0.66, boldness: 0.58 },
        appearance: { skinHex: '#926142', hairHex: '#211c19', tunicHex: '#b36b28', trouserHex: '#3b3733', accentHex: '#f0d599', hairStyle: 'bun' },
      },
      {
        id: 'founder_c2_f3',
        name: 'Sofia Delgado',
        sex: 'female',
        ageYears: 18,
        heightM: 1.65,
        bodyMassKg: 58,
        muscleMassKg: 23,
        strength: 38,
        skinToneIndex: 0.44,
        hairToneIndex: 0.82,
        economicRole: 'caretaker',
        personality: { curiosity: 0.78, diligence: 0.84, sociability: 0.86, caution: 0.64, boldness: 0.54 },
        appearance: { skinHex: '#c08f6e', hairHex: '#2e221b', tunicHex: '#ba722a', trouserHex: '#393632', accentHex: '#f0d599', hairStyle: 'long' },
      },
      {
        id: 'founder_c2_m',
        name: 'Tomas Lindqvist',
        sex: 'male',
        ageYears: 18,
        heightM: 1.78,
        bodyMassKg: 75,
        muscleMassKg: 32,
        strength: 48,
        skinToneIndex: 0.16,
        hairToneIndex: 0.28,
        economicRole: 'builder',
        personality: { curiosity: 0.66, diligence: 0.86, sociability: 0.72, caution: 0.78, boldness: 0.56 },
        appearance: { skinHex: '#e7c6ae', hairHex: '#b8945e', tunicHex: '#a85d34', trouserHex: '#3e3d3a', accentHex: '#f0d599', hairStyle: 'short' },
      },
      {
        id: 'founder_c2_m2',
        name: 'Samir Haddad',
        sex: 'male',
        ageYears: 18,
        heightM: 1.75,
        bodyMassKg: 72,
        muscleMassKg: 31,
        strength: 46,
        skinToneIndex: 0.46,
        hairToneIndex: 0.86,
        economicRole: 'forester',
        personality: { curiosity: 0.82, diligence: 0.74, sociability: 0.76, caution: 0.60, boldness: 0.70 },
        appearance: { skinHex: '#bb8c6c', hairHex: '#251e1a', tunicHex: '#9d5a2b', trouserHex: '#363432', accentHex: '#f0d599', hairStyle: 'short' },
      },
      {
        id: 'founder_c2_m3',
        name: 'Rafael Costa',
        sex: 'male',
        ageYears: 18,
        heightM: 1.79,
        bodyMassKg: 76,
        muscleMassKg: 33,
        strength: 50,
        skinToneIndex: 0.54,
        hairToneIndex: 0.88,
        economicRole: 'woodcutter',
        personality: { curiosity: 0.70, diligence: 0.82, sociability: 0.78, caution: 0.56, boldness: 0.72 },
        appearance: { skinHex: '#a87857', hairHex: '#211b18', tunicHex: '#ae662d', trouserHex: '#383531', accentHex: '#f0d599', hairStyle: 'short' },
      },
    ],
  },
  {
    clanName: 'Highcrest Hold',
    emblem: 'peak',
    primaryHex: '#4f6b8a',
    secondaryHex: '#d6c29f',
    members: [
      {
        id: 'founder_c3_f',
        name: 'Freya Solberg',
        sex: 'female',
        ageYears: 18,
        heightM: 1.74,
        bodyMassKg: 65,
        muscleMassKg: 28,
        strength: 46,
        skinToneIndex: 0.18,
        hairToneIndex: 0.34,
        economicRole: 'miner',
        personality: { curiosity: 0.68, diligence: 0.85, sociability: 0.62, caution: 0.76, boldness: 0.74 },
        appearance: { skinHex: '#e6c5ad', hairHex: '#a8844c', tunicHex: '#4c6b8a', trouserHex: '#353a42', accentHex: '#d6c29f', hairStyle: 'long' },
      },
      {
        id: 'founder_c3_f2',
        name: 'Ingrid Novak',
        sex: 'female',
        ageYears: 18,
        heightM: 1.66,
        bodyMassKg: 58,
        muscleMassKg: 23,
        strength: 39,
        skinToneIndex: 0.28,
        hairToneIndex: 0.62,
        economicRole: 'forager',
        personality: { curiosity: 0.80, diligence: 0.76, sociability: 0.78, caution: 0.68, boldness: 0.54 },
        appearance: { skinHex: '#d8b093', hairHex: '#593d28', tunicHex: '#567594', trouserHex: '#343840', accentHex: '#d6c29f', hairStyle: 'bob' },
      },
      {
        id: 'founder_c3_f3',
        name: 'Kira Dorji',
        sex: 'female',
        ageYears: 18,
        heightM: 1.68,
        bodyMassKg: 60,
        muscleMassKg: 25,
        strength: 42,
        skinToneIndex: 0.38,
        hairToneIndex: 0.90,
        economicRole: 'caretaker',
        personality: { curiosity: 0.74, diligence: 0.82, sociability: 0.80, caution: 0.72, boldness: 0.58 },
        appearance: { skinHex: '#c79878', hairHex: '#1f1b19', tunicHex: '#4b6582', trouserHex: '#333840', accentHex: '#d6c29f', hairStyle: 'bun' },
      },
      {
        id: 'founder_c3_m',
        name: 'Darius Kael',
        sex: 'male',
        ageYears: 18,
        heightM: 1.84,
        bodyMassKg: 81,
        muscleMassKg: 37,
        strength: 58,
        skinToneIndex: 0.56,
        hairToneIndex: 0.88,
        economicRole: 'builder',
        personality: { curiosity: 0.56, diligence: 0.84, sociability: 0.64, caution: 0.58, boldness: 0.82 },
        appearance: { skinHex: '#a57252', hairHex: '#231d19', tunicHex: '#3d556e', trouserHex: '#39332c', accentHex: '#d6c29f', hairStyle: 'short' },
      },
      {
        id: 'founder_c3_m2',
        name: 'Bram Tenzin',
        sex: 'male',
        ageYears: 18,
        heightM: 1.77,
        bodyMassKg: 74,
        muscleMassKg: 33,
        strength: 50,
        skinToneIndex: 0.40,
        hairToneIndex: 0.90,
        economicRole: 'woodcutter',
        personality: { curiosity: 0.72, diligence: 0.78, sociability: 0.74, caution: 0.72, boldness: 0.62 },
        appearance: { skinHex: '#c49676', hairHex: '#1d1917', tunicHex: '#46617d', trouserHex: '#32363c', accentHex: '#d6c29f', hairStyle: 'short' },
      },
      {
        id: 'founder_c3_m3',
        name: 'Henrik Lind',
        sex: 'male',
        ageYears: 18,
        heightM: 1.80,
        bodyMassKg: 77,
        muscleMassKg: 34,
        strength: 52,
        skinToneIndex: 0.22,
        hairToneIndex: 0.46,
        economicRole: 'forester',
        personality: { curiosity: 0.76, diligence: 0.80, sociability: 0.70, caution: 0.66, boldness: 0.68 },
        appearance: { skinHex: '#e1bda3', hairHex: '#825d38', tunicHex: '#425d78', trouserHex: '#353941', accentHex: '#d6c29f', hairStyle: 'short' },
      },
    ],
  },
  {
    clanName: 'Claybank Circle',
    emblem: 'wheat',
    primaryHex: '#6d8a3f',
    secondaryHex: '#e0c67e',
    members: [
      {
        id: 'founder_c4_f',
        name: 'Hana Sato',
        sex: 'female',
        ageYears: 18,
        heightM: 1.63,
        bodyMassKg: 56,
        muscleMassKg: 22,
        strength: 36,
        skinToneIndex: 0.24,
        hairToneIndex: 0.92,
        economicRole: 'forester',
        personality: { curiosity: 0.80, diligence: 0.78, sociability: 0.88, caution: 0.70, boldness: 0.58 },
        appearance: { skinHex: '#e3c3a6', hairHex: '#1d1e24', tunicHex: '#5d7d42', trouserHex: '#31373d', accentHex: '#e0c67e', hairStyle: 'long' },
      },
      {
        id: 'founder_c4_f2',
        name: 'Mei-Lin Zhou',
        sex: 'female',
        ageYears: 18,
        heightM: 1.65,
        bodyMassKg: 58,
        muscleMassKg: 23,
        strength: 38,
        skinToneIndex: 0.30,
        hairToneIndex: 0.90,
        economicRole: 'forager',
        personality: { curiosity: 0.86, diligence: 0.72, sociability: 0.76, caution: 0.62, boldness: 0.66 },
        appearance: { skinHex: '#dcb899', hairHex: '#201f24', tunicHex: '#6d8c4b', trouserHex: '#363b36', accentHex: '#e0c67e', hairStyle: 'bun' },
      },
      {
        id: 'founder_c4_f3',
        name: 'Nora Benali',
        sex: 'female',
        ageYears: 18,
        heightM: 1.67,
        bodyMassKg: 59,
        muscleMassKg: 24,
        strength: 40,
        skinToneIndex: 0.48,
        hairToneIndex: 0.84,
        economicRole: 'caretaker',
        personality: { curiosity: 0.74, diligence: 0.84, sociability: 0.82, caution: 0.66, boldness: 0.60 },
        appearance: { skinHex: '#b88868', hairHex: '#281f1a', tunicHex: '#638343', trouserHex: '#343832', accentHex: '#e0c67e', hairStyle: 'bob' },
      },
      {
        id: 'founder_c4_m',
        name: 'Idris Mensah',
        sex: 'male',
        ageYears: 18,
        heightM: 1.79,
        bodyMassKg: 76,
        muscleMassKg: 34,
        strength: 52,
        skinToneIndex: 0.82,
        hairToneIndex: 0.95,
        economicRole: 'builder',
        personality: { curiosity: 0.64, diligence: 0.82, sociability: 0.76, caution: 0.68, boldness: 0.66 },
        appearance: { skinHex: '#6e452e', hairHex: '#181514', tunicHex: '#4d6938', trouserHex: '#38342e', accentHex: '#e0c67e', hairStyle: 'short' },
      },
      {
        id: 'founder_c4_m2',
        name: 'Mateo Morales',
        sex: 'male',
        ageYears: 18,
        heightM: 1.74,
        bodyMassKg: 71,
        muscleMassKg: 30,
        strength: 45,
        skinToneIndex: 0.44,
        hairToneIndex: 0.84,
        economicRole: 'miner',
        personality: { curiosity: 0.70, diligence: 0.84, sociability: 0.80, caution: 0.58, boldness: 0.72 },
        appearance: { skinHex: '#be8e6d', hairHex: '#271e19', tunicHex: '#59753c', trouserHex: '#343632', accentHex: '#e0c67e', hairStyle: 'short' },
      },
      {
        id: 'founder_c4_m3',
        name: 'Kenji Takahashi',
        sex: 'male',
        ageYears: 18,
        heightM: 1.73,
        bodyMassKg: 70,
        muscleMassKg: 30,
        strength: 46,
        skinToneIndex: 0.26,
        hairToneIndex: 0.92,
        economicRole: 'woodcutter',
        personality: { curiosity: 0.84, diligence: 0.78, sociability: 0.74, caution: 0.64, boldness: 0.64 },
        appearance: { skinHex: '#dec0a2', hairHex: '#1b1c21', tunicHex: '#55713a', trouserHex: '#333633', accentHex: '#e0c67e', hairStyle: 'short' },
      },
    ],
  },
  {
    clanName: 'Amberwood Line',
    emblem: 'oak',
    primaryHex: '#9c4e3c',
    secondaryHex: '#e3be84',
    members: [
      {
        id: 'founder_c5_f',
        name: 'Maren Alvarez',
        sex: 'female',
        ageYears: 18,
        heightM: 1.66,
        bodyMassKg: 59,
        muscleMassKg: 24,
        strength: 40,
        skinToneIndex: 0.42,
        hairToneIndex: 0.82,
        economicRole: 'forager',
        personality: { curiosity: 0.86, diligence: 0.74, sociability: 0.74, caution: 0.54, boldness: 0.78 },
        appearance: { skinHex: '#c69574', hairHex: '#2f2119', tunicHex: '#994d3b', trouserHex: '#35353a', accentHex: '#e3be84', hairStyle: 'bob' },
      },
      {
        id: 'founder_c5_f2',
        name: 'Tessa Reid',
        sex: 'female',
        ageYears: 18,
        heightM: 1.69,
        bodyMassKg: 61,
        muscleMassKg: 25,
        strength: 42,
        skinToneIndex: 0.22,
        hairToneIndex: 0.44,
        economicRole: 'builder',
        personality: { curiosity: 0.70, diligence: 0.86, sociability: 0.78, caution: 0.70, boldness: 0.62 },
        appearance: { skinHex: '#e0bca2', hairHex: '#8d5934', tunicHex: '#ab5843', trouserHex: '#393634', accentHex: '#e3be84', hairStyle: 'long' },
      },
      {
        id: 'founder_c5_f3',
        name: 'Zara Osei',
        sex: 'female',
        ageYears: 18,
        heightM: 1.71,
        bodyMassKg: 62,
        muscleMassKg: 26,
        strength: 43,
        skinToneIndex: 0.74,
        hairToneIndex: 0.92,
        economicRole: 'caretaker',
        personality: { curiosity: 0.76, diligence: 0.80, sociability: 0.86, caution: 0.64, boldness: 0.64 },
        appearance: { skinHex: '#845538', hairHex: '#1b1715', tunicHex: '#a0523d', trouserHex: '#373536', accentHex: '#e3be84', hairStyle: 'bun' },
      },
      {
        id: 'founder_c5_m',
        name: 'Rowan Gallagher',
        sex: 'male',
        ageYears: 18,
        heightM: 1.82,
        bodyMassKg: 79,
        muscleMassKg: 35,
        strength: 56,
        skinToneIndex: 0.20,
        hairToneIndex: 0.48,
        economicRole: 'woodcutter',
        personality: { curiosity: 0.62, diligence: 0.86, sociability: 0.68, caution: 0.60, boldness: 0.76 },
        appearance: { skinHex: '#e1bea4', hairHex: '#824c2a', tunicHex: '#7d4330', trouserHex: '#3c342b', accentHex: '#e3be84', hairStyle: 'short' },
      },
      {
        id: 'founder_c5_m2',
        name: 'Kofi Boateng',
        sex: 'male',
        ageYears: 18,
        heightM: 1.78,
        bodyMassKg: 75,
        muscleMassKg: 33,
        strength: 51,
        skinToneIndex: 0.76,
        hairToneIndex: 0.94,
        economicRole: 'forester',
        personality: { curiosity: 0.78, diligence: 0.72, sociability: 0.84, caution: 0.64, boldness: 0.66 },
        appearance: { skinHex: '#7f5236', hairHex: '#191615', tunicHex: '#8c4936', trouserHex: '#353437', accentHex: '#e3be84', hairStyle: 'short' },
      },
      {
        id: 'founder_c5_m3',
        name: 'Caleb Dawson',
        sex: 'male',
        ageYears: 18,
        heightM: 1.76,
        bodyMassKg: 73,
        muscleMassKg: 32,
        strength: 48,
        skinToneIndex: 0.34,
        hairToneIndex: 0.68,
        economicRole: 'miner',
        personality: { curiosity: 0.74, diligence: 0.82, sociability: 0.72, caution: 0.62, boldness: 0.68 },
        appearance: { skinHex: '#cea081', hairHex: '#463020', tunicHex: '#854634', trouserHex: '#383431', accentHex: '#e3be84', hairStyle: 'short' },
      },
    ],
  },
  {
    clanName: 'Stonebrook Guild',
    emblem: 'anvil',
    primaryHex: '#735687',
    secondaryHex: '#dfd0b8',
    members: [
      {
        id: 'founder_c6_f',
        name: 'Anika Patel',
        sex: 'female',
        ageYears: 18,
        heightM: 1.65,
        bodyMassKg: 58,
        muscleMassKg: 23,
        strength: 39,
        skinToneIndex: 0.62,
        hairToneIndex: 0.90,
        economicRole: 'forester',
        personality: { curiosity: 0.88, diligence: 0.80, sociability: 0.72, caution: 0.66, boldness: 0.64 },
        appearance: { skinHex: '#9c6b4c', hairHex: '#1f1a19', tunicHex: '#6e5082', trouserHex: '#33363f', accentHex: '#dfd0b8', hairStyle: 'bun' },
      },
      {
        id: 'founder_c6_f2',
        name: 'Yara Mansour',
        sex: 'female',
        ageYears: 18,
        heightM: 1.68,
        bodyMassKg: 60,
        muscleMassKg: 24,
        strength: 41,
        skinToneIndex: 0.48,
        hairToneIndex: 0.86,
        economicRole: 'miner',
        personality: { curiosity: 0.76, diligence: 0.84, sociability: 0.82, caution: 0.60, boldness: 0.70 },
        appearance: { skinHex: '#b88868', hairHex: '#241d1a', tunicHex: '#7e6094', trouserHex: '#373842', accentHex: '#dfd0b8', hairStyle: 'bob' },
      },
      {
        id: 'founder_c6_f3',
        name: 'Elena Kovacs',
        sex: 'female',
        ageYears: 18,
        heightM: 1.69,
        bodyMassKg: 61,
        muscleMassKg: 25,
        strength: 41,
        skinToneIndex: 0.24,
        hairToneIndex: 0.54,
        economicRole: 'caretaker',
        personality: { curiosity: 0.80, diligence: 0.78, sociability: 0.84, caution: 0.68, boldness: 0.58 },
        appearance: { skinHex: '#dfb99e', hairHex: '#66452b', tunicHex: '#75588a', trouserHex: '#353740', accentHex: '#dfd0b8', hairStyle: 'long' },
      },
      {
        id: 'founder_c6_m',
        name: 'Soren Halvorsen',
        sex: 'male',
        ageYears: 18,
        heightM: 1.80,
        bodyMassKg: 77,
        muscleMassKg: 34,
        strength: 53,
        skinToneIndex: 0.18,
        hairToneIndex: 0.42,
        economicRole: 'builder',
        personality: { curiosity: 0.60, diligence: 0.90, sociability: 0.66, caution: 0.74, boldness: 0.68 },
        appearance: { skinHex: '#e5c4ab', hairHex: '#94734a', tunicHex: '#59466e', trouserHex: '#38373b', accentHex: '#dfd0b8', hairStyle: 'short' },
      },
      {
        id: 'founder_c6_m2',
        name: 'Luka Petkovic',
        sex: 'male',
        ageYears: 18,
        heightM: 1.76,
        bodyMassKg: 74,
        muscleMassKg: 32,
        strength: 49,
        skinToneIndex: 0.26,
        hairToneIndex: 0.74,
        economicRole: 'forager',
        personality: { curiosity: 0.82, diligence: 0.74, sociability: 0.78, caution: 0.56, boldness: 0.74 },
        appearance: { skinHex: '#dab396', hairHex: '#3c2a1e', tunicHex: '#66507a', trouserHex: '#34363d', accentHex: '#dfd0b8', hairStyle: 'short' },
      },
      {
        id: 'founder_c6_m3',
        name: 'Tariq Nassar',
        sex: 'male',
        ageYears: 18,
        heightM: 1.78,
        bodyMassKg: 75,
        muscleMassKg: 33,
        strength: 50,
        skinToneIndex: 0.50,
        hairToneIndex: 0.88,
        economicRole: 'woodcutter',
        personality: { curiosity: 0.74, diligence: 0.82, sociability: 0.76, caution: 0.64, boldness: 0.66 },
        appearance: { skinHex: '#b38262', hairHex: '#201a17', tunicHex: '#604b74', trouserHex: '#35363c', accentHex: '#dfd0b8', hairStyle: 'short' },
      },
    ],
  },
];

export const SIX_CLAN_FOUNDER_GROUPS = SIX_CLAN_FOUNDER_QUARTETS;

/** Backward-compatible projection of the primary pair per clan */
export const SIX_CLAN_FOUNDER_PAIRS: FoundingClanPairSpec[] = SIX_CLAN_FOUNDER_QUARTETS.map((q) => ({
  clanName: q.clanName,
  emblem: q.emblem,
  primaryHex: q.primaryHex,
  secondaryHex: q.secondaryHex,
  female: q.members[0],
  male: q.members[3],
}));

/**
 * Creates 36 original inhabitants organized as 6 founding clans of 6 unrelated 18-year-old
 * adults each (3 female + 3 male per clan), placed in 6 geographically separated biomes with:
 *  - ZERO initial cross-clan relationships or knowledge of other clans
 *  - ZERO preassigned couples, mates, pregnancies, or close-kin ties
 *  - Full baseline biological development (1.0x) and decoupled cognitive development
 */
export function createSixClanFounders(
  regions: FoundingRegionSpec[],
  getGroundY: (x: number, z: number) => number
): { founders: Inhabitant[]; pairGroups: FoundingClanGroup[] } {
  const founders: Inhabitant[] = [];
  const pairGroups: FoundingClanGroup[] = [];

  const spawnOffsets: Array<[number, number]> = [
    [-2.0, 1.8],
    [0.0, 2.2],
    [2.0, 1.8],
    [-2.0, -1.8],
    [0.0, -2.2],
    [2.0, -1.8],
  ];

  const buildFounder = (
    tpl: FoundingPersonTemplate,
    spawnX: number,
    spawnZ: number,
    region: FoundingRegionSpec,
    globalIdx: number
  ): Inhabitant => {
    const y = getGroundY(spawnX, spawnZ);
    const inv = createInventory(computeCarryCapacityKg(tpl.strength, tpl.bodyMassKg));
    addItemToInventory(inv, MaterialId.BERRIES, 3, 1.0);
    addItemToInventory(inv, MaterialId.GRAIN, 2, 1.0);

    // Individual genetic potential varies naturally across founders (1.5x..2.6x initial ceiling;
    // multi-generational sustained abundance can raise descendants gradually toward 5.0x)
    const sizePotential = Number((1.65 + ((globalIdx * 7) % 11) * 0.11).toFixed(2));
    const cogPotential = Number((1.15 + ((globalIdx * 5) % 9) * 0.08).toFixed(2));

    const genetics: GeneticsProfile = {
      vigor: Number((0.94 + (globalIdx % 3) * 0.07).toFixed(2)),
      metabolism: Number((0.95 + ((globalIdx + 1) % 3) * 0.05).toFixed(2)),
      staturePotentialM: tpl.heightM,
      strengthPotential: tpl.strength,
      curiosityGene: tpl.personality.curiosity,
      diligenceGene: tpl.personality.diligence,
      sociabilityGene: tpl.personality.sociability,
      cautionGene: tpl.personality.caution,
      boldnessGene: tpl.personality.boldness,
      fertility: Number((0.72 + (globalIdx % 3) * 0.07).toFixed(2)),
      skinToneIndex: tpl.skinToneIndex,
      hairToneIndex: tpl.hairToneIndex,
      sizeDevelopmentPotential: sizePotential,
      cognitivePotential: cogPotential,
    };

    const patience = Number(
      Math.min(0.95, Math.max(0.25, tpl.personality.caution * 0.6 + tpl.personality.diligence * 0.4)).toFixed(2)
    );
    const bioDev = createBaselineBiologicalDevelopment(tpl.heightM, 0.45 + (tpl.strength - 35) * 0.006);
    const mentalDev = createInitialMentalDevelopment(tpl.personality.curiosity, tpl.personality.diligence, patience);

    return {
      id: tpl.id,
      name: tpl.name,
      sex: tpl.sex,
      ageYears: 18, // Strictly age 18 for all 36 original founders
      alive: true,
      birthDay: Math.round(1 - 18 * 365.2425),
      expectedLifespanYears: Math.round(68 + genetics.vigor * 14),
      lifeStage: computeLifeStage(18),
      deathDay: null,
      deathCause: null,
      deathCauseCategory: null,
      usingComponentId: null,
      insidePropertyId: null,
      generation: 1,
      motherId: null,
      fatherId: null,
      adoptedByIds: [],
      partnerId: null, // Strictly NO predetermined couples or reproductive pairings
      formerPartnerIds: [],
      childrenIds: [],
      householdId: null,
      clanId: null,
      genetics,
      pregnancy: null,
      lastBirthDay: -100,
      wallet: 20, // 36 * 20 = 720 ◈ total initial conserved currency supply across founding wallets
      economicRole: tpl.economicRole,
      x: spawnX,
      y,
      z: spawnZ,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: ((globalIdx % 4) * Math.PI) / 2,
      grounded: true,
      health: 100,
      hunger: 18 + (globalIdx % 4) * 3,
      hydration: 84 - (globalIdx % 3) * 3,
      energy: 92 - (globalIdx % 3) * 2,
      stamina: 100,
      nutrition: {
        caloriesKcal: 2100 - (globalIdx % 4) * 40,
        proteinG: 66,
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
      biologicalDevelopment: bioDev,
      mentalDevelopment: mentalDev,
      appearance: { ...tpl.appearance },
      personality: {
        ...tpl.personality,
        inventiveness: Number(Math.min(0.95, Math.max(0.25, tpl.personality.curiosity * 0.72 + tpl.personality.boldness * 0.28)).toFixed(2)),
        ambition: Number(Math.min(0.95, Math.max(0.25, tpl.personality.diligence * 0.65 + tpl.personality.boldness * 0.35)).toFixed(2)),
        generosity: Number(Math.min(0.95, Math.max(0.25, tpl.personality.sociability * 0.75 + (1 - tpl.personality.caution) * 0.15 + 0.1)).toFixed(2)),
        patience,
        artisticInterest: Number(Math.min(0.95, Math.max(0.2, tpl.personality.curiosity * 0.55 + tpl.personality.sociability * 0.35 + (globalIdx % 3) * 0.05)).toFixed(2)),
        riskTolerance: Number(Math.min(0.95, Math.max(0.15, tpl.personality.boldness * 0.7 + (1 - tpl.personality.caution) * 0.3)).toFixed(2)),
      },
      skills: {
        foraging: 1.0 + (tpl.personality.curiosity > 0.8 ? 0.25 : 0),
        woodcutting: 1.0 + (tpl.strength > 50 ? 0.25 : 0),
        mining: 1.0 + (tpl.personality.diligence > 0.84 ? 0.2 : 0),
        building: 1.0 + (tpl.economicRole === 'builder' ? 0.2 : 0),
        navigation: 1.0 + (tpl.personality.boldness > 0.78 ? 0.2 : 0),
        forestry: 1.0 + (tpl.economicRole === 'forester' ? 0.2 : 0),
        trading: 1.0 + (tpl.personality.sociability > 0.76 ? 0.2 : 0),
      },
      inventory: inv,
      currentGoal: 'BUILD_HOME',
      currentAction: 'IDLE',
      goalReason: `Establishing a founding home in ${region.name}`,
      longTermGoal: 'ESTABLISH_FOUNDING_HOME',
      longTermGoalReason: `Build a safe, weather-resistant founding home for the household in ${region.name}`,
      blockerCategory: null,
      goalProgressPct: 0,
      simTier: 'nearby',
      plan: [],
      path: [],
      targetPos: null,
      stuckTimerSec: 0,
      lastProgressPos: { x: spawnX, y, z: spawnZ },
      nextDecisionTick: globalIdx * 2,
      animPhase: globalIdx * 0.7,
      heldMaterialId: null,
      equippedToolId: null,
      activePlan: hydratePersistentPlan(
        null,
        {
          id: tpl.id,
          currentGoal: 'BUILD_HOME',
          goalReason: `Establishing a founding home in ${region.name}`,
          targetPos: { x: Math.round(spawnX), y: Math.round(y), z: Math.round(spawnZ) },
          goalProgressPct: 0,
          longTermGoal: 'ESTABLISH_FOUNDING_HOME',
        },
        1,
        0
      ),
      personalAmbition: deriveInitialAmbition(tpl.personality, tpl.economicRole, 1),
      reputation: Number((12 + tpl.personality.sociability * 10 + tpl.personality.diligence * 8).toFixed(1)),
      achievements: [],
      personalHistory: [{ day: 1, summary: `Arrived as a founding member of ${region.name}.` }],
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
  };

  for (let i = 0; i < SIX_CLAN_FOUNDER_QUARTETS.length; i++) {
    const spec = SIX_CLAN_FOUNDER_QUARTETS[i];
    const region = regions[i];
    if (!region) break;

    const clanFounders: Inhabitant[] = spec.members.map((tpl, slot) => {
      const [ox, oz] = spawnOffsets[slot % spawnOffsets.length];
      return buildFounder(tpl, region.x + ox, region.z + oz, region, i * INITIAL_FOUNDERS_PER_CLAN + slot);
    });

    // STRICT ISOLATION + NON-PREASSIGNED RELATIONSHIPS:
    // Each founder knows only the other 3 members of their own founding clan with modest peer
    // acquaintance (0.58). No predetermined romantic couples; partnerships emerge organically.
    for (let aIdx = 0; aIdx < clanFounders.length; aIdx++) {
      for (let bIdx = 0; bIdx < clanFounders.length; bIdx++) {
        if (aIdx === bIdx) continue;
        clanFounders[aIdx].relationships[clanFounders[bIdx].id] = {
          affinity: 0.58,
          sharedDiscoveries: 0,
        };
      }
    }

    const females = clanFounders.filter((f) => f.sex === 'female');
    const males = clanFounders.filter((f) => f.sex === 'male');

    founders.push(...clanFounders);
    pairGroups.push({
      region,
      clanName: spec.clanName,
      emblem: spec.emblem,
      primaryHex: spec.primaryHex,
      secondaryHex: spec.secondaryHex,
      founders: clanFounders,
      females,
      males,
      female: females[0],
      male: males[0],
    });
  }

  return { founders, pairGroups };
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
    longTermGoal: raw.longTermGoal ?? (ageYears >= 16 ? 'ESTABLISH_FOUNDING_HOME' : 'RAISE_FAMILY'),
    longTermGoalReason:
      raw.longTermGoalReason ??
      (ageYears >= 16
        ? 'Establish and maintain a safe household dwelling'
        : 'Grow, learn skills, and stay safe with family'),
    blockerCategory: raw.blockerCategory ?? null,
    goalProgressPct: typeof raw.goalProgressPct === 'number' ? raw.goalProgressPct : 0,
    simTier: raw.simTier ?? 'nearby',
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
    personality: {
      ...personality,
      inventiveness: personality.inventiveness ?? Number((personality.curiosity * 0.7 + personality.boldness * 0.3).toFixed(2)),
      ambition: personality.ambition ?? Number((personality.diligence * 0.65 + personality.boldness * 0.35).toFixed(2)),
      generosity: personality.generosity ?? Number((personality.sociability * 0.75 + 0.15).toFixed(2)),
      patience: personality.patience ?? Number((personality.caution * 0.6 + personality.diligence * 0.4).toFixed(2)),
      artisticInterest: personality.artisticInterest ?? Number((personality.curiosity * 0.55 + personality.sociability * 0.35).toFixed(2)),
      riskTolerance: personality.riskTolerance ?? Number((personality.boldness * 0.7 + (1 - personality.caution) * 0.3).toFixed(2)),
    },
    equippedToolId: raw.equippedToolId ?? null,
    warmth: typeof raw.warmth === 'number' ? raw.warmth : 78,
    activityStatus: raw.activityStatus ?? 'idle',
    blockerReason: raw.blockerReason ?? null,
    goalLockedUntilTick: Number(raw.goalLockedUntilTick ?? 0),
    goalChurnCount: Number(raw.goalChurnCount ?? 0),
    maxStuckDurationSec: Number(raw.maxStuckDurationSec ?? 0),
    biologicalDevelopment:
      raw.biologicalDevelopment ?? createBaselineBiologicalDevelopment(body.heightM || 1.72, 0.45),
    mentalDevelopment:
      raw.mentalDevelopment ?? createInitialMentalDevelopment(personality.curiosity, personality.diligence),
    activePlan: hydratePersistentPlan(raw.activePlan, {
      id: raw.id ?? 'agent_hydrated',
      currentGoal: raw.currentGoal ?? 'EXPLORE_TERRAIN',
      goalReason: raw.goalReason ?? 'Sustaining self and household',
      targetPos: raw.targetPos ?? null,
      goalProgressPct: typeof raw.goalProgressPct === 'number' ? raw.goalProgressPct : 0,
      longTermGoal: raw.longTermGoal ?? (ageYears >= 16 ? 'ESTABLISH_FOUNDING_HOME' : 'RAISE_FAMILY'),
    }, currentDay, 0),
    personalAmbition: raw.personalAmbition ?? deriveInitialAmbition(personality, raw.economicRole ?? 'forager', currentDay),
    reputation: typeof raw.reputation === 'number' && Number.isFinite(raw.reputation)
      ? raw.reputation
      : Number((10 + personality.sociability * 10 + personality.diligence * 8).toFixed(1)),
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    personalHistory: Array.isArray(raw.personalHistory) ? raw.personalHistory : [],
  };
}

const AMBITION_SPECS: Record<PersonalAmbitionKind, { title: string; motivation: string }> = {
  master_builder: { title: 'Become a Master Builder', motivation: 'Raise durable homes, bridges, and landmarks for future generations.' },
  famous_inventor: { title: 'Become a Famous Inventor', motivation: 'Experiment with materials and uncover breakthroughs that transform daily life.' },
  explorer: { title: 'Explore Unfamiliar Territory', motivation: 'Chart distant valleys, discover resources, and make contact beyond the horizon.' },
  merchant_founder: { title: 'Establish a Thriving Enterprise', motivation: 'Organize workshops, markets, and reliable supply chains for the settlement.' },
  respected_leader: { title: 'Become a Respected Clan Leader', motivation: 'Guide the community through hardship with wisdom, trust, and fairness.' },
  material_discoverer: { title: 'Discover New Materials', motivation: 'Survey stone, ore, clay, and timber to unlock stronger building techniques.' },
  master_farmer: { title: 'Advance Sustainable Agriculture', motivation: 'Cultivate abundant crops, orchards, and fertile soil to banish hunger.' },
  great_teacher: { title: 'Teach Future Generations', motivation: 'Preserve hard-won knowledge and mentor youths across the settlement.' },
  large_family: { title: 'Build a Flourishing Family', motivation: 'Nurture a warm, secure household and watch children thrive into adulthood.' },
  wealthy_merchant: { title: 'Build Lasting Prosperity', motivation: 'Connect clans through fair trade and accumulate generational household wealth.' },
};

export function deriveInitialAmbition(
  personality: AgentPersonality,
  role: EconomicRole,
  day = 1
): PersonalAmbition {
  const scores: Array<{ kind: PersonalAmbitionKind; score: number }> = [
    { kind: 'master_builder', score: personality.diligence * 0.7 + (role === 'builder' ? 0.55 : 0.1) },
    { kind: 'famous_inventor', score: personality.curiosity * 0.8 + (personality.inventiveness ?? 0.5) * 0.4 },
    { kind: 'explorer', score: personality.boldness * 0.75 + personality.curiosity * 0.35 + (role === 'forager' ? 0.15 : 0) },
    { kind: 'respected_leader', score: personality.sociability * 0.55 + (personality.ambition ?? 0.5) * 0.55 },
    { kind: 'master_farmer', score: (personality.patience ?? 0.5) * 0.5 + (role === 'forager' || role === 'forester' ? 0.45 : 0.1) },
    { kind: 'material_discoverer', score: personality.curiosity * 0.5 + (role === 'miner' ? 0.6 : 0.1) },
    { kind: 'great_teacher', score: (personality.generosity ?? 0.5) * 0.55 + personality.sociability * 0.45 },
    { kind: 'large_family', score: personality.sociability * 0.5 + personality.caution * 0.4 },
    { kind: 'wealthy_merchant', score: (personality.ambition ?? 0.5) * 0.6 + (role === 'merchant' ? 0.65 : 0.05) },
    { kind: 'merchant_founder', score: personality.diligence * 0.45 + (personality.ambition ?? 0.5) * 0.45 + (role === 'merchant' ? 0.4 : 0) },
  ];
  scores.sort((a, b) => b.score - a.score);
  const chosen = scores[0].kind;
  const spec = AMBITION_SPECS[chosen];
  return {
    kind: chosen,
    title: spec.title,
    motivation: spec.motivation,
    progress: 0,
    milestonesCompleted: 0,
    evolvedCount: 0,
    adoptedDay: day,
  };
}

export function recordPersonalLifeEvent(agent: Inhabitant, day: number, summary: string): void {
  if (!agent.personalHistory) agent.personalHistory = [];
  const last = agent.personalHistory[agent.personalHistory.length - 1];
  if (last && last.day === day && last.summary === summary) return;
  agent.personalHistory.push({ day, summary });
  if (agent.personalHistory.length > 24) {
    agent.personalHistory.splice(0, agent.personalHistory.length - 24);
  }
}

export function advancePersonalAmbition(
  agent: Inhabitant,
  deltaProgress: number,
  day: number,
  milestoneNote?: string
): void {
  if (!agent.personalAmbition) {
    agent.personalAmbition = deriveInitialAmbition(agent.personality, agent.economicRole, day);
  }
  const amb = agent.personalAmbition;
  amb.progress = Number(Math.min(100, Math.max(0, amb.progress + deltaProgress)).toFixed(1));
  agent.reputation = Number(Math.min(1000, (agent.reputation ?? 15) + deltaProgress * 0.45).toFixed(1));

  if (amb.progress >= 100) {
    amb.milestonesCompleted += 1;
    amb.progress = 15;
    amb.evolvedCount += 1;
    if (!agent.achievements) agent.achievements = [];
    const catMap: Record<PersonalAmbitionKind, PersonalAchievement['category']> = {
      master_builder: 'building',
      famous_inventor: 'invention',
      explorer: 'exploration',
      merchant_founder: 'trade',
      respected_leader: 'leadership',
      material_discoverer: 'invention',
      master_farmer: 'farming',
      great_teacher: 'teaching',
      large_family: 'family',
      wealthy_merchant: 'trade',
    };
    const title = `Achieved: ${amb.title} (Rank ${amb.milestonesCompleted})`;
    if (!agent.achievements.some((a) => a.title === title)) {
      agent.achievements.push({ day, title, category: catMap[amb.kind] });
    }
    agent.reputation = Number(Math.min(1000, (agent.reputation ?? 15) + 35).toFixed(1));
    recordPersonalLifeEvent(agent, day, milestoneNote ?? `Fulfilled life ambition: ${amb.title}.`);
  }
}

export function derivePlanStepsForGoal(goal: AgentGoalType): {
  steps: string[];
  requiredKnowledge: string[];
  requiredMaterials: MaterialId[];
} {
  switch (goal) {
    case 'SATISFY_HUNGER':
      return { steps: ['Locate edible provisions', 'Travel to food source', 'Consume nourishment'], requiredKnowledge: [], requiredMaterials: [MaterialId.BERRIES] };
    case 'SATISFY_THIRST':
      return { steps: ['Locate fresh water', 'Travel to water edge', 'Drink water'], requiredKnowledge: [], requiredMaterials: [] };
    case 'REST_RECOVER':
      return { steps: ['Find safe resting shelter', 'Recover energy and stamina'], requiredKnowledge: [], requiredMaterials: [] };
    case 'GATHER_FOOD':
      return { steps: ['Scout edible flora', 'Travel to harvest site', 'Gather food', 'Return to household/stockpile'], requiredKnowledge: [], requiredMaterials: [] };
    case 'GATHER_WOOD':
    case 'COLLECT_TIMBER':
      return { steps: ['Select mature timber', 'Clear safe felling zone', 'Fell and collect logs', 'Haul timber to stockpile'], requiredKnowledge: ['forestry_basics'], requiredMaterials: [] };
    case 'PROCESS_FUEL':
      return { steps: ['Gather dry branches or logs', 'Split firewood', 'Store fuel near hearth'], requiredKnowledge: ['fire_making'], requiredMaterials: [MaterialId.WOOD] };
    case 'GATHER_STONE':
      return { steps: ['Locate stone outcrop', 'Extract stone blocks', 'Deliver stone to stockpile'], requiredKnowledge: [], requiredMaterials: [] };
    case 'BUILD_SHELTER':
    case 'BUILD_HOME':
      return { steps: ['Gather wood and stone', 'Prepare building site', 'Construct structural walls and roof', 'Complete dwelling'], requiredKnowledge: ['shelter_framing'], requiredMaterials: [MaterialId.WOOD, MaterialId.STONE] };
    case 'TEND_FARM':
    case 'PLANT_SEED':
      return { steps: ['Prepare soil plot', 'Sow or tend crops', 'Harvest ripe grain'], requiredKnowledge: ['seed_sowing'], requiredMaterials: [] };
    case 'TEND_ANIMALS':
      return { steps: ['Locate clan herd', 'Feed and tend animals', 'Collect produce'], requiredKnowledge: ['animal_tending'], requiredMaterials: [] };
    case 'COOK_FOOD':
    case 'TEND_HEARTH':
      return { steps: ['Check hearth fuel', 'Prepare raw ingredients', 'Cook hot meal'], requiredKnowledge: ['fire_making'], requiredMaterials: [MaterialId.FIREWOOD] };
    case 'CRAFT_TOOL':
      return { steps: ['Collect wood and stone', 'Shape tool at workstation', 'Equip or store finished tool'], requiredKnowledge: ['stone_shaping'], requiredMaterials: [MaterialId.WOOD, MaterialId.STONE] };
    case 'FISH_WATER':
      return { steps: ['Travel to fishing bank', 'Catch fish from shoal', 'Carry catch back to settlement'], requiredKnowledge: [], requiredMaterials: [] };
    case 'BUILD_ROAD':
      return { steps: ['Survey a useful settlement connection', 'Gather timber for a durable road surface', 'Prepare and level the route', 'Lay and register the road'], requiredKnowledge: ['shelter_framing'], requiredMaterials: [MaterialId.WOOD] };
    case 'TRADE_GOODS':
    case 'BUILD_MARKET':
      return { steps: ['Assess surplus goods', 'Visit clan market', 'Exchange provisions'], requiredKnowledge: [], requiredMaterials: [] };
    case 'EXPERIMENT':
    case 'TEACH':
    case 'SHARE_KNOWLEDGE':
      return { steps: ['Review local materials and needs', 'Run empirical trial or lesson', 'Record insight for clan'], requiredKnowledge: [], requiredMaterials: [] };
    case 'CARE_FOR_CHILD':
      return { steps: ['Check dependent vitals', 'Deliver food and comfort'], requiredKnowledge: [], requiredMaterials: [MaterialId.BERRIES] };
    case 'DEPOSIT_RESOURCES':
      return { steps: ['Carry harvested load', 'Deposit into household or clan stockpile'], requiredKnowledge: [], requiredMaterials: [] };
    default:
      return { steps: ['Survey surrounding terrain', 'Record useful sites', 'Plan next civic work'], requiredKnowledge: [], requiredMaterials: [] };
  }
}

export function hydratePersistentPlan(
  rawPlan: Partial<PersistentPlan> | undefined | null,
  agentLike: {
    id: string;
    currentGoal: AgentGoalType;
    goalReason: string;
    targetPos: Vec3i | null;
    goalProgressPct?: number;
    longTermGoal?: LongTermGoalType;
  },
  dayCount: number,
  tick: number
): PersistentPlan {
  const derived = derivePlanStepsForGoal(rawPlan?.goal ?? agentLike.currentGoal);
  const steps = Array.isArray(rawPlan?.steps) && rawPlan.steps.length > 0 ? rawPlan.steps : derived.steps;
  const progress = Math.max(0, Math.min(100, Number(rawPlan?.progress ?? agentLike.goalProgressPct ?? 0)));
  const currentStepIndex = Math.max(
    0,
    Math.min(
      steps.length - 1,
      typeof rawPlan?.currentStepIndex === 'number'
        ? rawPlan.currentStepIndex
        : Math.floor((progress / 100) * steps.length)
    )
  );
  return {
    id: rawPlan?.id ?? `plan_${agentLike.id}_${dayCount}`,
    goal: rawPlan?.goal ?? agentLike.currentGoal,
    motivation: rawPlan?.motivation || agentLike.goalReason || `Advance ${agentLike.longTermGoal ?? 'settlement survival'}`,
    steps,
    currentStepIndex,
    progress: Number(progress.toFixed(1)),
    requiredKnowledge: Array.isArray(rawPlan?.requiredKnowledge) ? rawPlan.requiredKnowledge : derived.requiredKnowledge,
    requiredMaterials: Array.isArray(rawPlan?.requiredMaterials) ? rawPlan.requiredMaterials : derived.requiredMaterials,
    targetPos: rawPlan?.targetPos ?? agentLike.targetPos ?? null,
    createdDay: Number(rawPlan?.createdDay ?? dayCount),
    lastUpdatedTick: Number(rawPlan?.lastUpdatedTick ?? tick),
    invalidationReason: rawPlan?.invalidationReason ?? null,
    status: rawPlan?.status ?? 'active',
  };
}

/**
 * Synchronizes an inhabitant's structured persistent plan with their live goal, action, and progress.
 * Preserves progress across ticks, tier transitions, and save/load unless the goal genuinely changes
 * or completes, avoiding artificial plan resets.
 */
export function syncPersistentPlan(
  agent: Inhabitant,
  dayCount: number,
  tick: number,
  invalidationReason: string | null = null
): PersistentPlan {
  const existing = agent.activePlan;
  if (
    existing &&
    existing.goal === agent.currentGoal &&
    existing.status !== 'invalidated' &&
    !invalidationReason
  ) {
    const pct = Math.max(existing.progress, Math.min(100, Number(agent.goalProgressPct ?? existing.progress)));
    existing.progress = Number(pct.toFixed(1));
    existing.currentStepIndex = Math.min(
      existing.steps.length - 1,
      Math.max(0, Math.floor((existing.progress / 100) * existing.steps.length))
    );
    if (agent.targetPos) existing.targetPos = agent.targetPos;
    existing.motivation = agent.goalReason || existing.motivation;
    existing.lastUpdatedTick = tick;
    existing.status = existing.progress >= 99.5 ? 'completed' : 'active';
    return existing;
  }

  const derived = derivePlanStepsForGoal(agent.currentGoal);
  const progress = Math.max(0, Math.min(100, Number(agent.goalProgressPct ?? 0)));
  const plan: PersistentPlan = {
    id: `plan_${agent.id}_${tick}`,
    goal: agent.currentGoal,
    motivation: agent.goalReason || agent.longTermGoalReason || 'Autonomous community need',
    steps: derived.steps,
    currentStepIndex: Math.min(derived.steps.length - 1, Math.floor((progress / 100) * derived.steps.length)),
    progress: Number(progress.toFixed(1)),
    requiredKnowledge: derived.requiredKnowledge,
    requiredMaterials: derived.requiredMaterials,
    targetPos: agent.targetPos ? { ...agent.targetPos } : null,
    createdDay: dayCount,
    lastUpdatedTick: tick,
    invalidationReason,
    status: invalidationReason ? 'invalidated' : 'active',
  };
  agent.activePlan = plan;
  return plan;
}

export function computeCarryCapacityKg(
  strength: number,
  bodyMassKg: number,
  carryMultiplier = 1.0
): number {
  return Number(((12 + strength * 0.45 + bodyMassKg * 0.12) * Math.max(0.5, carryMultiplier)).toFixed(1));
}

export function computeWorkMultiplier(
  strength: number,
  stamina: number,
  energy: number,
  nutritionQuality: number,
  bioWorkMultiplier = 1.0
): number {
  const strengthFactor = 0.65 + (strength / 100) * 0.75;
  const fatigueFactor = 0.45 + (Math.min(stamina, energy) / 100) * 0.55;
  const nutritionFactor = 0.75 + nutritionQuality * 0.25;
  return Number((strengthFactor * fatigueFactor * nutritionFactor * Math.max(0.6, bioWorkMultiplier)).toFixed(2));
}

export interface PhysiologyStepOutcome {
  diedNow: boolean;
  causeCategory: DeathCauseCategory | null;
  causeDetail: string | null;
}

/**
 * Advances survival needs, metabolism, nutrition reserves, and body development
 * for one inhabitant over `dt` real-scaled seconds.
 *
 * NOTE: Aging is handled strictly ONCE by the authoritative Gregorian clock in SocietySystem
 * (eliminating the former double-aging & unit mismatch bug).
 * Returns whether the inhabitant died on this step with an exact classified cause.
 */
export function updateInhabitantPhysiology(agent: Inhabitant, dt: number): PhysiologyStepOutcome {
  if (!agent.alive || !Number.isFinite(dt) || dt <= 0) {
    return { diedNow: false, causeCategory: null, causeDetail: null };
  }

  const isDependent = agent.lifeStage === 'infant' || agent.lifeStage === 'child';
  const exertion =
    agent.currentAction === 'HARVEST' || agent.currentAction === 'BUILD' || agent.currentAction === 'FELL_TREE'
      ? 1.75
      : agent.currentAction === 'MOVE'
      ? 1.2
      : agent.currentAction === 'REST'
      ? 0.42
      : 0.72;

  // Caloric burn scaled by metabolic size demand (larger 2x-5x individuals genuinely require more food)
  const bioCalMult = agent.biologicalDevelopment?.calorieDemandMultiplier ?? 1.0;
  const ageCalFactor = isDependent ? 0.55 : agent.pregnancy ? 1.15 : 1.0;
  const kcalBurn = (0.48 + agent.body.bodyMassKg * 0.0045) * exertion * bioCalMult * ageCalFactor * dt;
  agent.nutrition.caloriesKcal = Math.max(0, agent.nutrition.caloriesKcal - kcalBurn);
  agent.nutrition.carbsG = Math.max(0, agent.nutrition.carbsG - kcalBurn * 0.11);
  agent.nutrition.proteinG = Math.max(0, agent.nutrition.proteinG - kcalBurn * 0.022);
  agent.nutrition.fatG = Math.max(0, agent.nutrition.fatG - kcalBurn * 0.018);

  // Calibrated, survivable hunger & thirst rates so inhabitants have realistic time to gather, cook & drink
  const sizeAppetiteScale = 1 + Math.max(0, (bioCalMult - 1) * 0.16);
  const hungerRate =
    (0.055 + (agent.nutrition.caloriesKcal < 750 ? 0.045 : 0)) *
    (0.75 + exertion * 0.25) *
    (isDependent ? 0.68 : sizeAppetiteScale);
  agent.hunger = Math.min(100, agent.hunger + hungerRate * dt);

  const thirstRate =
    0.064 * (0.75 + exertion * 0.25) * (isDependent ? 0.65 : 1 + Math.max(0, (bioCalMult - 1) * 0.12));
  agent.hydration = Math.max(0, agent.hydration - thirstRate * dt);

  // Energy & Stamina dynamics (sheltered bed rest grants superior recovery)
  if (agent.currentAction === 'REST') {
    const bedBonus = agent.usingComponentId ? 1.45 : agent.insidePropertyId ? 1.2 : 1.0;
    const recoveryBonus = (agent.hunger < 72 && agent.hydration > 28 ? 1.0 : 0.5) * bedBonus;
    agent.energy = Math.min(100, agent.energy + 4.4 * recoveryBonus * dt);
    agent.stamina = Math.min(100, agent.stamina + 7.2 * recoveryBonus * dt);
  } else {
    const energyDrain = 0.11 * exertion * (isDependent ? 0.65 : 1.0);
    agent.energy = Math.max(0, agent.energy - energyDrain * dt);
    if (exertion > 1.5) {
      agent.stamina = Math.max(0, agent.stamina - 0.85 * dt);
    } else {
      agent.stamina = Math.min(100, agent.stamina + 1.8 * dt);
    }
  }

  // Body development model (muscle growth from work + protein; weight loss only in severe caloric deficit)
  const hasGoodNutrition = agent.nutrition.caloriesKcal > 1400 && agent.nutrition.proteinG > 30;
  if (exertion > 1.4 && hasGoodNutrition) {
    const muscleGain = 0.0009 * dt * agent.nutrition.qualityScore;
    agent.body.muscleMassKg = Math.min(agent.body.heightM * 28, agent.body.muscleMassKg + muscleGain);
    agent.body.strength = Math.min(95, agent.body.strength + muscleGain * 3.2);
  } else if (agent.nutrition.caloriesKcal < 450 || agent.hunger > 88) {
    if (agent.body.fatMassKg > 4) {
      agent.body.fatMassKg = Math.max(4, agent.body.fatMassKg - 0.003 * dt);
    } else {
      agent.body.muscleMassKg = Math.max(14, agent.body.muscleMassKg - 0.0015 * dt);
      agent.body.strength = Math.max(12, agent.body.strength - 0.005 * dt);
    }
  }

  // Recompute body mass & carrying capacity coupled to biologicalDevelopment multipliers
  const sizeScale = agent.biologicalDevelopment?.sizeMultiplier ?? 1.0;
  const baseLeanMass = agent.body.heightM * 12.8 * Math.pow(sizeScale, 1.15);
  agent.body.bodyMassKg = Number(
    (baseLeanMass + agent.body.muscleMassKg * Math.pow(sizeScale, 0.9) + agent.body.fatMassKg * Math.pow(sizeScale, 0.85)).toFixed(1)
  );
  agent.inventory.maxCapacityKg = computeCarryCapacityKg(
    agent.body.strength,
    agent.body.bodyMassKg,
    agent.biologicalDevelopment?.carryCapacityMultiplier ?? 1.0
  );

  // Survival consequences: starvation & dehydration cause real, diagnosable health loss
  let healthDelta = 0;
  let primaryStress: DeathCauseCategory | null = null;
  if (agent.hydration <= 4) {
    healthDelta -= 0.34;
    primaryStress = 'dehydration';
  } else if (agent.hydration <= 14) {
    healthDelta -= 0.09;
    primaryStress = 'dehydration';
  }

  if (agent.hunger >= 96) {
    healthDelta -= 0.28;
    if (!primaryStress) primaryStress = 'starvation';
  } else if (agent.hunger >= 88) {
    healthDelta -= 0.08;
    if (!primaryStress) primaryStress = 'starvation';
  }

  // Natural health regeneration when well-fed, hydrated, rested and nourished.
  const ageYears = Math.max(0, agent.ageYears);
  if (agent.hunger < 58 && agent.hydration > 42 && agent.energy > 28 && agent.health < 100) {
    const shelterFactor = agent.insidePropertyId ? 1.35 : 1.0;
    const recoveryQuality = Math.max(0.35, agent.nutrition.qualityScore) * (ageYears >= 72 ? 0.75 : 1) * shelterFactor;
    healthDelta += 0.38 * recoveryQuality;
  }

  agent.health = Math.max(0, Math.min(100, agent.health + healthDelta * dt));
  if (agent.health <= 0) {
    const causeCategory: DeathCauseCategory =
      primaryStress ?? (ageYears >= 65 ? 'old_age' : 'other');
    const causeDetail =
      causeCategory === 'dehydration'
        ? 'Severe dehydration'
        : causeCategory === 'starvation'
        ? 'Starvation and malnutrition'
        : causeCategory === 'old_age'
        ? 'Old age and frailty'
        : 'Succumbed to prolonged survival stress';

    agent.alive = false;
    agent.currentAction = 'IDLE';
    agent.deathCause = causeDetail;
    agent.deathCauseCategory = causeCategory;
    agent.goalReason = causeDetail;
    return { diedNow: true, causeCategory, causeDetail };
  }

  agent.body.workOutputMultiplier = computeWorkMultiplier(
    agent.body.strength,
    agent.stamina,
    agent.energy,
    agent.nutrition.qualityScore,
    agent.biologicalDevelopment?.workCapacityMultiplier ?? 1.0
  );
  return { diedNow: false, causeCategory: null, causeDetail: null };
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

const GOAL_LABELS: Record<AgentGoalType, string> = {
  SATISFY_HUNGER: 'Eating & Finding Food',
  SATISFY_THIRST: 'Drinking Fresh Water',
  REST_RECOVER: 'Resting & Recovering',
  GATHER_FOOD: 'Foraging Wild Food',
  GATHER_WOOD: 'Felling Mature Timber',
  COLLECT_TIMBER: 'Hauling Fallen Timber',
  PROCESS_FUEL: 'Splitting Seasoned Firewood',
  GATHER_STONE: 'Quarrying Stone',
  DEPOSIT_RESOURCES: 'Storing Supplies',
  BUILD_SHELTER: 'Building Communal Shelter',
  BUILD_HOME: 'Constructing Family Home',
  CARE_FOR_CHILD: 'Caring for Dependent Child',
  PLANT_SEED: 'Planting Seeds & Saplings',
  TRADE_GOODS: 'Trading Goods',
  BUILD_MARKET: 'Building Trading Stall',
  BUILD_ROAD: 'Constructing Settlement Road',
  SHARE_KNOWLEDGE: 'Sharing Local Observations',
  TEND_HEARTH: 'Tending & Fueling Hearth',
  COOK_FOOD: 'Cooking Over Hearth',
  TEND_FARM: 'Tending Crop Plots',
  TEND_ANIMALS: 'Tending & Taming Animals',
  CRAFT_TOOL: 'Crafting Physical Tools',
  FISH_WATER: 'Fishing Local Waters',
  EXPERIMENT: 'Conducting Practical Experiment',
  TEACH: 'Teaching Clan Member',
  EXPLORE_TERRAIN: 'Exploring Surroundings',
  ESCAPE_DANGER: 'Moving to Safety',
};

const ACTION_LABELS: Record<AgentActionType, string> = {
  IDLE: 'Paused / Deciding Next Task',
  MOVE: 'Walking to Destination',
  HARVEST: 'Harvesting Resource',
  MINE: 'Mining Mineral Deposit',
  CLEAR_SITE: 'Clearing Construction Site',
  FELL_TREE: 'Felling Mature Tree',
  COLLECT_BUNDLE: 'Collecting Dropped Bundle',
  SPLIT_FIREWOOD: 'Splitting Firewood',
  EAT: 'Eating Meal',
  DRINK: 'Drinking Water',
  REST: 'Resting',
  DEPOSIT: 'Depositing Supplies',
  WITHDRAW: 'Retrieving Supplies',
  BUILD: 'Placing Shelter Block',
  BUILD_PROPERTY: 'Constructing Home Block',
  CARE: 'Feeding & Caring for Child',
  PLANT: 'Planting Seed',
  TRADE: 'Exchanging Goods',
  SOCIALIZE: 'Conversing & Sharing Lore',
  COOK: 'Cooking Meal at Hearth',
  TEND_HEARTH_ACTION: 'Building / Fueling Hearth',
  FARM_WORK: 'Working Cultivated Plot',
  ANIMAL_CARE: 'Feeding / Taming Animal',
  CRAFT: 'Crafting Tool or Goods',
  FISH: 'Catching Fish',
  STUDY_EXPERIMENT: 'Testing Hypothesis',
  TEACH_PEER: 'Teaching Technique',
  PICKUP: 'Picking Up Item',
  BUILD_ROAD: 'Building Road or Bridge',
};

export function deriveActivityStatus(agent: Inhabitant): ActivityStatusCategory {
  if (!agent.alive) return 'idle';
  if (agent.blockerReason || agent.stuckTimerSec >= 1.5) return 'blocked';
  if (agent.currentAction === 'REST') return 'resting';
  if (agent.currentGoal === 'CARE_FOR_CHILD' || agent.currentAction === 'CARE') return 'caring';
  if (
    agent.currentGoal === 'EXPERIMENT' ||
    agent.currentGoal === 'TEACH' ||
    agent.currentAction === 'STUDY_EXPERIMENT' ||
    agent.currentAction === 'TEACH_PEER'
  ) {
    return 'learning';
  }
  if (agent.currentGoal === 'SHARE_KNOWLEDGE' || agent.currentAction === 'SOCIALIZE') {
    return 'socializing';
  }
  if (agent.currentAction === 'MOVE') return 'traveling';
  if (agent.currentAction === 'IDLE') return 'idle';
  return 'working';
}

const LONG_TERM_GOAL_LABELS: Record<LongTermGoalType, string> = {
  ESTABLISH_FOUNDING_HOME: 'Establish Founding Family Home',
  EXPAND_FAMILY_HOME: 'Expand Home for Growing Family',
  MAINTAIN_HOME: 'Repair & Maintain Family Dwelling',
  SUSTAIN_PROVISIONS: 'Secure Food, Water & Winter Fuel',
  RAISE_FAMILY: 'Care for Children & Household Welfare',
  ADVANCE_KNOWLEDGE: 'Discover & Transmit Clan Knowledge',
  BUILD_SETTLEMENT: 'Strengthen Clan Infrastructure & Trade',
};

export function buildReadableActivityProfile(agent: Inhabitant): ReadableActivityProfile {
  const status = deriveActivityStatus(agent);
  const statusLabels: Record<ActivityStatusCategory, string> = {
    working: 'Working',
    traveling: 'Traveling',
    resting: 'Resting',
    caring: 'Caring',
    learning: 'Learning / Studying',
    socializing: 'Socializing',
    blocked: 'Blocked / Rerouting',
    idle: 'Idle / Evaluating',
  };
  const nextStep = agent.plan[1];
  const currentStep = agent.plan[0];
  const dest = agent.targetPos ?? currentStep?.targetPos ?? null;
  const reqMatId = currentStep?.targetMaterialId ?? nextStep?.targetMaterialId;
  const reqMatText =
    reqMatId !== undefined ? getMaterial(reqMatId).name : 'Local tools & energy';

  let progressPct = typeof agent.goalProgressPct === 'number' ? agent.goalProgressPct : 0;
  if (currentStep && currentStep.durationSec && currentStep.durationSec > 0) {
    progressPct = Math.round(
      Math.min(100, Math.max(0, ((currentStep.progressSec ?? 0) / currentStep.durationSec) * 100))
    );
  }

  const ltGoal: LongTermGoalType = agent.longTermGoal ?? 'ESTABLISH_FOUNDING_HOME';
  const blockerCat: BlockerCategory =
    agent.blockerCategory ??
    (agent.stuckTimerSec >= 1.5
      ? 'navigation_failure'
      : agent.blockerReason
      ? 'inaccessible_target'
      : null);

  return {
    status,
    statusLabel: statusLabels[status],
    longTermGoalLabel: LONG_TERM_GOAL_LABELS[ltGoal] ?? ltGoal,
    longTermGoalReason:
      agent.longTermGoalReason ?? 'Establish and maintain a safe household dwelling.',
    goalLabel: GOAL_LABELS[agent.currentGoal] ?? agent.currentGoal,
    actionLabel: ACTION_LABELS[agent.currentAction] ?? agent.currentAction,
    plainReason: agent.goalReason || 'Evaluating local survival and household needs.',
    destinationText: dest ? `(${dest.x}, ${dest.y}, ${dest.z})` : 'Current position',
    nextActionLabel: nextStep
      ? ACTION_LABELS[nextStep.type] ?? nextStep.type
      : 'Re-evaluate clan & family priorities',
    requiredResourcesText: reqMatText,
    progressPct,
    blockerCategory: blockerCat,
    blockerReason:
      agent.blockerReason ??
      (agent.stuckTimerSec >= 1.5
        ? `Path obstructed (${agent.stuckTimerSec.toFixed(1)}s) — rerouting`
        : null),
    stuckDurationSec: Number(agent.stuckTimerSec.toFixed(1)),
    simTier: agent.simTier ?? 'nearby',
    recentHistory: agent.decisions.slice(0, 8),
  };
}

export function computeClanActivitySummary(
  clanId: string,
  inhabitants: Inhabitant[]
): ClanActivitySummary {
  const members = inhabitants.filter((a) => a.alive && a.clanId === clanId);
  const summary: ClanActivitySummary = {
    clanId,
    livingTotal: members.length,
    gathering: 0,
    hauling: 0,
    constructing: 0,
    farming: 0,
    tendingAnimals: 0,
    cookingAndFire: 0,
    caring: 0,
    exploring: 0,
    learningAndTeaching: 0,
    trading: 0,
    resting: 0,
    blockedOrIdle: 0,
  };

  for (const a of members) {
    const status = deriveActivityStatus(a);
    if (status === 'blocked' || (a.currentAction === 'IDLE' && a.plan.length === 0)) {
      summary.blockedOrIdle++;
      continue;
    }
    switch (a.currentGoal) {
      case 'GATHER_FOOD':
      case 'GATHER_WOOD':
      case 'GATHER_STONE':
      case 'FISH_WATER':
      case 'SATISFY_HUNGER':
      case 'SATISFY_THIRST':
        summary.gathering++;
        break;
      case 'COLLECT_TIMBER':
      case 'DEPOSIT_RESOURCES':
        summary.hauling++;
        break;
      case 'BUILD_SHELTER':
      case 'BUILD_HOME':
      case 'BUILD_MARKET':
      case 'BUILD_ROAD':
      case 'CRAFT_TOOL':
        summary.constructing++;
        break;
      case 'PLANT_SEED':
      case 'TEND_FARM':
        summary.farming++;
        break;
      case 'TEND_ANIMALS':
        summary.tendingAnimals++;
        break;
      case 'TEND_HEARTH':
      case 'COOK_FOOD':
      case 'PROCESS_FUEL':
        summary.cookingAndFire++;
        break;
      case 'CARE_FOR_CHILD':
        summary.caring++;
        break;
      case 'EXPERIMENT':
      case 'TEACH':
      case 'SHARE_KNOWLEDGE':
        summary.learningAndTeaching++;
        break;
      case 'TRADE_GOODS':
        summary.trading++;
        break;
      case 'REST_RECOVER':
        summary.resting++;
        break;
      default:
        summary.exploring++;
        break;
    }
  }
  return summary;
}
