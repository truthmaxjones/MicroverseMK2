/**
 * Property-Based Composable Material Framework & Discovery System (240+ Materials).
 *
 * Extends the authoritative voxel MaterialId registry (0..78) without altering voxel Uint8Array storage:
 * every existing MaterialId is bridged directly into a rich physical `RichMaterialSpec`, alongside
 * 170+ geological, biological, metallic/alloy, manufactured/chemical, and advanced/composite materials.
 *
 * Processing and material combinations are physically constrained by real melting points, flammability,
 * ductility, conductivity, toxicity, and chemical compatibility — invalid or under-heated combinations
 * fail with explicit causal reasons rather than magic recipes.
 */

import { MATERIALS, MaterialId } from './materials';

export type MaterialFamily =
  | 'geological'
  | 'biological'
  | 'metal_alloy'
  | 'manufactured'
  | 'advanced';

export type MaterialState = 'solid' | 'liquid' | 'gas' | 'powder' | 'composite';

export type MaterialProcessKind =
  | 'smelt'
  | 'alloy'
  | 'kiln_fire'
  | 'mix_mortar'
  | 'weave'
  | 'tan_cure'
  | 'distill'
  | 'press_laminate'
  | 'vulcanize'
  | 'dope_semiconductor'
  | 'brew_extract'
  | 'pyrolysis';

export interface RichMaterialSpec {
  key: string;
  name: string;
  family: MaterialFamily;
  subfamily: string;
  state: MaterialState;
  /** Associated voxel MaterialId when represented directly in terrain/inventory (optional). */
  voxelMaterialId?: MaterialId;
  /** Technology / discovery era tier (0 = Paleolithic/Natural .. 6 = Advanced/Space-Age). */
  eraTier: number;
  densityKgM3: number;
  hardnessMohs: number;
  tensileStrengthMPa: number;
  compressiveStrengthMPa: number;
  ductility: number; // 0..1
  thermalConductivity: number; // W/(m*K)
  electricalConductivity: number; // 0..1 normalized
  meltingPointC: number | null;
  ignitionPointC: number | null;
  flammability: number; // 0..1
  toxicity: number; // 0..1
  corrosionResistance: number; // 0..1
  waterResistance: number; // 0..1
  acousticInsulation: number; // 0..1
  opticalTransmittance: number; // 0..1
  perishabilityDays: number | null;
  workability: number; // 0..1
  energyDensityMJPerKg: number;
  tags: string[];
  constituents?: string[];
  description: string;
}

export interface MaterialCombinationOutcome {
  success: boolean;
  processKind: MaterialProcessKind;
  inputKeys: [string, string];
  furnaceTempC: number;
  resultMaterialKey: string | null;
  resultMaterialName: string | null;
  hazardWarning: string | null;
  failureCategory:
    | null
    | 'unknown_material'
    | 'insufficient_heat'
    | 'thermal_charring_or_fire'
    | 'brittle_fracture'
    | 'incompatible_phases'
    | 'toxic_hazard'
    | 'process_mismatch';
  reason: string;
  emergentProperties?: {
    densityKgM3: number;
    tensileStrengthMPa: number;
    hardnessMohs: number;
    corrosionResistance: number;
    thermalConductivity: number;
  };
}

export interface MaterialExperimentRecord {
  id: string;
  day: number;
  clanId: string;
  agentId: string;
  agentName: string;
  processKind: MaterialProcessKind;
  inputKeys: [string, string];
  furnaceTempC: number;
  success: boolean;
  resultMaterialKey: string | null;
  resultMaterialName: string | null;
  failureCategory: MaterialCombinationOutcome['failureCategory'];
  reason: string;
  hazardWarning: string | null;
}

export interface SerializedMaterialDiscoveryState {
  discoveredByClan: Record<string, string[]>;
  testedPropertiesByClan: Record<string, string[]>;
  emergentMaterials: RichMaterialSpec[];
  experiments: MaterialExperimentRecord[];
  nextExpSeq: number;
}

type CompactMaterialRow = [
  key: string,
  name: string,
  family: MaterialFamily,
  subfamily: string,
  state: MaterialState,
  eraTier: number,
  densityKgM3: number,
  hardnessMohs: number,
  tensileStrengthMPa: number,
  compressiveStrengthMPa: number,
  ductility: number,
  thermalConductivity: number,
  electricalConductivity: number,
  meltingPointC: number | null,
  ignitionPointC: number | null,
  flammability: number,
  toxicity: number,
  corrosionResistance: number,
  waterResistance: number,
  workability: number,
  tags: string[],
  description: string,
  opticalTransmittance?: number,
  perishabilityDays?: number | null,
  energyDensityMJPerKg?: number
];

function buildVoxelBridgedMaterials(): RichMaterialSpec[] {
  const out: RichMaterialSpec[] = [];
  for (const rawDef of Object.values(MATERIALS)) {
    if (rawDef.id === MaterialId.AIR) continue;
    let family: MaterialFamily = 'geological';
    if (rawDef.category === 'biological') family = 'biological';
    else if (
      rawDef.id === MaterialId.BRONZE_INGOT ||
      rawDef.id === MaterialId.IRON_INGOT ||
      rawDef.id === MaterialId.STEEL_INGOT ||
      rawDef.id === MaterialId.COPPER_WIRE ||
      rawDef.id === MaterialId.ALIEN_ALLOY
    ) {
      family = 'metal_alloy';
    } else if (
      rawDef.id === MaterialId.COMPOSITE_PANEL ||
      rawDef.id === MaterialId.SILICON_WAFER ||
      rawDef.id === MaterialId.ENERGY_CRYSTAL ||
      rawDef.id === MaterialId.QUANTUM_CIRCUITRY ||
      rawDef.id === MaterialId.XENO_ARTIFACT
    ) {
      family = 'advanced';
    } else if (
      rawDef.category === 'constructed' ||
      rawDef.id === MaterialId.FIRED_BRICK ||
      rawDef.id === MaterialId.MORTAR ||
      rawDef.id === MaterialId.GLASS_PANE ||
      rawDef.id === MaterialId.CONCRETE ||
      rawDef.id === MaterialId.LEATHER ||
      rawDef.id === MaterialId.CLOTH ||
      rawDef.id === MaterialId.CORDAGE ||
      rawDef.id === MaterialId.POTTERY_VESSEL ||
      rawDef.id === MaterialId.CHARCOAL ||
      rawDef.id === MaterialId.COKE ||
      rawDef.id === MaterialId.REFINED_FUEL
    ) {
      family = 'manufactured';
    }

    const isMetal = family === 'metal_alloy';
    const isFluid = rawDef.behavior.fluid;
    const isGas = rawDef.id === MaterialId.NATURAL_GAS;
    const state: MaterialState = isGas
      ? 'gas'
      : isFluid
      ? 'liquid'
      : rawDef.id === MaterialId.SAND || rawDef.id === MaterialId.ASH || rawDef.id === MaterialId.SALT
      ? 'powder'
      : rawDef.id === MaterialId.COMPOSITE_PANEL || rawDef.id === MaterialId.CONCRETE
      ? 'composite'
      : 'solid';

    const tensile = isMetal
      ? Math.max(180, rawDef.structuralStrength * 5.2)
      : rawDef.id === MaterialId.COMPOSITE_PANEL
      ? 620
      : rawDef.id === MaterialId.WOOD || rawDef.id === MaterialId.TIMBER_PLANK
      ? 55
      : rawDef.id === MaterialId.CORDAGE || rawDef.id === MaterialId.PLANT_FIBER
      ? 85
      : Math.max(2, rawDef.structuralStrength * 0.45);
    const compressive = isMetal
      ? Math.max(220, rawDef.structuralStrength * 5.5)
      : rawDef.category === 'mineral' || rawDef.id === MaterialId.STONE || rawDef.id === MaterialId.CONCRETE
      ? Math.max(35, rawDef.structuralStrength * 1.6)
      : Math.max(3, rawDef.structuralStrength * 0.8);
    const ductility = isMetal
      ? 0.68
      : rawDef.id === MaterialId.CLOTH || rawDef.id === MaterialId.LEATHER || rawDef.id === MaterialId.CORDAGE || rawDef.id === MaterialId.WOOL
      ? 0.86
      : rawDef.id === MaterialId.CLAY
      ? 0.72
      : rawDef.id === MaterialId.WOOD || rawDef.id === MaterialId.TIMBER_PLANK
      ? 0.44
      : 0.1;
    const elec =
      rawDef.id === MaterialId.COPPER_WIRE
        ? 0.98
        : rawDef.id === MaterialId.GOLD_ORE || rawDef.id === MaterialId.SILVER_ORE
        ? 0.72
        : rawDef.id === MaterialId.QUANTUM_CIRCUITRY
        ? 0.99
        : rawDef.id === MaterialId.SILICON_WAFER
        ? 0.68
        : isMetal
        ? 0.56
        : 0.02;

    let meltingPointC: number | null = null;
    if (rawDef.id === MaterialId.STEEL_INGOT) meltingPointC = 1480;
    else if (rawDef.id === MaterialId.IRON_INGOT || rawDef.id === MaterialId.IRON_ORE) meltingPointC = 1538;
    else if (rawDef.id === MaterialId.BRONZE_INGOT) meltingPointC = 950;
    else if (rawDef.id === MaterialId.COPPER_ORE || rawDef.id === MaterialId.COPPER_WIRE) meltingPointC = 1085;
    else if (rawDef.id === MaterialId.TIN_ORE) meltingPointC = 232;
    else if (rawDef.id === MaterialId.GOLD_ORE) meltingPointC = 1064;
    else if (rawDef.id === MaterialId.SILVER_ORE) meltingPointC = 962;
    else if (rawDef.id === MaterialId.TITANIUM_ORE) meltingPointC = 1668;
    else if (rawDef.id === MaterialId.GLASS_PANE || rawDef.id === MaterialId.SAND || rawDef.id === MaterialId.QUARTZ) meltingPointC = 1420;
    else if (rawDef.id === MaterialId.SILICON_WAFER) meltingPointC = 1414;
    else if (rawDef.id === MaterialId.STONE || rawDef.id === MaterialId.RAW_STONE) meltingPointC = 1220;
    else if (rawDef.id === MaterialId.WATER) meltingPointC = 0;

    const ignitionPointC =
      rawDef.combustibility >= 0.7
        ? rawDef.id === MaterialId.REFINED_FUEL || rawDef.id === MaterialId.NATURAL_GAS
          ? 240
          : rawDef.id === MaterialId.COAL || rawDef.id === MaterialId.COKE
          ? 450
          : 280
        : rawDef.combustibility >= 0.3
        ? 340
        : null;

    const tags: string[] = [rawDef.category];
    if (rawDef.behavior.solid && rawDef.structuralStrength >= 45) tags.push('structural');
    if (rawDef.behavior.edible) tags.push('edible');
    if (rawDef.behavior.drinkable) tags.push('potable');
    if (rawDef.fuel) tags.push('fuel');
    if (elec >= 0.5) tags.push('conductor');
    if (rawDef.id === MaterialId.GLASS_PANE || rawDef.id === MaterialId.QUARTZ) tags.push('optical');
    if (rawDef.id === MaterialId.CLAY || rawDef.id === MaterialId.MORTAR || rawDef.id === MaterialId.CONCRETE) tags.push('binder');
    if (rawDef.id === MaterialId.PLANT_FIBER || rawDef.id === MaterialId.WOOL || rawDef.id === MaterialId.CORDAGE || rawDef.id === MaterialId.CLOTH) tags.push('fiber');
    if (rawDef.id === MaterialId.HERBS) tags.push('medicinal');
    if (rawDef.id === MaterialId.SILICON_WAFER || rawDef.id === MaterialId.QUANTUM_CIRCUITRY) tags.push('semiconductor');
    if (rawDef.id === MaterialId.IRON_ORE || rawDef.id === MaterialId.COPPER_ORE || rawDef.id === MaterialId.TIN_ORE || rawDef.id === MaterialId.TITANIUM_ORE || rawDef.id === MaterialId.SILVER_ORE || rawDef.id === MaterialId.GOLD_ORE) {
      tags.push('ore');
    }

    const eraTier =
      family === 'advanced'
        ? 5
        : rawDef.id === MaterialId.STEEL_INGOT || rawDef.id === MaterialId.CONCRETE || rawDef.id === MaterialId.COKE || rawDef.id === MaterialId.REFINED_FUEL
        ? 3
        : isMetal || rawDef.id === MaterialId.GLASS_PANE || rawDef.id === MaterialId.FIRED_BRICK
        ? 2
        : family === 'manufactured'
        ? 1
        : 0;

    out.push({
      key: `voxel:${rawDef.key}`,
      name: rawDef.name,
      family,
      subfamily: rawDef.category,
      state,
      voxelMaterialId: rawDef.id,
      eraTier,
      densityKgM3: rawDef.density,
      hardnessMohs: rawDef.hardness,
      tensileStrengthMPa: Number(tensile.toFixed(1)),
      compressiveStrengthMPa: Number(compressive.toFixed(1)),
      ductility,
      thermalConductivity: rawDef.thermalConductivity,
      electricalConductivity: elec,
      meltingPointC,
      ignitionPointC,
      flammability: rawDef.combustibility,
      toxicity: rawDef.id === MaterialId.CRUDE_OIL || rawDef.id === MaterialId.REFINED_FUEL ? 0.42 : 0.02,
      corrosionResistance: Number(Math.max(0.15, Math.min(0.98, 1 - rawDef.waterPermeability * 0.6)).toFixed(2)),
      waterResistance: Number(Math.max(0, Math.min(1, 1 - rawDef.waterPermeability)).toFixed(2)),
      acousticInsulation: Number(Math.min(0.95, 0.25 + (rawDef.density / 4000) * 0.5).toFixed(2)),
      opticalTransmittance: rawDef.id === MaterialId.GLASS_PANE ? 0.91 : rawDef.id === MaterialId.WATER ? 0.86 : rawDef.id === MaterialId.QUARTZ ? 0.65 : 0,
      perishabilityDays: rawDef.behavior.edible ? 45 : null,
      workability: Number(Math.max(0.12, Math.min(0.98, (1 - rawDef.hardness / 12) * 0.7 + ductility * 0.35)).toFixed(2)),
      energyDensityMJPerKg: rawDef.fuel ? Number((rawDef.fuel.energyMJ / Math.max(0.2, rawDef.unitMassKg)).toFixed(1)) : 0,
      tags,
      description: rawDef.description,
    });
  }
  return out;
}

/**
 * 180+ additional real geological, biological, metal/alloy, manufactured/chemical, and advanced materials.
 * Combined with the 78 non-AIR voxel materials = 258+ total property-defined materials!
 */
