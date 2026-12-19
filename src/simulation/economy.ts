/**
 * Coherent Finite-Currency Economy, Supply/Demand Pricing, Atomic Trades & Emergent Markets.
 *
 * Medium of Exchange: Settlement Marks (◈)
 * - Strictly finite & reconciled currency supply (zero infinite money, zero duplication).
 * - Prices respond dynamically to local stock, gathered supply, demand, and shortages,
 *   bounded around material-derived baseline values.
 * - Markets emerge organically from repeated clustered trades — NEVER from a hardcoded
 *   population count — and commission physical Market Stall structures built with real resources.
 */

import { MaterialId, computeMaterialBaseValue, getMaterial } from './materials';
import {
  Inventory,
  Stockpile,
  addItemToInventory,
  getItemCount,
  removeItemFromInventory,
} from './inventory';
import { Inhabitant } from './inhabitants';
import { Household, SocietySystem } from './society';
import { HousingSystem } from './housing';
import { VoxelWorld } from './world';
import { HistoryLog } from './history';

export const CURRENCY_NAME = 'Settlement Marks';
export const CURRENCY_SYMBOL = '◈';

export const TRADABLE_MATERIALS: MaterialId[] = [
  MaterialId.BERRIES,
  MaterialId.HARVESTED_CROP,
  MaterialId.VEGETABLES,
  MaterialId.GRAIN,
  MaterialId.FRUIT,
  MaterialId.RAW_MEAT,
  MaterialId.COOKED_MEAT,
  MaterialId.COOKED_MEAL,
  MaterialId.EGGS,
  MaterialId.MILK,
  MaterialId.WOOL,
  MaterialId.HIDE,
  MaterialId.WOOD,
  MaterialId.BRANCHES,
  MaterialId.FIREWOOD,
  MaterialId.CHARCOAL,
  MaterialId.RAW_STONE,
  MaterialId.SEEDS,
  MaterialId.CLAY,
  MaterialId.IRON_ORE,
  MaterialId.COPPER_ORE,
  MaterialId.COAL,
  MaterialId.QUARTZ,
  MaterialId.RAW_FISH,
  MaterialId.COOKED_FISH,
  MaterialId.PRESERVED_FOOD,
  MaterialId.HERBS,
  MaterialId.LEGUMES,
  MaterialId.PLANT_FIBER,
  MaterialId.CORDAGE,
  MaterialId.POTTERY_VESSEL,
  MaterialId.CLOTH,
];

/**
 * Documented, configurable household wealth classification thresholds (in Settlement Marks ◈),
 * evaluated against per-household net worth (treasury + member wallets + property equity + inventory value).
 */
export interface WealthClassDef {
  id: 'impoverished' | 'working' | 'middle' | 'wealthy' | 'elite';
  label: string;
  minNetWorth: number;
  maxNetWorth: number;
  colorHex: string;
}

export const WEALTH_CLASS_THRESHOLDS: WealthClassDef[] = [
  { id: 'impoverished', label: 'Impoverished', minNetWorth: -Infinity, maxNetWorth: 24.99, colorHex: '#d46b5e' },
  { id: 'working', label: 'Working', minNetWorth: 25, maxNetWorth: 59.99, colorHex: '#c9a059' },
  { id: 'middle', label: 'Middle', minNetWorth: 60, maxNetWorth: 119.99, colorHex: '#63a885' },
  { id: 'wealthy', label: 'Wealthy', minNetWorth: 120, maxNetWorth: 219.99, colorHex: '#5996c9' },
  { id: 'elite', label: 'Elite', minNetWorth: 220, maxNetWorth: Infinity, colorHex: '#b487d4' },
];

export function classifyWealth(netWorth: number): WealthClassDef {
  for (const cls of WEALTH_CLASS_THRESHOLDS) {
    if (netWorth >= cls.minNetWorth && netWorth <= cls.maxNetWorth) {
      return cls;
    }
  }
  return WEALTH_CLASS_THRESHOLDS[1];
}

export interface GoodMarketState {
  materialId: MaterialId;
  basePrice: number;
  currentPrice: number;
  priceHistory: Array<{ day: number; price: number }>;
  supplyQty: number;
  demandQty: number;
  stockQty: number;
  tradedVolume: number;
  gatheredTotal: number;
  consumedTotal: number;
  spoiledTotal: number;
}

