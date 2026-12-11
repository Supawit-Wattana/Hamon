import {workspaceJoin,workspaceLockFolder,assertStorageWritable} from './workspace-paths.mjs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { sha256 } from './evidence.mjs';
import { directories, directFile, evidenceEntries } from './render-review.mjs';

export const noMaterialChanges = 'No material changes. Reused';

export async function withRevisionLock(root, scope, action) {
  const scratch = await directories(root, workspaceLockFolder(root), true);
  const lock = join(scratch, '.review-lock-' + sha256(scope.toLowerCase()));
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Another review update is in progress for ' + scope);
  }
  try { assertStorageWritable(root); return await action(); }
  finally { await rm(lock, {recursive: true}); }
}

export function newestRevision(a, b) {
  return b.time.localeCompare(a.time) || b.path.localeCompare(a.path, 'en', {numeric: true});
}

export async function latestJsonRevision(root, folder, validName, decode) {
  const revisions = [];
  for (const file of await evidenceEntries(root, folder)) {
    const version = file.name.slice(0, -5);
    if (!file.isFile() || !file.name.endsWith('.json') || !validName.test(version)) continue;
    const path = folder + '/' + file.name;
    const stat = await directFile(workspaceJoin(root, path));
    if (!stat) continue;
    try {
      const {time, content} = decode(JSON.parse(await readFile(workspaceJoin(root, path))), version);
      revisions.push({path, time: time ?? stat.mtime.toISOString(), content});
    } catch {
      // Invalid historical evidence is reported by Review and cannot be reused.
    }
  }
  return revisions.sort(newestRevision)[0];
}

export function revisionResult(path, reused) {
  return {path, reused, ...(reused ? {message: noMaterialChanges} : {})};
}
