/**
 * Shared Civilization Construction Project Lifecycle, Expanded Functional Building Catalogue,
 * Cultural Architecture Progression, Creative Problem-Solving Framework & Notable Citizens.
 *
 * Implements Phases 3, 4, 5 & 6 of the Civilization Evolution Architecture:
 * - Shared project lifecycle:
 *     proposed -> planned -> resources_gathered -> in_progress -> completed -> operational -> improved (or abandoned safely)
 * - 27 functional building types — every structure confers real, measurable simulation effects
 *   (housing beds, storage capacity, food yield, crafting efficiency, research preservation,
 *   medical healing, energy generation, civic diplomacy, port/transport throughput).
 * - Deterministic creative problem-solving: clans analyze live shortages (food, shelter, storage,
 *   water, transport, production, health, knowledge) through their evolving personality,
 *   available materials, knowledge, and individual ambitions — solving the same problem differently.
 * - Circular dependency detection & safe abandonment of stalled projects so incomplete ghosts never accumulate.
 */

import { MaterialId, getMaterial } from './materials';
import { Inventory, getItemCount, removeItemFromInventory } from './inventory';
import type { Clan, ClanPersonalityTendency } from './society';
import type { Inhabitant } from './inhabitants';
import type { HistoryLog } from './history';

export type ProjectStatus =
  | 'proposed'
  | 'planned'
  | 'resources_gathered'
  | 'in_progress'
  | 'completed'
  | 'operational'
  | 'improved'
  | 'abandoned';

export type FunctionalBuildingKind =
  | 'house'
  | 'multi_story_home'
  | 'apartment_complex'
  | 'barn'
  | 'workshop'
  | 'blacksmith'
  | 'warehouse'
  | 'granary'
  | 'market_hall'
  | 'inn'
  | 'school'
  | 'library'
  | 'hospital'
  | 'town_hall'
  | 'community_center'
  | 'gathering_hall'
  | 'research_facility'
  | 'factory'
  | 'power_station'
  | 'greenhouse_complex'
  | 'mill'
  | 'water_treatment'
  | 'transport_depot'
  | 'port_dock'
  | 'mining_facility'
  | 'laboratory'
  | 'advanced_manufacturing'
  | 'training_ground'
  | 'international_stadium';

export type ConstructionEra =
  | 'primitive'
  | 'developing_settlement'
  | 'established_town'
  | 'advanced_city'
  | 'industrial'
  | 'technological'
  | 'space_age';

export type CulturalArchStyle =
  | 'timber_meadow'
  | 'stone_highland'
  | 'clay_coastal'
  | 'boreal_hearth'
  | 'courtyard_plaza'
  | 'industrial_steel';

export type ProblemDomain =
  | 'food_shortage'
  | 'storage_pressure'
  | 'housing_crowding'
  | 'water_scarcity'
  | 'terrain_transport'
  | 'production_bottleneck'
  | 'health_sanitation'
  | 'knowledge_curiosity'
  | 'trade_opportunity';

export interface BuildingEffects {
  housingBeds: number;
  storageCapacityKg: number;
  foodYieldBonusPct: number;
  craftingSpeedBonusPct: number;
  researchSpeedBonusPct: number;
  knowledgePreservationBonus: number;
  medicalRecoveryBonusPct: number;
  energyOutputKw: number;
  tradeThroughputBonusPct: number;
  waterSanitationBonus: number;
}

export interface FunctionalBuildingSpec {
  kind: FunctionalBuildingKind;
  name: string;
  era: ConstructionEra;
  stories: number;
  hasBasement: boolean;
  footprintM: { w: number; d: number; h: number };
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  requiredKnowledgeIds: string[];
  laborHoursRequired: number;
  effects: BuildingEffects;
  solvesProblems: ProblemDomain[];
  personalityAffinity: ClanPersonalityTendency[];
}

