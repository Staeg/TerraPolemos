import type { Ability } from './abilities.ts';

/** Troop definitions. Distances in metres, times in seconds. */
export interface Attack {
  damage: number;
  /** Time between the start of one attack and the next. */
  attackEvery: number;
  /** Rooted from the start of the swing until windup + recovery has passed. */
  windup: number;
  recovery: number;
  /** Edge-to-edge distance at which a swing can start. */
  reach: number;
  /** Most enemies one swing can hit. */
  sweep: number;
  /** Projectile speed in m/s; 0 for melee. */
  projectile: number;
  /** Radius of the explosion where a projectile lands; 0 hits only the target. */
  blast: number;
  /** The explosion burns the attacker's own side too. */
  friendlyFire?: boolean;
  /** Who it can reach. Unless stated, melee fighters on the ground reach only the ground, everyone else reaches both. */
  hits?: 'ground' | 'air' | 'both';
}

export interface UnitDef extends Attack {
  id: string;
  name: string;
  temperament: string;
  squadSize: number;
  /** Spacing between bodies when the squad spawns. */
  formation: number;
  health: number;
  speed: number;
  radius: number;
  mass: number;
  /** Movement lost per engaged enemy. Deliberately uncapped: enough enemies means no movement. */
  slowPerEnemy: number;
  /** Engaged enemies this unit accepts before it wants to back off. */
  tolerance: number;
  /** Preferred edge-to-edge gap to allies. */
  allySpacing: number;
  /** How strongly it is drawn to enemies' sides and backs. */
  flanking: number;
  /** How strongly it avoids losing its escape room. 0 = does not care. */
  caution: number;
  /** How far it notices enemies when judging danger and choosing melee targets. */
  sight: number;
  /** How dangerous it looks to an enemy standing next to it. */
  menace: number;
  /** Where it belongs in a sensible line-up. */
  post: 'front' | 'back' | 'wing';
  /** Flies over troops on the ground; only other fliers and ranged attacks can hit it. */
  flying?: boolean;
  /** How strongly it keeps out of range of enemy shooters while others do the fighting. */
  shy?: number;
  /** Pull towards each extra enemy it can be engaged with, up to its tolerance. */
  relish?: number;
  /** Used against anyone its main attack cannot reach at the moment. */
  sidearm?: Attack;
  abilities?: Ability[];
  /** Only appears through abilities: cannot be bought, is worth nothing at the end, and leaves no corpse. */
  summoned?: boolean;
}

export const SOLDIER = 0;
export const TROLL = 1;
export const ARCHER = 2;
export const WIZARD = 3;
export const RIDER = 4;
export const NECROMANCER = 5;
export const PRIEST = 6;
export const BERSERKER = 7;
export const STRIDER = 8;
export const DRAGON = 9;
export const IMP = 10;
export const GARGOYLE = 11;
export const TITAN = 12;
export const WITCH = 13;
export const SKELETON = 14;

