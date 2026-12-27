import { expect, test } from 'vitest';
import { RIDER, SOLDIER } from '../src/data/units.ts';
import type { SpawnUnit } from '../src/sim/scenario.ts';
import { Reason, Sim } from '../src/sim/sim.ts';
import { DEFAULT_TUNING, type Tuning } from '../src/sim/tuning.ts';
import { armies, undying } from './helpers.ts';

/** Most units of team 0 that were ever behind the enemy's rear, as a share of the enemy. */
function wrapped(a: number, b: number, seed: number): number {
  const sim = new Sim(armies([a, 0], [b, 0]), seed, undefined, undying);
  let most = 0;
  while (sim.seconds < 25) {
    sim.step();
    if (sim.tick % 10) continue;
    const ys: number[] = [];
    for (let i = 0; i < sim.n; i++) if (sim.team[i] === 1) ys.push(sim.y[i]);
    ys.sort((p, q) => p - q);
    const rear = ys[Math.floor(ys.length * 0.75)];
    let behind = 0;
    for (let i = 0; i < sim.n; i++) if (sim.team[i] === 0 && sim.y[i] > rear) behind++;
    most = Math.max(most, behind / b);
  }
  return most;
}

test('a larger force wraps around a smaller one', () => {
  let sum = 0;
  for (let seed = 1; seed <= 6; seed++) sum += wrapped(96, 48, seed);
  expect(sum / 6).toBeGreaterThan(0.2);
});

/** A lone soldier meets five in a line. Returns the average number engaged with it, and whether it backed off every time. */
function lone(tuning: Partial<Tuning>): { engaged: number; alwaysBackedOff: boolean } {
  let engaged = 0, ticks = 0, alwaysBackedOff = true;
  for (let seed = 1; seed <= 20; seed++) {
    const units: SpawnUnit[] = [{ x: 0, y: 0, team: 0, type: SOLDIER }];
    for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) units.push({ x, y: 4, team: 1, type: SOLDIER });
    const sim = new Sim(units, seed, { ...DEFAULT_TUNING, ...tuning }, undying);
    let backedOff = false;
    while (sim.seconds < 3) {
      sim.step();
      engaged += sim.engaged[0];
      ticks++;
      if (sim.reason[0] === Reason.BackingOffOutnumbered || sim.reason[0] === Reason.BackingOffSurrounded) backedOff = true;
    }
    alwaysBackedOff &&= backedOff;
  }
  return { engaged: engaged / ticks, alwaysBackedOff };
}

test('a soldier facing several enemies backs off, and is much less exposed than a fearless one', () => {
  const normal = lone({});
  const fearless = lone({ crowdFear: 0, foresight: 0, surroundFear: 0 });
  expect(normal.alwaysBackedOff).toBe(true);
  expect(normal.engaged).toBeLessThan(fearless.engaged * 0.5);
});

test('allies make room during a battle', () => {
  const sim = new Sim(armies([96, 0], [96, 0]), 3);
  let made = 0;
  while (sim.seconds < 20) {
    sim.step();
    for (let i = 0; i < sim.n; i++) if (sim.alive[i] && sim.reason[i] === Reason.MakingRoom) made++;
  }
  expect(made).toBeGreaterThan(50);
});

test('a fully ringed soldier cannot move', () => {
  const COS = [1, 0.5, -0.5, -1, -0.5, 0.5], SIN = [0, 0.866, 0.866, 0, -0.866, -0.866];
  let walked = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const units: SpawnUnit[] = [{ x: 0, y: 0, team: 0, type: SOLDIER }];
    for (let k = 0; k < 12; k++) {
      const r = k < 6 ? 1.6 : 2.5;
      units.push({ x: COS[k % 6] * r, y: SIN[k % 6] * r, team: 1, type: SOLDIER });
    }
    const sim = new Sim(units, seed, undefined, undying);
    while (sim.seconds < 2) sim.step();
    const before = sim.travelled[0];
    while (sim.seconds < 7) sim.step();
    walked += sim.travelled[0] - before;
  }
  // Average over five seconds; a free soldier would cover 17.5m.
  expect(walked / 10).toBeLessThan(0.3);
});

test.each([
  ['soldiers', [144], SOLDIER, 0.1], ['wolf riders beside soldiers', [96, 0, 0, 0, 20], RIDER, 0.08], ['wolf riders alone', [0, 0, 0, 0, 40], RIDER, 0.08],
])('%s rarely reverse direction from one moment to the next', (_, army, type, limit) => {
  let moves = 0, reversals = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const sim = new Sim(armies(army, army), seed);
    const px = sim.x.slice(), py = sim.y.slice();
    const vx = new Float64Array(sim.n), vy = new Float64Array(sim.n);
    while (sim.winner === null) {
      sim.step();
      if (sim.tick % 5) continue;
      for (let i = 0; i < sim.n; i++) {
        const nx = sim.x[i] - px[i], ny = sim.y[i] - py[i];
        const l = Math.hypot(nx, ny), p = Math.hypot(vx[i], vy[i]);
        if (sim.alive[i] && sim.type[i] === type && l > 0.2 && p > 0.2) {
          moves++;
          if (nx * vx[i] + ny * vy[i] < -0.5 * l * p) reversals++;
        }
        vx[i] = nx; vy[i] = ny; px[i] = sim.x[i]; py[i] = sim.y[i];
      }
    }
  }
  expect(reversals / moves).toBeLessThan(limit);
}, 20000);

test('nobody holds out for a distant target while another enemy is within reach', () => {
  const sim = new Sim(armies([96], [96]), 2);
  let ready = 0, ignoring = 0;
  while (sim.seconds < 30 && sim.winner === null) {
    sim.step();
    for (let i = 0; i < sim.n; i++) {
      if (!sim.alive[i] || sim.rooted[i] > 0) continue;
      const reach = sim.defs[SOLDIER].reach + 2 * sim.defs[SOLDIER].radius;
      const gap = (j: number) => Math.hypot(sim.x[i] - sim.x[j], sim.y[i] - sim.y[j]);
      let any = false;
      for (let j = 0; j < sim.n && !any; j++) any = sim.alive[j] === 1 && sim.team[j] !== sim.team[i] && gap(j) < reach - 0.1;
      if (!any) continue;
      ready++;
      const t = sim.target[i];
      if (t >= 0 && sim.alive[t] && gap(t) > reach + 0.1) ignoring++;
    }
  }
  expect(ready).toBeGreaterThan(0);
  expect(ignoring / ready).toBeLessThan(0.1);
});
