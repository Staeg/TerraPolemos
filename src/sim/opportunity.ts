import { ARENA_X, ARENA_Y } from './scenario.ts';
import type { Sim } from './sim.ts';

const SIZE = 2;
const W = Math.ceil((ARENA_X * 2) / SIZE);
const D = Math.ceil((ARENA_Y * 2) / SIZE);
const FAR = 1e6;

/**
 * Coarse map of how far each spot is from an enemy that can still be reached.
 * Busy allies make cells slow to cross, so routes bend around a crowded front.
 */
export class OpportunityMap {
  private readonly field = new Float64Array(W * D);
  private readonly cost = new Float64Array(W * D);
  private readonly foes = new Float64Array(W * D);
  private readonly taken = new Float64Array(W * D);

  /** `reaches`: 1 for enemies on the ground, 2 in the air, 3 for both. `flying`: made for fliers, whom troops below do not hold up. `skip` marks enemies to ignore. */
  update(sim: Sim, team: number, congestion: number, reaches = 3, flying = false, skip: Uint8Array | null = null): void {
    const { field, cost, foes, taken } = this;
    cost.fill(1);
    foes.fill(0);
    taken.fill(0);
    for (let i = 0; i < sim.n; i++) {
      if (!sim.alive[i]) continue;
      const c = cellAt(sim.x[i], sim.y[i]);
      const def = sim.defs[sim.type[i]];
      if (sim.team[i] !== team) {
        if (!(reaches & (sim.flying[i] ? 2 : 1)) || skip?.[i]) continue;
        foes[c]++;
        taken[c] += sim.attackers[i] / (3 + Math.floor(def.radius * 6));
      } else if ((sim.flying[i] === 1) === flying) {
        const area = (def.radius * def.radius) / 0.1225;
        cost[c] += congestion * area * (sim.engaged[i] > 0 ? 1 : 0.25);
      }
    }
    for (let c = 0; c < field.length; c++) field[c] = foes[c] > 0 ? 4 * Math.min(1.5, taken[c] / foes[c]) : FAR;
    // Fast sweeping solution of "distance with varying travel cost".
    for (let round = 0; round < 3; round++) {
      for (let s = 0; s < 4; s++) {
        for (let a = 0; a < D; a++) {
          const r = s & 1 ? D - 1 - a : a;
          for (let b = 0; b < W; b++) {
            const c = s & 2 ? W - 1 - b : b;
            const k = r * W + c;
            const h = Math.min(c > 0 ? field[k - 1] : FAR, c < W - 1 ? field[k + 1] : FAR);
            const v = Math.min(r > 0 ? field[k - W] : FAR, r < D - 1 ? field[k + W] : FAR);
            const f = cost[k] * SIZE;
            const diff = Math.abs(h - v);
            const t = diff >= f ? Math.min(h, v) + f : (h + v + Math.sqrt(2 * f * f - diff * diff)) / 2;
            if (t < field[k]) field[k] = t;
          }
        }
      }
    }
  }

  /** Smoothly interpolated value at a point; lower is better. */
  sample(x: number, y: number): number {
    const gx = Math.min(W - 1.001, Math.max(0, (x + ARENA_X) / SIZE - 0.5));
    const gy = Math.min(D - 1.001, Math.max(0, (y + ARENA_Y) / SIZE - 0.5));
    const c = Math.floor(gx), r = Math.floor(gy);
    const fx = gx - c, fy = gy - r;
    const k = r * W + c;
    const f = this.field;
    return (f[k] * (1 - fx) + f[k + 1] * fx) * (1 - fy) + (f[k + W] * (1 - fx) + f[k + W + 1] * fx) * fy;
  }
}

function cellAt(x: number, y: number): number {
  const c = Math.min(W - 1, Math.max(0, Math.floor((x + ARENA_X) / SIZE)));
  const r = Math.min(D - 1, Math.max(0, Math.floor((y + ARENA_Y) / SIZE)));
  return r * W + c;
}
