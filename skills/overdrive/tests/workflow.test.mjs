import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { capture, termsDigest } from '../scripts/evidence.mjs';

const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const roadmap = fileURLToPath(new URL('../../overdrive-review/scripts/build-roadmap.mjs', import.meta.url));
const architecture = fileURLToPath(new URL('../../overdrive-review/scripts/build-architecture.mjs', import.meta.url));
const guard = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));
const hashRule = {title: 'Verify', applies: 'All tasks', pass: 'Checks pass', evidence: 'Test result', decider: 'Owner', onFail: 'Revise'};
const roadmapTask = (id, dependencies = []) => ({
  id, title: id, summary: 'Fixture task', owner: 'Human', priority: 'normal',
  status: 'ready', dependencies, acceptance: ['Verify the fixture change'],
});

function fixture(t) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-workflow-')));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  function write(path, content) {
    mkdirSync(join(cwd, path, '..'), {recursive: true});
    writeFileSync(join(cwd, path), typeof content === 'string' ? content : JSON.stringify(content));
  }
  const git = (...args) => execFileSync('git', args, {cwd, stdio: 'pipe'});
  git('init', '-q');
  write('.overdrive/.gitignore', '/scratch/\n/guardrail.json\n');
  const invoke = (file, ...args) => execFileSync(process.execPath, [file, ...args], {cwd, stdio: 'pipe', encoding: 'utf8'});
  const run = (...args) => JSON.parse(invoke(workflow, ...args));
  const read = path => JSON.parse(readFileSync(join(cwd, path), 'utf8'));
  return {cwd, write, git, invoke, run, read};
}

function accepted(f, allowLegacyDisposition = false, tasks = [roadmapTask('T1'), roadmapTask('T2')],
  scope = ['src', 'tests']) {
  f.write('roadmap.md', 'Before\n<!-- start -->scope and gate rules<!-- end -->\nAfter\n');
  const source = f.run('proof', 'roadmap.md', '<!-- start -->', '<!-- end -->');
  f.write('roadmap.json', {
    title: 'Fixture', summary: 'Fixture', scope: {in: ['src/main.js'], out: ['deployment']},
    version: 'R1', source: 'roadmap.md', sourceProof: source, state: 'proposed',
    git: {endpoint: 'local commit', state: 'proposed'}, tasks,
    gates: {approve: [hashRule], quality: [hashRule]},
    decisions: [{title: 'Review', question: 'Review draft', owner: 'Human', tasks: []}]
  });
  f.invoke(roadmap, 'roadmap.json', 'roadmap.html');
  f.write('plan.md', 'Plan for R1');
  f.write('scope.json', scope);
  const artifact = f.run('proof', 'roadmap.html');
  const planProof = f.run('proof', 'plan.md');
  const record = {
    task: 'T1', roadmap: {id: 'R1', source, artifact, approval: {
      by: 'Human', reference: 'chat/R1', sha256: source.sha256, artifactSha256: artifact.sha256
    }},
    plan: {id: 'P1', source: planProof, scope, endpoint: 'local worktree', approval: {
      by: 'Human', reference: 'chat/P1', sha256: planProof.sha256, roadmapSha256: source.sha256
    }},
    inventory: capture(f.cwd, f.read('scope.json')),
    quality: {checks: ['tests'], allowLegacyDisposition}
  };
  f.write('task.json', record);
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write('task.json', record);
  return record;
}

function saveChecks(f, candidate) {
  const check = {id: 'tests', outcome: 'passed', candidate: candidate.digest, reference: 'test log'};
  f.write('test-result.json', {...check, command: 'fixture tests', exitCode: 0, result: 'Fixture checks passed'});
  f.write('checks.json', [{...check, source: f.run('proof', 'test-result.json')}]);
}

