import {canonicalWorkspacePath} from './workspace-paths.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertText, candidate, capture, git, GIT_INVENTORY_FORMAT, inScope, qualityMetricComparators,
  repoPath, sha256, verifyProof } from './evidence.mjs';
import { assertionValue } from './test-evidence-contract.mjs';
import {legacyTestAddition} from './test-additions.mjs';

const gitObject = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const digestPattern = /^[0-9a-f]{64}$/;
const guardrail = fileURLToPath(new URL('../hooks/guardrail.py', import.meta.url));

function snapshot(root, source, label) {
  if (!source) throw new Error('Missing source proof for ' + label);
  const bytes = verifyProof(root, source);
  try {
    const data = JSON.parse(bytes.toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new Error('Expected a JSON snapshot for ' + label);
}

function verifyHostedRevision(root, record, current, revision, label) {
  if (typeof revision !== 'string' || !gitObject.test(revision)) throw new Error('Missing tested Git revision for ' + label);
  const mismatch = () => new Error('Hosted Git revision differs from the candidate for ' + label);
  if (current.commit) {
    if (revision !== current.commit) throw mismatch();
    return;
  }

  // A saved run can target a detached commit before the current worktree makes its handoff commit.
  let inspected;
  try {
    inspected = candidate(root, record.inventory, 'commit', {revision, adoptPreexisting: record.plan.adoptPreexisting});
  } catch (error) {
    throw new Error('Cannot verify hosted Git revision for ' + label, {cause: error});
  }
  if (inspected.digest !== current.digest) throw mismatch();
}

export function verifyNamedTests(results, targets, label) {
  for (const [kind, {ids, minimumPassed}] of Object.entries(targets)) {
    const approved = new Set(ids);
    const outcomes = results?.[kind];
    if (!Array.isArray(outcomes)) throw new Error('Missing named test results for ' + label + ' ' + kind);
    const observed = new Set();
    let passed = 0;
    for (const entry of outcomes) {
      const {id, outcome} = entry ?? {};
      if (!approved.has(id)) throw new Error('Unapproved test ID in ' + label + ' ' + kind + ': ' + id);
      if (observed.has(id)) throw new Error('Duplicate test ID in ' + label + ' ' + kind + ': ' + id);
      if (!['passed', 'failed', 'skipped'].includes(outcome)) throw new Error('Invalid test outcome for ' + id);
      observed.add(id);
      if (outcome === 'passed') passed += 1;
    }
    const missing = ids.filter(id => !observed.has(id));
    if (missing.length) throw new Error('Missing test results in ' + label + ' ' + kind + ': ' + missing.join(', '));
    if (passed < minimumPassed) {
      throw new Error(label + ' ' + kind + ' passed ' + passed + '/' + ids.length + '; requires ' + minimumPassed);
    }
  }
}

export function verifyMetric(observation, approved, label) {
  const {value, unit} = observation ?? {};
  if (!Number.isFinite(value)) throw new Error(label + ' requires a finite numeric metric value');
  if (unit !== approved.unit) throw new Error(label + ' metric unit must be ' + approved.unit);
  const {operator, target} = approved;
  if (!qualityMetricComparators[operator](value, target)) {
    throw new Error(`${label} metric ${value} ${unit} does not satisfy ${operator} ${target} ${unit}`);
  }
}

export function verifyQualityEvidence(root, record, current, receipts, requiredChecks = record.quality.checks, metrics) {
  if (!Array.isArray(receipts)) throw new Error('Expected an array of Quality evidence');
  const checks = new Map();
  for (const receipt of receipts) {
    const id = assertText(receipt?.id, 'Quality check ID');
    if (checks.has(id)) throw new Error('Duplicate Quality evidence: ' + id);
    checks.set(id, receipt);
  }
  for (const id of requiredChecks) {
    const check = checks.get(id);
    if (check?.candidate !== current.digest || check.outcome !== 'passed') {
      throw new Error('Missing, failed or stale Quality evidence: ' + id);
    }
    const label = 'Quality check ' + id;
    assertText(check.reference, 'evidence reference for ' + id);
    const data = snapshot(root, check.source, label);
    if (['id', 'outcome', 'candidate', 'reference'].some(key => data[key] !== check[key]) ||
        (data.base !== undefined && data.base !== current.base)) {
      throw new Error('Evidence snapshot does not match ' + label);
    }
    assertText(data.result, 'observed result for ' + label);
    const metric = metrics?.get(id);
    if (metric) verifyMetric(data.metric, metric, label);
    const expected = record.quality.verifiers?.[id];
    const field = data.reviewer !== undefined ? 'reviewer' : data.revision !== undefined ? 'job' : 'command';
    if (expected && (!Object.hasOwn(expected, field) || data[field] !== expected[field])) {
      throw new Error('Evidence does not match the approved verifier for ' + label);
    }
    if (data.reviewer !== undefined) {
      assertText(data.reviewer, 'reviewer for ' + label);
      if (['command', 'exitCode', 'revision'].some(key => data[key] !== undefined)) {
        throw new Error('Expected a manual review snapshot for ' + label);
      }
    } else if (data.revision !== undefined) {
      let reference;
      try { reference = new URL(data.reference); } catch { /* Report the check below. */ }
      if (reference?.protocol !== 'https:' || data.command !== undefined || data.exitCode !== undefined) {
        throw new Error('Hosted evidence needs a CI run reference for ' + label);
      }
      verifyHostedRevision(root, record, current, data.revision, label);
    } else {
      assertText(data.command, 'verifier command for ' + label);
      if (data.exitCode !== 0) throw new Error('Expected a successful verifier exit code for ' + label);
    }
    const testTargets = record.quality.testTargets;
    if (record.schemaVersion >= 3 && testTargets && Object.hasOwn(testTargets, id)) {
      verifyNamedTests(data.testResults, testTargets[id], label);
    }
  }
}

export function verifyRedResult(root, red, base, options = {}) {
  const {normalized, strict, contract} = typeof options === 'boolean' ? {normalized: options} : options;
  const label = 'failing-test evidence';
  assertText(red?.command, 'verifier command for ' + label);
  const data = snapshot(root, red.source, label);
  if (data.command !== red.command || data.base !== base || data.outcome !== 'failed' ||
      !Number.isInteger(data.exitCode) || data.exitCode <= 0) {
    throw new Error('Expected a failed command on the approved baseline in ' + label);
  }
  assertText(data.result, 'observed assertion failure for ' + label);
  const hashes = red.test_sha256;
  const saved = data.test_sha256;
  if (!hashes || typeof hashes !== 'object' || Array.isArray(hashes) || !saved ||
      typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Failing-test evidence needs test SHA-256 snapshots');
  }
  const tests = Object.entries(hashes);
  if (!tests.length || Object.keys(saved).length !== tests.length || tests.some(([path, digest]) =>
    typeof digest !== 'string' || !digestPattern.test(digest) || saved[path] !== digest)) {
    throw new Error('Failing-test evidence does not match the saved test SHA-256 snapshots');
  }
  for (const [path] of tests) repoPath(path);
  if (strict) {
    const {assertionId} = red;
    const failure = data.failure;
    const known = contract?.assertions && Object.hasOwn(contract.assertions, assertionId);
    const assertion = known ? contract.assertions[assertionId] : undefined;
    if (!assertion || typeof assertionId !== 'string' || red.command !== contract.command ||
        failure?.kind !== 'assertion' || failure.id !== assertionId || canonicalWorkspacePath(failure.path) !== assertion.path ||
        !Object.hasOwn(hashes, assertion.path) || !assertionValue(failure.actual) ||
        failure.expected !== assertion.expected || failure.actual === assertion.expected) {
      throw new Error('Expected a failed approved assertion in ' + label);
    }
  }
  if (normalized) {
    const blobs = red.test_blobs;
    const savedBlobs = data.test_blobs;
    if (!blobs || typeof blobs !== 'object' || Array.isArray(blobs) ||
        !savedBlobs || typeof savedBlobs !== 'object' || Array.isArray(savedBlobs) ||
        Object.keys(blobs).length !== tests.length ||
        Object.keys(savedBlobs).length !== tests.length || tests.some(([path]) =>
          typeof blobs[path] !== 'string' || !gitObject.test(blobs[path]) || savedBlobs[path] !== blobs[path])) {
      throw new Error('Failing-test evidence needs matching Git blob IDs for all test witnesses');
    }
  }
}

function policyPaths(root, policy, paths, preexisting) {
  if ((!policy && !preexisting.length) || !paths.length) return {tests: new Set(), production: new Set()};
  const result = JSON.parse(execFileSync('python3', [guardrail, '--classify'], {
    cwd: root, input: JSON.stringify({policy: policy ?? {test_patterns: [], production_patterns: []}, paths, preexisting}),
    encoding: 'utf8', timeout: 4000,
    stdio: ['pipe', 'pipe', 'pipe'],
  }));
  if (result.reason) throw new Error(result.reason);
  return {tests: new Set(result.tests), production: new Set(result.production)};
}

function verifyCorrection(root, record, current, path, correction) {
  const label = 'correction for existing test ' + path;
  if (correction?.plan !== record.plan.id) throw new Error('Missing current ' + label);
  for (const key of ['requirement', 'conflict']) assertText(correction[key], key + ' in ' + label);
  const data = snapshot(root, correction.source, label);
  if (canonicalWorkspacePath(data.path) !== path || data.candidate !== current.digest || data.planSha256 !== record.plan.source.sha256 ||
      data.termsSha256 !== record.plan.approval.termsSha256 ||
      ['plan', 'requirement', 'conflict'].some(key => data[key] !== correction[key])) {
    throw new Error('Evidence snapshot does not match ' + label);
  }
}

function testAtIndex(root, path) {
  const entries = git(root, '--literal-pathspecs', 'ls-files', '--stage', '-z', '--', path).toString().split('\0');
  const entry = entries.find(line => line.slice(line.indexOf('\t') + 1) === path);
  const [mode, object, stage] = entry?.split('\t', 1)[0].split(' ') ?? [];
  if (stage === '0' && ['100644', '100755'].includes(mode)) {
    return {mode, blob: object, sha256: sha256(git(root, 'cat-file', 'blob', object))};
  }
}

export function verifyTestIntegrity(root, record, current, policy = null, evidence = {}) {
  const format = record.inventory.format;
  const normalized = format === GIT_INVENTORY_FORMAT;
  const red = record.red ?? evidence?.red;
  const corrections = record.test_corrections ?? evidence?.test_corrections;
  const knownTests = record.quality.testPaths ?? [];
  const knownProduction = record.quality.productionPaths ?? [];
  const preexisting = (evidence?.preexisting_tests ?? []).map(repoPath);
  const testsClassified = policy || preexisting.length || record.quality.testPaths !== undefined;
  const changed = new Map(current.files.map(file => [canonicalWorkspacePath(file.path), file]));
  const before = new Map(record.inventory.files.map(file => [canonicalWorkspacePath(file.path), file]));
  const witnesses = Object.entries(red?.test_sha256 ?? {});
  const paths = [...new Set([...changed.keys(), ...witnesses.map(([path]) => path)])].map(repoPath);
  const classified = policyPaths(root, policy, paths, preexisting);
  const isTest = path => classified.tests.has(path) || inScope(path, knownTests);
  const isProduction = path => !isTest(path) && (classified.production.has(path) || inScope(path, knownProduction));
  if (record.schemaVersion >= 2) {
    const nonCode = record.quality.nonCodePaths ?? [];
    const unclassified = current.files.filter(({path}) => !isTest(path) && !isProduction(path) && !inScope(path, nonCode));
    if (unclassified.length) throw new Error('Unclassified candidate paths: ' + unclassified.map(file => file.path).join(', '));
  }
  const changedTests = current.files.filter(file => isTest(file.path));
  const addedTests = changedTests.filter(file => file.status === 'added');
  const baselineTests = current.base && addedTests.length ?
    new Set(capture(root, addedTests.map(file => file.path), current.base, format).files.map(file => file.path)) : new Set();
  for (const {path, status, sha256: hash, mode, blob} of changedTests) {
    const starting = before.get(path);
    if ((normalized ? starting?.blob === blob : starting?.sha256 === hash) && starting?.mode === mode) continue;
    if (legacyTestAddition(root, record, current, path)) continue;
    if (status !== 'added' || starting || baselineTests.has(path)) {
      verifyCorrection(root, record, current, path, corrections?.[path]);
    }
  }

  // The caller has already validated any approved disposition for gaps in legacy evidence.
  if (['missing', 'reconstructed'].includes(record.legacy?.red)) return;
  const hasProduction = current.files.some(({path}) => isProduction(path));
  if (!hasProduction && !red && record.legacy?.red !== 'proven') return;
  if (red?.plan !== record.plan.id || red.planSha256 !== record.plan.source.sha256 ||
      red.termsSha256 !== record.plan.approval.termsSha256) {
    throw new Error('Missing or stale failing-test evidence for the approved plan');
  }
  assertText(red.evidence, 'failing-test evidence reference');
  verifyRedResult(root, red, current.base, {normalized, strict: record.schemaVersion >= 3, contract: record.quality.red});
  const unchanged = witnesses.map(([path]) => path).filter(path => !changed.has(path));
  const committed = current.commit && unchanged.length ?
    new Map(capture(root, unchanged, current.commit, format).files.map(file => [canonicalWorkspacePath(file.path), file])) : new Map();
  const rawWitnesses = normalized && !current.commit ? new Map(capture(root,
    witnesses.map(([path]) => path), undefined, format).files.map(file => [canonicalWorkspacePath(file.path), file])) : null;
  for (const [path, digest] of witnesses) {
    if (!inScope(path, record.inventory.scope) || isProduction(path) || (testsClassified && !isTest(path))) {
      throw new Error('Failing-test evidence needs valid test hashes within the approved scope: ' + path);
    }
    let file = changed.get(path);
    if (!file) {
      if (current.commit) file = committed.get(path);
      else if (current.view === 'index') file = testAtIndex(root, path);
      else file = rawWitnesses?.get(path) ?? before.get(path);
    }
    const identityMatches = normalized ? file?.blob === red.test_blobs[path] &&
      (!rawWitnesses || rawWitnesses.get(path)?.sha256 === digest) : file?.sha256 === digest;
    if (!identityMatches || !['100644', '100755'].includes(file?.mode)) {
      throw new Error('Refresh failing-test evidence because ' + path + ' is missing or changed');
    }
  }
}
