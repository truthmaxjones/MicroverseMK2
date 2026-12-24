/**
 * Layered Knowledge, Compositional Invention, Experimentation & Teaching System (Phase E + Part J).
 *
 * Knowledge ownership is explicitly tracked across 5 layers:
 *   1. Individual (personal mastery & experimental insights)
 *   2. Household / Family (shared through daily life & parent-child teaching)
 *   3. Community (local settlement spread via demonstration & cooperation)
 *   4. Clan (institutionalized clan lore)
 *   5. Inter-Clan / Humanity (exchanged after First Contact & trade)
 *
 * Compositional Invention Engine:
 * - Inhabitants combine 2+ known capabilities (e.g., fiber_cordage + fishing_lore -> Knotted Fishing Net;
 *   pottery_shaping + fire_making -> Kiln-Fired Pottery; charcoal_burning + stone_knapping -> Copper Smelting)
 *   to propose candidate inventions, build & test prototypes, experience informative failures,
 *   and replicate successful prototypes until they mature into verified/adopted clan technologies.
 * - Knowledge never teleports instantaneously across humanity.
 */

import { MaterialId } from './materials';
import type { Inhabitant } from './inhabitants';
import type { Clan, Household } from './society';
import type { HistoryLog } from './history';
import type { ToolTypeId } from './crafting';
import { createPRNG, hashSeedString } from './noise';
import {
  ALL_CONCEPT_IDS,
  LIVING_KNOWLEDGE_GRAPH,
  masteryLevelFromScore,
  masteryRank,
  type ConceptMasteryRecord,
  type KnowledgeConceptNode,
  type KnowledgeDiscipline,
  type MasteryLevel,
} from './knowledgeGraphData';

export {
  ALL_CONCEPT_IDS,
  LIVING_KNOWLEDGE_GRAPH,
  masteryLevelFromScore,
  masteryRank,
  type ConceptMasteryRecord,
  type KnowledgeConceptNode,
  type KnowledgeDiscipline,
  type MasteryLevel,
};

export type KnowledgeId =
  | 'foraging_lore'
  | 'stone_knapping'
  | 'timber_framing'
  | 'ember_preservation'
  | 'fire_making'
  | 'hearth_cooking'
  | 'fire_safety'
  | 'seed_cultivation'
  | 'composting'
  | 'irrigation'
  | 'orchard_grafting'
  | 'animal_observation'
  | 'animal_domestication'
  | 'wool_weaving'
  | 'food_preservation'
  | 'charcoal_burning'
  | 'record_keeping'
  | 'masonry_sanitation'
  | 'luxury_architecture'
  // Expanded Phase D & E knowledge domains (appended — all 19 originals preserved)
  | 'fiber_cordage'
  | 'pottery_shaping'
  | 'fishing_lore'
  | 'kiln_firing'
  | 'herbal_medicine'
  | 'wheel_transport'
  | 'metallurgy_smelting'
  | 'boatbuilding'
  | 'astronomy_calendar'
  // Appended Phase F domains (all 28 originals preserved intact)
  | 'glassmaking'
  | 'hydraulic_engineering'
  | 'steam_engineering'
  | 'electrical_science';

export type KnowledgeDomain =
  | 'survival'
  | 'fire'
  | 'agriculture'
  | 'husbandry'
  | 'construction'
  | 'craft'
  | 'society';

export type DiscoveryStage =
  | 'observation'
  | 'experimentation'
  | 'discovery'
  | 'understanding'
  | 'teaching'
  | 'application'
  | 'innovation';

export interface KnowledgeDef {
  id: KnowledgeId;
  name: string;
  domain: KnowledgeDomain;
  prerequisites: KnowledgeId[];
  requiredMaterials: MaterialId[];
  difficulty: number; // 0.1..1.0
  questionPrompt: string;
  description: string;
  applications: string[];
}

