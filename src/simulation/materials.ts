/**
 * Universal Material Registry for MICROVERSE MK2.
 * Single authoritative definition used by terrain voxels, physics, inventory,
 * harvesting, nutrition, construction, and rendering.
 */

export enum MaterialId {
  AIR = 0,
  // Natural materials
  GRASS = 1,
  FERTILE_SOIL = 2,
  SOIL = 3,
  SAND = 4,
  STONE = 5,
  CLAY = 6,
  WOOD = 7,
  LEAVES = 8,
  WATER = 9,
  // Minerals & resources
  IRON_ORE = 10,
  COPPER_ORE = 11,
  COAL = 12,
  QUARTZ = 13,
  RAW_STONE = 14,
  // Biological resources
  WILD_PLANT = 15,
  BERRY_BUSH = 16,
  SEEDS = 17,
  HARVESTED_CROP = 18,
  BERRIES = 19,
  // Constructed / settlement foundation
  TIMBER_PLANK = 20,
  STONE_BRICK = 21,
  STORAGE_CRATE = 22,
  MARKET_STALL = 23,
  // Growing flora
  SAPLING = 24,
  // Structural traversal & engineering components (Operation C)
  TIMBER_STAIR = 25,
  TIMBER_LADDER = 26,
  TIMBER_BRIDGE = 27,
  // Forestry byproducts & prepared solid fuels (appended — never renumber 0..27)
  BRANCHES = 28,
  FIREWOOD = 29,
}

export type MaterialCategory = 'empty' | 'natural' | 'mineral' | 'biological' | 'fluid' | 'constructed';

export interface NutritionalProfile {
  /** Kilocalories per single inventory unit */
  calories: number;
  /** Grams of protein per unit */
  protein: number;
  /** Grams of carbohydrates per unit */
  carbs: number;
  /** Grams of fat per unit */
  fat: number;
  /** Hydration restored (0-100 scale) per unit */
  hydration: number;
  /** Biological nutritional quality (0-1) */
  quality: number;
}

export interface FuelProfile {
  /** Authoritative fuel category */
  category: 'kindling' | 'firewood' | 'timber' | 'mineral_fuel' | 'biomass';
  /** Net usable thermal energy per inventory unit in megajoules (MJ) */
  energyMJ: number;
  /** Steady burn duration per inventory unit in simulated seconds */
  burnDurationSec: number;
  /** Qualitative ignition ease for future hearth/thermal consumers */
  ignitionDifficulty: 'easy' | 'moderate' | 'hard';
}

export interface MaterialVisual {
  hex: string;
  topHex?: string;
  sideHex?: string;
  roughness: number;
  metalness: number;
  transparent?: boolean;
  opacity?: number;
  atlasIndexTop: number;
  atlasIndexSide: number;
  atlasIndexBottom: number;
}

export interface MaterialBehavior {
  solid: boolean;
  fluid: boolean;
  gravityAffected: boolean;
  harvestable: boolean;
  placeable: boolean;
  edible: boolean;
  drinkable: boolean;
  walkThrough: boolean;
  opaque: boolean;
  /** True for vertical climbing surfaces such as constructed ladders */
  climbable?: boolean;
  /** True for constructed stairs, ramps, and bridges with reduced movement cost */
  stepFriendly?: boolean;
}

export interface MaterialHarvest {
  dropMaterialId: MaterialId;
  dropQty: number;
  harvestTimeSec: number;
  minStrength: number;
  /** What block remains in the voxel grid after harvesting (usually AIR, or WILD_PLANT -> AIR, BERRY_BUSH -> WILD_PLANT) */
  depleteToMaterialId: MaterialId;
  /** Bonus secondary drop (e.g. seeds from wild plants) */
  secondaryDropId?: MaterialId;
  secondaryDropChance?: number;
}

export interface MaterialDef {
  id: MaterialId;
  key: string;
  name: string;
  category: MaterialCategory;
  /** Elemental / chemical composition by mass fraction */
  composition: Record<string, number>;
  /** Density in kg/m³ */
  density: number;
  /** Volume of one inventory unit in m³ (a full terrain block is 1.0 m³; harvested items are fractional) */
  unitVolume: number;
  /** Mass of a single inventory unit in kg (density * unitVolume) */
  unitMassKg: number;
  /** Mohs-like hardness (0 - 10) */
  hardness: number;
  /** Fracture toughness (0 - 10) */
  toughness: number;
  /** Structural load bearing strength (0 - 100) */
  structuralStrength: number;
  /** Maximum horizontal unsupported span (in blocks) from a grounded support column */
  loadCapacity: number;
  /** Surface friction coefficient (0.15 - 0.95) governing physics drag & inhabitant traction */
  friction: number;
  /** Water permeability / absorption factor (0 - 1) */
  waterPermeability: number;
  /** Durability / integrity points */
  durability: number;
  /** Thermal conductivity W/(m·K) */
  thermalConductivity: number;
  /** Combustibility (0 - 1) — future-ready for Operation F fire/thermal systems */
  combustibility: number;
  /** Ambient baseline temperature °C */
  baseTemperatureC: number;
  /** Inherent moisture content (0 - 1) */
  moisture: number;
  nutrition: NutritionalProfile | null;
  /** Optional physical fuel energy & burn duration specification (null for non-fuels) */
  fuel?: FuelProfile | null;
  visual: MaterialVisual;
  behavior: MaterialBehavior;
  harvest: MaterialHarvest | null;
  refinement: string[];
  description: string;
}

type RawMaterialInput = Omit<
  MaterialDef,
  'unitMassKg' | 'loadCapacity' | 'friction' | 'waterPermeability'
> & {
  loadCapacity?: number;
  friction?: number;
  waterPermeability?: number;
};

