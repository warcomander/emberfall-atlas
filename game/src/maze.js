// Maze generation + placement with solvability proofs built in.
//
// Topology: recursive-backtracker perfect maze, then a braid pass knocks
// down a few walls so loops exist (escape routes from wardens).
// Placement contract (verified by tests/wintest.mjs for every level):
//  - colored doors sit ON the solution route, in order;
//  - each key hides in a branch reachable BEFORE its door, while the
//    exit stays sealed until every door opens;
//  - the switch sits before its light-gate, also on the solution route;
//  - the portal pair lives inside one door-segment, so it is a shortcut
//    and a warden escape, never a way to skip a key;
//  - gems favour dead ends (detour reward), traps telegraph on a cycle,
//    warden posts start far from the keeper.

import { makeRng, shuffle } from './rng.js';

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, name: 'up' },
  { dx: 1, dy: 0, bit: 2, opp: 8, name: 'right' },
  { dx: 0, dy: 1, bit: 4, opp: 1, name: 'down' },
  { dx: -1, dy: 0, bit: 8, opp: 2, name: 'left' },
];

export function cellId(maze, x, y) { return y * maze.cols + x; }
export function cellXY(maze, id) { return { x: id % maze.cols, y: Math.floor(id / maze.cols) }; }
export function edgeKey(a, b) { return a < b ? `${a}:${b}` : `${b}:${a}`; }

export function neighboursOf(maze, id) {
  const { x, y } = cellXY(maze, id);
  const walls = maze.walls[id];
  const out = [];
  for (const d of DIRS) {
    if (walls & d.bit) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push(cellId(maze, nx, ny));
  }
  return out;
}

export function bfsDistances(maze, from, blockedEdges = new Set()) {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const nb of neighboursOf(maze, cur)) {
      if (blockedEdges.has(edgeKey(cur, nb)) || dist.has(nb)) continue;
      dist.set(nb, dist.get(cur) + 1);
      queue.push(nb);
    }
  }
  return dist;
}

export function bfsPath(maze, from, to, blockedEdges = new Set()) {
  if (from === to) return [from];
  const prev = new Map([[from, -1]]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const nb of neighboursOf(maze, cur)) {
      if (blockedEdges.has(edgeKey(cur, nb)) || prev.has(nb)) continue;
      prev.set(nb, cur);
      if (nb === to) {
        const path = [to];
        let c = to;
        while (prev.get(c) !== -1) { c = prev.get(c); path.push(c); }
        return path.reverse();
      }
      queue.push(nb);
    }
  }
  return null;
}

function carveMaze(cols, rows, rng, braid) {
  const walls = new Array(cols * rows).fill(15);
  const seen = new Array(cols * rows).fill(false);
  const stack = [0];
  seen[0] = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const cx = cur % cols, cy = Math.floor(cur / cols);
    const options = [];
    for (const d of DIRS) {
      const nx = cx + d.dx, ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nid = ny * cols + nx;
      if (!seen[nid]) options.push({ d, nid });
    }
    if (!options.length) { stack.pop(); continue; }
    const { d, nid } = options[Math.floor(rng() * options.length)];
    walls[cur] &= ~d.bit;
    walls[nid] &= ~d.opp;
    seen[nid] = true;
    stack.push(nid);
  }
  // Braid: open extra loops so a chased keeper can break line of pursuit.
  const braidCount = Math.floor(cols * rows * braid);
  for (let i = 0; i < braidCount; i++) {
    const id = Math.floor(rng() * cols * rows);
    const x = id % cols, y = Math.floor(id / cols);
    const d = DIRS[Math.floor(rng() * 4)];
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    const nid = ny * cols + nx;
    walls[id] &= ~d.bit;
    walls[nid] &= ~d.opp;
  }
  return walls;
}