export interface MarketListing {
  id: string;
  sellerAgentId: string;
  sellerHouseholdId: string | null;
  materialId: MaterialId;
  quantity: number;
  unitPrice: number;
  createdDay: number;
  location: { x: number; y: number; z: number };
}

export interface TradeRecord {
  id: string;
  buyerAgentId: string;
  sellerAgentId: string;
  buyerHouseholdId: string | null;
  sellerHouseholdId: string | null;
  materialId: MaterialId;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  location: { x: number; y: number; z: number };
  marketId: string | null;
  day: number;
  tick: number;
}

export interface MarketPlace {
  id: string;
  name: string;
  center: { x: number; y: number; z: number };
  formedDay: number;
  tradeCount: number;
  totalVolumeValue: number;
  stallPropertyId: string | null;
}

export interface SerializedEconomyState {
  totalCurrencySupply: number;
  goods: Record<number, GoodMarketState>;
  listings: MarketListing[];
  trades: TradeRecord[];
  markets: MarketPlace[];
  totalTradesCount: number;
  totalTradeValue: number;
  nextListingSeq: number;
  nextTradeSeq: number;
  nextMarketSeq: number;
}

const EMERGENT_MARKET_TRADE_THRESHOLD = 4;
const EMERGENT_MARKET_CLUSTER_RADIUS = 14;

export class EconomySystem {
  /** Authoritative finite money supply (◈) — strictly reconciled against all wallets + treasuries */
  public totalCurrencySupply = 0;
  public goods: Map<MaterialId, GoodMarketState> = new Map();
  public listings: MarketListing[] = [];
  public trades: TradeRecord[] = [];
  public markets: MarketPlace[] = [];
  public totalTradesCount = 0;
  public totalTradeValue = 0;

  private nextListingSeq = 1;
  private nextTradeSeq = 1;
  private nextMarketSeq = 1;

  constructor() {
    this.initGoodsTable();
  }

  private initGoodsTable(): void {
    this.goods.clear();
    for (const matId of TRADABLE_MATERIALS) {
      const base = computeMaterialBaseValue(matId);
      this.goods.set(matId, {
        materialId: matId,
        basePrice: base,
        currentPrice: base,
        priceHistory: [{ day: 1, price: base }],
        supplyQty: 0,
        demandQty: 0,
        stockQty: 0,
        tradedVolume: 0,
        gatheredTotal: 0,
        consumedTotal: 0,
        spoiledTotal: 0,
      });
    }
  }

  /**
   * Synchronizes the authoritative finite supply with initial founder wallets + household treasuries.
   */
  public initializeMoneySupply(inhabitants: Inhabitant[], households: Household[]): void {
    const sum = this.computeActualMoneyInCirculation(inhabitants, households);
    this.totalCurrencySupply = Number(sum.toFixed(2));
  }

  public computeActualMoneyInCirculation(inhabitants: Inhabitant[], households: Household[]): number {
    let sum = 0;
    for (const a of inhabitants) {
      sum += a.wallet;
    }
    for (const h of households) {
      sum += h.treasury;
    }
    return Number(sum.toFixed(2));
  }

  /**
   * Strict monetary conservation audit: verifies zero duplicated or lost Marks.
   */
  public auditMoneySupply(
    inhabitants: Inhabitant[],
    households: Household[]
  ): { reconciled: boolean; expected: number; actual: number; drift: number } {
    const actual = this.computeActualMoneyInCirculation(inhabitants, households);
    const drift = Number(Math.abs(actual - this.totalCurrencySupply).toFixed(3));
    return {
      reconciled: drift <= 0.05,
      expected: this.totalCurrencySupply,
      actual,
      drift,
    };
  }

  /**
   * Documented mineral-backed minting when inhabitants mine rare ores (Iron/Copper/Quartz),
   * expanding the finite supply transparently while preserving strict reconciliation.
   */
  public mintFromMineralExtraction(
    agent: Inhabitant,
    materialId: MaterialId,
    qty: number
  ): number {
    const rate =
      materialId === MaterialId.QUARTZ
        ? 4.0
        : materialId === MaterialId.IRON_ORE
        ? 3.0
        : materialId === MaterialId.COPPER_ORE
        ? 2.5
        : 0;
    if (rate <= 0 || qty <= 0) return 0;
    const minted = Number((rate * qty).toFixed(2));
    agent.wallet = Number((agent.wallet + minted).toFixed(2));
    this.totalCurrencySupply = Number((this.totalCurrencySupply + minted).toFixed(2));
    return minted;
  }