function deriveLoadCapacity(raw: RawMaterialInput): number {
  if (raw.loadCapacity !== undefined) return raw.loadCapacity;
  if (!raw.behavior.solid) return 0;
  if (raw.behavior.gravityAffected) return 0;
  if (raw.id === MaterialId.LEAVES) return 3;
  if (raw.structuralStrength >= 90) return 5;
  if (raw.structuralStrength >= 72) return 4;
  if (raw.structuralStrength >= 55) return 3;
  if (raw.structuralStrength >= 30) return 2;
  return 1;
}

function deriveFriction(raw: RawMaterialInput): number {
  if (raw.friction !== undefined) return raw.friction;
  if (raw.behavior.fluid) return 0.2;
  if (!raw.behavior.solid) return 0.55;
  if (raw.id === MaterialId.SAND) return 0.58;
  if (raw.id === MaterialId.CLAY) return 0.52;
  if (raw.id === MaterialId.STONE_BRICK || raw.id === MaterialId.TIMBER_PLANK || raw.id === MaterialId.TIMBER_BRIDGE || raw.id === MaterialId.TIMBER_STAIR) {
    return 0.88;
  }
  if (raw.category === 'mineral' || raw.id === MaterialId.STONE) return 0.82;
  if (raw.category === 'constructed') return 0.85;
  return 0.72;
}

function deriveWaterPermeability(raw: RawMaterialInput): number {
  if (raw.waterPermeability !== undefined) return raw.waterPermeability;
  if (raw.behavior.fluid) return 1.0;
  if (raw.id === MaterialId.SAND) return 0.85;
  if (raw.id === MaterialId.FERTILE_SOIL || raw.id === MaterialId.SOIL || raw.id === MaterialId.GRASS) return 0.65;
  if (raw.id === MaterialId.CLAY) return 0.14;
  if (raw.id === MaterialId.STONE || raw.id === MaterialId.STONE_BRICK || raw.category === 'mineral') return 0.04;
  if (raw.id === MaterialId.WOOD || raw.id === MaterialId.TIMBER_PLANK) return 0.22;
  return 0.35;
}

