/**
 * Biology, Genetics, Life Stages, Reproduction, Households, Genealogy & Natural Clan Emergence.
 *
 * Every relationship, birth, death, household, and clan arises strictly from simulated interactions,
 * resources, kinship, and life history — never scripted spawns or fake groupings.
 */

import { scoreDiplomaticOpening } from './civilizationCoordination';

import {
  DeathCauseCategory,
  Inhabitant,
  GeneticsProfile,
  Sex,
  computeCarryCapacityKg,
  computeLifeStage,
  computeWorkMultiplier,
  consumeFoodFromInventory,
  hydratePersistentPlan,
} from './inhabitants';
import { MaterialId } from './materials';
import {
  Inventory,
  Stockpile,
  addItemToInventory,
  createInventory,
  findFirstEdible,
  getTotalEdibleCount,
  removeItemFromInventory,
} from './inventory';
import { MEAN_GREGORIAN_YEAR_DAYS, HistoryLog } from './history';
import { createPRNG, hashSeedString } from './noise';
import {
  BiologicalDevelopmentConfig,
  DEFAULT_BIOLOGICAL_CONFIG,
  createBaselineBiologicalDevelopment,
  createInitialMentalDevelopment,
  stepBiologicalDevelopment,
} from './biologicalDevelopment';

export const POPULATION_SOFT_BUDGET = 25000;
export const HARD_POPULATION_SAFETY_CEILING = 100000;
/** 9 canonical months = 270 simulated days (0.75 of a 360-day canonical year) */
export const GESTATION_DAYS = 270;

export interface CarryingCapacityBreakdown {
  total: number;
  foodSupport: number;
  housingSupport: number;
  territorySupport: number;
  healthFactor: number;
  waterFactor: number;
  hardCeiling: number;
}

/**
 * Computes realistic dynamic carrying capacity from actual world food supplies,
 * edible flora ecology, built housing beds, settlement territory/markets, and living health/hydration.
 * Bounded by HARD_POPULATION_SAFETY_CEILING for runtime safety.
 */
export function computeDynamicCarryingCapacity(params: {
  worldFood: number;
  trackedEdiblePlants: number;
  totalHousingCapacity: number;
  clansCount: number;
  marketsCount: number;
  stockpilesCount: number;
  avgHealth: number;
  avgHydration: number;
}): CarryingCapacityBreakdown {
  const {
    worldFood,
    trackedEdiblePlants,
    totalHousingCapacity,
    clansCount,
    marketsCount,
    stockpilesCount,
    avgHealth,
    avgHydration,
  } = params;

  const foodSupport = Math.round(14 + worldFood * 0.42 + trackedEdiblePlants * 0.32);
  const housingSupport = Math.round(Math.max(12, clansCount * 4 + totalHousingCapacity * 1.35));
  const territorySupport = Math.round(Math.max(18, clansCount * 9 + marketsCount * 8 + stockpilesCount * 3));
  const healthFactor = Number(Math.max(0.65, Math.min(1.15, 0.65 + (avgHealth / 100) * 0.5)).toFixed(2));
  const waterFactor = Number(Math.max(0.7, Math.min(1.1, 0.7 + (avgHydration / 100) * 0.4)).toFixed(2));

  const infrastructureSupport = housingSupport * 0.58 + territorySupport * 0.62;
  const rawTotal = Math.min(foodSupport, infrastructureSupport) * healthFactor * waterFactor;
  const total = Math.max(18, Math.min(HARD_POPULATION_SAFETY_CEILING, Math.round(rawTotal)));

  return {
    total,
    foodSupport,
    housingSupport,
    territorySupport,
    healthFactor,
    waterFactor,
    hardCeiling: HARD_POPULATION_SAFETY_CEILING,
  };
}

export type ClanAmbition = 'prosperity' | 'security' | 'knowledge' | 'growth';

export type ClanEmblemId = 'oak' | 'hearth' | 'river' | 'peak' | 'sun' | 'anvil' | 'wheat' | 'star';

export interface Household {
  id: string;
  name: string;
  founderIds: string[];
  memberIds: string[];
  headId: string | null;
  clanId: string | null;
  formedDay: number;
  /** Shared household currency treasury (Settlement Marks ◈) */
  treasury: number;
  /** Shared household food & supply pantry */
  inventory: Inventory;
  /** Primary occupied residence property ID */
  homePropertyId: string | null;
  /** All owned property IDs (separate from occupancy) */
  ownedPropertyIds: string[];
  incomeTotal: number;
  expenseTotal: number;
  recentIncome: number;
  recentExpense: number;
  /** Tracks historical wealth class mobility */
  initialWealthClass: string | null;
}

export interface ClanRelation {
  affinity: number; // -1..1
  status: 'neutral' | 'friendly' | 'allied' | 'rival';
  tradeCount: number;
}

export interface ClanLineageResilienceReport {
  clanId: string;
  clanName: string;
  originalFounderCount: number;
  livingFounders: number;
  livingMembers: number;
  livingDescendants: number;
  totalBirths: number;
  totalDeaths: number;
  activePregnancies: number;
  viableAdults: number;
  viableFemales: number;
  viableMales: number;
  partneredCouples: number;
  independentBranches: number;
  ageDistribution: {
    infants: number;
    children: number;
    adolescents: number;
    adults: number;
    elders: number;
  };
  householdStability: number; // 0..1
  foodSecurity: number; // 0..1
  shelterSecurity: number; // 0..1
  geneticDiversityScore: number; // 0..1
  lineagePriorityActive: boolean;
  extinctionRisk: 'stable' | 'fragile' | 'endangered' | 'critical' | 'extinct';
  riskReasons: string[];
}

export type ClanPersonalityTendency =
  | 'exploration'
  | 'construction'
  | 'science'
  | 'agriculture'
  | 'trade'
  | 'defense'
  | 'culture'
  | 'diplomacy';

export interface ClanPersonalityProfile {
  exploration: number;  // 0..1
  construction: number; // 0..1
  science: number;      // 0..1
  agriculture: number;  // 0..1
  trade: number;        // 0..1
  defense: number;      // 0..1
  culture: number;      // 0..1
  diplomacy: number;    // 0..1
  dominantTendency: ClanPersonalityTendency;
  lastUpdatedDay: number;
}

export type LeadershipTransitionReason =
  | 'founding'
  | 'death'
  | 'retirement'
  | 'succession'
  | 'emergence'
  | 'social_recognition'
  | 'disagreement'
  | 'auto_repair';

export interface LeadershipTransitionRecord {
  day: number;
  previousLeaderId: string | null;
  previousLeaderName: string | null;
  newLeaderId: string;
  newLeaderName: string;
  reason: LeadershipTransitionReason;
  standingScore: number;
}

export interface Clan {
  id: string;
  name: string;
  emblem: ClanEmblemId;
  primaryHex: string;
  secondaryHex: string;
  foundedDay: number;
  originStory: string;
  regionName?: string;
  biome?: string;
  /** Observer/diagnostics Earth geographic anchor metadata (never leaked to inhabitant AI) */
  earthLatDeg?: number;
  earthLonDeg?: number;
  earthElevationRealM?: number;
  earthMacroRegion?: string;
  earthSuitabilityScore?: number;
  foundingLineageIds: string[];
  leaderId: string | null;
  leaderName?: string | null;
  leadershipScore?: number;
  leadershipSinceDay?: number;
  leadershipHistory?: LeadershipTransitionRecord[];
  personality?: ClanPersonalityProfile;
  householdIds: string[];
  memberIds: string[];
  ambition: ClanAmbition;
  /** Territory derived strictly from actual owned homes & member activity */
  territoryCenter: { x: number; z: number };
  territoryRadius: number;
  /** Clan IDs organically discovered via exploration / physical proximity */
  discoveredClanIds: string[];
  relations: Record<string, ClanRelation>;
  carePackagesReceived: number;
  /** Competitive & cultural prestige earned through Grand Civilization Games and civic milestones */
  prestige?: number;
}

export function computeLeadershipStanding(
  agent: Inhabitant,
  clanMembers: Inhabitant[],
  isIncumbent = false
): number {
  if (!agent.alive) return 0;
  const ageFactor =
    agent.ageYears < 14
      ? 0.1
      : agent.ageYears < 18
      ? 0.55
      : agent.ageYears <= 65
      ? 1.0 + Math.min(0.28, (agent.ageYears - 18) * 0.008)
      : Math.max(0.55, 1.25 - (agent.ageYears - 65) * 0.03);
  const reputation = Math.min(100, (agent.reputation ?? 18) * 0.35);
  const intelligence =
    ((agent.mentalDevelopment?.reasoning ?? 0.9) +
      (agent.mentalDevelopment?.learningRate ?? 0.9) +
      (agent.mentalDevelopment?.concentration ?? 0.9)) *
    14;
  const leadershipAbility =
    (agent.personality.sociability * 18 +
      (agent.personality.ambition ?? 0.55) * 16 +
      (agent.personality.generosity ?? 0.55) * 10 +
      agent.personality.diligence * 12);
  const skillsAvg =
    (agent.skills.building +
      agent.skills.foraging +
      agent.skills.woodcutting +
      agent.skills.mining +
      agent.skills.navigation +
      agent.skills.trading) /
    6;
  const experience = skillsAvg * 9 + Math.min(20, (agent.memory?.discoveriesCount ?? 0) * 1.8);
  // O(1) trust & relationship score: average affinity across up to 32 sampled/known peers (prevents O(N^2) at 25k-100k pop)
  let relSum = 0;
  let relCount = 0;
  if (clanMembers.length <= 32) {
    for (let i = 0; i < clanMembers.length; i++) {
      const peer = clanMembers[i];
      if (peer.id === agent.id || !peer.alive) continue;
      relSum += peer.relationships?.[agent.id]?.affinity ?? 0.5;
      relCount++;
    }
  } else {
    const relValues = Object.values(agent.relationships ?? {});
    const lim = Math.min(24, relValues.length);
    for (let i = 0; i < lim; i++) {
      relSum += relValues[i]?.affinity ?? 0.5;
      relCount++;
    }
    if (relCount === 0) {
      relSum = 0.5;
      relCount = 1;
    }
  }
  const trustAndRelationships = relCount > 0 ? relSum / relCount : 0.5;
  const socialStanding = trustAndRelationships * 24 + Math.min(16, agent.childrenIds.length * 3.5);
  const healthFactor = agent.health < 35 ? 0.65 : 1.0;
  const ambitionBonus = agent.personalAmbition?.kind === 'respected_leader' ? 10 : 0;
  const incumbentStability = isIncumbent ? 6 : 0;
  const raw = (reputation + intelligence + leadershipAbility + experience + socialStanding + ambitionBonus + incumbentStability) * ageFactor * healthFactor;
  return Number(Math.max(1, raw).toFixed(1));
}

export function deriveInitialClanPersonality(members: Inhabitant[], biome?: string, day = 1): ClanPersonalityProfile {
  const n = Math.max(1, members.length);
  const avg = (fn: (m: Inhabitant) => number) => members.reduce((s, m) => s + fn(m), 0) / n;
  const b = (biome ?? '').toLowerCase();
  const profile: ClanPersonalityProfile = {
    exploration: Number(Math.min(1, Math.max(0.15, avg((m) => m.personality.boldness * 0.6 + m.personality.curiosity * 0.4) + (b.includes('coast') || b.includes('plain') ? 0.08 : 0))).toFixed(2)),
    construction: Number(Math.min(1, Math.max(0.15, avg((m) => m.personality.diligence * 0.7 + m.personality.caution * 0.3) + (b.includes('highland') || b.includes('mountain') ? 0.1 : 0))).toFixed(2)),
    science: Number(Math.min(1, Math.max(0.15, avg((m) => m.personality.curiosity * 0.7 + (m.personality.inventiveness ?? 0.55) * 0.3))).toFixed(2)),
    agriculture: Number(Math.min(1, Math.max(0.15, avg((m) => (m.personality.patience ?? 0.55) * 0.6 + m.personality.diligence * 0.4) + (b.includes('valley') || b.includes('meadow') || b.includes('river') ? 0.1 : 0))).toFixed(2)),
    trade: Number(Math.min(1, Math.max(0.15, avg((m) => m.personality.sociability * 0.55 + (m.personality.ambition ?? 0.5) * 0.45))).toFixed(2)),
    defense: Number(Math.min(1, Math.max(0.15, avg((m) => m.personality.caution * 0.65 + m.personality.boldness * 0.35))).toFixed(2)),
    culture: Number(Math.min(1, Math.max(0.15, avg((m) => (m.personality.artisticInterest ?? 0.5) * 0.6 + m.personality.sociability * 0.4))).toFixed(2)),
    diplomacy: Number(Math.min(1, Math.max(0.15, avg((m) => m.personality.sociability * 0.6 + (m.personality.generosity ?? 0.55) * 0.4))).toFixed(2)),
    dominantTendency: 'construction',
    lastUpdatedDay: day,
  };
  profile.dominantTendency = getDominantTendency(profile);
  return profile;
}

function getDominantTendency(p: Omit<ClanPersonalityProfile, 'dominantTendency' | 'lastUpdatedDay'>): ClanPersonalityTendency {
  const keys: ClanPersonalityTendency[] = [
    'exploration', 'construction', 'science', 'agriculture', 'trade', 'defense', 'culture', 'diplomacy',
  ];
  let best: ClanPersonalityTendency = 'construction';
  let bestVal = -1;
  for (const k of keys) {
    if (p[k] > bestVal) {
      bestVal = p[k];
      best = k;
    }
  }
  return best;
}

export interface SurvivalPriorityWeights {
  food: number;
  water: number;
  shelter: number;
  sanitation: number;
  childcare: number;
  farming: number;
  exploration: number;
  trade: number;
}

export interface HouseholdSurvivalDiagnostic {
  householdId: string;
  householdName: string;
  clanId: string | null;
  livingMembers: number;
  dependentsCount: number;
  adultCaretakers: number;
  hasHome: boolean;
  spareBeds: number;
  foodUnits: number;
  avgHealth: number;
  avgHydration: number;
  riskLevel: 'healthy' | 'strained' | 'at_risk' | 'critical';
  issues: string[];
}

export interface ClanSurvivalDiagnostic {
  clanId: string;
  clanName: string;
  livingMembers: number;
  foodAdequacy: number; // 0..1
  potableWaterScore: number; // 0..1
  sanitationScore: number; // 0..1
  diseaseRisk: number; // 0..1
  shelterCoverage: number; // 0..1
  childcareCoverage: number; // 0..1
  farmHealthScore: number; // 0..1
  livestockCount: number;
  constructionSafetyScore: number; // 0..1
  contactedClansCount: number;
  isolated: boolean;
  lineageReport: ClanLineageResilienceReport;
  priorityWeights: SurvivalPriorityWeights;
  overallStatus: 'thriving' | 'stable' | 'strained' | 'critical' | 'extinct';
  alerts: string[];
}

export interface CivilizationSurvivalReport {
  day: number;
  totalLiving: number;
  totalClans: number;
  thrivingClans: number;
  strainedOrCriticalClans: number;
  extinctClans: number;
  clans: ClanSurvivalDiagnostic[];
  households: HouseholdSurvivalDiagnostic[];
}

export type SharedTownStage = 'proposed' | 'agreed' | 'surveying' | 'building' | 'active';
export type SharedTownDistrictStage =
  | 'outpost_square'
  | 'recurring_market'
  | 'commercial_district'
  | 'joint_civic_hub';

export interface SharedTownSiteEvaluation {
  x: number;
  y: number;
  z: number;
  avgTravelDistanceM: number;
  fairnessScore: number; // 0..1 (1 = equidistant midpoint)
  terrainScore: number; // 0..1
  waterProximityScore: number; // 0..1
  floodSafetyScore: number; // 0..1
  tradeConvenienceScore: number; // 0..1
  overallScore: number; // 0..1
  summary: string;
}

export interface SharedTownContribution {
  clanId: string;
  materialsContributed: number;
  laborHours: number;
  currencyContributed: number;
  foodContributed: number;
}

export interface SharedTownPublicWork {
  id: string;
  kind: 'market_square' | 'bridge' | 'shared_cistern' | 'market_hall' | 'road_hub' | 'meeting_hall';
  label: string;
  requiredMaterials: number;
  contributedMaterials: number;
  requiredLaborHours: number;
  completedLaborHours: number;
  completed: boolean;
  completedDay: number | null;
}

export interface SharedTownProposal {
  id: string;
  proposedName: string;
  proposerClanId: string;
  invitedClanIds: string[];
  votes: Record<string, 'pending' | 'approved' | 'rejected'>;
  site: SharedTownSiteEvaluation;
  proposedDay: number;
  status: 'pending' | 'approved' | 'rejected';
}

export interface SharedTown {
  id: string;
  name: string;
  participatingClanIds: string[];
  location: { x: number; y: number; z: number };
  siteEvaluation: SharedTownSiteEvaluation;
  stage: SharedTownStage;
  districtStage: SharedTownDistrictStage;
  foundedDay: number;
  contributions: Record<string, SharedTownContribution>;
  publicWorks: SharedTownPublicWork[];
  marketTradeVolume: number;
  recurringMarketDays: number;
  /** Strictly preserves clan sovereignty: shared neutral ground, never merges clans */
  preservesClanOwnership: true;
}

export interface InterClanAgreement {
  id: string;
  type: 'trade' | 'water_rights' | 'shared_town' | 'joint_infrastructure';
  clanIds: string[];
  title: string;
  terms: string;
  signedDay: number;
  active: boolean;
}

export interface DeathRecord {
  day: number;
  tick: number;
  agentId: string;
  agentName: string;
  ageYears: number;
  lifeStage: string;
  clanId: string | null;
  householdId: string | null;
  causeCategory: DeathCauseCategory;
  causeDetail: string;
  hungerAtDeath: number;
  hydrationAtDeath: number;
  healthAtDeath: number;
  availableClanFood: number;
  location: { x: number; y: number; z: number };
}

