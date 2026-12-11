# Terminal Portfolio Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static, GitHub Pages–ready interactive terminal portfolio prototype in `terminal.html` with modular vanilla ES modules under `assets/terminal/` that reuse the repo's existing interactive project demos.

**Architecture:** Pure, DOM-free `fs.js` (virtual filesystem and path resolution) and `shell.js` (command parser, builtins, autocomplete, contextual hints) drive a DOM shell in `main.js`. `boot.js` renders a skippable boot sequence with responsive `CHIELER LI` ASCII art, and `viewers.js` manages overlay modals for `scene-difference`, `tandem`, `motion` (lazy-loading existing `assets/motion-map-*.js`), and the live viewport `papershade` toggle.

**Tech Stack:** Vanilla HTML5, CSS3, ES Modules (`.js`), Node.js v24 built-in test runner (`node --test` on `tests/terminal.test.mjs`), Python `http.server` for local browser verification. Zero build step, zero npm dependencies.

**Spec:** [docs/superpowers/specs/2026-12-10-terminal-portfolio-design.md](file:///Users/chielerli/programming/portfolio/docs/superpowers/specs/2026-12-10-terminal-portfolio-design.md)

## Global Constraints

- Static GitHub Pages deployment: zero build step, zero backend, zero npm dependencies; keep `index.html`, `assets/motion-map.js`, `assets/motion-map-data.js`, and `assets/scene-viewer.html` unmodified.
- Entry file is `terminal.html`; all new browser scripts use `.js` extension under `assets/terminal/` so GitHub Pages serves `application/javascript`.
- Clean modern dark theme (`#0c0d10` canvas, `JetBrains Mono`, `#e6e8ec` text, `#7c8494` dim/hints, `#60a5fa` dirs, `#a3e635` executables, `#f87171` errors).
- Exact bio/project content from `index.html`: Chieler Li, `Junior · Math, CS · UW-Madison`, tagline `I like building tools that touch the physical world — rooms, terminal panes, street grids, and displays.`, 4 projects (`scene-difference`, `tandem`, `motion`, `papershade`), and links (`github`, `linkedin`, `email`, `resume`).
- Accessibility & mobile: `prefers-reduced-motion: reduce` disables boot typing delay, Papershade flash, and Tandem animation looping; `< 640px` uses compact ASCII banner and `16px` input font to prevent iOS zoom.

## Review Focus

- Running `./README.md` or `bash README.md` (non-executable file) must return `bash: ./README.md: Permission denied` rather than launching or throwing — pinned in Task 2.
- Repeated `cd ..` from `/` or `~` (e.g. `cd ../../../..`) must clamp safely at `/` without producing empty strings or crashes — pinned in Task 1.
- Whitespace-only input or extra spaces/quotes (e.g. `"   "`, `"cd   motion/"`) must normalize cleanly without printing `command not found` — pinned in Task 2.
- Launching `./motion/launch.sh` twice (open → close → reopen) must not double-load `assets/motion-map.js` or break the cached SVG/canvas state — pinned in Task 4.
- Clicking inside the terminal while highlighting text (`window.getSelection().toString().length > 0`) must not steal focus or jump scroll — pinned in Task 5.

---

### Task 1: Virtual Filesystem (`assets/terminal/fs.js`)

**Files:**
- Create: `assets/terminal/fs.js`
- Create: `tests/terminal.test.mjs`

**Interfaces:**
- Consumes: none
- Produces (exports from `assets/terminal/fs.js`):
  - `HOME = '/home/chieler'`
  - `LINKS`: `{ github, linkedin, email, resume }` (each `{ label, url, display }`)
  - `PROJECTS`: array of project metadata (`id`, `name`, `tagline`, `summary`, `stack`, `links`)
  - `FS_TREE`: root directory tree matching spec Section 3
  - `resolvePath(cwd: string, target?: string): string`
  - `getNode(path: string): FsNode | null` (`FsNode` has `{ type: 'dir', children }` or `{ type: 'file', executable?: boolean, project?: string, size: number, content: string }`)
  - `listDir(path: string): Array<{ name: string, node: FsNode }> | null`
  - `formatPromptPath(path: string): string` (maps `/home/chieler` → `~`, `/home/chieler/motion` → `~/motion`, `/` → `/`)

- [ ] **Step 1: Write failing unit tests for `fs.js` in `tests/terminal.test.mjs`**

```javascript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HOME, resolvePath, getNode, listDir, formatPromptPath, PROJECTS, LINKS } from '../assets/terminal/fs.js';

describe('fs.js', () => {
  it('resolves ~, ., .., relative, trailing slashes, and clamps at /', () => {
    assert.equal(resolvePath(HOME, ''), HOME);
    assert.equal(resolvePath(HOME, '~'), HOME);
    assert.equal(resolvePath(HOME, '~/motion/'), '/home/chieler/motion');
    assert.equal(resolvePath('/home/chieler/motion', '..'), HOME);
    assert.equal(resolvePath('/home/chieler/motion', '../tandem'), '/home/chieler/tandem');
    assert.equal(resolvePath(HOME, '../../../..'), '/');
    assert.equal(resolvePath('/', '..'), '/');
  });

  it('exposes expected home files and 4 project directories with README.md and executable launch.sh', () => {
    const entries = listDir(HOME).map(e => e.name);
    for (const expected of ['about.txt', 'contact.txt', 'scene-difference', 'tandem', 'motion', 'papershade']) {
      assert.ok(entries.includes(expected), `missing ${expected}`);
    }
    for (const id of ['scene-difference', 'tandem', 'motion', 'papershade']) {
      const readme = getNode(`${HOME}/${id}/README.md`);
      const script = getNode(`${HOME}/${id}/launch.sh`);
      assert.equal(readme?.type, 'file');
      assert.equal(script?.type, 'file');
      assert.equal(script?.executable, true);
      assert.equal(script?.project, id);
    }
    assert.equal(PROJECTS.length, 4);
    assert.ok(LINKS.github.url.includes('github.com/Chieler'));
  });

  it('formats prompt paths and returns null for missing nodes', () => {
    assert.equal(formatPromptPath(HOME), '~');
    assert.equal(formatPromptPath(`${HOME}/motion`), '~/motion');
    assert.equal(formatPromptPath('/'), '/');
    assert.equal(getNode(`${HOME}/does-not-exist`), null);
    assert.equal(listDir(`${HOME}/about.txt`), null);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/terminal.test.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `../assets/terminal/fs.js`).

- [ ] **Step 3: Implement `assets/terminal/fs.js`**

Implement `HOME`, `LINKS`, `PROJECTS`, `FS_TREE`, `resolvePath`, `getNode`, `listDir`, and `formatPromptPath` using the exact bio, coursework, languages, links, and 4 project descriptions from `index.html`. Each `launch.sh` file's `content` should be a readable mock bash script (`#!/usr/bin/env bash\n# Launches the <name> interactive viewer\n...`) so `cat launch.sh` feels authentic.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/terminal.test.mjs`
Expected: PASS (3/3 tests passing).

- [ ] **Step 5: Commit**

```bash
git add assets/terminal/fs.js tests/terminal.test.mjs
git commit -m "feat(terminal): add virtual filesystem module and unit tests"
```

---

### Task 2: Shell Command Engine (`assets/terminal/shell.js`)

**Files:**
- Create: `assets/terminal/shell.js`
- Modify: `tests/terminal.test.mjs`

**Interfaces:**
- Consumes from `assets/terminal/fs.js`: `HOME`, `LINKS`, `PROJECTS`, `resolvePath`, `getNode`, `listDir`, `formatPromptPath`
- Produces (exports from `assets/terminal/shell.js`):
  - `COMMANDS`: list of supported command names
  - `executeCommand(rawInput: string, state: { cwd: string, papershade?: boolean }): { cwd: string, blocks: OutputBlock[], intent: Intent | null }`
    - `OutputBlock` variants:
      - `{ type: 'text', text: string, tone?: 'normal' | 'dim' | 'accent' | 'error' | 'success' }`
      - `{ type: 'pre', text: string }`
      - `{ type: 'entries', cwd: string, detailed: boolean, items: Array<{ name: string, nodeType: 'dir' | 'file', executable: boolean, size: number, command: string }> }`
      - `{ type: 'links', items: Array<{ label: string, url: string, display: string }> }`
      - `{ type: 'hint', parts: Array<string | { cmd: string, label?: string }> }`
      - `{ type: 'tree', lines: Array<{ prefix: string, name: string, nodeType: 'dir' | 'file', executable: boolean, command: string }> }`
    - `Intent` variants:
      - `{ type: 'launch', project: 'scene-difference' | 'tandem' | 'motion' | 'papershade' }`
      - `{ type: 'clear' }`
      - `{ type: 'openUrl', url: string }`
  - `autocomplete(rawInput: string, cwd: string): { completed: string, candidates: string[] }`

- [ ] **Step 1: Add failing unit tests for `shell.js` in `tests/terminal.test.mjs`**

Append a `describe('shell.js', ...)` block testing:
- Empty/whitespace input returns `{ cwd, blocks: [], intent: null }`.
- `ls` and `ls -la` return `entries` block with clickable commands (`cd scene-difference`, `cat about.txt`, `./launch.sh`).
- `cd motion/` changes `cwd` to `/home/chieler/motion` and emits a `hint` block mentioning `./launch.sh`.
- `cd about.txt` returns `Not a directory` error; `cd nope` returns `No such file or directory` error + hint.
- `cat about.txt`, `cat README.md`, `cat launch.sh` return file content; `cat motion` returns `Is a directory` error.
- `./launch.sh` inside `/home/chieler/motion`, `bash launch.sh` inside `/home/chieler/tandem`, and `./scene-difference/launch.sh` from `~` return `intent: { type: 'launch', project }`.
- `./README.md` and `bash README.md` inside `/home/chieler/motion` return `Permission denied` error and `intent: null`.
- `pwd`, `whoami`, `tree`, `help`, `clear` (`intent: { type: 'clear' }`), `open github` (`intent: { type: 'openUrl', url: LINKS.github.url }`), `open motion` (`intent: { type: 'launch', project: 'motion' }`).
- Unknown command returns `bash: foobar: command not found` + hint.
- `autocomplete('cd sc', HOME)` completes to `'cd scene-difference/'`; `autocomplete('wh', HOME)` completes to `'whoami '`; `autocomplete('ls ', HOME)` returns all home candidates.

- [ ] **Step 2: Run tests to verify new tests fail**

Run: `node --test tests/terminal.test.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `../assets/terminal/shell.js`).

- [ ] **Step 3: Implement `assets/terminal/shell.js`**

Implement `COMMANDS`, `executeCommand(rawInput, state)`, and `autocomplete(rawInput, cwd)` strictly matching the Interfaces block and spec Section 4 (including contextual `hint:` rules and bash-style error messages). Keep `shell.js` 100% pure with zero DOM references.

- [ ] **Step 4: Run tests to verify all pass**

Run: `node --test tests/terminal.test.mjs`
Expected: PASS (all `fs.js` and `shell.js` tests green).

- [ ] **Step 5: Commit**

```bash
git add assets/terminal/shell.js tests/terminal.test.mjs
git commit -m "feat(terminal): add pure shell command engine, autocomplete, and hints"
```

---

### Task 3: Boot Sequence & Responsive ASCII Banner (`assets/terminal/boot.js`)

**Files:**
- Create: `assets/terminal/boot.js`
- Modify: `tests/terminal.test.mjs`

**Interfaces:**
- Consumes from `assets/terminal/fs.js`: `LINKS`
- Produces (exports from `assets/terminal/boot.js`):
  - `DESKTOP_BANNER`: multi-line ASCII art string for `CHIELER LI` (max width <= 64 chars so it fits comfortably on `>= 640px`)
  - `MOBILE_BANNER`: compact ASCII art string for `CHIELER LI` (max width <= 34 chars so it never wraps on `390px` mobile)
  - `BOOT_LINES`: array of 3–4 short init status strings
  - `getBannerForWidth(width: number): string`
  - `getBioLines(): { role: string, tagline: string, links: Array<{ label, url, display }> }`
  - `runBoot(callbacks: { onBootLine: (text: string) => void, onBanner: (ascii: string, bio: object) => void, onDone: () => void }, opts?: { reducedMotion?: boolean, width?: number, signal?: AbortSignal }): Promise<void>`

- [ ] **Step 1: Add failing unit tests for `boot.js` in `tests/terminal.test.mjs`**

Test:
- `DESKTOP_BANNER` lines are all `<= 64` characters wide; `MOBILE_BANNER` lines are all `<= 34` characters wide.
- `getBannerForWidth(1200)` returns `DESKTOP_BANNER`; `getBannerForWidth(390)` returns `MOBILE_BANNER`.
- `runBoot(..., { reducedMotion: true, width: 1200 })` resolves immediately, invokes `onBootLine` for each boot line, `onBanner` once, and `onDone` once.
- Aborting `runBoot` via `AbortController` finishes immediately and still calls `onBanner` and `onDone` cleanly without hanging.

- [ ] **Step 2: Run tests to verify new tests fail**

Run: `node --test tests/terminal.test.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `../assets/terminal/boot.js`).

