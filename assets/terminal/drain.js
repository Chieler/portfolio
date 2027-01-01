/**
 * Boot intro: the screen starts as a wall of this animation's own source code, which melts
 * and drains into the cursor. The characters standing where the page's text belongs do not
 * fall; once the water has left them they turn into that text.
 */

import { SPLASH, CONTOUR, STEP_MS, createLayer, createSim, readGlyphs, splat } from './fluid.js';

const MAX_CELLS = 7000; // larger screens get larger characters instead of more of them
const WALL_MS = 550; // time to take the wall in before it cracks
const SWEEP_MS = 700; // the collapse crosses the screen, far side first, so a wave runs to the drain
const LEAN_MS = 150; // the foot of the wall gives way this much before its top
const LETTER_MS = 160;
const DRY_MS = 90; // how long a spot must be free of water before its text appears
const TURN_MS = 260; // wall character -> page character
const DROP_MS = 260; // block -> thin cursor
const SINK_AFTER_MS = 500; // after the first crack, the level starts to drop
const SINK_MS = 2000; // full pool -> a film along the prompt line
const RETREAT_MS = 850; // the film pulls in to the cursor
const FILM = 2; // characters of water per column left in that film
const GIVE_UP_MS = 7000; // real time, for machines that cannot keep up
const WALL_ALPHA = 0.5;
const EXTRA_GRAVITY = 0.5; // px per step^2, on top of the solver's own
const DRIFT = 0.1; // sideways pull; well below gravity, or the pool heaps up around the drain
const SUCTION = 2; // only felt close to the drain

/** Lay `source` out as `cols` x `rows` of packed text, repeating it as often as needed. */
export function buildWall(source, cols, rows) {
  const text = `${source.replace(/[^\x21-\x7e]+/g, ' ').trim()} `;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_unused, c) => text[(r * cols + c) % text.length]).join(''),
  );
}

/** How much of the pool is left above the film (`level`), and how far the film still reaches (`extent`). */
export function drainPlan(sinceCrack) {
  const t = Math.min(1, Math.max(0, (sinceCrack - SINK_AFTER_MS) / SINK_MS));
  const u = Math.min(1, Math.max(0, (sinceCrack - SINK_AFTER_MS - SINK_MS) / RETREAT_MS));
  return { level: 1 - t * t * (3 - 2 * t), extent: 1 - u * u * (3 - 2 * u) };
}

/** When the wall at (x, y) lets go, in ms after the first crack. */
function collapseDelay(x, y, W, floor) {
  return (1 - x / W) * SWEEP_MS + (1 - y / floor) * LEAN_MS;
}

/** Accelerate particle `i`: it falls, drifts towards the drain, and is sucked in once near it. */
export function flowToDrain(sim, i, sinkX, sinkY, reach, urge) {
  const dx = sinkX - sim.x[i];
  const dy = sinkY - sim.y[i];
  const d = Math.hypot(dx, dy) || 1;
  const near = Math.min(1, reach / d);
  const suck = SUCTION * near * near;
  sim.vx[i] += (dx / d) * (DRIFT * urge + suck);
  sim.vy[i] += EXTRA_GRAVITY + (dy / d) * suck;
}

/**
 * Play the intro over `output` and `prompt`, whose text must already be laid out (and may be hidden with
 * `is-melted`). Resolves with the real text showing; aborting `signal` skips to that.
 */