export interface PopulationHealthDashboard {
  totalLiving: number;
  totalDeceased: number;
  totalBirths: number;
  totalDeaths: number;
  netGrowth: number;
  activeHouseholds: number;
  activeClans: number;
  dependentsCount: number;
  activePregnancies: number;
  ageDistribution: {
    infants: number;
    children: number;
    adolescents: number;
    adults: number;
    elders: number;
  };
  deathCauseBreakdown: Record<DeathCauseCategory, number>;
  avgHealth: number;
  avgHydration: number;
  avgHunger: number;
  foodSecurityScore: number; // 0..100
  waterSecurityScore: number; // 0..100
  shelterSecurityScore: number; // 0..100
  clanBreakdown: Array<{
    clanId: string;
    clanName: string;
    living: number;
    births: number;
    deaths: number;
    foodStored: number;
    avgHealth: number;
    avgSizeMultiplier: number;
  }>;
  recentDeaths: DeathRecord[];
}

export function classifyDeathCauseCategory(cause: string): DeathCauseCategory {
  const c = cause.toLowerCase();
  if (c.includes('starv') || c.includes('malnutrit') || c.includes('hunger')) return 'starvation';
  if (c.includes('dehydrat') || c.includes('thirst')) return 'dehydration';
  if (c.includes('old age') || c.includes('natural')) return 'old_age';
  if (c.includes('expos') || c.includes('hypotherm') || c.includes('cold') || c.includes('heat')) return 'exposure';
  if (c.includes('ill') || c.includes('disease') || c.includes('fever') || c.includes('infect')) return 'illness';
  if (c.includes('predat') || c.includes('wolf') || c.includes('bear') || c.includes('animal')) return 'predation';
  if (c.includes('childbirth') || c.includes('labor')) return 'childbirth';
  if (c.includes('combat') || c.includes('battle')) return 'combat';
  if (c.includes('injur') || c.includes('fall') || c.includes('exhaust')) return 'injury';
  return 'other';
}

export interface SerializedSocietyState {
  households: Household[];
  clans: Clan[];
  sharedTowns?: SharedTown[];
  sharedTownProposals?: SharedTownProposal[];
  interClanAgreements?: InterClanAgreement[];
  deathRecords?: DeathRecord[];
  nextChildSeq: number;
  nextHouseholdSeq: number;
  nextClanSeq: number;
  nextSharedTownSeq?: number;
  nextProposalSeq?: number;
  nextAgreementSeq?: number;
  totalBirths: number;
  totalDeaths: number;
  rngState: number;
}

const FEMALE_GIVEN_NAMES = [
  'Clara', 'Maren', 'Sora', 'Linnea', 'Amina', 'Tessa', 'Freya', 'Yuna',
  'Nora', 'Kira', 'Sylvie', 'Rhea', 'Naomi', 'Elena', 'Mira', 'Anika',
  'Iona', 'Bryn', 'Esme', 'Lia', 'Zara', 'Alva', 'Talia', 'Vesper',
];

const MALE_GIVEN_NAMES = [
  'Rowan', 'Caleb', 'Soren', 'Idris', 'Kieran', 'Ren', 'Callum', 'Orin',
  'Julian', 'Dante', 'Alden', 'Leif', 'Taro', 'Gideon', 'Emil', 'Milo',
  'Cyrus', 'Torin', 'Bram', 'Nolan', 'Henrik', 'Kael', 'Oskar', 'Aris',
];

const CLAN_PREFIXES = [
  'Verdant', 'Hearth', 'River', 'Ironwood', 'Suncrest', 'Stonebrook',
  'Alder', 'Highmeadow', 'Amber', 'Clearwater', 'Oakhaven', 'Ridge',
];

const CLAN_SUFFIXES = [
  'Kin', 'Hearth', 'Vale', 'Circle', 'Line', 'Guild', 'Hold', 'Folk',
];

const CLAN_PALETTES: Array<[string, string, ClanEmblemId]> = [
  ['#3c8c64', '#d9b56c', 'oak'],
  ['#4473a6', '#e0c78b', 'river'],
  ['#b5653d', '#ecd4a4', 'hearth'],
  ['#7e588a', '#dfd0b8', 'star'],
  ['#6a8a3d', '#d6b669', 'wheat'],
  ['#566b78', '#d49a5a', 'peak'],
  ['#a34e57', '#e8cfa6', 'sun'],
  ['#73634a', '#c9a66b', 'anvil'],
];

const SKIN_STOPS = ['#f0d3be', '#e3bfa4', '#d2a282', '#b5805d', '#915f40', '#6d442d'];
const HAIR_STOPS = ['#c9a466', '#8c6239', '#563925', '#34251c', '#1e1c20'];
const TUNIC_PALETTE = [
  '#3e7355', '#3b5978', '#b98332', '#9d513b', '#6c4969', '#56693d',
  '#4c6d73', '#8c5a46', '#617a49', '#585378', '#a37543', '#496e5e',
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function pickStopColor(stops: string[], index01: number): string {
  const idx = clamp(Math.round(index01 * (stops.length - 1)), 0, stops.length - 1);
  return stops[idx];
}

function extractSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : fullName;
}

export function areCloseRelatives(a: Inhabitant, b: Inhabitant): boolean {
  if (a.id === b.id) return true;
  if (a.motherId && (a.motherId === b.id || a.motherId === b.motherId)) return true;
  if (a.fatherId && (a.fatherId === b.id || a.fatherId === b.fatherId)) return true;
  if (b.motherId === a.id || b.fatherId === a.id) return true;
  if (a.childrenIds.includes(b.id) || b.childrenIds.includes(a.id)) return true;
  return false;
}

export class SocietySystem {
  public households: Household[] = [];
  public clans: Clan[] = [];
  public sharedTowns: SharedTown[] = [];
  public sharedTownProposals: SharedTownProposal[] = [];
  public interClanAgreements: InterClanAgreement[] = [];
  public deathRecords: DeathRecord[] = [];
  public totalBirths = 0;
  public totalDeaths = 0;

