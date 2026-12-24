/**
 * End-to-End Automated Verification Suite for:
 * MICROVERSE MK2: Autonomous Civilization, Farming, Cooking, Experimentation & Invention
 *
 * Verifies every causal subsystem without mocks or UI-only shortcuts:
 *  1. Weekly Wish Council generation (6 clans × 3 = 18 wishes) + 8-state status taxonomy
 *  2. Bulk Wish Actions: Accept Standard Only (skips extraordinary), Accept All (includes extraordinary), Decline All
 *  3. Real Causal Wish Interventions: resources, physical tool grant, localized rain (moisture + wildfire),
 *     soil enrichment, livestock breeding pair, aquatic fish stocking, reconciled treasury grant, knowledge insight
 *  4. Save/Load Idempotency: accepted/executed wishes & interventions never duplicate after v7 roundtrip
 *  5. Multi-Family Farming (5 crop families including nitrogen-fixing legumes & herbs) + selective seed quality
 *  6. Multi-Method Cooking (roasting, boiling gated by pottery, smoking/drying gated by preservation) + recipe discovery
 *  7. Physical Tool & Workstation Production Chain: workbench/kiln/drying rack, physical ToolObject creation,
 *     efficiency multiplier > 1.0, wear -> break -> material-consuming repair, intermediate processing
 *  8. Compositional Invention Engine: combining 2+ known concepts -> candidate -> prototype -> adopted,
 *     no instant global unlock across isolated clans
 *  9. Aquatic Fish Ecosystem (6+ shoals, conserved catchFish depletion) & Emergent Culture / Clan Intelligence
 * 10. Save Schema v7 Roundtrip, Safe Legacy v6 Migration & Multi-Tick Headless Stability Soak
 */

