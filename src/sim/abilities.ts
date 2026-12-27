import { STATUSES, type Ability, type DiveEffect, type Effect, type Status } from '../data/abilities.ts';
import type { UnitDef } from '../data/units.ts';
import type { SpawnUnit } from './scenario.ts';
import type { Sim } from './sim.ts';

const TICKS = 20;
/** Seconds a corpse can still be raised. */
const CORPSE_SECONDS = 25;
/** Ticks a fallen summon lies there before its place can be used again. */
const REUSE_AFTER = 60;
const FOREVER = 0x7fffffff;

type On<T extends Ability['on']> = Extract<Ability, { on: T }>;
/** A unit type's abilities sorted by trigger, so the common case (none) costs nothing. */
interface Kit {
  attack: On<'attack'>[]; hit: On<'hit'>[]; struck: On<'struck'>[]; timer: On<'timer'>[];
  /** Cosine of half the arc, and chance. */
  dodge: { cos: number; chance: number }[];
  drawFire: number;
}
interface Corpse { id: number; x: number; y: number; tick: number }
/** Something to draw that is not a projectile. */
export type Flash = { kind: 'heal' | 'raise' | 'dive'; x0: number; y0: number; x1: number; y1: number; tick: number; size: number };

/** Places kept free at the end of the unit list for those who may be summoned during the battle. */
export function reserves(units: SpawnUnit[], defs: UnitDef[]): (SpawnUnit & { by: number })[] {
  return units.flatMap((u, by) => (defs[u.type].abilities ?? []).flatMap((a) => {
    if (a.do.kind !== 'raise') return [];
    const type = defs.findIndex((d) => d.id === (a.do as { unit: string }).unit);
    return Array.from({ length: a.do.limit }, () => ({ x: u.x, y: u.y, team: u.team, type, by }));
  }));
}

/** Carries out abilities: listens for triggers from the simulation and applies their effects. */
export class Abilities {
  /** Corpses that can still be raised. Only kept when somebody can use them. */
  corpses: Corpse[] = [];
  flashes: Flash[] = [];
  private readonly sim: Sim;
  private readonly kits: Kit[];
  private readonly amount: Float64Array[];
  private readonly until: Int32Array[];
  private readonly ready: Int32Array[];
  private readonly timed: number[] = [];
  private readonly decoys: number[][] = [[], []];
  /** Statuses gained this tick. They start together, so nobody gains from acting first. */
  private pending: { i: number; status: Status; amount: number; max: number; seconds: number }[] = [];
  /** Summoner of each reserved place, by unit id minus the first reserved id. */
  private readonly places: (SpawnUnit & { by: number })[];
  private readonly firstPlace: number;
  private readonly diedAt: Int32Array;

  constructor(sim: Sim, units: SpawnUnit[], places: (SpawnUnit & { by: number })[], random: () => number) {
    this.sim = sim;
    this.places = places;
    this.firstPlace = units.length;
    this.kits = sim.defs.map(kitOf);
    this.amount = STATUSES.map(() => new Float64Array(sim.n));
    this.until = STATUSES.map(() => new Int32Array(sim.n));
    this.diedAt = new Int32Array(places.length).fill(-REUSE_AFTER);
    const timers = Math.max(0, ...this.kits.map((k) => k.timer.length));
    this.ready = Array.from({ length: timers }, () => new Int32Array(sim.n));
    units.forEach((u, i) => {
      const kit = this.kits[u.type];
      if (kit.timer.length) this.timed.push(i);
      // Spread out over one interval so that a squad does not act as one.
      kit.timer.forEach((a, k) => { this.ready[k][i] = Math.round(random() * a.every * TICKS); });
      if (kit.drawFire > 0) this.decoys[u.team].push(i);
    });
  }

  // --- Statuses ------------------------------------------------------------
  /** Current strength of a status; 0 when it is not active. */
  status(i: number, s: Status): number {
    const k = STATUSES.indexOf(s);
    return this.until[k][i] > this.sim.tick ? this.amount[k][i] : 0;
  }

  stunned(i: number): boolean {
    return this.until[2][i] > this.sim.tick;
  }

