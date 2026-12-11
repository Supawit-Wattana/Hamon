import {workspaceJoin,storageRelative} from './workspace-paths.mjs';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { directories } from './render-review.mjs';

export const workspaceVersionPath = '.hamon/workspace.json';
// Bump when the persisted workspace layout changes and update the migration accordingly.
export const workspaceSchemaVersion = 4;

export async function inspectWorkspaceVersion(workdir) {
  const result = {path: storageRelative(workdir,workspaceVersionPath), supported: workspaceSchemaVersion, workspace: null};
  if (!await directories(workdir, '.hamon')) return {...result, status: 'missing'};

  let file;
  try {
    file = await open(workspaceJoin(workdir, workspaceVersionPath), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if (!(await file.stat()).isFile()) return {...result, status: 'invalid'};
    const buffer = Buffer.alloc(1025);
    const {bytesRead} = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > 1024) return {...result, status: 'invalid'};
    const version = JSON.parse(buffer.subarray(0, bytesRead).toString('utf8'))?.schemaVersion;
    if (!Number.isSafeInteger(version) || version < 1) return {...result, status: 'invalid'};
    const status = version === workspaceSchemaVersion ? 'current' : version < workspaceSchemaVersion ? 'older' : 'newer';
    return {...result, workspace: version, status};
  } catch (error) {
    return {...result, status: error.code === 'ENOENT' ? 'legacy' : 'invalid'};
  } finally {
    await file?.close();
  }
}

export function workspaceVersionBlocker(version, mode, {unitKind = 'legacy-task'} = {}) {
  if (version.status === 'newer') {
    return `Workspace version ${version.workspace} is newer than supported version ${version.supported}. Load a compatible Overdrive installation before updating it.`;
  }
  if (version.status === 'invalid') {
    return `Invalid or unreadable workspace version at ${version.path}. Restore a valid marker before updating the workspace.`;
  }
  if (unitKind === 'milestone' && ![3,4].includes(version.workspace) && mode !== 'migrate') {
    return 'Milestone writes require workspace version 3 or 4. Run Spin migrate first.';
  }
  if (version.status === 'older' && mode !== 'migrate' && ![2,3].includes(version.workspace)) {
    return `Workspace version ${version.workspace} requires migration to ${version.supported}. Run Overdrive migrate first.`;
  }
}

export function assertWorkspaceVersion(version, mode, options) {
  const blocker = workspaceVersionBlocker(version, mode, options);
  if (blocker) throw new Error(blocker);
}

export async function requireWritableWorkspace(workdir, options) {
  assertWorkspaceVersion(await inspectWorkspaceVersion(workdir), undefined, options);
}