function defineMaterial(raw: RawMaterialInput): MaterialDef {
  return {
    ...raw,
    fuel: raw.fuel ?? null,
    unitMassKg: Number((raw.density * raw.unitVolume).toFixed(3)),
    loadCapacity: deriveLoadCapacity(raw),
    friction: deriveFriction(raw),
    waterPermeability: deriveWaterPermeability(raw),
  };
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  [MaterialId.AIR]: defineMaterial({
    id: MaterialId.AIR,
    key: 'air',
    name: 'Atmosphere',
    category: 'empty',
    composition: { N2: 0.78, O2: 0.21, Ar: 0.01 },
    density: 1.225,
    unitVolume: 1.0,
    hardness: 0,
    toughness: 0,
    structuralStrength: 0,
    durability: 0,
    thermalConductivity: 0.026,
    combustibility: 0,
    baseTemperatureC: 18,
    moisture: 0.45,
    nutrition: null,
    visual: {
      hex: '#88c5e8',
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0,
      atlasIndexTop: 0,
      atlasIndexSide: 0,
      atlasIndexBottom: 0,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: false,
      harvestable: false,
      placeable: false,
      edible: false,
      drinkable: false,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: [],
    description: 'Breathable planetary atmosphere.',
  }),

  [MaterialId.GRASS]: defineMaterial({
    id: MaterialId.GRASS,
    key: 'grass',
    name: 'Grass Turf',
    category: 'natural',
    composition: { SiO2: 0.54, C_org: 0.24, H2O: 0.16, Al2O3: 0.06 },
    density: 1350,
    unitVolume: 0.004,
    hardness: 1.2,
    toughness: 1.5,
    structuralStrength: 18,
    durability: 20,
    thermalConductivity: 0.42,
    combustibility: 0.25,
    baseTemperatureC: 17,
    moisture: 0.48,
    nutrition: null,
    visual: {
      hex: '#5c8f3e',
      topHex: '#5c8f3e',
      sideHex: '#6c5439',
      roughness: 0.92,
      metalness: 0,
      atlasIndexTop: 0,
      atlasIndexSide: 1,
      atlasIndexBottom: 2,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.SOIL,
      dropQty: 1,
      harvestTimeSec: 1.1,
      minStrength: 5,
      depleteToMaterialId: MaterialId.AIR,
      secondaryDropId: MaterialId.SEEDS,
      secondaryDropChance: 0.2,
    },
    refinement: ['Compost into Fertile Soil', 'Till for Cultivation'],
    description: 'Living meadow sod binding rich topsoil.',
  }),

  [MaterialId.FERTILE_SOIL]: defineMaterial({
    id: MaterialId.FERTILE_SOIL,
    key: 'fertile_soil',
    name: 'Fertile Loam',
    category: 'natural',
    composition: { SiO2: 0.45, C_org: 0.30, H2O: 0.18, N_P_K: 0.07 },
    density: 1280,
    unitVolume: 0.004,
    hardness: 1.0,
    toughness: 1.2,
    structuralStrength: 16,
    durability: 18,
    thermalConductivity: 0.48,
    combustibility: 0.05,
    baseTemperatureC: 16,
    moisture: 0.62,
    nutrition: null,
    visual: {
      hex: '#463322',
      roughness: 0.95,
      metalness: 0,
      atlasIndexTop: 3,
      atlasIndexSide: 3,
      atlasIndexBottom: 3,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.FERTILE_SOIL,
      dropQty: 1,
      harvestTimeSec: 1.0,
      minStrength: 5,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Agricultural Crop Bed'],
    description: 'Nutrient-dense alluvial humus ideal for wild flora and crops.',
  }),

  [MaterialId.SOIL]: defineMaterial({
    id: MaterialId.SOIL,
    key: 'soil',
    name: 'Ordinary Soil',
    category: 'natural',
    composition: { SiO2: 0.65, Al2O3: 0.15, C_org: 0.10, H2O: 0.10 },
    density: 1450,
    unitVolume: 0.004,
    hardness: 1.1,
    toughness: 1.2,
    structuralStrength: 15,
    durability: 16,
    thermalConductivity: 0.55,
    combustibility: 0,
    baseTemperatureC: 16,
    moisture: 0.35,
    nutrition: null,
    visual: {
      hex: '#785a3d',
      roughness: 0.94,
      metalness: 0,
      atlasIndexTop: 2,
      atlasIndexSide: 2,
      atlasIndexBottom: 2,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.SOIL,
      dropQty: 1,
      harvestTimeSec: 1.0,
      minStrength: 5,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Enrich into Fertile Loam', 'Mix with Clay for Adobe'],
    description: 'Common earthen subsoil found beneath turf.',
  }),

  [MaterialId.SAND]: defineMaterial({
    id: MaterialId.SAND,
    key: 'sand',
    name: 'River Sand',
    category: 'natural',
    composition: { SiO2: 0.89, CaCO3: 0.07, Fe2O3: 0.04 },
    density: 1600,
    unitVolume: 0.004,
    hardness: 1.5,
    toughness: 0.8,
    structuralStrength: 8,
    durability: 12,
    thermalConductivity: 0.32,
    combustibility: 0,
    baseTemperatureC: 20,
    moisture: 0.18,
    nutrition: null,
    visual: {
      hex: '#d6c18e',
      roughness: 0.9,
      metalness: 0.02,
      atlasIndexTop: 4,
      atlasIndexSide: 4,
      atlasIndexBottom: 4,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: true,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.SAND,
      dropQty: 1,
      harvestTimeSec: 0.9,
      minStrength: 5,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Smelt into Glass', 'Mix into Mortar'],
    description: 'Granular silica sediment that slumps without support.',
  }),

  [MaterialId.STONE]: defineMaterial({
    id: MaterialId.STONE,
    key: 'stone',
    name: 'Bedrock Stone',
    category: 'natural',
    composition: { SiO2: 0.62, Al2O3: 0.16, CaO: 0.12, FeO: 0.10 },
    density: 2650,
    unitVolume: 0.003,
    hardness: 6.2,
    toughness: 5.5,
    structuralStrength: 82,
    durability: 95,
    thermalConductivity: 2.3,
    combustibility: 0,
    baseTemperatureC: 13,
    moisture: 0.04,
    nutrition: null,
    visual: {
      hex: '#7c8287',
      roughness: 0.86,
      metalness: 0.05,
      atlasIndexTop: 5,
      atlasIndexSide: 5,
      atlasIndexBottom: 5,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.RAW_STONE,
      dropQty: 1,
      harvestTimeSec: 2.8,
      minStrength: 18,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Carve into Stone Brick', 'Knap into Stone Tools'],
    description: 'Dense crustal silicate rock forming hills and deep strata.',
  }),

  [MaterialId.CLAY]: defineMaterial({
    id: MaterialId.CLAY,
    key: 'clay',
    name: 'Alluvial Clay',
    category: 'natural',
    composition: { Al2Si2O5OH4: 0.76, H2O: 0.18, Fe2O3: 0.06 },
    density: 1920,
    unitVolume: 0.003,
    hardness: 2.0,
    toughness: 3.1,
    structuralStrength: 34,
    durability: 35,
    thermalConductivity: 1.1,
    combustibility: 0,
    baseTemperatureC: 14,
    moisture: 0.68,
    nutrition: null,
    visual: {
      hex: '#9d7663',
      roughness: 0.78,
      metalness: 0,
      atlasIndexTop: 6,
      atlasIndexSide: 6,
      atlasIndexBottom: 6,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.CLAY,
      dropQty: 2,
      harvestTimeSec: 1.4,
      minStrength: 8,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Kiln-Fire into Ceramic Vessels', 'Press into Bricks'],
    description: 'Malleable hydrous aluminum silicate found along riverbanks.',
  }),

  [MaterialId.WOOD]: defineMaterial({
    id: MaterialId.WOOD,
    key: 'wood',
    name: 'Hardwood Timber',
    category: 'natural',
    composition: { Cellulose: 0.50, Lignin: 0.28, Hemicellulose: 0.14, H2O: 0.08 },
    density: 720,
    unitVolume: 0.006,
    hardness: 3.0,
    toughness: 6.4,
    structuralStrength: 58,
    durability: 55,
    thermalConductivity: 0.14,
    combustibility: 0.85,
    baseTemperatureC: 16,
    moisture: 0.28,
    nutrition: null,
    fuel: {
      category: 'timber',
      energyMJ: 56.2,
      burnDurationSec: 420,
      ignitionDifficulty: 'hard',
    },
    visual: {
      hex: '#6d4b2f',
      topHex: '#9d7a52',
      sideHex: '#634329',
      roughness: 0.88,
      metalness: 0,
      atlasIndexTop: 8,
      atlasIndexSide: 7,
      atlasIndexBottom: 8,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.WOOD,
      dropQty: 2,
      harvestTimeSec: 2.0,
      minStrength: 12,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Hew into Timber Planks', 'Burn into Charcoal', 'Craft Tool Handles'],
    description: 'Fibrous structural timber harvested from living tree trunks.',
  }),

  [MaterialId.LEAVES]: defineMaterial({
    id: MaterialId.LEAVES,
    key: 'leaves',
    name: 'Canopy Foliage',
    category: 'natural',
    composition: { Cellulose: 0.35, H2O: 0.55, Chlorophyll: 0.10 },
    density: 240,
    unitVolume: 0.005,
    hardness: 0.4,
    toughness: 0.6,
    structuralStrength: 5,
    durability: 8,
    thermalConductivity: 0.12,
    combustibility: 0.92,
    baseTemperatureC: 18,
    moisture: 0.65,
    nutrition: null,
    fuel: {
      category: 'biomass',
      energyMJ: 7.2,
      burnDurationSec: 40,
      ignitionDifficulty: 'easy',
    },
    visual: {
      hex: '#3b6e35',
      roughness: 0.9,
      metalness: 0,
      atlasIndexTop: 9,
      atlasIndexSide: 9,
      atlasIndexBottom: 9,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.LEAVES,
      dropQty: 1,
      harvestTimeSec: 0.6,
      minStrength: 1,
      depleteToMaterialId: MaterialId.AIR,
      secondaryDropId: MaterialId.SEEDS,
      secondaryDropChance: 0.25,
    },
    refinement: ['Dry for Kindling', 'Compost into Mulch'],
    description: 'Photosynthetic tree foliage providing shade and seed pods.',
  }),

  [MaterialId.WATER]: defineMaterial({
    id: MaterialId.WATER,
    key: 'water',
    name: 'Fresh Water',
    category: 'fluid',
    composition: { H2O: 0.998, Minerals: 0.002 },
    density: 1000,
    unitVolume: 0.001,
    hardness: 0,
    toughness: 0,
    structuralStrength: 0,
    durability: 100,
    thermalConductivity: 0.606,
    combustibility: 0,
    baseTemperatureC: 14,
    moisture: 1.0,
    nutrition: {
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      hydration: 34,
      quality: 1.0,
    },
    visual: {
      hex: '#2b86a8',
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      opacity: 0.78,
      atlasIndexTop: 10,
      atlasIndexSide: 10,
      atlasIndexBottom: 10,
    },
    behavior: {
      solid: false,
      fluid: true,
      gravityAffected: true,
      harvestable: false,
      placeable: true,
      edible: false,
      drinkable: true,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: ['Channel for Irrigation', 'Boil for Purification'],
    description: 'Potable liquid freshwater essential for survival and irrigation.',
  }),

  [MaterialId.IRON_ORE]: defineMaterial({
    id: MaterialId.IRON_ORE,
    key: 'iron_ore',
    name: 'Iron Ore',
    category: 'mineral',
    composition: { Fe2O3: 0.62, SiO2: 0.28, Al2O3: 0.10 },
    density: 4600,
    unitVolume: 0.0025,
    hardness: 6.5,
    toughness: 6.8,
    structuralStrength: 88,
    durability: 110,
    thermalConductivity: 8.5,
    combustibility: 0,
    baseTemperatureC: 12,
    moisture: 0.02,
    nutrition: null,
    visual: {
      hex: '#84695b',
      roughness: 0.62,
      metalness: 0.42,
      atlasIndexTop: 11,
      atlasIndexSide: 11,
      atlasIndexBottom: 11,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.IRON_ORE,
      dropQty: 1,
      harvestTimeSec: 3.5,
      minStrength: 24,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Smelt with Coal into Wrought Iron'],
    description: 'Hematite-rich rock seam bearing high-density iron oxides.',
  }),

  [MaterialId.COPPER_ORE]: defineMaterial({
    id: MaterialId.COPPER_ORE,
    key: 'copper_ore',
    name: 'Copper Ore',
    category: 'mineral',
    composition: { CuFeS2: 0.54, SiO2: 0.36, Cu2CO3OH2: 0.10 },
    density: 4200,
    unitVolume: 0.0025,
    hardness: 5.4,
    toughness: 5.8,
    structuralStrength: 78,
    durability: 92,
    thermalConductivity: 14.0,
    combustibility: 0,
    baseTemperatureC: 12,
    moisture: 0.03,
    nutrition: null,
    visual: {
      hex: '#6d8476',
      roughness: 0.56,
      metalness: 0.45,
      atlasIndexTop: 12,
      atlasIndexSide: 12,
      atlasIndexBottom: 12,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.COPPER_ORE,
      dropQty: 1,
      harvestTimeSec: 3.0,
      minStrength: 20,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Smelt into Metallic Copper', 'Alloy into Bronze'],
    description: 'Malachite and chalcopyrite deposit with oxidized green veins.',
  }),

  [MaterialId.COAL]: defineMaterial({
    id: MaterialId.COAL,
    key: 'coal',
    name: 'Bituminous Coal',
    category: 'mineral',
    composition: { C: 0.81, H: 0.06, O: 0.08, Ash: 0.05 },
    density: 1350,
    unitVolume: 0.003,
    hardness: 2.8,
    toughness: 2.2,
    structuralStrength: 35,
    durability: 45,
    thermalConductivity: 0.28,
    combustibility: 0.96,
    baseTemperatureC: 12,
    moisture: 0.05,
    nutrition: null,
    fuel: {
      category: 'mineral_fuel',
      energyMJ: 118.0,
      burnDurationSec: 720,
      ignitionDifficulty: 'hard',
    },
    visual: {
      hex: '#2b2e32',
      roughness: 0.52,
      metalness: 0.15,
      atlasIndexTop: 13,
      atlasIndexSide: 13,
      atlasIndexBottom: 13,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.COAL,
      dropQty: 2,
      harvestTimeSec: 2.2,
      minStrength: 15,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['High-Heat Smelting Fuel', 'Refine into Coke'],
    description: 'Carbon-dense sedimentary fuel seam formed from ancient flora.',
  }),

  [MaterialId.QUARTZ]: defineMaterial({
    id: MaterialId.QUARTZ,
    key: 'quartz',
    name: 'Crystalline Quartz',
    category: 'mineral',
    composition: { SiO2: 0.99, Trace: 0.01 },
    density: 2650,
    unitVolume: 0.0025,
    hardness: 7.0,
    toughness: 4.5,
    structuralStrength: 75,
    durability: 90,
    thermalConductivity: 6.2,
    combustibility: 0,
    baseTemperatureC: 12,
    moisture: 0.0,
    nutrition: null,
    visual: {
      hex: '#dcd8ce',
      roughness: 0.34,
      metalness: 0.12,
      atlasIndexTop: 14,
      atlasIndexSide: 14,
      atlasIndexBottom: 14,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.QUARTZ,
      dropQty: 1,
      harvestTimeSec: 3.2,
      minStrength: 22,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Grind for Optics & Glass', 'Precision Flaking'],
    description: 'Translucent crystalline silica prized for sharp edges and lenses.',
  }),

  [MaterialId.RAW_STONE]: defineMaterial({
    id: MaterialId.RAW_STONE,
    key: 'raw_stone',
    name: 'Raw Stone',
    category: 'mineral',
    composition: { SiO2: 0.64, Al2O3: 0.16, CaO: 0.12, FeO: 0.08 },
    density: 2580,
    unitVolume: 0.003,
    hardness: 5.8,
    toughness: 5.0,
    structuralStrength: 76,
    durability: 84,
    thermalConductivity: 2.1,
    combustibility: 0,
    baseTemperatureC: 14,
    moisture: 0.04,
    nutrition: null,
    visual: {
      hex: '#8c9094',
      roughness: 0.88,
      metalness: 0.04,
      atlasIndexTop: 15,
      atlasIndexSide: 15,
      atlasIndexBottom: 15,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.RAW_STONE,
      dropQty: 1,
      harvestTimeSec: 2.2,
      minStrength: 14,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Dress into Stone Bricks', 'Foundation Masonry'],
    description: 'Fractured quarry stone ready for masonry or toolmaking.',
  }),

  [MaterialId.WILD_PLANT]: defineMaterial({
    id: MaterialId.WILD_PLANT,
    key: 'wild_plant',
    name: 'Edible Wild Greens',
    category: 'biological',
    composition: { H2O: 0.82, Carbs: 0.10, Protein: 0.05, Fiber: 0.03 },
    density: 420,
    unitVolume: 0.0012,
    hardness: 0.3,
    toughness: 0.4,
    structuralStrength: 2,
    durability: 6,
    thermalConductivity: 0.35,
    combustibility: 0.45,
    baseTemperatureC: 18,
    moisture: 0.82,
    nutrition: {
      calories: 145,
      protein: 7,
      carbs: 22,
      fat: 2,
      hydration: 8,
      quality: 0.78,
    },
    visual: {
      hex: '#6ca644',
      roughness: 0.84,
      metalness: 0,
      atlasIndexTop: 16,
      atlasIndexSide: 16,
      atlasIndexBottom: 16,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: true,
      drinkable: false,
      walkThrough: true,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.HARVESTED_CROP,
      dropQty: 2,
      harvestTimeSec: 1.0,
      minStrength: 1,
      depleteToMaterialId: MaterialId.AIR,
      secondaryDropId: MaterialId.SEEDS,
      secondaryDropChance: 0.55,
    },
    refinement: ['Cook for Higher Caloric Yield', 'Extract Seeds'],
    description: 'Nutrient-rich wild shoots and tubers growing across fertile meadows.',
  }),

  [MaterialId.BERRY_BUSH]: defineMaterial({
    id: MaterialId.BERRY_BUSH,
    key: 'berry_bush',
    name: 'Wild Berry Bush',
    category: 'biological',
    composition: { H2O: 0.76, Carbs: 0.15, Fiber: 0.06, Protein: 0.03 },
    density: 510,
    unitVolume: 0.001,
    hardness: 0.6,
    toughness: 0.9,
    structuralStrength: 6,
    durability: 12,
    thermalConductivity: 0.28,
    combustibility: 0.6,
    baseTemperatureC: 18,
    moisture: 0.74,
    nutrition: {
      calories: 185,
      protein: 4,
      carbs: 36,
      fat: 3,
      hydration: 12,
      quality: 0.88,
    },
    visual: {
      hex: '#3b6d38',
      roughness: 0.82,
      metalness: 0,
      atlasIndexTop: 17,
      atlasIndexSide: 17,
      atlasIndexBottom: 17,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: true,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.BERRIES,
      dropQty: 3,
      harvestTimeSec: 1.2,
      minStrength: 1,
      depleteToMaterialId: MaterialId.AIR,
      secondaryDropId: MaterialId.SEEDS,
      secondaryDropChance: 0.4,
    },
    refinement: ['Harvest Fresh Berries', 'Cultivate Orchard Shrubs'],
    description: 'Fruiting shrub laden with high-energy crimson berries.',
  }),

  [MaterialId.SEEDS]: defineMaterial({
    id: MaterialId.SEEDS,
    key: 'seeds',
    name: 'Wild Seeds',
    category: 'biological',
    composition: { Carbs: 0.48, Fat: 0.24, Protein: 0.18, H2O: 0.10 },
    density: 680,
    unitVolume: 0.0005,
    hardness: 0.8,
    toughness: 1.0,
    structuralStrength: 1,
    durability: 25,
    thermalConductivity: 0.18,
    combustibility: 0.5,
    baseTemperatureC: 18,
    moisture: 0.12,
    nutrition: {
      calories: 120,
      protein: 6,
      carbs: 12,
      fat: 6,
      hydration: 0,
      quality: 0.72,
    },
    visual: {
      hex: '#b59a5b',
      roughness: 0.86,
      metalness: 0,
      atlasIndexTop: 16,
      atlasIndexSide: 16,
      atlasIndexBottom: 16,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: true,
      harvestable: false,
      placeable: true,
      edible: true,
      drinkable: false,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: ['Plant in Fertile Soil', 'Mill into Flour'],
    description: 'Calorie-dense botanical seeds for planting or emergency rations.',
  }),

  [MaterialId.HARVESTED_CROP]: defineMaterial({
    id: MaterialId.HARVESTED_CROP,
    key: 'harvested_crop',
    name: 'Harvested Produce',
    category: 'biological',
    composition: { H2O: 0.72, Carbs: 0.16, Protein: 0.08, Fat: 0.04 },
    density: 640,
    unitVolume: 0.0012,
    hardness: 0.5,
    toughness: 0.6,
    structuralStrength: 2,
    durability: 14,
    thermalConductivity: 0.38,
    combustibility: 0.2,
    baseTemperatureC: 18,
    moisture: 0.72,
    nutrition: {
      calories: 240,
      protein: 11,
      carbs: 38,
      fat: 4,
      hydration: 9,
      quality: 0.9,
    },
    visual: {
      hex: '#89a844',
      roughness: 0.76,
      metalness: 0,
      atlasIndexTop: 16,
      atlasIndexSide: 16,
      atlasIndexBottom: 16,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: true,
      harvestable: false,
      placeable: false,
      edible: true,
      drinkable: false,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: ['Store in Granary', 'Cook into Rations'],
    description: 'Balanced gathered roots and leafy greens supporting muscle & energy.',
  }),

  [MaterialId.BERRIES]: defineMaterial({
    id: MaterialId.BERRIES,
    key: 'berries',
    name: 'Wild Berries',
    category: 'biological',
    composition: { H2O: 0.80, Carbs: 0.15, Protein: 0.02, Fat: 0.03 },
    density: 610,
    unitVolume: 0.0008,
    hardness: 0.2,
    toughness: 0.3,
    structuralStrength: 1,
    durability: 8,
    thermalConductivity: 0.45,
    combustibility: 0.1,
    baseTemperatureC: 18,
    moisture: 0.80,
    nutrition: {
      calories: 195,
      protein: 4,
      carbs: 38,
      fat: 3,
      hydration: 14,
      quality: 0.86,
    },
    visual: {
      hex: '#c43b4e',
      roughness: 0.48,
      metalness: 0,
      atlasIndexTop: 17,
      atlasIndexSide: 17,
      atlasIndexBottom: 17,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: true,
      harvestable: false,
      placeable: false,
      edible: true,
      drinkable: false,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: ['Dry into Preserved Fruit', 'Ferment'],
    description: 'Sweet high-carbohydrate berries that restore both hunger and hydration.',
  }),

  [MaterialId.TIMBER_PLANK]: defineMaterial({
    id: MaterialId.TIMBER_PLANK,
    key: 'timber_plank',
    name: 'Timber Wall',
    category: 'constructed',
    composition: { Cellulose: 0.54, Lignin: 0.30, Hemicellulose: 0.12, H2O: 0.04 },
    density: 680,
    unitVolume: 0.005,
    hardness: 3.2,
    toughness: 6.8,
    structuralStrength: 68,
    durability: 70,
    thermalConductivity: 0.12,
    combustibility: 0.82,
    baseTemperatureC: 17,
    moisture: 0.14,
    nutrition: null,
    fuel: {
      category: 'timber',
      energyMJ: 52.0,
      burnDurationSec: 360,
      ignitionDifficulty: 'moderate',
    },
    visual: {
      hex: '#a98153',
      roughness: 0.78,
      metalness: 0,
      atlasIndexTop: 18,
      atlasIndexSide: 18,
      atlasIndexBottom: 18,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.WOOD,
      dropQty: 1,
      harvestTimeSec: 1.8,
      minStrength: 10,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Shelter Construction', 'Joinery'],
    description: 'Joined timber framing used for early settlement shelters.',
  }),

  [MaterialId.STONE_BRICK]: defineMaterial({
    id: MaterialId.STONE_BRICK,
    key: 'stone_brick',
    name: 'Stone Masonry',
    category: 'constructed',
    composition: { SiO2: 0.65, Al2O3: 0.15, CaO: 0.14, FeO: 0.06 },
    density: 2500,
    unitVolume: 0.003,
    hardness: 6.4,
    toughness: 6.0,
    structuralStrength: 94,
    durability: 120,
    thermalConductivity: 1.9,
    combustibility: 0,
    baseTemperatureC: 15,
    moisture: 0.03,
    nutrition: null,
    visual: {
      hex: '#94989c',
      roughness: 0.82,
      metalness: 0.05,
      atlasIndexTop: 19,
      atlasIndexSide: 19,
      atlasIndexBottom: 19,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.RAW_STONE,
      dropQty: 1,
      harvestTimeSec: 2.6,
      minStrength: 16,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Fortified Shelter Foundations'],
    description: 'Stacked structural stonework offering thermal mass and shelter.',
  }),

  [MaterialId.STORAGE_CRATE]: defineMaterial({
    id: MaterialId.STORAGE_CRATE,
    key: 'storage_crate',
    name: 'Settlement Stockpile',
    category: 'constructed',
    composition: { Cellulose: 0.56, Lignin: 0.30, IronFasteners: 0.08, H2O: 0.06 },
    density: 740,
    unitVolume: 0.008,
    hardness: 3.6,
    toughness: 6.5,
    structuralStrength: 65,
    durability: 85,
    thermalConductivity: 0.15,
    combustibility: 0.72,
    baseTemperatureC: 17,
    moisture: 0.15,
    nutrition: null,
    visual: {
      hex: '#8f653c',
      roughness: 0.74,
      metalness: 0.08,
      atlasIndexTop: 20,
      atlasIndexSide: 20,
      atlasIndexBottom: 20,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: false,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: null,
    refinement: ['Shared Settlement Storage'],
    description: 'Reinforced timber crate housing shared settlement supplies.',
  }),

  [MaterialId.MARKET_STALL]: defineMaterial({
    id: MaterialId.MARKET_STALL,
    key: 'market_stall',
    name: 'Trading Stall',
    category: 'constructed',
    composition: { Cellulose: 0.52, Lignin: 0.24, LinenAwning: 0.18, IronFasteners: 0.06 },
    density: 690,
    unitVolume: 0.01,
    hardness: 3.4,
    toughness: 6.2,
    structuralStrength: 62,
    durability: 90,
    thermalConductivity: 0.14,
    combustibility: 0.78,
    baseTemperatureC: 17,
    moisture: 0.12,
    nutrition: null,
    visual: {
      hex: '#b36b3e',
      roughness: 0.76,
      metalness: 0.04,
      atlasIndexTop: 21,
      atlasIndexSide: 21,
      atlasIndexBottom: 18,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: false,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
    },
    harvest: null,
    refinement: ['Local Commerce & Price Discovery'],
    description: 'Timber-framed trading stall erected where inhabitants exchange surplus goods.',
  }),

  [MaterialId.SAPLING]: defineMaterial({
    id: MaterialId.SAPLING,
    key: 'sapling',
    name: 'Young Sapling',
    category: 'biological',
    composition: { Cellulose: 0.36, H2O: 0.54, Lignin: 0.06, Chlorophyll: 0.04 },
    density: 380,
    unitVolume: 0.002,
    hardness: 0.6,
    toughness: 1.1,
    structuralStrength: 8,
    durability: 10,
    thermalConductivity: 0.25,
    combustibility: 0.65,
    baseTemperatureC: 18,
    moisture: 0.72,
    nutrition: null,
    visual: {
      hex: '#578f3c',
      roughness: 0.86,
      metalness: 0,
      atlasIndexTop: 22,
      atlasIndexSide: 22,
      atlasIndexBottom: 7,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: true,
      opaque: true,
    },
    harvest: {
      dropMaterialId: MaterialId.WOOD,
      dropQty: 1,
      harvestTimeSec: 0.8,
      minStrength: 2,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Allow to Mature into Hardwood Timber'],
    description: 'Germinated tree seedling growing toward canopy maturity.',
  }),

  [MaterialId.TIMBER_STAIR]: defineMaterial({
    id: MaterialId.TIMBER_STAIR,
    key: 'timber_stair',
    name: 'Timber Stair',
    category: 'constructed',
    composition: { Cellulose: 0.54, Lignin: 0.30, Hemicellulose: 0.12, H2O: 0.04 },
    density: 640,
    unitVolume: 0.005,
    hardness: 3.1,
    toughness: 6.4,
    structuralStrength: 64,
    loadCapacity: 3,
    friction: 0.9,
    durability: 68,
    thermalConductivity: 0.12,
    combustibility: 0.82,
    baseTemperatureC: 17,
    moisture: 0.14,
    nutrition: null,
    visual: {
      hex: '#b38b5a',
      roughness: 0.76,
      metalness: 0,
      atlasIndexTop: 18,
      atlasIndexSide: 18,
      atlasIndexBottom: 18,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
      stepFriendly: true,
    },
    harvest: {
      dropMaterialId: MaterialId.WOOD,
      dropQty: 1,
      harvestTimeSec: 1.5,
      minStrength: 8,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Elevation Access & Sloped Pathways'],
    description: 'Stepped timber block enabling smooth vertical traversal between terraces.',
  }),

  [MaterialId.TIMBER_LADDER]: defineMaterial({
    id: MaterialId.TIMBER_LADDER,
    key: 'timber_ladder',
    name: 'Timber Ladder',
    category: 'constructed',
    composition: { Cellulose: 0.54, Lignin: 0.30, Hemicellulose: 0.12, H2O: 0.04 },
    density: 520,
    unitVolume: 0.004,
    hardness: 2.8,
    toughness: 6.0,
    structuralStrength: 42,
    loadCapacity: 2,
    friction: 0.92,
    durability: 58,
    thermalConductivity: 0.12,
    combustibility: 0.84,
    baseTemperatureC: 17,
    moisture: 0.14,
    nutrition: null,
    visual: {
      hex: '#9d7648',
      roughness: 0.8,
      metalness: 0,
      atlasIndexTop: 8,
      atlasIndexSide: 18,
      atlasIndexBottom: 8,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: true,
      opaque: false,
      climbable: true,
      stepFriendly: true,
    },
    harvest: {
      dropMaterialId: MaterialId.WOOD,
      dropQty: 1,
      harvestTimeSec: 1.2,
      minStrength: 6,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['Vertical Climbing Access'],
    description: 'Runged timber ladder allowing vertical ascent along walls and cliffs.',
  }),

  [MaterialId.TIMBER_BRIDGE]: defineMaterial({
    id: MaterialId.TIMBER_BRIDGE,
    key: 'timber_bridge',
    name: 'Timber Bridge Deck',
    category: 'constructed',
    composition: { Cellulose: 0.54, Lignin: 0.30, Hemicellulose: 0.12, H2O: 0.04 },
    density: 690,
    unitVolume: 0.005,
    hardness: 3.3,
    toughness: 7.0,
    structuralStrength: 74,
    loadCapacity: 4,
    friction: 0.9,
    durability: 76,
    thermalConductivity: 0.12,
    combustibility: 0.8,
    baseTemperatureC: 17,
    moisture: 0.16,
    nutrition: null,
    visual: {
      hex: '#9a7247',
      roughness: 0.78,
      metalness: 0,
      atlasIndexTop: 18,
      atlasIndexSide: 7,
      atlasIndexBottom: 7,
    },
    behavior: {
      solid: true,
      fluid: false,
      gravityAffected: false,
      harvestable: true,
      placeable: true,
      edible: false,
      drinkable: false,
      walkThrough: false,
      opaque: true,
      stepFriendly: true,
    },
    harvest: {
      dropMaterialId: MaterialId.WOOD,
      dropQty: 1,
      harvestTimeSec: 1.7,
      minStrength: 10,
      depleteToMaterialId: MaterialId.AIR,
    },
    refinement: ['River & Gorge Crossings'],
    description: 'Braced timber decking capable of spanning streams and shallow ravines.',
  }),

  [MaterialId.BRANCHES]: defineMaterial({
    id: MaterialId.BRANCHES,
    key: 'branches',
    name: 'Branches & Kindling',
    category: 'biological',
    composition: { Cellulose: 0.48, Lignin: 0.26, Hemicellulose: 0.16, H2O: 0.10 },
    density: 480,
    unitVolume: 0.003,
    hardness: 1.6,
    toughness: 2.8,
    structuralStrength: 12,
    durability: 18,
    thermalConductivity: 0.11,
    combustibility: 0.94,
    baseTemperatureC: 17,
    moisture: 0.18,
    nutrition: null,
    fuel: {
      category: 'kindling',
      energyMJ: 21.6,
      burnDurationSec: 110,
      ignitionDifficulty: 'easy',
    },
    visual: {
      hex: '#7c5d3b',
      roughness: 0.92,
      metalness: 0,
      atlasIndexTop: 7,
      atlasIndexSide: 7,
      atlasIndexBottom: 7,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: true,
      harvestable: false,
      placeable: false,
      edible: false,
      drinkable: false,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: ['Easy-Start Kindling Fuel', 'Wattle & Brush Binding'],
    description: 'Light woody branches and twigs recovered from felled canopies; easy to ignite and quick-burning.',
  }),

  [MaterialId.FIREWOOD]: defineMaterial({
    id: MaterialId.FIREWOOD,
    key: 'firewood',
    name: 'Split Firewood',
    category: 'constructed',
    composition: { Cellulose: 0.52, Lignin: 0.29, Hemicellulose: 0.13, H2O: 0.06 },
    density: 720,
    unitVolume: 0.003,
    hardness: 2.9,
    toughness: 5.2,
    structuralStrength: 34,
    durability: 45,
    thermalConductivity: 0.13,
    combustibility: 0.90,
    baseTemperatureC: 17,
    moisture: 0.14,
    nutrition: null,
    fuel: {
      category: 'firewood',
      energyMJ: 35.6,
      burnDurationSec: 260,
      ignitionDifficulty: 'moderate',
    },
    visual: {
      hex: '#9e7448',
      roughness: 0.84,
      metalness: 0,
      atlasIndexTop: 8,
      atlasIndexSide: 7,
      atlasIndexBottom: 8,
    },
    behavior: {
      solid: false,
      fluid: false,
      gravityAffected: true,
      harvestable: false,
      placeable: false,
      edible: false,
      drinkable: false,
      walkThrough: true,
      opaque: false,
    },
    harvest: null,
    refinement: ['Sustained Hearth & Heating Fuel (1 Log -> 2 Split Firewood)'],
    description: 'Seasoned hardwood split from raw timber logs (mass-conserved 1:2) for efficient sustained fuel.',
  }),
};

export const ALL_MATERIALS: MaterialDef[] = Object.values(MATERIALS);

export const PLACEABLE_MATERIALS: MaterialDef[] = ALL_MATERIALS.filter(
  (m) =>
    m.behavior.placeable &&
    m.id !== MaterialId.STORAGE_CRATE &&
    m.id !== MaterialId.MARKET_STALL &&
    m.id !== MaterialId.SEEDS &&
    m.id !== MaterialId.SAPLING
);

export function getMaterial(id: MaterialId): MaterialDef {
  return MATERIALS[id] ?? MATERIALS[MaterialId.AIR];
}

/** Calculates physical mass in kg for an inventory quantity using authoritative material density & volume. */
export function computeItemMassKg(id: MaterialId, quantity: number): number {
  const mat = getMaterial(id);
  return mat.density * mat.unitVolume * quantity;
}

/** Calculates mass in kg of a full 1 m³ voxel block. */
export function computeBlockMassKg(id: MaterialId): number {
  return getMaterial(id).density;
}

/**
 * Derives an authoritative baseline economic exchange value (in Settlement Marks ◈)
 * directly from material physical properties: labor effort, nutritional utility, structural strength, and rarity.
 */
export function computeMaterialBaseValue(id: MaterialId): number {
  const mat = getMaterial(id);
  if (id === MaterialId.AIR || id === MaterialId.WATER) return 0;
  let val = 1.5;
  if (mat.nutrition) {
    val += (mat.nutrition.calories / 120) * (0.8 + mat.nutrition.quality * 0.6);
  }
  if (mat.harvest) {
    val += mat.harvest.harvestTimeSec * 1.15;
  }
  if (mat.category === 'mineral') {
    val += 2.2 + mat.hardness * 0.55;
  } else if (mat.category === 'constructed') {
    val += 3.0 + mat.structuralStrength * 0.05;
  } else if (id === MaterialId.SEEDS) {
    val = 3.2;
  } else if (id === MaterialId.WOOD) {
    val = 3.6;
  } else if (id === MaterialId.BRANCHES) {
    val = 1.6;
  } else if (id === MaterialId.FIREWOOD) {
    val = 2.4;
  } else if (id === MaterialId.RAW_STONE) {
    val = 4.2;
  }
  return Number(Math.max(1, val).toFixed(2));
}

export function isSolidMaterial(id: MaterialId): boolean {
  return getMaterial(id).behavior.solid;
}

/**
 * Returns true ONLY for solid materials capable of physically supporting an inhabitant's weight.
 * Canopy LEAVES are explicitly excluded so workers can NEVER stand or pathfind on treetops.
 */
export function isWalkableSupportMaterial(id: MaterialId): boolean {
  return getMaterial(id).behavior.solid && id !== MaterialId.LEAVES;
}

export function getFuelProfile(id: MaterialId): FuelProfile | null {
  return getMaterial(id).fuel ?? null;
}

export function isFuelMaterial(id: MaterialId): boolean {
  return Boolean(getMaterial(id).fuel);
}

export function isFluidMaterial(id: MaterialId): boolean {
  return getMaterial(id).behavior.fluid;
}

export function isEdibleMaterial(id: MaterialId): boolean {
  return getMaterial(id).behavior.edible;
}

export function isWalkThroughMaterial(id: MaterialId): boolean {
  return getMaterial(id).behavior.walkThrough;
}

export function isOpaqueMaterial(id: MaterialId): boolean {
  return getMaterial(id).behavior.opaque;
}

export function isClimbableMaterial(id: MaterialId): boolean {
  return Boolean(getMaterial(id).behavior.climbable);
}

export function isStepFriendlyMaterial(id: MaterialId): boolean {
  return Boolean(getMaterial(id).behavior.stepFriendly);
}

export function getMaterialFriction(id: MaterialId): number {
  return getMaterial(id).friction;
}

export function getMaterialLoadCapacity(id: MaterialId): number {
  return getMaterial(id).loadCapacity;
}
