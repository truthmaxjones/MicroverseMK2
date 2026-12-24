import { MaterialId } from '../src/simulation/materials';
import { ModularConstructionSystem } from '../src/simulation/modularConstruction';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const construction = new ModularConstructionSystem();
const unsupported = construction.evaluatePropertyStructuralIntegrity('unsupported-house', 0);
assert(!unsupported.valid, 'A property without a foundation must not be considered structurally valid.');
assert(!unsupported.foundationPresent, 'Missing foundation must be reported explicitly.');

construction.addComponent({
  propertyId: 'test-house',
  clanId: 'test-clan',
  kind: 'foundation',
  materialId: MaterialId.STONE_BRICK,
  day: 1,
});
const column = construction.addComponent({
  propertyId: 'test-house',
  clanId: 'test-clan',
  kind: 'beam_column',
  materialId: MaterialId.TIMBER_PLANK,
  day: 1,
  widthM: 0.35,
  lengthM: 0.35,
});
construction.addComponent({
  propertyId: 'test-house',
  clanId: 'test-clan',
  kind: 'wall_section',
  materialId: MaterialId.TIMBER_PLANK,
  day: 1,
});

const safe = construction.evaluatePropertyStructuralIntegrity('test-house', 100);
assert(safe.valid, `A modest imposed load should be supported: ${safe.reason}`);
assert(safe.safetyFactor === 4, 'Structural assessment must retain its documented 1:4 safety factor.');
assert(safe.supportCapacityKg > safe.deadLoadKg, 'Support capacity must exceed the structure dead load.');
assert(safe.weakestComponentId !== null, 'Assessment must identify its weakest load-bearing component.');

const overload = construction.evaluatePropertyStructuralIntegrity('test-house', safe.remainingLoadKg + 1000);
assert(!overload.valid, 'Loads above remaining capacity must be rejected.');

column.condition = 20;
const damaged = construction.evaluatePropertyStructuralIntegrity('test-house', 100);
assert(damaged.supportCapacityKg < safe.supportCapacityKg, 'Damaged components must reduce calculated support capacity.');

construction.components.find((component) => component.kind === 'foundation')!.condition = 0;
const failedFoundation = construction.evaluatePropertyStructuralIntegrity('test-house', 0);
assert(!failedFoundation.valid, 'A failed foundation must invalidate the structural load path.');

// Explicit joints have finite strength; nearby components are not implicitly bonded.
const wall = construction.components.find((component) => component.kind === 'wall_section')!;
const joint = construction.connectComponents({
  componentAId: column.id,
  componentBId: wall.id,
  jointKind: 'wooden_peg',
  connectionMaterialId: MaterialId.TIMBER_PLANK,
  quantity: 12,
  day: 2,
});
assert(joint !== null, 'A valid same-property joint should be created.');
const jointSafe = construction.evaluateConnectionIntegrity(joint.id, 1);
assert(jointSafe.valid, `A small load should pass through a new joint: ${jointSafe.reason}`);
assert(jointSafe.capacityKg > 0, 'A new joint must expose a finite positive capacity.');
const jointLimited = construction.evaluatePropertyStructuralIntegrity('test-house', 100);
assert(jointLimited.structuralJointCount === 1, 'Load-path evaluation must include joints between load-bearing components.');
assert(jointLimited.supportCapacityKg <= jointLimited.jointCapacityKg, 'The weakest series limit must constrain property support capacity.');
assert(jointLimited.weakestJointId === joint.id, 'Property assessment must identify its weakest structural joint.');
joint.condition = 0;
assert(!construction.evaluateConnectionIntegrity(joint.id, 1).valid, 'A failed joint must no longer carry load.');
joint.condition = 100;
const roundTrip = new ModularConstructionSystem();
roundTrip.importState(construction.exportState());
assert(roundTrip.connections.length === 1, 'Structural joints must survive save/load round trips.');
assert(roundTrip.evaluateConnectionIntegrity(joint.id, 1).valid, 'Restored joint should retain its rated condition.');
roundTrip.dismantleComponent(column.id);
assert(Number(roundTrip.connections.length) === 0, 'Dismantling an endpoint must remove dependent joints.');

console.log('PASS: structural load paths and explicit mechanical joints enforce finite capacities, damage, and persistence.');
