import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { capture, embeddedSnapshot, git, proof, termsDigest } from '../scripts/evidence.mjs';
import { checkedCandidate } from '../scripts/workflow.mjs';
import { refreshWorkspaceReview } from '../scripts/workspace-review.mjs';

const roadPath = '.hamon/delivery/roadmaps/project/R1/index.html';
const mapPath = '.hamon/evidence/architecture-review/T1/M1/index.html';
const taskPath = '.hamon/delivery/tasks/T1.md';
const workflow = '.hamon/evidence/workflow/T1.json';
const workflowScript = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const reviewScript = fileURLToPath(new URL('../scripts/workspace-review.mjs', import.meta.url));
const checks = '.hamon/evidence/workflow/T1-checks.json';
const rule = {title: 'Gate', applies: 'Delivery', pass: 'Requirements met', evidence: 'Results', decider: 'Human', onFail: 'Revise'};
const roadmap = {title: 'Test roadmap', summary: 'Prepare launch', version: 'R1', state: 'proposed',
  source: '.hamon/delivery/roadmap.md', scope: {in: ['Feature'], out: []}, git: {state: 'agreed', endpoint: 'worktree'},
  tasks: [{id: 'T1', title: 'Launch feature', summary: 'Prepare the feature', status: 'ready', owner: 'Team',
    priority: 'Normal', dependencies: [], acceptance: ['Feature works']}],
  layers: [['T1']], decisions: [], gates: {approve: [rule], quality: [rule]}};
const architecture = {task: 'T1', plan: 'P1', title: 'Feature source', summary: 'Map candidate',
  nodes: [{id: 'app', kind: 'component', title: 'Application', summary: 'Hosts the feature'}], edges: [],
  changes: [{path: 'app.js', status: 'added'}], entryPoints: ['app'], coverage: [],
  candidate: {digest: 'a'.repeat(64), base: null, files: []}};

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-review-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  git(root, 'init', '-q');
  function write(path, contents) {
    const filename = join(root, path);
    mkdirSync(dirname(filename), {recursive: true});
    writeFileSync(filename, typeof contents === 'string' ? contents : JSON.stringify(contents));
  }
  const snapshot = (path, kind, model) => write(path, '<script type="application/json" id="' + kind +
    '-data">' + JSON.stringify(model) + '</script>');
  const refresh = async () => JSON.parse(readFileSync(await refreshWorkspaceReview(root), 'utf8')
    .match(/id="review-data">([^]*?)<\/script>/)[1]);
  return {root, write, snapshot, refresh};
}

function checkpoint(f, values, path = taskPath) {
  f.write(path, '# Task record\n\n<!-- plan:start -->\nApproved plan\n<!-- plan:end -->\n\n' +
    '```overdrive-checkpoint\n' + JSON.stringify({schemaVersion: 1, stage: 'quality', status: 'in-progress', ...values}) + '\n```\n');
}

function approvedCandidate(f) {
  f.write(roadmap.source, 'Approved roadmap');
  const source = proof(f.root, roadmap.source);
  f.snapshot(roadPath, 'roadmap', {...roadmap, sourceProof: source});
  checkpoint(f, {});
  const artifact = proof(f.root, roadPath);
  const plan = proof(f.root, taskPath, '<!-- plan:start -->', '<!-- plan:end -->');
  const record = {task: 'T1', roadmap: {id: 'R1', source, artifact, approval: {by: 'Planner',
    reference: 'review/roadmap', sha256: source.sha256, artifactSha256: artifact.sha256}},
  plan: {id: 'P1', source: plan, scope: ['app.js'], endpoint: 'local worktree', approval: {by: 'Planner',
    reference: 'review/plan', sha256: plan.sha256, roadmapSha256: source.sha256}},
  inventory: capture(f.root, ['app.js']), quality: {checks: ['unit', 'smoke'],
    verifiers: {unit: {command: 'unit tests'}, smoke: {command: 'smoke tests'}}}};
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write(workflow, record);
  f.write('app.js', 'export const enabled = true;');
  const current = checkedCandidate(f.root, record, 'worktree');
  const map = {...architecture, workflow, candidate: {...architecture.candidate, qualityDigest: current.digest}};
  f.snapshot(mapPath, 'architecture', map);
  checkpoint(f, {workflow, candidate: current.digest});
  return {record, current, map};
}

