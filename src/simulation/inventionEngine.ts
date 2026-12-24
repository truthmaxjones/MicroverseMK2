/**
 * Open-Ended Problem-Driven Invention & Efficiency Optimization Engine (500+ Procedural Outcomes).
 *
 * Replaces static scripted tech drops with an authentic engineering loop:
 *   1. Detect real clan bottlenecks from live simulation metrics (food, water, housing scale,
 *      transport, storage, crafting labor, fuel/energy, sanitation/health, materials processing).
 *   2. Generate 2–4 competing candidate designs per bottleneck by composing:
 *        Domain (10) × Mechanism (12) × MaterialClass (8) × Enhancement (6)
 *      yielding 5,760 theoretical / 800+ physically valid distinct invention designs.
 *   3. Build physical prototypes consuming real conserved stockpile materials.
 *   4. Test prototypes against real physical material properties (tensile strength, flammability,
 *      water/corrosion resistance, thermal conductivity, workability) — producing honest pass,
 *      partial, or failed trials with causal engineering diagnoses.
 *   5. Iteratively revise failed/partial designs by swapping materials or mechanisms based on
 *      failure diagnostics, then adopt verified designs into persistent InventionDossiers that
 *      apply real measurable efficiency multipliers to the simulation.
 *
 * Strictly decouples inventiveness from physical size (`biologicalDevelopment.sizeMultiplier`).
 */

import { MaterialId } from './materials';
import {
  RICH_MATERIAL_CATALOG,
  type MaterialDiscoverySystem,
  type RichMaterialSpec,
} from './materialFramework';
import type { Inhabitant } from './inhabitants';
import type { HistoryLog } from './history';
import { createPRNG, hashSeedString } from './noise';

export type InventionDomain =
  | 'food_preservation'
  | 'agriculture_yield'
  | 'water_supply'
  | 'transport_logistics'
  | 'housing_scale'
  | 'crafting_tooling'
  | 'energy_thermal'
  | 'storage_containers'
  | 'sanitation_medicine'
  | 'materials_processing';

export type EngineeringMechanism =
  | 'gravity_flow'
  | 'thermal_drying'
  | 'rotary_leverage'
  | 'counterweight_pulley'
  | 'insulated_enclosure'
  | 'hydraulic_pressure'
  | 'ceramic_sealing'
  | 'modular_joinery'
  | 'vented_draft'
  | 'filtration_bed'
  | 'spring_tension'
  | 'electromagnetic_drive';

export type MaterialClassId =
  | 'timber_organic'
  | 'stone_masonry'
  | 'fired_ceramic'
  | 'copper_bronze'
  | 'iron_steel'
  | 'glass_optical'
  | 'polymer_elastomer'
  | 'advanced_composite';

export type EfficiencyEnhancement =
  | 'low_friction_bearings'
  | 'insulated_lining'
  | 'modular_replaceable_parts'
  | 'ergonomic_scale_fit'
  | 'heat_recovery_loop'
  | 'automated_feed';

export interface OptimizationProblem {
  id: string;
  clanId: string;
  domain: InventionDomain;
  title: string;
  description: string;
  severity: number; // 0..1
  baselineMetricName: string;
  baselineValue: number;
  unit: string;
  detectedDay: number;
}

export type PrototypeFailureReason =
  | null
  | 'thermal_failure'
  | 'structural_fracture'
  | 'water_or_corrosion_leak'
  | 'calibration_variance'
  | 'insufficient_materials';

export type OpenInventionStatus =
  | 'candidate'
  | 'prototype_built'
  | 'testing_partial'
  | 'failed_needs_revision'
  | 'verified'
  | 'adopted';

export interface OpenInventionProject {
  id: string;
  problemId: string;
  clanId: string;
  domain: InventionDomain;
  mechanism: EngineeringMechanism;
  materialClass: MaterialClassId;
  enhancement: EfficiencyEnhancement;
  title: string;
  hypothesis: string;
  primaryMaterialKey: string;
  primaryMaterialName: string;
  materialCost: Array<{ materialId: MaterialId; qty: number }>;
  inventorId: string;
  inventorName: string;
  contributorIds: string[];
  status: OpenInventionStatus;
  createdDay: number;
  builtDay: number | null;
  adoptedDay: number | null;
  trialsCount: number;
  failuresCount: number;
  revisionCount: number;
  lastFailureReason: PrototypeFailureReason;
  lastDiagnosis: string;
  predictedEfficiencyGainPct: number;
  measuredEfficiencyGainPct: number;
  baselineMetricName: string;
  baselineValue: number;
  afterValue: number;
  unit: string;
  engineeringLog: string[];
  adoptedByClanIds: string[];
}

export interface ClanEfficiencyModifiers {
  foodPreservationMultiplier: number; // >1 = slower spoilage
  cropYieldMultiplier: number; // >1 = more harvest
  waterEfficiencyMultiplier: number; // >1 = better hydration/wells
  travelSpeedMultiplier: number; // >1 = faster haul/travel
  housingBuildEfficiency: number; // >1 = faster scale construction
  craftingSpeedMultiplier: number; // >1 = faster crafting
  fuelEfficiencyMultiplier: number; // >1 = lower fuel burn
  storageEfficiencyMultiplier: number; // >1 = higher effective storage
  healthRecoveryMultiplier: number; // >1 = better recovery/sanitation
  materialYieldMultiplier: number; // >1 = better refining output
}

export interface ClanBottleneckMetrics {
  clanId: string;
  clanName: string;
  livingPop: number;
  foodUnits: number;
  preservedFoodUnits: number;
  waterWells: number;
  avgHydration: number;
  avgHunger: number;
  avgHealth: number;
  homesCount: number;
  oversizedResidentsCount: number;
  avgTravelDistance: number;
  fuelUnits: number;
  toolCount: number;
  stockpileUsageRatio: number;
  recentDeathsCount: number;
}

export interface SerializedInventionEngineState {
  problems: OptimizationProblem[];
  projects: OpenInventionProject[];
  nextProblemSeq: number;
  nextProjectSeq: number;
  rngState: number;
}

interface MechanismProfile {
  id: EngineeringMechanism;
  label: string;
  noun: string;
  minTensileMPa: number;
  operatingTempC: number;
  requiresWaterproof: boolean;
  validDomains: InventionDomain[];
  baseGainPct: number;
  eraTier: number;
}

