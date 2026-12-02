import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const workflow = new URL('../scripts/workflow.mjs', import.meta.url);
const buildRoadmap = new URL('../subskills/overdrive-review/scripts/build-roadmap.mjs', import.meta.url);
const refresh = new URL('../scripts/workspace-review.mjs', import.meta.url);
const guardrail = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));
const path = '.overdrive/evidence/workflow/T1.json';
const revisedPath = '.overdrive/evidence/workflow/T1-P2.json';
const rule = {title: 'Review', applies: 'Before delivery', pass: '1/1 checks',
  evidence: 'Saved result', decider: 'Owner', onFail: 'Revise'};

function fixture(t, {git = true} = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-review-gates-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const node = (script, ...args) => execFileSync(process.execPath, [fileURLToPath(script), ...args],
    {cwd, encoding: 'utf8', stdio: 'pipe'});
  const run = (...args) => JSON.parse(node(workflow, ...args));
  function write(path, data) {
    mkdirSync(dirname(join(cwd, path)), {recursive: true});
    writeFileSync(join(cwd, path), typeof data === 'string' ? data : JSON.stringify(data));
  }
  if (git) execFileSync('git', ['init', '-q', '--template='], {cwd, stdio: 'pipe'});
  write('scope.json', ['docs']);
  write('plan.md', '# Plan\n');
  write('.overdrive/guardrail-policy.json', {required: true, test_patterns: ['docs/*-test.md'], production_patterns: ['src/**']});
  const task = (id, overrides = {}) => ({id, title: id, summary: 'Report fixture', owner: 'Owner', priority: 'normal',
    status: 'ready', dependencies: [], acceptance: ['Verify report'], ...overrides});
  function draft(version, round, tasks = [task('T1')], group = 'reports', {legacy = false, projected = tasks, paperOnly} = {}) {
    const sourcePath = group + '-' + version + '.md';
    const model = {title: 'Reports', summary: 'Draft ' + round, version,
      state: 'proposed', git: {endpoint: 'local worktree', state: 'proposed'}, scope: {in: ['Reports'], out: []},
      tasks, decisions: [], gates: {approve: [rule], quality: [rule]}, paperOnly};
    write(sourcePath, '# Report draft ' + round + '\n' + (legacy ? '' :
      '\n```overdrive-roadmap\n' + JSON.stringify(model) + '\n```\n'));
    const source = run('proof', sourcePath);
    const artifactPath = '.overdrive/evidence/roadmap-review/' + group + '/' + version + '-draft-' + round + '/index.html';
    write('roadmap.json', {...model, source: sourcePath, sourceProof: source, tasks: projected});
    node(buildRoadmap, 'roadmap.json', artifactPath);
    const artifact = run('proof', artifactPath);
    const approval = {by: 'Owner', reference: 'Human decision ' + version, sha256: source.sha256, artifactSha256: artifact.sha256};
    return {id: version, source, artifact, approval};
  }
  function accept(road) {
    write('decision.json', road.approval);
    return run('roadmap-accept', road.artifact.path, 'decision.json').acceptance;
  }
  function approve(roadmap, file = path) {
    const source = run('proof', 'plan.md');
    const record = {schemaVersion: 2, task: 'T1', roadmap, inventory: run('capture', 'scope.json'),
      plan: {id: file === path ? 'P1' : 'P2', source, endpoint: 'local worktree', scope: ['docs'],
        approval: {by: 'Owner', reference: 'Human plan decision', sha256: source.sha256, roadmapSha256: roadmap.source.sha256}},
      quality: {checks: ['review'], verifiers: {review: {reviewer: 'Owner'}},
        testPaths: [], productionPaths: [], nonCodePaths: ['docs']}};
    write(file, record);
    record.plan.approval.termsSha256 = run('terms', file).sha256;
    write(file, record);
    return record;
  }
  function checkpoint(values, id = 'T1') {
    write('.overdrive/tasks/' + id + '.md', '```overdrive-checkpoint\n' +
      JSON.stringify({schemaVersion: 1, stage: 'implementation', status: 'in-progress', ...values}) + '\n```\n');
  }
  function view() {
    node(refresh);
    return JSON.parse(readFileSync(join(cwd, '.overdrive/review/index.html'), 'utf8')
      .match(/id="review-data">([^]*?)<\/script>/)[1]);
  }
  function attemptEdit() {
    const input = JSON.stringify({hook_event_name: 'PreToolUse', tool_name: 'apply_patch', cwd,
      tool_input: {command: '*** Begin Patch\n*** Add File: docs/example-test.md\n+# Test\n*** End Patch'}});
    return JSON.parse(execFileSync('python3', ['-B', guardrail], {cwd, input, stdio: 'pipe', encoding: 'utf8'}));
  }
  return {run, write, task, draft, accept, approve, checkpoint, view, attemptEdit};
}

