# TerraPolemos: playable slice plan

## 1. What we're building

A browser-based fantasy auto-battler. You buy squads, place them on a hex board, and watch every soldier decide for itself where to stand and whom to fight. Battles are deathmatches; armies grow over a match against an AI opponent.

**Done means:** a full match against the AI is playable from start to victory screen on GitHub Pages, with a varied roster of troops, a good-looking map, animated 3D models, and every required balance rule in section 6 passing.

**Not in the slice:** block arcs, terrain that affects movement, objectives, online play, unit upgrades, morale, mobile layout, sound beyond basic effects.

## 2. Decisions

From you:

- Five original troops: soldier, archer, wizard, troll, wolf rider (fast flanker)
- Nine more, built on a general ability system: necromancer, priest, berserker, strider, dragon, imp, gargoyle, titan, witch
- AI opponent
- Persistent armies: all squads return at full strength each round
- Every squad costs the same
- Engagement slowdown has no cap: enough enemies means zero movement
- Hex-based placement, no pathfinding terrain, last man standing

My assumptions (cheap to change unless noted):

| Topic | Assumption |
|---|---|
| "1 of each beats 4 of any one type" | With five types, this becomes 1 of each (5 squads) vs 5 squads of one type, so gold stays equal |
| Placement | Squads from earlier rounds are locked in place; only new squads can be moved. Adapting to what is already on the board is the strategy |
| Information | You see the enemy's earlier squads while placing, but not this round's purchases. The AI plays by the same rule |
| Blasts | Wizards spare their own side; dragons do not. A blast hits only the height it was aimed at: the ground or the air |
| Nobody left who can hit the enemy | That side gives up after 3s and counts as having no survivors, e.g. trolls against a lone dragon |
| Engagement range | 1m, measured between body edges, so large trolls work correctly |
| Slowdown | Affects movement only, not attack speed |
| Army size | About 50 per side at the start and 200-400 late; 1,000 per side is supported and performance-tested |

## 3. Technical design

**Stack:** TypeScript, Vite, Three.js, Vitest. GitHub Actions deploys to GitHub Pages.

```
src/sim/      battle simulation; no rendering or browser code
src/data/     troop stats, temperament, economy
src/match/    rounds, gold, player health, placement rules
src/ai/       opponent
src/render/   Three.js scene, crowds, effects
src/ui/       shop, placement, inspector, glossary
tools/        headless battle runner and balance reports
```

### Hexes on top, continuous space underneath

Hexes exist only during placement. When battle starts, each squad spawns in formation inside its hex, and soldiers then move freely in continuous coordinates. Moving on hexes would look robotic and make 1m engagement rules impossible.

- One squad fills one hex, 8m across
- Each side has 12 x 5 hexes (up to 60 squads), with neutral ground between
- A hidden square grid finds nearby units quickly; it has no effect on gameplay

### Simulation rules

- Fixed 20 ticks per second in a Web Worker; the renderer interpolates between ticks
- State lives in flat typed arrays
- Deterministic: seeded randomness, no wall-clock time, and no trigonometric functions, whose results can differ between browsers
- Everyone reads the same previous state before anyone moves, so neither side gains from update order
- Bodies are circles with mass. Overlaps are pushed apart; attacking units resist pushing

This allows the same code to run headless for balancing, and later for online play.

## 4. Individual behaviour

About 5 times a second (staggered between units), each soldier scores standing still plus 12 step directions and takes the best option.

**Each option is scored on:**

1. Progress towards a reachable enemy, or towards preferred range for archers and wizards
2. Expected engaged enemies compared with the unit's **tolerance**
3. Distance to allies compared with preferred spacing
4. Access to an enemy's exposed side or back
5. Escape room: the widest enemy-free angle, looking 5m ahead
6. Room for a nearby ally that is backing off

**Supporting rules:**

- **Commitment:** a choice holds for about 0.5s unless something urgent happens, which prevents dithering
- **Attacks root the attacker briefly**, so a unit that retreats early can get away
- **Making space:** a retreating unit signals allies behind it, who sidestep or swap forward
- **Shared opportunity map:** a coarse map of where enemies can still be reached, so back ranks flow around a full front instead of queueing
- **Stalemate guard:** after 90s, tolerance for danger rises steadily so everyone commits. At 180s, the side with more surviving value wins

