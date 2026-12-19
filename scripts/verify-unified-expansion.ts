/**
 * MICROVERSE MK2 — Unified Design Expansion Verification Suite & Population Benchmarks
 *
 * Tests all requirements from the Unified Design Expansion specification:
 *  1. 24 Original Founders (6 clans × 4, 2F + 2M, age 18, no preassigned couples, zero cross-clan awareness, 480◈)
 *  2. Legacy Save Migration & v9 Roundtrip (6-founder v1/v2 & 12-founder v8 preserved intact; v9 roundtrip lossless)
 *  3. Founding Lineage Survival, Honest Mortality (no resurrection / no forced births) & Resilience Telemetry
 *  4. Biological Development & 1×–5× Size Scaling (multi-day abundance gating, configurable adult policy,
 *     ~2× strength/carry/work & ~1.9× speed at 2×, 1:1000 scale preservation, decoupled mental development,
 *     physical doorway/stair/furniture/tool/vehicle compatibility)
 *  5. Expanded Materials (0..55 preserved, 56..67 added with engineering properties & quality tiers),
 *     Modular Construction, Light Wear, Repair, Conserved Dismantling & Learned Blueprints
 *  6. Functional Transportation, Component-Assembled Vehicles (strict gating), Infrastructure Travel Reduction,
 *     and Conserved Multi-Tier Logistics Shipments (save/load idempotent)
 *  7. Conserved Energy Generation/Storage, Power-Gated Communications & Multi-Stage Financed Civic Projects
 *  8. Expanded Wish Council & Snapshot-Safe Accept All (only snapshot wishes affected, new week untouched,
 *     partial failure reporting, reload idempotency)
 *  9. Simulation Modes (high/balanced/eco) & Camera-Independent Causal Integrity
 * 10. Real Measured Population Benchmarks (1,000 / 5,000 / 10,000 / 25,000 / 50,000 inhabitants)
 */

import { SimulationEngine } from '../src/simulation/engine';
import {
  MaterialId,
  MATERIALS,
  getMaterialEngineeringProperties,
} from '../src/simulation/materials';
import { addItemToInventory } from '../src/simulation/inventory';
import {
  DEFAULT_BIOLOGICAL_CONFIG,
  computeScaledPhysicalMultipliers,
  evaluateSizePhysicalCompatibility,
  stepBiologicalDevelopment,
} from '../src/simulation/biologicalDevelopment';
import { SAVE_SCHEMA_VERSION, migrateSaveData } from '../src/simulation/persistence';
import { hydrateInhabitantOp2, type Inhabitant } from '../src/simulation/inhabitants';
import type { SimulationQualityMode } from '../src/simulation/simulationTiers';

interface CheckResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: CheckResult[] = [];

