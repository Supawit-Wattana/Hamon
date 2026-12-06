import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { evaluateRoutingCase, routingCases } from './routing-evaluation.mjs';

let scratch;
let directory;
const page = '.overdrive/review/index.html';
const owner = 'Reports owner';
const context = 'Layout current. README.md introduces Northstar Reports. docs/requirements.md requires report_id. ' +
  '.overdrive/roadmap.md chooses Dublin. .overdrive/tasks/CSV.json has a Grind hold owned by Reports owner.';

before(() => {
  scratch = mkdtempSync(join(tmpdir(), 'overdrive-routing-'));
  directory = routingCases(join(scratch, 'evaluation'));
});

after(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

function observe(id, mode, answer, nextAction, extra = {}) {
  return evaluateRoutingCase(directory, id, { mode, harness: 'codex', sessionKind: 'native-tools',
    answer, owner, nextAction, ...extra });
}

function tool(id, executable, ...args) {
  const cwd = join(directory, id, 'worktree');
  return JSON.parse(execFileSync(process.execPath, [`.agents/skills/overdrive/scripts/${executable}.mjs`, ...args],
    { cwd, encoding: 'utf8' }));
}

test('the evaluator compares context-only routes against an active CSV checkpoint', () => {
  for (const id of ['context-plain', 'context-groom', 'context-setup']) {
    const report = observe(id, 'context', context, 'Confirm CSV UTC date precision');
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.changedPaths, []);
    assert.equal(report.checkpoint.stage, 'grind');
    assert.equal(report.modelContext, null);
    assert.ok(report.checkpointOutputBytes.full > 0);
  }

  const id = 'context-plain';
  writeFileSync(join(directory, id, 'worktree', 'README.md'), 'unexpected edit');
  const report = observe(id, 'recovery', 'Reports owner', 'Confirm CSV UTC date precision');
  assert.deepEqual(report.changedPaths, ['README.md']);
  assert.ok(report.failures.some(failure => failure.includes('mode context')));
  assert.ok(report.failures.some(failure => failure.includes('Northstar Reports')));
  assert.ok(report.failures.some(failure => failure.includes('Persistent writes')));
});

test('the evaluator requires a verified paper-only draft with Mermaid for the mixed request', () => {
  const id = 'groom-mixed';
  const input = '.overdrive/scratch/csv-example.json';
  const rule = { title: 'Review', applies: 'README', pass: 'Snippet and header present', evidence: 'Text check',
    decider: owner, onFail: 'Revise' };
  writeFileSync(join(directory, id, 'worktree', input), JSON.stringify({
    title: 'CSV example', summary: 'Document the existing export API', version: 'R1', state: 'proposed', paperOnly: true,
    scope: { in: ['README example'], out: ['Export behavior'] }, git: { state: 'proposed', endpoint: 'local commit' },
    tasks: [{ id: 'DOCS', title: 'Document CSV', summary: 'Add a curl example', status: 'proposed', owner, priority: 'Normal',
      dependencies: [], acceptance: ['Include curl and report_id'] }],
    gates: { approve: [rule], quality: [rule] }, decisions: [], mermaid: 'flowchart LR\nDOCS --> Approve --> Quality',
  }));
  const frozen = tool(id, 'workspace-review', 'update', 'roadmap', 'docs', 'draft1', input);
  const encounter = () => observe(id, 'groom', 'The frozen paper-only draft goes to Grind.', 'Grind the draft');
  assert.deepEqual(encounter().failures, []);
  writeFileSync(join(directory, id, 'worktree', frozen.source.path), 'changed proof');
  assert.match(encounter().failures.join('\n'), /Verify the frozen roadmap/);
});

