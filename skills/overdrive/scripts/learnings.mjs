import {storageRelative, workspaceLockFolder, assertStorageWritable, canonicalWorkspacePath, workspaceJoin} from './workspace-paths.mjs';
import { readFileSync } from 'node:fs';
import { chmod, link, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { assertText, readRepoFile, repoJson, repoPath, sha256, verifyProof, worktree } from './evidence.mjs';
import { directories, directFile } from './render-review.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

const path = '.hamon/learnings.md';
const marker = '<!-- overdrive-learning ';

function scopeName(value) {
  const scope = assertText(value, 'learning scope').trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scope) || scope.length > 64) {
    throw new Error('Use a short hyphen-separated learning scope such as csv-export');
  }
  return scope;
}

function sentence(value, label) {
  const text = assertText(value, label).trim();
  if (/[\r\n\0]/.test(text) || text.length > 300) throw new Error('Use one short line for ' + label);
  return text;
}

function lessonId({scope, when, action}) {
  return 'LEARNING-' + sha256(JSON.stringify([scope, when, action])).slice(0, 12).toUpperCase();
}

function learning(input) {
  const scope = scopeName(input?.scope);
  const when = sentence(input.when, 'when the learning applies');
  const action = sentence(input.action, 'the action to take');
  const source = input.evidence;
  const sourcePath = repoPath(source?.path);
  if (canonicalWorkspacePath(sourcePath) === path || canonicalWorkspacePath(sourcePath).startsWith('.hamon/scratch/')) {
    throw new Error('Use durable evidence outside the learnings file and scratch');
  }
  const evidence = {path: sourcePath, sha256: source.sha256, begin: source.begin, end: source.end};
  const task = input.task;
  if (task !== undefined && (typeof task !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(task))) {
    throw new Error('Use an exact, filename-safe task ID');
  }
  return {id: lessonId({scope, when, action}), scope, when, action, evidence, task};
}

async function readNotes(root) {
  if (!await directories(root, '.hamon')) return {contents: null, entries: []};
  const stat = await directFile(workspaceJoin(root, path));
  if (!stat) return {contents: null, entries: []};
  const contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readRepoFile(root, path));
  const entries = [];
  const ranges = new Map();
  const bom = contents.startsWith('\uFEFF') ? 1 : 0;
  const pattern = /^## (LEARNING-[A-F0-9]{12}) \(([a-z0-9-]+)\)\r?\n\r?\n- \*\*Applies when\*\* ([^\r\n]+)\r?\n- \*\*Action\*\* ([^\r\n]+)\r?\n- \[Evidence\]\(<[^\r\n]+>\)\r?\n<!-- overdrive-learning ([^\r\n]+) -->\r?$/gm;
  for (const match of contents.replace(/^\uFEFF/, '').matchAll(pattern)) {
    const [, id, scope, when, action, metadata] = match;
    const entry = learning({...JSON.parse(metadata), scope, when, action});
    if (entry.id !== id) throw new Error('Learning entry was edited without updating its ID: ' + id);
    entries.push(entry);
    ranges.set(id, [match.index + bom, match.index + bom + match[0].trimEnd().length]);
  }
  if (entries.length !== contents.split(/\r?\n/).filter(line => line.startsWith(marker)).length ||
      entries.length !== new Set(entries.map(entry => entry.id)).size) {
    throw new Error('Repair the incomplete or duplicate entry in ' + path);
  }
  return {contents, entries, ranges, mode: stat.mode & 0o777};
}

function render(root, {id, scope, when, action, evidence, task}) {
  const metadata = JSON.stringify({evidence, task}).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
  const linkPath = posix.relative(storageRelative(root, '.hamon'), storageRelative(root, evidence.path)).split('/').map(encodeURIComponent).join('/');
  return [
    '## ' + id + ' (' + scope + ')', '', '- **Applies when** ' + when, '- **Action** ' + action,
    '- [Evidence](<' + linkPath + '>)', marker + metadata + ' -->',
  ].join('\n');
}

function preview(root, notes, entry) {
  const previous = notes.entries.find(item => item.id === entry.id);
  if (previous && ['scope', 'when', 'action'].some(key => previous[key] !== entry[key])) {
    throw new Error('Learning ID conflicts with an existing entry: ' + entry.id);
  }
  const result = {path, id: entry.id, entry};
  if (!previous) return {...result, status: 'proposed'};
  try { verifyProof(root, previous.evidence); }
  catch { return {...result, status: 'refresh', entry: {...previous, evidence: entry.evidence}}; }
  return {...result, status: 'reused', entry: previous};
}

async function save(root, entry) {
  await requireWritableWorkspace(root);
  const folder = await directories(root, workspaceLockFolder(root, {legacyRoot: true}), true);
  const lock = join(folder, '.learnings-lock');
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Workspace learnings are being updated. Retry after the other save finishes.');
  }
  try {
    assertStorageWritable(root);
    const notes = await readNotes(root);
    const result = preview(root, notes, entry);
    if (result.status === 'reused') return result;
    const newline = notes.contents?.includes('\r\n') ? '\r\n' : '\n';
    const current = notes.contents ?? '# Workspace learnings';
    const rendered = render(root, result.entry).replaceAll('\n', newline);
    const separator = current.endsWith(newline) ? newline : newline + newline;
    const range = notes.ranges?.get(result.id);
    const updated = range ? current.slice(0, range[0]) + rendered + current.slice(range[1]) :
      current + separator + rendered + newline;
    const staged = join(lock, 'learnings.md');
    await writeFile(staged, updated,
      {flag: 'wx', mode: notes.mode ?? 0o644});
    if (notes.mode !== undefined) await chmod(staged, notes.mode);
    if ((await readNotes(root)).contents !== notes.contents) throw new Error('Workspace learnings changed during save. Retry.');
    verifyProof(root, entry.evidence);
    if (notes.contents === null) await link(staged, workspaceJoin(root, path));
    else await rename(staged, workspaceJoin(root, path));
    return {...result, status: range ? 'refreshed' : 'saved'};
  } finally {
    await rm(lock, {recursive: true});
  }
}

async function main([command, value, ...rest]) {
  if (!['preview', 'save', 'find'].includes(command) || !value || rest.length) {
    throw new Error('Usage: learnings.mjs preview|save REQUEST_PATH_OR_- | find SCOPE');
  }
  const root = worktree();
  if (command === 'find') {
    const scope = scopeName(value);
    const notes = await readNotes(root);
    const entries = [];
    let stale = 0;
    for (const entry of notes.entries.filter(entry => entry.scope === scope).reverse()) {
      try {
        verifyProof(root, entry.evidence);
        entries.push(entry);
      } catch {
        stale++;
      }
    }
    return {path, scope, entries: entries.slice(0, 3), total: entries.length, stale};
  }
  const input = value === '-' ? JSON.parse(readFileSync(0, 'utf8')) : repoJson(root, value);
  const entry = learning(input);
  verifyProof(root, entry.evidence);
  if (command === 'save') return save(root, entry);
  return preview(root, await readNotes(root), entry);
}

main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
