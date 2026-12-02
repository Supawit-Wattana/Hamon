import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { GIT_INVENTORY_FORMAT, proof, reviewedTermsDigest } from '../scripts/evidence.mjs';
import { planReviews } from '../scripts/plan-evidence.mjs';

const folder = '.overdrive/evidence/workflow/';
const receipt = folder + 'CSV.json';
const planPath = '.overdrive/tasks/CSV.md';
const begin = '<!-- plan:P1:start -->';
const end = '<!-- plan:P1:end -->';
const body = '\r\n## Export plan\r\n\r\nProduce headers <script> as literal text.\r\n';
const hidden = 'PRIVATE UNRELATED MARKDOWN';
const inventoryHash = '22'.repeat(32);

function fixture(t, {schemaVersion = 3, rules = []} = {}) {
  const root = mkdtempSync(join(tmpdir(), 'overdrive-plan-evidence-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const records = new Map();
  const warnings = [];
  function write(path, bytes) {
    mkdirSync(dirname(join(root, path)), {recursive: true});
    writeFileSync(join(root, path), bytes);
  }
  write('roadmap.md', '# Roadmap\n');
  const source = proof(root, 'roadmap.md');
  const artifactPath = '.overdrive/evidence/roadmap-review/export/R1/index.html';
  write(artifactPath, '<script type="application/json" id="roadmap-data">' + JSON.stringify({
    version: 'R1', sourceProof: source, gates: {quality: rules}, tasks: [
      {id: 'CSV', title: 'Export CSV', dependencies: ['BASE']},
      {id: 'BASE', title: 'Report schema', dependencies: []},
    ],
  }) + '</script>');
  const artifact = proof(root, artifactPath);
  write(planPath, '# CSV\r\n' + begin + body + end + '\r\n' + hidden);
  const scope = ['docs', 'src', 'test'];
  const record = {task: 'CSV', schemaVersion,
    roadmap: {id: 'R1', source, artifact, approval: {by: 'Owner', reference: 'Roadmap answer', sha256: source.sha256,
      artifactSha256: artifact.sha256}},
    plan: {id: 'P1', source: proof(root, planPath, begin, end), scope, endpoint: 'local worktree'},
    inventory: {format: GIT_INVENTORY_FORMAT, scope, base: null, files: [{path: 'docs/readme.md', sha256: inventoryHash}]},
    quality: {checks: ['review'], verifiers: {review: {reviewer: 'Owner'}},
      testPaths: ['test'], productionPaths: [], nonCodePaths: ['docs']}};
  function approve(item = record) {
    item.plan.approval = {by: 'Mina', reference: 'Plan decision', sha256: item.plan.source.sha256,
      roadmapSha256: item.roadmap.source.sha256, termsSha256: reviewedTermsDigest(root, item)};
  }
  records.set(receipt, record);
  return {root, record, records, write, approve, warnings, run: () => planReviews(root, records, warnings)};
}

test('a draft displays only the exact verified plan section and review metadata', t => {
  const f = fixture(t);
  f.records.set(folder + 'CSV-checks.json', [{id: 'review'}]);
  f.records.set(folder + 'CSV-handoff.json', {workflow: receipt});
  const items = f.run();
  assert.equal(items.length, 1);
  const [item] = items;
  assert.equal(item.status, 'Draft');
  assert.deepEqual([item.id, item.group, item.version, item.label], [receipt, 'CSV', 'P1', 'Export CSV']);
  assert.equal(item.governingRoadmap, '.overdrive/evidence/roadmap-review/export/R1/index.html');
  assert.equal(item.body, body);
  assert.equal(item.fields['Plan text'], body);
  assert.equal(item.fields.Scope, 'docs\nsrc\ntest');
  assert.equal(item.fields['Git endpoint'], 'worktree · local worktree');
  assert.equal(item.fields['Non-code paths'], 'docs');
  assert.match(item.source, /^\.overdrive\/tasks\/CSV\.md · [a-f0-9]{64}$/);
  assert.match(item.termsSha256, /^[a-f0-9]{64}$/);
  assert.equal(item.approval, undefined);
  assert.equal(JSON.stringify(item).includes(hidden), false);
  assert.equal(JSON.stringify(item).includes(inventoryHash), false);
  assert.deepEqual(f.warnings, []);
});

test('orders plan histories by the date of each task’s latest plan revision', t => {
  const f = fixture(t);
  const second = folder + 'CSV-P2.json';
  const laterTask = folder + 'Z-EXPORT.json';
  f.records.set(second, {...f.record, plan: {...f.record.plan, id: 'P2'}});
  f.records.set(laterTask, {...f.record, task: 'Z-EXPORT'});
  for (const [path, date] of [[receipt, '2026-12-02'], [second, '2026-11-30'], [laterTask, '2026-12-01']]) {
    f.write(path, JSON.stringify(f.records.get(path)));
    const time = new Date(date);
    utimesSync(join(f.root, path), time, time);
  }
  const items = f.run();
  assert.deepEqual(items.map(item => item.id), [laterTask, second, receipt]);
  assert.equal(items[0].time, '2026-12-01T00:00:00.000Z');
});

test('a recorded approval displays its reviewer only while all approval bindings verify', t => {
  const f = fixture(t);
  f.approve();
  let [item] = f.run();
  assert.equal(item.status, 'Approved');
  assert.equal(item.approval, 'Mina · Plan decision');
  assert.equal(item.termsSha256, f.record.plan.approval.termsSha256);

  f.record.quality.nonCodePaths = [];
  [item] = f.run();
  assert.equal(item.status, 'Approval unverified');
  assert.equal(item.approval, undefined);
  assert.notEqual(item.termsSha256, f.record.plan.approval.termsSha256);
  assert.equal(item.body, body);
});

test('a legacy plan with an immutable whole-file proof can still verify approval', t => {
  const f = fixture(t, {schemaVersion: null});
  delete f.record.schemaVersion;
  delete f.record.quality.verifiers;
  f.write('original-plan.md', '\ufeff# Original CSV plan\n');
  f.record.plan.source = proof(f.root, 'original-plan.md');
  f.approve();
  f.record.quality.red = {command: 'unbound RED command'};
  f.record.quality.testTargets = {review: {cases: {ids: ['unbound-test'], minimumPassed: 1}}};
  const [item] = f.run();
  assert.equal(item.status, 'Approved');
  assert.equal(item.body, '\ufeff# Original CSV plan\n');
  assert.equal(JSON.stringify(item).includes('unbound'), false);
});

test('a stale, missing, ambiguous, or invalid UTF-8 source exposes metadata without plan markdown', t => {
  const f = fixture(t);
  f.write(planPath, begin + hidden + end);
  let [item] = f.run();
  assert.equal(item.status, 'Evidence unverified');
  assert.equal(item.id, receipt);
  assert.equal(Object.hasOwn(item, 'body'), false);
  assert.ok(Object.values(item.fields).every(value => typeof value === 'string'));
  assert.equal(JSON.stringify(item).includes(hidden), false);

  f.write(planPath, begin + body + end + begin + hidden + end);
  [item] = f.run();
  assert.equal(item.status, 'Evidence unverified');
  assert.equal(JSON.stringify(item).includes(hidden), false);

  delete f.record.plan.source;
  [item] = f.run();
  assert.equal(item.status, 'Evidence unverified');
  assert.equal(item.source, undefined);

  f.write(planPath, Buffer.concat([Buffer.from(begin), Buffer.from([0xff]), Buffer.from(end)]));
  f.record.plan.source = proof(f.root, planPath, begin, end);
  [item] = f.run();
  assert.equal(item.status, 'Evidence unverified');
  assert.equal(item.body, undefined);
  assert.ok(f.warnings.every(warning => warning.includes(receipt) && !warning.includes(hidden)));
});

test('a valid proof for a different task record cannot expose its markdown', t => {
  const f = fixture(t);
  const other = '.overdrive/tasks/BASE.md';
  f.write(other, begin + hidden + end);
  f.record.plan.source = proof(f.root, other, begin, end);
  const [item] = f.run();
  assert.equal(item.status, 'Evidence unverified');
  assert.equal(JSON.stringify(item).includes(hidden), false);
});

test('invalid roadmap evidence removes its link while retaining an independently verified section', t => {
  const f = fixture(t);
  f.write('roadmap.md', '# Replaced roadmap');
  const [item] = f.run();
  assert.equal(item.status, 'Evidence unverified');
  assert.equal(item.governingRoadmap, undefined);
  assert.equal(item.label, 'CSV');
  assert.equal(item.body, body);
});

test('a pending amendment appears first and earlier approvals remain available', t => {
  const f = fixture(t);
  f.approve();
  const later = structuredClone(f.record);
  later.plan.id = 'P10';
  delete later.plan.approval;
  const intermediate = structuredClone(later);
  intermediate.plan.id = 'P2';
  const separateTask = structuredClone(later);
  separateTask.task = 'BASE';
  separateTask.plan.id = 'P1';
  const separateTaskPath = '.overdrive/tasks/BASE.md';
  f.write(separateTaskPath, begin + '# Report schema' + end);
  separateTask.plan.source = proof(f.root, separateTaskPath, begin, end);
  f.records.set(folder + 'CSV-P2.json', intermediate);
  f.records.set(folder + 'CSV-P10.json', later);
  f.records.set(folder + 'BASE.json', separateTask);
  assert.deepEqual(f.run().map(({task, version, status}) => [task, version, status]), [
    ['BASE', 'P1', 'Draft'], ['CSV', 'P10', 'Draft'], ['CSV', 'P2', 'Draft'], ['CSV', 'P1', 'Approved'],
  ]);
});

test('receipts that disagree about the same task and plan version cannot present plan text', t => {
  const f = fixture(t);
  const alternate = structuredClone(f.record);
  f.write('alternate-plan.md', '# Conflicting plan');
  alternate.plan.source = proof(f.root, 'alternate-plan.md');
  f.records.set(folder + 'CSV-copy.json', alternate);
  const items = f.run();
  assert.equal(items.length, 2);
  for (const item of items) {
    assert.equal(item.status, 'Evidence unverified');
    assert.equal(item.body, undefined);
    assert.match(item.issue, /multiple.*receipts/i);
  }
});

test('planned check rows show applicable phase, verifier, named IDs and minimums in phase order', t => {
  const f = fixture(t, {rules: [
    {id: 'review', tasks: [], enforceAt: 'quality-gate'},
    {id: 'ci', tasks: [], enforceAt: 'quality-gate'},
    {id: 'tests', tasks: ['CSV'], enforceAt: 'implementation-exit', testTargets: {cases: 1, scenarios: 'all'}},
    {id: 'red', tasks: ['CSV'], enforceAt: 'test-first', guardrail: 'red-evidence'},
  ]});
  f.record.quality.checks = ['review', 'tests', 'ci'];
  f.record.quality.verifiers = {review: {reviewer: 'Owner'}, tests: {command: 'npm test'}, ci: {job: 'checks/unit'}};
  f.record.quality.testTargets = {tests: {
    cases: {ids: ['header', 'newline'], minimumPassed: 1}, scenarios: {ids: ['export'], minimumPassed: 1},
  }};
  f.record.quality.productionPaths = ['src'];
  f.record.quality.red = {command: 'npm test -- header', assertions: {header: {path: 'test/csv.test.mjs', expected: true}}};
  f.record.prerequisites = {BASE: {path: folder + 'BASE-handoff.json', sha256: '33'.repeat(32)}};
  const [item] = f.run();
  assert.equal(item.status, 'Draft');
  assert.deepEqual(item.testCases.map(({name, status}) => [name, status]), [
    ['tests', 'Planned'], ['review', 'Planned'], ['ci', 'Planned'],
  ]);
  assert.match(item.testCases[0].detail, /Implementation exit.*npm test.*1 of 2.*header, newline/s);
  assert.match(item.testCases[1].detail, /Quality gate.*Owner/s);
  assert.match(item.testCases[2].detail, /checks\/unit/);
  assert.match(item.fields['Expected test targets'], /1 of 1.*export/s);
  assert.match(item.fields['Expected RED'], /npm test -- header.*header.*test\/csv\.test\.mjs.*true/s);
  assert.match(item.fields.Prerequisites, /BASE.*BASE-handoff\.json/);
});
