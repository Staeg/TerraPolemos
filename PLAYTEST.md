# Playtest notes, 2026-12-27

Based on two rounds played in the browser on Normal, plus several hundred simulated battles using real board positions. The notes below describe the game **before** the fixes.

## What was done about them

| Note | Fix | Result |
|---|---|---|
| 1. Riders stand still | Waiting rule removed | They set off at once in every setup |
| 2. Archers ignore trolls | Only fighters beside an archer give it courage | Back off from trolls about 53% of the time, was 12% |
| 3. Trolls lose to archers | Swings land up to 1m beyond reach; balance tool now also tests sideways offsets and third-row archers; stats rebalanced | Trolls win 94% overall, 70% when 12m offset |
| 4. Unprotected back line | Riders no longer seek out archers and wizards, and lose 50% speed per engaged enemy | Archers behind a front line survive the raid that used to kill them all by 10s |
| 5. Riders dither | They look as far ahead as they travel between decisions | Reversals 4%, was 12%, fighting beside soldiers |
| Rider misses | The 1m lunge | About 2%, was 30%, in one-of-each fights |
| Wasted shots | Shots in the air are counted; a cast with no target left is kept | Arrows on the dead 13%, was 21%. Blasts on nobody 18%, was 17%: not improved in one-of-each fights |
| Soldiers queue | An enemy in reach beats a distant target | No more standing beside a reachable enemy |

Soldiers intercepting raiders was tried as well. Once riders stopped hunting it made no difference, so it was left out. Heavier slowdown alone did not stop the hunting riders either: they were never touched on the way in.

## What felt wrong, most important first

### 1. Wolf riders stand still at the start
- **Seen:** in round 1, both sides' riders held formation while the soldiers crossed the field.
- **Cause:** a deliberate rule (`biding` in `src/sim/sim.ts`). With no enemy archers or wizards, riders wait until one of their own soldiers or trolls is within 1m of an enemy.
- **How long:** about 3s with soldiers in front, 5.6s with trolls, and 12s when both front lines start in the back row. Then they still have to ride over, so their first swing comes 3 to 4s later.
- **Why it feels broken:** one enemy wizard squad anywhere makes them leave at once, so the same troop looks alert in one round and asleep in the next.
- **The wait does not pay off.** Wins out of 16, with and without it:

| Fight | Waiting | No wait |
|---|---:|---:|
| 2 soldiers + rider v 3 soldiers | 16 | 16 |
| 2 soldiers + rider v 2 soldiers + troll | 3 | 2 |
| 2 trolls + rider v 3 trolls | 2 | 10 |
| 1 soldier + 2 riders v 3 soldiers | 7 | 15 |

- **Direction:** ride wide around the flank during the approach and strike as the lines meet. Removing the wait is the simple version. Rerun the balance report either way.

### 2. Archers let trolls walk up to them
- With an enemy within 6m, archers back off about 70% of the time from soldiers, but only about 12% from trolls.
- **Likely cause:** a troll has the same `menace` (1) as a soldier, and each nearby ally adds 0.7 courage. Three trolls never outweigh a group of archers.
- **Direction:** give trolls much higher menace. This makes archers stronger or weaker against trolls, so see the next note first.

### 3. Trolls lose to archers on the real board
- "Troll beats archer" is a required rule and the balance report passes it at 87%. That report always lines the armies up head-on.
- One squad each, trolls' wins out of 30 by sideways distance: 0m: 26, 4m: 20, 8m: 10, 12m: 0, 20m: 0.
- Three squads each on the board, archers in the third row: trolls won 1 of 16 when roughly opposite, and 0 of 32 when shifted.
- **Likely cause:** a longer walk means more volleys. Troll v soldier and soldier v archer hold at every offset.
- **Direction:** add sideways offsets and board rows to `tools/balance.ts`, then rebalance.

### 4. Nobody protects the back line
- **Seen:** in round 2, two enemy rider squads rode around my soldiers and killed the wizards, then the archers. My soldiers did not react.
- Archers raided by two rider squads were all dead at about 10s. A soldier squad placed directly in front of them as a guard only bought about 1s: during the raid, 5% of all soldiers were targeting riders (at most about 15% of the guards).
- This makes guarding, the obvious counter to riders, nearly useless.
- **Direction:** unengaged melee troops should favour enemies attacking a nearby ally.

### 5. Riders dither in melee
- They change their mind every 0.4s (soldiers 0.6s, trolls 1.0s) and reverse direction in 13-15% of moves when fighting alongside soldiers. Soldiers are at 4-6%.
- It looks like twitching, not hit and run. The jitter test in `tests/behaviour.test.ts` only covers soldiers.
- **Direction:** strike, ride clear, then return, with a longer commitment.

## Smaller things

- **Wizards waste casts.** In mixed armies 9-13% are lost because the target died during the windup, still costing the full 3s, and 17-18% of blasts hit nobody. They could retarget or blast the spot anyway.
- **Archers overkill.** In mixed armies 20-28% of arrows land on someone already dead.
- **Riders miss a lot.** 28% of swings in a one-of-each fight find the target out of reach, against 6-7% for soldiers and trolls.
- **Soldiers queue.** In soldier-only fights they spend 25-33% of the time waiting, usually within 2m of an enemy. Mostly a believable second rank, but about 1 in 6 of those waits are beside an enemy with fewer than two attackers. Six squads a side takes about 80s.

## What felt right

- **Soldiers** form a line, spread, and work around the ends.
- **Trolls** wade in and keep swinging: 85% of their possible attacks against soldiers.
- **Wizards** back away early, stay behind the front and pick crowds (6-7 soldiers per blast when undefended, 4-5 behind a front line).
- **Riders hunting a back line** take a clear route around the front and almost never stop for fighters on the way.
- **Endings** are brisk: the last tenth of a side falls in 3-9s on average, 13s at worst.
- **Sides are fair:** no clear blue or red advantage in 40 mirror fights per troop.

## Limits

Most figures come from 4 to 16 battles per setup, so treat small differences as noise. Late-game armies were only simulated up to six squads a side, and Easy and Hard were not played.
