/**
 * Persistent Civilization Memory, Historical Chronicle & Recorded Inventions.
 * Every record originates from actual simulation outcomes — never fabricated narration.
 */

import type { MaterialId } from './materials';
import type { Vec3i } from './world';

export type HistoryCategory =
  | 'birth'
  | 'death'
  | 'family'
  | 'clan'
  | 'ecology'
  | 'housing'
  | 'economy'
  | 'discovery'
  | 'intervention';

export interface HistoryEvent {
  id: string;
  tick: number;
  day: number;
  year: number;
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
}

export interface SerializedHistoryState {
  events: HistoryEvent[];
  inventions: InventionRecord[];
  nextEventSeq: number;
}

export const DAYS_PER_YEAR = 12;

export function dayToYear(day: number): number {
  return Math.floor((Math.max(1, day) - 1) / DAYS_PER_YEAR) + 1;
}

export class HistoryLog {
  public events: HistoryEvent[] = [];
  public inventions: InventionRecord[] = [];
  private nextEventSeq = 1;
  private readonly maxEvents = 480;

  public record(params: {
    tick: number;
    day: number;
    category: HistoryCategory;
    title: string;
    description: string;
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
      year: dayToYear(params.day),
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
