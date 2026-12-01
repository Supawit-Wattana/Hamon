import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { designDecision, frozenDesign, proof, repoPath, sha256, verifyProof } from './evidence.mjs';
import { directories, directFile, entries, reviewJson, writeReview } from './render-review.mjs';

const storage = '.overdrive/evidence/design-review';
const safeName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const text = value => typeof value === 'string' && value.trim();
const arrayOf = (value, valid) => Array.isArray(value) && value.every(valid);
const textFields = value => value && !Array.isArray(value) && typeof value === 'object' && Object.values(value).every(text);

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
    const information = content.preview ? [preview.message, preview.action] :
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
  return {nodes, fields: Object.fromEntries(fields), designDecisions, edges: connections};
}

function validatedDesign({title, summary, sourceProof, roadmapArtifact, frontend, backend, system}) {
  if (![title, summary, sourceProof?.path].every(text) || !isDigest(sourceProof?.sha256)) {
    throw new Error('Missing design detail or source proof');
  }
  return {title, summary, sourceProof, roadmapArtifact,
    frontend: designTrack(frontend, 'frontend'), backend: designTrack(backend, 'backend'), system: designTrack(system, 'system')};
}

async function savedDecision(root, folder, revision, hash) {
  const decisions = await directories(root, folder + '/decisions');
  if (!decisions) return undefined;
  const path = join(decisions, revision + '.json');
  if (await directFile(path)) return designDecision(JSON.parse(await readFile(path)), hash);
}

export async function readDesignEvidence(root, roadmap, warnings) {
  const found = [];
  for (const task of (await entries(await directories(root, storage))).filter(item => item.isDirectory() && safeName.test(item.name))) {
    const folder = storage + '/' + task.name;
    for (const file of await entries(await directories(root, folder))) {
      const revision = file.name.slice(0, -5);
      if (!file.isFile() || !file.name.endsWith('.json') || !safeName.test(revision)) continue;
      const path = folder + '/' + file.name;
      try {
        const filename = join(root, path);
        const stat = await directFile(filename);
        if (!stat) continue;
        const bytes = await readFile(filename);
        const data = JSON.parse(bytes);
        const saved = data.snapshotSha256 === undefined && data.design === undefined ? null : frozenDesign(data, task.name, revision);
        const {title, summary, sourceProof, roadmapArtifact, ...tracks} = validatedDesign(saved?.design ?? data);
        let sourceCurrent = false;
        try { sourceCurrent = Boolean(verifyProof(root, sourceProof)); }
        catch { warnings.push('Design source could not be verified: ' + path); }
        const artifactSha256 = sha256(bytes);
        let decision;
        if (saved) {
          try { decision = await savedDecision(root, folder, revision, artifactSha256); }
          catch { warnings.push('Design review decision could not be verified: ' + path); }
        }
        const outcome = decision?.outcome === 'approved' ? 'Approved' : decision ? 'Changes requested' : 'In review';
        const status = !sourceCurrent ? 'Source unverified' : saved ? outcome : 'Legacy evidence';
        const roadmapSha256 = saved?.design.roadmapSha256;
        const road = roadmap.find(item => item.id === roadmapArtifact &&
          (roadmapSha256 === undefined || item.artifact.endsWith(' · ' + roadmapSha256)));
        found.push({id: path, version: revision, group: task.name, time: saved?.recordedAt ?? stat.mtime.toISOString(),
          label: title, note: summary, status, kind: status === 'Approved' ? 'positive' : 'attention',
          governingRoadmap: road?.id, task: task.name,
          source: sourceProof.path + ' · ' + sourceProof.sha256, artifact: path + ' · ' + artifactSha256,
          decision: decision && [outcome, decision.by, decision.reference].join(' · '), ...tracks});
      } catch {
        warnings.push('Unreadable or changed design evidence: ' + path);
      }
    }
  }
  return found.sort((a, b) => b.time.localeCompare(a.time) || b.id.localeCompare(a.id, 'en', {numeric: true}));
}

async function main([mode, task, revision, input, ...extra]) {
  if (!['record', 'decide'].includes(mode) || !safeName.test(task ?? '') || !safeName.test(revision ?? '') ||
      !input || extra.length) {
    throw new Error('Usage: node design-evidence.mjs <record|decide> <task> <revision> <input.json>');
  }
  const root = realpathSync(process.cwd());
  const data = JSON.parse(await readFile(input));
  const folder = storage + '/' + task;
  const path = join(root, folder, revision + '.json');
  let result;
  if (mode === 'record') {
    const {title, summary, sourceProof, roadmapArtifact, ...tracks} = validatedDesign(data);
    if (!Object.values(tracks).some(track => track.nodes.length)) throw new Error('Include at least one populated design track');
    if (roadmapArtifact !== undefined &&
        !/^\.overdrive\/evidence\/roadmap-review\/[^/]+\/[^/]+\/index\.html$/.test(repoPath(roadmapArtifact))) {
      throw new Error('Expected a frozen roadmap artifact path');
    }
    verifyProof(root, sourceProof);
    const roadmapSha256 = roadmapArtifact === undefined ? undefined : proof(root, roadmapArtifact).sha256;
    const design = {title, summary, sourceProof, roadmapArtifact, roadmapSha256,
      ...Object.fromEntries(Object.keys(tracks).map(track => [track, data[track]]))};
    const snapshot = {schemaVersion: 1, task, revision, recordedAt: new Date().toISOString(), design};
    const content = reviewJson({...snapshot, snapshotSha256: sha256(reviewJson(snapshot))}) + '\n';
    await directories(root, folder, true);
    await directFile(path);
    result = await writeReview(path, content, {equivalent: existing => {
      try { return reviewJson(frozenDesign(JSON.parse(existing), task, revision).design) === reviewJson(design); }
      catch { return false; }
    }});
  } else {
    if (!await directories(root, folder) || !await directFile(path)) throw new Error('Record the design revision first');
    const bytes = await readFile(path);
    const saved = frozenDesign(JSON.parse(bytes), task, revision);
    verifyProof(root, saved.design.sourceProof);
    const decision = designDecision(data, sha256(bytes));
    const decisionFolder = await directories(root, folder + '/decisions', true);
    const decisionPath = join(decisionFolder, revision + '.json');
    await directFile(decisionPath);
    result = await writeReview(decisionPath, reviewJson(decision) + '\n');
  }
  console.log(result + ' ' + (mode === 'record' ? 'design ' : 'decision for ') + path);
  const {refreshWorkspaceReview} = await import('./workspace-review.mjs');
  console.log('Workspace review: ' + await refreshWorkspaceReview(root));
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