test('groom, approve, resume and hand off using the same evidence on an unborn branch', t => {
  const f = fixture(t);
  f.write('src/prior.js', 'preexisting user work');
  const record = accepted(f);
  assert.equal(record.inventory.base, null);
  assert.equal(f.run('status', 'missing', 'unknown').git, 'first-commit');
  assert.equal(f.run('approval', 'task.json').plan, 'P1');
  f.write('roadmap.md', 'Changed metadata\n<!-- start -->scope and gate rules<!-- end -->\n');
  assert.equal(f.run('approval', 'task.json').roadmap, 'R1');
  f.write('src/main.js', 'export {};\n');
  const candidate = f.run('candidate', 'task.json');
  saveChecks(f, candidate);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json', 'index'), /index|staged/i);
  f.git('add', 'src');
  assert.throws(() => f.run('quality', 'task.json', 'checks.json', 'index'), /preexisting/i);
  f.git('rm', '--cached', 'src/prior.js');
  assert.equal(readFileSync(join(f.cwd, 'src/prior.js'), 'utf8'), 'preexisting user work');
  f.git('add', 'src/main.js');
  assert.equal(f.run('quality', 'task.json', 'checks.json', 'index').candidate, candidate.digest);
  chmodSync(join(f.cwd, 'src/main.js'), 0o755);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json', 'index'), /index|staged/i);
  f.write('src/extra.js', 'export {};\n');
  assert.notEqual(f.run('candidate', 'task.json').digest, candidate.digest);
  chmodSync(join(f.cwd, 'src/main.js'), 0o644);
  rmSync(join(f.cwd, 'src/extra.js'));
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'handoff');
  assert.equal(f.run('quality', 'task.json', 'checks.json', 'commit').commit, f.git('rev-parse', 'HEAD').toString().trim());
  f.write('plan.md', 'Revised plan');
  assert.throws(() => f.run('approval', 'task.json'), /stale|changed/i);
});

test('workflow status runs through a symlinked installation path', t => {
  const f = fixture(t);
  const alias = join(f.cwd, 'workflow.mjs');
  symlinkSync(workflow, alias);
  assert.equal(JSON.parse(f.invoke(alias, 'status')).git, 'first-commit');
});

function saveCheckpoint(f, id, fields = {}) {
  f.write(`.overdrive/tasks/${id}.md`, '# Task\n' + 'Archived detail\n'.repeat(300) +
    '\n```overdrive-checkpoint\n' + JSON.stringify({schemaVersion: 1,
      stage: 'review', status: 'in-progress', owner: 'Human', next: 'Review the map', ...fields}) + '\n```\n');
}

test('checkpoint writer preserves the stage, checks concurrency and removes superseded work from the queue', t => {
  const f = fixture(t);
  saveCheckpoint(f, 'T1', {stage: 'quality'});
  const file = '.overdrive/tasks/T1.md';
  const update = (checkpoint, expected = f.run('proof', file).sha256) => {
    f.write('checkpoint.json', {expected, checkpoint});
    return f.run('save-checkpoint', 'T1', 'checkpoint.json');
  };
  const hold = {schemaVersion: 3, stage: 'quality', status: 'paused', owner: 'Mina', next: 'Approve revised plan',
    blocker: 'CSV contract changed', recovery: {stage: 'plan', rule: 'CSV-RANGE', condition: 'Approved revised plan'}};
  assert.throws(() => update({...hold, stage: 'plan'}), /backward/i);
  assert.throws(() => update({...hold, recovery: undefined}), /recovery/i);
  const previous = f.run('proof', file).sha256;
  assert.equal(update(hold).stage, 'quality');
  assert.throws(() => update(hold, previous), /changed/i);
  assert.deepEqual(f.run('checkpoint', 'T1').task.recovery, hold.recovery);
  assert.match(readFileSync(join(f.cwd, file), 'utf8'), /Archived detail/);
  assert.throws(() => update({...hold, status: 'pending', recovery: undefined}), /resolution/i);
  assert.throws(() => update({...hold, stage: 'handoff'}), /hold|paused/i);
  const closure = {kind: 'superseded', by: 'Mina', reference: 'Owner decision', replacement: 'T2'};
  assert.deepEqual(update({...hold, closure}).closure, closure);
  assert.deepEqual(f.run('checkpoint').unfinished, []);
  assert.equal(f.run('checkpoint').task, null);
});

