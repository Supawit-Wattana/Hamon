import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { proof } from '../scripts/evidence.mjs';

const script = fileURLToPath(new URL('../scripts/learnings.mjs', import.meta.url));
const filename = '.hamon/learnings.md';
const evidence = '.hamon/evidence/CSV/boundaries.txt';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-learnings-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  execFileSync('git', ['init', '-q', '--template='], {cwd});
  function write(path, value) {
    const target = join(cwd, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, value);
  }
  function run(args, input, expectedError) {
    const result = spawnSync(process.execPath, [script, ...args], {cwd, encoding: 'utf8',
      input: input === undefined ? undefined : JSON.stringify(input)});
    if (expectedError) {
      assert.notEqual(result.status, 0, result.stdout);
      assert.match(result.stderr, expectedError);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  write(evidence, 'UTC boundary tests passed.');
  const lesson = {scope: 'csv-export', when: 'Reviewing inclusive UTC ranges.', action: 'Check both boundary dates.',
    task: 'REPORT-CSV-A3AAACA5B556', evidence: proof(cwd, evidence)};
  return {cwd, run, write, lesson};
}

test('preview is read-only and saving preserves existing notes and reuses a matching lesson', t => {
  const {cwd, run, write, lesson} = fixture(t);
  const path = join(cwd, filename);
  const preview = run(['preview', '-'], lesson);
  assert.equal(preview.status, 'proposed');
  assert.ok(!existsSync(path));
  const original = '# Project notes\r\n\r\nA maintainer note.\r\n';
  write(filename, original);
  const saved = run(['save', '-'], lesson);
  assert.equal(saved.status, 'saved');
  assert.equal(saved.id, preview.id);
  const after = readFileSync(path, 'utf8');
  assert.ok(after.startsWith(original));
  assert.ok(after.includes('Check both boundary dates.'));
  assert.ok(after.includes('evidence/CSV/boundaries.txt'));
  assert.equal(run(['save', '-'], lesson).status, 'reused');
  assert.equal(readFileSync(path, 'utf8'), after);
});

test('lookup returns only matching verified lessons and counts stale evidence', t => {
  const {run, write, lesson} = fixture(t);
  run(['save', '-'], lesson);
  run(['save', '-'], {...lesson, scope: 'report-api', action: 'Review API routing.'});
  const report = run(['find', 'csv-export']);
  assert.equal(report.total, 1);
  assert.equal(report.entries[0].action, 'Check both boundary dates.');
  assert.doesNotMatch(JSON.stringify(report), /Review API routing/);
  for (let i = 1; i <= 3; i++) run(['save', '-'], {...lesson, action: 'Verified export scenario ' + i});
  const limited = run(['find', 'csv-export']);
  assert.equal(limited.total, 4);
  assert.equal(limited.entries.length, 3);
  assert.equal(limited.entries[0].action, 'Verified export scenario 3');
  write(evidence, 'A different verifier result.');
  const stale = run(['find', 'csv-export']);
  assert.deepEqual(stale.entries, []);
  assert.equal(stale.stale, 4);
  run(['save', '-'], lesson, /stale source/i);
});

test('preview and save refresh a stale lesson with new verified evidence under the same ID', t => {
  const {cwd, run, write, lesson} = fixture(t);
  const original = run(['save', '-'], lesson);
  write(evidence, 'Fresh evidence confirms both CSV boundaries.');
  const refreshed = {...lesson, evidence: proof(cwd, evidence)};
  assert.deepEqual(run(['preview', '-'], refreshed), {status: 'refresh', path: filename, id: original.id,
    entry: {...original.entry, evidence: refreshed.evidence}});
  assert.equal(run(['save', '-'], refreshed).status, 'refreshed');
  assert.deepEqual(run(['find', 'csv-export']).entries, [{...original.entry, evidence: refreshed.evidence}]);
});

test('an overlapping save preserves the stored notes', t => {
  const {cwd, run, write, lesson} = fixture(t);
  const original = '# Workspace learnings\n';
  write(filename, original);
  const lock = join(cwd, '.hamon/runtime/locks/.learnings-lock');
  mkdirSync(lock, {recursive: true});
  run(['save', '-'], lesson, /being updated/i);
  assert.equal(readFileSync(join(cwd, filename), 'utf8'), original);
  rmSync(lock, {recursive: true});
  assert.equal(run(['save', '-'], lesson).status, 'saved');
  assert.ok(!existsSync(lock));
});

test('save refuses linked destinations and ephemeral evidence', t => {
  const {cwd, run, write, lesson} = fixture(t);
  write('other.md', 'Existing file');
  symlinkSync(join(cwd, 'other.md'), join(cwd, filename));
  run(['save', '-'], lesson, /direct|regular/i);
  assert.equal(readFileSync(join(cwd, 'other.md'), 'utf8'), 'Existing file');
  rmSync(join(cwd, filename));
  const scratch = '.hamon/scratch/note.txt';
  write(scratch, 'Temporary evidence.');
  run(['save', '-'], {...lesson, evidence: proof(cwd, scratch)}, /durable evidence/i);
  assert.ok(!existsSync(join(cwd, filename)));
});
