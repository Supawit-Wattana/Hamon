import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { capture, embeddedSnapshot, proof, termsDigest } from '../scripts/evidence.mjs';

const script = path => fileURLToPath(new URL('../' + path, import.meta.url));
const roadmap = script('../overdrive-review/scripts/build-roadmap.mjs');
const architecture = script('../overdrive-review/scripts/build-architecture.mjs');
const workflow = script('scripts/workflow.mjs');

test('builds a source map and blueprint from an approved task before edits', t => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-implementation-')));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const run = (binary, ...args) => execFileSync(binary, args, {cwd, stdio: 'pipe', encoding: 'utf8'});
  const node = (path, ...args) => run(process.execPath, path, ...args);
  const write = (path, value) => {
    const file = join(cwd, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  const read = path => readFileSync(join(cwd, path), 'utf8');
  run('git', 'init', '-q');
  write('src/report.js', 'export const report = () => []\n');
  write('roadmap.md', '# Export roadmap\n');
  write('plan.md', '# Export plan\n');
  const rule = {title: 'Verify', applies: 'All tasks', pass: 'Checks pass', evidence: 'Test result', decider: 'Owner', onFail: 'Revise'};
  const source = proof(cwd, 'roadmap.md');
  const road = '.overdrive/evidence/roadmap-review/project/R1/index.html';
  write('roadmap.json', {
    title: 'Reports', summary: 'Export reports', version: 'R1', source: 'roadmap.md', sourceProof: source, state: 'proposed',
    git: {endpoint: 'local worktree', state: 'proposed'}, scope: {in: ['Exports'], out: []},
    tasks: [{id: 'T1', title: 'Export', summary: 'Add exports', owner: 'Human', priority: 'normal',
      status: 'ready', dependencies: [], acceptance: ['Exports contain report rows']}],
    gates: {approve: [rule], quality: [rule]}, decisions: [],
  });
  node(roadmap, 'roadmap.json', road);
  const artifact = proof(cwd, road);
  const plan = proof(cwd, 'plan.md');
  const receipt = '.overdrive/evidence/workflow/T1.json';
  const scope = ['src'];
  const record = {
    task: 'T1', roadmap: {id: 'R1', source, artifact, approval: {
      by: 'Human', reference: 'chat/R1', sha256: source.sha256, artifactSha256: artifact.sha256,
    }}, plan: {id: 'P1', source: plan, scope, endpoint: 'local worktree', approval: {
      reference: 'chat/P1', sha256: plan.sha256, roadmapSha256: source.sha256,
    }}, inventory: capture(cwd, scope), quality: {checks: ['tests']},
  };
  record.plan.approval.termsSha256 = termsDigest(record);
  write(receipt, record);
  const input = '.overdrive/scratch/implementation-map.json';
  const model = {
    task: 'T1', plan: 'P1', workflow: receipt, title: 'Export implementation map', summary: 'Follow report data into export',
    nodes: [
      {id: 'reports', kind: 'component', title: 'Reports', summary: 'Report data and export'},
      {id: 'report', kind: 'file', component: 'reports', path: 'src/report.js', title: 'Report', summary: 'Loads report data'},
      {id: 'export', kind: 'file', component: 'reports', path: 'src/export.js', title: 'Export', summary: 'Will serialize rows', planned: true},
    ], edges: [{from: 'reports', to: 'report', label: 'Report entry', confidence: 'confirmed',
      source: {path: 'src/report.js', line: 1}}, {from: 'report', to: 'export', label: 'Feeds rows', confidence: 'unverified'}],
    entryPoints: ['reports'], coverage: ['Export is planned.'],
  };
  write(input, model);
  assert.throws(() => node(architecture, '--implementation', input), /missing plan reviewer/i);
  record.plan.approval.by = 'Human';
  write(receipt, record);
  const status = JSON.parse(node(workflow, 'status'));
  assert.equal(status.implementationMap, 'ready');
  assert.deepEqual(status.blockers, []);
  write('.overdrive/tasks/T1.md', '# Export\n\n```overdrive-checkpoint\n' + JSON.stringify({
    schemaVersion: 1, stage: 'implementation', status: 'in-progress', owner: 'Delivery', next: 'Write tests', workflow: receipt,
  }) + '\n```\n');
  const result = node(architecture, '--implementation', input);
  const snapshot = result.match(/at .*?(\.overdrive\/evidence\/architecture-review\/[^\n]+\/index\.html)/)[1];
  assert.match(node(architecture, '--check', snapshot), /Verified T1 implementation map/);
  const frozen = embeddedSnapshot(read(snapshot), 'architecture-data');
  assert.equal(frozen.phase, 'implementation');
  assert.ok(frozen.candidate.files.some(file => file.path === 'src/report.js' && file.sha256));
  assert.equal(frozen.candidate.qualityDigest, undefined);
  const review = embeddedSnapshot(read('.overdrive/review/index.html'), 'review-data');
  assert.equal(review.architecture[0].status, 'Blueprint');
  const hash = snapshot.split('/').at(-2).slice('implementation-'.length);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(review.architecture[0].version, 'BLUEPRINT-' + hash.slice(0, 12).toUpperCase());
  assert.equal(review.architecture[0].nodes.find(node => node.id === 'export').state, 'Planned');
  assert.equal(review.architecture[0].qualityCandidate, undefined);
  assert.equal(review.architecture[0].handoffStatus, undefined);
  assert.equal(review.currentTask.architecture, snapshot);
  assert.match(node(architecture, '--implementation', input), /reused/i);

  write(input, {...model, coverage: ['Export and report are in scope.']});
  const changed = node(architecture, '--implementation', input).split(' at ').at(-1).trim();
  write(input, model);
  const reverted = node(architecture, '--implementation', input);
  assert.match(reverted, /Rendered T1 implementation map/);
  const revertedPath = reverted.split(' at ').at(-1).trim();
  assert.notEqual(revertedPath, join(cwd, snapshot));
  assert.notEqual(revertedPath, changed);
  assert.equal(embeddedSnapshot(read(revertedPath.slice(cwd.length + 1)), 'architecture-data').candidate.digest,
    frozen.candidate.digest);
  assert.match(node(architecture, '--implementation', input), /reused/i);

  write(input, {...model, nodes: model.nodes.map(node => node.planned ? {...node, path: 'outside.js'} : node)});
  assert.throws(() => node(architecture, '--implementation', input), /outside the approved scope/i);
  write(input, model);
  write('src/export.js', 'export const csv = () => ""\n');
  assert.throws(() => node(architecture, '--check', snapshot), /stale.*planned path/i);
  rmSync(join(cwd, 'src/export.js'));
  write('src/report.js', 'export const report = () => [1]\n');
  assert.throws(() => node(architecture, '--check', snapshot), /stale.*changed/i);
});
