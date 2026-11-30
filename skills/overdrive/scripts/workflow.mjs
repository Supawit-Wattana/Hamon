import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertText, candidate, capture, checkApprovals, gitBase, GIT_INVENTORY_FORMAT, proof,
  repoJson, termsDigest, verifyProof, worktree,
} from './evidence.mjs';
import { verifyQualityEvidence, verifyRedResult, verifyTestIntegrity } from './quality-evidence.mjs';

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

function validatePolicy(policy) {
  if (typeof policy?.required !== 'boolean') throw new Error('Invalid guardrail policy');
  for (const key of ['test_patterns', 'production_patterns']) {
    if (!Array.isArray(policy[key]) || !policy[key].length) throw new Error('Guardrail policy needs ' + key);
    for (const pattern of policy[key]) assertText(pattern, key + ' entry');
  }
  return policy;
}

const readPolicy = (root, path) => validatePolicy(repoJson(root, path));

function checkedApproval(root, record, lineage = new Set()) {
  const approved = checkApprovals(root, record);
  const key = JSON.stringify([approved.roadmapSha256, approved.task]);
  if (lineage.has(key)) throw new Error('Circular prerequisite handoff for ' + approved.task);
  const next = new Set(lineage).add(key);
  const references = record.prerequisites ?? {};
  for (const id of approved.dependencies) {
    if (!Object.hasOwn(references, id)) throw new Error('Missing prerequisite handoff for ' + id);
    const receipt = JSON.parse(verifyProof(root, references[id]));
    const handoff = checkHandoff(root, receipt, next, id);
    const sameRoadmap = handoff.roadmapSha256 === approved.roadmapSha256 &&
      handoff.roadmapArtifactSha256 === record.roadmap.artifact.sha256;
    if (!sameRoadmap && !record.plan.carryForwardPrerequisites?.includes(id)) {
      throw new Error('Prerequisite ' + id + ' belongs to an earlier roadmap and needs approved carry-forward');
    }
  }
  return approved;
}

export function checkedCandidate(root, record, view, revision, lineage) {
  checkedApproval(root, record, lineage);
  return candidate(root, record.inventory, view, {revision, adoptPreexisting: record.plan.adoptPreexisting});
}

export function quality(root, record, receipts, view = 'worktree', revision, lineage) {
  if ((record.plan?.endpointKind ?? 'worktree') !== 'worktree' && view === 'worktree') {
    throw new Error('The approved Git endpoint requires an index or commit Quality check');
  }
  const current = checkedCandidate(root, record, view, revision, lineage);
  if (view === 'index' && current.digest !== candidate(root, record.inventory, 'worktree',
    {adoptPreexisting: record.plan.adoptPreexisting}).digest) {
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
      const saved = JSON.parse(verifyProof(root, decision.source));
      if (saved?.termsSha256 !== record.plan.approval.termsSha256 ||
          ['decision', 'by', 'reference', 'candidate', 'planSha256'].some(field => saved[field] !== decision[field])) {
        throw new Error('Legacy disposition evidence must match the approved terms and candidate');
      }
    }
  }
  const state = revision === undefined ? optional(root, statePath, repoJson) : null;
  const active = state?.task === record.task && state.baseline === record.inventory.base &&
    state.approval?.planSha256 === record.plan.source.sha256 &&
    state.approval?.termsSha256 === record.plan.approval.termsSha256 ? state : null;
  const approvedPolicy = record.quality.policy === undefined ? null :
    validatePolicy(JSON.parse(verifyProof(root, record.quality.policy)));
  const livePolicy = revision === undefined || !approvedPolicy ? optional(root, policyPath, readPolicy) : null;
  const policy = livePolicy ?? approvedPolicy ?? active;
  verifyQualityEvidence(root, record, current, receipts);
  verifyTestIntegrity(root, record, {...current, view}, policy, active);
  return {ready: true, candidate: current.digest, view, ...(current.commit ? {commit: current.commit} : {}),
    ...(historicalRed === undefined ? {} : {historicalRed})};
}

