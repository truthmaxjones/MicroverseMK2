/**
 * Physical Tools, Crafting Recipes, Production Chains & Workstations System (Phase D).
 *
 * - Every tool is a real persistent physical object with a stable ID, type, material,
 *   quality, durability, wear tracking, ownership/storage location, and real task capability bonuses.
 * - Tools are NOT invisible global flags: crafting consumes real materials, requires
 *   matching knowledge and (for advanced items) a physical workstation, and tools wear down
 *   with use and can be repaired using real materials.
 * - Supports multi-step production chains:
 *     logs -> planks/handles; plant fibers -> cordage -> fishing net;
 *     clay + fuel -> fired pottery vessel; stone + wood + cordage -> stone axe/hoe/knife/spear;
 *     wool -> woven cloth.
 */

import { MaterialId } from './materials';
import {
  Inventory,
  addItemToInventory,
  getItemCount,
  removeItemFromInventory,
  type Stockpile,
} from './inventory';
import type { Clan, Household } from './society';
import type { Inhabitant } from './inhabitants';
import type { KnowledgeId, KnowledgeSystem } from './knowledge';
import type { HistoryLog } from './history';
import { createPRNG, hashSeedString } from './noise';

export type ToolTypeId =
  | 'stone_axe'
  | 'stone_hoe'
  | 'stone_knife'
  | 'wooden_spear'
  | 'clay_pot'
  | 'woven_basket'
  | 'fishing_net'
  | 'wooden_cart'
  | 'copper_axe';

export type WorkstationKind = 'workbench' | 'kiln' | 'drying_rack';

export type ToolTaskDomain =
  | 'woodcutting'
  | 'farming'
  | 'mining'
  | 'cooking'
  | 'fishing'
  | 'hunting'
  | 'hauling'
  | 'crafting';

export interface ToolRecipeDef {
  id: ToolTypeId;
  name: string;
  materialLabel: string;
  requiredKnowledge: KnowledgeId[];
  requiredWorkstation?: WorkstationKind;
  ingredients: Array<{ materialId: MaterialId; quantity: number }>;
  maxDurability: number;
  taskDomain: ToolTaskDomain;
  /** Speed / yield multiplier when equipped for matching taskDomain (e.g. 1.45 = +45%) */
  efficiencyMultiplier: number;
  repairMaterial: MaterialId;
  description: string;
  colorHex: string;
}

