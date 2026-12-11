import {storageRelative, workspaceLockFolder, assertStorageWritable, canonicalWorkspacePath, legacyWorkspacePath, workspaceJoin} from './workspace-paths.mjs';
import {inspectExchanges} from './spin-evidence.mjs';
import { chmod, link, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { directories, directFile, entries } from './render-review.mjs';
import { embeddedSnapshot, proof, readRepoFile, repoJson, repoPath, sha256, verifyProof } from './evidence.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

export const workflowFolder = '.hamon/evidence/workflow';
const taskFolder = '.hamon/delivery/tasks';
export const recordId = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const stages = ['groom', 'grind', 'plan', 'implementation', 'review', 'quality', 'handoff', 'done'];
const statuses = ['pending', 'in-progress', 'blocked', 'paused', 'done'];
const checkpointBlock = /^```overdrive-checkpoint[ \t]*\r?\n([^]*?)^```[ \t]*(?=\r?$)/m;
const text = value => typeof value === 'string' && value.trim();
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const commitId = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
const wholeFileProof = proof => text(proof?.path) && digest(proof.sha256) &&
  proof.begin === undefined && proof.end === undefined;
const contextProof = proof => wholeFileProof(proof) &&
  /^\.hamon\/evidence\/context\/[a-z0-9][a-z0-9._-]*\.json$/i.test(canonicalWorkspacePath(proof.path));

export const isHeld = checkpoint => ['blocked', 'paused'].includes(checkpoint?.status);

export function checkpointHold(checkpoint) {
  if (checkpoint?.closure) return 'Task is ' + checkpoint.closure.kind;
  if (isHeld(checkpoint)) return checkpoint.blocker ?? checkpoint.next ?? 'Resolve the saved hold';
}

function isWorkflowPath(value) {
  value = canonicalWorkspacePath(value);
  return typeof value === 'string' && value.startsWith(workflowFolder + '/') &&
    /^[^/\\\0\r\n]+\.json$/.test(value.slice(workflowFolder.length + 1));
}

function parseCheckpoint(body, id, path) {
  if (path.endsWith('.json')) return validateCheckpoint(JSON.parse(body), id, path);
  const starts = [...body.matchAll(/^```overdrive-checkpoint[ \t]*\r?$/gm)];
  if (!starts.length) return {id, path};
  const block = body.match(checkpointBlock);
  if (starts.length !== 1 || !block) throw new Error('Expected one complete checkpoint block');
  return validateCheckpoint(JSON.parse(block[1]), id, path);
}

function validateCheckpoint(saved, id, path) {
  const feature = saved?.requirements !== undefined || saved?.spinHolds !== undefined;
  if (feature && saved.schemaVersion !== 4) throw new Error('Requirements and Spin checkpoint fields need schemaVersion 4');
  if (saved?.schemaVersion === 4 && (!Array.isArray(saved.spinHolds) || saved.spinHolds.some(ref => !wholeFileProof(ref) || !/^\.hamon\/coordination\/exchanges\/[^/]+\/request\.json$/.test(canonicalWorkspacePath(ref.path))) || new Set(saved.spinHolds.map(ref => canonicalWorkspacePath(ref.path))).size !== saved.spinHolds.length || (saved.requirements !== undefined && (!wholeFileProof(saved.requirements.revision) || !wholeFileProof(saved.requirements.acceptance))))) throw new Error('Invalid schema 4 requirements or Spin holds');
  if (![1, 2, 3, 4].includes(saved?.schemaVersion) || !stages.includes(saved.stage) || !statuses.includes(saved.status) ||
      !['owner', 'next', 'blocker'].every(key => saved[key] === undefined || text(saved[key])) ||
      !['workflow', 'checks', 'handoff'].every(key => saved[key] === undefined || isWorkflowPath(saved[key])) ||
      (saved.candidate !== undefined && !digest(saved.candidate)) ||
      (saved.commit !== undefined && !commitId(saved.commit)) ||
      (saved.roadmap !== undefined && !wholeFileProof(saved.roadmap)) ||
      (saved.roadmapDraft !== undefined && (!wholeFileProof(saved.roadmapDraft) || saved.roadmap ||
        !['groom', 'grind'].includes(saved.stage))) ||
      (saved.contextDispatch !== undefined && !contextProof(saved.contextDispatch)) ||
      !['qualityDecision', 'findings'].every(key => saved[key] === undefined ||
        (wholeFileProof(saved[key]) && saved.workflow && saved.candidate))) {
    throw new Error(saved?.roadmapDraft ? 'Invalid working roadmap checkpoint. Bind an accepted delivery roadmap before Plan' :
      'Invalid or unsupported checkpoint');
  }
  if ((saved.stage === 'done') !== (saved.status === 'done')) {
    throw new Error('Checkpoint stage and status must both be done to claim completion');
  }
  if (saved.schemaVersion >= 2) {
    if (isHeld(saved) && (!saved.owner || !saved.next)) {
      throw new Error('A blocked or paused checkpoint needs an owner and next action');
    }
    if (saved.stage === 'done' && (!saved.workflow || !saved.candidate || !saved.handoff)) {
      throw new Error('A completed checkpoint needs a workflow, candidate and handoff receipt');
    }
  }
  const {recovery, closure, resolution} = saved;
  if (saved.schemaVersion >= 3 && isHeld(saved) && !closure &&
      (!saved.blocker || !stages.includes(recovery?.stage) || !text(recovery.rule) || !text(recovery.condition))) {
    throw new Error('A held checkpoint needs a blocker and recovery stage, rule, and condition');
  }
  if (closure !== undefined && (!['closed', 'superseded'].includes(closure?.kind) ||
      !text(closure.by) || !text(closure.reference) || (closure.kind === 'superseded' &&
        (!text(closure.replacement) || !recordId.test(closure.replacement) || closure.replacement === id)))) {
    throw new Error('Invalid task closure or replacement');
  }
  if (resolution !== undefined && (!wholeFileProof(resolution) || !legacyWorkspacePath(resolution.path).startsWith('.overdrive/evidence/'))) {
    throw new Error('A recovery resolution needs a durable whole-file proof');
  }
  if (saved.contextSources !== undefined) {
    if (!Array.isArray(saved.contextSources) || saved.contextSources.some(source => !text(source?.note))) {
      throw new Error('Context sources need a relative path and a note');
    }
    for (const source of saved.contextSources) repoPath(source.path);
  }
  return {...saved, id, path};
}

function readRecord(root, id) {
  for (const extension of ['json', 'md']) {
    const path = storageRelative(root, `${taskFolder}/${id}.${extension}`);
    try { return {path, bytes: readRepoFile(root, path)}; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return null;
}

export async function saveTaskCheckpoint(root, id, request, verify, {json = false} = {}) {
  await requireWritableWorkspace(root);
  if (typeof id !== 'string' || !recordId.test(id)) throw new Error('Supply an exact, filename-safe task ID');
  if (request?.expected !== null && !digest(request?.expected)) throw new Error('Supply the current task file SHA-256 or null');
  const proposed = request?.checkpoint;
  if (![3, 4].includes(proposed?.schemaVersion)) throw new Error('New checkpoint writes require schemaVersion 3 (legacy) or 4');
  await directories(root, taskFolder, true);
  const scratch = await directories(root, workspaceLockFolder(root), true);
  const lock = join(scratch, '.' + id.toLowerCase() + '.checkpoint-lock');
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Another checkpoint update is in progress for ' + id);
  }
  try {
    assertStorageWritable(root);
    const {readLegacyAdoption}=await import('./milestone-adoption.mjs');if(readLegacyAdoption(root,id))throw new Error('Legacy work was transferred to a milestone; resume its governing plan');
    const original = readRecord(root, id);
    const useJson = json || canonicalWorkspacePath(original?.path)?.endsWith('.json');
    const path = storageRelative(root, `${taskFolder}/${id}.${useJson ? 'json' : 'md'}`);
    const filename = workspaceJoin(root, path);
    const expected = original ? sha256(original.bytes) : null;
    if (expected !== request.expected) throw new Error('Task record changed. Reload the checkpoint before saving');
    const body = original ? new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(original.bytes) : '';
    const previous = original ? parseCheckpoint(body, id, original.path) : {id, path};
    const fields = {...proposed};
    delete fields.id;
    delete fields.path;
    if (useJson && canonicalWorkspacePath(original?.path)?.endsWith('.md') && !fields.contextSources?.some(source => canonicalWorkspacePath(source?.path) === canonicalWorkspacePath(original.path))) {
      fields.contextSources = [...(fields.contextSources ?? []), {path: original.path, note: 'Legacy task context and proofs'}];
    }
    const from = stages.indexOf(previous.stage);
    const to = stages.indexOf(fields.stage);
    if (from >= 0 && to < from) throw new Error('A checkpoint cannot move backward');
    // An already accepted direct delivery roadmap can still enter planning without a paper-only cycle.
    const directPlanning = previous.stage === 'groom' && fields.stage === 'plan';
    if (from >= 0 && to > from + 1 && !directPlanning) throw new Error('A checkpoint cannot skip a stage');
    if (previous.closure) throw new Error('A closed or superseded checkpoint is historical');
    if (fields.closure && (from < 0 || from !== to)) throw new Error('Close the task at its saved stage');
    if (from >= 0 && to > from && (isHeld(previous) || isHeld(fields))) {
      throw new Error('Resolve the checkpoint hold at its saved stage before advancing');
    }
    const changedBinding = previous.stage && (canonicalWorkspacePath(previous.workflow) !== canonicalWorkspacePath(fields.workflow) ||
      previous.roadmap?.sha256 !== fields.roadmap?.sha256 || previous.roadmapDraft?.sha256 !== fields.roadmapDraft?.sha256);
    if (changedBinding) {
      if (from !== to) throw new Error('Bind the amended roadmap or plan at the saved stage before advancing');
      for (const key of ['checks', 'candidate', 'commit', 'findings', 'qualityDecision', 'handoff', 'contextDispatch']) {
        delete fields[key];
      }
    }
    if (isHeld(previous) && !isHeld(fields) && !fields.closure) {
      if (!fields.resolution) throw new Error('Save resolution evidence before clearing the checkpoint hold');
      const result = JSON.parse(verifyProof(root, fields.resolution));
      if (result?.task !== id || result.checkpointSha256 !== expected || result.outcome !== 'resolved' ||
        !text(result.by) || !text(result.reference) ||
        (previous.status === 'paused' && previous.owner && result.by !== previous.owner)) {
        throw new Error('Recovery resolution does not match the held checkpoint or decision owner');
      }
    }
    let updated = JSON.stringify(fields, null, 2) + '\n';
    if (!useJson) {
      const newline = body.includes('\r\n') ? '\r\n' : '\n';
      const block = ['```overdrive-checkpoint', JSON.stringify(fields, null, 2), '```'].join('\n').replaceAll('\n', newline);
      updated = checkpointBlock.test(body) ? body.replace(checkpointBlock, () => block) :
        (body || '# ' + id) + (body.endsWith(newline) ? newline : newline + newline) + block + newline;
    }
    const next = parseCheckpoint(updated, id, path);
    const report = await verify(previous, next, stages.slice(from + 1, to + 1), Buffer.from(updated));
    const replacing = canonicalWorkspacePath(original?.path) === canonicalWorkspacePath(path);
    const mode = replacing ? (await directFile(filename)).mode & 0o777 : 0o644;
    const staged = join(lock, 'checkpoint');
    await writeFile(staged, updated, {flag: 'wx', mode});
    if (replacing) await chmod(staged, mode);
    const latest = readRecord(root, id);
    if (canonicalWorkspacePath(latest?.path) !== canonicalWorkspacePath(original?.path) || (latest ? sha256(latest.bytes) : null) !== expected) {
      throw new Error('Task record changed during checkpoint verification');
    }
    if (replacing) await rename(staged, filename);
    else await link(staged, filename);
    return {...next, checkpointSha256: sha256(updated), ...report};
  } finally {
    await rm(lock, {recursive: true});
  }
}

export function currentTaskCheckpoint(root, id) {
  if (typeof id !== 'string' || !recordId.test(id)) throw new Error('Supply an exact, filename-safe task ID');
  const record = readRecord(root, id);
  return record ? parseCheckpoint(record.bytes.toString('utf8'), id, record.path) : null;
}

export async function taskCheckpoint(root, id, warnings) {
  if (typeof id !== 'string' || !recordId.test(id)) throw new Error('Supply an exact, filename-safe task ID');
  if (!await directories(root, taskFolder)) return null;
  return load(root, id, warnings);
}

async function load(root, id, warnings) {
  let path = storageRelative(root, `${taskFolder}/${id}`);
  try {
    const record = readRecord(root, id);
    if (!record) return null;
    path = record.path;
    const saved = parseCheckpoint(record.bytes.toString('utf8'), id, path);
    if (saved?.schemaVersion < 3 && isHeld(saved) && !saved.closure) {
      warnings.push(`Legacy hold needs structured recovery on its next update: ${path}`);
    }
    return saved;
  } catch (error) {
    const issue = 'Unreadable task checkpoint: ' + path + ' · ' + error.message;
    warnings.push(issue);
    return {id, path, issue};
  }
}

export async function taskCheckpoints(root, warnings) {
  const result = new Map();
  for (const file of await entries(await directories(root, taskFolder))) {
    const id = file.name.match(/^(.+)\.(?:md|json)$/)?.[1];
    if (!file.isFile() || !id || !recordId.test(id) || result.has(id)) continue;
    const checkpoint = await load(root, id, warnings);
    if (checkpoint?.stage || checkpoint?.issue) result.set(id, checkpoint);
  }
  return result;
}

export const isUnfinished = (checkpoint, handoff) =>
  Boolean(checkpoint.stage) && !checkpoint.closure && (checkpoint.stage !== 'done' || handoff?.state !== 'verified');

export function readContextDispatch(root, task) {
  const receipt = JSON.parse(verifyProof(root, task.contextDispatch));
  if (receipt?.schemaVersion !== 1 || receipt.scope?.task !== task.id ||
      !stages.includes(receipt.scope.stage) || !text(receipt.role) ||
      !['local', 'cloud'].includes(receipt.route?.mode) ||
      !text(receipt.route.provider) || !text(receipt.route.model) ||
      !Array.isArray(receipt.sources) || !receipt.sources.every(wholeFileProof) ||
      !digest(receipt.contextSha256) ||
      (receipt.route.mode === 'cloud' && !digest(receipt.policySha256)) ||
      (receipt.observedModel != null && !text(receipt.observedModel))) {
    throw new Error('Invalid context dispatch receipt for ' + task.id);
  }
  return receipt;
}

export function checkpointInputs(root, task, {records, proofDigests = new Map()} = {}) {
  const inputs = new Map();
  const issues = new Map();
  const owner = task.owner ?? 'Task owner';
  const evidenceIssue = (path, message) => issues.set(path, {kind: 'evidence', path, owner, message});

  function json(path, label, required = false) {
    if (!path) return undefined;
    try {
      const data = records?.has(path) ? records.get(path) : repoJson(root, path);
      inputs.set(path, sha256(JSON.stringify(data)));
      return data;
    } catch (error) {
      const missing = error.code === 'ENOENT';
      inputs.set(path, missing ? 'missing' : 'unreadable');
      if (required || !missing) evidenceIssue(path, label + (missing ? ' is missing.' : ' could not be read.'));
    }
  }

  function linked(reference, label) {
    if (!reference?.path) return;
    const {path, begin, end, sha256: expected} = reference;
    const key = JSON.stringify([path, begin, end]);
    if (!proofDigests.has(key)) {
      try { proofDigests.set(key, proof(root, path, begin, end).sha256); }
      catch { proofDigests.set(key, 'unverified'); }
    }
    const actual = proofDigests.get(key);
    inputs.set(key, actual);
    if (actual !== expected) evidenceIssue(path, label + ' no longer matches its saved proof.');
    return actual === expected;
  }

  const record = json(task.workflow, 'Workflow receipt', true);
  for (const binding of [task.requirements, record?.plan?.requirements]) {
    linked(binding?.revision, 'Requirements revision'); linked(binding?.acceptance, 'Requirements acceptance');
  }
  for (const reference of task.spinHolds ?? []) linked(reference, 'Spin hold request');
  try {
    const exchanges = inspectExchanges(root).filter(view => view.affectedTasks?.includes(task.id) || view.request?.origin?.task === task.id || (task.spinHolds??[]).some(ref=>canonicalWorkspacePath(ref.path)===canonicalWorkspacePath(view.requestPath)) || (task.requirements && view.request?.requirements?.revision?.sha256 === task.requirements.revision.sha256));
    inputs.set('communication', sha256(JSON.stringify(exchanges.map(view => [view.id, view.status, view.request?.proof, view.responses?.map(response => response.proof), view.resolution?.proof, view.dispositions?.map(disposition=>disposition.proof), view.issue]))));
  } catch (error) { evidenceIssue('.hamon/coordination/exchanges', error.message); }

  if (linked(task.roadmapDraft, 'Working roadmap snapshot')) {
    try {
      const draft = embeddedSnapshot(verifyProof(root, task.roadmapDraft), 'roadmap-data');
      if (!draft.sourceProof?.path) throw new Error('Missing roadmap source');
      linked(draft.sourceProof, 'Working roadmap source');
    } catch { evidenceIssue(task.roadmapDraft.path, 'Working roadmap source proof could not be read.'); }
  }
  const handoffPath = task.handoff ?? task.workflow?.replace(/\.json$/, '-handoff.json');
  const handoff = json(handoffPath, 'Handoff receipt', task.handoff !== undefined || task.stage === 'done');
  const taskChecks = task.checks ?? task.workflow?.replace(/\.json$/, '-checks.json');
  const checkPaths = new Set([taskChecks, handoff?.checks, handoff?.integration?.checks?.path]);
  for (const path of checkPaths) {
    const checks = json(path, 'Checks receipt', Boolean(path && (path === task.checks || path === handoff?.checks ||
      path === handoff?.integration?.checks?.path)));
    if (checks === undefined) continue;
    if (!Array.isArray(checks)) {
      evidenceIssue(path, 'Checks receipt must contain a list of check results.');
      continue;
    }
    if (path === taskChecks && task.candidate && checks.some(check =>
      check?.outcome === 'passed' && check.candidate !== task.candidate)) {
      evidenceIssue(path, 'Passing check results refer to a different candidate than the checkpoint.');
    }
    for (const check of checks) linked(check?.source, 'Check result');
  }
  for (const [reference, label] of [
    [task.roadmap, 'Roadmap acceptance'], [record?.roadmap?.source, 'Roadmap source'],
    [record?.roadmap?.artifact, 'Roadmap snapshot'], [record?.plan?.source, 'Approved plan source'],
    [record?.plan?.design?.decision, 'Design decision'],
    [record?.architecture?.implementation, 'Blueprint'], [record?.architecture?.candidate, 'Architecture review'],
    [record?.red?.source, 'RED result'], [record?.quality?.policy, 'Guardrail policy'],
    [task.findings, 'Candidate findings'], [task.qualityDecision, 'Quality decision'], [task.resolution, 'Hold resolution'],
    [handoff?.endpoint, 'Hosted endpoint observation'], [handoff?.findings, 'Handoff findings'],
    [handoff?.qualityDecision, 'Handoff Quality decision'],
    [handoff?.integration?.checks, 'Integrated Quality checks'],
    [handoff?.integration?.qualityDecision, 'Integrated Quality decision'],
  ]) linked(reference, label);
  if (linked(task.contextDispatch, 'Context dispatch receipt')) {
    try { readContextDispatch(root, task); }
    catch { evidenceIssue(task.contextDispatch.path, 'Context dispatch receipt could not be verified.'); }
  }
  const design = record?.plan?.design?.artifact;
  if (linked(design, 'Design snapshot')) {
    try {
      const {design: savedDesign} = JSON.parse(verifyProof(root, design));
      if (!savedDesign?.sourceProof?.path) throw new Error('Missing source proof');
      linked(savedDesign.sourceProof, 'Design source');
    } catch {
      evidenceIssue(design.path, 'Design snapshot source proof could not be read.');
    }
  }
  for (const reference of Object.values(record?.prerequisites ?? {})) linked(reference, 'Prerequisite handoff');
  // Hash the parsed checkpoint and the actual bytes of its proved sources, excluding the generated page.
  return {digest: sha256(JSON.stringify([task, [...inputs].sort()])), issues: [...issues.values()]};
}