  private nextChildSeq = 1;
  private nextHouseholdSeq = 1;
  private nextClanSeq = 1;
  private nextSharedTownSeq = 1;
  private nextProposalSeq = 1;
  private nextAgreementSeq = 1;
  private rngState: number;
  private prng: () => number;
  private householdById = new Map<string, Household>();
  private clanById = new Map<string, Clan>();

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_society');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  private randSigned(): number {
    return (this.rand() + this.rand() - 1); // triangular -1..1 for natural variation
  }

  /**
   * Initializes individual starter households for unassigned founders so economic accounting
   * starts cleanly (used for legacy single-valley saves).
   */
  public initializeForFounders(inhabitants: Inhabitant[], day: number, history: HistoryLog): void {
    for (const agent of inhabitants) {
      if (!agent.householdId && agent.alive && agent.ageYears >= 16) {
        const hh = this.createHousehold([agent], day, history, false);
        agent.householdId = hh.id;
      }
    }
  }

  /**
   * Initializes the 6 geographically separated founding clans.
   * Standard new-world setup: 4 unrelated age-18 founders per clan (2 females + 2 males, 24 total)
   * with NO preassigned couples, mates, or pregnancies, zero close-kin ties, and zero cross-clan awareness.
   * Also supports legacy 2-founder pair objects cleanly for backward compatibility.
   */
  public initializeSixFoundingClans(
    clanGroups: Array<{
      region: { id: string; name: string; biome: string; x: number; z: number; description: string };
      clanName: string;
      emblem: ClanEmblemId;
      primaryHex: string;
      secondaryHex: string;
      founders?: Inhabitant[];
      female?: Inhabitant;
      male?: Inhabitant;
    }>,
    day: number,
    history: HistoryLog
  ): Clan[] {
    const created: Clan[] = [];

    for (const group of clanGroups) {
      const { region } = group;
      const members: Inhabitant[] =
        group.founders && group.founders.length > 0
          ? [...group.founders]
          : [group.female, group.male].filter((m): m is Inhabitant => Boolean(m));
      if (members.length === 0) continue;

      // IMPORTANT: New 4-founder clans NEVER preassign couples, mates, or pregnancies.
      // Only legacy 2-founder callers without a `founders` array keep legacy pair behavior.
      if (!group.founders && group.female && group.male) {
        group.female.partnerId = group.male.id;
        group.male.partnerId = group.female.id;
      } else {
        for (const m of members) {
          m.partnerId = null;
          m.pregnancy = null;
        }
      }

      // Determine provisional clan coordinator & ambition strictly from the founders' real traits
      let leader = members[0];
      let bestLeaderScore = -1;
      let sumCuriosity = 0;
      let sumDiligence = 0;
      let sumCaution = 0;
      for (const m of members) {
        const score = m.personality.sociability + m.personality.diligence;
        if (score > bestLeaderScore) {
          bestLeaderScore = score;
          leader = m;
        }
        sumCuriosity += m.personality.curiosity;
        sumDiligence += m.personality.diligence;
        sumCaution += m.personality.caution;
      }
      const avgCuriosity = sumCuriosity / members.length;
      const avgDiligence = sumDiligence / members.length;
      const avgCaution = sumCaution / members.length;
      const ambition: ClanAmbition =
        avgCuriosity > 0.75
          ? 'knowledge'
          : avgCaution > 0.72
          ? 'security'
          : avgDiligence > 0.76
          ? 'prosperity'
          : 'growth';

      const founderNames = members.map((m) => m.name).join(', ');
      const clanId = `clan_${this.nextClanSeq++}`;
      // Natural founding leadership selection based on standing rather than arbitrary index
      const rankedFounders = [...members]
        .map((m) => ({ m, score: computeLeadershipStanding(m, members, false) }))
        .sort((a, b) => b.score - a.score);
      const naturalLeader = rankedFounders[0]?.m ?? leader;
      const leaderStanding = rankedFounders[0]?.score ?? 50;
      const personality = deriveInitialClanPersonality(members, region.biome, day);

      const clan: Clan = {
        id: clanId,
        name: group.clanName,
        emblem: group.emblem,
        primaryHex: group.primaryHex,
        secondaryHex: group.secondaryHex,
        foundedDay: day,
        originStory: `Founded on Day ${day} in ${region.name} by ${members.length} independent founders: ${founderNames}.`,
        regionName: region.name,
        biome: region.biome,
        foundingLineageIds: members.map((m) => m.id),
        leaderId: naturalLeader.id,
        leaderName: naturalLeader.name,
        leadershipScore: leaderStanding,
        leadershipSinceDay: day,
        leadershipHistory: [
          {
            day,
            previousLeaderId: null,
            previousLeaderName: null,
            newLeaderId: naturalLeader.id,
            newLeaderName: naturalLeader.name,
            reason: 'founding',
            standingScore: leaderStanding,
          },
        ],
        personality,
        householdIds: [],
        memberIds: members.map((m) => m.id),
        ambition,
        territoryCenter: { x: region.x, z: region.z },
        territoryRadius: 14,
        // STRICT ISOLATION: Clans start unaware of any other clan until physical First Contact
        discoveredClanIds: [],
        relations: {},
        carePackagesReceived: 0,
      };

      for (const m of members) {
        m.clanId = clanId;
      }
      this.clans.push(clan);

      // Create the shared founding settlement household for the initial clan cohort.
      // As founders organically bond and partner later, they branch into independent family households.
      const hh = this.createHousehold(members, day, history, false, 0);
      hh.name = members.length === 2
        ? `${extractSurname(members[0].name)}-${extractSurname(members[1].name)} Family`
        : `${group.clanName} Founding Lodge`;
      hh.clanId = clanId;
      if (!clan.householdIds.includes(hh.id)) {
        clan.householdIds.push(hh.id);
      }

      history.record({
        tick: 0,
        day,
        category: 'clan',
        title: `${clan.name} Founded in ${region.name}`,
        description: `${founderNames} established ${clan.name} in ${region.name} (${region.description}).`,
        involvedAgentIds: members.map((m) => m.id),
        householdId: hh.id,
        clanId: clan.id,
        location: { x: Math.round(region.x), y: Math.round(leader.y), z: Math.round(region.z) },
        landmark: true,
      });

      created.push(clan);
    }

    return created;
  }

  public getHousehold(id: string | null): Household | undefined {
    if (!id) return undefined;
    if (this.householdById.size !== this.households.length) {
      this.householdById.clear();
      for (let i = 0; i < this.households.length; i++) {
        const h = this.households[i];
        this.householdById.set(h.id, h);
      }
    }
    let found = this.householdById.get(id);
    if (!found && this.households.length > 0) {
      for (let i = 0; i < this.households.length; i++) {
        const h = this.households[i];
        this.householdById.set(h.id, h);
        if (h.id === id) found = h;
      }
    }
    return found;
  }

  public getClan(id: string | null): Clan | undefined {
    if (!id) return undefined;
    if (this.clanById.size !== this.clans.length) {
      this.clanById.clear();
      for (let i = 0; i < this.clans.length; i++) {
        const c = this.clans[i];
        this.clanById.set(c.id, c);
      }
    }
    let found = this.clanById.get(id);
    if (!found && this.clans.length > 0) {
      for (let i = 0; i < this.clans.length; i++) {
        const c = this.clans[i];
        this.clanById.set(c.id, c);
        if (c.id === id) found = c;
      }
    }
    return found;
  }

  public createHousehold(
    members: Inhabitant[],
    day: number,
    history: HistoryLog,
    logEvent = true,
    tick = 0
  ): Household {
    const head = members[0] ?? null;
    const surname = head ? extractSurname(head.name) : `Home ${this.nextHouseholdSeq}`;
    // Avoid duplicate household names
    const baseName = `${surname} Household`;
    const dupCount = this.households.filter((h) => h.name.startsWith(baseName)).length;
    const name = dupCount > 0 ? `${baseName} ${dupCount + 1}` : baseName;

    const hh: Household = {
      id: `hh_${this.nextHouseholdSeq++}`,
      name,
      founderIds: members.map((m) => m.id),
      memberIds: members.map((m) => m.id),
      headId: head?.id ?? null,
      clanId: head?.clanId ?? null,
      formedDay: day,
      treasury: 0,
      inventory: createInventory(180),
      homePropertyId: null,
      ownedPropertyIds: [],
      incomeTotal: 0,
      expenseTotal: 0,
      recentIncome: 0,
      recentExpense: 0,
      initialWealthClass: null,
    };

    for (const m of members) {
      // Remove from previous household cleanly
      if (m.householdId && m.householdId !== hh.id) {
        this.removeMemberFromHousehold(m.id, m.householdId);
      }
      m.householdId = hh.id;
      // Contribute 50% of personal pocket Marks into shared household treasury (atomic, conserved)
      if (m.wallet >= 4) {
        const contrib = Math.floor(m.wallet * 0.5);
        m.wallet = Number((m.wallet - contrib).toFixed(2));
        hh.treasury = Number((hh.treasury + contrib).toFixed(2));
      }
    }

    this.households.push(hh);

    if (hh.clanId) {
      const clan = this.getClan(hh.clanId);
      if (clan && !clan.householdIds.includes(hh.id)) {
        clan.householdIds.push(hh.id);
      }
    }

    if (logEvent && head) {
      history.record({
        tick,
        day,
        category: 'family',
        title: `${hh.name} Established`,
        description: `${members.map((m) => m.name).join(' and ')} formed the ${hh.name}.`,
        involvedAgentIds: members.map((m) => m.id),
        householdId: hh.id,
        clanId: hh.clanId ?? undefined,
        location: { x: Math.round(head.x), y: Math.round(head.y), z: Math.round(head.z) },
      });
    }

    return hh;
  }

  public removeMemberFromHousehold(agentId: string, householdId: string): void {
    const hh = this.getHousehold(householdId);
    if (!hh) return;
    hh.memberIds = hh.memberIds.filter((id) => id !== agentId);
    if (hh.headId === agentId) {
      hh.headId = hh.memberIds[0] ?? null;
    }
  }

  /**
   * Advances biological aging, life-stage growth, natural mortality, partnership formation,
   * pregnancy, childbirth, inheritance, and natural clan emergence.
   * Called periodically (e.g., every simulated hour / 0.25 day).
   */
  public stepSociety(params: {
    inhabitants: Inhabitant[];
    dayFloat: number;
    dayCount: number;
    tick: number;
    dtDays: number;
    history: HistoryLog;
    getGroundY: (x: number, z: number) => number;
    getHouseholdHousingScore: (hhId: string) => { hasHome: boolean; spareCapacity: number };
    getTotalWorldFood: () => number;
    carryingCapacity?: number;
    onDeathTransferProperties: (deceased: Inhabitant, heirHouseholdId: string | null) => void;
    onBirthSpawned?: (child: Inhabitant) => void;
    spatialIndex?: { queryNearbyAgents: (x: number, z: number, radius: number, excludeId?: string, maxResults?: number) => Inhabitant[] };
    agentById?: Map<string, Inhabitant>;
    biologicalConfig?: BiologicalDevelopmentConfig;
    withdrawClanFood?: (clanId: string) => MaterialId | null;
    getClanFoodCount?: (clanId: string) => number;
  }): void {
    const {
      inhabitants,
      dayCount,
      tick,
      dtDays,
      history,
      getGroundY,
      getHouseholdHousingScore,
      getTotalWorldFood,
      carryingCapacity,
      onDeathTransferProperties,
      onBirthSpawned,
      spatialIndex,
      biologicalConfig,
      withdrawClanFood,
      getClanFoodCount,
    } = params;

    const activeBioConfig: BiologicalDevelopmentConfig = biologicalConfig ?? DEFAULT_BIOLOGICAL_CONFIG;

    const agentById = params.agentById ?? new Map<string, Inhabitant>();
    const living: Inhabitant[] = [];
    const livingAdults: Inhabitant[] = [];
    const livingByClan = new Map<string, Inhabitant[]>();
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!params.agentById) agentById.set(a.id, a);
      if (a.alive) {
        living.push(a);
        if (a.lifeStage === 'adult' || a.lifeStage === 'elder') {
          livingAdults.push(a);
        }
        if (a.clanId) {
          let list = livingByClan.get(a.clanId);
          if (!list) {
            list = [];
            livingByClan.set(a.clanId, list);
          }
          list.push(a);
        }
      }
    }

    // 1. Aging, developmental growth, cooperative dependent care, pregnancy progress, & natural mortality
    for (const agent of living) {
      const prevStage = agent.lifeStage;
      const ageDeltaYears = dtDays / MEAN_GREGORIAN_YEAR_DAYS;
      agent.ageYears = Number((agent.ageYears + ageDeltaYears).toFixed(3));
      agent.lifeStage = computeLifeStage(agent.ageYears);

      // Cooperative household & clan nourishment for dependents (infants/children) & pregnant mothers
      // so vulnerable dependents never starve while family or clan stores hold real food.
      const isDependentOrPregnant =
        agent.lifeStage === 'infant' ||
        agent.lifeStage === 'child' ||
        Boolean(agent.pregnancy);
      if (isDependentOrPregnant) {
        if (agent.hunger > 46) {
          const hh = this.getHousehold(agent.householdId);
          let fed = false;
          if (hh && getTotalEdibleCount(hh.inventory) > 0) {
            const edible = findFirstEdible(hh.inventory);
            if (edible && removeItemFromInventory(hh.inventory, edible.materialId, 1) > 0) {
              addItemToInventory(agent.inventory, edible.materialId, 1, 0.95);
              fed = consumeFoodFromInventory(agent, edible.materialId);
            }
          }
          if (!fed && agent.clanId && withdrawClanFood) {
            const mat = withdrawClanFood(agent.clanId);
            if (mat !== null) {
              addItemToInventory(agent.inventory, mat, 1, 0.95);
              fed = consumeFoodFromInventory(agent, mat);
            }
          }
        }
        if (agent.hydration < 58) {
          agent.hydration = Math.min(100, agent.hydration + 32);
        }
      }

      // Physical maturation from infant -> child -> adolescent -> adult
      // plus sustained biological development (1.0x..5.0x) and decoupled mental development
      this.updateDevelopmentalBody(agent, dtDays, activeBioConfig, dayCount);

      // Life-stage transition milestones
      if (prevStage !== agent.lifeStage) {
        if (agent.lifeStage === 'adult') {
          agent.economicRole = agent.personality.diligence > 0.72 ? 'builder' : 'forager';
          history.record({
            tick,
            day: dayCount,
            category: 'family',
            title: `${agent.name} Reached Adulthood`,
            description: `${agent.name} matured into adulthood at age ${Math.floor(agent.ageYears)}.`,
            involvedAgentIds: [agent.id],
            householdId: agent.householdId ?? undefined,
            clanId: agent.clanId ?? undefined,
          });
        } else if (agent.lifeStage === 'elder') {
          history.record({
            tick,
            day: dayCount,
            category: 'family',
            title: `${agent.name} Entered Elder Years`,
            description: `${agent.name} became an elder of the community at age ${Math.floor(agent.ageYears)}.`,
            involvedAgentIds: [agent.id],
            householdId: agent.householdId ?? undefined,
            clanId: agent.clanId ?? undefined,
          });
        }
      }

      // Advance pregnancy & childbirth
      if (agent.pregnancy) {
        agent.pregnancy.progress = clamp(
          agent.pregnancy.progress + dtDays / GESTATION_DAYS,
          0,
          1.1
        );
        if (agent.pregnancy.progress >= 1.0) {
          const father = agent.pregnancy.fatherId ? (agentById.get(agent.pregnancy.fatherId) ?? null) : null;
          const child = this.deliverChild(agent, father, dayCount, tick, history, getGroundY, inhabitants);
          inhabitants.push(child);
          agentById.set(child.id, child);
          onBirthSpawned?.(child);
        }
      }

      // Natural mortality curve past expected lifespan (year-invariant across 360-day canonical calendar)
      if (agent.ageYears >= agent.expectedLifespanYears - 4) {
        const overYears = Math.max(0, agent.ageYears - (agent.expectedLifespanYears - 4));
        const annualRisk = 0.112 + Math.pow(overYears / 10, 2.2) * 2.24 * (1.2 - agent.health / 160);
        if (this.rand() < annualRisk * ageDeltaYears) {
          this.handleInhabitantDeath(
            agent,
            'Old age',
            dayCount,
            tick,
            inhabitants,
            history,
            onDeathTransferProperties,
            agentById,
            {
              causeCategory: 'old_age',
              availableClanFood: agent.clanId && getClanFoodCount ? getClanFoodCount(agent.clanId) : 0,
            }
          );
        }
      }
    }

    // Handle any deaths that occurred from starvation/dehydration/fall damage during physiology ticks
    for (let i = 0; i < inhabitants.length; i++) {
      const agent = inhabitants[i];
      if (!agent.alive && agent.deathDay === null) {
        const cause =
          agent.deathCause ??
          (agent.hydration <= 5
            ? 'Dehydration'
            : agent.hunger >= 90
            ? 'Starvation'
            : 'Injury and exhaustion');
        this.handleInhabitantDeath(
          agent,
          cause,
          dayCount,
          tick,
          inhabitants,
          history,
          onDeathTransferProperties,
          agentById,
          {
            causeCategory: agent.deathCauseCategory ?? classifyDeathCauseCategory(cause),
            availableClanFood: agent.clanId && getClanFoodCount ? getClanFoodCount(agent.clanId) : 0,
          }
        );
      }
    }

    // 2. Social bonding, partnership formation & household unification (O(N) spatial-indexed, bounded peers)
    // Build lightweight fallback grid only if spatialIndex is not provided
    let fallbackGrid: Map<string, Inhabitant[]> | null = null;
    if (!spatialIndex && livingAdults.length > 24) {
      fallbackGrid = new Map();
      for (let i = 0; i < livingAdults.length; i++) {
        const a = livingAdults[i];
        const key = `${Math.floor(a.x / 16)},${Math.floor(a.z / 16)}`;
        let bkt = fallbackGrid.get(key);
        if (!bkt) {
          bkt = [];
          fallbackGrid.set(key, bkt);
        }
        bkt.push(a);
      }
    }

    // At large populations, stride social bonding smoothly across macro cycles while scaling dtDays proportionally
    const socialStride =
      livingAdults.length > 8000 ? 16 : livingAdults.length > 2000 ? 8 : livingAdults.length > 500 ? 3 : 1;
    const socialOffset = Math.floor(tick / 40) % socialStride;
    const effSocialDtDays = dtDays * socialStride;
    const MAX_SOCIAL_PEERS = 6;

    for (let i = socialOffset; i < livingAdults.length; i += socialStride) {
      const a = livingAdults[i];
      if (!a.alive) continue;

      let candidates: Inhabitant[];
      if (spatialIndex) {
        candidates = spatialIndex.queryNearbyAgents(a.x, a.z, 14, a.id, MAX_SOCIAL_PEERS * 2);
      } else if (fallbackGrid) {
        candidates = [];
        const cx = Math.floor(a.x / 16);
        const cz = Math.floor(a.z / 16);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bkt = fallbackGrid.get(`${cx + dx},${cz + dz}`);
            if (!bkt) continue;
            for (let k = 0; k < bkt.length; k++) {
              const cand = bkt[k];
              if (cand.id !== a.id) candidates.push(cand);
              if (candidates.length >= MAX_SOCIAL_PEERS * 2) break;
            }
          }
        }
      } else {
        candidates = livingAdults;
      }

      let processedPeers = 0;
      for (let j = 0; j < candidates.length && processedPeers < MAX_SOCIAL_PEERS; j++) {
        const b = candidates[j];
        if (!b.alive || b.id <= a.id) continue;
        if (b.lifeStage !== 'adult' && b.lifeStage !== 'elder') continue;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        if (dx * dx + dz * dz >= 196) continue; // 14m^2
        processedPeers++;

        const relAB = a.relationships[b.id] ?? { affinity: 0.48, sharedDiscoveries: 0 };
        const relBA = b.relationships[a.id] ?? { affinity: 0.48, sharedDiscoveries: 0 };
        const compat =
          1 -
          Math.abs(a.personality.sociability - b.personality.sociability) * 0.4 -
          Math.abs(a.personality.caution - b.personality.caution) * 0.3;
        const clanLivingCount = a.clanId ? (livingByClan.get(a.clanId)?.length ?? 0) : 0;
        const earlyClanCohesion =
          a.clanId && a.clanId === b.clanId && clanLivingCount <= 10 && clanLivingCount >= 2 ? 1.35 : 1.0;
        const dtSocialYearEquiv = (effSocialDtDays / MEAN_GREGORIAN_YEAR_DAYS) * 28;
        const bondGain =
          0.045 *
          compat *
          earlyClanCohesion *
          dtSocialYearEquiv *
          (0.6 + (a.personality.sociability + b.personality.sociability) * 0.4);
        relAB.affinity = Number(clamp(relAB.affinity + bondGain, 0, 1).toFixed(3));
        relBA.affinity = Number(clamp(relBA.affinity + bondGain, 0, 1).toFixed(3));
        a.relationships[b.id] = relAB;
        b.relationships[a.id] = relBA;

        if (
          !a.partnerId &&
          !b.partnerId &&
          a.sex !== b.sex &&
          a.ageYears >= 17 &&
          b.ageYears >= 17 &&
          a.ageYears <= 52 &&
          b.ageYears <= 52 &&
          !areCloseRelatives(a, b) &&
          relAB.affinity >= 0.66 &&
          relBA.affinity >= 0.66
        ) {
          // Non-coercive early-clan family stability encouragement (still requires genuine affinity,
          // unrelated partners, and eligible age — never forces pairings).
          const partnerChance = 0.38 * earlyClanCohesion * dtSocialYearEquiv;
          if (this.rand() < partnerChance) {
            this.formPartnership(a, b, dayCount, tick, history);
          }
        }
      }
    }

    // 3. Family planning & conception (governed by dynamic carrying capacity, food, housing, and technical ceiling)
    const livingCount = living.length;
    const worldFood = getTotalWorldFood();
    const effectiveCap = Math.min(
      HARD_POPULATION_SAFETY_CEILING,
      Math.max(18, Math.round(carryingCapacity ?? POPULATION_SOFT_BUDGET))
    );
    const dtYearEquiv = (dtDays / MEAN_GREGORIAN_YEAR_DAYS) * 28;
    if (livingCount < effectiveCap && worldFood >= Math.max(4, livingCount * 0.65)) {
      const crowdingFactor = Math.max(0.08, 1 - Math.pow(livingCount / Math.max(12, effectiveCap), 2));
      for (let i = 0; i < livingAdults.length; i++) {
        const mother = livingAdults[i];
        if (
          !mother.alive ||
          mother.sex !== 'female' ||
          mother.pregnancy ||
          !mother.partnerId ||
          mother.ageYears < 18 ||
          mother.ageYears > 46 ||
          (mother.lastBirthDay > 0 && dayCount - mother.lastBirthDay < 300)
        ) {
          continue;
        }
        const father = agentById.get(mother.partnerId);
        if (!father || !father.alive) continue;

        if (mother.health < 65 || mother.hunger > 65 || mother.hydration < 40) continue;
        if (father.health < 55) continue;

        const hh = this.getHousehold(mother.householdId);
        const housing = hh ? getHouseholdHousingScore(hh.id) : { hasHome: false, spareCapacity: 0 };
        const hhFood = hh ? getTotalEdibleCount(hh.inventory) : 0;
        const rel = mother.relationships[father.id]?.affinity ?? 0.5;

        let livingKids = 0;
        for (let k = 0; k < mother.childrenIds.length; k++) {
          if (agentById.get(mother.childrenIds[k])?.alive) livingKids++;
        }
        const maxDesiredKids = housing.hasHome ? 4 : 2;
        if (livingKids >= maxDesiredKids) continue;

        const stabilityBonus =
          (housing.hasHome ? 1.55 : 0.75) *
          (housing.spareCapacity > 0 ? 1.25 : 0.7) *
          (hhFood > 2 || worldFood > livingCount * 1.5 ? 1.2 : 0.55);

        // Non-coercive early-clan lineage stability factor when a small founding clan is well-fed & healthy.
        // Never bypasses health, nutrition, shelter, or fertility requirements.
        const clanPop = mother.clanId ? (livingByClan.get(mother.clanId)?.length ?? 0) : 0;
        const earlyClanLineageCareBonus =
          clanPop > 0 && clanPop <= 10 && mother.health >= 74 && mother.hunger <= 45 ? 1.25 : 1.0;

        const conceptionProb =
          0.14 *
          mother.genetics.fertility *
          father.genetics.fertility *
          rel *
          stabilityBonus *
          earlyClanLineageCareBonus *
          crowdingFactor *
          dtYearEquiv;

        if (this.rand() < conceptionProb) {
          mother.pregnancy = {
            fatherId: father.id,
            conceivedDay: dayCount,
            dueDay: Math.ceil(dayCount + GESTATION_DAYS),
            progress: 0.02,
          };
          history.record({
            tick,
            day: dayCount,
            category: 'family',
            title: `${mother.name} Expecting a Child`,
            description: `${mother.name} and ${father.name} are expecting a child in the ${hh?.name ?? 'settlement'}.`,
            involvedAgentIds: [mother.id, father.id],
            householdId: hh?.id,
            clanId: mother.clanId ?? undefined,
          });
        }
      }
    }

    // 4. Organic Inter-Clan First Contact, Natural Clan Emergence & Territory/Leadership Updates
    this.evaluateInterClanDiscovery(living, dayCount, tick, history, spatialIndex);
    this.evaluateClanEmergence(inhabitants, dayCount, tick, history, agentById);
    this.updateClanTerritoriesAndLeadership(dayCount, tick, history, agentById, livingByClan);
  }

  /**
   * Organic First Contact: when living members of two previously unaware clans
   * physically encounter each other (<= 22m) through exploration or migration,
   * both clans discover one another, establish neutral diplomatic awareness,
   * and record a landmark First Contact event in world history.
   * Uses O(N) spatial queries + early exit when all clans already know one another.
   */
  public evaluateInterClanDiscovery(
    livingAgents: Inhabitant[],
    day: number,
    tick: number,
    history: HistoryLog,
    _spatialIndex?: { queryNearbyAgents: (x: number, z: number, radius: number, excludeId?: string, maxResults?: number) => Inhabitant[] }
  ): void {
    if (this.clans.length < 2) return;
    // Early-exit O(C) check: if all clans already discovered every other clan, skip entirely!
    let undiscoveredPairsExist = false;
    const totalClans = this.clans.length;
    for (let i = 0; i < totalClans; i++) {
      const disc = this.clans[i].discoveredClanIds;
      if (!Array.isArray(disc) || disc.length < totalClans - 1) {
        undiscoveredPairsExist = true;
        break;
      }
    }
    if (!undiscoveredPairsExist) return;

    const FIRST_CONTACT_RADIUS = 22;
    const FIRST_CONTACT_SQ = FIRST_CONTACT_RADIUS * FIRST_CONTACT_RADIUS;
    const CELL = 24;
    const packKey = (cx: number, cz: number) => ((cx + 32768) * 65536) + (cz + 32768);

    // Single O(N) pass: bucket living clan members by 24m cell and track which clans occupy each cell.
    // Only cells whose 3x3 neighborhood contains >= 2 distinct clans ever need pairwise distance checks!
    const cellClanTag = new Map<number, string>(); // clanId if homogeneous, '*' if mixed
    const cellRepresentatives = new Map<number, Inhabitant[]>();
    const occupiedCells: Array<{ cx: number; cz: number; key: number }> = [];

    for (let i = 0; i < livingAgents.length; i++) {
      const a = livingAgents[i];
      if (!a.alive || !a.clanId) continue;
      const cx = Math.floor(a.x / CELL);
      const cz = Math.floor(a.z / CELL);
      const key = packKey(cx, cz);
      const existingTag = cellClanTag.get(key);
      if (existingTag === undefined) {
        cellClanTag.set(key, a.clanId);
        cellRepresentatives.set(key, [a]);
        occupiedCells.push({ cx, cz, key });
      } else {
        if (existingTag !== '*' && existingTag !== a.clanId) {
          cellClanTag.set(key, '*');
        }
        const bucket = cellRepresentatives.get(key)!;
        // Keep up to 16 representatives per cell across clans (always keep first member of any new clan)
        if (bucket.length < 16 || existingTag !== a.clanId) {
          bucket.push(a);
        }
      }
    }

    for (let ci = 0; ci < occupiedCells.length; ci++) {
      const { cx, cz, key } = occupiedCells[ci];
      const tagA = cellClanTag.get(key)!;
      let hasForeignNeighbor = tagA === '*';
      if (!hasForeignNeighbor) {
        for (let dx = -1; dx <= 1 && !hasForeignNeighbor; dx++) {
          for (let dz = -1; dz <= 1 && !hasForeignNeighbor; dz++) {
            if (dx === 0 && dz === 0) continue;
            const nTag = cellClanTag.get(packKey(cx + dx, cz + dz));
            if (nTag !== undefined && nTag !== tagA) {
              hasForeignNeighbor = true;
            }
          }
        }
      }
      if (!hasForeignNeighbor) continue;

      const listA = cellRepresentatives.get(key)!;
      for (let i = 0; i < listA.length; i++) {
        const a = listA[i];
        if (!a.alive || !a.clanId) continue;
        const clanA = this.getClan(a.clanId);
        if (!clanA) continue;
        if (!Array.isArray(clanA.discoveredClanIds)) clanA.discoveredClanIds = [];
        if (clanA.discoveredClanIds.length >= totalClans - 1) continue;

        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const listB = cellRepresentatives.get(packKey(cx + dx, cz + dz));
            if (!listB) continue;
            for (let j = 0; j < listB.length; j++) {
              const b = listB[j];
              if (!b.alive || !b.clanId || a.clanId === b.clanId) continue;
              const ddx = a.x - b.x;
              const ddz = a.z - b.z;
              const isExplorer =
                (a.skills?.navigation ?? 1) >= 1.5 ||
                (b.skills?.navigation ?? 1) >= 1.5 ||
                a.personality.curiosity >= 0.65 ||
                b.personality.curiosity >= 0.65;
              const contactSq = isExplorer ? FIRST_CONTACT_SQ * 1.85 : FIRST_CONTACT_SQ;
              if (ddx * ddx + ddz * ddz > contactSq) continue;

              const clanB = this.getClan(b.clanId);
              if (!clanB) continue;
              if (!Array.isArray(clanB.discoveredClanIds)) clanB.discoveredClanIds = [];
              if (clanA.discoveredClanIds.includes(clanB.id)) continue;

              clanA.discoveredClanIds.push(clanB.id);
              if (!clanB.discoveredClanIds.includes(clanA.id)) {
                clanB.discoveredClanIds.push(clanA.id);
              }

              if (!clanA.relations[clanB.id]) {
                clanA.relations[clanB.id] = { affinity: 0.15, status: 'neutral', tradeCount: 0 };
              }
              if (!clanB.relations[clanA.id]) {
                clanB.relations[clanA.id] = { affinity: 0.15, status: 'neutral', tradeCount: 0 };
              }

              if (!a.relationships[b.id]) {
                a.relationships[b.id] = { affinity: 0.45, sharedDiscoveries: 1 };
              }
              if (!b.relationships[a.id]) {
                b.relationships[a.id] = { affinity: 0.45, sharedDiscoveries: 1 };
              }

              history.record({
                tick,
                day,
                category: 'clan',
                title: `First Contact: ${clanA.name} & ${clanB.name}`,
                description: `${a.name} (${clanA.name}) encountered ${b.name} (${clanB.name}) in the wilderness, bringing the two clans into awareness of one another.`,
                involvedAgentIds: [a.id, b.id],
                clanId: clanA.id,
                location: {
                  x: Math.round((a.x + b.x) * 0.5),
                  y: Math.round((a.y + b.y) * 0.5),
                  z: Math.round((a.z + b.z) * 0.5),
                },
                landmark: true,
              });
            }
          }
        }
      }
    }
  }

  private updateDevelopmentalBody(
    agent: Inhabitant,
    dtDays: number,
    bioConfig: BiologicalDevelopmentConfig = DEFAULT_BIOLOGICAL_CONFIG,
    dayCount = 1
  ): void {
    const g = agent.genetics;
    if (!agent.biologicalDevelopment) {
      agent.biologicalDevelopment = createBaselineBiologicalDevelopment(
        g.staturePotentialM,
        0.45
      );
    }
    if (!agent.mentalDevelopment) {
      agent.mentalDevelopment = createInitialMentalDevelopment(
        agent.personality.curiosity,
        agent.personality.diligence,
        agent.personality.caution
      );
    }

    // Advance gradual biological size development & decoupled mental development
    stepBiologicalDevelopment({
      bio: agent.biologicalDevelopment,
      mental: agent.mentalDevelopment,
      ageYears: agent.ageYears,
      lifeStage: agent.lifeStage,
      baseHeightM: g.staturePotentialM,
      sizeDevelopmentPotential: g.sizeDevelopmentPotential ?? 1.25,
      cognitivePotential: g.cognitivePotential ?? 1.0,
      hunger: agent.hunger,
      hydration: agent.hydration,
      health: agent.health,
      energy: agent.energy,
      nutrition: agent.nutrition,
      isPhysicallyActive:
        agent.currentAction === 'HARVEST' ||
        agent.currentAction === 'BUILD' ||
        agent.currentAction === 'MOVE' ||
        agent.currentAction === 'CRAFT',
      isLearningOrResearching:
        agent.currentAction === 'CRAFT' ||
        agent.currentAction === 'BUILD' ||
        agent.currentAction === 'TRADE' ||
        agent.currentGoal === 'EXPERIMENT' ||
        agent.currentGoal === 'TEACH' ||
        agent.currentGoal === 'SHARE_KNOWLEDGE',
      dtDays,
      day: dayCount,
      config: bioConfig,
    });

    const bio = agent.biologicalDevelopment;
    const sizeMult = bio.sizeMultiplier;
    let heightTarget = g.staturePotentialM * sizeMult;
    let strengthTarget = g.strengthPotential * bio.strengthMultiplier;

    if (agent.lifeStage === 'infant') {
      const t = clamp(agent.ageYears / 2, 0, 1);
      heightTarget = (0.52 + t * 0.34) * sizeMult;
      strengthTarget = (4 + t * 6) * bio.strengthMultiplier;
    } else if (agent.lifeStage === 'child') {
      const t = clamp((agent.ageYears - 2) / 8, 0, 1);
      heightTarget = (0.86 + t * 0.52) * sizeMult;
      strengthTarget = (10 + t * 14) * bio.strengthMultiplier;
    } else if (agent.lifeStage === 'adolescent') {
      const t = clamp((agent.ageYears - 10) / 6, 0, 1);
      heightTarget = (1.38 + t * (g.staturePotentialM - 1.38)) * sizeMult;
      strengthTarget = (24 + t * (g.strengthPotential - 24)) * bio.strengthMultiplier;
    } else if (agent.lifeStage === 'elder') {
      const elderYears = Math.max(0, agent.ageYears - 58);
      strengthTarget = Math.max(18, g.strengthPotential * bio.strengthMultiplier - elderYears * 0.12);
    }

    if (agent.ageYears < 16) {
      agent.body.heightM = Number(heightTarget.toFixed(3));
      agent.body.strength = Number(Math.max(agent.body.strength, strengthTarget).toFixed(1));
      agent.body.muscleMassKg = Number((agent.body.heightM * 14 + agent.body.strength * 0.16).toFixed(1));
      agent.body.fatMassKg = Number(clamp(agent.body.heightM * 6.5, 1.5, 42).toFixed(1));
      agent.body.bodyMassKg = Number(
        (agent.body.heightM * 10.5 + agent.body.muscleMassKg + agent.body.fatMassKg).toFixed(1)
      );
    } else {
      // Smoothly reflect biological development multiplier on height & strength without abrupt jumps
      agent.body.heightM = Number(heightTarget.toFixed(3));
      const conditionedStrength = Number(
        clamp(
          strengthTarget * (0.9 + bio.conditioningScore * 0.25),
          14,
          420
        ).toFixed(1)
      );
      agent.body.strength = Number((agent.body.strength * 0.85 + conditionedStrength * 0.15).toFixed(1));
      agent.body.bodyMassKg = Number(
        Math.max(38, g.staturePotentialM * 39 * Math.pow(sizeMult, 2.25)).toFixed(1)
      );
      agent.body.muscleMassKg = Number((agent.body.bodyMassKg * (0.38 + bio.conditioningScore * 0.12)).toFixed(1));
    }

    agent.inventory.maxCapacityKg = computeCarryCapacityKg(
      agent.body.strength,
      agent.body.bodyMassKg,
      bio.carryCapacityMultiplier
    );
    agent.body.workOutputMultiplier = computeWorkMultiplier(
      agent.body.strength,
      agent.stamina,
      agent.energy,
      agent.nutrition.qualityScore,
      bio.workCapacityMultiplier
    );
  }

  public formPartnership(
    a: Inhabitant,
    b: Inhabitant,
    day: number,
    tick: number,
    history: HistoryLog
  ): Household {
    a.partnerId = b.id;
    b.partnerId = a.id;

    const relA = a.relationships[b.id] ?? { affinity: 0.75, sharedDiscoveries: 0 };
    const relB = b.relationships[a.id] ?? { affinity: 0.75, sharedDiscoveries: 0 };
    relA.affinity = Math.max(relA.affinity, 0.8);
    relB.affinity = Math.max(relB.affinity, 0.8);
    a.relationships[b.id] = relA;
    b.relationships[a.id] = relB;

    // Unify into a shared family household (preserving existing home/treasury atomically!)
    const hhA = this.getHousehold(a.householdId);
    const hhB = this.getHousehold(b.householdId);

    let familyHh: Household;
    if (hhA && hhA.memberIds.length === 1 && hhB && hhB.memberIds.length === 1) {
      // Merge hhB into hhA cleanly, conserving every coin & item
      hhA.treasury = Number((hhA.treasury + hhB.treasury).toFixed(2));
      hhB.treasury = 0;
      for (const item of [...hhB.inventory.items]) {
        const existing = hhA.inventory.items.find((i) => i.materialId === item.materialId);
        if (existing) existing.quantity += item.quantity;
        else hhA.inventory.items.push({ ...item });
      }
      hhB.inventory.items = [];
      for (const pid of hhB.ownedPropertyIds) {
        if (!hhA.ownedPropertyIds.includes(pid)) hhA.ownedPropertyIds.push(pid);
      }
      if (!hhA.homePropertyId && hhB.homePropertyId) hhA.homePropertyId = hhB.homePropertyId;
      hhB.ownedPropertyIds = [];
      hhB.homePropertyId = null;
      hhB.memberIds = [];
      hhA.memberIds.push(b.id);
      if (!hhA.founderIds.includes(b.id)) hhA.founderIds.push(b.id);
      b.householdId = hhA.id;
      hhA.name = `${extractSurname(a.name)}-${extractSurname(b.name)} Family`;
      familyHh = hhA;
      // Remove now-empty solo household
      this.households = this.households.filter((h) => h.id !== hhB.id);
    } else {
      // Cleanly branch out of a shared founding lodge or parent household without losing clan links or treasury
      const sharedClanId = a.clanId ?? b.clanId ?? hhA?.clanId ?? hhB?.clanId ?? null;
      const detachFrom = (hh: Household | undefined, memberId: string) => {
        if (!hh) return;
        hh.memberIds = hh.memberIds.filter((id) => id !== memberId);
        if (hh.headId === memberId) {
          hh.headId = hh.memberIds[0] ?? null;
        }
      };
      detachFrom(hhA, a.id);
      detachFrom(hhB, b.id);

      familyHh = this.createHousehold([a, b], day, history, false, tick);
      familyHh.name = `${extractSurname(a.name)}-${extractSurname(b.name)} Family`;
      familyHh.clanId = sharedClanId;
      if (sharedClanId) {
        const clan = this.getClan(sharedClanId);
        if (clan && !clan.householdIds.includes(familyHh.id)) {
          clan.householdIds.push(familyHh.id);
        }
      }

      // If an old shared founding lodge is now empty (both couples formed), transfer its treasury/pantry/home cleanly
      for (const oldHh of [hhA, hhB]) {
        if (oldHh && oldHh.id !== familyHh.id && oldHh.memberIds.length === 0) {
          familyHh.treasury = Number((familyHh.treasury + oldHh.treasury).toFixed(2));
          oldHh.treasury = 0;
          for (const item of [...oldHh.inventory.items]) {
            const existing = familyHh.inventory.items.find((i) => i.materialId === item.materialId);
            if (existing) existing.quantity += item.quantity;
            else familyHh.inventory.items.push({ ...item });
          }
          oldHh.inventory.items = [];
          for (const pid of oldHh.ownedPropertyIds) {
            if (!familyHh.ownedPropertyIds.includes(pid)) familyHh.ownedPropertyIds.push(pid);
          }
          if (!familyHh.homePropertyId && oldHh.homePropertyId) familyHh.homePropertyId = oldHh.homePropertyId;
          oldHh.ownedPropertyIds = [];
          oldHh.homePropertyId = null;
          this.households = this.households.filter((h) => h.id !== oldHh.id);
          if (sharedClanId) {
            const clan = this.getClan(sharedClanId);
            if (clan) clan.householdIds = clan.householdIds.filter((hid) => hid !== oldHh.id);
          }
        }
      }
    }

    history.record({
      tick,
      day,
      category: 'family',
      title: `Partnership: ${a.name} & ${b.name}`,
      description: `${a.name} and ${b.name} formed a partnership and established the ${familyHh.name}.`,
      involvedAgentIds: [a.id, b.id],
      householdId: familyHh.id,
      clanId: familyHh.clanId ?? undefined,
      location: { x: Math.round(a.x), y: Math.round(a.y), z: Math.round(a.z) },
      landmark: true,
    });

    return familyHh;
  }

  public inheritGenetics(mother: Inhabitant, father: Inhabitant | null): GeneticsProfile {
    const m = mother.genetics;
    const f = father?.genetics ?? m;
    const blend = (a: number, b: number, spread: number, lo: number, hi: number) =>
      Number(clamp((a + b) * 0.5 + this.randSigned() * spread, lo, hi).toFixed(3));

    return {
      vigor: blend(m.vigor, f.vigor, 0.12, 0.72, 1.3),
      metabolism: blend(m.metabolism, f.metabolism, 0.1, 0.8, 1.22),
      staturePotentialM: blend(m.staturePotentialM, f.staturePotentialM, 0.08, 1.54, 1.94),
      strengthPotential: blend(m.strengthPotential, f.strengthPotential, 8, 28, 72),
      curiosityGene: blend(m.curiosityGene, f.curiosityGene, 0.16, 0.2, 0.95),
      diligenceGene: blend(m.diligenceGene, f.diligenceGene, 0.16, 0.2, 0.95),
      sociabilityGene: blend(m.sociabilityGene, f.sociabilityGene, 0.16, 0.2, 0.95),
      cautionGene: blend(m.cautionGene, f.cautionGene, 0.16, 0.2, 0.95),
      boldnessGene: blend(m.boldnessGene, f.boldnessGene, 0.16, 0.2, 0.95),
      fertility: blend(m.fertility, f.fertility, 0.14, 0.38, 0.95),
      skinToneIndex: blend(m.skinToneIndex, f.skinToneIndex, 0.12, 0.05, 0.95),
      hairToneIndex: blend(m.hairToneIndex, f.hairToneIndex, 0.15, 0.05, 0.95),
      // Heritable potential ONLY — strictly separate from parents' acquired lifetime size/conditioning
      sizeDevelopmentPotential: blend(
        m.sizeDevelopmentPotential ?? 1.0,
        f.sizeDevelopmentPotential ?? 1.0,
        0.08,
        0.82,
        1.28
      ),
      cognitivePotential: blend(
        m.cognitivePotential ?? 0.55,
        f.cognitivePotential ?? 0.55,
        0.12,
        0.25,
        0.96
      ),
    };
  }

  public deliverChild(
    mother: Inhabitant,
    father: Inhabitant | null,
    day: number,
    tick: number,
    history: HistoryLog,
    getGroundY: (x: number, z: number) => number,
    existingInhabitants: Inhabitant[]
  ): Inhabitant {
    const sex: Sex = this.rand() < 0.5 ? 'female' : 'male';
    const pool = sex === 'female' ? FEMALE_GIVEN_NAMES : MALE_GIVEN_NAMES;
    const given = pool[Math.floor(this.rand() * pool.length)];
    const surname = father && this.rand() < 0.5 ? extractSurname(father.name) : extractSurname(mother.name);
    let fullName = `${given} ${surname}`;
    if (existingInhabitants.length <= 250 && existingInhabitants.some((e) => e.name === fullName)) {
      fullName = `${given} ${surname} II`;
    } else if (existingInhabitants.length > 250) {
      fullName = `${given} ${surname}`;
    }

    const genetics = this.inheritGenetics(mother, father);
    const generation = Math.max(mother.generation, father?.generation ?? 1) + 1;
    const childId = `gen${generation}_${this.nextChildSeq++}`;
    const cx = mother.x + (this.rand() - 0.5) * 0.8;
    const cz = mother.z + (this.rand() - 0.5) * 0.8;
    const cy = getGroundY(cx, cz);

    const hairStyles: Array<'short' | 'bob' | 'long' | 'bun'> =
      sex === 'female' ? ['bob', 'long', 'bun'] : ['short', 'bob'];
    const hairStyle = hairStyles[Math.floor(this.rand() * hairStyles.length)];

    const child: Inhabitant = {
      id: childId,
      name: fullName,
      sex,
      ageYears: 0,
      alive: true,
      birthDay: day,
      expectedLifespanYears: Math.round(62 + genetics.vigor * 16),
      lifeStage: 'infant',
      deathDay: null,
      deathCause: null,
      generation,
      motherId: mother.id,
      fatherId: father?.id ?? null,
      adoptedByIds: [],
      partnerId: null,
      formerPartnerIds: [],
      childrenIds: [],
      householdId: mother.householdId,
      clanId: mother.clanId,
      genetics,
      pregnancy: null,
      lastBirthDay: -100,
      wallet: 0,
      economicRole: 'dependent',
      x: cx,
      y: cy,
      z: cz,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: mother.yaw,
      grounded: true,
      health: 95,
      hunger: 20,
      hydration: 90,
      energy: 90,
      stamina: 95,
      nutrition: {
        caloriesKcal: 1200,
        proteinG: 35,
        carbsG: 110,
        fatG: 35,
        qualityScore: mother.nutrition.qualityScore,
      },
      body: {
        heightM: 0.52,
        bodyMassKg: 4.5,
        muscleMassKg: 1.4,
        fatMassKg: 1.1,
        strength: 4,
        workOutputMultiplier: 0.25,
      },
      biologicalDevelopment: createBaselineBiologicalDevelopment(
        genetics.staturePotentialM,
        0.4
      ),
      mentalDevelopment: createInitialMentalDevelopment(
        genetics.curiosityGene,
        genetics.diligenceGene,
        genetics.cautionGene
      ),
      appearance: {
        skinHex: pickStopColor(SKIN_STOPS, genetics.skinToneIndex),
        hairHex: pickStopColor(HAIR_STOPS, genetics.hairToneIndex),
        tunicHex: TUNIC_PALETTE[Math.floor(this.rand() * TUNIC_PALETTE.length)],
        trouserHex: '#373c42',
        accentHex: '#d4b483',
        hairStyle,
      },
      personality: {
        curiosity: genetics.curiosityGene,
        diligence: genetics.diligenceGene,
        sociability: genetics.sociabilityGene,
        caution: genetics.cautionGene,
        boldness: genetics.boldnessGene,
      },
      skills: {
        foraging: 0.4,
        woodcutting: 0.2,
        mining: 0.2,
        building: 0.2,
        navigation: 0.5,
        forestry: 0.3,
        trading: 0.2,
      },
      inventory: createInventory(4),
      currentGoal: 'REST_RECOVER',
      currentAction: 'REST',
      goalReason: 'Infant resting under family care',
      longTermGoal: 'SUSTAIN_PROVISIONS',
      longTermGoalReason: 'Grow safely under household care and learn clan skills',
      blockerCategory: null,
      goalProgressPct: 0,
      simTier: mother.simTier ?? 'nearby',
      plan: [],
      path: [],
      targetPos: null,
      stuckTimerSec: 0,
      lastProgressPos: { x: cx, y: cy, z: cz },
      nextDecisionTick: tick + 20,
      animPhase: 0,
      heldMaterialId: null,
      activePlan: hydratePersistentPlan(
        null,
        {
          id: childId,
          currentGoal: 'REST_RECOVER',
          goalReason: 'Infant resting under family care',
          targetPos: { x: Math.round(cx), y: Math.round(cy), z: Math.round(cz) },
          goalProgressPct: 0,
          longTermGoal: 'SUSTAIN_PROVISIONS',
        },
        day,
        tick
      ),
      memory: {
        foodSites: [...mother.memory.foodSites.slice(0, 3)],
        waterSites: [...mother.memory.waterSites.slice(0, 3)],
        woodSites: [],
        stoneSites: [],
        failedTargets: [],
        actionSuccessCounts: {},
        discoveriesCount: 0,
      },
      relationships: {},
      decisions: [],
    };

    // Wire validated parent-child links (no duplicates, no cycles)
    mother.pregnancy = null;
    mother.lastBirthDay = day;
    mother.energy = Math.max(20, mother.energy - 25);
    if (!mother.childrenIds.includes(child.id)) mother.childrenIds.push(child.id);
    child.relationships[mother.id] = { affinity: 0.92, sharedDiscoveries: 0 };
    mother.relationships[child.id] = { affinity: 0.95, sharedDiscoveries: 0 };

    if (father) {
      if (!father.childrenIds.includes(child.id)) father.childrenIds.push(child.id);
      child.relationships[father.id] = { affinity: 0.88, sharedDiscoveries: 0 };
      father.relationships[child.id] = { affinity: 0.92, sharedDiscoveries: 0 };
    }

    // Add to household & clan membership
    const hh = this.getHousehold(mother.householdId);
    if (hh && !hh.memberIds.includes(child.id)) {
      hh.memberIds.push(child.id);
    }
    if (child.clanId) {
      const clan = this.getClan(child.clanId);
      if (clan && !clan.memberIds.includes(child.id)) {
        clan.memberIds.push(child.id);
      }
    }

    this.totalBirths += 1;

    history.record({
      tick,
      day,
      category: 'birth',
      title: `Birth of ${child.name}`,
      description: `${child.name} (Gen ${generation}, ${sex}) was born to ${mother.name}${father ? ` and ${father.name}` : ''}.`,
      involvedAgentIds: father ? [child.id, mother.id, father.id] : [child.id, mother.id],
      householdId: hh?.id,
      clanId: child.clanId ?? undefined,
      location: { x: Math.round(cx), y: Math.round(cy), z: Math.round(cz) },
      landmark: true,
    });

    return child;
  }

  public handleInhabitantDeath(
    deceased: Inhabitant,
    cause: string,
    day: number,
    tick: number,
    inhabitants: Inhabitant[],
    history: HistoryLog,
    onDeathTransferProperties: (deceased: Inhabitant, heirHouseholdId: string | null) => void,
    agentById?: Map<string, Inhabitant>,
    options?: { causeCategory?: DeathCauseCategory; availableClanFood?: number }
  ): void {
    if (deceased.deathDay !== null) return;
    const lookup = (id: string | null | undefined): Inhabitant | undefined =>
      !id ? undefined : agentById ? agentById.get(id) : inhabitants.find((a) => a.id === id);

    const causeCategory = options?.causeCategory ?? deceased.deathCauseCategory ?? classifyDeathCauseCategory(cause);
    deceased.alive = false;
    deceased.deathDay = day;
    deceased.deathCause = cause;
    deceased.deathCauseCategory = causeCategory;
    deceased.pregnancy = null;
    deceased.currentAction = 'IDLE';
    deceased.goalReason = `Deceased (${cause})`;
    if (deceased.activePlan) {
      deceased.activePlan.status = 'invalidated';
      deceased.activePlan.invalidationReason = `Deceased (${cause})`;
    }
    this.totalDeaths += 1;

    this.deathRecords.push({
      day,
      tick,
      agentId: deceased.id,
      agentName: deceased.name,
      ageYears: Number(deceased.ageYears.toFixed(2)),
      lifeStage: deceased.lifeStage,
      clanId: deceased.clanId,
      householdId: deceased.householdId,
      causeCategory,
      causeDetail: cause,
      hungerAtDeath: Number(deceased.hunger.toFixed(1)),
      hydrationAtDeath: Number(deceased.hydration.toFixed(1)),
      healthAtDeath: Number(deceased.health.toFixed(1)),
      availableClanFood: options?.availableClanFood ?? 0,
      location: { x: Math.round(deceased.x), y: Math.round(deceased.y), z: Math.round(deceased.z) },
    });
    if (this.deathRecords.length > 500) {
      this.deathRecords.shift();
    }

    // Clear active partner link into formerPartnerIds while preserving historical link
    if (deceased.partnerId) {
      const partner = lookup(deceased.partnerId);
      if (partner) {
        if (!partner.formerPartnerIds.includes(deceased.id)) {
          partner.formerPartnerIds.push(deceased.id);
        }
        if (partner.partnerId === deceased.id) {
          partner.partnerId = null;
        }
      }
      if (!deceased.formerPartnerIds.includes(deceased.partnerId)) {
        deceased.formerPartnerIds.push(deceased.partnerId);
      }
    }

    // Estate inheritance: transfer wallet & items atomically to household / surviving partner / eldest child
    const hh = this.getHousehold(deceased.householdId);
    let livingKinHeir: Inhabitant | null = null;
    for (const pid of deceased.formerPartnerIds) {
      const p = lookup(pid);
      if (p?.alive) {
        livingKinHeir = p;
        break;
      }
    }
    if (!livingKinHeir) {
      for (const cid of deceased.childrenIds) {
        const c = lookup(cid);
        if (c?.alive) {
          livingKinHeir = c;
          break;
        }
      }
    }
    if (!livingKinHeir && hh) {
      for (const mid of hh.memberIds) {
        if (mid === deceased.id) continue;
        const m = lookup(mid);
        if (m?.alive) {
          livingKinHeir = m;
          break;
        }
      }
    }

    const heirHh =
      (livingKinHeir ? this.getHousehold(livingKinHeir.householdId) : null) ??
      (hh && hh.memberIds.some((id) => id !== deceased.id && lookup(id)?.alive) ? hh : null);

    if (deceased.wallet > 0) {
      if (heirHh) {
        heirHh.treasury = Number((heirHh.treasury + deceased.wallet).toFixed(2));
        deceased.wallet = 0;
      } else if (livingKinHeir) {
        livingKinHeir.wallet = Number((livingKinHeir.wallet + deceased.wallet).toFixed(2));
        deceased.wallet = 0;
      }
    }

    // Transfer owned items into heir household pantry
    if (heirHh && deceased.inventory.items.length > 0) {
      for (const item of deceased.inventory.items) {
        const existing = heirHh.inventory.items.find((i) => i.materialId === item.materialId);
        if (existing) existing.quantity += item.quantity;
        else heirHh.inventory.items.push({ ...item });
      }
      deceased.inventory.items = [];
    }

    // Update household membership & head
    if (hh) {
      this.removeMemberFromHousehold(deceased.id, hh.id);
      const remainingLivingCount = hh.memberIds.reduce((cnt, id) => cnt + (lookup(id)?.alive ? 1 : 0), 0);
      if (remainingLivingCount === 0 && heirHh && heirHh.id !== hh.id) {
        heirHh.treasury = Number((heirHh.treasury + hh.treasury).toFixed(2));
        hh.treasury = 0;
      }
    }

    onDeathTransferProperties(deceased, heirHh?.id ?? null);

    // Adopt orphaned minor children into closest surviving relative's household
    for (const childId of deceased.childrenIds) {
      const child = lookup(childId);
      if (!child || !child.alive || child.ageYears >= 16) continue;
      const otherParentAlive =
        (child.motherId && child.motherId !== deceased.id && lookup(child.motherId)?.alive) ||
        (child.fatherId && child.fatherId !== deceased.id && lookup(child.fatherId)?.alive);
      if (!otherParentAlive) {
        const caretaker =
          inhabitants.find(
            (a) =>
              a.alive &&
              a.ageYears >= 16 &&
              a.id !== deceased.id &&
              a.clanId &&
              a.clanId === child.clanId
          ) ??
          inhabitants.find((a) => a.alive && a.ageYears >= 16 && a.id !== deceased.id);
        if (caretaker && caretaker.householdId) {
          const targetHh = this.getHousehold(caretaker.householdId);
          if (targetHh) {
            if (child.householdId) this.removeMemberFromHousehold(child.id, child.householdId);
            child.householdId = targetHh.id;
            if (!targetHh.memberIds.includes(child.id)) targetHh.memberIds.push(child.id);
            if (!child.adoptedByIds.includes(caretaker.id)) child.adoptedByIds.push(caretaker.id);
          }
        }
      }
    }

    history.record({
      tick,
      day,
      category: 'death',
      title: `Passing of ${deceased.name}`,
      description: `${deceased.name} passed away at age ${Math.floor(deceased.ageYears)} (${cause}).${
        livingKinHeir ? ` Estate passed to ${livingKinHeir.name}'s household.` : ''
      }`,
      involvedAgentIds: livingKinHeir ? [deceased.id, livingKinHeir.id] : [deceased.id],
      householdId: deceased.householdId ?? undefined,
      clanId: deceased.clanId ?? undefined,
      location: { x: Math.round(deceased.x), y: Math.round(deceased.y), z: Math.round(deceased.z) },
      landmark: true,
    });
  }

  /**
   * Natural clan emergence: does NOT force six clans for six founders.
   * A clan forms organically when unassigned partnered/extended households accumulate
   * genuine shared kinship or social ties (e.g. ≥ 2 households or ≥ 4 bonded family members).
   */
  private evaluateClanEmergence(
    inhabitants: Inhabitant[],
    day: number,
    tick: number,
    history: HistoryLog,
    agentById: Map<string, Inhabitant>
  ): void {
    const unassignedHouseholds = this.households.filter(
      (hh) => !hh.clanId && hh.memberIds.some((id) => agentById.get(id)?.alive)
    );
    if (unassignedHouseholds.length === 0) return;

    // Look for an unassigned family household that has grown (≥ 3 living members OR a strong allied neighbor household)
    for (const seedHh of unassignedHouseholds) {
      const seedMembers: Inhabitant[] = [];
      for (const id of seedHh.memberIds) {
        const a = agentById.get(id);
        if (a?.alive) seedMembers.push(a);
      }
      if (seedMembers.length === 0) continue;

      const clusterHhs: Household[] = [seedHh];
      const clusterMembers: Inhabitant[] = [...seedMembers];

      // Pull in any unassigned household sharing kinship or high affinity (>= 0.65)
      for (const otherHh of unassignedHouseholds) {
        if (otherHh.id === seedHh.id) continue;
        const otherMembers: Inhabitant[] = [];
        for (const id of otherHh.memberIds) {
          const a = agentById.get(id);
          if (a?.alive) otherMembers.push(a);
        }
        if (otherMembers.length === 0) continue;

        let connected = false;
        for (const a of seedMembers) {
          for (const b of otherMembers) {
            if (areCloseRelatives(a, b) || (a.relationships[b.id]?.affinity ?? 0) >= 0.65) {
              connected = true;
              break;
            }
          }
          if (connected) break;
        }
        if (connected) {
          clusterHhs.push(otherHh);
          clusterMembers.push(...otherMembers);
          if (clusterHhs.length >= 3) break; // Allow multiple distinct clans to emerge!
        }
      }

      // Emergence condition: genuine family/social cluster (at least 1 child/descendant OR ≥ 2 partnered households & ≥ 3 members)
      const hasMultiMemberFamily = clusterHhs.some((h) => h.memberIds.length >= 2);
      if (clusterMembers.length >= 3 && hasMultiMemberFamily && (day >= 2 || clusterMembers.length >= 4)) {
        this.foundClan(clusterHhs, clusterMembers, day, tick, history);
        break; // At most one clan founding per evaluation step
      }
    }
  }

  private foundClan(
    households: Household[],
    members: Inhabitant[],
    day: number,
    tick: number,
    history: HistoryLog
  ): Clan {
    const idx = this.clans.length;
    const palette = CLAN_PALETTES[idx % CLAN_PALETTES.length];
    const usedNames = new Set(this.clans.map((c) => c.name));
    let name = '';
    for (let attempt = 0; attempt < 24; attempt++) {
      const pre = CLAN_PREFIXES[Math.floor(this.rand() * CLAN_PREFIXES.length)];
      const suf = CLAN_SUFFIXES[Math.floor(this.rand() * CLAN_SUFFIXES.length)];
      const candidate = `${pre} ${suf}`;
      if (!usedNames.has(candidate)) {
        name = candidate;
        break;
      }
    }
    if (!name) name = `Lineage ${this.nextClanSeq}`;

    // Leader: living adult with highest combined sociability + diligence + age experience
    const adultCandidates = members.filter((m) => m.alive && m.ageYears >= 16);
    adultCandidates.sort(
      (a, b) =>
        b.personality.sociability +
        b.personality.diligence +
        b.ageYears * 0.01 -
        (a.personality.sociability + a.personality.diligence + a.ageYears * 0.01)
    );
    const leader = adultCandidates[0] ?? members[0];

    // Emergent ambition derived from members' actual traits
    const avgCuriosity = members.reduce((s, m) => s + m.personality.curiosity, 0) / members.length;
    const avgDiligence = members.reduce((s, m) => s + m.personality.diligence, 0) / members.length;
    const avgCaution = members.reduce((s, m) => s + m.personality.caution, 0) / members.length;
    const ambition: ClanAmbition =
      avgCuriosity > 0.76
        ? 'knowledge'
        : avgCaution > 0.72
        ? 'security'
        : avgDiligence > 0.76
        ? 'prosperity'
        : 'growth';

    const cx = members.reduce((s, m) => s + m.x, 0) / members.length;
    const cz = members.reduce((s, m) => s + m.z, 0) / members.length;

    const clan: Clan = {
      id: `clan_${this.nextClanSeq++}`,
      name,
      emblem: palette[2],
      primaryHex: palette[0],
      secondaryHex: palette[1],
      foundedDay: day,
      originStory: `Formed on Day ${day} by ${households.map((h) => h.name).join(' & ')} around ${leader.name}.`,
      foundingLineageIds: members.map((m) => m.id),
      leaderId: leader.id,
      householdIds: households.map((h) => h.id),
      memberIds: members.map((m) => m.id),
      ambition,
      territoryCenter: { x: Number(cx.toFixed(1)), z: Number(cz.toFixed(1)) },
      territoryRadius: 12,
      discoveredClanIds: [],
      relations: {},
      carePackagesReceived: 0,
    };

    // Initialize diplomatic relations ONLY with nearby existing clans (within 48m)
    for (const other of this.clans) {
      const d = Math.hypot(
        other.territoryCenter.x - clan.territoryCenter.x,
        other.territoryCenter.z - clan.territoryCenter.z
      );
      if (d <= 48) {
        clan.discoveredClanIds.push(other.id);
        if (!Array.isArray(other.discoveredClanIds)) other.discoveredClanIds = [];
        if (!other.discoveredClanIds.includes(clan.id)) other.discoveredClanIds.push(clan.id);
        clan.relations[other.id] = { affinity: 0.25, status: 'friendly', tradeCount: 0 };
        other.relations[clan.id] = { affinity: 0.25, status: 'friendly', tradeCount: 0 };
      }
    }

    for (const hh of households) {
      hh.clanId = clan.id;
    }
    for (const m of members) {
      m.clanId = clan.id;
    }

    this.clans.push(clan);

    history.record({
      tick,
      day,
      category: 'clan',
      title: `Clan Emerged: ${clan.name}`,
      description: `${clan.originStory} Collective ambition: ${clan.ambition}.`,
      involvedAgentIds: members.map((m) => m.id),
      clanId: clan.id,
      location: { x: Math.round(cx), y: Math.round(leader.y), z: Math.round(cz) },
      landmark: true,
    });

    return clan;
  }

  private updateClanTerritoriesAndLeadership(
    day: number,
    tick: number,
    history: HistoryLog,
    agentById: Map<string, Inhabitant>,
    livingByClan: Map<string, Inhabitant[]>
  ): void {
    for (const clan of this.clans) {
      const livingMembers = livingByClan.get(clan.id);
      if (!livingMembers || livingMembers.length === 0) continue;

      // Refresh territory center & radius from actual living member positions
      let sumX = 0;
      let sumZ = 0;
      for (let i = 0; i < livingMembers.length; i++) {
        sumX += livingMembers[i].x;
        sumZ += livingMembers[i].z;
      }
      const avgX = sumX / livingMembers.length;
      const avgZ = sumZ / livingMembers.length;
      let maxDist = 10;
      for (let i = 0; i < livingMembers.length; i++) {
        const m = livingMembers[i];
        const d = Math.hypot(m.x - avgX, m.z - avgZ);
        if (d > maxDist) maxDist = Math.min(28, d + 4);
      }
      clan.territoryCenter = { x: Number(avgX.toFixed(1)), z: Number(avgZ.toFixed(1)) };
      clan.territoryRadius = Number(maxDist.toFixed(1));

      // Natural clan leadership evaluation & transitions (death, retirement, emergence, repair)
      this.evaluateClanLeadership(clan, livingMembers, agentById, day, tick, history);

      // Evolve clan personality causally from living members, discoveries, diplomacy & leader
      this.evolveClanPersonality(clan, livingMembers, day);
    }
  }

  /**
   * Ensures a clan has a valid living recognized leader, repairing stale/dead references immediately
   * and handling natural transitions (death, retirement, emergence of a clearly stronger leader).
   */
  public ensureClanLeader(
    clanId: string,
    inhabitants: Inhabitant[],
    day: number,
    tick: number,
    history?: HistoryLog
  ): Inhabitant | null {
    const clan = this.getClan(clanId);
    if (!clan) return null;
    const livingMembers = inhabitants.filter((a) => a.alive && a.clanId === clan.id);
    if (livingMembers.length === 0) {
      clan.leaderId = null;
      clan.leaderName = null;
      return null;
    }
    const agentById = new Map(inhabitants.map((a) => [a.id, a]));
    return this.evaluateClanLeadership(clan, livingMembers, agentById, day, tick, history);
  }

  private evaluateClanLeadership(
    clan: Clan,
    livingMembers: Inhabitant[],
    agentById: Map<string, Inhabitant>,
    day: number,
    tick: number,
    history?: HistoryLog
  ): Inhabitant | null {
    if (livingMembers.length === 0) {
      clan.leaderId = null;
      clan.leaderName = null;
      return null;
    }
    if (!Array.isArray(clan.leadershipHistory)) clan.leadershipHistory = [];

    const curLeader = clan.leaderId ? agentById.get(clan.leaderId) : undefined;
    const curValid = Boolean(curLeader && curLeader.alive && curLeader.clanId === clan.id);
    const eligible = livingMembers.filter((m) => m.ageYears >= 16);
    const pool = eligible.length > 0 ? eligible : livingMembers;

    let best: { agent: Inhabitant; score: number } | null = null;
    const step = pool.length > 512 ? Math.max(1, Math.floor(pool.length / 256)) : 1;
    for (let i = 0; i < pool.length; i += step) {
      const m = pool[i];
      const score = computeLeadershipStanding(m, livingMembers, curValid && m.id === curLeader?.id);
      if (!best || score > best.score) {
        best = { agent: m, score };
      }
    }
    if (curValid && curLeader) {
      const curScore = computeLeadershipStanding(curLeader, livingMembers, true);
      if (!best || curScore > best.score) {
        best = { agent: curLeader, score: curScore };
      }
    }
    if (!best) return null;

    let transitionReason: LeadershipTransitionReason | null = null;
    if (!curValid) {
      transitionReason = curLeader && !curLeader.alive ? 'death' : clan.leaderId ? 'auto_repair' : 'succession';
    } else if (curLeader) {
      const incumbentScore = computeLeadershipStanding(curLeader, livingMembers, true);
      clan.leadershipScore = incumbentScore;
      clan.leaderName = curLeader.name;
      const tenureDays = day - (clan.leadershipSinceDay ?? clan.foundedDay);

      // Aging / voluntary retirement
      if (curLeader.ageYears >= 68 && curLeader.health < 55 && best.agent.id !== curLeader.id) {
        transitionReason = 'retirement';
      } else if (
        // Natural emergence of a clearly more capable leader after stable tenure (never random rotation!)
        tenureDays >= 30 &&
        best.agent.id !== curLeader.id &&
        best.score >= incumbentScore * 1.25
      ) {
        transitionReason = 'emergence';
      } else if (tenureDays >= 20 && curLeader.health < 25 && best.agent.id !== curLeader.id && best.score > incumbentScore * 1.1) {
        transitionReason = 'social_recognition';
      }
    }

    if (transitionReason) {
      const prevId = curLeader?.id ?? clan.leaderId ?? null;
      const prevName = curLeader?.name ?? clan.leaderName ?? null;
      clan.leaderId = best.agent.id;
      clan.leaderName = best.agent.name;
      clan.leadershipScore = best.score;
      clan.leadershipSinceDay = day;
      clan.leadershipHistory.push({
        day,
        previousLeaderId: prevId,
        previousLeaderName: prevName,
        newLeaderId: best.agent.id,
        newLeaderName: best.agent.name,
        reason: transitionReason,
        standingScore: best.score,
      });
      if (clan.leadershipHistory.length > 32) {
        clan.leadershipHistory.splice(0, clan.leadershipHistory.length - 32);
      }

      const reasonLabels: Record<LeadershipTransitionReason, string> = {
        founding: 'founding recognition',
        death: `passing of ${prevName ?? 'the former leader'}`,
        retirement: `honorable retirement of ${prevName ?? 'the elder leader'}`,
        succession: 'clan succession',
        emergence: `rising standing and capability (score ${best.score.toFixed(0)})`,
        social_recognition: 'community consensus during hardship',
        disagreement: 'clan council realignment',
        auto_repair: 'restored recognized leadership',
      };
      history?.record({
        tick,
        day,
        category: 'clan',
        title: `${best.agent.name} Named Leader of ${clan.name}`,
        description: `${best.agent.name} became the recognized leader of ${clan.name} following ${reasonLabels[transitionReason]}.`,
        involvedAgentIds: prevId ? [prevId, best.agent.id] : [best.agent.id],
        clanId: clan.id,
        location: { x: Math.round(best.agent.x), y: Math.round(best.agent.y), z: Math.round(best.agent.z) },
        landmark: transitionReason !== 'auto_repair',
      });
      return best.agent;
    }

    return curLeader ?? best.agent;
  }

  public evolveClanPersonality(clan: Clan, livingMembers: Inhabitant[], day: number): void {
    if (!clan.personality) {
      clan.personality = deriveInitialClanPersonality(livingMembers, clan.biome, day);
      return;
    }
    if (day - clan.personality.lastUpdatedDay < 5) return;
    const base = deriveInitialClanPersonality(livingMembers, clan.biome, day);
    const totalDiscoveries = livingMembers.reduce((s, m) => s + (m.memory?.discoveriesCount ?? 0), 0);
    const tradeCount = Object.values(clan.relations ?? {}).reduce((s, r) => s + (r.tradeCount ?? 0), 0);
    const contacts = clan.discoveredClanIds?.length ?? 0;

    const blend = (cur: number, target: number) =>
      Number(Math.min(1, Math.max(0.1, cur * 0.84 + target * 0.16)).toFixed(2));

    clan.personality.exploration = blend(clan.personality.exploration, Math.min(1, base.exploration + contacts * 0.04));
    clan.personality.construction = blend(clan.personality.construction, Math.min(1, base.construction + clan.householdIds.length * 0.03));
    clan.personality.science = blend(clan.personality.science, Math.min(1, base.science + Math.min(0.25, totalDiscoveries * 0.015)));
    clan.personality.agriculture = blend(clan.personality.agriculture, base.agriculture);
    clan.personality.trade = blend(clan.personality.trade, Math.min(1, base.trade + Math.min(0.25, tradeCount * 0.02)));
    clan.personality.defense = blend(clan.personality.defense, base.defense);
    clan.personality.culture = blend(clan.personality.culture, base.culture);
    clan.personality.diplomacy = blend(clan.personality.diplomacy, Math.min(1, base.diplomacy + contacts * 0.05));
    clan.personality.dominantTendency = getDominantTendency(clan.personality);
    clan.personality.lastUpdatedDay = day;
  }

  /**
   * Validates genealogy graph integrity (no self-parenting, no cycles, valid parent links).
   */
  public validateGenealogy(inhabitants: Inhabitant[]): { valid: boolean; issues: string[] } {
    const byId = new Map(inhabitants.map((a) => [a.id, a]));
    const issues: string[] = [];

    // Proper 3-color DFS directed cycle check (0=unvisited, 1=on active path, 2=fully explored)
    // Allows legitimate shared founding ancestors (DAG diamonds) in Gen 3+ without false positives
    const color = new Map<string, 0 | 1 | 2>();
    const hasCycle = (id: string): boolean => {
      const state = color.get(id) ?? 0;
      if (state === 1) return true;
      if (state === 2) return false;
      color.set(id, 1);
      const node = byId.get(id);
      if (node) {
        if (node.motherId && hasCycle(node.motherId)) return true;
        if (node.fatherId && hasCycle(node.fatherId)) return true;
      }
      color.set(id, 2);
      return false;
    };

    for (const a of inhabitants) {
      if (a.motherId === a.id || a.fatherId === a.id) {
        issues.push(`Self-parenting detected on ${a.id}`);
      }
      if (a.motherId && !byId.has(a.motherId)) {
        issues.push(`Missing mother ${a.motherId} for ${a.id}`);
      }
      if (a.fatherId && !byId.has(a.fatherId)) {
        issues.push(`Missing father ${a.fatherId} for ${a.id}`);
      }
      if (a.motherId && a.fatherId && a.motherId === a.fatherId) {
        issues.push(`Duplicate mother/father ${a.motherId} on ${a.id}`);
      }
      if ((color.get(a.id) ?? 0) === 0 && hasCycle(a.id)) {
        issues.push(`Ancestry cycle detected involving ${a.id}`);
      }
    }

    return { valid: issues.length === 0, issues };
  }

  /**
   * Evaluates transparent, causal Founding Lineage Survival & Resilience metrics for a single clan.
   * Reports real demographic health, independent family branches, food/shelter stability,
   * genetic diversity, and concrete extinction risk reasons — never fake plot armor.
   */
  public evaluateClanLineageResilience(
    clan: Clan,
    inhabitants: Inhabitant[],
    getHouseholdHousingScore?: (householdId: string) => { hasHome: boolean; spareCapacity: number },
    clanFoodSupply?: number
  ): ClanLineageResilienceReport {
    const clanMembers = inhabitants.filter((a) => a.clanId === clan.id);
    const living = clanMembers.filter((a) => a.alive);
    const founderIdSet = new Set(clan.foundingLineageIds);

    let livingFounders = 0;
    let livingDescendants = 0;
    let totalBirths = 0;
    let totalDeaths = 0;
    let activePregnancies = 0;
    let viableFemales = 0;
    let viableMales = 0;
    let partneredCount = 0;

    const ageDistribution = {
      infants: 0,
      children: 0,
      adolescents: 0,
      adults: 0,
      elders: 0,
    };

    const founderLineagePresence = new Set<string>();

    for (const m of clanMembers) {
      if (m.generation > 1) totalBirths++;
      if (!m.alive) {
        totalDeaths++;
        continue;
      }
      if (founderIdSet.has(m.id)) {
        livingFounders++;
        founderLineagePresence.add(m.id);
      } else {
        livingDescendants++;
        if (m.motherId && founderIdSet.has(m.motherId)) founderLineagePresence.add(m.motherId);
        if (m.fatherId && founderIdSet.has(m.fatherId)) founderLineagePresence.add(m.fatherId);
      }
      if (m.pregnancy) activePregnancies++;
      if (m.partnerId) partneredCount++;

      if (m.lifeStage === 'infant') ageDistribution.infants++;
      else if (m.lifeStage === 'child') ageDistribution.children++;
      else if (m.lifeStage === 'adolescent') ageDistribution.adolescents++;
      else if (m.lifeStage === 'adult') ageDistribution.adults++;
      else ageDistribution.elders++;

      if (m.ageYears >= 17 && m.ageYears <= 48 && m.health >= 45) {
        if (m.sex === 'female') viableFemales++;
        else viableMales++;
      }
    }

    const viableAdults = viableFemales + viableMales;
    const partneredCouples = Math.floor(partneredCount / 2);

    // Independent family branches = distinct active family households with >= 2 living members
    // or distinct partnered couples within the clan.
    const clanHouseholds = this.households.filter((h) => h.clanId === clan.id && h.memberIds.length > 0);
    let housedHouseholds = 0;
    let pantryFood = 0;
    for (const h of clanHouseholds) {
      if (getHouseholdHousingScore?.(h.id).hasHome) housedHouseholds++;
      pantryFood += getTotalEdibleCount(h.inventory);
    }
    const independentBranches = Math.max(
      partneredCouples,
      clanHouseholds.filter((h) => {
        let aliveInH = 0;
        for (const mid of h.memberIds) {
          if (living.some((a) => a.id === mid)) aliveInH++;
        }
        return aliveInH >= 2;
      }).length
    );

    const effectiveFood = (clanFoodSupply ?? 0) + pantryFood;
    const foodSecurity =
      living.length === 0 ? 0 : Number(clamp(effectiveFood / Math.max(4, living.length * 2.5), 0, 1).toFixed(2));
    const shelterSecurity =
      clanHouseholds.length === 0
        ? 0
        : Number(clamp(housedHouseholds / clanHouseholds.length, 0, 1).toFixed(2));

    const avgHealth =
      living.length === 0
        ? 0
        : living.reduce((s, a) => s + a.health, 0) / living.length;
    const householdStability = Number(
      clamp(
        (clanHouseholds.length > 0 ? 0.35 : 0) +
          shelterSecurity * 0.35 +
          clamp(avgHealth / 100, 0, 1) * 0.3,
        0,
        1
      ).toFixed(2)
    );

    // Genetic diversity: ratio of represented founding lineages + unrelated viable pairs
    const baseFounders = Math.max(1, clan.foundingLineageIds.length);
    const lineageCoverage = clamp(founderLineagePresence.size / baseFounders, 0, 1);
    let unrelatedViablePairs = 0;
    const livingFemales = living.filter((a) => a.sex === 'female' && a.ageYears >= 16 && a.ageYears <= 48);
    const livingMales = living.filter((a) => a.sex === 'male' && a.ageYears >= 16 && a.ageYears <= 48);
    for (const f of livingFemales) {
      for (const m of livingMales) {
        if (!areCloseRelatives(f, m)) unrelatedViablePairs++;
      }
    }
    const pairDiversity = clamp(unrelatedViablePairs / 4, 0, 1);
    const geneticDiversityScore = Number((lineageCoverage * 0.55 + pairDiversity * 0.45).toFixed(2));

    const riskReasons: string[] = [];
    if (living.length === 0) {
      riskReasons.push('No living members remain in this clan.');
    } else {
      if (viableFemales === 0) riskReasons.push('No fertile adult females currently living in clan.');
      if (viableMales === 0) riskReasons.push('No viable adult males currently living in clan.');
      if (unrelatedViablePairs === 0 && living.length > 0) {
        riskReasons.push('No unrelated opposite-sex adults available inside clan without external contact.');
      }
      if (independentBranches < 2 && living.length < 10) {
        riskReasons.push('Fewer than 2 independent family branches established.');
      }
      if (foodSecurity < 0.35) riskReasons.push('Low clan food reserves increase mortality and stall family formation.');
      if (shelterSecurity < 0.5) riskReasons.push('Insufficient finished shelter for clan households.');
      if (livingFounders < clan.foundingLineageIds.length && livingDescendants === 0) {
        riskReasons.push('Founder loss occurred before second-generation descendants were born.');
      }
    }

    let extinctionRisk: ClanLineageResilienceReport['extinctionRisk'] = 'stable';
    if (living.length === 0) {
      extinctionRisk = 'extinct';
    } else if (
      viableFemales === 0 ||
      viableMales === 0 ||
      (unrelatedViablePairs === 0 && activePregnancies === 0 && ageDistribution.infants + ageDistribution.children === 0)
    ) {
      extinctionRisk = 'critical';
    } else if (living.length <= 3 || (livingDescendants === 0 && livingFounders <= 2) || foodSecurity < 0.25) {
      extinctionRisk = 'endangered';
    } else if (living.length < 8 || independentBranches < 2 || geneticDiversityScore < 0.5) {
      extinctionRisk = 'fragile';
    }

    const lineagePriorityActive =
      living.length > 0 && (living.length < 10 || independentBranches < 2 || extinctionRisk !== 'stable');

    return {
      clanId: clan.id,
      clanName: clan.name,
      originalFounderCount: clan.foundingLineageIds.length,
      livingFounders,
      livingMembers: living.length,
      livingDescendants,
      totalBirths,
      totalDeaths,
      activePregnancies,
      viableAdults,
      viableFemales,
      viableMales,
      partneredCouples,
      independentBranches,
      ageDistribution,
      householdStability,
      foodSecurity,
      shelterSecurity,
      geneticDiversityScore,
      lineagePriorityActive,
      extinctionRisk,
      riskReasons,
    };
  }

  public evaluateAllClanLineageResilience(
    inhabitants: Inhabitant[],
    getHouseholdHousingScore?: (householdId: string) => { hasHome: boolean; spareCapacity: number },
    getClanFoodSupply?: (clanId: string) => number
  ): ClanLineageResilienceReport[] {
    return this.clans.map((clan) =>
      this.evaluateClanLineageResilience(
        clan,
        inhabitants,
        getHouseholdHousingScore,
        getClanFoodSupply?.(clan.id)
      )
    );
  }

  /**
   * Civilization Survival Monitor & Population Health Diagnostics.
   * Evaluates per-clan and per-household survival health from real world metrics and emits
   * autonomous non-coercive priority weights — ZERO plot armor, ZERO forced births, ZERO resurrection.
   */
  public evaluateCivilizationSurvival(params: {
    day: number;
    inhabitants: Inhabitant[];
    getHouseholdHousingScore?: (householdId: string) => { hasHome: boolean; spareCapacity: number };
    getClanFoodSupply?: (clanId: string) => number;
    getClanWaterMetrics?: (clanId: string) => { potableScore: number; sanitationScore: number; diseaseRisk: number };
    getClanFarmHealth?: (clanId: string) => { farmHealthScore: number; livestockCount: number };
    getClanConstructionSafety?: (clanId: string) => number;
  }): CivilizationSurvivalReport {
    const {
      day,
      inhabitants,
      getHouseholdHousingScore,
      getClanFoodSupply,
      getClanWaterMetrics,
      getClanFarmHealth,
      getClanConstructionSafety,
    } = params;

    const agentById = new Map<string, Inhabitant>();
    let totalLiving = 0;
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      agentById.set(a.id, a);
      if (a.alive) totalLiving++;
    }

    const householdDiags: HouseholdSurvivalDiagnostic[] = [];
    for (const hh of this.households) {
      let livingMembers = 0;
      let dependentsCount = 0;
      let adultCaretakers = 0;
      let healthSum = 0;
      let hydrationSum = 0;
      for (const id of hh.memberIds) {
        const a = agentById.get(id);
        if (!a || !a.alive) continue;
        livingMembers++;
        healthSum += a.health;
        hydrationSum += a.hydration;
        if (a.lifeStage === 'infant' || a.lifeStage === 'child') dependentsCount++;
        else if (a.lifeStage === 'adult' || a.lifeStage === 'elder') adultCaretakers++;
      }
      if (livingMembers === 0) continue;
      const housing = getHouseholdHousingScore?.(hh.id) ?? { hasHome: Boolean(hh.homePropertyId), spareCapacity: 0 };
      const foodUnits = getTotalEdibleCount(hh.inventory);
      const avgHealth = Number((healthSum / livingMembers).toFixed(1));
      const avgHydration = Number((hydrationSum / livingMembers).toFixed(1));
      const issues: string[] = [];
      if (!housing.hasHome) issues.push('Household lacks a finished home.');
      if (foodUnits < livingMembers) issues.push('Low pantry food reserves.');
      if (avgHydration < 50) issues.push('Household hydration is strained.');
      if (avgHealth < 60) issues.push('Low average household health.');
      if (dependentsCount > 0 && adultCaretakers === 0) issues.push('Dependents lack adult caretaker.');

      const riskLevel: HouseholdSurvivalDiagnostic['riskLevel'] =
        avgHealth < 40 || avgHydration < 30 || (dependentsCount > 0 && adultCaretakers === 0)
          ? 'critical'
          : issues.length >= 2
          ? 'at_risk'
          : issues.length === 1
          ? 'strained'
          : 'healthy';

      householdDiags.push({
        householdId: hh.id,
        householdName: hh.name,
        clanId: hh.clanId,
        livingMembers,
        dependentsCount,
        adultCaretakers,
        hasHome: housing.hasHome,
        spareBeds: housing.spareCapacity,
        foodUnits,
        avgHealth,
        avgHydration,
        riskLevel,
        issues,
      });
    }

    let thrivingClans = 0;
    let strainedOrCriticalClans = 0;
    let extinctClans = 0;

    const clanDiags: ClanSurvivalDiagnostic[] = this.clans.map((clan) => {
      const lineage = this.evaluateClanLineageResilience(
        clan,
        inhabitants,
        getHouseholdHousingScore,
        getClanFoodSupply?.(clan.id)
      );
      const water = getClanWaterMetrics?.(clan.id) ?? {
        potableScore: 0.72,
        sanitationScore: 0.65,
        diseaseRisk: 0.12,
      };
      const farm = getClanFarmHealth?.(clan.id) ?? { farmHealthScore: 0.5, livestockCount: 0 };
      const constructionSafetyScore = Number(clamp(getClanConstructionSafety?.(clan.id) ?? 0.9, 0, 1).toFixed(2));
      const dependents = lineage.ageDistribution.infants + lineage.ageDistribution.children;
      const caretakers = lineage.ageDistribution.adults + lineage.ageDistribution.elders;
      const childcareCoverage =
        dependents === 0 ? 1.0 : Number(clamp(caretakers / Math.max(1, dependents * 0.65), 0, 1).toFixed(2));
      const contactedClansCount = Array.isArray(clan.discoveredClanIds) ? clan.discoveredClanIds.length : 0;
      const isolated = this.clans.length > 1 && contactedClansCount === 0;

      // Autonomous priority weights derived strictly from real shortages/pressures
      const priorityWeights: SurvivalPriorityWeights = {
        food: Number(clamp(1.3 - lineage.foodSecurity * 0.9, 0.2, 1.5).toFixed(2)),
        water: Number(clamp(1.35 - water.potableScore * 0.95, 0.2, 1.5).toFixed(2)),
        shelter: Number(clamp(1.25 - lineage.shelterSecurity * 0.85, 0.2, 1.4).toFixed(2)),
        sanitation: Number(clamp(0.3 + water.diseaseRisk * 1.1 + (1 - water.sanitationScore) * 0.5, 0.15, 1.4).toFixed(2)),
        childcare: Number(clamp(dependents > 0 ? 1.2 - childcareCoverage * 0.7 : 0.2, 0.15, 1.35).toFixed(2)),
        farming: Number(clamp(1.1 - farm.farmHealthScore * 0.65 + (1 - lineage.foodSecurity) * 0.4, 0.25, 1.4).toFixed(2)),
        exploration: Number(clamp(isolated ? 0.95 : 0.45, 0.2, 1.2).toFixed(2)),
        trade: Number(clamp(contactedClansCount > 0 ? 0.75 : 0.15, 0.1, 1.2).toFixed(2)),
      };

      const alerts: string[] = [...lineage.riskReasons];
      if (water.potableScore < 0.45) alerts.push('Potable water scarcity detected — prioritize well or conduit.');
      if (water.diseaseRisk > 0.35) alerts.push('Elevated sanitation/waterborne disease risk.');
      if (childcareCoverage < 0.75) alerts.push('High dependent-to-adult ratio strains childcare.');
      if (isolated) alerts.push('Clan remains geographically isolated without inter-clan contact.');
      if (constructionSafetyScore < 0.65) alerts.push('Aging or damaged building components require repair.');

      let overallStatus: ClanSurvivalDiagnostic['overallStatus'] = 'stable';
      if (lineage.livingMembers === 0) {
        overallStatus = 'extinct';
        extinctClans++;
      } else if (
        lineage.extinctionRisk === 'critical' ||
        lineage.extinctionRisk === 'endangered' ||
        water.potableScore < 0.25 ||
        water.diseaseRisk > 0.6
      ) {
        overallStatus = 'critical';
        strainedOrCriticalClans++;
      } else if (
        lineage.extinctionRisk === 'fragile' ||
        lineage.foodSecurity < 0.5 ||
        lineage.shelterSecurity < 0.55 ||
        water.potableScore < 0.5
      ) {
        overallStatus = 'strained';
        strainedOrCriticalClans++;
      } else if (
        lineage.livingMembers >= 8 &&
        lineage.foodSecurity >= 0.75 &&
        lineage.shelterSecurity >= 0.75 &&
        water.potableScore >= 0.7
      ) {
        overallStatus = 'thriving';
        thrivingClans++;
      }

      return {
        clanId: clan.id,
        clanName: clan.name,
        livingMembers: lineage.livingMembers,
        foodAdequacy: lineage.foodSecurity,
        potableWaterScore: Number(clamp(water.potableScore, 0, 1).toFixed(2)),
        sanitationScore: Number(clamp(water.sanitationScore, 0, 1).toFixed(2)),
        diseaseRisk: Number(clamp(water.diseaseRisk, 0, 1).toFixed(2)),
        shelterCoverage: lineage.shelterSecurity,
        childcareCoverage,
        farmHealthScore: Number(clamp(farm.farmHealthScore, 0, 1).toFixed(2)),
        livestockCount: farm.livestockCount,
        constructionSafetyScore,
        contactedClansCount,
        isolated,
        lineageReport: lineage,
        priorityWeights,
        overallStatus,
        alerts,
      };
    });

    return {
      day,
      totalLiving,
      totalClans: this.clans.length,
      thrivingClans,
      strainedOrCriticalClans,
      extinctClans,
      clans: clanDiags,
      households: householdDiags,
    };
  }

  /**
   * Evaluates a negotiated "meeting in the middle" candidate site for a Shared Town between 2+ clans.
   */
  public evaluateSharedTownSite(params: {
    clanIds: string[];
    getGroundY: (x: number, z: number) => number;
    waterLevelY?: number;
  }): SharedTownSiteEvaluation | null {
    const clans = params.clanIds.map((id) => this.getClan(id)).filter((c): c is Clan => Boolean(c));
    if (clans.length < 2) return null;

    const waterY = params.waterLevelY ?? 15.5;
    let sumX = 0;
    let sumZ = 0;
    for (const c of clans) {
      sumX += c.territoryCenter.x;
      sumZ += c.territoryCenter.z;
    }
    const baseMidX = sumX / clans.length;
    const baseMidZ = sumZ / clans.length;

    // Sample 9 local offsets around the true midpoint to find dry, buildable, water-accessible ground
    const offsets = [
      [0, 0], [8, 0], [-8, 0], [0, 8], [0, -8],
      [14, 14], [-14, 14], [14, -14], [-14, -14],
    ];

    let best: SharedTownSiteEvaluation | null = null;
    for (const [ox, oz] of offsets) {
      const cx = Math.round(baseMidX + ox);
      const cz = Math.round(baseMidZ + oz);
      const cy = params.getGroundY(cx, cz);
      const distances = clans.map((c) => Math.hypot(c.territoryCenter.x - cx, c.territoryCenter.z - cz));
      const avgDist = distances.reduce((s, d) => s + d, 0) / distances.length;
      const maxDev = Math.max(...distances) - Math.min(...distances);
      const fairnessScore = clamp(1 - maxDev / Math.max(40, avgDist * 1.4), 0.25, 1);

      // Gentle slope check
      const slope =
        Math.abs(params.getGroundY(cx + 3, cz) - cy) +
        Math.abs(params.getGroundY(cx, cz + 3) - cy);
      const aboveWater = cy - waterY;
      const terrainScore = aboveWater < 0.8 ? 0.1 : clamp(1 - slope * 0.14, 0.25, 1);
      const floodSafetyScore = aboveWater < 0.8 ? 0.1 : aboveWater < 2.2 ? 0.6 : 0.94;
      const waterProximityScore = aboveWater >= 0.8 && aboveWater <= 9 ? 0.9 : 0.65;
      const tradeConvenienceScore = clamp(1 - Math.max(0, avgDist - 35) / 260, 0.3, 1);

      const overallScore = Number(
        (
          fairnessScore * 0.3 +
          terrainScore * 0.22 +
          waterProximityScore * 0.18 +
          floodSafetyScore * 0.15 +
          tradeConvenienceScore * 0.15
        ).toFixed(2)
      );

      if (!best || overallScore > best.overallScore) {
        best = {
          x: cx,
          y: Number(cy.toFixed(1)),
          z: cz,
          avgTravelDistanceM: Number(avgDist.toFixed(1)),
          fairnessScore: Number(fairnessScore.toFixed(2)),
          terrainScore: Number(terrainScore.toFixed(2)),
          waterProximityScore: Number(waterProximityScore.toFixed(2)),
          floodSafetyScore: Number(floodSafetyScore.toFixed(2)),
          tradeConvenienceScore: Number(tradeConvenienceScore.toFixed(2)),
          overallScore,
          summary: `Midpoint (${cx}, ${cz}) · avg travel ${avgDist.toFixed(0)}m · fairness ${Math.round(fairnessScore * 100)}%`,
        };
      }
    }

    return best;
  }

  /**
   * Proposes a Shared Town between contacted clans (requires genuine physical contact).
   */
  public proposeSharedTown(params: {
    proposerClanId: string;
    partnerClanIds: string[];
    day: number;
    tick: number;
    getGroundY: (x: number, z: number) => number;
    history: HistoryLog;
    proposedName?: string;
  }): SharedTownProposal | null {
    const proposer = this.getClan(params.proposerClanId);
    if (!proposer) return null;

    const validPartners = params.partnerClanIds.filter((pid) => {
      if (pid === proposer.id) return false;
      const other = this.getClan(pid);
      if (!other) return false;
      return proposer.discoveredClanIds.includes(pid) || other.discoveredClanIds.includes(proposer.id);
    });
    if (validPartners.length === 0) return null;

    const allClanIds = [proposer.id, ...validPartners];
    const sortedKey = [...allClanIds].sort().join('|');
    const alreadyExists =
      this.sharedTowns.some((t) => [...t.participatingClanIds].sort().join('|') === sortedKey) ||
      this.sharedTownProposals.some(
        (p) => p.status !== 'rejected' && [p.proposerClanId, ...p.invitedClanIds].sort().join('|') === sortedKey
      );
    if (alreadyExists) return null;

    const site = this.evaluateSharedTownSite({ clanIds: allClanIds, getGroundY: params.getGroundY });
    if (!site || site.overallScore < 0.4) return null;

    const partnerName = this.getClan(validPartners[0])?.name.split(' ')[0] ?? 'Crossroads';
    const propName =
      params.proposedName ??
      `${proposer.name.split(' ')[0]}-${partnerName} Commons`;

    const votes: Record<string, 'pending' | 'approved' | 'rejected'> = { [proposer.id]: 'approved' };
    for (const pid of validPartners) votes[pid] = 'pending';

    const proposal: SharedTownProposal = {
      id: `stprop_${this.nextProposalSeq++}`,
      proposedName: propName,
      proposerClanId: proposer.id,
      invitedClanIds: validPartners,
      votes,
      site,
      proposedDay: params.day,
      status: 'pending',
    };
    this.sharedTownProposals.push(proposal);

    params.history.record({
      tick: params.tick,
      day: params.day,
      category: 'clan',
      title: `Shared Town Proposed: ${propName}`,
      description: `${proposer.name} proposed a joint meeting-in-the-middle town (${propName}) at (${site.x}, ${site.z}) with ${validPartners.map((id) => this.getClan(id)?.name ?? id).join(', ')}.`,
      clanId: proposer.id,
      location: { x: site.x, y: Math.round(site.y), z: site.z },
      landmark: true,
    });

    return proposal;
  }

  /**
   * Records an invited clan's vote on a Shared Town proposal. When all participating clans approve,
   * signs an InterClanAgreement and establishes the SharedTown (preserving separate clan ownership).
   */
  public voteOnSharedTownProposal(params: {
    proposalId: string;
    clanId: string;
    approve: boolean;
    day: number;
    tick: number;
    history: HistoryLog;
  }): { proposal: SharedTownProposal; createdTown: SharedTown | null } | null {
    const proposal = this.sharedTownProposals.find((p) => p.id === params.proposalId);
    if (!proposal || proposal.status !== 'pending') return null;
    if (!(params.clanId in proposal.votes)) return null;

    proposal.votes[params.clanId] = params.approve ? 'approved' : 'rejected';

    if (!params.approve) {
      proposal.status = 'rejected';
      return { proposal, createdTown: null };
    }

    const allApproved = Object.values(proposal.votes).every((v) => v === 'approved');
    if (!allApproved) return { proposal, createdTown: null };

    proposal.status = 'approved';
    const participatingClanIds = [proposal.proposerClanId, ...proposal.invitedClanIds];
    const contributions: Record<string, SharedTownContribution> = {};
    for (const cid of participatingClanIds) {
      contributions[cid] = {
        clanId: cid,
        materialsContributed: 0,
        laborHours: 0,
        currencyContributed: 0,
        foodContributed: 0,
      };
    }

    const town: SharedTown = {
      id: `stown_${this.nextSharedTownSeq++}`,
      name: proposal.proposedName,
      participatingClanIds,
      location: { x: proposal.site.x, y: proposal.site.y, z: proposal.site.z },
      siteEvaluation: { ...proposal.site },
      stage: 'agreed',
      districtStage: 'outpost_square',
      foundedDay: params.day,
      contributions,
      publicWorks: [
        {
          id: `pw_${this.nextSharedTownSeq}_sq`,
          kind: 'market_square',
          label: 'Joint Town Square & Survey Markers',
          requiredMaterials: 12,
          contributedMaterials: 0,
          requiredLaborHours: 16,
          completedLaborHours: 0,
          completed: false,
          completedDay: null,
        },
        {
          id: `pw_${this.nextSharedTownSeq}_cistern`,
          kind: 'shared_cistern',
          label: 'Shared Town Cistern & Wellhead',
          requiredMaterials: 16,
          contributedMaterials: 0,
          requiredLaborHours: 20,
          completedLaborHours: 0,
          completed: false,
          completedDay: null,
        },
        {
          id: `pw_${this.nextSharedTownSeq}_hall`,
          kind: 'market_hall',
          label: 'Inter-Clan Market Hall & Stalls',
          requiredMaterials: 24,
          contributedMaterials: 0,
          requiredLaborHours: 32,
          completedLaborHours: 0,
          completed: false,
          completedDay: null,
        },
        {
          id: `pw_${this.nextSharedTownSeq}_hub`,
          kind: 'meeting_hall',
          label: 'Joint Civic Council & Road Hub',
          requiredMaterials: 32,
          contributedMaterials: 0,
          requiredLaborHours: 40,
          completedLaborHours: 0,
          completed: false,
          completedDay: null,
        },
      ],
      marketTradeVolume: 0,
      recurringMarketDays: 0,
      preservesClanOwnership: true,
    };

    this.sharedTowns.push(town);

    // Sign formal shared town agreement & raise mutual diplomatic affinity
    this.signInterClanAgreement({
      type: 'shared_town',
      clanIds: participatingClanIds,
      title: `${town.name} Joint Charter`,
      terms: `Shared commercial & civic town at (${town.location.x}, ${town.location.z}) with conserved clan contributions; each clan retains sovereign identity and private property.`,
      day: params.day,
      tick: params.tick,
      history: params.history,
    });

    for (const aId of participatingClanIds) {
      const ca = this.getClan(aId);
      if (!ca) continue;
      for (const bId of participatingClanIds) {
        if (aId === bId) continue;
        const rel = ca.relations[bId] ?? { affinity: 0.2, status: 'neutral' as const, tradeCount: 0 };
        rel.affinity = Number(clamp(rel.affinity + 0.18, -1, 1).toFixed(2));
        if (rel.affinity >= 0.45) rel.status = 'allied';
        else if (rel.affinity >= 0.2) rel.status = 'friendly';
        ca.relations[bId] = rel;
      }
    }

    return { proposal, createdTown: town };
  }

  /**
   * Records a conserved contribution of materials, labor, currency, or food from a participating clan
   * to a Shared Town's active public work and advances its town/district stage truthfully.
   */
  public contributeToSharedTown(params: {
    townId: string;
    clanId: string;
    materials?: number;
    laborHours?: number;
    currency?: number;
    food?: number;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): { accepted: boolean; stageChanged: boolean; districtStageChanged: boolean; completedWorkLabel?: string } {
    const town = this.sharedTowns.find((t) => t.id === params.townId);
    if (!town || !town.participatingClanIds.includes(params.clanId)) {
      return { accepted: false, stageChanged: false, districtStageChanged: false };
    }
    const ledger = town.contributions[params.clanId] ?? {
      clanId: params.clanId,
      materialsContributed: 0,
      laborHours: 0,
      currencyContributed: 0,
      foodContributed: 0,
    };
    const mat = Math.max(0, Math.round(params.materials ?? 0));
    const labor = Math.max(0, Number((params.laborHours ?? 0).toFixed(2)));
    const cur = Math.max(0, Number((params.currency ?? 0).toFixed(2)));
    const food = Math.max(0, Math.round(params.food ?? 0));

    ledger.materialsContributed += mat;
    ledger.laborHours = Number((ledger.laborHours + labor).toFixed(2));
    ledger.currencyContributed = Number((ledger.currencyContributed + cur).toFixed(2));
    ledger.foodContributed += food;
    town.contributions[params.clanId] = ledger;

    const prevStage = town.stage;
    const prevDistrict = town.districtStage;
    let completedWorkLabel: string | undefined;

    if (town.stage === 'agreed') town.stage = 'surveying';

    const activeWork = town.publicWorks.find((w) => !w.completed);
    if (activeWork) {
      activeWork.contributedMaterials = Math.min(
        activeWork.requiredMaterials,
        activeWork.contributedMaterials + mat
      );
      activeWork.completedLaborHours = Math.min(
        activeWork.requiredLaborHours,
        Number((activeWork.completedLaborHours + labor).toFixed(2))
      );
      if (town.stage === 'surveying' && (activeWork.contributedMaterials > 0 || activeWork.completedLaborHours > 0)) {
        town.stage = 'building';
      }
      if (
        activeWork.contributedMaterials >= activeWork.requiredMaterials &&
        activeWork.completedLaborHours >= activeWork.requiredLaborHours
      ) {
        activeWork.completed = true;
        activeWork.completedDay = params.day;
        completedWorkLabel = activeWork.label;
        params.history?.record({
          tick: params.tick,
          day: params.day,
          category: 'housing',
          title: `${town.name}: ${activeWork.label} Completed`,
          description: `Participating clans completed ${activeWork.label} in ${town.name} through pooled contributions.`,
          clanId: params.clanId,
          location: { x: town.location.x, y: Math.round(town.location.y), z: town.location.z },
          landmark: true,
        });
      }
    }

    const completedCount = town.publicWorks.filter((w) => w.completed).length;
    if (completedCount >= 1) {
      town.stage = 'active';
    }
    if (completedCount >= 4) {
      town.districtStage = 'joint_civic_hub';
    } else if (completedCount >= 3 || town.marketTradeVolume >= 120) {
      town.districtStage = 'commercial_district';
    } else if (completedCount >= 2 || town.recurringMarketDays >= 2) {
      town.districtStage = 'recurring_market';
    } else {
      town.districtStage = 'outpost_square';
    }

    return {
      accepted: true,
      stageChanged: town.stage !== prevStage,
      districtStageChanged: town.districtStage !== prevDistrict,
      completedWorkLabel,
    };
  }

  public signInterClanAgreement(params: {
    type: InterClanAgreement['type'];
    clanIds: string[];
    title: string;
    terms: string;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): InterClanAgreement {
    const agreement: InterClanAgreement = {
      id: `agree_${this.nextAgreementSeq++}`,
      type: params.type,
      clanIds: [...params.clanIds],
      title: params.title,
      terms: params.terms,
      signedDay: params.day,
      active: true,
    };
    this.interClanAgreements.push(agreement);
    params.history?.record({
      tick: params.tick,
      day: params.day,
      category: 'clan',
      title: `Inter-Clan Agreement: ${agreement.title}`,
      description: agreement.terms,
      clanId: params.clanIds[0],
      landmark: true,
    });
    return agreement;
  }

  /**
   * Autonomous Shared Town negotiation & public works progression when contacted clans
   * have sufficient population, surplus construction materials, and friendly relations.
   */
  public stepSharedTowns(params: {
    day: number;
    tick: number;
    inhabitants: Inhabitant[];
    getGroundY: (x: number, z: number) => number;
    consumeClanMaterials: (clanId: string, maxUnits: number) => number;
    history: HistoryLog;
  }): void {
    const { day, tick, inhabitants, getGroundY, consumeClanMaterials, history } = params;

    // 1. Evaluate pending proposals from invited clans based on diplomatic affinity
    for (const prop of this.sharedTownProposals) {
      if (prop.status !== 'pending') continue;
      for (const invitedId of prop.invitedClanIds) {
        if (prop.votes[invitedId] !== 'pending') continue;
        const clan = this.getClan(invitedId);
        const proposer = this.getClan(prop.proposerClanId);
        const rel = clan?.relations[prop.proposerClanId];
        const clanMembers = inhabitants.filter((a) => a.alive && a.clanId === invitedId);
        const hungerPressure = clanMembers.length > 0
          ? clanMembers.reduce((sum, a) => sum + a.hunger, 0) / clanMembers.length / 100
          : 0.5;
        const diplomacyScore = scoreDiplomaticOpening({
          affinity: rel?.affinity ?? 0.15,
          trust: Math.max(0, Math.min(1, ((rel?.affinity ?? 0.15) + 1) / 2)),
          sharedInterests: Math.min(1, ((rel?.tradeCount ?? 0) * 0.12) + (proposer ? 0.2 : 0)),
          scarcityPressure: hungerPressure,
          aggression: 1 - (clan?.personality?.diplomacy ?? 0.5),
          recentConflict: rel?.status === 'rival' ? 0.8 : 0,
        });
        const approve = diplomacyScore >= 0;
        this.voteOnSharedTownProposal({
          proposalId: prop.id,
          clanId: invitedId,
          approve,
          day,
          tick,
          history,
        });
      }
    }

    // 2. Propose new shared town when two contacted clans both have >= 6 living members & positive affinity
    if (this.sharedTowns.length < 4 && this.clans.length >= 2) {
      const livingCountByClan = new Map<string, number>();
      for (let i = 0; i < inhabitants.length; i++) {
        const a = inhabitants[i];
        if (a.alive && a.clanId) {
          livingCountByClan.set(a.clanId, (livingCountByClan.get(a.clanId) ?? 0) + 1);
        }
      }
      for (const clanA of this.clans) {
        if ((livingCountByClan.get(clanA.id) ?? 0) < 6) continue;
        for (const partnerId of clanA.discoveredClanIds ?? []) {
          if (partnerId <= clanA.id) continue;
          if ((livingCountByClan.get(partnerId) ?? 0) < 6) continue;
          const rel = clanA.relations[partnerId];
          if (!rel) continue;
          const clanB = this.getClan(partnerId);
          const membersA = inhabitants.filter((a) => a.alive && a.clanId === clanA.id);
          const membersB = inhabitants.filter((a) => a.alive && a.clanId === partnerId);
          const scarcityA = membersA.length ? membersA.reduce((sum, a) => sum + a.hunger, 0) / membersA.length / 100 : 0.5;
          const scarcityB = membersB.length ? membersB.reduce((sum, a) => sum + a.hunger, 0) / membersB.length / 100 : 0.5;
          const openingScore = scoreDiplomaticOpening({
            affinity: rel.affinity,
            trust: Math.max(0, Math.min(1, (rel.affinity + 1) / 2)),
            sharedInterests: Math.min(1, rel.tradeCount * 0.12 + 0.2),
            scarcityPressure: (scarcityA + scarcityB) / 2,
            aggression: 1 - (((clanA.personality?.diplomacy ?? 0.5) + (clanB?.personality?.diplomacy ?? 0.5)) / 2),
            recentConflict: rel.status === 'rival' ? 0.8 : 0,
          });
          if (openingScore < 0) continue;
          this.proposeSharedTown({
            proposerClanId: clanA.id,
            partnerClanIds: [partnerId],
            day,
            tick,
            getGroundY,
            history,
          });
          break;
        }
      }
    }

    // 3. Participating clans contribute real conserved materials & labor toward joint public works
    for (const town of this.sharedTowns) {
      const nextWork = town.publicWorks.find((w) => !w.completed);
      if (nextWork) {
        for (const cid of town.participatingClanIds) {
          const livingAdults = inhabitants.filter(
            (a) => a.alive && a.clanId === cid && (a.lifeStage === 'adult' || a.lifeStage === 'adolescent')
          ).length;
          if (livingAdults < 2) continue;
          const remainingMat = Math.max(0, nextWork.requiredMaterials - nextWork.contributedMaterials);
          const consumed = remainingMat > 0 ? consumeClanMaterials(cid, Math.min(2, remainingMat)) : 0;
          const labor = Math.min(4, livingAdults * 0.45);
          if (consumed > 0 || labor > 0) {
            this.contributeToSharedTown({
              townId: town.id,
              clanId: cid,
              materials: consumed,
              laborHours: labor,
              day,
              tick,
              history,
            });
          }
        }
      } else if (town.stage === 'active') {
        // Active shared towns host recurring markets every 15 canonical days
        if (day % 15 === 0) {
          town.recurringMarketDays += 1;
          town.marketTradeVolume += town.participatingClanIds.length * 14;
          if (town.districtStage === 'outpost_square' && town.recurringMarketDays >= 2) {
            town.districtStage = 'recurring_market';
          } else if (town.districtStage === 'recurring_market' && town.marketTradeVolume >= 120) {
            town.districtStage = 'commercial_district';
          }
        }
      }
    }
  }

  public getPopulationHealthDashboard(
    inhabitants: Inhabitant[],
    stockpiles: Stockpile[],
    properties: Array<{ completed: boolean; ownerHouseholdId: string | null; capacity: number }>
  ): PopulationHealthDashboard {
    const living: Inhabitant[] = [];
    const deceased: Inhabitant[] = [];
    const ageDistribution = { infants: 0, children: 0, adolescents: 0, adults: 0, elders: 0 };
    let activePregnancies = 0;
    let sumHealth = 0;
    let sumHydration = 0;
    let sumHunger = 0;

    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive) {
        deceased.push(a);
        continue;
      }
      living.push(a);
      sumHealth += a.health;
      sumHydration += a.hydration;
      sumHunger += a.hunger;
      if (a.pregnancy) activePregnancies++;
      if (a.lifeStage === 'infant') ageDistribution.infants++;
      else if (a.lifeStage === 'child') ageDistribution.children++;
      else if (a.lifeStage === 'adolescent') ageDistribution.adolescents++;
      else if (a.lifeStage === 'elder') ageDistribution.elders++;
      else ageDistribution.adults++;
    }

    const n = Math.max(1, living.length);
    const avgHealth = Number((sumHealth / n).toFixed(1));
    const avgHydration = Number((sumHydration / n).toFixed(1));
    const avgHunger = Number((sumHunger / n).toFixed(1));

    const deathCauseBreakdown: Record<DeathCauseCategory, number> = {
      starvation: 0,
      dehydration: 0,
      exposure: 0,
      illness: 0,
      injury: 0,
      predation: 0,
      childbirth: 0,
      old_age: 0,
      combat: 0,
      other: 0,
    };
    for (let i = 0; i < this.deathRecords.length; i++) {
      const cat = this.deathRecords[i].causeCategory;
      deathCauseBreakdown[cat] = (deathCauseBreakdown[cat] ?? 0) + 1;
    }

    let totalFood = 0;
    const foodByClan = new Map<string, number>();
    for (let i = 0; i < stockpiles.length; i++) {
      const sp = stockpiles[i];
      const f = getTotalEdibleCount(sp.inventory);
      totalFood += f;
      if (sp.clanId) foodByClan.set(sp.clanId, (foodByClan.get(sp.clanId) ?? 0) + f);
    }
    for (let i = 0; i < this.households.length; i++) {
      const hh = this.households[i];
      const f = getTotalEdibleCount(hh.inventory);
      totalFood += f;
      if (hh.clanId) foodByClan.set(hh.clanId, (foodByClan.get(hh.clanId) ?? 0) + f);
    }
    for (let i = 0; i < living.length; i++) {
      totalFood += getTotalEdibleCount(living[i].inventory);
    }

    const totalBeds = properties.reduce((acc, p) => acc + (p.completed ? p.capacity : 0), 0);
    const foodSecurityScore = Math.round(clamp((totalFood / Math.max(1, living.length * 3)) * 100, 0, 100));
    const waterSecurityScore = Math.round(clamp(avgHydration, 0, 100));
    const shelterSecurityScore = Math.round(clamp((totalBeds / Math.max(1, living.length)) * 100, 0, 100));

    const clanBreakdown = this.clans.map((clan) => {
      const clanLiving = living.filter((a) => a.clanId === clan.id);
      const clanDeceased = deceased.filter((a) => a.clanId === clan.id);
      const births = inhabitants.filter((a) => a.clanId === clan.id && a.generation > 1).length;
      const clanAvgHealth =
        clanLiving.length > 0
          ? Number((clanLiving.reduce((s, a) => s + a.health, 0) / clanLiving.length).toFixed(1))
          : 0;
      const avgSize =
        clanLiving.length > 0
          ? Number(
              (
                clanLiving.reduce((s, a) => s + (a.biologicalDevelopment?.sizeMultiplier ?? 1), 0) /
                clanLiving.length
              ).toFixed(2)
            )
          : 1;
      return {
        clanId: clan.id,
        clanName: clan.name,
        living: clanLiving.length,
        births,
        deaths: clanDeceased.length,
        foodStored: foodByClan.get(clan.id) ?? 0,
        avgHealth: clanAvgHealth,
        avgSizeMultiplier: avgSize,
      };
    });

    const activeHouseholds = this.households.filter((hh) =>
      hh.memberIds.some((id) => living.some((a) => a.id === id))
    ).length;

    return {
      totalLiving: living.length,
      totalDeceased: deceased.length,
      totalBirths: this.totalBirths,
      totalDeaths: this.totalDeaths,
      netGrowth: this.totalBirths - this.totalDeaths,
      activeHouseholds,
      activeClans: clanBreakdown.filter((c) => c.living > 0).length,
      dependentsCount: ageDistribution.infants + ageDistribution.children,
      activePregnancies,
      ageDistribution,
      deathCauseBreakdown,
      avgHealth,
      avgHydration,
      avgHunger,
      foodSecurityScore,
      waterSecurityScore,
      shelterSecurityScore,
      clanBreakdown,
      recentDeaths: this.deathRecords.slice(-20).reverse(),
    };
  }

  public exportState(): SerializedSocietyState {
    return {
      households: JSON.parse(JSON.stringify(this.households)),
      clans: JSON.parse(JSON.stringify(this.clans)),
      sharedTowns: JSON.parse(JSON.stringify(this.sharedTowns)),
      sharedTownProposals: JSON.parse(JSON.stringify(this.sharedTownProposals)),
      interClanAgreements: JSON.parse(JSON.stringify(this.interClanAgreements)),
      deathRecords: JSON.parse(JSON.stringify(this.deathRecords)),
      nextChildSeq: this.nextChildSeq,
      nextHouseholdSeq: this.nextHouseholdSeq,
      nextClanSeq: this.nextClanSeq,
      nextSharedTownSeq: this.nextSharedTownSeq,
      nextProposalSeq: this.nextProposalSeq,
      nextAgreementSeq: this.nextAgreementSeq,
      totalBirths: this.totalBirths,
      totalDeaths: this.totalDeaths,
      rngState: this.rngState,
    };
  }

  public importState(data: SerializedSocietyState | null | undefined, inhabitants: Inhabitant[], day: number, history: HistoryLog): void {
    if (!data) {
      this.households = [];
      this.clans = [];
      this.sharedTowns = [];
      this.sharedTownProposals = [];
      this.interClanAgreements = [];
      this.deathRecords = [];
      this.totalBirths = 0;
      this.totalDeaths = 0;
      this.initializeForFounders(inhabitants, day, history);
      return;
    }
    this.households = JSON.parse(JSON.stringify(data.households ?? []));
    this.clans = JSON.parse(JSON.stringify(data.clans ?? [])).map((c: Clan) => ({
      ...c,
      discoveredClanIds: Array.isArray(c.discoveredClanIds)
        ? c.discoveredClanIds
        : Object.keys(c.relations ?? {}),
    }));
    this.sharedTowns = JSON.parse(JSON.stringify(data.sharedTowns ?? []));
    this.sharedTownProposals = JSON.parse(JSON.stringify(data.sharedTownProposals ?? []));
    this.interClanAgreements = JSON.parse(JSON.stringify(data.interClanAgreements ?? []));
    this.deathRecords = JSON.parse(JSON.stringify(data.deathRecords ?? []));
    this.nextChildSeq = Number(data.nextChildSeq ?? 1);
    this.nextHouseholdSeq = Number(data.nextHouseholdSeq ?? this.households.length + 1);
    this.nextClanSeq = Number(data.nextClanSeq ?? this.clans.length + 1);
    this.nextSharedTownSeq = Number(data.nextSharedTownSeq ?? this.sharedTowns.length + 1);
    this.nextProposalSeq = Number(data.nextProposalSeq ?? this.sharedTownProposals.length + 1);
    this.nextAgreementSeq = Number(data.nextAgreementSeq ?? this.interClanAgreements.length + 1);
    this.totalBirths = Number(data.totalBirths ?? 0);
    this.totalDeaths = Number(data.totalDeaths ?? 0);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
    // Ensure any unassigned founders get a household on migration
    this.initializeForFounders(inhabitants, day, history);
  }
}
