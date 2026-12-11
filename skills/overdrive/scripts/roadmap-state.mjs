import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import {blockingDecisionForTask,legacyRoadmapHold,promotedDecisionTasks} from './decision-triage.mjs';
import {validRoadmap} from './review-models.mjs';
import {verifyRoadmapRequirements} from './requirements-intake.mjs';
import { join } from 'node:path';

import { checkRoadmapApproval, designReviewers, qualitySchedule, embeddedSnapshot, proof, repoJson, repoPath, reviewedRoadmap, roadmapSourceModel,
  roadmapTaskBlocker, verifyProof } from './evidence.mjs';
import { directories, directFile, evidenceEntries, writeReview } from './render-review.mjs';
import { frozenReviewItem, inspectReviewItems } from './review-page.mjs';
import { workflowFolder } from './task-checkpoint.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';
import {roadmapUnits} from './milestone-model.mjs';
import {verifyMilestoneProgression,milestoneBlocker} from './milestone-roadmap.mjs';

export const roadmapFolder = '.hamon/delivery/roadmaps';

export function roadmapGroup(path) {
  path=canonicalWorkspacePath(path);
  const parts = repoPath(path).split('/');
  if (parts.length !== 6 || parts.at(-1) !== 'index.html' || !path.startsWith(roadmapFolder + '/')) {
    throw new Error('Expected a frozen roadmap snapshot path');
  }
  return parts[3];
}

export function readRoadmapDraft(root, artifact) {
  const group = roadmapGroup(artifact?.path);
  const snapshot = embeddedSnapshot(verifyProof(root, artifact), 'roadmap-data');
  const roadmap = {id: snapshot.version, source: snapshot.sourceProof, artifact};
  if (!roadmap.source || !roadmapSourceModel(root, roadmap.source)) {
    throw new Error('A working roadmap requires an exact canonical source and frozen snapshot');
  }
  const model = reviewedRoadmap(root, roadmap);
  return {group, version: roadmap.id, nodes: roadmapUnits(model).map(u=>u.value), model, roadmap};
}

function acceptancePath(roadmap) {
  return roadmapFolder + '/' + roadmapGroup(roadmap.artifact.path) +
    '/' + encodeURIComponent(roadmap.id) + '-approval.json';
}

export function sameRoadmap(left, right) {
  return left?.id === right?.id && canonicalWorkspacePath(left?.artifact?.path) === canonicalWorkspacePath(right?.artifact?.path) &&
    left?.artifact?.sha256 === right?.artifact?.sha256 && left?.source?.sha256 === right?.source?.sha256;
}

function acceptedRoadmap(root, roadmap) {
  const group = roadmapGroup(roadmap.artifact.path);
  const model = checkRoadmapApproval(root, roadmap);
  if (!validRoadmap(model)) throw new Error('Invalid roadmap model');
  qualitySchedule(model);
  designReviewers(model);
  const units=roadmapUnits(model).map(u=>u.value);
  if (!Array.isArray(units) || units.some(task => typeof task?.id !== 'string' ||
      !Array.isArray(task.dependencies)) || new Set(units.map(task => task.id)).size !== units.length) {
    throw new Error('Invalid roadmap tasks');
  }
  return {id: roadmap.artifact.path, group, version: roadmap.id, revisionDate: model.revisionDate,
    nodes: units, roadmap, model};
}

function readRoadmapAcceptance(root, reference) {
  if (reference?.begin !== undefined || reference?.end !== undefined) {
    throw new Error('Expected a whole-file roadmap acceptance proof');
  }
  const roadmap = JSON.parse(verifyProof(root, reference));
  if (canonicalWorkspacePath(reference.path) !== acceptancePath(roadmap)) throw new Error('Unexpected roadmap acceptance path');
  return acceptedRoadmap(root, roadmap);
}