export function generateMaze(level, seed) {
  const rng = makeRng(seed);
  const { cols, rows } = level;
  const maze = { cols, rows, walls: carveMaze(cols, rows, rng, 0) };
  maze.start = cellId(maze, 0, rows - 1);
  maze.exit = cellId(maze, cols - 1, 0);
  maze.solution = bfsPath(maze, maze.start, maze.exit, new Set());
  const solIndex = new Map(maze.solution.map((c, i) => [c, i]));
  const used = new Set([maze.start, maze.exit]);

  // --- colored doors on the solution route, evenly spaced -------------
  maze.doors = new Map(); // edgeKey -> {index, keyCell, a, b}
  const doorEdges = [];
  for (let i = 0; i < level.doors; i++) {
    const frac = (i + 1) / (level.doors + 1);
    let at = Math.max(2, Math.min(maze.solution.length - 3,
      Math.floor(maze.solution.length * frac)));
    while (doorEdges.some((e) => Math.abs(e.at - at) < 4) && at < maze.solution.length - 3) at++;
    const a = maze.solution[at], b = maze.solution[at + 1];
    doorEdges.push({ at, a, b, edge: edgeKey(a, b), index: i });
  }

  // Segment of the maze each cell belongs to (doors shut): segment k is
  // what you can reach after opening doors 0..k-1.
  function segmentOf(blockedCount) {
    const blocked = new Set(doorEdges.slice(blockedCount).map((d) => d.edge));
    return bfsDistances(maze, maze.start, blocked);
  }

  // --- switch + light-gate after the last door ------------------------
  maze.switchGate = null;
  if (level.switchGate) {
    const lastDoorAt = doorEdges.length ? doorEdges[doorEdges.length - 1].at : 2;
    const gateAt = Math.min(maze.solution.length - 3,
      lastDoorAt + Math.max(4, Math.floor((maze.solution.length - lastDoorAt) / 2)));
    const a = maze.solution[gateAt], b = maze.solution[gateAt + 1];
    const reach = bfsDistances(maze, maze.start,
      new Set([...doorEdges.map((d) => d.edge), edgeKey(a, b)]));
    // Switch must be reachable with every door open but the gate shut:
    const reachOpen = bfsDistances(maze, maze.start, new Set([edgeKey(a, b)]));
    const pool = shuffle(rng, [...reachOpen.keys()]
      .filter((c) => !used.has(c) && neighboursOf(maze, c).length <= 2));
    const switchCell = pool.find((c) => reachOpen.get(c) > 4) ?? pool[0] ?? maze.start;
    used.add(switchCell);
    maze.switchGate = { edge: edgeKey(a, b), a, b, switchCell, open: false };
    void reach;
  }

  // --- braid loops INSIDE door segments only, so doors and the
  // light-gate always seal the exit while loops still give escape
  // routes from hunting wardens.
  {
    const blocked = new Set(doorEdges.map((d) => d.edge));
    if (maze.switchGate) blocked.add(maze.switchGate.edge);
    const comp = new Map();
    let compId = 0;
    for (let c = 0; c < cols * rows; c++) {
      if (comp.has(c)) continue;
      for (const cell of bfsDistances(maze, c, blocked).keys()) comp.set(cell, compId);
      compId++;
    }
    const braidCount = Math.floor(cols * rows * level.braid);
    for (let i = 0; i < braidCount * 3; i++) {
      const id = Math.floor(rng() * cols * rows);
      const { x, y } = cellXY(maze, id);
      const d = DIRS[Math.floor(rng() * 4)];
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nid = ny * cols + nx;
      if (comp.get(id) !== comp.get(nid)) continue;
      maze.walls[id] &= ~d.bit;
      maze.walls[nid] &= ~d.opp;
    }
  }

  // --- keys: dead-end branches inside the segment before their door ---
  maze.keys = [];
  for (const door of doorEdges) {
    const reach = segmentOf(door.index); // doors before this one open
    const before = door.index === 0 ? new Map() : segmentOf(door.index - 1);
    const fresh = [...reach.keys()].filter((c) => !before.has(c) && !used.has(c));
    const deadEnds = fresh.filter((c) => neighboursOf(maze, c).length === 1);
    const branches = fresh.filter((c) => !solIndex.has(c));
    const pool = shuffle(rng, deadEnds.length ? deadEnds : branches.length ? branches : fresh);
    // Prefer a real detour: farthest few of the shuffled pool.
    const scored = pool.slice(0, 14).sort((p, q) => (reach.get(q) - reach.get(p)));
    const keyCell = scored[0] ?? maze.start;
    used.add(keyCell);
    maze.keys.push({ cell: keyCell, index: door.index });
    maze.doors.set(door.edge, { index: door.index, keyCell, a: door.a, b: door.b, open: false });
  }

  // --- portal pair inside the first segment (shortcut, never a skip) --
  maze.portal = null;
  if (level.portal) {
    const reach = segmentOf(0);
    const dead = [...reach.keys()].filter((c) => !used.has(c)
      && neighboursOf(maze, c).length === 1);
    const cells = shuffle(rng, dead.length >= 2 ? dead
      : [...reach.keys()].filter((c) => !used.has(c) && reach.get(c) > 3));
    if (cells.length >= 2) {
      let best = null, bestDist = -1;
      for (let i = 0; i < Math.min(cells.length, 8); i++) {
        for (let j = i + 1; j < Math.min(cells.length, 8); j++) {
          const d = Math.abs(reach.get(cells[i]) - reach.get(cells[j]));
          if (d > bestDist) { bestDist = d; best = [cells[i], cells[j]]; }
        }
      }
      if (best) {
        maze.portal = { a: best[0], b: best[1] };
        used.add(best[0]); used.add(best[1]);
      }
    }
  }

  // --- gems in dead ends, hearts, traps, warden posts -----------------
  const distAll = bfsDistances(maze, maze.start, new Set());
  const deadEnds = shuffle(rng, [...distAll.keys()]
    .filter((c) => !used.has(c) && neighboursOf(maze, c).length === 1));
  const anyCell = shuffle(rng, [...distAll.keys()].filter((c) => !used.has(c)));
  maze.gems = [];
  for (const c of [...deadEnds, ...anyCell]) {
    if (maze.gems.length >= level.gems) break;
    if (used.has(c)) continue;
    used.add(c); maze.gems.push(c);
  }
  maze.heartCells = [];
  for (const c of anyCell) {
    if (maze.heartCells.length >= 1) break;
    if (used.has(c) || distAll.get(c) < 8) continue;
    used.add(c); maze.heartCells.push(c);
  }
  const solSet = new Set(maze.solution);
  const trapPool = shuffle(rng, [...distAll.keys()]
    .filter((c) => !used.has(c) && distAll.get(c) > 5));
  maze.traps = [];
  for (const c of trapPool) {
    if (maze.traps.length >= level.traps) break;
    // At most half the traps may sit on the solution route, and those
    // telegraph with a long safe window, so a careful run never bleeds.
    const onSol = maze.traps.filter((t) => solSet.has(t.cell)).length;
    if (solSet.has(c) && onSol >= Math.ceil(level.traps / 2)) continue;
    used.add(c);
    maze.traps.push({ cell: c, phase: rng() * Math.PI * 2, period: 2.6 + rng() * 1.2 });
  }
  const wardenPool = [...distAll.keys()]
    .filter((c) => !used.has(c) && distAll.get(c) > Math.floor(maze.solution.length * 0.35))
    .sort((p, q) => distAll.get(q) - distAll.get(p));
  maze.wardenPosts = [];
  for (const c of shuffle(rng, wardenPool.slice(0, 40))) {
    if (maze.wardenPosts.length >= level.wardens) break;
    if (maze.wardenPosts.some((p) => Math.abs(p % cols - c % cols)
      + Math.abs(Math.floor(p / cols) - Math.floor(c / cols)) < 5)) continue;
    maze.wardenPosts.push(c);
  }
  while (maze.wardenPosts.length < level.wardens && wardenPool.length) {
    maze.wardenPosts.push(wardenPool.pop());
  }
  maze.parSteps = optimalRunSteps(maze);
  maze.parSeconds = Math.round(maze.parSteps * 0.55 + 20);
  return maze;
}