Hits from the side or back carry no damage bonus yet (that belongs with block arcs). For now, being surrounded hurts through extra attackers and lost movement.

### Slowdown (settled in M1)

`speed = base x max(0, 1 - penalty x engaged enemies)`

Only about 6 same-sized bodies fit in contact around a soldier, so 10% each did not pin it: with 12 attackers it kept about 32% speed. At **17%** a ringed soldier is immobile, so soldiers now use 17%. Trolls stay at 4%. Wolf riders use **50%**: two engaged enemies stop one, so they strike hard but get bogged down in melee.

### Abilities

An ability is data on a unit (`src/data/abilities.ts`), not code for that unit. It pairs a trigger with an effect, and any unit can carry any number of them, so upgrades and enchantments can add, remove or change them.

| Trigger | When |
|---|---|
| `attack` | Every attack it makes |
| `hit` | Every enemy its attack hits |
| `struck` | Every hit it takes |
| `timer` | Every few seconds, once there is something to use it on |
| `always` | All the time |

| Effect | What it does |
|---|---|
| `status` | Puts cursed, frenzied or stunned on itself or the other unit, with an amount, a maximum and a duration |
| `heal` | Mends the ally in range that has lost the most health |
| `raise` | Turns the nearest corpse into another unit. Corpses of both sides count, each one once |
| `dive` | Drops on a cluster of enemies, damages and stuns them, then stays on the ground for a while |
| `dodge` | Chance to avoid attacks from within an arc in front |
| `drawFire` | Pulls aimed shots at nearby allies onto itself |

Curse and dodge add up: a cursed attacker (50%) facing a strider's front (80%) never hits. Blasts cannot be dodged. The text on the cards and in the glossary is generated from the numbers.

**Flying:** fliers pass over ground troops. Ground melee cannot hit them; other fliers and anything ranged can. Shooters prefer fliers slightly over ground targets.

## 5. Troops

Balanced values (`src/data/units.ts` is the source of truth). Every squad costs 100 gold.

| Troop | Per squad | Health | Attack | Range | Speed | Temperament |
|---|---:|---:|---|---:|---:|---|
| Soldier | 24 | 190 | 6.5 per 1.0s | melee | 4.2 m/s | Steady: accepts 2 enemies, stays near allies |
| Archer | 14 | 23 | 30 per 2.1s | 16.7m | 1.8 m/s | Cautious: accepts 0, backs away |
| Wizard | 6 | 30 | 30 per 3.0s, 2.8m blast | 20m | 2.8 m/s | Fearful: accepts 0, stays behind allies |
| Troll | 3 | 961 | 40 per 1.5s, hits up to 2 | melee | 3.8 m/s | Reckless: accepts 8, wants open space |
| Wolf rider | 10 | 177 | 23.8 per 1.0s | melee | 7.0 m/s | Opportunist: accepts 1, drawn to exposed sides, bogs down in melee |
| Necromancer | 5 | 95 | 16 per 2.0s | 15m | 2.8 m/s | Patient: stays behind the fighting and raises skeletons from the fallen of both sides |
| Priest | 6 | 53 | 5.8 per 1.1s | 17m | 2.8 m/s | Gentle: keeps to the back and mends the most wounded ally with every attack |
| Berserker | 14 | 199 | 11 per 1.0s | melee | 4.8 m/s | Frenzied: dives into the thick of it and swings faster with every hit it takes |
| Strider | 8 | 160 | 17.4 per 1.0s; knives 10 per 1.8s | melee, knives 11m | 4.6 m/s | Poised: unmatched one against one, throws knives on the way in, and hates being surrounded |
| Dragon | 1 | 800 | 25.5 per 2.0s, 3m blast (also hits friends) | 5m | 4.2 m/s, flies | Heedless: flies over the battle and burns whoever is below, friend or foe |
| Imp | 16 | 50 | 6.4 per 1.0s | melee | 8.4 m/s, flies | Sly: flits around enemy shooters' range and pounces on whoever is not covered by them |
| Gargoyle | 6 | 231 | 46 per 1.0s, fliers only | melee | 7.0 m/s, flies | Relentless: hunts fliers, and drops like a stone on the enemy once the sky is clear |
| Titan | 1 | 6950 | 39 per 2.0s, hits up to 4 | melee | 3.6 m/s | Immovable: hits softly, soaks up everything, and draws enemy shots away from those around it |
| Witch | 9 | 95 | 11 per 1.6s | 20m | 2.8 m/s | Spiteful: hexes the hardest hitters from afar and slips away when chased |