  /** Puts this tick's new statuses into effect. */
  settle(): void {
    if (this.pending.length === 0) return;
    for (const p of this.pending) {
      const k = STATUSES.indexOf(p.status), old = this.status(p.i, p.status);
      this.amount[k][p.i] = Math.max(old, Math.min(p.max, old + p.amount));
      this.until[k][p.i] = p.seconds === Infinity ? FOREVER : Math.max(this.until[k][p.i], this.sim.tick + Math.round(p.seconds * TICKS));
    }
    this.pending = [];
  }

  // --- Passives ------------------------------------------------------------
  /** Chance that j avoids an attack coming from (x, y). */
  dodge(j: number, x: number, y: number): number {
    const kit = this.kits[this.sim.type[j]];
    if (kit.dodge.length === 0 || this.stunned(j)) return 0;
    const dx = x - this.sim.x[j], dy = y - this.sim.y[j];
    const ahead = (dx * this.sim.faceX[j] + dy * this.sim.faceY[j]) / (Math.sqrt(dx * dx + dy * dy) + 1e-9);
    let chance = 0;
    for (const d of kit.dodge) if (ahead >= d.cos) chance += d.chance;
    return chance;
  }

  /** Who a shot aimed at t really goes to: the nearest ally of t that draws fire, or t itself. */
  redirect(t: number): number {
    const { sim } = this;
    const decoys = this.decoys[sim.team[t]];
    if (decoys.length === 0 || this.kits[sim.type[t]].drawFire > 0) return t;
    let best = t, bestGap = Infinity;
    for (const d of decoys) {
      if (!sim.alive[d]) continue;
      const gap = sim.gapTo(d, t);
      if (gap <= this.kits[sim.type[d]].drawFire && gap < bestGap) { bestGap = gap; best = d; }
    }
    return best;
  }

  // --- Triggers ------------------------------------------------------------
  attacked(i: number): void {
    for (const a of this.kits[this.sim.type[i]].attack) this.apply(a.do, i, -1);
  }

  /** An attack by i landed on j. */
  landed(i: number, j: number): void {
    for (const a of this.kits[this.sim.type[i]].hit) this.apply(a.do, i, j);
    for (const a of this.kits[this.sim.type[j]].struck) this.apply(a.do, j, i);
  }

  died(i: number): void {
    const { sim } = this;
    if (i >= this.firstPlace) this.diedAt[i - this.firstPlace] = sim.tick;
    if (this.places.length > 0 && !sim.defs[sim.type[i]].summoned) this.corpses.push({ id: i, x: sim.x[i], y: sim.y[i], tick: sim.tick });
  }

  /** Abilities on a timer. */
  update(): void {
    const { sim, timed } = this;
    if (sim.tick % 5 === 0) {
      if (this.flashes.length) this.flashes = this.flashes.filter((f) => f.tick + 20 > sim.tick);
      if (this.corpses.length) this.corpses = this.corpses.filter((c) => c.tick + CORPSE_SECONDS * TICKS > sim.tick);
    }
    // Both sides may want the same corpse, so take turns going first.
    for (let k = 0; k < timed.length; k++) {
      const i = timed[sim.tick & 1 ? timed.length - 1 - k : k];
      if (!sim.alive[i] || this.stunned(i)) continue;
      this.kits[sim.type[i]].timer.forEach((a, t) => {
        if (this.ready[t][i] > sim.tick) return;
        // Nothing to use it on: look again shortly.
        this.ready[t][i] = sim.tick + (this.apply(a.do, i, -1) ? Math.round(a.every * TICKS) : 4);
      });
    }
  }

  // --- Effects -------------------------------------------------------------
  /** Returns whether there was anything to do. */
  private apply(e: Effect, self: number, other: number): boolean {
    if (e.kind === 'heal') return this.heal(self, e.amount, e.range);
    if (e.kind === 'raise') return this.raise(self, e.range);
    if (e.kind === 'dive') return this.dive(self, e);
    const i = e.to === 'self' ? self : other;
    if (i < 0) return false;
    this.pending.push({ i, status: e.status, amount: e.amount, max: e.max, seconds: e.seconds });
    return true;
  }

