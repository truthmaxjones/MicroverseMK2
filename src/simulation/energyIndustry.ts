/**
 * Conserved Physical Energy Generation/Storage/Consumption,
 * Communication Infrastructure Progression, and Multi-Stage Financed Civic Projects.
 *
 * Rules:
 * - Energy is conserved: output requires real generators (muscle, wind, water, fuel-burning steam/coal, solar)
 *   and storage requires real batteries; unpowered facilities receive zero electric/mechanical bonus.
 * - Communication nodes (writing archives -> postal couriers -> printing -> telegraph -> radio -> digital)
 *   require prerequisites and power where appropriate, and measurably accelerate knowledge transmission.
 * - Civic projects (bridges, roads, harbors, railways, observatories, libraries) move through
 *   funding -> material delivery -> labor -> completion (or explicit stall reasons) cleanly.
 */

import { MaterialId } from './materials';
import { Inventory, addItemToInventory, getItemCount, removeItemFromInventory } from './inventory';

export type EnergyNodeKind =
  | 'muscle_mill'
  | 'water_wheel'
  | 'windmill'
  | 'steam_boiler'
  | 'coal_generator'
  | 'hydro_turbine'
  | 'solar_array'
  | 'geothermal_plant'
  | 'battery_bank';

export interface EnergyNodeSpec {
  kind: EnergyNodeKind;
  name: string;
  ratedOutputKw: number;
  storageCapacityKwh: number;
  fuelMaterialId: MaterialId | null;
  fuelPerDayAtFullLoad: number;
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  requiredKnowledgeIds: string[];
}

export const ENERGY_NODE_CATALOG: Record<EnergyNodeKind, EnergyNodeSpec> = {
  muscle_mill: {
    kind: 'muscle_mill',
    name: 'Manual Grinding Mill',
    ratedOutputKw: 0.6,
    storageCapacityKwh: 0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.RAW_STONE, quantity: 4 },
      { materialId: MaterialId.WOOD, quantity: 3 },
    ],
    requiredKnowledgeIds: [],
  },
  water_wheel: {
    kind: 'water_wheel',
    name: 'River Water Wheel',
    ratedOutputKw: 4.5,
    storageCapacityKwh: 0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 8 },
      { materialId: MaterialId.RAW_STONE, quantity: 4 },
    ],
    requiredKnowledgeIds: ['wheel_and_axle'],
  },
  windmill: {
    kind: 'windmill',
    name: 'Sailed Windmill',
    ratedOutputKw: 5.5,
    storageCapacityKwh: 0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 10 },
      { materialId: MaterialId.CLOTH, quantity: 6 },
      { materialId: MaterialId.STONE_BRICK, quantity: 6 },
    ],
    requiredKnowledgeIds: ['wheel_and_axle', 'mechanical_gearing'],
  },
  steam_boiler: {
    kind: 'steam_boiler',
    name: 'Steam Boiler Engine',
    ratedOutputKw: 18.0,
    storageCapacityKwh: 0,
    fuelMaterialId: MaterialId.COAL,
    fuelPerDayAtFullLoad: 3.0,
    requiredMaterials: [
      { materialId: MaterialId.IRON_INGOT, quantity: 10 },
      { materialId: MaterialId.FIRED_BRICK, quantity: 12 },
    ],
    requiredKnowledgeIds: ['steam_power'],
  },
  coal_generator: {
    kind: 'coal_generator',
    name: 'Coal Dynamo Station',
    ratedOutputKw: 48.0,
    storageCapacityKwh: 0,
    fuelMaterialId: MaterialId.COAL,
    fuelPerDayAtFullLoad: 6.0,
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 14 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 12 },
      { materialId: MaterialId.CONCRETE, quantity: 10 },
    ],
    requiredKnowledgeIds: ['steam_power', 'electrical_generation'],
  },
  hydro_turbine: {
    kind: 'hydro_turbine',
    name: 'Hydroelectric Turbine',
    ratedOutputKw: 65.0,
    storageCapacityKwh: 0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.CONCRETE, quantity: 20 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 14 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 16 },
    ],
    requiredKnowledgeIds: ['electrical_generation', 'hydraulic_engineering'],
  },
  solar_array: {
    kind: 'solar_array',
    name: 'Photovoltaic Solar Array',
    ratedOutputKw: 32.0,
    storageCapacityKwh: 0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.SILICON_WAFER, quantity: 12 },
      { materialId: MaterialId.GLASS_PANE, quantity: 10 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 8 },
    ],
    requiredKnowledgeIds: ['electrical_generation', 'semiconductor_photovoltaics'],
  },
  geothermal_plant: {
    kind: 'geothermal_plant',
    name: 'Geothermal Steam Turbine Plant',
    ratedOutputKw: 85.0,
    storageCapacityKwh: 0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 18 },
      { materialId: MaterialId.CONCRETE, quantity: 20 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 14 },
    ],
    requiredKnowledgeIds: ['electrical_generation', 'steam_power'],
  },
  battery_bank: {
    kind: 'battery_bank',
    name: 'Grid Storage Battery Bank',
    ratedOutputKw: 0,
    storageCapacityKwh: 180.0,
    fuelMaterialId: null,
    fuelPerDayAtFullLoad: 0,
    requiredMaterials: [
      { materialId: MaterialId.COPPER_WIRE, quantity: 8 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 6 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 4 },
    ],
    requiredKnowledgeIds: ['electrical_generation'],
  },
};