test('summarizes one checkpoint with verified approval and candidate without emitting historical detail', t => {
  const f = fixture(t);
  const path = '.overdrive/evidence/workflow/T1.json';
  f.write(path, accepted(f));
  f.write('src/main.js', 'export const next = 1;\n');
  const digest = f.run('candidate', path).digest;
  saveCheckpoint(f, 'T1', {workflow: path, candidate: digest});
  f.write('.overdrive/tasks/T2.md', '```overdrive-checkpoint\ninvalid\n```\n');
  const summary = f.run('checkpoint', 'T1');
  assert.deepEqual(summary.task, {id: 'T1', path: '.overdrive/tasks/T1.md', stage: 'review',
    status: 'in-progress', owner: 'Human', next: 'Review the map', workflow: path, candidate: digest});
  assert.deepEqual(summary.approval, {state: 'verified', roadmap: 'R1', plan: 'P1', base: null});
  assert.deepEqual(summary.candidate, {state: 'current', view: 'worktree'});
  // Keep the payload budget independent of the required test-ground directory depth.
  assert.ok(JSON.stringify(summary).replaceAll(f.cwd, '<worktree>').length < 900);
  assert.deepEqual(summary.warnings, []);
  assert.equal(f.run('status').git, 'first-commit');

  f.write('src/main.js', 'export const next = 2;\n');
  assert.equal(f.run('checkpoint', 'T1').candidate.state, 'stale');
  f.write('plan.md', 'Changed plan');
  const stale = f.run('checkpoint', 'T1');
  assert.equal(stale.approval.state, 'unverified');
  assert.equal(stale.candidate.state, 'unverified');
  assert.match(stale.approval.reason, /stale source/i);
});

test('compact checkpoint comparison preserves CSV and cross-component workflow decisions', async t => {
  const scenarios = [
    {name: 'CSV date-range', scope: ['src/export.js', 'tests/export.test.js'],
      acceptance: ['Include both UTC date boundaries.', 'Preserve region-only export when dates are omitted.']},
    {name: 'Cross-component change', scope: ['src/api/report.js', 'src/storage/export.js', 'tests/report.test.js'],
      acceptance: ['Validate dates at the API boundary.', 'Apply region and date filters together in storage.']},
  ];
  for (const {name, scope, acceptance} of scenarios) {
    await t.test(name, t => {
      const f = fixture(t);
      const workflowPath = '.overdrive/evidence/workflow/T1.json';
      const checksPath = '.overdrive/evidence/workflow/T1-checks.json';
      const handoffPath = '.overdrive/evidence/workflow/T1-handoff.json';
      const record = accepted(f, false, [{...roadmapTask('T1'), acceptance}], scope);
      f.write(workflowPath, record);
      const measurements = [];

      function compare(step) {
        const fullText = f.invoke(workflow, 'checkpoint', 'T1');
        const compactText = f.invoke(workflow, 'checkpoint', 'T1', '--compact');
        const full = JSON.parse(fullText);
        const compact = JSON.parse(compactText);
        for (const key of ['task', 'approval', 'candidate', 'progress', 'qualityDecision', 'handoff', 'reviewSync',
          'syncIssueCount', 'warningCount', 'pendingRecurrenceCount']) {
          assert.deepEqual(compact[key], full[key], key);
        }
        let separateTermsBytes = 0;
        if (full.approval.state === 'verified') {
          const approvalText = f.invoke(workflow, 'approval', workflowPath,
            ...(full.task.stage === 'done' ? ['--historical'] : []));
          const approved = JSON.parse(approvalText);
          assert.deepEqual(compact.terms, {roadmap: record.roadmap.source, plan: record.plan.source,
            termsSha256: approved.termsSha256, acceptance, scope: approved.scope, endpoint: record.plan.endpoint});
          separateTermsBytes = Buffer.byteLength(approvalText) + Buffer.byteLength(JSON.stringify(acceptance));
        } else {
          assert.equal(compact.terms, undefined);
        }
        measurements.push({step, fullCheckpointBytes: Buffer.byteLength(fullText),
          fullWithTermsBytes: Buffer.byteLength(fullText) + separateTermsBytes, compactBytes: Buffer.byteLength(compactText)});
        return compact;
      }

      saveCheckpoint(f, 'T1', {stage: 'plan', status: 'paused', workflow: workflowPath,
        blocker: 'Waiting for the current plan decision', next: 'Review plan P1'});
      assert.equal(compare('paused plan').approval.state, 'unverified');
      saveCheckpoint(f, 'T1', {stage: 'plan', status: 'pending', workflow: workflowPath});
      for (const path of scope) f.write(path, 'export {};\n');
      const candidate = f.run('candidate', workflowPath);
      saveChecks(f, candidate);
      f.write(checksPath, f.read('checks.json'));
      saveCheckpoint(f, 'T1', {workflow: workflowPath, candidate: candidate.digest, checks: checksPath});
      assert.equal(compare('candidate review').candidate.state, 'current');
      const changed = scope.at(-2);
      f.write(changed, 'export const drift = true;\n');
      assert.equal(compare('changed candidate').candidate.state, 'stale');
      f.write(changed, 'export {};\n');
      assert.equal(f.run('quality', workflowPath, checksPath).ready, true);
      f.write(handoffPath, {workflow: workflowPath, checks: checksPath, candidate: candidate.digest});
      assert.equal(f.run('handoff', handoffPath).completed, true);
      saveCheckpoint(f, 'T1', {schemaVersion: 2, stage: 'done', status: 'done',
        workflow: workflowPath, candidate: candidate.digest, handoff: handoffPath, checks: checksPath});
      assert.equal(compare('verified handoff').handoff.state, 'verified');

      const total = key => measurements.reduce((sum, item) => sum + item[key], 0);
      assert.ok(total('compactBytes') < total('fullWithTermsBytes'));
      t.diagnostic(JSON.stringify({fixture: name, checkpoints: measurements,
        totals: {fullCheckpointBytes: total('fullCheckpointBytes'),
          fullWithTermsBytes: total('fullWithTermsBytes'), compactBytes: total('compactBytes')}}));
    });
  }
});

