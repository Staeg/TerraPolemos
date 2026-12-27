import { UNITS, type UnitDef } from '../data/units.ts';
import { OpportunityMap } from './opportunity.ts';
import { DEFAULT_TUNING, type Tuning } from './tuning.ts';
import { ARENA_X, ARENA_Y, type SpawnUnit } from './scenario.ts';

export const TICKS_PER_SECOND = 20;
const DT = 1 / TICKS_PER_SECOND;
const DECIDE_EVERY = 4;
/** Edge-to-edge distance within which two enemies are engaged. */
export const ENGAGE_RANGE = 1;
const STALEMATE_START = 90;
const STALEMATE_END = 180;

export const Reason = {
  Advancing: 0,
  FlowingAround: 1,
  Fighting: 2,
  Closing: 3,
  Flanking: 4,
  BackingOffSurrounded: 5,
  BackingOffOutnumbered: 6,
  MakingRoom: 7,
  KeepingSpacing: 8,
  Waiting: 9,
  Pinned: 10,
  Shooting: 11,
  Hunting: 12,
} as const;

export const REASON_TEXT = [
  'Advancing on the enemy',
  'Going around a crowded front',
  'Fighting',
  'Closing in on a target',
  'Going for an exposed side',
  'Backing off: nearly surrounded',
  'Backing off: too many enemies',
  'Making room for an ally',
  'Keeping its distance from allies',
  'Holding, waiting for an opening',
  'Pinned: too many enemies to move',
  'Shooting',
  'Riding for the back line',
];

// Hard-coded so that no trigonometry (which can differ between browsers) enters the simulation.
const H = 0.8660254037844386;
const DIR_X = [0, 1, H, 0.5, 0, -0.5, -H, -1, -H, -0.5, 0, 0.5, H];
const DIR_Y = [0, 0, 0.5, H, 1, H, 0.5, 0, -0.5, -H, -1, -H, -0.5];
const OPTIONS = 13;
const SECTORS = 16;
const MAX_NEAR = 128;
const CELL = 2.5;
/** Ticks a landed shot is kept for drawing its impact. */
export const SHOT_LINGER = 10;

/** A projectile in flight. Homing ones (no blast) end wherever their target is. */
export interface Shot {
  x0: number; y0: number; x1: number; y1: number;
  start: number; end: number;
  target: number; type: number; team: number;
}

export interface Inspection {
  id: number;
  type: number;
  team: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  engaged: number;
  tolerance: number;
  speedFraction: number;
  reason: number;
  target: number;
}

export class Sim {
  readonly n: number;
  readonly defs: UnitDef[];
  tick = 0;
  tuning: Tuning;
  /** Living units per team. */
  readonly living = [0, 0];

  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly faceX: Float64Array;
  readonly faceY: Float64Array;
  readonly hp: Float64Array;
  readonly team: Uint8Array;
  readonly type: Uint8Array;
  readonly alive: Uint8Array;
  readonly engaged: Uint8Array;
  readonly reason: Uint8Array;
  readonly target: Int32Array;
  /** Ticks left of being rooted by the current swing. */
  readonly rooted: Int16Array;
  readonly attackers: Uint8Array;
  /** Ranged troops aiming at each unit. */
  readonly aimed: Uint8Array;
  private readonly radius: Float64Array;
  shots: Shot[] = [];
  /** Distance actually travelled, for tests and reports. */
  readonly travelled: Float64Array;

  private readonly moveX: Float64Array;
  private readonly moveY: Float64Array;
  private readonly option: Uint8Array;
  private readonly hold: Int16Array;
  private readonly retreating: Uint8Array;
  /** Recent time spent backing off, in ticks. Nerve returns: nobody runs forever. */
  private readonly fled: Float64Array;
  private readonly cooldown: Int16Array;
  private readonly strikeIn: Int16Array;
  private readonly pushX: Float64Array;
  private readonly pushY: Float64Array;
  private readonly damage: Float64Array;
  private readonly nextOption: Uint8Array;
  private readonly nextReason: Uint8Array;
  private readonly nextTarget: Int32Array;
  private readonly decided: Uint8Array;