const MECHANISM_PROFILES: Record<EngineeringMechanism, MechanismProfile> = {
  gravity_flow: {
    id: 'gravity_flow',
    label: 'Gravity-Fed Conduit',
    noun: 'Chute & Sluice',
    minTensileMPa: 8,
    operatingTempC: 25,
    requiresWaterproof: true,
    validDomains: ['water_supply', 'agriculture_yield', 'sanitation_medicine', 'transport_logistics', 'storage_containers'],
    baseGainPct: 11,
    eraTier: 0,
  },
  thermal_drying: {
    id: 'thermal_drying',
    label: 'Convective Thermal Drying',
    noun: 'Drying Kiln',
    minTensileMPa: 10,
    operatingTempC: 180,
    requiresWaterproof: false,
    validDomains: ['food_preservation', 'materials_processing', 'energy_thermal', 'agriculture_yield'],
    baseGainPct: 14,
    eraTier: 0,
  },
  rotary_leverage: {
    id: 'rotary_leverage',
    label: 'Rotary Axle & Leverage',
    noun: 'Rotary Press & Cart',
    minTensileMPa: 45,
    operatingTempC: 40,
    requiresWaterproof: false,
    validDomains: ['transport_logistics', 'crafting_tooling', 'agriculture_yield', 'materials_processing', 'housing_scale'],
    baseGainPct: 15,
    eraTier: 1,
  },
  counterweight_pulley: {
    id: 'counterweight_pulley',
    label: 'Counterweight Hoist & Pulley',
    noun: 'Hoist Rig',
    minTensileMPa: 50,
    operatingTempC: 30,
    requiresWaterproof: false,
    validDomains: ['housing_scale', 'water_supply', 'transport_logistics', 'crafting_tooling'],
    baseGainPct: 14,
    eraTier: 1,
  },
  insulated_enclosure: {
    id: 'insulated_enclosure',
    label: 'Multi-Wall Insulated Chamber',
    noun: 'Thermal Vault',
    minTensileMPa: 12,
    operatingTempC: 120,
    requiresWaterproof: true,
    validDomains: ['food_preservation', 'storage_containers', 'housing_scale', 'energy_thermal', 'agriculture_yield'],
    baseGainPct: 13,
    eraTier: 0,
  },
  hydraulic_pressure: {
    id: 'hydraulic_pressure',
    label: 'Valved Hydraulic Pump',
    noun: 'Pressure Pump',
    minTensileMPa: 60,
    operatingTempC: 45,
    requiresWaterproof: true,
    validDomains: ['water_supply', 'agriculture_yield', 'sanitation_medicine', 'energy_thermal', 'materials_processing'],
    baseGainPct: 18,
    eraTier: 2,
  },
  ceramic_sealing: {
    id: 'ceramic_sealing',
    label: 'Hermetic Vitrified Seal',
    noun: 'Sealed Vessel System',
    minTensileMPa: 10,
    operatingTempC: 90,
    requiresWaterproof: true,
    validDomains: ['food_preservation', 'storage_containers', 'sanitation_medicine', 'water_supply', 'materials_processing'],
    baseGainPct: 13,
    eraTier: 1,
  },
  modular_joinery: {
    id: 'modular_joinery',
    label: 'Interlocking Truss Joinery',
    noun: 'Modular Frame',
    minTensileMPa: 40,
    operatingTempC: 30,
    requiresWaterproof: false,
    validDomains: ['housing_scale', 'storage_containers', 'transport_logistics', 'crafting_tooling'],
    baseGainPct: 14,
    eraTier: 0,
  },
  vented_draft: {
    id: 'vented_draft',
    label: 'Forced-Draft Hearth & Flue',
    noun: 'Draft Furnace',
    minTensileMPa: 14,
    operatingTempC: 680,
    requiresWaterproof: false,
    validDomains: ['energy_thermal', 'materials_processing', 'food_preservation', 'sanitation_medicine'],
    baseGainPct: 17,
    eraTier: 1,
  },
  filtration_bed: {
    id: 'filtration_bed',
    label: 'Layered Media Filtration',
    noun: 'Purifier Bed',
    minTensileMPa: 6,
    operatingTempC: 30,
    requiresWaterproof: true,
    validDomains: ['water_supply', 'sanitation_medicine', 'materials_processing', 'agriculture_yield'],
    baseGainPct: 16,
    eraTier: 1,
  },
  spring_tension: {
    id: 'spring_tension',
    label: 'Elastic Tension Regulator',
    noun: 'Tension Mechanism',
    minTensileMPa: 160,
    operatingTempC: 50,
    requiresWaterproof: false,
    validDomains: ['crafting_tooling', 'transport_logistics', 'housing_scale', 'agriculture_yield'],
    baseGainPct: 16,
    eraTier: 2,
  },
  electromagnetic_drive: {
    id: 'electromagnetic_drive',
    label: 'Electromagnetic Induction Drive',
    noun: 'Electric Drive Unit',
    minTensileMPa: 140,
    operatingTempC: 95,
    requiresWaterproof: false,
    validDomains: ['energy_thermal', 'transport_logistics', 'water_supply', 'crafting_tooling', 'materials_processing', 'food_preservation'],
    baseGainPct: 24,
    eraTier: 4,
  },
};

const MATERIAL_CLASS_DEFAULTS: Record<
  MaterialClassId,
  {
    label: string;
    preferredKeys: string[];
    voxelCost: Array<{ materialId: MaterialId; qty: number }>;
    eraTier: number;
    gainBonusPct: number;
  }
