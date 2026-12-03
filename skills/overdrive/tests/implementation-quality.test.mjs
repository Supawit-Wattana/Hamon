import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { reviewedTermsDigest } from '../scripts/evidence.mjs';

const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const roadmap = fileURLToPath(new URL('../subskills/overdrive-review/scripts/build-roadmap.mjs', import.meta.url));
const refresh = fileURLToPath(new URL('../scripts/workspace-review.mjs', import.meta.url));
const reviewPage = '.overdrive/review/index.html';
const baseRule = {title: 'Verify delivery', applies: 'Before delivery', pass: '1/1 approvals or checks',
  evidence: 'Saved result', decider: 'Owner', onFail: 'Return to implementation'};

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-implementation-quality-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const exec = (cmd, ...args) => execFileSync(cmd, args, {cwd, encoding: 'utf8', stdio: 'pipe'});
  const node = (file, ...args) => exec(process.execPath, file, ...args);
  const run = (...args) => JSON.parse(node(workflow, ...args));
  function write(path, value) {
    mkdirSync(dirname(join(cwd, path)), {recursive: true});
    writeFileSync(join(cwd, path), typeof value === 'string' ? value : JSON.stringify(value));
  }
  exec('git', 'init', '-q', '--template=');
  write('roadmap.md', '# Export roadmap\n');
  write('plan.md', '# Export plan\n');
  write('tests/baseline.test.mjs', '// approved baseline test\n');
  write('src/export.mjs', 'export const csv = () => "";\n');
  const scope = ['tests', 'src'];
  write('scope.json', scope);
  const source = run('proof', 'roadmap.md');
  const task = id => ({id, title: id, summary: 'Export fixture', owner: 'Owner', priority: 'normal',
    status: 'ready', dependencies: [], acceptance: ['Verify export']});
  const rules = [
    {...baseRule, id: 'preserve-tests', tasks: [], enforceAt: 'test-first', guardrail: 'protected-tests'},
    {...baseRule, id: 'csv-scenarios', tasks: ['T1'], enforceAt: 'implementation-exit'},
    {...baseRule, id: 'review', tasks: ['T1'], enforceAt: 'quality-gate'},
    {...baseRule, id: 'other-task', tasks: ['T2'], enforceAt: 'implementation-exit'},
  ];
  const model = {
    title: 'Exports', summary: 'Verify exports', version: 'R1', source: 'roadmap.md', sourceProof: source, state: 'proposed',
    git: {endpoint: 'local worktree', state: 'proposed'}, scope: {in: ['Exports'], out: []},
    tasks: [task('T1'), task('T2')], decisions: [], gates: {approve: [baseRule], quality: rules},
  };
  function freeze(rules, output) {
    write('roadmap.json', {...model, gates: {approve: [baseRule], quality: rules}});
    node(roadmap, 'roadmap.json', output);
    return run('proof', output);
  }
  const artifact = freeze(rules, 'roadmap.html');
  const plan = run('proof', 'plan.md');
  const record = {schemaVersion: 2, task: 'T1', inventory: run('capture', 'scope.json'),
    roadmap: {id: 'R1', source, artifact, approval: {by: 'Owner', reference: 'fixture road review',
      sha256: source.sha256, artifactSha256: artifact.sha256}},
    plan: {id: 'P1', source: plan, endpoint: 'local worktree', scope, approval: {
      by: 'Owner', reference: 'fixture plan review', sha256: plan.sha256, roadmapSha256: source.sha256}},
    quality: {checks: ['csv-scenarios', 'review'], verifiers: {
      'csv-scenarios': {command: 'node --test'}, review: {reviewer: 'Owner'},
    }, testPaths: ['tests'], productionPaths: ['src']}};
  const save = () => write('receipt.json', record);
  const terms = () => reviewedTermsDigest(cwd, record);
  const approve = () => {
    save();
    record.plan.approval.termsSha256 = record.schemaVersion === 5 ? run('terms', 'receipt.json').sha256 : terms();
    save();
  };
  return {run, node, write, read: path => readFileSync(join(cwd, path), 'utf8'), record, save, approve, terms, freeze, rules};
}

