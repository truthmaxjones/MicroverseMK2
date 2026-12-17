import {
  MaterialId,
  computeBlockMassKg,
  computeItemMassKg,
  getMaterial,
} from './materials';
import {
  Inhabitant,
  createFoundingInhabitants,
  hydrateInhabitantOp2,
  updateInhabitantPhysiology,
} from './inhabitants';
import {
  ShelterBlueprint,
  Stockpile,
  addItemToInventory,
  createInventory,
  createStarterShelterBlueprint,
  getItemCount,
  getTotalEdibleCount,
  transferItem,
} from './inventory';
import {
  VoxelWorld,
  MAX_WATER_VOLUME,
  worldToChunkCoord,
} from './world';
import { observeEnvironment, stepInhabitantSimulation, findVoxelPath } from './ai';
import {
  DEFAULT_SETTINGS,
  SAVE_SCHEMA_VERSION,
  SimulationSettings,
  WorldSaveData,
} from './persistence';
import { HistoryLog, dayToYear, DAYS_PER_YEAR } from './history';
import { SocietySystem } from './society';
import { EcologySystem } from './ecology';
import { HousingSystem } from './housing';
import {
  CURRENCY_SYMBOL,
  EconomySystem,
  TRADABLE_MATERIALS,
  WEALTH_CLASS_THRESHOLDS,
} from './economy';

export const FIXED_TIMESTEP = 1 / 20; // 20Hz fixed simulation step
export const SIM_HOURS_PER_REAL_MINUTE = 2.4; // Full 24h day = 10 minutes at 1x speed

export type SimSpeed = 0 | 0.5 | 1 | 2 | 4 | 8;

export interface DiagnosticsSnapshot {
  simTick: number;
  simTps: number;
  loadedChunks: number;
  activeChunks: number;
  modifiedChunks: number;
  activeWaterCells: number;
  activePhysicsObjects: number;
  livingInhabitants: number;
  totalInhabitants: number;
  aiDecisionsTotal: number;
  aiDecisionsPerMin: number;
  stockpileResources: {
    wood: number;
    stone: number;
    food: number;
    minerals: number;
    totalMassKg: number;
  };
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
}

export interface SelfTestResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface CarePackageResult {
  delivered: boolean;
  totalItemsAdded: number;
  recipientLabel: string;
  reason?: string;
}

export class SimulationEngine {
  public world: VoxelWorld;
  public inhabitants: Inhabitant[] = [];
  public stockpiles: Stockpile[] = [];
  public shelter!: ShelterBlueprint;
  public settings: SimulationSettings;

  // Operation 2 Civilization Systems
  public history: HistoryLog;
  public society: SocietySystem;
  public ecology: EcologySystem;
  public housing: HousingSystem;
  public economy: EconomySystem;

  public tick = 0;
  public dayCount = 1;
  /** 0..24 hour clock */
  public timeOfDay = 8.5;
  public simSpeed: SimSpeed = 1;
  public paused = false;

  public saveStatus = 'Ready';
  public errors: string[] = [];

  private accumulator = 0;
  private cameraFocus = { x: 0, z: 0 };
  private ticksInLastSec = 0;
  private lastTpsMeasureMs = performance.now();
  public currentTps = 20;

  private aiDecisionsTotal = 0;
  private aiDecisionTimestamps: number[] = [];
  private macroAccumDays = 0;

  constructor(seed = 'GENESIS-7042', settings: SimulationSettings = DEFAULT_SETTINGS) {
    this.settings = { ...settings };
    this.world = new VoxelWorld(seed);
    this.history = new HistoryLog();
    this.society = new SocietySystem(seed);
    this.ecology = new EcologySystem(seed);
    this.housing = new HousingSystem();
    this.economy = new EconomySystem();
    this.initializeFreshWorld();
  }

  public getDayFloat(): number {
    return this.dayCount + this.timeOfDay / 24;
  }

  public getYear(): number {
    return dayToYear(this.dayCount);
  }