test('compact checkpoint identifies omitted terms and queue entries without treating a partial list as scope', t => {
  const f = fixture(t);
  const workflowPath = '.overdrive/evidence/workflow/T1.json';
  const scope = Array.from({length: 30}, (_, i) => 'src/exports/date-range-component-' + i + '.js');
  const acceptance = ['The export satisfies its full retained behavior. '.repeat(24)];
  f.write(workflowPath, accepted(f, false, [{...roadmapTask('T1'), acceptance}], scope));
  saveCheckpoint(f, 'T1', {workflow: workflowPath});
  saveCheckpoint(f, 'T2');
  const selected = f.run('checkpoint', 'T1', '--compact');
  assert.equal(selected.approval.state, 'verified');
  assert.deepEqual(selected.terms.omitted, ['acceptance', 'scope']);
  assert.equal(selected.terms.acceptanceCount, 1);
  assert.equal(selected.terms.scopeCount, 30);
  assert.equal(selected.terms.scope, undefined);
  const queue = f.run('checkpoint', '--compact');
  assert.equal(queue.task, null);
  assert.deepEqual(queue.unfinished, ['T1']);
  assert.equal(queue.unfinishedCount, 2);
  assert.ok(queue.more.includes('unfinished'));
});

test('surfaces ambiguous, legacy and malformed checkpoints without selecting from unrelated history', t => {
  const f = fixture(t);
  saveCheckpoint(f, 'T1', {stage: 'plan'});
  saveCheckpoint(f, 'T2');
  saveCheckpoint(f, 'T3', {stage: 'done', status: 'done'});
  f.write('.overdrive/tasks/old.md', '# Legacy task\n');
  f.write('.overdrive/tasks/invalid.md', '```overdrive-checkpoint\ninvalid\n```\n');
  const summary = f.run('checkpoint');
  assert.equal(summary.task, null);
  assert.deepEqual(summary.unfinished, ['T1', 'T2', 'T3']);
  assert.ok(summary.warnings.some(warning => warning.includes('invalid.md')));
  f.write('.overdrive/guardrail.json', {task: 'T1'});
  assert.equal(f.run('checkpoint').task.id, 'T1');
  assert.deepEqual(f.run('checkpoint', 'old').task, {id: 'old', path: '.overdrive/tasks/old.md'});
  assert.equal(f.run('checkpoint', 'missing').task, null);
  assert.throws(() => f.run('checkpoint', '../outside'), /task ID/i);
});

test('inconsistent checkpoints and ownerless current pauses surface for reconciliation', t => {
  const f = fixture(t);
  saveCheckpoint(f, 'T1', {stage: 'quality', status: 'done'});
  saveCheckpoint(f, 'T2', {schemaVersion: 2, stage: 'plan', status: 'paused', owner: undefined});
  const summary = f.run('checkpoint');
  assert.deepEqual(summary.needsReconciliation, ['T1', 'T2']);
  assert.match(f.run('checkpoint', 'T1').warnings[0], /stage.*status/i);
  assert.match(f.run('checkpoint', 'T2').warnings[0], /owner.*next/i);
});

