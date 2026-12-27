// Searches for troop stats that satisfy the balance rules, staying close to the current ones.
// node tools/tune.ts [seconds=50] [output=tuned.json] [start file]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { UNITS } from '../src/data/units.ts';
import { jobsFor, makePool, RULES, summarise, type Outcome } from './balance.ts';

type Stats = Record<string, number>[];
// Allowed ranges keep every troop recognisable.
const RANGES: Record<string, [number, number]>[] = [
  { health: [80, 160], damage: [7, 18], speed: [3.2, 4.2] },
  { health: [400, 1600], damage: [30, 120], speed: [2.6, 3.6] },
  { health: [35, 80], damage: [8, 30], reach: [14, 28], speed: [1.8, 3.8] },
  { health: [35, 80], damage: [12, 50], reach: [15, 24], blast: [1.8, 3.2], speed: [2.6, 3.4] },
  { health: [70, 220], damage: [10, 30], speed: [6, 8.5] },
];
const seconds = Number(process.argv[2] ?? 50), file = process.argv[3] ?? 'tuned.json', from = process.argv[4];
const base: Stats = RANGES.map((r, t) => Object.fromEntries(Object.keys(r).map((k) => [k, (UNITS[t] as unknown as Record<string, number>)[k]])));
let best: Stats = from && existsSync(from) ? JSON.parse(readFileSync(from, 'utf8')) : structuredClone(base);
const pool = makePool();
const rules = RULES.map((_, k) => k);

function loss(all: Outcome[], stats: Stats): number {
  let sum = 0;
  for (const k of rules) {
    const cells = new Map<string, number[]>();
    for (const o of all) if (o.rule === k) {
      const key = `${o.scale}/${o.layout}`;
      cells.set(key, [...(cells.get(key) ?? []), o.left]);
    }
    let rule = 0;
    // Want a clear but not crushing margin in every setup, measured softly so the search has a slope to follow.
    for (const v of cells.values()) {
      const short = Math.max(0, 0.25 - v.reduce((p, c) => p + c, 0) / v.length);
      rule += short + 3 * short * short;
    }
    sum += (rule / cells.size) * (RULES[k].required ? 1 : 0.6);
  }
  stats.forEach((s, t) => Object.keys(s).forEach((k) => { sum += 0.02 * Math.log(s[k] / base[t][k]) ** 2; }));
  return sum;
}
let round = 0;
const evaluate = async (s: Stats, n: number, offset: number) => loss(await pool.run(jobsFor(rules, n, offset), s), s);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const t0 = performance.now();
let score = await evaluate(best, 2, 0), step = 0.18;
console.log(`start ${score.toFixed(3)}`);
while (performance.now() - t0 < seconds * 1000) {
  round++;
  const trial = structuredClone(best);
  trial.forEach((s, t) => Object.keys(s).forEach((k) => {
    if (Math.random() > 0.35) return;
    const [lo, hi] = RANGES[t][k];
    s[k] = Math.min(hi, Math.max(lo, s[k] * Math.exp(gauss() * step)));
  }));
  // Quick look with one battle per setup; confirm promising ones against the current best on fresh seeds.
  if (await evaluate(trial, 1, 0) > score * 1.1) { step = Math.max(0.05, step * 0.99); continue; }
  const offset = round * 10;
  const [mine, theirs] = [await evaluate(trial, 2, offset), await evaluate(best, 2, offset)];
  if (mine < theirs) {
    best = trial; score = mine; step = Math.min(0.25, step * 1.1);
    console.log(`${((performance.now() - t0) / 1000).toFixed(0)}s round ${round}: ${score.toFixed(3)}`);
    writeFileSync(file, JSON.stringify(best, null, 1));
  }
}
const all = await pool.run(jobsFor(rules, 6, 5000), best);
await pool.close();
for (const k of rules) {
  const s = summarise(k, all);
  console.log(`${s.pass ? 'PASS' : 'FAIL'} ${RULES[k].name.padEnd(32)} ${(s.overall * 100).toFixed(0)}% margin ${(s.left * 100).toFixed(0)}% ${s.seconds.toFixed(0)}s`);
}
console.log(best.map((s, t) => `${UNITS[t].id} ` + Object.entries(s).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')).join('\n'));