// Shortest possible run honouring key order + switch: BFS over
// (cell, doorsOpenedMask, switchOn). Proves solvability, sets par.
export function optimalRunSteps(maze) {
  const doorList = [...maze.doors.entries()];
  const keyAt = new Map(maze.keys.map((k) => [k.cell, k.index]));
  const gateEdge = maze.switchGate ? maze.switchGate.edge : null;
  const switchCell = maze.switchGate ? maze.switchGate.switchCell : -1;
  const startState = `${maze.start}|0|0`;
  const seen = new Map([[startState, 0]]);
  const queue = [{ cell: maze.start, mask: 0, sw: 0 }];
  for (let head = 0; head < queue.length; head++) {
    const { cell, mask, sw } = queue[head];
    const dist = seen.get(`${cell}|${mask}|${sw}`);
    if (cell === maze.exit) return dist;
    let nextMask = mask;
    if (keyAt.has(cell)) nextMask |= (1 << keyAt.get(cell));
    const nextSw = sw || cell === switchCell ? 1 : 0;
    const moves = neighboursOf(maze, cell).map((nb) => ({ nb, cost: 1 }));
    if (maze.portal) {
      if (cell === maze.portal.a) moves.push({ nb: maze.portal.b, cost: 1 });
      if (cell === maze.portal.b) moves.push({ nb: maze.portal.a, cost: 1 });
    }
    for (const { nb, cost } of moves) {
      const edge = edgeKey(cell, nb);
      const doorIdx = doorList.findIndex(([e]) => e === edge);
      if (doorIdx >= 0 && !(nextMask & (1 << doorList[doorIdx][1].index))) continue;
      if (edge === gateEdge && !nextSw) continue;
      const key = `${nb}|${nextMask}|${nextSw}`;
      if (seen.has(key)) continue;
      seen.set(key, dist + cost);
      queue.push({ cell: nb, mask: nextMask, sw: nextSw });
    }
  }
  return Infinity;
}

export function starsForRun(steps, parSteps, heartsLeft, maxHearts) {
  let stars = 1;
  if (steps <= parSteps * 1.45) stars = 2;
  if (steps <= parSteps * 1.18 && heartsLeft >= maxHearts - 1) stars = 3;
  return stars;
}

export function gradeForRun(steps, parSteps, seconds, parSeconds, gems, gemsTotal) {
  const stepRatio = parSteps / Math.max(1, steps);
  const timeRatio = parSeconds / Math.max(1, seconds);
  const gemRatio = gemsTotal ? gems / gemsTotal : 1;
  const score = stepRatio * 0.5 + timeRatio * 0.3 + gemRatio * 0.2;
  if (score >= 0.92) return 'S';
  if (score >= 0.78) return 'A';
  if (score >= 0.62) return 'B';
  return 'C';
}

export function scoreForRun({ steps, parSteps, seconds, gems, heartsLeft, toolsUsed }) {
  const base = 4000 + parSteps * 22;
  const stepBonus = Math.max(0, (parSteps * 1.6 - steps)) * 14;
  const timeBonus = Math.max(0, 900 - seconds * 3);
  return Math.round(base + stepBonus + timeBonus + gems * 350
    + heartsLeft * 500 - toolsUsed * 120);
}
