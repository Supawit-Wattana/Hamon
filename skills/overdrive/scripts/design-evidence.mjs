import {storageRelative, canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { architectureDecisions, designDecision, designReviewers, designTraces, embeddedSnapshot, frozenDesign, proof, repoPath, sha256,
  verifyProof } from './evidence.mjs';
import { directories, directFile, evidenceEntries, reviewJson, writeReview } from './render-review.mjs';
import { frozenReviewItem, inspectReviewItems, auditOperation } from './review-page.mjs';
import { latestJsonRevision, noMaterialChanges, withRevisionLock } from './review-revisions.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

const storage = '.hamon/evidence/design-review';
const safeName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const text = value => typeof value === 'string' && value.trim();
const arrayOf = (value, valid) => Array.isArray(value) && value.every(valid);
const textFields = value => value && !Array.isArray(value) && typeof value === 'object' && Object.values(value).every(text);
const testTypes = new Set(['unit', 'integration', 'regression', 'e2e']);

function designFlows(flows, nodes, edges) {
  if (flows === undefined) return [];
  if (!Array.isArray(flows)) throw new Error('System Design flows must be a list');
  const names = new Set();
  const ids = new Set(nodes.map(node => node.id));
  const links = Map.groupBy(edges, edge => JSON.stringify([edge.from, edge.to]));
  return flows.map(flow => {
    const {name, steps, via} = flow ?? {};
    if (!text(name) || names.has(name.trim()) || !arrayOf(steps, id => ids.has(id)) || !steps.length ||
        (via !== undefined && (!arrayOf(via, text) || via.length !== steps.length - 1))) {
      throw new Error('System Design flow needs a unique name and ordered node IDs');
    }
    names.add(name.trim());
    const connections = steps.slice(1).map((to, index) => {
      const candidates = links.get(JSON.stringify([steps[index], to])) ?? [];
      const matches = via ? candidates.filter(edge => edge.label === via[index]) : candidates;
      if (matches.length !== 1) throw new Error('System Design flow connection is missing or ambiguous: ' + name +
        ' · ' + steps[index] + ' → ' + to);
      return matches[0].label;
    });
    return {name: name.trim(), steps, connections};
  });
}

function designTrack(input, track) {
  const nodes = [];
  const fields = new Map();
  for (const {id, name, summary, checks, preview, contract, details} of input?.nodes ?? []) {
    if (![id, name, summary].every(text) || fields.has(id) || !arrayOf(checks, text)) {
      throw new Error('Invalid design node');
    }
    if (track === 'frontend' && (!text(preview?.message) || !text(preview?.action)) ||
        track === 'backend' && !textFields(contract) ||
        track === 'system' && details !== undefined && !textFields(details)) {
      throw new Error('Invalid screen preview, service contract, or system details');
    }
    const content = track === 'frontend' ? {preview: {message: preview.message,
      action: preview.action, error: preview.error === true}} : track === 'backend' ? {contract} : {details: details ?? {}};
    nodes.push({id, name, summary, checks, ...content});
    const information = content.preview ? [preview.message, preview.action, ...(content.preview.error ? ['Error state'] : [])] :
      Object.entries(content.contract ?? content.details).map(([key, value]) => key + ': ' + value);
    fields.set(id, [name, summary, ...checks, ...information].join('\n'));
  }
  const designDecisions = (input?.decisions ?? []).map(({question, owner, rationale}) => {
    if (![question, owner].every(text)) throw new Error('Invalid design decision');
    return {question, owner, rationale: text(rationale) || undefined, status: 'Open'};
  });
  const edges = input?.edges ?? [];
  if (!arrayOf(edges, edge => text(edge?.label) && fields.has(edge.from) && fields.has(edge.to))) {
    throw new Error('Invalid design connection');
  }
  const connections = edges.map(({from, to, label, contract}) => {
    if (track !== 'system' || contract === undefined) return {from, to, label};
    if (!textFields(contract)) throw new Error('Invalid System Design data contract for ' + label);
    return Object.keys(contract).length ? {from, to, label, contract} : {from, to, label};
  });
  for (const {from, to, label, contract} of connections) {
    const lines = Object.entries(contract ?? {}).map(([name, value]) => '  ' + name + ': ' + value);
    fields.set(from, [fields.get(from), label + ' → ' + to, ...lines].join('\n'));
  }
  return {nodes, fields: Object.fromEntries(fields), designDecisions, edges: connections,
    ...(track === 'system' ? {flows: designFlows(input?.flows, nodes, connections)} : {})};
}

function testSuiteDesign(input) {
  if (input === undefined) return undefined;
  if (!Array.isArray(input) || !input.length) throw new Error('Test suite design needs at least one suite');
  const suiteIds = new Set();
  const caseIds = new Set();
  const scenarioIds = new Set();
  const validId = (id, ids) => typeof id === 'string' && safeName.test(id) && !ids.has(id);
  const validSetup = value => value === undefined || text(value);
  function testItems(input, kind, ids) {
    if (!Array.isArray(input)) throw new Error('Expected a list of test ' + kind + 's');
    return input.map(item => {
      const {id, name, setup, action, expected, types} = item ?? {};
      if (!validId(id, ids) || ![name, action, expected].every(text) || !validSetup(setup)) {
        throw new Error('Test ' + kind + ' needs a distinct ID, name, action, and expected result');
      }
      if (types !== undefined && (!arrayOf(types, type => testTypes.has(type)) || new Set(types).size !== types.length)) {
        throw new Error('Use distinct test types (unit, integration, regression, e2e) for ' + id);
      }
      ids.add(id);
      return {id, name, setup, action, expected, types};
    });
  }
  const suites = input.map(suite => {
    const {id, name, layer, setup, verifier, cases = [], scenarios = []} = suite ?? {};
    if (!validId(id, suiteIds) || ![name, layer, verifier].every(text) || !validSetup(setup)) {
      throw new Error('Test suite needs a distinct ID, name, layer, and verifier');
    }
    suiteIds.add(id);
    const caseList = testItems(cases, 'case', caseIds);
    const scenarioList = testItems(scenarios, 'scenario', scenarioIds)
      .map((scenario, index) => ({...scenario, cases: scenarios[index].cases}));
    if (!caseList.length && !scenarioList.length) throw new Error('Test suite needs a case or scenario: ' + id);
    return {id, name, layer, setup, verifier, cases: caseList, scenarios: scenarioList};
  });
  for (const {scenarios} of suites) {
    for (const scenario of scenarios) {
      if (scenario.cases !== undefined && (!arrayOf(scenario.cases, id => caseIds.has(id)) ||
          new Set(scenario.cases).size !== scenario.cases.length)) {
        throw new Error('Test scenario must link to distinct saved case IDs: ' + scenario.id);
      }
    }
  }
  return suites;
}

function validatedDesign({title, summary, sourceProof, roadmapArtifact, frontend, backend, system, testSuites}) {
  if (![title, summary, sourceProof?.path].every(text) || !isDigest(sourceProof?.sha256)) {
    throw new Error('Missing design detail or source proof');
  }
  return {title, summary, sourceProof, roadmapArtifact, testSuites: testSuiteDesign(testSuites),
    frontend: designTrack(frontend, 'frontend'), backend: designTrack(backend, 'backend'), system: designTrack(system, 'system')};
}

async function savedDecision(root, folder, revision, hash) {
  const decisions = await directories(root, folder + '/decisions');
  if (!decisions) return undefined;
  const path = join(decisions, revision + '.json');
  if (await directFile(path)) return designDecision(JSON.parse(await readFile(path)), hash);
}

function projectedDesignDecision(decision, road, task) {
  if (!decision) return {status: 'In review'};
  const reviewer = road ? designReviewers({gates: road.gates, tasks: road.nodes}).get(task) : undefined;
  const outcome = decision.outcome === 'approved' ? 'Approved' : 'Changes requested';
  const label = [outcome, decision.by, decision.reference].join(' · ');
  if (reviewer !== undefined && decision.by !== reviewer) {
    return {status: 'Reviewer mismatch', decision: label, decisionIssue: 'This task requires a Design decision from ' + reviewer + '.'};
  }
  if (outcome === 'Approved' && (reviewer === undefined || road.status !== 'Accepted')) {
    return {status: 'Decision recorded', decision: label, decisionIssue: 'The governing roadmap has no accepted Design approval rule for this task.'};
  }
  return {status: outcome, decision: label};
}

export async function readDesignEvidence(root, roadmap, warnings) {
  const found = [];
  for (const task of (await evidenceEntries(root, storage, warnings)).filter(item => item.isDirectory() && safeName.test(item.name))) {
    const folder = storage + '/' + task.name;
    for (const file of await evidenceEntries(root, folder, warnings)) {
      const revision = file.name.slice(0, -5);
      if (!file.isFile() || !file.name.endsWith('.json') || !safeName.test(revision)) continue;
      const path = storageRelative(root, folder + '/' + file.name);
      try {
        const filename = workspaceJoin(root, path);
        const stat = await directFile(filename);
        if (!stat) continue;
        const bytes = await readFile(filename);
        const data = JSON.parse(bytes);
        const saved = data.snapshotSha256 === undefined && data.design === undefined ? null : frozenDesign(data, task.name, revision);
        const design = saved?.design ?? data;
        const {title, summary, sourceProof, roadmapArtifact, testSuites, ...tracks} = validatedDesign(design);
        let sourceCurrent = false;
        try { sourceCurrent = Boolean(verifyProof(root, sourceProof)); }
        catch { warnings.push('Design source could not be verified: ' + path); }
        const artifactSha256 = sha256(bytes);
        let decision;
        if (saved) {
          try { decision = await savedDecision(root, folder, revision, artifactSha256); }
          catch { warnings.push('Design review decision could not be verified: ' + path); }
        }
        const roadmapSha256 = saved?.design.roadmapSha256;
        const road = roadmap.find(item => canonicalWorkspacePath(item.id) === canonicalWorkspacePath(roadmapArtifact) &&
          (roadmapSha256 === undefined || item.artifact.endsWith(' · ' + roadmapSha256)));
        const review = projectedDesignDecision(decision, road, task.name);
        const criteria = road?.nodes.find(node => node.id === task.name)?.checks ?? [];
        let traceability = [];
        let traceIssue;
        let decisions;
        let decisionIssue;
        if (saved && design.architectureDecisions !== undefined) {
          try {
            if (!road?.nodes.some(node => node.id === task.name)) throw new Error('Architecture decisions need their governing roadmap task');
            decisions = architectureDecisions(root, design);
          } catch (error) {
            decisionIssue = error.message;
            warnings.push('Architecture decision evidence: ' + path + ' · ' + decisionIssue);
          }
        }
        if (design.traceability !== undefined) {
          try {
            const tracedRoadmap = road && {gates: road.gates, tasks: [{id: task.name, acceptance: criteria}]};
            traceability = designTraces(design, tracedRoadmap, task.name);
          } catch (error) {
            traceIssue = error.message;
          }
        }
        const status = !sourceCurrent ? 'Source unverified' : !saved ? 'Legacy evidence' :
          traceIssue ? 'Trace unverified' : decisionIssue ? 'Decision links unverified' : review.status;
        found.push({id: path, version: revision, group: task.name, time: saved?.recordedAt ?? stat.mtime.toISOString(),
          label: title, note: summary, status, kind: status === 'Approved' ? 'positive' : 'attention',
          governingRoadmap: road?.id, task: task.name,
          source: sourceProof.path + ' · ' + sourceProof.sha256, artifact: path + ' · ' + artifactSha256,
          decision: review.decision, decisionIssue: sourceCurrent ? decisionIssue ?? review.decisionIssue : 'The Design source could not be verified.',
          architectureDecisions: decisions,
          testSuites, traceability, traceIssue, untracedCriteria: criteria.filter(criterion =>
            !traceability.some(row => row.criterion === criterion)), ...tracks});
      } catch {
        warnings.push('Unreadable or changed design evidence: ' + path);
      }
    }
  }
  return found.sort((a, b) => b.time.localeCompare(a.time) || b.id.localeCompare(a.id, 'en', {numeric: true}));
}

function designContent(design) {
  const {sourceProof: {path, ...source}, title, summary, roadmapArtifact, testSuites, ...tracks} = validatedDesign(design);
  return {title, summary, source, roadmapArtifact, roadmapSha256: design.roadmapSha256,
    traceability: design.traceability, testSuites, architectureDecisions: design.architectureDecisions,
    tracks: Object.fromEntries(Object.entries(tracks).map(
      ([name, {fields, ...content}]) => [name, content]))};
}

export async function recordDesignDecision(root, task, revision, data) {
  if(!safeName.test(task??'')||!safeName.test(revision??''))throw new Error('Supply exact Design IDs');
  await requireWritableWorkspace(root);
  const folder=storage+'/'+task;const path=workspaceJoin(root,folder,revision+'.json');
    if (!await directories(root, folder) || !await directFile(path)) throw new Error('Record the design revision first');
    const bytes = await readFile(path);
    const saved = frozenDesign(JSON.parse(bytes), task, revision);
    validatedDesign(saved.design);
    verifyProof(root, saved.design.sourceProof);
    architectureDecisions(root, saved.design);
    const decision = designDecision(data, sha256(bytes));
    const {roadmapArtifact, roadmapSha256} = saved.design;
    if (roadmapArtifact && roadmapSha256) {
      const roadmap = embeddedSnapshot(verifyProof(root, {path: roadmapArtifact, sha256: roadmapSha256}), 'roadmap-data');
      const reviewer = designReviewers(roadmap).get(task);
      if (reviewer !== undefined && decision.by !== reviewer) throw new Error('Design reviewer must be ' + reviewer);
    }
    const decisionDirectory = folder + '/decisions';
    await directories(root, decisionDirectory);
    const decisionPath = workspaceJoin(root, decisionDirectory, revision + '.json');
    if (!await directFile(decisionPath)) {
      const audit = inspectReviewItems(root, frozenReviewItem('design', 'Design revision',
        {path: folder + '/' + revision + '.json', sha256: decision.designSha256}));
      for (const warning of audit.auditWarnings) console.warn('Audit warning: ' + warning);
    }
    await directories(root, decisionDirectory, true);
    await writeReview(decisionPath, reviewJson(decision) + '\n');
    return {decision: proof(root, decisionDirectory + '/' + revision + '.json')};
}

async function main([mode, task, revision, input, ...extra]) {
  if (!['record', 'decide'].includes(mode) || !safeName.test(task ?? '') || !safeName.test(revision ?? '') ||
      !input || extra.length) {
    throw new Error('Usage: node design-evidence.mjs <record|decide> <task> <revision> <input.json>');
  }
  const root = realpathSync(process.cwd());
  await requireWritableWorkspace(root);
  const data = JSON.parse(await readFile(input));
  const folder = storage + '/' + task;
  const path = workspaceJoin(root, folder, revision + '.json');
  let result;
  let savedPath = path;
  if (mode === 'record') {
    const {title, summary, sourceProof, roadmapArtifact, testSuites, ...tracks} = validatedDesign(data);
    if (!Object.values(tracks).some(track => track.nodes.length)) throw new Error('Include at least one populated design track');
    if (roadmapArtifact !== undefined &&
        !/^\.hamon\/delivery\/roadmaps\/[^/]+\/[^/]+\/index\.html$/.test(canonicalWorkspacePath(repoPath(roadmapArtifact)))) {
      throw new Error('Expected a frozen roadmap artifact path');
    }
    verifyProof(root, sourceProof);
    const roadmapSha256 = roadmapArtifact === undefined ? undefined : proof(root, roadmapArtifact).sha256;
    let traceability;
    const decisions = architectureDecisions(root, data);
    if (data.traceability !== undefined || decisions) {
      if (!roadmapArtifact) throw new Error('Design traces and architecture decisions require the frozen governing roadmap');
      const roadmap = embeddedSnapshot(verifyProof(root, {path: roadmapArtifact, sha256: roadmapSha256}), 'roadmap-data');
      if (data.traceability !== undefined) traceability = designTraces(data, roadmap, task);
      if (decisions && !roadmap.tasks?.some(item => item.id === task)) {
        throw new Error('Architecture decisions need their governing roadmap task');
      }
    }
    const design = {title, summary, sourceProof, roadmapArtifact, roadmapSha256, traceability, testSuites,
      architectureDecisions: decisions,
      ...Object.fromEntries(Object.keys(tracks).map(track => [track, data[track]]))};
    const snapshot = {schemaVersion: 1, task, revision, recordedAt: new Date().toISOString(), design};
    const content = reviewJson({...snapshot, snapshotSha256: sha256(reviewJson(snapshot))}) + '\n';
    result = await withRevisionLock(root, folder, async () => {
      if (!(await directories(root, folder) && await directFile(path))) {
        const latest = await latestJsonRevision(root, folder, safeName, (data, version) => {
          const saved = frozenDesign(data, task, version);
          return {time: saved.recordedAt, content: {proof: saved.design.sourceProof, terms: designContent(saved.design)}};
        });
        if (latest && isDeepStrictEqual(latest.content.terms, designContent(design))) {
          try {
            verifyProof(root, latest.content.proof);
            savedPath = workspaceJoin(root, latest.path);
            return noMaterialChanges;
          } catch { /* The replacement source restores verifiable Design evidence. */ }
        }
      }
      await directories(root, folder, true);
      return writeReview(path, content, {equivalent: existing => {
        try { return reviewJson(frozenDesign(JSON.parse(existing), task, revision).design) === reviewJson(design); }
        catch { return false; }
      }});
    });
  } else {
    await recordDesignDecision(root,task,revision,data);
    result = 'Recorded';
  }
  console.log(result + ' ' + (mode === 'record' ? 'design ' : 'decision for ') + savedPath);
  const {refreshWorkspaceReview} = await import('./workspace-review.mjs');
  const audit = await auditOperation('Automatic Review audit refresh', () => refreshWorkspaceReview(root));
  if (audit.value) console.log('Workspace review: ' + audit.value);
  for (const warning of audit.auditWarnings ?? []) console.warn('Audit warning: ' + warning);
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
