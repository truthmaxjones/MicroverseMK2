/**
 * Six-Clan Leader Wish Council & Causal Intervention System (Master Milestone v13).
 *
 * Each of the 6 founding clans has one recognized leader who submits the clan's
 * representative wish each wish cycle.
 *
 * Wish Cycle Frequency by Speed:
 * - 1x: 10 real minutes | 2x: 8 min | 3x: 6 min | 4x: 4 min | 5x: 2 min
 *
 * Selectable Wish Management Modes:
 * - 'manual': Every clan wish waits for the player's explicit decision.
 * - 'auto_accept': Automatically grants valid wishes through the transactional pipeline.
 * - 'auto_safeguards': Automatically grants safe, reasonable wishes while holding
 *   extraordinary or reserve-straining requests for player approval.
 */

import { MaterialId, MATERIALS, getMaterial } from './materials';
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
  | 'fulfilled'
  | 'partially_fulfilled'
  | 'completed'
  | 'partially_completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type WishRequestType =
  | 'wish'
  | 'prayer'
  | 'household_request'
  | 'community_request'
  | 'clan_ambition'
  | 'research_proposal';

export type WishUrgency = 'low' | 'normal' | 'high' | 'urgent';

export type WishConfidenceLevel = 'established' | 'exploratory' | 'speculative';
export type WishAmbitionKind = 'urgent' | 'routine' | 'exploratory' | 'long_term';
export type WishManagementMode = 'manual' | 'auto_accept' | 'auto_safeguards';

/** Speed-tier wish cycle interval in real seconds (1x=10m, 2x=8m, 3x=6m, 4x=4m, 5x=2m). */
export const WISH_INTERVAL_REAL_SECONDS: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 600,
  2: 480,
  3: 360,
  4: 240,
  5: 120,
};

export function getWishIntervalRealSeconds(speed: number): number {
  const clamped = Math.max(1, Math.min(5, Math.round(speed || 1))) as 1 | 2 | 3 | 4 | 5;
  return WISH_INTERVAL_REAL_SECONDS[clamped];
}

export interface WishAutoGrantNotice {
  id: string;
  wishId: string;
  day: number;
  clanId: string;
  clanName: string;
  leaderName: string;
  title: string;
  summary: string;
  mode: WishManagementMode;
}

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
  /** Individual originator attribution — preserved even when grouped visually by clan or category */
  originatorAgentId?: string | null;
  originatorName?: string;
  originatorAge?: number;
  originatorLifeStage?: string;
  originatorHouseholdId?: string | null;
  requestType?: WishRequestType;
  /** False for reflective/emotional/gratitude prayers that have no material intervention to execute */
  actionable?: boolean;
  cycleId?: string;
  estimatedCostOrTime?: string;
  risks?: string;
  benefits?: string;
  decisionHistory?: Array<{ day: number; status: WishStatus; note: string }>;
  /** What the clan itself contributes (labor, planning, materials) toward this ambition */
  clanContribution?: string;
  /** Explicit physical/knowledge dependencies required for full realization */
  dependencies?: string[];
  confidenceLevel?: WishConfidenceLevel;
  ambitionKind?: WishAmbitionKind;
  templateKey?: string;
  /** Recognized clan leader representing the clan for this wish */
  leaderId?: string | null;
  leaderName?: string | null;
  leadershipStanding?: number;
  /** Resulting project ID queued in ProjectSystem when accepted */
  resultingProjectId?: string | null;
  /** Transaction ID generated when resolved */
  transactionId?: string | null;
  /** Diagnostic note if validation or execution failed */
  failureDiagnostics?: string | null;
  /** True when granted automatically under auto_accept or auto_safeguards */
  autoApproved?: boolean;
  /** Non-null when held for manual review under auto_safeguards */
  safeguardHoldReason?: string | null;
}

export type WishHistoryStatus = 'pending' | 'accepted' | 'declined' | 'fulfilled' | 'failed';

export interface WishHistoryEntry {
  transactionId: string;
  wishId: string;
  cycle: number;
  clanId: string;
  clanName: string;
  leaderId: string | null;
  leaderName: string;
  title: string;
  description: string;
  timestampDay: number;
  timestampTick: number;
  rewardSummary: string;
  status: WishHistoryStatus;
  resultingProjectId: string | null;
  diagnostics: string | null;
  autoApproved?: boolean;
}

export interface BulkWishResponseResult {
  processedCount: number;
  acceptedCount: number;
  alreadyResolvedCount: number;
  skippedExtraordinaryCount: number;
  skippedNonActionableCount?: number;
  acknowledgedPrayersCount?: number;
  fulfilledCount?: number;
  completedCount: number;
  partialCount: number;
  failedCount: number;
  failedWishes: Array<{ wishId: string; title: string; reason: string }>;
  snapshotSize: number;
  summary: string;
}

export interface WeeklyWishCouncil {
  /** Authoritative 10-simulated-month cycle index (1-based; named `week` for backward save compatibility) */
  week: number;
  cycleId?: string;
  issuedDay: number;
  season: string;
  /** Total living people eligible to originate wishes/prayers during this cycle */
  eligibleOriginatorsCount?: number;
  /** Primary actionable clan-grouped individual wishes (3 per clan) */
  wishes: ClanWish[];
  /** Individual personal wishes & heartfelt prayers (both reflective and actionable) from living residents */
  prayers?: ClanWish[];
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
  wishHistory?: WishHistoryEntry[];
  processedTransactionIds?: string[];
  clanTrustScores: Record<string, number>;
  totalAccepted: number;
  totalDeclined: number;
  totalIgnored: number;
  nextInterventionSeq?: number;
  mode?: WishManagementMode;
  autoGrantNotifications?: WishAutoGrantNotice[];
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
    items: Array<{ materialId: MaterialId; quantity: number }>,
    options?: { skipEconomyStep?: boolean }
  ) => { delivered: boolean; totalItemsAdded: number; escrowedCount?: number; reason?: string };
  grantPhysicalTool?: (clanId: string, toolType: ToolTypeId, wishId: string) => { ok: boolean; summary: string };
  triggerRainWeather?: (clanId: string, moistureBoost: number, durationDays: number) => { ok: boolean; summary: string };
  enrichClanSoil?: (clanId: string, fertilityBoost: number) => { ok: boolean; summary: string };
  introduceAnimalPair?: (clanId: string, species: AnimalSpeciesId) => { ok: boolean; summary: string };
  stockFishNearClan?: (clanId: string, count: number) => { ok: boolean; summary: string };
  grantTreasuryFunds?: (clanId: string, amount: number, reason: string) => { ok: boolean; summary: string };
  grantKnowledgeInsight?: (clanId: string, knowledgeId: KnowledgeId) => { ok: boolean; summary: string };
  /** Validates target clan & auto-repairs/resolves recognized clan leader before committing wish */
  validateClanAndLeader?: (clanId: string) => {
    ok: boolean;
    clanExists: boolean;
    hasStorage: boolean;
    leaderId: string | null;
    leaderName: string | null;
    reason?: string;
  };
  /** Safely queues a resulting construction/research/infrastructure project for an accepted wish */
  queueWishProject?: (wish: ClanWish) => { ok: boolean; projectId: string | null; summary?: string };
  /** Runs one batched economy step after Accept All instead of repeating per wish */
  flushEconomyAfterBatch?: () => void;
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
  clanContribution?: string;
  dependencies?: string[];
  confidenceLevel?: WishConfidenceLevel;
  ambitionKind?: WishAmbitionKind;
}

export class WishCouncilSystem {
  public lastGeneratedWeek = 0;
  public councils: WeeklyWishCouncil[] = [];
  public activeFocusModifiers: ClanFocusModifier[] = [];
  public interventions: WishIntervention[] = [];
  /** Persistent transaction history across all wish periods (pending/accepted/declined/fulfilled/failed) */
  public wishHistory: WishHistoryEntry[] = [];
  /** Idempotency registry ensuring each wish transaction is applied at most once */
  public processedTransactionIds: string[] = [];
  /** Non-serialized re-entrancy lock preventing concurrent/duplicate mutation of the same wish */
  private inFlightWishIds: Set<string> = new Set();
  /** Monotonic UI revision counter incremented on every confirmed state change */
  public revision = 0;
  /** Per-clan trust score (-100..+100) shaped by benefactor decisions */
  public clanTrustScores: Record<string, number> = {};
  public totalAccepted = 0;
  public totalDeclined = 0;
  public totalIgnored = 0;
  public mode: WishManagementMode = 'manual';
  public autoGrantNotifications: WishAutoGrantNotice[] = [];
  private nextInterventionSeq = 1;

  public getAllEntriesForCouncil(council: WeeklyWishCouncil): ClanWish[] {
    return [...(council.wishes ?? []), ...(council.prayers ?? [])];
  }

