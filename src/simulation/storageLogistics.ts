/**
 * Dynamic Expandable Storage, Physical Containers & Wish Reward Escrow System.
 *
 * Removes arbitrary fixed storage bottlenecks while enforcing strict mass conservation:
 * - Portable containers (baskets, sacks, crates, chests, barrels) & structural facilities
 *   (root cellars, granaries, silos, warehouses, fuel depots, powered cold storage, hazmat vaults).
 * - Sims detect capacity pressure and autonomously construct/upgrade/reorganize storage.
 * - Atomic container relocation preserves exact contents, ownership, condition & history.
 * - Wish Reward Escrow guarantees accepted Wish Council care packages NEVER vanish or
 *   fail silently when storage is full; remainders persist cleanly until delivered.
 */

import { MaterialId, computeItemMassKg, getMaterial } from './materials';
import {
  Inventory,
  addItemToInventory,
  createInventory,
  getInventoryMassKg,
  getItemCount,
  removeItemFromInventory,
  transferItem,
} from './inventory';
import type { HistoryLog } from './history';

export type StorageContainerKind =
  | 'basket'
  | 'sack'
  | 'crate'
  | 'chest'
  | 'barrel'
  | 'root_cellar'
  | 'granary'
  | 'silo'
  | 'warehouse'
  | 'fuel_depot'
  | 'cold_storage'
  | 'hazmat_vault';

export type StorageOwnershipScope = 'household' | 'clan' | 'shared_town' | 'public';

export interface StorageContainerSpec {
  kind: StorageContainerKind;
  name: string;
  capacityKg: number;
  portable: boolean;
  dimensionsM: { w: number; d: number; h: number };
  spoilageMultiplier: number; // < 1 slows food spoilage
  moistureProtection: number; // 0..1
  fireRisk: number; // 0..1
  requiresPower: boolean;
  requiredMaterials: Array<{ materialId: MaterialId; quantity: number }>;
  requiredKnowledgeIds: string[];
  specialization: 'general' | 'food' | 'grain' | 'fuel' | 'cold' | 'hazardous';
}

