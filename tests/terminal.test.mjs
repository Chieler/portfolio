import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME,
  FS_TREE,
  PROJECTS,
  LINKS,
  resolvePath,
  getNode,
  listDir,
  formatPromptPath,
} from '../assets/terminal/fs.js';
import {
  COMMANDS,
  executeCommand,
  autocomplete,
  getPromptHint,
} from '../assets/terminal/shell.js';
import {
  DESKTOP_BANNER,
  MOBILE_BANNER,
  BOOT_LINES,
  getBannerForWidth,
  getBioLines,
  runBoot,
} from '../assets/terminal/boot.js';
import { buildWall, drainPlan, flowToDrain } from '../assets/terminal/drain.js';
import { CONTOUR, createSim, splat } from '../assets/terminal/fluid.js';

describe('fs.js', () => {
  it('resolves ~, ., .., relative, trailing slashes, and clamps at /', () => {
    assert.equal(resolvePath(HOME, ''), HOME);
    assert.equal(resolvePath(HOME), HOME);
    assert.equal(resolvePath(HOME, '~'), HOME);
    assert.equal(resolvePath(HOME, '~/'), HOME);
    assert.equal(resolvePath(HOME, '~/motion/'), '/home/chieler/motion');
    assert.equal(resolvePath('/home/chieler/motion', '..'), HOME);
    assert.equal(resolvePath('/home/chieler/motion', '../tandem'), '/home/chieler/tandem');
    assert.equal(resolvePath('/home/chieler/motion', './README.md'), '/home/chieler/motion/README.md');
    assert.equal(resolvePath(HOME, '../../../..'), '/');
    assert.equal(resolvePath('/', '..'), '/');
    assert.equal(resolvePath(HOME, '//home//chieler//motion//'), '/home/chieler/motion');
  });

  it('exposes expected home files and 4 project directories with README.md and executable launch.sh', () => {
    assert.equal(FS_TREE.type, 'dir');
    assert.deepEqual(listDir('/').map(e => e.name), ['home']);
    assert.deepEqual(listDir('/home').map(e => e.name), ['chieler']);

    const entries = listDir(HOME).map(e => e.name);
    for (const expected of ['about.txt', 'contact.txt', 'scene-difference', 'tandem', 'motion', 'papershade']) {
      assert.ok(entries.includes(expected), `missing ${expected}`);
    }

    const about = getNode(`${HOME}/about.txt`);
    const contact = getNode(`${HOME}/contact.txt`);
    assert.equal(about?.type, 'file');
    assert.equal(contact?.type, 'file');
    assert.ok(about.content.includes('Junior · Math, CS · UW-Madison'));
    assert.ok(about.content.includes('Data Structures & Algorithms'));
    assert.ok(contact.content.includes('https://github.com/Chieler'));
    assert.ok(contact.content.includes('chielerli@gmail.com'));

    for (const id of ['scene-difference', 'tandem', 'motion', 'papershade']) {
      const dir = getNode(`${HOME}/${id}`);
      const readme = getNode(`${HOME}/${id}/README.md`);
      const script = getNode(`${HOME}/${id}/launch.sh`);
      assert.equal(dir?.type, 'dir');
      assert.equal(readme?.type, 'file');
      assert.equal(Boolean(readme?.executable), false);
      assert.ok(readme.size > 0);
      assert.equal(script?.type, 'file');
      assert.equal(script?.executable, true);
      assert.equal(script?.project, id);
      assert.ok(script.content.startsWith('#!/usr/bin/env bash\n'));
    }

    assert.equal(PROJECTS.length, 4);
    for (const project of PROJECTS) {
      assert.ok(project.id && project.name && project.tagline && project.summary && project.stack);
      assert.ok(Array.isArray(project.links) && project.links.length >= 1);
    }

    assert.ok(LINKS.github.url.includes('github.com/Chieler'));
    assert.ok(LINKS.linkedin.url.includes('linkedin.com/in/chieler-li0210'));
    assert.equal(LINKS.email.url, 'mailto:chielerli@gmail.com');
    assert.ok(LINKS.resume.url.includes('drive.google.com'));
  });

  it('formats prompt paths and returns null for missing or non-dir nodes', () => {
    assert.equal(formatPromptPath(HOME), '~');
    assert.equal(formatPromptPath(`${HOME}/motion`), '~/motion');
    assert.equal(formatPromptPath('/'), '/');
    assert.equal(formatPromptPath('/home'), '/home');
    assert.equal(formatPromptPath('/home/chieler-other'), '/home/chieler-other');
    assert.equal(getNode(`${HOME}/does-not-exist`), null);
    assert.equal(getNode(`${HOME}/about.txt/extra`), null);
    assert.equal(listDir(`${HOME}/about.txt`), null);
    assert.equal(listDir(`${HOME}/does-not-exist`), null);
  });
});

