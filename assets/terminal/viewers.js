/**
 * Interactive overlay viewer manager for all 4 portfolio projects:
 * - scene-difference: git-diff tabs + lazy 3D point cloud iframe + before/after videos
 * - tandem: 3-pane tmux swarm animation with AbortController lifecycle
 * - motion: persistent cached 3D street atlas reusing motion-map-data.js & motion-map.js
 * - papershade: page-wide warm matte paper shader toggle + flash + floating pill
 */

import { PROJECTS } from './fs.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SCENE_VIEWER_SRC = 'assets/scene-viewer.html?v=13';
const MOTION_DATA_SRC = 'assets/motion-map-data.js';
const MOTION_SCRIPT_SRC = 'assets/motion-map.js';
const PAPERSHADE_DMG_URL = 'https://github.com/Chieler/PaperShade/raw/main/Papershade.dmg';

const PROJECTS_BY_ID = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function isReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function htmlEl(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (value === true) {
      node.setAttribute(key, '');
      if (key === 'muted' && tag === 'video') {
        node.muted = true;
      }
    } else if (key === 'className') {
      node.className = value;
    } else if (key === 'textContent') {
      node.textContent = value;
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (child !== undefined && child !== null) {
      node.append(child);
    }
  }
  return node;
}

function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child !== undefined && child !== null) {
      node.append(child);
    }
  }
  return node;
}

function waitWithSignal(ms, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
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

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = 'true';
        resolve();
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => {
        script.remove();
        reject(new Error(`Failed to load ${src}`));
      },
      { once: true },
    );
    document.body.appendChild(script);
  });
}

function buildSceneDifferenceViewer(bodyEl) {
  const tabDefs = [
    { view: 'diff', label: 'diff', selected: true },
    { view: 'A', label: 'a/before', selected: false },
    { view: 'B', label: 'b/after', selected: false },
    { view: 'video', label: 'video', selected: false },
  ];

  const tabs = tabDefs.map((def) =>
    htmlEl('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(def.selected),
      'data-view': def.view,
      tabindex: def.selected ? '0' : '-1',
      textContent: def.label,
    }),
  );

  const tabBar = htmlEl('div', { className: 'tabs', role: 'tablist', 'aria-label': 'Scene views' }, tabs);

  const diffHead = htmlEl('div', { className: 'diffhead' }, [
    htmlEl('div', { className: 'del', textContent: '--- a/bathroom (video A)' }),
    htmlEl('div', { className: 'add', textContent: '+++ b/bathroom (video B)' }),
    htmlEl('div', { className: 'hunk', textContent: '@@ moved 3.10 m: Listerine mouthwash bottle @@' }),
  ]);

  const iframe = htmlEl('iframe', {
    id: 'viewer',
    src: SCENE_VIEWER_SRC,
    title: 'Interactive 3D point cloud of the room, showing detected changes',
    loading: 'lazy',
  });

  const beforeVideo = htmlEl('video', {
    src: 'assets/scene-before.mp4',
    muted: true,
    loop: true,
    playsinline: true,
    preload: 'none',
  });
  const afterVideo = htmlEl('video', {
    src: 'assets/scene-after.mp4',
    muted: true,
    loop: true,
    playsinline: true,
    preload: 'none',
  });
  beforeVideo.muted = true;
  afterVideo.muted = true;
  const videoEls = [beforeVideo, afterVideo];

  const videosWrap = htmlEl('div', { className: 'videos', id: 'videos', hidden: true }, [
    htmlEl('figure', {}, [
      beforeVideo,
      htmlEl('figcaption', { className: 'del', textContent: 'a/ before.mp4' }),
    ]),
    htmlEl('figure', {}, [
      afterVideo,
      htmlEl('figcaption', { className: 'add', textContent: 'b/ after.mp4' }),
    ]),
  ]);

  const root = htmlEl('div', { className: 'git' }, [tabBar, diffHead, iframe, videosWrap]);

  let currentView = 'diff';

  const syncIframeView = (view) => {
    try {
      if (iframe.contentWindow) {
        iframe.contentWindow.paused = false;
      }
      iframe.contentDocument?.querySelector(`input[name=m][value="${view}"]`)?.click();
    } catch {
      // Ignore if iframe is still loading or inaccessible.
    }
  };

  const pauseIframe = () => {
    try {
      if (iframe.contentWindow) {
        iframe.contentWindow.paused = true;
      }
    } catch {
      // Ignore if iframe is inaccessible.
    }
  };

  iframe.addEventListener('load', () => {
    if (currentView !== 'video') {
      syncIframeView(currentView);
    } else {
      pauseIframe();
    }
  });

  const selectTab = (tab) => {
    currentView = tab.dataset.view;
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });

    const isVideo = currentView === 'video';
    iframe.hidden = isVideo;
    videosWrap.hidden = !isVideo;

    const reduced = isReducedMotion();
    videoEls.forEach((el) => {
      if (isVideo && !reduced) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    });

    if (isVideo) {
      pauseIframe();
    } else {
      syncIframeView(currentView);
    }
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (e) => {
      const delta = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!delta) return;
      e.preventDefault();
      const next = tabs[(index + delta + tabs.length) % tabs.length];
      next.focus();
      selectTab(next);
    });
  });

  bodyEl.appendChild(root);

  return () => {
    videoEls.forEach((el) => {
      try {
        el.pause();
      } catch {
        // Ignore.
      }
    });
    pauseIframe();
  };
}

