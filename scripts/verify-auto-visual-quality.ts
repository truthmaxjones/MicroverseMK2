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
assert(mobile.adaptivePixelRatioScale < 1.0, 'Mobile Auto should reduce pixel density after reaching the minimum visual tier.');
assert(mobile.adaptivePixelRatioScale >= 0.72, 'Mobile Auto must respect the minimum safe pixel-density floor.');
const mobileConfig = mobile.getActiveConfig();
assert(mobileConfig.pixelRatioCap < 1.0, 'The active mobile render config must apply adaptive pixel-density scaling.');
for (const now of [35_000, 40_000, 45_000, 50_000, 55_000]) {
  mobile.evaluateAdaptiveQuality(12, now);
}
assert(mobile.adaptivePixelRatioScale > 0.72, 'Auto should restore some pixel density when sustained GPU headroom returns.');

// Manual visual presets must not be adapted automatically.
const manual = new AdaptivePerformanceManager('medium', false, 'balanced');
for (const now of [5_000, 10_000, 15_000, 20_000]) {
  manual.evaluateAdaptiveQuality(45, now);
}
assert(manual.activeTier === 'medium', 'Manual visual preset should remain unchanged');
assert(manual.simulationQuality === 'balanced', 'Manual preset changed simulation quality');

console.log('PASS: Auto adjusts visual quality only; Balanced simulation quality is preserved.');
