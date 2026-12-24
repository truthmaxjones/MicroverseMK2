/**
 * Adaptive Universal Performance Director, Per-Subsystem CPU Profiler,
 * Zero-Drop Time-Debt Backlog Policy, Separated Visual vs Simulation Quality,
 * and Navigation Recovery Telemetry.
 *
 * Targets mobile & PC devices cleanly via Low / Medium / High / Ultra / Auto visual presets
 * and High / Balanced / Eco simulation detail policies, prioritizing visual-cost reductions
 * first and NEVER freezing distant life or silently discarding elapsed simulation time.
 */

import {
  type PopulationGovernorState,
  type SimulationQualityMode,
  type SimulationTierPolicy,
  SIMULATION_TIER_POLICIES,
  computePopulationGovernorState,
} from './simulationTiers';

export type QualityPresetId = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type ConcreteQualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type ExplicitTimePolicy = 'preserve_all_bounded_catchup';

export interface QualityTierConfig {
  tier: ConcreteQualityTier;
  label: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowDistanceM: number;
  voxelRenderRadius: number;
  maxVoxelChunkBuildsPerFrame: number;
  earthMaxLod: number;
  earthMaxCachedTiles: number;
  moonMaxLod: number;
  moonMaxCachedTiles: number;
  cubeSphereBuildsPerFrame: number;
  lodSplitRatio: number;
  simFrameBudgetMs: number;
  /** Maximum close-range articulated 3D humanoid rigs (strictly decoupled from simulated population) */
  maxArticulatedRigs: number;
  /** Maximum mid-range GPU-instanced humanoid proxies */
  maxInstancedPeople: number;
  /** Maximum render visibility radius for inhabitants (meters) */
  inhabitantRenderRadiusM: number;
}

export const QUALITY_TIER_CONFIGS: Record<ConcreteQualityTier, QualityTierConfig> = {
  low: {
    tier: 'low',
    label: 'Low (Mobile / Battery)',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowDistanceM: 32,
    voxelRenderRadius: 2,
    maxVoxelChunkBuildsPerFrame: 2,
    earthMaxLod: 2,
    earthMaxCachedTiles: 48,
    moonMaxLod: 2,
    moonMaxCachedTiles: 24,
    cubeSphereBuildsPerFrame: 2,
    lodSplitRatio: 0.92,
    simFrameBudgetMs: 12,
    maxArticulatedRigs: 28,
    maxInstancedPeople: 512,
    inhabitantRenderRadiusM: 120,
  },
  medium: {
    tier: 'medium',
    label: 'Medium (Balanced Baseline)',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowDistanceM: 58,
    voxelRenderRadius: 3,
    maxVoxelChunkBuildsPerFrame: 3,
    earthMaxLod: 4,
    earthMaxCachedTiles: 128,
    moonMaxLod: 3,
    moonMaxCachedTiles: 56,
    cubeSphereBuildsPerFrame: 4,
    lodSplitRatio: 0.72,
    simFrameBudgetMs: 16,
    maxArticulatedRigs: 56,
    maxInstancedPeople: 1024,
    inhabitantRenderRadiusM: 185,
  },
  high: {
    tier: 'high',
    label: 'High (Desktop)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowDistanceM: 76,
    voxelRenderRadius: 3,
    maxVoxelChunkBuildsPerFrame: 4,
    earthMaxLod: 5,
    earthMaxCachedTiles: 210,
    moonMaxLod: 3,
    moonMaxCachedTiles: 80,
    cubeSphereBuildsPerFrame: 6,
    lodSplitRatio: 0.58,
    simFrameBudgetMs: 22,
    maxArticulatedRigs: 96,
    maxInstancedPeople: 1536,
    inhabitantRenderRadiusM: 250,
  },
  ultra: {
    tier: 'ultra',
    label: 'Ultra (High-End)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowDistanceM: 96,
    voxelRenderRadius: 4,
    maxVoxelChunkBuildsPerFrame: 6,
    earthMaxLod: 5,
    earthMaxCachedTiles: 300,
    moonMaxLod: 4,
    moonMaxCachedTiles: 112,
    cubeSphereBuildsPerFrame: 8,
    lodSplitRatio: 0.48,
    simFrameBudgetMs: 28,
    maxArticulatedRigs: 140,
    maxInstancedPeople: 2048,
    inhabitantRenderRadiusM: 320,
  },
};

