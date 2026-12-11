import {workspaceLockFolder, assertStorageWritable, canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import {activeMilestoneTasks,milestoneRecords} from './milestone-ownership.mjs';
import {readLegacyAdoption} from './milestone-adoption.mjs';
import {blockingDecisionForTask,legacyRoadmapHold} from './decision-triage.mjs';
import {readCommunicationEvidence,communicationSummary} from './communication-review.mjs';
import {taskCommunicationState} from './communication-state.mjs';
import {verifyRequirementsBinding} from './requirements-evidence.mjs';

import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {directories} from './render-review.mjs';
import { fileURLToPath } from 'node:url';
import {
  assertText, candidate, capture, checkApprovals, git, gitBase, GIT_INVENTORY_FORMAT, proof,
  repoJson, reviewedPlanDocument, reviewedTermsDigest, roadmapTaskBlocker, sha256, sourceDigest, verifyProof, worktree,
} from './evidence.mjs';
import { verifyArchitecture, verifyFindings, verifyQualityDecision } from './delivery-evidence.mjs';
import { writeHandoffReport } from './handoff-report.mjs';
import { verifyQualityEvidence, verifyRedResult, verifyTestIntegrity } from './quality-evidence.mjs';
import { pendingRecurrence } from './recurrence.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';
import { frozenReviewItem, readWorkspaceReview, inspectReviewItems, auditOperation, workspaceReviewPath } from './review-page.mjs';
import { governingRoadmap, readAcceptedRoadmaps, readRoadmapDraft, readWorkflowRecords, roadmapGroup, sameRoadmap,
  saveRoadmapAcceptance, verifyRoadmapAcceptance, verifyRoadmapProgression } from './roadmap-state.mjs';
import { checkpointHold, checkpointInputs, currentTaskCheckpoint, isUnfinished, readContextDispatch,
  saveTaskCheckpoint, taskCheckpoint, taskCheckpoints } from './task-checkpoint.mjs';
import { inspectCodexRegistration } from './wizard-hooks.mjs';

const policyPath = '.hamon/config/guardrail-policy.json';
const statePath = '.hamon/runtime/guardrail.json';
export { workspaceReviewPath } from './review-page.mjs';

function optional(root, path, read) {
  try {
    lstatSync(workspaceJoin(root, path));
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

function requireCheckpointBinding(root, record, workflow, checkpoint) {
  if (checkpoint?.roadmap) {
    const {roadmap} = verifyRoadmapAcceptance(root, checkpoint.roadmap);
    if (!sameRoadmap(roadmap, record.roadmap)) {
      throw new Error('The current checkpoint requires an approved plan for roadmap ' + roadmap.id);
    }
  }
  if (checkpoint?.workflow && canonicalWorkspacePath(workflow) !== canonicalWorkspacePath(checkpoint.workflow)) {
    throw new Error('Use the workflow receipt in the current checkpoint: ' + checkpoint.workflow);
  }
}

function requireDelivery(checkpoint, operation) {
  const hold = checkpointHold(checkpoint);
  if (hold) throw new Error((operation === 'quality' && checkpoint.stage === 'quality' ?
    'Blocking Quality checkpoint' : 'Delivery is paused at ' + checkpoint.stage) + ': ' + hold);
  if (checkpoint?.stage === 'done') throw new Error('The delivered task is already done. Use its historical receipt');
  if (checkpoint?.stage === 'grind') throw new Error('Finish Grind and enter Plan before live delivery');
}

function requireCommunication(root,record,checkpoint){
 const communication=taskCommunicationState(root,{...checkpoint,id:record.task,requirements:record.plan.requirements});
 if(communication.issues.length||communication.holds.length)throw new Error(communication.issues.join('; ')||'Unresolved Spin exchange blocks delivery');
 if(record.plan.requirements&&(checkpoint?.schemaVersion!==4||!isDeepStrictEqual(checkpoint.requirements,record.plan.requirements)))throw new Error('Current checkpoint needs the exact requirements binding in schemaVersion 4');
}
export function checkedApproval(root, record, {lineage = new Set(), workflow, checkpoint, inspectHold = false} = {}) {
  if(workflow!==undefined&&readLegacyAdoption(root,record.task))throw new Error('Legacy work was transferred to a milestone');
  const approved = checkApprovals(root, record, {live: workflow !== undefined});
  if (workflow !== undefined) {
    checkpoint ??= currentTaskCheckpoint(root, approved.task);
    requireCheckpointBinding(root, record, workflow, checkpoint);
    if (!checkpoint?.roadmap) verifyRoadmapProgression(root, {model: approved.roadmapModel, roadmap: record.roadmap});
    if (approved.roadmapModel.promotes && (!checkpoint?.stage || ['groom', 'grind'].includes(checkpoint.stage))) {
      throw new Error('Finish Grind and bind the promoted roadmap in Plan before live delivery');
    }
    if (!inspectHold) {
      requireDelivery(checkpoint);
      requireCommunication(root, record, checkpoint);
    }
  } else {
    verifyRoadmapProgression(root, {model: approved.roadmapModel, roadmap: record.roadmap});
  }
  const key = JSON.stringify([approved.roadmapSha256, approved.task]);
  if (lineage.has(key)) throw new Error('Circular prerequisite handoff for ' + approved.task);
  const next = new Set(lineage).add(key);
  const references = record.prerequisites ?? {};
  for (const id of approved.dependencies) {
    if (!Object.hasOwn(references, id)) throw new Error('Missing prerequisite handoff for ' + id);
    const receipt = JSON.parse(verifyProof(root, references[id]));
    const handoff = checkHandoff(root, receipt, next, id);
    const currentRoadmap = handoff.roadmapSha256 === approved.roadmapSha256 &&
      handoff.roadmapArtifactSha256 === record.roadmap.artifact.sha256;
    if (currentRoadmap) requireCurrentHandoff(root, receipt, currentTaskCheckpoint(root, id));
    else if (!record.plan.carryForwardPrerequisites?.includes(id)) {
      throw new Error('Prerequisite ' + id + ' belongs to an earlier roadmap and needs approved carry-forward');
    }
  }
  return approved;
}

export function checkedCandidate(root, record, view, revision, approvalOptions) {
  checkedApproval(root, record, approvalOptions);
  return candidate(root, record.inventory, view, {revision, adoptPreexisting: record.plan.adoptPreexisting});
}

export function inspectPlanReview(root, record, approved, workflow) {
  if (!(record.schemaVersion >= 5)) return {auditWarnings: []};
  const items = [
    {tab: 'plan', label: 'Plan revision', fields: {id: workflow, task: approved.task,
      body: reviewedPlanDocument(root, approved.task, record.plan),
      planSha256: approved.planSha256, termsSha256: approved.termsSha256, governingRoadmap: record.roadmap.artifact.path}},
    frozenReviewItem('roadmap', 'accepted Roadmap revision', record.roadmap.artifact, {status: 'Accepted'}),
  ];
  if (approved.designArtifact) items.push(frozenReviewItem('design', 'linked Design revision', approved.designArtifact));
  if (record.architecture?.implementation) {
    items.push(frozenReviewItem('architecture', 'Blueprint', record.architecture.implementation,
      {phase: 'implementation', workflow}));
  }
  return inspectReviewItems(root, ...items);
}

function inspectCandidateReview(root, record, workflow, digest) {
  return inspectReviewItems(root, frozenReviewItem('architecture', 'candidate Architecture revision',
    record.architecture.candidate, {workflow, qualityCandidate: digest}));
}

// Compatibility for callers of the former projection gate.
export const requirePlanReview = inspectPlanReview;
const auditFields = warnings => warnings?.length ? {auditWarnings: [...new Set(warnings)]} : {};
async function handoffReportAudit(root, task, record, evidence) {
  const {value, auditWarnings} = await auditOperation('Local handoff audit summary',
    () => writeHandoffReport(root, task, record, evidence));
  return {...(value ? {handoffReport: value} : {}), ...auditFields(auditWarnings)};
}

function activeGuardrailMatches(active, approved, workflow) {
  return active?.task === approved.task && active.baseline === approved.base && canonicalWorkspacePath(active.approval?.record) === canonicalWorkspacePath(workflow) &&
    active.approval.planSha256 === approved.planSha256 && active.approval.termsSha256 === approved.termsSha256;
}

export function quality(root, record, receipts, view = 'worktree', revision, options = {}) {
  return assessQuality(root,record,receipts,view,revision,options,true);
}
// Eligibility for the named human decision is deliberately not a passing final gate.
export function qualityDecisionReadiness(root, record, receipts, view = 'worktree', revision, options = {}) {
  const result=assessQuality(root,record,receipts,view,revision,options,false);
  return {eligible:true,candidate:result.candidate,view:result.view};
}

function assessQuality(root, record, receipts, view = 'worktree', revision, options = {}, requireHumanDecision = true) {
  const {workflow, qualityDecision, findings, lineage, handoff, preCommit, reviewChecksPath} = options;
  const endpoint = record.plan?.endpointKind ?? 'worktree';
  if (endpoint !== 'worktree' && view === 'worktree') {
    throw new Error('The approved Git endpoint requires an index or commit Quality check');
  }
  const approved = checkedApproval(root, record, {lineage, workflow: handoff ? undefined : workflow, inspectHold: true});
  if (approved.paperOnly) throw new Error('Paper-only work has no delivery handoff');
  const current = candidate(root, record.inventory, view, {revision, adoptPreexisting: record.plan.adoptPreexisting});
  if (view === 'index' && current.digest !== candidate(root, record.inventory, 'worktree',
    {adoptPreexisting: record.plan.adoptPreexisting}).digest) {
    throw new Error('Staged index differs from the worktree candidate');
  }
  const pendingFinalChecks = preCommit && endpoint !== 'worktree' ?
    record.quality.checks.filter(id => record.quality.verifiers?.[id]?.job) : [];
  const checks = pendingFinalChecks.length ? record.quality.checks.filter(id => !pendingFinalChecks.includes(id)) : undefined;
  const result = verifyCandidateQuality(root, record, current, receipts, {view, revision, checks, metrics: approved.metrics});
  if (record.schemaVersion >= 3) {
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
  const matchingCheckpoint = checkpoint?.workflow && canonicalWorkspacePath(checkpoint.workflow) === canonicalWorkspacePath(workflow) &&
    (!handoff || checkpoint.candidate === current.digest || (view === 'worktree' && checkpoint.candidate === undefined));
  if (!handoff) {requireDelivery(checkpoint, 'quality');if(workflow)requireCommunication(root,record,checkpoint);}
  if (matchingCheckpoint) {
    if (checkpoint.findings) {
      if (handoff && (canonicalWorkspacePath(findings?.path) !== canonicalWorkspacePath(checkpoint.findings.path) || findings.sha256 !== checkpoint.findings.sha256)) {
        throw new Error('Missing or stale candidate findings proof in the handoff');
      }
      findingProof = checkpoint.findings;
    }
  }
  if (findingProof) verifyFindings(root, findingProof, context);
  else if (record.schemaVersion >= 4) throw new Error('Missing candidate findings proof');
  if (requireHumanDecision && !pendingFinalChecks.length && record.schemaVersion >= 3 && record.quality.decisionBy && !(handoff ? saved : latest || saved)) {
    throw new Error('Missing approved Quality decision for the current candidate');
  }
  const auditWarnings = [];
  if (reviewChecksPath !== undefined && record.schemaVersion >= 5) {
    const audit = inspectCandidateReview(root, record, workflow, current.digest);
    auditWarnings.push(...audit.auditWarnings);
    const checkpointChecks = checkpoint?.checks ?? workflow.replace(/\.json$/, '-checks.json');
    if (checkpoint?.candidate !== current.digest || canonicalWorkspacePath(checkpointChecks) !== canonicalWorkspacePath(reviewChecksPath)) {
      throw new Error('Candidate checkpoint does not match the current candidate and checks receipt');
    }
    if (audit.page?.checkpointInputs?.[record.task] !== checkpointInputs(root, checkpoint).digest) {
      auditWarnings.push('Review UI is stale for the candidate checkpoint. Refresh ' + workspaceReviewPath);
    }
  }

  if (preCommit) {
    return {preCommit: true, candidate: result.candidate, view: result.view, pendingFinalChecks, ...auditFields(auditWarnings),
      ...(pendingFinalChecks.length && record.quality.decisionBy ? {finalDecisionBy: record.quality.decisionBy} : {})};
  }
  return {...result, ...auditFields(auditWarnings)};
}

function checkpointDecision(root, context, checkpoint = currentTaskCheckpoint(root, context.record.task)) {
  if (canonicalWorkspacePath(checkpoint?.workflow) === canonicalWorkspacePath(context.workflow) && checkpoint?.candidate === context.candidate &&
      checkpoint?.qualityDecision) {
    return verifyQualityDecision(root, checkpoint.qualityDecision, context);
  }
}

function implementationExit(root, record, workflow, evidencePath) {
  const approved = checkedApproval(root, record, {workflow});
  if (record.schemaVersion >= 3) verifyArchitecture(root, record, workflow, 'implementation');
  const audit = inspectPlanReview(root, record, approved, workflow);
  const current = candidate(root, record.inventory, 'worktree', {adoptPreexisting: record.plan.adoptPreexisting});
  const checks = approved.implementationChecks ?? [];
  const receipts = checks.length && evidencePath ? repoJson(root, evidencePath) : [];
  return {...verifyCandidateQuality(root, record, current, receipts,
    {view: 'worktree', checks, metrics: approved.metrics}), checks, ...auditFields(audit.auditWarnings)};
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

function mergeCandidate(root, record, approved, merged) {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(merged ?? '')) throw new Error('Supply the full merge commit ID');
  let integration;
  try { integration = git(root, 'rev-parse', '--verify', merged + '^{commit}').toString().trim(); }
  catch (error) { throw new Error('The reported merge commit is unavailable for verification', {cause: error}); }
  if (integration !== merged) throw new Error('The recorded merge result is not a Git commit');
  const tree = revision => git(root, 'rev-parse', '--verify', revision + '^{tree}').toString().trim();
  const integratedTree = tree(integration);
  const sameTree = integratedTree === tree(approved.commit);
  if (!sameTree) {
    try { git(root, '--literal-pathspecs', 'diff', '--quiet', approved.commit, integration, '--', ...record.plan.scope); }
    catch (error) {
      if (error.status !== 1) throw error;
      throw new Error('The merge changed approved task paths. Review and verify the changed scope under an amended plan');
    }
  }
  const [, base = null] = git(root, 'rev-list', '--parents', '-n', '1', integration).toString().trim().split(' ');
  return {sameTree, base, commit: integration, digest: sha256(JSON.stringify([approved.candidate, integration, integratedTree]))};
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
    if (kind === 'merge') {
      const current = mergeCandidate(root, record, result, endpoint.mergeCommit);
      if (!current.sameTree) {
        if (!receipt.integration?.checks) throw new Error('The merged tree needs fresh Quality evidence for the exact merge result');
        const checks = JSON.parse(verifyProof(root, receipt.integration.checks));
        verifyQualityEvidence(root, record, current, checks, record.quality.checks, checkApprovals(root, record).metrics);
        if (record.quality.decisionBy || receipt.integration.qualityDecision) {
          const context = {record, workflow: receipt.workflow, candidate: current.digest};
          if (verifyQualityDecision(root, receipt.integration.qualityDecision, context).outcome !== 'approved') {
            throw new Error('The merge result needs an approved Quality decision');
          }
        }
      }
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
    ...(endpoint ? {reference: endpoint.reference, state: endpoint.state} : {}),
    ...(kind === 'merge' ? {mergeCommit: endpoint.mergeCommit} : {})};
}

function requireCurrentHandoff(root, receipt, checkpoint) {
  requireCheckpointBinding(root, repoJson(root, receipt.workflow), receipt.workflow, checkpoint);
  if (checkpoint?.stage && checkpoint.stage !== 'done') requireDelivery(checkpoint);
  if ((checkpoint?.candidate && receipt.candidate !== checkpoint.candidate) ||
      (checkpoint?.commit && receipt.commit !== checkpoint.commit)) {
    throw new Error('Handoff evidence does not match the current candidate or commit');
  }
}

export function checkpointHandoff(root, checkpoint, {inspectEarly = false} = {}) {
  if (!checkpoint) return undefined;
  const expected = checkpoint.handoff || ['handoff', 'done'].includes(checkpoint.stage);
  if (!expected && !(inspectEarly && checkpoint.candidate && checkpoint.workflow)) return undefined;
  const path = checkpoint.handoff ?? checkpoint.workflow?.replace(/\.json$/, '-handoff.json');
  try {
    if (!path) throw new Error('Missing handoff receipt reference');
    const receipt = optional(root, path, repoJson);
    if (!expected && (!receipt || canonicalWorkspacePath(receipt.workflow) !== canonicalWorkspacePath(checkpoint.workflow) || receipt.candidate !== checkpoint.candidate)) {
      return undefined;
    }
    if (!receipt && checkpoint.stage !== 'done') return {state: 'pending', path};
    if (!receipt || canonicalWorkspacePath(receipt.workflow) !== canonicalWorkspacePath(checkpoint.workflow) ||
        (checkpoint.candidate && receipt.candidate !== checkpoint.candidate) ||
        (checkpoint.commit && receipt.commit !== checkpoint.commit)) {
      throw new Error('Handoff receipt is missing or does not match the checkpoint');
    }
    requireCurrentHandoff(root, receipt, checkpoint);
    if (checkpoint.stage !== 'done') {
      checkedApproval(root, repoJson(root, receipt.workflow), {workflow: receipt.workflow, checkpoint});
    }
    const {kind, target, candidate, commit, reference, mergeCommit} = checkHandoff(root, receipt, undefined, checkpoint.id);
    return {state: 'verified', path, kind, target, candidate, commit, reference, mergeCommit};
  } catch (error) {
    return {state: 'unverified', path, reason: excerpt(error.message)};
  }
}

function preserveCheckpointSources(root, previous, next, updated, draftSource) {
  const sources = [draftSource];
  for (const path of new Set([previous.workflow, next.workflow].filter(Boolean))) {
    let record;
    try { record = repoJson(root, path); } catch { continue; }
    for (const item of [record?.roadmap, record?.plan]) {
      if (item?.source?.sha256 === item?.approval?.sha256 && item?.approval?.by) sources.push(item.source);
    }
  }
  for (const reference of [previous.roadmap, next.roadmap].filter(Boolean)) {
    try { sources.push(JSON.parse(verifyProof(root, reference)).source); }
    catch { /* Report an invalid governing proof through the corresponding gate. */ }
  }
  for (const source of sources.filter(item => canonicalWorkspacePath(item?.path) === canonicalWorkspacePath(next.path))) {
    try { verifyProof(root, source); } catch { continue; }
    if (sourceDigest(updated, source.begin, source.end) !== source.sha256) {
      if (source === draftSource) throw new Error('Checkpoint write would change the frozen working roadmap source. Use section markers around the roadmap');
      throw new Error('Checkpoint write would change an approved source in ' + next.path + '. Preserve that source and use a separate task record');
    }
  }
}

async function verifyCheckpointUpdate(root, previous, next, promotions, updated) {
  if (next.requirements) verifyRequirementsBinding(root, next.requirements);
  if (next.roadmap) {
    const accepted = verifyRoadmapAcceptance(root, next.roadmap);
    if (accepted.model.requirements && (next.schemaVersion !== 4 || !isDeepStrictEqual(next.requirements, accepted.model.requirements))) throw new Error('Handoff roadmap requires matching schema 4 checkpoint requirements');
  }
  if (next.workflow) {
    const record = repoJson(root, next.workflow);
    if (record.plan?.requirements && !isDeepStrictEqual(next.requirements, record.plan.requirements)) throw new Error('Checkpoint requirements must match its exact workflow');
  }
  if (next.schemaVersion === 4 && !next.closure) {
    const communication = taskCommunicationState(root, next);
    if ((communication.holds.length || communication.issues.length) && !['blocked', 'paused'].includes(next.status)) throw new Error('Record the unresolved Spin hold before continuing: ' + communication.issues.join('; '));
    if (communication.holds.some(ref => !next.spinHolds.some(saved => isDeepStrictEqual(saved, ref)))) throw new Error('Checkpoint must retain every effective Spin hold');
  }

  const draft = !next.closure && next.roadmapDraft ? readRoadmapDraft(root, next.roadmapDraft) : undefined;
  preserveCheckpointSources(root, previous, next, updated, draft?.roadmap.source);
  if (next.closure) return;
  const accepted = next.roadmap && verifyRoadmapAcceptance(root, next.roadmap);
  if (draft) verifyRoadmapProgression(root, draft);
  const boundRoadmap = accepted || draft;
  if (boundRoadmap && !boundRoadmap.nodes.some(task => task.id === next.id)) {
    throw new Error('The bound roadmap does not contain this task');
  }
  const advances = promotions.includes(next.stage);
  if (next.stage === 'grind' && (advances || next.roadmap?.sha256 !== previous.roadmap?.sha256 ||
    next.roadmapDraft?.sha256 !== previous.roadmapDraft?.sha256)) {
    if (!boundRoadmap || (advances ? boundRoadmap.model.paperOnly !== true :
      boundRoadmap.model.paperOnly !== true && boundRoadmap.model.promotes === undefined)) {
      throw new Error('Grind requires a frozen paper-only roadmap or its verified promotion before entering Plan');
    }
    if (previous.roadmap || previous.roadmapDraft) {
      const prior = previous.roadmap && verifyRoadmapAcceptance(root, previous.roadmap);
      const group = prior ? prior.group : roadmapGroup(previous.roadmapDraft.path);
      if (group !== boundRoadmap.group) throw new Error('Keep Grind in the current roadmap stream');
      const promotes = boundRoadmap.model.promotes;
      if (promotes) {
        const refined = canonicalWorkspacePath(promotes.path).endsWith('/index.html') ? readRoadmapDraft(root, promotes) : verifyRoadmapAcceptance(root, promotes);
        const bound = prior?.roadmap.artifact ?? previous.roadmapDraft;
        if (canonicalWorkspacePath(bound.path) !== canonicalWorkspacePath(refined.roadmap.artifact.path) || bound.sha256 !== refined.roadmap.artifact.sha256) {
          throw new Error('Bind the exact refined paper-only revision at Grind before binding its delivery promotion');
        }
      }
    }
    if (boundRoadmap.model.refinement && (legacyRoadmapHold(boundRoadmap.model) || blockingDecisionForTask(boundRoadmap.model, next.id)) &&
        (next.status !== 'paused' || next.recovery?.stage !== 'groom')) {
      throw new Error('Pause Grind with Groom as recovery for card-readiness decisions');
    }
  }
  if (next.stage === 'groom' && accepted && !accepted.model.paperOnly && (previous.roadmapDraft ||
      previous.roadmap && verifyRoadmapAcceptance(root, previous.roadmap).model.paperOnly)) {
    throw new Error('Enter Grind before binding a delivery revision for a paper-only roadmap');
  }
  if (advances && next.stage === 'plan') {
    if (!accepted) throw new Error('Bind an accepted roadmap before entering planning');
    if (previous.stage === 'grind' && accepted.model.promotes === undefined) {
      throw new Error('Promote the accepted exact refined paper-only roadmap before entering Plan');
    }
    if (previous.stage !== 'grind' && accepted.model.promotes !== undefined) {
      throw new Error('Enter Grind before planning the promoted roadmap');
    }
    const task = accepted.nodes.find(task => task.id === next.id);
    const blocker = roadmapTaskBlocker(accepted.model, task);
    if (blocker) throw new Error(blocker);
  }
  const bindsWorkflow = next.workflow && (canonicalWorkspacePath(next.workflow) !== canonicalWorkspacePath(previous.workflow) ||
    next.roadmap?.sha256 !== previous.roadmap?.sha256 || (checkpointHold(previous) && !checkpointHold(next)));
  if (next.stage === 'done') {
    if (previous.stage === 'handoff' && (next.candidate !== previous.candidate || next.commit !== previous.commit)) {
      throw new Error('Save the verified candidate and commit at Handoff before entering Done');
    }
    const handoff = checkpointHandoff(root, {...next, stage: 'handoff'});
    if (handoff?.state !== 'verified' || handoff.candidate !== next.candidate) {
      throw new Error('Verified current handoff required: ' + (handoff?.reason ?? 'missing or mismatched receipt'));
    }
    if (canonicalWorkspacePath(next.path).endsWith('.json')) {
      const record = repoJson(root, next.workflow);
      return handoffReportAudit(root, next, record, {approved: checkApprovals(root, record), handoff});
    }
    return;
  }
  if ((!advances || ['groom', 'grind', 'plan'].includes(next.stage)) && !bindsWorkflow) return;
  if (!next.workflow) throw new Error('Bind the approved workflow receipt before advancing');
  if (!advances && checkpointHold(next)) return;
  const record = repoJson(root, next.workflow);
  if (record.task !== next.id) throw new Error('Workflow receipt belongs to a different task');
  const approved = checkedApproval(root, record, {workflow: next.workflow, checkpoint: next, inspectHold: true});
  const auditWarnings = [...inspectPlanReview(root, record, approved, next.workflow).auditWarnings];
  if (!advances) return auditFields(auditWarnings);
  if (next.stage === 'implementation') {
    if (approved.base !== gitBase(root)) throw new Error('Stale approval for the Git base');
    if (previous.stage === 'plan' && optional(root, policyPath, readPolicy)?.required &&
        !activeGuardrailMatches(optional(root, statePath, repoJson), approved, next.workflow)) {
      throw new Error('Activate the required guardrail with the exact approved plan before entering Implementation');
    }
    return auditFields(auditWarnings);
  }
  const path = next.checks ?? next.workflow.replace(/\.json$/, '-checks.json');
  const worktreeEndpoint = (record.plan.endpointKind ?? 'worktree') === 'worktree';
  if (next.stage === 'handoff' && worktreeEndpoint && next.commit) {
    throw new Error('Save the verified worktree candidate for the approved worktree handoff');
  }
  const current = next.stage === 'handoff' ?
    quality(root, record, repoJson(root, path),
      next.commit ? 'commit' : worktreeEndpoint ? 'worktree' : 'index', next.commit,
      {workflow: next.workflow, preCommit: !worktreeEndpoint, reviewChecksPath: path}) :
    implementationExit(root, record, next.workflow, path);
  auditWarnings.push(...(current.auditWarnings ?? []));
  if (next.candidate !== current.candidate) throw new Error('Save the exact verified candidate before advancing');
  if (next.stage === 'handoff' && canonicalWorkspacePath(next.path).endsWith('.json')) {
    const report = await handoffReportAudit(root, next, record, {approved, pendingChecks: current.pendingFinalChecks,
      finalDecisionBy: current.finalDecisionBy});
    return {...report, ...auditFields([...auditWarnings, ...(report.auditWarnings ?? [])])};
  }
  if (['review', 'quality'].includes(next.stage)) {
    if (record.schemaVersion >= 3) verifyArchitecture(root, record, next.workflow, 'candidate', {digest: current.candidate});
    if (record.schemaVersion >= 5) auditWarnings.push(...inspectCandidateReview(root, record, next.workflow, current.candidate).auditWarnings);
  }
  if (next.stage === 'quality') {
    const context = {record, workflow: next.workflow, candidate: next.candidate};
    if ([previous, next].some(checkpoint => checkpointDecision(root, context, checkpoint)?.outcome === 'changes-requested')) {
      throw new Error('Quality changes requested for the current candidate');
    }
    if (record.schemaVersion >= 4 || next.findings) {
      verifyFindings(root, next.findings, context);
    }
  }
  return auditFields(auditWarnings);
}

export function checkpointConsistency(root, checkpoint, inputs) {
  const {digest, issues} = checkpointInputs(root, checkpoint, inputs);
  const handoff = checkpointHandoff(root, checkpoint, {inspectEarly: true});
  const owner = checkpoint.owner ?? 'Task owner';
  if (handoff?.state === 'verified' && checkpoint.stage !== 'done') {
    issues.push({kind: 'checkpoint', path: checkpoint.path, evidence: handoff.path, owner,
      message: 'The verified handoff is ahead of the saved checkpoint. Reconcile the checkpoint with the receipt.'});
  } else if (handoff?.state === 'unverified' && !issues.some(issue => canonicalWorkspacePath(issue.path) === canonicalWorkspacePath(handoff.path))) {
    issues.push({kind: 'evidence', path: handoff.path ?? checkpoint.path, owner,
      message: 'Handoff could not be verified. ' + handoff.reason});
  }
  return {digest, issues, handoff};
}

function reviewSync(root, task, digest) {
  const path = workspaceReviewPath;
  try {
    const {checkpointInputs: saved} = readWorkspaceReview(root);
    if (saved?.[task] === digest) return {state: 'current', path};
    return {state: 'stale', path, owner: 'Agent', next: 'Refresh the workspace review and reload it.'};
  } catch (error) {
    return {state: error.code === 'ENOENT' ? 'missing' : 'unverified', path, owner: 'Agent',
      next: 'Check the review path, refresh the workspace review, and reload it.'};
  }
}

async function guardrailState(root, path, record, action) {
  const policy = readPolicy(root, policyPath);
  if (!policy.required) throw new Error('Required guardrail policy is not enabled for this worktree');
  const approved = action === 'activate' ? checkedApproval(root, record, {workflow: path}) : null;
  const auditWarnings = approved ? inspectPlanReview(root, record, approved, path).auditWarnings : [];
  if (approved) {
    candidate(root, record.inventory, 'worktree', {adoptPreexisting: record.plan.adoptPreexisting});
  }
  const destination = workspaceJoin(root, statePath);
  const scratch = await directories(root, workspaceLockFolder(root), true);
  if (!lstatSync(scratch).isDirectory()) throw new Error('Overdrive scratch must be a worktree-local directory');
  const lock = join(scratch, 'guardrail-lock');
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Another guardrail state update is active');
    throw error;
  }
  try {
    assertStorageWritable(root);
    await directories(root, dirname(statePath), true);
    if(action==='activate'&&activeMilestoneTasks(root).length)throw new Error('A milestone execution task owns this worktree');
    const current = optional(root, statePath, repoJson);
    if (current) {
      if (current.task !== record.task || canonicalWorkspacePath(current.approval?.record) !== canonicalWorkspacePath(path)) {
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
      return {...current, ...auditFields(auditWarnings)};
    }
    if (action === 'release') return {released: null};
    const red = record.red;
    const boundRed = red?.plan === approved.plan && red.planSha256 === approved.planSha256 &&
      red.termsSha256 === approved.termsSha256;
    const state = {
      task: approved.task, baseline: record.inventory.base, roadmap: approved.roadmap, plan: approved.plan,
      test_patterns: policy.test_patterns, production_patterns: policy.production_patterns,
      test_corrections: record.test_corrections ?? {},
      ...(boundRed ? {red} : {}),
      approval: {...approved, record: path},
    };
    const temporary = mkdtempSync(join(lock, 'state-'));
    const staged = join(temporary, 'guardrail.json');
    writeFileSync(staged, JSON.stringify(state, null, 2) + '\n', {mode: 0o600});
    linkSync(staged, destination);
    return {...state, ...auditFields(auditWarnings)};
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

async function status(trust, legacyTrust) {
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
  const hasMapBuilder = existsSync(new URL('../../overdrive-review/scripts/build-architecture.mjs', import.meta.url));
  const observed = ['trusted', 'untrusted', 'unavailable', 'unknown'].includes(trust) ? trust : 'unknown';
  const blockers = [];
  if (base === undefined) blockers.push('Git worktree is required for delivery');
  if (!hasMapBuilder) blockers.push('Restore the bundled implementation map builder');
  if (policy?.required && observed !== 'trusted') blockers.push('Verify required hook trust and registration on the executing harness');
  if (python === false) blockers.push('Python 3 is required for the guardrail');
  const codexRegistration = await inspectCodexRegistration(root);
  return {
    root, git: base === undefined ? 'missing-worktree' : base === null ? 'first-commit' : 'ready', base: base ?? null,
    implementationMap: hasMapBuilder ? 'ready' : 'missing', blockers,
    guardrail: {required: policy?.required ?? false, task: state?.task ?? null,
      unitKind:state?.unitKind??'legacy-task',milestoneId:state?.milestoneId,executionTask:state?.taskId,epoch:state?.epoch,
      state: state?.approval||state?.unitKind==='milestone' ? 'active' : policy?.required ? 'required-idle' : state ? 'idle' : 'absent',
      trust: observed, codexRegistered: codexRegistration === 'matching', codexRegistration, python,
      testPatterns: policy?.test_patterns ?? state?.test_patterns ?? [],
      productionPatterns: policy?.production_patterns ?? state?.production_patterns ?? []},
  };
}

const excerpt = value => value?.length > 240 ? value.slice(0, 237) + '...' : value;

async function readyTasks(root, checkpoints, task, checkpoint, activeWorkflow, warnings) {
  const records = await readWorkflowRecords(root, warnings);
  const accepted = new Map([...(await readAcceptedRoadmaps(root, records, warnings))].filter(([,road])=>road.model.kind!=='milestone-roadmap'));
  const governing = governingRoadmap(root, accepted, records, {
    task, acceptance: checkpoint?.roadmap, workflow: checkpoint?.workflow ?? activeWorkflow,
  }, warnings);
  const queue = {ready: [], carryForward: [], unmetPrerequisites: [], awaitingRoadmapDecision: []};
  if (!governing) return queue;
  const completed = new Set();
  const earlier = new Set();
  const prerequisiteIds = new Set(governing.nodes.flatMap(task => task.dependencies));
  for (const receipt of records.values()) {
    const approved = records.get(canonicalWorkspacePath(receipt?.workflow));
    if (!receipt?.candidate || !receipt.checks || !approved?.task) continue;
    const current = sameRoadmap(approved.roadmap, governing.roadmap);
    if (!current && !prerequisiteIds.has(approved.task)) continue;
    const outcomes = current ? completed : earlier;
    if (outcomes.has(approved.task)) continue;
    try {
      if (current) requireCurrentHandoff(root, receipt, checkpoints.get(approved.task));
      outcomes.add(checkHandoff(root, receipt).task);
    }
    catch { /* Only verified handoffs satisfy prerequisites. */ }
  }
  for (const task of governing.nodes) {
    const saved = checkpoints.get(task.id);
    if (saved?.closure || (saved && !['groom', 'grind', 'plan'].includes(saved.stage)) || completed.has(task.id)) continue;
    if (task.status === 'proposed' || (governing.model.paperOnly && ['ready', 'in-progress'].includes(task.status))) {
      queue.awaitingRoadmapDecision.push(task.id);
    }
    if (task.status !== 'ready' || roadmapTaskBlocker(governing.model, task)) continue;
    const unmet = task.dependencies.filter(id => !completed.has(id));
    const plan = records.get(canonicalWorkspacePath(saved?.workflow));
    if (unmet.length && plan?.task === task.id && sameRoadmap(plan.roadmap, governing.roadmap)) {
      try {
        checkedApproval(root, plan);
        continue;
      } catch { /* Report the prerequisite decision or evidence still needed. */ }
    }
    const prior = unmet.filter(id => earlier.has(id));
    const missing = unmet.filter(id => !earlier.has(id));
    const communication=taskCommunicationState(root,{...saved,id:task.id,requirements:governing.model.requirements,requirementLinks:task.requirementLinks});
    if (!unmet.length && !saved && !communication.holds.length && !communication.issues.length) queue.ready.push(task.id);
    if (prior.length) queue.carryForward.push({task: task.id, prerequisites: prior});
    if (missing.length) queue.unmetPrerequisites.push({task: task.id, prerequisites: missing});
  }
  return queue;
}

function checkpointProgress(root, saved, record, approved, active) {
  const progress = {};
  if (!['implementation', 'review', 'quality'].includes(saved.stage)) return progress;
  const verify = (path, check) => {
    try { check(); return {state: 'verified', path}; }
    catch (error) { return {state: path ? 'unverified' : 'missing', path, reason: excerpt(error.message)}; }
  };
  if (record.schemaVersion >= 3) {
    progress.blueprint = verify(record.architecture?.implementation?.path,
      () => verifyArchitecture(root, record, saved.workflow, 'implementation'));
  }
  if (approved.testRed || record.red) {
    progress.red = verify(record.red?.source?.path, () => {
      const red = record.red;
      if (red?.plan !== approved.plan || red.planSha256 !== approved.planSha256 || red.termsSha256 !== approved.termsSha256) {
        throw new Error('Missing or stale RED for the approved plan');
      }
      verifyRedResult(root, red, approved.base,
        {normalized: record.schemaVersion >= 2, strict: record.schemaVersion >= 3, contract: approved.testRed});
      const witnesses = capture(root, Object.keys(red.test_sha256), undefined, GIT_INVENTORY_FORMAT).files;
      if (witnesses.length !== Object.keys(red.test_sha256).length ||
          witnesses.some(file => file.sha256 !== red.test_sha256[file.path])) throw new Error('RED witness files changed');
    });
  }
  const checks = saved.checks ?? saved.workflow.replace(/\.json$/, '-checks.json');
  if (saved.stage !== 'implementation' || saved.candidate) {
    progress.implementationExit = verify(checks, () => implementationExit(root, record, saved.workflow, checks));
  }
  if (record.architecture?.candidate || ['review', 'quality'].includes(saved.stage)) {
    if (record.schemaVersion >= 3) {
      progress.candidateReview = verify(record.architecture?.candidate?.path, () => {
        const current = candidate(root, record.inventory, 'worktree', {adoptPreexisting: record.plan.adoptPreexisting});
        verifyArchitecture(root, record, saved.workflow, 'candidate', current);
      });
    }
  }
  try {
    const policy = optional(root, policyPath, readPolicy);
    if (active || policy?.required) {
      const bound = activeGuardrailMatches(active, approved, saved.workflow);
      progress.guardrail = {state: active ? (bound ? 'active' : 'different-or-stale') : 'required-idle',
        task: active?.task, workflow: active?.approval?.record};
    }
  } catch (error) {
    progress.guardrail = {state: 'unverified', reason: excerpt(error.message)};
  }
  return progress;
}

function compactTerms(record, approved) {
  const terms = {roadmap: record.roadmap.source, plan: record.plan.source, termsSha256: approved.termsSha256,
    ...(approved.paperOnly && {paperOnly: true})};
  const omitted = [];
  for (const [field, value, maxBytes] of [
    ['acceptance', approved.acceptance, 768],
    ['scope', approved.scope, 512],
    ['endpoint', record.plan.endpoint, 256],
  ]) {
    if (value === undefined) continue;
    if (Buffer.byteLength(JSON.stringify(value)) <= maxBytes) terms[field] = value;
    else {
      omitted.push(field);
      if (Array.isArray(value)) terms[field + 'Count'] = value.length;
    }
  }
  if (omitted.length) terms.omitted = omitted;
  return terms;
}

function compactCheckpoint(summary) {
  const result = {...summary};
  const more = [];
  for (const [field, count] of [
    ['pendingRecurrence', 'pendingRecurrenceCount'], ['warnings', 'warningCount'], ['syncIssues', 'syncIssueCount'],
    ...['unfinished', 'ready', 'carryForward', 'unmetPrerequisites', 'awaitingRoadmapDecision', 'needsReconciliation']
      .map(key => [key, key + 'Count']),
  ]) {
    if (!summary[field]?.length) delete result[field];
    else result[field] = summary[field].slice(0, 1);
    if (summary[count] > 1) more.push(field);
  }
  if (more.length) result.more = more;
  return result;
}

async function checkpointSummary(id, compact = false) {
  const {root, base} = workspaceGit();
  if(id!==undefined){const adoption=readLegacyAdoption(root,id);if(adoption){const {readMilestone}=await import('./milestone-execution.mjs');const view=readMilestone(root,adoption.milestoneId);return {root,transferred:{legacyTask:id,milestoneId:adoption.milestoneId},milestone:compact?{state:view.stateProof,stage:view.state.stage,status:view.state.status,eligibility:view.eligibility,next:view.next}:view};}}
  const warnings = [];
  const summary = {root, gitBase: base, ...await pendingRecurrence(root, warnings)};
  let active;
  try { active = optional(root, statePath, repoJson); }
  catch { warnings.push('Unreadable active guardrail: ' + statePath); }
  const milestones=milestoneRecords(root).filter(state=>state.stage!=='done');
  if(id===undefined){
    const legacy=await taskCheckpoints(root,[]),unfinishedLegacy=[...legacy.values()].filter(task=>!readLegacyAdoption(root,task.id)&&isUnfinished(task,checkpointHandoff(root,task)));
    const selected=active?.unitKind==='milestone'?active.milestoneId:!active?.task&&!unfinishedLegacy.length&&milestones.length===1?milestones[0].milestoneId:undefined;
    if(selected){const {milestoneCommand}=await import('./milestone-cli.mjs');return {...summary,unitKind:'milestone',milestone:await milestoneCommand(root,['inspect',selected,...(compact?['--compact']:[])])};}
    if(milestones.length){summary.milestones=milestones.map(state=>({unitKind:'milestone',milestoneId:state.milestoneId,stage:state.stage,status:state.status,next:state.next}));summary.needsSelection=!active?.task;}
  }
  let saved;
  if (id !== undefined) {
    saved = await taskCheckpoint(root, id, warnings);
  } else {
    const checkpoints = await taskCheckpoints(root, warnings);
    const tasks = [...checkpoints.values()];
    const unfinished = tasks.filter(task => !readLegacyAdoption(root,task.id)&&isUnfinished(task, checkpointHandoff(root, task)));
    const actionable = unfinished.filter(task => task.stage !== 'done');
    const activeTask = checkpoints.get(active?.task)?.closure ? undefined : active?.task;
    const selected = activeTask || (!milestones.length&&actionable.length === 1 ? actionable[0].id : undefined);
    if (active?.task && !checkpoints.get(active.task)?.stage) warnings.push('Active guardrail has no readable task checkpoint.');
    saved = checkpoints.get(selected);
    summary.unfinished = unfinished.map(task => task.id).sort().slice(0, 20);
    summary.unfinishedCount = unfinished.length;
    const needsReconciliation = tasks.filter(task => task.issue || (task.stage === 'done' && unfinished.includes(task)));
    if (needsReconciliation.length) {
      summary.needsReconciliation = needsReconciliation.map(task => task.id).sort().slice(0, 20);
      summary.needsReconciliationCount = needsReconciliation.length;
    }
    const queue = await readyTasks(root, checkpoints, selected, saved, activeTask ? active?.approval?.record : undefined, warnings);
    for (const [key, list] of Object.entries(queue)) {
      summary[key] = list.slice(0, 20);
      summary[key + 'Count'] = list.length;
    }
  }
  const communication = await readCommunicationEvidence(root, warnings);
  if (communication.requirements.length || communication.exchanges.length) summary.communication = communicationSummary(communication);
  summary.warningCount = warnings.length;
  summary.warnings = warnings.sort().slice(0, 10);
  summary.task = saved ? {
    id: saved.id, path: saved.path, stage: saved.stage, status: saved.status,
    owner: excerpt(saved.owner), next: excerpt(saved.next), blocker: excerpt(saved.blocker),
    recovery: saved.recovery, resolution: saved.resolution, closure: saved.closure,
    contextSources: saved.contextSources,
    ...(saved.stage ? {deliveryHold: checkpointHold(saved)} : {}),
    workflow: saved.workflow, checks: saved.checks, candidate: saved.candidate, roadmap: saved.roadmap,
    requirements: saved.requirements, spinHolds: saved.spinHolds,
    roadmapDraft: saved.roadmapDraft, findings: saved.findings,
    handoff: saved.handoff, commit: saved.commit, issue: saved.issue,
  } : null;
  if (saved?.contextDispatch) {
    try {
      const receipt = readContextDispatch(root, saved);
      const {mode, provider, model} = receipt.route;
      summary.contextDispatch = {path: saved.contextDispatch.path, stage: receipt.scope.stage, role: receipt.role,
        mode, provider, model, observedModel: receipt.observedModel ?? null, sourceCount: receipt.sources.length};
    } catch {
      summary.contextDispatch = {path: saved.contextDispatch.path, state: 'unverified'};
    }
  }
  let handoff;
  if (saved?.stage) {
    const sync = checkpointConsistency(root, saved);
    handoff = sync.handoff;
    if (sync.issues.length) {
      summary.syncIssues = sync.issues.slice(0, 10);
      summary.syncIssueCount = sync.issues.length;
    }
    summary.reviewSync = reviewSync(root, saved.id, sync.digest);
  }
  if (handoff) summary.handoff = handoff;
  if (!saved?.workflow) return summary;

  let record;
  try {
    record = repoJson(root, saved.workflow);
    if (record?.task !== saved.id) throw new Error('Workflow receipt belongs to a different task');
    const approved = checkedApproval(root, record, {
      workflow: saved.stage === 'done' ? undefined : saved.workflow,
      inspectHold: !['groom', 'grind', 'plan'].includes(saved.stage),
    });
    summary.approval = {state: 'verified', roadmap: approved.roadmap, plan: approved.plan, base: approved.base};
    const progress = checkpointProgress(root, saved, record, approved, active);
    if (Object.keys(progress).length) summary.progress = progress;
    if (compact) summary.terms = compactTerms(record, approved);
  } catch (error) {
    summary.approval = {state: 'unverified', reason: excerpt(error.message)};
  }
  if (!saved.candidate) return summary;
  if (handoff?.state === 'verified') {
    summary.candidate = {state: 'verified', view: handoff.commit ? 'commit' : 'worktree', commit: handoff.commit};
    return summary;
  }
  const revision = saved.stage === 'handoff' ? saved.commit : undefined;
  if (summary.approval.state !== 'verified' || (!revision && summary.approval.base !== base)) {
    summary.candidate = {state: 'unverified', reason: 'Open the receipt and verify the approved base or exact recorded revision.'};
    return summary;
  }
  try {
    const view = revision ? 'commit' : 'worktree';
    const current = candidate(root, record.inventory, view, {revision, adoptPreexisting: record.plan.adoptPreexisting});
    summary.candidate = {state: current.digest === saved.candidate ? 'current' : 'stale', view, commit: current.commit};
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

export function saveWorkflowCheckpoint(root, task, request, options) {
  return saveTaskCheckpoint(root, task, request,
    (previous, next, promotions, updated) => verifyCheckpointUpdate(root, previous, next, promotions, updated), options);
}

async function main([command, ...args]) {
  if(command==='milestone'){const {milestoneCommand}=await import('./milestone-cli.mjs');return milestoneCommand(worktree(),args);}
  if (command === 'status' && args.length <= 2) return status(...args);
  if (command === 'checkpoint') {
    const compact = args.at(-1) === '--compact';
    const task = compact ? args.slice(0, -1) : args;
    if (task.length > 1 || task[0]?.startsWith('--')) throw new Error('Usage: workflow.mjs checkpoint [TASK_ID] [--compact]');
    const summary = await checkpointSummary(task[0], compact);
    return compact ? compactCheckpoint(summary) : summary;
  }
  if (command === 'save-checkpoint' && args.length === 2) {
    const root = worktree();
    return saveWorkflowCheckpoint(root, args[0], repoJson(root, args[1]));
  }
  if (command === 'proof' && [1, 3].includes(args.length)) return proof(process.cwd(), ...args);
  if (command === 'roadmap-accept' && args.length === 2) {
    const {root} = workspaceGit();
    const result = await saveRoadmapAcceptance(root, args[0], repoJson(root, args[1]));
    const {refreshWorkspaceReview} = await import('./workspace-review.mjs');
    const audit = await auditOperation('Automatic Review audit refresh', () => refreshWorkspaceReview(root));
    return {...result, ...auditFields([...(result.auditWarnings ?? []), ...(audit.auditWarnings ?? [])])};
  }
  if (command === 'plan-approve' && args.length === 2) {
    const {recordPlanApproval} = await import('./review-records.mjs');
    return recordPlanApproval(worktree(), ...args);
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
    verifyRedResult(root, red, base, {normalized: schemaVersion >= 2, strict: schemaVersion >= 3, contract: testRed});
    return {verified: true};
  }
  if (command === 'handoff' && [1,2].includes(args.length)) {
    const receipt=repoJson(root,args[0]);
    if(args.length===2&&args[1]!=='--historical')throw new Error('Use handoff RECEIPT [--historical]');
    if(args[1]!=='--historical'){
      const record=repoJson(root,receipt.workflow);const checkpoint=currentTaskCheckpoint(root,record.task);
      if(record.plan?.requirements&&checkpoint?.stage!=='done'&&!checkpoint?.closure){requireDelivery(checkpoint,'handoff');requireCheckpointBinding(root,record,receipt.workflow,checkpoint);requireCommunication(root,record,checkpoint);}
    }
    return {...checkHandoff(root,receipt),...(args[1]==='--historical'?{historical:true}:{})};
  }
  const [path, evidence, view, revision] = args;
  if (!path) throw new Error('Supply the task evidence record path');
  const record = repoJson(root, path);
  if (command === 'terms' && args.length === 1) {
    const digest = reviewedTermsDigest(root, record);
    if (![5, 6].includes(record.schemaVersion) && record.plan.approval?.termsSha256 !== digest) {
      throw new Error('Use workflow schemaVersion 5 for legacy or schemaVersion 6 for handoff-based new or revised plan terms');
    }
    return {sha256: digest};
  }
  if (command === 'approval' && args.length === 2 && evidence === '--historical') {
    return checkedApproval(root, record);
  }
  if (command === 'approval' && args.length === 1) {
    await requireWritableWorkspace(root);
    const approved = checkedApproval(root, record, {workflow: path});
    if (approved.base !== gitBase(root)) throw new Error('Stale approval for the Git base');
    const summary = {...approved, startingInventory: record.inventory};
    if (record.schemaVersion >= 3) {
      const implementationMap = record.architecture?.implementation !== undefined;
      if (implementationMap) verifyArchitecture(root, record, path, 'implementation');
      const audit = inspectPlanReview(root, record, approved, path);
      return {...summary, implementationMap, ...auditFields(audit.auditWarnings)};
    }
    return summary;
  }
  if (command === 'candidate' && [1, 2, 3].includes(args.length)) {
    return checkedCandidate(root, record, evidence, view, {workflow: path});
  }
  if (command === 'merge-candidate' && args.length === 3) {
    if (record.plan?.endpointKind !== 'merge') throw new Error('The approved endpoint is not a merge');
    const {commit, digest: candidate} = checkedCandidate(root, record, 'commit', evidence, {workflow: path, inspectHold: true});
    return mergeCandidate(root, record, {commit, candidate}, view);
  }
  if (command === 'implementation-exit' && [1, 2].includes(args.length)) return implementationExit(root, record, path, evidence);
  if (command === 'pre-commit' && args.length === 2) {
    return quality(root, record, repoJson(root, evidence), 'index', undefined,
      {workflow: path, preCommit: true, reviewChecksPath: evidence});
  }
  if (command === 'quality' && [2, 3, 4].includes(args.length)) {
    return quality(root, record, repoJson(root, evidence), view, revision, {workflow: path, reviewChecksPath: evidence});
  }
  if (['activate', 'release'].includes(command) && args.length === 1) {
    await requireWritableWorkspace(root);
    return guardrailState(root, path, record, command);
  }
  throw new Error('Usage: workflow.mjs proof|verify-proof|capture|roadmap-accept|plan-approve|terms|approval|candidate|merge-candidate|implementation-exit|pre-commit|quality|handoff|status|checkpoint|save-checkpoint|activate|release');
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const compact = args[0] === 'checkpoint' && args.at(-1) === '--compact';
  main(args).then(result => console.log(JSON.stringify(result, null, compact ? 0 : 2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