export const TOOL_RECIPES: Record<ToolTypeId, ToolRecipeDef> = {
  stone_axe: {
    id: 'stone_axe',
    name: 'Hafted Stone Axe',
    materialLabel: 'Knapped Stone & Hardwood',
    requiredKnowledge: ['stone_knapping'],
    ingredients: [
      { materialId: MaterialId.RAW_STONE, quantity: 2 },
      { materialId: MaterialId.WOOD, quantity: 1 },
    ],
    maxDurability: 55,
    taskDomain: 'woodcutting',
    efficiencyMultiplier: 1.55,
    repairMaterial: MaterialId.RAW_STONE,
    description: 'Chipped stone blade lashed to a hardwood handle for efficient tree felling and timber splitting.',
    colorHex: '#8c9094',
  },
  stone_hoe: {
    id: 'stone_hoe',
    name: 'Stone Tilling Hoe',
    materialLabel: 'Flaked Stone & Timber',
    requiredKnowledge: ['stone_knapping', 'seed_cultivation'],
    ingredients: [
      { materialId: MaterialId.RAW_STONE, quantity: 1 },
      { materialId: MaterialId.WOOD, quantity: 2 },
    ],
    maxDurability: 60,
    taskDomain: 'farming',
    efficiencyMultiplier: 1.5,
    repairMaterial: MaterialId.WOOD,
    description: 'Angled stone-bladed hoe for breaking loam, weeding crop beds, and boosting harvest yields.',
    colorHex: '#7d6b57',
  },
  stone_knife: {
    id: 'stone_knife',
    name: 'Flaked Stone Knife',
    materialLabel: 'Knapped Stone & Fiber',
    requiredKnowledge: ['stone_knapping'],
    ingredients: [{ materialId: MaterialId.RAW_STONE, quantity: 1 }],
    maxDurability: 45,
    taskDomain: 'crafting',
    efficiencyMultiplier: 1.38,
    repairMaterial: MaterialId.RAW_STONE,
    description: 'Sharp-edged stone blade for skinning, fiber preparation, and woodwork.',
    colorHex: '#a3a8ad',
  },
  wooden_spear: {
    id: 'wooden_spear',
    name: 'Stone-Tipped Spear',
    materialLabel: 'Hardwood & Flaked Point',
    requiredKnowledge: ['stone_knapping', 'animal_observation'],
    ingredients: [
      { materialId: MaterialId.WOOD, quantity: 2 },
      { materialId: MaterialId.RAW_STONE, quantity: 1 },
    ],
    maxDurability: 42,
    taskDomain: 'hunting',
    efficiencyMultiplier: 1.5,
    repairMaterial: MaterialId.WOOD,
    description: 'Balanced thrusting and fishing spear tipped with a sharp knapped stone point.',
    colorHex: '#7a5738',
  },
  clay_pot: {
    id: 'clay_pot',
    name: 'Fired Cooking Pot',
    materialLabel: 'Kiln-Fired Alluvial Clay',
    requiredKnowledge: ['pottery_shaping', 'fire_making'],
    ingredients: [
      { materialId: MaterialId.CLAY, quantity: 2 },
      { materialId: MaterialId.FIREWOOD, quantity: 1 },
    ],
    maxDurability: 70,
    taskDomain: 'cooking',
    efficiencyMultiplier: 1.6,
    repairMaterial: MaterialId.CLAY,
    description: 'Heat-resistant ceramic cooking vessel unlocking boiled stews, broths, and clean food preservation.',
    colorHex: '#b86a43',
  },
  woven_basket: {
    id: 'woven_basket',
    name: 'Woven Carry Basket',
    materialLabel: 'Braided Reeds & Fiber',
    requiredKnowledge: ['fiber_cordage'],
    ingredients: [{ materialId: MaterialId.PLANT_FIBER, quantity: 2 }],
    maxDurability: 50,
    taskDomain: 'hauling',
    efficiencyMultiplier: 1.4,
    repairMaterial: MaterialId.PLANT_FIBER,
    description: 'Lightweight woven hamper allowing gatherers to carry more berries, crops, and seeds.',
    colorHex: '#c2a66b',
  },
  fishing_net: {
    id: 'fishing_net',
    name: 'Knotted Fishing Net',
    materialLabel: 'Twisted Cordage & Stone Sinkers',
    requiredKnowledge: ['fiber_cordage', 'fishing_lore'],
    requiredWorkstation: 'workbench',
    ingredients: [
      { materialId: MaterialId.CORDAGE, quantity: 2 },
      { materialId: MaterialId.RAW_STONE, quantity: 1 },
    ],
    maxDurability: 55,
    taskDomain: 'fishing',
    efficiencyMultiplier: 1.75,
    repairMaterial: MaterialId.CORDAGE,
    description: 'Weighted cordage net capable of hauling multi-fish catches from river and coastal shoals.',
    colorHex: '#9e8d68',
  },
  wooden_cart: {
    id: 'wooden_cart',
    name: 'Two-Wheel Hand Cart',
    materialLabel: 'Joined Timber & Axles',
    requiredKnowledge: ['wheel_transport', 'timber_framing'],
    requiredWorkstation: 'workbench',
    ingredients: [
      { materialId: MaterialId.WOOD, quantity: 4 },
      { materialId: MaterialId.CORDAGE, quantity: 1 },
    ],
    maxDurability: 95,
    taskDomain: 'hauling',
    efficiencyMultiplier: 1.85,
    repairMaterial: MaterialId.WOOD,
    description: 'Wheeled timber handcart multiplying bulk timber, stone, and harvest haulage efficiency.',
    colorHex: '#8a623c',
  },
  copper_axe: {
    id: 'copper_axe',
    name: 'Cast Copper Axe',
    materialLabel: 'Smelted Copper & Hardwood',
    requiredKnowledge: ['metallurgy_smelting', 'kiln_firing'],
    requiredWorkstation: 'kiln',
    ingredients: [
      { materialId: MaterialId.COPPER_ORE, quantity: 2 },
      { materialId: MaterialId.CHARCOAL, quantity: 1 },
      { materialId: MaterialId.WOOD, quantity: 1 },
    ],
    maxDurability: 115,
    taskDomain: 'woodcutting',
    efficiencyMultiplier: 1.95,
    repairMaterial: MaterialId.COPPER_ORE,
    description: 'Kiln-smelted copper axe blade offering dramatically higher durability and timber yield.',
    colorHex: '#c47a4b',
  },
};

