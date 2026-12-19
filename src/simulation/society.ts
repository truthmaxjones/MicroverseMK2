/**
 * Biology, Genetics, Life Stages, Reproduction, Households, Genealogy & Natural Clan Emergence.
 *
 * Every relationship, birth, death, household, and clan arises strictly from simulated interactions,
 * resources, kinship, and life history — never scripted spawns or fake groupings.
 */

import {
  Inhabitant,
  GeneticsProfile,
  Sex,
  computeCarryCapacityKg,
  computeLifeStage,
  computeWorkMultiplier,
  hydratePersistentPlan,
} from './inhabitants';
import { MaterialId } from './materials';
import { Inventory, createInventory, getTotalEdibleCount } from './inventory';
import { DAYS_PER_YEAR, HistoryLog } from './history';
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
export const GESTATION_DAYS = 3.2;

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
}

export interface SerializedSocietyState {
  households: Household[];
  clans: Clan[];
  nextChildSeq: number;
  nextHouseholdSeq: number;
  nextClanSeq: number;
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
  public totalBirths = 0;
  public totalDeaths = 0;

  private nextChildSeq = 1;
  private nextHouseholdSeq = 1;
  private nextClanSeq = 1;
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
        leaderId: leader.id,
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

    // 1. Aging, developmental growth, pregnancy progress, & natural mortality
    for (const agent of living) {
      const prevStage = agent.lifeStage;
      const ageDeltaYears = dtDays / DAYS_PER_YEAR;
      agent.ageYears = Number((agent.ageYears + ageDeltaYears).toFixed(3));
      agent.lifeStage = computeLifeStage(agent.ageYears);

      // Physical maturation from infant -> child -> adolescent -> adult
      // plus sustained biological development (1.0x..5.0x) and decoupled mental development
      this.updateDevelopmentalBody(agent, dtDays, activeBioConfig);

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

      // Natural mortality curve past expected lifespan (avoids arbitrary sudden young deaths)
      if (agent.ageYears >= agent.expectedLifespanYears - 4) {
        const overYears = Math.max(0, agent.ageYears - (agent.expectedLifespanYears - 4));
        const dailyRisk = 0.004 + Math.pow(overYears / 10, 2.2) * 0.08 * (1.2 - agent.health / 160);
        if (this.rand() < dailyRisk * dtDays) {
          this.handleInhabitantDeath(
            agent,
            'Old age',
            dayCount,
            tick,
            inhabitants,
            history,
            onDeathTransferProperties,
            agentById
          );
        }
      }
    }

    // Handle any deaths that occurred from starvation/dehydration/fall damage during physiology ticks
    for (let i = 0; i < inhabitants.length; i++) {
      const agent = inhabitants[i];
      if (!agent.alive && agent.deathDay === null) {
        const cause =
          agent.hydration <= 5
            ? 'Dehydration'
            : agent.hunger >= 90
            ? 'Starvation'
            : 'Injury and exhaustion';
        this.handleInhabitantDeath(
          agent,
          cause,
          dayCount,
          tick,
          inhabitants,
          history,
          onDeathTransferProperties,
          agentById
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
        const bondGain =
          0.045 *
          compat *
          earlyClanCohesion *
          effSocialDtDays *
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
          const partnerChance = 0.38 * earlyClanCohesion * effSocialDtDays;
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
          dayCount - mother.lastBirthDay < 4.5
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
          dtDays;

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
              if (ddx * ddx + ddz * ddz > FIRST_CONTACT_SQ) continue;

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
    bioConfig: BiologicalDevelopmentConfig = DEFAULT_BIOLOGICAL_CONFIG
  ): void {
    const g = agent.genetics;
    if (!agent.biologicalDevelopment) {
      agent.biologicalDevelopment = createBaselineBiologicalDevelopment(
        g.staturePotentialM,
        g.sizeDevelopmentPotential ?? 1.0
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
    agentById?: Map<string, Inhabitant>
  ): void {
    if (deceased.deathDay !== null) return;
    const lookup = (id: string | null | undefined): Inhabitant | undefined =>
      !id ? undefined : agentById ? agentById.get(id) : inhabitants.find((a) => a.id === id);

    deceased.alive = false;
    deceased.deathDay = day;
    deceased.deathCause = cause;
    deceased.pregnancy = null;
    deceased.currentAction = 'IDLE';
    deceased.goalReason = `Deceased (${cause})`;
    if (deceased.activePlan) {
      deceased.activePlan.status = 'invalidated';
      deceased.activePlan.invalidationReason = `Deceased (${cause})`;
    }
    this.totalDeaths += 1;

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

      // Leadership succession if leader died
      const curLeader = clan.leaderId ? agentById.get(clan.leaderId) : undefined;
      if (!curLeader || !curLeader.alive) {
        let successor: Inhabitant | null = null;
        for (let i = 0; i < livingMembers.length; i++) {
          const m = livingMembers[i];
          if (m.ageYears >= 16 && (!successor || m.ageYears > successor.ageYears)) {
            successor = m;
          }
        }
        if (!successor) successor = livingMembers[0];
        if (successor) {
          clan.leaderId = successor.id;
          history.record({
            tick,
            day,
            category: 'clan',
            title: `${successor.name} Leads ${clan.name}`,
            description: `${successor.name} assumed leadership of ${clan.name}.`,
            involvedAgentIds: [successor.id],
            clanId: clan.id,
          });
        }
      }
    }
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

  public exportState(): SerializedSocietyState {
    return {
      households: JSON.parse(JSON.stringify(this.households)),
      clans: JSON.parse(JSON.stringify(this.clans)),
      nextChildSeq: this.nextChildSeq,
      nextHouseholdSeq: this.nextHouseholdSeq,
      nextClanSeq: this.nextClanSeq,
      totalBirths: this.totalBirths,
      totalDeaths: this.totalDeaths,
      rngState: this.rngState,
    };
  }

  public importState(data: SerializedSocietyState | null | undefined, inhabitants: Inhabitant[], day: number, history: HistoryLog): void {
    if (!data) {
      this.households = [];
      this.clans = [];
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
    this.nextChildSeq = Number(data.nextChildSeq ?? 1);
    this.nextHouseholdSeq = Number(data.nextHouseholdSeq ?? this.households.length + 1);
    this.nextClanSeq = Number(data.nextClanSeq ?? this.clans.length + 1);
    this.totalBirths = Number(data.totalBirths ?? 0);
    this.totalDeaths = Number(data.totalDeaths ?? 0);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
    // Ensure any unassigned founders get a household on migration
    this.initializeForFounders(inhabitants, day, history);
  }
}