  private readonly cols = Math.ceil((ARENA_X * 2) / CELL) + 1;
  private readonly rows = Math.ceil((ARENA_Y * 2) / CELL) + 1;
  private readonly cellStart = new Int32Array(this.cols * this.rows + 1);
  private readonly cellFill = new Int32Array(this.cols * this.rows);
  private readonly cellItems: Int32Array;
  /** Living units per grid cell, per team. */
  private readonly cellTeam = [new Uint16Array(this.cols * this.rows), new Uint16Array(this.cols * this.rows)];
  private readonly foes = new Int32Array(MAX_NEAR);
  // Scratch copies of nearby units, relative to the unit deciding. Keeps the scoring loops tight.
  private readonly foeX = new Float64Array(MAX_NEAR);
  private readonly foeY = new Float64Array(MAX_NEAR);
  private readonly foeR = new Float64Array(MAX_NEAR);
  private readonly foeThreat = new Float64Array(MAX_NEAR);
  private readonly foeFaceX = new Float64Array(MAX_NEAR);
  private readonly foeFaceY = new Float64Array(MAX_NEAR);
  private readonly allyX = new Float64Array(MAX_NEAR);
  private readonly allyY = new Float64Array(MAX_NEAR);
  private readonly allyR = new Float64Array(MAX_NEAR);
  private readonly fleeX = new Float64Array(MAX_NEAR);
  private readonly fleeY = new Float64Array(MAX_NEAR);
  private readonly fleeR = new Float64Array(MAX_NEAR);
  private readonly maps = [new OpportunityMap(), new OpportunityMap()];
  private readonly huntMaps = [new OpportunityMap(), new OpportunityMap()];
  /** Living ranged troops per team. */
  private readonly shooters = [0, 0];
  private readonly hasHunters = [false, false];
  /** Living front-line fighters per team, and whether any has met the enemy yet. */
  private readonly fighters = [0, 0];
  private readonly joined = [false, false];
  private readonly maxRadius: number;
  private rngState: number;

  constructor(units: SpawnUnit[], seed: number, tuning: Tuning = DEFAULT_TUNING, defs: UnitDef[] = UNITS) {
    this.defs = defs;
    const n = units.length;
    this.n = n;
    this.tuning = { ...tuning };
    this.rngState = seed | 0;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.faceX = new Float64Array(n);
    this.faceY = new Float64Array(n);
    this.hp = new Float64Array(n);
    this.team = new Uint8Array(n);
    this.type = new Uint8Array(n);
    this.alive = new Uint8Array(n).fill(1);
    this.engaged = new Uint8Array(n);
    this.reason = new Uint8Array(n);
    this.target = new Int32Array(n).fill(-1);
    this.rooted = new Int16Array(n);
    this.attackers = new Uint8Array(n);
    this.aimed = new Uint8Array(n);
    this.radius = Float64Array.from(units, (u) => defs[u.type].radius);
    this.travelled = new Float64Array(n);
    this.moveX = new Float64Array(n);
    this.moveY = new Float64Array(n);
    this.option = new Uint8Array(n);
    this.hold = new Int16Array(n);
    this.retreating = new Uint8Array(n);
    this.fled = new Float64Array(n);
    this.cooldown = new Int16Array(n);
    this.strikeIn = new Int16Array(n).fill(-1);
    this.pushX = new Float64Array(n);
    this.pushY = new Float64Array(n);
    this.damage = new Float64Array(n);
    this.nextOption = new Uint8Array(n);
    this.nextReason = new Uint8Array(n);
    this.nextTarget = new Int32Array(n);
    this.decided = new Uint8Array(n);
    this.cellItems = new Int32Array(n);
    let maxRadius = 0;
    for (let i = 0; i < n; i++) {
      const u = units[i];
      const def = defs[u.type];
      this.x[i] = u.x + (this.random() - 0.5) * 0.3;
      this.y[i] = u.y + (this.random() - 0.5) * 0.3;
      this.faceY[i] = u.team === 0 ? 1 : -1;
      this.team[i] = u.team;
      this.type[i] = u.type;
      this.hp[i] = def.health;
      this.cooldown[i] = Math.floor(this.random() * 8);
      this.living[u.team]++;
      if (def.projectile > 0) this.shooters[u.team]++;
      if (def.hunter) this.hasHunters[u.team] = true;
      else if (def.projectile === 0) this.fighters[u.team]++;
      maxRadius = Math.max(maxRadius, def.radius);
    }
    this.maxRadius = maxRadius;
  }

  get seconds(): number {
    return this.tick * DT;
  }

  /** null while fighting, 0 or 1 for a winner, -1 for a draw. */
  get winner(): number | null {
    const [a, b] = this.living;
    if (a === 0 && b === 0) return -1;
    if (a === 0) return 1;
    if (b === 0) return 0;
    if (this.seconds < STALEMATE_END) return null;
    const va = this.survivingValue(0);
    const vb = this.survivingValue(1);
    return Math.abs(va - vb) < 1e-6 ? -1 : va > vb ? 0 : 1;
  }