const EXTENDED_MATERIAL_ROWS: CompactMaterialRow[] = [
  // === GEOLOGICAL ROCKS, MINERALS, ORES & SOILS (46) ===
  ['geo:granite', 'Granite', 'geological', 'igneous_rock', 'solid', 0, 2700, 6.8, 14, 175, 0.05, 2.9, 0.01, 1260, null, 0, 0, 0.94, 0.96, 0.36, ['structural', 'masonry'], 'Coarse-grained intrusive igneous rock with high compressive endurance.'],
  ['geo:basalt', 'Basalt', 'geological', 'igneous_rock', 'solid', 0, 2950, 6.5, 18, 210, 0.05, 1.8, 0.01, 1200, null, 0, 0, 0.95, 0.97, 0.34, ['structural', 'roadbed'], 'Dense dark volcanic rock prized for paving and crushing resistance.'],
  ['geo:limestone', 'Limestone', 'geological', 'sedimentary_rock', 'solid', 0, 2450, 3.5, 9, 95, 0.08, 1.4, 0.01, 825, null, 0, 0, 0.74, 0.82, 0.72, ['structural', 'flux', 'binder_precursor'], 'Calcium-carbonate rock easily dressed or calcined into quicklime and flux.'],
  ['geo:marble', 'Marble', 'geological', 'metamorphic_rock', 'solid', 1, 2710, 3.8, 12, 115, 0.07, 2.6, 0.01, 825, null, 0, 0, 0.84, 0.92, 0.68, ['structural', 'ornamental'], 'Recrystallized metamorphic limestone valued for architecture and sculpture.'],
  ['geo:sandstone', 'Sandstone', 'geological', 'sedimentary_rock', 'solid', 0, 2280, 5.2, 8, 78, 0.06, 1.9, 0.01, 1450, null, 0, 0, 0.78, 0.72, 0.66, ['structural', 'abrasive'], 'Cemented quartz sand useful for building blocks and whetstones.'],
  ['geo:slate', 'Roofing Slate', 'geological', 'metamorphic_rock', 'solid', 0, 2750, 4.0, 22, 130, 0.08, 2.1, 0.01, 1150, null, 0, 0, 0.95, 0.98, 0.74, ['structural', 'waterproof'], 'Fine-grained foliated rock that cleaves into waterproof roofing sheets.'],
  ['geo:shale', 'Oil Shale', 'geological', 'sedimentary_rock', 'solid', 1, 2180, 2.8, 5, 45, 0.08, 1.2, 0.01, 1050, 480, 0.28, 0.08, 0.65, 0.75, 0.78, ['fuel_precursor'], 'Kerogen-bearing layered mudstone capable of yielding shale oil when retorted.', 0, null, 8.5],
  ['geo:obsidian', 'Volcanic Obsidian', 'geological', 'volcanic_glass', 'solid', 0, 2400, 5.8, 28, 160, 0.02, 1.3, 0.01, 1000, null, 0, 0, 0.98, 0.99, 0.42, ['cutting_edge', 'optical'], 'Naturally quenched volcanic glass that fractures into surgical-sharp blades.'],
  ['geo:flint', 'Chert Flint', 'geological', 'silicate', 'solid', 0, 2600, 7.0, 16, 185, 0.03, 2.4, 0.01, 1650, null, 0, 0, 0.97, 0.98, 0.56, ['cutting_edge', 'spark'], 'Microcrystalline quartz nodules essential for knapped tools and fire strikers.'],
  ['geo:pumice', 'Volcanic Pumice', 'geological', 'volcanic_rock', 'solid', 0, 720, 5.5, 4, 18, 0.04, 0.22, 0.01, 1180, null, 0, 0, 0.92, 0.4, 0.76, ['abrasive', 'insulator', 'pozzolan'], 'Vesicular lightweight volcanic stone ideal for insulation and pozzolanic concrete.'],
  ['geo:gypsum', 'Gypsum', 'geological', 'evaporite', 'solid', 0, 2320, 2.0, 4, 24, 0.12, 0.5, 0.01, 1450, null, 0, 0, 0.55, 0.5, 0.88, ['binder_precursor', 'soil_amendment'], 'Soft sulfate mineral calcined into plaster of Paris and drywall.'],
  ['geo:chalk', 'Chalk', 'geological', 'sedimentary_rock', 'solid', 0, 1950, 1.5, 3, 18, 0.1, 0.85, 0.01, 825, null, 0, 0, 0.48, 0.42, 0.92, ['pigment', 'marking', 'flux'], 'Soft porous calcium carbonate used for marking, lime, and soil pH balancing.'],
  ['geo:kaolin_clay', 'Kaolin White Clay', 'geological', 'clay_mineral', 'solid', 1, 2150, 2.2, 5, 32, 0.68, 0.95, 0.01, 1750, null, 0, 0, 0.92, 0.88, 0.9, ['ceramic_precursor', 'refractory'], 'High-purity aluminum silicate clay required for porcelain and firebrick.'],
  ['geo:bentonite_clay', 'Bentonite Clay', 'geological', 'clay_mineral', 'powder', 1, 1850, 1.8, 3, 22, 0.76, 0.75, 0.01, 1400, null, 0, 0, 0.86, 0.96, 0.88, ['sealant', 'foundry_binder'], 'Swelling volcanic clay that seals pond liners and binds metal-casting molds.'],
  ['geo:ochre', 'Red Iron Ochre', 'geological', 'oxide_pigment', 'powder', 0, 3200, 3.2, 2, 20, 0.1, 1.2, 0.02, 1500, null, 0, 0.02, 0.92, 0.8, 0.86, ['pigment', 'polishing'], 'Hematite-rich mineral earth prized for durable pigments and hide tanning.'],
  ['geo:feldspar', 'Potash Feldspar', 'geological', 'silicate', 'solid', 1, 2560, 6.2, 12, 120, 0.05, 2.2, 0.01, 1200, null, 0, 0, 0.94, 0.96, 0.44, ['flux', 'ceramic_precursor', 'glass_precursor'], 'Alkali aluminosilicate flux that lowers ceramic vitrification and glass melting points.'],
  ['geo:mica', 'Muscovite Mica', 'geological', 'silicate', 'solid', 1, 2820, 2.6, 45, 90, 0.25, 0.45, 0.01, 1250, null, 0, 0, 0.96, 0.97, 0.74, ['insulator', 'refractory', 'optical'], 'Heat-resistant translucent mineral sheets used for furnace windows and electrical insulation.', 0.68],
  ['geo:talc', 'Soapstone Talc', 'geological', 'silicate', 'solid', 0, 2750, 1.2, 8, 34, 0.24, 2.8, 0.01, 1500, null, 0, 0.04, 0.96, 0.95, 0.95, ['carving', 'lubricant', 'refractory'], 'Ultra-soft heat-retaining mineral easily carved into casting molds and griddles.'],
  ['geo:graphite', 'Crystalline Graphite', 'geological', 'carbon', 'solid', 1, 2230, 1.5, 22, 65, 0.14, 140, 0.78, 3650, 720, 0.12, 0.02, 0.97, 0.94, 0.84, ['conductor', 'lubricant', 'refractory', 'electrode'], 'Layered carbon mineral offering dry lubrication, crucibles, and electrical electrodes.'],
  ['geo:sulfur', 'Brimstone Sulfur', 'geological', 'native_element', 'solid', 1, 2070, 2.0, 4, 18, 0.06, 0.27, 0.01, 115, 232, 0.78, 0.24, 0.86, 0.92, 0.76, ['chemical', 'vulcanizer', 'fungicide'], 'Yellow volcanic element critical for rubber vulcanization, acids, and crop protection.'],
  ['geo:saltpeter', 'Potassium Nitrate (Saltpeter)', 'geological', 'nitrate', 'powder', 2, 2110, 2.0, 2, 16, 0.05, 0.5, 0.02, 334, null, 0.42, 0.16, 0.45, 0.2, 0.82, ['oxidizer', 'fertilizer', 'preservative'], 'Nitrate mineral salt used in fertilizers, food curing, and energetic chemistry.'],
  ['geo:borax', 'Borax Mineral', 'geological', 'borate', 'powder', 2, 1730, 2.2, 2, 18, 0.08, 0.45, 0.02, 743, null, 0, 0.12, 0.65, 0.35, 0.86, ['flux', 'glass_precursor', 'cleaner'], 'Hydrous sodium borate essential for forge welding flux and borosilicate glass.'],
  ['geo:dolomite', 'Dolomite Rock', 'geological', 'carbonate', 'solid', 1, 2850, 3.8, 10, 115, 0.06, 2.1, 0.01, 1300, null, 0, 0, 0.84, 0.88, 0.62, ['refractory', 'flux', 'structural'], 'Magnesium-calcium carbonate rock used for furnace linings and slag conditioning.'],
  ['geo:bauxite', 'Bauxite Ore', 'geological', 'ore', 'solid', 3, 2450, 3.2, 8, 55, 0.08, 1.3, 0.02, 2050, null, 0, 0.02, 0.88, 0.84, 0.62, ['ore', 'aluminum_source'], 'Primary aluminum hydroxide ore requiring electrochemical reduction.'],
  ['geo:galena', 'Galena Lead Ore', 'geological', 'ore', 'solid', 1, 7500, 2.6, 12, 42, 0.28, 2.4, 0.35, 1114, null, 0, 0.58, 0.88, 0.95, 0.76, ['ore', 'lead_source'], 'Dense lead sulfide ore smelted easily at low hearth temperatures; toxic dust hazard.'],
  ['geo:sphalerite', 'Sphalerite Zinc Ore', 'geological', 'ore', 'solid', 2, 4050, 3.8, 14, 72, 0.12, 16, 0.18, 1185, null, 0, 0.16, 0.85, 0.92, 0.58, ['ore', 'zinc_source'], 'Zinc sulfide mineral used to brass-alloy copper and galvanize steel.'],
  ['geo:chromite', 'Chromite Ore', 'geological', 'ore', 'solid', 3, 4600, 5.5, 22, 145, 0.06, 2.5, 0.12, 1900, null, 0, 0.32, 0.96, 0.97, 0.42, ['ore', 'chromium_source', 'refractory'], 'Chromium-iron oxide required for corrosion-proof stainless steels.'],
  ['geo:nickel_ore', 'Pentlandite Nickel Ore', 'geological', 'ore', 'solid', 3, 4800, 4.2, 24, 130, 0.15, 8.2, 0.28, 1455, null, 0, 0.22, 0.94, 0.95, 0.5, ['ore', 'nickel_source'], 'Sulfide ore yielding tough nickel for superalloys and batteries.'],
  ['geo:manganese_ore', 'Pyrolusite Manganese Ore', 'geological', 'ore', 'solid', 3, 4900, 5.2, 18, 120, 0.08, 4.1, 0.22, 1246, null, 0, 0.18, 0.9, 0.93, 0.48, ['ore', 'steel_deoxidizer'], 'Essential deoxidizer and hardener for industrial steel production and dry cells.'],
  ['geo:tungsten_ore', 'Wolframite Tungsten Ore', 'geological', 'ore', 'solid', 4, 7300, 5.5, 28, 175, 0.06, 12, 0.3, 3422, null, 0, 0.14, 0.96, 0.97, 0.32, ['ore', 'tungsten_source'], 'Ultra-dense ore providing the highest-melting metal for filaments and carbide tools.'],
  ['geo:lithium_brine', 'Lithium Evaporite Salt', 'geological', 'evaporite', 'powder', 4, 1480, 2.0, 2, 14, 0.08, 0.65, 0.18, 723, null, 0.18, 0.26, 0.48, 0.2, 0.72, ['ore', 'battery_precursor'], 'Alkali evaporite salt refined for lightweight high-density energy storage.'],
  ['geo:cobalt_ore', 'Cobaltite Ore', 'geological', 'ore', 'solid', 4, 6200, 5.5, 24, 150, 0.1, 14, 0.32, 1495, null, 0, 0.34, 0.93, 0.95, 0.42, ['ore', 'battery_precursor', 'pigment'], 'Source of cobalt for high-temp turbine superalloys, cathodes, and blue glass.'],
  ['geo:rare_earth_ore', 'Monazite Rare-Earth Ore', 'geological', 'ore', 'solid', 5, 5150, 5.2, 20, 140, 0.06, 2.2, 0.08, 2050, null, 0, 0.3, 0.94, 0.96, 0.36, ['ore', 'magnet_precursor', 'optical'], 'Lanthanide phosphate ore vital for neodymium magnets and precision optics.'],
  ['geo:uraninite', 'Pitchblende Uranium Ore', 'geological', 'ore', 'solid', 5, 8800, 5.8, 24, 160, 0.05, 5.8, 0.16, 2865, null, 0, 0.88, 0.92, 0.95, 0.28, ['ore', 'nuclear_fuel', 'hazardous'], 'Radioactive uranium oxide ore carrying extreme energy density and radiation hazards.', 0, null, 500000],
  ['geo:peat', 'Fibrous Peat', 'geological', 'organic_sediment', 'solid', 0, 520, 0.8, 2, 8, 0.35, 0.12, 0.01, null, 250, 0.72, 0, 0.55, 0.32, 0.9, ['fuel', 'soil_amendment'], 'Compressed bog vegetation dried into low-grade fuel and moisture-retaining mulch.', 0, null, 14.5],
  ['geo:anthracite', 'Anthracite Coal', 'geological', 'mineral_fuel', 'solid', 2, 1550, 3.6, 8, 52, 0.05, 0.35, 0.08, null, 520, 0.94, 0.04, 0.88, 0.9, 0.58, ['fuel', 'smelting_fuel'], 'Metamorphosed high-carbon coal burning hot and nearly smokeless.', 0, null, 32.5],
  ['geo:bitumen', 'Natural Bitumen Asphalt', 'geological', 'hydrocarbon', 'solid', 1, 1040, 1.4, 3, 14, 0.62, 0.17, 0.01, 110, 310, 0.68, 0.18, 0.94, 0.99, 0.8, ['waterproof', 'sealant', 'roadbed'], 'Viscous natural pitch used to waterproof boat hulls, roofs, and roads.', 0, null, 40.0],
  ['geo:phosphate_rock', 'Phosphate Rock', 'geological', 'sedimentary_rock', 'solid', 2, 2850, 4.5, 8, 70, 0.06, 1.2, 0.01, 1600, null, 0, 0.04, 0.84, 0.86, 0.62, ['fertilizer'], 'Apatite-rich mineral ground to multiply agricultural crop yields.'],
  ['geo:potash', 'Sylvinite Potash', 'geological', 'evaporite', 'powder', 1, 1980, 2.0, 2, 15, 0.08, 0.6, 0.02, 770, null, 0, 0.02, 0.5, 0.22, 0.88, ['fertilizer', 'glass_precursor', 'soap_precursor'], 'Potassium salt powering fertilizer, soapmaking, and crystal glassmaking.'],
  ['geo:silica_flour', 'High-Purity Silica Quartzite', 'geological', 'silicate', 'powder', 2, 2640, 7.0, 12, 140, 0.03, 5.5, 0.01, 1713, null, 0, 0.12, 0.98, 0.96, 0.52, ['glass_precursor', 'silicon_source', 'refractory'], 'Refined crystalline SiO2 feedstock for optical glass and silicon reduction.'],
  ['geo:corundum', 'Corundum Emery', 'geological', 'oxide', 'solid', 2, 4000, 9.0, 32, 300, 0.03, 30, 0.01, 2072, null, 0, 0, 0.99, 0.99, 0.22, ['abrasive', 'refractory'], 'Extremely hard aluminum oxide mineral used to grind hardened steel and precision lenses.'],
  ['geo:diamond_grit', 'Industrial Diamond', 'geological', 'carbon', 'solid', 4, 3510, 10.0, 90, 850, 0.02, 1200, 0.01, 3550, 850, 0.05, 0, 1.0, 1.0, 0.12, ['abrasive', 'cutting_edge', 'thermal_spreader'], 'Ultra-hard tetrahedral carbon enabling precision machining and deep drilling.'],
  ['geo:calcite', 'Optical Calcite', 'geological', 'carbonate', 'solid', 1, 2710, 3.0, 8, 65, 0.08, 3.4, 0.01, 825, null, 0, 0, 0.78, 0.86, 0.7, ['optical', 'flux'], 'Birefringent crystalline calcium carbonate useful for navigation prisms and pure lime.', 0.88],
  ['geo:zeolite', 'Volcanic Zeolite', 'geological', 'aluminosilicate', 'powder', 3, 2100, 3.5, 6, 40, 0.06, 0.35, 0.02, 1300, null, 0, 0.02, 0.94, 0.75, 0.74, ['filter', 'catalyst', 'water_purifier'], 'Microporous mineral sieve that filters potable water and catalyzes chemical refining.'],
  ['geo:fluorspar', 'Fluorite Fluorspar', 'geological', 'halide', 'solid', 2, 3180, 4.0, 10, 80, 0.07, 9.5, 0.01, 1418, null, 0, 0.14, 0.86, 0.92, 0.64, ['flux', 'optical'], 'Metallurgical slag-thinning flux and low-dispersion lens mineral.', 0.84],
  ['geo:amber', 'Fossilized Amber', 'geological', 'organic_resin', 'solid', 0, 1080, 2.3, 18, 60, 0.14, 0.2, 0.01, 290, 340, 0.62, 0, 0.92, 0.98, 0.86, ['insulator', 'ornamental', 'electrostatic'], 'Ancient polymerized tree resin demonstrating static charge and natural varnish.', 0.74],

  // === BIOLOGICAL TIMBERS, FIBERS, HIDES, RESINS, FOODS & HERBS (46) ===
  ['bio:oak_timber', 'Seasoned Oak Timber', 'biological', 'hardwood', 'solid', 0, 760, 3.6, 85, 58, 0.42, 0.16, 0.01, null, 285, 0.78, 0, 0.74, 0.72, 0.74, ['structural', 'shipbuilding', 'fuel'], 'Dense tannin-rich hardwood ideal for load-bearing beams, hulls, and barrels.', 0, null, 18.2],
  ['bio:pine_timber', 'Softwood Pine', 'biological', 'softwood', 'solid', 0, 520, 2.2, 62, 42, 0.52, 0.12, 0.01, null, 260, 0.88, 0, 0.58, 0.55, 0.9, ['structural', 'resin_source', 'fuel'], 'Fast-growing straight-grained softwood easy to saw for framing and masts.', 0, null, 19.4],
  ['bio:cedar_timber', 'Aromatic Cedar', 'biological', 'softwood', 'solid', 0, 440, 2.4, 54, 38, 0.48, 0.1, 0.01, null, 270, 0.82, 0, 0.9, 0.86, 0.88, ['structural', 'rot_resistant', 'shingles'], 'Naturally oil-infused timber resisting rot, moisture, and boring insects.', 0, null, 19.0],
  ['bio:bamboo', 'Structural Bamboo', 'biological', 'grass_culm', 'solid', 0, 680, 3.8, 165, 68, 0.68, 0.18, 0.01, null, 290, 0.76, 0, 0.76, 0.78, 0.86, ['structural', 'scaffolding', 'piping'], 'Hollow segmented culm with extraordinary strength-to-weight ratio and flexibility.'],
  ['bio:ash_wood', 'Flex Ash Hardwood', 'biological', 'hardwood', 'solid', 0, 690, 3.5, 92, 54, 0.64, 0.15, 0.01, null, 285, 0.8, 0, 0.68, 0.66, 0.78, ['tool_handle', 'bows', 'wheels'], 'Shock-absorbing elastic hardwood favored for axe hafts, oars, and cart spokes.'],
  ['bio:cork_bark', 'Cork Bark', 'biological', 'bark', 'solid', 0, 240, 0.8, 2, 5, 0.72, 0.04, 0.01, null, 310, 0.46, 0, 0.95, 0.97, 0.92, ['insulator', 'buoyant', 'sealant'], 'Impermeable cellular bark used for bottle stoppers, floats, and thermal insulation.'],
  ['bio:willow_wicker', 'Willow Osier', 'biological', 'flexible_shoot', 'solid', 0, 460, 1.8, 42, 26, 0.86, 0.12, 0.01, null, 275, 0.84, 0, 0.62, 0.64, 0.94, ['fiber', 'basketry', 'medicinal'], 'Supple riverbank shoots woven into baskets and fish traps; bark contains salicin.'],
  ['bio:flax_fiber', 'Retted Flax Fiber', 'biological', 'bast_fiber', 'solid', 0, 1480, 1.5, 340, 30, 0.82, 0.05, 0.01, null, 260, 0.82, 0, 0.78, 0.66, 0.86, ['fiber', 'textile_precursor'], 'Long cool-climate stem fibers spun into breathable, high-tensile linen.'],
  ['bio:hemp_fiber', 'Hemp Bast Fiber', 'biological', 'bast_fiber', 'solid', 0, 1460, 1.8, 420, 35, 0.8, 0.05, 0.01, null, 270, 0.8, 0, 0.84, 0.74, 0.84, ['fiber', 'cordage_precursor', 'sailcloth'], 'Rot-resistant marine-grade bast fiber ideal for ropes, sails, and heavy canvas.'],
  ['bio:cotton_boll', 'Raw Cotton Fiber', 'biological', 'seed_fiber', 'solid', 0, 1520, 1.0, 280, 20, 0.9, 0.04, 0.01, null, 250, 0.9, 0, 0.68, 0.45, 0.92, ['fiber', 'textile_precursor'], 'Soft cellulose seed fibers spun into comfortable lightweight fabrics and bandages.'],
  ['bio:raw_silk', 'Reeled Silk Filament', 'biological', 'protein_fiber', 'solid', 1, 1340, 1.6, 540, 40, 0.88, 0.04, 0.01, null, 310, 0.62, 0, 0.84, 0.68, 0.82, ['fiber', 'luxury_textile', 'suture'], 'Continuous protein filament with remarkable tensile strength and sheen.'],
  ['bio:sinew', 'Dried Animal Sinew', 'biological', 'tendon', 'solid', 0, 1180, 2.0, 110, 22, 0.78, 0.22, 0.01, null, 300, 0.45, 0, 0.64, 0.56, 0.78, ['binding', 'bowstring', 'suture'], 'Shrink-tightening biological cordage used to haft stone blades and reinforce bows.'],
  ['bio:bone', 'Dense Animal Bone', 'biological', 'biomineral', 'solid', 0, 1900, 4.2, 115, 165, 0.16, 0.4, 0.01, null, 420, 0.18, 0, 0.82, 0.88, 0.76, ['tool_material', 'needle', 'fertilizer'], 'Lightweight hydroxyapatite-collagen composite carved into needles, awls, and combs.'],
  ['bio:antler', 'Shed Antler', 'biological', 'biomineral', 'solid', 0, 1850, 4.5, 135, 145, 0.24, 0.36, 0.01, null, 410, 0.18, 0, 0.85, 0.9, 0.78, ['tool_material', 'knapping_hammer'], 'Tough impact-absorbing horn material ideal for pressure-flaking flint tools.'],
  ['bio:beeswax', 'Refined Beeswax', 'biological', 'wax', 'solid', 0, 960, 0.6, 2, 6, 0.78, 0.25, 0.01, 63, 240, 0.68, 0, 0.96, 0.99, 0.96, ['waterproof', 'casting_wax', 'lighting'], 'Moldable natural ester wax used for lost-wax metal casting, candles, and waterproofing.'],
  ['bio:pine_resin', 'Pine Pitch Resin', 'biological', 'resin', 'solid', 0, 1070, 1.5, 12, 28, 0.36, 0.18, 0.01, 88, 250, 0.86, 0.04, 0.92, 0.98, 0.84, ['adhesive', 'waterproof', 'varnish'], 'Sticky conifer exudate heated into waterproof adhesives, caulking, and torches.'],
  ['bio:birch_tar', 'Distilled Birch Tar', 'biological', 'pyrolytic_resin', 'liquid', 0, 1120, 0.5, 4, 8, 0.85, 0.16, 0.01, 45, 220, 0.78, 0.08, 0.94, 0.99, 0.88, ['adhesive', 'antiseptic', 'waterproof'], 'Ancient dry-distilled bark adhesive used to bond blades and seal leather boots.'],
  ['bio:natural_latex', 'Natural Rubber Latex', 'biological', 'elastomer', 'liquid', 2, 940, 1.0, 22, 18, 0.98, 0.14, 0.01, 120, 290, 0.72, 0.02, 0.76, 0.96, 0.86, ['elastomer', 'waterproof', 'insulator'], 'Elastic sap polymerized into gaskets, waterproof coatings, and tires when vulcanized.'],
  ['bio:oak_tannin', 'Oak Bark Tannin Extract', 'biological', 'biochemical', 'liquid', 0, 1080, 0, 0, 0, 0.9, 0.52, 0.05, 0, null, 0.08, 0.06, 0.82, 0.6, 0.9, ['tanning_agent', 'ink_precursor'], 'Polyphenol liquor that cross-links raw hide proteins into rot-proof leather.'],
  ['bio:tallow', 'Rendered Tallow Fat', 'biological', 'lipid', 'solid', 0, 920, 0.4, 1, 3, 0.82, 0.18, 0.01, 42, 260, 0.74, 0, 0.72, 0.92, 0.94, ['lubricant', 'soap_precursor', 'lighting'], 'Rendered animal fat supplying axle grease, lamps, and saponified soap.', 0, 180, 38.0],
  ['bio:linseed_oil', 'Pressed Linseed Oil', 'biological', 'drying_oil', 'liquid', 1, 930, 0, 0, 0, 0.95, 0.17, 0.01, -18, 340, 0.72, 0.02, 0.86, 0.96, 0.92, ['varnish', 'binder', 'wood_sealant'], 'Polymerizing flaxseed oil that cures into water-repellent timber finishes and oil paints.', 0, 365, 39.0],
  ['bio:olive_oil', 'Cold-Pressed Plant Oil', 'biological', 'lipid', 'liquid', 0, 915, 0, 0, 0, 0.95, 0.17, 0.01, -6, 360, 0.64, 0, 0.82, 0.94, 0.94, ['edible', 'lighting', 'lubricant'], 'Calorie-rich pressed culinary oil doubling as clean lamp fuel and salve base.', 0, 270, 39.5],
  ['bio:shellac', 'Refined Shellac', 'biological', 'natural_polymer', 'solid', 1, 1150, 2.2, 24, 52, 0.28, 0.2, 0.01, 80, 310, 0.66, 0, 0.88, 0.92, 0.86, ['insulator', 'varnish', 'molding'], 'Thermoplastic bio-resin serving as wood polish and early electrical insulation.'],
  ['bio:starch_paste', 'Root Starch Paste', 'biological', 'polysaccharide', 'liquid', 0, 1160, 0, 0, 0, 0.88, 0.45, 0.02, 0, null, 0.1, 0, 0.45, 0.25, 0.94, ['adhesive', 'paper_sizing'], 'Extracted plant starch used to size paper, stiffen cloth, and glue joinery.', 0, 14],
  ['bio:hide_glue', 'Collagen Hide Glue', 'biological', 'protein_adhesive', 'solid', 0, 1270, 2.0, 38, 60, 0.34, 0.24, 0.01, 65, 340, 0.25, 0, 0.52, 0.3, 0.9, ['adhesive', 'woodworking'], 'Reversible high-strength warm glue prized for musical instruments and laminated bows.'],
  ['bio:reed_thatch', 'Bundled River Reeds', 'biological', 'stem', 'solid', 0, 260, 1.0, 28, 12, 0.72, 0.06, 0.01, null, 245, 0.9, 0, 0.62, 0.78, 0.92, ['roofing', 'insulator', 'paper_precursor'], 'Lightweight water-shedding marsh stems used for thatch roofs and papyrus sheets.'],
  ['bio:indigo_dye', 'Fermented Indigo Dye', 'biological', 'pigment', 'powder', 1, 1350, 1.5, 4, 15, 0.1, 0.2, 0.01, 390, null, 0.2, 0.04, 0.88, 0.85, 0.88, ['pigment', 'dye'], 'Colorfast deep-blue botanical vat dye resistant to sunlight and washing.'],
  ['bio:madder_dye', 'Madder Root Red Dye', 'biological', 'pigment', 'powder', 1, 1300, 1.4, 3, 12, 0.1, 0.2, 0.01, 290, null, 0.24, 0.02, 0.82, 0.78, 0.88, ['pigment', 'dye'], 'Rich crimson textile pigment extracted from cultivated Rubia roots.'],
  ['bio:willow_salicin', 'Willow Bark Extract', 'biological', 'medicinal', 'liquid', 0, 1020, 0, 0, 0, 0.9, 0.56, 0.04, 0, null, 0.05, 0.06, 0.75, 0.5, 0.9, ['medicinal', 'analgesic'], 'Natural salicylate infusion reducing fever, inflammation, and injury pain.', 0, 90],
  ['bio:penicillium_culture', 'Antibiotic Mold Culture', 'biological', 'medicinal', 'liquid', 4, 1030, 0, 0, 0, 0.9, 0.58, 0.04, 0, null, 0, 0.04, 0.6, 0.4, 0.74, ['medicinal', 'antibiotic'], 'Cultured fungal filtrate dramatically lowering infection and childbirth mortality.', 0, 21],
  ['bio:wild_honey', 'Raw Blossom Honey', 'biological', 'food_medicinal', 'liquid', 0, 1420, 0, 0, 0, 0.92, 0.5, 0.02, 0, null, 0.08, 0, 0.96, 0.55, 0.96, ['edible', 'medicinal', 'preservative'], 'Antimicrobial energy-dense sweetener that never spoils and protects wounds.', 0, null, 12.8],
  ['bio:wheat_flour', 'Stone-Milled Grain Flour', 'biological', 'food', 'powder', 1, 590, 0.5, 1, 4, 0.4, 0.14, 0.01, null, 380, 0.42, 0, 0.58, 0.2, 0.95, ['edible', 'staple'], 'Ground cereal meal baked into dense shelf-stable bread and travel rations.', 0, 210, 15.2],
  ['bio:dried_jerky', 'Smoked & Salted Meat', 'biological', 'food', 'solid', 1, 980, 1.2, 12, 16, 0.48, 0.26, 0.01, null, 340, 0.24, 0, 0.78, 0.62, 0.88, ['edible', 'preserved_protein'], 'Dehydrated salted meat carrying expedition protein through winter.', 0, 360, 17.0],
  ['bio:aged_cheese', 'Cured Hard Cheese', 'biological', 'food', 'solid', 1, 1080, 1.1, 4, 12, 0.42, 0.34, 0.01, 55, null, 0.14, 0, 0.72, 0.65, 0.92, ['edible', 'preserved_protein'], 'Fermented dairy concentrate rich in protein, fats, and calcium.', 0, 280, 16.5],
  ['bio:fermented_yeast', 'Active Brewing Yeast', 'biological', 'microbe', 'powder', 1, 950, 0.4, 1, 2, 0.5, 0.25, 0.01, null, null, 0.1, 0, 0.55, 0.3, 0.9, ['fermentation', 'edible'], 'Living fungal culture leavening bread and purifying drinks through fermentation.', 0, 60],
  ['bio:vinegar', 'Fermented Vinegar', 'biological', 'organic_acid', 'liquid', 1, 1010, 0, 0, 0, 0.95, 0.58, 0.12, -2, null, 0, 0.02, 0.8, 0.4, 0.94, ['preservative', 'chemical', 'edible'], 'Dilute acetic acid preserving vegetables, descaling minerals, and cleaning wounds.', 0, 720],
  ['bio:ethanol', 'Distilled Grain Ethanol', 'biological', 'biofuel_solvent', 'liquid', 2, 789, 0, 0, 0, 0.95, 0.17, 0.01, -114, 363, 0.95, 0.16, 0.84, 0.35, 0.92, ['fuel', 'solvent', 'antiseptic'], 'Clean-burning distilled alcohol serving as surgical antiseptic, solvent, and engine fuel.', 0.96, null, 29.7],
  ['bio:compost_humus', 'Mature Compost Humus', 'biological', 'soil_amendment', 'powder', 0, 640, 0.6, 1, 6, 0.5, 0.22, 0.02, null, 310, 0.2, 0, 0.62, 0.4, 0.94, ['fertilizer', 'soil_amendment'], 'Microbially stabilized organic matter that supercharges farm fertility.'],
  ['bio:seaweed_kelp', 'Dried Kelp Biomass', 'biological', 'marine_flora', 'solid', 0, 480, 0.9, 14, 10, 0.7, 0.22, 0.03, null, 290, 0.35, 0, 0.7, 0.55, 0.88, ['edible', 'fertilizer', 'iodine_source'], 'Coastal macroalgae rich in trace minerals, potash, and alginates.', 0, 180],
  ['bio:sponge_felt', 'Fulled Wool Felt', 'biological', 'textile', 'solid', 1, 360, 0.8, 18, 12, 0.86, 0.04, 0.01, null, 320, 0.42, 0, 0.82, 0.76, 0.92, ['insulator', 'padding', 'gasket'], 'Matted wool textile providing warm yurt walls, hats, and oil-retaining machine seals.'],
  ['bio:parchment', 'Scraped Vellum Parchment', 'biological', 'writing_media', 'solid', 1, 920, 1.5, 65, 25, 0.82, 0.12, 0.01, null, 265, 0.72, 0, 0.84, 0.68, 0.88, ['archive_media', 'durable'], 'Prepared animal skin writing sheet enduring centuries in institutional libraries.'],
  ['bio:horsehair', 'Braided Tail Hair', 'biological', 'fiber', 'solid', 0, 1300, 1.5, 190, 22, 0.84, 0.06, 0.01, null, 300, 0.5, 0, 0.85, 0.78, 0.86, ['fiber', 'plaster_binder', 'sieve'], 'Elastic keratin strands reinforcing lime plaster and fine sieves.'],
  ['bio:turpentine', 'Distilled Gum Turpentine', 'biological', 'solvent', 'liquid', 2, 860, 0, 0, 0, 0.95, 0.14, 0.01, -55, 253, 0.92, 0.28, 0.85, 0.96, 0.9, ['solvent', 'paint_thinner', 'medicinal'], 'Volatile terpene oil distilled from pine resin for paints and varnishes.', 0.9, null, 44.0],
  ['bio:peat_moss', 'Sphagnum Dressing Moss', 'biological', 'bryophyte', 'solid', 0, 180, 0.5, 4, 3, 0.88, 0.05, 0.01, null, 240, 0.65, 0, 0.78, 0.25, 0.94, ['medicinal', 'absorbent', 'insulator'], 'Sterile mildly acidic moss absorbing 20x its mass for bandages and cold-packing.'],
  ['bio:charred_timber', 'Shou Sugi Ban Charred Wood', 'biological', 'treated_wood', 'solid', 1, 680, 3.4, 72, 54, 0.36, 0.12, 0.01, null, 380, 0.32, 0, 0.92, 0.9, 0.76, ['structural', 'fire_resistant', 'rot_resistant'], 'Surface-carbonized timber with dramatically improved fire, moisture, and pest resistance.'],
  ['bio:algae_oil', 'Cultivated Microalgae Lipid', 'biological', 'biofuel', 'liquid', 5, 910, 0, 0, 0, 0.95, 0.16, 0.01, -12, 310, 0.74, 0.02, 0.86, 0.95, 0.86, ['fuel', 'renewable'], 'High-yield photobioreactor oil convertible into renewable aviation and diesel fuel.', 0.6, 180, 41.0],

  // === METALS & ALLOYS (42) ===
  ['metal:copper', 'Refined Metallic Copper', 'metal_alloy', 'nonferrous', 'solid', 1, 8960, 3.0, 220, 240, 0.88, 401, 0.97, 1085, null, 0, 0.02, 0.88, 0.98, 0.88, ['conductor', 'alloy_base', 'plumbing'], 'Malleable red metal with top-tier thermal and electrical conductivity.'],
  ['metal:tin', 'Refined Tin', 'metal_alloy', 'nonferrous', 'solid', 1, 7310, 1.8, 35, 55, 0.82, 67, 0.54, 232, null, 0, 0.02, 0.92, 0.98, 0.94, ['alloy_base', 'solder', 'food_safe_lining'], 'Low-melting corrosion-proof metal that hardens copper into bronze and coats food tins.'],
  ['metal:lead', 'Smelted Lead', 'metal_alloy', 'nonferrous', 'solid', 1, 11340, 1.5, 18, 28, 0.92, 35, 0.32, 327, null, 0, 0.74, 0.94, 0.99, 0.96, ['ballast', 'radiation_shield', 'battery_plate', 'hazardous'], 'Extremely dense malleable metal used for roofing flashings, batteries, and shielding; toxic.'],
  ['metal:zinc', 'Distilled Zinc', 'metal_alloy', 'nonferrous', 'solid', 2, 7140, 2.5, 120, 150, 0.56, 116, 0.64, 420, null, 0.05, 0.08, 0.86, 0.97, 0.78, ['galvanizer', 'alloy_base', 'battery_anode'], 'Sacrificial protective metal forming brass with copper and rust-proofing iron.'],
  ['metal:silver', 'Refined Silver', 'metal_alloy', 'precious', 'solid', 1, 10490, 2.7, 170, 190, 0.92, 429, 1.0, 962, null, 0, 0, 0.95, 0.99, 0.92, ['conductor', 'antimicrobial', 'optical', 'currency'], 'Highest electrical and thermal conductivity of any pure metal plus natural antisepsis.'],
  ['metal:gold', 'Refined Gold', 'metal_alloy', 'precious', 'solid', 1, 19300, 2.5, 130, 150, 0.98, 318, 0.92, 1064, null, 0, 0, 1.0, 1.0, 0.96, ['conductor', 'corrosion_proof', 'currency', 'electronics'], 'Chemically inert ultra-ductile metal ideal for non-corroding micro-contacts and reflectors.'],
  ['metal:wrought_iron', 'Wrought Iron', 'metal_alloy', 'ferrous', 'solid', 2, 7750, 4.2, 340, 360, 0.66, 62, 0.44, 1500, null, 0, 0, 0.58, 0.92, 0.76, ['structural', 'forging', 'alloy_base'], 'Low-carbon fibrous bloomery iron that forge-welds cleanly into chains, gates, and tools.'],
  ['metal:cast_iron', 'Gray Cast Iron', 'metal_alloy', 'ferrous', 'solid', 2, 7200, 5.2, 210, 680, 0.14, 52, 0.36, 1180, null, 0, 0, 0.68, 0.94, 0.64, ['structural', 'cookware', 'machine_frame'], 'High-carbon pourable iron with immense compressive strength and vibration damping.'],
  ['metal:mild_steel', 'Low-Carbon Mild Steel', 'metal_alloy', 'steel', 'solid', 3, 7850, 4.8, 440, 460, 0.72, 50, 0.42, 1490, null, 0, 0, 0.6, 0.94, 0.82, ['structural', 'weldable', 'plates'], 'Workhorse ductile steel for beams, ship hulls, bridges, and boilers.'],
  ['metal:high_carbon_steel', 'High-Carbon Tool Steel', 'metal_alloy', 'steel', 'solid', 3, 7850, 6.6, 860, 920, 0.36, 46, 0.38, 1425, null, 0, 0, 0.62, 0.94, 0.62, ['cutting_edge', 'springs', 'tools'], 'Quench-hardened iron-carbon alloy holding razor edges, chisels, and leaf springs.'],
  ['metal:spring_steel', 'Tempered Spring Steel', 'metal_alloy', 'steel', 'solid', 3, 7850, 6.2, 1250, 1150, 0.54, 44, 0.38, 1440, null, 0, 0, 0.66, 0.94, 0.64, ['springs', 'mechanical', 'clockwork'], 'Silicon-manganese steel returning elastically after extreme repeated bending.'],
  ['metal:stainless_steel', '316 Stainless Steel', 'metal_alloy', 'steel', 'solid', 4, 8000, 5.8, 620, 640, 0.68, 16, 0.28, 1400, null, 0, 0, 0.97, 0.99, 0.68, ['structural', 'surgical', 'marine', 'food_safe'], 'Chromium-nickel-molybdenum steel immune to rust in marine and medical environments.'],
  ['metal:silicon_steel', 'Electrical Silicon Steel', 'metal_alloy', 'steel', 'solid', 4, 7650, 5.0, 480, 500, 0.58, 28, 0.32, 1470, null, 0, 0, 0.72, 0.94, 0.72, ['magnetic_core', 'transformer', 'motor'], 'Soft ferromagnetic alloy minimizing eddy-current losses in generators and transformers.'],
  ['metal:tool_tungsten_steel', 'High-Speed Tungsten Steel', 'metal_alloy', 'steel', 'solid', 4, 8160, 7.4, 1450, 1600, 0.26, 24, 0.3, 1430, null, 0, 0, 0.76, 0.95, 0.44, ['cutting_edge', 'machining'], 'Red-hard alloy retaining cutting sharpness even at glowing high-speed lathe friction.'],
  ['metal:tin_bronze', 'Classical Tin Bronze', 'metal_alloy', 'copper_alloy', 'solid', 2, 8800, 4.4, 340, 380, 0.58, 65, 0.55, 950, null, 0, 0, 0.92, 0.98, 0.8, ['casting', 'bearings', 'tools', 'marine'], '88% copper / 12% tin alloy casting with crisp detail, low friction, and corrosion resistance.'],
  ['metal:phosphor_bronze', 'Phosphor Bearing Bronze', 'metal_alloy', 'copper_alloy', 'solid', 3, 8860, 4.8, 520, 540, 0.64, 72, 0.58, 1020, null, 0, 0, 0.94, 0.98, 0.78, ['bearings', 'springs', 'marine'], 'Fatigue-resistant copper-tin-phosphorus alloy ideal for bushings, gears, and ship props.'],
  ['metal:brass', 'Cartridge Brass', 'metal_alloy', 'copper_alloy', 'solid', 2, 8530, 3.8, 360, 380, 0.76, 120, 0.7, 930, null, 0, 0, 0.9, 0.98, 0.88, ['valves', 'clockwork', 'instruments', 'plumbing'], '70/30 copper-zinc alloy prized for precision gears, valves, fittings, and acoustic clarity.'],
  ['metal:pewter', 'Lead-Free Tin Pewter', 'metal_alloy', 'tin_alloy', 'solid', 2, 7280, 2.2, 62, 85, 0.78, 62, 0.48, 244, null, 0, 0, 0.92, 0.98, 0.94, ['casting', 'tableware', 'food_safe'], 'Safe tin-antimony-copper alloy easily cast into vessels and precision fittings.'],
  ['metal:solder_tin_silver', 'Tin-Silver Electronics Solder', 'metal_alloy', 'tin_alloy', 'solid', 3, 7380, 2.0, 52, 70, 0.74, 58, 0.62, 221, null, 0, 0.02, 0.9, 0.98, 0.96, ['solder', 'electronics', 'plumbing'], 'Lead-free low-melting metallic joining alloy for reliable electrical and pipe joints.'],
  ['metal:aluminum', 'Refined Aluminum', 'metal_alloy', 'light_metal', 'solid', 4, 2700, 2.8, 110, 120, 0.86, 237, 0.86, 660, null, 0, 0, 0.92, 0.98, 0.92, ['lightweight', 'conductor', 'heat_sink'], 'Self-passivating lightweight metal slashing transport mass and radiating heat efficiently.'],
  ['metal:duralumin', 'Aerospace Aluminum 7075', 'metal_alloy', 'light_alloy', 'solid', 4, 2810, 4.6, 570, 560, 0.56, 130, 0.68, 635, null, 0, 0, 0.86, 0.97, 0.8, ['aerospace', 'lightweight', 'structural'], 'Age-hardened Al-Zn-Mg-Cu alloy rivaling steel strength at one-third the weight.'],
  ['metal:magnesium_alloy', 'Magnesium-Aluminum Alloy', 'metal_alloy', 'light_alloy', 'solid', 4, 1810, 3.0, 280, 260, 0.54, 72, 0.52, 610, 473, 0.44, 0.02, 0.74, 0.92, 0.84, ['lightweight', 'aerospace'], 'Ultra-light structural metal cutting mass in portable machines; shavings ignite hot.'],
  ['metal:titanium', 'Grade-5 Titanium (Ti-6Al-4V)', 'metal_alloy', 'aerospace_alloy', 'solid', 5, 4430, 6.2, 950, 970, 0.52, 7.2, 0.16, 1660, null, 0.04, 0, 0.99, 1.0, 0.44, ['aerospace', 'biocompatible', 'structural', 'marine'], 'High-strength, low-density, seawater-immune alloy for turbines, frames, and implants.'],
  ['metal:nickel_superalloy', 'Inconel Nickel Superalloy', 'metal_alloy', 'superalloy', 'solid', 5, 8190, 6.4, 1240, 1280, 0.48, 11.4, 0.2, 1336, null, 0, 0.04, 0.98, 0.99, 0.36, ['turbine', 'refractory', 'aerospace'], 'Creep-resistant nickel-chromium superalloy operating glowing hot inside jet turbines and reactors.'],
  ['metal:tungsten', 'Sintered Pure Tungsten', 'metal_alloy', 'refractory_metal', 'solid', 4, 19250, 7.6, 1510, 1650, 0.22, 173, 0.66, 3422, null, 0, 0.04, 0.94, 0.99, 0.28, ['filament', 'refractory', 'ballast'], 'Highest melting point of all pure metals; vital for lamps, electrodes, and armor penetrators.'],
  ['metal:tungsten_carbide', 'Cemented Tungsten Carbide', 'metal_alloy', 'cermet', 'solid', 4, 15630, 9.2, 530, 4200, 0.08, 110, 0.48, 2870, null, 0, 0.06, 0.96, 0.99, 0.2, ['cutting_edge', 'drilling', 'wear_resistant'], 'Cobalt-bonded tungsten carbide drilling through solid granite and hardened steel.'],
  ['metal:chromium', 'Electrolytic Chromium', 'metal_alloy', 'refractory_metal', 'solid', 4, 7190, 8.5, 360, 480, 0.22, 94, 0.46, 1907, null, 0, 0.2, 0.98, 0.99, 0.4, ['plating', 'alloy_base', 'wear_resistant'], 'Mirror-bright ultra-hard metal used for wear-proof plating and stainless alloying.'],
  ['metal:nickel', 'Refined Nickel', 'metal_alloy', 'nonferrous', 'solid', 3, 8908, 4.6, 460, 490, 0.72, 91, 0.56, 1455, null, 0, 0.1, 0.95, 0.99, 0.74, ['alloy_base', 'catalyst', 'battery'], 'Tough corrosion-proof silvery metal essential to batteries, coins, and superalloys.'],
  ['metal:cobalt', 'Refined Cobalt', 'metal_alloy', 'nonferrous', 'solid', 4, 8900, 5.0, 520, 580, 0.46, 100, 0.54, 1495, null, 0, 0.18, 0.94, 0.99, 0.56, ['magnet', 'superalloy', 'battery'], 'High-Curie-point ferromagnetic metal stabilizing turbine alloys and lithium cathodes.'],
  ['metal:cupronickel', 'Marine Cupronickel', 'metal_alloy', 'copper_alloy', 'solid', 3, 8940, 4.0, 380, 400, 0.76, 45, 0.34, 1170, null, 0, 0.02, 0.98, 0.99, 0.82, ['marine', 'heat_exchanger', 'desalination'], 'Biofouling-resistant copper-nickel alloy excelling in seawater pipes and condensers.'],
  ['metal:monel', 'Monel Corrosion Alloy', 'metal_alloy', 'nickel_alloy', 'solid', 4, 8800, 4.8, 550, 570, 0.68, 22, 0.28, 1320, null, 0, 0.04, 0.99, 1.0, 0.64, ['chemical_plant', 'marine', 'valves'], 'Nickel-copper alloy withstanding fierce acids, brine, and high-pressure steam.'],
  ['metal:invars', 'Invar Low-Expansion Alloy', 'metal_alloy', 'nickel_steel', 'solid', 4, 8050, 4.8, 490, 510, 0.64, 13, 0.24, 1427, null, 0, 0.02, 0.86, 0.97, 0.7, ['precision_optics', 'clockwork', 'metrology'], '36% Ni-Fe alloy with near-zero thermal expansion for precision clocks and telescopes.'],
  ['metal:neodymium_magnet', 'Sintered NdFeB Magnet', 'metal_alloy', 'rare_earth_magnet', 'solid', 5, 7500, 5.8, 80, 950, 0.06, 9, 0.28, 1100, null, 0, 0.08, 0.72, 0.88, 0.34, ['magnet', 'motor', 'generator'], 'Extraordinarily strong permanent magnet enabling compact high-efficiency motors and turbines.'],
  ['metal:alnico_magnet', 'Alnico Permanent Magnet', 'metal_alloy', 'iron_alloy', 'solid', 4, 7300, 6.0, 120, 750, 0.1, 16, 0.3, 1420, null, 0, 0.04, 0.88, 0.96, 0.38, ['magnet', 'sensor', 'motor'], 'Temperature-stable Al-Ni-Co iron magnet operating reliably up to 520°C.'],
  ['metal:nichrome', 'Nichrome Resistance Wire', 'metal_alloy', 'nickel_alloy', 'solid', 4, 8400, 4.8, 680, 700, 0.66, 11.3, 0.22, 1400, null, 0, 0.04, 0.96, 0.99, 0.76, ['heating_element', 'furnace'], 'Non-oxidizing Ni-Cr resistance wire powering electric kilns, heaters, and lab ovens.'],
  ['metal:galvanized_steel', 'Zinc-Galvanized Steel', 'metal_alloy', 'coated_steel', 'solid', 3, 7820, 4.6, 440, 460, 0.7, 52, 0.45, 1450, null, 0, 0.02, 0.9, 0.98, 0.82, ['structural', 'roofing', 'outdoor'], 'Steel clad in sacrificial zinc layer enduring decades of rain without rusting.'],
  ['metal:damascus_steel', 'Pattern-Welded Layered Steel', 'metal_alloy', 'steel', 'solid', 2, 7840, 6.4, 940, 960, 0.52, 46, 0.38, 1450, null, 0, 0, 0.72, 0.95, 0.58, ['cutting_edge', 'ornamental', 'tools'], 'Forge-welded alternating hard and tough steel laminae resisting both chipping and bending.'],
  ['metal:babbitt_metal', 'Babbitt Bearing Alloy', 'metal_alloy', 'tin_alloy', 'solid', 3, 7400, 2.4, 75, 105, 0.68, 48, 0.46, 249, null, 0, 0.04, 0.9, 0.98, 0.92, ['bearings', 'machinery'], 'Low-friction tin-antimony-copper journal lining preventing axle seizure in heavy machines.'],
  ['metal:electrum', 'Gold-Silver Electrum', 'metal_alloy', 'precious', 'solid', 1, 14800, 3.0, 210, 230, 0.9, 360, 0.94, 1010, null, 0, 0, 0.98, 1.0, 0.94, ['currency', 'conductor', 'ornamental'], 'Naturally or intentionally alloyed gold-silver prized for coinage and durable contacts.'],
  ['metal:lithium_metal', 'Metallic Lithium', 'metal_alloy', 'alkali_metal', 'solid', 5, 534, 0.6, 15, 20, 0.88, 85, 0.68, 180, 190, 0.92, 0.32, 0.12, 0.05, 0.76, ['battery_anode', 'reactive'], 'Lightest solid element; extraordinary electrochemical energy density, reacts violently with water.'],
  ['metal:mercury', 'Liquid Quicksilver', 'metal_alloy', 'liquid_metal', 'liquid', 2, 13534, 0, 0, 0, 1.0, 8.3, 0.38, -39, null, 0, 0.92, 0.95, 0.99, 0.7, ['barometer', 'amalgam', 'hazardous'], 'Room-temperature liquid metal used in barometers and switches; severe neurotoxin.'],
  ['metal:zirconium_alloy', 'Zircaloy Cladding Alloy', 'metal_alloy', 'nuclear_alloy', 'solid', 5, 6560, 5.2, 510, 540, 0.58, 21.5, 0.26, 1850, null, 0.06, 0.02, 0.99, 1.0, 0.56, ['nuclear', 'chemical_plant', 'corrosion_proof'], 'Low-neutron-absorption corrosion-proof metal essential for clean nuclear fuel rods.'],

  // === MANUFACTURED CERAMICS, GLASSES, CEMENTS, PAPERS, TEXTILES & CHEMICALS (46) ===
  ['mfg:adobe_brick', 'Sun-Dried Adobe Brick', 'manufactured', 'earthenware', 'solid', 0, 1650, 2.2, 2, 14, 0.08, 0.62, 0.01, 1100, null, 0, 0, 0.45, 0.32, 0.92, ['structural', 'thermal_mass'], 'Clay, sand, and straw blocks providing cool high-thermal-mass desert walls.'],
  ['mfg:terracotta', 'Kiln-Fired Terracotta', 'manufactured', 'ceramic', 'solid', 1, 2000, 4.6, 10, 62, 0.06, 1.05, 0.01, 1250, null, 0, 0, 0.88, 0.84, 0.72, ['roofing', 'piping', 'vessels'], 'Iron-rich baked clay shaped into roof tiles, drainage pipes, and breathable jars.'],
  ['mfg:stoneware', 'Vitrified Stoneware', 'manufactured', 'ceramic', 'solid', 1, 2320, 6.2, 22, 145, 0.05, 1.4, 0.01, 1350, null, 0, 0, 0.96, 0.98, 0.64, ['vessels', 'food_storage', 'acid_resistant'], 'High-fired waterproof ceramic preventing food spoilage and storing corrosive acids.'],
  ['mfg:porcelain', 'Kaolin Porcelain', 'manufactured', 'ceramic', 'solid', 2, 2400, 7.0, 38, 280, 0.04, 1.6, 0.01, 1450, null, 0, 0, 0.99, 1.0, 0.54, ['insulator', 'laboratory', 'ornamental'], 'Vitrified white ceramic serving as high-voltage line insulators and lab crucibles.', 0.18],
  ['mfg:firebrick', 'Alumina Refractory Firebrick', 'manufactured', 'refractory', 'solid', 2, 2350, 6.0, 16, 110, 0.05, 0.85, 0.01, 1780, null, 0, 0, 0.96, 0.9, 0.6, ['refractory', 'furnace', 'kiln'], 'High-alumina thermal brick lining blast furnaces and steel converters without melting.'],
  ['mfg:quicklime', 'Calcined Quicklime (CaO)', 'manufactured', 'binder', 'powder', 1, 3340, 3.0, 4, 28, 0.06, 0.9, 0.01, 2572, null, 0, 0.24, 0.55, 0.12, 0.84, ['binder', 'sanitation', 'flux'], 'Kiln-burned limestone forming hydraulic mortars, sanitation whitewash, and steel flux.'],
  ['mfg:lime_plaster', 'Slaked Lime Plaster', 'manufactured', 'mortar', 'solid', 1, 1780, 2.8, 5, 22, 0.14, 0.72, 0.01, 1150, null, 0, 0.04, 0.82, 0.84, 0.9, ['wall_finish', 'breathable', 'sanitation'], 'Carbonating lime-sand coat sealing interior walls against drafts and moisture.'],
  ['mfg:hydraulic_cement', 'Pozzolanic Roman Cement', 'manufactured', 'cement', 'composite', 2, 2250, 5.4, 14, 72, 0.08, 1.25, 0.01, 1450, null, 0, 0.06, 0.96, 0.98, 0.78, ['structural', 'underwater', 'aqueduct'], 'Lime-volcanic-ash binder that cures rock-hard even underwater for harbors and dams.'],
  ['mfg:portland_cement', 'Portland Hydraulic Cement', 'manufactured', 'cement', 'powder', 3, 3150, 5.8, 18, 95, 0.06, 1.4, 0.01, 1500, null, 0, 0.12, 0.92, 0.96, 0.84, ['binder', 'structural'], 'Kiln-clinkered limestone-clay binder powering modern foundations, bridges, and towers.'],
  ['mfg:reinforced_concrete', 'Steel-Reinforced Concrete', 'manufactured', 'composite', 'composite', 3, 2500, 6.2, 65, 110, 0.22, 1.7, 0.08, 1450, null, 0, 0.02, 0.92, 0.96, 0.72, ['structural', 'tall_buildings', 'dams'], 'Synergistic marriage of compressive concrete and tensile steel rebar for skyscrapers and dams.'],
  ['mfg:soda_lime_glass', 'Soda-Lime Window Glass', 'manufactured', 'glass', 'solid', 2, 2520, 5.6, 42, 420, 0.03, 1.05, 0.01, 1100, null, 0, 0, 0.98, 1.0, 0.56, ['optical', 'glazing', 'vessels'], 'Clear kiln-fused silica-soda-lime glass bringing daylight into insulated homes and greenhouses.', 0.92],
  ['mfg:borosilicate_glass', 'Borosilicate Lab Glass', 'manufactured', 'glass', 'solid', 3, 2230, 6.4, 65, 520, 0.04, 1.14, 0.01, 1260, null, 0, 0, 0.99, 1.0, 0.5, ['laboratory', 'thermal_shock_proof', 'optical'], 'Boron-doped low-expansion glass enduring direct flame heating in chemical glassware.', 0.93],
  ['mfg:tempered_glass', 'Thermally Tempered Safety Glass', 'manufactured', 'glass', 'solid', 4, 2520, 6.2, 160, 680, 0.05, 1.05, 0.01, 1100, null, 0, 0, 0.98, 1.0, 0.42, ['structural', 'optical', 'safety'], 'Pre-stressed architectural and vehicle glass four times stronger than standard panes.', 0.91],
  ['mfg:optical_flint_glass', 'Precision Optical Crown Glass', 'manufactured', 'glass', 'solid', 3, 2650, 5.8, 48, 450, 0.03, 0.96, 0.01, 1150, null, 0, 0.04, 0.98, 1.0, 0.46, ['optical', 'microscope', 'telescope'], 'Bubble-free precision lens glass unlocking astronomy, microscopy, and spectacles.', 0.96],
  ['mfg:linen_cloth', 'Woven Linen Fabric', 'manufactured', 'textile', 'solid', 1, 520, 1.2, 160, 16, 0.88, 0.06, 0.01, null, 265, 0.8, 0, 0.82, 0.62, 0.9, ['textile', 'clothing', 'sails'], 'Cool durable flax textile ideal for summer garments, bandages, and bookbinding.'],
  ['mfg:hemp_canvas', 'Heavy Hemp Sailcloth', 'manufactured', 'textile', 'solid', 1, 680, 1.6, 220, 24, 0.82, 0.07, 0.01, null, 275, 0.78, 0, 0.86, 0.78, 0.86, ['textile', 'sails', 'tents'], 'Weatherproof heavy weave capturing wind for ocean vessels and windmills.'],
  ['bio:wool_broadcloth', 'Woven Wool Broadcloth', 'manufactured', 'textile', 'solid', 1, 460, 1.0, 90, 14, 0.9, 0.04, 0.01, null, 340, 0.44, 0, 0.84, 0.76, 0.92, ['textile', 'winter_clothing', 'insulator'], 'Warm moisture-shedding wool weave dramatically lowering winter exposure risk.'],
  ['mfg:tanned_leather', 'Oak-Tanned Harness Leather', 'manufactured', 'leather', 'solid', 1, 960, 2.2, 48, 36, 0.8, 0.14, 0.01, null, 330, 0.38, 0, 0.88, 0.86, 0.86, ['belts', 'boots', 'gaskets', 'bellows'], 'Tannin-stabilized hide providing durable boots, bellows, drive belts, and water skins.'],
  ['mfg:parchment_paper', 'Cellulose Rag Paper', 'manufactured', 'paper', 'solid', 2, 780, 1.2, 45, 20, 0.8, 0.08, 0.01, null, 233, 0.86, 0, 0.74, 0.35, 0.94, ['archive_media', 'printing'], 'Felted plant-fiber writing sheets accelerating record keeping, maps, and printing.'],
  ['mfg:plywood', 'Cross-Laminated Plywood', 'manufactured', 'engineered_wood', 'composite', 3, 620, 3.2, 68, 48, 0.46, 0.13, 0.01, null, 285, 0.76, 0.02, 0.78, 0.8, 0.88, ['structural', 'furniture', 'lightweight'], 'Alternating-grain bonded wood veneers eliminating warping and splitting.'],
  ['mfg:glulam_beam', 'Glued Laminated Timber Beam', 'manufactured', 'engineered_wood', 'composite', 4, 650, 3.5, 95, 62, 0.44, 0.14, 0.01, null, 300, 0.62, 0.02, 0.84, 0.84, 0.82, ['structural', 'long_span', 'scale_housing'], 'Engineered timber beam spanning wide multi-story roofs for oversized residents.'],
  ['mfg:vulcanized_rubber', 'Vulcanized Tire Rubber', 'manufactured', 'elastomer', 'solid', 3, 1180, 2.2, 28, 35, 0.94, 0.16, 0.01, null, 340, 0.56, 0.02, 0.92, 0.99, 0.82, ['elastomer', 'tires', 'insulator', 'seals'], 'Sulfur-crosslinked rubber staying elastic across heat and cold for tires, hoses, and cables.'],
  ['mfg:soap_bar', 'Saponified Hygiene Soap', 'manufactured', 'chemical', 'solid', 1, 1020, 1.0, 2, 6, 0.55, 0.22, 0.04, 95, null, 0.1, 0, 0.7, 0.2, 0.95, ['hygiene', 'medicinal'], 'Alkali-saponified fat/oil cleanser dramatically cutting communicable disease rates.'],
  ['mfg:soda_ash', 'Sodium Carbonate (Soda Ash)', 'manufactured', 'chemical', 'powder', 2, 2540, 2.4, 3, 18, 0.06, 0.6, 0.04, 851, null, 0, 0.1, 0.6, 0.22, 0.86, ['flux', 'glass_precursor', 'soap_precursor'], 'Alkaline flux essential to glassmaking, paper pulping, and chemical neutralization.'],
  ['mfg:lye_caustic', 'Caustic Potash Lye', 'manufactured', 'chemical', 'liquid', 1, 1320, 0, 0, 0, 0.95, 0.54, 0.25, 0, null, 0, 0.54, 0.5, 0.2, 0.82, ['chemical', 'soap_precursor', 'pulp_agent'], 'Strong alkaline solution leached from wood ash for soap, tanning, and paper pulping.'],
  ['mfg:sulfuric_acid', 'Chamber Sulfuric Acid', 'manufactured', 'chemical', 'liquid', 3, 1830, 0, 0, 0, 0.95, 0.34, 0.35, 10, null, 0, 0.72, 0.4, 0.1, 0.68, ['chemical', 'battery_electrolyte', 'fertilizer_agent'], 'Foundational industrial acid for batteries, ore leaching, and superphosphate fertilizers.'],
  ['mfg:nitric_acid', 'Distilled Nitric Acid', 'manufactured', 'chemical', 'liquid', 3, 1510, 0, 0, 0, 0.95, 0.28, 0.28, -42, null, 0.15, 0.76, 0.35, 0.1, 0.64, ['chemical', 'etchant', 'fertilizer_agent'], 'Strong oxidizing acid used in metal refining, etching, and nitrogen fertilizers.'],
  ['mfg:ammonia_fertilizer', 'Fixed Ammonia Fertilizer', 'manufactured', 'chemical', 'liquid', 4, 880, 0, 0, 0, 0.95, 0.5, 0.12, -33, 651, 0.18, 0.46, 0.6, 0.3, 0.76, ['fertilizer', 'refrigerant', 'chemical'], 'Synthesized nitrogen compound multiplying grain harvests and powering cold storage.'],
  ['mfg:black_powder', 'Granulated Black Powder', 'manufactured', 'energetic', 'powder', 2, 1750, 1.8, 2, 10, 0.08, 0.22, 0.02, null, 300, 0.99, 0.22, 0.55, 0.2, 0.68, ['blasting', 'quarrying', 'hazardous'], 'Charcoal-sulfur-saltpeter blasting compound accelerating deep quarry and tunnel excavation.', 0, null, 3.0],
  ['mfg:iron_gall_ink', 'Permanent Iron-Gall Ink', 'manufactured', 'pigment', 'liquid', 1, 1060, 0, 0, 0, 0.95, 0.55, 0.08, 0, null, 0, 0.04, 0.9, 0.85, 0.94, ['archive_media', 'pigment'], 'Indelible oak-gall and iron-sulfate writing ink preserving historical archives for millennia.'],
  ['mfg:kerosene', 'Distilled Lamp Kerosene', 'manufactured', 'refined_fuel', 'liquid', 3, 810, 0, 0, 0, 0.95, 0.15, 0.01, -40, 220, 0.9, 0.24, 0.88, 0.98, 0.92, ['fuel', 'lighting', 'turbine_fuel'], 'Clean-burning middle-distillate hydrocarbon fueling lamps, stoves, and turbines.', 0.92, null, 43.1],
  ['mfg:diesel_fuel', 'Refined Diesel Fuel', 'manufactured', 'refined_fuel', 'liquid', 4, 840, 0, 0, 0, 0.95, 0.14, 0.01, -20, 210, 0.86, 0.26, 0.88, 0.98, 0.9, ['fuel', 'heavy_transport'], 'High-energy-density compression-ignition fuel driving tractors, ships, and generators.', 0.75, null, 45.6],
  ['mfg:lubricating_oil', 'Refined Machine Lubricant', 'manufactured', 'lubricant', 'liquid', 3, 880, 0, 0, 0, 0.95, 0.14, 0.01, -18, 315, 0.52, 0.14, 0.94, 0.99, 0.92, ['lubricant', 'machinery'], 'Viscous friction-reducing oil doubling bearing lifetime and machine efficiency.'],
  ['mfg:mineral_wool', 'Spun Basalt Mineral Wool', 'manufactured', 'insulation', 'solid', 3, 120, 1.5, 4, 6, 0.62, 0.036, 0.01, 1180, null, 0, 0.06, 0.96, 0.86, 0.86, ['insulator', 'fireproof', 'acoustic'], 'Non-combustible spun volcanic fibers cutting building heating losses dramatically.'],
  ['mfg:tar_felt', 'Bitumen Waterproofing Felt', 'manufactured', 'roofing', 'composite', 2, 1150, 1.6, 18, 20, 0.74, 0.16, 0.01, 115, 310, 0.62, 0.1, 0.94, 0.99, 0.88, ['roofing', 'waterproof'], 'Bitumen-saturated fiber roll waterproofing flat and pitched roofs.'],
  ['mfg:glaze_frit', 'Silicate Ceramic Glaze', 'manufactured', 'coating', 'powder', 2, 2450, 6.0, 28, 220, 0.04, 1.1, 0.01, 1080, null, 0, 0.06, 0.99, 1.0, 0.72, ['waterproof', 'food_safe', 'coating'], 'Fused glass surface coating sealing porous earthenware into sanitary vessels.'],
  ['mfg:charcoal_filter', 'Activated Charcoal Carbon', 'manufactured', 'adsorbent', 'powder', 2, 480, 2.2, 4, 18, 0.08, 0.25, 0.12, null, 460, 0.64, 0, 0.94, 0.85, 0.84, ['water_purifier', 'filter', 'medicinal'], 'Steam-activated high-surface-area carbon purifying water and trapping toxic vapors.'],
  ['mfg:bakelite', 'Phenolic Bakelite Resin', 'manufactured', 'thermoset', 'solid', 4, 1360, 3.4, 52, 180, 0.16, 0.2, 0.01, null, 410, 0.24, 0.08, 0.92, 0.96, 0.78, ['insulator', 'electronics', 'molding'], 'Early synthetic thermosetting plastic ideal for electrical housings and switches.'],
  ['mfg:polyethylene', 'High-Density Polyethylene', 'manufactured', 'thermoplastic', 'solid', 4, 955, 2.0, 32, 26, 0.88, 0.46, 0.01, 132, 350, 0.68, 0.02, 0.98, 1.0, 0.92, ['piping', 'food_storage', 'waterproof', 'insulator'], 'Tough chemical-resistant thermoplastic revolutionizing irrigation pipes and food containers.'],
  ['mfg:nylon_fiber', 'Synthetic Polyamide Nylon', 'manufactured', 'polymer_fiber', 'solid', 4, 1140, 2.4, 78, 80, 0.84, 0.25, 0.01, 255, 420, 0.56, 0.02, 0.94, 0.94, 0.86, ['fiber', 'gears', 'cordage', 'textile'], 'Abrasion-resistant synthetic fiber and self-lubricating gear polymer.'],
  ['mfg:epoxy_resin', 'Structural Two-Part Epoxy', 'manufactured', 'thermoset', 'composite', 4, 1180, 3.2, 72, 135, 0.24, 0.22, 0.01, null, 380, 0.34, 0.14, 0.96, 0.99, 0.84, ['adhesive', 'composite_matrix', 'waterproof'], 'High-strength cross-linking polymer matrix binding fiberglass and carbon composites.'],
  ['mfg:silicone_elastomer', 'Thermal Silicone Rubber', 'manufactured', 'elastomer', 'solid', 5, 1150, 1.8, 12, 24, 0.96, 0.2, 0.01, null, 450, 0.16, 0, 0.99, 1.0, 0.88, ['sealant', 'medical', 'insulator', 'high_temp'], 'Flexible inorganic-backbone elastomer withstanding -60°C to +260°C without cracking.'],
  ['mfg:refrigerant_glycol', 'Propylene Glycol Coolant', 'manufactured', 'thermal_fluid', 'liquid', 4, 1036, 0, 0, 0, 0.95, 0.34, 0.02, -59, 410, 0.22, 0.02, 0.92, 0.4, 0.94, ['coolant', 'cold_storage'], 'Safe heat-transfer fluid enabling cold-chain food storage and engine cooling.'],
  ['mfg:chlorine_sanitizer', 'Hypochlorite Water Purifier', 'manufactured', 'chemical', 'liquid', 3, 1110, 0, 0, 0, 0.95, 0.56, 0.18, -10, null, 0, 0.38, 0.7, 0.2, 0.84, ['water_purifier', 'sanitation'], 'Potent drinking-water disinfectant preventing waterborne epidemics in dense towns.'],
  ['mfg:asphalt_concrete', 'Paved Asphalt Concrete', 'manufactured', 'composite', 'composite', 3, 2360, 4.8, 12, 58, 0.26, 0.95, 0.01, 160, 380, 0.24, 0.06, 0.9, 0.97, 0.8, ['roadbed', 'transport'], 'Aggregate-bitumen road surface slashing wheel rolling resistance and travel time.'],
  ['mfg:glass_fiber', 'Drawn E-Glass Fiber', 'manufactured', 'fiber', 'solid', 4, 2550, 6.0, 2400, 1100, 0.22, 1.05, 0.01, 1120, null, 0, 0.06, 0.97, 0.99, 0.62, ['fiber', 'reinforcement', 'insulator'], 'Ultra-fine glass filaments reinforcing hulls, blades, and lightweight structural shells.'],

  // === ADVANCED COMPOSITES, SEMICONDUCTORS, ENERGY & AEROSPACE (36) ===
  ['adv:fiberglass_composite', 'Fiberglass-Epoxy Composite', 'advanced', 'polymer_composite', 'composite', 4, 1850, 5.2, 460, 380, 0.34, 0.38, 0.01, null, 390, 0.26, 0.04, 0.97, 0.99, 0.74, ['structural', 'hulls', 'wind_blades', 'lightweight'], 'Corrosion-proof glass-fiber reinforced polymer revolutionizing boats, tanks, and turbines.'],
  ['adv:carbon_fiber', 'PAN Carbon Fiber Tow', 'advanced', 'advanced_fiber', 'solid', 5, 1780, 6.8, 3800, 1400, 0.18, 22, 0.62, 3550, 680, 0.12, 0.04, 0.99, 0.99, 0.46, ['aerospace', 'reinforcement', 'lightweight'], 'Pyrolyzed polyacrylonitrile filaments with unmatched specific tensile strength.'],
  ['adv:cfrp_composite', 'Carbon-Fiber Epoxy Laminate', 'advanced', 'polymer_composite', 'composite', 5, 1580, 6.4, 1650, 1150, 0.24, 9.5, 0.42, null, 410, 0.2, 0.04, 0.99, 0.99, 0.56, ['aerospace', 'structural', 'lightweight'], 'Ultra-stiff lightweight structural composite transforming aircraft, domes, and vehicles.'],
  ['adv:kevlar_aramid', 'Aramid Ballistic Fiber', 'advanced', 'advanced_fiber', 'solid', 5, 1440, 4.8, 3000, 520, 0.56, 0.05, 0.01, null, 480, 0.14, 0.02, 0.96, 0.96, 0.58, ['protective', 'cables', 'aerospace'], 'Hydrogen-bonded synthetic fiber stopping shrapnel and anchoring deep-sea cables.'],
  ['adv:doped_silicon', 'N/P-Doped Monocrystalline Silicon', 'advanced', 'semiconductor', 'solid', 5, 2329, 6.5, 165, 320, 0.04, 149, 0.74, 1414, null, 0, 0.04, 0.96, 0.99, 0.38, ['semiconductor', 'computing', 'solar_cell'], 'Precision-doped silicon crystal enabling transistors, logic gates, and photovoltaics.'],
  ['adv:solar_pv_cell', 'Monocrystalline Solar Cell', 'advanced', 'energy_device', 'composite', 5, 2400, 6.0, 140, 260, 0.08, 120, 0.82, 1380, null, 0, 0.04, 0.97, 0.99, 0.5, ['renewable_energy', 'semiconductor', 'power'], 'Solid-state photovoltaic junction converting sunlight directly into silent electric power.'],
  ['adv:silicon_carbide', 'Sintered Silicon Carbide (SiC)', 'advanced', 'technical_ceramic', 'solid', 5, 3210, 9.5, 420, 3200, 0.04, 120, 0.52, 2730, null, 0, 0.02, 0.99, 1.0, 0.24, ['semiconductor', 'refractory', 'abrasive', 'power_electronics'], 'Wide-bandgap ceramic semiconductor enduring extreme voltage, heat, and mechanical wear.'],
  ['adv:gallium_nitride', 'Gallium Nitride Wafer (GaN)', 'advanced', 'semiconductor', 'solid', 5, 6150, 7.8, 220, 580, 0.04, 130, 0.78, 2500, null, 0, 0.08, 0.98, 1.0, 0.32, ['semiconductor', 'led_lighting', 'high_efficiency_power'], 'High-efficiency wide-bandgap semiconductor powering bright LEDs and compact inverters.'],
  ['adv:alumina_ceramic', 'Technical Alumina (Al2O3)', 'advanced', 'technical_ceramic', 'solid', 4, 3950, 9.0, 300, 2600, 0.04, 30, 0.01, 2072, null, 0, 0, 0.99, 1.0, 0.3, ['insulator', 'wear_resistant', 'biocompatible'], 'Sintered oxide ceramic for spark plugs, turbine seals, and surgical joints.'],
  ['adv:zirconia_ceramic', 'Toughened Zirconia Ceramic', 'advanced', 'technical_ceramic', 'solid', 5, 6050, 8.5, 720, 2500, 0.1, 2.5, 0.02, 2715, null, 0, 0, 0.99, 1.0, 0.34, ['thermal_barrier', 'cutting_edge', 'fuel_cell'], 'Transformation-toughened thermal barrier coating protecting rocket nozzles and blades.'],
  ['adv:lithium_iron_phosphate', 'LFP Battery Cathode', 'advanced', 'energy_storage', 'composite', 5, 3600, 4.2, 65, 180, 0.14, 1.8, 0.62, 1050, null, 0.08, 0.04, 0.94, 0.95, 0.56, ['battery', 'grid_storage', 'safe_chemistry'], 'Ultra-long-cycle thermally stable cathode material for grid and vehicle battery banks.'],
  ['adv:solid_electrolyte', 'Garnet Solid-State Electrolyte', 'advanced', 'energy_storage', 'solid', 6, 5100, 6.2, 95, 420, 0.06, 2.2, 0.76, 1320, null, 0, 0.06, 0.96, 0.98, 0.4, ['battery', 'solid_state', 'high_density'], 'Non-flammable ion-conducting ceramic unlocking high-energy solid-state batteries.'],
  ['adv:pem_membrane', 'Proton-Exchange Fuel Cell Membrane', 'advanced', 'energy_conversion', 'solid', 5, 1980, 1.8, 42, 36, 0.84, 0.26, 0.48, 280, null, 0.04, 0.08, 0.98, 0.96, 0.64, ['hydrogen', 'fuel_cell', 'clean_energy'], 'Sulfonated fluoropolymer sheet converting hydrogen and oxygen cleanly into electricity.'],
  ['adv:aerogel_silica', 'Silica Thermal Aerogel', 'advanced', 'nanomaterial', 'solid', 5, 110, 1.2, 1.5, 4, 0.08, 0.015, 0.01, 1200, null, 0, 0.04, 0.96, 0.92, 0.42, ['insulator', 'cryogenic', 'aerospace'], '96%-air nanoporous silica offering the lowest thermal conductivity of any solid.', 0.62],
  ['adv:optical_fiber', 'Ultra-Pure Silica Optical Fiber', 'advanced', 'photonics', 'solid', 5, 2200, 6.0, 2800, 1100, 0.36, 1.38, 0.01, 1710, null, 0, 0, 0.99, 1.0, 0.48, ['communications', 'optical', 'high_bandwidth'], 'Total-internal-reflection glass filament transmitting light signals across continents.', 0.99],
  ['adv:ybco_superconductor', 'YBCO Ceramic Superconductor', 'advanced', 'superconductor', 'solid', 6, 6300, 5.5, 85, 380, 0.04, 6.5, 1.0, 1010, null, 0, 0.14, 0.86, 0.82, 0.28, ['superconductor', 'maglev', 'fusion_magnet'], 'Liquid-nitrogen-cooled zero-resistance ceramic enabling maglev transit and fusion coils.'],
  ['adv:graphene_sheet', 'CVD Monolayer Graphene Composite', 'advanced', 'nanomaterial', 'composite', 6, 1950, 8.8, 4500, 2200, 0.42, 950, 0.99, 3650, 720, 0.08, 0.02, 0.99, 1.0, 0.34, ['conductor', 'membrane', 'structural', 'desalination'], 'Atom-thin hexagonal carbon reinforcing membranes, supercapacitors, and ultra-light frames.', 0.88],
  ['adv:titanium_aluminide', 'Intermetallic Titanium Aluminide', 'advanced', 'aerospace_alloy', 'solid', 6, 3900, 6.8, 720, 980, 0.24, 22, 0.24, 1460, null, 0, 0, 0.97, 0.99, 0.34, ['aerospace', 'turbine', 'lightweight'], 'Half the weight of nickel superalloys while enduring 800°C jet exhaust temperatures.'],
  ['adv:metal_matrix_al_sic', 'Aluminum-SiC Metal Matrix Composite', 'advanced', 'metal_composite', 'composite', 5, 2900, 7.2, 610, 780, 0.22, 185, 0.62, 650, null, 0, 0.02, 0.94, 0.98, 0.46, ['brake_rotors', 'aerospace', 'thermal_spreader'], 'Ceramic-particle-reinforced aluminum combining extreme stiffness with rapid heat dissipation.'],
  ['adv:ptfe_fluoropolymer', 'Low-Friction Fluoropolymer (PTFE)', 'advanced', 'polymer', 'solid', 5, 2200, 1.8, 30, 24, 0.86, 0.25, 0.01, 327, 560, 0.04, 0.04, 1.0, 1.0, 0.82, ['low_friction', 'chemical_proof', 'insulator'], 'Ultra-slick chemically inert polymer for maintenance-free bearings and seals.'],
  ['adv:peek_polymer', 'PEEK Aerospace Thermoplastic', 'advanced', 'engineering_polymer', 'solid', 5, 1320, 3.6, 100, 135, 0.62, 0.25, 0.01, 343, 595, 0.08, 0, 0.98, 0.99, 0.74, ['aerospace', 'medical', 'gears', 'high_temp'], 'High-temperature metal-replacing polymer for surgical implants and aerospace brackets.'],
  ['adv:piezo_pzt', 'Piezoelectric Ceramic (PZT)', 'advanced', 'smart_material', 'solid', 5, 7600, 5.4, 76, 520, 0.04, 1.5, 0.22, 1280, null, 0, 0.28, 0.94, 0.96, 0.42, ['sensor', 'actuator', 'sonar'], 'Electromechanical crystal generating voltage under pressure and micron-precision motion.'],
  ['adv:nitinol_sma', 'Nitinol Shape-Memory Alloy', 'advanced', 'smart_material', 'solid', 5, 6450, 5.2, 895, 860, 0.78, 18, 0.24, 1310, null, 0, 0.04, 0.97, 0.99, 0.48, ['actuator', 'biocompatible', 'superelastic'], 'Nickel-titanium alloy that remembers and snaps back to its original geometry when warmed.'],
  ['adv:boron_carbide', 'Boron Carbide Armor Ceramic', 'advanced', 'technical_ceramic', 'solid', 5, 2520, 9.6, 380, 2900, 0.03, 35, 0.16, 2445, null, 0, 0.04, 0.99, 1.0, 0.2, ['protective', 'neutron_absorber', 'abrasive'], 'Featherweight ultra-hard ceramic shielding personnel and controlling nuclear reactors.'],
  ['adv:sapphire_crystal', 'Synthetic Optical Sapphire', 'advanced', 'crystal', 'solid', 5, 3980, 9.0, 400, 2100, 0.03, 35, 0.01, 2040, null, 0, 0, 1.0, 1.0, 0.26, ['optical', 'scratch_proof', 'sensor_window'], 'Scratch-proof transparent single-crystal alumina for rugged instruments and lasers.', 0.94],
  ['adv:hydrogel_biomatrix', 'Agricultural Water Hydrogel', 'advanced', 'biopolymer', 'composite', 5, 1120, 0.6, 4, 8, 0.94, 0.48, 0.06, null, null, 0.02, 0, 0.8, 0.15, 0.88, ['agriculture', 'water_retention', 'medical'], 'Biodegradable superabsorbent polymer retaining soil moisture through severe droughts.'],
  ['adv:geopolymer_concrete', 'Low-Carbon Geopolymer Concrete', 'advanced', 'composite', 'composite', 5, 2380, 6.4, 24, 125, 0.08, 1.15, 0.02, 1380, null, 0, 0.02, 0.98, 0.98, 0.78, ['structural', 'fireproof', 'eco_cement'], 'Alkali-activated aluminosilicate concrete curing rapidly with 80% lower kiln fuel.'],
  ['adv:transparent_aluminum', 'Aluminum Oxynitride (ALON)', 'advanced', 'optical_ceramic', 'solid', 6, 3690, 8.6, 310, 2680, 0.04, 12.3, 0.01, 2150, null, 0, 0, 0.99, 1.0, 0.24, ['optical', 'protective', 'aerospace'], 'Polycrystalline transparent armor ceramic combining glass clarity with near-sapphire hardness.', 0.86],
  ['adv:perovskite_tandem', 'Perovskite-Silicon Tandem Cell', 'advanced', 'energy_device', 'composite', 6, 2650, 5.2, 110, 220, 0.1, 88, 0.88, 950, null, 0, 0.12, 0.9, 0.96, 0.46, ['renewable_energy', 'high_efficiency_solar'], 'Dual-junction solar harvester surpassing 32% sunlight-to-electricity conversion efficiency.'],
  ['adv:hydrogen_hydride', 'Metal-Hydride Hydrogen Matrix', 'advanced', 'energy_storage', 'solid', 6, 5400, 4.4, 260, 420, 0.34, 18, 0.42, 1150, null, 0.32, 0.04, 0.9, 0.94, 0.54, ['hydrogen', 'fuel_storage', 'clean_energy'], 'Compact low-pressure alloy sponge safely storing high-density hydrogen fuel.', 0, null, 18.0],
  ['adv:bioplastic_pla', 'Fermented Polylactic Bioplastic', 'advanced', 'biopolymer', 'solid', 5, 1240, 2.4, 58, 72, 0.56, 0.13, 0.01, 165, 388, 0.46, 0, 0.82, 0.92, 0.9, ['molding', 'compostable', 'packaging'], 'Plant-starch thermoplastic enabling clean additive manufacturing and food packaging.'],
  ['adv:smart_electrochromic', 'Electrochromic Glazing Film', 'advanced', 'smart_material', 'composite', 6, 2500, 5.4, 120, 480, 0.1, 0.98, 0.36, 1050, null, 0, 0.02, 0.97, 0.99, 0.48, ['optical', 'building_efficiency', 'glazing'], 'Voltage-tinted architectural glass dynamically regulating solar heat inside buildings.', 0.84],
  ['adv:phase_change_wax', 'Thermal Phase-Change Matrix', 'advanced', 'thermal_storage', 'composite', 5, 890, 1.2, 8, 16, 0.62, 0.42, 0.01, 24, 290, 0.32, 0, 0.94, 0.98, 0.88, ['thermal_storage', 'building_efficiency'], 'Micro-encapsulated latent-heat material stabilizing home temperatures day and night.'],
  ['adv:mycelium_panel', 'Engineered Mycelium Acoustic Panel', 'advanced', 'biomaterial', 'composite', 5, 220, 1.2, 12, 16, 0.54, 0.038, 0.01, null, 340, 0.24, 0, 0.82, 0.78, 0.9, ['insulator', 'acoustic', 'compostable', 'lightweight'], 'Grown fungal-fiber composite delivering lightweight fire-retarded thermal and acoustic walls.'],
  ['adv:metallic_glass', 'Bulk Amorphous Metallic Glass', 'advanced', 'advanced_alloy', 'solid', 6, 6800, 7.8, 1950, 2100, 0.32, 8.2, 0.26, 980, null, 0, 0.02, 0.98, 0.99, 0.46, ['springs', 'gears', 'aerospace', 'wear_resistant'], 'Non-crystalline zirconium-based alloy combining spring elasticity with extreme wear endurance.'],
  ['adv:carbon_nanotube_yarn', 'Spun Carbon Nanotube Yarn', 'advanced', 'nanomaterial', 'solid', 6, 1400, 7.6, 5200, 1600, 0.46, 640, 0.96, 3650, 700, 0.1, 0.04, 0.99, 1.0, 0.38, ['conductor', 'structural', 'aerospace', 'cables'], 'Macroscopic yarn of aligned carbon nanotubes uniting copper conductivity with super-tensile strength.'],
];