export const STORAGE_CONTAINER_CATALOG: Record<StorageContainerKind, StorageContainerSpec> = {
  basket: {
    kind: 'basket',
    name: 'Woven Basket',
    capacityKg: 45,
    portable: true,
    dimensionsM: { w: 0.55, d: 0.55, h: 0.45 },
    spoilageMultiplier: 0.96,
    moistureProtection: 0.25,
    fireRisk: 0.75,
    requiresPower: false,
    requiredMaterials: [{ materialId: MaterialId.BRANCHES, quantity: 3 }],
    requiredKnowledgeIds: [],
    specialization: 'general',
  },
  sack: {
    kind: 'sack',
    name: 'Fiber Sack',
    capacityKg: 35,
    portable: true,
    dimensionsM: { w: 0.45, d: 0.45, h: 0.65 },
    spoilageMultiplier: 0.94,
    moistureProtection: 0.3,
    fireRisk: 0.8,
    requiresPower: false,
    requiredMaterials: [{ materialId: MaterialId.LEAVES, quantity: 4 }],
    requiredKnowledgeIds: [],
    specialization: 'grain',
  },
  crate: {
    kind: 'crate',
    name: 'Timber Storage Crate',
    capacityKg: 140,
    portable: true,
    dimensionsM: { w: 1.0, d: 0.8, h: 0.8 },
    spoilageMultiplier: 0.9,
    moistureProtection: 0.55,
    fireRisk: 0.6,
    requiresPower: false,
    requiredMaterials: [{ materialId: MaterialId.WOOD, quantity: 3 }],
    requiredKnowledgeIds: [],
    specialization: 'general',
  },
  chest: {
    kind: 'chest',
    name: 'Reinforced Chest',
    capacityKg: 200,
    portable: true,
    dimensionsM: { w: 1.15, d: 0.7, h: 0.75 },
    spoilageMultiplier: 0.86,
    moistureProtection: 0.72,
    fireRisk: 0.45,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 3 },
      { materialId: MaterialId.IRON_INGOT, quantity: 1 },
    ],
    requiredKnowledgeIds: ['timber_framing'],
    specialization: 'general',
  },
  barrel: {
    kind: 'barrel',
    name: 'Sealed Wooden Barrel',
    capacityKg: 180,
    portable: true,
    dimensionsM: { w: 0.7, d: 0.7, h: 1.05 },
    spoilageMultiplier: 0.76,
    moistureProtection: 0.85,
    fireRisk: 0.5,
    requiresPower: false,
    requiredMaterials: [{ materialId: MaterialId.TIMBER_PLANK, quantity: 3 }],
    requiredKnowledgeIds: ['timber_framing'],
    specialization: 'food',
  },
  root_cellar: {
    kind: 'root_cellar',
    name: 'Stone Root Cellar',
    capacityKg: 650,
    portable: false,
    dimensionsM: { w: 3.0, d: 3.0, h: 2.2 },
    spoilageMultiplier: 0.52,
    moistureProtection: 0.88,
    fireRisk: 0.12,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.RAW_STONE, quantity: 8 },
      { materialId: MaterialId.WOOD, quantity: 4 },
    ],
    requiredKnowledgeIds: ['stone_masonry'],
    specialization: 'food',
  },
  granary: {
    kind: 'granary',
    name: 'Raised Timber Granary',
    capacityKg: 1600,
    portable: false,
    dimensionsM: { w: 4.5, d: 4.5, h: 3.6 },
    spoilageMultiplier: 0.58,
    moistureProtection: 0.9,
    fireRisk: 0.42,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 10 },
      { materialId: MaterialId.STONE_BRICK, quantity: 6 },
    ],
    requiredKnowledgeIds: ['timber_framing', 'agriculture_basics'],
    specialization: 'grain',
  },
  silo: {
    kind: 'silo',
    name: 'Masonry Grain Silo',
    capacityKg: 3200,
    portable: false,
    dimensionsM: { w: 4.2, d: 4.2, h: 7.2 },
    spoilageMultiplier: 0.5,
    moistureProtection: 0.94,
    fireRisk: 0.16,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.CONCRETE, quantity: 10 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 4 },
    ],
    requiredKnowledgeIds: ['stone_masonry', 'metallurgy_steel'],
    specialization: 'grain',
  },
  warehouse: {
    kind: 'warehouse',
    name: 'Logistics Warehouse',
    capacityKg: 4800,
    portable: false,
    dimensionsM: { w: 7.5, d: 6.0, h: 4.6 },
    spoilageMultiplier: 0.78,
    moistureProtection: 0.9,
    fireRisk: 0.25,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.TIMBER_PLANK, quantity: 14 },
      { materialId: MaterialId.STONE_BRICK, quantity: 10 },
    ],
    requiredKnowledgeIds: ['timber_framing', 'stone_masonry'],
    specialization: 'general',
  },
  fuel_depot: {
    kind: 'fuel_depot',
    name: 'Industrial Fuel Depot',
    capacityKg: 3600,
    portable: false,
    dimensionsM: { w: 5.5, d: 5.0, h: 3.8 },
    spoilageMultiplier: 1.0,
    moistureProtection: 0.95,
    fireRisk: 0.35,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 10 },
      { materialId: MaterialId.CONCRETE, quantity: 8 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel'],
    specialization: 'fuel',
  },
  cold_storage: {
    kind: 'cold_storage',
    name: 'Powered Cold Storage Vault',
    capacityKg: 2600,
    portable: false,
    dimensionsM: { w: 5.2, d: 4.8, h: 3.5 },
    spoilageMultiplier: 0.16,
    moistureProtection: 0.96,
    fireRisk: 0.1,
    requiresPower: true,
    requiredMaterials: [
      { materialId: MaterialId.STEEL_INGOT, quantity: 8 },
      { materialId: MaterialId.COPPER_WIRE, quantity: 6 },
      { materialId: MaterialId.CONCRETE, quantity: 6 },
    ],
    requiredKnowledgeIds: ['electrical_generation', 'metallurgy_steel'],
    specialization: 'cold',
  },
  hazmat_vault: {
    kind: 'hazmat_vault',
    name: 'Sealed Hazardous Materials Vault',
    capacityKg: 2000,
    portable: false,
    dimensionsM: { w: 4.4, d: 4.4, h: 3.2 },
    spoilageMultiplier: 0.8,
    moistureProtection: 0.98,
    fireRisk: 0.05,
    requiresPower: false,
    requiredMaterials: [
      { materialId: MaterialId.CONCRETE, quantity: 12 },
      { materialId: MaterialId.STEEL_INGOT, quantity: 8 },
    ],
    requiredKnowledgeIds: ['metallurgy_steel'],
    specialization: 'hazardous',
  },
};

