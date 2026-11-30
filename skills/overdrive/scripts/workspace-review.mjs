import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInfrastructureReview } from '../assets/infrastructure-review.mjs';
import { checkApprovals, embeddedSnapshot, repoJson, repoPath, sha256, verifyProof } from './evidence.mjs';
import { readInfrastructureEvidence } from './infrastructure-evidence.mjs';
import { directories, directFile, entries, reviewJson, writeReview } from './render-review.mjs';
import { verifyQualityEvidence } from './quality-evidence.mjs';
import { checkedCandidate, checkHandoff, quality } from './workflow.mjs';

const views = {roadmap: 'roadmap-review', architecture: 'architecture-review'};
const entry = '.overdrive/review/index.html';
const asset = extension => readFile(new URL('../assets/workspace-review.' + extension, import.meta.url), 'utf8');

function text(value) {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const arrayOf = (value, valid) => Array.isArray(value) && value.every(valid);
const hasText = (value, ...fields) => object(value) && fields.every(field => text(value[field]));
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const revision = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);

function knownIds(value, ids) {
  return arrayOf(value, id => ids.has(id)) && new Set(value).size === value.length;
}

function validRoadmap(model) {
  if (!hasText(model, 'title', 'summary', 'version', 'source') || !['proposed', 'accepted'].includes(model.state) ||
      !hasText(model.git, 'endpoint') || !object(model.gates) ||
      !['approve', 'quality'].every(gate => model.gates[gate]?.length && arrayOf(model.gates[gate],
        rule => hasText(rule, 'title', 'applies', 'pass', 'evidence', 'decider', 'onFail'))) ||
      !arrayOf(model.tasks, task => hasText(task, 'id', 'title', 'summary', 'status', 'owner', 'priority') &&
        ['proposed', 'ready', 'blocked', 'in-progress', 'done'].includes(task.status) && arrayOf(task.acceptance, text))) return false;
  const ids = new Set(model.tasks.map(task => task.id));
  return ids.size === model.tasks.length && model.tasks.every(task => knownIds(task.dependencies, ids)) &&
    arrayOf(model.decisions, item => hasText(item, 'title', 'question', 'owner') && knownIds(item.tasks, ids)) &&
    (model.layers === undefined || (arrayOf(model.layers, Array.isArray) &&
      model.layers.flat().length === ids.size && knownIds(model.layers.flat(), ids))) &&
    (model.scope === undefined || (object(model.scope) && ['in', 'out'].every(key =>
      model.scope[key] === undefined || arrayOf(model.scope[key], text)))) &&
    (model.sourceProof === undefined || (hasText(model.sourceProof, 'path') && digest(model.sourceProof.sha256)));
}

