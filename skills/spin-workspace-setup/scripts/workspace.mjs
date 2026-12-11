import {workspaceJoin,selectedStorage,storageRelative,workspaceLockFolder,assertStorageWritable} from '../../overdrive/scripts/workspace-paths.mjs';
import {migrateStorage,domainDirectories} from '../../overdrive/scripts/workspace-migrate.mjs';
import {auditOperation} from '../../overdrive/scripts/review-page.mjs';
import { constants } from 'node:fs';
import { link, mkdir, open, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { git, worktree } from '../../overdrive/scripts/evidence.mjs';
import { directories, directFile } from '../../overdrive/scripts/render-review.mjs';
import { refreshWorkspaceReview } from '../../overdrive/scripts/workspace-review.mjs';
import { assertWorkspaceVersion, inspectWorkspaceVersion, workspaceSchemaVersion, workspaceVersionPath } from '../../overdrive/scripts/workspace-layout.mjs';

const storage = domainDirectories.filter(path=>path!=='review').map(path=>'.hamon/'+path);
let ignored,ignoredPaths,rules;
function selectIgnoreRules(root){ignored=selectedStorage(root)==='.hamon'?['scratch/','review/','runtime/']:['scratch/','review/','guardrail.json','multi-agent/'];ignoredPaths=ignored.map(path=>selectedStorage(root)+'/'+path);rules=ignored.map(path=>'/'+path);}
async function locateWorkspace() {
  try { return {workdir: worktree(), inGit: true}; }
  catch (error) {
    // Distinguish a project that predates Git from a broken or inaccessible repository.
    if (error.code !== 'ENOENT' &&
        !(error.status === 128 && /^fatal: not a git repository\b/.test(String(error.stderr)))) throw error;
    return {workdir: await realpath(process.cwd()), inGit: false};
  }
}

function isIgnored(root, path) {
  try { git(root, 'check-ignore', '--no-index', '-q', '--', path); }
  catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
  return true;
}

async function ensureIgnoreFile(filename, root, inGit, unsafeAudit) {
  const file = await open(filename, constants.O_CREAT | constants.O_RDWR | constants.O_APPEND | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Expected a regular workspace ignore file: ' + filename);
    const contents = await file.readFile('utf8');
    const lines = contents.split(/\r?\n/);
    // Before Git exists, only a trailing block of required rules guarantees that earlier negations lose.
    const tail = new Set();
    if (!inGit) {
      for (const line of lines.reverse()) {
        if (rules.includes(line)) tail.add(line);
        else if (line && !line.startsWith('#')) break;
      }
    }
    const missing = rules.filter((rule, index) => inGit
      ? !lines.includes(rule) || !(unsafeAudit && ignoredPaths[index] === selectedStorage(root)+'/review/') && !isIgnored(root, ignoredPaths[index])
      : !tail.has(rule));
    if (missing.length) {
      if (stat.nlink > 1) throw new Error('Expected an independent workspace ignore file: ' + filename);
      const newline = contents.includes('\r\n') ? '\r\n' : '\n';
      const separator = contents && !contents.endsWith('\n') ? newline : '';
      await file.appendFile(separator + missing.join(newline) + newline, 'utf8');
    }
  } finally {
    await file.close();
  }
}

async function prepareWorkspace(workdir, inGit, mode, version, lock) {
  selectIgnoreRules(workdir);
  const ignoreFile = workspaceJoin(workdir, '.hamon', '.gitignore');
  for (const path of storage) await directories(workdir, path, true);
  const auditPath = await auditOperation('Review audit destination', () => directories(workdir, '.hamon/review', true));
  const unsafeAudit = Boolean(auditPath.auditWarnings?.length);
  await ensureIgnoreFile(ignoreFile, workdir, inGit, unsafeAudit);
  const tracked = [];
  if (inGit) {
    for (const path of ignoredPaths.filter(path => !unsafeAudit || path !== selectedStorage(workdir)+'/review/')) {
      if (!isIgnored(workdir, path)) throw new Error('Git does not ignore ' + path + '. Check the workspace ignore rules.');
    }
    tracked.push(...new Set(git(workdir, 'ls-files', '-z', '--', ...ignoredPaths.map(path => path.replace(/\/$/, ''))).toString().split('\0').filter(Boolean)));
  }
  const result = {workdir, paths: [...storage, '.hamon/.gitignore'], tracked, version,
    ...(unsafeAudit ? {auditWarnings: auditPath.auditWarnings} : {})};
  if (mode === 'prepare') return result;

  const audit = await auditOperation('Automatic Review audit refresh', () => refreshWorkspaceReview(workdir, {onWarnings(warnings) {
    result.warningCount = warnings.length;
    result.warnings = warnings.slice(0, 10);
  }}));
  if (audit.value) result.review = audit.value;
  if (audit.auditWarnings) {
    result.auditWarnings = [...(result.auditWarnings ?? []), ...audit.auditWarnings];
    result.warnings = [...(result.warnings ?? []), ...audit.auditWarnings].slice(0, 10);
    result.warningCount = (result.warningCount ?? 0) + audit.auditWarnings.length;
  }
  const targetVersion=selectedStorage(workdir)==='.hamon'?workspaceSchemaVersion:3;
  if (version.workspace !== targetVersion) {
    const staged = join(lock, 'workspace.json');
    const marker = workspaceJoin(workdir, workspaceVersionPath);
    await writeFile(staged, JSON.stringify({schemaVersion: targetVersion}) + '\n', {flag: 'wx'});
    // Publish after valid layout preparation; a derived audit view is nonblocking.
    if (version.status === 'older') await rename(staged, marker);
    else await link(staged, marker);
    result.version = {...version, workspace: targetVersion, status:targetVersion===workspaceSchemaVersion?'current':'older'};
  }
  result.paths.push(workspaceVersionPath);
  return result;
}

async function updateWorkspace(mode) {
  const {workdir, inGit} = await locateWorkspace();
  let migration;if(mode==='migrate')migration=await migrateStorage(workdir);
  const version = await inspectWorkspaceVersion(workdir);
  if (mode === 'inspect') return {workdir, version};
  if (mode === 'migrate' && version.status === 'missing') throw new Error('No existing .hamon workspace. Run Overdrive init first.');
  assertWorkspaceVersion(version, mode);

  // Validate existing storage before creating scratch for the writer lock.
  for (const path of storage) await directories(workdir, path);
  await directFile(workspaceJoin(workdir, '.hamon/.gitignore'));
  await directFile(workspaceJoin(workdir, '.hamon/runtime/guardrail.json'));

  const scratch = await directories(workdir, workspaceLockFolder(workdir), true);
  const lock = join(scratch, '.workspace-setup-lock');
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Workspace setup is already in progress. Retry after it finishes.');
  }
  try {
    assertStorageWritable(workdir);
    const current = await inspectWorkspaceVersion(workdir);
    assertWorkspaceVersion(current, mode);
    return {...await prepareWorkspace(workdir, inGit, mode, current, lock),...(migration?{migration}:{}),storageRoot:selectedStorage(workdir)};
  } finally {
    await rm(lock, {recursive: true});
  }
}

const mode = process.argv[2];
if (process.argv.length !== 3 || !['inspect', 'init', 'prepare', 'migrate'].includes(mode)) {
  console.error('Usage: node workspace.mjs <inspect|init|prepare|migrate>');
  process.exitCode = 1;
} else {
  // Git localizes the diagnostic used when the selected project has no repository.
  process.env.LC_ALL = 'C';
  updateWorkspace(mode).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
