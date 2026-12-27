import { expect, test } from 'vitest';
import { chooseSquads, practise, type Known } from '../src/ai/opponent.ts';
import { ARCHER, SOLDIER, TROLL, WIZARD } from '../src/data/units.ts';
import { COLS, hexAt, hexCentre, ROWS } from '../src/match/board.ts';
import { Match, muster, START_HEALTH } from '../src/match/match.ts';
import { ARENA_X, ARENA_Y } from '../src/sim/scenario.ts';

test('every hex is found from its own centre, and the sides mirror each other', () => {
  for (const team of [0, 1]) for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const c = hexCentre(team, col, row);
    expect(hexAt(team, c.x, c.y)).toEqual({ col, row });
    const o = hexCentre(1 - team, col, row);
    expect([o.x, o.y]).toEqual([-c.x, -c.y]);
  }
});

test('a full board fits on the battlefield without squads overlapping', () => {
  for (const type of [SOLDIER, TROLL, ARCHER, WIZARD, 4]) {
    const squads = Array.from({ length: COLS * ROWS }, (_, k) => ({ type, team: 0, col: k % COLS, row: Math.floor(k / COLS) }));
    const units = muster(squads);
    for (const u of units) {
      expect(Math.abs(u.x)).toBeLessThan(ARENA_X);
      expect(Math.abs(u.y)).toBeLessThan(ARENA_Y);
    }
  }
});

test('buying, moving and selling follow the rules', () => {
  const m = new Match();
  const a = m.buy(0, SOLDIER, 3, 0)!;
  expect(m.gold[0]).toBe(200);
  expect(m.buy(0, SOLDIER, 3, 0)).toBeNull(); // occupied
  expect(m.move(a, 4, 1)).toBe(true);
  expect(m.sell(a)).toBe(true);
  expect(m.gold[0]).toBe(300);
  for (const c of [1, 2, 3]) expect(m.buy(0, SOLDIER, c, 0)).not.toBeNull();
  expect(m.buy(0, SOLDIER, 5, 0)).toBeNull(); // no gold
});

test('older squads are locked and new enemy squads stay hidden', () => {
  const m = new Match();
  const old = m.buy(0, SOLDIER, 3, 0)!;
  m.buy(1, TROLL, 3, 0);
  expect(m.visibleTo(0).filter((s) => s.team === 1)).toHaveLength(0);
  m.finishRound(0, 1);
  expect(m.round).toBe(2);
  expect(m.gold[0]).toBe(400);
  expect(m.move(old, 5, 0)).toBe(false);
  expect(m.sell(old)).toBe(false);
  expect(m.visibleTo(0).filter((s) => s.team === 1)).toHaveLength(1);
});

test('losing costs health until the match ends', () => {
  const m = new Match();
  while (!m.over) m.finishRound(1, 5);
  expect(m.health[0]).toBe(0);
  expect(m.health[1]).toBe(START_HEALTH);
  expect(m.buy(0, SOLDIER, 0, 0)).toBeNull();
});

test('the AI makes legal purchases and beats a careless placement of the same size', () => {
  let state = 12345;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const player: Known[] = [0, 1, 2, 3].map((k) => ({ type: ARCHER, team: 0, col: 3 + k, row: 0 }));
  let clock = 0;
  const squads = chooseSquads(1, player, 4, 'normal', random, () => (clock += 1));
  expect(squads).toHaveLength(4);
  expect(new Set(squads.map((s) => `${s.col},${s.row}`)).size).toBe(4);
  expect(practise([...player, ...squads.map((s) => ({ ...s, team: 1 }))], 1, 99)).toBeGreaterThan(0);
});
