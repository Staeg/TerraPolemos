# TerraPolemos

A fantasy auto-battler for the browser. Buy squads, place them on hexes, then watch every soldier decide for itself where to stand and whom to fight.

```
npm install
npm run dev        # the game at /, the battle sandbox at /sandbox.html
npm test
npm run build      # static site in dist/
```

| Command | What it does |
|---|---|
| `npm run balance` | Checks every balance rule over many battles. Add a number for more seeds: `npm run balance -- 30` |
| `npm run tune` | Searches for troop stats that satisfy the rules |
| `npm run matches` | Plays whole AI matches to check match length and AI strength |
| `npm run bench` | Times the simulation with 1,000 troops per side |

Troop stats are in `src/data/units.ts`, behaviour weights in `src/sim/tuning.ts`, and economy in `src/match/match.ts`. The design is described in `PLAN.md`.