export interface StorageContainer {
  id: string;
  kind: StorageContainerKind;
  name: string;
  clanId: string;
  householdId: string | null;
  sharedTownId: string | null;
  ownershipScope: StorageOwnershipScope;
  x: number;
  y: number;
  z: number;
  dimensionsM: { w: number; d: number; h: number };
  portable: boolean;
  inventory: Inventory;
  upgradeLevel: number;
  condition: number; // 0..100
  spoilageMultiplier: number;
  moistureProtection: number;
  fireRisk: number;
  requiresPower: boolean;
  powered: boolean;
  reservedSpaceKg: number;
  builtDay: number;
  relocationCount: number;
  historyNotes: string[];
}

export interface EscrowedWishItem {
  materialId: MaterialId;
  quantity: number;
}

export interface WishRewardEscrowEntry {
  id: string;
  wishId: string | null;
  clanId: string | null;
  recipientLabel: string;
  items: EscrowedWishItem[];
  originalTotalUnits: number;
  deliveredUnits: number;
  createdDay: number;
  lastAttemptDay: number;
  status: 'escrowed' | 'partially_delivered' | 'delivered';
  reason: string;
}

export interface StorageLogisticsSummary {
  totalContainers: number;
  totalCapacityKg: number;
  totalUsedMassKg: number;
  utilizationRatio: number;
  warehousesAndGranaries: number;
  coldStorageCount: number;
  activeEscrowEntries: number;
  totalEscrowedUnits: number;
  totalEscrowDeliveriesCompleted: number;
  autoExpansionsCompleted: number;
  relocationsCompleted: number;
  byClan: Record<string, { containers: number; capacityKg: number; usedKg: number; utilization: number; escrowedUnits: number }>;
}

export interface SerializedStorageLogisticsState {
  containers: StorageContainer[];
  escrowQueue: WishRewardEscrowEntry[];
  nextContainerSeq: number;
  nextEscrowSeq: number;
  autoExpansionsCompleted: number;
  relocationsCompleted: number;
  totalEscrowDeliveriesCompleted: number;
}

export class StorageLogisticsSystem {
  public containers: StorageContainer[] = [];
  public escrowQueue: WishRewardEscrowEntry[] = [];
  private nextContainerSeq = 1;
  private nextEscrowSeq = 1;
  public autoExpansionsCompleted = 0;
  public relocationsCompleted = 0;
  public totalEscrowDeliveriesCompleted = 0;

