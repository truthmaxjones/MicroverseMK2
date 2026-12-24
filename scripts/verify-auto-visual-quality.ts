import { AdaptivePerformanceManager } from '../src/simulation/performanceManager';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// Auto must lower visual quality under sustained load without changing the
// explicitly selected Balanced simulation detail.
const desktop = new AdaptivePerformanceManager('auto', false, 'balanced');
for (const now of [5_000, 10_000, 15_000]) {
  desktop.evaluateAdaptiveQuality(35, now);
}
assert(desktop.activeTier === 'low', `Expected Auto to reduce visuals to low; got ${desktop.activeTier}`);
assert(
  desktop.simulationQuality === 'balanced',
  `Auto unexpectedly changed simulation quality to ${desktop.simulationQuality}`
);

// A device that starts at the minimum visual tier must also preserve Balanced.
const mobile = new AdaptivePerformanceManager('auto', true, 'balanced');
for (const now of [5_000, 10_000, 15_000, 20_000, 25_000, 30_000]) {
  mobile.evaluateAdaptiveQuality(40, now);
}
assert(mobile.activeTier === 'low', 'Mobile Auto should remain at its safe low visual tier under sustained load');
assert(
  mobile.simulationQuality === 'balanced',
  `Mobile Auto unexpectedly changed simulation quality to ${mobile.simulationQuality}`
);

// Manual visual presets must not be adapted automatically.
const manual = new AdaptivePerformanceManager('medium', false, 'balanced');
for (const now of [5_000, 10_000, 15_000, 20_000]) {
  manual.evaluateAdaptiveQuality(45, now);
}
assert(manual.activeTier === 'medium', 'Manual visual preset should remain unchanged');
assert(manual.simulationQuality === 'balanced', 'Manual preset changed simulation quality');

console.log('PASS: Auto adjusts visual quality only; Balanced simulation quality is preserved.');
