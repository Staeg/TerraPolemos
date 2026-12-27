import { SHOT_STRIDE, STRIDE, type Frame, type ToWorker } from './protocol.ts';
import { Sim, TICKS_PER_SECOND } from './sim.ts';

let sim: Sim | null = null;
let battle = 0;
let speed = 1;
let skipping = false;
let selected = -1;
let owed = 0;
let last = performance.now();
let tickMs = 0;

function run(ticks: number, budgetMs = Infinity): void {
  if (!sim) return;
  const start = performance.now();
  for (let k = 0; k < ticks && sim.winner === null && performance.now() - start < budgetMs; k++) {
    const t0 = performance.now();
    sim.step();
    tickMs = tickMs * 0.95 + (performance.now() - t0) * 0.05;
  }
  send();
}

function send(): void {
  if (!sim) return;
  const units = new Float32Array(sim.n * STRIDE);
  for (let i = 0, k = 0; i < sim.n; i++, k += STRIDE) {
    const def = sim.defs[sim.type[i]];
    units[k] = sim.x[i];
    units[k + 1] = sim.y[i];
    units[k + 2] = sim.faceX[i];
    units[k + 3] = sim.faceY[i];
    units[k + 4] = sim.alive[i] ? sim.hp[i] / def.health : 0;
    units[k + 5] = sim.reason[i];
    units[k + 6] = sim.rooted[i] > 0 ? 1 - sim.rooted[i] / ((def.windup + def.recovery) * TICKS_PER_SECOND + 1) : 0;
  }
  const shots = new Float32Array(sim.shots.length * SHOT_STRIDE);
  sim.shots.forEach((s, k) => shots.set([s.x0, s.y0, s.x1, s.y1, s.start, s.end, s.type], k * SHOT_STRIDE));
  const frame: Frame = {
    battle, tick: sim.tick, units, shots,
    living: [sim.living[0], sim.living[1]],
    value: [sim.survivingValue(0), sim.survivingValue(1)],
    winner: sim.winner,
    inspection: selected >= 0 && selected < sim.n ? sim.inspect(selected) : null, tickMs,
  };
  (self as unknown as { postMessage(m: Frame, t: Transferable[]): void }).postMessage(frame, [units.buffer, shots.buffer]);
}

setInterval(() => {
  const now = performance.now();
  owed += ((now - last) / 1000) * TICKS_PER_SECOND * speed;
  last = now;
  if (!sim || sim.winner !== null) { owed = 0; return; }
  if (skipping) { run(Infinity, 60); return; }
  // Never try to catch up more than a few ticks: slow machines get slow motion, not a freeze.
  const ticks = Math.min(Math.floor(owed), 8);
  owed = Math.min(owed - ticks, 1);
  if (ticks > 0) run(ticks);
}, 10);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.kind === 'start') {
    sim = new Sim(m.units, m.seed, m.tuning);
    battle = m.battle;
    selected = -1;
    skipping = false;
    owed = 0;
    send();
  } else if (m.kind === 'speed') { speed = m.value; skipping = false; }
  else if (m.kind === 'skip') skipping = true;
  else if (m.kind === 'step') run(1);
  else if (m.kind === 'tuning') { if (sim) sim.tuning = m.value; }
  else { selected = m.id; send(); }
};
