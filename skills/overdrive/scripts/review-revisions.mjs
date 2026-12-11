import {withWorkspaceLock} from './workspace-lock.mjs';
import {workspaceJoin} from './workspace-paths.mjs';
import {readFile} from 'node:fs/promises';

import { sha256 } from './evidence.mjs';
import {directFile, evidenceEntries} from './render-review.mjs';

export const noMaterialChanges = 'No material changes. Reused';

export async function withRevisionLock(root, scope, action) {
  return withWorkspaceLock(root,'.review-lock-'+sha256(scope.toLowerCase()),action,{
    busy:'Another review update is in progress for '+scope,
  });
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
