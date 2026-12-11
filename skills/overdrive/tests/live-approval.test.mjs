import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readDesignEvidence } from '../scripts/design-evidence.mjs';
import { reviewedTermsDigest } from '../scripts/evidence.mjs';

const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const roadmap = fileURLToPath(new URL('../../overdrive-review/scripts/build-roadmap.mjs', import.meta.url));
const design = fileURLToPath(new URL('../scripts/design-evidence.mjs', import.meta.url));
const hook = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));
const current = '.overdrive/evidence/workflow/T1-P2.json';
const older = '.overdrive/evidence/workflow/T1-P1.json';
const rule = {title: 'Review', applies: 'Before delivery', pass: '1/1 checks', evidence: 'Saved result',
  decider: 'Owner', onFail: 'Revise'};

function fixture(t, {task: overrides, decisions = [], approve = [rule], quality = [rule]} = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-live-approval-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const exec = (command, args, input) => execFileSync(command, args, {cwd, input, encoding: 'utf8', stdio: 'pipe'});
  const node = (file, ...args) => exec(process.execPath, [file, ...args]);
  const run = (...args) => JSON.parse(node(workflow, ...args));
  const proof = path => run('proof', path);
  function write(path, value) {
    mkdirSync(dirname(join(cwd, path)), {recursive: true});
    writeFileSync(join(cwd, path), typeof value === 'string' ? value : JSON.stringify(value));
  }
  exec('git', ['init', '-q', '--template=']);
  write('roadmap.md', '# CSV roadmap\n');
  write('plan.md', '# CSV plan\n');
  write('scope.json', ['docs', 'tests']);
  write('checks.json', []);
  write('.overdrive/guardrail-policy.json', {required: true, test_patterns: ['tests/**'], production_patterns: ['src/**']});
  const source = proof('roadmap.md');
  const task = id => ({id, title: id, summary: 'CSV fixture', owner: 'Owner', priority: 'normal',
    status: 'ready', dependencies: [], acceptance: ['Verify export']});
  const model = {title: 'CSV', summary: 'Verify export', version: 'R1', source: source.path, sourceProof: source,
    state: 'proposed', git: {endpoint: 'local worktree', state: 'proposed'}, scope: {in: ['CSV'], out: []},
    tasks: [{...task('T1'), ...overrides}, task('T2')], decisions, gates: {approve, quality}};
  function freeze(group = 'csv', payload = model) {
    const path = '.overdrive/evidence/roadmap-review/' + group + '/R1/index.html';
    write('roadmap.json', payload);
    node(roadmap, 'roadmap.json', path);
    return proof(path);
  }
  const artifact = freeze();
  const plan = proof('plan.md');
  const record = {schemaVersion: 3, task: 'T1', inventory: run('capture', 'scope.json'),
    roadmap: {id: 'R1', source, artifact, approval: {by: 'Owner', reference: 'Roadmap review',
      sha256: source.sha256, artifactSha256: artifact.sha256}},
    plan: {id: 'P2', source: plan, endpoint: 'local worktree', scope: ['docs', 'tests'], approval: {
      by: 'Owner', reference: 'Plan review', sha256: plan.sha256, roadmapSha256: source.sha256}},
    quality: {checks: ['review'], verifiers: {review: {reviewer: 'Owner'}},
      testPaths: ['tests'], productionPaths: [], nonCodePaths: ['docs']}};
  function save(path = current, receipt = record) {
    write(path, receipt);
  }
  function approvePlan(path = current, receipt = record) {
    save(path, receipt);
    receipt.plan.approval.termsSha256 = reviewedTermsDigest(cwd, receipt);
    save(path, receipt);
  }
  const checkpoint = path => write('.overdrive/tasks/T1.md',
    '```overdrive-checkpoint\n' + JSON.stringify({schemaVersion: 1, stage: 'implementation',
      status: 'in-progress', workflow: path}) + '\n```\n');
  function saveDesign({task = 'T1', revision = 'D1', by = 'Owner', outcome = 'approved', road = artifact.path,
    track = 'backend', traceability, flows, architectureDecisions, historicalDecision = false, summary = 'Stream CSV rows'} = {}) {
    write('design.md', '# CSV design\n');
    write('design.json', {title: 'CSV design', summary, sourceProof: proof('design.md'),
      roadmapArtifact: road, traceability, architectureDecisions, [track]: {flows, nodes: [{id: 'csv', name: 'CSV', summary: 'Returns rows',
        checks: ['Verify header'], ...(track === 'system' ? {details: {Boundary: 'Reports service'}} : {contract: {response: '200'}})}]}});
    node(design, 'record', task, revision, 'design.json');
    const folder = '.overdrive/evidence/design-review/' + task;
    const designArtifact = proof(folder + '/' + revision + '.json');
    const decision = {designSha256: designArtifact.sha256, outcome, by, reference: 'Design review'};
    const decisionPath = folder + '/decisions/' + revision + '.json';
    if (historicalDecision) write(decisionPath, decision);
    else {
      write('decision.json', decision);
      node(design, 'decide', task, revision, 'decision.json');
    }
    return {artifact: designArtifact, decision: proof(decisionPath)};
  }
  return {cwd, exec, record, run, save, approvePlan, checkpoint, freeze, write, saveDesign};
}

