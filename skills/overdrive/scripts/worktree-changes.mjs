import {canonicalWorkspacePath, workspaceJoin} from './workspace-paths.mjs';
import { execFile } from 'node:child_process';
import { constants, realpathSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join, posix } from 'node:path';
import {promisify} from 'node:util';
import { git, repoPath, worktree } from './evidence.mjs';
import { directories, directFile } from './render-review.mjs';

const run = promisify(execFile);
const diffLimit = 256 * 1024;
const gitOptions = ['-c', 'core.fsmonitor=false', '--no-optional-locks'];

export function worktreeChanges(root) {
  try {
    if (worktree(root) !== realpathSync(root)) return null;
  } catch {
    return null;
  }
  const states = {M: 'Modified', T: 'Type changed', A: 'Added', D: 'Deleted', R: 'Renamed', C: 'Copied'};
  const conflicts = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
  try {
    const records = git(root, ...gitOptions, 'status', '--porcelain=v1', '-z', '--untracked-files=all',
      '--ignore-submodules=none', '--renames', '--', '.', ':(top,exclude).hamon', ':(top,exclude).overdrive').toString().split('\0').slice(0, -1);
    const files = new Map();
    for (let i = 0; i < records.length; i += 1) {
      const record = records[i];
      const status = record.slice(0, 2);
      const path = record.slice(3);
      // Porcelain's NUL-delimited rename and copy entries put the new path first.
      const previous = /[RC]/.test(status) ? records[++i] : undefined;
      const change = status === '??' ? {untracked: true} : conflicts.has(status) ? {conflict: true} :
        {staged: states[status[0]], unstaged: states[status[1]]};
      files.set(path, {...files.get(path), path, ...(previous ? {previous} : {}), ...change});
    }
    return {files: [...files.values()]};
  } catch {
    return {error: 'Git could not read the worktree status.'};
  }
}

function visiblePath(path) {
  try { return !['.hamon','.overdrive'].includes(repoPath(path).split('/')[0].toLowerCase()); }
  catch { return false; }
}

async function patch(root, args) {
  let bytes;
  try {
    ({stdout: bytes} = await run('git', [...gitOptions, '--literal-pathspecs', 'diff', '--no-color',
      '--no-ext-diff', '--no-textconv', '--no-relative', '--unified=3', ...args],
    {cwd: root, encoding: 'buffer', maxBuffer: diffLimit, timeout: 4000}));
  } catch (error) {
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return {notice: 'Diff is too large to preview.'};
    return {notice: 'Git could not read this diff.'};
  }

  let text;
  try { text = new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
  catch { return {notice: 'This diff contains non-UTF-8 content.'}; }
  if (!text) return {notice: 'No text changes are available.'};
  return boundedPatch(text.replace(/\n$/, '').split('\n'));
}

function boundedPatch(lines) {
  const lineLimit = 500;
  return {patch: lines.slice(0, lineLimit).join('\n'),
    ...(lines.length > lineLimit ? {notice: `Showing the first ${lineLimit} lines of the diff.`} : {})};
}

async function untrackedPatch(root, path) {
  let file;
  try {
    const parent = posix.dirname(path);
    if (parent !== '.' && !await directories(root, parent)) return {notice: 'This file is no longer available.'};
    const filename = workspaceJoin(root, path);
    const stat = await directFile(filename);
    if (!stat) return {notice: 'This file is no longer available.'};
    if (stat.size > diffLimit) return {notice: 'File is too large to preview.'};
    file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const opened = await file.stat();
    if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino) {
      return {notice: 'The file changed while opening the preview.'};
    }
    const buffer = Buffer.alloc(opened.size < diffLimit ? opened.size + 1 : diffLimit + 1);
    const {bytesRead} = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > diffLimit) return {notice: 'File is too large to preview.'};
    if (bytesRead !== opened.size) return {notice: 'The file changed while reading the preview.'};
    if (!bytesRead) return {notice: 'Empty file.'};
    const bytes = buffer.subarray(0, bytesRead);
    if (bytes.includes(0)) return {notice: 'Binary file.'};
    let text;
    try { text = new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
    catch { return {notice: 'This file contains non-UTF-8 content.'}; }
    const lines = text.replace(/\n$/, '').split('\n');
    return boundedPatch([`@@ -0,0 +1,${lines.length} @@`, ...lines.map(line => '+' + line),
      ...(text.endsWith('\n') ? [] : ['\\ No newline at end of file'])]);
  } catch {
    return {notice: 'This file type cannot be previewed.'};
  } finally {
    await file?.close();
  }
}

export async function worktreeFileDiff(root, path) {
  if (!visiblePath(path)) return null;
  const file = worktreeChanges(root)?.files?.find(item => canonicalWorkspacePath(item.path) === path);
  if (!file) return null;
  const sections = [];
  if (file.conflict) sections.push({kind: 'conflict', ...await patch(root, ['--cc', '--', path])});
  if (file.staged) {
    const paths = visiblePath(file.previous) ? [file.previous, path] : [path];
    sections.push({kind: 'staged', ...await patch(root, ['--cached', '--find-renames', '--', ...paths])});
  }
  if (file.unstaged) sections.push({kind: 'unstaged', ...await patch(root, ['--', path])});
  if (file.untracked) sections.push({kind: 'untracked', ...await untrackedPatch(root, path)});
  return {path, sections};
}