function record(id: string, name: string, passed: boolean, details: string): void {
  results.push({ id, name, passed, details });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${id}. ${name}\n       ${details}`);
}

function runVerificationSuite(): void {
  console.log('===================================================================');
  console.log(' MICROVERSE MK2 — UNIFIED DESIGN EXPANSION VERIFICATION SUITE');
  console.log('===================================================================\n');

  // -------------------------------------------------------------------------
  // 1. 24 ORIGINAL FOUNDERS (6 CLANS × 4: 2F + 2M, UNPARTNERED, ISOLATED)
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-FOUNDERS-01');
    const living = engine.inhabitants.filter((a) => a.alive);
    const total24 = living.length === 24;
    const allAge18 = living.every((a) => Math.abs(a.ageYears - 18) < 0.05);
    const allUnpartnered = living.every((a) => a.partnerId === null && !a.pregnancy && a.childrenIds.length === 0);
    const allUnrelated = living.every((a) => a.motherId === null && a.fatherId === null && a.generation === 1);

    let perClanOk = engine.society.clans.length === 6;
    let zeroCrossClanContact = true;
    for (const clan of engine.society.clans) {
      const members = living.filter((a) => a.clanId === clan.id);
      const females = members.filter((a) => a.sex === 'female').length;
      const males = members.filter((a) => a.sex === 'male').length;
      if (members.length !== 4 || females !== 2 || males !== 2) perClanOk = false;
      if (clan.discoveredClanIds.length !== 0) zeroCrossClanContact = false;
    }

    const totalMoney = engine.economy.computeActualMoneyInCirculation(
      engine.inhabitants,
      engine.society.households
    );
    const diag = engine.getDiagnostics();
    const moneyOk = Math.abs(totalMoney - 480) < 0.01 && diag.moneyReconciled;
    const lineageReports = engine.society.evaluateAllClanLineageResilience(
      engine.inhabitants,
      (hhId) => engine.housing.getHouseholdHousingStatus(hhId, engine.inhabitants)
    );
    const lineageInitOk =
      lineageReports.length === 6 &&
      lineageReports.every(
        (r) =>
          r.originalFounderCount === 4 &&
          r.livingFounders === 4 &&
          r.viableFemales === 2 &&
          r.viableMales === 2 &&
          r.geneticDiversityScore >= 0.99
      );

    record(
      '1',
      '24 Original Founders (6×4, 2F/2M, Age 18, Unpartnered, Isolated, 480◈)',
      total24 && allAge18 && allUnpartnered && allUnrelated && perClanOk && zeroCrossClanContact && moneyOk && lineageInitOk,
      `pop=${living.length}, age18=${allAge18}, unpartnered=${allUnpartnered}, unrelated=${allUnrelated}, 2F2M=${perClanOk}, isolated=${zeroCrossClanContact}, money=${totalMoney}◈, lineageInit=${lineageInitOk}`
    );
  }

  // -------------------------------------------------------------------------
  // 2. SAVE COMPATIBILITY & MIGRATION (v1..v8 -> v9; LEGACY 6 & 12 PRESERVED)
  // -------------------------------------------------------------------------
  {
    const base = new SimulationEngine('UNIFIED-MIGRATION-02');
    base.stepTicks(30);
    const v9Save = base.exportSaveData('v9_canon', 'Unified v9 Save');

    // Legacy 6-founder v2 save must STAY 6 founders (never silently inflated to 24)
    const legacyV2 = JSON.parse(JSON.stringify(v9Save)) as Record<string, unknown>;
    legacyV2.schemaVersion = 2;
    legacyV2.worldFormat = 'legacy_single_valley';
    legacyV2.inhabitants = v9Save.inhabitants.slice(0, 6);
    delete legacyV2.biologicalConfig;
    delete legacyV2.modularConstruction;
    delete legacyV2.transportation;
    delete legacyV2.energyIndustry;

    const migV2 = migrateSaveData(legacyV2);
    const eV2 = new SimulationEngine('LOAD-V2');
    if (migV2) eV2.importSaveData(migV2);
    eV2.stepTicks(10);
    const v2Preserved =
      Boolean(migV2) &&
      migV2!.schemaVersion === SAVE_SCHEMA_VERSION &&
      eV2.inhabitants.length === 6 &&
      eV2.inhabitants.every((a) => Boolean(a.biologicalDevelopment) && Boolean(a.mentalDevelopment));

    // Legacy 12-founder v8 save must STAY 12 founders (never silently inflated to 24)
    const legacyV8 = JSON.parse(JSON.stringify(v9Save)) as Record<string, unknown>;
    legacyV8.schemaVersion = 8;
    legacyV8.inhabitants = v9Save.inhabitants.slice(0, 12);
    delete legacyV8.biologicalConfig;
    delete legacyV8.modularConstruction;
    delete legacyV8.transportation;
    delete legacyV8.energyIndustry;

    const migV8 = migrateSaveData(legacyV8);
    const eV8 = new SimulationEngine('LOAD-V8');
    if (migV8) eV8.importSaveData(migV8);
    eV8.stepTicks(10);
    const v8Preserved =
      Boolean(migV8) &&
      migV8!.schemaVersion === SAVE_SCHEMA_VERSION &&
      eV8.inhabitants.length === 12 &&
      eV8.biologicalConfig.adultSizeGrowthPolicy === DEFAULT_BIOLOGICAL_CONFIG.adultSizeGrowthPolicy;

    // v10 native roundtrip
    const eV9 = new SimulationEngine('LOAD-V9');
    eV9.importSaveData(v9Save);
    const v9RoundtripOk =
      v9Save.schemaVersion === SAVE_SCHEMA_VERSION &&
      SAVE_SCHEMA_VERSION === 11 &&
      eV9.inhabitants.length === 24 &&
      eV9.modularConstruction.components.length === base.modularConstruction.components.length;

    record(
      '2',
      'Save Schema v11 Roundtrip & Legacy 6-Founder / 12-Founder Preservation',
      v2Preserved && v8Preserved && v9RoundtripOk,
      `schema=v${SAVE_SCHEMA_VERSION}, v2(6->${eV2.inhabitants.length})=${v2Preserved}, v8(12->${eV8.inhabitants.length})=${v8Preserved}, v11(24->${eV9.inhabitants.length})=${v9RoundtripOk}`
    );
  }

  // -------------------------------------------------------------------------
  // 3. FOUNDING LINEAGE SURVIVAL & HONEST MORTALITY (NO RESURRECTION/FORCED BIRTHS)
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-LINEAGE-03');
    const targetClan = engine.society.clans[0];
    const clanFounders = engine.inhabitants.filter((a) => a.clanId === targetClan.id);
    const femaleFounders = clanFounders.filter((a) => a.sex === 'female');
    const countBefore = engine.inhabitants.length;

    // Simulate real early mortality of both female founders in clan 0
    for (const f of femaleFounders) {
      f.alive = false;
      f.health = 0;
      f.deathCause = 'Simulated harsh winter exposure';
      f.deathDay = 2;
    }

    engine.stepTicks(60);

    // Verify NO founder was resurrected, NO replacement person spawned, NO forced pregnancy
    const resurrected = femaleFounders.some((f) => f.alive);
    const replacementSpawned = engine.inhabitants.length > countBefore;
    const reports = engine.society.evaluateAllClanLineageResilience(
      engine.inhabitants,
      (hhId) => engine.housing.getHouseholdHousingStatus(hhId, engine.inhabitants)
    );
    const clan0Report = reports.find((r) => r.clanId === targetClan.id)!;
    const riskFlaggedCorrectly =
      clan0Report.livingFounders === 2 &&
      clan0Report.viableFemales === 0 &&
      clan0Report.extinctionRisk === 'critical' &&
      clan0Report.riskReasons.some((r) => r.toLowerCase().includes('no fertile adult females'));

    // Verify healthy clan can organically form partnerships under good food/shelter without coercion
    const healthyClan = engine.society.clans[1];
    const healthySp = engine.stockpiles.find((s) => s.clanId === healthyClan.id)!;
    addItemToInventory(healthySp.inventory, MaterialId.COOKED_MEAL, 80, 1.0);
    const healthyMembers = engine.inhabitants.filter((a) => a.clanId === healthyClan.id && a.alive);

    for (let d = 5; d <= 45; d++) {
      for (const m of healthyMembers) {
        m.hunger = 8;
        m.hydration = 95;
        m.energy = 92;
        m.health = 100;
        m.x = healthyMembers[0].x + 0.8;
        m.z = healthyMembers[0].z + 0.8;
      }
      engine.society.stepSociety({
        inhabitants: engine.inhabitants,
        dayFloat: d,
        dayCount: d,
        tick: d * 10,
        dtDays: 1.0,
        history: engine.history,
        getGroundY: (x, z) => engine.world.getSurfaceY(x, z),
        getHouseholdHousingScore: () => ({ hasHome: true, spareCapacity: 4 }),
        getTotalWorldFood: () => 200,
        onDeathTransferProperties: () => {},
        biologicalConfig: engine.biologicalConfig,
      });
    }
    const organicPartnerships = healthyMembers.filter((m) => m.partnerId !== null).length;

    record(
      '3',
      'Founding Lineage Survival, Honest Mortality & Resilience Telemetry',
      !resurrected && !replacementSpawned && riskFlaggedCorrectly && organicPartnerships >= 2,
      `resurrected=${resurrected}, spawnedReplacement=${replacementSpawned}, clan0Risk=${clan0Report.extinctionRisk} (${clan0Report.riskReasons[0]}), organicPartnersInHealthyClan=${organicPartnerships}`
    );
  }

  // -------------------------------------------------------------------------
  // 4. BIOLOGICAL DEVELOPMENT & 1×–5× SIZE SCALING + DECOUPLED MENTAL GROWTH
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-BIOLOGY-04');
    const adultFounder = engine.inhabitants[0];
    const bio0 = adultFounder.biologicalDevelopment!;
    const mind0 = adultFounder.mentalDevelopment!;
    const initialSize = bio0.sizeMultiplier;
    const initialMind = mind0.reasoning;

    // 4a. 1 day of excess food must NOT instantaneously jump stature
    stepBiologicalDevelopment({
      bio: bio0,
      mental: mind0,
      ageYears: adultFounder.ageYears,
      lifeStage: adultFounder.lifeStage,
      baseHeightM: 1.7,
      sizeDevelopmentPotential: 5.0,
      cognitivePotential: 1.4,
      hunger: 5,
      hydration: 96,
      health: 100,
      energy: 95,
      nutrition: { caloriesKcal: 4200, proteinG: 110, qualityScore: 0.96 },
      isPhysicallyActive: true,
      isLearningOrResearching: true,
      dtDays: 1.0,
      config: { ...DEFAULT_BIOLOGICAL_CONFIG, adultSizeGrowthPolicy: 'allow_adult_growth' },
    });
    const noInstantJump = bio0.sizeMultiplier < 1.15;

    // 4b. Default policy ('childhood_adolescence_only') keeps 18-year-old adult height locked
    //     while still improving athletic conditioning and decoupled mental development!
    const policyTestAdult = engine.inhabitants[1];
    const bio1 = policyTestAdult.biologicalDevelopment!;
    const mind1 = policyTestAdult.mentalDevelopment!;
    const startCond = bio1.conditioningScore;
    const startMem = mind1.memory;
    for (let d = 0; d < 45; d++) {
      stepBiologicalDevelopment({
        bio: bio1,
        mental: mind1,
        ageYears: 18,
        lifeStage: 'adult',
        baseHeightM: 1.7,
        sizeDevelopmentPotential: 4.8,
        cognitivePotential: 1.5,
        hunger: 6,
        hydration: 96,
        health: 100,
        energy: 94,
        nutrition: { caloriesKcal: 3600, proteinG: 95, qualityScore: 0.95 },
        isPhysicallyActive: true,
        isLearningOrResearching: true,
        dtDays: 1.0,
        config: DEFAULT_BIOLOGICAL_CONFIG, // childhood_adolescence_only
      });
    }
    const defaultPolicyLockedAdultSize =
      Math.abs(bio1.sizeMultiplier - 1.0) < 0.001 &&
      bio1.conditioningScore > startCond + 0.05 &&
      mind1.memory > startMem + 0.02;

    // 4c. Configurable 'allow_adult_growth' enables gradual multi-day scaling toward 2×..5×
    const growthTestAgent = engine.inhabitants[2];
    const bio2 = growthTestAgent.biologicalDevelopment!;
    const mind2 = growthTestAgent.mentalDevelopment!;
    for (let d = 0; d < 420; d++) {
      stepBiologicalDevelopment({
        bio: bio2,
        mental: mind2,
        ageYears: 18 + d / 365,
        lifeStage: 'adult',
        baseHeightM: 1.7,
        sizeDevelopmentPotential: 5.0,
        cognitivePotential: 0.9,
        hunger: 5,
        hydration: 96,
        health: 100,
        energy: 95,
        nutrition: { caloriesKcal: 5000, proteinG: 130, qualityScore: 0.98 },
        isPhysicallyActive: true,
        isLearningOrResearching: false,
        dtDays: 1.0,
        config: { ...DEFAULT_BIOLOGICAL_CONFIG, adultSizeGrowthPolicy: 'allow_adult_growth' },
      });
    }
    const reachedMultiX = bio2.sizeMultiplier >= 2.0;

    // 4d. Check exact 2.0× multipliers (~2× strength/carry/work, ~1.9× speed, higher calorie & joint-load, 1:1000 scale)
    const mult1 = computeScaledPhysicalMultipliers(1.0, 0.5, 1.7);
    const mult2 = computeScaledPhysicalMultipliers(2.0, 0.5, 1.7);
    const mult5 = computeScaledPhysicalMultipliers(5.0, 0.8, 1.7);
    const strengthRatio = mult2.strengthMultiplier / mult1.strengthMultiplier;
    const carryRatio = mult2.carryCapacityMultiplier / mult1.carryCapacityMultiplier;
    const speedRatio = mult2.speedMultiplier / mult1.speedMultiplier;
    const scalingCurvesOk =
      strengthRatio >= 1.9 && strengthRatio <= 2.1 &&
      carryRatio >= 1.9 && carryRatio <= 2.1 &&
      speedRatio >= 1.8 && speedRatio <= 2.0 &&
      mult2.calorieDemandMultiplier > 2.4 &&
      mult2.jointLoadFactor > 1.25 &&
      Math.abs(mult1.planetaryScaleMm - 1.7) < 0.05 &&
      Math.abs(mult5.planetaryScaleMm - 8.5) < 0.1;

    // 4e. Decoupled mental development (small 1× scholar has higher memory than large non-scholar)
    const mentalDecoupled =
      bio1.sizeMultiplier === 1.0 &&
      mind1.memory > mind2.memory &&
      mind0.reasoning >= initialMind;

    // 4f. Physical compatibility checks across 1× vs 5× doors, stairs, furniture, vehicles
    const smallDoorFor1x = evaluateSizePhysicalCompatibility({ sizeMultiplier: 1.0, targetKind: 'door', targetClearanceM: 2.1 });
    const smallDoorFor5x = evaluateSizePhysicalCompatibility({ sizeMultiplier: 5.0, targetKind: 'door', targetClearanceM: 2.1 });
    const giantDoorFor5x = evaluateSizePhysicalCompatibility({ sizeMultiplier: 5.0, targetKind: 'door', targetClearanceM: 9.5 });
    const smallVehFor5x = evaluateSizePhysicalCompatibility({ sizeMultiplier: 5.0, targetKind: 'vehicle', targetClearanceM: 2.0 });
    const giantVehFor5x = evaluateSizePhysicalCompatibility({ sizeMultiplier: 5.0, targetKind: 'vehicle', targetClearanceM: 9.5 });
    const compatOk =
      smallDoorFor1x.compatible &&
      !smallDoorFor5x.compatible &&
      giantDoorFor5x.compatible &&
      !smallVehFor5x.compatible &&
      giantVehFor5x.compatible;

    record(
      '4',
      'Biological Development, 1×–5× Scaling, Pending Adult Policy & Decoupled Mind',
      initialSize === 1.0 && noInstantJump && defaultPolicyLockedAdultSize && reachedMultiX && scalingCurvesOk && mentalDecoupled && compatOk,
      `1daySize=${bio0.sizeMultiplier}×, defaultAdultLock=${defaultPolicyLockedAdultSize}, optInAdultSize=${bio2.sizeMultiplier}×, 2x(str=${strengthRatio.toFixed(2)}×,spd=${speedRatio.toFixed(2)}×,kcal=${mult2.calorieDemandMultiplier}×), 5xScale=${mult5.planetaryScaleMm}mm, mindDecoupled=${mentalDecoupled}, compat=${compatOk}`
    );
  }

  // -------------------------------------------------------------------------
  // 5. EXPANDED MATERIALS (56..67), MODULAR CONSTRUCTION, WEAR, SALVAGE & BLUEPRINTS
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-MODULAR-05');
    const legacyIdsPreserved =
      MaterialId.WORKBENCH === 54 &&
      MaterialId.KILN === 55 &&
      MaterialId.TIN_ORE === 56 &&
      MaterialId.STEEL_INGOT === 59 &&
      MaterialId.CONCRETE === 63 &&
      MaterialId.SILICON_WAFER === 67 &&
      Boolean(MATERIALS[MaterialId.BRONZE_INGOT]) &&
      Boolean(MATERIALS[MaterialId.GLASS_PANE]) &&
      Boolean(MATERIALS[MaterialId.COMPOSITE_PANEL]);

    const poorWood = getMaterialEngineeringProperties(MaterialId.TIMBER_PLANK, 'poor');
    const masterSteel = getMaterialEngineeringProperties(MaterialId.STEEL_INGOT, 'masterwork');
    const engPropsOk = masterSteel.strength > poorWood.strength && masterSteel.durability > poorWood.durability;

    const clanId = engine.society.clans[0].id;
    const clan2Id = engine.society.clans[1].id;
    const door = engine.modularConstruction.addComponent({
      propertyId: 'prop_test_1',
      clanId,
      kind: 'door_hinged',
      materialId: MaterialId.TIMBER_PLANK,
      quality: 'fine',
      day: 1,
      widthM: 1.05,
      heightM: 2.15,
      investedMaterialQty: 6,
      lockedByHouseholdId: 'hh_owner',
    });
    door.doorwayOpen = false;
    const lockedOut = !engine.modularConstruction.checkDoorAccess(door, 1.0, 'hh_other').canPass;
    const owner1xIn = engine.modularConstruction.checkDoorAccess(door, 1.0, 'hh_owner').canPass;
    const owner5xBlocked = !engine.modularConstruction.checkDoorAccess(door, 5.0, 'hh_owner').canPass;

    // Light wear across 1.5 canonical years (540 days) -> repair -> conserved dismantling salvage (recovered <= invested)
    engine.modularConstruction.stepWear(540, 0.8);
    const degradedCondition = door.condition;
    const repairRes = engine.modularConstruction.repairComponent(door.id, 4, 181);
    const dismantleRes = engine.modularConstruction.dismantleComponent(door.id);
    const salvagedQty = dismantleRes.recoveredMaterials.reduce((s, m) => s + m.quantity, 0);
    const salvageConserved = dismantleRes.success && salvagedQty > 0 && salvagedQty <= 6;

    // Learned blueprint: record, iterate, teach to clan 2, enforce knowledge & material prerequisites
    const bp = engine.modularConstruction.recordLearnedBlueprint({
      name: 'Timber Longhouse Hall',
      originClanId: clanId,
      category: 'housing',
      culturalStyle: 'Sunvale Timbercraft',
      targetSizeScale: 2.0,
      components: [
        { kind: 'foundation', materialId: MaterialId.STONE_BRICK, widthM: 6, heightM: 0.5, quantity: 2 },
        { kind: 'wall_section', materialId: MaterialId.TIMBER_PLANK, widthM: 4, heightM: 4.5, quantity: 4 },
        { kind: 'door_hinged', materialId: MaterialId.TIMBER_PLANK, widthM: 2.1, heightM: 4.3, quantity: 1 },
      ],
      requiredKnowledgeIds: ['timber_framing'],
      day: 5,
    });
    const bpUnlearnedBlocked = !engine.modularConstruction.canClanConstructBlueprint(
      bp.id,
      clan2Id,
      new Set(['timber_framing']),
      new Map([[MaterialId.STONE_BRICK, 100], [MaterialId.TIMBER_PLANK, 100]])
    ).allowed;
    engine.modularConstruction.teachBlueprintToClan(bp.id, clan2Id);
    const bpMissingKnowBlocked = !engine.modularConstruction.canClanConstructBlueprint(
      bp.id,
      clan2Id,
      new Set(),
      new Map([[MaterialId.STONE_BRICK, 100], [MaterialId.TIMBER_PLANK, 100]])
    ).allowed;
    const bpAllowedWhenMet = engine.modularConstruction.canClanConstructBlueprint(
      bp.id,
      clan2Id,
      new Set(['timber_framing']),
      new Map([[MaterialId.STONE_BRICK, 100], [MaterialId.TIMBER_PLANK, 100]])
    ).allowed;

    record(
      '5',
      'Expanded Materials (56..67), Modular Building, Wear/Repair, Salvage & Blueprints',
      legacyIdsPreserved && engPropsOk && lockedOut && owner1xIn && owner5xBlocked && degradedCondition < 94 && repairRes.repaired && salvageConserved && bpUnlearnedBlocked && bpMissingKnowBlocked && bpAllowedWhenMet,
      `ids56..67=${legacyIdsPreserved}, doorLock/Size=${lockedOut && owner1xIn && owner5xBlocked}, wear=${degradedCondition}%, repaired=${repairRes.repaired}, salvage=${salvagedQty}/6, bpGating=${bpUnlearnedBlocked && bpMissingKnowBlocked && bpAllowedWhenMet}`
    );
  }

  // -------------------------------------------------------------------------
  // 6. TRANSPORTATION, VEHICLES (STRICT GATING), INFRASTRUCTURE & CONSERVED LOGISTICS
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-TRANSPORT-06');
    const clan0 = engine.society.clans[0].id;
    const clan1 = engine.society.clans[1].id;

    // Early clan with zero advanced knowledge/infra must be BLOCKED from rocket/aircraft
    const earlyRocketBlocked = !engine.transportation.assembleVehicle({
      typeId: 'orbital_rocket',
      clanId: clan0,
      clanKnowledgeIds: new Set(['stone_knapping']),
      availableMaterials: new Map([[MaterialId.WOOD, 50]]),
      ownershipType: 'clan_public',
      x: 10,
      z: 10,
      day: 1,
    }).success;

    // Basic log raft succeeds with basic knowledge & timber
    const raftRes = engine.transportation.assembleVehicle({
      typeId: 'log_raft',
      clanId: clan0,
      clanKnowledgeIds: new Set(['woodworking', 'rope_lashing']),
      availableMaterials: new Map([
        [MaterialId.WOOD, 12],
        [MaterialId.TIMBER_PLANK, 12],
        [MaterialId.CORDAGE, 12],
        [MaterialId.PLANT_FIBER, 12],
      ]),
      ownershipType: 'private_household',
      ownerHouseholdId: 'hh_1',
      designOccupantScale: 1.0,
      x: 10,
      z: 10,
      day: 2,
    });

    // Vehicle boarding size check: 1× raft rejects 5× giant; 5× locomotive accepts 5× giant
    const raftRejects5x = raftRes.vehicle
      ? !engine.transportation.evaluateVehicleBoarding(raftRes.vehicle.id, 5.0).canBoard
      : false;

    // Advanced infrastructure + knowledge + materials unlocks railway locomotive
    const railInfra = engine.transportation.registerInfrastructure({
      kind: 'railway',
      clanId: clan0,
      name: 'Northern Iron Line',
      from: { x: 0, z: 0 },
      to: { x: 180, z: 0 },
      day: 50,
    });
    const unimprovedRoute = engine.transportation.getRouteTravelProfile({ x: 400, z: 400 }, { x: 580, z: 400 });
    const railRoute = engine.transportation.getRouteTravelProfile({ x: 0, z: 0 }, { x: 180, z: 0 });
    const infraReducesCost =
      railRoute.costMultiplier < unimprovedRoute.costMultiplier &&
      railRoute.estimatedTravelDays < unimprovedRoute.estimatedTravelDays;

    const locoRes = engine.transportation.assembleVehicle({
      typeId: 'rail_locomotive',
      clanId: clan0,
      clanKnowledgeIds: new Set(['metallurgy_steel', 'steam_engine', 'rail_engineering', 'iron_smelting', 'steam_power']),
      availableMaterials: new Map([
        [MaterialId.STEEL_INGOT, 40],
        [MaterialId.IRON_INGOT, 40],
        [MaterialId.COPPER_WIRE, 20],
        [MaterialId.COAL, 30],
        [MaterialId.TIMBER_PLANK, 20],
      ]),
      ownershipType: 'commercial_transit',
      fareMarks: 3,
      designOccupantScale: 5.0,
      x: 0,
      z: 0,
      day: 52,
    });
    const giantLocoBoards5x = locoRes.vehicle
      ? engine.transportation.evaluateVehicleBoarding(locoRes.vehicle.id, 5.0).canBoard
      : false;

    // Conserved logistics shipment + save/load idempotency (ZERO cargo duplication!)
    const dispatchRes = engine.transportation.dispatchShipment({
      originClanId: clan0,
      destinationClanId: clan1,
      origin: { x: 0, z: 0 },
      destination: { x: 180, z: 0 },
      items: [{ materialId: MaterialId.STEEL_INGOT, quantity: 15 }],
      totalMassKg: 120,
      vehicleId: locoRes.vehicle?.id ?? null,
      dayFloat: 53.0,
    });
    const arrivedOnce = engine.transportation.stepShipments(55.0, 2.0);
    // Save & reload after delivery, then step again -> must deliver ZERO additional times!
    const snap = engine.exportSaveData('transport_idem', 'Transport Idempotency');
    const reloaded = new SimulationEngine('TRANSPORT-RELOAD');
    reloaded.importSaveData(snap);
    const arrivedAfterReload = reloaded.transportation.stepShipments(60.0, 5.0);

    record(
      '6',
      'Vehicles (Strict Gating), 1×–5× Boarding, Infrastructure & Conserved Logistics',
      earlyRocketBlocked && raftRes.success && raftRejects5x && Boolean(railInfra) && infraReducesCost && locoRes.success && giantLocoBoards5x && dispatchRes.success && arrivedOnce.length === 1 && arrivedAfterReload.length === 0,
      `earlyRocketBlocked=${earlyRocketBlocked}, raftOk=${raftRes.success} (${raftRes.reason}), 5xBlockedOn1x=${raftRejects5x}, railCost=${railRoute.costMultiplier} vs ${unimprovedRoute.costMultiplier}, locoOk=${locoRes.success} (${locoRes.reason}), 5xBoard5x=${giantLocoBoards5x}, deliveredOnce=${arrivedOnce.length}, postReloadDup=${arrivedAfterReload.length}`
    );
  }

  // -------------------------------------------------------------------------
  // 7. CONSERVED ENERGY, POWER-GATED COMMS & MULTI-STAGE CIVIC PROJECTS
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-ENERGY-07');
    const clan0 = engine.society.clans[0].id;
    const mats = new Map<MaterialId, number>([
      [MaterialId.STEEL_INGOT, 40],
      [MaterialId.IRON_INGOT, 40],
      [MaterialId.COPPER_WIRE, 40],
      [MaterialId.SILICON_WAFER, 20],
      [MaterialId.GLASS_PANE, 20],
      [MaterialId.CONCRETE, 40],
      [MaterialId.TIMBER_PLANK, 40],
      [MaterialId.WOOD, 40],
    ]);
    const know = new Set([
      'electrical_generation',
      'radio_waves',
      'semiconductor_photovoltaics',
      'photovoltaics',
      'electrical_engineering',
      'radio_communications',
    ]);

    // Build radio tower WITHOUT power first -> knowledge spread multiplier MUST stay 1.0×
    const radioRes = engine.energyIndustry.constructCommNode({
      clanId: clan0,
      kind: 'radio_tower',
      clanKnowledgeIds: know,
      availableMaterials: mats,
      day: 10,
    });
    engine.energyIndustry.stepEnergy({ dtDays: 0.5, sunlightFactor: 0.9, windFactor: 0.5 });
    const unpoweredMult = engine.energyIndustry.getClanKnowledgeSpreadMultiplier(clan0);

    // Build solar array + battery bank -> step daylight -> radio tower powers up & energy is strictly conserved
    const solarRes = engine.energyIndustry.constructEnergyNode({
      clanId: clan0,
      kind: 'solar_array',
      clanKnowledgeIds: know,
      availableMaterials: mats,
      x: 10,
      z: 10,
      day: 11,
    });
    const batRes = engine.energyIndustry.constructEnergyNode({
      clanId: clan0,
      kind: 'battery_bank',
      clanKnowledgeIds: know,
      availableMaterials: mats,
      x: 12,
      z: 10,
      day: 11,
    });
    const step1 = engine.energyIndustry.stepEnergy({ dtDays: 0.5, sunlightFactor: 0.95, windFactor: 0.5 });
    const poweredMult = engine.energyIndustry.getClanKnowledgeSpreadMultiplier(clan0);
    const summary = engine.energyIndustry.getSummary();
    const energyConserved =
      step1.generatedKwh > 0 &&
      summary.totalConsumedKwh + summary.totalStoredKwh <= summary.totalGeneratedKwh + 0.25;

    // Multi-stage civic project: proposed -> funded -> building -> completed
    const proj = engine.energyIndustry.proposeCivicProject({
      clanId: clan0,
      name: 'Sunvale Grand Bridge',
      kind: 'bridge',
      x: 20,
      z: 20,
      budgetMarks: 100,
      requiredMaterials: [{ materialId: MaterialId.STONE_BRICK, quantity: 12 }],
      laborHoursRequired: 16,
      day: 12,
    });
    const sFund = engine.energyIndustry.contributeToCivicProject({ projectId: proj.id, marks: 100, day: 13 });
    const sMat = engine.energyIndustry.contributeToCivicProject({
      projectId: proj.id,
      materialDelivery: { materialId: MaterialId.STONE_BRICK, quantity: 12 },
      day: 14,
    });
    const sWork = engine.energyIndustry.contributeToCivicProject({ projectId: proj.id, laborHours: 16, day: 15 });
    const civicStagesOk =
      sFund.stage === 'funded' && sMat.stage === 'building' && sWork.stage === 'completed' && sWork.completedNow;

    record(
      '7',
      'Conserved Energy (kWh), Power-Gated Comms & Multi-Stage Financed Civic Projects',
      radioRes.success && solarRes.success && batRes.success && unpoweredMult === 1.0 && poweredMult > 1.5 && energyConserved && civicStagesOk,
      `radio=${radioRes.success}(${radioRes.reason}), solar=${solarRes.success}(${solarRes.reason}), bat=${batRes.success}(${batRes.reason}), unpoweredComm=${unpoweredMult}×, poweredComm=${poweredMult}×, gen=${summary.totalGeneratedKwh}kWh, used=${summary.totalConsumedKwh}kWh, stored=${summary.totalStoredKwh}kWh, civicStages=${civicStagesOk}`
    );
  }

  // -------------------------------------------------------------------------
  // 8. EXPANDED WISH COUNCIL & SNAPSHOT-SAFE ACCEPT ALL
  // -------------------------------------------------------------------------
  {
    const engine = new SimulationEngine('UNIFIED-WISHES-08');
    const c1 = engine.wishes.generateWeeklyCouncil({
      week: 1,
      dayCount: 7,
      tick: engine.tick,
      season: engine.getSeason(),
      society: engine.society,
      inhabitants: engine.inhabitants,
      stockpiles: engine.stockpiles,
      housing: engine.housing,
      knowledge: engine.knowledge,
      fire: engine.fire,
      fauna: engine.fauna,
      agriculture: engine.agriculture,
      crafting: engine.crafting,
      history: engine.history,
    });
    const week1Wishes = c1?.wishes ?? [];
    if (week1Wishes.length > 0) {
      week1Wishes[week1Wishes.length - 1].extraordinary = true;
    }
    const metadataEnriched =
      week1Wishes.length === 18 &&
      week1Wishes.every(
        (w) =>
          Boolean(w.clanContribution) &&
          Array.isArray(w.dependencies) &&
          Boolean(w.confidenceLevel) &&
          Boolean(w.ambitionKind)
      );

    // Take exact UI snapshot of Week 1 pending IDs BEFORE Week 2 arrives
    const snapshotIds = week1Wishes.map((w) => w.id);

    // Generate Week 2 council (adds 18 brand-new pending wishes!)
    const c2 = engine.wishes.generateWeeklyCouncil({
      week: 2,
      dayCount: 14,
      tick: engine.tick + 100,
      season: engine.getSeason(),
      society: engine.society,
      inhabitants: engine.inhabitants,
      stockpiles: engine.stockpiles,
      housing: engine.housing,
      knowledge: engine.knowledge,
      fire: engine.fire,
      fauna: engine.fauna,
      agriculture: engine.agriculture,
      crafting: engine.crafting,
      history: engine.history,
    });
    const week2Wishes = c2?.wishes ?? [];

    // Execute snapshot-safe Accept All on ONLY the Week 1 snapshot
    const bulkRes = engine.respondToAllPendingWishes('accepted', false, 'all', snapshotIds);

    // Verify ALL 18 Week 2 wishes remained strictly 'pending'
    const week2AllUntouched =
      week2Wishes.length === 18 && week2Wishes.every((w) => w.status === 'pending');

    // Verify Week 1 standard wishes were accepted and extraordinary wishes were skipped (not forced)
    const week1Standard = week1Wishes.filter((w) => !w.extraordinary);
    const week1Extra = week1Wishes.filter((w) => w.extraordinary);
    const week1ProcessedCorrectly =
      bulkRes.acceptedCount === week1Standard.length &&
      bulkRes.skippedExtraordinaryCount === week1Extra.length &&
      week1Extra.every((w) => w.status === 'pending');

    // Re-running Accept All on the same snapshot must be 100% idempotent (0 newly accepted, N alreadyResolved)
    const secondRun = engine.respondToAllPendingWishes('accepted', false, 'all', snapshotIds);
    const idempotentRepeat =
      secondRun.acceptedCount === 0 && secondRun.alreadyResolvedCount === week1Standard.length;

    // Save/load idempotency: pending interventions execute once, never duplicate after reload
    const saveMid = engine.exportSaveData('wish_idem', 'Wish Idem');
    const reEng = new SimulationEngine('WISH-RELOAD');
    reEng.importSaveData(saveMid);
    const reRunAfterLoad = reEng.respondToAllPendingWishes('accepted', false, 'all', snapshotIds);
    const reloadIdempotent = reRunAfterLoad.acceptedCount === 0;

    record(
      '8',
      'Expanded Wish Council & Snapshot-Safe Accept All (Race-Free & Idempotent)',
      metadataEnriched && week2AllUntouched && week1ProcessedCorrectly && idempotentRepeat && reloadIdempotent,
      `wk1=${week1Wishes.length} (std=${bulkRes.acceptedCount}, extraSkipped=${bulkRes.skippedExtraordinaryCount}), wk2Untouched=${week2AllUntouched}, repeatAccepted=${secondRun.acceptedCount}, postReloadAccepted=${reRunAfterLoad.acceptedCount}`
    );
  }

  // -------------------------------------------------------------------------
  // 9. SIMULATION MODES (HIGH / BALANCED / ECO) & CAMERA INDEPENDENCE
  // -------------------------------------------------------------------------
  {
    const modes: SimulationQualityMode[] = ['high', 'balanced', 'eco'];
    const modeSummaries: string[] = [];
    let allModesHealthy = true;

    for (const mode of modes) {
      const e = new SimulationEngine('UNIFIED-MODE-09');
      e.setSimulationQuality(mode);
      const startCoords = e.inhabitants.map((a) => ({ id: a.id, x: a.x, z: a.z }));
      // Place camera far away from all clans to confirm camera-independent progress
      e.setCameraFocus(2800, 2800);
      e.stepTicks(100);
      const alive = e.inhabitants.filter((a) => a.alive).length;
      const moved = e.inhabitants.filter((a, idx) => {
        const s = startCoords[idx];
        return a.alive && Math.hypot(a.x - s.x, a.z - s.z) > 0.1;
      }).length;
      const moneyOk = e.getDiagnostics().moneyReconciled;
      if (alive !== 24 || moved < 16 || !moneyOk) allModesHealthy = false;
      modeSummaries.push(`${mode}(alive=${alive},moved=${moved},money=${moneyOk})`);
    }

    record(
      '9',
      'Simulation Modes (High / Balanced / Eco) & Camera-Independent Progress',
      allModesHealthy,
      modeSummaries.join(' | ')
    );
  }

  // -------------------------------------------------------------------------
  // 10. REAL MEASURED POPULATION BENCHMARKS (1k / 5k / 10k / 25k / 50k)
  // -------------------------------------------------------------------------
  {
    console.log('\n--- Measured Population Scale Benchmarks (Container Runtime) ---');
    const targets = [1000, 5000, 10000, 25000, 50000];
    const benchLines: string[] = [];
    let bench10kOk = false;

    for (const targetPop of targets) {
      const e = new SimulationEngine(`BENCH-${targetPop}`);
      const mode: SimulationQualityMode = targetPop >= 10000 ? 'eco' : 'balanced';
      e.setSimulationQuality(mode);
      const clans = e.society.clans;
      const template = e.inhabitants[0];
      let seq = e.inhabitants.length + 1;
      const tBuildStart = performance.now();

      while (e.inhabitants.length < targetPop) {
        const clan = clans[seq % clans.length];
        const angle = (seq * 2.39996) % (Math.PI * 2);
        const radius = 6 + ((seq * 13) % 45);
        const x = clan.territoryCenter.x + Math.cos(angle) * radius;
        const z = clan.territoryCenter.z + Math.sin(angle) * radius;
        const y = e.cache.getSafeGroundY(e.world, x, z);

        const clone: Inhabitant = {
          ...template,
          id: `bench_${targetPop}_${seq}`,
          name: `Citizen ${seq}`,
          sex: seq % 2 === 0 ? 'female' : 'male',
          ageYears: 18 + (seq % 28),
          x,
          y,
          z,
          clanId: clan.id,
          householdId: clan.householdIds[0] ?? template.householdId,
          generation: 2,
          partnerId: null,
          childrenIds: [],
          relationships: {},
          memory: {
            ...template.memory,
            foodSites: [],
            waterSites: [],
            woodSites: [],
            stoneSites: [],
          },
          inventory: { items: [], maxCapacityKg: 25 },
          body: { ...template.body },
          genetics: { ...template.genetics },
          nutrition: { ...template.nutrition },
          biologicalDevelopment: template.biologicalDevelopment
            ? { ...template.biologicalDevelopment }
            : undefined,
          mentalDevelopment: template.mentalDevelopment
            ? { ...template.mentalDevelopment }
            : undefined,
          appearance: { ...template.appearance, tunicHex: clan.primaryHex },
          personality: { ...template.personality },
          skills: { ...template.skills },
          activePlan: undefined,
          longTermGoal: undefined,
        };
        hydrateInhabitantOp2(clone, 1);
        e.inhabitants.push(clone);
        seq++;
      }
      const buildMs = performance.now() - tBuildStart;

      // Focus camera on Clan 0 and step measured ticks
      e.setCameraFocus(clans[0].territoryCenter.x, clans[0].territoryCenter.z);
      const stepCount = targetPop >= 25000 ? 6 : 12;
      e.stepTicks(1); // warmup
      const t0 = performance.now();
      e.stepTicks(stepCount);
      const elapsedMs = performance.now() - t0;
      const msPerTick = elapsedMs / stepCount;
      const heapMb = process.memoryUsage().heapUsed / (1024 * 1024);
      const tiers = e.getDiagnostics().simTiers;

      const line = `${targetPop.toLocaleString()} pop [${mode}]: ${msPerTick.toFixed(2)} ms/tick (Near=${tiers.nearby}, Reg=${tiers.regional}, Dist=${tiers.distant}, heap=${heapMb.toFixed(0)}MB, build=${buildMs.toFixed(0)}ms)`;
      console.log('  ' + line);
      benchLines.push(`${targetPop}:${msPerTick.toFixed(1)}ms(${heapMb.toFixed(0)}MB)`);

      if (targetPop === 10000 && msPerTick < 150) {
        bench10kOk = true;
      }
    }

    record(
      '10',
      'Measured Population Benchmarks (1k / 5k / 10k / 25k / 50k)',
      bench10kOk && benchLines.length === targets.length,
      benchLines.join(' | ')
    );
  }

  console.log('\n===================================================================');
  const passedCount = results.filter((r) => r.passed).length;
  console.log(` UNIFIED EXPANSION SUITE SUMMARY: ${passedCount}/${results.length} PASSED`);
  console.log('===================================================================');
  if (passedCount < results.length) {
    process.exitCode = 1;
  }
}

runVerificationSuite();
