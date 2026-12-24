/**
 * Living Knowledge Graph Catalog (128+ Connected Concepts across 12 Disciplines).
 *
 * Bridges all 32 core KnowledgeId entries directly into the living graph and expands
 * with 96 deeper prerequisite-linked concepts spanning survival, agriculture, forestry,
 * geology/mining, metallurgy, ceramics/glass, textiles/craft, architecture, mechanics,
 * hydraulics, chemistry/medicine, and science/energy/computing.
 *
 * Owned exclusively by KnowledgeSystem (single source of truth).
 */

import type { KnowledgeId } from './knowledge';

export type KnowledgeDiscipline =
  | 'survival'
  | 'agriculture'
  | 'forestry'
  | 'geology_mining'
  | 'metallurgy'
  | 'ceramics_glass'
  | 'textiles_craft'
  | 'architecture'
  | 'mechanics'
  | 'hydraulics'
  | 'chemistry_medicine'
  | 'science_energy';

export type MasteryLevel = 'familiarity' | 'theoretical' | 'practical' | 'able_to_teach';

export interface KnowledgeConceptNode {
  id: string;
  name: string;
  discipline: KnowledgeDiscipline;
  /** Optional direct link to a core KnowledgeId */
  coreKnowledgeId?: KnowledgeId;
  prerequisites: string[];
  materialKeys: string[];
  eraTier: number; // 0..6
  difficulty: number; // 0.1..1.0
  /** Higher = slower decay when unpracticed (0.1..1.0) */
  retentionFactor: number;
  capabilityUnlock: string;
  description: string;
}

export interface ConceptMasteryRecord {
  conceptId: string;
  level: MasteryLevel;
  /** Continuous mastery score 0..100 (0-24 familiarity, 25-54 theoretical, 55-84 practical, 85-100 able_to_teach) */
  score: number;
  lastPracticedDay: number;
  learnedDay: number;
  learnedFromId: string | null;
  timesPracticed: number;
  timesTaught: number;
}

export function masteryLevelFromScore(score: number): MasteryLevel {
  if (score >= 85) return 'able_to_teach';
  if (score >= 55) return 'practical';
  if (score >= 25) return 'theoretical';
  return 'familiarity';
}

export function masteryRank(level: MasteryLevel): number {
  switch (level) {
    case 'familiarity':
      return 1;
    case 'theoretical':
      return 2;
    case 'practical':
      return 3;
    case 'able_to_teach':
      return 4;
  }
}

type CompactConceptRow = [
  id: string,
  name: string,
  discipline: KnowledgeDiscipline,
  prerequisites: string[],
  materialKeys: string[],
  eraTier: number,
  difficulty: number,
  capabilityUnlock: string,
  description: string,
  coreKnowledgeId?: KnowledgeId
];

