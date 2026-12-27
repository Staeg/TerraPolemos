import { expect, test } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { armies, finish } from './helpers.ts';

test('neither side is favoured in a mirror match', () => {
  let wins = 0;
  for (let seed = 1; seed <= 60; seed++) if (finish(new Sim(armies([48, 0], [48, 0]), seed)).winner === 0) wins++;
  // Chance alone stays within 18..42 about 99.8% of the time.
  expect(wins).toBeGreaterThanOrEqual(18);
  expect(wins).toBeLessThanOrEqual(42);
});
