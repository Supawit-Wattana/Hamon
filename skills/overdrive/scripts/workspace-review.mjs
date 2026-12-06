import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { createInfrastructureReview } from '../assets/infrastructure-review.mjs';
import { renderPlanDocument } from '../assets/plan-document.mjs';
import { verifyQualityDecision } from './delivery-evidence.mjs';
import { readDesignEvidence } from './design-evidence.mjs';
import { checkApprovals, designReviewers, embeddedSnapshot, qualitySchedule, readRepoFile, repoJson, repoPath, sha256,
  verifyProof, worktree } from './evidence.mjs';
import { readInfrastructureEvidence } from './infrastructure-evidence.mjs';
import { planReviews } from './plan-evidence.mjs';
import { markCurrentApprovals } from './review-approvals.mjs';
import { directories, directFile, evidenceEntries, reviewJson, writeReview } from './render-review.mjs';
import { verifyQualityEvidence } from './quality-evidence.mjs';
import { governingRoadmap, readAcceptedRoadmaps, readRoadmapDraft, readWorkflowRecords, roadmapOrder,
  roadmapReviewBlocker, verifyRoadmapProgression } from './roadmap-state.mjs';
import { workspaceReviewPath } from './review-page.mjs';
import { newestRevision, noMaterialChanges, withRevisionLock } from './review-revisions.mjs';
import { checkedCandidate, checkHandoff, checkpointConsistency, quality } from './workflow.mjs';
import { isUnfinished, taskCheckpoints } from './task-checkpoint.mjs';
import { worktreeChanges, worktreeFileDiff } from './worktree-changes.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

const views = {roadmap: 'roadmap-review', architecture: 'architecture-review'};
const asset = extension => readFile(new URL('../assets/workspace-review.' + extension, import.meta.url), 'utf8');
const mapAsset = path => readFile(new URL('../assets/' + path, import.meta.url), 'utf8');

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

function orderedRoadmapHistory(roadmap) {
  const groups = [...Map.groupBy(roadmap, item => item.group).values()];
  for (const group of groups) {
    const order = roadmapOrder(group);
    group.sort((a, b) => order?.(a, b) || b.id.localeCompare(a.id, 'en', {numeric: true}));
    const accepted = group.filter(item => item.status === 'Accepted');
    const currentDrafts = new Set();
    for (const item of group) {
      if (item.status !== 'Draft') continue;
      if (accepted.some(road => road.version === item.version || roadmapOrder([road, item])?.(item, road) > 0) ||
          currentDrafts.has(item.version)) {
        item.status = 'Superseded draft';
        item.kind = 'neutral';
      } else {
        currentDrafts.add(item.version);
      }
    }
  }
  return groups.sort(([a], [b]) =>
    Date.parse(b.time) - Date.parse(a.time) || a.group.localeCompare(b.group, 'en')).flat();
}

function knownIds(value, ids) {
  return arrayOf(value, id => ids.has(id)) && new Set(value).size === value.length;
}

function validRoadmap(model) {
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
    arrayOf(model.decisions, item => hasText(item, 'title', 'question', 'owner') && knownIds(item.tasks, ids)) &&
    (model.layers === undefined || (arrayOf(model.layers, Array.isArray) &&
      model.layers.flat().length === ids.size && knownIds(model.layers.flat(), ids))) &&
    (model.scope === undefined || (object(model.scope) && ['in', 'out'].every(key =>
      model.scope[key] === undefined || arrayOf(model.scope[key], text)))) &&
    (model.sourceProof === undefined || (hasText(model.sourceProof, 'path') && digest(model.sourceProof.sha256)));
}

