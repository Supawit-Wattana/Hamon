import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { capture, git, proof, termsDigest } from '../scripts/evidence.mjs';
import { checkedCandidate } from '../scripts/workflow.mjs';
import { refreshWorkspaceReview } from '../scripts/workspace-review.mjs';

const workflow = '.overdrive/evidence/workflow/T1.json';
const taskPath = '.overdrive/tasks/T1.md';
const task = {id: 'T1', title: 'Export', summary: 'Export a report', status: 'ready', owner: 'Team',
  priority: 'Normal', dependencies: [], acceptance: ['Export is available']};
const rule = {title: 'Gate', applies: 'Delivery', pass: 'Requirements met', evidence: 'Results', decider: 'Human', onFail: 'Revise'};

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-review-history-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  git(root, 'init', '-q');
  function write(path, data) {
    const filename = join(root, path);
    mkdirSync(dirname(filename), {recursive: true});
    writeFileSync(filename, typeof data === 'string' ? data : JSON.stringify(data));
  }
  function read(path) {
    return JSON.parse(readFileSync(join(root, path)));
  }
  function command(name, ...args) {
    const script = fileURLToPath(new URL('../scripts/' + name + '.mjs', import.meta.url));
    return spawnSync(process.execPath, [script, ...args], {cwd: root, encoding: 'utf8'});
  }
  async function refresh() {
    const path = await refreshWorkspaceReview(root);
    return JSON.parse(readFileSync(path, 'utf8').match(/id="review-data">([^]*?)<\/script>/)[1]);
  }
  return {root, write, read, command, refresh};
}

function roadmap(f, stream, version, {revisionDate, receipt = workflow} = {}) {
  const artifactPath = '.overdrive/evidence/roadmap-review/' + stream + '/' + version + '/index.html';
  const sourcePath = '.overdrive/' + stream + '-' + version + '.md';
  f.write(sourcePath, '# ' + stream + ' ' + version);
  const source = proof(f.root, sourcePath);
  const model = {title: stream, summary: 'Report work', version, revisionDate, state: 'proposed',
    source: sourcePath, sourceProof: source, git: {state: 'agreed', endpoint: 'worktree'},
    tasks: [task], decisions: [], gates: {approve: [rule], quality: [rule]}};
  f.write(artifactPath, '<script type="application/json" id="roadmap-data">' + JSON.stringify(model) + '</script>');
  const artifact = proof(f.root, artifactPath);
  f.write(receipt, {task: task.id, roadmap: {id: version, source, artifact, approval: {
    by: 'Reviewer', reference: 'chat/' + version, sha256: source.sha256, artifactSha256: artifact.sha256}}});
  return artifactPath;
}

function checkpoint(f, values) {
  f.write(taskPath, '# Task\n\n<!-- plan:start -->\nReview plan\n<!-- plan:end -->\n\n' +
    '```overdrive-checkpoint\n' + JSON.stringify({schemaVersion: 1, stage: 'quality', status: 'in-progress', ...values}) + '\n```\n');
}

test('governing roadmap uses revision order and gives an explicitly bound task precedence', async t => {
  const f = fixture(t);
  const older = roadmap(f, 'reports', 'R9');
  const newer = roadmap(f, 'reports', 'R10', {receipt: workflow.replace('.json', '-R10.json')});
  const future = new Date('2099-01-01');
  utimesSync(join(f.root, older), future, future);
  let data = await f.refresh();
  assert.equal(data.governingRoadmap, newer);
  assert.deepEqual(data.roadmap.map(item => item.id), [newer, older]);

  roadmap(f, 'different-stream', 'R20', {receipt: workflow.replace('.json', '-other.json')});
  data = await f.refresh();
  assert.equal(data.governingRoadmap, undefined);
  assert.ok(data.warnings.some(warning => /multiple accepted roadmap streams/i.test(warning)));

  checkpoint(f, {workflow});
  data = await f.refresh();
  assert.equal(data.governingRoadmap, older);
  assert.equal(data.currentTask.revision, older);
});

