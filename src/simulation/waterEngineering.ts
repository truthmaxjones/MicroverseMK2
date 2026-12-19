/**
 * Water Engineering, Sanitation & Hydrology System.
 *
 * Implements physically grounded, conserved regional hydrology:
 * - Watersheds & aquifers with rainfall recharge, well drawdown, surface flow, contamination, and flood risk
 * - Excavated wells (stages: surveyed -> excavating -> operational; linings & bucket/pulley/pump lift)
 * - Water supply conduits (ditches, stone aqueducts, clay/copper/iron/steel pipes, cisterns, water towers)
 *   with conserved flow, head pressure, and leakage losses
 * - Sanitation & sewage infrastructure (latrines, drainage ditches, stone sewers, septic basins, treatment plants)
 *   explicitly coupled to regional water contamination and waterborne disease risk
 * - Hydraulic structures (canals, levees, weirs, dams & reservoirs) with upstream storage, downstream flow,
 *   overflow/flooding behavior, inter-clan water-rights awareness, and hydroelectric turbine output (kW).
 */

import { MaterialId } from './materials';
import { getItemCount, removeItemFromInventory, type Stockpile } from './inventory';
import { dayToSeason, type HistoryLog } from './history';
import type { Clan } from './society';
import type { Inhabitant } from './inhabitants';
import type { KnowledgeSystem } from './knowledge';

export type WellStage = 'surveyed' | 'excavating' | 'operational';
export type WellLining = 'unlined' | 'timber' | 'stone' | 'brick' | 'reinforced';
export type WellLift = 'bucket' | 'pulley' | 'hand_pump' | 'powered_pump';

export interface WatershedRegion {
  clanId: string;
  aquiferVolumeL: number;
  maxAquiferVolumeL: number;
  dailyRechargeL: number;
  dailyDrawdownL: number;
  surfaceFlowLPerDay: number;
  /** Regional contamination level 0 (pristine) .. 1 (severely polluted) */
  contamination: number;
  /** Local flood risk 0..1 */
  floodRisk: number;
}

export interface WaterWell {
  id: string;
  clanId: string;
  x: number;
  y: number;
  z: number;
  stage: WellStage;
  excavationProgress: number; // 0..1
  lining: WellLining;
  lift: WellLift;
  depthM: number;
  drawdownM: number;
  localContamination: number; // 0..1
  dailyYieldL: number;
  powered: boolean;
  integrity: number; // 0..100
  builtDay: number;
}

export type WaterConduitKind =
  | 'ditch'
  | 'stone_aqueduct'
  | 'clay_pipe'
  | 'copper_pipe'
  | 'iron_pipe'
  | 'steel_pipe'
  | 'cistern'
  | 'water_tower';

export interface WaterConduit {
  id: string;
  clanId: string;
  kind: WaterConduitKind;
  x: number;
  y: number;
  z: number;
  capacityLPerDay: number;
  leakageFraction: number; // 0.02..0.28
  pressureBar: number;
  storedVolumeL: number;
  maxStorageL: number;
  deliveredLPerDay: number;
  integrity: number; // 0..100
  builtDay: number;
}

export type SanitationKind =
  | 'latrine'
  | 'drainage_ditch'
  | 'stone_sewer'
  | 'septic_basin'
  | 'treatment_plant';

export interface SanitationNode {
  id: string;
  clanId: string;
  kind: SanitationKind;
  x: number;
  y: number;
  z: number;
  capacityPeople: number;
  servedPeople: number;
  treatmentEfficiency: number; // 0.25..0.95
  overflowActive: boolean;
  integrity: number; // 0..100
  builtDay: number;
}

export type HydraulicKind = 'canal' | 'levee' | 'weir' | 'dam';

export interface HydraulicStructure {
  id: string;
  clanId: string;
  kind: HydraulicKind;
  name: string;
  x: number;
  y: number;
  z: number;
  reservoirVolumeL: number;
  maxReservoirVolumeL: number;
  upstreamInflowLPerDay: number;
  downstreamReleaseLPerDay: number;
  floodMitigation: number; // 0..0.9
  overflowActive: boolean;
  hydroTurbineInstalled: boolean;
  hydroOutputKw: number;
  sharedWaterClanIds: string[];
  integrity: number; // 0..100
  builtDay: number;
}

