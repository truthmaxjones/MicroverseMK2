/**
 * Modular Construction, Physical Component Compatibility (1x-5x Size Aware),
 * Light Deterioration & Repair, Conserved Dismantling, and Clan-Learned Blueprints.
 *
 * Works alongside HousingSystem (`Property`) without duplicating real estate ownership:
 * each Property can hold modular physical components (foundations, walls, doors, stairs,
 * windows, roof trusses, furniture, scaffolding) whose structural durability, clearance,
 * maintenance, and salvage follow real material engineering properties.
 */

import {
  MaterialId,
  MaterialQualityTier,
  getMaterialEngineeringProperties,
} from './materials';
import {
  PhysicalCompatibilityResult,
  evaluateSizePhysicalCompatibility,
} from './biologicalDevelopment';

export type ModularComponentKind =
  | 'foundation'
  | 'floor_joist'
  | 'wall_section'
  | 'beam_column'
  | 'roof_truss'
  | 'door_hinged'
  | 'staircase'
  | 'ladder_ramp'
  | 'window_glazed'
  | 'furniture_bed'
  | 'furniture_table'
  | 'storage_chest'
  | 'scaffolding'
  | 'ladder'
  | 'hoist_rig'
  | 'crane_derrick'
  | 'elevator_shaft'
  | 'bridge_deck'
  | 'bridge_pier';

export interface ModularComponent {
  id: string;
  propertyId: string;
  clanId: string | null;
  kind: ModularComponentKind;
  materialId: MaterialId;
  quality: MaterialQualityTier;
  widthM: number;
  heightM: number;
  lengthM: number;
  /** World-space component center in meters; required for safe automatic joint inference. */
  positionM?: { x: number; y: number; z: number };
  loadBearing: boolean;
  doorwayOpen?: boolean;
  lockedByHouseholdId?: string | null;
  /** Physical condition 0..100 (light wear over time; repairable) */
  condition: number;
  maxDurability: number;
  /** Units of primary material actually invested when constructed (for conserved salvage) */
  investedMaterialQty: number;
  builtDay: number;
  lastMaintainedDay: number;
  /** Vertical story level (0 = ground/foundation, 1 = ground story, 2+ = upper stories) */
  storyLevel?: number;
  /** Architectural style tag derived from clan craft culture or post-contact hybridization */
  architecturalStyle?: string;
  /** Rated safe load limit in kg for hoists, cranes, scaffolding, and elevators */
  loadLimitKg?: number;
  /** Whether inhabitants can safely climb this access component */
  climbable?: boolean;
  /** Whether anchored with safety harness/tie-off */
  safetyAnchored?: boolean;
  /** Whether active electrical/mechanical power is required for lift operation */
  requiresPower?: boolean;
  /** Deterministic procedural PBR surface finish tag */
  surfaceFinish?: string;
}

export type StructuralJointKind = 'friction_fit' | 'rope_lashing' | 'wooden_peg' | 'nail' | 'metal_bracket' | 'bolt' | 'mortar' | 'weld';

export interface ModularConnection {
  id: string;
  propertyId: string;
  componentAId: string;
  componentBId: string;
  jointKind: StructuralJointKind;
  connectionMaterialId: MaterialId;
  quality: MaterialQualityTier;
  quantity: number;
  condition: number;
  ratedCapacityKg: number;
  builtDay: number;
}

export interface StructuralValidationResult {
  valid: boolean;
  reason: string;
  missingSupportKinds: ModularComponentKind[];
}

export interface HouseholdUpgradeRecommendation {
  propertyId: string;
  neededKind: ModularComponentKind;
  recommendedMaterial: MaterialId;
  reason: string;
  priority: number; // 0..1
}

export interface BlueprintComponentSpec {
  kind: ModularComponentKind;
  materialId: MaterialId;
  quantity: number;
  widthM: number;
  heightM: number;
}

export interface LearnedBlueprint {
  id: string;
  name: string;
  originClanId: string;
  knownByClanIds: string[];
  /** Clan IDs whose architectural traditions merged into this hybridized blueprint */
  hybridizedFromClanIds?: string[];
  authorAgentId: string | null;
  category: 'housing' | 'civic' | 'workshop' | 'storage' | 'landmark';
  culturalStyle: string;
  /** Intended occupant size scale (1.0 standard; 2.0..5.0 adapted for larger biological stages) */
  targetSizeScale: number;
  components: BlueprintComponentSpec[];
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  laborHoursRequired: number;
  requiredKnowledgeIds: string[];
  revision: number;
  timesBuilt: number;
  /** Efficiency gain from clan experience (1.0..1.35 speed/durability gain; never eliminates material costs) */
  craftsmanshipBonus: number;
  learnedDay: number;
  lastImprovedDay: number;
}

export interface DismantleResult {
  success: boolean;
  componentId: string;
  recoveredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  reason: string;
}

export interface SerializedModularConstructionState {
  components: ModularComponent[];
  /** Optional for backward compatibility with saves created before explicit joints. */
  connections?: ModularConnection[];
  blueprints: LearnedBlueprint[];
  nextComponentSeq: number;
  nextBlueprintSeq: number;
  totalRepairs: number;
  totalDismantles: number;
}