test('binds each task’s accepted Quality timing to its plan and requires a local exit verifier', t => {
  const f = fixture(t);
  delete f.record.quality.verifiers['csv-scenarios'];
  f.record.quality.checks = ['review'];
  f.save();
  assert.throws(f.terms, /missing required Quality check.*csv-scenarios/i);
  f.record.quality.checks.unshift('csv-scenarios');
  f.record.quality.verifiers['csv-scenarios'] = {job: 'hosted job'};
  f.save();
  assert.throws(f.terms, /csv-scenarios.*local command/i);
  f.record.quality.verifiers['csv-scenarios'] = {command: 'node --test'};
  f.approve();
  assert.deepEqual(f.run('approval', 'receipt.json').implementationChecks, ['csv-scenarios']);

  const changed = f.rules.map(rule => rule.id === 'csv-scenarios' ?
    {...rule, enforceAt: 'quality-gate'} : rule);
  const artifact = f.freeze(changed, 'replaced-roadmap.html');
  f.record.roadmap.artifact = artifact;
  f.record.roadmap.approval.artifactSha256 = artifact.sha256;
  f.save();
  assert.throws(() => f.run('approval', 'receipt.json'), /stale approval/i);
});

test('blocks implementation exit on missing, failed or stale local checks and keeps final review required', t => {
  const f = fixture(t);
  f.approve();
  const exit = () => f.run('implementation-exit', 'receipt.json', 'checks.json');
  f.write('tests/csv.test.mjs', '// fixture\n');
  const {digest} = f.run('candidate', 'receipt.json');
  const local = {id: 'csv-scenarios', candidate: digest, outcome: 'passed', reference: 'local.json'};
  f.write('local.json', {...local, command: 'node --test', exitCode: 0, result: '4/4 scenarios passed'});
  const passing = {...local, source: f.run('proof', 'local.json')};
  f.write('checks.json', []);
  assert.throws(exit, /missing.*csv-scenarios/i);
  f.write('checks.json', [{...passing, outcome: 'failed'}]);
  assert.throws(exit, /failed.*csv-scenarios/i);
  f.write('checks.json', [passing]);
  assert.deepEqual(exit(), {ready: true, candidate: digest, view: 'worktree', checks: ['csv-scenarios']});
  assert.throws(() => f.run('quality', 'receipt.json', 'checks.json', 'worktree'), /missing.*review/i);

  const review = {id: 'review', candidate: digest, outcome: 'passed', reference: 'review.json'};
  f.write('review.json', {...review, reviewer: 'Owner', result: 'Confirmed requirements'});
  f.write('checks.json', [passing, {...review, source: f.run('proof', 'review.json')}]);
  assert.equal(f.run('quality', 'receipt.json', 'checks.json', 'worktree').candidate, digest);
  f.write('tests/csv.test.mjs', '// revised fixture\n');
  assert.throws(exit, /stale.*csv-scenarios/i);
});

test('roadmap review rejects incomplete timing and unknown task selectors', t => {
  const f = fixture(t);
  assert.throws(() => f.freeze([f.rules[0], baseRule], 'invalid.html'), /quality rule ID/i);
  assert.throws(() => f.freeze([{...f.rules[1], tasks: ['UNKNOWN']}], 'invalid.html'), /unknown task/i);
  assert.throws(() => f.freeze([{...f.rules[0], guardrail: undefined}], 'invalid.html'), /test-first guardrail/i);
});

test('passing local checks cannot waive protected tests or RED at implementation exit', t => {
  const f = fixture(t);
  f.approve();
  function verifyExit() {
    const {digest} = f.run('candidate', 'receipt.json');
    const result = {id: 'csv-scenarios', candidate: digest, outcome: 'passed', reference: 'local.json'};
    f.write('local.json', {...result, command: 'node --test', exitCode: 0, result: '4/4 scenarios passed'});
    f.write('checks.json', [{...result, source: f.run('proof', 'local.json')}]);
    return f.run('implementation-exit', 'receipt.json', 'checks.json');
  }
  f.write('tests/baseline.test.mjs', '// weakened test\n');
  assert.throws(verifyExit, /correction for existing test/i);
  f.write('tests/baseline.test.mjs', '// approved baseline test\n');
  f.write('src/export.mjs', 'export const csv = () => "modified";\n');
  assert.throws(verifyExit, /missing or stale failing-test evidence/i);
});