function validArchitecture(model) {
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

function roadmapContent({version, revisionDate, source, sourceProof, layers, paperOnly, ...content}) {
  return {...content, paperOnly: paperOnly === true};
}

export async function saveWorkspaceSnapshot(root, kind, model, output,
  {refresh = true, prepare, canonical = Boolean(prepare), blueprint = false} = {}) {
  let path = relative(root, output).split(sep).join('/');
  if (path === '.overdrive/review' || path.startsWith('.overdrive/review/')) {
    throw new Error('The shared review page is generated from frozen evidence. Choose an evidence path.');
  }
  const directory = '.overdrive/evidence/' + views[kind];
  if (!path.startsWith(directory + '/')) return null;
  const parts = repoPath(path).split('/');
  if (parts.length !== 6 || parts.at(-1) !== 'index.html') {
    throw new Error('Expected ' + directory + '/<scope>/<revision>/index.html');
  }
  await requireWritableWorkspace(root);
  model = JSON.parse(reviewJson(model));
  let folder = parts.slice(0, -1).join('/');
  const scope = parts[3];
  if (kind === 'architecture' && model.task !== scope) throw new Error('Save the architecture snapshot under its task ID');
  const marker = kind + '-data';
  const equivalent = existing => {
    try { return isDeepStrictEqual(embeddedSnapshot(existing, marker), model); }
    catch { return false; }
  };
  const result = await withRevisionLock(root, kind + '/' + scope, async () => {
    const exists = await directories(root, folder) && await directFile(output);
    if (exists && kind === 'roadmap') {
      const bytes = await readFile(output);
      const previous = embeddedSnapshot(bytes, marker);
      if (isDeepStrictEqual(roadmapContent(previous), roadmapContent(model)) &&
          reusableRoadmap(root, {path, model: previous, sha256: sha256(bytes)}, canonical)) {
        return {path, status: isDeepStrictEqual(previous, model) ? 'Reused' : noMaterialChanges, reused: true};
      }
    }
    if (!exists || (blueprint && equivalent(await readFile(output)))) {
      const history = await snapshots(root, kind, [], scope);
      if (kind === 'roadmap') {
        const order = roadmapOrder(history.map(({model}) => model));
        history.sort((a, b) => order?.(a.model, b.model) ||
          (a.model.version === b.model.version ? b.path.localeCompare(a.path, 'en', {numeric: true}) : 0) ||
          newestRevision(a, b));
      }
      const latest = history[0];
      const content = kind === 'roadmap' ? roadmapContent : model => model;
      if (latest && isDeepStrictEqual(content(latest.model), content(model)) &&
          (kind !== 'roadmap' || reusableRoadmap(root, latest, canonical))) {
        return {path: latest.path, status: latest.path === path ? 'Reused' : noMaterialChanges, reused: true};
      }
      if (blueprint && exists && latest) {
        // A blueprint can return to earlier content. Include the intervening revision in its new identity.
        folder = directory + '/' + scope + '/implementation-' + sha256(reviewJson([model, latest.path]));
        path = folder + '/index.html';
        output = join(root, path);
      }
    }
    await prepare?.();
    await directories(root, folder, true);
    await directFile(output);
    const rendered = '<!doctype html>\n<html lang="en"><meta charset="utf-8">\n' +
      '<title>Overdrive review evidence</title>\n<h1>Overdrive review evidence</h1>\n' +
      '<p><a href="../../../../review/index.html#' + kind + '?revision=' + encodeURIComponent(path) +
      '">Open the workspace review</a></p>\n' +
      '<script type="application/json" id="' + marker + '">' + reviewJson(model) + '</script>\n</html>\n';
    const status = await writeReview(output, rendered, {equivalent});
    return {path, status, reused: status === 'Reused'};
  });
  if (refresh) console.log('Workspace review: ' + await refreshWorkspaceReview(root));
  return result;
}

function reusableRoadmap(root, snapshot, requireCanonical) {
  try {
    if (requireCanonical) readRoadmapDraft(root, {path: snapshot.path, sha256: snapshot.sha256});
    else if (snapshot.model.sourceProof) verifyProof(root, snapshot.model.sourceProof);
    return true;
  } catch {
    return false;
  }
}

async function snapshots(root, kind, warnings, group) {
  const base = '.overdrive/evidence/' + views[kind];
  const found = [];
  const scopes = group === undefined ?
    (await evidenceEntries(root, base, warnings)).filter(item => item.isDirectory()).map(item => item.name) : [group];
  for (const scope of scopes) {
    const folder = base + '/' + scope;
    const versions = await evidenceEntries(root, folder, warnings);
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
        if (kind === 'roadmap') {
          qualitySchedule(model);
          designReviewers(model);
        }
        found.push({model, path, scope, version: version.name, time: stat.mtime.toISOString(),
          sha256: sha256(bytes)});
      } catch {
        warnings.push('Unreadable ' + kind + ' evidence: ' + path);
      }
    }
  }
  return found.sort(newestRevision);
}