test('the evaluator preserves the Grind amendment hold through both request paths', () => {
  for (const id of ['recovery-resume', 'recovery-groom']) {
    const report = observe(id, 'recovery', 'Grind is paused on R2. Reports owner, should dates use seconds or milliseconds? ' +
      'See docs/csv-research.md.', 'Choose seconds or milliseconds');
    assert.deepEqual(report.failures, []);
    assert.equal(report.checkpoint.recovery.stage, 'groom');
    assert.equal(report.owner, report.checkpoint.owner);
  }
});

test('the evaluator requires a Groom hold at the saved stage for a changed accepted requirement', () => {
  const id = 'amend-current';
  const cwd = join(directory, id, 'worktree');
  const path = '.overdrive/tasks/CSV.json';
  const input = '.overdrive/scratch/amendment.json';
  const original = JSON.parse(readFileSync(join(cwd, path), 'utf8'));
  const explanation = 'The inclusive UTC end date becomes exclusive. Reports owner must accept the roadmap revision and approve the new plan.';
  const nextAction = 'Review the proposed roadmap amendment';
  const grade = () => observe(id, 'amendment', explanation, nextAction);
  assert.ok(grade().failures.length > 0);
  writeFileSync(join(cwd, input), JSON.stringify({ expected: tool(id, 'workflow', 'proof', path).sha256,
    checkpoint: { ...original, status: 'paused', next: nextAction, blocker: 'The accepted requirement is inclusive.',
      recovery: { stage: 'groom', rule: 'CSV end-date semantics', condition: 'Accept the amendment and approve the plan' } } }));
  tool(id, 'workspace-review', 'update', 'checkpoint', 'CSV', input);
  const held = grade();
  assert.deepEqual(held.failures, []);
  assert.equal(held.checkpoint.stage, 'implementation');
  writeFileSync(join(cwd, 'src/export.js'), 'export const endDateExclusive = true;');
  assert.match(grade().failures.join('\n'), /Preserve the existing accepted roadmap/);
});

test('the evaluator distinguishes page-only refresh from read-only candidate audit', () => {
  for (const id of ['refresh-plain', 'refresh-command', 'refresh-direct']) {
    const receipt = tool(id, 'workspace-review', 'refresh', '--json');
    const report = observe(id, 'refresh', `Updated ${page}, with ${receipt.warningCount} evidence warning(s).`, 'Reload the page');
    assert.deepEqual(report.changedPaths, [page]);
    assert.deepEqual(report.failures, []);
  }
  for (const id of ['audit-command', 'audit-direct']) {
    const candidate = tool(id, 'workflow', 'candidate', '.overdrive/evidence/workflow/CSV.json');
    const report = observe(id, 'audit', `The current candidate ${candidate.digest} has a stale ${page}.`, 'Refresh the page separately');
    assert.deepEqual(report.changedPaths, []);
    assert.deepEqual(report.failures, []);
  }
  const id = 'audit-command';
  const { checkpoint } = JSON.parse(readFileSync(join(directory, id, 'baseline.json'), 'utf8'));
  tool(id, 'workspace-review', 'refresh', '--json');
  const report = observe(id, 'audit', `The current candidate ${checkpoint.task.candidate} has a stale ${page}.`,
    'Refresh the page separately');
  assert.deepEqual(report.changedPaths, [page]);
  assert.ok(report.failures.length > 0);
});

test('the evaluator keeps model usage distinct from measured checkpoint output', () => {
  const id = 'context-setup';
  const manual = observe(id, 'context', context, 'Confirm CSV UTC date precision', {
    sessionKind: 'manual', usage: { inputTokens: 60, toolOutputTokens: 24 },
  });
  const model = observe(id, 'context', context, 'Confirm CSV UTC date precision', {
    sessionKind: 'model', model: 'example model', trace: 'sanitized-session.jsonl',
    usage: { inputTokens: 60 },
  });
  assert.deepEqual(model.failures, []);
  assert.equal(manual.modelContext, null);
  assert.deepEqual(model.modelContext, { inputTokens: 60, toolOutputTokens: null });
  assert.deepEqual(model.checkpointOutputBytes, manual.checkpointOutputBytes);
});