export function verifyRoadmapProgression(root, accepted) {
  if(accepted.model.kind==='milestone-roadmap')return verifyMilestoneProgression(root,accepted);
  const {model, roadmap} = accepted;
  verifyRoadmapRequirements(root, model);
  const stream = accepted.group;
  const priorPaperOnly = reference => {
    const prior = reference?.path?.endsWith('/index.html') ? readRoadmapDraft(root, reference) : readRoadmapAcceptance(root, reference);
    if (prior.group !== (stream ?? roadmapGroup(roadmap.artifact.path)) || prior.version === roadmap.id || prior.model.paperOnly !== true) {
      throw new Error('Roadmap refinement or promotion requires an earlier frozen paper-only revision in the same stream');
    }
    return prior;
  };
  if (model.refinement !== undefined) {
    const {from, cards} = model.refinement ?? {};
    if (model.paperOnly !== true || model.promotes !== undefined || !Array.isArray(cards)) {
      throw new Error('Refinement belongs to an exact paper-only roadmap revision');
    }
    const coarse = priorPaperOnly(from);
    if (!isDeepStrictEqual(model.requirements, coarse.model.requirements)) throw new Error("Refinement must preserve its requirements binding");
    const parents = new Set(coarse.nodes.map(task => task.id));
    const fine = new Set(model.tasks.map(task => task.id));
    for (const card of cards) {
      if (!parents.delete(card?.from) || !Array.isArray(card.tasks) || !card.tasks.length) {
        throw new Error('Refinement must map every coarse card once to at least one exact card');
      }
      for (const id of card.tasks) {
        if (!fine.delete(id)) throw new Error('Refinement must map each exact card once');
      }
    }
    if (parents.size) throw new Error('Refinement must map every coarse card');
    if (fine.size) throw new Error('Refinement must map each exact card to a coarse card');
    for (const task of model.tasks) {
      const waiting = Boolean(blockingDecisionForTask(model, task.id));
      if (task.status !== 'proposed' || (!waiting && (!task.acceptance.length ||
          !Number.isSafeInteger(task.estimateMinutes) || task.estimateMinutes < 1 || task.estimateMinutes > 60))) {
        throw new Error('Exact paper-only card ' + task.id + ' needs proposed status, verifiable criteria, and an estimate of 1–60 minutes when its decisions are settled');
      }
    }
  }
  if (model.promotes !== undefined) {
    if (model.paperOnly === true) throw new Error('Promote an exact paper-only revision into a delivery roadmap');
    const refined = priorPaperOnly(model.promotes);
    if (!refined.model.refinement || !refined.nodes.length) throw new Error('Promotion requires an exact refined paper-only roadmap');
    verifyRoadmapProgression(root, refined);
    if (legacyRoadmapHold(refined.model)) {
      throw new Error('An open roadmap decision affects card readiness. Return to Groom, then Grind a new paper-only revision');
    }
    const tasks = promotedDecisionTasks(refined.model);
    if (!isDeepStrictEqual(model.tasks, tasks) || ['scope', 'gates', 'decisions', 'schemaVersion', 'requirements', 'requirementScope'].some(field =>
      !isDeepStrictEqual(model[field], refined.model[field])) || model.git.endpoint !== refined.model.git.endpoint) {
      throw new Error('Delivery must preserve the exact refined cards, scope, gates, decisions, and Git endpoint');
    }
  }
}

export function roadmapReviewBlocker(model) {
  if(model.kind==='milestone-roadmap'){if(model.paperOnly&&!model.refinement)return 'Refine the milestone roadmap';return model.milestones.some(m=>!milestoneBlocker(model,m.id))?undefined:'No milestone is ready for its next stage';}
  if (model.paperOnly && !model.refinement) return 'Refine the coarse paper-only roadmap in Grind before requesting roadmap review';
  if (legacyRoadmapHold(model)) {
    return 'Resolve open decisions affecting card readiness before requesting roadmap review';
  }
  if (!model.tasks.length || (!model.paperOnly && !model.tasks.some(task => !roadmapTaskBlocker(model, task)))) {
    return 'Roadmap review requires an exact revision ready for the next stage';
  }
}

export function verifyRoadmapAcceptance(root, reference) {
  const accepted = readRoadmapAcceptance(root, reference);
  verifyRoadmapProgression(root, accepted);
  return accepted;
}

export async function readWorkflowRecords(root, warnings) {
  const records = new Map();
  for (const file of await evidenceEntries(root, workflowFolder, warnings)) {
    if (!file.isFile() || !file.name.endsWith('.json')) continue;
    const path = workflowFolder + '/' + file.name;
    try { records.set(path, repoJson(root, path)); }
    catch { warnings?.push('Unreadable workflow evidence: ' + path); }
  }
  return records;
}

