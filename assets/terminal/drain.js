/**
 * Boot intro: the screen starts as a wall of this animation's own source code, which melts
 * and drains into the prompt. The characters standing where the page's text belongs do not
 * fall; once the water has left them they turn into that text.
 */

import { CONTOUR, STEP_MS, createLayer, createSim, readGlyphs, splat } from './fluid.js';

const MAX_CELLS = 7000; // larger screens get larger characters instead of more of them
const WALL_MS = 550; // time to take the wall in before it cracks
const CRACK_MS = 800; // the melt front reaches the far corner
const LETTER_MS = 160;
const DRY_MS = 90; // how long a spot must be free of water before its text appears
const TURN_MS = 260; // wall character -> page character
const DROP_MS = 260; // last drop -> cursor
const DRAIN_LIMIT_MS = 4200; // stragglers are dropped
const GIVE_UP_MS = 7000; // real time, for machines that cannot keep up
const WALL_ALPHA = 0.5;

/** Lay `source` out as `cols` x `rows` of packed text, repeating it as often as needed. */
export function buildWall(source, cols, rows) {
  const text = `${source.replace(/[^\x21-\x7e]+/g, ' ').trim()} `;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_unused, c) => text[(r * cols + c) % text.length]).join(''),
  );
}

/**
 * Play the intro over `output`, whose text must already be laid out (and may be hidden with
 * `is-melted`). Resolves with the real text showing; aborting `signal` skips to that.
 */
