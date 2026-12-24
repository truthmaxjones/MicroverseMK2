/**
 * Persistent Civilization Memory, Historical Chronicle & Recorded Inventions.
 * Every record originates from actual simulation outcomes — never fabricated narration.
 */

import type { MaterialId } from './materials';
import type { Vec3i } from './world';

export type HistoryCategory =
  | 'cosmic'
  | 'birth'
  | 'death'
  | 'family'
  | 'clan'
  | 'ecology'
  | 'housing'
  | 'economy'
  | 'discovery'
  | 'fire'
  | 'fauna'
  | 'agriculture'
  | 'craft'
  | 'wish'
  | 'intervention'
  | 'games'
  | 'ufo';

export type SeasonName = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export interface HistoryEvent {
  id: string;
  tick: number;
  day: number;
  month?: number;
  dayOfMonth?: number;
  year: number;
  week?: number;
  epochLabel?: string;
  category: HistoryCategory;
  title: string;
  description: string;
  involvedAgentIds: string[];
  householdId?: string;
  clanId?: string;
  location?: Vec3i;
  landmark?: boolean;
}

export interface InventionRecord {
  id: string;
  key: string;
  name: string;
  category: string;
  era: string;
  day: number;
  discoveredDay: number;
  discoveredYear: number;
  inventorId: string;
  inventorName: string;
  contributorIds: string[];
  householdId?: string;
  clanId?: string;
  materialsUsed: MaterialId[];
  applications: string[];
  adoptionCount: number;
  description: string;
  impact: string;
  question?: string;
  process?: string;
  verified?: boolean;
  visualDescriptor?: string;
}

export interface SerializedHistoryState {
  events: HistoryEvent[];
  inventions: InventionRecord[];
  nextEventSeq: number;
}

/**
 * Authoritative Canonical Calendar (Zero Leap-Year Drift):
 * - 30 simulated days = 1 canonical month
 * - 12 canonical months = 360 simulated days = 1 simulated year
 * - 3 months (90 days) per season: Spring (M1-M3), Summer (M4-M6), Autumn (M7-M9), Winter (M10-M12)
 * - Simulation time scale: 1x=1 yr/hr (~6 sim days/real min), 2x=2, 3x=4, 4x=8, 5x=12 sim yr/real hr
 * - Wish intervals: 1x=10m, 2x=8m, 3x=6m, 4x=4m, 5x=2m real-time equivalent
 */
export const DAYS_PER_WEEK = 7;
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR; // 360 days/year
export const DAYS_PER_SEASON = DAYS_PER_MONTH * 3; // 90 days/season
export const WEEKS_PER_YEAR = Math.floor(DAYS_PER_YEAR / DAYS_PER_WEEK); // 51 complete weeks
export const WISH_CYCLE_MONTHS = 10;
export const WISH_CYCLE_DAYS = WISH_CYCLE_MONTHS * DAYS_PER_MONTH; // 300 simulated days = 10 simulated months

export const MONTH_NAMES: readonly string[] = [
  'Thawmoon',   // Month 1  (Spring)
  'Bloomtide',  // Month 2  (Spring)
  'Greenleaf',  // Month 3  (Spring)
  'Suncrest',   // Month 4  (Summer)
  'Highheat',   // Month 5  (Summer)
  'Goldfield',  // Month 6  (Summer)
  'Reapmoon',   // Month 7  (Autumn)
  'Amberfall',  // Month 8  (Autumn)
  'Mistwane',   // Month 9  (Autumn)
  'Frostgate',  // Month 10 (Winter)
  'Deepwinter', // Month 11 (Winter)
  'Starstill',  // Month 12 (Winter)
];

export function dayToWeek(day: number): number {
  return Math.floor((Math.max(1, day) - 1) / DAYS_PER_WEEK) + 1;
}

export function dayToYear(day: number): number {
  return Math.floor((Math.max(1, day) - 1) / DAYS_PER_YEAR) + 1;
}

