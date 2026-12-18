/**
 * Six-Clan Weekly Wish Council System.
 *
 * Every completed simulated week (7 simulated days = 168 hours = 5 real minutes at 1x),
 * each of the 6 founding clans submits exactly 3 grounded wishes (18 wishes per week)
 * derived directly from that clan's live survival, housing, fuel/fire, agriculture,
 * livestock, knowledge, and household conditions.
 *
 * Design Guarantees:
 * - Tied strictly to authoritative simulated week numbers (never duplicates on save/load or catch-up).
 * - Never auto-accepts or auto-declines; player explicitly chooses Accept, Decline, or Ignore.
 * - Preserves full history & outcomes across all previous weeks.
 * - Accepting a wish provides concrete, grounded benefactor aid (real conserved supplies
 *   or a gentle clan focus nudge) — inhabitants still build, farm, cook, and discover autonomously.
 */

import { MaterialId, getMaterial } from './materials';
import type { Clan, Household, SocietySystem } from './society';
import type { Inhabitant, AgentGoalType } from './inhabitants';
import type { Stockpile } from './inventory';
import { getItemCount, getTotalEdibleCount } from './inventory';
import type { HousingSystem } from './housing';
import type { KnowledgeSystem } from './knowledge';
import type { FireSystem } from './fire';
import type { FaunaSystem } from './fauna';
import type { AgricultureSystem } from './agriculture';
import type { HistoryLog } from './history';

export type WishStatus = 'pending' | 'accepted' | 'declined' | 'ignored';

export type WishCategory =
  | 'survival'
  | 'shelter'
  | 'fire'
  | 'agriculture'
  | 'livestock'
  | 'knowledge'
  | 'community'
  | 'economy';

export interface WishResourceGrant {
  materialId: MaterialId;
  quantity: number;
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
  title: string;
  requestText: string;
  rationale: string;
  involvedPeople: string[];
  involvedHouseholdIds: string[];
  location: { x: number; y: number; z: number };
  resourceRequirements: string;
  grantedItems: WishResourceGrant[];
  goalFocusBias?: Partial<Record<AgentGoalType, number>>;
  acceptEffectText: string;
  declineEffectText: string;
  ignoreEffectText: string;
  status: WishStatus;
  respondedDay: number | null;
  respondedTick: number | null;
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
  clanTrustScores: Record<string, number>;
  totalAccepted: number;
  totalDeclined: number;
  totalIgnored: number;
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
  history: HistoryLog;
}

interface WishCandidate {
  key: string;
  priority: number;
  category: WishCategory;
  title: string;
  requestText: string;
  rationale: string;
  resourceRequirements: string;
  grantedItems: WishResourceGrant[];
  goalFocusBias?: Partial<Record<AgentGoalType, number>>;
  acceptEffectText: string;
  declineEffectText: string;
  ignoreEffectText: string;
}

export class WishCouncilSystem {
  public lastGeneratedWeek = 0;
  public councils: WeeklyWishCouncil[] = [];
  public activeFocusModifiers: ClanFocusModifier[] = [];
  /** Per-clan trust score (-100..+100) shaped by benefactor decisions */
  public clanTrustScores: Record<string, number> = {};
  public totalAccepted = 0;
  public totalDeclined = 0;
  public totalIgnored = 0;

