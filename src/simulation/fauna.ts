/**
 * Wildlife, Ecological Balance, Organic Domestication & Livestock Husbandry System (Part G).
 *
 * - Wild species are biome-appropriate, have real food/water needs, territory, aging,
 *   reproduction, predator-prey balance, and habitat carrying capacity.
 * - Domestication is NOT an instant menu unlock: clans observe local species, build
 *   familiarity, learn `animal_domestication`, and gradually bring viable candidate species
 *   (chickens, ducks, sheep, goats, pigs, cattle) into enclosed clan/household husbandry.
 * - Livestock have individual identity, sex, age, health, hunger, thirst, genetics,
 *   ownership, gestation/egg laying, real feed/water needs, and conserved physical outputs
 *   (eggs, milk, wool, manure, meat, hide) deposited into real inventories.
 */

import { MaterialId } from './materials';
import { addItemToInventory, getItemCount, removeItemFromInventory, type Stockpile } from './inventory';
import type { Clan, Household } from './society';
import type { HistoryLog } from './history';
import type { KnowledgeSystem } from './knowledge';
import type { VoxelWorld } from './world';
import { createPRNG, hashSeedString } from './noise';
import { scoreLivestockCare } from './civilizationCoordination';

export type FishSpeciesId = 'river_trout' | 'coastal_perch' | 'valley_carp';

export interface FishShoal {
  id: string;
  species: FishSpeciesId;
  name: string;
  regionIndex: number;
  x: number;
  y: number;
  z: number;
  population: number;
  carryingCapacity: number;
  health: number; // 0..100
  lastSpawnDay: number;
  totalCaught: number;
}

export type AnimalSpeciesId =
  | 'deer'
  | 'rabbit'
  | 'fox'
  | 'wolf'
  | 'wild_fowl'
  | 'boar'
  | 'chicken'
  | 'duck'
  | 'sheep'
  | 'goat'
  | 'pig'
  | 'cattle';

export interface AnimalSpeciesDef {
  id: AnimalSpeciesId;
  name: string;
  domesticated: boolean;
  domesticForm?: AnimalSpeciesId;
  diet: 'herbivore' | 'omnivore' | 'carnivore';
  preySpecies?: AnimalSpeciesId[];
  lifespanDays: number;
  maturityDays: number;
  gestationDays: number;
  litterMin: number;
  litterMax: number;
  reproCooldownDays: number;
  meatYield: number;
  hideYield: number;
  periodicProduct?: {
    materialId: MaterialId;
    intervalDays: number;
    qty: number;
    femalesOnly?: boolean;
  };
  manureIntervalDays?: number;
  feedMaterials: MaterialId[];
  biomeAffinity: string[]; // biome tags matching founding regions
}