function buildExtendedMaterials(): RichMaterialSpec[] {
  return EXTENDED_MATERIAL_ROWS.map((row) => {
    const [
      key,
      name,
      family,
      subfamily,
      state,
      eraTier,
      densityKgM3,
      hardnessMohs,
      tensileStrengthMPa,
      compressiveStrengthMPa,
      ductility,
      thermalConductivity,
      electricalConductivity,
      meltingPointC,
      ignitionPointC,
      flammability,
      toxicity,
      corrosionResistance,
      waterResistance,
      workability,
      tags,
      description,
      opticalTransmittance = 0,
      perishabilityDays = null,
      energyDensityMJPerKg = 0,
    ] = row;

    return {
      key,
      name,
      family,
      subfamily,
      state,
      eraTier,
      densityKgM3,
      hardnessMohs,
      tensileStrengthMPa,
      compressiveStrengthMPa,
      ductility,
      thermalConductivity,
      electricalConductivity,
      meltingPointC,
      ignitionPointC,
      flammability,
      toxicity,
      corrosionResistance,
      waterResistance,
      acousticInsulation: Number(Math.min(0.96, 0.2 + (1 / Math.max(0.15, thermalConductivity + 0.8)) * 0.45 + (densityKgM3 / 12000) * 0.35).toFixed(2)),
      opticalTransmittance,
      perishabilityDays,
      workability,
      energyDensityMJPerKg,
      tags,
      description,
    };
  });
}

