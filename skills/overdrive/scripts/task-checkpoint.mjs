import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { directories, directFile, entries } from './render-review.mjs';
import { readRepoFile } from './evidence.mjs';

export const workflowFolder = '.overdrive/evidence/workflow';
const taskFolder = '.overdrive/tasks';
const taskId = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const stages = ['groom', 'plan', 'implementation', 'review', 'quality', 'handoff', 'done'];
const statuses = ['pending', 'in-progress', 'blocked', 'paused', 'done'];
const text = value => typeof value === 'string' && value.trim();
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const wholeFileProof = proof => text(proof?.path) && digest(proof.sha256) &&
  proof.begin === undefined && proof.end === undefined;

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
  if (saved?.schemaVersion !== 1 || !stages.includes(saved.stage) || !statuses.includes(saved.status) ||
      !['owner', 'next', 'blocker'].every(key => saved[key] === undefined || text(saved[key])) ||
      !['workflow', 'checks'].every(key => saved[key] === undefined || isWorkflowPath(saved[key])) ||
      (saved.candidate !== undefined && !digest(saved.candidate)) ||
      (saved.roadmap !== undefined && !wholeFileProof(saved.roadmap)) ||
      !['qualityDecision', 'findings'].every(key => saved[key] === undefined ||
        (wholeFileProof(saved[key]) && saved.workflow && saved.candidate))) {
    throw new Error('Invalid or unsupported checkpoint');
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
  try { return await readCheckpoint(root, id); }
  catch {
    warnings.push(`Unreadable task checkpoint: ${taskFolder}/${id}.md`);
    return null;
  }
}

export async function taskCheckpoints(root, warnings) {
  const result = new Map();
  for (const file of await entries(await directories(root, taskFolder))) {
    if (!file.isFile() || !file.name.endsWith('.md')) continue;
    const id = file.name.slice(0, -3);
    if (!taskId.test(id)) continue;
    const checkpoint = await load(root, id, warnings);
    if (checkpoint?.stage) result.set(id, checkpoint);
  }
  return result;
}

export const isUnfinished = ({stage, status}) => stage !== 'done' && status !== 'done';
