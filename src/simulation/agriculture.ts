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
    growthDays: 50,
    baseYield: 5,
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
    growthDays: 75,
    baseYield: 6,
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
    growthDays: 60,
    baseYield: 5,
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
    growthDays: 42,
    baseYield: 4,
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
    growthDays: 120,
    baseYield: 7,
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
  /** Optional enclosing functional greenhouse ID */
  greenhouseId?: string | null;
  /** Selective seed breeding adaptation quality (0.85..1.35) */
  seedQuality?: number;
  /** Previous crop family for genuine crop-rotation soil health */
  previousCrop?: CropFamilyId | null;
  plantedDay: number;
  lastHarvestDay: number;
  totalYieldUnits: number;
  failureReason: string | null;
}

export interface Greenhouse {
  id: string;
  clanId: string;
  householdId: string | null;
  x: number;
  y: number;
  z: number;
  width: number;
  length: number;
  frameMaterial: MaterialId;
  glazingMaterial: MaterialId;
  integrity: number; // 0..100
  poweredHeating: boolean;
  temperatureBonusC: number;
  frostProtected: boolean;
  moistureRetention: number; // 0..1 (reduces evaporative drying)
  yieldMultiplier: number; // 1.25..1.45
  /** Facility architecture: classic glass greenhouse, hydroponic bay, or powered vertical farm */
  facilityType?: 'greenhouse' | 'hydroponic_bay' | 'vertical_farm';
  enclosedPlotIds: string[];
  builtDay: number;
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
  greenhousesBuilt?: number;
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
  greenhouses?: Greenhouse[];
  activeRainEvents?: ActiveRainEvent[];
  clanSeedQuality?: Record<string, number>;
  stats: AgricultureStats;
  nextPlotSeq: number;
  nextGreenhouseSeq?: number;
  rngState: number;
}

const MAX_PLOTS_PER_CLAN = 8;

