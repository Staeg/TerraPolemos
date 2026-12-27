// Checks the design rules for the whole roster on the real board.
//   node tools/roster.ts matrix [battles=4]              every unit against every other, 3 squads each
//   node tools/roster.ts mono [battles per combo=1] [share of combos=0.05] [unit ids...]
//                                                        no 5 of a kind may beat a reasonable mix of 5 different units
//   node tools/roster.ts compare [mixes per unit=45] name:stat=factor,stat=factor ...
//                                                        the same mono battles under several sets of stats, for tuning
//   node tools/roster.ts niche [drafts per unit=200] [unit ids...]
//                                                        every unit must be the best thing to add in some situation
//                                                        SAVE=file keeps the situations found; PROOF=file replays them against every rival, EACH=24 times
// SEED=n uses other battles and situations. PATCH=archer.reach=0.9,titan.health=1.1 tries other stats without editing files.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Placement } from '../src/ai/opponent.ts';
import { ROSTER, UNITS } from '../src/data/units.ts';
import { arrange, dice, form, FORMATIONS, openArena, put, type Fight, type Formation } from './arena.ts';
import { reasonableMixes } from './mixes.ts';

const [mode = 'matrix', ...args] = process.argv.slice(2);
const SEED = Number(process.env.SEED ?? 1);
const ids = ROSTER.map((u) => u.id);
const all = ROSTER.map((_, t) => t);
const name = (types: number[]) => types.map((t) => ids[t]).join('+');
const numbers = args.filter((a) => !Number.isNaN(Number(a))).map(Number);
const only = args.filter((a) => ids.includes(a)).map((a) => ids.indexOf(a));
const units = only.length ? only : all;
const pct = (v: number) => `${Math.round(v * 100)}%`.padStart(5);
const mean = (v: number[]) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);
const arena = openArena();
const t0 = performance.now();
let battles = 0;
const patch = process.env.PATCH ? Object.fromEntries(process.env.PATCH.split(',').map((p) => { const [k, v] = p.split('='); return [k, Number(v)]; })) : undefined;
const run = (f: Fight[]) => { battles += f.length; return arena.run(patch ? f.map((x) => ({ ...x, patch })) : f); };

async function matrix(): Promise<void> {
  const each = numbers[0] ?? 4, fights: Fight[] = [];
  for (const a of all) for (const b of all) if (a < b) for (let k = 0; k < each; k++) {
    const r = dice(SEED * 1000 + k), pick = () => FORMATIONS[Math.floor(r() * FORMATIONS.length)];
    fights.push({ a: form([a, a, a], pick()), b: form([b, b, b], pick()), seed: SEED * 1000 + k });
  }
  const res = await run(fights), table = all.map(() => all.map(() => 0));
  let at = 0;
  for (const a of all) for (const b of all) if (a < b) {
    const m = mean(res.slice(at, at + each).map((x) => x.margin));
    at += each;
    table[a][b] = m; table[b][a] = -m;
  }
  console.log('Margin of the row against the column, 100 = without losses');
  console.log(' '.repeat(12) + ids.map((i) => i.slice(0, 5).padStart(6)).join('') + '   beats');
  table.forEach((row, a) => console.log(ids[a].padEnd(12) + row.map((v, b) => (a === b ? '.' : (v * 100).toFixed(0)).padStart(6)).join('') + String(row.filter((v) => v > 0.05).length).padStart(8)));
}

