import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const recurrence = fileURLToPath(new URL('../scripts/recurrence.mjs', import.meta.url));
const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const pattern = 'quality-run-uses-old-candidate';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-recurrence-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const git = spawnSync('git', ['init', '--quiet'], {cwd, encoding: 'utf8'});
  assert.equal(git.status, 0, git.stderr);
  mkdirSync(join(cwd, '.overdrive', 'evidence'), {recursive: true});

  function command(...args) {
    const result = spawnSync(process.execPath, [recurrence, ...args], {cwd, encoding: 'utf8'});
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }

  function evidence(id, text) {
    const path = `.overdrive/evidence/${id}.txt`;
    writeFileSync(join(cwd, path), text);
    return path;
  }

  return {cwd, command, evidence, record: data => command('record', JSON.stringify(data))};
}

function observation(task, evidence) {
  return {pattern, occurrence: `${task}/quality-1`, task, stage: 'Quality', evidence,
    symptom: 'The hosted verifier ran against an earlier candidate.',
    impact: 'The current candidate needs a new verifier run.'};
}

test('independent checkpoint invocations alert for a second evidenced occurrence and remember the acknowledgment', t => {
  const f = fixture(t);
  const first = observation('T1', f.evidence('T1-quality', 'Run 21 tested candidate 19 instead of 20.'));
  const second = observation('T2', f.evidence('T2-quality', 'Run 57 tested candidate 55 instead of 56.'));

  assert.equal(f.command('inspect', pattern).pending, false);
  assert.equal(existsSync(join(f.cwd, '.overdrive', 'evidence', 'recurrence')), false);
  assert.equal(existsSync(join(f.cwd, '.overdrive', 'scratch')), false);
  const initial = f.record(first);
  assert.equal(initial.count, 1);
  assert.equal(initial.pending, false);
  assert.ok(existsSync(join(f.cwd, initial.observation)));
  assert.equal(f.record(first).count, 1);
  for (const classification of ['retry', 'expected-red', 'approved-scope-change']) {
    assert.equal(f.record({...second, classification}).count, 1);
  }
  const copied = f.evidence('copied', 'Run 21 tested candidate 19 instead of 20.');
  assert.equal(f.record({...second, evidence: copied}).count, 1);

  const repeated = f.record(second);
  assert.equal(repeated.count, 2);
  assert.equal(repeated.pending, true);
  assert.deepEqual(repeated.occurrences.map(item => [item.task, item.source.path]).sort(), [
    ['T1', first.evidence], ['T2', second.evidence],
  ]);
  assert.equal(f.command('inspect', pattern).pending, true, 'An alert stays pending until reported in the conversation');

  const acknowledged = f.command('acknowledge', pattern);
  assert.equal(acknowledged.pending, false);
  const saved = readFileSync(join(f.cwd, acknowledged.alert), 'utf8');
  assert.equal(JSON.parse(saved).count, 2);
  assert.equal(f.record(second).alert, acknowledged.alert);
  assert.equal(f.record(second).pending, false);

  const third = observation('T3', f.evidence('T3-quality', 'Run 85 tested candidate 82 instead of 84.'));
  const subsequent = f.record(third);
  assert.equal(subsequent.count, 3);
  assert.equal(subsequent.pending, false);
  assert.equal(readFileSync(join(f.cwd, acknowledged.alert), 'utf8'), saved);
});

test('a material change can be reported once after the initial alert', t => {
  const f = fixture(t);
  f.record(observation('T1', f.evidence('T1', 'Run 21 tested an older candidate.')));
  f.record(observation('T2', f.evidence('T2', 'Run 57 tested an older candidate.')));
  const initial = f.command('acknowledge', pattern);
  const change = 'T2/impact-increased';
  const third = {...observation('T2', f.evidence('T2-impact', 'Without a current run the release is blocked.')),
    occurrence: change, classification: 'material-change', change, impact: 'The release is now blocked.'};

  const renewed = f.record(third);
  assert.equal(renewed.pending, true);
  assert.equal(renewed.count, 2, 'A change to impact does not create another occurrence');
  assert.notEqual(renewed.alert, initial.alert);
  const acknowledged = f.command('acknowledge', pattern, change);
  assert.equal(acknowledged.pending, false);
  assert.equal(acknowledged.changeEvidence[0].source.path, third.evidence);
  assert.equal(f.record(third).alert, acknowledged.alert);
  assert.equal(f.record(third).pending, false);
});

test('missing, changed and scratch evidence do not count toward a pattern', t => {
  const f = fixture(t);
  const first = observation('T1', f.evidence('T1', 'Run 21 tested an older candidate.'));
  f.record(first);
  f.evidence('T1', 'The original evidence was overwritten.');
  const second = observation('T2', f.evidence('T2', 'Run 57 tested an older candidate.'));
  const report = f.record(second);
  assert.equal(report.count, 1);
  assert.equal(report.pending, false);
  assert.deepEqual(report.unavailableEvidence, [first.evidence]);

  mkdirSync(join(f.cwd, '.overdrive', 'scratch'), {recursive: true});
  writeFileSync(join(f.cwd, '.overdrive', 'scratch', 'transient.txt'), 'Transient note');
  for (const evidence of ['.overdrive/scratch/transient.txt', '.overdrive/evidence/missing.txt']) {
    const result = spawnSync(process.execPath,
      [recurrence, 'record', JSON.stringify(observation('T3', evidence))], {cwd: f.cwd, encoding: 'utf8'});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /durable evidence|ENOENT/);
  }
  assert.equal(f.record(second).count, 1);
});

test('a fresh checkpoint finds pending recurrence without a supplied pattern ID', t => {
  const f = fixture(t);
  const checkpoint = () => {
    const result = spawnSync(process.execPath, [workflow, 'checkpoint'], {cwd: f.cwd, encoding: 'utf8'});
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const first = f.evidence('first', 'The first hosted check was stale.');
  const second = f.evidence('second', 'A different hosted check was stale after a restart.');
  f.record(observation('T1', first));
  f.record(observation('T2', second));
  const {pendingRecurrence, pendingRecurrenceCount} = checkpoint();
  assert.equal(pendingRecurrenceCount, 1);
  assert.equal(pendingRecurrence[0].pattern, pattern);
  assert.equal(pendingRecurrence[0].count, 2);
  assert.deepEqual(pendingRecurrence[0].evidence.sort(), [first, second]);
  f.command('acknowledge', pattern);
  assert.equal(checkpoint().pendingRecurrenceCount, 0);

  const change = 'T2/release-blocked';
  f.record({...observation('T2', f.evidence('changed', 'Stale evidence blocks release.')),
    occurrence: change, change, classification: 'material-change'});
  assert.equal(checkpoint().pendingRecurrence[0].change, change);
  f.command('acknowledge', pattern, change);
  assert.equal(checkpoint().pendingRecurrenceCount, 0);
});
