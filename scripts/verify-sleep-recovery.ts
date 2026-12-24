import assert from 'node:assert/strict';
import { blendRecoveryScore, computeSleepQualityScore } from '../src/simulation/civilizationIncentives';

const comfortableBed = computeSleepQualityScore({
  bedRecoveryBonus: 1.5, roomEnclosed: true, doorClosed: true,
  hunger: 18, hydration: 88, health: 95,
});
const roughRest = computeSleepQualityScore({
  bedRecoveryBonus: 1, roomEnclosed: false, doorClosed: false,
  hunger: 18, hydration: 88, health: 95,
});
const depletedSleep = computeSleepQualityScore({
  bedRecoveryBonus: 1.5, roomEnclosed: true, doorClosed: true,
  hunger: 82, hydration: 24, health: 38,
});
assert(comfortableBed > roughRest, 'A protected, enclosed bed should provide better sleep quality than exposed rest.');
assert(comfortableBed > depletedSleep, 'Hunger, dehydration, and poor health must reduce sleep quality.');

const start = 0.35;
const shortRest = blendRecoveryScore(start, comfortableBed, 30);
const longRest = blendRecoveryScore(start, comfortableBed, 180);
assert(shortRest > start, 'Rest should gradually improve biological recovery.');
assert(longRest > shortRest, 'Longer uninterrupted rest should move recovery further toward sleep quality.');
assert.equal(blendRecoveryScore(start, comfortableBed, 0), start, 'Zero rest duration must not change recovery.');
assert(blendRecoveryScore(0.99, 1, 600) <= 1, 'Recovery must remain capped at 1.0.');

console.log('PASS: bed quality, shelter, vital needs, and rest duration govern biological recovery.');
