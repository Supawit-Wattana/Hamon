import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {storageRelative} from './workspace-paths.mjs';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const reviewJson = data => JSON.stringify(data).replaceAll('<', '\\u003c');
const digestPattern = /^[0-9a-f]{64}$/;

export function assertText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing ' + label);
  return value;
}

export function repoPath(path) {
  assertText(path, 'repository-relative path');
  if (/[\\\0\r\n]/.test(path) || path.split('/').some(part =>
    !part || part === '.' || part === '..' || part.toLowerCase() === '.git')) {
    throw new Error('Invalid repository-relative path: ' + path);
  }
  return path;
}

export function directPath(root, path, allowLink = false) {
  let current = root;
  const parts = storageRelative(root,repoPath(path)).split('/');
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const stats = lstatSync(current);
    if (index < parts.length - 1 ? !stats.isDirectory() :
      !stats.isFile() && !(allowLink && stats.isSymbolicLink())) {
      throw new Error('Expected a direct worktree file: ' + path);
    }
  }
  return current;
}

export const readRepoFile = (root, path) => readFileSync(directPath(root, path));
export const repoJson = (root, path) => JSON.parse(readRepoFile(root, path));

function sectionBytes(bytes, begin, end) {
  if (begin === undefined && end === undefined) return bytes;
  function marker(value) {
    const needle = Buffer.from(assertText(value, 'section marker'));
    const at = bytes.indexOf(needle);
    if (at < 0 || bytes.indexOf(needle, at + needle.length) >= 0) {
      throw new Error('Section markers must occur exactly once');
    }
    return {at, size: needle.length};
  }
  const first = marker(begin);
  const last = marker(end);
  if (last.at <= first.at + first.size) throw new Error('Invalid source section range');
  return bytes.subarray(first.at + first.size, last.at);
}

export function proof(root, path, begin, end) {
  return {path:storageRelative(root,path), ...(begin === undefined ? {} : {begin, end}),
    sha256: sourceDigest(readRepoFile(root, path), begin, end)};
}

export const sourceDigest = (bytes, begin, end) => sha256(sectionBytes(bytes, begin, end));

export function verifyProof(root, reference) {
  if (!digestPattern.test(reference?.sha256 ?? '')) throw new Error('Missing source revision digest');
  const bytes = sectionBytes(readRepoFile(root, reference.path), reference.begin, reference.end);
  if (sha256(bytes) !== reference.sha256) {
    throw new Error('Stale source revision: ' + reference.path);
  }
  return bytes;
}