- [ ] **Step 3: Implement `assets/terminal/boot.js`**

Craft crisp, legible ASCII art for `CHIELER LI` (both `DESKTOP_BANNER` and `MOBILE_BANNER`), define 4 concise boot lines, and implement `runBoot` with ~140ms per boot line (total ~0.7s) and immediate skip when `opts.signal` aborts or `opts.reducedMotion` is true.

- [ ] **Step 4: Run tests to verify all pass**

Run: `node --test tests/terminal.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add assets/terminal/boot.js tests/terminal.test.mjs
git commit -m "feat(terminal): add skippable boot sequence and responsive ASCII banners"
```

---

### Task 4: Interactive Overlay Viewers (`assets/terminal/viewers.js`)

**Files:**
- Create: `assets/terminal/viewers.js`

**Interfaces:**
- Consumes:
  - `PROJECTS` from `assets/terminal/fs.js`
  - Existing repo assets (unmodified): `assets/scene-viewer.html?v=13`, `assets/scene-before.mp4`, `assets/scene-after.mp4`, `assets/motion-map-data.js`, `assets/motion-map.js`
- Produces (exports from `assets/terminal/viewers.js`):
  - `createViewerManager(els: { modal: HTMLElement, titleEl: HTMLElement, linksEl: HTMLElement, bodyEl: HTMLElement, closeBtn: HTMLButtonElement, paperLayer: HTMLElement, flashLayer: HTMLElement, paperPill: HTMLElement, onClose?: () => void }): { launch(projectId: string): { mode: 'modal' | 'papershade', active?: boolean }, close(): void, isOpen(): boolean, togglePapershade(force?: boolean): boolean, isPapershadeOn(): boolean }`

