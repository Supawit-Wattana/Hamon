import {canonicalWorkspacePath, workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readFile, readlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { candidate, embeddedSnapshot, git, gitBase, inScope, readTaskDesign, repoJson, repoPath, sha256, worktree } from '../../overdrive/scripts/evidence.mjs';
import { checkedApproval } from '../../overdrive/scripts/workflow.mjs';
import { renderReview, reviewJson } from '../../overdrive/scripts/render-review.mjs';
import { saveWorkspaceSnapshot } from '../../overdrive/scripts/workspace-review.mjs';

const template = new URL('../assets/architecture.html', import.meta.url);

function requireText(record, fields, context = '') {
  for (const field of fields) {
    if (typeof record?.[field] !== 'string' || !record[field].trim()) {
      throw new Error('Missing or invalid ' + context + field);
    }
  }
}

function requireArray(value, name) {
  if (!Array.isArray(value)) throw new Error(name + ' must be an array');
  return value;
}

function validate(model) {
  requireText(model, ['task', 'plan', 'title', 'summary']);
  const implementation = model.phase === 'implementation';
  if (implementation && (!model.workflow || model.candidateView !== undefined || model.revision !== undefined)) {
    throw new Error('An implementation map requires an approved workflow receipt in the current worktree');
  }
  const files = new Map();
  const changes = implementation ? [] : requireArray(model.changes, 'changes');
  for (const change of changes) {
    const {path, status} = change ?? {};
    repoPath(path);
    if (!['added', 'modified', 'deleted'].includes(status) || files.has(path)) {
      throw new Error('Invalid or repeated change: ' + path);
    }
    files.set(path, status);
  }

  const nodes = new Map();
  const entries = requireArray(model.nodes, 'nodes');
  for (const node of entries) {
    requireText(node, ['id', 'kind', 'title', 'summary']);
    if (!['component', 'file'].includes(node.kind) || nodes.has(node.id)) {
      throw new Error('Invalid or repeated node: ' + node.id);
    }
    if (node.planned !== undefined && (!implementation || node.kind !== 'file' || node.planned !== true)) {
      throw new Error('Only implementation map file nodes may be marked planned');
    }
    const refs = node.designNodes;
    if (refs !== undefined && (!Array.isArray(refs) || new Set(refs).size !== refs.length ||
        refs.some(id => typeof id !== 'string' || !id.trim()))) {
      throw new Error('Architecture node needs distinct System Design IDs: ' + node.id);
    }
    nodes.set(node.id, node);
  }
  if (![...nodes.values()].some(node => node.kind === 'component')) {
    throw new Error('The overview needs at least one component');
  }
  function addSource(path, status = 'context') {
    repoPath(path);
    const previous = files.get(path);
    if (previous && (previous === 'planned') !== (status === 'planned')) {
      throw new Error('Path cannot be both existing evidence and planned: ' + path);
    }
    if (!previous) files.set(path, status);
  }
  function findNode(id) {
    if (!nodes.has(id)) throw new Error('Unknown node: ' + id);
    return nodes.get(id);
  }
  for (const node of entries) {
    if (node.kind === 'file') {
      addSource(node.path, node.planned ? 'planned' : 'context');
      if (findNode(node.component).kind !== 'component') throw new Error('Invalid component for ' + node.id);
    }
  }
  const edges = requireArray(model.edges, 'edges');
  const sourceLines = new Map();
  for (const edge of edges) {
    requireText(edge, ['from', 'to', 'label', 'confidence']);
    const from = findNode(edge.from);
    const to = findNode(edge.to);
    if (!['confirmed', 'unverified'].includes(edge.confidence)) throw new Error('Invalid relationship confidence');
    if ((from.planned || to.planned) && edge.confidence === 'confirmed') {
      throw new Error('Relationships to planned files must be unverified');
    }
    if (edge.source !== undefined || edge.confidence === 'confirmed') {
      requireText(edge.source, ['path'], 'relationship source ');
      if (!Number.isSafeInteger(edge.source.line) || edge.source.line < 1) {
        throw new Error('Relationship source needs a positive line number');
      }
      addSource(edge.source.path);
      if (files.get(canonicalWorkspacePath(edge.source.path)) === 'deleted') throw new Error('Relationship evidence points to a deleted path');
      sourceLines.set(canonicalWorkspacePath(edge.source.path), Math.max(sourceLines.get(canonicalWorkspacePath(edge.source.path)) ?? 0, edge.source.line));
    }
  }
  const entryPoints = requireArray(model.entryPoints, 'entryPoints');
  if (implementation && !entryPoints.length) throw new Error('An implementation map needs a walkthrough entry point');
  for (const id of entryPoints) findNode(id);
  const coverage = requireArray(model.coverage, 'coverage');
  for (const note of coverage) {
    if (typeof note !== 'string' || !note.trim()) throw new Error('Coverage notes must be nonempty text');
  }

  const {task, plan, title, summary, workflow, candidateView, revision} = model;
  if (workflow !== undefined) repoPath(workflow);
  if (candidateView !== undefined && (workflow === undefined || !['worktree', 'commit'].includes(candidateView))) {
    throw new Error('Candidate view requires a workflow receipt and worktree or commit');
  }
  if (revision !== undefined && (candidateView !== 'commit' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(revision))) {
    throw new Error('A saved revision requires commit view and a full Git commit ID');
  }
  return {task, plan, title, summary, ...(implementation ? {phase: 'implementation'} : {}),
    ...(workflow === undefined ? {} : {workflow}),
    ...(candidateView === undefined ? {} : {candidateView}), ...(revision === undefined ? {} : {revision}),
    changes, nodes: entries, edges, entryPoints, coverage, files, sourceLines};
}

async function fileDigest(root, path, status, requiredLine = 0) {
  let current = root;
  const parts = repoPath(path).split('/');
  let stats;
  const expectedAbsent = status === 'deleted' || status === 'planned';
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    try {
      stats = await lstat(current);
    } catch (error) {
      if (error.code === 'ENOENT' && expectedAbsent) return {sha256: null, mode: null};
      throw new Error('Source path is unavailable: ' + path, {cause: error});
    }
    const isFile = index === parts.length - 1;
    if (isFile && expectedAbsent) throw new Error('Expected an absent ' + status + ' path: ' + path);
    if (isFile && stats.isSymbolicLink() && status !== 'context' && status !== 'deleted' && !requiredLine) {
      return {sha256: createHash('sha256').update(await readlink(current, {encoding: 'buffer'})).digest('hex'), mode: '120000'};
    }
    if (stats.isSymbolicLink() || (isFile ? !stats.isFile() : !stats.isDirectory())) {
      throw new Error('Expected a direct worktree file without symlinks: ' + path);
    }
  }
  const hash = createHash('sha256');
  let lines = 0;
  let last;
  for await (const chunk of createReadStream(current)) {
    hash.update(chunk);
    if (requiredLine && lines < requiredLine) {
      for (const byte of chunk) if (byte === 10) lines += 1;
      last = chunk.at(-1);
    }
  }
  if (last !== undefined && last !== 10) lines += 1;
  if (lines < requiredLine) throw new Error('Source line ' + requiredLine + ' does not exist in ' + path);
  return {sha256: hash.digest('hex'), mode: (stats.mode & 0o111) ? '100755' : '100644'};
}