describe('shell.js', () => {
  function hintText(block) {
    return block.parts.map(p => (typeof p === 'string' ? p : p.label ?? p.cmd)).join('');
  }

  it('handles empty and whitespace-only input as a no-op', () => {
    assert.deepEqual(executeCommand('', { cwd: HOME }), {
      cwd: HOME,
      blocks: [],
      intent: null,
    });
    assert.deepEqual(executeCommand('   \t  ', { cwd: `${HOME}/motion` }), {
      cwd: `${HOME}/motion`,
      blocks: [],
      intent: null,
    });
  });

  it('lists directory entries for ls and ls -la with clickable commands', () => {
    const res = executeCommand('ls', { cwd: HOME });
    assert.equal(res.cwd, HOME);
    assert.equal(res.intent, null);
    assert.equal(res.blocks.length, 1);
    const block = res.blocks[0];
    assert.equal(block.type, 'entries');
    assert.equal(block.cwd, HOME);
    assert.equal(block.detailed, false);

    const byName = Object.fromEntries(block.items.map(item => [item.name, item]));
    assert.equal(byName['scene-difference'].nodeType, 'dir');
    assert.equal(byName['scene-difference'].executable, false);
    assert.equal(byName['scene-difference'].command, 'cd scene-difference');
    assert.equal(byName['about.txt'].nodeType, 'file');
    assert.equal(byName['about.txt'].executable, false);
    assert.ok(byName['about.txt'].size > 0);
    assert.equal(byName['about.txt'].command, 'cat about.txt');

    const detailedRes = executeCommand('ls -la motion', { cwd: HOME });
    assert.equal(detailedRes.blocks[0].type, 'entries');
    assert.equal(detailedRes.blocks[0].detailed, true);
    assert.equal(detailedRes.blocks[0].cwd, `${HOME}/motion`);
    const motionItems = Object.fromEntries(detailedRes.blocks[0].items.map(i => [i.name, i]));
    assert.equal(motionItems['launch.sh'].executable, true);
    assert.equal(motionItems['launch.sh'].command, './motion/launch.sh');
    assert.equal(motionItems['README.md'].command, 'cat motion/README.md');

    const inMotion = executeCommand('ls -la', { cwd: `${HOME}/motion` });
    const inMotionItems = Object.fromEntries(inMotion.blocks[0].items.map(i => [i.name, i]));
    assert.equal(inMotionItems['launch.sh'].command, './launch.sh');
    assert.equal(inMotionItems['README.md'].command, 'cat README.md');
  });

  it('changes directories with cd, lists contents, and provides calm prompt hints', () => {
    const cdMotion = executeCommand('cd motion/', { cwd: HOME });
    assert.equal(cdMotion.cwd, `${HOME}/motion`);
    assert.equal(cdMotion.intent, null);
    assert.equal(cdMotion.blocks[0].type, 'entries');
    const motionEntryNames = cdMotion.blocks[0].items.map(i => i.name);
    assert.ok(motionEntryNames.includes('..'));
    assert.ok(motionEntryNames.includes('README.md'));
    assert.ok(motionEntryNames.includes('launch.sh'));
    assert.equal(cdMotion.blocks.some(b => b.type === 'hint'), false);
    assert.ok(getPromptHint(cdMotion.cwd).includes('./launch.sh'));

    const cdBack = executeCommand('cd ..', { cwd: cdMotion.cwd });
    assert.equal(cdBack.cwd, HOME);
    assert.equal(cdBack.blocks[0].type, 'entries');
    assert.equal(cdBack.blocks.some(b => b.type === 'hint'), false);
    assert.ok(getPromptHint(cdBack.cwd).includes('hint:'));

    const cdNoArgs = executeCommand('cd', { cwd: `${HOME}/tandem` });
    assert.equal(cdNoArgs.cwd, HOME);

    const cdFile = executeCommand('cd about.txt', { cwd: HOME });
    assert.equal(cdFile.cwd, HOME);
    assert.equal(cdFile.blocks[0].tone, 'error');
    assert.ok(cdFile.blocks[0].text.includes('Not a directory'));

    const cdMissing = executeCommand('cd nope', { cwd: HOME });
    assert.equal(cdMissing.cwd, HOME);
    assert.equal(cdMissing.blocks[0].tone, 'error');
    assert.ok(cdMissing.blocks[0].text.includes('No such file or directory'));
    assert.ok(cdMissing.blocks.some(b => b.type === 'hint'));
  });

  it('reads files with cat and handles directory/missing errors', () => {
    const aboutRes = executeCommand('cat about.txt', { cwd: HOME });
    assert.equal(aboutRes.intent, null);
    assert.equal(aboutRes.blocks[0].type, 'pre');
    assert.ok(aboutRes.blocks[0].text.includes('UW-Madison'));

    const contactRes = executeCommand('cat contact.txt', { cwd: HOME });
    assert.equal(contactRes.blocks[0].type, 'links');
    assert.equal(contactRes.blocks[0].items.length, 4);

    const readmeRes = executeCommand('cat README.md', { cwd: `${HOME}/motion` });
    assert.equal(readmeRes.blocks[0].type, 'pre');
    assert.ok(readmeRes.blocks[0].text.includes('Street Grid Routing'));
    assert.equal(readmeRes.blocks.some(b => b.type === 'hint'), false);

    const scriptRes = executeCommand('cat launch.sh', { cwd: `${HOME}/motion` });
    assert.equal(scriptRes.blocks[0].type, 'pre');
    assert.ok(scriptRes.blocks[0].text.startsWith('#!/usr/bin/env bash'));

    const dirRes = executeCommand('cat motion', { cwd: HOME });
    assert.equal(dirRes.blocks[0].tone, 'error');
    assert.ok(dirRes.blocks[0].text.includes('Is a directory'));
  });

  it('launches projects via ./launch.sh, bash launch.sh, and relative paths, and rejects non-executables', () => {
    const launchMotion = executeCommand('./launch.sh', { cwd: `${HOME}/motion` });
    assert.deepEqual(launchMotion.intent, { type: 'launch', project: 'motion' });
    assert.ok(launchMotion.blocks.length >= 1);

    const launchTandem = executeCommand('bash launch.sh', { cwd: `${HOME}/tandem` });
    assert.deepEqual(launchTandem.intent, { type: 'launch', project: 'tandem' });

    const launchScene = executeCommand('./scene-difference/launch.sh', { cwd: HOME });
    assert.deepEqual(launchScene.intent, { type: 'launch', project: 'scene-difference' });

    const launchShadeOn = executeCommand('./papershade/launch.sh', { cwd: HOME, papershade: false });
    assert.deepEqual(launchShadeOn.intent, { type: 'launch', project: 'papershade' });
    assert.ok(launchShadeOn.blocks[0].text.toLowerCase().includes('enabling'));

    const launchShadeOff = executeCommand('./launch.sh', { cwd: `${HOME}/papershade`, papershade: true });
    assert.deepEqual(launchShadeOff.intent, { type: 'launch', project: 'papershade' });
    assert.ok(launchShadeOff.blocks[0].text.toLowerCase().includes('disabling'));

    const execReadme = executeCommand('./README.md', { cwd: `${HOME}/motion` });
    assert.equal(execReadme.intent, null);
    assert.equal(execReadme.blocks[0].tone, 'error');
    assert.ok(execReadme.blocks[0].text.includes('Permission denied'));

    const bashReadme = executeCommand('bash README.md', { cwd: `${HOME}/motion` });
    assert.equal(bashReadme.intent, null);
    assert.equal(bashReadme.blocks[0].tone, 'error');
    assert.ok(bashReadme.blocks[0].text.includes('Permission denied'));
  });

  it('supports pwd, whoami, tree, help, clear, open, and unknown command errors', () => {
    assert.equal(executeCommand('pwd', { cwd: `${HOME}/tandem` }).blocks[0].text, `${HOME}/tandem`);

    const who = executeCommand('whoami', { cwd: HOME });
    assert.equal(who.blocks[0].text, 'chieler — Math + CS @ UW-Madison');

    const treeRes = executeCommand('tree', { cwd: HOME });
    assert.equal(treeRes.blocks[0].type, 'tree');
    const treeNames = treeRes.blocks[0].lines.map(l => l.name);
    assert.ok(treeNames.includes('about.txt'));
    assert.ok(treeNames.includes('scene-difference'));
    assert.ok(treeNames.includes('launch.sh'));
    const launchLine = treeRes.blocks[0].lines.find(l => l.name === 'launch.sh');
    assert.equal(launchLine.executable, true);
    assert.ok(launchLine.command.includes('launch.sh'));

    const helpRes = executeCommand('help', { cwd: HOME });
    assert.ok(helpRes.blocks.length >= 2);
    assert.ok(helpRes.blocks.some(b => b.type === 'hint'));

    const clearRes = executeCommand('clear', { cwd: `${HOME}/motion` });
    assert.equal(clearRes.cwd, `${HOME}/motion`);
    assert.deepEqual(clearRes.blocks, []);
    assert.deepEqual(clearRes.intent, { type: 'clear' });

    const openGithub = executeCommand('open github', { cwd: HOME });
    assert.deepEqual(openGithub.intent, { type: 'openUrl', url: LINKS.github.url });

    const openMotion = executeCommand('open motion', { cwd: HOME });
    assert.deepEqual(openMotion.intent, { type: 'launch', project: 'motion' });

    const unknown = executeCommand('foobar', { cwd: HOME });
    assert.equal(unknown.intent, null);
    assert.equal(unknown.blocks[0].tone, 'error');
    assert.equal(unknown.blocks[0].text, 'bash: foobar: command not found');
    assert.ok(unknown.blocks.some(b => b.type === 'hint'));
  });

  it('autocompletes commands, targets, and relative paths', () => {
    assert.ok(COMMANDS.includes('ls') && COMMANDS.includes('open'));

    assert.deepEqual(autocomplete('cd sc', HOME), {
      completed: 'cd scene-difference/',
      candidates: ['scene-difference/'],
    });

    assert.deepEqual(autocomplete('wh', HOME), {
      completed: 'whoami ',
      candidates: ['whoami'],
    });

    const lsAll = autocomplete('ls ', HOME);
    assert.equal(lsAll.completed, 'ls ');
    assert.ok(lsAll.candidates.includes('about.txt'));
    assert.ok(lsAll.candidates.includes('scene-difference/'));
    assert.ok(lsAll.candidates.includes('motion/'));

    const openGi = autocomplete('open gi', HOME);
    assert.equal(openGi.completed, 'open github ');
    assert.deepEqual(openGi.candidates, ['github']);

    const relScript = autocomplete('./mo', HOME);
    assert.equal(relScript.completed, './motion/');
    assert.deepEqual(relScript.candidates, ['motion/']);

    assert.deepEqual(autocomplete('  cd sc', HOME), {
      completed: '  cd scene-difference/',
      candidates: ['scene-difference/'],
    });
    assert.deepEqual(autocomplete('  wh', HOME), {
      completed: '  whoami ',
      candidates: ['whoami'],
    });
  });
});

