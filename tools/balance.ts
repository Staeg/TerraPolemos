// Balance report. node tools/balance.ts [seeds per setup=10] [rule numbers...]
// Set SEED_OFFSET to use battles that tuning never saw.
// Each rule is fought at several army sizes, in five placements, with sides swapped.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { ARCHER as A, RIDER as R, SOLDIER as S, TROLL as T, UNITS, WIZARD as W } from '../src/data/units.ts';
import { lineUp, type Layout, type SpawnUnit } from '../src/sim/scenario.ts';
import { Sim } from '../src/sim/sim.ts';

export interface Rule { name: string; win: number[]; lose: number[]; scales: number[]; required: boolean }
const one = (t: number) => [0, 1, 2, 3, 4].map((k) => (k === t ? 1 : 0));
const mix = (...ts: number[]) => [0, 1, 2, 3, 4].map((k) => ts.filter((t) => t === k).length);
const solo = (a: number, b: number, required = true): Rule =>
  ({ name: `${UNITS[a].name} > ${UNITS[b].name}`, win: one(a), lose: one(b), scales: [1, 2, 4], required });
export const RULES: Rule[] = [
  { name: 'Soldier+Wizard > Soldier+Archer', win: mix(S, W), lose: mix(S, A), scales: [1, 2, 4], required: true },
  { name: 'Troll+Archer > Troll+Wizard', win: mix(T, A), lose: mix(T, W), scales: [1, 2, 4], required: true },
  solo(T, S), solo(T, A), solo(T, W), solo(T, R),
  solo(S, A), solo(S, W),
  ...[S, T, A, W, R].map((t) => ({
    name: `One of each > 5 ${UNITS[t].name}`, win: mix(S, T, A, W, R), lose: one(t).map((v) => v * 5), scales: [1, 2], required: true,
  })),
  solo(R, A, false), solo(R, W, false), solo(S, R, false),
];
// Real boards are rarely head-on: 'offset' moves the armies apart sideways, 'deep' puts archers and wizards in the board's third row,
// where players and the AI usually place them.
const THIRD_ROW = 27.9;
const LAYOUTS: { order: Layout; aside: number; deep: boolean }[] = [
  { order: 'mixed', aside: 0, deep: false }, { order: 'blocks', aside: 0, deep: false }, { order: 'scattered', aside: 0, deep: false },
  { order: 'mixed', aside: 12, deep: false }, { order: 'mixed', aside: 0, deep: true },
];
interface Job { rule: number; scale: number; layout: number; seed: number; swap: boolean }
export interface Outcome extends Job { won: number; seconds: number; left: number }

function fight(job: Job): Outcome {
  const r = RULES[job.rule];
  const units = (squads: number[]) => squads.map((n, t) => n * job.scale * UNITS[t].squadSize);
  const side = job.swap ? 1 : 0;
  const layout = LAYOUTS[job.layout];
  // Half the distance each way, in opposite directions.
  const army = (team: number, squads: number[], shuffle: number) => {
    const away = team === 0 ? -1 : 1, ranged = (u: SpawnUnit) => UNITS[u.type].projectile > 0;
    const line = lineUp(team, units(squads), layout.order, shuffle);
    const depths = line.filter(ranged).map((u) => Math.abs(u.y));
    // Moves the middle of the ranged troops to the third row.
    const back = layout.deep && depths.length ? Math.max(0, THIRD_ROW - (Math.min(...depths) + Math.max(...depths)) / 2) : 0;
    return line.map((u) => ({ ...u, x: u.x + (away * layout.aside) / 2, y: u.y + (ranged(u) ? away * back : 0) }));
  };
  const sim = new Sim([
    ...army(side, r.win, job.seed), ...army(1 - side, r.lose, job.seed + 50),
  ].sort((p, q) => p.team - q.team), job.seed * 31 + job.scale + job.layout * 1000003);
  while (sim.winner === null) sim.step();
  const total = r.win.reduce((p, c) => p + c, 0) * job.scale;
  // Positive: share of the intended winner's army left. Negative: the other side's.
  const left = (sim.survivingValue(side) - sim.survivingValue(1 - side)) / total;
  return { ...job, won: sim.winner === side ? 1 : sim.winner === -1 ? 0.5 : 0, seconds: sim.seconds, left };
}

