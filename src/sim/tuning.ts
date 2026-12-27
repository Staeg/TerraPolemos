/** Global behaviour weights, adjustable live in the sandbox. */
export interface Tuning {
  /** Pull towards enemies. */
  aggression: number;
  /** Dislike of each engaged enemy beyond the unit's tolerance. */
  crowdFear: number;
  /** Backing away early from more enemies than nearby allies can handle. */
  foresight: number;
  /** Dislike of losing escape room. */
  surroundFear: number;
  /** Pull towards enemies' sides and backs. */
  flanking: number;
  /** Dislike of standing too close to allies. */
  spacing: number;
  /** Willingness to step aside for a retreating ally. */
  makeRoom: number;
  /** How strongly a crowded front sends those behind it around the side. */
  congestion: number;
  /** Seconds a chosen direction is favoured. */
  commitment: number;
  /** Added to every unit's tolerance. */
  boldness: number;
  /** Multiplies the movement lost per engaged enemy. */
  slowdown: number;
}

export const DEFAULT_TUNING: Tuning = {
  aggression: 1,
  crowdFear: 1.2,
  foresight: 3,
  surroundFear: 5,
  flanking: 0.8,
  spacing: 0.7,
  makeRoom: 1.2,
  congestion: 1.5,
  commitment: 0.5,
  boldness: 0,
  slowdown: 1,
};