  /** Constructs a physical storage container/facility consuming real materials & verifying knowledge. */
  public buildContainer(params: {
    kind: StorageContainerKind;
    clanId: string;
    householdId?: string | null;
    sharedTownId?: string | null;
    ownershipScope?: StorageOwnershipScope;
    x: number;
    y: number;
    z: number;
    materialSource: Inventory;
    clanKnowledgeIds?: Set<string>;
    day: number;
    tick?: number;
    history?: HistoryLog;
    name?: string;
  }): { ok: boolean; container?: StorageContainer; reason: string } {
    const spec = STORAGE_CONTAINER_CATALOG[params.kind];
    if (!spec) return { ok: false, reason: `Unknown storage type ${params.kind}.` };

    if (params.clanKnowledgeIds) {
      for (const reqK of spec.requiredKnowledgeIds) {
        if (!params.clanKnowledgeIds.has(reqK)) {
          return { ok: false, reason: `Missing required knowledge: ${reqK}.` };
        }
      }
    }

    // Verify all materials exist before deducting any (atomic!)
    for (const req of spec.requiredMaterials) {
      if (getItemCount(params.materialSource, req.materialId) < req.quantity) {
        return {
          ok: false,
          reason: `Insufficient ${getMaterial(req.materialId).name} (need ${req.quantity}).`,
        };
      }
    }
    for (const req of spec.requiredMaterials) {
      removeItemFromInventory(params.materialSource, req.materialId, req.quantity);
    }

    const id = `stor_${this.nextContainerSeq++}`;
    const container: StorageContainer = {
      id,
      kind: spec.kind,
      name: params.name ?? `${spec.name} #${this.nextContainerSeq - 1}`,
      clanId: params.clanId,
      householdId: params.householdId ?? null,
      sharedTownId: params.sharedTownId ?? null,
      ownershipScope: params.ownershipScope ?? (params.sharedTownId ? 'shared_town' : params.householdId ? 'household' : 'clan'),
      x: Math.round(params.x),
      y: Math.round(params.y),
      z: Math.round(params.z),
      dimensionsM: { ...spec.dimensionsM },
      portable: spec.portable,
      inventory: createInventory(spec.capacityKg),
      upgradeLevel: 1,
      condition: 100,
      spoilageMultiplier: spec.spoilageMultiplier,
      moistureProtection: spec.moistureProtection,
      fireRisk: spec.fireRisk,
      requiresPower: spec.requiresPower,
      powered: !spec.requiresPower,
      reservedSpaceKg: 0,
      builtDay: params.day,
      relocationCount: 0,
      historyNotes: [`Constructed on Day ${params.day}`],
    };

    this.containers.push(container);

    if (!spec.portable && params.history) {
      params.history.record({
        tick: params.tick ?? 0,
        day: params.day,
        category: 'housing',
        title: `Built ${container.name}`,
        description: `Constructed a ${spec.name} (${spec.capacityKg} kg capacity) to expand settlement storage logistics.`,
        clanId: params.clanId,
        householdId: params.householdId ?? undefined,
        location: { x: container.x, y: container.y, z: container.z },
      });
    }

    return { ok: true, container, reason: `Constructed ${container.name}.` };
  }

  /** Expands an existing container's physical capacity using real timber/stone/steel without losing items. */
  public upgradeContainer(params: {
    containerId: string;
    materialSource: Inventory;
    day: number;
  }): { ok: boolean; newCapacityKg: number; reason: string } {
    const c = this.containers.find((x) => x.id === params.containerId);
    if (!c) return { ok: false, newCapacityKg: 0, reason: 'Container not found.' };
    if (c.upgradeLevel >= 5) {
      return { ok: false, newCapacityKg: c.inventory.maxCapacityKg, reason: 'Container already at maximum expansion tier.' };
    }

    const mat =
      getItemCount(params.materialSource, MaterialId.TIMBER_PLANK) >= 3
        ? MaterialId.TIMBER_PLANK
        : getItemCount(params.materialSource, MaterialId.WOOD) >= 4
        ? MaterialId.WOOD
        : getItemCount(params.materialSource, MaterialId.STONE_BRICK) >= 3
        ? MaterialId.STONE_BRICK
        : null;
    if (!mat) {
      return { ok: false, newCapacityKg: c.inventory.maxCapacityKg, reason: 'Need timber or stone to expand storage.' };
    }
    const cost = mat === MaterialId.WOOD ? 4 : 3;
    removeItemFromInventory(params.materialSource, mat, cost);

    const addedKg = Math.round(c.inventory.maxCapacityKg * 0.5);
    c.inventory.maxCapacityKg += addedKg;
    c.upgradeLevel += 1;
    c.condition = Math.min(100, c.condition + 15);
    c.historyNotes.push(`Expanded +${addedKg}kg to Lv.${c.upgradeLevel} on Day ${params.day}`);
    if (c.historyNotes.length > 12) c.historyNotes.shift();

    return { ok: true, newCapacityKg: c.inventory.maxCapacityKg, reason: `Expanded storage by +${addedKg} kg.` };
  }