  /** Surviving value in squads (each unit is worth 1 / squadSize). */
  survivingValue(team: number): number {
    let v = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.alive[i] && this.team[i] === team) v += 1 / this.defs[this.type[i]].squadSize;
    }
    return v;
  }

  speedFraction(i: number): number {
    return Math.max(0, 1 - this.defs[this.type[i]].slowPerEnemy * this.tuning.slowdown * this.engaged[i]);
  }

  inspect(i: number): Inspection {
    const def = this.defs[this.type[i]];
    return {
      id: i, type: this.type[i], team: this.team[i], alive: this.alive[i] === 1,
      hp: Math.max(0, this.hp[i]), maxHp: def.health, engaged: this.engaged[i],
      tolerance: this.toleranceOf(def), speedFraction: this.speedFraction(i),
      reason: this.reason[i], target: this.target[i],
    };
  }

  /** A fingerprint of the full visible state, for determinism checks. */
  hash(): number {
    const bytes = new Uint32Array(this.x.buffer);
    let h = 2166136261;
    const mix = (v: number) => { h = Math.imul(h ^ v, 16777619); };
    for (const v of bytes) mix(v);
    for (const v of new Uint32Array(this.y.buffer)) mix(v);
    for (const v of new Uint32Array(this.hp.buffer)) mix(v);
    return h >>> 0;
  }

  step(): void {
    this.buildGrid();
    this.countEngaged();
    if (this.tick % 8 === 0) {
      for (const t of [0, 1]) {
        this.maps[t].update(this, t, this.tuning.congestion, false);
        if (this.hasHunters[t] && this.shooters[1 - t] > 0) this.huntMaps[t].update(this, t, this.tuning.congestion, true);
      }
    }
    this.decide();
    this.attack();
    this.move();
    this.separate();
    this.tick++;
  }

  private random(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) | 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private col(x: number): number {
    return Math.min(this.cols - 1, Math.max(0, Math.floor((x + ARENA_X) / CELL)));
  }

  private row(y: number): number {
    return Math.min(this.rows - 1, Math.max(0, Math.floor((y + ARENA_Y) / CELL)));
  }

  private buildGrid(): void {
    const { cellStart, cellFill, cols } = this;
    cellStart.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (this.alive[i]) cellStart[this.row(this.y[i]) * cols + this.col(this.x[i]) + 1]++;
    }
    for (let c = 1; c < cellStart.length; c++) cellStart[c] += cellStart[c - 1];
    cellFill.set(cellStart.subarray(0, cellFill.length));
    for (let i = 0; i < this.n; i++) {
      if (this.alive[i]) this.cellItems[cellFill[this.row(this.y[i]) * cols + this.col(this.x[i])]++] = i;
    }
  }

  private countEngaged(): void {
    this.engaged.fill(0);
    this.attackers.fill(0);
    this.aimed.fill(0);
    for (const c of this.cellTeam) c.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const t = this.target[i];
      if (t >= 0 && this.alive[t]) (this.defs[this.type[i]].projectile > 0 ? this.aimed : this.attackers)[t]++;
      this.cellTeam[this.team[i]][this.row(this.y[i]) * this.cols + this.col(this.x[i])]++;
      const ri = this.defs[this.type[i]].radius;
      const range = ri + ENGAGE_RANGE + this.maxRadius;
      this.eachCell(this.x[i], this.y[i], range, (j) => {
        if (this.team[j] === this.team[i]) return;
        const reach = ri + ENGAGE_RANGE + this.radius[j];
        const dx = this.x[j] - this.x[i];
        const dy = this.y[j] - this.y[i];
        if (dx * dx + dy * dy <= reach * reach) this.engaged[i]++;
      });
      if (this.engaged[i] > 0 && !this.defs[this.type[i]].hunter) this.joined[this.team[i]] = true;
    }
  }

  private eachCell(x: number, y: number, range: number, visit: (j: number) => void): void {
    const c0 = this.col(x - range), c1 = this.col(x + range);
    const r0 = this.row(y - range), r1 = this.row(y + range);
    for (let r = r0; r <= r1; r++) {
      const end = this.cellStart[r * this.cols + c1 + 1];
      for (let k = this.cellStart[r * this.cols + c0]; k < end; k++) visit(this.cellItems[k]);
    }
  }

  /** Late in a stalemate everyone gradually accepts more danger. */
  private toleranceOf(def: UnitDef): number {
    return def.tolerance + this.tuning.boldness + Math.max(0, this.seconds - STALEMATE_START) * 0.2;
  }

  private decide(): void {
    this.decided.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i] || (this.tick + i) % DECIDE_EVERY !== 0) continue;
      // Those standing by without an enemy on them think half as often.
      if (this.engaged[i] === 0 && this.option[i] === 0 && this.tick > 0 && (this.tick + i) % (DECIDE_EVERY * 2) !== 0) continue;
      this.decideOne(i);
      this.decided[i] = 1;
    }
    // Everyone chose from the same state; only now do the choices take effect.
    for (let i = 0; i < this.n; i++) {
      if (!this.decided[i]) continue;
      const o = this.nextOption[i];
      this.hold[i] = o === this.option[i] ? this.hold[i] - DECIDE_EVERY : Math.round(this.tuning.commitment * TICKS_PER_SECOND);
      this.option[i] = o;
      this.moveX[i] = DIR_X[o];
      this.moveY[i] = DIR_Y[o];
      this.reason[i] = this.nextReason[i];
      this.target[i] = this.nextTarget[i];
      this.retreating[i] = this.reason[i] === Reason.BackingOffSurrounded || this.reason[i] === Reason.BackingOffOutnumbered ? 1 : 0;
      this.fled[i] = this.retreating[i] ? this.fled[i] + DECIDE_EVERY : Math.max(0, this.fled[i] - 1);
    }
  }

  private decideOne(i: number): void {
    const { x, y, foes, foeX, foeY, foeR, foeThreat, foeFaceX, foeFaceY, allyX, allyY, allyR, fleeX, fleeY, fleeR, tuning } = this;
    const def = this.defs[this.type[i]];
    const px = x[i], py = y[i], me = this.team[i], radius = def.radius, sight = def.sight;
    const stepLength = 0.5 + radius;
    const allyReach = def.allySpacing + stepLength;
    const ranged = def.projectile > 0;
    let nf = 0, na = 0, nr = 0, company = 0;
    // Approaching enemies: total threat and how it changes with each metre moved.
    let looming = 0, loomX = 0, loomY = 0;

    const range = sight + radius + this.maxRadius;
    const c0 = this.col(px - range), c1 = this.col(px + range);
    const r0 = this.row(py - range), r1 = this.row(py + range);
    for (let r = r0; r <= r1; r++) {
      const end = this.cellStart[r * this.cols + c1 + 1];
      for (let k = this.cellStart[r * this.cols + c0]; k < end; k++) {
        const j = this.cellItems[k];
        if (j === i) continue;
        const dx = x[j] - px, dy = y[j] - py;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const jr = this.radius[j];
        const gap = dist - radius - jr;
        if (this.team[j] !== me) {
          if (gap >= sight || nf >= MAX_NEAR) continue;
          // An enemy busy with somebody else is less of a threat.
          const threat = this.defs[this.type[j]].menace * (this.target[j] >= 0 && this.target[j] !== i ? 0.5 : 1);
          if (gap > 0) {
            looming += threat * (1 - gap / sight);
            loomX += (threat * dx) / (dist * sight);
            loomY += (threat * dy) / (dist * sight);
          } else looming += threat;
          foes[nf] = j;
          foeX[nf] = dx; foeY[nf] = dy; foeR[nf] = radius + jr; foeThreat[nf] = threat;
          foeFaceX[nf] = this.faceX[j]; foeFaceY[nf] = this.faceY[j];
          nf++;
        } else if (gap < 3) {
          company++;
          if (gap < allyReach && na < MAX_NEAR) { allyX[na] = dx; allyY[na] = dy; allyR[na++] = radius + jr; }
          if (this.retreating[j] && !this.retreating[i] && nr < MAX_NEAR) {
            fleeX[nr] = dx + this.moveX[j] * 1.2; fleeY[nr] = dy + this.moveY[j] * 1.2; fleeR[nr++] = radius + jr;
          }
        }
      }
    }

    const target = ranged ? this.pickShot(i, def) : this.pickTarget(i, nf, def);
    const targetGap = target >= 0 ? this.gapTo(i, target) : Infinity;
    const tolerance = this.toleranceOf(def);
    const hunting = def.hunter && this.shooters[1 - me] > 0;
    // With no back line to hunt, riders let the front line meet the enemy first and then pick their moment.
    const biding = def.hunter && !hunting && !this.joined[me] && this.fighters[me] > 0 && nf === 0 && this.seconds < 20;
    const map = hunting ? this.huntMaps[me] : this.maps[me];
    const speedFraction = this.speedFraction(i);
    // How much to follow the shared map rather than walk straight at the target.
    // It knows about the allies in between; up close, the target matters more.
    const far = target < 0 ? 1 : ranged ? 0 : Math.min(1, Math.max(0, (targetGap - def.reach) / 1.5)) * 0.8;
    const tx = target >= 0 ? x[target] - px : 0, ty = target >= 0 ? y[target] - py : 0;
    const tr = target >= 0 ? radius + this.defs[this.type[target]].radius : 0;
    const comfortable = def.reach * (ranged ? 0.92 : 0.75);

    const nerve = Math.max(0, 1 - this.fled[i] / 80);
    const support = tolerance + company * 0.7;
    // Option 0 (standing still) comes first, so its dread can mute the pull forward for the rest.
    let resolve = 1;

    let best = -Infinity, bestOption = 0;
    let bestCrowd = 0, bestTrap = 0, bestFlank = 0, bestRoom = 0, bestSpace = 0;
    let stayCrowd = 0, stayTrap = 0, stayFlank = 0, stayRoom = 0, staySpace = 0;
    const urgent = this.engaged[i] > tolerance;

    for (let o = 0; o < OPTIONS; o++) {
      const sx = DIR_X[o] * stepLength, sy = DIR_Y[o] * stepLength;
      const cx = px + sx, cy = py + sy;
      if (cx < -ARENA_X || cx > ARENA_X || cy < -ARENA_Y || cy > ARENA_Y) continue;

      // 1. Progress towards a reachable enemy, or to shooting distance.
      let goal = far > 0 ? -map.sample(cx, cy) * far : 0;
      if (far < 1) {
        const dx = tx - sx, dy = ty - sy;
        goal -= Math.max(0, Math.sqrt(dx * dx + dy * dy) - tr - comfortable) * (1 - far);
      }
      goal *= biding ? 0 : tuning.aggression;

      // 2, 4, 5. Enemies: how many would be on me, whose side is open, how much escape room is left.
      let expected = 0, flank = 0, closeness = 0, sectors = 0;
      for (let k = 0; k < nf; k++) {
        const dx = foeX[k] - sx, dy = foeY[k] - sy;
        const near = foeR[k] + 3;
        const d2 = dx * dx + dy * dy;
        if (d2 >= near * near) continue;
        const dist = Math.sqrt(d2) + 1e-9;
        const gap = dist - foeR[k];
        if (gap < ENGAGE_RANGE + 0.5) {
          expected += foeThreat[k] * (gap < ENGAGE_RANGE ? 1 : (ENGAGE_RANGE + 0.5 - gap) * 2);
          const behind = (dx * foeFaceX[k] + dy * foeFaceY[k]) / dist;
          if (behind > flank) flank = behind;
        }
        closeness += gap > 0 ? 1 - gap / 3 : 1;
        sectors |= 1 << sectorOf(dx, dy);
      }
      const over = Math.max(0, expected - tolerance);
      // Looking further ahead: more enemies closing in than I and the allies beside me can take.
      const ahead = looming + loomX * sx + loomY * sy;
      const dread = Math.max(0, ahead - support) * tuning.foresight * nerve * def.caution;
      if (o === 0) resolve = 1 / (1 + dread * 2);
      const crowd = -over * tuning.crowdFear - dread;
      const trapped = closeness > 0 ? Math.max(0, 0.5 - freeArc(sectors)) * Math.min(1, closeness / 2) : 0;
      const trap = -trapped * tuning.surroundFear * def.caution;
      const flankScore = flank * tuning.flanking * def.flanking;

      // 3, 6. Allies: spacing, and getting out of the way of those backing off.
      let space = 0, room = 0;
      for (let k = 0; k < na; k++) {
        const dx = allyX[k] - sx, dy = allyY[k] - sy;
        const near = allyR[k] + def.allySpacing;
        const d2 = dx * dx + dy * dy;
        if (d2 >= near * near) continue;
        const q = 1 - Math.max(-0.3, Math.sqrt(d2) - allyR[k]) / def.allySpacing;
        space -= q * q * tuning.spacing;
      }
      for (let k = 0; k < nr; k++) {
        const dx = fleeX[k] - sx, dy = fleeY[k] - sy;
        const e = Math.sqrt(dx * dx + dy * dy) - fleeR[k];
        if (e < 0.5) room -= (0.5 - Math.max(-0.5, e)) * tuning.makeRoom;
      }

      let score = goal * resolve + crowd + trap + flankScore + space + room;
      if (o === 0) score += 0.12;
      if (o === this.option[i]) score += this.hold[i] > 0 && !urgent ? 0.5 : 0.1;
      score += this.random() * 0.02;

      if (o === 0) {
        stayCrowd = crowd; stayTrap = trap; stayFlank = flankScore; stayRoom = room; staySpace = space;
      }
      if (score > best) {
        best = score; bestOption = o;
        bestCrowd = crowd; bestTrap = trap; bestFlank = flankScore; bestRoom = room; bestSpace = space;
      }
    }

    this.nextOption[i] = bestOption;
    this.nextTarget[i] = target;
    this.nextReason[i] = this.explain(i, target, bestOption, speedFraction, nf, hunting, {
      crowd: bestCrowd - stayCrowd, trap: bestTrap - stayTrap, flank: bestFlank - stayFlank,
      room: bestRoom - stayRoom, space: bestSpace - staySpace,
    });
  }

  /** Names the consideration that most favoured the chosen step over standing still. */
  private explain(
    i: number, target: number, option: number, speedFraction: number, nf: number, hunting: boolean,
    gain: { crowd: number; trap: number; flank: number; room: number; space: number },
  ): number {
    if (speedFraction <= 0) return Reason.Pinned;
    const def = this.defs[this.type[i]];
    const inReach = target >= 0 && this.gapTo(i, target) <= def.reach;
    const attacking = def.projectile > 0 ? Reason.Shooting : Reason.Fighting;
    if (option === 0) return inReach ? attacking : nf > 0 || target >= 0 || def.hunter ? Reason.Waiting : Reason.Advancing;
    const dx = DIR_X[option], dy = DIR_Y[option];
    let away = 0;
    for (let k = 0; k < nf; k++) {
      const j = this.foes[k];
      const ex = this.x[i] - this.x[j], ey = this.y[i] - this.y[j];
      away += (ex * dx + ey * dy) / (ex * ex + ey * ey + 0.5);
    }
    const top = Math.max(gain.crowd, gain.trap, gain.flank, gain.room, gain.space);
    if (away > 0 && top > 0.15) {
      if (top === gain.trap) return Reason.BackingOffSurrounded;
      if (top === gain.crowd) return Reason.BackingOffOutnumbered;
    }
    if (top > 0.15 && top === gain.room) return Reason.MakingRoom;
    if (top > 0.15 && top === gain.flank) return Reason.Flanking;
    if (inReach) return attacking;
    if (hunting && target < 0) return Reason.Hunting;
    if (top > 0.3 && top === gain.space) return Reason.KeepingSpacing;
    // Moving across or away from the nearest enemy while still out of reach means taking the long way round.
    let nearest = -1, nearestGap = Infinity;
    for (let k = 0; k < nf; k++) {
      const gap = this.gapTo(i, this.foes[k]);
      if (gap < nearestGap) { nearestGap = gap; nearest = this.foes[k]; }
    }
    if (nearest >= 0 && nearestGap > 1.5) {
      const ex = this.x[nearest] - this.x[i], ey = this.y[nearest] - this.y[i];
      if (ex * dx + ey * dy < 0.6 * Math.sqrt(ex * ex + ey * ey)) return Reason.FlowingAround;
    }
    return target >= 0 ? Reason.Closing : Reason.Advancing;
  }

  private gapTo(i: number, j: number): number {
    const dx = this.x[i] - this.x[j], dy = this.y[i] - this.y[j];
    return Math.sqrt(dx * dx + dy * dy) - this.radius[i] - this.radius[j];
  }

  /** Nearest enemy with room around it; sticks with the current one unless another is clearly better. */
  private pickTarget(i: number, nf: number, def: UnitDef): number {
    let best = -1, bestCost = Infinity;
    const hunting = def.hunter && this.shooters[1 - this.team[i]] > 0;
    for (let k = 0; k < nf; k++) {
      const j = this.foes[k];
      const jd = this.defs[this.type[j]];
      const gap = this.gapTo(i, j);
      // Hunters ride past fighters as long as there is a back line to reach, unless caught up with one.
      if (hunting && jd.projectile === 0 && gap > def.reach) continue;
      const current = j === this.target[i];
      const slots = 3 + Math.floor(jd.radius * 6);
      const others = this.attackers[j] - (current ? 1 : 0);
      if (others >= slots && gap > def.reach) continue;
      const dist = gap + def.radius + jd.radius;
      const behind = ((this.x[j] - this.x[i]) * this.faceX[j] + (this.y[j] - this.y[i]) * this.faceY[j]) / dist;
      const cost = gap + others * 0.4 - Math.max(0, behind) * def.flanking * this.tuning.flanking - (current ? 1 : 0);
      if (cost < bestCost) { bestCost = cost; best = j; }
    }
    return best;
  }

  /** Archers want a near target others have not already doomed; wizards want the thickest crowd. */
  private pickShot(i: number, def: UnitDef): number {
    const old = this.target[i];
    const valid = old >= 0 && this.alive[old] === 1 && this.gapTo(i, old) <= def.reach;
    // Looking over everyone in range is slow, so keep a good target for about a second.
    if (valid && (Math.floor(this.tick / DECIDE_EVERY) + i) % 5 !== 0) return old;
    const crowds = this.cellTeam[1 - this.team[i]];
    let best = -1, bestCost = Infinity;
    this.eachCell(this.x[i], this.y[i], def.reach + def.radius + this.maxRadius, (j) => {
      if (this.team[j] === this.team[i]) return;
      const gap = this.gapTo(i, j);
      if (gap > def.reach) return;
      let cost: number;
      if (def.blast > 0) {
        cost = gap * 0.3 - 3 * Math.min(8, crowds[this.row(this.y[j]) * this.cols + this.col(this.x[j])]);
      } else {
        const doomed = ((this.aimed[j] - (j === old ? 1 : 0)) * def.damage) / this.hp[j];
        cost = gap + 8 * Math.max(0, doomed - 1);
      }
      if (j === old) cost -= 2;
      if (cost < bestCost) { bestCost = cost; best = j; }
    });
    return best;
  }

  private attack(): void {
    this.damage.fill(0);
    this.landShots();
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const def = this.defs[this.type[i]];
      if (this.cooldown[i] > 0) this.cooldown[i]--;
      if (this.rooted[i] > 0) this.rooted[i]--;
      if (this.strikeIn[i] >= 0) {
        if (this.strikeIn[i]-- === 0) this.strike(i, def);
        continue;
      }
      const t = this.target[i];
      if (t < 0 || !this.alive[t] || this.cooldown[i] > 0) continue;
      // Someone getting away does not stop to swing, unless it can barely move anyway.
      if (this.retreating[i] && this.speedFraction(i) > 0.45) continue;
      if (this.gapTo(i, t) > def.reach) continue;
      this.strikeIn[i] = Math.round(def.windup * TICKS_PER_SECOND);
      this.rooted[i] = Math.round((def.windup + def.recovery) * TICKS_PER_SECOND);
      // Shooting with an enemy in your face takes twice as long.
      const harried = def.projectile > 0 && this.engaged[i] > 0 ? 2 : 1;
      this.cooldown[i] = Math.round(def.attackEvery * harried * TICKS_PER_SECOND);
    }
    for (let i = 0; i < this.n; i++) {
      if (this.damage[i] === 0 || !this.alive[i]) continue;
      this.hp[i] -= this.damage[i];
      if (this.hp[i] <= 0) {
        this.alive[i] = 0;
        this.living[this.team[i]]--;
        const def = this.defs[this.type[i]];
        if (def.projectile > 0) this.shooters[this.team[i]]--;
        else if (!def.hunter) this.fighters[this.team[i]]--;
      }
    }
  }

  private landShots(): void {
    for (const s of this.shots) {
      const def = this.defs[s.type];
      if (def.blast === 0 && this.alive[s.target] && this.tick <= s.end) { s.x1 = this.x[s.target]; s.y1 = this.y[s.target]; }
      if (this.tick !== s.end) continue;
      if (def.blast === 0) {
        if (this.alive[s.target]) this.damage[s.target] += def.damage;
        continue;
      }
      this.eachCell(s.x1, s.y1, def.blast + this.maxRadius, (j) => {
        if (this.team[j] === s.team) return;
        const reach = def.blast + this.defs[this.type[j]].radius;
        const dx = this.x[j] - s.x1, dy = this.y[j] - s.y1;
        if (dx * dx + dy * dy <= reach * reach) this.damage[j] += def.damage;
      });
    }
    // Landed shots linger briefly so the impact can be drawn.
    if (this.tick % 5 === 0) this.shots = this.shots.filter((s) => s.end + SHOT_LINGER > this.tick);
  }

  private strike(i: number, def: UnitDef): void {
    const t = this.target[i];
    if (def.projectile > 0) {
      if (t < 0 || !this.alive[t]) return;
      const flight = Math.max(1, Math.round((this.gapTo(i, t) / def.projectile) * TICKS_PER_SECOND));
      this.shots.push({
        x0: this.x[i], y0: this.y[i], x1: this.x[t], y1: this.y[t],
        start: this.tick, end: this.tick + flight, target: t, type: this.type[i], team: this.team[i],
      });
      return;
    }
    let hits = 0;
    if (t >= 0 && this.alive[t] && this.gapTo(i, t) <= def.reach + 0.4) {
      this.damage[t] += def.damage;
      hits = 1;
    }
    if (def.sweep <= 1) return;
    this.eachCell(this.x[i], this.y[i], def.radius + def.reach + this.maxRadius, (j) => {
      if (hits >= def.sweep || j === t || this.team[j] === this.team[i]) return;
      if (this.gapTo(i, j) > def.reach) return;
      const dx = this.x[j] - this.x[i], dy = this.y[j] - this.y[i];
      if (dx * this.faceX[i] + dy * this.faceY[i] < 0) return;
      this.damage[j] += def.damage;
      hits++;
    });
  }

  private move(): void {
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const def = this.defs[this.type[i]];
      const fraction = this.speedFraction(i);
      if (this.rooted[i] === 0 && this.option[i] !== 0) {
        const step = def.speed * fraction * DT;
        this.x[i] += this.moveX[i] * step;
        this.y[i] += this.moveY[i] * step;
        this.travelled[i] += step;
      }
      // Face the target when there is one, otherwise the direction of travel. Crowding slows turning.
      let wx = this.moveX[i], wy = this.moveY[i];
      const t = this.target[i];
      if (t >= 0 && this.alive[t]) { wx = this.x[t] - this.x[i]; wy = this.y[t] - this.y[i]; }
      const wl = Math.sqrt(wx * wx + wy * wy);
      if (wl < 1e-6) continue;
      const turn = 0.25 * Math.max(0.15, fraction);
      let fx = this.faceX[i] + (wx / wl) * turn, fy = this.faceY[i] + (wy / wl) * turn;
      const fl = Math.sqrt(fx * fx + fy * fy);
      // Exactly opposite: turn sideways instead of stalling.
      if (fl < 0.76) { fx -= this.faceY[i] * turn; fy += this.faceX[i] * turn; }
      const l = Math.sqrt(fx * fx + fy * fy) || 1;
      this.faceX[i] = fx / l;
      this.faceY[i] = fy / l;
    }
  }

  private separate(): void {
    const { x, y, pushX, pushY } = this;
    for (let pass = 0; pass < 2; pass++) {
      this.buildGrid();
      pushX.fill(0);
      pushY.fill(0);
      for (let i = 0; i < this.n; i++) {
        if (!this.alive[i]) continue;
        const def = this.defs[this.type[i]];
        const mi = this.massOf(i, def);
        const range = def.radius + this.maxRadius;
        const c0 = this.col(x[i] - range), c1 = this.col(x[i] + range);
        const r0 = this.row(y[i] - range), r1 = this.row(y[i] + range);
        for (let r = r0; r <= r1; r++) {
          const end = this.cellStart[r * this.cols + c1 + 1];
          for (let k = this.cellStart[r * this.cols + c0]; k < end; k++) {
            const j = this.cellItems[k];
            if (j === i) continue;
            const min = def.radius + this.radius[j];
            let dx = x[i] - x[j], dy = y[i] - y[j];
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            let d = Math.sqrt(d2);
            if (d < 1e-6) { dx = i < j ? 1 : -1; dy = 0; d = 1; }
            const mj = this.massOf(j, this.defs[this.type[j]]);
            const share = (min - Math.min(d, min)) * 0.5 * (mj / (mi + mj));
            pushX[i] += (dx / d) * share;
            pushY[i] += (dy / d) * share;
          }
        }
      }
      for (let i = 0; i < this.n; i++) {
        if (!this.alive[i]) continue;
        x[i] = Math.min(ARENA_X, Math.max(-ARENA_X, x[i] + clamp(pushX[i], 0.15)));
        y[i] = Math.min(ARENA_Y, Math.max(-ARENA_Y, y[i] + clamp(pushY[i], 0.15)));
      }
    }
  }

  /** Units planted for a swing are harder to shove. */
  private massOf(i: number, def: UnitDef): number {
    return this.rooted[i] > 0 ? def.mass * 3 : def.mass;
  }
}

function clamp(v: number, limit: number): number {
  return v > limit ? limit : v < -limit ? -limit : v;
}

/** Direction to a sector index without trigonometry. */
function sectorOf(dx: number, dy: number): number {
  const p = dx / (Math.abs(dx) + Math.abs(dy) + 1e-12);
  const a = dy >= 0 ? 1 - p : 3 + p; // 0..4 around the circle
  return Math.min(SECTORS - 1, Math.floor((a / 4) * SECTORS));
}

/** Largest run of enemy-free directions (clear bits), as a fraction of the full circle. */
function freeArc(sectors: number): number {
  if (sectors === 0) return 1;
  let run = 0, longest = 0;
  for (let s = 0; s < SECTORS * 2; s++) {
    run = sectors & (1 << (s & (SECTORS - 1))) ? 0 : run + 1;
    if (run > longest) longest = run;
  }
  return longest / SECTORS;
}