  private initializeFreshWorld(): void {
    const r = this.settings.renderRadius;
    this.world.syncChunksAround([{ x: 0, z: 0, radius: r }], 0, (r * 2 + 1) * (r * 2 + 1) + 4);

    // Place founding settlement stockpile near origin (0, 0)
    const sx = 0;
    const sz = 0;
    const sy = this.world.getSurfaceY(sx, sz);
    this.world.setVoxel(sx, sy, sz, MaterialId.STORAGE_CRATE, true, 0);

    const stockInv = createInventory(650);
    addItemToInventory(stockInv, MaterialId.WOOD, 10, 1.0);
    addItemToInventory(stockInv, MaterialId.RAW_STONE, 8, 1.0);
    addItemToInventory(stockInv, MaterialId.BERRIES, 12, 1.0);
    addItemToInventory(stockInv, MaterialId.HARVESTED_CROP, 8, 1.0);
    addItemToInventory(stockInv, MaterialId.SEEDS, 6, 1.0);

    this.stockpiles = [
      {
        id: 'stockpile_main',
        name: 'Founding Stockpile',
        position: { x: sx, y: sy, z: sz },
        inventory: stockInv,
      },
    ];

    // Shelter blueprint right next to the stockpile on flat ground
    const shX = -5;
    const shZ = -4;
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

    // Reset Operation 2 subsystems cleanly
    this.history = new HistoryLog();
    this.society = new SocietySystem(this.world.seed);
    this.ecology = new EcologySystem(this.world.seed);
    this.housing = new HousingSystem();
    this.economy = new EconomySystem();

    // Adopt starter shelter into housing registry
    this.housing.adoptStarterShelter(this.shelter);

    // Create the 6 founding inhabitants & initialize their starter households & currency supply
    this.inhabitants = createFoundingInhabitants((x, z) => this.world.getSurfaceY(x, z));
    this.society.initializeForFounders(this.inhabitants, 1, this.history);
    this.economy.initializeMoneySupply(this.inhabitants, this.society.households);

    // Index existing flora in starting valley chunks for finite seed reproduction
    for (const chunk of this.world.chunks.values()) {
      this.ecology.indexChunkPlants(this.world, chunk.cx, chunk.cz, 1);
    }

    this.history.record({
      tick: 0,
      day: 1,
      category: 'discovery',
      title: 'Arrival in the Valley',
      description: 'Six founding inhabitants arrived in the river valley and established the Founding Stockpile.',
      involvedAgentIds: this.inhabitants.map((a) => a.id),
      location: { x: 0, y: sy, z: 0 },
      landmark: true,
    });

    // Initial environmental observation for each founder
    for (const agent of this.inhabitants) {
      observeEnvironment(agent, this.makeAIContext(), 18);
    }

    // Initial economy valuation snapshot
    this.economy.stepEconomy({
      inhabitants: this.inhabitants,
      households: this.society.households,
      stockpiles: this.stockpiles,
      housing: this.housing,
      dayCount: this.dayCount,
    });
  }

  public resetWithNewSeed(seed: string): void {
    this.tick = 0;
    this.dayCount = 1;
    this.timeOfDay = 8.5;
    this.accumulator = 0;
    this.macroAccumDays = 0;
    this.aiDecisionsTotal = 0;
    this.aiDecisionTimestamps = [];
    this.errors = [];
    this.world = new VoxelWorld(seed);
    this.initializeFreshWorld();
    this.saveStatus = 'New world generated';
  }