  public getPendingCount(): number {
    let count = 0;
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') count++;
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

    // Evaluate outcomes of earlier wishes before opening the new week's council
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
      description: `${clans.length} clans submitted ${wishes.length} grounded wishes (${ctx.season}) covering survival, shelter, fire, food, and discovery.`,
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
    const clanLivestock = ctx.fauna.animals.filter(
      (a) => a.alive && a.domesticated && a.clanId === clan.id
    );
    const knowsFireMaking = ctx.knowledge.clanKnows(clan.id, 'fire_making');
    const knowsCooking = ctx.knowledge.clanKnows(clan.id, 'hearth_cooking');
    const knowsFarming = ctx.knowledge.clanKnows(clan.id, 'seed_cultivation');
    const knowsDomestication = ctx.knowledge.clanKnows(clan.id, 'animal_domestication');
    const hungryMembers = members.filter((a) => a.hunger > 45).length;
    const childrenCount = members.filter(
      (a) => a.lifeStage === 'infant' || a.lifeStage === 'child'
    ).length;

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
    candidates.push({
      key: 'food_provisions',
      priority:
        (totalFood < foodNeed ? 92 : 42) +
        hungryMembers * 14 +
        (ctx.season === 'Autumn' || ctx.season === 'Winter' ? 16 : 0),
      category: 'survival',
      title: totalFood < foodNeed ? 'Emergency Food Stores' : 'Seasonal Pantry Buffer',
      requestText:
        totalFood < foodNeed
          ? `Send emergency rations (6 berries, 4 harvested crops) to tide ${clan.name} over while foragers replenish stores.`
          : `Bolster ${clan.name}'s pantry ahead of ${ctx.season} with 4 berries and 4 vegetables.`,
      rationale: `${clan.name} currently holds ${totalFood} edible units across ${members.length} residents (${hungryMembers} hungry) during ${ctx.season}.`,
      resourceRequirements: totalFood < foodNeed ? '6 Wild Berries, 4 Wild Crops' : '4 Wild Berries, 4 Vegetables',
      grantedItems:
        totalFood < foodNeed
          ? [
              { materialId: MaterialId.BERRIES, quantity: 6 },
              { materialId: MaterialId.HARVESTED_CROP, quantity: 4 },
            ]
          : [
              { materialId: MaterialId.BERRIES, quantity: 4 },
              { materialId: MaterialId.VEGETABLES, quantity: 4 },
            ],
      goalFocusBias: { GATHER_FOOD: 12 },
      acceptEffectText: 'Delivers provisions to the clan store and steadies nutrition without halting foraging.',
      declineEffectText: 'Clan shifts more labor into local foraging and rationing.',
      ignoreEffectText: 'No aid arrives; food supply remains entirely self-managed.',
    });

    // 2. Timber & stone shelter/housing wish
    candidates.push({
      key: 'housing_materials',
      priority:
        (completedHomes.length === 0 ? 86 : 46) +
        (incompleteHomes.length > 0 ? 22 : 0) +
        childrenCount * 8 +
        (totalWood < 10 || totalStone < 6 ? 18 : 0),
      category: 'shelter',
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
      goalFocusBias: { BUILD_HOME: 14, GATHER_WOOD: 8 },
      acceptEffectText: 'Places real timber & stone in camp storage; builders haul and lay every block themselves.',
      declineEffectText: 'Clan prioritizes local tree felling and stone quarrying to finish homes independently.',
      ignoreEffectText: 'Builders continue at their natural pace with existing local materials.',
    });

    // 3. Fire, hearth, and firewood wish
    candidates.push({
      key: 'fire_and_warmth',
      priority:
        (clanHearths.length === 0 ? 78 : totalFuel < 8 ? 72 : 38) +
        (ctx.season === 'Winter' || ctx.season === 'Autumn' ? 18 : 0),
      category: 'fire',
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
      goalFocusBias: { PROCESS_FUEL: 12, EXPERIMENT: knowsFireMaking ? 4 : 14 },
      acceptEffectText: 'Stocks real stone/fuel for hearth warmth, cooking, and safe ember experiments.',
      declineEffectText: 'Clan splits timber into firewood manually and gathers deadwood nearby.',
      ignoreEffectText: 'Fuel consumption proceeds without external reserves.',
    });

    // 4. Agriculture & seed cultivation wish
    candidates.push({
      key: 'seed_agriculture',
      priority:
        (clanPlots.length === 0 ? 68 : 48) +
        (ctx.season === 'Spring' ? 20 : ctx.season === 'Summer' ? 10 : -8) +
        (totalSeeds < 4 ? 14 : 0),
      category: 'agriculture',
      title: knowsFarming ? 'Crop Seeds & Compost Support' : 'Wild Seed Study Bundle',
      requestText: knowsFarming
        ? `Send 6 viable seeds and 3 compost manure so ${clan.name} can expand vegetable and grain plots.`
        : `Supply 5 wild seeds so ${clan.name} foragers can observe sprouting and experiment with cultivation.`,
      rationale: `${clan.name} tends ${clanPlots.length} cultivated plot(s) with ${totalSeeds} seed(s) in store during ${ctx.season}.`,
      resourceRequirements: knowsFarming ? '6 Plant Seeds, 3 Manure' : '5 Plant Seeds',
      grantedItems: knowsFarming
        ? [
            { materialId: MaterialId.SEEDS, quantity: 6 },
            { materialId: MaterialId.MANURE, quantity: 3 },
          ]
        : [{ materialId: MaterialId.SEEDS, quantity: 5 }],
      goalFocusBias: { PLANT_SEED: 14, TEND_FARM: 12, EXPERIMENT: knowsFarming ? 4 : 10 },
      acceptEffectText: 'Supplies real seeds/compost for planting, crop rotation, and soil fertility.',
      declineEffectText: 'Clan relies on wild seed dispersal and gathered forest seeds.',
      ignoreEffectText: 'No extra seeds delivered; agriculture progresses strictly from wild stock.',
    });

    // 5. Wildlife observation & animal husbandry wish
    candidates.push({
      key: 'livestock_care',
      priority:
        (clanLivestock.length === 0 ? 58 : 50) +
        (knowsDomestication ? 16 : 6) +
        (ctx.week >= 2 ? 10 : 0),
      category: 'livestock',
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
      goalFocusBias: { TEND_ANIMALS: 14, EXPERIMENT: knowsDomestication ? 4 : 10 },
      acceptEffectText: 'Provides real feed/enclosure timber; taming and care remain knowledge-gated.',
      declineEffectText: 'Clan gathers wild fodder from nearby meadows for animals.',
      ignoreEffectText: 'Wildlife and livestock remain unchanged by benefactor intervention.',
    });

    // 6. Knowledge, experimentation & teaching wish
    const nextTopic = ctx.knowledge.pickExperimentTopic(members[0]?.id ?? '', clan.id);
    candidates.push({
      key: 'knowledge_discovery',
      priority: 56 + (ctx.week % 2 === 0 ? 12 : 4),
      category: 'knowledge',
      title: nextTopic ? `Materials to Study ${nextTopic.name}` : 'Clan Teaching & Craft Study',
      requestText: nextTopic
        ? `Encourage ${clan.name} scholars to experiment with ${nextTopic.name} using 3 stone, 3 wood, and 2 clay.`
        : `Supply 3 clay and 3 stone so ${clan.name} craftspeople can teach apprentices and test new methods.`,
      rationale: `${clan.name} currently holds ${ctx.knowledge.getClanKnowledge(clan.id).length} shared clan practice(s) and seeks structured experimentation.`,
      resourceRequirements: '3 Raw Stone, 3 Hardwood Timber, 2 Clay',
      grantedItems: [
        { materialId: MaterialId.RAW_STONE, quantity: 3 },
        { materialId: MaterialId.WOOD, quantity: 3 },
        { materialId: MaterialId.CLAY, quantity: 2 },
      ],
      goalFocusBias: { EXPERIMENT: 16, TEACH: 12 },
      acceptEffectText: 'Supplies experiment materials and encourages practical trials (success is not guaranteed).',
      declineEffectText: 'Residents focus on immediate labor instead of extra trials this week.',
      ignoreEffectText: 'Curiosity and teaching proceed organically at baseline pace.',
    });

    // 7. Family care & community stability wish
    candidates.push({
      key: 'community_care',
      priority: 44 + childrenCount * 14 + (members.some((m) => Boolean(m.pregnancy)) ? 18 : 0),
      category: 'community',
      title: 'Family Hearth & Childcare Provisions',
      requestText: `Provide 4 fruit, 3 milk, and 2 wool to support young families and expectant parents in ${clan.name}.`,
      rationale: `${clan.name} supports ${households.length} household(s) including ${childrenCount} child(ren) and ${
        members.filter((m) => Boolean(m.pregnancy)).length
      } pregnancy/pregnancies.`,
      resourceRequirements: '4 Orchard Fruit, 3 Milk, 2 Wool',
      grantedItems: [
        { materialId: MaterialId.FRUIT, quantity: 4 },
        { materialId: MaterialId.MILK, quantity: 3 },
        { materialId: MaterialId.WOOL, quantity: 2 },
      ],
      goalFocusBias: { CARE_FOR_CHILD: 14, BUILD_HOME: 8 },
      acceptEffectText: 'Delivers nourishing family supplies to the clan store to ease childcare pressure.',
      declineEffectText: 'Households redistribute their own pantry reserves to care for dependents.',
      ignoreEffectText: 'Family provisioning continues without outside support.',
    });

    // Deterministic variety shift per week & clan so the 3 slots never stagnate identically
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
      title: c.title,
      requestText: c.requestText,
      rationale: c.rationale,
      involvedPeople,
      involvedHouseholdIds,
      location: loc,
      resourceRequirements: c.resourceRequirements,
      grantedItems: c.grantedItems,
      goalFocusBias: c.goalFocusBias,
      acceptEffectText: c.acceptEffectText,
      declineEffectText: c.declineEffectText,
      ignoreEffectText: c.ignoreEffectText,
      status: 'pending',
      respondedDay: null,
      respondedTick: null,
      outcomeEvaluated: false,
      outcomeSummary: null,
    }));
  }

  /**
   * Player responds explicitly to a wish: ACCEPT, DECLINE, or IGNORE.
   * Each choice produces a distinct state and real simulation effect.
   */
  public respondToWish(params: {
    wishId: string;
    decision: 'accepted' | 'declined' | 'ignored';
    dayCount: number;
    tick: number;
    deliverCarePackage: (
      clanId: string | null,
      items: Array<{ materialId: MaterialId; quantity: number }>
    ) => { delivered: boolean; totalItemsAdded: number; reason?: string };
    history: HistoryLog;
  }): { ok: boolean; wish?: ClanWish; message: string } {
    const { wishId, decision, dayCount, tick, deliverCarePackage, history } = params;
    const wish = this.getWishById(wishId);
    if (!wish) return { ok: false, message: 'Wish not found.' };
    if (wish.status !== 'pending') {
      return { ok: false, message: `Wish already marked as ${wish.status}.`, wish };
    }

    wish.status = decision;
    wish.respondedDay = dayCount;
    wish.respondedTick = tick;

    const currentTrust = this.clanTrustScores[wish.clanId] ?? 0;

    if (decision === 'accepted') {
      this.totalAccepted++;
      this.clanTrustScores[wish.clanId] = Math.min(100, currentTrust + 6);

      let deliveryText = 'Focus directive adopted by clan.';
      if (wish.grantedItems.length > 0) {
        const res = deliverCarePackage(wish.clanId, wish.grantedItems);
        const itemSummary = wish.grantedItems
          .map((it) => `${it.quantity} ${getMaterial(it.materialId).name}`)
          .join(', ');
        deliveryText = res.delivered
          ? `Delivered ${res.totalItemsAdded} units (${itemSummary}) to ${wish.clanName}.`
          : `Storage full (${res.reason ?? 'no space'}); clan still adopted priority focus.`;
      }

      if (wish.goalFocusBias) {
        this.activeFocusModifiers.push({
          clanId: wish.clanId,
          expiresDay: dayCount + 7,
          biases: { ...wish.goalFocusBias },
          sourceWishId: wish.id,
          reason: wish.title,
        });
      }

      wish.outcomeSummary = `Accepted on Day ${dayCount}: ${deliveryText}`;
      history.record({
        tick,
        day: dayCount,
        category: 'wish',
        title: `Wish Accepted (${wish.clanName}): ${wish.title}`,
        description: `${deliveryText} ${wish.acceptEffectText}`,
        clanId: wish.clanId,
        location: { ...wish.location },
      });

      return { ok: true, wish, message: deliveryText };
    }

    if (decision === 'declined') {
      this.totalDeclined++;
      this.clanTrustScores[wish.clanId] = Math.max(-100, currentTrust - 4);

      // Clan adapts toward self-reliance for that need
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
   * Returns active goal-bias modifiers for a clan derived from responded wishes.
   */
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
        if (wish.outcomeEvaluated) continue;
        if (wish.status === 'pending') {
          // Never auto-decide pending wishes; only record an observation note
          continue;
        }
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
      latestWeek: latest?.week ?? 0,
      latestWishCount: latest?.wishes.length ?? 0,
      totalAccepted: this.totalAccepted,
      totalDeclined: this.totalDeclined,
      totalIgnored: this.totalIgnored,
      clanTrustScores: { ...this.clanTrustScores },
    };
  }

  public exportState(): SerializedWishCouncilState {
    return {
      lastGeneratedWeek: this.lastGeneratedWeek,
      councils: JSON.parse(JSON.stringify(this.councils)),
      activeFocusModifiers: JSON.parse(JSON.stringify(this.activeFocusModifiers)),
      clanTrustScores: { ...this.clanTrustScores },
      totalAccepted: this.totalAccepted,
      totalDeclined: this.totalDeclined,
      totalIgnored: this.totalIgnored,
    };
  }

  public importState(data: SerializedWishCouncilState | null | undefined): void {
    if (!data) {
      this.lastGeneratedWeek = 0;
      this.councils = [];
      this.activeFocusModifiers = [];
      this.clanTrustScores = {};
      this.totalAccepted = 0;
      this.totalDeclined = 0;
      this.totalIgnored = 0;
      return;
    }
    this.lastGeneratedWeek = Number(data.lastGeneratedWeek ?? 0);
    this.councils = JSON.parse(JSON.stringify(data.councils ?? []));
    this.activeFocusModifiers = JSON.parse(JSON.stringify(data.activeFocusModifiers ?? []));
    this.clanTrustScores = { ...(data.clanTrustScores ?? {}) };
    this.totalAccepted = Number(data.totalAccepted ?? 0);
    this.totalDeclined = Number(data.totalDeclined ?? 0);
    this.totalIgnored = Number(data.totalIgnored ?? 0);
  }
}
