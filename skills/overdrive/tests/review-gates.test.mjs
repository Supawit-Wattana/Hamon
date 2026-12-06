import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { reviewedTermsDigest } from '../scripts/evidence.mjs';

const workflow = new URL('../scripts/workflow.mjs', import.meta.url);
const buildRoadmap = new URL('../../overdrive-review/scripts/build-roadmap.mjs', import.meta.url);
const refresh = new URL('../scripts/workspace-review.mjs', import.meta.url);
const wizardDoctor = new URL('../scripts/wizard-doctor.mjs', import.meta.url);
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
  const update = (...args) => JSON.parse(node(refresh, 'update', ...args));
  const terms = record => reviewedTermsDigest(cwd, record);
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
  function draft(version, round, tasks = [task('T1')], group = 'reports',
    {legacy = false, projected = tasks, paperOnly, decisions = [], refinement, promotes} = {}) {
    const sourcePath = group + '-' + version + '.md';
    const model = {title: 'Reports', summary: 'Draft ' + round, version,
      state: 'proposed', git: {endpoint: 'local worktree', state: 'proposed'}, scope: {in: ['Reports'], out: []},
      tasks, decisions, gates: {approve: [rule], quality: [rule]}, paperOnly, refinement, promotes};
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
    record.plan.approval.termsSha256 = terms(record);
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
  const read = path => readFileSync(join(cwd, path), 'utf8');
  const exists = path => existsSync(join(cwd, path));
  const remove = path => rmSync(join(cwd, path), {recursive: true});
  const doctor = id => JSON.parse(node(wizardDoctor, '--task', id));
  return {run, update, terms, write, read, exists, remove, task, draft, accept, approve, checkpoint, view, attemptEdit, doctor};
}

