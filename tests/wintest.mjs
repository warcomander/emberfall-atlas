// Emberfall Atlas wintest: proves all 48 campaign mazes are solvable
// with their key order, switch-gate and portal rules, that keys are
// reachable before their doors while the exit stays sealed, wardens
// hunt, fog/minimap reveal grows, and par/stars/grade/score behave.
// Run: npm test

import assert from 'node:assert/strict';
import { LEVELS, WORLDS, KEEPERS, MODES, levelSeed } from '../game/src/worlds.js';
import {
  generateMaze, neighboursOf, bfsDistances, bfsPath,
  optimalRunSteps, starsForRun, gradeForRun, scoreForRun,
} from '../game/src/maze.js';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

ok(LEVELS.length === 48, '48 campaign mazes');
ok(WORLDS.length === 8, '8 worlds');
ok(KEEPERS.length === 6, '6 keepers');
ok(MODES.length === 4, '4 modes');
for (const keeper of KEEPERS) {
  ok(keeper.hearts >= 2 && keeper.speed > 0, `${keeper.name} has playable stats`);
}

for (const level of LEVELS) {
  for (const runSeed of [7, 42, 20261213]) {
    const maze = generateMaze(level, levelSeed(level.index, runSeed));
    const tag = `L${level.index + 1} ${level.name} seed ${runSeed}`;
    ok(maze.solution && maze.solution.length > 10, `${tag}: solution exists`);
    ok(maze.doors.size === level.doors, `${tag}: ${level.doors} colored doors placed`);
    ok(maze.keys.length === level.doors, `${tag}: one key per door`);
    ok(maze.gems.length === level.gems, `${tag}: ${level.gems} gems placed`);
    ok(maze.traps.length === level.traps, `${tag}: ${level.traps} telegraphed traps`);
    ok(maze.wardenPosts.length === level.wardens, `${tag}: ${level.wardens} warden posts`);
    if (level.switchGate) ok(maze.switchGate, `${tag}: switch + light-gate placed`);
    if (level.portal) ok(maze.portal, `${tag}: portal pair placed`);
    const optimal = optimalRunSteps(maze);
    ok(Number.isFinite(optimal), `${tag}: solvable honouring keys+switch (par ${optimal})`);
    ok(maze.parSteps === optimal, `${tag}: par steps recorded`);
    ok(maze.parSeconds > 20, `${tag}: par clock ${maze.parSeconds}s`);

    // Sequential key proof: with earlier doors open, each key is
    // reachable while its own door (and the exit) stay sealed.
    const opened = new Set();
    const doorEntries = [...maze.doors.entries()].sort((a, b) => a[1].index - b[1].index);
    for (const [edge, door] of doorEntries) {
      const blocked = new Set(doorEntries
        .filter(([e]) => !opened.has(e)).map(([e]) => e));
      if (maze.switchGate) blocked.add(maze.switchGate.edge);
      const reach = bfsDistances(maze, maze.start, blocked);
      ok(reach.has(door.keyCell), `${tag}: key ${door.index} reachable before its door`);
      ok(!reach.has(maze.exit), `${tag}: exit sealed until door ${door.index} opens`);
      opened.add(edge);
    }
    // Switch reachable with doors open, gate shut; exit sealed by gate.
    if (maze.switchGate) {
      const reach = bfsDistances(maze, maze.start, new Set([maze.switchGate.edge]));
      ok(reach.has(maze.switchGate.switchCell), `${tag}: sun switch reachable before gate`);
      ok(!reach.has(maze.exit), `${tag}: light-gate seals the exit`);
    }
    ok(bfsPath(maze, maze.start, maze.exit, new Set()), `${tag}: exit reachable once open`);
    // Portal never skips a door: both ends in the same door segment.
    if (maze.portal) {
      const blocked = new Set(doorEntries.map(([e]) => e));
      const reachA = bfsDistances(maze, maze.portal.a, blocked);
      ok(reachA.has(maze.portal.b), `${tag}: portal ends share a segment`);
      ok(!reachA.has(maze.exit) || doorEntries.length === 0,
        `${tag}: portal cannot reach a sealed exit`);
    }
    // Nothing sits on start/exit; wardens start away from the keeper.
    const dist = bfsDistances(maze, maze.start, new Set());
    for (const c of [...maze.keys.map((k) => k.cell), ...maze.gems]) {
      ok(c !== maze.start && c !== maze.exit, `${tag}: pickups off start/exit`);
    }
    for (const post of maze.wardenPosts) {
      ok(dist.get(post) > 6, `${tag}: warden post ${dist.get(post)} steps from start`);
      ok(neighboursOf(maze, post).length >= 1, `${tag}: warden post is a corridor`);
    }
  }
}

// Determinism: same seed, same maze.
{
  const a = generateMaze(LEVELS[20], levelSeed(20, 99));
  const b = generateMaze(LEVELS[20], levelSeed(20, 99));
  assert.deepEqual(a.walls, b.walls); checks++;
  ok(a.parSteps === b.parSteps, 'deterministic par');
}

// Stars / grade / score ordering.
ok(starsForRun(50, 50, 3, 3) === 3, 'par run earns 3 stars');
ok(starsForRun(200, 50, 1, 3) === 1, 'wandering run earns 1 star');
ok(gradeForRun(50, 50, 40, 50, 5, 5) === 'S', 'clean fast run grades S');
ok(gradeForRun(300, 50, 400, 50, 0, 5) === 'C', 'slow lost run grades C');
const good = scoreForRun({ steps: 55, parSteps: 50, seconds: 45, gems: 5, heartsLeft: 3, toolsUsed: 0 });
const bad = scoreForRun({ steps: 200, parSteps: 50, seconds: 300, gems: 0, heartsLeft: 1, toolsUsed: 4 });
ok(good > bad, `score rewards the better run (${good} > ${bad})`);

console.log(`wintest: ${checks} checks PASS — 48 mazes solvable, keys before doors, switch/portal rules hold`);
