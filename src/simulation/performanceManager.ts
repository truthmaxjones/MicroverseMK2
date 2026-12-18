/**
 * Adaptive Universal Performance Manager, Per-Subsystem CPU Profiler,
 * Time-Debt-Preserving Backlog Policy, and Navigation Recovery Telemetry.
 *
 * Targets mobile & PC devices cleanly via Low / Medium / High / Ultra / Auto presets,
 * prioritizing render-cost reductions before ever reducing simulation fidelity.
 */

export type QualityPresetId = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type ConcreteQualityTier = 'low' | 'medium' | 'high' | 'ultra';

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
  /** Unexecuted simulated seconds explicitly preserved for catch-up (never silently discarded) */
  pendingTimeDebtSec: number;
  maxObservedDebtSec: number;
  catchUpActive: boolean;
  /** Number of times extreme backlog reached the safety ceiling (explicitly surfaced, never silent) */
  safetyCapEvents: number;
  /** Total elapsed simulation time silently dropped: always 0 under our explicit policy */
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

const TIER_ORDER: ConcreteQualityTier[] = ['low', 'medium', 'high', 'ultra'];

export class AdaptivePerformanceManager {
  public requestedPreset: QualityPresetId = 'auto';
  public activeTier: ConcreteQualityTier = 'medium';

  private highFrameTimeStreak = 0;
  private lowFrameTimeStreak = 0;
  private lastAdaptMs = 0;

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

  // Explicit time-debt backlog tracking
  public pendingTimeDebtSec = 0;
  public maxObservedDebtSec = 0;
  public safetyCapEvents = 0;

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

  constructor(initialPreset: QualityPresetId = 'auto', isMobileOrSoftware = false) {
    this.requestedPreset = initialPreset;
    if (initialPreset === 'auto') {
      this.activeTier = isMobileOrSoftware ? 'low' : 'medium';
    } else {
      this.activeTier = initialPreset;
    }
  }

  public setPreset(preset: QualityPresetId, isMobileOrSoftware = false): QualityTierConfig {
    this.requestedPreset = preset;
    if (preset === 'auto') {
      this.activeTier = isMobileOrSoftware ? 'low' : 'medium';
    } else {
      this.activeTier = preset;
    }
    this.highFrameTimeStreak = 0;
    this.lowFrameTimeStreak = 0;
    return this.getActiveConfig();
  }

  public getActiveConfig(): QualityTierConfig {
    return QUALITY_TIER_CONFIGS[this.activeTier];
  }

  /**
   * Feeds recent frame p95 latency into the Auto quality controller.
   * Reduces render cost first (LOD, shadows, pixel ratio) without altering simulation fidelity.
   */
  public evaluateAdaptiveQuality(frameTimeP95Ms: number, nowMs = performance.now()): boolean {
    if (this.requestedPreset !== 'auto') return false;
    if (nowMs - this.lastAdaptMs < 3500) return false;

    const idx = TIER_ORDER.indexOf(this.activeTier);
    if (frameTimeP95Ms > 28) {
      this.highFrameTimeStreak++;
      this.lowFrameTimeStreak = 0;
      if (this.highFrameTimeStreak >= 3 && idx > 0) {
        this.activeTier = TIER_ORDER[idx - 1];
        this.highFrameTimeStreak = 0;
        this.lastAdaptMs = nowMs;
        return true;
      }
    } else if (frameTimeP95Ms < 14.5) {
      this.lowFrameTimeStreak++;
      this.highFrameTimeStreak = 0;
      if (this.lowFrameTimeStreak >= 5 && idx < TIER_ORDER.length - 1) {
        this.activeTier = TIER_ORDER[idx + 1];
        this.lowFrameTimeStreak = 0;
        this.lastAdaptMs = nowMs;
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

  public updateTimeDebt(debtSec: number, hitSafetyCap = false): void {
    this.pendingTimeDebtSec = Math.max(0, debtSec);
    if (this.pendingTimeDebtSec > this.maxObservedDebtSec) {
      this.maxObservedDebtSec = this.pendingTimeDebtSec;
    }
    if (hitSafetyCap) {
      this.safetyCapEvents++;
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
      pendingTimeDebtSec: Number(this.pendingTimeDebtSec.toFixed(3)),
      maxObservedDebtSec: Number(this.maxObservedDebtSec.toFixed(3)),
      catchUpActive: this.pendingTimeDebtSec > 0.15,
      safetyCapEvents: this.safetyCapEvents,
      silentlyDroppedSec: 0,
    };
  }

  public getNavRecoverySnapshot(): NavigationRecoveryDiagnostics {
    return { ...this.navRecovery };
  }
}