function projectedSnapshots(snapshots, kind, warnings, project) {
  const result = [];
  for (const snapshot of snapshots) {
    try { result.push(project(snapshot)); }
    catch { warnings.push('Unreadable ' + kind + ' evidence: ' + snapshot.path); }
  }
  return result;
}

function decision(value, digest) {
  return value?.sha256 === digest && text(value.by) && text(value.reference)
    ? value.by + ' · ' + value.reference : undefined;
}

function roadmapView(root, snapshot, accepted) {
  const {model, path, scope, time, sha256: digest} = snapshot;
  const source = model.sourceProof;
  const reviewed = accepted.get(path)?.roadmap;
  const approval = reviewed?.artifact.sha256 === digest ? reviewed : undefined;
  let reviewBlocker;
  if (!approval) {
    reviewBlocker = roadmapReviewBlocker(model);
    if (!reviewBlocker) {
      try { verifyRoadmapProgression(root, readRoadmapDraft(root, {path, sha256: digest})); }
      catch (error) { reviewBlocker = error.message; }
    }
  }
  const tasks = new Map(model.tasks.map(task => [task.id, task]));
  const cards = Array.isArray(model.refinement?.cards) ? model.refinement.cards : [];
  const origins = new Map(cards.flatMap(card => Array.isArray(card?.tasks) ? card.tasks.map(id => [id, text(card.from)]) : []));
  const order = model.layers?.flat() ?? [...tasks.keys()];
  const nodes = order.map(id => tasks.get(id)).map(task => ({id: task.id, name: task.title, summary: task.summary,
    owner: task.owner, priority: task.priority, state: task.status.replace(/^./, char => char.toUpperCase()),
    ...(origins.has(task.id) ? {coarseCard: origins.get(task.id)} : {}),
    ...(Number.isSafeInteger(task.estimateMinutes) ? {estimateMinutes: task.estimateMinutes} : {}),
    checks: task.acceptance, dependencies: task.dependencies, blocker: task.status === 'blocked' ?
      text(task.blocker) || 'Blocked in this roadmap revision.' : undefined}));
  const decisions = model.decisions.map(item => ({...item, impact: text(item.impact), recommendation: text(item.recommendation)}));
  const included = model.scope?.in?.join('\n');
  const excluded = model.scope?.out?.join('\n');
  const outcome = approval ? decision(approval.approval, source.sha256) : 'No matching approval receipt';
  const {approve, quality} = model.gates;
  const roundPrefix = model.version + '-draft-';
  const round = snapshot.version.startsWith(roundPrefix) ? snapshot.version.slice(roundPrefix.length) : undefined;
  return {id: path, version: model.version, group: scope, time: model.revisionDate || time,
    ...(round && /^\d+$/.test(round) ? {round} : {}),
    ...(model.paperOnly === true ? {paperOnly: true} : {}),
    revisionDate: model.revisionDate, label: model.title, nodes, gates: {approve, quality}, reviewReady: !approval && !reviewBlocker,
    ...(reviewBlocker ? {reviewBlocker} : {}),
    status: approval ? 'Accepted' : model.state === 'proposed' ? 'Draft' : 'Approval unverified',
    kind: approval ? 'positive' : 'attention', note: model.summary, decision: outcome,
    source: source ? source.path + ' · ' + source.sha256 : model.source,
    artifact: path + ' · ' + digest,
    review: {outcome: model.summary, out: excluded, endpoint: model.git?.endpoint,
      next: text(model.next), decisions},
    fields: {Scope: included, Outcome: model.summary, Excluded: excluded, 'Git endpoint': model.git?.endpoint,
      Readiness: model.paperOnly ? 'Paper-only' : 'Delivery roadmap', Refines: model.refinement?.from?.path,
      Promotes: model.promotes?.path,
      ...(text(model.mermaid) ? {Mermaid: model.mermaid} : {}),
      Tasks: nodes.map(node => node.id + ' · ' + node.name + ' · ' + node.state +
        '\n' + node.checks.join('\n') + '\nRequires: ' + node.dependencies.join(', ')).join('\n\n'),
      'Approve rules': JSON.stringify(model.gates.approve, null, 2),
      'Quality rules': JSON.stringify(model.gates.quality, null, 2)},
  };
}