test('orders SHA-256-suffixed and legacy roadmap revisions by their numeric prefix', async t => {
  const f = fixture(t);
  const legacy = roadmap(f, 'reports', 'R8');
  const older = roadmap(f, 'reports', 'R9-FFFFFFFFFFFF', {receipt: workflow.replace('.json', '-R9.json')});
  const newer = roadmap(f, 'reports', 'R10-000000000001', {receipt: workflow.replace('.json', '-R10.json')});
  const view = await f.refresh();
  assert.equal(view.governingRoadmap, newer);
  assert.deepEqual(view.roadmap.map(item => item.id), [newer, older, legacy]);
});

test('orders roadmap streams by the date of their newest revision', async t => {
  const f = fixture(t);
  const prior = roadmap(f, 'alpha', 'R9', {revisionDate: '2026-11-29'});
  const latestAlpha = roadmap(f, 'alpha', 'R10', {revisionDate: '2026-11-30',
    receipt: workflow.replace('.json', '-alpha.json')});
  const latestZulu = roadmap(f, 'zulu', 'R1', {revisionDate: '2026-12-01',
    receipt: workflow.replace('.json', '-zulu.json')});
  const view = await f.refresh();
  assert.deepEqual(view.roadmap.map(item => item.id), [latestZulu, latestAlpha, prior]);
  assert.equal(view.governingRoadmap, undefined);
});

test('custom roadmap versions use saved dates and flag ambiguous older evidence', async t => {
  const f = fixture(t);
  const older = roadmap(f, 'reports', 'zulu', {revisionDate: '2026-11-10'});
  const newer = roadmap(f, 'reports', 'alpha', {revisionDate: '2026-11-11', receipt: workflow.replace('.json', '-alpha.json')});
  const future = new Date('2099-01-01');
  utimesSync(join(f.root, older), future, future);
  assert.equal((await f.refresh()).governingRoadmap, newer);

  roadmap(f, 'reports', 'legacy', {receipt: workflow.replace('.json', '-legacy.json')});
  const view = await f.refresh();
  assert.equal(view.governingRoadmap, undefined);
  assert.ok(view.warnings.some(warning => /revision order/i.test(warning)));
});

test('freezes design revisions and links review decisions to their exact bytes', async t => {
  const f = fixture(t);
  const road = roadmap(f, 'reports', 'R1');
  const sourcePath = '.overdrive/design.md';
  const revision = '.overdrive/evidence/design-review/T1/D1.json';
  f.write(sourcePath, 'Report contract');
  const design = {title: 'Export design', summary: 'Report contract', sourceProof: proof(f.root, sourcePath),
    roadmapArtifact: road,
    backend: {nodes: [{id: 'export', name: 'Export', summary: 'Responds with a report',
      checks: ['Success status'], contract: {response: '200'}}]}};
  f.write('design.json', design);
  let result = f.command('design-evidence', 'record', 'T1', 'D1', 'design.json');
  assert.equal(result.status, 0, result.stderr);
  const saved = f.read(revision);
  assert.equal((await f.refresh()).design[0].status, 'In review');

  f.write('design-copy.md', 'Report contract');
  f.write('design.json', {...design, sourceProof: proof(f.root, 'design-copy.md')});
  const duplicate = f.command('design-evidence', 'record', 'T1', 'D2', 'design.json');
  assert.equal(duplicate.status, 0, duplicate.stderr);
  assert.match(duplicate.stdout, /No material changes.*D1\.json/);
  assert.deepEqual((await f.refresh()).design.map(item => item.version), ['D1']);

  design.backend.nodes[0].contract.response = '404';
  f.write('design.json', design);
  result = f.command('design-evidence', 'record', 'T1', 'D1', 'design.json');
  assert.notEqual(result.status, 0, result.stdout);
  assert.deepEqual(f.read(revision), saved);
  const decision = {designSha256: proof(f.root, revision).sha256, outcome: 'approved', by: 'Reviewer', reference: 'chat/design'};
  f.write('decision.json', {...decision, designSha256: 'a'.repeat(64)});
  assert.notEqual(f.command('design-evidence', 'decide', 'T1', 'D1', 'decision.json').status, 0);
  f.write('decision.json', decision);
  f.write('.overdrive/review/index.html', '<h1>Old generated page</h1>');
  const unreviewable = f.command('design-evidence', 'decide', 'T1', 'D1', 'decision.json');
  assert.equal(unreviewable.status, 0, unreviewable.stderr);
  assert.match(unreviewable.stderr, /Audit warning:.*Review UI.*Design/i);
  await f.refresh();
  result = f.command('design-evidence', 'decide', 'T1', 'D1', 'decision.json');
  assert.equal(result.status, 0, result.stderr);
  const [reviewed] = (await f.refresh()).design;
  assert.equal(reviewed.status, 'Decision recorded');
  assert.equal(reviewed.governingRoadmap, road);
  assert.match(reviewed.decision, /Reviewer/);
  assert.equal(reviewed.backend.nodes[0].contract.response, '200');

  saved.design.backend.nodes[0].contract.response = '404';
  f.write(revision, saved);
  f.write('.overdrive/evidence/design-review/T1/legacy.json', {...design, schemaVersion: 1, roadmapArtifact: 'legacy-roadmap.html'});
  const data = await f.refresh();
  assert.deepEqual(data.design.map(item => item.status), ['Legacy evidence']);
  assert.ok(data.warnings.some(warning => warning.includes(revision)));
});

