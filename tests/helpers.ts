import { UNITS } from '../src/data/units.ts';
import { lineUp, type SpawnUnit } from '../src/sim/scenario.ts';
import { Sim } from '../src/sim/sim.ts';

export const undying = UNITS.map((u) => ({ ...u, health: 1e9 }));
export const armies = (a: number[], b: number[]): SpawnUnit[] => [...lineUp(0, a), ...lineUp(1, b)];
export function finish(sim: Sim): Sim {
  while (sim.winner === null) sim.step();
  return sim;
}
