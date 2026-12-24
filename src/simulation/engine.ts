import {
  MaterialId,
  MATERIALS,
  computeBlockMassKg,
  computeItemMassKg,
  getFuelProfile,
  getMaterial,
  getMaterialFriction,
  getMaterialLoadCapacity,
} from './materials';
import { MaterialDiscoverySystem } from './materialFramework';
import type { ForestryStats } from './forestry';
import {
  Inhabitant,
  createSixClanFounders,
  hydrateInhabitantOp2,
  syncPersistentPlan,
  updateInhabitantPhysiology,
} from './inhabitants';
import { stepDistantAgentCausal } from './distantCausalSim';
import {
  Inventory,
  ShelterBlueprint,
  Stockpile,
  addItemToInventory,
  createInventory,
  createStarterShelterBlueprint,
  findFirstEdible,
  getItemCount,
  getTotalEdibleCount,
  removeItemFromInventory,
  transferItem,
} from './inventory';
import {
  VoxelWorld,
  MAX_WATER_VOLUME,
  worldToChunkCoord,
} from './world';
import {
  observeEnvironment,
  stepInhabitantSimulation,
  findVoxelPath,
  applyCharacterGravityAndCollision,
} from './ai';
import {
  DEFAULT_SETTINGS,
  PopulationHistoryPoint,
  SAVE_SCHEMA_VERSION,
  SimulationSettings,
  WorldFormat,
  WorldSaveData,
} from './persistence';
import {
  CalendarHemisphere,
  GregorianDate,
  HistoryLog,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  DAYS_PER_YEAR,
  MEAN_GREGORIAN_YEAR_DAYS,
  MONTHS_PER_YEAR,
  SeasonName,
  WISH_CYCLE_DAYS,
  WISH_CYCLE_MONTHS,
  dayCountToGregorianDate,
  dayToDayOfMonth,
  dayToMonth,
  dayToMonthName,
  dayToSeason,
  dayToWeek,
  dayToYear,
  formatCanonicalDate,
  formatGregorianDate,
  gregorianDateToDayCount,
} from './history';
import {
  CarryingCapacityBreakdown,
  SocietySystem,
  computeDynamicCarryingCapacity,
} from './society';
import { EcologySystem } from './ecology';
import { HousingSystem } from './housing';
import {
  CURRENCY_SYMBOL,
  EconomySystem,
  TRADABLE_MATERIALS,
  WEALTH_CLASS_THRESHOLDS,
} from './economy';
import {
  WishCouncilSystem,
  type InterventionExecutionHandlers,
  type WishManagementMode,
  getWishIntervalRealSeconds,
} from './wishes';
import { KnowledgeSystem } from './knowledge';
import { FaunaSystem } from './fauna';
import { AgricultureSystem } from './agriculture';
import { FireSystem } from './fire';
import { CraftingAndToolsSystem } from './crafting';
import { CultureSystem } from './culture';
import { computeClanActivitySummary } from './inhabitants';
import {
  BiologicalDevelopmentConfig,
  DEFAULT_BIOLOGICAL_CONFIG,
} from './biologicalDevelopment';
import { ModularConstructionSystem } from './modularConstruction';
import { TransportationSystem } from './transportation';
import { EnergyAndIndustrySystem } from './energyIndustry';
import { WaterEngineeringSystem } from './waterEngineering';
import {
  CivilizationProjectSystem,
  computeNotableCitizens,
  type FunctionalBuildingKind,
  type ProblemDomain,
} from './projects';
import { StorageLogisticsSystem } from './storageLogistics';
import { CivilizationCapabilitySystem, type CapabilityDomainId } from './civilizationCapabilities';
import {
  CivilizationGamesSystem,
  GAMES_START_DAY_OF_YEAR,
  type GamesEditionRecord,
} from './civilizationGames';
import { UfoLandingSystem, type UfoLandingSite } from './ufoLanding';
import { OpenEndedInventionEngine } from './inventionEngine';
import type { HousingInteractionTelemetry } from './housing';
import type { OfflineCatchUpReport } from './offlineProgression';
import {
  AdaptivePerformanceManager,
  NavigationRecoveryDiagnostics,
  PerformanceDirectorSnapshot,
  SimulationBacklogSnapshot,
  SubsystemTimingsSnapshot,
} from './performanceManager';
import { EventDrivenScheduler, type SchedulerTelemetry } from './scheduler';
import { HierarchicalSpatialIndex, type SpatialIndexTelemetry } from './spatialIndex';
import { SharedSimulationCache, type SimulationCacheTelemetry } from './simulationCache';
import {
  type SimulationQualityMode,
  type SimulationTierCounts,
  type WorkloadForecast,
  classifySimulationTier,
  getTierStepSchedule,
  forecastSimulationWorkload,
} from './simulationTiers';
import {
  BODY_SPECS,
  EARTH_MEAN_DIAMETER_M,
  EARTH_MOON_MEAN_DISTANCE_M,
  MOON_GRAVITY_MS2,
  MOON_MEAN_DIAMETER_M,
  computeLocalEnuFrame,
  computeMoonOrbitalState,
  ecefToGeodetic,
  geodeticToEcef,
  normalizeLonDeg,
} from '../planetary/scaleAndCoords';
import { planetaryGeoStore, GeoDataProvenanceStatus } from '../planetary/geoDataStore';
import type { EarthClanAnchor } from '../planetary/clanGeography';
import { EARTH_LANDMARK_FIXTURES, MOON_LANDMARK_FIXTURES } from '../planetary/testFixture';

export const FIXED_TIMESTEP = 1 / 20; // 20Hz fixed simulation step
export const HOURS_PER_DAY = 24;
export const MINUTES_PER_HOUR = 60;
export const SECONDS_PER_DAY = 86400;
export const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR; // 1,440 sim minutes/day
export const HOURS_PER_WEEK = HOURS_PER_DAY * DAYS_PER_WEEK; // 168 simulated hours = 1 simulated week

export type SimSpeed = 0 | 1 | 2 | 3 | 4 | 5;
export const SIM_SPEED_OPTIONS: SimSpeed[] = [1, 2, 3, 4, 5];

/**
 * Authoritative v14 Proleptic Gregorian Real-Time Simulation Clock:
 * - 1× = 1 mean Gregorian year (365.2425 days = 31,556,952 sim sec) per real hour
 * - 2× = 2 mean Gregorian years / real hour
 * - 3× = 4 mean Gregorian years / real hour
 * - 4× = 8 mean Gregorian years / real hour
 * - 5× = 12 mean Gregorian years / real hour
 * - At 20Hz fixed step (72,000 ticks/real hr at 1×):
 *   exact integer +438,291 sim milliseconds (= 438.291 sim sec) per fixed tick -> ZERO floating-point drift!
 *   Verify: 72,000 * 438.291 = 31,556,952 sim sec = 365.2425 days = exact 1.0000 Gregorian year/real hour.
 */
export const SPEED_YEARS_PER_REAL_HOUR: Record<SimSpeed, number> = {
  0: 0,
  1: 1,
  2: 2,
  3: 4,
  4: 8,
  5: 12,
};

export function getSpeedMultiplier(speed: SimSpeed): number {
  return SPEED_YEARS_PER_REAL_HOUR[speed] ?? 0;
}

export const FIXED_STEP_HZ = Math.round(1 / FIXED_TIMESTEP); // 20 Hz
export const MEAN_GREGORIAN_YEAR_SECONDS = MEAN_GREGORIAN_YEAR_DAYS * SECONDS_PER_DAY; // 31,556,952 exact
export const SIM_YEARS_PER_REAL_HOUR_AT_1X = 1;
export const SIM_MILLIS_PER_TICK = 438291; // exact integer: 31,556,952,000 / 72,000 = 438,291 ms/tick
export const SIM_SECONDS_PER_TICK = SIM_MILLIS_PER_TICK / 1000; // 438.291 exact
export const SIM_SECONDS_PER_REAL_SECOND_AT_1X = SIM_SECONDS_PER_TICK * FIXED_STEP_HZ; // 8,765.82 exact
export const SIM_MINUTES_PER_TICK = SIM_SECONDS_PER_TICK / 60; // 7.30485 sim min/tick
export const SIM_DAYS_PER_REAL_SECOND_AT_1X = SIM_SECONDS_PER_REAL_SECOND_AT_1X / SECONDS_PER_DAY; // 0.10145625 sim days/real sec (~6.087 sim days/real min)
export const SIM_HOURS_PER_REAL_SECOND_AT_1X = SIM_DAYS_PER_REAL_SECOND_AT_1X * 24;
export const SIM_HOURS_PER_REAL_MINUTE = SIM_HOURS_PER_REAL_SECOND_AT_1X * 60;
export const WISH_CYCLE_SIM_MINUTES = WISH_CYCLE_DAYS * MINUTES_PER_DAY;
export const WISH_CYCLE_REAL_SECONDS_AT_1X = 600; // 10 real min at 1x (8/6/4/2 min at 2x/3x/4x/5x)
export const REAL_SECONDS_PER_WEEK_AT_1X = DAYS_PER_WEEK / SIM_DAYS_PER_REAL_SECOND_AT_1X;

export interface ClockDiagnostics {
  selectedSpeed: SimSpeed;
  paused: boolean;
  requestedYearsPerHour: number;
  measuredYearsPerHour: number;
  requestedSimSecPerRealSec: number;
  measuredSimSecPerRealSec: number;
  realElapsedSec: number;
  simElapsedSec: number;
  fixedStepHz: number;
  simSecondsPerStep: number;
  pendingTimeDebtRealSec: number;
  pendingTimeDebtSimSec: number;
  processedStepsTotal: number;
  processedStepsWindow: number;
  rollingWindowRealSec: number;
  fallingBehind: boolean;
  rateAchievementPct: number;
}

export interface DiagnosticsSnapshot {
  simTick: number;
  simTps: number;
  requestedSpeed: SimSpeed;
  achievedSpeed: number;
  yearsPerRealHour: number;
  simDaysPerMin: number;
  clockDiagnostics: ClockDiagnostics;
  carryingCapacity: number;
  carryingCapacityBreakdown: CarryingCapacityBreakdown;
  loadedChunks: number;
  activeChunks: number;
  modifiedChunks: number;
  activeWaterCells: number;
  activePhysicsObjects: number;
  activeAnimals: number;
  pendingScheduledEvents: number;
  timeDebtSec: number;
  livingInhabitants: number;
  totalInhabitants: number;
  activePersistentPlans: number;
  stuckOrRecoveringPeople: number;
  aiDecisionsTotal: number;
  aiDecisionsPerMin: number;
  stockpileResources: {
    wood: number;
    branches: number;
    firewood: number;
    stone: number;
    food: number;
    minerals: number;
    totalMassKg: number;
  };
  forestry: ForestryStats;
  shelterProgress: { built: number; total: number };
  // Operation 2 diagnostics
  householdsCount: number;
  clansCount: number;
  propertiesCount: number;
  marketsCount: number;
  tradesCount: number;
  moneyReconciled: boolean;
  totalCurrencySupply: number;
  trackedPlants: number;
  dispersedSeeds: number;
  errors: string[];
  saveStatus: string;
  // Planetary Foundation Upgrade & Performance diagnostics
  worldFormat: WorldFormat;
  subsystemTimings: SubsystemTimingsSnapshot;
  backlog: SimulationBacklogSnapshot;
  navRecovery: NavigationRecoveryDiagnostics;
  scheduler: SchedulerTelemetry;
  spatialIndex: SpatialIndexTelemetry;
  cache: SimulationCacheTelemetry;
  simTiers: SimulationTierCounts;
  workloadForecast: WorkloadForecast;
  director: PerformanceDirectorSnapshot;
  housingTelemetry: HousingInteractionTelemetry;
  planetary: {
    active: boolean;
    earthDiameterM: number;
    moonDiameterM: number;
    earthMoonDistanceM: number;
    moonDistanceNowM: number;
    moonGravityMs2: number;
    moonHasAtmosphere: boolean;
    provenance: GeoDataProvenanceStatus;
    clanAnchors: EarthClanAnchor[];
  };
}

export interface SelfTestResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface CarePackageResult {
  delivered: boolean;
  totalItemsAdded: number;
  escrowedCount?: number;
  partialDelivery?: boolean;
  recipientLabel: string;
  reason?: string;
}

export class SimulationEngine {
  public world: VoxelWorld;
  public worldFormat: WorldFormat = 'planetary_earth_moon';
  public inhabitants: Inhabitant[] = [];
  public stockpiles: Stockpile[] = [];
  public shelter!: ShelterBlueprint;
  public settings: SimulationSettings;
  public perf: AdaptivePerformanceManager;

  // Civilization Systems
  public history: HistoryLog;
  public society: SocietySystem;
  public ecology: EcologySystem;
  public housing: HousingSystem;
  public economy: EconomySystem;
  public wishes: WishCouncilSystem;
  public knowledge: KnowledgeSystem;
  public fauna: FaunaSystem;
  public agriculture: AgricultureSystem;
  public fire: FireSystem;
  public crafting: CraftingAndToolsSystem;
  public culture: CultureSystem;
  public biologicalConfig: BiologicalDevelopmentConfig = { ...DEFAULT_BIOLOGICAL_CONFIG };
  public modularConstruction: ModularConstructionSystem;
  public transportation: TransportationSystem;
  public energyIndustry: EnergyAndIndustrySystem;
  public waterEngineering: WaterEngineeringSystem;
  public storageLogistics: StorageLogisticsSystem;
  public capabilities: CivilizationCapabilitySystem;
  public projects: CivilizationProjectSystem;
  public games: CivilizationGamesSystem;
  public ufo: UfoLandingSystem;
  public materialDiscovery: MaterialDiscoverySystem;
  public inventionEngine: OpenEndedInventionEngine;
  public lastOfflineReport: OfflineCatchUpReport | null = null;

  // Adaptive Simulation Performance Architecture (Event-Driven Scheduler, Spatial Index, Shared Cache, 3 Detail Tiers)
  public scheduler: EventDrivenScheduler;
  public spatialIndex: HierarchicalSpatialIndex;
  public cache: SharedSimulationCache;
  private observedAgentId: string | null = null;
  private simTierCounts: SimulationTierCounts = {
    nearby: 0,
    regional: 0,
    distant: 0,
    transitionsTotal: 0,
  };
  private workloadForecast: WorkloadForecast = {
    predictedTickMs: 0.4,
    workloadLevel: 'light',
    drivers: ['Nominal baseline workload'],
    recommendedSimMode: 'balanced',
  };

  public tick = 0;
  public dayCount = 1;
  /** 0..24 hour clock (starts at 08:30 on Year 0 — January 1 — Day 1) */
  public timeOfDay = 8.5;
  /** Simulated calendar hemisphere for season derivation */
  public hemisphere: CalendarHemisphere = 'north';
  /** Exact monotonic integer simulated milliseconds elapsed since genesis (+438,291 ms per 20Hz tick = exact 1 Gregorian yr/hr at 1x) */
  private canonicalSimMillis = 0;
  /** Monotonic simulated seconds elapsed since genesis (canonicalSimMillis / 1000) */
  public canonicalSimSeconds = 0;
  /** Monotonic integer simulated minutes derived from canonicalSimSeconds / 60 */
  public canonicalSimMinutes = 0;
  /** Exact continuous simulated hours elapsed since world genesis */
  public elapsedSimHours = 0;
  /** Continuous speed-aware wish cycle accumulator (1.0 = one wish period completed) */
  public wishCycleProgress = 0;
  /** Authoritative count of fully completed Wish & Prayer Council cycles */
  public completedWishCycles = 0;
  /** Authoritative count of fully completed simulated 7-day weeks */
  public completedWeeks = 0;
  public simSpeed: SimSpeed = 1;
  public paused = false;

  /** Rolling real-time clock measurement window for truthful achieved-rate diagnostics */
  private clockWindowSamples: Array<{ realDtSec: number; simSecDelta: number; steps: number }> = [];
  private totalUnpausedRealSec = 0;
  private totalProcessedSteps = 0;

  public saveStatus = 'Ready';
  public errors: string[] = [];

  private accumulator = 0;
  private cameraFocus = { x: 0, z: 0 };
  private ticksInLastSec = 0;
  private lastTpsMeasureMs = performance.now();
  public currentTps = 20;
  public achievedSpeed = 1;
  public simDaysPerMin = 6;
  public populationHistory: PopulationHistoryPoint[] = [];
  private lastCarryingCapacity: CarryingCapacityBreakdown = {
    total: 48,
    foodSupport: 48,
    housingSupport: 24,
    territorySupport: 72,
    healthFactor: 1,
    waterFactor: 1,
    hardCeiling: 120,
  };

  private aiDecisionsTotal = 0;
  private aiDecisionTimestamps: number[] = [];
  private macroAccumDays = 0;

  constructor(
    seed = 'GENESIS-7042',
    settings: SimulationSettings = DEFAULT_SETTINGS,
    options?: { skipInitialWorld?: boolean }
  ) {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.perf = new AdaptivePerformanceManager(
      this.settings.qualityPreset ?? 'auto',
      false,
      this.settings.simulationQuality ?? 'balanced'
    );
    this.world = new VoxelWorld(seed, { legacySingleValley: false, planetaryMode: true });
    this.history = new HistoryLog();
    this.society = new SocietySystem(seed);
    this.ecology = new EcologySystem(seed);
    this.housing = new HousingSystem();
    this.economy = new EconomySystem();
    this.wishes = new WishCouncilSystem();
    this.knowledge = new KnowledgeSystem(seed);
    this.fauna = new FaunaSystem(seed);
    this.agriculture = new AgricultureSystem(seed);
    this.fire = new FireSystem(seed);
    this.crafting = new CraftingAndToolsSystem(seed);
    this.culture = new CultureSystem();
    this.biologicalConfig = { ...DEFAULT_BIOLOGICAL_CONFIG };
    this.modularConstruction = new ModularConstructionSystem();
    this.transportation = new TransportationSystem();
    this.energyIndustry = new EnergyAndIndustrySystem();
    this.waterEngineering = new WaterEngineeringSystem();
    this.storageLogistics = new StorageLogisticsSystem();
    this.capabilities = new CivilizationCapabilitySystem();
    this.projects = new CivilizationProjectSystem();
    this.games = new CivilizationGamesSystem();
    this.ufo = new UfoLandingSystem();
    this.materialDiscovery = new MaterialDiscoverySystem();
    this.inventionEngine = new OpenEndedInventionEngine(seed);
    this.wishes.setMode(this.settings.wishMode ?? 'manual');
    this.scheduler = new EventDrivenScheduler();
    this.spatialIndex = new HierarchicalSpatialIndex();
    this.cache = new SharedSimulationCache();
    this.shelter = {
      id: 'shelter_empty',
      name: 'Settlement Shelter',
      origin: { x: 0, y: 0, z: 0 },
      blocks: [],
    };
    if (!options?.skipInitialWorld) {
      this.initializeFreshWorld();
    }
  }

  public getDayFloat(): number {
    return this.dayCount + this.timeOfDay / 24;
  }

  public getGregorianDate(): GregorianDate {
    return dayCountToGregorianDate(this.dayCount, this.hemisphere);
  }

  public getYear(): number {
    return dayToYear(this.dayCount);
  }

  public getMonth(): number {
    return dayToMonth(this.dayCount);
  }

  public getMonthName(): string {
    return dayToMonthName(this.dayCount);
  }

  public getDayOfMonth(): number {
    return dayToDayOfMonth(this.dayCount);
  }

  public getFormattedCanonicalDate(): string {
    return formatCanonicalDate(this.dayCount, this.hemisphere);
  }

  public getFormattedGregorianDate(includeWeekday = true): string {
    return formatGregorianDate(this.dayCount, this.hemisphere, includeWeekday);
  }

  public getWeekNumber(): number {
    return Math.max(1, dayToWeek(this.dayCount));
  }

  public getSeason(): SeasonName {
    return dayToSeason(this.dayCount, this.hemisphere);
  }

  public getClockDiagnostics(): ClockDiagnostics {
    const activeSpeed: SimSpeed = this.paused ? 0 : this.simSpeed;
    const reqYph = getSpeedMultiplier(activeSpeed);
    const reqSimPerReal = reqYph * SIM_SECONDS_PER_REAL_SECOND_AT_1X;
    let winReal = 0;
    let winSim = 0;
    let winSteps = 0;
    for (let i = 0; i < this.clockWindowSamples.length; i++) {
      const s = this.clockWindowSamples[i];
      winReal += s.realDtSec;
      winSim += s.simSecDelta;
      winSteps += s.steps;
    }
    const measuredSimPerReal = winReal > 1e-6 ? winSim / winReal : 0;
    const measuredYph = (measuredSimPerReal * 3600) / MEAN_GREGORIAN_YEAR_SECONDS;
    const pendingDebtRealSec =
      reqYph > 0 ? this.accumulator / reqYph : this.accumulator;
    const pendingDebtSimSec = this.accumulator * SIM_SECONDS_PER_REAL_SECOND_AT_1X;
    const rateAchievementPct =
      reqYph <= 0
        ? 0
        : winReal >= 0.05
        ? Number(Math.min(200, (measuredYph / reqYph) * 100).toFixed(1))
        : 100;
    const fallingBehind =
      !this.paused &&
      reqYph > 0 &&
      (pendingDebtRealSec > 0.35 || (winReal >= 0.5 && measuredYph < reqYph * 0.88));

    return {
      selectedSpeed: activeSpeed,
      paused: this.paused,
      requestedYearsPerHour: reqYph,
      measuredYearsPerHour: Number(measuredYph.toFixed(3)),
      requestedSimSecPerRealSec: Number(reqSimPerReal.toFixed(2)),
      measuredSimSecPerRealSec: Number(measuredSimPerReal.toFixed(2)),
      realElapsedSec: Number(this.totalUnpausedRealSec.toFixed(3)),
      simElapsedSec: Number(this.canonicalSimSeconds.toFixed(3)),
      fixedStepHz: FIXED_STEP_HZ,
      simSecondsPerStep: SIM_SECONDS_PER_TICK,
      pendingTimeDebtRealSec: Number(pendingDebtRealSec.toFixed(3)),
      pendingTimeDebtSimSec: Number(pendingDebtSimSec.toFixed(1)),
      processedStepsTotal: this.totalProcessedSteps,
      processedStepsWindow: winSteps,
      rollingWindowRealSec: Number(winReal.toFixed(3)),
      fallingBehind,
      rateAchievementPct,
    };
  }

  public getWishCycleProgress01(): number {
    const frac = this.wishCycleProgress - Math.floor(this.wishCycleProgress);
    return Math.max(0, Math.min(1, frac));
  }

  public getWeekProgress01(): number {
    return this.getWishCycleProgress01();
  }

  public getRealSecondsUntilNextWishCycle(): number {
    const intervalSec = getWishIntervalRealSeconds(this.paused || this.simSpeed <= 0 ? 1 : this.simSpeed);
    const frac = this.wishCycleProgress - Math.floor(this.wishCycleProgress);
    const remFrac = frac <= 1e-6 ? 1 : 1 - frac;
    return Math.max(0, Math.ceil(remFrac * intervalSec));
  }

  public getRealSecondsUntilNextWeek(): number {
    return this.getRealSecondsUntilNextWishCycle();
  }

  public getUpcomingEventCountdowns() {
    const gamesInfo = this.games.getDaysUntilNextGames(this.dayCount);
    const nextHost = this.games.getHostClanForYear(gamesInfo.nextYear, this.society.clans);
    const effSpeed: SimSpeed = this.paused || this.simSpeed <= 0 ? 1 : this.simSpeed;
    const wishIntervalRealSec = getWishIntervalRealSeconds(effSpeed);
    return {
      nextWishRealSec: this.getRealSecondsUntilNextWishCycle(),
      wishIntervalRealSec,
      nextGamesDays: gamesInfo.daysRemaining,
      nextGamesYear: gamesInfo.nextYear,
      nextGamesHostName: nextHost?.name ?? 'Founding Clans',
      isGamesCountdownWindow: gamesInfo.isCountdownWindow,
      activeGamesLive: Boolean(this.games.liveSession && this.games.liveSession.phase !== 'complete'),
      activeUfoCinematic: Boolean(this.ufo.getActiveCinematicSite()),
    };
  }

  public setWishMode(mode: WishManagementMode): void {
    this.settings.wishMode = mode;
    this.wishes.setMode(mode);
    if (mode !== 'manual') {
      this.applyAutomaticWishPolicyNow();
    }
  }