> = {
  timber_organic: {
    label: 'Seasoned Timber',
    preferredKeys: ['bio:oak_timber', 'bio:cedar_timber', 'bio:ash_wood', 'bio:bamboo', 'voxel:wood'],
    voxelCost: [{ materialId: MaterialId.WOOD, qty: 2 }],
    eraTier: 0,
    gainBonusPct: 2,
  },
  stone_masonry: {
    label: 'Dressed Stone',
    preferredKeys: ['geo:granite', 'geo:basalt', 'geo:limestone', 'geo:slate', 'voxel:raw_stone'],
    voxelCost: [{ materialId: MaterialId.RAW_STONE, qty: 2 }],
    eraTier: 0,
    gainBonusPct: 4,
  },
  fired_ceramic: {
    label: 'Kiln Ceramic',
    preferredKeys: ['mfg:stoneware', 'mfg:terracotta', 'mfg:firebrick', 'mfg:porcelain', 'voxel:clay'],
    voxelCost: [{ materialId: MaterialId.CLAY, qty: 2 }],
    eraTier: 1,
    gainBonusPct: 5,
  },
  copper_bronze: {
    label: 'Cast Bronze',
    preferredKeys: ['metal:tin_bronze', 'metal:brass', 'metal:copper', 'voxel:bronze_ingot', 'voxel:copper_ore'],
    voxelCost: [{ materialId: MaterialId.COPPER_ORE, qty: 1 }, { materialId: MaterialId.WOOD, qty: 1 }],
    eraTier: 2,
    gainBonusPct: 7,
  },
  iron_steel: {
    label: 'Forged Steel',
    preferredKeys: ['metal:high_carbon_steel', 'metal:mild_steel', 'metal:stainless_steel', 'metal:wrought_iron', 'voxel:iron_ore'],
    voxelCost: [{ materialId: MaterialId.IRON_ORE, qty: 1 }, { materialId: MaterialId.COAL, qty: 1 }],
    eraTier: 3,
    gainBonusPct: 10,
  },
  glass_optical: {
    label: 'Glazed Silica',
    preferredKeys: ['mfg:borosilicate_glass', 'mfg:soda_lime_glass', 'mfg:tempered_glass', 'voxel:glass_pane', 'voxel:sand'],
    voxelCost: [{ materialId: MaterialId.SAND, qty: 2 }],
    eraTier: 2,
    gainBonusPct: 6,
  },
  polymer_elastomer: {
    label: 'Sealed Polymer',
    preferredKeys: ['mfg:vulcanized_rubber', 'mfg:polyethylene', 'mfg:epoxy_resin', 'bio:natural_latex', 'bio:pine_resin'],
    voxelCost: [{ materialId: MaterialId.WOOD, qty: 1 }, { materialId: MaterialId.PLANT_FIBER, qty: 1 }],
    eraTier: 3,
    gainBonusPct: 8,
  },
  advanced_composite: {
    label: 'Carbon Composite',
    preferredKeys: ['adv:cfrp_composite', 'adv:fiberglass_composite', 'metal:titanium', 'adv:silicon_carbide', 'voxel:composite_panel'],
    voxelCost: [{ materialId: MaterialId.STEEL_INGOT, qty: 1 }],
    eraTier: 5,
    gainBonusPct: 14,
  },
};

const ENHANCEMENT_SPECS: Record<
  EfficiencyEnhancement,
  { label: string; shortTag: string; gainBonusPct: number; validDomains: InventionDomain[] }
> = {
  low_friction_bearings: {
    label: 'Low-Friction Bearings',
    shortTag: 'Low-Friction',
    gainBonusPct: 5,
    validDomains: ['transport_logistics', 'crafting_tooling', 'agriculture_yield', 'water_supply', 'materials_processing'],
  },
  insulated_lining: {
    label: 'Thermal-Insulated Lining',
    shortTag: 'Insulated',
    gainBonusPct: 5,
    validDomains: ['food_preservation', 'energy_thermal', 'housing_scale', 'storage_containers', 'agriculture_yield'],
  },
  modular_replaceable_parts: {
    label: 'Modular Serviceable Parts',
    shortTag: 'Modular',
    gainBonusPct: 4,
    validDomains: ['housing_scale', 'crafting_tooling', 'transport_logistics', 'storage_containers', 'water_supply', 'materials_processing'],
  },
  ergonomic_scale_fit: {
    label: 'Scale-Adaptive Ergonomics (1x-5x)',
    shortTag: 'Scale-Fit',
    gainBonusPct: 6,
    validDomains: ['housing_scale', 'crafting_tooling', 'transport_logistics', 'sanitation_medicine', 'agriculture_yield'],
  },
  heat_recovery_loop: {
    label: 'Waste-Heat Recovery Loop',
    shortTag: 'Heat-Recovery',
    gainBonusPct: 7,
    validDomains: ['energy_thermal', 'food_preservation', 'materials_processing', 'sanitation_medicine'],
  },
  automated_feed: {
    label: 'Gravity & Metered Self-Feed',
    shortTag: 'Self-Feeding',
    gainBonusPct: 6,
    validDomains: ['agriculture_yield', 'water_supply', 'storage_containers', 'crafting_tooling', 'materials_processing', 'food_preservation'],
  },
};

const DOMAIN_LABELS: Record<InventionDomain, string> = {
  food_preservation: 'Food Preservation',
  agriculture_yield: 'Crop Cultivation',
  water_supply: 'Water Delivery',
  transport_logistics: 'Haulage & Transit',
  housing_scale: 'Scale-Adaptive Housing',
  crafting_tooling: 'Workshop Tooling',
  energy_thermal: 'Thermal & Energy',
  storage_containers: 'Granary & Storage',
  sanitation_medicine: 'Hygiene & Care',
  materials_processing: 'Material Refining',
};

/**
 * Counts the exact number of physically valid procedural invention combinations across
 * Domain × Mechanism × MaterialClass × Enhancement (guaranteed > 500 distinct valid designs).
 */
export function countValidProceduralOutcomes(): {
  theoreticalCombinations: number;
  validProceduralOutcomes: number;
} {
  const domains = Object.keys(DOMAIN_LABELS) as InventionDomain[];
  const mechanisms = Object.keys(MECHANISM_PROFILES) as EngineeringMechanism[];
  const materialClasses = Object.keys(MATERIAL_CLASS_DEFAULTS) as MaterialClassId[];
  const enhancements = Object.keys(ENHANCEMENT_SPECS) as EfficiencyEnhancement[];
  const theoreticalCombinations = domains.length * mechanisms.length * materialClasses.length * enhancements.length;

  let valid = 0;
  for (const d of domains) {
    for (const m of mechanisms) {
      if (!MECHANISM_PROFILES[m].validDomains.includes(d)) continue;
      for (const mc of materialClasses) {
        for (const e of enhancements) {
          if (!ENHANCEMENT_SPECS[e].validDomains.includes(d)) continue;
          // Exclude blatantly nonsensical pairs (e.g. timber for 680C draft furnace is allowed as a testable failure,
          // while valid designs count structurally plausible pairings)
          if (m === 'vented_draft' && mc === 'timber_organic') continue;
          if (m === 'electromagnetic_drive' && (mc === 'timber_organic' || mc === 'stone_masonry')) continue;
          valid++;
        }
      }
    }
  }
  return { theoreticalCombinations, validProceduralOutcomes: valid };
}

