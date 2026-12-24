/**
 * Family Housing, Functional Rooms, Construction, Valuation & Real Estate Market.
 *
 * Homes are genuine voxel structures with functional rooms (parent bedroom, child bedroom,
 * living area, kitchen/storage, workshop), built from real wood & stone, with distinct
 * ownership vs. occupancy, condition wear, dynamic market valuation, and atomic sales
 * that preserve currency & never leave dependents abandoned.
 */

import { MaterialId } from './materials';
import { VoxelWorld, WATER_LEVEL } from './world';
import {
  Inventory,
  ShelterBlueprint,
  ShelterBlueprintBlock,
  getItemCount,
  removeItemFromInventory,
} from './inventory';
import { Inhabitant } from './inhabitants';
import { Household, SocietySystem } from './society';
import { HistoryLog } from './history';
import {
  evaluateSizePhysicalCompatibility,
  getPhysicalDimensionsForSize,
} from './biologicalDevelopment';
import type { ModularConstructionSystem } from './modularConstruction';

export type RoomType =
  | 'parent_bedroom'
  | 'child_bedroom'
  | 'living_area'
  | 'kitchen_storage'
  | 'general_storage'
  | 'workshop'
  | 'guest_room'
  | 'study_library'
  | 'washroom_sanitation'
  | 'courtyard_garden'
  | 'barn_enclosure'
  | 'luxury_pool';

export type PropertyType = 'communal_shelter' | 'cottage' | 'family_home' | 'market_stall';

export interface RoomSpec {
  id: string;
  type: RoomType;
  label: string;
  capacity: number;
  enclosed: boolean;
}

export type ArchitectureStyle =
  | 'timber_meadow'
  | 'stone_highland'
  | 'clay_coastal'
  | 'boreal_hearth';

export type ConstructionStage =
  | 'site_prep'
  | 'foundation'
  | 'walls'
  | 'roof'
  | 'furnishing'
  | 'complete';

export interface Property {
  id: string;
  name: string;
  type: PropertyType;
  origin: { x: number; y: number; z: number };
  width: number;
  depth: number;
  height: number;
  /** Distinct legal ownership (null if communal) */
  ownerHouseholdId: string | null;
  /** Distinct residential occupancy (households actually living here) */
  occupantHouseholdIds: string[];
  rooms: RoomSpec[];
  blocks: ShelterBlueprintBlock[];
  builtCount: number;
  completed: boolean;
  /** Physical structural condition 0..100 */
  condition: number;
  /** Craftsmanship & masonry quality 0..100 */
  quality: number;
  /** Dynamic market valuation in Settlement Marks (◈) */
  marketValue: number;
  forSale: boolean;
  askingPrice: number;
  listedDay: number | null;
  commissionedDay: number;
  completedDay: number | null;
  marketId?: string;
  /** Biome/culture-driven vernacular architectural style */
  architectureStyle?: ArchitectureStyle;
  /** Physical construction stage derived from real placed blocks */
  constructionStage?: ConstructionStage;
  /** Real materials physically delivered and consumed during construction */
  deliveredMaterials?: Partial<Record<MaterialId, number>>;
  /** Last simulated day structural maintenance was performed */
  maintenanceLastDay?: number;
  /** Physical materials explicitly reserved for active construction / expansion projects */
  reservedMaterials?: Partial<Record<MaterialId, number>>;
  /** Interactive home doorway state (true = open for ingress/egress, false = shut for shelter/warmth) */
  doorOpen?: boolean;
  /** Active bed assignments mapping agentId -> roomId */
  bedOccupants?: Record<string, string>;
  /** Biological stature scale factor this structure is built to accommodate (1.0..5.0) */
  scaleFactor?: number;
  /** Number of usable vertical stories (1..3) */
  stories?: number;
  /** Physical doorway threshold coordinate */
  doorPos?: { x: number; y: number; z: number };
  /** Physical doorway dimensions in meters (size-validated for 1x-5x residents) */
  doorWidthM?: number;
  doorHeightM?: number;
  /** Interior ceiling clearance in meters */
  ceilingHeightM?: number;
  /** Physical interior/exterior staircase endpoints when stories >= 2 */
  stairPos?: {
    bottom: { x: number; y: number; z: number };
    top: { x: number; y: number; z: number };
    clearanceHeightM: number;
  };
  /** Physical climbable access ladder endpoints (loft/roof maintenance) */
  ladderPos?: {
    bottom: { x: number; y: number; z: number };
    top: { x: number; y: number; z: number };
  };
  /** Real usable interior furniture items (beds, tables, workbenches, chests) */
  furnitureItems?: PropertyFurnitureItem[];
}

export type PropertyFurnitureKind = 'bed' | 'table' | 'workbench' | 'storage_chest' | 'hearth_bench';

export interface PropertyFurnitureItem {
  id: string;
  kind: PropertyFurnitureKind;
  roomId: string;
  x: number;
  y: number;
  z: number;
  scaleFactor: number;
  widthM: number;
  lengthM: number;
  heightM: number;
  occupantId: string | null;
}

export interface HousingInteractionTelemetry {
  doorsOpened: number;
  doorsClosed: number;
  bedsUsed: number;
  stairsTraversed: number;
  laddersClimbed: number;
  furnitureUsed: number;
  sizeRejections: number;
  scaleExpansions: number;
}

export interface PropertyTransaction {
  id: string;
  propertyId: string;
  propertyName: string;
  sellerHouseholdId: string | null;
  buyerHouseholdId: string;
  price: number;
  day: number;
  tick: number;
}

export interface SerializedHousingState {
  properties: Property[];
  transactions: PropertyTransaction[];
  nextPropSeq: number;
  nextTxSeq: number;
  interactionTelemetry?: HousingInteractionTelemetry;
}

export function selectArchitectureStyleForBiome(biome?: string): ArchitectureStyle {
  const b = (biome ?? '').toLowerCase();
  if (b.includes('highland') || b.includes('mountain') || b.includes('alpine') || b.includes('rock') || b.includes('plateau')) {
    return 'stone_highland';
  }
  if (b.includes('coastal') || b.includes('arid') || b.includes('savanna') || b.includes('river') || b.includes('delta') || b.includes('warm')) {
    return 'clay_coastal';
  }
  if (b.includes('boreal') || b.includes('taiga') || b.includes('tundra') || b.includes('pine') || b.includes('northern')) {
    return 'boreal_hearth';
  }
  return 'timber_meadow';
}

export function deriveConstructionStage(prop: Property): ConstructionStage {
  if (prop.completed) return 'complete';
  const total = Math.max(1, prop.blocks.length);
  const ratio = prop.builtCount / total;
  if (prop.builtCount === 0) return 'site_prep';
  if (ratio < 0.28) return 'foundation';
  if (ratio < 0.65) return 'walls';
  if (ratio < 0.9) return 'roof';
  return 'furnishing';
}

function createPropertyBlocks(
  type: PropertyType,
  origin: { x: number; y: number; z: number },
  width: number,
  depth: number,
  height: number,
  style: ArchitectureStyle = 'timber_meadow'
): ShelterBlueprintBlock[] {
  const blocks: ShelterBlueprintBlock[] = [];
  if (type === 'market_stall') {
    for (let dz = 0; dz < 3; dz++) {
      for (let dx = 0; dx < 3; dx++) {
        const isCorner = (dx === 0 || dx === 2) && (dz === 0 || dz === 2);
        if (isCorner) {
          blocks.push({
            x: origin.x + dx,
            y: origin.y,
            z: origin.z + dz,
            materialId: MaterialId.STONE_BRICK,
            costMaterialId: MaterialId.RAW_STONE,
            built: false,
          });
          blocks.push({
            x: origin.x + dx,
            y: origin.y + 1,
            z: origin.z + dz,
            materialId: MaterialId.TIMBER_PLANK,
            costMaterialId: MaterialId.WOOD,
            built: false,
          });
        } else if (dx === 1 && dz === 1) {
          blocks.push({
            x: origin.x + dx,
            y: origin.y,
            z: origin.z + dz,
            materialId: MaterialId.MARKET_STALL,
            costMaterialId: MaterialId.WOOD,
            built: false,
          });
        }
        blocks.push({
          x: origin.x + dx,
          y: origin.y + 2,
          z: origin.z + dz,
          materialId: MaterialId.TIMBER_PLANK,
          costMaterialId: MaterialId.WOOD,
          built: false,
        });
      }
    }
    return blocks;
  }

  // Biome-adapted Cottage (5x5x3 or 4x4x3 boreal) or Family Home (7x5x3)
  const doorX = Math.floor(width / 2);
  for (let y = 0; y < height; y++) {
    for (let dz = 0; dz < depth; dz++) {
      for (let dx = 0; dx < width; dx++) {
        const onPerimeter = dx === 0 || dx === width - 1 || dz === 0 || dz === depth - 1;
        const isCorner = (dx === 0 || dx === width - 1) && (dz === 0 || dz === depth - 1);
        const isDoor = dz === depth - 1 && dx === doorX && y < 2;
        const isWindow =
          y === 1 &&
          ((dz === 0 && (dx === 1 || dx === width - 2)) ||
            (dx === 0 && dz === Math.floor(depth / 2)));
        const isPartition =
          type === 'family_home' &&
          dx === 3 &&
          dz >= 1 &&
          dz <= depth - 2 &&
          !(dz === depth - 2 && y < 2);

        if (y === height - 1) {
          const roofStoneCorner = style === 'stone_highland' && isCorner;
          blocks.push({
            x: origin.x + dx,
            y: origin.y + y,
            z: origin.z + dz,
            materialId: roofStoneCorner ? MaterialId.STONE_BRICK : MaterialId.TIMBER_PLANK,
            costMaterialId: roofStoneCorner ? MaterialId.RAW_STONE : MaterialId.WOOD,
            built: false,
          });
        } else if ((onPerimeter && !isDoor && !isWindow) || isPartition) {
          const useStone =
            y === 0 ||
            (style === 'stone_highland' && (isCorner || y === 1)) ||
            (style === 'boreal_hearth' && isCorner);
          const useClayAdobe = style === 'clay_coastal' && y === 1 && !isCorner;
          blocks.push({
            x: origin.x + dx,
            y: origin.y + y,
            z: origin.z + dz,
            materialId: useStone
              ? MaterialId.STONE_BRICK
              : useClayAdobe
              ? MaterialId.CLAY
              : MaterialId.TIMBER_PLANK,
            costMaterialId: useStone
              ? MaterialId.RAW_STONE
              : useClayAdobe
              ? MaterialId.WOOD
              : MaterialId.WOOD,
            built: false,
          });
        }
      }
    }
  }
  return blocks;
}