const CONCEPT_ROWS: CompactConceptRow[] = [
  // === 1. SURVIVAL & ECOLOGY (11) ===
  ['foraging_lore', 'Seasonal Foraging Lore', 'survival', [], ['voxel:berries', 'voxel:wild_plant'], 0, 0.18, 'Safe edible foraging', 'Recognizing edible wild plants, roots, and fruiting cycles.', 'foraging_lore'],
  ['animal_observation', 'Wildlife Tracking & Habits', 'survival', [], ['voxel:raw_meat'], 0, 0.2, 'Tracking & danger cues', 'Understanding wildlife migration, grazing, and predator patterns.', 'animal_observation'],
  ['fishing_lore', 'River & Coastal Fishing Lore', 'survival', ['animal_observation'], ['voxel:raw_fish', 'voxel:wood'], 0, 0.26, 'Sustainable river fishing', 'Reading currents and shoals for spear, weir, and net fishing.', 'fishing_lore'],
  ['ember_preservation', 'Ember Preservation', 'survival', [], ['voxel:branches'], 0, 0.24, 'Live hearth transport', 'Banking dry tinder and embers to carry fire across terrain.', 'ember_preservation'],
  ['fire_making', 'Controlled Fire Making', 'survival', ['ember_preservation'], ['voxel:branches', 'geo:flint'], 0, 0.36, 'On-demand ignition', 'Creating fire deliberately through bow-drill friction or flint spark.', 'fire_making'],
  ['hearth_cooking', 'Hearth Cooking', 'survival', ['fire_making'], ['voxel:firewood', 'voxel:raw_meat'], 0, 0.32, 'Higher calorie extraction', 'Roasting, simmering, and baking food for safer nutrition.', 'hearth_cooking'],
  ['fire_safety', 'Stone Hearths & Firebreaks', 'survival', ['fire_making', 'stone_knapping'], ['voxel:raw_stone', 'voxel:water'], 0, 0.42, 'Safe domestic hearths', 'Containing flames with stone rings and cleared firebreaks.', 'fire_safety'],
  ['food_preservation', 'Smoking, Drying & Salting', 'survival', ['hearth_cooking'], ['voxel:firewood', 'voxel:salt'], 1, 0.46, 'Long-term winter rations', 'Dehydrating and curing proteins and fruit to slash spoilage.', 'food_preservation'],
  ['c:water_purification', 'Boiling & Charcoal Filtration', 'survival', ['hearth_cooking', 'charcoal_burning'], ['voxel:water', 'mfg:charcoal_filter'], 1, 0.44, 'Clean potable water', 'Eliminating waterborne pathogens through boiling and carbon beds.'],
  ['c:cold_weather_shelter', 'Thermal Insulation & Drafting', 'survival', ['timber_framing', 'fire_safety'], ['bio:wool_broadcloth', 'bio:cork_bark'], 1, 0.42, 'Winter exposure resistance', 'Eliminating drafts and layering insulation to survive deep frost.'],
  ['c:expedition_navigation', 'Wayfinding & Compass Surveying', 'survival', ['astronomy_calendar'], ['metal:alnico_magnet', 'mfg:parchment_paper'], 2, 0.56, 'Long-range exploration', 'Charting landmarks, solar azimuths, and magnetic bearings for safe expeditions.'],

  // === 2. AGRICULTURE & HUSBANDRY (12) ===
  ['seed_cultivation', 'Seed Cultivation & Tilling', 'agriculture', ['foraging_lore'], ['voxel:seeds', 'voxel:fertile_soil'], 0, 0.3, 'Planned crop fields', 'Tilling soil, sowing selected seeds, and weeding reliable harvests.', 'seed_cultivation'],
  ['composting', 'Manure & Leaf Composting', 'agriculture', ['seed_cultivation'], ['voxel:leaves', 'bio:compost_humus'], 0, 0.38, 'Soil fertility renewal', 'Cycling organic refuse and manure back into living topsoil.', 'composting'],
  ['irrigation', 'Channel Irrigation', 'agriculture', ['seed_cultivation', 'timber_framing'], ['voxel:water', 'voxel:raw_stone'], 1, 0.54, 'Drought-proof farming', 'Guiding river and well water through graded ditches to farm beds.', 'irrigation'],
  ['orchard_grafting', 'Orchard Grafting & Pruning', 'agriculture', ['seed_cultivation', 'composting'], ['voxel:seeds', 'voxel:fruit'], 1, 0.48, 'Perennial fruit harvests', 'Propagating superior fruit trees across sheltered clan orchards.', 'orchard_grafting'],
  ['animal_domestication', 'Animal Domestication & Husbandry', 'agriculture', ['animal_observation', 'timber_framing'], ['voxel:wood', 'voxel:grain'], 1, 0.46, 'Livestock milk, eggs & wool', 'Breeding calm herds inside enclosures for renewable protein and fiber.', 'animal_domestication'],
  ['c:crop_rotation', 'Three-Field Legume Rotation', 'agriculture', ['seed_cultivation', 'composting'], ['voxel:legumes', 'voxel:grain'], 1, 0.48, 'Nitrogen-restoring yields', 'Alternating cereals with nitrogen-fixing legumes to prevent soil exhaustion.'],
  ['c:selective_breeding', 'Selective Seed & Herd Breeding', 'agriculture', ['seed_cultivation', 'animal_domestication'], ['voxel:grain', 'voxel:seeds'], 2, 0.54, 'Higher-yield cultivars', 'Choosing heaviest grain heads and healthiest stock across generations.'],
  ['c:grain_milling', 'Rotary Quern & Water Milling', 'agriculture', ['seed_cultivation', 'c:rotary_mechanisms'], ['voxel:grain', 'bio:wheat_flour'], 2, 0.52, 'Efficient flour staples', 'Grinding cereal grain mechanically into shelf-stable baking flour.'],
  ['c:fermentation_dairy', 'Dairy Cheesemaking & Fermentation', 'agriculture', ['animal_domestication', 'food_preservation'], ['voxel:milk', 'bio:aged_cheese'], 1, 0.44, 'Preserved dairy protein', 'Culturing milk and grain with yeasts and rennet for dense winter nutrition.'],
  ['c:greenhouse_agronomy', 'Protected Microclimate Cultivation', 'agriculture', ['glassmaking', 'irrigation'], ['mfg:soda_lime_glass', 'voxel:fertile_soil'], 2, 0.64, 'Year-round frost-free crops', 'Extending growing seasons indoors with glazed solar trapping.'],
  ['c:mineral_fertilization', 'Phosphate & Potash Soil Chemistry', 'agriculture', ['c:crop_rotation', 'c:inorganic_chemistry'], ['geo:phosphate_rock', 'geo:potash'], 3, 0.68, 'Industrial crop yields', 'Amending fields with mined phosphate, potash, and fixed nitrogen.'],
  ['c:precision_hydroponics', 'Controlled-Environment Hydroponics', 'agriculture', ['c:greenhouse_agronomy', 'c:mineral_fertilization'], ['adv:hydrogel_biomatrix', 'mfg:polyethylene'], 5, 0.84, 'Ultra-compact high-yield food', 'Recirculating mineral-balanced water loops maximizing calories per square meter.'],

  // === 3. FORESTRY & BIOMATERIALS (9) ===
  ['c:sustainable_silviculture', 'Coppicing & Replanting Forestry', 'forestry', ['foraging_lore', 'seed_cultivation'], ['voxel:sapling', 'bio:oak_timber'], 1, 0.36, 'Renewable timber supply', 'Harvesting coppice poles and replanting saplings to avoid deforestation.'],
  ['c:timber_seasoning', 'Kiln & Air Timber Seasoning', 'forestry', ['timber_framing'], ['bio:oak_timber', 'bio:cedar_timber'], 1, 0.4, 'Warp-free structural beams', 'Drying felled timber to controlled moisture for durable joinery.'],
  ['charcoal_burning', 'Earth-Mound Charcoal Pyrolysis', 'forestry', ['fire_safety'], ['voxel:wood', 'voxel:charcoal'], 1, 0.58, 'High-heat metallurgical fuel', 'Slow low-oxygen charring of hardwood into smokeless high-energy charcoal.', 'charcoal_burning'],
  ['c:resin_distillation', 'Pine Pitch & Birch Tar Extraction', 'forestry', ['fire_making'], ['bio:pine_resin', 'bio:birch_tar'], 1, 0.42, 'Waterproof adhesives & caulking', 'Dry-distilling conifer resin and bark into waterproof ship pitch and glue.'],
  ['c:laminated_timber', 'Plywood & Glulam Engineered Wood', 'forestry', ['c:timber_seasoning', 'c:resin_distillation'], ['mfg:plywood', 'mfg:glulam_beam'], 3, 0.66, 'Long-span mega-timber frames', 'Cross-laminating bonded timber plies for massive scale-adapted roofs.'],
  ['c:papermaking', 'Cellulose Pulping & Papermaking', 'forestry', ['record_keeping', 'fiber_cordage'], ['mfg:parchment_paper', 'bio:reed_thatch'], 2, 0.56, 'Mass archival media', 'Beating plant fibers into flat drying screens for books and blueprints.'],
  ['c:natural_rubber_tapping', 'Latex Tapping & Vulcanization', 'forestry', ['c:resin_distillation', 'c:inorganic_chemistry'], ['bio:natural_latex', 'mfg:vulcanized_rubber'], 3, 0.68, 'Elastic tires, seals & hoses', 'Cross-linking rubber sap with sulfur for heat-stable gaskets and wheels.'],
  ['c:biochar_soil', 'Pyrolytic Biochar Carbon Sequestration', 'forestry', ['charcoal_burning', 'composting'], ['voxel:charcoal', 'bio:compost_humus'], 2, 0.52, 'Moisture-locking fertile soil', 'Inoculating porous charcoal with compost to stabilize dry soils permanently.'],
  ['c:engineered_biopolymers', 'Mycelium & Bioplastic Fabrication', 'forestry', ['c:organic_polymer_chem'], ['adv:mycelium_panel', 'adv:bioplastic_pla'], 5, 0.82, 'Grown sustainable composites', 'Culturing fungal panels and fermenting starch bioplastics for circular industry.'],

  // === 4. GEOLOGY & MINING (10) ===
  ['stone_knapping', 'Stone Tool Knapping', 'geology_mining', [], ['voxel:raw_stone', 'geo:flint'], 0, 0.22, 'Sharp stone blades & axes', 'Fracturing flint, obsidian, and dense stone into reliable tools.', 'stone_knapping'],
  ['c:mineral_prospecting', 'Strata & Ore Vein Prospecting', 'geology_mining', ['stone_knapping'], ['voxel:copper_ore', 'voxel:iron_ore'], 1, 0.44, 'Targeted ore discovery', 'Reading outcrop colors, river pebbles, and bedrock seams to locate rich ores.'],
  ['c:quarry_wedging', 'Feather-and-Wedge Stone Quarrying', 'geology_mining', ['stone_knapping', 'timber_framing'], ['geo:granite', 'geo:limestone'], 1, 0.46, 'Dressed monumental masonry', 'Splitting uniform architectural blocks along natural bedding planes.'],
  ['c:timbered_shaft_mining', 'Braced Tunnel & Shaft Mining', 'geology_mining', ['c:mineral_prospecting', 'timber_framing'], ['voxel:coal', 'bio:oak_timber'], 2, 0.58, 'Deep underground seams', 'Shoring mine galleries with timber bents, ladders, and drainage sumps.'],
  ['c:mine_ventilation', 'Forced Air & Dewatering Mining', 'geology_mining', ['c:timbered_shaft_mining', 'hydraulic_engineering'], ['voxel:coal', 'metal:cast_iron'], 3, 0.68, 'Safe deep-crust extraction', 'Pumping groundwater and circulating fresh air through deep ore shafts.'],
  ['c:ore_beneficiation', 'Crushing, Washing & Flotation', 'geology_mining', ['c:mineral_prospecting', 'c:rotary_mechanisms'], ['geo:galena', 'geo:sphalerite'], 2, 0.56, 'High-yield ore concentrates', 'Separating dense metal sulfides from waste gangue before smelting.'],
  ['c:explosive_quarrying', 'Controlled Blasting Excavation', 'geology_mining', ['c:quarry_wedging', 'c:inorganic_chemistry'], ['mfg:black_powder', 'geo:saltpeter'], 2, 0.64, 'Rapid rock tunneling', 'Drilling bore charges to cut mountain passes and deep quarries safely.'],
  ['c:hydrocarbon_drilling', 'Petroleum & Gas Well Drilling', 'geology_mining', ['c:mine_ventilation', 'c:steelmaking'], ['voxel:crude_oil', 'voxel:natural_gas'], 4, 0.76, 'Liquid fuel & petrochemical base', 'Cased rotary drilling into pressurized hydrocarbon reservoirs.'],
  ['c:rare_metal_extraction', 'Rare-Earth & Lithium Refining', 'geology_mining', ['c:ore_beneficiation', 'c:electrochemistry'], ['geo:lithium_brine', 'geo:rare_earth_ore'], 5, 0.84, 'High-tech magnet & battery ores', 'Solvent extraction and ion exchange for lithium, cobalt, and lanthanides.'],
  ['c:precision_abrasives', 'Corundum & Diamond Machining', 'geology_mining', ['c:mineral_prospecting', 'c:machine_tools'], ['geo:corundum', 'geo:diamond_grit'], 4, 0.78, 'Micron-tolerance hard grinding', 'Using ultra-hard minerals to grind hardened steel, optics, and drill bits.'],

  // === 5. METALLURGY & MATERIALS ENGINEERING (12) ===
  ['metallurgy_smelting', 'Copper Ore Smelting & Casting', 'metallurgy', ['kiln_firing', 'stone_knapping'], ['voxel:copper_ore', 'metal:copper'], 2, 0.7, 'Cast metal tools & hardware', 'Reducing green copper ore in charcoal furnaces to pour solid metal castings.', 'metallurgy_smelting'],
  ['c:bronze_alloying', 'Tin-Copper Bronze Alloying', 'metallurgy', ['metallurgy_smelting'], ['metal:copper', 'metal:tin', 'metal:tin_bronze'], 2, 0.62, 'Hard cast bronze tools & bearings', 'Blending measured tin into molten copper for superior hardness and castability.'],
  ['c:brass_precision', 'Copper-Zinc Brass Founding', 'metallurgy', ['c:bronze_alloying', 'c:ore_beneficiation'], ['metal:copper', 'metal:zinc', 'metal:brass'], 2, 0.64, 'Valves, gears & instruments', 'Co-smelting zinc ore with copper for corrosion-proof precision fittings.'],
  ['c:bloomery_iron', 'Bloomery Iron Forging', 'metallurgy', ['metallurgy_smelting', 'charcoal_burning'], ['voxel:iron_ore', 'metal:wrought_iron'], 2, 0.68, 'Forged iron implements', 'Reducing iron ore in forced-draft bloomeries and hammering out slag.'],
  ['c:blast_furnace', 'Coke-Fired Blast Furnace', 'metallurgy', ['c:bloomery_iron', 'c:coking_fuel'], ['metal:cast_iron', 'voxel:coke'], 3, 0.74, 'Mass liquid iron production', 'Continuous hot-blast iron reduction producing structural castings and pig iron.'],
  ['c:steelmaking', 'Bessemer & Crucible Steelmaking', 'metallurgy', ['c:blast_furnace'], ['metal:mild_steel', 'metal:high_carbon_steel'], 3, 0.78, 'High-tensile structural steel', 'Controlling exact carbon ratios and quench-tempering for bridges and cutting tools.'],
  ['c:galvanization_corrosion', 'Corrosion Control & Galvanizing', 'metallurgy', ['c:steelmaking', 'c:brass_precision'], ['metal:galvanized_steel', 'metal:stainless_steel'], 4, 0.76, 'Multi-decade weatherproof metal', 'Sacrificial zinc coatings and chromium passivation stopping rust.'],
  ['c:stainless_superalloys', 'Chromium-Nickel Superalloys', 'metallurgy', ['c:steelmaking', 'c:galvanization_corrosion'], ['metal:stainless_steel', 'metal:nickel_superalloy'], 4, 0.84, 'High-temp turbine & surgical steel', 'Precision alloying with Cr, Ni, and Co for extreme heat and chemical resistance.'],
  ['c:aluminum_electrolysis', 'Electrolytic Aluminum Smelting', 'metallurgy', ['electrical_science', 'c:electrochemistry'], ['geo:bauxite', 'metal:aluminum', 'metal:duralumin'], 4, 0.82, 'Lightweight transport frames', 'Hall-Heroult molten-salt electrolysis unlocking featherweight structural alloys.'],
  ['c:titanium_refining', 'Titanium & Refractory Metallurgy', 'metallurgy', ['c:stainless_superalloys', 'c:aluminum_electrolysis'], ['metal:titanium', 'metal:tungsten_carbide'], 5, 0.88, 'Aerospace & extreme-wear alloys', 'Vacuum-arc reduction of titanium and sintered tungsten carbide tooling.'],
  ['c:permanent_magnetics', 'Rare-Earth Magnet Sintering', 'metallurgy', ['c:rare_metal_extraction', 'electrical_science'], ['metal:neodymium_magnet', 'metal:silicon_steel'], 5, 0.86, 'Compact high-efficiency motors', 'Powder-metallurgy alignment of ultra-strong permanent magnets.'],
  ['c:composite_lamination', 'Fiber-Matrix Structural Composites', 'metallurgy', ['c:organic_polymer_chem', 'glassmaking'], ['adv:fiberglass_composite', 'adv:cfrp_composite'], 5, 0.86, 'Ultra-strong lightweight shells', 'Autoclave curing glass and carbon fibers inside thermosetting polymer matrices.'],

  // === 6. CERAMICS, GLASS & BINDERS (10) ===
  ['pottery_shaping', 'Clay Coiling & Vessel Shaping', 'ceramics_glass', ['foraging_lore'], ['voxel:clay', 'voxel:pottery_vessel'], 0, 0.3, 'Watertight storage & cooking pots', 'Shaping wet alluvial clay into jars, bowls, and cooking vessels.', 'pottery_shaping'],
  ['kiln_firing', 'Enclosed Clay & Stone Kilns', 'ceramics_glass', ['pottery_shaping', 'charcoal_burning'], ['voxel:clay', 'mfg:terracotta'], 1, 0.62, 'High-temp vitrification & smelting', 'Domed updraft kilns trapping heat far beyond open campfires.', 'kiln_firing'],
  ['c:ceramic_glazing', 'Silicate Glazing & Stoneware', 'ceramics_glass', ['kiln_firing'], ['mfg:stoneware', 'mfg:glaze_frit'], 2, 0.56, 'Sanitary acid-proof ceramics', 'Fusing glassy mineral coats onto clay for hygienic food and chemical jars.'],
  ['c:porcelain_refractories', 'Kaolin Porcelain & Firebrick', 'ceramics_glass', ['c:ceramic_glazing', 'c:mineral_prospecting'], ['geo:kaolin_clay', 'mfg:porcelain', 'mfg:firebrick'], 2, 0.66, 'Blast-furnace linings & insulators', 'High-alumina white ceramics withstanding 1700°C kilns and high voltage.'],
  ['glassmaking', 'Kiln Silica Glassmaking', 'ceramics_glass', ['kiln_firing'], ['voxel:sand', 'mfg:soda_lime_glass'], 2, 0.68, 'Clear windows & greenhouses', 'Melting silica sand with alkali flux into transparent architectural panes.', 'glassmaking'],
  ['c:optical_glass_grinding', 'Precision Lens & Prism Optics', 'ceramics_glass', ['glassmaking', 'c:precision_abrasives'], ['mfg:optical_flint_glass', 'mfg:borosilicate_glass'], 3, 0.74, 'Microscopes, spectacles & telescopes', 'Grinding bubble-free crown and borosilicate glass to exact focal curves.'],
  ['c:lime_calcining', 'Lime Calcining & Mortar Chemistry', 'ceramics_glass', ['kiln_firing'], ['geo:limestone', 'mfg:quicklime', 'mfg:lime_plaster'], 1, 0.48, 'Durable masonry mortar & plaster', 'Kiln-burning limestone into quicklime for breathable weatherproof walls.'],
  ['c:hydraulic_concrete', 'Hydraulic Pozzolan & Portland Cement', 'ceramics_glass', ['c:lime_calcining', 'masonry_sanitation'], ['mfg:hydraulic_cement', 'mfg:portland_cement'], 2, 0.66, 'Underwater & monumental concrete', 'Formulating silicates that cure rock-hard underwater for piers, dams, and towers.'],
  ['c:technical_ceramics', 'Alumina, Zirconia & SiC Ceramics', 'ceramics_glass', ['c:porcelain_refractories', 'c:titanium_refining'], ['adv:alumina_ceramic', 'adv:silicon_carbide'], 5, 0.86, 'Thermal barriers & armor ceramics', 'Pressure-sintered oxide and carbide ceramics enduring extreme heat and abrasion.'],
  ['c:fiber_optics_photonics', 'Ultra-Pure Silica Photonics', 'ceramics_glass', ['c:optical_glass_grinding', 'c:semiconductor_physics'], ['adv:optical_fiber', 'adv:sapphire_crystal'], 5, 0.88, 'Light-speed data communications', 'Drawing defect-free silica strands transmitting multiplexed optical signals.'],

  // === 7. TEXTILES, CRAFT & ERGONOMICS (9) ===
  ['fiber_cordage', 'Plant Fiber & Cordage Twisting', 'textiles_craft', ['foraging_lore'], ['voxel:plant_fiber', 'voxel:cordage'], 0, 0.24, 'Ropes, bindings & woven baskets', 'Stripping and plying plant stalks into high-tensile cordage and lashings.', 'fiber_cordage'],
  ['wool_weaving', 'Fleece Shearing & Loom Weaving', 'textiles_craft', ['animal_domestication', 'fiber_cordage'], ['voxel:wool', 'bio:wool_broadcloth'], 1, 0.5, 'Warm woven clothing & blankets', 'Spinning sheared fleece and interlacing warp/weft threads on wooden looms.', 'wool_weaving'],
  ['c:hide_tanning', 'Tannin Leathercraft & Harnessing', 'textiles_craft', ['animal_observation'], ['voxel:hide', 'bio:oak_tannin', 'mfg:tanned_leather'], 1, 0.38, 'Durable boots, bellows & belts', 'Stabilizing raw hides with oak bark tannins into waterproof leather.'],
  ['c:bast_textiles', 'Flax Linen & Hemp Sailcloth', 'textiles_craft', ['seed_cultivation', 'fiber_cordage'], ['bio:flax_fiber', 'mfg:linen_cloth', 'mfg:hemp_canvas'], 1, 0.44, 'Breathable cloth & ship sails', 'Retting, scutching, and weaving strong stem fibers for garments and sails.'],
  ['c:natural_dyeing', 'Botanical & Mineral Vat Dyeing', 'textiles_craft', ['c:bast_textiles'], ['bio:indigo_dye', 'bio:madder_dye', 'geo:ochre'], 1, 0.42, 'Cultural identity & colorfast trade', 'Fixing plant and mineral pigments onto fibers with natural mordants.'],
  ['c:ergonomic_furniture', 'Joinery Furniture & Scale Comfort', 'textiles_craft', ['timber_framing', 'wool_weaving'], ['voxel:timber_plank', 'bio:sponge_felt'], 1, 0.44, 'Restorative beds, tables & benches', 'Crafting proportioned beds, chairs, and workbenches matching growing body sizes.'],
  ['c:mechanized_loom', 'Flying-Shuttle & Powered Weaving', 'textiles_craft', ['wool_weaving', 'c:rotary_mechanisms'], ['mfg:linen_cloth', 'metal:mild_steel'], 3, 0.64, 'High-throughput textile mills', 'Automating shed, shuttle, and take-up motions to clothe large populations.'],
  ['c:synthetic_fibers', 'Nylon & Aramid Polymer Spinning', 'textiles_craft', ['c:organic_polymer_chem', 'c:mechanized_loom'], ['mfg:nylon_fiber', 'adv:kevlar_aramid'], 4, 0.8, 'High-strength ropes & protective gear', 'Melt-spinning synthetic polyamides for ropes, parachutes, and rugged gear.'],
  ['c:precision_instrument_craft', 'Metrology & Standardized Gauges', 'textiles_craft', ['c:brass_precision', 'record_keeping'], ['metal:brass', 'metal:invars'], 3, 0.72, 'Interchangeable precision parts', 'Calibrating calipers, screws, and low-expansion standards for reliable machines.'],

  // === 8. ARCHITECTURE & URBAN ENGINEERING (10) ===
  ['timber_framing', 'Timber Framing & Joinery', 'architecture', ['stone_knapping'], ['voxel:wood', 'voxel:timber_plank'], 0, 0.3, 'Weatherproof cottages & barns', 'Mortise-and-tenon beam framing for permanent multi-room dwellings.', 'timber_framing'],
  ['masonry_sanitation', 'Stone Masonry & Bathing Drainage', 'architecture', ['stone_knapping', 'irrigation', 'timber_framing'], ['voxel:stone_brick', 'mfg:terracotta'], 2, 0.7, 'Hygienic washrooms & sewers', 'Lined stone foundations, sloped drains, and sanitary settlement layouts.', 'masonry_sanitation'],
  ['luxury_architecture', 'Courtyard & Ornamental Architecture', 'architecture', ['masonry_sanitation', 'record_keeping', 'orchard_grafting'], ['geo:marble', 'voxel:quartz'], 2, 0.82, 'Civic plazas & grand halls', 'Proportioned colonnades, courtyards, and civic monuments.', 'luxury_architecture'],
  ['c:multi_story_stairs', 'Load-Bearing Stairs & Upper Floors', 'architecture', ['timber_framing', 'c:timber_seasoning'], ['voxel:timber_stair', 'voxel:timber_ladder'], 1, 0.46, 'Multi-story family homes', 'Framing braced floor joists, safe staircases, and roof access ladders.'],
  ['c:masonry_arches', 'Voussoir Arches, Vaults & Bridges', 'architecture', ['c:quarry_wedging', 'c:lime_calcining'], ['geo:granite', 'mfg:hydraulic_cement'], 2, 0.62, 'Wide-span stone bridges & domes', 'Redirecting gravity loads into compressive stone arches over rivers and halls.'],
  ['c:scale_adaptive_architecture', 'Scale-Adaptive Giant Housing Design', 'architecture', ['c:multi_story_stairs', 'c:laminated_timber'], ['mfg:glulam_beam', 'mfg:reinforced_concrete'], 2, 0.58, 'Seamless 1x-5x doorway & ceiling scaling', 'Engineering high-clearance portals, reinforced stairs, and scaled living halls for growing inhabitants.'],
  ['c:steel_frame_skyscrapers', 'Reinforced Concrete & Steel Framing', 'architecture', ['c:steelmaking', 'c:hydraulic_concrete'], ['mfg:reinforced_concrete', 'metal:mild_steel'], 4, 0.78, 'High-density urban towers', 'Skeleton-frame load distribution supporting multi-tier civic towers.'],
  ['c:passive_thermal_design', 'Passive Solar & Aerogel Insulation', 'architecture', ['c:cold_weather_shelter', 'glassmaking'], ['mfg:mineral_wool', 'adv:phase_change_wax'], 4, 0.74, 'Near-zero-heating homes', 'Orienting glazing, thermal mass, and insulation to stabilize indoor climate year-round.'],
  ['c:urban_transit_roads', 'Graded Paved Highways & Bridges', 'architecture', ['wheel_transport', 'c:masonry_arches'], ['geo:basalt', 'mfg:asphalt_concrete'], 3, 0.64, 'Rapid inter-clan road networks', 'Crowned drained roadbeds slashing wagon and foot travel time across regions.'],
  ['c:seismic_modular_domes', 'Geodesic & Composite Mega-Domes', 'architecture', ['c:steel_frame_skyscrapers', 'c:composite_lamination'], ['adv:cfrp_composite', 'adv:smart_electrochromic'], 5, 0.88, 'Climate-controlled mega-enclosures', 'Triangulated lightweight domes enclosing whole districts against harsh weather.'],

  // === 9. MECHANICS, TRANSPORT & AUTOMATION (11) ===
  ['wheel_transport', 'Axle & Wheeled Hand Carts', 'mechanics', ['timber_framing', 'fiber_cordage'], ['voxel:wood', 'bio:ash_wood'], 1, 0.56, 'High-capacity wheeled haulage', 'Mounting solid or spoked wheels on greased axles to multiply carry loads.', 'wheel_transport'],
  ['boatbuilding', 'River Raft & Hull Boatbuilding', 'mechanics', ['timber_framing', 'fiber_cordage', 'fishing_lore'], ['bio:oak_timber', 'mfg:hemp_canvas'], 1, 0.6, 'Waterborne trade & exploration', 'Caulked planked hulls and oars opening rivers and coastlines.', 'boatbuilding'],
  ['c:rotary_mechanisms', 'Pulleys, Cams, Cranks & Gearing', 'mechanics', ['wheel_transport', 'c:timber_seasoning'], ['bio:oak_timber', 'metal:tin_bronze'], 2, 0.58, 'Mechanical advantage & mills', 'Converting rotary motion, torque, and reciprocating force across workshops.'],
  ['c:clockwork_escapement', 'Precision Escapements & Chronometers', 'mechanics', ['c:rotary_mechanisms', 'c:precision_instrument_craft'], ['metal:brass', 'metal:spring_steel'], 3, 0.7, 'Accurate timekeeping & navigation', 'Spring-and-gear oscillators measuring exact hours, longitudes, and machine cycles.'],
  ['c:machine_tools', 'Lathes, Milling & Precision Tooling', 'mechanics', ['c:steelmaking', 'c:precision_instrument_craft'], ['metal:high_carbon_steel', 'metal:babbitt_metal'], 3, 0.74, 'Repeatable industrial machinery', 'Cutting cylinders, threads, and flat ways to tight mechanical tolerances.'],
  ['steam_engineering', 'Pressurized Steam Power & Boilers', 'mechanics', ['metallurgy_smelting', 'kiln_firing', 'c:rotary_mechanisms'], ['voxel:iron_ingot', 'voxel:coal'], 3, 0.8, 'Continuous thermal-mechanical power', 'Converting boiling water pressure into reciprocating and turbine shaft work.', 'steam_engineering'],
  ['c:internal_combustion', 'High-Efficiency Combustion Engines', 'mechanics', ['steam_engineering', 'c:hydrocarbon_drilling'], ['mfg:diesel_fuel', 'metal:aluminum'], 4, 0.82, 'Compact self-propelled vehicles', 'Igniting refined fuel inside precision cylinders for tractors, trucks, and ships.'],
  ['c:aerodynamics_flight', 'Airfoils, Propellers & Powered Flight', 'mechanics', ['c:internal_combustion', 'c:aluminum_electrolysis'], ['metal:duralumin', 'adv:cfrp_composite'], 4, 0.86, 'Fast regional air transport', 'Lift-generating wings and thrust propulsion overcoming mountain and ocean barriers.'],
  ['c:rail_logistics', 'Steel Rail & High-Speed Transit', 'mechanics', ['steam_engineering', 'c:steelmaking'], ['metal:mild_steel', 'metal:neodymium_magnet'], 3, 0.74, 'Low-friction bulk freight', 'Flanged steel wheels on graded rails moving vast cargos at minimal energy cost.'],
  ['c:mechanical_refrigeration', 'Vapor-Compression Cold Chain', 'mechanics', ['steam_engineering', 'c:thermodynamics'], ['mfg:refrigerant_glycol', 'metal:copper'], 4, 0.78, 'Near-zero food spoilage', 'Pressurized heat-pump loops preserving harvests and medicines indefinitely.'],
  ['c:robotics_automation', 'Closed-Loop Servos & Automated Mills', 'mechanics', ['c:machine_tools', 'c:digital_computing'], ['adv:piezo_pzt', 'metal:neodymium_magnet'], 5, 0.9, 'Autonomous precision production', 'Sensor-guided actuators multiplying workshop productivity and safety.'],

  // === 10. HYDRAULICS & WATER ENGINEERING (8) ===
  ['hydraulic_engineering', 'Aqueduct, Canal & Dam Hydraulics', 'hydraulics', ['irrigation', 'masonry_sanitation'], ['voxel:stone_brick', 'mfg:hydraulic_cement'], 2, 0.72, 'Pressurized town waterworks', 'Gravity aqueducts, reservoirs, and flood dams securing clean water.', 'hydraulic_engineering'],
  ['c:well_pumping', 'Deep Wells & Piston Water Pumps', 'hydraulics', ['irrigation', 'c:rotary_mechanisms'], ['metal:cast_iron', 'mfg:tanned_leather'], 2, 0.54, 'Reliable drought-proof wells', 'Drawing subterranean aquifer water with check-valved suction and force pumps.'],
  ['c:waterwheel_turbines', 'Overshot Waterwheels & Hydro Turbines', 'hydraulics', ['hydraulic_engineering', 'c:rotary_mechanisms'], ['bio:oak_timber', 'metal:stainless_steel'], 2, 0.62, 'Zero-fuel river shaft power', 'Harvesting falling water head to drive mills, hammers, and electric generators.'],
  ['c:sewer_treatment', 'Sand-Bed Filtration & Sanitation', 'hydraulics', ['masonry_sanitation', 'c:water_purification'], ['voxel:sand', 'mfg:chlorine_sanitizer'], 3, 0.68, 'Epidemic-resistant cities', 'Separating stormwater, sewage, and sand-filtered drinking supplies.'],
  ['c:drip_micro_irrigation', 'Pressurized Drip Micro-Irrigation', 'hydraulics', ['irrigation', 'c:organic_polymer_chem'], ['mfg:polyethylene', 'voxel:water'], 4, 0.74, '70% lower agricultural water use', 'Delivering metered moisture straight to crop roots with minimal evaporation.'],
  ['c:desalination_membranes', 'Thermal & Membrane Desalination', 'hydraulics', ['c:water_purification', 'c:organic_polymer_chem'], ['metal:cupronickel', 'adv:graphene_sheet'], 5, 0.84, 'Limitless coastal freshwater', 'Extracting pure drinking water from brackish or ocean sources.'],
  ['c:pumped_hydro_storage', 'Reservoir Pumped-Hydro Storage', 'hydraulics', ['c:waterwheel_turbines', 'electrical_science'], ['mfg:reinforced_concrete', 'metal:stainless_steel'], 4, 0.78, 'Grid-scale energy buffering', 'Pumping water uphill during surplus power to release during peak demand.'],
  ['c:geothermal_exchange', 'Subsurface Geothermal Heat Loops', 'hydraulics', ['c:hydrocarbon_drilling', 'c:thermodynamics'], ['metal:titanium', 'mfg:refrigerant_glycol'], 5, 0.84, 'Continuous clean district heat', 'Circulating working fluids through warm bedrock strata for steady power and heating.'],

  // === 11. CHEMISTRY & MEDICINE (12) ===
  ['herbal_medicine', 'Culinary & Medicinal Herbalism', 'chemistry_medicine', ['foraging_lore', 'seed_cultivation'], ['voxel:herbs', 'bio:willow_salicin'], 0, 0.38, 'Soothing herbal remedies', 'Preparing botanical infusions and poultices that speed injury and illness recovery.', 'herbal_medicine'],
  ['c:hygiene_soap', 'Saponification & Wound Antisepsis', 'chemistry_medicine', ['hearth_cooking', 'herbal_medicine'], ['mfg:soap_bar', 'bio:ethanol', 'bio:wild_honey'], 1, 0.42, 'Lower infection & infant mortality', 'Using soap, boiled instruments, and alcohol/honey dressings during care and childbirth.'],
  ['c:distillation_alchemy', 'Alembic Distillation & Solvents', 'chemistry_medicine', ['glassmaking', 'herbal_medicine'], ['bio:ethanol', 'bio:turpentine'], 2, 0.58, 'Pure alcohol, oils & extracts', 'Condensing vaporized mixtures by boiling point to purify solvents and medicines.'],
  ['c:coking_fuel', 'Coal Coking & Gasification', 'chemistry_medicine', ['charcoal_burning', 'c:timbered_shaft_mining'], ['voxel:coal', 'voxel:coke'], 3, 0.66, 'High-purity blast-furnace fuel', 'Driving volatiles from coal to produce strong, sulfur-free metallurgical coke.'],
  ['c:inorganic_chemistry', 'Acids, Alkalis & Industrial Salts', 'chemistry_medicine', ['c:distillation_alchemy', 'c:ceramic_glazing'], ['mfg:sulfuric_acid', 'mfg:soda_ash'], 3, 0.72, 'Chemical synthesis backbone', 'Producing sulfuric acid, nitric acid, and soda ash for industry and batteries.'],
  ['c:ammonia_synthesis', 'Catalytic Nitrogen Fixation', 'chemistry_medicine', ['c:inorganic_chemistry', 'steam_engineering'], ['mfg:ammonia_fertilizer', 'geo:zeolite'], 4, 0.82, 'Abundant global food security', 'High-pressure catalytic synthesis converting atmospheric nitrogen into fertilizer.'],
  ['c:microbiology_germ_theory', 'Microscopy & Germ Theory', 'chemistry_medicine', ['c:optical_glass_grinding', 'c:hygiene_soap'], ['mfg:optical_flint_glass', 'mfg:chlorine_sanitizer'], 3, 0.74, 'Targeted disease prevention', 'Identifying microbial pathogens to stop epidemics via quarantine, sterilization, and clean water.'],
  ['c:antibiotics_pharma', 'Antibiotic Culturing & Pharmacology', 'chemistry_medicine', ['c:microbiology_germ_theory', 'c:distillation_alchemy'], ['bio:penicillium_culture', 'mfg:borosilicate_glass'], 4, 0.82, 'Dramatic survival & longevity boost', 'Isolating antimicrobial fungal metabolites and standardized clinical dosages.'],
  ['c:organic_polymer_chem', 'Synthetic Polymers & Resins', 'chemistry_medicine', ['c:hydrocarbon_drilling', 'c:inorganic_chemistry'], ['mfg:polyethylene', 'mfg:epoxy_resin', 'mfg:bakelite'], 4, 0.8, 'Engineered plastics & adhesives', 'Catalytically linking hydrocarbon monomers into tailored insulating and structural polymers.'],
  ['c:electrochemistry', 'Galvanic Cells & Industrial Electrolysis', 'chemistry_medicine', ['electrical_science', 'c:inorganic_chemistry'], ['mfg:sulfuric_acid', 'adv:lithium_iron_phosphate'], 4, 0.78, 'Batteries, plating & metal refining', 'Coupling chemical redox reactions with electric current for storage and synthesis.'],
  ['c:clinical_obstetrics', 'Midwifery, Nutrition & Clinical Care', 'chemistry_medicine', ['c:hygiene_soap', 'c:microbiology_germ_theory'], ['bio:penicillium_culture', 'mfg:linen_cloth'], 3, 0.64, 'Safe childbirth & maternal health', 'Evidence-based prenatal nutrition, sterile delivery, and pediatric care.'],
  ['c:biotech_genomics', 'Cellular Biology & Regenerative Care', 'chemistry_medicine', ['c:antibiotics_pharma', 'c:digital_computing'], ['adv:hydrogel_biomatrix', 'adv:peek_polymer'], 6, 0.92, 'Extended healthy human lifespan', 'Understanding cellular repair, immunology, and precision diagnostics.'],

  // === 12. SCIENCE, MATHEMATICS, ENERGY & COMPUTING (14) ===
  ['record_keeping', 'Tally Marks & Record Keeping', 'science_energy', ['timber_framing'], ['voxel:wood', 'voxel:clay'], 1, 0.52, 'Durable archives & property deeds', 'Symbolic tallying and written archives preserving clan knowledge across generations.', 'record_keeping'],
  ['astronomy_calendar', 'Seasonal Solar & Lunar Calendar', 'science_energy', ['record_keeping'], ['voxel:raw_stone', 'geo:calcite'], 1, 0.62, 'Accurate planting & leap-year tracking', 'Aligning horizon markers and star tables to track exact solar years and seasons.', 'astronomy_calendar'],
  ['c:geometry_surveying', 'Applied Geometry & Land Surveying', 'science_energy', ['record_keeping', 'c:quarry_wedging'], ['voxel:cordage', 'metal:brass'], 1, 0.54, 'Level aqueducts & true square foundations', 'Right-triangle leveling, trigonometry, and area calculation for reliable engineering.'],
  ['c:printing_archives', 'Movable-Type Printing & Libraries', 'science_energy', ['record_keeping', 'c:papermaking', 'c:bronze_alloying'], ['mfg:parchment_paper', 'mfg:iron_gall_ink'], 2, 0.66, 'Zero-loss institutional knowledge', 'Reproducing technical manuals cheaply so discoveries spread rapidly and never vanish.'],
  ['c:scientific_method', 'Controlled Experimental Method', 'science_energy', ['c:printing_archives', 'c:geometry_surveying'], ['mfg:borosilicate_glass', 'mfg:parchment_paper'], 3, 0.7, 'Faster validated invention', 'Isolating variables, logging failed trials honestly, and replicating results independently.'],
  ['c:thermodynamics', 'Heat Engines & Energy Conservation', 'science_energy', ['steam_engineering', 'c:scientific_method'], ['metal:copper', 'mfg:mineral_wool'], 3, 0.76, 'Higher engine & kiln efficiency', 'Quantifying heat flow, entropy, and work to eliminate fuel waste across industry.'],
  ['electrical_science', 'Electromagnetic Induction & Power Grids', 'science_energy', ['steam_engineering', 'metallurgy_smelting'], ['voxel:copper_wire', 'metal:silicon_steel'], 4, 0.84, 'Wired power & electric lighting', 'Spinning copper coils in magnetic fields to deliver clean work across settlements.', 'electrical_science'],
  ['c:radio_telecomm', 'Electromagnetic Waves & Radio', 'science_energy', ['electrical_science', 'c:scientific_method'], ['voxel:copper_wire', 'geo:quartz'], 4, 0.82, 'Instant inter-clan coordination', 'Transmitting modulated carrier waves across continents for trade and safety.'],
  ['c:semiconductor_physics', 'Solid-State Transistors & Silicon', 'science_energy', ['electrical_science', 'c:inorganic_chemistry'], ['voxel:silicon_wafer', 'adv:doped_silicon'], 5, 0.88, 'Microelectronics & automation', 'Controlling electron bands in doped crystals to build switches and sensors.'],
  ['c:digital_computing', 'Integrated Circuits & Algorithmic Logic', 'science_energy', ['c:semiconductor_physics', 'c:scientific_method'], ['adv:doped_silicon', 'adv:gallium_nitride'], 5, 0.9, 'Optimization & modeling software', 'Programmable logic accelerating engineering design, logistics, and science.'],
  ['c:photovoltaics_renewables', 'Solar Photovoltaics & Wind Turbines', 'science_energy', ['c:semiconductor_physics', 'c:composite_lamination'], ['adv:solar_pv_cell', 'adv:perovskite_tandem'], 5, 0.86, 'Clean abundant renewable electricity', 'Harvesting sunlight and wind with solid-state cells and composite turbine blades.'],
  ['c:grid_energy_storage', 'Solid-State Batteries & Hydrogen Grids', 'science_energy', ['c:electrochemistry', 'c:photovoltaics_renewables'], ['adv:lithium_iron_phosphate', 'adv:solid_electrolyte', 'adv:pem_membrane'], 5, 0.88, '24/7 resilient clean power', 'Storing intermittent renewable energy in safe high-density battery banks and fuel cells.'],
  ['c:nuclear_energy', 'Controlled Fission & Shielded Reactors', 'science_energy', ['c:thermodynamics', 'c:titanium_refining'], ['geo:uraninite', 'metal:zirconium_alloy', 'adv:boron_carbide'], 5, 0.94, 'Dense carbon-free baseload energy', 'Safely moderating fissile reactions inside shielded containment for immense steady power.'],
  ['c:superconducting_systems', 'Cryogenic Superconductors & Maglev', 'science_energy', ['c:permanent_magnetics', 'c:nuclear_energy'], ['adv:ybco_superconductor', 'adv:graphene_sheet'], 6, 0.96, 'Zero-loss grids & ultra-fast transit', 'Eliminating electrical resistance for lossless power transmission, maglev rail, and fusion magnets.'],
];

export const LIVING_KNOWLEDGE_GRAPH: Record<string, KnowledgeConceptNode> = (() => {
  const map: Record<string, KnowledgeConceptNode> = {};
  for (const row of CONCEPT_ROWS) {
    const [
      id,
      name,
      discipline,
      prerequisites,
      materialKeys,
      eraTier,
      difficulty,
      capabilityUnlock,
      description,
      coreKnowledgeId,
    ] = row;
    map[id] = {
      id,
      name,
      discipline,
      coreKnowledgeId,
      prerequisites,
      materialKeys,
      eraTier,
      difficulty,
      retentionFactor: Number(Math.max(0.25, Math.min(0.95, 0.85 - difficulty * 0.45)).toFixed(2)),
      capabilityUnlock,
      description,
    };
  }
  return map;
})();

export const ALL_CONCEPT_IDS: string[] = Object.keys(LIVING_KNOWLEDGE_GRAPH);
