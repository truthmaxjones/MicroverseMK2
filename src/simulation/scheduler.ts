/**
 * Deterministic Event-Driven Simulation Scheduler.
 *
 * Replaces brute-force every-tick full AI decision recomputation with:
 *  1. Scheduled per-agent evaluation wakeups & reactive domain wakeups.
 *  2. Persistent typed domain events (travel arrival, craft completion, harvest readiness,
 *     construction milestones, physiological thresholds, trade settlement, life events)
 *     supporting safe cancellation, replacement, deterministic tie-breaking, and
 *     idempotent save/load replay protection.
 *  3. Overdue-event age & throughput diagnostics so scheduling lag is always visible
 *     and never silently dropped.
 *
 * All ordering is strictly deterministic (scheduledTick -> priority -> ownerId -> id)
 * so identical seeds and save/load reloads produce reproducible behavior.
 */

export type SchedulerEventType =
  | 'scheduled_eval'
  | 'task_completed'
  | 'path_blocked'
  | 'survival_alert'
  | 'resource_depleted'
  | 'terrain_changed'
  | 'birth_or_death'
  | 'fire_or_danger'
  | 'wish_accepted'
  | 'home_milestone'
  | 'tier_transition'
  | 'travel_arrival'
  | 'crop_ready'
  | 'construction_milestone'
  | 'market_settlement'
  | 'plan_invalidated';

export interface ScheduledAgentWake {
  agentId: string;
  wakeTick: number;
  priority: number; // higher wakes earlier
  reason: SchedulerEventType;
}

export interface SimulationDomainEvent {
  id: string;
  type: SchedulerEventType;
  ownerId: string;
  scheduledTick: number;
  priority: number;
  payload?: Record<string, string | number | boolean | null>;
  cancelled?: boolean;
}

export interface SchedulerTelemetry {
  pendingQueueSize: number;
  domainQueueSize: number;
  maxObservedQueueSize: number;
  scheduledWakeups: number;
  eventTriggeredWakeups: number;
  skippedRedundantEvals: number;
  eventsProcessedTotal: number;
  eventsProcessedLastTick: number;
  overdueEventsCount: number;
  maxOverdueTicks: number;
  cancelledEventsTotal: number;
}

export interface SerializedSchedulerState {
  nextWakeByAgent: Record<string, { wakeTick: number; priority: number; reason: SchedulerEventType }>;
  domainEvents?: SimulationDomainEvent[];
  executedEventIds?: string[];
  nextEventSeq?: number;
  stats: Omit<
    SchedulerTelemetry,
    'pendingQueueSize' | 'domainQueueSize' | 'eventsProcessedLastTick' | 'overdueEventsCount' | 'maxOverdueTicks'
  > & {
    cancelledEventsTotal?: number;
  };
}

const MAX_EXECUTED_HISTORY = 512;

export class EventDrivenScheduler {
  private nextWakeByAgent = new Map<string, ScheduledAgentWake>();
  private domainEvents = new Map<string, SimulationDomainEvent>();
  private executedEventIds: string[] = [];
  private executedEventIdSet = new Set<string>();
  private nextEventSeq = 1;

  public maxObservedQueueSize = 0;
  public scheduledWakeups = 0;
  public eventTriggeredWakeups = 0;
  public skippedRedundantEvals = 0;
  public eventsProcessedTotal = 0;
  public eventsProcessedLastTick = 0;
  public overdueEventsCount = 0;
  public maxOverdueTicks = 0;
  public cancelledEventsTotal = 0;

  private tickEventsAccumulator = 0;

  /**
   * Call at the start of each simulation tick to reset per-tick throughput counters.
   */
  public beginTick(): void {
    this.eventsProcessedLastTick = this.tickEventsAccumulator;
    this.tickEventsAccumulator = 0;
  }

  /**
   * Schedules the next routine AI evaluation for an agent at `wakeTick`.
   * If an earlier or higher-priority wake is already pending for this agent, keeps the earlier one.
   */
  public scheduleAgent(
    agentId: string,
    wakeTick: number,
    priority = 1,
    reason: SchedulerEventType = 'scheduled_eval'
  ): void {
    const clampedTick = Math.max(0, Math.floor(wakeTick));
    const existing = this.nextWakeByAgent.get(agentId);
    if (existing) {
      if (clampedTick < existing.wakeTick || (clampedTick === existing.wakeTick && priority > existing.priority)) {
        existing.wakeTick = clampedTick;
        existing.priority = priority;
        existing.reason = reason;
      }
    } else {
      this.nextWakeByAgent.set(agentId, {
        agentId,
        wakeTick: clampedTick,
        priority,
        reason,
      });
    }
    const totalPending = this.nextWakeByAgent.size + this.domainEvents.size;
    if (totalPending > this.maxObservedQueueSize) {
      this.maxObservedQueueSize = totalPending;
    }
  }