function createRoomsForType(type: PropertyType): RoomSpec[] {
  if (type === 'communal_shelter') {
    return [
      { id: 'r_common', type: 'living_area', label: 'Communal Hearth', capacity: 4, enclosed: false },
      { id: 'r_store', type: 'general_storage', label: 'Supply Alcove', capacity: 0, enclosed: false },
    ];
  }
  if (type === 'cottage') {
    return [
      { id: 'r_parent', type: 'parent_bedroom', label: 'Parent Bedroom', capacity: 2, enclosed: false },
      { id: 'r_living', type: 'living_area', label: 'Living Hearth', capacity: 1, enclosed: false },
      { id: 'r_kitchen', type: 'kitchen_storage', label: 'Kitchen Pantry', capacity: 0, enclosed: false },
    ];
  }
  if (type === 'family_home') {
    return [
      { id: 'r_parent', type: 'parent_bedroom', label: 'Parent Bedroom', capacity: 2, enclosed: false },
      { id: 'r_child', type: 'child_bedroom', label: 'Children Bedroom', capacity: 4, enclosed: false },
      { id: 'r_living', type: 'living_area', label: 'Family Living Room', capacity: 1, enclosed: false },
      { id: 'r_kitchen', type: 'kitchen_storage', label: 'Kitchen & Pantry', capacity: 0, enclosed: false },
      { id: 'r_workshop', type: 'workshop', label: 'Craft Corner', capacity: 0, enclosed: false },
    ];
  }
  return [
    { id: 'r_stall', type: 'general_storage', label: 'Trading Counter', capacity: 0, enclosed: false },
  ];
}

export class HousingSystem {
  public properties: Property[] = [];
  public transactions: PropertyTransaction[] = [];
  public interactionTelemetry: HousingInteractionTelemetry = {
    doorsOpened: 0,
    doorsClosed: 0,
    bedsUsed: 0,
    stairsTraversed: 0,
    laddersClimbed: 0,
    furnitureUsed: 0,
    sizeRejections: 0,
    scaleExpansions: 0,
  };

  private nextPropSeq = 1;
  private nextTxSeq = 1;

  /**
   * Ensures a property has complete, physically coherent door, ceiling, stair, ladder,
   * and interior furniture geometry proportional to its `scaleFactor`.
   */
  public ensurePhysicalLayout(prop: Property): void {
    const scale = Math.max(1.0, Math.min(5.0, prop.scaleFactor ?? 1.0));
    prop.scaleFactor = Number(scale.toFixed(2));
    const stories = prop.stories ?? (prop.type === 'family_home' ? 2 : 1);
    prop.stories = stories;

    const doorX = prop.origin.x + Math.floor(prop.width / 2);
    const doorZ = prop.origin.z + prop.depth - 1;
    if (!prop.doorPos) {
      prop.doorPos = { x: doorX, y: prop.origin.y, z: doorZ };
    }
    if (!prop.doorWidthM) prop.doorWidthM = Number((1.05 * scale).toFixed(2));
    if (!prop.doorHeightM) prop.doorHeightM = Number((2.15 * scale).toFixed(2));
    if (!prop.ceilingHeightM) prop.ceilingHeightM = Number((2.45 * scale).toFixed(2));
    if (prop.doorOpen === undefined) prop.doorOpen = false;
    if (!prop.bedOccupants) prop.bedOccupants = {};

    if (prop.type !== 'market_stall') {
      const upperY = prop.origin.y + Math.max(2, Math.round(2.4 * scale));
      if (stories >= 2 && !prop.stairPos) {
        prop.stairPos = {
          bottom: { x: prop.origin.x + 1, y: prop.origin.y, z: prop.origin.z + 1 },
          top: { x: prop.origin.x + 2, y: upperY, z: prop.origin.z + 1 },
          clearanceHeightM: Number((2.35 * scale).toFixed(2)),
        };
      }
      if (!prop.ladderPos) {
        prop.ladderPos = {
          bottom: { x: prop.origin.x + Math.max(1, prop.width - 2), y: prop.origin.y, z: prop.origin.z + 1 },
          top: { x: prop.origin.x + Math.max(1, prop.width - 2), y: prop.origin.y + prop.height, z: prop.origin.z + 1 },
        };
      }
      if (!Array.isArray(prop.furnitureItems) || prop.furnitureItems.length === 0) {
        const items: PropertyFurnitureItem[] = [];
        let bedCount = 0;
        const totalBeds = Math.max(1, this.getPropertyCapacity(prop));
        for (const room of prop.rooms) {
          const cap = Math.max(0, room.capacity);
          for (let b = 0; b < cap && bedCount < Math.min(8, totalBeds); b++) {
            const onUpper = stories >= 2 && bedCount >= 2;
            items.push({
              id: `${prop.id}_bed_${bedCount + 1}`,
              kind: 'bed',
              roomId: room.id,
              x: prop.origin.x + 1 + (bedCount % Math.max(1, prop.width - 2)),
              y: onUpper ? upperY : prop.origin.y,
              z: prop.origin.z + 1 + (Math.floor(bedCount / Math.max(1, prop.width - 2)) % Math.max(1, prop.depth - 2)),
              scaleFactor: scale,
              widthM: Number((1.05 * scale).toFixed(2)),
              lengthM: Number((2.05 * scale).toFixed(2)),
              heightM: Number((0.62 * scale).toFixed(2)),
              occupantId: null,
            });
            bedCount++;
          }
        }
        items.push(
          {
            id: `${prop.id}_table_1`,
            kind: 'table',
            roomId: prop.rooms[0]?.id ?? 'r_living',
            x: prop.origin.x + Math.floor(prop.width / 2),
            y: prop.origin.y,
            z: prop.origin.z + Math.floor(prop.depth / 2),
            scaleFactor: scale,
            widthM: Number((1.15 * scale).toFixed(2)),
            lengthM: Number((1.55 * scale).toFixed(2)),
            heightM: Number((0.82 * scale).toFixed(2)),
            occupantId: null,
          },
          {
            id: `${prop.id}_chest_1`,
            kind: 'storage_chest',
            roomId: prop.rooms[prop.rooms.length - 1]?.id ?? 'r_kitchen',
            x: prop.origin.x + 1,
            y: prop.origin.y,
            z: prop.origin.z + Math.max(1, prop.depth - 2),
            scaleFactor: scale,
            widthM: Number((0.95 * scale).toFixed(2)),
            lengthM: Number((0.8 * scale).toFixed(2)),
            heightM: Number((0.78 * scale).toFixed(2)),
            occupantId: null,
          }
        );
        if (prop.type === 'family_home' || prop.type === 'cottage') {
          items.push({
            id: `${prop.id}_bench_1`,
            kind: 'workbench',
            roomId: prop.rooms.find((r) => r.type === 'workshop')?.id ?? prop.rooms[0]?.id ?? 'r_living',
            x: prop.origin.x + Math.max(1, prop.width - 2),
            y: prop.origin.y,
            z: prop.origin.z + Math.max(1, prop.depth - 2),
            scaleFactor: scale,
            widthM: Number((1.2 * scale).toFixed(2)),
            lengthM: Number((1.4 * scale).toFixed(2)),
            heightM: Number((0.88 * scale).toFixed(2)),
            occupantId: null,
          });
        }
        prop.furnitureItems = items;
      }
    }
  }

  /**
   * Registers the Genesis starter shelter as a communal property so both Genesis
   * and Operation 2 share one coherent spatial & real estate record.
   */
  public adoptStarterShelter(shelter: ShelterBlueprint): Property {
    const existing = this.properties.find((p) => p.id === 'prop_founding_shelter');
    if (existing) {
      existing.blocks = shelter.blocks;
      existing.builtCount = shelter.blocks.filter((b) => b.built).length;
      existing.completed = existing.builtCount >= Math.floor(shelter.blocks.length * 0.9);
      return existing;
    }

    const prop: Property = {
      id: 'prop_founding_shelter',
      name: 'Founding Communal Shelter',
      type: 'communal_shelter',
      origin: { ...shelter.origin },
      width: 5,
      depth: 5,
      height: 3,
      ownerHouseholdId: null,
      occupantHouseholdIds: [],
      rooms: createRoomsForType('communal_shelter'),
      blocks: shelter.blocks,
      builtCount: shelter.blocks.filter((b) => b.built).length,
      completed: false,
      condition: 95,
      quality: 58,
      marketValue: 42,
      forSale: false,
      askingPrice: 0,
      listedDay: null,
      commissionedDay: 1,
      completedDay: null,
    };
    this.ensurePhysicalLayout(prop);
    this.properties.push(prop);
    return prop;
  }