export function checkHandoff(root, receipt, lineage, expectedTask) {
  const record = repoJson(root, receipt?.workflow);
  if (expectedTask !== undefined && record.task !== expectedTask) {
    throw new Error('Prerequisite handoff does not verify task ' + expectedTask);
  }
  const kind = record.plan?.endpointKind ?? 'worktree';
  const view = kind === 'worktree' ? 'worktree' : 'commit';
  if (view === 'commit') assertText(receipt.commit, 'recorded handoff commit');
  else if (receipt.commit !== undefined) throw new Error('A worktree handoff does not use a commit');
  const result = quality(root, record, repoJson(root, receipt.checks), view, receipt.commit, lineage);
  if (receipt.candidate !== result.candidate) throw new Error('Handoff evidence does not match the verified candidate');

  let endpoint;
  if (kind !== 'worktree' && kind !== 'commit') {
    endpoint = JSON.parse(verifyProof(root, receipt.endpoint));
    if (endpoint?.kind !== kind || endpoint.target !== record.plan.endpoint ||
        endpoint.commit !== result.commit || endpoint.candidate !== result.candidate) {
      throw new Error('Hosted handoff evidence does not match the approved endpoint and candidate');
    }
    const reference = new URL(assertText(endpoint.reference, 'hosted handoff reference'));
    const target = new URL(record.plan.endpoint);
    const repository = target.pathname.replace(/\/$/, '');
    const location = reference.pathname.replace(/\/$/, '');
    if (reference.origin !== target.origin || reference.username || reference.password ||
        !(location.startsWith(repository + '/') || (kind === 'push' && location === repository))) {
      throw new Error('Hosted handoff reference must identify a result in the approved repository');
    }
    if (kind === 'merge' && (endpoint.state !== 'merged' ||
        !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(endpoint.mergeCommit ?? ''))) {
      throw new Error('The agreed pull request merge is still unverified');
    }
    if (kind === 'pull-request' && !['open', 'merged'].includes(endpoint.state)) {
      throw new Error('The agreed pull request is still unverified');
    }
    if (kind === 'push' && endpoint.state !== 'published') throw new Error('The agreed push is still unverified');
  } else if (receipt.endpoint !== undefined) {
    throw new Error('Declare a hosted endpoint kind in the approved plan to verify hosted evidence');
  }
  return {task: record.task, kind, target: record.plan.endpoint, completed: true, ...result,
    roadmapSha256: record.roadmap.source.sha256, roadmapArtifactSha256: record.roadmap.artifact.sha256,
    ...(endpoint ? {reference: endpoint.reference, state: endpoint.state} : {})};
}

function guardrailState(root, path, record, action) {
  const policy = readPolicy(root, policyPath);
  if (!policy.required) throw new Error('Required guardrail policy is not enabled for this worktree');
  const approved = action === 'activate' ? checkedApproval(root, record) : null;
  if (approved) candidate(root, record.inventory, 'worktree', {adoptPreexisting: record.plan.adoptPreexisting});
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
    return capture(root, repoJson(root, args[0]), args[1], GIT_INVENTORY_FORMAT);
  }
  if (command === 'verify-proof' && args.length === 1) {
    verifyProof(root, JSON.parse(args[0]));
    return {verified: true};
  }
  if (command === 'verify-red' && args.length === 1) {
    const {red, base, schemaVersion} = JSON.parse(args[0]);
    verifyRedResult(root, red, base, schemaVersion === 2);
    return {verified: true};
  }
  if (command === 'handoff' && args.length === 1) return checkHandoff(root, repoJson(root, args[0]));
  const [path, evidence, view, revision] = args;
  if (!path) throw new Error('Supply the task evidence record path');
  const record = repoJson(root, path);
  if (command === 'terms' && args.length === 1) {
    const digest = termsDigest(record);
    if (record.schemaVersion !== 2 && record.plan.approval?.termsSha256 !== digest) {
      throw new Error('New or revised plan terms require workflow schemaVersion 2');
    }
    return {sha256: digest};
  }
  if (command === 'approval' && args.length === 1) {
    const approved = checkedApproval(root, record);
    if (approved.base !== gitBase(root)) throw new Error('Stale approval for the Git base');
    return approved;
  }
  if (command === 'candidate' && [1, 2, 3].includes(args.length)) return checkedCandidate(root, record, evidence, view);
  if (command === 'quality' && [2, 3, 4].includes(args.length)) return quality(root, record, repoJson(root, evidence), view, revision);
  if (['activate', 'release'].includes(command) && args.length === 1) return guardrailState(root, path, record, command);
  throw new Error('Usage: workflow.mjs proof|verify-proof|capture|terms|approval|candidate|quality|handoff|status|activate|release');
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