test('a current human request for changes blocks Quality and an otherwise valid handoff', t => {
  const f = fixture(t);
  f.approve();
  const workflowPath = '.overdrive/evidence/workflow/T1.json';
  f.write(workflowPath, f.record);
  const {digest: candidate} = f.run('candidate', workflowPath);
  const local = {id: 'csv-scenarios', candidate, outcome: 'passed', reference: 'local.json'};
  f.write(local.reference, {...local, command: 'node --test', exitCode: 0, result: '4/4 scenarios passed'});
  const review = {id: 'review', candidate, outcome: 'passed', reference: 'review.json'};
  f.write(review.reference, {...review, reviewer: 'Owner', result: 'Verified the review checklist'});
  const checks = 'checks.json';
  f.write(checks, [local, review].map(item => ({...item, source: f.run('proof', item.reference)})));
  const receipt = {workflow: workflowPath, checks, candidate};
  f.write('handoff.json', receipt);
  assert.equal(f.run('handoff', 'handoff.json').completed, true);

  const planSha256 = f.record.plan.source.sha256;
  const termsSha256 = f.record.plan.approval.termsSha256;
  const saveDecision = (outcome, reference) => {
    f.write(reference, {task: 'T1', workflow: workflowPath, candidate, planSha256, termsSha256,
      outcome, by: 'Owner', reference: 'Fixture human decision'});
    return f.run('proof', reference);
  };
  const archivedApproval = saveDecision('approved', 'approval.json');
  const currentRejection = saveDecision('changes-requested', 'rejection.json');
  const checkpoint = {schemaVersion: 1, stage: 'quality', status: 'blocked',
    workflow: workflowPath, candidate, qualityDecision: currentRejection};
  f.write('.overdrive/tasks/T1.md', '```overdrive-checkpoint\n' + JSON.stringify(checkpoint) + '\n```\n');
  f.write('handoff.json', {...receipt, qualityDecision: archivedApproval});
  assert.throws(() => f.run('quality', workflowPath, checks), /changes requested/i);
  assert.throws(() => f.run('handoff', 'handoff.json'), /changes requested/i);
  assert.deepEqual(f.run('checkpoint', 'T1').qualityDecision, {outcome: 'changes-requested',
    by: 'Owner', reference: 'Fixture human decision'});
});

