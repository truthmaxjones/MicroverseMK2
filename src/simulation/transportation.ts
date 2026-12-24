/**
 * Functional Transportation, Component-Assembled Vehicles (Land / Water / Air / Space),
 * Transport Infrastructure, and Conserved Multi-Tier Logistics Shipments.
 *
 * Strict physical and historical rules:
 * - Every vehicle is assembled from real components, materials, and prerequisite knowledge.
 * - Advanced vehicles (steamships, locomotives, aircraft, rockets) are strictly gated behind
 *   materials, knowledge, energy/fuel, and required infrastructure (docks, railways, airfields, spaceports).
 * - Passenger/operator compatibility checks real biological sizeMultiplier (1x-5x).
 * - Logistics shipments conserve cargo strictly (never duplicate across Tier A/B/C or save/load).
 */

import { MaterialId } from './materials';
import {
  PhysicalCompatibilityResult,
  evaluateSizePhysicalCompatibility,
} from './biologicalDevelopment';

export type TransportDomain = 'land' | 'water' | 'air' | 'space';

export type VehicleTypeId =
  | 'sledge'
  | 'handcart'
  | 'ox_wagon'
  | 'bicycle'
  | 'motor_truck'
  | 'rail_locomotive'
  | 'log_raft'
  | 'dugout_canoe'
  | 'sailing_ship'
  | 'steamship'
  | 'glider'
  | 'prop_aircraft'
  | 'jet_aircraft'
  | 'orbital_rocket'
  | 'lunar_lander'
  | 'horse_cart'
  | 'motorcycle'
  | 'electric_car'
  | 'tractor'
  | 'ferry'
  | 'cargo_ship'
  | 'submarine'
  | 'helicopter';

export type TransportInfraKind =
  | 'trail'
  | 'dirt_road'
  | 'stone_road'
  | 'bridge'
  | 'dock'
  | 'harbor'
  | 'railway'
  | 'station'
  | 'airfield'
  | 'spaceport';

export type VehicleEnergySource =
  | 'muscle'
  | 'draft_animal'
  | 'wind'
  | 'coal_steam'
  | 'fuel'
  | 'electric'
  | 'rocket_propellant';

export interface VehicleBlueprintSpec {
  typeId: VehicleTypeId;
  name: string;
  domain: TransportDomain;
  components: string[];
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  requiredKnowledgeIds: string[];
  requiredInfrastructure: TransportInfraKind | null;
  energySource: VehicleEnergySource;
  fuelMaterialId: MaterialId | null;
  fuelPer100m: number;
  speedMultiplier: number;
  cargoCapacityKg: number;
  passengerCapacity: number;
  /** Baseline occupant design scale (1.0 standard; can be custom-built larger for 2x-5x clans) */
  defaultDesignScale: number;
  wearPer100m: number;
  maintenanceMaterialId: MaterialId;
}

