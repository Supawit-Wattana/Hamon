import { execFileSync } from 'node:child_process';
import { linkSync, lstatSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  assertText, candidate, capture, checkApprovals, gitBase, proof,
  repoJson, termsDigest, verifyProof, worktree,
} from './evidence.mjs';

const policyPath = '.overdrive/guardrail-policy.json';
const statePath = '.overdrive/guardrail.json';

function optional(root, path, read) {
  try {
    lstatSync(join(root, path));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  return read(root, path);
}

function readPolicy(root, path) {
  const policy = repoJson(root, path);
  if (typeof policy?.required !== 'boolean') throw new Error('Invalid guardrail policy');
  for (const key of ['test_patterns', 'production_patterns']) {
    if (!Array.isArray(policy[key]) || !policy[key].length) throw new Error('Guardrail policy needs ' + key);
    for (const pattern of policy[key]) assertText(pattern, key + ' entry');
  }
  return policy;
}

export function checkedCandidate(root, record, view) {
  checkApprovals(root, record);
  return candidate(root, record.inventory, view);
}

function quality(root, record, receipts, view = 'worktree') {
  if (record.plan?.endpointKind === 'commit' && view === 'worktree') {
    throw new Error('The approved Git endpoint requires an index or commit Quality check');
  }
  const current = checkedCandidate(root, record, view);
  if (view === 'index' && current.digest !== checkedCandidate(root, record).digest) {
    throw new Error('Staged index differs from the worktree candidate');
  }
  const historicalRed = record.legacy?.red;
  if (historicalRed !== undefined) {
    if (!['proven', 'missing', 'reconstructed'].includes(historicalRed)) throw new Error('Invalid legacy evidence status');
    if (historicalRed !== 'proven') {
      if (record.quality.allowLegacyDisposition !== true) {
        throw new Error('The approved Quality rules require historical test-first evidence');
      }
      if (historicalRed === 'reconstructed') verifyProof(root, record.legacy.reconstruction);
      const decision = record.legacy.disposition;
      if (decision?.decision !== 'accept-gap' || decision.candidate !== current.digest ||
          decision.planSha256 !== record.plan.source.sha256) {
        throw new Error('Historical test-first evidence requires a current legacy disposition');
      }
      assertText(decision.by, 'legacy disposition reviewer');
      assertText(decision.reference, 'legacy disposition approval reference');
      verifyProof(root, decision.source);
    }
  }
  if (!Array.isArray(receipts)) throw new Error('Expected an array of Quality evidence');
  const checks = new Map();
  for (const receipt of receipts) {
    const id = assertText(receipt?.id, 'Quality check ID');
    if (checks.has(id)) throw new Error('Duplicate Quality evidence: ' + id);
    checks.set(id, receipt);
  }
  for (const id of record.quality.checks) {
    const check = checks.get(id);
    if (check?.candidate !== current.digest || check.outcome !== 'passed') {
      throw new Error('Missing, failed or stale Quality evidence: ' + id);
    }
    assertText(check.reference, 'evidence reference for ' + id);
    if (check.source !== undefined) verifyProof(root, check.source);
  }
  return {ready: true, candidate: current.digest, view, ...(current.commit ? {commit: current.commit} : {}),
    ...(historicalRed === undefined ? {} : {historicalRed})};
}

function guardrailState(root, path, record, action) {
  const policy = readPolicy(root, policyPath);
  if (!policy.required) throw new Error('Required guardrail policy is not enabled for this worktree');
  const approved = action === 'activate' ? checkApprovals(root, record) : null;
  if (approved) checkedCandidate(root, record);
  const destination = join(root, statePath);
  const scratch = join(root, '.overdrive', 'scratch');
  mkdirSync(scratch, {recursive: true});
  if (!lstatSync(scratch).isDirectory()) throw new Error('Overdrive scratch must be a worktree-local directory');
  const lock = join(scratch, 'guardrail-lock');
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Another guardrail state update is active');
    throw error;
  }
  try {
    const current = optional(root, statePath, repoJson);
    if (current) {
      if (current.task !== record.task || current.approval?.record !== path) {
        throw new Error('Another task owns the active guardrail state');
      }
      if (action === 'release') {
        unlinkSync(destination);
        return {released: record.task};
      }
      if (current.approval?.planSha256 !== approved.planSha256 || current.approval?.termsSha256 !== approved.termsSha256 ||
          current.baseline !== record.inventory.base) {
        throw new Error('Active guardrail state is stale. Release it before reactivation.');
      }
      return current;
    }
    if (action === 'release') return {released: null};
    const state = {
      task: approved.task, baseline: record.inventory.base, roadmap: approved.roadmap, plan: approved.plan,
      test_patterns: policy.test_patterns, production_patterns: policy.production_patterns,
      test_corrections: {},
      approval: {...approved, record: path},
    };
    const temporary = mkdtempSync(join(lock, 'state-'));
    const staged = join(temporary, 'guardrail.json');
    writeFileSync(staged, JSON.stringify(state, null, 2) + '\n', {mode: 0o600});
    linkSync(staged, destination);
    return state;
  } finally {
    rmSync(lock, {recursive: true});
  }
}