const DEFAULT_COMPONENT_MATERIALS: Record<ModularComponentKind, { units: number; loadBearing: boolean; w: number; h: number; l: number }> = {
  foundation: { units: 4, loadBearing: true, w: 3.0, h: 0.6, l: 3.0 },
  floor_joist: { units: 2, loadBearing: true, w: 2.5, h: 0.3, l: 2.5 },
  wall_section: { units: 3, loadBearing: true, w: 2.4, h: 2.4, l: 0.35 },
  beam_column: { units: 2, loadBearing: true, w: 0.35, h: 2.8, l: 0.35 },
  roof_truss: { units: 3, loadBearing: true, w: 3.0, h: 1.2, l: 3.0 },
  door_hinged: { units: 2, loadBearing: false, w: 1.05, h: 2.15, l: 0.15 },
  staircase: { units: 3, loadBearing: true, w: 1.2, h: 2.4, l: 2.6 },
  ladder_ramp: { units: 2, loadBearing: false, w: 0.9, h: 2.6, l: 0.4 },
  window_glazed: { units: 1, loadBearing: false, w: 1.0, h: 1.1, l: 0.15 },
  furniture_bed: { units: 2, loadBearing: false, w: 1.1, h: 0.65, l: 2.05 },
  furniture_table: { units: 2, loadBearing: false, w: 1.2, h: 0.85, l: 1.6 },
  storage_chest: { units: 2, loadBearing: false, w: 1.0, h: 0.8, l: 0.8 },
  scaffolding: { units: 2, loadBearing: false, w: 1.4, h: 2.5, l: 1.4 },
  ladder: { units: 1, loadBearing: false, w: 0.6, h: 3.2, l: 0.25 },
  hoist_rig: { units: 3, loadBearing: true, w: 1.4, h: 4.0, l: 1.4 },
  crane_derrick: { units: 6, loadBearing: true, w: 2.4, h: 9.5, l: 2.4 },
  elevator_shaft: { units: 6, loadBearing: true, w: 2.0, h: 6.0, l: 2.0 },
  bridge_deck: { units: 4, loadBearing: true, w: 4.0, h: 0.35, l: 1.5 },
  bridge_pier: { units: 5, loadBearing: true, w: 1.0, h: 2.5, l: 1.0 },
};

const COMPONENT_ACCESS_SPECS: Partial<
  Record<
    ModularComponentKind,
    { loadLimitKg: number; climbable: boolean; safetyAnchored: boolean; requiresPower: boolean }
  >
> = {
  scaffolding: { loadLimitKg: 420, climbable: true, safetyAnchored: true, requiresPower: false },
  ladder: { loadLimitKg: 180, climbable: true, safetyAnchored: true, requiresPower: false },
  ladder_ramp: { loadLimitKg: 240, climbable: true, safetyAnchored: true, requiresPower: false },
  staircase: { loadLimitKg: 650, climbable: true, safetyAnchored: true, requiresPower: false },
  hoist_rig: { loadLimitKg: 850, climbable: false, safetyAnchored: true, requiresPower: false },
  crane_derrick: { loadLimitKg: 4800, climbable: true, safetyAnchored: true, requiresPower: true },
  elevator_shaft: { loadLimitKg: 2200, climbable: false, safetyAnchored: true, requiresPower: true },
  bridge_deck: { loadLimitKg: 420, climbable: false, safetyAnchored: true, requiresPower: false },
  bridge_pier: { loadLimitKg: 900, climbable: false, safetyAnchored: true, requiresPower: false },
};

export class ModularConstructionSystem {
  public components: ModularComponent[] = [];
  public connections: ModularConnection[] = [];
  public blueprints: LearnedBlueprint[] = [];
  private nextComponentSeq = 1;
  private nextConnectionSeq = 1;
  private nextBlueprintSeq = 1;
  public totalRepairs = 0;
  public totalDismantles = 0;

  public addComponent(params: {
    propertyId: string;
    clanId: string | null;
    kind: ModularComponentKind;
    materialId: MaterialId;
    quality?: MaterialQualityTier;
    day: number;
    widthM?: number;
    heightM?: number;
    lengthM?: number;
    positionM?: { x: number; y: number; z: number };
    investedMaterialQty?: number;
    lockedByHouseholdId?: string | null;
    storyLevel?: number;
    architecturalStyle?: string;
    surfaceFinish?: string;
    safetyAnchored?: boolean;
    enforceStructuralSupport?: boolean;
  }): ModularComponent {
    if (params.enforceStructuralSupport) {
      const check = this.validateComponentPlacement(params.propertyId, params.kind, params.storyLevel ?? 1);
      if (!check.valid) {
        throw new Error(`Structural placement rejected: ${check.reason}`);
      }
    }
    const defaults = DEFAULT_COMPONENT_MATERIALS[params.kind];
    const accessSpec = COMPONENT_ACCESS_SPECS[params.kind];
    const quality = params.quality ?? 'ordinary';
    const eng = getMaterialEngineeringProperties(params.materialId, quality);

    const comp: ModularComponent = {
      id: `mcomp_${this.nextComponentSeq++}`,
      propertyId: params.propertyId,
      clanId: params.clanId,
      kind: params.kind,
      materialId: params.materialId,
      quality,
      widthM: Number((params.widthM ?? defaults.w).toFixed(2)),
      heightM: Number((params.heightM ?? defaults.h).toFixed(2)),
      lengthM: Number((params.lengthM ?? defaults.l).toFixed(2)),
      positionM: params.positionM ? { ...params.positionM } : undefined,
      loadBearing: defaults.loadBearing,
      doorwayOpen: params.kind === 'door_hinged' ? true : undefined,
      lockedByHouseholdId: params.kind === 'door_hinged' ? (params.lockedByHouseholdId ?? null) : undefined,
      condition: 100,
      maxDurability: eng.durability,
      investedMaterialQty: Math.max(1, Math.round(params.investedMaterialQty ?? defaults.units)),
      builtDay: params.day,
      lastMaintainedDay: params.day,
      storyLevel: params.storyLevel ?? (params.kind === 'foundation' ? 0 : 1),
      architecturalStyle: params.architecturalStyle,
      loadLimitKg: accessSpec ? Math.round(accessSpec.loadLimitKg * (eng.durability / 75)) : undefined,
      climbable: accessSpec?.climbable,
      safetyAnchored: params.safetyAnchored ?? accessSpec?.safetyAnchored,
      requiresPower: accessSpec?.requiresPower,
      surfaceFinish: params.surfaceFinish,
    };

    this.components.push(comp);
    if (comp.positionM) this.autoConnectAdjacentComponents(comp, params.day);
    return comp;
  }

