import { expect, test } from 'vitest';
import { describe as inWords, type Ability } from '../src/data/abilities.ts';
import {
  ARCHER, BERSERKER, DRAGON, GARGOYLE, IMP, NECROMANCER, PRIEST, ROSTER, SKELETON, SOLDIER, STRIDER, TITAN, TROLL, UNITS, WITCH, WIZARD,
  type UnitDef,
} from '../src/data/units.ts';
import { cosDegrees } from '../src/sim/abilities.ts';
import type { SpawnUnit } from '../src/sim/scenario.ts';
import { Reason, Sim } from '../src/sim/sim.ts';
import { armies, finish } from './helpers.ts';

const at = (type: number, team: number, x: number, y: number): SpawnUnit => ({ type, team, x, y });
/** Unit definitions with some changed, by type. */
const change = (edits: Record<number, Partial<UnitDef>>, all: Partial<UnitDef> = {}) => UNITS.map((u, t) => ({ ...u, ...all, ...edits[t] }));
const run = (sim: Sim, seconds: number, each: () => void = () => {}) => {
  const end = sim.seconds + seconds;
  while (sim.seconds < end && sim.winner === null) { sim.step(); each(); }
  return sim;
};
const STILL = { speed: 0, health: 1e6 };

test('every ability has a description that matches its numbers', () => {
  for (const u of UNITS) for (const a of u.abilities ?? []) expect(inWords(a).length).toBeGreaterThan(20);
  const heal: Ability = { name: 'x', on: 'attack', do: { kind: 'heal', amount: 33, range: 9 } };
  expect(inWords(heal)).toBe('Every attack: heals the most wounded ally within 9m for 33.');
});

test('the roster and the unit list share their positions', () => {
  ROSTER.forEach((u, t) => expect(UNITS[t]).toBe(u));
  expect(UNITS[SKELETON].summoned).toBe(true);
});

test('cosines are right without trigonometry', () => {
  for (const d of [0, 10, 35, 60, 90, 180]) expect(cosDegrees(d)).toBeCloseTo(Math.cos((d * Math.PI) / 180), 9);
});

// --- Abilities are independent of the units that carry them ----------------
test('any unit can be given any ability, and several at once', () => {
  const stolen = [GARGOYLE, BERSERKER, WITCH, PRIEST].flatMap((t) => UNITS[t].abilities!).filter((a) => a.do.kind !== 'dive');
  const defs = change({ [SOLDIER]: { abilities: [...stolen, ...UNITS[NECROMANCER].abilities!, ...UNITS[STRIDER].abilities!] } });
  const sim = new Sim(armies([48], [0, 6]), 3, undefined, defs);
  let raised = 0, frenzied = 0, cursed = 0;
  run(sim, 60, () => {
    for (let i = 0; i < sim.n; i++) if (sim.alive[i]) {
      if (sim.type[i] === SKELETON) raised++;
      if (sim.type[i] === SOLDIER && sim.abilities.status(i, 'frenzied') > 0) frenzied++;
      if (sim.type[i] === TROLL && sim.abilities.status(i, 'cursed') > 0) cursed++;
    }
  });
  expect(raised).toBeGreaterThan(0);
  expect(frenzied).toBeGreaterThan(0);
  expect(cursed).toBeGreaterThan(0);
});

// --- Necromancer -----------------------------------------------------------
test('necromancers raise the fallen of both sides, once each, and never without corpses', () => {
  const quiet = new Sim([at(NECROMANCER, 0, 0, -10), at(SOLDIER, 1, 0, 40)], 1, undefined, change({}, STILL));
  run(quiet, 20);
  expect(quiet.living[0]).toBe(1);

  const sim = new Sim(armies([72, 0, 0, 0, 0, 10], [72]), 2);
  let raised = 0, before = new Uint8Array(sim.n);
  run(sim, 60, () => {
    const now = sim.alive.slice();
    for (let i = 0; i < sim.n; i++) if (sim.type[i] === SKELETON && now[i] && !before[i]) raised++;
    before = now;
  });
  const used = [0, 1].map((team) => sim.consumed.reduce((p, c, i) => p + (c && sim.team[i] === team ? 1 : 0), 0));
  expect(raised).toBeGreaterThan(5);
  expect(used[0] + used[1]).toBe(raised);
  expect(used[0]).toBeGreaterThan(0);
  expect(used[1]).toBeGreaterThan(0);
});

