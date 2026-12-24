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
  // Wildlife, livestock, agriculture, cooking & fire materials (appended 30..43 — never renumber 0..29)
  RAW_MEAT = 30,
  COOKED_MEAT = 31,
  EGGS = 32,
  MILK = 33,
  WOOL = 34,
  HIDE = 35,
  MANURE = 36,
  VEGETABLES = 37,
  GRAIN = 38,
  FRUIT = 39,
  COOKED_MEAL = 40,
  CHARCOAL = 41,
  ASH = 42,
  HEARTH_STONE = 43,
  // Crafting, fishing, cooking recipes, textiles & workstations (appended 44..55 — never renumber 0..43)
  PLANT_FIBER = 44,
  CORDAGE = 45,
  POTTERY_VESSEL = 46,
  RAW_FISH = 47,
  COOKED_FISH = 48,
  PRESERVED_FOOD = 49,
  HERBS = 50,
  LEGUMES = 51,
  SALT = 52,
  CLOTH = 53,
  WORKBENCH = 54,
  KILN = 55,
  // Expanded refined metals, alloys, masonry, glazing & industrial materials (appended 56..67 — never renumber 0..55)
  TIN_ORE = 56,
  BRONZE_INGOT = 57,
  IRON_INGOT = 58,
  STEEL_INGOT = 59,
  FIRED_BRICK = 60,
  MORTAR = 61,
  GLASS_PANE = 62,
  CONCRETE = 63,
  LEATHER = 64,
  COPPER_WIRE = 65,
  COMPOSITE_PANEL = 66,
  SILICON_WAFER = 67,
  // Industrial hydrocarbon & metallurgical fuels (appended 68..71 — never renumber 0..67)
  COKE = 68,
  CRUDE_OIL = 69,
  REFINED_FUEL = 70,
  NATURAL_GAS = 71,
  // Alien UFO landing rewards & rare mineral discoveries (appended 72..78 — never renumber 0..71)
  ALIEN_ALLOY = 72,
  ENERGY_CRYSTAL = 73,
  QUANTUM_CIRCUITRY = 74,
  XENO_ARTIFACT = 75,
  TITANIUM_ORE = 76,
  SILVER_ORE = 77,
  GOLD_ORE = 78,
}

export type MaterialQualityTier = 'poor' | 'ordinary' | 'fine' | 'masterwork';