test('new delivery requires exact Plan, Blueprint and candidate Review UI evidence before handoff', t => {
  const f = fixture(t);
  f.record.schemaVersion = 5;
  f.record.roadmap.artifact = f.freeze(f.rules, '.overdrive/evidence/roadmap-review/reports/R1/index.html');
  f.record.roadmap.approval.artifactSha256 = f.record.roadmap.artifact.sha256;
  f.record.quality.productionPaths = [];
  f.record.quality.nonCodePaths = ['src'];
  f.record.quality.decisionBy = 'Owner';
  f.approve();
  const workflowPath = '.overdrive/evidence/workflow/T1.json';
  const checks = '.overdrive/evidence/workflow/T1-checks.json';
  const arch = fileURLToPath(new URL('../subskills/overdrive-review/scripts/build-architecture.mjs', import.meta.url));
  f.write(workflowPath, f.record);
  assert.throws(() => f.run('approval', workflowPath), /Review UI.*Plan/i);
  f.write('.overdrive/guardrail-policy.json', {required: true, test_patterns: ['tests/**'], production_patterns: ['src/**']});
  assert.throws(() => f.run('activate', workflowPath), /Review UI.*Plan/i);
  f.node(refresh);
  assert.equal(f.run('approval', workflowPath).implementationMap, false);
  assert.equal(f.run('activate', workflowPath).task, 'T1');
  f.run('release', workflowPath);
  f.write('plan.md', '# Revised export plan\n');
  f.record.plan.source = f.run('proof', 'plan.md');
  f.record.plan.approval.sha256 = f.record.plan.source.sha256;
  f.approve();
  f.write(workflowPath, f.record);
  assert.throws(() => f.run('approval', workflowPath), /Review UI.*Plan/i);
  f.node(refresh);
  const planPage = f.read(reviewPage);
  assert.throws(() => f.run('implementation-exit', workflowPath), /implementation map/i);
  const model = {task: 'T1', plan: 'P1', workflow: workflowPath, title: 'Export',
    summary: 'Export rows', nodes: [
      {id: 'export', kind: 'component', title: 'Export', summary: 'Export surface'},
      {id: 'src', kind: 'file', component: 'export', path: 'src/export.mjs',
        title: 'Export function', summary: 'Serialize export rows'},
    ], edges: [], entryPoints: ['export'], coverage: ['Export']};
  f.write('map.json', model);
  const mapPath = / at .*?(\.overdrive\/evidence\/architecture-review\/[^\n]+\/index\.html)/.exec(
    f.node(arch, '--implementation', 'map.json'))[1];
  f.record.architecture = {implementation: f.run('proof', mapPath)};
  f.write(workflowPath, f.record);
  f.write(reviewPage, planPage);
  assert.throws(() => f.run('approval', workflowPath), /Review UI.*Blueprint/i);
  f.node(refresh);
  assert.equal(f.run('approval', workflowPath).implementationMap, true);
  f.write('tests/new.mjs', '// new coverage fixture\n');
  assert.throws(() => f.node(arch, '--implementation', 'map.json'), /before.*edit/i);
  const {digest: candidate} = f.run('candidate', workflowPath);
  const local = {id: 'csv-scenarios', candidate, outcome: 'passed', reference: 'local.json'};
  f.write(local.reference, {...local, command: 'node --test', exitCode: 0, result: '4/4 scenarios passed'});
  const review = {id: 'review', candidate, outcome: 'passed', reference: 'review.json'};
  f.write(review.reference, {...review, reviewer: 'Owner', result: 'Verified the review checklist'});
  f.write(checks, [local, review].map(item => ({...item, source: f.run('proof', item.reference)})));
  assert.equal(f.run('implementation-exit', workflowPath, checks).ready, true);
  assert.throws(() => f.run('quality', workflowPath, checks), /candidate architecture review/i);
  const taskFile = '.overdrive/tasks/T1.md';
  const reviewing = {schemaVersion: 3, stage: 'review', status: 'in-progress', workflow: workflowPath, candidate, checks};
  f.write(taskFile, '```overdrive-checkpoint\n' + JSON.stringify({...reviewing, stage: 'implementation'}) + '\n```\n');
  f.write('transition.json', {expected: f.run('proof', taskFile).sha256, checkpoint: reviewing});
  const enterReview = () => f.run('save-checkpoint', 'T1', 'transition.json');
  assert.throws(enterReview, /candidate architecture review/i);
  const blueprintPage = f.read(reviewPage);
  const candidatePath = '.overdrive/evidence/architecture-review/T1/candidate/index.html';
  f.write('map.json', {...model, changes: [{path: 'tests/new.mjs', status: 'added'}],
    nodes: [...model.nodes, {id: 'test', kind: 'file', component: 'export', path: 'tests/new.mjs',
      title: 'Export regression', summary: 'Exercise the public entry point'}]});
  f.node(arch, 'map.json', candidatePath);
  f.record.architecture.candidate = f.run('proof', candidatePath);
  f.write(workflowPath, f.record);
  f.write(reviewPage, blueprintPage);
  assert.throws(enterReview, /Review UI.*candidate/i);
  f.node(refresh);
  assert.equal(enterReview().stage, 'review');
  assert.throws(() => f.run('quality', workflowPath, checks), /missing.*findings/i);
  const findingsPath = '.overdrive/evidence/workflow/T1-findings.json';
  f.write(findingsPath, {task: 'T1', workflow: workflowPath, candidate,
    planSha256: f.record.plan.source.sha256, termsSha256: f.record.plan.approval.termsSha256, findings: []});
  const findings = f.run('proof', findingsPath);
  const checkpoint = {schemaVersion: 2, stage: 'quality', status: 'in-progress',
    workflow: workflowPath, candidate, checks, findings};
  const saveCheckpoint = value => f.write('.overdrive/tasks/T1.md',
    '```overdrive-checkpoint\n' + JSON.stringify(value) + '\n```\n');
  saveCheckpoint(checkpoint);
  const progress = f.run('checkpoint', 'T1').progress;
  assert.equal(progress.blueprint.state, 'verified');
  assert.equal(progress.implementationExit.state, 'verified');
  assert.equal(progress.candidateReview.state, 'verified');
  assert.throws(() => f.run('quality', workflowPath, checks), /missing.*Quality decision/i);
  const decisionPath = '.overdrive/evidence/workflow/T1-decision.json';
  f.write(decisionPath, {task: 'T1', workflow: workflowPath, candidate,
    planSha256: f.record.plan.source.sha256, termsSha256: f.record.plan.approval.termsSha256,
    outcome: 'approved', by: 'Owner', reference: 'Fixture approval of the candidate'});
  const qualityDecision = f.run('proof', decisionPath);
  saveCheckpoint({...checkpoint, qualityDecision});
  f.write(reviewPage, blueprintPage);
  assert.throws(() => f.run('quality', workflowPath, checks), /Review UI.*candidate/i);
  f.node(refresh);
  assert.equal(f.run('quality', workflowPath, checks).ready, true);
  saveCheckpoint({...checkpoint, qualityDecision, next: 'Resume with the exact review'});
  assert.throws(() => f.run('quality', workflowPath, checks), /Review UI.*stale.*candidate checkpoint/i);
  f.node(refresh);
  assert.equal(f.run('quality', workflowPath, checks).ready, true);
  const handoff = {workflow: workflowPath, checks, candidate};
  f.write('handoff.json', handoff);
  assert.throws(() => f.run('handoff', 'handoff.json'), /missing.*findings/i);
  f.write('handoff.json', {...handoff, findings});
  assert.throws(() => f.run('handoff', 'handoff.json'), /missing.*Quality decision/i);
  const handoffPath = '.overdrive/evidence/workflow/T1-handoff.json';
  f.write(handoffPath, {...handoff, findings, qualityDecision});
  saveCheckpoint({...checkpoint, qualityDecision, stage: 'done', status: 'done', handoff: handoffPath});
  f.write(reviewPage, '<h1>Archived worktree</h1>');
  assert.equal(f.run('handoff', handoffPath).completed, true);
  assert.equal(f.run('checkpoint', 'T1').handoff.state, 'verified');
  assert.deepEqual(f.run('checkpoint').unfinished, []);
});