test('CLI publishes a JSON roadmap and plan that the viewer and approval proof both read', t => {
  const f = fixture(t);
  const model = {title: 'CSV export', summary: 'Add CSV date range', version: 'R1', state: 'proposed',
    git: {endpoint: 'local worktree', state: 'agreed'}, scope: {in: ['Date ranges'], out: []},
    tasks: [f.task('T1', {acceptance: ['Include both UTC boundaries']})], decisions: [], gates: {approve: [rule], quality: [rule]}};
  f.write('roadmap-input.json', model);
  const {source, artifact} = f.update('roadmap', 'reports', 'draft-1', 'roadmap-input.json');
  assert.deepEqual(JSON.parse(f.read(source.path)), model);
  const accepted = f.accept({artifact, approval: {by: 'Owner', reference: 'CSV scope accepted',
    sha256: source.sha256, artifactSha256: artifact.sha256}});
  assert.equal(f.view().roadmap[0].status, 'Accepted');
  f.write('roadmap-input.json', {...model, summary: 'Changed after approval'});
  assert.throws(() => f.update('roadmap', 'reports', 'draft-2', 'roadmap-input.json'), /already accepted/i);

  const record = {schemaVersion: 5, task: 'T1', roadmap: JSON.parse(f.read(accepted.path)), inventory: f.run('capture', 'scope.json'),
    plan: {id: 'P1', endpoint: 'local worktree', endpointKind: 'worktree', scope: ['docs']},
    quality: {checks: ['review'], verifiers: {review: {reviewer: 'Owner'}}, testPaths: [], productionPaths: [], nonCodePaths: ['docs']}};
  const draft = {expected: null, document: [{heading: 'Behavior', body: 'Include both UTC boundaries.'}], record};
  f.write('plan-input.json', draft);
  const saved = f.update('plan', 'plan-input.json');
  assert.match(saved.source.path, /\.json$/);
  assert.match(f.view().plan[0].body, /## Behavior\n\nInclude both UTC boundaries\./);
  assert.equal(f.run('terms', saved.path).sha256, saved.termsSha256);
  f.write('plan-input.json', {...draft, document: [{heading: 'Behavior', body: 'Include only the start date.'}]});
  assert.throws(() => f.update('plan', 'plan-input.json'), /changed.*reload/i);
  const decision = {by: 'Owner', reference: 'Plan accepted', sha256: saved.source.sha256,
    roadmapSha256: source.sha256, termsSha256: saved.termsSha256};
  f.write('plan-decision.json', {...decision, termsSha256: '0'.repeat(64)});
  assert.throws(() => f.run('plan-approve', saved.path, 'plan-decision.json'), /stale approval/i);
  f.write('plan-decision.json', decision);
  f.run('plan-approve', saved.path, 'plan-decision.json');
  assert.equal(f.view().plan[0].status, 'Approved');
  f.write('plan-input.json', {...draft, expected: f.run('proof', saved.path).sha256});
  assert.throws(() => f.update('plan', 'plan-input.json'), /already approved/i);
});

test('roadmap recorder reuses a metadata-only revision and records a change and its reversal', t => {
  const f = fixture(t);
  const model = {title: 'CSV export', summary: 'Add CSV date range', state: 'proposed',
    git: {endpoint: 'local worktree', state: 'agreed'}, scope: {in: ['Date ranges'], out: []},
    tasks: [f.task('T1', {acceptance: ['Include the UTC end date']})], decisions: [],
    gates: {approve: [rule], quality: [rule]}};
  const record = (version, candidate = model) => {
    f.write('roadmap-input.json', {...candidate, version, revisionDate: '2026-12-0' + version.at(-1)});
    return f.update('roadmap', 'reports', 'draft-1', 'roadmap-input.json');
  };
  const first = record('R1');
  const reused = record('R2');
  assert.equal(reused.reused, true);
  assert.deepEqual(reused.artifact, first.artifact);
  assert.equal(reused.href, first.href);
  assert.equal(f.exists('.overdrive/evidence/roadmap-review/reports/R2-draft-1'), false);
  const changed = record('R2', {...model, tasks: [{...model.tasks[0], acceptance: ['Exclude the UTC end date']}]});
  const reverted = record('R3');
  assert.equal(changed.reused, false);
  assert.equal(reverted.reused, false);
  assert.deepEqual(f.view().roadmap.map(item => item.version), ['R3', 'R2', 'R1']);
});

test('plan recorder reuses the saved plan and creates a revision for changed terms', t => {
  const f = fixture(t);
  const roadmap = JSON.parse(f.read(f.accept(f.draft('R1', 1)).path));
  const draft = {expected: null, document: [{heading: 'Behavior', body: 'Include the UTC end date.'}],
    record: {schemaVersion: 5, task: 'T1', roadmap, inventory: f.run('capture', 'scope.json'),
      plan: {id: 'P1', endpoint: 'local worktree', scope: ['docs']},
      quality: {checks: ['review'], verifiers: {review: {reviewer: 'Owner'}},
        testPaths: [], productionPaths: [], nonCodePaths: ['docs']}}};
  const save = () => {
    f.write('plan-input.json', draft);
    return f.update('plan', 'plan-input.json');
  };
  const first = save();
  f.write('decision.json', {by: 'Owner', reference: 'Plan accepted', sha256: first.source.sha256,
    roadmapSha256: roadmap.source.sha256, termsSha256: first.termsSha256});
  f.run('plan-approve', first.path, 'decision.json');
  draft.record.plan.id = 'P2';
  draft.record.plan.paperOnly = false;
  const reused = save();
  assert.equal(reused.reused, true);
  assert.equal(reused.href, first.href);
  assert.equal(f.exists(revisedPath), false);
  assert.equal(f.view().plan[0].status, 'Approved');
  draft.record.quality.verifiers.review.reviewer = 'Delivery owner';
  const changed = save();
  assert.equal(changed.path, revisedPath);
  draft.expected = changed.expected;
  draft.document[0].body = 'Include the UTC end date.  ';
  assert.equal(save().reused, true);
  assert.deepEqual(f.view().plan.map(item => item.version), ['P2', 'P1']);
});

test('JSON checkpoint promotion exports local Markdown and preserves legacy source bytes', t => {
  const f = fixture(t);
  const record = f.approve(f.draft('R1', 1));
  const task = '.overdrive/tasks/T1.md';
  const report = '.overdrive/review/handoff/T1.md';
  const {digest: candidate} = f.run('candidate', path);
  const check = {id: 'review', candidate, outcome: 'passed', reference: 'review.json'};
  f.write(check.reference, {...check, reviewer: 'Owner', result: 'Reviewed the exact export'});
  const checks = '.overdrive/evidence/workflow/T1-checks.json';
  f.write(checks, [{...check, source: f.run('proof', check.reference)}]);
  f.checkpoint({stage: 'quality', workflow: path, candidate, checks});
  record.plan.source = f.run('proof', task);
  record.plan.approval.sha256 = record.plan.source.sha256;
  record.plan.approval.termsSha256 = f.terms(record);
  f.write(path, record);
  const original = f.read(task);
  const request = {expected: f.run('proof', task).sha256,
    checkpoint: {schemaVersion: 3, stage: 'handoff', status: 'pending', workflow: path, candidate, checks}};
  f.write('checkpoint.json', request);
  assert.throws(() => f.update('checkpoint', 'T1', 'checkpoint.json'), /ignored by git/i);
  f.write('.overdrive/.gitignore', '/review/\n');
  f.write(report + '/blocked', 'block report');
  assert.throws(() => f.update('checkpoint', 'T1', 'checkpoint.json'), /direct review file/i);
  assert.equal(f.run('checkpoint', 'T1').task.stage, 'quality');
  assert.equal(f.exists('.overdrive/tasks/T1.json'), false);

  f.remove(report);
  const saved = f.update('checkpoint', 'T1', 'checkpoint.json');
  assert.equal(saved.checkpoint.path, '.overdrive/tasks/T1.json');
  assert.equal(saved.checkpoint.handoffReport, report);
  assert.equal(f.read(task), original);
  assert.equal(f.run('checkpoint', 'T1').task.stage, 'handoff');
  assert.match(f.read(report), new RegExp(candidate));
  assert.match(f.read(report), /review.*Passed/i);
  assert.match(f.read(report), new RegExp(record.plan.approval.termsSha256));
  const handoff = '.overdrive/evidence/workflow/T1-handoff.json';
  f.write(handoff, {workflow: path, candidate, checks});
  f.write('checkpoint.json', {expected: saved.checkpoint.checkpointSha256,
    checkpoint: {...request.checkpoint, stage: 'done', status: 'done', handoff, contextSources: saved.checkpoint.contextSources}});
  const done = f.update('checkpoint', 'T1', 'checkpoint.json');
  assert.equal(done.checkpoint.handoffReport, report);
  assert.match(f.read(report), /Status — Verified/);
  assert.equal(f.read(task), original);
});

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

test('paper-only CSV cards refine through Grind and reopen Groom while the saved stage stays forward-only', t => {
  const f = fixture(t);
  const taskFile = '.overdrive/tasks/T1.md';
  const coarseDraft = f.draft('R1', 1, [f.task('T1', {status: 'proposed', acceptance: []}),
    f.task('T2', {status: 'proposed', acceptance: []})], 'reports', {paperOnly: true});
  const coarse = coarseDraft.artifact;
  assert.throws(() => f.accept(coarseDraft), /refine.*coarse/i);
  assert.equal(f.view().roadmap.find(item => item.version === 'R1').reviewReady, false);
  const fine = [f.task('T1', {status: 'proposed', acceptance: ['Include both UTC boundaries'], estimateMinutes: 30}),
    f.task('T3', {status: 'proposed', acceptance: ['Preserve the region filter'], estimateMinutes: 20}),
    f.task('T2', {status: 'proposed', acceptance: ['Preserve the CSV header'], estimateMinutes: 15})];
  const cards = [{from: 'T1', tasks: ['T1', 'T3']}, {from: 'T2', tasks: ['T2']}];
  const refinement = {from: coarse, cards};
  const save = (stage, binding, fields = {}) => {
    let expected = null;
    try { expected = f.run('proof', taskFile).sha256; } catch { /* A new task has no record. */ }
    f.write('checkpoint.json', {expected, checkpoint: {schemaVersion: 3, status: 'in-progress', stage, ...binding, ...fields}});
    return f.run('save-checkpoint', 'T1', 'checkpoint.json');
  };
  save('groom', {roadmapDraft: coarse});
  assert.equal(save('grind', {roadmapDraft: coarse}).stage, 'grind');
  assert.throws(() => save('plan', {roadmapDraft: coarse}), /paper-only|refined|working roadmap/i);
  assert.throws(() => f.accept(f.draft('R2', 1, fine, 'reports', {paperOnly: true,
    refinement: {from: coarse, cards: [cards[0]]}})), /every coarse card/i);
  const decisions = [{title: 'Date precision', question: 'Which precision applies?', owner: 'Owner', tasks: ['T3']}];
  const blockedDraft = f.draft('R2', 2, fine, 'reports', {paperOnly: true, refinement, decisions});
  assert.throws(() => f.accept(blockedDraft), /open.*decision/i);
  const blocked = blockedDraft.artifact;
  const ready = fine.map(task => ({...task, status: 'ready'}));
  assert.throws(() => f.accept(f.draft('R3', 1, ready, 'reports', {promotes: blocked})), /open.*decision/i);
  const hold = {status: 'paused', owner: 'Owner', next: 'Confirm date precision', blocker: 'Precision affects T3',
    recovery: {stage: 'groom', rule: 'Date precision', condition: 'Owner confirms UTC precision'}};
  assert.equal(save('grind', {roadmapDraft: blocked}, hold).stage, 'grind');
  assert.throws(() => save('groom', {roadmapDraft: blocked}, hold), /backward/i);
  f.write('.overdrive/scratch/.gitignore', '*\n');
  const {task} = f.run('checkpoint', 'T1');
  const heldState = ({stage, status, owner, next, blocker, recovery}) => ({stage, status, owner, next, blocker, recovery});
  const expectedHold = {stage: 'grind', ...hold};
  assert.deepEqual(heldState(task), expectedHold);
  assert.deepEqual(heldState(f.run('checkpoint').task), expectedHold);
  const review = f.view();
  assert.deepEqual(heldState(review.currentTask), expectedHold);
  const doctor = f.doctor('T1');
  assert.deepEqual(heldState(doctor.checkpoint.task), expectedHold);
  assert.equal(doctor.next.owner, hold.owner);
  assert.equal(doctor.next.message, hold.next);
  assert.equal(review.roadmap.find(item => item.version === 'R2' && item.id === blocked.path).reviewReady, false);
  const region = review.roadmap.find(item => item.version === 'R2').nodes.find(node => node.id === 'T3');
  assert.equal(region.coarseCard, 'T1');
  assert.equal(region.estimateMinutes, 20);
  const refined = f.draft('R2', 3, fine, 'reports', {paperOnly: true, refinement}).artifact;
  assert.throws(() => f.accept(f.draft('R4', 1, ready.map(task => task.id === 'T3' ?
    {...task, acceptance: ['Change region behavior']} : task), 'reports', {promotes: refined})), /exact.*refined/i);
  const deliveryDraft = f.draft('R4', 2, ready, 'reports', {promotes: refined});
  assert.equal(f.view().roadmap.find(item => item.id === deliveryDraft.artifact.path).reviewReady, true);
  const delivery = f.accept(deliveryDraft);
  assert.throws(() => save('grind', {roadmap: delivery}, hold), /bind the exact refined/i);
  save('grind', {roadmapDraft: refined}, hold);
  const resolutionFile = '.overdrive/evidence/recovery/CSV.json';
  f.write(resolutionFile, {task: 'T1', checkpointSha256: f.run('proof', taskFile).sha256, outcome: 'resolved',
    by: 'Owner', reference: 'Accepted UTC precision'});
  save('grind', {roadmap: delivery}, {resolution: f.run('proof', resolutionFile)});
  assert.equal(save('plan', {roadmap: delivery}).stage, 'plan');
});

test('a delivery-stage hold blocks authorization while Review retains the saved approval', t => {
  const f = fixture(t);
  f.approve(f.draft('R1', 1));
  f.run('activate', path);
  for (const stage of ['implementation', 'review', 'quality', 'handoff']) {
    f.checkpoint({workflow: path, stage, status: 'paused', owner: 'Owner', next: 'Review the recovery',
      blocker: 'Decision pending'});
    const [plan] = f.view().plan;
    assert.equal(plan.status, 'Approved');
    assert.equal(plan.readiness, 'Paused');
    assert.throws(() => f.run('approval', path), /delivery.*paused/i);
    assert.throws(() => f.run('activate', path), /delivery.*paused/i);
    assert.match(JSON.stringify(f.attemptEdit()), /delivery.*paused/i);
  }
});

test('an amended live checkpoint keeps an earlier handoff historical', t => {
  const f = fixture(t);
  const accepted = f.draft('R1', 1);
  f.accept(accepted);
  f.approve(accepted);
  const {digest: candidate} = f.run('candidate', path);
  const check = {id: 'review', candidate, outcome: 'passed', reference: 'result.json'};
  f.write(check.reference, {...check, reviewer: 'Owner', result: 'Review checklist passed'});
  f.write('checks.json', [{...check, source: f.run('proof', check.reference)}]);
  const handoff = '.overdrive/evidence/workflow/T1-handoff.json';
  f.write(handoff, {workflow: path, candidate, checks: 'checks.json'});
  const amendment = f.accept(f.draft('R2', 1, [f.task('T1', {acceptance: ['Verify reports use UTC']})]));
  f.checkpoint({schemaVersion: 2, workflow: path, candidate, stage: 'handoff', status: 'paused', roadmap: amendment,
    owner: 'Owner', next: 'Approve a plan for R2', blocker: 'R2 changes delivery terms'});
  assert.equal(f.run('handoff', handoff).completed, true);
  const status = f.run('checkpoint', 'T1');
  assert.equal(status.handoff.state, 'unverified');
  assert.match(status.handoff.reason, /roadmap/i);
  assert.ok(!status.syncIssues.some(issue => issue.message.includes('verified handoff is ahead')));
});

test('CSV delivery holds at Quality, records the owner decision, and completes on current evidence', t => {
  const f = fixture(t);
  const road = f.draft('R1', 1);
  const roadmap = f.accept(road);
  f.approve(road);
  const taskFile = '.overdrive/tasks/T1.md';
  const checks = '.overdrive/evidence/workflow/T1-checks.json';
  const handoff = '.overdrive/evidence/workflow/T1-handoff.json';
  let expected = null;
  let fields = {schemaVersion: 3, status: 'in-progress', roadmap};
  function save(stage, updates = {}) {
    const checkpoint = {...fields, ...updates, stage};
    f.write('checkpoint.json', {expected, checkpoint});
    const saved = f.run('save-checkpoint', 'T1', 'checkpoint.json');
    expected = saved.checkpointSha256;
    fields = checkpoint;
    return saved;
  }
  save('groom');
  assert.throws(() => save('implementation', {workflow: path}), /skip a stage/i);
  save('plan');
  save('plan', {workflow: path});
  assert.throws(() => save('implementation'), /activate.*required guardrail/i);
  f.run('activate', path);
  save('implementation');
  f.write('docs/export.md', 'Include both UTC date boundaries.');
  const {digest: candidate} = f.run('candidate', path);
  save('review', {candidate, checks});
  save('quality');
  f.write(checks, []);
  assert.throws(() => save('handoff'), /missing.*review/i);
  save('quality', {status: 'paused', owner: 'Owner', blocker: 'End-date check failed', next: 'Confirm recovery',
    recovery: {stage: 'implementation', rule: 'CSV-RANGE', condition: 'Owner authorizes the agreed fix'}});
  assert.equal(f.run('checkpoint', 'T1').task.stage, 'quality');
  const resolutionPath = '.overdrive/evidence/recovery/T1.json';
  f.write(resolutionPath, {task: 'T1', checkpointSha256: f.run('proof', taskFile).sha256, outcome: 'resolved',
    by: 'Other', reference: 'Decision on CSV end-date behavior'});
  const clear = () => save('quality', {status: 'in-progress', recovery: undefined, blocker: undefined,
    resolution: f.run('proof', resolutionPath)});
  assert.throws(clear, /decision owner/i);
  f.write(resolutionPath, {task: 'T1', checkpointSha256: expected, outcome: 'resolved', by: 'Owner', reference: 'Approved recovery'});
  clear();
  const result = {id: 'review', candidate, outcome: 'passed', reference: 'result.json'};
  f.write(result.reference, {...result, reviewer: 'Owner', result: 'Both UTC date boundaries pass'});
  f.write(checks, [{...result, source: f.run('proof', result.reference)}]);
  save('handoff', {status: 'pending'});
  assert.throws(() => save('done', {status: 'done', handoff}), /verified current handoff/i);
  f.write('docs/export.md', 'Refreshed candidate for both UTC date boundaries.');
  const replacement = f.run('candidate', path).digest;
  const replacementResult = {...result, candidate: replacement, reference: 'replacement-review.json'};
  f.write(replacementResult.reference, {...replacementResult, reviewer: 'Owner', result: 'Refreshed export passed'});
  const replacementChecks = '.overdrive/evidence/workflow/T1-replacement-checks.json';
  f.write(replacementChecks, [{...replacementResult, source: f.run('proof', replacementResult.reference)}]);
  f.write(handoff, {workflow: path, candidate: replacement, checks: replacementChecks});
  assert.throws(() => save('done', {status: 'done', handoff, candidate: replacement, checks: replacementChecks}),
    /save.*candidate.*handoff/i);
  f.write('docs/export.md', 'Include both UTC date boundaries.');
  f.write(handoff, {workflow: path, candidate, checks});
  save('done', {status: 'done', handoff});
  assert.equal(f.run('checkpoint', 'T1').handoff.state, 'verified');
});

test('Review holds the current candidate when its reviewer requests changes', t => {
  const f = fixture(t);
  const record = f.approve(f.draft('R1', 1));
  const {digest: candidate} = f.run('candidate', path);
  const decisionPath = '.overdrive/evidence/workflow/T1-decision.json';
  f.write(decisionPath, {task: 'T1', workflow: path, candidate, planSha256: record.plan.source.sha256,
    termsSha256: record.plan.approval.termsSha256, outcome: 'changes-requested', by: 'Owner', reference: 'Revise export'});
  f.checkpoint({stage: 'review', workflow: path, candidate, qualityDecision: f.run('proof', decisionPath)});
  f.write('checkpoint.json', {expected: f.run('proof', '.overdrive/tasks/T1.md').sha256,
    checkpoint: {schemaVersion: 3, stage: 'quality', status: 'in-progress', workflow: path, candidate}});
  assert.throws(() => f.run('save-checkpoint', 'T1', 'checkpoint.json'), /changes requested/i);
  assert.equal(f.run('checkpoint', 'T1').task.stage, 'review');
});

test('a worktree handoff requires every Quality check before promotion', t => {
  const f = fixture(t);
  const record = f.approve(f.draft('R1', 1));
  record.quality.checks.push('hosted');
  record.quality.verifiers.hosted = {job: 'Hosted export check'};
  record.plan.approval.termsSha256 = f.terms(record);
  f.write(path, record);
  const {digest: candidate} = f.run('candidate', path);
  const check = {id: 'review', candidate, outcome: 'passed', reference: 'review.json'};
  f.write(check.reference, {...check, reviewer: 'Owner', result: 'Reviewed the exact export'});
  const checks = '.overdrive/evidence/workflow/T1-checks.json';
  f.write(checks, [{...check, source: f.run('proof', check.reference)}]);
  f.checkpoint({stage: 'quality', workflow: path, candidate, checks});
  f.write('checkpoint.json', {expected: f.run('proof', '.overdrive/tasks/T1.md').sha256,
    checkpoint: {schemaVersion: 3, stage: 'handoff', status: 'pending', workflow: path, candidate, checks}});
  assert.throws(() => f.run('save-checkpoint', 'T1', 'checkpoint.json'), /missing.*hosted/i);
  assert.equal(f.run('checkpoint', 'T1').task.stage, 'quality');
});

test('checkpoint writes preserve a proved plan section and reject edits to a whole-file approval', t => {
  const f = fixture(t);
  const record = f.approve(f.draft('R1', 1));
  const file = '.overdrive/tasks/T1.md';
  f.write(file, '<!-- plan:start -->\nApproved export plan\n<!-- plan:end -->\n');
  function bind(source) {
    record.plan.source = source;
    record.plan.approval.sha256 = source.sha256;
    record.plan.approval.termsSha256 = f.terms(record);
    f.write(path, record);
  }
  f.write('checkpoint.json', {expected: f.run('proof', file).sha256,
    checkpoint: {schemaVersion: 3, stage: 'implementation', status: 'in-progress', workflow: path}});
  bind(f.run('proof', file));
  assert.throws(() => f.run('save-checkpoint', 'T1', 'checkpoint.json'), /change an approved source/i);
  const source = f.run('proof', file, '<!-- plan:start -->', '<!-- plan:end -->');
  bind(source);
  assert.equal(f.run('save-checkpoint', 'T1', 'checkpoint.json').stage, 'implementation');
  assert.deepEqual(f.run('proof', file, source.begin, source.end), source);
});

test('paper-only roadmap and plan terms prevent delivery until exact promotion', t => {
  const f = fixture(t);
  const paper = f.draft('R1', 1, [f.task('T1', {status: 'proposed'})], 'reports', {paperOnly: true});
  assert.throws(() => f.accept(paper), /refine.*coarse/i);
  f.approve(paper);
  assert.equal(f.view().roadmap[0].paperOnly, true);
  assert.throws(() => f.run('approval', path), /paper-only roadmap/i);
  const delivery = f.draft('R2', 1);
  const acceptance = f.accept(delivery);
  const record = f.approve(delivery, revisedPath);
  record.plan.paperOnly = true;
  f.write(revisedPath, record);
  const paperTerms = f.terms(record);
  assert.notEqual(paperTerms, record.plan.approval.termsSha256);
  record.plan.approval.termsSha256 = paperTerms;
  f.write(revisedPath, record);
  f.checkpoint({workflow: revisedPath, roadmap: acceptance, stage: 'plan', status: 'pending'});
  assert.equal(f.view().plan.find(plan => plan.id === revisedPath).readiness, 'Paper-only');
  assert.throws(() => f.run('approval', revisedPath), /paper-only plan/i);
  delete record.plan.paperOnly;
  f.write(revisedPath, record);
  assert.throws(() => f.run('approval', revisedPath), /stale approval/i);
  record.plan.approval.termsSha256 = f.terms(record);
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

test('current roadmap acceptance follows approval rather than the newest draft or an older task binding', t => {
  const f = fixture(t);
  const r1 = f.draft('R1', 1);
  const acceptance = f.accept(r1);
  f.approve(r1);
  f.checkpoint({workflow: path, roadmap: acceptance});
  const r2 = f.draft('R2', 2);
  const other = f.draft('R1', 1, [f.task('T2')], 'other-reports');
  f.accept(other);
  const state = (view, revision) => view.roadmap.find(item => item.id === revision.artifact.path).approvalState;
  let view = f.view();
  assert.equal(state(view, r1), 'current');
  assert.equal(state(view, r2), undefined);
  assert.equal(state(view, other), 'current');

  f.accept(r2);
  view = f.view();
  assert.equal(state(view, r1), 'previous');
  assert.equal(state(view, r2), 'current');
  assert.equal(view.currentTask.revision, r1.artifact.path);
  assert.equal(view.roadmap.find(item => item.id === r1.artifact.path).status, 'Accepted');
  assert.equal(f.accept(r1).sha256, acceptance.sha256);
});

test('plan history keeps one current verified approval when a task adopts an amended plan', t => {
  const f = fixture(t);
  const roadmap = f.draft('R1', 1);
  const acceptance = f.accept(roadmap);
  f.approve(roadmap);
  f.approve(roadmap, revisedPath);
  f.checkpoint({workflow: path, roadmap: acceptance});
  const states = view => Object.fromEntries(view.plan.map(item => [item.id, [item.status, item.approvalState]]));
  assert.deepEqual(states(f.view()), {[path]: ['Approved', 'current'], [revisedPath]: ['Approved', 'previous']});
  f.checkpoint({workflow: revisedPath, roadmap: acceptance});
  assert.deepEqual(states(f.view()), {[path]: ['Approved', 'previous'], [revisedPath]: ['Approved', 'current']});
});

test('an owner selection resolves only the exact set of ambiguous verified revisions', t => {
  const f = fixture(t, {git: false});
  const first = f.draft('PilotA', 1);
  const second = f.draft('PilotB', 1, [f.task('T1', {acceptance: ['Verify pilot B']})]);
  f.accept(first);
  f.accept(second);
  const states = () => Object.fromEntries(f.view().roadmap.map(item => [item.version, item.approvalState]));
  assert.deepEqual(states(), {PilotA: 'conflict', PilotB: 'conflict'});

  const selection = {tab: 'Roadmap', group: 'reports', revision: first.artifact.path, by: 'Owner',
    reference: 'Confirmed PilotA for current review', candidates: [first.artifact, second.artifact]};
  f.write('.overdrive/evidence/review-approval-selections.json', [selection]);
  assert.deepEqual(states(), {PilotA: 'current', PilotB: 'previous'});
  const third = f.draft('PilotC', 1, [f.task('T1', {acceptance: ['Verify pilot C']})]);
  f.accept(third);
  assert.deepEqual(states(), {PilotA: 'conflict', PilotB: 'conflict', PilotC: 'conflict'});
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
  const road = f.draft('R2', 1, [f.task('T1', {acceptance: ['Verify reports use UTC']})]);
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

test('a requested CSV scope amendment holds Implementation until the exact replacement plan is approved', t => {
  const f = fixture(t);
  const old = f.draft('R1', 1, [f.task('T1', {acceptance: ['Include the UTC end date']})]);
  const oldAcceptance = f.accept(old);
  f.approve(old);
  const originalPlan = f.read(path);
  const scope = {schemaVersion: 3, stage: 'implementation', workflow: path, roadmap: oldAcceptance};
  f.checkpoint({...scope, status: 'in-progress'});
  f.run('activate', path);
  assert.notEqual(f.attemptEdit().hookSpecificOutput?.permissionDecision, 'deny');

  let checkpointPath = '.overdrive/tasks/T1.md';
  function save(checkpoint) {
    f.write('checkpoint.json', {expected: f.run('proof', checkpointPath).sha256, checkpoint});
    const saved = f.update('checkpoint', 'T1', 'checkpoint.json').checkpoint;
    checkpointPath = saved.path;
    return saved;
  }
  const hold = {status: 'paused', owner: 'Owner', next: 'Accept the corrected roadmap and approve the new plan',
    blocker: 'The requested exclusive end date differs from the accepted criterion',
    recovery: {stage: 'groom', rule: 'CSV end-date semantics', condition: 'Bind the accepted amendment and exact approved plan'}};
  const paused = save({...scope, ...hold});
  assert.equal(paused.stage, 'implementation');
  assert.equal(paused.recovery.stage, 'groom');
  assert.match(f.attemptEdit().hookSpecificOutput.permissionDecisionReason, /paused/i);

  const corrected = f.draft('R2', 1, [f.task('T1', {acceptance: ['Exclude the UTC end date']})]);
  const roadmap = f.accept(corrected);
  const replanning = save({...scope, ...hold, roadmap, recovery: {...hold.recovery, stage: 'plan'}});
  assert.equal(replanning.stage, 'implementation');
  assert.equal(replanning.status, 'paused');
  assert.throws(() => save({...scope, roadmap, status: 'in-progress'}), /resolution/i);
  assert.match(f.attemptEdit().hookSpecificOutput.permissionDecisionReason, /approved plan for roadmap R2/i);

  f.approve(corrected, revisedPath);
  const resolution = '.overdrive/evidence/recovery/csv-end-date.json';
  f.write(resolution, {task: 'T1', checkpointSha256: f.run('proof', checkpointPath).sha256,
    outcome: 'resolved', by: 'Owner', reference: 'Accepted and approved the exclusive UTC end date'});
  const resumed = save({...scope, roadmap, workflow: revisedPath, status: 'in-progress',
    resolution: f.run('proof', resolution)});
  assert.equal(resumed.stage, 'implementation');
  assert.equal(f.run('approval', revisedPath).plan, 'P2');
  assert.equal(f.read(path), originalPlan);
  assert.equal(f.attemptEdit().hookSpecificOutput.permissionDecision, 'deny');
  f.run('release', path);
  f.run('activate', revisedPath);
  assert.notEqual(f.attemptEdit().hookSpecificOutput?.permissionDecision, 'deny');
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
