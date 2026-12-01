import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import * as delivery from '../scripts/delivery-evidence.mjs';
import { sha256 } from '../scripts/evidence.mjs';
import { currentTaskCheckpoint } from '../scripts/task-checkpoint.mjs';

const workflow = '.overdrive/evidence/workflow/T1.json';
const candidate = 'a'.repeat(64);
const planSha256 = 'b'.repeat(64);
const termsSha256 = 'c'.repeat(64);
const record = {task: 'T1', plan: {source: {sha256: planSha256}, approval: {termsSha256}}};

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'overdrive-findings-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  function write(path, bytes) {
    mkdirSync(dirname(join(root, path)), {recursive: true});
    writeFileSync(join(root, path), bytes);
    return {path, sha256: sha256(bytes)};
  }
  function findings(overrides = {}) {
    return write('findings.json', JSON.stringify({task: 'T1', workflow, candidate, planSha256, termsSha256,
      findings: [], ...overrides}));
  }
  function checkpoint(overrides) {
    const data = {schemaVersion: 1, stage: 'quality', status: 'in-progress', workflow, candidate, ...overrides};
    write('.overdrive/tasks/T1.md', '```overdrive-checkpoint\n' + JSON.stringify(data) + '\n```\n');
    return currentTaskCheckpoint(root, 'T1');
  }
  return {write, findings, checkpoint, verify: proof => delivery.verifyFindings(root, proof, {record, workflow, candidate})};
}

test('candidate findings allow an empty list and evidenced resolutions', t => {
  const f = fixture(t);
  assert.deepEqual(f.verify(f.findings()), []);
  const findings = [
    {id: 'unsafe-state', blocking: true, disposition: 'fixed', reference: 'passing regression check'},
    {id: 'unexpected-value', blocking: true, disposition: 'disproved', reference: 'reproduction report'},
    {id: 'copy', blocking: false, disposition: 'deferred', reference: 'issue 42'},
    {id: 'layout', blocking: false, disposition: 'open'},
  ];
  assert.deepEqual(f.verify(f.findings({findings})), findings);
});

test('candidate findings block unresolved blocking findings', t => {
  const f = fixture(t);
  for (const disposition of ['open', 'deferred']) {
    const findings = [{id: 'unsafe-state', blocking: true, disposition, reference: 'review/1'}];
    assert.throws(() => f.verify(f.findings({findings})), /blocking findings: unsafe-state/);
  }
});

test('candidate findings bind every identity field and the entire source file', t => {
  const f = fixture(t);
  for (const key of ['task', 'workflow', 'candidate', 'planSha256', 'termsSha256']) {
    assert.throws(() => f.verify(f.findings({[key]: 'different'})), /does not match/, key);
    assert.throws(() => f.verify(f.findings({[key]: undefined})), /does not match/, key);
  }
  const proof = f.findings();
  assert.throws(() => f.verify({...proof, begin: '<!-- start -->', end: '<!-- end -->'}), /whole-file/);
  f.findings({findings: [{id: 'copy', blocking: false, disposition: 'open'}]});
  assert.throws(() => f.verify(proof), /Stale source revision/);
});

test('candidate findings reject malformed findings, duplicate IDs and missing disposition references', t => {
  const f = fixture(t);
  const open = {id: 'review-note', blocking: false, disposition: 'open'};
  for (const findings of [
    undefined, {}, [null], [open, open], [{...open, id: ' '}], [{...open, blocking: 'false'}],
    [{...open, disposition: 'ignored'}], [{...open, disposition: 'fixed'}],
    [{...open, disposition: 'disproved', reference: ' '}], [{...open, disposition: 'deferred'}],
  ]) {
    assert.throws(() => f.verify(f.findings({findings})), /findings|finding/, JSON.stringify(findings));
  }
});

test('a checkpoint permits a findings proof only with the workflow and candidate', t => {
  const f = fixture(t);
  assert.equal(f.checkpoint({}).findings, undefined);
  const findings = f.findings();
  assert.deepEqual(f.checkpoint({findings}).findings, findings);
  for (const overrides of [
    {findings: null}, {findings: {...findings, sha256: 'bad'}}, {findings: {...findings, path: ' '}},
    {findings: {...findings, begin: '<!-- start -->'}}, {findings: {...findings, end: '<!-- end -->'}},
    {findings, workflow: undefined}, {findings, candidate: undefined},
  ]) {
    assert.throws(() => f.checkpoint(overrides), /Invalid or unsupported checkpoint/);
  }
});
