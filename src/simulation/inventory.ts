import { MaterialId, computeItemMassKg, isEdibleMaterial } from './materials';
import type { Vec3i } from './world';

export interface InventoryItem {
  materialId: MaterialId;
  quantity: number;
  /** 0..1 condition / freshness */
  condition: number;
}

export interface Inventory {
  items: InventoryItem[];
  maxCapacityKg: number;
}

export interface Stockpile {
  id: string;
  name: string;
  position: Vec3i;
  inventory: Inventory;
  clanId?: string | null;
  regionName?: string;
}

export interface ShelterBlueprintBlock {
  x: number;
  y: number;
  z: number;
  materialId: MaterialId;
  /** Material required in inventory/stockpile to build this voxel */
  costMaterialId: MaterialId;
  built: boolean;
}

export interface ShelterBlueprint {
  id: string;
  name: string;
  origin: Vec3i;
  blocks: ShelterBlueprintBlock[];
}

export interface SettlementTask {
  id: string;
  type: 'gather_food' | 'gather_wood' | 'gather_stone' | 'build_shelter';
  priority: number;
  targetQty: number;
  assignedToId: string | null;
}

export function createInventory(maxCapacityKg: number): Inventory {
  return {
    items: [],
    maxCapacityKg,
  };
}

export function getInventoryMassKg(inv: Inventory): number {
  let total = 0;
  for (const item of inv.items) {
    total += computeItemMassKg(item.materialId, item.quantity);
  }
  return Number(total.toFixed(3));
}

export function getItemCount(inv: Inventory, materialId: MaterialId): number {
  let total = 0;
  for (const item of inv.items) {
    if (item.materialId === materialId) total += item.quantity;
  }
  return total;
}

export function getTotalEdibleCount(inv: Inventory): number {
  let total = 0;
  for (const item of inv.items) {
    if (isEdibleMaterial(item.materialId)) total += item.quantity;
  }
  return total;
}

export function findFirstEdible(inv: Inventory): InventoryItem | null {
  for (const item of inv.items) {
    if (item.quantity > 0 && isEdibleMaterial(item.materialId)) {
      return item;
    }
  }
  return null;
}

/**
 * Adds items while respecting carrying mass capacity.
 * Returns the exact quantity actually added (never duplicates or exceeds capacity).
 */
export function addItemToInventory(
  inv: Inventory,
  materialId: MaterialId,
  quantity: number,
  condition = 1.0
): number {
  if (quantity <= 0) return 0;
  const unitMass = Math.max(0.001, computeItemMassKg(materialId, 1));
  const currentMass = getInventoryMassKg(inv);
  const remainingMass = Math.max(0, inv.maxCapacityKg - currentMass);
  const maxFit = Math.floor((remainingMass + 0.0001) / unitMass);
  const toAdd = Math.min(quantity, maxFit);
  if (toAdd <= 0) return 0;

  const existing = inv.items.find((i) => i.materialId === materialId);
  if (existing) {
    const totalQty = existing.quantity + toAdd;
    existing.condition = Number(
      ((existing.condition * existing.quantity + condition * toAdd) / totalQty).toFixed(3)
    );
    existing.quantity = totalQty;
  } else {
    inv.items.push({
      materialId,
      quantity: toAdd,
      condition: Number(condition.toFixed(3)),
    });
  }
  return toAdd;
}

/**
 * Removes up to `quantity` of `materialId` from inventory.
 * Returns exact quantity removed.
 */
export function removeItemFromInventory(
  inv: Inventory,
  materialId: MaterialId,
  quantity: number
): number {
  if (quantity <= 0) return 0;
  const idx = inv.items.findIndex((i) => i.materialId === materialId);
  if (idx === -1) return 0;
  const item = inv.items[idx];
  const removed = Math.min(item.quantity, quantity);
  item.quantity -= removed;
  if (item.quantity <= 0) {
    inv.items.splice(idx, 1);
  }
  return removed;
}

/**
 * Atomically transfers items between inventories (e.g., agent <-> stockpile or agent <-> agent).
 * Guarantees strict conservation of mass and zero duplication.
 */
export function transferItem(
  from: Inventory,
  to: Inventory,
  materialId: MaterialId,
  requestedQty: number
): number {
  if (requestedQty <= 0) return 0;
  const available = getItemCount(from, materialId);
  if (available <= 0) return 0;
  const unitMass = Math.max(0.001, computeItemMassKg(materialId, 1));
  const targetRemaining = Math.max(0, to.maxCapacityKg - getInventoryMassKg(to));
  const maxFit = Math.floor((targetRemaining + 0.0001) / unitMass);
  const qty = Math.min(requestedQty, available, maxFit);
  if (qty <= 0) return 0;

  const existingFrom = from.items.find((i) => i.materialId === materialId);
  const cond = existingFrom ? existingFrom.condition : 1.0;

  const removed = removeItemFromInventory(from, materialId, qty);
  const added = addItemToInventory(to, materialId, removed, cond);
  // Safety rollback if partial
  if (added < removed) {
    addItemToInventory(from, materialId, removed - added, cond);
  }
  return added;
}

/**
 * Creates a grounded 5x5x3 communal starter shelter blueprint next to the founding stockpile.
 * Stone masonry corners/foundation + timber plank walls and roof with a clear doorway.
 */
export function createStarterShelterBlueprint(origin: Vec3i): ShelterBlueprint {
  const blocks: ShelterBlueprintBlock[] = [];
  const width = 5;
  const depth = 5;
  const wallHeight = 3;

  for (let dy = 0; dy < wallHeight; dy++) {
    for (let dz = 0; dz < depth; dz++) {
      for (let dx = 0; dx < width; dx++) {
        const isEdgeX = dx === 0 || dx === width - 1;
        const isEdgeZ = dz === 0 || dz === depth - 1;
        const isCorner = isEdgeX && isEdgeZ;

        // Doorway on the south/front edge center
        const isDoorway = dz === depth - 1 && dx === 2 && dy < 2;
        if (isDoorway) continue;

        if (dy < wallHeight - 1) {
          if (!isEdgeX && !isEdgeZ) continue; // Interior stays open
          const mat = isCorner || dy === 0 ? MaterialId.STONE_BRICK : MaterialId.TIMBER_PLANK;
          blocks.push({
            x: origin.x + dx,
            y: origin.y + dy,
            z: origin.z + dz,
            materialId: mat,
            costMaterialId: mat === MaterialId.STONE_BRICK ? MaterialId.RAW_STONE : MaterialId.WOOD,
            built: false,
          });
        } else {
          // Roof layer
          blocks.push({
            x: origin.x + dx,
            y: origin.y + dy,
            z: origin.z + dz,
            materialId: MaterialId.TIMBER_PLANK,
            costMaterialId: MaterialId.WOOD,
            built: false,
          });
        }
      }
    }
  }

  return {
    id: 'shelter_founding_hearth',
    name: 'Founding Shelter',
    origin,
    blocks,
  };
}