  /**
   * Automatically fastens only components with explicit world-space placement and
   * a real face contact/overlap. Components without coordinates are never guessed.
   */
  private autoConnectAdjacentComponents(component: ModularComponent, day: number): void {
    const pos = component.positionM;
    if (!pos) return;
    const isTimber = (id: MaterialId) => [MaterialId.WOOD, MaterialId.TIMBER_PLANK, MaterialId.TIMBER_STAIR, MaterialId.TIMBER_BRIDGE].includes(id);
    const isMetal = (id: MaterialId) => [MaterialId.IRON_INGOT, MaterialId.STEEL_INGOT, MaterialId.BRONZE_INGOT, MaterialId.COPPER_WIRE, MaterialId.ALIEN_ALLOY].includes(id as any);
    for (const other of this.components) {
      if (other.id === component.id || other.propertyId !== component.propertyId || !other.positionM) continue;
      if (!(component.loadBearing || other.loadBearing)) continue;
      const a = pos;
      const b = other.positionM;
      if (!b) continue;
      const overlapX = (component.widthM + other.widthM) / 2 - Math.abs(a.x - b.x);
      const overlapY = (component.heightM + other.heightM) / 2 - Math.abs(a.y - b.y);
      const overlapZ = (component.lengthM + other.lengthM) / 2 - Math.abs(a.z - b.z);
      const overlaps = [overlapX, overlapY, overlapZ];
      const touching = overlaps.every((v) => v >= -0.06) && overlaps.some((v) => Math.abs(v) <= 0.06)
        && overlaps.filter((v) => v > 0.12).length >= 2;
      if (!touching) continue;
      const timberPair = isTimber(component.materialId) && isTimber(other.materialId);
      const metalPair = isMetal(component.materialId) || isMetal(other.materialId);
      const jointKind: StructuralJointKind = metalPair ? 'bolt' : timberPair ? 'wooden_peg' : 'friction_fit';
      const connectionMaterialId = metalPair
        ? (isMetal(component.materialId) ? component.materialId : other.materialId)
        : timberPair ? MaterialId.WOOD : MaterialId.RAW_STONE;
      this.connectComponents({
        componentAId: other.id,
        componentBId: component.id,
        jointKind,
        connectionMaterialId,
        quantity: Math.max(1, Math.ceil((component.loadBearing && other.loadBearing ? 500 : 250) / 250)),
        day,
      });
    }
  }

  /**
   * Validates physical structural support & attachment before placing a modular component.
   * Rejects floating roofs, upper-story walls without lower load-bearing support, or doors/windows without walls.
   */
  /**
   * A joint is explicit: proximity alone never makes two components load-bearing.
   * Capacity is derived from fastening material strength, joint method and quantity.
   */
  public connectComponents(params: {
    componentAId: string; componentBId: string; jointKind: StructuralJointKind;
    connectionMaterialId: MaterialId; quantity: number; day: number;
    quality?: MaterialQualityTier;
  }): ModularConnection | null {
    const a = this.components.find((c) => c.id === params.componentAId);
    const b = this.components.find((c) => c.id === params.componentBId);
    if (!a || !b || a.id === b.id || a.propertyId !== b.propertyId) return null;
    const existing = this.connections.find((c) =>
      (c.componentAId === a.id && c.componentBId === b.id) ||
      (c.componentAId === b.id && c.componentBId === a.id)
    );
    if (existing) return existing;
    const quantity = Math.max(1, Math.round(params.quantity));
    const quality = params.quality ?? 'ordinary';
    const material = getMaterialEngineeringProperties(params.connectionMaterialId, quality);
    const factors: Record<StructuralJointKind, number> = {
      friction_fit: 0.15, rope_lashing: 0.35, wooden_peg: 0.55, nail: 0.7,
      metal_bracket: 0.95, bolt: 1.2, mortar: 0.65, weld: 1.5,
    };
    const ratedCapacityKg = Math.max(1, Math.round(
      material.strength * 1000 * quantity * 0.0002 * factors[params.jointKind] * material.qualityMultiplier
    ));
    const connection: ModularConnection = {
      id: `mjoint_${this.nextConnectionSeq++}`, propertyId: a.propertyId,
      componentAId: a.id, componentBId: b.id, jointKind: params.jointKind,
      connectionMaterialId: params.connectionMaterialId, quality, quantity,
      condition: 100, ratedCapacityKg, builtDay: params.day,
    };
    this.connections.push(connection);
    return connection;
  }

  public evaluateConnectionIntegrity(connectionId: string, appliedLoadKg: number): {
    valid: boolean; capacityKg: number; appliedLoadKg: number; reason: string;
  } {
    const joint = this.connections.find((c) => c.id === connectionId);
    if (!joint) return { valid: false, capacityKg: 0, appliedLoadKg, reason: 'Structural joint not found.' };
    const endpointsExist = this.components.some((c) => c.id === joint.componentAId) &&
      this.components.some((c) => c.id === joint.componentBId);
    const capacityKg = Math.max(0, Math.round(joint.ratedCapacityKg * joint.condition / 100));
    const valid = endpointsExist && joint.condition > 0 && appliedLoadKg >= 0 && appliedLoadKg <= capacityKg;
    return {
      valid, capacityKg, appliedLoadKg,
      reason: !endpointsExist ? 'Joint endpoint is missing; the connection is no longer load-bearing.'
        : joint.condition <= 0 ? 'Joint has failed completely.'
        : appliedLoadKg > capacityKg ? `Applied load exceeds joint capacity (${Math.round(appliedLoadKg)}kg > ${capacityKg}kg).`
        : 'Joint load is within its current rated capacity.',
    };
  }

