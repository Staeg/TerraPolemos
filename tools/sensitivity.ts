// Measures how much each stat matters: every battle gets slightly different stats, then a fit separates their effects.
// node tools/sensitivity.ts [battles per unit=700] [spread=0.15]
// Prints the change in margin of 5 of a kind against reasonable mixes for +10% of each stat. SEED=n uses other battles.
import { ROSTER, UNITS } from '../src/data/units.ts';
import { dice, form, FORMATIONS, openArena, statOf, type Fight } from './arena.ts';
import { reasonableMixes } from './mixes.ts';

const each = Number(process.argv[2] ?? 700), spread = Number(process.argv[3] ?? 0.15), SEED = Number(process.env.SEED ?? 1);
const paths: string[] = [];
for (const u of UNITS) {
  paths.push(`${u.id}.health`, `${u.id}.damage`);
  if (!['soldier', 'troll', 'archer', 'wizard', 'skeleton'].includes(u.id)) paths.push(`${u.id}.speed`);
  if (u.projectile > 0) paths.push(`${u.id}.reach`);
}
paths.push('necromancer.abilities.0.every', 'priest.abilities.0.do.amount', 'priest.abilities.0.do.range', 'priest.attackEvery', 'necromancer.abilities.0.do.range', 'strider.caution', 'berserker.abilities.0.do.max', 'berserker.abilities.0.do.amount', 'strider.sidearm.damage',
  'gargoyle.abilities.0.do.damage', 'gargoyle.abilities.0.do.stun', 'gargoyle.abilities.0.do.grounded', 'gargoyle.abilities.0.every',
  'dragon.blast', 'witch.attackEvery', 'witch.abilities.0.do.seconds', 'titan.abilities.0.do.range');
const r = dice(SEED + 31), mixes = reasonableMixes();
const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * (() => { let s = 0; for (let k = 0; k < 3; k++) s += r() * 2 - 1; return s; })();
// Only those that can win at all are worth measuring.
const tested = ROSTER.map((_, t) => t).filter((t) => !['necromancer', 'priest', 'witch', 'titan', 'wizard'].includes(ROSTER[t].id));
const fights: Fight[] = [], logs: number[][] = [];
for (const u of tested) for (let k = 0; k < each; k++) {
  const x = paths.map(() => Math.max(-0.5, Math.min(0.5, gauss() * spread * 0.6)));
  const pick = () => FORMATIONS[Math.floor(r() * FORMATIONS.length)];
  logs.push(x);
  fights.push({
    a: form(Array(5).fill(u), pick()), b: form(mixes[Math.floor(r() * mixes.length)], pick()), seed: SEED * 500009 + fights.length,
    patch: Object.fromEntries(paths.map((p, i) => [p, Math.exp(x[i])])),
  });
}
const arena = openArena(), t0 = performance.now();
const res = await arena.run(fights);
await arena.close();

/** Least squares with a little damping. */
function fit(X: number[][], y: number[]): number[] {
  const n = X[0].length, A = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) =>
    j === n ? X.reduce((p, row, k) => p + row[i] * y[k], 0) : X.reduce((p, row) => p + row[i] * row[j], 0) + (i === j ? 2 * spread * spread : 0)));
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (k !== i) {
    const f = A[k][i] / A[i][i];
    for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j];
  }
  return A.map((row, i) => row[n] / row[i]);
}
const table = tested.map((u, k) => {
  const part = res.slice(k * each, (k + 1) * each), mean = part.reduce((p, c) => p + c.margin, 0) / each;
  return { u, mean, win: part.reduce((p, c) => p + c.win, 0) / each, slope: fit(logs.slice(k * each, (k + 1) * each), part.map((x) => x.margin - mean)) };
});
// What a stat does for mixes: its effect on every opponent except its own unit, taken together.
const pooled = paths.map((p, i) => {
  const others = table.filter((c) => !p.startsWith(`${ROSTER[c.u].id}.`));
  return others.reduce((sum, c) => sum + c.slope[i], 0) / others.length;
});
console.log('stat'.padEnd(34) + 'now'.padStart(7) + tested.map((t) => ROSTER[t].id.slice(0, 5).padStart(6)).join('') + '  others');
console.log('wins %'.padEnd(41) + table.map((c) => (c.win * 100).toFixed(0).padStart(6)).join(''));
paths.forEach((p, i) => {
  const row = table.map((c) => c.slope[i] * 10);
  console.log(p.padEnd(34) + String(statOf(p)).padStart(7) + row.map((v) => v.toFixed(0).padStart(6)).join('') + (pooled[i] * 10).toFixed(1).padStart(7));
});
console.log(`${fights.length} battles in ${((performance.now() - t0) / 1000).toFixed(0)}s; noise is about ±${(10 * 0.5 / (spread * 0.6 * Math.sqrt(each))).toFixed(0)} per cell`);
