// Plays whole matches without graphics: node tools/matches.ts [matches=12] [thinking ideas for red=1]
// Blue always plays its first idea. With 1 idea for red, both play equally carelessly.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { chooseSquads, sketch } from '../src/ai/opponent.ts';
import { ROSTER } from '../src/data/units.ts';
import { Match, muster, SQUAD_COST } from '../src/match/match.ts';
import { Sim } from '../src/sim/sim.ts';

function play(seed: number, smart: boolean) {
  let state = seed * 7919 + 1;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const m = new Match(), seconds: number[] = [];
  let troops = 0;
  while (!m.over) {
    // Both plan before either buys, as in the real game.
    const plans = [0, 1].map((team) => {
      const count = Math.floor(m.gold[team] / SQUAD_COST), known = m.squads.map((s) => ({ ...s }));
      return team === 1 && smart
        ? chooseSquads(1, known, count, 'normal', random)
        : sketch(count, known.filter((s) => s.team === team), random);
    });
    plans.forEach((plan, team) => plan.forEach((s) => m.buy(team, s.type, s.col, s.row)));
    const sim = new Sim(muster(m.squads), seed * 100 + m.round);
    troops = sim.n / 2;
    while (sim.winner === null) sim.step();
    seconds.push(sim.seconds);
    m.finishRound(sim.winner, sim.winner < 0 ? 0 : sim.survivingValue(sim.winner));
  }
  const red = m.squads.filter((s) => s.team === 1);
  return { rounds: m.history.length, red: m.health[1] > 0, seconds, troops, types: ROSTER.map((_, t) => red.filter((s) => s.type === t).length / red.length) };
}

if (!isMainThread) {
  parentPort!.on('message', ([seed, smart]: [number, boolean]) => parentPort!.postMessage(play(seed, smart)));
} else {
  const total = Number(process.argv[2] ?? 12), smart = Number(process.argv[3] ?? 1) > 1;
  const all: ReturnType<typeof play>[] = [];
  let next = 1;
  await Promise.all(Array.from({ length: Math.min(total, 12, availableParallelism() - 4) }, async () => {
    const w = new Worker(new URL(import.meta.url));
    while (next <= total) {
      const seed = next++;
      all.push(await new Promise((res, rej) => { w.removeAllListeners(); w.once('message', res); w.once('error', rej); w.postMessage([seed, smart]); }));
    }
    await w.terminate();
  }));
  const avg = (f: (r: (typeof all)[0]) => number) => all.reduce((p, r) => p + f(r), 0) / all.length;
  const rounds = all.map((r) => r.rounds).sort((a, b) => a - b);
  console.log(`${all.length} matches: ${avg((r) => r.rounds).toFixed(1)} rounds (${rounds[0]}-${rounds.at(-1)}), red wins ${(avg((r) => +r.red) * 100).toFixed(0)}%`);
  console.log(`battle ${avg((r) => r.seconds.reduce((p, c) => p + c, 0) / r.seconds.length).toFixed(0)}s on average, longest ${Math.max(...all.flatMap((r) => r.seconds)).toFixed(0)}s; ${avg((r) => r.troops).toFixed(0)} troops per side in the last round`);
  console.log('red bought: ' + ROSTER.map((u, t) => `${u.name} ${(avg((r) => r.types[t]) * 100).toFixed(0)}%`).join(', '));
}