  public validateComponentPlacement(
    propertyId: string,
    kind: ModularComponentKind,
    storyLevel = 1
  ): StructuralValidationResult {
    const existing = this.getPropertyComponents(propertyId);
    const hasFoundation = existing.some((c) => c.kind === 'foundation' && c.condition > 15);
    const hasLowerLoadBearing = existing.some(
      (c) =>
        (c.kind === 'wall_section' || c.kind === 'beam_column' || c.kind === 'foundation') &&
        (c.storyLevel ?? 1) >= Math.max(0, storyLevel - 1) &&
        c.condition > 20
    );
    const hasWall = existing.some((c) => c.kind === 'wall_section' && c.condition > 20);

    if (
      kind === 'foundation' ||
      kind === 'scaffolding' ||
      kind === 'ladder' ||
      kind === 'hoist_rig' ||
      kind === 'crane_derrick'
    ) {
      return { valid: true, reason: 'Ground-anchored structural or access element.', missingSupportKinds: [] };
    }
    if (!hasFoundation && kind !== 'ladder_ramp') {
      return {
        valid: false,
        reason: `Cannot place floating ${kind} without an intact ground foundation.`,
        missingSupportKinds: ['foundation'],
      };
    }
    if ((kind === 'roof_truss' || kind === 'door_hinged' || kind === 'window_glazed') && !hasWall) {
      return {
        valid: false,
        reason: `Cannot attach ${kind} without load-bearing wall support.`,
        missingSupportKinds: ['wall_section'],
      };
    }
    if (storyLevel >= 2 && !hasLowerLoadBearing) {
      return {
        valid: false,
        reason: `Upper-story ${kind} (story ${storyLevel}) lacks supporting lower-story walls or columns.`,
        missingSupportKinds: ['wall_section', 'beam_column'],
      };
    }
    if (kind === 'staircase' && !hasFoundation) {
      return {
        valid: false,
        reason: 'Staircase requires structural floor or foundation anchorage.',
        missingSupportKinds: ['foundation'],
      };
    }
    return { valid: true, reason: 'Structural load path verified.', missingSupportKinds: [] };
  }

  /**
   * Estimates a conservative property-wide working-load limit from actual component
   * materials, dimensions, condition, and dead load. This is an engineering safety
   * envelope, not a replacement for voxel gravity/collapse validation.
   */
  public evaluatePropertyStructuralIntegrity(
    propertyId: string,
    imposedLoadKg = 0
  ): {
    valid: boolean;
    foundationPresent: boolean;
    supportCapacityKg: number;
    jointCapacityKg: number;
    structuralJointCount: number;
    weakestJointId: string | null;
    weakestJointCapacityKg: number | null;
    deadLoadKg: number;
    remainingLoadKg: number;
    safetyFactor: number;
    weakestComponentId: string | null;
    reason: string;
  } {
    const components = this.getPropertyComponents(propertyId).filter((c) => c.condition > 0);
    const foundationPresent = components.some((c) => c.kind === 'foundation' && c.condition > 15);
    const supports = components.filter((c) => c.loadBearing && c.condition > 15);
    const safetyFactor = 4;
    const deadLoadKg = components.reduce((sum, c) => {
      const material = getMaterialEngineeringProperties(c.materialId, c.quality);
      return sum + material.unitMassKg * c.investedMaterialQty;
    }, 0);
    let supportCapacityKg = 0;
    let weakestComponentId: string | null = null;
    let weakestCapacity = Infinity;
    for (const component of supports) {
      const material = getMaterialEngineeringProperties(component.materialId, component.quality);
      const shortSide = Math.max(0.08, Math.min(component.widthM, component.lengthM));
      const effectiveAreaM2 = Math.max(0.02, shortSide * Math.max(0.08, shortSide * 0.4));
      const ratedCapacity = Math.max(0, material.strength * 1000 * effectiveAreaM2 * (component.condition / 100) / safetyFactor);
      supportCapacityKg += ratedCapacity;
      if (ratedCapacity < weakestCapacity) {
        weakestCapacity = ratedCapacity;
        weakestComponentId = component.id;
      }
    }
    // Explicit joints between load-bearing members form an additional series limit
    // on the material support estimate. Unconnected legacy structures retain their
    // prior behavior until builders create actual fasteners/bonds.
    const supportIds = new Set(supports.map((component) => component.id));
    const structuralJoints = this.connections.filter((joint) =>
      joint.propertyId === propertyId &&
      joint.condition > 0 &&
      supportIds.has(joint.componentAId) &&
      supportIds.has(joint.componentBId)
    );
    const jointCapacityKg = structuralJoints.reduce(
      (sum, joint) => sum + joint.ratedCapacityKg * (joint.condition / 100), 0
    );
    const weakestJoint = structuralJoints.reduce<ModularConnection | null>(
      (weakest, joint) => !weakest ||
        joint.ratedCapacityKg * joint.condition < weakest.ratedCapacityKg * weakest.condition
        ? joint : weakest,
      null
    );
    const effectiveSupportCapacityKg = structuralJoints.length > 0
      ? Math.min(supportCapacityKg, jointCapacityKg)
      : supportCapacityKg;
    const remainingLoadKg = Math.max(0, effectiveSupportCapacityKg - deadLoadKg);
    const valid = foundationPresent && supports.length > 0 && imposedLoadKg <= remainingLoadKg;
    const reason = !foundationPresent
      ? 'No intact foundation: the structure has no verified ground load path.'
      : supports.length === 0
      ? 'No intact load-bearing components are available.'
      : imposedLoadKg > remainingLoadKg
      ? `Imposed load ${Math.round(imposedLoadKg)}kg exceeds conservative remaining capacity ${Math.round(remainingLoadKg)}kg.`
      : structuralJoints.length > 0
      ? `Material and joint load paths verified with a 1:${safetyFactor} material-strength safety factor.`
      : `Material load path verified with a 1:${safetyFactor} material-strength safety factor; no explicit joints recorded.`;
    return {
      valid,
      foundationPresent,
      supportCapacityKg: Math.round(effectiveSupportCapacityKg),
      jointCapacityKg: Math.round(jointCapacityKg),
      structuralJointCount: structuralJoints.length,
      weakestJointId: weakestJoint?.id ?? null,
      weakestJointCapacityKg: weakestJoint ? Math.round(weakestJoint.ratedCapacityKg * weakestJoint.condition / 100) : null,
      deadLoadKg: Math.round(deadLoadKg),
      remainingLoadKg: Math.round(remainingLoadKg),
      safetyFactor,
      weakestComponentId,
      reason,
    };
  }