test('v3 approval binds the frozen named-test threshold and approved RED assertion', t => {
  const f = fixture(t);
  f.record.schemaVersion = 3;
  f.record.roadmap.artifact = f.freeze(f.rules.map(rule => rule.id === 'csv-scenarios' ?
    {...rule, testTargets: {scenarios: 'all'}} : rule.id === 'review' ?
      {...rule, decisionBy: 'Owner'} : rule), 'strict-roadmap.html');
  f.record.roadmap.approval.artifactSha256 = f.record.roadmap.artifact.sha256;
  f.record.quality.red = {command: 'node --test tests/csv.test.mjs',
    assertions: {CSV1: {path: 'tests/csv.test.mjs', expected: 'rows'}}};
  f.record.quality.testTargets = {'csv-scenarios': {scenarios: {ids: ['CSV1', 'CSV2'], minimumPassed: 1}}};
  f.save();
  assert.throws(f.terms, /test targets do not match/i);
  f.record.quality.testTargets['csv-scenarios'].scenarios.minimumPassed = 2;
  f.save();
  assert.throws(f.terms, /Quality decision reviewer does not match/i);
  f.record.quality.decisionBy = 'Owner';
  f.approve();
  assert.deepEqual(f.run('approval', 'receipt.json').testRed, f.record.quality.red);
  f.record.quality.red.assertions.CSV1.expected = 'different rows';
  f.save();
  assert.throws(() => f.run('approval', 'receipt.json'), /stale approval/i);
});