export const KNOWLEDGE_CATALOG: Record<KnowledgeId, KnowledgeDef> = {
  foraging_lore: {
    id: 'foraging_lore',
    name: 'Seasonal Foraging Lore',
    domain: 'survival',
    prerequisites: [],
    requiredMaterials: [MaterialId.BERRIES],
    difficulty: 0.18,
    questionPrompt: 'Which wild plants and berries are safest and most nourishing across seasons?',
    description: 'Recognizing edible wild plants, roots, and fruiting cycles.',
    applications: ['Improved foraging efficiency', 'Seed recognition'],
  },
  stone_knapping: {
    id: 'stone_knapping',
    name: 'Stone Tool Knapping',
    domain: 'construction',
    prerequisites: [],
    requiredMaterials: [MaterialId.RAW_STONE],
    difficulty: 0.22,
    questionPrompt: 'How can raw stone be fractured into reliable cutting and splitting edges?',
    description: 'Shaping fractured stone into wedges, scrapers, and durable hand tools.',
    applications: ['Hafted Stone Axes & Knives', 'Masonry shaping', 'Spark production'],
  },
  fiber_cordage: {
    id: 'fiber_cordage',
    name: 'Plant Fiber & Cordage Twisting',
    domain: 'craft',
    prerequisites: ['foraging_lore'],
    requiredMaterials: [MaterialId.PLANT_FIBER],
    difficulty: 0.24,
    questionPrompt: 'Can twisted plant stalks and river reeds form strong bindings and carrying baskets?',
    description: 'Stripping and twisting tough plant stalks into cordage, lashings, and woven baskets.',
    applications: ['Twisted Cordage', 'Woven Baskets', 'Hafted tool bindings'],
  },
  fishing_lore: {
    id: 'fishing_lore',
    name: 'River & Coastal Fishing Lore',
    domain: 'survival',
    prerequisites: ['animal_observation'],
    requiredMaterials: [MaterialId.WOOD],
    difficulty: 0.26,
    questionPrompt: 'When and where do river fish shoals gather along shallow banks?',
    description: 'Reading river currents, shoal migrations, and sustainable spear or net fishing.',
    applications: ['Sustainable river fishing', 'Fresh Fish protein supply'],
  },
  pottery_shaping: {
    id: 'pottery_shaping',
    name: 'Clay Coiling & Vessel Shaping',
    domain: 'craft',
    prerequisites: ['foraging_lore'],
    requiredMaterials: [MaterialId.CLAY],
    difficulty: 0.30,
    questionPrompt: 'Can wet riverbank clay be coiled into watertight vessels that harden in fire?',
    description: 'Shaping alluvial clay into pots, jars, and bowls for cooking and dry storage.',
    applications: ['Fired Cooking Pots', 'Boiling & stew recipes', 'Dry grain jars'],
  },
  timber_framing: {
    id: 'timber_framing',
    name: 'Timber Framing & Joinery',
    domain: 'construction',
    prerequisites: ['stone_knapping'],
    requiredMaterials: [MaterialId.WOOD],
    difficulty: 0.30,
    questionPrompt: 'How can felled logs be joined into sturdy weatherproof rooms and workbenches?',
    description: 'Notched log walls, load-bearing beams, workbenches, and partitioned family rooms.',
    applications: ['Permanent cottages', 'Timber Workbenches', 'Animal enclosures'],
  },
  ember_preservation: {
    id: 'ember_preservation',
    name: 'Ember Preservation',
    domain: 'fire',
    prerequisites: [],
    requiredMaterials: [MaterialId.BRANCHES],
    difficulty: 0.24,
    questionPrompt: 'How can glowing embers from natural fire be kept alive safely?',
    description: 'Banking dry kindling and tinder to keep embers burning across hours.',
    applications: ['Carrying live fire to camp', 'Maintaining campfires'],
  },
  fire_making: {
    id: 'fire_making',
    name: 'Controlled Fire Making',
    domain: 'fire',
    prerequisites: ['ember_preservation'],
    requiredMaterials: [MaterialId.BRANCHES, MaterialId.RAW_STONE],
    difficulty: 0.36,
    questionPrompt: 'Can dry wood friction or struck stone spark a new fire on demand?',
    description: 'Deliberately igniting dry tinder using bow-drill friction or flint sparks.',
    applications: ['Independent hearth ignition', 'Winter warmth survival'],
  },
  hearth_cooking: {
    id: 'hearth_cooking',
    name: 'Hearth Cooking',
    domain: 'fire',
    prerequisites: ['fire_making'],
    requiredMaterials: [MaterialId.FIREWOOD],
    difficulty: 0.32,
    questionPrompt: 'Does roasting and boiling meat, fish, grain, and roots make food safer and richer?',
    description: 'Using controlled hearth heat to roast, bake, and boil nourishing family meals.',
    applications: ['Multi-method culinary recipes', 'Reduced food spoilage', 'Higher family health'],
  },
  fire_safety: {
    id: 'fire_safety',
    name: 'Stone Hearths & Firebreaks',
    domain: 'fire',
    prerequisites: ['fire_making', 'stone_knapping'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.WATER],
    difficulty: 0.42,
    questionPrompt: 'How can hearths be ringed and cleared so embers never burn wooden homes?',
    description: 'Stone hearth containment, ash clearance, and water/earth firebreaks.',
    applications: ['Safe camp hearths', 'Active fire extinguishing'],
  },
  seed_cultivation: {
    id: 'seed_cultivation',
    name: 'Seed Cultivation & Tilling',
    domain: 'agriculture',
    prerequisites: ['foraging_lore'],
    requiredMaterials: [MaterialId.SEEDS],
    difficulty: 0.30,
    questionPrompt: 'If wild seeds are planted in loosened moist soil, will they yield steady harvests?',
    description: 'Deliberate tilling, sowing, weeding, and selective seed saving for reliable crops.',
    applications: ['Vegetable, Grain & Legume plots', 'Stone Tilling Hoes', 'Predictable food security'],
  },
  herbal_medicine: {
    id: 'herbal_medicine',
    name: 'Culinary & Medicinal Herbalism',
    domain: 'agriculture',
    prerequisites: ['foraging_lore', 'seed_cultivation'],
    requiredMaterials: [MaterialId.HERBS],
    difficulty: 0.38,
    questionPrompt: 'Which aromatic leaves and infusions soothe illness and season hearth stews?',
    description: 'Cultivating culinary and restorative herbs for broths, seasoning, and household care.',
    applications: ['Herb beds', 'Herbed Fish Stew', 'Faster health recovery'],
  },
  composting: {
    id: 'composting',
    name: 'Manure & Leaf Composting',
    domain: 'agriculture',
    prerequisites: ['seed_cultivation'],
    requiredMaterials: [MaterialId.LEAVES],
    difficulty: 0.38,
    questionPrompt: 'Does mixing organic leaves, ash, and manure restore depleted farm soil?',
    description: 'Amending cultivated beds with decayed foliage, ash, and livestock manure.',
    applications: ['Restores soil fertility', 'Higher crop yields'],
  },
  irrigation: {
    id: 'irrigation',
    name: 'Channel Irrigation',
    domain: 'agriculture',
    prerequisites: ['seed_cultivation', 'timber_framing'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.WOOD],
    difficulty: 0.54,
    questionPrompt: 'Can water be guided from rivers to keep farm plots moist during dry spells?',
    description: 'Simple earthen and timber water channels protecting crops from drought.',
    applications: ['Drought-resistant farms', 'Water supply for advanced homes'],
  },
  orchard_grafting: {
    id: 'orchard_grafting',
    name: 'Orchard Tending',
    domain: 'agriculture',
    prerequisites: ['seed_cultivation', 'composting'],
    requiredMaterials: [MaterialId.SEEDS, MaterialId.BERRIES],
    difficulty: 0.48,
    questionPrompt: 'Can fruit-bearing trees be tended together in sheltered clan orchards?',
    description: 'Cultivating perennial fruit trees for dependable autumn fruit harvests.',
    applications: ['Seasonal fruit orchards', 'Diverse household diet'],
  },
  animal_observation: {
    id: 'animal_observation',
    name: 'Wildlife Tracking & Habits',
    domain: 'husbandry',
    prerequisites: [],
    requiredMaterials: [],
    difficulty: 0.20,
    questionPrompt: 'Where do local birds, grazers, fish, and predators feed, nest, and migrate?',
    description: 'Understanding local wild animal behavior, danger cues, and grazing grounds.',
    applications: ['Safer foraging', 'Stone-Tipped Spears', 'Candidate species recognition'],
  },
  animal_domestication: {
    id: 'animal_domestication',
    name: 'Animal Domestication & Husbandry',
    domain: 'husbandry',
    prerequisites: ['animal_observation', 'timber_framing'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.SEEDS],
    difficulty: 0.46,
    questionPrompt: 'Can calm wild fowl or grazers be fed, sheltered, and bred alongside camp?',
    description: 'Selective feeding, enclosure building, and multi-generation livestock care.',
    applications: ['Domesticated poultry & herds', 'Eggs, milk, wool, manure, and meat'],
  },
  wool_weaving: {
    id: 'wool_weaving',
    name: 'Fleece Shearing & Weaving',
    domain: 'husbandry',
    prerequisites: ['animal_domestication'],
    requiredMaterials: [MaterialId.WOOL],
    difficulty: 0.50,
    questionPrompt: 'Can sheared sheep wool be spun into warm insulating cloth and bedding?',
    description: 'Shearing livestock without harm and weaving fibers into durable cloth.',
    applications: ['Woven Cloth textiles', 'Warm household furnishings', 'High-value wool trade'],
  },
  food_preservation: {
    id: 'food_preservation',
    name: 'Smoking, Drying & Fermentation',
    domain: 'fire',
    prerequisites: ['hearth_cooking'],
    requiredMaterials: [MaterialId.FIREWOOD],
    difficulty: 0.46,
    questionPrompt: 'Does slow drying, smoking, and fermenting extend winter survival stores?',
    description: 'Preserving meat, fish, grain, and fruit on drying racks and in clay vessels.',
    applications: ['Drying Racks', 'Smoked & Preserved Rations', '50% slower pantry spoilage'],
  },
  charcoal_burning: {
    id: 'charcoal_burning',
    name: 'Earth-Mound Charcoal Making',
    domain: 'fire',
    prerequisites: ['fire_safety'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.SOIL],
    difficulty: 0.58,
    questionPrompt: 'Does slow low-oxygen wood charring create a hotter, cleaner fuel?',
    description: 'Controlled pyrolysis of hardwood logs into energy-dense charcoal.',
    applications: ['High-heat hearth & kiln fuel', 'Foundation for kilns & metallurgy'],
  },
  kiln_firing: {
    id: 'kiln_firing',
    name: 'Enclosed Clay & Stone Kilns',
    domain: 'craft',
    prerequisites: ['pottery_shaping', 'charcoal_burning'],
    requiredMaterials: [MaterialId.CLAY, MaterialId.RAW_STONE, MaterialId.CHARCOAL],
    difficulty: 0.62,
    questionPrompt: 'Can an enclosed dome kiln trap charcoal heat to fire stronger ceramics and smelt ore?',
    description: 'Building clay-lined kilns that concentrate thermal energy far beyond open hearths.',
    applications: ['Physical Kiln Workstations', 'High-strength ceramic vessels', 'Prerequisite for smelting'],
  },
  wheel_transport: {
    id: 'wheel_transport',
    name: 'Axle & Wheeled Hand Carts',
    domain: 'craft',
    prerequisites: ['timber_framing', 'fiber_cordage'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.CORDAGE],
    difficulty: 0.60,
    questionPrompt: 'Can solid timber discs mounted on greased axles roll heavy stone and grain loads?',
    description: 'Combining rotary timber wheels and axles to multiply camp haulage capacity.',
    applications: ['Two-Wheel Hand Carts', 'Faster construction & inter-clan trade'],
  },
  boatbuilding: {
    id: 'boatbuilding',
    name: 'River Raft & Boatbuilding',
    domain: 'craft',
    prerequisites: ['timber_framing', 'fiber_cordage', 'fishing_lore'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.CORDAGE],
    difficulty: 0.64,
    questionPrompt: 'Can lashed timber hulls cross wide rivers to reach distant fish shoals and trade partners?',
    description: 'Constructing buoyant lashed rafts and dugout boats for river exploration and fishing.',
    applications: ['Deep-water fishing access', 'Inter-clan river contact'],
  },
  metallurgy_smelting: {
    id: 'metallurgy_smelting',
    name: 'Copper Ore Smelting & Casting',
    domain: 'craft',
    prerequisites: ['kiln_firing', 'stone_knapping'],
    requiredMaterials: [MaterialId.COPPER_ORE, MaterialId.CHARCOAL],
    difficulty: 0.74,
    questionPrompt: 'Can green-veined copper ore be melted in a charcoal kiln and cast into durable axe heads?',
    description: 'Reducing copper ore with high-heat charcoal kilns to cast metal tools.',
    applications: ['Cast Copper Axes', 'Superior durability & timber output'],
  },
  astronomy_calendar: {
    id: 'astronomy_calendar',
    name: 'Seasonal Solar & Lunar Calendar',
    domain: 'society',
    prerequisites: ['record_keeping'],
    requiredMaterials: [MaterialId.RAW_STONE],
    difficulty: 0.68,
    questionPrompt: 'Can tracking sunrise arcs and lunar phases predict frost and planting windows accurately?',
    description: 'Aligning standing markers with solar/lunar cycles to schedule sowing and harvests.',
    applications: ['Lower frost crop loss', 'Coordinated clan festivals'],
  },
  record_keeping: {
    id: 'record_keeping',
    name: 'Tally Marks & Record Keeping',
    domain: 'society',
    prerequisites: ['timber_framing'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.CLAY],
    difficulty: 0.62,
    questionPrompt: 'Can carved tallies and clay tokens preserve clan lore and ownership?',
    description: 'Durable symbolic records of lineage, stockpiles, property, and discoveries.',
    applications: ['Study/teaching rooms', 'Faster knowledge transmission', 'Formal deeds'],
  },
  masonry_sanitation: {
    id: 'masonry_sanitation',
    name: 'Stone Masonry & Bathing Drainage',
    domain: 'construction',
    prerequisites: ['stone_knapping', 'irrigation', 'timber_framing'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.CLAY],
    difficulty: 0.72,
    questionPrompt: 'Can lined stone basins and drains bring clean washing areas to family homes?',
    description: 'Waterproof stone drainage, washrooms, and hygienic settlement layouts.',
    applications: ['Household wash/sanitation rooms', 'Higher health & comfort'],
  },
  luxury_architecture: {
    id: 'luxury_architecture',
    name: 'Courtyard & Ornamental Architecture',
    domain: 'construction',
    prerequisites: ['masonry_sanitation', 'record_keeping', 'orchard_grafting'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.WOOD, MaterialId.QUARTZ],
    difficulty: 0.88,
    questionPrompt: 'How can prosperous households build landscaped courtyards and water basins?',
    description: 'Advanced ornamental masonry, landscaped gardens, and stone recreational pools.',
    applications: ['Prosperous family courtyards & ornamental pools (requires surplus wealth)'],
  },
  glassmaking: {
    id: 'glassmaking',
    name: 'Kiln Silica Glassmaking',
    domain: 'craft',
    prerequisites: ['kiln_firing'],
    requiredMaterials: [MaterialId.SAND, MaterialId.ASH, MaterialId.CHARCOAL],
    difficulty: 0.68,
    questionPrompt: 'Can kiln-melted quartz sand and wood ash be drawn into clear panes for windows and greenhouses?',
    description: 'Fusing silica sand with ash flux in enclosed kilns to form glazed panes and lenses.',
    applications: ['Glazed house windows', 'Frost-protected glass greenhouses', 'Optical instruments'],
  },
  hydraulic_engineering: {
    id: 'hydraulic_engineering',
    name: 'Aqueduct, Canal & Dam Hydraulics',
    domain: 'construction',
    prerequisites: ['irrigation', 'masonry_sanitation'],
    requiredMaterials: [MaterialId.STONE_BRICK, MaterialId.CLAY],
    difficulty: 0.74,
    questionPrompt: 'How can elevated stone aqueducts, canals, and earthen/stone dams regulate watershed flow?',
    description: 'Engineered gravity-fed aqueducts, pressurized piping, flood levees, and reservoir dams.',
    applications: ['Stone aqueducts & water towers', 'Flood-control dams', 'Hydroelectric head'],
  },
  steam_engineering: {
    id: 'steam_engineering',
    name: 'Pressurized Steam Power & Fuel Refining',
    domain: 'craft',
    prerequisites: ['metallurgy_smelting', 'kiln_firing'],
    requiredMaterials: [MaterialId.IRON_INGOT, MaterialId.COAL],
    difficulty: 0.82,
    questionPrompt: 'Can boiled water trapped in riveted metal boilers drive reciprocating pistons and mills?',
    description: 'Converting thermal energy from coal, coke, and refined fuels into continuous mechanical work.',
    applications: ['Stationary steam engines', 'Powered sawmills & pumps', 'Rail & steamship propulsion'],
  },
  electrical_science: {
    id: 'electrical_science',
    name: 'Electromagnetic Induction & Power Grids',
    domain: 'craft',
    prerequisites: ['steam_engineering', 'metallurgy_smelting'],
    requiredMaterials: [MaterialId.COPPER_WIRE, MaterialId.STEEL_INGOT],
    difficulty: 0.88,
    questionPrompt: 'Can spinning copper coils in magnetic fields deliver wired light and motive power across town?',
    description: 'Generating, switching, and transmitting electric current across wired settlement grids.',
    applications: ['Dynamos & hydro turbines', 'Electric street lighting', 'Wired telegraph & radio'],
  },
};