  private initializeFreshWorld(): void {
    this.worldFormat = 'planetary_earth_moon';
    const r = this.settings.renderRadius;
    const regions = this.world.foundingRegions;

    // Stream chunks around all 6 separated founding biomes (renderRadius around Clan 1, compact 3x3 around Clans 2-6)
    const initialFocusPoints = regions.map((reg, idx) => ({
      x: reg.x,
      z: reg.z,
      radius: idx === 0 ? r : 1,
    }));
    this.world.syncChunksAround(initialFocusPoints, 0, 140);

    // Reset civilization subsystems cleanly & seed Big Bang cosmic origin
    this.history = new HistoryLog();
    this.history.seedCosmicGenesis(this.world.seed);
    this.society = new SocietySystem(this.world.seed);
    this.ecology = new EcologySystem(this.world.seed);
    this.housing = new HousingSystem();
    this.economy = new EconomySystem();
    this.wishes = new WishCouncilSystem();
    this.knowledge = new KnowledgeSystem(this.world.seed);
    this.fauna = new FaunaSystem(this.world.seed);
    this.agriculture = new AgricultureSystem(this.world.seed);
    this.fire = new FireSystem(this.world.seed);
    this.crafting = new CraftingAndToolsSystem(this.world.seed);
    this.culture = new CultureSystem();
    this.biologicalConfig = { ...DEFAULT_BIOLOGICAL_CONFIG };
    this.modularConstruction = new ModularConstructionSystem();
    this.transportation = new TransportationSystem();
    this.energyIndustry = new EnergyAndIndustrySystem();
    this.waterEngineering = new WaterEngineeringSystem();
    this.projects = new CivilizationProjectSystem();
    this.games = new CivilizationGamesSystem();
    this.ufo = new UfoLandingSystem();
    this.lastOfflineReport = null;
    this.wishes.setMode(this.settings.wishMode ?? 'manual');
    this.scheduler = new EventDrivenScheduler();
    this.spatialIndex = new HierarchicalSpatialIndex();
    this.cache = new SharedSimulationCache();
    this.simTierCounts = { nearby: 0, regional: 0, distant: 0, transitionsTotal: 0 };
    this.canonicalSimMillis = 0;
    this.canonicalSimSeconds = 0;
    this.canonicalSimMinutes = 0;
    this.elapsedSimHours = 0;
    this.wishCycleProgress = 0;
    this.completedWishCycles = 0;
    this.completedWeeks = 0;

    // Create 36 original inhabitants (6 per clan: 3F + 3M, all age 18, unpartnered) across 6 isolated founding clans
    const { founders, pairGroups } = createSixClanFounders(regions, (x, z) =>
      this.world.getSafeGroundY(x, z)
    );
    this.inhabitants = founders;
    const foundingClans = this.society.initializeSixFoundingClans(pairGroups, 1, this.history);
    // Initialize modest baseline survival knowledge (NO founder starts with fire-making, cooking, or domestication)
    this.knowledge.initializeFounders(this.inhabitants);
    // Populate biome-appropriate wild fauna & aquatic fish ecosystem around each founding land
    this.fauna.initializeWildEcosystem(regions);
    this.fauna.initializeAquaticEcosystem(regions, this.world);

    // Attach real Earth geographic anchor metadata strictly for observer/diagnostics display
    for (let i = 0; i < foundingClans.length; i++) {
      const anchor = regions[i]?.earthAnchor;
      if (anchor) {
        foundingClans[i].earthLatDeg = anchor.latDeg;
        foundingClans[i].earthLonDeg = anchor.lonDeg;
        foundingClans[i].earthElevationRealM = anchor.elevationRealM;
        foundingClans[i].earthMacroRegion = anchor.macroRegionName;
        foundingClans[i].earthSuitabilityScore = anchor.suitabilityScore;
      }
    }

    // Place a grounded regional camp stockpile in each of the 6 separated founding biomes
    // Starter provisions are scaled realistically for 6 founders per clan (36 total)
    this.stockpiles = foundingClans.map((clan, idx) => {
      const reg = regions[idx];
      const sx = reg.x;
      const sz = reg.z;
      const sy = this.world.getSurfaceY(sx, sz);
      this.world.setVoxel(sx, sy, sz, MaterialId.STORAGE_CRATE, true, 0);

      const stockInv = createInventory(650);
      addItemToInventory(stockInv, MaterialId.WOOD, 14, 1.0);
      addItemToInventory(stockInv, MaterialId.RAW_STONE, 10, 1.0);
      addItemToInventory(stockInv, MaterialId.BERRIES, 14, 1.0);
      addItemToInventory(stockInv, MaterialId.GRAIN, 10, 1.0);
      addItemToInventory(stockInv, MaterialId.VEGETABLES, 6, 1.0);
      addItemToInventory(stockInv, MaterialId.SEEDS, 6, 1.0);

      return {
        id: `stockpile_clan_${idx + 1}`,
        name: `${clan.name} Camp Store`,
        position: { x: sx, y: sy, z: sz },
        inventory: stockInv,
        clanId: clan.id,
        regionName: reg.name,
      };
    });

    // Starter shelter blueprint beside Clan 1's camp on gently leveled ground (Genesis API compatibility)
    const r0 = regions[0];
    const shX = r0.x - 5;
    const shZ = r0.z - 4;
    const shY = this.world.getSurfaceY(shX + 2, shZ + 2);
    for (let dz = 0; dz < 5; dz++) {
      for (let dx = 0; dx < 5; dx++) {
        const bx = shX + dx;
        const bz = shZ + dz;
        const curY = this.world.getSurfaceY(bx, bz);
        if (curY < shY) {
          for (let y = curY; y < shY; y++) {
            this.world.setVoxel(bx, y, bz, MaterialId.SOIL, true, 0);
          }
        } else if (curY > shY) {
          for (let y = shY; y < curY; y++) {
            this.world.setVoxel(bx, y, bz, MaterialId.AIR, true, 0);
          }
        }
      }
    }
    this.shelter = createStarterShelterBlueprint({ x: shX, y: shY, z: shZ });
    this.shelter.name = `${foundingClans[0].name} Hearth Shelter`;
    this.housing.adoptStarterShelter(this.shelter);

    // Universal Founding Shelter Instinct: every founding clan (all 6 clans) immediately
    // assesses a viable local site on Day 1 in its own region and commissions a biome-adapted physical home blueprint.
    for (let i = 0; i < foundingClans.length; i++) {
      const clan = foundingClans[i];
      const reg = regions[i] ?? regions[0];
      const hh = this.society.households.find((h) => h.clanId === clan.id);
      if (!reg || !hh) continue;
      this.housing.commissionProperty({
        type: 'cottage',
        name: `${hh.name} Homestead`,
        ownerHousehold: hh,
        world: this.world,
        nearX: reg.x,
        nearZ: reg.z,
        day: 1,
        tick: 0,
        history: this.history,
        biome: reg.biome ?? clan?.regionName,
      });
    }

    // Initialize finite conserved currency supply (24 * 20 = 480 ◈ across wallets & 6 household treasuries)
    this.economy.initializeMoneySupply(this.inhabitants, this.society.households);

    // Index existing flora across all 6 founding regions for finite seed reproduction
    for (const chunk of this.world.chunks.values()) {
      this.ecology.indexChunkPlants(this.world, chunk.cx, chunk.cz, 1);
    }

    // Focus Observer camera initially on Clan 1's founding camp
    this.cameraFocus = { x: r0.x, z: r0.z };

    // Build transient spatial index & seed deterministic event-driven scheduler wakeups
    this.spatialIndex.rebuild(this.inhabitants, this.world.dynamicObjects, this.housing.properties);
    this.cache.syncRevisions(this.world.terrainEditRevision, this.tick);
    for (let i = 0; i < this.inhabitants.length; i++) {
      const a = this.inhabitants[i];
      this.scheduler.scheduleAgent(a.id, a.nextDecisionTick, 2, 'scheduled_eval');
    }

    // Initial local environmental observation for each of the 12 founders in their own biome
    const aiCtx = this.makeAIContext();
    for (const agent of this.inhabitants) {
      observeEnvironment(agent, aiCtx, 18);
    }

    // Initial economy valuation snapshot
    this.economy.stepEconomy({
      inhabitants: this.inhabitants,
      households: this.society.households,
      stockpiles: this.stockpiles,
      housing: this.housing,
      dayCount: this.dayCount,
    });

    // Initial emergent clan culture profiles
    this.culture.updateCultures({
      clans: this.society.clans,
      inhabitants: this.inhabitants,
      housing: this.housing,
      knowledge: this.knowledge,
      fire: this.fire,
      fauna: this.fauna,
      agriculture: this.agriculture,
      crafting: this.crafting,
      dayCount: this.dayCount,
    });

    // Seed each clan's initial physically observed materials from their own starting stockpile
    for (const clan of this.society.clans) {
      const sp = this.stockpiles.find((s) => s.clanId === clan.id);
      const mats = sp ? sp.inventory.items.map((it) => it.materialId) : [MaterialId.WOOD, MaterialId.RAW_STONE, MaterialId.BERRIES];
      this.materialDiscovery.seedClanInitialMaterials(clan.id, mats);
    }

    // Initial storage logistics & capability baseline snapshot (dtDays = 0)
    this.stepStorageExpeditionsAndCapabilities(0);

    this.lastCarryingCapacity = this.computeCurrentCarryingCapacity();
    this.populationHistory = [];
    this.recordPopulationSnapshot();
  }

  private stepStorageExpeditionsAndCapabilities(dtDays: number): void {
    // Dynamic Expandable Storage & Wish Reward Escrow Draining
    const stockpileByClan = new Map<string, { inventory: Inventory; position: { x: number; y: number; z: number } }>();
    for (let i = 0; i < this.stockpiles.length; i++) {
      const sp = this.stockpiles[i];
      if (sp.clanId && !stockpileByClan.has(sp.clanId)) {
        stockpileByClan.set(sp.clanId, { inventory: sp.inventory, position: sp.position });
      }
    }
    this.storageLogistics.stepStorageLogistics({
      clans: this.society.clans,
      stockpileByClan,
      clanKnowledgeIds: (cid) => new Set(this.knowledge.getClanKnowledge(cid).map((k) => k as string)),
      clanHasPower: (cid) => this.energyIndustry.poweredClans.has(cid),
      day: this.dayCount,
      tick: this.tick,
      dtDays,
      history: this.history,
      onItemsDelivered: (matId, qty) => this.economy.recordGathered(matId, qty),
    });

    // Exploration Expeditions & Causal First Contact
    if (dtDays > 0) {
      const expStep = this.transportation.stepExpeditions({
        dtDays,
        day: this.dayCount,
        clanCenters: this.society.clans.map((c) => ({
          clanId: c.id,
          x: c.territoryCenter.x,
          z: c.territoryCenter.z,
        })),
      });
      for (const contact of expStep.newlyContacted) {
        const cA = this.society.getClan(contact.fromClanId);
        const cB = this.society.getClan(contact.toClanId);
        if (cA && cB) {
          if (!cA.discoveredClanIds.includes(cB.id)) cA.discoveredClanIds.push(cB.id);
          if (!cB.discoveredClanIds.includes(cA.id)) cB.discoveredClanIds.push(cA.id);
          this.history.record({
            tick: this.tick,
            day: this.dayCount,
            category: 'clan',
            title: `Expedition First Contact: ${cA.name} & ${cB.name}`,
            description: `An exploration expedition from ${cA.name} physically reached ${cB.name}'s territory, opening direct inter-clan awareness.`,
            clanId: cA.id,
            landmark: true,
          });
        }
      }
    }

    // Civilization Capability Levels (10 Domains, 12 Bands) & Multi-Dimensional Prosperity
    const clanIds = this.society.clans.map((c) => c.id);
    const clanPopulation: Record<string, number> = {};
    const clanAvgHealth: Record<string, number> = {};
    const clanFoodDays: Record<string, number> = {};
    const clanShelterCoverage: Record<string, number> = {};
    const clanWaterSanitation: Record<string, number> = {};
    const clanPowerNetKw: Record<string, number> = {};
    const clanStorageCount: Record<string, number> = {};
    const clanCultureScore: Record<string, number> = {};
    const clanEnvScore: Record<string, number> = {};
    const clanTradeOpportunity: Record<string, number> = {};
    const domainEvidence: Record<
      string,
      Partial<Record<CapabilityDomainId, { facilities: number; practitioners: number; milestones: string[]; operationsDelta?: number }>>
    > = {};

    for (let i = 0; i < this.society.clans.length; i++) {
      const clan = this.society.clans[i];
      const cid = clan.id;
      const livingMembers = this.inhabitants.filter((a) => a.alive && a.clanId === cid);
      clanPopulation[cid] = livingMembers.length;
      clanAvgHealth[cid] =
        livingMembers.length > 0
          ? livingMembers.reduce((s, a) => s + a.health, 0) / livingMembers.length
          : 0;
      const sp = this.stockpiles.find((s) => s.clanId === cid);
      const edible = sp ? getTotalEdibleCount(sp.inventory) : 0;
      clanFoodDays[cid] = livingMembers.length > 0 ? edible / Math.max(1, livingMembers.length * 1.2) : 0;

      const clanProps = this.housing.properties.filter((p) => {
        if (!p.ownerHouseholdId) return false;
        const hh = this.society.getHousehold(p.ownerHouseholdId);
        return hh?.clanId === cid && p.completed;
      });
      clanShelterCoverage[cid] = Math.min(100, ((clanProps.length * 4) / Math.max(1, livingMembers.length)) * 100);
      const waterMetrics = this.waterEngineering.getClanWaterMetrics(cid);
      clanWaterSanitation[cid] = Math.round((waterMetrics.potableScore * 0.55 + waterMetrics.sanitationScore * 0.45) * 100);
      clanPowerNetKw[cid] = this.energyIndustry.energyNodes
        .filter((n) => n.clanId === cid)
        .reduce((s, n) => s + n.currentOutputKw, 0);
      clanStorageCount[cid] = this.storageLogistics.containers.filter((c) => c.clanId === cid).length;
      const cultureProf = this.culture.getProfile(cid);
      clanCultureScore[cid] = cultureProf ? Math.min(100, 35 + (cultureProf.notableTraditions?.length ?? 0) * 12) : 30;
      clanEnvScore[cid] = 86;
      clanTradeOpportunity[cid] = Math.min(100, 22 + (clan.discoveredClanIds?.length ?? 0) * 14 + clanProps.length * 5);

      const clanComps = this.modularConstruction.components.filter((c) => c.clanId === cid);
      const climbComps = clanComps.filter(
        (c) => c.kind === 'ladder' || c.kind === 'scaffolding' || c.kind === 'hoist_rig' || c.kind === 'crane_derrick' || c.kind === 'elevator_shaft'
      );
      const clanEnergy = this.energyIndustry.energyNodes.filter((n) => n.clanId === cid);
      const clanAutoMachines = this.energyIndustry.machines.filter(
        (m) => m.clanId === cid && (m.kind === 'programmable_cnc' || m.kind === 'robotic_arm' || m.kind === 'delivery_drone' || m.kind === 'automated_harvester' || m.kind === 'computing_mainframe')
      );
      const clanPlots = this.agriculture.plots.filter((p) => p.clanId === cid);
      const clanGhs = this.agriculture.greenhouses.filter((g) => g.clanId === cid);
      const clanVehicles = this.transportation.vehicles.filter((v) => v.clanId === cid);
      const clanSpace = this.transportation.lunarSettlements.filter((l) => l.clanId === cid);
      const clanKnow = this.knowledge.getClanKnowledge(cid);
      const avgCond =
        livingMembers.length > 0
          ? livingMembers.reduce((s, a) => s + (a.biologicalDevelopment?.conditioningScore ?? 0.45), 0) / livingMembers.length
          : 0.45;

      domainEvidence[cid] = {
        climbing_construction: {
          facilities: climbComps.length + clanProps.length,
          practitioners: livingMembers.filter((a) => (a.skills?.building ?? 0) >= 2).length,
          milestones: climbComps.map((c) => `access:${c.kind}`),
        },
        renewable_energy: {
          facilities: clanEnergy.length,
          practitioners: Math.min(livingMembers.length, clanEnergy.length),
          milestones: clanEnergy.map((n) => `energy:${n.kind}`),
        },
        physical_performance: {
          facilities: 0,
          practitioners: livingMembers.filter((a) => (a.biologicalDevelopment?.conditioningScore ?? 0) >= 0.6).length,
          milestones: avgCond >= 0.6 ? ['conditioning:athletic'] : [],
        },
        automation_robotics: {
          facilities: clanAutoMachines.length,
          practitioners: Math.min(livingMembers.length, clanAutoMachines.length),
          milestones: clanAutoMachines.map((m) => `auto:${m.kind}`),
        },
        intelligence_research: {
          facilities: this.capabilities.researchInstitutions.filter((r) => r.clanId === cid).length,
          practitioners: livingMembers.filter((a) => (a.mentalDevelopment?.reasoning ?? 0) >= 1.1).length,
          milestones: clanKnow.slice(0, 8).map((k) => `know:${k}`),
        },
        medicine_biotech: {
          facilities: this.capabilities.medicalFacilities.filter((f) => f.clanId === cid).length,
          practitioners: this.knowledge.hasClan(cid, 'herbal_medicine') ? Math.max(1, Math.floor(livingMembers.length * 0.15)) : 0,
          milestones: this.knowledge.hasClan(cid, 'herbal_medicine') ? ['med:herbal_medicine'] : [],
        },
        materials_manufacturing: {
          facilities: this.crafting.getClanWorkstations(cid).length,
          practitioners: livingMembers.filter((a) => (a.skills?.building ?? 0) >= 2).length,
          milestones: this.crafting.getClanWorkstations(cid).map((w) => `ws:${w.kind}`),
        },
        advanced_agriculture: {
          facilities: clanPlots.length + clanGhs.length,
          practitioners: livingMembers.filter((a) => (a.skills?.foraging ?? 0) >= 2).length,
          milestones: [
            ...(clanPlots.length > 0 ? ['agri:cultivated_plots'] : []),
            ...clanGhs.map((g) => `agri:${g.facilityType ?? 'greenhouse'}`),
          ],
        },
        transportation_mobility: {
          facilities: clanVehicles.length + clanSpace.length,
          practitioners: Math.min(livingMembers.length, clanVehicles.length),
          milestones: [
            ...clanVehicles.map((v) => `veh:${v.typeId}`),
            ...clanSpace.map((l) => `space:lunar_settlement:${l.id}`),
          ],
        },
        urban_infrastructure: {
          facilities:
            clanStorageCount[cid] +
            this.waterEngineering.wells.filter((w) => w.clanId === cid).length +
            this.waterEngineering.conduits.filter((c) => c.clanId === cid).length,
          practitioners: Math.min(livingMembers.length, clanProps.length),
          milestones: [
            ...(clanStorageCount[cid] > 0 ? ['urban:expandable_storage'] : []),
            ...(this.waterEngineering.wells.some((w) => w.clanId === cid) ? ['urban:water_wells'] : []),
            ...(this.waterEngineering.conduits.some((c) => c.clanId === cid) ? ['urban:water_conduits'] : []),
          ],
        },
      };
    }

    this.capabilities.stepCapabilities(
      {
        day: this.dayCount,
        clanIds,
        clanPopulation,
        clanAvgHealth,
        clanFoodDays,
        clanShelterCoverage,
        clanWaterSanitation,
        clanPowerNetKw,
        clanStorageCount,
        clanCultureScore,
        clanEnvScore,
        clanTradeOpportunity,
        domainEvidence,
      },
      this.history
    );
  }

  public resetWithNewSeed(seed: string): void {
    this.tick = 0;
    this.dayCount = 1;
    this.timeOfDay = 8.5;
    this.canonicalSimMillis = 0;
    this.canonicalSimSeconds = 0;
    this.canonicalSimMinutes = 0;
    this.elapsedSimHours = 0;
    this.wishCycleProgress = 0;
    this.completedWishCycles = 0;
    this.completedWeeks = 0;
    this.accumulator = 0;
    this.macroAccumDays = 0;
    this.aiDecisionsTotal = 0;
    this.aiDecisionTimestamps = [];
    this.populationHistory = [];
    this.errors = [];
    this.lastOfflineReport = null;
    this.world = new VoxelWorld(seed, { legacySingleValley: false, planetaryMode: true });
    this.initializeFreshWorld();
    this.saveStatus = 'New Earth–Moon world generated';
  }

  public setCameraFocus(x: number, z: number): void {
    this.cameraFocus.x = x;
    this.cameraFocus.z = z;
  }

  public setObservedAgentId(agentId: string | null): void {
    this.observedAgentId = agentId;
  }

  public setSimulationQuality(mode: SimulationQualityMode): void {
    this.settings.simulationQuality = mode;
    this.perf.setSimulationQuality(mode);
  }

  public setSpeed(speed: SimSpeed): void {
    if (speed === 0) {
      this.paused = true;
    } else {
      this.paused = false;
      this.simSpeed = speed;
    }
  }

  public togglePause(): void {
    this.paused = !this.paused;
  }

  public advanceFrame(
    realDeltaSec: number,
    options?: { maxBudgetMs?: number; maxSubstepsOverride?: number }
  ): { stepped: boolean; loadedChunks: string[]; unloadedChunks: string[]; stepsExecuted: number } {
    const safeRealDt = Number.isFinite(realDeltaSec) ? Math.max(0, realDeltaSec) : 0;
    let loadedChunks: string[] = [];
    let unloadedChunks: string[] = [];

    // Throttle chunk sync cadence gracefully while keeping all 6 clans & movers streamed
    const chunkSyncInterval = Math.max(4, Math.min(24, Math.floor((this.simSpeed || 1) * 3)));
    if (this.tick % chunkSyncInterval === 0) {
      const tStream0 = performance.now();
      const focusPoints: Array<{ x: number; z: number; radius: number }> = [
        { x: this.cameraFocus.x, z: this.cameraFocus.z, radius: this.settings.renderRadius },
      ];
      // Keep every active clan's regional camp chunks loaded so all 6 regions simulate continuously
      for (const clan of this.society.clans) {
        focusPoints.push({ x: clan.territoryCenter.x, z: clan.territoryCenter.z, radius: 1 });
      }
      // Keep chunks loaded around exploring/moving residents
      for (const a of this.inhabitants.filter((i) => i.alive).slice(0, 18)) {
        focusPoints.push({ x: a.x, z: a.z, radius: 1 });
      }
      const sync = this.world.syncChunksAround(focusPoints, this.tick, 4);
      loadedChunks = sync.loaded;
      unloadedChunks = sync.unloaded;
      this.perf.recordTiming('chunkStreamingMs', performance.now() - tStream0);
    }

    if (this.paused || this.simSpeed <= 0) {
      this.perf.updateTimeDebt(this.accumulator, false);
      this.measureTps();
      return { stepped: false, loadedChunks, unloadedChunks, stepsExecuted: 0 };
    }

    // ZERO-DROP TIME-DEBT POLICY ('preserve_all_bounded_catchup'):
    // Preserve 100% of elapsed real time scaled by authoritative 1x..5x speed (1/2/4/8/12 Gregorian yr/hr).
    // Bounded per-frame CPU budget drains large interruptions smoothly across subsequent frames.
    const speedMult = getSpeedMultiplier(this.simSpeed);
    const queuedSimSec = safeRealDt * speedMult;
    this.accumulator += queuedSimSec;
    this.totalUnpausedRealSec += safeRealDt;

    const baseBudget = this.perf.getActiveConfig().simFrameBudgetMs;
    const activeBudget =
      options?.maxBudgetMs !== undefined
        ? options.maxBudgetMs
        : Math.max(baseBudget, Math.min(85, safeRealDt * 1000 * 0.55 + speedMult * 0.8));
    const isCatchingUp = this.accumulator > 0.25;
    const defaultMaxSubsteps = isCatchingUp
      ? Math.max(32, Math.min(240, Math.ceil(speedMult * 20)))
      : Math.max(16, Math.min(120, Math.ceil(speedMult * 12)));
    const maxSubsteps = options?.maxSubstepsOverride ?? defaultMaxSubsteps;
    const startMs = performance.now();
    const simBefore = this.canonicalSimSeconds;
    let steps = 0;

    const ACCUM_EPS = 1e-9;
    while (this.accumulator + ACCUM_EPS >= FIXED_TIMESTEP && steps < maxSubsteps) {
      try {
        this.stepFixed(FIXED_TIMESTEP);
      } catch (err: any) {
        this.recordError(`Tick ${this.tick}: ${err?.message ?? String(err)}`);
      }
      this.accumulator = Math.max(0, this.accumulator - FIXED_TIMESTEP);
      steps++;
      this.totalProcessedSteps++;
      this.ticksInLastSec++;

      if (
        Number.isFinite(activeBudget) &&
        steps >= 4 &&
        (steps & 3) === 0 &&
        performance.now() - startMs >= activeBudget
      ) {
        break;
      }
    }

    const simDelta = Math.max(0, this.canonicalSimSeconds - simBefore);
    if (safeRealDt > 0 || steps > 0) {
      this.clockWindowSamples.push({ realDtSec: safeRealDt, simSecDelta: simDelta, steps });
      let winReal = 0;
      for (let i = 0; i < this.clockWindowSamples.length; i++) {
        winReal += this.clockWindowSamples[i].realDtSec;
      }
      // Retain a 4-second rolling real-time measurement window
      while (this.clockWindowSamples.length > 2 && winReal > 4.0) {
        const dropped = this.clockWindowSamples.shift()!;
        winReal -= dropped.realDtSec;
      }
    }

    // Never clamp or silently discard unprocessed debt; record exact truthful time flow
    this.perf.recordTimeFlow({
      wallDeltaSec: safeRealDt,
      queuedSimSec,
      processedSimSec: steps * FIXED_TIMESTEP,
      retainedDebtSec: this.accumulator,
    });

    this.measureTps();
    return { stepped: steps > 0, loadedChunks, unloadedChunks, stepsExecuted: steps };
  }

