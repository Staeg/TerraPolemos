import { UNITS } from '../data/units.ts';

/** Half-width and half-depth of the battlefield in metres. */
export const ARENA_X = 56;
export const ARENA_Y = 46;
const HEX = 8;
const COLUMNS = 12;
/** Distance from the centre line to the first row of squads. */
const FRONT = 14;

export interface SpawnUnit { x: number; y: number; team: number; type: number }
export interface Squad { type: number; team: number; x: number; y: number }

export function spawnSquad(s: Squad, count = UNITS[s.type].squadSize): SpawnUnit[] {
  const def = UNITS[s.type];
  const perRow = Math.max(1, Math.ceil(Math.sqrt(count * 1.5)));
  const rows = Math.ceil(count / perRow);
  const forward = s.team === 0 ? 1 : -1;
  const out: SpawnUnit[] = [];
  for (let k = 0; k < count; k++) {
    const r = Math.floor(k / perRow);
    const inRow = Math.min(perRow, count - r * perRow);
    out.push({
      team: s.team, type: s.type,
      x: s.x + ((k % perRow) - (inRow - 1) / 2) * def.formation * forward,
      y: s.y - (r - (rows - 1) / 2) * def.formation * forward,
    });
  }
  return out;
}

export type Layout = 'mixed' | 'blocks' | 'scattered';

/**
 * A sensible default placement: melee squads in front, riders, imps and gargoyles on the wings, ranged squads behind.
 * counts[type] is in units. Layouts vary how squad types are ordered within their rows.
 */
export function lineUp(team: number, counts: number[], layout: Layout = 'mixed', shuffle = 1, columns = COLUMNS): SpawnUnit[] {
  const front: Slot[][] = [], back: Slot[][] = [], wings: Slot[] = [];
  counts.forEach((total, type) => {
    const def = UNITS[type], squads: Slot[] = [];
    for (let left = total; left > 0; left -= def.squadSize) squads.push({ type, count: Math.min(left, def.squadSize) });
    if (def.post === 'wing') wings.push(...squads);
    else (def.post === 'back' ? back : front).push(squads);
  });
  const arrange = (groups: Slot[][]): Slot[] => {
    if (layout === 'blocks') return groups.flat();
    const all = groups.flatMap((g) => g.map((s, k) => ({ s, at: (k + 0.5) / g.length })));
    let state = shuffle * 7919 + team * 104729;
    const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
    return all.map((e) => ({ s: e.s, at: layout === 'mixed' ? e.at : next() })).sort((p, q) => p.at - q.at).map((e) => e.s);
  };
  const order = arrange(front);
  // Riders go to both ends of the front rank; if there is no front, they are the front.
  if (order.length === 0) order.push(...wings);
  else wings.forEach((w, k) => (k % 2 ? order.unshift(w) : order.push(w)));

  const out: SpawnUnit[] = [];
  const side = team === 0 ? -1 : 1;
  const place = (squads: Slot[], firstRow: number): number => {
    squads.forEach((sq, k) => {
      const row = Math.floor(k / columns);
      const inRow = Math.min(columns, squads.length - row * columns);
      out.push(...spawnSquad({
        type: sq.type, team,
        x: ((k % columns) - (inRow - 1) / 2) * HEX,
        y: side * (FRONT + (firstRow + row) * HEX * 0.8),
      }, sq.count));
    });
    return firstRow + Math.ceil(squads.length / columns);
  };
  place(arrange(back), place(order, 0));
  return out;
}

interface Slot { type: number; count: number }
