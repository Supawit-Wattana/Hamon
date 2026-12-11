import {canonicalWorkspacePath, legacyWorkspacePath, sameWorkspaceValue, workspaceJoin} from './workspace-paths.mjs';
import { link, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertText, proof, repoJson, repoPath, sha256, verifyProof, worktree } from './evidence.mjs';
import { directories, entries } from './render-review.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

const storage = '.hamon/evidence/recurrence';
const patternPath = pattern => `${storage}/${sha256(pattern)}`;
const observationPath = (pattern, id) => `${patternPath(pattern)}/observation-${sha256(id)}.json`;
const alertPath = (pattern, change) => `${patternPath(pattern)}/alert-${sha256(change ?? '')}.json`;
const identity = (value, label) => assertText(value, label).trim();

function saved(root, path) {
  try {
    return repoJson(root, path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function publish(root, pattern, path, data) {
  await requireWritableWorkspace(root);
  await directories(root, patternPath(pattern), true);
  const scratch = await directories(root, '.hamon/scratch', true);
  const temporary = await mkdtemp(join(scratch, 'recurrence-'));
  try {
    const staged = join(temporary, 'receipt.json');
    await writeFile(staged, JSON.stringify(data, null, 2) + '\n', {mode: 0o600});
    try {
      await link(staged, workspaceJoin(root, path));
      return data;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      return repoJson(root, path);
    }
  } finally {
    await rm(temporary, {recursive: true, force: true});
  }
}

async function observations(root, dir) {
  const verified = [];
  const fingerprints = new Set();
  const unavailableEvidence = new Set();
  const files = await entries(await directories(root, dir));
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!/^observation-[a-f0-9]{64}\.json$/.test(file.name)) continue;
    const path = `${dir}/${file.name}`;
    const item = repoJson(root, path);
    if (path !== observationPath(identity(item.pattern, 'recurrence pattern'), item.occurrence)) {
      throw new Error('Invalid recurrence observation: ' + path);
    }
    try {
      verifyProof(root, item.source);
    } catch {
      unavailableEvidence.add(canonicalWorkspacePath(item.source.path));
      continue;
    }
    if (fingerprints.has(item.source.sha256)) continue;
    fingerprints.add(item.source.sha256);
    verified.push(item);
  }
  return {verified, fingerprints, unavailableEvidence: [...unavailableEvidence]};
}

function recurrenceReport(root, pattern, change, {verified, unavailableEvidence}) {
  const occurrences = verified.filter(item => item.classification !== 'material-change');
  const changeEvidence = change === undefined ? [] : verified.filter(item => item.change === change);
  const alert = alertPath(pattern, change);
  const acknowledged = saved(root, alert) !== null;
  const enoughEvidence = occurrences.length >= 2 && (change === undefined ||
    (saved(root, alertPath(pattern)) !== null && changeEvidence.length > 0));
  return {pattern, ...(change === undefined ? {} : {change, changeEvidence}), count: occurrences.length,
    occurrences, unavailableEvidence, pending: enoughEvidence && !acknowledged,
    alert: enoughEvidence || acknowledged ? alert : null};
}

async function inspect(root, pattern, change) {
  const found = await observations(root, patternPath(pattern));
  return {report: recurrenceReport(root, pattern, change, found), fingerprints: found.fingerprints};
}

export async function pendingRecurrence(root, warnings) {
  const pending = [];
  for (const folder of await entries(await directories(root, storage)).catch(() => {
    warnings.push('Unreadable recurrence evidence: ' + storage);
    return null;
  })) {
    if (!folder.isDirectory() || !/^[a-f0-9]{64}$/.test(folder.name)) continue;
    const path = storage + '/' + folder.name;
    try {
      const found = await observations(root, path);
      const pattern = found.verified[0]?.pattern;
      if (!pattern) continue;
      const changes = new Set(found.verified.map(item => item.change));
      changes.add(undefined);
      for (const change of changes) {
        const report = recurrenceReport(root, pattern, change, found);
        if (!report.pending) continue;
        const evidence = change === undefined ? report.occurrences : report.changeEvidence;
        pending.push({pattern, ...(change === undefined ? {} : {change}), count: report.count,
          evidence: evidence.slice(0, 2).map(item => item.source.path)});
      }
    } catch {
      warnings.push('Unreadable recurrence evidence: ' + path);
    }
  }
  pending.sort((a, b) => a.pattern.localeCompare(b.pattern) || (a.change ?? '').localeCompare(b.change ?? ''));
  return {pendingRecurrence: pending.slice(0, 5), pendingRecurrenceCount: pending.length};
}

async function record(root, input) {
  const pattern = identity(input?.pattern, 'recurrence pattern');
  const classification = input.classification ?? 'material';
  if (['retry', 'expected-red', 'approved-scope-change'].includes(classification)) {
    const {report} = await inspect(root, pattern);
    return {...report, observation: null};
  }
  if (!['material', 'material-change'].includes(classification)) {
    throw new Error('Unknown recurrence classification: ' + classification);
  }

  const occurrence = identity(input.occurrence, 'occurrence ID');
  const change = input.change === undefined ? undefined : identity(input.change, 'material change ID');
  if (classification === 'material-change' && change === undefined) throw new Error('Missing material change ID');
  const evidence = repoPath(input.evidence);
  if (!legacyWorkspacePath(evidence).startsWith('.overdrive/evidence/') || canonicalWorkspacePath(evidence).startsWith(storage + '/')) {
    throw new Error('Save durable evidence under .hamon/evidence/ outside the recurrence receipts');
  }
  if (change !== undefined && !saved(root, alertPath(pattern))) {
    throw new Error('A material change needs an acknowledged initial recurrence alert');
  }
  const item = {pattern, occurrence, task: identity(input.task, 'task ID'),
    stage: assertText(input.stage, 'stage or check'), symptom: assertText(input.symptom, 'symptom'),
    impact: assertText(input.impact, 'impact'), source: proof(root, evidence),
    ...(classification === 'material-change' ? {classification} : {}),
    ...(change === undefined ? {} : {change})};
  const path = observationPath(pattern, occurrence);
  const previous = saved(root, path);
  if (!previous) {
    const {report, fingerprints} = await inspect(root, pattern, change);
    if (fingerprints.has(item.source.sha256)) return {...report, observation: null};
  }
  const persisted = previous ?? await publish(root, pattern, path, item);
  if (!sameWorkspaceValue(persisted, item)) {
    throw new Error('A different observation already uses occurrence ID ' + occurrence);
  }
  const {report} = await inspect(root, pattern, change);
  return {...report, observation: path};
}

async function main([command, ...args]) {
  const root = worktree();
  if (command === 'record' && args.length === 1) return record(root, JSON.parse(args[0]));
  if (['inspect', 'acknowledge'].includes(command) && [1, 2].includes(args.length)) {
    const pattern = identity(args[0], 'recurrence pattern');
    const change = args[1] === undefined ? undefined : identity(args[1], 'material change ID');
    const {report} = await inspect(root, pattern, change);
    if (command === 'inspect') return report;
    if (!report.alert) throw new Error('No evidenced recurrence alert to acknowledge');
    if (report.pending) {
      const references = observations => observations.map(item => observationPath(pattern, item.occurrence));
      await publish(root, pattern, report.alert, {pattern, count: report.count, observations: references(report.occurrences),
        ...(change === undefined ? {} : {change, changeEvidence: references(report.changeEvidence)})});
    }
    return {...report, pending: false};
  }
  throw new Error('Usage: recurrence.mjs record JSON | inspect PATTERN [CHANGE] | acknowledge PATTERN [CHANGE]');
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  try {
    console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