const openDecision = tasks => [{title: 'Format', question: 'Which CSV format?', owner: 'Owner', tasks}];

test('live approval refuses non-deliverable tasks from the accepted roadmap', t => {
  const f = fixture(t, {task: {status: 'blocked', acceptance: []}, decisions: openDecision(['T1'])});
  f.approvePlan();
  assert.throws(() => f.run('approval', current), /task.*blocked/i);
  assert.throws(() => f.run('activate', current), /task.*blocked/i);
});

test('live approval requires criteria and decisions resolved for the selected task', async t => {
  await t.test('missing acceptance criteria in frozen evidence', t => {
    const f = fixture(t);
    const {path} = f.record.roadmap.artifact;
    const contents = readFileSync(join(f.cwd, path), 'utf8');
    f.write(path, contents.replace('"acceptance":["Verify export"]', '"acceptance":[]'));
    f.record.roadmap.artifact = f.run('proof', path);
    f.record.roadmap.approval.artifactSha256 = f.record.roadmap.artifact.sha256;
    f.approvePlan();
    assert.throws(() => f.run('approval', current), /verifiable acceptance criteria/i);
  });
  await t.test('open decision for selected task', t => {
    const f = fixture(t, {decisions: openDecision(['T1'])});
    f.approvePlan();
    assert.throws(() => f.run('approval', current), /open roadmap decision/i);
  });
  await t.test('open decision for another task', t => {
    const f = fixture(t, {decisions: openDecision(['T2'])});
    f.approvePlan();
    assert.equal(f.run('approval', current).task, 'T1');
  });
});

test('all live delivery commands honor the selected checkpoint, including the edit hook', t => {
  const f = fixture(t);
  const previous = structuredClone(f.record);
  previous.plan.id = 'P1';
  f.approvePlan(older, previous);
  f.approvePlan();
  f.run('activate', older);
  f.checkpoint(current);
  assert.equal(f.run('checkpoint', 'T1').approval.plan, 'P2');
  for (const [command, ...args] of [['approval'], ['activate'], ['candidate'], ['implementation-exit'],
    ['quality', 'checks.json']]) {
    assert.throws(() => f.run(command, older, ...args), /current checkpoint.*T1-P2/i, command);
  }
  const request = {hook_event_name: 'PreToolUse', tool_name: 'apply_patch',
    cwd: f.cwd, tool_input: {command: '*** Begin Patch\n*** Add File: tests/new.test.mjs\n+// test\n*** End Patch'}};
  const output = f.exec('python3', ['-B', hook], JSON.stringify(request));
  assert.match(output, /current checkpoint.*T1-P2/i);
  assert.equal(f.run('release', older).released, 'T1');
  assert.equal(f.run('activate', current).plan, 'P2');
});

test('a superseded plan can still verify its saved historical commit handoff', t => {
  const f = fixture(t);
  const previous = structuredClone(f.record);
  previous.schemaVersion = 2;
  previous.plan.id = 'P1';
  previous.plan.endpointKind = 'commit';
  previous.plan.endpoint = 'local commit';
  f.approvePlan(older, previous);
  f.approvePlan();
  f.write('docs/export.md', '# CSV export\n');
  f.exec('git', ['add', 'docs']);
  const {digest} = f.run('candidate', older, 'index');
  const check = {id: 'review', outcome: 'passed', candidate: digest, reference: 'review.json'};
  f.write('review.json', {...check, reviewer: 'Owner', result: 'Verified the documentation'});
  f.write('checks.json', [{...check, source: f.run('proof', check.reference)}]);
  f.exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'handoff']);
  const commit = f.exec('git', ['rev-parse', 'HEAD']).trim();
  f.write('handoff.json', {workflow: older, checks: 'checks.json', candidate: digest, commit});
  f.checkpoint(current);
  assert.equal(f.run('handoff', 'handoff.json').commit, commit);
});

