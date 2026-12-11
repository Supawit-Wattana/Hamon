import {workspaceJoin} from './workspace-paths.mjs';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { worktree } from './evidence.mjs';

const begin = '<!-- hamon-overdrive:begin -->';
const end = '<!-- hamon-overdrive:end -->';
const block = [
  begin,
  '## Hamon Overdrive',
  '',
  'For delivery work in this repository, load the installed `overdrive` skill. Read the current `.hamon` checkpoint for existing work. Keep context-only exploration read-only.',
  '',
  '- Follow the accepted roadmap and its declared gate rules. Pass the Approve gate on the exact plan before implementation.',
  '- Design and write tests first. Record the expected failure before production edits. Correct an existing test only when it conflicts with an approved requirement and record the correction.',
  '- Verify Quality for the exact candidate before the authorized Git handoff. Use required guardrail hooks for covered edits.',
  '- Report the next action and its owner.',
  end,
].join('\n');
const safeOpen = constants.O_NOFOLLOW | constants.O_NONBLOCK;

function sameVersion(expected, actual) {
  return actual.isFile() && actual.nlink === 1 &&
    ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs'].every(key => expected[key] === actual[key]);
}

async function inspect(path) {
  const stat = await lstat(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!stat) return {status: 'missing-file'};
  if (!stat.isFile() || stat.nlink !== 1) {
    return {status: 'conflict', reason: 'Expected an independent regular file'};
  }

  const file = await open(path, constants.O_RDONLY | safeOpen);
  let bytes;
  try {
    if (!sameVersion(stat, await file.stat())) throw new Error('AGENTS.md changed during inspection. Retry.');
    bytes = await file.readFile();
  } finally {
    await file.close();
  }

  let content;
  try {
    content = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    return {status: 'conflict', reason: 'Expected a UTF-8 Markdown file'};
  }
  if (content.includes('\0')) return {status: 'conflict', reason: 'Expected a UTF-8 Markdown file'};

  const lines = content.split(/\r?\n/);
  const markers = lines.filter(line => line.includes(begin) || line.includes(end));
  if (markers.length) {
    const start = lines.indexOf(begin);
    if (markers.length === 2 && start >= 0 && lines.slice(start, start + block.split('\n').length).join('\n') === block) {
      return {status: 'present'};
    }
    return {status: 'conflict', reason: 'Managed block was edited, duplicated, or incomplete'};
  }

  const newline = content.match(/\r?\n/)?.[0] ?? '\n';
  const separator = !content || content.endsWith(newline + newline) ? '' :
    content.endsWith('\n') ? newline : newline + newline;
  return {status: 'missing-block', stat, append: separator + block.replaceAll('\n', newline) + newline};
}

function requireEditable(path, result) {
  if (result.status === 'conflict') throw new Error('Conflict at ' + path + '. ' + result.reason);
}

async function apply(root, path) {
  const before = await inspect(path);
  requireEditable(path, before);
  if (before.status === 'present') return before;

  const lock = workspaceJoin(root, '.hamon-overdrive-instructions');
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Another project instruction update is in progress at ' + lock + '. Retry after it finishes.');
  }
  try {
    const result = await inspect(path);
    requireEditable(path, result);
    if (result.status === 'present') return result;
    if (result.status === 'missing-file') {
      await writeFile(path, block + '\n', {flag: 'wx'});
      return {status: 'created'};
    }
    const file = await open(path, constants.O_WRONLY | constants.O_APPEND | safeOpen);
    try {
      if (!sameVersion(result.stat, await file.stat()) || !sameVersion(result.stat, await lstat(path))) {
        throw new Error('AGENTS.md changed before the append. Retry.');
      }
      await file.writeFile(result.append);
    } finally {
      await file.close();
    }
    return {status: 'appended'};
  } finally {
    await rmdir(lock);
  }
}

async function main() {
  const [action] = process.argv.slice(2);
  if (process.argv.length !== 3 || !['inspect', 'apply'].includes(action)) {
    throw new Error('Usage: wizard-instructions.mjs inspect|apply');
  }
  const root = worktree();
  const path = workspaceJoin(root, 'AGENTS.md');
  const {status, reason} = action === 'apply' ? await apply(root, path) : await inspect(path);
  console.log(JSON.stringify({path, status, ...(reason && {reason})}));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
