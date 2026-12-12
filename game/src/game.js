// Emberfall Atlas game state, input, wardens and run rules.
// Movement is cell-to-cell with smooth tweening: keyboard (WASD/arrows,
// hold to keep walking), mouse click-to-walk (BFS path), touch swipe.
// Tools that change your route, each at a price: flare (F) widens the
// lantern, hint (H) paints the true route, chalk (C) marks a junction,
// rewind (Z) returns to the last fork, dash (Shift/Space) bursts speed.

import { LEVELS, WORLDS, KEEPERS, MODES, levelSeed } from './worlds.js';
import {
  generateMaze, bfsPath, bfsDistances, neighboursOf, cellXY, edgeKey,
  starsForRun, gradeForRun, scoreForRun, DIRS,
} from './maze.js';
import { hashSeed, clamp, fmtTime } from './rng.js';
import { SoundEngine } from './audio.js';

const SAVE_KEY = 'emberfall-atlas-v1';

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* private mode */ }
  return { stars: {}, best: {}, keeper: 0, world: 0, level: 0, mode: 'campaign', muted: false, wins: 0 };
}
export function storeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ }
}

export class Warden {
  constructor(post, boss) {
    this.cell = post; this.from = post; this.to = post; this.t = 1;
    this.boss = !!boss; this.state = 'patrol'; this.dir = { dx: 0, dy: 1 };
    this.waypoint = null; this.cooldown = 0; this.alert = 0;
  }
  pos(maze) {
    const a = cellXY(maze, this.from), b = cellXY(maze, this.to);
    const t = Math.min(1, this.t);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.save = loadSave();
    this.sound = new SoundEngine();
    this.sound.muted = !!this.save.muted;
    this.screen = 'menu';
    this.mode = this.save.mode || 'campaign';
    this.keeperIndex = this.save.keeper || 0;
    this.worldIndex = this.save.world || 0;
    this.levelIndex = this.save.level || 0;
    this.runSeed = 7;
    this.endlessDepth = 1;
    this.time = 0;
    this.banner = ''; this.bannerUntil = 0;
    this.particles = []; this.floaters = [];
    this.held = new Set();
    this.setupLevel(this.levelIndex, this.runSeed, { preview: true });
  }

  get keeper() { return KEEPERS[this.keeperIndex]; }
  get world() { return WORLDS[this.level.world]; }

  levelForMode() {
    if (this.mode === 'daily') {
      const d = new Date();
      const daySeed = hashSeed(d.getFullYear(), d.getMonth() + 1, d.getDate());
      return { level: LEVELS[daySeed % LEVELS.length], seed: daySeed };
    }
    if (this.mode === 'endless') {
      const idx = Math.min(LEVELS.length - 1, (this.endlessDepth - 1) * 2 + 6);
      return { level: LEVELS[idx], seed: hashSeed('endless', this.endlessDepth, Date.now() & 0xffff) };
    }
    return { level: LEVELS[this.levelIndex], seed: this.runSeed };
  }

  setupLevel(levelIndex, seed, opts = {}) {
    this.levelIndex = levelIndex;
    this.level = LEVELS[levelIndex];
    this.maze = generateMaze(this.level, levelSeed(levelIndex, seed));
    this.sound.world = this.level.world;
    const start = cellXY(this.maze, this.maze.start);
    this.player = {
      cell: this.maze.start, from: this.maze.start, to: this.maze.start,
      t: 1, x: start.x, y: start.y, dir: { dx: 1, dy: 0 }, path: [],
      lastFork: this.maze.start,
    };
    this.explored = new Set();
    this.keysHeld = new Set();
    this.keysTaken = new Set();
    this.doorsOpen = new Set();
    this.switchOn = false;
    this.gemsGot = new Set();
    this.heartsTaken = new Set();
    this.maxHearts = this.keeper.hearts;
    this.hearts = this.maxHearts;
    this.steps = 0; this.seconds = 0; this.toolsUsed = 0;
    this.flares = 3; this.flareUntil = 0; this.hintUntil = 0; this.hintPath = [];
    this.chalk = new Set(); this.dashUntil = 0; this.invulnUntil = 0;
    this.portalCooldown = 0; this.shake = 0; this.trail = [];
    this.wardens = this.maze.wardenPosts.map((post, i) =>
      new Warden(post, this.level.boss && i === 0));
    this.reveal(this.maze.start);
    if (!opts.preview) {
      this.screen = 'playing';
      this.say(this.objectiveText(), 3.2);
    }
  }