export const ALL_KNOWLEDGE_IDS = Object.keys(KNOWLEDGE_CATALOG) as KnowledgeId[];

/**
 * Compositional Invention Blueprints:
 * Combining 2+ known capabilities yields testable candidate inventions & prototypes!
 */
export interface CompositionalBlueprint {
  id: string;
  name: string;
  componentKnowledgeIds: KnowledgeId[];
  requiredMaterials: MaterialId[];
  unlocksKnowledgeId?: KnowledgeId;
  unlocksToolType?: ToolTypeId;
  trialsNeededToVerify: number;
  difficulty: number;
  hypothesis: string;
  description: string;
}

export const COMPOSITIONAL_BLUEPRINTS: CompositionalBlueprint[] = [
  {
    id: 'comp_fishing_net',
    name: 'Weighted Cordage Fishing Net',
    componentKnowledgeIds: ['fiber_cordage', 'fishing_lore'],
    requiredMaterials: [MaterialId.CORDAGE, MaterialId.RAW_STONE],
    unlocksToolType: 'fishing_net',
    trialsNeededToVerify: 2,
    difficulty: 0.34,
    hypothesis: 'Knotting twisted plant cordage into a stone-weighted mesh should haul multiple river fish at once.',
    description: 'Combines fiber cordage and river fish tracking into a reusable knotted net.',
  },
  {
    id: 'comp_fired_cooking_pot',
    name: 'Hearth-Fired Ceramic Cooking Pot',
    componentKnowledgeIds: ['pottery_shaping', 'fire_making'],
    requiredMaterials: [MaterialId.CLAY, MaterialId.FIREWOOD],
    unlocksToolType: 'clay_pot',
    trialsNeededToVerify: 2,
    difficulty: 0.36,
    hypothesis: 'Slowly firing coiled clay beside hearth coals can produce a heat-proof vessel for boiling stews.',
    description: 'Combines clay coiling with controlled fire to unlock boiled stews and broths.',
  },
  {
    id: 'comp_dome_kiln',
    name: 'Charcoal-Drafted Dome Kiln',
    componentKnowledgeIds: ['pottery_shaping', 'charcoal_burning'],
    requiredMaterials: [MaterialId.CLAY, MaterialId.RAW_STONE, MaterialId.CHARCOAL],
    unlocksKnowledgeId: 'kiln_firing',
    trialsNeededToVerify: 2,
    difficulty: 0.54,
    hypothesis: 'Enclosing a charcoal fire inside a clay-and-stone dome should reach temperatures high enough for hard ceramics and smelting.',
    description: 'Combines clay masonry with charcoal pyrolysis to invent enclosed kiln firing.',
  },
  {
    id: 'comp_wheeled_cart',
    name: 'Axled Two-Wheel Hand Cart',
    componentKnowledgeIds: ['timber_framing', 'fiber_cordage'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.CORDAGE],
    unlocksKnowledgeId: 'wheel_transport',
    unlocksToolType: 'wooden_cart',
    trialsNeededToVerify: 2,
    difficulty: 0.52,
    hypothesis: 'Lashing a framed timber bed onto a spinning wooden axle could double hauling loads.',
    description: 'Combines joinery and cordage lashing to invent wheeled transport.',
  },
  {
    id: 'comp_copper_smelting',
    name: 'Kiln-Smelted Copper Axe Head',
    componentKnowledgeIds: ['kiln_firing', 'stone_knapping'],
    requiredMaterials: [MaterialId.COPPER_ORE, MaterialId.CHARCOAL],
    unlocksKnowledgeId: 'metallurgy_smelting',
    unlocksToolType: 'copper_axe',
    trialsNeededToVerify: 3,
    difficulty: 0.66,
    hypothesis: 'Heating crushed green copper ore in a charcoal kiln could release molten metal for casting axe blades.',
    description: 'Combines kiln thermal control with stone tool geometry to pioneer copper metallurgy.',
  },
  {
    id: 'comp_river_raft',
    name: 'Lashed Timber Fishing Raft',
    componentKnowledgeIds: ['timber_framing', 'fiber_cordage', 'fishing_lore'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.CORDAGE],
    unlocksKnowledgeId: 'boatbuilding',
    trialsNeededToVerify: 2,
    difficulty: 0.56,
    hypothesis: 'Binding buoyant logs with cordage lets fishers cross deep water and explore neighboring river valleys.',
    description: 'Combines carpentry, cordage, and aquatic lore into early watercraft.',
  },
  {
    id: 'comp_herbal_broth',
    name: 'Ceramic Herbal Restoration Broth',
    componentKnowledgeIds: ['hearth_cooking', 'herbal_medicine', 'pottery_shaping'],
    requiredMaterials: [MaterialId.HERBS, MaterialId.POTTERY_VESSEL],
    trialsNeededToVerify: 2,
    difficulty: 0.40,
    hypothesis: 'Simmering aromatic garden herbs in ceramic pots yields restorative broths that speed recovery.',
    description: 'Combines culinary fire, herbal cultivation, and pottery into medicinal cooking.',
  },
];

export type PrototypeStatus = 'candidate' | 'prototype' | 'verified' | 'adopted';

export interface InventionPrototype {
  id: string;
  blueprintId: string;
  name: string;
  componentKnowledgeIds: KnowledgeId[];
  hypothesis: string;
  description: string;
  discovererId: string;
  discovererName: string;
  clanId: string;
  status: PrototypeStatus;
  trialsCount: number;
  successCount: number;
  failuresCount: number;
  trialsNeededToVerify: number;
  unlocksKnowledgeId?: KnowledgeId;
  unlocksToolType?: ToolTypeId;
  createdDay: number;
  verifiedDay: number | null;
  adopterClanIds: string[];
  location: { x: number; y: number; z: number };
}

export interface ExperimentRecord {
  id: string;
  day: number;
  tick: number;
  agentId: string;
  agentName: string;
  clanId: string | null;
  targetKnowledgeId: KnowledgeId;
  /** Optional compositional prototype ID when testing a multi-concept invention */
  prototypeId?: string;
  question: string;
  materialsUsed: MaterialId[];
  outcome: 'discovered' | 'partial_insight' | 'failed';
  insightGain: number;
  summary: string;
}

export interface DiscoveryDossier {
  knowledgeId: KnowledgeId;
  name: string;
  discoveredDay: number;
  discoveredTick: number;
  discovererId: string;
  discovererName: string;
  clanId: string | null;
  householdId: string | null;
  location: { x: number; y: number; z: number };
  question: string;
  materialsUsed: MaterialId[];
  processSummary: string;
  learnerIds: string[];
  spreadLayers: Array<'individual' | 'household' | 'community' | 'clan' | 'inter_clan'>;
}

export type TransmissionMethod = 'discovery' | 'experiment' | 'teaching' | 'archive' | 'institution';

export interface KnowledgeProvenance {
  knowledgeId: KnowledgeId;
  holderId: string;
  originatorId: string;
  learnedFromId: string | null;
  transmissionMethod: TransmissionMethod;
  day: number;
}

export interface LostKnowledgeEvent {
  knowledgeId: KnowledgeId;
  name: string;
  clanId: string | null;
  lastCarrierId: string;
  lastCarrierName: string;
  lostDay: number;
  reason: string;
}

export interface ScientificExperiment {
  id: string;
  day: number;
  researcherId: string;
  researcherName: string;
  clanId: string | null;
  hypothesis: string;
  variables: string[];
  targetKnowledgeId: KnowledgeId;
  outcome: 'confirmed' | 'refuted' | 'inconclusive';
  lessonsLearned: string;
  scientificSkillDelta: number;
}

export interface UnifiedInventionEntry {
  id: string;
  name: string;
  kind: 'discovery' | 'prototype' | 'machine' | 'vehicle' | 'structure';
  status: 'candidate' | 'prototype' | 'verified' | 'adopted' | 'operational';
  originatorName: string;
  clanId: string | null;
  day: number;
  materialsUsed: MaterialId[];
  energyOrFuel: string;
  verificationSummary: string;
  visualDescriptor: string;
}

export interface SerializedKnowledgeState {
  individual: Record<string, KnowledgeId[]>;
  household: Record<string, KnowledgeId[]>;
  community: Record<string, KnowledgeId[]>;
  clan: Record<string, KnowledgeId[]>;
  interClanShared: KnowledgeId[];
  insightProgress: Record<string, Record<string, number>>;
  experiments: ExperimentRecord[];
  dossiers: DiscoveryDossier[];
  prototypes?: InventionPrototype[];
  provenance?: KnowledgeProvenance[];
  lostKnowledgeLog?: LostKnowledgeEvent[];
  scientificExperiments?: ScientificExperiment[];
  teachCountByAgent: Record<string, number>;
  discoveryCountByAgent: Record<string, number>;
  /** Living Knowledge Graph (128+ concepts) 4-level mastery per agent */
  conceptMastery?: Record<string, Record<string, ConceptMasteryRecord>>;
  /** Concepts held at clan level across the living knowledge graph */
  clanConcepts?: Record<string, string[]>;
  /** Concepts preserved in durable institutional archives per clan (immune to forgetting) */
  archivedConceptsByClan?: Record<string, string[]>;
  conceptTeachingSessionsCount?: number;
  conceptDecayEventsCount?: number;
  nextExpSeq: number;
  nextProtoSeq?: number;
  rngState: number;
}