  public getProperty(id: string | null): Property | undefined {
    if (!id) return undefined;
    return this.properties.find((p) => p.id === id);
  }

  public findPropertyAtVoxel(wx: number, wy: number, wz: number): Property | undefined {
    for (const p of this.properties) {
      if (
        wx >= p.origin.x &&
        wx < p.origin.x + p.width &&
        wz >= p.origin.z &&
        wz < p.origin.z + p.depth &&
        wy >= p.origin.y - 1 &&
        wy <= p.origin.y + p.height + 1
      ) {
        return p;
      }
    }
    return undefined;
  }

  public getPropertyCapacity(prop: Property): number {
    return prop.rooms.reduce((s, r) => s + r.capacity, 0);
  }

  public getHouseholdHousingStatus(
    hhId: string,
    inhabitants: Inhabitant[],
    memberCountOverride?: number
  ): {
    hasHome: boolean;
    homeCompleted: boolean;
    homeProperty: Property | null;
    memberCount: number;
    bedCapacity: number;
    spareCapacity: number;
    overcrowded: boolean;
  } {
    let memberCount = memberCountOverride;
    if (memberCount === undefined) {
      memberCount = 0;
      for (let i = 0; i < inhabitants.length; i++) {
        const a = inhabitants[i];
        if (a.alive && a.householdId === hhId) memberCount++;
      }
    }
    const ownedOrOccupied =
      this.properties.find((p) => p.type !== 'market_stall' && p.occupantHouseholdIds.includes(hhId)) ??
      this.properties.find((p) => p.type !== 'market_stall' && p.ownerHouseholdId === hhId) ??
      null;

    if (!ownedOrOccupied) {
      return {
        hasHome: false,
        homeCompleted: false,
        homeProperty: null,
        memberCount,
        bedCapacity: 0,
        spareCapacity: 0,
        overcrowded: memberCount > 0,
      };
    }

    const cap = ownedOrOccupied.completed ? this.getPropertyCapacity(ownedOrOccupied) : 0;
    return {
      hasHome: true,
      homeCompleted: ownedOrOccupied.completed,
      homeProperty: ownedOrOccupied,
      memberCount,
      bedCapacity: cap,
      spareCapacity: cap - memberCount,
      overcrowded: ownedOrOccupied.completed && memberCount > cap,
    };
  }

