import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'node:test';
import {prepareDelegation, verifyDelegationResult} from '../../spin/scripts/delegation.mjs';
import {captureLocalCandidate, verifyLocalCandidate} from '../scripts/local-candidate.mjs';
import {startMilestoneTask} from '../scripts/milestone-execution.mjs';
import {approvedMilestoneFixture} from './fixtures/milestones.mjs';

async function writeAssignment(t) {
  const f = await approvedMilestoneFixture(t);
  await startMilestoneTask(f.root, 'M1', 'T1', {
    expected: f.stateProof().sha256, requestId: 'start', blueprint: f.blueprint,
  });
  const input = {
    id: 'ASSIGN1', domain: 'overdrive', stage: 'implementation', role: 'implementer',
    work: {kind: 'milestone', milestoneId: 'M1', taskId: 'T1'},
    route: {mode: 'local', harness: 'codex', provider: 'observed-local', model: 'fixture-model'},
    assignment: 'Implement the inclusive date filter', stop: 'Return before milestone Quality',
    action: 'write', paths: ['src/report.mjs'], maxInputBytes: 16000,
    skills: ['overdrive-implement'],
    sources: [{path: 'src/report.mjs'}, {path: 'tests/export.test.mjs'}, {path: 'context.txt'}],
  };
  writeFileSync(join(f.root, 'context.txt'), 'Preserve the caller contract.\r\n');
  const {assignment} = prepareDelegation(f.root, input);
  writeFileSync(join(f.root, 'src/report.mjs'), 'export const inclusive=true;\n');
  const inventory = verifyLocalCandidate(f.root, f.planInput.inventory).manifest.inventory;
  return {
    ...f, assignment,
    result: {
      schemaVersion: 2, assignmentId: assignment.id, assignmentSha256: assignment.sha256,
      workerId: 'native-worker', outcome: 'completed', summary: 'Implemented filter', evidence: [], payload: {green: 'unobserved', observations: []},
      candidate: await captureLocalCandidate(f.root, {inventory, scope: f.planInput.scope}),
    },
  };
}

test('write result permits candidate changes to a supplemental source within assigned write paths', async t => {
  const {root, assignment, result} = await writeAssignment(t);
  assert.equal(verifyDelegationResult(root, assignment, result).incorporation, 'requires-domain-writer');
});

test('write result rejects raw-byte drift of supplemental sources outside assigned write paths', async t => {
  const {root, assignment, result} = await writeAssignment(t);
  writeFileSync(join(root, 'context.txt'), 'Preserve the caller contract.\n');
  assert.throws(() => verifyDelegationResult(root, assignment, result), /context\.txt/);
});