const designRule = {...rule, id: 'design-approval', tasks: ['T1'], designApproval: true};

test('required Design review blocks missing, rejected, mismatched, and replaced proofs', t => {
  const f = fixture(t, {approve: [designRule]});
  f.save();
  assert.throws(() => reviewedTermsDigest(f.cwd, f.record), /required Design approval/i);
  const verify = () => {
    f.save();
    return reviewedTermsDigest(f.cwd, f.record);
  };
  f.record.plan.design = f.saveDesign({outcome: 'changes-requested'});
  assert.throws(verify, /Design.*changes requested/i);
  f.record.plan.design = f.saveDesign({revision: 'D2', by: 'Other', historicalDecision: true, summary: 'Stream UTC rows'});
  assert.throws(verify, /Design reviewer.*Owner/i);
  f.record.plan.design = f.saveDesign({task: 'T2'});
  assert.throws(verify, /Design.*task/i);
  f.record.plan.design = f.saveDesign({revision: 'D3', road: f.freeze('other').path});
  assert.throws(verify, /Design.*roadmap/i);
  const accepted = f.saveDesign({revision: 'D4', track: 'system'});
  const replacement = f.saveDesign({revision: 'D5'});
  f.record.plan.design = {...accepted, decision: replacement.decision};
  assert.throws(verify, /Design.*revision/i);
  f.record.plan.design = accepted;
  f.approvePlan();
  assert.equal(f.run('approval', current).plan, 'P2');
  f.record.plan.design = replacement;
  f.save();
  assert.throws(() => f.run('approval', current), /stale approval/i);
  f.record.plan.design = accepted;
  const road = f.record.roadmap.artifact;
  const roadmapBytes = readFileSync(join(f.cwd, road.path), 'utf8');
  f.write(road.path, roadmapBytes + '\n');
  f.record.roadmap.artifact = f.run('proof', road.path);
  f.record.roadmap.approval.artifactSha256 = f.record.roadmap.artifact.sha256;
  assert.throws(verify, /Design.*roadmap/i);
  f.write(road.path, roadmapBytes);
  f.record.roadmap.artifact = road;
  f.record.roadmap.approval.artifactSha256 = road.sha256;
  f.save();
  const path = join(f.cwd, accepted.decision.path);
  writeFileSync(path, readFileSync(path, 'utf8') + '\n');
  assert.throws(() => f.run('approval', current), /stale source revision.*decisions/i);
});

test('Design rule selectors are validated and only apply to matching tasks', t => {
  assert.throws(() => fixture(t, {approve: [{...designRule, tasks: ['UNKNOWN']}]}), /unknown task/i);
  assert.throws(() => fixture(t, {approve: [designRule,
    {...designRule, id: 'everyone', tasks: [], decider: 'Other'}]}), /conflicting Design reviewers/i);
  const f = fixture(t, {approve: [{...designRule, tasks: ['T2']}]});
  f.approvePlan();
  assert.equal(f.run('approval', current).task, 'T1');
});

test('Design review distinguishes a required reviewer from an advisory decision', async t => {
  const f = fixture(t, {approve: [designRule]});
  assert.throws(() => f.saveDesign({by: 'Other'}), /Design reviewer must be Owner/);
  f.saveDesign({by: 'Other', historicalDecision: true});
  f.saveDesign({revision: 'D2', summary: 'Stream UTC rows'});
  const {path, sha256} = f.record.roadmap.artifact;
  const road = {id: path, artifact: path + ' · ' + sha256, status: 'Accepted',
    nodes: [{id: 'T1', checks: ['Verify export']}], gates: {approve: [designRule], quality: []}};
  const [right, wrong] = await readDesignEvidence(f.cwd, [road], []);
  assert.equal(right.status, 'Approved');
  assert.equal(wrong.status, 'Reviewer mismatch');
  assert.match(wrong.decision, /Other/);
  assert.match(wrong.decisionIssue, /Owner/);
  const [advisory] = await readDesignEvidence(f.cwd, [{...road, status: 'Draft'}], []);
  assert.equal(advisory.status, 'Decision recorded');
});