test('test suite design rejects unknown case links, duplicate case IDs, and invalid test types', t => {
  const f = fixture(t);
  f.write('design.md', 'Report export design');
  const testCase = {id: 'CSV-1', name: 'Select North', action: 'Export North', expected: 'Only North rows appear'};
  const suite = {id: 'CSV', name: 'CSV export', layer: 'Integration', verifier: 'node --test', cases: [testCase]};
  const design = {title: 'Export design', summary: 'Report contract', sourceProof: proof(f.root, 'design.md'),
    system: {nodes: [{id: 'export', name: 'Export', summary: 'Returns a report', checks: []}]}};
  const record = testSuites => {
    f.write('design.json', {...design, testSuites});
    return f.command('design-evidence', 'record', 'T1', 'D1', 'design.json');
  };
  const duplicate = record([suite, {...suite, id: 'CSV-2'}]);
  assert.notEqual(duplicate.status, 0);
  assert.match(duplicate.stderr, /Test case needs a distinct ID/);
  const broken = record([{...suite, scenarios: [{...testCase, id: 'EXPORT-DOWNLOAD', cases: ['MISSING']}]}]);
  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /Test scenario must link to distinct saved case IDs/);
  for (const types of [['smoke'], ['unit', 'unit']]) {
    const invalid = record([{...suite, cases: [{...testCase, types}]}]);
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /distinct test types/);
  }
});

test('freezes architecture decisions and verifies their design checks and superseded revision', async t => {
  const f = fixture(t);
  const road = roadmap(f, 'reports', 'R1');
  f.write('design.md', 'CSV selection decision');
  const design = {title: 'CSV design', summary: 'Choose filter ownership', sourceProof: proof(f.root, 'design.md'),
    roadmapArtifact: road, system: {nodes: [{id: 'api', name: 'Reports API', summary: 'Selects CSV rows',
      checks: ['Preview and CSV select the same rows']}] }};
  const first = {id: 'ADR-CSV-1', title: 'CSV filter ownership', owner: 'Team',
    context: 'Preview and export select the same report rows.',
    choice: 'Keep a filter in each caller.', rationale: 'The two callers can evolve separately.',
    tradeoff: 'Duplicated selection logic needs a parity test.',
    components: ['api'], verification: [{node: 'api', check: 'Preview and CSV select the same rows'}]};
  const write = (revision, decision) => {
    f.write('design.json', {...design, architectureDecisions: [decision]});
    return f.command('design-evidence', 'record', 'T1', revision, 'design.json');
  };
  const missingCheck = write('D1', {...first, verification: [{node: 'api', check: 'Missing check'}]});
  assert.equal(missingCheck.status, 1);
  assert.match(missingCheck.stderr, /saved System Design check/i);
  assert.equal(write('D1', first).status, 0);
  const prior = proof(f.root, '.overdrive/evidence/design-review/T1/D1.json');
  const replacement = {...first, id: 'ADR-CSV-2', choice: 'Share one filter.',
    rationale: 'Keep row selection in one place.', tradeoff: 'Both callers use the same filter contract.',
    supersedes: {id: first.id, artifact: prior}};
  assert.equal(write('D2', {...replacement, supersedes: {...replacement.supersedes, id: 'MISSING'}}).status, 1);
  assert.equal(write('D2', replacement).status, 0);
  assert.deepEqual(f.read('.overdrive/evidence/design-review/T1/D2.json').design.architectureDecisions, [replacement]);
  const [latest, earlier] = (await f.refresh()).design;
  assert.deepEqual(latest.architectureDecisions, [replacement]);
  assert.deepEqual(earlier.architectureDecisions, [first]);
  assert.equal(latest.status, 'In review');
  assert.equal(earlier.status, 'In review');
});

