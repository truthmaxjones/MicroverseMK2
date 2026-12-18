/**
 * Deterministic Event-Driven Simulation Scheduler.
 *
 * Replaces brute-force every-tick full AI decision recomputation with
 * scheduled agent evaluation wakeups and reactive domain events (survival threshold,
 * task completion, blocked path, resource depletion, birth, danger, weather, wish).
 *
 * All ordering is strictly deterministic (tick -> priority -> agentId) so identical
 * seeds and save/load reloads produce reproducible behavior.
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
  | 'tier_transition';

export interface ScheduledAgentWake {
  agentId: string;
  wakeTick: number;
  priority: number; // higher wakes earlier
  reason: SchedulerEventType;
}

export interface SchedulerTelemetry {
  pendingQueueSize: number;
  maxObservedQueueSize: number;
  scheduledWakeups: number;
  eventTriggeredWakeups: number;
  skippedRedundantEvals: number;
  eventsProcessedTotal: number;
}

export interface SerializedSchedulerState {
  nextWakeByAgent: Record<string, { wakeTick: number; priority: number; reason: SchedulerEventType }>;
  stats: Omit<SchedulerTelemetry, 'pendingQueueSize'>;
}

export class EventDrivenScheduler {
  private nextWakeByAgent = new Map<string, ScheduledAgentWake>();

  public maxObservedQueueSize = 0;
  public scheduledWakeups = 0;
  public eventTriggeredWakeups = 0;
  public skippedRedundantEvals = 0;
  public eventsProcessedTotal = 0;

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
    if (this.nextWakeByAgent.size > this.maxObservedQueueSize) {
      this.maxObservedQueueSize = this.nextWakeByAgent.size;
    }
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
    if (this.nextWakeByAgent.size > this.maxObservedQueueSize) {
      this.maxObservedQueueSize = this.nextWakeByAgent.size;
    }
  }

  /**
   * Broadcasts a domain event to a specific list of agent IDs (e.g., clan members on wish acceptance or birth).
   */
  public broadcastEvent(agentIds: string[], currentTick: number, reason: SchedulerEventType, priority = 4): void {
    for (const id of agentIds) {
      this.triggerEvent(id, currentTick, reason, priority);
    }
  }

  /**
   * Removes an agent from the scheduler (e.g. upon death).
   */
  public removeAgent(agentId: string): void {
    this.nextWakeByAgent.delete(agentId);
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
      return true;
    }
    if (!wake) {
      // Unscheduled agent evaluates immediately and will be rescheduled by caller
      this.scheduledWakeups++;
      return true;
    }
    if (currentTick >= wake.wakeTick) {
      this.nextWakeByAgent.delete(agentId);
      if (wake.reason === 'scheduled_eval') {
        this.scheduledWakeups++;
      } else {
        this.eventTriggeredWakeups++;
      }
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
    for (const item of selected) {
      this.nextWakeByAgent.delete(item.agentId);
      if (item.reason === 'scheduled_eval') this.scheduledWakeups++;
      else this.eventTriggeredWakeups++;
    }
    return selected;
  }

  public getTelemetry(): SchedulerTelemetry {
    return {
      pendingQueueSize: this.nextWakeByAgent.size,
      maxObservedQueueSize: this.maxObservedQueueSize,
      scheduledWakeups: this.scheduledWakeups,
      eventTriggeredWakeups: this.eventTriggeredWakeups,
      skippedRedundantEvals: this.skippedRedundantEvals,
      eventsProcessedTotal: this.eventsProcessedTotal,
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
    return {
      nextWakeByAgent,
      stats: {
        maxObservedQueueSize: this.maxObservedQueueSize,
        scheduledWakeups: this.scheduledWakeups,
        eventTriggeredWakeups: this.eventTriggeredWakeups,
        skippedRedundantEvals: this.skippedRedundantEvals,
        eventsProcessedTotal: this.eventsProcessedTotal,
      },
    };
  }

  public importState(state?: SerializedSchedulerState): void {
    this.nextWakeByAgent.clear();
    if (!state) return;
    for (const [agentId, entry] of Object.entries(state.nextWakeByAgent ?? {})) {
      this.nextWakeByAgent.set(agentId, {
        agentId,
        wakeTick: Number(entry.wakeTick ?? 0),
        priority: Number(entry.priority ?? 1),
        reason: entry.reason ?? 'scheduled_eval',
      });
    }
    if (state.stats) {
      this.maxObservedQueueSize = Number(state.stats.maxObservedQueueSize ?? this.nextWakeByAgent.size);
      this.scheduledWakeups = Number(state.stats.scheduledWakeups ?? 0);
      this.eventTriggeredWakeups = Number(state.stats.eventTriggeredWakeups ?? 0);
      this.skippedRedundantEvals = Number(state.stats.skippedRedundantEvals ?? 0);
      this.eventsProcessedTotal = Number(state.stats.eventsProcessedTotal ?? 0);
    }
  }
}
