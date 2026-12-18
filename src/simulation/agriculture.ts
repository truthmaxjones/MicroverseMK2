/**
 * Autonomous Agriculture, Crop Diversity, Selective Seed Breeding, Rain/Soil & Spoilage System (Phase C).
 *
 * - Supports 5 distinct crop families: vegetables (roots/greens), grain (cereals), legumes
 *   (protein-rich nitrogen-fixers), herbs (culinary/medicinal), and perennial fruit orchards.
 * - Real climate/season effects, soil fertility, moisture, watering/irrigation, active rain
 *   weather effects, composting (manure/ash/leaves), selective seed breeding quality, and labor.
 * - Food perishability decays condition on perishable items across inventories and stockpiles,
 *   honestly accounting spoiled units while giving cooked/preserved foods longer shelf life.
 */

import { MaterialId, getFoodShelfLifeDays } from './materials';
import {
  Inventory,
  addItemToInventory,
  getItemCount,
  removeItemFromInventory,
  type Stockpile,
} from './inventory';
import type { Clan, Household } from './society';
import type { Inhabitant } from './inhabitants';
import { dayToSeason, type HistoryLog, type SeasonName } from './history';
import type { KnowledgeSystem } from './knowledge';
import { createPRNG, hashSeedString } from './noise';

export type CropFamilyId = 'vegetables' | 'grain' | 'legumes' | 'herbs' | 'orchard';
export type CropStage = 'planted' | 'sprouting' | 'growing' | 'mature' | 'withered';

export interface CropSpec {
  id: CropFamilyId;
  name: string;
  varieties: string[];
  outputMaterialId: MaterialId;
  growthDays: number;
  baseYield: number;
  seedReturn: number;
  minMoisture: number;
  frostSensitive: boolean;
  perennial: boolean;
  /** Legumes replenish soil nitrogen rather than depleting it heavily */
  nitrogenFixer?: boolean;
}

export const CROP_SPECS: Record<CropFamilyId, CropSpec> = {
  vegetables: {
    id: 'vegetables',
    name: 'Garden Vegetables & Roots',
    varieties: ['Potatoes', 'Carrots', 'Onions', 'Turnips', 'Cabbage'],
    outputMaterialId: MaterialId.VEGETABLES,
    growthDays: 4.5,
    baseYield: 4,
    seedReturn: 2,
    minMoisture: 0.32,
    frostSensitive: true,
    perennial: false,
  },
  grain: {
    id: 'grain',
    name: 'Cereal Grain',
    varieties: ['Wheat', 'Barley', 'Oats', 'Millet'],
    outputMaterialId: MaterialId.GRAIN,
    growthDays: 6.0,
    baseYield: 5,
    seedReturn: 2,
    minMoisture: 0.25,
    frostSensitive: true,
    perennial: false,
  },
  legumes: {
    id: 'legumes',
    name: 'Nitrogen-Fixing Legumes',
    varieties: ['Lentils', 'Field Beans', 'Sweet Peas', 'Chickpeas'],
    outputMaterialId: MaterialId.LEGUMES,
    growthDays: 5.0,
    baseYield: 4,
    seedReturn: 2,
    minMoisture: 0.28,
    frostSensitive: true,
    perennial: false,
    nitrogenFixer: true,
  },
  herbs: {
    id: 'herbs',
    name: 'Culinary & Medicinal Herbs',
    varieties: ['Thyme', 'Sage', 'Mint', 'Chamomile'],
    outputMaterialId: MaterialId.HERBS,
    growthDays: 3.8,
    baseYield: 3,
    seedReturn: 2,
    minMoisture: 0.26,
    frostSensitive: false,
    perennial: true,
  },
  orchard: {
    id: 'orchard',
    name: 'Fruit Orchard',
    varieties: ['Apples', 'Pears', 'Plums', 'Figs'],
    outputMaterialId: MaterialId.FRUIT,
    growthDays: 12.0,
    baseYield: 5,
    seedReturn: 1,
    minMoisture: 0.28,
    frostSensitive: false,
    perennial: true,
  },
};