export function drainWall({ host, output, prompt, caret, signal }) {
  const reveal = () => {
    for (const node of [output, prompt]) {
      node.classList.replace('is-melted', 'is-refrozen');
      setTimeout(() => node.classList.remove('is-refrozen'), 300);
    }
  };
  const W = host.clientWidth;
  const { canvas, ctx } = createLayer(W, host.clientHeight);
  if (signal?.aborted || !ctx) {
    reveal();
    return Promise.resolve();
  }
  canvas.classList.add('is-draining');

  const box = output.getBoundingClientRect();
  // Read the real colours; `is-refrozen` stops links from fading up to theirs from transparent.
  output.classList.replace('is-melted', 'is-refrozen');
  prompt.classList.replace('is-melted', 'is-refrozen');
  const page = readGlyphs(output, box, ctx);
  const { left, top, right } = box;
  // The prompt is under water from the start, so it only surfaces as the film retreats.
  for (const g of readGlyphs(prompt, { left, top, right, bottom: window.innerHeight }, ctx)) {
    page.push({ ...g, sunk: true });
  }
  output.classList.replace('is-refrozen', 'is-melted');
  prompt.classList.replace('is-refrozen', 'is-melted');

  const style = getComputedStyle(output);
  const wallColor = getComputedStyle(host).getPropertyValue('--dim').trim();
  const dropColor = getComputedStyle(host).getPropertyValue('--lime').trim();
  let size = parseFloat(style.fontSize);
  ctx.font = `500 ${size}px ${style.fontFamily}`;
  const advance = ctx.measureText('#').width / size;
  size *= Math.max(1, Math.sqrt((W * host.clientHeight) / (size * advance * size * 1.22) / MAX_CELLS));
  // The water stands on the prompt's own line, so the cursor is in it.
  const caretBox = caret.getBoundingClientRect();
  const sinkX = caretBox.left - box.left;
  const sinkY = caretBox.top + caretBox.height / 2 - box.top;
  const floor = sinkY + (size * 1.22) / 2;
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
    if (!g.sunk) clings[g.cell] = 1;
  }
  const cells = [];
  for (let cell = 0; cell < cols * rows; cell += 1) {
    if (!clings[cell] && wall[Math.floor(cell / cols)][cell % cols] !== ' ') cells.push(cell);
  }

  const count = cells.length;
  const sim = createSim(count, W, floor, {
    radius: cellH * 1.05,
    softness: 2, // squashy, so a full screen of it makes a pool and not a flood
    maxSpeed: cellH * 1.5,
  });
  const freeAt = new Float32Array(count);
  const gone = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    sim.x[i] = ((cells[i] % cols) + 0.5) * cellW;
    sim.y[i] = gridTop + (Math.floor(cells[i] / cols) + 0.5) * cellH;
    freeAt[i] = WALL_MS + collapseDelay(sim.x[i], sim.y[i], W, floor) + Math.random() * 90;
  }

  const mask = new Uint8Array(cols * rows);
  const speed = new Float32Array(cols * rows); // smoothed, so currents glow instead of flickering
  const wetAt = new Float32Array(cols * rows);
  const meltedAt = new Float32Array(cols * rows);
  for (let cell = 0; cell < meltedAt.length; cell += 1) {
    const x = ((cell % cols) + 0.5) * cellW;
    const y = gridTop + (Math.floor(cell / cols) + 0.5) * cellH;
    meltedAt[cell] = WALL_MS + collapseDelay(x, y, W, floor) + 90;
  }

  return new Promise((resolve) => {
    let frame = 0;
    let last = 0;
    let began = 0;
    let clock = 0;
    let owed = 0;
    let left = count;
    let reached = 1;
    const film = Math.min(count, cols * FILM);
    let dropStart = -1;

    function advanceSim() {
      clock += STEP_MS;
      if (clock < WALL_MS || !left) return;
      const urge = Math.min(1, (clock - WALL_MS) / 1500);
      const { level, extent } = drainPlan(clock - WALL_MS);
      const atFloor = [];
      const atCursor = [];
      for (let i = 0; i < count; i += 1) {
        if (gone[i]) continue;
        if (!sim.active[i]) {
          if (clock < freeAt[i]) continue;
          sim.active[i] = 1;
        }
        flowToDrain(sim, i, sinkX, sinkY, cellW * 6, urge);
        // The film is hauled in bodily; on its own it would lie there for seconds.
        if (extent < 1) sim.x[i] = sinkX + (sim.x[i] - sinkX) * (reached ? extent / reached : 0);
        if (Math.abs(sim.x[i] - sinkX) < cellW * 3 && sim.y[i] > floor - cellH * 2) atCursor.push(i);
        else if (extent < 1 || sim.y[i] > floor - cellH * 1.5) atFloor.push(i);
      }
      reached = extent;
      // The cursor cannot swallow a screenful in two seconds, so most of the water leaves unseen
      // through the floor and the level drops evenly.
      let excess = left - Math.round((film + (count - film) * level) * extent);
      while (excess > 0 && (atCursor.length || atFloor.length)) {
        const from = atCursor.length && (!atFloor.length || Math.random() < 0.2) ? atCursor : atFloor;
        const i = from.splice(Math.floor(Math.random() * from.length), 1)[0];
        gone[i] = 1;
        sim.active[i] = 0;
        left -= 1;
        excess -= 1;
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
        } else {
          const v = Math.hypot(sim.vx[i], sim.vy[i]) / cellH;
          splat(mask, cols, rows, cellW, cellH, sim.x[i], sim.y[i] - gridTop, (cell) => {
            speed[cell] += (v - speed[cell]) * 0.1;
          });
        }
      }

      for (let cell = 0; cell < mask.length; cell += 1) {
        if (!mask[cell]) continue;
        wetAt[cell] = clock;
        if (clings[cell]) continue;
        ctx.globalAlpha = Math.min(1, 0.4 + speed[cell] * 0.9); // still water is dim, currents bright
        put(CONTOUR[mask[cell]], cell);
      }

      // What stays behind: wall characters first, page text once the water has left.
      const waiting = new Map();
      for (const g of page) {
        if (g.turnAt < 0) {
          const dry = clock - Math.max(wetAt[g.cell], meltedAt[g.cell]) > DRY_MS;
          if ((dry && !(g.sunk && reached === 1)) || !left) g.turnAt = clock;
        }
        if (g.turnAt < 0) {
          if (!g.sunk) waiting.set(g.cell, 0);
          continue;
        }
        const t = Math.min(1, (clock - g.turnAt) / TURN_MS);
        if (t < 1 && !g.sunk) waiting.set(g.cell, t);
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

    /** The cursor shows through the water from the first crack, and ends at its real width. */
    function drawCursor() {
      if (clock < WALL_MS) return;
      const t = dropStart < 0 ? 0 : Math.min(1, (clock - dropStart) / DROP_MS);
      const w = cellW * (1 - t) + 1.5;
      ctx.clearRect(sinkX, sinkY - cellH / 2, w, cellH);
      ctx.globalAlpha = Math.min(1, (clock - WALL_MS) / TURN_MS);
      ctx.fillStyle = dropColor;
      ctx.fillRect(sinkX, sinkY - cellH / 2, w, cellH);
      ctx.globalAlpha = 1;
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
      drawCursor();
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
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault(); // keeps the focus where it is
      sim.stir(e.clientX - box.left, e.clientY - box.top, 0, SPLASH.lift, SPLASH.reach);
    });
    host.append(canvas);
    draw();
    frame = requestAnimationFrame(tick);
  });
}