  /**
   * Validates heavy lifting via hoist_rig, crane_derrick, or elevator_shaft against
   * rated load limits, structural condition, safety anchoring, and power availability.
   */
  public validateLiftOperation(
    componentId: string,
    loadKg: number,
    hasPower: boolean
  ): { allowed: boolean; maxSafeKg: number; reason: string } {
    const comp = this.components.find((c) => c.id === componentId);
    if (!comp) return { allowed: false, maxSafeKg: 0, reason: 'Lifting component not found.' };
    if (comp.condition < 30) {
      return { allowed: false, maxSafeKg: 0, reason: `${comp.kind} condition too low (${comp.condition}%) for safe lifting.` };
    }
    if (comp.safetyAnchored === false) {
      return { allowed: false, maxSafeKg: 0, reason: `${comp.kind} is not safely anchored.` };
    }
    if (comp.requiresPower && !hasPower) {
      return { allowed: false, maxSafeKg: 0, reason: `${comp.kind} requires active power supply.` };
    }
    const rated = comp.loadLimitKg ?? 0;
    const maxSafeKg = Math.round(rated * Math.max(0.4, comp.condition / 100));
    if (maxSafeKg <= 0) {
      return { allowed: false, maxSafeKg: 0, reason: `${comp.kind} is not rated for vertical lifting.` };
    }
    if (loadKg > maxSafeKg) {
      return {
        allowed: false,
        maxSafeKg,
        reason: `Load (${loadKg}kg) exceeds safe working limit (${maxSafeKg}kg) of ${comp.kind}.`,
      };
    }
    return { allowed: true, maxSafeKg, reason: `Safe lift approved (${loadKg}kg / ${maxSafeKg}kg max).` };
  }

  /**
   * Checks whether a property has continuous, safe climbable vertical access (ladders, scaffolding,
   * stairs, cranes, or powered elevators) to reach `targetHeightM`.
   */
  public validateClimbingAccess(
    propertyId: string,
    targetHeightM: number,
    hasPower = false
  ): { reachable: boolean; maxReachableHeightM: number; accessKinds: ModularComponentKind[]; reason: string } {
    if (targetHeightM <= 2.2) {
      return { reachable: true, maxReachableHeightM: 2.2, accessKinds: [], reason: 'Ground reach sufficient.' };
    }
    const comps = this.getPropertyComponents(propertyId).filter((c) => c.condition >= 30);
    let maxHeight = 2.2;
    const kinds: ModularComponentKind[] = [];
    for (const c of comps) {
      if (c.kind === 'elevator_shaft') {
        if (hasPower) {
          maxHeight += c.heightM;
          kinds.push(c.kind);
        }
      } else if (
        c.climbable ||
        c.kind === 'ladder' ||
        c.kind === 'ladder_ramp' ||
        c.kind === 'scaffolding' ||
        c.kind === 'staircase' ||
        c.kind === 'crane_derrick'
      ) {
        if (c.safetyAnchored !== false) {
          maxHeight += c.heightM;
          kinds.push(c.kind);
        }
      }
    }
    const reachable = maxHeight >= targetHeightM;
    return {
      reachable,
      maxReachableHeightM: Number(maxHeight.toFixed(1)),
      accessKinds: kinds,
      reason: reachable
        ? `Safe vertical access verified up to ${maxHeight.toFixed(1)}m via ${kinds.join(', ')}.`
        : `Height ${targetHeightM.toFixed(1)}m exceeds safe access (${maxHeight.toFixed(1)}m); erect ladders, scaffolding, or stairs.`,
    };
  }

  /**
   * Evaluates concrete autonomous home upgrade needs for a household (growing families,
   * larger occupant size, weatherproofing, glazing, storage, and multi-story expansion).
   */
  public evaluateHouseholdUpgradeNeeds(params: {
    propertyId: string;
    livingHouseholdMembers: number;
    maxMemberSizeMultiplier: number;
    hasGlassmaking: boolean;
    hasJoinery: boolean;
  }): HouseholdUpgradeRecommendation[] {
    const comps = this.getPropertyComponents(params.propertyId);
    const recs: HouseholdUpgradeRecommendation[] = [];

    const beds = comps.filter((c) => c.kind === 'furniture_bed');
    if (beds.length < Math.min(6, Math.ceil(params.livingHouseholdMembers * 0.75))) {
      recs.push({
        propertyId: params.propertyId,
        neededKind: 'furniture_bed',
        recommendedMaterial: MaterialId.TIMBER_PLANK,
        reason: `Household has ${params.livingHouseholdMembers} members but only ${beds.length} bed(s).`,
        priority: 0.9,
      });
    }

    const doors = comps.filter((c) => c.kind === 'door_hinged');
    const needsLargerDoor = doors.some(
      (d) => !this.checkDoorAccess(d, params.maxMemberSizeMultiplier, null).canPass
    );
    if (doors.length === 0 || needsLargerDoor) {
      recs.push({
        propertyId: params.propertyId,
        neededKind: 'door_hinged',
        recommendedMaterial: MaterialId.TIMBER_PLANK,
        reason: needsLargerDoor
          ? 'Existing doorway clearance is too small for adult occupant stature.'
          : 'Structure lacks a hinged weatherproof doorway.',
        priority: 0.85,
      });
    }

    const windows = comps.filter((c) => c.kind === 'window_glazed');
    if (params.hasGlassmaking && windows.length < 2) {
      recs.push({
        propertyId: params.propertyId,
        neededKind: 'window_glazed',
        recommendedMaterial: MaterialId.GLASS_PANE,
        reason: 'Install glazed windows for daylight and thermal shelter comfort.',
        priority: 0.65,
      });
    }

    const chests = comps.filter((c) => c.kind === 'storage_chest');
    if (params.hasJoinery && chests.length < 1) {
      recs.push({
        propertyId: params.propertyId,
        neededKind: 'storage_chest',
        recommendedMaterial: MaterialId.TIMBER_PLANK,
        reason: 'Add household storage chest for tools and preserved food.',
        priority: 0.6,
      });
    }

    const stairs = comps.filter((c) => c.kind === 'staircase');
    if (params.livingHouseholdMembers >= 4 && stairs.length === 0) {
      recs.push({
        propertyId: params.propertyId,
        neededKind: 'staircase',
        recommendedMaterial: MaterialId.TIMBER_STAIR,
        reason: 'Growing family benefits from an upper loft/second story via staircase.',
        priority: 0.72,
      });
    }

    return recs.sort((a, b) => b.priority - a.priority);
  }

