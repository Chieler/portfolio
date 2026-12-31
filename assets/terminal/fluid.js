/**
 * ASCII fluid: the characters already on screen are the water.
 *
 * Inspired by Yusuke Endoh's "Most complex ASCII fluid" (endoh1, IOCCC 2012), whose
 * source text is its own initial fluid. The idea of drawing particles as contour
 * characters comes from there; the solver here is a different one (double-density
 * relaxation, Clavet et al. 2005).
 *
 * The top half of this file is DOM-free. `createFluid` wires it to the terminal.
 */

/** Contour glyphs, indexed by filled corners: 1 = top-left, 2 = top-right, 4 = bottom-left, 8 = bottom-right. */
export const CONTOUR = " `'-,|//.\\|\\_\\/#";

const RADIUS = 18; // interaction radius, px
const REST_DENSITY = 1.9; // about two particles per character cell
const STIFFNESS = 0.55;
const NEAR_STIFFNESS = 0.75;
const VISCOSITY = 0.06;
const GRAVITY = 0.34; // px per step^2, at 60 steps per second
const MAX_SPEED = 15;
const MAX_PUSH = 1.6; // keeps tightly set text from bursting when it melts
const WALL_BOUNCE = 0.35;

/** Particle solver in pixel units; one call to `step` is 1/60 s. Only `active` particles take part. */
export function createSim(count, width, height) {
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const vx = new Float32Array(count);
  const vy = new Float32Array(count);
  const active = new Uint8Array(count);

  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const next = new Int32Array(count);
  const cols = Math.ceil(width / RADIUS) + 1;
  const rows = Math.ceil(height / RADIUS) + 1;
  const heads = new Int32Array(cols * rows);
  const near = new Int32Array(count);
  const nearQ = new Float32Array(count);

  const colOf = (v) => Math.min(cols - 1, Math.max(0, Math.floor(v / RADIUS)));
  const rowOf = (v) => Math.min(rows - 1, Math.max(0, Math.floor(v / RADIUS)));

  function buildGrid() {
    heads.fill(-1);
    for (let i = 0; i < count; i += 1) {
      if (!active[i]) continue;
      const c = rowOf(y[i]) * cols + colOf(x[i]);
      next[i] = heads[c];
      heads[c] = i;
    }
  }

  function relax(i) {
    const c0 = colOf(x[i]);
    const r0 = rowOf(y[i]);
    let found = 0;
    let density = 0;
    let nearDensity = 0;
    for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1); r += 1) {
      for (let c = Math.max(0, c0 - 1); c <= Math.min(cols - 1, c0 + 1); c += 1) {
        for (let j = heads[r * cols + c]; j !== -1; j = next[j]) {
          if (j === i) continue;
          const dx = x[j] - x[i];
          const dy = y[j] - y[i];
          const d2 = dx * dx + dy * dy;
          if (d2 >= RADIUS * RADIUS) continue;
          const q = 1 - Math.sqrt(d2) / RADIUS;
          density += q * q;
          nearDensity += q * q * q;
          near[found] = j;
          nearQ[found] = q;
          found += 1;
        }
      }
    }

    // Clamping at zero drops surface tension, so spray stays loose instead of beading up.
    const pressure = Math.max(0, STIFFNESS * (density - REST_DENSITY));
    const nearPressure = NEAR_STIFFNESS * nearDensity;
    for (let n = 0; n < found; n += 1) {
      const j = near[n];
      const q = nearQ[n];
      let dx = x[j] - x[i];
      let dy = y[j] - y[i];
      const d = Math.hypot(dx, dy);
      if (d < 0.001) {
        dx = ((i * 7919 + j) % 13) - 6 || 1;
        dy = ((j * 104729 + i) % 11) - 5 || 1;
      }
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
      const push = Math.min(MAX_PUSH, pressure * q + nearPressure * q * q) / 2;
      const drag = (((vx[i] - vx[j]) * dx + (vy[i] - vy[j]) * dy) * q * VISCOSITY) / 2;
      const move = push + Math.max(0, drag);
      x[i] -= dx * move;
      y[i] -= dy * move;
      x[j] += dx * move;
      y[j] += dy * move;
    }
  }

  function step(tilt = 0) {
    for (let i = 0; i < count; i += 1) {
      if (!active[i]) continue;
      vx[i] += tilt;
      vy[i] += GRAVITY;
      px[i] = x[i];
      py[i] = y[i];
      x[i] += vx[i];
      y[i] += vy[i];
    }
    buildGrid();
    for (let i = 0; i < count; i += 1) {
      if (active[i]) relax(i);
    }
    for (let i = 0; i < count; i += 1) {
      if (!active[i]) continue;
      vx[i] = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, x[i] - px[i]));
      vy[i] = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, y[i] - py[i]));
      if (x[i] < 1) {
        x[i] = 1;
        vx[i] = Math.abs(vx[i]) * WALL_BOUNCE;
      } else if (x[i] > width - 1) {
        x[i] = width - 1;
        vx[i] = -Math.abs(vx[i]) * WALL_BOUNCE;
      }
      // No ceiling: spray may leave the top and fall back in.
      if (y[i] > height - 1) {
        y[i] = height - 1;
        vy[i] = -Math.abs(vy[i]) * WALL_BOUNCE;
      }
    }
  }

  function stir(cx, cy, dx, dy, radius) {
    for (let i = 0; i < count; i += 1) {
      if (!active[i]) continue;
      const d = Math.hypot(x[i] - cx, y[i] - cy);
      if (d >= radius) continue;
      const f = 1 - d / radius;
      vx[i] += dx * f;
      vy[i] += dy * f;
    }
  }

  return { count, x, y, vx, vy, active, step, stir };
}

