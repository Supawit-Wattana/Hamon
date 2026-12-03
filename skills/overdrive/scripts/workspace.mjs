import { constants } from 'node:fs';
import { link, mkdir, open, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { git, worktree } from './evidence.mjs';
import { directories, directFile } from './render-review.mjs';
import { refreshWorkspaceReview } from './workspace-review.mjs';

const storage = ['.overdrive/tasks', '.overdrive/scratch'];
const ignored = ['scratch/', 'review/', 'guardrail.json', 'multi-agent/'];
const ignoredPaths = ignored.map(path => '.overdrive/' + path);
const rules = ignored.map(path => '/' + path);
const workspaceVersionPath = '.overdrive/workspace.json';
// Bump when the persisted workspace layout changes and update the migration accordingly.
const workspaceSchemaVersion = 1;

async function locateWorkspace() {
  try { return {workdir: worktree(), inGit: true}; }
  catch (error) {
    // Distinguish a project that predates Git from a broken or inaccessible repository.
    if (error.code !== 'ENOENT' &&
        !(error.status === 128 && /^fatal: not a git repository\b/.test(String(error.stderr)))) throw error;
    return {workdir: await realpath(process.cwd()), inGit: false};
  }
}

async function inspectWorkspaceVersion(workdir, workspace) {
  const result = {path: workspaceVersionPath, supported: workspaceSchemaVersion, workspace: null};
  if (!workspace) return {...result, status: 'missing'};

  let file;
  try {
    file = await open(join(workdir, workspaceVersionPath), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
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

function assertWorkspaceVersion(version, mode) {
  if (version.status === 'newer') {
    throw new Error(`Workspace version ${version.workspace} is newer than supported version ${version.supported}. Load a compatible Overdrive installation before updating it.`);
  }
  if (version.status === 'invalid') {
    throw new Error(`Invalid or unreadable workspace version at ${version.path}. Restore a valid marker before updating the workspace.`);
  }
  if (version.status === 'older' && mode !== 'migrate') {
    throw new Error(`Workspace version ${version.workspace} requires migration to ${version.supported}. Run Overdrive migrate first.`);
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

async function ensureIgnoreFile(filename, root, inGit) {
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
      ? !lines.includes(rule) || !isIgnored(root, ignoredPaths[index])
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
  const ignoreFile = join(workdir, '.overdrive', '.gitignore');
  for (const path of storage) await directories(workdir, path, true);
  await ensureIgnoreFile(ignoreFile, workdir, inGit);
  const tracked = [];
  if (inGit) {
    for (const path of ignoredPaths) {
      if (!isIgnored(workdir, path)) throw new Error('Git does not ignore ' + path + '. Check the workspace ignore rules.');
    }
    tracked.push(...new Set(git(workdir, 'ls-files', '-z', '--', ...ignoredPaths).toString().split('\0').filter(Boolean)));
  }
  const result = {workdir, paths: [...storage, '.overdrive/.gitignore'], tracked, version};
  if (mode === 'prepare') return result;

  result.review = await refreshWorkspaceReview(workdir, {onWarnings(warnings) {
    result.warningCount = warnings.length;
    result.warnings = warnings.slice(0, 10);
  }});
  if (version.status !== 'current') {
    const staged = join(lock, 'workspace.json');
    const marker = join(workdir, workspaceVersionPath);
    await writeFile(staged, JSON.stringify({schemaVersion: workspaceSchemaVersion}) + '\n', {flag: 'wx'});
    // Publish the version only after the layout and review are ready.
    if (version.status === 'older') await rename(staged, marker);
    else await link(staged, marker);
    result.version = {...version, workspace: workspaceSchemaVersion, status: 'current'};
  }
  result.paths.push(workspaceVersionPath);
  return result;
}

async function updateWorkspace(mode) {
  const {workdir, inGit} = await locateWorkspace();
  const workspace = await directories(workdir, '.overdrive');
  const version = await inspectWorkspaceVersion(workdir, workspace);
  if (mode === 'inspect') return {workdir, version};
  if (mode === 'migrate' && !workspace) throw new Error('No existing .overdrive workspace. Run Overdrive init first.');
  assertWorkspaceVersion(version, mode);

  // Validate existing storage before creating scratch for the writer lock.
  for (const path of [...storage, '.overdrive/review']) await directories(workdir, path);
  await directFile(join(workdir, '.overdrive/.gitignore'));
  await directFile(join(workdir, '.overdrive/guardrail.json'));
  if (mode !== 'prepare') await directFile(join(workdir, '.overdrive/review/index.html'));

  const scratch = await directories(workdir, '.overdrive/scratch', true);
  const lock = join(scratch, '.workspace-setup-lock');
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Workspace setup is already in progress. Retry after it finishes.');
  }
  try {
    const current = await inspectWorkspaceVersion(workdir, true);
    assertWorkspaceVersion(current, mode);
    return await prepareWorkspace(workdir, inGit, mode, current, lock);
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