- [ ] **Step 1: Implement `assets/terminal/viewers.js`**

Implement `createViewerManager` with:
- **Modal lifecycle:** `open` sets `modal.hidden = false`, populates header command (`~/<project> $ ./launch.sh`) and external links, traps/handles `Esc`, backdrop click, and close button, and invokes `onClose()` so `main.js` returns focus to the prompt.
- **`scene-difference` viewer:** Builds the git-diff tab bar (`diff`, `a/before`, `b/after`, `video`), diff header, lazily mounted `<iframe src="assets/scene-viewer.html?v=13">`, and side-by-side `scene-before.mp4` / `scene-after.mp4` videos. On close, pauses videos and sets `iframe.contentWindow.paused = true` (if accessible).
- **`tandem` viewer:** Builds the 3-pane tmux layout (`0:claude (leader)`, `1:codex`, `2:agy`) and runs the scripted message-passing animation using an `AbortController` so closing the modal immediately cancels all pending timers and stops the loop. Respects `prefers-reduced-motion`.
- **`motion` viewer:** Builds the exact DOM IDs expected by `assets/motion-map.js` (`#stage`, `#motion-map`, `#motion-slab`, `#motion-plane`, `#motion-basemap`, `#motion-route-outline`, `#motion-route-base`, `#motion-trace`, `#motion-runner`, `.motion-pill`, `#stat-dist`, `#stat-city`, `#motion-play`) inside a persistent cached wrapper element. On first launch only, dynamically appends `<script src="assets/motion-map-data.js">` then `<script src="assets/motion-map.js">`. On subsequent launches, reattaches the cached wrapper without reloading scripts.
- **`papershade` toggle:** Toggles `document.body.classList.toggle('shaded', next)`, triggers the subtle flash animation unless `prefers-reduced-motion` is set, shows/hides the floating pill (`papershade: on · toggle · .dmg`), and returns `{ mode: 'papershade', active: next }`.

