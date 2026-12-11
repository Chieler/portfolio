/**
 * Pure, DOM-free virtual filesystem and portfolio content source.
 * All copy and URLs mirror index.html verbatim.
 */

export const HOME = '/home/chieler';

export const LINKS = Object.freeze({
  github: Object.freeze({
    label: 'github',
    url: 'https://github.com/Chieler',
    display: 'github.com/Chieler',
  }),
  linkedin: Object.freeze({
    label: 'linkedin',
    url: 'https://www.linkedin.com/in/chieler-li0210/',
    display: 'linkedin.com/in/chieler-li0210',
  }),
  email: Object.freeze({
    label: 'email',
    url: 'mailto:chielerli@gmail.com',
    display: 'chielerli@gmail.com',
  }),
  resume: Object.freeze({
    label: 'resume',
    url: 'https://drive.google.com/file/d/1A-vzlB8M39O67nVpVZyzLPXNZ87tX_7y/view?usp=sharing',
    display: 'Resume (Google Drive)',
  }),
});

export const PROJECTS = Object.freeze([
  Object.freeze({
    id: 'scene-difference',
    name: 'Scene / Difference',
    tagline: '3D Computer Vision · Metric Spatial Diffing',
    summary:
      'Two casual phone videos of the same room, recorded at different times. It reconstructs both into one metric 3D frame and reports every object that was added, removed, or moved.',
    stack: 'Python · Point Cloud Registration · 3D Vision',
    links: Object.freeze([
      Object.freeze({
        label: 'github',
        url: 'https://github.com/Chieler/Scene-difference',
        display: 'github.com/Chieler/Scene-difference',
      }),
      Object.freeze({
        label: 'full demo',
        url: 'https://chieler.github.io/Scene-difference/',
        display: 'chieler.github.io/Scene-difference',
      }),
    ]),
  }),
  Object.freeze({
    id: 'tandem',
    name: 'Tandem',
    tagline: 'Swarm Concurrency · Terminal IPC',
    summary:
      'Swarm agent orchestration across Claude, Codex, and agy with no daemon. Spawns workers in tmux panes and coordinates messaging through an embedded SQLite store.',
    stack: 'C · Shell · tmux IPC · SQLite',
    links: Object.freeze([
      Object.freeze({
        label: 'github',
        url: 'https://github.com/Chieler/Tandem',
        display: 'github.com/Chieler/Tandem',
      }),
    ]),
  }),
  Object.freeze({
    id: 'motion',
    name: 'Motion',
    tagline: 'Street Grid Routing',
    summary:
      'Upload or sketch any shape and Motion routes it onto the street grid near you, snapping paths through city blocks. Exports clean GPX routes for your watch. Draw a shape, run it.',
    stack: 'Python · TypeScript',
    links: Object.freeze([
      Object.freeze({
        label: 'motiongpx.com',
        url: 'https://motiongpx.com/',
        display: 'motiongpx.com',
      }),
    ]),
  }),
  Object.freeze({
    id: 'papershade',
    name: 'Papershade',
    tagline: 'Native Display Shaders',
    summary:
      'Brings Kindle-like matte paper texture to retina displays with near-zero CPU/GPU overhead. Built with native Swift display overlays and lightweight real-time noise shader filtering.',
    stack: 'Swift · AppKit · CoreGraphics / Shaders',
    links: Object.freeze([
      Object.freeze({
        label: 'github',
        url: 'https://github.com/Chieler/PaperShade',
        display: 'github.com/Chieler/PaperShade',
      }),
      Object.freeze({
        label: 'download .dmg',
        url: 'https://github.com/Chieler/PaperShade/raw/main/Papershade.dmg',
        display: 'Papershade.dmg',
      }),
    ]),
  }),
]);

const LAUNCH_MESSAGES = {
  'scene-difference': [
    'Loading 3D metric spatial diff viewer (assets/scene-viewer.html?v=13)...',
    '@@ moved 3.10 m: Listerine mouthwash bottle @@',
  ],
  tandem: [
    'Attaching tmux session [tandem]: 0:claude (leader) 1:codex 2:agy...',
  ],
  motion: [
    'Initializing 3D street grid atlas (Capybara · Horse · Elephant)...',
  ],
  papershade: [
    'Toggling warm matte paper shader overlay on terminal viewport...',
  ],
};

