import assert from 'node:assert/strict';
import { getCentralBasinResourceFactor } from '../src/simulation/world';
import { scoreExplorationUtility, scoreRoadProjectUtility } from '../src/simulation/civilizationIncentives';

const center = getCentralBasinResourceFactor(0, 0);
const innerBasin = getCentralBasinResourceFactor(35, 20);
const outerEdge = getCentralBasinResourceFactor(95, 0);
const beyondFounders = getCentralBasinResourceFactor(120, 0);
assert.equal(center, 1, 'The map center must be the strongest central-basin resource zone.');
assert(innerBasin > 0.8, 'The central basin should remain resource-rich across a broad area.');
assert(outerEdge > 0 && outerEdge < innerBasin, 'Resource richness must taper gradually toward the founding ring.');
assert.equal(beyondFounders, 0, 'Founding settlements must not be displaced into the central resource zone.');

const viableRoad = scoreRoadProjectUtility({ priority: 9, distance: 10, woodNeeded: 8, availableWood: 20 });
const weakRoad = scoreRoadProjectUtility({ priority: 3, distance: 20, woodNeeded: 18, availableWood: 22 });
assert(viableRoad > weakRoad, 'High-value, short, affordable links should outrank low-value expensive roads.');
assert.equal(scoreRoadProjectUtility({ priority: 9, distance: 10, woodNeeded: 8, availableWood: 7 }), 0,
  'Road construction must not be incentivized when materials are insufficient.');

const preparedExplorer = scoreExplorationUtility({
  isChild: false, curiosity: 0.9, boldness: 0.8, hunger: 20, hydration: 85, energy: 90, hasProvisions: true,
});
const depletedExplorer = scoreExplorationUtility({
  isChild: false, curiosity: 0.9, boldness: 0.8, hunger: 78, hydration: 28, energy: 18, hasProvisions: false,
});
assert(preparedExplorer > depletedExplorer, 'Prepared explorers should be preferred over depleted explorers.');
assert.equal(scoreExplorationUtility({
  isChild: false, curiosity: 1, boldness: 1, hunger: 90, hydration: 90, energy: 90, hasProvisions: true,
}), 0, 'Critical hunger must suppress optional exploration.');

console.log('PASS: central resource basin gradient and survival-aware road/exploration incentives.');