- [ ] **Step 2: Syntax-check `viewers.js` with Node**

Run: `node --check assets/terminal/viewers.js`
Expected: Exit code 0 with no syntax errors.

- [ ] **Step 3: Commit**

```bash
git add assets/terminal/viewers.js
git commit -m "feat(terminal): add overlay viewer manager for all 4 projects"
```

---

### Task 5: Entry Page, Dark Theme Styles, DOM Wiring & End-to-End Verification

**Files:**
- Create: `terminal.html`
- Create: `assets/terminal/terminal.css`
- Create: `assets/terminal/main.js`

**Interfaces:**
- Consumes:
  - `HOME`, `formatPromptPath` from `assets/terminal/fs.js`
  - `executeCommand`, `autocomplete` from `assets/terminal/shell.js`
  - `runBoot` from `assets/terminal/boot.js`
  - `createViewerManager` from `assets/terminal/viewers.js`
- Produces: Complete playable `terminal.html` portfolio prototype.

- [ ] **Step 1: Create `terminal.html`**

Semantic HTML5 document with:
- `JetBrains Mono` Google Font + `assets/favicon.svg` + `assets/terminal/terminal.css`.
- Main full-bleed terminal container: scrollable output region (`#output`, `role="log"`, `aria-live="polite"`) and sticky bottom prompt form (`#prompt-form`, `#prompt-label`, `<input id="prompt-input" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">`).
- Overlay modal (`#viewer-modal`, `role="dialog"`, `aria-modal="true"`, `hidden`) with backdrop, top bar (`#viewer-title`, `#viewer-links`, `#viewer-close`), and `#viewer-body`.
- Papershade layers (`.paper`, `.flash`, `#paper-pill` with toggle and `.dmg` link).
- `<script type="module" src="assets/terminal/main.js"></script>`.