export const RICH_MATERIAL_CATALOG: Record<string, RichMaterialSpec> = (() => {
  const map: Record<string, RichMaterialSpec> = {};
  for (const m of buildVoxelBridgedMaterials()) map[m.key] = m;
  for (const m of buildExtendedMaterials()) map[m.key] = m;
  return map;
})();

export const ALL_RICH_MATERIAL_KEYS: string[] = Object.keys(RICH_MATERIAL_CATALOG);

export function getRichMaterial(key: string): RichMaterialSpec | null {
  return RICH_MATERIAL_CATALOG[key] ?? null;
}

export function getRichMaterialForVoxelId(id: MaterialId): RichMaterialSpec | null {
  const def = MATERIALS[id];
  if (!def || id === MaterialId.AIR) return null;
  return RICH_MATERIAL_CATALOG[`voxel:${def.key}`] ?? null;
}

export function getMaterialsByFamily(family: MaterialFamily): RichMaterialSpec[] {
  return Object.values(RICH_MATERIAL_CATALOG).filter((m) => m.family === family);
}

interface CanonicalCombinationRule {
  inputs: [string, string];
  processKind: MaterialProcessKind;
  minTempC: number;
  maxTempC?: number;
  resultKey: string;
  explanation: string;
}

/**
 * Curated real-world metallurgical, chemical, ceramic, textile, and composite transformations.
 * Order-independent on input pair; physical constraints are always validated first.
 */
