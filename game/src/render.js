// Emberfall Atlas renderer: every pixel is drawn in code on one
// 1280x720 canvas — themed hedge/stone/crystal walls, a lantern-lit
// keeper, patrolling wardens with vision glow, fog that hides the
// maze, a parchment map that fills as you walk, and a world-map menu.
// Screenshot rule: maze, goal, danger and HUD read in three seconds.

import { WORLDS, KEEPERS, MODES, KEY_COLORS, LEVELS } from './worlds.js';
import { cellXY, neighboursOf, edgeKey } from './maze.js';
import { clamp, fmtTime, hashSeed, makeRng } from './rng.js';

export const W = 1280, H = 720;
const BOARD = { x: 16, y: 72, w: 880, h: 632 };
const PANEL = { x: 912, y: 72, w: 352, h: 632 };

export function boardGeom(game) {
  const { cols, rows } = game.maze;
  const cell = Math.min(BOARD.w / cols, BOARD.h / rows);
  return {
    cell,
    ox: BOARD.x + (BOARD.w - cell * cols) / 2,
    oy: BOARD.y + (BOARD.h - cell * rows) / 2,
  };
}
function px(g, x, y) { return [g.ox + (x + 0.5) * g.cell, g.oy + (y + 0.5) * g.cell]; }

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(ctx, s, x, y, size, color, align = 'left', weight = 700, font = 'Georgia, serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
function shadowText(ctx, s, x, y, size, color, align = 'center') {
  ctx.font = `800 ${size}px Georgia, serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillText(s, x + 2, y + 3);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

// ---------------------------------------------------------------- keeper
export function drawKeeper(ctx, keeper, cx, cy, s, dir, bob, blink) {
  ctx.save();
  ctx.translate(cx, cy + Math.sin(bob) * s * 0.04);
  // lantern glow
  const glow = ctx.createRadialGradient(s * 0.55, s * 0.1, 2, s * 0.55, s * 0.1, s * 1.5);
  glow.addColorStop(0, 'rgba(255,190,80,.5)');
  glow.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(s * 0.55, s * 0.1, s * 1.5, 0, Math.PI * 2); ctx.fill();
  // tail
  ctx.strokeStyle = keeper.body; ctx.lineWidth = s * 0.22; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, s * 0.35);
  ctx.quadraticCurveTo(-s * 0.85, s * 0.2, -s * 0.8, -s * 0.25 + Math.sin(bob * 1.4) * s * 0.08);
  ctx.stroke();
  ctx.strokeStyle = keeper.belly; ctx.lineWidth = s * 0.13;
  ctx.beginPath();
  ctx.moveTo(-s * 0.8, -s * 0.1);
  ctx.quadraticCurveTo(-s * 0.82, -s * 0.28, -s * 0.8, -s * 0.25 + Math.sin(bob * 1.4) * s * 0.08);
  ctx.stroke();
  // body cloak
  ctx.fillStyle = keeper.body;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.55);
  ctx.quadraticCurveTo(s * 0.52, -s * 0.1, s * 0.46, s * 0.62);
  ctx.quadraticCurveTo(0, s * 0.78, -s * 0.46, s * 0.62);
  ctx.quadraticCurveTo(-s * 0.52, -s * 0.1, 0, -s * 0.55);
  ctx.fill();
  ctx.fillStyle = keeper.belly;
  ctx.beginPath(); ctx.ellipse(0, s * 0.28, s * 0.26, s * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  // head + ears by species
  ctx.fillStyle = keeper.body;
  const ear = (ex, ey, w2, h2, rot) => {
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-w2, 0); ctx.lineTo(0, -h2); ctx.lineTo(w2, 0); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = keeper.ear;
    ctx.beginPath();
    ctx.moveTo(-w2 * 0.5, -h2 * 0.12); ctx.lineTo(0, -h2 * 0.72); ctx.lineTo(w2 * 0.5, -h2 * 0.12);
    ctx.closePath(); ctx.fill();
    ctx.restore(); ctx.fillStyle = keeper.body;
  };
  if (keeper.species === 'rabbit') {
    ear(-s * 0.2, -s * 0.78, s * 0.11, s * 0.62, -0.12);
    ear(s * 0.2, -s * 0.78, s * 0.11, s * 0.62, 0.12);
  } else if (keeper.species === 'bear' || keeper.species === 'mouse') {
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.arc(sx * s * 0.3, -s * 0.82, s * 0.17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = keeper.ear;
      ctx.beginPath(); ctx.arc(sx * s * 0.3, -s * 0.82, s * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = keeper.body;
    }
  } else {
    ear(-s * 0.27, -s * 0.72, s * 0.16, s * 0.42, -0.18);
    ear(s * 0.27, -s * 0.72, s * 0.16, s * 0.42, 0.18);
  }
  ctx.beginPath(); ctx.arc(0, -s * 0.52, s * 0.42, 0, Math.PI * 2); ctx.fill();
  // muzzle + face (looks toward travel direction)
  const lx = dir.dx * s * 0.1, ly = dir.dy * s * 0.06;
  ctx.fillStyle = keeper.belly;
  ctx.beginPath(); ctx.ellipse(lx, -s * 0.36 + ly, s * 0.24, s * 0.17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath(); ctx.ellipse(lx, -s * 0.44 + ly, s * 0.07, s * 0.05, 0, 0, Math.PI * 2); ctx.fill();
  for (const sx of [-1, 1]) {
    if (blink) {
      ctx.strokeStyle = '#2b2118'; ctx.lineWidth = s * 0.045;
      ctx.beginPath();
      ctx.moveTo(sx * s * 0.18 - s * 0.07 + lx, -s * 0.58 + ly);
      ctx.lineTo(sx * s * 0.18 + s * 0.07 + lx, -s * 0.58 + ly);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#2b2118';
      ctx.beginPath(); ctx.arc(sx * s * 0.18 + lx, -s * 0.58 + ly, s * 0.062, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(sx * s * 0.18 + lx + s * 0.02, -s * 0.6 + ly, s * 0.022, 0, Math.PI * 2); ctx.fill();
    }
  }
  // scarf
  ctx.fillStyle = '#ffd166';
  rr(ctx, -s * 0.3, -s * 0.24, s * 0.6, s * 0.14, s * 0.07); ctx.fill();
  // lantern in paw
  const lx2 = s * 0.55, ly2 = s * 0.12 + Math.sin(bob * 1.7) * s * 0.05;
  ctx.strokeStyle = '#5b4326'; ctx.lineWidth = s * 0.05;
  ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.05); ctx.lineTo(lx2, ly2 - s * 0.22); ctx.stroke();
  ctx.fillStyle = '#3a2c1c';
  rr(ctx, lx2 - s * 0.14, ly2 - s * 0.24, s * 0.28, s * 0.42, s * 0.06); ctx.fill();
  const flame = ctx.createRadialGradient(lx2, ly2, 1, lx2, ly2, s * 0.2);
  flame.addColorStop(0, '#fff6d8'); flame.addColorStop(0.5, '#ffc94d'); flame.addColorStop(1, '#ff8c1a');
  ctx.fillStyle = flame;
  ctx.beginPath(); ctx.ellipse(lx2, ly2, s * 0.1, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawWarden(ctx, world, cx, cy, s, dir, alert, boss, t) {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = boss ? 1.45 : 1;
  ctx.scale(scale, scale);
  if (alert > 0.05) {
    const cone = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 2.6);
    cone.addColorStop(0, `rgba(255,60,60,${0.20 * alert})`);
    cone.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = cone;
    ctx.beginPath(); ctx.arc(0, 0, s * 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // stone body
  const grad = ctx.createLinearGradient(0, -s, 0, s);
  grad.addColorStop(0, '#8d99ae'); grad.addColorStop(1, '#4a5568');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-s * 0.42, s * 0.66);
  ctx.quadraticCurveTo(-s * 0.55, -s * 0.5, 0, -s * 0.78);
  ctx.quadraticCurveTo(s * 0.55, -s * 0.5, s * 0.42, s * 0.66);
  ctx.quadraticCurveTo(0, s * 0.82, -s * 0.42, s * 0.66);
  ctx.fill();
  // wings
  ctx.fillStyle = '#5b6b82';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * s * 0.36, -s * 0.3);
    ctx.quadraticCurveTo(sx * s * 0.85, -s * 0.05 + Math.sin(t * 3) * s * 0.06, sx * s * 0.5, s * 0.55);
    ctx.quadraticCurveTo(sx * s * 0.3, s * 0.2, sx * s * 0.36, -s * 0.3);
    ctx.fill();
  }
  // belly plate + cracks
  ctx.fillStyle = '#aeb9cc';
  ctx.beginPath(); ctx.ellipse(0, s * 0.22, s * 0.27, s * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,50,70,.5)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, -s * 0.05); ctx.lineTo(s * 0.02, s * 0.2); ctx.lineTo(-s * 0.08, s * 0.42);
  ctx.stroke();
  // brow + glowing eyes look toward travel
  const lx = dir.dx * s * 0.09, ly = dir.dy * s * 0.05;
  ctx.fillStyle = '#39445a';
  rr(ctx, -s * 0.4, -s * 0.66, s * 0.8, s * 0.2, s * 0.09); ctx.fill();
  for (const sx of [-1, 1]) {
    const eg = ctx.createRadialGradient(sx * s * 0.19 + lx, -s * 0.4 + ly, 1,
      sx * s * 0.19 + lx, -s * 0.4 + ly, s * 0.17);
    eg.addColorStop(0, '#fff1f1'); eg.addColorStop(0.35, '#ff4d4d'); eg.addColorStop(1, 'rgba(255,0,0,0)');
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.arc(sx * s * 0.19 + lx, -s * 0.4 + ly, s * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath(); ctx.arc(sx * s * 0.19 + lx, -s * 0.4 + ly, s * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  // beak / maw
  ctx.fillStyle = '#2f3a4d';
  ctx.beginPath();
  ctx.moveTo(-s * 0.11, -s * 0.24 + ly); ctx.lineTo(s * 0.11, -s * 0.24 + ly);
  ctx.lineTo(0, -s * 0.06 + ly); ctx.closePath(); ctx.fill();
  if (boss) {
    // crown of the world accent
    ctx.fillStyle = world.accent;
    ctx.beginPath();
    ctx.moveTo(-s * 0.34, -s * 0.72);
    ctx.lineTo(-s * 0.34, -s * 1.0); ctx.lineTo(-s * 0.17, -s * 0.82);
    ctx.lineTo(0, -s * 1.08); ctx.lineTo(s * 0.17, -s * 0.82);
    ctx.lineTo(s * 0.34, -s * 1.0); ctx.lineTo(s * 0.34, -s * 0.72);
    ctx.closePath(); ctx.fill();
  }
  // talons
  ctx.strokeStyle = '#2f3a4d'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * s * 0.18, s * 0.72); ctx.lineTo(sx * s * 0.18, s * 0.86);
    ctx.moveTo(sx * s * 0.18, s * 0.86); ctx.lineTo(sx * s * 0.3, s * 0.92);
    ctx.stroke();
  }
  if (alert > 0.6) text(ctx, '!', 0, -s * 1.25, s * 0.62, '#ff5d5d', 'center', 900);
  ctx.restore();
}

// ------------------------------------------------------------------ board
function drawBoard(ctx, game) {
  const { maze, world } = game;
  const g = boardGeom(game);
  const t = game.time;
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake * 22,
      (Math.random() - 0.5) * game.shake * 22);
  }
  // frame + floor
  rr(ctx, BOARD.x - 6, BOARD.y - 6, BOARD.w + 12, BOARD.h + 12, 18);
  ctx.fillStyle = '#0b1026'; ctx.fill();
  ctx.strokeStyle = world.accent; ctx.lineWidth = 2; ctx.stroke();
  const sky = ctx.createLinearGradient(0, BOARD.y, 0, BOARD.y + BOARD.h);
  sky.addColorStop(0, world.sky[1]); sky.addColorStop(1, world.sky[0]);
  ctx.fillStyle = sky;
  ctx.fillRect(g.ox, g.oy, g.cell * maze.cols, g.cell * maze.rows);
  const decoRng = makeRng(hashSeed(game.level.index, 'deco'));
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    ctx.fillStyle = (x + y) % 2 ? world.floorA : world.floorB;
    ctx.fillRect(g.ox + x * g.cell, g.oy + y * g.cell, g.cell + 0.5, g.cell + 0.5);
    const r = decoRng();
    if (r < 0.16) {
      const [cx, cy] = px(g, x, y);
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.beginPath();
      ctx.arc(cx + (decoRng() - 0.5) * g.cell * 0.5,
        cy + (decoRng() - 0.5) * g.cell * 0.5, Math.max(1.2, g.cell * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // hint thread
  if (t < game.hintUntil && game.hintPath.length > 1) {
    ctx.strokeStyle = 'rgba(255,214,64,.9)';
    ctx.lineWidth = Math.max(3, g.cell * 0.14);
    ctx.lineCap = 'round'; ctx.setLineDash([2, g.cell * 0.42]);
    ctx.beginPath();
    game.hintPath.forEach((c, i) => {
      const { x, y } = cellXY(maze, c);
      const [cx, cy] = px(g, x, y);
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  // chalk marks
  for (const c of game.chalk) {
    const { x, y } = cellXY(maze, c);
    const [cx, cy] = px(g, x, y);
    const s = g.cell * 0.24;
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s);
    ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s);
    ctx.stroke();
  }
  // traps (telegraphed: cracks glow, then spikes rise)
  for (const trap of maze.traps) {
    const { x, y } = cellXY(maze, trap.cell);
    const [cx, cy] = px(g, x, y);
    const phase = ((t + trap.phase) % trap.period) / trap.period;
    const warn = phase > 0.45 && phase <= 0.6;
    const up = phase > 0.6 && phase < 0.98
      ? Math.min(1, (phase - 0.6) / 0.06) : 0;
    ctx.fillStyle = warn ? 'rgba(255,90,90,.4)' : 'rgba(0,0,0,.28)';
    rr(ctx, cx - g.cell * 0.4, cy - g.cell * 0.4, g.cell * 0.8, g.cell * 0.8, 6); ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const bx = cx + i * g.cell * 0.24, by = cy + j * g.cell * 0.24 + g.cell * 0.14;
      const hgt = g.cell * (0.08 + 0.34 * up);
      ctx.beginPath();
      ctx.moveTo(bx - g.cell * 0.09, by); ctx.lineTo(bx, by - hgt);
      ctx.lineTo(bx + g.cell * 0.09, by); ctx.closePath(); ctx.fill();
    }
  }
  // portal pair
  if (maze.portal) {
    for (const c of [maze.portal.a, maze.portal.b]) {
      const { x, y } = cellXY(maze, c);
      const [cx, cy] = px(g, x, y);
      for (let i = 3; i >= 1; i--) {
        ctx.strokeStyle = `rgba(176,127,255,${0.25 + i * 0.2})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(cx, cy, g.cell * 0.13 * i, g.cell * 0.2 * i, t * 1.6 + i, 0, Math.PI * 2);
        ctx.stroke();
      }
      text(ctx, '◉', cx, cy, g.cell * 0.5, '#e9d5ff', 'center', 900);
    }
  }
  // switch
  if (maze.switchGate) {
    const { x, y } = cellXY(maze, maze.switchGate.switchCell);
    const [cx, cy] = px(g, x, y);
    const on = game.switchOn;
    ctx.fillStyle = on ? '#ffe66d' : '#8a6d1f';
    ctx.beginPath(); ctx.arc(cx, cy, g.cell * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#fff3b0' : '#5c4a14'; ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * g.cell * 0.38, cy + Math.sin(a) * g.cell * 0.38);
      ctx.lineTo(cx + Math.cos(a) * g.cell * 0.5, cy + Math.sin(a) * g.cell * 0.5);
      ctx.stroke();
    }
    text(ctx, on ? '☀' : '☾', cx, cy + 1, g.cell * 0.44, on ? '#7c5a00' : '#ffe9a8', 'center', 900);
  }
  // gems + hearts + keys
  for (const c of maze.gems) {
    if (game.gemsGot.has(c)) continue;
    const { x, y } = cellXY(maze, c);
    const [cx, cy0] = px(g, x, y);
    const cy = cy0 + Math.sin(t * 2.4 + c) * g.cell * 0.07;
    const s = g.cell * 0.26;
    ctx.fillStyle = 'rgba(125,249,255,.3)';
    ctx.beginPath(); ctx.arc(cx, cy, s * 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#54e0ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.7, cy - s * 0.2);
    ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s * 0.7, cy - s * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.7, cy - s * 0.2); ctx.lineTo(cx, cy - s * 0.2);
    ctx.closePath(); ctx.fill();
  }
  for (const c of maze.heartCells) {
    if (game.heartsTaken.has(c)) continue;
    const { x, y } = cellXY(maze, c);
    const [cx, cy] = px(g, x, y);
    text(ctx, '♥', cx, cy + Math.sin(t * 3) * 3, g.cell * 0.62, '#ff6b9d', 'center', 900);
  }
  for (const key of maze.keys) {
    if (game.keysTaken.has(key.index)) continue;
    const { x, y } = cellXY(maze, key.cell);
    const [cx, cy0] = px(g, x, y);
    const cy = cy0 + Math.sin(t * 2.8 + key.index * 2) * g.cell * 0.08;
    const col = KEY_COLORS[key.index];
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, g.cell * 0.85);
    glow.addColorStop(0, col.glow); glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, g.cell * 0.85, 0, Math.PI * 2); ctx.fill();
    drawKey(ctx, cx, cy, g.cell * 0.52, col, -0.6);
  }
  // start flag
  {
    const { x, y } = cellXY(maze, maze.start);
    const [cx, cy] = px(g, x, y);
    ctx.strokeStyle = '#e8e3d5'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - g.cell * 0.3, cy + g.cell * 0.4);
    ctx.lineTo(cx - g.cell * 0.3, cy - g.cell * 0.42); ctx.stroke();
    ctx.fillStyle = '#57c98c';
    ctx.beginPath();
    ctx.moveTo(cx - g.cell * 0.3, cy - g.cell * 0.42);
    ctx.lineTo(cx + g.cell * 0.12, cy - g.cell * 0.28);
    ctx.lineTo(cx - g.cell * 0.3, cy - g.cell * 0.14);
    ctx.closePath(); ctx.fill();
    text(ctx, 'START', cx, cy + g.cell * 0.52, Math.max(10, g.cell * 0.3), '#a7f3c9', 'center', 900);
  }
  // walls (three passes: shadow, body, highlight) + hedge blobs
  const wallSegs = [];
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const w = maze.walls[y * maze.cols + x];
    const x0 = g.ox + x * g.cell, y0 = g.oy + y * g.cell;
    if (w & 1) wallSegs.push([x0, y0, x0 + g.cell, y0]);
    if (w & 8) wallSegs.push([x0, y0, x0, y0 + g.cell]);
    if (y === maze.rows - 1 && (w & 4)) wallSegs.push([x0, y0 + g.cell, x0 + g.cell, y0 + g.cell]);
    if (x === maze.cols - 1 && (w & 2)) wallSegs.push([x0 + g.cell, y0, x0 + g.cell, y0 + g.cell]);
  }
  const passes = [
    [world.wallDark, g.cell * 0.34, g.cell * 0.05],
    [world.wall, g.cell * 0.26, 0],
    [world.wallHi, g.cell * 0.1, -g.cell * 0.06],
  ];
  ctx.lineCap = 'round';
  for (const [color, width, off] of passes) {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(3, width);
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of wallSegs) {
      ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off);
    }
    ctx.stroke();
  }
  // doors + light-gate on their edges
  for (const [edge, door] of maze.doors) {
    if (game.doorsOpen.has(edge)) continue;
    const a = cellXY(maze, door.a), b = cellXY(maze, door.b);
    const [ax, ay] = px(g, a.x, a.y), [bx, by] = px(g, b.x, b.y);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const col = KEY_COLORS[door.index];
    const horiz = a.y === b.y;
    ctx.save(); ctx.translate(mx, my); if (!horiz) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = col.dark;
    rr(ctx, -g.cell * 0.16, -g.cell * 0.52, g.cell * 0.32, g.cell * 1.04, 6); ctx.fill();
    ctx.fillStyle = col.main;
    rr(ctx, -g.cell * 0.11, -g.cell * 0.46, g.cell * 0.22, g.cell * 0.92, 5); ctx.fill();
    ctx.fillStyle = '#2b2118';
    ctx.beginPath(); ctx.arc(0, -g.cell * 0.08, g.cell * 0.09, 0, Math.PI * 2); ctx.fill();
    rr(ctx, -g.cell * 0.035, -g.cell * 0.08, g.cell * 0.07, g.cell * 0.2, 3); ctx.fill();
    ctx.restore();
  }
  if (maze.switchGate && !game.switchOn) {
    const a = cellXY(maze, maze.switchGate.a), b = cellXY(maze, maze.switchGate.b);
    const [ax, ay] = px(g, a.x, a.y), [bx, by] = px(g, b.x, b.y);
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const horiz = a.y === b.y;
    ctx.save(); ctx.translate(mx, my); if (!horiz) ctx.rotate(Math.PI / 2);
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = `rgba(125,249,255,${0.55 + 0.35 * Math.sin(t * 5 + i)})`;
      ctx.lineWidth = Math.max(2.5, g.cell * 0.07);
      ctx.beginPath();
      ctx.moveTo(0, i * g.cell * 0.2 - g.cell * 0.08);
      ctx.lineTo(0, i * g.cell * 0.2 + g.cell * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }
  // fog: unexplored is near-black, explored-but-unlit is dimmed
  const p = game.player;
  const fogR = game.fogRadius();
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const id = y * maze.cols + x;
    const d = Math.hypot(x - p.x, y - p.y);
    if (d <= fogR) continue;
    const alpha = game.explored.has(id)
      ? clamp(0.22 + (d - fogR) * 0.08, 0.22, 0.5)
      : clamp(0.72 + (d - fogR) * 0.03, 0.72, 0.88);
    ctx.fillStyle = `rgba(6,9,26,${alpha})`;
    ctx.fillRect(g.ox + x * g.cell - 0.5, g.oy + y * g.cell - 0.5, g.cell + 1, g.cell + 1);
  }
  // lantern light pool
  {
    const [cx, cy] = px(g, p.x, p.y);
    const light = ctx.createRadialGradient(cx, cy, g.cell * 0.4, cx, cy, g.cell * fogR);
    light.addColorStop(0, 'rgba(255,200,100,.20)');
    light.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.arc(cx, cy, g.cell * fogR, 0, Math.PI * 2); ctx.fill();
  }
  // exit gate (always beacon-lit: the goal must read instantly)
  {
    const { x, y } = cellXY(maze, maze.exit);
    const [cx, cy] = px(g, x, y);
    const s = g.cell;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 1.7);
    glow.addColorStop(0, 'rgba(255,205,60,.65)'); glow.addColorStop(1, 'rgba(255,205,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, s * 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5a12';
    rr(ctx, cx - s * 0.52, cy - s * 0.78, s * 0.2, s * 1.3, 5); ctx.fill();
    rr(ctx, cx + s * 0.32, cy - s * 0.78, s * 0.2, s * 1.3, 5); ctx.fill();
    const arch = ctx.createLinearGradient(0, cy - s, 0, cy + s * 0.5);
    arch.addColorStop(0, '#ffe9a8'); arch.addColorStop(1, '#f5a623');
    ctx.fillStyle = arch;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.42, cy + s * 0.52);
    ctx.lineTo(cx - s * 0.42, cy - s * 0.25);
    ctx.quadraticCurveTo(cx, cy - s * 0.95, cx + s * 0.42, cy - s * 0.25);
    ctx.lineTo(cx + s * 0.42, cy + s * 0.52);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff7dd';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.27, cy + s * 0.52);
    ctx.lineTo(cx - s * 0.27, cy - s * 0.18);
    ctx.quadraticCurveTo(cx, cy - s * 0.72, cx + s * 0.27, cy - s * 0.18);
    ctx.lineTo(cx + s * 0.27, cy + s * 0.52);
    ctx.closePath(); ctx.fill();
    text(ctx, '★', cx, cy - s * 0.28, s * 0.5, '#c9930a', 'center', 900);
    shadowText(ctx, 'EXIT', cx - s * 0.72, cy, Math.max(13, s * 0.42), '#ffe66d');
  }
  // dash trail
  for (const tr of game.trail) {
    const age = t - tr.t;
    if (age > 0.4) continue;
    const [cx, cy] = px(g, tr.x, tr.y);
    ctx.fillStyle = `rgba(255,190,80,${0.3 * (1 - age / 0.4)})`;
    ctx.beginPath(); ctx.arc(cx, cy, g.cell * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  // wardens then keeper
  for (const w of game.wardens) {
    const wp = w.pos(maze);
    if (!game.explored.has(w.cell) && Math.hypot(wp.x - p.x, wp.y - p.y) > fogR + 0.5) continue;
    const [cx, cy] = px(g, wp.x, wp.y);
    drawWarden(ctx, world, cx, cy, g.cell * 0.52, w.dir, w.alert, w.boss, t);
  }
  {
    const [cx, cy] = px(g, p.x, p.y);
    const blink = (t % 3.4) > 3.25;
    const invulnBlink = t < game.invulnUntil && Math.floor(t * 10) % 2 === 0;
    ctx.save();
    if (invulnBlink) ctx.globalAlpha = 0.45;
    drawKeeper(ctx, game.keeper, cx, cy, g.cell * 0.62, p.dir, t * 6, blink);
    ctx.restore();
  }
  // particles + floaters
  for (const part of game.particles) {
    const [cx, cy] = px(g, part.x, part.y);
    ctx.globalAlpha = 1 - part.t / part.life;
    ctx.fillStyle = part.color;
    ctx.beginPath(); ctx.arc(cx, cy, part.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of game.floaters) {
    const [cx, cy] = px(g, f.x, f.y - f.t * 0.8);
    ctx.globalAlpha = 1 - f.t / 1.4;
    shadowText(ctx, f.text, cx, cy, 21, f.color);
  }
  ctx.globalAlpha = 1;
  // banner
  if (t < game.bannerUntil && game.banner) {
    const label = game.banner;
    ctx.font = '800 22px Georgia, serif';
    const wdt = ctx.measureText(label).width + 56;
    const bx = BOARD.x + (BOARD.w - wdt) / 2, by = BOARD.y + BOARD.h - 58;
    rr(ctx, bx, by, wdt, 44, 22);
    ctx.fillStyle = 'rgba(250,240,214,.96)'; ctx.fill();
    ctx.strokeStyle = '#b98a3c'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, label, BOARD.x + BOARD.w / 2, by + 23, 22, '#4a3418', 'center', 800);
  }
  ctx.restore();
}

export function drawKey(ctx, cx, cy, s, col, rot = 0) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.strokeStyle = col.main; ctx.lineWidth = s * 0.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-s * 0.42, 0, s * 0.34, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, 0); ctx.lineTo(s * 0.85, 0);
  ctx.moveTo(s * 0.55, 0); ctx.lineTo(s * 0.55, s * 0.34);
  ctx.moveTo(s * 0.85, 0); ctx.lineTo(s * 0.85, s * 0.44);
  ctx.stroke();
  ctx.restore();
}

