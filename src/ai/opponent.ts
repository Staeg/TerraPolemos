import { ROSTER } from '../data/units.ts';
import { COLS, ROWS } from '../match/board.ts';
import { muster } from '../match/match.ts';
import { Sim } from '../sim/sim.ts';

export type Difficulty = 'easy' | 'normal' | 'hard';
export interface Placement { type: number; col: number; row: number }
export interface Known extends Placement { team: number }

/** How many ideas the AI may try, how long it may think, and how often it settles for a random idea. */
const SKILL: Record<Difficulty, { ideas: number; ms: number; careless: number }> = {
  easy: { ideas: 2, ms: 1000, careless: 0.5 },
  normal: { ideas: 10, ms: 6000, careless: 0 },
  hard: { ideas: 40, ms: 14000, careless: 0 },
};
/** Practice battles stop here; the side with more left is judged ahead. */
const PRACTICE_SECONDS = 30;

/** Sensible placements for `count` new squads: fighters forward, shooters and casters behind, fast troops out wide. */
export function sketch(count: number, mine: Placement[], random: () => number): Placement[] {
  const taken = new Set(mine.map((s) => s.col + s.row * COLS));
  // Each idea leans towards a couple of troop types, so ideas differ from each other.
  const lean = ROSTER.map(() => random() ** 2 + 0.05);
  const total = lean.reduce((p, c) => p + c, 0);
  const centre = 3 + random() * (COLS - 7);
  const out: Placement[] = [];
  for (let k = 0; k < count && taken.size < COLS * ROWS; k++) {
    let roll = random() * total, type = 0;
    while (type < ROSTER.length - 1 && (roll -= lean[type]) > 0) type++;
    const def = ROSTER[type];
    const wantRow = def.post === 'back' ? 2 + random() * 1.5 : random() * 1.4;
    const wantCol = def.post === 'wing' ? (random() < 0.5 ? 0 : COLS - 1) : centre + (random() - 0.5) * 7;
    let best = -1, bestD = Infinity;
    for (let c = 0; c < COLS * ROWS; c++) {
      if (taken.has(c)) continue;
      const d = Math.abs((c % COLS) - wantCol) + Math.abs(Math.floor(c / COLS) - wantRow) * 2;
      if (d < bestD) { bestD = d; best = c; }
    }
    taken.add(best);
    out.push({ type, col: best % COLS, row: Math.floor(best / COLS) });
  }
  return out;
}

/** Result of a practice battle for `team`, from -1 (wiped out) to 1 (flawless). */
export function practise(squads: Known[], team: number, seed: number): number {
  const sim = new Sim(muster(squads), seed);
  while (sim.winner === null && sim.seconds < PRACTICE_SECONDS) sim.step();
  const mine = sim.survivingValue(team), theirs = sim.survivingValue(1 - team);
  const start = Math.max(1, squads.length / 2);
  return Math.max(-1, Math.min(1, (mine - theirs) / start));
}

/**
 * Chooses squads for this round. `known` holds only what the AI is allowed to see.
 * It imagines what the player might add, tries ideas in practice battles and keeps the best.
 */
export function chooseSquads(
  team: number, known: Known[], count: number, difficulty: Difficulty,
  random: () => number = Math.random, now: () => number = () => performance.now(),
): Placement[] {
  const skill = SKILL[difficulty];
  const mine = known.filter((s) => s.team === team), theirs = known.filter((s) => s.team !== team);
  const ideas = Array.from({ length: skill.ideas }, () => sketch(count, mine, random));
  if (random() < skill.careless) return ideas[0];
  const guesses = [0, 1, 2].map(() => sketch(count, theirs, random).map((s) => ({ ...s, team: 1 - team })));
  const start = now();
  const late = (share: number) => now() - start > skill.ms * share;
  const rehearse = (idea: Placement[], guess: number) =>
    practise([...known, ...guesses[guess], ...idea.map((s) => ({ ...s, team }))], team, 1 + guess);

  // Screen as many ideas as time allows with one battle each, then rehearse the front-runners against the other guesses.
  const scored: { idea: Placement[]; sum: number; battles: number }[] = [];
  for (const idea of ideas) {
    scored.push({ idea, sum: rehearse(idea, 0), battles: 1 });
    if (late(0.65)) break;
  }
  scored.sort((p, q) => q.sum - p.sum);
  const finalists = scored.slice(0, 3);
  for (const guess of [1, 2]) for (const f of finalists) {
    if (late(1)) break;
    f.sum += rehearse(f.idea, guess);
    f.battles++;
  }
  finalists.sort((p, q) => q.sum / q.battles - p.sum / p.battles);
  return finalists[0].idea;
}
