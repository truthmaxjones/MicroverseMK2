import assert from 'node:assert/strict';
import { MaterialId } from '../src/simulation/materials';
import { ModularConstructionSystem } from '../src/simulation/modularConstruction';
import { assessFoodReserve, inferStructuralJoint, scoreDiplomaticOpening, scoreLivestockCare, scoreRoadUseUtility } from '../src/simulation/civilizationCoordination';

const quietRoad = scoreRoadUseUtility({ priority: 3, distance: 12, woodNeeded: 8, availableWood: 20, observedTrips: 0, tradeTrips: 0, blockedTrips: 0 });
const busyRoad = scoreRoadUseUtility({ priority: 3, distance: 12, woodNeeded: 8, availableWood: 20, observedTrips: 30, tradeTrips: 12, blockedTrips: 1 });
assert(busyRoad > quietRoad, 'Frequently used trade routes should rank above unused routes.');
assert.equal(scoreRoadUseUtility({ priority: 3, distance: 12, woodNeeded: 8, availableWood: 2, observedTrips: 30, tradeTrips: 12, blockedTrips: 0 }), 0);

const friendly = scoreDiplomaticOpening({ affinity: 0.8, trust: 0.9, sharedInterests: 0.8, scarcityPressure: 0.1, aggression: 0.1, recentConflict: 0 });
const hostile = scoreDiplomaticOpening({ affinity: -0.8, trust: 0.1, sharedInterests: 0.1, scarcityPressure: 0.8, aggression: 0.9, recentConflict: 1 });
assert(friendly > hostile, 'Trust and shared interests should encourage peaceful contact.');

const reserve = assessFoodReserve({ population: 20, edibleStock: 400, dailyConsumptionPerPerson: 1, targetDays: 30, spoilageRate: 0.1 });
assert.equal(reserve.security, 'secure');
assert(reserve.replenishmentDeficit > 0, 'Reserve planning should calculate the gap to the target.');
assert.equal(assessFoodReserve({ population: 20, edibleStock: 5, dailyConsumptionPerPerson: 1, targetDays: 30, spoilageRate: 0 }).security, 'critical');

const starvingHerd = scoreLivestockCare({ hunger: 90, thirst: 80, health: 45, feedAvailable: 0, waterAvailable: 0, herdCapacityRatio: 1.1 });
assert(starvingHerd.carePriority > 70);
assert.equal(starvingHerd.breedingAllowed, false);
assert.equal(scoreLivestockCare({ hunger: 5, thirst: 5, health: 95, feedAvailable: 20, waterAvailable: 20, herdCapacityRatio: 0.5 }).breedingAllowed, true);

assert.equal(inferStructuralJoint({ materialA: 'timber_plank', materialB: 'wood', expectedLoadKg: 300, hasFastenerMaterial: false, hasMortar: false, hasWeldingKnowledge: false }).jointKind, 'wooden_peg');
assert.equal(inferStructuralJoint({ materialA: 'steel_beam', materialB: 'iron_bracket', expectedLoadKg: 900, hasFastenerMaterial: true, hasMortar: false, hasWeldingKnowledge: true }).jointKind, 'weld');
assert.equal(inferStructuralJoint({ materialA: 'wood', materialB: 'wood', expectedLoadKg: -1, hasFastenerMaterial: false, hasMortar: false, hasWeldingKnowledge: false }).jointKind, null);

const construction = new ModularConstructionSystem();
const assembly = construction.bootstrapStructureAssembly({
  propertyId: 'auto-joint-test', clanId: 'clan_test', ownerHouseholdId: 'hh_test',
  wallMaterial: MaterialId.TIMBER_PLANK, sizeScale: 1, stories: 1, day: 1,
});
assert(assembly.every((component) => component.positionM), 'Baseline assembly components should carry world-space placement.');
assert(construction.connections.length >= 2, 'Touching foundation/wall/roof components should receive inferred physical joints.');
assert(construction.connections.every((joint) => joint.ratedCapacityKg > 0), 'Inferred joints must have finite positive load capacity.');

console.log('PASS: road use, diplomacy, food reserves, livestock welfare, and automatic structural joint assembly.');
