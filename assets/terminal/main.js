/**
 * Interactive terminal portfolio entry point:
 * wires boot sequence, shell engine, safe DOM rendering, keyboard shortcuts, and project viewers.
 */

import { HOME, PROJECTS, resolvePath, formatPromptPath } from './fs.js';
import { executeCommand, autocomplete, getPromptHint } from './shell.js';
import { runBoot } from './boot.js';
import { createViewerManager } from './viewers.js';
import { createFluid } from './fluid.js';
import { drainWall } from './drain.js';

try {
  sessionStorage.setItem('portfolio_view', 'terminal');
} catch {
  // Ignore storage errors in restricted contexts.
}

const terminalEl = document.getElementById('terminal');
const outputEl = document.getElementById('output');
const promptForm = document.getElementById('prompt-form');
const promptLabel = document.getElementById('prompt-label');
const promptInput = document.getElementById('prompt-input');

const fluid = createFluid({ host: terminalEl, output: outputEl });
let meltOrigin = null;

const viewers = createViewerManager({
  modal: document.getElementById('viewer-modal'),
  titleEl: document.getElementById('viewer-title'),
  linksEl: document.getElementById('viewer-links'),
  bodyEl: document.getElementById('viewer-body'),
  closeBtn: document.getElementById('viewer-close'),
  paperLayer: document.getElementById('paper-layer'),
  flashLayer: document.getElementById('flash-layer'),
  paperPill: document.getElementById('paper-pill'),
  onClose: (projectId) => {
    renderBlock({
      type: 'text',
      text: projectId ? `shutting down ${projectId} viewer... done.` : 'viewer shutdown.',
      tone: 'dim',
    });
    runCommand('ls', { skipHistory: true });
    scrollToBottom();
    promptInput.focus();
  },
  onPapershadeOff: () => {
    renderBlock({
      type: 'text',
      text: 'papershade: OFF — stock display restored',
      tone: 'dim',
    });
    runCommand('ls', { skipHistory: true });
    scrollToBottom();
    promptInput.focus();
  },
});

let cwd = HOME;
const history = [];
let historyIndex = -1;
let historyDraft = '';

function el(tag, className, textContent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent !== undefined) node.textContent = textContent;
  return node;
}

function buildPromptFragment(path) {
  const frag = document.createDocumentFragment();
  frag.append(
    el('span', 'prompt-user', 'chieler@portfolio'),
    el('span', 'prompt-sep', ':'),
    el('span', 'prompt-path', formatPromptPath(path)),
    el('span', 'prompt-sigil', '$'),
  );
  return frag;
}

function updatePromptLabel() {
  promptLabel.replaceChildren(buildPromptFragment(cwd));
  promptInput.placeholder = getPromptHint(cwd);
}

function scrollToBottom(behavior = 'instant') {
  outputEl.scrollTo({ top: outputEl.scrollHeight, behavior });
}

/** Ease in everything printed after `mark` (the last line before it), top line first. */
function settleIn(mark) {
  if (reducedMotion) {
    scrollToBottom();
    return;
  }
  let delay = 0;
  for (let node = mark ? mark.nextElementSibling : outputEl.firstElementChild; node; node = node.nextElementSibling) {
    node.animate(
      [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: 180, delay, easing: 'ease-out', fill: 'backwards' },
    );
    delay = Math.min(delay + 40, 160);
  }
  scrollToBottom('smooth');
}

function echoPrompt(commandText) {
  const row = el('div', 'cmd-echo');
  const promptWrap = el('span', 'prompt-label');
  promptWrap.append(buildPromptFragment(cwd));
  row.append(promptWrap, el('span', 'cmd-echo-text', commandText));
  outputEl.append(row);
}

function makeTokenButton(label, cmd, extraClass) {
  const btn = el('button', `tok ${extraClass}`, label);
  btn.type = 'button';
  btn.dataset.cmd = cmd;
  return btn;
}