function buildTandemViewer(bodyEl) {
  const makePane = (key, titleText) => {
    const log = htmlEl('div', { className: 'log' });
    const prompt = htmlEl('div', { className: 'prompt' });
    const pane = htmlEl('div', { className: 'pane', 'data-pane': key }, [
      htmlEl('span', { className: 'title', textContent: titleText }),
      log,
      prompt,
    ]);
    return { pane, log, prompt };
  };

  const panes = {
    claude: makePane('claude', '0:claude (leader)'),
    codex: makePane('codex', '1:codex'),
    agy: makePane('agy', '2:agy'),
  };

  const root = htmlEl(
    'div',
    {
      className: 'tmux',
      'aria-label': 'Animated demo: agents passing messages between tmux panes',
      role: 'img',
    },
    [
      htmlEl('div', { className: 'bar' }, [
        htmlEl('i'),
        htmlEl('i'),
        htmlEl('i'),
        htmlEl('span', { textContent: 'tandem — tmux a' }),
      ]),
      htmlEl('div', { className: 'tree', textContent: '(0) - tandem: 3 windows (attached)' }),
      htmlEl('div', { className: 'panes' }, [panes.claude.pane, panes.codex.pane, panes.agy.pane]),
      htmlEl('div', { className: 'status' }, [
        htmlEl('span', { textContent: '[tandem] 0:claude* 1:codex 2:agy' }),
        htmlEl('span', { textContent: '"mac.lan" 21:07 18-Oct-26' }),
      ]),
    ],
  );

  bodyEl.appendChild(root);

  const controller = new AbortController();
  const { signal } = controller;
  const reduced = isReducedMotion();

  const pause = async (ms) => {
    if (signal.aborted) return false;
    if (reduced) return true;
    return waitWithSignal(ms, signal);
  };

  const say = (paneKey, text, cls = '') => {
    const { log } = panes[paneKey];
    const line = htmlEl('div', { className: cls, textContent: text });
    log.append(line);
    while (log.children.length > 14) {
      log.firstChild.remove();
    }
  };

  const focusPane = (paneKey) => {
    for (const [key, entry] of Object.entries(panes)) {
      entry.pane.classList.toggle('active', key === paneKey);
    }
  };

  const type = async (paneKey, text) => {
    if (signal.aborted) return false;
    focusPane(paneKey);
    if (reduced) {
      say(paneKey, `> ${text}`);
      return true;
    }
    const { prompt } = panes[paneKey];
    prompt.textContent = '';
    for (const ch of text) {
      if (signal.aborted) return false;
      prompt.textContent += ch;
      if (!(await pause(28))) return false;
    }
    if (!(await pause(250))) return false;
    prompt.textContent = '';
    say(paneKey, `> ${text}`);
    return true;
  };

  const runScript = async () => {
    for (const entry of Object.values(panes)) {
      entry.log.replaceChildren();
      entry.prompt.textContent = '';
    }
    say('codex', 'codex ready', 'ok');
    say('agy', 'agy ready', 'ok');
    if (!(await pause(700))) return false;

    if (!(await type('claude', 'spawn codex: audit parser.c for overflows'))) return false;
    say('claude', '● Called cntctr send → codex #a41', 'ran');
    if (!(await pause(500))) return false;

    focusPane('codex');
    say('codex', '⟦cntctr #a41 from claude⟧ audit parser.c for overflows', 'env');
    if (!(await pause(700))) return false;

    say('codex', '● Ran rg -n memcpy src/', 'ran');
    if (!(await pause(500))) return false;

    if (!(await type('claude', 'send agy: fuzz parse_header'))) return false;
    say('claude', '● Called cntctr send → agy #a42', 'ran');
    if (!(await pause(500))) return false;

    focusPane('agy');
    say('agy', '⟦cntctr #a42 from claude⟧ fuzz parse_header', 'env');
    if (!(await pause(600))) return false;

    say('agy', '● Wrote fuzz/hdr.c', 'ran');
    focusPane('codex');
    say('codex', '● Read parser.c:198-230', 'ran');
    if (!(await pause(900))) return false;

    say('codex', 'reply #a41: off-by-one at parser.c:212, patch staged', 'ok');
    if (!(await pause(400))) return false;

    focusPane('claude');
    say('claude', '⟵ codex #a41: off-by-one at parser.c:212, patch staged', 'env');
    if (!(await pause(900))) return false;

    focusPane('agy');
    say('agy', '● Ran 1M iterations, 1 crash (len=0xffff)', 'ran');
    if (!(await pause(700))) return false;

    say('agy', 'reply #a42: crash confirms #a41, repro in fuzz/crash-1', 'ok');
    if (!(await pause(400))) return false;

    focusPane('claude');
    say('claude', '⟵ agy #a42: crash confirms #a41, repro in fuzz/crash-1', 'env');
    if (!(await pause(800))) return false;

    if (!(await type('claude', 'note: parse_header len is u16, bound it before memcpy'))) {
      return false;
    }
    for (const key of Object.keys(panes)) {
      say(key, '[cntctr knowledge: +1 insight]', 'kn');
    }
    if (!(await pause(3500))) return false;
    return true;
  };

  (async () => {
    while (!signal.aborted) {
      const completed = await runScript();
      if (!completed || reduced) break;
    }
  })();

  return () => {
    controller.abort();
  };
}