async function mono(): Promise<boolean> {
  const each = numbers[0] ?? 1, share = numbers[1] ?? 0.05, TRY = Number(process.env.TRY ?? 4);
  const pool = reasonableMixes(), r = dice(SEED);
  type Case = { unit: number; mix: number[]; wins: number[]; average?: number };
  const cases: Case[] = [];
  for (const unit of units) for (const mix of pool) if (share >= 1 || r() < share) cases.push({ unit, mix, wins: [] });
  // Five of a kind always draws a random formation. So does the mix, unless one is given.
  const play = async (list: Case[], n: number, offset: number, how?: (c: Case) => Formation) => {
    const fights = list.flatMap((c, i) => Array.from({ length: n }, (_, k) => {
      const d = dice(offset + i * 31 + k), pick = (): Formation => FORMATIONS[Math.floor(d() * FORMATIONS.length)];
      return { a: form(Array(5).fill(c.unit), pick()), b: form(c.mix, how?.(c) ?? pick()), seed: offset + i * 31 + k };
    }));
    const res = await run(fights);
    return list.map((_, i) => mean(res.slice(i * n, i * n + n).map((x) => x.win)));
  };
  (await play(cases, each, SEED * 100003)).forEach((w, i) => { cases[i].wins = [w]; });
  const first = new Map(units.map((u) => [u, mean(cases.filter((c) => c.unit === u).map((c) => c.wins[0]))]));
  // Anything that did not clearly lose gets a proper look: how it does in each formation, then its best one again with fresh battles.
  const doubt: Case[] = [], shaky = cases.filter((c) => c.wins[0] >= 0.5);
  const tried = [] as number[][];
  for (const [k, f] of FORMATIONS.entries()) tried.push(await play(shaky, TRY, SEED * 100003 + (k + 1) * 1000003, () => f));
  const favourite = new Map(shaky.map((c, i) => [c, FORMATIONS[tried.map((t, k) => [t[i], k]).sort((p, q) => p[0] - q[0])[0][1]]]));
  shaky.forEach((c, i) => { c.average = mean(tried.map((t) => t[i])); });
  const final = await play(shaky, 12, SEED * 100003 + 11000033, (c) => favourite.get(c)!);
  shaky.forEach((c, i) => { c.wins = [final[i]]; if (final[i] > 0.5) doubt.push(c); });
  // Whoever is still beaten may rearrange its squads: the best of 24 other placements gets 12 fresh battles too.
  const stock = doubt.length, ORDERS = 24;
  const rearranged = async (list: Case[], n: number, offset: number, seedOf: (i: number, k: number) => number) => run(list.flatMap((c, i) =>
    Array.from({ length: n }, (_, k) => {
      const d = dice(offset + i * 31 + k);
      return { a: form(Array(5).fill(c.unit), FORMATIONS[Math.floor(d() * FORMATIONS.length)]), b: arrange(c.mix, dice(seedOf(i, k))), seed: offset + i * 31 + k };
    })));
  if (doubt.length) {
    const tries = await rearranged(doubt, ORDERS * 3, SEED * 100003 + 17000033, (i, k) => 9000 + i * 100 + (k % ORDERS));
    const bestOrder = doubt.map((_, i) => Array.from({ length: ORDERS }, (_, o) => [mean([0, 1, 2].map((t) => tries[i * ORDERS * 3 + t * ORDERS + o]).map((x) => x.win * 2 + x.margin)), o]).sort((p, q) => p[0] - q[0])[0][1]);
    const again = await rearranged(doubt, 12, SEED * 100003 + 23000033, (i) => 9000 + i * 100 + bestOrder[i]);
    doubt.forEach((c, i) => { c.wins = [mean(again.slice(i * 12, i * 12 + 12).map((x) => x.win))]; });
    doubt.splice(0, doubt.length, ...doubt.filter((c) => mean(c.wins) > 0.5));
  }
  const badly = (u: number) => shaky.filter((c) => c.unit === u && c.average! > 0.5).length;
  console.log(`${pool.length} reasonable mixes; ${cases.length} pairings tried, ${shaky.length} looked at closely: ` +
    `${shaky.filter((c) => c.average! > 0.5).length} lose to 5 of a kind in an average formation, ${stock} even in their best one, ${doubt.length} even after rearranging`);
  for (const u of units) {
    const bad = doubt.filter((c) => c.unit === u).sort((p, q) => mean(q.wins) - mean(p.wins)), n = cases.filter((c) => c.unit === u).length;
    const members = all.map((t) => [t, bad.filter((c) => c.mix.includes(t)).length] as const).sort((p, q) => q[1] - p[1]).slice(0, 4);
    console.log(`${bad.length ? 'FAIL' : 'PASS'} 5 ${ids[u].padEnd(12)} wins ${pct(first.get(u)!)} of battles, beats ${String(bad.length).padStart(3)} of ${n} mixes (${badly(u)} on average)` +
      (bad.length ? `  worst ${bad.slice(0, 2).map((c) => `${name(c.mix)} ${pct(mean(c.wins)).trim()}`).join('; ')}  often: ${members.map(([t, k]) => `${ids[t]} ${k}`).join(', ')}` : ''));
  }
  // How much each unit adds to a mix, over all opponents: spots passengers and stars.
  if (!only.length) {
    console.log('mixes with it lose to 5 of a kind: ' + all.map((t) => {
      const w = cases.filter((c) => c.mix.includes(t));
      return `${ids[t]} ${pct(w.filter((c) => doubt.includes(c)).length / w.length).trim()}`;
    }).join(', '));
  }
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(shaky.filter((c) => c.average! > 0.5 || mean(c.wins) > 0.5)
    .map((c) => ({ unit: ids[c.unit], mix: c.mix.map((t) => ids[t]), wins: mean(c.wins), average: c.average, how: favourite.get(c) }))));
  return doubt.length === 0;
}