  /**
   * Finds a flat, dry, unobstructed buildable site near a target coordinate.
   */
  public findBuildableSite(
    world: VoxelWorld,
    nearX: number,
    nearZ: number,
    width: number,
    depth: number
  ): { x: number; y: number; z: number } | null {
    let fallbackSite: { x: number; y: number; z: number } | null = null;
    for (let radius = 6; radius <= 26; radius += 3) {
      for (let angleIdx = 0; angleIdx < 16; angleIdx++) {
        const ang = (angleIdx / 16) * Math.PI * 2;
        const ox = Math.round(nearX + Math.cos(ang) * radius - width / 2);
        const oz = Math.round(nearZ + Math.sin(ang) * radius - depth / 2);

        // Keep founding camp stockpile centers clear
        if (world.legacySingleValley && Math.hypot(ox + width / 2, oz + depth / 2) < 5.5) continue;
        let blocksCampCenter = false;
        for (const region of world.foundingRegions) {
          if (Math.hypot(ox + width / 2 - region.x, oz + depth / 2 - region.z) < 4.8) {
            blocksCampCenter = true;
            break;
          }
        }
        if (blocksCampCenter) continue;

        // Avoid overlap with existing properties (2m buffer)
        let overlaps = false;
        for (const p of this.properties) {
          if (
            ox < p.origin.x + p.width + 2 &&
            ox + width + 2 > p.origin.x &&
            oz < p.origin.z + p.depth + 2 &&
            oz + depth + 2 > p.origin.z
          ) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        // Check terrain dryness and mild slope (supports highland/mountain regions cleanly)
        let minY = 99;
        let maxY = 0;
        let hasWater = false;
        for (let dz = 0; dz < depth && !hasWater; dz++) {
          for (let dx = 0; dx < width && !hasWater; dx++) {
            const sy = world.getSurfaceY(ox + dx, oz + dz);
            if (sy <= WATER_LEVEL + 1 || sy >= 48) {
              hasWater = true;
              break;
            }
            if (world.getVoxel(ox + dx, sy - 1, oz + dz) === MaterialId.WATER) {
              hasWater = true;
              break;
            }
            if (sy < minY) minY = sy;
            if (sy > maxY) maxY = sy;
          }
        }
        if (hasWater) continue;
        if (maxY - minY <= 2) {
          return { x: ox, y: minY, z: oz };
        }
        if (!fallbackSite && maxY - minY <= 4) {
          fallbackSite = { x: ox, y: minY, z: oz };
        }
      }
    }
    return fallbackSite;
  }

  /**
   * Commissions a new real family home or market stall blueprint on a verified site.
   */
  public commissionProperty(params: {
    type: PropertyType;
    name: string;
    ownerHousehold: Household | null;
    world: VoxelWorld;
    nearX: number;
    nearZ: number;
    day: number;
    tick: number;
    history: HistoryLog;
    marketId?: string;
    biome?: string;
  }): Property | null {
    const { type, name, ownerHousehold, world, nearX, nearZ, day, tick, history, marketId, biome } = params;
    const style = selectArchitectureStyleForBiome(biome);
    const width = type === 'family_home' ? 7 : type === 'market_stall' ? 3 : style === 'boreal_hearth' ? 4 : 5;
    const depth = type === 'market_stall' ? 3 : style === 'boreal_hearth' ? 4 : 5;
    const height = 3;

    const site = this.findBuildableSite(world, nearX, nearZ, width, depth);
    if (!site) return null;

    // Gently level foundation footprint
    for (let dz = 0; dz < depth; dz++) {
      for (let dx = 0; dx < width; dx++) {
        const bx = site.x + dx;
        const bz = site.z + dz;
        const curY = world.getSurfaceY(bx, bz);
        if (curY < site.y) {
          for (let y = curY; y < site.y; y++) {
            world.setVoxel(bx, y, bz, MaterialId.SOIL, true, 0);
          }
        } else if (curY > site.y) {
          for (let y = site.y; y < curY; y++) {
            world.setVoxel(bx, y, bz, MaterialId.AIR, true, 0);
          }
        }
      }
    }

    const blocks = createPropertyBlocks(type, site, width, depth, height, style);
    const prop: Property = {
      id: `prop_${this.nextPropSeq++}`,
      name,
      type,
      origin: site,
      width,
      depth,
      height,
      ownerHouseholdId: ownerHousehold?.id ?? null,
      occupantHouseholdIds: ownerHousehold && type !== 'market_stall' ? [ownerHousehold.id] : [],
      rooms: createRoomsForType(type),
      blocks,
      builtCount: 0,
      completed: false,
      condition: 100,
      quality:
        (type === 'family_home' ? 74 : type === 'cottage' ? 64 : 68) +
        (style === 'stone_highland' ? 6 : 0),
      marketValue: type === 'family_home' ? 72 : type === 'cottage' ? 48 : 35,
      forSale: false,
      askingPrice: 0,
      listedDay: null,
      commissionedDay: day,
      completedDay: null,
      marketId,
      architectureStyle: style,
      constructionStage: 'site_prep',
      deliveredMaterials: {},
      maintenanceLastDay: day,
      scaleFactor: 1.0,
      stories: type === 'family_home' ? 2 : 1,
    };

    this.ensurePhysicalLayout(prop);
    this.properties.push(prop);

    if (ownerHousehold) {
      if (!ownerHousehold.ownedPropertyIds.includes(prop.id)) {
        ownerHousehold.ownedPropertyIds.push(prop.id);
      }
      if (type !== 'market_stall' && !ownerHousehold.homePropertyId) {
        ownerHousehold.homePropertyId = prop.id;
      }
    }

    history.record({
      tick,
      day,
      category: type === 'market_stall' ? 'economy' : 'housing',
      title: `Construction Begun: ${prop.name}`,
      description: `${ownerHousehold ? ownerHousehold.name : 'The community'} broke ground on ${prop.name} (${width}×${depth}m, ${style.replace(/_/g, ' ')}).`,
      involvedAgentIds: ownerHousehold ? [...ownerHousehold.memberIds] : [],
      householdId: ownerHousehold?.id,
      clanId: ownerHousehold?.clanId ?? undefined,
      location: { x: site.x, y: site.y, z: site.z },
    });

    return prop;
  }

  /**
   * Places the next unbuilt block of a property using real carried/stockpile materials.
   */
  public placeNextBlock(params: {
    prop: Property;
    world: VoxelWorld;
    sourceInventories: Inventory[];
    builder: Inhabitant;
    day: number;
    tick: number;
    history: HistoryLog;
  }): { placed: boolean; neededMaterial?: MaterialId; blockPos?: { x: number; y: number; z: number } } {
    const { prop, world, sourceInventories, builder, day, tick, history } = params;
    const nextBlock = prop.blocks.find((b) => !b.built);
    if (!nextBlock) {
      prop.completed = true;
      return { placed: false };
    }

    const requiredMat = nextBlock.costMaterialId;

    let consumed = false;
    for (const inv of sourceInventories) {
      if (getItemCount(inv, requiredMat) >= 1) {
        if (removeItemFromInventory(inv, requiredMat, 1) === 1) {
          consumed = true;
          break;
        }
      }
    }

    if (!consumed) {
      return { placed: false, neededMaterial: requiredMat, blockPos: { x: nextBlock.x, y: nextBlock.y, z: nextBlock.z } };
    }

    world.setVoxel(nextBlock.x, nextBlock.y, nextBlock.z, nextBlock.materialId, true, 0);
    nextBlock.built = true;
    prop.builtCount = prop.blocks.filter((b) => b.built).length;
    if (!prop.deliveredMaterials) prop.deliveredMaterials = {};
    prop.deliveredMaterials[requiredMat] = (prop.deliveredMaterials[requiredMat] ?? 0) + 1;

    // Slight quality bonus from builder skill
    prop.quality = Math.min(98, Number((prop.quality + builder.skills.building * 0.15).toFixed(1)));

    const progress = prop.builtCount / Math.max(1, prop.blocks.length);
    if (progress >= 0.9 && !prop.completed) {
      prop.completed = true;
      prop.completedDay = day;
      prop.constructionStage = 'complete';
      for (const room of prop.rooms) room.enclosed = true;
      this.ensurePhysicalLayout(prop);

      history.record({
        tick,
        day,
        category: prop.type === 'market_stall' ? 'economy' : 'housing',
        title: `${prop.name} Completed`,
        description: `${builder.name} completed construction of ${prop.name} (${prop.rooms.length} functional rooms).`,
        involvedAgentIds: [builder.id],
        householdId: prop.ownerHouseholdId ?? undefined,
        clanId: builder.clanId ?? undefined,
        location: { ...prop.origin },
        landmark: prop.type === 'family_home' || prop.type === 'market_stall',
      });

      if (prop.type === 'family_home' || prop.type === 'cottage') {
        history.recordInvention({
          key: 'multi_room_housing',
          name: 'Timber-and-Stone Family Housing',
          category: 'architecture',
          description: 'Stone-footed timber family dwellings with dedicated sleeping, living, and pantry spaces.',
          inventorId: builder.id,
          inventorName: builder.name,
          day,
          tick,
          materialsUsed: [MaterialId.RAW_STONE, MaterialId.WOOD],
          impact: 'Protects growing families, raises health stability, and creates inheritable household wealth.',
        });
      }
    } else {
      prop.constructionStage = deriveConstructionStage(prop);
    }

    return { placed: true, blockPos: { x: nextBlock.x, y: nextBlock.y, z: nextBlock.z } };
  }

  /**
   * Repairs a deteriorated structure using real WOOD or RAW_STONE from household/clan storage.
   * Never grants free repairs.
   */
  public repairProperty(params: {
    prop: Property;
    sourceInventories: Inventory[];
    day: number;
    tick: number;
    history?: HistoryLog;
  }): { repaired: boolean; restoredCondition: number; consumedMaterial?: MaterialId } {
    const { prop, sourceInventories, day, tick, history } = params;
    if (!prop.completed || prop.condition >= 92) {
      return { repaired: false, restoredCondition: 0 };
    }
    const candidates: MaterialId[] =
      prop.architectureStyle === 'stone_highland'
        ? [MaterialId.RAW_STONE, MaterialId.WOOD]
        : [MaterialId.WOOD, MaterialId.RAW_STONE];

    let usedMat: MaterialId | undefined;
    for (const mat of candidates) {
      for (const inv of sourceInventories) {
        if (getItemCount(inv, mat) >= 1 && removeItemFromInventory(inv, mat, 1) === 1) {
          usedMat = mat;
          break;
        }
      }
      if (usedMat !== undefined) break;
    }
    if (usedMat === undefined) {
      return { repaired: false, restoredCondition: 0 };
    }

    const before = prop.condition;
    prop.condition = Math.min(100, Number((prop.condition + 18).toFixed(1)));
    prop.maintenanceLastDay = day;
    const delta = Number((prop.condition - before).toFixed(1));
    if (before < 65 && history) {
      history.record({
        tick,
        day,
        category: 'housing',
        title: `Home Repaired: ${prop.name}`,
        description: `Household repaired ${prop.name} using real materials (condition ${before.toFixed(0)}% → ${prop.condition.toFixed(0)}%).`,
        householdId: prop.ownerHouseholdId ?? undefined,
        location: { ...prop.origin },
      });
    }
    return { repaired: true, restoredCondition: delta, consumedMaterial: usedMat };
  }

  /**
   * Reserves real materials from a source inventory onto a construction project so
   * another worker/trade cannot unexpectedly consume materials earmarked for an active build.
   */
  public reserveMaterialsForProject(
    prop: Property,
    sourceInv: Inventory,
    requests: Array<{ materialId: MaterialId; quantity: number }>
  ): number {
    if (!prop.reservedMaterials) prop.reservedMaterials = {};
    let totalReserved = 0;
    for (const req of requests) {
      if (req.quantity <= 0) continue;
      const taken = removeItemFromInventory(sourceInv, req.materialId, req.quantity);
      if (taken > 0) {
        prop.reservedMaterials[req.materialId] = (prop.reservedMaterials[req.materialId] ?? 0) + taken;
        totalReserved += taken;
      }
    }
    return totalReserved;
  }

  /**
   * Releases any unused reserved materials back to a destination inventory cleanly.
   */
  public releaseReservedMaterials(prop: Property, targetInv: Inventory): number {
    if (!prop.reservedMaterials) return 0;
    let released = 0;
    for (const [matStr, qty] of Object.entries(prop.reservedMaterials)) {
      const matId = Number(matStr) as MaterialId;
      const count = Number(qty ?? 0);
      if (count <= 0) continue;
      // Add back via direct inventory helper
      const before = getItemCount(targetInv, matId);
      const item = targetInv.items.find((i) => i.materialId === matId);
      if (item) item.quantity += count;
      else targetInv.items.push({ materialId: matId, quantity: count, condition: 1.0 });
      released += getItemCount(targetInv, matId) - before;
    }
    prop.reservedMaterials = {};
    return released;
  }

  /**
   * Physically expands a completed home with a functional room (bedroom, workshop, study,
   * washroom, courtyard garden, barn enclosure, or strictly gated luxury pool).
   * Consumes real materials and places real voxel blocks — never free cosmetic flags.
   */
  public expandPropertyRoom(params: {
    prop: Property;
    roomType: RoomType;
    world: VoxelWorld;
    sourceInventories: Inventory[];
    householdNetWorth: number;
    clanKnows: (knowledgeId: string) => boolean;
    day: number;
    tick: number;
    history: HistoryLog;
  }): { ok: boolean; reason: string; blocksAdded?: number } {
    const { prop, roomType, world, sourceInventories, householdNetWorth, clanKnows, day, tick, history } = params;
    if (!prop.completed || prop.type === 'market_stall') {
      return { ok: false, reason: 'Home must be completed before adding room expansions.' };
    }
    if (prop.rooms.some((r) => r.type === roomType) && roomType !== 'child_bedroom') {
      return { ok: false, reason: `${prop.name} already has a ${roomType.replace(/_/g, ' ')}.` };
    }

    // Strict technology & surplus wealth gating for luxury_pool
    if (roomType === 'luxury_pool') {
      if (!clanKnows('luxury_architecture') || !clanKnows('masonry_sanitation')) {
        return {
          ok: false,
          reason: 'Luxury pool requires Masonry Sanitation and Luxury Architecture knowledge.',
        };
      }
      if (householdNetWorth < 260) {
        return {
          ok: false,
          reason: `Luxury pool requires surplus household wealth >= 260 ◈ (current: ${householdNetWorth.toFixed(1)} ◈).`,
        };
      }
    }
    if (roomType === 'washroom_sanitation' && !clanKnows('masonry_sanitation')) {
      return { ok: false, reason: 'Washroom sanitation requires Masonry Sanitation knowledge.' };
    }
    if (roomType === 'study_library' && !clanKnows('record_keeping')) {
      return { ok: false, reason: 'Study/library requires Record Keeping knowledge.' };
    }

    const materialCosts: Array<{ materialId: MaterialId; quantity: number }> =
      roomType === 'luxury_pool'
        ? [
            { materialId: MaterialId.RAW_STONE, quantity: 6 },
            { materialId: MaterialId.CLAY, quantity: 2 },
          ]
        : roomType === 'washroom_sanitation'
        ? [
            { materialId: MaterialId.RAW_STONE, quantity: 4 },
            { materialId: MaterialId.WOOD, quantity: 2 },
          ]
        : roomType === 'barn_enclosure'
        ? [{ materialId: MaterialId.WOOD, quantity: 5 }]
        : [
            { materialId: MaterialId.WOOD, quantity: 4 },
            { materialId: MaterialId.RAW_STONE, quantity: 2 },
          ];

    // Verify full material availability atomically before deducting
    for (const cost of materialCosts) {
      const avail = sourceInventories.reduce((s, inv) => s + getItemCount(inv, cost.materialId), 0);
      if (avail < cost.quantity) {
        return { ok: false, reason: `Insufficient material (${cost.materialId}) for ${roomType}.` };
      }
    }

    // Deduct exact materials
    for (const cost of materialCosts) {
      let rem = cost.quantity;
      for (const inv of sourceInventories) {
        if (rem <= 0) break;
        const took = removeItemFromInventory(inv, cost.materialId, rem);
        rem -= took;
      }
    }

    // Place physical voxel extension adjacent to the east side of the property
    const extX = prop.origin.x + prop.width;
    const extZ = prop.origin.z;
    const extY = prop.origin.y;
    let blocksAdded = 0;

    if (roomType === 'luxury_pool') {
      // Stone-rimmed 3x3 water basin
      for (let dz = 0; dz < 3; dz++) {
        for (let dx = 0; dx < 3; dx++) {
          const isRim = dx === 0 || dx === 2 || dz === 0 || dz === 2;
          world.setVoxel(extX + dx, extY, extZ + dz, isRim ? MaterialId.STONE_BRICK : MaterialId.WATER, true, isRim ? 0 : 8);
          blocksAdded++;
        }
      }
    } else {
      // 3x3 enclosed timber/stone extension wing
      for (let dz = 0; dz < 3; dz++) {
        for (let dx = 0; dx < 3; dx++) {
          const isWall = dx === 2 || dz === 0 || dz === 2;
          if (isWall) {
            world.setVoxel(extX + dx, extY, extZ + dz, MaterialId.STONE_BRICK, true, 0);
            world.setVoxel(extX + dx, extY + 1, extZ + dz, MaterialId.TIMBER_PLANK, true, 0);
            blocksAdded += 2;
          }
          if (roomType !== 'courtyard_garden' && roomType !== 'barn_enclosure') {
            world.setVoxel(extX + dx, extY + 2, extZ + dz, MaterialId.TIMBER_PLANK, true, 0);
            blocksAdded++;
          }
        }
      }
    }

    prop.width += 3;
    const roomMeta: Record<RoomType, { label: string; cap: number; valueBonus: number }> = {
      parent_bedroom: { label: 'Master Bedroom Wing', cap: 2, valueBonus: 18 },
      child_bedroom: { label: 'Children Bedroom Wing', cap: 3, valueBonus: 20 },
      living_area: { label: 'Extended Hearth Room', cap: 1, valueBonus: 14 },
      kitchen_storage: { label: 'Expanded Pantry & Kitchen', cap: 0, valueBonus: 16 },
      general_storage: { label: 'Storehouse Annex', cap: 0, valueBonus: 12 },
      workshop: { label: 'Craft Workshop Wing', cap: 0, valueBonus: 22 },
      guest_room: { label: 'Guest Quarters', cap: 2, valueBonus: 16 },
      study_library: { label: 'Study & Record Room', cap: 0, valueBonus: 26 },
      washroom_sanitation: { label: 'Stone Washroom', cap: 0, valueBonus: 24 },
      courtyard_garden: { label: 'Courtyard Garden', cap: 0, valueBonus: 18 },
      barn_enclosure: { label: 'Barn & Pen Enclosure', cap: 0, valueBonus: 20 },
      luxury_pool: { label: 'Masonry Courtyard Pool', cap: 0, valueBonus: 65 },
    };

    const meta = roomMeta[roomType];
    prop.rooms.push({
      id: `r_exp_${prop.rooms.length + 1}`,
      type: roomType,
      label: meta.label,
      capacity: meta.cap,
      enclosed: roomType !== 'courtyard_garden' && roomType !== 'luxury_pool',
    });
    prop.quality = Math.min(100, Number((prop.quality + 4).toFixed(1)));
    prop.marketValue = Number((prop.marketValue + meta.valueBonus).toFixed(1));

    history.record({
      tick,
      day,
      category: 'housing',
      title: `Home Expanded: ${prop.name} (+${meta.label})`,
      description: `${prop.name} gained a physical ${meta.label} (${blocksAdded} blocks placed using real household materials).`,
      householdId: prop.ownerHouseholdId ?? undefined,
      location: { x: extX, y: extY, z: extZ },
      landmark: roomType === 'luxury_pool' || roomType === 'study_library',
    });

    return { ok: true, reason: `Added ${meta.label}`, blocksAdded };
  }

  /**
   * Periodic housing update: condition wear, dynamic market valuation, commissioning
   * homes for un-housed families, listing vacant/surplus homes, and atomic real estate sales.
   */
  public stepHousingAndRealEstate(params: {
    world: VoxelWorld;
    society: SocietySystem;
    inhabitants: Inhabitant[];
    marketCenter: { x: number; z: number } | null;
    dayCount: number;
    tick: number;
    dtDays: number;
    history: HistoryLog;
  }): void {
    const { world, society, inhabitants, marketCenter, dayCount, tick, dtDays, history } = params;

    // Build O(1) agent and household living-member maps once per macro cycle
    const agentById = new Map<string, Inhabitant>();
    const livingByHousehold = new Map<string, Inhabitant[]>();
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      agentById.set(a.id, a);
      if (a.alive && a.householdId) {
        let list = livingByHousehold.get(a.householdId);
        if (!list) {
          list = [];
          livingByHousehold.set(a.householdId, list);
        }
        list.push(a);
      }
    }

    // 0. Reconcile property deed ownership after household merges/partnerships
    // (when solo households dissolve into a new family household, ownedPropertyIds are transferred on the Household)
    const activeHhById = new Map<string, Household>();
    const ownerByPropId = new Map<string, string>();
    for (const h of society.households) {
      activeHhById.set(h.id, h);
      for (const pid of h.ownedPropertyIds) {
        if (!ownerByPropId.has(pid)) ownerByPropId.set(pid, h.id);
      }
      if (h.homePropertyId && !ownerByPropId.has(h.homePropertyId)) {
        ownerByPropId.set(h.homePropertyId, h.id);
      }
    }
    for (const prop of this.properties) {
      if (prop.ownerHouseholdId && !activeHhById.has(prop.ownerHouseholdId)) {
        const mergedOwnerId = ownerByPropId.get(prop.id) ?? null;
        if (mergedOwnerId) {
          prop.ownerHouseholdId = mergedOwnerId;
          if (!prop.occupantHouseholdIds.includes(mergedOwnerId)) {
            prop.occupantHouseholdIds = [mergedOwnerId];
          }
        }
      }
    }

    // 1. Sync built counts & gentle weather wear + dynamic market valuations
    const activeHouseholds = society.households.filter((h) => (livingByHousehold.get(h.id)?.length ?? 0) > 0);
    const completedHomes = this.properties.filter((p) => p.type !== 'market_stall' && p.completed);
    const demandRatio = Math.max(0.6, Math.min(2.2, activeHouseholds.length / Math.max(1, completedHomes.length)));

    for (const prop of this.properties) {
      prop.builtCount = prop.blocks.filter((b) => b.built).length;
      const pct = prop.builtCount / Math.max(1, prop.blocks.length);
      if (pct >= 0.9 && !prop.completed) {
        prop.completed = true;
        prop.completedDay = dayCount;
        for (const r of prop.rooms) r.enclosed = true;
      }
      prop.constructionStage = deriveConstructionStage(prop);

      if (prop.completed) {
        const wearRate = 0.08 * (1.2 - prop.quality / 140);
        prop.condition = Math.max(35, Number((prop.condition - wearRate * dtDays).toFixed(1)));
      }

      const baseValue =
        prop.type === 'family_home'
          ? 64
          : prop.type === 'cottage'
          ? 42
          : prop.type === 'communal_shelter'
          ? 36
          : 30;
      const completionFactor = 0.35 + pct * 0.65;
      const conditionFactor = 0.5 + (prop.condition / 100) * 0.5;
      const qualityFactor = 0.75 + (prop.quality / 100) * 0.45;
      let locationBonus = 1.0;
      if (marketCenter) {
        const distM = Math.hypot(prop.origin.x - marketCenter.x, prop.origin.z - marketCenter.z);
        if (distM < 18) locationBonus += (1 - distM / 18) * 0.2;
      }
      prop.marketValue = Number(
        Math.max(12, baseValue * completionFactor * conditionFactor * qualityFactor * locationBonus * (0.75 + demandRatio * 0.25)).toFixed(1)
      );

      if (prop.forSale) {
        prop.askingPrice = Number((prop.marketValue * 0.95).toFixed(1));
      }
    }

    // 2. Listing rules: list vacant or surplus completed homes (NEVER abandoning dependents!)
    for (const prop of this.properties) {
      if (prop.type === 'communal_shelter' || prop.type === 'market_stall' || !prop.completed) continue;
      const ownerHh = society.getHousehold(prop.ownerHouseholdId);
      const ownerLivingMembers = ownerHh ? (livingByHousehold.get(ownerHh.id) ?? []) : [];

      const isVacant = prop.occupantHouseholdIds.every((oid) => (livingByHousehold.get(oid)?.length ?? 0) === 0);

      const isSurplus = Boolean(
        ownerHh &&
          ownerHh.ownedPropertyIds.length > 1 &&
          ownerHh.homePropertyId !== prop.id
      );

      const hasDependentsInThisHome =
        ownerHh?.homePropertyId === prop.id &&
        ownerLivingMembers.some((m) => m.ageYears < 16);

      if ((isVacant || isSurplus || ownerLivingMembers.length === 0) && !hasDependentsInThisHome) {
        if (!prop.forSale) {
          prop.forSale = true;
          prop.askingPrice = Number((prop.marketValue * 0.92).toFixed(1));
          prop.listedDay = dayCount;
        }
      } else if (hasDependentsInThisHome && prop.forSale) {
        prop.forSale = false;
        prop.listedDay = null;
      }
    }

    // 3. Evaluate real estate purchases for homeless or overcrowded households (local/discovered region only)
    const listings = this.properties.filter((p) => p.forSale && p.completed && p.type !== 'market_stall');
    if (listings.length > 0) {
      const purchaseCheckCap = Math.min(activeHouseholds.length, 64);
      const startIdx = activeHouseholds.length > 0 ? Math.floor(tick / 40) % activeHouseholds.length : 0;
      for (let step = 0; step < purchaseCheckCap; step++) {
        const hh = activeHouseholds[(startIdx + step) % activeHouseholds.length];
        const members = livingByHousehold.get(hh.id) ?? [];
        const status = this.getHouseholdHousingStatus(hh.id, inhabitants, members.length);
        if (status.hasHome && !status.overcrowded) continue;
        const head = (hh.headId ? agentById.get(hh.headId) : undefined) ?? members[0];

        for (const listing of listings) {
          if (!listing.forSale || listing.ownerHouseholdId === hh.id) continue;
          if (head && Math.hypot(listing.origin.x - head.x, listing.origin.z - head.z) > 64) continue;
          const cap = this.getPropertyCapacity(listing);
          if (status.hasHome && cap <= status.bedCapacity) continue;

          const availableFunds = this.getHouseholdPurchasingPower(hh, inhabitants);
          if (availableFunds >= listing.askingPrice) {
            const sellerHh = society.getHousehold(listing.ownerHouseholdId) ?? null;
            this.executePropertySale({
              prop: listing,
              buyerHh: hh,
              sellerHh,
              price: listing.askingPrice,
              inhabitants,
              day: dayCount,
              tick,
              history,
            });
            break;
          }
        }
      }
    }

    // 4. Commission new biome-adapted family homes for un-housed / overcrowded households
    let activeBuildCount = this.properties.filter(
      (p) => !p.completed && p.type !== 'communal_shelter'
    ).length;
    if (activeBuildCount < 12) {
      const buildingOwners = new Set<string>();
      for (const p of this.properties) {
        if (!p.completed && p.ownerHouseholdId) buildingOwners.add(p.ownerHouseholdId);
      }
      const commissionScanCap = Math.min(activeHouseholds.length, 64);
      const startIdx = activeHouseholds.length > 0 ? Math.floor(tick / 40) % activeHouseholds.length : 0;
      for (let step = 0; step < commissionScanCap; step++) {
        if (activeBuildCount >= 12) break;
        const hh = activeHouseholds[(startIdx + step) % activeHouseholds.length];
        const members = livingByHousehold.get(hh.id) ?? [];
        if (members.length < 2) continue;
        if (buildingOwners.has(hh.id)) continue;

        const status = this.getHouseholdHousingStatus(hh.id, inhabitants, members.length);
        if (!status.hasHome || status.overcrowded) {
          const head = members[0];
          const clan = society.clans.find((c) => c.id === hh.clanId);
          const region = world.foundingRegions.find(
            (r) =>
              clan &&
              Math.hypot(r.x - clan.territoryCenter.x, r.z - clan.territoryCenter.z) < 40
          );
          const biomeHint = region?.biome ?? region?.name ?? clan?.name;
          const type: PropertyType = members.length >= 3 || status.overcrowded ? 'family_home' : 'cottage';
          const propName =
            type === 'family_home'
              ? `${hh.name.replace(' Family', '').replace(' Household', '')} Residence`
              : `${hh.name.replace(' Family', '').replace(' Household', '')} Cottage`;

          const commissioned = this.commissionProperty({
            type,
            name: propName,
            ownerHousehold: hh,
            world,
            nearX: head.x,
            nearZ: head.z,
            day: dayCount,
            tick,
            history,
            biome: biomeHint,
          });
          if (commissioned) activeBuildCount++;
        }
      }
    }
  }

