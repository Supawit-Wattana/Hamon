import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/wizard-instructions.mjs', import.meta.url));
const begin = '<!-- hamon-overdrive:begin -->';
const end = '<!-- hamon-overdrive:end -->';

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-instructions-')));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const root = join(dir, 'project');
  const cwd = join(root, 'src');
  const file = join(root, 'AGENTS.md');
  mkdirSync(cwd, {recursive: true});
  execFileSync('git', ['init', '-q', '--template='], {cwd: root});
  function run(action, failure) {
    const result = spawnSync(process.execPath, [script, action], {cwd, encoding: 'utf8'});
    if (failure) {
      assert.notEqual(result.status, 0, result.stdout);
      assert.match(result.stderr, failure);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return {dir, root, cwd, file, run};
}

test('read-only inspection reports missing guidance and setup creates it at the worktree root', t => {
  const {root, cwd, file, run} = fixture(t);
  assert.equal(run('inspect').status, 'missing-file');
  assert.ok(!existsSync(file));
  assert.equal(run('apply').status, 'created');
  const original = readFileSync(file, 'utf8');
  assert.ok(original.startsWith(begin));
  assert.ok(original.endsWith(end + '\n'));
  assert.match(original, /Approve/);
  assert.match(original, /Quality/);
  assert.equal(run('inspect').status, 'present');
  assert.equal(run('apply').status, 'present');
  assert.equal(readFileSync(file, 'utf8'), original);
  assert.ok(!existsSync(join(cwd, 'AGENTS.md')));
  assert.ok(!existsSync(join(root, '.overdrive')));
});

test('setup appends once and keeps the original bytes, mode, and file identity', t => {
  const {file, run} = fixture(t);
  const original = Buffer.from('\ufeff# Existing project rules\r\n\r\n- Keep these rules exactly.');
  writeFileSync(file, original);
  chmodSync(file, 0o640);
  const before = statSync(file);
  assert.equal(run('inspect').status, 'missing-block');
  assert.deepEqual(readFileSync(file), original);
  assert.equal(run('apply').status, 'appended');
  const after = readFileSync(file);
  assert.deepEqual(after.subarray(0, original.length), original);
  assert.ok(after.subarray(original.length).toString().startsWith('\r\n\r\n' + begin + '\r\n'));
  assert.equal(statSync(file).mode, before.mode);
  assert.equal(statSync(file).ino, before.ino);
  assert.equal(run('apply').status, 'present');
  assert.deepEqual(readFileSync(file), after);
});

test('setup preserves edited or malformed managed blocks and refuses unsafe destinations', t => {
  const {dir, file, run} = fixture(t);
  run('apply');
  const managed = readFileSync(file, 'utf8');
  for (const original of ['# Rules\n\n' + begin + '\nUnfinished',
    [begin, 'Edited guidance', end, ''].join('\n'), managed.repeat(2), Buffer.from([0x00, 0xff])]) {
    writeFileSync(file, original);
    assert.equal(run('inspect').status, 'conflict');
    run('apply', /conflict/i);
    assert.deepEqual(readFileSync(file), Buffer.from(original));
  }
  rmSync(file);
  const external = join(dir, 'external.md');
  writeFileSync(external, 'Original content outside the worktree');
  for (const createLink of [symlinkSync, linkSync]) {
    createLink(external, file);
    assert.equal(run('inspect').status, 'conflict');
    run('apply', /conflict/i);
    assert.equal(readFileSync(external, 'utf8'), 'Original content outside the worktree');
    rmSync(file);
  }
});

test('an overlapping writer cannot race the append', t => {
  const {root, file, run} = fixture(t);
  const original = '# Project rules\n';
  writeFileSync(file, original);
  const lock = join(root, '.hamon-overdrive-instructions');
  mkdirSync(lock);
  assert.equal(run('inspect').status, 'missing-block');
  run('apply', /update is in progress/i);
  assert.equal(readFileSync(file, 'utf8'), original);
  rmSync(lock, {recursive: true});
  assert.equal(run('apply').status, 'appended');
  assert.ok(!existsSync(lock));
});