export interface FarmPlot {
  id: string;
  clanId: string;
  householdId: string | null;
  crop: CropFamilyId;
  variety: string;
  x: number;
  y: number;
  z: number;
  stage: CropStage;
  growthProgress: number; // 0..1
  soilFertility: number; // 0..1
  moisture: number; // 0..1
  weedLevel: number; // 0..1
  irrigated: boolean;
  /** Selective seed breeding adaptation quality (0.85..1.35) */
  seedQuality?: number;
  plantedDay: number;
  lastHarvestDay: number;
  totalYieldUnits: number;
  failureReason: string | null;
}

export interface ActiveRainEvent {
  clanId: string;
  x: number;
  z: number;
  expiresDay: number;
  intensity: number; // 0..1
}

export interface AgricultureStats {
  plotsCreated: number;
  harvestsCompleted: number;
  totalFoodHarvested: number;
  seedsReclaimed: number;
  cropFailuresFrost: number;
  cropFailuresDrought: number;
  cropFailuresSoil: number;
  compostApplications: number;
  foodUnitsSpoiled: number;
  rainEventsCompleted?: number;
}

export interface SerializedAgricultureState {
  plots: FarmPlot[];
  activeRainEvents?: ActiveRainEvent[];
  clanSeedQuality?: Record<string, number>;
  stats: AgricultureStats;
  nextPlotSeq: number;
  rngState: number;
}

const MAX_PLOTS_PER_CLAN = 8;

export class AgricultureSystem {
  public plots: FarmPlot[] = [];
  public activeRainEvents: ActiveRainEvent[] = [];
  /** Gradually bred local seed quality per clan (1.0 -> up to 1.35 through harvests) */
  public clanSeedQuality: Record<string, number> = {};
  public stats: AgricultureStats = {
    plotsCreated: 0,
    harvestsCompleted: 0,
    totalFoodHarvested: 0,
    seedsReclaimed: 0,
    cropFailuresFrost: 0,
    cropFailuresDrought: 0,
    cropFailuresSoil: 0,
    compostApplications: 0,
    foodUnitsSpoiled: 0,
    rainEventsCompleted: 0,
  };

  private nextPlotSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_agriculture');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  /**
   * Triggers a real localized rain event over a clan's territory (e.g., from a Wish Council intervention).
   */
  public applyRainBoost(
    clan: Clan,
    moistureBoost: number,
    durationDays: number,
    dayCount: number
  ): { plotsMoistened: number } {
    this.activeRainEvents.push({
      clanId: clan.id,
      x: Math.round(clan.territoryCenter.x),
      z: Math.round(clan.territoryCenter.z),
      expiresDay: dayCount + durationDays,
      intensity: Math.min(1, Math.max(0.4, moistureBoost * 2)),
    });
    let plotsMoistened = 0;
    for (const p of this.plots) {
      if (p.clanId !== clan.id) continue;
      p.moisture = Number(Math.min(1, p.moisture + moistureBoost).toFixed(2));
      plotsMoistened++;
    }
    this.stats.rainEventsCompleted = (this.stats.rainEventsCompleted ?? 0) + 1;
    return { plotsMoistened };
  }

  /**
   * Enriches soil fertility across a clan's cultivated plots.
   */
  public enrichSoilArea(clanId: string, fertilityBoost: number): { plotsEnriched: number } {
    let plotsEnriched = 0;
    for (const p of this.plots) {
      if (p.clanId !== clanId) continue;
      p.soilFertility = Number(Math.min(1, p.soilFertility + fertilityBoost).toFixed(2));
      plotsEnriched++;
    }
    return { plotsEnriched };
  }