export class AgricultureSystem {
  public plots: FarmPlot[] = [];
  public greenhouses: Greenhouse[] = [];
  public activeRainEvents: ActiveRainEvent[] = [];
  /** Gradually bred local seed quality per clan (1.0 -> up to 1.35 through harvests) */
  public clanSeedQuality: Record<string, number> = {};
  public stats: AgricultureStats = {
    plotsCreated: 0,
    greenhousesBuilt: 0,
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
  private nextGreenhouseSeq = 1;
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

  /**
   * Constructs a functional Greenhouse over up to 2 existing or new clan farm plots,
   * consuming real framing (timber/steel/wood) and glass glazing (GLASS_PANE or GLASS) from inventory.
   * Provides real frost protection, moisture retention, winter growth microclimate, and yield bonus.
   */
  public buildGreenhouse(params: {
    clan: Clan;
    householdId: string | null;
    x: number;
    y: number;
    z: number;
    materialSource: Inventory;
    day: number;
    tick: number;
    enclosePlotIds?: string[];
    poweredHeating?: boolean;
    facilityType?: 'greenhouse' | 'hydroponic_bay' | 'vertical_farm';
    history?: HistoryLog;
  }): Greenhouse | null {
    const {
      clan,
      householdId,
      x,
      y,
      z,
      materialSource,
      day,
      tick,
      enclosePlotIds,
      poweredHeating = false,
      facilityType = 'greenhouse',
      history,
    } = params;

    const glazingMat =
      getItemCount(materialSource, MaterialId.GLASS_PANE) >= 2 ? MaterialId.GLASS_PANE : null;
    const frameMat =
      getItemCount(materialSource, MaterialId.STEEL_INGOT) >= 2
        ? MaterialId.STEEL_INGOT
        : getItemCount(materialSource, MaterialId.TIMBER_PLANK) >= 3
        ? MaterialId.TIMBER_PLANK
        : getItemCount(materialSource, MaterialId.WOOD) >= 4
        ? MaterialId.WOOD
        : null;

    if (!glazingMat || !frameMat) return null;

    const frameNeed = frameMat === MaterialId.STEEL_INGOT ? 2 : frameMat === MaterialId.TIMBER_PLANK ? 3 : 4;
    removeItemFromInventory(materialSource, glazingMat, 2);
    removeItemFromInventory(materialSource, frameMat, frameNeed);

    const ghId = `gh_${this.nextGreenhouseSeq++}`;
    const enclosed: string[] = [];
    if (enclosePlotIds && enclosePlotIds.length > 0) {
      for (const pid of enclosePlotIds.slice(0, 2)) {
        const plot = this.plots.find((p) => p.id === pid && p.clanId === clan.id);
        if (plot && !plot.greenhouseId) {
          plot.greenhouseId = ghId;
          enclosed.push(plot.id);
        }
      }
    } else {
      for (const plot of this.plots) {
        if (plot.clanId === clan.id && !plot.greenhouseId && enclosed.length < 2) {
          plot.greenhouseId = ghId;
          enclosed.push(plot.id);
        }
      }
    }

    const moistureRetention =
      facilityType === 'vertical_farm' ? 0.92 : facilityType === 'hydroponic_bay' ? 0.85 : 0.65;
    const yieldMultiplier =
      facilityType === 'vertical_farm'
        ? poweredHeating
          ? 1.85
          : 1.45
        : facilityType === 'hydroponic_bay'
        ? poweredHeating
          ? 1.55
          : 1.35
        : poweredHeating
        ? 1.4
        : 1.25;

    const gh: Greenhouse = {
      id: ghId,
      clanId: clan.id,
      householdId,
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z),
      width: 5.5,
      length: 7.0,
      frameMaterial: frameMat,
      glazingMaterial: glazingMat,
      integrity: 100,
      poweredHeating,
      temperatureBonusC: poweredHeating ? 14 : 9,
      frostProtected: true,
      moistureRetention,
      yieldMultiplier,
      facilityType,
      enclosedPlotIds: enclosed,
      builtDay: day,
    };

    this.greenhouses.push(gh);
    this.stats.greenhousesBuilt = (this.stats.greenhousesBuilt ?? 0) + 1;

    history?.record({
      tick,
      day,
      category: 'agriculture',
      title: `${clan.name} Constructed a Glass Greenhouse`,
      description: `${clan.name} built a glazed greenhouse protecting ${enclosed.length} cultivated plot(s) against frost and drought.`,
      clanId: clan.id,
      householdId: householdId ?? undefined,
      location: { x: gh.x, y: gh.y, z: gh.z },
      landmark: true,
    });

    return gh;
  }

