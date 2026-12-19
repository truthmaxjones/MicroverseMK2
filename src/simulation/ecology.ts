/**
 * Natural Plant Reproduction, Dispersal, Germination & Forestry Ecology System.
 *
 * Replaces arbitrary flora respawning with biologically grounded plant lifecycles:
 * mature plants produce finite seeds, seeds disperse or are collected & planted by
 * inhabitants, germination validates soil/moisture/sunlight/spacing (tracking failure
 * causes honestly), and surviving seedlings mature into voxel trees and berry shrubs.
 */

import { MaterialId, isSolidMaterial } from './materials';
import { CHUNK_HEIGHT, CHUNK_SIZE, WATER_LEVEL, VoxelWorld, chunkKey } from './world';
import { HistoryLog } from './history';
import { createPRNG, hashSeedString } from './noise';
import { ForestryStats, createEmptyForestryStats } from './forestry';

export type PlantSpeciesId = 'hardwood_oak' | 'berry_shrub' | 'meadow_grain';
export type PlantGrowthStage = 'seedling' | 'sapling' | 'young' | 'mature';

export interface PlantSpeciesDef {
  id: PlantSpeciesId;
  name: string;
  maturityDays: number;
  reproductiveAgeDays: number;
  seedCooldownDays: number;
  seedYieldMin: number;
  seedYieldMax: number;
  baseViability: number;
  preferredSoils: MaterialId[];
  minMoisture: number; // 0..1
  requiresSunlight: boolean;
  minSpacing: number;
  lifespanDays: number;
  dispersalRadius: number;
}

export const PLANT_SPECIES: Record<PlantSpeciesId, PlantSpeciesDef> = {
  hardwood_oak: {
    id: 'hardwood_oak',
    name: 'Valley Oak',
    maturityDays: 2.8,
    reproductiveAgeDays: 3.2,
    seedCooldownDays: 2.4,
    seedYieldMin: 1,
    seedYieldMax: 3,
    baseViability: 0.78,
    preferredSoils: [MaterialId.GRASS, MaterialId.FERTILE_SOIL, MaterialId.SOIL],
    minMoisture: 0.25,
    requiresSunlight: true,
    minSpacing: 4,
    lifespanDays: 180,
    dispersalRadius: 6,
  },
  berry_shrub: {
    id: 'berry_shrub',
    name: 'Wild Berry Shrub',
    maturityDays: 1.4,
    reproductiveAgeDays: 1.6,
    seedCooldownDays: 1.5,
    seedYieldMin: 1,
    seedYieldMax: 3,
    baseViability: 0.82,
    preferredSoils: [MaterialId.GRASS, MaterialId.FERTILE_SOIL, MaterialId.SOIL],
    minMoisture: 0.3,
    requiresSunlight: true,
    minSpacing: 2,
    lifespanDays: 90,
    dispersalRadius: 5,
  },
  meadow_grain: {
    id: 'meadow_grain',
    name: 'Wild Meadow Grain',
    maturityDays: 1.0,
    reproductiveAgeDays: 1.1,
    seedCooldownDays: 1.2,
    seedYieldMin: 2,
    seedYieldMax: 4,
    baseViability: 0.86,
    preferredSoils: [MaterialId.GRASS, MaterialId.FERTILE_SOIL, MaterialId.SOIL],
    minMoisture: 0.22,
    requiresSunlight: true,
    minSpacing: 1,
    lifespanDays: 45,
    dispersalRadius: 4,
  },
};

export interface PlantRecord {
  id: string;
  species: PlantSpeciesId;
  x: number;
  y: number;
  z: number;
  stage: PlantGrowthStage;
  ageDays: number;
  lastSeedDay: number;
  seedsProduced: number;
  vigor: number;
  chunkKey: string;
  plantedByAgentId?: string;
}

export interface DispersedSeed {
  id: string;
  species: PlantSpeciesId;
  x: number;
  y: number;
  z: number;
  plantedDay: number;
  germinateAtDay: number;
  vigor: number;
  plantedByAgentId?: string;
}