test('checkpoint reports changed Design source even when the recorded approval files match', t => {
  const f = fixture(t, {approve: [designRule]});
  f.record.plan.design = f.saveDesign();
  f.approvePlan();
  f.checkpoint(current);
  f.exec(process.execPath, [fileURLToPath(new URL('../scripts/workspace-review.mjs', import.meta.url))]);
  assert.equal(f.run('checkpoint', 'T1').reviewSync.state, 'current');
  f.write('design.md', '# Changed design');
  const status = f.run('checkpoint', 'T1');
  assert.equal(status.reviewSync.state, 'stale');
  assert.ok(status.syncIssues.some(item => item.path === 'design.md' && /Design source/.test(item.message)));
});

test('Design traces tie exact roadmap criteria and checks to the planned case IDs', t => {
  const qualityRule = {...rule, id: 'csv-checks', tasks: ['T1'], enforceAt: 'implementation-exit',
    testTargets: {cases: 'all', scenarios: 'all'}};
  const f = fixture(t, {approve: [designRule], quality: [qualityRule]});
  f.record.quality.checks = ['csv-checks'];
  f.record.quality.verifiers = {'csv-checks': {command: 'node --test'}};
  f.record.quality.testTargets = {'csv-checks': {cases: {ids: ['CSV-HEADER'], minimumPassed: 1},
    scenarios: {ids: ['CSV-RANGE'], minimumPassed: 1}}};
  const trace = {criterion: 'Verify export', node: 'csv', check: 'Verify header',
    qualityRule: 'csv-checks', testCases: ['CSV-HEADER'], testScenarios: ['CSV-RANGE']};
  assert.throws(() => f.saveDesign({revision: 'D0', track: 'system', traceability: [{...trace, check: 'Missing'}]}),
    /trace.*check/i);
  assert.throws(() => f.saveDesign({revision: 'D0', track: 'system', traceability: [{...trace, criterion: 'Missing'}]}),
    /trace.*criterion/i);
  assert.throws(() => f.saveDesign({revision: 'D0', track: 'system', flows: [{name: 'Broken', steps: ['csv', 'csv']}]}),
    /flow.*connection/i);
  f.record.plan.design = f.saveDesign({track: 'system', traceability: [trace]});
  f.approvePlan();
  assert.equal(f.run('approval', current).plan, 'P2');
  f.record.quality.testTargets['csv-checks'].cases.ids = ['OTHER'];
  f.save();
  assert.throws(() => reviewedTermsDigest(f.cwd, f.record), /trace.*CSV-HEADER/i);
  f.record.quality.testTargets['csv-checks'].cases.ids = ['CSV-HEADER'];
  f.record.quality.testTargets['csv-checks'].scenarios.ids = ['OTHER'];
  f.save();
  assert.throws(() => reviewedTermsDigest(f.cwd, f.record), /trace.*CSV-RANGE/i);
});

test('Plan approval binds an architecture decision record without adding a Design approval rule', t => {
  const f = fixture(t);
  const first = {id: 'ADR-CSV-1', title: 'Header ownership', owner: 'Delivery', context: 'Both callers emit a header.',
    choice: 'Share header formatting.', rationale: 'Keep the column names consistent.', tradeoff: 'Both paths depend on one format.',
    components: ['csv'], verification: [{node: 'csv', check: 'Verify header'}]};
  const original = reviewedTermsDigest(f.cwd, f.record);
  const saved = f.saveDesign({track: 'system', architectureDecisions: [first]});
  f.record.plan.design = {artifact: saved.artifact};
  assert.notEqual(reviewedTermsDigest(f.cwd, f.record), original);
  f.approvePlan();
  assert.equal(f.run('approval', current).plan, 'P2');
  const replacement = f.saveDesign({track: 'system', revision: 'D2',
    architectureDecisions: [{...first, id: 'ADR-CSV-2', choice: 'Move formatting to the shared serializer.',
      supersedes: {id: first.id, artifact: saved.artifact}}]});
  f.record.plan.design = {artifact: replacement.artifact};
  f.save();
  assert.throws(() => f.run('approval', current), /stale approval/i);
});