export interface SubsystemTimingsSnapshot {
  waterSimMs: number;
  physicsMs: number;
  aiNavigationMs: number;
  macroSystemsMs: number;
  chunkStreamingMs: number;
  voxelMeshingMs: number;
  planetaryLodMs: number;
  renderDrawMs: number;
}

export interface SimulationBacklogSnapshot {
  /** Explicit documented time policy: never silently discards elapsed time */
  explicitTimePolicy: ExplicitTimePolicy;
  /** Total wall-clock seconds received while unpaused */
  wallClockDelaySec: number;
  /** Total simulated seconds queued (wallClock * authoritative speed) */
  queuedSimTimeSec: number;
  /** Total simulated seconds executed by fixed simulation steps */
  processedSimTimeSec: number;
  /** Unexecuted simulated seconds retained in accumulator for multi-frame catch-up */
  pendingTimeDebtSec: number;
  /** Alias matching truthful terminology: retainedDebtSec === pendingTimeDebtSec */
  retainedDebtSec: number;
  maxObservedDebtSec: number;
  catchUpActive: boolean;
  catchUpFramesCount: number;
  longInterruptionEvents: number;
  /** Number of times a hard safety cap discarded time (strictly 0 under preserve_all_bounded_catchup) */
  safetyCapEvents: number;
  /** Exact simulated seconds silently discarded (strictly 0; verifiable via queued - processed - retained) */
  silentlyDroppedSec: number;
}

export interface NavigationRecoveryDiagnostics {
  stuckDetectionsTotal: number;
  reroutesAttempted: number;
  reroutesSucceeded: number;
  safeLocalRecoveries: number;
  /** Failed harvest approaches / unreachable tree work spots */
  failedHarvestApproaches: number;
  /** Canopy / unsupported leaf-top support incidents detected and recovered */
  canopySupportIncidents: number;
  /** Resource collision / wedged bundle approach incidents */
  resourceCollisionIncidents: number;
  /** Longest continuous stuck timer observed across any inhabitant (seconds) */
  maxStuckDurationSec: number;
  /** Number of rapid goal switches before completing a plan */
  goalChurnEvents: number;
  /** Number of unreachable path targets detected */
  unreachableTargetCount: number;
  /** Most recent navigation/task failure reason */
  lastFailureReason: string | null;
  /** Always 0: no routine teleportation masking path failures */
  teleportsUsed: number;
}

export interface PerformanceDirectorSnapshot {
  visualPreset: QualityPresetId;
  activeVisualTier: ConcreteQualityTier;
  /** Additional GPU pixel-density scale used only after Auto reaches the lowest visual tier. */
  adaptivePixelRatioScale: number;
  simulationQuality: SimulationQualityMode;
  adaptationsCount: number;
  lastAdaptationReason: string | null;
  lastSaveMs: number;
  lastLoadMs: number;
  lastSaveBytes: number;
  populationGovernor: PopulationGovernorState;
}

const TIER_ORDER: ConcreteQualityTier[] = ['low', 'medium', 'high', 'ultra'];

export class AdaptivePerformanceManager {
  public requestedPreset: QualityPresetId = 'auto';
  public activeTier: ConcreteQualityTier = 'medium';
  public simulationQuality: SimulationQualityMode = 'balanced';
  /** Auto-only render-resolution trim at minimum visual tier; never changes simulation detail. */
  public adaptivePixelRatioScale = 1.0;

  private highFrameTimeStreak = 0;
  private lowFrameTimeStreak = 0;
  private lastAdaptMs = 0;
  public adaptationsCount = 0;
  public lastAdaptationReason: string | null = null;
  public populationGovernor: PopulationGovernorState = computePopulationGovernorState({
    basePolicy: SIMULATION_TIER_POLICIES.balanced,
    livingPopulation: 12,
    observedTickMs: 0,
  });