export const FUNCTIONAL_BUILDING_CATALOG: Record<FunctionalBuildingKind, FunctionalBuildingSpec> = {
  house: {
    kind: 'house', name: 'Timber & Stone House', era: 'primitive', stories: 1, hasBasement: false,
    footprintM: { w: 5, d: 5, h: 3.4 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 6 }, { materialId: MaterialId.RAW_STONE, quantity: 4 }],
    requiredKnowledgeIds: [], laborHoursRequired: 10,
    effects: { housingBeds: 4, storageCapacityKg: 120, foodYieldBonusPct: 0, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 4, energyOutputKw: 0, tradeThroughputBonusPct: 0, waterSanitationBonus: 0 },
    solvesProblems: ['housing_crowding'], personalityAffinity: ['construction', 'culture'],
  },
  multi_story_home: {
    kind: 'multi_story_home', name: 'Two-Story Family Residence', era: 'developing_settlement', stories: 2, hasBasement: true,
    footprintM: { w: 6, d: 6, h: 6.2 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 10 }, { materialId: MaterialId.STONE_BRICK, quantity: 8 }],
    requiredKnowledgeIds: ['timber_framing'], laborHoursRequired: 18,
    effects: { housingBeds: 8, storageCapacityKg: 260, foodYieldBonusPct: 0, craftingSpeedBonusPct: 4, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 6, energyOutputKw: 0, tradeThroughputBonusPct: 0, waterSanitationBonus: 2 },
    solvesProblems: ['housing_crowding', 'storage_pressure'], personalityAffinity: ['construction'],
  },
  apartment_complex: {
    kind: 'apartment_complex', name: 'Multi-Story Apartment Block', era: 'advanced_city', stories: 4, hasBasement: true,
    footprintM: { w: 10, d: 8, h: 12.4 },
    requiredMaterials: [{ materialId: MaterialId.CONCRETE, quantity: 16 }, { materialId: MaterialId.STEEL_INGOT, quantity: 8 }, { materialId: MaterialId.GLASS_PANE, quantity: 6 }],
    requiredKnowledgeIds: ['masonry_sanitation'], laborHoursRequired: 36,
    effects: { housingBeds: 28, storageCapacityKg: 600, foodYieldBonusPct: 0, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 8, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 6 },
    solvesProblems: ['housing_crowding'], personalityAffinity: ['construction', 'diplomacy'],
  },
  barn: {
    kind: 'barn', name: 'Livestock & Harvest Barn', era: 'developing_settlement', stories: 2, hasBasement: false,
    footprintM: { w: 7, d: 6, h: 5.2 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 10 }, { materialId: MaterialId.RAW_STONE, quantity: 4 }],
    requiredKnowledgeIds: ['animal_domestication'], laborHoursRequired: 14,
    effects: { housingBeds: 0, storageCapacityKg: 900, foodYieldBonusPct: 14, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 0, waterSanitationBonus: 0 },
    solvesProblems: ['food_shortage', 'storage_pressure'], personalityAffinity: ['agriculture'],
  },
  workshop: {
    kind: 'workshop', name: 'Artisan Timber Workshop', era: 'primitive', stories: 1, hasBasement: false,
    footprintM: { w: 5.5, d: 5, h: 3.6 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 6 }, { materialId: MaterialId.RAW_STONE, quantity: 4 }],
    requiredKnowledgeIds: ['stone_knapping'], laborHoursRequired: 12,
    effects: { housingBeds: 0, storageCapacityKg: 240, foodYieldBonusPct: 0, craftingSpeedBonusPct: 18, researchSpeedBonusPct: 6, knowledgePreservationBonus: 4, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 0 },
    solvesProblems: ['production_bottleneck'], personalityAffinity: ['construction', 'science'],
  },
  blacksmith: {
    kind: 'blacksmith', name: 'Stone Forge & Blacksmith', era: 'developing_settlement', stories: 1, hasBasement: false,
    footprintM: { w: 6, d: 5.5, h: 4.0 },
    requiredMaterials: [{ materialId: MaterialId.RAW_STONE, quantity: 10 }, { materialId: MaterialId.CLAY, quantity: 4 }, { materialId: MaterialId.CHARCOAL, quantity: 4 }],
    requiredKnowledgeIds: ['metallurgy_smelting'], laborHoursRequired: 18,
    effects: { housingBeds: 0, storageCapacityKg: 300, foodYieldBonusPct: 0, craftingSpeedBonusPct: 28, researchSpeedBonusPct: 8, knowledgePreservationBonus: 5, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 8, waterSanitationBonus: 0 },
    solvesProblems: ['production_bottleneck'], personalityAffinity: ['construction', 'defense'],
  },
  warehouse: {
    kind: 'warehouse', name: 'Bulk Logistics Warehouse', era: 'developing_settlement', stories: 1, hasBasement: true,
    footprintM: { w: 8, d: 6.5, h: 4.8 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 10 }, { materialId: MaterialId.STONE_BRICK, quantity: 6 }],
    requiredKnowledgeIds: ['timber_framing'], laborHoursRequired: 16,
    effects: { housingBeds: 0, storageCapacityKg: 2400, foodYieldBonusPct: 0, craftingSpeedBonusPct: 4, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 12, waterSanitationBonus: 0 },
    solvesProblems: ['storage_pressure', 'trade_opportunity'], personalityAffinity: ['trade', 'construction'],
  },
  granary: {
    kind: 'granary', name: 'Raised Community Granary', era: 'developing_settlement', stories: 2, hasBasement: true,
    footprintM: { w: 5.5, d: 5.5, h: 4.6 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 8 }, { materialId: MaterialId.RAW_STONE, quantity: 6 }],
    requiredKnowledgeIds: ['seed_cultivation'], laborHoursRequired: 14,
    effects: { housingBeds: 0, storageCapacityKg: 1400, foodYieldBonusPct: 10, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 0 },
    solvesProblems: ['food_shortage', 'storage_pressure'], personalityAffinity: ['agriculture'],
  },
  market_hall: {
    kind: 'market_hall', name: 'Covered Market Hall', era: 'established_town', stories: 1, hasBasement: false,
    footprintM: { w: 9, d: 7, h: 4.6 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 10 }, { materialId: MaterialId.STONE_BRICK, quantity: 8 }, { materialId: MaterialId.CLOTH, quantity: 4 }],
    requiredKnowledgeIds: ['record_keeping'], laborHoursRequired: 20,
    effects: { housingBeds: 0, storageCapacityKg: 800, foodYieldBonusPct: 4, craftingSpeedBonusPct: 4, researchSpeedBonusPct: 2, knowledgePreservationBonus: 4, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 26, waterSanitationBonus: 0 },
    solvesProblems: ['trade_opportunity', 'food_shortage'], personalityAffinity: ['trade', 'diplomacy'],
  },
  inn: {
    kind: 'inn', name: 'Travelers Hearth & Inn', era: 'established_town', stories: 2, hasBasement: true,
    footprintM: { w: 7, d: 6, h: 6.0 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 10 }, { materialId: MaterialId.RAW_STONE, quantity: 6 }],
    requiredKnowledgeIds: ['hearth_cooking'], laborHoursRequired: 18,
    effects: { housingBeds: 6, storageCapacityKg: 300, foodYieldBonusPct: 0, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 4, knowledgePreservationBonus: 6, medicalRecoveryBonusPct: 6, energyOutputKw: 0, tradeThroughputBonusPct: 14, waterSanitationBonus: 0 },
    solvesProblems: ['housing_crowding', 'trade_opportunity'], personalityAffinity: ['culture', 'diplomacy', 'trade'],
  },
  school: {
    kind: 'school', name: 'Community Schoolhouse', era: 'established_town', stories: 1, hasBasement: false,
    footprintM: { w: 7, d: 6, h: 4.2 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 8 }, { materialId: MaterialId.STONE_BRICK, quantity: 6 }],
    requiredKnowledgeIds: ['record_keeping'], laborHoursRequired: 16,
    effects: { housingBeds: 0, storageCapacityKg: 120, foodYieldBonusPct: 0, craftingSpeedBonusPct: 6, researchSpeedBonusPct: 18, knowledgePreservationBonus: 22, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 0, waterSanitationBonus: 0 },
    solvesProblems: ['knowledge_curiosity'], personalityAffinity: ['science', 'culture'],
  },
  library: {
    kind: 'library', name: 'Archive & Knowledge Library', era: 'established_town', stories: 2, hasBasement: true,
    footprintM: { w: 8, d: 7, h: 6.4 },
    requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 12 }, { materialId: MaterialId.TIMBER_PLANK, quantity: 8 }, { materialId: MaterialId.GLASS_PANE, quantity: 2 }],
    requiredKnowledgeIds: ['record_keeping'], laborHoursRequired: 24,
    effects: { housingBeds: 0, storageCapacityKg: 200, foodYieldBonusPct: 0, craftingSpeedBonusPct: 6, researchSpeedBonusPct: 26, knowledgePreservationBonus: 45, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 0 },
    solvesProblems: ['knowledge_curiosity'], personalityAffinity: ['science', 'culture'],
  },
  hospital: {
    kind: 'hospital', name: 'Clinic & Public Hospital', era: 'established_town', stories: 2, hasBasement: true,
    footprintM: { w: 9, d: 7, h: 6.4 },
    requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 10 }, { materialId: MaterialId.TIMBER_PLANK, quantity: 8 }, { materialId: MaterialId.HERBS, quantity: 6 }],
    requiredKnowledgeIds: ['herbal_medicine'], laborHoursRequired: 22,
    effects: { housingBeds: 4, storageCapacityKg: 240, foodYieldBonusPct: 0, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 8, knowledgePreservationBonus: 10, medicalRecoveryBonusPct: 35, energyOutputKw: 0, tradeThroughputBonusPct: 0, waterSanitationBonus: 14 },
    solvesProblems: ['health_sanitation'], personalityAffinity: ['science', 'diplomacy', 'culture'],
  },
  town_hall: {
    kind: 'town_hall', name: 'Civic Town Hall', era: 'established_town', stories: 2, hasBasement: true,
    footprintM: { w: 9, d: 8, h: 7.4 },
    requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 14 }, { materialId: MaterialId.TIMBER_PLANK, quantity: 10 }],
    requiredKnowledgeIds: ['record_keeping'], laborHoursRequired: 26,
    effects: { housingBeds: 0, storageCapacityKg: 400, foodYieldBonusPct: 0, craftingSpeedBonusPct: 6, researchSpeedBonusPct: 8, knowledgePreservationBonus: 18, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 16, waterSanitationBonus: 6 },
    solvesProblems: ['trade_opportunity', 'knowledge_curiosity'], personalityAffinity: ['diplomacy', 'culture'],
  },
  community_center: {
    kind: 'community_center', name: 'Neighborhood Community Center', era: 'developing_settlement', stories: 1, hasBasement: false,
    footprintM: { w: 7, d: 6, h: 4.2 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 8 }, { materialId: MaterialId.RAW_STONE, quantity: 6 }],
    requiredKnowledgeIds: [], laborHoursRequired: 14,
    effects: { housingBeds: 2, storageCapacityKg: 220, foodYieldBonusPct: 0, craftingSpeedBonusPct: 4, researchSpeedBonusPct: 6, knowledgePreservationBonus: 10, medicalRecoveryBonusPct: 6, energyOutputKw: 0, tradeThroughputBonusPct: 6, waterSanitationBonus: 0 },
    solvesProblems: ['knowledge_curiosity', 'housing_crowding'], personalityAffinity: ['culture', 'diplomacy'],
  },
  gathering_hall: {
    kind: 'gathering_hall', name: 'Clan Great Gathering Hall', era: 'primitive', stories: 1, hasBasement: false,
    footprintM: { w: 8, d: 6, h: 4.8 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 10 }, { materialId: MaterialId.RAW_STONE, quantity: 6 }],
    requiredKnowledgeIds: [], laborHoursRequired: 14,
    effects: { housingBeds: 2, storageCapacityKg: 260, foodYieldBonusPct: 0, craftingSpeedBonusPct: 4, researchSpeedBonusPct: 6, knowledgePreservationBonus: 12, medicalRecoveryBonusPct: 4, energyOutputKw: 0, tradeThroughputBonusPct: 8, waterSanitationBonus: 0 },
    solvesProblems: ['trade_opportunity', 'knowledge_curiosity'], personalityAffinity: ['culture', 'diplomacy'],
  },
  research_facility: {
    kind: 'research_facility', name: 'Applied Research Institute', era: 'advanced_city', stories: 2, hasBasement: true,
    footprintM: { w: 9, d: 8, h: 7.2 },
    requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 12 }, { materialId: MaterialId.GLASS_PANE, quantity: 6 }, { materialId: MaterialId.COPPER_WIRE, quantity: 6 }],
    requiredKnowledgeIds: ['glassmaking', 'record_keeping'], laborHoursRequired: 30,
    effects: { housingBeds: 0, storageCapacityKg: 350, foodYieldBonusPct: 4, craftingSpeedBonusPct: 10, researchSpeedBonusPct: 38, knowledgePreservationBonus: 40, medicalRecoveryBonusPct: 8, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 4 },
    solvesProblems: ['knowledge_curiosity', 'production_bottleneck'], personalityAffinity: ['science'],
  },
  factory: {
    kind: 'factory', name: 'Mechanized Production Factory', era: 'industrial', stories: 2, hasBasement: true,
    footprintM: { w: 12, d: 9, h: 7.5 },
    requiredMaterials: [{ materialId: MaterialId.STEEL_INGOT, quantity: 14 }, { materialId: MaterialId.CONCRETE, quantity: 14 }, { materialId: MaterialId.COPPER_WIRE, quantity: 8 }],
    requiredKnowledgeIds: ['steam_engineering'], laborHoursRequired: 40,
    effects: { housingBeds: 0, storageCapacityKg: 1800, foodYieldBonusPct: 0, craftingSpeedBonusPct: 48, researchSpeedBonusPct: 8, knowledgePreservationBonus: 6, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 22, waterSanitationBonus: 0 },
    solvesProblems: ['production_bottleneck', 'storage_pressure'], personalityAffinity: ['construction', 'trade'],
  },
  power_station: {
    kind: 'power_station', name: 'Civic Power Generation Station', era: 'industrial', stories: 2, hasBasement: true,
    footprintM: { w: 10, d: 8, h: 6.8 },
    requiredMaterials: [{ materialId: MaterialId.STEEL_INGOT, quantity: 12 }, { materialId: MaterialId.COPPER_WIRE, quantity: 12 }, { materialId: MaterialId.CONCRETE, quantity: 12 }],
    requiredKnowledgeIds: ['electrical_science'], laborHoursRequired: 36,
    effects: { housingBeds: 0, storageCapacityKg: 300, foodYieldBonusPct: 0, craftingSpeedBonusPct: 16, researchSpeedBonusPct: 10, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 4, energyOutputKw: 120, tradeThroughputBonusPct: 6, waterSanitationBonus: 4 },
    solvesProblems: ['production_bottleneck'], personalityAffinity: ['science', 'construction'],
  },
  greenhouse_complex: {
    kind: 'greenhouse_complex', name: 'Glazed Greenhouse Complex', era: 'established_town', stories: 1, hasBasement: false,
    footprintM: { w: 9, d: 6, h: 4.0 },
    requiredMaterials: [{ materialId: MaterialId.GLASS_PANE, quantity: 8 }, { materialId: MaterialId.TIMBER_PLANK, quantity: 8 }, { materialId: MaterialId.FERTILE_SOIL, quantity: 6 }],
    requiredKnowledgeIds: ['glassmaking', 'seed_cultivation'], laborHoursRequired: 20,
    effects: { housingBeds: 0, storageCapacityKg: 320, foodYieldBonusPct: 32, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 6, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 4, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 4 },
    solvesProblems: ['food_shortage'], personalityAffinity: ['agriculture', 'science'],
  },
  mill: {
    kind: 'mill', name: 'Grain & Timber Water/Wind Mill', era: 'developing_settlement', stories: 2, hasBasement: false,
    footprintM: { w: 6, d: 6, h: 6.8 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 10 }, { materialId: MaterialId.RAW_STONE, quantity: 8 }, { materialId: MaterialId.CORDAGE, quantity: 4 }],
    requiredKnowledgeIds: ['timber_framing'], laborHoursRequired: 18,
    effects: { housingBeds: 0, storageCapacityKg: 520, foodYieldBonusPct: 22, craftingSpeedBonusPct: 14, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 12, tradeThroughputBonusPct: 6, waterSanitationBonus: 0 },
    solvesProblems: ['food_shortage', 'production_bottleneck'], personalityAffinity: ['agriculture', 'construction'],
  },
  water_treatment: {
    kind: 'water_treatment', name: 'Sand-Bed Water Treatment Works', era: 'established_town', stories: 1, hasBasement: true,
    footprintM: { w: 8, d: 7, h: 3.8 },
    requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 10 }, { materialId: MaterialId.SAND, quantity: 8 }, { materialId: MaterialId.CHARCOAL, quantity: 6 }],
    requiredKnowledgeIds: ['hydraulic_engineering'], laborHoursRequired: 22,
    effects: { housingBeds: 0, storageCapacityKg: 200, foodYieldBonusPct: 6, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 18, energyOutputKw: 0, tradeThroughputBonusPct: 0, waterSanitationBonus: 34 },
    solvesProblems: ['water_scarcity', 'health_sanitation'], personalityAffinity: ['science', 'construction'],
  },
  transport_depot: {
    kind: 'transport_depot', name: 'Cart, Wagon & Transit Depot', era: 'developing_settlement', stories: 1, hasBasement: false,
    footprintM: { w: 8, d: 6, h: 4.2 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 10 }, { materialId: MaterialId.RAW_STONE, quantity: 6 }, { materialId: MaterialId.CORDAGE, quantity: 4 }],
    requiredKnowledgeIds: ['wheel_transport'], laborHoursRequired: 16,
    effects: { housingBeds: 0, storageCapacityKg: 700, foodYieldBonusPct: 0, craftingSpeedBonusPct: 6, researchSpeedBonusPct: 0, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 24, waterSanitationBonus: 0 },
    solvesProblems: ['terrain_transport', 'trade_opportunity'], personalityAffinity: ['exploration', 'trade'],
  },
  port_dock: {
    kind: 'port_dock', name: 'Timber Harbor & Cargo Dock', era: 'established_town', stories: 1, hasBasement: false,
    footprintM: { w: 10, d: 6, h: 3.6 },
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 14 }, { materialId: MaterialId.CORDAGE, quantity: 6 }, { materialId: MaterialId.RAW_STONE, quantity: 8 }],
    requiredKnowledgeIds: ['boatbuilding'], laborHoursRequired: 22,
    effects: { housingBeds: 0, storageCapacityKg: 1100, foodYieldBonusPct: 10, craftingSpeedBonusPct: 0, researchSpeedBonusPct: 4, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 30, waterSanitationBonus: 0 },
    solvesProblems: ['terrain_transport', 'trade_opportunity', 'food_shortage'], personalityAffinity: ['exploration', 'trade'],
  },
  mining_facility: {
    kind: 'mining_facility', name: 'Shaft Headframe & Ore Works', era: 'developing_settlement', stories: 2, hasBasement: true,
    footprintM: { w: 7, d: 7, h: 6.2 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 12 }, { materialId: MaterialId.CORDAGE, quantity: 6 }, { materialId: MaterialId.RAW_STONE, quantity: 6 }],
    requiredKnowledgeIds: ['metallurgy_smelting'], laborHoursRequired: 20,
    effects: { housingBeds: 0, storageCapacityKg: 900, foodYieldBonusPct: 0, craftingSpeedBonusPct: 22, researchSpeedBonusPct: 6, knowledgePreservationBonus: 0, medicalRecoveryBonusPct: 0, energyOutputKw: 0, tradeThroughputBonusPct: 10, waterSanitationBonus: 0 },
    solvesProblems: ['production_bottleneck'], personalityAffinity: ['construction', 'exploration'],
  },
  laboratory: {
    kind: 'laboratory', name: 'Precision Science Laboratory', era: 'technological', stories: 2, hasBasement: true,
    footprintM: { w: 10, d: 8, h: 7.4 },
    requiredMaterials: [{ materialId: MaterialId.STEEL_INGOT, quantity: 10 }, { materialId: MaterialId.GLASS_PANE, quantity: 8 }, { materialId: MaterialId.SILICON_WAFER, quantity: 4 }],
    requiredKnowledgeIds: ['electrical_science'], laborHoursRequired: 42,
    effects: { housingBeds: 0, storageCapacityKg: 350, foodYieldBonusPct: 6, craftingSpeedBonusPct: 14, researchSpeedBonusPct: 52, knowledgePreservationBonus: 55, medicalRecoveryBonusPct: 16, energyOutputKw: 0, tradeThroughputBonusPct: 6, waterSanitationBonus: 8 },
    solvesProblems: ['knowledge_curiosity', 'health_sanitation'], personalityAffinity: ['science'],
  },
  advanced_manufacturing: {
    kind: 'advanced_manufacturing', name: 'Precision Robotics & Fabrication Plant', era: 'space_age', stories: 3, hasBasement: true,
    footprintM: { w: 14, d: 10, h: 9.8 },
    requiredMaterials: [{ materialId: MaterialId.COMPOSITE_PANEL, quantity: 12 }, { materialId: MaterialId.STEEL_INGOT, quantity: 16 }, { materialId: MaterialId.SILICON_WAFER, quantity: 8 }],
    requiredKnowledgeIds: ['electrical_science', 'steam_engineering'], laborHoursRequired: 56,
    effects: { housingBeds: 0, storageCapacityKg: 2600, foodYieldBonusPct: 4, craftingSpeedBonusPct: 70, researchSpeedBonusPct: 24, knowledgePreservationBonus: 20, medicalRecoveryBonusPct: 6, energyOutputKw: 0, tradeThroughputBonusPct: 30, waterSanitationBonus: 6 },
    solvesProblems: ['production_bottleneck', 'storage_pressure'], personalityAffinity: ['science', 'construction'],
  },
  training_ground: {
    kind: 'training_ground', name: 'Athletic Training Ground', era: 'developing_settlement', stories: 1, hasBasement: false,
    footprintM: { w: 10, d: 8, h: 3.2 },
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 10 }, { materialId: MaterialId.RAW_STONE, quantity: 8 }],
    requiredKnowledgeIds: [], laborHoursRequired: 16,
    effects: { housingBeds: 0, storageCapacityKg: 120, foodYieldBonusPct: 0, craftingSpeedBonusPct: 6, researchSpeedBonusPct: 4, knowledgePreservationBonus: 4, medicalRecoveryBonusPct: 10, energyOutputKw: 0, tradeThroughputBonusPct: 4, waterSanitationBonus: 0 },
    solvesProblems: ['health_sanitation', 'knowledge_curiosity'], personalityAffinity: ['defense', 'culture', 'exploration'],
  },
  international_stadium: {
    kind: 'international_stadium', name: 'Grand International Stadium', era: 'advanced_city', stories: 3, hasBasement: true,
    footprintM: { w: 22, d: 18, h: 10.5 },
    requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 24 }, { materialId: MaterialId.TIMBER_PLANK, quantity: 18 }, { materialId: MaterialId.IRON_INGOT, quantity: 8 }],
    requiredKnowledgeIds: ['record_keeping'], laborHoursRequired: 48,
    effects: { housingBeds: 0, storageCapacityKg: 800, foodYieldBonusPct: 0, craftingSpeedBonusPct: 8, researchSpeedBonusPct: 10, knowledgePreservationBonus: 18, medicalRecoveryBonusPct: 8, energyOutputKw: 0, tradeThroughputBonusPct: 28, waterSanitationBonus: 6 },
    solvesProblems: ['trade_opportunity', 'knowledge_curiosity'], personalityAffinity: ['diplomacy', 'culture'],
  },
};

