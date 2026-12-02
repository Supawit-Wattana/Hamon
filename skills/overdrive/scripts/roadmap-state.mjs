import { join } from 'node:path';
import { checkRoadmapApproval, embeddedSnapshot, proof, repoJson, repoPath, roadmapSourceModel, verifyProof } from './evidence.mjs';
import { directories, directFile, evidenceEntries, writeReview } from './render-review.mjs';
import { frozenReviewItem, requireReviewItems } from './review-page.mjs';
import { workflowFolder } from './task-checkpoint.mjs';

export const roadmapFolder = '.overdrive/evidence/roadmap-review';

function roadmapGroup(path) {
  const parts = repoPath(path).split('/');
  if (parts.length !== 6 || parts.at(-1) !== 'index.html' || !path.startsWith(roadmapFolder + '/')) {
    throw new Error('Expected a frozen roadmap snapshot path');
  }
  return parts[3];
}

function acceptancePath(roadmap) {
  return roadmapFolder + '/' + roadmapGroup(roadmap.artifact.path) +
    '/' + encodeURIComponent(roadmap.id) + '-approval.json';
}

export function sameRoadmap(left, right) {
  return left?.id === right?.id && left?.artifact?.path === right?.artifact?.path &&
    left?.artifact?.sha256 === right?.artifact?.sha256 && left?.source?.sha256 === right?.source?.sha256;
}

function acceptedRoadmap(root, roadmap) {
  const group = roadmapGroup(roadmap.artifact.path);
  const model = checkRoadmapApproval(root, roadmap);
  if (!Array.isArray(model.tasks) || model.tasks.some(task => typeof task?.id !== 'string' ||
      !Array.isArray(task.dependencies)) || new Set(model.tasks.map(task => task.id)).size !== model.tasks.length) {
    throw new Error('Invalid roadmap tasks');
  }
  return {id: roadmap.artifact.path, group, version: roadmap.id, revisionDate: model.revisionDate,
    nodes: model.tasks, roadmap, model};
}

export function verifyRoadmapAcceptance(root, reference) {
  if (reference?.begin !== undefined || reference?.end !== undefined) {
    throw new Error('Expected a whole-file roadmap acceptance proof');
  }
  const roadmap = JSON.parse(verifyProof(root, reference));
  if (reference.path !== acceptancePath(roadmap)) throw new Error('Unexpected roadmap acceptance path');
  return acceptedRoadmap(root, roadmap);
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
        accepted.set(item.id, item);
        standalone.add(acceptancePath(item.roadmap));
      } catch {
        warnings.push('Unverified roadmap acceptance: ' + path);
      }
    }
  }
  for (const record of records.values()) {
    const road = record?.roadmap;
    if (!road?.artifact?.path || accepted.has(road.artifact.path)) continue;
    try {
      if (standalone.has(acceptancePath(road))) continue;
      const item = acceptedRoadmap(root, road);
      accepted.set(item.id, item);
    } catch { /* Legacy workflow evidence may refer to an unverifiable draft. */ }
  }
  return accepted;
}

export async function saveRoadmapAcceptance(root, artifactPath, approval) {
  roadmapGroup(artifactPath);
  const artifact = proof(root, artifactPath);
  const model = embeddedSnapshot(verifyProof(root, artifact), 'roadmap-data');
  const {by, reference, sha256, artifactSha256} = approval;
  const roadmap = {id: model.version, source: model.sourceProof, artifact, approval: {by, reference, sha256, artifactSha256}};
  acceptedRoadmap(root, roadmap);
  const path = acceptancePath(roadmap);
  const accepted = await readAcceptedRoadmaps(root, await readWorkflowRecords(root), []);
  if ([...accepted.values()].some(item => acceptancePath(item.roadmap) === path && !sameRoadmap(item.roadmap, roadmap))) {
    throw new Error('This roadmap version is already accepted. Propose an amendment with a new version.');
  }
  const filename = join(root, path);
  if (!await directFile(filename)) {
    if (!roadmapSourceModel(root, roadmap.source)) {
      throw new Error('New acceptance requires a canonical overdrive-roadmap block in the roadmap source');
    }
    requireReviewItems(root, frozenReviewItem('roadmap', 'Roadmap round', artifact));
  }
  await writeReview(filename, JSON.stringify(roadmap, null, 2) + '\n');
  return {roadmap, acceptance: proof(root, path)};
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
    const record = records.get(workflow);
    const bound = accepted.get(record?.roadmap?.artifact?.path);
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