/** Returns 1-indexed canonical month within the current year (1..12). */
export function dayToMonth(day: number): number {
  const dayInYear = (Math.max(1, Math.floor(day)) - 1) % DAYS_PER_YEAR;
  return Math.floor(dayInYear / DAYS_PER_MONTH) + 1;
}

/** Returns 1-indexed day within the current 30-day canonical month (1..30). */
export function dayToDayOfMonth(day: number): number {
  return ((Math.max(1, Math.floor(day)) - 1) % DAYS_PER_MONTH) + 1;
}

export function dayToMonthName(day: number): string {
  return MONTH_NAMES[(dayToMonth(day) - 1) % MONTH_NAMES.length] ?? 'Month 1';
}

export function dayToSeason(day: number): SeasonName {
  const dayInYear = (Math.max(1, Math.floor(day)) - 1) % DAYS_PER_YEAR;
  const seasonIdx = Math.floor(dayInYear / DAYS_PER_SEASON);
  if (seasonIdx === 0) return 'Spring';
  if (seasonIdx === 1) return 'Summer';
  if (seasonIdx === 2) return 'Autumn';
  return 'Winter';
}

export function formatCanonicalDate(day: number): string {
  const y = dayToYear(day);
  const m = dayToMonth(day);
  const d = dayToDayOfMonth(day);
  const season = dayToSeason(day);
  return `Yr ${y} · M${m} (${MONTH_NAMES[m - 1]}) · D${d} · ${season}`;
}

export class HistoryLog {
  public events: HistoryEvent[] = [];
  public inventions: InventionRecord[] = [];
  private nextEventSeq = 1;
  private readonly maxEvents = 640;

  /** Seeds the immutable cosmic genesis milestones beginning with the Big Bang. */
  public seedCosmicGenesis(seed: string): void {
    if (this.events.some((e) => e.category === 'cosmic' && e.title.includes('Big Bang'))) return;
    this.record({
      tick: 0,
      day: 1,
      category: 'cosmic',
      epochLabel: 'T = 0 · Cosmic Origin',
      title: 'The Big Bang',
      description: `Universe seed ${seed} ignited from primordial singularity — space, time, matter, and physical constants began unfolding.`,
      landmark: true,
    });
    this.record({
      tick: 0,
      day: 1,
      category: 'cosmic',
      epochLabel: '4.54 Gya · Planetary Formation',
      title: 'Earth & Moon Accretion (1:1000 Scale)',
      description: 'Terrestrial crust, oceans, atmosphere, and an airless natural lunar companion stabilized in mutual orbit.',
      landmark: true,
    });
    this.record({
      tick: 0,
      day: 1,
      category: 'clan',
      epochLabel: 'Year 1 · Month 1 · Day 1',
      title: 'Dawn of Humanity: Twenty-Four Founders Across Six Lands',
      description: 'Twenty-four founding individuals (four per clan across six separated biomes) awakened with no knowledge of one another, beginning autonomous human civilization.',
      landmark: true,
    });
  }