  public getHouseholdPurchasingPower(hh: Household, inhabitants: Inhabitant[]): number {
    let total = hh.treasury;
    for (const id of hh.memberIds) {
      const m = inhabitants.find((a) => a.id === id && a.alive);
      if (m) total += m.wallet;
    }
    return Number(total.toFixed(2));
  }

  /**
   * Executes an atomic, zero-duplication real estate sale between buyer & seller households.
   */
  public executePropertySale(params: {
    prop: Property;
    buyerHh: Household;
    sellerHh: Household | null;
    price: number;
    inhabitants: Inhabitant[];
    day: number;
    tick: number;
    history: HistoryLog;
  }): { success: boolean; reason?: string } {
    const { prop, buyerHh, sellerHh, price, inhabitants, day, tick, history } = params;
    if (!prop.forSale) return { success: false, reason: 'Property not listed for sale' };
    if (price < 0) return { success: false, reason: 'Invalid negative price' };
    if (sellerHh && sellerHh.id === buyerHh.id) return { success: false, reason: 'Cannot buy own property' };

    // Safety check: seller must not abandon dependents into homelessness
    if (sellerHh && sellerHh.homePropertyId === prop.id && sellerHh.ownedPropertyIds.length <= 1) {
      const hasDependents = sellerHh.memberIds.some((id) => {
        const m = inhabitants.find((a) => a.id === id && a.alive);
        return Boolean(m && m.ageYears < 16);
      });
      if (hasDependents) {
        return { success: false, reason: 'Cannot sell sole home with dependent children' };
      }
    }

    // Verify full affordability atomically before touching any balance
    const power = this.getHouseholdPurchasingPower(buyerHh, inhabitants);
    if (power + 0.001 < price) {
      return { success: false, reason: 'Insufficient funds' };
    }

    // Deduct exact price from buyer treasury first, then member wallets
    let remaining = Number(price.toFixed(2));
    const fromTreasury = Math.min(buyerHh.treasury, remaining);
    buyerHh.treasury = Number((buyerHh.treasury - fromTreasury).toFixed(2));
    remaining = Number((remaining - fromTreasury).toFixed(2));

    if (remaining > 0.001) {
      for (const id of buyerHh.memberIds) {
        if (remaining <= 0.001) break;
        const m = inhabitants.find((a) => a.id === id && a.alive);
        if (!m || m.wallet <= 0) continue;
        const take = Math.min(m.wallet, remaining);
        m.wallet = Number((m.wallet - take).toFixed(2));
        remaining = Number((remaining - take).toFixed(2));
      }
    }

    // Credit exact price to seller (or distribute to founding treasury if vacant estate)
    if (sellerHh) {
      sellerHh.treasury = Number((sellerHh.treasury + price).toFixed(2));
      sellerHh.incomeTotal = Number((sellerHh.incomeTotal + price).toFixed(2));
      sellerHh.recentIncome = Number((sellerHh.recentIncome + price).toFixed(2));
      sellerHh.ownedPropertyIds = sellerHh.ownedPropertyIds.filter((pid) => pid !== prop.id);
      if (sellerHh.homePropertyId === prop.id) {
        sellerHh.homePropertyId = sellerHh.ownedPropertyIds[0] ?? null;
      }
    } else {
      // Unowned estate sale: return proceeds into buyer/community reserve? No—keep strict supply conservation!
      // If sellerHh is null, property transfer is free/homesteaded unless an estate owner exists.
      // Refund deducted amount so total currency supply is strictly conserved!
      buyerHh.treasury = Number((buyerHh.treasury + price).toFixed(2));
    }

    const actualPaid = sellerHh ? price : 0;
    buyerHh.expenseTotal = Number((buyerHh.expenseTotal + actualPaid).toFixed(2));
    buyerHh.recentExpense = Number((buyerHh.recentExpense + actualPaid).toFixed(2));

    // Transfer legal ownership & update residential occupancy
    const prevHomeId = buyerHh.homePropertyId;
    prop.ownerHouseholdId = buyerHh.id;
    prop.occupantHouseholdIds = [buyerHh.id];
    prop.forSale = false;
    prop.listedDay = null;

    if (!buyerHh.ownedPropertyIds.includes(prop.id)) {
      buyerHh.ownedPropertyIds.push(prop.id);
    }
    buyerHh.homePropertyId = prop.id;

    // If buyer upgraded from an older owned home, vacate the older home so it can be listed!
    if (prevHomeId && prevHomeId !== prop.id) {
      const oldHome = this.getProperty(prevHomeId);
      if (oldHome) {
        oldHome.occupantHouseholdIds = oldHome.occupantHouseholdIds.filter((id) => id !== buyerHh.id);
      }
    }

    const tx: PropertyTransaction = {
      id: `ptx_${this.nextTxSeq++}`,
      propertyId: prop.id,
      propertyName: prop.name,
      sellerHouseholdId: sellerHh?.id ?? null,
      buyerHouseholdId: buyerHh.id,
      price: actualPaid,
      day,
      tick,
    };
    this.transactions.push(tx);
    if (this.transactions.length > 100) this.transactions.shift();

    history.record({
      tick,
      day,
      category: 'housing',
      title: `Property Sold: ${prop.name}`,
      description: `${buyerHh.name} acquired ${prop.name}${sellerHh ? ` from ${sellerHh.name}` : ''} for ${actualPaid.toFixed(1)} ◈.`,
      involvedAgentIds: [...buyerHh.memberIds],
      householdId: buyerHh.id,
      clanId: buyerHh.clanId ?? undefined,
      location: { ...prop.origin },
      landmark: true,
    });

    return { success: true };
  }