  private heal(i: number, amount: number, range: number): boolean {
    const { sim } = this;
    let best = -1, most = 0;
    sim.eachNear(sim.x[i], sim.y[i], sim.defs[sim.type[i]].radius + range, (j) => {
      if (j === i || sim.team[j] !== sim.team[i] || !sim.alive[j] || sim.gapTo(i, j) > range) return;
      const missing = sim.defs[sim.type[j]].health - sim.hp[j];
      if (missing > most) { most = missing; best = j; }
    });
    if (best < 0) return false;
    sim.hp[best] += Math.min(amount, most);
    this.flash('heal', sim.x[i], sim.y[i], sim.x[best], sim.y[best], sim.defs[sim.type[best]].radius);
    return true;
  }

  private raise(i: number, range: number): boolean {
    const { sim } = this;
    if (this.corpses.length === 0) return false;
    let place = -1;
    for (let k = 0; k < this.places.length; k++) {
      if (this.places[k].by === i && !sim.alive[this.firstPlace + k] && this.diedAt[k] + REUSE_AFTER <= sim.tick) { place = k; break; }
    }
    if (place < 0) return false;
    let best = -1, nearest = range * range;
    this.corpses.forEach((c, k) => {
      const d = (c.x - sim.x[i]) ** 2 + (c.y - sim.y[i]) ** 2;
      if (d <= nearest) { nearest = d; best = k; }
    });
    if (best < 0) return false;
    const [corpse] = this.corpses.splice(best, 1);
    sim.consumed[corpse.id] = 1;
    sim.spawn(this.firstPlace + place, corpse.x, corpse.y);
    for (const until of this.until) until[this.firstPlace + place] = 0;
    this.flash('raise', sim.x[i], sim.y[i], corpse.x, corpse.y, 0.6);
    return true;
  }

  private dive(i: number, e: DiveEffect): boolean {
    const { sim } = this;
    if (!sim.flying[i] || sim.fliers[1 - sim.team[i]] > 0) return false;
    // The enemy in range with the most others around it.
    let best = -1, most = 0;
    sim.eachNear(sim.x[i], sim.y[i], e.range, (j) => {
      if (sim.team[j] === sim.team[i] || sim.flying[j]) return;
      const d = (sim.x[j] - sim.x[i]) ** 2 + (sim.y[j] - sim.y[i]) ** 2;
      if (d > e.range * e.range) return;
      const crowd = sim.crowdAt(j) - Math.sqrt(d) * 0.05;
      if (best < 0 || crowd > most) { most = crowd; best = j; }
    });
    if (best < 0) return false;
    sim.startDive(i, sim.x[best], sim.y[best], e);
    return true;
  }

  /** The end of a dive. */
  crash(i: number, e: DiveEffect): void {
    const { sim } = this;
    sim.eachNear(sim.x[i], sim.y[i], e.radius, (j) => {
      if (sim.team[j] === sim.team[i] || sim.flying[j] || !sim.alive[j]) return;
      const reach = e.radius + sim.defs[sim.type[j]].radius;
      if ((sim.x[j] - sim.x[i]) ** 2 + (sim.y[j] - sim.y[i]) ** 2 > reach * reach) return;
      sim.hurt(i, j, e.damage);
      this.pending.push({ i: j, status: 'stunned', amount: 1, max: 1, seconds: e.stun });
    });
    this.flash('dive', sim.x[i], sim.y[i], sim.x[i], sim.y[i], e.radius);
  }

  private flash(kind: Flash['kind'], x0: number, y0: number, x1: number, y1: number, size: number): void {
    this.flashes.push({ kind, x0, y0, x1, y1, tick: this.sim.tick, size });
  }
}

function kitOf(def: UnitDef): Kit {
  const kit: Kit = { attack: [], hit: [], struck: [], timer: [], dodge: [], drawFire: 0 };
  for (const a of def.abilities ?? []) {
    if (a.on !== 'always') (kit[a.on] as Ability[]).push(a);
    else if (a.do.kind === 'dodge') kit.dodge.push({ chance: a.do.chance, cos: cosDegrees(a.do.arc / 2) });
    else kit.drawFire = Math.max(kit.drawFire, a.do.range);
  }
  return kit;
}

/** Cosine by series: Math.cos may differ between browsers, plain arithmetic does not. */
export function cosDegrees(degrees: number): number {
  const x = (degrees * 3.141592653589793) / 180;
  let term = 1, sum = 1;
  for (let k = 1; k <= 14; k++) { term *= (-x * x) / ((2 * k - 1) * (2 * k)); sum += term; }
  return sum;
}