/** Mark the four cells that share the lattice corner nearest to (x, y). */
export function splat(mask, cols, rows, cellW, cellH, x, y, onCell) {
  const i = Math.round(x / cellW);
  const j = Math.round(y / cellH);
  for (let k = 0; k < 4; k += 1) {
    const c = i - (k & 1);
    const r = j - (k >> 1);
    if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
    const cell = r * cols + c;
    mask[cell] |= 1 << k;
    onCell?.(cell);
  }
}

const SPRING = 0.17; // critically damped pull home, per step
const MELT_SPEED = 0.9; // px per ms the melt front travels
const POUR_MS = 750;
const POUR_SPEED = 11; // px per step
const FREEZE_SWEEP_MS = 320;
const LETTER_MS = 260; // how long a freed character keeps its shape
const IDLE_FREEZE_MS = 20000;
const STEP_MS = 1000 / 60;

function readGlyphs(root, box) {
  const glyphs = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.data.trim()) continue;
    range.selectNodeContents(node);
    const all = range.getBoundingClientRect();
    if (all.bottom < box.top || all.top > box.bottom) continue;
    const style = getComputedStyle(node.parentElement);
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    for (let i = 0; i < node.data.length; i += 1) {
      if (/\s/.test(node.data[i])) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (!r.width || r.left < box.left || r.right > box.right) continue;
      if (r.bottom <= box.top || r.top >= box.bottom) continue;
      glyphs.push({
        char: node.data[i],
        x: r.left - box.left,
        y: r.top - box.top,
        w: r.width,
        h: r.height,
        font,
        color: style.color,
        alpha: Number(style.opacity),
      });
    }
  }
  return glyphs;
}

/**
 * @param {{ host: HTMLElement, output: HTMLElement }} els
 *   `output` is the scrolling text; its bottom edge is the floor of the tank.
 */
