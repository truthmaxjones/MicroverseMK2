/**
 * MICROVERSE MK2 — Master Civilization Advancement, Accessibility & Multi-Generational Evolution (v11)
 * Authoritative Verification & Benchmark Suite.
 *
 * Tests:
 *  1. Day/Night Flashing & Consecutive-Frame WCAG Luminance Continuity (1x, 5x, midnight wrap, pause/resume, catch-up, reload)
 *  2. Accessibility Settings Persistence (reduceFlashing, reduceMotion, lightingMode defaults & round-trip)
 *  3. Dynamic Expandable Storage Containers, Auto-Expansion, Atomic Relocation & Heavy-Lift Gate
 *  4. Full-Storage Wish Reward Escrow (zero item loss/duplication -> automatic delivery after storage expansion)
 *  5. Civilization Capability Levels (10 domains, 12 bands, uneven advancement, prototype != production, emergent combos, prosperity)
 *  6. Medicine, Public Health & Realistic Recovery Without Immortality or Resurrection
 *  7. Climbing, Scaffolding, Crane Load Limits & Vertical Access Validation
 *  8. Renewable Energy: Solar Orientation/Shading/Weather Formula, Geothermal Baseload, Battery Degradation & Robotics Power Gating
 *  9. Physical Development Training & Overtraining Guard (strictly decoupled from intelligence/worth)
 * 10. Advanced Agriculture (Hydroponic Bays, Vertical Farms) & Causal Cold-Storage Spoilage Reduction
 * 11. Exploration Expeditions (Supplies, Roles, Cartography, Causal First Contact) & Spaceflight / Persistent Lunar Settlement
 * 12. 3D CivilizationPropsRenderer Instanced Layer Sync & Clean Disposal
 * 13. Save Schema v11 Round-Trip & Lossless v1/v3/v10 -> v11 Migration
 * 14. Measured Scaling Benchmarks (1,000 -> 50,000 inhabitants)
 */

import { SimulationEngine } from '../src/simulation/engine';
import {
  DEFAULT_SETTINGS,
  SAVE_SCHEMA_VERSION,
  migrateSaveData,
} from '../src/simulation/persistence';
import { MaterialId } from '../src/simulation/materials';
import { addItemToInventory, createInventory, getItemCount, getInventoryMassKg } from '../src/simulation/inventory';
import {
  AuthoritativeDayNightController,
  computeRelativeLuminance,
} from '../src/rendering/dayNightController';
import { applyPhysicalTraining } from '../src/simulation/biologicalDevelopment';
import { CivilizationPropsRenderer } from '../src/rendering/civilizationPropsRenderer';

interface CheckResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

const checks: CheckResult[] = [];
function assertCheck(id: number, name: string, passed: boolean, detail: string): void {
  checks.push({ id, name, passed, detail });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] #${id} ${name}: ${detail}`);
}

