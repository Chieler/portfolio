/**
 * Pure, DOM-free shell command engine, Tab autocomplete, and contextual hints.
 */

import {
  HOME,
  LINKS,
  PROJECTS,
  resolvePath,
  getNode,
  listDir,
  formatPromptPath,
} from './fs.js';

export const COMMANDS = Object.freeze([
  'ls',
  'cd',
  'cat',
  'pwd',
  'tree',
  'whoami',
  'help',
  'clear',
  'open',
  'bash',
]);

const PROJECTS_BY_ID = Object.fromEntries(PROJECTS.map(p => [p.id, p]));

const LAUNCH_LABELS = Object.freeze({
  'scene-difference': 'Launching Scene / Difference 3D spatial diff viewer...',
  tandem: 'Launching Tandem tmux swarm viewer...',
  motion: 'Launching Motion 3D street grid atlas...',
});

const HELP_REFERENCE = [
  '  ls [-la] [path]   list directory contents',
  '  cd [path]         change directory (defaults to ~)',
  '  cat <file>        print file contents',
  '  pwd               print current working directory',
  '  tree              show clickable directory tree from ~',
  '  whoami            print identity summary',
  '  open <target>     open a link (github, linkedin, email, resume) or project',
  '  ./launch.sh       run a project interactive viewer',
  '  clear             clear terminal output',
  '  help              show this command reference',
].join('\n');

function tokenize(rawInput) {
  const tokens = [];
  let current = '';
  let quote = null;
  let hasToken = false;

  for (let i = 0; i < rawInput.length; i += 1) {
    const ch = rawInput[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      hasToken = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
    } else {
      current += ch;
      hasToken = true;
    }
  }

  if (hasToken) {
    tokens.push(current);
  }
  return tokens;
}

function hintBlock(parts) {
  return { type: 'hint', parts };
}

function unknownHint() {
  return hintBlock([
    'type ',
    { cmd: 'help' },
    ' to see available commands, or ',
    { cmd: 'ls' },
    ' to list this directory',
  ]);
}

function cdHint(newCwd) {
  if (newCwd === HOME) {
    return hintBlock([
      'click a directory or try ',
      { cmd: 'cd scene-difference' },
      ' · ',
      { cmd: 'cat about.txt' },
      ' · ',
      { cmd: 'tree' },
      ' · ',
      { cmd: 'help' },
    ]);
  }
  if (newCwd.startsWith(`${HOME}/`) && Object.hasOwn(PROJECTS_BY_ID, newCwd.slice(HOME.length + 1))) {
    return hintBlock([
      'run ',
      { cmd: './launch.sh' },
      ' to open the interactive demo, ',
      { cmd: 'cat README.md' },
      ' for details, or ',
      { cmd: 'cd ..' },
      ' to go back',
    ]);
  }
  return hintBlock([
    'try ',
    { cmd: 'cd ~' },
    ' to return home or ',
    { cmd: 'ls' },
    ' to inspect this directory',
  ]);
}

function errorResult(cwd, text, withHint = false) {
  const blocks = [{ type: 'text', text, tone: 'error' }];
  if (withHint) {
    blocks.push(unknownHint());
  }
  return { cwd, blocks, intent: null };
}

function buildEntryCommand(cwd, absPath, node) {
  const prefix = cwd === '/' ? '/' : `${cwd}/`;
  const isUnderCwd = absPath.startsWith(prefix);
  const ref = isUnderCwd ? absPath.slice(prefix.length) : formatPromptPath(absPath);

  if (node.type === 'dir') {
    return `cd ${ref}`;
  }
  if (node.executable) {
    return isUnderCwd ? `./${ref}` : `bash ${ref}`;
  }
  return `cat ${ref}`;
}

function launchProject(cwd, projectId, state) {
  let text;
  if (projectId === 'papershade') {
    text = state?.papershade
      ? 'Disabling Papershade matte paper shader overlay...'
      : 'Enabling Papershade warm matte paper shader overlay...';
  } else {
    text = LAUNCH_LABELS[projectId] || `Launching ${projectId}...`;
  }

  return {
    cwd,
    blocks: [{ type: 'text', text, tone: 'success' }],
    intent: { type: 'launch', project: projectId },
  };
}