test('keeps Terraform readiness and verified workflow evidence on the exact IaC revision', async t => {
  const f = fixture(t);
  const road = roadmap(f, 'reports', 'R1');
  checkpoint(f, {});
  const record = f.read(workflow);
  const source = proof(f.root, taskPath, '<!-- plan:start -->', '<!-- plan:end -->');
  record.plan = {id: 'P1', source, scope: ['resource.tf'], endpoint: 'local worktree', approval: {
    by: 'Reviewer', reference: 'chat/plan', sha256: source.sha256, roadmapSha256: record.roadmap.source.sha256}};
  record.inventory = capture(f.root, record.plan.scope);
  record.quality = {checks: ['verify'], verifiers: {verify: {command: 'verify plan'}}};
  record.plan.approval.termsSha256 = termsDigest(record);
  f.write(workflow, record);
  f.write('resource.tf', 'resource "example_item" "report" {}');
  const current = checkedCandidate(f.root, record, 'worktree');
  const decisionPath = '.overdrive/evidence/workflow/T1-quality.json';
  f.write(decisionPath, {task: task.id, workflow, candidate: current.digest, termsSha256: record.plan.approval.termsSha256,
    planSha256: source.sha256, outcome: 'changes-requested', by: 'Reviewer', reference: 'chat/quality'});
  checkpoint(f, {workflow, candidate: current.digest, qualityDecision: proof(f.root, decisionPath)});
  const checkPath = '.overdrive/evidence/workflow/T1-check.json';
  const check = {id: 'verify', outcome: 'passed', candidate: current.digest, reference: 'run/verify'};
  f.write(checkPath, {...check, result: 'The Terraform check succeeded', command: 'verify plan', exitCode: 0});
  f.write('.overdrive/evidence/workflow/T1-checks.json', [{...check, source: proof(f.root, checkPath)}]);
  f.write('plan.json', {format_version: '1.2', applyable: false, complete: false,
    resource_changes: [{address: 'example_item.report', change: {actions: ['create'], after: {secret: 'SECRET_VALUE'}}}],
    checks: [{address: {to_display: 'check.report'}, status: 'unknown'}]});
  const result = f.command('infrastructure-evidence', '--stack', 'reports', '--revision', 'I1', '--plan', 'plan.json',
    '--workflow', workflow);
  assert.equal(result.status, 0, result.stderr);
  const [item] = (await f.refresh()).infrastructure;
  assert.equal(item.planComplete, false);
  assert.equal(item.planApplyable, false);
  assert.equal(item.task, task.id);
  assert.equal(item.governingRoadmap, road);
  assert.equal(item.qualityCandidate, current.digest);
  assert.equal(item.qualityStatus, 'Changes requested');
  assert.equal(item.testCases[0].status, 'Unknown');
  assert.equal(item.workflowChecks[0].status, 'Passed');
  const raw = readFileSync(join(f.root, item.artifact), 'utf8');
  assert.doesNotMatch(raw, /SECRET_VALUE|raw_attributes/);
  f.write('resource.tf', 'resource "example_item" "changed" {}');
  const [older] = (await f.refresh()).infrastructure;
  assert.equal(older.qualityStatus, 'Stale evidence');
  assert.equal(older.workflowChecks[0].status, 'Stale');
});
