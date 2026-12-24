import assert from 'node:assert/strict';
import {
  addItemToInventory,
  createInventory,
  getItemCount,
  transferItem,
} from '../src/simulation/inventory';
import { MaterialId } from '../src/simulation/materials';
import { EventDrivenScheduler } from '../src/simulation/scheduler';
import {
  SIMULATION_TIER_POLICIES,
  getTierStepSchedule,
} from '../src/simulation/simulationTiers';

// Resource truth: inventories are the canonical item ledger. Transfers conserve
// quantities and never exceed the destination's mass capacity.
const source = createInventory(100_000);
const destination = createInventory(100_000);
const initialAdded = addItemToInventory(source, MaterialId.WOOD, 24);
assert.equal(initialAdded, 24);
const moved = transferItem(source, destination, MaterialId.WOOD, 9);
assert.equal(moved, 9);
assert.equal(getItemCount(source, MaterialId.WOOD) + getItemCount(destination, MaterialId.WOOD), 24);
assert.equal(getItemCount(source, MaterialId.WOOD), 15);
assert.equal(getItemCount(destination, MaterialId.WOOD), 9);

// Scheduling truth: due-agent order is deterministic and future work stays queued.
const scheduler = new EventDrivenScheduler();
scheduler.scheduleAgent('agent-b', 10, 1);
scheduler.scheduleAgent('agent-a', 10, 2);
assert.deepEqual(scheduler.drainDueAgents(9), []);
assert.deepEqual(
  scheduler.drainDueAgents(10).map((wake) => wake.agentId),
  ['agent-a', 'agent-b'],
);

// Tier truth: batched simulation preserves elapsed time through dtMultiplier.
const policy = SIMULATION_TIER_POLICIES.balanced;
const regional = getTierStepSchedule('regional', 2, 2, policy);
assert.equal(regional.shouldStep, true);
assert.equal(regional.dtMultiplier, policy.regionalStepStride);
const skipped = getTierStepSchedule('regional', 3, 2, policy);
assert.equal(skipped.shouldStep, false);

console.log('Architecture invariants passed: resource conservation, deterministic scheduling, and tier time accounting.');
