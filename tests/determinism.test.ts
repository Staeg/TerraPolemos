import { expect, test } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { armies, finish } from './helpers.ts';

test('same seed gives an identical battle, another seed does not', () => {
  const run = (seed: number) => finish(new Sim(armies([72, 3], [72, 3]), seed)).hash();
  expect(run(7)).toBe(run(7));
  expect(run(7)).not.toBe(run(8));
});