const CANONICAL_COMBINATIONS: CanonicalCombinationRule[] = [
  {
    inputs: ['metal:copper', 'metal:tin'],
    processKind: 'alloy',
    minTempC: 950,
    resultKey: 'metal:tin_bronze',
    explanation: 'Fused molten copper and tin into durable low-friction Classical Tin Bronze.',
  },
  {
    inputs: ['voxel:copper_ore', 'voxel:tin_ore'],
    processKind: 'smelt',
    minTempC: 1020,
    resultKey: 'metal:tin_bronze',
    explanation: 'Co-smelted copper and tin ores under reducing heat into Classical Tin Bronze.',
  },
  {
    inputs: ['metal:copper', 'metal:zinc'],
    processKind: 'alloy',
    minTempC: 960,
    resultKey: 'metal:brass',
    explanation: 'Alloyed copper with zinc to form workable golden Cartridge Brass.',
  },
  {
    inputs: ['metal:wrought_iron', 'voxel:coal'],
    processKind: 'smelt',
    minTempC: 1350,
    resultKey: 'metal:high_carbon_steel',
    explanation: 'Carburized iron at high furnace heat into High-Carbon Tool Steel.',
  },
  {
    inputs: ['voxel:iron_ingot', 'voxel:coke'],
    processKind: 'alloy',
    minTempC: 1400,
    resultKey: 'metal:high_carbon_steel',
    explanation: 'Refined iron with hot coke carbon into High-Carbon Tool Steel.',
  },
  {
    inputs: ['metal:mild_steel', 'metal:chromium'],
    processKind: 'alloy',
    minTempC: 1450,
    resultKey: 'metal:stainless_steel',
    explanation: 'Alloyed steel with passivating chromium into corrosion-proof Stainless Steel.',
  },
  {
    inputs: ['voxel:steel_ingot', 'metal:zinc'],
    processKind: 'alloy',
    minTempC: 450,
    resultKey: 'metal:galvanized_steel',
    explanation: 'Hot-dip coated steel in molten zinc to create rust-resistant Galvanized Steel.',
  },
  {
    inputs: ['voxel:sand', 'mfg:soda_ash'],
    processKind: 'kiln_fire',
    minTempC: 1120,
    resultKey: 'mfg:soda_lime_glass',
    explanation: 'Fused silica sand with soda ash flux into clear Soda-Lime Window Glass.',
  },
  {
    inputs: ['geo:silica_flour', 'geo:borax'],
    processKind: 'kiln_fire',
    minTempC: 1260,
    resultKey: 'mfg:borosilicate_glass',
    explanation: 'Fused pure silica with borax flux into thermal-shock-resistant Borosilicate Lab Glass.',
  },
  {
    inputs: ['geo:kaolin_clay', 'geo:feldspar'],
    processKind: 'kiln_fire',
    minTempC: 1280,
    resultKey: 'mfg:porcelain',
    explanation: 'Vitrified white kaolin clay with feldspar flux into high-strength Kaolin Porcelain.',
  },
  {
    inputs: ['mfg:quicklime', 'geo:pumice'],
    processKind: 'mix_mortar',
    minTempC: 10,
    maxTempC: 120,
    resultKey: 'mfg:hydraulic_cement',
    explanation: 'Combined quicklime with volcanic pumice pozzolan into waterproof Hydraulic Cement.',
  },
  {
    inputs: ['mfg:portland_cement', 'metal:mild_steel'],
    processKind: 'press_laminate',
    minTempC: 10,
    maxTempC: 90,
    resultKey: 'mfg:reinforced_concrete',
    explanation: 'Cast Portland cement around tensile steel reinforcement into Steel-Reinforced Concrete.',
  },
  {
    inputs: ['voxel:hide', 'bio:oak_tannin'],
    processKind: 'tan_cure',
    minTempC: 10,
    maxTempC: 60,
    resultKey: 'mfg:tanned_leather',
    explanation: 'Steeped raw hide in oak-bark tannin liquor, producing durable rot-proof Harness Leather.',
  },
  {
    inputs: ['bio:natural_latex', 'geo:sulfur'],
    processKind: 'vulcanize',
    minTempC: 140,
    maxTempC: 190,
    resultKey: 'mfg:vulcanized_rubber',
    explanation: 'Heated natural latex with sulfur cross-linkers into resilient Vulcanized Tire Rubber.',
  },
  {
    inputs: ['bio:flax_fiber', 'bio:flax_fiber'],
    processKind: 'weave',
    minTempC: 10,
    maxTempC: 80,
    resultKey: 'mfg:linen_cloth',
    explanation: 'Spun and wove retted flax fibers into breathable high-strength Linen Fabric.',
  },
  {
    inputs: ['bio:tallow', 'mfg:lye_caustic'],
    processKind: 'brew_extract',
    minTempC: 60,
    maxTempC: 110,
    resultKey: 'mfg:soap_bar',
    explanation: 'Saponified rendered tallow with caustic lye into cleansing Hygiene Soap.',
  },
  {
    inputs: ['mfg:glass_fiber', 'mfg:epoxy_resin'],
    processKind: 'press_laminate',
    minTempC: 20,
    maxTempC: 160,
    resultKey: 'adv:fiberglass_composite',
    explanation: 'Laminated E-glass fibers in cured epoxy resin into corrosion-proof Fiberglass Composite.',
  },
  {
    inputs: ['adv:carbon_fiber', 'mfg:epoxy_resin'],
    processKind: 'press_laminate',
    minTempC: 60,
    maxTempC: 190,
    resultKey: 'adv:cfrp_composite',
    explanation: 'Autoclave-cured carbon fiber tow in epoxy matrix into aerospace Carbon-Fiber Laminate.',
  },
  {
    inputs: ['voxel:silicon_wafer', 'geo:borax'],
    processKind: 'dope_semiconductor',
    minTempC: 900,
    maxTempC: 1250,
    resultKey: 'adv:doped_silicon',
    explanation: 'Diffused boron dopant into crystalline silicon wafer to form functional semiconductor junctions.',
  },
  {
    inputs: ['metal:aluminum', 'metal:copper'],
    processKind: 'alloy',
    minTempC: 680,
    resultKey: 'metal:duralumin',
    explanation: 'Precipitation-hardened aluminum with copper into lightweight Aerospace Aluminum.',
  },
  {
    inputs: ['metal:copper', 'metal:nickel'],
    processKind: 'alloy',
    minTempC: 1250,
    resultKey: 'metal:cupronickel',
    explanation: 'Fused copper and nickel into biofouling-resistant Marine Cupronickel.',
  },
  {
    inputs: ['metal:tungsten', 'geo:graphite'],
    processKind: 'kiln_fire',
    minTempC: 1450,
    resultKey: 'metal:tungsten_carbide',
    explanation: 'Carburized tungsten with graphite carbon into ultra-hard Cemented Tungsten Carbide.',
  },
  {
    inputs: ['bio:oak_timber', 'bio:oak_timber'],
    processKind: 'pyrolysis',
    minTempC: 380,
    maxTempC: 650,
    resultKey: 'voxel:charcoal',
    explanation: 'Slow low-oxygen pyrolysis converted hardwood oak into clean high-heat Charcoal.',
  },
];