function makeExternalLink(url, label) {
  const a = el('a', '', label);
  a.href = url;
  if (!url.startsWith('mailto:')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

function renderBlock(block) {
  if (!block || typeof block !== 'object') return;

  switch (block.type) {
    case 'text': {
      const tone = block.tone ? `tone-${block.tone}` : 'tone-normal';
      outputEl.append(el('div', `out-text ${tone}`, block.text ?? ''));
      break;
    }

    case 'pre': {
      const pre = el('pre', 'out-pre');
      const raw = block.text ?? '';
      if (raw.startsWith('#!/usr/bin/env bash')) {
        const lines = raw.split('\n');
        lines.forEach((line, idx) => {
          if (idx > 0) pre.append(document.createTextNode('\n'));
          if (line.startsWith('#!')) {
            pre.append(el('span', 'sh-shebang', line));
          } else if (line.trimStart().startsWith('#')) {
            pre.append(el('span', 'sh-comment', line));
          } else {
            const tokenRe = /("[^"]*"|'[^']*'|\b(?:set|exec|echo|open|export)\b|--?[a-zA-Z0-9-]+)/g;
            let last = 0;
            for (const m of line.matchAll(tokenRe)) {
              const tok = m[0];
              const start = m.index ?? 0;
              if (start > last) pre.append(document.createTextNode(line.slice(last, start)));
              const cls =
                tok.startsWith('"') || tok.startsWith("'")
                  ? 'sh-str'
                  : tok.startsWith('-')
                    ? 'sh-flag'
                    : 'sh-keyword';
              pre.append(el('span', cls, tok));
              last = start + tok.length;
            }
            if (last < line.length) pre.append(document.createTextNode(line.slice(last)));
          }
        });
      } else {
        const urlRe = /(https?:\/\/[^\s]+)/g;
        let lastIdx = 0;
        for (const match of raw.matchAll(urlRe)) {
          const url = match[0];
          const idx = match.index ?? 0;
          if (idx > lastIdx) {
            pre.append(document.createTextNode(raw.slice(lastIdx, idx)));
          }
          pre.append(makeExternalLink(url, url));
          lastIdx = idx + url.length;
        }
        if (lastIdx < raw.length) {
          pre.append(document.createTextNode(raw.slice(lastIdx)));
        }
      }
      outputEl.append(pre);
      break;
    }

    case 'entries': {
      const wrap = el('div', block.detailed ? 'out-entries is-detailed' : 'out-entries');
      for (const item of block.items ?? []) {
        const displayName =
          item.nodeType === 'dir'
            ? `${item.name}/`
            : item.executable
              ? `${item.name}*`
              : item.name;
        const tokClass =
          item.name === '..'
            ? 'tok-parent'
            : item.nodeType === 'dir'
              ? 'tok-dir'
              : item.executable
                ? 'tok-exec'
                : 'tok-file';
        const btn = makeTokenButton(displayName, item.command, tokClass);

        const originCwd = block.cwd ?? HOME;
        const absPath =
          item.name === '..'
            ? resolvePath(originCwd, '..')
            : originCwd === '/'
              ? `/${item.name}`
              : `${originCwd}/${item.name}`;
        const absRef = formatPromptPath(absPath);
        const absCmd =
          item.nodeType === 'dir'
            ? `cd ${absRef}`
            : item.executable
              ? absRef
              : `cat ${absRef}`;
        btn.dataset.originCwd = originCwd;
        btn.dataset.absCmd = absCmd;

        if (block.detailed) {
          const perms =
            item.nodeType === 'dir'
              ? 'drwxr-xr-x'
              : item.executable
                ? '-rwxr-xr-x'
                : '-rw-r--r--';
          const sizeStr = String(item.size ?? 0).padStart(5, ' ');
          const row = el('div', 'entry-row');
          row.append(
            el('span', 'entry-perms', perms),
            el('span', 'entry-size', sizeStr),
            btn,
          );
          wrap.append(row);
        } else {
          const showLaunchNudge = item.name === 'launch.sh' && item.executable;
          if (showLaunchNudge) {
            const callout = el('span', 'entry-callout');
            const nudge = makeTokenButton('← run', item.command, 'click-nudge');
            nudge.dataset.originCwd = block.cwd ?? HOME;
            nudge.dataset.absCmd = absCmd;
            callout.append(btn, nudge);
            wrap.append(callout);
          } else {
            wrap.append(btn);
          }
        }
      }
      outputEl.append(wrap);
      break;
    }

    case 'links': {
      const wrap = el('div', 'out-links');
      for (const item of block.items ?? []) {
        const row = el('div', 'link-row');
        row.append(
          el('span', 'link-label', item.label),
          makeExternalLink(item.url, item.display || item.url),
        );
        wrap.append(row);
      }
      outputEl.append(wrap);
      break;
    }

    case 'tree': {
      const wrap = el('div', 'out-tree');
      for (const line of block.lines ?? []) {
        const row = el('div', 'tree-line');
        const displayName =
          line.nodeType === 'dir' && line.name !== '~'
            ? `${line.name}/`
            : line.executable
              ? `${line.name}*`
              : line.name;
        const tokClass =
          line.nodeType === 'dir' ? 'tok-dir' : line.executable ? 'tok-exec' : 'tok-file';
        if (line.prefix) {
          row.append(el('span', 'tree-prefix', line.prefix));
        }
        row.append(makeTokenButton(displayName, line.command, tokClass));
        wrap.append(row);
      }
      outputEl.append(wrap);
      break;
    }

    case 'hint': {
      const wrap = el('div', 'out-hint');
      wrap.append(el('span', 'hint-prefix', 'hint:'));
      for (const part of block.parts ?? []) {
        if (typeof part === 'string') {
          wrap.append(document.createTextNode(part));
        } else if (part && typeof part.cmd === 'string') {
          wrap.append(makeTokenButton(part.cmd, part.cmd, 'tok-cmd'));
        }
      }
      outputEl.append(wrap);
      break;
    }

    default:
      break;
  }
}

function runCommand(rawCmd, opts = {}) {
  const cmd = (rawCmd ?? '').trim();
  fluid.stop();

  if (!cmd) {
    if (!opts.skipEmptyEcho) {
      const mark = outputEl.lastElementChild;
      echoPrompt('');
      settleIn(mark);
    }
    return;
  }

  const mark = outputEl.lastElementChild;
  echoPrompt(cmd);

  if (!opts.skipHistory && history[history.length - 1] !== cmd) {
    history.push(cmd);
  }
  historyIndex = -1;
  historyDraft = '';

  const result = executeCommand(cmd, {
    cwd,
    papershade: viewers.isPapershadeOn(),
  });

  if (result.intent?.type === 'clear') {
    outputEl.replaceChildren();
    cwd = result.cwd;
    updatePromptLabel();
    return;
  }

  for (const block of result.blocks) {
    renderBlock(block);
  }

  cwd = result.cwd;
  updatePromptLabel();

  if (result.intent?.type === 'openUrl') {
    if (result.intent.url.startsWith('mailto:')) {
      window.location.href = result.intent.url;
    } else {
      window.open(result.intent.url, '_blank', 'noopener,noreferrer');
    }
  } else if (result.intent?.type === 'launch') {
    const launched = viewers.launch(result.intent.project);
    if (launched?.mode === 'papershade') {
      if (launched.active) {
        const ps = PROJECTS.find((p) => p.id === 'papershade');
        if (ps) {
          renderBlock({
            type: 'text',
            text: `${ps.name} — ${ps.tagline}\n${ps.summary}\n${ps.stack}`,
            tone: 'dim',
          });
        }
      }
      renderBlock({
        type: 'text',
        text: launched.active
          ? 'papershade: ON — matte paper shader active (click "off" in the bottom-right corner or run ./launch.sh again to disable)'
          : 'papershade: OFF — stock display restored',
        tone: launched.active ? 'success' : 'dim',
      });
      if (!launched.active) {
        runCommand('ls', { skipHistory: true });
      }
    }
  }

  if (result.intent?.type === 'reboot') {
    window.location.reload(); // a reload always replays the intro
  }

  if (result.intent?.type === 'melt') {
    scrollToBottom(); // the fluid reads the text where it stands, so it cannot be moving
    melt(meltOrigin);
  } else {
    settleIn(mark);
  }
}

async function melt(origin) {
  if (reducedMotion) {
    renderBlock({
      type: 'text',
      text: 'staying solid: your system asks for reduced motion',
      tone: 'dim',
    });
    scrollToBottom();
    return;
  }
  const done = fluid.start({ origin });
  promptInput.placeholder = 'stir it · type to freeze';
  await done;
  if (!fluid.isRunning()) updatePromptLabel();
}

// Clickable tokens inside terminal output run through the exact same command pipeline.
outputEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button.tok[data-cmd]');
  if (!btn) return;
  e.stopPropagation();
  const cmd =
    btn.dataset.absCmd && btn.dataset.originCwd && btn.dataset.originCwd !== cwd
      ? btn.dataset.absCmd
      : btn.dataset.cmd;
  runCommand(cmd);
  if (!viewers.isOpen()) {
    promptInput.focus();
  }
});

