import assert from 'node:assert/strict';
import { SimulationEngine } from '../src/simulation/engine';

const engine = new SimulationEngine('CLOCK-RESET-REGRESSION');
assert.equal(engine.dayCount, 1, 'fresh worlds must begin on Day 1');
assert.equal(engine.getGregorianDate().month, 1, 'fresh worlds must begin in January');
assert.equal(engine.getGregorianDate().dayOfMonth, 1, 'fresh worlds must begin on January 1');
assert.equal(engine.getGregorianDate().year, 0, 'fresh worlds must begin in Year 0');

// Simulate an existing world's accumulated authoritative clock, then create a new world.
(engine as any).canonicalSimMillis = 9_876_543_210;
(engine as any).canonicalSimSeconds = 9_876_543.21;
engine.resetWithNewSeed('CLOCK-RESET-REGRESSION-NEW');

assert.equal((engine as any).canonicalSimMillis, 0, 'new world must reset canonical milliseconds');
assert.equal(engine.canonicalSimSeconds, 0, 'new world must reset canonical seconds');
assert.equal(engine.canonicalSimMinutes, 0, 'new world must reset canonical minutes');
assert.equal(engine.elapsedSimHours, 0, 'new world must reset elapsed simulated hours');
assert.equal(engine.dayCount, 1, 'new world must restart at Day 1');
assert.equal(engine.timeOfDay, 8.5, 'new world must restart at the configured genesis time');
const date = engine.getGregorianDate();
assert.equal(date.year, 0);
assert.equal(date.month, 1);
assert.equal(date.dayOfMonth, 1);
console.log('World clock reset regression passed: Year 0, January 1, Day 1.');
