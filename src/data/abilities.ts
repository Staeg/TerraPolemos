/**
 * Abilities are data: a trigger (`on`) plus an effect (`do`). Any unit can carry any number of them in any combination,
 * so an upgrade or enchantment only has to add one to a unit's list. The rules that carry them out are in src/sim/abilities.ts.
 */

/** Timed conditions on a unit. `amount` means something different for each. */
export const STATUSES = ['cursed', 'frenzied', 'stunned'] as const;
/** cursed: added chance to miss, 0..1. frenzied: added attack speed, 0.5 = 50% faster. stunned: cannot act; amount unused. */
export type Status = (typeof STATUSES)[number];

export interface StatusEffect {
  kind: 'status';
  status: Status;
  /** 'other' is the one hit, or for `struck` the one who hit. */
  to: 'self' | 'other';
  amount: number;
  /** Repeated applications add up to this much. */
  max: number;
  /** Infinity lasts the whole battle. Applying it again restarts the clock. */
  seconds: number;
}
/** Restores health to the ally missing the most within range. */
export interface HealEffect { kind: 'heal'; amount: number; range: number }
/** Turns the nearest corpse within range into a fighter. */
export interface RaiseEffect {
  kind: 'raise';
  /** Id of the unit that rises. */
  unit: string;
  range: number;
  /** Most that one raiser can have standing at once. */
  limit: number;
}
/** With no enemy fliers left: crashes into a crowd, then sits on the ground recovering, where anyone can hit it. */
export interface DiveEffect {
  kind: 'dive';
  range: number;
  damage: number;
  radius: number;
  stun: number;
  /** Seconds in the air on the way down, and on the ground afterwards. */
  fall: number;
  grounded: number;
}
export type Effect = StatusEffect | HealEffect | RaiseEffect | DiveEffect;

/** Avoids attacks coming from the front. Area damage cannot be dodged. */
export interface DodgePassive {
  kind: 'dodge';
  chance: number;
  /** Full width of the cone in front, in degrees. */
  arc: number;
}
/** Shots aimed at allies within range hit this unit instead. */
export interface DrawFirePassive { kind: 'drawFire'; range: number }
export type Passive = DodgePassive | DrawFirePassive;

export type Ability = { name: string } & (
  /** Each time an attack is completed, whether or not it hits. */
  | { on: 'attack'; do: Effect }
  /** Each time an attack of this unit lands on someone. */
  | { on: 'hit'; do: Effect }
  /** Each time an attack lands on this unit, however little it hurts. */
  | { on: 'struck'; do: Effect }
  /** Whenever it is ready and there is something to use it on. */
  | { on: 'timer'; every: number; do: Effect }
  | { on: 'always'; do: Passive }
);

const n = (v: number) => String(Math.round(v * 10) / 10);
const pct = (v: number) => `${Math.round(v * 100)}%`;

function describeEffect(e: Effect, other: string): string {
  if (e.kind === 'heal') return `heals the most wounded ally within ${n(e.range)}m for ${n(e.amount)}`;
  if (e.kind === 'raise') return `turns a corpse within ${n(e.range)}m, friend or foe, into a ${e.unit}, up to ${e.limit} at once`;
  if (e.kind === 'dive') {
    return `once no enemy fliers are left, crashes into a crowd for ${n(e.damage)} damage and a ${n(e.stun)}s stun, then sits on the ground for ${n(e.grounded)}s`;
  }
  const who = e.to === 'self' ? 'it' : other;
  const lasts = e.seconds === Infinity ? 'for the rest of the battle' : `for ${n(e.seconds)}s`;
  if (e.status === 'stunned') return `${who} is stunned ${lasts}`;
  const limit = e.max > e.amount ? `, up to ${pct(e.max)}` : '';
  return e.status === 'cursed' ? `${who} misses ${pct(e.amount)} of attacks ${lasts}${limit}` : `${who} attacks ${pct(e.amount)} faster ${lasts}${limit}`;
}

/** What an ability does, in words, always matching its numbers. */
export function describe(a: Ability): string {
  if (a.on === 'always') {
    return a.do.kind === 'dodge'
      ? `Dodges ${pct(a.do.chance)} of attacks from a ${n(a.do.arc)}° cone in front. Blasts cannot be dodged.`
      : `Ranged attacks aimed at allies within ${n(a.do.range)}m hit this unit instead.`;
  }
  const when = { attack: 'Every attack: ', hit: 'Every hit: ', struck: 'Every hit taken: ', timer: a.on === 'timer' ? `Every ${n(a.every)}s: ` : '' }[a.on];
  return `${when}${describeEffect(a.do, a.on === 'struck' ? 'the attacker' : 'the target')}.`;
}