/** Average wins of 5 of a kind under different stats. The battles are the same for all, so small differences mean something. */
async function compare(): Promise<void> {
  const each = numbers[0] ?? 45, pool = reasonableMixes(), r = dice(SEED + 77);
  const tested = units.filter((t) => !['necromancer', 'priest', 'witch'].includes(ids[t]));
  const base: (Fight & { unit: number; mix: number[] })[] = [];
  for (const unit of tested) for (let k = 0; k < each; k++) {
    const mix = pool[Math.floor(r() * pool.length)], pick = () => FORMATIONS[Math.floor(r() * FORMATIONS.length)];
    base.push({ unit, mix, a: form(Array(5).fill(unit), pick()), b: form(mix, pick()), seed: SEED * 70001 + base.length });
  }
  const variants = ['now', ...args.filter((a) => a.includes('='))];
  console.log('5 of a kind wins %'.padEnd(24) + tested.map((t) => ids[t].slice(0, 5).padStart(6)).join('') + '   all  | mixes with it lose %: ' + all.map((t) => ids[t].slice(0, 5).padStart(6)).join(''));
  for (const v of variants) {
    const [label, spec] = v.includes(':') ? v.split(':') : [v, v.includes('=') ? v : ''];
    const change = spec ? Object.fromEntries(spec.split(',').map((p) => { const [k, f] = p.split('='); return [k, Number(f)]; })) : undefined;
    const res = await run(base.map(({ a, b, seed }) => ({ a, b, seed, patch: change })));
    const rate = (f: (b: (typeof base)[0]) => boolean) => mean(res.filter((_, i) => f(base[i])).map((x) => x.win)) * 100;
    console.log(label.slice(0, 23).padEnd(24) + tested.map((t) => rate((b) => b.unit === t).toFixed(0).padStart(6)).join('') + rate(() => true).toFixed(1).padStart(6) +
      '  |' + ' '.repeat(23) + all.map((t) => rate((b) => b.mix.includes(t)).toFixed(0).padStart(6)).join(''));
  }
}

/** Where a new squad could go: its usual post, the middle of the front, out on a flank, or behind. */
function spots(army: Placement[], type: number): Placement[] {
  const cols = army.map((s) => s.col), left = Math.min(...cols), right = Math.max(...cols), centre = Math.round((left + right) / 2);
  return [put(army, type, centre, 0), put(army, type, right + 1, 0), put(army, type, left - 2, 1), put(army, type, centre, 2)];
}

interface Saved { unit: string; mine: string[]; theirs: string[]; how: [Formation, Formation] }
interface Situation { mine: number[]; theirs: number[]; how: [Formation, Formation] }