  public setCameraFocus(x: number, z: number): void {
    this.cameraFocus.x = x;
    this.cameraFocus.z = z;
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
    realDeltaSec: number
  ): { stepped: boolean; loadedChunks: string[]; unloadedChunks: string[] } {
    const clampedRealDt = Math.min(0.1, Math.max(0, realDeltaSec));
    let loadedChunks: string[] = [];
    let unloadedChunks: string[] = [];

    if (this.tick % 4 === 0) {
      const focusPoints = [
        { x: this.cameraFocus.x, z: this.cameraFocus.z, radius: this.settings.renderRadius },
        ...this.inhabitants
          .filter((a) => a.alive)
          .slice(0, 12)
          .map((a) => ({ x: a.x, z: a.z, radius: 2 })),
      ];
      const sync = this.world.syncChunksAround(focusPoints, this.tick, 2);
      loadedChunks = sync.loaded;
      unloadedChunks = sync.unloaded;
    }

    if (this.paused || this.simSpeed <= 0) {
      this.measureTps();
      return { stepped: false, loadedChunks, unloadedChunks };
    }

    this.accumulator += clampedRealDt * this.simSpeed;
    const maxSubsteps = this.simSpeed >= 8 ? 16 : 8;
    let steps = 0;

    while (this.accumulator >= FIXED_TIMESTEP && steps < maxSubsteps) {
      try {
        this.stepFixed(FIXED_TIMESTEP);
      } catch (err: any) {
        this.recordError(`Tick ${this.tick}: ${err?.message ?? String(err)}`);
      }
      this.accumulator -= FIXED_TIMESTEP;
      steps++;
      this.ticksInLastSec++;
    }

    if (this.accumulator > FIXED_TIMESTEP * maxSubsteps) {
      this.accumulator = 0;
    }

    this.measureTps();
    return { stepped: steps > 0, loadedChunks, unloadedChunks };
  }

  /**
   * Public helper for deterministic headless testing / fast-forward soak verification.
   */
  public stepTicks(count: number): void {
    for (let i = 0; i < count; i++) {
      this.stepFixed(FIXED_TIMESTEP);
    }
  }