const encoder = new TextEncoder();

function makeFile(content, extra = {}) {
  return {
    type: 'file',
    ...extra,
    size: encoder.encode(content).length,
    content,
  };
}

function makeDir(children) {
  return {
    type: 'dir',
    children,
  };
}

function buildAboutContent() {
  return [
    'Chieler Li',
    'Junior · Math, CS · UW-Madison',
    '',
    'I like building tools that touch the physical world — rooms, terminal panes, street grids, and displays.',
    '',
    'Languages:   C · Python · Swift · TypeScript · Shell · SQL',
    'Core Focus:  Systems Programming · Applied Machine Learning · Graph & Spatial Algorithms · Data Infrastructure',
    'Coursework:  Data Structures & Algorithms · Matrix Methods for ML · Machine Organization · Intro to AI · Data Engineering · Discrete Math',
  ].join('\n');
}

function buildContactContent() {
  return Object.values(LINKS)
    .map(link => `${link.label.padEnd(10, ' ')} ${link.url}`)
    .join('\n');
}

function buildProjectReadme(project) {
  const linkLines = project.links.map(link => `- ${link.label}: ${link.url}`);
  return [
    `# ${project.name}`,
    project.tagline,
    '',
    project.summary,
    '',
    `Stack: ${project.stack}`,
    '',
    'Links:',
    ...linkLines,
  ].join('\n');
}

function buildLaunchScript(project) {
  const echoLines = (LAUNCH_MESSAGES[project.id] || [`Launching ${project.name}...`])
    .map(msg => `echo "${msg}"`);
  return [
    '#!/usr/bin/env bash',
    `# Launches the ${project.name} interactive viewer`,
    'set -euo pipefail',
    '',
    ...echoLines,
  ].join('\n');
}

const projectDirs = Object.fromEntries(
  PROJECTS.map(project => [
    project.id,
    makeDir({
      'README.md': makeFile(buildProjectReadme(project)),
      'launch.sh': makeFile(buildLaunchScript(project), {
        executable: true,
        project: project.id,
      }),
    }),
  ]),
);

export const FS_TREE = makeDir({
  home: makeDir({
    chieler: makeDir({
      'about.txt': makeFile(buildAboutContent()),
      'contact.txt': makeFile(buildContactContent()),
      ...projectDirs,
    }),
  }),
});

function normalizeSegments(rawPath) {
  const stack = [];
  for (const part of rawPath.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack;
}

/**
 * Resolve a target path against cwd, expanding ~ and clamping .. at /.
 */
export function resolvePath(cwd, target = '') {
  const base = cwd && cwd.startsWith('/') ? cwd : HOME;
  const trimmed = (target ?? '').trim();

  let combined;
  if (!trimmed) {
    combined = base;
  } else if (trimmed === '~') {
    combined = HOME;
  } else if (trimmed.startsWith('~/')) {
    combined = `${HOME}/${trimmed.slice(2)}`;
  } else if (trimmed.startsWith('/')) {
    combined = trimmed;
  } else {
    combined = `${base}/${trimmed}`;
  }

  const stack = normalizeSegments(combined);
  return `/${stack.join('/')}`;
}

/**
 * Look up a filesystem node at an absolute (or ~) path, or null if missing.
 */
export function getNode(path) {
  if (typeof path !== 'string' || !path.trim()) return null;
  const resolved = resolvePath('/', path);
  if (resolved === '/') return FS_TREE;

  let current = FS_TREE;
  for (const segment of resolved.slice(1).split('/')) {
    if (!current || current.type !== 'dir') return null;
    if (!Object.hasOwn(current.children, segment)) return null;
    current = current.children[segment];
  }
  return current;
}

/**
 * Return directory entries for a directory path, or null if missing or not a directory.
 */
export function listDir(path) {
  const node = getNode(path);
  if (!node || node.type !== 'dir') return null;
  return Object.entries(node.children).map(([name, child]) => ({
    name,
    node: child,
  }));
}

/**
 * Format an absolute path for display in the shell prompt (collapsing HOME to ~).
 */
export function formatPromptPath(path) {
  const resolved = resolvePath(HOME, path);
  if (resolved === HOME) return '~';
  if (resolved.startsWith(`${HOME}/`)) {
    return `~${resolved.slice(HOME.length)}`;
  }
  return resolved;
}