async function niche(): Promise<boolean> {
  const drafts = numbers[0] ?? 200, r = dice(SEED + 500), file = process.env.SAVE;
  const saved: Saved[] = process.env.PROOF ? JSON.parse(readFileSync(process.env.PROOF, 'utf8')) : [];
  // Better means winning more battles; how much is left standing only settles ties.
  const score = (x: { win: number; margin: number }) => x.win + 0.1 * x.margin;
  /** Every candidate in every situation, each in its best of the given spots. Formations vary around the original. */
  const judge = async (list: Situation[], each: number, offset: number, places: number[], candidates: (i: number) => number[] = () => all,
    allowed: (i: number, t: number, spot: number) => boolean = () => true): Promise<Cell[][]> => {
    const fights: Fight[] = [];
    list.forEach((s, i) => candidates(i).forEach((t) => places.filter((spot) => allowed(i, t, spot)).forEach((spot) => {
      for (let k = 0; k < each; k++) {
        const d = dice(offset + i * 97 + k), pick = (h: Formation) => (k > 0 ? FORMATIONS[Math.floor(d() * FORMATIONS.length)] : h);
        const mine = form(s.mine, pick(s.how[0]));
        fights.push({ a: [...mine, spots(mine, t)[spot]], b: form(s.theirs, pick(s.how[1])), seed: offset + i * 97 + k });
      }
    })));
    const res = await run(fights);
    let at = 0;
    return list.map((_, i) => {
      const row: Cell[] = [];
      for (const t of candidates(i)) row[t] = places.filter((spot) => allowed(i, t, spot)).map((spot) => {
        const part = res.slice(at, at += each);
        return { margin: mean(part.map(score)), win: mean(part.map((x) => x.win)), margins: part.map(score), spot };
      }).sort((p, q) => q.margin - p.margin)[0];
      return row;
    });
  };
  /** Everyone first finds its best spot; then the unit and its five closest rivals fight fresh battles there. */
  const confirm = async (list: Situation[], who: number[], each: number, offset: number): Promise<Cell[][]> => {
    const scout = await judge(list, 6, offset, [0, 1, 2, 3]);
    const best = list.map((_, i) => [who[i], ...scout[i].map((v, o) => [v.margin, o]).filter((e) => e[1] !== who[i]).sort((p, q) => q[0] - p[0]).slice(0, 5).map((e) => e[1])]);
    return judge(list, each, offset + 5000011, [0, 1, 2, 3], (i) => best[i], (i, t, spot) => scout[i][t].spot === spot);
  };
  if (saved.length) {
    const list = saved.filter((x) => units.includes(ids.indexOf(x.unit)));
    const situations = list.map((x): Situation => ({ mine: x.mine.map((u) => ids.indexOf(u)), theirs: x.theirs.map((u) => ids.indexOf(u)), how: x.how }));
    const rows = await confirm(situations, list.map((x) => ids.indexOf(x.unit)), Number(process.env.EACH ?? 24), SEED * 50021 + 999);
    return report(situations.map((s, i) => ({ t: ids.indexOf(list[i].unit), s, cells: rows[i] })));
  }
  const how = (): Formation => FORMATIONS[Math.floor(r() * FORMATIONS.length)];
  const any = () => Math.floor(r() * all.length);
  const airy = all.filter((t) => UNITS[t].flying || UNITS[t].projectile > 0);
  const proofs: { t: number; s: Situation; cells: Cell[] }[] = [];
  for (const t of units) {
    // Up to seven foes of one or two kinds, usually with some answer to fliers, faced by the unit and up to three allies.
    const list = Array.from({ length: drafts }, (): Situation => {
      const main = any(), other = r() < 0.25 ? main : airy[Math.floor(r() * airy.length)];
      return { mine: Array.from({ length: 1 + Math.floor(r() * 3) }, any), theirs: Array.from({ length: 7 }, (_, k) => (k % 2 ? other : main)), how: [how(), how()] };
    });
    // The most foes this unit can still beat with those allies...
    const sizes = [1, 2, 3, 4], cut = (s: Situation, n: number): Situation => ({ ...s, theirs: s.theirs.slice(0, s.mine.length + n) });
    const tried = await judge(list.flatMap((s) => sizes.map((n) => cut(s, n))), 1, SEED * 70001 + t * 1009, [0], () => [t]);
    const hard = list.flatMap((s, i) => {
      const most = sizes.filter((_, k) => tried[i * sizes.length + k][t].win > 0.5).pop();
      return most ? [cut(s, most)] : [];
    });
    if (!hard.length) continue;
    // ...is where nobody else may be able to. First drop whatever the usual suspects also win,
    // then narrow down in three rounds, always with fresh battles and every rival.
    const suspects = ['dragon', 'priest', 'gargoyle', 'titan', 'soldier', 'necromancer'].map((u) => ids.indexOf(u)).filter((o) => o !== t);
    const glance = await judge(hard, 1, SEED * 70001 + t * 1009 + 100003, [0], () => [t, ...suspects]);
    const promising = hard.filter((_, i) => glance[i][t].win === 1 && suspects.every((o) => glance[i][o].win < 1));
    if (!promising.length) continue;
    const lead = (row: Cell[]) => row[t].margin - Math.max(...row.filter((_, o) => o !== t).map((v) => v.margin));
    const narrow = async (from: Situation[], each: number, keep: number, offset: number) => {
      const rows = await judge(from, each, SEED * 70001 + t * 1009 + offset, [0]);
      return from.map((s, i) => ({ s, l: lead(rows[i]) })).sort((p, q) => q.l - p.l).slice(0, keep).map((e) => e.s);
    };
    const finalists = await narrow(await narrow(promising, 1, 24, 200003), 5, 4, 400009);
    const last = await confirm(finalists, finalists.map(() => t), 24, SEED * 70001 + t * 1009 + 600011);
    finalists.forEach((s, i) => proofs.push({ t, s, cells: last[i] }));
  }
  const good: Saved[] = [], ok = report(proofs, good);
  if (file) {
    const old: Saved[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
    writeFileSync(file, JSON.stringify([...old.filter((o) => !good.some((f) => f.unit === o.unit)), ...good].sort((p, q) => ids.indexOf(p.unit) - ids.indexOf(q.unit)), null, 1) + '\n');
  }
  return ok;
}

interface Cell { margin: number; win: number; margins: number[]; spot: number }

/** Each unit against its closest rival in its own situation. Every candidate stands in its best spot. */
function report(proofs: { t: number; s: Situation; cells: Cell[] }[], good: Saved[] = []): boolean {
  let ok = true;
  for (const t of units) {
    const judged = proofs.filter((x) => x.t === t).map((p) => {
      const own = p.cells[t], [rival, o] = p.cells.map((c, k) => [c, k] as const).filter((e) => e[1] !== t).sort((a, b) => b[0].margin - a[0].margin)[0];
      const n = own.margins.length, spread = (c: Cell) => mean(c.margins.map((m) => (m - c.margin) ** 2)) / (n - 1);
      const lead = own.margin - rival.margin, error = Math.sqrt(spread(own) + spread(rival));
      return { p, own, rival, o, lead, error, pass: lead > 0.1 && lead > 2 * error };
    }).sort((a, b) => Number(b.pass) - Number(a.pass) || b.lead - a.lead);
    if (!judged.length) { ok = false; console.log(`FAIL ${ids[t].padEnd(12)} no situation found`); continue; }
    const { p, own, rival, o, lead, error, pass } = judged[0];
    if (process.env.ALL) for (const x of judged) console.log(`  ${x.pass ? "ok" : "no"} ${name(x.p.s.mine)} + ? v ${name(x.p.s.theirs)}: ${pct(x.own.win).trim()}, next ${ids[x.o]} ${pct(x.rival.win).trim()}, lead ${(x.lead * 100).toFixed(0)} ±${(x.error * 100).toFixed(0)}`);
    if (pass) good.push({ unit: ids[t], mine: p.s.mine.map((u) => ids[u]), theirs: p.s.theirs.map((u) => ids[u]), how: p.s.how });
    ok &&= pass;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${ids[t].padEnd(12)} ${name(p.s.mine)} + ? v ${name(p.s.theirs)}: ${pct(own.win).trim()} wins, next ${ids[o]} ${pct(rival.win).trim()}, lead ${(lead * 100).toFixed(0)} ±${(error * 100).toFixed(0)}`);
  }
  return ok;
}

const passed = mode === 'mono' ? await mono() : mode === 'niche' ? await niche() : mode === 'compare' ? (await compare(), true) : (await matrix(), true);
await arena.close();
console.log(`${battles} battles in ${((performance.now() - t0) / 1000).toFixed(0)}s`);
if (!passed) process.exitCode = 1;