export class KnowledgeSystem {
  public individual: Map<string, Set<KnowledgeId>> = new Map();
  public household: Map<string, Set<KnowledgeId>> = new Map();
  public community: Map<string, Set<KnowledgeId>> = new Map();
  public clan: Map<string, Set<KnowledgeId>> = new Map();
  public interClanShared: Set<KnowledgeId> = new Set();

  public insightProgress: Map<string, Map<KnowledgeId, number>> = new Map();
  public experiments: ExperimentRecord[] = [];
  public dossiers: DiscoveryDossier[] = [];
  public prototypes: InventionPrototype[] = [];
  public provenance: KnowledgeProvenance[] = [];
  public lostKnowledgeLog: LostKnowledgeEvent[] = [];
  public scientificExperiments: ScientificExperiment[] = [];
  public teachCountByAgent: Map<string, number> = new Map();
  public discoveryCountByAgent: Map<string, number> = new Map();

  // Living Knowledge Graph (128+ concepts, 4-level mastery, archival & forgetting)
  public conceptMastery: Map<string, Map<string, ConceptMasteryRecord>> = new Map();
  public clanConcepts: Map<string, Set<string>> = new Map();
  public archivedConceptsByClan: Map<string, Set<string>> = new Map();
  public conceptTeachingSessionsCount = 0;
  public conceptDecayEventsCount = 0;