function createMotionWrapper() {
  const slab = svgEl(
    'g',
    {
      id: 'motion-slab',
      stroke: '#0a0a0a',
      'stroke-width': '1.3',
      'stroke-linejoin': 'round',
    },
    [
      svgEl('polygon', { fill: '#242424' }),
      svgEl('polygon', { fill: '#191919' }),
      svgEl('polygon', { fill: '#242424' }),
      svgEl('polygon', { fill: '#191919' }),
    ],
  );

  const basemapCanvas = htmlEl('canvas', {
    id: 'motion-basemap',
    width: '2048',
    height: '2048',
  });

  const foreignObj = svgEl('foreignObject', { width: '800', height: '800' }, [basemapCanvas]);

  const routeGroup = svgEl(
    'g',
    { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    [
      svgEl('path', { id: 'motion-route-outline', stroke: '#101010', 'stroke-width': '8' }),
      svgEl('path', { id: 'motion-route-base', stroke: '#505050', 'stroke-width': '4.5' }),
      svgEl('path', { id: 'motion-trace', 'stroke-width': '4.5', pathLength: '1' }),
    ],
  );

  const runnerGroup = svgEl('g', { id: 'motion-runner' }, [
    svgEl('circle', {
      r: '12',
      fill: '#111',
      stroke: 'currentColor',
      color: 'var(--lime)',
      'stroke-width': '2.2',
    }),
    svgEl('circle', { r: '5.4' }),
  ]);

  const plane = svgEl('g', { id: 'motion-plane' }, [
    foreignObj,
    svgEl('rect', {
      width: '800',
      height: '800',
      fill: 'none',
      stroke: '#555',
      'stroke-width': '1.8',
    }),
    routeGroup,
    runnerGroup,
  ]);

  const titleNode = svgEl('title', { id: 'motion-map-title' });
  titleNode.textContent = 'Capybara running route in San Francisco';

  const svg = svgEl(
    'svg',
    {
      id: 'motion-map',
      viewBox: '0 0 960 840',
      role: 'img',
      'aria-labelledby': 'motion-map-title',
    },
    [titleNode, slab, plane],
  );

  const stage = htmlEl(
    'div',
    {
      className: 'stage',
      id: 'stage',
      role: 'tabpanel',
      tabindex: '0',
      'aria-labelledby': 'motion-capybara',
      'aria-describedby': 'motion-orbit-hint',
    },
    [svg],
  );

  const pills = htmlEl('div', { className: 'motion-pills', role: 'tablist', 'aria-label': 'Route shapes' }, [
    htmlEl('button', {
      type: 'button',
      className: 'motion-pill active',
      role: 'tab',
      'aria-selected': 'true',
      id: 'motion-capybara',
      'aria-controls': 'stage',
      'data-shape': 'capybara',
      textContent: 'Capybara',
    }),
    htmlEl('button', {
      type: 'button',
      className: 'motion-pill',
      role: 'tab',
      'aria-selected': 'false',
      tabindex: '-1',
      id: 'motion-horse',
      'aria-controls': 'stage',
      'data-shape': 'horse',
      textContent: 'Horse',
    }),
    htmlEl('button', {
      type: 'button',
      className: 'motion-pill',
      role: 'tab',
      'aria-selected': 'false',
      tabindex: '-1',
      id: 'motion-elephant',
      'aria-controls': 'stage',
      'data-shape': 'elephant',
      textContent: 'Elephant',
    }),
  ]);

  const stats = htmlEl('dl', { className: 'motion-stats' }, [
    htmlEl('dt', { textContent: 'Distance' }),
    htmlEl('dd', { id: 'stat-dist', textContent: '10.9 km' }),
    htmlEl('dt', { textContent: 'City' }),
    htmlEl('dd', { id: 'stat-city', textContent: 'San Francisco' }),
  ]);

  const playBtn = htmlEl('button', {
    className: 'motion-play',
    id: 'motion-play',
    type: 'button',
    textContent: 'Pause route',
  });

  const notes = htmlEl('div', { className: 'motion-notes' }, [
    htmlEl('p', {
      id: 'motion-orbit-hint',
      textContent: 'Drag or use the arrow keys to rotate and tilt.',
    }),
    htmlEl('a', {
      href: 'https://www.openstreetmap.org/copyright',
      target: '_blank',
      rel: 'noopener noreferrer',
      textContent: '© OpenStreetMap contributors',
    }),
  ]);

  const side = htmlEl('aside', { className: 'motion-side' }, [pills, stats, playBtn, notes]);

  return htmlEl('div', { className: 'motion-body' }, [stage, side]);
}

function ensurePaperPillContent(paperPill) {
  if (!paperPill || paperPill.children.length > 0) return;
  paperPill.append(
    htmlEl('span', { className: 'paper-pill-label', textContent: 'papershade: on' }),
    htmlEl('span', { className: 'paper-pill-sep', 'aria-hidden': 'true', textContent: '·' }),
    htmlEl('button', {
      type: 'button',
      className: 'paper-pill-toggle',
      'data-action': 'toggle-papershade',
      textContent: 'toggle',
    }),
    htmlEl('span', { className: 'paper-pill-sep', 'aria-hidden': 'true', textContent: '·' }),
    htmlEl('a', {
      className: 'paper-pill-dmg',
      href: PAPERSHADE_DMG_URL,
      target: '_blank',
      rel: 'noopener noreferrer',
      textContent: '.dmg',
    }),
  );
}

/**
 * Create the overlay viewer manager for all 4 projects.
 */
export function createViewerManager(els) {
  const {
    modal,
    titleEl,
    linksEl,
    bodyEl,
    closeBtn,
    paperLayer,
    flashLayer,
    paperPill,
    onClose,
    onPapershadeOff,
  } = els;

  let open = false;
  let activeProjectId = null;
  let activeCleanup = null;
  let papershadeOn = false;

  // Persistent cached Motion DOM wrapper & idempotent script-loading state.
  let motionWrapper = null;
  let motionDataPromise = null;
  let motionScriptLoaded = false;
  let motionScriptPromise = null;

  function cleanupCurrent() {
    if (typeof activeCleanup === 'function') {
      const fn = activeCleanup;
      activeCleanup = null;
      fn();
    }
  }

  function close() {
    if (!open) return;
    const closedProject = activeProjectId;
    cleanupCurrent();
    open = false;
    activeProjectId = null;
    if (modal) {
      modal.hidden = true;
      delete modal.dataset.project;
    }
    if (bodyEl) {
      bodyEl.replaceChildren();
    }
    onClose?.(closedProject);
  }

  function buildProjectHeader(project) {
    const header = htmlEl('section', { className: 'viewer-desc' });
    const headingRow = htmlEl('div', { className: 'viewer-desc-head' }, [
      htmlEl('h2', { className: 'viewer-desc-name', textContent: project.name }),
      htmlEl('span', { className: 'viewer-desc-tag', textContent: project.tagline }),
    ]);
    const summary = htmlEl('p', {
      className: 'viewer-desc-summary',
      textContent: project.summary,
    });
    const stack = htmlEl('div', {
      className: 'viewer-desc-stack',
      textContent: project.stack,
    });
    header.append(headingRow, summary, stack);
    return header;
  }

  function openModal(project) {
    if (open) {
      cleanupCurrent();
    }
    activeProjectId = project.id;
    if (titleEl) {
      titleEl.textContent = `~/${project.id} $ ./launch.sh`;
    }
    if (linksEl) {
      linksEl.replaceChildren(
        ...project.links.map((link) =>
          htmlEl('a', {
            href: link.url,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: link.label,
          }),
        ),
      );
    }
    if (bodyEl) {
      bodyEl.replaceChildren(buildProjectHeader(project));
    }
    if (modal) {
      modal.dataset.project = project.id;
      modal.hidden = false;
    }
    open = true;
  }

  function mountMotion() {
    if (!motionWrapper) {
      motionWrapper = createMotionWrapper();
    }
    bodyEl.appendChild(motionWrapper);

    if (!motionScriptLoaded) {
      if (!motionDataPromise) {
        motionDataPromise = window.MOTION_MAPS
          ? Promise.resolve()
          : loadScriptOnce(MOTION_DATA_SRC).catch((err) => {
              motionDataPromise = null;
              throw err;
            });
      }

      motionDataPromise
        .then(() => {
          // Only inject motion-map.js while the cached DOM is live in the document.
          if (motionScriptLoaded || !motionWrapper?.isConnected) return null;
          if (!motionScriptPromise) {
            motionScriptPromise = loadScriptOnce(MOTION_SCRIPT_SRC)
              .then(() => {
                const routeBase = motionWrapper?.querySelector('#motion-route-base');
                if (motionWrapper?.isConnected && routeBase?.getAttribute('d')) {
                  motionScriptLoaded = true;
                } else {
                  motionScriptPromise = null;
                  document.querySelector(`script[src="${MOTION_SCRIPT_SRC}"]`)?.remove();
                }
              })
              .catch((err) => {
                motionScriptPromise = null;
                document.querySelector(`script[src="${MOTION_SCRIPT_SRC}"]`)?.remove();
                throw err;
              });
          }
          return motionScriptPromise;
        })
        .catch(() => {
          // Surface silently if offline/blocked; next launch will retry cleanly.
        });
    }

    // Returning a cleanup that detaches the cached wrapper without destroying it;
    // motion-map.js's IntersectionObserver pauses rAF automatically when detached.
    return () => {
      if (motionWrapper?.parentNode) {
        motionWrapper.remove();
      }
    };
  }

  function togglePapershade(force) {
    const next = typeof force === 'boolean' ? force : !papershadeOn;
    const changed = next !== papershadeOn;
    papershadeOn = next;

    if (changed && flashLayer && !isReducedMotion() && typeof flashLayer.animate === 'function') {
      flashLayer.animate([{ opacity: 0 }, { opacity: 0.7 }, { opacity: 0 }], {
        duration: 320,
        easing: 'ease-out',
      });
    }

    document.body.classList.toggle('shaded', papershadeOn);
    if (paperLayer) {
      paperLayer.setAttribute('aria-hidden', 'true');
    }
    if (paperPill) {
      paperPill.hidden = !papershadeOn;
    }
    return papershadeOn;
  }

  function launch(projectId) {
    const project = PROJECTS_BY_ID[projectId];
    if (!project) {
      throw new Error(`Unknown project: ${projectId}`);
    }

    if (projectId === 'papershade') {
      const active = togglePapershade();
      return { mode: 'papershade', active };
    }

    openModal(project);

    if (projectId === 'scene-difference') {
      activeCleanup = buildSceneDifferenceViewer(bodyEl);
    } else if (projectId === 'tandem') {
      activeCleanup = buildTandemViewer(bodyEl);
    } else if (projectId === 'motion') {
      activeCleanup = mountMotion();
    }

    closeBtn?.focus?.();
    return { mode: 'modal' };
  }

  // Wire Papershade floating pill controls.
  if (paperPill) {
    ensurePaperPillContent(paperPill);
    paperPill.hidden = !papershadeOn;
    paperPill.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      if (
        e.target.closest('[data-action="toggle-papershade"]') ||
        e.target.closest('button') ||
        paperPill.tagName === 'BUTTON'
      ) {
        const wasOn = papershadeOn;
        togglePapershade(false);
        if (wasOn) {
          onPapershadeOff?.();
        }
      }
    });
  }

  // Wire modal close controls: close button, backdrop click, Esc key, and Tab focus trap.
  closeBtn?.addEventListener('click', () => close());

  modal?.addEventListener('click', (e) => {
    if (
      e.target === modal ||
      e.target?.dataset?.backdrop !== undefined ||
      e.target?.classList?.contains('viewer-backdrop')
    ) {
      close();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!open) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }

    if (e.key === 'Tab' && modal) {
      const focusable = [...modal.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
        (el) => !el.hidden && el.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  return {
    launch,
    close,
    isOpen: () => open,
    togglePapershade,
    isPapershadeOn: () => papershadeOn,
  };
}