test('refuses to commit another author’s starting changes in the same file', t => {
  const f = fixture(t);
  f.write('src/main.js', 'export const heading = "original";\nexport const format = "text";\n');
  f.git('add', 'src');
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
  f.write('src/main.js', 'export const heading = "user draft";\nexport const format = "text";\n');
  const record = accepted(f);
  f.write('src/main.js', 'export const heading = "user draft";\nexport const format = "csv";\n');
  f.git('add', 'src');
  assert.throws(() => f.run('candidate', 'task.json', 'index'), /preexisting/i);

  record.plan.adoptPreexisting = ['src/main.js'];
  f.write('task.json', record);
  assert.throws(() => f.run('candidate', 'task.json', 'index'), /stale approval/i);
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write('task.json', record);
  assert.equal(f.run('candidate', 'task.json', 'index').digest, f.run('candidate', 'task.json').digest);
});

test('approval checks task membership and dependency handoffs', t => {
  const f = fixture(t);
  accepted(f, false, [roadmapTask('T2')]);
  assert.throws(() => f.run('approval', 'task.json'), /task.*roadmap/i);
});

test('an unsatisfied roadmap dependency blocks approval and activation', t => {
  const f = fixture(t);
  accepted(f, false, [roadmapTask('T1', ['T2']), roadmapTask('T2')]);
  f.write('.overdrive/guardrail-policy.json', {
    required: true, test_patterns: ['tests/*'], production_patterns: ['src/*'],
  });
  assert.throws(() => f.run('approval', 'task.json'), /prerequisite.*T2/i);
  assert.throws(() => f.run('activate', 'task.json'), /prerequisite.*T2/i);
});

test('rechecks an exact historical candidate without moving HEAD', t => {
  const f = fixture(t);
  accepted(f);
  f.write('src/main.js', 'export {};\n');
  f.git('add', 'src');
  const commit = message => f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', message);
  commit('handoff');
  const delivered = f.run('candidate', 'task.json', 'commit');
  saveChecks(f, delivered);
  f.write('other.txt', 'Later unrelated work');
  f.git('add', 'other.txt');
  commit('unrelated');
  const head = f.git('rev-parse', 'HEAD').toString().trim();
  assert.deepEqual(f.run('candidate', 'task.json', 'commit', delivered.commit), delivered);
  assert.equal(f.run('quality', 'task.json', 'checks.json', 'commit', delivered.commit).commit, delivered.commit);
  assert.equal(f.git('rev-parse', 'HEAD').toString().trim(), head);
});