export interface EnergyNodeInstance {
  id: string;
  clanId: string;
  kind: EnergyNodeKind;
  name: string;
  x: number;
  z: number;
  condition: number; // 0..100
  storedKwh: number;
  maxStorageKwh: number;
  fuelBuffer: number;
  currentOutputKw: number;
  /** Solar tilt/orientation efficiency factor (0.4..1.0) */
  orientationFactor?: number;
  /** Local terrain/building shading penalty (0.0..0.75) */
  shadingFactor?: number;
  /** Cumulative battery charge/discharge cycles (causes gentle real degradation) */
  batteryCycles?: number;
  builtDay: number;
}

export type CommNodeKind =
  | 'writing_archive'
  | 'postal_courier'
  | 'printing_press'
  | 'telegraph_line'
  | 'radio_tower'
  | 'digital_network';

export interface CommNodeSpec {
  kind: CommNodeKind;
  name: string;
  requiredPowerKw: number;
  knowledgeSpreadMultiplier: number;
  rangeM: number;
  requiredKnowledgeIds: string[];
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
}

export const COMM_NODE_CATALOG: Record<CommNodeKind, CommNodeSpec> = {
  writing_archive: {
    kind: 'writing_archive',
    name: 'Clan Writing Archive',
    requiredPowerKw: 0,
    knowledgeSpreadMultiplier: 1.25,
    rangeM: 60,
    requiredKnowledgeIds: ['writing_records'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 6 },
      { materialId: MaterialId.CLAY, quantity: 6 },
    ],
  },
  postal_courier: {
    kind: 'postal_courier',
    name: 'Courier Relay Post',
    requiredPowerKw: 0,
    knowledgeSpreadMultiplier: 1.45,
    rangeM: 240,
    requiredKnowledgeIds: ['writing_records'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 6 },
      { materialId: MaterialId.LEATHER, quantity: 2 },
    ],
  },
  printing_press: {
    kind: 'printing_press',
    name: 'Movable-Type Printing Workshop',
    requiredPowerKw: 0.5,
    knowledgeSpreadMultiplier: 1.85,
    rangeM: 360,
    requiredKnowledgeIds: ['writing_records', 'metallurgy_bronze'],
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 8 },
      { materialId: MaterialId.BRONZE_INGOT, quantity: 4 },
      { materialId: MaterialId.CLOTH, quantity: 4 },
    ],
  },
  telegraph_line: {
    kind: 'telegraph_line',
    name: 'Wired Telegraph Station',
    requiredPowerKw: 2.0,
    knowledgeSpreadMultiplier: 2.4,
    rangeM: 900,
    requiredKnowledgeIds: ['electrical_generation', 'telegraphy'],
    requiredMaterials: [
      { materialId: MaterialId.COPPER_WIRE, quantity: 10 },
      { materialId: MaterialId.WOOD, quantity: 10 },
    ],
  },
  radio_tower: {
    kind: 'radio_tower',
    name: 'Wireless Radio Mast',
    requiredPowerKw: 8.0,
    knowledgeSpreadMultiplier: 3.4,
    rangeM: 2500,
    requiredKnowledgeIds: ['electrical_generation', 'radio_waves'],
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 12 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 10 },
      { materialId: MaterialId.SILICON_WAFER, quantity: 4 },
    ],
  },
  digital_network: {
    kind: 'digital_network',
    name: 'Planetary Digital Relay Hub',
    requiredPowerKw: 18.0,
    knowledgeSpreadMultiplier: 5.0,
    rangeM: 12000,
    requiredKnowledgeIds: ['radio_waves', 'digital_computing'],
    requiredMaterials: [
      { materialId: MaterialId.SILICON_WAFER, quantity: 16 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 14 },
      { materialId: MaterialId.COMPOSITE_PANEL, quantity: 8 },
    ],
  },
};

export interface CommNodeInstance {
  id: string;
  clanId: string;
  kind: CommNodeKind;
  name: string;
  condition: number;
  powered: boolean;
  builtDay: number;
}

export type CivicProjectKind =
  | 'bridge'
  | 'stone_road'
  | 'harbor'
  | 'railway'
  | 'observatory'
  | 'library'
  | 'water_mill'
  | 'public_clock'
  | 'airfield'
  | 'spaceport';

export interface CivicProject {
  id: string;
  clanId: string;
  name: string;
  kind: CivicProjectKind;
  x: number;
  z: number;
  budgetMarks: number;
  fundedMarks: number;
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  deliveredMaterials: Record<number, number>;
  laborHoursRequired: number;
  laborHoursDone: number;
  stage: 'proposed' | 'funded' | 'building' | 'completed' | 'stalled';
  stallReason: string | null;
  startedDay: number;
  completedDay: number | null;
}

export type MachineKind =
  | 'water_mill'
  | 'grain_mill'
  | 'sawmill'
  | 'powered_pump'
  | 'steam_engine'
  | 'electric_motor'
  | 'electric_lamp'
  | 'forge_bellows'
  | 'fuel_refinery'
  | 'programmable_cnc'
  | 'robotic_arm'
  | 'delivery_drone'
  | 'automated_harvester'
  | 'computing_mainframe'
  | 'medical_clinic_unit';

export interface MachineUnit {
  id: string;
  clanId: string;
  kind: MachineKind;
  name: string;
  x: number;
  y: number;
  z: number;
  powerDemandKw: number;
  requiresElectricity: boolean;
  powered: boolean;
  operating: boolean;
  /** Emissive light state for electric_lamp — true ONLY when powered && !blackout */
  lit?: boolean;
  condition: number; // 0..100
  cyclesCompleted: number;
  builtDay: number;
}