export interface CivilizationProject {
  id: string;
  clanId: string;
  clanName: string;
  name: string;
  buildingKind: FunctionalBuildingKind;
  architectureStyle: CulturalArchStyle;
  status: ProjectStatus;
  problemSolved: ProblemDomain;
  proposerAgentId: string | null;
  proposerName: string;
  sourceWishId: string | null;
  dependsOnProjectIds: string[];
  location: { x: number; y: number; z: number };
  assignedWorkerIds: string[];
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  gatheredMaterials: Partial<Record<MaterialId, number>>;
  laborHoursRequired: number;
  laborHoursCompleted: number;
  improvementLevel: number;
  condition: number; // 0..100
  proposedDay: number;
  lastProgressDay: number;
  completedDay: number | null;
  abandonmentReason: string | null;
}

export interface SerializedProjectSystemState {
  projects: CivilizationProject[];
  nextProjectSeq: number;
  totalCompleted: number;
  totalAbandoned: number;
}

export function deriveCulturalArchStyle(biome?: string, tendency?: ClanPersonalityTendency): CulturalArchStyle {
  const b = (biome ?? '').toLowerCase();
  if (tendency === 'science' || tendency === 'trade') {
    if (b.includes('coast') || b.includes('arid') || b.includes('river')) return 'courtyard_plaza';
  }
  if (b.includes('highland') || b.includes('mountain') || b.includes('alpine')) return 'stone_highland';
  if (b.includes('coast') || b.includes('arid') || b.includes('savanna')) return 'clay_coastal';
  if (b.includes('boreal') || b.includes('taiga') || b.includes('tundra')) return 'boreal_hearth';
  return 'timber_meadow';
}