export const UNITS: UnitDef[] = [
  {
    id: 'soldier', name: 'Soldier',
    temperament: 'Steady: takes on two enemies at once, backs off before being surrounded.',
    squadSize: 24, formation: 1.3, health: 190, damage: 6.5, attackEvery: 1, windup: 0.3, recovery: 0.2,
    reach: 0.8, sweep: 1, speed: 4.2, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 2, allySpacing: 0.6, flanking: 1, caution: 1,
    sight: 5, menace: 1, projectile: 0, blast: 0, post: 'front',
  },
  {
    id: 'troll', name: 'Troll',
    temperament: 'Reckless: wades into crowds and wants open space around itself.',
    squadSize: 3, formation: 3.2, health: 961, damage: 40, attackEvery: 1.5, windup: 0.45, recovery: 0.3,
    reach: 1.5, sweep: 2, speed: 3.8, radius: 0.95, mass: 12, slowPerEnemy: 0.04,
    tolerance: 8, allySpacing: 2, flanking: 0.2, caution: 0.1,
    sight: 5, menace: 1, projectile: 0, blast: 0, post: 'front',
  },
  {
    id: 'archer', name: 'Archer',
    temperament: 'Cautious: shoots single targets from afar and backs away from anyone who gets close.',
    squadSize: 14, formation: 1.7, health: 23, damage: 30, attackEvery: 2.1, windup: 0.4, recovery: 0.2,
    reach: 16.7, sweep: 1, speed: 1.8, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 0.9, flanking: 0, caution: 1.2,
    sight: 8, menace: 0.4, projectile: 32, blast: 0, post: 'back',
  },
  {
    id: 'wizard', name: 'Wizard',
    temperament: 'Fearful: hurls blasts at the thickest crowd and flees from danger early.',
    squadSize: 6, formation: 2.4, health: 30, damage: 30, attackEvery: 3, windup: 0.7, recovery: 0.4,
    reach: 20, sweep: 1, speed: 2.8, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 1.5, flanking: 0, caution: 1.6,
    sight: 9, menace: 0.3, projectile: 16, blast: 2.8, post: 'back',
  },
  {
    id: 'rider', name: 'Wolf rider',
    temperament: 'Opportunist: fast, strikes at exposed sides, and gets bogged down once enemies close in.',
    squadSize: 10, formation: 2, health: 177, damage: 23.8, attackEvery: 1, windup: 0.25, recovery: 0.15,
    reach: 0.9, sweep: 1, speed: 7, radius: 0.55, mass: 2.5, slowPerEnemy: 0.5,
    tolerance: 1, allySpacing: 1.3, flanking: 2, caution: 1,
    sight: 6, menace: 1, projectile: 0, blast: 0, post: 'wing',
  },
  {
    id: 'necromancer', name: 'Necromancer',
    temperament: 'Patient: stays behind the fighting and raises skeletons from the fallen of both sides.',
    squadSize: 5, formation: 2.4, health: 95, damage: 16, attackEvery: 2, windup: 0.5, recovery: 0.3,
    reach: 15, sweep: 1, speed: 2.8, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 1.5, flanking: 0, caution: 1.5,
    sight: 9, menace: 0.3, projectile: 18, blast: 0, post: 'back',
    abilities: [{
      name: 'Raise dead',
      on: 'timer', every: 2.2, do: { kind: 'raise', unit: 'skeleton', range: 16, limit: 5 },
    }],
  },
  {
    id: 'priest', name: 'Priest',
    temperament: 'Gentle: keeps to the back and mends the most wounded ally with every attack.',
    squadSize: 6, formation: 2.2, health: 53, damage: 5.8, attackEvery: 1.15, windup: 0.5, recovery: 0.3,
    reach: 17, sweep: 1, speed: 2.8, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 1.3, flanking: 0, caution: 1.4,
    sight: 9, menace: 0.3, projectile: 22, blast: 0, post: 'back',
    abilities: [{
      name: 'Mend',
      on: 'attack', do: { kind: 'heal', amount: 45, range: 22 },
    }],
  },
  {
    id: 'berserker', name: 'Berserker',
    temperament: 'Frenzied: dives into the thick of it and swings faster with every hit it takes.',
    squadSize: 14, formation: 1.7, health: 199, damage: 11, attackEvery: 1, windup: 0.25, recovery: 0.15,
    reach: 0.9, sweep: 1, speed: 4.8, radius: 0.4, mass: 1.3, slowPerEnemy: 0.1,
    tolerance: 6, allySpacing: 0.9, flanking: 0.2, caution: 0, relish: 0.5,
    sight: 6, menace: 1, projectile: 0, blast: 0, post: 'front',
    abilities: [{
      name: 'Frenzy',
      on: 'struck', do: { kind: 'status', status: 'frenzied', to: 'self', amount: 0.08, max: 1.5, seconds: Infinity },
    }],
  },
  {
    id: 'strider', name: 'Strider',
    temperament: 'Poised: unmatched one against one, throws knives on the way in, and hates being surrounded.',
    squadSize: 8, formation: 2.1, health: 160, damage: 17.4, attackEvery: 1, windup: 0.25, recovery: 0.15,
    reach: 1, sweep: 1, speed: 4.6, radius: 0.38, mass: 1, slowPerEnemy: 0.17,
    tolerance: 2, allySpacing: 1.2, flanking: 0.4, caution: 0.8,
    sight: 6, menace: 1, projectile: 0, blast: 0, post: 'front',
    sidearm: { damage: 10, attackEvery: 1.8, windup: 0.3, recovery: 0.1, reach: 11, sweep: 1, projectile: 24, blast: 0 },
    abilities: [{
      name: 'Duelist',
      on: 'always', do: { kind: 'dodge', chance: 0.8, arc: 90 },
    }],
  },
  {
    id: 'dragon', name: 'Dragon',
    temperament: 'Heedless: flies over the battle and burns whoever is below, friend or foe.',
    squadSize: 1, formation: 4, health: 800, damage: 25.5, attackEvery: 2, windup: 0.5, recovery: 0.3,
    reach: 5, sweep: 1, speed: 4.2, radius: 1.5, mass: 15, slowPerEnemy: 0.03,
    tolerance: 10, allySpacing: 2.5, flanking: 0, caution: 0,
    sight: 8, menace: 2, projectile: 20, blast: 3, friendlyFire: true, post: 'front', flying: true,
  },
  {
    id: 'imp', name: 'Imp',
    temperament: 'Sly: flits around enemy shooters\' range and pounces on whoever is not covered by them.',
    squadSize: 16, formation: 1.5, health: 50, damage: 6.4, attackEvery: 1, windup: 0.2, recovery: 0.1,
    reach: 0.8, sweep: 1, speed: 8.4, radius: 0.3, mass: 0.5, slowPerEnemy: 0.1,
    tolerance: 2, allySpacing: 0.6, flanking: 0.8, caution: 0.8, shy: 3,
    sight: 7, menace: 0.5, projectile: 0, blast: 0, post: 'wing', flying: true,
  },
  {
    id: 'gargoyle', name: 'Gargoyle',
    temperament: 'Relentless: hunts fliers, and drops like a stone on the enemy once the sky is clear.',
    squadSize: 6, formation: 2.2, health: 231, damage: 46, attackEvery: 1, windup: 0.25, recovery: 0.15,
    reach: 1, sweep: 1, speed: 7, radius: 0.55, mass: 3, slowPerEnemy: 0.08,
    tolerance: 4, allySpacing: 1, flanking: 0.3, caution: 0.3,
    sight: 9, menace: 1, projectile: 0, blast: 0, hits: 'air', post: 'wing', flying: true,
    abilities: [{
      name: 'Divebomb',
      on: 'timer', every: 9, do: { kind: 'dive', range: 12, damage: 13.2, radius: 3, stun: 4.25, fall: 0.6, grounded: 7.5 },
    }],
  },
  {
    id: 'titan', name: 'Titan',
    temperament: 'Immovable: hits softly, soaks up everything, and draws enemy shots away from those around it.',
    squadSize: 1, formation: 5, health: 6950, damage: 39, attackEvery: 2, windup: 0.6, recovery: 0.4,
    reach: 1.8, sweep: 4, speed: 3.6, radius: 1.3, mass: 40, slowPerEnemy: 0.02,
    tolerance: 14, allySpacing: 1.5, flanking: 0, caution: 0,
    sight: 6, menace: 1, projectile: 0, blast: 0, post: 'front',
    abilities: [{
      name: 'Draw fire',
      on: 'always', do: { kind: 'drawFire', range: 9 },
    }],
  },
  {
    id: 'witch', name: 'Witch',
    temperament: 'Spiteful: hexes the hardest hitters from afar and slips away when chased.',
    squadSize: 9, formation: 2, health: 95, damage: 11, attackEvery: 1.6, windup: 0.5, recovery: 0.3,
    reach: 20, sweep: 1, speed: 2.8, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 1.3, flanking: 0, caution: 1.4,
    sight: 9, menace: 0.3, projectile: 20, blast: 0, post: 'back',
    abilities: [{
      name: 'Curse',
      on: 'hit', do: { kind: 'status', status: 'cursed', to: 'other', amount: 0.5, max: 0.5, seconds: 8 },
    }],
  },
  {
    id: 'skeleton', name: 'Skeleton',
    temperament: 'Mindless: walks at the nearest enemy.',
    squadSize: 24, formation: 1.3, health: 120, damage: 12.5, attackEvery: 1.2, windup: 0.3, recovery: 0.2,
    reach: 0.8, sweep: 1, speed: 3.6, radius: 0.33, mass: 0.8, slowPerEnemy: 0.17,
    tolerance: 6, allySpacing: 0.5, flanking: 0, caution: 0,
    sight: 5, menace: 0.6, projectile: 0, blast: 0, post: 'front', summoned: true,
  },
];

/** 'Soldiers', 'Witches'. */
export const plural = (u: UnitDef) => u.name + (/(ch|s|x)$/.test(u.name) ? 'es' : 's');

/** Everything that can be bought. Positions match UNITS, so an index means the same in both. */
export const ROSTER = UNITS.filter((u) => !u.summoned);