Abilities:

- **Necromancer**, Raise dead: Every 2.2s: turns a corpse within 16m, friend or foe, into a skeleton, up to 5 at once.
- **Priest**, Mend: Every attack: heals the most wounded ally within 22m for 45.
- **Berserker**, Frenzy: Every hit taken: it attacks 8% faster for the rest of the battle, up to 150%.
- **Strider**, Duelist: Dodges 80% of attacks from a 90° cone in front. Blasts cannot be dodged.
- **Gargoyle**, Divebomb: Every 9s: once no enemy fliers are left, crashes into a crowd for 13.2 damage and a 4.3s stun, then sits on the ground for 7.5s.
- **Titan**, Draw fire: Ranged attacks aimed at allies within 9m hit this unit instead.
- **Witch**, Curse: Every hit: the target misses 50% of attacks for 8s.

Added while balancing: archers and wizards shoot half as often while an enemy is within 1m. No troop on the ground seeks out a particular type of enemy, except that shooters slightly prefer fliers: wolf riders pick targets like any other fighter, only faster.

Rules every fighter follows: a swing in progress keeps its target, an enemy within reach is preferred over one that is not, and a swing still lands up to 1m beyond its reach. Archers and wizards count shots already in the air before choosing a target, and only fighters beside them give them courage.

Cards show the temperament in words. The glossary shows the actual numbers.

## 6. Balance rules

All fights use equal gold.

**Required (yours):**

| # | Winner | Loser |
|---|---|---|
| 1 | Soldier + wizard | Soldier + archer |
| 2 | Troll + archer | Troll + wizard |
| 3-6 | Troll | Soldier; archer; wizard; wolf rider |
| 7-8 | Soldier | Archer; wizard |
| 9-13 | One of each | Five of any single type (5 fights) |

**Proposed for the wolf rider:** beats archers and wizards, loses to soldiers.

**Why they can all hold:** wizard blasts are great against tight soldiers and wasted on three trolls, which gives rules 1 and 2. Archers are the reverse.

**Hardest rule:** one of each vs five trolls, because trolls also win every single matchup. The mix has to win through archers firing safely behind a front line. If trolls are tuned too strong alone, this breaks first.

**Whole roster (yours):**

1. For every unit there is a situation in which adding it is better than adding any other
2. Five of one unit never beat a reasonable mix of five different units

A mix is reasonable if at least two of its five can hold a line (soldier, troll, wolf rider, berserker, strider, titan) and at least two are real answers to fliers (archer, wizard, strider, dragon, imp, gargoyle). That gives 1,075 mixes. This was fixed before looking at any results.

`tools/roster.ts` checks both on the real board:

- **mono**: every pairing gets one battle with random formations. Those the mix did not clearly win are replayed with the mix in each of six formations, then in up to 24 other arrangements, with fresh battles for the final verdict. Five of a kind always use random formations, and beat a mix if they win more than half
- **niche**: finds the hardest opposition a unit can still beat with some allies, then lets all 13 others try, each in its best of four spots. A unit passes if it wins at least 10 points more often than the next best, and by more than twice the statistical error. `tools/niches.json` holds one such situation per unit; `PROOF=tools/niches.json npm run roster -- niche` replays them after a stat change

**Where it stands:**