function runScriptPath(cwd, rawTarget, state) {
  const targetPath = resolvePath(cwd, rawTarget);
  const node = getNode(targetPath);

  if (!node) {
    return errorResult(cwd, `bash: ${rawTarget}: No such file or directory`, true);
  }
  if (node.type === 'dir') {
    return errorResult(cwd, `bash: ${rawTarget}: Is a directory`);
  }
  if (!node.executable || !node.project) {
    return errorResult(cwd, `bash: ${rawTarget}: Permission denied`);
  }
  return launchProject(cwd, node.project, state);
}

function isPathInvocation(cmd) {
  return (
    cmd.startsWith('./') ||
    cmd.startsWith('../') ||
    cmd.startsWith('/') ||
    cmd.startsWith('~/')
  );
}

function handleLs(args, cwd) {
  let detailed = false;
  let pathArg = null;

  for (const arg of args) {
    if (arg.startsWith('-') && arg.length > 1) {
      if (arg.includes('l') || arg.includes('a')) {
        detailed = arg.includes('l') || detailed;
      }
    } else if (pathArg === null) {
      pathArg = arg;
    }
  }

  const targetPath = pathArg ? resolvePath(cwd, pathArg) : cwd;
  const node = getNode(targetPath);

  if (!node) {
    return errorResult(cwd, `ls: ${pathArg}: No such file or directory`, true);
  }

  if (node.type === 'file') {
    const name = targetPath.split('/').pop() || targetPath;
    return {
      cwd,
      blocks: [
        {
          type: 'entries',
          cwd: targetPath,
          detailed,
          items: [
            {
              name,
              nodeType: 'file',
              executable: Boolean(node.executable),
              size: node.size ?? 0,
              command: buildEntryCommand(cwd, targetPath, node),
            },
          ],
        },
      ],
      intent: null,
    };
  }

  const entries = listDir(targetPath) || [];
  const basePrefix = targetPath === '/' ? '' : targetPath;
  const items = entries.map(({ name, node: child }) => {
    const absPath = `${basePrefix}/${name}`;
    return {
      name,
      nodeType: child.type,
      executable: Boolean(child.executable),
      size: child.type === 'dir' ? 4096 : child.size ?? 0,
      command: buildEntryCommand(cwd, absPath, child),
    };
  });

  return {
    cwd,
    blocks: [{ type: 'entries', cwd: targetPath, detailed, items }],
    intent: null,
  };
}

function handleCd(args, cwd) {
  const targetArg = args[0] ?? '~';
  const targetPath = resolvePath(cwd, targetArg);
  const node = getNode(targetPath);

  if (!node) {
    return errorResult(cwd, `cd: ${targetArg}: No such file or directory`, true);
  }
  if (node.type !== 'dir') {
    return errorResult(cwd, `cd: ${targetArg}: Not a directory`);
  }

  return {
    cwd: targetPath,
    blocks: [cdHint(targetPath)],
    intent: null,
  };
}