  /**
   * Establishes a real farm plot or orchard for a clan by consuming 1 real seed from inventory.
   */
  public plantPlot(params: {
    clan: Clan;
    householdId: string | null;
    crop: CropFamilyId;
    x: number;
    y: number;
    z: number;
    seedSource: Inventory;
    day: number;
    tick: number;
    irrigated?: boolean;
    history?: HistoryLog;
  }): FarmPlot | null {
    const { clan, householdId, crop, x, y, z, seedSource, day, tick, irrigated = false, history } = params;
    const clanPlots = this.plots.filter((p) => p.clanId === clan.id);
    if (clanPlots.length >= MAX_PLOTS_PER_CLAN) return null;
    if (getItemCount(seedSource, MaterialId.SEEDS) < 1) return null;

    const removed = removeItemFromInventory(seedSource, MaterialId.SEEDS, 1);
    if (removed < 1) return null;

    const spec = CROP_SPECS[crop];
    const variety = spec.varieties[Math.floor(this.rand() * spec.varieties.length) % spec.varieties.length];
    const seedQuality = this.clanSeedQuality[clan.id] ?? 1.0;

    const plot: FarmPlot = {
      id: `plot_${this.nextPlotSeq++}`,
      clanId: clan.id,
      householdId,
      crop,
      variety,
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z),
      stage: 'planted',
      growthProgress: 0,
      soilFertility: Number((0.68 + this.rand() * 0.24).toFixed(2)),
      moisture: Number((irrigated ? 0.8 : 0.54 + this.rand() * 0.22).toFixed(2)),
      weedLevel: 0.05,
      irrigated,
      seedQuality: Number(seedQuality.toFixed(2)),
      plantedDay: day,
      lastHarvestDay: 0,
      totalYieldUnits: 0,
      failureReason: null,
    };
    this.plots.push(plot);
    this.stats.plotsCreated++;