  /**
   * Relocates a container atomically, preserving 100% of contents, ownership, condition & history.
   * Non-portable structural facilities require heavy equipment (hoist/crane/vehicle).
   */
  public relocateContainer(params: {
    containerId: string;
    targetX: number;
    targetY: number;
    targetZ: number;
    hasHeavyLiftEquipment?: boolean;
    day: number;
  }): { ok: boolean; reason: string } {
    const c = this.containers.find((x) => x.id === params.containerId);
    if (!c) return { ok: false, reason: 'Container not found.' };
    if (!c.portable && !params.hasHeavyLiftEquipment) {
      return { ok: false, reason: `${c.name} is fixed/heavy and requires heavy lifting or hauling equipment to relocate.` };
    }
    c.x = Math.round(params.targetX);
    c.y = Math.round(params.targetY);
    c.z = Math.round(params.targetZ);
    c.relocationCount += 1;
    this.relocationsCompleted += 1;
    c.historyNotes.push(`Relocated to (${c.x}, ${c.z}) on Day ${params.day}`);
    if (c.historyNotes.length > 12) c.historyNotes.shift();
    return { ok: true, reason: `Relocated ${c.name} cleanly with all contents preserved.` };
  }

  /** Atomic conserved transfer between two physical storage containers. */
  public transferBetweenContainers(
    fromContainerId: string,
    toContainerId: string,
    materialId: MaterialId,
    qty: number
  ): number {
    const from = this.containers.find((c) => c.id === fromContainerId);
    const to = this.containers.find((c) => c.id === toContainerId);
    if (!from || !to || from.id === to.id) return 0;
    return transferItem(from.inventory, to.inventory, materialId, qty);
  }

  /**
   * Deposits items across primary inventories + all owned clan/household containers.
   * Returns exact quantities deposited vs undelivered remainder (zero duplication or loss).
   */
  public depositAcrossAvailableStorage(params: {
    clanId: string | null;
    items: Array<{ materialId: MaterialId; quantity: number }>;
    primaryInventories: Inventory[];
  }): {
    depositedByMaterial: Array<{ materialId: MaterialId; quantity: number }>;
    remainderByMaterial: Array<{ materialId: MaterialId; quantity: number }>;
    totalDeposited: number;
    totalRemainder: number;
  } {
    const clanContainers = params.clanId
      ? this.containers.filter((c) => c.clanId === params.clanId && c.condition > 10)
      : this.containers.filter((c) => c.condition > 10);

    const targets: Inventory[] = [
      ...params.primaryInventories,
      ...clanContainers.map((c) => c.inventory),
    ];

    const depositedByMaterial: Array<{ materialId: MaterialId; quantity: number }> = [];
    const remainderByMaterial: Array<{ materialId: MaterialId; quantity: number }> = [];
    let totalDeposited = 0;
    let totalRemainder = 0;

    for (const item of params.items) {
      if (item.quantity <= 0) continue;
      let remaining = item.quantity;
      let deposited = 0;
      for (const inv of targets) {
        if (remaining <= 0) break;
        const added = addItemToInventory(inv, item.materialId, remaining, 1.0);
        deposited += added;
        remaining -= added;
      }
      if (deposited > 0) {
        depositedByMaterial.push({ materialId: item.materialId, quantity: deposited });
        totalDeposited += deposited;
      }
      if (remaining > 0) {
        remainderByMaterial.push({ materialId: item.materialId, quantity: remaining });
        totalRemainder += remaining;
      }
    }

    return { depositedByMaterial, remainderByMaterial, totalDeposited, totalRemainder };
  }