test('a necromancer never has more skeletons than its limit, and they are worth nothing at the end', () => {
  const raise = UNITS[NECROMANCER].abilities![0].do as { limit: number };
  const defs = change({ [SKELETON]: { speed: 0 }, [NECROMANCER]: { speed: 0, damage: 0 } });
  const units = [at(NECROMANCER, 0, 0, -30)];
  for (let k = 0; k < 20; k++) units.push(at(IMP, 1, k - 10, -22));
  const sim = new Sim(units, 1, undefined, defs);
  for (let i = 1; i <= 18; i++) sim.hp[i] = -1;
  // Let them die on the spot by a scratch.
  for (let i = 1; i <= 18; i++) sim.hurt(0, i, 1);
  let most = 0;
  for (let i = 1; i <= 18; i++) { sim.alive[i] = 0; sim.living[1]--; sim.fliers[1]--; sim.abilities.died(i); }
  run(sim, 40, () => { most = Math.max(most, sim.living[0] - 1); });
  expect(most).toBeLessThanOrEqual(raise.limit);
  expect(most).toBeGreaterThan(1);
  expect(sim.survivingValue(0)).toBeLessThanOrEqual(1 / UNITS[NECROMANCER].squadSize + 1e-9);
});

// --- Priest ----------------------------------------------------------------
test('priests heal the most wounded ally in range, only when they attack, and never beyond full health', () => {
  const units = [at(PRIEST, 0, 0, -10), at(TROLL, 0, -4, -10), at(TROLL, 0, 4, -10), at(SOLDIER, 1, 0, 0)];
  const still = change({ [TROLL]: { damage: 0 }, [SOLDIER]: { damage: 0 } }, { speed: 0 });
  const sim = new Sim(units, 1, undefined, still);
  sim.hp[1] -= 300;
  sim.hp[2] -= 100;
  run(sim, 2.4);
  expect(sim.hp[1]).toBeGreaterThan(UNITS[TROLL].health - 300);
  expect(sim.hp[2]).toBe(UNITS[TROLL].health - 100);
  run(sim, 40);
  expect(sim.hp[1]).toBeLessThanOrEqual(UNITS[TROLL].health);

  const alone = new Sim([...units.slice(0, 3), at(SOLDIER, 1, 0, 40)], 1, undefined, still);
  alone.hp[1] -= 300;
  run(alone, 10);
  expect(alone.hp[1]).toBe(UNITS[TROLL].health - 300);
});

// --- Berserker -------------------------------------------------------------
test('berserkers speed up with the number of hits, not the damage taken', () => {
  const swings = (attackers: number, damage: number) => {
    const units = [at(BERSERKER, 0, 0, 0)];
    for (let k = 0; k < attackers; k++) units.push(at(SOLDIER, 1, [1.4, -1.4, 0, 0][k], [0, 0, 1.4, -1.4][k]));
    const sim = new Sim(units, 1, undefined, change({ [SOLDIER]: { damage } }, STILL));
    let n = 0, last = 0;
    run(sim, 20, () => { if (sim.rooted[0] > last) n++; last = sim.rooted[0]; });
    return { n, frenzy: sim.abilities.status(0, 'frenzied') };
  };
  const calm = swings(1, 0.001), light = swings(4, 0.001), heavy = swings(4, 500);
  expect(light.n).toBe(heavy.n);
  expect(light.n).toBeGreaterThan(calm.n);
  expect(light.frenzy).toBeCloseTo((UNITS[BERSERKER].abilities![0].do as { max: number }).max, 5);
});

// --- Strider ---------------------------------------------------------------
/** Share of attacks that hurt a strider which always faces up the field. */
function struck(from: 'front' | 'behind', curse = false): number {
  const units = [at(STRIDER, 0, 0, 0), at(SOLDIER, 1, 0, from === 'front' ? 1.2 : -1.2)];
  const sim = new Sim(units, 7, undefined, change({ [SOLDIER]: { damage: 1 }, [STRIDER]: { damage: 0 } }, STILL));
  let hits = 0, swings = 0, last = 0;
  run(sim, 150, () => {
    sim.x[0] = 0; sim.y[0] = 0; // held in place: only the angle matters here
    sim.faceX[0] = 0; sim.faceY[0] = 1;
    if (curse) { (sim.abilities as unknown as { pending: object[] }).pending.push({ i: 1, status: 'cursed', amount: 0.5, max: 0.5, seconds: 9 }); }
    if (sim.rooted[1] > last) swings++;
    last = sim.rooted[1];
    hits = 1e6 - sim.hp[0];
  });
  expect(swings).toBeGreaterThan(100);
  return hits / swings;
}
test('striders dodge most attacks from the front and none from behind; a curse adds up to a certain miss', () => {
  const dodge = UNITS[STRIDER].abilities![0].do as { chance: number };
  expect(struck('front')).toBeGreaterThan(1 - dodge.chance - 0.1);
  expect(struck('front')).toBeLessThan(1 - dodge.chance + 0.1);
  expect(struck('behind')).toBeGreaterThan(0.98);
  expect(struck('behind', true)).toBeGreaterThan(0.38);
  expect(struck('behind', true)).toBeLessThan(0.62);
  // 50% from the curse plus the dodge is at least 100%. Only the first swing may come before the curse.
  if (dodge.chance >= 0.5) expect(struck('front', true)).toBeLessThan(0.02);
}, 20000);