  /**
   * Transparently grants reconciled treasury funds (e.g. from an approved Wish Council stipend),
   * updating both the household treasury and the authoritative totalCurrencySupply so auditMoneySupply stays exact.
   */
  public grantTreasuryFunds(household: Household, amount: number): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const grant = Number(amount.toFixed(2));
    household.treasury = Number((household.treasury + grant).toFixed(2));
    this.totalCurrencySupply = Number((this.totalCurrencySupply + grant).toFixed(2));
    return grant;
  }

  public recordGathered(materialId: MaterialId, qty: number): void {
    const g = this.goods.get(materialId);
    if (g && qty > 0) g.gatheredTotal += qty;
  }

  public recordConsumed(materialId: MaterialId, qty: number): void {
    const g = this.goods.get(materialId);
    if (g && qty > 0) g.consumedTotal += qty;
  }

  public recordSpoiled(materialId: MaterialId, qty: number): void {
    const g = this.goods.get(materialId);
    if (g && qty > 0) g.spoiledTotal += qty;
  }

  public getPrice(materialId: MaterialId): number {
    return this.goods.get(materialId)?.currentPrice ?? computeMaterialBaseValue(materialId);
  }

  /**
   * Evaluates inventory value using current dynamic market prices.
   */
  public valueInventory(inv: Inventory): number {
    let total = 0;
    for (const item of inv.items) {
      total += this.getPrice(item.materialId) * item.quantity;
    }
    return Number(total.toFixed(1));
  }

  /**
   * Computes reconciled household net worth (zero double-counting).
   */
  public computeHouseholdNetWorth(
    hh: Household,
    inhabitants: Inhabitant[],
    housing: HousingSystem
  ): {
    liquidMarks: number;
    propertyEquity: number;
    inventoryValue: number;
    netWorth: number;
    wealthClass: WealthClassDef;
  } {
    let memberWallets = 0;
    let memberInvVal = 0;
    for (const id of hh.memberIds) {
      const m = inhabitants.find((a) => a.id === id && a.alive);
      if (!m) continue;
      memberWallets += m.wallet;
      memberInvVal += this.valueInventory(m.inventory);
    }

    let propertyEquity = 0;
    for (const pid of hh.ownedPropertyIds) {
      const prop = housing.getProperty(pid);
      if (prop && prop.ownerHouseholdId === hh.id) {
        propertyEquity += prop.marketValue;
      }
    }

    const liquidMarks = Number((hh.treasury + memberWallets).toFixed(2));
    const inventoryValue = Number((this.valueInventory(hh.inventory) + memberInvVal).toFixed(1));
    const netWorth = Number((liquidMarks + propertyEquity + inventoryValue).toFixed(1));
    const wealthClass = classifyWealth(netWorth);

    if (!hh.initialWealthClass) {
      hh.initialWealthClass = wealthClass.label;
    }

    return {
      liquidMarks,
      propertyEquity: Number(propertyEquity.toFixed(1)),
      inventoryValue,
      netWorth,
      wealthClass,
    };
  }

  /**
   * Publishes a real surplus listing backed by actual items in seller's inventory or household pantry.
   */
  public postListing(params: {
    seller: Inhabitant;
    materialId: MaterialId;
    quantity: number;
    day: number;
    society: SocietySystem;
  }): MarketListing | null {
    const { seller, materialId, quantity, day, society } = params;
    if (quantity <= 0) return null;
    const hh = society.getHousehold(seller.householdId);
    const available =
      getItemCount(seller.inventory, materialId) +
      (hh ? getItemCount(hh.inventory, materialId) : 0);
    if (available < quantity) return null;

    // Avoid flooding duplicate listings from the same seller for the same good
    const existing = this.listings.find(
      (l) => l.sellerAgentId === seller.id && l.materialId === materialId
    );
    const unitPrice = Number((this.getPrice(materialId) * (0.95 + seller.skills.trading * 0.04)).toFixed(2));
    if (existing) {
      existing.quantity = Math.min(available, Math.max(existing.quantity, quantity));
      existing.unitPrice = unitPrice;
      existing.location = { x: Math.round(seller.x), y: Math.round(seller.y), z: Math.round(seller.z) };
      return existing;
    }

    const listing: MarketListing = {
      id: `lst_${this.nextListingSeq++}`,
      sellerAgentId: seller.id,
      sellerHouseholdId: seller.householdId,
      materialId,
      quantity,
      unitPrice,
      createdDay: day,
      location: { x: Math.round(seller.x), y: Math.round(seller.y), z: Math.round(seller.z) },
    };
    this.listings.push(listing);
    if (this.listings.length > 60) this.listings.shift();
    return listing;
  }

  /**
   * Executes an atomic, zero-duplication trade between buyer and seller.
   * Verifies real inventory and real Marks before committing any state change.
   */
  public executeTrade(params: {
    buyer: Inhabitant;
    seller: Inhabitant;
    materialId: MaterialId;
    quantity: number;
    unitPrice: number;
    society: SocietySystem;
    housing: HousingSystem;
    world: VoxelWorld;
    day: number;
    tick: number;
    history: HistoryLog;
  }): { success: boolean; reason?: string; trade?: TradeRecord } {
    const {
      buyer,
      seller,
      materialId,
      quantity,
      unitPrice,
      society,
      housing,
      world,
      day,
      tick,
      history,
    } = params;

    if (!buyer.alive || !seller.alive) return { success: false, reason: 'Participant not alive' };
    if (buyer.id === seller.id) return { success: false, reason: 'Self-trade not permitted' };
    if (quantity <= 0 || unitPrice <= 0) return { success: false, reason: 'Invalid quantity or price' };

    const buyerHh = society.getHousehold(buyer.householdId) ?? null;
    const sellerHh = society.getHousehold(seller.householdId) ?? null;

    // 1. Verify seller actually owns the goods
    const sellerPersonalQty = getItemCount(seller.inventory, materialId);
    const sellerHhQty = sellerHh ? getItemCount(sellerHh.inventory, materialId) : 0;
    if (sellerPersonalQty + sellerHhQty < quantity) {
      return { success: false, reason: 'Seller lacks sufficient stock' };
    }

    // 2. Verify buyer actually has the Marks (wallet + household treasury)
    const totalPrice = Number((unitPrice * quantity).toFixed(2));
    const buyerLiquid = buyer.wallet + (buyerHh ? buyerHh.treasury : 0);
    if (buyerLiquid + 0.001 < totalPrice) {
      return { success: false, reason: 'Buyer lacks sufficient Settlement Marks' };
    }

    // 3. Transfer physical items atomically (rollback-safe)
    let toTake = quantity;
    const fromSellerInv = Math.min(sellerPersonalQty, toTake);
    if (fromSellerInv > 0) {
      removeItemFromInventory(seller.inventory, materialId, fromSellerInv);
      toTake -= fromSellerInv;
    }
    const fromSellerHh = Math.min(sellerHhQty, toTake);
    if (fromSellerHh > 0 && sellerHh) {
      removeItemFromInventory(sellerHh.inventory, materialId, fromSellerHh);
      toTake -= fromSellerHh;
    }

    const addedToBuyer = addItemToInventory(buyer.inventory, materialId, quantity, 1.0);
    const overflow = quantity - addedToBuyer;
    let addedToBuyerHh = 0;
    if (overflow > 0 && buyerHh) {
      addedToBuyerHh = addItemToInventory(buyerHh.inventory, materialId, overflow, 1.0);
    }

    if (addedToBuyer + addedToBuyerHh < quantity) {
      // Rollback cleanly so zero items are lost or duplicated!
      if (addedToBuyer > 0) removeItemFromInventory(buyer.inventory, materialId, addedToBuyer);
      if (addedToBuyerHh > 0 && buyerHh) removeItemFromInventory(buyerHh.inventory, materialId, addedToBuyerHh);
      if (fromSellerInv > 0) addItemToInventory(seller.inventory, materialId, fromSellerInv, 1.0);
      if (fromSellerHh > 0 && sellerHh) addItemToInventory(sellerHh.inventory, materialId, fromSellerHh, 1.0);
      return { success: false, reason: 'Buyer inventory capacity exceeded' };
    }

    // 4. Transfer exact Marks atomically (strict conservation)
    let remainPay = totalPrice;
    const fromWallet = Math.min(buyer.wallet, remainPay);
    buyer.wallet = Number((buyer.wallet - fromWallet).toFixed(2));
    remainPay = Number((remainPay - fromWallet).toFixed(2));
    if (remainPay > 0.001 && buyerHh) {
      const fromTreasury = Math.min(buyerHh.treasury, remainPay);
      buyerHh.treasury = Number((buyerHh.treasury - fromTreasury).toFixed(2));
      remainPay = Number((remainPay - fromTreasury).toFixed(2));
    }

    // Credit seller (split 50/50 between personal wallet and household treasury if in household)
    if (sellerHh) {
      const toHh = Number((totalPrice * 0.5).toFixed(2));
      const toPocket = Number((totalPrice - toHh).toFixed(2));
      sellerHh.treasury = Number((sellerHh.treasury + toHh).toFixed(2));
      seller.wallet = Number((seller.wallet + toPocket).toFixed(2));
      sellerHh.incomeTotal = Number((sellerHh.incomeTotal + totalPrice).toFixed(2));
      sellerHh.recentIncome = Number((sellerHh.recentIncome + totalPrice).toFixed(2));
    } else {
      seller.wallet = Number((seller.wallet + totalPrice).toFixed(2));
    }

    if (buyerHh) {
      buyerHh.expenseTotal = Number((buyerHh.expenseTotal + totalPrice).toFixed(2));
      buyerHh.recentExpense = Number((buyerHh.recentExpense + totalPrice).toFixed(2));
    }

    // 5. Update trading skills, social affinity, and clan trade ties
    buyer.skills.trading = Number(Math.min(5, buyer.skills.trading + 0.08).toFixed(2));
    seller.skills.trading = Number(Math.min(5, seller.skills.trading + 0.1).toFixed(2));
    if (seller.skills.trading >= 1.2) seller.economicRole = 'merchant';

    const relBS = buyer.relationships[seller.id] ?? { affinity: 0.5, sharedDiscoveries: 0 };
    const relSB = seller.relationships[buyer.id] ?? { affinity: 0.5, sharedDiscoveries: 0 };
    relBS.affinity = Number(Math.min(1, relBS.affinity + 0.03).toFixed(3));
    relSB.affinity = Number(Math.min(1, relSB.affinity + 0.03).toFixed(3));
    buyer.relationships[seller.id] = relBS;
    seller.relationships[buyer.id] = relSB;

    if (buyer.clanId && seller.clanId && buyer.clanId !== seller.clanId) {
      const cA = society.getClan(buyer.clanId);
      const cB = society.getClan(seller.clanId);
      if (cA && cB) {
        const rA = cA.relations[cB.id] ?? { affinity: 0.2, status: 'friendly' as const, tradeCount: 0 };
        const rB = cB.relations[cA.id] ?? { affinity: 0.2, status: 'friendly' as const, tradeCount: 0 };
        rA.tradeCount++;
        rB.tradeCount++;
        rA.affinity = Number(Math.min(1, rA.affinity + 0.05).toFixed(2));
        rB.affinity = Number(Math.min(1, rB.affinity + 0.05).toFixed(2));
        rA.status = rA.affinity >= 0.65 ? 'allied' : 'friendly';
        rB.status = rB.affinity >= 0.65 ? 'allied' : 'friendly';
        cA.relations[cB.id] = rA;
        cB.relations[cA.id] = rB;
      }
    }

    // 6. Determine if trade occurred near an existing emergent market
    const txLoc = {
      x: Math.round((buyer.x + seller.x) * 0.5),
      y: Math.round((buyer.y + seller.y) * 0.5),
      z: Math.round((buyer.z + seller.z) * 0.5),
    };
    let market: MarketPlace | null = null;
    for (const m of this.markets) {
      if (Math.hypot(m.center.x - txLoc.x, m.center.z - txLoc.z) <= EMERGENT_MARKET_CLUSTER_RADIUS) {
        market = m;
        m.tradeCount++;
        m.totalVolumeValue = Number((m.totalVolumeValue + totalPrice).toFixed(1));
        break;
      }
    }

    // 7. Record trade & update good stats
    const trade: TradeRecord = {
      id: `trd_${this.nextTradeSeq++}`,
      buyerAgentId: buyer.id,
      sellerAgentId: seller.id,
      buyerHouseholdId: buyer.householdId,
      sellerHouseholdId: seller.householdId,
      materialId,
      quantity,
      unitPrice,
      totalPrice,
      location: txLoc,
      marketId: market?.id ?? null,
      day,
      tick,
    };
    this.trades.push(trade);
    if (this.trades.length > 160) this.trades.shift();
    this.totalTradesCount++;
    this.totalTradeValue = Number((this.totalTradeValue + totalPrice).toFixed(1));

    const g = this.goods.get(materialId);
    if (g) g.tradedVolume += quantity;

    // First trade discovery/invention
    if (this.totalTradesCount === 1) {
      history.recordInvention({
        key: 'standardized_exchange',
        name: 'Standardized Exchange (Settlement Marks)',
        category: 'commerce',
        description: 'Inhabitants adopted Settlement Marks (◈) as a coherent medium of exchange for food, timber, stone, and seeds.',
        inventorId: seller.id,
        inventorName: seller.name,
        day,
        tick,
        materialsUsed: [materialId],
        impact: 'Enables specialization, household savings, property purchases, and emergent marketplaces.',
      });
      history.record({
        tick,
        day,
        category: 'economy',
        title: 'First Commercial Trade Completed',
        description: `${buyer.name} purchased ${quantity} ${getMaterial(materialId).name} from ${seller.name} for ${totalPrice.toFixed(1)} ◈.`,
        involvedAgentIds: [buyer.id, seller.id],
        location: txLoc,
        landmark: true,
      });
    }

    // 8. Check for organic spatial market emergence (NO population threshold!)
    if (!market) {
      this.checkEmergentMarketFormation(txLoc, day, tick, housing, world, history, seller);
    }

    return { success: true, trade };
  }

  /**
   * Emergent Market Formation:
   * Forms a real MarketPlace ONLY when >= EMERGENT_MARKET_TRADE_THRESHOLD actual trades
   * cluster spatially, then commissions a real MARKET_STALL structure built from real resources.
   */
  private checkEmergentMarketFormation(
    loc: { x: number; y: number; z: number },
    day: number,
    tick: number,
    housing: HousingSystem,
    world: VoxelWorld,
    history: HistoryLog,
    triggerAgent: Inhabitant
  ): void {
    // Do not overlap an existing marketplace
    for (const m of this.markets) {
      if (Math.hypot(m.center.x - loc.x, m.center.z - loc.z) < 18) return;
    }

    const clustered = this.trades.filter(
      (t) =>
        !t.marketId &&
        Math.hypot(t.location.x - loc.x, t.location.z - loc.z) <= EMERGENT_MARKET_CLUSTER_RADIUS
    );

    if (clustered.length < EMERGENT_MARKET_TRADE_THRESHOLD) return;

    const avgX = Math.round(clustered.reduce((s, t) => s + t.location.x, 0) / clustered.length);
    const avgZ = Math.round(clustered.reduce((s, t) => s + t.location.z, 0) / clustered.length);
    const avgY = world.getSurfaceY(avgX, avgZ);

    const marketId = `mkt_${this.nextMarketSeq++}`;
    const marketNames = ['Valley Trading Square', 'Riverbank Market', 'Crossroads Exchange', 'Meadow Bazaar'];
    const name = marketNames[(this.markets.length) % marketNames.length];

    const stall = housing.commissionProperty({
      type: 'market_stall',
      name: `${name} Stall`,
      ownerHousehold: null,
      world,
      nearX: avgX,
      nearZ: avgZ,
      day,
      tick,
      history,
      marketId,
    });

    const mkt: MarketPlace = {
      id: marketId,
      name,
      center: stall ? { ...stall.origin } : { x: avgX, y: avgY, z: avgZ },
      formedDay: day,
      tradeCount: clustered.length,
      totalVolumeValue: Number(clustered.reduce((s, t) => s + t.totalPrice, 0).toFixed(1)),
      stallPropertyId: stall?.id ?? null,
    };

    for (const t of clustered) {
      t.marketId = marketId;
    }

    this.markets.push(mkt);

    history.record({
      tick,
      day,
      category: 'economy',
      title: `Marketplace Emerged: ${name}`,
      description: `Repeated trading (${clustered.length} exchanges) gave rise to ${name}. Residents commissioned a trading stall.`,
      involvedAgentIds: [triggerAgent.id],
      location: mkt.center,
      landmark: true,
    });

    history.recordInvention({
      key: 'permanent_marketplace',
      name: 'Dedicated Trading Stalls & Markets',
      category: 'commerce',
      description: 'Clustered household exchanges organically established a permanent trading square with dedicated stalls.',
      inventorId: triggerAgent.id,
      inventorName: triggerAgent.name,
      day,
      tick,
      materialsUsed: [MaterialId.WOOD, MaterialId.RAW_STONE],
      impact: 'Centralizes price discovery, boosts trade efficiency, and raises surrounding property values.',
    });
  }

  /**
   * Periodic economy tick: recomputes real stock, supply/demand, bounded market prices,
   * cleans stale/empty listings, and clears decayed recent household cashflows.
   */
  public stepEconomy(params: {
    inhabitants: Inhabitant[];
    households: Household[];
    stockpiles: Stockpile[];
    housing: HousingSystem;
    dayCount: number;
  }): void {
    const { inhabitants, households, stockpiles, housing, dayCount } = params;
    const living: Inhabitant[] = [];
    const agentById = new Map<string, Inhabitant>();
    let hungryCount = 0;
    const stockByMat = new Map<MaterialId, number>();

    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive) continue;
      living.push(a);
      agentById.set(a.id, a);
      if (a.hunger > 45) hungryCount++;
      const items = a.inventory.items;
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        if (it.quantity > 0) {
          stockByMat.set(it.materialId, (stockByMat.get(it.materialId) ?? 0) + it.quantity);
        }
      }
    }
    const livingCount = Math.max(1, living.length);

    const hhById = new Map<string, Household>();
    for (let i = 0; i < households.length; i++) {
      const hh = households[i];
      hhById.set(hh.id, hh);
      const items = hh.inventory.items;
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        if (it.quantity > 0) {
          stockByMat.set(it.materialId, (stockByMat.get(it.materialId) ?? 0) + it.quantity);
        }
      }
    }
    for (let i = 0; i < stockpiles.length; i++) {
      const items = stockpiles[i].inventory.items;
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        if (it.quantity > 0) {
          stockByMat.set(it.materialId, (stockByMat.get(it.materialId) ?? 0) + it.quantity);
        }
      }
    }

    // 1. Prune listings whose sellers are deceased or out of stock (O(L) via Map lookup)
    this.listings = this.listings.filter((l) => {
      const seller = agentById.get(l.sellerAgentId);
      if (!seller || !seller.alive) return false;
      const hh = seller.householdId ? hhById.get(seller.householdId) : undefined;
      const avail =
        getItemCount(seller.inventory, l.materialId) +
        (hh ? getItemCount(hh.inventory, l.materialId) : 0);
      if (avail <= 0) return false;
      l.quantity = Math.min(l.quantity, avail);
      return dayCount - l.createdDay <= 8;
    });

    const listedByMat = new Map<MaterialId, number>();
    for (let i = 0; i < this.listings.length; i++) {
      const l = this.listings[i];
      listedByMat.set(l.materialId, (listedByMat.get(l.materialId) ?? 0) + l.quantity);
    }

    // 2. Count actual world stock & estimate real demand for each tradable good in O(1) per material
    let incompleteBlocksWood = 0;
    let incompleteBlocksStone = 0;
    for (let i = 0; i < housing.properties.length; i++) {
      const blocks = housing.properties[i].blocks;
      for (let k = 0; k < blocks.length; k++) {
        const b = blocks[k];
        if (b.built) continue;
        if (b.costMaterialId === MaterialId.WOOD) incompleteBlocksWood++;
        else if (b.costMaterialId === MaterialId.RAW_STONE) incompleteBlocksStone++;
      }
    }

    for (const matId of TRADABLE_MATERIALS) {
      const g = this.goods.get(matId);
      if (!g) continue;

      const stock = stockByMat.get(matId) ?? 0;
      const listedSupply = listedByMat.get(matId) ?? 0;

      // Grounded demand calculation
      let demand = 0;
      if (
        matId === MaterialId.BERRIES ||
        matId === MaterialId.HARVESTED_CROP ||
        matId === MaterialId.VEGETABLES ||
        matId === MaterialId.GRAIN ||
        matId === MaterialId.FRUIT ||
        matId === MaterialId.COOKED_MEAT ||
        matId === MaterialId.COOKED_MEAL ||
        matId === MaterialId.EGGS ||
        matId === MaterialId.MILK
      ) {
        const hungryBonus = hungryCount * 1.6;
        demand = livingCount * 1.8 + hungryBonus;
      } else if (matId === MaterialId.WOOD) {
        demand = Math.max(6, incompleteBlocksWood * 0.45 + households.length * 2.5);
      } else if (matId === MaterialId.FIREWOOD || matId === MaterialId.BRANCHES || matId === MaterialId.CHARCOAL) {
        demand = Math.max(4, households.length * 2.2);
      } else if (matId === MaterialId.RAW_STONE) {
        demand = Math.max(5, incompleteBlocksStone * 0.45 + households.length * 1.8);
      } else if (matId === MaterialId.SEEDS) {
        demand = Math.max(3, livingCount * 0.6);
      } else {
        demand = Math.max(2, households.length * 0.8);
      }

      g.stockQty = stock;
      g.supplyQty = stock + listedSupply;
      g.demandQty = Number(demand.toFixed(1));

      // Bounded supply/demand price discovery anchored to basePrice (0.45x .. 2.8x)
      const ratio = (demand + 2) / (stock + 2);
      const targetPrice = g.basePrice * Math.max(0.45, Math.min(2.8, Math.pow(ratio, 0.45)));
      // Smooth adjustment so prices don't jitter wildly
      g.currentPrice = Number((g.currentPrice * 0.72 + targetPrice * 0.28).toFixed(2));

      const lastHist = g.priceHistory[g.priceHistory.length - 1];
      if (!lastHist || lastHist.day < dayCount) {
        g.priceHistory.push({ day: dayCount, price: g.currentPrice });
        if (g.priceHistory.length > 36) g.priceHistory.shift();
      } else {
        lastHist.price = g.currentPrice;
      }
    }

    // 3. Gentle decay on recent cashflow window so Atlas reflects current activity
    for (const hh of households) {
      hh.recentIncome = Number((hh.recentIncome * 0.94).toFixed(2));
      hh.recentExpense = Number((hh.recentExpense * 0.94).toFixed(2));
    }
  }

  public getPrimaryMarketCenter(): { x: number; z: number } | null {
    if (this.markets.length === 0) return null;
    return { x: this.markets[0].center.x, z: this.markets[0].center.z };
  }

  public exportState(): SerializedEconomyState {
    const goodsObj: Record<number, GoodMarketState> = {};
    for (const [k, v] of this.goods.entries()) {
      goodsObj[k] = JSON.parse(JSON.stringify(v));
    }
    return {
      totalCurrencySupply: this.totalCurrencySupply,
      goods: goodsObj,
      listings: JSON.parse(JSON.stringify(this.listings)),
      trades: JSON.parse(JSON.stringify(this.trades)),
      markets: JSON.parse(JSON.stringify(this.markets)),
      totalTradesCount: this.totalTradesCount,
      totalTradeValue: this.totalTradeValue,
      nextListingSeq: this.nextListingSeq,
      nextTradeSeq: this.nextTradeSeq,
      nextMarketSeq: this.nextMarketSeq,
    };
  }

  public importState(
    data: SerializedEconomyState | null | undefined,
    inhabitants: Inhabitant[],
    households: Household[]
  ): void {
    this.initGoodsTable();
    if (!data) {
      this.listings = [];
      this.trades = [];
      this.markets = [];
      this.totalTradesCount = 0;
      this.totalTradeValue = 0;
      this.initializeMoneySupply(inhabitants, households);
      return;
    }
    for (const [kStr, val] of Object.entries(data.goods ?? {})) {
      this.goods.set(Number(kStr) as MaterialId, JSON.parse(JSON.stringify(val)));
    }
    this.listings = JSON.parse(JSON.stringify(data.listings ?? []));
    this.trades = JSON.parse(JSON.stringify(data.trades ?? []));
    this.markets = JSON.parse(JSON.stringify(data.markets ?? []));
    this.totalTradesCount = Number(data.totalTradesCount ?? this.trades.length);
    this.totalTradeValue = Number(data.totalTradeValue ?? 0);
    this.nextListingSeq = Number(data.nextListingSeq ?? this.listings.length + 1);
    this.nextTradeSeq = Number(data.nextTradeSeq ?? this.trades.length + 1);
    this.nextMarketSeq = Number(data.nextMarketSeq ?? this.markets.length + 1);
    this.totalCurrencySupply = Number(
      data.totalCurrencySupply ?? this.computeActualMoneyInCirculation(inhabitants, households)
    );
  }
}