// The banner melts from wherever it is clicked.
outputEl.addEventListener('click', (e) => {
  if (!bootDone || !e.target.closest('.ascii-banner')) return;
  if (window.getSelection()?.toString()) return;
  meltOrigin = { x: e.clientX, y: e.clientY };
  runCommand('melt');
  meltOrigin = null;
});

// Focus prompt input on background click only when user is not selecting text.
terminalEl.addEventListener('click', (e) => {
  if (viewers.isOpen()) return;
  if (e.target.closest('a, button, input')) return;
  const selection = window.getSelection();
  if (selection && selection.toString().length > 0) return;
  promptInput.focus();
});

promptForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const value = promptInput.value;
  promptInput.value = '';
  runCommand(value);
});

promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') {
    if (history.length === 0) return;
    e.preventDefault();
    if (historyIndex === -1) {
      historyDraft = promptInput.value;
      historyIndex = history.length - 1;
    } else if (historyIndex > 0) {
      historyIndex -= 1;
    }
    promptInput.value = history[historyIndex];
    return;
  }

  if (e.key === 'ArrowDown') {
    if (historyIndex === -1) return;
    e.preventDefault();
    if (historyIndex < history.length - 1) {
      historyIndex += 1;
      promptInput.value = history[historyIndex];
    } else {
      historyIndex = -1;
      promptInput.value = historyDraft;
    }
    return;
  }

  if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    const { completed, candidates } = autocomplete(promptInput.value, cwd);
    if (completed !== promptInput.value) {
      promptInput.value = completed;
    } else if (candidates.length > 1) {
      echoPrompt(promptInput.value);
      renderBlock({
        type: 'text',
        text: candidates.join('   '),
        tone: 'dim',
      });
      scrollToBottom();
    }
    return;
  }

  if (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    fluid.stop();
    outputEl.replaceChildren();
    return;
  }

  if (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'c') {
    const selection = window.getSelection();
    if (selection && selection.toString().length > 0) return;
    e.preventDefault();
    echoPrompt(`${promptInput.value}^C`);
    promptInput.value = '';
    historyIndex = -1;
    historyDraft = '';
    scrollToBottom();
  }
});