function handleCat(args, cwd) {
  const targetArg = args[0];
  if (!targetArg) {
    return errorResult(cwd, 'cat: missing file operand', true);
  }

  const targetPath = resolvePath(cwd, targetArg);
  const node = getNode(targetPath);

  if (!node) {
    return errorResult(cwd, `cat: ${targetArg}: No such file or directory`, true);
  }
  if (node.type === 'dir') {
    return errorResult(cwd, `cat: ${targetArg}: Is a directory`);
  }

  if (targetPath === `${HOME}/contact.txt`) {
    return {
      cwd,
      blocks: [{ type: 'links', items: Object.values(LINKS) }],
      intent: null,
    };
  }

  const blocks = [{ type: 'pre', text: node.content }];

  if (targetPath.startsWith(`${HOME}/`) && targetPath.endsWith('/README.md')) {
    const rel = targetPath.slice(HOME.length + 1);
    const projectId = rel.split('/')[0];
    if (Object.hasOwn(PROJECTS_BY_ID, projectId)) {
      if (cwd === `${HOME}/${projectId}`) {
        blocks.push(
          hintBlock([
            'run ',
            { cmd: './launch.sh' },
            ' to launch the interactive viewer, or ',
            { cmd: 'cd ..' },
            ' to view other projects',
          ]),
        );
      } else if (cwd === HOME) {
        blocks.push(
          hintBlock([
            'run ',
            { cmd: `./${projectId}/launch.sh` },
            ' to launch the interactive viewer, or ',
            { cmd: `cd ${projectId}` },
            ' to enter the directory',
          ]),
        );
      } else {
        blocks.push(
          hintBlock([
            'run ',
            { cmd: `~/${projectId}/launch.sh` },
            ' to launch the interactive viewer, or ',
            { cmd: `cd ~/${projectId}` },
            ' to enter the directory',
          ]),
        );
      }
    }
  }

  return { cwd, blocks, intent: null };
}

function handleTree(_args, cwd) {
  const lines = [
    {
      prefix: '',
      name: '~',
      nodeType: 'dir',
      executable: false,
      command: 'cd ~',
    },
  ];

  function walk(dirPath, indent) {
    const entries = listDir(dirPath) || [];
    entries.forEach(({ name, node }, idx) => {
      const isLast = idx === entries.length - 1;
      const branch = isLast ? '└── ' : '├── ';
      const absPath = `${dirPath}/${name}`;

      lines.push({
        prefix: `${indent}${branch}`,
        name,
        nodeType: node.type,
        executable: Boolean(node.executable),
        command: buildEntryCommand(cwd, absPath, node),
      });

      if (node.type === 'dir') {
        walk(absPath, `${indent}${isLast ? '    ' : '│   '}`);
      }
    });
  }

  walk(HOME, '');

  return {
    cwd,
    blocks: [{ type: 'tree', lines }],
    intent: null,
  };
}

function handleHelp(_args, cwd) {
  return {
    cwd,
    blocks: [
      { type: 'text', text: 'Available commands:', tone: 'accent' },
      { type: 'pre', text: HELP_REFERENCE },
      hintBlock([
        'try ',
        { cmd: 'ls -la' },
        ' · ',
        { cmd: 'tree' },
        ' · ',
        { cmd: 'cat about.txt' },
        ' · ',
        { cmd: 'open motion' },
      ]),
    ],
    intent: null,
  };
}

function handleOpen(args, cwd, state) {
  const rawTarget = args[0];
  if (!rawTarget) {
    return errorResult(cwd, 'open: missing target operand', true);
  }

  const normalized = rawTarget.replace(/\/+$/, '').toLowerCase();
  if (Object.hasOwn(LINKS, normalized)) {
    const link = LINKS[normalized];
    return {
      cwd,
      blocks: [{ type: 'text', text: `Opening ${link.display}...`, tone: 'accent' }],
      intent: { type: 'openUrl', url: link.url },
    };
  }

  if (Object.hasOwn(PROJECTS_BY_ID, normalized)) {
    return launchProject(cwd, normalized, state);
  }

  return errorResult(cwd, `open: ${rawTarget}: No such link or project`, true);
}

const HANDLERS = {
  ls: (args, cwd) => handleLs(args, cwd),
  cd: (args, cwd) => handleCd(args, cwd),
  cat: (args, cwd) => handleCat(args, cwd),
  pwd: (_args, cwd) => ({ cwd, blocks: [{ type: 'text', text: cwd }], intent: null }),
  whoami: (_args, cwd) => ({
    cwd,
    blocks: [{ type: 'text', text: 'chieler — Math + CS @ UW-Madison' }],
    intent: null,
  }),
  tree: (args, cwd) => handleTree(args, cwd),
  help: (args, cwd) => handleHelp(args, cwd),
  clear: (_args, cwd) => ({ cwd, blocks: [], intent: { type: 'clear' } }),
  open: (args, cwd, state) => handleOpen(args, cwd, state),
  bash: (args, cwd, state) => {
    if (!args[0]) {
      return errorResult(cwd, 'bash: missing script operand', true);
    }
    return runScriptPath(cwd, args[0], state);
  },
};

