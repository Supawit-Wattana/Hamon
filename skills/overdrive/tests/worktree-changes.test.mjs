import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { git } from '../scripts/evidence.mjs';
import { worktreeFileDiff } from '../scripts/worktree-changes.mjs';

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-changes-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const run = (...args) => git(root, '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false',
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args);
  const write = (path, contents) => {
    const filename = join(root, path);
    mkdirSync(dirname(filename), {recursive: true});
    writeFileSync(filename, contents);
  };
  run('init', '-q', '--template=');
  return {root, run, write};
}

test('shows staged renames, deleted lines, and replacement files at the same path', async t => {
  const {root, run, write} = fixture(t);
  write('source name.js', 'export const original = true;\n');
  write('replace.txt', 'old text\n');
  run('add', '.');
  run('commit', '-qm', 'Baseline');
  run('mv', 'source name.js', 'renamed name.js');
  run('rm', '-q', 'replace.txt');
  write('replace.txt', 'replacement text\n');
  write('renamed name.js', 'export const original = false;\n');

  const rename = (await worktreeFileDiff(root, 'renamed name.js')).sections;
  assert.deepEqual(rename.map(item => item.kind), ['staged', 'unstaged']);
  assert.match(rename[0].patch, /rename from source name\.js\nrename to renamed name\.js/);
  assert.match(rename[1].patch, /-export const original = true;\n\+export const original = false;/);
  const replacement = (await worktreeFileDiff(root, 'replace.txt')).sections;
  assert.deepEqual(replacement.map(item => item.kind), ['staged', 'untracked']);
  assert.match(replacement[0].patch, /-old text/);
  assert.match(replacement[1].patch, /\+replacement text/);
});

test('limits content to the selected changed path and bounds untracked previews', async t => {
  const {root, run, write} = fixture(t);
  write('.gitignore', '*.local\n');
  write('tracked.txt', 'Unchanged\n');
  run('add', '.');
  run('commit', '-qm', 'Baseline');
  write('.overdrive/evidence/private.txt', 'Workspace evidence');
  write('secret.local', 'Ignored content');
  write('wild[card].txt', 'Literal selected file');
  write('binary.dat', Buffer.from([0, 255]));
  write('large.txt', 'A'.repeat(260 * 1024));
  write('many.txt', 'line\n'.repeat(510));
  symlinkSync(join(root, 'secret.local'), join(root, 'linked.txt'));
  for (const excluded of ['../secret.local', '.git/config', '.overdrive/evidence/private.txt', 'secret.local', 'tracked.txt']) {
    assert.equal(await worktreeFileDiff(root, excluded), null);
  }
  const section = async path => (await worktreeFileDiff(root, path)).sections[0];
  assert.match((await section('wild[card].txt')).patch, /\+Literal selected file/);
  assert.match((await section('linked.txt')).notice, /cannot be previewed/);
  assert.match((await section('binary.dat')).notice, /Binary/);
  assert.match((await section('large.txt')).notice, /too large/);
  const long = await section('many.txt');
  assert.equal(long.patch.split('\n').length, 500);
  assert.match(long.notice, /first 500 lines/);
});

test('uses a combined Git diff for a file with unresolved merge stages', async t => {
  const {root, run, write} = fixture(t);
  write('merge.txt', 'base\n');
  run('add', '.');
  run('commit', '-qm', 'Baseline');
  run('branch', 'right');
  write('merge.txt', 'left\n');
  run('commit', '-qam', 'Left');
  const left = run('rev-parse', 'HEAD').toString().trim();
  run('switch', '-q', 'right');
  write('merge.txt', 'right\n');
  run('commit', '-qam', 'Right');
  assert.throws(() => run('merge', '--no-edit', left));
  const {sections} = await worktreeFileDiff(root, 'merge.txt');
  assert.deepEqual(sections.map(item => item.kind), ['conflict']);
  assert.match(sections[0].patch, /@@@.*<<<<<<</s);
});