// Boot sequence with keypress/click skip via AbortController.
updatePromptLabel();

const bootController = new AbortController();
let bootDone = false;

const skipBoot = () => {
  if (!bootDone) {
    bootController.abort();
  }
};

document.addEventListener('keydown', skipBoot, { once: true });
// Any key skips the intro, but a click only splashes it: vanishing on a click looks like a bug.
const skipTyping = () => {
  if (!intro) skipBoot();
};
document.addEventListener('pointerdown', skipTyping, { once: true });

const reducedMotion =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function sleepAbortable(ms, signal) {
  if (reducedMotion || signal?.aborted) return Promise.resolve(false);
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

async function typeOut(node, text, msPerChar, signal) {
  if (reducedMotion || signal?.aborted) {
    node.textContent = text;
    return;
  }
  node.textContent = '';
  for (let i = 0; i < text.length; i += 1) {
    if (signal?.aborted) {
      node.textContent = text;
      return;
    }
    node.textContent += text[i];
    scrollToBottom();
    const ok = await sleepAbortable(msPerChar, signal);
    if (!ok) {
      node.textContent = text;
      return;
    }
  }
}

async function streamLines(node, text, msPerLine, signal) {
  if (reducedMotion || signal?.aborted) {
    node.textContent = text;
    return;
  }
  const lines = text.split('\n');
  node.textContent = '';
  for (let i = 0; i < lines.length; i += 1) {
    if (signal?.aborted) {
      node.textContent = text;
      return;
    }
    node.textContent += (i === 0 ? '' : '\n') + lines[i];
    scrollToBottom();
    if (i < lines.length - 1) {
      const ok = await sleepAbortable(msPerLine, signal);
      if (!ok) {
        node.textContent = text;
        return;
      }
    }
  }
}

// The intro plays on first visit and on reload; coming back from classic view stays quick.
function shouldPlayIntro() {
  if (reducedMotion) return false;
  try {
    const reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    if (!reloaded && sessionStorage.getItem('intro_played')) return false;
    sessionStorage.setItem('intro_played', '1');
  } catch {
    // Without storage it simply plays every time.
  }
  return true;
}

const intro = shouldPlayIntro();
if (intro) {
  // The page is laid out unseen behind the wall of characters; the hint waits for the drain.
  outputEl.classList.add('is-melted');
  promptForm.classList.add('is-melted');
  promptInput.placeholder = '';
}

runBoot(
  {
    onBootLine: async (line) => {
      const row = el('div', 'boot-line');
      outputEl.append(row);
      if (intro) {
        row.textContent = line;
        return;
      }
      await typeOut(row, line, 16, bootController.signal);
      scrollToBottom();
    },
    onBanner: async (ascii, bio) => {
      const wrap = el('div', 'banner-block');
      const asciiEl = el('pre', 'ascii-banner');
      const roleEl = el('div', 'bio-role');
      const taglineEl = el('p', 'bio-tagline');
      const linksRow = el('div', 'bio-links');
      for (const link of bio.links) {
        linksRow.append(makeExternalLink(link.url, link.label));
      }
      wrap.append(asciiEl, roleEl, taglineEl);
      outputEl.append(wrap);

      if (intro) {
        asciiEl.textContent = ascii;
        roleEl.textContent = bio.role;
        taglineEl.textContent = bio.tagline;
        wrap.append(linksRow);
        scrollToBottom();
        await Promise.race([document.fonts?.ready, sleepAbortable(800, bootController.signal)]);
        await drainWall({
          host: terminalEl,
          output: outputEl,
          prompt: promptForm,
          caret: promptInput,
          signal: bootController.signal,
        });
        updatePromptLabel();
      } else {
        await streamLines(asciiEl, ascii, 45, bootController.signal);
        await typeOut(roleEl, bio.role, 14, bootController.signal);
        await typeOut(taglineEl, bio.tagline, 9, bootController.signal);
        wrap.append(linksRow);
        scrollToBottom();
      }
      asciiEl.title = 'click to melt';
    },
    onDone: () => {
      bootDone = true;
      document.removeEventListener('keydown', skipBoot);
      document.removeEventListener('pointerdown', skipTyping);

      runCommand('ls', { skipHistory: true });
      scrollToBottom();
      promptInput.focus();
    },
  },
  {
    reducedMotion: reducedMotion || intro, // the intro paces itself
    width: window.innerWidth,
    signal: bootController.signal,
  },
);