describe('boot.js', () => {
  it('defines crisp responsive banners within desktop (<= 64) and mobile (<= 34) line widths', () => {
    assert.equal(typeof DESKTOP_BANNER, 'string');
    assert.equal(typeof MOBILE_BANNER, 'string');

    const desktopLines = DESKTOP_BANNER.split('\n');
    const mobileLines = MOBILE_BANNER.split('\n');
    assert.ok(desktopLines.length >= 3, 'DESKTOP_BANNER should be multi-line');
    assert.ok(mobileLines.length >= 2, 'MOBILE_BANNER should be multi-line');

    for (const line of desktopLines) {
      assert.ok(line.length <= 64, `DESKTOP_BANNER line exceeds 64 chars (${line.length}): ${line}`);
    }
    for (const line of mobileLines) {
      assert.ok(line.length <= 34, `MOBILE_BANNER line exceeds 34 chars (${line.length}): ${line}`);
    }

    assert.equal(getBannerForWidth(1200), DESKTOP_BANNER);
    assert.equal(getBannerForWidth(640), DESKTOP_BANNER);
    assert.equal(getBannerForWidth(639), MOBILE_BANNER);
    assert.equal(getBannerForWidth(390), MOBILE_BANNER);
  });

  it('exports concise boot lines and bio copy matching fs.js', () => {
    assert.ok(Array.isArray(BOOT_LINES));
    assert.ok(BOOT_LINES.length >= 1 && BOOT_LINES.length <= 3);
    for (const line of BOOT_LINES) {
      assert.equal(typeof line, 'string');
      assert.ok(line.trim().length > 0);
    }

    const bio = getBioLines();
    assert.equal(bio.role, 'Junior · Math, CS · UW-Madison');
    assert.equal(
      bio.tagline,
      'I like building tools that touch the physical world — rooms, terminal panes, street grids, and displays.',
    );
    assert.deepEqual(bio.links, [
      LINKS.github,
      LINKS.linkedin,
      LINKS.email,
      LINKS.resume,
    ]);
  });

  it('runBoot completes immediately with reducedMotion: true and invokes callbacks once', async () => {
    const bootLines = [];
    const banners = [];
    let doneCount = 0;

    const start = Date.now();
    await runBoot(
      {
        onBootLine: line => bootLines.push(line),
        onBanner: (ascii, bio) => banners.push({ ascii, bio }),
        onDone: () => {
          doneCount += 1;
        },
      },
      { reducedMotion: true, width: 1200 },
    );
    const elapsed = Date.now() - start;

    assert.ok(elapsed < 100, `expected immediate completion, took ${elapsed}ms`);
    assert.deepEqual(bootLines, [...BOOT_LINES]);
    assert.equal(banners.length, 1);
    assert.equal(banners[0].ascii, DESKTOP_BANNER);
    assert.deepEqual(banners[0].bio, getBioLines());
    assert.equal(doneCount, 1);

    const mobileBanners = [];
    let mobileDone = 0;
    await runBoot(
      {
        onBootLine: () => {},
        onBanner: ascii => mobileBanners.push(ascii),
        onDone: () => {
          mobileDone += 1;
        },
      },
      { reducedMotion: true, width: 390 },
    );
    assert.deepEqual(mobileBanners, [MOBILE_BANNER]);
    assert.equal(mobileDone, 1);
  });

  it('runBoot aborts cleanly via AbortController without hanging and still calls onBanner and onDone', async () => {
    const controller = new AbortController();
    const bootLines = [];
    const banners = [];
    let doneCount = 0;

    const timer = setTimeout(() => controller.abort(), 15);
    const start = Date.now();
    await runBoot(
      {
        onBootLine: line => bootLines.push(line),
        onBanner: (ascii, bio) => banners.push({ ascii, bio }),
        onDone: () => {
          doneCount += 1;
        },
      },
      { width: 1200, signal: controller.signal },
    );
    clearTimeout(timer);
    const elapsed = Date.now() - start;

    assert.ok(elapsed < 120, `expected early abort, took ${elapsed}ms`);
    assert.ok(bootLines.length >= 1 && bootLines.length < BOOT_LINES.length);
    assert.equal(banners.length, 1);
    assert.equal(banners[0].ascii, DESKTOP_BANNER);
    assert.equal(doneCount, 1);

    // Pre-aborted signal also completes cleanly without hanging
    const preAborted = new AbortController();
    preAborted.abort();
    const preLines = [];
    const preBanners = [];
    let preDone = 0;
    await runBoot(
      {
        onBootLine: line => preLines.push(line),
        onBanner: ascii => preBanners.push(ascii),
        onDone: () => {
          preDone += 1;
        },
      },
      { width: 390, signal: preAborted.signal },
    );
    assert.deepEqual(preLines, []);
    assert.deepEqual(preBanners, [MOBILE_BANNER]);
    assert.equal(preDone, 1);
  });

  it('runBoot streams all boot lines sequentially when not aborted or reduced-motion', async () => {
    const bootLines = [];
    const banners = [];
    let doneCount = 0;

    await runBoot(
      {
        onBootLine: line => bootLines.push(line),
        onBanner: ascii => banners.push(ascii),
        onDone: () => {
          doneCount += 1;
        },
      },
      { width: 1200 },
    );

    assert.deepEqual(bootLines, [...BOOT_LINES]);
    assert.deepEqual(banners, [DESKTOP_BANNER]);
    assert.equal(doneCount, 1);
  });
});