  /**
   * Creates a post-contact hybridized architectural blueprint blending two contacted clans' styles.
   */
  public hybridizeBlueprint(params: {
    blueprintAId: string;
    blueprintBId: string;
    hostClanId: string;
    day: number;
  }): LearnedBlueprint | null {
    const bpA = this.blueprints.find((b) => b.id === params.blueprintAId);
    const bpB = this.blueprints.find((b) => b.id === params.blueprintBId);
    if (!bpA || !bpB || bpA.originClanId === bpB.originClanId) return null;

    const mergedComponents: BlueprintComponentSpec[] = [
      ...bpA.components.slice(0, Math.ceil(bpA.components.length / 2)),
      ...bpB.components.slice(Math.floor(bpB.components.length / 2)),
    ];
    const hybrid = this.recordLearnedBlueprint({
      name: `${bpA.culturalStyle.split(' ')[0]}-${bpB.culturalStyle.split(' ')[0]} Hybrid Hall`,
      originClanId: params.hostClanId,
      category: bpA.category,
      culturalStyle: `${bpA.culturalStyle} × ${bpB.culturalStyle}`,
      targetSizeScale: Math.max(bpA.targetSizeScale, bpB.targetSizeScale),
      components: mergedComponents.length > 0 ? mergedComponents : bpA.components,
      requiredKnowledgeIds: Array.from(new Set([...bpA.requiredKnowledgeIds, ...bpB.requiredKnowledgeIds])),
      day: params.day,
    });
    hybrid.hybridizedFromClanIds = Array.from(new Set([bpA.originClanId, bpB.originClanId]));
    if (!hybrid.knownByClanIds.includes(bpA.originClanId)) hybrid.knownByClanIds.push(bpA.originClanId);
    if (!hybrid.knownByClanIds.includes(bpB.originClanId)) hybrid.knownByClanIds.push(bpB.originClanId);
    return hybrid;
  }

  /**
   * Provisions a realistic baseline modular assembly for a newly completed Property
   * so houses/workshops immediately have physical foundations, walls, a doorway, roof,
   * and interior furnishing that can be inspected, weathered, repaired, or upgraded.
   */
  public bootstrapStructureAssembly(params: {
    propertyId: string;
    clanId: string | null;
    ownerHouseholdId: string | null;
    wallMaterial: MaterialId;
    sizeScale?: number;
    stories?: number;
    day: number;
  }): ModularComponent[] {
    if (this.components.some((c) => c.propertyId === params.propertyId)) {
      return this.getPropertyComponents(params.propertyId);
    }
    const scale = Math.max(1.0, Math.min(5.0, params.sizeScale ?? 1.0));
    const stories = Math.max(1, Math.min(4, params.stories ?? 1));
    const created: ModularComponent[] = [];

    created.push(
      this.addComponent({
        propertyId: params.propertyId,
        clanId: params.clanId,
        kind: 'foundation',
        materialId: MaterialId.RAW_STONE,
        day: params.day,
        widthM: 3.6 * scale,
        heightM: 0.6 * scale,
        lengthM: 3.6 * scale,
        positionM: { x: 0, y: 0.3, z: 0 },
      }),
      this.addComponent({
        propertyId: params.propertyId,
        clanId: params.clanId,
        kind: 'wall_section',
        materialId: params.wallMaterial,
        day: params.day,
        widthM: 3.6 * scale,
        heightM: 2.35 * scale,
        lengthM: 0.35,
        positionM: { x: 0, y: 1.775 * scale, z: -1.625 * scale },
      }),
      this.addComponent({
        propertyId: params.propertyId,
        clanId: params.clanId,
        kind: 'door_hinged',
        materialId: MaterialId.TIMBER_PLANK,
        day: params.day,
        widthM: 1.05 * scale,
        heightM: 2.15 * scale,
        lockedByHouseholdId: params.ownerHouseholdId,
        positionM: { x: 0, y: 1.675 * scale, z: -1.625 * scale },
      }),
      this.addComponent({
        propertyId: params.propertyId,
        clanId: params.clanId,
        kind: 'roof_truss',
        materialId: MaterialId.TIMBER_PLANK,
        day: params.day,
        widthM: 3.8 * scale,
        heightM: 1.15 * scale,
        lengthM: 3.8 * scale,
        positionM: { x: 0, y: 3.525 * scale, z: 0 },
      }),
      this.addComponent({
        propertyId: params.propertyId,
        clanId: params.clanId,
        kind: 'furniture_bed',
        materialId: MaterialId.TIMBER_PLANK,
        day: params.day,
        widthM: 1.1 * scale,
        heightM: 0.65 * scale,
        lengthM: 2.05 * scale,
        positionM: { x: 0, y: 0.625 * scale, z: 0.55 * scale },
      })
    );

    if (stories >= 2) {
      created.push(
        this.addComponent({
          propertyId: params.propertyId,
          clanId: params.clanId,
          kind: 'staircase',
          materialId: MaterialId.TIMBER_STAIR,
          day: params.day,
          widthM: 1.2 * scale,
          heightM: 2.4 * scale,
          lengthM: 2.6 * scale,
          positionM: { x: 1.2 * scale, y: 1.5 * scale, z: 0 },
        })
      );
    }

    return created;
  }

  public getPropertyComponents(propertyId: string): ModularComponent[] {
    return this.components.filter((c) => c.propertyId === propertyId);
  }

  /**
   * Checks whether an inhabitant of a given biological sizeMultiplier and household
   * can physically pass through a hinged doorway component.
   */
  public checkDoorAccess(
    component: ModularComponent,
    agentSizeMultiplier: number,
    agentHouseholdId: string | null
  ): { canPass: boolean; compatibility: PhysicalCompatibilityResult; reason: string } {
    if (component.kind !== 'door_hinged') {
      return {
        canPass: false,
        compatibility: { compatible: false, clearanceRatio: 0, efficiencyModifier: 0, reason: 'Component is not a doorway.' },
        reason: 'Component is not a doorway.',
      };
    }
    if (
      component.lockedByHouseholdId &&
      !component.doorwayOpen &&
      component.lockedByHouseholdId !== agentHouseholdId
    ) {
      return {
        canPass: false,
        compatibility: { compatible: true, clearanceRatio: 1, efficiencyModifier: 1, reason: 'Doorway is physically sized, but locked by household.' },
        reason: 'Doorway is locked by owning household.',
      };
    }
    const effectiveClearanceM = Math.min(component.heightM, component.widthM * 2.0);
    const compatibility = evaluateSizePhysicalCompatibility({
      sizeMultiplier: agentSizeMultiplier,
      targetKind: 'door',
      targetClearanceM: effectiveClearanceM,
    });
    return {
      canPass: compatibility.compatible,
      compatibility,
      reason: compatibility.reason,
    };
  }

