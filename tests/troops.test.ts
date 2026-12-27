import { expect, test } from 'vitest';
import { ARCHER, RIDER, SOLDIER, UNITS, WIZARD } from '../src/data/units.ts';
import type { SpawnUnit } from '../src/sim/scenario.ts';
import { Reason, Sim } from '../src/sim/sim.ts';
import { armies, finish, undying } from './helpers.ts';

test('archers stop at shooting distance and hit from there', () => {
  const units: SpawnUnit[] = [{ x: 0, y: -20, team: 0, type: ARCHER }, { x: 0, y: 20, team: 1, type: SOLDIER }];
  const slow = undying.map((u, t) => (t === SOLDIER ? { ...u, speed: 0 } : u));
  const sim = new Sim(units, 1, undefined, slow);
  while (sim.seconds < 15) sim.step();
  const gap = sim.y[1] - sim.y[0];
  expect(gap).toBeGreaterThan(UNITS[ARCHER].reach * 0.8);
  expect(gap).toBeLessThan(UNITS[ARCHER].reach + 1);
  expect(sim.hp[1]).toBeLessThan(slow[SOLDIER].health);
});

test('ranged troops spend little of a battle with enemies on them while the front line holds', () => {
  let close = 0, total = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const sim = new Sim(armies([96, 0, 28, 12], [96, 0, 28, 12]), seed);
    while (sim.seconds < 15) {
      sim.step();
      for (let i = 0; i < sim.n; i++) if (sim.alive[i] && sim.defs[sim.type[i]].projectile > 0) {
        total++;
        if (sim.engaged[i] > 0) close++;
      }
    }
  }
  expect(close / total).toBeLessThan(0.05);
});

test('a wizard blast hurts a crowd but never its own side', () => {
  const units: SpawnUnit[] = [{ x: 0, y: -12, team: 0, type: WIZARD }];
  for (let k = 0; k < 6; k++) units.push({ x: (k % 3) - 1, y: 4 + Math.floor(k / 3), team: 1, type: SOLDIER });
  units.push({ x: 0, y: 3, team: 0, type: SOLDIER });
  const still = undying.map((u) => ({ ...u, speed: 0, damage: u.projectile ? u.damage : 0 }));
  const sim = new Sim(units, 1, undefined, still);
  while (sim.shots.every((s) => s.end >= sim.tick)) sim.step();
  let hurt = 0;
  for (let i = 1; i <= 6; i++) if (sim.hp[i] < 1e9) hurt++;
  expect(hurt).toBeGreaterThanOrEqual(4);
  expect(sim.hp[7]).toBe(1e9);
});

test('wolf riders set off at once, whatever the enemy brought', () => {
  for (const enemy of [[48], [48, 0, 14]]) {
    const sim = new Sim(armies([48, 0, 0, 0, 10], enemy), 1);
    while (sim.seconds < 1.5) sim.step();
    for (let i = 0; i < sim.n; i++) if (sim.type[i] === RIDER) expect(sim.travelled[i]).toBeGreaterThan(3);
  }
});

test('wolf riders fight the front line they meet instead of seeking out archers', () => {
  let soldiers = 0, all = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const sim = new Sim(armies([0, 0, 0, 0, 10], [96, 0, 28]), seed, undefined, undying);
    while (sim.seconds < 10) {
      sim.step();
      for (let i = 0; i < sim.n; i++) if (sim.type[i] === RIDER && sim.rooted[i] > 0 && sim.target[i] >= 0) {
        all++;
        if (sim.type[sim.target[i]] === SOLDIER) soldiers++;
      }
    }
  }
  expect(all).toBeGreaterThan(0);
  expect(soldiers / all).toBeGreaterThan(0.8);
});

test('two engaged enemies stop a wolf rider dead', () => {
  const units: SpawnUnit[] = [{ x: 0, y: 0, team: 0, type: RIDER }];
  for (const x of [-1.4, 1.4]) units.push({ x, y: 0, team: 1, type: SOLDIER });
  const sim = new Sim(units, 1, undefined, undying);
  sim.step();
  expect(sim.engaged[0]).toBe(2);
  expect(sim.speedFraction(0)).toBe(0);
});

test('archers back away from trolls that get close', () => {
  let close = 0, leaving = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const sim = new Sim(armies([0, 6], [0, 0, 28]), seed);
    while (sim.winner === null) {
      sim.step();
      for (let i = 0; i < sim.n; i++) if (sim.alive[i] && sim.type[i] === ARCHER) {
        let near = Infinity;
        for (let j = 0; j < sim.n; j++) if (sim.alive[j] && sim.team[j] !== sim.team[i]) near = Math.min(near, Math.hypot(sim.x[i] - sim.x[j], sim.y[i] - sim.y[j]));
        if (near > 6) continue;
        close++;
        if (sim.reason[i] === Reason.BackingOffOutnumbered || sim.reason[i] === Reason.BackingOffSurrounded) leaving++;
      }
    }
  }
  expect(leaving / close).toBeGreaterThan(0.25);
});

test('mixed battles are deterministic, including projectiles', () => {
  const run = () => finish(new Sim(armies([48, 3, 28, 12, 10], [48, 3, 28, 12, 10]), 4)).hash();
  expect(run()).toBe(run());
});

test('backing-off archers say so', () => {
  const sim = new Sim(armies([48], [0, 0, 28]), 2);
  const seen = new Set<number>();
  while (sim.winner === null) { sim.step(); for (let i = 48; i < sim.n; i++) if (sim.alive[i]) seen.add(sim.reason[i]); }
  expect(seen.has(Reason.Shooting)).toBe(true);
  expect(seen.has(Reason.BackingOffOutnumbered)).toBe(true);
});
