# emberfall-atlas

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/warcomander/emberfall-atlas/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/warcomander/emberfall-atlas/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Emberfall Atlas — 48 lantern-lit mazes across 8 worlds (Emberwood, Sunken Atlas, Crystal Hollow, Dusk Bazaar, Frostveil, Verdant Ruins, Neon Undercroft, Starfall Summit), each world ending in a crowned boss warden. Colored keys (gold, violet, teal) hide in dead ends and open their matching doors on the solution route; sun switches drop light-gates; portal pairs shortcut a segment and break a chase; spike traps telegraph before they rise; wardens patrol, then hunt when you enter their senses. The fog shrinks every world while the parchment map fills as you walk, and every run is timed and step-counted against a proven par route, then graded S/A/B/C with up to 3 stars. Six keepers with real stat trade-offs (speed, lantern radius, hearts, stealth), four modes (Campaign, Daily Atlas, Endless Descent, Time Trial), tools that change your route at a price (flare, hint thread, chalk, rewind-to-fork, dash), gems in dead ends, best times saved, procedural WebAudio music per world. Keyboard, mouse click-to-walk and touch swipe; fully offline static files, no build step.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Tests (all 48 mazes solvable, keys before doors, switch/portal rules, par/stars/grade):

```sh
node tests/wintest.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=t8eh7z42&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
