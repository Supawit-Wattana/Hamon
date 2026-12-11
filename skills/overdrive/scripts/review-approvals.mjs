import {canonicalWorkspacePath} from './workspace-paths.mjs';
import { repoJson, verifyProof } from './evidence.mjs';

const selectionPath = '.hamon/evidence/review-approval-selections.json';

function sole(items) {
  return items.length === 1 ? items[0] : undefined;
}

function latestNumbered(items, prefix) {
  const pattern = new RegExp(`^${prefix}(\\d+)(?:-[0-9a-f]{12})?$`, 'i');
  const versions = items.map(item => pattern.exec(item.version)?.[1]);
  if (versions.some(version => version === undefined)) return undefined;
  const numbered = Map.groupBy(items, (_, index) => BigInt(versions[index]));
  const latest = [...numbered.keys()].reduce((highest, version) => version > highest ? version : highest);
  return sole(numbered.get(latest));
}

function savedSelections(root, warnings) {
  if (!root) return [];
  try {
    const selections = repoJson(root, selectionPath);
    if (!Array.isArray(selections)) throw new Error('Expected a list of approval selections');
    return selections;
  } catch (error) {
    if (error.code !== 'ENOENT') warnings.push('Unreadable Review approval selections: ' + selectionPath);
    return [];
  }
}

function verifiedSelection(root, selections, tab, group, items) {
  const entry = sole(selections.filter(record => record?.tab === tab && record.group === group));
  const selected = items.find(item => canonicalWorkspacePath(item.id) === canonicalWorkspacePath(entry?.revision));
  if (!selected || !['by', 'reference'].every(key => typeof entry[key] === 'string' && entry[key].trim()) ||
      !Array.isArray(entry.candidates) || entry.candidates.length !== items.length) return undefined;
  const proofs = new Map(entry.candidates.map(item => [canonicalWorkspacePath(item?.path), item?.sha256]));
  try {
    for (const {id: path} of items) verifyProof(root, {path, sha256: proofs.get(canonicalWorkspacePath(path))});
  } catch {
    return undefined;
  }
  return selected;
}

function recordGroupApprovals(tab, snapshots, verified, choose, resolve, warnings) {
  for (const [group, items] of Map.groupBy(snapshots.filter(verified), item => item.group)) {
    const delivery = items.filter(item => !item.paperOnly);
    const current = delivery.length < 2 ? delivery[0] : choose(delivery) ?? resolve(tab, group, delivery);
    for (const item of items) {
      item.approvalState = item.paperOnly ? 'paper-only' : item === current ? 'current' : current ? 'previous' : 'conflict';
    }
    if (!current && delivery.length > 1) {
      warnings.push(`${tab} approval needs reconciliation for ${group}. Workspace owner to resolve the current revision: ` +
        delivery.map(item => item.id).sort().join(', '));
    }
  }
}

function checkpointCandidate(items, checkpoints) {
  return items.filter(item => {
    const saved = checkpoints.get(item.task);
    return item.workflow && item.qualityCandidate && canonicalWorkspacePath(saved?.workflow) === canonicalWorkspacePath(item.workflow) &&
      saved.candidate === item.qualityCandidate;
  });
}

export function markCurrentApprovals({roadmap, plan, design, architecture, infrastructure}, checkpoints, records, warnings, root) {
  const selections = savedSelections(root, warnings);
  const resolve = (tab, group, items) => verifiedSelection(root, selections, tab, group, items);
  recordGroupApprovals('Roadmap', roadmap, item => item.status === 'Accepted', items => latestNumbered(items, 'R'), resolve, warnings);
  recordGroupApprovals('Plan', plan, item => item.status === 'Approved', items => {
    const workflow = checkpoints.get(items[0].task)?.workflow;
    return items.find(item => canonicalWorkspacePath(item.id) === canonicalWorkspacePath(workflow)) ?? latestNumbered(items, 'P');
  }, resolve, warnings);

  const currentPlans = new Map(plan.filter(item => item.approvalState === 'current').map(item => [item.task, item]));
  recordGroupApprovals('Design', design, item => item.status === 'Approved', items => {
    const proof = currentPlans.get(items[0].task)?.designArtifact;
    return latestNumbered(items, 'D') ?? items.find(item => canonicalWorkspacePath(proof?.path) === canonicalWorkspacePath(item.id) &&
      canonicalWorkspacePath(item.artifact) === canonicalWorkspacePath(proof.path + ' · ' + proof.sha256));
  }, resolve, warnings);

  recordGroupApprovals('Architecture', architecture, item => item.finalQualityVerified === true, items => {
    const matching = checkpointCandidate(items, checkpoints);
    const proof = records.get(canonicalWorkspacePath(matching[0]?.workflow))?.architecture?.candidate;
    return proof ? matching.find(item => canonicalWorkspacePath(item.id) === canonicalWorkspacePath(proof.path) && canonicalWorkspacePath(item.artifact) === canonicalWorkspacePath(proof.path + ' · ' + proof.sha256)) :
      sole(matching);
  }, resolve, warnings);
  recordGroupApprovals('Infrastructure', infrastructure, item => item.finalQualityVerified === true,
    items => sole(checkpointCandidate(items, checkpoints)), resolve, warnings);
}