export function createFluid({ host, output }) {
  let run = null;

  /**
   * Turn `root`'s visible characters into fluid. Resolves once they are text again.
   * `pour` sends them in from above and lets them freeze by themselves after `holdMs`;
   * otherwise they melt in place, outwards from `origin` (client coordinates).
   */
  function start({ root = output, pour = false, origin = null, holdMs = Infinity, signal } = {}) {
    stop();
    if (signal?.aborted) return Promise.resolve();
    const box = output.getBoundingClientRect();
    root.classList.remove('is-melted', 'is-refrozen'); // so the real colours can be read
    const glyphs = readGlyphs(root, box);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!glyphs.length || !ctx) return Promise.resolve();

    const W = output.clientWidth;
    const H = output.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.className = pour ? 'fluid-layer is-pouring' : 'fluid-layer';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.scale(dpr, dpr);

    const outputStyle = getComputedStyle(output);
    const cellFont = `500 ${outputStyle.fontSize} ${outputStyle.fontFamily}`;
    ctx.font = cellFont;
    const cellW = ctx.measureText('#').width;
    const cellH = parseFloat(outputStyle.fontSize) * 1.22;
    const cols = Math.ceil(W / cellW);
    const rows = Math.ceil(H / cellH);
    const gridTop = H - rows * cellH; // whole rows sit on the floor

    const ascents = new Map();
    for (const g of glyphs) {
      if (!ascents.has(g.font)) {
        ctx.font = g.font;
        ascents.set(g.font, ctx.measureText('M').fontBoundingBoxAscent);
      }
      g.baseline = ascents.get(g.font);
    }

    // Sparse screens get more particles per character so there is still enough water.
    const wanted = (cols * rows * 0.3) / glyphs.length;
    const per = Math.max(2, Math.min(pour ? 5 : 3, Math.round(wanted)));
    const count = glyphs.length * per;
    const sim = createSim(count, W, H);
    const homeX = new Float32Array(count);
    const homeY = new Float32Array(count);
    const freeAt = new Float32Array(count);
    const pullAt = new Float32Array(count);
    const from = origin
      ? { x: origin.x - box.left, y: origin.y - box.top }
      : { x: 0, y: H };
    const homeRight = Math.max(...glyphs.map((g) => g.x)) || 1;

    // Wide enough to pass the water at rest density; any narrower and it bursts into spray.
    const spout = (count * cellW * cellH) / 2 / ((POUR_MS / STEP_MS) * POUR_SPEED);

    for (let i = 0; i < count; i += 1) {
      const g = glyphs[Math.floor(i / per)];
      const slot = i % per;
      homeX[i] = g.x + g.w * (slot % 2 ? 0.7 : 0.3);
      homeY[i] = g.y + (g.h * (slot + 0.5)) / per;
      pullAt[i] = (g.x / homeRight) * FREEZE_SWEEP_MS;
      if (pour) {
        const t = Math.random();
        freeAt[i] = t * POUR_MS;
        sim.x[i] = W * 0.62 + (Math.random() - 0.5) * spout;
        sim.y[i] = -10 - Math.random() * POUR_SPEED;
        sim.vx[i] = -3 - 1.5 * Math.sin(t * 9);
        sim.vy[i] = POUR_SPEED;
      } else {
        const d = Math.hypot(homeX[i] - from.x, homeY[i] - from.y);
        freeAt[i] = d / MELT_SPEED + Math.random() * 140;
        sim.x[i] = homeX[i];
        sim.y[i] = homeY[i];
      }
    }

    // The first character lets go right away, however far off the origin is.
    const firstFree = freeAt.reduce((a, b) => Math.min(a, b), Infinity);
    for (let i = 0; i < count; i += 1) freeAt[i] -= firstFree;

    host.append(canvas);
    root.classList.add('is-melted');

    const mask = new Uint8Array(cols * rows);
    const tint = new Int32Array(cols * rows);

    let resolveDone;
    const done = new Promise((resolve) => {
      resolveDone = resolve;
    });
    let frame = 0;
    let last = 0;
    let clock = 0;
    let owed = 0;
    let freezeStart = -1;
    let idleSince = 0;
    let pointer = null;

    function advance() {
      clock += STEP_MS;
      const freezing = freezeStart >= 0;
      if (!freezing) {
        for (let i = 0; i < count; i += 1) {
          if (!sim.active[i] && clock >= freeAt[i]) sim.active[i] = 1;
        }
        const idle = clock - idleSince > IDLE_FREEZE_MS;
        if (clock >= holdMs || idle) freeze();
      }
      // A slow tilt keeps the pool lapping instead of going flat.
      sim.step(pour ? 0 : Math.sin(clock / 1100) * 0.05);
      if (!freezing) return false;

      let settled = true;
      for (let i = 0; i < count; i += 1) {
        if (clock - freezeStart < pullAt[i]) {
          settled = false;
          continue;
        }
        sim.active[i] = 0;
        const dx = homeX[i] - sim.x[i];
        const dy = homeY[i] - sim.y[i];
        sim.vx[i] += dx * SPRING * SPRING - sim.vx[i] * 2 * SPRING;
        sim.vy[i] += dy * SPRING * SPRING - sim.vy[i] * 2 * SPRING;
        sim.x[i] += sim.vx[i];
        sim.y[i] += sim.vy[i];
        if (Math.abs(dx) + Math.abs(dy) > 0.4) settled = false;
      }
      return settled;
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      mask.fill(0);
      const freezing = freezeStart >= 0;
      let font = '';
      for (let i = 0; i < count; i += 1) {
        const g = glyphs[Math.floor(i / per)];
        const offX = sim.x[i] - homeX[i];
        const offY = sim.y[i] - homeY[i];
        const pulled = freezing && clock - freezeStart >= pullAt[i];
        const isLetter = pulled
          ? Math.abs(offX) + Math.abs(offY) < cellH
          : !pour && clock - freeAt[i] < LETTER_MS;
        if (isLetter) {
          if (i % per) continue;
          if (font !== g.font) {
            font = g.font;
            ctx.font = font;
          }
          ctx.fillStyle = g.color;
          ctx.globalAlpha = g.alpha;
          ctx.fillText(g.char, g.x + offX, g.y + offY + g.baseline);
        } else if (pulled || clock >= freeAt[i]) {
          splat(mask, cols, rows, cellW, cellH, sim.x[i], sim.y[i] - gridTop, (cell) => {
            tint[cell] = i;
          });
        }
      }
      ctx.globalAlpha = 1;
      ctx.font = cellFont;
      for (let c = 0; c < mask.length; c += 1) {
        if (!mask[c]) continue;
        ctx.fillStyle = glyphs[Math.floor(tint[c] / per)].color;
        ctx.fillText(
          CONTOUR[mask[c]],
          (c % cols) * cellW,
          gridTop + Math.floor(c / cols) * cellH + cellH * 0.8,
        );
      }
    }

    function tick(now) {
      owed = Math.min(owed + (last ? now - last : STEP_MS), STEP_MS * 3);
      last = now;
      let settled = false;
      while (owed >= STEP_MS && !settled) {
        owed -= STEP_MS;
        settled = advance();
      }
      if (settled) {
        finish();
        return;
      }
      draw();
      frame = requestAnimationFrame(tick);
    }

    function freeze() {
      if (freezeStart >= 0) return;
      freezeStart = clock;
      // Characters the melt had not reached yet simply stay put.
    }

    function finish() {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', finish);
      signal?.removeEventListener('abort', finish);
      canvas.remove();
      root.classList.replace('is-melted', 'is-refrozen');
      setTimeout(() => root.classList.remove('is-refrozen'), 300);
      run = null;
      resolveDone();
    }

    function onKey(e) {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      freeze();
    }

    if (!pour) {
      const at = (e) => ({ x: e.clientX - box.left, y: e.clientY - box.top });
      let travelled = 0;
      canvas.addEventListener('pointerdown', (e) => {
        pointer = at(e);
        travelled = 0;
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        const p = at(e);
        if (pointer) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          travelled += Math.hypot(dx, dy);
          const cap = (v) => Math.max(-9, Math.min(9, v * 0.45));
          sim.stir(p.x, p.y, cap(dx), cap(dy), 70);
        }
        pointer = p;
        idleSince = clock;
      });
      // A click or tap freezes; a drag only stirs.
      canvas.addEventListener('click', () => {
        if (travelled < 8) freeze();
      });
      canvas.addEventListener('wheel', freeze, { passive: true });
      document.addEventListener('keydown', onKey, true);
    }
    window.addEventListener('resize', finish);
    signal?.addEventListener('abort', finish, { once: true });

    run = { finish };
    draw();
    frame = requestAnimationFrame(tick);
    return done;
  }

  /** Put the real text back immediately. */
  function stop() {
    run?.finish();
  }

  return { start, stop, isRunning: () => run !== null };
}