function savedCheck(f, id, candidate, outcome = 'passed', command = id + ' tests') {
  const receipt = {id, candidate, outcome, reference: 'run/' + id};
  const path = '.hamon/evidence/' + id + '.json';
  f.write(path, {...receipt, command, exitCode: outcome === 'passed' ? 0 : 1, result: 'Observed ' + outcome});
  return {...receipt, source: proof(f.root, path)};
}

const status = f => JSON.parse(execFileSync(process.execPath, [workflowScript, 'checkpoint', 'T1'], {cwd: f.root}));

test('refresh CLI publishes saved evidence and returns JSON for the selected workspace', t => {
  const target = fixture(t);
  const other = fixture(t);
  target.write(roadPath, 'Malformed roadmap snapshot');
  const receipt = JSON.parse(execFileSync(process.execPath,
    [reviewScript, 'refresh', '--workdir', target.root, '--json'], {cwd: other.root}));

  assert.equal(receipt.path, join(target.root, '.hamon/review/index.html'));
  assert.equal(receipt.warningCount, 1);
  assert.ok(receipt.warnings[0].includes(roadPath));
  assert.ok(readFileSync(receipt.path, 'utf8').includes(receipt.warnings[0]));
  assert.equal(readFileSync(join(target.root, roadPath), 'utf8'), 'Malformed roadmap snapshot');
  assert.equal(existsSync(join(other.root, '.hamon')), false);
});

test('refresh CLI refuses to initialize an empty workspace', t => {
  const f = fixture(t);
  assert.throws(() => execFileSync(process.execPath, [reviewScript, 'refresh'], {cwd: f.root, stdio: 'pipe'}),
    error => error.status === 1 && /No existing \.hamon workspace/.test(String(error.stderr)));
  assert.equal(existsSync(join(f.root, '.hamon')), false);
});

test('candidate inspection is read-only and refresh writes only derived review files', t => {
  const f = fixture(t);
  git(f.root, '-c', 'user.name=Hamon', '-c', 'user.email=hamon@example.invalid', 'commit', '--allow-empty', '-qm', 'Fixture');
  const {current} = approvedCandidate(f);
  git(f.root, 'add', 'app.js');
  const sourcePaths = [roadmap.source, roadPath, mapPath, taskPath, workflow, 'app.js', '.git/index'];
  const snapshot = () => ({
    paths: readdirSync(join(f.root, '.hamon'), {recursive: true}).filter(path =>
      path !== 'review' && !path.startsWith('review/')).sort(),
    sources: sourcePaths.map(path => readFileSync(join(f.root, path))),
    refs: git(f.root, 'show-ref').toString(),
    head: git(f.root, 'rev-parse', 'HEAD').toString(),
  });
  const before = snapshot();
  const candidate = JSON.parse(execFileSync(process.execPath, [workflowScript, 'candidate', workflow], {cwd: f.root}));
  assert.equal(candidate.digest, current.digest);
  assert.equal(status(f).task.candidate, current.digest);
  assert.equal(status(f).task.stage, 'quality');
  assert.deepEqual(snapshot(), before);
  assert.equal(existsSync(join(f.root, '.hamon/review')), false);

  const receipt = JSON.parse(execFileSync(process.execPath, [reviewScript, 'refresh', '--json'], {cwd: f.root}));
  assert.equal(receipt.path, join(f.root, '.hamon/review/index.html'));
  assert.deepEqual(readdirSync(dirname(receipt.path)).sort(), ['index.html', 'layouts']);
  const presentation = embeddedSnapshot(readFileSync(receipt.path), 'review-presentation');
  assert.ok(presentation.layouts['roadmap:' + roadPath]);
  assert.ok(presentation.layouts['architecture:' + mapPath]);
  assert.deepEqual(snapshot(), before);
  assert.equal(status(f).task.stage, 'quality');
});