test('requires the approved hosted endpoint before unblocking a dependent task', t => {
  const f = fixture(t);
  const record = accepted(f, false, [roadmapTask('T1'), roadmapTask('T2', ['T1'])]);
  const target = 'https://github.com/example/project#refs/heads/main';
  Object.assign(record.plan, {endpoint: target, endpointKind: 'merge'});
  f.write('prior-policy.json', {
    required: false, test_patterns: ['tests/*'], production_patterns: ['service/*'],
  });
  record.quality.policy = f.run('proof', 'prior-policy.json');
  f.write('task.json', record);
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write('task.json', record);
  f.write('src/main.js', 'export {};\n');
  f.git('add', 'src');
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'task');
  const delivered = f.run('candidate', 'task.json', 'commit');
  saveChecks(f, delivered);
  const endpoint = {kind: 'merge', target, state: 'open', reference: 'https://github.com/example/project/pull/41',
    commit: delivered.commit, candidate: delivered.digest};
  const handoff = {workflow: 'task.json', checks: 'checks.json', commit: delivered.commit, candidate: delivered.digest};
  function saveHandoff() {
    f.write('endpoint.json', endpoint);
    f.write('handoff.json', {...handoff, endpoint: f.run('proof', 'endpoint.json')});
  }
  saveHandoff();
  assert.throws(() => f.run('handoff', 'handoff.json'), /merge.*unverified/i);
  endpoint.state = 'merged';
  endpoint.mergeCommit = 'a'.repeat(40);
  saveHandoff();
  assert.throws(() => f.run('handoff', 'handoff.json'), /merge.*(commit|result)/i);
  f.write('integrated.txt', 'Changed during integration');
  f.git('add', 'integrated.txt');
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'integration');
  endpoint.mergeCommit = f.git('rev-parse', 'HEAD').toString().trim();
  saveHandoff();
  assert.throws(() => f.run('handoff', 'handoff.json'), /merge.*(tree|content|result)/i);
  const merged = f.run('merge-candidate', 'task.json', delivered.commit, endpoint.mergeCommit);
  assert.equal(merged.sameTree, false);
  const check = {id: 'tests', outcome: 'passed', candidate: merged.digest, reference: 'integration result'};
  f.write('integration-result.json', {...check, command: 'fixture tests', exitCode: 0, result: 'Integrated tests passed'});
  f.write('integration-checks.json', [{...check, source: f.run('proof', 'integration-result.json')}]);
  f.write('handoff.json', {...f.read('handoff.json'), integration: {checks: f.run('proof', 'integration-checks.json')}});
  assert.equal(f.run('handoff', 'handoff.json').mergeCommit, endpoint.mergeCommit);
  endpoint.mergeCommit = delivered.commit;
  saveHandoff();
  assert.equal(f.run('handoff', 'handoff.json').reference, endpoint.reference);

  f.write('plan-two.md', 'Plan for the dependent task');
  const plan = f.run('proof', 'plan-two.md');
  const second = {...record, task: 'T2', inventory: capture(f.cwd, f.read('scope.json')),
    prerequisites: {T1: f.run('proof', 'handoff.json')},
    plan: {id: 'P2', source: plan, scope: record.plan.scope, endpoint: 'local worktree', approval: {
      by: 'Human', reference: 'chat/P2', sha256: plan.sha256, roadmapSha256: record.roadmap.source.sha256,
    }},
  };
  f.write('dependent.json', second);
  second.plan.approval.termsSha256 = termsDigest(second);
  f.write('dependent.json', second);
  f.write('.overdrive/guardrail-policy.json', {
    required: true, test_patterns: ['tests/*'], production_patterns: ['src/*'],
  });
  assert.equal(f.run('activate', 'dependent.json').task, 'T2');
  f.write('endpoint.json', {...endpoint, target: 'https://github.com/example/other#refs/heads/main'});
  assert.throws(() => f.run('approval', 'dependent.json'), /stale source revision/i);
  f.write('endpoint.json', endpoint);

  f.write('revised-roadmap.md', 'Revised outcome and gate rules');
  const revised = f.run('proof', 'revised-roadmap.md');
  f.write('revised-roadmap.json', {...f.read('roadmap.json'), version: 'R2', source: 'revised-roadmap.md', sourceProof: revised});
  f.invoke(roadmap, 'revised-roadmap.json', 'revised-roadmap.html');
  const viewer = f.run('proof', 'revised-roadmap.html');
  second.roadmap = {id: 'R2', source: revised, artifact: viewer,
    approval: {by: 'Human', reference: 'chat/R2', sha256: revised.sha256, artifactSha256: viewer.sha256}};
  second.plan.approval.roadmapSha256 = revised.sha256;
  f.write('dependent.json', second);
  second.plan.approval.termsSha256 = termsDigest(second);
  f.write('dependent.json', second);
  assert.throws(() => f.run('approval', 'dependent.json'), /prerequisite.*earlier roadmap/i);
  second.plan.carryForwardPrerequisites = ['T1'];
  f.write('dependent.json', second);
  assert.throws(() => f.run('approval', 'dependent.json'), /stale approval/i);
  second.plan.approval.termsSha256 = termsDigest(second);
  f.write('dependent.json', second);
  assert.equal(f.run('approval', 'dependent.json').task, 'T2');
});