  public checkStairAccess(
    component: ModularComponent,
    agentSizeMultiplier: number
  ): PhysicalCompatibilityResult {
    const effectiveClearanceM = Math.min(component.heightM, component.widthM * 2.0);
    return evaluateSizePhysicalCompatibility({
      sizeMultiplier: agentSizeMultiplier,
      targetKind: 'stair',
      targetClearanceM: effectiveClearanceM,
    });
  }

  public checkFurnitureFit(
    component: ModularComponent,
    agentSizeMultiplier: number
  ): PhysicalCompatibilityResult {
    const effectiveClearanceM =
      component.kind === 'furniture_bed' ? component.lengthM : component.widthM * 1.65;
    return evaluateSizePhysicalCompatibility({
      sizeMultiplier: agentSizeMultiplier,
      targetKind: 'furniture',
      targetClearanceM: effectiveClearanceM,
    });
  }

  /**
   * Light, non-punitive environmental deterioration scaled by material durability & water resistance.
   */
  public stepWear(dtDays: number, weatherSeverity = 0.2): { degradedCount: number; needingRepairCount: number } {
    if (dtDays <= 0 || this.components.length === 0) {
      return { degradedCount: 0, needingRepairCount: 0 };
    }
    let degradedCount = 0;
    let needingRepairCount = 0;
    const weatherMult = 0.65 + Math.max(0, Math.min(1, weatherSeverity)) * 0.9;

    for (let i = 0; i < this.components.length; i++) {
      const c = this.components[i];
      const eng = getMaterialEngineeringProperties(c.materialId, c.quality);
      const durabilityFactor = 75 / Math.max(30, eng.durability);
      const moisturePenalty = c.kind === 'roof_truss' || c.kind === 'wall_section' || c.kind === 'scaffolding'
        ? (1.25 - eng.waterResistance * 0.6)
        : 0.55;
      // Very gentle light wear calibrated for 360-day canonical year (~6-14 condition/year)
      const loss = 0.022 * durabilityFactor * moisturePenalty * weatherMult * dtDays;
      const nextCond = Math.max(12, Number((c.condition - loss).toFixed(2)));
      if (nextCond < c.condition) degradedCount++;
      c.condition = nextCond;
      if (c.condition < 72) needingRepairCount++;
    }

    return { degradedCount, needingRepairCount };
  }

  /**
   * Repairs a component using real material conservation (returns material units consumed).
   */
  public repairComponent(
    componentId: string,
    availableQtyOfMaterial: number,
    day: number
  ): { repaired: boolean; consumedQty: number; newCondition: number; reason: string } {
    const comp = this.components.find((c) => c.id === componentId);
    if (!comp) return { repaired: false, consumedQty: 0, newCondition: 0, reason: 'Component not found.' };
    if (comp.condition >= 94) {
      return { repaired: false, consumedQty: 0, newCondition: comp.condition, reason: 'Component does not need repair.' };
    }
    const requiredQty = comp.condition < 45 ? 2 : 1;
    if (availableQtyOfMaterial < requiredQty) {
      return {
        repaired: false,
        consumedQty: 0,
        newCondition: comp.condition,
        reason: `Insufficient repair material (need ${requiredQty}).`,
      };
    }
    comp.condition = 100;
    comp.lastMaintainedDay = day;
    this.totalRepairs++;
    return {
      repaired: true,
      consumedQty: requiredQty,
      newCondition: 100,
      reason: 'Component repaired to 100% integrity.',
    };
  }

  /**
   * Dismantles a modular component and recovers conserved salvage materials strictly <= investedMaterialQty.
   */
  public dismantleComponent(componentId: string): DismantleResult {
    const idx = this.components.findIndex((c) => c.id === componentId);
    if (idx < 0) {
      return { success: false, componentId, recoveredMaterials: [], reason: 'Component not found.' };
    }
    const [comp] = this.components.splice(idx, 1);
    this.connections = this.connections.filter((joint) => joint.componentAId !== componentId && joint.componentBId !== componentId);
    const eng = getMaterialEngineeringProperties(comp.materialId, comp.quality);
    const condRatio = Math.max(0.2, comp.condition / 100);
    const recoveryFraction = Math.min(0.85, Math.max(0.35, 0.42 + condRatio * 0.32 + eng.workability * 0.14));
    const recoveredQty = Math.min(
      comp.investedMaterialQty,
      Math.max(comp.condition >= 25 ? 1 : 0, Math.floor(comp.investedMaterialQty * recoveryFraction))
    );
    this.totalDismantles++;
    return {
      success: true,
      componentId,
      recoveredMaterials: recoveredQty > 0 ? [{ materialId: comp.materialId, quantity: recoveredQty }] : [],
      reason: `Dismantled ${comp.kind}; recovered ${recoveredQty}/${comp.investedMaterialQty} invested material units.`,
    };
  }