export interface PowerGridLink {
  id: string;
  clanId: string;
  fromNodeId: string;
  toTargetId: string;
  conductorMaterial: MaterialId;
  lengthM: number;
  capacityKw: number;
  resistanceLossFrac: number; // 0.02..0.18
  switchClosed: boolean;
  currentLoadKw: number;
  overloaded: boolean;
  blackoutActive: boolean;
  builtDay: number;
}

export interface SerializedEnergyIndustryState {
  energyNodes: EnergyNodeInstance[];
  commNodes: CommNodeInstance[];
  civicProjects: CivicProject[];
  machines?: MachineUnit[];
  powerLinks?: PowerGridLink[];
  totalGeneratedKwh: number;
  totalConsumedKwh: number;
  totalTransmissionLossKwh?: number;
  blackoutEvents?: number;
  nextEnergySeq: number;
  nextCommSeq: number;
  nextProjectSeq: number;
  nextMachineSeq?: number;
  nextLinkSeq?: number;
}

export class EnergyAndIndustrySystem {
  public energyNodes: EnergyNodeInstance[] = [];
  public commNodes: CommNodeInstance[] = [];
  public civicProjects: CivicProject[] = [];
  public machines: MachineUnit[] = [];
  public powerLinks: PowerGridLink[] = [];
  public totalGeneratedKwh = 0;
  public totalConsumedKwh = 0;
  public totalTransmissionLossKwh = 0;
  public blackoutEvents = 0;
  public poweredClans = new Set<string>();
  public blackoutClans = new Set<string>();
  private nextEnergySeq = 1;
  private nextCommSeq = 1;
  private nextProjectSeq = 1;
  private nextMachineSeq = 1;
  private nextLinkSeq = 1;

  public constructEnergyNode(params: {
    clanId: string;
    kind: EnergyNodeKind;
    clanKnowledgeIds: Set<string>;
    availableMaterials: Map<MaterialId, number>;
    x: number;
    z: number;
    day: number;
    initialFuel?: number;
    orientationFactor?: number;
    shadingFactor?: number;
  }): { success: boolean; node: EnergyNodeInstance | null; reason: string } {
    const spec = ENERGY_NODE_CATALOG[params.kind];
    const missingKnow = spec.requiredKnowledgeIds.filter((k) => !params.clanKnowledgeIds.has(k));
    if (missingKnow.length > 0) {
      return { success: false, node: null, reason: `Missing knowledge: ${missingKnow.join(', ')}` };
    }
    for (const req of spec.requiredMaterials) {
      if ((params.availableMaterials.get(req.materialId) ?? 0) < req.quantity) {
        return { success: false, node: null, reason: `Insufficient materials for ${spec.name}.` };
      }
    }
    const node: EnergyNodeInstance = {
      id: `enode_${this.nextEnergySeq++}`,
      clanId: params.clanId,
      kind: params.kind,
      name: spec.name,
      x: Math.round(params.x),
      z: Math.round(params.z),
      condition: 100,
      storedKwh: 0,
      maxStorageKwh: spec.storageCapacityKwh,
      fuelBuffer: spec.fuelMaterialId ? Math.max(0, params.initialFuel ?? 0) : 0,
      currentOutputKw: 0,
      orientationFactor: params.kind === 'solar_array' ? Math.max(0.4, Math.min(1.0, params.orientationFactor ?? 0.92)) : undefined,
      shadingFactor: params.kind === 'solar_array' ? Math.max(0, Math.min(0.75, params.shadingFactor ?? 0.06)) : undefined,
      batteryCycles: params.kind === 'battery_bank' ? 0 : undefined,
      builtDay: params.day,
    };
    this.energyNodes.push(node);
    return { success: true, node, reason: `Constructed ${spec.name}.` };
  }

  public constructCommNode(params: {
    clanId: string;
    kind: CommNodeKind;
    clanKnowledgeIds: Set<string>;
    availableMaterials: Map<MaterialId, number>;
    day: number;
  }): { success: boolean; node: CommNodeInstance | null; reason: string } {
    const spec = COMM_NODE_CATALOG[params.kind];
    const missingKnow = spec.requiredKnowledgeIds.filter((k) => !params.clanKnowledgeIds.has(k));
    if (missingKnow.length > 0) {
      return { success: false, node: null, reason: `Missing knowledge: ${missingKnow.join(', ')}` };
    }
    for (const req of spec.requiredMaterials) {
      if ((params.availableMaterials.get(req.materialId) ?? 0) < req.quantity) {
        return { success: false, node: null, reason: `Insufficient materials for ${spec.name}.` };
      }
    }
    const node: CommNodeInstance = {
      id: `cnode_${this.nextCommSeq++}`,
      clanId: params.clanId,
      kind: params.kind,
      name: spec.name,
      condition: 100,
      powered: spec.requiredPowerKw <= 0,
      builtDay: params.day,
    };
    this.commNodes.push(node);
    return { success: true, node, reason: `Built ${spec.name}.` };
  }

