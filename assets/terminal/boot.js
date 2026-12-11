/**
 * Pure, DOM-free skippable boot sequence, responsive ASCII banners, and bio data.
 */

import { LINKS } from './fs.js';

const MOBILE_BREAKPOINT = 640;
const LINE_DELAY_MS = 140;

export const DESKTOP_BANNER = [
  ' ██████╗██╗  ██╗██╗███████╗██╗     ███████╗██████╗   ██╗     ██╗',
  '██╔════╝██║  ██║██║██╔════╝██║     ██╔════╝██╔══██╗  ██║     ██║',
  '██║     ███████║██║█████╗  ██║     █████╗  ██████╔╝  ██║     ██║',
  '██║     ██╔══██║██║██╔══╝  ██║     ██╔══╝  ██╔══██╗  ██║     ██║',
  '╚██████╗██║  ██║██║███████╗███████╗███████╗██║  ██║  ███████╗██║',
  ' ╚═════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚══════╝╚═╝  ╚═╝  ╚══════╝╚═╝',
].join('\n');

export const MOBILE_BANNER = [
  '╔═╗╦ ╦╦╔═╗╦  ╔═╗╦═╗  ╦  ╦',
  '║  ╠═╣║║╣ ║  ║╣ ╠╦╝  ║  ║',
  '╚═╝╩ ╩╩╚═╝╩═╝╚═╝╩╚═  ╩═╝╩',
].join('\n');

export const BOOT_LINES = Object.freeze([
  'init chieler.sh — UW-Madison (Math + CS)',
  'mount /home/chieler (4 projects, 2 files)',
  'register viewers: scene-difference, tandem, motion, papershade',
  'shell ready.',
]);

/**
 * Select the desktop or mobile ASCII banner for a given viewport width.
 */
export function getBannerForWidth(width) {
  if (typeof width === 'number' && Number.isFinite(width) && width < MOBILE_BREAKPOINT) {
    return MOBILE_BANNER;
  }
  return DESKTOP_BANNER;
}

/**
 * Return the structured bio summary and contact links matching index.html and fs.js.
 */
export function getBioLines() {
  return {
    role: 'Junior · Math, CS · UW-Madison',
    tagline:
      'I like building tools that touch the physical world — rooms, terminal panes, street grids, and displays.',
    links: Object.values(LINKS).map(link => ({
      label: link.label,
      url: link.url,
      display: link.display,
    })),
  };
}

function waitWithSignal(ms, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Run the skippable boot sequence, invoking callbacks for boot lines, banner, and completion.
 */
export async function runBoot(callbacks = {}, opts = {}) {
  const { onBootLine, onBanner, onDone } = callbacks ?? {};
  const { reducedMotion = false, width = 1024, signal } = opts ?? {};

  for (const line of BOOT_LINES) {
    if (signal?.aborted) break;
    onBootLine?.(line);
    if (!reducedMotion) {
      const ok = await waitWithSignal(LINE_DELAY_MS, signal);
      if (!ok) break;
    }
  }

  onBanner?.(getBannerForWidth(width), getBioLines());
  onDone?.();
}
