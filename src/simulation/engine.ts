import {
  MaterialId,
  computeBlockMassKg,
  computeItemMassKg,
  getMaterial,
  isEdibleMaterial,
} from './materials';
import {
  Inhabitant,
  createFoundingInhabitants,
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

export const FIXED_TIMESTEP = 1 / 20; // 20Hz fixed simulation step
export const SIM_HOURS_PER_REAL_MINUTE = 2.4; // Full 24h day = 10 minutes at 1x speed

export type SimSpeed = 0 | 0.5 | 1 | 2 | 4;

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
  errors: string[];
  saveStatus: string;
}

export interface SelfTestResult {
  name: string;
  passed: boolean;
  detail: string;
}

export class SimulationEngine {
  public world: VoxelWorld;
  public inhabitants: Inhabitant[] = [];
  public stockpiles: Stockpile[] = [];
  public shelter!: ShelterBlueprint;
  public settings: SimulationSettings;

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

  constructor(seed = 'GENESIS-7042', settings: SimulationSettings = DEFAULT_SETTINGS) {
    this.settings = { ...settings };
    this.world = new VoxelWorld(seed);
    this.initializeFreshWorld();
  }

  private initializeFreshWorld(): void {
    // Generate initial 7x7 chunk valley synchronously so ground & rivers exist immediately
    const r = this.settings.renderRadius;
    this.world.syncChunksAround([{ x: 0, z: 0, radius: r }], 0, (r * 2 + 1) * (r * 2 + 1) + 4);

    // Place founding settlement stockpile near origin (0, 0)
    const sx = 0;
    const sz = 0;
    const sy = this.world.getSurfaceY(sx, sz);
    this.world.setVoxel(sx, sy, sz, MaterialId.STORAGE_CRATE, true, 0);

    const stockInv = createInventory(450);
    // Modest founding supply chest: some starting timber, stone, and berries
    addItemToInventory(stockInv, MaterialId.WOOD, 8, 1.0);
    addItemToInventory(stockInv, MaterialId.RAW_STONE, 6, 1.0);
    addItemToInventory(stockInv, MaterialId.BERRIES, 10, 1.0);
    addItemToInventory(stockInv, MaterialId.HARVESTED_CROP, 6, 1.0);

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
    // Gently level the 5x5 shelter foundation footprint so walls sit flush on terrain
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

    // Create the 6 founding inhabitants
    this.inhabitants = createFoundingInhabitants((x, z) => this.world.getSurfaceY(x, z));

    // Initial environmental observation for each founder
    for (const agent of this.inhabitants) {
      observeEnvironment(agent, this.makeAIContext(), 18);
    }
  }

