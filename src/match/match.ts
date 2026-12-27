import { spawnSquad, type SpawnUnit } from '../sim/scenario.ts';
import { COLS, hexCentre, ROWS } from './board.ts';

export const SQUAD_COST = 100;
export const START_HEALTH = 170;
const INCOME = [300, 200, 300, 300, 400, 400, 500, 500];
/** Damage to the loser of a round: a base amount plus this much per surviving enemy squad. */
const BASE_DAMAGE = 6;
const DAMAGE_PER_SQUAD = 4;

export interface PlacedSquad { id: number; type: number; team: number; col: number; row: number; round: number }
export interface RoundResult { winner: number; damage: number; survivors: number }

/** Rules of a match. Holds no rendering or timing, so it runs the same in the browser, tests and the AI. */
export class Match {
  round = 1;
  readonly health = [START_HEALTH, START_HEALTH];
  readonly gold = [INCOME[0], INCOME[0]];
  squads: PlacedSquad[] = [];
  readonly history: RoundResult[] = [];
  private nextId = 1;

  static income(round: number): number {
    return INCOME[Math.min(round, INCOME.length) - 1];
  }

  get over(): boolean {
    return this.health[0] <= 0 || this.health[1] <= 0;
  }

  at(team: number, col: number, row: number): PlacedSquad | undefined {
    return this.squads.find((s) => s.team === team && s.col === col && s.row === row);
  }

  canPlace(team: number, col: number, row: number): boolean {
    return col >= 0 && col < COLS && row >= 0 && row < ROWS && !this.at(team, col, row);
  }

  buy(team: number, type: number, col: number, row: number): PlacedSquad | null {
    if (this.over || this.gold[team] < SQUAD_COST || !this.canPlace(team, col, row)) return null;
    const squad = { id: this.nextId++, type, team, col, row, round: this.round };
    this.gold[team] -= SQUAD_COST;
    this.squads.push(squad);
    return squad;
  }

  /** Only squads bought this round may be moved or sold; older ones hold their ground. */
  movable(s: PlacedSquad): boolean {
    return s.round === this.round;
  }

  move(s: PlacedSquad, col: number, row: number): boolean {
    if (!this.movable(s) || !this.canPlace(s.team, col, row)) return false;
    s.col = col;
    s.row = row;
    return true;
  }

  sell(s: PlacedSquad): boolean {
    if (!this.movable(s)) return false;
    this.squads = this.squads.filter((q) => q !== s);
    this.gold[s.team] += SQUAD_COST;
    return true;
  }

  /** What a team can see while placing: everything of its own, but only older enemy squads. */
  visibleTo(team: number): PlacedSquad[] {
    return this.squads.filter((s) => s.team === team || !this.movable(s));
  }

  /** Applies a battle's outcome and pays for the next round. survivors is measured in squads. */
  finishRound(winner: number, survivors: number): RoundResult {
    const damage = winner < 0 ? 0 : Math.round(BASE_DAMAGE + survivors * DAMAGE_PER_SQUAD);
    if (winner >= 0) this.health[1 - winner] = Math.max(0, this.health[1 - winner] - damage);
    const result = { winner, damage, survivors };
    this.history.push(result);
    if (!this.over) {
      this.round++;
      for (const t of [0, 1]) this.gold[t] += Match.income(this.round);
    }
    return result;
  }
}

/** Soldiers of the given squads in formation, team 0 first. */
export function muster(squads: Pick<PlacedSquad, 'type' | 'team' | 'col' | 'row'>[]): SpawnUnit[] {
  return [...squads]
    .sort((p, q) => p.team - q.team)
    .flatMap((s) => spawnSquad({ type: s.type, team: s.team, ...hexCentre(s.team, s.col, s.row) }));
}