test('a planning pause stops old approval, activation, and candidate verification', t => {
  const f = fixture(t);
  f.approve(f.draft('R1', 1));
  f.checkpoint({workflow: path, stage: 'plan', status: 'blocked', blocker: 'Awaiting the amended plan'});
  for (const command of ['approval', 'activate', 'candidate']) {
    assert.throws(() => f.run(command, path), /delivery.*paused/i);
  }
  const [plan] = f.view().plan;
  assert.equal(plan.status, 'Approved');
  assert.equal(plan.readiness, 'Blocked');
  assert.equal(plan.readinessReason, 'Awaiting the amended plan');
});

test('paper-only roadmap and plan terms prevent delivery until exact promotion', t => {
  const f = fixture(t);
  const paper = f.draft('R1', 1, [f.task('T1', {status: 'proposed'})], 'reports', {paperOnly: true});
  f.accept(paper);
  f.approve(paper);
  assert.equal(f.view().roadmap[0].paperOnly, true);
  assert.throws(() => f.run('approval', path), /paper-only roadmap/i);
  const delivery = f.draft('R2', 1);
  const acceptance = f.accept(delivery);
  const record = f.approve(delivery, revisedPath);
  record.plan.paperOnly = true;
  f.write(revisedPath, record);
  const paperTerms = f.run('terms', revisedPath).sha256;
  assert.notEqual(paperTerms, record.plan.approval.termsSha256);
  record.plan.approval.termsSha256 = paperTerms;
  f.write(revisedPath, record);
  f.checkpoint({workflow: revisedPath, roadmap: acceptance, stage: 'plan', status: 'pending'});
  assert.equal(f.view().plan.find(plan => plan.id === revisedPath).readiness, 'Paper-only');
  assert.throws(() => f.run('approval', revisedPath), /paper-only plan/i);
  delete record.plan.paperOnly;
  f.write(revisedPath, record);
  assert.throws(() => f.run('approval', revisedPath), /stale approval/i);
  record.plan.approval.termsSha256 = f.run('terms', revisedPath).sha256;
  f.write(revisedPath, record);
  assert.equal(f.run('approval', revisedPath).plan, 'P2');
  assert.equal(f.view().plan.find(plan => plan.id === revisedPath).readiness, 'Ready to implement');
});

test('roadmap acceptance is visible before planning and clears earlier draft rounds from the review queue', t => {
  const f = fixture(t, {git: false});
  const first = f.draft('R1', 1);
  const second = f.draft('R1', 2);
  const acceptance = f.accept(second);
  assert.deepEqual(f.accept(second), acceptance);
  const view = f.view();
  assert.equal(view.governingRoadmap, second.artifact.path);
  assert.deepEqual(view.roadmap.map(({id, version, status}) => [id, version, status]), [
    [second.artifact.path, 'R1', 'Accepted'],
    [first.artifact.path, 'R1', 'Superseded draft'],
  ]);
  f.write('decision.json', {...second.approval, artifactSha256: first.artifact.sha256});
  assert.throws(() => f.run('roadmap-accept', second.artifact.path, 'decision.json'), /stale roadmap artifact approval/i);
});

test('roadmap acceptance requires the exact round in the shared Review UI', t => {
  const f = fixture(t, {git: false});
  const road = f.draft('R1', 1);
  f.write('.overdrive/review/index.html', '<h1>Old generated page</h1>');
  assert.throws(() => f.accept(road), /Review UI.*Roadmap/i);
  assert.equal(f.view().roadmap[0].status, 'Draft');
  assert.ok(f.accept(road).path.endsWith('R1-approval.json'));
});

test('a roadmap approval requires a canonical model and rejects divergent projected criteria', t => {
  const f = fixture(t, {git: false});
  const task = f.task('T1');
  assert.throws(() => f.draft('R1', 1, [task], 'reports', {
    projected: [{...task, acceptance: ['Permit incomplete reports']}],
  }), /does not match.*roadmap/i);
  const legacy = f.draft('R1', 2, [task], 'reports', {legacy: true});
  assert.throws(() => f.accept(legacy), /canonical.*roadmap/i);
});

test('accepted amendment scope binds the checkpoint until the amended plan is approved', t => {
  const f = fixture(t);
  const old = f.draft('R1', 1);
  f.approve(old);
  f.checkpoint({workflow: path});
  assert.equal(f.run('approval', path).plan, 'P1');
  f.run('activate', path);
  assert.notEqual(f.attemptEdit().hookSpecificOutput?.permissionDecision, 'deny');
  const road = f.draft('R2', 1);
  const acceptance = f.accept(road);
  assert.equal(f.run('approval', path).plan, 'P1');
  f.checkpoint({workflow: path, roadmap: acceptance, stage: 'plan'});
  assert.throws(() => f.run('approval', path), /checkpoint.*roadmap.*R2/i);
  assert.match(f.attemptEdit().hookSpecificOutput.permissionDecisionReason, /checkpoint.*roadmap.*R2/i);
  assert.equal(f.view().governingRoadmap, road.artifact.path);
  f.approve(road, revisedPath);
  f.checkpoint({workflow: revisedPath, roadmap: acceptance});
  assert.equal(f.run('approval', revisedPath).plan, 'P2');
});

