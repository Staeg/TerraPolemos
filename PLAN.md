# TerraPolemos: playable slice plan

## 1. What we're building

A browser-based fantasy auto-battler. You buy squads, place them on a hex board, and watch every soldier decide for itself where to stand and whom to fight. Battles are deathmatches; armies grow over a match against an AI opponent.

**Done means:** a full match against the AI is playable from start to victory screen on GitHub Pages, with five troop types, a good-looking map, animated 3D models, and every required balance rule in section 6 passing.

**Not in the slice:** block arcs, terrain that affects movement, objectives, online play, unit upgrades, morale, mobile layout, sound beyond basic effects.

## 2. Decisions

From you:

- Five troops: soldier, archer, wizard, troll, wolf rider (fast flanker)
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
| Wizard blasts | No friendly fire |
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

Only about 6 same-sized bodies fit in contact around a soldier, so 10% each did not pin it: with 12 attackers it kept about 32% speed. At **17%** a ringed soldier is immobile, so soldiers now use 17%. Trolls stay at 4%.

## 5. Troops

Balanced values (`src/data/units.ts` is the source of truth). Every squad costs 100 gold.

| Troop | Per squad | Health | Attack | Range | Speed | Temperament |
|---|---:|---:|---|---:|---:|---|
| Soldier | 24 | 160 | 7.6 per 1.0s | melee | 4.2 m/s | Steady: accepts 2 enemies, stays near allies |
| Archer | 14 | 35 | 18.5 per 1.5s, single target | 16m | 2.0 m/s | Cautious: accepts 0, backs away |
| Wizard | 6 | 45 | 26 per 3.0s, 2.7m blast | 20m | 2.8 m/s | Fearful: accepts 0, stays behind allies |
| Troll | 3 | 610 | 55 per 1.5s, hits up to 2 | long melee | 3.0 m/s | Reckless: accepts 8, wants open space |
| Wolf rider | 10 | 118 | 22 per 1.0s | melee | 8.5 m/s | Opportunist: accepts 1, hunts the back line |

Added while balancing: archers and wizards shoot half as often while an enemy is within 1m, and wolf riders with no back line to hunt wait for their own front line to meet the enemy.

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

**Method:**

- Each matchup runs 200 seeded battles, with sides swapped and across several sensible placements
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
