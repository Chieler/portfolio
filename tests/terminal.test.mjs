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
} from '../assets/terminal/shell.js';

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

  it('changes directories with cd and emits contextual hints and errors', () => {
    const cdMotion = executeCommand('cd motion/', { cwd: HOME });
    assert.equal(cdMotion.cwd, `${HOME}/motion`);
    assert.equal(cdMotion.intent, null);
    const hint = cdMotion.blocks.find(b => b.type === 'hint');
    assert.ok(hint, 'expected hint block after cd motion/');
    assert.ok(hintText(hint).includes('./launch.sh'));
    assert.ok(hint.parts.some(p => typeof p === 'object' && p.cmd === './launch.sh'));

    const cdBack = executeCommand('cd ..', { cwd: cdMotion.cwd });
    assert.equal(cdBack.cwd, HOME);
    const homeHint = cdBack.blocks.find(b => b.type === 'hint');
    assert.ok(homeHint);
    assert.ok(hintText(homeHint).includes('cd scene-difference'));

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
    const readmeHint = readmeRes.blocks.find(b => b.type === 'hint');
    assert.ok(readmeHint && hintText(readmeHint).includes('./launch.sh'));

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