export const ALL_TOOL_TYPES = Object.keys(TOOL_RECIPES) as ToolTypeId[];

export interface ToolObject {
  id: string;
  type: ToolTypeId;
  name: string;
  materialLabel: string;
  quality: number; // 0.5..1.25
  durability: number;
  maxDurability: number;
  broken: boolean;
  clanId: string;
  householdId: string | null;
  /** Agent currently holding/equipping this tool, or null if stored at clan stockpile/workshop */
  ownerAgentId: string | null;
  crafterAgentId: string | null;
  crafterName: string;
  createdDay: number;
  usesCount: number;
  repairsCount: number;
  /** True if granted via a Wish Council intervention */
  fromWishId?: string | null;
  /** World coordinates when placed/stored */
  location: { x: number; y: number; z: number };
}

export interface Workstation {
  id: string;
  kind: WorkstationKind;
  name: string;
  clanId: string;
  householdId: string | null;
  x: number;
  y: number;
  z: number;
  builtDay: number;
  builderId: string | null;
  itemsCraftedHere: number;
  active: boolean;
}

export interface CraftingStats {
  toolsCrafted: number;
  toolsBroken: number;
  toolsRepaired: number;
  workstationsBuilt: number;
  intermediateGoodsProcessed: number;
  potteryFired: number;
  cordageTwisted: number;
  clothWoven: number;
}

export interface SerializedCraftingState {
  tools: ToolObject[];
  workstations: Workstation[];
  stats: CraftingStats;
  nextToolSeq: number;
  nextStationSeq: number;
  rngState: number;
}

const MAX_TOOLS_PER_CLAN = 18;

export class CraftingAndToolsSystem {
  public tools: ToolObject[] = [];
  public workstations: Workstation[] = [];
  public stats: CraftingStats = {
    toolsCrafted: 0,
    toolsBroken: 0,
    toolsRepaired: 0,
    workstationsBuilt: 0,
    intermediateGoodsProcessed: 0,
    potteryFired: 0,
    cordageTwisted: 0,
    clothWoven: 0,
  };