export interface ClanWaterMetrics {
  clanId: string;
  potableScore: number; // 0..1
  sanitationScore: number; // 0..1
  diseaseRisk: number; // 0..1
  irrigationSupplyScore: number; // 0..1
  contamination: number; // 0..1
  floodRisk: number; // 0..1
  aquiferFillRatio: number; // 0..1
  dailyPotableSuppliedL: number;
  dailyPotableDemandL: number;
  hydroKw: number;
}

export interface WaterEngineeringStats {
  wellsDug: number;
  conduitsBuilt: number;
  sanitationBuilt: number;
  hydraulicsBuilt: number;
  totalWaterExtractedL: number;
  totalWaterDeliveredL: number;
  totalLeakageLossL: number;
  overflowEvents: number;
  contaminationEvents: number;
}

export interface SerializedWaterEngineeringState {
  watersheds: WatershedRegion[];
  wells: WaterWell[];
  conduits: WaterConduit[];
  sanitation: SanitationNode[];
  hydraulics: HydraulicStructure[];
  stats: WaterEngineeringStats;
  nextSeq: number;
}

const CONDUIT_SPECS: Record<
  WaterConduitKind,
  { capacityL: number; leakage: number; pressure: number; storageL: number; mat: MaterialId; qty: number }
> = {
  ditch: { capacityL: 1800, leakage: 0.26, pressure: 0.2, storageL: 250, mat: MaterialId.RAW_STONE, qty: 2 },
  stone_aqueduct: { capacityL: 6500, leakage: 0.12, pressure: 1.4, storageL: 1200, mat: MaterialId.STONE_BRICK, qty: 4 },
  clay_pipe: { capacityL: 3200, leakage: 0.14, pressure: 1.1, storageL: 400, mat: MaterialId.CLAY, qty: 4 },
  copper_pipe: { capacityL: 5200, leakage: 0.05, pressure: 2.4, storageL: 600, mat: MaterialId.COPPER_WIRE, qty: 3 },
  iron_pipe: { capacityL: 7800, leakage: 0.04, pressure: 3.1, storageL: 900, mat: MaterialId.IRON_INGOT, qty: 3 },
  steel_pipe: { capacityL: 12000, leakage: 0.02, pressure: 4.2, storageL: 1400, mat: MaterialId.STEEL_INGOT, qty: 3 },
  cistern: { capacityL: 2800, leakage: 0.04, pressure: 0.8, storageL: 14000, mat: MaterialId.STONE_BRICK, qty: 4 },
  water_tower: { capacityL: 9500, leakage: 0.03, pressure: 3.8, storageL: 28000, mat: MaterialId.TIMBER_PLANK, qty: 5 },
};

const SANITATION_SPECS: Record<
  SanitationKind,
  { capacityPeople: number; efficiency: number; mat: MaterialId; qty: number }