test('pre-commit verifies the staged candidate before PR-only CI exists', t => {
  const f = fixture(t);
  const record = accepted(f);
  const workflowPath = '.overdrive/evidence/workflow/T1.json';
  Object.assign(record.plan, {endpointKind: 'pull-request', endpoint: 'https://github.com/example/project#refs/heads/main'});
  record.quality.checks = ['tests', 'pr-ci'];
  record.quality.verifiers = {tests: {command: 'fixture tests'}, 'pr-ci': {job: 'PR tests'}};
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write(workflowPath, record);
  f.write('src/main.js', 'export {};\n');
  const current = f.run('candidate', workflowPath);
  saveChecks(f, current);
  assert.throws(() => f.run('pre-commit', workflowPath, 'checks.json'), /staged index/i);
  f.git('add', 'src');
  const preCommit = f.run('pre-commit', workflowPath, 'checks.json');
  assert.equal(preCommit.candidate, current.digest);
  assert.deepEqual(preCommit.pendingFinalChecks, ['pr-ci']);
  assert.throws(() => f.run('quality', workflowPath, 'checks.json', 'index'), /missing.*pr-ci/i);
  f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'candidate');
  const commit = f.git('rev-parse', 'HEAD').toString().trim();
  saveCheckpoint(f, 'T1', {schemaVersion: 2, stage: 'handoff', status: 'pending', workflow: workflowPath,
    candidate: current.digest, commit, next: 'Wait for required CI'});
  const resumed = f.run('checkpoint', 'T1');
  assert.deepEqual(resumed.candidate, {state: 'current', view: 'commit', commit});
  assert.equal(resumed.handoff.state, 'pending');
  assert.throws(() => f.run('quality', workflowPath, 'checks.json', 'commit', commit), /missing.*pr-ci/i);
  const check = {id: 'pr-ci', outcome: 'passed', candidate: current.digest,
    reference: 'https://github.com/example/project/actions/runs/9'};
  f.write('pr-result.json', {...check, job: 'PR tests', revision: commit, result: 'Tests passed'});
  f.write('checks.json', [...f.read('checks.json'), {...check, source: f.run('proof', 'pr-result.json')}]);
  assert.equal(f.run('quality', workflowPath, 'checks.json', 'commit', commit).ready, true);
});

test('rejects stale roadmap proof and checks legacy evidence without rewriting history', t => {
  const f = fixture(t);
  const record = accepted(f, true);
  f.write('roadmap.md', '<!-- start -->changed rules<!-- end -->');
  assert.throws(() => f.invoke(roadmap, 'roadmap.json', 'new.html'), /stale|changed/i);
  f.write('roadmap.md', '<!-- start -->scope and gate rules<!-- end -->');
  f.write('src/main.js', 'export {};\n');
  const candidate = f.run('candidate', 'task.json');
  saveChecks(f, candidate);
  record.legacy = {red: 'missing'};
  f.write('task.json', record);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json'), /historical|legacy/i);
  const decision = {decision: 'accept-gap', by: 'Human', reference: 'chat/legacy',
    planSha256: record.plan.source.sha256, candidate: candidate.digest};
  f.write('legacy.json', {...decision, termsSha256: record.plan.approval.termsSha256});
  record.legacy.disposition = {...decision, source: f.run('proof', 'legacy.json')};
  f.write('task.json', record);
  assert.equal(f.run('quality', 'task.json', 'checks.json').historicalRed, 'missing');
  f.write('src/main.js', 'export const updated = true;\n');
  const updated = f.run('candidate', 'task.json');
  saveChecks(f, updated);
  record.legacy.disposition.candidate = updated.digest;
  f.write('task.json', record);
  assert.throws(() => f.run('quality', 'task.json', 'checks.json'), /legacy disposition evidence/i);
});