test('striders throw knives until they are in melee, and can hurt fliers', () => {
  const sim = new Sim([at(STRIDER, 0, 0, 0), at(SOLDIER, 1, 0, 9)], 1, undefined, change({ [SOLDIER]: { speed: 0, health: 1e6 }, [STRIDER]: { health: 1e6 } }));
  let thrown = 0;
  run(sim, 1.2);
  expect(sim.shots.length).toBeGreaterThan(0);
  run(sim, 6);
  run(sim, 6, () => { thrown += sim.shots.filter((s) => s.start === sim.tick - 1).length; });
  expect(sim.gapTo(0, 1)).toBeLessThan(2);
  expect(thrown).toBe(0);

  const air = new Sim([at(STRIDER, 0, 0, 0), at(DRAGON, 1, 0, 8)], 1, undefined, change({ [DRAGON]: { speed: 0 } }));
  run(air, 5);
  expect(air.hp[1]).toBeLessThan(UNITS[DRAGON].health);
});

// --- Flying ----------------------------------------------------------------
test('fighters on the ground never hurt a flier, while archers do', () => {
  const sim = new Sim(armies([48, 3, 0, 0, 10, 0, 0, 14], [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 16]), 1);
  run(sim, 25);
  for (let i = 0; i < sim.n; i++) if (sim.team[i] === 1 && sim.type[i] === IMP) expect(sim.hp[i]).toBe(UNITS[IMP].health);
  const shot = new Sim(armies([0, 0, 28], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]), 1);
  run(shot, 12);
  expect(shot.survivingValue(1) < 1 || shot.hp.some((h, i) => shot.type[i] === DRAGON && h < UNITS[DRAGON].health)).toBe(true);
});

test('a side that can no longer reach anybody is routed instead of waiting out the clock', () => {
  const sim = finish(new Sim(armies([48], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]), 1));
  expect(sim.winner).toBe(1);
  expect(sim.seconds).toBeLessThan(5);
  expect(sim.survivingValue(0)).toBe(0);
  // Gargoyles must come down to hurt anyone, so soldiers do have a chance against them.
  const dive = new Sim(armies([48], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6]), 1);
  run(dive, 6);
  expect(dive.winner).toBeNull();
});

// --- Dragon ----------------------------------------------------------------
test('dragon fire burns friend and foe, wizard blasts only foes', () => {
  const burnt = (type: number) => {
    const units = [at(type, 0, 0, -4), at(SOLDIER, 0, -0.6, 0), at(SOLDIER, 1, 0.6, 0), at(IMP, 0, 0, 0)];
    const sim = new Sim(units, 1, undefined, change({ [SOLDIER]: { damage: 0 }, [IMP]: { damage: 0 } }, STILL));
    run(sim, 6);
    return [1, 2, 3].map((i) => 1e6 - sim.hp[i]);
  };
  const [friend, foe, above] = burnt(DRAGON);
  expect(foe).toBeGreaterThan(0);
  expect(friend).toBe(foe);
  expect(above).toBe(0); // fire on the ground does not reach those flying over it
  const magic = burnt(WIZARD);
  expect(magic[0]).toBe(0);
  expect(magic[1]).toBeGreaterThan(0);
});

// --- Imp -------------------------------------------------------------------
test('imps keep out of range of enemy shooters while others fight, then join in', () => {
  const defs = change({ [ARCHER]: { speed: 0 }, [SOLDIER]: { speed: 0, health: 1e6 } });
  const units = [at(SOLDIER, 0, 0, -40)];
  for (let k = 0; k < 8; k++) units.push(at(IMP, 0, k - 4, -20));
  for (let k = 0; k < 6; k++) units.push(at(ARCHER, 1, k * 1.5 - 4, 15));
  const sim = new Sim(units, 1, undefined, defs);
  let near = 0, seen = 0;
  run(sim, 30, () => {
    for (let i = 1; i <= 8; i++) for (let j = 9; j < sim.n; j++) if (sim.alive[i]) { seen++; if (sim.gapTo(i, j) < UNITS[ARCHER].reach) near++; }
  });
  expect(near / seen).toBeLessThan(0.02);
  expect(sim.reason[1]).toBe(Reason.KeepingClear);
  // They wait close by rather than wherever they started.
  expect(Math.min(...[9, 10, 11, 12, 13, 14].map((j) => sim.gapTo(1, j)))).toBeLessThan(UNITS[ARCHER].reach + 6);
  // Alone, there is nobody to wait for.
  const alone = new Sim(units.slice(1), 1, undefined, defs);
  run(alone, 12);
  expect(alone.living[0] < 8 || alone.living[1] < 6).toBe(true);
});