function pairMatches(a: string, b: string, ruleInputs: [string, string]): boolean {
  return (a === ruleInputs[0] && b === ruleInputs[1]) || (a === ruleInputs[1] && b === ruleInputs[0]);
}

/**
 * Evaluates a physically constrained combination or processing trial of two materials.
 * Always enforces real physical limits: ignition/charring, melting temperature, brittleness,
 * phase compatibility, and toxicity hazards.
 */
export function evaluateMaterialCombination(
  matKeyA: string,
  matKeyB: string,
  processKind: MaterialProcessKind,
  furnaceTempC: number,
  extraCatalog?: Record<string, RichMaterialSpec>
): MaterialCombinationOutcome {
  const catalog = extraCatalog ? { ...RICH_MATERIAL_CATALOG, ...extraCatalog } : RICH_MATERIAL_CATALOG;
  const matA = catalog[matKeyA];
  const matB = catalog[matKeyB];

  if (!matA || !matB) {
    return {
      success: false,
      processKind,
      inputKeys: [matKeyA, matKeyB],
      furnaceTempC,
      resultMaterialKey: null,
      resultMaterialName: null,
      hazardWarning: null,
      failureCategory: 'unknown_material',
      reason: `Unrecognized material input (${!matA ? matKeyA : matKeyB}).`,
    };
  }

  const maxToxicity = Math.max(matA.toxicity, matB.toxicity);
  const hazardWarning =
    maxToxicity >= 0.45
      ? `Toxic vapor/dust hazard detected from ${matA.toxicity >= matB.toxicity ? matA.name : matB.name} (toxicity ${Math.round(maxToxicity * 100)}%).`
      : null;

  // 1. Check canonical curated rules first — still strictly enforcing their thermal bounds!
  const canonical = CANONICAL_COMBINATIONS.find(
    (r) => r.processKind === processKind && pairMatches(matKeyA, matKeyB, r.inputs)
  );
  if (canonical) {
    if (furnaceTempC < canonical.minTempC) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'insufficient_heat',
        reason: `${processKind} of ${matA.name} + ${matB.name} requires at least ${canonical.minTempC}°C (provided ${furnaceTempC}°C).`,
      };
    }
    if (canonical.maxTempC !== undefined && furnaceTempC > canonical.maxTempC) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'thermal_charring_or_fire',
        reason: `Temperature ${furnaceTempC}°C exceeded safe upper limit (${canonical.maxTempC}°C) for ${processKind} of ${matA.name} + ${matB.name}, scorching or degrading the batch.`,
      };
    }
    const res = catalog[canonical.resultKey];
    return {
      success: true,
      processKind,
      inputKeys: [matKeyA, matKeyB],
      furnaceTempC,
      resultMaterialKey: canonical.resultKey,
      resultMaterialName: res?.name ?? canonical.resultKey,
      hazardWarning,
      failureCategory: null,
      reason: canonical.explanation,
      emergentProperties: res
        ? {
            densityKgM3: res.densityKgM3,
            tensileStrengthMPa: res.tensileStrengthMPa,
            hardnessMohs: res.hardnessMohs,
            corrosionResistance: res.corrosionResistance,
            thermalConductivity: res.thermalConductivity,
          }
        : undefined,
    };
  }

  // 2. Physical constraint checks for open-ended / emergent combinations
  if (processKind !== 'pyrolysis') {
    for (const m of [matA, matB]) {
      if (m.flammability >= 0.55 && m.ignitionPointC !== null && furnaceTempC >= m.ignitionPointC + 20) {
        return {
          success: false,
          processKind,
          inputKeys: [matKeyA, matKeyB],
          furnaceTempC,
          resultMaterialKey: null,
          resultMaterialName: null,
          hazardWarning: `Combustion/charring risk: ${m.name} ignited at ${furnaceTempC}°C (ignition ${m.ignitionPointC}°C).`,
          failureCategory: 'thermal_charring_or_fire',
          reason: `${m.name} charred and caught fire at ${furnaceTempC}°C (ignition point ${m.ignitionPointC}°C) during ${processKind}.`,
        };
      }
    }
  }

  if (processKind === 'weave') {
    if (matA.ductility < 0.45 || matB.ductility < 0.45 || matA.hardnessMohs > 3.5 || matB.hardnessMohs > 3.5) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'brittle_fracture',
        reason: `Cannot weave rigid or brittle materials (${matA.name}, ${matB.name}); flexible fibrous materials with ductility >= 0.45 are required.`,
      };
    }
  }

  if (processKind === 'alloy' || processKind === 'smelt') {
    const validMetalOrOre = (m: RichMaterialSpec) =>
      m.family === 'metal_alloy' || m.tags.includes('ore') || m.tags.includes('fuel') || m.tags.includes('flux') || m.key === 'geo:graphite';
    if (!validMetalOrOre(matA) || !validMetalOrOre(matB)) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'incompatible_phases',
        reason: `${matA.name} and ${matB.name} are metallurgically incompatible for ${processKind}.`,
      };
    }
    const meltValues = [matA.meltingPointC, matB.meltingPointC].filter((v): v is number => v !== null && v > 100);
    const requiredHeat = meltValues.length > 0 ? Math.round(Math.min(...meltValues) * 0.85) : 950;
    if (furnaceTempC < requiredHeat) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'insufficient_heat',
        reason: `Furnace temperature ${furnaceTempC}°C is too low to fuse ${matA.name} + ${matB.name} (minimum ${requiredHeat}°C).`,
      };
    }
  }

  if (processKind === 'kiln_fire') {
    if (furnaceTempC < 650) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'insufficient_heat',
        reason: `Kiln temperature ${furnaceTempC}°C is below ceramic sintering threshold (650°C).`,
      };
    }
    if (matA.family === 'biological' || matB.family === 'biological') {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'thermal_charring_or_fire',
        reason: `Organic material burned away inside the ${furnaceTempC}°C kiln.`,
      };
    }
  }

  if (processKind === 'press_laminate') {
    if (matA.state === 'gas' || matB.state === 'gas') {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'incompatible_phases',
        reason: `Cannot press-laminate a gas phase material.`,
      };
    }
    const hasBinderOrMatrix =
      matA.tags.includes('adhesive') ||
      matB.tags.includes('adhesive') ||
      matA.tags.includes('composite_matrix') ||
      matB.tags.includes('composite_matrix') ||
      matA.tags.includes('binder') ||
      matB.tags.includes('binder') ||
      (matA.family === 'metal_alloy' && matB.family === 'metal_alloy');
    if (!hasBinderOrMatrix) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: 'incompatible_phases',
        reason: `Laminating ${matA.name} and ${matB.name} failed to bond cleanly: requires an adhesive, resin matrix, mineral binder, or compatible metal cladding.`,
      };
    }
  }

  if (processKind === 'dope_semiconductor') {
    const hasSemi = matA.tags.includes('semiconductor') || matB.tags.includes('semiconductor');
    if (!hasSemi || furnaceTempC < 750) {
      return {
        success: false,
        processKind,
        inputKeys: [matKeyA, matKeyB],
        furnaceTempC,
        resultMaterialKey: null,
        resultMaterialName: null,
        hazardWarning,
        failureCategory: hasSemi ? 'insufficient_heat' : 'process_mismatch',
        reason: hasSemi
          ? `Diffusion doping requires >= 750°C (provided ${furnaceTempC}°C).`
          : `Neither ${matA.name} nor ${matB.name} is a crystalline semiconductor substrate.`,
      };
    }
  }

  // Emergent physically valid composite/alloy synthesis!
  const sortedKeys = [matKeyA, matKeyB].sort();
  const emergentKey = `emergent:${processKind}:${sortedKeys[0].replace(/[^a-z0-9]/gi, '_')}_${sortedKeys[1].replace(/[^a-z0-9]/gi, '_')}`;
  const shortA = matA.name.split(' ')[0];
  const shortB = matB.name.split(' ')[0];
  const suffix =
    processKind === 'alloy' || processKind === 'smelt'
      ? 'Alloy'
      : processKind === 'weave'
      ? 'Blended Weave'
      : processKind === 'kiln_fire'
      ? 'Sintered Ceramic'
      : processKind === 'mix_mortar'
      ? 'Mortar Composite'
      : 'Composite';
  const emergentName = `${shortA}-${shortB} ${suffix}`;

  const densityKgM3 = Math.round((matA.densityKgM3 + matB.densityKgM3) * 0.52);
  const tensileStrengthMPa = Number((Math.max(matA.tensileStrengthMPa, matB.tensileStrengthMPa) * 1.12).toFixed(1));
  const hardnessMohs = Number(Math.min(9.8, (matA.hardnessMohs * 0.6 + matB.hardnessMohs * 0.4) * 1.08).toFixed(2));
  const corrosionResistance = Number(Math.min(0.99, Math.max(matA.corrosionResistance, matB.corrosionResistance) * 1.04).toFixed(2));
  const thermalConductivity = Number(((matA.thermalConductivity + matB.thermalConductivity) * 0.48).toFixed(2));

  return {
    success: true,
    processKind,
    inputKeys: [matKeyA, matKeyB],
    furnaceTempC,
    resultMaterialKey: emergentKey,
    resultMaterialName: emergentName,
    hazardWarning,
    failureCategory: null,
    reason: `Successfully synthesized emergent ${emergentName} via ${processKind} at ${furnaceTempC}°C.`,
    emergentProperties: {
      densityKgM3,
      tensileStrengthMPa,
      hardnessMohs,
      corrosionResistance,
      thermalConductivity,
    },
  };
}