  private nextExpSeq = 1;
  private nextProtoSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_knowledge');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  public initializeFounders(inhabitants: Inhabitant[]): void {
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive) continue;
      this.grantIndividual(a.id, 'foraging_lore', a.householdId, a.clanId);
      if (i % 2 === 0) {
        this.grantIndividual(a.id, 'animal_observation', a.householdId, a.clanId);
      } else {
        this.addInsight(a.id, 'stone_knapping', 0.35);
      }
      if (a.personality.curiosity > 0.65) {
        this.addInsight(a.id, 'ember_preservation', 0.25);
      }
      if (i % 3 === 0) {
        this.addInsight(a.id, 'fiber_cordage', 0.28);
      }
    }
  }

  public hasIndividual(agentId: string, id: KnowledgeId): boolean {
    return this.individual.get(agentId)?.has(id) ?? false;
  }

  public agentKnows(agentId: string, id: KnowledgeId): boolean {
    return this.hasIndividual(agentId, id);
  }

  public hasHousehold(householdId: string | null, id: KnowledgeId): boolean {
    if (!householdId) return false;
    return this.household.get(householdId)?.has(id) ?? false;
  }

  public hasClan(clanId: string | null, id: KnowledgeId): boolean {
    if (!clanId) return false;
    return (this.clan.get(clanId)?.has(id) ?? false) || (this.community.get(clanId)?.has(id) ?? false);
  }

  public clanKnows(clanId: string | null, id: KnowledgeId): boolean {
    return this.hasClan(clanId, id);
  }

  public getAgentKnowledge(agentId: string): KnowledgeId[] {
    return Array.from(this.individual.get(agentId) ?? []);
  }

  public getIndividualKnowledge(agentId: string): KnowledgeId[] {
    return this.getAgentKnowledge(agentId);
  }

  /**
   * Resolves the explicit 7-stage Discovery Pipeline state for a knowledge topic in a clan:
   * Observation -> Experimentation -> Discovery -> Understanding -> Teaching -> Application -> Innovation.
   */
  public getDiscoveryStage(clanId: string | null, id: KnowledgeId): DiscoveryStage {
    const adoptedProto = this.prototypes.some(
      (p) =>
        (!clanId || p.clanId === clanId) &&
        p.status === 'adopted' &&
        (p.unlocksKnowledgeId === id || p.componentKnowledgeIds.includes(id))
    );
    if (adoptedProto) return 'innovation';

    if (clanId && (this.clan.get(clanId)?.has(id) ?? false)) {
      const dossier = this.dossiers.find((d) => d.knowledgeId === id);
      if (dossier && dossier.learnerIds.length >= 3) return 'application';
      if (dossier && dossier.learnerIds.length >= 2) return 'teaching';
      return 'understanding';
    }
    if (clanId && (this.community.get(clanId)?.has(id) ?? false)) return 'discovery';

    const hasExperiment = this.experiments.some(
      (e) => (!clanId || e.clanId === clanId) && e.targetKnowledgeId === id
    );
    if (hasExperiment) return 'experimentation';
    return 'observation';
  }

  public pickExperimentTopic(agentId: string, clanId?: string | null): KnowledgeDef | null {
    const known = this.individual.get(agentId) ?? new Set<KnowledgeId>();
    const candidates: KnowledgeDef[] = [];
    for (const def of Object.values(KNOWLEDGE_CATALOG)) {
      if (known.has(def.id)) continue;
      if (clanId && this.hasClan(clanId, def.id)) continue;
      if (def.prerequisites.every((p) => known.has(p) || (clanId ? this.hasClan(clanId, p) : false))) {
        candidates.push(def);
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.difficulty - b.difficulty);
    return candidates[0];
  }

  public getClanKnowledge(clanId: string): KnowledgeId[] {
    const out = new Set<KnowledgeId>();
    for (const k of this.community.get(clanId) ?? []) out.add(k);
    for (const k of this.clan.get(clanId) ?? []) out.add(k);
    return Array.from(out);
  }

  public getInsight(agentId: string, id: KnowledgeId): number {
    return this.insightProgress.get(agentId)?.get(id) ?? 0;
  }

  public addInsight(agentId: string, id: KnowledgeId, delta: number): number {
    if (this.hasIndividual(agentId, id)) return 1;
    let m = this.insightProgress.get(agentId);
    if (!m) {
      m = new Map();
      this.insightProgress.set(agentId, m);
    }
    const next = Math.min(0.99, Math.max(0, (m.get(id) ?? 0) + delta));
    m.set(id, Number(next.toFixed(3)));
    return next;
  }

  public grantIndividual(
    agentId: string,
    id: KnowledgeId,
    householdId?: string | null,
    clanId?: string | null
  ): boolean {
    let set = this.individual.get(agentId);
    if (!set) {
      set = new Set();
      this.individual.set(agentId, set);
    }
    if (set.has(id)) return false;
    set.add(id);
    this.insightProgress.get(agentId)?.delete(id);

    if (householdId) {
      let hhSet = this.household.get(householdId);
      if (!hhSet) {
        hhSet = new Set();
        this.household.set(householdId, hhSet);
      }
      hhSet.add(id);
    }
    if (clanId) {
      let commSet = this.community.get(clanId);
      if (!commSet) {
        commSet = new Set();
        this.community.set(clanId, commSet);
      }
      if (commSet.has(id)) {
        let clanSet = this.clan.get(clanId);
        if (!clanSet) {
          clanSet = new Set();
          this.clan.set(clanId, clanSet);
        }
        clanSet.add(id);
      } else {
        commSet.add(id);
      }
    }
    // Mirror core KnowledgeId into the Living Knowledge Graph at practical mastery
    if (LIVING_KNOWLEDGE_GRAPH[id]) {
      this.recordConceptMastery(agentId, id, 68, 1, null, clanId ?? null);
    }
    return true;
  }

  // ============================================================================
  // LIVING KNOWLEDGE GRAPH (128+ Concepts, 4-Level Mastery, Teaching & Decay)
  // ============================================================================

  public getConceptMastery(agentId: string, conceptId: string): ConceptMasteryRecord | null {
    return this.conceptMastery.get(agentId)?.get(conceptId) ?? null;
  }

  public getAgentConceptIds(agentId: string, minLevel: MasteryLevel = 'familiarity'): string[] {
    const m = this.conceptMastery.get(agentId);
    if (!m) return [];
    const minR = masteryRank(minLevel);
    const out: string[] = [];
    for (const [cid, rec] of m.entries()) {
      if (masteryRank(rec.level) >= minR) out.push(cid);
    }
    return out;
  }

  public clanHasConcept(clanId: string | null, conceptId: string): boolean {
    if (!clanId) return false;
    return (
      (this.clanConcepts.get(clanId)?.has(conceptId) ?? false) ||
      (this.archivedConceptsByClan.get(clanId)?.has(conceptId) ?? false)
    );
  }

  public recordConceptMastery(
    agentId: string,
    conceptId: string,
    scoreDeltaOrFloor: number,
    day: number,
    learnedFromId: string | null = null,
    clanId: string | null = null,
    isDelta = false
  ): ConceptMasteryRecord | null {
    const node = LIVING_KNOWLEDGE_GRAPH[conceptId];
    if (!node) return null;
    let agentMap = this.conceptMastery.get(agentId);
    if (!agentMap) {
      agentMap = new Map();
      this.conceptMastery.set(agentId, agentMap);
    }
    const existing = agentMap.get(conceptId);
    const nextScore = existing
      ? isDelta
        ? Math.min(100, Math.max(0, existing.score + scoreDeltaOrFloor))
        : Math.min(100, Math.max(existing.score, scoreDeltaOrFloor))
      : Math.min(100, Math.max(5, scoreDeltaOrFloor));
    const rec: ConceptMasteryRecord = {
      conceptId,
      score: Number(nextScore.toFixed(1)),
      level: masteryLevelFromScore(nextScore),
      lastPracticedDay: day,
      learnedDay: existing ? existing.learnedDay : day,
      learnedFromId: existing ? existing.learnedFromId : learnedFromId,
      timesPracticed: (existing?.timesPracticed ?? 0) + 1,
      timesTaught: existing?.timesTaught ?? 0,
    };
    agentMap.set(conceptId, rec);

    if (clanId && masteryRank(rec.level) >= masteryRank('practical')) {
      let cset = this.clanConcepts.get(clanId);
      if (!cset) {
        cset = new Set();
        this.clanConcepts.set(clanId, cset);
      }
      cset.add(conceptId);
    }
    if (node.coreKnowledgeId && masteryRank(rec.level) >= masteryRank('practical')) {
      let set = this.individual.get(agentId);
      if (!set) {
        set = new Set();
        this.individual.set(agentId, set);
      }
      set.add(node.coreKnowledgeId);
    }
    return rec;
  }

  public practiceConcept(agent: Inhabitant, conceptId: string, day: number, practiceBonus = 12): ConceptMasteryRecord | null {
    const existing = this.getConceptMastery(agent.id, conceptId);
    const mentalFactor = 0.85 + (agent.mentalDevelopment?.reasoning ?? 0.6) * 0.35;
    const gain = Number((practiceBonus * mentalFactor).toFixed(1));
    if (!existing) {
      return this.recordConceptMastery(agent.id, conceptId, Math.min(45, 18 + gain), day, null, agent.clanId, false);
    }
    return this.recordConceptMastery(agent.id, conceptId, gain, day, existing.learnedFromId, agent.clanId, true);
  }

  public archiveConceptInInstitution(clanId: string, conceptId: string): boolean {
    if (!LIVING_KNOWLEDGE_GRAPH[conceptId]) return false;
    let archived = this.archivedConceptsByClan.get(clanId);
    if (!archived) {
      archived = new Set();
      this.archivedConceptsByClan.set(clanId, archived);
    }
    if (archived.has(conceptId)) return false;
    archived.add(conceptId);
    let cset = this.clanConcepts.get(clanId);
    if (!cset) {
      cset = new Set();
      this.clanConcepts.set(clanId, cset);
    }
    cset.add(conceptId);
    return true;
  }

  public isConceptArchived(clanId: string | null, conceptId: string): boolean {
    if (!clanId) return false;
    return this.archivedConceptsByClan.get(clanId)?.has(conceptId) ?? false;
  }

  /**
   * Direct Concept Teaching Session:
   * Teachers with 'practical' or 'able_to_teach' mastery can instruct learners.
   * Teaching also reinforces the teacher's own mastery toward 'able_to_teach'.
   */
  public conductConceptTeachingSession(params: {
    teacher: Inhabitant;
    learner: Inhabitant;
    conceptId: string;
    day: number;
  }): { success: boolean; learnerRecord: ConceptMasteryRecord | null; reason: string } {
    const { teacher, learner, conceptId, day } = params;
    const node = LIVING_KNOWLEDGE_GRAPH[conceptId];
    if (!node) return { success: false, learnerRecord: null, reason: 'Unknown concept' };

    const tRec = this.getConceptMastery(teacher.id, conceptId);
    if (!tRec || masteryRank(tRec.level) < masteryRank('practical')) {
      return {
        success: false,
        learnerRecord: null,
        reason: `${teacher.name} needs practical mastery before teaching ${node.name}.`,
      };
    }

    const teacherBoost = tRec.level === 'able_to_teach' ? 32 : 22;
    const learnerMental = 0.8 + (learner.mentalDevelopment?.reasoning ?? 0.6) * 0.4;
    const gain = Math.round(teacherBoost * learnerMental);
    const prevLearner = this.getConceptMastery(learner.id, conceptId);
    const targetScore = prevLearner ? Math.min(92, prevLearner.score + gain) : Math.min(68, 22 + gain);

    const learnerRecord = this.recordConceptMastery(
      learner.id,
      conceptId,
      targetScore,
      day,
      teacher.id,
      learner.clanId,
      false
    );

    tRec.timesTaught += 1;
    tRec.lastPracticedDay = day;
    tRec.score = Number(Math.min(100, tRec.score + 4).toFixed(1));
    tRec.level = masteryLevelFromScore(tRec.score);
    this.conceptTeachingSessionsCount += 1;
    this.teachCountByAgent.set(teacher.id, (this.teachCountByAgent.get(teacher.id) ?? 0) + 1);

    return {
      success: true,
      learnerRecord,
      reason: `${teacher.name} taught ${node.name} to ${learner.name} (now ${learnerRecord?.level ?? 'familiarity'}).`,
    };
  }

  /**
   * Returns living knowledge graph concepts whose prerequisites are met for an inhabitant.
   */
  public getEligibleGraphConceptsForAgent(agent: Inhabitant): KnowledgeConceptNode[] {
    const eligible: KnowledgeConceptNode[] = [];
    for (const node of Object.values(LIVING_KNOWLEDGE_GRAPH)) {
      const existing = this.getConceptMastery(agent.id, node.id);
      if (existing && masteryRank(existing.level) >= masteryRank('able_to_teach')) continue;
      const prereqsMet = node.prerequisites.every((pid) => {
        const pRec = this.getConceptMastery(agent.id, pid);
        return (pRec && masteryRank(pRec.level) >= masteryRank('theoretical')) || this.clanHasConcept(agent.clanId, pid);
      });
      if (prereqsMet) eligible.push(node);
    }
    return eligible;
  }

  /**
   * Realistic Knowledge Forgetting / Decay + Autonomous Practice:
   * - Unpracticed concepts that are NOT archived in a clan institution gradually decay over long spans (> 60 days idle).
   * - If score drops below 12, the agent forgets that concept cleanly and clan mastery is re-checked.
   * - Archived concepts (libraries/record-keeping institutions) never decay out of clan memory.
   */
  public stepConceptDecayAndTransmission(params: {
    currentDay: number;
    dtDays: number;
    inhabitants: Inhabitant[];
  }): { decayedCount: number; forgottenCount: number } {
    const { currentDay, dtDays, inhabitants } = params;
    if (dtDays <= 0) return { decayedCount: 0, forgottenCount: 0 };
    let decayedCount = 0;
    let forgottenCount = 0;

    const livingById = new Map<string, Inhabitant>();
    for (const a of inhabitants) {
      if (a.alive) livingById.set(a.id, a);
    }

    for (const [agentId, conceptMap] of this.conceptMastery.entries()) {
      const agent = livingById.get(agentId);
      if (!agent) continue;

      for (const [conceptId, rec] of Array.from(conceptMap.entries())) {
        const idleDays = currentDay - rec.lastPracticedDay;
        if (idleDays < 60) continue;
        const node = LIVING_KNOWLEDGE_GRAPH[conceptId];
        if (!node) continue;
        const archived = this.isConceptArchived(agent.clanId, conceptId);
        // Archived institutional concepts retain reference manuals (much slower personal fade, never erased from clan)
        const baseRatePerDay = archived ? 0.04 : 0.22 * (1.25 - node.retentionFactor);
        const decayAmount = baseRatePerDay * dtDays;
        if (decayAmount <= 0.01) continue;

        rec.score = Number(Math.max(0, rec.score - decayAmount).toFixed(2));
        rec.level = masteryLevelFromScore(rec.score);
        decayedCount++;

        if (!archived && rec.score < 12) {
          conceptMap.delete(conceptId);
          forgottenCount++;
          this.conceptDecayEventsCount++;
          // Check if clan still has another living practical carrier; if not, drop from active clan concepts
          if (agent.clanId) {
            const anyOtherCarrier = inhabitants.some((other) => {
              if (!other.alive || other.id === agent.id || other.clanId !== agent.clanId) return false;
              const oRec = this.getConceptMastery(other.id, conceptId);
              return Boolean(oRec && masteryRank(oRec.level) >= masteryRank('practical'));
            });
            if (!anyOtherCarrier) {
              this.clanConcepts.get(agent.clanId)?.delete(conceptId);
            }
          }
        }
      }
    }

    return { decayedCount, forgottenCount };
  }

  public getLivingKnowledgeGraphSummary(clans: Clan[]) {
    const byDiscipline: Record<string, number> = {};
    for (const node of Object.values(LIVING_KNOWLEDGE_GRAPH)) {
      byDiscipline[node.discipline] = (byDiscipline[node.discipline] ?? 0) + 1;
    }
    const masteryCounts: Record<MasteryLevel, number> = {
      familiarity: 0,
      theoretical: 0,
      practical: 0,
      able_to_teach: 0,
    };
    const uniqueKnown = new Set<string>();
    for (const m of this.conceptMastery.values()) {
      for (const [cid, rec] of m.entries()) {
        uniqueKnown.add(cid);
        masteryCounts[rec.level]++;
      }
    }
    let totalArchived = 0;
    for (const s of this.archivedConceptsByClan.values()) totalArchived += s.size;

    return {
      totalGraphConcepts: ALL_CONCEPT_IDS.length,
      disciplineCount: Object.keys(byDiscipline).length,
      byDiscipline,
      uniqueConceptsLearned: uniqueKnown.size,
      masteryCounts,
      totalArchivedConcepts: totalArchived,
      teachingSessionsCount: this.conceptTeachingSessionsCount,
      decayForgottenCount: this.conceptDecayEventsCount,
      clanConceptCounts: clans.map((c) => ({
        clanId: c.id,
        clanName: c.name,
        conceptsKnown: this.clanConcepts.get(c.id)?.size ?? 0,
        archivedCount: this.archivedConceptsByClan.get(c.id)?.size ?? 0,
      })),
    };
  }

  public getEligibleExperiments(agent: Inhabitant): KnowledgeDef[] {
    const known = this.individual.get(agent.id) ?? new Set<KnowledgeId>();
    const eligible: KnowledgeDef[] = [];
    for (const def of Object.values(KNOWLEDGE_CATALOG)) {
      if (known.has(def.id)) continue;
      const prereqsMet = def.prerequisites.every(
        (p) => known.has(p) || this.hasHousehold(agent.householdId, p) || this.hasClan(agent.clanId, p)
      );
      if (!prereqsMet) continue;
      eligible.push(def);
    }
    return eligible;
  }

  /**
   * Finds compositional blueprints whose 2+ component concepts are known by the agent/clan
   * and have not yet been adopted by that clan.
   */
  public getEligibleCompositionalBlueprints(agent: Inhabitant): CompositionalBlueprint[] {
    if (!agent.clanId) return [];
    const out: CompositionalBlueprint[] = [];
    for (const bp of COMPOSITIONAL_BLUEPRINTS) {
      const alreadyAdopted = this.prototypes.some(
        (p) => p.blueprintId === bp.id && p.clanId === agent.clanId && p.status === 'adopted'
      );
      if (alreadyAdopted) continue;
      const allComponentsKnown = bp.componentKnowledgeIds.every(
        (cid) => this.hasIndividual(agent.id, cid) || this.hasClan(agent.clanId, cid)
      );
      if (allComponentsKnown) out.push(bp);
    }
    return out;
  }

  /**
   * Executes a compositional invention trial combining 2+ known capabilities into a candidate prototype.
   * Can fail informatively, build a prototype, replicate/verify it, and finally adopt it into clan knowledge.
   */
  public runCompositionalTrial(params: {
    agent: Inhabitant;
    blueprintId: string;
    availableMaterials: Set<MaterialId>;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): { prototype: InventionPrototype; record: ExperimentRecord } | null {
    const { agent, blueprintId, availableMaterials, day, tick, history } = params;
    if (!agent.clanId) return null;
    const bp = COMPOSITIONAL_BLUEPRINTS.find((b) => b.id === blueprintId);
    if (!bp) return null;

    let proto = this.prototypes.find((p) => p.blueprintId === bp.id && p.clanId === agent.clanId);
    if (!proto) {
      proto = {
        id: `proto_${this.nextProtoSeq++}`,
        blueprintId: bp.id,
        name: bp.name,
        componentKnowledgeIds: [...bp.componentKnowledgeIds],
        hypothesis: bp.hypothesis,
        description: bp.description,
        discovererId: agent.id,
        discovererName: agent.name,
        clanId: agent.clanId,
        status: 'candidate',
        trialsCount: 0,
        successCount: 0,
        failuresCount: 0,
        trialsNeededToVerify: bp.trialsNeededToVerify,
        unlocksKnowledgeId: bp.unlocksKnowledgeId,
        unlocksToolType: bp.unlocksToolType,
        createdDay: day,
        verifiedDay: null,
        adopterClanIds: [],
        location: { x: Math.round(agent.x), y: Math.round(agent.y), z: Math.round(agent.z) },
      };
      this.prototypes.push(proto);
    }

    proto.trialsCount++;
    const hasMats = bp.requiredMaterials.some((m) => availableMaterials.has(m));
    const inventiveness = agent.personality.inventiveness ?? agent.personality.curiosity;
    const patience = agent.personality.patience ?? agent.personality.diligence;
    const successChance = Math.min(
      0.88,
      Math.max(
        0.18,
        0.34 +
          inventiveness * 0.25 +
          patience * 0.12 +
          proto.failuresCount * 0.1 +
          (hasMats ? 0.14 : -0.14) -
          bp.difficulty * 0.3
      )
    );

    const roll = this.rand();
    let outcome: ExperimentRecord['outcome'] = 'failed';
    let summary = '';

    if (roll < successChance) {
      proto.successCount++;
      outcome = proto.successCount >= proto.trialsNeededToVerify ? 'discovered' : 'partial_insight';
      if (proto.successCount >= proto.trialsNeededToVerify) {
        proto.status = 'adopted';
        proto.verifiedDay = day;
        if (!proto.adopterClanIds.includes(agent.clanId)) proto.adopterClanIds.push(agent.clanId);
        if (bp.unlocksKnowledgeId) {
          this.grantIndividual(agent.id, bp.unlocksKnowledgeId, agent.householdId, agent.clanId);
          // Second grant institutionalizes verified invention into clan layer
          let clanSet = this.clan.get(agent.clanId);
          if (!clanSet) {
            clanSet = new Set();
            this.clan.set(agent.clanId, clanSet);
          }
          clanSet.add(bp.unlocksKnowledgeId);
        }
        this.discoveryCountByAgent.set(agent.id, (this.discoveryCountByAgent.get(agent.id) ?? 0) + 1);
        summary = `${agent.name} verified & adopted compositional invention "${bp.name}" (combining ${bp.componentKnowledgeIds.join(' + ')}) after ${proto.trialsCount} trial(s).`;

        history?.recordDiscovery({
          tick,
          day,
          key: `comp_${bp.id}_${agent.clanId}`,
          name: bp.name,
          category: 'invention',
          inventorId: agent.id,
          inventorName: agent.name,
          householdId: agent.householdId ?? undefined,
          clanId: agent.clanId,
          materialsUsed: bp.requiredMaterials,
          applications: [bp.description],
          description: `${bp.hypothesis} (${bp.componentKnowledgeIds.join(' + ')})`,
          impact: bp.description,
          location: { ...proto.location },
        });
      } else {
        proto.status = 'prototype';
        summary = `${agent.name} built a working prototype of "${bp.name}" (${proto.successCount}/${proto.trialsNeededToVerify} replications needed to verify).`;
      }
    } else {
      proto.failuresCount++;
      outcome = 'failed';
      summary = `${agent.name}'s prototype trial for "${bp.name}" failed (${proto.failuresCount} failure(s)), yielding structural lessons for the next attempt.`;
    }

    const rec: ExperimentRecord = {
      id: `exp_${this.nextExpSeq++}`,
      day,
      tick,
      agentId: agent.id,
      agentName: agent.name,
      clanId: agent.clanId,
      targetKnowledgeId: bp.unlocksKnowledgeId ?? bp.componentKnowledgeIds[0],
      prototypeId: proto.id,
      question: bp.hypothesis,
      materialsUsed: [...bp.requiredMaterials],
      outcome,
      insightGain: outcome === 'discovered' ? 1 : outcome === 'partial_insight' ? 0.5 : 0.15,
      summary,
    };
    this.experiments.unshift(rec);
    if (this.experiments.length > 180) this.experiments.pop();
    return { prototype: proto, record: rec };
  }

  public runExperiment(params: {
    agent: Inhabitant;
    targetId: KnowledgeId;
    availableMaterials: Set<MaterialId>;
    day: number;
    tick: number;
    history?: HistoryLog;
    researchBonus?: number;
  }): ExperimentRecord {
    const { agent, targetId, availableMaterials, day, tick, history, researchBonus = 0 } = params;
    const def = KNOWLEDGE_CATALOG[targetId];
    const hasMats =
      def.requiredMaterials.length === 0 ||
      def.requiredMaterials.some((m) => availableMaterials.has(m));
    const currentInsight = this.getInsight(agent.id, targetId);
    const inventiveness = agent.personality.inventiveness ?? agent.personality.curiosity;

    const skillFactor =
      (agent.skills.foraging +
        agent.skills.woodcutting +
        agent.skills.building +
        agent.skills.forestry) /
      16;
    const successChance = Math.min(
      0.92,
      Math.max(
        0.12,
        0.26 +
          agent.personality.curiosity * 0.18 +
          inventiveness * 0.12 +
          currentInsight * 0.55 +
          skillFactor * 0.2 +
          Math.max(0, Math.min(0.25, researchBonus)) +
          (hasMats ? 0.14 : -0.18) -
          def.difficulty * 0.35
      )
    );

    const roll = this.rand();
    let outcome: ExperimentRecord['outcome'];
    let insightGain = 0;
    let summary = '';

    if (roll < successChance) {
      outcome = 'discovered';
      insightGain = Number((1 - currentInsight).toFixed(2));
      this.grantIndividual(agent.id, targetId, agent.householdId, agent.clanId);
      this.discoveryCountByAgent.set(agent.id, (this.discoveryCountByAgent.get(agent.id) ?? 0) + 1);
      summary = `${agent.name} succeeded in testing "${def.name}" and mastered its practical principles.`;

      const existingDossier = this.dossiers.find((d) => d.knowledgeId === targetId);
      if (!existingDossier) {
        this.dossiers.push({
          knowledgeId: targetId,
          name: def.name,
          discoveredDay: day,
          discoveredTick: tick,
          discovererId: agent.id,
          discovererName: agent.name,
          clanId: agent.clanId,
          householdId: agent.householdId,
          location: { x: Math.round(agent.x), y: Math.round(agent.y), z: Math.round(agent.z) },
          question: def.questionPrompt,
          materialsUsed: [...def.requiredMaterials],
          processSummary: `Iterative hands-on trial driven by curiosity and local clan needs (prior insight ${Math.round(currentInsight * 100)}%).`,
          learnerIds: [agent.id],
          spreadLayers: ['individual', ...(agent.householdId ? (['household'] as const) : [])],
        });
      } else if (!existingDossier.learnerIds.includes(agent.id)) {
        existingDossier.learnerIds.push(agent.id);
      }

      history?.recordDiscovery({
        tick,
        day,
        key: `know_${targetId}`,
        name: def.name,
        category: def.domain,
        inventorId: agent.id,
        inventorName: agent.name,
        householdId: agent.householdId ?? undefined,
        clanId: agent.clanId ?? undefined,
        materialsUsed: def.requiredMaterials,
        applications: def.applications,
        description: def.description,
        impact: def.applications.join('; '),
        location: { x: Math.round(agent.x), y: Math.round(agent.y), z: Math.round(agent.z) },
      });
    } else if (roll < successChance + 0.42) {
      outcome = 'partial_insight';
      insightGain = Number((0.22 + agent.personality.curiosity * 0.14).toFixed(2));
      this.addInsight(agent.id, targetId, insightGain);
      summary = `${agent.name} gained partial insight (+${Math.round(insightGain * 100)}%) into ${def.name} through trial.`;
    } else {
      outcome = 'failed';
      insightGain = 0.08;
      this.addInsight(agent.id, targetId, insightGain);
      summary = `${agent.name}'s trial of ${def.name} failed, revealing what does not work (+8% insight).`;
    }

    const rec: ExperimentRecord = {
      id: `exp_${this.nextExpSeq++}`,
      day,
      tick,
      agentId: agent.id,
      agentName: agent.name,
      clanId: agent.clanId,
      targetKnowledgeId: targetId,
      question: def.questionPrompt,
      materialsUsed: [...def.requiredMaterials],
      outcome,
      insightGain,
      summary,
    };
    this.experiments.unshift(rec);
    if (this.experiments.length > 180) this.experiments.pop();
    return rec;
  }

  public teachKnowledge(params: {
    teacher: Inhabitant;
    learner: Inhabitant;
    knowledgeId?: KnowledgeId;
    day: number;
    tick: number;
  }): { taught: boolean; knowledgeId: KnowledgeId | null; promotedLayer: string | null } {
    const { teacher, learner } = params;
    const teacherSet = this.individual.get(teacher.id);
    if (!teacherSet || teacherSet.size === 0) {
      return { taught: false, knowledgeId: null, promotedLayer: null };
    }
    const learnerSet = this.individual.get(learner.id) ?? new Set<KnowledgeId>();
    let target: KnowledgeId | null = params.knowledgeId ?? null;
    if (!target || !teacherSet.has(target) || learnerSet.has(target)) {
      for (const k of teacherSet) {
        if (!learnerSet.has(k)) {
          target = k;
          break;
        }
      }
    }
    if (!target) return { taught: false, knowledgeId: null, promotedLayer: null };

    const newlyLearned = this.grantIndividual(learner.id, target, learner.householdId, learner.clanId);
    if (!newlyLearned) return { taught: false, knowledgeId: null, promotedLayer: null };

    this.teachCountByAgent.set(teacher.id, (this.teachCountByAgent.get(teacher.id) ?? 0) + 1);

    let promotedLayer: string | null = 'individual';
    const dossier = this.dossiers.find((d) => d.knowledgeId === target);
    if (dossier) {
      if (!dossier.learnerIds.includes(learner.id)) dossier.learnerIds.push(learner.id);
      if (learner.householdId && !dossier.spreadLayers.includes('household')) {
        dossier.spreadLayers.push('household');
        promotedLayer = 'household';
      }
      if (learner.clanId && this.clan.get(learner.clanId)?.has(target) && !dossier.spreadLayers.includes('clan')) {
        dossier.spreadLayers.push('clan');
        promotedLayer = 'clan';
      }
      if (teacher.clanId && learner.clanId && teacher.clanId !== learner.clanId) {
        this.interClanShared.add(target);
        if (!dossier.spreadLayers.includes('inter_clan')) dossier.spreadLayers.push('inter_clan');
        promotedLayer = 'inter_clan';
      }
    } else if (teacher.clanId && learner.clanId && teacher.clanId !== learner.clanId) {
      this.interClanShared.add(target);
      promotedLayer = 'inter_clan';
    }

    return { taught: true, knowledgeId: target, promotedLayer };
  }

  public stepInterClanExchange(clans: Clan[], inhabitants: Inhabitant[]): void {
    for (const c of clans) {
      for (const otherId of c.discoveredClanIds ?? []) {
        const rel = c.relations[otherId];
        if (!rel || (rel.status !== 'friendly' && rel.status !== 'allied' && rel.tradeCount < 1)) continue;
        const myKnown = this.clan.get(c.id);
        if (!myKnown) continue;
        for (const k of myKnown) {
          if (!this.hasClan(otherId, k) && this.rand() < 0.08) {
            const recipient = inhabitants.find((a) => a.alive && a.clanId === otherId && a.lifeStage === 'adult');
            if (recipient) {
              this.grantIndividual(recipient.id, k, recipient.householdId, otherId);
              this.interClanShared.add(k);
              const d = this.dossiers.find((x) => x.knowledgeId === k);
              if (d && !d.spreadLayers.includes('inter_clan')) d.spreadLayers.push('inter_clan');
            }
          }
        }
      }
    }
  }

  /**
   * Scientific Method Trial: tests a structured hypothesis with explicit variables.
   * Refuted or inconclusive experiments STILL teach the researcher, raising `scientificThinking`
   * and adding repeatable insight so failed trials meaningfully reduce future error.
   */
  public runScientificExperiment(params: {
    researcher: Inhabitant;
    targetKnowledgeId: KnowledgeId;
    hypothesis: string;
    variables: string[];
    availableMaterials: Set<MaterialId>;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): ScientificExperiment {
    const { researcher, targetKnowledgeId, hypothesis, variables, availableMaterials, day, tick, history } = params;
    const rec = this.runExperiment({
      agent: researcher,
      targetId: targetKnowledgeId,
      availableMaterials,
      day,
      tick,
      history,
    });
    const outcome: ScientificExperiment['outcome'] =
      rec.outcome === 'discovered'
        ? 'confirmed'
        : rec.outcome === 'partial_insight'
        ? 'inconclusive'
        : 'refuted';
    const skillDelta = outcome === 'confirmed' ? 0.045 : outcome === 'inconclusive' ? 0.025 : 0.02;
    if (researcher.mentalDevelopment) {
      const cap = Math.max(0.8, Math.min(2.0, researcher.genetics.cognitivePotential ?? 1.2));
      researcher.mentalDevelopment.scientificThinking = Number(
        Math.min(cap, (researcher.mentalDevelopment.scientificThinking ?? researcher.mentalDevelopment.reasoning) + skillDelta).toFixed(3)
      );
      researcher.mentalDevelopment.reasoning = Number(
        Math.min(cap, researcher.mentalDevelopment.reasoning + skillDelta * 0.5).toFixed(3)
      );
    }
    const exp: ScientificExperiment = {
      id: `sci_${this.nextExpSeq++}`,
      day,
      researcherId: researcher.id,
      researcherName: researcher.name,
      clanId: researcher.clanId,
      hypothesis,
      variables: [...variables],
      targetKnowledgeId,
      outcome,
      lessonsLearned:
        outcome === 'confirmed'
          ? `Hypothesis confirmed; practical principles of ${KNOWLEDGE_CATALOG[targetKnowledgeId].name} verified.`
          : outcome === 'inconclusive'
          ? `Partial signal observed across ${variables.join(', ')}; refined next trial (+${Math.round(rec.insightGain * 100)}% insight).`
          : `Hypothesis refuted; eliminated dead-end variable configuration and gained empirical rigor (+${Math.round(rec.insightGain * 100)}% insight).`,
      scientificSkillDelta: skillDelta,
    };
    this.scientificExperiments.unshift(exp);
    if (this.scientificExperiments.length > 150) this.scientificExperiments.pop();
    if (outcome === 'confirmed') {
      this.provenance.push({
        knowledgeId: targetKnowledgeId,
        holderId: researcher.id,
        originatorId: researcher.id,
        learnedFromId: null,
        transmissionMethod: 'experiment',
        day,
      });
    }
    return exp;
  }

  /**
   * Mortality-Gated Intergenerational Preservation Check:
   * When an inhabitant dies, checks every knowledge item they held.
   * If NO other living clan member knows it AND the clan lacks a durable archive (`record_keeping`
   * or an explicit writing archive institution), that unrecorded knowledge is genuinely LOST
   * from living clan mastery and logged honestly in world history!
   */
  public handleAgentDeathKnowledgeCheck(params: {
    deceased: Inhabitant;
    livingInhabitants: Inhabitant[];
    hasClanArchive: boolean;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): LostKnowledgeEvent[] {
    const { deceased, livingInhabitants, hasClanArchive, day, tick, history } = params;
    const held = this.individual.get(deceased.id);
    if (!held || held.size === 0) return [];

    const clanId = deceased.clanId;
    const archivePreserves =
      hasClanArchive || (clanId ? this.hasClan(clanId, 'record_keeping') : false);

    const lostNow: LostKnowledgeEvent[] = [];
    for (const kid of held) {
      const hasOtherLivingCarrier = livingInhabitants.some(
        (a) =>
          a.alive &&
          a.id !== deceased.id &&
          (!clanId || a.clanId === clanId) &&
          this.hasIndividual(a.id, kid)
      );
      if (hasOtherLivingCarrier || archivePreserves) continue;

      // Unrecorded knowledge dies with its sole living carrier!
      if (clanId) {
        this.community.get(clanId)?.delete(kid);
        this.clan.get(clanId)?.delete(kid);
      }
      if (deceased.householdId) {
        this.household.get(deceased.householdId)?.delete(kid);
      }
      const ev: LostKnowledgeEvent = {
        knowledgeId: kid,
        name: KNOWLEDGE_CATALOG[kid]?.name ?? kid,
        clanId,
        lastCarrierId: deceased.id,
        lastCarrierName: deceased.name,
        lostDay: day,
        reason: `${deceased.name} passed away without teaching a successor or preserving ${KNOWLEDGE_CATALOG[kid]?.name ?? kid} in a written archive.`,
      };
      this.lostKnowledgeLog.unshift(ev);
      if (this.lostKnowledgeLog.length > 120) this.lostKnowledgeLog.pop();
      lostNow.push(ev);

      history?.record({
        tick,
        day,
        category: 'discovery',
        title: `Knowledge Lost: ${ev.name}`,
        description: ev.reason,
        involvedAgentIds: [deceased.id],
        clanId: clanId ?? undefined,
        landmark: true,
      });
    }
    return lostNow;
  }

  /**
   * Authoritative Unified Invention Registry aggregating discoveries, compositional prototypes,
   * operational machines, assembled vehicles, and greenhouses into one clean single source of truth.
   */
  public getUnifiedInventionRegistry(extras?: {
    machines?: Array<{ id: string; name: string; kind: string; clanId: string; builtDay: number; operating: boolean; powered: boolean }>;
    vehicles?: Array<{ id: string; name: string; typeId: string; clanId: string; builtDay: number; domain: string }>;
    greenhouses?: Array<{ id: string; clanId: string; builtDay: number; frameMaterial: MaterialId; glazingMaterial: MaterialId }>;
  }): UnifiedInventionEntry[] {
    const entries: UnifiedInventionEntry[] = [];

    for (const d of this.dossiers) {
      entries.push({
        id: `reg_disc_${d.knowledgeId}`,
        name: d.name,
        kind: 'discovery',
        status: d.spreadLayers.includes('clan') || d.spreadLayers.includes('inter_clan') ? 'adopted' : 'verified',
        originatorName: d.discovererName,
        clanId: d.clanId,
        day: d.discoveredDay,
        materialsUsed: [...d.materialsUsed],
        energyOrFuel: 'human_labor',
        verificationSummary: `Mastered by ${d.learnerIds.length} resident(s); layers: ${d.spreadLayers.join(', ')}`,
        visualDescriptor: `knowledge_tablet_${d.knowledgeId}`,
      });
    }

    for (const p of this.prototypes) {
      entries.push({
        id: `reg_proto_${p.id}`,
        name: p.name,
        kind: 'prototype',
        status: p.status,
        originatorName: p.discovererName,
        clanId: p.clanId,
        day: p.verifiedDay ?? p.createdDay,
        materialsUsed: [],
        energyOrFuel: 'experimental_craft',
        verificationSummary: `${p.successCount}/${p.trialsNeededToVerify} successful trials (${p.failuresCount} failures)`,
        visualDescriptor: `prototype_${p.blueprintId}`,
      });
    }

    for (const m of extras?.machines ?? []) {
      entries.push({
        id: `reg_mach_${m.id}`,
        name: m.name,
        kind: 'machine',
        status: m.operating ? 'operational' : m.powered ? 'verified' : 'prototype',
        originatorName: `Clan ${m.clanId} Workshop`,
        clanId: m.clanId,
        day: m.builtDay,
        materialsUsed: [],
        energyOrFuel: m.kind === 'water_mill' ? 'water_flow' : m.kind === 'steam_engine' ? 'coal_or_coke' : 'electricity',
        verificationSummary: m.operating ? 'Actively performing conserved input->output work' : m.powered ? 'Powered standby' : 'Awaiting power',
        visualDescriptor: `3d_machine_${m.kind}`,
      });
    }

    for (const v of extras?.vehicles ?? []) {
      entries.push({
        id: `reg_veh_${v.id}`,
        name: v.name,
        kind: 'vehicle',
        status: 'operational',
        originatorName: `Clan ${v.clanId} Transport Yard`,
        clanId: v.clanId,
        day: v.builtDay,
        materialsUsed: [],
        energyOrFuel: v.domain === 'land' ? 'muscle_or_fuel' : v.domain === 'water' ? 'wind_or_steam' : 'refined_fuel',
        verificationSummary: `Operational ${v.domain} vehicle (${v.typeId})`,
        visualDescriptor: `3d_vehicle_${v.typeId}`,
      });
    }

    for (const g of extras?.greenhouses ?? []) {
      entries.push({
        id: `reg_gh_${g.id}`,
        name: 'Glazed Microclimate Greenhouse',
        kind: 'structure',
        status: 'operational',
        originatorName: `Clan ${g.clanId} Builders`,
        clanId: g.clanId,
        day: g.builtDay,
        materialsUsed: [g.frameMaterial, g.glazingMaterial],
        energyOrFuel: 'passive_solar',
        verificationSummary: 'Active frost protection (+9C..+14C) and moisture retention',
        visualDescriptor: '3d_greenhouse_glazed',
      });
    }

    return entries.sort((a, b) => b.day - a.day);
  }

  public getSummary(clans: Clan[], inhabitants: Inhabitant[]) {
    let topTeacherId: string | null = null;
    let topTeachCount = 0;
    for (const [id, cnt] of this.teachCountByAgent.entries()) {
      if (cnt > topTeachCount) {
        topTeachCount = cnt;
        topTeacherId = id;
      }
    }
    let topDiscovererId: string | null = null;
    let topDiscoveryCount = 0;
    for (const [id, cnt] of this.discoveryCountByAgent.entries()) {
      if (cnt > topDiscoveryCount) {
        topDiscoveryCount = cnt;
        topDiscovererId = id;
      }
    }
    const byId = (id: string | null) => (id ? inhabitants.find((a) => a.id === id)?.name ?? id : null);
    return {
      totalDossiers: this.dossiers.length,
      totalExperiments: this.experiments.length,
      totalScientificExperiments: this.scientificExperiments.length,
      totalPrototypes: this.prototypes.length,
      adoptedInventions: this.prototypes.filter((p) => p.status === 'adopted' || p.status === 'verified').length,
      failedExperiments: this.experiments.filter((e) => e.outcome === 'failed').length,
      lostKnowledgeCount: this.lostKnowledgeLog.length,
      interClanSharedCount: this.interClanShared.size,
      topTeacher: topTeacherId ? { id: topTeacherId, name: byId(topTeacherId)!, count: topTeachCount } : null,
      topDiscoverer: topDiscovererId
        ? { id: topDiscovererId, name: byId(topDiscovererId)!, count: topDiscoveryCount }
        : null,
      clanKnowledgeCounts: clans.map((c) => ({
        clanId: c.id,
        clanName: c.name,
        known: this.getClanKnowledge(c.id),
      })),
    };
  }

  public exportState(): SerializedKnowledgeState {
    const mapToObj = (m: Map<string, Set<KnowledgeId>>) => {
      const out: Record<string, KnowledgeId[]> = {};
      for (const [k, v] of m.entries()) out[k] = Array.from(v);
      return out;
    };
    const insightObj: Record<string, Record<string, number>> = {};
    for (const [aid, im] of this.insightProgress.entries()) {
      insightObj[aid] = {};
      for (const [kid, val] of im.entries()) insightObj[aid][kid] = val;
    }
    const conceptMasteryObj: Record<string, Record<string, ConceptMasteryRecord>> = {};
    for (const [aid, cmap] of this.conceptMastery.entries()) {
      conceptMasteryObj[aid] = {};
      for (const [cid, rec] of cmap.entries()) conceptMasteryObj[aid][cid] = { ...rec };
    }
    const strSetMapToObj = (m: Map<string, Set<string>>) => {
      const out: Record<string, string[]> = {};
      for (const [k, v] of m.entries()) out[k] = Array.from(v);
      return out;
    };
    return {
      individual: mapToObj(this.individual),
      household: mapToObj(this.household),
      community: mapToObj(this.community),
      clan: mapToObj(this.clan),
      interClanShared: Array.from(this.interClanShared),
      insightProgress: insightObj,
      experiments: JSON.parse(JSON.stringify(this.experiments)),
      dossiers: JSON.parse(JSON.stringify(this.dossiers)),
      prototypes: JSON.parse(JSON.stringify(this.prototypes)),
      provenance: JSON.parse(JSON.stringify(this.provenance)),
      lostKnowledgeLog: JSON.parse(JSON.stringify(this.lostKnowledgeLog)),
      scientificExperiments: JSON.parse(JSON.stringify(this.scientificExperiments)),
      teachCountByAgent: Object.fromEntries(this.teachCountByAgent.entries()),
      discoveryCountByAgent: Object.fromEntries(this.discoveryCountByAgent.entries()),
      conceptMastery: conceptMasteryObj,
      clanConcepts: strSetMapToObj(this.clanConcepts),
      archivedConceptsByClan: strSetMapToObj(this.archivedConceptsByClan),
      conceptTeachingSessionsCount: this.conceptTeachingSessionsCount,
      conceptDecayEventsCount: this.conceptDecayEventsCount,
      nextExpSeq: this.nextExpSeq,
      nextProtoSeq: this.nextProtoSeq,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedKnowledgeState | null, fallbackInhabitants?: Inhabitant[]): void {
    this.individual.clear();
    this.household.clear();
    this.community.clear();
    this.clan.clear();
    this.interClanShared.clear();
    this.insightProgress.clear();
    this.teachCountByAgent.clear();
    this.discoveryCountByAgent.clear();
    this.conceptMastery.clear();
    this.clanConcepts.clear();
    this.archivedConceptsByClan.clear();
    this.conceptTeachingSessionsCount = 0;
    this.conceptDecayEventsCount = 0;

    if (!data) {
      this.experiments = [];
      this.dossiers = [];
      this.prototypes = [];
      this.provenance = [];
      this.lostKnowledgeLog = [];
      this.scientificExperiments = [];
      this.nextExpSeq = 1;
      this.nextProtoSeq = 1;
      if (fallbackInhabitants) this.initializeFounders(fallbackInhabitants);
      return;
    }

    const loadMap = (src: Record<string, KnowledgeId[]> | undefined, dst: Map<string, Set<KnowledgeId>>) => {
      if (!src) return;
      for (const [k, arr] of Object.entries(src)) {
        if (Array.isArray(arr)) dst.set(k, new Set(arr));
      }
    };
    loadMap(data.individual, this.individual);
    loadMap(data.household, this.household);
    loadMap(data.community, this.community);
    loadMap(data.clan, this.clan);
    for (const k of data.interClanShared ?? []) this.interClanShared.add(k);
    for (const [aid, rec] of Object.entries(data.insightProgress ?? {})) {
      const m = new Map<KnowledgeId, number>();
      for (const [kid, val] of Object.entries(rec)) m.set(kid as KnowledgeId, Number(val));
      this.insightProgress.set(aid, m);
    }
    this.experiments = Array.isArray(data.experiments) ? JSON.parse(JSON.stringify(data.experiments)) : [];
    this.dossiers = Array.isArray(data.dossiers) ? JSON.parse(JSON.stringify(data.dossiers)) : [];
    this.prototypes = Array.isArray(data.prototypes) ? JSON.parse(JSON.stringify(data.prototypes)) : [];
    this.provenance = Array.isArray(data.provenance) ? JSON.parse(JSON.stringify(data.provenance)) : [];
    this.lostKnowledgeLog = Array.isArray(data.lostKnowledgeLog) ? JSON.parse(JSON.stringify(data.lostKnowledgeLog)) : [];
    this.scientificExperiments = Array.isArray(data.scientificExperiments)
      ? JSON.parse(JSON.stringify(data.scientificExperiments))
      : [];
    for (const [k, v] of Object.entries(data.teachCountByAgent ?? {})) this.teachCountByAgent.set(k, Number(v));
    for (const [k, v] of Object.entries(data.discoveryCountByAgent ?? {})) this.discoveryCountByAgent.set(k, Number(v));

    // Load Living Knowledge Graph state or backfill cleanly from legacy individual/clan knowledge
    if (data.conceptMastery && Object.keys(data.conceptMastery).length > 0) {
      for (const [aid, cmap] of Object.entries(data.conceptMastery)) {
        const m = new Map<string, ConceptMasteryRecord>();
        for (const [cid, rec] of Object.entries(cmap)) {
          if (rec && LIVING_KNOWLEDGE_GRAPH[cid]) m.set(cid, { ...rec });
        }
        this.conceptMastery.set(aid, m);
      }
    } else {
      for (const [aid, kset] of this.individual.entries()) {
        for (const kid of kset) {
          if (LIVING_KNOWLEDGE_GRAPH[kid]) {
            this.recordConceptMastery(aid, kid, 68, 1, null, null, false);
          }
        }
      }
    }
    for (const [cid, arr] of Object.entries(data.clanConcepts ?? {})) {
      if (Array.isArray(arr)) this.clanConcepts.set(cid, new Set(arr));
    }
    for (const [cid, arr] of Object.entries(data.archivedConceptsByClan ?? {})) {
      if (Array.isArray(arr)) this.archivedConceptsByClan.set(cid, new Set(arr));
    }
    // Backfill clanConcepts from legacy clan/community maps if empty
    for (const [cid, kset] of this.clan.entries()) {
      let cset = this.clanConcepts.get(cid);
      if (!cset) {
        cset = new Set();
        this.clanConcepts.set(cid, cset);
      }
      for (const kid of kset) if (LIVING_KNOWLEDGE_GRAPH[kid]) cset.add(kid);
    }
    this.conceptTeachingSessionsCount = Number(data.conceptTeachingSessionsCount ?? 0);
    this.conceptDecayEventsCount = Number(data.conceptDecayEventsCount ?? 0);

    this.nextExpSeq = Number(data.nextExpSeq ?? 1);
    this.nextProtoSeq = Number(data.nextProtoSeq ?? this.prototypes.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