- Original rules: all pass at 60 battles per setup. Rule 10 (one of each vs five trolls) is the tightest, at 80% overall and 62% with archers and wizards in the third row; single samples of it can still dip under 60%
- Rule 1: holds for all 14 units
- Rule 2: nearly holds. In a sweep of all 15,050 pairings, five of a kind still won 180 (1.2%) after rearranging. It was run with archers at 16.5m; at the final 16.7m, five archers beat 29 mixes instead of 16. Five dragons account for 41, and 40 of those mixes have neither archers nor wizards. Five wizards or necromancers beat none
- The first pass is one battle per pairing, so a mix that is only slightly behind can slip through as fine

Player health went from 100 to 170: with sharper counters more squads survive a won round, and matches had shrunk to about 5 rounds. They now last about 7 (6-10).

**Method:**

- Each matchup runs many seeded battles, with sides swapped and across five placements: three head-on, one with the armies 12m apart sideways, and one with archers and wizards in the board's third row
- Pass: the intended winner takes at least 75% overall and at least 60% in every placement
- Single-type and pair fights are tested at 1, 2 and 4 times the base squad count, since results can flip with scale
- An automatic search proposes values, then I review them for feel; no troop may become useless or absurd
- Levers: health, damage, attack speed, range, blast size, speed, squad size and temperament. **No hidden "bonus vs trolls" modifiers**
- If rules turn out to conflict, I report the conflict and options instead of quietly loosening the target

## 7. Match flow

1. **Shop and placement:** buy squads, drag them onto hexes, see locked enemy squads
2. **Battle:** watch at 1x, 2x or 4x, move the camera, click any unit to see why it is acting ("backing off: nearly surrounded")
3. **Result:** the loser takes damage based on surviving enemy value; everyone returns
4. Repeat until a player reaches 0 health

New squads per round: 3, 2, 3, 3, 4, 4, 5, 5, then 5 each round. Player health is tuned for matches of roughly 6-9 rounds.

**AI opponent:** generates candidate purchases and placements, runs quick headless battles against your visible army, and picks a strong one. Easy mode uses fewer candidates and adds mistakes. It never sees your current-round purchases.

## 8. Look

- Angled perspective camera with pan, zoom and limited rotation
- Low-poly grass battlefield with paths, flowers and rocks set flush or outside the play area; forest, ruins and mountains around the edge; warm light, soft shadows, light fog
- Team colours on clothing and banners; hex grid visible only during placement
- Idle, walk, attack and death animations, baked into textures and played on the GPU
- Arrows, magic blasts, hit flashes, dust and short-lived corpses
- Models are built in code (`src/render/models.ts`), so all five share one style and need no downloads or licences

## 9. Milestones

Each ends with something you can check. We don't move past a failed gate.

### M1. Melee sandbox
Project setup, simulation core, coloured capsules, live sliders, click-to-explain view. Soldiers and trolls only.

**Gate:**
- A larger soldier force wraps around a smaller one without being told to
- A threatened soldier backs off when there is room, and allies make space
- A fully ringed soldier cannot move
- No visible jitter; same seed gives an identical result
- **You watch it and agree the fighting looks right**

### M2. All five troops
Archers, wizards, wolf riders, projectiles, blasts, headless runner and first balance report.

**Gate:** ranged troops keep their distance, riders go for exposed targets, and 1,000 vs 1,000 averages under 10ms per tick on your machine.

### M3. Playable match
Hex board, shop, placement, rounds, economy, health, basic AI and victory screen, still with simple shapes.

**Gate:** you can play a complete match and restart.

### M4. Make it pretty
Map, models, animations, effects, interface styling, glossary.

**Gate:** 60 fps at 300 vs 300, and at least 30 fps at 1,000 vs 1,000, on your machine.

### M5. Balance and release
Full balance pass, match-length tuning, AI difficulty, bug fixing, GitHub Pages deployment.

**Gate:** every required rule in section 6 passes, automated tests pass, and a full match works on the live site.

## 10. Risks

| Risk | Response |
|---|---|
| Fighting looks chaotic or indecisive | M1 tests this before anything else; the inspector shows the cause |
| Everyone backs away and nobody fights | Commitment, attack rooting, stalemate guard |
| Large battles become blobs | Wide board, loose spacing, opportunity map; lower squad sizes if needed |
| Balance rules conflict | A first report in M2 gives early warning |