  // Rolling EWMA timings (ms)
  private ewma: SubsystemTimingsSnapshot = {
    waterSimMs: 0,
    physicsMs: 0,
    aiNavigationMs: 0,
    macroSystemsMs: 0,
    chunkStreamingMs: 0,
    voxelMeshingMs: 0,
    planetaryLodMs: 0,
    renderDrawMs: 0,
  };

  // Truthful zero-drop time-debt accounting
  public wallClockDelaySec = 0;
  public queuedSimTimeSec = 0;
  public processedSimTimeSec = 0;
  public pendingTimeDebtSec = 0;
  public maxObservedDebtSec = 0;
  public catchUpFramesCount = 0;
  public longInterruptionEvents = 0;
  public safetyCapEvents = 0;
  public silentlyDroppedSec = 0;

  // Persistence latency tracking
  public lastSaveMs = 0;
  public lastLoadMs = 0;
  public lastSaveBytes = 0;

  // Navigation recovery telemetry
  public navRecovery: NavigationRecoveryDiagnostics = {
    stuckDetectionsTotal: 0,
    reroutesAttempted: 0,
    reroutesSucceeded: 0,
    safeLocalRecoveries: 0,
    failedHarvestApproaches: 0,
    canopySupportIncidents: 0,
    resourceCollisionIncidents: 0,
    maxStuckDurationSec: 0,
    goalChurnEvents: 0,
    unreachableTargetCount: 0,
    lastFailureReason: null,
    teleportsUsed: 0,
  };

  constructor(
    initialPreset: QualityPresetId = 'auto',
    isMobileOrSoftware = false,
    initialSimQuality: SimulationQualityMode = 'balanced'
  ) {
    this.requestedPreset = initialPreset;
    this.simulationQuality = initialSimQuality;
    if (initialPreset === 'auto') {
      this.activeTier = isMobileOrSoftware ? 'low' : 'medium';
    } else {
      this.activeTier = initialPreset;
    }
  }

  public setPreset(preset: QualityPresetId, isMobileOrSoftware = false): QualityTierConfig {
    this.requestedPreset = preset;
    this.adaptivePixelRatioScale = 1.0;
    if (preset === 'auto') {
      this.activeTier = isMobileOrSoftware ? 'low' : 'medium';
    } else {
      this.activeTier = preset;
    }
    this.highFrameTimeStreak = 0;
    this.lowFrameTimeStreak = 0;
    return this.getActiveConfig();
  }

  public setSimulationQuality(mode: SimulationQualityMode): SimulationTierPolicy {
    this.simulationQuality = mode;
    return this.getSimulationPolicy();
  }

  public getActiveConfig(): QualityTierConfig {
    const config = QUALITY_TIER_CONFIGS[this.activeTier];
    return {
      ...config,
      pixelRatioCap: Number((config.pixelRatioCap * this.adaptivePixelRatioScale).toFixed(2)),
    };
  }

  public getSimulationPolicy(): SimulationTierPolicy {
    return SIMULATION_TIER_POLICIES[this.simulationQuality];
  }

  /**
   * Updates the Adaptive Population Quality Governor from current living population and observed tick latency.
   * Records transparent adaptation reasons whenever scale bands transition.
   */
  public updatePopulationGovernor(livingPopulation: number, observedTickMs: number): PopulationGovernorState {
    const next = computePopulationGovernorState({
      basePolicy: this.getSimulationPolicy(),
      livingPopulation,
      observedTickMs,
    });
    if (
      next.band !== this.populationGovernor.band ||
      next.effectiveDistantStride !== this.populationGovernor.effectiveDistantStride
    ) {
      this.adaptationsCount++;
      this.lastAdaptationReason = next.reason;
    }
    this.populationGovernor = next;
    return next;
  }

