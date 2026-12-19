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

export type EnergyNodeKind =
  | 'muscle_mill'
  | 'water_wheel'
  | 'windmill'
  | 'steam_boiler'
  | 'coal_generator'
  | 'hydro_turbine'
  | 'solar_array'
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

export interface SerializedEnergyIndustryState {
  energyNodes: EnergyNodeInstance[];
  commNodes: CommNodeInstance[];
  civicProjects: CivicProject[];
  totalGeneratedKwh: number;
  totalConsumedKwh: number;
  nextEnergySeq: number;
  nextCommSeq: number;
  nextProjectSeq: number;
}

export class EnergyAndIndustrySystem {
  public energyNodes: EnergyNodeInstance[] = [];
  public commNodes: CommNodeInstance[] = [];
  public civicProjects: CivicProject[] = [];
  public totalGeneratedKwh = 0;
  public totalConsumedKwh = 0;
  private nextEnergySeq = 1;
  private nextCommSeq = 1;
  private nextProjectSeq = 1;

  public constructEnergyNode(params: {
    clanId: string;
    kind: EnergyNodeKind;
    clanKnowledgeIds: Set<string>;
    availableMaterials: Map<MaterialId, number>;
    x: number;
    z: number;
    day: number;
    initialFuel?: number;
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
   * Steps physical energy generation, fuel consumption, battery storage, and power-gated
   * communication nodes strictly conserving kWh (generated >= consumed + net stored).
   */
  public stepEnergy(params: {
    dtDays: number;
    sunlightFactor: number; // 0..1
    windFactor: number; // 0..1
    demandByClanKw?: Map<string, number>;
  }): { generatedKwh: number; consumedKwh: number; unmetDemandKwh: number } {
    const { dtDays, sunlightFactor, windFactor } = params;
    if (dtDays <= 0) return { generatedKwh: 0, consumedKwh: 0, unmetDemandKwh: 0 };
    const dtHours = dtDays * 24;

    const generatedByClanKwh = new Map<string, number>();
    let stepGeneratedKwh = 0;

    // 1. Generate energy strictly from real generators & fuel availability
    for (let i = 0; i < this.energyNodes.length; i++) {
      const node = this.energyNodes[i];
      const spec = ENERGY_NODE_CATALOG[node.kind];
      if (node.condition < 20 || spec.ratedOutputKw <= 0) {
        node.currentOutputKw = 0;
        continue;
      }

      let availFactor = Math.max(0.3, node.condition / 100);
      if (node.kind === 'solar_array') {
        availFactor *= Math.max(0, Math.min(1, sunlightFactor));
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

    // 2. Compute clan power demand (external workshops + communication infrastructure)
    const demandByClanKwh = new Map<string, number>();
    if (params.demandByClanKw) {
      for (const [cid, kw] of params.demandByClanKw.entries()) {
        if (kw > 0) demandByClanKwh.set(cid, kw * dtHours);
      }
    }
    for (const comm of this.commNodes) {
      const spec = COMM_NODE_CATALOG[comm.kind];
      if (spec.requiredPowerKw > 0 && comm.condition >= 25) {
        demandByClanKwh.set(comm.clanId, (demandByClanKwh.get(comm.clanId) ?? 0) + spec.requiredPowerKw * dtHours);
      }
    }

    // 3. Allocate generated kWh -> demand -> battery storage (or discharge battery if deficit)
    let stepConsumedKwh = 0;
    let unmetDemandKwh = 0;

    const allClanIds = new Set<string>([
      ...generatedByClanKwh.keys(),
      ...demandByClanKwh.keys(),
      ...this.energyNodes.map((n) => n.clanId),
      ...this.commNodes.map((n) => n.clanId),
    ]);

    for (const clanId of allClanIds) {
      let availableKwh = generatedByClanKwh.get(clanId) ?? 0;
      const demandKwh = demandByClanKwh.get(clanId) ?? 0;
      const batteries = this.energyNodes.filter((n) => n.clanId === clanId && n.maxStorageKwh > 0 && n.condition >= 20);

      let servedKwh = Math.min(availableKwh, demandKwh);
      availableKwh -= servedKwh;
      let remainingDemand = demandKwh - servedKwh;

      // Discharge batteries if needed
      if (remainingDemand > 0 && batteries.length > 0) {
        for (const bat of batteries) {
          if (remainingDemand <= 0) break;
          const draw = Math.min(bat.storedKwh, remainingDemand);
          bat.storedKwh = Number((bat.storedKwh - draw).toFixed(3));
          servedKwh += draw;
          remainingDemand -= draw;
        }
      }

      // Store surplus into batteries
      if (availableKwh > 0 && batteries.length > 0) {
        for (const bat of batteries) {
          if (availableKwh <= 0) break;
          const room = Math.max(0, bat.maxStorageKwh - bat.storedKwh);
          const charge = Math.min(room, availableKwh);
          bat.storedKwh = Number((bat.storedKwh + charge).toFixed(3));
          availableKwh -= charge;
        }
      }

      stepConsumedKwh += servedKwh;
      unmetDemandKwh += remainingDemand;

      // Update powered state on this clan's communication nodes
      const fullyPowered = demandKwh <= 0 || remainingDemand <= 0.01;
      for (const comm of this.commNodes) {
        if (comm.clanId !== clanId) continue;
        const spec = COMM_NODE_CATALOG[comm.kind];
        comm.powered = comm.condition >= 25 && (spec.requiredPowerKw <= 0 || fullyPowered);
      }
    }

    this.totalGeneratedKwh = Number((this.totalGeneratedKwh + stepGeneratedKwh).toFixed(2));
    this.totalConsumedKwh = Number((this.totalConsumedKwh + stepConsumedKwh).toFixed(2));

    return {
      generatedKwh: Number(stepGeneratedKwh.toFixed(2)),
      consumedKwh: Number(stepConsumedKwh.toFixed(2)),
      unmetDemandKwh: Number(unmetDemandKwh.toFixed(2)),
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
      totalGeneratedKwh: this.totalGeneratedKwh,
      totalConsumedKwh: this.totalConsumedKwh,
      nextEnergySeq: this.nextEnergySeq,
      nextCommSeq: this.nextCommSeq,
      nextProjectSeq: this.nextProjectSeq,
    };
  }

  public importState(data: SerializedEnergyIndustryState | null | undefined): void {
    if (!data) {
      this.energyNodes = [];
      this.commNodes = [];
      this.civicProjects = [];
      this.totalGeneratedKwh = 0;
      this.totalConsumedKwh = 0;
      this.nextEnergySeq = 1;
      this.nextCommSeq = 1;
      this.nextProjectSeq = 1;
      return;
    }
    this.energyNodes = JSON.parse(JSON.stringify(data.energyNodes ?? []));
    this.commNodes = JSON.parse(JSON.stringify(data.commNodes ?? []));
    this.civicProjects = JSON.parse(JSON.stringify(data.civicProjects ?? []));
    this.totalGeneratedKwh = Number(data.totalGeneratedKwh ?? 0);
    this.totalConsumedKwh = Number(data.totalConsumedKwh ?? 0);
    this.nextEnergySeq = Number(data.nextEnergySeq ?? this.energyNodes.length + 1);
    this.nextCommSeq = Number(data.nextCommSeq ?? this.commNodes.length + 1);
    this.nextProjectSeq = Number(data.nextProjectSeq ?? this.civicProjects.length + 1);
  }
}