  public getGreenhouseForPlot(plot: FarmPlot): Greenhouse | undefined {
    if (!plot.greenhouseId) return undefined;
    return this.greenhouses.find((g) => g.id === plot.greenhouseId && g.integrity >= 35);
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
    const gh = this.getGreenhouseForPlot(plot);
    const ghMult = gh ? gh.yieldMultiplier : 1.0;
    const rotationBonus = plot.previousCrop && plot.previousCrop !== plot.crop ? 1.12 : 1.0;
    const qualityMult = Math.max(
      0.4,
      (plot.soilFertility * 0.65 + plot.moisture * 0.35) *
        (1 - plot.weedLevel * 0.35) *
        seedQ *
        toolYieldMultiplier *
        ghMult *
        rotationBonus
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
    plot.previousCrop = plot.crop;
    if (spec.nitrogenFixer) {
      // Legumes enrich soil nitrogen slightly instead of heavily depleting it
      plot.soilFertility = Number(Math.min(0.95, plot.soilFertility + 0.06).toFixed(2));
    } else {
      plot.soilFertility = Number(Math.max(0.18, plot.soilFertility - (spec.perennial ? 0.08 : 0.16)).toFixed(2));
    }
    plot.growthProgress = spec.perennial ? 0.55 : 0;
    plot.stage = spec.perennial ? 'growing' : 'planted';
    plot.weedLevel = Math.min(1, plot.weedLevel + 0.1);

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
    waterSupplyBonusByClan?: Record<string, number>;
    spoilageProtectionByClan?: Record<string, number>;
    history?: HistoryLog;
  }): void {
    const {
      dtDays,
      dayCount,
      tick,
      clans,
      households,
      stockpiles,
      inhabitants,
      knowledge,
      waterSupplyBonusByClan,
      spoilageProtectionByClan,
      history,
    } = params;
    if (dtDays <= 0) return;

    const season: SeasonName = dayToSeason(dayCount);
    const isWinter = season === 'Winter';
    const isSummer = season === 'Summer';

    // Prune expired rain events
    this.activeRainEvents = this.activeRainEvents.filter((r) => r.expiresDay >= dayCount);

    // 1. Advance existing farm plots & orchards (calibrated for 360-day canonical year)
    for (const plot of this.plots) {
      const spec = CROP_SPECS[plot.crop];
      const sp = stockpiles.find((s) => s.clanId === plot.clanId);
      const hh = plot.householdId ? households.find((h) => h.id === plot.householdId) : null;
      const hasActiveRain = this.activeRainEvents.some((r) => r.clanId === plot.clanId);
      const gh = this.getGreenhouseForPlot(plot);
      const waterSupplyBonus = waterSupplyBonusByClan?.[plot.clanId] ?? 0;

      // Seasonal moisture drift (Rain, water conduits & irrigation replenish moisture; Greenhouses retain 65% moisture)
      let moistureDelta = hasActiveRain
        ? 0.08
        : plot.irrigated || waterSupplyBonus > 0.25
        ? 0.015 + waterSupplyBonus * 0.02
        : isSummer
        ? -0.012
        : season === 'Spring' || season === 'Autumn'
        ? 0.008
        : -0.002;
      if (gh && moistureDelta < 0) {
        moistureDelta *= 1 - gh.moistureRetention;
      }
      plot.moisture = Number(Math.max(0.05, Math.min(1, plot.moisture + moistureDelta * dtDays)).toFixed(3));
      plot.weedLevel = Number(Math.min(1, plot.weedLevel + dtDays * (gh ? 0.0018 : 0.0045)).toFixed(3));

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

      // Withered plots replant in non-winter (or year-round inside a greenhouse!) if seeds exist
      if (plot.stage === 'withered') {
        if ((!isWinter || Boolean(gh?.frostProtected)) && sp && getItemCount(sp.inventory, MaterialId.SEEDS) >= 1) {
          removeItemFromInventory(sp.inventory, MaterialId.SEEDS, 1);
          plot.stage = 'planted';
          plot.growthProgress = 0;
          plot.failureReason = null;
        }
        continue;
      }

      // Crop failures from genuine seasonal/environmental hazards (Greenhouses prevent frost loss!)
      if (isWinter && spec.frostSensitive && !gh?.frostProtected && plot.stage !== 'mature') {
        if (this.rand() < 0.032 * dtDays) {
          plot.stage = 'withered';
          plot.failureReason = 'Winter frost damage';
          this.stats.cropFailuresFrost++;
          continue;
        }
      }
      if (plot.moisture < spec.minMoisture * 0.6) {
        if (this.rand() < 0.03 * dtDays) {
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

      // Growth progression (Greenhouse creates a warm year-round microclimate!)
      const seasonRate = gh?.frostProtected
        ? isWinter
          ? gh.poweredHeating
            ? 1.05
            : 0.85
          : 1.12
        : isWinter
        ? spec.perennial
          ? 0.15
          : 0.1
        : season === 'Spring'
        ? 1.15
        : 1.0;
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

    // 2. Autonomous farm & greenhouse establishment when clans have prerequisite knowledge & materials
    if (!isWinter) {
      for (const clan of clans) {
        if (!knowledge.hasClan(clan.id, 'seed_cultivation')) continue;
        const clanPlots = this.plots.filter((p) => p.clanId === clan.id);
        const sp = stockpiles.find((s) => s.clanId === clan.id);
        const hh = households.find((h) => h.clanId === clan.id) ?? null;

        if (clanPlots.length < 10 && sp && getItemCount(sp.inventory, MaterialId.SEEDS) >= 2) {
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

        // Autonomous Greenhouse construction once glassmaking is discovered & real glass + framing exist
        const clanGreenhouses = this.greenhouses.filter((g) => g.clanId === clan.id);
        if (
          sp &&
          clanPlots.length >= 2 &&
          clanGreenhouses.length < 4 &&
          knowledge.hasClan(clan.id, 'glassmaking')
        ) {
          const firstOpenPlot = clanPlots.find((p) => !p.greenhouseId);
          if (firstOpenPlot) {
            this.buildGreenhouse({
              clan,
              householdId: hh?.id ?? null,
              x: firstOpenPlot.x,
              y: firstOpenPlot.y,
              z: firstOpenPlot.z,
              materialSource: sp.inventory,
              day: dayCount,
              tick,
              enclosePlotIds: [firstOpenPlot.id],
              history,
            });
          }
        }
      }
    }

    // 3. Real Food Perishability & Spoilage (honest conservation: spoiled food decays and is counted)
    const decayInventory = (inv: Inventory, clanId: string | null) => {
      const preserved = knowledge.hasClan(clanId, 'food_preservation');
      const preserveFactor = preserved ? 0.5 : 1.0;
      const coldStorageReduction = clanId ? Math.max(0, Math.min(0.85, spoilageProtectionByClan?.[clanId] ?? 0)) : 0;
      const storageFactor = 1 - coldStorageReduction;
      const seasonTempFactor = isSummer ? 1.25 : isWinter ? 0.65 : 1.0;

      for (let i = inv.items.length - 1; i >= 0; i--) {
        const item = inv.items[i];
        const shelfDays = getFoodShelfLifeDays(item.materialId);
        if (!shelfDays) continue;
        const decay = (dtDays / shelfDays) * preserveFactor * storageFactor * seasonTempFactor;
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
      totalGreenhouses: this.greenhouses.length,
      maturePlots: this.plots.filter((p) => p.stage === 'mature').length,
      witheredPlots: this.plots.filter((p) => p.stage === 'withered').length,
      irrigatedPlots: this.plots.filter((p) => p.irrigated).length,
      activeRainEvents: this.activeRainEvents.length,
      byClan: clans.map((c) => {
        const cp = this.plots.filter((p) => p.clanId === c.id);
        const cg = this.greenhouses.filter((g) => g.clanId === c.id);
        return {
          clanId: c.id,
          clanName: c.name,
          plots: cp.length,
          greenhouses: cg.length,
          seedQuality: this.clanSeedQuality[c.id] ?? 1.0,
          crops: cp.map((p) => `${p.variety} (${p.stage}${p.greenhouseId ? ', GH' : ''})`),
        };
      }),
      stats: { ...this.stats },
    };
  }

  public exportState(): SerializedAgricultureState {
    return {
      plots: JSON.parse(JSON.stringify(this.plots)),
      greenhouses: JSON.parse(JSON.stringify(this.greenhouses)),
      activeRainEvents: JSON.parse(JSON.stringify(this.activeRainEvents)),
      clanSeedQuality: { ...this.clanSeedQuality },
      stats: JSON.parse(JSON.stringify(this.stats)),
      nextPlotSeq: this.nextPlotSeq,
      nextGreenhouseSeq: this.nextGreenhouseSeq,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedAgricultureState | null): void {
    if (!data) {
      this.plots = [];
      this.greenhouses = [];
      this.activeRainEvents = [];
      this.clanSeedQuality = {};
      this.nextPlotSeq = 1;
      this.nextGreenhouseSeq = 1;
      return;
    }
    this.plots = Array.isArray(data.plots) ? JSON.parse(JSON.stringify(data.plots)) : [];
    this.greenhouses = Array.isArray(data.greenhouses) ? JSON.parse(JSON.stringify(data.greenhouses)) : [];
    this.activeRainEvents = Array.isArray(data.activeRainEvents)
      ? JSON.parse(JSON.stringify(data.activeRainEvents))
      : [];
    this.clanSeedQuality = { ...(data.clanSeedQuality ?? {}) };
    this.stats = data.stats
      ? JSON.parse(JSON.stringify(data.stats))
      : {
          plotsCreated: 0,
          greenhousesBuilt: 0,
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
    this.nextGreenhouseSeq = Number(data.nextGreenhouseSeq ?? this.greenhouses.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