// -------------------------------------------------------------------- HUD
function hudCard(ctx, x, label, value, color) {
  rr(ctx, x, 8, 118, 52, 12);
  ctx.fillStyle = 'rgba(13,18,43,.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, label, x + 59, 21, 12, '#b9c4e8', 'center', 800, 'Verdana, sans-serif');
  text(ctx, value, x + 59, 43, 24, color, 'center', 900, 'Verdana, sans-serif');
}

function drawHud(ctx, game) {
  const world = game.world;
  text(ctx, '🏮 EMBERFALL ATLAS', 16, 26, 25, '#ffd166', 'left', 900);
  text(ctx, `${world.name} · ${game.level.name}  (${game.level.index + 1}/48)`,
    16, 50, 15, '#dbe4ff', 'left', 700);
  hudCard(ctx, 404, '⏱ TIME', fmtTime(game.seconds), '#ffffff');
  hudCard(ctx, 530, '👣 STEPS / PAR', `${game.steps} / ${game.maze.parSteps}`, '#7df9a8');
  hudCard(ctx, 656, '★ SCORE', String(game.liveScore()), '#ffe66d');
  hudCard(ctx, 782, '♥ HEARTS', '♥'.repeat(game.hearts) + '♡'.repeat(Math.max(0, game.maxHearts - game.hearts)), '#ff8fab');
  const held = [...game.keysHeld].map((i) => KEY_COLORS[i].name).join(' ') || '—';
  hudCard(ctx, 908, '⚿ KEYS HELD', held === '—' ? '0 held' : held, '#ffcf3f');
  hudCard(ctx, 1034, '◆ GEMS', `${game.gemsGot.size}/${game.maze.gems.length}`, '#7df9ff');
  rr(ctx, 1160, 8, 104, 52, 12);
  ctx.fillStyle = 'rgba(13,18,43,.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,.55)'; ctx.stroke();
  text(ctx, 'BEST TIME', 1212, 21, 12, '#b9c4e8', 'center', 800, 'Verdana, sans-serif');
  const best = game.save.best[game.level.index];
  text(ctx, best ? fmtTime(best.seconds) : fmtTime(game.maze.parSeconds) + ' par',
    1212, 43, 20, '#ffffff', 'center', 900, 'Verdana, sans-serif');
}

