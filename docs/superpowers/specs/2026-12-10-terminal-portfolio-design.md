# Terminal Portfolio Prototype — Design Spec

**Date:** 2026-12-10
**Target:** `terminal.html` + `assets/terminal/*` (static GitHub Pages–ready prototype; existing `index.html` remains untouched)

---

## 1. Purpose & Audience

Build an interactive, scrollable terminal portfolio for **Chieler Li** (Junior · Math, CS · UW-Madison) that deploys directly to GitHub Pages with zero build step and zero backend.

- **Primary audience:** Recruiters, hiring managers, and technical peers.
- **Core UX principle:** Recruiter-friendly hybrid — a genuine keyboard-driven Unix-like shell (`ls`, `cd`, `cat`, `Tab` autocomplete, command history, `./launch.sh`) paired with clickable directories, clickable files, clickable executable scripts, and contextual `hint:` prompts so visitors who never use a terminal can explore every project effortlessly.
- **Visual identity:** Full-bleed clean modern dark terminal (`#0c0d10` canvas, `JetBrains Mono`, crisp syntax colors echoing the existing portfolio's lime, coral, and blue accents — no CRT scanline gimmicks).

---

## 2. Boot Sequence & Scrollback Behavior

1. **Boot animation:** On load, prints 3–4 brief init lines (e.g. mounting `/home/chieler`, registering 4 project workspaces), then reveals:
   - **Large ASCII art banner** of `CHIELER LI` (responsive: renders a full-width ASCII banner on `>= 640px` and a compact ASCII banner on `< 640px` so lines never wrap or break).
   - **Bio & links header:** Role (`Junior · Math, CS · UW-Madison`), tagline (`I like building tools that touch the physical world — rooms, terminal panes, street grids, and displays.`), and clickable links (`github`, `linkedin`, `email`, `resume`).
   - **Starter listing + hint:** Automatically runs an initial `ls` of `~` and prints a muted `hint:` line with clickable starter commands.
2. **Skippable & accessible:** Any keypress or click skips the remaining boot animation immediately. When `prefers-reduced-motion: reduce` is active, the entire boot screen renders instantaneously.
3. **Scrollable terminal:** The output history is a vertically scrollable container filling the viewport above a sticky bottom prompt (`chieler@portfolio:~$ `). New output auto-scrolls the viewport to the bottom, while users can freely scroll up to review earlier output or click older links/commands.

---

## 3. Virtual Filesystem (`/home/chieler` / `~`)

All project data and bio content come from the existing `index.html`:

```text
~
├── about.txt              # Bio, languages, core focus, coursework
├── contact.txt            # Clickable GitHub, LinkedIn, email, resume links
├── scene-difference/
│   ├── README.md          # Summary, stack, GitHub & live demo links
│   └── launch.sh*         # Executable -> opens 3D Scene / Difference viewer
├── tandem/
│   ├── README.md          # Summary, stack, GitHub link
│   └── launch.sh*         # Executable -> opens animated tmux swarm viewer
├── motion/
│   ├── README.md          # Summary, stack, motiongpx.com link
│   └── launch.sh*         # Executable -> opens interactive 3D street map
└── papershade/
    ├── README.md          # Summary, stack, GitHub & .dmg download link
    └── launch.sh*         # Executable -> toggles live Papershade shader on terminal
```

### Visual Token Conventions
- **Directories:** Cyan/blue (`#60a5fa`), trailing `/` (e.g. `scene-difference/`). Clicking executes `cd <dir>` followed by `ls`.
- **Executables (`.sh`):** Lime (`#a3e635`), trailing `*` (e.g. `launch.sh*`). Clicking executes `./launch.sh` (or `./<dir>/launch.sh`).
- **Text / Markdown files:** Primary foreground (`#e6e8ec`). Clicking executes `cat <file>`.
- **Hints:** Muted gray (`#7c8494`) prefixed with `hint:`. Inline command snippets inside hints are styled as subtle clickable pills/links that execute immediately when clicked.
- **External links:** Underlined with subtle hover highlight, opening in a new tab (`target="_blank" rel="noopener noreferrer"`), except `mailto:`.

---

## 4. Shell Commands, Keyboard Ergonomics & Contextual Hints

### Supported Commands
| Command | Behavior |
|---|---|
| `ls` / `ls -la` / `ls <path>` | Lists directory entries (formatted columns or detailed permission/size rows for `-la`). |
| `cd <path>` | Changes working directory (`..`, `.`, `~`, `/`, relative paths). `cd` with no args returns to `~`. Automatically prints a brief contextual hint. |
| `cat <file>` | Prints file contents (`about.txt`, `contact.txt`, `README.md`, or `launch.sh` which displays a realistic mock bash script). |
| `pwd` | Prints current working directory (`/home/chieler` or `/home/chieler/<project>`). |
| `tree` | Prints the full clickable directory tree from `~`. |
| `whoami` | Prints one-line identity (`chieler — Math + CS @ UW-Madison`). |
| `help` | Prints a concise command reference with clickable examples. |
| `clear` | Clears the terminal scrollback buffer (keeps current `cwd`). |
| `open <target>` | Opens an external link (`github`, `linkedin`, `email`, `resume`) or launches a project viewer by name (`open motion`). |
| `./launch.sh` / `bash launch.sh` / `./<dir>/launch.sh` | Executes the project's interactive launcher. |

### Keyboard Controls
- `Tab`: Autocompletes command names (first token) or paths relative to `cwd`; prints candidate list if ambiguous.
- `↑` / `↓`: Navigates command history.
- `Ctrl+L`: Clears terminal output.
- `Ctrl+C`: Cancels current input line and prints `^C` with a fresh prompt.
- `Esc`: Closes any open viewer overlay and returns focus to the prompt.
- Clicking anywhere in the terminal focuses the prompt input unless the user has an active text selection.

### Contextual `hint:` Rules
- After boot or returning to `~`: `hint: click a directory or try 'cd scene-difference' · 'cat about.txt' · 'tree' · 'help'`
- After `cd <project>`: `hint: run './launch.sh' to open the interactive demo, 'cat README.md' for details, or 'cd ..' to go back`
- After `cat README.md` inside a project: `hint: run './launch.sh' to launch the interactive viewer, or 'cd ..' to view other projects`
- After an unknown command or invalid path: `hint: type 'help' to see available commands, or 'ls' to list this directory`

---

## 5. Interactive Overlay Viewers (`./launch.sh`)

Running a project's `launch.sh` prints a launch confirmation line in the terminal and opens an overlay window (except `papershade`, which acts directly on the terminal viewport).

### Overlay Window Chrome
- Centered modal (`max-width: 1080px`, `max-height: 88vh`; full-bleed on mobile `<= 720px`) with dark surface (`#111318`), `1px solid #262a33` border, and dimmed backdrop.
- Top bar displays:
  - Left: running command (`~/motion $ ./launch.sh`)
  - Right: external project links (`github`, live demo / `.dmg`) + `[esc] close` button.
- Closing via `Esc`, close button, or backdrop click pauses active animations/videos, hides the modal, and restores focus to the terminal input.

### Per-Project Behavior (Reusing Existing `assets/`)
1. **`scene-difference`**
   - Renders the git-diff tab bar (`diff`, `a/before`, `b/after`, `video`), diff header (`@@ moved 3.10 m: Listerine mouthwash bottle @@`), lazily mounted `<iframe src="assets/scene-viewer.html?v=13">`, and side-by-side `assets/scene-before.mp4` / `assets/scene-after.mp4` videos.
   - Switching tabs drives the iframe's radio controls via same-origin `contentDocument` (matching `index.html`) and pauses videos/point-cloud rendering when hidden or closed.
2. **`tandem`**
   - Renders the 3-pane tmux swarm animation (`0:claude (leader)`, `1:codex`, `2:agy`) with cancellable async playback (aborts cleanly on modal close via an `AbortController` / run-token so no orphan timers leak).
3. **`motion`**
   - Mounts the SVG street atlas (`#stage`, `#motion-map`, `#motion-plane`, `#motion-slab`, `#motion-basemap`, `#motion-trace`, `#motion-runner`) and controls (Capybara / Horse / Elephant tabs, distance/city stats, Pause/Play button).
   - Dynamically loads `assets/motion-map-data.js` and `assets/motion-map.js` on first launch and keeps the initialized Motion DOM cached inside a reusable container so `motion-map.js` works unmodified and pauses automatically when hidden.
4. **`papershade`**
   - Toggles the warm matte paper SVG turbulence grain + tint overlay directly across the entire terminal viewport (with the brief white flash transition unless `prefers-reduced-motion` is enabled).
   - Displays a compact floating bottom-right control pill (`papershade: on · toggle · .dmg`) so visitors can continue typing in the shaded terminal and toggle it off at any time (or by running `./launch.sh` again).

---

## 6. Module Architecture & Data Flow

```text
terminal.html                   # Static entry page, semantic markup, modal & papershade roots
assets/terminal/
├── terminal.css                # Clean modern dark palette, syntax classes, overlay & viewer styles
├── fs.js                       # Virtual filesystem tree + pure path resolution & node helpers
├── shell.js                    # Pure command parser, builtins, Tab autocomplete, contextual hints
├── boot.js                     # Boot sequence data, responsive ASCII banners, bio card builder
├── viewers.js                  # Modal lifecycle, lazy script loader, 4 project viewer controllers
└── main.js                     # DOM renderer, clickable token handler, input/history/keyboard glue
tests/
└── terminal.test.mjs           # Unit tests (node --test) for fs.js and shell.js
```

### Module Boundaries
- **`fs.js`** (pure, no DOM): Exports `HOME`, `FS_TREE`, `resolvePath(cwd, target)`, `getNode(path)`, `listDir(path)`, `formatPromptPath(path)`.
- **`shell.js`** (pure, no DOM): Exports `executeCommand(rawInput, state)` and `autocomplete(rawInput, cwd)`. Returns `{ cwd, blocks, intent }` where `blocks` are declarative render descriptors (`line`, `entries`, `links`, `hint`, `error`, `pre`) and `intent` is an optional side effect (`{ type: 'launch', project }`, `{ type: 'clear' }`, `{ type: 'openUrl', url }`).
- **`boot.js`**: Exports `DESKTOP_BANNER`, `MOBILE_BANNER`, `BOOT_LINES`, and `runBoot(callbacks, opts)` with cancellation support for keypress/click skip.
- **`viewers.js`**: Exports `createViewerManager(elements)` with `launch(projectId)`, `close()`, `isOpen()`, and `togglePapershade()`. Handles lazy loading of `assets/motion-map-data.js` + `assets/motion-map.js` and teardown of videos/animations.
- **`main.js`**: Wires DOM events, renders `shell.js` blocks into clickable elements, manages prompt history (`↑`/`↓`), Tab completion, and dispatches `intent` actions to `viewers.js`.

---

## 7. Error Handling, Accessibility & Mobile

- **Shell errors:**
  - Unknown command → `bash: <cmd>: command not found` + hint.
  - Missing path → `<cmd>: <path>: No such file or directory` + hint.
  - Wrong node type → `cd: <file>: Not a directory`, `cat: <dir>: Is a directory`, `bash: <file>: Permission denied` (when trying `./README.md`).
- **Mobile (`<= 640px` / `<= 720px`):**
  - Switches to compact ASCII banner so horizontal overflow never occurs.
  - Prompt `<input>` uses `font-size: 16px` on small viewports to prevent iOS Safari auto-zoom.
  - Clickable entries and hint commands have comfortable tap padding.
  - Viewer overlays expand to full-bleed viewport with stacked layouts for Motion controls and Scene videos.
- **Accessibility:**
  - Terminal output log uses `role="log"` and `aria-live="polite"`.
  - Overlay modal uses `role="dialog"`, `aria-modal="true"`, and restores focus to the prompt on close.
  - `prefers-reduced-motion: reduce` disables boot typing delay, Papershade flash, and Tandem animation looping.

---

## 8. Testing & Verification Plan

1. **Unit tests (`node --test tests/terminal.test.mjs`):**
   - `fs.js`: `resolvePath` with `~`, `..`, `.`, nested paths, root clamping, trailing slashes; `getNode` and `listDir` for valid/invalid paths.
   - `shell.js`: `ls`, `ls -la`, `cd` (valid, `..`, `~`, file error, missing error), `cat` (text, `README.md`, `launch.sh`, directory error), `pwd`, `tree`, `whoami`, `help`, `clear`, `open`, `./launch.sh`, `bash launch.sh`, `./motion/launch.sh`, unknown command error + hint, and `autocomplete` for commands and paths.
2. **Browser verification (via `python3 -m http.server`):**
   - Verify boot sequence plays smoothly and skips on keypress/click.
   - Click through every directory, `README.md`, `about.txt`, `contact.txt`, and `hint:` command.
   - Launch and close all 4 viewers (`scene-difference` including video tab, `tandem`, `motion` route switching & orbit, `papershade` live toggle on terminal).
   - Verify desktop (`1440x900`) and mobile (`390x844`) layouts have no horizontal overflow and zero console errors.
