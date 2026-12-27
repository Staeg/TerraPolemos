import type { SpawnUnit } from './scenario.ts';
import type { Inspection } from './sim.ts';
import type { Tuning } from './tuning.ts';

export type ToWorker =
  | { kind: 'start'; battle: number; units: SpawnUnit[]; seed: number; tuning?: Tuning }
  | { kind: 'speed'; value: number }
  | { kind: 'step' }
  /** Run to the end as fast as possible. */
  | { kind: 'skip' }
  | { kind: 'tuning'; value: Tuning }
  | { kind: 'select'; id: number };

/**
 * Values per unit in a frame: x, y, facing x, facing y, health 0..1, reason, swing 0..1, height 0..1, statuses.
 * Health is 0 for a corpse and -1 for nobody: a corpse that was used up, or a summon that has not come yet.
 */
export const STRIDE = 9;
/** Statuses as bits. */
export const CURSED = 1, FRENZIED = 2, STUNNED = 4;
/** Values per shot: x0, y0, x1, y1, start tick, end tick, troop type, blast radius, aimed at a flier. */
export const SHOT_STRIDE = 9;
/** Values per flash: kind, x0, y0, x1, y1, tick, size. */
export const FLASH_STRIDE = 7;
export const FLASHES = ['heal', 'raise', 'dive'] as const;

export interface Frame {
  battle: number;
  tick: number;
  units: Float32Array;
  shots: Float32Array;
  flashes: Float32Array;
  living: [number, number];
  /** Surviving army in squads. */
  value: [number, number];
  winner: number | null;
  inspection: Inspection | null;
  tickMs: number;
}