> = {
  latrine: { capacityPeople: 18, efficiency: 0.42, mat: MaterialId.WOOD, qty: 3 },
  drainage_ditch: { capacityPeople: 45, efficiency: 0.56, mat: MaterialId.RAW_STONE, qty: 4 },
  stone_sewer: { capacityPeople: 160, efficiency: 0.74, mat: MaterialId.STONE_BRICK, qty: 5 },
  septic_basin: { capacityPeople: 240, efficiency: 0.82, mat: MaterialId.FIRED_BRICK, qty: 5 },
  treatment_plant: { capacityPeople: 900, efficiency: 0.94, mat: MaterialId.CONCRETE, qty: 6 },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class WaterEngineeringSystem {
  public watersheds: WatershedRegion[] = [];
  public wells: WaterWell[] = [];
  public conduits: WaterConduit[] = [];
  public sanitation: SanitationNode[] = [];
  public hydraulics: HydraulicStructure[] = [];
  public stats: WaterEngineeringStats = {
    wellsDug: 0,
    conduitsBuilt: 0,
    sanitationBuilt: 0,
    hydraulicsBuilt: 0,
    totalWaterExtractedL: 0,
    totalWaterDeliveredL: 0,
    totalLeakageLossL: 0,
    overflowEvents: 0,
    contaminationEvents: 0,
  };

  private nextSeq = 1;
  private cachedMetrics = new Map<string, ClanWaterMetrics>();

  public ensureWatershed(clanId: string): WatershedRegion {
    let ws = this.watersheds.find((w) => w.clanId === clanId);
    if (!ws) {
      ws = {
        clanId,
        aquiferVolumeL: 120000,
        maxAquiferVolumeL: 180000,
        dailyRechargeL: 3800,
        dailyDrawdownL: 0,
        surfaceFlowLPerDay: 9500,
        contamination: 0.05,
        floodRisk: 0.08,
      };
      this.watersheds.push(ws);
    }
    return ws;
  }

  public digWell(params: {
    clanId: string;
    x: number;
    y: number;
    z: number;
    lining?: WellLining;
    lift?: WellLift;
    depthM?: number;
    day: number;
    tick?: number;
    instantOperational?: boolean;
    history?: HistoryLog;
  }): WaterWell {
    this.ensureWatershed(params.clanId);
    const lining = params.lining ?? 'stone';
    const lift = params.lift ?? 'bucket';
    const baseYield =
      lift === 'powered_pump'
        ? 6200
        : lift === 'hand_pump'
        ? 2600
        : lift === 'pulley'
        ? 1450
        : 850;
    const well: WaterWell = {
      id: `well_${this.nextSeq++}`,
      clanId: params.clanId,
      x: Math.round(params.x),
      y: Math.round(params.y),
      z: Math.round(params.z),
      stage: params.instantOperational ? 'operational' : 'surveyed',
      excavationProgress: params.instantOperational ? 1 : 0.15,
      lining,
      lift,
      depthM: params.depthM ?? 9,
      drawdownM: 0,
      localContamination: lining === 'unlined' ? 0.14 : 0.04,
      dailyYieldL: baseYield,
      powered: lift === 'powered_pump',
      integrity: 100,
      builtDay: params.day,
    };
    this.wells.push(well);
    this.stats.wellsDug++;
    params.history?.record({
      tick: params.tick ?? 0,
      day: params.day,
      category: 'housing',
      title: `Water Well Site Established (${lining} / ${lift.replace('_', ' ')})`,
      description: `Excavated a ${well.depthM}m ${lining}-lined well supplying up to ${well.dailyYieldL} L/day of groundwater.`,
      clanId: params.clanId,
      location: { x: well.x, y: well.y, z: well.z },
    });
    return well;
  }

  public buildConduit(params: {
    clanId: string;
    kind: WaterConduitKind;
    x: number;
    y: number;
    z: number;
    day: number;
    tick?: number;
    history?: HistoryLog;
  }): WaterConduit {
    this.ensureWatershed(params.clanId);
    const spec = CONDUIT_SPECS[params.kind];
    const conduit: WaterConduit = {
      id: `wcond_${this.nextSeq++}`,
      clanId: params.clanId,
      kind: params.kind,
      x: Math.round(params.x),
      y: Math.round(params.y),
      z: Math.round(params.z),
      capacityLPerDay: spec.capacityL,
      leakageFraction: spec.leakage,
      pressureBar: spec.pressure,
      storedVolumeL: Math.round(spec.storageL * 0.25),
      maxStorageL: spec.storageL,
      deliveredLPerDay: 0,
      integrity: 100,
      builtDay: params.day,
    };
    this.conduits.push(conduit);
    this.stats.conduitsBuilt++;
    params.history?.record({
      tick: params.tick ?? 0,
      day: params.day,
      category: 'housing',
      title: `Water Infrastructure Built: ${params.kind.replace(/_/g, ' ')}`,
      description: `Constructed ${params.kind.replace(/_/g, ' ')} (capacity ${spec.capacityL} L/day, leakage ${Math.round(spec.leakage * 100)}%).`,
      clanId: params.clanId,
      location: { x: conduit.x, y: conduit.y, z: conduit.z },
      landmark: params.kind === 'stone_aqueduct' || params.kind === 'water_tower',
    });
    return conduit;
  }

  public buildSanitation(params: {
    clanId: string;
    kind: SanitationKind;
    x: number;
    y: number;
    z: number;
    day: number;
    tick?: number;
    history?: HistoryLog;
  }): SanitationNode {
    this.ensureWatershed(params.clanId);
    const spec = SANITATION_SPECS[params.kind];
    const node: SanitationNode = {
      id: `san_${this.nextSeq++}`,
      clanId: params.clanId,
      kind: params.kind,
      x: Math.round(params.x),
      y: Math.round(params.y),
      z: Math.round(params.z),
      capacityPeople: spec.capacityPeople,
      servedPeople: 0,
      treatmentEfficiency: spec.efficiency,
      overflowActive: false,
      integrity: 100,
      builtDay: params.day,
    };
    this.sanitation.push(node);
    this.stats.sanitationBuilt++;
    params.history?.record({
      tick: params.tick ?? 0,
      day: params.day,
      category: 'housing',
      title: `Sanitation Built: ${params.kind.replace(/_/g, ' ')}`,
      description: `Commissioned ${params.kind.replace(/_/g, ' ')} serving up to ${spec.capacityPeople} residents (${Math.round(spec.efficiency * 100)}% treatment efficiency).`,
      clanId: params.clanId,
      location: { x: node.x, y: node.y, z: node.z },
      landmark: params.kind === 'stone_sewer' || params.kind === 'treatment_plant',
    });
    return node;
  }

  public buildHydraulicStructure(params: {
    clanId: string;
    kind: HydraulicKind;
    name: string;
    x: number;
    y: number;
    z: number;
    day: number;
    tick?: number;
    hydroTurbineInstalled?: boolean;
    sharedWaterClanIds?: string[];
    history?: HistoryLog;
  }): HydraulicStructure {
    this.ensureWatershed(params.clanId);
    const maxRes =
      params.kind === 'dam' ? 450000 : params.kind === 'weir' ? 95000 : params.kind === 'canal' ? 60000 : 25000;
    const structure: HydraulicStructure = {
      id: `hyd_${this.nextSeq++}`,
      clanId: params.clanId,
      kind: params.kind,
      name: params.name,
      x: Math.round(params.x),
      y: Math.round(params.y),
      z: Math.round(params.z),
      reservoirVolumeL: Math.round(maxRes * 0.4),
      maxReservoirVolumeL: maxRes,
      upstreamInflowLPerDay: params.kind === 'dam' ? 28000 : 12000,
      downstreamReleaseLPerDay: params.kind === 'dam' ? 22000 : 11000,
      floodMitigation: params.kind === 'levee' ? 0.75 : params.kind === 'dam' ? 0.65 : 0.35,
      overflowActive: false,
      hydroTurbineInstalled: Boolean(params.hydroTurbineInstalled),
      hydroOutputKw: 0,
      sharedWaterClanIds: params.sharedWaterClanIds ? [...params.sharedWaterClanIds] : [params.clanId],
      integrity: 100,
      builtDay: params.day,
    };
    this.hydraulics.push(structure);
    this.stats.hydraulicsBuilt++;
    params.history?.record({
      tick: params.tick ?? 0,
      day: params.day,
      category: 'housing',
      title: `Hydraulic Structure Built: ${structure.name}`,
      description: `Completed ${params.kind} "${structure.name}" (reservoir ${Math.round(maxRes / 1000)}k L${structure.hydroTurbineInstalled ? ', hydroelectric turbine fitted' : ''}).`,
      clanId: params.clanId,
      location: { x: structure.x, y: structure.y, z: structure.z },
      landmark: true,
    });
    return structure;
  }

  /**
   * Advances regional aquifers, well excavation & conserved drawdown, conduit flow & leakage,
   * sewage treatment vs water contamination, dam reservoirs/overflows/hydroelectricity, and
   * autonomous knowledge-gated water infrastructure construction.
   */
  public stepWaterSystems(params: {
    dtDays: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    inhabitants: Inhabitant[];
    stockpiles: Stockpile[];
    knowledge: KnowledgeSystem;
    poweredClanIds?: Set<string>;
    history?: HistoryLog;
  }): void {
    const { dtDays, dayCount, tick, clans, inhabitants, stockpiles, knowledge, poweredClanIds, history } = params;
    if (dtDays <= 0) return;

    const season = dayToSeason(dayCount);
    const rainSeasonMult = season === 'Spring' ? 1.35 : season === 'Autumn' ? 1.15 : season === 'Summer' ? 0.68 : 0.92;

    // Count living population per clan in one O(N) pass
    const popByClan = new Map<string, number>();
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (a.alive && a.clanId) {
        popByClan.set(a.clanId, (popByClan.get(a.clanId) ?? 0) + 1);
      }
    }

    for (const clan of clans) {
      const ws = this.ensureWatershed(clan.id);
      const pop = popByClan.get(clan.id) ?? 0;
      const clanWells = this.wells.filter((w) => w.clanId === clan.id);
      const clanConduits = this.conduits.filter((c) => c.clanId === clan.id);
      const clanSanitation = this.sanitation.filter((s) => s.clanId === clan.id);
      const clanHydraulics = this.hydraulics.filter((h) => h.clanId === clan.id);
      const sp = stockpiles.find((s) => s.clanId === clan.id);

      // 1. Aquifer natural rainfall recharge
      const recharge = ws.dailyRechargeL * rainSeasonMult * dtDays;
      ws.aquiferVolumeL = Math.min(ws.maxAquiferVolumeL, ws.aquiferVolumeL + recharge);

      // 2. Advance well excavations & conserved groundwater extraction
      let extractedL = 0;
      for (const well of clanWells) {
        if (well.stage !== 'operational') {
          well.stage = 'excavating';
          well.excavationProgress = clamp(well.excavationProgress + dtDays * 0.22, 0, 1);
          if (well.excavationProgress >= 1) {
            well.stage = 'operational';
          }
          continue;
        }
        const hasPower = poweredClanIds?.has(clan.id) ?? false;
        const liftMult = well.lift === 'powered_pump' && !hasPower ? 0.35 : 1.0;
        const desiredL = well.dailyYieldL * liftMult * dtDays;
        const actualL = Math.min(ws.aquiferVolumeL, desiredL);
        ws.aquiferVolumeL = Math.max(0, ws.aquiferVolumeL - actualL);
        extractedL += actualL;
        const fillRatio = ws.aquiferVolumeL / Math.max(1, ws.maxAquiferVolumeL);
        well.drawdownM = Number(((1 - fillRatio) * well.depthM * 0.85).toFixed(2));
        // Unlined wells absorb watershed contamination faster than brick/reinforced wells
        const liningShield =
          well.lining === 'reinforced' ? 0.15 : well.lining === 'brick' ? 0.3 : well.lining === 'stone' ? 0.45 : 0.85;
        well.localContamination = Number(clamp(ws.contamination * liningShield, 0, 1).toFixed(3));
      }
      ws.dailyDrawdownL = Number((extractedL / Math.max(0.01, dtDays)).toFixed(1));
      this.stats.totalWaterExtractedL += Math.round(extractedL);

      // 3. Hydraulic structures (dams/weirs/canals): conserved reservoir inflows, releases, overflow & hydro kW
      let totalHydroKw = 0;
      let hydraulicIrrigationL = 0;
      let floodMitigationSum = 0;
      let anyOverflow = false;
      for (const h of clanHydraulics) {
        const inflow = h.upstreamInflowLPerDay * rainSeasonMult * dtDays;
        const release = Math.min(h.reservoirVolumeL + inflow, h.downstreamReleaseLPerDay * dtDays);
        let nextVol = h.reservoirVolumeL + inflow - release;
        if (nextVol > h.maxReservoirVolumeL) {
          h.overflowActive = true;
          anyOverflow = true;
          this.stats.overflowEvents++;
          nextVol = h.maxReservoirVolumeL;
        } else {
          h.overflowActive = false;
        }
        h.reservoirVolumeL = Math.round(Math.max(0, nextVol));
        floodMitigationSum += h.floodMitigation;
        if (h.kind === 'canal' || h.kind === 'dam' || h.kind === 'weir') {
          hydraulicIrrigationL += release * 0.45;
        }
        if (h.hydroTurbineInstalled && h.kind === 'dam') {
          const headRatio = clamp(h.reservoirVolumeL / Math.max(1, h.maxReservoirVolumeL), 0.15, 1);
          // Physically grounded hydro output proportional to release flow & hydraulic head
          h.hydroOutputKw = Number(((release / Math.max(0.01, dtDays)) / 900 * headRatio * (h.integrity / 100)).toFixed(2));
          totalHydroKw += h.hydroOutputKw;
        } else {
          h.hydroOutputKw = 0;
        }
      }
      const baseFloodRisk = season === 'Spring' ? 0.24 : season === 'Autumn' ? 0.14 : 0.06;
      ws.floodRisk = Number(
        clamp(baseFloodRisk * (1 - Math.min(0.85, floodMitigationSum)) + (anyOverflow ? 0.45 : 0), 0, 1).toFixed(3)
      );

      // 4. Water supply conduits: conserved flow minus real leakage loss
      let totalDeliveredL = extractedL;
      const surfaceAvailableL = ws.surfaceFlowLPerDay * rainSeasonMult * dtDays * 0.35 + hydraulicIrrigationL;
      let remainingSourceL = extractedL + surfaceAvailableL;
      let totalConduitStorageFill = 0;

      for (const c of clanConduits) {
        const intakeL = Math.min(remainingSourceL, c.capacityLPerDay * dtDays);
        remainingSourceL = Math.max(0, remainingSourceL - intakeL);
        const leakageL = intakeL * c.leakageFraction;
        const netL = Math.max(0, intakeL - leakageL);
        this.stats.totalLeakageLossL += Math.round(leakageL);
        // Buffer surplus into cisterns / water towers
        const room = Math.max(0, c.maxStorageL - c.storedVolumeL);
        const toStore = Math.min(room, netL * 0.25);
        c.storedVolumeL = Math.round(c.storedVolumeL + toStore);
        const delivered = netL - toStore;
        c.deliveredLPerDay = Math.round(delivered / Math.max(0.01, dtDays));
        totalDeliveredL += delivered;
        totalConduitStorageFill += c.storedVolumeL / Math.max(1, c.maxStorageL);
      }
      this.stats.totalWaterDeliveredL += Math.round(totalDeliveredL);

      // 5. Sanitation & sewage treatment vs regional contamination & disease risk
      let totalSanCap = 0;
      let weightedEff = 0;
      for (const s of clanSanitation) {
        totalSanCap += s.capacityPeople;
        weightedEff += s.capacityPeople * s.treatmentEfficiency;
      }
      const avgTreatmentEff = totalSanCap > 0 ? weightedEff / totalSanCap : 0;
      const coveredRatio = pop > 0 ? clamp(totalSanCap / pop, 0, 1) : 1;
      for (const s of clanSanitation) {
        const share = totalSanCap > 0 ? s.capacityPeople / totalSanCap : 0;
        s.servedPeople = Math.round(pop * share);
        s.overflowActive = pop > totalSanCap && s.servedPeople > s.capacityPeople;
      }

      // Untreated sewage raises contamination; clean treatment + natural stream dilution cleanses it
      const untreatedLoad = pop * (1 - coveredRatio * avgTreatmentEff);
      const contaminationGain = (untreatedLoad / 320) * 0.03 * dtDays;
      const naturalCleansing = (0.015 + avgTreatmentEff * 0.04 * coveredRatio) * dtDays;
      ws.contamination = Number(clamp(ws.contamination + contaminationGain - naturalCleansing, 0.01, 1).toFixed(3));
      if (ws.contamination > 0.45) {
        this.stats.contaminationEvents++;
      }

      // 6. Compute potable water score, sanitation score, disease risk, and irrigation supply score
      const dailyDemandL = Math.max(250, pop * 55); // ~55L/person/day drinking + hygiene + cooking
      const dailySuppliedL =
        (totalDeliveredL / Math.max(0.01, dtDays)) +
        Math.min(dailyDemandL * 0.65, ws.surfaceFlowLPerDay * 0.25);
      const supplyRatio = clamp(dailySuppliedL / dailyDemandL, 0, 1.2);
      const purity = clamp(1 - ws.contamination * 1.15, 0.05, 1);
      const potableScore = Number(clamp(supplyRatio * 0.65 + purity * 0.35 + (totalConduitStorageFill > 0 ? 0.05 : 0), 0, 1).toFixed(2));
      const sanitationScore = Number(clamp(coveredRatio * (0.4 + avgTreatmentEff * 0.6), 0, 1).toFixed(2));
      const diseaseRisk = Number(
        clamp(ws.contamination * 0.65 + (1 - sanitationScore) * 0.25 + (anyOverflow ? 0.18 : 0), 0, 1).toFixed(2)
      );
      const irrigationSupplyScore = Number(
        clamp(
          (clanConduits.length * 0.22 + clanHydraulics.length * 0.35 + (ws.aquiferVolumeL / ws.maxAquiferVolumeL) * 0.2),
          0,
          1
        ).toFixed(2)
      );

      this.cachedMetrics.set(clan.id, {
        clanId: clan.id,
        potableScore,
        sanitationScore,
        diseaseRisk,
        irrigationSupplyScore,
        contamination: ws.contamination,
        floodRisk: ws.floodRisk,
        aquiferFillRatio: Number((ws.aquiferVolumeL / Math.max(1, ws.maxAquiferVolumeL)).toFixed(2)),
        dailyPotableSuppliedL: Math.round(dailySuppliedL),
        dailyPotableDemandL: Math.round(dailyDemandL),
        hydroKw: Number(totalHydroKw.toFixed(2)),
      });

      // 7. Autonomous knowledge-gated water & sanitation progression (conserves real materials!)
      if (sp && pop >= 4) {
        if (clanWells.length === 0 && knowledge.hasClan(clan.id, 'masonry_sanitation') && getItemCount(sp.inventory, MaterialId.RAW_STONE) >= 3) {
          removeItemFromInventory(sp.inventory, MaterialId.RAW_STONE, 3);
          this.digWell({
            clanId: clan.id,
            x: clan.territoryCenter.x - 4,
            y: sp.position.y,
            z: clan.territoryCenter.z + 4,
            lining: 'stone',
            lift: knowledge.hasClan(clan.id, 'timber_framing') ? 'pulley' : 'bucket',
            day: dayCount,
            tick,
            history,
          });
        }
        if (clanSanitation.length === 0 && pop >= 6 && getItemCount(sp.inventory, MaterialId.WOOD) >= 3) {
          removeItemFromInventory(sp.inventory, MaterialId.WOOD, 3);
          this.buildSanitation({
            clanId: clan.id,
            kind: 'latrine',
            x: clan.territoryCenter.x - 8,
            y: sp.position.y,
            z: clan.territoryCenter.z - 8,
            day: dayCount,
            tick,
            history,
          });
        } else if (
          pop > totalSanCap &&
          knowledge.hasClan(clan.id, 'masonry_sanitation') &&
          getItemCount(sp.inventory, MaterialId.STONE_BRICK) >= 5 &&
          clanSanitation.length < 4
        ) {
          removeItemFromInventory(sp.inventory, MaterialId.STONE_BRICK, 5);
          this.buildSanitation({
            clanId: clan.id,
            kind: 'stone_sewer',
            x: clan.territoryCenter.x - 6,
            y: sp.position.y,
            z: clan.territoryCenter.z - 6,
            day: dayCount,
            tick,
            history,
          });
        }
        if (
          clanConduits.length === 0 &&
          knowledge.hasClan(clan.id, 'irrigation') &&
          getItemCount(sp.inventory, MaterialId.RAW_STONE) >= 2
        ) {
          removeItemFromInventory(sp.inventory, MaterialId.RAW_STONE, 2);
          this.buildConduit({
            clanId: clan.id,
            kind: 'ditch',
            x: clan.territoryCenter.x + 5,
            y: sp.position.y,
            z: clan.territoryCenter.z + 3,
            day: dayCount,
            tick,
            history,
          });
        }
      }
    }
  }

  public getClanWaterMetrics(clanId: string): ClanWaterMetrics {
    const existing = this.cachedMetrics.get(clanId);
    if (existing) return existing;
    const ws = this.ensureWatershed(clanId);
    return {
      clanId,
      potableScore: Number(clamp(1 - ws.contamination, 0.2, 0.9).toFixed(2)),
      sanitationScore: 0.55,
      diseaseRisk: Number(clamp(ws.contamination * 0.6 + 0.1, 0, 1).toFixed(2)),
      irrigationSupplyScore: 0.2,
      contamination: ws.contamination,
      floodRisk: ws.floodRisk,
      aquiferFillRatio: Number((ws.aquiferVolumeL / Math.max(1, ws.maxAquiferVolumeL)).toFixed(2)),
      dailyPotableSuppliedL: 800,
      dailyPotableDemandL: 600,
      hydroKw: 0,
    };
  }

  public getClanIrrigationBonuses(): Record<string, number> {
    const map: Record<string, number> = {};
    for (const [clanId, m] of this.cachedMetrics.entries()) {
      map[clanId] = m.irrigationSupplyScore;
    }
    return map;
  }

  public getTotalHydroOutputKw(clanId?: string): number {
    let total = 0;
    for (const h of this.hydraulics) {
      if (clanId && h.clanId !== clanId) continue;
      total += h.hydroOutputKw;
    }
    return Number(total.toFixed(2));
  }

  public getSummary() {
    return {
      watersheds: this.watersheds.length,
      wells: this.wells.length,
      operationalWells: this.wells.filter((w) => w.stage === 'operational').length,
      conduits: this.conduits.length,
      sanitationNodes: this.sanitation.length,
      hydraulicStructures: this.hydraulics.length,
      totalHydroKw: this.getTotalHydroOutputKw(),
      stats: { ...this.stats },
    };
  }

  public exportState(): SerializedWaterEngineeringState {
    return {
      watersheds: JSON.parse(JSON.stringify(this.watersheds)),
      wells: JSON.parse(JSON.stringify(this.wells)),
      conduits: JSON.parse(JSON.stringify(this.conduits)),
      sanitation: JSON.parse(JSON.stringify(this.sanitation)),
      hydraulics: JSON.parse(JSON.stringify(this.hydraulics)),
      stats: JSON.parse(JSON.stringify(this.stats)),
      nextSeq: this.nextSeq,
    };
  }

  public importState(data?: SerializedWaterEngineeringState | null): void {
    this.cachedMetrics.clear();
    if (!data) {
      this.watersheds = [];
      this.wells = [];
      this.conduits = [];
      this.sanitation = [];
      this.hydraulics = [];
      this.nextSeq = 1;
      return;
    }
    this.watersheds = JSON.parse(JSON.stringify(data.watersheds ?? []));
    this.wells = JSON.parse(JSON.stringify(data.wells ?? []));
    this.conduits = JSON.parse(JSON.stringify(data.conduits ?? []));
    this.sanitation = JSON.parse(JSON.stringify(data.sanitation ?? []));
    this.hydraulics = JSON.parse(JSON.stringify(data.hydraulics ?? []));
    this.stats = data.stats
      ? JSON.parse(JSON.stringify(data.stats))
      : {
          wellsDug: 0,
          conduitsBuilt: 0,
          sanitationBuilt: 0,
          hydraulicsBuilt: 0,
          totalWaterExtractedL: 0,
          totalWaterDeliveredL: 0,
          totalLeakageLossL: 0,
          overflowEvents: 0,
          contaminationEvents: 0,
        };
    this.nextSeq = Number(data.nextSeq ?? 1);
  }
}
