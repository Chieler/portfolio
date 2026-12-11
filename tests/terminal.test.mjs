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