test('reports a verified handoff ahead of its checkpoint and an out-of-date review without promoting the task', async t => {
  const f = fixture(t);
  const {current} = approvedCandidate(f);
  checkpoint(f, {workflow, candidate: current.digest, owner: 'Mina'});
  f.write(checks, ['unit', 'smoke'].map(id => savedCheck(f, id, current.digest)));
  assert.equal(status(f).reviewSync.state, 'missing');
  await f.refresh();
  assert.equal(status(f).reviewSync.state, 'current');

  const handoff = '.hamon/evidence/workflow/T1-handoff.json';
  f.write(handoff, {workflow, checks, candidate: '0'.repeat(64)});
  assert.ok(!status(f).syncIssues?.some(issue => issue.kind === 'checkpoint'));
  f.write(handoff, {workflow, checks, candidate: current.digest});
  const before = readFileSync(join(f.root, taskPath));
  const interrupted = status(f);
  assert.equal(interrupted.task.stage, 'quality');
  assert.equal(interrupted.reviewSync.state, 'stale');
  assert.ok(interrupted.syncIssues.some(issue => issue.kind === 'checkpoint' &&
    issue.owner === 'Mina' && issue.evidence === handoff));
  assert.deepEqual(readFileSync(join(f.root, taskPath)), before);

  assert.ok((await f.refresh()).warnings.some(warning => warning.includes('checkpoint') && warning.includes(handoff)));
  assert.equal(status(f).reviewSync.state, 'current');
  checkpoint(f, {schemaVersion: 2, stage: 'done', status: 'done', workflow, candidate: current.digest, handoff});
  assert.equal(status(f).reviewSync.state, 'stale');
  assert.ok(!(await f.refresh()).warnings.some(warning => warning.includes(handoff)));
  assert.equal(status(f).reviewSync.state, 'current');
});

test('detects a changed underlying check proof even when the checkpoint and checks list are unchanged', async t => {
  const f = fixture(t);
  const {current} = approvedCandidate(f);
  f.write(checks, ['unit', 'smoke'].map(id => savedCheck(f, id, current.digest)));
  await f.refresh();
  const evidence = '.hamon/evidence/unit.json';
  f.write(evidence, {result: 'Overwritten observation'});
  const interrupted = status(f);
  assert.equal(interrupted.reviewSync.state, 'stale');
  assert.ok(interrupted.syncIssues.some(issue => issue.kind === 'evidence' && issue.path === evidence));
  assert.ok((await f.refresh()).warnings.some(warning => warning.includes(evidence)));
  assert.equal(status(f).reviewSync.state, 'current');

  f.write(checks, ['unit', 'smoke'].map(id => savedCheck(f, id, '0'.repeat(64))));
  assert.ok(status(f).syncIssues.some(issue => issue.path === checks && issue.message.includes('different candidate')));
});

test('quarantines malformed historical snapshots without losing either review history', async t => {
  const f = fixture(t);
  f.snapshot(roadPath, 'roadmap', roadmap);
  f.snapshot(mapPath, 'architecture', architecture);
  const badRoad = roadPath.replace('/R1/', '/R2/');
  const badRule = roadPath.replace('/R1/', '/R3/');
  const badMap = mapPath.replace('/M1/', '/M2/');
  f.snapshot(badRoad, 'roadmap', {...roadmap, version: 'R2', layers: [['UNKNOWN']]});
  f.snapshot(badRule, 'roadmap', {...roadmap, version: 'R3', gates: {approve: [], quality: {}}});
  f.snapshot(badMap, 'architecture', {...architecture, changes: [{status: 'added'}], coverage: null});
  const data = await f.refresh();
  assert.deepEqual(data.roadmap.map(item => item.id), [roadPath]);
  assert.deepEqual(data.architecture.map(item => item.id), [mapPath]);
  for (const path of [badRoad, badRule, badMap]) assert.ok(data.warnings.some(warning => warning.includes(path)));
});

test('projects the current structured task checkpoint before a roadmap or architecture snapshot exists', async t => {
  const f = fixture(t);
  checkpoint(f, {stage: 'implementation', status: 'blocked', owner: 'Mina', next: 'Restore fixture', blocker: 'Fixture is down',
    workflow, privateNotes: 'A field outside the supported checkpoint contract'});
  f.write('.hamon/delivery/tasks/T2.md', '# Only prose\nQuality passed');
  const {currentTask, checkpointInputs} = await f.refresh();
  assert.equal(currentTask.id, 'T1');
  assert.equal(currentTask.path, taskPath);
  assert.equal(currentTask.stage, 'implementation');
  assert.equal(currentTask.status, 'blocked');
  assert.equal(currentTask.owner, 'Mina');
  assert.equal(currentTask.next, 'Restore fixture');
  assert.equal(currentTask.blocker, 'Fixture is down');
  assert.equal(currentTask.revision, undefined);
  assert.deepEqual(currentTask.record, {
    schemaVersion: 1, id: 'T1', path: taskPath, stage: 'implementation', status: 'blocked',
    owner: 'Mina', next: 'Restore fixture', blocker: 'Fixture is down', workflow,
    inputDigest: checkpointInputs.T1,
  });
  assert.match(currentTask.record.inputDigest,/^[0-9a-f]{64}$/);
});

