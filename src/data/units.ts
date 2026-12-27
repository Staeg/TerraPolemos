/** Troop definitions. Distances in metres, times in seconds. */
export interface UnitDef {
  id: string;
  name: string;
  temperament: string;
  squadSize: number;
  /** Spacing between bodies when the squad spawns. */
  formation: number;
  health: number;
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
  /** Projectile speed in m/s; 0 for melee troops. */
  projectile: number;
  /** Radius of the explosion where a projectile lands; 0 hits only the target. */
  blast: number;
  /** Rides around the fighting to reach archers and wizards. */
  hunter: boolean;
}

export const SOLDIER = 0;
export const TROLL = 1;
export const ARCHER = 2;
export const WIZARD = 3;
export const RIDER = 4;

export const UNITS: UnitDef[] = [
  {
    id: 'soldier', name: 'Soldier',
    temperament: 'Steady: takes on two enemies at once, backs off before being surrounded.',
    squadSize: 24, formation: 1.3, health: 160, damage: 7.6, attackEvery: 1, windup: 0.3, recovery: 0.2,
    reach: 0.8, sweep: 1, speed: 4.2, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 2, allySpacing: 0.6, flanking: 1, caution: 1,
    sight: 5, menace: 1, projectile: 0, blast: 0, hunter: false,
  },
  {
    id: 'troll', name: 'Troll',
    temperament: 'Reckless: wades into crowds and wants open space around itself.',
    squadSize: 3, formation: 3.2, health: 610, damage: 55, attackEvery: 1.5, windup: 0.45, recovery: 0.3,
    reach: 1.5, sweep: 2, speed: 3, radius: 0.95, mass: 12, slowPerEnemy: 0.04,
    tolerance: 8, allySpacing: 2, flanking: 0.2, caution: 0.1,
    sight: 5, menace: 1, projectile: 0, blast: 0, hunter: false,
  },
  {
    id: 'archer', name: 'Archer',
    temperament: 'Cautious: shoots single targets from afar and backs away from anyone who gets close.',
    squadSize: 14, formation: 1.7, health: 35, damage: 18.5, attackEvery: 1.5, windup: 0.4, recovery: 0.2,
    reach: 16, sweep: 1, speed: 2, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 0.9, flanking: 0, caution: 1.2,
    sight: 8, menace: 0.4, projectile: 32, blast: 0, hunter: false,
  },
  {
    id: 'wizard', name: 'Wizard',
    temperament: 'Fearful: hurls blasts at the thickest crowd and flees from danger early.',
    squadSize: 6, formation: 2.4, health: 45, damage: 26, attackEvery: 3, windup: 0.7, recovery: 0.4,
    reach: 20, sweep: 1, speed: 2.8, radius: 0.35, mass: 1, slowPerEnemy: 0.17,
    tolerance: 0, allySpacing: 1.5, flanking: 0, caution: 1.6,
    sight: 9, menace: 0.3, projectile: 16, blast: 2.7, hunter: false,
  },
  {
    id: 'rider', name: 'Wolf rider',
    temperament: 'Opportunist: rides around the fighting to hunt archers and wizards, avoids fair fights.',
    squadSize: 10, formation: 2, health: 118, damage: 22, attackEvery: 1, windup: 0.25, recovery: 0.15,
    reach: 0.9, sweep: 1, speed: 8.5, radius: 0.55, mass: 2.5, slowPerEnemy: 0.17,
    tolerance: 1, allySpacing: 0.9, flanking: 2, caution: 1,
    sight: 6, menace: 1, projectile: 0, blast: 0, hunter: true,
  },
];
