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
 * Authoritative Proleptic Gregorian Calendar (Astronomical Year Numbering):
 * - World genesis begins at Year 0 — January 1 — Day 1 (Saturday).
 * - Astronomical year numbering includes Year 0 (equivalent to 1 BCE in historical notation);
 *   Year 0 is divisible by 400 and is therefore a 366-day leap year (February has 29 days).
 * - Standard Gregorian leap-year rule: divisible by 4, except century years not divisible by 400.
 *   Common years = 365 days; Leap years = 366 days; mean Gregorian year = 365.2425 days.
 * - Derived strictly from the single authoritative monotonic simulation clock (no competing clock).
 * - Simulation speed schedule: 1×=1, 2×=2, 3×=4, 4×=8, 5×=12 mean Gregorian years per real hour.
 */
export type CalendarHemisphere = 'north' | 'south';

export const DAYS_PER_WEEK = 7;
export const MONTHS_PER_YEAR = 12;
export const MEAN_GREGORIAN_YEAR_DAYS = 365.2425;
export const DAYS_PER_YEAR = 365.2425; // Mean Gregorian year length for continuous rate calculations
export const DAYS_PER_MONTH = 30.436875; // Mean Gregorian month length (365.2425 / 12)
export const DAYS_PER_SEASON = 91.310625;
export const WEEKS_PER_YEAR = 52;
export const WISH_CYCLE_MONTHS = 10;
export const WISH_CYCLE_DAYS = 300;

export const GREGORIAN_MONTH_NAMES: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MONTH_NAMES: readonly string[] = GREGORIAN_MONTH_NAMES;

export const WEEKDAY_NAMES: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const WEEKDAY_SHORT_NAMES: readonly string[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

export interface GregorianDate {
  /** Astronomical year number (starts at 0; 0 is a leap year; -1 is the year prior to Year 0) */
  year: number;
  /** 1-indexed month (1 = January .. 12 = December) */
  month: number;
  monthName: string;
  /** 1-indexed day of month (1..28/29/30/31) */
  dayOfMonth: number;
  /** 1-indexed day within the current year (1..365 or 1..366) */
  dayOfYear: number;
  /** 1-indexed monotonic simulation day count since Year 0, January 1 */
  dayCount: number;
  /** 0 = Sunday .. 6 = Saturday (Year 0, January 1 is Saturday = 6) */
  weekdayIndex: number;
  weekdayName: string;
  weekdayShort: string;
  isLeapYear: boolean;
  daysInYear: number;
  season: SeasonName;
  hemisphere: CalendarHemisphere;
}

/**
 * Proleptic Gregorian leap year rule under astronomical year numbering.
 * Year 0 is divisible by 400 and is a leap year; century years (100, 200, 300) are common years.
 */
export function isGregorianLeapYear(year: number): boolean {
  const y = Math.trunc(year);
  return ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0);
}

export function daysInGregorianYear(year: number): number {
  return isGregorianLeapYear(year) ? 366 : 365;
}

const COMMON_MONTH_LENGTHS: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function daysInGregorianMonth(year: number, month1Based: number): number {
  const idx = Math.max(1, Math.min(12, Math.trunc(month1Based))) - 1;
  if (idx === 1 && isGregorianLeapYear(year)) return 29;
  return COMMON_MONTH_LENGTHS[idx] ?? 30;
}

/**
 * Inverse O(1) conversion: Proleptic Gregorian (year, month 1..12, dayOfMonth 1..31) -> 1-indexed dayCount
 * where (0, 1, 1) === 1.
 */
export function gregorianDateToDayCount(year: number, month: number, dayOfMonth: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400; // 0..399
  const doyFromMar = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + dayOfMonth - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doyFromMar;
  const daysSinceZeroMar1 = era * 146097 + doe;
  return daysSinceZeroMar1 + 61; // +60 shifts from 0000-03-01 to 0000-01-01; +1 makes 0000-01-01 = Day 1
}

/**
 * Computes seasonal name from Gregorian month/day and simulated hemisphere.
 * Uses astronomical solstice/equinox boundaries (Mar 20, Jun 21, Sep 22, Dec 21).
 */
export function gregorianSeasonForDate(
  month: number,
  dayOfMonth: number,
  hemisphere: CalendarHemisphere = 'north'
): SeasonName {
  const md = month * 100 + dayOfMonth;
  let northSeason: SeasonName;
  if (md >= 320 && md < 621) northSeason = 'Spring';
  else if (md >= 621 && md < 922) northSeason = 'Summer';
  else if (md >= 922 && md < 1221) northSeason = 'Autumn';
  else northSeason = 'Winter';

  if (hemisphere === 'north') return northSeason;
  if (northSeason === 'Spring') return 'Autumn';
  if (northSeason === 'Summer') return 'Winter';
  if (northSeason === 'Autumn') return 'Spring';
  return 'Summer';
}