test('does not guess between active checkpoints or interpret prose as a persisted decision', async t => {
  const f = fixture(t);
  checkpoint(f, {});
  checkpoint(f, {}, '.hamon/delivery/tasks/T2.md');
  f.write('.hamon/delivery/tasks/T3.md', '# Prose only\nQuality approved');
  const {currentTask, warnings} = await f.refresh();
  assert.equal(currentTask, null);
  assert.ok(warnings.some(warning => warning.includes('T1') && warning.includes('T2')));
  f.write('.hamon/runtime/guardrail.json', {task: 'T2'});
  assert.equal((await f.refresh()).currentTask.id, 'T2');
});

test('shows missing, failed and unverified check results before handoff', async t => {
  const f = fixture(t);
  const {current} = approvedCandidate(f);
  let [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Pending');
  assert.deepEqual(snapshot.testCases.map(item => [item.name, item.status]), [['unit', 'Pending'], ['smoke', 'Pending']]);

  f.write(checks, [savedCheck(f, 'unit', current.digest, 'failed'), savedCheck(f, 'smoke', current.digest, 'passed', 'another command')]);
  [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Failed');
  assert.deepEqual(snapshot.testCases.map(item => [item.name, item.status]), [['unit', 'Failed'], ['smoke', 'Unverified']]);
  assert.equal(snapshot.qualityDecision, undefined);
  assert.equal(snapshot.handoff, undefined);
});

test('separates verified checks, an explicit human Quality decision, and the Git handoff', async t => {
  const f = fixture(t);
  const {record, current} = approvedCandidate(f);
  f.write(checks, ['unit', 'smoke'].map(id => savedCheck(f, id, current.digest)));
  let [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Checks verified');
  assert.equal(snapshot.finalQualityVerified, true);
  assert.equal(snapshot.approvalState, 'current');
  assert.equal(snapshot.status, 'Passed');
  assert.equal(snapshot.qualityDecision, undefined);
  assert.deepEqual(snapshot.testCases.map(item => item.status), ['Passed', 'Passed']);

  const path = '.hamon/evidence/workflow/T1-quality-decision.json';
  const decision = {task: 'T1', workflow, candidate: current.digest, termsSha256: record.plan.approval.termsSha256,
    planSha256: record.plan.source.sha256, outcome: 'approved', by: 'Mina', reference: 'review/quality'};
  f.write(path, {...decision, termsSha256: 'b'.repeat(64)});
  checkpoint(f, {workflow, candidate: current.digest, qualityDecision: proof(f.root, path)});
  [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Checks verified');
  assert.equal(snapshot.approvalState, undefined);
  assert.equal(snapshot.qualityDecision, undefined);

  f.write(path, {...decision, planSha256: 'b'.repeat(64)});
  checkpoint(f, {workflow, candidate: current.digest, qualityDecision: proof(f.root, path)});
  [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Checks verified');
  assert.equal(snapshot.qualityDecision, undefined);

  f.write(path, decision);
  checkpoint(f, {workflow, candidate: current.digest, qualityDecision: proof(f.root, path)});
  [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Approved');
  assert.deepEqual(snapshot.qualityDecision, {outcome: 'approved', by: 'Mina', reference: 'review/quality'});
  assert.equal(snapshot.handoff, undefined);

  f.write('.hamon/evidence/workflow/T1-handoff.json', {workflow, checks, candidate: current.digest});
  [snapshot] = (await f.refresh()).architecture;
  assert.equal(snapshot.qualityStatus, 'Approved');
  assert.equal(snapshot.handoff, 'local worktree');
  assert.equal(snapshot.status, 'Handed off');
});

test('marks verified checks as stale for a changed candidate rather than inheriting a pass', async t => {
  const f = fixture(t);
  const {current} = approvedCandidate(f);
  f.write(checks, ['unit', 'smoke'].map(id => savedCheck(f, id, current.digest)));
  f.write('app.js', 'export const enabled = false;');
  const data = await f.refresh();
  const [snapshot] = data.architecture;
  assert.equal(snapshot.qualityStatus, 'Stale evidence');
  assert.deepEqual(snapshot.testCases.map(item => item.status), ['Stale', 'Stale']);
  assert.equal(snapshot.handoff, undefined);
});