  /**
   * Enqueues undelivered Wish Council care-package items into persistent atomic escrow
   * so full storage NEVER discards or loses an accepted benefactor reward.
   */
  public enqueueWishEscrow(params: {
    wishId?: string | null;
    clanId: string | null;
    recipientLabel: string;
    items: EscrowedWishItem[];
    day: number;
    reason: string;
  }): WishRewardEscrowEntry {
    const clean = params.items.filter((i) => i.quantity > 0).map((i) => ({ ...i }));
    const total = clean.reduce((s, i) => s + i.quantity, 0);
    const entry: WishRewardEscrowEntry = {
      id: `escrow_${this.nextEscrowSeq++}`,
      wishId: params.wishId ?? null,
      clanId: params.clanId,
      recipientLabel: params.recipientLabel,
      items: clean,
      originalTotalUnits: total,
      deliveredUnits: 0,
      createdDay: params.day,
      lastAttemptDay: params.day,
      status: 'escrowed',
      reason: params.reason,
    };
    this.escrowQueue.push(entry);
    return entry;
  }

  /**
   * Attempts atomic delivery of all pending escrowed wish rewards as storage space becomes available.
   */
  public drainEscrow(params: {
    getPrimaryInventories: (clanId: string | null) => Inventory[];
    day: number;
    tick: number;
    history?: HistoryLog;
    onItemsDelivered?: (materialId: MaterialId, qty: number) => void;
  }): { unitsDeliveredNow: number; entriesCompleted: number } {
    let unitsDeliveredNow = 0;
    let entriesCompleted = 0;

    for (const entry of this.escrowQueue) {
      if (entry.status === 'delivered' || entry.items.length === 0) continue;
      entry.lastAttemptDay = params.day;
      const primaries = params.getPrimaryInventories(entry.clanId);
      const dep = this.depositAcrossAvailableStorage({
        clanId: entry.clanId,
        items: entry.items,
        primaryInventories: primaries,
      });

      if (dep.totalDeposited > 0) {
        for (const d of dep.depositedByMaterial) {
          params.onItemsDelivered?.(d.materialId, d.quantity);
        }
        entry.deliveredUnits += dep.totalDeposited;
        entry.items = dep.remainderByMaterial;
        unitsDeliveredNow += dep.totalDeposited;

        if (entry.items.length === 0) {
          entry.status = 'delivered';
          entriesCompleted += 1;
          this.totalEscrowDeliveriesCompleted += 1;
          params.history?.record({
            tick: params.tick,
            day: params.day,
            category: 'intervention',
            title: `Escrowed Care Package Delivered (${entry.recipientLabel})`,
            description: `Completed delivery of all ${entry.originalTotalUnits} escrowed reward units after storage capacity opened.`,
            clanId: entry.clanId ?? undefined,
          });
        } else {
          entry.status = 'partially_delivered';
        }
      }
    }

    return { unitsDeliveredNow, entriesCompleted };
  }

  /** Returns best food spoilage protection factor available for a clan (powered cold storage -> root cellar -> default 1.0). */
  public getClanSpoilageProtectionFactor(clanId: string): number {
    let best = 1.0;
    for (const c of this.containers) {
      if (c.clanId !== clanId || c.condition < 30) continue;
      if (c.requiresPower && !c.powered) continue;
      if (c.spoilageMultiplier < best) best = c.spoilageMultiplier;
    }
    return best;
  }