  /**
   * Transfers properties of a deceased inhabitant's extinct household to their heir household.
   */
  public transferEstateProperties(
    deceasedHouseholdId: string | null,
    heirHouseholdId: string | null,
    society: SocietySystem,
    inhabitants: Inhabitant[]
  ): void {
    if (!deceasedHouseholdId) return;
    const oldHh = society.getHousehold(deceasedHouseholdId);
    const hasLivingMembers = oldHh
      ? oldHh.memberIds.some((id) => inhabitants.find((a) => a.id === id)?.alive)
      : false;
    if (hasLivingMembers) return; // Household still has living residents

    const heirHh = society.getHousehold(heirHouseholdId);
    for (const prop of this.properties) {
      if (prop.ownerHouseholdId !== deceasedHouseholdId) continue;
      if (heirHh) {
        prop.ownerHouseholdId = heirHh.id;
        if (!heirHh.ownedPropertyIds.includes(prop.id)) {
          heirHh.ownedPropertyIds.push(prop.id);
        }
        if (!heirHh.homePropertyId && prop.type !== 'market_stall') {
          heirHh.homePropertyId = prop.id;
          prop.occupantHouseholdIds = [heirHh.id];
        } else {
          prop.occupantHouseholdIds = prop.occupantHouseholdIds.filter((id) => id !== deceasedHouseholdId);
        }
      } else {
        prop.ownerHouseholdId = null;
        prop.occupantHouseholdIds = [];
        if (prop.completed && prop.type !== 'communal_shelter' && prop.type !== 'market_stall') {
          prop.forSale = true;
          prop.askingPrice = Number((prop.marketValue * 0.85).toFixed(1));
        }
      }
    }
    if (oldHh) {
      oldHh.ownedPropertyIds = [];
      oldHh.homePropertyId = null;
    }
  }

