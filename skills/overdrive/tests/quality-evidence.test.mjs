import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { capture, proof, reviewedTermsDigest, termsDigest } from '../scripts/evidence.mjs';

const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const roadmap = fileURLToPath(new URL('../subskills/overdrive-review/scripts/build-roadmap.mjs', import.meta.url));
const guardrail = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));

function fixture(t, {quality = {}, existingTest = false, priorWork = false, untrackedTest = false} = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-quality-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  function write(path, content) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
  const git = (...args) => execFileSync('git', args, {cwd, stdio: 'pipe', encoding: 'utf8'}).trim();
  const commit = () => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Fixture');
  const source = (path, ...markers) => proof(cwd, path, ...markers);
  const cli = (...args) => spawnSync(process.execPath, [workflow, ...args], {cwd, encoding: 'utf8'});
  const run = (...args) => {
    const result = cli(...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  git('init', '-q');
  write('src/main.js', 'export const value = 1;\n');
  if (existingTest) write('tests/original.js', 'test for the original requirement');
  git('add', '.');
  commit();
  if (priorWork) write('src/prior.js', 'unrelated starting work');
  if (untrackedTest) write('tests/untracked.js', 'starting test');

  write('roadmap.md', 'Approved behavior and gates');
  write('plan.md', 'Update the approved behavior');
  const roadmapSource = source('roadmap.md');
  const planSource = source('plan.md');
  const rule = {title: 'Verify', applies: 'All changes', pass: 'Tests pass', evidence: 'Test output', decider: 'Owner', onFail: 'Revise'};
  write('roadmap.json', {title: 'Fixture', summary: 'Fixture', version: 'R1', source: 'roadmap.md',
    sourceProof: roadmapSource, scope: {in: ['src'], out: ['deployment']}, state: 'proposed',
    git: {endpoint: 'local worktree', state: 'proposed'}, gates: {approve: [rule], quality: [rule]},
    tasks: [{id: 'T1', title: 'Task', summary: 'Scope', owner: 'Human', priority: 'high', status: 'ready',
      dependencies: [], acceptance: ['Verify behavior']}],
    decisions: [{title: 'Review', question: 'Review draft', owner: 'Human', tasks: []}]});
  execFileSync(process.execPath, [roadmap, 'roadmap.json', 'roadmap.html'], {cwd, stdio: 'pipe'});
  const artifact = source('roadmap.html');
  const record = {task: 'T1', roadmap: {id: 'R1', source: roadmapSource, artifact, approval: {
    by: 'Human', reference: 'review/1', sha256: roadmapSource.sha256, artifactSha256: artifact.sha256,
  }}, plan: {id: 'P1', scope: ['src', 'tests'], endpoint: 'local worktree', source: planSource, approval: {
    by: 'Human', reference: 'review/2', sha256: planSource.sha256, roadmapSha256: roadmapSource.sha256,
  }}, inventory: capture(cwd, ['src', 'tests']), quality: {checks: ['tests'], ...quality}};
  record.plan.approval.termsSha256 = termsDigest(record);
  const save = () => write('task.json', record);
  save();

  function checks(candidate, {snapshot = {}, receipt = {}, omitSource = false, markers = false} = {}) {
    const fields = {id: 'tests', outcome: 'passed', candidate: candidate.digest, reference: 'tests.json'};
    const data = JSON.stringify({...fields, command: 'node --test', exitCode: 0, result: '1 test passed', ...snapshot});
    const marked = `Other fixture text\n<!-- start -->${data}<!-- end -->\n`;
    write('tests.json', markers ? marked : data);
    const verifiedSource = markers ? source('tests.json', '<!-- start -->', '<!-- end -->') : source('tests.json');
    write('checks.json', [{...fields, ...(omitSource ? {} : {source: verifiedSource}), ...receipt}]);
  }

  function red(path = 'tests/new.js', overrides = {}) {
    const command = 'node --test tests/new.js';
    const test_sha256 = {[path]: source(path).sha256};
    write('red.json', {base: record.inventory.base, command, outcome: 'failed', exitCode: 1,
      result: 'AssertionError: expected 2, received 1', test_sha256, ...overrides});
    return {plan: 'P1', planSha256: record.plan.source.sha256, termsSha256: record.plan.approval.termsSha256,
      command, evidence: 'red.json', source: source('red.json'), test_sha256};
  }

  function checkEdit(path) {
    const result = spawnSync('python3', [guardrail, '--paths'], {
      cwd, input: JSON.stringify({cwd, paths: [path]}), encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }

  return {cwd, record, write, source, git, commit, run, cli, save, checks, red, checkEdit,
    candidate: view => run('candidate', 'task.json', ...(view ? [view] : [])),
    quality: view => cli('quality', 'task.json', 'checks.json', ...(view ? [view] : []))};
}

function blocked(result, reason) {
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, reason);
}

test('a passing receipt requires a matching source snapshot', t => {
  const f = fixture(t);
  f.write('src/main.js', 'export const value = 2;\n');
  const current = f.candidate();
  f.checks(current, {omitSource: true});
  blocked(f.quality(), /evidence|source/i);
  for (const snapshot of [{id: 'typecheck'}, {candidate: 'old'}, {outcome: 'failed'}, {result: ' '}, {exitCode: 1}]) {
    f.checks(current, {snapshot});
    blocked(f.quality(), /evidence|snapshot|result|exit/i);
  }
  f.checks(current, {markers: true});
  assert.equal(f.quality().status, 0);
});

test('new plan terms require explicit path classifications and approved verifiers', t => {
  const f = fixture(t);
  delete f.record.plan.approval.termsSha256;
  f.save();
  blocked(f.cli('terms', 'task.json'), /schemaVersion/i);
  f.record.schemaVersion = 2;
  f.write('scope.json', f.record.plan.scope);
  f.record.inventory = f.run('capture', 'scope.json');
  for (const quality of [
    {checks: ['tests']},
    {checks: ['tests'], verifiers: {tests: {command: 'node --test'}}},
  ]) {
    f.record.quality = quality;
    f.save();
    assert.throws(() => reviewedTermsDigest(f.cwd, f.record), /verifier|paths/i);
  }
  Object.assign(f.record.quality, {testPaths: ['tests'], productionPaths: []});
  f.save();
  blocked(f.cli('terms', 'task.json'), /schemaVersion 5/i);
  f.record.plan.approval.termsSha256 = reviewedTermsDigest(f.cwd, f.record);
  f.save();
  assert.equal(f.run('terms', 'task.json').sha256, f.record.plan.approval.termsSha256);
  f.write('src/main.js', 'export const value = 2;\n');
  f.checks(f.candidate());
  blocked(f.quality(), /unclassified.*src\/main\.js/i);
  f.write('src/main.js', 'export const value = 1;\n');
  f.record.quality.nonCodePaths = ['src/usage.md'];
  f.save();
  f.record.plan.approval.termsSha256 = reviewedTermsDigest(f.cwd, f.record);
  f.save();
  f.write('src/usage.md', 'Documentation for the task\n');
  f.checks(f.candidate());
  assert.equal(f.quality().status, 0);
});

test('Git-normalized candidates preserve exact test witnesses across worktree, index and commit', t => {
  const f = fixture(t);
  f.write('.gitattributes', '*.js text eol=crlf\n');
  f.git('add', '.gitattributes');
  f.commit();
  rmSync(join(f.cwd, 'src/main.js'));
  f.git('checkout', '--', 'src/main.js');
  assert.match(readFileSync(join(f.cwd, 'src/main.js'), 'utf8'), /\r\n/);
  assert.equal(f.git('diff', '--name-only'), '');
  f.record.schemaVersion = 2;
  f.write('scope.json', f.record.plan.scope);
  f.record.inventory = f.run('capture', 'scope.json');
  f.record.quality = {checks: ['tests'], verifiers: {tests: {command: 'node --test'}},
    testPaths: ['tests'], productionPaths: ['src']};
  f.save();
  f.record.plan.approval.termsSha256 = reviewedTermsDigest(f.cwd, f.record);
  f.write('tests/new.js', '// expected behavior\r\n');
  f.write('witness.json', ['tests/new.js']);
  const witness = f.run('capture', 'witness.json').files[0];
  assert.equal(witness.sha256, f.source('tests/new.js').sha256);
  const test_blobs = {'tests/new.js': witness.blob};
  f.record.red = {...f.red('tests/new.js', {test_blobs}), test_blobs};
  f.save();
  f.write('src/main.js', 'export const value = 2;\r\n');
  const worktree = f.candidate();
  f.checks(worktree);
  f.write('.overdrive/guardrail-policy.json', {required: true, test_patterns: ['tests/*'], production_patterns: ['src/*']});
  const active = f.run('activate', 'task.json');
  f.write('.overdrive/guardrail.json', {...active, red: f.record.red});
  assert.deepEqual(f.checkEdit('src/main.js'), {});
  f.git('add', 'src', 'tests');
  assert.equal(f.candidate('index').digest, worktree.digest);
  assert.equal(f.quality('index').status, 0, f.quality('index').stderr);
  f.write('tests/new.js', '// expected behavior\n');
  blocked(f.quality('index'), /failing-test evidence/i);
  f.write('tests/new.js', '// expected behavior\r\n');
  f.commit();
  assert.equal(f.candidate('commit').digest, worktree.digest);
  assert.equal(f.quality('commit').status, 0, f.quality('commit').stderr);
});

test('Quality evidence must use the verifier in the approved terms', t => {
  const f = fixture(t, {quality: {verifiers: {tests: {command: 'node --test'}}}});
  f.write('src/main.js', 'export const value = 2;\n');
  const current = f.candidate();
  f.checks(current, {snapshot: {command: 'echo test'}});
  blocked(f.quality(), /approved verifier/i);
  f.checks(current);
  assert.equal(f.quality().status, 0);
  f.record.quality.verifiers.tests.command = 'echo test';
  f.save();
  blocked(f.quality(), /stale approval/i);
});

test('adoption protects previously untracked tests from subsequent edits', t => {
  const f = fixture(t, {untrackedTest: true, quality: {testPaths: ['tests']}});
  f.record.plan.adoptPreexisting = ['tests/untracked.js'];
  f.record.plan.approval.termsSha256 = termsDigest(f.record);
  f.save();
  f.checks(f.candidate());
  assert.equal(f.quality().status, 0);

  f.write('tests/untracked.js', 'changed test');
  f.checks(f.candidate());
  blocked(f.quality(), /correction.*untracked/i);
});

test('Quality applies the active guardrail’s existing-test overrides', t => {
  const f = fixture(t, {existingTest: true});
  f.write('.overdrive/guardrail-policy.json', {required: true, test_patterns: ['spec/*'],
    production_patterns: ['src/*']});
  const state = f.run('activate', 'task.json');
  f.write('.overdrive/guardrail.json', {...state, preexisting_tests: ['tests/original.js']});
  rmSync(join(f.cwd, 'tests/original.js'));
  f.checks(f.candidate());
  blocked(f.quality(), /correction.*original/i);
});

test('hosted Quality evidence requires the tested Git revision for the candidate', t => {
  const f = fixture(t);
  f.write('src/main.js', 'export const value = 2;\n');
  f.git('add', 'src/main.js');
  f.commit();
  const current = f.candidate('commit');
  const reference = 'https://ci.example.invalid/runs/123';
  const hosted = {reference, command: undefined, exitCode: undefined, result: '1 check passed'};
  f.checks(current, {receipt: {reference}, snapshot: {...hosted, revision: f.record.inventory.base}});
  blocked(f.quality('commit'), /revision|candidate/i);
  f.checks(current, {receipt: {reference}, snapshot: {...hosted, revision: current.commit}});
  assert.equal(f.quality('commit').status, 0);
});

test('a saved manual review result can satisfy a Quality check with a named reviewer', t => {
  const f = fixture(t, {quality: {checks: ['architecture']}});
  f.write('src/main.js', 'export const value = 2;\n');
  const current = f.candidate();
  const fields = {id: 'architecture', reference: 'review/architecture/R1'};
  const review = {...fields, reviewer: 'Human', command: undefined, exitCode: undefined,
    result: 'Reviewed the exact candidate and resolved the finding about input validation'};
  f.checks(current, {receipt: fields, snapshot: {...review, reviewer: ''}});
  blocked(f.quality(), /reviewer/i);
  f.checks(current, {receipt: fields, snapshot: {...review, command: 'node --test'}});
  blocked(f.quality(), /review/i);
  f.checks(current, {receipt: fields, snapshot: review});
  assert.equal(f.quality().status, 0);
});

test('pre-commit hosted evidence verifies the Git candidate with unrelated starting work present', t => {
  const f = fixture(t, {priorWork: true});
  f.write('src/main.js', 'export const value = 2;\n');
  f.git('add', 'src/main.js');
  const current = f.candidate('index');
  const tree = f.git('write-tree');
  const revision = f.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit-tree', tree, '-p', current.base, '-m', 'Hosted candidate');
  const reference = 'https://ci.example.invalid/runs/123';
  f.checks(current, {receipt: {reference}, snapshot: {reference, revision, command: undefined, exitCode: undefined}});
  assert.equal(f.quality('index').status, 0);
  f.checks(current, {receipt: {reference}, snapshot: {reference, revision: current.base, command: undefined, exitCode: undefined}});
  blocked(f.quality('index'), /revision|candidate/i);
});

test('Quality requires a baseline assertion failure and current test hashes outside the hooks', t => {
  const f = fixture(t, {quality: {testPaths: ['tests'], productionPaths: ['src']}});
  f.write('tests/new.js', 'expected value 2');
  f.write('src/main.js', 'export const value = 2;\n');
  f.checks(f.candidate());
  blocked(f.quality(), /failing.test|red/i);
  for (const invalid of [{outcome: 'passed', exitCode: 0}, {command: 'other command'}, {base: null}, {result: ''}]) {
    f.record.red = f.red('tests/new.js', invalid);
    f.save();
    blocked(f.quality(), /failing.test|red/i);
  }
  f.record.red = f.red();
  f.save();
  assert.equal(f.quality().status, 0);
  f.write('tests/new.js', 'expected value 3');
  f.checks(f.candidate());
  blocked(f.quality(), /missing or changed|stale|hash/i);
  f.record.red.test_sha256['tests/new.js'] = f.source('tests/new.js').sha256;
  f.save();
  blocked(f.quality(), /snapshot|stale|hash/i);
});

test('Quality rejects a classified production file as a RED test witness', t => {
  const f = fixture(t, {quality: {productionPaths: ['src']}});
  f.write('src/main.js', 'export const value = 2;\n');
  f.record.red = f.red('src/main.js');
  f.save();
  f.checks(f.candidate());
  blocked(f.quality(), /test hashes|test paths/i);
});

test('Quality requires exact-path correction evidence when a starting test is deleted', t => {
  const f = fixture(t, {existingTest: true, quality: {testPaths: ['tests']}});
  rmSync(join(f.cwd, 'tests/original.js'));
  const current = f.candidate();
  f.checks(current);
  blocked(f.quality(), /existing test|correction/i);
  const original = {plan: 'P1', requirement: 'REQ-1', conflict: 'The setup assumes the requirement removed in P1'};
  f.record.test_corrections = {'tests/original.js': original};
  f.save();
  blocked(f.quality(), /correction|source/i);
  f.write('correction.json', {...original, path: 'tests/original.js', candidate: current.digest,
    planSha256: f.record.plan.source.sha256, termsSha256: f.record.plan.approval.termsSha256});
  original.source = f.source('correction.json');
  f.save();
  assert.equal(f.quality().status, 0);
});

test('required hook rejects a passing RED snapshot and witnesses outside approved scope', t => {
  const f = fixture(t);
  const policyPath = '.overdrive/guardrail-policy.json';
  f.write(policyPath, {required: true, test_patterns: ['tests/*', 'other/*'], production_patterns: ['src/*']});
  f.run('activate', 'task.json');
  const statePath = '.overdrive/guardrail.json';
  const state = JSON.parse(readFileSync(join(f.cwd, statePath), 'utf8'));
  f.write('tests/new.js', 'expected value 2');
  state.red = f.red('tests/new.js', {outcome: 'passed', exitCode: 0});
  f.write(statePath, state);
  assert.match(f.checkEdit('src/main.js').reason ?? '', /failing.test|red/i);
  f.write('other/foreign.js', 'outside the approved inventory');
  state.red = f.red('other/foreign.js');
  f.write(statePath, state);
  assert.match(f.checkEdit('src/main.js').reason ?? '', /scope/i);
  state.red = f.red();
  f.write(statePath, state);
  assert.deepEqual(f.checkEdit('src/main.js'), {});
});
