// Fights battles between armies placed on the real board, spread over worker threads.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import type { Placement } from '../src/ai/opponent.ts';
import { UNITS } from '../src/data/units.ts';
import { COLS, ROWS } from '../src/match/board.ts';
import { muster } from '../src/match/match.ts';
import { Sim } from '../src/sim/sim.ts';

/** `patch` changes stats for this battle only: paths like 'priest.abilities.0.do.amount' to factors. */
export interface Fight { a: Placement[]; b: Placement[]; seed: number; patch?: Record<string, number> }
/** win: 1 if a won, 0.5 for a draw. margin: a's surviving squads minus b's, as a share of the larger army. */
export interface Result { win: number; margin: number; seconds: number }

type Node = Record<string, unknown>;
/** The object holding the last part of a path, and that part's name. */
function locate(path: string): [Node, string] {
  const [id, ...keys] = path.split('.'), last = keys.pop()!;
  return [keys.reduce((o, k) => o[k] as Node, UNITS.find((u) => u.id === id) as unknown as Node), last];
}
export const statOf = (path: string): number => { const [o, k] = locate(path); return o[k] as number; };

function fight(f: Fight): Result {
  const undo = Object.entries(f.patch ?? {}).map(([path, factor]) => {
    const [o, k] = locate(path), old = o[k] as number;
    o[k] = old * factor;
    return () => { o[k] = old; };
  });
  try { return play(f); } finally { undo.forEach((u) => u()); }
}

function play({ a, b, seed }: Fight): Result {
  // Sides alternate with the seed, so no advantage of either end of the board can slip in.
  const side = seed & 1;
  const sim = new Sim(muster([...a.map((s) => ({ ...s, team: side })), ...b.map((s) => ({ ...s, team: 1 - side }))]), seed * 7919 + 13);
  while (sim.winner === null) sim.step();
  return {
    win: sim.winner === side ? 1 : sim.winner === -1 ? 0.5 : 0, seconds: sim.seconds,
    margin: (sim.survivingValue(side) - sim.survivingValue(1 - side)) / Math.max(a.length, b.length),
  };
}

if (!isMainThread) parentPort!.on('message', (jobs: Fight[]) => parentPort!.postMessage(jobs.map(fight)));

export function openArena() {
  const workers = Array.from({ length: Math.max(1, Math.min(12, availableParallelism() - 4)) }, () => new Worker(new URL(import.meta.url)));
  return {
    /** Results in the order of the fights. */
    async run(fights: Fight[]): Promise<Result[]> {
      const out = new Array<Result>(fights.length);
      let next = 0;
      await Promise.all(workers.map(async (w) => {
        while (next < fights.length) {
          const from = next;
          next = Math.min(fights.length, next + 3);
          const batch = fights.slice(from, next);
          const results = await new Promise<Result[]>((res, rej) => {
            w.removeAllListeners(); w.once('message', res); w.once('error', rej); w.postMessage(batch);
          });
          results.forEach((r, k) => { out[from + k] = r; });
        }
      }));
      return out;
    },
    close: () => Promise.all(workers.map((w) => w.terminate())),
  };
}

/** Repeatable random numbers, so that a report can be reproduced. */
export function dice(seed: number): () => number {
  let s = (Math.abs(seed * 7919 + 1) % 2147483646) + 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

export type Formation = 'line' | 'tight' | 'wide' | 'aside' | 'deep' | 'split';
export const FORMATIONS: Formation[] = ['line', 'tight', 'wide', 'aside', 'deep', 'split'];

/** Puts a squad on the free hex nearest to a wish. */
export function put(army: Placement[], type: number, col: number, row: number): Placement {
  let best: Placement | null = null, bestD = Infinity;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (army.some((s) => s.col === c && s.row === r)) continue;
    const d = Math.abs(c - col) + Math.abs(r - row) * 1.5;
    if (d < bestD) { bestD = d; best = { type, col: c, row: r }; }
  }
  return best!;
}

/** Places squads the way a sensible player might. An army with only one kind of post simply forms its front. */
export function form(types: number[], how: Formation): Placement[] {
  const post = (p: string) => types.filter((t) => UNITS[t].post === p);
  let front = post('front'), wings = post('wing'), back = post('back');
  if (front.length === 0) { if (wings.length) { front = wings; wings = []; } else { front = back; back = []; } }
  const step = how === 'wide' ? 2 : 1;
  const middle = (COLS - 1) / 2 + (how === 'aside' ? 3 : 0);
  const row = how === 'deep' ? 2 : 0;
  const army: Placement[] = [];
  const spread = (squads: number[], r: number) => squads.forEach((t, k) => {
    let col = middle + (k - (squads.length - 1) / 2) * step;
    if (how === 'split') col += k < squads.length / 2 ? -2.5 : 2.5;
    army.push(put(army, t, Math.round(col - 0.01), r));
  });
  spread(front, row);
  wings.forEach((t, k) => army.push(put(army, t, Math.round(middle + (k % 2 ? 1 : -1) * ((front.length / 2) * step + (how === 'tight' ? 0.5 : 1.5))), row)));
  spread(back, how === 'tight' ? 1 : row + 2);
  return army;
}

/** A placement a thoughtful player might try: fighters in any order in the first rows, shooters behind them, wings anywhere at the sides. */
export function arrange(types: number[], r: () => number): Placement[] {
  const order = types.map((t) => [r(), t]).sort((p, q) => p[0] - q[0]).map((e) => e[1]);
  const middle = (COLS - 1) / 2 + Math.floor(r() * 5) - 2, step = 0.8 + r() * 1.2, deepest = Math.floor(r() * 3);
  const army: Placement[] = [];
  for (const post of ['front', 'wing', 'back']) {
    const squads = order.filter((t) => UNITS[t].post === post);
    squads.forEach((t, k) => {
      const side = k % 2 === (r() < 0.5 ? 0 : 1) ? 1 : -1;
      const col = post === 'wing' ? middle + side * (1 + r() * 4) : middle + (k - (squads.length - 1) / 2) * step;
      const row = post === 'back' ? 1 + Math.floor(r() * 4) : post === 'wing' ? Math.floor(r() * 3) : k === 0 ? 0 : Math.floor(r() * (deepest + 1));
      army.push(put(army, t, Math.max(0, Math.min(COLS - 1, Math.round(col))), Math.min(ROWS - 1, row)));
    });
  }
  return army;
}