  /**
   * Explicitly replaces an agent's scheduled wake tick (used when a persistent plan changes or invalidates).
   */
  public replaceAgentWake(
    agentId: string,
    wakeTick: number,
    priority = 2,
    reason: SchedulerEventType = 'plan_invalidated'
  ): void {
    this.nextWakeByAgent.set(agentId, {
      agentId,
      wakeTick: Math.max(0, Math.floor(wakeTick)),
      priority,
      reason,
    });
    const totalPending = this.nextWakeByAgent.size + this.domainEvents.size;
    if (totalPending > this.maxObservedQueueSize) {
      this.maxObservedQueueSize = totalPending;
    }
  }

  /**
   * Enqueues a persistent, idempotent simulation domain event with safe cancellation support.
   */
  public enqueueDomainEvent(params: {
    id?: string;
    type: SchedulerEventType;
    ownerId: string;
    scheduledTick: number;
    priority?: number;
    payload?: Record<string, string | number | boolean | null>;
  }): string {
    const id = params.id ?? `ev_${this.nextEventSeq++}`;
    if (this.executedEventIdSet.has(id)) {
      return id;
    }
    this.domainEvents.set(id, {
      id,
      type: params.type,
      ownerId: params.ownerId,
      scheduledTick: Math.max(0, Math.floor(params.scheduledTick)),
      priority: params.priority ?? 2,
      payload: params.payload,
      cancelled: false,
    });
    const totalPending = this.nextWakeByAgent.size + this.domainEvents.size;
    if (totalPending > this.maxObservedQueueSize) {
      this.maxObservedQueueSize = totalPending;
    }
    return id;
  }

  /**
   * Safely cancels a scheduled domain event by ID before it executes.
   */
  public cancelEvent(eventId: string): boolean {
    const ev = this.domainEvents.get(eventId);
    if (!ev) return false;
    ev.cancelled = true;
    this.domainEvents.delete(eventId);
    this.cancelledEventsTotal++;
    return true;
  }

  /**
   * Cancels all pending domain events belonging to a specific owner (e.g. upon death or plan invalidation).
   */
  public cancelOwnerEvents(ownerId: string, typeFilter?: SchedulerEventType): number {
    let removed = 0;
    for (const [id, ev] of this.domainEvents.entries()) {
      if (ev.ownerId === ownerId && (!typeFilter || ev.type === typeFilter)) {
        this.domainEvents.delete(id);
        this.cancelledEventsTotal++;
        removed++;
      }
    }
    return removed;
  }