    if (clanPlots.length === 0) {
      history?.record({
        tick,
        day,
        category: 'agriculture',
        title: `${clan.name} Established First ${spec.name} Plot`,
        description: `${clan.name} tilled and sowed ${variety} (${spec.name}) near camp, beginning autonomous agriculture.`,
        clanId: clan.id,
        householdId: householdId ?? undefined,
        location: { x: plot.x, y: plot.y, z: plot.z },
        landmark: true,
      });
    }
    return plot;
  }

  /** Applies manure, ash, or leaf compost to restore soil fertility. */
  public fertilizePlot(plotId: string, sourceInv: Inventory): boolean {
    const plot = this.plots.find((p) => p.id === plotId);
    if (!plot) return false;
    const mat =
      getItemCount(sourceInv, MaterialId.MANURE) > 0
        ? MaterialId.MANURE
        : getItemCount(sourceInv, MaterialId.ASH) > 0
        ? MaterialId.ASH
        : getItemCount(sourceInv, MaterialId.LEAVES) > 0
        ? MaterialId.LEAVES
        : null;
    if (!mat) return false;
    removeItemFromInventory(sourceInv, mat, 1);
    const boost = mat === MaterialId.MANURE ? 0.34 : mat === MaterialId.ASH ? 0.24 : 0.16;
    plot.soilFertility = Number(Math.min(1, plot.soilFertility + boost).toFixed(2));
    plot.weedLevel = Math.max(0, plot.weedLevel - 0.25);
    this.stats.compostApplications++;
    return true;
  }

  /** Harvests a mature plot into real storage, reclaiming selectively improved seeds and updating soil fertility. */
  public harvestPlot(
    plotId: string,
    targetInv: Inventory,
    day: number,
    tick: number,
    history?: HistoryLog,
    toolYieldMultiplier = 1.0
  ): { foodAdded: number; seedsAdded: number } | null {
    const plot = this.plots.find((p) => p.id === plotId);
    if (!plot || plot.stage !== 'mature') return null;

    const spec = CROP_SPECS[plot.crop];
    const seedQ = plot.seedQuality ?? 1.0;
    const qualityMult = Math.max(
      0.4,
      (plot.soilFertility * 0.65 + plot.moisture * 0.35) * (1 - plot.weedLevel * 0.35) * seedQ * toolYieldMultiplier
    );
    const yieldQty = Math.max(1, Math.round(spec.baseYield * qualityMult));
    const foodAdded = addItemToInventory(targetInv, spec.outputMaterialId, yieldQty, 1.0);
    const seedsAdded = addItemToInventory(targetInv, MaterialId.SEEDS, spec.seedReturn, 1.0);

    // Selective seed saving gradually improves clan seed adaptation quality
    const prevClanSeedQ = this.clanSeedQuality[plot.clanId] ?? 1.0;
    this.clanSeedQuality[plot.clanId] = Number(Math.min(1.35, prevClanSeedQ + 0.025).toFixed(3));
    plot.seedQuality = this.clanSeedQuality[plot.clanId];

    plot.totalYieldUnits += foodAdded;
    plot.lastHarvestDay = day;
    if (spec.nitrogenFixer) {
      // Legumes enrich soil nitrogen slightly instead of heavily depleting it
      plot.soilFertility = Number(Math.min(0.95, plot.soilFertility + 0.06).toFixed(2));
    } else {
      plot.soilFertility = Number(Math.max(0.18, plot.soilFertility - (spec.perennial ? 0.08 : 0.18)).toFixed(2));
    }
    plot.growthProgress = spec.perennial ? 0.55 : 0;
    plot.stage = spec.perennial ? 'growing' : 'planted';
    plot.weedLevel = Math.min(1, plot.weedLevel + 0.12);

    this.stats.harvestsCompleted++;
    this.stats.totalFoodHarvested += foodAdded;
    this.stats.seedsReclaimed += seedsAdded;

    if (this.stats.harvestsCompleted === 1) {
      history?.record({
        tick,
        day,
        category: 'agriculture',
        title: `First Cultivated Harvest (${plot.variety})`,
        description: `Harvested ${foodAdded} ${plot.variety} and saved ${seedsAdded} selected seeds for future planting.`,
        clanId: plot.clanId,
        householdId: plot.householdId ?? undefined,
        location: { x: plot.x, y: plot.y, z: plot.z },
        landmark: true,
      });
    }
    return { foodAdded, seedsAdded };
  }

  public stepAgricultureAndSpoilage(params: {
    dtDays: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    households: Household[];
    stockpiles: Stockpile[];
    inhabitants: Inhabitant[];
    knowledge: KnowledgeSystem;
    history?: HistoryLog;
  }): void {
    const { dtDays, dayCount, tick, clans, households, stockpiles, inhabitants, knowledge, history } = params;
    if (dtDays <= 0) return;

    const season: SeasonName = dayToSeason(dayCount);
    const isWinter = season === 'Winter';
    const isSummer = season === 'Summer';

    // Prune expired rain events
    this.activeRainEvents = this.activeRainEvents.filter((r) => r.expiresDay >= dayCount);

    // 1. Advance existing farm plots & orchards
    for (const plot of this.plots) {
      const spec = CROP_SPECS[plot.crop];
      const sp = stockpiles.find((s) => s.clanId === plot.clanId);
      const hh = plot.householdId ? households.find((h) => h.id === plot.householdId) : null;
      const hasActiveRain = this.activeRainEvents.some((r) => r.clanId === plot.clanId);

      // Seasonal moisture drift (Rain & irrigation replenish moisture; Summer dries soil faster)
      const moistureDelta = hasActiveRain
        ? 0.22
        : plot.irrigated
        ? 0.06
        : isSummer
        ? -0.09
        : season === 'Spring' || season === 'Autumn'
        ? 0.04
        : -0.01;
      plot.moisture = Number(Math.max(0.05, Math.min(1, plot.moisture + moistureDelta * dtDays)).toFixed(2));
      plot.weedLevel = Number(Math.min(1, plot.weedLevel + dtDays * 0.04).toFixed(2));

      // Autonomous composting if clan knows composting and soil fertility drops
      if (plot.soilFertility < 0.48 && knowledge.hasClan(plot.clanId, 'composting') && sp) {
        this.fertilizePlot(plot.id, sp.inventory);
      }

      // Autonomous irrigation upgrade if clan knows irrigation and has stone/wood
      if (!plot.irrigated && knowledge.hasClan(plot.clanId, 'irrigation') && sp) {
        if (getItemCount(sp.inventory, MaterialId.RAW_STONE) >= 2 && getItemCount(sp.inventory, MaterialId.WOOD) >= 1) {
          removeItemFromInventory(sp.inventory, MaterialId.RAW_STONE, 2);
          removeItemFromInventory(sp.inventory, MaterialId.WOOD, 1);
          plot.irrigated = true;
          plot.moisture = Math.max(plot.moisture, 0.78);
        }
      }

      // Withered plots replant in non-winter if seeds exist
      if (plot.stage === 'withered') {
        if (!isWinter && sp && getItemCount(sp.inventory, MaterialId.SEEDS) >= 1) {
          removeItemFromInventory(sp.inventory, MaterialId.SEEDS, 1);
          plot.stage = 'planted';
          plot.growthProgress = 0;
          plot.failureReason = null;
        }
        continue;
      }

      // Crop failures from genuine seasonal/environmental hazards
      if (isWinter && spec.frostSensitive && plot.stage !== 'mature') {
        if (this.rand() < 0.32 * dtDays) {
          plot.stage = 'withered';
          plot.failureReason = 'Winter frost damage';
          this.stats.cropFailuresFrost++;
          continue;
        }
      }
      if (plot.moisture < spec.minMoisture * 0.6) {
        if (this.rand() < 0.3 * dtDays) {
          plot.stage = 'withered';
          plot.failureReason = 'Drought stress (insufficient moisture)';
          this.stats.cropFailuresDrought++;
          continue;
        }
      }
      if (plot.soilFertility < 0.18) {
        plot.stage = 'withered';
        plot.failureReason = 'Exhausted soil fertility';
        this.stats.cropFailuresSoil++;
        continue;
      }

      // Growth progression
      const seasonRate = isWinter ? (spec.perennial ? 0.15 : 0.1) : season === 'Spring' ? 1.15 : 1.0;
      const envRate = (0.45 + plot.soilFertility * 0.55) * (0.4 + plot.moisture * 0.6) * (1 - plot.weedLevel * 0.25);
      plot.growthProgress = Math.min(1, plot.growthProgress + (dtDays / spec.growthDays) * seasonRate * envRate);

      if (plot.growthProgress >= 1) {
        plot.stage = 'mature';
        const hasAdult = inhabitants.some(
          (a) => a.alive && a.clanId === plot.clanId && (a.lifeStage === 'adult' || a.lifeStage === 'adolescent')
        );
        if (hasAdult && (hh || sp)) {
          this.harvestPlot(plot.id, hh ? hh.inventory : sp!.inventory, dayCount, tick, history);
        }
      } else if (plot.growthProgress >= 0.5) {
        plot.stage = 'growing';
      } else if (plot.growthProgress >= 0.18) {
        plot.stage = 'sprouting';
      }
    }

    // 2. Autonomous farm establishment with rich crop variety when clans learn seed_cultivation
    if (!isWinter) {
      for (const clan of clans) {
        if (!knowledge.hasClan(clan.id, 'seed_cultivation')) continue;
        const clanPlots = this.plots.filter((p) => p.clanId === clan.id);
        if (clanPlots.length >= 5) continue;
        const sp = stockpiles.find((s) => s.clanId === clan.id);
        if (!sp || getItemCount(sp.inventory, MaterialId.SEEDS) < 2) continue;
        const hh = households.find((h) => h.clanId === clan.id) ?? null;

        const existingFamilies = new Set(clanPlots.map((p) => p.crop));
        let crop: CropFamilyId = 'vegetables';
        if (!existingFamilies.has('vegetables')) crop = 'vegetables';
        else if (!existingFamilies.has('grain')) crop = 'grain';
        else if (!existingFamilies.has('legumes')) crop = 'legumes';
        else if (!existingFamilies.has('herbs') && knowledge.hasClan(clan.id, 'herbal_medicine')) crop = 'herbs';
        else if (!existingFamilies.has('orchard') && knowledge.hasClan(clan.id, 'orchard_grafting')) crop = 'orchard';
        else if (!existingFamilies.has('herbs')) crop = 'herbs';
        else crop = 'grain';

        const col = clanPlots.length % 3;
        const row = Math.floor(clanPlots.length / 3);
        this.plantPlot({
          clan,
          householdId: hh?.id ?? null,
          crop,
          x: clan.territoryCenter.x + 6 + col * 3,
          y: sp.position.y,
          z: clan.territoryCenter.z - 5 - row * 3,
          seedSource: sp.inventory,
          day: dayCount,
          tick,
          irrigated: knowledge.hasClan(clan.id, 'irrigation'),
          history,
        });
      }
    }

    // 3. Real Food Perishability & Spoilage (honest conservation: spoiled food decays and is counted)
    const decayInventory = (inv: Inventory, clanId: string | null) => {
      const preserved = knowledge.hasClan(clanId, 'food_preservation');
      const preserveFactor = preserved ? 0.5 : 1.0;
      const seasonTempFactor = isSummer ? 1.25 : isWinter ? 0.65 : 1.0;

      for (let i = inv.items.length - 1; i >= 0; i--) {
        const item = inv.items[i];
        const shelfDays = getFoodShelfLifeDays(item.materialId);
        if (!shelfDays) continue;
        const decay = (dtDays / shelfDays) * preserveFactor * seasonTempFactor;
        item.condition = Number(Math.max(0, item.condition - decay).toFixed(4));
        if (item.condition <= 0.05) {
          const spoiled = Math.min(item.quantity, Math.max(1, Math.ceil(item.quantity * 0.25)));
          item.quantity -= spoiled;
          this.stats.foodUnitsSpoiled += spoiled;
          if (item.quantity <= 0) {
            inv.items.splice(i, 1);
          } else {
            item.condition = 0.55;
          }
        }
      }
    };

    for (const sp of stockpiles) decayInventory(sp.inventory, sp.clanId ?? null);
    for (const hh of households) decayInventory(hh.inventory, hh.clanId);
    for (const a of inhabitants) {
      if (a.alive) decayInventory(a.inventory, a.clanId);
    }
  }

  public getSummary(clans: Clan[]) {
    return {
      totalPlots: this.plots.length,
      maturePlots: this.plots.filter((p) => p.stage === 'mature').length,
      witheredPlots: this.plots.filter((p) => p.stage === 'withered').length,
      irrigatedPlots: this.plots.filter((p) => p.irrigated).length,
      activeRainEvents: this.activeRainEvents.length,
      byClan: clans.map((c) => {
        const cp = this.plots.filter((p) => p.clanId === c.id);
        return {
          clanId: c.id,
          clanName: c.name,
          plots: cp.length,
          seedQuality: this.clanSeedQuality[c.id] ?? 1.0,
          crops: cp.map((p) => `${p.variety} (${p.stage})`),
        };
      }),
      stats: { ...this.stats },
    };
  }

  public exportState(): SerializedAgricultureState {
    return {
      plots: JSON.parse(JSON.stringify(this.plots)),
      activeRainEvents: JSON.parse(JSON.stringify(this.activeRainEvents)),
      clanSeedQuality: { ...this.clanSeedQuality },
      stats: JSON.parse(JSON.stringify(this.stats)),
      nextPlotSeq: this.nextPlotSeq,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedAgricultureState | null): void {
    if (!data) {
      this.plots = [];
      this.activeRainEvents = [];
      this.clanSeedQuality = {};
      this.nextPlotSeq = 1;
      return;
    }
    this.plots = Array.isArray(data.plots) ? JSON.parse(JSON.stringify(data.plots)) : [];
    this.activeRainEvents = Array.isArray(data.activeRainEvents)
      ? JSON.parse(JSON.stringify(data.activeRainEvents))
      : [];
    this.clanSeedQuality = { ...(data.clanSeedQuality ?? {}) };
    this.stats = data.stats
      ? JSON.parse(JSON.stringify(data.stats))
      : {
          plotsCreated: 0,
          harvestsCompleted: 0,
          totalFoodHarvested: 0,
          seedsReclaimed: 0,
          cropFailuresFrost: 0,
          cropFailuresDrought: 0,
          cropFailuresSoil: 0,
          compostApplications: 0,
          foodUnitsSpoiled: 0,
          rainEventsCompleted: 0,
        };
    this.nextPlotSeq = Number(data.nextPlotSeq ?? this.plots.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
