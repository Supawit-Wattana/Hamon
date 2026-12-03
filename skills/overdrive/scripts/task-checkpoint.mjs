import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { directories, directFile, entries } from './render-review.mjs';
import { proof, readRepoFile, repoJson, sha256, verifyProof } from './evidence.mjs';

export const workflowFolder = '.overdrive/evidence/workflow';
const taskFolder = '.overdrive/tasks';
const taskId = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const stages = ['groom', 'plan', 'implementation', 'review', 'quality', 'handoff', 'done'];
const statuses = ['pending', 'in-progress', 'blocked', 'paused', 'done'];
const text = value => typeof value === 'string' && value.trim();
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const commitId = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
const wholeFileProof = proof => text(proof?.path) && digest(proof.sha256) &&
  proof.begin === undefined && proof.end === undefined;
const contextProof = proof => wholeFileProof(proof) &&
  /^\.overdrive\/evidence\/context\/[a-z0-9][a-z0-9._-]*\.json$/i.test(proof.path);

function isWorkflowPath(value) {
  return typeof value === 'string' && value.startsWith(workflowFolder + '/') &&
    /^[^/\\\0\r\n]+\.json$/.test(value.slice(workflowFolder.length + 1));
}

function parseCheckpoint(body, id, path) {
  const starts = [...body.matchAll(/^```overdrive-checkpoint[ \t]*\r?$/gm)];
  if (!starts.length) return {id, path};
  const block = body.match(/^```overdrive-checkpoint[ \t]*\r?\n([^]*?)^```[ \t]*\r?$/m);
  if (starts.length !== 1 || !block) throw new Error('Expected one complete checkpoint block');
  const saved = JSON.parse(block[1]);
  if (![1, 2].includes(saved?.schemaVersion) || !stages.includes(saved.stage) || !statuses.includes(saved.status) ||
      !['owner', 'next', 'blocker'].every(key => saved[key] === undefined || text(saved[key])) ||
      !['workflow', 'checks', 'handoff'].every(key => saved[key] === undefined || isWorkflowPath(saved[key])) ||
      (saved.candidate !== undefined && !digest(saved.candidate)) ||
      (saved.commit !== undefined && !commitId(saved.commit)) ||
      (saved.roadmap !== undefined && !wholeFileProof(saved.roadmap)) ||
      (saved.contextDispatch !== undefined && !contextProof(saved.contextDispatch)) ||
      !['qualityDecision', 'findings'].every(key => saved[key] === undefined ||
        (wholeFileProof(saved[key]) && saved.workflow && saved.candidate))) {
    throw new Error('Invalid or unsupported checkpoint');
  }
  if ((saved.stage === 'done') !== (saved.status === 'done')) {
    throw new Error('Checkpoint stage and status must both be done to claim completion');
  }
  if (saved.schemaVersion === 2) {
    if (['blocked', 'paused'].includes(saved.status) && (!saved.owner || !saved.next)) {
      throw new Error('A blocked or paused checkpoint needs an owner and next action');
    }
    if (saved.stage === 'done' && (!saved.workflow || !saved.candidate || !saved.handoff)) {
      throw new Error('A completed checkpoint needs a workflow, candidate and handoff receipt');
    }
  }
  return {...saved, id, path};
}

async function readCheckpoint(root, id) {
  const path = `${taskFolder}/${id}.md`;
  const filename = join(root, path);
  if (!await directFile(filename)) return null;
  return parseCheckpoint(await readFile(filename, 'utf8'), id, path);
}

export function currentTaskCheckpoint(root, id) {
  if (!taskId.test(id)) throw new Error('Supply an exact, filename-safe task ID');
  const path = `${taskFolder}/${id}.md`;
  try {
    return parseCheckpoint(readRepoFile(root, path).toString('utf8'), id, path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function taskCheckpoint(root, id, warnings) {
  if (!taskId.test(id)) throw new Error('Supply an exact, filename-safe task ID');
  if (!await directories(root, taskFolder)) return null;
  return load(root, id, warnings);
}

async function load(root, id, warnings) {
  const path = `${taskFolder}/${id}.md`;
  try {
    const saved = await readCheckpoint(root, id);
    if (saved?.schemaVersion === 1 && ['blocked', 'paused'].includes(saved.status) && (!saved.owner || !saved.next)) {
      warnings.push(`Legacy checkpoint needs an owner and next action: ${path}`);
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
    if (!file.isFile() || !file.name.endsWith('.md')) continue;
    const id = file.name.slice(0, -3);
    if (!taskId.test(id)) continue;
    const checkpoint = await load(root, id, warnings);
    if (checkpoint?.stage || checkpoint?.issue) result.set(id, checkpoint);
  }
  return result;
}

export const isUnfinished = (checkpoint, handoff) =>
  Boolean(checkpoint.stage) && (checkpoint.stage !== 'done' || handoff?.state !== 'verified');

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
  const handoffPath = task.handoff ?? task.workflow?.replace(/\.json$/, '-handoff.json');
  const handoff = json(handoffPath, 'Handoff receipt', task.handoff !== undefined || task.stage === 'done');
  const taskChecks = task.checks ?? task.workflow?.replace(/\.json$/, '-checks.json');
  const checkPaths = new Set([taskChecks, handoff?.checks]);
  for (const path of checkPaths) {
    const checks = json(path, 'Checks receipt', Boolean(path && (path === task.checks || path === handoff?.checks)));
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
    [task.findings, 'Candidate findings'], [task.qualityDecision, 'Quality decision'],
    [handoff?.endpoint, 'Hosted endpoint observation'], [handoff?.findings, 'Handoff findings'],
    [handoff?.qualityDecision, 'Handoff Quality decision'],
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