  /**
   * Builds a functional MachineUnit (water mill, grain mill, sawmill, powered pump,
   * steam engine, electric motor, electric lamp, forge bellows, or fuel refinery).
   */
  public buildMachine(params: {
    clanId: string;
    kind: MachineKind;
    x: number;
    y?: number;
    z: number;
    day: number;
    name?: string;
  }): MachineUnit {
    const demandMap: Record<MachineKind, { kw: number; electric: boolean; label: string }> = {
      water_mill: { kw: 0, electric: false, label: 'Water-Driven Mill' },
      grain_mill: { kw: 1.5, electric: false, label: 'Rotary Grain Mill' },
      sawmill: { kw: 3.0, electric: false, label: 'Timber Sawmill' },
      powered_pump: { kw: 2.2, electric: true, label: 'Electric Water Pump' },
      steam_engine: { kw: 0, electric: false, label: 'Stationary Steam Engine' },
      electric_motor: { kw: 4.0, electric: true, label: 'Electric Workshop Motor' },
      electric_lamp: { kw: 0.4, electric: true, label: 'Electric Street Lamp' },
      forge_bellows: { kw: 1.2, electric: false, label: 'Mechanized Forge Bellows' },
      fuel_refinery: { kw: 5.0, electric: true, label: 'Fuel Cracking Refinery' },
      programmable_cnc: { kw: 6.5, electric: true, label: 'Programmable CNC Mill' },
      robotic_arm: { kw: 4.5, electric: true, label: 'Industrial Robotic Arm' },
      delivery_drone: { kw: 2.0, electric: true, label: 'Autonomous Delivery Drone' },
      automated_harvester: { kw: 5.5, electric: true, label: 'Automated Field Harvester' },
      computing_mainframe: { kw: 8.5, electric: true, label: 'Research Computing Mainframe' },
      medical_clinic_unit: { kw: 3.5, electric: true, label: 'Powered Diagnostic & Sterilization Unit' },
    };
    const spec = demandMap[params.kind];
    const unit: MachineUnit = {
      id: `mach_${this.nextMachineSeq++}`,
      clanId: params.clanId,
      kind: params.kind,
      name: params.name ?? spec.label,
      x: Math.round(params.x),
      y: Math.round(params.y ?? 18),
      z: Math.round(params.z),
      powerDemandKw: spec.kw,
      requiresElectricity: spec.electric,
      powered: spec.kw <= 0,
      operating: false,
      lit: params.kind === 'electric_lamp' ? false : undefined,
      condition: 100,
      cyclesCompleted: 0,
      builtDay: params.day,
    };
    this.machines.push(unit);
    return unit;
  }

  /**
   * Connects an energy generator node to a machine or settlement load via a physical wired PowerGridLink.
   * Resistance losses scale with conductor material (copper wire < steel < iron) and line length.
   */
  public connectPowerLink(params: {
    clanId: string;
    fromNodeId: string;
    toTargetId: string;
    conductorMaterial?: MaterialId;
    lengthM?: number;
    capacityKw?: number;
    day: number;
  }): PowerGridLink {
    const mat = params.conductorMaterial ?? MaterialId.COPPER_WIRE;
    const len = Math.max(5, Math.round(params.lengthM ?? 24));
    const baseLossPer100m =
      mat === MaterialId.COPPER_WIRE ? 0.04 : mat === MaterialId.STEEL_INGOT ? 0.11 : 0.14;
    const resistanceLossFrac = Number(Math.min(0.32, Math.max(0.015, (len / 100) * baseLossPer100m)).toFixed(3));
    const link: PowerGridLink = {
      id: `plink_${this.nextLinkSeq++}`,
      clanId: params.clanId,
      fromNodeId: params.fromNodeId,
      toTargetId: params.toTargetId,
      conductorMaterial: mat,
      lengthM: len,
      capacityKw: Math.max(1, params.capacityKw ?? (mat === MaterialId.COPPER_WIRE ? 45 : 22)),
      resistanceLossFrac,
      switchClosed: true,
      currentLoadKw: 0,
      overloaded: false,
      blackoutActive: false,
      builtDay: params.day,
    };
    this.powerLinks.push(link);
    return link;
  }

  public setPowerLinkSwitch(linkId: string, closed: boolean): boolean {
    const link = this.powerLinks.find((l) => l.id === linkId);
    if (!link) return false;
    link.switchClosed = closed;
    if (!closed) {
      link.currentLoadKw = 0;
      link.overloaded = false;
      link.blackoutActive = false;
    }
    return true;
  }

  /**
   * Executes conserved physical input -> output work for operating machines using a clan's stockpile.
   * E.g., grain_mill turns GRAIN -> COOKED_MEAL, sawmill turns WOOD -> TIMBER_PLANK,
   * fuel_refinery turns CRUDE_OIL -> REFINED_FUEL or COAL -> COKE.
   */
  public stepMachines(params: {
    clanInventories: Map<string, Inventory>;
    dtDays: number;
  }): { processedCycles: number } {
    let processedCycles = 0;
    if (params.dtDays <= 0) return { processedCycles };

    for (const m of this.machines) {
      if (m.condition < 20) {
        m.operating = false;
        if (m.kind === 'electric_lamp') m.lit = false;
        continue;
      }
      if (m.kind === 'electric_lamp') {
        m.lit = m.powered && !this.blackoutClans.has(m.clanId);
        m.operating = Boolean(m.lit);
        continue;
      }
      if (!m.powered) {
        m.operating = false;
        continue;
      }
      const inv = params.clanInventories.get(m.clanId);
      if (!inv) {
        m.operating = false;
        continue;
      }

      let didWork = false;
      if (m.kind === 'grain_mill' || m.kind === 'water_mill') {
        if (getItemCount(inv, MaterialId.GRAIN) >= 2) {
          removeItemFromInventory(inv, MaterialId.GRAIN, 2);
          addItemToInventory(inv, MaterialId.COOKED_MEAL, 2, 1.0);
          didWork = true;
        }
      } else if (m.kind === 'sawmill') {
        if (getItemCount(inv, MaterialId.WOOD) >= 2) {
          removeItemFromInventory(inv, MaterialId.WOOD, 2);
          addItemToInventory(inv, MaterialId.TIMBER_PLANK, 3, 1.0);
          didWork = true;
        }
      } else if (m.kind === 'fuel_refinery') {
        if (getItemCount(inv, MaterialId.CRUDE_OIL) >= 2) {
          removeItemFromInventory(inv, MaterialId.CRUDE_OIL, 2);
          addItemToInventory(inv, MaterialId.REFINED_FUEL, 2, 1.0);
          didWork = true;
        } else if (getItemCount(inv, MaterialId.COAL) >= 2) {
          removeItemFromInventory(inv, MaterialId.COAL, 2);
          addItemToInventory(inv, MaterialId.COKE, 2, 1.0);
          didWork = true;
        }
      } else if (m.kind === 'programmable_cnc' || m.kind === 'robotic_arm') {
        if (getItemCount(inv, MaterialId.STEEL_INGOT) >= 1) {
          removeItemFromInventory(inv, MaterialId.STEEL_INGOT, 1);
          addItemToInventory(inv, MaterialId.COMPOSITE_PANEL, 1, 1.0);
          didWork = true;
        } else {
          didWork = true; // standby precision tooling support
        }
      } else if (
        m.kind === 'forge_bellows' ||
        m.kind === 'electric_motor' ||
        m.kind === 'powered_pump' ||
        m.kind === 'steam_engine' ||
        m.kind === 'delivery_drone' ||
        m.kind === 'automated_harvester' ||
        m.kind === 'computing_mainframe' ||
        m.kind === 'medical_clinic_unit'
      ) {
        didWork = true;
      }

      m.operating = didWork;
      if (didWork) {
        m.cyclesCompleted += 1;
        processedCycles += 1;
        m.condition = Number(Math.max(15, m.condition - 0.03 * params.dtDays).toFixed(2));
      }
    }
    return { processedCycles };
  }

