/**
 * Six-Clan Weekly Wish Council & Causal Intervention System (Phase A & B).
 *
 * Every completed simulated week (7 simulated days = 168 hours = 5 real minutes at 1x),
 * each of the 6 founding clans submits exactly 3 grounded wishes (18 wishes per week)
 * derived directly from that clan's live survival, housing, fuel/fire, agriculture,
 * livestock, aquatic/fishing, tools/crafting, knowledge, environment, and cultural conditions.
 *
 * Design Guarantees:
 * - Tied strictly to authoritative simulated week numbers (never duplicates on save/load or catch-up).
 * - Never auto-accepts or auto-declines; player explicitly chooses Accept, Decline, Ignore,
 *   Accept All Pending, or Decline All Pending (with confirmation for extraordinary wishes).
 * - Full status taxonomy: pending | accepted | declined | ignored | executing | completed | partially_completed | failed.
 * - Causal Intervention Queue & Ledger: every accepted wish enqueues a tracked intervention with
 *   stable ID, source ledger, real physical effects, conservation, and idempotent execution.
 */

import { MaterialId, getMaterial } from './materials';
import type { Clan, Household, SocietySystem } from './society';
import type { Inhabitant, AgentGoalType } from './inhabitants';
import type { Stockpile } from './inventory';
import { getItemCount, getTotalEdibleCount } from './inventory';
import type { HousingSystem } from './housing';
import type { KnowledgeId, KnowledgeSystem } from './knowledge';
import type { FireSystem } from './fire';
import type { AnimalSpeciesId, FaunaSystem } from './fauna';
import type { AgricultureSystem } from './agriculture';
import type { CraftingAndToolsSystem, ToolTypeId } from './crafting';
import type { HistoryLog } from './history';

export type WishStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'ignored'
  | 'executing'
  | 'completed'
  | 'partially_completed'
  | 'failed';

export type WishUrgency = 'low' | 'normal' | 'high' | 'urgent';

export type WishCategory =
  | 'survival'
  | 'shelter'
  | 'fire'
  | 'agriculture'
  | 'livestock'
  | 'knowledge'
  | 'community'
  | 'economy'
  | 'tools'
  | 'environment'
  | 'culture'
  | 'exploration'
  | 'extraordinary';

export type WishInterventionKind =
  | 'resource_delivery'
  | 'tool_grant'
  | 'knowledge_opportunity'
  | 'animal_introduction'
  | 'fish_stocking'
  | 'rain_weather'
  | 'fertile_soil'
  | 'treasury_grant'
  | 'invention_trial'
  | 'crop_seeds'
  | 'inter_clan_aid';

export interface WishResourceGrant {
  materialId: MaterialId;
  quantity: number;
}

export interface WishInterventionPayload {
  items?: WishResourceGrant[];
  toolType?: ToolTypeId;
  knowledgeId?: KnowledgeId;
  animalSpecies?: AnimalSpeciesId;
  treasuryAmount?: number;
  rainDurationDays?: number;
  moistureBoost?: number;
  soilFertilityBoost?: number;
  fishCount?: number;
  targetClanId?: string;
}

export interface WishIntervention {
  id: string;
  wishId: string;
  clanId: string;
  clanName: string;
  kind: WishInterventionKind;
  label: string;
  payload: WishInterventionPayload;
  queuedDay: number;
  queuedTick: number;
  status: 'queued' | 'executing' | 'completed' | 'partially_completed' | 'failed';
  executedDay: number | null;
  executedTick: number | null;
  expiresDay?: number | null;
  resultSummary: string | null;
  failureReason: string | null;
}

export interface ClanWish {
  id: string;
  week: number;
  dayIssued: number;
  clanId: string;
  clanName: string;
  clanColorHex: string;
  slotIndex: 1 | 2 | 3;
  category: WishCategory;
  urgency: WishUrgency;
  extraordinary: boolean;
  title: string;
  requestText: string;
  rationale: string;
  involvedPeople: string[];
  involvedHouseholdIds: string[];
  location: { x: number; y: number; z: number };
  resourceRequirements: string;
  grantedItems: WishResourceGrant[];
  interventionKind: WishInterventionKind;
  interventionPayload?: WishInterventionPayload;
  goalFocusBias?: Partial<Record<AgentGoalType, number>>;
  acceptEffectText: string;
  declineEffectText: string;
  ignoreEffectText: string;
  status: WishStatus;
  respondedDay: number | null;
  respondedTick: number | null;
  interventionId: string | null;
  outcomeEvaluated: boolean;
  outcomeSummary: string | null;
}

export interface WeeklyWishCouncil {
  week: number;
  issuedDay: number;
  season: string;
  wishes: ClanWish[];
}

export interface ClanFocusModifier {
  clanId: string;
  expiresDay: number;
  biases: Partial<Record<AgentGoalType, number>>;
  sourceWishId: string;
  reason: string;
}

export interface SerializedWishCouncilState {
  lastGeneratedWeek: number;
  councils: WeeklyWishCouncil[];
  activeFocusModifiers: ClanFocusModifier[];
  interventions?: WishIntervention[];
  clanTrustScores: Record<string, number>;
  totalAccepted: number;
  totalDeclined: number;
  totalIgnored: number;
  nextInterventionSeq?: number;
}

export interface WishGenerationContext {
  week: number;
  dayCount: number;
  tick: number;
  season: string;
  society: SocietySystem;
  inhabitants: Inhabitant[];
  stockpiles: Stockpile[];
  housing: HousingSystem;
  knowledge: KnowledgeSystem;
  fire: FireSystem;
  fauna: FaunaSystem;
  agriculture: AgricultureSystem;
  crafting?: CraftingAndToolsSystem;
  history: HistoryLog;
}

export interface InterventionExecutionHandlers {
  deliverCarePackage: (
    clanId: string | null,
    items: Array<{ materialId: MaterialId; quantity: number }>
  ) => { delivered: boolean; totalItemsAdded: number; reason?: string };
  grantPhysicalTool?: (clanId: string, toolType: ToolTypeId, wishId: string) => { ok: boolean; summary: string };
  triggerRainWeather?: (clanId: string, moistureBoost: number, durationDays: number) => { ok: boolean; summary: string };
  enrichClanSoil?: (clanId: string, fertilityBoost: number) => { ok: boolean; summary: string };
  introduceAnimalPair?: (clanId: string, species: AnimalSpeciesId) => { ok: boolean; summary: string };
  stockFishNearClan?: (clanId: string, count: number) => { ok: boolean; summary: string };
  grantTreasuryFunds?: (clanId: string, amount: number, reason: string) => { ok: boolean; summary: string };
  grantKnowledgeInsight?: (clanId: string, knowledgeId: KnowledgeId) => { ok: boolean; summary: string };
}

interface WishCandidate {
  key: string;
  priority: number;
  category: WishCategory;
  urgency: WishUrgency;
  extraordinary?: boolean;
  title: string;
  requestText: string;
  rationale: string;
  resourceRequirements: string;
  grantedItems: WishResourceGrant[];
  interventionKind: WishInterventionKind;
  interventionPayload?: WishInterventionPayload;
  goalFocusBias?: Partial<Record<AgentGoalType, number>>;
  acceptEffectText: string;
  declineEffectText: string;
  ignoreEffectText: string;
}