test('required guardrail stays closed without state and permits only one active task', t => {
  const f = fixture(t);
  const record = accepted(f);
  f.write('.overdrive/guardrail-policy.json', {
    required: true, test_patterns: ['tests/*'], production_patterns: ['src/*']
  });
  function checkEdit(paths) {
    return JSON.parse(execFileSync('python3', [guard, '--paths'], {
      cwd: f.cwd, input: JSON.stringify({cwd: f.cwd, paths}), encoding: 'utf8'
    }));
  }
  assert.match(checkEdit(['tests/new.test.js']).reason, /state/i);
  assert.equal(f.run('activate', 'task.json').task, 'T1');
  assert.deepEqual(checkEdit(['tests/new.test.js']), {});
  assert.match(checkEdit(['src/main.js']).reason, /failing-test/i);
  f.write('tests/new.test.js', 'fixture test');
  const state = f.read('.overdrive/guardrail.json');
  const testHashes = {'tests/new.test.js': f.run('proof', 'tests/new.test.js').sha256};
  f.write('red.log', {base: state.baseline, command: 'fixture test command', outcome: 'failed', exitCode: 1,
    result: 'Expected test failure', test_sha256: testHashes});
  state.red = {plan: 'P1', planSha256: state.approval.planSha256, termsSha256: state.approval.termsSha256,
    command: 'fixture test command', evidence: 'red.log', source: f.run('proof', 'red.log'),
    test_sha256: testHashes};
  f.write('.overdrive/guardrail.json', state);
  assert.deepEqual(checkEdit(['src/main.js']), {});
  f.write('task.json', {...record, red: state.red});
  assert.equal(f.run('release', 'task.json').released, 'T1');
  assert.equal(f.run('activate', 'task.json').red.source.path, 'red.log');
  assert.deepEqual(checkEdit(['src/main.js']), {});
  f.write('red.log', 'Altered log');
  assert.match(checkEdit(['src/main.js']).reason, /stale source/i);
  f.write('other.json', {...record, task: 'T2'});
  const other = f.read('other.json');
  other.plan.approval.termsSha256 = termsDigest(other);
  f.write('other.json', other);
  assert.throws(() => f.run('activate', 'other.json'), /active|owns/i);
  assert.equal(f.run('status', 'ready', 'trusted').guardrail.task, 'T1');
  f.write('plan.md', 'Stale plan');
  assert.match(checkEdit(['tests/new.test.js']).reason, /approval|changed/i);
  assert.equal(f.run('release', 'task.json').released, 'T1');
  assert.match(checkEdit(['tests/new.test.js']).reason, /state/i);
});

test('builds and freshness-checks an architecture map before the first commit', t => {
  const f = fixture(t);
  accepted(f);
  f.write('src/main.js', 'export {};\n');
  f.write('architecture.json', {
    task: 'T1', plan: 'P1', title: 'First commit', summary: 'First review', workflow: 'task.json',
    changes: [{path: 'src/main.js', status: 'added'}],
    nodes: [{id: 'main', kind: 'component', title: 'Main', summary: 'Entry'}],
    edges: [], entryPoints: ['main'], coverage: []
  });
  f.invoke(architecture, 'architecture.json', 'architecture.html');
  f.invoke(architecture, '--check', 'architecture.html');
  f.write('src/extra.js', 'export {};\n');
  assert.throws(() => f.invoke(architecture, '--check', 'architecture.html'), /stale/i);
});

test('adopts a committed legacy change from its original baseline', t => {
  const f = fixture(t);
  const commit = message => f.git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', message);
  f.write('src/main.js', 'export const value = 1;\n');
  f.write('src/context.js', 'export const context = true;\n');
  f.git('add', 'src');
  commit('original baseline');
  const base = f.git('rev-parse', 'HEAD').toString().trim();
  f.write('src/main.js', 'export const value = 2;\n');
  f.git('add', 'src/main.js');
  commit('existing legacy change');
  const record = accepted(f, true);
  record.inventory = capture(f.cwd, f.read('scope.json'), base);
  record.plan.endpointKind = 'commit';
  f.write('task.json', record);
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write('task.json', record);
  const current = f.run('candidate', 'task.json', 'commit');
  assert.equal(current.base, base);
  assert.equal(current.files[0].status, 'modified');
  f.write('architecture.json', {
    task: 'T1', plan: 'P1', title: 'Legacy candidate', summary: 'Review adopted commit',
    workflow: 'task.json', candidateView: 'commit', changes: [{path: 'src/main.js', status: 'modified'}],
    nodes: [{id: 'code', kind: 'component', title: 'Code', summary: 'Review the source'},
      {id: 'context', kind: 'file', component: 'code', path: 'src/context.js', title: 'Context', summary: 'Source context'}],
    edges: [{from: 'code', to: 'context', label: 'Context', confidence: 'confirmed', source: {path: 'src/context.js', line: 1}}],
    entryPoints: ['code'], coverage: []
  });
  f.invoke(architecture, 'architecture.json', 'architecture.html');
  f.invoke(architecture, '--check', 'architecture.html');
  f.write('src/main.js', 'export const value = 3;\n');
  f.write('src/context.js', '');
  f.write('unrelated.txt', 'Later work');
  f.git('add', 'unrelated.txt');
  commit('unrelated follow-up');
  assert.match(f.invoke(architecture, '--check', 'architecture.html'), /Verified T1/);
});