  public toggleDoor(propertyId: string, open: boolean): boolean {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) return false;
    prop.doorOpen = open;
    if (open) this.interactionTelemetry.doorsOpened++;
    else this.interactionTelemetry.doorsClosed++;
    return true;
  }

  /**
   * End-to-end physical doorway opening check with 1x-5x biological stature validation.
   * Rejects oversized inhabitants cleanly with diagnostic reason so housing can be expanded/adapted.
   */
  public tryOpenDoorForAgent(
    propertyId: string,
    agent: Inhabitant
  ): { ok: boolean; sizeIncompatible: boolean; efficiencyModifier: number; reason: string } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) {
      return { ok: false, sizeIncompatible: false, efficiencyModifier: 0, reason: 'Property not found.' };
    }
    this.ensurePhysicalLayout(prop);
    const sizeMult = agent.biologicalDevelopment?.sizeMultiplier ?? 1.0;
    const baseHeight = agent.genetics?.staturePotentialM ?? 1.7;
    const doorClearanceM = Math.min(prop.doorHeightM ?? 2.15, (prop.doorWidthM ?? 1.05) * 2.0);
    const compat = evaluateSizePhysicalCompatibility({
      sizeMultiplier: sizeMult,
      baseHeightM: baseHeight,
      targetKind: 'door',
      targetClearanceM: doorClearanceM,
    });
    if (!compat.compatible) {
      this.interactionTelemetry.sizeRejections++;
      return {
        ok: false,
        sizeIncompatible: true,
        efficiencyModifier: 0,
        reason: compat.reason,
      };
    }
    prop.doorOpen = true;
    agent.insidePropertyId = prop.id;
    this.interactionTelemetry.doorsOpened++;
    return {
      ok: true,
      sizeIncompatible: false,
      efficiencyModifier: compat.efficiencyModifier,
      reason: compat.reason,
    };
  }

  public closeDoorAfterAgent(propertyId: string, agent?: Inhabitant): boolean {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) return false;
    prop.doorOpen = false;
    if (agent && agent.insidePropertyId === propertyId) {
      agent.insidePropertyId = null;
    }
    this.interactionTelemetry.doorsClosed++;
    return true;
  }

  /**
   * Assigns an inhabitant to a physically compatible bed inside a completed property.
   */
  public useBedForAgent(
    propertyId: string,
    agent: Inhabitant
  ): {
    ok: boolean;
    sizeIncompatible: boolean;
    bed?: PropertyFurnitureItem;
    recoveryBonus: number;
    reason: string;
  } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop || !prop.completed) {
      return { ok: false, sizeIncompatible: false, recoveryBonus: 1.0, reason: 'Property not ready for occupancy.' };
    }
    this.ensurePhysicalLayout(prop);
    const sizeMult = agent.biologicalDevelopment?.sizeMultiplier ?? 1.0;
    const baseHeight = agent.genetics?.staturePotentialM ?? 1.7;
    const beds = (prop.furnitureItems ?? []).filter((f) => f.kind === 'bed');
    const available = beds.filter((b) => !b.occupantId || b.occupantId === agent.id);
    if (available.length === 0) {
      return { ok: false, sizeIncompatible: false, recoveryBonus: 1.0, reason: 'All beds currently occupied.' };
    }

    let bestBed: PropertyFurnitureItem | null = null;
    let bestCompat = evaluateSizePhysicalCompatibility({
      sizeMultiplier: sizeMult,
      baseHeightM: baseHeight,
      targetKind: 'furniture',
      targetClearanceM: available[0].lengthM,
    });
    for (const bed of available) {
      const compat = evaluateSizePhysicalCompatibility({
        sizeMultiplier: sizeMult,
        baseHeightM: baseHeight,
        targetKind: 'furniture',
        targetClearanceM: bed.lengthM,
      });
      if (compat.compatible) {
        bestBed = bed;
        bestCompat = compat;
        break;
      }
    }

    if (!bestBed) {
      this.interactionTelemetry.sizeRejections++;
      return {
        ok: false,
        sizeIncompatible: true,
        recoveryBonus: 1.0,
        reason: bestCompat.reason,
      };
    }

    bestBed.occupantId = agent.id;
    if (!prop.bedOccupants) prop.bedOccupants = {};
    prop.bedOccupants[agent.id] = bestBed.roomId;
    agent.usingComponentId = bestBed.id;
    agent.insidePropertyId = prop.id;
    this.interactionTelemetry.bedsUsed++;
    this.interactionTelemetry.furnitureUsed++;

    return {
      ok: true,
      sizeIncompatible: false,
      bed: bestBed,
      recoveryBonus: Number((1.35 + bestCompat.efficiencyModifier * 0.25).toFixed(2)),
      reason: `Resting in ${bestBed.id} (${bestBed.lengthM}m bed).`,
    };
  }

  /**
   * Physically uses a table, workbench, or storage chest inside a property with size checks.
   */
  public useFurnitureForAgent(
    propertyId: string,
    agent: Inhabitant,
    kind: PropertyFurnitureKind
  ): { ok: boolean; item?: PropertyFurnitureItem; efficiencyModifier: number; reason: string } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop || !prop.completed) {
      return { ok: false, efficiencyModifier: 1.0, reason: 'Property not completed.' };
    }
    this.ensurePhysicalLayout(prop);
    const items = (prop.furnitureItems ?? []).filter((f) => f.kind === kind && (!f.occupantId || f.occupantId === agent.id));
    if (items.length === 0) {
      return { ok: false, efficiencyModifier: 1.0, reason: `No available ${kind} in ${prop.name}.` };
    }
    const sizeMult = agent.biologicalDevelopment?.sizeMultiplier ?? 1.0;
    const item = items[0];
    const compat = evaluateSizePhysicalCompatibility({
      sizeMultiplier: sizeMult,
      baseHeightM: agent.genetics?.staturePotentialM ?? 1.7,
      targetKind: 'furniture',
      targetClearanceM: Math.max(item.lengthM, item.widthM * 1.4),
    });
    if (!compat.compatible) {
      this.interactionTelemetry.sizeRejections++;
      return { ok: false, efficiencyModifier: 0.5, reason: compat.reason };
    }
    item.occupantId = agent.id;
    agent.usingComponentId = item.id;
    this.interactionTelemetry.furnitureUsed++;
    return {
      ok: true,
      item,
      efficiencyModifier: compat.efficiencyModifier,
      reason: `Using ${kind} (${item.id}).`,
    };
  }

  public releaseBedAndFurniture(propertyId: string, agent: Inhabitant): void {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) return;
    if (prop.bedOccupants && prop.bedOccupants[agent.id]) {
      delete prop.bedOccupants[agent.id];
    }
    if (prop.furnitureItems) {
      for (const item of prop.furnitureItems) {
        if (item.occupantId === agent.id) {
          item.occupantId = null;
        }
      }
    }
    agent.usingComponentId = null;
  }

  /**
   * Moves an inhabitant smoothly up or down a property's physical staircase (with headroom check).
   */
  public traverseStairForAgent(
    propertyId: string,
    agent: Inhabitant,
    direction: 'up' | 'down'
  ): { ok: boolean; destination?: { x: number; y: number; z: number }; sizeIncompatible: boolean; reason: string } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) return { ok: false, sizeIncompatible: false, reason: 'Property not found.' };
    this.ensurePhysicalLayout(prop);
    if (!prop.stairPos) {
      return { ok: false, sizeIncompatible: false, reason: 'Property has no staircase.' };
    }
    const sizeMult = agent.biologicalDevelopment?.sizeMultiplier ?? 1.0;
    const compat = evaluateSizePhysicalCompatibility({
      sizeMultiplier: sizeMult,
      baseHeightM: agent.genetics?.staturePotentialM ?? 1.7,
      targetKind: 'stair',
      targetClearanceM: prop.stairPos.clearanceHeightM,
    });
    if (!compat.compatible) {
      this.interactionTelemetry.sizeRejections++;
      return { ok: false, sizeIncompatible: true, reason: compat.reason };
    }
    const dest = direction === 'up' ? prop.stairPos.top : prop.stairPos.bottom;
    agent.x = dest.x + 0.5;
    agent.y = dest.y;
    agent.z = dest.z + 0.5;
    agent.grounded = true;
    this.interactionTelemetry.stairsTraversed++;
    return { ok: true, destination: { ...dest }, sizeIncompatible: false, reason: `Traversed staircase ${direction}.` };
  }

  /**
   * Moves an inhabitant up or down a property's climbable access ladder.
   */
  public climbLadderForAgent(
    propertyId: string,
    agent: Inhabitant,
    direction: 'up' | 'down'
  ): { ok: boolean; destination?: { x: number; y: number; z: number }; reason: string } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) return { ok: false, reason: 'Property not found.' };
    this.ensurePhysicalLayout(prop);
    if (!prop.ladderPos) {
      return { ok: false, reason: 'Property has no ladder.' };
    }
    const dest = direction === 'up' ? prop.ladderPos.top : prop.ladderPos.bottom;
    agent.x = dest.x + 0.5;
    agent.y = dest.y;
    agent.z = dest.z + 0.5;
    agent.grounded = true;
    this.interactionTelemetry.laddersClimbed++;
    return { ok: true, destination: { ...dest }, reason: `Climbed ladder ${direction}.` };
  }

  /**
   * Proactively adapts and scales a property's doorways, ceiling clearance, stories, staircase,
   * and interior furniture to accommodate growing families and 2x-5x biologically developed residents.
   */
  public adaptPropertyScaleForResidents(params: {
    prop: Property;
    targetSizeMultiplier: number;
    residentCount: number;
    day: number;
    tick: number;
    history?: HistoryLog;
    modular?: ModularConstructionSystem;
  }): { adapted: boolean; newScaleFactor: number; newStories: number; reason: string } {
    const { prop, targetSizeMultiplier, residentCount, day, tick, history, modular } = params;
    this.ensurePhysicalLayout(prop);
    const reqScale = Number(Math.max(1.0, Math.min(5.0, Math.max(prop.scaleFactor ?? 1.0, targetSizeMultiplier * 1.05))).toFixed(2));
    const reqStories = residentCount >= 4 || reqScale >= 2.0 ? Math.max(2, prop.stories ?? 1) : (prop.stories ?? 1);
    const curScale = prop.scaleFactor ?? 1.0;
    const curStories = prop.stories ?? 1;
    const curBeds = (prop.furnitureItems ?? []).filter((f) => f.kind === 'bed').length;

    if (reqScale <= curScale + 0.05 && reqStories <= curStories && curBeds >= Math.min(8, residentCount)) {
      return { adapted: false, newScaleFactor: curScale, newStories: curStories, reason: 'Structure already sized for residents.' };
    }

    const dims = getPhysicalDimensionsForSize(reqScale);
    prop.scaleFactor = reqScale;
    prop.stories = reqStories;
    prop.doorHeightM = Number(Math.max(dims.doorMinHeightM * 1.08, 2.15 * reqScale).toFixed(2));
    prop.doorWidthM = Number(Math.max(dims.doorMinWidthM * 1.1, 1.05 * reqScale).toFixed(2));
    prop.ceilingHeightM = Number(Math.max(dims.clearanceHeightM * 1.12, 2.45 * reqScale).toFixed(2));
    prop.height = Math.max(prop.height, Math.ceil(prop.ceilingHeightM * reqStories));

    const upperY = prop.origin.y + Math.max(2, Math.round(prop.ceilingHeightM));
    if (reqStories >= 2) {
      prop.stairPos = {
        bottom: { x: prop.origin.x + 1, y: prop.origin.y, z: prop.origin.z + 1 },
        top: { x: prop.origin.x + 2, y: upperY, z: prop.origin.z + 1 },
        clearanceHeightM: Number(Math.max(dims.clearanceHeightM * 1.05, 2.35 * reqScale).toFixed(2)),
      };
    }

    // Scale all existing furniture & add beds if household grew
    if (!prop.furnitureItems) prop.furnitureItems = [];
    for (const item of prop.furnitureItems) {
      item.scaleFactor = reqScale;
      if (item.kind === 'bed') {
        item.lengthM = Number(Math.max(dims.bedMinLengthM, 2.05 * reqScale).toFixed(2));
        item.widthM = Number((1.05 * reqScale).toFixed(2));
        item.heightM = Number((0.62 * reqScale).toFixed(2));
      } else {
        item.lengthM = Number((1.45 * reqScale).toFixed(2));
        item.widthM = Number((1.1 * reqScale).toFixed(2));
        item.heightM = Number((0.85 * reqScale).toFixed(2));
      }
    }
    let bedCount = prop.furnitureItems.filter((f) => f.kind === 'bed').length;
    while (bedCount < Math.min(8, residentCount)) {
      bedCount++;
      prop.furnitureItems.push({
        id: `${prop.id}_bed_${bedCount}`,
        kind: 'bed',
        roomId: prop.rooms[0]?.id ?? 'r_parent',
        x: prop.origin.x + 1 + (bedCount % Math.max(1, prop.width - 2)),
        y: reqStories >= 2 && bedCount > 2 ? upperY : prop.origin.y,
        z: prop.origin.z + 1,
        scaleFactor: reqScale,
        widthM: Number((1.05 * reqScale).toFixed(2)),
        lengthM: Number(Math.max(dims.bedMinLengthM, 2.05 * reqScale).toFixed(2)),
        heightM: Number((0.62 * reqScale).toFixed(2)),
        occupantId: null,
      });
    }

    // Sync ModularConstructionSystem components if attached
    if (modular) {
      const comps = modular.getPropertyComponents(prop.id);
      for (const c of comps) {
        if (c.kind === 'door_hinged') {
          c.heightM = prop.doorHeightM;
          c.widthM = prop.doorWidthM;
        } else if (c.kind === 'furniture_bed') {
          c.lengthM = Number(Math.max(dims.bedMinLengthM, 2.05 * reqScale).toFixed(2));
          c.widthM = Number((1.05 * reqScale).toFixed(2));
        } else if (c.kind === 'staircase' && prop.stairPos) {
          c.heightM = prop.stairPos.clearanceHeightM;
          c.widthM = Number((1.2 * reqScale).toFixed(2));
        }
      }
    }

    this.interactionTelemetry.scaleExpansions++;
    history?.record({
      tick,
      day,
      category: 'housing',
      title: `Home Scaled: ${prop.name} (${reqScale.toFixed(2)}×)`,
      description: `${prop.name} was structurally adapted to ${reqScale.toFixed(2)}× scale (${prop.doorHeightM}m doorway, ${reqStories} story, ${bedCount} scaled beds) for its residents.`,
      householdId: prop.ownerHouseholdId ?? undefined,
      location: { ...prop.origin },
    });

    return {
      adapted: true,
      newScaleFactor: reqScale,
      newStories: reqStories,
      reason: `Adapted ${prop.name} to ${reqScale.toFixed(2)}× scale and ${reqStories} stories.`,
    };
  }

  public assignBed(propertyId: string, agentId: string): { ok: boolean; roomId?: string } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop || !prop.completed) return { ok: false };
    if (!prop.bedOccupants) prop.bedOccupants = {};
    if (prop.bedOccupants[agentId]) {
      return { ok: true, roomId: prop.bedOccupants[agentId] };
    }
    const countsByRoom: Record<string, number> = {};
    for (const rid of Object.values(prop.bedOccupants)) {
      countsByRoom[rid] = (countsByRoom[rid] ?? 0) + 1;
    }
    const bedroom =
      prop.rooms.find(
        (r) =>
          (r.type === 'parent_bedroom' || r.type === 'child_bedroom' || r.type === 'guest_room' || r.type === 'living_area') &&
          (countsByRoom[r.id] ?? 0) < Math.max(1, r.capacity)
      ) ?? prop.rooms[0];
    if (!bedroom) return { ok: false };
    prop.bedOccupants[agentId] = bedroom.id;
    return { ok: true, roomId: bedroom.id };
  }

  public releaseBed(propertyId: string, agentId: string): void {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (prop?.bedOccupants && prop.bedOccupants[agentId]) {
      delete prop.bedOccupants[agentId];
    }
  }

  public getRoomOccupancySummary(propertyId: string): { occupiedBeds: number; totalBeds: number; doorOpen: boolean } {
    const prop = this.properties.find((p) => p.id === propertyId);
    if (!prop) return { occupiedBeds: 0, totalBeds: 0, doorOpen: false };
    const totalBeds = prop.rooms.reduce((s, r) => s + r.capacity, 0);
    const occupiedBeds = prop.bedOccupants ? Object.keys(prop.bedOccupants).length : 0;
    return { occupiedBeds, totalBeds, doorOpen: Boolean(prop.doorOpen) };
  }

  public exportState(): SerializedHousingState {
    return {
      properties: JSON.parse(JSON.stringify(this.properties)),
      transactions: JSON.parse(JSON.stringify(this.transactions)),
      nextPropSeq: this.nextPropSeq,
      nextTxSeq: this.nextTxSeq,
      interactionTelemetry: { ...this.interactionTelemetry },
    };
  }

  public importState(
    data: SerializedHousingState | null | undefined,
    starterShelter: ShelterBlueprint | null | undefined
  ): void {
    if (!data) {
      this.properties = [];
      this.transactions = [];
      if (starterShelter) {
        this.adoptStarterShelter(starterShelter);
      }
      return;
    }
    this.properties = JSON.parse(JSON.stringify(data.properties ?? []));
    for (const p of this.properties) {
      this.ensurePhysicalLayout(p);
    }
    this.transactions = JSON.parse(JSON.stringify(data.transactions ?? []));
    this.nextPropSeq = Number(data.nextPropSeq ?? this.properties.length + 1);
    this.nextTxSeq = Number(data.nextTxSeq ?? this.transactions.length + 1);
    if (data.interactionTelemetry) {
      this.interactionTelemetry = {
        doorsOpened: Number(data.interactionTelemetry.doorsOpened ?? 0),
        doorsClosed: Number(data.interactionTelemetry.doorsClosed ?? 0),
        bedsUsed: Number(data.interactionTelemetry.bedsUsed ?? 0),
        stairsTraversed: Number(data.interactionTelemetry.stairsTraversed ?? 0),
        laddersClimbed: Number(data.interactionTelemetry.laddersClimbed ?? 0),
        furnitureUsed: Number(data.interactionTelemetry.furnitureUsed ?? 0),
        sizeRejections: Number(data.interactionTelemetry.sizeRejections ?? 0),
        scaleExpansions: Number(data.interactionTelemetry.scaleExpansions ?? 0),
      };
    }
    if (starterShelter) {
      this.adoptStarterShelter(starterShelter);
    }
  }
}