  public getPendingWishes(includePrayers = false): ClanWish[] {
    const out: ClanWish[] = [];
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') out.push(w);
      }
      if (includePrayers && c.prayers) {
        for (const p of c.prayers) {
          if (p.status === 'pending') out.push(p);
        }
      }
    }
    return out;
  }

  public getPendingCount(includePrayers = false): number {
    let count = 0;
    for (const c of this.councils) {
      for (const w of c.wishes) {
        if (w.status === 'pending') count++;
      }
      if (includePrayers && c.prayers) {
        for (const p of c.prayers) {
          if (p.status === 'pending') count++;
        }
      }
    }
    return count;
  }

  public getPendingActionableCount(): number {
    let count = 0;
    for (const c of this.councils) {
      for (const w of this.getAllEntriesForCouncil(c)) {
        if (w.status === 'pending' && w.actionable !== false) count++;
      }
    }
    return count;
  }

  public getPendingExtraordinaryCount(): number {
    let count = 0;
    for (const c of this.councils) {
      for (const w of this.getAllEntriesForCouncil(c)) {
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
      if (c.prayers) {
        const foundPrayer = c.prayers.find((p) => p.id === wishId);
        if (foundPrayer) return foundPrayer;
      }
    }
    return undefined;
  }

  /**
   * Cancels pending individual wishes whose originator has died, and expires unaddressed
   * pending wishes/prayers older than 2 completed 10-month cycles (distinct from declined/ignored).
   */
  public reconcileStaleRequests(currentCycle: number, dayCount: number, livingAgentIds: Set<string>): {
    cancelled: number;
    expired: number;
  } {
    let cancelled = 0;
    let expired = 0;
    for (const c of this.councils) {
      const entries = this.getAllEntriesForCouncil(c);
      for (const w of entries) {
        if (w.status !== 'pending') continue;
        if (w.originatorAgentId && !livingAgentIds.has(w.originatorAgentId)) {
          w.status = 'cancelled';
          w.outcomeSummary = `Cancelled on Day ${dayCount}: originator ${w.originatorName ?? w.originatorAgentId} passed away before review.`;
          w.decisionHistory = [...(w.decisionHistory ?? []), { day: dayCount, status: 'cancelled', note: 'Originator deceased' }];
          cancelled++;
          continue;
        }
        if (currentCycle - c.week >= 3) {
          w.status = 'expired';
          w.outcomeSummary = `Expired on Day ${dayCount}: unaddressed across 3 ten-month cycles (distinct from declined or ignored).`;
          w.decisionHistory = [...(w.decisionHistory ?? []), { day: dayCount, status: 'expired', note: 'Aged past 3 cycles' }];
          expired++;
        }
      }
    }
    return { cancelled, expired };
  }

  /**
   * Generates a 10-Simulated-Month Six-Clan Leader Wish Council for `ctx.week` (cycle index)
   * if and only if it has not yet been generated.
   * Each active clan has one recognized clan leader who submits the clan's single representative
   * wish for the period (Six clans = six wishes per wish period).
   */
  public generateWeeklyCouncil(ctx: WishGenerationContext): WeeklyWishCouncil | null {
    if (ctx.week <= 0 || ctx.week <= this.lastGeneratedWeek) return null;
    if (this.councils.some((c) => c.week === ctx.week)) {
      this.lastGeneratedWeek = Math.max(this.lastGeneratedWeek, ctx.week);
      return null;
    }

    const livingIds = new Set(ctx.inhabitants.filter((a) => a.alive).map((a) => a.id));
    this.reconcileStaleRequests(ctx.week, ctx.dayCount, livingIds);
    this.evaluatePastWishOutcomes(ctx);

    const wishes: ClanWish[] = [];
    const prayers: ClanWish[] = [];
    const clans = ctx.society.clans;
    const eligibleLiving = ctx.inhabitants.filter((a) => a.alive && a.ageYears >= 5);

    for (let cIdx = 0; cIdx < clans.length; cIdx++) {
      const clan = clans[cIdx];
      // Ensure each clan has an authoritative living recognized leader before submitting its wish
      ctx.society.ensureClanLeader(clan.id, ctx.inhabitants, ctx.dayCount, ctx.tick, ctx.history);
      const leaderWish = this.buildLeaderWishForClan(clan, cIdx, ctx);
      if (leaderWish) {
        wishes.push(leaderWish);
        this.upsertWishHistory({
          transactionId: `tx_${leaderWish.id}`,
          wishId: leaderWish.id,
          cycle: ctx.week,
          clanId: clan.id,
          clanName: clan.name,
          leaderId: leaderWish.leaderId ?? clan.leaderId ?? null,
          leaderName: leaderWish.leaderName ?? leaderWish.originatorName ?? `${clan.name} Leader`,
          title: leaderWish.title,
          description: leaderWish.requestText,
          timestampDay: ctx.dayCount,
          timestampTick: ctx.tick,
          rewardSummary: leaderWish.resourceRequirements,
          status: 'pending',
          resultingProjectId: null,
          diagnostics: null,
        });
      }
    }

    const cycleId = `cycle_${ctx.week}`;
    const council: WeeklyWishCouncil = {
      week: ctx.week,
      cycleId,
      issuedDay: ctx.dayCount,
      season: ctx.season,
      eligibleOriginatorsCount: eligibleLiving.length,
      wishes,
      prayers,
    };

    this.councils.push(council);
    this.lastGeneratedWeek = ctx.week;
    this.revision++;

    // Prune expired focus modifiers
    this.activeFocusModifiers = this.activeFocusModifiers.filter((m) => m.expiresDay >= ctx.dayCount);

    ctx.history.record({
      tick: ctx.tick,
      day: ctx.dayCount,
      category: 'wish',
      title: `Cycle ${ctx.week} Six-Clan Leader Wish Council (${ctx.season})`,
      description: `The recognized leaders of ${wishes.length} active clan(s) each presented their clan's priority wish for Cycle ${ctx.week}.`,
      involvedAgentIds: wishes
        .map((w) => w.leaderId ?? w.originatorAgentId)
        .filter((id): id is string => Boolean(id))
        .slice(0, 12),
      landmark: ctx.week === 1,
    });

    return council;
  }

  private upsertWishHistory(entry: WishHistoryEntry): void {
    const idx = this.wishHistory.findIndex((h) => h.wishId === entry.wishId);
    if (idx >= 0) {
      this.wishHistory[idx] = { ...this.wishHistory[idx], ...entry };
    } else {
      this.wishHistory.push(entry);
      if (this.wishHistory.length > 320) {
        this.wishHistory.splice(0, this.wishHistory.length - 320);
      }
    }
  }

  /**
   * Generates grounded individual personal wishes & heartfelt prayers (both reflective and actionable)
   * directly from real living individuals (including age-appropriate children, artisans, parents, elders).
   * Bounded to 2 entries per clan per 10-month cycle so even 25,000+ populations remain fast and readable.
   */
  private buildIndividualPrayersForClan(
    clan: Clan,
    clanIndex: number,
    ctx: WishGenerationContext
  ): ClanWish[] {
    const eligible = ctx.inhabitants.filter((a) => a.alive && a.clanId === clan.id && a.ageYears >= 5);
    if (eligible.length === 0) return [];

    const out: ClanWish[] = [];
    const stockpile = ctx.stockpiles.find((s) => s.clanId === clan.id) ?? ctx.stockpiles[0] ?? null;
    const loc = stockpile
      ? { ...stockpile.position }
      : { x: Math.round(clan.territoryCenter.x), y: 17, z: Math.round(clan.territoryCenter.z) };
    const cycleId = `cycle_${ctx.week}`;

    // Deterministic rotation across all eligible individuals so every living person gets a voice over cycles
    const child = eligible.find((a) => a.ageYears >= 5 && a.ageYears < 14);
    const expectantOrParent = eligible.find((a) => Boolean(a.pregnancy) || a.childrenIds.length > 0);
    const elder = eligible.find((a) => a.lifeStage === 'elder');
    const rotatedPerson = eligible[(ctx.week * 3 + clanIndex) % eligible.length];

    // Entry 1: Heartfelt Reflective Prayer (non-actionable emotional/gratitude/protection prayer — clearly labeled!)
    const prayerOriginator = expectantOrParent ?? elder ?? child ?? rotatedPerson;
    const isChildPrayer = prayerOriginator.ageYears < 14;
    const isExpectant = Boolean(prayerOriginator.pregnancy);
    const prayerTitle = isExpectant
      ? `${prayerOriginator.name}'s Prayer for a Healthy Birth`
      : isChildPrayer
      ? `${prayerOriginator.name}'s Childhood Wonder Prayer`
      : prayerOriginator.hunger > 45
      ? `${prayerOriginator.name}'s Prayer for Kind Seasons`
      : `${prayerOriginator.name}'s Gratitude for ${clan.name}'s Hearth`;
    const prayerText = isExpectant
      ? `"May our child arrive strong and warm in ${ctx.season}, surrounded by steady hands and full hearths."`
      : isChildPrayer
      ? `"I watched the clouds and trees today and wished for everyone in ${clan.name} to stay safe and play together."`
      : prayerOriginator.hunger > 45
      ? `"May the coming rains nourish our wild meadows and gardens so no table in ${clan.name} goes bare."`
      : `"We give quiet thanks for shelter, clean water, and the neighbors who share work beside us in ${clan.name}."`;

    out.push({
      id: `prayer_c${ctx.week}_cl${clanIndex + 1}_reflective`,
      week: ctx.week,
      cycleId,
      dayIssued: ctx.dayCount,
      clanId: clan.id,
      clanName: clan.name,
      clanColorHex: clan.primaryHex,
      slotIndex: 1,
      category: 'culture',
      urgency: 'low',
      extraordinary: false,
      requestType: 'prayer',
      actionable: false,
      originatorAgentId: prayerOriginator.id,
      originatorName: prayerOriginator.name,
      originatorAge: Math.floor(prayerOriginator.ageYears),
      originatorLifeStage: prayerOriginator.lifeStage,
      originatorHouseholdId: prayerOriginator.householdId,
      title: prayerTitle,
      requestText: prayerText,
      rationale: `Reflective personal prayer originated by ${prayerOriginator.name} (age ${Math.floor(prayerOriginator.ageYears)}, ${prayerOriginator.lifeStage}) during ${ctx.season}.`,
      involvedPeople: [prayerOriginator.name],
      involvedHouseholdIds: prayerOriginator.householdId ? [prayerOriginator.householdId] : [],
      location: loc,
      resourceRequirements: 'Reflective Prayer (no material grant required)',
      grantedItems: [],
      interventionKind: 'resource_delivery',
      acceptEffectText: 'Acknowledges this reflective prayer in the chronicle and uplifts clan trust gently.',
      declineEffectText: 'Marks the reflection without blessing; no material penalty.',
      ignoreEffectText: 'Leaves the prayer unacknowledged in the archive.',
      estimatedCostOrTime: 'Immediate acknowledgement (0 material cost)',
      risks: 'None — purely reflective personal expression.',
      benefits: 'Records individual lived voices and strengthens community morale.',
      status: 'pending',
      respondedDay: null,
      respondedTick: null,
      interventionId: null,
      outcomeEvaluated: false,
      outcomeSummary: null,
      decisionHistory: [{ day: ctx.dayCount, status: 'pending', note: 'Originated by resident' }],
      templateKey: 'individual_reflective_prayer',
    });

    // Entry 2: Actionable Personal/Household/Child/Research Wish from a distinct living individual
    const personalOriginator =
      eligible.find((a) => a.id !== prayerOriginator.id && a.ageYears >= 5 && a.ageYears < 14) ??
      eligible.find((a) => a.id !== prayerOriginator.id && a.personality.curiosity >= 0.65) ??
      eligible[(ctx.week * 5 + clanIndex + 1) % eligible.length];

    const isChildWish = personalOriginator.ageYears < 14;
    const isResearchWish = !isChildWish && personalOriginator.personality.curiosity >= 0.62;
    const reqType: WishRequestType = isResearchWish
      ? 'research_proposal'
      : isChildWish
      ? 'wish'
      : 'household_request';

    out.push({
      id: `indiv_c${ctx.week}_cl${clanIndex + 1}_personal`,
      week: ctx.week,
      cycleId,
      dayIssued: ctx.dayCount,
      clanId: clan.id,
      clanName: clan.name,
      clanColorHex: clan.primaryHex,
      slotIndex: 2,
      category: isResearchWish ? 'knowledge' : isChildWish ? 'culture' : 'shelter',
      urgency: personalOriginator.hunger > 60 ? 'high' : 'normal',
      extraordinary: false,
      requestType: reqType,
      actionable: true,
      originatorAgentId: personalOriginator.id,
      originatorName: personalOriginator.name,
      originatorAge: Math.floor(personalOriginator.ageYears),
      originatorLifeStage: personalOriginator.lifeStage,
      originatorHouseholdId: personalOriginator.householdId,
      title: isChildWish
        ? `${personalOriginator.name}'s Wish for Orchard Fruit & Story Hearth`
        : isResearchWish
        ? `${personalOriginator.name}'s Workshop Study Materials`
        : `${personalOriginator.name}'s Household Repair & Comfort Kit`,
      requestText: isChildWish
        ? `${personalOriginator.name} (age ${Math.floor(personalOriginator.ageYears)}) hopes for 3 sweet orchard fruit and 2 timber planks to build a carved play bench beside the family hearth.`
        : isResearchWish
        ? `${personalOriginator.name} (age ${Math.floor(personalOriginator.ageYears)}) requests 2 quartz, 2 clay, and 2 copper ore to test practical workshop ideas and record findings for ${clan.name}.`
        : `${personalOriginator.name} (age ${Math.floor(personalOriginator.ageYears)}) asks for 3 timber planks and 2 woven cloth to mend roof drafts and furnish their family home.`,
      rationale: `Personal ${reqType.replace('_', ' ')} grounded in ${personalOriginator.name}'s age (${Math.floor(personalOriginator.ageYears)}), role (${personalOriginator.economicRole}), and household needs.`,
      involvedPeople: [personalOriginator.name],
      involvedHouseholdIds: personalOriginator.householdId ? [personalOriginator.householdId] : [],
      location: {
        x: Math.round(personalOriginator.x),
        y: Math.round(personalOriginator.y),
        z: Math.round(personalOriginator.z),
      },
      resourceRequirements: isChildWish
        ? '3 Fruit, 2 Timber Planks'
        : isResearchWish
        ? '2 Quartz, 2 Clay, 2 Copper Ore'
        : '3 Timber Planks, 2 Cloth',
      grantedItems: isChildWish
        ? [
            { materialId: MaterialId.FRUIT, quantity: 3 },
            { materialId: MaterialId.TIMBER_PLANK, quantity: 2 },
          ]
        : isResearchWish
        ? [
            { materialId: MaterialId.QUARTZ, quantity: 2 },
            { materialId: MaterialId.CLAY, quantity: 2 },
            { materialId: MaterialId.COPPER_ORE, quantity: 2 },
          ]
        : [
            { materialId: MaterialId.TIMBER_PLANK, quantity: 3 },
            { materialId: MaterialId.CLOTH, quantity: 2 },
          ],
      interventionKind: 'resource_delivery',
      goalFocusBias: isResearchWish ? { EXPERIMENT: 14, TEACH: 8 } : { BUILD_HOME: 10 },
      acceptEffectText: `Delivers real conserved materials to ${clan.name} specifically in support of ${personalOriginator.name}'s request.`,
      declineEffectText: `${personalOriginator.name} postpones this personal ambition until household surplus grows.`,
      ignoreEffectText: 'No external materials arrive; household continues self-reliantly.',
      estimatedCostOrTime: 'Conserved stockpile delivery; 1-2 sim days local assembly',
      risks: 'Minor stockpile space use if camp storage is near capacity.',
      benefits: isResearchWish
        ? 'Accelerates empirical trials and intergenerational teaching.'
        : 'Directly improves individual household comfort and morale.',
      status: 'pending',
      respondedDay: null,
      respondedTick: null,
      interventionId: null,
      outcomeEvaluated: false,
      outcomeSummary: null,
      decisionHistory: [{ day: ctx.dayCount, status: 'pending', note: 'Originated by individual resident' }],
      templateKey: `individual_${reqType}`,
    });

    return out;
  }

  private buildLeaderWishForClan(
    clan: Clan,
    clanIndex: number,
    ctx: WishGenerationContext
  ): ClanWish | null {
    const members = ctx.inhabitants.filter((a) => a.alive && a.clanId === clan.id);
    const households: Household[] = ctx.society.households.filter((h) => h.clanId === clan.id);
    const stockpile = ctx.stockpiles.find((s) => s.clanId === clan.id) ?? ctx.stockpiles[0] ?? null;
    const leader =
      (clan.leaderId ? members.find((m) => m.id === clan.leaderId) : undefined) ??
      members[0] ??
      null;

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

    // 9. Founding Lineage & Family Continuity wish (non-coercive food/shelter/childcare support)
    const partneredCount = members.filter((m) => Boolean(m.partnerId)).length;
    if (members.length > 0 && (members.length <= 8 || partneredCount < 4)) {
      candidates.push({
        key: 'founding_lineage_continuity',
        priority: 62 + (members.length <= 4 ? 14 : 4),
        category: 'community',
        urgency: members.length <= 3 ? 'urgent' : 'high',
        title: 'Founding Family Provisions & Shelter Materials',
        requestText: `Provide 5 cooked meals, 4 timber planks, and 2 woven cloth so ${clan.name}'s young founders can build independent family homes and raise their first generation safely.`,
        rationale: `${clan.name} currently has ${members.length} living member(s) and ${Math.floor(partneredCount / 2)} established partnership(s).`,
        resourceRequirements: '5 Cooked Meals, 4 Timber Planks, 2 Cloth',
        grantedItems: [
          { materialId: MaterialId.COOKED_MEAL, quantity: 5 },
          { materialId: MaterialId.TIMBER_PLANK, quantity: 4 },
          { materialId: MaterialId.CLOTH, quantity: 2 },
        ],
        interventionKind: 'resource_delivery',
        goalFocusBias: { BUILD_SHELTER: 16, CARE_FOR_CHILD: 12, SHARE_KNOWLEDGE: 10 },
        acceptEffectText: 'Supports household stability and newborn care without forcing births or relationships.',
        declineEffectText: 'Founders continue building homes and provisioning families solely through local gathering.',
        ignoreEffectText: 'Clan demographics evolve entirely on local food and shelter availability.',
        clanContribution: `${clan.name} adults commit carpentry labor and shared hearth duties.`,
        dependencies: ['Stable food reserve', 'Safe family shelter'],
        confidenceLevel: 'established',
        ambitionKind: 'long_term',
      });
    }

    // 10. Nutrition, Protein Adequacy & Physical Conditioning wish
    const avgProtein = members.reduce((s, m) => s + (m.nutrition?.proteinG ?? 45), 0) / Math.max(1, members.length);
    if (avgProtein < 65 || ctx.week % 3 === 1) {
      candidates.push({
        key: 'nutrition_conditioning_program',
        priority: 52 + (avgProtein < 52 ? 16 : 4),
        category: 'survival',
        urgency: avgProtein < 45 ? 'high' : 'normal',
        title: 'High-Protein Rations & Conditioning Diet',
        requestText: `Deliver 4 cooked meat, 4 legumes, and 3 eggs to improve protein adequacy and athletic recovery across ${clan.name} households.`,
        rationale: `Average clan protein intake is ${avgProtein.toFixed(0)}g; sustained nutrition supports healthy growth and work endurance.`,
        resourceRequirements: '4 Cooked Meat, 4 Legumes, 3 Eggs',
        grantedItems: [
          { materialId: MaterialId.COOKED_MEAT, quantity: 4 },
          { materialId: MaterialId.LEGUMES, quantity: 4 },
          { materialId: MaterialId.EGGS, quantity: 3 },
        ],
        interventionKind: 'resource_delivery',
        goalFocusBias: { COOK_FOOD: 12, GATHER_FOOD: 10 },
        acceptEffectText: 'Improves household protein quality and recovery without causing instant size jumps.',
        declineEffectText: 'Clan balances diets through local fishing, foraging, and livestock care.',
        ignoreEffectText: 'Household nutrition remains tied to existing food production.',
        clanContribution: 'Clan cooks prepare balanced family rations and monitor youth health.',
        dependencies: ['Sustained multi-day recovery & clean water'],
        confidenceLevel: 'established',
        ambitionKind: 'routine',
      });
    }

    // 11. Transportation, Roads, Rafts & Exploration Expedition wish (strictly knowledge-bounded!)
    const clanKnowIds = new Set(ctx.knowledge.getClanKnowledge(clan.id));
    const knowsAdvancedCraft = clanKnowIds.size >= 4;
    candidates.push({
      key: knowsAdvancedCraft ? 'transport_cart_bridge_work' : 'exploration_trail_raft',
      priority: 50 + Math.round(avgCuriosity * 14) + (clan.discoveredClanIds.length === 0 ? 10 : 0),
      category: 'exploration',
      urgency: 'normal',
      title: knowsAdvancedCraft
        ? 'Timber Bridge, Cart & Road Survey Supplies'
        : 'Trail Marking & River Raft Timber Kit',
      requestText: knowsAdvancedCraft
        ? `Supply 6 timber planks, 4 raw stone, and 3 cordage so ${clan.name} builders can frame a wheeled cart and improve regional travel trails.`
        : `Supply 5 hardwood logs, 4 cordage, and 3 preserved rations so ${clan.name} scouts can test a lashed river raft and map adjacent valleys.`,
      rationale: `${clan.name} has discovered ${clan.discoveredClanIds.length} neighboring clan(s) and seeks safer regional travel.`,
      resourceRequirements: knowsAdvancedCraft
        ? '6 Timber Planks, 4 Raw Stone, 3 Cordage'
        : '5 Wood, 4 Cordage, 3 Preserved Food',
      grantedItems: knowsAdvancedCraft
        ? [
            { materialId: MaterialId.TIMBER_PLANK, quantity: 6 },
            { materialId: MaterialId.RAW_STONE, quantity: 4 },
            { materialId: MaterialId.CORDAGE, quantity: 3 },
          ]
        : [
            { materialId: MaterialId.WOOD, quantity: 5 },
            { materialId: MaterialId.CORDAGE, quantity: 4 },
            { materialId: MaterialId.PRESERVED_FOOD, quantity: 3 },
          ],
      interventionKind: 'resource_delivery',
      goalFocusBias: { EXPLORE_TERRAIN: 16, BUILD_SHELTER: 8 },
      acceptEffectText: 'Provides real timber, lashings, and expedition rations for physical travel improvements.',
      declineEffectText: 'Scouts chart routes on foot as spare timber becomes available.',
      ignoreEffectText: 'Regional exploration continues organically.',
      clanContribution: `${clan.name} pathfinders survey routes and assemble frames by hand.`,
      dependencies: knowsAdvancedCraft
        ? ['Woodworking joinery', 'Cleared trail corridor']
        : ['Waterway access', 'Cordage lashing skill'],
      confidenceLevel: 'exploratory',
      ambitionKind: 'exploratory',
    });

    // 12. Creative Civic, Architecture & Cultural Landmark wish (knowledge-grounded!)
    const landmarkTemplates = [
      {
        key: 'civic_shared_granary_blueprint',
        title: 'Modular Timber Granary & Archive Hall',
        requestText: `Provide 6 stone bricks, 6 timber planks, and 2 clay pots so ${clan.name} can raise a weatherproof community granary and record-keeping hall.`,
        reqs: '6 Stone Masonry, 6 Timber Planks, 2 Pottery Vessels',
        items: [
          { materialId: MaterialId.STONE_BRICK, quantity: 6 },
          { materialId: MaterialId.TIMBER_PLANK, quantity: 6 },
          { materialId: MaterialId.POTTERY_VESSEL, quantity: 2 },
        ],
        contrib: 'Clan masons draft and refine a reusable modular blueprint during construction.',
        deps: ['Level stone foundation', 'Masonry & carpentry labor'],
        confidence: 'established' as WishConfidenceLevel,
      },
      {
        key: 'civic_botanical_herb_garden',
        title: 'Clan Botanical & Medicinal Herb Garden',
        requestText: `Grant 5 fertile loam, 4 wild seeds, and 3 herbs so ${clan.name} growers can cultivate a dedicated medicinal and botanical trial plot.`,
        reqs: '5 Fertile Loam, 4 Seeds, 3 Herbs',
        items: [
          { materialId: MaterialId.FERTILE_SOIL, quantity: 5 },
          { materialId: MaterialId.SEEDS, quantity: 4 },
          { materialId: MaterialId.HERBS, quantity: 3 },
        ],
        contrib: 'Clan foragers catalog edible roots, herbs, and soil moisture responses.',
        deps: ['Irrigated plot', 'Seed conservation'],
        confidence: 'exploratory' as WishConfidenceLevel,
      },
      {
        key: 'civic_solar_sundial_observatory',
        title: 'Stone Sundial & Sky-Observation Terrace',
        requestText: `Supply 6 dressed stone bricks, 2 quartz crystals, and 3 timber planks so ${clan.name} thinkers can erect a horizon marker to track seasons and lunar phases.`,
        reqs: '6 Stone Masonry, 2 Quartz, 3 Timber Planks',
        items: [
          { materialId: MaterialId.STONE_BRICK, quantity: 6 },
          { materialId: MaterialId.QUARTZ, quantity: 2 },
          { materialId: MaterialId.TIMBER_PLANK, quantity: 3 },
        ],
        contrib: 'Curious clan elders track seasonal sunrise angles to improve planting schedules.',
        deps: ['Clear hilltop sightline', 'Masonry labor'],
        confidence: 'speculative' as WishConfidenceLevel,
      },
    ];
    const lm = landmarkTemplates[(ctx.week + clanIndex) % landmarkTemplates.length];
    candidates.push({
      key: lm.key,
      priority: 46 + Math.round(avgCuriosity * 14) + (ctx.week >= 2 ? 8 : 0),
      category: 'culture',
      urgency: 'low',
      title: lm.title,
      requestText: lm.requestText,
      rationale: `${clan.name} seeks lasting civic craft and cultural expression alongside daily survival.`,
      resourceRequirements: lm.reqs,
      grantedItems: lm.items,
      interventionKind: 'resource_delivery',
      goalFocusBias: { BUILD_SHELTER: 10, EXPERIMENT: 10, TEACH: 8 },
      acceptEffectText: 'Supplies real building and study materials for a clan-driven civic landmark.',
      declineEffectText: 'Clan postpones ornamental civic work until surplus materials accumulate.',
      ignoreEffectText: 'Civic ambitions remain unfunded this week.',
      clanContribution: lm.contrib,
      dependencies: lm.deps,
      confidenceLevel: lm.confidence,
      ambitionKind: 'long_term',
    });

    // Duplicate suppression: avoid repeating identical wish templates for the same clan in back-to-back weeks
    const prevCouncil = this.councils.find((c) => c.week === ctx.week - 1);
    const prevKeysForClan = new Set<string>(
      (prevCouncil?.wishes ?? [])
        .filter((w) => w.clanId === clan.id && w.templateKey)
        .map((w) => w.templateKey as string)
    );

    // Weight candidates by evolving clan personality so different clans naturally prioritize different paths
    const pers = clan.personality;
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (pers) {
        if (cand.category === 'shelter') cand.priority += Math.round(pers.construction * 14);
        else if (cand.category === 'knowledge') cand.priority += Math.round(pers.science * 16);
        else if (cand.category === 'agriculture' || cand.category === 'livestock') cand.priority += Math.round(pers.agriculture * 14);
        else if (cand.category === 'exploration') cand.priority += Math.round(pers.exploration * 16);
        else if (cand.category === 'economy') cand.priority += Math.round(pers.trade * 16);
        else if (cand.category === 'culture' || cand.category === 'community') cand.priority += Math.round(pers.culture * 12);
      }
      const jitter = ((ctx.week * 13 + clanIndex * 7 + i * 5) % 9) - 4;
      cand.priority += jitter;
      if (prevKeysForClan.has(cand.key) && cand.urgency !== 'urgent') {
        cand.priority -= 24;
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);
    const c = candidates[0];
    if (!c) return null;

    const leaderName = leader?.name ?? clan.leaderName ?? `${clan.name} Elder`;
    const requestType: WishRequestType =
      c.category === 'knowledge'
        ? 'research_proposal'
        : c.category === 'community' || c.category === 'culture'
        ? 'community_request'
        : c.category === 'shelter'
        ? 'household_request'
        : 'clan_ambition';

    return {
      id: `wish_w${ctx.week}_c${clanIndex + 1}_s1`,
      week: ctx.week,
      cycleId: `cycle_${ctx.week}`,
      dayIssued: ctx.dayCount,
      clanId: clan.id,
      clanName: clan.name,
      clanColorHex: clan.primaryHex,
      slotIndex: 1,
      category: c.category,
      urgency: c.urgency,
      extraordinary: Boolean(c.extraordinary),
      requestType,
      actionable: true,
      leaderId: leader?.id ?? clan.leaderId ?? null,
      leaderName,
      leadershipStanding: clan.leadershipScore ?? 50,
      originatorAgentId: leader?.id ?? null,
      originatorName: leaderName,
      originatorAge: leader ? Math.floor(leader.ageYears) : undefined,
      originatorLifeStage: leader?.lifeStage,
      originatorHouseholdId: leader?.householdId ?? involvedHouseholdIds[0] ?? null,
      title: c.title,
      requestText: c.requestText,
      rationale: c.rationale,
      involvedPeople: leader ? [leader.name, ...involvedPeople.filter((n) => n !== leader.name).slice(0, 3)] : involvedPeople,
      involvedHouseholdIds,
      location: {
        x: Number.isFinite(loc.x) ? Math.round(loc.x) : 0,
        y: Number.isFinite(loc.y) ? Math.round(loc.y) : 17,
        z: Number.isFinite(loc.z) ? Math.round(loc.z) : 0,
      },
      resourceRequirements: c.resourceRequirements,
      grantedItems: c.grantedItems,
      interventionKind: c.interventionKind,
      interventionPayload: c.interventionPayload,
      goalFocusBias: c.goalFocusBias,
      acceptEffectText: c.acceptEffectText,
      declineEffectText: c.declineEffectText,
      ignoreEffectText: c.ignoreEffectText,
      estimatedCostOrTime: c.extraordinary ? 'Extraordinary intervention · multi-day effect' : 'Conserved material delivery + clan labor',
      risks: c.extraordinary ? 'Shifts local environmental or economic balance.' : 'Requires storage space and local follow-through.',
      benefits: c.acceptEffectText,
      status: 'pending',
      respondedDay: null,
      respondedTick: null,
      interventionId: null,
      outcomeEvaluated: false,
      outcomeSummary: null,
      decisionHistory: [{ day: ctx.dayCount, status: 'pending', note: `Presented by Clan Leader ${leaderName}` }],
      clanContribution:
        c.clanContribution ?? `${clan.name} members provide local labor, storage, and follow-through.`,
      dependencies: c.dependencies ?? ['Available clan stockpile capacity', 'Local worker time'],
      confidenceLevel: c.confidenceLevel ?? (c.category === 'knowledge' ? 'exploratory' : 'established'),
      ambitionKind:
        c.ambitionKind ??
        (c.urgency === 'urgent' ? 'urgent' : c.category === 'exploration' ? 'exploratory' : 'routine'),
      templateKey: c.key,
      resultingProjectId: null,
      transactionId: null,
      failureDiagnostics: null,
    };
  }

  /**
   * Validates a wish before committing any state mutation.
   * Checks existence, pending status, duplicate/in-flight lock, target clan, leader integrity,
   * finite coordinates, and valid material/reward grants.
   */
  public validateWishBeforeAccept(
    wish: ClanWish | undefined,
    handlers?: Partial<InterventionExecutionHandlers>,
    skipInFlightLockCheck = false
  ): {
    ok: boolean;
    reason?: string;
    repairedLeaderId?: string | null;
    repairedLeaderName?: string | null;
  } {
    if (!wish) return { ok: false, reason: 'Wish not found.' };
    if (wish.status !== 'pending') {
      return { ok: false, reason: `Wish already resolved (${wish.status}).` };
    }
    const txId = `tx_${wish.id}`;
    if (!skipInFlightLockCheck && this.inFlightWishIds.has(wish.id)) {
      return { ok: false, reason: 'Wish transaction is already in progress.' };
    }
    if (this.processedTransactionIds.includes(txId)) {
      return { ok: false, reason: 'Duplicate transaction blocked (wish already processed).' };
    }
    if (!wish.clanId || typeof wish.clanId !== 'string') {
      return { ok: false, reason: 'Wish has missing or invalid target clanId.' };
    }

    // Validate granted resource items across BOTH payload and grantedItems (never allow NaN, negative, or unknown MaterialId)
    if (wish.interventionPayload?.items !== undefined && !Array.isArray(wish.interventionPayload.items)) {
      return { ok: false, reason: 'Wish intervention payload items array is malformed.' };
    }
    if (wish.grantedItems !== undefined && !Array.isArray(wish.grantedItems)) {
      return { ok: false, reason: 'Wish grantedItems array is malformed.' };
    }
    const allItems = [
      ...(wish.interventionPayload?.items ?? []),
      ...(wish.grantedItems ?? []),
    ];
    for (const item of allItems) {
      if (!item || typeof item.materialId !== 'number' || !Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 10000) {
        return { ok: false, reason: `Invalid reward item quantity or material (${String(item?.materialId)}).` };
      }
      if (item.materialId === MaterialId.AIR || !MATERIALS[item.materialId]) {
        return { ok: false, reason: `Unknown material ID ${item.materialId} in wish reward.` };
      }
    }

    // Validate finite location coordinates
    if (!wish.location || !Number.isFinite(wish.location.x) || !Number.isFinite(wish.location.y) || !Number.isFinite(wish.location.z)) {
      return { ok: false, reason: 'Wish contains invalid or non-finite world coordinates.' };
    }

    // Validate target clan, storage availability, and active recognized leader via engine hook
    if (handlers?.validateClanAndLeader) {
      const check = handlers.validateClanAndLeader(wish.clanId);
      if (!check.ok || !check.clanExists) {
        return { ok: false, reason: check.reason ?? `Target clan ${wish.clanId} is unavailable.` };
      }
      if (!check.hasStorage && allItems.length > 0) {
        return { ok: false, reason: check.reason ?? `No receiving storage exists for clan ${wish.clanName}.` };
      }
      return {
        ok: true,
        repairedLeaderId: check.leaderId,
        repairedLeaderName: check.leaderName,
      };
    }

    return { ok: true };
  }

  /**
   * Transaction-based Wish Response: ACCEPT, DECLINE, or IGNORE.
   * - Pre-validates wish, target clan, leader, rewards, and duplicate/re-entrancy locks.
   * - Applies reward at most once inside an atomic try/catch with full counter/modifier rollback on error.
   * - Never crashes the simulation on a failed wish; logs full diagnostics into `wishHistory`.
   */
  public respondToWish(params: {
    wishId: string;
    decision: 'accepted' | 'declined' | 'ignored';
    dayCount: number;
    tick: number;
    deliverCarePackage: InterventionExecutionHandlers['deliverCarePackage'];
    handlers?: Partial<InterventionExecutionHandlers>;
    history: HistoryLog;
    skipEconomyStep?: boolean;
  }): {
    ok: boolean;
    wish?: ClanWish;
    intervention?: WishIntervention;
    transactionId?: string;
    diagnostics?: string;
    message: string;
  } {
    const { wishId, decision, dayCount, tick, deliverCarePackage, handlers, history, skipEconomyStep = false } = params;
    const wish = this.getWishById(wishId);
    if (!wish) return { ok: false, message: 'Wish not found.', diagnostics: `Missing wishId=${wishId}` };
    if (wish.status !== 'pending') {
      return {
        ok: false,
        message: `Wish already marked as ${wish.status}.`,
        wish,
        diagnostics: `Non-pending status=${wish.status}`,
      };
    }

    const txId = `tx_${wish.id}`;
    if (this.inFlightWishIds.has(wish.id) || this.processedTransactionIds.includes(txId)) {
      return {
        ok: false,
        message: 'Duplicate wish transaction prevented.',
        wish,
        transactionId: txId,
        diagnostics: 'Idempotency guard blocked duplicate execution',
      };
    }

    // Lock transaction against concurrent re-entry
    this.inFlightWishIds.add(wish.id);

    const prevTrust = this.clanTrustScores[wish.clanId] ?? 0;
    const prevAccepted = this.totalAccepted;
    const prevFocusLen = this.activeFocusModifiers.length;
    const prevInterventionsLen = this.interventions.length;

    try {
      if (decision === 'accepted') {
        const validation = this.validateWishBeforeAccept(wish, handlers, true);
        if (!validation.ok) {
          wish.status = 'failed';
          wish.respondedDay = dayCount;
          wish.respondedTick = tick;
          wish.transactionId = txId;
          wish.failureDiagnostics = validation.reason ?? 'Validation failed';
          wish.outcomeSummary = `Failed validation on Day ${dayCount}: ${wish.failureDiagnostics}`;
          wish.decisionHistory = [
            ...(wish.decisionHistory ?? []),
            { day: dayCount, status: 'failed', note: wish.failureDiagnostics },
          ];
          this.upsertWishHistory({
            transactionId: txId,
            wishId: wish.id,
            cycle: wish.week,
            clanId: wish.clanId,
            clanName: wish.clanName,
            leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
            leaderName: wish.leaderName ?? wish.originatorName ?? `${wish.clanName} Leader`,
            title: wish.title,
            description: wish.requestText,
            timestampDay: dayCount,
            timestampTick: tick,
            rewardSummary: wish.resourceRequirements,
            status: 'failed',
            resultingProjectId: null,
            diagnostics: wish.failureDiagnostics,
          });
          this.revision++;
          return {
            ok: false,
            wish,
            transactionId: txId,
            diagnostics: wish.failureDiagnostics,
            message: `Wish validation failed: ${wish.failureDiagnostics}`,
          };
        }

        // Refresh leader attribution if auto-repaired after succession
        if (validation.repairedLeaderId) {
          wish.leaderId = validation.repairedLeaderId;
          wish.leaderName = validation.repairedLeaderName ?? wish.leaderName;
        }

        wish.respondedDay = dayCount;
        wish.respondedTick = tick;
        wish.transactionId = txId;
        this.totalAccepted++;
        this.clanTrustScores[wish.clanId] = Math.min(100, prevTrust + (wish.actionable === false ? 3 : 6));
        wish.decisionHistory = [
          ...(wish.decisionHistory ?? []),
          { day: dayCount, status: 'accepted', note: 'Validated and accepted by observer' },
        ];

        // Non-actionable reflective prayers (legacy saves) acknowledged cleanly
        if (wish.actionable === false) {
          wish.status = 'fulfilled';
          wish.outcomeSummary = `Day ${dayCount}: Reflective prayer from ${wish.originatorName ?? wish.clanName} acknowledged and recorded.`;
          wish.decisionHistory.push({ day: dayCount, status: 'fulfilled', note: 'Reflective prayer acknowledged' });
          this.processedTransactionIds.push(txId);
          this.upsertWishHistory({
            transactionId: txId,
            wishId: wish.id,
            cycle: wish.week,
            clanId: wish.clanId,
            clanName: wish.clanName,
            leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
            leaderName: wish.leaderName ?? wish.originatorName ?? wish.clanName,
            title: wish.title,
            description: wish.requestText,
            timestampDay: dayCount,
            timestampTick: tick,
            rewardSummary: 'Reflective acknowledgement',
            status: 'fulfilled',
            resultingProjectId: null,
            diagnostics: null,
          });
          history.record({
            tick,
            day: dayCount,
            category: 'wish',
            title: `Prayer Acknowledged (${wish.originatorName ?? wish.clanName})`,
            description: `${wish.title} — ${wish.requestText}`,
            involvedAgentIds: wish.originatorAgentId ? [wish.originatorAgentId] : [],
            clanId: wish.clanId,
            location: { ...wish.location },
          });
          this.revision++;
          return {
            ok: true,
            wish,
            transactionId: txId,
            message: `Acknowledged prayer from ${wish.originatorName ?? wish.clanName}.`,
          };
        }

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
            expiresDay: dayCount + 30,
            biases: { ...wish.goalFocusBias },
            sourceWishId: wish.id,
            reason: wish.title,
          });
        }

        // Execute intervention inside transaction guard
        const allHandlers: InterventionExecutionHandlers = {
          deliverCarePackage: (cid, items) => deliverCarePackage(cid, items, { skipEconomyStep }),
          ...handlers,
        };
        this.executeSingleIntervention(intervention, wish, dayCount, tick, allHandlers, history, skipEconomyStep);

        // If execution failed completely, roll back counters & focus modifier cleanly
        const postExecStatus = wish.status as WishStatus;
        if (postExecStatus === 'failed') {
          this.totalAccepted = prevAccepted;
          this.clanTrustScores[wish.clanId] = prevTrust;
          this.activeFocusModifiers.length = prevFocusLen;
          wish.failureDiagnostics = intervention.failureReason ?? 'Intervention execution failed';
          this.upsertWishHistory({
            transactionId: txId,
            wishId: wish.id,
            cycle: wish.week,
            clanId: wish.clanId,
            clanName: wish.clanName,
            leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
            leaderName: wish.leaderName ?? wish.originatorName ?? `${wish.clanName} Leader`,
            title: wish.title,
            description: wish.requestText,
            timestampDay: dayCount,
            timestampTick: tick,
            rewardSummary: wish.resourceRequirements,
            status: 'failed',
            resultingProjectId: null,
            diagnostics: wish.failureDiagnostics,
          });
          this.revision++;
          return {
            ok: false,
            wish,
            intervention,
            transactionId: txId,
            diagnostics: wish.failureDiagnostics,
            message: intervention.resultSummary ?? `Failed to fulfill ${wish.title}.`,
          };
        }

        // Safely queue resulting construction/research/infrastructure project if handler provided
        let resultingProjectId: string | null = null;
        if (handlers?.queueWishProject) {
          try {
            const projRes = handlers.queueWishProject(wish);
            if (projRes?.ok && projRes.projectId) {
              resultingProjectId = projRes.projectId;
              wish.resultingProjectId = projRes.projectId;
            }
          } catch (projErr: any) {
            // Non-fatal: reward succeeded; log diagnostic without breaking wish
            wish.failureDiagnostics = `Project queue warning: ${projErr?.message ?? 'unknown'}`;
          }
        }

        // Commit transaction ID so reward can never be applied twice
        this.processedTransactionIds.push(txId);
        if (this.processedTransactionIds.length > 1000) {
          this.processedTransactionIds.splice(0, this.processedTransactionIds.length - 1000);
        }

        const histStatus: WishHistoryStatus =
          postExecStatus === 'completed' || postExecStatus === 'fulfilled'
            ? 'fulfilled'
            : postExecStatus === 'executing' || postExecStatus === 'partially_completed' || postExecStatus === 'accepted'
            ? 'accepted'
            : 'failed';
        this.upsertWishHistory({
          transactionId: txId,
          wishId: wish.id,
          cycle: wish.week,
          clanId: wish.clanId,
          clanName: wish.clanName,
          leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
          leaderName: wish.leaderName ?? wish.originatorName ?? `${wish.clanName} Leader`,
          title: wish.title,
          description: wish.requestText,
          timestampDay: dayCount,
          timestampTick: tick,
          rewardSummary: intervention.resultSummary ?? wish.resourceRequirements,
          status: histStatus,
          resultingProjectId,
          diagnostics: wish.failureDiagnostics ?? null,
        });
        this.revision++;

        return {
          ok: true,
          wish,
          intervention,
          transactionId: txId,
          message: intervention.resultSummary ?? `Accepted ${wish.title}.`,
        };
      }

      if (decision === 'declined') {
        wish.respondedDay = dayCount;
        wish.respondedTick = tick;
        wish.transactionId = txId;
        wish.status = 'declined';
        this.totalDeclined++;
        this.processedTransactionIds.push(txId);
        this.clanTrustScores[wish.clanId] = Math.max(-100, prevTrust - 4);
        wish.decisionHistory = [...(wish.decisionHistory ?? []), { day: dayCount, status: 'declined', note: 'Declined by observer' }];

        if (wish.goalFocusBias) {
          const selfRelianceBias: Partial<Record<AgentGoalType, number>> = {};
          for (const [k, v] of Object.entries(wish.goalFocusBias)) {
            selfRelianceBias[k as AgentGoalType] = Math.round((v ?? 8) * 0.55);
          }
          this.activeFocusModifiers.push({
            clanId: wish.clanId,
            expiresDay: dayCount + 20,
            biases: selfRelianceBias,
            sourceWishId: wish.id,
            reason: `Self-reliant response after "${wish.title}" was declined`,
          });
        }

        wish.outcomeSummary = `Declined on Day ${dayCount}: ${wish.declineEffectText}`;
        this.upsertWishHistory({
          transactionId: txId,
          wishId: wish.id,
          cycle: wish.week,
          clanId: wish.clanId,
          clanName: wish.clanName,
          leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
          leaderName: wish.leaderName ?? wish.originatorName ?? `${wish.clanName} Leader`,
          title: wish.title,
          description: wish.requestText,
          timestampDay: dayCount,
          timestampTick: tick,
          rewardSummary: wish.resourceRequirements,
          status: 'declined',
          resultingProjectId: null,
          diagnostics: null,
        });
        history.record({
          tick,
          day: dayCount,
          category: 'wish',
          title: `Wish Declined (${wish.leaderName ?? wish.clanName}): ${wish.title}`,
          description: `${wish.declineEffectText}`,
          involvedAgentIds: wish.leaderId ? [wish.leaderId] : wish.originatorAgentId ? [wish.originatorAgentId] : [],
          clanId: wish.clanId,
          location: { ...wish.location },
        });
        this.revision++;

        return { ok: true, wish, transactionId: txId, message: `${wish.clanName} will adapt independently.` };
      }

      // decision === 'ignored'
      wish.respondedDay = dayCount;
      wish.respondedTick = tick;
      wish.transactionId = txId;
      wish.status = 'ignored';
      this.totalIgnored++;
      this.processedTransactionIds.push(txId);
      this.clanTrustScores[wish.clanId] = Math.max(-100, prevTrust - 2);
      wish.decisionHistory = [...(wish.decisionHistory ?? []), { day: dayCount, status: 'ignored', note: 'Ignored by observer' }];
      wish.outcomeSummary = `Ignored on Day ${dayCount}: ${wish.ignoreEffectText}`;
      this.upsertWishHistory({
        transactionId: txId,
        wishId: wish.id,
        cycle: wish.week,
        clanId: wish.clanId,
        clanName: wish.clanName,
        leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
        leaderName: wish.leaderName ?? wish.originatorName ?? `${wish.clanName} Leader`,
        title: wish.title,
        description: wish.requestText,
        timestampDay: dayCount,
        timestampTick: tick,
        rewardSummary: wish.resourceRequirements,
        status: 'declined',
        resultingProjectId: null,
        diagnostics: 'Ignored by observer',
      });
      history.record({
        tick,
        day: dayCount,
        category: 'wish',
        title: `Wish Ignored (${wish.leaderName ?? wish.clanName}): ${wish.title}`,
        description: `${wish.ignoreEffectText}`,
        involvedAgentIds: wish.leaderId ? [wish.leaderId] : wish.originatorAgentId ? [wish.originatorAgentId] : [],
        clanId: wish.clanId,
        location: { ...wish.location },
      });
      this.revision++;

      return { ok: true, wish, transactionId: txId, message: 'Marked as ignored; clan continues organically.' };
    } catch (err: any) {
      // Atomic rollback: restore counters, trust, focus modifiers, and unexecuted interventions
      this.totalAccepted = prevAccepted;
      this.clanTrustScores[wish.clanId] = prevTrust;
      this.activeFocusModifiers.length = prevFocusLen;
      this.interventions.length = prevInterventionsLen;

      const errMsg = err instanceof Error ? err.message : String(err ?? 'Unknown wish execution error');
      wish.status = 'failed';
      wish.respondedDay = dayCount;
      wish.respondedTick = tick;
      wish.transactionId = txId;
      wish.failureDiagnostics = errMsg;
      wish.outcomeSummary = `Transaction rolled back on Day ${dayCount}: ${errMsg}`;
      wish.decisionHistory = [
        ...(wish.decisionHistory ?? []),
        { day: dayCount, status: 'failed', note: `Rolled back: ${errMsg}` },
      ];
      this.upsertWishHistory({
        transactionId: txId,
        wishId: wish.id,
        cycle: wish.week,
        clanId: wish.clanId,
        clanName: wish.clanName,
        leaderId: wish.leaderId ?? wish.originatorAgentId ?? null,
        leaderName: wish.leaderName ?? wish.originatorName ?? `${wish.clanName} Leader`,
        title: wish.title,
        description: wish.requestText,
        timestampDay: dayCount,
        timestampTick: tick,
        rewardSummary: wish.resourceRequirements,
        status: 'failed',
        resultingProjectId: null,
        diagnostics: errMsg,
      });
      this.revision++;
      return {
        ok: false,
        wish,
        transactionId: txId,
        diagnostics: errMsg,
        message: `Wish transaction safely aborted: ${errMsg}`,
      };
    } finally {
      this.inFlightWishIds.delete(wish.id);
    }
  }

  /**
   * Snapshot-safe bulk action: Accept All Pending or Decline All Pending.
   * When `snapshotWishIds` is provided, ONLY evaluates wishes/prayers in that snapshot so newly
   * arrived entries generated after the snapshot are never accidentally swept in.
   * Non-actionable reflective prayers are skipped cleanly (never falsely marked failed) unless explicitly included.
   * Processes every item individually with isolated failure handling and detailed reporting.
   */
  public respondToAllPendingWishes(params: {
    decision: 'accepted' | 'declined';
    includeExtraordinary?: boolean;
    includeNonActionablePrayers?: boolean;
    weekFilter?: number | 'all';
    snapshotWishIds?: string[];
    dayCount: number;
    tick: number;
    deliverCarePackage: InterventionExecutionHandlers['deliverCarePackage'];
    handlers?: Partial<InterventionExecutionHandlers>;
    history: HistoryLog;
  }): BulkWishResponseResult {
    const {
      decision,
      includeExtraordinary = true,
      includeNonActionablePrayers = false,
      weekFilter = 'all',
      snapshotWishIds,
      dayCount,
      tick,
      deliverCarePackage,
      handlers,
      history,
    } = params;

    const targetIds: string[] = [];
    if (snapshotWishIds && snapshotWishIds.length > 0) {
      const seen = new Set<string>();
      for (const id of snapshotWishIds) {
        if (!seen.has(id)) {
          seen.add(id);
          targetIds.push(id);
        }
      }
    } else {
      for (const council of this.councils) {
        if (weekFilter !== 'all' && council.week !== weekFilter) continue;
        for (const wish of council.wishes) {
          if (wish.status === 'pending') targetIds.push(wish.id);
        }
        if (council.prayers) {
          for (const prayer of council.prayers) {
            if (prayer.status === 'pending' && (prayer.actionable !== false || includeNonActionablePrayers)) {
              targetIds.push(prayer.id);
            }
          }
        }
      }
    }

    let processedCount = 0;
    let acceptedCount = 0;
    let alreadyResolvedCount = 0;
    let skippedExtraordinaryCount = 0;
    let skippedNonActionableCount = 0;
    let acknowledgedPrayersCount = 0;
    let fulfilledCount = 0;
    let completedCount = 0;
    let partialCount = 0;
    let failedCount = 0;
    const failedWishes: Array<{ wishId: string; title: string; reason: string }> = [];

    for (const wishId of targetIds) {
      const wish = this.getWishById(wishId);
      if (!wish) continue;
      if (weekFilter !== 'all' && wish.week !== weekFilter) continue;
      if (wish.status !== 'pending') {
        alreadyResolvedCount++;
        continue;
      }
      if (wish.actionable === false && !includeNonActionablePrayers) {
        skippedNonActionableCount++;
        continue;
      }
      if (decision === 'accepted' && wish.extraordinary && !includeExtraordinary) {
        skippedExtraordinaryCount++;
        continue;
      }
      try {
        const res = this.respondToWish({
          wishId: wish.id,
          decision,
          dayCount,
          tick,
          deliverCarePackage,
          handlers,
          history,
          skipEconomyStep: true,
        });
        if (res.ok && res.wish) {
          processedCount++;
          if (decision === 'accepted') acceptedCount++;
          if (res.wish.actionable === false && decision === 'accepted') {
            acknowledgedPrayersCount++;
          }
          if (
            res.wish.status === 'completed' ||
            res.wish.status === 'fulfilled' ||
            res.wish.status === 'accepted' ||
            res.wish.status === 'executing'
          ) {
            completedCount++;
            if (res.wish.status === 'completed' || res.wish.status === 'fulfilled') fulfilledCount++;
          } else if (res.wish.status === 'partially_completed' || res.wish.status === 'partially_fulfilled') {
            partialCount++;
          } else if (res.wish.status === 'failed') {
            failedCount++;
            failedWishes.push({
              wishId: res.wish.id,
              title: res.wish.title,
              reason: res.wish.outcomeSummary ?? res.message,
            });
          }
        } else {
          failedCount++;
          failedWishes.push({
            wishId: wish.id,
            title: wish.title,
            reason: res.message,
          });
        }
      } catch (err: any) {
        failedCount++;
        failedWishes.push({
          wishId: wish.id,
          title: wish.title,
          reason: err?.message ?? 'Isolated execution error',
        });
      }
    }

    // Run a single batched economy recalculation instead of repeating per wish
    if (acceptedCount > 0 && handlers?.flushEconomyAfterBatch) {
      try {
        handlers.flushEconomyAfterBatch();
      } catch {
        // Non-fatal post-batch economy refresh guard
      }
    }

    const actionWord = decision === 'accepted' ? 'Accepted' : 'Declined';
    const summary =
      processedCount === 0
        ? alreadyResolvedCount > 0
          ? `All ${alreadyResolvedCount} snapshotted request(s) were already resolved.`
          : 'No eligible pending wishes to process.'
        : `${actionWord} ${processedCount} pending request(s)${
            partialCount > 0 ? ` (${partialCount} partial)` : ''
          }${failedCount > 0 ? ` (${failedCount} failed)` : ''}${
            alreadyResolvedCount > 0 ? `; ${alreadyResolvedCount} already resolved` : ''
          }${
            skippedExtraordinaryCount > 0
              ? `; held ${skippedExtraordinaryCount} extraordinary wish(es) for review`
              : ''
          }${
            skippedNonActionableCount > 0
              ? `; left ${skippedNonActionableCount} reflective prayer(s) untouched`
              : ''
          }.`;

    return {
      processedCount,
      acceptedCount,
      alreadyResolvedCount,
      skippedExtraordinaryCount,
      skippedNonActionableCount,
      acknowledgedPrayersCount,
      fulfilledCount,
      completedCount,
      partialCount,
      failedCount,
      failedWishes,
      snapshotSize: targetIds.length,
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
    history: HistoryLog,
    skipEconomyStep = false
  ): void {
    if (iv.status !== 'queued') return;
    iv.executedDay = dayCount;
    iv.executedTick = tick;

    const notes: string[] = [];
    let anySuccess = false;
    let anyFailure = false;

    // 1. Real resource delivery if payload specifies items (with safe MaterialId lookup)
    const items = iv.payload.items ?? [];
    if (items.length > 0) {
      const res = handlers.deliverCarePackage(iv.clanId, items, { skipEconomyStep });
      const itemSummary = items
        .map((it) => `${it.quantity} ${getMaterial(it.materialId)?.name ?? `Item#${it.materialId}`}`)
        .join(', ');
      if (res.delivered) {
        anySuccess = true;
        notes.push(
          res.escrowedCount && res.escrowedCount > 0
            ? `Delivered ${res.totalItemsAdded} units + ${res.escrowedCount} escrowed (${itemSummary}) for ${iv.clanName}`
            : `Delivered ${res.totalItemsAdded} units (${itemSummary}) to ${iv.clanName}`
        );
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

  /**
   * Evaluates whether a pending wish is safe for automatic approval under 'auto_safeguards'.
   * Protects extraordinary requests, high-quantity/treasury grants, and critical reserve pressure.
   */
  public setMode(mode: WishManagementMode): void {
    this.mode = mode;
    this.revision++;
  }

  public get autoGrantNotices(): WishAutoGrantNotice[] {
    return this.autoGrantNotifications;
  }

  public evaluateWishSafeguards(
    wish: ClanWish,
    reserveContext?: {
      clanFoodCount?: number;
      clanWoodCount?: number;
      clanStoneCount?: number;
      clanLivingCount?: number;
    }
  ): { safe: boolean; reason: string } {
    if (wish.extraordinary || wish.category === 'extraordinary') {
      return { safe: false, reason: 'Held by safeguards: extraordinary intervention requires player approval.' };
    }
    const items = wish.interventionPayload?.items ?? wish.grantedItems ?? [];
    const totalQty = items.reduce((s, it) => s + (Number.isFinite(it.quantity) ? it.quantity : 0), 0);
    if (totalQty > 40) {
      return { safe: false, reason: `Held by safeguards: large material grant (${totalQty} units > 40 cap).` };
    }
    const treasuryGrant = wish.interventionPayload?.treasuryAmount ?? 0;
    if (treasuryGrant > 50) {
      return { safe: false, reason: `Held by safeguards: high treasury injection (${treasuryGrant} > 50 cap).` };
    }
    // Protect critical food/building/emergency reserves when a non-survival wish would divert clan focus during famine
    const living = Math.max(1, reserveContext?.clanLivingCount ?? 4);
    const food = reserveContext?.clanFoodCount ?? 20;
    const isCriticalFamine = food < living * 1.25;
    if (isCriticalFamine && wish.category !== 'survival' && wish.category !== 'agriculture' && wish.category !== 'livestock') {
      return {
        safe: false,
        reason: `Held by safeguards: ${wish.clanName} food reserves are critical (${food} edible); non-survival wish held to protect emergency supplies.`,
      };
    }
    const wood = reserveContext?.clanWoodCount ?? 20;
    if (wood < 4 && (wish.category === 'culture' || wish.category === 'exploration')) {
      return {
        safe: false,
        reason: `Held by safeguards: essential building timber reserves low (${wood}); held for player review.`,
      };
    }
    return { safe: true, reason: 'Safe routine clan request within safeguard thresholds.' };
  }

  /**
   * Applies the active wish-management policy ('manual' | 'auto_accept' | 'auto_safeguards')
   * to pending wishes (optionally scoped to a single cycle). Never duplicates rewards.
   */
  public applyAutomaticWishPolicy(params: {
    cycle?: number;
    dayCount: number;
    tick: number;
    deliverCarePackage: InterventionExecutionHandlers['deliverCarePackage'];
    handlers?: Partial<InterventionExecutionHandlers>;
    history: HistoryLog;
    getClanReserves?: (clanId: string) => {
      clanFoodCount: number;
      clanWoodCount: number;
      clanStoneCount: number;
      clanLivingCount: number;
    };
  }): {
    autoAccepted: number;
    heldForReview: number;
    failed: number;
    notices: WishAutoGrantNotice[];
  } {
    if (this.mode === 'manual') {
      return { autoAccepted: 0, heldForReview: 0, failed: 0, notices: [] };
    }
    const pending = this.getPendingWishes(false).filter(
      (w) => params.cycle === undefined || w.week === params.cycle
    );
    let autoAccepted = 0;
    let heldForReview = 0;
    let failed = 0;
    const notices: WishAutoGrantNotice[] = [];

    for (const wish of pending) {
      if (wish.status !== 'pending') continue;
      if (this.mode === 'auto_safeguards') {
        const reserves = params.getClanReserves?.(wish.clanId);
        const check = this.evaluateWishSafeguards(wish, reserves);
        if (!check.safe) {
          wish.safeguardHoldReason = check.reason;
          heldForReview++;
          continue;
        }
      }
      wish.safeguardHoldReason = null;
      const res = this.respondToWish({
        wishId: wish.id,
        decision: 'accepted',
        dayCount: params.dayCount,
        tick: params.tick,
        deliverCarePackage: params.deliverCarePackage,
        handlers: params.handlers,
        history: params.history,
        skipEconomyStep: true,
      });
      if (res.ok && res.wish) {
        res.wish.autoApproved = true;
        const histIdx = this.wishHistory.findIndex((h) => h.wishId === res.wish!.id);
        if (histIdx >= 0) {
          this.wishHistory[histIdx].autoApproved = true;
        }
        autoAccepted++;
        const notice: WishAutoGrantNotice = {
          id: `autowish_${res.wish.id}`,
          wishId: res.wish.id,
          day: params.dayCount,
          clanId: res.wish.clanId,
          clanName: res.wish.clanName,
          leaderName: res.wish.leaderName ?? res.wish.originatorName ?? `${res.wish.clanName} Leader`,
          title: res.wish.title,
          summary: res.message,
          mode: this.mode,
        };
        notices.push(notice);
        this.autoGrantNotifications.unshift(notice);
        if (this.autoGrantNotifications.length > 40) {
          this.autoGrantNotifications.length = 40;
        }
      } else {
        failed++;
      }
    }

    if (autoAccepted > 0 && params.handlers?.flushEconomyAfterBatch) {
      try {
        params.handlers.flushEconomyAfterBatch();
      } catch {
        // Non-fatal economy refresh guard
      }
    }
    this.revision++;
    return { autoAccepted, heldForReview, failed, notices };
  }

  public exportState(): SerializedWishCouncilState {
    return {
      lastGeneratedWeek: this.lastGeneratedWeek,
      councils: JSON.parse(JSON.stringify(this.councils)),
      activeFocusModifiers: JSON.parse(JSON.stringify(this.activeFocusModifiers)),
      interventions: JSON.parse(JSON.stringify(this.interventions)),
      wishHistory: JSON.parse(JSON.stringify(this.wishHistory)),
      processedTransactionIds: [...this.processedTransactionIds],
      clanTrustScores: { ...this.clanTrustScores },
      totalAccepted: this.totalAccepted,
      totalDeclined: this.totalDeclined,
      totalIgnored: this.totalIgnored,
      nextInterventionSeq: this.nextInterventionSeq,
      mode: this.mode,
      autoGrantNotifications: JSON.parse(JSON.stringify(this.autoGrantNotifications)),
    };
  }

  public importState(data: SerializedWishCouncilState | null | undefined): void {
    this.inFlightWishIds.clear();
    if (!data) {
      this.lastGeneratedWeek = 0;
      this.councils = [];
      this.activeFocusModifiers = [];
      this.interventions = [];
      this.wishHistory = [];
      this.processedTransactionIds = [];
      this.clanTrustScores = {};
      this.totalAccepted = 0;
      this.totalDeclined = 0;
      this.totalIgnored = 0;
      this.mode = 'manual';
      this.autoGrantNotifications = [];
      this.nextInterventionSeq = 1;
      this.revision++;
      return;
    }
    this.lastGeneratedWeek = Number(data.lastGeneratedWeek ?? 0);
    this.councils = JSON.parse(JSON.stringify(data.councils ?? []));
    for (const c of this.councils) {
      if (!Array.isArray(c.wishes)) c.wishes = [];
      for (const w of c.wishes) {
        if (!w.urgency) w.urgency = 'normal';
        if (w.extraordinary === undefined) w.extraordinary = false;
        if (!w.interventionKind) w.interventionKind = 'resource_delivery';
        if (w.interventionId === undefined) w.interventionId = null;
        if (!w.location || !Number.isFinite(w.location.x)) w.location = { x: 0, y: 17, z: 0 };
      }
    }
    this.activeFocusModifiers = JSON.parse(JSON.stringify(data.activeFocusModifiers ?? []));
    this.interventions = Array.isArray(data.interventions)
      ? JSON.parse(JSON.stringify(data.interventions))
      : [];
    this.wishHistory = Array.isArray(data.wishHistory)
      ? JSON.parse(JSON.stringify(data.wishHistory))
      : [];
    this.processedTransactionIds = Array.isArray(data.processedTransactionIds)
      ? [...data.processedTransactionIds]
      : [];
    this.clanTrustScores = { ...(data.clanTrustScores ?? {}) };
    this.totalAccepted = Number(data.totalAccepted ?? 0);
    this.totalDeclined = Number(data.totalDeclined ?? 0);
    this.totalIgnored = Number(data.totalIgnored ?? 0);
    this.mode =
      data.mode === 'auto_accept' || data.mode === 'auto_safeguards' || data.mode === 'manual'
        ? data.mode
        : 'manual';
    this.autoGrantNotifications = Array.isArray(data.autoGrantNotifications)
      ? JSON.parse(JSON.stringify(data.autoGrantNotifications))
      : [];
    this.nextInterventionSeq = Number(data.nextInterventionSeq ?? this.interventions.length + 1);
    this.revision++;
  }
}