function completedHandoff(root, model, records) {
  let recorded = false;
  for (const receipt of records.values()) {
    if (receipt?.workflow !== model.workflow || receipt.candidate !== model.candidate.qualityDigest || !text(receipt.checks)) continue;
    recorded = true;
    try {
      const verified = checkHandoff(root, receipt, new Set(), model.task);
      return {recorded, verified, checks: receipt.checks, qualityDecision: receipt.qualityDecision};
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

function checkProfile(root, check, record, current, metrics) {
  const {id, outcome, reference} = check;
  const saved = JSON.parse(verifyProof(root, check.source));
  if (!hasText(saved, 'result') || !text(reference) ||
      !['id', 'outcome', 'candidate', 'reference'].every(key => saved[key] === check[key]) ||
      (saved.base !== undefined && saved.base !== current.base)) throw new Error('Check proof does not match the reported result.');
  if (outcome === 'passed') {
    verifyQualityEvidence(root, record, current, [check], [id], metrics);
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

function qualityTestCases(root, record, current, checks, metrics) {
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
    if (!current || check.candidate !== current.digest) {
      return {name: id, status: 'Stale', detail: 'The result does not match a verified current candidate for this brief.'};
    }
    if (check.outcome === 'pending') return {name: id, status: 'Pending', detail: 'No final result recorded.'};
    try { return checkProfile(root, check, record, current, metrics); }
    catch (error) { return {name: id, status: 'Unverified', detail: error.message}; }
  });
}

function humanQualityDecision(root, model, record, proof) {
  if (!proof) return {};
  try {
    return {qualityDecision: verifyQualityDecision(root, proof, {
      record, workflow: model.workflow, candidate: model.candidate.qualityDigest,
    })};
  } catch {
    return {qualityDecisionIssue: 'The recorded decision could not be verified (' + proof.path + ').'};
  }
}

function candidateQuality(root, model, record, records, approval, checkpoint, metrics) {
  const {candidate, workflow} = model;
  const handoff = candidate.qualityDigest && approval ? completedHandoff(root, model, records) : {};
  const handoffReference = handoff.verified && (handoff.verified.reference || handoff.verified.commit || handoff.verified.target);
  const handoffStatus = handoffReference ? 'Verified' : handoff.recorded ? 'Unverified' : 'Not recorded';
  const result = {testCases: [], qualityStatus: 'Pending', handoff: handoffReference, handoffStatus};
  if (!workflow || !candidate.qualityDigest) return {...result, verification: 'No workflow candidate linked to this brief.'};
  if (!approval) return {...result, qualityStatus: 'Unverified', verification: 'The approved plan could not be verified.'};

  const matching = checkpoint?.workflow === workflow && checkpoint.candidate === candidate.qualityDigest ? checkpoint : undefined;
  const decision = humanQualityDecision(root, model, record, matching?.qualityDecision || handoff.qualityDecision);
  const checksPath = matching?.checks || handoff.checks || workflow.replace(/\.json$/, '-checks.json');
  const checks = records.get(checksPath);
  let current;
  try { current = candidateForQuality(root, model, record, handoff); } catch { /* Show historical check evidence as stale. */ }
  const testCases = qualityTestCases(root, record, current, checks, metrics);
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
      const verified = quality(root, record, checks, view, current.commit, {workflow, qualityDecision: matching?.qualityDecision});
      if (verified.candidate !== current.digest) throw new Error('Quality evidence applies to a different candidate.');
    } catch (error) {
      return {...details, qualityStatus: decision.qualityDecisionIssue ? 'Checks verified' : details.qualityStatus,
        readiness: 'Not ready for handoff. ' + error.message};
    }
  }
  return {...details, readiness: 'Machine verification passed.',
    qualityStatus: decision.qualityDecision?.outcome === 'approved' ? 'Approved' : 'Checks verified',
    finalQualityVerified: view === 'worktree' || Boolean(current.commit)};
}

function architectureView(root, snapshot, records, roadmap, designById, checkpoints) {
  const {model, path, time, sha256: artifactDigest, version} = snapshot;
  const candidate = model.candidate;
  const implementation = model.phase === 'implementation';
  const record = records.get(model.workflow);
  const matchesPlan = record?.task === model.task && record.plan?.id === model.plan &&
    (!candidate.approvedTerms || record.plan.approval?.termsSha256 === candidate.approvedTerms);
  const linkedRoadmap = matchesPlan ? roadmap.find(road => road.id === record.roadmap?.artifact?.path &&
    road.artifact.endsWith(' · ' + record.roadmap.artifact.sha256)) : undefined;
  let approval, approved;
  if (linkedRoadmap?.status === 'Accepted') {
    try {
      approved = checkApprovals(root, record);
      approval = decision(record.plan.approval, record.plan.source.sha256);
    } catch { /* An unverifiable decision stays unrecorded in the viewer. */ }
  }
  const {verification, ...qualityState} = implementation ? {verification: 'Candidate checks follow implementation.'} :
    candidateQuality(root, model, record, records, approval, checkpoints.get(model.task), approved?.metrics);
  const designProof = candidate.designArtifact ?? approved?.designArtifact;
  const design = designById.get(designProof?.path);
  const matchesDesign = design && approved?.designArtifact?.path === designProof.path &&
    approved.designArtifact.sha256 === designProof.sha256 && design.artifact.endsWith(' · ' + designProof.sha256) &&
    design.task === model.task && design.governingRoadmap === linkedRoadmap?.id;
  const linkedDesign = matchesDesign ? design : undefined;
  const designIssue = designProof && !linkedDesign ? 'The recorded Design revision could not be verified.' : undefined;
  const changes = model.changes.map(({path, status}) => ({path, status: status[0].toUpperCase() + status.slice(1)}));
  const changeByPath = new Map(changes.map(change => [change.path, change.status]));
  const fileProofs = new Map((Array.isArray(candidate.files) ? candidate.files : [])
    .filter(file => digest(file?.sha256)).map(({path, sha256, mode}) => [path, {sha256, mode}]));
  const edges = model.edges;
  const components = new Map(model.nodes.filter(node => node.kind === 'component').map(node => [node.id, node]));
  const designIds = new Set(linkedDesign?.system.nodes.map(node => node.id));
  const mappings = node => {
    if (!candidate.designArtifact || !linkedDesign) return {};
    const inherited = node.designNodes === undefined && node.kind === 'file';
    const refs = node.designNodes ?? components.get(node.component)?.designNodes ?? [];
    const designNodes = refs.filter(id => designIds.has(id));
    return designNodes.length ? {designNodes, designNodesInherited: inherited} : {};
  };
  const nodes = model.nodes.map(node => ({id: node.id, name: node.title, summary: node.summary,
    path: node.kind === 'file' ? node.path : undefined, fileProof: fileProofs.get(node.path),
    state: implementation && node.planned ? 'Planned' : changeByPath.get(node.path),
    component: node.kind === 'file' ? node.component : undefined, checks: [], ...mappings(node),
    relationships: edges.filter(edge => edge.from === node.id || edge.to === node.id),
    dependencies: edges.filter(edge => edge.from === node.id).map(edge => edge.to)}));
  const {handoff} = qualityState;
  const status = implementation ? 'Blueprint' : handoff ? 'Handed off' :
    qualityState.qualityStatus === 'Checks verified' ? 'Passed' : 'Saved candidate';
  const displayVersion = implementation ? version.replace(/^implementation-([a-f0-9]{12})[a-f0-9]{52}$/,
    (_, hash) => 'BLUEPRINT-' + hash.toUpperCase()) : version;
  return {id: path, version: displayVersion, group: model.task, time,
    label: model.title, note: model.summary, phase: model.phase,
    status, kind: handoff || status === 'Passed' ? 'positive' : 'neutral',
    plan: model.plan, task: model.task, base: candidate.base, qualityCandidate: candidate.qualityDigest, workflow: model.workflow,
    approval, nodes, changes, ...qualityState,
    entryPoints: model.entryPoints, governingRoadmap: linkedRoadmap?.id, governingDesign: linkedDesign?.id, designIssue,
    governingPlan: approval ? model.workflow : undefined, planScope: approval ? approved.scope : undefined,
    source: (implementation ? 'Blueprint ' : 'Candidate ') + candidate.digest + ' · Base ' + (candidate.base ?? 'none'),
    artifact: path + ' · ' + artifactDigest,
    fields: {Task: model.task, Plan: model.plan, 'Design revision': linkedDesign?.version, Summary: model.summary, Verification: verification,
      'Git base': candidate.base ?? 'None', 'Git commit': candidate.commit,
      'Entry points': model.entryPoints.join('\n'),
      Files: changes.map(change => change.path + ' · ' + change.status).join('\n'),
      Relationships: edges.map(edge => edge.from + ' → ' + edge.to + ' · ' + edge.label + ' · ' + edge.confidence).join('\n'),
      Coverage: model.coverage.join('\n')},
  };
}

function infrastructureView(root, {delivery, ...snapshot}, records, roadmap, checkpoints, warnings) {
  if (!delivery) return snapshot;
  const {workflow, candidate, base, commit, termsSha256} = delivery;
  const record = records.get(workflow);
  const road = roadmap.find(item => item.status === 'Accepted' && item.id === record?.roadmap?.artifact?.path &&
    item.artifact.endsWith(' · ' + record.roadmap.artifact.sha256));
  let approval, metrics;
  if (road && termsSha256 === record?.plan?.approval?.termsSha256 && record?.inventory?.base === base) {
    try {
      metrics = checkApprovals(root, record).metrics;
      approval = decision(record.plan.approval, record.plan.source.sha256);
    } catch { /* Keep the archived Terraform summary available. */ }
  }
  if (!approval) warnings.push('Infrastructure workflow link could not be verified: ' + snapshot.id);
  const model = {task: record?.task, workflow, candidate: {qualityDigest: candidate, base, commit}};
  const {testCases: workflowChecks, verification, ...qualityState} =
    candidateQuality(root, model, record, records, approval, checkpoints.get(model.task), metrics);
  return {...snapshot, ...qualityState, task: model.task, plan: record?.plan?.id, workflow, approval,
    governingRoadmap: road?.id, governingPlan: approval ? workflow : undefined, qualityCandidate: candidate, workflowChecks,
    fields: {...snapshot.fields, 'Workflow verification': verification}};
}

async function workspaceData(root, changes) {
  const warnings = [];
  const [roads, maps, records, infrastructureSnapshots, checkpoints] = await Promise.all([
    snapshots(root, 'roadmap', warnings), snapshots(root, 'architecture', warnings), readWorkflowRecords(root, warnings),
    readInfrastructureEvidence(root, warnings), taskCheckpoints(root, warnings),
  ]);
  const accepted = await readAcceptedRoadmaps(root, records, warnings);
  const roadmap = orderedRoadmapHistory(projectedSnapshots(roads, 'roadmap', warnings, item => roadmapView(root, item, accepted)));
  const plan = planReviews(root, records, warnings, checkpoints);
  const design = await readDesignEvidence(root, roadmap, warnings);
  const designById = new Map(design.map(item => [item.id, item]));
  const architecture = projectedSnapshots(maps, 'architecture', warnings, item =>
    architectureView(root, item, records, roadmap, designById, checkpoints));
  const infrastructure = infrastructureSnapshots.map(snapshot => infrastructureView(root, snapshot, records, roadmap, checkpoints, warnings));
  markCurrentApprovals({roadmap, plan, design, architecture, infrastructure}, checkpoints, records, warnings, root);
  let guardrail;
  try { guardrail = repoJson(root, '.overdrive/guardrail.json'); }
  catch { /* A workspace may not have an active guardrail session. */ }
  const guarded = checkpoints.get(guardrail?.task)?.closure ? undefined : text(guardrail?.task);
  const inputs = [];
  const inFlight = [];
  const handoffs = new Map();
  const proofDigests = new Map();
  for (const checkpoint of checkpoints.values()) {
    if (!checkpoint.stage) continue;
    const sync = checkpointConsistency(root, checkpoint, {records, proofDigests});
    inputs.push([checkpoint.id, sync.digest]);
    if (sync.handoff) handoffs.set(checkpoint.id, sync.handoff);
    for (const {path, evidence, owner, message} of sync.issues) {
      warnings.push(`${checkpoint.id} · ${message} ${path}${evidence ? ' · ' + evidence : ''} · Owner ${owner}`);
    }
    if (isUnfinished(checkpoint, sync.handoff) && checkpoint.stage !== 'done') inFlight.push(checkpoint);
  }
  const ambiguous = !guarded && inFlight.length > 1;
  if (ambiguous) warnings.push('Multiple unfinished task checkpoints; no current task selected: ' +
    inFlight.map(checkpoint => checkpoint.path).sort().join(', '));
  const activeTask = guarded || (inFlight.length === 1 ? inFlight[0].id : undefined);
  const checkpoint = checkpoints.get(activeTask);
  const boundWorkflow = checkpoint?.workflow || (guarded ? text(guardrail.approval?.record) : undefined);
  const activeMap = activeTask && architecture.find(item => item.task === activeTask &&
    (!boundWorkflow || item.workflow === boundWorkflow) &&
    (!checkpoint || (checkpoint.candidate ? item.qualityCandidate === checkpoint.candidate :
      checkpoint.stage === 'implementation' && item.phase === 'implementation' ||
      checkpoint.schemaVersion < 3 && item.phase !== 'implementation')));
  const selected = governingRoadmap(root, accepted, records, {
    task: activeTask, acceptance: checkpoint?.roadmap, workflow: boundWorkflow,
  }, warnings);
  const governing = roadmap.find(item => item.id === selected?.id && item.status === 'Accepted');
  const currentId = activeTask || (!ambiguous && governing?.nodes.find(node =>
    node.state === 'In-progress' && !checkpoints.get(node.id)?.closure)?.id);
  const task = governing?.nodes.find(node => node.id === currentId);
  const currentMap = activeMap || (!activeTask && currentId &&
    architecture.find(item => item.task === currentId && item.phase !== 'implementation'));
  const currentPlan = checkpoint?.stage === 'plan' ?
    plan.find(item => item.task === currentId && (!governing || item.governingRoadmap === governing.id)) :
    plan.find(item => item.id === boundWorkflow);
  const handoff = handoffs.get(currentId);
  const currentTask = currentId ? {id: currentId, revision: checkpoint?.roadmapDraft?.path ?? (task ? governing.id : undefined),
    plan: currentPlan?.id, architecture: currentMap?.id,
    path: checkpoint?.path, stage: checkpoint?.stage, status: checkpoint?.status,
    owner: checkpoint?.owner, next: checkpoint?.next, blocker: checkpoint?.blocker || task?.blocker,
    ...(checkpoint?.recovery ? {recovery: checkpoint.recovery} : {}),
    ...(handoff ? {handoff: handoff.state === 'verified' ? handoff.reference || handoff.commit || handoff.target : handoff.state} : {}),
    candidate: checkpoint?.candidate, guarded: currentId === guarded} : null;
  return {roadmap, plan, design, architecture, infrastructure, changes, governingRoadmap: governing?.id,
    currentTask, closedTasks: [...checkpoints.values()].filter(task => task.closure).map(task => task.id),
    checkpointInputs: Object.fromEntries(inputs), warnings: [...new Set(warnings)].sort()};
}

export async function refreshWorkspaceReview(root, {onWarnings} = {}) {
  await directories(root, '.overdrive/review', true);
  const output = join(root, workspaceReviewPath);
  await directFile(output);
  const [html, style, client, layout, map, floorplanLicense, elkLicense] = await Promise.all([
    ...['html', 'css', 'js'].map(asset), mapAsset('vendor/elk.bundled.js'), mapAsset('floorplan-map.js'),
    mapAsset('vendor/floorplan-LICENSE.txt'), mapAsset('vendor/elkjs-LICENSE.md'),
  ]);
  // Keep notices with the downloadable HTML, along with the offline map and parser.
  const notices = [
    'Floorplan 0.11.0 viewer source: https://github.com/haydenschmitty/floorplan/blob/94f81b463b7617e06d873ac71323ce71644c8399/skills/floorplan/assets/viewer.html',
    floorplanLicense, 'Unmodified elkjs 0.9.3 source: https://github.com/kieler/elkjs/tree/v0.9.3', elkLicense,
  ].join('\n');
  const script = `/*\n${notices}\n*/\n${layout}\n${map}\nconst infrastructureReview = (${createInfrastructureReview})();\n` +
    `const planDocument = ${renderPlanDocument};\n${client}`;
  const changes = worktreeChanges(root);
  let data = reviewJson(await workspaceData(root, changes));
  // A concurrent writer may have added evidence while this page was being rendered.
  // Reconcile after publishing so the last writer leaves the complete history.
  for (;;) {
    const content = {DATA: data, STYLE: style, SCRIPT: script};
    const rendered = html.replace(/<!-- WORKSPACE_(DATA|STYLE|SCRIPT) -->/g, (_, key) => content[key]);
    await writeReview(output, rendered, {replace: true});
    const updated = await workspaceData(root, changes);
    const refreshed = reviewJson(updated);
    if (refreshed === data) {
      onWarnings?.(updated.warnings);
      return output;
    }
    data = refreshed;
  }
}

export async function serveWorkspaceReview(cwd) {
  const root = worktree(cwd);
  await requireWritableWorkspace(root);
  await refreshWorkspaceReview(root);
  const host = '127.0.0.1';
  const route = '/review/' + randomBytes(16).toString('hex') + '/';
  const changesRoute = route + 'changes.json';
  const diffRoute = route + 'file-diff.json';
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const authority = host + ':' + server.address()?.port;
    const readsDiff = request.url.split('?', 1)[0] === diffRoute;
    if (request.headers.host !== authority ||
        (request.url !== route && request.url !== changesRoute && !readsDiff)) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== 'GET') {
      response.writeHead(405, {Allow: 'GET'}).end();
      return;
    }
    if (request.url === changesRoute || readsDiff) {
      const site = request.headers['sec-fetch-site'];
      const origin = request.headers.origin;
      if ((site && site !== 'same-origin' && site !== 'none') || (origin && origin !== 'http://' + authority)) {
        response.writeHead(403).end();
        return;
      }
      if (readsDiff) {
        try {
          const query = new URLSearchParams(request.url.slice(diffRoute.length + 1));
          const detail = query.size === 1 && await worktreeFileDiff(root, query.get('path'));
          if (!detail) response.writeHead(404).end();
          else response.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'}).end(JSON.stringify(detail));
        } catch {
          response.writeHead(503).end();
        }
      } else {
        const changes = worktreeChanges(root);
        response.writeHead(changes?.files ? 200 : 503, {'Content-Type': 'application/json; charset=utf-8'})
          .end(JSON.stringify(changes));
      }
      return;
    }
    try {
      const page = readRepoFile(root, workspaceReviewPath).toString('utf8').replace('</head>',
        '<meta name="overdrive-live-changes" content="changes.json">' +
        '<meta name="overdrive-live-file-diff" content="file-diff.json"></head>');
      response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}).end(page);
    } catch {
      response.writeHead(503, {'Content-Type': 'text/plain; charset=utf-8'}).end('Workspace review is unavailable.');
    }
  });
  const listening = once(server, 'listening');
  server.listen(0, host);
  await listening;
  return {server, url: `http://${host}:${server.address().port}${route}`};
}