export type GerminationFailureReason =
  | 'bad_soil'
  | 'low_moisture'
  | 'shaded'
  | 'crowded'
  | 'low_viability'
  | 'obstructed';

export interface GerminationStats {
  germinated: number;
  failed: number;
  plantedByInhabitants: number;
  treesMatured: number;
  seedsProducedTotal: number;
  failureReasons: Record<GerminationFailureReason, number>;
}

export interface SerializedEcologyState {
  plants: PlantRecord[];
  seeds: DispersedSeed[];
  indexedChunks: string[];
  stats: GerminationStats;
  forestry?: ForestryStats;
  nextPlantSeq: number;
  nextSeedSeq: number;
  rngState: number;
}

const MAX_PLANTS_PER_CHUNK = 18;
const MAX_INITIAL_INDEXED_PLANTS = 340;
const MAX_TRACKED_PLANTS = 560;
const MAX_DISPERSED_SEEDS = 220;

export class EcologySystem {
  public plants: Map<string, PlantRecord> = new Map();
  public seeds: DispersedSeed[] = [];
  public indexedChunks: Set<string> = new Set();
  public stats: GerminationStats = {
    germinated: 0,
    failed: 0,
    plantedByInhabitants: 0,
    treesMatured: 0,
    seedsProducedTotal: 0,
    failureReasons: {
      bad_soil: 0,
      low_moisture: 0,
      shaded: 0,
      crowded: 0,
      low_viability: 0,
      obstructed: 0,
    },
  };
  public forestry: ForestryStats = createEmptyForestryStats();