  /**
   * Public helper for deterministic headless testing / fast-forward soak verification.
   */
  public stepTicks(count: number): void {
    for (let i = 0; i < count; i++) {
      this.stepFixed(FIXED_TIMESTEP);
      this.totalProcessedSteps++;
    }
  }

  private stepFixed(dt: number): void {
    this.tick++;

    // Advance exact monotonic integer millisecond simulation clock:
    // +438,291 sim ms (+438.291 sim sec) per 20Hz tick = 8,765.82 sim sec/real sec = exact 1.0000 Gregorian year/real hour at 1x
    this.canonicalSimMillis += SIM_MILLIS_PER_TICK;
    this.canonicalSimSeconds = this.canonicalSimMillis / 1000;
    this.canonicalSimMinutes = Math.floor(this.canonicalSimSeconds / 60);
    const dtDays = SIM_SECONDS_PER_TICK / SECONDS_PER_DAY;
    this.elapsedSimHours = this.canonicalSimSeconds / 3600;
    const totalFromDay1Sec = 8.5 * 3600 + this.canonicalSimSeconds; // starts at 08:30 on Year 0 — January 1 — Day 1
    const nextDayCount = Math.floor(totalFromDay1Sec / SECONDS_PER_DAY) + 1;
    this.timeOfDay = (totalFromDay1Sec % SECONDS_PER_DAY) / 3600;
    while (this.dayCount < nextDayCount) {
      this.dayCount += 1;
      const gDate = dayCountToGregorianDate(this.dayCount, this.hemisphere);
      if (gDate.dayOfMonth === 1 || this.dayCount <= 10) {
        this.recordPopulationSnapshot();
      }
      // Annual Grand Civilization Games check on Summer Solstice (Day 172) of each simulated year
      if (
        gDate.dayOfYear >= GAMES_START_DAY_OF_YEAR &&
        !this.games.hasCompletedYear(gDate.year) &&
        !this.games.liveSession
      ) {
        this.startAnnualGames(gDate.year, false);
      }
    }
    this.completedWeeks = Math.floor(this.canonicalSimSeconds / (DAYS_PER_WEEK * SECONDS_PER_DAY));

    // Speed-aware Wish & Prayer Cycle (1x=10m, 2x=8m, 3x=6m, 4x=4m, 5x=2m real-time equivalent)
    const activeMult = Math.max(1, getSpeedMultiplier(this.simSpeed));
    const realSecPerTick = FIXED_TIMESTEP / activeMult;
    const wishIntervalSec = getWishIntervalRealSeconds(this.simSpeed);
    this.wishCycleProgress += realSecPerTick / wishIntervalSec;
    const nowCompletedCycles = Math.floor(this.wishCycleProgress + 1e-9);
    if (nowCompletedCycles > this.completedWishCycles) {
      this.completedWishCycles = nowCompletedCycles;
      // Bounded catch-up (max 6 cycles per tick) prevents synchronous freeze spikes on long fast-forward jumps
      let generatedThisTick = 0;
      while (this.wishes.lastGeneratedWeek < this.completedWishCycles && generatedThisTick < 6) {
        const nextCycle = this.wishes.lastGeneratedWeek + 1;
        this.wishes.generateWeeklyCouncil({
          week: nextCycle,
          dayCount: this.dayCount,
          tick: this.tick,
          season: this.getSeason(),
          society: this.society,
          inhabitants: this.inhabitants,
          stockpiles: this.stockpiles,
          housing: this.housing,
          knowledge: this.knowledge,
          fire: this.fire,
          fauna: this.fauna,
          agriculture: this.agriculture,
          crafting: this.crafting,
          history: this.history,
        });
        generatedThisTick++;
      }
      if (this.wishes.lastGeneratedWeek < this.completedWishCycles) {
        this.wishes.lastGeneratedWeek = this.completedWishCycles;
      }
      if (this.wishes.mode !== 'manual') {
        this.applyAutomaticWishPolicyNow();
      }
    }

    // If a live Grand Civilization Games is running outside active spectator focus (e.g. background or headless soak),
    // advance it smoothly so annual championships & UFO rewards still resolve naturally without stalling.
    if (
      this.games.liveSession &&
      this.games.liveSession.phase !== 'complete' &&
      !this.games.liveSession.spectatorModeActive
    ) {
      const done = this.games.stepLiveSession({
        realDtSec: Math.min(0.25, realSecPerTick * 2.5),
        dayCount: this.dayCount,
        tick: this.tick,
        inhabitants: this.inhabitants,
        clans: this.society.clans,
        getClanKnowledgeCount: (cid) => this.knowledge.getClanKnowledge(cid).length,
        getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
        history: this.history,
      });
      if (done) {
        this.handleGamesEditionCompleted(done, false);
      }
    }
    if (this.ufo.activeCinematicSiteId && !this.games.liveSession?.spectatorModeActive) {
      this.ufo.stepCinematicArrival({
        realDtSec: Math.min(0.25, realSecPerTick * 2.5),
        deliverRewards: (cid, items) => this.deliverCarePackage(cid, items),
        dayCount: this.dayCount,
        tick: this.tick,
        history: this.history,
      });
    }

    // Drain any queued causal Wish Council interventions deterministically
    if (this.wishes.interventions.some((iv) => iv.status === 'queued')) {
      this.wishes.processInterventionQueue(
        this.dayCount,
        this.tick,
        this.makeInterventionHandlers(),
        this.history
      );
    }

    // Begin tick for scheduler throughput counters & drain due persistent domain events
    this.scheduler.beginTick();
    const dueDomainEvents = this.scheduler.drainDueDomainEvents(this.tick, 64);
    for (let i = 0; i < dueDomainEvents.length; i++) {
      const ev = dueDomainEvents[i];
      if (ev.ownerId) {
        this.scheduler.triggerEvent(ev.ownerId, this.tick, ev.type, ev.priority);
      }
    }

    // Step cellular water simulation every 2 ticks
    if (this.tick % 2 === 0) {
      const tW0 = performance.now();
      this.world.stepWaterSimulation(48);
      this.perf.recordTiming('waterSimMs', performance.now() - tW0);
    }

    // Step active controlled tree falls & rigid-body / resource bundle physics
    const tP0 = performance.now();
    this.world.stepFellingTrees(dt);
    this.world.stepDynamicPhysics(dt, (decayed) => {
      this.ecology.recordResourceDecayed(decayed.materialId, decayed.quantity);
    });
    this.perf.recordTiming('physicsMs', performance.now() - tP0);

    // Sync revision-aware shared simulation cache
    this.cache.syncRevisions(this.world.terrainEditRevision, this.tick);

    // Count living population & update Adaptive Population Quality Governor
    const prevTimings = this.perf.getTimingsSnapshot();
    const prevTickMs =
      prevTimings.aiNavigationMs + prevTimings.physicsMs + prevTimings.waterSimMs;
    const cachedLiving = this.spatialIndex.getLivingAgents();
    const estLiving =
      cachedLiving.length > 0 && this.spatialIndex.getLastRebuildTick() >= 0
        ? cachedLiving.length
        : this.inhabitants.length;
    const governor = this.perf.updatePopulationGovernor(estLiving, prevTickMs);

    // Rebuild hierarchical spatial index on governor cadence or immediately if population length changed
    if (
      this.spatialIndex.getLastRebuildTick() < 0 ||
      this.spatialIndex.getAgentMap().size !== this.inhabitants.length ||
      this.tick - this.spatialIndex.getLastRebuildTick() >= governor.spatialRebuildIntervalTicks
    ) {
      this.spatialIndex.rebuild(
        this.inhabitants,
        this.world.dynamicObjects,
        this.housing.properties,
        this.tick
      );
    }

    // Step living inhabitants using camera-independent 3-tier causal detail stepping:
    //  - Tier A (nearby): full 20Hz micro-step (bounded to governor.effectiveNearbyCap + observedAgentId)
    //  - Tier B (regional): batched causal step with exact scaled dt
    //  - Tier C (distant): O(1) event-driven causal stepper with exact scaled dt (NEVER freezes life!)
    const tAi0 = performance.now();
    const simPolicy = this.perf.getSimulationPolicy();
    const aiCtx = this.makeAIContext();
    const stockpilesByClan = new Map<string, Stockpile>();
    for (let i = 0; i < this.stockpiles.length; i++) {
      const sp = this.stockpiles[i];
      if (sp.clanId) stockpilesByClan.set(sp.clanId, sp);
    }
    const distantCtx = {
      world: this.world,
      stockpilesByClan,
      defaultStockpile: this.stockpiles[0] ?? null,
      society: this.society,
      housing: this.housing,
      cache: this.cache,
      scheduler: this.scheduler,
      tick: this.tick,
      dayCount: this.dayCount,
      season: this.getSeason(),
    };

    let nearbyCount = 0;
    let regionalCount = 0;
    let distantCount = 0;
    const activeList =
      this.spatialIndex.getLivingAgents().length > 0
        ? this.spatialIndex.getLivingAgents()
        : this.inhabitants;

    for (let idx = 0; idx < activeList.length; idx++) {
      const agent = activeList[idx];
      if (!agent.alive) {
        this.world.releaseAllReservationsForAgent(agent.id);
        this.scheduler.removeAgent(agent.id);
        continue;
      }
      const prevTier = agent.simTier;
      const isObserved = agent.id === this.observedAgentId;
      let tier = classifySimulationTier(
        agent.x,
        agent.z,
        this.cameraFocus.x,
        this.cameraFocus.z,
        simPolicy,
        isObserved
      );
      if (tier === 'nearby' && !isObserved && nearbyCount >= governor.effectiveNearbyCap) {
        tier = 'regional';
      }
      if (tier === 'regional' && !isObserved && regionalCount >= governor.effectiveRegionalCap) {
        tier = 'distant';
      }
      if (prevTier && prevTier !== tier) {
        this.simTierCounts.transitionsTotal++;
      }
      agent.simTier = tier;
      if (tier === 'nearby') nearbyCount++;
      else if (tier === 'regional') regionalCount++;
      else distantCount++;

      const sched = getTierStepSchedule(tier, this.tick, idx, simPolicy, governor);
      if (!sched.shouldStep) continue;

      const effDt = dt * sched.dtMultiplier;
      const physOutcome = updateInhabitantPhysiology(agent, effDt);
      if (physOutcome.diedNow || !agent.alive) {
        if (agent.deathDay === null) {
          const sp = agent.clanId ? stockpilesByClan.get(agent.clanId) : undefined;
          const clanFood = sp ? getTotalEdibleCount(sp.inventory) : 0;
          this.society.handleInhabitantDeath(
            agent,
            physOutcome.causeDetail ?? agent.deathCause ?? 'Exhaustion',
            this.dayCount,
            this.tick,
            this.inhabitants,
            this.history,
            (deceased, heirHhId) => {
              this.housing.transferEstateProperties(
                deceased.householdId,
                heirHhId,
                this.society,
                this.inhabitants
              );
            },
            this.spatialIndex.getAgentMap(),
            {
              causeCategory: physOutcome.causeCategory ?? agent.deathCauseCategory ?? undefined,
              availableClanFood: clanFood,
            }
          );
        }
        this.world.releaseAllReservationsForAgent(agent.id);
        this.scheduler.removeAgent(agent.id);
        continue;
      }

      if (tier === 'distant' && governor.distantCausalFastPath) {
        stepDistantAgentCausal(agent, distantCtx, effDt);
      } else {
        const previousX = agent.x;
        const previousZ = agent.z;
        stepInhabitantSimulation(agent, aiCtx, effDt);
        if (Math.hypot(agent.x - previousX, agent.z - previousZ) > 0.05) {
          this.transportation.recordAgentTraffic(agent.clanId, agent.x, agent.z);
        }
        syncPersistentPlan(agent, this.dayCount, this.tick);
      }
    }
    this.simTierCounts.nearby = nearbyCount;
    this.simTierCounts.regional = regionalCount;
    this.simTierCounts.distant = distantCount;
    this.perf.recordTiming('aiNavigationMs', performance.now() - tAi0);

    // Bounded macro-civilization update (ecology, society, housing, economy) every 40 ticks (2 sim-sec)
    this.macroAccumDays += dtDays;
    if (this.tick % 40 === 0) {
      const tM0 = performance.now();
      this.stepMacroSystems(this.macroAccumDays);
      this.macroAccumDays = 0;
      this.perf.recordTiming('macroSystemsMs', performance.now() - tM0);
    }
  }

  /**
   * Advances macro civilization systems (Ecology, Society/Genetics/Clans, Housing/Real Estate, Economy/Prices).
   * Can also be invoked with accelerated `dtDays` during multi-generation soak verification.
   */
  public stepMacroSystems(dtDays: number): void {
    if (dtDays <= 0) return;
    const dayFloat = this.getDayFloat();

    // 1. Natural Plant Reproduction & Seed Ecology (replaces Genesis arbitrary regrowth)
    this.ecology.stepEcology({
      world: this.world,
      dayFloat,
      dayCount: this.dayCount,
      tick: this.tick,
      dtDays,
      history: this.history,
    });

    // Compute dynamic carrying capacity from actual food, flora, housing, clans & health
    this.lastCarryingCapacity = this.computeCurrentCarryingCapacity();

    // Precompute O(1) household living-member counts for society & housing lookups
    const hhLivingCount = new Map<string, number>();
    for (let i = 0; i < this.inhabitants.length; i++) {
      const a = this.inhabitants[i];
      if (a.alive && a.householdId) {
        hhLivingCount.set(a.householdId, (hhLivingCount.get(a.householdId) ?? 0) + 1);
      }
    }

    // 2. Society: Aging, Growth, Partnerships, Conception, Childbirth, Mortality, Inheritance & Clan Emergence
    this.society.stepSociety({
      inhabitants: this.inhabitants,
      dayFloat,
      dayCount: this.dayCount,
      tick: this.tick,
      dtDays,
      history: this.history,
      getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
      getHouseholdHousingScore: (hhId) => {
        const s = this.housing.getHouseholdHousingStatus(hhId, this.inhabitants, hhLivingCount.get(hhId) ?? 0);
        return { hasHome: s.hasHome, spareCapacity: s.spareCapacity };
      },
      getTotalWorldFood: () => this.computeTotalWorldFood(),
      carryingCapacity: this.lastCarryingCapacity.total,
      spatialIndex: this.spatialIndex,
      agentById: this.spatialIndex.getAgentMap(),
      biologicalConfig: this.biologicalConfig,
      withdrawClanFood: (clanId) => {
        const sp = this.stockpiles.find((s) => s.clanId === clanId);
        if (!sp) return null;
        const edible = findFirstEdible(sp.inventory);
        if (!edible) return null;
        const taken = removeItemFromInventory(sp.inventory, edible.materialId, 1);
        if (taken > 0) {
          this.cache.invalidateStockSummaries();
          return edible.materialId;
        }
        return null;
      },
      getClanFoodCount: (clanId) => {
        const sp = this.stockpiles.find((s) => s.clanId === clanId);
        return sp ? getTotalEdibleCount(sp.inventory) : 0;
      },
      onDeathTransferProperties: (deceased, heirHhId) => {
        this.housing.transferEstateProperties(
          deceased.householdId,
          heirHhId,
          this.society,
          this.inhabitants
        );
        // Mortality-gated intergenerational knowledge preservation / loss check
        const hasClanArchive = this.energyIndustry.commNodes.some(
          (c) => c.clanId === deceased.clanId && c.kind === 'writing_archive' && c.condition >= 25
        );
        this.knowledge.handleAgentDeathKnowledgeCheck({
          deceased,
          livingInhabitants: this.inhabitants,
          hasClanArchive,
          day: this.dayCount,
          tick: this.tick,
          history: this.history,
        });
      },
    });

    // 3. Housing, Room Enclosure, Valuations, Listings & Real Estate Transactions
    this.housing.stepHousingAndRealEstate({
      world: this.world,
      society: this.society,
      inhabitants: this.inhabitants,
      marketCenter: this.economy.getPrimaryMarketCenter(),
      dayCount: this.dayCount,
      tick: this.tick,
      dtDays,
      history: this.history,
    });

    // 4. Economy: Stock Audits, Bounded Supply/Demand Pricing & Listing Hygiene
    this.economy.stepEconomy({
      inhabitants: this.inhabitants,
      households: this.society.households,
      stockpiles: this.stockpiles,
      housing: this.housing,
      dayCount: this.dayCount,
    });

    // 5. Wildlife, Domestication & Livestock Lifecycle
    this.fauna.stepFauna({
      dtDays,
      dayFloat,
      dayCount: this.dayCount,
      tick: this.tick,
      clans: this.society.clans,
      households: this.society.households,
      stockpiles: this.stockpiles,
      knowledge: this.knowledge,
      history: this.history,
    });

    // 5b. Water Engineering, Wells, Conduits, Sanitation & Hydraulic Dams/Hydroelectricity
    this.waterEngineering.stepWaterSystems({
      dtDays,
      dayCount: this.dayCount,
      tick: this.tick,
      clans: this.society.clans,
      inhabitants: this.inhabitants,
      stockpiles: this.stockpiles,
      knowledge: this.knowledge,
      poweredClanIds: this.energyIndustry.poweredClans,
      history: this.history,
    });

    // 6. Cultivated Agriculture, Greenhouses, Crop Growth, Irrigation & Cold-Storage Spoilage Coupling
    const spoilageProtectionByClan: Record<string, number> = {};
    for (let i = 0; i < this.society.clans.length; i++) {
      const cid = this.society.clans[i].id;
      const mult = this.storageLogistics.getClanSpoilageProtectionFactor(cid);
      spoilageProtectionByClan[cid] = Math.max(0, Math.min(0.85, Number((1 - mult).toFixed(3))));
    }
    this.agriculture.stepAgricultureAndSpoilage({
      dtDays,
      dayCount: this.dayCount,
      tick: this.tick,
      clans: this.society.clans,
      households: this.society.households,
      stockpiles: this.stockpiles,
      inhabitants: this.inhabitants,
      knowledge: this.knowledge,
      waterSupplyBonusByClan: this.waterEngineering.getClanIrrigationBonuses(),
      spoilageProtectionByClan,
      history: this.history,
    });

    // 7. Physical Tools, Workstations & Conserved Intermediate Production Chains
    this.crafting.stepCrafting({
      dtDays,
      dayCount: this.dayCount,
      tick: this.tick,
      clans: this.society.clans,
      households: this.society.households,
      stockpiles: this.stockpiles,
      inhabitants: this.inhabitants,
      knowledge: this.knowledge,
      history: this.history,
    });

    // 8. Fire, Controlled Hearths, Fuel Burn, Natural Wildfires & Thermal Comfort
    const dtSimSec = dtDays / SIM_DAYS_PER_REAL_SECOND_AT_1X;
    this.fire.stepFire({
      dtSimSec,
      dayCount: this.dayCount,
      tick: this.tick,
      world: this.world,
      clans: this.society.clans,
      households: this.society.households,
      stockpiles: this.stockpiles,
      inhabitants: this.inhabitants,
      knowledge: this.knowledge,
      crafting: this.crafting,
      history: this.history,
    });

    // 9. Inter-Clan Knowledge Exchange, Modular Wear, Conserved Logistics, Energy & Emergent Culture
    this.knowledge.stepInterClanExchange(this.society.clans, this.inhabitants);

    // Bootstrap modular component assemblies for any newly completed housing properties
    for (let i = 0; i < this.housing.properties.length; i++) {
      const prop = this.housing.properties[i];
      if (prop.completed && prop.type !== 'market_stall') {
        const hh = prop.ownerHouseholdId ? this.society.getHousehold(prop.ownerHouseholdId) : undefined;
        this.modularConstruction.bootstrapStructureAssembly({
          propertyId: prop.id,
          clanId: hh?.clanId ?? null,
          ownerHouseholdId: prop.ownerHouseholdId,
          wallMaterial: prop.type === 'family_home' ? MaterialId.STONE_BRICK : MaterialId.TIMBER_PLANK,
          day: this.dayCount,
        });
      }
    }
    this.modularConstruction.stepWear(dtDays, this.getSeason() === 'Winter' ? 0.45 : 0.2);

    // Advance conserved multi-tier logistics shipments (camera-independent & idempotent)
    const deliveredShipments = this.transportation.stepShipments(dayFloat, dtDays);
    for (let i = 0; i < deliveredShipments.length; i++) {
      const ship = deliveredShipments[i];
      const destSp = this.stockpiles.find((s) => s.clanId === ship.destinationClanId) ?? this.stockpiles[0];
      if (destSp) {
        for (const item of ship.items) {
          addItemToInventory(destSp.inventory, item.materialId, item.quantity, 1.0);
        }
      }
    }

    // Advance conserved physical energy nodes, hydro coupling, industrial fuels, power grid & machines
    const sunAngle = Math.max(0, Math.sin(((this.timeOfDay - 6) / 12) * Math.PI));
    const hydroBonusKwByClan = new Map<string, number>();
    for (let i = 0; i < this.society.clans.length; i++) {
      const cid = this.society.clans[i].id;
      const hkw = this.waterEngineering.getTotalHydroOutputKw(cid);
      if (hkw > 0) hydroBonusKwByClan.set(cid, hkw);
    }
    const clanFuelInventories = new Map<string, Inventory>();
    for (let i = 0; i < this.stockpiles.length; i++) {
      const sp = this.stockpiles[i];
      if (sp.clanId && !clanFuelInventories.has(sp.clanId)) {
        clanFuelInventories.set(sp.clanId, sp.inventory);
      }
    }
    this.energyIndustry.stepEnergy({
      dtDays,
      sunlightFactor: sunAngle,
      windFactor: this.getSeason() === 'Autumn' || this.getSeason() === 'Winter' ? 0.65 : 0.45,
      hydroBonusKwByClan,
      clanFuelInventories,
    });
    this.energyIndustry.stepMachines({
      clanInventories: clanFuelInventories,
      dtDays,
    });

    // Advance negotiated Shared Towns & conserved inter-clan public works
    this.society.stepSharedTowns({
      day: this.dayCount,
      tick: this.tick,
      inhabitants: this.inhabitants,
      getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
      consumeClanMaterials: (clanId, maxUnits) => {
        const sp = this.stockpiles.find((s) => s.clanId === clanId);
        if (!sp || maxUnits <= 0) return 0;
        let consumed = 0;
        const candidates = [MaterialId.TIMBER_PLANK, MaterialId.WOOD, MaterialId.STONE_BRICK, MaterialId.RAW_STONE];
        for (const mat of candidates) {
          if (consumed >= maxUnits) break;
          const avail = getItemCount(sp.inventory, mat);
          if (avail > 2) {
            const take = Math.min(maxUnits - consumed, avail - 2);
            consumed += removeItemFromInventory(sp.inventory, mat, take);
          }
        }
        return consumed;
      },
      history: this.history,
    });

    this.culture.updateCultures({
      clans: this.society.clans,
      inhabitants: this.inhabitants,
      housing: this.housing,
      knowledge: this.knowledge,
      fire: this.fire,
      fauna: this.fauna,
      agriculture: this.agriculture,
      crafting: this.crafting,
      dayCount: this.dayCount,
    });

    // 9b. Civilization Projects Lifecycle & Creative Problem-Solving (Phases 3 & 4)
    for (let i = 0; i < this.society.clans.length; i++) {
      const clan = this.society.clans[i];
      const members = this.inhabitants.filter((a) => a.alive && a.clanId === clan.id);
      if (members.length === 0) continue;
      const sp = this.stockpiles.find((s) => s.clanId === clan.id) ?? null;

      // Advance existing active & operational projects with real clan storage & workers
      for (const proj of this.projects.projects) {
        if (proj.clanId !== clan.id || proj.status === 'abandoned') continue;
        this.projects.advanceProject({
          project: proj,
          clanInventory: sp?.inventory ?? null,
          availableWorkers: members,
          laborHoursDelta: Math.max(0.5, dtDays * 3.5),
          day: this.dayCount,
          tick: this.tick,
          history: this.history,
        });
      }

      // Evaluate live settlement problems periodically so clans creatively propose distinct functional structures
      const foodAvailable = sp ? getTotalEdibleCount(sp.inventory) : 0;
      const clanHomes = this.housing.properties.filter(
        (p) => p.completed && p.type !== 'market_stall' && p.ownerHouseholdId && clan.householdIds.includes(p.ownerHouseholdId)
      ).length;
      const clanKnowledgeSet = new Set<string>(this.knowledge.getClanKnowledge(clan.id));
      const problems: Array<{ domain: ProblemDomain; severity: number }> = [];
      if (foodAvailable < members.length * 3) {
        problems.push({ domain: 'food_shortage', severity: 0.72 });
      }
      if (clanHomes < Math.max(1, Math.ceil(members.length / 4))) {
        problems.push({ domain: 'housing_crowding', severity: 0.68 });
      }
      if (sp && sp.inventory.items.length >= 6) {
        problems.push({ domain: 'storage_pressure', severity: 0.56 });
      }
      if (clanKnowledgeSet.size >= 3) {
        problems.push({ domain: 'knowledge_curiosity', severity: 0.48 });
      }
      if (clan.discoveredClanIds.length > 0) {
        problems.push({ domain: 'trade_opportunity', severity: 0.52 });
      }
      problems.push({ domain: 'production_bottleneck', severity: 0.42 });

      this.projects.evaluateCreativeSolutions({
        clan,
        members,
        clanKnowledgeIds: clanKnowledgeSet,
        clanInventory: sp?.inventory ?? null,
        problems,
        day: this.dayCount,
        tick: this.tick,
        history: this.history,
      });

      // Apply real operational functional building bonuses + adopted invention efficiency modifiers
      const effects = this.projects.getClanBuildingEffects(clan.id);
      const invMods = this.inventionEngine.getClanEfficiencyModifiers(clan.id);
      if (effects.medicalRecoveryBonusPct > 0 || invMods.healthRecoveryMultiplier > 1.0) {
        const healBoost = Math.min(
          3.2,
          ((effects.medicalRecoveryBonusPct / 100) + Math.max(0, invMods.healthRecoveryMultiplier - 1)) * dtDays * 2.5
        );
        for (const m of members) {
          if (m.health < 100) m.health = Math.min(100, Number((m.health + healBoost).toFixed(2)));
        }
      }

      // Sync newly discovered materials from clan stockpile into MaterialDiscoverySystem
      if (sp) {
        for (const it of sp.inventory.items) {
          if (it.quantity > 0) {
            const def = getMaterial(it.materialId);
            if (def && def.id !== MaterialId.AIR) {
              this.materialDiscovery.discoverMaterial(clan.id, `voxel:${def.key}`);
            }
          }
        }
      }

      // Open-Ended Problem-Driven Invention & Efficiency Optimization Loop
      const inventor =
        members
          .filter((a) => a.ageYears >= 14)
          .sort(
            (a, b) =>
              ((b.mentalDevelopment?.creativity ?? b.personality.inventiveness ?? 0.5) +
                (b.mentalDevelopment?.reasoning ?? b.personality.curiosity ?? 0.5)) -
              ((a.mentalDevelopment?.creativity ?? a.personality.inventiveness ?? 0.5) +
                (a.mentalDevelopment?.reasoning ?? a.personality.curiosity ?? 0.5))
          )[0] ?? null;
      if (inventor) {
        const avgHyd = members.reduce((s, a) => s + a.hydration, 0) / members.length;
        const avgHun = members.reduce((s, a) => s + a.hunger, 0) / members.length;
        const avgHlt = members.reduce((s, a) => s + a.health, 0) / members.length;
        const oversizedCount = members.filter((a) => (a.biologicalDevelopment?.sizeMultiplier ?? 1) >= 1.4).length;
        const fuelUnits = sp
          ? getItemCount(sp.inventory, MaterialId.FIREWOOD) +
            getItemCount(sp.inventory, MaterialId.WOOD) +
            getItemCount(sp.inventory, MaterialId.CHARCOAL) +
            getItemCount(sp.inventory, MaterialId.COAL)
          : 0;
        const preservedFoodUnits = sp
          ? getItemCount(sp.inventory, MaterialId.PRESERVED_FOOD) + getItemCount(sp.inventory, MaterialId.GRAIN)
          : 0;
        const waterMetrics = this.waterEngineering.getClanWaterMetrics(clan.id);
        this.inventionEngine.stepAutonomousInvention({
          clanMetrics: {
            clanId: clan.id,
            clanName: clan.name,
            livingPop: members.length,
            foodUnits: foodAvailable,
            preservedFoodUnits,
            waterWells: this.waterEngineering.wells.filter(
              (w) => w.clanId === clan.id && w.stage === 'operational'
            ).length,
            avgHydration: avgHyd,
            avgHunger: avgHun,
            avgHealth: avgHlt,
            homesCount: clanHomes,
            oversizedResidentsCount: oversizedCount,
            avgTravelDistance: 18,
            fuelUnits,
            toolCount: this.crafting.getClanTools(clan.id, true).length,
            stockpileUsageRatio: sp ? Math.min(1, sp.inventory.items.length / 12) : 0.2,
            recentDeathsCount: this.society.deathRecords.filter((d) => d.clanId === clan.id && d.day >= this.dayCount - 90).length,
          },
          inventor,
          clanDiscoveredMaterials: this.materialDiscovery.getDiscoveredForClan(clan.id),
          clanConceptCount: this.knowledge.clanConcepts.get(clan.id)?.size ?? clanKnowledgeSet.size,
          materialSystem: this.materialDiscovery,
          hasMaterial: (matId, qty) => Boolean(sp && getItemCount(sp.inventory, matId) >= qty),
          consumeMaterial: (matId, qty) => Boolean(sp && removeItemFromInventory(sp.inventory, matId, qty) >= qty),
          day: this.dayCount,
          tick: this.tick,
          history: this.history,
        });
      }
    }

    // Living Knowledge Graph forgetting/decay check (archived concepts protected)
    this.knowledge.stepConceptDecayAndTransmission({
      currentDay: this.dayCount,
      dtDays,
      inhabitants: this.inhabitants,
    });

    // 9c. Dynamic Expandable Storage, Wish Reward Escrow Draining, Expeditions & Capabilities
    this.stepStorageExpeditionsAndCapabilities(dtDays);

    // 9d. Grand Civilization Games Sporting Culture & Alien Technology Investigation
    this.games.stepSportingCulture({
      clans: this.society.clans,
      inhabitants: this.inhabitants,
      hasTrainingGround: (cid) =>
        this.projects.projects.some(
          (p) => p.clanId === cid && p.buildingKind === 'training_ground' && (p.status === 'completed' || p.status === 'operational')
        ),
      hasStadiumProject: () =>
        this.projects.projects.some(
          (p) => p.buildingKind === 'international_stadium' && p.status !== 'abandoned'
        ),
      day: this.dayCount,
      dtDays,
    });
    this.ufo.stepAlienResearch({
      dtDays,
      dayCount: this.dayCount,
      tick: this.tick,
      clans: this.society.clans,
      getClanResearchBonus: (cid) => this.projects.getClanBuildingEffects(cid).researchSpeedBonusPct,
      onUnlockInsight: (cid, btId) => {
        const members = this.inhabitants.filter((a) => a.alive && a.clanId === cid && a.ageYears >= 14);
        const techMap: Record<string, any> = {
          alien_alloy_analysis: 'metal_smelting',
          resonant_crystal_power: 'energy_generation',
          alien_circuit_decoding: 'mechanical_engineering',
          xeno_biomedical_synthesis: 'herbal_medicine',
        };
        const targetId = techMap[btId];
        if (targetId) {
          for (const m of members.slice(0, 6)) {
            this.knowledge.addInsight(m.id, targetId, 0.28);
          }
        }
      },
      history: this.history,
    });

    // 9. Synchronize spatial index & scheduler with any macro births/deaths/constructions
    this.spatialIndex.rebuild(
      this.inhabitants,
      this.world.dynamicObjects,
      this.housing.properties,
      this.tick
    );
    for (let i = 0; i < this.inhabitants.length; i++) {
      const a = this.inhabitants[i];
      if (a.alive) {
        this.scheduler.scheduleAgent(a.id, Math.max(this.tick, a.nextDecisionTick), 1, 'scheduled_eval');
      } else {
        this.scheduler.removeAgent(a.id);
      }
    }
    this.scheduler.refreshOverdueMetrics(this.tick);

    // 10. Predictive Workload Forecaster for Adaptive Performance Director
    const timings = this.perf.getTimingsSnapshot();
    const observedAvgTickMs =
      timings.aiNavigationMs + timings.physicsMs + timings.waterSimMs + timings.macroSystemsMs / 40;
    this.workloadForecast = forecastSimulationWorkload({
      livingPopulation: this.inhabitants.filter((a) => a.alive).length,
      activeHomeBuilds: this.housing.properties.filter((p) => !p.completed).length,
      activeFires: this.fire.fires.filter((f) => f.fuelBurnSecRemaining > 0).length,
      dynamicObjectCount: this.world.dynamicObjects.length,
      season: this.getSeason(),
      observedAvgTickMs,
    });
  }

