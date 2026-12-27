import { ROSTER } from '../src/data/units.ts';

/**
 * What counts as a reasonable mix of five different units, decided before any results:
 * at least two that can hold a line, and at least two real answers to fliers.
 * (Priests, necromancers and witches can hit fliers but hardly hurt them.)
 */
const HOLDS = ['soldier', 'troll', 'rider', 'berserker', 'strider', 'titan'];
const ANSWERS_AIR = ['archer', 'wizard', 'strider', 'dragon', 'imp', 'gargoyle'];
const some = (mix: number[], list: string[]) => mix.filter((t) => list.includes(ROSTER[t].id)).length;
export const isReasonable = (mix: number[]) => some(mix, HOLDS) >= 2 && some(mix, ANSWERS_AIR) >= 2;

export function reasonableMixes(): number[][] {
  const out: number[][] = [], n = ROSTER.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
    if (isReasonable([a, b, c, d, e])) out.push([a, b, c, d, e]);
  }
  return out;
}