function committedFile(root, commit, path, status, requiredLine = 0) {
  const entry = git(root, '--literal-pathspecs', 'ls-tree', '-z', '--full-tree', commit, '--', path).toString().split('\0')[0];
  if (!entry && status === 'deleted') return {sha256: null, mode: null};
  const [mode, kind, object] = entry.slice(0, entry.indexOf('\t')).split(' ');
  if (!entry || kind !== 'blob' || status === 'deleted' ||
      (!['100644', '100755'].includes(mode) && !(mode === '120000' && status !== 'context' && !requiredLine))) {
    throw new Error('Committed source does not match the reviewed path: ' + path);
  }
  const bytes = git(root, 'cat-file', 'blob', object);
  if (requiredLine) {
    let lines = bytes.length && bytes.at(-1) !== 10 ? 1 : 0;
    for (const byte of bytes) if (byte === 10) lines += 1;
    if (lines < requiredLine) throw new Error('Source line ' + requiredLine + ' does not exist in ' + path);
  }
  return {sha256: sha256(bytes), mode};
}

async function candidateFor(root, model, revision = model.revision) {
  let base = gitBase(root);
  let commit;
  let qualityDigest;
  let taskFiles;
  let approvedTerms;
  let designArtifact;
  const designNodes = new Set(model.nodes.flatMap(node => node.designNodes ?? []));
  if (designNodes.size && !model.workflow) throw new Error('Design links need the approved workflow receipt');
  if (model.workflow) {
    const record = repoJson(root, model.workflow);
    if (record.task !== model.task || record.plan?.id !== model.plan) throw new Error('Architecture model points to the wrong task or plan');
    const approved = checkedApproval(root, record, {workflow: model.workflow});
    const inspected = candidate(root, record.inventory, model.candidateView, {revision, adoptPreexisting: record.plan.adoptPreexisting});
    if (designNodes.size) {
      if (!approved.designArtifact) throw new Error('Design links need a Design revision bound to the approved plan');
      const {artifact, design} = readTaskDesign(root, approved.designArtifact, model.task);
      const savedNodes = new Set((design.system?.nodes ?? []).map(node => node.id));
      for (const id of designNodes) {
        if (!savedNodes.has(id)) throw new Error('Unknown System Design node: ' + id);
      }
      designArtifact = artifact;
    }
    base = inspected.base;
    commit = inspected.commit;
    if (record.schemaVersion >= 3) approvedTerms = record.plan.approval.termsSha256;
    if (model.phase === 'implementation') {
      const postApprovalChanges = record.plan.adoptPreexisting?.length
        ? candidate(root, record.inventory, 'worktree').files : inspected.files;
      if (record.schemaVersion >= 3 && postApprovalChanges.length) {
        throw new Error('Build the implementation map before the first approved task edit');
      }
      approvedTerms = record.plan.approval.termsSha256;
      for (const [path, status] of model.files) {
        if (status === 'planned' && !inScope(path, record.plan.scope)) {
          throw new Error('Planned path is outside the approved scope: ' + path);
        }
      }
    } else {
      const declared = new Map(model.changes.map(change => [canonicalWorkspacePath(change.path), change.status]));
      if (declared.size !== inspected.files.length ||
          inspected.files.some(file => declared.get(canonicalWorkspacePath(file.path)) !== file.status)) {
        throw new Error('Architecture changes do not match the approved candidate scope');
      }
      taskFiles = inspected.files;
      qualityDigest = inspected.digest;
    }
  }
  const manifest = [];
  for (const path of [...model.files.keys()].sort()) {
    const status = model.files.get(path);
    const requiredLine = model.sourceLines.get(path);
    const file = commit ? committedFile(root, commit, path, status, requiredLine) : await fileDigest(root, path, status, requiredLine);
    manifest.push({path, status, ...file});
  }
  const mappedFiles = new Map(manifest.map(file => [canonicalWorkspacePath(file.path), file]));
  if (taskFiles?.some(file => file.mode !== mappedFiles.get(canonicalWorkspacePath(file.path)).mode ||
      file.sha256 !== mappedFiles.get(canonicalWorkspacePath(file.path)).sha256)) {
    throw new Error('Map source differs from the task candidate');
  }
  const identity = {base, files: manifest, ...(approvedTerms === undefined ? {} : {approvedTerms}),
    ...(qualityDigest === undefined ? {} : {qualityDigest}),
    ...(commit === undefined ? {} : {commit}),
    ...(designArtifact === undefined ? {} : {designArtifact})};
  const digest = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  return {...identity, digest};
}

