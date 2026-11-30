import { existsSync, realpathSync } from 'node:fs';
import { lstat, mkdir, readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkApprovals, embeddedSnapshot, repoJson, repoPath, sha256, verifyProof } from './evidence.mjs';
import { reviewJson, writeReview } from './render-review.mjs';
import { checkHandoff } from './workflow.mjs';

const views = {roadmap: 'roadmap-review', architecture: 'architecture-review'};
const entry = '.overdrive/review/index.html';
const asset = extension => readFile(new URL('../assets/workspace-review.' + extension, import.meta.url), 'utf8');

function text(value) {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

async function directories(root, path, create = false) {
  let current = root;
  for (const segment of repoPath(path).split('/')) {
    current = join(current, segment);
    if (create) await mkdir(current).catch(error => { if (error.code !== 'EEXIST') throw error; });
    const stat = await lstat(current).catch(error => {
      if (!create && error.code === 'ENOENT') return null;
      throw error;
    });
    if (!stat) return null;
    if (!stat.isDirectory()) throw new Error('Expected a direct workspace directory: ' + current);
  }
  return current;
}

async function entries(path) {
  return path ? readdir(path, {withFileTypes: true}) : [];
}

async function directFile(path) {
  const stat = await lstat(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (stat && !stat.isFile()) throw new Error('Expected a direct review file: ' + path);
  return stat;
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
    for (const version of (await entries(await directories(root, folder))).filter(item => item.isDirectory())) {
      const path = folder + '/' + version.name + '/index.html';
      try {
        await directories(root, folder + '/' + version.name);
        const filename = join(root, path);
        const stat = await directFile(filename);
        if (!stat) continue;
        const bytes = await readFile(filename);
        const model = embeddedSnapshot(bytes, kind + '-data');
        if (kind === 'roadmap' ? !Array.isArray(model.tasks) || !Array.isArray(model.decisions) || !model.gates :
          !Array.isArray(model.nodes) || !Array.isArray(model.edges) || !model.candidate?.digest) {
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

async function workflowRecords(root, warnings) {
  const folder = '.overdrive/evidence/workflow';
  const results = new Map();
  for (const file of await entries(await directories(root, folder))) {
    if (!file.isFile() || !file.name.endsWith('.json')) continue;
    const path = folder + '/' + file.name;
    try { results.set(path, repoJson(root, path)); }
    catch { warnings.push('Unreadable workflow evidence: ' + path); }
  }
  return results;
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
  const decisions = model.decisions.map(item => ({...item, impact: text(item.impact)}));
  const included = model.scope?.in?.join('\n');
  const excluded = model.scope?.out?.join('\n');
  const outcome = approval ? decision(approval.approval, source.sha256) : 'No matching approval receipt';
  return {id: path, version: model.version, group: scope, time, label: model.title, nodes, gates: model.gates,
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

function architectureView(root, snapshot, records, roadmap) {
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
  const checksPath = model.workflow?.replace(/\.json$/, '-checks.json');
  const checks = records.get(checksPath);
  const testCases = [];
  if (candidate.qualityDigest && Array.isArray(checks)) {
    for (const check of checks.filter(check => check?.candidate === candidate.qualityDigest)) {
      try {
        const saved = JSON.parse(verifyProof(root, check.source));
        if (!['id', 'outcome', 'candidate', 'reference'].every(key => saved[key] === check[key])) continue;
        testCases.push({name: check.id, status: {passed: 'Passed', failed: 'Failed'}[check.outcome] || 'Unknown',
          detail: [text(saved.result), text(check.reference)].filter(Boolean).join(' · ')});
      } catch { /* Unverified log claims are omitted. */ }
    }
  }
  const changes = new Map(model.changes.map(change => [change.path, change.status]));
  const edges = model.edges;
  const nodes = model.nodes.map(node => ({id: node.id, name: node.title, summary: node.summary, path: node.path,
    state: changes.get(node.path), component: node.component, checks: [],
    relationships: edges.filter(edge => edge.from === node.id || edge.to === node.id),
    dependencies: edges.filter(edge => edge.from === node.id).map(edge => edge.to)}));
  const verification = testCases.length ? testCases.length + ' candidate-bound check result(s) recorded' : 'No candidate-bound checks recorded';
  let handoff;
  if (candidate.qualityDigest && approval) {
    for (const receipt of records.values()) {
      if (receipt?.workflow !== model.workflow || receipt.candidate !== candidate.qualityDigest) continue;
      try {
        const result = checkHandoff(root, receipt, new Set(), model.task);
        handoff = result.reference || result.commit || result.target;
        break;
      } catch { /* Report a handoff only when the workflow verifier accepts it. */ }
    }
  }
  return {id: path, version, group: scope, time, label: model.title, note: model.summary,
    status: handoff ? 'Handed off' : 'Saved candidate', kind: handoff ? 'positive' : 'neutral',
    plan: model.plan, task: model.task, base: candidate.base, approval, nodes, testCases, handoff,
    qualityStatus: handoff ? 'Passed' : undefined,
    entryPoints: model.entryPoints, governingRoadmap: linkedRoadmap?.id,
    source: 'Candidate ' + candidate.digest + ' · Base ' + (candidate.base ?? 'none'),
    artifact: path + ' · ' + digest, decision: handoff ? 'Quality verified for the recorded Git handoff' : undefined,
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
  const [roads, maps, records] = await Promise.all([
    snapshots(root, 'roadmap', warnings), snapshots(root, 'architecture', warnings), workflowRecords(root, warnings),
  ]);
  const roadmap = roads.map(item => roadmapView(root, item, records));
  const architecture = maps.map(item => architectureView(root, item, records, roadmap));
  const design = await designViews(root, roadmap, warnings);
  let activeTask;
  try { activeTask = text(repoJson(root, '.overdrive/guardrail.json').task); }
  catch { /* A workspace may not have an active guardrail session. */ }
  const activeMap = activeTask && architecture.find(item => item.task === activeTask);
  const governing = roadmap.find(item => item.id === activeMap?.governingRoadmap) ||
    roadmap.find(item => item.status === 'Accepted' && item.nodes.some(node => node.id === activeTask)) ||
    roadmap.find(item => item.status === 'Accepted');
  const task = governing?.nodes.find(node => node.id === activeTask) || governing?.nodes.find(node => node.state === 'In-progress');
  return {roadmap, design, architecture, governingRoadmap: governing?.id,
    currentTask: task ? {revision: governing.id, id: task.id} : null, warnings: warnings.sort()};
}

export async function refreshWorkspaceReview(root) {
  await directories(root, '.overdrive/review', true);
  const output = join(root, entry);
  await directFile(output);
  const [html, style, script] = await Promise.all(['html', 'css', 'js'].map(asset));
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