- [ ] **Step 2: Create `assets/terminal/terminal.css`**

Clean modern dark terminal styling (`#0c0d10` background, `#e6e8ec` ink, `#7c8494` dim/hints, `#60a5fa` dirs, `#a3e635` lime executables, `#f87171` errors):
- Full-bleed `100dvh` flex column layout so output scrolls smoothly above the pinned prompt.
- Clickable tokens (`button.tok`) with subtle hover underline/background and comfortable touch padding.
- Styled overlay modal + scoped styles for Scene / Difference tabs/iframe/videos, Tandem 3-pane tmux window, Motion 3D street atlas, and Papershade warm grain overlay + floating pill.
- Responsive breakpoints (`<= 720px` and `<= 640px`): `16px` input font, stacked Motion/Scene layouts, full-bleed overlay, zero horizontal overflow.
- `@media (prefers-reduced-motion: reduce)` rule disabling animations.

- [ ] **Step 3: Create `assets/terminal/main.js`**

Wire everything together:
- Boot sequence via `runBoot(...)` with keypress/click skip via `AbortController`; on boot completion, auto-run `ls` + starter `hint:` and focus `#prompt-input`.
- Render every `OutputBlock` type from `shell.js` (`text`, `pre`, `entries`, `links`, `hint`, `tree`) safely using `document.createElement` / `textContent` (no untrusted `innerHTML`).
- Clicking any directory/file/executable/hint command echoes the prompt + command and runs it through the exact same `runCommand(cmd)` pipeline as typing.
- Command history (`↑`/`↓`), `Tab` autocomplete (fills completion or prints candidates), `Ctrl+L` clear, `Ctrl+C` cancel line, `Esc` closes open viewer.
- Clicking terminal background focuses `#prompt-input` only when `window.getSelection().toString().length === 0`.

- [ ] **Step 4: Run all unit tests + syntax checks**

Run: `node --test tests/terminal.test.mjs && node --check assets/terminal/main.js`
Expected: All unit tests PASS and exit code 0.

- [ ] **Step 5: Browser end-to-end verification**

Serve the repo with `python3 -m http.server 8765` and verify in a real headless/live browser (desktop `1440x900` and mobile `390x844`):
- Boot sequence completes cleanly and renders ASCII banner + bio + initial `ls` + `hint:`.
- Clicking `scene-difference/`, `README.md`, and `launch.sh*` opens the 3D viewer and video tab; `Esc` closes cleanly and refocuses prompt.
- Launching `tandem/launch.sh` animates tmux panes and stops cleanly on close.
- Launching `motion/launch.sh` loads the 3D street map, switches routes (`Capybara` / `Horse` / `Elephant`), closes, and reopens cleanly on a second launch.
- Launching `papershade/launch.sh` toggles the warm matte texture on the terminal viewport and shows the floating pill; toggling off removes it.
- Zero console errors and zero horizontal overflow on desktop and mobile.

- [ ] **Step 6: Commit**

```bash
git add terminal.html assets/terminal/terminal.css assets/terminal/main.js
git commit -m "feat(terminal): add terminal.html entry, dark theme styles, and interactive DOM wiring"
```
