import {canonicalWorkspacePath} from './workspace-paths.mjs';
import {readRepoFile, directPath, sha256} from './repo-evidence.mjs';
import {lstatSync} from 'node:fs';
import {git} from './evidence.mjs';

// Preserve the complete original file, including its final line boundary.
// This proves byte retention; approved assertions and real results still govern behavior.
export function preservesTestBytes(before, after, {allowEqual = false} = {}) {
 if (!Buffer.isBuffer(before) || !Buffer.isBuffer(after)) return false;
 if (allowEqual && before.equals(after)) return true;
 return after.length > before.length && (!before.length || before.at(-1) === 10) && after.subarray(0, before.length).equals(before);
}

export function additiveCandidateTest(before, after, path, options) {
 const a = before.files.find(file => canonicalWorkspacePath(file.path) === path), b = after.files.find(file => canonicalWorkspacePath(file.path) === path);
 return Boolean(a && b && a.mode === b.mode && ['100644', '100755'].includes(a.mode) && preservesTestBytes(before.read(path), after.read(path), options));
}

export function proposedTestAddition(root, baseline, path, addition) {
 if (!addition || typeof addition.append!=='string' || !addition.append.length || !/^[0-9a-f]{64}$/.test(addition.afterSha256) || addition.afterSha256 === addition.beforeSha256) return false;
 const current = readRepoFile(root, path), original = baseline.files.find(file => canonicalWorkspacePath(file.path) === path);
 const proposed=Buffer.concat([current,Buffer.from(addition.append,'utf8')]);
 if(sha256(proposed)!==addition.afterSha256||!preservesTestBytes(current,proposed))return false;
 const mode=lstatSync(directPath(root,path)).mode&0o111?'100755':'100644';
 return Boolean(original && original.mode===mode && sha256(current) === addition.beforeSha256 && preservesTestBytes(baseline.read(path), current, {allowEqual: true}));
}

export function legacyTestAddition(root, record, current, path) {
 const original = record.inventory.files.find(file => canonicalWorkspacePath(file.path) === path), file = current.files.find(file => canonicalWorkspacePath(file.path) === path);
 if (!original || !file || original.mode !== file.mode || !['100644', '100755'].includes(file.mode) || !record.inventory.base) return false;
 try {
  const before = git(root, 'show', record.inventory.base + ':' + path);
  // Dirty/untracked starting bytes are not recoverable from a commit: retain the correction route.
  if (sha256(before) !== original.sha256) return false;
  const after = current.commit ? git(root, 'show', current.commit + ':' + path) : current.view === 'index' ? git(root, 'show', ':' + path) : readRepoFile(root, path);
  return sha256(after) === file.sha256 && preservesTestBytes(before, after);
 } catch { return false; }
}