  /**
   * Periodic autonomous storage capacity pressure check & escrow delivery drain.
   * When clan storage exceeds 82% utilization (or has escrowed deliveries waiting),
   * Sims build new crates/granaries/warehouses from real materials or expand existing containers.
   */
  public stepStorageLogistics(params: {
    clans: Array<{ id: string; territoryCenter: { x: number; z: number } }>;
    stockpileByClan: Map<string, { inventory: Inventory; position: { x: number; y: number; z: number } }>;
    clanKnowledgeIds: (clanId: string) => Set<string>;
    clanHasPower: (clanId: string) => boolean;
    day: number;
    tick: number;
    dtDays: number;
    history?: HistoryLog;
    onItemsDelivered?: (materialId: MaterialId, qty: number) => void;
  }): { expandedCount: number; escrowUnitsDelivered: number } {
    let expandedCount = 0;

    // Update powered flags & very gentle wear
    for (const c of this.containers) {
      if (c.requiresPower) {
        c.powered = params.clanHasPower(c.clanId);
      }
      if (!c.portable && params.dtDays > 0) {
        c.condition = Math.max(25, Number((c.condition - 0.015 * params.dtDays).toFixed(2)));
      }
    }

    // Check capacity pressure per clan
    for (const clan of params.clans) {
      const sp = params.stockpileByClan.get(clan.id);
      if (!sp) continue;

      const clanContainers = this.containers.filter((c) => c.clanId === clan.id);
      let capKg = sp.inventory.maxCapacityKg;
      let usedKg = getInventoryMassKg(sp.inventory);
      for (const c of clanContainers) {
        capKg += c.inventory.maxCapacityKg;
        usedKg += getInventoryMassKg(c.inventory);
      }
      const hasWaitingEscrow = this.escrowQueue.some((e) => e.clanId === clan.id && e.status !== 'delivered');
      const utilization = usedKg / Math.max(1, capKg);

      if (utilization >= 0.72 || hasWaitingEscrow) {
        const knows = params.clanKnowledgeIds(clan.id);
        const offsetAngle = (clanContainers.length * 1.15) % (Math.PI * 2);
        const dist = 4 + (clanContainers.length % 4) * 2;
        const cx = sp.position.x + Math.round(Math.cos(offsetAngle) * dist);
        const cz = sp.position.z + Math.round(Math.sin(offsetAngle) * dist);

        // Prefer building progressive storage tier matching available knowledge & real materials
        const candidateKinds: StorageContainerKind[] = ['warehouse', 'granary', 'silo', 'root_cellar', 'cold_storage', 'fuel_depot', 'crate', 'barrel', 'sack', 'basket'];
        let built = false;
        for (const kind of candidateKinds) {
          const res = this.buildContainer({
            kind,
            clanId: clan.id,
            x: cx,
            y: sp.position.y,
            z: cz,
            materialSource: sp.inventory,
            clanKnowledgeIds: knows,
            day: params.day,
            tick: params.tick,
            history: params.history,
          });
          if (res.ok) {
            expandedCount++;
            this.autoExpansionsCompleted++;
            built = true;
            break;
          }
        }
        // Fallback: upgrade an existing container if materials permit
        if (!built && clanContainers.length > 0) {
          const upTarget = clanContainers.find((c) => c.upgradeLevel < 5);
          if (upTarget) {
            const up = this.upgradeContainer({
              containerId: upTarget.id,
              materialSource: sp.inventory,
              day: params.day,
            });
            if (up.ok) {
              expandedCount++;
              this.autoExpansionsCompleted++;
            }
          }
        }
      }
    }

    const drain = this.drainEscrow({
      getPrimaryInventories: (clanId) => {
        if (!clanId) return Array.from(params.stockpileByClan.values()).map((v) => v.inventory);
        const sp = params.stockpileByClan.get(clanId);
        return sp ? [sp.inventory] : [];
      },
      day: params.day,
      tick: params.tick,
      history: params.history,
      onItemsDelivered: params.onItemsDelivered,
    });

    return { expandedCount, escrowUnitsDelivered: drain.unitsDeliveredNow };
  }