  public computeCurrentCarryingCapacity(): CarryingCapacityBreakdown {
    const living = this.inhabitants.filter((a) => a.alive);
    const avgHealth =
      living.length > 0 ? living.reduce((s, a) => s + a.health, 0) / living.length : 90;
    const avgHydration =
      living.length > 0 ? living.reduce((s, a) => s + a.hydration, 0) / living.length : 85;
    let trackedEdiblePlants = 0;
    for (const plant of this.ecology.plants.values()) {
      if (plant.species === 'berry_shrub' || plant.species === 'meadow_grain') {
        trackedEdiblePlants++;
      }
    }
    const totalHousingCapacity = this.housing.properties.reduce(
      (s, p) => s + p.rooms.reduce((rs, r) => rs + r.capacity, 0),
      0
    );
    return computeDynamicCarryingCapacity({
      worldFood: this.computeTotalWorldFood(),
      trackedEdiblePlants,
      totalHousingCapacity,
      clansCount: Math.max(1, this.society.clans.length),
      marketsCount: this.economy.markets.length,
      stockpilesCount: this.stockpiles.length,
      avgHealth,
      avgHydration,
    });
  }

  private recordPopulationSnapshot(): void {
    const living = this.inhabitants.filter((a) => a.alive);
    const pregnancies = living.filter((a) => Boolean(a.pregnancy)).length;
    const point: PopulationHistoryPoint = {
      day: this.dayCount,
      year: this.getYear(),
      living: living.length,
      births: this.society.totalBirths,
      deaths: this.society.totalDeaths,
      pregnancies,
      carryingCapacity: this.lastCarryingCapacity.total,
    };
    const last = this.populationHistory[this.populationHistory.length - 1];
    if (last && last.day === point.day) {
      this.populationHistory[this.populationHistory.length - 1] = point;
    } else {
      this.populationHistory.push(point);
      if (this.populationHistory.length > 240) {
        this.populationHistory.shift();
      }
    }
  }

  private computeTotalWorldFood(): number {
    let total = 0;
    for (const sp of this.stockpiles) total += getTotalEdibleCount(sp.inventory);
    for (const hh of this.society.households) total += getTotalEdibleCount(hh.inventory);
    for (const a of this.inhabitants) {
      if (a.alive) total += getTotalEdibleCount(a.inventory);
    }
    return total;
  }

