import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { candidate, capture, checkApprovals, GIT_INVENTORY_FORMAT, proof, qualitySchedule,
  reviewedTermsDigest } from '../scripts/evidence.mjs';
import { verifyQualityEvidence } from '../scripts/quality-evidence.mjs';

const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const roadmap = fileURLToPath(new URL('../subskills/overdrive-review/scripts/build-roadmap.mjs', import.meta.url));
const latency = {operator: '<=', target: 100, unit: 'ms'};
const rule = {id: 'p95-latency', title: 'Verify p95 latency', applies: 'Export task', tasks: ['T1'],
  enforceAt: 'implementation-exit', pass: 'p95 latency is at most 100 ms', evidence: 'Benchmark result',
  decider: 'Owner', onFail: 'Return to implementation'};

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-quality-metrics-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const write = (path, value) => writeFileSync(join(cwd, path),
    typeof value === 'string' ? value : JSON.stringify(value));
  const source = path => proof(cwd, path);
  execFileSync('git', ['init', '-q', '--template='], {cwd, stdio: 'pipe'});
  write('roadmap.md', '# Export roadmap\n');
  write('plan.md', '# Export plan\n');
  const roadmapSource = source('roadmap.md');
  const planSource = source('plan.md');
  const scope = ['src'];
  const record = {
    schemaVersion: 2, task: 'T1', inventory: capture(cwd, scope, undefined, GIT_INVENTORY_FORMAT),
    roadmap: {id: 'R1', source: roadmapSource, approval: {
      by: 'Owner', reference: 'Roadmap review', sha256: roadmapSource.sha256,
    }},
    plan: {id: 'P1', source: planSource, scope, endpoint: 'local worktree', approval: {
      by: 'Owner', reference: 'Plan review', sha256: planSource.sha256, roadmapSha256: roadmapSource.sha256,
    }},
    quality: {checks: [rule.id, 'review'], verifiers: {
      [rule.id]: {command: 'benchmark-export'}, review: {reviewer: 'Owner'},
    }, testPaths: [], productionPaths: []},
  };
  const current = candidate(cwd, record.inventory, 'worktree');
  let reviewVersion = 0;

  function freeze(metric, enforceAt = rule.enforceAt) {
    write('roadmap.json', {
      title: 'Export roadmap', summary: 'Review export performance', version: 'R1', source: 'roadmap.md',
      sourceProof: roadmapSource, state: 'proposed', git: {endpoint: 'local worktree', state: 'proposed'},
      scope: {in: ['Export'], out: []}, decisions: [],
      tasks: [{id: 'T1', title: 'Export', summary: 'Verify latency', owner: 'Owner', priority: 'normal',
        status: 'ready', acceptance: ['Measure latency'], dependencies: []}],
      gates: {approve: [rule], quality: [{...rule, metric, enforceAt},
        {...rule, id: 'review', title: 'Review exports', enforceAt: 'quality-gate', evidence: 'Review notes'}]},
    });
    const artifact = 'roadmap-' + ++reviewVersion + '.html';
    execFileSync(process.execPath, [roadmap, 'roadmap.json', artifact], {cwd, stdio: 'pipe'});
    record.roadmap.artifact = source(artifact);
    record.roadmap.approval.artifactSha256 = record.roadmap.artifact.sha256;
  }

  function approve() {
    record.plan.approval.termsSha256 = reviewedTermsDigest(cwd, record);
    write('workflow.json', record);
  }

  function saveCheck(id, details) {
    const receipt = {id, outcome: 'passed', reference: id + '.json', candidate: current.digest};
    write(receipt.reference, {...receipt, ...details});
    return {...receipt, source: source(receipt.reference)};
  }

  const measured = metric => saveCheck(rule.id, {
    command: 'benchmark-export', exitCode: 0, result: 'Benchmark reported success', metric,
  });
  function gate(name, metric) {
    const review = saveCheck('review', {reviewer: 'Owner', result: 'Export reviewed'});
    write('checks.json', [measured(metric), review]);
    return spawnSync(process.execPath, [workflow, name, 'workflow.json', 'checks.json'], {cwd, encoding: 'utf8'});
  }
  return {cwd, record, current, freeze, approve, measured, gate};
}

test('scheduled roadmap metrics require comparison operators, finite targets, units and a receipt stage', () => {
  const schedule = additions => qualitySchedule({tasks: [{id: 'T1'}], gates: {quality: [{...rule, ...additions}]}});
  for (const invalid of [null, {...latency, operator: '~'}, {...latency, operator: ['<=']},
    {...latency, target: '100'}, {...latency, target: Infinity}, {...latency, unit: ' '}]) {
    assert.throws(() => schedule({metric: invalid}), /metric.*p95-latency|p95-latency.*metric/i);
  }
  assert.throws(() => schedule({metric: latency, enforceAt: undefined}), /enforcement point/i);
  assert.throws(() => schedule({metric: latency, enforceAt: 'test-first', guardrail: 'red-evidence'}),
    /metric.*p95-latency|p95-latency.*metric/i);
});

test('implementation exit and Quality reject claimed passes above the approved latency target', t => {
  const {freeze, approve, gate} = fixture(t);
  freeze(latency);
  approve();
  for (const stage of ['implementation-exit', 'quality']) {
    const rejected = gate(stage, {value: 130, unit: 'ms'});
    assert.equal(rejected.status, 1, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /130 ms.*<= 100 ms/);
    const passed = gate(stage, {value: 100, unit: 'ms'});
    assert.equal(passed.status, 0, passed.stderr);
    assert.equal(JSON.parse(passed.stdout).ready, true);
  }
});

test('final-only metrics require a finite observation in the approved unit from the proved snapshot', t => {
  const {freeze, approve, gate} = fixture(t);
  freeze(latency, 'quality-gate');
  approve();
  const exit = gate('implementation-exit', undefined);
  assert.equal(exit.status, 0, exit.stderr);
  for (const observation of [undefined, {value: '92', unit: 'ms'}, {value: 0.092, unit: 's'}, {value: 92}]) {
    const result = gate('quality', observation);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /p95-latency.*metric/i);
  }
});

test('numeric comparisons apply their own boundary and preserve the approved target', t => {
  const {cwd, record, current, freeze, approve, measured} = fixture(t);
  const id = rule.id;
  freeze(latency);
  approve();
  freeze({...latency, target: 140});
  assert.throws(() => checkApprovals(cwd, record), /stale approval/i);
  for (const [operator, passingValue, failingValue] of [
    ['<', 99, 100], ['=', 100, 101], ['>=', 100, 99], ['>', 101, 100],
  ]) {
    freeze({...latency, operator});
    approve();
    const verify = value => verifyQualityEvidence(cwd, record, current,
      [measured({value, unit: 'ms'})], [id], checkApprovals(cwd, record).metrics);
    assert.doesNotThrow(() => verify(passingValue));
    assert.throws(() => verify(failingValue), /does not satisfy/);
  }
});