/**
 * Exact O(1) proleptic Gregorian civil date conversion from monotonic 1-indexed dayCount.
 * Day 1 => Year 0 — January 1 — Day 1 (Saturday, Leap Year).
 */
export function dayCountToGregorianDate(
  dayCount: number,
  hemisphere: CalendarHemisphere = 'north'
): GregorianDate {
  const dc = Math.floor(dayCount);
  const z = dc - 1; // 0-based days since 0000-01-01
  const daysSinceZeroMar1 = z - 60;
  const era = Math.floor(daysSinceZeroMar1 / 146097);
  const doe = daysSinceZeroMar1 - era * 146097; // 0..146096
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
  );
  const y = yoe + era * 400;
  const doyFromMar = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doyFromMar + 2) / 153);
  const dayOfMonth = doyFromMar - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = month <= 2 ? y + 1 : y;

  const jan1DayCount = gregorianDateToDayCount(year, 1, 1);
  const dayOfYear = dc - jan1DayCount + 1;
  // 0000-01-01 (z=0) is Saturday (weekdayIndex = 6); 0001-01-01 (z=366) is Monday (weekdayIndex = 1)
  const weekdayIndex = (((z + 6) % 7) + 7) % 7;
  const leap = isGregorianLeapYear(year);

  return {
    year,
    month,
    monthName: GREGORIAN_MONTH_NAMES[month - 1] ?? 'January',
    dayOfMonth,
    dayOfYear,
    dayCount: dc,
    weekdayIndex,
    weekdayName: WEEKDAY_NAMES[weekdayIndex] ?? 'Saturday',
    weekdayShort: WEEKDAY_SHORT_NAMES[weekdayIndex] ?? 'Sat',
    isLeapYear: leap,
    daysInYear: leap ? 366 : 365,
    season: gregorianSeasonForDate(month, dayOfMonth, hemisphere),
    hemisphere,
  };
}

export function dayToWeek(day: number): number {
  return Math.floor((Math.max(1, Math.floor(day)) - 1) / DAYS_PER_WEEK) + 1;
}

export function dayToYear(day: number): number {
  return dayCountToGregorianDate(day).year;
}

/** Returns 1-indexed Gregorian month within the current year (1..12). */
export function dayToMonth(day: number): number {
  return dayCountToGregorianDate(day).month;
}

/** Returns 1-indexed day within the current Gregorian month (1..28/29/30/31). */
export function dayToDayOfMonth(day: number): number {
  return dayCountToGregorianDate(day).dayOfMonth;
}

export function dayToMonthName(day: number): string {
  return dayCountToGregorianDate(day).monthName;
}

export function dayToDayOfYear(day: number): number {
  return dayCountToGregorianDate(day).dayOfYear;
}

export function dayToWeekdayName(day: number): string {
  return dayCountToGregorianDate(day).weekdayName;
}

export function dayToSeason(day: number, hemisphere: CalendarHemisphere = 'north'): SeasonName {
  return dayCountToGregorianDate(day, hemisphere).season;
}

export function formatGregorianDate(
  day: number,
  hemisphere: CalendarHemisphere = 'north',
  includeWeekday = true
): string {
  const g = dayCountToGregorianDate(day, hemisphere);
  if (includeWeekday) {
    return `Year ${g.year} — ${g.monthName} ${g.dayOfMonth} — Day ${g.dayOfYear} (${g.weekdayName} · ${g.season})`;
  }
  return `Year ${g.year} — ${g.monthName} ${g.dayOfMonth} — Day ${g.dayOfYear}`;
}

export function formatCanonicalDate(day: number, hemisphere: CalendarHemisphere = 'north'): string {
  const g = dayCountToGregorianDate(day, hemisphere);
  return `Year ${g.year} · ${g.monthName} ${g.dayOfMonth} · Day ${g.dayOfYear} · ${g.weekdayShort} · ${g.season}`;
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
      epochLabel: 'Year 0 — January 1 — Day 1',
      title: 'Dawn of Humanity: Thirty-Six Founders Across Six Lands',
      description: 'Thirty-six founding adults (six per clan — three women and three men, all age 18 — across six separated biomes) awakened with no knowledge of one another, beginning autonomous human civilization.',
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