describe('fluid.js', () => {
  it('melt is a command, completes, and asks the page to melt', () => {
    const res = executeCommand('melt', { cwd: `${HOME}/motion` });
    assert.equal(res.cwd, `${HOME}/motion`);
    assert.deepEqual(res.intent, { type: 'melt' });
    assert.ok(res.blocks[0].text.includes('Endoh'));
    assert.equal(autocomplete('me', HOME).completed, 'melt ');
  });

  it('reboot is a command, completes, and asks the page to reload', () => {
    assert.deepEqual(executeCommand('reboot', { cwd: HOME }).intent, { type: 'reboot' });
    assert.equal(autocomplete('reb', HOME).completed, 'reboot ');
  });

  it('draws contour characters that match the filled corners', () => {
    const mask = new Uint8Array(9);
    // One particle on the corner shared by the four top-left cells of a 3x3 grid.
    splat(mask, 3, 3, 10, 10, 10, 10);
    const rows = [0, 1, 2].map((r) => [...mask.slice(r * 3, r * 3 + 3)].map((m) => CONTOUR[m]).join(''));
    assert.deepEqual(rows, ['., ', "'` ", '   ']);
    assert.equal(CONTOUR.length, 16);
    // Particles off the grid are ignored.
    splat(mask, 3, 3, 10, 10, -500, 500);
  });

  it('a dropped block spreads into a level pool, stays in the tank and keeps its volume', () => {
    const W = 400;
    const H = 300;
    const n = 600;
    const sim = createSim(n, W, H);
    for (let i = 0; i < n; i += 1) {
      sim.x[i] = 5 + (i % 15) * 8.4;
      sim.y[i] = 290 - Math.floor(i / 15) * 7;
      sim.active[i] = 1;
    }
    for (let s = 0; s < 900; s += 1) sim.step();
    let left = 0;
    let speed = 0;
    for (let i = 0; i < n; i += 1) {
      assert.ok(sim.x[i] >= 0 && sim.x[i] <= W && sim.y[i] <= H, 'particle escaped');
      if (sim.x[i] < W / 2) left += 1;
      speed += Math.hypot(sim.vx[i], sim.vy[i]) / n;
    }
    const heights = [...sim.y].sort((a, b) => a - b);
    const depth = H - heights[Math.floor(n * 0.03)];
    assert.ok(Math.abs(left / n - 0.5) < 0.1, `uneven pool: ${left}/${n}`);
    assert.ok(speed < 1, `never calms down: ${speed}`);
    assert.ok(depth > 55 && depth < 170, `bad depth ${depth}`);
  });

  it('leaves inactive particles alone', () => {
    const sim = createSim(2, 100, 100);
    sim.x.fill(50);
    sim.y.fill(20);
    sim.active[0] = 1;
    for (let s = 0; s < 10; s += 1) sim.step();
    assert.ok(sim.y[0] > 25);
    assert.equal(sim.y[1], 20);
  });

  it('drains the pool to a film before the film pulls in to the cursor', () => {
    let last = { level: 1, extent: 1 };
    for (let ms = 0; ms <= 4000; ms += 50) {
      const now = drainPlan(ms);
      assert.ok(now.level <= last.level && now.extent <= last.extent, 'water came back');
      assert.ok(now.extent === 1 || now.level === 0, 'retreats while still deep');
      last = now;
    }
    assert.deepEqual(last, { level: 0, extent: 0 });
  });

  it('draining water keeps a level surface instead of heaping up around the drain', () => {
    const W = 600;
    const H = 300;
    const n = 1500;
    const sim = createSim(n, W, H, { softness: 2 });
    for (let i = 0; i < n; i += 1) {
      sim.x[i] = 4 + (i % 75) * 8;
      sim.y[i] = H - 4 - Math.floor(i / 75) * 8;
      sim.active[i] = 1;
    }
    // The floor is closed, so only the shape of the pool is under test.
    for (let s = 0; s < 400; s += 1) {
      for (let i = 0; i < n; i += 1) flowToDrain(sim, i, 100, H + 24, 30, 1);
      sim.step();
    }
    const surface = (from, to) =>
      H - Math.min(...[...sim.y].filter((_, i) => sim.x[i] >= from && sim.x[i] < to));
    const [nearSide, farSide] = [surface(150, 250), surface(450, 550)];
    assert.ok(farSide > nearSide * 0.4, `heaped up: ${nearSide} vs ${farSide}`);
  });

  it('packs source text into a full wall', () => {
    const wall = buildWall('let a;\n\n  // — b', 5, 3);
    assert.deepEqual(wall, ['let a', '; // ', 'b let']);
  });
});