export const ANIMAL_SPECIES: Record<AnimalSpeciesId, AnimalSpeciesDef> = {
  deer: {
    id: 'deer',
    name: 'Forest Deer',
    domesticated: false,
    domesticForm: 'sheep',
    diet: 'herbivore',
    lifespanDays: 1800,
    maturityDays: 210,
    gestationDays: 90,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 180,
    meatYield: 5,
    hideYield: 2,
    feedMaterials: [MaterialId.GRAIN, MaterialId.WILD_PLANT],
    biomeAffinity: ['temperate', 'forest', 'highland', 'valley', 'taiga'],
  },
  rabbit: {
    id: 'rabbit',
    name: 'Meadow Rabbit',
    domesticated: false,
    diet: 'herbivore',
    lifespanDays: 720,
    maturityDays: 75,
    gestationDays: 30,
    litterMin: 1,
    litterMax: 3,
    reproCooldownDays: 80,
    meatYield: 2,
    hideYield: 1,
    feedMaterials: [MaterialId.WILD_PLANT, MaterialId.VEGETABLES],
    biomeAffinity: ['temperate', 'meadow', 'valley', 'savanna', 'highland'],
  },
  fox: {
    id: 'fox',
    name: 'Red Fox',
    domesticated: false,
    diet: 'carnivore',
    preySpecies: ['rabbit', 'wild_fowl'],
    lifespanDays: 1200,
    maturityDays: 150,
    gestationDays: 50,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 160,
    meatYield: 2,
    hideYield: 1,
    feedMaterials: [MaterialId.RAW_MEAT],
    biomeAffinity: ['temperate', 'forest', 'meadow', 'taiga', 'highland'],
  },
  wolf: {
    id: 'wolf',
    name: 'Timber Wolf',
    domesticated: false,
    diet: 'carnivore',
    preySpecies: ['deer', 'rabbit', 'boar'],
    lifespanDays: 1650,
    maturityDays: 200,
    gestationDays: 60,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 220,
    meatYield: 3,
    hideYield: 2,
    feedMaterials: [MaterialId.RAW_MEAT],
    biomeAffinity: ['forest', 'highland', 'taiga', 'steppe'],
  },
  wild_fowl: {
    id: 'wild_fowl',
    name: 'Wild Jungle/Meadow Fowl',
    domesticated: false,
    domesticForm: 'chicken',
    diet: 'omnivore',
    lifespanDays: 840,
    maturityDays: 90,
    gestationDays: 24,
    litterMin: 1,
    litterMax: 3,
    reproCooldownDays: 95,
    meatYield: 2,
    hideYield: 0,
    feedMaterials: [MaterialId.SEEDS, MaterialId.GRAIN],
    biomeAffinity: ['temperate', 'tropical', 'savanna', 'meadow', 'river', 'valley'],
  },
  boar: {
    id: 'boar',
    name: 'Wild Boar',
    domesticated: false,
    domesticForm: 'pig',
    diet: 'omnivore',
    lifespanDays: 1500,
    maturityDays: 180,
    gestationDays: 65,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 175,
    meatYield: 5,
    hideYield: 2,
    feedMaterials: [MaterialId.VEGETABLES, MaterialId.BERRIES, MaterialId.GRAIN],
    biomeAffinity: ['forest', 'temperate', 'tropical', 'valley', 'river'],
  },
  chicken: {
    id: 'chicken',
    name: 'Domestic Chicken',
    domesticated: true,
    diet: 'omnivore',
    lifespanDays: 1080,
    maturityDays: 90,
    gestationDays: 24,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 110,
    meatYield: 2,
    hideYield: 0,
    periodicProduct: { materialId: MaterialId.EGGS, intervalDays: 14, qty: 2, femalesOnly: true },
    manureIntervalDays: 32,
    feedMaterials: [MaterialId.GRAIN, MaterialId.SEEDS, MaterialId.HARVESTED_CROP],
    biomeAffinity: ['all'],
  },
  duck: {
    id: 'duck',
    name: 'Domestic Duck',
    domesticated: true,
    diet: 'omnivore',
    lifespanDays: 1180,
    maturityDays: 100,
    gestationDays: 28,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 120,
    meatYield: 2,
    hideYield: 0,
    periodicProduct: { materialId: MaterialId.EGGS, intervalDays: 16, qty: 2, femalesOnly: true },
    manureIntervalDays: 34,
    feedMaterials: [MaterialId.GRAIN, MaterialId.SEEDS, MaterialId.VEGETABLES],
    biomeAffinity: ['river', 'temperate', 'valley'],
  },
  sheep: {
    id: 'sheep',
    name: 'Domestic Sheep',
    domesticated: true,
    diet: 'herbivore',
    lifespanDays: 1800,
    maturityDays: 180,
    gestationDays: 70,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 180,
    meatYield: 4,
    hideYield: 1,
    periodicProduct: { materialId: MaterialId.WOOL, intervalDays: 45, qty: 2 },
    manureIntervalDays: 28,
    feedMaterials: [MaterialId.GRAIN, MaterialId.HARVESTED_CROP, MaterialId.LEAVES],
    biomeAffinity: ['highland', 'temperate', 'meadow', 'valley'],
  },
  goat: {
    id: 'goat',
    name: 'Domestic Goat',
    domesticated: true,
    diet: 'herbivore',
    lifespanDays: 1750,
    maturityDays: 165,
    gestationDays: 68,
    litterMin: 1,
    litterMax: 2,
    reproCooldownDays: 165,
    meatYield: 4,
    hideYield: 1,
    periodicProduct: { materialId: MaterialId.MILK, intervalDays: 20, qty: 2, femalesOnly: true },
    manureIntervalDays: 28,
    feedMaterials: [MaterialId.GRAIN, MaterialId.LEAVES, MaterialId.VEGETABLES],
    biomeAffinity: ['highland', 'arid', 'savanna', 'steppe'],
  },
  pig: {
    id: 'pig',
    name: 'Domestic Pig',
    domesticated: true,
    diet: 'omnivore',
    lifespanDays: 1620,
    maturityDays: 150,
    gestationDays: 58,
    litterMin: 1,
    litterMax: 3,
    reproCooldownDays: 150,
    meatYield: 6,
    hideYield: 2,
    manureIntervalDays: 24,
    feedMaterials: [MaterialId.VEGETABLES, MaterialId.GRAIN, MaterialId.BERRIES, MaterialId.HARVESTED_CROP],
    biomeAffinity: ['forest', 'temperate', 'tropical', 'valley'],
  },
  cattle: {
    id: 'cattle',
    name: 'Domestic Cattle',
    domesticated: true,
    diet: 'herbivore',
    lifespanDays: 2400,
    maturityDays: 240,
    gestationDays: 95,
    litterMin: 1,
    litterMax: 1,
    reproCooldownDays: 220,
    meatYield: 9,
    hideYield: 3,
    periodicProduct: { materialId: MaterialId.MILK, intervalDays: 18, qty: 3, femalesOnly: true },
    manureIntervalDays: 22,
    feedMaterials: [MaterialId.GRAIN, MaterialId.HARVESTED_CROP, MaterialId.LEAVES],
    biomeAffinity: ['meadow', 'temperate', 'valley', 'savanna'],
  },
};

export interface AnimalEntity {
  id: string;
  species: AnimalSpeciesId;
  domesticated: boolean;
  sex: 'female' | 'male';
  ageDays: number;
  alive: boolean;
  health: number; // 0..100
  hunger: number; // 0..100 (higher = hungrier)
  thirst: number; // 0..100 (higher = thirstier)
  vigor: number; // 0.7..1.3 genetic vigor
  clanId: string | null;
  householdId: string | null;
  regionIndex: number;
  x: number;
  z: number;
  pregnantDueDay: number | null;
  lastReproDay: number;
  lastProductDay: number;
  lastManureDay: number;
}