/**
 * Execute a shell command string against the current shell state.
 */
export function executeCommand(rawInput, state = {}) {
  const cwd = resolvePath(HOME, state?.cwd ?? HOME);
  const tokens = tokenize(rawInput ?? '');

  if (tokens.length === 0) {
    return { cwd, blocks: [], intent: null };
  }

  const [cmd, ...args] = tokens;

  if (isPathInvocation(cmd)) {
    return runScriptPath(cwd, cmd, state);
  }

  if (Object.hasOwn(HANDLERS, cmd)) {
    return HANDLERS[cmd](args, cwd, state);
  }

  return errorResult(cwd, `bash: ${cmd}: command not found`, true);
}

function longestCommonPrefix(items) {
  if (items.length === 0) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i += 1) {
    const item = items[i];
    let j = 0;
    while (j < prefix.length && j < item.length && prefix[j] === item[j]) {
      j += 1;
    }
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

function completeFromList(input, prefix, partial, pool, appendSpaceOnUnique = true) {
  const matches = pool.filter(item => item.startsWith(partial));
  if (matches.length === 0) {
    return { completed: input, candidates: [] };
  }
  if (matches.length === 1) {
    const match = matches[0];
    const suffix = appendSpaceOnUnique && !match.endsWith('/') ? ' ' : '';
    return { completed: `${prefix}${match}${suffix}`, candidates: matches };
  }
  const lcp = longestCommonPrefix(matches);
  return {
    completed: lcp.length > partial.length ? `${prefix}${lcp}` : input,
    candidates: matches,
  };
}

function completePath(input, prefix, token, cwd, { dirsOnly = false } = {}) {
  const lastSlash = token.lastIndexOf('/');
  const dirPart = lastSlash === -1 ? '' : token.slice(0, lastSlash + 1);
  const filePart = lastSlash === -1 ? token : token.slice(lastSlash + 1);
  const searchDir = dirPart === '' ? cwd : resolvePath(cwd, dirPart);
  const entries = listDir(searchDir);

  if (!entries) {
    return { completed: input, candidates: [] };
  }

  const pool = entries
    .filter(({ node }) => !dirsOnly || node.type === 'dir')
    .map(({ name, node }) => (node.type === 'dir' ? `${name}/` : name));

  return completeFromList(input, `${prefix}${dirPart}`, filePart, pool, true);
}

/**
 * Autocomplete command names (first token), `open` targets, or filesystem paths.
 */
export function autocomplete(rawInput, cwd = HOME) {
  const input = rawInput ?? '';
  const normCwd = resolvePath(HOME, cwd);

  if (!input || /^\s+$/.test(input)) {
    return { completed: input, candidates: [...COMMANDS] };
  }

  const leadingWsMatch = input.match(/^\s*/);
  const leadingWs = leadingWsMatch ? leadingWsMatch[0] : '';
  const trimmedStart = input.slice(leadingWs.length);
  const spaceAfterCmd = trimmedStart.search(/\s/);

  if (spaceAfterCmd === -1) {
    if (isPathInvocation(trimmedStart)) {
      return completePath(input, leadingWs, trimmedStart, normCwd);
    }
    return completeFromList(input, leadingWs, trimmedStart, COMMANDS, true);
  }

  const cmd = trimmedStart.slice(0, spaceAfterCmd);

  const lastWsMatch = input.match(/\s([^\s]*)$/);
  const partial = lastWsMatch ? lastWsMatch[1] : '';
  const prefix = input.slice(0, input.length - partial.length);

  if (cmd === 'open') {
    const openTargets = [...Object.keys(LINKS), ...PROJECTS.map(p => p.id)];
    return completeFromList(input, prefix, partial.toLowerCase(), openTargets, true);
  }

  return completePath(input, prefix, partial, normCwd, { dirsOnly: cmd === 'cd' });
}