function validArchitecture(model) {
  if (!hasText(model, 'task', 'plan', 'title', 'summary') || !digest(model.candidate?.digest) ||
      (model.candidate.base !== null && model.candidate.base !== undefined && !revision(model.candidate.base)) ||
      (model.candidate.commit !== undefined && !revision(model.candidate.commit)) ||
      (model.candidate.qualityDigest !== undefined && !digest(model.candidate.qualityDigest)) ||
      (model.workflow !== undefined && !text(model.workflow)) ||
      !arrayOf(model.nodes, node => hasText(node, 'id', 'title', 'summary') &&
        (node.kind === 'component' || (node.kind === 'file' && hasText(node, 'path', 'component')))) ||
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

export async function saveWorkspaceSnapshot(root, kind, model, output) {
  const path = relative(root, output).split(sep).join('/');
  if (path === '.overdrive/review' || path.startsWith('.overdrive/review/')) {
    throw new Error('The shared review page is generated from frozen evidence. Choose an evidence path.');
  }
  const directory = '.overdrive/evidence/' + views[kind];
  if (!path.startsWith(directory + '/')) return null;
  const parts = repoPath(path).split('/');
  if (parts.length !== 6 || parts.at(-1) !== 'index.html') {
    throw new Error('Expected ' + directory + '/<scope>/<revision>/index.html');
  }
  await directories(root, parts.slice(0, -1).join('/'), true);
  await directFile(output);
  const marker = kind + '-data';
  const rendered = '<!doctype html>\n<html lang="en"><meta charset="utf-8">\n' +
    '<title>Overdrive review evidence</title>\n<h1>Overdrive review evidence</h1>\n' +
    '<p><a href="../../../../review/index.html#' + kind + '?revision=' + encodeURIComponent(path) +
    '">Open the workspace review</a></p>\n' +
    '<script type="application/json" id="' + marker + '">' + reviewJson(model) + '</script>\n</html>\n';
  const result = await writeReview(output, rendered, {equivalent: existing => {
    try { return reviewJson(embeddedSnapshot(existing, marker)) === reviewJson(model); }
    catch { return false; }
  }});
  console.log('Workspace review: ' + await refreshWorkspaceReview(root));
  return result;
}

async function snapshots(root, kind, warnings) {
  const base = '.overdrive/evidence/' + views[kind];
  const found = [];
  for (const scope of (await entries(await directories(root, base))).filter(item => item.isDirectory())) {
    const folder = base + '/' + scope.name;
    let versions;
    try { versions = await entries(await directories(root, folder)); }
    catch {
      warnings.push('Unreadable ' + kind + ' evidence directory: ' + folder);
      continue;
    }
    for (const version of versions.filter(item => item.isDirectory())) {
      const path = folder + '/' + version.name + '/index.html';
      try {
        await directories(root, folder + '/' + version.name);
        const filename = join(root, path);
        const stat = await directFile(filename);
        if (!stat) continue;
        const bytes = await readFile(filename);
        const model = embeddedSnapshot(bytes, kind + '-data');
        if (!(kind === 'roadmap' ? validRoadmap(model) : validArchitecture(model))) {
          throw new Error('Missing review data');
        }
        found.push({model, path, scope: scope.name, version: version.name, time: stat.mtime.toISOString(),
          sha256: sha256(bytes)});
      } catch {
        warnings.push('Unreadable ' + kind + ' evidence: ' + path);
      }
    }
  }
  return found.sort((a, b) => b.time.localeCompare(a.time) || b.path.localeCompare(a.path, 'en', {numeric: true}));
}

function projectedSnapshots(snapshots, kind, warnings, project) {
  const result = [];
  for (const snapshot of snapshots) {
    try { result.push(project(snapshot)); }
    catch { warnings.push('Unreadable ' + kind + ' evidence: ' + snapshot.path); }
  }
  return result;
}

const workflowFolder = '.overdrive/evidence/workflow';

async function workflowRecords(root, warnings) {
  const folder = workflowFolder;
  const results = new Map();
  for (const file of await entries(await directories(root, folder))) {
    if (!file.isFile() || !file.name.endsWith('.json')) continue;
    const path = folder + '/' + file.name;
    try { results.set(path, repoJson(root, path)); }
    catch { warnings.push('Unreadable workflow evidence: ' + path); }
  }
  return results;
}

function isWorkflowPath(value) {
  return typeof value === 'string' && value.startsWith(workflowFolder + '/') &&
    /^[^/\\\0\r\n]+\.json$/.test(value.slice(workflowFolder.length + 1));
}

const checkpointStages = ['groom', 'plan', 'implementation', 'review', 'quality', 'handoff', 'done'];
const checkpointStatuses = ['pending', 'in-progress', 'blocked', 'paused', 'done'];

async function taskCheckpoints(root, warnings) {
  const folder = '.overdrive/tasks';
  const result = new Map();
  for (const file of await entries(await directories(root, folder))) {
    if (!file.isFile() || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/.test(file.name)) continue;
    const path = folder + '/' + file.name;
    try {
      const filename = join(root, path);
      if (!await directFile(filename)) continue;
      const body = await readFile(filename, 'utf8');
      const starts = [...body.matchAll(/^```overdrive-checkpoint[ \t]*\r?$/gm)];
      if (!starts.length) continue;
      const block = body.match(/^```overdrive-checkpoint[ \t]*\r?\n([^]*?)^```[ \t]*\r?$/m);
      if (starts.length !== 1 || !block) throw new Error('Expected one complete checkpoint block');
      const saved = JSON.parse(block[1]);
      if (!object(saved) || saved.schemaVersion !== 1 || !checkpointStages.includes(saved.stage) ||
          !checkpointStatuses.includes(saved.status) || !['owner', 'next', 'blocker'].every(key =>
            saved[key] === undefined || text(saved[key])) || !['workflow', 'checks'].every(key =>
            saved[key] === undefined || isWorkflowPath(saved[key])) ||
          (saved.candidate !== undefined && !digest(saved.candidate)) ||
          (saved.qualityDecision !== undefined && (!hasText(saved.qualityDecision, 'path') ||
            !digest(saved.qualityDecision.sha256) || saved.qualityDecision.begin !== undefined ||
            saved.qualityDecision.end !== undefined || !saved.workflow || !saved.candidate))) {
        throw new Error('Invalid or unsupported checkpoint');
      }
      const id = file.name.slice(0, -3);
      result.set(id, {...saved, id, path});
    } catch {
      warnings.push('Unreadable task checkpoint: ' + path);
    }
  }
  return result;
}

function decision(value, digest) {
  return value?.sha256 === digest && text(value.by) && text(value.reference)
    ? value.by + ' · ' + value.reference : undefined;
}

function roadmapView(root, snapshot, records) {
  const {model, path, scope, time, sha256: digest} = snapshot;
  const source = model.sourceProof;
  let sourceCurrent = false;
  try { sourceCurrent = Boolean(source && verifyProof(root, source)); } catch { /* Keep historical evidence visible. */ }
  const approval = [...records.values()].map(record => record?.roadmap).find(road =>
    road?.id === model.version && road.artifact?.path === path && road.artifact.sha256 === digest &&
    road.artifact.begin === undefined && road.artifact.end === undefined &&
    sourceCurrent && ['path', 'sha256', 'begin', 'end'].every(key => road.source?.[key] === source[key]) &&
    road.approval?.artifactSha256 === digest && decision(road.approval, source.sha256));
  const tasks = new Map(model.tasks.map(task => [task.id, task]));
  const order = model.layers?.flat() ?? [...tasks.keys()];
  const nodes = order.map(id => tasks.get(id)).map(task => ({id: task.id, name: task.title, summary: task.summary,
    owner: task.owner, priority: task.priority, state: task.status.replace(/^./, char => char.toUpperCase()),
    checks: task.acceptance, dependencies: task.dependencies, blocker: task.status === 'blocked' ?
      text(task.blocker) || 'Blocked in this roadmap revision.' : undefined}));
  const decisions = model.decisions.map(item => ({...item, impact: text(item.impact), recommendation: text(item.recommendation)}));
  const included = model.scope?.in?.join('\n');
  const excluded = model.scope?.out?.join('\n');
  const outcome = approval ? decision(approval.approval, source.sha256) : 'No matching approval receipt';
  const {approve, quality} = model.gates;
  return {id: path, version: model.version, group: scope, time, label: model.title, nodes, gates: {approve, quality},
    status: approval ? 'Accepted' : model.state === 'proposed' ? 'Draft' : 'Approval unverified',
    kind: approval ? 'positive' : 'attention', note: model.summary, decision: outcome,
    source: source ? source.path + ' · ' + source.sha256 : model.source,
    artifact: path + ' · ' + digest,
    review: {outcome: model.summary, out: excluded, endpoint: model.git?.endpoint,
      next: text(model.next), decisions},
    fields: {Scope: included, Outcome: model.summary, Excluded: excluded, 'Git endpoint': model.git?.endpoint,
      Tasks: nodes.map(node => node.id + ' · ' + node.name + ' · ' + node.state +
        '\n' + node.checks.join('\n') + '\nRequires: ' + node.dependencies.join(', ')).join('\n\n'),
      'Approve rules': JSON.stringify(model.gates.approve, null, 2),
      'Quality rules': JSON.stringify(model.gates.quality, null, 2)},
  };
}

function completedHandoff(root, snapshot, records) {
  const {model} = snapshot;
  let recorded = false;
  for (const receipt of records.values()) {
    if (receipt?.workflow !== model.workflow || receipt.candidate !== model.candidate.qualityDigest || !text(receipt.checks)) continue;
    recorded = true;
    try {
      const verified = checkHandoff(root, receipt, new Set(), model.task);
      return {recorded, verified, checks: receipt.checks};
    } catch { /* A stale handoff is not a completed delivery. */ }
  }
  return {recorded};
}

function candidateForQuality(root, model, record, handoff) {
  const commit = model.candidate.commit ?? handoff.verified?.commit;
  const inspected = checkedCandidate(root, record, commit ? 'commit' : 'worktree', commit);
  if (inspected.digest !== model.candidate.qualityDigest || inspected.base !== model.candidate.base) {
    throw new Error('The saved brief no longer matches the current candidate.');
  }
  return inspected;
}

function checkProfile(root, check, record, current) {
  const {id, outcome, reference} = check;
  const saved = JSON.parse(verifyProof(root, check.source));
  if (!hasText(saved, 'result') || !text(reference) ||
      !['id', 'outcome', 'candidate', 'reference'].every(key => saved[key] === check[key]) ||
      (saved.base !== undefined && saved.base !== current.base)) throw new Error('Check proof does not match the reported result.');
  if (outcome === 'passed') {
    verifyQualityEvidence(root, {...record, quality: {...record.quality, checks: [id]}}, current, [check]);
  } else if (outcome === 'failed') {
    const verifier = record.quality.verifiers?.[id];
    if (saved.reviewer !== undefined) {
      if (!text(saved.reviewer) || ['command', 'exitCode', 'revision'].some(key => saved[key] !== undefined) ||
          (verifier && saved.reviewer !== verifier.reviewer)) throw new Error('Check does not match the approved reviewer.');
    } else if (saved.revision !== undefined) {
      if (new URL(reference).protocol !== 'https:' || saved.command !== undefined || saved.exitCode !== undefined ||
          (verifier && saved.job !== verifier.job) || (current.commit ? saved.revision !== current.commit :
          checkedCandidate(root, record, 'commit', saved.revision).digest !== current.digest)) {
        throw new Error('Check does not match the approved hosted verifier and candidate.');
      }
    } else if (!text(saved.command) || !Number.isInteger(saved.exitCode) || saved.exitCode === 0 ||
        (verifier && saved.command !== verifier.command)) {
      throw new Error('Check does not match the approved command and failing outcome.');
    }
  } else {
    throw new Error('Unknown Quality check outcome.');
  }
  return {name: id, status: outcome === 'passed' ? 'Passed' : 'Failed', detail: saved.result + ' · ' + reference};
}

function qualityTestCases(root, record, current, checks, stale) {
  const byName = new Map();
  for (const check of Array.isArray(checks) ? checks : []) {
    if (text(check?.id)) byName.set(check.id, byName.has(check.id) ? null : check);
  }
  return record.quality.checks.map(id => {
    const check = byName.get(id);
    if (!Array.isArray(checks) && checks !== undefined) {
      return {name: id, status: 'Unverified', detail: 'The saved checks file is not a list of results.'};
    }
    if (check === undefined) return {name: id, status: 'Pending', detail: 'No result recorded.'};
    if (check === null) return {name: id, status: 'Unverified', detail: 'More than one result is recorded for this check.'};
    if (stale || check.candidate !== current?.digest) {
      return {name: id, status: 'Stale', detail: 'The result does not match a verified current candidate for this brief.'};
    }
    if (check.outcome === 'pending') return {name: id, status: 'Pending', detail: 'No final result recorded.'};
    try { return checkProfile(root, check, record, current); }
    catch (error) { return {name: id, status: 'Unverified', detail: error.message}; }
  });
}

function humanQualityDecision(root, model, record, checkpoint) {
  const proof = checkpoint?.qualityDecision;
  if (!proof || checkpoint.workflow !== model.workflow || checkpoint.candidate !== model.candidate.qualityDigest) return {};
  try {
    const saved = JSON.parse(verifyProof(root, proof));
    if (!hasText(saved, 'by', 'reference') || !['approved', 'changes-requested'].includes(saved.outcome) ||
        saved.task !== model.task || saved.workflow !== model.workflow || saved.candidate !== model.candidate.qualityDigest ||
        saved.planSha256 !== record.plan.source.sha256 ||
        saved.termsSha256 !== record.plan.approval.termsSha256) throw new Error('Decision does not match this candidate or plan.');
    return {qualityDecision: {outcome: saved.outcome, by: saved.by, reference: saved.reference}};
  } catch {
    return {qualityDecisionIssue: 'The recorded decision could not be verified (' + proof.path + ').'};
  }
}

function architectureQuality(root, snapshot, record, records, approval, checkpoint) {
  const {model} = snapshot;
  const {candidate, workflow} = model;
  const handoff = candidate.qualityDigest && approval ? completedHandoff(root, snapshot, records) : {};
  const handoffReference = handoff.verified && (handoff.verified.reference || handoff.verified.commit || handoff.verified.target);
  const handoffStatus = handoffReference ? 'Verified' : handoff.recorded ? 'Unverified' : 'Not recorded';
  const result = {testCases: [], qualityStatus: 'Pending', handoff: handoffReference, handoffStatus};
  if (!workflow || !candidate.qualityDigest) return {...result, verification: 'No workflow candidate linked to this brief.'};
  if (!approval) return {...result, qualityStatus: 'Unverified', verification: 'The approved plan could not be verified.'};

  const decision = humanQualityDecision(root, model, record, checkpoint);
  const checkpointChecks = checkpoint?.workflow === workflow && checkpoint.candidate === candidate.qualityDigest ? checkpoint.checks : undefined;
  const checksPath = checkpointChecks || handoff.checks || workflow.replace(/\.json$/, '-checks.json');
  const checks = records.get(checksPath);
  let current;
  try { current = candidateForQuality(root, model, record, handoff); } catch { /* Show historical check evidence as stale. */ }
  const testCases = qualityTestCases(root, record, current, checks, !current);
  const counts = ['Passed', 'Failed', 'Pending', 'Stale', 'Unverified'].map(status =>
    [status, testCases.filter(check => check.status === status).length]);
  const verification = counts.filter(([, count]) => count).map(([status, count]) => count + ' ' + status.toLowerCase()).join(' · ');
  const details = {...result, ...decision, verification, testCases,
    readiness: 'Machine verification needs current passing evidence for every approved check.'};
  if (!current) return {...details, qualityStatus: 'Stale evidence', readiness: 'The saved brief no longer matches a verifiable candidate.'};
  if (decision.qualityDecision?.outcome === 'changes-requested') return {...details, qualityStatus: 'Changes requested'};
  if (testCases.some(check => check.status === 'Failed')) return {...details, qualityStatus: 'Failed'};
  if (testCases.some(check => check.status === 'Stale')) return {...details, qualityStatus: 'Stale evidence'};
  if (testCases.some(check => check.status === 'Unverified')) return {...details, qualityStatus: 'Unverified'};
  if (testCases.some(check => check.status === 'Pending')) return details;
  const view = current.commit ? 'commit' : (record.plan.endpointKind ?? 'worktree') === 'worktree' ? 'worktree' : 'index';
  if (!handoff.verified || checksPath !== handoff.checks) {
    try {
      const verified = quality(root, record, checks, view, current.commit);
      if (verified.candidate !== current.digest) throw new Error('Quality evidence applies to a different candidate.');
    } catch (error) {
      return {...details, readiness: 'Not ready for handoff. ' + error.message};
    }
  }
  return {...details, readiness: 'Machine verification passed.',
    qualityStatus: decision.qualityDecision?.outcome === 'approved' ? 'Approved' : 'Checks verified'};
}

function architectureView(root, snapshot, records, roadmap, checkpoints) {
  const {model, path, scope, time, sha256: digest, version} = snapshot;
  const candidate = model.candidate;
  const record = records.get(model.workflow);
  const linkedRoadmap = roadmap.find(road => road.id === record?.roadmap?.artifact?.path &&
    road.artifact.endsWith(' · ' + record.roadmap.artifact.sha256));
  let approval;
  if (record?.task === model.task && record.plan?.id === model.plan && linkedRoadmap?.status === 'Accepted') {
    try {
      checkApprovals(root, record);
      approval = decision(record.plan.approval, record.plan.source.sha256);
    } catch { /* An unverifiable decision stays unrecorded in the viewer. */ }
  }
  const {verification, ...qualityState} = architectureQuality(root, snapshot, record, records, approval, checkpoints.get(model.task));
  const changes = new Map(model.changes.map(change => [change.path, change.status]));
  const edges = model.edges;
  const nodes = model.nodes.map(node => ({id: node.id, name: node.title, summary: node.summary,
    path: node.kind === 'file' ? node.path : undefined, state: changes.get(node.path),
    component: node.kind === 'file' ? node.component : undefined, checks: [],
    relationships: edges.filter(edge => edge.from === node.id || edge.to === node.id),
    dependencies: edges.filter(edge => edge.from === node.id).map(edge => edge.to)}));
  const {handoff} = qualityState;
  return {id: path, version, group: scope, time, label: model.title, note: model.summary,
    status: handoff ? 'Handed off' : 'Saved candidate', kind: handoff ? 'positive' : 'neutral',
    plan: model.plan, task: model.task, base: candidate.base, qualityCandidate: candidate.qualityDigest, workflow: model.workflow,
    approval, nodes, ...qualityState,
    entryPoints: model.entryPoints, governingRoadmap: linkedRoadmap?.id,
    source: 'Candidate ' + candidate.digest + ' · Base ' + (candidate.base ?? 'none'),
    artifact: path + ' · ' + digest,
    fields: {Task: model.task, Plan: model.plan, Summary: model.summary, Verification: verification,
      Files: model.changes.map(change => change.path + ' · ' + change.status).join('\n'),
      Relationships: edges.map(edge => edge.from + ' → ' + edge.to + ' · ' + edge.label + ' · ' + edge.confidence).join('\n'),
      Coverage: model.coverage.join('\n')},
  };
}

function designTrack(input, track) {
  const nodes = [];
  const fields = [];
  const ids = new Set();
  for (const entry of input?.nodes ?? []) {
    const {id, name, summary, checks, preview, contract} = entry;
    if (![id, name, summary].every(text) || ids.has(id) || !Array.isArray(checks) || !checks.every(text)) {
      throw new Error('Invalid design node');
    }
    if (track === 'frontend' && (!text(preview?.message) || !text(preview?.action)) ||
        track === 'backend' && (!contract || Array.isArray(contract) || typeof contract !== 'object' ||
          !Object.values(contract).every(text))) {
      throw new Error('Invalid screen preview or service contract');
    }
    ids.add(id);
    nodes.push({id, name, summary, checks, ...(track === 'frontend' ? {preview: {message: preview.message,
      action: preview.action, error: preview.error === true}} : {contract})});
    fields.push([id, [name, summary, ...checks,
      ...(track === 'frontend' ? [preview.message, preview.action] :
        Object.entries(contract).map(([key, value]) => key + ': ' + value))].join('\n')]);
  }
  const designDecisions = (input?.decisions ?? []).map(({question, owner, rationale}) => {
    if (![question, owner].every(text)) throw new Error('Invalid design decision');
    return {question, owner, rationale: text(rationale), status: 'Open'};
  });
  return {nodes, fields: Object.fromEntries(fields), designDecisions};
}

async function designViews(root, roadmap, warnings) {
  const base = '.overdrive/evidence/design-review';
  const found = [];
  for (const task of (await entries(await directories(root, base))).filter(item => item.isDirectory())) {
    const folder = base + '/' + task.name;
    for (const file of await entries(await directories(root, folder))) {
      if (!file.isFile() || !file.name.endsWith('.json')) continue;
      const path = folder + '/' + file.name;
      try {
        const filename = join(root, path);
        const stat = await directFile(filename);
        if (!stat) continue;
        const bytes = await readFile(filename);
        const {title, summary, sourceProof, roadmapArtifact, frontend, backend} = JSON.parse(bytes);
        if (![title, summary, sourceProof?.path].every(text) || !/^[0-9a-f]{64}$/.test(sourceProof?.sha256)) {
          throw new Error('Missing design detail');
        }
        let sourceCurrent = false;
        try { sourceCurrent = Boolean(verifyProof(root, sourceProof)); }
        catch { warnings.push('Design source could not be verified: ' + path); }
        const road = roadmap.find(item => item.id === roadmapArtifact);
        found.push({id: path, version: file.name.slice(0, -5), group: task.name, time: stat.mtime.toISOString(),
          label: title, note: summary, status: sourceCurrent ? 'In review' : 'Source unverified',
          kind: 'attention', governingRoadmap: road?.id,
          source: sourceProof.path + ' · ' + sourceProof.sha256, artifact: path + ' · ' + sha256(bytes),
          frontend: designTrack(frontend, 'frontend'), backend: designTrack(backend, 'backend'),
        });
      } catch {
        warnings.push('Unreadable or stale design evidence: ' + path);
      }
    }
  }
  return found.sort((a, b) => b.time.localeCompare(a.time) || b.id.localeCompare(a.id, 'en', {numeric: true}));
}

async function workspaceData(root) {
  const warnings = [];
  const [roads, maps, records, infrastructure, checkpoints] = await Promise.all([
    snapshots(root, 'roadmap', warnings), snapshots(root, 'architecture', warnings), workflowRecords(root, warnings),
    readInfrastructureEvidence(root, warnings), taskCheckpoints(root, warnings),
  ]);
  const roadmap = projectedSnapshots(roads, 'roadmap', warnings, item => roadmapView(root, item, records));
  const architecture = projectedSnapshots(maps, 'architecture', warnings, item =>
    architectureView(root, item, records, roadmap, checkpoints));
  const design = await designViews(root, roadmap, warnings);
  let guarded;
  try { guarded = text(repoJson(root, '.overdrive/guardrail.json').task); }
  catch { /* A workspace may not have an active guardrail session. */ }
  const inFlight = [...checkpoints.values()].filter(checkpoint => checkpoint.status !== 'done' && checkpoint.stage !== 'done');
  const ambiguous = !guarded && inFlight.length > 1;
  if (ambiguous) warnings.push('Multiple unfinished task checkpoints; no current task selected: ' +
    inFlight.map(checkpoint => checkpoint.path).sort().join(', '));
  const activeTask = guarded || (inFlight.length === 1 ? inFlight[0].id : undefined);
  const checkpoint = checkpoints.get(activeTask);
  const activeMap = activeTask && architecture.find(item => item.task === activeTask &&
    (!checkpoint?.workflow || item.workflow === checkpoint.workflow) &&
    (!checkpoint?.candidate || item.qualityCandidate === checkpoint.candidate));
  const record = records.get(checkpoint?.workflow);
  const accepted = roadmap.filter(item => item.status === 'Accepted');
  const governing = accepted.find(item => activeTask === record?.task && item.id === record?.roadmap?.artifact?.path &&
    item.artifact.endsWith(' · ' + record.roadmap.artifact.sha256)) ||
    accepted.find(item => item.id === activeMap?.governingRoadmap) ||
    accepted.find(item => item.nodes.some(node => node.id === activeTask)) || accepted[0];
  const currentId = activeTask || (!ambiguous && governing?.nodes.find(node => node.state === 'In-progress')?.id);
  const task = governing?.nodes.find(node => node.id === currentId);
  const currentMap = activeMap || (!activeTask && currentId && architecture.find(item => item.task === currentId));
  const currentTask = currentId ? {id: currentId, revision: task ? governing.id : undefined,
    architecture: currentMap?.id, path: checkpoint?.path, stage: checkpoint?.stage, status: checkpoint?.status,
    owner: checkpoint?.owner, next: checkpoint?.next, blocker: checkpoint?.blocker || task?.blocker,
    candidate: checkpoint?.candidate, guarded: currentId === guarded} : null;
  return {roadmap, design, architecture, infrastructure, governingRoadmap: governing?.id,
    currentTask, warnings: warnings.sort()};
}

export async function refreshWorkspaceReview(root) {
  await directories(root, '.overdrive/review', true);
  const output = join(root, entry);
  await directFile(output);
  const [html, style, client] = await Promise.all(['html', 'css', 'js'].map(asset));
  // Inline the parser used by the CLI so the generated review works from file://.
  const script = `const infrastructureReview = (${createInfrastructureReview})();\n${client}`;
  let data = reviewJson(await workspaceData(root));
  // A concurrent writer may have added evidence while this page was being rendered.
  // Reconcile after publishing so the last writer leaves the complete history.
  for (;;) {
    const content = {DATA: data, STYLE: style, SCRIPT: script};
    const rendered = html.replace(/<!-- WORKSPACE_(DATA|STYLE|SCRIPT) -->/g, (_, key) => content[key]);
    await writeReview(output, rendered, {replace: true});
    const refreshed = reviewJson(await workspaceData(root));
    if (refreshed === data) return output;
    data = refreshed;
  }
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  refreshWorkspaceReview(process.cwd()).then(console.log).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