export class WishCouncilSystem {
  public lastGeneratedWeek = 0;
  public councils: WeeklyWishCouncil[] = [];
  public activeFocusModifiers: ClanFocusModifier[] = [];
  public interventions: WishIntervention[] = [];
  /** Per-clan trust score (-100..+100) shaped by benefactor decisions */
  public clanTrustScores: Record<string, number> = {};
  public totalAccepted = 0;
  public totalDeclined = 0;
  public totalIgnored = 0;
  private nextInterventionSeq = 1;

  public getPendingWishes(): ClanWish[] {
    const out: ClanWish[] = [];
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') out.push(w);
      }
    }
    return out;
  }

  public getPendingCount(): number {
    let count = 0;
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') count++;
      }
    }
    return count;
  }

  public getPendingExtraordinaryCount(): number {
    let count = 0;
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending' && w.extraordinary) count++;
      }
    }
    return count;
  }

  public getLatestCouncil(): WeeklyWishCouncil | null {
    return this.councils.length > 0 ? this.councils[this.councils.length - 1] : null;
  }

  public getWishById(wishId: string): ClanWish | undefined {
    for (const c of this.councils) {
      const found = c.wishes.find((w) => w.id === wishId);
      if (found) return found;
    }
    return undefined;
  }

  /**
   * Generates a Weekly Wish Council for `ctx.week` if and only if it has not yet been generated.
   * Produces exactly 3 grounded wishes per clan (18 total for 6 founding clans).
   */
  public generateWeeklyCouncil(ctx: WishGenerationContext): WeeklyWishCouncil | null {
    if (ctx.week <= 0 || ctx.week <= this.lastGeneratedWeek) return null;
    if (this.councils.some((c) => c.week === ctx.week)) {
      this.lastGeneratedWeek = Math.max(this.lastGeneratedWeek, ctx.week);
      return null;
    }

    this.evaluatePastWishOutcomes(ctx);

    const wishes: ClanWish[] = [];
    const clans = ctx.society.clans;

    for (let cIdx = 0; cIdx < clans.length; cIdx++) {
      const clan = clans[cIdx];
      const clanWishes = this.buildThreeWishesForClan(clan, cIdx, ctx);
      wishes.push(...clanWishes);
    }

    const council: WeeklyWishCouncil = {
      week: ctx.week,
      issuedDay: ctx.dayCount,
      season: ctx.season,
      wishes,
    };

    this.councils.push(council);
    this.lastGeneratedWeek = ctx.week;

    // Prune expired focus modifiers
    this.activeFocusModifiers = this.activeFocusModifiers.filter((m) => m.expiresDay >= ctx.dayCount);

    ctx.history.record({
      tick: ctx.tick,
      day: ctx.dayCount,
      category: 'wish',
      title: `Week ${ctx.week} Wish Council Convened`,
      description: `${clans.length} clans submitted ${wishes.length} grounded wishes (${ctx.season}) covering survival, tools, farming, environment, and discovery.`,
      involvedAgentIds: clans.map((c) => c.leaderId).filter((id): id is string => Boolean(id)),
      landmark: ctx.week === 1,
    });

    return council;
  }

  private buildThreeWishesForClan(
    clan: Clan,
    clanIndex: number,
    ctx: WishGenerationContext
  ): ClanWish[] {
    const members = ctx.inhabitants.filter((a) => a.alive && a.clanId === clan.id);
    const households: Household[] = ctx.society.households.filter((h) => h.clanId === clan.id);
    const stockpile = ctx.stockpiles.find((s) => s.clanId === clan.id) ?? ctx.stockpiles[0] ?? null;

    const totalFood =
      (stockpile ? getTotalEdibleCount(stockpile.inventory) : 0) +
      households.reduce((s, h) => s + getTotalEdibleCount(h.inventory), 0) +
      members.reduce((s, a) => s + getTotalEdibleCount(a.inventory), 0);
    const totalWood =
      (stockpile ? getItemCount(stockpile.inventory, MaterialId.WOOD) : 0) +
      households.reduce((s, h) => s + getItemCount(h.inventory, MaterialId.WOOD), 0);
    const totalStone =
      (stockpile ? getItemCount(stockpile.inventory, MaterialId.RAW_STONE) : 0) +
      households.reduce((s, h) => s + getItemCount(h.inventory, MaterialId.RAW_STONE), 0);
    const totalFuel =
      (stockpile
        ? getItemCount(stockpile.inventory, MaterialId.FIREWOOD) +
          getItemCount(stockpile.inventory, MaterialId.BRANCHES)
        : 0) +
      households.reduce(
        (s, h) =>
          s +
          getItemCount(h.inventory, MaterialId.FIREWOOD) +
          getItemCount(h.inventory, MaterialId.BRANCHES),
        0
      );
    const totalSeeds =
      (stockpile ? getItemCount(stockpile.inventory, MaterialId.SEEDS) : 0) +
      households.reduce((s, h) => s + getItemCount(h.inventory, MaterialId.SEEDS), 0);

    const activeHomes = ctx.housing.properties.filter(
      (p) =>
        p.type !== 'market_stall' &&
        p.ownerHouseholdId &&
        households.some((h) => h.id === p.ownerHouseholdId)
    );
    const completedHomes = activeHomes.filter((p) => p.completed);
    const incompleteHomes = activeHomes.filter((p) => !p.completed);
    const clanHearths = ctx.fire.hearths.filter((h) => h.clanId === clan.id);
    const clanPlots = ctx.agriculture.plots.filter((p) => p.clanId === clan.id);
    const dryPlots = clanPlots.filter((p) => p.moisture < 0.45);
    const poorSoilPlots = clanPlots.filter((p) => p.soilFertility < 0.52);
    const clanLivestock = ctx.fauna.animals.filter(
      (a) => a.alive && a.domesticated && a.clanId === clan.id
    );
    const clanTools = ctx.crafting ? ctx.crafting.getClanTools(clan.id, false) : [];
    const knowsFireMaking = ctx.knowledge.clanKnows(clan.id, 'fire_making');
    const knowsCooking = ctx.knowledge.clanKnows(clan.id, 'hearth_cooking');
    const knowsFarming = ctx.knowledge.clanKnows(clan.id, 'seed_cultivation');
    const knowsDomestication = ctx.knowledge.clanKnows(clan.id, 'animal_domestication');
    const hungryMembers = members.filter((a) => a.hunger > 45).length;
    const childrenCount = members.filter(
      (a) => a.lifeStage === 'infant' || a.lifeStage === 'child'
    ).length;

    const avgCuriosity =
      members.length > 0
        ? members.reduce((s, m) => s + m.personality.curiosity, 0) / members.length
        : 0.55;
    const avgAmbition =
      members.length > 0
        ? members.reduce((s, m) => s + (m.personality.ambition ?? 0.5), 0) / members.length
        : 0.5;

    const involvedPeople =
      members.length > 0
        ? members.slice(0, 4).map((m) => m.name)
        : [`${clan.name} Elders`];
    const involvedHouseholdIds = households.map((h) => h.id);
    const loc = stockpile
      ? { ...stockpile.position }
      : {
          x: Math.round(clan.territoryCenter.x),
          y: 17,
          z: Math.round(clan.territoryCenter.z),
        };

    const candidates: WishCandidate[] = [];

    // 1. Food & winter provisions wish
    const foodNeed = Math.max(8, members.length * 4);
    const foodUrgent = totalFood < Math.max(5, members.length * 2) || hungryMembers >= 2;
    candidates.push({
      key: 'food_provisions',
      priority:
        (totalFood < foodNeed ? 92 : 42) +
        hungryMembers * 14 +
        (ctx.season === 'Autumn' || ctx.season === 'Winter' ? 16 : 0),
      category: 'survival',
      urgency: foodUrgent ? 'urgent' : totalFood < foodNeed ? 'high' : 'normal',
      title: totalFood < foodNeed ? 'Emergency Food Stores' : 'Seasonal Pantry Buffer',
      requestText:
        totalFood < foodNeed
          ? `Send emergency rations (6 berries, 4 harvested crops) to tide ${clan.name} over while foragers replenish stores.`
          : `Bolster ${clan.name}'s pantry ahead of ${ctx.season} with 4 berries, 3 legumes, and 3 vegetables.`,
      rationale: `${clan.name} currently holds ${totalFood} edible units across ${members.length} residents (${hungryMembers} hungry) during ${ctx.season}.`,
      resourceRequirements: totalFood < foodNeed ? '6 Wild Berries, 4 Harvested Crops' : '4 Berries, 3 Legumes, 3 Vegetables',
      grantedItems:
        totalFood < foodNeed
          ? [
              { materialId: MaterialId.BERRIES, quantity: 6 },
              { materialId: MaterialId.HARVESTED_CROP, quantity: 4 },
            ]
          : [
              { materialId: MaterialId.BERRIES, quantity: 4 },
              { materialId: MaterialId.LEGUMES, quantity: 3 },
              { materialId: MaterialId.VEGETABLES, quantity: 3 },
            ],
      interventionKind: 'resource_delivery',
      goalFocusBias: { GATHER_FOOD: 12 },
      acceptEffectText: 'Queues a real provision delivery to the clan stockpile and steadies nutrition.',
      declineEffectText: 'Clan shifts more labor into local foraging, fishing, and rationing.',
      ignoreEffectText: 'No aid arrives; food supply remains entirely self-managed.',
    });

    // 2. Physical Tool & Workshop request
    const neededTool: ToolTypeId =
      !clanTools.some((t) => t.type === 'stone_axe')
        ? 'stone_axe'
        : !clanTools.some((t) => t.type === 'stone_hoe') && clanPlots.length > 0
        ? 'stone_hoe'
        : !clanTools.some((t) => t.type === 'clay_pot') && clanHearths.length > 0
        ? 'clay_pot'
        : !clanTools.some((t) => t.type === 'fishing_net')
        ? 'fishing_net'
        : 'stone_knife';
    const toolLabelMap: Record<ToolTypeId, string> = {
      stone_axe: 'Hafted Stone Axe',
      stone_hoe: 'Stone Tilling Hoe',
      stone_knife: 'Flaked Stone Knife',
      wooden_spear: 'Stone-Tipped Spear',
      clay_pot: 'Fired Cooking Pot',
      woven_basket: 'Woven Carry Basket',
      fishing_net: 'Knotted Fishing Net',
      wooden_cart: 'Two-Wheel Hand Cart',
      copper_axe: 'Cast Copper Axe',
    };
    candidates.push({
      key: 'physical_tool_request',
      priority: (clanTools.length === 0 ? 80 : clanTools.length < 3 ? 64 : 38) + Math.round(avgAmbition * 12),
      category: 'tools',
      urgency: clanTools.length === 0 ? 'high' : 'normal',
      title: `Craft & Supply a ${toolLabelMap[neededTool]}`,
      requestText: `Provide a durable ${toolLabelMap[neededTool]} and 2 starter crafting materials so ${clan.name} workers can work faster and study its joinery.`,
      rationale: `${clan.name} currently owns ${clanTools.length} physical tool(s) across ${members.length} residents.`,
      resourceRequirements: `1 Physical ${toolLabelMap[neededTool]} + 2 Raw Stone`,
      grantedItems: [{ materialId: MaterialId.RAW_STONE, quantity: 2 }],
      interventionKind: 'tool_grant',
      interventionPayload: {
        toolType: neededTool,
        items: [{ materialId: MaterialId.RAW_STONE, quantity: 2 }],
      },
      goalFocusBias: { CRAFT_TOOL: 16, GATHER_WOOD: 6 },
      acceptEffectText: `Delivers a real persistent ${toolLabelMap[neededTool]} object (with durability & wear) to ${clan.name}.`,
      declineEffectText: 'Clan workers craft their own tools from local stone, wood, and fiber.',
      ignoreEffectText: 'Toolmaking proceeds strictly from local materials and experiments.',
    });

    // 3. Timber & stone shelter/housing wish
    candidates.push({
      key: 'housing_materials',
      priority:
        (completedHomes.length === 0 ? 86 : 46) +
        (incompleteHomes.length > 0 ? 22 : 0) +
        childrenCount * 8 +
        (totalWood < 10 || totalStone < 6 ? 18 : 0),
      category: 'shelter',
      urgency: completedHomes.length === 0 ? 'high' : 'normal',
      title:
        incompleteHomes.length > 0
          ? `Timber & Stone for ${incompleteHomes[0].name}`
          : 'Family Dwelling Materials',
      requestText: `Supply 6 hardwood timber and 4 raw stone so ${clan.name} builders can raise durable walls and roofs.`,
      rationale: `${clan.name} has ${completedHomes.length} completed home(s), ${incompleteHomes.length} active build(s), ${totalWood} timber, and ${totalStone} stone.`,
      resourceRequirements: '6 Hardwood Timber, 4 Raw Stone',
      grantedItems: [
        { materialId: MaterialId.WOOD, quantity: 6 },
        { materialId: MaterialId.RAW_STONE, quantity: 4 },
      ],
      interventionKind: 'resource_delivery',
      goalFocusBias: { BUILD_HOME: 14, GATHER_WOOD: 8 },
      acceptEffectText: 'Places real timber & stone in camp storage; builders haul and lay every block themselves.',
      declineEffectText: 'Clan prioritizes local tree felling and stone quarrying to finish homes independently.',
      ignoreEffectText: 'Builders continue at their natural pace with existing local materials.',
    });

    // 4. Fire, hearth, and firewood wish
    candidates.push({
      key: 'fire_and_warmth',
      priority:
        (clanHearths.length === 0 ? 78 : totalFuel < 8 ? 72 : 38) +
        (ctx.season === 'Winter' || ctx.season === 'Autumn' ? 18 : 0),
      category: 'fire',
      urgency: clanHearths.length === 0 && ctx.season === 'Winter' ? 'urgent' : clanHearths.length === 0 ? 'high' : 'normal',
      title:
        clanHearths.length === 0
          ? 'Hearth Stones & Dry Kindling'
          : 'Seasoned Firewood Reserve',
      requestText:
        clanHearths.length === 0
          ? `Provide 4 raw stone and 6 firewood so ${clan.name} can practice fire-making and build a stone-ringed hearth.`
          : `Deliver 6 firewood and 4 branches to keep ${clan.name}'s ${clanHearths.length} hearth(s) burning cleanly.`,
      rationale: `${clan.name} has ${clanHearths.length} hearth(s), ${totalFuel} fuel units, and fire knowledge: ${
        knowsCooking ? 'Hearth Cooking' : knowsFireMaking ? 'Fire Making' : 'Early Ember Lore'
      }.`,
      resourceRequirements:
        clanHearths.length === 0 ? '4 Raw Stone, 6 Firewood' : '6 Firewood, 4 Dry Branches',
      grantedItems:
        clanHearths.length === 0
          ? [
              { materialId: MaterialId.RAW_STONE, quantity: 4 },
              { materialId: MaterialId.FIREWOOD, quantity: 6 },
            ]
          : [
              { materialId: MaterialId.FIREWOOD, quantity: 6 },
              { materialId: MaterialId.BRANCHES, quantity: 4 },
            ],
      interventionKind: 'resource_delivery',
      goalFocusBias: { PROCESS_FUEL: 12, EXPERIMENT: knowsFireMaking ? 4 : 14 },
      acceptEffectText: 'Stocks real stone/fuel for hearth warmth, cooking recipes, and ember experiments.',
      declineEffectText: 'Clan splits timber into firewood manually and gathers deadwood nearby.',
      ignoreEffectText: 'Fuel consumption proceeds without external reserves.',
    });

    // 5. Agriculture, Seeds & Environment (Rain / Fertile Soil)
    if (dryPlots.length > 0 || (ctx.season === 'Summer' && clanPlots.length > 0)) {
      candidates.push({
        key: 'environment_rain',
        priority: 74 + dryPlots.length * 14,
        category: 'environment',
        urgency: dryPlots.length >= 2 ? 'high' : 'normal',
        extraordinary: true,
        title: 'Gentle Rain for Parched Fields',
        requestText: `Call a restorative 3-day rain shower over ${clan.name}'s valley to moisten dry farm beds and revive wilting sprouts.`,
        rationale: `${dryPlots.length} of ${clanPlots.length} farm plot(s) in ${clan.name} have low soil moisture during ${ctx.season}.`,
        resourceRequirements: 'Localized Rain Shower (3 days, +0.38 plot moisture)',
        grantedItems: [],
        interventionKind: 'rain_weather',
        interventionPayload: { rainDurationDays: 3, moistureBoost: 0.38 },
        goalFocusBias: { TEND_FARM: 10 },
        acceptEffectText: 'Triggers a localized 3-day rain event over the clan valley, raising farm moisture & extinguishing nearby sparks.',
        declineEffectText: 'Farmers prioritize water-channel irrigation and drought-hardy crops.',
        ignoreEffectText: 'Weather continues naturally; dry plots face real drought risk.',
      });
    } else if (poorSoilPlots.length > 0) {
      candidates.push({
        key: 'environment_fertile_soil',
        priority: 66 + poorSoilPlots.length * 10,
        category: 'environment',
        urgency: 'normal',
        title: 'Alluvial Loam & Compost Renewal',
        requestText: `Enrich ${clan.name}'s depleted crop beds with rich loam and deliver 4 compost manure to sustain multi-season yields.`,
        rationale: `${poorSoilPlots.length} farm plot(s) have fallen below 52% soil fertility.`,
        resourceRequirements: 'Soil Fertility Enrichment (+0.32) + 4 Manure',
        grantedItems: [{ materialId: MaterialId.MANURE, quantity: 4 }],
        interventionKind: 'fertile_soil',
        interventionPayload: {
          soilFertilityBoost: 0.32,
          items: [{ materialId: MaterialId.MANURE, quantity: 4 }],
        },
        goalFocusBias: { TEND_FARM: 12 },
        acceptEffectText: 'Restores fertility across clan plots and stocks real compost manure.',
        declineEffectText: 'Clan relies on legumes crop rotation and livestock manure.',
        ignoreEffectText: 'Soil fertility recovers only via autonomous composting.',
      });
    } else {
      candidates.push({
        key: 'seed_agriculture',
        priority:
          (clanPlots.length === 0 ? 68 : 48) +
          (ctx.season === 'Spring' ? 20 : ctx.season === 'Summer' ? 10 : -8) +
          (totalSeeds < 4 ? 14 : 0),
        category: 'agriculture',
        urgency: clanPlots.length === 0 && ctx.season === 'Spring' ? 'high' : 'normal',
        title: knowsFarming ? 'Diverse Crop Seeds & Herbs' : 'Wild Seed Study Bundle',
        requestText: knowsFarming
          ? `Send 6 viable seeds, 2 herbs, and 3 compost manure so ${clan.name} can expand vegetable, legume, and grain plots.`
          : `Supply 5 wild seeds and 2 plant fibers so ${clan.name} foragers can observe sprouting and experiment with cultivation.`,
        rationale: `${clan.name} tends ${clanPlots.length} cultivated plot(s) with ${totalSeeds} seed(s) in store during ${ctx.season}.`,
        resourceRequirements: knowsFarming ? '6 Seeds, 2 Herbs, 3 Manure' : '5 Seeds, 2 Plant Fibers',
        grantedItems: knowsFarming
          ? [
              { materialId: MaterialId.SEEDS, quantity: 6 },
              { materialId: MaterialId.HERBS, quantity: 2 },
              { materialId: MaterialId.MANURE, quantity: 3 },
            ]
          : [
              { materialId: MaterialId.SEEDS, quantity: 5 },
              { materialId: MaterialId.PLANT_FIBER, quantity: 2 },
            ],
        interventionKind: 'crop_seeds',
        goalFocusBias: { PLANT_SEED: 14, TEND_FARM: 12, EXPERIMENT: knowsFarming ? 4 : 10 },
        acceptEffectText: 'Supplies real seeds/compost for planting, selective seed saving, and soil fertility.',
        declineEffectText: 'Clan relies on wild seed dispersal and gathered forest seeds.',
        ignoreEffectText: 'No extra seeds delivered; agriculture progresses strictly from wild stock.',
      });
    }

    // 6. Wildlife, Livestock & Aquatic Fish Ecosystem
    const fishShoalsNear = ctx.fauna.getShoalsNear(clan.territoryCenter.x, clan.territoryCenter.z, 40);
    if (ctx.week >= 2 && fishShoalsNear.length > 0 && clanIndex % 2 === 1) {
      candidates.push({
        key: 'aquatic_fish_stocking',
        priority: 56 + (totalFood < foodNeed ? 18 : 0),
        category: 'livestock',
        urgency: 'normal',
        title: 'River Shoal Renewal & Cordage',
        requestText: `Restock nearby waters with healthy river fish and send 3 cordage so ${clan.name} fishers can mend nets and fish sustainably.`,
        rationale: `${clan.name} lives near ${fishShoalsNear.length} aquatic fish shoal(s) supporting sustainable protein harvests.`,
        resourceRequirements: 'Fish Shoal Stocking (+8 fish) + 3 Cordage',
        grantedItems: [{ materialId: MaterialId.CORDAGE, quantity: 3 }],
        interventionKind: 'fish_stocking',
        interventionPayload: {
          fishCount: 8,
          items: [{ materialId: MaterialId.CORDAGE, quantity: 3 }],
        },
        goalFocusBias: { FISH_WATER: 16, CRAFT_TOOL: 8 },
        acceptEffectText: 'Increases local river fish shoal numbers and delivers cordage for net crafting.',
        declineEffectText: 'Fishers allow shoals to regenerate naturally and forage inland.',
        ignoreEffectText: 'Local fish populations continue reproducing at natural carrying capacity.',
      });
    } else if (knowsDomestication && clanLivestock.length < 4 && ctx.week >= 2) {
      const introSpecies: AnimalSpeciesId = clanIndex % 3 === 0 ? 'sheep' : clanIndex % 3 === 1 ? 'goat' : 'chicken';
      candidates.push({
        key: 'livestock_introduction',
        priority: 64 + (clanLivestock.length === 0 ? 16 : 0),
        category: 'extraordinary',
        urgency: 'normal',
        extraordinary: true,
        title: `Breeding Pair of ${introSpecies === 'sheep' ? 'Wool Sheep' : introSpecies === 'goat' ? 'Dairy Goats' : 'Laying Hens'}`,
        requestText: `Introduce a healthy breeding pair of ${introSpecies} with 4 grain fodder to establish a multi-generation herd for ${clan.name}.`,
        rationale: `${clan.name} already knows Animal Domestication and tends ${clanLivestock.length} livestock animal(s).`,
        resourceRequirements: `2 Breeding ${introSpecies} + 4 Grain Fodder`,
        grantedItems: [{ materialId: MaterialId.GRAIN, quantity: 4 }],
        interventionKind: 'animal_introduction',
        interventionPayload: {
          animalSpecies: introSpecies,
          items: [{ materialId: MaterialId.GRAIN, quantity: 4 }],
        },
        goalFocusBias: { TEND_ANIMALS: 14 },
        acceptEffectText: `Introduces a real breeding pair of ${introSpecies} into ${clan.name}'s camp (requiring ongoing feed & care).`,
        declineEffectText: 'Clan continues domesticating local wildlife gradually.',
        ignoreEffectText: 'Livestock count remains solely dependent on organic taming and births.',
      });
    } else {
      candidates.push({
        key: 'livestock_care',
        priority:
          (clanLivestock.length === 0 ? 58 : 50) +
          (knowsDomestication ? 16 : 6) +
          (ctx.week >= 2 ? 10 : 0),
        category: 'livestock',
        urgency: 'normal',
        title:
          clanLivestock.length > 0
            ? 'Livestock Fodder & Pen Timber'
            : 'Taming Fodder for Local Wildlife',
        requestText:
          clanLivestock.length > 0
            ? `Provide 5 grain fodder and 4 wood posts to nourish and shelter ${clan.name}'s ${clanLivestock.length} tamed animals.`
            : `Send 4 grain and 3 wild crops to help ${clan.name} coax nearby wild fowl or herbivores toward camp.`,
        rationale: `${clan.name} cares for ${clanLivestock.length} domesticated animal(s) (knowledge: ${
          knowsDomestication ? 'Animal Domestication known' : 'Still observing wild fauna'
        }).`,
        resourceRequirements:
          clanLivestock.length > 0 ? '5 Grain, 4 Hardwood Timber' : '4 Grain, 3 Wild Crops',
        grantedItems:
          clanLivestock.length > 0
            ? [
                { materialId: MaterialId.GRAIN, quantity: 5 },
                { materialId: MaterialId.WOOD, quantity: 4 },
              ]
            : [
                { materialId: MaterialId.GRAIN, quantity: 4 },
                { materialId: MaterialId.HARVESTED_CROP, quantity: 3 },
              ],
        interventionKind: 'resource_delivery',
        goalFocusBias: { TEND_ANIMALS: 14, EXPERIMENT: knowsDomestication ? 4 : 10 },
        acceptEffectText: 'Provides real feed/enclosure timber; taming and care remain knowledge-gated.',
        declineEffectText: 'Clan gathers wild fodder from nearby meadows for animals.',
        ignoreEffectText: 'Wildlife and livestock remain unchanged by benefactor intervention.',
      });
    }

    // 7. Knowledge, Compositional Invention & Experimentation wish
    const nextTopic = ctx.knowledge.pickExperimentTopic(members[0]?.id ?? '', clan.id);
    candidates.push({
      key: 'knowledge_discovery',
      priority: 56 + Math.round(avgCuriosity * 18) + (ctx.week % 2 === 0 ? 10 : 4),
      category: 'knowledge',
      urgency: 'normal',
      title: nextTopic ? `Materials & Study for ${nextTopic.name}` : 'Clan Workshop & Invention Trials',
      requestText: nextTopic
        ? `Supply 3 stone, 3 clay, and 2 plant fibers so ${clan.name} inventors can run trials on ${nextTopic.name} and record outcomes.`
        : `Supply 3 clay, 3 stone, and 2 cordage so ${clan.name} craftspeople can combine known skills into new prototypes.`,
      rationale: `${clan.name} holds ${ctx.knowledge.getClanKnowledge(clan.id).length} shared practice(s) and seeks structured hands-on trials.`,
      resourceRequirements: '3 Raw Stone, 3 Clay, 2 Plant Fibers',
      grantedItems: [
        { materialId: MaterialId.RAW_STONE, quantity: 3 },
        { materialId: MaterialId.CLAY, quantity: 3 },
        { materialId: MaterialId.PLANT_FIBER, quantity: 2 },
      ],
      interventionKind: 'knowledge_opportunity',
      interventionPayload: {
        knowledgeId: nextTopic?.id,
        items: [
          { materialId: MaterialId.RAW_STONE, quantity: 3 },
          { materialId: MaterialId.CLAY, quantity: 3 },
          { materialId: MaterialId.PLANT_FIBER, quantity: 2 },
        ],
      },
      goalFocusBias: { EXPERIMENT: 18, TEACH: 12 },
      acceptEffectText: 'Supplies real trial materials and grants practical observation insight (discoveries still require real trials).',
      declineEffectText: 'Residents focus on immediate labor instead of extra experiments this week.',
      ignoreEffectText: 'Curiosity and teaching proceed organically at baseline pace.',
    });

    // 8. Economy / Trade Treasury & Culture wish
    const treasurySum = households.reduce((s, h) => s + h.treasury, 0);
    if (ctx.week >= 2 && treasurySum < 35) {
      candidates.push({
        key: 'economy_treasury_grant',
        priority: 54 + (treasurySum < 15 ? 16 : 0),
        category: 'economy',
        urgency: 'normal',
        extraordinary: true,
        title: 'Clan Trade Mint & Market Stipend',
        requestText: `Issue a 24 ◈ trade stipend (transparently ledgered into the economy) so ${clan.name} households can buy scarce goods and trade with neighboring clans.`,
        rationale: `${clan.name}'s combined household treasury currently holds ${treasurySum.toFixed(1)} ◈.`,
        resourceRequirements: '24 ◈ Reconciled Treasury Grant',
        grantedItems: [],
        interventionKind: 'treasury_grant',
        interventionPayload: { treasuryAmount: 24 },
        goalFocusBias: { TRADE_GOODS: 16 },
        acceptEffectText: 'Credits 24 ◈ to the clan lead household and updates the authoritative money supply ledger.',
        declineEffectText: 'Households build liquidity by selling surplus crafts and produce.',
        ignoreEffectText: 'Local currency circulation remains unchanged.',
      });
    } else {
      candidates.push({
        key: 'community_care',
        priority: 44 + childrenCount * 14 + (members.some((m) => Boolean(m.pregnancy)) ? 18 : 0),
        category: 'culture',
        urgency: childrenCount >= 2 ? 'high' : 'normal',
        title: 'Hearth Feast & Childcare Provisions',
        requestText: `Provide 4 orchard fruit, 3 milk, and 2 herbs to support young families and an evening culinary gathering in ${clan.name}.`,
        rationale: `${clan.name} supports ${households.length} household(s) including ${childrenCount} child(ren) and ${
          members.filter((m) => Boolean(m.pregnancy)).length
        } pregnancy/pregnancies.`,
        resourceRequirements: '4 Orchard Fruit, 3 Milk, 2 Herbs',
        grantedItems: [
          { materialId: MaterialId.FRUIT, quantity: 4 },
          { materialId: MaterialId.MILK, quantity: 3 },
          { materialId: MaterialId.HERBS, quantity: 2 },
        ],
        interventionKind: 'resource_delivery',
        goalFocusBias: { CARE_FOR_CHILD: 14, COOK_FOOD: 12 },
        acceptEffectText: 'Delivers nourishing family & culinary supplies to the clan store to support health and recipes.',
        declineEffectText: 'Households redistribute their own pantry reserves to care for dependents.',
        ignoreEffectText: 'Family provisioning continues without outside support.',
      });
    }

    // Deterministic variety shift per week & clan so the 3 slots evolve naturally
    for (let i = 0; i < candidates.length; i++) {
      const jitter = ((ctx.week * 13 + clanIndex * 7 + i * 5) % 11) - 5;
      candidates[i].priority += jitter;
    }

    candidates.sort((a, b) => b.priority - a.priority);
    const chosen = candidates.slice(0, 3);

    return chosen.map((c, idx) => ({
      id: `wish_w${ctx.week}_c${clanIndex + 1}_s${idx + 1}`,
      week: ctx.week,
      dayIssued: ctx.dayCount,
      clanId: clan.id,
      clanName: clan.name,
      clanColorHex: clan.primaryHex,
      slotIndex: (idx + 1) as 1 | 2 | 3,
      category: c.category,
      urgency: c.urgency,
      extraordinary: Boolean(c.extraordinary),
      title: c.title,
      requestText: c.requestText,
      rationale: c.rationale,
      involvedPeople,
      involvedHouseholdIds,
      location: loc,
      resourceRequirements: c.resourceRequirements,
      grantedItems: c.grantedItems,
      interventionKind: c.interventionKind,
      interventionPayload: c.interventionPayload,
      goalFocusBias: c.goalFocusBias,
      acceptEffectText: c.acceptEffectText,
      declineEffectText: c.declineEffectText,
      ignoreEffectText: c.ignoreEffectText,
      status: 'pending',
      respondedDay: null,
      respondedTick: null,
      interventionId: null,
      outcomeEvaluated: false,
      outcomeSummary: null,
    }));
  }

  /**
   * Player responds explicitly to a wish: ACCEPT, DECLINE, or IGNORE.
   * Accepting enqueues a tracked causal intervention and executes it idempotently via handlers.
   */
  public respondToWish(params: {
    wishId: string;
    decision: 'accepted' | 'declined' | 'ignored';
    dayCount: number;
    tick: number;
    deliverCarePackage: InterventionExecutionHandlers['deliverCarePackage'];
    handlers?: Partial<InterventionExecutionHandlers>;
    history: HistoryLog;
  }): { ok: boolean; wish?: ClanWish; intervention?: WishIntervention; message: string } {
    const { wishId, decision, dayCount, tick, deliverCarePackage, handlers, history } = params;
    const wish = this.getWishById(wishId);
    if (!wish) return { ok: false, message: 'Wish not found.' };
    if (wish.status !== 'pending') {
      return { ok: false, message: `Wish already marked as ${wish.status}.`, wish };
    }

    wish.respondedDay = dayCount;
    wish.respondedTick = tick;

    const currentTrust = this.clanTrustScores[wish.clanId] ?? 0;

    if (decision === 'accepted') {
      this.totalAccepted++;
      this.clanTrustScores[wish.clanId] = Math.min(100, currentTrust + 6);

      // Enqueue tracked causal intervention (guaranteed unique per wishId)
      const existing = this.interventions.find((iv) => iv.wishId === wish.id);
      const intervention: WishIntervention =
        existing ??
        {
          id: `intv_${this.nextInterventionSeq++}`,
          wishId: wish.id,
          clanId: wish.clanId,
          clanName: wish.clanName,
          kind: wish.interventionKind ?? 'resource_delivery',
          label: wish.title,
          payload: {
            ...(wish.interventionPayload ?? {}),
            items: wish.interventionPayload?.items ?? wish.grantedItems,
          },
          queuedDay: dayCount,
          queuedTick: tick,
          status: 'queued',
          executedDay: null,
          executedTick: null,
          expiresDay:
            wish.interventionKind === 'rain_weather'
              ? dayCount + (wish.interventionPayload?.rainDurationDays ?? 3)
              : null,
          resultSummary: null,
          failureReason: null,
        };
      if (!existing) {
        this.interventions.push(intervention);
      }
      wish.interventionId = intervention.id;
      wish.status = 'executing';

      if (wish.goalFocusBias) {
        this.activeFocusModifiers.push({
          clanId: wish.clanId,
          expiresDay: dayCount + 7,
          biases: { ...wish.goalFocusBias },
          sourceWishId: wish.id,
          reason: wish.title,
        });
      }

      // Execute the intervention cleanly through the causal execution pipeline
      const allHandlers: InterventionExecutionHandlers = {
        deliverCarePackage,
        ...handlers,
      };
      this.executeSingleIntervention(intervention, wish, dayCount, tick, allHandlers, history);

      return {
        ok: true,
        wish,
        intervention,
        message: intervention.resultSummary ?? `Accepted ${wish.title}.`,
      };
    }

    if (decision === 'declined') {
      wish.status = 'declined';
      this.totalDeclined++;
      this.clanTrustScores[wish.clanId] = Math.max(-100, currentTrust - 4);

      if (wish.goalFocusBias) {
        const selfRelianceBias: Partial<Record<AgentGoalType, number>> = {};
        for (const [k, v] of Object.entries(wish.goalFocusBias)) {
          selfRelianceBias[k as AgentGoalType] = Math.round((v ?? 8) * 0.55);
        }
        this.activeFocusModifiers.push({
          clanId: wish.clanId,
          expiresDay: dayCount + 5,
          biases: selfRelianceBias,
          sourceWishId: wish.id,
          reason: `Self-reliant response after "${wish.title}" was declined`,
        });
      }

      wish.outcomeSummary = `Declined on Day ${dayCount}: ${wish.declineEffectText}`;
      history.record({
        tick,
        day: dayCount,
        category: 'wish',
        title: `Wish Declined (${wish.clanName}): ${wish.title}`,
        description: `${wish.declineEffectText}`,
        clanId: wish.clanId,
        location: { ...wish.location },
      });

      return { ok: true, wish, message: `${wish.clanName} will adapt independently.` };
    }

    // decision === 'ignored'
    wish.status = 'ignored';
    this.totalIgnored++;
    this.clanTrustScores[wish.clanId] = Math.max(-100, currentTrust - 2);
    wish.outcomeSummary = `Ignored on Day ${dayCount}: ${wish.ignoreEffectText}`;
    history.record({
      tick,
      day: dayCount,
      category: 'wish',
      title: `Wish Ignored (${wish.clanName}): ${wish.title}`,
      description: `${wish.ignoreEffectText}`,
      clanId: wish.clanId,
      location: { ...wish.location },
    });

    return { ok: true, wish, message: 'Marked as ignored; clan continues organically.' };
  }

  /**
   * Bulk action: Accept All Pending or Decline All Pending.
   * Processes every pending wish individually with separate decision records and intervention entries.
   */
  public respondToAllPendingWishes(params: {
    decision: 'accepted' | 'declined';
    includeExtraordinary?: boolean;
    weekFilter?: number | 'all';
    dayCount: number;
    tick: number;
    deliverCarePackage: InterventionExecutionHandlers['deliverCarePackage'];
    handlers?: Partial<InterventionExecutionHandlers>;
    history: HistoryLog;
  }): {
    processedCount: number;
    skippedExtraordinaryCount: number;
    completedCount: number;
    partialCount: number;
    failedCount: number;
    summary: string;
  } {
    const {
      decision,
      includeExtraordinary = true,
      weekFilter = 'all',
      dayCount,
      tick,
      deliverCarePackage,
      handlers,
      history,
    } = params;

    let processedCount = 0;
    let skippedExtraordinaryCount = 0;
    let completedCount = 0;
    let partialCount = 0;
    let failedCount = 0;

    for (const council of this.councils) {
      if (weekFilter !== 'all' && council.week !== weekFilter) continue;
      for (const wish of council.wishes) {
        if (wish.status !== 'pending') continue;
        if (decision === 'accepted' && wish.extraordinary && !includeExtraordinary) {
          skippedExtraordinaryCount++;
          continue;
        }
        const res = this.respondToWish({
          wishId: wish.id,
          decision,
          dayCount,
          tick,
          deliverCarePackage,
          handlers,
          history,
        });
        if (res.ok && res.wish) {
          processedCount++;
          if (res.wish.status === 'completed' || res.wish.status === 'accepted' || res.wish.status === 'executing') {
            completedCount++;
          } else if (res.wish.status === 'partially_completed') {
            partialCount++;
          } else if (res.wish.status === 'failed') {
            failedCount++;
          }
        }
      }
    }

    const actionWord = decision === 'accepted' ? 'Accepted' : 'Declined';
    const summary =
      processedCount === 0
        ? 'No eligible pending wishes to process.'
        : `${actionWord} ${processedCount} pending wish(es)${
            partialCount > 0 ? ` (${partialCount} partial)` : ''
          }${failedCount > 0 ? ` (${failedCount} failed)` : ''}${
            skippedExtraordinaryCount > 0
              ? `; held ${skippedExtraordinaryCount} extraordinary wish(es) for review`
              : ''
          }.`;

    return {
      processedCount,
      skippedExtraordinaryCount,
      completedCount,
      partialCount,
      failedCount,
      summary,
    };
  }

  /**
   * Executes any queued interventions and closes out completed timed interventions (e.g. rain showers).
   * Guaranteed idempotent — never executes the same intervention twice across ticks or save/loads.
   */
  public processInterventionQueue(
    dayCount: number,
    tick: number,
    handlers: InterventionExecutionHandlers,
    history: HistoryLog
  ): void {
    for (const iv of this.interventions) {
      const wish = this.getWishById(iv.wishId);
      if (iv.status === 'queued') {
        this.executeSingleIntervention(iv, wish, dayCount, tick, handlers, history);
      } else if (iv.status === 'executing' && iv.expiresDay != null && dayCount >= iv.expiresDay) {
        iv.status = 'completed';
        if (wish && wish.status === 'executing') {
          wish.status = 'completed';
          wish.outcomeSummary = `${wish.outcomeSummary ?? ''} Completed cleanly on Day ${dayCount}.`.trim();
        }
      }
    }
  }

  private executeSingleIntervention(
    iv: WishIntervention,
    wish: ClanWish | undefined,
    dayCount: number,
    tick: number,
    handlers: InterventionExecutionHandlers,
    history: HistoryLog
  ): void {
    if (iv.status !== 'queued') return;
    iv.executedDay = dayCount;
    iv.executedTick = tick;

    const notes: string[] = [];
    let anySuccess = false;
    let anyFailure = false;

    // 1. Real resource delivery if payload specifies items
    const items = iv.payload.items ?? [];
    if (items.length > 0) {
      const res = handlers.deliverCarePackage(iv.clanId, items);
      const itemSummary = items.map((it) => `${it.quantity} ${getMaterial(it.materialId).name}`).join(', ');
      if (res.delivered) {
        anySuccess = true;
        notes.push(`Delivered ${res.totalItemsAdded} units (${itemSummary}) to ${iv.clanName}`);
      } else {
        anyFailure = true;
        notes.push(`Storage blocked (${res.reason ?? 'full'})`);
      }
    }

    // 2. Specialized causal effects by intervention kind
    switch (iv.kind) {
      case 'tool_grant': {
        if (iv.payload.toolType && handlers.grantPhysicalTool) {
          const r = handlers.grantPhysicalTool(iv.clanId, iv.payload.toolType, iv.wishId);
          if (r.ok) anySuccess = true;
          else anyFailure = true;
          notes.push(r.summary);
        }
        break;
      }
      case 'rain_weather': {
        if (handlers.triggerRainWeather) {
          const r = handlers.triggerRainWeather(
            iv.clanId,
            iv.payload.moistureBoost ?? 0.35,
            iv.payload.rainDurationDays ?? 3
          );
          if (r.ok) {
            anySuccess = true;
            iv.status = 'executing';
            iv.expiresDay = dayCount + (iv.payload.rainDurationDays ?? 3);
          } else {
            anyFailure = true;
          }
          notes.push(r.summary);
        }
        break;
      }
      case 'fertile_soil': {
        if (handlers.enrichClanSoil) {
          const r = handlers.enrichClanSoil(iv.clanId, iv.payload.soilFertilityBoost ?? 0.3);
          if (r.ok) anySuccess = true;
          else anyFailure = true;
          notes.push(r.summary);
        }
        break;
      }
      case 'animal_introduction': {
        if (iv.payload.animalSpecies && handlers.introduceAnimalPair) {
          const r = handlers.introduceAnimalPair(iv.clanId, iv.payload.animalSpecies);
          if (r.ok) anySuccess = true;
          else anyFailure = true;
          notes.push(r.summary);
        }
        break;
      }
      case 'fish_stocking': {
        if (handlers.stockFishNearClan) {
          const r = handlers.stockFishNearClan(iv.clanId, iv.payload.fishCount ?? 8);
          if (r.ok) anySuccess = true;
          else anyFailure = true;
          notes.push(r.summary);
        }
        break;
      }
      case 'treasury_grant': {
        if (iv.payload.treasuryAmount && handlers.grantTreasuryFunds) {
          const r = handlers.grantTreasuryFunds(iv.clanId, iv.payload.treasuryAmount, `Wish ${iv.wishId}`);
          if (r.ok) anySuccess = true;
          else anyFailure = true;
          notes.push(r.summary);
        }
        break;
      }
      case 'knowledge_opportunity': {
        if (iv.payload.knowledgeId && handlers.grantKnowledgeInsight) {
          const r = handlers.grantKnowledgeInsight(iv.clanId, iv.payload.knowledgeId);
          if (r.ok) anySuccess = true;
          notes.push(r.summary);
        }
        break;
      }
      default:
        if (!anySuccess && items.length === 0) {
          anySuccess = true;
          notes.push(`Focus directive adopted by ${iv.clanName}`);
        }
        break;
    }

    const summary = notes.join('. ') + '.';
    iv.resultSummary = summary;

    if (iv.status !== 'executing') {
      if (anySuccess && !anyFailure) {
        iv.status = 'completed';
      } else if (anySuccess && anyFailure) {
        iv.status = 'partially_completed';
        iv.failureReason = 'Some sub-effects could not be applied.';
      } else {
        iv.status = 'failed';
        iv.failureReason = summary;
      }
    }

    if (wish) {
      wish.status =
        iv.status === 'executing'
          ? 'executing'
          : iv.status === 'completed'
          ? 'completed'
          : iv.status === 'partially_completed'
          ? 'partially_completed'
          : 'failed';
      wish.outcomeSummary = `Day ${dayCount}: ${summary}`;
      history.record({
        tick,
        day: dayCount,
        category: 'wish',
        title: `Wish ${wish.status === 'failed' ? 'Failed' : 'Accepted'} (${wish.clanName}): ${wish.title}`,
        description: `${summary} ${wish.acceptEffectText}`,
        clanId: wish.clanId,
        location: { ...wish.location },
      });
    }
  }

  public getGoalBiasForClan(clanId: string | null, dayCount: number): Partial<Record<AgentGoalType, number>> {
    if (!clanId) return {};
    const combined: Partial<Record<AgentGoalType, number>> = {};
    for (const mod of this.activeFocusModifiers) {
      if (mod.clanId !== clanId || mod.expiresDay < dayCount) continue;
      for (const [goal, val] of Object.entries(mod.biases)) {
        const g = goal as AgentGoalType;
        combined[g] = (combined[g] ?? 0) + (val ?? 0);
      }
    }
    return combined;
  }

  private evaluatePastWishOutcomes(ctx: WishGenerationContext): void {
    for (const council of this.councils) {
      if (council.week >= ctx.week) continue;
      for (const wish of council.wishes) {
        if (wish.outcomeEvaluated || wish.status === 'pending') continue;
        const clanLiving = ctx.inhabitants.filter((a) => a.alive && a.clanId === wish.clanId).length;
        const clanSp = ctx.stockpiles.find((s) => s.clanId === wish.clanId);
        const stockFood = clanSp ? getTotalEdibleCount(clanSp.inventory) : 0;
        const stockWood = clanSp ? getItemCount(clanSp.inventory, MaterialId.WOOD) : 0;
        wish.outcomeEvaluated = true;
        wish.outcomeSummary = `${wish.outcomeSummary ?? `Status: ${wish.status}.`} Week ${ctx.week} follow-up: ${wish.clanName} has ${clanLiving} living member(s), ${stockFood} food, and ${stockWood} timber in store.`;
      }
    }
  }

  public getSummary() {
    const latest = this.getLatestCouncil();
    return {
      lastGeneratedWeek: this.lastGeneratedWeek,
      totalCouncils: this.councils.length,
      pendingCount: this.getPendingCount(),
      pendingExtraordinaryCount: this.getPendingExtraordinaryCount(),
      latestWeek: latest?.week ?? 0,
      latestWishCount: latest?.wishes.length ?? 0,
      totalAccepted: this.totalAccepted,
      totalDeclined: this.totalDeclined,
      totalIgnored: this.totalIgnored,
      totalInterventions: this.interventions.length,
      completedInterventions: this.interventions.filter((i) => i.status === 'completed').length,
      activeInterventions: this.interventions.filter((i) => i.status === 'executing' || i.status === 'queued').length,
      clanTrustScores: { ...this.clanTrustScores },
    };
  }

  public exportState(): SerializedWishCouncilState {
    return {
      lastGeneratedWeek: this.lastGeneratedWeek,
      councils: JSON.parse(JSON.stringify(this.councils)),
      activeFocusModifiers: JSON.parse(JSON.stringify(this.activeFocusModifiers)),
      interventions: JSON.parse(JSON.stringify(this.interventions)),
      clanTrustScores: { ...this.clanTrustScores },
      totalAccepted: this.totalAccepted,
      totalDeclined: this.totalDeclined,
      totalIgnored: this.totalIgnored,
      nextInterventionSeq: this.nextInterventionSeq,
    };
  }

  public importState(data: SerializedWishCouncilState | null | undefined): void {
    if (!data) {
      this.lastGeneratedWeek = 0;
      this.councils = [];
      this.activeFocusModifiers = [];
      this.interventions = [];
      this.clanTrustScores = {};
      this.totalAccepted = 0;
      this.totalDeclined = 0;
      this.totalIgnored = 0;
      this.nextInterventionSeq = 1;
      return;
    }
    this.lastGeneratedWeek = Number(data.lastGeneratedWeek ?? 0);
    this.councils = JSON.parse(JSON.stringify(data.councils ?? []));
    // Hydrate newly added fields on pre-v7 saved wishes safely
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (!w.urgency) w.urgency = 'normal';
        if (w.extraordinary === undefined) w.extraordinary = false;
        if (!w.interventionKind) w.interventionKind = 'resource_delivery';
        if (w.interventionId === undefined) w.interventionId = null;
      }
    }
    this.activeFocusModifiers = JSON.parse(JSON.stringify(data.activeFocusModifiers ?? []));
    this.interventions = Array.isArray(data.interventions)
      ? JSON.parse(JSON.stringify(data.interventions))
      : [];
    this.clanTrustScores = { ...(data.clanTrustScores ?? {}) };
    this.totalAccepted = Number(data.totalAccepted ?? 0);
    this.totalDeclined = Number(data.totalDeclined ?? 0);
    this.totalIgnored = Number(data.totalIgnored ?? 0);
    this.nextInterventionSeq = Number(data.nextInterventionSeq ?? this.interventions.length + 1);
  }
}