export class CivilizationProjectSystem {
  public projects: CivilizationProject[] = [];
  private nextProjectSeq = 1;
  public totalCompleted = 0;
  public totalAbandoned = 0;

  /** Detects circular project dependencies before queueing so no deadlock can ever occur. */
  public hasCircularDependency(projectId: string, dependsOnIds: string[]): boolean {
    const visited = new Set<string>([projectId]);
    const stack = [...dependsOnIds];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) return true;
      visited.add(cur);
      const found = this.projects.find((p) => p.id === cur);
      if (found) {
        for (const dep of found.dependsOnProjectIds) stack.push(dep);
      }
    }
    return false;
  }

  public proposeProject(params: {
    clan: Clan;
    buildingKind: FunctionalBuildingKind;
    problemSolved: ProblemDomain;
    proposerAgentId?: string | null;
    proposerName?: string;
    sourceWishId?: string | null;
    dependsOnProjectIds?: string[];
    location: { x: number; y: number; z: number };
    day: number;
    tick?: number;
    history?: HistoryLog;
  }): { ok: boolean; project?: CivilizationProject; reason?: string } {
    const spec = FUNCTIONAL_BUILDING_CATALOG[params.buildingKind];
    if (!spec) return { ok: false, reason: `Unknown building kind: ${params.buildingKind}` };

    const activeForClan = this.projects.filter(
      (p) => p.clanId === params.clan.id && p.status !== 'completed' && p.status !== 'operational' && p.status !== 'improved' && p.status !== 'abandoned'
    );
    if (activeForClan.length >= 4) {
      return { ok: false, reason: `${params.clan.name} already has ${activeForClan.length} active construction projects.` };
    }
    // Avoid duplicating an identical active project for the same clan
    if (activeForClan.some((p) => p.buildingKind === params.buildingKind)) {
      return { ok: false, reason: `${params.clan.name} is already building a ${spec.name}.` };
    }

    const id = `proj_${this.nextProjectSeq++}`;
    const deps = (params.dependsOnProjectIds ?? []).filter((d) => this.projects.some((p) => p.id === d));
    if (this.hasCircularDependency(id, deps)) {
      return { ok: false, reason: 'Circular project dependency rejected.' };
    }

    const loc = {
      x: Number.isFinite(params.location.x) ? Math.round(params.location.x) : Math.round(params.clan.territoryCenter.x),
      y: Number.isFinite(params.location.y) ? Math.round(params.location.y) : 17,
      z: Number.isFinite(params.location.z) ? Math.round(params.location.z) : Math.round(params.clan.territoryCenter.z),
    };

    const project: CivilizationProject = {
      id,
      clanId: params.clan.id,
      clanName: params.clan.name,
      name: `${params.clan.name} ${spec.name}`,
      buildingKind: params.buildingKind,
      architectureStyle: deriveCulturalArchStyle(params.clan.biome, params.clan.personality?.dominantTendency),
      status: 'proposed',
      problemSolved: params.problemSolved,
      proposerAgentId: params.proposerAgentId ?? params.clan.leaderId ?? null,
      proposerName: params.proposerName ?? params.clan.leaderName ?? `${params.clan.name} Council`,
      sourceWishId: params.sourceWishId ?? null,
      dependsOnProjectIds: deps,
      location: loc,
      assignedWorkerIds: [],
      requiredMaterials: spec.requiredMaterials.map((m) => ({ ...m })),
      gatheredMaterials: {},
      laborHoursRequired: spec.laborHoursRequired,
      laborHoursCompleted: 0,
      improvementLevel: 0,
      condition: 100,
      proposedDay: params.day,
      lastProgressDay: params.day,
      completedDay: null,
      abandonmentReason: null,
    };

    this.projects.push(project);
    params.history?.record({
      tick: params.tick ?? 0,
      day: params.day,
      category: 'housing',
      title: `Project Proposed (${params.clan.name}): ${spec.name}`,
      description: `${project.proposerName} proposed a ${spec.name} (${project.architectureStyle.replace('_', ' ')}) to address ${params.problemSolved.replace('_', ' ')}.`,
      involvedAgentIds: project.proposerAgentId ? [project.proposerAgentId] : [],
      clanId: params.clan.id,
      location: loc,
    });

    return { ok: true, project };
  }

  /**
   * Advances one project cleanly through the authoritative lifecycle:
   * Proposed -> Planned -> Resources Gathered -> In Progress -> Completed -> Operational -> Improved
   * (or safely Abandoned if stalled too long with zero progress).
   */
  public advanceProject(params: {
    project: CivilizationProject;
    clanInventory: Inventory | null;
    availableWorkers: Inhabitant[];
    laborHoursDelta: number;
    day: number;
    tick?: number;
    history?: HistoryLog;
  }): ProjectStatus {
    const { project, clanInventory, availableWorkers, laborHoursDelta, day, tick = 0, history } = params;
    if (project.status === 'abandoned') return project.status;

    // Wait on prerequisite projects if any
    const unmetDeps = project.dependsOnProjectIds.some((depId) => {
      const dep = this.projects.find((p) => p.id === depId);
      return dep && dep.status !== 'completed' && dep.status !== 'operational' && dep.status !== 'improved';
    });
    if (unmetDeps) return project.status;

    if (project.status === 'proposed') {
      project.status = 'planned';
      project.lastProgressDay = day;
      return project.status;
    }

    if (project.status === 'planned') {
      // Gather available real materials incrementally from clan storage without partial loss
      let allMet = true;
      for (const req of project.requiredMaterials) {
        const have = project.gatheredMaterials[req.materialId] ?? 0;
        const need = Math.max(0, req.quantity - have);
        if (need > 0 && clanInventory) {
          const avail = getItemCount(clanInventory, req.materialId);
          const take = Math.min(need, avail);
          if (take > 0) {
            const removed = removeItemFromInventory(clanInventory, req.materialId, take);
            if (removed > 0) {
              project.gatheredMaterials[req.materialId] = have + removed;
              project.lastProgressDay = day;
            }
          }
        }
        if ((project.gatheredMaterials[req.materialId] ?? 0) < req.quantity) {
          allMet = false;
        }
      }
      if (allMet) {
        project.status = 'resources_gathered';
        project.lastProgressDay = day;
      } else if (day - project.lastProgressDay >= 45 && !project.sourceWishId) {
        // Safe abandonment prevents endless stalled ghost projects
        project.status = 'abandoned';
        project.abandonmentReason = `Stalled for ${day - project.lastProgressDay} days due to unavailable building materials.`;
        this.totalAbandoned++;
      }
      return project.status;
    }

    if (project.status === 'resources_gathered') {
      const workers = availableWorkers
        .filter((a) => a.alive && a.ageYears >= 14 && a.health >= 35)
        .slice(0, 3);
      if (workers.length > 0) {
        project.assignedWorkerIds = workers.map((w) => w.id);
        project.status = 'in_progress';
        project.lastProgressDay = day;
      } else if (day - project.lastProgressDay >= 30) {
        project.status = 'abandoned';
        project.abandonmentReason = 'No healthy workers available to begin construction.';
        this.totalAbandoned++;
      }
      return project.status;
    }

    if (project.status === 'in_progress') {
      const activeWorkers = availableWorkers.filter((a) => a.alive && a.ageYears >= 14);
      const workerCount = Math.max(1, Math.min(4, activeWorkers.length));
      project.assignedWorkerIds = activeWorkers.slice(0, workerCount).map((w) => w.id);
      const builderBonus =
        activeWorkers.reduce((s, w) => s + 1 + w.skills.building * 0.15, 0) / Math.max(1, activeWorkers.length);
      const gain = Math.max(0.5, laborHoursDelta * workerCount * builderBonus);
      project.laborHoursCompleted = Number(Math.min(project.laborHoursRequired, project.laborHoursCompleted + gain).toFixed(2));
      project.lastProgressDay = day;

      if (project.laborHoursCompleted >= project.laborHoursRequired) {
        project.status = 'completed';
        project.completedDay = day;
        this.totalCompleted++;
        const spec = FUNCTIONAL_BUILDING_CATALOG[project.buildingKind];
        history?.record({
          tick,
          day,
          category: 'housing',
          title: `${project.name} Completed`,
          description: `${project.clanName} finished building ${spec.name} (${spec.stories}-story ${project.architectureStyle.replace('_', ' ')}), addressing ${project.problemSolved.replace('_', ' ')}.`,
          involvedAgentIds: project.assignedWorkerIds.slice(0, 4),
          clanId: project.clanId,
          location: { ...project.location },
          landmark: this.totalCompleted <= 12 || spec.era !== 'primitive',
        });
      }
      return project.status;
    }

    if (project.status === 'completed') {
      project.status = 'operational';
      project.lastProgressDay = day;
      return project.status;
    }

    if (project.status === 'operational') {
      // Gradual wear & maintenance; if clan has surplus materials after 40+ days, can upgrade to 'improved'
      project.condition = Number(Math.max(40, project.condition - 0.04).toFixed(1));
      if (project.completedDay !== null && day - project.completedDay >= 40 && clanInventory) {
        const primaryMat = project.requiredMaterials[0];
        if (primaryMat && getItemCount(clanInventory, primaryMat.materialId) >= Math.max(2, Math.ceil(primaryMat.quantity * 0.4))) {
          removeItemFromInventory(clanInventory, primaryMat.materialId, Math.max(2, Math.ceil(primaryMat.quantity * 0.4)));
          project.improvementLevel = Math.min(3, project.improvementLevel + 1);
          project.condition = 100;
          project.status = 'improved';
          project.lastProgressDay = day;
        }
      }
      return project.status;
    }

    return project.status;
  }

  /**
   * Deterministic Creative Problem-Solving Framework (Phase 3):
   * Evaluates a clan's real live problems against its evolving personality, knowledge, available materials,
   * and personal ambitions — so different clans solve the exact same problem in genuinely different ways.
   */
  public evaluateCreativeSolutions(params: {
    clan: Clan;
    members: Inhabitant[];
    clanKnowledgeIds: Set<string>;
    clanInventory: Inventory | null;
    problems: Array<{ domain: ProblemDomain; severity: number }>;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): CivilizationProject | null {
    const { clan, members, clanKnowledgeIds, clanInventory, problems, day, tick, history } = params;
    if (members.length === 0 || problems.length === 0) return null;

    const activeCount = this.projects.filter(
      (p) => p.clanId === clan.id && p.status !== 'completed' && p.status !== 'operational' && p.status !== 'improved' && p.status !== 'abandoned'
    ).length;
    if (activeCount >= 2) return null;

    const existingKinds = new Set(
      this.projects.filter((p) => p.clanId === clan.id && p.status !== 'abandoned').map((p) => p.buildingKind)
    );

    const sortedProblems = [...problems].sort((a, b) => b.severity - a.severity);
    const topProblem = sortedProblems[0];
    if (!topProblem || topProblem.severity < 0.25) return null;

    const pers = clan.personality;
    let bestKind: FunctionalBuildingKind | null = null;
    let bestScore = -Infinity;

    for (const spec of Object.values(FUNCTIONAL_BUILDING_CATALOG)) {
      if (!spec.solvesProblems.includes(topProblem.domain)) continue;
      // Prerequisites must be genuinely known by the clan
      if (!spec.requiredKnowledgeIds.every((k) => clanKnowledgeIds.has(k))) continue;

      let score = topProblem.severity * 40;
      // Personality & cultural preference determines which solution THIS clan favors
      if (pers) {
        for (const aff of spec.personalityAffinity) {
          score += (pers[aff] ?? 0.4) * 28;
        }
        if (spec.personalityAffinity.includes(pers.dominantTendency)) {
          score += 18;
        }
      }
      // Personal ambitions of clan members influence creative proposals
      for (const m of members) {
        if (m.personalAmbition?.kind === 'master_builder' && (spec.kind === 'multi_story_home' || spec.kind === 'town_hall')) score += 8;
        if (m.personalAmbition?.kind === 'famous_inventor' && (spec.kind === 'workshop' || spec.kind === 'research_facility' || spec.kind === 'laboratory')) score += 10;
        if (m.personalAmbition?.kind === 'master_farmer' && (spec.kind === 'granary' || spec.kind === 'barn' || spec.kind === 'greenhouse_complex' || spec.kind === 'mill')) score += 10;
        if (m.personalAmbition?.kind === 'great_teacher' && (spec.kind === 'school' || spec.kind === 'library')) score += 10;
        if ((m.personalAmbition?.kind === 'wealthy_merchant' || m.personalAmbition?.kind === 'merchant_founder') && (spec.kind === 'market_hall' || spec.kind === 'warehouse' || spec.kind === 'port_dock')) score += 10;
      }
      // Material readiness bonus (prefers feasible builds with local resources)
      if (clanInventory) {
        const readiness = spec.requiredMaterials.reduce((acc, req) => {
          const ratio = Math.min(1, getItemCount(clanInventory, req.materialId) / Math.max(1, req.quantity));
          return acc + ratio;
        }, 0) / Math.max(1, spec.requiredMaterials.length);
        score += readiness * 24;
      }
      // Penalize duplicate non-residential structures so settlements diversify naturally
      if (existingKinds.has(spec.kind) && spec.kind !== 'house' && spec.kind !== 'multi_story_home' && spec.kind !== 'warehouse') {
        score -= 22;
      }

      if (score > bestScore) {
        bestScore = score;
        bestKind = spec.kind;
      }
    }

    if (!bestKind) return null;

    const existingForClan = this.projects.filter((p) => p.clanId === clan.id).length;
    const angle = (existingForClan * 1.37) % (Math.PI * 2);
    const radius = 8 + (existingForClan % 4) * 3;
    const proposer = members.find((m) => m.id === clan.leaderId) ?? members[0];

    const res = this.proposeProject({
      clan,
      buildingKind: bestKind,
      problemSolved: topProblem.domain,
      proposerAgentId: proposer?.id ?? null,
      proposerName: proposer?.name ?? clan.leaderName ?? clan.name,
      location: {
        x: Math.round(clan.territoryCenter.x + Math.cos(angle) * radius),
        y: 17,
        z: Math.round(clan.territoryCenter.z + Math.sin(angle) * radius),
      },
      day,
      tick,
      history,
    });
    return res.ok ? res.project ?? null : null;
  }

  /** Aggregates real active functional bonuses from all operational/improved buildings owned by a clan. */
  public getClanBuildingEffects(clanId: string): BuildingEffects & { operationalCount: number; era: ConstructionEra } {
    const agg: BuildingEffects = {
      housingBeds: 0,
      storageCapacityKg: 0,
      foodYieldBonusPct: 0,
      craftingSpeedBonusPct: 0,
      researchSpeedBonusPct: 0,
      knowledgePreservationBonus: 0,
      medicalRecoveryBonusPct: 0,
      energyOutputKw: 0,
      tradeThroughputBonusPct: 0,
      waterSanitationBonus: 0,
    };
    const eraOrder: ConstructionEra[] = [
      'primitive',
      'developing_settlement',
      'established_town',
      'advanced_city',
      'industrial',
      'technological',
      'space_age',
    ];
    let highestEraIdx = 0;
    let operationalCount = 0;

    for (const p of this.projects) {
      if (p.clanId !== clanId) continue;
      if (p.status !== 'completed' && p.status !== 'operational' && p.status !== 'improved') continue;
      const spec = FUNCTIONAL_BUILDING_CATALOG[p.buildingKind];
      if (!spec) continue;
      operationalCount++;
      const mult = 1 + p.improvementLevel * 0.25;
      agg.housingBeds += Math.round(spec.effects.housingBeds * mult);
      agg.storageCapacityKg += Math.round(spec.effects.storageCapacityKg * mult);
      agg.foodYieldBonusPct += Math.round(spec.effects.foodYieldBonusPct * mult);
      agg.craftingSpeedBonusPct += Math.round(spec.effects.craftingSpeedBonusPct * mult);
      agg.researchSpeedBonusPct += Math.round(spec.effects.researchSpeedBonusPct * mult);
      agg.knowledgePreservationBonus += Math.round(spec.effects.knowledgePreservationBonus * mult);
      agg.medicalRecoveryBonusPct += Math.round(spec.effects.medicalRecoveryBonusPct * mult);
      agg.energyOutputKw += Math.round(spec.effects.energyOutputKw * mult);
      agg.tradeThroughputBonusPct += Math.round(spec.effects.tradeThroughputBonusPct * mult);
      agg.waterSanitationBonus += Math.round(spec.effects.waterSanitationBonus * mult);
      const idx = eraOrder.indexOf(spec.era);
      if (idx > highestEraIdx) highestEraIdx = idx;
    }

    return { ...agg, operationalCount, era: eraOrder[highestEraIdx] };
  }

  public getSummary() {
    const active = this.projects.filter(
      (p) => p.status !== 'completed' && p.status !== 'operational' && p.status !== 'improved' && p.status !== 'abandoned'
    );
    const operational = this.projects.filter(
      (p) => p.status === 'completed' || p.status === 'operational' || p.status === 'improved'
    );
    return {
      totalProjects: this.projects.length,
      activeCount: active.length,
      operationalCount: operational.length,
      totalCompleted: this.totalCompleted,
      totalAbandoned: this.totalAbandoned,
      projects: this.projects.slice(-40),
    };
  }

  public exportState(): SerializedProjectSystemState {
    return {
      projects: JSON.parse(JSON.stringify(this.projects)),
      nextProjectSeq: this.nextProjectSeq,
      totalCompleted: this.totalCompleted,
      totalAbandoned: this.totalAbandoned,
    };
  }

  public importState(data: SerializedProjectSystemState | null | undefined): void {
    if (!data) {
      this.projects = [];
      this.nextProjectSeq = 1;
      this.totalCompleted = 0;
      this.totalAbandoned = 0;
      return;
    }
    this.projects = Array.isArray(data.projects) ? JSON.parse(JSON.stringify(data.projects)) : [];
    this.nextProjectSeq = Number(data.nextProjectSeq ?? this.projects.length + 1);
    this.totalCompleted = Number(data.totalCompleted ?? 0);
    this.totalAbandoned = Number(data.totalAbandoned ?? 0);
  }
}

