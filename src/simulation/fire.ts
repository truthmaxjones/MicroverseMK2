/**
 * Natural Fire, Controlled Hearths, Fuel Combustion, Cooking & Fire Safety System (Part I).
 *
 * - Natural fire: localized lightning/dry-spell ignition on flammable vegetation/wood ONLY;
 *   spreads locally to adjacent flammable blocks and is strictly blocked by stone, brick,
 *   water, sand, soil, and clay.
 * - Controlled hearths: built from real RAW_STONE + fuel, burn real finite fuel using
 *   MaterialDef.fuel (BRANCHES, FIREWOOD, WOOD, CHARCOAL, COAL), radiate warmth, enable
 *   cooking (RAW_MEAT/VEGETABLES/GRAIN -> COOKED_MEAT/COOKED_MEAL), and produce ASH.
 * - Hazards: uncontained/wild fire causes burn/smoke injury if humans stand inside active fire,
 *   consumes flammable blocks, and can be extinguished by water or knowledgeable clans.
 * - Bounded & persistent: localized active fire list persisted across save/load.
 */

import { MaterialId, getFuelProfile, isFlammableVoxelMaterial } from './materials';
import {
  Inventory,
  addItemToInventory,
  getItemCount,
  removeItemFromInventory,
  type Stockpile,
} from './inventory';
import type { VoxelWorld } from './world';
import type { Clan, Household } from './society';
import type { Inhabitant } from './inhabitants';
import { dayToSeason, type HistoryLog } from './history';
import type { KnowledgeSystem } from './knowledge';
import { createPRNG, hashSeedString } from './noise';

export interface ActiveFire {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'wildfire' | 'hearth';
  clanId: string | null;
  householdId: string | null;
  /** Remaining burn time in simulated seconds from real loaded fuel */
  fuelBurnSecRemaining: number;
  /** Thermal output in megajoules per fuel load */
  heatOutputMJ: number;
  /** Smoke intensity 0..1 */
  smokeLevel: number;
  /** Stone-ringed containment reduces spread hazard dramatically */
  contained: boolean;
  ignitedDay: number;
  totalFuelUnitsBurned: number;
  mealsCookedHere: number;
}

export interface FireStats {
  wildfiresIgnited: number;
  hearthsBuilt: number;
  firesExtinguished: number;
  blocksBurned: number;
  fuelUnitsBurned: number;
  mealsCooked: number;
  ashProduced: number;
  burnIncidents: number;
}

export interface SerializedFireState {
  fires: ActiveFire[];
  stats: FireStats;
  nextFireSeq: number;
  lastWildfireCheckDay: number;
  rngState: number;
}

const MAX_ACTIVE_FIRES = 28;
const FUEL_PRIORITY: MaterialId[] = [
  MaterialId.FIREWOOD,
  MaterialId.BRANCHES,
  MaterialId.CHARCOAL,
  MaterialId.WOOD,
  MaterialId.COAL,
];

export class FireSystem {
  public fires: ActiveFire[] = [];
  public stats: FireStats = {
    wildfiresIgnited: 0,
    hearthsBuilt: 0,
    firesExtinguished: 0,
    blocksBurned: 0,
    fuelUnitsBurned: 0,
    mealsCooked: 0,
    ashProduced: 0,
    burnIncidents: 0,
  };