if (!isMainThread) {
  // Stat overrides let the tuner try values without editing files.
  parentPort!.on('message', (m: { jobs: Job[]; stats?: Record<string, number>[] }) => {
    m.stats?.forEach((s, t) => Object.assign(UNITS[t], s));
    parentPort!.postMessage(m.jobs.map(fight));
  });
}

export function makePool() {
  const workers = Array.from({ length: Math.max(1, Math.min(12, availableParallelism() - 4)) }, () => new Worker(new URL(import.meta.url)));
  return {
    async run(jobs: Job[], stats?: Record<string, number>[]): Promise<Outcome[]> {
      const queue = jobs.slice(), out: Outcome[] = [];
      await Promise.all(workers.map(async (w) => {
        while (queue.length) {
          const batch = queue.splice(0, 4);
          out.push(...await new Promise<Outcome[]>((res, rej) => {
            w.removeAllListeners(); w.once('message', res); w.once('error', rej); w.postMessage({ jobs: batch, stats });
          }));
        }
      }));
      return out;
    },
    close: () => Promise.all(workers.map((w) => w.terminate())),
  };
}

export function jobsFor(rules: number[], seeds: number, offset = 0): Job[] {
  const jobs: Job[] = [];
  for (const rule of rules) for (const scale of RULES[rule].scales) for (let layout = 0; layout < LAYOUTS.length; layout++) {
    for (let seed = 1; seed <= seeds; seed++) jobs.push({ rule, scale, layout, seed: seed + offset, swap: seed % 2 === 0 });
  }
  return jobs;
}

export function summarise(rule: number, all: Outcome[]) {
  const o = all.filter((x) => x.rule === rule);
  const rate = (f: (x: Outcome) => boolean) => { const s = o.filter(f); return s.reduce((p, c) => p + c.won, 0) / s.length; };
  const avg = (f: (x: Outcome) => number) => o.reduce((p, c) => p + f(c), 0) / o.length;
  const scales = RULES[rule].scales.map((s) => rate((x) => x.scale === s));
  const layouts = LAYOUTS.map((_, l) => rate((x) => x.layout === l));
  const overall = rate(() => true);
  const pass = overall >= 0.75 && Math.min(...scales, ...layouts) >= 0.6;
  return { overall, scales, layouts, pass, seconds: avg((x) => x.seconds), left: avg((x) => x.left), battles: o.length };
}

if (isMainThread && process.argv[1]?.replaceAll('\\', '/').endsWith('tools/balance.ts')) {
  const [seeds = 10, ...only] = process.argv.slice(2).map(Number);
  const rules = only.length ? only.map((n) => n - 1) : RULES.map((_, k) => k);
  const pool = makePool();
  const t0 = performance.now();
  const all = await pool.run(jobsFor(rules, seeds, Number(process.env.SEED_OFFSET ?? 0)));
  await pool.close();
  const pct = (v: number) => `${Math.round(v * 100)}%`.padStart(4);
  for (const k of rules) {
    const s = summarise(k, all);
    console.log(`${s.pass ? 'PASS' : 'FAIL'} ${String(k + 1).padStart(2)} ${(RULES[k].name + (RULES[k].required ? '' : ' *')).padEnd(34)}${pct(s.overall)}` +
      `  by size ${s.scales.map(pct).join(' ')}  by placement ${s.layouts.map(pct).join(' ')}  margin ${pct(s.left)}  ${s.seconds.toFixed(0)}s`);
  }
  if (rules.some((k) => RULES[k].required && !summarise(k, all).pass)) process.exitCode = 1;
  console.log(`${all.length} battles in ${((performance.now() - t0) / 1000).toFixed(0)}s. * = proposed, not required`);
}