  startRun() {
    this.sound.ensure();
    if (this.mode === 'campaign' || this.mode === 'timetrial') {
      this.runSeed = (Date.now() & 0xffffff) || 7;
      this.setupLevel(this.levelIndex, this.runSeed);
    } else {
      const { level, seed } = this.levelForMode();
      this.setupLevel(level.index, seed);
    }
    if (this.mode === 'timetrial') {
      this.say(`Time Trial — beat par ${fmtTime(this.maze.parSeconds)}!`, 3.2);
    }
  }

  fogRadius() {
    const base = this.level.fog + this.keeper.fogBonus;
    return this.time < this.flareUntil ? base + 2.2 : base;
  }

  reveal(cell) {
    const r = Math.ceil(this.fogRadius());
    const { x, y } = cellXY(this.maze, cell);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.hypot(dx, dy) > this.fogRadius() + 0.4) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.maze.cols || ny >= this.maze.rows) continue;
      this.explored.add(ny * this.maze.cols + nx);
    }
  }

  blockedEdges() {
    const blocked = new Set();
    for (const [edge] of this.maze.doors) if (!this.doorsOpen.has(edge)) blocked.add(edge);
    if (this.maze.switchGate && !this.switchOn) blocked.add(this.maze.switchGate.edge);
    return blocked;
  }

  // Edges the keeper may cross right now (a held key opens its door).
  passableEdges() {
    const blocked = new Set();
    for (const [edge, door] of this.maze.doors) {
      if (!this.doorsOpen.has(edge) && !this.keysHeld.has(door.index)) blocked.add(edge);
    }
    if (this.maze.switchGate && !this.switchOn) blocked.add(this.maze.switchGate.edge);
    return blocked;
  }

  objectiveText() {
    const total = this.maze.doors.size;
    const opened = this.doorsOpen.size;
    if (opened < total) {
      const next = [...this.maze.doors.values()].find((d) => !this.doorsOpen.has(
        [...this.maze.doors.entries()].find(([, v]) => v === d)[0]));
      const names = ['golden', 'violet', 'teal'];
      if (next && this.keysHeld.has(next.index)) {
        return `You hold the ${names[next.index]} key — open its door!`;
      }
      return `Find the ${names[next ? next.index : 0]} key in a dead end — dodge the ${this.world.warden.toLowerCase()}s!`;
    }
    if (this.maze.switchGate && !this.switchOn) return 'Stand on the sun switch to drop the light-gate!';
    return 'The way is open — reach the golden gate!';
  }

  say(text, seconds = 2.6) {
    this.banner = text;
    this.bannerUntil = this.time + seconds;
  }

  burst(x, y, color, n = 16) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
        life: 0.7 + Math.random() * 0.5, t: 0, color, size: 2 + Math.random() * 3,
      });
    }
  }
  floatText(x, y, text, color = '#ffe66d') {
    this.floaters.push({ x, y, text, color, t: 0 });
  }

  tryStep(dir) {
    const p = this.player;
    if (p.t < 1) return false;
    const { x, y } = cellXY(this.maze, p.cell);
    const nx = x + dir.dx, ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= this.maze.cols || ny >= this.maze.rows) return false;
    const target = ny * this.maze.cols + nx;
    if (!neighboursOf(this.maze, p.cell).includes(target)) {
      p.dir = dir;
      return false;
    }
    const edge = edgeKey(p.cell, target);
    const door = this.maze.doors.get(edge);
    if (door && !this.doorsOpen.has(edge)) {
      if (!this.keysHeld.has(door.index)) {
        this.say('Locked — its key hides in a dead end.', 1.8);
        this.sound.hurt();
        return false;
      }
      this.doorsOpen.add(edge);
      door.open = true;
      this.sound.door();
      const c = cellXY(this.maze, target);
      this.burst((x + c.x) / 2, (y + c.y) / 2, '#ffcf3f', 22);
      this.floatText(c.x, c.y - 0.4, 'Door opened!');
      this.say(this.objectiveText(), 2.6);
    }
    if (this.maze.switchGate && edge === this.maze.switchGate.edge && !this.switchOn) {
      this.say('A light-gate — find the sun switch first.', 1.8);
      return false;
    }
    p.from = p.cell; p.to = target; p.t = 0; p.dir = dir;
    p.cell = target;
    this.steps++;
    if (neighboursOf(this.maze, target).length >= 3) p.lastFork = target;
    this.sound.step_();
    return true;
  }

  onArrive(cell) {
    const { x, y } = cellXY(this.maze, cell);
    this.reveal(cell);
    for (const key of this.maze.keys) {
      if (key.cell === cell && !this.keysTaken.has(key.index)) {
        this.keysTaken.add(key.index);
        this.keysHeld.add(key.index);
        this.sound.key();
        this.burst(x, y, '#ffcf3f', 20);
        this.floatText(x, y - 0.5, 'Key found!');
        this.say(this.objectiveText(), 2.6);
      }
    }
    if (this.maze.gems.includes(cell) && !this.gemsGot.has(cell)) {
      this.gemsGot.add(cell);
      this.sound.gem();
      this.burst(x, y, '#7df9ff', 12);
      this.floatText(x, y - 0.5, '+350', '#7df9ff');
    }
    if (this.maze.heartCells.includes(cell) && !this.heartsTaken.has(cell)) {
      this.heartsTaken.add(cell);
      this.hearts = Math.min(this.maxHearts, this.hearts + 1);
      this.floatText(x, y - 0.5, '+1 heart', '#ff8fab');
      this.burst(x, y, '#ff8fab', 14);
    }
    if (this.maze.switchGate && cell === this.maze.switchGate.switchCell && !this.switchOn) {
      this.switchOn = true;
      this.maze.switchGate.open = true;
      this.sound.switchOn();
      this.burst(x, y, '#ffe66d', 26);
      this.floatText(x, y - 0.5, 'Light-gate down!');
      this.say(this.objectiveText(), 2.6);
    }
    if (this.maze.portal && this.time > this.portalCooldown
      && (cell === this.maze.portal.a || cell === this.maze.portal.b)) {
      const dest = cell === this.maze.portal.a ? this.maze.portal.b : this.maze.portal.a;
      const d = cellXY(this.maze, dest);
      this.burst(x, y, '#b07fff', 24);
      this.player.cell = dest; this.player.from = dest; this.player.to = dest;
      this.player.x = d.x; this.player.y = d.y; this.player.path = [];
      this.portalCooldown = this.time + 1.2;
      this.sound.portal();
      this.burst(d.x, d.y, '#b07fff', 24);
      this.floatText(d.x, d.y - 0.5, 'Portal!', '#d8b4fe');
      this.reveal(dest);
    }
    if (cell === this.maze.exit) this.winRun();
  }

  hurt(source) {
    if (this.time < this.invulnUntil || this.screen !== 'playing') return;
    this.hearts--;
    this.invulnUntil = this.time + 1.6;
    this.shake = 0.35;
    this.sound.hurt();
    const { x, y } = cellXY(this.maze, this.player.cell);
    this.burst(x, y, '#ff5d5d', 18);
    this.floatText(x, y - 0.6, source === 'trap' ? 'Spikes!' : 'Caught!', '#ff8fab');
    if (this.hearts <= 0) {
      this.screen = 'lost';
      this.bannerUntil = 0;
      this.sound.lose();
    } else {
      this.say(`${this.hearts} heart${this.hearts === 1 ? '' : 's'} left — keep moving!`, 2);
    }
  }

  winRun() {
    this.screen = 'won';
    this.bannerUntil = 0;
    this.sound.win();
    const stars = starsForRun(this.steps, this.maze.parSteps, this.hearts, this.maxHearts);
    const grade = gradeForRun(this.steps, this.maze.parSteps, this.seconds,
      this.maze.parSeconds, this.gemsGot.size, this.maze.gems.length);
    const score = scoreForRun({
      steps: this.steps, parSteps: this.maze.parSteps, seconds: this.seconds,
      gems: this.gemsGot.size, heartsLeft: this.hearts, toolsUsed: this.toolsUsed,
    });
    this.result = { stars, grade, score };
    const id = this.level.index;
    this.save.stars[id] = Math.max(this.save.stars[id] || 0, stars);
    const prevBest = this.save.best[id];
    this.result.newBest = !prevBest || score > prevBest.score;
    if (this.result.newBest) {
      this.save.best[id] = { score, seconds: Math.round(this.seconds), steps: this.steps };
    }
    this.save.wins = (this.save.wins || 0) + 1;
    storeSave(this.save);
    const e = cellXY(this.maze, this.maze.exit);
    this.burst(e.x, e.y, '#ffe66d', 60);
  }

  useFlare() {
    if (this.screen !== 'playing' || this.flares <= 0) return;
    this.flares--; this.toolsUsed++;
    this.flareUntil = this.time + 6;
    this.reveal(this.player.cell);
    this.sound.flare();
    this.say('Flare lit — the fog pulls back!', 1.8);
  }
  useHint() {
    if (this.screen !== 'playing') return;
    this.toolsUsed++;
    // True route: to next key, else switch, else exit.
    let target = this.maze.exit;
    const nextDoor = [...this.maze.doors.values()]
      .sort((a, b) => a.index - b.index)
      .find((d) => !this.doorsOpen.has(
        [...this.maze.doors.entries()].find(([, v]) => v === d)[0]));
    if (nextDoor && !this.keysHeld.has(nextDoor.index)) target = nextDoor.keyCell;
    else if (this.maze.switchGate && !this.switchOn
      && (!nextDoor || this.keysHeld.has(nextDoor.index))) {
      // Only point at the switch once doors no longer block the way.
      if (!nextDoor) target = this.maze.switchGate.switchCell;
    }
    const path = bfsPath(this.maze, this.player.cell, target, this.passableEdges())
      || bfsPath(this.maze, this.player.cell, target, this.blockedEdges());
    this.hintPath = path || [];
    this.hintUntil = this.time + 5;
    this.sound.flare();
    this.say('Hint — follow the golden thread (−60).', 1.8);
  }
  useChalk() {
    if (this.screen !== 'playing') return;
    this.toolsUsed++;
    this.chalk.add(this.player.cell);
    this.say('Chalk mark left at this junction.', 1.4);
  }
  useRewind() {
    if (this.screen !== 'playing' || this.player.t < 1) return;
    this.toolsUsed++;
    const fork = this.player.lastFork;
    const path = bfsPath(this.maze, this.player.cell, fork, this.passableEdges());
    if (path && path.length > 1) {
      this.player.path = path.slice(1);
      this.say('Rewinding to the last fork (−80).', 1.6);
    }
  }
  useDash() {
    if (this.screen !== 'playing') return;
    this.dashUntil = this.time + 0.9;
    this.sound.dash();
  }

  updateWardens(dt) {
    const playerCell = this.player.cell;
    const senseR = this.keeper.id === 'nix' ? 4.2 : 5.2;
    for (const w of this.wardens) {
      w.cooldown = Math.max(0, w.cooldown - dt);
      if (w.t < 1) {
        w.t = Math.min(1, w.t + dt / (w.boss ? 0.34 : 0.42));
        continue;
      }
      w.cell = w.to;
      const distToPlayer = bfsDistances(this.maze, w.cell, this.blockedEdges());
      const pd = distToPlayer.get(playerCell);
      const hunting = pd !== undefined && pd <= senseR;
      w.state = hunting ? 'hunt' : 'patrol';
      w.alert = clamp(w.alert + (hunting ? dt * 2 : -dt), 0, 1);
      let next = null;
      if (hunting && pd > 0) {
        const path = bfsPath(this.maze, w.cell, playerCell, this.blockedEdges());
        if (path && path.length > 1) next = path[1];
      } else {
        if (!w.waypoint || w.cell === w.waypoint) {
          const cells = [...distToPlayer.keys()];
          w.waypoint = cells[Math.floor(Math.random() * cells.length)];
        }
        const path = bfsPath(this.maze, w.cell, w.waypoint, this.blockedEdges());
        if (path && path.length > 1) next = path[1];
      }
      if (next !== null && next !== undefined) {
        const a = cellXY(this.maze, w.cell), b = cellXY(this.maze, next);
        w.dir = { dx: b.x - a.x, dy: b.y - a.y };
        w.from = w.cell; w.to = next; w.t = 0;
      }
      // Contact: same cell, or crossing paths.
      if (w.cell === playerCell || (w.to === playerCell && this.player.t >= 1)) {
        this.hurt('warden');
        w.cooldown = 1;
      }
    }
  }

  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt);
    for (const p of this.particles) {
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 2.4 * dt;
    }
    this.particles = this.particles.filter((p) => p.t < p.life);
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter((f) => f.t < 1.4);
    this.sound.updateMusic(dt, this.screen === 'playing' || this.screen === 'menu');
    if (this.screen !== 'playing') return;
    this.seconds += dt;

    const p = this.player;
    if (p.t < 1) {
      const speed = 6.2 * this.keeper.speed * (this.time < this.dashUntil ? 1.9 : 1);
      p.t = Math.min(1, p.t + dt * speed);
      const a = cellXY(this.maze, p.from), b = cellXY(this.maze, p.to);
      p.x = a.x + (b.x - a.x) * p.t;
      p.y = a.y + (b.y - a.y) * p.t;
      this.trail.push({ x: p.x, y: p.y, t: this.time });
      if (this.trail.length > 26) this.trail.shift();
      if (p.t >= 1) this.onArrive(p.cell);
    } else {
      p.x = cellXY(this.maze, p.cell).x;
      p.y = cellXY(this.maze, p.cell).y;
      if (p.path.length) {
        const next = p.path[0];
        const a = cellXY(this.maze, p.cell), b = cellXY(this.maze, next);
        const dir = { dx: Math.sign(b.x - a.x), dy: Math.sign(b.y - a.y) };
        if (this.tryStep(dir)) p.path.shift();
        else p.path = [];
      } else if (this.held.size) {
        const dirName = [...this.held].pop();
        const dir = DIRS.find((d) => d.name === dirName);
        if (dir) this.tryStep(dir);
      }
    }
    // Traps: telegraphed cycle — spikes rise for 40% of the period.
    for (const trap of this.maze.traps) {
      if (trap.cell !== p.cell || p.t < 1) continue;
      const phase = ((this.time + trap.phase) % trap.period) / trap.period;
      if (phase > 0.6 && phase < 0.98) this.hurt('trap');
    }
    this.updateWardens(dt);
    // Warden contact while tweening into the player's cell.
    for (const w of this.wardens) {
      const wp = w.pos(this.maze);
      if (Math.hypot(wp.x - p.x, wp.y - p.y) < 0.42) this.hurt('warden');
    }
  }

  liveScore() {
    return Math.max(0, scoreForRun({
      steps: this.steps, parSteps: this.maze.parSteps, seconds: this.seconds,
      gems: this.gemsGot.size, heartsLeft: this.hearts, toolsUsed: this.toolsUsed,
    }));
  }

  totalStars() {
    return Object.values(this.save.stars).reduce((a, b) => a + b, 0);
  }
}

export { MODES, fmtTime };
