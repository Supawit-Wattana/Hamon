import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertText, candidate, capture, checkApprovals, gitBase, GIT_INVENTORY_FORMAT, proof,
  repoJson, reviewedTermsDigest, roadmapTaskBlocker, verifyProof, worktree,
} from './evidence.mjs';
import { verifyArchitecture, verifyFindings, verifyQualityDecision } from './delivery-evidence.mjs';
import { verifyQualityEvidence, verifyRedResult, verifyTestIntegrity } from './quality-evidence.mjs';
import { pendingRecurrence } from './recurrence.mjs';
import { governingRoadmap, readAcceptedRoadmaps, readWorkflowRecords, sameRoadmap, saveRoadmapAcceptance,
  verifyRoadmapAcceptance } from './roadmap-state.mjs';
import { currentTaskCheckpoint, isUnfinished, taskCheckpoint, taskCheckpoints } from './task-checkpoint.mjs';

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

function checkedApproval(root, record, {lineage = new Set(), workflow} = {}) {
  const approved = checkApprovals(root, record, {live: workflow !== undefined});
  if (workflow !== undefined) {
    const checkpoint = currentTaskCheckpoint(root, approved.task);
    if (checkpoint?.roadmap) {
      const {roadmap} = verifyRoadmapAcceptance(root, checkpoint.roadmap);
      if (!sameRoadmap(roadmap, record.roadmap)) {
        throw new Error('The current checkpoint requires an approved plan for roadmap ' + roadmap.id);
      }
    }
    if (checkpoint?.workflow && workflow !== checkpoint.workflow) {
      throw new Error('Use the workflow receipt in the current checkpoint: ' + checkpoint.workflow);
    }
    if (['groom', 'plan'].includes(checkpoint?.stage) && ['blocked', 'paused'].includes(checkpoint.status)) {
      throw new Error('Delivery is paused at ' + checkpoint.stage + (checkpoint.blocker ? ': ' + checkpoint.blocker : ''));
    }
  }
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

export function checkedCandidate(root, record, view, revision, approvalOptions) {
  checkedApproval(root, record, approvalOptions);
  return candidate(root, record.inventory, view, {revision, adoptPreexisting: record.plan.adoptPreexisting});
}

export function quality(root, record, receipts, view = 'worktree', revision, options = {}) {
  const {workflow, qualityDecision, findings, lineage, handoff} = options;
  if ((record.plan?.endpointKind ?? 'worktree') !== 'worktree' && view === 'worktree') {
    throw new Error('The approved Git endpoint requires an index or commit Quality check');
  }
  const approved = checkedApproval(root, record, {lineage, workflow: handoff ? undefined : workflow});
  const current = candidate(root, record.inventory, view, {revision, adoptPreexisting: record.plan.adoptPreexisting});
  if (view === 'index' && current.digest !== candidate(root, record.inventory, 'worktree',
    {adoptPreexisting: record.plan.adoptPreexisting}).digest) {
    throw new Error('Staged index differs from the worktree candidate');
  }
  const result = verifyCandidateQuality(root, record, current, receipts, {view, revision, metrics: approved.metrics});
  if (record.schemaVersion === 3) {
    verifyArchitecture(root, record, workflow, 'implementation');
    verifyArchitecture(root, record, workflow, 'candidate', current);
  }
  const context = {record, workflow, candidate: current.digest};
  const checkpoint = workflow ? currentTaskCheckpoint(root, record.task) : undefined;
  const latest = checkpoint ? checkpointDecision(root, context, checkpoint) : undefined;
  const saved = qualityDecision ? verifyQualityDecision(root, qualityDecision, context) : undefined;
  if ([latest, saved].some(decision => decision?.outcome === 'changes-requested')) {
    throw new Error('Quality changes requested for the current candidate');
  }
  let findingProof = findings;
  const matchingCheckpoint = checkpoint?.workflow && checkpoint.workflow === workflow &&
    (!handoff || checkpoint.candidate === current.digest || (view === 'worktree' && checkpoint.candidate === undefined));
  if (matchingCheckpoint) {
    if (checkpoint.findings) {
      if (handoff && (findings?.path !== checkpoint.findings.path || findings.sha256 !== checkpoint.findings.sha256)) {
        throw new Error('Missing or stale candidate findings proof in the handoff');
      }
      findingProof = checkpoint.findings;
    } else if (checkpoint.stage === 'quality' && ['blocked', 'paused'].includes(checkpoint.status)) {
      throw new Error('Blocking Quality checkpoint: ' + (checkpoint.blocker || 'resolve the blocker and update the checkpoint'));
    }
  }
  if (findingProof) verifyFindings(root, findingProof, context);
  if (record.schemaVersion === 3 && record.quality.decisionBy && !(handoff ? saved : latest || saved)) {
    throw new Error('Missing approved Quality decision for the current candidate');
  }
  return result;
}

function checkpointDecision(root, context, checkpoint = currentTaskCheckpoint(root, context.record.task)) {
  if (checkpoint?.workflow === context.workflow && checkpoint?.candidate === context.candidate &&
      checkpoint?.qualityDecision) {
    return verifyQualityDecision(root, checkpoint.qualityDecision, context);
  }
}

function implementationExit(root, record, workflow, evidencePath) {
  const approved = checkedApproval(root, record, {workflow});
  if (record.schemaVersion === 3) verifyArchitecture(root, record, workflow, 'implementation');
  const current = candidate(root, record.inventory, 'worktree', {adoptPreexisting: record.plan.adoptPreexisting});
  const checks = approved.implementationChecks ?? [];
  const receipts = checks.length && evidencePath ? repoJson(root, evidencePath) : [];
  return {...verifyCandidateQuality(root, record, current, receipts,
    {view: 'worktree', checks, metrics: approved.metrics}), checks};
}

function verifyCandidateQuality(root, record, current, receipts, {view, revision, checks, metrics}) {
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
  verifyQualityEvidence(root, record, current, receipts, checks, metrics);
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
  const result = quality(root, record, repoJson(root, receipt.checks), view, receipt.commit, {
    workflow: receipt.workflow, qualityDecision: receipt.qualityDecision, findings: receipt.findings, lineage, handoff: true,
  });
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
  const approved = action === 'activate' ? checkedApproval(root, record, {workflow: path}) : null;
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

function workspaceGit() {
  try {
    const root = worktree();
    return {root, base: gitBase(root)};
  } catch {
    return {root: process.cwd(), base: undefined};
  }
}

function status(trust, legacyTrust) {
  const {root, base} = workspaceGit();
  const policy = optional(root, policyPath, readPolicy);
  const state = optional(root, statePath, repoJson);
  let python = null;
  if (policy?.required || state) {
    try { execFileSync('python3', ['--version'], {stdio: 'ignore'}); python = true; }
    catch { python = false; }
  }
  // Older callers supplied external map readiness before hook trust.
  trust = legacyTrust ?? trust;
  const hasMapBuilder = existsSync(new URL('../subskills/overdrive-review/scripts/build-architecture.mjs', import.meta.url));
  const observed = ['trusted', 'untrusted', 'unavailable', 'unknown'].includes(trust) ? trust : 'unknown';
  const blockers = [];
  if (base === undefined) blockers.push('Git worktree is required for delivery');
  if (!hasMapBuilder) blockers.push('Restore the bundled implementation map builder');
  if (policy?.required && observed !== 'trusted') blockers.push('Verify required hook trust and registration on the executing harness');
  if (python === false) blockers.push('Python 3 is required for the guardrail');
  const registration = optional(root, '.codex/hooks.json', repoJson);
  const codexRegistered = registration?.hooks?.PreToolUse?.some(group =>
    group?.hooks?.some(handler => typeof handler?.command === 'string' &&
      handler.command.includes('/overdrive/hooks/guardrail.py'))) ?? false;
  return {
    root, git: base === undefined ? 'missing-worktree' : base === null ? 'first-commit' : 'ready', base: base ?? null,
    implementationMap: hasMapBuilder ? 'ready' : 'missing', blockers,
    guardrail: {required: policy?.required ?? false, task: state?.task ?? null,
      state: state?.approval ? 'active' : policy?.required ? 'required-idle' : state ? 'idle' : 'absent',
      trust: observed, codexRegistered, python,
      testPatterns: policy?.test_patterns ?? state?.test_patterns ?? [],
      productionPatterns: policy?.production_patterns ?? state?.production_patterns ?? []},
  };
}

const excerpt = value => value?.length > 240 ? value.slice(0, 237) + '...' : value;

async function readyTasks(root, checkpoints, task, checkpoint, activeWorkflow, warnings) {
  const records = await readWorkflowRecords(root, warnings);
  const accepted = await readAcceptedRoadmaps(root, records, warnings);
  const governing = governingRoadmap(root, accepted, records, {
    task, acceptance: checkpoint?.roadmap, workflow: checkpoint?.workflow ?? activeWorkflow,
  }, warnings);
  if (!governing) return [];
  const completed = new Set();
  for (const receipt of records.values()) {
    const approved = records.get(receipt?.workflow);
    if (!receipt?.candidate || !receipt.checks || !approved?.task || completed.has(approved.task) ||
        !sameRoadmap(approved.roadmap, governing.roadmap)) continue;
    try { completed.add(checkHandoff(root, receipt).task); }
    catch { /* Only verified handoffs satisfy prerequisites. */ }
  }
  return governing.nodes.filter(task => task.status === 'ready' && !checkpoints.has(task.id) &&
    !completed.has(task.id) && !roadmapTaskBlocker(governing.model, task) &&
    task.dependencies.every(id => completed.has(id))).map(task => task.id);
}

async function checkpointSummary(id) {
  const {root, base} = workspaceGit();
  const warnings = [];
  const summary = {root, gitBase: base, ...await pendingRecurrence(root, warnings)};
  let saved;
  if (id !== undefined) {
    saved = await taskCheckpoint(root, id, warnings);
  } else {
    const checkpoints = await taskCheckpoints(root, warnings);
    const unfinished = [...checkpoints.values()].filter(isUnfinished).map(task => task.id).sort();
    let active;
    try { active = optional(root, statePath, repoJson); }
    catch { warnings.push('Unreadable active guardrail: ' + statePath); }
    const selected = active?.task || (unfinished.length === 1 ? unfinished[0] : undefined);
    if (active?.task && !checkpoints.has(active.task)) warnings.push('Active guardrail has no readable task checkpoint.');
    saved = checkpoints.get(selected);
    summary.unfinished = unfinished.slice(0, 20);
    summary.unfinishedCount = unfinished.length;
    const ready = await readyTasks(root, checkpoints, selected, saved, active?.approval?.record, warnings);
    summary.ready = ready.slice(0, 20);
    summary.readyCount = ready.length;
  }
  summary.warningCount = warnings.length;
  summary.warnings = warnings.sort().slice(0, 10);
  summary.task = saved ? {
    id: saved.id, path: saved.path, stage: saved.stage, status: saved.status,
    owner: excerpt(saved.owner), next: excerpt(saved.next), blocker: excerpt(saved.blocker),
    workflow: saved.workflow, checks: saved.checks, candidate: saved.candidate, roadmap: saved.roadmap, findings: saved.findings,
  } : null;
  if (!saved?.workflow) return summary;

  let record;
  try {
    record = repoJson(root, saved.workflow);
    if (record?.task !== saved.id) throw new Error('Workflow receipt belongs to a different task');
    const approved = checkedApproval(root, record, {workflow: isUnfinished(saved) ? saved.workflow : undefined});
    summary.approval = {state: 'verified', roadmap: approved.roadmap, plan: approved.plan, base: approved.base};
  } catch (error) {
    summary.approval = {state: 'unverified', reason: excerpt(error.message)};
  }
  if (!saved.candidate) return summary;
  if (summary.approval.state !== 'verified' || summary.approval.base !== base) {
    summary.candidate = {state: 'unverified', reason: 'Open the receipt and verify the approved base or exact recorded revision.'};
    return summary;
  }
  try {
    const current = candidate(root, record.inventory, 'worktree', {adoptPreexisting: record.plan.adoptPreexisting});
    summary.candidate = {state: current.digest === saved.candidate ? 'current' : 'stale', view: 'worktree'};
    if (summary.candidate.state === 'current' && saved.qualityDecision) {
      try {
        summary.qualityDecision = checkpointDecision(root, {record, workflow: saved.workflow, candidate: saved.candidate}, saved);
      } catch (error) {
        summary.qualityDecision = {outcome: 'unverified', reason: excerpt(error.message)};
      }
    }
  } catch (error) {
    summary.candidate = {state: 'unverified', reason: excerpt(error.message)};
  }
  return summary;
}

async function main([command, ...args]) {
  if (command === 'status' && args.length <= 2) return status(...args);
  if (command === 'checkpoint' && args.length <= 1) return checkpointSummary(args[0]);
  if (command === 'proof' && [1, 3].includes(args.length)) return proof(process.cwd(), ...args);
  if (command === 'roadmap-accept' && args.length === 2) {
    const {root} = workspaceGit();
    const result = await saveRoadmapAcceptance(root, args[0], repoJson(root, args[1]));
    const {refreshWorkspaceReview} = await import('./workspace-review.mjs');
    await refreshWorkspaceReview(root);
    return result;
  }
  const root = worktree();
  if (command === 'capture' && [1, 2].includes(args.length)) {
    return capture(root, repoJson(root, args[0]), args[1], GIT_INVENTORY_FORMAT);
  }
  if (command === 'verify-proof' && args.length === 1) {
    verifyProof(root, JSON.parse(args[0]));
    return {verified: true};
  }
  if (command === 'verify-red' && args.length === 1) {
    const {red, base, schemaVersion, testRed} = JSON.parse(args[0]);
    verifyRedResult(root, red, base, {normalized: schemaVersion >= 2, strict: schemaVersion === 3, contract: testRed});
    return {verified: true};
  }
  if (command === 'handoff' && args.length === 1) return checkHandoff(root, repoJson(root, args[0]));
  const [path, evidence, view, revision] = args;
  if (!path) throw new Error('Supply the task evidence record path');
  const record = repoJson(root, path);
  if (command === 'terms' && args.length === 1) {
    const digest = reviewedTermsDigest(root, record);
    if (!(record.schemaVersion >= 2) && record.plan.approval?.termsSha256 !== digest) {
      throw new Error('New or revised plan terms require workflow schemaVersion 3');
    }
    return {sha256: digest};
  }
  if (command === 'approval' && args.length === 1) {
    const approved = checkedApproval(root, record, {workflow: path});
    if (approved.base !== gitBase(root)) throw new Error('Stale approval for the Git base');
    if (record.schemaVersion === 3) {
      const implementationMap = record.architecture?.implementation !== undefined;
      if (implementationMap) verifyArchitecture(root, record, path, 'implementation');
      return {...approved, implementationMap};
    }
    return approved;
  }
  if (command === 'candidate' && [1, 2, 3].includes(args.length)) {
    return checkedCandidate(root, record, evidence, view, {workflow: path});
  }
  if (command === 'implementation-exit' && [1, 2].includes(args.length)) return implementationExit(root, record, path, evidence);
  if (command === 'quality' && [2, 3, 4].includes(args.length)) {
    return quality(root, record, repoJson(root, evidence), view, revision, {workflow: path});
  }
  if (['activate', 'release'].includes(command) && args.length === 1) return guardrailState(root, path, record, command);
  throw new Error('Usage: workflow.mjs proof|verify-proof|capture|roadmap-accept|terms|approval|candidate|implementation-exit|quality|handoff|status|checkpoint|activate|release');
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