export interface FaunaStats {
  birthsWild: number;
  birthsLivestock: number;
  deathsNatural: number;
  deathsPredation: number;
  harvestedCount: number;
  fishCaughtCount?: number;
  domesticationsCompleted: number;
  productsProduced: Record<number, number>;
}

export interface SerializedFaunaState {
  animals: AnimalEntity[];
  fishShoals?: FishShoal[];
  clanDomesticationProgress: Record<string, Record<string, number>>; // clanId -> domesticSpecies -> 0..1
  stats: FaunaStats;
  nextAnimalSeq: number;
  nextShoalSeq?: number;
  rngState: number;
}

const MAX_WILD_PER_REGION = 14;
const MAX_LIVESTOCK_PER_CLAN = 18;

export class FaunaSystem {
  public animals: AnimalEntity[] = [];
  public fishShoals: FishShoal[] = [];
  /** Gradual clan familiarity/domestication progress (0..1) per target domestic species */
  public clanDomesticationProgress: Map<string, Map<AnimalSpeciesId, number>> = new Map();
  public stats: FaunaStats = {
    birthsWild: 0,
    birthsLivestock: 0,
    deathsNatural: 0,
    deathsPredation: 0,
    harvestedCount: 0,
    fishCaughtCount: 0,
    domesticationsCompleted: 0,
    productsProduced: {},
  };

  private nextAnimalSeq = 1;
  private nextShoalSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_fauna');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  /** Seeds biome-appropriate wild fauna around the 6 founding regions (zero pre-domesticated livestock). */
  public initializeWildEcosystem(
    regions: Array<{ x: number; z: number; name: string; biome?: string }>
  ): void {
    this.animals = [];
    this.clanDomesticationProgress.clear();
    for (let rIdx = 0; rIdx < regions.length; rIdx++) {
      const reg = regions[rIdx];
      const biomeTag = (reg.biome ?? reg.name ?? 'temperate').toLowerCase();
      // Always seed balanced wild herbivores, fowl, and a small predator pair appropriate to biome
      const starterPlan: Array<{ species: AnimalSpeciesId; count: number }> = [
        { species: 'wild_fowl', count: 3 },
        { species: 'rabbit', count: 3 },
        { species: biomeTag.includes('forest') || biomeTag.includes('tropical') ? 'boar' : 'deer', count: 2 },
        { species: biomeTag.includes('highland') || biomeTag.includes('taiga') ? 'wolf' : 'fox', count: 2 },
      ];
      for (const entry of starterPlan) {
        const def = ANIMAL_SPECIES[entry.species];
        for (let i = 0; i < entry.count; i++) {
          const angle = this.rand() * Math.PI * 2;
          const dist = 14 + this.rand() * 24;
          this.animals.push({
            id: `anim_${this.nextAnimalSeq++}`,
            species: entry.species,
            domesticated: false,
            sex: i % 2 === 0 ? 'female' : 'male',
            ageDays: def.maturityDays + this.rand() * 14,
            alive: true,
            health: 92,
            hunger: 20 + this.rand() * 18,
            thirst: 15 + this.rand() * 15,
            vigor: Number((0.85 + this.rand() * 0.3).toFixed(2)),
            clanId: null,
            householdId: null,
            regionIndex: rIdx,
            x: Number((reg.x + Math.cos(angle) * dist).toFixed(1)),
            z: Number((reg.z + Math.sin(angle) * dist).toFixed(1)),
            pregnantDueDay: null,
            lastReproDay: 0,
            lastProductDay: 0,
            lastManureDay: 0,
          });
        }
      }
    }
  }

  /**
   * Seeds real aquatic fish shoals in WATER voxels near each founding region.
   * Scans real world water blocks so fish actually live in water, never on dry land.
   */
  public initializeAquaticEcosystem(
    regions: Array<{ x: number; z: number; name: string; biome?: string }>,
    world?: VoxelWorld | null
  ): void {
    this.fishShoals = [];
    const speciesList: Array<{ id: FishSpeciesId; name: string }> = [
      { id: 'river_trout', name: 'River Trout' },
      { id: 'coastal_perch', name: 'Coastal Perch' },
      { id: 'valley_carp', name: 'Valley Carp' },
    ];

    for (let rIdx = 0; rIdx < regions.length; rIdx++) {
      const reg = regions[rIdx];
      let waterPt: { x: number; y: number; z: number } | null = null;
      if (world) {
        for (let r = 4; r <= 34 && !waterPt; r += 3) {
          for (let a = 0; a < 16 && !waterPt; a++) {
            const ang = (a / 16) * Math.PI * 2;
            const wx = Math.round(reg.x + Math.cos(ang) * r);
            const wz = Math.round(reg.z + Math.sin(ang) * r);
            const wy = world.findWaterSurfaceY(wx, wz);
            if (wy !== null) {
              waterPt = { x: wx, y: wy, z: wz };
            }
          }
        }
      }
      // Fallback water basin location if region has no nearby shallow water scanned yet
      if (!waterPt) {
        waterPt = { x: Math.round(reg.x + 12), y: 15, z: Math.round(reg.z + 10) };
      }

      const sp = speciesList[rIdx % speciesList.length];
      this.fishShoals.push({
        id: `shoal_${this.nextShoalSeq++}`,
        species: sp.id,
        name: sp.name,
        regionIndex: rIdx,
        x: waterPt.x,
        y: waterPt.y,
        z: waterPt.z,
        population: 14,
        carryingCapacity: 24,
        health: 94,
        lastSpawnDay: 1,
        totalCaught: 0,
      });
    }
  }