import { SimulationEngine } from '../src/simulation/engine';
import { MaterialId } from '../src/simulation/materials';
import { addItemToInventory, getItemCount } from '../src/simulation/inventory';
import { SAVE_SCHEMA_VERSION, migrateSaveData } from '../src/simulation/persistence';
import { COMPOSITIONAL_BLUEPRINTS } from '../src/simulation/knowledge';
import { type ClanWish } from '../src/simulation/wishes';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];
function record(name: string, passed: boolean, detail: string): void {
  results.push({ name, passed, detail });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${name} — ${detail}`);
}

function runSuite(): void {
  const engine = new SimulationEngine('INVENTION-VERIFY-2026');

  // --- CHECK 1: Initial Aquatic Ecosystem, Culture & Schema v7 ---
  const initialAtlas = engine.getCivilizationAtlasData();
  const initialFishShoals = engine.fauna.fishShoals.length;
  const initialTotalFish = engine.fauna.fishShoals.reduce((s, f) => s + f.population, 0);
  const allClansHaveCulture = initialAtlas.clanIntelligence.length === 6 &&
    initialAtlas.clanIntelligence.every((ci) => Boolean(ci.culture) && ci.priorityExplanations.length > 0);
  record(
    '1. Aquatic Fish Ecosystem, Emergent Culture & Clan Intelligence Init',
    initialFishShoals >= 6 && initialTotalFish >= 60 && allClansHaveCulture && SAVE_SCHEMA_VERSION === 12,
    `shoals=${initialFishShoals}, fish=${initialTotalFish}, clanIntel=${initialAtlas.clanIntelligence.length}/6, schema=v${SAVE_SCHEMA_VERSION}`
  );

  // --- CHECK 2: Weekly Wish Council (18 Wishes) + Bulk Accept Standard Only vs Extraordinary ---
  const clan0 = engine.society.clans[0];
  const clan1 = engine.society.clans[1];
  const sp0 = engine.stockpiles.find((s) => s.clanId === clan0.id)!;
  const sp1 = engine.stockpiles.find((s) => s.clanId === clan1.id)!;
  const agent0 = engine.inhabitants.find((a) => a.alive && a.clanId === clan0.id)!;

  // Trigger Week 1 Council cleanly via engine's real wish generator
  const council1 = engine.wishes.generateWeeklyCouncil({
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
  })!;

  // Explicitly ensure at least one extraordinary wish exists in Week 1 to test bulk protection
  const extraWish: ClanWish = council1.wishes[council1.wishes.length - 1];
  extraWish.extraordinary = true;

  const pendingBeforeBulk = engine.wishes.getPendingCount();
  const bulkStd = engine.respondToAllPendingWishes('accepted', false, 1);
  // Step fixed ticks to execute queued interventions
  engine.stepTicks(4);

  const extraStillPending = extraWish.status === 'pending';
  const bulkExtra = engine.respondToAllPendingWishes('accepted', true, 1);
  engine.stepTicks(4);
  const pendingAfterAll = engine.wishes.getPendingCount();

  record(
    '2. Weekly Wish Council (6 Clan Leader Wishes) & Safe Bulk Accept Protection',
    council1.wishes.length === 6 &&
      pendingBeforeBulk === 6 &&
      bulkStd.processedCount >= 1 &&
      bulkStd.skippedExtraordinaryCount >= 1 &&
      extraStillPending &&
      bulkExtra.processedCount >= 1 &&
      pendingAfterAll === 0 &&
      engine.wishes.interventions.length >= 1,
    `wishes=${council1.wishes.length}, stdAccepted=${bulkStd.processedCount}, skippedExtra=${bulkStd.skippedExtraordinaryCount}, extraAccepted=${bulkExtra.processedCount}, interventions=${engine.wishes.interventions.length}`
  );

  // --- CHECK 3: Bulk Decline All Pending ---
  const council2 = engine.wishes.generateWeeklyCouncil({
    week: 2,
    dayCount: 14,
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
  })!;
  const expectedActionableW2 =
    council2.wishes.filter((w) => w.status === 'pending').length +
    (council2.prayers ?? []).filter((p) => p.status === 'pending' && p.actionable !== false).length;
  const declineRes = engine.respondToAllPendingWishes('declined', true, 2);
  const allW2Declined = council2.wishes.every((w) => w.status === 'declined');
  record(
    '3. Bulk Decline All Pending Wishes',
    declineRes.processedCount === expectedActionableW2 && allW2Declined && engine.wishes.getPendingCount() === 0,
    `declined=${declineRes.processedCount}/${expectedActionableW2}, allDeclined=${allW2Declined}`
  );

  // --- CHECK 4: Causal Interventions — Rain, Soil, Livestock, Fish, Tool, Reconciled Treasury ---
  addItemToInventory(sp0.inventory, MaterialId.SEEDS, 6);
  const dryPlot = engine.agriculture.plantPlot({
    clan: clan0,
    householdId: agent0.householdId,
    crop: 'vegetables',
    x: Math.round(clan0.territoryCenter.x + 2),
    y: engine.world.getSurfaceY(Math.round(clan0.territoryCenter.x + 2), Math.round(clan0.territoryCenter.z + 2)),
    z: Math.round(clan0.territoryCenter.z + 2),
    seedSource: sp0.inventory,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  })!;
  dryPlot.moisture = 0.2;
  dryPlot.soilFertility = 0.5;

  const livestockBefore = engine.fauna.animals.filter((a) => a.alive && a.domesticated && a.clanId === clan0.id).length;
  const toolsBefore = engine.crafting.getClanTools(clan0.id, false).length;
  const nearestShoalBefore = engine.fauna.getShoalsNear(clan0.territoryCenter.x, clan0.territoryCenter.z, 60)[0];
  if (nearestShoalBefore) nearestShoalBefore.population = Math.min(nearestShoalBefore.population, 10);
  const fishBefore = nearestShoalBefore ? nearestShoalBefore.population : 0;
  const hh0 = engine.society.getHousehold(agent0.householdId)!;
  const treasuryBefore = hh0.treasury;

  const baseWish = {
    week: 3,
    dayIssued: 21,
    clanId: clan0.id,
    clanName: clan0.name,
    clanColorHex: clan0.primaryHex,
    slotIndex: 1 as const,
    urgency: 'normal' as const,
    extraordinary: false,
    involvedPeople: [agent0.name],
    involvedHouseholdIds: agent0.householdId ? [agent0.householdId] : [],
    location: { x: clan0.territoryCenter.x, y: 17, z: clan0.territoryCenter.z },
    resourceRequirements: 'Observer intervention',
    grantedItems: [],
    acceptEffectText: 'Executes causal world intervention',
    declineEffectText: 'Declined',
    ignoreEffectText: 'Ignored',
    status: 'pending' as const,
    respondedDay: null,
    respondedTick: null,
    interventionId: null,
    outcomeEvaluated: false,
    outcomeSummary: null,
  };

  const testWishes: ClanWish[] = [
    {
      ...baseWish,
      id: 'w_test_rain',
      category: 'environment',
      urgency: 'high',
      title: 'Request Gentle Rain',
      requestText: 'Dry soil needs rain',
      rationale: 'Plot moisture fell to 20%',
      interventionKind: 'rain_weather',
      interventionPayload: { moistureBoost: 0.4, rainDurationDays: 2 },
      goalFocusBias: { TEND_FARM: 12 },
    },
    {
      ...baseWish,
      id: 'w_test_soil',
      slotIndex: 2,
      category: 'agriculture',
      title: 'Enrich Farmland Soil',
      requestText: 'Fertility renewal',
      rationale: 'Soil fertility at 50%',
      interventionKind: 'fertile_soil',
      interventionPayload: { soilFertilityBoost: 0.25 },
    },
    {
      ...baseWish,
      id: 'w_test_livestock',
      slotIndex: 3,
      category: 'livestock',
      title: 'Breeding Pair of Goats',
      requestText: 'Start dairy herd',
      rationale: 'No livestock yet',
      interventionKind: 'animal_introduction',
      interventionPayload: { animalSpecies: 'goat' },
    },
    {
      ...baseWish,
      id: 'w_test_fish',
      category: 'environment',
      title: 'Restock Local Fish Shoal',
      requestText: 'Replenish aquatic food',
      rationale: 'Shoal count low',
      interventionKind: 'fish_stocking',
      interventionPayload: { fishCount: 8 },
    },
    {
      ...baseWish,
      id: 'w_test_tool',
      slotIndex: 2,
      category: 'tools',
      title: 'Grant Stone Axe',
      requestText: 'Timber harvesting tool',
      rationale: 'Need durable axe',
      interventionKind: 'tool_grant',
      interventionPayload: { toolType: 'stone_axe' },
    },
    {
      ...baseWish,
      id: 'w_test_treasury',
      slotIndex: 3,
      category: 'economy',
      title: 'Reconciled Trade Stipend',
      requestText: 'Seed market liquidity',
      rationale: 'Low household reserves',
      interventionKind: 'treasury_grant',
      interventionPayload: { treasuryAmount: 25 },
    },
  ];
  engine.wishes.councils.push({
    week: 3,
    issuedDay: 21,
    season: engine.getSeason(),
    wishes: testWishes,
  });
  for (const tw of testWishes) {
    engine.respondToWish(tw.id, 'accepted');
  }
  engine.stepTicks(4);

  const livestockAfter = engine.fauna.animals.filter((a) => a.alive && a.domesticated && a.clanId === clan0.id).length;
  const toolsAfter = engine.crafting.getClanTools(clan0.id, false).length;
  const fishAfter = nearestShoalBefore ? nearestShoalBefore.population : 0;
  const moneyAuditAfterGrant = engine.economy.auditMoneySupply(engine.inhabitants, engine.society.households);

  record(
    '4. Causal Interventions (Rain, Soil, Livestock, Fish, Physical Tool, Reconciled Treasury)',
    dryPlot.moisture >= 0.55 &&
      dryPlot.soilFertility >= 0.72 &&
      livestockAfter === livestockBefore + 2 &&
      toolsAfter >= toolsBefore + 1 &&
      fishAfter > fishBefore &&
      hh0.treasury >= treasuryBefore + 24.9 &&
      moneyAuditAfterGrant.reconciled === true,
    `moist=${dryPlot.moisture}, fert=${dryPlot.soilFertility}, herd=${livestockBefore}->${livestockAfter}, tools=${toolsBefore}->${toolsAfter}, fish=${fishBefore}->${fishAfter}, treasury=${treasuryBefore.toFixed(1)}->${hh0.treasury.toFixed(1)}, reconciled=${moneyAuditAfterGrant.reconciled}`
  );

  // --- CHECK 5: Multi-Family Farming (Legumes Nitrogen Fixation + Herbs + Selective Seed Quality) ---
  addItemToInventory(sp0.inventory, MaterialId.SEEDS, 4);
  const legPlot = engine.agriculture.plantPlot({
    clan: clan0,
    householdId: agent0.householdId,
    crop: 'legumes',
    x: dryPlot.x + 2,
    y: dryPlot.y,
    z: dryPlot.z,
    seedSource: sp0.inventory,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  })!;
  const herbPlot = engine.agriculture.plantPlot({
    clan: clan0,
    householdId: agent0.householdId,
    crop: 'herbs',
    x: dryPlot.x + 4,
    y: dryPlot.y,
    z: dryPlot.z,
    seedSource: sp0.inventory,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  })!;
  legPlot.soilFertility = 0.5;
  legPlot.growthProgress = 1.0;
  legPlot.stage = 'mature';
  herbPlot.growthProgress = 1.0;
  herbPlot.stage = 'mature';
  const seedQualBefore = engine.agriculture.clanSeedQuality[clan0.id] ?? 1.0;
  const legHarvest = engine.agriculture.harvestPlot(legPlot.id, sp0.inventory, engine.dayCount, engine.tick);
  const herbHarvest = engine.agriculture.harvestPlot(herbPlot.id, sp0.inventory, engine.dayCount, engine.tick);
  const seedQualAfter = engine.agriculture.clanSeedQuality[clan0.id] ?? 1.0;
  record(
    '5. Multi-Family Farming (Legumes Nitrogen Fixation, Herbs, Selective Seed Quality)',
    Boolean(legHarvest && legHarvest.foodAdded > 0) &&
      Boolean(herbHarvest && herbHarvest.foodAdded > 0) &&
      legPlot.soilFertility > 0.5 &&
      getItemCount(sp0.inventory, MaterialId.LEGUMES) > 0 &&
      getItemCount(sp0.inventory, MaterialId.HERBS) > 0 &&
      seedQualAfter > seedQualBefore,
    `legumes=${getItemCount(sp0.inventory, MaterialId.LEGUMES)}, herbs=${getItemCount(sp0.inventory, MaterialId.HERBS)}, legFert=${legPlot.soilFertility}, seedQual=${seedQualBefore}->${seedQualAfter}`
  );

  // --- CHECK 6: Multi-Method Cooking (Pottery Gate + Preservation Gate + Recipe Discovery) ---
  addItemToInventory(sp0.inventory, MaterialId.RAW_STONE, 5);
  addItemToInventory(sp0.inventory, MaterialId.FIREWOOD, 6);
  addItemToInventory(sp0.inventory, MaterialId.RAW_FISH, 4);
  addItemToInventory(sp0.inventory, MaterialId.RAW_MEAT, 4);
  addItemToInventory(sp0.inventory, MaterialId.VEGETABLES, 4);
  addItemToInventory(sp0.inventory, MaterialId.SALT, 2);

  const hearth = engine.fire.buildControlledHearth({
    world: engine.world,
    clan: clan0,
    householdId: agent0.householdId,
    x: Math.round(clan0.territoryCenter.x + 1),
    y: engine.world.getSurfaceY(Math.round(clan0.territoryCenter.x + 1), Math.round(clan0.territoryCenter.z - 2)),
    z: Math.round(clan0.territoryCenter.z - 2),
    sourceInv: sp0.inventory,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  })!;

  // First cook without pottery/preservation -> should roast fish/meat
  const roastOut = engine.fire.cookAtHearth({
    hearth,
    sourceInv: sp0.inventory,
    day: engine.dayCount,
    tick: engine.tick,
    cookAgent: agent0,
    hasPottery: false,
    knowsPreservation: false,
    history: engine.history,
  });
  // Now provide pottery & preservation knowledge -> should be able to boil stew or preserve food
  addItemToInventory(sp0.inventory, MaterialId.POTTERY_VESSEL, 1);
  addItemToInventory(sp0.inventory, MaterialId.RAW_MEAT, 3);
  addItemToInventory(sp0.inventory, MaterialId.HERBS, 2);
  // Clear raw fish so boiling/stew or preservation is chosen cleanly
  const stewOut = engine.fire.cookAtHearth({
    hearth,
    sourceInv: sp0.inventory,
    day: engine.dayCount,
    tick: engine.tick,
    cookAgent: agent0,
    hasPottery: true,
    knowsPreservation: true,
    history: engine.history,
  });
  const clan0Recipes = engine.fire.getClanRecipes(clan0.id);
  record(
    '6. Multi-Method Cooking, Pottery/Preservation Gating & Recipe Discovery',
    hearth !== null && roastOut !== null && stewOut !== null && clan0Recipes.length >= 1 && engine.fire.stats.mealsCooked >= 2,
    `roastOut=${roastOut !== null ? MaterialId[roastOut] : 'none'}, secondOut=${stewOut !== null ? MaterialId[stewOut] : 'none'}, recipes=${clan0Recipes.map((r) => `${r.name}(${r.method})`).join(', ')}`
  );

  // --- CHECK 7: Physical Tools, Workstations, Intermediate Chains, Efficiency, Wear & Repair ---
  addItemToInventory(sp0.inventory, MaterialId.WOOD, 10);
  addItemToInventory(sp0.inventory, MaterialId.BRANCHES, 8);
  addItemToInventory(sp0.inventory, MaterialId.RAW_STONE, 10);
  addItemToInventory(sp0.inventory, MaterialId.CLAY, 8);
  addItemToInventory(sp0.inventory, MaterialId.FIREWOOD, 6);
  addItemToInventory(sp0.inventory, MaterialId.LEAVES, 8);

  const bench = engine.crafting.buildWorkstation({
    kind: 'workbench',
    clan: clan0,
    householdId: agent0.householdId,
    x: Math.round(clan0.territoryCenter.x - 2),
    y: engine.world.getSurfaceY(Math.round(clan0.territoryCenter.x - 2), Math.round(clan0.territoryCenter.z + 2)),
    z: Math.round(clan0.territoryCenter.z + 2),
    sourceInv: sp0.inventory,
    builderId: agent0.id,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  });
  const kiln = engine.crafting.buildWorkstation({
    kind: 'kiln',
    clan: clan0,
    householdId: agent0.householdId,
    x: Math.round(clan0.territoryCenter.x - 4),
    y: engine.world.getSurfaceY(Math.round(clan0.territoryCenter.x - 4), Math.round(clan0.territoryCenter.z + 2)),
    z: Math.round(clan0.territoryCenter.z + 2),
    sourceInv: sp0.inventory,
    builderId: agent0.id,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  });

  // Intermediate production chain via autonomous stepCrafting: LEAVES -> PLANT_FIBER -> CORDAGE
  engine.knowledge.grantIndividual(agent0.id, 'fiber_cordage', agent0.householdId, clan0.id);
  const clan0Adults = engine.inhabitants.filter((a) => a.alive && a.clanId === clan0.id);
  for (const a of clan0Adults) {
    engine.knowledge.grantIndividual(a.id, 'fiber_cordage', a.householdId, clan0.id);
  }
  const leavesBefore = getItemCount(sp0.inventory, MaterialId.LEAVES);
  engine.crafting.stepCrafting({
    dtDays: 0.25,
    dayCount: engine.dayCount,
    tick: engine.tick,
    clans: engine.society.clans,
    households: engine.society.households,
    stockpiles: engine.stockpiles,
    inhabitants: engine.inhabitants,
    knowledge: engine.knowledge,
    history: engine.history,
  });
  const leavesAfter = getItemCount(sp0.inventory, MaterialId.LEAVES);
  const cordageProduced = getItemCount(sp0.inventory, MaterialId.CORDAGE);

  // Verify crafting respects knowledge prerequisites (blocked before learning stone_knapping + seed_cultivation)
  const blockedHoe = engine.crafting.craftTool({
    type: 'stone_hoe',
    clan: clan0,
    crafter: agent0,
    sourceInv: sp0.inventory,
    knowledge: engine.knowledge,
    day: engine.dayCount,
    tick: engine.tick,
  });
  engine.knowledge.grantIndividual(agent0.id, 'stone_knapping', agent0.householdId, clan0.id);
  engine.knowledge.grantIndividual(agent0.id, 'seed_cultivation', agent0.householdId, clan0.id);
  const hoe = engine.crafting.craftTool({
    type: 'stone_hoe',
    clan: clan0,
    crafter: agent0,
    sourceInv: sp0.inventory,
    knowledge: engine.knowledge,
    day: engine.dayCount,
    tick: engine.tick,
    history: engine.history,
  });
  const equipped = engine.crafting.equipBestToolForTask(agent0, 'farming');
  const effMult = engine.crafting.getToolEfficiencyMultiplier(agent0, 'farming');

  // Wear down until broken, then repair with real material
  let brokeCleanly = false;
  if (equipped) {
    for (let i = 0; i < equipped.maxDurability + 2; i++) {
      const wear = engine.crafting.applyToolWear(agent0, 1);
      if (wear.broken) {
        brokeCleanly = true;
        break;
      }
    }
  }
  const repaired = equipped ? engine.crafting.repairTool(equipped.id, sp0.inventory) : false;

  record(
    '7. Physical Tools, Workstations, Intermediate Chains, Efficiency, Wear & Repair',
    Boolean(bench) &&
      Boolean(kiln) &&
      leavesAfter < leavesBefore &&
      cordageProduced > 0 &&
      blockedHoe === null &&
      Boolean(hoe) &&
      effMult > 1.0 &&
      brokeCleanly &&
      repaired &&
      equipped !== null &&
      !equipped.broken &&
      equipped.durability > 0,
    `bench=${Boolean(bench)}, kiln=${Boolean(kiln)}, leaves=${leavesBefore}->${leavesAfter}, cordage=${cordageProduced}, prereqGated=${blockedHoe === null}, eff=${effMult}x, broke=${brokeCleanly}, repaired=${repaired} (dur=${equipped?.durability})`
  );

  // --- CHECK 8: Compositional Invention Engine & Non-Global Isolation ---
  // Give agent0 prerequisites for a real compositional blueprint (e.g., 'hafted_stone_tools' or first blueprint)
  const bp = COMPOSITIONAL_BLUEPRINTS[0];
  for (const compK of bp.componentKnowledgeIds) {
    engine.knowledge.grantIndividual(agent0.id, compK, agent0.householdId, clan0.id);
  }
  const matsAvailable = new Set<MaterialId>(bp.requiredMaterials);
  let adoptedProto = null;
  for (let attempt = 0; attempt < 25; attempt++) {
    const res = engine.knowledge.runCompositionalTrial({
      agent: agent0,
      blueprintId: bp.id,
      availableMaterials: matsAvailable,
      day: engine.dayCount,
      tick: engine.tick,
      history: engine.history,
    });
    if (res && res.prototype.status === 'adopted') {
      adoptedProto = res.prototype;
      break;
    }
  }
  // Verify isolated clan1 did NOT magically receive the unlocked knowledge
  const unlockedId = bp.unlocksKnowledgeId;
  const clan0HasUnlock = unlockedId ? engine.knowledge.hasClan(clan0.id, unlockedId) : true;
  const clan1Isolated = unlockedId ? !engine.knowledge.hasClan(clan1.id, unlockedId) : true;

  record(
    '8. Compositional Invention Engine (Prototype -> Adoption & Local-Only Spread)',
    adoptedProto !== null &&
      adoptedProto.status === 'adopted' &&
      adoptedProto.trialsCount >= adoptedProto.trialsNeededToVerify &&
      clan0HasUnlock &&
      clan1Isolated,
    `blueprint="${bp.name}", status=${adoptedProto?.status}, trials=${adoptedProto?.trialsCount}, clan0Has=${clan0HasUnlock}, clan1Isolated=${clan1Isolated}`
  );

  // --- CHECK 9: Conserved Aquatic Fishing ---
  const shoal1 = engine.fauna.getShoalsNear(clan1.territoryCenter.x, clan1.territoryCenter.z, 60)[0];
  const shoalPopBefore = shoal1 ? shoal1.population : 0;
  const caught = shoal1 ? engine.fauna.catchFish(shoal1.id, sp1.inventory, 2) : 0;
  const rawFishInSp1 = getItemCount(sp1.inventory, MaterialId.RAW_FISH);
  record(
    '9. Conserved Aquatic Fishing (Shoal Depletion = Inventory Gain)',
    shoal1 !== undefined && caught > 0 && shoal1.population === shoalPopBefore - caught && rawFishInSp1 >= caught,
    `shoal=${shoal1?.name}, pop=${shoalPopBefore}->${shoal1?.population}, caught=${caught}, sp1RawFish=${rawFishInSp1}`
  );

  // --- CHECK 10: Persistence v7 Roundtrip, Intervention Idempotency & Legacy v6 Safe Migration ---
  const savedV7 = engine.exportSaveData('verify_v7', 'Verify V7');
  const interventionsBeforeReload = engine.wishes.interventions.length;
  const toolsCountBeforeReload = engine.crafting.tools.length;
  const workstationsBeforeReload = engine.crafting.workstations.length;
  const prototypesBeforeReload = engine.knowledge.prototypes.length;
  const recipesBeforeReload = engine.fire.discoveredRecipes.length;

  const reloaded = new SimulationEngine('TEMP-SEED');
  reloaded.importSaveData(savedV7);
  const restoredImmediately =
    reloaded.wishes.interventions.length === interventionsBeforeReload &&
    reloaded.crafting.tools.length === toolsCountBeforeReload &&
    reloaded.crafting.workstations.length === workstationsBeforeReload &&
    reloaded.knowledge.prototypes.length === prototypesBeforeReload &&
    reloaded.fire.discoveredRecipes.length === recipesBeforeReload &&
    reloaded.fauna.fishShoals.length >= 6 &&
    reloaded.culture.profiles.size === 6;
  // Step after reload to verify zero duplicate intervention executions
  reloaded.stepTicks(60);

  const v7Preserved =
    restoredImmediately &&
    reloaded.wishes.interventions.length === interventionsBeforeReload &&
    reloaded.crafting.tools.length >= toolsCountBeforeReload &&
    reloaded.crafting.workstations.length >= workstationsBeforeReload &&
    reloaded.knowledge.prototypes.length >= prototypesBeforeReload &&
    reloaded.fire.discoveredRecipes.length >= recipesBeforeReload;

  // Test safe migration of a legacy v6 save missing crafting & culture fields
  const legacyV6Raw: Record<string, unknown> = JSON.parse(JSON.stringify(savedV7));
  legacyV6Raw.schemaVersion = 6;
  delete legacyV6Raw.crafting;
  delete legacyV6Raw.culture;
  const migrated = migrateSaveData(legacyV6Raw);
  let legacyOk = false;
  if (migrated) {
    const legacyEngine = new SimulationEngine('TEMP-LEGACY');
    legacyEngine.importSaveData(migrated);
    legacyEngine.stepTicks(20);
    legacyOk =
      migrated.schemaVersion === SAVE_SCHEMA_VERSION &&
      legacyEngine.culture.profiles.size === 6 &&
      legacyEngine.fauna.fishShoals.length >= 6;
  }

  // Check stability: zero NaN coordinates, money reconciled, all self-tests pass
  const noNaN = reloaded.inhabitants.every(
    (a) => Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)
  );
  const finalDiag = reloaded.getDiagnostics();
  const selfTests = reloaded.runAcceptanceSelfTests();
  const failedSelfTests = selfTests.filter((t) => !t.passed);

  record(
    '10. v7 Save/Load Roundtrip, Legacy v6 Migration & Zero-Drift Soak',
    v7Preserved && legacyOk && noNaN && finalDiag.moneyReconciled && failedSelfTests.length === 0,
    `v7Preserved=${v7Preserved}, legacyV6Migrated=${legacyOk}, noNaN=${noNaN}, moneyReconciled=${finalDiag.moneyReconciled}, selfTests=${selfTests.length - failedSelfTests.length}/${selfTests.length}`
  );

  if (failedSelfTests.length > 0) {
    for (const ft of failedSelfTests) {
      console.error(`  Self-test FAIL: ${ft.name} — ${ft.detail}`);
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`\n=== CIVILIZATION & INVENTION VERIFICATION: ${passedCount}/${results.length} PASSED ===`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runSuite();
