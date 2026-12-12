// Emberfall Atlas boot + input wiring.
// Keyboard: WASD/arrows walk (hold), F flare, H hint, C chalk, Z rewind,
// Shift/Space dash, P/Esc pause, R restart, M mute, Enter start/next.
// Mouse: click a corridor to walk there; click menu cards and tool
// buttons. Touch: swipe to walk, tap to walk / press buttons.
// ?shot=menu|cover|boss|victory stages deterministic screenshot scenes.

import { Game, storeSave } from './game.js';
import { draw, boardGeom, menuLayout, endLayout, toolRect, TOOL_BUTTONS, W, H } from './render.js';
import { LEVELS } from './worlds.js';
import { bfsPath, cellXY } from './maze.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = new Game(canvas);
window.__emberfall = game;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);

function stageShot(name) {
  if (name === 'menu') {
    game.screen = 'menu';
    game.keeperIndex = 0; game.worldIndex = 0; game.levelIndex = 2;
    game.save.stars = { 0: 3, 1: 3, 2: 2, 6: 3, 7: 2, 12: 3 };
    game.save.wins = 6;
    game.setupLevel(2, shotSeed, { preview: true });
    game.screen = 'menu';
    return;
  }
  if (name === 'cover' || name === 'boss') {
    const levelIndex = name === 'cover' ? 2 : 23; // Emberwood 3 / Dusk Bazaar summit
    game.keeperIndex = 0;
    game.setupLevel(levelIndex, shotSeed);
    const maze = game.maze;
    const sol = maze.solution;
    // Walk the keeper partway along the true route so the map has
    // filled, a key is in hand and the exit beacon is in frame.
    const at = name === 'cover'
      ? Math.floor(sol.length * 0.5)
      : Math.floor(sol.length * 0.82);
    for (let i = 0; i <= at; i++) game.reveal(sol[i]);
    const cell = sol[at];
    const { x, y } = cellXY(maze, cell);
    game.player.cell = cell; game.player.from = cell; game.player.to = cell;
    game.player.x = x; game.player.y = y; game.player.t = 1;
    game.reveal(cell);
    // First key already found + first door opened for the story.
    if (maze.keys.length) {
      game.keysTaken.add(0); game.keysHeld.add(0);
      const firstEdge = [...maze.doors.entries()].find(([, d]) => d.index === 0);
      if (firstEdge && name === 'boss') game.doorsOpen.add(firstEdge[0]);
    }
    game.gemsGot = new Set(maze.gems.slice(0, 2));
    game.steps = Math.round(maze.parSteps * (name === 'cover' ? 0.64 : 0.62));
    game.seconds = Math.round(maze.parSeconds * (name === 'cover' ? 0.82 : 0.8));
    game.flares = 2;
    game.flareUntil = 99999; // staged flare: lantern wide for the shot
    // Bring a warden into lantern range, hunting.
    if (game.wardens.length) {
      const near = sol[Math.min(sol.length - 1, at + 5)];
      const w = game.wardens[0];
      w.cell = near; w.from = near; w.to = near; w.t = 1; w.alert = 1;
      w.state = 'hunt';
      if (name === 'boss') w.boss = true;
      game.reveal(near);
    }
    if (game.wardens.length > 1) {
      const near2 = sol[Math.max(0, at - 6)];
      const w2 = game.wardens[1];
      w2.cell = near2; w2.from = near2; w2.to = near2; w2.t = 1; w2.alert = 0.7;
      game.reveal(near2);
    }
    game.say(game.objectiveText(), 9999);
    game.screen = 'playing';
    return;
  }
  if (name === 'victory') {
    game.keeperIndex = 0;
    game.setupLevel(5, shotSeed); // Emberwood summit
    const maze = game.maze;
    for (let i = 0; i < maze.solution.length; i += 2) game.reveal(maze.solution[i]);
    const e = cellXY(maze, maze.exit);
    game.player.cell = maze.exit; game.player.from = maze.exit;
    game.player.to = maze.exit; game.player.x = e.x; game.player.y = e.y;
    game.steps = maze.parSteps + 4;
    game.seconds = maze.parSeconds - 12;
    game.gemsGot = new Set(maze.gems.slice(0, Math.max(1, maze.gems.length - 1)));
    game.hearts = game.maxHearts;
    game.save.stars = { 0: 3, 1: 3, 2: 2, 3: 3, 4: 2, 5: 3 };
    game.save.wins = 12;
    game.winRun();
    return;
  }
}
if (shot) stageShot(shot);