  /**
   * Steps physical energy generation, fuel consumption, hydroelectric dam coupling,
   * wired power-grid resistance losses & overload blackouts, battery storage,
   * and power-gated machines & communication nodes strictly conserving kWh.
   */
  public stepEnergy(params: {
    dtDays: number;
    sunlightFactor: number; // 0..1
    windFactor: number; // 0..1
    weatherFactor?: number; // 0.25..1.0 cloud/storm attenuation
    demandByClanKw?: Map<string, number>;
    hydroBonusKwByClan?: Map<string, number>;
    clanFuelInventories?: Map<string, Inventory>;
  }): { generatedKwh: number; consumedKwh: number; unmetDemandKwh: number; transmissionLossKwh: number } {
    const { dtDays, sunlightFactor, windFactor } = params;
    const weatherFactor = Math.max(0.2, Math.min(1.0, params.weatherFactor ?? 0.92));
    if (dtDays <= 0) return { generatedKwh: 0, consumedKwh: 0, unmetDemandKwh: 0, transmissionLossKwh: 0 };
    const dtHours = dtDays * 24;

    const generatedByClanKwh = new Map<string, number>();
    let stepGeneratedKwh = 0;
    let stepLossKwh = 0;

    // 1. Generate energy strictly from real generators & conserved fuel availability
    for (let i = 0; i < this.energyNodes.length; i++) {
      const node = this.energyNodes[i];
      const spec = ENERGY_NODE_CATALOG[node.kind];
      if (node.condition < 20 || spec.ratedOutputKw <= 0) {
        node.currentOutputKw = 0;
        continue;
      }

      // Auto-refuel thermal generators from clan stockpile using industrial fuel chain
      if (spec.fuelMaterialId && node.fuelBuffer < spec.fuelPerDayAtFullLoad * 2 && params.clanFuelInventories) {
        const inv = params.clanFuelInventories.get(node.clanId);
        if (inv) {
          const fuelCandidates = [
            MaterialId.COKE,
            MaterialId.REFINED_FUEL,
            MaterialId.NATURAL_GAS,
            MaterialId.COAL,
            MaterialId.CHARCOAL,
          ];
          for (const fmat of fuelCandidates) {
            if (getItemCount(inv, fmat) >= 1) {
              const pulled = removeItemFromInventory(inv, fmat, Math.min(3, getItemCount(inv, fmat)));
              const energyWeight =
                fmat === MaterialId.REFINED_FUEL || fmat === MaterialId.NATURAL_GAS
                  ? 1.5
                  : fmat === MaterialId.COKE
                  ? 1.3
                  : 1.0;
              node.fuelBuffer = Number((node.fuelBuffer + pulled * energyWeight).toFixed(3));
              break;
            }
          }
        }
      }

      let availFactor = Math.max(0.3, node.condition / 100);
      if (node.kind === 'solar_array') {
        const orient = Math.max(0.4, Math.min(1.0, node.orientationFactor ?? 0.92));
        const shade = Math.max(0, Math.min(0.75, node.shadingFactor ?? 0.06));
        availFactor *= Math.max(0, Math.min(1, sunlightFactor)) * orient * (1 - shade) * weatherFactor;
      } else if (node.kind === 'geothermal_plant') {
        // Geothermal provides steady 24/7 baseload independent of sunlight/weather
        availFactor *= 0.94;
      } else if (node.kind === 'windmill') {
        availFactor *= Math.max(0.15, Math.min(1, windFactor));
      } else if (spec.fuelMaterialId && spec.fuelPerDayAtFullLoad > 0) {
        const maxFuelNeeded = spec.fuelPerDayAtFullLoad * dtDays;
        if (node.fuelBuffer <= 0) {
          availFactor = 0;
        } else if (node.fuelBuffer < maxFuelNeeded) {
          availFactor *= node.fuelBuffer / maxFuelNeeded;
          node.fuelBuffer = 0;
        } else {
          node.fuelBuffer = Number((node.fuelBuffer - maxFuelNeeded).toFixed(3));
        }
      }

      const outputKw = Number((spec.ratedOutputKw * availFactor).toFixed(2));
      node.currentOutputKw = outputKw;
      const producedKwh = outputKw * dtHours;
      stepGeneratedKwh += producedKwh;
      generatedByClanKwh.set(node.clanId, (generatedByClanKwh.get(node.clanId) ?? 0) + producedKwh);

      // Gentle mechanical wear
      node.condition = Number(Math.max(15, node.condition - 0.04 * dtDays).toFixed(2));
    }

    // Add real hydroelectric output from operational dams in WaterEngineeringSystem
    if (params.hydroBonusKwByClan) {
      for (const [cid, hydroKw] of params.hydroBonusKwByClan.entries()) {
        if (hydroKw > 0) {
          const hydroKwh = hydroKw * dtHours;
          stepGeneratedKwh += hydroKwh;
          generatedByClanKwh.set(cid, (generatedByClanKwh.get(cid) ?? 0) + hydroKwh);
        }
      }
    }

    // 2. Compute clan power demand (external workshops + communication + machines)
    const demandByClanKw = new Map<string, number>();
    if (params.demandByClanKw) {
      for (const [cid, kw] of params.demandByClanKw.entries()) {
        if (kw > 0) demandByClanKw.set(cid, kw);
      }
    }
    for (const comm of this.commNodes) {
      const spec = COMM_NODE_CATALOG[comm.kind];
      if (spec.requiredPowerKw > 0 && comm.condition >= 25) {
        demandByClanKw.set(comm.clanId, (demandByClanKw.get(comm.clanId) ?? 0) + spec.requiredPowerKw);
      }
    }
    for (const m of this.machines) {
      if (m.powerDemandKw > 0 && m.condition >= 20) {
        demandByClanKw.set(m.clanId, (demandByClanKw.get(m.clanId) ?? 0) + m.powerDemandKw);
      }
    }

    // 3. Evaluate wired PowerGridLinks (switch state, resistive losses, overload blackout protection)
    const clanLinks = new Map<string, PowerGridLink[]>();
    for (const link of this.powerLinks) {
      let arr = clanLinks.get(link.clanId);
      if (!arr) {
        arr = [];
        clanLinks.set(link.clanId, arr);
      }
      arr.push(link);
    }

    // 4. Allocate generated kWh -> transmission loss -> demand -> battery storage
    let stepConsumedKwh = 0;
    let unmetDemandKwh = 0;
    this.poweredClans.clear();
    this.blackoutClans.clear();

    const allClanIds = new Set<string>([
      ...generatedByClanKwh.keys(),
      ...demandByClanKw.keys(),
      ...this.energyNodes.map((n) => n.clanId),
      ...this.commNodes.map((n) => n.clanId),
      ...this.machines.map((m) => m.clanId),
    ]);

    for (const clanId of allClanIds) {
      let availableKwh = generatedByClanKwh.get(clanId) ?? 0;
      const demandKw = demandByClanKw.get(clanId) ?? 0;
      // Civilization-wide efficiency upgrade: the same useful work now requires half the energy.
      // Keep generation, transmission losses, battery accounting and served-kWh conservation unchanged.
      const demandKwh = demandKw * dtHours * 0.5;

      // Apply wired transmission links if present for this clan
      const links = clanLinks.get(clanId) ?? [];
      let gridBlackout = false;
      if (links.length > 0) {
        const closedLinks = links.filter((l) => l.switchClosed);
        if (closedLinks.length === 0) {
          // All switches intentionally opened -> disconnected grid
          availableKwh = 0;
        } else {
          const totalLinkCapKw = closedLinks.reduce((s, l) => s + l.capacityKw, 0);
          const avgLoss = closedLinks.reduce((s, l) => s + l.resistanceLossFrac, 0) / closedLinks.length;
          const lossKwh = availableKwh * avgLoss;
          availableKwh = Math.max(0, availableKwh - lossKwh);
          stepLossKwh += lossKwh;

          for (const l of closedLinks) {
            l.currentLoadKw = Number((demandKw * (l.capacityKw / Math.max(1, totalLinkCapKw))).toFixed(2));
            l.overloaded = l.currentLoadKw > l.capacityKw;
            l.blackoutActive = l.overloaded;
            if (l.overloaded) gridBlackout = true;
          }
          if (gridBlackout) {
            // Circuit breaker tripped due to overload!
            this.blackoutEvents++;
            this.blackoutClans.add(clanId);
            availableKwh = 0;
          }
        }
      }

      const batteries = this.energyNodes.filter((n) => n.clanId === clanId && n.maxStorageKwh > 0 && n.condition >= 20);

      let servedKwh = gridBlackout ? 0 : Math.min(availableKwh, demandKwh);
      availableKwh -= servedKwh;
      let remainingDemand = demandKwh - servedKwh;

      // Discharge batteries if needed (when grid is not tripped by overload)
      if (!gridBlackout && remainingDemand > 0 && batteries.length > 0) {
        for (const bat of batteries) {
          if (remainingDemand <= 0) break;
          const dischargeEff = 0.94;
          const draw = Math.min(bat.storedKwh, remainingDemand / dischargeEff);
          const delivered = draw * dischargeEff;
          bat.storedKwh = Number((bat.storedKwh - draw).toFixed(3));
          bat.batteryCycles = Number(((bat.batteryCycles ?? 0) + draw / Math.max(1, bat.maxStorageKwh)).toFixed(3));
          bat.condition = Number(Math.max(20, bat.condition - (draw / Math.max(1, bat.maxStorageKwh)) * 0.12).toFixed(2));
          servedKwh += delivered;
          remainingDemand = Math.max(0, remainingDemand - delivered);
        }
      }

      // Store surplus into batteries (effective capacity degrades gently with condition)
      if (availableKwh > 0 && batteries.length > 0) {
        for (const bat of batteries) {
          if (availableKwh <= 0) break;
          const effectiveCap = bat.maxStorageKwh * Math.max(0.45, bat.condition / 100);
          const room = Math.max(0, effectiveCap - bat.storedKwh);
          const chargeInput = Math.min(room / 0.92, availableKwh);
          const stored = chargeInput * 0.92;
          bat.storedKwh = Number((bat.storedKwh + stored).toFixed(3));
          availableKwh -= chargeInput;
        }
      }

      stepConsumedKwh += servedKwh;
      unmetDemandKwh += remainingDemand;

      const fullyPowered = !gridBlackout && (demandKwh <= 0 ? (generatedByClanKwh.get(clanId) ?? 0) > 0 : remainingDemand <= 0.01);
      if (fullyPowered) this.poweredClans.add(clanId);

      // Update powered state on this clan's communication nodes
      for (const comm of this.commNodes) {
        if (comm.clanId !== clanId) continue;
        const spec = COMM_NODE_CATALOG[comm.kind];
        comm.powered = comm.condition >= 25 && (spec.requiredPowerKw <= 0 || fullyPowered);
      }

      // Update powered state on this clan's machines & electric lamps
      for (const m of this.machines) {
        if (m.clanId !== clanId) continue;
        // Check if an explicit link targets this machine and its switch is open
        const directLink = links.find((l) => l.toTargetId === m.id);
        const switchBlocked = directLink ? !directLink.switchClosed || directLink.blackoutActive : false;
        m.powered =
          m.condition >= 20 &&
          !switchBlocked &&
          (m.powerDemandKw <= 0 || (fullyPowered && !gridBlackout));
        if (m.kind === 'electric_lamp') {
          m.lit = m.powered;
        }
      }
    }

    this.totalGeneratedKwh = Number((this.totalGeneratedKwh + stepGeneratedKwh).toFixed(2));
    this.totalConsumedKwh = Number((this.totalConsumedKwh + stepConsumedKwh).toFixed(2));
    this.totalTransmissionLossKwh = Number((this.totalTransmissionLossKwh + stepLossKwh).toFixed(2));

    return {
      generatedKwh: Number(stepGeneratedKwh.toFixed(2)),
      consumedKwh: Number(stepConsumedKwh.toFixed(2)),
      unmetDemandKwh: Number(unmetDemandKwh.toFixed(2)),
      transmissionLossKwh: Number(stepLossKwh.toFixed(2)),
    };
  }