// ------------------------------------------------------------------ panel
export const TOOL_BUTTONS = [
  { id: 'flare', label: '🔥 Flare', key: 'F' },
  { id: 'hint', label: '✨ Hint −60', key: 'H' },
  { id: 'chalk', label: '✏️ Chalk', key: 'C' },
  { id: 'rewind', label: '↩ Rewind −80', key: 'Z' },
  { id: 'dash', label: '💨 Dash', key: 'Shift' },
];
export function toolRect(i) {
  if (i < 4) return { x: PANEL.x + (i % 2) * 180, y: 452 + Math.floor(i / 2) * 52, w: 172, h: 44 };
  return { x: PANEL.x, y: 556, w: 352, h: 44 };
}

function drawPanel(ctx, game) {
  const { maze, world } = game;
  // parchment minimap — fills as you walk
  rr(ctx, PANEL.x, PANEL.y, PANEL.w, 252, 16);
  const parch = ctx.createLinearGradient(0, PANEL.y, 0, PANEL.y + 252);
  parch.addColorStop(0, '#f7ead0'); parch.addColorStop(1, '#ecd9ae');
  ctx.fillStyle = parch; ctx.fill();
  ctx.strokeStyle = '#b98a3c'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.setLineDash([6, 5]);
  rr(ctx, PANEL.x + 8, PANEL.y + 8, PANEL.w - 16, 236, 12);
  ctx.strokeStyle = 'rgba(150,110,50,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, '🗺 MAP — fills as you walk', PANEL.x + 20, PANEL.y + 26, 17, '#6b4a1c', 'left', 900);
  text(ctx, `explored ${Math.round(100 * game.explored.size / (maze.cols * maze.rows))}%`,
    PANEL.x + PANEL.w - 20, PANEL.y + 26, 14, '#8a6a34', 'right', 800);
  const mw = PANEL.w - 48, mh = 196;
  const cell = Math.min(mw / maze.cols, mh / maze.rows);
  const ox = PANEL.x + (PANEL.w - cell * maze.cols) / 2;
  const oy = PANEL.y + 44 + (mh - cell * maze.rows) / 2;
  ctx.strokeStyle = '#7a5a28'; ctx.lineWidth = Math.max(1.4, cell * 0.16); ctx.lineCap = 'round';
  ctx.beginPath();
  for (const id of game.explored) {
    const { x, y } = cellXY(maze, id);
    const w = maze.walls[id];
    const x0 = ox + x * cell, y0 = oy + y * cell;
    if (w & 1) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + cell, y0); }
    if (w & 8) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + cell); }
    if (w & 4) { ctx.moveTo(x0, y0 + cell); ctx.lineTo(x0 + cell, y0 + cell); }
    if (w & 2) { ctx.moveTo(x0 + cell, y0); ctx.lineTo(x0 + cell, y0 + cell); }
  }
  ctx.stroke();
  const dot = (cellId, color, r, label) => {
    const { x, y } = cellXY(maze, cellId);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
    if (label) text(ctx, label, ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r * 2.4, color, 'center', 900);
  };
  dot(maze.exit, '#d97706', 4, '★');
  for (const key of maze.keys) {
    if (!game.keysTaken.has(key.index) && game.explored.has(key.cell)) {
      dot(key.cell, KEY_COLORS[key.index].dark, 4);
    }
  }
  for (const w of game.wardens) if (game.explored.has(w.cell)) dot(w.cell, '#dc2626', 4);
  dot(game.player.cell, '#e11d63', 5.5);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  const pp = cellXY(maze, game.player.cell);
  ctx.beginPath();
  ctx.arc(ox + (pp.x + 0.5) * cell, oy + (pp.y + 0.5) * cell, 8, 0, Math.PI * 2);
  ctx.stroke();
  // objective
  rr(ctx, PANEL.x, 332, PANEL.w, 66, 14);
  ctx.fillStyle = '#f7ead0'; ctx.fill();
  ctx.strokeStyle = '#b98a3c'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, '◎ OBJECTIVE', PANEL.x + 18, 350, 14, '#8a6a34', 'left', 900, 'Verdana, sans-serif');
  wrapText(ctx, game.objectiveText(), PANEL.x + 18, 370, PANEL.w - 36, 17.5, '#4a3418', 2);
  text(ctx, 'TOOLS THAT CHANGE YOUR ROUTE', PANEL.x + 4, 422, 14, '#b9c4e8', 'left', 900, 'Verdana, sans-serif');
  TOOL_BUTTONS.forEach((tool, i) => {
    const r = toolRect(i);
    const label = tool.id === 'flare' ? `🔥 Flare ×${game.flares}` : tool.label;
    rr(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fillStyle = 'rgba(23,32,72,.95)'; ctx.fill();
    ctx.strokeStyle = world.accent; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, `${label}  (${tool.key})`, r.x + r.w / 2, r.y + r.h / 2 + 1, 17, '#eef2ff', 'center', 800);
  });
  // legend
  rr(ctx, PANEL.x, 608, PANEL.w, 96, 14);
  ctx.fillStyle = 'rgba(13,18,43,.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, '🏮 Golden gate = way out', PANEL.x + 18, 630, 16.5, '#ffe9a8', 'left', 800);
  text(ctx, '⚿ Colored key opens its door', PANEL.x + 18, 656, 16.5, '#eef2ff', 'left', 800);
  text(ctx, `👁 ${world.warden}: do not touch!`, PANEL.x + 18, 682, 16.5, '#ff9db0', 'left', 800);
  text(ctx, 'WASD / arrows / click · P pause · R restart · M mute',
    PANEL.x + PANEL.w / 2, 712 - 4, 12.5, '#8fa0cc', 'center', 700, 'Verdana, sans-serif');
}