  public record(params: {
    tick: number;
    day: number;
    category: HistoryCategory;
    title: string;
    description: string;
    epochLabel?: string;
    involvedAgentIds?: string[];
    householdId?: string;
    clanId?: string;
    location?: Vec3i;
    landmark?: boolean;
  }): HistoryEvent {
    const evt: HistoryEvent = {
      id: `evt_${this.nextEventSeq++}`,
      tick: params.tick,
      day: params.day,
      month: dayToMonth(params.day),
      dayOfMonth: dayToDayOfMonth(params.day),
      year: dayToYear(params.day),
      week: dayToWeek(params.day),
      epochLabel: params.epochLabel,
      category: params.category,
      title: params.title,
      description: params.description,
      involvedAgentIds: params.involvedAgentIds ? [...params.involvedAgentIds] : [],
      householdId: params.householdId,
      clanId: params.clanId,
      location: params.location ? { ...params.location } : undefined,
      landmark: params.landmark ?? false,
    };

    this.events.unshift(evt);

    // Bounded history: trim oldest non-landmark routine events first
    if (this.events.length > this.maxEvents) {
      let removed = false;
      for (let i = this.events.length - 1; i >= 0; i--) {
        if (!this.events[i].landmark) {
          this.events.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (!removed) {
        this.events.pop();
      }
    }
    return evt;
  }

  /**
   * Records a genuine discovery/invention once (deduplicated by `key`).
   * If already discovered, increments adoption count when a new contributor applies it.
   */
  public recordDiscovery(params: {
    tick: number;
    day: number;
    key: string;
    name: string;
    category?: string;
    inventorId: string;
    inventorName: string;
    householdId?: string;
    clanId?: string;
    materialsUsed: MaterialId[];
    applications?: string[];
    description: string;
    impact?: string;
    location?: Vec3i;
  }): { created: boolean; record: InventionRecord } {
    const existing = this.inventions.find((inv) => inv.key === params.key);
    if (existing) {
      if (!existing.contributorIds.includes(params.inventorId)) {
        existing.contributorIds.push(params.inventorId);
        existing.adoptionCount += 1;
      }
      return { created: false, record: existing };
    }

    const year = dayToYear(params.day);
    const era = year <= 2 ? 'Founding Era' : year <= 6 ? 'Settlement Era' : 'Clan Era';
    const inv: InventionRecord = {
      id: `inv_${params.key}`,
      key: params.key,
      name: params.name,
      category: params.category ?? 'discovery',
      era,
      day: params.day,
      discoveredDay: params.day,
      discoveredYear: year,
      inventorId: params.inventorId,
      inventorName: params.inventorName,
      contributorIds: [params.inventorId],
      householdId: params.householdId,
      clanId: params.clanId,
      materialsUsed: [...params.materialsUsed],
      applications: params.applications ? [...params.applications] : [],
      adoptionCount: 1,
      description: params.description,
      impact: params.impact ?? params.description,
    };

    this.inventions.push(inv);
    this.record({
      tick: params.tick,
      day: params.day,
      category: 'discovery',
      title: `Discovery: ${params.name}`,
      description: `${params.inventorName} pioneered ${params.name} — ${params.description}`,
      involvedAgentIds: [params.inventorId],
      householdId: params.householdId,
      clanId: params.clanId,
      location: params.location,
      landmark: true,
    });

    return { created: true, record: inv };
  }

  public recordInvention(params: {
    tick: number;
    day: number;
    key: string;
    name: string;
    category: string;
    inventorId: string;
    inventorName: string;
    householdId?: string;
    clanId?: string;
    materialsUsed: MaterialId[];
    description: string;
    impact: string;
    location?: Vec3i;
  }): { created: boolean; record: InventionRecord } {
    return this.recordDiscovery({
      ...params,
      applications: [params.impact],
    });
  }

  public hasDiscovery(key: string): boolean {
    return this.inventions.some((i) => i.key === key);
  }

  public exportState(): SerializedHistoryState {
    return {
      events: JSON.parse(JSON.stringify(this.events)),
      inventions: JSON.parse(JSON.stringify(this.inventions)),
      nextEventSeq: this.nextEventSeq,
    };
  }

  public importState(data?: SerializedHistoryState | null): void {
    if (!data) {
      this.events = [];
      this.inventions = [];
      this.nextEventSeq = 1;
      return;
    }
    this.events = Array.isArray(data.events) ? JSON.parse(JSON.stringify(data.events)) : [];
    this.inventions = Array.isArray(data.inventions) ? JSON.parse(JSON.stringify(data.inventions)) : [];
    this.nextEventSeq = Number(data.nextEventSeq ?? this.events.length + 1);
  }
}
