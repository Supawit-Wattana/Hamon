import {decisionTriage} from './decision-triage.mjs';
import {validateMilestoneRoadmap} from './milestone-model.mjs';
// Validate the cited record independently of its generated audit projection.
function text(value) {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const arrayOf = (value, valid) => Array.isArray(value) && value.every(valid);
const hasText = (value, ...fields) => object(value) && fields.every(field => text(value[field]));
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const revision = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);

export function validRoadmapDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, value.length) === value;
}

function knownIds(value, ids) {
  return arrayOf(value, id => ids.has(id)) && new Set(value).size === value.length;
}

function validDecisionTriage(decision) {
  try { decisionTriage(decision, {legacyBlocking:Boolean(decision.tasks?.length)}); return true; }
  catch { return false; }
}

export function validRoadmap(model) {
  if(model?.kind==='milestone-roadmap'){try{validateMilestoneRoadmap(model);return true;}catch{return false;}}
  if (!hasText(model, 'title', 'summary', 'version', 'source') || !['proposed', 'accepted'].includes(model.state) ||
      (model.revisionDate !== undefined && !validRoadmapDate(model.revisionDate)) ||
      (model.paperOnly !== undefined && typeof model.paperOnly !== 'boolean') ||
      !hasText(model.git, 'endpoint') || !object(model.gates) ||
      !['approve', 'quality'].every(gate => model.gates[gate]?.length && arrayOf(model.gates[gate],
        rule => hasText(rule, 'title', 'applies', 'pass', 'evidence', 'decider', 'onFail'))) ||
      !arrayOf(model.tasks, task => hasText(task, 'id', 'title', 'summary', 'status', 'owner', 'priority') &&
        ['proposed', 'ready', 'blocked', 'in-progress', 'done'].includes(task.status) && arrayOf(task.acceptance, text))) return false;
  const ids = new Set(model.tasks.map(task => task.id));
  return ids.size === model.tasks.length && model.tasks.every(task => knownIds(task.dependencies, ids)) &&
    arrayOf(model.decisions, item => hasText(item, 'title', 'question', 'owner') && knownIds(item.tasks, ids) && validDecisionTriage(item)) &&
    (model.layers === undefined || (arrayOf(model.layers, Array.isArray) &&
      model.layers.flat().length === ids.size && knownIds(model.layers.flat(), ids))) &&
    (model.scope === undefined || (object(model.scope) && ['in', 'out'].every(key =>
      model.scope[key] === undefined || arrayOf(model.scope[key], text)))) &&
    (model.sourceProof === undefined || (hasText(model.sourceProof, 'path') && digest(model.sourceProof.sha256)));
}

export function validArchitecture(model) {
  if (!hasText(model, 'task', 'plan', 'title', 'summary') || !digest(model.candidate?.digest) ||
      (model.phase !== undefined && (model.phase !== 'implementation' || !text(model.workflow) ||
        !digest(model.candidate.approvedTerms) || model.candidate.qualityDigest !== undefined ||
        model.candidate.commit !== undefined)) ||
      (model.candidate.base !== null && model.candidate.base !== undefined && !revision(model.candidate.base)) ||
      (model.candidate.commit !== undefined && !revision(model.candidate.commit)) ||
      (model.candidate.qualityDigest !== undefined && !digest(model.candidate.qualityDigest)) ||
      (model.candidate.designArtifact !== undefined &&
        (!hasText(model.candidate.designArtifact, 'path') || !digest(model.candidate.designArtifact.sha256))) ||
      (model.workflow !== undefined && !text(model.workflow)) ||
      !arrayOf(model.nodes, node => hasText(node, 'id', 'title', 'summary') &&
        (node.kind === 'component' || (node.kind === 'file' && hasText(node, 'path', 'component'))) &&
        (node.designNodes === undefined ||
          (arrayOf(node.designNodes, text) && new Set(node.designNodes).size === node.designNodes.length))) ||
      !arrayOf(model.changes, change => hasText(change, 'path') && ['added', 'modified', 'deleted'].includes(change.status)) ||
      !arrayOf(model.coverage, text)) return false;
  const ids = new Set(model.nodes.map(node => node.id));
  const components = new Set(model.nodes.filter(node => node.kind === 'component').map(node => node.id));
  return ids.size === model.nodes.length && components.size > 0 &&
    model.nodes.every(node => node.kind === 'component' || components.has(node.component)) &&
    arrayOf(model.entryPoints, id => ids.has(id)) && arrayOf(model.edges, edge => hasText(edge, 'from', 'to', 'label', 'confidence') &&
      ids.has(edge.from) && ids.has(edge.to) && ['confirmed', 'unverified'].includes(edge.confidence) &&
      (edge.source === undefined ? edge.confidence !== 'confirmed' :
        hasText(edge.source, 'path') && Number.isSafeInteger(edge.source.line) && edge.source.line > 0));
}