export function drainWall({ host, output, caret, signal }) {
  const reveal = () => {
    output.classList.replace('is-melted', 'is-refrozen');
    setTimeout(() => output.classList.remove('is-refrozen'), 300);
  };
  const W = host.clientWidth;
  const floor = output.clientHeight;
  const { canvas, ctx } = createLayer(W, host.clientHeight);
  if (signal?.aborted || !ctx) {
    reveal();
    return Promise.resolve();
  }
  canvas.classList.add('is-draining');

  const box = output.getBoundingClientRect();
  // Read the real colours; `is-refrozen` stops links from fading up to theirs from transparent.
  output.classList.replace('is-melted', 'is-refrozen');
  const page = readGlyphs(output, box, ctx);
  output.classList.replace('is-refrozen', 'is-melted');

  const style = getComputedStyle(output);
  const wallColor = getComputedStyle(host).getPropertyValue('--dim').trim();
  const dropColor = getComputedStyle(host).getPropertyValue('--lime').trim();
  let size = parseFloat(style.fontSize);
  ctx.font = `500 ${size}px ${style.fontFamily}`;
  const advance = ctx.measureText('#').width / size;
  size *= Math.max(1, Math.sqrt((W * floor) / (size * advance * size * 1.22) / MAX_CELLS));
  const cellFont = `500 ${size}px ${style.fontFamily}`;
  const cellW = advance * size;
  const cellH = size * 1.22;
  const cols = Math.ceil(W / cellW);
  const rows = Math.ceil(floor / cellH);
  const gridTop = floor - rows * cellH;
  const wall = buildWall([drainWall, createSim, splat].join(' '), cols, rows);

  // Cells under page text stay behind; everything else becomes water.
  const clings = new Uint8Array(cols * rows);
  for (const g of page) {
    const c = Math.floor((g.x + g.w / 2) / cellW);
    const r = Math.floor((g.y + g.h / 2 - gridTop) / cellH);
    g.cell = r * cols + c;
    g.turnAt = -1;
    clings[g.cell] = 1;
  }
  const cells = [];
  for (let cell = 0; cell < cols * rows; cell += 1) {
    if (!clings[cell] && wall[Math.floor(cell / cols)][cell % cols] !== ' ') cells.push(cell);
  }

  const caretBox = caret.getBoundingClientRect();
  const sinkX = caretBox.left - box.left;
  const sinkY = caretBox.top + caretBox.height / 2 - box.top;
  const count = cells.length;
  const mouth = cellW * 5;
  const sim = createSim(count, W, floor, {
    radius: cellH * 1.05,
    softness: 3, // squashy, or this much water would never fit down one hole in time
    maxSpeed: cellH * 1.5,
    hole: { left: sinkX - mouth, right: sinkX + mouth },
  });
  const freeAt = new Float32Array(count);
  const gone = new Uint8Array(count);
  const reach = Math.hypot(Math.max(sinkX, W - sinkX), sinkY);
  for (let i = 0; i < count; i += 1) {
    sim.x[i] = ((cells[i] % cols) + 0.5) * cellW;
    sim.y[i] = gridTop + (Math.floor(cells[i] / cols) + 0.5) * cellH;
    const d = Math.hypot(sim.x[i] - sinkX, sim.y[i] - sinkY) / reach;
    freeAt[i] = WALL_MS + d * CRACK_MS + Math.random() * 90;
  }

  const mask = new Uint8Array(cols * rows);
  const wetAt = new Float32Array(cols * rows);
  const meltedAt = new Float32Array(cols * rows);
  for (let cell = 0; cell < meltedAt.length; cell += 1) {
    const x = ((cell % cols) + 0.5) * cellW;
    const y = gridTop + (Math.floor(cell / cols) + 0.5) * cellH;
    meltedAt[cell] = WALL_MS + (Math.hypot(x - sinkX, y - sinkY) / reach) * CRACK_MS + 90;
  }

  return new Promise((resolve) => {
    let frame = 0;
    let last = 0;
    let began = 0;
    let clock = 0;
    let owed = 0;
    let left = count;
    let dropStart = -1;

    function advanceSim() {
      clock += STEP_MS;
      if (clock < WALL_MS || !left) return;
      const urge = Math.min(1, (clock - WALL_MS) / 1500);
      const pull = cellH * (0.01 + 0.07 * urge);
      // The drain widens towards the end so the last puddle does not dawdle.
      const gulp = mouth * (1 + Math.max(0, clock - 2000) / 350);
      for (let i = 0; i < count; i += 1) {
        if (gone[i]) continue;
        if (!sim.active[i]) {
          if (clock < freeAt[i]) continue;
          sim.active[i] = 1;
        }
        const dx = sinkX - sim.x[i];
        const dy = sinkY - sim.y[i];
        const d = Math.hypot(dx, dy) || 1;
        if (d < gulp || clock > DRAIN_LIMIT_MS) {
          gone[i] = 1;
          sim.active[i] = 0;
          left -= 1;
          continue;
        }
        // Brake water that is rushing past the hole.
        if (dx * sim.vx[i] < 0) sim.vx[i] *= 0.88;
        sim.vx[i] += (dx / d) * pull;
        sim.vy[i] += (dy / d) * pull;
      }
      sim.step();
    }

    function draw() {
      ctx.clearRect(0, 0, W, host.clientHeight);
      mask.fill(0);
      ctx.font = cellFont;
      ctx.fillStyle = wallColor;
      const put = (char, cell) =>
        ctx.fillText(
          char,
          (cell % cols) * cellW,
          gridTop + Math.floor(cell / cols) * cellH + cellH * 0.8,
        );

      ctx.globalAlpha = WALL_ALPHA;
      for (let i = 0; i < count; i += 1) {
        if (gone[i]) continue;
        const char = wall[Math.floor(cells[i] / cols)][cells[i] % cols];
        if (clock < freeAt[i]) {
          put(char, cells[i]);
        } else if (clock - freeAt[i] < LETTER_MS) {
          ctx.fillText(char, sim.x[i] - cellW / 2, sim.y[i] + cellH * 0.3);
        } else if (sim.y[i] > floor) {
          ctx.fillText('|', sim.x[i] - cellW / 2, sim.y[i]);
        } else {
          splat(mask, cols, rows, cellW, cellH, sim.x[i], sim.y[i] - gridTop);
        }
      }

      ctx.globalAlpha = 0.85;
      for (let cell = 0; cell < mask.length; cell += 1) {
        if (!mask[cell]) continue;
        wetAt[cell] = clock;
        if (!clings[cell]) put(CONTOUR[mask[cell]], cell);
      }

      // What stays behind: wall characters first, page text once the water has left.
      const waiting = new Map();
      for (const g of page) {
        if (g.turnAt < 0) {
          const dry = clock - Math.max(wetAt[g.cell], meltedAt[g.cell]) > DRY_MS;
          if (dry || !left) g.turnAt = clock;
        }
        if (g.turnAt < 0) {
          waiting.set(g.cell, 0);
          continue;
        }
        const t = Math.min(1, (clock - g.turnAt) / TURN_MS);
        if (t < 1) waiting.set(g.cell, t);
        ctx.font = g.font;
        ctx.fillStyle = g.color;
        ctx.globalAlpha = g.alpha * t;
        ctx.fillText(g.char, g.x, g.y + g.baseline);
      }
      ctx.font = cellFont;
      ctx.fillStyle = wallColor;
      for (const [cell, t] of waiting) {
        ctx.globalAlpha = WALL_ALPHA * Math.max(0, 1 - t * 2);
        put(wall[Math.floor(cell / cols)][cell % cols], cell);
      }
      ctx.globalAlpha = 1;
    }

    function drawDrop() {
      const t = Math.min(1, (clock - dropStart) / DROP_MS);
      ctx.fillStyle = dropColor;
      const y = floor - cellH + (sinkY - floor + cellH) * t * t;
      // Narrows from a full character to the width of the cursor as it lands.
      const w = cellW * (1 - t) + 1.5;
      ctx.fillRect(sinkX, y - cellH / 2, w, cellH);
    }

    function tick(now) {
      if (!last) began = now;
      owed = Math.min(owed + (last ? now - last : STEP_MS), STEP_MS * 3);
      last = now;
      while (owed >= STEP_MS) {
        owed -= STEP_MS;
        advanceSim();
      }
      if (!left && dropStart < 0) dropStart = clock;
      const over = dropStart >= 0 && clock - dropStart > Math.max(DROP_MS, TURN_MS);
      if (over || now - began > GIVE_UP_MS) {
        finish();
        return;
      }
      draw();
      if (dropStart >= 0) drawDrop();
      frame = requestAnimationFrame(tick);
    }

    function finish() {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', finish);
      signal?.removeEventListener('abort', finish);
      canvas.remove();
      reveal();
      resolve();
    }

    window.addEventListener('resize', finish);
    signal?.addEventListener('abort', finish, { once: true });
    host.append(canvas);
    draw();
    frame = requestAnimationFrame(tick);
  });
}