  /**
   * Returns the active knowledge transmission multiplier for a clan based ONLY on built,
   * intact, and powered communication infrastructure.
   */
  public getClanKnowledgeSpreadMultiplier(clanId: string): number {
    let best = 1.0;
    for (const node of this.commNodes) {
      if (node.clanId !== clanId || !node.powered || node.condition < 25) continue;
      const mult = COMM_NODE_CATALOG[node.kind].knowledgeSpreadMultiplier;
      if (mult > best) best = mult;
    }
    return best;
  }

  /**
   * Proposes a multi-stage financed public/civic project.
   */
  public proposeCivicProject(params: {
    clanId: string;
    name: string;
    kind: CivicProjectKind;
    x: number;
    z: number;
    budgetMarks: number;
    requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
    laborHoursRequired: number;
    day: number;
  }): CivicProject {
    const project: CivicProject = {
      id: `cproj_${this.nextProjectSeq++}`,
      clanId: params.clanId,
      name: params.name,
      kind: params.kind,
      x: Math.round(params.x),
      z: Math.round(params.z),
      budgetMarks: Math.max(10, Math.round(params.budgetMarks)),
      fundedMarks: 0,
      requiredMaterials: params.requiredMaterials.map((m) => ({ ...m })),
      deliveredMaterials: {},
      laborHoursRequired: Math.max(4, params.laborHoursRequired),
      laborHoursDone: 0,
      stage: 'proposed',
      stallReason: 'Awaiting public funding allocation.',
      startedDay: params.day,
      completedDay: null,
    };
    this.civicProjects.push(project);
    return project;
  }