  /**
   * Records a reusable, clan-learned blueprint from an actual completed design or building trial.
   * Never bypasses material or labor costs — future builds still pay full requiredMaterials.
   */
  public recordLearnedBlueprint(params: {
    name: string;
    originClanId: string;
    authorAgentId?: string | null;
    category: LearnedBlueprint['category'];
    culturalStyle: string;
    targetSizeScale?: number;
    components: BlueprintComponentSpec[];
    requiredKnowledgeIds?: string[];
    day: number;
  }): LearnedBlueprint {
    const materialTotals = new Map<MaterialId, number>();
    let laborHours = 0;

    for (const spec of params.components) {
      const def = DEFAULT_COMPONENT_MATERIALS[spec.kind];
      const scaleFactor = Math.max(1, Math.pow(params.targetSizeScale ?? 1.0, 1.35));
      const units = Math.max(1, Math.round(def.units * spec.quantity * scaleFactor));
      materialTotals.set(spec.materialId, (materialTotals.get(spec.materialId) ?? 0) + units);
      laborHours += 1.2 * spec.quantity * scaleFactor;
    }

    const requiredMaterials = Array.from(materialTotals.entries()).map(([materialId, quantity]) => ({
      materialId,
      quantity,
    }));

    const existing = this.blueprints.find(
      (b) => b.originClanId === params.originClanId && b.name.toLowerCase() === params.name.toLowerCase()
    );
    if (existing) {
      existing.timesBuilt += 1;
      existing.revision += 1;
      existing.craftsmanshipBonus = Number(Math.min(1.35, existing.craftsmanshipBonus + 0.04).toFixed(2));
      existing.lastImprovedDay = params.day;
      return existing;
    }

    const bp: LearnedBlueprint = {
      id: `bp_${this.nextBlueprintSeq++}`,
      name: params.name,
      originClanId: params.originClanId,
      knownByClanIds: [params.originClanId],
      authorAgentId: params.authorAgentId ?? null,
      category: params.category,
      culturalStyle: params.culturalStyle,
      targetSizeScale: Number(Math.max(1.0, Math.min(5.0, params.targetSizeScale ?? 1.0)).toFixed(2)),
      components: params.components.map((c) => ({ ...c })),
      requiredMaterials,
      laborHoursRequired: Number(Math.max(2, laborHours).toFixed(1)),
      requiredKnowledgeIds: [...(params.requiredKnowledgeIds ?? [])],
      revision: 1,
      timesBuilt: 1,
      craftsmanshipBonus: 1.0,
      learnedDay: params.day,
      lastImprovedDay: params.day,
    };

    this.blueprints.push(bp);
    return bp;
  }

  /**
   * Shares or trades a learned blueprint to another clan (requires physical contact / trade).
   */
  public teachBlueprintToClan(blueprintId: string, targetClanId: string): boolean {
    const bp = this.blueprints.find((b) => b.id === blueprintId);
    if (!bp) return false;
    if (!bp.knownByClanIds.includes(targetClanId)) {
      bp.knownByClanIds.push(targetClanId);
      return true;
    }
    return false;
  }

  /**
   * Verifies that a clan knows the blueprint, has prerequisite knowledge, and holds
   * all required physical materials before starting construction.
   */
  public canClanConstructBlueprint(
    blueprintId: string,
    clanId: string,
    clanKnowledgeIds: Set<string>,
    availableStock: Map<MaterialId, number>
  ): { allowed: boolean; missingMaterials: Array<{ materialId: MaterialId; missingQty: number }>; missingKnowledge: string[]; reason: string } {
    const bp = this.blueprints.find((b) => b.id === blueprintId);
    if (!bp) {
      return { allowed: false, missingMaterials: [], missingKnowledge: [], reason: 'Blueprint not found.' };
    }
    if (!bp.knownByClanIds.includes(clanId)) {
      return { allowed: false, missingMaterials: [], missingKnowledge: [], reason: 'Clan has not learned or acquired this blueprint.' };
    }
    const missingKnowledge = bp.requiredKnowledgeIds.filter((k) => !clanKnowledgeIds.has(k));
    const missingMaterials: Array<{ materialId: MaterialId; missingQty: number }> = [];
    for (const req of bp.requiredMaterials) {
      const have = availableStock.get(req.materialId) ?? 0;
      if (have < req.quantity) {
        missingMaterials.push({ materialId: req.materialId, missingQty: req.quantity - have });
      }
    }
    if (missingKnowledge.length > 0 || missingMaterials.length > 0) {
      return {
        allowed: false,
        missingMaterials,
        missingKnowledge,
        reason: `Prerequisites unmet (${missingKnowledge.length} knowledge, ${missingMaterials.length} material shortfalls).`,
      };
    }
    return { allowed: true, missingMaterials: [], missingKnowledge: [], reason: 'All blueprint prerequisites satisfied.' };
  }

  public getSummary() {
    let needingRepair = 0;
    let totalCondition = 0;
    for (let i = 0; i < this.components.length; i++) {
      const c = this.components[i];
      totalCondition += c.condition;
      if (c.condition < 72) needingRepair++;
    }
    return {
      totalComponents: this.components.length,
      avgCondition: this.components.length > 0 ? Number((totalCondition / this.components.length).toFixed(1)) : 100,
      needingRepair,
      learnedBlueprints: this.blueprints.length,
      totalRepairs: this.totalRepairs,
      totalDismantles: this.totalDismantles,
    };
  }

  public exportState(): SerializedModularConstructionState {
    return {
      components: JSON.parse(JSON.stringify(this.components)),
      connections: JSON.parse(JSON.stringify(this.connections)),
      blueprints: JSON.parse(JSON.stringify(this.blueprints)),
      nextComponentSeq: this.nextComponentSeq,
      nextBlueprintSeq: this.nextBlueprintSeq,
      totalRepairs: this.totalRepairs,
      totalDismantles: this.totalDismantles,
    };
  }

  public importState(data: SerializedModularConstructionState | null | undefined): void {
    if (!data) {
      this.components = [];
      this.connections = [];
      this.blueprints = [];
      this.nextComponentSeq = 1;
      this.nextConnectionSeq = 1;
      this.nextBlueprintSeq = 1;
      this.totalRepairs = 0;
      this.totalDismantles = 0;
      return;
    }
    this.components = JSON.parse(JSON.stringify(data.components ?? []));
    this.connections = JSON.parse(JSON.stringify(data.connections ?? []));
    this.nextConnectionSeq = this.connections.reduce((max, joint) => Math.max(max, Number(joint.id.split('_').pop()) || 0), 0) + 1;
    this.blueprints = JSON.parse(JSON.stringify(data.blueprints ?? []));
    this.nextComponentSeq = Number(data.nextComponentSeq ?? this.components.length + 1);
    this.nextBlueprintSeq = Number(data.nextBlueprintSeq ?? this.blueprints.length + 1);
    this.totalRepairs = Number(data.totalRepairs ?? 0);
    this.totalDismantles = Number(data.totalDismantles ?? 0);
  }
}