/**
 * Tracks per-clan material discovery, physical property testing, and emergent composites.
 * Single authoritative material-knowledge store owned by SimulationEngine.
 */
export class MaterialDiscoverySystem {
  public discoveredByClan: Map<string, Set<string>> = new Map();
  public testedPropertiesByClan: Map<string, Set<string>> = new Map();
  public emergentMaterials: Map<string, RichMaterialSpec> = new Map();
  public experiments: MaterialExperimentRecord[] = [];
  private nextExpSeq = 1;

  public getCatalogCount(): number {
    return ALL_RICH_MATERIAL_KEYS.length + this.emergentMaterials.size;
  }

  public getMaterialSpec(key: string): RichMaterialSpec | null {
    return RICH_MATERIAL_CATALOG[key] ?? this.emergentMaterials.get(key) ?? null;
  }

  public seedClanInitialMaterials(clanId: string, voxelMaterialIds: MaterialId[]): void {
    let set = this.discoveredByClan.get(clanId);
    if (!set) {
      set = new Set();
      this.discoveredByClan.set(clanId, set);
    }
    for (const id of voxelMaterialIds) {
      const spec = getRichMaterialForVoxelId(id);
      if (spec) set.add(spec.key);
    }
    // Every clan starts with direct sensory familiarity with local natural basics they physically touch
    for (const naturalKey of ['geo:flint', 'geo:limestone', 'bio:oak_timber', 'bio:flax_fiber', 'bio:pine_resin']) {
      set.add(naturalKey);
    }
  }