export interface MaterialEngineeringProperties {
  materialId: MaterialId;
  quality: MaterialQualityTier;
  qualityMultiplier: number;
  strength: number;
  hardness: number;
  flexibility: number; // 0..1
  thermalConductivity: number;
  electricalConductivity: number; // 0..1 normalized
  waterResistance: number; // 0..1
  combustibility: number; // 0..1
  workability: number; // 0..1
  durability: number;
  unitMassKg: number;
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

function def(
  partial: Omit<
    RawMaterialInput,
    'composition' | 'toughness' | 'durability' | 'combustibility' | 'baseTemperatureC' | 'moisture'
  > & {
    composition?: Record<string, number>;
    toughness?: number;
    durability?: number;
    combustibility?: number;
    baseTemperatureC?: number;
    moisture?: number;
    moistureRetention?: number;
    fertility?: number;
  }
): MaterialDef {
  const { moistureRetention, fertility: _fertility, ...rest } = partial;
  return defineMaterial({
    ...rest,
    composition: partial.composition ?? { Organic: 1.0 },
    toughness: partial.toughness ?? Math.max(0.5, partial.hardness * 1.1),
    durability: partial.durability ?? Math.max(8, partial.structuralStrength),
    combustibility: partial.combustibility ?? (partial.fuel ? 0.85 : 0.15),
    baseTemperatureC: partial.baseTemperatureC ?? 18,
    moisture: partial.moisture ?? moistureRetention ?? 0.25,
  });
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
  [MaterialId.RAW_MEAT]: def({
    id: MaterialId.RAW_MEAT,
    key: 'raw_meat',
    name: 'Raw Meat',
    category: 'biological',
    density: 1050,
    unitVolume: 0.001,
    hardness: 0.5,
    structuralStrength: 2,
    thermalConductivity: 0.45,
    friction: 0.5,
    loadCapacity: 0,
    moistureRetention: 0.7,
    fertility: 0.3,
    fuel: null,
    nutrition: { calories: 380, protein: 34, carbs: 0, fat: 22, hydration: 4, quality: 0.68 },
    visual: { hex: '#b34c4c', roughness: 0.75, metalness: 0, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Cook over hearth into Cooked Meat or Cooked Meal'],
    description: 'Fresh harvested meat rich in protein; spoils rapidly unless cooked or preserved.',
  }),
  [MaterialId.COOKED_MEAT]: def({
    id: MaterialId.COOKED_MEAT,
    key: 'cooked_meat',
    name: 'Cooked Meat',
    category: 'biological',
    density: 920,
    unitVolume: 0.001,
    hardness: 0.7,
    structuralStrength: 3,
    thermalConductivity: 0.4,
    friction: 0.6,
    loadCapacity: 0,
    moistureRetention: 0.35,
    fertility: 0.1,
    fuel: null,
    nutrition: { calories: 520, protein: 42, carbs: 2, fat: 24, hydration: 2, quality: 0.92 },
    visual: { hex: '#7d4129', roughness: 0.8, metalness: 0, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Safe high-calorie hearth food with extended shelf life'],
    description: 'Roasted hearth meat offering superior nutrition, safety, and longer storage life.',
  }),
  [MaterialId.EGGS]: def({
    id: MaterialId.EGGS,
    key: 'eggs',
    name: 'Eggs',
    category: 'biological',
    density: 1030,
    unitVolume: 0.0005,
    hardness: 0.4,
    structuralStrength: 1,
    thermalConductivity: 0.5,
    friction: 0.45,
    loadCapacity: 0,
    moistureRetention: 0.6,
    fertility: 0.2,
    fuel: null,
    nutrition: { calories: 210, protein: 18, carbs: 2, fat: 14, hydration: 4, quality: 0.85 },
    visual: { hex: '#ebe2cf', roughness: 0.55, metalness: 0, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Renewable poultry food or cooked meal ingredient'],
    description: 'Nutritious eggs laid by domesticated fowl.',
  }),
  [MaterialId.MILK]: def({
    id: MaterialId.MILK,
    key: 'milk',
    name: 'Milk',
    category: 'biological',
    density: 1030,
    unitVolume: 0.001,
    hardness: 0.1,
    structuralStrength: 0,
    thermalConductivity: 0.58,
    friction: 0.25,
    loadCapacity: 0,
    moistureRetention: 0.95,
    fertility: 0.1,
    fuel: null,
    nutrition: { calories: 260, protein: 16, carbs: 20, fat: 14, hydration: 24, quality: 0.88 },
    visual: { hex: '#f4f2ea', roughness: 0.35, metalness: 0, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: true, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Nourishing dairy food for families and children'],
    description: 'Fresh milk produced by tended dairy livestock; highly nourishing and hydrating.',
  }),
  [MaterialId.WOOL]: def({
    id: MaterialId.WOOL,
    key: 'wool',
    name: 'Wool Fleece',
    category: 'biological',
    density: 280,
    unitVolume: 0.004,
    hardness: 0.3,
    structuralStrength: 4,
    thermalConductivity: 0.04,
    friction: 0.85,
    loadCapacity: 0,
    moistureRetention: 0.3,
    fertility: 0.1,
    fuel: null,
    nutrition: null,
    visual: { hex: '#dfd9cc', roughness: 0.95, metalness: 0, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Warm bedding, textiles, and high-value trade fiber'],
    description: 'Insulating fleece sheared from domesticated sheep for winter warmth and textiles.',
  }),
  [MaterialId.HIDE]: def({
    id: MaterialId.HIDE,
    key: 'hide',
    name: 'Animal Hide',
    category: 'biological',
    density: 860,
    unitVolume: 0.002,
    hardness: 0.8,
    structuralStrength: 12,
    thermalConductivity: 0.14,
    friction: 0.72,
    loadCapacity: 0,
    moistureRetention: 0.2,
    fertility: 0.05,
    fuel: null,
    nutrition: null,
    visual: { hex: '#8c6244', roughness: 0.86, metalness: 0, atlasIndexTop: 7, atlasIndexSide: 7, atlasIndexBottom: 7 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Leather garments, tool bindings, and warm shelter liners'],
    description: 'Tough animal hide useful for clothing, shelter insulation, and trade.',
  }),
  [MaterialId.MANURE]: def({
    id: MaterialId.MANURE,
    key: 'manure',
    name: 'Organic Manure',
    category: 'biological',
    density: 620,
    unitVolume: 0.002,
    hardness: 0.3,
    structuralStrength: 1,
    thermalConductivity: 0.25,
    friction: 0.65,
    loadCapacity: 0,
    moistureRetention: 0.65,
    fertility: 0.98,
    fuel: null,
    nutrition: null,
    visual: { hex: '#543d27', roughness: 0.96, metalness: 0, atlasIndexTop: 3, atlasIndexSide: 3, atlasIndexBottom: 3 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Compost & agricultural soil fertilizer'],
    description: 'Nutrient-rich livestock manure that restores crop soil fertility.',
  }),
  [MaterialId.VEGETABLES]: def({
    id: MaterialId.VEGETABLES,
    key: 'vegetables',
    name: 'Farm Vegetables',
    category: 'biological',
    density: 740,
    unitVolume: 0.0012,
    hardness: 0.6,
    structuralStrength: 2,
    thermalConductivity: 0.45,
    friction: 0.6,
    loadCapacity: 0,
    moistureRetention: 0.75,
    fertility: 0.35,
    fuel: null,
    nutrition: { calories: 290, protein: 10, carbs: 56, fat: 3, hydration: 14, quality: 0.84 },
    visual: { hex: '#c77a38', roughness: 0.78, metalness: 0, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Eat fresh or cook into hearty Cooked Meals'],
    description: 'Cultivated root and garden vegetables harvested from tended clan farm plots.',
  }),
  [MaterialId.GRAIN]: def({
    id: MaterialId.GRAIN,
    key: 'grain',
    name: 'Harvested Grain',
    category: 'biological',
    density: 760,
    unitVolume: 0.0012,
    hardness: 0.5,
    structuralStrength: 2,
    thermalConductivity: 0.18,
    friction: 0.58,
    loadCapacity: 0,
    moistureRetention: 0.15,
    fertility: 0.25,
    fuel: null,
    nutrition: { calories: 340, protein: 12, carbs: 68, fat: 4, hydration: 1, quality: 0.80 },
    visual: { hex: '#d4b35b', roughness: 0.88, metalness: 0, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Long-storing staple grain for bread, meals, and livestock feed'],
    description: 'Dry harvested cereal grain that stores well across winter and feeds families or livestock.',
  }),
  [MaterialId.FRUIT]: def({
    id: MaterialId.FRUIT,
    key: 'fruit',
    name: 'Orchard Fruit',
    category: 'biological',
    density: 820,
    unitVolume: 0.001,
    hardness: 0.5,
    structuralStrength: 2,
    thermalConductivity: 0.5,
    friction: 0.5,
    loadCapacity: 0,
    moistureRetention: 0.82,
    fertility: 0.3,
    fuel: null,
    nutrition: { calories: 250, protein: 4, carbs: 58, fat: 2, hydration: 20, quality: 0.88 },
    visual: { hex: '#c84b42', roughness: 0.62, metalness: 0, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Seasonal orchard harvest rich in hydration and vitamins'],
    description: 'Sweet seasonal fruit harvested from mature clan orchard trees.',
  }),
  [MaterialId.COOKED_MEAL]: def({
    id: MaterialId.COOKED_MEAL,
    key: 'cooked_meal',
    name: 'Cooked Meal',
    category: 'biological',
    density: 940,
    unitVolume: 0.0012,
    hardness: 0.4,
    structuralStrength: 1,
    thermalConductivity: 0.5,
    friction: 0.55,
    loadCapacity: 0,
    moistureRetention: 0.55,
    fertility: 0.1,
    fuel: null,
    nutrition: { calories: 640, protein: 32, carbs: 74, fat: 22, hydration: 14, quality: 0.96 },
    visual: { hex: '#b56e35', roughness: 0.72, metalness: 0, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Balanced cooked hearth meal supporting growth and family health'],
    description: 'Hearty hearth-cooked stew or baked grain meal providing balanced calories and warmth.',
  }),
  [MaterialId.CHARCOAL]: def({
    id: MaterialId.CHARCOAL,
    key: 'charcoal',
    name: 'Charcoal',
    category: 'mineral',
    density: 420,
    unitVolume: 0.003,
    hardness: 1.4,
    structuralStrength: 10,
    thermalConductivity: 0.12,
    friction: 0.75,
    loadCapacity: 0,
    moistureRetention: 0.08,
    fertility: 0.15,
    fuel: { category: 'mineral_fuel', energyMJ: 78.0, burnDurationSec: 540, ignitionDifficulty: 'moderate' },
    nutrition: null,
    visual: { hex: '#262528', roughness: 0.94, metalness: 0.04, atlasIndexTop: 12, atlasIndexSide: 12, atlasIndexBottom: 12 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['High-heat clean fuel for hearths, kilns, and future metallurgy'],
    description: 'Carbonized wood fuel burning hotter and longer than raw timber.',
  }),
  [MaterialId.ASH]: def({
    id: MaterialId.ASH,
    key: 'ash',
    name: 'Wood Ash',
    category: 'natural',
    density: 540,
    unitVolume: 0.001,
    hardness: 0.2,
    structuralStrength: 0,
    thermalConductivity: 0.15,
    friction: 0.7,
    loadCapacity: 0,
    moistureRetention: 0.25,
    fertility: 0.65,
    fuel: null,
    nutrition: null,
    visual: { hex: '#9c9b97', roughness: 0.98, metalness: 0, atlasIndexTop: 4, atlasIndexSide: 4, atlasIndexBottom: 4 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Soil potash amendment and soap/kiln material'],
    description: 'Mineral ash left behind after wood or branch combustion.',
  }),
  [MaterialId.HEARTH_STONE]: def({
    id: MaterialId.HEARTH_STONE,
    key: 'hearth_stone',
    name: 'Stone Hearth',
    category: 'constructed',
    density: 2450,
    unitVolume: 0.01,
    hardness: 5.5,
    structuralStrength: 88,
    thermalConductivity: 1.9,
    friction: 0.85,
    loadCapacity: 4,
    moistureRetention: 0.02,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#7a523c', topHex: '#cf6427', sideHex: '#6f6c68', roughness: 0.88, metalness: 0.05, atlasIndexTop: 5, atlasIndexSide: 5, atlasIndexBottom: 5 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.RAW_STONE, dropQty: 2, harvestTimeSec: 2.2, minStrength: 25, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Stone-ringed fire pit for warmth, cooking, and safe ember containment'],
    description: 'Constructed stone-lined fire hearth that safely contains controlled fires for cooking and warmth.',
  }),
  [MaterialId.PLANT_FIBER]: def({
    id: MaterialId.PLANT_FIBER,
    key: 'plant_fiber',
    name: 'Plant Fibers & Reeds',
    category: 'biological',
    density: 320,
    unitVolume: 0.002,
    hardness: 0.4,
    structuralStrength: 6,
    thermalConductivity: 0.08,
    friction: 0.78,
    loadCapacity: 0,
    moistureRetention: 0.25,
    fertility: 0.15,
    fuel: { category: 'kindling', energyMJ: 12.0, burnDurationSec: 55, ignitionDifficulty: 'easy' },
    nutrition: null,
    visual: { hex: '#8fa65a', roughness: 0.92, metalness: 0, atlasIndexTop: 16, atlasIndexSide: 16, atlasIndexBottom: 16 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Twist into Cordage', 'Weave into Baskets'],
    description: 'Tough stalks and riverside reeds harvested for rope, baskets, and tool bindings.',
  }),
  [MaterialId.CORDAGE]: def({
    id: MaterialId.CORDAGE,
    key: 'cordage',
    name: 'Twisted Cordage',
    category: 'constructed',
    density: 460,
    unitVolume: 0.0018,
    hardness: 0.9,
    structuralStrength: 22,
    thermalConductivity: 0.09,
    friction: 0.85,
    loadCapacity: 0,
    moistureRetention: 0.15,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#b89f6b', roughness: 0.9, metalness: 0, atlasIndexTop: 18, atlasIndexSide: 18, atlasIndexBottom: 18 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Bind Hafted Tools', 'Knot into Fishing Nets'],
    description: 'Braided plant-fiber rope used for tool lashing, nets, and structural bindings.',
  }),
  [MaterialId.POTTERY_VESSEL]: def({
    id: MaterialId.POTTERY_VESSEL,
    key: 'pottery_vessel',
    name: 'Fired Pottery Vessel',
    category: 'constructed',
    density: 1850,
    unitVolume: 0.003,
    hardness: 4.5,
    structuralStrength: 46,
    thermalConductivity: 1.2,
    friction: 0.72,
    loadCapacity: 0,
    moistureRetention: 0.05,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#b56c47', roughness: 0.68, metalness: 0.04, atlasIndexTop: 6, atlasIndexSide: 6, atlasIndexBottom: 6 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Boil Stews & Soups', 'Long-Term Dry Grain Storage'],
    description: 'Kiln- or hearth-fired ceramic pot enabling boiling recipes, water transport, and sealed food storage.',
  }),
  [MaterialId.RAW_FISH]: def({
    id: MaterialId.RAW_FISH,
    key: 'raw_fish',
    name: 'Fresh Catch Fish',
    category: 'biological',
    density: 1020,
    unitVolume: 0.001,
    hardness: 0.4,
    structuralStrength: 2,
    thermalConductivity: 0.48,
    friction: 0.35,
    loadCapacity: 0,
    moistureRetention: 0.78,
    fertility: 0.35,
    fuel: null,
    nutrition: { calories: 330, protein: 36, carbs: 0, fat: 16, hydration: 8, quality: 0.74 },
    visual: { hex: '#6c95ad', roughness: 0.42, metalness: 0.14, atlasIndexTop: 10, atlasIndexSide: 10, atlasIndexBottom: 10 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Roast or Boil over Hearth', 'Smoke for Winter Stores'],
    description: 'Fresh river or coastal fish rich in lean protein; spoils quickly if uncooked.',
  }),
  [MaterialId.COOKED_FISH]: def({
    id: MaterialId.COOKED_FISH,
    key: 'cooked_fish',
    name: 'Roasted Fish',
    category: 'biological',
    density: 900,
    unitVolume: 0.001,
    hardness: 0.6,
    structuralStrength: 2,
    thermalConductivity: 0.4,
    friction: 0.55,
    loadCapacity: 0,
    moistureRetention: 0.4,
    fertility: 0.1,
    fuel: null,
    nutrition: { calories: 470, protein: 42, carbs: 2, fat: 18, hydration: 5, quality: 0.94 },
    visual: { hex: '#c28b59', roughness: 0.72, metalness: 0.02, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Nourishing Hearth Fish Meal'],
    description: 'Hearth-roasted fish providing clean protein and extended pantry life.',
  }),
  [MaterialId.PRESERVED_FOOD]: def({
    id: MaterialId.PRESERVED_FOOD,
    key: 'preserved_food',
    name: 'Smoked & Preserved Rations',
    category: 'biological',
    density: 820,
    unitVolume: 0.001,
    hardness: 1.0,
    structuralStrength: 4,
    thermalConductivity: 0.25,
    friction: 0.68,
    loadCapacity: 0,
    moistureRetention: 0.12,
    fertility: 0.05,
    fuel: null,
    nutrition: { calories: 560, protein: 34, carbs: 52, fat: 18, hydration: 2, quality: 0.92 },
    visual: { hex: '#7f4c2f', roughness: 0.85, metalness: 0, atlasIndexTop: 15, atlasIndexSide: 15, atlasIndexBottom: 15 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Long-Duration Winter & Expedition Provisions'],
    description: 'Smoked, dried, or fermented food stores engineered to survive across entire seasons.',
  }),
  [MaterialId.HERBS]: def({
    id: MaterialId.HERBS,
    key: 'herbs',
    name: 'Culinary & Medicinal Herbs',
    category: 'biological',
    density: 380,
    unitVolume: 0.0006,
    hardness: 0.2,
    structuralStrength: 1,
    thermalConductivity: 0.3,
    friction: 0.6,
    loadCapacity: 0,
    moistureRetention: 0.65,
    fertility: 0.25,
    fuel: null,
    nutrition: { calories: 85, protein: 4, carbs: 14, fat: 1, hydration: 6, quality: 0.95 },
    visual: { hex: '#4f8f54', roughness: 0.82, metalness: 0, atlasIndexTop: 16, atlasIndexSide: 16, atlasIndexBottom: 16 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Season Stews & Broths', 'Brew Restorative Infusions'],
    description: 'Aromatic leaves and blossoms cultivated for cooking recipes and restorative care.',
  }),
  [MaterialId.LEGUMES]: def({
    id: MaterialId.LEGUMES,
    key: 'legumes',
    name: 'Cultivated Legumes',
    category: 'biological',
    density: 780,
    unitVolume: 0.001,
    hardness: 0.7,
    structuralStrength: 2,
    thermalConductivity: 0.24,
    friction: 0.56,
    loadCapacity: 0,
    moistureRetention: 0.2,
    fertility: 0.55,
    fuel: null,
    nutrition: { calories: 360, protein: 24, carbs: 56, fat: 3, hydration: 2, quality: 0.88 },
    visual: { hex: '#8f6b47', roughness: 0.82, metalness: 0, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: true, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Simmer into Protein-Rich Porridge & Stew', 'Restore Nitrogen in Crop Rotation'],
    description: 'Protein-rich beans, lentils, and peas that nourish households and replenish soil nitrogen.',
  }),
  [MaterialId.SALT]: def({
    id: MaterialId.SALT,
    key: 'salt',
    name: 'Mineral Salt',
    category: 'mineral',
    density: 2160,
    unitVolume: 0.001,
    hardness: 2.5,
    structuralStrength: 18,
    thermalConductivity: 5.5,
    friction: 0.65,
    loadCapacity: 0,
    moistureRetention: 0.05,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#ecebe6', roughness: 0.45, metalness: 0.05, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Cure Meat & Fish', 'Season Hearth Recipes'],
    description: 'Crystalline mineral salt prized for food curing, cooking recipes, and inter-clan trade.',
  }),
  [MaterialId.CLOTH]: def({
    id: MaterialId.CLOTH,
    key: 'cloth',
    name: 'Woven Cloth',
    category: 'constructed',
    density: 360,
    unitVolume: 0.0025,
    hardness: 0.5,
    structuralStrength: 16,
    thermalConductivity: 0.045,
    friction: 0.82,
    loadCapacity: 0,
    moistureRetention: 0.25,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#d8ccb8', roughness: 0.92, metalness: 0, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Warm Garments, Bedding & Trade Textiles'],
    description: 'Loom-woven wool or plant-fiber cloth providing insulation, comfort, and high trade value.',
  }),
  [MaterialId.WORKBENCH]: def({
    id: MaterialId.WORKBENCH,
    key: 'workbench',
    name: 'Timber Workbench',
    category: 'constructed',
    density: 710,
    unitVolume: 0.015,
    hardness: 3.4,
    structuralStrength: 70,
    thermalConductivity: 0.14,
    friction: 0.84,
    loadCapacity: 3,
    moistureRetention: 0.14,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#8f653b', topHex: '#b38859', sideHex: '#6e4c2b', roughness: 0.78, metalness: 0.04, atlasIndexTop: 18, atlasIndexSide: 18, atlasIndexBottom: 18 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.WOOD, dropQty: 3, harvestTimeSec: 2.0, minStrength: 14, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Craft Precision Tools & Prototypes'],
    description: 'Sturdy timber crafting bench enabling precision toolmaking, hafting, and prototype trials.',
  }),
  [MaterialId.KILN]: def({
    id: MaterialId.KILN,
    key: 'kiln',
    name: 'Clay & Stone Kiln',
    category: 'constructed',
    density: 2150,
    unitVolume: 0.02,
    hardness: 5.2,
    structuralStrength: 86,
    thermalConductivity: 1.5,
    friction: 0.86,
    loadCapacity: 4,
    moistureRetention: 0.04,
    fertility: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#995c43', topHex: '#d46b2c', sideHex: '#7d5b49', roughness: 0.86, metalness: 0.05, atlasIndexTop: 6, atlasIndexSide: 5, atlasIndexBottom: 5 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.RAW_STONE, dropQty: 3, harvestTimeSec: 2.6, minStrength: 18, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Fire Ceramic Pottery, Charcoal & Early Smelting'],
    description: 'Enclosed dome kiln capable of high-temperature pottery firing, baking, and mineral experiments.',
  }),
  [MaterialId.TIN_ORE]: def({
    id: MaterialId.TIN_ORE,
    key: 'tin_ore',
    name: 'Tin Ore',
    category: 'mineral',
    composition: { SnO2: 0.68, SiO2: 0.32 },
    density: 5400,
    unitVolume: 0.0025,
    hardness: 5.8,
    structuralStrength: 80,
    thermalConductivity: 11.0,
    friction: 0.82,
    loadCapacity: 4,
    moistureRetention: 0.02,
    fuel: null,
    nutrition: null,
    visual: { hex: '#767a84', roughness: 0.54, metalness: 0.48, atlasIndexTop: 11, atlasIndexSide: 11, atlasIndexBottom: 11 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.TIN_ORE, dropQty: 1, harvestTimeSec: 3.1, minStrength: 20, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Alloy with Copper into Bronze'],
    description: 'Cassiterite-rich ore seam essential for alloying copper into hardened bronze.',
  }),
  [MaterialId.BRONZE_INGOT]: def({
    id: MaterialId.BRONZE_INGOT,
    key: 'bronze_ingot',
    name: 'Bronze Ingot',
    category: 'constructed',
    composition: { Cu: 0.88, Sn: 0.12 },
    density: 8730,
    unitVolume: 0.0012,
    hardness: 6.8,
    structuralStrength: 92,
    durability: 145,
    thermalConductivity: 50.0,
    combustibility: 0,
    friction: 0.72,
    loadCapacity: 5,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#b68246', roughness: 0.36, metalness: 0.78, atlasIndexTop: 12, atlasIndexSide: 12, atlasIndexBottom: 12 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Cast Tools, Fittings, Bearings & Ship Hardware'],
    description: 'Smelted copper-tin alloy resistant to corrosion and capable of holding a keen edge.',
  }),
  [MaterialId.IRON_INGOT]: def({
    id: MaterialId.IRON_INGOT,
    key: 'iron_ingot',
    name: 'Wrought Iron Ingot',
    category: 'constructed',
    composition: { Fe: 0.985, C: 0.005, Slag: 0.01 },
    density: 7870,
    unitVolume: 0.0012,
    hardness: 7.4,
    structuralStrength: 96,
    durability: 165,
    thermalConductivity: 72.0,
    combustibility: 0,
    friction: 0.74,
    loadCapacity: 5,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#767a80', roughness: 0.42, metalness: 0.82, atlasIndexTop: 11, atlasIndexSide: 11, atlasIndexBottom: 11 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Forge Tools, Hinges, Rails & Carburize into Steel'],
    description: 'Bloomery-smelted malleable iron ready for blacksmithing, fasteners, and wheels.',
  }),
  [MaterialId.STEEL_INGOT]: def({
    id: MaterialId.STEEL_INGOT,
    key: 'steel_ingot',
    name: 'Tempered Steel Ingot',
    category: 'constructed',
    composition: { Fe: 0.985, C: 0.012, Mn: 0.003 },
    density: 7850,
    unitVolume: 0.0012,
    hardness: 8.6,
    structuralStrength: 100,
    durability: 220,
    thermalConductivity: 52.0,
    combustibility: 0,
    friction: 0.7,
    loadCapacity: 5,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#9ca4ae', roughness: 0.28, metalness: 0.9, atlasIndexTop: 11, atlasIndexSide: 11, atlasIndexBottom: 11 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['High-Load Structural Beams, Engines, Rails & Pressure Vessels'],
    description: 'Carbon-controlled tempered steel combining tensile strength, resilience, and high durability.',
  }),
  [MaterialId.FIRED_BRICK]: def({
    id: MaterialId.FIRED_BRICK,
    key: 'fired_brick',
    name: 'Kiln-Fired Brick',
    category: 'constructed',
    composition: { Al2Si2O7: 0.72, SiO2: 0.22, Fe2O3: 0.06 },
    density: 1920,
    unitVolume: 0.0035,
    hardness: 5.9,
    structuralStrength: 90,
    durability: 135,
    thermalConductivity: 0.72,
    combustibility: 0,
    friction: 0.88,
    loadCapacity: 4,
    moistureRetention: 0.06,
    fuel: null,
    nutrition: null,
    visual: { hex: '#a4543e', roughness: 0.84, metalness: 0.02, atlasIndexTop: 19, atlasIndexSide: 19, atlasIndexBottom: 19 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.FIRED_BRICK, dropQty: 1, harvestTimeSec: 2.2, minStrength: 14, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Multi-Story Brick Masonry, Hearths & Smokestacks'],
    description: 'Standardized kiln-fired clay brick providing fireproof, weather-resistant wall masonry.',
  }),
  [MaterialId.MORTAR]: def({
    id: MaterialId.MORTAR,
    key: 'mortar',
    name: 'Lime Mortar',
    category: 'constructed',
    composition: { CaOH2: 0.28, SiO2: 0.62, H2O: 0.10 },
    density: 1750,
    unitVolume: 0.0025,
    hardness: 4.0,
    structuralStrength: 62,
    durability: 95,
    thermalConductivity: 0.9,
    combustibility: 0,
    friction: 0.84,
    loadCapacity: 2,
    moistureRetention: 0.12,
    fuel: null,
    nutrition: null,
    visual: { hex: '#cfc8ba', roughness: 0.9, metalness: 0, atlasIndexTop: 4, atlasIndexSide: 4, atlasIndexBottom: 4 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Bind Stone & Brick Masonry', 'Seal Aqueducts & Cisterns'],
    description: 'Slaked lime and river-sand binder that cures into durable masonry joints.',
  }),
  [MaterialId.GLASS_PANE]: def({
    id: MaterialId.GLASS_PANE,
    key: 'glass_pane',
    name: 'Clear Glass Pane',
    category: 'constructed',
    composition: { SiO2: 0.74, Na2O: 0.14, CaO: 0.12 },
    density: 2500,
    unitVolume: 0.0015,
    hardness: 5.5,
    structuralStrength: 42,
    durability: 78,
    thermalConductivity: 1.05,
    combustibility: 0,
    friction: 0.52,
    loadCapacity: 1,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#cce7f0', roughness: 0.08, metalness: 0.06, transparent: true, opacity: 0.45, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: false },
    harvest: { dropMaterialId: MaterialId.SAND, dropQty: 1, harvestTimeSec: 0.8, minStrength: 4, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Glazed Windows, Greenhouses, Lanterns & Optical Lenses'],
    description: 'Kiln-fused silica glazing admitting daylight while blocking wind and rain.',
  }),
  [MaterialId.CONCRETE]: def({
    id: MaterialId.CONCRETE,
    key: 'concrete',
    name: 'Poured Concrete',
    category: 'constructed',
    composition: { Cement: 0.22, Sand: 0.34, StoneAggregate: 0.44 },
    density: 2400,
    unitVolume: 0.004,
    hardness: 6.8,
    structuralStrength: 97,
    durability: 190,
    thermalConductivity: 1.4,
    combustibility: 0,
    friction: 0.9,
    loadCapacity: 5,
    moistureRetention: 0.05,
    fuel: null,
    nutrition: null,
    visual: { hex: '#a6a8a5', roughness: 0.85, metalness: 0.02, atlasIndexTop: 19, atlasIndexSide: 19, atlasIndexBottom: 19 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.RAW_STONE, dropQty: 1, harvestTimeSec: 3.0, minStrength: 22, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Heavy Foundations, Dams, Harbors, Runways & Tall Buildings'],
    description: 'Cast hydraulic aggregate engineered for high compressive loads and long-span public works.',
  }),
  [MaterialId.LEATHER]: def({
    id: MaterialId.LEATHER,
    key: 'leather',
    name: 'Tanned Leather',
    category: 'constructed',
    composition: { Collagen: 0.78, Tannins: 0.14, Oils: 0.08 },
    density: 860,
    unitVolume: 0.0015,
    hardness: 2.2,
    structuralStrength: 44,
    durability: 105,
    thermalConductivity: 0.16,
    combustibility: 0.42,
    friction: 0.84,
    loadCapacity: 0,
    moistureRetention: 0.12,
    fuel: null,
    nutrition: null,
    visual: { hex: '#7a4b2a', roughness: 0.72, metalness: 0.02, atlasIndexTop: 7, atlasIndexSide: 7, atlasIndexBottom: 7 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Harnesses, Bellows, Seals, Footwear & Tool Straps'],
    description: 'Bark-tanned animal hide valued for durable harnesses, bellows, hinges, and weatherproof gear.',
  }),
  [MaterialId.COPPER_WIRE]: def({
    id: MaterialId.COPPER_WIRE,
    key: 'copper_wire',
    name: 'Drawn Copper Wire',
    category: 'constructed',
    composition: { Cu: 0.995, Trace: 0.005 },
    density: 8960,
    unitVolume: 0.0008,
    hardness: 3.2,
    structuralStrength: 58,
    durability: 150,
    thermalConductivity: 385.0,
    combustibility: 0,
    friction: 0.62,
    loadCapacity: 0,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#c87347', roughness: 0.28, metalness: 0.9, atlasIndexTop: 12, atlasIndexSide: 12, atlasIndexBottom: 12 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Electrical Grids, Dynamos, Telegraph Lines & Motors'],
    description: 'High-conductivity drawn copper conductor enabling electrical power transmission and communication.',
  }),
  [MaterialId.COMPOSITE_PANEL]: def({
    id: MaterialId.COMPOSITE_PANEL,
    key: 'composite_panel',
    name: 'Lightweight Composite Panel',
    category: 'constructed',
    composition: { CarbonFiber: 0.56, PolymerResin: 0.38, AlloyCore: 0.06 },
    density: 1550,
    unitVolume: 0.002,
    hardness: 7.8,
    structuralStrength: 99,
    durability: 210,
    thermalConductivity: 4.5,
    combustibility: 0.08,
    friction: 0.6,
    loadCapacity: 5,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#38414a', roughness: 0.32, metalness: 0.45, atlasIndexTop: 13, atlasIndexSide: 13, atlasIndexBottom: 13 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: true, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: { dropMaterialId: MaterialId.COMPOSITE_PANEL, dropQty: 1, harvestTimeSec: 2.8, minStrength: 20, depleteToMaterialId: MaterialId.AIR },
    refinement: ['Airframes, High-Speed Vessels & Orbital Vehicles'],
    description: 'High strength-to-weight structural laminate required for advanced aviation and aerospace craft.',
  }),
  [MaterialId.SILICON_WAFER]: def({
    id: MaterialId.SILICON_WAFER,
    key: 'silicon_wafer',
    name: 'Refined Silicon Wafer',
    category: 'constructed',
    composition: { Si: 0.999, Dopant: 0.001 },
    density: 2330,
    unitVolume: 0.0005,
    hardness: 6.5,
    structuralStrength: 48,
    durability: 130,
    thermalConductivity: 148.0,
    combustibility: 0,
    friction: 0.45,
    loadCapacity: 0,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#495a73', roughness: 0.14, metalness: 0.72, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Solar Arrays, Radio Electronics, Avionics & Digital Networks'],
    description: 'High-purity crystalline silicon substrate refined from quartz for photovoltaics and microelectronics.',
  }),
  [MaterialId.COKE]: def({
    id: MaterialId.COKE,
    key: 'coke',
    name: 'Metallurgical Coke',
    category: 'mineral',
    composition: { C: 0.94, Ash: 0.06 },
    density: 1120,
    unitVolume: 0.003,
    hardness: 3.4,
    structuralStrength: 46,
    durability: 60,
    thermalConductivity: 0.42,
    combustibility: 0.98,
    friction: 0.72,
    loadCapacity: 1,
    moistureRetention: 0.02,
    fuel: {
      category: 'mineral_fuel',
      energyMJ: 165.0,
      burnDurationSec: 960,
      ignitionDifficulty: 'hard',
    },
    nutrition: null,
    visual: { hex: '#34383e', roughness: 0.76, metalness: 0.18, atlasIndexTop: 13, atlasIndexSide: 13, atlasIndexBottom: 13 },
    behavior: { solid: true, fluid: false, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Blast Furnaces, Steelmaking & High-Pressure Steam Boilers'],
    description: 'High-carbon baked coal fuel burning hotter and cleaner than raw coal.',
  }),
  [MaterialId.CRUDE_OIL]: def({
    id: MaterialId.CRUDE_OIL,
    key: 'crude_oil',
    name: 'Crude Petroleum',
    category: 'mineral',
    composition: { Hydrocarbons: 0.96, Sulfur: 0.04 },
    density: 860,
    unitVolume: 0.004,
    hardness: 0.1,
    structuralStrength: 0,
    durability: 50,
    thermalConductivity: 0.14,
    combustibility: 0.92,
    friction: 0.18,
    loadCapacity: 0,
    moistureRetention: 0.05,
    fuel: {
      category: 'mineral_fuel',
      energyMJ: 148.0,
      burnDurationSec: 780,
      ignitionDifficulty: 'moderate',
    },
    nutrition: null,
    visual: { hex: '#1d1b1a', roughness: 0.22, metalness: 0.14, atlasIndexTop: 13, atlasIndexSide: 13, atlasIndexBottom: 13 },
    behavior: { solid: false, fluid: true, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Fractional Distillation into Refined Fuel & Lubricants'],
    description: 'Extracted subsurface liquid hydrocarbons for distillation and industrial power.',
  }),
  [MaterialId.REFINED_FUEL]: def({
    id: MaterialId.REFINED_FUEL,
    key: 'refined_fuel',
    name: 'Refined Liquid Fuel',
    category: 'constructed',
    composition: { Alkanes: 0.99, Additives: 0.01 },
    density: 780,
    unitVolume: 0.004,
    hardness: 0.1,
    structuralStrength: 0,
    durability: 60,
    thermalConductivity: 0.13,
    combustibility: 0.99,
    friction: 0.15,
    loadCapacity: 0,
    moistureRetention: 0,
    fuel: {
      category: 'mineral_fuel',
      energyMJ: 210.0,
      burnDurationSec: 900,
      ignitionDifficulty: 'easy',
    },
    nutrition: null,
    visual: { hex: '#c89b3c', roughness: 0.16, metalness: 0.08, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: false, fluid: true, gravityAffected: true, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Internal Combustion Engines, Generators, Locomotives & Aircraft'],
    description: 'High-energy distilled petroleum fuel powering engines, pumps, and transport.',
  }),
  [MaterialId.NATURAL_GAS]: def({
    id: MaterialId.NATURAL_GAS,
    key: 'natural_gas',
    name: 'Pressurized Natural Gas',
    category: 'mineral',
    composition: { CH4: 0.92, C2H6: 0.06, N2: 0.02 },
    density: 420,
    unitVolume: 0.004,
    hardness: 0,
    structuralStrength: 0,
    durability: 45,
    thermalConductivity: 0.04,
    combustibility: 0.99,
    friction: 0.1,
    loadCapacity: 0,
    moistureRetention: 0,
    fuel: {
      category: 'mineral_fuel',
      energyMJ: 195.0,
      burnDurationSec: 840,
      ignitionDifficulty: 'easy',
    },
    nutrition: null,
    visual: { hex: '#7fb5cc', roughness: 0.2, metalness: 0.05, atlasIndexTop: 10, atlasIndexSide: 10, atlasIndexBottom: 10 },
    behavior: { solid: false, fluid: true, gravityAffected: false, harvestable: false, placeable: false, edible: false, drinkable: false, walkThrough: true, opaque: false },
    harvest: null,
    refinement: ['Gas Turbines, Clean Heating & Industrial Furnaces'],
    description: 'Captured methane-rich fuel gas used for clean combustion turbines and heating.',
  }),
  [MaterialId.ALIEN_ALLOY]: def({
    id: MaterialId.ALIEN_ALLOY,
    key: 'alien_alloy',
    name: 'Extraterrestrial Alloy',
    category: 'constructed',
    composition: { UnknownLattice: 0.72, TitaniumTrace: 0.28 },
    density: 4420,
    unitVolume: 0.002,
    hardness: 9.6,
    structuralStrength: 1650,
    durability: 980,
    thermalConductivity: 42,
    combustibility: 0.0,
    friction: 0.35,
    loadCapacity: 12000,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#7dd3fc', roughness: 0.14, metalness: 0.92, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: null,
    refinement: ['Alien Metallurgy Study, Ultra-Light Structural Beams & Aerospace Hulls'],
    description: 'Ultra-lightweight, extraordinarily strong metallic alloy recovered from a legendary UFO landing cache.',
  }),
  [MaterialId.ENERGY_CRYSTAL]: def({
    id: MaterialId.ENERGY_CRYSTAL,
    key: 'energy_crystal',
    name: 'Resonant Energy Crystal',
    category: 'mineral',
    composition: { PhotonicQuartz: 0.85, RareEarthMatrix: 0.15 },
    density: 3180,
    unitVolume: 0.0018,
    hardness: 8.8,
    structuralStrength: 420,
    durability: 860,
    thermalConductivity: 18,
    combustibility: 0.0,
    friction: 0.28,
    loadCapacity: 800,
    moistureRetention: 0,
    fuel: {
      category: 'mineral_fuel',
      energyMJ: 950.0,
      burnDurationSec: 3600,
      ignitionDifficulty: 'hard',
    },
    nutrition: null,
    visual: { hex: '#38bdf8', roughness: 0.1, metalness: 0.2, atlasIndexTop: 10, atlasIndexSide: 10, atlasIndexBottom: 10 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: false },
    harvest: null,
    refinement: ['Clean High-Density Power Cores, Resonant Batteries & Medical Diagnostics'],
    description: 'Luminous crystalline cell capable of sustained zero-emission power output once studied.',
  }),
  [MaterialId.QUANTUM_CIRCUITRY]: def({
    id: MaterialId.QUANTUM_CIRCUITRY,
    key: 'quantum_circuitry',
    name: 'Advanced Alien Circuitry',
    category: 'constructed',
    composition: { SiliconPhotonics: 0.65, SuperconductorTrace: 0.35 },
    density: 2650,
    unitVolume: 0.0015,
    hardness: 6.5,
    structuralStrength: 240,
    durability: 720,
    thermalConductivity: 65,
    combustibility: 0.02,
    friction: 0.3,
    loadCapacity: 200,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#a78bfa', roughness: 0.18, metalness: 0.78, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: null,
    refinement: ['Precision Automation, Computing Mainframes & Navigation Avionics'],
    description: 'Micro-etched alien circuit boards offering profound clues to computing, sensing, and automation.',
  }),
  [MaterialId.XENO_ARTIFACT]: def({
    id: MaterialId.XENO_ARTIFACT,
    key: 'xeno_artifact',
    name: 'Mysterious Research Artifact',
    category: 'constructed',
    composition: { UnknownComposite: 1.0 },
    density: 3600,
    unitVolume: 0.0025,
    hardness: 9.0,
    structuralStrength: 680,
    durability: 999,
    thermalConductivity: 12,
    combustibility: 0.0,
    friction: 0.32,
    loadCapacity: 1000,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#f59e0b', roughness: 0.2, metalness: 0.85, atlasIndexTop: 14, atlasIndexSide: 14, atlasIndexBottom: 14 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: null,
    refinement: ['Scientific Data Decoding, Biomedical Advances & Propulsion Theory'],
    description: 'Encoded extraterrestrial instrument whose study accelerates scientific insight across generations.',
  }),
  [MaterialId.TITANIUM_ORE]: def({
    id: MaterialId.TITANIUM_ORE,
    key: 'titanium_ore',
    name: 'Titanium Ore',
    category: 'mineral',
    composition: { TiO2: 0.58, FeTiO3: 0.42 },
    density: 4540,
    unitVolume: 0.004,
    hardness: 6.4,
    structuralStrength: 420,
    durability: 380,
    thermalConductivity: 9.2,
    combustibility: 0,
    friction: 0.72,
    loadCapacity: 1200,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#94a3b8', roughness: 0.58, metalness: 0.45, atlasIndexTop: 12, atlasIndexSide: 12, atlasIndexBottom: 12 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: null,
    refinement: ['High-Temperature Smelting into Aerospace Alloys'],
    description: 'Rare high-strength metallic ore valued for advanced engineering and corrosion-resistant alloys.',
  }),
  [MaterialId.SILVER_ORE]: def({
    id: MaterialId.SILVER_ORE,
    key: 'silver_ore',
    name: 'Silver Ore',
    category: 'mineral',
    composition: { Ag2S: 0.45, Quartz: 0.55 },
    density: 6200,
    unitVolume: 0.003,
    hardness: 4.0,
    structuralStrength: 280,
    durability: 310,
    thermalConductivity: 38,
    combustibility: 0,
    friction: 0.65,
    loadCapacity: 800,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#cbd5e1', roughness: 0.34, metalness: 0.72, atlasIndexTop: 12, atlasIndexSide: 12, atlasIndexBottom: 12 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: null,
    refinement: ['Minting, High-Conductivity Contacts & Mirrors'],
    description: 'Lustrous precious mineral prized for currency, optics, and electrical conductivity.',
  }),
  [MaterialId.GOLD_ORE]: def({
    id: MaterialId.GOLD_ORE,
    key: 'gold_ore',
    name: 'Gold Ore',
    category: 'mineral',
    composition: { Au: 0.32, Quartz: 0.68 },
    density: 8400,
    unitVolume: 0.0025,
    hardness: 3.5,
    structuralStrength: 240,
    durability: 420,
    thermalConductivity: 46,
    combustibility: 0,
    friction: 0.62,
    loadCapacity: 700,
    moistureRetention: 0,
    fuel: null,
    nutrition: null,
    visual: { hex: '#eab308', roughness: 0.28, metalness: 0.86, atlasIndexTop: 12, atlasIndexSide: 12, atlasIndexBottom: 12 },
    behavior: { solid: true, fluid: false, gravityAffected: false, harvestable: true, placeable: false, edible: false, drinkable: false, walkThrough: false, opaque: true },
    harvest: null,
    refinement: ['Standardized Currency, Precision Circuit Contacts & Cultural Regalia'],
    description: 'Non-corroding precious metal supporting trade wealth, cultural artistry, and precision electronics.',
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
  } else if (id === MaterialId.CHARCOAL) {
    val = 5.4;
  } else if (id === MaterialId.WOOL) {
    val = 5.2;
  } else if (id === MaterialId.HIDE) {
    val = 4.8;
  } else if (id === MaterialId.RAW_STONE) {
    val = 4.2;
  } else if (id === MaterialId.PLANT_FIBER) {
    val = 2.0;
  } else if (id === MaterialId.CORDAGE) {
    val = 4.6;
  } else if (id === MaterialId.POTTERY_VESSEL) {
    val = 7.4;
  } else if (id === MaterialId.RAW_FISH) {
    val = 4.5;
  } else if (id === MaterialId.COOKED_FISH) {
    val = 6.2;
  } else if (id === MaterialId.PRESERVED_FOOD) {
    val = 7.8;
  } else if (id === MaterialId.HERBS) {
    val = 4.4;
  } else if (id === MaterialId.LEGUMES) {
    val = 4.6;
  } else if (id === MaterialId.SALT) {
    val = 6.5;
  } else if (id === MaterialId.CLOTH) {
    val = 8.2;
  } else if (id === MaterialId.TIN_ORE) {
    val = 6.2;
  } else if (id === MaterialId.BRONZE_INGOT) {
    val = 14.5;
  } else if (id === MaterialId.IRON_INGOT) {
    val = 16.0;
  } else if (id === MaterialId.STEEL_INGOT) {
    val = 26.0;
  } else if (id === MaterialId.FIRED_BRICK) {
    val = 6.8;
  } else if (id === MaterialId.MORTAR) {
    val = 4.5;
  } else if (id === MaterialId.GLASS_PANE) {
    val = 12.5;
  } else if (id === MaterialId.CONCRETE) {
    val = 9.2;
  } else if (id === MaterialId.LEATHER) {
    val = 9.5;
  } else if (id === MaterialId.COPPER_WIRE) {
    val = 18.0;
  } else if (id === MaterialId.COMPOSITE_PANEL) {
    val = 34.0;
  } else if (id === MaterialId.SILICON_WAFER) {
    val = 48.0;
  } else if (id === MaterialId.COKE) {
    val = 11.0;
  } else if (id === MaterialId.CRUDE_OIL) {
    val = 13.5;
  } else if (id === MaterialId.REFINED_FUEL) {
    val = 22.0;
  } else if (id === MaterialId.NATURAL_GAS) {
    val = 17.5;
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

/** Returns true if a voxel material can catch and propagate fire (strictly false for stone/water/sand/soil). */
export function isFlammableVoxelMaterial(id: MaterialId): boolean {
  return (
    id === MaterialId.WOOD ||
    id === MaterialId.LEAVES ||
    id === MaterialId.TIMBER_PLANK ||
    id === MaterialId.TIMBER_STAIR ||
    id === MaterialId.TIMBER_LADDER ||
    id === MaterialId.TIMBER_BRIDGE ||
    id === MaterialId.WILD_PLANT ||
    id === MaterialId.BERRY_BUSH ||
    id === MaterialId.SAPLING
  );
}

/** Returns shelf life in simulated days (360-day canonical year) before unpreserved food spoils (null = non-perishable). */
export function getFoodShelfLifeDays(id: MaterialId): number | null {
  switch (id) {
    case MaterialId.RAW_MEAT:
      return 24.0;
    case MaterialId.RAW_FISH:
      return 18.0;
    case MaterialId.MILK:
      return 20.0;
    case MaterialId.BERRIES:
      return 35.0;
    case MaterialId.FRUIT:
      return 45.0;
    case MaterialId.HERBS:
      return 55.0;
    case MaterialId.EGGS:
      return 50.0;
    case MaterialId.COOKED_MEAT:
      return 65.0;
    case MaterialId.COOKED_FISH:
      return 60.0;
    case MaterialId.COOKED_MEAL:
      return 70.0;
    case MaterialId.VEGETABLES:
      return 110.0;
    case MaterialId.HARVESTED_CROP:
      return 120.0;
    case MaterialId.LEGUMES:
      return 240.0;
    case MaterialId.GRAIN:
      return 300.0;
    case MaterialId.PRESERVED_FOOD:
      return 450.0;
    default:
      return null;
  }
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

const QUALITY_TIER_MULT: Record<MaterialQualityTier, number> = {
  poor: 0.72,
  ordinary: 1.0,
  fine: 1.24,
  masterwork: 1.48,
};

/**
 * Returns normalized physical engineering properties for a material at a given craftsmanship tier.
 * Used by modular construction, blueprints, vehicles, tools, and energy systems.
 */
export function getMaterialEngineeringProperties(
  id: MaterialId,
  quality: MaterialQualityTier = 'ordinary'
): MaterialEngineeringProperties {
  const mat = getMaterial(id);
  const qm = QUALITY_TIER_MULT[quality] ?? 1.0;

  let electricalConductivity = 0.02;
  if (id === MaterialId.COPPER_WIRE) electricalConductivity = 0.98;
  else if (id === MaterialId.COPPER_ORE || id === MaterialId.BRONZE_INGOT) electricalConductivity = 0.55;
  else if (id === MaterialId.IRON_INGOT || id === MaterialId.STEEL_INGOT) electricalConductivity = 0.42;
  else if (id === MaterialId.SILICON_WAFER) electricalConductivity = 0.76;
  else if (id === MaterialId.WATER) electricalConductivity = 0.18;

  let flexibility = 0.18;
  if (id === MaterialId.LEATHER || id === MaterialId.CLOTH || id === MaterialId.CORDAGE || id === MaterialId.PLANT_FIBER || id === MaterialId.WOOL) {
    flexibility = 0.88;
  } else if (id === MaterialId.WOOD || id === MaterialId.TIMBER_PLANK || id === MaterialId.COPPER_WIRE || id === MaterialId.COMPOSITE_PANEL) {
    flexibility = 0.58;
  } else if (id === MaterialId.STEEL_INGOT || id === MaterialId.BRONZE_INGOT || id === MaterialId.IRON_INGOT) {
    flexibility = 0.36;
  } else if (id === MaterialId.GLASS_PANE || id === MaterialId.STONE || id === MaterialId.FIRED_BRICK || id === MaterialId.CONCRETE) {
    flexibility = 0.08;
  }

  const workability = Number(
    Math.max(0.12, Math.min(1.0, (1.0 - mat.hardness / 12) * 0.7 + flexibility * 0.35)).toFixed(2)
  );
  const waterResistance = Number(Math.max(0, Math.min(1, 1 - mat.waterPermeability)).toFixed(2));

  return {
    materialId: id,
    quality,
    qualityMultiplier: qm,
    strength: Number((mat.structuralStrength * qm).toFixed(1)),
    hardness: Number((mat.hardness * (0.85 + qm * 0.15)).toFixed(2)),
    flexibility,
    thermalConductivity: mat.thermalConductivity,
    electricalConductivity,
    waterResistance,
    combustibility: mat.combustibility,
    workability,
    durability: Number((mat.durability * qm).toFixed(1)),
    unitMassKg: mat.unitMassKg,
  };
}