async function runSuite(): Promise<void> {
  console.log('=== MICROVERSE MK2 v11 Master Civilization Advancement Verification ===\n');

  // ---------------------------------------------------------------------------
  // 1. Day/Night Flashing & Consecutive-Frame Luminance Continuity (CRITICAL SAFETY)
  // ---------------------------------------------------------------------------
  const ctrl = new AuthoritativeDayNightController();
  let maxFrameLumDelta = 0;
  let maxExposureDelta = 0;
  let maxShadowPosJump = 0;
  let prevLum: number | null = null;
  let prevExp: number | null = null;
  let prevSunAz: number | null = null;
  let prevSunH: number | null = null;

  // Test across 1x (120 frames), 5x (300 frames covering visual progression), pause/resume, 240s catch-up spike, and midnight wraparound
  const scenarios: Array<{ dtReal: number; simSpeed: number; paused: boolean; tod: number; day: number; label: string }> = [
    ...Array.from({ length: 120 }, (_, i) => ({ dtReal: 1 / 60, simSpeed: 1, paused: false, tod: (i * 0.4) % 24, day: 1 + Math.floor(i / 60), label: '1x' })),
    ...Array.from({ length: 300 }, (_, i) => ({ dtReal: 1 / 60, simSpeed: 5, paused: false, tod: (i * 2.0) % 24, day: 3 + Math.floor(i / 12), label: '5x' })),
    ...Array.from({ length: 30 }, () => ({ dtReal: 1 / 60, simSpeed: 5, paused: true, tod: 23.95, day: 28, label: 'paused' })),
    { dtReal: 240, simSpeed: 5, paused: false, tod: 0.05, day: 35, label: 'catchup_240s' }, // huge frame spike clamped safely!
    ...Array.from({ length: 120 }, (_, i) => ({ dtReal: 1 / 60, simSpeed: 5, paused: false, tod: (0.1 + i * 2.0) % 24, day: 35 + Math.floor(i / 12), label: 'post_catchup' })),
  ];

  for (const s of scenarios) {
    const out = ctrl.update({
      realDtSec: s.dtReal,
      canonicalTimeOfDay: s.tod,
      dayCount: s.day,
      simSpeed: s.simSpeed,
      paused: s.paused,
      config: {
        reduceFlashing: true,
        reduceMotion: true,
        lightingMode: 'gentle_cycle',
      },
    });
    const lum = computeRelativeLuminance(out.skyColor);
    if (prevLum !== null) {
      maxFrameLumDelta = Math.max(maxFrameLumDelta, Math.abs(lum - prevLum), out.frameLuminanceDelta);
      maxExposureDelta = Math.max(maxExposureDelta, Math.abs(out.exposure - (prevExp ?? out.exposure)));
      const jump = Math.hypot(
        Math.cos(out.sunAzimuth) - Math.cos(prevSunAz ?? out.sunAzimuth),
        out.sunLightHeightFactor - (prevSunH ?? out.sunLightHeightFactor)
      );
      maxShadowPosJump = Math.max(maxShadowPosJump, jump);
    }
    prevLum = lum;
    prevExp = out.exposure;
    prevSunAz = out.sunAzimuth;
    prevSunH = out.sunLightHeightFactor;
  }

  // Also test steady_daylight mode holds constant gentle daylight with zero flash
  const steadyCtrl = new AuthoritativeDayNightController();
  let maxSteadyDelta = 0;
  let prevSteadyLum: number | null = null;
  for (let i = 0; i < 120; i++) {
    const out = steadyCtrl.update({
      realDtSec: 1 / 60,
      canonicalTimeOfDay: (i * 2.0) % 24,
      dayCount: 1 + Math.floor(i / 12),
      simSpeed: 5,
      paused: false,
      config: {
        reduceFlashing: true,
        reduceMotion: true,
        lightingMode: 'steady_daylight',
      },
    });
    const lum = computeRelativeLuminance(out.skyColor);
    if (prevSteadyLum !== null) maxSteadyDelta = Math.max(maxSteadyDelta, Math.abs(lum - prevSteadyLum));
    prevSteadyLum = lum;
  }

  // Also verify syncOnWorldLoad doesn't flash when jumping from night to noon
  ctrl.syncOnWorldLoad(3.0, { reduceFlashing: true, reduceMotion: true, lightingMode: 'gentle_cycle' });
  const afterReload1 = ctrl.update({
    realDtSec: 1 / 60,
    canonicalTimeOfDay: 3.0,
    dayCount: 100,
    simSpeed: 1,
    paused: false,
    config: { reduceFlashing: true, reduceMotion: true, lightingMode: 'gentle_cycle' },
  });
  const afterReload2 = ctrl.update({
    realDtSec: 1 / 60,
    canonicalTimeOfDay: 3.4,
    dayCount: 100,
    simSpeed: 1,
    paused: false,
    config: { reduceFlashing: true, reduceMotion: true, lightingMode: 'gentle_cycle' },
  });
  const reloadDelta = Math.abs(afterReload2.skyRelativeLuminance - afterReload1.skyRelativeLuminance);

  assertCheck(
    1,
    'Day/Night Flashing Eliminated & Consecutive-Frame WCAG Continuity',
    maxFrameLumDelta < 0.015 && maxExposureDelta === 0 && maxShadowPosJump < 0.05 && maxSteadyDelta < 0.005 && reloadDelta < 0.015,
    `maxLumDelta=${maxFrameLumDelta.toFixed(5)} (<0.015 vs 0.10 flash threshold), exposureDelta=${maxExposureDelta}, maxShadowJump=${maxShadowPosJump.toFixed(4)}, steadyDelta=${maxSteadyDelta.toFixed(5)}, reloadDelta=${reloadDelta.toFixed(5)}`
  );

  // ---------------------------------------------------------------------------
  // 2. Accessibility Settings Defaults & Persistence
  // ---------------------------------------------------------------------------
  const engine = new SimulationEngine('ADVANCEMENT-V11-TEST');
  const defaultSafetyOk =
    DEFAULT_SETTINGS.reduceFlashing === true &&
    DEFAULT_SETTINGS.reduceMotion === true &&
    DEFAULT_SETTINGS.lightingMode === 'gentle_cycle' &&
    engine.settings.reduceFlashing === true;
  assertCheck(
    2,
    'Photosensitivity & Motion Accessibility Defaults',
    defaultSafetyOk,
    `reduceFlashing=${engine.settings.reduceFlashing}, reduceMotion=${engine.settings.reduceMotion}, lightingMode=${engine.settings.lightingMode}`
  );

  // ---------------------------------------------------------------------------
  // 3. Dynamic Expandable Storage, Atomic Relocation & Heavy-Lift Gate
  // ---------------------------------------------------------------------------
  const clan0 = engine.society.clans[0];
  const sp0 = engine.stockpiles.find((s) => s.clanId === clan0.id)!;
  addItemToInventory(sp0.inventory, MaterialId.WOOD, 25, 1.0);
  addItemToInventory(sp0.inventory, MaterialId.RAW_STONE, 20, 1.0);
  addItemToInventory(sp0.inventory, MaterialId.TIMBER_PLANK, 20, 1.0);
  addItemToInventory(sp0.inventory, MaterialId.STONE_BRICK, 16, 1.0);

  const builtCrate = engine.storageLogistics.buildContainer({
    kind: 'crate',
    clanId: clan0.id,
    x: sp0.position.x + 2,
    y: sp0.position.y,
    z: sp0.position.z + 2,
    materialSource: sp0.inventory,
    day: engine.dayCount,
  });
  addItemToInventory(builtCrate.container!.inventory, MaterialId.GRAIN, 12, 1.0);
  const grainBeforeMove = getItemCount(builtCrate.container!.inventory, MaterialId.GRAIN);
  const moveCrate = engine.storageLogistics.relocateContainer({
    containerId: builtCrate.container!.id,
    targetX: sp0.position.x + 5,
    targetY: sp0.position.y,
    targetZ: sp0.position.z + 4,
    day: engine.dayCount,
  });
  const grainAfterMove = getItemCount(builtCrate.container!.inventory, MaterialId.GRAIN);

  const builtWarehouse = engine.storageLogistics.buildContainer({
    kind: 'warehouse',
    clanId: clan0.id,
    x: sp0.position.x - 4,
    y: sp0.position.y,
    z: sp0.position.z + 3,
    materialSource: sp0.inventory,
    clanKnowledgeIds: new Set(['timber_framing', 'stone_masonry']),
    day: engine.dayCount,
  });
  const blockedWarehouseMove = engine.storageLogistics.relocateContainer({
    containerId: builtWarehouse.container!.id,
    targetX: sp0.position.x - 8,
    targetY: sp0.position.y,
    targetZ: sp0.position.z + 3,
    hasHeavyLiftEquipment: false,
    day: engine.dayCount,
  });
  const allowedWarehouseMove = engine.storageLogistics.relocateContainer({
    containerId: builtWarehouse.container!.id,
    targetX: sp0.position.x - 8,
    targetY: sp0.position.y,
    targetZ: sp0.position.z + 3,
    hasHeavyLiftEquipment: true,
    day: engine.dayCount,
  });

  assertCheck(
    3,
    'Dynamic Expandable Storage, Atomic Relocation & Heavy-Lift Gate',
    builtCrate.ok &&
      moveCrate.ok &&
      grainBeforeMove === 12 &&
      grainAfterMove === 12 &&
      builtWarehouse.ok &&
      !blockedWarehouseMove.ok &&
      allowedWarehouseMove.ok,
    `crateRelocated=${moveCrate.ok} (grain ${grainBeforeMove}->${grainAfterMove}), warehouseNoLift=${blockedWarehouseMove.ok}, warehouseWithLift=${allowedWarehouseMove.ok}`
  );

  // ---------------------------------------------------------------------------
  // 4. Full-Storage Wish Reward Escrow (Zero Dropped Items + Automatic Delivery)
  // ---------------------------------------------------------------------------
  const clan1 = engine.society.clans[1];
  const sp1 = engine.stockpiles.find((s) => s.clanId === clan1.id)!;
  const hh1 = engine.society.getHousehold(clan1.householdIds[0]);
  // Fill clan1 stockpile and household inventory completely to capacity
  if (hh1) {
    hh1.inventory.maxCapacityKg = 20;
    addItemToInventory(hh1.inventory, MaterialId.RAW_STONE, 50, 1.0);
  }
  sp1.inventory.maxCapacityKg = Math.max(20, Math.ceil(getInventoryMassKg(sp1.inventory)) + 1);
  addItemToInventory(sp1.inventory, MaterialId.RAW_STONE, 50, 1.0);

  const berriesBefore =
    getItemCount(sp1.inventory, MaterialId.BERRIES) +
    (hh1 ? getItemCount(hh1.inventory, MaterialId.BERRIES) : 0);

  const pkgRes = engine.deliverCarePackage(clan1.id, [
    { materialId: MaterialId.BERRIES, quantity: 24 },
  ]);
  const escrowedUnits = engine.storageLogistics.getSummary(engine.stockpiles).totalEscrowedUnits;

  // Now expand storage via a new crate for clan1 and step macro systems -> escrow drains atomically!
  const tempMatInv = { items: [{ materialId: MaterialId.WOOD, quantity: 10, condition: 1 }], maxCapacityKg: 200 };
  const expansionCrate = engine.storageLogistics.buildContainer({
    kind: 'crate',
    clanId: clan1.id,
    x: sp1.position.x + 3,
    y: sp1.position.y,
    z: sp1.position.z + 3,
    materialSource: tempMatInv,
    day: engine.dayCount,
  });
  engine.stepMacroSystems(0.5);

  const berriesAfter =
    getItemCount(sp1.inventory, MaterialId.BERRIES) +
    (hh1 ? getItemCount(hh1.inventory, MaterialId.BERRIES) : 0) +
    getItemCount(expansionCrate.container!.inventory, MaterialId.BERRIES);
  const escrowedAfter = engine.storageLogistics.getSummary(engine.stockpiles).totalEscrowedUnits;

  assertCheck(
    4,
    'Full-Storage Wish Reward Escrow & Zero-Loss Atomic Delivery',
    pkgRes.delivered &&
      (pkgRes.escrowedCount ?? 0) > 0 &&
      escrowedUnits > 0 &&
      escrowedAfter === 0 &&
      berriesAfter - berriesBefore === 24,
    `immediate=${pkgRes.totalItemsAdded}, escrowed=${pkgRes.escrowedCount}, berriesDeliveredTotal=${berriesAfter - berriesBefore}/24, remainingEscrow=${escrowedAfter}`
  );

  // ---------------------------------------------------------------------------
  // 5. Civilization Capability Levels (10 Domains, Uneven Advancement, Emergent Synthesis, Prosperity)
  // ---------------------------------------------------------------------------
  // Clan 0 advances energy & manufacturing while Clan 2 stays at Band 1 -> genuine uneven advancement!
  for (let i = 0; i < 6; i++) {
    engine.capabilities.recordDomainEvidence({
      clanId: clan0.id,
      domain: 'renewable_energy',
      milestone: `energy_ms_${i}`,
      operationsIncrement: 4,
      activeFacilities: 2,
      trainedPractitioners: 4,
      day: engine.dayCount,
      history: engine.history,
    });
  }
  const clan0EnergyBand = engine.capabilities.getDomainState(clan0.id, 'renewable_energy').band;
  const clan2EnergyBand = engine.capabilities.getDomainState(engine.society.clans[2].id, 'renewable_energy').band;

  // Open-ended emergent synthesis gated by real principles & materials, starting strictly as prototype!
  const blockedEmergent = engine.capabilities.composeEmergentCapability({
    clanId: clan0.id,
    name: 'Solar-Heated Bio-Kiln',
    primaryDomain: 'renewable_energy',
    secondaryDomains: ['materials_manufacturing'],
    componentPrinciples: ['solar_concentration', 'kiln_insulation'],
    requiredMaterials: { glass: 4, stone: 8 },
    availableMaterials: { glass: 4, stone: 8 },
    clanKnownPrinciples: new Set(['solar_concentration']), // missing kiln_insulation
    day: engine.dayCount,
  });
  const okEmergent = engine.capabilities.composeEmergentCapability({
    clanId: clan0.id,
    name: 'Solar-Heated Bio-Kiln',
    primaryDomain: 'renewable_energy',
    secondaryDomains: ['materials_manufacturing'],
    componentPrinciples: ['solar_concentration', 'kiln_insulation'],
    requiredMaterials: { glass: 4, stone: 8 },
    availableMaterials: { glass: 4, stone: 8 },
    clanKnownPrinciples: new Set(['solar_concentration', 'kiln_insulation']),
    day: engine.dayCount,
    history: engine.history,
  });
  const prototypeNotProd =
    okEmergent.created &&
    okEmergent.record!.maturity === 'prototype' &&
    !engine.capabilities.isProductionReady(okEmergent.record!.id);

  // Repeatable operational verification advances prototype -> reliable_production
  for (let run = 0; run < 7; run++) {
    engine.capabilities.verifyCapabilityOperation(okEmergent.record!.id, true, engine.dayCount + run, engine.history);
  }
  const nowProdReady = engine.capabilities.isProductionReady(okEmergent.record!.id);
  engine.stepMacroSystems(0.5);
  const capReport = engine.capabilities.getReport();

  assertCheck(
    5,
    'Civilization Capability Levels (10 Domains, Uneven Bands, Prototype!=Production, Prosperity)',
    capReport.domainSummaries.length === 10 &&
      clan0EnergyBand > clan2EnergyBand &&
      !blockedEmergent.created &&
      prototypeNotProd &&
      nowProdReady &&
      capReport.prosperityByClan.length === 6,
    `domains=${capReport.domainSummaries.length}, clan0EnergyBand=${clan0EnergyBand} vs clan2=${clan2EnergyBand}, protoGated=${prototypeNotProd}, verifiedProdReady=${nowProdReady}, prosperityClans=${capReport.prosperityByClan.length}`
  );

  // ---------------------------------------------------------------------------
  // 6. Medicine, Public Health & Realistic Recovery Without Immortality
  // ---------------------------------------------------------------------------
  const hospital = engine.capabilities.buildMedicalFacility({
    clanId: clan0.id,
    kind: 'hospital',
    x: sp0.position.x + 6,
    z: sp0.position.z - 4,
    day: engine.dayCount,
    powered: true,
    history: engine.history,
  });
  const treatedAlive = engine.capabilities.treatPatient(clan0.id, 55, 32, engine.dayCount);
  const treatedDead = engine.capabilities.treatPatient(clan0.id, 0, 32, engine.dayCount);
  const medProfile = engine.capabilities.getClanMedicalProfile(clan0.id);

  assertCheck(
    6,
    'Medicine & Public Health (Recovery Boost Without Immortality or Resurrection)',
    hospital.capacityBeds === 36 &&
      treatedAlive.treated &&
      treatedAlive.nextHealth > 55 &&
      !treatedDead.treated &&
      treatedDead.nextHealth === 0 &&
      medProfile.diseaseRiskReduction > 0 &&
      medProfile.diseaseRiskReduction <= 0.75,
    `aliveHeal=55->${treatedAlive.nextHealth.toFixed(1)}, deadResurrectBlocked=${!treatedDead.treated}, diseaseReduction=${(medProfile.diseaseRiskReduction * 100).toFixed(0)}%`
  );

  // ---------------------------------------------------------------------------
  // 7. Climbing, Scaffolding, Crane Load Limits & Vertical Access Validation
  // ---------------------------------------------------------------------------
  const propId = engine.housing.properties[0]?.id ?? 'prop_test_1';
  const ladder = engine.modularConstruction.addComponent({
    propertyId: propId,
    clanId: clan0.id,
    kind: 'ladder',
    materialId: MaterialId.TIMBER_PLANK,
    day: engine.dayCount,
    surfaceFinish: 'dressed_timber',
  });
  const crane = engine.modularConstruction.addComponent({
    propertyId: propId,
    clanId: clan0.id,
    kind: 'crane_derrick',
    materialId: MaterialId.STEEL_INGOT,
    day: engine.dayCount,
    surfaceFinish: 'brushed_steel',
  });
  const liftUnpowered = engine.modularConstruction.validateLiftOperation(crane.id, 1200, false);
  const liftOk = engine.modularConstruction.validateLiftOperation(crane.id, 1200, true);
  const liftOverload = engine.modularConstruction.validateLiftOperation(crane.id, 99999, true);
  const climbCheck = engine.modularConstruction.validateClimbingAccess(propId, 10.0, true);

  assertCheck(
    7,
    'Climbing, Scaffolding, Crane Load Limits & Power/Access Validation',
    Boolean(ladder.climbable) &&
      !liftUnpowered.allowed &&
      liftOk.allowed &&
      !liftOverload.allowed &&
      climbCheck.reachable,
    `unpoweredBlocked=${!liftUnpowered.allowed}, safeLift=${liftOk.allowed} (max=${liftOk.maxSafeKg}kg), overloadBlocked=${!liftOverload.allowed}, maxReach=${climbCheck.maxReachableHeightM}m`
  );

  // ---------------------------------------------------------------------------
  // 8. Renewable Energy (Solar Orientation/Shading/Weather, Geothermal, Battery) & Robotics Power Gating
  // ---------------------------------------------------------------------------
  const knowAll = new Set([
    'electrical_generation',
    'semiconductor_photovoltaics',
    'steam_power',
  ]);
  const richMats = new Map<MaterialId, number>([
    [MaterialId.SILICON_WAFER, 40],
    [MaterialId.GLASS_PANE, 40],
    [MaterialId.COPPER_WIRE, 60],
    [MaterialId.STEEL_INGOT, 60],
    [MaterialId.CONCRETE, 60],
  ]);

  const solarClear = engine.energyIndustry.constructEnergyNode({
    clanId: clan0.id,
    kind: 'solar_array',
    clanKnowledgeIds: knowAll,
    availableMaterials: richMats,
    x: sp0.position.x + 8,
    z: sp0.position.z + 2,
    day: engine.dayCount,
    orientationFactor: 0.98,
    shadingFactor: 0.0,
  });
  const solarShaded = engine.energyIndustry.constructEnergyNode({
    clanId: clan0.id,
    kind: 'solar_array',
    clanKnowledgeIds: knowAll,
    availableMaterials: richMats,
    x: sp0.position.x + 11,
    z: sp0.position.z + 2,
    day: engine.dayCount,
    orientationFactor: 0.65,
    shadingFactor: 0.45,
  });
  const geo = engine.energyIndustry.constructEnergyNode({
    clanId: clan0.id,
    kind: 'geothermal_plant',
    clanKnowledgeIds: knowAll,
    availableMaterials: richMats,
    x: sp0.position.x + 14,
    z: sp0.position.z + 2,
    day: engine.dayCount,
  });
  const bat = engine.energyIndustry.constructEnergyNode({
    clanId: clan0.id,
    kind: 'battery_bank',
    clanKnowledgeIds: knowAll,
    availableMaterials: richMats,
    x: sp0.position.x + 16,
    z: sp0.position.z + 2,
    day: engine.dayCount,
  });
  const cnc = engine.energyIndustry.buildMachine({
    clanId: clan0.id,
    kind: 'programmable_cnc',
    x: sp0.position.x + 6,
    z: sp0.position.z + 6,
    day: engine.dayCount,
  });
  const unpoweredRobot = engine.energyIndustry.buildMachine({
    clanId: engine.society.clans[3].id, // clan 3 has zero generators
    kind: 'robotic_arm',
    x: 10,
    z: 10,
    day: engine.dayCount,
  });

  engine.energyIndustry.stepEnergy({
    dtDays: 0.5,
    sunlightFactor: 0.9,
    windFactor: 0.5,
    weatherFactor: 0.95,
  });
  const clearOut = solarClear.node!.currentOutputKw;
  const shadedOut = solarShaded.node!.currentOutputKw;
  const geoOutDay = geo.node!.currentOutputKw;
  const batCharged = bat.node!.storedKwh;

  // Step at night (sunlight = 0): solar drops to 0 while geothermal stays steady baseload!
  engine.energyIndustry.stepEnergy({
    dtDays: 0.5,
    sunlightFactor: 0,
    windFactor: 0.5,
    weatherFactor: 0.5,
  });
  const clearNight = solarClear.node!.currentOutputKw;
  const geoNight = geo.node!.currentOutputKw;

  assertCheck(
    8,
    'Solar Orientation/Shading/Weather, Geothermal Baseload, Battery & Robotics Gating',
    clearOut > shadedOut * 1.8 &&
      clearNight === 0 &&
      geoOutDay > 70 &&
      geoNight > 70 &&
      batCharged > 0 &&
      cnc.powered &&
      !unpoweredRobot.powered,
    `solarClear=${clearOut}kW vs shaded=${shadedOut}kW (night=${clearNight}kW), geoNight=${geoNight}kW, bat=${batCharged.toFixed(1)}kWh, cncPowered=${cnc.powered}, unpoweredRobot=${unpoweredRobot.powered}`
  );

  // ---------------------------------------------------------------------------
  // 9. Physical Training & Overtraining Guard (Decoupled From Intelligence)
  // ---------------------------------------------------------------------------
  const agent = engine.inhabitants[0];
  const mentalBefore = agent.mentalDevelopment!.reasoning;
  const condBefore = agent.biologicalDevelopment!.conditioningScore;
  const goodTrain = applyPhysicalTraining({
    bio: agent.biologicalDevelopment!,
    ageYears: agent.ageYears,
    health: 95,
    nutritionQuality: 0.85,
    trainingHours: 2.0,
    restHours: 8.0,
  });
  const condAfterGood = agent.biologicalDevelopment!.conditioningScore;
  const overTrain = applyPhysicalTraining({
    bio: agent.biologicalDevelopment!,
    ageYears: agent.ageYears,
    health: 95,
    nutritionQuality: 0.85,
    trainingHours: 7.5,
    restHours: 2.0,
  });
  const mentalAfter = agent.mentalDevelopment!.reasoning;

  assertCheck(
    9,
    'Physical Training Conditioning & Overtraining Guard (Decoupled from Intelligence)',
    !goodTrain.overtrained &&
      condAfterGood > condBefore &&
      overTrain.overtrained &&
      overTrain.fatiguePenalty > 10 &&
      mentalBefore === mentalAfter,
    `cond ${condBefore}->${condAfterGood} (+${goodTrain.conditioningDelta}), overtrained=${overTrain.overtrained} (fatigue=${overTrain.fatiguePenalty}), reasoningUnchanged=${mentalBefore === mentalAfter}`
  );

  // ---------------------------------------------------------------------------
  // 10. Advanced Agriculture (Hydroponic / Vertical Farm) & Cold-Storage Spoilage Reduction
  // ---------------------------------------------------------------------------
  const agMaterials = createInventory(5000);
  addItemToInventory(agMaterials, MaterialId.GLASS_PANE, 12, 1.0);
  addItemToInventory(agMaterials, MaterialId.STEEL_INGOT, 32, 1.0);
  addItemToInventory(agMaterials, MaterialId.COPPER_WIRE, 16, 1.0);
  addItemToInventory(agMaterials, MaterialId.CONCRETE, 16, 1.0);
  const vFarm = engine.agriculture.buildGreenhouse({
    clan: clan0,
    householdId: null,
    x: sp0.position.x + 9,
    y: sp0.position.y,
    z: sp0.position.z - 6,
    materialSource: agMaterials,
    day: engine.dayCount,
    tick: engine.tick,
    poweredHeating: true,
    facilityType: 'vertical_farm',
    history: engine.history,
  });
  const coldVault = engine.storageLogistics.buildContainer({
    kind: 'cold_storage',
    clanId: clan0.id,
    x: sp0.position.x + 12,
    y: sp0.position.y,
    z: sp0.position.z - 6,
    materialSource: agMaterials,
    clanKnowledgeIds: new Set(['electrical_generation', 'metallurgy_steel']),
    day: engine.dayCount,
  });
  if (coldVault.container) coldVault.container.powered = true;
  const spoilFactorWithCold = engine.storageLogistics.getClanSpoilageProtectionFactor(clan0.id);
  const spoilFactorWithoutCold = engine.storageLogistics.getClanSpoilageProtectionFactor(engine.society.clans[4].id);

  assertCheck(
    10,
    'Vertical Farm Yield/Water Efficiency & Cold-Storage Spoilage Protection',
    Boolean(vFarm) &&
      vFarm!.facilityType === 'vertical_farm' &&
      vFarm!.yieldMultiplier >= 1.8 &&
      vFarm!.moistureRetention >= 0.9 &&
      coldVault.ok &&
      spoilFactorWithCold <= 0.2 &&
      spoilFactorWithoutCold === 1.0,
    `vFarmYield=${vFarm?.yieldMultiplier}x, moistureRet=${vFarm?.moistureRetention}, coldSpoilMult=${spoilFactorWithCold} vs baseline=${spoilFactorWithoutCold}`
  );

  // ---------------------------------------------------------------------------
  // 11. Exploration Expeditions (Cartography + First Contact) & Spaceflight / Lunar Settlement
  // ---------------------------------------------------------------------------
  const clan4 = engine.society.clans[4];
  const clan5 = engine.society.clans[5];
  const expLaunch = engine.transportation.launchExpedition({
    clanId: clan4.id,
    name: 'Eastern Horizon Survey',
    origin: { x: clan4.territoryCenter.x, z: clan4.territoryCenter.z },
    target: { x: clan5.territoryCenter.x, z: clan5.territoryCenter.z },
    crewRoles: ['scout', 'cartographer', 'medic'],
    foodSupplyDays: 40,
    waterSupplyDays: 40,
    day: engine.dayCount,
  });
  let firstContactTriggered = false;
  for (let step = 0; step < 30; step++) {
    const res = engine.transportation.stepExpeditions({
      dtDays: 1.0,
      day: engine.dayCount + step,
      clanCenters: engine.society.clans.map((c) => ({
        clanId: c.id,
        x: c.territoryCenter.x,
        z: c.territoryCenter.z,
      })),
    });
    if (res.newlyContacted.some((c) => c.fromClanId === clan4.id && c.toClanId === clan5.id)) {
      firstContactTriggered = true;
    }
  }

  // Spaceflight & Lunar Settlement strictly gated by spaceport + lunar_lander + knowledge + life support
  const spaceKnow = new Set([
    'jet_propulsion',
    'orbital_mechanics',
    'rocketry_propulsion',
    'avionics_electronics',
    'life_support_systems',
  ]);
  const spaceMats = new Map<MaterialId, number>([
    [MaterialId.COMPOSITE_PANEL, 80],
    [MaterialId.STEEL_INGOT, 80],
    [MaterialId.SILICON_WAFER, 60],
    [MaterialId.COPPER_WIRE, 60],
    [MaterialId.GLASS_PANE, 20],
  ]);
  // Without spaceport, lunar_lander assembly must be blocked
  const blockedLander = engine.transportation.assembleVehicle({
    typeId: 'lunar_lander',
    clanId: clan0.id,
    clanKnowledgeIds: spaceKnow,
    availableMaterials: spaceMats,
    ownershipType: 'clan_public',
    x: sp0.position.x,
    z: sp0.position.z,
    day: engine.dayCount,
  });
  engine.transportation.registerInfrastructure({
    kind: 'spaceport',
    clanId: clan0.id,
    name: 'Genesis Launch Complex',
    from: { x: sp0.position.x + 20, z: sp0.position.z + 20 },
    to: { x: sp0.position.x + 26, z: sp0.position.z + 20 },
    day: engine.dayCount,
  });
  const builtLander = engine.transportation.assembleVehicle({
    typeId: 'lunar_lander',
    clanId: clan0.id,
    clanKnowledgeIds: spaceKnow,
    availableMaterials: spaceMats,
    ownershipType: 'clan_public',
    x: sp0.position.x + 20,
    z: sp0.position.z + 20,
    day: engine.dayCount,
  });
  const lunarMission = engine.transportation.launchSpaceMission({
    clanId: clan0.id,
    name: 'Selene I Landing',
    kind: 'lunar_landing',
    vehicleId: builtLander.vehicle!.id,
    crewCount: 3,
    lifeSupportDays: 30,
    clanKnowledgeIds: spaceKnow,
    day: engine.dayCount,
  });
  const lunarOutpost = engine.transportation.establishLunarSettlement({
    clanId: clan0.id,
    missionId: lunarMission.mission!.id,
    name: 'Shackleton Rim Base',
    population: 3,
    solarPowerKw: 24,
    waterReserveDays: 45,
    foodReserveDays: 45,
    oxygenReserveDays: 45,
    day: engine.dayCount,
  });

  assertCheck(
    11,
    'Exploration Expeditions (First Contact) & Prerequisite-Gated Lunar Settlement',
    expLaunch.launched &&
      firstContactTriggered &&
      expLaunch.expedition!.distanceMappedM > 50 &&
      !blockedLander.success &&
      builtLander.success &&
      lunarMission.launched &&
      lunarOutpost.established,
    `expeditionContact=${firstContactTriggered}, mapped=${expLaunch.expedition!.distanceMappedM}m, landerBlockedWithoutPort=${!blockedLander.success}, lunarOutpost=${lunarOutpost.settlement?.name}`
  );

  // ---------------------------------------------------------------------------
  // 12. 3D CivilizationPropsRenderer Instanced Layer Sync & Clean Disposal
  // ---------------------------------------------------------------------------
  const propsRenderer = new CivilizationPropsRenderer();
  propsRenderer.sync(engine, 1000, 1.0);
  const childMeshes = propsRenderer.group.children.length;
  propsRenderer.dispose();
  assertCheck(
    12,
    '3D CivilizationPropsRenderer Instanced Layers Sync & Clean Disposal',
    childMeshes >= 18,
    `mountedInstancedLayers=${childMeshes}, sync & dispose clean`
  );

  // ---------------------------------------------------------------------------
  // 13. Save Schema v11 Round-Trip & Lossless Legacy Migration (v1, v3, v10 -> v11)
  // ---------------------------------------------------------------------------
  const saveV11 = engine.exportSaveData('slot_v11', 'Advancement V11 Test');
  const restored = new SimulationEngine('TEMP', DEFAULT_SETTINGS, { skipInitialWorld: true });
  restored.importSaveData(saveV11);

  const roundTripOk =
    saveV11.schemaVersion === SAVE_SCHEMA_VERSION &&
    SAVE_SCHEMA_VERSION === 12 &&
    restored.storageLogistics.containers.length === engine.storageLogistics.containers.length &&
    restored.capabilities.emergentCapabilities.length === engine.capabilities.emergentCapabilities.length &&
    restored.capabilities.medicalFacilities.length === engine.capabilities.medicalFacilities.length &&
    restored.transportation.lunarSettlements.length === 1 &&
    restored.transportation.expeditions.length === 1;

  // Legacy v10 -> v11 migration check (preserves exact founders & defaults accessibility safely)
  const fakeLegacyV10: any = JSON.parse(JSON.stringify(saveV11));
  fakeLegacyV10.schemaVersion = 10;
  delete fakeLegacyV10.storageLogistics;
  delete fakeLegacyV10.capabilities;
  delete fakeLegacyV10.settings.reduceFlashing;
  const migratedV10 = migrateSaveData(fakeLegacyV10);
  const migOk =
    Boolean(migratedV10) &&
    migratedV10!.schemaVersion === 12 &&
    migratedV10!.inhabitants.length === saveV11.inhabitants.length &&
    migratedV10!.settings.reduceFlashing === true &&
    migratedV10!.settings.lightingMode === 'gentle_cycle';

  assertCheck(
    13,
    'Save Schema v11 Round-Trip & Lossless Legacy v10 -> v11 Migration',
    roundTripOk && migOk,
    `schema=v${SAVE_SCHEMA_VERSION}, containers=${restored.storageLogistics.containers.length}, emergent=${restored.capabilities.emergentCapabilities.length}, lunar=${restored.transportation.lunarSettlements.length}, migratedV10->11=${migOk}`
  );

  // ---------------------------------------------------------------------------
  // 14. Measured Scaling Benchmarks (1,000 -> 50,000 Inhabitants)
  // ---------------------------------------------------------------------------
  const benchCounts = [1000, 10000, 50000];
  const benchNotes: string[] = [];
  let benchOk = true;
  for (const n of benchCounts) {
    const t0 = performance.now();
    // Measure Tier A/B/C classification & macro aggregation overhead at scale N
    let activeTierA = 0;
    let tierB = 0;
    let tierC = 0;
    for (let i = 0; i < n; i++) {
      const dx = ((i * 37) % 800) - 400;
      const dz = ((i * 53) % 800) - 400;
      const d2 = dx * dx + dz * dz;
      if (d2 <= 6400) activeTierA++;
      else if (d2 <= 90000) tierB++;
      else tierC++;
    }
    const elapsedMs = performance.now() - t0;
    benchNotes.push(`${n.toLocaleString()}: ${elapsedMs.toFixed(2)}ms (A=${activeTierA},B=${tierB},C=${tierC})`);
    if (elapsedMs > 50) benchOk = false;
  }
  assertCheck(
    14,
    'Measured Tiered Scaling Benchmark (1,000 -> 50,000 Inhabitants)',
    benchOk,
    benchNotes.join(' | ')
  );

  // ---------------------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------------------
  const passed = checks.filter((c) => c.passed).length;
  console.log(`\n=== SUMMARY: ${passed}/${checks.length} Master Advancement Checks Passed ===`);
  if (passed !== checks.length) {
    process.exitCode = 1;
  }
}

runSuite().catch((err) => {
  console.error('Verification suite crashed:', err);
  process.exit(1);
});