test('checkpoint lists ready tasks without saved checkpoints and leaves unresolved dependencies out', t => {
  const f = fixture(t);
  const road = f.draft('R1', 1, [f.task('T1'), f.task('T2', {dependencies: ['T1']}),
    f.task('T3', {status: 'blocked'}), f.task('T4'), f.task('T5'),
    f.task('T6', {status: 'proposed', dependencies: ['T1']})]);
  f.approve(road);
  f.checkpoint({stage: 'done', status: 'done'}, 'T4');
  const result = f.run('checkpoint');
  assert.deepEqual(result.ready, ['T1', 'T5']);
  assert.equal(result.readyCount, 2);
  assert.deepEqual(result.unfinished, ['T4']);
  assert.deepEqual(result.unmetPrerequisites, [{task: 'T2', prerequisites: ['T1']}]);
  assert.deepEqual(result.awaitingRoadmapDecision, ['T6']);
  assert.equal(f.run('checkpoint', 'T4').handoff.state, 'unverified');
  const {digest: candidate} = f.run('candidate', path);
  const check = {id: 'review', candidate, outcome: 'passed', reference: 'result.json'};
  f.write(check.reference, {...check, reviewer: 'Owner', result: 'Review checklist passed'});
  f.write('checks.json', [{...check, source: f.run('proof', check.reference)}]);
  f.write('.overdrive/evidence/workflow/T1-handoff.json', {workflow: path, candidate, checks: 'checks.json'});
  const afterHandoff = f.run('checkpoint');
  assert.deepEqual(afterHandoff.ready, ['T2', 'T5']);
  assert.deepEqual(afterHandoff.awaitingRoadmapDecision, ['T6']);
  const amendment = f.draft('R2', 1, [f.task('T1', {status: 'done'}), f.task('T2', {dependencies: ['T1']})]);
  const amendedAcceptance = f.accept(amendment);
  assert.deepEqual(f.run('checkpoint').carryForward, [{task: 'T2', prerequisites: ['T1']}]);
  f.accept(f.draft('R1', 1, [f.task('T6')], 'another'));
  const ambiguous = f.run('checkpoint');
  assert.deepEqual(ambiguous.ready, []);
  assert.match(ambiguous.warnings.join(' '), /multiple accepted roadmap streams/i);
  f.checkpoint({schemaVersion: 2, stage: 'plan', status: 'paused', roadmap: amendedAcceptance,
    owner: 'Owner', next: 'Review reuse of T1'}, 'T2');
  assert.deepEqual(f.run('checkpoint').carryForward, [{task: 'T2', prerequisites: ['T1']}]);
});

test('Quality and handoff block an open finding until disposition is verified for the exact candidate', t => {
  const f = fixture(t);
  const record = f.approve(f.draft('R1', 1));
  const {digest: candidate} = f.run('candidate', path);
  const check = {id: 'review', candidate, outcome: 'passed', reference: 'result.json'};
  f.write(check.reference, {...check, reviewer: 'Owner', result: 'Review checklist passed'});
  f.write('checks.json', [{...check, source: f.run('proof', check.reference)}]);
  const state = {workflow: path, candidate, stage: 'quality'};
  f.checkpoint({...state, status: 'blocked', blocker: 'A candidate finding is still open'});
  const quality = () => f.run('quality', path, 'checks.json');
  assert.throws(quality, /blocking Quality checkpoint/i);
  function findings(disposition, revision = candidate) {
    f.write('findings.json', {task: 'T1', workflow: path, candidate: revision,
      planSha256: record.plan.source.sha256, termsSha256: record.plan.approval.termsSha256,
      findings: [{id: 'F1', blocking: true, disposition, reference: 'review/F1'}]});
    const source = f.run('proof', 'findings.json');
    f.checkpoint({...state, findings: source});
    return source;
  }
  findings('open');
  assert.throws(quality, /blocking.*F1/i);
  findings('fixed', '0'.repeat(64));
  assert.throws(quality, /findings.*candidate/i);
  const resolved = findings('fixed');
  assert.equal(quality().ready, true);
  f.checkpoint({...state, status: 'paused', blocker: 'Partner review pending', findings: resolved});
  assert.throws(quality, /blocking Quality checkpoint.*Partner review pending/i);
  f.checkpoint({...state, findings: resolved});
  const handoff = {workflow: path, candidate, checks: 'checks.json'};
  f.write('handoff.json', handoff);
  assert.throws(() => f.run('handoff', 'handoff.json'), /missing.*findings/i);
  f.write('handoff.json', {...handoff, findings: resolved});
  assert.equal(f.run('handoff', 'handoff.json').completed, true);
});