function wrapText(ctx, s, x, y, maxW, size, color, maxLines) {
  ctx.font = `800 ${size}px Georgia, serif`;
  const words = s.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { lines.push(line); line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) =>
    text(ctx, l, x, y + i * (size + 3), size, color, 'left', 800));
}

// ------------------------------------------------------------------- menu
export function menuLayout(game) {
  const keepers = KEEPERS.map((_, i) => ({ x: 92 + i * 184, y: 148, w: 172, h: 118 }));
  const worlds = WORLDS.map((_, i) => ({
    x: 92 + (i % 4) * 278, y: 318 + Math.floor(i / 4) * 86, w: 266, h: 76,
  }));
  const levels = Array.from({ length: 6 }, (_, i) => ({ x: 92 + i * 96, y: 500, w: 86, h: 52 }));
  const modes = MODES.map((_, i) => ({ x: 692 + (i % 2) * 250, y: 500 + Math.floor(i / 2) * 58, w: 240, h: 50 }));
  return { keepers, worlds, levels, modes, start: { x: 440, y: 606, w: 400, h: 62 } };
}

function drawMenu(ctx, game) {
  const t = game.time;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#16235c'); bg.addColorStop(1, '#0a102e');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // faint maze wallpaper
  ctx.strokeStyle = 'rgba(120,150,255,.13)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  const rng = makeRng(42);
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const x = rng() * W, y = rng() * H, len = 60 + rng() * 160;
    ctx.moveTo(x, y);
    if (rng() < 0.5) ctx.lineTo(x + len, y); else ctx.lineTo(x, y + len);
  }
  ctx.stroke();
  rr(ctx, 56, 26, W - 112, H - 52, 26);
  const parch = ctx.createLinearGradient(0, 26, 0, H - 26);
  parch.addColorStop(0, '#faf0d8'); parch.addColorStop(1, '#f0dcb2');
  ctx.fillStyle = parch; ctx.fill();
  ctx.strokeStyle = '#b98a3c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.setLineDash([8, 6]);
  rr(ctx, 68, 38, W - 136, H - 76, 20);
  ctx.strokeStyle = 'rgba(150,110,50,.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, '🏮', W / 2 - 330, 82, 44, '#c2502a', 'center', 900);
  shadowText(ctx, 'EMBERFALL ATLAS', W / 2 + 10, 82, 52, '#6b3a12');
  text(ctx, '48 mazes · 8 worlds · colored keys, portals, switches & wardens — a map that fills as you run',
    W / 2, 118, 18.5, '#7a5a28', 'center', 800);
  const L = menuLayout(game);
  text(ctx, 'SELECT KEEPER', 92, 138, 15, '#8a6a34', 'left', 900, 'Verdana, sans-serif');
  text(ctx, `★ ${game.totalStars()}/144 stars · ${game.save.wins || 0} mazes cleared`,
    W - 92, 138, 15, '#8a6a34', 'right', 900, 'Verdana, sans-serif');
  KEEPERS.forEach((keeper, i) => {
    const r = L.keepers[i];
    const sel = i === game.keeperIndex;
    rr(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.fillStyle = sel ? '#fff8e6' : 'rgba(255,252,244,.75)'; ctx.fill();
    ctx.strokeStyle = sel ? '#f5a623' : '#cbb27f'; ctx.lineWidth = sel ? 4 : 2; ctx.stroke();
    drawKeeper(ctx, keeper, r.x + r.w / 2, r.y + 46, 34, { dx: 0, dy: 0 }, t * 4 + i, false);
    text(ctx, keeper.name, r.x + r.w / 2, r.y + 92, 16.5, '#4a3418', 'center', 900);
    text(ctx, keeper.trait, r.x + r.w / 2, r.y + 109, 10.5, '#8a6a34', 'center', 700, 'Verdana, sans-serif');
  });
  text(ctx, 'SELECT WORLD', 92, 306, 15, '#8a6a34', 'left', 900, 'Verdana, sans-serif');
  WORLDS.forEach((world, i) => {
    const r = L.worlds[i];
    const sel = i === game.worldIndex;
    const grad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    grad.addColorStop(0, world.sky[1]); grad.addColorStop(1, world.sky[0]);
    rr(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = sel ? '#f5a623' : world.wall; ctx.lineWidth = sel ? 4 : 2; ctx.stroke();
    // mini maze glyph
    ctx.strokeStyle = world.wallHi; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    const gx = r.x + 18, gy = r.y + 16;
    ctx.moveTo(gx, gy + 44); ctx.lineTo(gx, gy); ctx.lineTo(gx + 34, gy);
    ctx.lineTo(gx + 34, gy + 26); ctx.lineTo(gx + 16, gy + 26);
    ctx.stroke();
    ctx.fillStyle = world.accent;
    ctx.beginPath(); ctx.arc(gx + 42, gy + 6, 5, 0, Math.PI * 2); ctx.fill();
    const stars = LEVELS.filter((l) => l.world === i)
      .reduce((sum, l) => sum + (game.save.stars[l.index] || 0), 0);
    text(ctx, `${i + 1}. ${world.name}`, r.x + 68, r.y + 24, 17, '#ffffff', 'left', 900);
    text(ctx, world.tag, r.x + 68, r.y + 46, 11, '#cfd9ff', 'left', 700, 'Verdana, sans-serif');
    text(ctx, `★ ${stars}/18`, r.x + r.w - 14, r.y + 62, 13, '#ffe66d', 'right', 900);
  });
  text(ctx, `MAZE — ${WORLDS[game.worldIndex].name}`, 92, 490, 15, '#8a6a34', 'left', 900, 'Verdana, sans-serif');
  text(ctx, 'MODE', 692, 490, 15, '#8a6a34', 'left', 900, 'Verdana, sans-serif');
  for (let i = 0; i < 6; i++) {
    const r = L.levels[i];
    const level = LEVELS[game.worldIndex * 6 + i];
    const sel = game.levelIndex === level.index;
    rr(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fillStyle = sel ? '#2fa36b' : '#22305e'; ctx.fill();
    ctx.strokeStyle = sel ? '#57c98c' : '#3c4c86'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, String(i + 1), r.x + 18, r.y + 26, 24, '#ffffff', 'center', 900);
    const stars = game.save.stars[level.index] || 0;
    text(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), r.x + 56, r.y + 18, 13, '#ffe66d', 'center', 900);
    text(ctx, `${level.cols}×${level.rows}`, r.x + 56, r.y + 37, 12.5, '#cfd9ff', 'center', 800, 'Verdana, sans-serif');
    if (level.boss) text(ctx, '👑', r.x + r.w - 13, r.y + 13, 14, '#ffe66d', 'center', 900);
  }
  MODES.forEach((mode, i) => {
    const r = L.modes[i];
    const sel = game.mode === mode.id;
    rr(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fillStyle = sel ? '#6d3bd1' : '#22305e'; ctx.fill();
    ctx.strokeStyle = sel ? '#b07fff' : '#3c4c86'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, mode.name, r.x + r.w / 2, r.y + 18, 17.5, '#ffffff', 'center', 900);
    text(ctx, mode.tag, r.x + r.w / 2, r.y + 37, 12, '#cfd9ff', 'center', 700, 'Verdana, sans-serif');
  });
  const s = L.start;
  const pulse = 1 + Math.sin(t * 3.2) * 0.015;
  ctx.save();
  ctx.translate(s.x + s.w / 2, s.y + s.h / 2); ctx.scale(pulse, pulse);
  rr(ctx, -s.w / 2, -s.h / 2, s.w, s.h, 16);
  const btn = ctx.createLinearGradient(0, -s.h / 2, 0, s.h / 2);
  btn.addColorStop(0, '#43c465'); btn.addColorStop(1, '#22884a');
  ctx.fillStyle = btn; ctx.fill();
  ctx.strokeStyle = '#17663a'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, '▶  START THE RUN', 0, 2, 30, '#ffffff', 'center', 900);
  ctx.restore();
  text(ctx, 'Keyboard + mouse + touch · fog shrinks every world · every run timed, step-counted & graded',
    W / 2, 684, 14, '#7a5a28', 'center', 800);
}