/**
 * Computes Notable Citizens & Hall of Fame strictly from real simulation metrics
 * (reputation, inventions, building skill, discoveries, leadership standing, wealth).
 */
export interface NotableCitizenEntry {
  agentId: string;
  name: string;
  clanId: string | null;
  category: 'leader' | 'builder' | 'inventor' | 'explorer' | 'merchant' | 'teacher';
  title: string;
  score: number;
  alive: boolean;
}

export function computeNotableCitizens(inhabitants: Inhabitant[], clans: Clan[]): NotableCitizenEntry[] {
  const entries: NotableCitizenEntry[] = [];
  const livingOrHistoric = inhabitants.filter((a) => a.ageYears >= 14);
  if (livingOrHistoric.length === 0) return entries;

  const pickBest = (
    category: NotableCitizenEntry['category'],
    title: string,
    scoreFn: (a: Inhabitant) => number
  ) => {
    let best: Inhabitant | null = null;
    let bestScore = 0;
    for (const a of livingOrHistoric) {
      const s = scoreFn(a);
      if (s > bestScore) {
        bestScore = s;
        best = a;
      }
    }
    if (best && bestScore > 0) {
      entries.push({
        agentId: best.id,
        name: best.name,
        clanId: best.clanId,
        category,
        title,
        score: Number(bestScore.toFixed(1)),
        alive: best.alive,
      });
    }
  };

  pickBest('leader', 'Most Influential Leader', (a) => {
    const clan = clans.find((c) => c.leaderId === a.id);
    return (clan ? clan.leadershipScore ?? 60 : 0) + (a.reputation ?? 0) * 0.5;
  });
  pickBest('builder', 'Master Builder', (a) => a.skills.building * 25 + (a.personalAmbition?.kind === 'master_builder' ? a.personalAmbition.progress * 0.4 : 0));
  pickBest('inventor', 'Great Inventor', (a) => (a.memory?.discoveriesCount ?? 0) * 18 + (a.mentalDevelopment?.reasoning ?? 0.9) * 20);
  pickBest('explorer', 'Trailblazing Explorer', (a) => a.skills.navigation * 25 + (a.memory?.discoveriesCount ?? 0) * 10);
  pickBest('merchant', 'Wealthiest Merchant', (a) => a.wallet * 0.8 + a.skills.trading * 18);
  pickBest('teacher', 'Respected Mentor', (a) => (a.reputation ?? 0) * 0.6 + a.personality.sociability * 25 + a.childrenIds.length * 8);

  return entries;
}