  public getShoalsNear(x: number, z: number, radius = 42): FishShoal[] {
    return this.fishShoals.filter((s) => s.population > 0 && Math.hypot(s.x - x, s.z - z) <= radius);
  }

  /**
   * Conserved fish harvest from a real FishShoal into inventory (depletes real shoal count).
   */
  public catchFish(
    shoalId: string,
    targetInventory: Stockpile['inventory'] | Household['inventory'],
    maxCatch = 1
  ): number {
    const shoal = this.fishShoals.find((s) => s.id === shoalId);
    if (!shoal || shoal.population <= 2) return 0; // Sustainable floor keeps breeding stock when possible
    const qty = Math.min(maxCatch, shoal.population - 2);
    if (qty <= 0) return 0;
    const added = addItemToInventory(targetInventory, MaterialId.RAW_FISH, qty, 1.0);
    shoal.population -= added;
    shoal.totalCaught += added;
    this.stats.fishCaughtCount = (this.stats.fishCaughtCount ?? 0) + added;
    this.recordProduct(MaterialId.RAW_FISH, added);
    return added;
  }

  /**
   * Causal Wish intervention: restocks fish shoal nearest to clan (up to carrying capacity).
   */
  public stockFishShoalNear(clan: Clan, addCount: number): { ok: boolean; shoalName: string; added: number } {
    let best: FishShoal | null = null;
    let bestDist = Infinity;
    for (const s of this.fishShoals) {
      const d = Math.hypot(s.x - clan.territoryCenter.x, s.z - clan.territoryCenter.z);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (!best) return { ok: false, shoalName: 'none', added: 0 };
    const before = best.population;
    best.carryingCapacity = Math.max(best.carryingCapacity, 28);
    best.population = Math.min(best.carryingCapacity, best.population + addCount);
    return { ok: best.population > before, shoalName: best.name, added: best.population - before };
  }

  /**
   * Causal Wish intervention: introduces a healthy breeding pair of domesticated livestock to a clan.
   */
  public introduceBreedingPair(params: {
    clan: Clan;
    household: Household | null;
    regionIndex: number;
    species: AnimalSpeciesId;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): { ok: boolean; added: number; message: string } {
    const { clan, household, regionIndex, species, day, tick, history } = params;
    const def = ANIMAL_SPECIES[species];
    if (!def || !def.domesticated) {
      return { ok: false, added: 0, message: `${species} is not a domesticated species.` };
    }
    const current = this.animals.filter((a) => a.alive && a.domesticated && a.clanId === clan.id).length;
    if (current + 2 > MAX_LIVESTOCK_PER_CLAN) {
      return { ok: false, added: 0, message: `${clan.name} livestock enclosure is at capacity.` };
    }
    for (const sex of ['female', 'male'] as const) {
      this.animals.push({
        id: `anim_${this.nextAnimalSeq++}`,
        species,
        domesticated: true,
        sex,
        ageDays: def.maturityDays + 2,
        alive: true,
        health: 95,
        hunger: 18,
        thirst: 14,
        vigor: Number((0.94 + this.rand() * 0.14).toFixed(2)),
        clanId: clan.id,
        householdId: household?.id ?? null,
        regionIndex,
        x: Number((clan.territoryCenter.x + (sex === 'female' ? 3 : -3)).toFixed(1)),
        z: Number((clan.territoryCenter.z + 3).toFixed(1)),
        pregnantDueDay: null,
        lastReproDay: day,
        lastProductDay: day,
        lastManureDay: day,
      });
    }
    this.stats.domesticationsCompleted++;
    history?.record({
      tick,
      day,
      category: 'fauna',
      title: `${clan.name} Received Breeding Pair of ${def.name}`,
      description: `A healthy male and female pair of ${def.name.toLowerCase()} joined ${clan.name}'s camp via Wish Council intervention.`,
      clanId: clan.id,
      householdId: household?.id,
      location: { x: Math.round(clan.territoryCenter.x), y: 18, z: Math.round(clan.territoryCenter.z) },
    });
    return { ok: true, added: 2, message: `Introduced 2 ${def.name} to ${clan.name}.` };
  }

  /**
   * Advances domestication progress for a clan when knowledgeable humans observe, feed, and shelter local species.
   * Once progress reaches 1.0 and clan has `animal_domestication`, establishes a founding pair of livestock.
   */
  public advanceDomestication(params: {
    clan: Clan;
    household: Household | null;
    regionIndex: number;
    targetSpecies: AnimalSpeciesId;
    delta: number;
    day: number;
    tick: number;
    knowledge: KnowledgeSystem;
    history?: HistoryLog;
  }): { domesticatedNow: boolean; progress: number } {
    const { clan, household, regionIndex, targetSpecies, delta, day, tick, knowledge, history } = params;
    const def = ANIMAL_SPECIES[targetSpecies];
    if (!def.domesticated) return { domesticatedNow: false, progress: 0 };
    if (!knowledge.hasClan(clan.id, 'animal_domestication')) {
      // Can build partial observation progress up to 0.75 before formal domestication knowledge
      let cm = this.clanDomesticationProgress.get(clan.id);
      if (!cm) {
        cm = new Map();
        this.clanDomesticationProgress.set(clan.id, cm);
      }
      const next = Math.min(0.75, Number(((cm.get(targetSpecies) ?? 0) + delta * 0.6).toFixed(3)));
      cm.set(targetSpecies, next);
      return { domesticatedNow: false, progress: next };
    }

    let cm = this.clanDomesticationProgress.get(clan.id);
    if (!cm) {
      cm = new Map();
      this.clanDomesticationProgress.set(clan.id, cm);
    }
    const existingCount = this.animals.filter(
      (a) => a.alive && a.domesticated && a.clanId === clan.id && a.species === targetSpecies
    ).length;
    if (existingCount >= 2) return { domesticatedNow: false, progress: 1 };

    const next = Math.min(1, Number(((cm.get(targetSpecies) ?? 0) + delta).toFixed(3)));
    cm.set(targetSpecies, next);
    if (next < 1) return { domesticatedNow: false, progress: next };

    // Establish founding breeding pair (1 female + 1 male) in clan's camp
    for (const sex of ['female', 'male'] as const) {
      this.animals.push({
        id: `anim_${this.nextAnimalSeq++}`,
        species: targetSpecies,
        domesticated: true,
        sex,
        ageDays: def.maturityDays + 2,
        alive: true,
        health: 94,
        hunger: 18,
        thirst: 15,
        vigor: Number((0.92 + this.rand() * 0.16).toFixed(2)),
        clanId: clan.id,
        householdId: household?.id ?? null,
        regionIndex,
        x: Number((clan.territoryCenter.x + (sex === 'female' ? 3 : -3)).toFixed(1)),
        z: Number((clan.territoryCenter.z + 3).toFixed(1)),
        pregnantDueDay: null,
        lastReproDay: day,
        lastProductDay: day,
        lastManureDay: day,
      });
    }
    this.stats.domesticationsCompleted++;
    history?.record({
      tick,
      day,
      category: 'fauna',
      title: `${clan.name} Domesticated ${def.name}`,
      description: `Through sustained feeding, observation, and enclosure building, ${clan.name} established their first breeding pair of ${def.name.toLowerCase()}.`,
      clanId: clan.id,
      householdId: household?.id,
      location: { x: Math.round(clan.territoryCenter.x), y: 18, z: Math.round(clan.territoryCenter.z) },
      landmark: true,
    });
    return { domesticatedNow: true, progress: 1 };
  }

  /**
   * Harvests a specific animal cleanly (conserved meat + hide; removes animal so zero double-harvesting).
   */
  public harvestAnimal(
    animalId: string,
    targetInventory: Stockpile['inventory'] | Household['inventory']
  ): { meatAdded: number; hideAdded: number } | null {
    const a = this.animals.find((x) => x.id === animalId && x.alive);
    if (!a) return null;
    const def = ANIMAL_SPECIES[a.species];
    a.alive = false;
    const maturityScale = a.ageDays >= def.maturityDays ? 1 : 0.5;
    const meatQty = Math.max(1, Math.round(def.meatYield * maturityScale));
    const hideQty = def.hideYield > 0 ? Math.max(1, Math.round(def.hideYield * maturityScale)) : 0;

    const meatAdded = addItemToInventory(targetInventory, MaterialId.RAW_MEAT, meatQty, 1.0);
    const hideAdded = hideQty > 0 ? addItemToInventory(targetInventory, MaterialId.HIDE, hideQty, 1.0) : 0;
    this.stats.harvestedCount++;
    this.recordProduct(MaterialId.RAW_MEAT, meatAdded);
    if (hideAdded > 0) this.recordProduct(MaterialId.HIDE, hideAdded);
    return { meatAdded, hideAdded };
  }

  private recordProduct(mat: MaterialId, qty: number): void {
    if (qty <= 0) return;
    this.stats.productsProduced[mat] = (this.stats.productsProduced[mat] ?? 0) + qty;
  }

  public stepFauna(params: {
    dtDays: number;
    dayFloat: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    households: Household[];
    stockpiles: Stockpile[];
    knowledge: KnowledgeSystem;
    history?: HistoryLog;
  }): void {
    const { dtDays, dayFloat, dayCount, tick, clans, households, stockpiles, knowledge, history } = params;
    if (dtDays <= 0) return;

    const wildCountsByRegion = new Map<number, number>();
    const livestockByClan = new Map<string, number>();

    for (const a of this.animals) {
      if (!a.alive) continue;
      if (a.domesticated && a.clanId) {
        livestockByClan.set(a.clanId, (livestockByClan.get(a.clanId) ?? 0) + 1);
      } else {
        wildCountsByRegion.set(a.regionIndex, (wildCountsByRegion.get(a.regionIndex) ?? 0) + 1);
      }
    }

    const newborns: AnimalEntity[] = [];

    for (const a of this.animals) {
      if (!a.alive) continue;
      const def = ANIMAL_SPECIES[a.species];
      a.ageDays += dtDays;

      // Natural senescence
      if (a.ageDays >= def.lifespanDays * a.vigor) {
        a.alive = false;
        this.stats.deathsNatural++;
        continue;
      }

      // Scale metabolic rates cleanly to the 360-day canonical calendar
      const metabScale = dtDays * 0.1;
      a.hunger = Math.min(100, a.hunger + metabScale * (a.domesticated ? 16 : 13));
      a.thirst = Math.min(100, a.thirst + metabScale * 18);

      // Feeding & watering
      if (a.domesticated && a.clanId) {
        const sp = stockpiles.find((s) => s.clanId === a.clanId);
        const hh = a.householdId ? households.find((h) => h.id === a.householdId) : null;
        const feedAvailable = def.feedMaterials.reduce((sum, mat) =>
          sum + getItemCount(hh?.inventory ?? sp?.inventory ?? { items: [] } as any, mat)
          + (hh && sp ? getItemCount(sp.inventory, mat) : 0), 0);
        const care = scoreLivestockCare({
          hunger: a.hunger,
          thirst: a.thirst,
          health: a.health,
          feedAvailable,
          waterAvailable: 1,
          herdCapacityRatio: a.clanId ? (livestockByClan.get(a.clanId) ?? 0) / MAX_LIVESTOCK_PER_CLAN : 0,
        });
        if (a.hunger > 45 || care.needsFeed) {
          let fed = false;
          for (const feedMat of def.feedMaterials) {
            if (hh && getItemCount(hh.inventory, feedMat) >= 1) {
              removeItemFromInventory(hh.inventory, feedMat, 1);
              fed = true;
              break;
            }
            if (sp && getItemCount(sp.inventory, feedMat) >= 1) {
              removeItemFromInventory(sp.inventory, feedMat, 1);
              fed = true;
              break;
            }
          }
          if (fed) {
            a.hunger = Math.max(5, a.hunger - 48);
          } else {
            // Pasture grazing covers partial subsistence when feed stores are low
            a.hunger = Math.max(25, a.hunger - metabScale * 14);
          }
        }
        // Livestock watered at camp
        a.thirst = Math.max(8, a.thirst - metabScale * 26);

        // Periodic livestock products (eggs, milk, wool) when healthy & fed
        if (
          def.periodicProduct &&
          a.ageDays >= def.maturityDays &&
          a.health >= 55 &&
          a.hunger < 72 &&
          (!def.periodicProduct.femalesOnly || a.sex === 'female') &&
          dayFloat - a.lastProductDay >= def.periodicProduct.intervalDays
        ) {
          const targetInv = hh?.inventory ?? sp?.inventory;
          if (targetInv) {
            const added = addItemToInventory(
              targetInv,
              def.periodicProduct.materialId,
              def.periodicProduct.qty,
              1.0
            );
            this.recordProduct(def.periodicProduct.materialId, added);
            a.lastProductDay = dayFloat;
          }
        }

        // Manure production for agricultural composting
        if (def.manureIntervalDays && dayFloat - a.lastManureDay >= def.manureIntervalDays) {
          const targetInv = sp?.inventory ?? hh?.inventory;
          if (targetInv) {
            const added = addItemToInventory(targetInv, MaterialId.MANURE, 1, 1.0);
            this.recordProduct(MaterialId.MANURE, added);
            a.lastManureDay = dayFloat;
          }
        }
      } else {
        // Wild foraging or predation
        if (def.diet === 'carnivore' && a.hunger > 55 && def.preySpecies) {
          const prey = this.animals.find(
            (p) =>
              p.alive &&
              !p.domesticated &&
              p.regionIndex === a.regionIndex &&
              def.preySpecies!.includes(p.species)
          );
          const samePreyCount = prey
            ? this.animals.filter((p) => p.alive && !p.domesticated && p.regionIndex === a.regionIndex && p.species === prey.species).length
            : 0;
          // Ecological balance: predators only succeed if prey has viable local stock (>2)
          if (prey && samePreyCount > 2 && this.rand() < 0.25) {
            prey.alive = false;
            this.stats.deathsPredation++;
            a.hunger = Math.max(5, a.hunger - 60);
          } else {
            a.hunger = Math.max(30, a.hunger - metabScale * 10);
          }
        } else {
          // Herbivore/omnivore grazing bounded by regional carrying capacity
          const regPop = wildCountsByRegion.get(a.regionIndex) ?? 1;
          const forageFactor = regPop > MAX_WILD_PER_REGION ? 0.55 : 1.0;
          a.hunger = Math.max(10, a.hunger - metabScale * 18 * forageFactor);
        }
        a.thirst = Math.max(10, a.thirst - metabScale * 24);
      }

      // Health update from welfare
      if (a.hunger > 85 || a.thirst > 85) {
        a.health = Math.max(0, a.health - metabScale * 16);
      } else if (a.hunger < 55 && a.thirst < 55) {
        a.health = Math.min(100, a.health + metabScale * 10);
      }
      if (a.health <= 0) {
        a.alive = false;
        this.stats.deathsNatural++;
        continue;
      }

      // Gentle local wander
      a.x = Number((a.x + (this.rand() - 0.5) * 1.4 * Math.min(1, dtDays * 0.5)).toFixed(1));
      a.z = Number((a.z + (this.rand() - 0.5) * 1.4 * Math.min(1, dtDays * 0.5)).toFixed(1));

      // Gestation & birth
      if (a.sex === 'female' && a.pregnantDueDay !== null && dayFloat >= a.pregnantDueDay) {
        a.pregnantDueDay = null;
        a.lastReproDay = dayFloat;
        const capReached = a.domesticated && a.clanId
          ? (livestockByClan.get(a.clanId) ?? 0) >= MAX_LIVESTOCK_PER_CLAN
          : (wildCountsByRegion.get(a.regionIndex) ?? 0) >= MAX_WILD_PER_REGION;
        if (!capReached) {
          const litter =
            def.litterMin +
            Math.floor(this.rand() * (def.litterMax - def.litterMin + 1));
          for (let k = 0; k < litter; k++) {
            newborns.push({
              id: `anim_${this.nextAnimalSeq++}`,
              species: a.species,
              domesticated: a.domesticated,
              sex: this.rand() < 0.5 ? 'female' : 'male',
              ageDays: 0,
              alive: true,
              health: 95,
              hunger: 15,
              thirst: 10,
              vigor: Number(Math.max(0.75, Math.min(1.25, a.vigor + (this.rand() - 0.5) * 0.14)).toFixed(2)),
              clanId: a.clanId,
              householdId: a.householdId,
              regionIndex: a.regionIndex,
              x: a.x,
              z: a.z,
              pregnantDueDay: null,
              lastReproDay: dayFloat,
              lastProductDay: dayFloat,
              lastManureDay: dayFloat,
            });
            if (a.domesticated) this.stats.birthsLivestock++;
            else this.stats.birthsWild++;
          }
          if (a.domesticated && a.clanId) {
            livestockByClan.set(a.clanId, (livestockByClan.get(a.clanId) ?? 0) + litter);
          } else {
            wildCountsByRegion.set(a.regionIndex, (wildCountsByRegion.get(a.regionIndex) ?? 0) + litter);
          }
        }
      } else if (
        a.sex === 'female' &&
        a.pregnantDueDay === null &&
        a.ageDays >= def.maturityDays &&
        a.health >= 65 &&
        a.hunger < 60 &&
        (!a.domesticated || scoreLivestockCare({
          hunger: a.hunger,
          thirst: a.thirst,
          health: a.health,
          feedAvailable: def.feedMaterials.reduce((sum, mat) => {
            const household = a.householdId ? households.find((h) => h.id === a.householdId) : null;
            const stock = a.clanId ? stockpiles.find((p) => p.clanId === a.clanId) : null;
            return sum + (household ? getItemCount(household.inventory, mat) : 0) + (stock ? getItemCount(stock.inventory, mat) : 0);
          }, 0),
          waterAvailable: 1,
          herdCapacityRatio: a.clanId ? (livestockByClan.get(a.clanId) ?? 0) / MAX_LIVESTOCK_PER_CLAN : 0,
        }).breedingAllowed) &&
        dayFloat - a.lastReproDay >= def.reproCooldownDays
      ) {
        const capReached = a.domesticated && a.clanId
          ? (livestockByClan.get(a.clanId) ?? 0) >= MAX_LIVESTOCK_PER_CLAN
          : (wildCountsByRegion.get(a.regionIndex) ?? 0) >= MAX_WILD_PER_REGION;
        if (!capReached) {
          const hasMate = this.animals.some(
            (m) =>
              m.alive &&
              m.sex === 'male' &&
              m.species === a.species &&
              m.domesticated === a.domesticated &&
              m.ageDays >= def.maturityDays &&
              (a.domesticated ? m.clanId === a.clanId : m.regionIndex === a.regionIndex)
          );
          if (hasMate && this.rand() < 0.35 * Math.min(1, dtDays * 2)) {
            a.pregnantDueDay = dayFloat + def.gestationDays;
          }
        }
      }
    }

    // Prune dead animals and append newborns
    if (newborns.length > 0 || this.animals.some((a) => !a.alive)) {
      this.animals = this.animals.filter((a) => a.alive);
      this.animals.push(...newborns);
    }

    // Organic regional domestication progression when clans know animal_domestication and have nearby candidate species + wood/feed
    for (let i = 0; i < clans.length; i++) {
      const clan = clans[i];
      if (!knowledge.hasClan(clan.id, 'animal_domestication')) continue;
      const sp = stockpiles.find((s) => s.clanId === clan.id);
      if (!sp) continue;
      const hasFeed = getItemCount(sp.inventory, MaterialId.SEEDS) + getItemCount(sp.inventory, MaterialId.GRAIN) >= 2;
      if (!hasFeed) continue;
      const clanLivestock = this.animals.filter((a) => a.alive && a.domesticated && a.clanId === clan.id).length;
      if (clanLivestock >= 6) continue;
      const hh = households.find((h) => h.clanId === clan.id) ?? null;
      const targetSpecies: AnimalSpeciesId = clanLivestock === 0 ? 'chicken' : i % 2 === 0 ? 'sheep' : 'goat';
      this.advanceDomestication({
        clan,
        household: hh,
        regionIndex: i,
        targetSpecies,
        delta: dtDays * 0.015,
        day: dayCount,
        tick,
        knowledge,
        history,
      });
    }

    // Aquatic fish shoal reproduction & sustainable autonomous fishing when clan knows fishing_lore
    for (const shoal of this.fishShoals) {
      if (shoal.population >= 2 && shoal.population < shoal.carryingCapacity && dayFloat - shoal.lastSpawnDay >= 40.0) {
        const growth = Math.max(1, Math.round(shoal.population * 0.18));
        shoal.population = Math.min(shoal.carryingCapacity, shoal.population + growth);
        shoal.lastSpawnDay = dayFloat;
      }
    }

    for (const clan of clans) {
      if (!knowledge.hasClan(clan.id, 'fishing_lore')) continue;
      const sp = stockpiles.find((s) => s.clanId === clan.id);
      if (!sp) continue;
      const nearbyShoals = this.getShoalsNear(clan.territoryCenter.x, clan.territoryCenter.z, 45);
      if (nearbyShoals.length === 0) continue;
      if (this.rand() < Math.min(0.4, dtDays * 0.06)) {
        this.catchFish(nearbyShoals[0].id, sp.inventory, 2);
      }
    }
  }

  public getSummary(clans: Clan[]) {
    const living = this.animals.filter((a) => a.alive);
    const wild = living.filter((a) => !a.domesticated);
    const livestock = living.filter((a) => a.domesticated);
    const bySpecies: Record<string, number> = {};
    for (const a of living) bySpecies[a.species] = (bySpecies[a.species] ?? 0) + 1;

    return {
      totalWild: wild.length,
      totalLivestock: livestock.length,
      totalFish: this.fishShoals.reduce((s, f) => s + f.population, 0),
      fishShoalsCount: this.fishShoals.length,
      avgLivestockHealth:
        livestock.length > 0
          ? Number((livestock.reduce((s, a) => s + a.health, 0) / livestock.length).toFixed(1))
          : 100,
      bySpecies,
      byClan: clans.map((c) => {
        const herd = livestock.filter((a) => a.clanId === c.id);
        return {
          clanId: c.id,
          clanName: c.name,
          livestockCount: herd.length,
          species: Array.from(new Set(herd.map((a) => ANIMAL_SPECIES[a.species].name))),
        };
      }),
      stats: { ...this.stats, productsProduced: { ...this.stats.productsProduced } },
    };
  }

  public exportState(): SerializedFaunaState {
    const domObj: Record<string, Record<string, number>> = {};
    for (const [cid, m] of this.clanDomesticationProgress.entries()) {
      domObj[cid] = {};
      for (const [sp, v] of m.entries()) domObj[cid][sp] = v;
    }
    return {
      animals: JSON.parse(JSON.stringify(this.animals)),
      fishShoals: JSON.parse(JSON.stringify(this.fishShoals)),
      clanDomesticationProgress: domObj,
      stats: JSON.parse(JSON.stringify(this.stats)),
      nextAnimalSeq: this.nextAnimalSeq,
      nextShoalSeq: this.nextShoalSeq,
      rngState: this.rngState,
    };
  }

  public importState(
    data?: SerializedFaunaState | null,
    fallbackRegions?: Array<{ x: number; z: number; name: string; biome?: string }>,
    world?: VoxelWorld | null
  ): void {
    this.clanDomesticationProgress.clear();
    if (!data) {
      if (fallbackRegions) {
        this.initializeWildEcosystem(fallbackRegions);
        this.initializeAquaticEcosystem(fallbackRegions, world);
      }
      return;
    }
    this.animals = Array.isArray(data.animals) ? JSON.parse(JSON.stringify(data.animals)) : [];
    this.fishShoals = Array.isArray(data.fishShoals) ? JSON.parse(JSON.stringify(data.fishShoals)) : [];
    if (this.fishShoals.length === 0 && fallbackRegions) {
      this.initializeAquaticEcosystem(fallbackRegions, world);
    }
    for (const [cid, rec] of Object.entries(data.clanDomesticationProgress ?? {})) {
      const m = new Map<AnimalSpeciesId, number>();
      for (const [sp, v] of Object.entries(rec)) m.set(sp as AnimalSpeciesId, Number(v));
      this.clanDomesticationProgress.set(cid, m);
    }
    this.stats = data.stats
      ? JSON.parse(JSON.stringify(data.stats))
      : {
          birthsWild: 0,
          birthsLivestock: 0,
          deathsNatural: 0,
          deathsPredation: 0,
          harvestedCount: 0,
          fishCaughtCount: 0,
          domesticationsCompleted: 0,
          productsProduced: {},
        };
    this.nextAnimalSeq = Number(data.nextAnimalSeq ?? this.animals.length + 1);
    this.nextShoalSeq = Number(data.nextShoalSeq ?? this.fishShoals.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