  /**
   * Drains due persistent domain events in deterministic order (tick -> priority desc -> ownerId -> id),
   * marking each executed ID to guarantee idempotency across save/load reloads.
   */
  public drainDueDomainEvents(currentTick: number, maxCount = 128): SimulationDomainEvent[] {
    if (this.domainEvents.size === 0) return [];
    const due: SimulationDomainEvent[] = [];
    for (const ev of this.domainEvents.values()) {
      if (!ev.cancelled && ev.scheduledTick <= currentTick) {
        due.push(ev);
      }
    }
    if (due.length === 0) return [];

    due.sort((a, b) => {
      if (a.scheduledTick !== b.scheduledTick) return a.scheduledTick - b.scheduledTick;
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (a.ownerId !== b.ownerId) return a.ownerId < b.ownerId ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    const selected = due.slice(0, maxCount);
    for (let i = 0; i < selected.length; i++) {
      const ev = selected[i];
      this.domainEvents.delete(ev.id);
      this.markExecuted(ev.id);
      this.eventsProcessedTotal++;
      this.tickEventsAccumulator++;
    }
    return selected;
  }

  private markExecuted(eventId: string): void {
    if (this.executedEventIdSet.has(eventId)) return;
    this.executedEventIds.push(eventId);
    this.executedEventIdSet.add(eventId);
    if (this.executedEventIds.length > MAX_EXECUTED_HISTORY) {
      const evicted = this.executedEventIds.shift();
      if (evicted) this.executedEventIdSet.delete(evicted);
    }
  }

  public hasExecutedEvent(eventId: string): boolean {
    return this.executedEventIdSet.has(eventId);
  }

  /**
   * Immediately wakes an agent for reactive replanning on a meaningful world event.
   */
  public triggerEvent(agentId: string, currentTick: number, reason: SchedulerEventType, priority = 5): void {
    const existing = this.nextWakeByAgent.get(agentId);
    if (existing) {
      existing.wakeTick = Math.min(existing.wakeTick, currentTick);
      existing.priority = Math.max(existing.priority, priority);
      existing.reason = reason;
    } else {
      this.nextWakeByAgent.set(agentId, {
        agentId,
        wakeTick: currentTick,
        priority,
        reason,
      });
    }
    this.eventsProcessedTotal++;
    this.tickEventsAccumulator++;
    const totalPending = this.nextWakeByAgent.size + this.domainEvents.size;
    if (totalPending > this.maxObservedQueueSize) {
      this.maxObservedQueueSize = totalPending;
    }
  }

  /**
   * Broadcasts a domain event to a specific list of agent IDs (e.g., clan members on wish acceptance or birth).
   */
  public broadcastEvent(agentIds: string[], currentTick: number, reason: SchedulerEventType, priority = 4): void {
    for (let i = 0; i < agentIds.length; i++) {
      this.triggerEvent(agentIds[i], currentTick, reason, priority);
    }
  }

  /**
   * Removes an agent and cancels any pending domain events owned by that agent (e.g. upon death).
   */
  public removeAgent(agentId: string): void {
    this.nextWakeByAgent.delete(agentId);
    if (this.domainEvents.size > 0) {
      this.cancelOwnerEvents(agentId);
    }
  }

  /**
   * Checks whether `agentId` is due for an AI decision evaluation on `currentTick`.
   * If due, consumes the wake entry and updates telemetry; otherwise records a skipped redundant eval.
   */
  public consumeIfDue(agentId: string, currentTick: number, forceReactive = false): boolean {
    const wake = this.nextWakeByAgent.get(agentId);
    if (forceReactive) {
      this.nextWakeByAgent.delete(agentId);
      this.eventTriggeredWakeups++;
      this.tickEventsAccumulator++;
      return true;
    }
    if (!wake) {
      this.scheduledWakeups++;
      this.tickEventsAccumulator++;
      return true;
    }
    if (currentTick >= wake.wakeTick) {
      this.nextWakeByAgent.delete(agentId);
      if (wake.reason === 'scheduled_eval') {
        this.scheduledWakeups++;
      } else {
        this.eventTriggeredWakeups++;
      }
      this.tickEventsAccumulator++;
      return true;
    }
    this.skippedRedundantEvals++;
    return false;
  }

  /**
   * Returns a deterministically ordered list of all agents due at or before `currentTick` (bounded by `maxCount`).
   */
  public drainDueAgents(currentTick: number, maxCount = 64): ScheduledAgentWake[] {
    const due: ScheduledAgentWake[] = [];
    for (const wake of this.nextWakeByAgent.values()) {
      if (wake.wakeTick <= currentTick) {
        due.push(wake);
      }
    }
    due.sort((a, b) => {
      if (a.wakeTick !== b.wakeTick) return a.wakeTick - b.wakeTick;
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0;
    });
    const selected = due.slice(0, maxCount);
    for (let i = 0; i < selected.length; i++) {
      const item = selected[i];
      this.nextWakeByAgent.delete(item.agentId);
      if (item.reason === 'scheduled_eval') this.scheduledWakeups++;
      else this.eventTriggeredWakeups++;
      this.tickEventsAccumulator++;
    }
    return selected;
  }

  /**
   * Computes honest overdue-event backlog and oldest overdue age (in ticks).
   * Called periodically (e.g. once per macro cycle or diagnostics snapshot) so large
   * queues remain cheap to inspect.
   */
  public refreshOverdueMetrics(currentTick: number): { overdueCount: number; maxOverdueTicks: number } {
    let overdueCount = 0;
    let maxAge = 0;
    for (const wake of this.nextWakeByAgent.values()) {
      const lag = currentTick - wake.wakeTick;
      if (lag > 0) {
        overdueCount++;
        if (lag > maxAge) maxAge = lag;
      }
    }
    for (const ev of this.domainEvents.values()) {
      if (ev.cancelled) continue;
      const lag = currentTick - ev.scheduledTick;
      if (lag > 0) {
        overdueCount++;
        if (lag > maxAge) maxAge = lag;
      }
    }
    this.overdueEventsCount = overdueCount;
    this.maxOverdueTicks = maxAge;
    return { overdueCount, maxOverdueTicks: maxAge };
  }

  public getTelemetry(currentTick?: number): SchedulerTelemetry {
    if (typeof currentTick === 'number') {
      this.refreshOverdueMetrics(currentTick);
    }
    return {
      pendingQueueSize: this.nextWakeByAgent.size + this.domainEvents.size,
      domainQueueSize: this.domainEvents.size,
      maxObservedQueueSize: this.maxObservedQueueSize,
      scheduledWakeups: this.scheduledWakeups,
      eventTriggeredWakeups: this.eventTriggeredWakeups,
      skippedRedundantEvals: this.skippedRedundantEvals,
      eventsProcessedTotal: this.eventsProcessedTotal,
      eventsProcessedLastTick: this.eventsProcessedLastTick,
      overdueEventsCount: this.overdueEventsCount,
      maxOverdueTicks: this.maxOverdueTicks,
      cancelledEventsTotal: this.cancelledEventsTotal,
    };
  }

  public exportState(): SerializedSchedulerState {
    const nextWakeByAgent: SerializedSchedulerState['nextWakeByAgent'] = {};
    for (const [id, wake] of this.nextWakeByAgent.entries()) {
      nextWakeByAgent[id] = {
        wakeTick: wake.wakeTick,
        priority: wake.priority,
        reason: wake.reason,
      };
    }
    const domainEvents: SimulationDomainEvent[] = [];
    for (const ev of this.domainEvents.values()) {
      if (!ev.cancelled) {
        domainEvents.push({
          id: ev.id,
          type: ev.type,
          ownerId: ev.ownerId,
          scheduledTick: ev.scheduledTick,
          priority: ev.priority,
          payload: ev.payload ? { ...ev.payload } : undefined,
        });
      }
    }
    return {
      nextWakeByAgent,
      domainEvents,
      executedEventIds: [...this.executedEventIds],
      nextEventSeq: this.nextEventSeq,
      stats: {
        maxObservedQueueSize: this.maxObservedQueueSize,
        scheduledWakeups: this.scheduledWakeups,
        eventTriggeredWakeups: this.eventTriggeredWakeups,
        skippedRedundantEvals: this.skippedRedundantEvals,
        eventsProcessedTotal: this.eventsProcessedTotal,
        cancelledEventsTotal: this.cancelledEventsTotal,
      },
    };
  }

  public importState(state?: SerializedSchedulerState): void {
    this.nextWakeByAgent.clear();
    this.domainEvents.clear();
    this.executedEventIds = [];
    this.executedEventIdSet.clear();
    this.tickEventsAccumulator = 0;
    this.eventsProcessedLastTick = 0;
    this.overdueEventsCount = 0;
    this.maxOverdueTicks = 0;
    if (!state) return;

    for (const [agentId, entry] of Object.entries(state.nextWakeByAgent ?? {})) {
      this.nextWakeByAgent.set(agentId, {
        agentId,
        wakeTick: Number(entry.wakeTick ?? 0),
        priority: Number(entry.priority ?? 1),
        reason: entry.reason ?? 'scheduled_eval',
      });
    }
    if (Array.isArray(state.executedEventIds)) {
      for (const id of state.executedEventIds.slice(-MAX_EXECUTED_HISTORY)) {
        this.executedEventIds.push(id);
        this.executedEventIdSet.add(id);
      }
    }
    if (Array.isArray(state.domainEvents)) {
      for (const ev of state.domainEvents) {
        if (!ev || ev.cancelled || this.executedEventIdSet.has(ev.id)) continue;
        this.domainEvents.set(ev.id, {
          id: String(ev.id),
          type: ev.type ?? 'scheduled_eval',
          ownerId: String(ev.ownerId ?? ''),
          scheduledTick: Number(ev.scheduledTick ?? 0),
          priority: Number(ev.priority ?? 2),
          payload: ev.payload ? { ...ev.payload } : undefined,
          cancelled: false,
        });
      }
    }
    this.nextEventSeq = Math.max(1, Number(state.nextEventSeq ?? this.domainEvents.size + 1));
    if (state.stats) {
      this.maxObservedQueueSize = Number(
        state.stats.maxObservedQueueSize ?? this.nextWakeByAgent.size + this.domainEvents.size
      );
      this.scheduledWakeups = Number(state.stats.scheduledWakeups ?? 0);
      this.eventTriggeredWakeups = Number(state.stats.eventTriggeredWakeups ?? 0);
      this.skippedRedundantEvals = Number(state.stats.skippedRedundantEvals ?? 0);
      this.eventsProcessedTotal = Number(state.stats.eventsProcessedTotal ?? 0);
      this.cancelledEventsTotal = Number(state.stats.cancelledEventsTotal ?? 0);
    }
  }
}