  private nextFireSeq = 1;
  private lastWildfireCheckDay = 0;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_fire');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  public get hearths(): ActiveFire[] {
    return this.fires.filter((f) => f.kind === 'hearth');
  }

  /**
   * Builds a stone-ringed controlled hearth in the voxel world by consuming real stone & starter fuel.
   */
  public buildControlledHearth(params: {
    world: VoxelWorld;
    clan: Clan;
    householdId: string | null;
    x: number;
    y: number;
    z: number;
    sourceInv: Inventory;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): ActiveFire | null {
    const { world, clan, householdId, x, y, z, sourceInv, day, tick, history } = params;
    const ix = Math.round(x);
    const iz = Math.round(z);
    const iy = Math.round(y);
    if (this.fires.some((f) => f.kind === 'hearth' && f.clanId === clan.id)) return null;
    if (getItemCount(sourceInv, MaterialId.RAW_STONE) < 2) return null;

    const fuelMat = FUEL_PRIORITY.find((m) => getItemCount(sourceInv, m) >= 1);
    if (!fuelMat) return null;

    const fuelProfile = getFuelProfile(fuelMat);
    if (!fuelProfile) return null;

    removeItemFromInventory(sourceInv, MaterialId.RAW_STONE, 2);
    removeItemFromInventory(sourceInv, fuelMat, 1);

    // Place visible HEARTH_STONE block in world
    world.setVoxel(ix, iy, iz, MaterialId.HEARTH_STONE, true, 0);

    const hearth: ActiveFire = {
      id: `fire_${this.nextFireSeq++}`,
      x: ix,
      y: iy,
      z: iz,
      kind: 'hearth',
      clanId: clan.id,
      householdId,
      fuelBurnSecRemaining: fuelProfile.burnDurationSec,
      heatOutputMJ: fuelProfile.energyMJ,
      smokeLevel: 0.25,
      contained: true,
      ignitedDay: day,
      totalFuelUnitsBurned: 1,
      mealsCookedHere: 0,
    };
    this.fires.push(hearth);
    this.stats.hearthsBuilt++;
    this.stats.fuelUnitsBurned++;

    history?.record({
      tick,
      day,
      category: 'fire',
      title: `${clan.name} Kindled First Stone Hearth`,
      description: `${clan.name} constructed a stone-ringed hearth from real stone and kindled it with fuel for warmth, safety, and cooking.`,
      clanId: clan.id,
      householdId: householdId ?? undefined,
      location: { x: ix, y: iy, z: iz },
      landmark: true,
    });

    return hearth;
  }

  /**
   * Starts a natural wildfire at a flammable voxel (returns null if non-flammable such as stone or water).
   */
  public igniteWildfireAt(
    world: VoxelWorld,
    x: number,
    y: number,
    z: number,
    day: number,
    tick: number,
    history?: HistoryLog
  ): ActiveFire | null {
    if (this.fires.length >= MAX_ACTIVE_FIRES) return null;
    const mat = world.getVoxel(x, y, z);
    if (!isFlammableVoxelMaterial(mat)) return null;
    if (this.fires.some((f) => f.x === x && f.y === y && f.z === z)) return null;

    const fire: ActiveFire = {
      id: `fire_${this.nextFireSeq++}`,
      x,
      y,
      z,
      kind: 'wildfire',
      clanId: null,
      householdId: null,
      fuelBurnSecRemaining: 90,
      heatOutputMJ: 32,
      smokeLevel: 0.78,
      contained: false,
      ignitedDay: day,
      totalFuelUnitsBurned: 1,
      mealsCookedHere: 0,
    };
    this.fires.push(fire);
    this.stats.wildfiresIgnited++;

    if (this.stats.wildfiresIgnited === 1) {
      history?.record({
        tick,
        day,
        category: 'fire',
        title: 'Natural Wildfire Sparked',
        description: `A localized dry-weather spark ignited wild vegetation at (${x}, ${z}). Nearby humans may observe and learn from natural embers.`,
        location: { x, y, z },
        landmark: true,
      });
    }
    return fire;
  }

  /** Extinguishes a specific fire cleanly (e.g., firefighting with water or rain). */
  public extinguishFire(fireId: string): boolean {
    const idx = this.fires.findIndex((f) => f.id === fireId);
    if (idx < 0) return false;
    const f = this.fires[idx];
    if (f.kind === 'hearth') {
      f.fuelBurnSecRemaining = 0;
      f.smokeLevel = 0;
    } else {
      this.fires.splice(idx, 1);
    }
    this.stats.firesExtinguished++;
    return true;
  }

  /** Refuels a controlled hearth by consuming 1 real fuel unit from inventory. */
  public refuelHearth(hearth: ActiveFire, sourceInv: Inventory): boolean {
    const fuelMat = FUEL_PRIORITY.find((m) => getItemCount(sourceInv, m) >= 1);
    if (!fuelMat) return false;
    const profile = getFuelProfile(fuelMat);
    if (!profile) return false;
    removeItemFromInventory(sourceInv, fuelMat, 1);
    hearth.fuelBurnSecRemaining += profile.burnDurationSec;
    hearth.heatOutputMJ = profile.energyMJ;
    hearth.smokeLevel = 0.25;
    hearth.totalFuelUnitsBurned++;
    this.stats.fuelUnitsBurned++;
    return true;
  }

  /**
   * Cooks real raw food over a lit hearth into COOKED_MEAT or COOKED_MEAL (conserving units).
   */
  public cookAtHearth(params: {
    hearth: ActiveFire;
    sourceInv: Inventory;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): MaterialId | null {
    const { hearth, sourceInv, day, tick, history } = params;
    if (hearth.fuelBurnSecRemaining <= 5) return null;

    if (getItemCount(sourceInv, MaterialId.RAW_MEAT) >= 1) {
      removeItemFromInventory(sourceInv, MaterialId.RAW_MEAT, 1);
      addItemToInventory(sourceInv, MaterialId.COOKED_MEAT, 1, 1.0);
      hearth.mealsCookedHere++;
      this.stats.mealsCooked++;
      if (this.stats.mealsCooked === 1) {
        history?.record({
          tick,
          day,
          category: 'fire',
          title: 'First Hearth-Cooked Meal',
          description: 'Food was safely roasted over a controlled hearth, increasing nutrition and shelf life.',
          clanId: hearth.clanId ?? undefined,
          location: { x: hearth.x, y: hearth.y, z: hearth.z },
          landmark: true,
        });
      }
      return MaterialId.COOKED_MEAT;
    }

    if (
      getItemCount(sourceInv, MaterialId.VEGETABLES) >= 1 ||
      getItemCount(sourceInv, MaterialId.GRAIN) >= 1
    ) {
      const mat =
        getItemCount(sourceInv, MaterialId.VEGETABLES) >= 1
          ? MaterialId.VEGETABLES
          : MaterialId.GRAIN;
      removeItemFromInventory(sourceInv, mat, 1);
      addItemToInventory(sourceInv, MaterialId.COOKED_MEAL, 1, 1.0);
      hearth.mealsCookedHere++;
      this.stats.mealsCooked++;
      if (this.stats.mealsCooked === 1) {
        history?.record({
          tick,
          day,
          category: 'fire',
          title: 'First Hearth-Cooked Meal',
          description: 'Harvested crops were cooked over a controlled hearth into a nourishing warm meal.',
          clanId: hearth.clanId ?? undefined,
          location: { x: hearth.x, y: hearth.y, z: hearth.z },
          landmark: true,
        });
      }
      return MaterialId.COOKED_MEAL;
    }

    return null;
  }

  /** Returns true if position (x, z) receives warmth from any active lit hearth within 14m. */
  public isWarmAt(x: number, z: number): boolean {
    for (const f of this.fires) {
      if (f.kind === 'hearth' && f.fuelBurnSecRemaining > 0) {
        if (Math.hypot(f.x - x, f.z - z) <= 14) return true;
      }
    }
    return false;
  }

  public stepFire(params: {
    dtSimSec: number;
    dayCount: number;
    tick: number;
    world: VoxelWorld;
    clans: Clan[];
    households: Household[];
    stockpiles: Stockpile[];
    inhabitants: Inhabitant[];
    knowledge: KnowledgeSystem;
    history?: HistoryLog;
  }): void {
    const { dtSimSec, dayCount, tick, world, clans, households, stockpiles, inhabitants, knowledge, history } = params;
    if (dtSimSec <= 0) return;
    const season = dayToSeason(dayCount);

    // 1. Burn fuel, radiate warmth, handle wildfire spread/consumption, and hazard checks
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      if (f.fuelBurnSecRemaining > 0) {
        f.fuelBurnSecRemaining = Math.max(0, f.fuelBurnSecRemaining - dtSimSec);
      }

      if (f.kind === 'hearth') {
        const sp = stockpiles.find((s) => s.clanId === f.clanId);
        // Refuel hearth autonomously from clan stockpile when low
        if (f.fuelBurnSecRemaining < 35 && sp) {
          const refueled = this.refuelHearth(f, sp.inventory);
          if (refueled && f.totalFuelUnitsBurned % 4 === 0) {
            addItemToInventory(sp.inventory, MaterialId.ASH, 1, 1.0);
            this.stats.ashProduced++;
          }
        }
        // Autonomous hearth cooking when clan knows hearth_cooking and has raw ingredients
        if (f.fuelBurnSecRemaining > 15 && f.clanId && knowledge.hasClan(f.clanId, 'hearth_cooking') && sp) {
          if (this.rand() < 0.12) {
            this.cookAtHearth({ hearth: f, sourceInv: sp.inventory, day: dayCount, tick, history });
          }
        }
        if (f.fuelBurnSecRemaining <= 0) {
          f.smokeLevel = 0;
        }
      } else {
        // Wildfire behavior: localized spread strictly to adjacent flammable voxels (never stone/water/soil)
        const adjacentWater =
          world.getVoxel(f.x + 1, f.y, f.z) === MaterialId.WATER ||
          world.getVoxel(f.x - 1, f.y, f.z) === MaterialId.WATER ||
          world.getVoxel(f.x, f.y, f.z + 1) === MaterialId.WATER ||
          world.getVoxel(f.x, f.y, f.z - 1) === MaterialId.WATER;

        if (adjacentWater) {
          this.fires.splice(i, 1);
          this.stats.firesExtinguished++;
          continue;
        }

        // Bounded spread check (only in dry non-winter seasons)
        if (season !== 'Winter' && this.fires.length < MAX_ACTIVE_FIRES && this.rand() < 0.04) {
          const offsets: Array<[number, number, number]> = [
            [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0],
          ];
          const [ox, oy, oz] = offsets[Math.floor(this.rand() * offsets.length)];
          const nx = f.x + ox;
          const ny = f.y + oy;
          const nz = f.z + oz;
          if (isFlammableVoxelMaterial(world.getVoxel(nx, ny, nz))) {
            this.igniteWildfireAt(world, nx, ny, nz, dayCount, tick, history);
          }
        }

        // Burn / smoke hazard if inhabitant stands right inside wildfire
        for (const a of inhabitants) {
          if (!a.alive) continue;
          const d = Math.hypot(a.x - (f.x + 0.5), a.z - (f.z + 0.5));
          if (d < 1.35) {
            a.health = Math.max(5, a.health - 2.5);
            this.stats.burnIncidents++;
          } else if (d < 12 && !knowledge.hasIndividual(a.id, 'ember_preservation')) {
            // Observing natural fire grants insight into ember preservation!
            knowledge.addInsight(a.id, 'ember_preservation', 0.14);
          }
        }

        // When wildfire burns out, clear the burned flammable block
        if (f.fuelBurnSecRemaining <= 0) {
          if (isFlammableVoxelMaterial(world.getVoxel(f.x, f.y, f.z))) {
            world.setVoxel(f.x, f.y, f.z, MaterialId.AIR, true, 0);
            this.stats.blocksBurned++;
          }
          this.fires.splice(i, 1);
        }
      }
    }

    // 2. Autonomous hearth construction once a clan discovers fire_making and has stone + fuel
    for (const clan of clans) {
      if (!knowledge.hasClan(clan.id, 'fire_making')) continue;
      if (this.fires.some((f) => f.kind === 'hearth' && f.clanId === clan.id)) continue;
      const sp = stockpiles.find((s) => s.clanId === clan.id);
      if (!sp) continue;
      const hh = households.find((h) => h.clanId === clan.id) ?? null;
      const hx = sp.position.x + 2;
      const hz = sp.position.z + 2;
      const hy = world.getSafeGroundY(hx, hz);
      this.buildControlledHearth({
        world,
        clan,
        householdId: hh?.id ?? null,
        x: hx,
        y: hy,
        z: hz,
        sourceInv: sp.inventory,
        day: dayCount,
        tick,
        history,
      });
    }

    // 3. Occasional Summer dry-lightning wildfire spark away from camp centers (bounded, deterministic)
    if (season === 'Summer' && dayCount > this.lastWildfireCheckDay) {
      this.lastWildfireCheckDay = dayCount;
      if (this.fires.filter((f) => f.kind === 'wildfire').length === 0 && this.rand() < 0.22 && clans.length > 0) {
        const clan = clans[Math.floor(this.rand() * clans.length)];
        const wx = Math.round(clan.territoryCenter.x + (this.rand() < 0.5 ? 16 : -16));
        const wz = Math.round(clan.territoryCenter.z + (this.rand() < 0.5 ? 16 : -16));
        const sy = world.getSafeGroundY(wx, wz);
        for (let dy = 0; dy <= 3; dy++) {
          if (isFlammableVoxelMaterial(world.getVoxel(wx, sy + dy, wz))) {
            this.igniteWildfireAt(world, wx, sy + dy, wz, dayCount, tick, history);
            break;
          }
        }
      }
    }
  }

  public getSummary(clans: Clan[]) {
    const hearths = this.fires.filter((f) => f.kind === 'hearth');
    const wildfires = this.fires.filter((f) => f.kind === 'wildfire');
    return {
      activeHearths: hearths.filter((h) => h.fuelBurnSecRemaining > 0).length,
      totalHearths: hearths.length,
      activeWildfires: wildfires.length,
      byClan: clans.map((c) => {
        const h = hearths.find((x) => x.clanId === c.id);
        return {
          clanId: c.id,
          clanName: c.name,
          hasHearth: Boolean(h),
          lit: Boolean(h && h.fuelBurnSecRemaining > 0),
          fuelSecRemaining: h ? Math.round(h.fuelBurnSecRemaining) : 0,
          mealsCooked: h?.mealsCookedHere ?? 0,
        };
      }),
      stats: { ...this.stats },
    };
  }

  public exportState(): SerializedFireState {
    return {
      fires: JSON.parse(JSON.stringify(this.fires)),
      stats: JSON.parse(JSON.stringify(this.stats)),
      nextFireSeq: this.nextFireSeq,
      lastWildfireCheckDay: this.lastWildfireCheckDay,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedFireState | null): void {
    if (!data) {
      this.fires = [];
      this.nextFireSeq = 1;
      this.lastWildfireCheckDay = 0;
      return;
    }
    this.fires = Array.isArray(data.fires) ? JSON.parse(JSON.stringify(data.fires)) : [];
    this.stats = data.stats
      ? JSON.parse(JSON.stringify(data.stats))
      : {
          wildfiresIgnited: 0,
          hearthsBuilt: 0,
          firesExtinguished: 0,
          blocksBurned: 0,
          fuelUnitsBurned: 0,
          mealsCooked: 0,
          ashProduced: 0,
          burnIncidents: 0,
        };
    this.nextFireSeq = Number(data.nextFireSeq ?? this.fires.length + 1);
    this.lastWildfireCheckDay = Number(data.lastWildfireCheckDay ?? 0);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