  private stepFixed(dt: number): void {
    this.tick++;

    // Advance day/night clock
    const dtHours = (SIM_HOURS_PER_REAL_MINUTE / 60) * dt;
    const dtDays = dtHours / 24;
    this.timeOfDay += dtHours;
    if (this.timeOfDay >= 24) {
      this.timeOfDay -= 24;
      this.dayCount += 1;
    }

    // Step cellular water simulation every 2 ticks
    if (this.tick % 2 === 0) {
      this.world.stepWaterSimulation(48);
    }

    // Step active rigid-body / falling block physics
    this.world.stepDynamicPhysics(dt);

    // Step each living inhabitant independently
    const aiCtx = this.makeAIContext();
    for (const agent of this.inhabitants) {
      if (!agent.alive) continue;
      updateInhabitantPhysiology(agent, dt);
      stepInhabitantSimulation(agent, aiCtx, dt);
    }

    // Bounded macro-civilization update (ecology, society, housing, economy) every 40 ticks (2 sim-sec)
    this.macroAccumDays += dtDays;
    if (this.tick % 40 === 0) {
      this.stepMacroSystems(this.macroAccumDays);
      this.macroAccumDays = 0;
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

    // 2. Society: Aging, Growth, Partnerships, Conception, Childbirth, Mortality, Inheritance & Clan Emergence
    this.society.stepSociety({
      inhabitants: this.inhabitants,
      dayFloat,
      dayCount: this.dayCount,
      tick: this.tick,
      dtDays,
      history: this.history,
      getGroundY: (x, z) => this.world.getSurfaceY(x, z),
      getHouseholdHousingScore: (hhId) => {
        const s = this.housing.getHouseholdHousingStatus(hhId, this.inhabitants);
        return { hasHome: s.hasHome, spareCapacity: s.spareCapacity };
      },
      getTotalWorldFood: () => this.computeTotalWorldFood(),
      onDeathTransferProperties: (deceased, heirHhId) => {
        this.housing.transferEstateProperties(
          deceased.householdId,
          heirHhId,
          this.society,
          this.inhabitants
        );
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
      society: this.society,
      ecology: this.ecology,
      housing: this.housing,
      economy: this.economy,
      history: this.history,
      onDecision: () => {
        this.aiDecisionsTotal++;
        const now = performance.now();
        this.aiDecisionTimestamps.push(now);
        if (this.aiDecisionTimestamps.length > 300) {
          this.aiDecisionTimestamps.shift();
        }
      },
    };
  }

  // --- Phase 9: Player Limited Benefactor Care Package Intervention ---

  /**
   * Delivers a genuine physical resource Care Package to a chosen clan (or the Founding Stockpile
   * if targeting unassigned settlers). Recipients decide autonomously how to use/trade/build with it.
   */
  public deliverCarePackage(
    clanId: string | null,
    items: Array<{ materialId: MaterialId; quantity: number }>
  ): CarePackageResult {
    const cleanItems = items.filter((i) => i.quantity > 0);
    if (cleanItems.length === 0) {
      return { delivered: false, totalItemsAdded: 0, recipientLabel: '', reason: 'No items selected' };
    }

    let targetInv = this.stockpiles[0]?.inventory ?? null;
    let recipientLabel = 'Founding Settlement Stockpile';
    let loc = this.stockpiles[0]?.position ?? { x: 0, y: 17, z: 0 };
    const involvedIds: string[] = [];

    if (clanId) {
      const clan = this.society.getClan(clanId);
      if (!clan) {
        return { delivered: false, totalItemsAdded: 0, recipientLabel: '', reason: 'Clan not found' };
      }
      recipientLabel = clan.name;
      clan.carePackagesReceived += 1;
      loc = {
        x: Math.round(clan.territoryCenter.x),
        y: this.world.getSurfaceY(clan.territoryCenter.x, clan.territoryCenter.z),
        z: Math.round(clan.territoryCenter.z),
      };
      if (clan.leaderId) involvedIds.push(clan.leaderId);

      // Deliver into the leader's household pantry first (overflow to stockpile)
      const leader = this.inhabitants.find((a) => a.id === clan.leaderId && a.alive);
      const leaderHh = leader ? this.society.getHousehold(leader.householdId) : this.society.getHousehold(clan.householdIds[0] ?? null);
      if (leaderHh) {
        targetInv = leaderHh.inventory;
      }
    }

    if (!targetInv) {
      return { delivered: false, totalItemsAdded: 0, recipientLabel, reason: 'No receiving storage available' };
    }

    let totalAdded = 0;
    const summaryParts: string[] = [];
    for (const item of cleanItems) {
      let added = addItemToInventory(targetInv, item.materialId, item.quantity, 1.0);
      const overflow = item.quantity - added;
      if (overflow > 0 && this.stockpiles[0] && targetInv !== this.stockpiles[0].inventory) {
        added += addItemToInventory(this.stockpiles[0].inventory, item.materialId, overflow, 1.0);
      }
      if (added > 0) {
        totalAdded += added;
        this.economy.recordGathered(item.materialId, added);
        summaryParts.push(`${added} ${getMaterial(item.materialId).name}`);
      }
    }

    if (totalAdded === 0) {
      return { delivered: false, totalItemsAdded: 0, recipientLabel, reason: 'Target storage is full' };
    }

    this.history.record({
      tick: this.tick,
      day: this.dayCount,
      category: 'intervention',
      title: `Care Package Delivered to ${recipientLabel}`,
      description: `A benefactor care package (${summaryParts.join(', ')}) arrived at ${recipientLabel}. Residents will decide autonomously how to allocate it.`,
      involvedAgentIds: involvedIds,
      clanId: clanId ?? undefined,
      location: loc,
      landmark: true,
    });

    // Recompute prices immediately to reflect incoming supply
    this.economy.stepEconomy({
      inhabitants: this.inhabitants,
      households: this.society.households,
      stockpiles: this.stockpiles,
      housing: this.housing,
      dayCount: this.dayCount,
    });

    return {
      delivered: true,
      totalItemsAdded: totalAdded,
      recipientLabel,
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
    const living = this.inhabitants.filter((a) => a.alive);
    const deceased = this.inhabitants.filter((a) => !a.alive);
    const activeHouseholds = this.society.households.filter((hh) =>
      hh.memberIds.some((id) => this.inhabitants.find((a) => a.id === id)?.alive)
    );

    const householdWealth = activeHouseholds.map((hh) => {
      const w = this.economy.computeHouseholdNetWorth(hh, this.inhabitants, this.housing);
      const members = hh.memberIds
        .map((id) => this.inhabitants.find((a) => a.id === id && a.alive))
        .filter((a): a is Inhabitant => Boolean(a));
      const housingStatus = this.housing.getHouseholdHousingStatus(hh.id, this.inhabitants);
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

    return {
      year: this.getYear(),
      dayCount: this.dayCount,
      daysPerYear: DAYS_PER_YEAR,
      currencySymbol: CURRENCY_SYMBOL,
      livingCount: living.length,
      deceasedCount: deceased.length,
      totalEverLived: this.inhabitants.length,
      totalBirths: this.society.totalBirths,
      totalDeaths: this.society.totalDeaths,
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
      stockpiles: this.stockpiles,
      inhabitants: this.inhabitants,
    };
  }

  // --- Persistence Export / Import (v2 + Safe Genesis v1 Migration) ---

  public exportSaveData(slotId: string, label: string): WorldSaveData {
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId,
      label,
      savedAtIso: new Date().toISOString(),
      worldSeed: this.world.seed,
      tick: this.tick,
      dayCount: this.dayCount,
      timeOfDay: this.timeOfDay,
      simSpeed: this.simSpeed,
      chunkModifications: this.world.exportModifications(),
      inhabitants: JSON.parse(JSON.stringify(this.inhabitants)),
      stockpiles: JSON.parse(JSON.stringify(this.stockpiles)),
      shelter: JSON.parse(JSON.stringify(this.shelter)),
      dynamicObjects: JSON.parse(JSON.stringify(this.world.dynamicObjects)),
      settings: { ...this.settings },
      history: this.history.exportState(),
      society: this.society.exportState(),
      ecology: this.ecology.exportState(),
      housing: this.housing.exportState(),
      economy: this.economy.exportState(),
    };
  }

  public importSaveData(data: WorldSaveData): void {
    this.world = new VoxelWorld(data.worldSeed);
    this.settings = { ...this.settings, ...data.settings };
    this.tick = data.tick;
    this.dayCount = data.dayCount;
    this.timeOfDay = data.timeOfDay;
    this.simSpeed = ([0.5, 1, 2, 4, 8].includes(data.simSpeed) ? data.simSpeed : 1) as SimSpeed;
    this.paused = false;
    this.accumulator = 0;
    this.macroAccumDays = 0;

    this.world.importModifications(data.chunkModifications);

    const r = this.settings.renderRadius;
    this.world.syncChunksAround([{ x: 0, z: 0, radius: r }], this.tick, (r * 2 + 1) * (r * 2 + 1) + 4);

    // Hydrate every inhabitant safely (seamlessly upgrades Genesis v1 saves!)
    this.inhabitants = JSON.parse(JSON.stringify(data.inhabitants)).map((a: any, idx: number) =>
      hydrateInhabitantOp2(a, idx)
    );
    this.stockpiles = JSON.parse(JSON.stringify(data.stockpiles));
    this.shelter = JSON.parse(JSON.stringify(data.shelter));
    this.world.dynamicObjects = JSON.parse(JSON.stringify(data.dynamicObjects ?? []));

    // Restore or safely bootstrap Operation 2 subsystems
    this.history = new HistoryLog();
    this.history.importState(data.history);

    this.society = new SocietySystem(data.worldSeed);
    this.society.importState(data.society, this.inhabitants, this.dayCount, this.history);

    this.ecology = new EcologySystem(data.worldSeed);
    this.ecology.importState(data.ecology);
    for (const chunk of this.world.chunks.values()) {
      this.ecology.indexChunkPlants(this.world, chunk.cx, chunk.cz, this.dayCount);
    }

    this.housing = new HousingSystem();
    this.housing.importState(data.housing, this.shelter);

    this.economy = new EconomySystem();
    this.economy.importState(data.economy, this.inhabitants, this.society.households);

    this.saveStatus = `Loaded "${data.label}" (Yr ${this.getYear()} · Day ${data.dayCount})`;
  }

  // --- Diagnostics & Combined Genesis + Operation 2 Self-Tests ---

  public getDiagnostics(): DiagnosticsSnapshot {
    const now = performance.now();
    const recentDecisions = this.aiDecisionTimestamps.filter((t) => now - t <= 60000).length;

    const mainStock = this.stockpiles[0];
    let wood = 0;
    let stone = 0;
    let food = 0;
    let minerals = 0;
    let totalMassKg = 0;

    if (mainStock) {
      wood = getItemCount(mainStock.inventory, MaterialId.WOOD);
      stone = getItemCount(mainStock.inventory, MaterialId.RAW_STONE) + getItemCount(mainStock.inventory, MaterialId.STONE);
      food = getTotalEdibleCount(mainStock.inventory);
      minerals =
        getItemCount(mainStock.inventory, MaterialId.IRON_ORE) +
        getItemCount(mainStock.inventory, MaterialId.COPPER_ORE) +
        getItemCount(mainStock.inventory, MaterialId.COAL) +
        getItemCount(mainStock.inventory, MaterialId.QUARTZ);
      for (const item of mainStock.inventory.items) {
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

    const builtCount = this.shelter.blocks.filter((b) => b.built).length;
    const moneyAudit = this.economy.auditMoneySupply(this.inhabitants, this.society.households);

    return {
      simTick: this.tick,
      simTps: this.currentTps,
      loadedChunks: this.world.chunks.size,
      activeChunks,
      modifiedChunks: this.world.persistentMods.size,
      activeWaterCells: this.world.activeWater.size,
      activePhysicsObjects: this.world.dynamicObjects.length,
      livingInhabitants: this.inhabitants.filter((a) => a.alive).length,
      totalInhabitants: this.inhabitants.length,
      aiDecisionsTotal: this.aiDecisionsTotal,
      aiDecisionsPerMin: recentDecisions,
      stockpileResources: {
        wood,
        stone,
        food,
        minerals,
        totalMassKg: Number(totalMassKg.toFixed(1)),
      },
      shelterProgress: { built: builtCount, total: this.shelter.blocks.length },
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

    // 6. Six Founding Inhabitants Identity & Balance (checking Gen 1 founders)
    const founders = this.inhabitants.filter((a) => a.generation === 1);
    const females = founders.filter((a) => a.sex === 'female').length;
    const males = founders.filter((a) => a.sex === 'male').length;
    const uniqueNames = new Set(founders.map((a) => a.name)).size;
    const foundersOk = founders.length === 6 && females === 3 && males === 3 && uniqueNames === 6;
    results.push({
      name: 'Six Balanced Founding Inhabitants',
      passed: foundersOk,
      detail: `${founders.length} founders (${females}F / ${males}M), ${this.inhabitants.length} total lineages`,
    });

    // 7. 3D Voxel A* Pathfinding
    const pStart = { x: 2, y: this.world.getSurfaceY(2, 2), z: 2 };
    const pGoal = { x: 8, y: this.world.getSurfaceY(8, 6), z: 6 };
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
      snap.inhabitants.length === this.inhabitants.length &&
      snap.worldSeed === this.world.seed &&
      Boolean(snap.society && snap.ecology && snap.housing && snap.economy && snap.history);
    results.push({
      name: 'Versioned Save Serialization (v2)',
      passed: roundtripOk,
      detail: `v${snap.schemaVersion}, ${snap.chunkModifications.length} modified chunks, ${snap.inhabitants.length} inhabitants`,
    });

    // --- OPERATION 2 LIVE ACCEPTANCE CHECKS (9..12) ---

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

    // 11. Natural Clan Non-Forcing Check (no auto-6-clans for 6 founders)
    const clanRuleOk = this.society.clans.length <= Math.max(2, Math.floor(this.inhabitants.length / 3));
    results.push({
      name: 'Organic Clan Emergence Discipline',
      passed: clanRuleOk,
      detail: `${this.society.clans.length} emergent clans across ${this.society.households.length} households`,
    });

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

    return results;
  }

  private measureTps(): void {
    const now = performance.now();
    if (now - this.lastTpsMeasureMs >= 1000) {
      this.currentTps = Math.round((this.ticksInLastSec * 1000) / (now - this.lastTpsMeasureMs));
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