  private nextPlantSeq = 1;
  private nextSeedSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_ecology');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  private coordKey(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  /**
   * Indexes naturally generated mature trees, berry bushes, and wild plants
   * in a loaded chunk so they participate in finite seed production.
   */
  public indexChunkPlants(world: VoxelWorld, cx: number, cz: number, day: number): void {
    const cKey = chunkKey(cx, cz);
    if (this.indexedChunks.has(cKey)) return;
    const chunk = world.getChunk(cx, cz, false);
    if (!chunk) return;
    this.indexedChunks.add(cKey);

    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    let indexedInChunk = 0;

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        if (this.plants.size >= MAX_INITIAL_INDEXED_PLANTS || indexedInChunk >= MAX_PLANTS_PER_CHUNK) return;
        const wx = x0 + lx;
        const wz = z0 + lz;

        // Scan surface band quickly
        for (let y = WATER_LEVEL + 1; y < CHUNK_HEIGHT - 6; y++) {
          const mat = world.getVoxel(wx, y, wz);
          if (mat === MaterialId.AIR) continue;
          const below = world.getVoxel(wx, y - 1, wz);
          if (
            below !== MaterialId.GRASS &&
            below !== MaterialId.FERTILE_SOIL &&
            below !== MaterialId.SOIL
          ) {
            continue;
          }

          if (mat === MaterialId.WOOD && world.getVoxel(wx, y + 1, wz) === MaterialId.WOOD) {
            // Mature tree trunk base
            this.registerExistingPlant('hardwood_oak', wx, y, wz, 'mature', day, cKey);
            indexedInChunk++;
            break;
          } else if (mat === MaterialId.BERRY_BUSH) {
            this.registerExistingPlant('berry_shrub', wx, y, wz, 'mature', day, cKey);
            indexedInChunk++;
            break;
          } else if (mat === MaterialId.WILD_PLANT) {
            this.registerExistingPlant('meadow_grain', wx, y, wz, 'mature', day, cKey);
            indexedInChunk++;
            break;
          } else if (mat === MaterialId.SAPLING) {
            this.registerExistingPlant('hardwood_oak', wx, y, wz, 'sapling', day, cKey);
            indexedInChunk++;
            break;
          }
        }
      }
    }
  }

  private registerExistingPlant(
    species: PlantSpeciesId,
    x: number,
    y: number,
    z: number,
    stage: PlantGrowthStage,
    day: number,
    cKey: string
  ): void {
    const k = this.coordKey(x, y, z);
    if (this.plants.has(k)) return;
    const def = PLANT_SPECIES[species];
    this.plants.set(k, {
      id: `plant_${this.nextPlantSeq++}`,
      species,
      x,
      y,
      z,
      stage,
      ageDays: stage === 'mature' ? def.reproductiveAgeDays + this.rand() * 4 : 0.6,
      lastSeedDay: day - this.rand() * def.seedCooldownDays,
      seedsProduced: 0,
      vigor: Number((0.75 + this.rand() * 0.45).toFixed(2)),
      chunkKey: cKey,
    });
  }

  /**
   * Computes realistic soil moisture (0..1) from soil type and proximity to fresh water.
   */
  public computeSiteMoisture(world: VoxelWorld, wx: number, wy: number, wz: number): number {
    const soil = world.getVoxel(wx, wy - 1, wz);
    let base = soil === MaterialId.FERTILE_SOIL ? 0.65 : soil === MaterialId.GRASS ? 0.42 : soil === MaterialId.SOIL ? 0.34 : 0.08;

    // Check nearby water influence within 12m (coarse step for fast evaluation)
    let minWaterDist = 99;
    for (let dz = -12; dz <= 12; dz += 3) {
      for (let dx = -12; dx <= 12; dx += 3) {
        const mat = world.getVoxel(wx + dx, WATER_LEVEL, wz + dz);
        if (mat === MaterialId.WATER) {
          const d = Math.hypot(dx, dz);
          if (d < minWaterDist) minWaterDist = d;
        }
      }
    }
    if (minWaterDist < 14) {
      base += (1 - minWaterDist / 14) * 0.42;
    }
    return Math.min(1, base);
  }

  /**
   * Validates environmental suitability for germination without faking success.
   */
  public checkGerminationSite(
    world: VoxelWorld,
    wx: number,
    wy: number,
    wz: number,
    species: PlantSpeciesId
  ): { ok: boolean; reason?: GerminationFailureReason; moisture: number } {
    const def = PLANT_SPECIES[species];
    if (wy <= WATER_LEVEL || wy >= CHUNK_HEIGHT - 8) {
      return { ok: false, reason: 'obstructed', moisture: 0 };
    }

    const atCell = world.getVoxel(wx, wy, wz);
    if (atCell !== MaterialId.AIR) {
      return { ok: false, reason: 'obstructed', moisture: 0 };
    }

    const soil = world.getVoxel(wx, wy - 1, wz);
    if (!def.preferredSoils.includes(soil)) {
      return { ok: false, reason: 'bad_soil', moisture: 0.05 };
    }

    const moisture = this.computeSiteMoisture(world, wx, wy, wz);
    if (moisture < def.minMoisture) {
      return { ok: false, reason: 'low_moisture', moisture };
    }

    // Sunlight check: must have clear sky above
    if (def.requiresSunlight) {
      for (let dy = 1; dy <= 7; dy++) {
        const above = world.getVoxel(wx, wy + dy, wz);
        if (above !== MaterialId.AIR) {
          return { ok: false, reason: 'shaded', moisture };
        }
      }
    }

    // Spacing check against existing plants of same species or tree trunks
    const minSq = def.minSpacing * def.minSpacing;
    for (const p of this.plants.values()) {
      const dx = p.x - wx;
      const dz = p.z - wz;
      const dSq = dx * dx + dz * dz;
      if (dSq === 0) return { ok: false, reason: 'crowded', moisture };
      if (p.species === species && dSq < minSq) {
        return { ok: false, reason: 'crowded', moisture };
      }
      if (species === 'hardwood_oak' && p.species === 'hardwood_oak' && dSq < 16) {
        return { ok: false, reason: 'crowded', moisture };
      }
    }

    // Keep founding camp stockpile centers clear
    if (world.legacySingleValley && Math.hypot(wx, wz) < 3.5) {
      return { ok: false, reason: 'obstructed', moisture };
    }
    for (const region of world.foundingRegions) {
      if (Math.hypot(wx - region.x, wz - region.z) < 3.5) {
        return { ok: false, reason: 'obstructed', moisture };
      }
    }

    return { ok: true, moisture };
  }

  /**
   * Called when an autonomous inhabitant plants a collected seed into fertile earth.
   */
  public plantSeedByInhabitant(params: {
    world: VoxelWorld;
    x: number;
    y: number;
    z: number;
    species: PlantSpeciesId;
    agentId: string;
    agentName: string;
    day: number;
    tick: number;
    history: HistoryLog;
  }): { planted: boolean; reason?: GerminationFailureReason } {
    const { world, x, y, z, species, agentId, agentName, day, tick, history } = params;
    const check = this.checkGerminationSite(world, x, y, z, species);
    if (!check.ok) {
      this.stats.failed++;
      if (check.reason) this.stats.failureReasons[check.reason]++;
      return { planted: false, reason: check.reason };
    }

    this.seeds.push({
      id: `seed_${this.nextSeedSeq++}`,
      species,
      x,
      y,
      z,
      plantedDay: day,
      germinateAtDay: day + 0.18, // Tended seeds sprout reliably soon
      vigor: 1.05,
      plantedByAgentId: agentId,
    });
    if (this.seeds.length > MAX_DISPERSED_SEEDS) {
      this.seeds.shift();
    }
    this.stats.plantedByInhabitants++;

    // Record seed cultivation discovery/invention when first accomplished
    history.recordInvention({
      key: 'seed_cultivation',
      name: 'Deliberate Seed Planting & Forestry',
      category: 'agriculture',
      description: 'Inhabitants learned to collect viable seeds and intentionally plant trees and edible flora in fertile soil.',
      inventorId: agentId,
      inventorName: agentName,
      day,
      tick,
      materialsUsed: [MaterialId.SEEDS, MaterialId.FERTILE_SOIL],
      impact: 'Enables sustainable timber forestry and renewable food orchards across generations.',
    });

    return { planted: true };
  }

  /**
   * Updates plant growth, finite seed dispersal, germination validation, and tree maturation.
   * Called periodically (e.g. every ~0.125 simulated day) — zero per-tick full-world scanning.
   */
  public stepEcology(params: {
    world: VoxelWorld;
    dayFloat: number;
    dayCount: number;
    tick: number;
    dtDays: number;
    history: HistoryLog;
  }): void {
    const { world, dayFloat, dayCount, tick, dtDays, history } = params;

    // 1. Ensure loaded chunks across all active regions have been indexed once (bounded per-step)
    let newlyIndexed = 0;
    for (const chunk of world.chunks.values()) {
      if (!this.indexedChunks.has(chunk.key) && newlyIndexed < 6) {
        this.indexChunkPlants(world, chunk.cx, chunk.cz, dayCount);
        newlyIndexed++;
      }
    }

    // 2. Advance dispersed seeds toward germination
    const remainingSeeds: DispersedSeed[] = [];
    for (const seed of this.seeds) {
      if (dayFloat < seed.germinateAtDay) {
        remainingSeeds.push(seed);
        continue;
      }

      const def = PLANT_SPECIES[seed.species];
      const check = this.checkGerminationSite(world, seed.x, seed.y, seed.z, seed.species);
      if (!check.ok) {
        this.stats.failed++;
        if (check.reason) this.stats.failureReasons[check.reason]++;
        continue;
      }

      const viability = Math.min(0.98, def.baseViability * seed.vigor * (0.75 + check.moisture * 0.4));
      if (this.rand() > viability) {
        this.stats.failed++;
        this.stats.failureReasons.low_viability++;
        continue;
      }

      const cap = seed.plantedByAgentId ? MAX_TRACKED_PLANTS + 40 : MAX_TRACKED_PLANTS;
      if (this.plants.size >= cap) {
        continue;
      }

      // Germination succeeded! Place visible sapling or young shoot voxel in VoxelWorld
      const initialMat =
        seed.species === 'meadow_grain' ? MaterialId.WILD_PLANT : MaterialId.SAPLING;
      world.setVoxel(seed.x, seed.y, seed.z, initialMat, true, 0);

      const cKey = chunkKey(Math.floor(seed.x / CHUNK_SIZE), Math.floor(seed.z / CHUNK_SIZE));
      const rec: PlantRecord = {
        id: `plant_${this.nextPlantSeq++}`,
        species: seed.species,
        x: seed.x,
        y: seed.y,
        z: seed.z,
        stage: 'seedling',
        ageDays: 0,
        lastSeedDay: dayFloat,
        seedsProduced: 0,
        vigor: seed.vigor,
        chunkKey: cKey,
        plantedByAgentId: seed.plantedByAgentId,
      };
      this.plants.set(this.coordKey(seed.x, seed.y, seed.z), rec);
      this.stats.germinated++;
    }
    this.seeds = remainingSeeds;

    // 3. Advance living plants: verify still intact in world, grow stages, produce finite seeds
    const toDelete: string[] = [];
    for (const [k, plant] of this.plants.entries()) {
      // Only simulate plants in currently loaded chunks (preserves distant plants safely!)
      const chunk = world.chunks.get(plant.chunkKey);
      if (!chunk) continue;

      const curMat = world.getVoxel(plant.x, plant.y, plant.z);
      const validMat =
        curMat === MaterialId.SAPLING ||
        curMat === MaterialId.WOOD ||
        curMat === MaterialId.BERRY_BUSH ||
        curMat === MaterialId.WILD_PLANT;
      if (!validMat) {
        // Plant was harvested or cleared by inhabitants/physics
        toDelete.push(k);
        continue;
      }

      const def = PLANT_SPECIES[plant.species];
      plant.ageDays += dtDays * plant.vigor;

      // Stage transitions
      if (plant.stage !== 'mature') {
        const progress = plant.ageDays / def.maturityDays;
        if (progress >= 1.0) {
          plant.stage = 'mature';
          if (plant.species === 'hardwood_oak' && curMat === MaterialId.SAPLING) {
            this.growSaplingIntoTree(world, plant);
            this.stats.treesMatured++;
            if (plant.plantedByAgentId && this.stats.treesMatured <= 3) {
              history.record({
                tick,
                day: dayCount,
                category: 'ecology',
                title: 'Planted Oak Reached Maturity',
                description: `A cultivated oak sapling matured into a full timber tree at (${plant.x}, ${plant.z}).`,
                involvedAgentIds: [plant.plantedByAgentId],
                location: { x: plant.x, y: plant.y, z: plant.z },
              });
            }
          } else if (plant.species === 'berry_shrub' && curMat === MaterialId.SAPLING) {
            world.setVoxel(plant.x, plant.y, plant.z, MaterialId.BERRY_BUSH, true, 0);
          }
        } else if (progress >= 0.6) {
          plant.stage = 'young';
          if (plant.species === 'berry_shrub' && curMat === MaterialId.SAPLING) {
            world.setVoxel(plant.x, plant.y, plant.z, MaterialId.BERRY_BUSH, true, 0);
          }
        } else if (progress >= 0.25) {
          plant.stage = 'sapling';
        }
      }

      // Finite natural seed production & dispersal from mature plants
      if (
        plant.stage === 'mature' &&
        plant.ageDays >= def.reproductiveAgeDays &&
        dayFloat - plant.lastSeedDay >= def.seedCooldownDays
      ) {
        plant.lastSeedDay = dayFloat;
        const yieldCount =
          def.seedYieldMin +
          Math.floor(this.rand() * (def.seedYieldMax - def.seedYieldMin + 1));

        for (let s = 0; s < yieldCount; s++) {
          plant.seedsProduced++;
          this.stats.seedsProducedTotal++;

          const angle = this.rand() * Math.PI * 2;
          const dist = Math.max(def.minSpacing, 1.5 + this.rand() * def.dispersalRadius);
          const sx = Math.round(plant.x + Math.cos(angle) * dist);
          const sz = Math.round(plant.z + Math.sin(angle) * dist);
          const sy = world.getSurfaceY(sx, sz);

          if (this.seeds.length < MAX_DISPERSED_SEEDS) {
            this.seeds.push({
              id: `seed_${this.nextSeedSeq++}`,
              species: plant.species,
              x: sx,
              y: sy,
              z: sz,
              plantedDay: dayFloat,
              germinateAtDay: dayFloat + 0.35 + this.rand() * 0.45,
              vigor: Number(Math.max(0.65, Math.min(1.25, plant.vigor + (this.rand() - 0.5) * 0.14)).toFixed(2)),
            });
          }

          // Occasionally drop a physical collectible SEEDS item on the ground for inhabitants to harvest
          if (s === 0 && world.dynamicObjects.length < 40 && this.rand() < 0.22) {
            world.spawnDynamicObject(
              MaterialId.SEEDS,
              1,
              sx + 0.5,
              sy + 0.5,
              sz + 0.5,
              false,
              0,
              0.4,
              0
            );
          }
        }
      }

      // Natural senescence for very old wild plants
      if (plant.ageDays > def.lifespanDays && plant.species !== 'hardwood_oak') {
        world.setVoxel(plant.x, plant.y, plant.z, MaterialId.AIR, true, 0);
        toDelete.push(k);
      }
    }

    for (const k of toDelete) {
      this.plants.delete(k);
    }
  }

  private growSaplingIntoTree(world: VoxelWorld, plant: PlantRecord): void {
    const trunkH = 4 + (this.rand() > 0.55 ? 1 : 0);
    for (let ty = 0; ty < trunkH; ty++) {
      if (plant.y + ty < CHUNK_HEIGHT - 2) {
        world.setVoxel(plant.x, plant.y + ty, plant.z, MaterialId.WOOD, true, 0);
      }
    }
    const canopyBase = plant.y + trunkH - 1;
    for (let dy = 0; dy <= 2; dy++) {
      const rad = dy === 2 ? 1 : 2;
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && dy !== 0) continue;
          const nx = plant.x + dx;
          const ny = canopyBase + dy;
          const nz = plant.z + dz;
          if (ny >= CHUNK_HEIGHT - 1) continue;
          if (ny < world.getSafeGroundY(nx, nz) + 2) continue;
          if (world.getVoxel(nx, ny, nz) === MaterialId.AIR) {
            world.setVoxel(nx, ny, nz, MaterialId.LEAVES, true, 0);
          }
        }
      }
    }
  }

  public onBlockHarvested(wx: number, wy: number, wz: number): void {
    this.plants.delete(this.coordKey(wx, wy, wz));
  }

  public recordTreeHarvested(totals: { wood: number; branches: number; leaves: number; seeds: number }): void {
    this.forestry.treesHarvested += 1;
    this.forestry.timberFelledUnits += totals.wood;
    this.forestry.branchesFelledUnits += totals.branches;
    this.forestry.leavesFelledUnits += totals.leaves;
    this.forestry.seedsFelledUnits += totals.seeds;
  }

  public recordResourceRecovered(materialId: MaterialId, quantity: number): void {
    if (quantity <= 0) return;
    if (materialId === MaterialId.WOOD) this.forestry.timberRecoveredUnits += quantity;
    else if (materialId === MaterialId.BRANCHES) this.forestry.branchesRecoveredUnits += quantity;
    else if (materialId === MaterialId.LEAVES) this.forestry.leavesRecoveredUnits += quantity;
  }

  public recordResourceDecayed(materialId: MaterialId, quantity: number): void {
    if (quantity <= 0) return;
    if (materialId === MaterialId.WOOD || materialId === MaterialId.FIREWOOD) {
      this.forestry.timberDecayedUnits += quantity;
    }
  }

  public recordFirewoodSplit(woodConsumed: number, firewoodProduced: number): void {
    this.forestry.woodConsumedForFirewoodUnits += woodConsumed;
    this.forestry.firewoodSplitUnits += firewoodProduced;
  }

  public recordProtectedSaplingSkip(): void {
    this.forestry.protectedSaplingsSkipped += 1;
  }

  public recordSeedReserveSkip(): void {
    this.forestry.seedReserveSkips += 1;
  }

  /**
   * Finds a nearby fertile planting site for an inhabitant carrying seeds.
   */
  public findNearbyPlantingSite(
    world: VoxelWorld,
    originX: number,
    originZ: number,
    species: PlantSpeciesId
  ): { x: number; y: number; z: number } | null {
    for (let attempt = 0; attempt < 28; attempt++) {
      const angle = this.rand() * Math.PI * 2;
      const dist = 5 + this.rand() * 14;
      const wx = Math.round(originX + Math.cos(angle) * dist);
      const wz = Math.round(originZ + Math.sin(angle) * dist);
      const wy = world.getSurfaceY(wx, wz);
      const check = this.checkGerminationSite(world, wx, wy, wz, species);
      if (check.ok && world.isSafeGroundStandable(wx, wy, wz)) {
        return { x: wx, y: wy, z: wz };
      }
    }
    return null;
  }

  public getSummary(): {
    totalTrackedPlants: number;
    matureTrees: number;
    saplings: number;
    berryShrubs: number;
    meadowGrains: number;
    dispersedSeeds: number;
    stats: GerminationStats;
    forestry: ForestryStats;
  } {
    let matureTrees = 0;
    let saplings = 0;
    let berryShrubs = 0;
    let meadowGrains = 0;
    for (const p of this.plants.values()) {
      if (p.species === 'hardwood_oak') {
        if (p.stage === 'mature') matureTrees++;
        else saplings++;
      } else if (p.species === 'berry_shrub') {
        berryShrubs++;
      } else {
        meadowGrains++;
      }
    }
    return {
      totalTrackedPlants: this.plants.size,
      matureTrees,
      saplings,
      berryShrubs,
      meadowGrains,
      dispersedSeeds: this.seeds.length,
      stats: {
        ...this.stats,
        failureReasons: { ...this.stats.failureReasons },
      },
      forestry: { ...this.forestry },
    };
  }

  public exportState(): SerializedEcologyState {
    return {
      plants: Array.from(this.plants.values()),
      seeds: JSON.parse(JSON.stringify(this.seeds)),
      indexedChunks: Array.from(this.indexedChunks),
      stats: JSON.parse(JSON.stringify(this.stats)),
      forestry: { ...this.forestry },
      nextPlantSeq: this.nextPlantSeq,
      nextSeedSeq: this.nextSeedSeq,
      rngState: this.rngState,
    };
  }

  public importState(data: SerializedEcologyState | null | undefined): void {
    this.plants.clear();
    this.seeds = [];
    this.indexedChunks.clear();
    this.forestry = createEmptyForestryStats();
    if (!data) return;
    for (const p of data.plants ?? []) {
      this.plants.set(this.coordKey(p.x, p.y, p.z), { ...p });
    }
    this.seeds = JSON.parse(JSON.stringify(data.seeds ?? []));
    for (const k of data.indexedChunks ?? []) {
      this.indexedChunks.add(k);
    }
    if (data.stats) {
      this.stats = JSON.parse(JSON.stringify(data.stats));
    }
    if (data.forestry) {
      this.forestry = { ...createEmptyForestryStats(), ...data.forestry };
    }
    this.nextPlantSeq = Number(data.nextPlantSeq ?? this.plants.size + 1);
    this.nextSeedSeq = Number(data.nextSeedSeq ?? this.seeds.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
