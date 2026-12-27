// Time per tick of a packed 1,000 v 1,000 battle: node tools/bench.ts [counts per side...]
import { lineUp } from '../src/sim/scenario.ts';
import { Sim } from '../src/sim/sim.ts';
const counts = process.argv.slice(2).map(Number);
const army = counts.length ? counts : [1000];
const sim = new Sim([...lineUp(0, army), ...lineUp(1, army)], 1);
const times: number[] = [];
let sum = 0, block = 0;
while (sim.winner === null && sim.seconds < 40) {
  const t = performance.now();
  sim.step();
  const d = performance.now() - t;
  times.push(d); sum += d; block += d;
  if (sim.tick % 100 === 0) { console.log(`${sim.seconds}s ${sim.living.join(' v ')}: ${(block / 100).toFixed(1)}ms`); block = 0; }
}
times.sort((a, b) => a - b);
console.log(`mean ${(sum / times.length).toFixed(1)}ms, 95% under ${times[Math.floor(times.length * 0.95)].toFixed(1)}ms, worst ${times.at(-1)!.toFixed(1)}ms`);