async function main(args) {
  if (args.length !== 2) throw new Error('Usage: node build-architecture.mjs <architecture.json> <index.html> | --implementation <map.json> | --check <index.html>');
  const [input, output] = args;
  const root = worktree();
  if (input === '--check') {
    const previous = embeddedSnapshot(await readFile(output), 'architecture-data');
    try {
      const current = await candidateFor(root, validate(previous), previous.candidate?.commit);
      if (JSON.stringify(previous.candidate) !== JSON.stringify(current)) throw new Error('Candidate digest changed');
      const label = previous.phase === 'implementation' ? 'implementation map' : 'candidate';
      console.log('Verified ' + previous.task + ' ' + label + ' ' + current.digest);
    } catch (error) {
      throw new Error('Stale architecture snapshot: ' + error.message, {cause: error});
    }
    return;
  }

  const implementation = input === '--implementation';
  const from = JSON.parse(await readFile(implementation ? output : input, 'utf8'));
  const validated = validate({...from, phase: implementation ? 'implementation' : undefined});
  const candidate = await candidateFor(root, validated);
  const {files, sourceLines, ...model} = validated;
  const data = {...model, candidate};
  let path = resolve(output);
  if (implementation) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model.task)) throw new Error('Expected a filename-safe task ID');
    const version = 'implementation-' + sha256(reviewJson(data));
    path = workspaceJoin(root, '.hamon/evidence/architecture-review', model.task, version, 'index.html');
  }
  const saved = await saveWorkspaceSnapshot(root, 'architecture', data, path, {blueprint: implementation});
  const result = saved?.status ?? await renderReview(template, '<!-- ARCHITECTURE_DATA -->', data, path);
  const label = implementation ? 'implementation map' : 'candidate';
  console.log(result + ' ' + model.task + ' ' + label + ' ' + candidate.digest + ' at ' + (saved ? workspaceJoin(root, saved.path) : path));
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