  private nextToolSeq = 1;
  private nextStationSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_crafting');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  public getToolById(toolId: string | null | undefined): ToolObject | undefined {
    if (!toolId) return undefined;
    return this.tools.find((t) => t.id === toolId);
  }

  public getClanTools(clanId: string, includeBroken = false): ToolObject[] {
    return this.tools.filter((t) => t.clanId === clanId && (includeBroken || !t.broken));
  }

  public getClanWorkstations(clanId: string): Workstation[] {
    return this.workstations.filter((w) => w.clanId === clanId && w.active);
  }

  public hasWorkstation(clanId: string, kind: WorkstationKind): boolean {
    return this.workstations.some((w) => w.clanId === clanId && w.kind === kind && w.active);
  }

  /**
   * Builds a physical workstation (workbench, kiln, or drying_rack) by consuming real materials.
   */
  public buildWorkstation(params: {
    clan: Clan;
    householdId: string | null;
    kind: WorkstationKind;
    x: number;
    y: number;
    z: number;
    sourceInv: Inventory;
    builderId: string | null;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): Workstation | null {
    const { clan, householdId, kind, x, y, z, sourceInv, builderId, day, tick, history } = params;
    if (this.hasWorkstation(clan.id, kind)) return null;

    const costs: Record<WorkstationKind, Array<{ materialId: MaterialId; quantity: number }>> = {
      workbench: [
        { materialId: MaterialId.WOOD, quantity: 3 },
        { materialId: MaterialId.RAW_STONE, quantity: 1 },
      ],
      kiln: [
        { materialId: MaterialId.CLAY, quantity: 3 },
        { materialId: MaterialId.RAW_STONE, quantity: 3 },
      ],
      drying_rack: [
        { materialId: MaterialId.WOOD, quantity: 2 },
        { materialId: MaterialId.BRANCHES, quantity: 2 },
      ],
    };

    const req = costs[kind];
    if (!req.every((c) => getItemCount(sourceInv, c.materialId) >= c.quantity)) {
      return null;
    }
    for (const c of req) {
      removeItemFromInventory(sourceInv, c.materialId, c.quantity);
    }

    const labelMap: Record<WorkstationKind, string> = {
      workbench: 'Timber Workbench',
      kiln: 'Clay & Stone Kiln',
      drying_rack: 'Smoking & Drying Rack',
    };

    const station: Workstation = {
      id: `ws_${this.nextStationSeq++}`,
      kind,
      name: labelMap[kind],
      clanId: clan.id,
      householdId,
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z),
      builtDay: day,
      builderId,
      itemsCraftedHere: 0,
      active: true,
    };
    this.workstations.push(station);
    this.stats.workstationsBuilt++;

    history?.record({
      tick,
      day,
      category: 'craft',
      title: `${clan.name} Built ${station.name}`,
      description: `${clan.name} constructed a physical ${station.name.toLowerCase()} from real timber/stone/clay to support specialized production.`,
      clanId: clan.id,
      householdId: householdId ?? undefined,
      location: { x: station.x, y: station.y, z: station.z },
      landmark: this.stats.workstationsBuilt <= 6,
    });

    return station;
  }

  /**
   * Crafts a real physical ToolObject by checking knowledge, workstation, and consuming real materials.
   */
  public craftTool(params: {
    type: ToolTypeId;
    clan: Clan;
    crafter?: Inhabitant | null;
    sourceInv: Inventory;
    knowledge: KnowledgeSystem;
    day: number;
    tick: number;
    bypassPrerequisites?: boolean;
    fromWishId?: string | null;
    history?: HistoryLog;
  }): ToolObject | null {
    const {
      type,
      clan,
      crafter = null,
      sourceInv,
      knowledge,
      day,
      tick,
      bypassPrerequisites = false,
      fromWishId = null,
      history,
    } = params;

    const recipe = TOOL_RECIPES[type];
    if (!recipe) return null;

    if (!bypassPrerequisites) {
      const activeClanTools = this.getClanTools(clan.id, false).length;
      if (activeClanTools >= MAX_TOOLS_PER_CLAN) return null;

      for (const reqK of recipe.requiredKnowledge) {
        const known =
          knowledge.hasClan(clan.id, reqK) ||
          (crafter ? knowledge.hasIndividual(crafter.id, reqK) : false);
        if (!known) return null;
      }
      if (recipe.requiredWorkstation && !this.hasWorkstation(clan.id, recipe.requiredWorkstation)) {
        return null;
      }
      if (!recipe.ingredients.every((ing) => getItemCount(sourceInv, ing.materialId) >= ing.quantity)) {
        return null;
      }
      for (const ing of recipe.ingredients) {
        removeItemFromInventory(sourceInv, ing.materialId, ing.quantity);
      }
    }

    const station = recipe.requiredWorkstation
      ? this.workstations.find((w) => w.clanId === clan.id && w.kind === recipe.requiredWorkstation && w.active)
      : this.workstations.find((w) => w.clanId === clan.id && w.kind === 'workbench' && w.active);
    if (station) station.itemsCraftedHere++;

    const skillBonus = crafter
      ? Math.min(0.35, (crafter.skills.building + crafter.skills.woodcutting) * 0.05)
      : 0.1;
    const benchBonus = station ? 0.12 : 0;
    const quality = Number(Math.min(1.25, Math.max(0.65, 0.78 + skillBonus + benchBonus + (this.rand() - 0.3) * 0.16)).toFixed(2));
    const maxDur = Math.round(recipe.maxDurability * quality);

    const tool: ToolObject = {
      id: `tool_${this.nextToolSeq++}`,
      type,
      name: recipe.name,
      materialLabel: recipe.materialLabel,
      quality,
      durability: maxDur,
      maxDurability: maxDur,
      broken: false,
      clanId: clan.id,
      householdId: crafter?.householdId ?? null,
      ownerAgentId: null,
      crafterAgentId: crafter?.id ?? null,
      crafterName: crafter?.name ?? (fromWishId ? 'Wish Grant' : `${clan.name} Crafter`),
      createdDay: day,
      usesCount: 0,
      repairsCount: 0,
      fromWishId,
      location: station
        ? { x: station.x, y: station.y, z: station.z }
        : { x: Math.round(clan.territoryCenter.x), y: 17, z: Math.round(clan.territoryCenter.z) },
    };

    this.tools.push(tool);
    this.stats.toolsCrafted++;

    // Also increment pottery/item stat if clay pot
    if (type === 'clay_pot') {
      this.stats.potteryFired++;
    }

    if (this.stats.toolsCrafted <= 8 || this.stats.toolsCrafted % 12 === 0) {
      history?.record({
        tick,
        day,
        category: 'craft',
        title: `${tool.crafterName} Crafted ${tool.name}`,
        description: `Crafted a physical ${tool.name} (${tool.materialLabel}, quality ${Math.round(tool.quality * 100)}%, durability ${tool.maxDurability}) for ${clan.name}.`,
        involvedAgentIds: crafter ? [crafter.id] : [],
        clanId: clan.id,
        householdId: tool.householdId ?? undefined,
        location: { ...tool.location },
        landmark: this.stats.toolsCrafted === 1,
      });
    }

    return tool;
  }

  /**
   * Equips the best available clan tool matching `domain` to an inhabitant (returning the equipped tool or null).
   */
  public equipBestToolForTask(agent: Inhabitant, domain: ToolTaskDomain): ToolObject | null {
    if (!agent.clanId) return null;

    // If agent already holds a non-broken tool suited to this domain, keep it
    const current = this.getToolById(agent.equippedToolId);
    if (current && !current.broken && TOOL_RECIPES[current.type].taskDomain === domain) {
      current.ownerAgentId = agent.id;
      return current;
    }

    // Release previous tool back to clan pool before picking up another
    if (current && current.ownerAgentId === agent.id) {
      current.ownerAgentId = null;
      agent.equippedToolId = null;
    }

    let best: ToolObject | null = null;
    let bestScore = -1;
    for (const t of this.tools) {
      if (t.broken || t.clanId !== agent.clanId) continue;
      if (t.ownerAgentId && t.ownerAgentId !== agent.id) continue;
      const recipe = TOOL_RECIPES[t.type];
      if (recipe.taskDomain !== domain) continue;
      const score = recipe.efficiencyMultiplier * t.quality * (0.5 + 0.5 * (t.durability / Math.max(1, t.maxDurability)));
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }

    if (best) {
      best.ownerAgentId = agent.id;
      agent.equippedToolId = best.id;
    }
    return best;
  }

  /**
   * Returns the real efficiency multiplier for an agent's currently equipped physical tool on a task domain.
   */
  public getToolEfficiencyMultiplier(agent: Inhabitant, domain: ToolTaskDomain): number {
    const tool = this.getToolById(agent.equippedToolId);
    if (!tool || tool.broken) return 1.0;
    const recipe = TOOL_RECIPES[tool.type];
    if (recipe.taskDomain !== domain) return 1.0;
    return Number((recipe.efficiencyMultiplier * (0.85 + tool.quality * 0.2)).toFixed(2));
  }

  /**
   * Applies wear to an equipped tool upon completing a task step; breaks it cleanly when durability hits 0.
   */
  public applyToolWear(agent: Inhabitant, wearAmount = 1): { worn: boolean; broken: boolean; toolName?: string } {
    const tool = this.getToolById(agent.equippedToolId);
    if (!tool || tool.broken) return { worn: false, broken: false };
    tool.usesCount++;
    tool.durability = Math.max(0, tool.durability - wearAmount);
    if (tool.durability <= 0) {
      tool.broken = true;
      tool.ownerAgentId = null;
      agent.equippedToolId = null;
      this.stats.toolsBroken++;
      return { worn: true, broken: true, toolName: tool.name };
    }
    return { worn: true, broken: false, toolName: tool.name };
  }

  /**
   * Repairs a worn or broken tool using 1 unit of its real repair material from inventory.
   */
  public repairTool(toolId: string, sourceInv: Inventory): boolean {
    const tool = this.tools.find((t) => t.id === toolId);
    if (!tool) return false;
    if (!tool.broken && tool.durability > tool.maxDurability * 0.45) return false;
    const recipe = TOOL_RECIPES[tool.type];
    if (getItemCount(sourceInv, recipe.repairMaterial) < 1) return false;
    removeItemFromInventory(sourceInv, recipe.repairMaterial, 1);
    tool.durability = Math.min(tool.maxDurability, Math.round(tool.maxDurability * 0.85));
    tool.broken = false;
    tool.repairsCount++;
    this.stats.toolsRepaired++;
    return true;
  }

  /**
   * Runs autonomous clan crafting, intermediate production chains, workstation construction, and repairs.
   */
  public stepCrafting(params: {
    dtDays: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    households: Household[];
    stockpiles: Stockpile[];
    inhabitants: Inhabitant[];
    knowledge: KnowledgeSystem;
    history?: HistoryLog;
  }): void {
    const { dtDays, dayCount, tick, clans, households, stockpiles, inhabitants, knowledge, history } = params;
    if (dtDays <= 0) return;

    // Single-pass O(N) grouping of living adults and clan references (avoids clans × N scans)
    const aliveIds = new Set<string>();
    const adultsByClan = new Map<string, Inhabitant[]>();
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive) continue;
      aliveIds.add(a.id);
      if (a.clanId && (a.lifeStage === 'adult' || a.lifeStage === 'adolescent')) {
        let bucket = adultsByClan.get(a.clanId);
        if (!bucket) {
          bucket = [];
          adultsByClan.set(a.clanId, bucket);
        }
        bucket.push(a);
      }
    }
    for (let i = 0; i < this.tools.length; i++) {
      const t = this.tools[i];
      if (t.ownerAgentId && !aliveIds.has(t.ownerAgentId)) {
        t.ownerAgentId = null;
      }
    }
    const stockpileByClan = new Map<string, Stockpile>();
    for (let i = 0; i < stockpiles.length; i++) {
      const sp = stockpiles[i];
      if (sp.clanId && !stockpileByClan.has(sp.clanId)) stockpileByClan.set(sp.clanId, sp);
    }
    const firstHouseholdByClan = new Map<string, Household>();
    for (let i = 0; i < households.length; i++) {
      const h = households[i];
      if (h.clanId && !firstHouseholdByClan.has(h.clanId)) firstHouseholdByClan.set(h.clanId, h);
    }

    for (const clan of clans) {
      const sp = stockpileByClan.get(clan.id);
      if (!sp) continue;
      const adults = adultsByClan.get(clan.id);
      if (!adults || adults.length === 0) continue;
      const crafter = adults[Math.floor(this.rand() * adults.length)];
      const hh = firstHouseholdByClan.get(clan.id) ?? null;

      // 1. Intermediate production chains (strictly conserved input -> output)
      // 1a. Plant Fiber harvesting from leaves/wild plants when fiber_cordage is known
      if (knowledge.hasClan(clan.id, 'fiber_cordage')) {
        if (getItemCount(sp.inventory, MaterialId.PLANT_FIBER) < 4 && getItemCount(sp.inventory, MaterialId.LEAVES) >= 2) {
          removeItemFromInventory(sp.inventory, MaterialId.LEAVES, 2);
          addItemToInventory(sp.inventory, MaterialId.PLANT_FIBER, 2, 1.0);
          this.stats.intermediateGoodsProcessed++;
        }
        if (getItemCount(sp.inventory, MaterialId.CORDAGE) < 4 && getItemCount(sp.inventory, MaterialId.PLANT_FIBER) >= 2) {
          removeItemFromInventory(sp.inventory, MaterialId.PLANT_FIBER, 2);
          addItemToInventory(sp.inventory, MaterialId.CORDAGE, 1, 1.0);
          this.stats.cordageTwisted++;
          this.stats.intermediateGoodsProcessed++;
        }
      }

      // 1b. Pottery Vessel firing (clay + firewood -> fired pottery vessel)
      if (knowledge.hasClan(clan.id, 'pottery_shaping') && knowledge.hasClan(clan.id, 'fire_making')) {
        if (
          getItemCount(sp.inventory, MaterialId.POTTERY_VESSEL) < 3 &&
          getItemCount(sp.inventory, MaterialId.CLAY) >= 2 &&
          getItemCount(sp.inventory, MaterialId.FIREWOOD) >= 1
        ) {
          removeItemFromInventory(sp.inventory, MaterialId.CLAY, 2);
          removeItemFromInventory(sp.inventory, MaterialId.FIREWOOD, 1);
          addItemToInventory(sp.inventory, MaterialId.POTTERY_VESSEL, 1, 1.0);
          this.stats.potteryFired++;
          this.stats.intermediateGoodsProcessed++;
        }
      }

      // 1c. Wool weaving (2 wool -> 1 woven cloth)
      if (knowledge.hasClan(clan.id, 'wool_weaving')) {
        if (getItemCount(sp.inventory, MaterialId.WOOL) >= 2 && getItemCount(sp.inventory, MaterialId.CLOTH) < 6) {
          removeItemFromInventory(sp.inventory, MaterialId.WOOL, 2);
          addItemToInventory(sp.inventory, MaterialId.CLOTH, 1, 1.0);
          this.stats.clothWoven++;
          this.stats.intermediateGoodsProcessed++;
        }
      }

      // 1d. Charcoal burning (2 wood -> 1 charcoal when charcoal_burning known)
      if (knowledge.hasClan(clan.id, 'charcoal_burning')) {
        if (getItemCount(sp.inventory, MaterialId.WOOD) >= 6 && getItemCount(sp.inventory, MaterialId.CHARCOAL) < 5) {
          removeItemFromInventory(sp.inventory, MaterialId.WOOD, 2);
          addItemToInventory(sp.inventory, MaterialId.CHARCOAL, 1, 1.0);
          this.stats.intermediateGoodsProcessed++;
        }
      }

      // 2. Build physical workstations once prerequisites are met
      if (!this.hasWorkstation(clan.id, 'workbench') && knowledge.hasClan(clan.id, 'timber_framing')) {
        this.buildWorkstation({
          clan,
          householdId: hh?.id ?? null,
          kind: 'workbench',
          x: sp.position.x - 2,
          y: sp.position.y,
          z: sp.position.z + 2,
          sourceInv: sp.inventory,
          builderId: crafter.id,
          day: dayCount,
          tick,
          history,
        });
      }
      if (!this.hasWorkstation(clan.id, 'kiln') && knowledge.hasClan(clan.id, 'kiln_firing')) {
        this.buildWorkstation({
          clan,
          householdId: hh?.id ?? null,
          kind: 'kiln',
          x: sp.position.x + 3,
          y: sp.position.y,
          z: sp.position.z - 2,
          sourceInv: sp.inventory,
          builderId: crafter.id,
          day: dayCount,
          tick,
          history,
        });
      }
      if (!this.hasWorkstation(clan.id, 'drying_rack') && knowledge.hasClan(clan.id, 'food_preservation')) {
        this.buildWorkstation({
          clan,
          householdId: hh?.id ?? null,
          kind: 'drying_rack',
          x: sp.position.x - 3,
          y: sp.position.y,
          z: sp.position.z - 2,
          sourceInv: sp.inventory,
          builderId: crafter.id,
          day: dayCount,
          tick,
          history,
        });
      }

      // 3. Repair worn/broken tools before crafting brand new ones
      const needyTool = this.tools.find(
        (t) => t.clanId === clan.id && (t.broken || t.durability < t.maxDurability * 0.3)
      );
      if (needyTool) {
        this.repairTool(needyTool.id, sp.inventory);
      }

      // 4. Autonomous tool crafting prioritized by clan shortages
      const activeTools = this.getClanTools(clan.id, false);
      if (activeTools.length >= Math.min(MAX_TOOLS_PER_CLAN, adults.length * 3 + 2)) continue;
      if (this.rand() > Math.min(0.85, dtDays * 2.2)) continue;

      const countType = (tp: ToolTypeId) => activeTools.filter((t) => t.type === tp).length;
      const desiredOrder: ToolTypeId[] = [
        'stone_axe',
        'stone_knife',
        'stone_hoe',
        'clay_pot',
        'woven_basket',
        'wooden_spear',
        'fishing_net',
        'wooden_cart',
        'copper_axe',
      ];

      for (const candidateType of desiredOrder) {
        if (countType(candidateType) >= 2) continue;
        const crafted = this.craftTool({
          type: candidateType,
          clan,
          crafter,
          sourceInv: sp.inventory,
          knowledge,
          day: dayCount,
          tick,
          history,
        });
        if (crafted) break;
      }
    }
  }

  public getSummary(clans: Clan[]) {
    const active = this.tools.filter((t) => !t.broken);
    const byType: Record<string, number> = {};
    for (const t of active) byType[t.type] = (byType[t.type] ?? 0) + 1;
    return {
      totalActiveTools: active.length,
      totalBrokenTools: this.tools.filter((t) => t.broken).length,
      totalWorkstations: this.workstations.filter((w) => w.active).length,
      byType,
      byClan: clans.map((c) => {
        const ct = active.filter((t) => t.clanId === c.id);
        const ws = this.getClanWorkstations(c.id);
        return {
          clanId: c.id,
          clanName: c.name,
          toolsCount: ct.length,
          toolNames: Array.from(new Set(ct.map((t) => t.name))),
          workstations: ws.map((w) => w.name),
        };
      }),
      stats: { ...this.stats },
    };
  }

  public exportState(): SerializedCraftingState {
    return {
      tools: JSON.parse(JSON.stringify(this.tools)),
      workstations: JSON.parse(JSON.stringify(this.workstations)),
      stats: JSON.parse(JSON.stringify(this.stats)),
      nextToolSeq: this.nextToolSeq,
      nextStationSeq: this.nextStationSeq,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedCraftingState | null): void {
    if (!data) {
      this.tools = [];
      this.workstations = [];
      this.nextToolSeq = 1;
      this.nextStationSeq = 1;
      this.stats = {
        toolsCrafted: 0,
        toolsBroken: 0,
        toolsRepaired: 0,
        workstationsBuilt: 0,
        intermediateGoodsProcessed: 0,
        potteryFired: 0,
        cordageTwisted: 0,
        clothWoven: 0,
      };
      return;
    }
    this.tools = Array.isArray(data.tools) ? JSON.parse(JSON.stringify(data.tools)) : [];
    this.workstations = Array.isArray(data.workstations) ? JSON.parse(JSON.stringify(data.workstations)) : [];
    this.stats = data.stats
      ? JSON.parse(JSON.stringify(data.stats))
      : {
          toolsCrafted: this.tools.length,
          toolsBroken: 0,
          toolsRepaired: 0,
          workstationsBuilt: this.workstations.length,
          intermediateGoodsProcessed: 0,
          potteryFired: 0,
          cordageTwisted: 0,
          clothWoven: 0,
        };
    this.nextToolSeq = Number(data.nextToolSeq ?? this.tools.length + 1);
    this.nextStationSeq = Number(data.nextStationSeq ?? this.workstations.length + 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