// ------------------------------------------------------------- end screens
export function endLayout(game) {
  return {
    primary: { x: 400, y: 548, w: 220, h: 56 },
    menu: { x: 660, y: 548, w: 220, h: 56 },
  };
}

function drawEnd(ctx, game) {
  drawBoard(ctx, game);
  drawHud(ctx, game);
  drawPanel(ctx, game);
  ctx.fillStyle = 'rgba(6,9,26,.55)';
  ctx.fillRect(0, 0, W, H);
  const won = game.screen === 'won';
  const cx = W / 2 - 60;
  rr(ctx, cx - 330, 96, 660, 528, 24);
  const parch = ctx.createLinearGradient(0, 96, 0, 624);
  parch.addColorStop(0, '#faf0d8'); parch.addColorStop(1, '#f0dcb2');
  ctx.fillStyle = parch; ctx.fill();
  ctx.strokeStyle = '#b98a3c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.setLineDash([8, 6]);
  rr(ctx, cx - 316, 110, 632, 500, 18);
  ctx.strokeStyle = 'rgba(150,110,50,.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.setLineDash([]);
  if (won) {
    const r = game.result || { stars: 1, grade: 'C', score: 0 };
    drawKeeper(ctx, game.keeper, cx - 210, 218, 62, { dx: 0, dy: 0 }, game.time * 5, false);
    shadowText(ctx, 'GATE REACHED!', cx + 60, 168, 46, '#6b3a12');
    text(ctx, `${game.world.name} · ${game.level.name} cleared`,
      cx + 60, 206, 19, '#7a5a28', 'center', 800);
    // grade seal
    ctx.fillStyle = r.grade === 'S' ? '#f5a623' : r.grade === 'A' ? '#2fa36b'
      : r.grade === 'B' ? '#3b82f6' : '#8a6a34';
    ctx.beginPath(); ctx.arc(cx + 218, 268, 52, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 4; ctx.stroke();
    text(ctx, r.grade, cx + 218, 270, 58, '#ffffff', 'center', 900);
    text(ctx, 'GRADE', cx + 218, 334, 14, '#8a6a34', 'center', 900, 'Verdana, sans-serif');
    text(ctx, '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars), cx - 60, 262, 54, '#f5a623', 'center', 900);
    if (r.newBest) text(ctx, '✦ NEW BEST! ✦', cx - 60, 306, 20, '#c2502a', 'center', 900);
    const rows = [
      ['Time', `${fmtTime(game.seconds)}  (par ${fmtTime(game.maze.parSeconds)})`],
      ['Steps', `${game.steps}  (par ${game.maze.parSteps})`],
      ['Gems', `${game.gemsGot.size}/${game.maze.gems.length}`],
      ['Hearts left', '♥'.repeat(game.hearts)],
      ['Score', String(r.score)],
      ['Atlas total', `★ ${game.totalStars()}/144 · ${game.save.wins || 0} cleared`],
    ];
    rows.forEach(([k, v], i) => {
      const y = 356 + i * 30;
      text(ctx, k, cx - 250, y, 19, '#8a6a34', 'left', 800);
      text(ctx, v, cx + 130, y, 20, '#4a3418', 'right', 900);
    });
  } else {
    shadowText(ctx, 'THE LANTERN FADES…', cx, 190, 44, '#7a2a2a');
    text(ctx, `${game.world.warden}s guard ${game.level.name} still.`,
      cx, 238, 20, '#7a5a28', 'center', 800);
    drawKeeper(ctx, game.keeper, cx, 330, 66, { dx: 0, dy: 0 }, game.time * 2, true);
    const rows = [
      ['Time survived', fmtTime(game.seconds)],
      ['Steps', String(game.steps)],
      ['Map explored', `${Math.round(100 * game.explored.size / (game.maze.cols * game.maze.rows))}%`],
      ['Gems', `${game.gemsGot.size}/${game.maze.gems.length}`],
    ];
    rows.forEach(([k, v], i) => {
      const y = 428 + i * 30;
      text(ctx, k, cx - 200, y, 19, '#8a6a34', 'left', 800);
      text(ctx, v, cx + 200, y, 20, '#4a3418', 'right', 900);
    });
  }
  const L = endLayout(game);
  const primaryLabel = won
    ? (game.mode === 'endless' ? '▼ DEEPER' : game.levelIndex >= 47 ? '↻ PLAY AGAIN' : '▶ NEXT MAZE')
    : '↻ TRY AGAIN';
  rr(ctx, L.primary.x, L.primary.y, L.primary.w, L.primary.h, 14);
  ctx.fillStyle = '#2fa36b'; ctx.fill();
  ctx.strokeStyle = '#17663a'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, primaryLabel, L.primary.x + L.primary.w / 2, L.primary.y + 29, 22, '#ffffff', 'center', 900);
  rr(ctx, L.menu.x, L.menu.y, L.menu.w, L.menu.h, 14);
  ctx.fillStyle = '#22305e'; ctx.fill();
  ctx.strokeStyle = '#3c4c86'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, '🗺 ATLAS MENU', L.menu.x + L.menu.w / 2, L.menu.y + 29, 22, '#ffffff', 'center', 900);
}