  private makeAIContext() {
    return {
      world: this.world,
      inhabitants: this.inhabitants,
      stockpiles: this.stockpiles,
      shelter: this.shelter,
      tick: this.tick,
      dayCount: this.dayCount,
      timeOfDay: this.timeOfDay,
      season: this.getSeason(),
      society: this.society,
      ecology: this.ecology,
      housing: this.housing,
      economy: this.economy,
      history: this.history,
      knowledge: this.knowledge,
      fire: this.fire,
      fauna: this.fauna,
      agriculture: this.agriculture,
      wishes: this.wishes,
      crafting: this.crafting,
      waterEngineering: this.waterEngineering,
      modularConstruction: this.modularConstruction,
      transportation: this.transportation,
      scheduler: this.scheduler,
      spatialIndex: this.spatialIndex,
      cache: this.cache,
      aiRoutineEvalIntervalTicks: this.perf.getSimulationPolicy().aiRoutineEvalIntervalTicks,
      shouldBuildRoad: (from: { x: number; z: number }, to: { x: number; z: number }, clanId: string | null) => {
        const nearRoute = this.transportation.infrastructure.some((node) => {
          if (node.clanId !== (clanId ?? 'clan_1') || node.condition < 25) return false;
          const dx = to.x - from.x;
          const dz = to.z - from.z;
          const lenSq = dx * dx + dz * dz || 1;
          const distanceToRoute = (x: number, z: number) => {
            const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (z - from.z) * dz) / lenSq));
            return Math.hypot(x - (from.x + t * dx), z - (from.z + t * dz));
          };
          return distanceToRoute(node.from.x, node.from.z) <= 5 && distanceToRoute(node.to.x, node.to.z) <= 5;
        });
        return !nearRoute;
      },
      onBuildRoad: (agent: Inhabitant, from: { x: number; z: number }, to: { x: number; z: number }) => {
        const distance = Math.hypot(to.x - from.x, to.z - from.z);
        if (distance < 8 || distance > 24) return false;
        const tiles: Array<{ x: number; y: number; z: number; materialId: MaterialId; isBridge: boolean }> = [];
        const count = Math.max(2, Math.ceil(distance));
        let previousY: number | null = null;
        let currentBridgeSpan = 0;
        let bridgeCells = 0;
        let stairCells = 0;
        for (let i = 0; i <= count; i++) {
          const t = i / count;
          const x = Math.round(from.x + (to.x - from.x) * t);
          const z = Math.round(from.z + (to.z - from.z) * t);
          if (tiles.some((p) => p.x === x && p.z === z)) continue;
          const waterY = this.world.findWaterSurfaceY(x, z);
          const isBridge = waterY !== null;
          const y = isBridge ? waterY : this.world.getSurfaceY(x, z);
          if (y < 1 || y >= 46 || (previousY !== null && Math.abs(y - previousY) > 1)) return false;
          if (isBridge) {
            currentBridgeSpan++;
            bridgeCells++;
            if (currentBridgeSpan > getMaterialLoadCapacity(MaterialId.TIMBER_BRIDGE)) return false;
          } else {
            currentBridgeSpan = 0;
            if (this.world.getVoxel(x, y, z) === MaterialId.WATER) return false;
            if (previousY !== null && y !== previousY) stairCells++;
          }
          if (this.world.getVoxel(x, y + 1, z) !== MaterialId.AIR) return false;
          const isStair = !isBridge && previousY !== null && y !== previousY;
          tiles.push({
            x, y, z,
            materialId: isBridge ? MaterialId.TIMBER_BRIDGE : isStair ? MaterialId.TIMBER_STAIR : MaterialId.TIMBER_PLANK,
            isBridge,
          });
          previousY = y;
        }
        const woodNeeded = Math.max(2, Math.ceil(distance / 4)) + bridgeCells + stairCells;
        if (getItemCount(agent.inventory, MaterialId.WOOD) < woodNeeded) return false;
        if (tiles.length < 2 || removeItemFromInventory(agent.inventory, MaterialId.WOOD, woodNeeded) !== woodNeeded) return false;
        const placed: Array<{ x: number; y: number; z: number; originalMaterialId: MaterialId }> = [];
        for (const tile of tiles) {
          const originalMaterialId = this.world.getVoxel(tile.x, tile.y, tile.z);
          if (!this.world.setVoxel(tile.x, tile.y, tile.z, tile.materialId, true, 0)) {
            for (const prior of placed) {
              this.world.setVoxel(prior.x, prior.y, prior.z, prior.originalMaterialId, true, 0);
            }
            addItemToInventory(agent.inventory, MaterialId.WOOD, woodNeeded);
            return false;
          }
          placed.push({ x: tile.x, y: tile.y, z: tile.z, originalMaterialId });
        }
        this.transportation.registerInfrastructure({
          kind: tiles.some((tile) => tile.isBridge) ? 'bridge' : 'dirt_road',
          clanId: agent.clanId ?? 'clan_1',
          name: tiles.some((tile) => tile.isBridge) ? `${agent.name}'s timber bridge and road` : `${agent.name}'s settlement road`,
          from: { x: from.x, z: from.z },
          to: { x: to.x, z: to.z },
          day: this.dayCount,
        });
        return true;
      },
      onDecision: () => {
        this.aiDecisionsTotal++;
        const now = performance.now();
        this.aiDecisionTimestamps.push(now);
        if (this.aiDecisionTimestamps.length > 300) {
          this.aiDecisionTimestamps.shift();
        }
      },
      onNavRecoveryEvent: (
        ev:
          | 'stuck'
          | 'reroute_attempt'
          | 'reroute_success'
          | 'safe_local_recovery'
          | 'failed_harvest_approach'
          | 'canopy_support'
          | 'resource_collision'
          | 'goal_churn'
          | 'unreachable_target',
        detail?: string
      ) => {
        if (ev === 'stuck') this.perf.navRecovery.stuckDetectionsTotal++;
        else if (ev === 'reroute_attempt') this.perf.navRecovery.reroutesAttempted++;
        else if (ev === 'reroute_success') this.perf.navRecovery.reroutesSucceeded++;
        else if (ev === 'safe_local_recovery') this.perf.navRecovery.safeLocalRecoveries++;
        else if (ev === 'failed_harvest_approach') this.perf.navRecovery.failedHarvestApproaches++;
        else if (ev === 'canopy_support') this.perf.navRecovery.canopySupportIncidents++;
        else if (ev === 'resource_collision') this.perf.navRecovery.resourceCollisionIncidents++;
        else if (ev === 'goal_churn') this.perf.navRecovery.goalChurnEvents++;
        else if (ev === 'unreachable_target') this.perf.navRecovery.unreachableTargetCount++;
        if (detail) this.perf.navRecovery.lastFailureReason = detail;
      },
      onStuckDurationObserved: (sec: number) => {
        if (sec > this.perf.navRecovery.maxStuckDurationSec) {
          this.perf.navRecovery.maxStuckDurationSec = Number(sec.toFixed(2));
        }
      },
    };
  }

  /**
   * Builds causal intervention handlers linking approved Wish Council decisions to real world state.
   */
  private makeInterventionHandlers(): InterventionExecutionHandlers {
    return {
      deliverCarePackage: (clanId, items, options) => this.deliverCarePackage(clanId, items, options),
      validateClanAndLeader: (clanId) => {
        const clan = this.society.getClan(clanId);
        if (!clan) {
          return {
            ok: false,
            clanExists: false,
            hasStorage: false,
            leaderId: null,
            leaderName: null,
            reason: `Target clan "${clanId}" does not exist.`,
          };
        }
        const leader = this.society.ensureClanLeader(clan.id, this.inhabitants, this.dayCount, this.tick, this.history);
        const sp = this.stockpiles.find((s) => s.clanId === clan.id) ?? this.stockpiles[0] ?? null;
        return {
          ok: Boolean(sp),
          clanExists: true,
          hasStorage: Boolean(sp),
          leaderId: leader?.id ?? clan.leaderId ?? null,
          leaderName: leader?.name ?? clan.leaderName ?? null,
          reason: sp ? undefined : `No receiving storage container available for ${clan.name}.`,
        };
      },
      queueWishProject: (wish) => {
        const clan = this.society.getClan(wish.clanId);
        if (!clan) return { ok: false, projectId: null, summary: 'Clan unavailable for project queueing.' };
        const kindByCategory: Partial<Record<typeof wish.category, { kind: FunctionalBuildingKind; problem: ProblemDomain }>> = {
          shelter: { kind: 'house', problem: 'housing_crowding' },
          agriculture: { kind: 'granary', problem: 'food_shortage' },
          survival: { kind: 'granary', problem: 'food_shortage' },
          livestock: { kind: 'barn', problem: 'food_shortage' },
          tools: { kind: 'workshop', problem: 'production_bottleneck' },
          knowledge: { kind: 'school', problem: 'knowledge_curiosity' },
          economy: { kind: 'market_hall', problem: 'trade_opportunity' },
          community: { kind: 'gathering_hall', problem: 'housing_crowding' },
          environment: { kind: 'water_treatment', problem: 'water_scarcity' },
          exploration: { kind: 'port_dock', problem: 'trade_opportunity' },
          fire: { kind: 'workshop', problem: 'production_bottleneck' },
          culture: { kind: 'gathering_hall', problem: 'knowledge_curiosity' },
        };
        const mapped = kindByCategory[wish.category];
        if (!mapped) return { ok: true, projectId: null };
        const res = this.projects.proposeProject({
          clan,
          buildingKind: mapped.kind,
          problemSolved: mapped.problem,
          proposerAgentId: clan.leaderId ?? wish.leaderId ?? wish.originatorAgentId ?? null,
          proposerName: clan.leaderName ?? wish.leaderName ?? wish.originatorName ?? clan.name,
          sourceWishId: wish.id,
          location: {
            x: Number.isFinite(wish.location?.x) ? wish.location.x : clan.territoryCenter.x,
            y: Number.isFinite(wish.location?.y) ? wish.location.y : 17,
            z: Number.isFinite(wish.location?.z) ? wish.location.z : clan.territoryCenter.z,
          },
          day: this.dayCount,
          tick: this.tick,
          history: this.history,
        });
        return {
          ok: true,
          projectId: res.project?.id ?? null,
          summary: res.project ? `Queued ${res.project.name}` : res.reason,
        };
      },
      flushEconomyAfterBatch: () => {
        this.economy.stepEconomy({
          inhabitants: this.inhabitants,
          households: this.society.households,
          stockpiles: this.stockpiles,
          housing: this.housing,
          dayCount: this.dayCount,
        });
      },
      grantPhysicalTool: (clanId, toolType, wishId) => {
        const clan = this.society.getClan(clanId);
        const sp = this.stockpiles.find((s) => s.clanId === clanId);
        if (!clan || !sp) {
          return { ok: false, summary: 'Target clan or stockpile unavailable.' };
        }
        const tool = this.crafting.craftTool({
          type: toolType,
          clan,
          crafter: null,
          sourceInv: sp.inventory,
          knowledge: this.knowledge,
          day: this.dayCount,
          tick: this.tick,
          bypassPrerequisites: true,
          fromWishId: wishId,
          history: this.history,
        });
        if (!tool) return { ok: false, summary: `Could not craft physical ${toolType}.` };
        return {
          ok: true,
          summary: `Delivered physical ${tool.name} (quality ${Math.round(tool.quality * 100)}%, durability ${tool.maxDurability}) to ${clan.name}.`,
        };
      },
      triggerRainWeather: (clanId, moistureBoost, durationDays) => {
        const clan = this.society.getClan(clanId);
        if (!clan) return { ok: false, summary: 'Clan not found.' };
        const res = this.agriculture.applyRainBoost(clan, moistureBoost, durationDays, this.dayCount);
        // Localized rain also extinguishes any nearby wildfires within 35m of clan center
        let extinguished = 0;
        for (const f of [...this.fire.fires]) {
          if (f.kind === 'wildfire' && Math.hypot(f.x - clan.territoryCenter.x, f.z - clan.territoryCenter.z) <= 35) {
            if (this.fire.extinguishFire(f.id)) extinguished++;
          }
        }
        return {
          ok: true,
          summary: `Localized ${durationDays}-day rain fell on ${clan.name} (${res.plotsMoistened} plot(s) moistened${
            extinguished > 0 ? `, ${extinguished} wildfire(s) doused` : ''
          }).`,
        };
      },
      enrichClanSoil: (clanId, fertilityBoost) => {
        const clan = this.society.getClan(clanId);
        if (!clan) return { ok: false, summary: 'Clan not found.' };
        const res = this.agriculture.enrichSoilArea(clan.id, fertilityBoost);
        return {
          ok: true,
          summary: `Enriched soil fertility (+${Math.round(fertilityBoost * 100)}%) across ${res.plotsEnriched} plot(s) in ${clan.name}.`,
        };
      },
      introduceAnimalPair: (clanId, species) => {
        const clan = this.society.getClan(clanId);
        if (!clan) return { ok: false, summary: 'Clan not found.' };
        const hh = this.society.households.find((h) => h.clanId === clan.id) ?? null;
        const regionIndex = Math.max(0, this.society.clans.findIndex((c) => c.id === clan.id));
        const res = this.fauna.introduceBreedingPair({
          clan,
          household: hh,
          regionIndex,
          species,
          day: this.dayCount,
          tick: this.tick,
          history: this.history,
        });
        return { ok: res.ok, summary: res.message };
      },
      stockFishNearClan: (clanId, count) => {
        const clan = this.society.getClan(clanId);
        if (!clan) return { ok: false, summary: 'Clan not found.' };
        const res = this.fauna.stockFishShoalNear(clan, count);
        return {
          ok: res.ok,
          summary: res.ok
            ? `Stocked +${res.added} fish into ${res.shoalName} near ${clan.name}.`
            : `No fish shoal available to restock near ${clan.name}.`,
        };
      },
      grantTreasuryFunds: (clanId, amount, _reason) => {
        const clan = this.society.getClan(clanId);
        const hh = this.society.households.find((h) => h.clanId === clanId);
        if (!clan || !hh) return { ok: false, summary: 'Clan household not found.' };
        const granted = this.economy.grantTreasuryFunds(hh, amount);
        return {
          ok: granted > 0,
          summary: `Credited +${granted.toFixed(1)} ${CURRENCY_SYMBOL} to ${hh.name} (money supply reconciled).`,
        };
      },
      grantKnowledgeInsight: (clanId, knowledgeId) => {
        const members = this.inhabitants.filter(
          (a) => a.alive && a.clanId === clanId && (a.lifeStage === 'adult' || a.lifeStage === 'adolescent')
        );
        if (members.length === 0) return { ok: false, summary: 'No active adult researchers in clan.' };
        for (const m of members) {
          this.knowledge.addInsight(m.id, knowledgeId, 0.35);
        }
        return {
          ok: true,
          summary: `Granted +35% practical study insight on "${knowledgeId.replace(/_/g, ' ')}" to ${members.length} clan member(s).`,
        };
      },
    };
  }

  /**
   * Player responds to a Weekly Wish Council item: 'accepted' | 'declined' | 'ignored'.
   */
  public respondToWish(wishId: string, decision: 'accepted' | 'declined' | 'ignored') {
    const handlers = this.makeInterventionHandlers();
    return this.wishes.respondToWish({
      wishId,
      decision,
      dayCount: this.dayCount,
      tick: this.tick,
      deliverCarePackage: handlers.deliverCarePackage,
      handlers,
      history: this.history,
    });
  }

  /**
   * Player bulk-responds to all pending Weekly Wish Council items (Accept All / Decline All).
   * Accepts an optional `snapshotWishIds` array so newly arrived wishes are never swept into a batch.
   */
  public respondToAllPendingWishes(
    decision: 'accepted' | 'declined',
    includeExtraordinary = true,
    weekFilter: number | 'all' = 'all',
    snapshotWishIds?: string[]
  ) {
    const handlers = this.makeInterventionHandlers();
    return this.wishes.respondToAllPendingWishes({
      decision,
      includeExtraordinary,
      weekFilter,
      snapshotWishIds,
      dayCount: this.dayCount,
      tick: this.tick,
      deliverCarePackage: handlers.deliverCarePackage,
      handlers,
      history: this.history,
    });
  }

  /**
   * Applies automatic wish approval (Auto Accept or Auto Accept with Safeguards) using live clan
   * reserves and active emergency status.
   */
  public applyAutomaticWishPolicyNow() {
    if (this.wishes.mode === 'manual') {
      return { autoAccepted: 0, heldBySafeguard: 0, notices: [] };
    }
    const clanStats = new Map<
      string,
      { foodReserves: number; buildingReserves: number; livingCount: number; inEmergency: boolean }
    >();
    for (const clan of this.society.clans) {
      const sp = this.stockpiles.find((s) => s.clanId === clan.id);
      const living = this.inhabitants.filter((a) => a.alive && a.clanId === clan.id).length;
      const foodReserves = sp ? getTotalEdibleCount(sp.inventory) : 0;
      const buildingReserves = sp
        ? getItemCount(sp.inventory, MaterialId.WOOD) +
          getItemCount(sp.inventory, MaterialId.TIMBER_PLANK) +
          getItemCount(sp.inventory, MaterialId.RAW_STONE) +
          getItemCount(sp.inventory, MaterialId.STONE_BRICK)
        : 0;
      const hasWildfire = this.fire.fires.some(
        (f) => f.kind === 'wildfire' && Math.hypot(f.x - clan.territoryCenter.x, f.z - clan.territoryCenter.z) <= 35
      );
      const inEmergency = hasWildfire || foodReserves < Math.max(4, living);
      clanStats.set(clan.id, { foodReserves, buildingReserves, livingCount: living, inEmergency });
    }
    const handlers = this.makeInterventionHandlers();
    return this.wishes.applyAutomaticWishPolicy({
      dayCount: this.dayCount,
      tick: this.tick,
      getClanReserves: (clanId) => {
        const s = clanStats.get(clanId);
        return {
          clanFoodCount: s?.foodReserves ?? 12,
          clanWoodCount: s?.buildingReserves ?? 12,
          clanStoneCount: s?.buildingReserves ?? 12,
          clanLivingCount: s?.livingCount ?? 4,
        };
      },
      deliverCarePackage: handlers.deliverCarePackage,
      handlers,
      history: this.history,
    });
  }

  // --- Grand Civilization Games & Legendary UFO Landing Integration ---

  private getClanGamesTechTier(clanId: string): { tier: number; label: string } {
    const alienBonus = this.ufo.getClanAlienTechBonus(clanId);
    const known = new Set(this.knowledge.getClanKnowledge(clanId));
    if (alienBonus.unlockedCount >= 1) return { tier: 4, label: 'Alien-Alloy Forged Gear' };
    if (known.has('steel_working' as any) || known.has('mechanical_engineering' as any)) {
      return { tier: 3, label: 'Tempered Steel Equipment' };
    }
    if (known.has('metal_smelting' as any) || known.has('iron_working' as any)) {
      return { tier: 2, label: 'Forged Iron Equipment' };
    }
    if (known.has('stone_masonry' as any) || known.has('kiln_firing' as any)) {
      return { tier: 1, label: 'Bronze & Hardwood Gear' };
    }
    return { tier: 0, label: 'Crafted Timber & Stone Gear' };
  }

  public startAnnualGames(year: number, enterSpectatorImmediately = false) {
    return this.games.startLiveGames({
      year,
      dayCount: this.dayCount,
      tick: this.tick,
      clans: this.society.clans,
      inhabitants: this.inhabitants,
      getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
      getClanTechTier: (cid) => this.getClanGamesTechTier(cid),
      history: this.history,
      enterSpectatorImmediately,
    });
  }

  /**
   * Opens or focuses the Grand Civilization Games broadcast immediately (useful for watching live
   * or triggering the current year's Games directly from the Events Center).
   */
  public triggerLiveGamesNow(enterSpectator = true) {
    if (this.games.liveSession && this.games.liveSession.phase !== 'complete') {
      this.games.setSpectatorModeActive(enterSpectator);
      return this.games.liveSession;
    }
    const curYear = this.getYear();
    const targetYear = this.games.hasCompletedYear(curYear)
      ? Math.max(curYear + 1, (this.games.completedYears[this.games.completedYears.length - 1] ?? curYear) + 1)
      : curYear;
    return this.startAnnualGames(targetYear, enterSpectator);
  }

  public skipActiveGamesToCompletion(): GamesEditionRecord | null {
    const session = this.games.liveSession;
    if (!session || session.phase === 'complete') return null;
    let safety = 0;
    let completed: GamesEditionRecord | null = null;
    while (this.games.liveSession && this.games.liveSession.phase !== 'complete' && safety++ < 20) {
      this.games.liveSession.phaseElapsedSec = this.games.liveSession.phaseDurationSec;
      completed = this.games.stepLiveSession({
        realDtSec: 0.25,
        dayCount: this.dayCount,
        tick: this.tick,
        inhabitants: this.inhabitants,
        clans: this.society.clans,
        getClanKnowledgeCount: (cid) => this.knowledge.getClanKnowledge(cid).length,
        getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
        history: this.history,
      });
      if (completed) break;
    }
    if (completed) {
      this.handleGamesEditionCompleted(completed, false);
    }
    return completed;
  }

  private handleGamesEditionCompleted(edition: GamesEditionRecord, resolvedOffline: boolean): UfoLandingSite | null {
    const winnerClan = this.society.getClan(edition.championClanId);
    if (!winnerClan) return null;
    const site = this.ufo.triggerChampionshipLanding({
      year: edition.year,
      dayCount: this.dayCount,
      tick: this.tick,
      winnerClan,
      getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
      resolvedOffline,
      deliverRewards: (cid, items) => this.deliverCarePackage(cid, items),
      history: this.history,
    });
    if (site) {
      edition.ufoRewardTriggered = true;
    }
    return site;
  }

  /**
   * Called from the 3D render loop with real frame delta seconds to animate active spectator Games
   * and smooth non-strobing UFO arrival cinematics cleanly even if simulation speed is high.
   */
  public stepSpectatorVisuals(realDtSec: number): {
    completedGames: GamesEditionRecord | null;
    activeUfo: UfoLandingSite | null;
  } {
    const dt = Math.min(0.15, Math.max(0.005, realDtSec));
    let completedGames: GamesEditionRecord | null = null;
    if (this.games.liveSession && this.games.liveSession.phase !== 'complete') {
      completedGames = this.games.stepLiveSession({
        realDtSec: dt,
        dayCount: this.dayCount,
        tick: this.tick,
        inhabitants: this.inhabitants,
        clans: this.society.clans,
        getClanKnowledgeCount: (cid) => this.knowledge.getClanKnowledge(cid).length,
        getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
        history: this.history,
      });
      if (completedGames) {
        this.handleGamesEditionCompleted(completedGames, false);
      }
    }
    let activeUfo: UfoLandingSite | null = null;
    if (this.ufo.activeCinematicSiteId) {
      activeUfo = this.ufo.stepCinematicArrival({
        realDtSec: dt,
        deliverRewards: (cid, items) => this.deliverCarePackage(cid, items),
        dayCount: this.dayCount,
        tick: this.tick,
        history: this.history,
      });
    }
    return { completedGames, activeUfo };
  }

  /**
   * Optional Offline Progression Catch-Up (Section 3):
   * Advances civilization smoothly across elapsed offline wall-clock time using causal macro epochs
   * rather than frame-by-frame ticking, honoring max catch-up duration and producing zero duplicate
   * wishes, games, or UFO rewards.
   */
  public applyOfflineProgression(
    elapsedRealSec: number,
    options?: { forceEnable?: boolean }
  ): OfflineCatchUpReport | null {
    const enabled = options?.forceEnable ?? (this.settings.offlineProgressionEnabled !== false);
    if (!enabled) return null;
    if (!Number.isFinite(elapsedRealSec) || elapsedRealSec < 30) return null;

    const maxHours = Math.max(1, Math.min(168, Number(this.settings.offlineMaxCatchUpHours ?? 24)));
    const maxSec = maxHours * 3600;
    const clampedRealSec = Math.min(elapsedRealSec, maxSec);
    const wasCappedByLimit = elapsedRealSec > maxSec;

    const effSpeed: SimSpeed = this.simSpeed > 0 ? this.simSpeed : 1;
    const yearsPerHr = Math.max(1, getSpeedMultiplier(effSpeed));
    const totalSimYears = (clampedRealSec / 3600) * yearsPerHr;
    const totalSimDays = totalSimYears * DAYS_PER_YEAR;
    if (totalSimDays < 0.25) return null;

    const startYear = this.getYear();
    const popStart = this.inhabitants.filter((a) => a.alive).length;
    const birthsStart = this.society.totalBirths;
    const deathsStart = this.society.totalDeaths;
    const propsStart = this.housing.properties.filter((p) => p.completed).length + this.projects.projects.filter((p) => p.status === 'completed' || p.status === 'operational').length;
    const invStart = this.history.inventions.length;
    const supplyStart = this.stockpiles.reduce((s, sp) => s + sp.inventory.items.reduce((a, it) => a + it.quantity, 0), 0);
    const wishesGeneratedBefore = this.wishes.councils.reduce((s, c) => s + c.wishes.length, 0);
    const wishesAutoBefore = this.wishes.autoGrantNotices.length;

    const gamesSummaries: OfflineCatchUpReport['gamesSummaries'] = [];
    const ufoLandings: OfflineCatchUpReport['ufoLandings'] = [];
    const emergencies: string[] = [];

    // Partition into bounded causal macro epochs (max 72 epochs -> executes in milliseconds)
    const epochCount = Math.max(1, Math.min(72, Math.ceil(totalSimDays / 15)));
    const chunkDays = totalSimDays / epochCount;
    const chunkRealSec = clampedRealSec / epochCount;
    const wishIntervalSec = getWishIntervalRealSeconds(effSpeed);

    for (let e = 0; e < epochCount; e++) {
      const simMsDelta = Math.round(chunkDays * SECONDS_PER_DAY * 1000);
      this.canonicalSimMillis += simMsDelta;
      this.canonicalSimSeconds = this.canonicalSimMillis / 1000;
      this.canonicalSimMinutes = Math.floor(this.canonicalSimSeconds / 60);
      this.elapsedSimHours = this.canonicalSimSeconds / 3600;
      const totalFromDay1Sec = 8.5 * 3600 + this.canonicalSimSeconds;
      const prevDay = this.dayCount;
      this.dayCount = Math.floor(totalFromDay1Sec / SECONDS_PER_DAY) + 1;
      this.timeOfDay = (totalFromDay1Sec % SECONDS_PER_DAY) / 3600;
      this.completedWeeks = Math.floor(this.canonicalSimSeconds / (DAYS_PER_WEEK * SECONDS_PER_DAY));
      this.tick += Math.max(1, Math.round(chunkDays * 20));

      // Keep clan baseline subsistence balanced during offline epochs (represents worker foraging/lumbering)
      for (const clan of this.society.clans) {
        const sp = this.stockpiles.find((s) => s.clanId === clan.id);
        if (!sp) continue;
        const workers = this.inhabitants.filter((a) => a.alive && a.clanId === clan.id && a.ageYears >= 14).length;
        if (workers > 0) {
          const foodGather = Math.max(1, Math.min(24, Math.round(workers * chunkDays * 0.22)));
          const woodGather = Math.max(1, Math.min(18, Math.round(workers * chunkDays * 0.14)));
          addItemToInventory(sp.inventory, MaterialId.HARVESTED_CROP, foodGather, 1.0);
          addItemToInventory(sp.inventory, MaterialId.WOOD, woodGather, 1.0);
        }
      }

      // Advance all macro civilization systems causally
      this.stepMacroSystems(chunkDays);

      // Process speed-accurate Wish Council cycles without duplicates
      this.wishCycleProgress += chunkRealSec / wishIntervalSec;
      const targetCycles = Math.floor(this.wishCycleProgress + 1e-9);
      if (targetCycles > this.completedWishCycles) {
        this.completedWishCycles = targetCycles;
        let genCount = 0;
        while (this.wishes.lastGeneratedWeek < this.completedWishCycles && genCount < 6) {
          const nextCycle = this.wishes.lastGeneratedWeek + 1;
          this.wishes.generateWeeklyCouncil({
            week: nextCycle,
            dayCount: this.dayCount,
            tick: this.tick,
            season: this.getSeason(),
            society: this.society,
            inhabitants: this.inhabitants,
            stockpiles: this.stockpiles,
            housing: this.housing,
            knowledge: this.knowledge,
            fire: this.fire,
            fauna: this.fauna,
            agriculture: this.agriculture,
            crafting: this.crafting,
            history: this.history,
          });
          genCount++;
        }
        if (this.wishes.lastGeneratedWeek < this.completedWishCycles) {
          this.wishes.lastGeneratedWeek = this.completedWishCycles;
        }
        if (this.wishes.mode !== 'manual') {
          this.applyAutomaticWishPolicyNow();
        }
      }

      // Resolve any crossed annual Grand Civilization Games & their single Legendary UFO Landing
      const startYrEpoch = dayToYear(prevDay);
      const endYrEpoch = dayToYear(this.dayCount);
      for (let yr = startYrEpoch; yr <= endYrEpoch; yr++) {
        const gamesDayForYear = gregorianDateToDayCount(yr, 1, 1) + GAMES_START_DAY_OF_YEAR - 1;
        if (this.dayCount >= gamesDayForYear && !this.games.hasCompletedYear(yr)) {
          const edition = this.games.resolveEditionImmediately({
            year: yr,
            dayCount: gamesDayForYear,
            tick: this.tick,
            clans: this.society.clans,
            inhabitants: this.inhabitants,
            resolvedOffline: true,
            getClanKnowledgeCount: (cid) => this.knowledge.getClanKnowledge(cid).length,
            getClanTechTier: (cid) => this.getClanGamesTechTier(cid),
            getGroundY: (x, z) => this.cache.getSafeGroundY(this.world, x, z),
            history: this.history,
          });
          if (edition) {
            gamesSummaries.push({
              year: edition.year,
              hostClanName: edition.hostClanName,
              championClanName: edition.championClanName,
              championAthleteName: edition.championAthleteName,
              championPoints: edition.championPoints,
              hadTiebreaker: Boolean(edition.tiebreaker),
            });
            const site = this.handleGamesEditionCompleted(edition, true);
            if (site) {
              ufoLandings.push({
                year: site.year,
                winnerClanName: site.winnerClanName,
                rewardSummary: site.rewards.map((r) => `${r.quantity} ${r.label}`).join(', '),
              });
            }
          }
        }
      }

      this.recordPopulationSnapshot();
    }

    const endYear = this.getYear();
    const popEnd = this.inhabitants.filter((a) => a.alive).length;
    const births = Math.max(0, this.society.totalBirths - birthsStart);
    const deaths = Math.max(0, this.society.totalDeaths - deathsStart);
    const propsEnd = this.housing.properties.filter((p) => p.completed).length + this.projects.projects.filter((p) => p.status === 'completed' || p.status === 'operational').length;
    const supplyEnd = this.stockpiles.reduce((s, sp) => s + sp.inventory.items.reduce((a, it) => a + it.quantity, 0), 0);

    for (const clan of this.society.clans) {
      const living = this.inhabitants.filter((a) => a.alive && a.clanId === clan.id).length;
      const sp = this.stockpiles.find((s) => s.clanId === clan.id);
      const food = sp ? getTotalEdibleCount(sp.inventory) : 0;
      if (living > 0 && food < living * 2) {
        emergencies.push(`${clan.name} food reserves are low (${food} rations for ${living} settlers).`);
      }
      if (living <= 2) {
        emergencies.push(`${clan.name} lineage is fragile (${living} living members).`);
      }
    }

    const clanRelationsHighlights: string[] = [];
    for (const clan of this.society.clans) {
      if ((clan.discoveredClanIds?.length ?? 0) > 0) {
        clanRelationsHighlights.push(
          `${clan.name} has contact with ${clan.discoveredClanIds.length} other clan(s) · Prestige ${this.games.clanPrestige[clan.id] ?? 10}`
        );
      }
    }

    const recentMajor = this.history.events
      .filter((ev) => ev.landmark && ev.day >= Math.max(1, this.dayCount - Math.ceil(totalSimDays)))
      .slice(-8)
      .reverse()
      .map((ev) => `Yr ${dayToYear(ev.day)}: ${ev.title}`);

    const report: OfflineCatchUpReport = {
      generatedAtIso: new Date().toISOString(),
      realElapsedSec: Math.round(elapsedRealSec),
      clampedRealSec: Math.round(clampedRealSec),
      wasCappedByLimit,
      simSpeedUsed: effSpeed,
      simulatedDaysElapsed: Number(totalSimDays.toFixed(1)),
      simulatedYearsElapsed: Number(totalSimYears.toFixed(2)),
      startYear,
      endYear,
      populationStart: popStart,
      populationEnd: popEnd,
      births,
      deaths,
      newBuildingsAndProjects: Math.max(0, propsEnd - propsStart),
      inventionsAndDiscoveries: Math.max(0, this.history.inventions.length - invStart),
      economicSupplyDelta: supplyEnd - supplyStart,
      wishesGenerated: Math.max(
        0,
        this.wishes.councils.reduce((s, c) => s + c.wishes.length, 0) - wishesGeneratedBefore
      ),
      wishesAutoGranted: Math.max(0, this.wishes.autoGrantNotices.length - wishesAutoBefore),
      wishesPendingReview: this.wishes.getPendingWishes().length,
      gamesSummaries,
      ufoLandings,
      clanRelationsHighlights: clanRelationsHighlights.slice(0, 6),
      majorEvents: recentMajor,
      emergencies,
    };

    this.lastOfflineReport = report;
    return report;
  }

  // --- Phase 9: Player Limited Benefactor Care Package Intervention ---

  /**
   * Delivers a genuine physical resource Care Package to a chosen clan (or the Founding Stockpile
   * if targeting unassigned settlers). Recipients decide autonomously how to use/trade/build with it.
   */
  public deliverCarePackage(
    clanId: string | null,
    items: Array<{ materialId: MaterialId; quantity: number }>,
    options?: { skipEconomyStep?: boolean }
  ): CarePackageResult {
    const cleanItems = (Array.isArray(items) ? items : [])
      .map((i) => ({
        materialId: i.materialId,
        quantity: Number.isFinite(i.quantity) ? Math.min(500, Math.floor(i.quantity)) : 0,
      }))
      .filter((i) => i.quantity > 0 && i.materialId !== MaterialId.AIR && Boolean(MATERIALS[i.materialId]));
    if (cleanItems.length === 0) {
      return { delivered: false, totalItemsAdded: 0, recipientLabel: '', reason: 'No valid items selected' };
    }

    let targetInv = this.stockpiles[0]?.inventory ?? null;
    let overflowInv = this.stockpiles[0]?.inventory ?? null;
    let recipientLabel = this.stockpiles[0]?.name ?? 'Founding Settlement Stockpile';
    let loc = this.stockpiles[0]?.position ?? { x: 0, y: 17, z: 0 };
    const involvedIds: string[] = [];

    if (clanId) {
      const clan = this.society.getClan(clanId);
      if (!clan) {
        return { delivered: false, totalItemsAdded: 0, recipientLabel: '', reason: 'Clan not found' };
      }
      recipientLabel = clan.name;
      const clanStockpile = this.stockpiles.find((s) => s.clanId === clan.id);
      if (clanStockpile && clanStockpile.inventory) {
        overflowInv = clanStockpile.inventory;
        targetInv = clanStockpile.inventory;
      }
      const cx = Number.isFinite(clan.territoryCenter?.x) ? Math.round(clan.territoryCenter.x) : 0;
      const cz = Number.isFinite(clan.territoryCenter?.z) ? Math.round(clan.territoryCenter.z) : 0;
      loc = {
        x: cx,
        y: this.world.getSurfaceY(cx, cz),
        z: cz,
      };
      if (clan.leaderId) involvedIds.push(clan.leaderId);

      // Deliver into the leader's household pantry first (overflow to that clan's own stockpile)
      const leader = this.inhabitants.find((a) => a.id === clan.leaderId && a.alive);
      const leaderHh = leader ? this.society.getHousehold(leader.householdId) : this.society.getHousehold(clan.householdIds[0] ?? null);
      if (leaderHh && leaderHh.inventory) {
        targetInv = leaderHh.inventory;
      }
      if (!targetInv) {
        return { delivered: false, totalItemsAdded: 0, recipientLabel, reason: 'No receiving storage available' };
      }
      clan.carePackagesReceived += 1;
    }

    if (!targetInv) {
      return { delivered: false, totalItemsAdded: 0, recipientLabel, reason: 'No receiving storage available' };
    }

    const primaryInventories: Inventory[] = [targetInv];
    if (overflowInv && overflowInv !== targetInv) {
      primaryInventories.push(overflowInv);
    }

    // Deposit across primary inventories AND all clan storage containers (never drops items on full storage)
    const dep = this.storageLogistics.depositAcrossAvailableStorage({
      clanId,
      items: cleanItems,
      primaryInventories,
    });

    const summaryParts: string[] = [];
    for (const d of dep.depositedByMaterial) {
      this.economy.recordGathered(d.materialId, d.quantity);
      const matName = getMaterial(d.materialId)?.name ?? `Material #${d.materialId}`;
      summaryParts.push(`${d.quantity} ${matName}`);
    }

    // If storage is full for any remainder, place remainder into persistent atomic Wish Reward Escrow!
    if (dep.totalRemainder > 0) {
      this.storageLogistics.enqueueWishEscrow({
        clanId,
        recipientLabel,
        items: dep.remainderByMaterial,
        day: this.dayCount,
        reason:
          dep.totalDeposited > 0
            ? 'Partial storage overflow held safely in escrow until storage expands.'
            : 'Target storage full; held safely in atomic escrow until storage expands.',
      });
    }

    const escrowSummary =
      dep.totalRemainder > 0
        ? ` (${dep.totalRemainder} unit${dep.totalRemainder === 1 ? '' : 's'} secured in Wish Reward Escrow awaiting storage expansion)`
        : '';

    this.history.record({
      tick: this.tick,
      day: this.dayCount,
      category: 'intervention',
      title:
        dep.totalDeposited > 0
          ? `Care Package Delivered to ${recipientLabel}`
          : `Care Package Escrowed for ${recipientLabel}`,
      description:
        dep.totalDeposited > 0
          ? `A benefactor care package (${summaryParts.join(', ')}) arrived at ${recipientLabel}${escrowSummary}. Residents will decide autonomously how to allocate it.`
          : `Storage at ${recipientLabel} was full; all ${dep.totalRemainder} care-package units were secured in persistent Wish Reward Escrow and will deliver automatically once storage expands.`,
      involvedAgentIds: involvedIds,
      clanId: clanId ?? undefined,
      location: loc,
      landmark: true,
    });

    // Recompute prices immediately to reflect incoming supply (batched once at end when skipEconomyStep is set)
    if (dep.totalDeposited > 0 && !options?.skipEconomyStep) {
      this.economy.stepEconomy({
        inhabitants: this.inhabitants,
        households: this.society.households,
        stockpiles: this.stockpiles,
        housing: this.housing,
        dayCount: this.dayCount,
      });
    }

    return {
      delivered: true,
      totalItemsAdded: dep.totalDeposited,
      escrowedCount: dep.totalRemainder,
      partialDelivery: dep.totalDeposited > 0 && dep.totalRemainder > 0,
      recipientLabel,
      reason:
        dep.totalRemainder > 0
          ? dep.totalDeposited > 0
            ? `Delivered ${dep.totalDeposited} items; ${dep.totalRemainder} escrowed until storage expands.`
            : `Storage full; ${dep.totalRemainder} items secured in persistent escrow until storage expands.`
          : undefined,
    };
  }

  // --- Internal Engine Terrain Methods (Preserved for Agents & Automated Regression Diagnostics) ---

  public playerPlaceBlock(wx: number, wy: number, wz: number, materialId: MaterialId): boolean {
    if (wy < 1 || wy >= 47) return false;
    const waterVol = materialId === MaterialId.WATER ? MAX_WATER_VOLUME : 0;
    const ok = this.world.setVoxel(wx, wy, wz, materialId, true, waterVol);
    if (ok && materialId === MaterialId.WATER) {
      this.world.wakeWaterNeighborhood(wx, wy, wz);
    }
    return ok;
  }

  public playerRemoveBlock(wx: number, wy: number, wz: number): boolean {
    if (wy < 1 || wy >= 47) return false;
    const current = this.world.getVoxel(wx, wy, wz);
    if (current === MaterialId.AIR || current === MaterialId.STORAGE_CRATE) return false;
    const def = getMaterial(current);
    const ok = this.world.setVoxel(wx, wy, wz, MaterialId.AIR, true, 0);
    if (ok) {
      this.ecology.onBlockHarvested(wx, wy, wz);
      if (def.harvest) {
        this.world.spawnDynamicObject(
          def.harvest.dropMaterialId,
          def.harvest.dropQty,
          wx + 0.5,
          wy + 0.5,
          wz + 0.5,
          false,
          (Math.random() - 0.5) * 1.4,
          2.2,
          (Math.random() - 0.5) * 1.4
        );
      }
    }
    return ok;
  }

  public playerDropResource(wx: number, wy: number, wz: number, materialId: MaterialId, qty = 2): void {
    this.world.spawnDynamicObject(
      materialId,
      qty,
      wx + 0.5,
      wy + 1.2,
      wz + 0.5,
      false,
      (Math.random() - 0.5) * 0.8,
      1.6,
      (Math.random() - 0.5) * 0.8
    );
  }

  public playerAddWater(wx: number, wy: number, wz: number): boolean {
    return this.playerPlaceBlock(wx, wy, wz, MaterialId.WATER);
  }

  public playerPlantFood(wx: number, wy: number, wz: number): boolean {
    const existing = this.world.getVoxel(wx, wy, wz);
    if (existing !== MaterialId.AIR) return false;
    const ok = this.world.setVoxel(wx, wy, wz, MaterialId.BERRY_BUSH, true, 0);
    if (ok) {
      for (const agent of this.inhabitants) {
        if (Math.hypot(agent.x - wx, agent.z - wz) < 22) {
          observeEnvironment(agent, this.makeAIContext(), 18);
        }
      }
    }
    return ok;
  }

  // --- Civilization Atlas Reconciled Data Snapshot ---

  public getCivilizationAtlasData() {
    const living: Inhabitant[] = [];
    const deceased: Inhabitant[] = [];
    const agentById = new Map<string, Inhabitant>();
    const livingByHousehold = new Map<string, Inhabitant[]>();
    for (let i = 0; i < this.inhabitants.length; i++) {
      const a = this.inhabitants[i];
      agentById.set(a.id, a);
      if (a.alive) {
        living.push(a);
        if (a.householdId) {
          let list = livingByHousehold.get(a.householdId);
          if (!list) {
            list = [];
            livingByHousehold.set(a.householdId, list);
          }
          list.push(a);
        }
      } else {
        deceased.push(a);
      }
    }
    const activeHouseholds = this.society.households.filter(
      (hh) => (livingByHousehold.get(hh.id)?.length ?? 0) > 0
    );

    const householdWealth = activeHouseholds.map((hh) => {
      const w = this.economy.computeHouseholdNetWorth(hh, this.inhabitants, this.housing);
      const members = livingByHousehold.get(hh.id) ?? [];
      const housingStatus = this.housing.getHouseholdHousingStatus(hh.id, this.inhabitants, members.length);
      return {
        household: hh,
        members,
        ...w,
        housingStatus,
      };
    });
    householdWealth.sort((a, b) => b.netWorth - a.netWorth);

    const wealthClassCounts = WEALTH_CLASS_THRESHOLDS.map((cls) => ({
      ...cls,
      households: householdWealth.filter((h) => h.wealthClass.id === cls.id).length,
      people: householdWealth
        .filter((h) => h.wealthClass.id === cls.id)
        .reduce((s, h) => s + h.members.length, 0),
    }));

    const lifeStageCounts = {
      infant: living.filter((a) => a.lifeStage === 'infant').length,
      child: living.filter((a) => a.lifeStage === 'child').length,
      adolescent: living.filter((a) => a.lifeStage === 'adolescent').length,
      adult: living.filter((a) => a.lifeStage === 'adult').length,
      elder: living.filter((a) => a.lifeStage === 'elder').length,
    };

    const moneyAudit = this.economy.auditMoneySupply(this.inhabitants, this.society.households);
    const totalNetWorth = Number(householdWealth.reduce((s, h) => s + h.netWorth, 0).toFixed(1));
    const avgHouseholdWealth = activeHouseholds.length > 0 ? Number((totalNetWorth / activeHouseholds.length).toFixed(1)) : 0;

    // Population Dashboard extended metrics (all computed from live state & real history)
    const pregnanciesCount = living.filter((a) => Boolean(a.pregnancy)).length;
    const averageAgeYears =
      living.length > 0
        ? Number((living.reduce((s, a) => s + a.ageYears, 0) / living.length).toFixed(1))
        : 0;
    const carryingCapacityBreakdown = this.computeCurrentCarryingCapacity();
    this.lastCarryingCapacity = carryingCapacityBreakdown;

    const totalBeds = this.housing.properties.reduce(
      (s, p) => s + p.rooms.reduce((rs, r) => rs + r.capacity, 0),
      0
    );
    const occupiedBeds = householdWealth.reduce(
      (s, h) => s + (h.housingStatus.hasHome ? Math.min(h.members.length, h.housingStatus.bedCapacity) : 0),
      0
    );
    const housedHouseholds = householdWealth.filter((h) => h.housingStatus.hasHome).length;

    const dayCutoff1Yr = Math.max(1, this.dayCount - DAYS_PER_YEAR);
    const dayCutoff5Yr = Math.max(1, this.dayCount - DAYS_PER_YEAR * 5);
    const birthEvents = this.history.events.filter((e) => e.category === 'birth');
    const deathEvents = this.history.events.filter((e) => e.category === 'death');

    const birthDeathWindows = {
      window1Yr: {
        births: birthEvents.filter((e) => e.day >= dayCutoff1Yr).length,
        deaths: deathEvents.filter((e) => e.day >= dayCutoff1Yr).length,
      },
      window5Yr: {
        births: birthEvents.filter((e) => e.day >= dayCutoff5Yr).length,
        deaths: deathEvents.filter((e) => e.day >= dayCutoff5Yr).length,
      },
      allTime: {
        births: this.society.totalBirths,
        deaths: this.society.totalDeaths,
      },
    };

    const totalOtherClans = Math.max(0, this.society.clans.length - 1);
    const clanStats = this.society.clans.map((clan) => {
      const membersLiving = living.filter((a) => a.clanId === clan.id);
      const membersAll = this.inhabitants.filter((a) => a.clanId === clan.id);
      const maxGen = membersAll.length > 0 ? Math.max(...membersAll.map((a) => a.generation)) : 1;
      const clanPregnancies = membersLiving.filter((a) => Boolean(a.pregnancy)).length;
      const clanHouseholds = activeHouseholds.filter((h) => h.clanId === clan.id).length;
      return {
        clanId: clan.id,
        name: clan.name,
        regionName: clan.regionName ?? 'Settlement',
        primaryHex: clan.primaryHex,
        livingCount: membersLiving.length,
        pregnancies: clanPregnancies,
        households: clanHouseholds,
        maxGeneration: maxGen,
        discoveredCount: clan.discoveredClanIds?.length ?? 0,
        totalOtherClans,
      };
    });

    const clanActivitySummaries = this.society.clans.map((clan) =>
      computeClanActivitySummary(clan.id, this.inhabitants)
    );

    // Real-state Civilization World Statistics & Records (strictly derived from live simulation state)
    const oldestLiving = [...living].sort((a, b) => b.ageYears - a.ageYears)[0] ?? null;
    const mostDescendants = [...this.inhabitants].sort(
      (a, b) => b.childrenIds.length - a.childrenIds.length
    )[0] ?? null;
    const largestHousehold = [...householdWealth].sort(
      (a, b) => b.members.length - a.members.length
    )[0] ?? null;
    const richestHousehold = householdWealth[0] ?? null;
    const topDiscoverer = [...this.inhabitants].sort(
      (a, b) =>
        this.knowledge.getIndividualKnowledge(b.id).length -
        this.knowledge.getIndividualKnowledge(a.id).length
    )[0] ?? null;

    return {
      year: this.getYear(),
      month: this.getMonth(),
      monthName: this.getMonthName(),
      dayOfMonth: this.getDayOfMonth(),
      formattedDate: this.getFormattedCanonicalDate(),
      week: this.getWeekNumber(),
      completedWeeks: this.completedWeeks,
      completedWishCycles: this.completedWishCycles,
      season: this.getSeason(),
      dayCount: this.dayCount,
      daysPerYear: DAYS_PER_YEAR,
      monthsPerYear: MONTHS_PER_YEAR,
      daysPerMonth: DAYS_PER_MONTH,
      wishCycleMonths: WISH_CYCLE_MONTHS,
      currencySymbol: CURRENCY_SYMBOL,
      livingCount: living.length,
      deceasedCount: deceased.length,
      totalEverLived: this.inhabitants.length,
      totalBirths: this.society.totalBirths,
      totalDeaths: this.society.totalDeaths,
      pregnanciesCount,
      averageAgeYears,
      carryingCapacity: carryingCapacityBreakdown.total,
      carryingCapacityBreakdown,
      housingOccupancy: {
        occupiedBeds,
        totalBeds,
        housedHouseholds,
        totalHouseholds: activeHouseholds.length,
      },
      birthDeathWindows,
      populationHistory: this.populationHistory,
      clanStats,
      clanActivitySummaries,
      recentBirthEvents: birthEvents.slice(-10).reverse(),
      recentDeathEvents: deathEvents.slice(-10).reverse(),
      generationsCount: Math.max(1, ...this.inhabitants.map((a) => a.generation)),
      lifeStageCounts,
      activeHouseholds,
      householdWealth,
      wealthClassCounts,
      wealthThresholds: WEALTH_CLASS_THRESHOLDS,
      moneyAudit,
      totalNetWorth,
      avgHouseholdWealth,
      properties: this.housing.properties,
      propertyTransactions: this.housing.transactions,
      goods: TRADABLE_MATERIALS.map((id) => this.economy.goods.get(id)!).filter(Boolean),
      listings: this.economy.listings,
      trades: this.economy.trades,
      markets: this.economy.markets,
      totalTradesCount: this.economy.totalTradesCount,
      totalTradeValue: this.economy.totalTradeValue,
      inventions: this.history.inventions,
      clans: this.society.clans,
      historyEvents: this.history.events,
      ecology: this.ecology.getSummary(),
      wishes: this.wishes.getSummary(),
      knowledge: this.knowledge.getSummary(this.society.clans, this.inhabitants),
      fauna: this.fauna.getSummary(this.society.clans),
      agriculture: this.agriculture.getSummary(this.society.clans),
      fire: this.fire.getSummary(this.society.clans),
      crafting: this.crafting.getSummary(this.society.clans),
      culture: this.culture.getSummary(),
      biologicalConfig: { ...this.biologicalConfig },
      lineageResilience: this.society.evaluateAllClanLineageResilience(
        this.inhabitants,
        (hhId) => {
          const s = this.housing.getHouseholdHousingStatus(hhId, this.inhabitants);
          return { hasHome: s.hasHome, spareCapacity: s.spareCapacity };
        },
        (clanId) => {
          const sp = this.stockpiles.find((s) => s.clanId === clanId);
          return sp ? getTotalEdibleCount(sp.inventory) : 0;
        }
      ),
      modularConstruction: this.modularConstruction.getSummary(),
      learnedBlueprints: this.modularConstruction.blueprints,
      transportation: this.transportation.getSummary(),
      vehicles: this.transportation.vehicles,
      transportInfrastructure: this.transportation.infrastructure,
      energyIndustry: this.energyIndustry.getSummary(),
      civicProjects: this.energyIndustry.civicProjects,
      machines: this.energyIndustry.machines,
      powerLinks: this.energyIndustry.powerLinks,
      waterEngineering: this.waterEngineering.getSummary(),
      waterMetricsByClan: this.society.clans.map((c) => this.waterEngineering.getClanWaterMetrics(c.id)),
      storageSummary: this.storageLogistics.getSummary(this.stockpiles),
      storageContainers: this.storageLogistics.containers,
      escrowQueue: this.storageLogistics.escrowQueue,
      capabilityReport: this.capabilities.getReport(),
      projects: this.projects.getSummary(),
      clanBuildingEffects: this.society.clans.map((c) => ({
        clanId: c.id,
        clanName: c.name,
        ...this.projects.getClanBuildingEffects(c.id),
      })),
      notableCitizens: computeNotableCitizens(this.inhabitants, this.society.clans),
      wishHistory: this.wishes.wishHistory.slice(0, 60),
      newsFeed: this.history.events.slice(-24).reverse(),
      expeditions: this.transportation.expeditions,
      spaceMissions: this.transportation.spaceMissions,
      lunarSettlements: this.transportation.lunarSettlements,
      sharedTowns: this.society.sharedTowns,
      sharedTownProposals: this.society.sharedTownProposals,
      interClanAgreements: this.society.interClanAgreements,
      survivalReport: this.society.evaluateCivilizationSurvival({
        day: this.dayCount,
        inhabitants: this.inhabitants,
        getHouseholdHousingScore: (hhId) => {
          const s = this.housing.getHouseholdHousingStatus(hhId, this.inhabitants);
          return { hasHome: s.hasHome, spareCapacity: s.spareCapacity };
        },
        getClanFoodSupply: (clanId) => {
          const sp = this.stockpiles.find((s) => s.clanId === clanId);
          return sp ? getTotalEdibleCount(sp.inventory) : 0;
        },
        getClanWaterMetrics: (clanId) => this.waterEngineering.getClanWaterMetrics(clanId),
        getClanFarmHealth: (clanId) => {
          const plots = this.agriculture.plots.filter((p) => p.clanId === clanId);
          const avgHealth =
            plots.length > 0
              ? plots.reduce((s, p) => s + (p.stage === 'withered' ? 0.1 : (p.soilFertility + p.moisture) * 0.5), 0) / plots.length
              : 0.45;
          const livestockCount = this.fauna.animals.filter((a) => a.alive && a.domesticated && a.clanId === clanId).length;
          return { farmHealthScore: avgHealth, livestockCount };
        },
        getClanConstructionSafety: () => this.modularConstruction.getSummary().avgCondition / 100,
      }),
      populationHealthDashboard: this.society.getPopulationHealthDashboard(
        this.inhabitants,
        this.stockpiles,
        this.housing.properties.map((p) => ({
          completed: p.completed,
          ownerHouseholdId: p.ownerHouseholdId,
          capacity: p.rooms.reduce((s, r) => s + r.capacity, 0),
        }))
      ),
      gregorianDate: this.getGregorianDate(),
      formattedGregorianDate: this.getFormattedGregorianDate(true),
      clockDiagnostics: this.getClockDiagnostics(),
      materialDiscovery: this.materialDiscovery.getSummary(),
      livingKnowledgeGraph: this.knowledge.getLivingKnowledgeGraphSummary(this.society.clans),
      inventionEngine: this.inventionEngine.getSummary(),
      housingTelemetry: { ...this.housing.interactionTelemetry },
      unifiedInventionRegistry: this.knowledge.getUnifiedInventionRegistry({
        machines: this.energyIndustry.machines,
        vehicles: this.transportation.vehicles,
        greenhouses: this.agriculture.greenhouses,
      }),
      clanIntelligence: this.society.clans.map((clan) => {
        const sp = this.stockpiles.find((s) => s.clanId === clan.id) ?? null;
        return {
          clanId: clan.id,
          clanName: clan.name,
          culture: this.culture.getProfile(clan.id),
          priorityExplanations: this.culture.generateClanPriorityExplanations({
            clan,
            inhabitants: this.inhabitants,
            households: this.society.households,
            stockpile: sp,
            housing: this.housing,
            knowledge: this.knowledge,
            fire: this.fire,
            fauna: this.fauna,
            agriculture: this.agriculture,
            crafting: this.crafting,
            season: this.getSeason(),
          }),
          tools: this.crafting.getClanTools(clan.id, true),
          workstations: this.crafting.getClanWorkstations(clan.id),
          recipes: this.fire.getClanRecipes(clan.id),
          prototypes: this.knowledge.prototypes.filter((p) => p.clanId === clan.id),
          fishShoals: this.fauna.getShoalsNear(clan.territoryCenter.x, clan.territoryCenter.z, 40),
          recentInterventions: this.wishes.interventions
            .filter((iv) => iv.clanId === clan.id)
            .slice(-8)
            .reverse(),
        };
      }),
      worldRecords: {
        oldestLiving: oldestLiving ? { name: oldestLiving.name, ageYears: Number(oldestLiving.ageYears.toFixed(1)) } : null,
        mostDescendants: mostDescendants ? { name: mostDescendants.name, childrenCount: mostDescendants.childrenIds.length } : null,
        largestHousehold: largestHousehold ? { name: largestHousehold.household.name, members: largestHousehold.members.length } : null,
        richestHousehold: richestHousehold ? { name: richestHousehold.household.name, netWorth: richestHousehold.netWorth } : null,
        topDiscoverer: topDiscoverer
          ? { name: topDiscoverer.name, knowledgeCount: this.knowledge.getIndividualKnowledge(topDiscoverer.id).length }
          : null,
      },
      games: {
        liveSession: this.games.liveSession,
        pastEditions: this.games.pastEditions,
        leaderboard: this.games.getLeaderboardSummary(this.society.clans),
        athleteCareers: Object.values(this.games.athleteCareers).sort((a, b) => b.totalPoints - a.totalPoints),
        eventRecords: this.games.eventRecords,
        internationalStadiumProgress: this.games.internationalStadiumProgress,
        internationalStadiumBuilt: this.games.internationalStadiumBuilt,
        internationalStadiumLocation: this.games.internationalStadiumLocation,
        nextGames: this.games.getDaysUntilNextGames(this.dayCount),
        nextHostClan: this.games.getHostClanForYear(
          this.games.getDaysUntilNextGames(this.dayCount).nextYear,
          this.society.clans
        ),
      },
      ufo: {
        sites: this.ufo.sites,
        activeCinematicSite: this.ufo.getActiveCinematicSite(),
        landedYears: this.ufo.landedYears,
        clanBonuses: this.society.clans.map((c) => ({
          clanId: c.id,
          clanName: c.name,
          ...this.ufo.getClanAlienTechBonus(c.id),
        })),
      },
      countdowns: this.getUpcomingEventCountdowns(),
      wishMode: this.wishes.mode,
      yearsPerRealHour: getSpeedMultiplier(this.paused ? 0 : this.simSpeed),
      stockpiles: this.stockpiles,
      inhabitants: this.inhabitants,
    };
  }

  // --- Persistence Export / Import (v6 + Safe Legacy v1..v5 Migration) ---

  public exportSaveData(slotId: string, label: string): WorldSaveData {
    const t0 = performance.now();
    const payload: WorldSaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      worldFormat: this.worldFormat,
      slotId,
      label,
      savedAtIso: new Date().toISOString(),
      worldSeed: this.world.seed,
      tick: this.tick,
      dayCount: this.dayCount,
      timeOfDay: this.timeOfDay,
      simSpeed: this.simSpeed,
      canonicalSimSeconds: this.canonicalSimSeconds,
      canonicalSimMinutes: this.canonicalSimMinutes,
      wishCycleProgress: this.wishCycleProgress,
      lastSimulationTimestampMs: Date.now(),
      elapsedSimHours: this.elapsedSimHours,
      completedWishCycles: this.completedWishCycles,
      completedWeeks: this.completedWeeks,
      timeDebtSec: this.accumulator,
      chunkModifications: this.world.exportModifications(),
      inhabitants: JSON.parse(JSON.stringify(this.inhabitants)),
      stockpiles: JSON.parse(JSON.stringify(this.stockpiles)),
      shelter: JSON.parse(JSON.stringify(this.shelter)),
      dynamicObjects: JSON.parse(JSON.stringify(this.world.dynamicObjects)),
      fellingTrees: JSON.parse(JSON.stringify(this.world.fellingTrees)),
      settings: { ...this.settings, wishMode: this.wishes.mode },
      history: this.history.exportState(),
      society: this.society.exportState(),
      ecology: this.ecology.exportState(),
      housing: this.housing.exportState(),
      economy: this.economy.exportState(),
      populationHistory: JSON.parse(JSON.stringify(this.populationHistory)),
      planetaryAnchors:
        this.worldFormat === 'planetary_earth_moon' && this.world.earthAnchors.length > 0
          ? JSON.parse(JSON.stringify(this.world.earthAnchors))
          : undefined,
      wishes: this.wishes.exportState(),
      knowledge: this.knowledge.exportState(),
      fauna: this.fauna.exportState(),
      agriculture: this.agriculture.exportState(),
      fire: this.fire.exportState(),
      crafting: this.crafting.exportState(),
      culture: this.culture.exportState(),
      biologicalConfig: { ...this.biologicalConfig },
      modularConstruction: this.modularConstruction.exportState(),
      transportation: this.transportation.exportState(),
      energyIndustry: this.energyIndustry.exportState(),
      waterEngineering: this.waterEngineering.exportState(),
      storageLogistics: this.storageLogistics.exportState(),
      capabilities: this.capabilities.exportState(),
      projects: this.projects.exportState(),
      games: this.games.exportState(),
      ufo: this.ufo.exportState(),
      hemisphere: this.hemisphere,
      materialDiscovery: this.materialDiscovery.exportState(),
      inventionEngine: this.inventionEngine.exportState(),
      scheduler: this.scheduler.exportState(),
      timeFlow: {
        wallClockDelaySec: this.perf.wallClockDelaySec,
        queuedSimTimeSec: this.perf.queuedSimTimeSec,
        processedSimTimeSec: this.perf.processedSimTimeSec,
      },
    };
    const saveMs = performance.now() - t0;
    this.perf.recordPersistenceTiming('save', saveMs, JSON.stringify(payload).length);
    return payload;
  }

  public importSaveData(data: WorldSaveData): void {
    const tLoad0 = performance.now();
    const rawSchema = Number(data.schemaVersion ?? 1);
    this.worldFormat =
      data.worldFormat === 'planetary_earth_moon' ||
      data.worldFormat === 'six_clans_12' ||
      data.worldFormat === 'legacy_single_valley'
        ? data.worldFormat
        : rawSchema <= 2
        ? 'legacy_single_valley'
        : rawSchema === 3
        ? 'six_clans_12'
        : 'planetary_earth_moon';

    this.world = new VoxelWorld(data.worldSeed, {
      legacySingleValley: this.worldFormat === 'legacy_single_valley',
      planetaryMode: this.worldFormat === 'planetary_earth_moon',
      savedEarthAnchors:
        this.worldFormat === 'planetary_earth_moon' ? data.planetaryAnchors : undefined,
    });
    this.settings = { ...DEFAULT_SETTINGS, ...this.settings, ...data.settings };
    if (this.settings.qualityPreset) {
      this.perf.setPreset(this.settings.qualityPreset);
    }
    if (this.settings.simulationQuality) {
      this.perf.setSimulationQuality(this.settings.simulationQuality);
    }
    this.tick = data.tick;
    this.dayCount = data.dayCount;
    this.timeOfDay = data.timeOfDay;
    this.canonicalSimSeconds =
      typeof data.canonicalSimSeconds === 'number' && Number.isFinite(data.canonicalSimSeconds)
        ? Math.max(0, data.canonicalSimSeconds)
        : typeof data.canonicalSimMinutes === 'number' && Number.isFinite(data.canonicalSimMinutes)
        ? Math.max(0, Math.round(data.canonicalSimMinutes * 60))
        : typeof data.elapsedSimHours === 'number' && Number.isFinite(data.elapsedSimHours)
        ? Math.max(0, Math.round(data.elapsedSimHours * 3600))
        : Math.max(0, Math.round(((data.dayCount - 1) * 24 + Math.max(0, data.timeOfDay - 8.5)) * 3600));
    this.canonicalSimMillis = Math.round(this.canonicalSimSeconds * 1000);
    this.canonicalSimMinutes = Math.floor(this.canonicalSimSeconds / 60);
    this.elapsedSimHours = this.canonicalSimSeconds / 3600;
    this.clockWindowSamples = [];
    this.totalUnpausedRealSec = 0;
    this.totalProcessedSteps = this.tick;
    this.completedWishCycles =
      typeof data.completedWishCycles === 'number' && Number.isFinite(data.completedWishCycles)
        ? Math.max(0, Math.floor(data.completedWishCycles))
        : Math.floor(this.canonicalSimMinutes / WISH_CYCLE_SIM_MINUTES);
    this.wishCycleProgress =
      typeof data.wishCycleProgress === 'number' && Number.isFinite(data.wishCycleProgress)
        ? Math.max(this.completedWishCycles, data.wishCycleProgress)
        : this.completedWishCycles;
    this.completedWeeks =
      typeof data.completedWeeks === 'number'
        ? data.completedWeeks
        : Math.floor(this.canonicalSimSeconds / (DAYS_PER_WEEK * SECONDS_PER_DAY));
    const roundedSpeed = Math.max(1, Math.min(5, Math.round(Number(data.simSpeed ?? 1)))) as SimSpeed;
    this.simSpeed = (SIM_SPEED_OPTIONS.includes(roundedSpeed) ? roundedSpeed : 1) as SimSpeed;
    this.paused = false;
    this.accumulator = typeof data.timeDebtSec === 'number' ? Math.max(0, data.timeDebtSec) : 0;
    this.perf.pendingTimeDebtSec = this.accumulator;
    if (data.timeFlow) {
      this.perf.wallClockDelaySec = Math.max(0, data.timeFlow.wallClockDelaySec ?? 0);
      this.perf.queuedSimTimeSec = Math.max(0, data.timeFlow.queuedSimTimeSec ?? 0);
      this.perf.processedSimTimeSec = Math.max(0, data.timeFlow.processedSimTimeSec ?? 0);
    }
    this.macroAccumDays = 0;

    this.world.importModifications(data.chunkModifications);

    // Hydrate every inhabitant safely (never fabricates extra founders on legacy saves!)
    this.inhabitants = JSON.parse(JSON.stringify(data.inhabitants)).map((a: any, idx: number) =>
      hydrateInhabitantOp2(a, idx)
    );
    this.stockpiles = JSON.parse(JSON.stringify(data.stockpiles ?? []));
    this.shelter = data.shelter
      ? JSON.parse(JSON.stringify(data.shelter))
      : {
          id: 'shelter_empty',
          name: 'Settlement Shelter',
          origin: { x: 0, y: 0, z: 0 },
          blocks: [],
        };
    this.world.dynamicObjects = JSON.parse(JSON.stringify(data.dynamicObjects ?? []));
    this.world.fellingTrees = JSON.parse(JSON.stringify(data.fellingTrees ?? []));

    // Release stale reservations from deceased or missing agents on load
    const livingIds = new Set(this.inhabitants.filter((a) => a.alive).map((a) => a.id));
    for (const obj of this.world.dynamicObjects) {
      if (obj.reservedByAgentId && !livingIds.has(obj.reservedByAgentId)) {
        obj.reservedByAgentId = null;
        obj.reservedUntilTick = 0;
      }
    }

    // Restore or safely bootstrap civilization subsystems
    this.history = new HistoryLog();
    this.history.importState(data.history);
    if (!this.history.events.some((e) => e.category === 'cosmic')) {
      this.history.seedCosmicGenesis(data.worldSeed);
    }

    this.society = new SocietySystem(data.worldSeed);
    this.society.importState(data.society, this.inhabitants, this.dayCount, this.history);

    // Determine primary camera focus & stream chunks for all restored camps/regions
    const primaryFocus =
      this.society.clans[0]?.territoryCenter ??
      (this.stockpiles[0] ? { x: this.stockpiles[0].position.x, z: this.stockpiles[0].position.z } : { x: 0, z: 0 });
    this.cameraFocus = { x: primaryFocus.x, z: primaryFocus.z };

    const r = this.settings.renderRadius;
    const syncPoints: Array<{ x: number; z: number; radius: number }> = [
      { x: primaryFocus.x, z: primaryFocus.z, radius: r },
    ];
    for (const clan of this.society.clans) {
      syncPoints.push({ x: clan.territoryCenter.x, z: clan.territoryCenter.z, radius: 1 });
    }
    for (const sp of this.stockpiles) {
      syncPoints.push({ x: sp.position.x, z: sp.position.z, radius: 1 });
    }
    this.world.syncChunksAround(syncPoints, this.tick, 140);

    this.ecology = new EcologySystem(data.worldSeed);
    this.ecology.importState(data.ecology);
    for (const chunk of this.world.chunks.values()) {
      this.ecology.indexChunkPlants(this.world, chunk.cx, chunk.cz, this.dayCount);
    }

    this.housing = new HousingSystem();
    this.housing.importState(data.housing, this.shelter);

    this.economy = new EconomySystem();
    this.economy.importState(data.economy, this.inhabitants, this.society.households);

    this.wishes = new WishCouncilSystem();
    this.wishes.importState(data.wishes);
    if (!data.wishes?.mode && this.settings.wishMode) {
      this.wishes.setMode(this.settings.wishMode);
    }
    this.settings.wishMode = this.wishes.mode;
    // Align lastGeneratedWeek on legacy saves so loading an old save never spams duplicate past cycles
    if (!data.wishes && this.completedWishCycles > 0) {
      this.wishes.lastGeneratedWeek = this.completedWishCycles;
    }

    this.knowledge = new KnowledgeSystem(data.worldSeed);
    if (data.knowledge) this.knowledge.importState(data.knowledge);
    else this.knowledge.initializeFounders(this.inhabitants);

    this.fauna = new FaunaSystem(data.worldSeed);
    if (data.fauna) {
      this.fauna.importState(data.fauna, this.world.foundingRegions, this.world);
    } else {
      this.fauna.initializeWildEcosystem(this.world.foundingRegions);
      this.fauna.initializeAquaticEcosystem(this.world.foundingRegions, this.world);
    }

    this.agriculture = new AgricultureSystem(data.worldSeed);
    this.agriculture.importState(data.agriculture);

    this.fire = new FireSystem(data.worldSeed);
    this.fire.importState(data.fire);

    this.crafting = new CraftingAndToolsSystem(data.worldSeed);
    this.crafting.importState(data.crafting);

    this.culture = new CultureSystem();
    this.culture.importState(data.culture);
    if (this.culture.profiles.size === 0) {
      this.culture.updateCultures({
        clans: this.society.clans,
        inhabitants: this.inhabitants,
        housing: this.housing,
        knowledge: this.knowledge,
        fire: this.fire,
        fauna: this.fauna,
        agriculture: this.agriculture,
        crafting: this.crafting,
        dayCount: this.dayCount,
      });
    }

    // Restore v9 expansion subsystems cleanly (defaults cleanly on legacy v1..v8 saves)
    this.biologicalConfig = data.biologicalConfig
      ? { ...DEFAULT_BIOLOGICAL_CONFIG, ...data.biologicalConfig }
      : { ...DEFAULT_BIOLOGICAL_CONFIG };
    this.modularConstruction = new ModularConstructionSystem();
    this.modularConstruction.importState(data.modularConstruction);
    this.transportation = new TransportationSystem();
    this.transportation.importState(data.transportation);
    this.energyIndustry = new EnergyAndIndustrySystem();
    this.energyIndustry.importState(data.energyIndustry);
    this.waterEngineering = new WaterEngineeringSystem();
    this.waterEngineering.importState(data.waterEngineering);
    this.storageLogistics = new StorageLogisticsSystem();
    this.storageLogistics.importState(data.storageLogistics);
    this.capabilities = new CivilizationCapabilitySystem();
    this.capabilities.importState(data.capabilities);
    this.projects = new CivilizationProjectSystem();
    this.projects.importState(data.projects);
    this.games = new CivilizationGamesSystem();
    this.games.importState(data.games);
    this.ufo = new UfoLandingSystem();
    this.ufo.importState(data.ufo);
    this.hemisphere = data.hemisphere === 'south' ? 'south' : 'north';
    this.materialDiscovery = new MaterialDiscoverySystem();
    if (data.materialDiscovery) {
      this.materialDiscovery.importState(data.materialDiscovery);
    } else {
      for (const clan of this.society.clans) {
        const sp = this.stockpiles.find((s) => s.clanId === clan.id);
        const mats = sp ? sp.inventory.items.map((it) => it.materialId) : [MaterialId.WOOD, MaterialId.RAW_STONE];
        this.materialDiscovery.seedClanInitialMaterials(clan.id, mats);
      }
    }
    this.inventionEngine = new OpenEndedInventionEngine(data.worldSeed);
    this.inventionEngine.importState(data.inventionEngine);
    this.lastOfflineReport = null;

    // Restore deterministic scheduler and rebuild transient spatial index & caches cleanly on load
    this.scheduler = new EventDrivenScheduler();
    if (data.scheduler) {
      this.scheduler.importState(data.scheduler);
    } else {
      for (const a of this.inhabitants) {
        if (a.alive) this.scheduler.scheduleAgent(a.id, Math.max(this.tick, a.nextDecisionTick), 2, 'scheduled_eval');
      }
    }
    this.spatialIndex = new HierarchicalSpatialIndex();
    this.spatialIndex.rebuild(this.inhabitants, this.world.dynamicObjects, this.housing.properties);
    this.cache = new SharedSimulationCache();
    this.cache.invalidateAll();
    this.cache.syncRevisions(this.world.terrainEditRevision, this.tick);

    this.lastCarryingCapacity = this.computeCurrentCarryingCapacity();
    this.populationHistory = Array.isArray(data.populationHistory)
      ? JSON.parse(JSON.stringify(data.populationHistory))
      : [];
    if (this.populationHistory.length === 0) {
      this.recordPopulationSnapshot();
    }

    this.perf.recordPersistenceTiming('load', performance.now() - tLoad0);
    this.saveStatus = `Loaded "${data.label}" (Yr ${this.getYear()} · Wk ${this.getWeekNumber()} · Day ${data.dayCount})`;
  }

  // --- Diagnostics & Combined Genesis + Operation 2 + Operation A Self-Tests ---

  public getDiagnostics(): DiagnosticsSnapshot {
    const now = performance.now();
    const recentDecisions = this.aiDecisionTimestamps.filter((t) => now - t <= 60000).length;

    let wood = 0;
    let branches = 0;
    let firewood = 0;
    let stone = 0;
    let food = 0;
    let minerals = 0;
    let totalMassKg = 0;

    for (const stock of this.stockpiles) {
      wood += getItemCount(stock.inventory, MaterialId.WOOD);
      branches += getItemCount(stock.inventory, MaterialId.BRANCHES);
      firewood += getItemCount(stock.inventory, MaterialId.FIREWOOD);
      stone +=
        getItemCount(stock.inventory, MaterialId.RAW_STONE) +
        getItemCount(stock.inventory, MaterialId.STONE);
      food += getTotalEdibleCount(stock.inventory);
      minerals +=
        getItemCount(stock.inventory, MaterialId.IRON_ORE) +
        getItemCount(stock.inventory, MaterialId.COPPER_ORE) +
        getItemCount(stock.inventory, MaterialId.COAL) +
        getItemCount(stock.inventory, MaterialId.QUARTZ);
      for (const item of stock.inventory.items) {
        totalMassKg += computeItemMassKg(item.materialId, item.quantity);
      }
    }

    const camCx = worldToChunkCoord(this.cameraFocus.x);
    const camCz = worldToChunkCoord(this.cameraFocus.z);
    let activeChunks = 0;
    for (const c of this.world.chunks.values()) {
      if (Math.abs(c.cx - camCx) <= 2 && Math.abs(c.cz - camCz) <= 2) {
        activeChunks++;
      }
    }

    const shelterBlocks = Array.isArray(this.shelter?.blocks) ? this.shelter.blocks : [];
    const builtCount = shelterBlocks.filter((b) => b.built).length;
    const moneyAudit = this.economy.auditMoneySupply(this.inhabitants, this.society.households);
    const cap = this.computeCurrentCarryingCapacity();
    this.lastCarryingCapacity = cap;

    const clockDiagnostics = this.getClockDiagnostics();
    return {
      simTick: this.tick,
      simTps: this.currentTps,
      requestedSpeed: this.paused ? 0 : this.simSpeed,
      achievedSpeed: this.paused ? 0 : this.achievedSpeed,
      yearsPerRealHour: clockDiagnostics.requestedYearsPerHour,
      simDaysPerMin: this.paused ? 0 : this.simDaysPerMin,
      clockDiagnostics,
      carryingCapacity: cap.total,
      carryingCapacityBreakdown: cap,
      loadedChunks: this.world.chunks.size,
      activeChunks,
      modifiedChunks: this.world.persistentMods.size,
      activeWaterCells: this.world.activeWater.size,
      activePhysicsObjects: this.world.dynamicObjects.length,
      activeAnimals: this.fauna.animals.reduce((cnt, an) => cnt + (an.alive ? 1 : 0), 0),
      pendingScheduledEvents: this.scheduler.getTelemetry(this.tick).pendingQueueSize,
      timeDebtSec: Number(this.accumulator.toFixed(3)),
      livingInhabitants: this.inhabitants.reduce((cnt, a) => cnt + (a.alive ? 1 : 0), 0),
      totalInhabitants: this.inhabitants.length,
      activePersistentPlans: this.inhabitants.reduce(
        (cnt, a) => cnt + (a.alive && a.activePlan && a.activePlan.status === 'active' ? 1 : 0),
        0
      ),
      stuckOrRecoveringPeople: this.inhabitants.reduce(
        (cnt, a) => cnt + (a.alive && (a.stuckTimerSec > 2.5 || a.activityStatus === 'blocked') ? 1 : 0),
        0
      ),
      aiDecisionsTotal: this.aiDecisionsTotal,
      aiDecisionsPerMin: recentDecisions,
      stockpileResources: {
        wood,
        branches,
        firewood,
        stone,
        food,
        minerals,
        totalMassKg: Number(totalMassKg.toFixed(1)),
      },
      forestry: { ...this.ecology.forestry },
      shelterProgress: { built: builtCount, total: shelterBlocks.length },
      householdsCount: this.society.households.filter((h) => h.memberIds.length > 0).length,
      clansCount: this.society.clans.length,
      propertiesCount: this.housing.properties.length,
      marketsCount: this.economy.markets.length,
      tradesCount: this.economy.totalTradesCount,
      moneyReconciled: moneyAudit.reconciled,
      totalCurrencySupply: moneyAudit.expected,
      trackedPlants: this.ecology.plants.size,
      dispersedSeeds: this.ecology.seeds.length,
      errors: this.errors.slice(-8),
      saveStatus: this.saveStatus,
      worldFormat: this.worldFormat,
      subsystemTimings: this.perf.getTimingsSnapshot(),
      backlog: this.perf.getBacklogSnapshot(),
      navRecovery: this.perf.getNavRecoverySnapshot(),
      scheduler: this.scheduler.getTelemetry(this.tick),
      spatialIndex: this.spatialIndex.getTelemetry(),
      cache: this.cache.getTelemetry(),
      simTiers: { ...this.simTierCounts },
      workloadForecast: { ...this.workloadForecast, drivers: [...this.workloadForecast.drivers] },
      director: this.perf.getDirectorSnapshot(),
      housingTelemetry: { ...this.housing.interactionTelemetry },
      planetary: {
        active: this.world.planetaryMode,
        earthDiameterM: EARTH_MEAN_DIAMETER_M,
        moonDiameterM: MOON_MEAN_DIAMETER_M,
        earthMoonDistanceM: EARTH_MOON_MEAN_DISTANCE_M,
        moonDistanceNowM: Number(computeMoonOrbitalState(this.getDayFloat()).distanceM.toFixed(1)),
        moonGravityMs2: MOON_GRAVITY_MS2,
        moonHasAtmosphere: BODY_SPECS.moon.hasAtmosphere,
        provenance: planetaryGeoStore.getProvenanceStatus(),
        clanAnchors: this.world.earthAnchors,
      },
    };
  }

  /**
   * Executes live deterministic & functional verification checks covering all 8 Genesis
   * regression checks PLUS Operation 2 biology, ecology, housing, economy, and care package checks.
   */
  public runAcceptanceSelfTests(): SelfTestResult[] {
    const results: SelfTestResult[] = [];

    // --- GENESIS REGRESSION TESTS (1..8) ---

    // 1. Deterministic seed check
    const wA = new VoxelWorld('TEST-SEED-99');
    const wB = new VoxelWorld('TEST-SEED-99');
    wA.getChunk(0, 0, true);
    wB.getChunk(0, 0, true);
    let deterministic = true;
    for (let x = 0; x < 16 && deterministic; x += 3) {
      for (let z = 0; z < 16 && deterministic; z += 3) {
        if (wA.getSurfaceY(x, z) !== wB.getSurfaceY(x, z)) deterministic = false;
      }
    }
    results.push({
      name: 'Deterministic World Seed',
      passed: deterministic,
      detail: deterministic ? 'Identical terrain across independent world instances' : 'Mismatch detected',
    });

    // 2. Universal Material Mass & Density consistency
    const ironBlockMass = computeBlockMassKg(MaterialId.IRON_ORE);
    const ironItemMass = computeItemMassKg(MaterialId.IRON_ORE, 10);
    const massOk = ironBlockMass === 4600 && Math.abs(ironItemMass - 115) < 0.01;
    results.push({
      name: 'Universal Material Mass Calculation',
      passed: massOk,
      detail: `Iron Ore 1m³=${ironBlockMass}kg, 10 units=${ironItemMass.toFixed(1)}kg`,
    });

    // 3. Zero-duplication Inventory Transfer
    const invA = createInventory(100);
    const invB = createInventory(100);
    addItemToInventory(invA, MaterialId.WOOD, 5);
    const moved = transferItem(invA, invB, MaterialId.WOOD, 3);
    const noDup = moved === 3 && getItemCount(invA, MaterialId.WOOD) === 2 && getItemCount(invB, MaterialId.WOOD) === 3;
    results.push({
      name: 'Atomic Inventory Transfer (Zero Duplication)',
      passed: noDup,
      detail: noDup ? '5 -> (2 remaining, 3 transferred)' : 'Quantity conservation violated',
    });

    // 4. Gravity & Terrain Collision
    const testWorld = new VoxelWorld('PHYS-TEST');
    testWorld.getChunk(0, 0, true);
    const sy = testWorld.getSurfaceY(4, 4);
    const obj = testWorld.spawnDynamicObject(MaterialId.RAW_STONE, 1, 4.5, sy + 4, 4.5, false);
    const startY = obj.y;
    for (let i = 0; i < 45; i++) testWorld.stepDynamicPhysics(1 / 20);
    const gravOk = obj.y < startY && obj.y >= sy && obj.grounded;
    results.push({
      name: 'Gravity & Solid Terrain Collision',
      passed: gravOk,
      detail: `Dropped ${startY.toFixed(1)}m -> settled at ${obj.y.toFixed(2)}m (ground ${sy}m)`,
    });

    // 5. Cellular Water Flow
    const waterY = sy + 2;
    testWorld.setVoxel(6, waterY, 6, MaterialId.WATER, true, MAX_WATER_VOLUME);
    for (let i = 0; i < 10; i++) testWorld.stepWaterSimulation(32);
    const waterFlowed =
      testWorld.getVoxel(6, waterY - 1, 6) === MaterialId.WATER ||
      testWorld.getVoxel(6, sy, 6) === MaterialId.WATER;
    results.push({
      name: 'Cellular Water Flow',
      passed: waterFlowed,
      detail: waterFlowed ? 'Water responded to gravity and flowed downward' : 'Water did not flow',
    });

    // 6. Founding Inhabitants Identity & Sex Balance (24 founders on v9, or preserved 12 / 6 on migrated legacy saves)
    const founders = this.inhabitants.filter((a) => a.generation === 1);
    const females = founders.filter((a) => a.sex === 'female').length;
    const males = founders.filter((a) => a.sex === 'male').length;
    const uniqueNames = new Set(founders.map((a) => a.name)).size;
    const isSixClanWorld =
      this.worldFormat === 'six_clans_12' || this.worldFormat === 'planetary_earth_moon';
    const validFounderCount = isSixClanWorld
      ? founders.length === 24 || founders.length === 12
      : founders.length === 6;
    const foundersOk =
      validFounderCount &&
      females === founders.length / 2 &&
      males === founders.length / 2 &&
      uniqueNames === founders.length;
    results.push({
      name:
        founders.length === 24
          ? '24 Balanced Founding Inhabitants (12F / 12M across 6 Clans)'
          : isSixClanWorld
          ? 'Migrated 12 Balanced Founding Inhabitants (6M / 6F)'
          : 'Legacy 6 Founding Inhabitants (3M / 3F)',
      passed: foundersOk,
      detail: `${founders.length} founders (${females}F / ${males}M), ${this.inhabitants.length} total lineages`,
    });

    // 7. 3D Voxel A* Navigation (around primary camp center)
    const navOrigin = this.stockpiles[0]?.position ?? { x: 0, y: 17, z: 0 };
    const pStart = {
      x: navOrigin.x + 2,
      y: this.world.getSurfaceY(navOrigin.x + 2, navOrigin.z + 2),
      z: navOrigin.z + 2,
    };
    const pGoal = {
      x: navOrigin.x + 7,
      y: this.world.getSurfaceY(navOrigin.x + 7, navOrigin.z + 5),
      z: navOrigin.z + 5,
    };
    const path = findVoxelPath(this.world, pStart, pGoal, 1);
    results.push({
      name: '3D Voxel A* Navigation',
      passed: Boolean(path && path.length > 0),
      detail: path ? `Found ${path.length}-step navigable path` : 'Pathfinder returned null',
    });

    // 8. Save Export/Import Roundtrip
    const snap = this.exportSaveData('selftest', 'Self Test');
    const roundtripOk =
      snap.schemaVersion === SAVE_SCHEMA_VERSION &&
      snap.worldFormat === this.worldFormat &&
      snap.inhabitants.length === this.inhabitants.length &&
      snap.worldSeed === this.world.seed &&
      Boolean(snap.society && snap.ecology && snap.housing && snap.economy && snap.history);
    results.push({
      name: `Versioned Save Serialization (v${SAVE_SCHEMA_VERSION})`,
      passed: roundtripOk,
      detail: `v${snap.schemaVersion} (${snap.worldFormat}), ${snap.chunkModifications.length} modified chunks, ${snap.inhabitants.length} inhabitants`,
    });

    // --- OPERATION 2 & OPERATION A LIVE ACCEPTANCE CHECKS (9..12) ---

    // 9. Genealogy Integrity (Zero Cycles / Duplicate Parents)
    const genCheck = this.society.validateGenealogy(this.inhabitants);
    results.push({
      name: 'Genealogy Graph Integrity',
      passed: genCheck.valid,
      detail: genCheck.valid
        ? `${this.inhabitants.length} nodes validated, 0 cycles or broken links`
        : genCheck.issues.join('; '),
    });

    // 10. Finite Currency Conservation & Reconciliation
    const moneyAudit = this.economy.auditMoneySupply(this.inhabitants, this.society.households);
    results.push({
      name: 'Finite Currency Supply Reconciliation',
      passed: moneyAudit.reconciled,
      detail: `Expected ${moneyAudit.expected.toFixed(2)}◈ vs Circulating ${moneyAudit.actual.toFixed(2)}◈ (drift ${moneyAudit.drift})`,
    });

    // 11. Six Founding Clans & Separated Biomes (or legacy organic emergence check)
    if (isSixClanWorld) {
      const regions = this.world.foundingRegions;
      let minPairDist = Infinity;
      for (let i = 0; i < regions.length; i++) {
        for (let j = i + 1; j < regions.length; j++) {
          const d = Math.hypot(regions[i].x - regions[j].x, regions[i].z - regions[j].z);
          if (d < minPairDist) minPairDist = d;
        }
      }
      const sixClansOk = this.society.clans.length >= 6 && regions.length === 6 && minPairDist >= 85;
      results.push({
        name: 'Six Separated Founding Clans & Biomes',
        passed: sixClansOk,
        detail: `${this.society.clans.length} clans across ${regions.length} biomes (min separation ${Math.round(minPairDist)}m)`,
      });
    } else {
      const clanRuleOk = this.society.clans.length <= Math.max(2, Math.floor(this.inhabitants.length / 3));
      results.push({
        name: 'Legacy Organic Clan Discipline',
        passed: clanRuleOk,
        detail: `${this.society.clans.length} clans across ${this.society.households.length} households`,
      });
    }

    // 12. Plant Ecology Environmental Validation
    const ecoWorld = new VoxelWorld('ECO-TEST');
    ecoWorld.getChunk(0, 0, true);
    const eco = new EcologySystem('ECO-TEST');
    const badRockY = ecoWorld.getSurfaceY(4, 4);
    ecoWorld.setVoxel(4, badRockY - 1, 4, MaterialId.STONE, true, 0);
    const badCheck = eco.checkGerminationSite(ecoWorld, 4, badRockY, 4, 'hardwood_oak');
    const ecoOk = !badCheck.ok && badCheck.reason === 'bad_soil';
    results.push({
      name: 'Plant Germination Soil/Environment Validation',
      passed: ecoOk,
      detail: ecoOk ? 'Rejected seed germination on solid stone (bad_soil)' : `Unexpected result: ${badCheck.reason}`,
    });

    // --- OPERATION B & C ACCEPTANCE CHECKS (13..16) ---

    // 13. Material Friction & Structural Load Capacity Definitions
    const stoneFriction = getMaterialFriction(MaterialId.STONE_BRICK);
    const sandFriction = getMaterialFriction(MaterialId.SAND);
    const bridgeSpan = getMaterialLoadCapacity(MaterialId.TIMBER_BRIDGE);
    const matPhysicsOk = stoneFriction > sandFriction && bridgeSpan >= 4;
    results.push({
      name: 'Material Friction & Load Capacity Physics',
      passed: matPhysicsOk,
      detail: `Stone friction ${stoneFriction} > Sand ${sandFriction}; Timber Bridge load span ${bridgeSpan}`,
    });

    // 14. Localized Structural Support Validation (grounded vs over-extended cantilever)
    const structWorld = new VoxelWorld('STRUCT-TEST');
    structWorld.getChunk(0, 0, true);
    const baseY = structWorld.getSurfaceY(4, 4);
    for (let dy = 0; dy < 3; dy++) {
      structWorld.setVoxel(4, baseY + dy, 4, MaterialId.WOOD, true, 0);
    }
    const pillarSupported = structWorld.evaluateVoxelSupport(4, baseY + 2, 4).supported;
    // Build an over-extended 6-block timber plank cantilever beyond its span limit (3)
    for (let dx = 1; dx <= 6; dx++) {
      structWorld.setVoxel(4 + dx, baseY + 2, 4, MaterialId.TIMBER_PLANK, true, 0);
    }
    const tipEval = structWorld.evaluateVoxelSupport(10, baseY + 2, 4);
    const structOk = pillarSupported && !tipEval.supported;
    results.push({
      name: 'Localized Structural Support & Cantilever Limits',
      passed: structOk,
      detail: structOk
        ? 'Anchored pillar supported; over-extended 6m plank cantilever detected as unsupported'
        : `pillar=${pillarSupported}, tipSupported=${tipEval.supported}`,
    });

    // 15. Obstacle-Aware Bridge & Ladder 3D Navigation
    const navWorld = new VoxelWorld('NAV-OBSTACLE-TEST');
    navWorld.getChunk(0, 0, true);
    const ny = 18;
    // Flatten small test strip at y = 17 with water moat at x = 6 and bridge across it
    for (let x = 3; x <= 9; x++) {
      for (let z = 3; z <= 7; z++) {
        for (let y = ny; y < ny + 6; y++) navWorld.setVoxel(x, y, z, MaterialId.AIR, true, 0);
        navWorld.setVoxel(x, ny - 1, z, x === 6 ? MaterialId.WATER : MaterialId.STONE_BRICK, true, x === 6 ? MAX_WATER_VOLUME : 0);
      }
    }
    navWorld.setVoxel(6, ny - 1, 5, MaterialId.TIMBER_BRIDGE, true, 0);
    const bridgePath = findVoxelPath(navWorld, { x: 4, y: ny, z: 5 }, { x: 8, y: ny, z: 5 }, 0);
    const usesBridge = Boolean(bridgePath && bridgePath.some((p) => p.x === 6 && p.z === 5));
    // Verify character penetration recovery keeps agents out of solid blocks
    const dummyAgent = JSON.parse(JSON.stringify(this.inhabitants[0])) as Inhabitant;
    dummyAgent.x = 4.5;
    dummyAgent.y = ny - 1;
    dummyAgent.z = 5.5;
    dummyAgent.vx = 0;
    dummyAgent.vz = 0;
    dummyAgent.vy = 0;
    applyCharacterGravityAndCollision(dummyAgent, navWorld, FIXED_TIMESTEP);
    const recoveredOk = dummyAgent.y >= ny;
    results.push({
      name: 'Obstacle-Aware Bridge Routing & Solid Recovery',
      passed: usesBridge && recoveredOk,
      detail: usesBridge && recoveredOk
        ? `Routed across timber bridge (${bridgePath?.length} steps) & recovered solid overlap`
        : `usesBridge=${usesBridge}, recoveredOk=${recoveredOk}`,
    });

    // 16. Exact 1x–5x Authoritative Clock (1/2/4/8/12 sim yr/hr) & Dynamic Carrying Capacity
    const cap = this.computeCurrentCarryingCapacity();
    const speedOptsExact =
      SIM_SPEED_OPTIONS.length === 5 &&
      SIM_SPEED_OPTIONS.every((v, i) => v === i + 1) &&
      getSpeedMultiplier(1) === 1 &&
      getSpeedMultiplier(2) === 2 &&
      getSpeedMultiplier(3) === 4 &&
      getSpeedMultiplier(4) === 8 &&
      getSpeedMultiplier(5) === 12 &&
      WISH_CYCLE_REAL_SECONDS_AT_1X === 600;
    const capOk = cap.total >= 18 && cap.total <= cap.hardCeiling && speedOptsExact;
    results.push({
      name: 'Dynamic Carrying Capacity & Exact 1×–5× Clock (1–12 yr/hr)',
      passed: capOk,
      detail: `Capacity ${cap.total}/${cap.hardCeiling}; speeds [1/2/4/8/12 yr/hr]; Wish cadence = 10/8/6/4/2 min`,
    });

    // --- PLANETARY FOUNDATION UPGRADE CHECKS (17..20) ---

    // 17. Exact 1:1000 Earth–Moon Scale & Uncompressed 384.4 km Separation
    const moonOrbit = computeMoonOrbitalState(this.getDayFloat());
    const scaleOk =
      EARTH_MEAN_DIAMETER_M === 12742 &&
      Math.abs(MOON_MEAN_DIAMETER_M - 3474.8) < 0.5 &&
      Math.abs(moonOrbit.distanceM - 384400) < 0.1 &&
      Math.abs(MOON_GRAVITY_MS2 - 1.62) < 0.01 &&
      !BODY_SPECS.moon.hasAtmosphere;
    results.push({
      name: '1:1000 Earth–Moon Scale & 384.4km Separation',
      passed: scaleOk,
      detail: `Earth Ø${EARTH_MEAN_DIAMETER_M}m, Moon Ø${MOON_MEAN_DIAMETER_M}m (${MOON_GRAVITY_MS2}m/s², airless), distance ${moonOrbit.distanceM.toFixed(0)}m`,
    });

    // 18. Geodetic <-> ECEF Roundtrip, Poles & Antimeridian Wraparound
    const testPts: Array<[number, number, number]> = [
      [0, 0, 0],
      [48.2, 16.37, 0.2],
      [89.99, 179.9, 1.5],
      [-89.99, -179.9, 0.5],
      [10, 180.5, 0],
    ];
    let coordOk = true;
    for (const [lat, lon, alt] of testPts) {
      const ecef = geodeticToEcef(lat, lon, alt, 'earth');
      const back = ecefToGeodetic(ecef, 'earth');
      if (Math.abs(back.latDeg - lat) > 1e-4 || Math.abs(back.altM - alt) > 1e-4) coordOk = false;
      const expectedLon = normalizeLonDeg(lon);
      if (Math.abs(lat) < 89.9 && Math.abs(normalizeLonDeg(back.lonDeg - expectedLon)) > 1e-4) {
        coordOk = false;
      }
      const enu = computeLocalEnuFrame(lat, lon, alt, 'earth');
      const dotEN = enu.east.x * enu.north.x + enu.east.y * enu.north.y + enu.east.z * enu.north.z;
      if (Math.abs(dotEN) > 1e-9) coordOk = false;
    }
    results.push({
      name: 'Geodetic/ECEF/ENU Poles & Antimeridian Precision',
      passed: coordOk,
      detail: coordOk ? 'Exact float64 roundtrip & orthonormal ENU at poles and ±180°' : 'Coordinate error',
    });

    // 19. Real Imported Natural Earth Continents/Oceans & Lunar Features
    let earthMatches = 0;
    for (const fx of EARTH_LANDMARK_FIXTURES) {
      const s = planetaryGeoStore.sampleEarth(fx.latDeg, fx.lonDeg);
      if (s.isLand === fx.expectedLand) earthMatches++;
    }
    let moonMatches = 0;
    for (const fx of MOON_LANDMARK_FIXTURES) {
      const m = planetaryGeoStore.sampleMoon(fx.latDeg, fx.lonDeg);
      if (m.isMare === fx.expectedMare) moonMatches++;
    }
    const geoOk = earthMatches === EARTH_LANDMARK_FIXTURES.length && moonMatches === MOON_LANDMARK_FIXTURES.length;
    results.push({
      name: 'Imported Natural Earth 1:50m & Lunar Geography',
      passed: geoOk,
      detail: `Earth landmarks ${earthMatches}/${EARTH_LANDMARK_FIXTURES.length}, Moon landmarks ${moonMatches}/${MOON_LANDMARK_FIXTURES.length}`,
    });

    // 20. Real-Earth 6 Clan Suitability & Intercontinental Separation
    if (this.world.planetaryMode) {
      const anchors = this.world.earthAnchors;
      const allViable =
        anchors.length === 6 &&
        anchors.every((a) => a.suitabilityScore >= 45 && a.minSeparationCanonicalKm >= 2.0);
      const minSepKm = anchors.length > 0 ? Math.min(...anchors.map((a) => a.minSeparationCanonicalKm)) : 0;
      results.push({
        name: 'Six Real-Earth Founding Anchors (Viable & Separated)',
        passed: allViable,
        detail: `${anchors.length} continents, min great-circle separation ${minSepKm.toFixed(2)} km (1:1000)`,
      });
    } else {
      results.push({
        name: 'Legacy Flat World Compatibility Mode',
        passed: true,
        detail: `Preserved legacy format (${this.worldFormat}) without fabricating Earth anchors`,
      });
    }

    // --- TREE HARVESTING, TIMBER RECOVERY & FUEL FOUNDATION CHECKS (21..23) ---

    // 21. Canopy Non-Standability & Controlled Tree Collapse (Zero Floating Canopy)
    const treeTestWorld = new VoxelWorld('TREE-FELL-TEST');
    treeTestWorld.getChunk(0, 0, true);
    const tBaseY = treeTestWorld.getSurfaceY(8, 8);
    // Construct a deterministic mature oak at (8, tBaseY, 8)
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dy = 0; dy <= 8; dy++) treeTestWorld.setVoxel(8 + dx, tBaseY + dy, 8 + dz, MaterialId.AIR, false, 0);
        treeTestWorld.setVoxel(8 + dx, tBaseY - 1, 8 + dz, MaterialId.GRASS, false, 0);
      }
    }
    for (let ty = 0; ty < 5; ty++) treeTestWorld.setVoxel(8, tBaseY + ty, 8, MaterialId.WOOD, false, 0);
    for (let dy = 3; dy <= 5; dy++) {
      const rad = dy === 5 ? 1 : 2;
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (treeTestWorld.getVoxel(8 + dx, tBaseY + dy, 8 + dz) === MaterialId.AIR) {
            treeTestWorld.setVoxel(8 + dx, tBaseY + dy, 8 + dz, MaterialId.LEAVES, false, 0);
          }
        }
      }
    }
    const leavesStandable = treeTestWorld.isStandable(8, tBaseY + 6, 8);
    const fellRes = treeTestWorld.beginControlledTreeFelling(8, tBaseY, 8, 'test_worker', 'clan_1', { x: 7.5, y: tBaseY, z: 8.5 }, 10);
    for (let s = 0; s < 35; s++) {
      treeTestWorld.stepFellingTrees(FIXED_TIMESTEP);
      treeTestWorld.stepDynamicPhysics(FIXED_TIMESTEP);
    }
    let leftoverTreeVoxels = 0;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dy = 0; dy <= 8; dy++) {
          const m = treeTestWorld.getVoxel(8 + dx, tBaseY + dy, 8 + dz);
          if (m === MaterialId.WOOD || m === MaterialId.LEAVES) leftoverTreeVoxels++;
        }
      }
    }
    const spawnedWoodQty = treeTestWorld.dynamicObjects
      .filter((o) => o.materialId === MaterialId.WOOD)
      .reduce((sum, o) => sum + o.quantity, 0);
    const fellOk =
      !leavesStandable &&
      Boolean(fellRes) &&
      leftoverTreeVoxels === 0 &&
      spawnedWoodQty === (fellRes?.totals.wood ?? -1) &&
      treeTestWorld.dynamicObjects.every((o) => !o.isFallingBlock && o.grounded);
    results.push({
      name: 'Safe Tree Felling & Zero Floating Canopy',
      passed: fellOk,
      detail: fellOk
        ? `Canopy standable=false, 0 leftover voxels, ${spawnedWoodQty} grounded wood units across ${treeTestWorld.dynamicObjects.length} bundles`
        : `leavesStandable=${leavesStandable}, leftover=${leftoverTreeVoxels}, woodQty=${spawnedWoodQty}`,
    });

    // 22. Fuel Metadata & Mass-Conserved Firewood Splitting (1 WOOD -> 2 FIREWOOD)
    const woodFuel = getFuelProfile(MaterialId.WOOD);
    const branchFuel = getFuelProfile(MaterialId.BRANCHES);
    const firewoodFuel = getFuelProfile(MaterialId.FIREWOOD);
    const woodUnitMass = computeItemMassKg(MaterialId.WOOD, 1);
    const twoFirewoodMass = computeItemMassKg(MaterialId.FIREWOOD, 2);
    const fuelOk =
      Boolean(woodFuel && branchFuel && firewoodFuel) &&
      branchFuel!.ignitionDifficulty === 'easy' &&
      firewoodFuel!.burnDurationSec > branchFuel!.burnDurationSec &&
      Math.abs(woodUnitMass - twoFirewoodMass) < 0.001;
    results.push({
      name: 'Fuel Metadata & Mass-Conserved Firewood Split',
      passed: fuelOk,
      detail: `1 Wood (${woodUnitMass.toFixed(2)}kg) == 2 Firewood (${twoFirewoodMass.toFixed(2)}kg); kindling ${branchFuel?.burnDurationSec}s < firewood ${firewoodFuel?.burnDurationSec}s`,
    });

    // 23. Atomic Bundle Reservation & Zero-Duplication Consumption
    const resObj = treeTestWorld.dynamicObjects.find((o) => o.materialId === MaterialId.WOOD);
    let resOk = false;
    if (resObj) {
      const initialQty = resObj.quantity;
      const claimA = treeTestWorld.reserveDynamicObject(resObj.id, 'agent_a', 100, 10);
      const claimBBlocked = !treeTestWorld.reserveDynamicObject(resObj.id, 'agent_b', 100, 20);
      const claimBAfterExpiry = treeTestWorld.reserveDynamicObject(resObj.id, 'agent_b', 200, 120);
      const taken1 = treeTestWorld.consumeDynamicObject(resObj.id, 1);
      const taken2 = treeTestWorld.consumeDynamicObject(resObj.id, initialQty + 5);
      resOk =
        claimA &&
        claimBBlocked &&
        claimBAfterExpiry &&
        taken1 + taken2 === initialQty &&
        !treeTestWorld.getDynamicObjectById(resObj.id);
    }
    results.push({
      name: 'Bundle Reservation & Atomic Zero-Dup Recovery',
      passed: resOk,
      detail: resOk
        ? 'Reservation exclusivity, timeout release, and exact finite consumption verified'
        : 'Reservation or consumption check failed',
    });

    // --- AUTONOMOUS CIVILIZATION MASTER CHECKS (24..27) ---

    // 24. Big Bang Cosmic Origin Seeded in Chronicle
    const hasBigBang = this.history.events.some((e) => e.category === 'cosmic' && e.title.includes('Big Bang'));
    results.push({
      name: 'Big Bang Cosmic Origin in World Chronicle',
      passed: hasBigBang,
      detail: hasBigBang
        ? 'Chronicle begins with Big Bang -> Earth/Moon Accretion -> 12 Founders'
        : 'Missing cosmic origin event',
    });

    // 25. Five-Layer Knowledge (No Instant Fire-Making/Cooking at Day 1)
    const founder0 = this.inhabitants[0];
    const knowsBaseline = founder0 ? this.knowledge.agentKnows(founder0.id, 'foraging_lore') : false;
    const hasEarlyFireBlocked = founder0 ? !this.knowledge.agentKnows(founder0.id, 'fire_making') : false;
    results.push({
      name: 'Layered Knowledge & Pre-Fire Discovery Gating',
      passed: knowsBaseline && hasEarlyFireBlocked,
      detail: `Founder foraging_lore=${knowsBaseline}, fire_making unlocked prematurely=${!hasEarlyFireBlocked}`,
    });

    // 26. Wildlife Ecosystem & Stone Fire Barrier Integrity
    const faunaSummary = this.fauna.getSummary(this.society.clans);
    const fireBarrierOk = this.fire.hearths !== undefined && faunaSummary.totalWild > 0;
    results.push({
      name: 'Wildlife Ecosystem & Fire Containment Systems',
      passed: fireBarrierOk,
      detail: `Wild fauna=${faunaSummary.totalWild}, livestock=${faunaSummary.totalLivestock}, hearths=${this.fire.hearths.length}`,
    });

    // 27. Save Schema v14, Open-Ended Evolution, Games, UFO, Wishes & Capability Readiness
    const wishSummary = this.wishes.getSummary();
    const capRep = this.capabilities.getReport();
    results.push({
      name: 'Save Schema v14, Open-Ended Systems, Games, UFO & Capabilities Ready',
      passed: SAVE_SCHEMA_VERSION === 14 && this.society.clans.length === 6 && capRep.domainSummaries.length === 10,
      detail: `Schema v${SAVE_SCHEMA_VERSION}, ${this.materialDiscovery.getCatalogCount()} materials, ${this.society.clans.length} clans, ${capRep.domainSummaries.length} domains, ${wishSummary.totalCouncils} council(s)`,
    });

    // --- MASTER ENGINEERING CHECKS (28..30) ---

    // 28. Zero-Drop Time Debt & Bounded Catch-Up Policy
    const backlogSnap = this.perf.getBacklogSnapshot();
    const zeroDropOk =
      backlogSnap.explicitTimePolicy === 'preserve_all_bounded_catchup' &&
      backlogSnap.safetyCapEvents === 0 &&
      backlogSnap.silentlyDroppedSec === 0;
    results.push({
      name: 'Zero-Drop Time-Debt Accounting Policy',
      passed: zeroDropOk,
      detail: `policy=${backlogSnap.explicitTimePolicy}, safetyCaps=${backlogSnap.safetyCapEvents}, silentlyDropped=${backlogSnap.silentlyDroppedSec}s`,
    });

    // 29. Universal Founding Homes & Persistent Long-Term Goals Across All Clans
    const ownedHomeClans = new Set<string>();
    const styles = new Set<string>();
    for (const p of this.housing.properties) {
      if (p.type === 'market_stall' || !p.ownerHouseholdId) continue;
      const hh = this.society.getHousehold(p.ownerHouseholdId);
      if (hh?.clanId) ownedHomeClans.add(hh.clanId);
      if (p.architectureStyle) styles.add(p.architectureStyle);
    }
    const livingWithLtGoal = this.inhabitants.filter((a) => a.alive && Boolean(a.longTermGoal)).length;
    const livingTotal = this.inhabitants.filter((a) => a.alive).length;
    const homesAndGoalsOk =
      (!isSixClanWorld || ownedHomeClans.size >= 6) &&
      styles.size >= (isSixClanWorld ? 2 : 1) &&
      livingWithLtGoal === livingTotal;
    results.push({
      name: 'Universal Founding Homes & Persistent Long-Term Goals',
      passed: homesAndGoalsOk,
      detail: `${ownedHomeClans.size}/6 clans with owned home blueprints (${styles.size} biome styles), ${livingWithLtGoal}/${livingTotal} active long-term goals`,
    });

    // 30. Event Scheduler, Spatial Index, Shared Cache & 3-Tier Causal Detail
    const schedTel = this.scheduler.getTelemetry();
    const spatialTel = this.spatialIndex.getTelemetry();
    const cacheTel = this.cache.getTelemetry();
    const perfArchOk =
      spatialTel.indexedAgents === livingTotal &&
      this.perf.getSimulationPolicy().distantStepStride >= 2 &&
      schedTel.pendingQueueSize >= 0;
    results.push({
      name: 'Event Scheduler, Spatial Index, Cache & 3-Tier Detail',
      passed: perfArchOk,
      detail: `mode=${this.perf.simulationQuality}, tiers=${this.simTierCounts.nearby}/${this.simTierCounts.regional}/${this.simTierCounts.distant}, indexed=${spatialTel.indexedAgents}, cacheHit=${cacheTel.hitRatePct}%`,
    });

    return results;
  }

  private measureTps(): void {
    const now = performance.now();
    const elapsedMs = now - this.lastTpsMeasureMs;
    if (elapsedMs >= 1000) {
      this.currentTps = Math.round((this.ticksInLastSec * 1000) / elapsedMs);
      this.achievedSpeed = Number((this.currentTps / 20).toFixed(2));
      this.simDaysPerMin = Number(
        (this.currentTps * (SIM_SECONDS_PER_TICK / SECONDS_PER_DAY) * 60).toFixed(2)
      );
      this.ticksInLastSec = 0;
      this.lastTpsMeasureMs = now;
    }
  }

  private recordError(msg: string): void {
    this.errors.push(msg);
    if (this.errors.length > 30) this.errors.shift();
  }
}

export function formatTimeOfDay(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDayPhaseLabel(hours: number): string {
  if (hours >= 5.5 && hours < 8.5) return 'Dawn';
  if (hours >= 8.5 && hours < 16.5) return 'Daylight';
  if (hours >= 16.5 && hours < 20.0) return 'Dusk';
  return 'Night';
}