// --- Gargoyle --------------------------------------------------------------
test('gargoyles only hit fliers, then divebomb the ground once the sky is clear', () => {
  const units = [at(GARGOYLE, 0, 0, 0), at(IMP, 1, 0, 20)];
  for (let k = 0; k < 6; k++) units.push(at(SOLDIER, 1, (k % 3) - 1, 5 + Math.floor(k / 3)));
  const defs = change({ [IMP]: { damage: 0, speed: 0 }, [SOLDIER]: { health: 1e6, speed: 0 }, [GARGOYLE]: { health: 1e6 } });
  const sim = new Sim(units, 1, undefined, defs);
  let hurtBefore = 0;
  while (sim.fliers[1] > 0 && sim.seconds < 30) {
    sim.step();
    for (let i = 2; i < 8; i++) if (sim.hp[i] < 1e6) hurtBefore++;
  }
  expect(sim.fliers[1]).toBe(0);
  expect(hurtBefore).toBe(0);
  let stunned = 0, down = 0, hitWhileDown = 0;
  run(sim, 25, () => {
    for (let i = 2; i < 8; i++) if (sim.abilities.stunned(i)) { stunned++; expect(sim.rooted[i]).toBeLessThanOrEqual(10); }
    if (!sim.flying[0]) { down++; if (sim.hp[0] < 1e6) hitWhileDown++; }
  });
  expect(stunned).toBeGreaterThan(0);
  expect(down).toBeGreaterThan(0);
  expect(hitWhileDown).toBeGreaterThan(0);
});

// --- Titan -----------------------------------------------------------------
test('a titan takes the shots meant for allies in its aura, and only those', () => {
  const lure = UNITS[TITAN].abilities![0].do as { range: number };
  const hurt = (gap: number) => {
    const units = [at(TITAN, 0, 0, 0), at(SOLDIER, 0, UNITS[TITAN].radius + 0.35 + gap, 3)];
    for (let k = 0; k < 4; k++) units.push(at(ARCHER, 1, units[1].x + k - 2, 14));
    const sim = new Sim(units, 1, undefined, change({ [TITAN]: { damage: 0 } }, STILL));
    run(sim, 10);
    return [1e6 - sim.hp[0], 1e6 - sim.hp[1]];
  };
  const [titan, soldier] = hurt(lure.range - 2);
  expect(titan).toBeGreaterThan(0);
  expect(soldier).toBe(0);
  const [far, exposed] = hurt(lure.range + 3);
  expect(far).toBe(0);
  expect(exposed).toBeGreaterThan(0);
});

// --- Witch -----------------------------------------------------------------
test('witches curse one target after another, hard hitters first', () => {
  const units = [at(WITCH, 0, -1, -10), at(WITCH, 0, 1, -10), at(TROLL, 1, 0, 3)];
  for (let k = 0; k < 6; k++) units.push(at(ARCHER, 1, k * 2 - 5, 3));
  const sim = new Sim(units, 1, undefined, change({ [ARCHER]: { damage: 0 } }, STILL));
  let first = -1, most = 0;
  run(sim, 15, () => {
    const cursed: number[] = [];
    for (let i = 2; i < sim.n; i++) if (sim.abilities.status(i, 'cursed') > 0) cursed.push(i);
    if (first < 0 && cursed.length) first = cursed.includes(2) ? 2 : cursed[0];
    most = Math.max(most, cursed.length);
  });
  expect(first).toBe(2);
  expect(most).toBeGreaterThan(2);
});

// --- Everything together ---------------------------------------------------
test('battles with the whole roster are deterministic and end', () => {
  const all = ROSTER.map((u) => u.squadSize);
  const once = () => { const s = finish(new Sim(armies(all, all), 5)); return [s.hash(), s.tick, s.winner]; };
  expect(once()).toEqual(once());
}, 20000);

test('neither side is favoured when both bring abilities', () => {
  // Fast, decisive troops, so that forty battles stay short.
  const army = [0, 0, 0, 0, 0, 5, 0, 0, 8, 1, 16, 6];
  let wins = 0;
  for (let seed = 1; seed <= 40; seed++) if (finish(new Sim(armies(army, army), seed)).winner === 0) wins++;
  // Chance alone stays within 10..30 about 99.9% of the time.
  expect(wins).toBeGreaterThanOrEqual(10);
  expect(wins).toBeLessThanOrEqual(30);
}, 40000);