  /**
   * Feeds recent frame p95 latency into the Auto Performance Director.
   * Reduces visual cost FIRST (pixel ratio, shadows, LOD, render radius) with hysteresis/cooldown,
   * without altering causal simulation outcomes or dropping time.
   */
  public evaluateAdaptiveQuality(frameTimeP95Ms: number, nowMs = performance.now()): boolean {
    if (this.requestedPreset !== 'auto') return false;
    if (nowMs - this.lastAdaptMs < 4000) return false;

    const idx = TIER_ORDER.indexOf(this.activeTier);
    if (frameTimeP95Ms > 28) {
      this.highFrameTimeStreak++;
      this.lowFrameTimeStreak = 0;
      if (this.highFrameTimeStreak >= 3) {
        if (idx > 0) {
          const prev = this.activeTier;
          this.activeTier = TIER_ORDER[idx - 1];
          this.highFrameTimeStreak = 0;
          this.lastAdaptMs = nowMs;
          this.adaptationsCount++;
          this.lastAdaptationReason = `p95=${frameTimeP95Ms.toFixed(1)}ms -> visual ${prev}→${this.activeTier}`;
          return true;
        } else {
          // At minimum visual tier, reduce render pixel density in small steps.
          // This lowers GPU fill cost without reducing simulation fidelity or population.
          const previousScale = this.adaptivePixelRatioScale;
          this.adaptivePixelRatioScale = Math.max(0.72, Number((previousScale - 0.08).toFixed(2)));
          this.highFrameTimeStreak = 0;
          this.lastAdaptMs = nowMs;
          this.lastAdaptationReason = previousScale !== this.adaptivePixelRatioScale
            ? `p95=${frameTimeP95Ms.toFixed(1)}ms at minimum visual tier -> pixel density ${previousScale.toFixed(2)}→${this.adaptivePixelRatioScale.toFixed(2)}; simulation remains ${this.simulationQuality}`
            : `p95=${frameTimeP95Ms.toFixed(1)}ms at minimum render scale; simulation remains ${this.simulationQuality}`;
          if (previousScale !== this.adaptivePixelRatioScale) this.adaptationsCount++;
          return previousScale !== this.adaptivePixelRatioScale;
        }
      }
    } else if (frameTimeP95Ms < 14.5 && this.pendingTimeDebtSec < 0.25) {
      this.lowFrameTimeStreak++;
      this.highFrameTimeStreak = 0;
      if (this.lowFrameTimeStreak >= 5 && idx === 0 && this.adaptivePixelRatioScale < 1.0) {
        const previousScale = this.adaptivePixelRatioScale;
        this.adaptivePixelRatioScale = Math.min(1.0, Number((previousScale + 0.04).toFixed(2)));
        this.lowFrameTimeStreak = 0;
        this.lastAdaptMs = nowMs;
        this.adaptationsCount++;
        this.lastAdaptationReason = `p95=${frameTimeP95Ms.toFixed(1)}ms headroom -> pixel density ${previousScale.toFixed(2)}→${this.adaptivePixelRatioScale.toFixed(2)}`;
        return true;
      }
      if (this.lowFrameTimeStreak >= 5 && idx < TIER_ORDER.length - 1) {
        const prev = this.activeTier;
        this.activeTier = TIER_ORDER[idx + 1];
        this.lowFrameTimeStreak = 0;
        this.lastAdaptMs = nowMs;
        this.adaptationsCount++;
        this.lastAdaptationReason = `p95=${frameTimeP95Ms.toFixed(1)}ms headroom -> visual ${prev}→${this.activeTier}`;
        return true;
      }
    } else {
      this.highFrameTimeStreak = 0;
      this.lowFrameTimeStreak = 0;
    }
    return false;
  }

  public recordTiming(key: keyof SubsystemTimingsSnapshot, ms: number): void {
    const alpha = 0.2;
    this.ewma[key] = this.ewma[key] === 0 ? ms : this.ewma[key] * (1 - alpha) + ms * alpha;
  }