function drawPaused(ctx, game) {
  drawBoard(ctx, game); drawHud(ctx, game); drawPanel(ctx, game);
  ctx.fillStyle = 'rgba(6,9,26,.6)'; ctx.fillRect(0, 0, W, H);
  shadowText(ctx, '⏸ PAUSED', W / 2, 300, 56, '#ffe66d');
  text(ctx, 'P / Esc to resume · R restart · M mute', W / 2, 356, 21, '#dbe4ff', 'center', 800);
  text(ctx, `${game.world.name} · ${game.level.name} — ${game.objectiveText()}`,
    W / 2, 396, 19, '#b9c4e8', 'center', 700);
}

export function draw(ctx, game) {
  const world = game.world;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, world.sky[1]); bg.addColorStop(1, world.sky[0]);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // drifting motes
  const rng = makeRng(7);
  ctx.fillStyle = 'rgba(255,230,160,.5)';
  for (let i = 0; i < 40; i++) {
    const x = (rng() * W + game.time * (4 + rng() * 8)) % W;
    const y = (rng() * H + Math.sin(game.time + i) * 8 + H) % H;
    ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  if (game.screen === 'menu') { drawMenu(ctx, game); return; }
  if (game.screen === 'paused') { drawPaused(ctx, game); return; }
  if (game.screen === 'won' || game.screen === 'lost') { drawEnd(ctx, game); return; }
  drawHud(ctx, game);
  drawBoard(ctx, game);
  drawPanel(ctx, game);
}

export { neighboursOf, edgeKey };