  /**
   * Contributes financing, real materials, or labor hours to advance a civic project through its stages.
   */
  public contributeToCivicProject(params: {
    projectId: string;
    marks?: number;
    materialDelivery?: { materialId: MaterialId; quantity: number };
    laborHours?: number;
    day: number;
  }): { updated: boolean; completedNow: boolean; stage: CivicProject['stage']; reason: string } {
    const proj = this.civicProjects.find((p) => p.id === params.projectId);
    if (!proj) return { updated: false, completedNow: false, stage: 'stalled', reason: 'Project not found.' };
    if (proj.stage === 'completed') {
      return { updated: false, completedNow: false, stage: 'completed', reason: 'Project already completed.' };
    }

    if (params.marks && params.marks > 0) {
      proj.fundedMarks = Number(Math.min(proj.budgetMarks, proj.fundedMarks + params.marks).toFixed(2));
    }
    if (params.materialDelivery && params.materialDelivery.quantity > 0) {
      const mid = params.materialDelivery.materialId;
      proj.deliveredMaterials[mid] = (proj.deliveredMaterials[mid] ?? 0) + params.materialDelivery.quantity;
    }

    const fundingComplete = proj.fundedMarks >= proj.budgetMarks;
    const materialsComplete = proj.requiredMaterials.every(
      (req) => (proj.deliveredMaterials[req.materialId] ?? 0) >= req.quantity
    );

    if (params.laborHours && params.laborHours > 0) {
      if (fundingComplete && materialsComplete) {
        proj.laborHoursDone = Number(
          Math.min(proj.laborHoursRequired, proj.laborHoursDone + params.laborHours).toFixed(2)
        );
      }
    }

    if (!fundingComplete) {
      proj.stage = 'proposed';
      proj.stallReason = `Funding incomplete (${proj.fundedMarks}/${proj.budgetMarks} ◈).`;
      return { updated: true, completedNow: false, stage: proj.stage, reason: proj.stallReason };
    }
    if (!materialsComplete) {
      proj.stage = 'funded';
      proj.stallReason = 'Funded; awaiting physical material deliveries.';
      return { updated: true, completedNow: false, stage: proj.stage, reason: proj.stallReason };
    }
    if (proj.laborHoursDone < proj.laborHoursRequired) {
      proj.stage = 'building';
      proj.stallReason = null;
      return {
        updated: true,
        completedNow: false,
        stage: proj.stage,
        reason: `Under construction (${proj.laborHoursDone}/${proj.laborHoursRequired} hrs).`,
      };
    }

    proj.stage = 'completed';
    proj.stallReason = null;
    proj.completedDay = params.day;
    return { updated: true, completedNow: true, stage: 'completed', reason: `${proj.name} completed!` };
  }