  public discoverMaterial(clanId: string, matKey: string): boolean {
    if (!this.getMaterialSpec(matKey)) return false;
    let set = this.discoveredByClan.get(clanId);
    if (!set) {
      set = new Set();
      this.discoveredByClan.set(clanId, set);
    }
    if (set.has(matKey)) return false;
    set.add(matKey);
    return true;
  }

  public markPropertiesTested(clanId: string, matKey: string): void {
    this.discoverMaterial(clanId, matKey);
    let set = this.testedPropertiesByClan.get(clanId);
    if (!set) {
      set = new Set();
      this.testedPropertiesByClan.set(clanId, set);
    }
    set.add(matKey);
  }

  public getDiscoveredForClan(clanId: string): string[] {
    return Array.from(this.discoveredByClan.get(clanId) ?? []);
  }

  public hasDiscovered(clanId: string, matKey: string): boolean {
    return this.discoveredByClan.get(clanId)?.has(matKey) ?? false;
  }

  public runCombinationExperiment(params: {
    clanId: string;
    agentId: string;
    agentName: string;
    day: number;
    matKeyA: string;
    matKeyB: string;
    processKind: MaterialProcessKind;
    furnaceTempC: number;
  }): { outcome: MaterialCombinationOutcome; record: MaterialExperimentRecord } {
    const extraCatalog: Record<string, RichMaterialSpec> = {};
    for (const [k, v] of this.emergentMaterials.entries()) extraCatalog[k] = v;

    const outcome = evaluateMaterialCombination(
      params.matKeyA,
      params.matKeyB,
      params.processKind,
      params.furnaceTempC,
      extraCatalog
    );

    this.markPropertiesTested(params.clanId, params.matKeyA);
    this.markPropertiesTested(params.clanId, params.matKeyB);

    if (outcome.success && outcome.resultMaterialKey) {
      if (!RICH_MATERIAL_CATALOG[outcome.resultMaterialKey] && !this.emergentMaterials.has(outcome.resultMaterialKey)) {
        const matA = this.getMaterialSpec(params.matKeyA);
        const matB = this.getMaterialSpec(params.matKeyB);
        const props = outcome.emergentProperties;
        const spec: RichMaterialSpec = {
          key: outcome.resultMaterialKey,
          name: outcome.resultMaterialName ?? outcome.resultMaterialKey,
          family: params.processKind === 'alloy' || params.processKind === 'smelt' ? 'metal_alloy' : 'manufactured',
          subfamily: `emergent_${params.processKind}`,
          state: 'composite',
          eraTier: Math.min(6, Math.max(matA?.eraTier ?? 1, matB?.eraTier ?? 1) + 1),
          densityKgM3: props?.densityKgM3 ?? 2000,
          hardnessMohs: props?.hardnessMohs ?? 4.5,
          tensileStrengthMPa: props?.tensileStrengthMPa ?? 120,
          compressiveStrengthMPa: Number(((props?.tensileStrengthMPa ?? 120) * 1.35).toFixed(1)),
          ductility: Number((((matA?.ductility ?? 0.3) + (matB?.ductility ?? 0.3)) * 0.5).toFixed(2)),
          thermalConductivity: props?.thermalConductivity ?? 2.0,
          electricalConductivity: Number(Math.max(matA?.electricalConductivity ?? 0.02, matB?.electricalConductivity ?? 0.02).toFixed(2)),
          meltingPointC: Math.max(matA?.meltingPointC ?? 0, matB?.meltingPointC ?? 0) || null,
          ignitionPointC: null,
          flammability: Number(Math.min(matA?.flammability ?? 0.2, matB?.flammability ?? 0.2).toFixed(2)),
          toxicity: Number(Math.max(matA?.toxicity ?? 0, matB?.toxicity ?? 0).toFixed(2)),
          corrosionResistance: props?.corrosionResistance ?? 0.85,
          waterResistance: Number(Math.max(matA?.waterResistance ?? 0.7, matB?.waterResistance ?? 0.7).toFixed(2)),
          acousticInsulation: 0.55,
          opticalTransmittance: 0,
          perishabilityDays: null,
          workability: 0.65,
          energyDensityMJPerKg: 0,
          tags: ['emergent', params.processKind],
          constituents: [params.matKeyA, params.matKeyB],
          description: outcome.reason,
        };
        this.emergentMaterials.set(spec.key, spec);
      }
      this.discoverMaterial(params.clanId, outcome.resultMaterialKey);
      this.markPropertiesTested(params.clanId, outcome.resultMaterialKey);
    }

    const record: MaterialExperimentRecord = {
      id: `mat_exp_${this.nextExpSeq++}`,
      day: params.day,
      clanId: params.clanId,
      agentId: params.agentId,
      agentName: params.agentName,
      processKind: params.processKind,
      inputKeys: [params.matKeyA, params.matKeyB],
      furnaceTempC: params.furnaceTempC,
      success: outcome.success,
      resultMaterialKey: outcome.resultMaterialKey,
      resultMaterialName: outcome.resultMaterialName,
      failureCategory: outcome.failureCategory,
      reason: outcome.reason,
      hazardWarning: outcome.hazardWarning,
    };
    this.experiments.unshift(record);
    if (this.experiments.length > 200) this.experiments.pop();
    return { outcome, record };
  }

  public getSummary() {
    const byFamily: Record<MaterialFamily, number> = {
      geological: 0,
      biological: 0,
      metal_alloy: 0,
      manufactured: 0,
      advanced: 0,
    };
    for (const m of Object.values(RICH_MATERIAL_CATALOG)) byFamily[m.family]++;
    for (const m of this.emergentMaterials.values()) byFamily[m.family]++;

    const allDiscovered = new Set<string>();
    const clanDiscoveryCounts: Record<string, number> = {};
    for (const [cid, set] of this.discoveredByClan.entries()) {
      clanDiscoveryCounts[cid] = set.size;
      for (const k of set) allDiscovered.add(k);
    }
    return {
      totalCatalogMaterials: this.getCatalogCount(),
      baseCatalogMaterials: ALL_RICH_MATERIAL_KEYS.length,
      emergentMaterialsCount: this.emergentMaterials.size,
      totalUniqueDiscovered: allDiscovered.size,
      byFamily,
      clanDiscoveryCounts,
      totalExperiments: this.experiments.length,
      successfulExperiments: this.experiments.filter((e) => e.success).length,
      failedExperiments: this.experiments.filter((e) => !e.success).length,
      recentExperiments: this.experiments.slice(0, 20),
    };
  }

  public exportState(): SerializedMaterialDiscoveryState {
    const discoveredByClan: Record<string, string[]> = {};
    for (const [cid, set] of this.discoveredByClan.entries()) discoveredByClan[cid] = Array.from(set);
    const testedPropertiesByClan: Record<string, string[]> = {};
    for (const [cid, set] of this.testedPropertiesByClan.entries()) testedPropertiesByClan[cid] = Array.from(set);
    return {
      discoveredByClan,
      testedPropertiesByClan,
      emergentMaterials: Array.from(this.emergentMaterials.values()),
      experiments: JSON.parse(JSON.stringify(this.experiments)),
      nextExpSeq: this.nextExpSeq,
    };
  }

  public importState(data?: SerializedMaterialDiscoveryState | null): void {
    this.discoveredByClan.clear();
    this.testedPropertiesByClan.clear();
    this.emergentMaterials.clear();
    this.experiments = [];
    this.nextExpSeq = 1;
    if (!data) return;

    for (const [cid, arr] of Object.entries(data.discoveredByClan ?? {})) {
      if (Array.isArray(arr)) this.discoveredByClan.set(cid, new Set(arr));
    }
    for (const [cid, arr] of Object.entries(data.testedPropertiesByClan ?? {})) {
      if (Array.isArray(arr)) this.testedPropertiesByClan.set(cid, new Set(arr));
    }
    for (const m of data.emergentMaterials ?? []) {
      if (m && m.key) this.emergentMaterials.set(m.key, { ...m });
    }
    this.experiments = Array.isArray(data.experiments) ? JSON.parse(JSON.stringify(data.experiments)) : [];
    this.nextExpSeq = Number(data.nextExpSeq ?? this.experiments.length + 1);
  }
}