function status(floorplan, trust) {
  let root;
  let base;
  try {
    root = worktree();
    base = gitBase(root);
  } catch {
    root = process.cwd();
    base = undefined;
  }
  const policy = optional(root, policyPath, readPolicy);
  const state = optional(root, statePath, repoJson);
  let python = null;
  if (policy?.required || state) {
    try { execFileSync('python3', ['--version'], {stdio: 'ignore'}); python = true; }
    catch { python = false; }
  }
  const availability = ['ready', 'missing', 'unknown'].includes(floorplan) ? floorplan : 'unknown';
  const observed = ['trusted', 'untrusted', 'unavailable', 'unknown'].includes(trust) ? trust : 'unknown';
  const blockers = [];
  if (base === undefined) blockers.push('Git worktree is required for delivery');
  if (availability !== 'ready') blockers.push('Verify Floorplan availability for implementation');
  if (policy?.required && observed !== 'trusted') blockers.push('Verify required hook trust and registration on the executing harness');
  if (python === false) blockers.push('Python 3 is required for the guardrail');
  const registration = optional(root, '.codex/hooks.json', repoJson);
  const codexRegistered = registration?.hooks?.PreToolUse?.some(group =>
    group?.hooks?.some(handler => typeof handler?.command === 'string' &&
      handler.command.includes('/overdrive/hooks/guardrail.py'))) ?? false;
  return {
    root, git: base === undefined ? 'missing-worktree' : base === null ? 'first-commit' : 'ready', base: base ?? null,
    floorplan: availability, blockers,
    guardrail: {required: policy?.required ?? false, task: state?.task ?? null,
      state: state?.approval ? 'active' : policy?.required ? 'required-idle' : state ? 'idle' : 'absent',
      trust: observed, codexRegistered, python,
      testPatterns: policy?.test_patterns ?? state?.test_patterns ?? [],
      productionPatterns: policy?.production_patterns ?? state?.production_patterns ?? []},
  };
}

function main([command, ...args]) {
  if (command === 'status' && args.length <= 2) return status(...args);
  if (command === 'proof' && [1, 3].includes(args.length)) return proof(process.cwd(), ...args);
  const root = worktree();
  if (command === 'capture' && [1, 2].includes(args.length)) {
    return capture(root, repoJson(root, args[0]), args[1]);
  }
  if (command === 'verify-proof' && args.length === 1) {
    verifyProof(root, JSON.parse(args[0]));
    return {verified: true};
  }
  const [path, evidence, view] = args;
  if (!path) throw new Error('Supply the task evidence record path');
  const record = repoJson(root, path);
  if (command === 'terms' && args.length === 1) return {sha256: termsDigest(record)};
  if (command === 'approval' && args.length === 1) {
    const approved = checkApprovals(root, record);
    if (approved.base !== gitBase(root)) throw new Error('Stale approval for the Git base');
    return approved;
  }
  if (command === 'candidate' && args.length <= 2) return checkedCandidate(root, record, evidence);
  if (command === 'quality' && [2, 3].includes(args.length)) return quality(root, record, repoJson(root, evidence), view);
  if (['activate', 'release'].includes(command) && args.length === 1) return guardrailState(root, path, record, command);
  throw new Error('Usage: workflow.mjs proof|verify-proof|capture|terms|approval|candidate|quality|status|activate|release');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