function announce() {
  if (status) {
    status.textContent = game.screen === 'menu'
      ? 'Emberfall Atlas menu. Choose a keeper, world and maze, then start.'
      : `${game.world.name}, ${game.level.name}. ${game.objectiveText()}`;
  }
}
announce();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) game.update(dt);
  else game.time += dt; // staged scenes still breathe (bob, glow, traps)
  draw(game.ctx, game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const KEY_DIRS = {
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
};

window.addEventListener('keydown', (ev) => {
  const key = ev.key.toLowerCase();
  game.sound.ensure();
  if (KEY_DIRS[key]) {
    ev.preventDefault();
    game.held.add(KEY_DIRS[key]);
    if (game.screen === 'playing') {
      game.player.path = [];
    }
    return;
  }
  if (key === 'enter' || key === ' ') {
    ev.preventDefault();
    if (game.screen === 'menu') game.startRun();
    else if (game.screen === 'won' || game.screen === 'lost') primaryAction();
    else if (key === ' ') game.useDash();
    announce();
    return;
  }
  if (key === 'shift') { game.useDash(); return; }
  if (key === 'f') game.useFlare();
  else if (key === 'h') game.useHint();
  else if (key === 'c') game.useChalk();
  else if (key === 'z') game.useRewind();
  else if (key === 'p' || key === 'escape') {
    if (game.screen === 'playing') game.screen = 'paused';
    else if (game.screen === 'paused') game.screen = 'playing';
  } else if (key === 'r' && (game.screen === 'playing' || game.screen === 'paused'
    || game.screen === 'lost')) {
    game.startRun();
  } else if (key === 'm') {
    game.save.muted = game.sound.toggleMute();
    storeSave(game.save);
    game.say(game.save.muted ? 'Sound off.' : 'Sound on.', 1.4);
  }
  announce();
});
window.addEventListener('keyup', (ev) => {
  const key = ev.key.toLowerCase();
  if (KEY_DIRS[key]) game.held.delete(KEY_DIRS[key]);
});

function primaryAction() {
  if (game.screen === 'won') {
    if (game.mode === 'endless') {
      game.endlessDepth++;
      game.startRun();
    } else if (game.levelIndex < LEVELS.length - 1) {
      game.levelIndex++;
      game.worldIndex = LEVELS[game.levelIndex].world;
      persistSelection();
      game.startRun();
    } else {
      game.startRun();
    }
  } else if (game.screen === 'lost') {
    if (game.mode === 'endless') game.endlessDepth = 1;
    game.startRun();
  }
  announce();
}
function persistSelection() {
  game.save.keeper = game.keeperIndex;
  game.save.world = game.worldIndex;
  game.save.level = game.levelIndex;
  game.save.mode = game.mode;
  storeSave(game.save);
}
function toMenu() {
  game.screen = 'menu';
  game.setupLevel(game.levelIndex, game.runSeed, { preview: true });
  game.screen = 'menu';
  announce();
}

function canvasPoint(ev) {
  const rect = canvas.getBoundingClientRect();
  const cx = (ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX);
  const cy = (ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY);
  return {
    x: (cx - rect.left) * (W / rect.width),
    y: (cy - rect.top) * (H / rect.height),
  };
}
function inRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

let touchStart = null;
canvas.addEventListener('pointerdown', (ev) => {
  game.sound.ensure();
  const p = canvasPoint(ev);
  touchStart = p;
  if (game.screen === 'menu') {
    const L = menuLayout(game);
    L.keepers.forEach((r, i) => { if (inRect(p, r)) game.keeperIndex = i; });
    L.worlds.forEach((r, i) => {
      if (inRect(p, r)) {
        game.worldIndex = i;
        game.levelIndex = i * 6 + (game.levelIndex % 6);
      }
    });
    L.levels.forEach((r, i) => {
      if (inRect(p, r)) game.levelIndex = game.worldIndex * 6 + i;
    });
    const modes = ['campaign', 'daily', 'endless', 'timetrial'];
    L.modes.forEach((r, i) => { if (inRect(p, r)) game.mode = modes[i]; });
    persistSelection();
    game.setupLevel(game.levelIndex, game.runSeed, { preview: true });
    game.screen = 'menu';
    if (inRect(p, L.start)) game.startRun();
    announce();
    return;
  }
  if (game.screen === 'won' || game.screen === 'lost') {
    const L = endLayout(game);
    if (inRect(p, L.primary)) primaryAction();
    else if (inRect(p, L.menu)) toMenu();
    return;
  }
  if (game.screen !== 'playing') return;
  for (let i = 0; i < TOOL_BUTTONS.length; i++) {
    if (inRect(p, toolRect(i))) {
      const id = TOOL_BUTTONS[i].id;
      if (id === 'flare') game.useFlare();
      else if (id === 'hint') game.useHint();
      else if (id === 'chalk') game.useChalk();
      else if (id === 'rewind') game.useRewind();
      else if (id === 'dash') game.useDash();
      return;
    }
  }
  // Click-to-walk: BFS to the clicked corridor cell.
  const g = boardGeom(game);
  const cx = Math.floor((p.x - g.ox) / g.cell);
  const cy = Math.floor((p.y - g.oy) / g.cell);
  if (cx >= 0 && cy >= 0 && cx < game.maze.cols && cy < game.maze.rows) {
    const target = cy * game.maze.cols + cx;
    const path = bfsPath(game.maze, game.player.cell, target, game.passableEdges());
    if (path && path.length > 1) game.player.path = path.slice(1);
  }
});
canvas.addEventListener('pointerup', (ev) => {
  if (!touchStart || game.screen !== 'playing') { touchStart = null; return; }
  const p = canvasPoint(ev);
  const dx = p.x - touchStart.x, dy = p.y - touchStart.y;
  touchStart = null;
  if (Math.hypot(dx, dy) < 36) return; // it was a tap, handled on down
  const dir = Math.abs(dx) > Math.abs(dy)
    ? { dx: Math.sign(dx), dy: 0 } : { dx: 0, dy: Math.sign(dy) };
  game.player.path = [];
  game.tryStep(dir);
});