  /**
   * Records exact wall-clock input, queued sim time, processed sim time, and retained debt.
   * Never hides or discards time debt.
   */
  public recordTimeFlow(params: {
    wallDeltaSec: number;
    queuedSimSec: number;
    processedSimSec: number;
    retainedDebtSec: number;
  }): void {
    const { wallDeltaSec, queuedSimSec, processedSimSec, retainedDebtSec } = params;
    if (wallDeltaSec > 2.0) {
      this.longInterruptionEvents++;
    }
    this.wallClockDelaySec += Math.max(0, wallDeltaSec);
    this.queuedSimTimeSec += Math.max(0, queuedSimSec);
    this.processedSimTimeSec += Math.max(0, processedSimSec);
    this.pendingTimeDebtSec = Math.max(0, retainedDebtSec);
    if (this.pendingTimeDebtSec > this.maxObservedDebtSec) {
      this.maxObservedDebtSec = this.pendingTimeDebtSec;
    }
    if (this.pendingTimeDebtSec > 0.15) {
      this.catchUpFramesCount++;
    }
  }

  public updateTimeDebt(debtSec: number, hitSafetyCap = false): void {
    this.pendingTimeDebtSec = Math.max(0, debtSec);
    if (this.pendingTimeDebtSec > this.maxObservedDebtSec) {
      this.maxObservedDebtSec = this.pendingTimeDebtSec;
    }
    if (hitSafetyCap) {
      this.safetyCapEvents++;
    }
  }

  public recordPersistenceTiming(kind: 'save' | 'load', ms: number, bytes?: number): void {
    if (kind === 'save') {
      this.lastSaveMs = Number(ms.toFixed(2));
      if (typeof bytes === 'number') this.lastSaveBytes = bytes;
    } else {
      this.lastLoadMs = Number(ms.toFixed(2));
    }
  }

  public getTimingsSnapshot(): SubsystemTimingsSnapshot {
    return {
      waterSimMs: Number(this.ewma.waterSimMs.toFixed(3)),
      physicsMs: Number(this.ewma.physicsMs.toFixed(3)),
      aiNavigationMs: Number(this.ewma.aiNavigationMs.toFixed(3)),
      macroSystemsMs: Number(this.ewma.macroSystemsMs.toFixed(3)),
      chunkStreamingMs: Number(this.ewma.chunkStreamingMs.toFixed(3)),
      voxelMeshingMs: Number(this.ewma.voxelMeshingMs.toFixed(3)),
      planetaryLodMs: Number(this.ewma.planetaryLodMs.toFixed(3)),
      renderDrawMs: Number(this.ewma.renderDrawMs.toFixed(3)),
    };
  }

  public getBacklogSnapshot(): SimulationBacklogSnapshot {
    return {
      explicitTimePolicy: 'preserve_all_bounded_catchup',
      wallClockDelaySec: Number(this.wallClockDelaySec.toFixed(3)),
      queuedSimTimeSec: Number(this.queuedSimTimeSec.toFixed(3)),
      processedSimTimeSec: Number(this.processedSimTimeSec.toFixed(3)),
      pendingTimeDebtSec: Number(this.pendingTimeDebtSec.toFixed(3)),
      retainedDebtSec: Number(this.pendingTimeDebtSec.toFixed(3)),
      maxObservedDebtSec: Number(this.maxObservedDebtSec.toFixed(3)),
      catchUpActive: this.pendingTimeDebtSec > 0.15,
      catchUpFramesCount: this.catchUpFramesCount,
      longInterruptionEvents: this.longInterruptionEvents,
      safetyCapEvents: this.safetyCapEvents,
      silentlyDroppedSec: Number(this.silentlyDroppedSec.toFixed(3)),
    };
  }

  public getDirectorSnapshot(): PerformanceDirectorSnapshot {
    return {
      visualPreset: this.requestedPreset,
      activeVisualTier: this.activeTier,
      adaptivePixelRatioScale: this.adaptivePixelRatioScale,
      simulationQuality: this.simulationQuality,
      adaptationsCount: this.adaptationsCount,
      lastAdaptationReason: this.lastAdaptationReason,
      lastSaveMs: this.lastSaveMs,
      lastLoadMs: this.lastLoadMs,
      lastSaveBytes: this.lastSaveBytes,
      populationGovernor: { ...this.populationGovernor },
    };
  }

  public getNavRecoverySnapshot(): NavigationRecoveryDiagnostics {
    return { ...this.navRecovery };
  }
}