  public getSummary() {
    let totalOutputKw = 0;
    let totalStoredKwh = 0;
    let maxStorageKwh = 0;
    for (const n of this.energyNodes) {
      totalOutputKw += n.currentOutputKw;
      totalStoredKwh += n.storedKwh;
      maxStorageKwh += n.maxStorageKwh;
    }
    return {
      energyNodeCount: this.energyNodes.length,
      totalOutputKw: Number(totalOutputKw.toFixed(1)),
      totalStoredKwh: Number(totalStoredKwh.toFixed(1)),
      maxStorageKwh: Number(maxStorageKwh.toFixed(1)),
      totalGeneratedKwh: this.totalGeneratedKwh,
      totalConsumedKwh: this.totalConsumedKwh,
      totalTransmissionLossKwh: this.totalTransmissionLossKwh,
      machineCount: this.machines.length,
      operatingMachineCount: this.machines.filter((m) => m.operating).length,
      litLampsCount: this.machines.filter((m) => m.kind === 'electric_lamp' && m.lit).length,
      powerLinkCount: this.powerLinks.length,
      blackoutEvents: this.blackoutEvents,
      commNodeCount: this.commNodes.length,
      poweredCommCount: this.commNodes.filter((c) => c.powered).length,
      activeProjects: this.civicProjects.filter((p) => p.stage !== 'completed').length,
      completedProjects: this.civicProjects.filter((p) => p.stage === 'completed').length,
    };
  }

  public exportState(): SerializedEnergyIndustryState {
    return {
      energyNodes: JSON.parse(JSON.stringify(this.energyNodes)),
      commNodes: JSON.parse(JSON.stringify(this.commNodes)),
      civicProjects: JSON.parse(JSON.stringify(this.civicProjects)),
      machines: JSON.parse(JSON.stringify(this.machines)),
      powerLinks: JSON.parse(JSON.stringify(this.powerLinks)),
      totalGeneratedKwh: this.totalGeneratedKwh,
      totalConsumedKwh: this.totalConsumedKwh,
      totalTransmissionLossKwh: this.totalTransmissionLossKwh,
      blackoutEvents: this.blackoutEvents,
      nextEnergySeq: this.nextEnergySeq,
      nextCommSeq: this.nextCommSeq,
      nextProjectSeq: this.nextProjectSeq,
      nextMachineSeq: this.nextMachineSeq,
      nextLinkSeq: this.nextLinkSeq,
    };
  }

  public importState(data: SerializedEnergyIndustryState | null | undefined): void {
    this.poweredClans.clear();
    this.blackoutClans.clear();
    if (!data) {
      this.energyNodes = [];
      this.commNodes = [];
      this.civicProjects = [];
      this.machines = [];
      this.powerLinks = [];
      this.totalGeneratedKwh = 0;
      this.totalConsumedKwh = 0;
      this.totalTransmissionLossKwh = 0;
      this.blackoutEvents = 0;
      this.nextEnergySeq = 1;
      this.nextCommSeq = 1;
      this.nextProjectSeq = 1;
      this.nextMachineSeq = 1;
      this.nextLinkSeq = 1;
      return;
    }
    this.energyNodes = JSON.parse(JSON.stringify(data.energyNodes ?? []));
    this.commNodes = JSON.parse(JSON.stringify(data.commNodes ?? []));
    this.civicProjects = JSON.parse(JSON.stringify(data.civicProjects ?? []));
    this.machines = JSON.parse(JSON.stringify(data.machines ?? []));
    this.powerLinks = JSON.parse(JSON.stringify(data.powerLinks ?? []));
    this.totalGeneratedKwh = Number(data.totalGeneratedKwh ?? 0);
    this.totalConsumedKwh = Number(data.totalConsumedKwh ?? 0);
    this.totalTransmissionLossKwh = Number(data.totalTransmissionLossKwh ?? 0);
    this.blackoutEvents = Number(data.blackoutEvents ?? 0);
    this.nextEnergySeq = Number(data.nextEnergySeq ?? this.energyNodes.length + 1);
    this.nextCommSeq = Number(data.nextCommSeq ?? this.commNodes.length + 1);
    this.nextProjectSeq = Number(data.nextProjectSeq ?? this.civicProjects.length + 1);
    this.nextMachineSeq = Number(data.nextMachineSeq ?? this.machines.length + 1);
    this.nextLinkSeq = Number(data.nextLinkSeq ?? this.powerLinks.length + 1);
  }
}