export const VEHICLE_CATALOG: Record<VehicleTypeId, VehicleBlueprintSpec> = {
  sledge: {
    typeId: 'sledge',
    name: 'Timber Sledge',
    domain: 'land',
    components: ['wooden_runners', 'cargo_frame', 'cordage_harness'],
    requiredMaterials: [
      { materialId: MaterialId.WOOD, quantity: 4 },
      { materialId: MaterialId.CORDAGE, quantity: 2 },
    ],
    requiredKnowledgeIds: [],
    requiredInfrastructure: null,
    energySource: 'muscle',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 1.15,
    cargoCapacityKg: 85,
    passengerCapacity: 1,
    defaultDesignScale: 1.0,
    wearPer100m: 1.1,
    maintenanceMaterialId: MaterialId.WOOD,
  },
  handcart: {
    typeId: 'handcart',
    name: 'Wheeled Handcart',
    domain: 'land',
    components: ['timber_bed', 'wooden_axle', 'spoked_wheels', 'push_handles'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 5 },
      { materialId: MaterialId.WOOD, quantity: 3 },
      { materialId: MaterialId.CORDAGE, quantity: 2 },
    ],
    requiredKnowledgeIds: ['wheel_and_axle'],
    requiredInfrastructure: null,
    energySource: 'muscle',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 1.35,
    cargoCapacityKg: 160,
    passengerCapacity: 1,
    defaultDesignScale: 1.0,
    wearPer100m: 0.9,
    maintenanceMaterialId: MaterialId.TIMBER_PLANK,
  },
  ox_wagon: {
    typeId: 'ox_wagon',
    name: 'Draft Wagon',
    domain: 'land',
    components: ['heavy_chassis', 'reinforced_axles', 'four_wheels', 'leather_yoke', 'canvas_cover'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 10 },
      { materialId: MaterialId.LEATHER, quantity: 3 },
      { materialId: MaterialId.IRON_INGOT, quantity: 2 },
    ],
    requiredKnowledgeIds: ['wheel_and_axle', 'animal_husbandry'],
    requiredInfrastructure: 'dirt_road',
    energySource: 'draft_animal',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 1.75,
    cargoCapacityKg: 520,
    passengerCapacity: 4,
    defaultDesignScale: 1.0,
    wearPer100m: 0.8,
    maintenanceMaterialId: MaterialId.TIMBER_PLANK,
  },
  bicycle: {
    typeId: 'bicycle',
    name: 'Chain-Drive Bicycle',
    domain: 'land',
    components: ['tubular_frame', 'chain_drivetrain', 'two_spoked_wheels', 'steering_fork', 'brakes'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 3 },
      { materialId: MaterialId.LEATHER, quantity: 1 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'mechanical_gearing'],
    requiredInfrastructure: 'stone_road',
    energySource: 'muscle',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 2.8,
    cargoCapacityKg: 35,
    passengerCapacity: 1,
    defaultDesignScale: 1.0,
    wearPer100m: 0.55,
    maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  motor_truck: {
    typeId: 'motor_truck',
    name: 'Utility Freight Truck',
    domain: 'land',
    components: ['steel_chassis', 'combustion_engine', 'transmission', 'suspension_axles', 'cargo_bed', 'cab'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 12 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 4 },
      { materialId: MaterialId.GLASS_PANE, quantity: 2 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'internal_combustion', 'road_engineering'],
    requiredInfrastructure: 'stone_road',
    energySource: 'fuel',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 0.35,
    speedMultiplier: 4.5,
    cargoCapacityKg: 2400,
    passengerCapacity: 4,
    defaultDesignScale: 1.0,
    wearPer100m: 0.65,
    maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  rail_locomotive: {
    typeId: 'rail_locomotive',
    name: 'Steam Rail Locomotive',
    domain: 'land',
    components: ['steel_boiler', 'piston_drive', 'flanged_wheels', 'firebox', 'coupled_freight_cars'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 24 },
      { materialId: MaterialId.IRON_INGOT, quantity: 12 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 4 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'steam_power', 'rail_engineering'],
    requiredInfrastructure: 'railway',
    energySource: 'coal_steam',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 0.5,
    speedMultiplier: 6.2,
    cargoCapacityKg: 9500,
    passengerCapacity: 28,
    defaultDesignScale: 1.0,
    wearPer100m: 0.45,
    maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  log_raft: {
    typeId: 'log_raft',
    name: 'Lashed Log Raft',
    domain: 'water',
    components: ['buoyant_logs', 'cordage_lashings', 'steering_pole'],
    requiredMaterials: [
      { materialId: MaterialId.WOOD, quantity: 6 },
      { materialId: MaterialId.CORDAGE, quantity: 4 },
    ],
    requiredKnowledgeIds: [],
    requiredInfrastructure: null,
    energySource: 'muscle',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 1.25,
    cargoCapacityKg: 240,
    passengerCapacity: 3,
    defaultDesignScale: 1.0,
    wearPer100m: 1.0,
    maintenanceMaterialId: MaterialId.WOOD,
  },
  dugout_canoe: {
    typeId: 'dugout_canoe',
    name: 'Carved Dugout Canoe',
    domain: 'water',
    components: ['carved_hull', 'thwarts', 'hand_paddles'],
    requiredMaterials: [
      { materialId: MaterialId.WOOD, quantity: 8 },
      { materialId: MaterialId.TIMBER_PLANK, quantity: 2 },
    ],
    requiredKnowledgeIds: ['woodworking_hull'],
    requiredInfrastructure: 'dock',
    energySource: 'muscle',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 1.85,
    cargoCapacityKg: 190,
    passengerCapacity: 3,
    defaultDesignScale: 1.0,
    wearPer100m: 0.75,
    maintenanceMaterialId: MaterialId.WOOD,
  },
  sailing_ship: {
    typeId: 'sailing_ship',
    name: 'Timber Sailing Vessel',
    domain: 'water',
    components: ['planked_hull', 'keel_ribs', 'mast_spars', 'woven_sails', 'rudder', 'cargo_hold'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 18 },
      { materialId: MaterialId.CLOTH, quantity: 8 },
      { materialId: MaterialId.CORDAGE, quantity: 8 },
      { materialId: MaterialId.BRONZE_INGOT, quantity: 3 },
    ],
    requiredKnowledgeIds: ['woodworking_hull', 'sailing_navigation'],
    requiredInfrastructure: 'harbor',
    energySource: 'wind',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 3.1,
    cargoCapacityKg: 3200,
    passengerCapacity: 16,
    defaultDesignScale: 1.0,
    wearPer100m: 0.5,
    maintenanceMaterialId: MaterialId.TIMBER_PLANK,
  },
  steamship: {
    typeId: 'steamship',
    name: 'Iron-Hulled Steamship',
    domain: 'water',
    components: ['iron_hull', 'steam_boiler', 'paddle_or_screw_propeller', 'rudder_helm', 'cargo_bay'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 22 },
      { materialId: MaterialId.IRON_INGOT, quantity: 16 },
      { materialId: MaterialId.TIMBER_PLANK, quantity: 10 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'steam_power', 'sailing_navigation'],
    requiredInfrastructure: 'harbor',
    energySource: 'coal_steam',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 0.65,
    speedMultiplier: 4.4,
    cargoCapacityKg: 8200,
    passengerCapacity: 36,
    defaultDesignScale: 1.0,
    wearPer100m: 0.45,
    maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  glider: {
    typeId: 'glider',
    name: 'Timber & Cloth Glider',
    domain: 'air',
    components: ['airfoil_wings', 'lightweight_spar', 'tail_stabilizer', 'control_cables'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 6 },
      { materialId: MaterialId.CLOTH, quantity: 6 },
      { materialId: MaterialId.CORDAGE, quantity: 4 },
    ],
    requiredKnowledgeIds: ['aerodynamics_basics'],
    requiredInfrastructure: 'airfield',
    energySource: 'wind',
    fuelMaterialId: null,
    fuelPer100m: 0,
    speedMultiplier: 5.0,
    cargoCapacityKg: 40,
    passengerCapacity: 1,
    defaultDesignScale: 1.0,
    wearPer100m: 0.8,
    maintenanceMaterialId: MaterialId.CLOTH,
  },
  prop_aircraft: {
    typeId: 'prop_aircraft',
    name: 'Propeller Utility Aircraft',
    domain: 'air',
    components: ['composite_airframe', 'propeller_engine', 'control_surfaces', 'landing_gear', 'instruments'],
    requiredMaterials: [
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 10 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 8 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 6 },
      { materialId: MaterialId.GLASS_PANE, quantity: 2 },
    ],
    requiredKnowledgeIds: ['aerodynamics_basics', 'internal_combustion', 'flight_control'],
    requiredInfrastructure: 'airfield',
    energySource: 'fuel',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 0.8,
    speedMultiplier: 9.5,
    cargoCapacityKg: 650,
    passengerCapacity: 6,
    defaultDesignScale: 1.0,
    wearPer100m: 0.65,
    maintenanceMaterialId: MaterialId.COMPOSITE_PANEL,
  },
  jet_aircraft: {
    typeId: 'jet_aircraft',
    name: 'Turbine Jet Transport',
    domain: 'air',
    components: ['pressurized_fuselage', 'jet_turbines', 'swept_wings', 'avionics_suite', 'landing_gear'],
    requiredMaterials: [
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 22 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 14 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 6 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 10 },
    ],
    requiredKnowledgeIds: ['flight_control', 'jet_propulsion', 'avionics_electronics'],
    requiredInfrastructure: 'airfield',
    energySource: 'fuel',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 1.4,
    speedMultiplier: 18.0,
    cargoCapacityKg: 3500,
    passengerCapacity: 32,
    defaultDesignScale: 1.0,
    wearPer100m: 0.55,
    maintenanceMaterialId: MaterialId.COMPOSITE_PANEL,
  },
  orbital_rocket: {
    typeId: 'orbital_rocket',
    name: 'Multi-Stage Orbital Rocket',
    domain: 'space',
    components: ['cryo_tankage', 'staged_rocket_engines', 'heat_shield', 'guidance_computer', 'payload_fairing'],
    requiredMaterials: [
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 36 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 28 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 14 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 16 },
    ],
    requiredKnowledgeIds: ['jet_propulsion', 'orbital_mechanics', 'rocketry_propulsion', 'avionics_electronics'],
    requiredInfrastructure: 'spaceport',
    energySource: 'rocket_propellant',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 4.0,
    speedMultiplier: 40.0,
    cargoCapacityKg: 4200,
    passengerCapacity: 4,
    defaultDesignScale: 1.0,
    wearPer100m: 3.5,
    maintenanceMaterialId: MaterialId.COMPOSITE_PANEL,
  },
  lunar_lander: {
    typeId: 'lunar_lander',
    name: 'Lunar Descent & Ascent Craft',
    domain: 'space',
    components: ['pressurized_cabin', 'descent_thrusters', 'landing_struts', 'life_support', 'lunar_navigation'],
    requiredMaterials: [
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 28 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 18 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 16 },
      { materialId: MaterialId.GLASS_PANE, quantity: 4 },
    ],
    requiredKnowledgeIds: ['orbital_mechanics', 'rocketry_propulsion', 'life_support_systems', 'avionics_electronics'],
    requiredInfrastructure: 'spaceport',
    energySource: 'rocket_propellant',
    fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 3.2,
    speedMultiplier: 35.0,
    cargoCapacityKg: 1400,
    passengerCapacity: 3,
    defaultDesignScale: 1.0,
    wearPer100m: 2.8,
    maintenanceMaterialId: MaterialId.COMPOSITE_PANEL,
  },
  horse_cart: {
    typeId: 'horse_cart', name: 'Light Horse Cart', domain: 'land',
    components: ['timber_chassis', 'iron_rim_wheels', 'axle_bearings', 'harness', 'brake_shoe'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 7 },
      { materialId: MaterialId.IRON_INGOT, quantity: 2 },
      { materialId: MaterialId.LEATHER, quantity: 2 },
      { materialId: MaterialId.CORDAGE, quantity: 2 },
    ],
    requiredKnowledgeIds: ['wheel_and_axle', 'animal_husbandry'],
    requiredInfrastructure: 'dirt_road', energySource: 'draft_animal', fuelMaterialId: null,
    fuelPer100m: 0, speedMultiplier: 2.0, cargoCapacityKg: 360, passengerCapacity: 3,
    defaultDesignScale: 1.0, wearPer100m: 0.72, maintenanceMaterialId: MaterialId.TIMBER_PLANK,
  },
  motorcycle: {
    typeId: 'motorcycle', name: 'Combustion Motorcycle', domain: 'land',
    components: ['steel_tube_frame', 'small_combustion_engine', 'chain_drive', 'two_wheels', 'fuel_tank', 'brakes'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 5 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 2 },
      { materialId: MaterialId.LEATHER, quantity: 1 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'internal_combustion', 'mechanical_gearing'],
    requiredInfrastructure: 'stone_road', energySource: 'fuel', fuelMaterialId: MaterialId.REFINED_FUEL,
    fuelPer100m: 0.16, speedMultiplier: 6.0, cargoCapacityKg: 25, passengerCapacity: 2,
    defaultDesignScale: 1.0, wearPer100m: 0.72, maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  electric_car: {
    typeId: 'electric_car', name: 'Battery Electric Car', domain: 'land',
    components: ['lightweight_chassis', 'electric_motor', 'battery_pack', 'controller', 'four_wheels', 'brakes'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 7 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 8 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 3 },
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 3 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'electrical_engineering', 'battery_storage', 'motor_control'],
    requiredInfrastructure: 'stone_road', energySource: 'electric', fuelMaterialId: null,
    fuelPer100m: 0, speedMultiplier: 5.5, cargoCapacityKg: 280, passengerCapacity: 5,
    defaultDesignScale: 1.0, wearPer100m: 0.48, maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  tractor: {
    typeId: 'tractor', name: 'Agricultural Utility Tractor', domain: 'land',
    components: ['reinforced_chassis', 'diesel_engine', 'traction_wheels', 'power_takeoff', 'three_point_hitch'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 14 },
      { materialId: MaterialId.IRON_INGOT, quantity: 5 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 3 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'internal_combustion', 'mechanical_power_transmission', 'agricultural_mechanization'],
    requiredInfrastructure: 'dirt_road', energySource: 'fuel', fuelMaterialId: MaterialId.REFINED_FUEL,
    fuelPer100m: 0.28, speedMultiplier: 2.6, cargoCapacityKg: 1800, passengerCapacity: 1,
    defaultDesignScale: 1.0, wearPer100m: 0.58, maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  ferry: {
    typeId: 'ferry', name: 'Coastal and River Ferry', domain: 'water',
    components: ['reinforced_hull', 'deck', 'ramp', 'rudder', 'propulsion_system', 'safety_rails'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 24 },
      { materialId: MaterialId.IRON_INGOT, quantity: 8 },
      { materialId: MaterialId.CORDAGE, quantity: 6 },
    ],
    requiredKnowledgeIds: ['woodworking_hull', 'sailing_navigation', 'marine_engineering'],
    requiredInfrastructure: 'dock', energySource: 'wind', fuelMaterialId: null,
    fuelPer100m: 0, speedMultiplier: 2.7, cargoCapacityKg: 2600, passengerCapacity: 24,
    defaultDesignScale: 1.0, wearPer100m: 0.52, maintenanceMaterialId: MaterialId.TIMBER_PLANK,
  },
  cargo_ship: {
    typeId: 'cargo_ship', name: 'Ocean Cargo Vessel', domain: 'water',
    components: ['reinforced_hull', 'cargo_hold', 'engine_or_sail_rig', 'navigation_suite', 'bilge_pumps'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 30 },
      { materialId: MaterialId.IRON_INGOT, quantity: 18 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 8 },
      { materialId: MaterialId.TIMBER_PLANK, quantity: 12 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'marine_engineering', 'sailing_navigation'],
    requiredInfrastructure: 'harbor', energySource: 'coal_steam', fuelMaterialId: MaterialId.COAL,
    fuelPer100m: 0.9, speedMultiplier: 4.0, cargoCapacityKg: 18000, passengerCapacity: 18,
    defaultDesignScale: 1.0, wearPer100m: 0.44, maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  submarine: {
    typeId: 'submarine', name: 'Research Submersible', domain: 'water',
    components: ['pressure_hull', 'ballast_tanks', 'electric_propulsion', 'life_support', 'sonar', 'navigation_controls'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 28 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 10 },
      { materialId: MaterialId.GLASS_PANE, quantity: 4 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 5 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel', 'marine_engineering', 'electrical_engineering', 'life_support_systems', 'underwater_navigation'],
    requiredInfrastructure: 'harbor', energySource: 'electric', fuelMaterialId: null,
    fuelPer100m: 0, speedMultiplier: 2.2, cargoCapacityKg: 900, passengerCapacity: 4,
    defaultDesignScale: 1.0, wearPer100m: 0.62, maintenanceMaterialId: MaterialId.STEEL_INGOT,
  },
  helicopter: {
    typeId: 'helicopter', name: 'Utility Helicopter', domain: 'air',
    components: ['turboshaft_engine', 'main_rotor', 'tail_rotor', 'fuselage', 'landing_skids', 'flight_controls'],
    requiredMaterials: [
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 16 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 12 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 7 },
      { materialId: MaterialId.GLASS_PANE, quantity: 3 },
    ],
    requiredKnowledgeIds: ['aerodynamics_basics', 'flight_control', 'internal_combustion', 'rotorcraft_dynamics'],
    requiredInfrastructure: 'airfield', energySource: 'fuel', fuelMaterialId: MaterialId.REFINED_FUEL,
    fuelPer100m: 1.0, speedMultiplier: 10.5, cargoCapacityKg: 850, passengerCapacity: 6,
    defaultDesignScale: 1.0, wearPer100m: 0.7, maintenanceMaterialId: MaterialId.COMPOSITE_PANEL,
  },

};

export interface VehicleInstance {
  id: string;
  typeId: VehicleTypeId;
  name: string;
  domain: TransportDomain;
  clanId: string;
  ownershipType: 'private_household' | 'clan_public' | 'commercial_transit';
  ownerHouseholdId: string | null;
  fareMarks: number;
  designOccupantScale: number;
  x: number;
  z: number;
  condition: number; // 0..100
  fuelUnits: number;
  maxFuelUnits: number;
  totalTrips: number;
  totalDistanceM: number;
  builtDay: number;
  inTransitShipmentId: string | null;
}

export interface TransportInfrastructureNode {
  id: string;
  kind: TransportInfraKind;
  clanId: string;
  name: string;
  from: { x: number; z: number };
  to: { x: number; z: number };
  condition: number; // 0..100
  trafficCount: number;
  builtDay: number;
}

export interface LogisticsShipment {
  id: string;
  originClanId: string;
  destinationClanId: string;
  vehicleId: string | null;
  origin: { x: number; z: number };
  destination: { x: number; z: number };
  items: Array<{ materialId: MaterialId; quantity: number }>;
  totalMassKg: number;
  departureDay: number;
  etaDay: number;
  deliveredDay: number | null;
  status: 'in_transit' | 'delivered' | 'cancelled';
  distanceM: number;
  routeCostMultiplier: number;
}

export type ExpeditionRole = 'scout' | 'cartographer' | 'medic' | 'engineer';

export interface ExplorationExpedition {
  id: string;
  clanId: string;
  name: string;
  origin: { x: number; z: number };
  target: { x: number; z: number };
  currentPos: { x: number; z: number };
  crewRoles: ExpeditionRole[];
  foodSupplyDays: number;
  waterSupplyDays: number;
  vehicleId: string | null;
  status: 'outward' | 'mapping' | 'returning' | 'completed' | 'aborted';
  distanceMappedM: number;
  landmarksDiscovered: string[];
  contactedClanIds: string[];
  launchedDay: number;
  completedDay: number | null;
}

export type SpaceMissionKind = 'orbital_satellite' | 'crewed_orbit' | 'lunar_flyby' | 'lunar_landing' | 'lunar_resupply';

export interface SpaceMission {
  id: string;
  clanId: string;
  name: string;
  kind: SpaceMissionKind;
  vehicleId: string;
  crewCount: number;
  fuelLoaded: number;
  lifeSupportDays: number;
  status: 'launched' | 'in_orbit' | 'lunar_transit' | 'succeeded' | 'aborted';
  launchedDay: number;
  completedDay: number | null;
  outcomeNotes: string;
}

export interface LunarSettlement {
  id: string;
  clanId: string;
  name: string;
  siteLatitudeDeg: number;
  siteLongitudeDeg: number;
  population: number;
  habitatModules: number;
  solarPowerKw: number;
  waterReserveDays: number;
  foodReserveDays: number;
  oxygenReserveDays: number;
  establishedDay: number;
  missionId: string;
  operational: boolean;
}

export interface SerializedTransportationState {
  vehicles: VehicleInstance[];
  infrastructure: TransportInfrastructureNode[];
  shipments: LogisticsShipment[];
  deliveredShipmentIds: string[];
  expeditions?: ExplorationExpedition[];
  spaceMissions?: SpaceMission[];
  lunarSettlements?: LunarSettlement[];
  nextVehicleSeq: number;
  nextInfraSeq: number;
  nextShipmentSeq: number;
  nextExpeditionSeq?: number;
  nextMissionSeq?: number;
  nextLunarSeq?: number;
}

const INFRA_TRAVEL_COST_MULT: Record<TransportInfraKind, number> = {
  trail: 0.86,
  dirt_road: 0.72,
  stone_road: 0.56,
  bridge: 0.52,
  dock: 0.78,
  harbor: 0.62,
  railway: 0.34,
  station: 0.42,
  airfield: 0.25,
  spaceport: 0.2,
};

export class TransportationSystem {
  public vehicles: VehicleInstance[] = [];
  public infrastructure: TransportInfrastructureNode[] = [];
  public shipments: LogisticsShipment[] = [];
  public expeditions: ExplorationExpedition[] = [];
  public spaceMissions: SpaceMission[] = [];
  public lunarSettlements: LunarSettlement[] = [];
  private deliveredShipmentIds: Set<string> = new Set();
  private nextVehicleSeq = 1;
  private nextInfraSeq = 1;
  private nextShipmentSeq = 1;
  private nextExpeditionSeq = 1;
  private nextMissionSeq = 1;
  private nextLunarSeq = 1;

  /**
   * Registers physical transport infrastructure (trail, road, bridge, dock, harbor, railway, airfield, spaceport).
   */
  public registerInfrastructure(params: {
    kind: TransportInfraKind;
    clanId: string;
    name: string;
    from: { x: number; z: number };
    to: { x: number; z: number };
    day: number;
  }): TransportInfrastructureNode {
    const node: TransportInfrastructureNode = {
      id: `tinfra_${this.nextInfraSeq++}`,
      kind: params.kind,
      clanId: params.clanId,
      name: params.name,
      from: { x: Math.round(params.from.x), z: Math.round(params.from.z) },
      to: { x: Math.round(params.to.x), z: Math.round(params.to.z) },
      condition: 100,
      trafficCount: 0,
      builtDay: params.day,
    };
    this.infrastructure.push(node);
    return node;
  }

  /** Records a real inhabitant traversal when their movement crosses a registered route. */
  public recordAgentTraffic(clanId: string | null, x: number, z: number): void {
    if (!clanId || !Number.isFinite(x) || !Number.isFinite(z)) return;
    for (const node of this.infrastructure) {
      if (node.clanId !== clanId || node.condition < 20) continue;
      const dx = node.to.x - node.from.x;
      const dz = node.to.z - node.from.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq <= 0) continue;
      const t = Math.max(0, Math.min(1, ((x - node.from.x) * dx + (z - node.from.z) * dz) / lenSq));
      const px = node.from.x + t * dx;
      const pz = node.from.z + t * dz;
      if (Math.hypot(x - px, z - pz) <= 1.6) node.trafficCount = Math.min(1000000, node.trafficCount + 1);
    }
  }

  /**
   * Checks whether a clan satisfies ALL physical, knowledge, material, and infrastructure
   * prerequisites to assemble a component-based vehicle.
   */
  public checkVehiclePrerequisites(params: {
    typeId: VehicleTypeId;
    clanId: string;
    clanKnowledgeIds: Set<string>;
    availableMaterials: Map<MaterialId, number>;
  }): {
    allowed: boolean;
    missingKnowledge: string[];
    missingMaterials: Array<{ materialId: MaterialId; missingQty: number }>;
    missingInfrastructure: TransportInfraKind | null;
    reason: string;
  } {
    const spec = VEHICLE_CATALOG[params.typeId];
    const missingKnowledge = spec.requiredKnowledgeIds.filter((k) => !params.clanKnowledgeIds.has(k));
    const missingMaterials: Array<{ materialId: MaterialId; missingQty: number }> = [];
    for (const req of spec.requiredMaterials) {
      const have = params.availableMaterials.get(req.materialId) ?? 0;
      if (have < req.quantity) {
        missingMaterials.push({ materialId: req.materialId, missingQty: req.quantity - have });
      }
    }
    let missingInfrastructure: TransportInfraKind | null = null;
    if (spec.requiredInfrastructure) {
      const hasInfra = this.infrastructure.some(
        (n) =>
          n.clanId === params.clanId &&
          n.condition >= 30 &&
          (n.kind === spec.requiredInfrastructure ||
            (spec.requiredInfrastructure === 'dirt_road' && n.kind === 'stone_road') ||
            (spec.requiredInfrastructure === 'dock' && n.kind === 'harbor'))
      );
      if (!hasInfra) missingInfrastructure = spec.requiredInfrastructure;
    }

    const allowed =
      missingKnowledge.length === 0 &&
      missingMaterials.length === 0 &&
      missingInfrastructure === null;

    const reasons: string[] = [];
    if (missingKnowledge.length > 0) reasons.push(`Missing knowledge: ${missingKnowledge.join(', ')}`);
    if (missingMaterials.length > 0) reasons.push(`Missing ${missingMaterials.length} material type(s)`);
    if (missingInfrastructure) reasons.push(`Requires built ${missingInfrastructure.replace('_', ' ')}`);

    return {
      allowed,
      missingKnowledge,
      missingMaterials,
      missingInfrastructure,
      reason: allowed ? `${spec.name} assembly prerequisites met.` : reasons.join('; '),
    };
  }

  /**
   * Assembles a real vehicle instance after prerequisite verification.
   */
  public assembleVehicle(params: {
    typeId: VehicleTypeId;
    clanId: string;
    clanKnowledgeIds: Set<string>;
    availableMaterials: Map<MaterialId, number>;
    ownershipType: VehicleInstance['ownershipType'];
    ownerHouseholdId?: string | null;
    fareMarks?: number;
    designOccupantScale?: number;
    x: number;
    z: number;
    day: number;
    customName?: string;
  }): {
    success: boolean;
    vehicle: VehicleInstance | null;
    consumedMaterials: Array<{ materialId: MaterialId; quantity: number }>;
    reason: string;
  } {
    const check = this.checkVehiclePrerequisites({
      typeId: params.typeId,
      clanId: params.clanId,
      clanKnowledgeIds: params.clanKnowledgeIds,
      availableMaterials: params.availableMaterials,
    });
    if (!check.allowed) {
      return { success: false, vehicle: null, consumedMaterials: [], reason: check.reason };
    }
    const spec = VEHICLE_CATALOG[params.typeId];
    const vehicle: VehicleInstance = {
      id: `veh_${this.nextVehicleSeq++}`,
      typeId: params.typeId,
      name: params.customName ?? `${spec.name} #${this.nextVehicleSeq - 1}`,
      domain: spec.domain,
      clanId: params.clanId,
      ownershipType: params.ownershipType,
      ownerHouseholdId: params.ownerHouseholdId ?? null,
      fareMarks: params.ownershipType === 'private_household' ? 0 : Math.max(0, params.fareMarks ?? 2),
      designOccupantScale: Number(
        Math.max(1.0, Math.min(5.0, params.designOccupantScale ?? spec.defaultDesignScale)).toFixed(2)
      ),
      x: Math.round(params.x),
      z: Math.round(params.z),
      condition: 100,
      fuelUnits: spec.fuelMaterialId ? 10 : 0,
      maxFuelUnits: spec.fuelMaterialId ? 20 : 0,
      totalTrips: 0,
      totalDistanceM: 0,
      builtDay: params.day,
      inTransitShipmentId: null,
    };
    this.vehicles.push(vehicle);
    return {
      success: true,
      vehicle,
      consumedMaterials: spec.requiredMaterials.map((m) => ({ ...m })),
      reason: `Assembled ${vehicle.name} (${spec.components.join(', ')}).`,
    };
  }

  /**
   * Checks physical occupant size compatibility (1x-5x), condition, and fuel readiness for a vehicle.
   */
  public evaluateVehicleBoarding(
    vehicleId: string,
    agentSizeMultiplier: number
  ): { canBoard: boolean; compatibility: PhysicalCompatibilityResult; reason: string } {
    const veh = this.vehicles.find((v) => v.id === vehicleId);
    if (!veh) {
      return {
        canBoard: false,
        compatibility: { compatible: false, clearanceRatio: 0, efficiencyModifier: 0, reason: 'Vehicle not found.' },
        reason: 'Vehicle not found.',
      };
    }
    if (veh.condition < 20) {
      return {
        canBoard: false,
        compatibility: { compatible: false, clearanceRatio: 1, efficiencyModifier: 0, reason: 'Vehicle requires maintenance before operation.' },
        reason: 'Vehicle condition too low (<20%); maintenance required.',
      };
    }
    const spec = VEHICLE_CATALOG[veh.typeId];
    if (spec.fuelMaterialId && veh.fuelUnits <= 0) {
      return {
        canBoard: false,
        compatibility: { compatible: true, clearanceRatio: 1, efficiencyModifier: 0, reason: 'Vehicle out of fuel.' },
        reason: 'Vehicle has no fuel loaded.',
      };
    }
    const compatibility = evaluateSizePhysicalCompatibility({
      sizeMultiplier: agentSizeMultiplier,
      targetKind: 'vehicle',
      targetClearanceM: veh.designOccupantScale * 1.95,
    });
    return {
      canBoard: compatibility.compatible,
      compatibility,
      reason: compatibility.reason,
    };
  }

  /**
   * Evaluates physical route travel cost reduction from constructed roads, bridges, docks, railways, etc.
   */
  public getRouteTravelProfile(
    origin: { x: number; z: number },
    destination: { x: number; z: number },
    vehicleId?: string | null
  ): {
    distanceM: number;
    infrastructureUsed: TransportInfraKind[];
    costMultiplier: number;
    roadSpeedBoost: number;
    effectiveSpeedMultiplier: number;
    estimatedTravelDays: number;
  } {
    const distanceM = Math.max(1, Math.hypot(destination.x - origin.x, destination.z - origin.z));
    let bestInfraMult = 1.0;
    // Roads are an explicit civilization-development incentive: using a road
    // grants a 1.5x travel-speed multiplier rather than stacking its old cost factor.
    let roadSpeedBoost = 1.0;
    const used: TransportInfraKind[] = [];

    // Sample the actual origin-to-destination corridor. A road near only one
    // endpoint must not accelerate an otherwise off-road journey.
    const routeSampleCount = Math.min(2000, Math.max(2, Math.ceil(distanceM / 8)));
    const roadCoverage = new Map<TransportInfraKind, number>();
    const activeInfra = this.infrastructure.filter((node) => node.condition >= 25);

    const distanceToSegment = (
      px: number, pz: number,
      ax: number, az: number,
      bx: number, bz: number
    ): number => {
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      const t = lengthSq <= 0
        ? 0
        : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
      return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
    };

    let coveredSamples = 0;
    for (let sample = 0; sample <= routeSampleCount; sample++) {
      const t = sample / routeSampleCount;
      const px = origin.x + (destination.x - origin.x) * t;
      const pz = origin.z + (destination.z - origin.z) * t;
      let sampleCoveredByRoad = false;

      for (const node of activeInfra) {
        const corridorDistance = distanceToSegment(
          px, pz, node.from.x, node.from.z, node.to.x, node.to.z
        );
        if (corridorDistance > 8) continue;

        if (node.kind === 'dirt_road' || node.kind === 'stone_road') {
          sampleCoveredByRoad = true;
          roadCoverage.set(node.kind, (roadCoverage.get(node.kind) ?? 0) + 1);
        } else {
          const mult = INFRA_TRAVEL_COST_MULT[node.kind];
          if (mult < bestInfraMult) {
            bestInfraMult = mult;
            if (!used.includes(node.kind)) used.push(node.kind);
          }
        }
      }

      if (sampleCoveredByRoad) coveredSamples++;
    }

    const roadCoverageRatio = coveredSamples / (routeSampleCount + 1);
    // Require a substantial share of the route to follow constructed road.
    // A short road spur or a road beside one endpoint gives no speed bonus.
    if (roadCoverageRatio >= 0.6) {
      roadSpeedBoost = 1.5;
      for (const kind of roadCoverage.keys()) {
        if (!used.includes(kind)) used.push(kind);
      }
    }

    const veh = vehicleId ? this.vehicles.find((v) => v.id === vehicleId) : undefined;
    const vehSpeed = veh && veh.condition >= 20 ? VEHICLE_CATALOG[veh.typeId].speedMultiplier : 1.0;
    const effectiveSpeedMultiplier = Number((vehSpeed * roadSpeedBoost / bestInfraMult).toFixed(2));
    // Baseline walking/porter speed ~65m per simulated day across planetary terrain
    const estimatedTravelDays = Number(Math.max(0.08, distanceM / (65 * effectiveSpeedMultiplier)).toFixed(3));

    return {
      distanceM: Number(distanceM.toFixed(1)),
      infrastructureUsed: used,
      costMultiplier: Number(bestInfraMult.toFixed(2)),
      roadSpeedBoost,
      effectiveSpeedMultiplier,
      estimatedTravelDays,
    };
  }

  /**
   * Dispatches a conserved physical cargo shipment (works identically across Tier A/B/C and save/load).
   * Caller is responsible for deducting `items` from the origin inventory when `success === true`.
   */
  public dispatchShipment(params: {
    originClanId: string;
    destinationClanId: string;
    origin: { x: number; z: number };
    destination: { x: number; z: number };
    items: Array<{ materialId: MaterialId; quantity: number }>;
    totalMassKg: number;
    vehicleId?: string | null;
    dayFloat: number;
  }): { success: boolean; shipment: LogisticsShipment | null; reason: string } {
    const validItems = params.items.filter((i) => i.quantity > 0);
    if (validItems.length === 0) {
      return { success: false, shipment: null, reason: 'Cannot dispatch an empty cargo shipment.' };
    }

    let vehicle: VehicleInstance | null = null;
    if (params.vehicleId) {
      vehicle = this.vehicles.find((v) => v.id === params.vehicleId) ?? null;
      if (!vehicle) return { success: false, shipment: null, reason: 'Assigned vehicle not found.' };
      if (vehicle.inTransitShipmentId) {
        return { success: false, shipment: null, reason: 'Assigned vehicle is already in transit.' };
      }
      if (vehicle.condition < 20) {
        return { success: false, shipment: null, reason: 'Assigned vehicle needs repair before dispatch.' };
      }
      const spec = VEHICLE_CATALOG[vehicle.typeId];
      if (params.totalMassKg > spec.cargoCapacityKg) {
        return {
          success: false,
          shipment: null,
          reason: `Cargo mass (${params.totalMassKg.toFixed(1)}kg) exceeds ${spec.name} capacity (${spec.cargoCapacityKg}kg).`,
        };
      }
      const dist = Math.hypot(params.destination.x - params.origin.x, params.destination.z - params.origin.z);
      const neededFuel = spec.fuelMaterialId ? (dist / 100) * spec.fuelPer100m : 0;
      if (neededFuel > vehicle.fuelUnits) {
        return {
          success: false,
          shipment: null,
          reason: `Insufficient fuel in ${vehicle.name} (need ${neededFuel.toFixed(2)}, have ${vehicle.fuelUnits.toFixed(2)}).`,
        };
      }
      vehicle.fuelUnits = Number(Math.max(0, vehicle.fuelUnits - neededFuel).toFixed(2));
    }

    const route = this.getRouteTravelProfile(params.origin, params.destination, vehicle?.id ?? null);
    const shipment: LogisticsShipment = {
      id: `ship_${this.nextShipmentSeq++}`,
      originClanId: params.originClanId,
      destinationClanId: params.destinationClanId,
      vehicleId: vehicle?.id ?? null,
      origin: { x: Math.round(params.origin.x), z: Math.round(params.origin.z) },
      destination: { x: Math.round(params.destination.x), z: Math.round(params.destination.z) },
      items: validItems.map((i) => ({ ...i })),
      totalMassKg: Number(params.totalMassKg.toFixed(2)),
      departureDay: Number(params.dayFloat.toFixed(3)),
      etaDay: Number((params.dayFloat + route.estimatedTravelDays).toFixed(3)),
      deliveredDay: null,
      status: 'in_transit',
      distanceM: route.distanceM,
      routeCostMultiplier: route.costMultiplier,
    };

    if (vehicle) {
      vehicle.inTransitShipmentId = shipment.id;
    }
    this.shipments.push(shipment);
    return { success: true, shipment, reason: `Shipment dispatched (ETA ${route.estimatedTravelDays.toFixed(2)} days).` };
  }

  /**
   * Advances in-transit shipments and returns newly arrived shipments EXACTLY ONCE
   * (idempotent across reload and catch-up ticks so cargo is strictly conserved).
   */
  public stepShipments(dayFloat: number, dtDays: number): LogisticsShipment[] {
    const newlyDelivered: LogisticsShipment[] = [];
    for (let i = 0; i < this.shipments.length; i++) {
      const s = this.shipments[i];
      if (s.status !== 'in_transit') continue;
      if (dayFloat >= s.etaDay && !this.deliveredShipmentIds.has(s.id)) {
        s.status = 'delivered';
        s.deliveredDay = Number(dayFloat.toFixed(3));
        this.deliveredShipmentIds.add(s.id);
        newlyDelivered.push(s);

        if (s.vehicleId) {
          const veh = this.vehicles.find((v) => v.id === s.vehicleId);
          if (veh) {
            const spec = VEHICLE_CATALOG[veh.typeId];
            veh.inTransitShipmentId = null;
            veh.x = s.destination.x;
            veh.z = s.destination.z;
            veh.totalTrips += 1;
            veh.totalDistanceM = Number((veh.totalDistanceM + s.distanceM).toFixed(1));
            const wear = (s.distanceM / 100) * spec.wearPer100m;
            veh.condition = Number(Math.max(10, veh.condition - wear).toFixed(1));
          }
        }
      }
    }

    // Light wear on transport infrastructure
    if (dtDays > 0 && this.infrastructure.length > 0) {
      for (let i = 0; i < this.infrastructure.length; i++) {
        const infra = this.infrastructure[i];
        const decay = infra.kind === 'trail' ? 0.08 : infra.kind === 'dirt_road' ? 0.05 : 0.025;
        infra.condition = Number(Math.max(20, infra.condition - decay * dtDays).toFixed(2));
      }
    }

    return newlyDelivered;
  }

  /**
   * Refuels a fuel-burning vehicle from accepted industrial fuels (COAL, COKE, REFINED_FUEL, NATURAL_GAS).
   */
  public refuelVehicle(
    vehicleId: string,
    fuelMaterialId: MaterialId,
    units: number
  ): { refueled: boolean; addedFuelUnits: number; reason: string } {
    const veh = this.vehicles.find((v) => v.id === vehicleId);
    if (!veh) return { refueled: false, addedFuelUnits: 0, reason: 'Vehicle not found.' };
    if (veh.maxFuelUnits <= 0) return { refueled: false, addedFuelUnits: 0, reason: 'Vehicle does not consume fuel.' };
    const accepted =
      fuelMaterialId === MaterialId.COAL ||
      fuelMaterialId === MaterialId.COKE ||
      fuelMaterialId === MaterialId.REFINED_FUEL ||
      fuelMaterialId === MaterialId.NATURAL_GAS;
    if (!accepted) {
      return { refueled: false, addedFuelUnits: 0, reason: 'Material is not a valid vehicle fuel.' };
    }
    const energyWeight =
      fuelMaterialId === MaterialId.REFINED_FUEL || fuelMaterialId === MaterialId.NATURAL_GAS
        ? 1.5
        : fuelMaterialId === MaterialId.COKE
        ? 1.25
        : 1.0;
    const room = Math.max(0, veh.maxFuelUnits - veh.fuelUnits);
    const added = Math.min(room, Math.max(0, units) * energyWeight);
    veh.fuelUnits = Number((veh.fuelUnits + added).toFixed(2));
    return { refueled: added > 0, addedFuelUnits: Number(added.toFixed(2)), reason: 'Vehicle refueled.' };
  }

  public maintainVehicle(vehicleId: string, repairUnits: number): { repaired: boolean; newCondition: number } {
    const veh = this.vehicles.find((v) => v.id === vehicleId);
    if (!veh || repairUnits <= 0) return { repaired: false, newCondition: veh?.condition ?? 0 };
    veh.condition = Number(Math.min(100, veh.condition + repairUnits * 25).toFixed(1));
    return { repaired: true, newCondition: veh.condition };
  }

  /**
   * Returns live world positions for 3D rendering of parked and in-transit vehicles.
   */
  public getRenderableVehicles(dayFloat: number): Array<{
    id: string;
    typeId: VehicleTypeId;
    domain: TransportDomain;
    x: number;
    z: number;
    headingRad: number;
    inTransit: boolean;
  }> {
    return this.vehicles.map((v) => {
      if (v.inTransitShipmentId) {
        const s = this.shipments.find((sh) => sh.id === v.inTransitShipmentId && sh.status === 'in_transit');
        if (s) {
          const span = Math.max(0.01, s.etaDay - s.departureDay);
          const t = Math.max(0, Math.min(1, (dayFloat - s.departureDay) / span));
          const x = s.origin.x + (s.destination.x - s.origin.x) * t;
          const z = s.origin.z + (s.destination.z - s.origin.z) * t;
          const headingRad = Math.atan2(s.destination.x - s.origin.x, s.destination.z - s.origin.z);
          return { id: v.id, typeId: v.typeId, domain: v.domain, x, z, headingRad, inTransit: true };
        }
      }
      return { id: v.id, typeId: v.typeId, domain: v.domain, x: v.x, z: v.z, headingRad: 0, inTransit: false };
    });
  }

  /**
   * Launches an organized exploration expedition with real supplies, crew roles,
   * and optional vehicle support for cartography and causal first-contact discovery.
   */
  public launchExpedition(params: {
    clanId: string;
    name: string;
    origin: { x: number; z: number };
    target: { x: number; z: number };
    crewRoles: ExpeditionRole[];
    foodSupplyDays: number;
    waterSupplyDays: number;
    vehicleId?: string | null;
    day: number;
  }): { launched: boolean; expedition: ExplorationExpedition | null; reason: string } {
    if (params.crewRoles.length === 0) {
      return { launched: false, expedition: null, reason: 'Expedition requires at least one crew member.' };
    }
    if (params.foodSupplyDays < 2 || params.waterSupplyDays < 2) {
      return { launched: false, expedition: null, reason: 'Expedition requires at least 2 days of food and water supplies.' };
    }
    const expedition: ExplorationExpedition = {
      id: `exp_${this.nextExpeditionSeq++}`,
      clanId: params.clanId,
      name: params.name,
      origin: { x: Math.round(params.origin.x), z: Math.round(params.origin.z) },
      target: { x: Math.round(params.target.x), z: Math.round(params.target.z) },
      currentPos: { x: Math.round(params.origin.x), z: Math.round(params.origin.z) },
      crewRoles: [...params.crewRoles],
      foodSupplyDays: params.foodSupplyDays,
      waterSupplyDays: params.waterSupplyDays,
      vehicleId: params.vehicleId ?? null,
      status: 'outward',
      distanceMappedM: 0,
      landmarksDiscovered: [],
      contactedClanIds: [],
      launchedDay: params.day,
      completedDay: null,
    };
    this.expeditions.push(expedition);
    return { launched: true, expedition, reason: `Expedition '${expedition.name}' departed.` };
  }

  /**
   * Advances active exploration expeditions, consuming real supplies, mapping terrain distance,
   * discovering landmarks, and detecting causal proximity contact with other clans.
   */
  public stepExpeditions(params: {
    dtDays: number;
    day: number;
    clanCenters?: Array<{ clanId: string; x: number; z: number }>;
  }): { newlyContacted: Array<{ fromClanId: string; toClanId: string; expeditionId: string }>; completedExpeditions: ExplorationExpedition[] } {
    const newlyContacted: Array<{ fromClanId: string; toClanId: string; expeditionId: string }> = [];
    const completedExpeditions: ExplorationExpedition[] = [];
    if (params.dtDays <= 0) return { newlyContacted, completedExpeditions };

    for (const exp of this.expeditions) {
      if (exp.status === 'completed' || exp.status === 'aborted') continue;

      const hasCartographer = exp.crewRoles.includes('cartographer');
      const hasScout = exp.crewRoles.includes('scout');
      const speedMult = (hasScout ? 1.25 : 1.0) * (exp.vehicleId ? 1.85 : 1.0);
      const stepDist = 55 * speedMult * params.dtDays;

      exp.foodSupplyDays = Number(Math.max(0, exp.foodSupplyDays - params.dtDays).toFixed(2));
      exp.waterSupplyDays = Number(Math.max(0, exp.waterSupplyDays - params.dtDays).toFixed(2));

      if ((exp.foodSupplyDays <= 0.5 || exp.waterSupplyDays <= 0.5) && exp.status === 'outward') {
        exp.status = 'returning';
      }
      if (exp.foodSupplyDays <= 0 && exp.waterSupplyDays <= 0) {
        exp.status = 'aborted';
        exp.completedDay = params.day;
        continue;
      }

      const goal = exp.status === 'returning' ? exp.origin : exp.target;
      const dx = goal.x - exp.currentPos.x;
      const dz = goal.z - exp.currentPos.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= stepDist || dist < 1) {
        exp.currentPos.x = goal.x;
        exp.currentPos.z = goal.z;
        exp.distanceMappedM = Number((exp.distanceMappedM + dist * (hasCartographer ? 1.35 : 1.0)).toFixed(1));
        if (exp.status === 'outward') {
          const landmark = `Survey Marker (${goal.x}, ${goal.z})`;
          if (!exp.landmarksDiscovered.includes(landmark)) exp.landmarksDiscovered.push(landmark);
          exp.status = 'returning';
        } else if (exp.status === 'returning') {
          exp.status = 'completed';
          exp.completedDay = params.day;
          completedExpeditions.push(exp);
        }
      } else {
        exp.currentPos.x = Number((exp.currentPos.x + (dx / dist) * stepDist).toFixed(1));
        exp.currentPos.z = Number((exp.currentPos.z + (dz / dist) * stepDist).toFixed(1));
        exp.distanceMappedM = Number((exp.distanceMappedM + stepDist * (hasCartographer ? 1.35 : 1.0)).toFixed(1));
      }

      // Causal first-contact detection when expedition physically enters sight range of another clan
      if (params.clanCenters) {
        for (const other of params.clanCenters) {
          if (other.clanId === exp.clanId) continue;
          const d = Math.hypot(other.x - exp.currentPos.x, other.z - exp.currentPos.z);
          if (d <= 45 && !exp.contactedClanIds.includes(other.clanId)) {
            exp.contactedClanIds.push(other.clanId);
            newlyContacted.push({ fromClanId: exp.clanId, toClanId: other.clanId, expeditionId: exp.id });
          }
        }
      }
    }

    return { newlyContacted, completedExpeditions };
  }

  /**
   * Launches a strictly prerequisite-gated Space Mission (requires built spaceport,
   * operational orbital_rocket or lunar_lander, adequate fuel, and trained crew with life support).
   */
  public launchSpaceMission(params: {
    clanId: string;
    name: string;
    kind: SpaceMissionKind;
    vehicleId: string;
    crewCount: number;
    lifeSupportDays: number;
    clanKnowledgeIds: Set<string>;
    day: number;
  }): { launched: boolean; mission: SpaceMission | null; reason: string } {
    const hasSpaceport = this.infrastructure.some(
      (n) => n.clanId === params.clanId && n.kind === 'spaceport' && n.condition >= 40
    );
    if (!hasSpaceport) {
      return { launched: false, mission: null, reason: 'Space mission requires an operational spaceport.' };
    }
    const veh = this.vehicles.find((v) => v.id === params.vehicleId && v.clanId === params.clanId);
    if (!veh || veh.domain !== 'space') {
      return { launched: false, mission: null, reason: 'Valid spaceflight vehicle (orbital_rocket or lunar_lander) required.' };
    }
    if (params.kind === 'lunar_landing' && veh.typeId !== 'lunar_lander') {
      return { launched: false, mission: null, reason: 'Lunar landing requires a built lunar_lander vehicle.' };
    }
    if (veh.condition < 60) {
      return { launched: false, mission: null, reason: 'Spacecraft condition too low (<60%) for safe launch.' };
    }
    if (veh.fuelUnits < 8) {
      return { launched: false, mission: null, reason: 'Insufficient rocket propellant loaded (<8 units).' };
    }
    if (!params.clanKnowledgeIds.has('orbital_mechanics') || !params.clanKnowledgeIds.has('rocketry_propulsion')) {
      return { launched: false, mission: null, reason: 'Missing orbital_mechanics or rocketry_propulsion knowledge.' };
    }
    if (params.crewCount > 0 && (!params.clanKnowledgeIds.has('life_support_systems') || params.lifeSupportDays < 10)) {
      return { launched: false, mission: null, reason: 'Crewed spaceflight requires life_support_systems and >=10 days life support.' };
    }

    const fuelConsumed = Math.min(veh.fuelUnits, params.kind === 'lunar_landing' ? 10 : 8);
    veh.fuelUnits = Number((veh.fuelUnits - fuelConsumed).toFixed(2));
    veh.totalTrips += 1;
    veh.condition = Number(Math.max(20, veh.condition - 12).toFixed(1));

    const mission: SpaceMission = {
      id: `smis_${this.nextMissionSeq++}`,
      clanId: params.clanId,
      name: params.name,
      kind: params.kind,
      vehicleId: veh.id,
      crewCount: Math.max(0, params.crewCount),
      fuelLoaded: fuelConsumed,
      lifeSupportDays: params.lifeSupportDays,
      status: 'succeeded',
      launchedDay: params.day,
      completedDay: params.day,
      outcomeNotes: `${params.kind.replace(/_/g, ' ')} succeeded with ${veh.name}.`,
    };
    this.spaceMissions.push(mission);
    return { launched: true, mission, reason: mission.outcomeNotes };
  }

  /**
   * Establishes a persistent Lunar Settlement ONLY after a succeeded lunar_landing mission
   * with sufficient power, water, food, and oxygen reserves.
   */
  public establishLunarSettlement(params: {
    clanId: string;
    missionId: string;
    name: string;
    population: number;
    solarPowerKw: number;
    waterReserveDays: number;
    foodReserveDays: number;
    oxygenReserveDays: number;
    siteLatitudeDeg?: number;
    siteLongitudeDeg?: number;
    day: number;
  }): { established: boolean; settlement: LunarSettlement | null; reason: string } {
    const mission = this.spaceMissions.find(
      (m) => m.id === params.missionId && m.clanId === params.clanId && m.kind === 'lunar_landing' && m.status === 'succeeded'
    );
    if (!mission) {
      return { established: false, settlement: null, reason: 'Requires a completed lunar_landing mission.' };
    }
    if (
      params.solarPowerKw < 10 ||
      params.waterReserveDays < 14 ||
      params.foodReserveDays < 14 ||
      params.oxygenReserveDays < 14
    ) {
      return {
        established: false,
        settlement: null,
        reason: 'Lunar outpost requires >=10kW solar power and >=14 days of water, food, and oxygen reserves.',
      };
    }

    const settlement: LunarSettlement = {
      id: `lunar_${this.nextLunarSeq++}`,
      clanId: params.clanId,
      name: params.name,
      siteLatitudeDeg: params.siteLatitudeDeg ?? -89.2,
      siteLongitudeDeg: params.siteLongitudeDeg ?? 12.5,
      population: Math.max(2, params.population),
      habitatModules: 1,
      solarPowerKw: params.solarPowerKw,
      waterReserveDays: params.waterReserveDays,
      foodReserveDays: params.foodReserveDays,
      oxygenReserveDays: params.oxygenReserveDays,
      establishedDay: params.day,
      missionId: mission.id,
      operational: true,
    };
    this.lunarSettlements.push(settlement);
    return {
      established: true,
      settlement,
      reason: `Established persistent lunar outpost '${settlement.name}' (${settlement.population} crew).`,
    };
  }

  public getSummary() {
    const byDomain: Record<TransportDomain, number> = { land: 0, water: 0, air: 0, space: 0 };
    for (const v of this.vehicles) byDomain[v.domain]++;
    return {
      totalVehicles: this.vehicles.length,
      byDomain,
      infrastructureCount: this.infrastructure.length,
      inTransitShipments: this.shipments.filter((s) => s.status === 'in_transit').length,
      deliveredShipments: this.deliveredShipmentIds.size,
      activeExpeditions: this.expeditions.filter((e) => e.status === 'outward' || e.status === 'returning').length,
      completedExpeditions: this.expeditions.filter((e) => e.status === 'completed').length,
      spaceMissionsCount: this.spaceMissions.length,
      lunarSettlementsCount: this.lunarSettlements.length,
    };
  }

  public exportState(): SerializedTransportationState {
    return {
      vehicles: JSON.parse(JSON.stringify(this.vehicles)),
      infrastructure: JSON.parse(JSON.stringify(this.infrastructure)),
      shipments: JSON.parse(JSON.stringify(this.shipments)),
      deliveredShipmentIds: Array.from(this.deliveredShipmentIds),
      expeditions: JSON.parse(JSON.stringify(this.expeditions)),
      spaceMissions: JSON.parse(JSON.stringify(this.spaceMissions)),
      lunarSettlements: JSON.parse(JSON.stringify(this.lunarSettlements)),
      nextVehicleSeq: this.nextVehicleSeq,
      nextInfraSeq: this.nextInfraSeq,
      nextShipmentSeq: this.nextShipmentSeq,
      nextExpeditionSeq: this.nextExpeditionSeq,
      nextMissionSeq: this.nextMissionSeq,
      nextLunarSeq: this.nextLunarSeq,
    };
  }

  public importState(data: SerializedTransportationState | null | undefined): void {
    if (!data) {
      this.vehicles = [];
      this.infrastructure = [];
      this.shipments = [];
      this.expeditions = [];
      this.spaceMissions = [];
      this.lunarSettlements = [];
      this.deliveredShipmentIds.clear();
      this.nextVehicleSeq = 1;
      this.nextInfraSeq = 1;
      this.nextShipmentSeq = 1;
      this.nextExpeditionSeq = 1;
      this.nextMissionSeq = 1;
      this.nextLunarSeq = 1;
      return;
    }
    this.vehicles = JSON.parse(JSON.stringify(data.vehicles ?? []));
    this.infrastructure = JSON.parse(JSON.stringify(data.infrastructure ?? []));
    this.shipments = JSON.parse(JSON.stringify(data.shipments ?? []));
    this.expeditions = JSON.parse(JSON.stringify(data.expeditions ?? []));
    this.spaceMissions = JSON.parse(JSON.stringify(data.spaceMissions ?? []));
    this.lunarSettlements = JSON.parse(JSON.stringify(data.lunarSettlements ?? []));
    this.deliveredShipmentIds = new Set(data.deliveredShipmentIds ?? []);
    this.nextVehicleSeq = Number(data.nextVehicleSeq ?? this.vehicles.length + 1);
    this.nextInfraSeq = Number(data.nextInfraSeq ?? this.infrastructure.length + 1);
    this.nextShipmentSeq = Number(data.nextShipmentSeq ?? this.shipments.length + 1);
    this.nextExpeditionSeq = Number(data.nextExpeditionSeq ?? this.expeditions.length + 1);
    this.nextMissionSeq = Number(data.nextMissionSeq ?? this.spaceMissions.length + 1);
    this.nextLunarSeq = Number(data.nextLunarSeq ?? this.lunarSettlements.length + 1);
  }
}