export async function readAcceptedRoadmaps(root, records, warnings) {
  const accepted = new Map();
  const standalone = new Set();
  for (const group of await evidenceEntries(root, roadmapFolder, warnings)) {
    if (!group.isDirectory()) continue;
    const folder = roadmapFolder + '/' + group.name;
    for (const file of await evidenceEntries(root, folder, warnings)) {
      if (!file.name.endsWith('-approval.json')) continue;
      const path = folder + '/' + file.name;
      try {
        const item = verifyRoadmapAcceptance(root, proof(root, path));
        accepted.set(canonicalWorkspacePath(item.id), item);
        standalone.add(acceptancePath(item.roadmap));
      } catch {
        warnings.push('Unverified roadmap acceptance: ' + path);
      }
    }
  }
  for (const record of records.values()) {
    const road = record?.roadmap;
    if (!road?.artifact?.path || accepted.has(canonicalWorkspacePath(road.artifact.path))) continue;
    try {
      if (standalone.has(acceptancePath(road))) continue;
      const item = acceptedRoadmap(root, road);
      verifyRoadmapProgression(root, item);
      accepted.set(canonicalWorkspacePath(item.id), item);
    } catch { /* Legacy workflow evidence may refer to an unverifiable draft. */ }
  }
  return accepted;
}

export async function saveRoadmapAcceptance(root, artifactPath, approval) {
  await requireWritableWorkspace(root);
  roadmapGroup(artifactPath);
  const artifact = proof(root, artifactPath);
  const model = embeddedSnapshot(verifyProof(root, artifact), 'roadmap-data');
  if(model.kind==='milestone-roadmap')await requireWritableWorkspace(root,{unitKind:'milestone'});
  const {by, reference, sha256, artifactSha256} = approval;
  const roadmap = {id: model.version, source: model.sourceProof, artifact, approval: {by, reference, sha256, artifactSha256}};
  verifyRoadmapProgression(root, acceptedRoadmap(root, roadmap));
  const path = acceptancePath(roadmap);
  const accepted = await readAcceptedRoadmaps(root, await readWorkflowRecords(root), []);
  if ([...accepted.values()].some(item => acceptancePath(item.roadmap) === path && !sameRoadmap(item.roadmap, roadmap))) {
    throw new Error('This roadmap version is already accepted. Propose an amendment with a new version.');
  }
  const filename = workspaceJoin(root, path);
  let auditWarnings = [];
  if (!await directFile(filename)) {
    const blocker = roadmapReviewBlocker(model);
    if (blocker) throw new Error(blocker);
    if (!roadmapSourceModel(root, roadmap.source)) {
      throw new Error('New acceptance requires a canonical JSON roadmap source or an overdrive-roadmap block');
    }
    auditWarnings = inspectReviewItems(root, frozenReviewItem('roadmap', 'Roadmap round', artifact)).auditWarnings;
  }
  await writeReview(filename, JSON.stringify(roadmap, null, 2) + '\n');
  return {roadmap, acceptance: proof(root, path), ...(auditWarnings.length ? {auditWarnings} : {})};
}

export function roadmapOrder(revisions) {
  if (revisions.every(item => /^R\d+(?:-[0-9A-F]{12})?$/i.test(item.version))) {
    return (a, b) => b.version.split('-', 1)[0].localeCompare(a.version.split('-', 1)[0], 'en',
      {numeric: true, sensitivity: 'base'});
  }
  if (revisions.every(item => item.revisionDate)) {
    return (a, b) => Date.parse(b.revisionDate) - Date.parse(a.revisionDate);
  }
  return null;
}

export function governingRoadmap(root, accepted, records, {task, acceptance, workflow}, warnings) {
  if (acceptance) {
    try { return verifyRoadmapAcceptance(root, acceptance); }
    catch (error) {
      warnings.push('The task has no verified roadmap acceptance: ' + error.message);
      return undefined;
    }
  }
  if (workflow) {
    const record = records.get(canonicalWorkspacePath(workflow));
    const bound = accepted.get(canonicalWorkspacePath(record?.roadmap?.artifact?.path));
    if (task === record?.task && bound && sameRoadmap(record.roadmap, bound.roadmap)) return bound;
    warnings.push('The task has no verified governing roadmap in ' + workflow + '.');
    return undefined;
  }
  const eligible = [...accepted.values()].filter(item => !task || item.nodes.some(node => node.id === task));
  if (eligible.length <= 1) return eligible[0];
  if (new Set(eligible.map(item => item.group)).size > 1) {
    warnings.push('Multiple accepted roadmap streams; no governing roadmap selected.');
    return undefined;
  }
  const order = roadmapOrder(eligible);
  if (order) eligible.sort(order);
  if (!order || order(eligible[0], eligible[1]) === 0) {
    warnings.push('Accepted roadmap revision order is ambiguous for ' + eligible[0].group + '.');
    return undefined;
  }
  return eligible[0];
}