  public getSummary(stockpiles?: Array<{ clanId?: string | null; inventory: Inventory }>): StorageLogisticsSummary {
    let totalCapacityKg = 0;
    let totalUsedMassKg = 0;
    let warehousesAndGranaries = 0;
    let coldStorageCount = 0;
    const byClan: StorageLogisticsSummary['byClan'] = {};

    const ensureClan = (cid: string) => {
      if (!byClan[cid]) byClan[cid] = { containers: 0, capacityKg: 0, usedKg: 0, utilization: 0, escrowedUnits: 0 };
      return byClan[cid];
    };

    if (stockpiles) {
      for (const sp of stockpiles) {
        const cid = sp.clanId ?? 'unassigned';
        const c = ensureClan(cid);
        const cap = sp.inventory.maxCapacityKg;
        const used = getInventoryMassKg(sp.inventory);
        totalCapacityKg += cap;
        totalUsedMassKg += used;
        c.capacityKg += cap;
        c.usedKg += used;
      }
    }

    for (const cont of this.containers) {
      const c = ensureClan(cont.clanId);
      const cap = cont.inventory.maxCapacityKg;
      const used = getInventoryMassKg(cont.inventory);
      totalCapacityKg += cap;
      totalUsedMassKg += used;
      c.containers += 1;
      c.capacityKg += cap;
      c.usedKg += used;
      if (cont.kind === 'warehouse' || cont.kind === 'granary' || cont.kind === 'silo' || cont.kind === 'fuel_depot') {
        warehousesAndGranaries++;
      }
      if (cont.kind === 'cold_storage') coldStorageCount++;
    }

    let activeEscrowEntries = 0;
    let totalEscrowedUnits = 0;
    for (const e of this.escrowQueue) {
      if (e.status === 'delivered') continue;
      activeEscrowEntries++;
      const rem = e.items.reduce((s, i) => s + i.quantity, 0);
      totalEscrowedUnits += rem;
      if (e.clanId) {
        ensureClan(e.clanId).escrowedUnits += rem;
      }
    }

    for (const entry of Object.values(byClan)) {
      entry.capacityKg = Number(entry.capacityKg.toFixed(1));
      entry.usedKg = Number(entry.usedKg.toFixed(1));
      entry.utilization = Number((entry.usedKg / Math.max(1, entry.capacityKg)).toFixed(3));
    }

    return {
      totalContainers: this.containers.length,
      totalCapacityKg: Number(totalCapacityKg.toFixed(1)),
      totalUsedMassKg: Number(totalUsedMassKg.toFixed(1)),
      utilizationRatio: Number((totalUsedMassKg / Math.max(1, totalCapacityKg)).toFixed(3)),
      warehousesAndGranaries,
      coldStorageCount,
      activeEscrowEntries,
      totalEscrowedUnits,
      totalEscrowDeliveriesCompleted: this.totalEscrowDeliveriesCompleted,
      autoExpansionsCompleted: this.autoExpansionsCompleted,
      relocationsCompleted: this.relocationsCompleted,
      byClan,
    };
  }

  public exportState(): SerializedStorageLogisticsState {
    return {
      containers: JSON.parse(JSON.stringify(this.containers)),
      escrowQueue: JSON.parse(JSON.stringify(this.escrowQueue)),
      nextContainerSeq: this.nextContainerSeq,
      nextEscrowSeq: this.nextEscrowSeq,
      autoExpansionsCompleted: this.autoExpansionsCompleted,
      relocationsCompleted: this.relocationsCompleted,
      totalEscrowDeliveriesCompleted: this.totalEscrowDeliveriesCompleted,
    };
  }

  public importState(data: SerializedStorageLogisticsState | null | undefined): void {
    if (!data) {
      this.containers = [];
      this.escrowQueue = [];
      this.nextContainerSeq = 1;
      this.nextEscrowSeq = 1;
      this.autoExpansionsCompleted = 0;
      this.relocationsCompleted = 0;
      this.totalEscrowDeliveriesCompleted = 0;
      return;
    }
    this.containers = Array.isArray(data.containers) ? JSON.parse(JSON.stringify(data.containers)) : [];
    this.escrowQueue = Array.isArray(data.escrowQueue) ? JSON.parse(JSON.stringify(data.escrowQueue)) : [];
    this.nextContainerSeq = Number(data.nextContainerSeq ?? this.containers.length + 1);
    this.nextEscrowSeq = Number(data.nextEscrowSeq ?? this.escrowQueue.length + 1);
    this.autoExpansionsCompleted = Number(data.autoExpansionsCompleted ?? 0);
    this.relocationsCompleted = Number(data.relocationsCompleted ?? 0);
    this.totalEscrowDeliveriesCompleted = Number(data.totalEscrowDeliveriesCompleted ?? 0);
  }
}

export function estimateItemsMassKg(items: Array<{ materialId: MaterialId; quantity: number }>): number {
  let sum = 0;
  for (const it of items) sum += computeItemMassKg(it.materialId, it.quantity);
  return Number(sum.toFixed(3));
}
