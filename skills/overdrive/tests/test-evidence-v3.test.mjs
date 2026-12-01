import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { proof } from '../scripts/evidence.mjs';
import { verifyQualityEvidence, verifyRedResult } from '../scripts/quality-evidence.mjs';
import { roadmapTestTargets, testEvidenceTerms } from '../scripts/test-evidence-contract.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'overdrive-test-evidence-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  function save(path, content) {
    mkdirSync(dirname(join(root, path)), {recursive: true});
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
    return proof(root, path);
  }
  return {root, save};
}

test('structured RED accepts the planned assertion and rejects a test runner setup failure', t => {
  const {root, save} = fixture(t);
  const path = 'tests/pagination.test.mjs';
  const command = 'node --test ' + path;
  const id = 'PAGE-CAP';
  const expected = 100;
  const base = 'b'.repeat(40);
  const runnerEnv = {...process.env};
  delete runnerEnv.NODE_TEST_CONTEXT;
  const run = () => spawnSync(process.execPath, ['--test', path], {cwd: root, encoding: 'utf8', env: runnerEnv});
  const setupError = run();
  assert.notEqual(setupError.status, 0);
  assert.match(setupError.stdout + setupError.stderr, /Could not find/);

  const witness = save(path, `import assert from 'node:assert/strict';
import {test} from 'node:test';
test('${id}', () => assert.equal(150, ${expected}));
`);
  const baselineRun = run();
  assert.notEqual(baselineRun.status, 0);
  assert.match(baselineRun.stdout, /AssertionError|ERR_ASSERTION/);
  const test_sha256 = {[path]: witness.sha256};
  const blob = spawnSync('git', ['hash-object', '--', path], {cwd: root, encoding: 'utf8'});
  assert.equal(blob.status, 0, blob.stderr);
  const test_blobs = {[path]: blob.stdout.trim()};
  const red = {command, test_sha256, test_blobs, assertionId: id};
  const strict = {normalized: true, strict: true, contract: {command, assertions: {[id]: {path, expected}}}};
  const snapshot = {base, command, outcome: 'failed', test_sha256, test_blobs};
  const verify = result => verifyRedResult(root, {...red, source: save('red.json', {...snapshot, ...result})}, base, strict);
  const setupResult = {exitCode: setupError.status, result: setupError.stdout + setupError.stderr};
  assert.throws(() => verify(setupResult), /approved assertion/i);
  assert.throws(() => verify({...setupResult, failure: {kind: 'setup-error', id, path, expected, actual: 'missing'}}),
    /approved assertion/i);

  const result = {exitCode: baselineRun.status, result: baselineRun.stdout};
  const failure = {kind: 'assertion', id, path, expected, actual: 150};
  for (const mismatch of [{id: 'OTHER'}, {path: 'tests/other.test.mjs'}, {expected: 99}, {actual: expected}]) {
    assert.throws(() => verify({...result, failure: {...failure, ...mismatch}}), /approved assertion/i);
  }
  assert.doesNotThrow(() => verify({...result, failure}));
});

test('a successful command must meet the approved named test target with complete, distinct results', t => {
  const {root, save} = fixture(t);
  const id = 'pagination';
  const ids = ['PAGE-CAP', 'PAGE-DEFAULT', 'PAGE-LAST', 'PAGE-SIZE'];
  const command = 'node --test tests/pagination.test.mjs';
  const current = {digest: 'c'.repeat(64)};
  const record = {schemaVersion: 3, quality: {checks: [id], verifiers: {[id]: {command}},
    testTargets: {[id]: {cases: {ids, minimumPassed: 4}, scenarios: {ids: ['BROWSE'], minimumPassed: 1}}}}};
  const check = {id, reference: 'check.json', candidate: current.digest, outcome: 'passed'};
  const passed = ids.map(id => ({id, outcome: 'passed'}));
  const scenarios = [{id: 'BROWSE', outcome: 'passed'}];
  const verify = cases => {
    const testResults = cases === undefined ? undefined : {cases, scenarios};
    const count = cases?.filter(test => test.outcome === 'passed').length ?? 3;
    const source = save(check.reference, {...check, command, exitCode: 0,
      result: count + '/4 tests pass', testResults});
    return verifyQualityEvidence(root, record, current, [{...check, source}]);
  };
  assert.throws(() => verify(), /named test results/i);
  assert.throws(() => verify([...passed.slice(0, 3), {id: ids[3], outcome: 'skipped'}]), /3\/4.*4/i);
  assert.throws(() => verify([...passed.slice(0, 3), {id: ids[3], outcome: 'failed'}]), /3\/4.*4/i);
  assert.throws(() => verify(passed.slice(0, 3)), /missing.*PAGE-SIZE/i);
  assert.throws(() => verify([...passed.slice(0, 3), passed[0]]), /duplicate.*PAGE-CAP/i);
  assert.throws(() => verify([...passed.slice(0, 3), {...passed[3], id: 'OTHER'}]), /unapproved.*OTHER/i);
  assert.doesNotThrow(() => verify([...passed].reverse()));
});

test('test terms retain the named denominators and exact expected assertion value', () => {
  const quality = {checks: ['pagination'],
    testTargets: {pagination: {cases: {ids: ['PAGE-SIZE', 'PAGE-CAP'], minimumPassed: 2}}},
    red: {command: 'node --test', assertions: {'PAGE-CAP': {path: 'tests/page.test.mjs', expected: false}}}};
  const saved = testEvidenceTerms(quality);
  assert.deepEqual(saved.testTargets.pagination.cases, {ids: ['PAGE-CAP', 'PAGE-SIZE'], minimumPassed: 2});
  assert.equal(saved.red.assertions['PAGE-CAP'].expected, false);
  assert.deepEqual(roadmapTestTargets({scenarios: 'all', cases: 2}), {cases: 2, scenarios: 'all'});
  assert.throws(() => roadmapTestTargets({cases: '2'}), /invalid.*target/i);
  assert.throws(() => testEvidenceTerms({...quality, checks: ['other']}), /approved Quality check/i);
  assert.throws(() => testEvidenceTerms({...quality,
    testTargets: {pagination: {cases: {ids: ['PAGE-CAP', 'PAGE-CAP'], minimumPassed: 2}}}}), /distinct.*test IDs/i);
});