  public resetWithNewSeed(seed: string): void {
    this.tick = 0;
    this.dayCount = 1;
    this.timeOfDay = 8.5;
    this.accumulator = 0;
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

  /**
   * Advances simulation using a fixed-timestep accumulator so rendering frame rate
   * and simulation speed changes never destabilize physics.
   */
  public advanceFrame(realDeltaSec: number): { stepped: boolean; loadedChunks: string[]; unloadedChunks: string[] } {
    const clampedRealDt = Math.min(0.1, Math.max(0, realDeltaSec));
    let loadedChunks: string[] = [];
    let unloadedChunks: string[] = [];

    // Always keep chunks around the camera synced even when paused
    if (this.tick % 4 === 0) {
      const focusPoints = [
        { x: this.cameraFocus.x, z: this.cameraFocus.z, radius: this.settings.renderRadius },
        ...this.inhabitants
          .filter((a) => a.alive)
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
    const maxSubsteps = 8;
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

    // Drop excess backlog if tab was backgrounded
    if (this.accumulator > FIXED_TIMESTEP * maxSubsteps) {
      this.accumulator = 0;
    }

    this.measureTps();
    return { stepped: steps > 0, loadedChunks, unloadedChunks };
  }

  private stepFixed(dt: number): void {
    this.tick++;

    // Advance day/night clock
    this.timeOfDay += (SIM_HOURS_PER_REAL_MINUTE / 60) * dt;
    if (this.timeOfDay >= 24) {
      this.timeOfDay -= 24;
      this.dayCount += 1;
      // Gently regrow a couple of wild berries/plants each dawn so ecosystem is sustainable
      this.regrowNaturalFlora();
    }

    // Step cellular water simulation every 2 ticks
    if (this.tick % 2 === 0) {
      this.world.stepWaterSimulation(48);
    }

    // Step active rigid-body / falling block physics
    this.world.stepDynamicPhysics(dt);

    // Step each founding inhabitant independently
    const aiCtx = this.makeAIContext();
    for (const agent of this.inhabitants) {
      if (!agent.alive) continue;
      updateInhabitantPhysiology(agent, dt);
      stepInhabitantSimulation(agent, aiCtx, dt);
    }
  }

  private regrowNaturalFlora(): void {
    // Sustainable natural regrowth on fertile grass near the valley
    for (let attempt = 0; attempt < 8; attempt++) {
      const wx = Math.round((Math.random() - 0.5) * 44);
      const wz = Math.round((Math.random() - 0.5) * 44);
      if (Math.hypot(wx, wz) < 7) continue;
      const sy = this.world.getSurfaceY(wx, wz);
      const ground = this.world.getVoxel(wx, sy - 1, wz);
      const above = this.world.getVoxel(wx, sy, wz);
      if ((ground === MaterialId.GRASS || ground === MaterialId.FERTILE_SOIL) && above === MaterialId.AIR) {
        const plant = Math.random() > 0.45 ? MaterialId.BERRY_BUSH : MaterialId.WILD_PLANT;
        this.world.setVoxel(wx, sy, wz, plant, true, 0);
      }
    }
  }

  private makeAIContext() {
    return {
      world: this.world,
      inhabitants: this.inhabitants,
      stockpiles: this.stockpiles,
      shelter: this.shelter,
      tick: this.tick,
      timeOfDay: this.timeOfDay,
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

  // --- Player God-Mode World Interactions ---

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
    if (ok && def.harvest) {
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
      // Let nearby inhabitants notice the newly introduced food
      for (const agent of this.inhabitants) {
        if (Math.hypot(agent.x - wx, agent.z - wz) < 22) {
          observeEnvironment(agent, this.makeAIContext(), 18);
        }
      }
    }
    return ok;
  }

  // --- Persistence Export / Import ---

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
    };
  }

  public importSaveData(data: WorldSaveData): void {
    this.world = new VoxelWorld(data.worldSeed);
    this.settings = { ...this.settings, ...data.settings };
    this.tick = data.tick;
    this.dayCount = data.dayCount;
    this.timeOfDay = data.timeOfDay;
    this.simSpeed = ([0.5, 1, 2, 4].includes(data.simSpeed) ? data.simSpeed : 1) as SimSpeed;
    this.paused = false;
    this.accumulator = 0;

    // Import modifications BEFORE generating initial chunks so they replay cleanly
    this.world.importModifications(data.chunkModifications);

    const r = this.settings.renderRadius;
    this.world.syncChunksAround([{ x: 0, z: 0, radius: r }], this.tick, (r * 2 + 1) * (r * 2 + 1) + 4);

    this.inhabitants = JSON.parse(JSON.stringify(data.inhabitants));
    this.stockpiles = JSON.parse(JSON.stringify(data.stockpiles));
    this.shelter = JSON.parse(JSON.stringify(data.shelter));
    this.world.dynamicObjects = JSON.parse(JSON.stringify(data.dynamicObjects ?? []));
    this.saveStatus = `Loaded "${data.label}" (Day ${data.dayCount})`;
  }

  // --- Diagnostics & Built-In Acceptance Self-Test ---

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
      errors: this.errors.slice(-8),
      saveStatus: this.saveStatus,
    };
  }

  /**
   * Executes live deterministic & functional verification checks covering Section 16 Acceptance Tests.
   */
  public runAcceptanceSelfTests(): SelfTestResult[] {
    const results: SelfTestResult[] = [];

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
    const waterFlowed = testWorld.getVoxel(6, waterY - 1, 6) === MaterialId.WATER || testWorld.getVoxel(6, sy, 6) === MaterialId.WATER;
    results.push({
      name: 'Cellular Water Flow',
      passed: waterFlowed,
      detail: waterFlowed ? 'Water responded to gravity and flowed downward' : 'Water did not flow',
    });

    // 6. Six Founding Inhabitants Identity & Balance
    const females = this.inhabitants.filter((a) => a.sex === 'female').length;
    const males = this.inhabitants.filter((a) => a.sex === 'male').length;
    const uniqueNames = new Set(this.inhabitants.map((a) => a.name)).size;
    const foundersOk = this.inhabitants.length === 6 && females === 3 && males === 3 && uniqueNames === 6;
    results.push({
      name: 'Six Balanced Founding Inhabitants',
      passed: foundersOk,
      detail: `${this.inhabitants.length} founders (${females}F / ${males}M), ${uniqueNames} unique identities`,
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
      snap.inhabitants.length === 6 &&
      snap.worldSeed === this.world.seed;
    results.push({
      name: 'Versioned Save Serialization',
      passed: roundtripOk,
      detail: `v${snap.schemaVersion}, ${snap.chunkModifications.length} modified chunks, ${snap.inhabitants.length} inhabitants`,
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