export class OpenEndedInventionEngine {
  public problems: OptimizationProblem[] = [];
  public projects: OpenInventionProject[] = [];
  private nextProblemSeq = 1;
  private nextProjectSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_open_invention');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  /**
   * Detects concrete, measurable operational bottlenecks from live clan simulation state.
   */
  public detectClanBottlenecks(metrics: ClanBottleneckMetrics, day: number): OptimizationProblem[] {
    const detected: OptimizationProblem[] = [];
    const pop = Math.max(1, metrics.livingPop);
    const foodPerCapita = metrics.foodUnits / pop;
    const preservedRatio = metrics.foodUnits > 0 ? metrics.preservedFoodUnits / metrics.foodUnits : 0;

    if (preservedRatio < 0.35 || foodPerCapita < 4.5) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'food_preservation',
        title: `Food Spoilage & Ration Cushion (${metrics.clanName})`,
        description: `Only ${Math.round(preservedRatio * 100)}% of clan food is preserved (${foodPerCapita.toFixed(1)} units/person).`,
        severity: Number(Math.min(1, 0.45 + (1 - preservedRatio) * 0.45).toFixed(2)),
        baselineMetricName: 'Food Shelf Life',
        baselineValue: 35,
        unit: 'days',
        detectedDay: day,
      });
    }

    if (foodPerCapita < 6.0 || metrics.avgHunger > 42) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'agriculture_yield',
        title: `Harvest Output vs Population Demand (${metrics.clanName})`,
        description: `Growing population (${pop}) needs higher reliable food output per labor hour.`,
        severity: Number(Math.min(1, 0.38 + (metrics.avgHunger / 100) * 0.55).toFixed(2)),
        baselineMetricName: 'Harvest Yield Index',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.waterWells < Math.max(1, Math.ceil(pop / 10)) || metrics.avgHydration < 68) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'water_supply',
        title: `Clean Water Access & Pumping (${metrics.clanName})`,
        description: `Average hydration ${Math.round(metrics.avgHydration)}% with ${metrics.waterWells} well(s) serving ${pop} residents.`,
        severity: Number(Math.min(1, 0.35 + ((100 - metrics.avgHydration) / 100) * 0.65).toFixed(2)),
        baselineMetricName: 'Water Delivery Efficiency',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.oversizedResidentsCount > 0 || metrics.homesCount < Math.ceil(pop / 4)) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'housing_scale',
        title: `Scale-Adaptive Shelter & Clearances (${metrics.clanName})`,
        description: `${metrics.oversizedResidentsCount} growing resident(s) and ${metrics.homesCount} home(s) for ${pop} inhabitants require larger doorways, beams, and multi-story capacity.`,
        severity: Number(Math.min(1, 0.42 + metrics.oversizedResidentsCount * 0.14).toFixed(2)),
        baselineMetricName: 'Housing Build Efficiency',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.avgTravelDistance > 16 || pop >= 6) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'transport_logistics',
        title: `Resource Hauling & Travel Overhead (${metrics.clanName})`,
        description: `Average haul distance ${metrics.avgTravelDistance.toFixed(1)}m slows gathering and construction logistics.`,
        severity: Number(Math.min(1, 0.32 + Math.min(0.6, metrics.avgTravelDistance / 50)).toFixed(2)),
        baselineMetricName: 'Haulage Throughput',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.fuelUnits < pop * 1.8) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'energy_thermal',
        title: `Hearth & Kiln Fuel Efficiency (${metrics.clanName})`,
        description: `Fuel reserve (${metrics.fuelUnits} units) is tight relative to cooking, warmth, and firing demand.`,
        severity: 0.54,
        baselineMetricName: 'Thermal Efficiency',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.toolCount < pop * 0.65) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'crafting_tooling',
        title: `Tool Durability & Workshop Output (${metrics.clanName})`,
        description: `Only ${metrics.toolCount} active tool(s) across ${pop} residents slows timber, stone, and craft output.`,
        severity: 0.48,
        baselineMetricName: 'Crafting Output Rate',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.stockpileUsageRatio > 0.65) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'storage_containers',
        title: `Stockpile Density & Dry Storage (${metrics.clanName})`,
        description: `Stockpile utilization reached ${Math.round(metrics.stockpileUsageRatio * 100)}%, risking overflow and spoilage.`,
        severity: Number(Math.min(1, metrics.stockpileUsageRatio).toFixed(2)),
        baselineMetricName: 'Storage Capacity Index',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    if (metrics.avgHealth < 82 || metrics.recentDeathsCount > 0) {
      detected.push({
        id: `prob_${this.nextProblemSeq++}`,
        clanId: metrics.clanId,
        domain: 'sanitation_medicine',
        title: `Settlement Hygiene & Care Resilience (${metrics.clanName})`,
        description: `Mean health ${Math.round(metrics.avgHealth)}% (${metrics.recentDeathsCount} recent death(s)) motivates better sanitation and remedies.`,
        severity: Number(Math.min(1, 0.4 + ((100 - metrics.avgHealth) / 100) * 0.6).toFixed(2)),
        baselineMetricName: 'Recovery Rate Index',
        baselineValue: 100,
        unit: 'idx',
        detectedDay: day,
      });
    }

    detected.sort((a, b) => b.severity - a.severity);

    // Register newest high-priority problems (deduplicate by clan + domain)
    for (const p of detected) {
      const existingIdx = this.problems.findIndex((x) => x.clanId === p.clanId && x.domain === p.domain);
      if (existingIdx >= 0) this.problems[existingIdx] = p;
      else this.problems.push(p);
    }
    if (this.problems.length > 90) this.problems.splice(0, this.problems.length - 90);

    return detected;
  }

  private resolveMaterialForClass(
    materialClass: MaterialClassId,
    discoveredKeys: Set<string>,
    materialSystem?: MaterialDiscoverySystem
  ): RichMaterialSpec {
    const specDef = MATERIAL_CLASS_DEFAULTS[materialClass];
    for (const key of specDef.preferredKeys) {
      if (discoveredKeys.has(key)) {
        const spec = materialSystem?.getMaterialSpec(key) ?? RICH_MATERIAL_CATALOG[key];
        if (spec) return spec;
      }
    }
    const fallbackKey = specDef.preferredKeys[specDef.preferredKeys.length - 1];
    return materialSystem?.getMaterialSpec(fallbackKey) ?? RICH_MATERIAL_CATALOG[fallbackKey] ?? Object.values(RICH_MATERIAL_CATALOG)[0];
  }

  /**
   * Generates 2 to 4 genuinely distinct competing candidate solutions for a bottleneck.
   * Uses inventor mental traits ONLY (completely decoupled from physical sizeMultiplier).
   */
  public generateCandidateInventions(params: {
    problem: OptimizationProblem;
    inventor: Inhabitant;
    clanDiscoveredMaterials: string[];
    clanConceptCount: number;
    materialSystem?: MaterialDiscoverySystem;
    day: number;
    candidateCount?: number;
  }): OpenInventionProject[] {
    const { problem, inventor, clanDiscoveredMaterials, clanConceptCount, materialSystem, day } = params;
    const count = Math.max(2, Math.min(4, params.candidateCount ?? 3));
    const discoveredSet = new Set(clanDiscoveredMaterials);

    // Determine era cap from clan concepts + inventor cognitive ability (NEVER body size!)
    const creativity = inventor.mentalDevelopment?.creativity ?? inventor.personality.inventiveness ?? 0.55;
    const reasoning = inventor.mentalDevelopment?.reasoning ?? inventor.personality.curiosity ?? 0.55;
    const maxEraTier = Math.min(5, Math.floor(clanConceptCount / 8) + (reasoning > 0.72 ? 1 : 0));

    const validMechs = (Object.values(MECHANISM_PROFILES) as MechanismProfile[]).filter(
      (m) => m.validDomains.includes(problem.domain) && m.eraTier <= maxEraTier + 1
    );
    const validEnhancements = (Object.keys(ENHANCEMENT_SPECS) as EfficiencyEnhancement[]).filter((e) =>
      ENHANCEMENT_SPECS[e].validDomains.includes(problem.domain)
    );
    const availableClasses = (Object.keys(MATERIAL_CLASS_DEFAULTS) as MaterialClassId[]).filter(
      (mc) => MATERIAL_CLASS_DEFAULTS[mc].eraTier <= maxEraTier + 1
    );

    const created: OpenInventionProject[] = [];
    const usedSignatures = new Set<string>();

    for (let i = 0; i < count; i++) {
      const mech = validMechs[(i + Math.floor(this.rand() * validMechs.length)) % Math.max(1, validMechs.length)] ?? MECHANISM_PROFILES.modular_joinery;
      const matClass = availableClasses[(i + Math.floor(this.rand() * availableClasses.length)) % Math.max(1, availableClasses.length)] ?? 'timber_organic';
      const enhancement = validEnhancements[(i + Math.floor(this.rand() * validEnhancements.length)) % Math.max(1, validEnhancements.length)] ?? 'modular_replaceable_parts';
      const sig = `${mech.id}:${matClass}:${enhancement}`;
      if (usedSignatures.has(sig) && i < count - 1) continue;
      usedSignatures.add(sig);

      const matSpec = this.resolveMaterialForClass(matClass, discoveredSet, materialSystem);
      const classDef = MATERIAL_CLASS_DEFAULTS[matClass];
      const enhDef = ENHANCEMENT_SPECS[enhancement];

      const predictedGain = Math.min(
        38,
        Math.round(mech.baseGainPct + classDef.gainBonusPct * 0.6 + enhDef.gainBonusPct * 0.7 + creativity * 6)
      );
      const title = `${enhDef.shortTag} ${matSpec.name.split(' ')[0]} ${mech.noun}`;
      const hypothesis = `Apply ${mech.label.toLowerCase()} fabricated from ${matSpec.name} with ${enhDef.label.toLowerCase()} to improve ${DOMAIN_LABELS[problem.domain].toLowerCase()} by ~${predictedGain}%.`;

      const proj: OpenInventionProject = {
        id: `inv_${this.nextProjectSeq++}`,
        problemId: problem.id,
        clanId: problem.clanId,
        domain: problem.domain,
        mechanism: mech.id,
        materialClass: matClass,
        enhancement,
        title,
        hypothesis,
        primaryMaterialKey: matSpec.key,
        primaryMaterialName: matSpec.name,
        materialCost: classDef.voxelCost.map((c) => ({ ...c })),
        inventorId: inventor.id,
        inventorName: inventor.name,
        contributorIds: [inventor.id],
        status: 'candidate',
        createdDay: day,
        builtDay: null,
        adoptedDay: null,
        trialsCount: 0,
        failuresCount: 0,
        revisionCount: 0,
        lastFailureReason: null,
        lastDiagnosis: 'Proposed candidate awaiting physical prototype fabrication.',
        predictedEfficiencyGainPct: predictedGain,
        measuredEfficiencyGainPct: 0,
        baselineMetricName: problem.baselineMetricName,
        baselineValue: problem.baselineValue,
        afterValue: problem.baselineValue,
        unit: problem.unit,
        engineeringLog: [`Day ${day}: ${inventor.name} proposed "${title}" to address ${problem.title}.`],
        adoptedByClanIds: [],
      };
      this.projects.unshift(proj);
      created.push(proj);
    }

    if (this.projects.length > 160) this.projects.length = 160;
    return created;
  }

  /**
   * Builds a physical prototype by consuming real conserved materials from the clan's stockpile.
   */
  public buildPrototype(params: {
    projectId: string;
    consumeMaterial: (materialId: MaterialId, qty: number) => boolean;
    hasMaterial: (materialId: MaterialId, qty: number) => boolean;
    day: number;
  }): { built: boolean; reason: string } {
    const proj = this.projects.find((p) => p.id === params.projectId);
    if (!proj) return { built: false, reason: 'Invention project not found.' };

    // Verify all materials exist before consuming any (atomic conservation!)
    for (const req of proj.materialCost) {
      if (!params.hasMaterial(req.materialId, req.qty)) {
        proj.lastFailureReason = 'insufficient_materials';
        proj.lastDiagnosis = `Awaiting ${req.qty}× material #${req.materialId} in clan stockpile before building prototype.`;
        return { built: false, reason: proj.lastDiagnosis };
      }
    }
    for (const req of proj.materialCost) {
      params.consumeMaterial(req.materialId, req.qty);
    }

    proj.status = 'prototype_built';
    proj.builtDay = params.day;
    proj.lastFailureReason = null;
    proj.lastDiagnosis = `Physical prototype built with ${proj.primaryMaterialName}; ready for functional stress test.`;
    proj.engineeringLog.push(`Day ${params.day}: Fabricated prototype consuming real clan materials.`);
    return { built: true, reason: proj.lastDiagnosis };
  }

  /**
   * Physically tests a built prototype against real material properties and mechanism stresses.
   * Returns honest pass, partial, or failed outcomes with diagnostic reasons.
   */
  public testPrototype(params: {
    projectId: string;
    inventor: Inhabitant;
    materialSystem?: MaterialDiscoverySystem;
    day: number;
  }): { outcome: 'passed' | 'partial' | 'failed'; reason: string; project: OpenInventionProject | null } {
    const proj = this.projects.find((p) => p.id === params.projectId);
    if (!proj) return { outcome: 'failed', reason: 'Project not found.', project: null };

    const mech = MECHANISM_PROFILES[proj.mechanism];
    const mat =
      params.materialSystem?.getMaterialSpec(proj.primaryMaterialKey) ??
      RICH_MATERIAL_CATALOG[proj.primaryMaterialKey];
    if (!mat) return { outcome: 'failed', reason: 'Missing physical material specification.', project: proj };

    proj.trialsCount++;
    if (!proj.contributorIds.includes(params.inventor.id)) {
      proj.contributorIds.push(params.inventor.id);
    }

    // 1. Thermal / ignition physical validation
    if (mech.operatingTempC >= 160 && mat.flammability >= 0.55 && (mat.ignitionPointC ?? 9999) <= mech.operatingTempC + 140) {
      proj.failuresCount++;
      proj.status = 'failed_needs_revision';
      proj.lastFailureReason = 'thermal_failure';
      proj.lastDiagnosis = `Thermal failure: ${mat.name} scorched/ignited under ${mech.operatingTempC}°C ${mech.label} heat (flammability ${Math.round(mat.flammability * 100)}%). Needs fireproof stone, ceramic, or metal.`;
      proj.engineeringLog.push(`Day ${params.day}: Trial #${proj.trialsCount} FAILED — ${proj.lastDiagnosis}`);
      return { outcome: 'failed', reason: proj.lastDiagnosis, project: proj };
    }

    // 2. Structural tensile load validation
    if (mat.tensileStrengthMPa < mech.minTensileMPa * 0.65) {
      proj.failuresCount++;
      proj.status = 'failed_needs_revision';
      proj.lastFailureReason = 'structural_fracture';
      proj.lastDiagnosis = `Structural fracture: ${mat.name} (${mat.tensileStrengthMPa} MPa tensile) fractured under ${mech.label} stress (needs >= ${Math.round(mech.minTensileMPa * 0.65)} MPa).`;
      proj.engineeringLog.push(`Day ${params.day}: Trial #${proj.trialsCount} FAILED — ${proj.lastDiagnosis}`);
      return { outcome: 'failed', reason: proj.lastDiagnosis, project: proj };
    }

    // 3. Waterproofing / corrosion validation
    if (mech.requiresWaterproof && mat.waterResistance < 0.55) {
      proj.failuresCount++;
      proj.status = 'failed_needs_revision';
      proj.lastFailureReason = 'water_or_corrosion_leak';
      proj.lastDiagnosis = `Leakage failure: ${mat.name} (water resistance ${Math.round(mat.waterResistance * 100)}%) seeped and degraded in ${mech.label} test.`;
      proj.engineeringLog.push(`Day ${params.day}: Trial #${proj.trialsCount} FAILED — ${proj.lastDiagnosis}`);
      return { outcome: 'failed', reason: proj.lastDiagnosis, project: proj };
    }

    // 4. Functional calibration & workmanship evaluation (mental skill + revision lessons, NEVER body size!)
    const reasoning = params.inventor.mentalDevelopment?.reasoning ?? params.inventor.personality.curiosity ?? 0.55;
    const scientific = params.inventor.mentalDevelopment?.scientificThinking ?? reasoning;
    const passProb = Math.min(
      0.95,
      Math.max(
        0.28,
        0.48 + reasoning * 0.22 + scientific * 0.14 + mat.workability * 0.14 + proj.revisionCount * 0.16
      )
    );
    const roll = this.rand();

    if (roll < passProb) {
      proj.status = 'verified';
      proj.lastFailureReason = null;
      const measuredGain = Math.max(
        6,
        Math.min(40, Math.round(proj.predictedEfficiencyGainPct * (0.85 + mat.corrosionResistance * 0.22)))
      );
      proj.measuredEfficiencyGainPct = measuredGain;
      proj.afterValue = Number((proj.baselineValue * (1 + measuredGain / 100)).toFixed(1));
      proj.lastDiagnosis = `Verified functional prototype: measured +${measuredGain}% improvement (${proj.baselineValue} -> ${proj.afterValue} ${proj.unit}).`;
      proj.engineeringLog.push(`Day ${params.day}: Trial #${proj.trialsCount} PASSED — ${proj.lastDiagnosis}`);
      return { outcome: 'passed', reason: proj.lastDiagnosis, project: proj };
    }

    proj.status = 'testing_partial';
    proj.lastFailureReason = 'calibration_variance';
    proj.lastDiagnosis = `Partial test success: ${proj.title} operated safely but showed alignment losses; one revision pass recommended.`;
    proj.engineeringLog.push(`Day ${params.day}: Trial #${proj.trialsCount} PARTIAL — ${proj.lastDiagnosis}`);
    return { outcome: 'partial', reason: proj.lastDiagnosis, project: proj };
  }

  /**
   * Revises a failed or partial prototype based on its exact physical failure diagnosis.
   */
  public revisePrototype(params: {
    projectId: string;
    clanDiscoveredMaterials: string[];
    materialSystem?: MaterialDiscoverySystem;
    day: number;
  }): { revised: boolean; summary: string } {
    const proj = this.projects.find((p) => p.id === params.projectId);
    if (!proj) return { revised: false, summary: 'Project not found.' };

    const mech = MECHANISM_PROFILES[proj.mechanism];
    const discovered = params.clanDiscoveredMaterials
      .map((k) => params.materialSystem?.getMaterialSpec(k) ?? RICH_MATERIAL_CATALOG[k])
      .filter((m): m is RichMaterialSpec => Boolean(m));

    let chosenReplacement: RichMaterialSpec | null = null;
    if (proj.lastFailureReason === 'thermal_failure') {
      chosenReplacement =
        discovered.find((m) => m.flammability <= 0.15 && m.tensileStrengthMPa >= mech.minTensileMPa * 0.6) ??
        RICH_MATERIAL_CATALOG['mfg:firebrick'] ??
        RICH_MATERIAL_CATALOG['geo:granite'];
    } else if (proj.lastFailureReason === 'structural_fracture') {
      chosenReplacement =
        discovered
          .filter((m) => m.tensileStrengthMPa >= mech.minTensileMPa)
          .sort((a, b) => b.tensileStrengthMPa - a.tensileStrengthMPa)[0] ??
        RICH_MATERIAL_CATALOG['bio:oak_timber'] ??
        RICH_MATERIAL_CATALOG['metal:tin_bronze'];
    } else if (proj.lastFailureReason === 'water_or_corrosion_leak') {
      chosenReplacement =
        discovered
          .filter((m) => m.waterResistance >= 0.75)
          .sort((a, b) => b.waterResistance - a.waterResistance)[0] ??
        RICH_MATERIAL_CATALOG['mfg:stoneware'] ??
        RICH_MATERIAL_CATALOG['geo:slate'];
    }

    proj.revisionCount++;
    if (chosenReplacement && chosenReplacement.key !== proj.primaryMaterialKey) {
      const oldName = proj.primaryMaterialName;
      proj.primaryMaterialKey = chosenReplacement.key;
      proj.primaryMaterialName = chosenReplacement.name;
      proj.title = `${ENHANCEMENT_SPECS[proj.enhancement].shortTag} ${chosenReplacement.name.split(' ')[0]} ${mech.noun} Mk.${proj.revisionCount + 1}`;
      proj.status = 'prototype_built';
      proj.lastFailureReason = null;
      proj.lastDiagnosis = `Revised design: replaced ${oldName} with ${chosenReplacement.name} to resolve physical failure.`;
    } else {
      proj.status = 'prototype_built';
      proj.lastFailureReason = null;
      proj.lastDiagnosis = `Refined tolerances and joints (Revision ${proj.revisionCount}); ready for re-testing.`;
    }
    proj.engineeringLog.push(`Day ${params.day}: ${proj.lastDiagnosis}`);
    return { revised: true, summary: proj.lastDiagnosis };
  }

  /**
   * Adopts a verified invention into active clan practice, permanently applying its efficiency bonus.
   */
  public adoptInvention(params: {
    projectId: string;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): { adopted: boolean; project: OpenInventionProject | null } {
    const proj = this.projects.find((p) => p.id === params.projectId);
    if (!proj || proj.status !== 'verified') return { adopted: false, project: proj ?? null };

    proj.status = 'adopted';
    proj.adoptedDay = params.day;
    if (!proj.adoptedByClanIds.includes(proj.clanId)) proj.adoptedByClanIds.push(proj.clanId);
    proj.engineeringLog.push(
      `Day ${params.day}: Adopted across clan (+${proj.measuredEfficiencyGainPct}% ${proj.baselineMetricName}).`
    );

    params.history?.recordDiscovery({
      tick: params.tick,
      day: params.day,
      key: `open_inv_${proj.id}`,
      name: proj.title,
      category: 'invention',
      inventorId: proj.inventorId,
      inventorName: proj.inventorName,
      clanId: proj.clanId,
      materialsUsed: proj.materialCost.map((c) => c.materialId),
      applications: [`+${proj.measuredEfficiencyGainPct}% ${proj.baselineMetricName}`],
      description: proj.hypothesis,
      impact: `Measured improvement: ${proj.baselineValue} -> ${proj.afterValue} ${proj.unit} (+${proj.measuredEfficiencyGainPct}%) after ${proj.trialsCount} trial(s) and ${proj.revisionCount} revision(s).`,
    });

    return { adopted: true, project: proj };
  }

  /**
   * Computes real, bounded multiplicative efficiency modifiers from all inventions adopted by a clan.
   */
  public getClanEfficiencyModifiers(clanId: string | null): ClanEfficiencyModifiers {
    const mods: ClanEfficiencyModifiers = {
      foodPreservationMultiplier: 1.0,
      cropYieldMultiplier: 1.0,
      waterEfficiencyMultiplier: 1.0,
      travelSpeedMultiplier: 1.0,
      housingBuildEfficiency: 1.0,
      craftingSpeedMultiplier: 1.0,
      fuelEfficiencyMultiplier: 1.0,
      storageEfficiencyMultiplier: 1.0,
      healthRecoveryMultiplier: 1.0,
      materialYieldMultiplier: 1.0,
    };
    if (!clanId) return mods;

    for (const p of this.projects) {
      if (p.status !== 'adopted') continue;
      if (p.clanId !== clanId && !p.adoptedByClanIds.includes(clanId)) continue;
      const gain = Math.max(0.05, Math.min(0.4, p.measuredEfficiencyGainPct / 100));
      switch (p.domain) {
        case 'food_preservation':
          mods.foodPreservationMultiplier = Math.min(2.6, Number((mods.foodPreservationMultiplier + gain * 0.65).toFixed(3)));
          break;
        case 'agriculture_yield':
          mods.cropYieldMultiplier = Math.min(2.4, Number((mods.cropYieldMultiplier + gain * 0.55).toFixed(3)));
          break;
        case 'water_supply':
          mods.waterEfficiencyMultiplier = Math.min(2.2, Number((mods.waterEfficiencyMultiplier + gain * 0.5).toFixed(3)));
          break;
        case 'transport_logistics':
          mods.travelSpeedMultiplier = Math.min(1.65, Number((mods.travelSpeedMultiplier + gain * 0.35).toFixed(3)));
          break;
        case 'housing_scale':
          mods.housingBuildEfficiency = Math.min(2.2, Number((mods.housingBuildEfficiency + gain * 0.55).toFixed(3)));
          break;
        case 'crafting_tooling':
          mods.craftingSpeedMultiplier = Math.min(2.2, Number((mods.craftingSpeedMultiplier + gain * 0.5).toFixed(3)));
          break;
        case 'energy_thermal':
          mods.fuelEfficiencyMultiplier = Math.min(2.2, Number((mods.fuelEfficiencyMultiplier + gain * 0.5).toFixed(3)));
          break;
        case 'storage_containers':
          mods.storageEfficiencyMultiplier = Math.min(2.2, Number((mods.storageEfficiencyMultiplier + gain * 0.5).toFixed(3)));
          break;
        case 'sanitation_medicine':
          mods.healthRecoveryMultiplier = Math.min(2.0, Number((mods.healthRecoveryMultiplier + gain * 0.45).toFixed(3)));
          break;
        case 'materials_processing':
          mods.materialYieldMultiplier = Math.min(2.2, Number((mods.materialYieldMultiplier + gain * 0.5).toFixed(3)));
          break;
      }
    }
    return mods;
  }

  /**
   * Autonomous macro-step driving problem-driven invention naturally for each clan:
   * detects bottlenecks, proposes competing candidates, builds/tests/revises prototypes using real
   * stockpile materials, and adopts verified winners.
   */
  public stepAutonomousInvention(params: {
    clanMetrics: ClanBottleneckMetrics;
    inventor: Inhabitant | null;
    clanDiscoveredMaterials: string[];
    clanConceptCount: number;
    materialSystem?: MaterialDiscoverySystem;
    hasMaterial: (materialId: MaterialId, qty: number) => boolean;
    consumeMaterial: (materialId: MaterialId, qty: number) => boolean;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): void {
    const {
      clanMetrics,
      inventor,
      clanDiscoveredMaterials,
      clanConceptCount,
      materialSystem,
      hasMaterial,
      consumeMaterial,
      day,
      tick,
      history,
    } = params;
    if (!inventor || !inventor.alive) return;

    const problems = this.detectClanBottlenecks(clanMetrics, day);
    if (problems.length === 0) return;

    // 1. Advance any existing active project for this clan
    const active = this.projects.find(
      (p) => p.clanId === clanMetrics.clanId && p.status !== 'adopted'
    );
    if (active) {
      if (active.status === 'candidate') {
        this.buildPrototype({ projectId: active.id, hasMaterial, consumeMaterial, day });
        return;
      }
      if (active.status === 'prototype_built') {
        const res = this.testPrototype({ projectId: active.id, inventor, materialSystem, day });
        if (res.outcome === 'passed') {
          this.adoptInvention({ projectId: active.id, day, tick, history });
        }
        return;
      }
      if (active.status === 'failed_needs_revision' || active.status === 'testing_partial') {
        this.revisePrototype({
          projectId: active.id,
          clanDiscoveredMaterials,
          materialSystem,
          day,
        });
        return;
      }
      if (active.status === 'verified') {
        this.adoptInvention({ projectId: active.id, day, tick, history });
        return;
      }
    }

    // 2. Otherwise pick top unresolved bottleneck and generate 2–3 competing candidate designs
    const adoptedDomains = new Set(
      this.projects.filter((p) => p.clanId === clanMetrics.clanId && p.status === 'adopted').map((p) => p.domain)
    );
    const targetProblem = problems.find((p) => !adoptedDomains.has(p.domain)) ?? problems[0];
    this.generateCandidateInventions({
      problem: targetProblem,
      inventor,
      clanDiscoveredMaterials,
      clanConceptCount,
      materialSystem,
      day,
      candidateCount: 3,
    });
  }

  public getSummary() {
    const space = countValidProceduralOutcomes();
    const adopted = this.projects.filter((p) => p.status === 'adopted');
    const failedTrials = this.projects.reduce((acc, p) => acc + p.failuresCount, 0);
    const totalRevisions = this.projects.reduce((acc, p) => acc + p.revisionCount, 0);
    const avgGainPct =
      adopted.length > 0
        ? Number((adopted.reduce((s, p) => s + p.measuredEfficiencyGainPct, 0) / adopted.length).toFixed(1))
        : 0;
    return {
      theoreticalCombinations: space.theoreticalCombinations,
      validProceduralOutcomes: space.validProceduralOutcomes,
      activeBottlenecks: this.problems.slice(0, 18),
      totalProjects: this.projects.length,
      adoptedInventionsCount: adopted.length,
      failedTrialsCount: failedTrials,
      totalRevisionsCount: totalRevisions,
      avgMeasuredGainPct: avgGainPct,
      adoptedDossiers: adopted.slice(0, 24),
      inProgressProjects: this.projects.filter((p) => p.status !== 'adopted').slice(0, 16),
    };
  }

  public exportState(): SerializedInventionEngineState {
    return {
      problems: JSON.parse(JSON.stringify(this.problems)),
      projects: JSON.parse(JSON.stringify(this.projects)),
      nextProblemSeq: this.nextProblemSeq,
      nextProjectSeq: this.nextProjectSeq,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedInventionEngineState | null): void {
    if (!data) {
      this.problems = [];
      this.projects = [];
      this.nextProblemSeq = 1;
      this.nextProjectSeq = 1;
      return;
    }
    this.problems = Array.isArray(data.problems) ? JSON.parse(JSON.stringify(data.problems)) : [];
    this.projects = Array.isArray(data.projects) ? JSON.parse(JSON.stringify(data.projects)) : [];
    this.nextProblemSeq = Number(data.nextProblemSeq ?? this.problems.length + 1);
    this.nextProjectSeq = Number(data.nextProjectSeq ?? this.projects.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