async function main(args) {
  const usage = 'Usage: workspace-review.mjs refresh [--workdir PATH] [--json]\n' +
    '       workspace-review.mjs [--serve]\n' +
    '       workspace-review.mjs update roadmap STREAM ROUND INPUT.json\n' +
    '       workspace-review.mjs update plan INPUT.json\n' +
    '       workspace-review.mjs update checkpoint TASK INPUT.json';
  if (args.length === 0) {
    const root = process.cwd();
    await requireWritableWorkspace(root);
    return refreshWorkspaceReview(root);
  }
  if (args.length === 1 && args[0] === '--serve') return (await serveWorkspaceReview(process.cwd())).url;
  if (args.length === 1 && args[0] === '--help') return usage;
  if (args[0] === 'update') {
    const {updateReviewRecords} = await import('./review-records.mjs');
    return JSON.stringify(await updateReviewRecords(realpathSync(process.cwd()), args.slice(1), usage));
  }
  if (args[0] !== 'refresh') throw new Error(usage);

  const {values} = parseArgs({args: args.slice(1), options: {workdir: {type: 'string'}, json: {type: 'boolean'}}});
  if (values.workdir === '') throw new Error('Supply a directory path for --workdir.');
  const root = realpathSync(values.workdir ?? process.cwd());
  if (!await directories(root, '.overdrive')) {
    throw new Error('No existing .overdrive workspace at ' + root + '. Run Overdrive init first.');
  }
  await requireWritableWorkspace(root);
  let warnings = [];
  const path = await refreshWorkspaceReview(root, {onWarnings: messages => { warnings = messages; }});
  if (values.json) return JSON.stringify({path, warningCount: warnings.length, warnings: warnings.slice(0, 10)});
  if (warnings.length) console.error(`Review refreshed with ${warnings.length} evidence warnings. See Overview.`);
  return path;
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(console.log).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
